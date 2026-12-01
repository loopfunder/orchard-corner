import {project} from './activity.mjs';

function point(raw) {
  if (!Number.isFinite(raw?.x) || !Number.isFinite(raw.y)) return null;
  const clamp=v=>Math.max(-70,Math.min(70,v));
  const result={x:clamp(raw.x),y:clamp(raw.y)};
  if (typeof raw.slot==='string' && /^[a-z0-9-]{1,64}$/.test(raw.slot)) result.slot=raw.slot;
  return result;
}
export function worldPresence({
  load=()=>import('https://loopfunder.com/js/world-presence.js'),onChange,now=Date.now,
}) {
  let generation=0, channel=null, last=-Infinity, previousPoint=null, queue=Promise.resolve();
  function leave() {
    const previous=channel;
    channel=null;
    try {return Promise.resolve(previous?.leave()).catch(()=>{});} catch {}
  }
  return {
    enable(enabled) {
      const turn=++generation;
      const closing=leave();
      last=-Infinity;previousPoint=null;
      onChange([],0);
      // Serialize joins: a late join must leave before a new session starts.
      queue=queue.then(async()=>{
        await closing;
        if (!enabled || turn!==generation) return false;
        try {
          const api=await load();
          if (turn!==generation) return false;
          const joined=await api.join(project,{endpoint:'https://loopfunder.com/api/desk',onChange(state) {
            if (turn!==generation) return;
            if (state?.enabled===false) {onChange([],0);return;}
            const rows=Array.isArray(state)?state:state?.visitors;
            if (!Array.isArray(rows)) return;
            const peers=[];
            for (const raw of rows.slice(0,100)) {
              if (state.selfKey && raw?.key===state.selfKey) continue;
              const p=point(raw);
              if (p) {
                const handle=typeof raw.handle==='string' && /^[~@]?[a-z0-9][a-z0-9-]{0,38}$/i.test(raw.handle)?raw.handle:'a visitor';
                peers.push({...p,handle});
              }
              if (peers.length===50) break;
            }
            const count=Number.isSafeInteger(state.count) && state.count>=0 ? state.count : peers.length+1;
            onChange(peers,count);
          }});
          if (joined===false || joined?.active===false) return false;
          channel=typeof joined?.move==='function'?joined:api;
          if (turn!==generation) {await leave();return false;}
          return true;
        } catch {return false;}
      });
      return queue;
    },
    move(raw) {
      const p=point(raw), time=now();
      if (!channel || !p || time-last<200) return;
      if (previousPoint && p.x===previousPoint.x && p.y===previousPoint.y && p.slot===previousPoint.slot) return;
      last=time;previousPoint=p;
      try {Promise.resolve(channel.move(p)).catch(()=>{});} catch {}
    },
  };
}
