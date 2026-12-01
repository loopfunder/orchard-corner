import {deskUrl,project} from './activity.mjs';

export async function readTimeline(get=fetch) {
  try {
    const response=await get(deskUrl('timeline'),{credentials:'omit',signal:AbortSignal.timeout(6000)});
    if (!response.ok) return null;
    const data=await response.json();
    return data.project===project && Array.isArray(data.items) ? data : null;
  } catch {return null;}
}

// Each entry is an installation, so a slot may leave and return. Catalogue
// arrivals missing from a truncated or lagging timeline still belong in replay.
export function makeReplay(items,history) {
  const published=new Map(items.map(item=>[item.item_id,item]));
  const built=new Set(items.filter(item=>item.design).map(item=>item.item_id));
  const events=[], covered=new Set();
  function event(id,at,remove,handle,installation,title,historical=false) {
    events.push({id,title,historical,at,remove,handle,installation,time:Date.parse(at)});
  }
  for (const [index,row] of (history??[]).entries()) {
    if (typeof row?.item_id!=='string' || !Number.isFinite(Date.parse(row.accepted_at))) continue;
    const historical=Number.isFinite(Date.parse(row.removed_at));
    event(row.item_id,row.accepted_at,false,row.handle,index,row.title,historical);
    if (historical) event(row.item_id,row.removed_at,true,row.handle,index,row.title);
    else covered.add(row.item_id);
  }
  for (const id of built) {
    if (!covered.has(id)) {
      const item=published.get(id);
      event(id,item.arrivedAt,false,item.builder,'published',item.title);
    }
  }
  events.sort((a,b)=>(Number.isFinite(a.time)?a.time:Infinity)-(Number.isFinite(b.time)?b.time:Infinity)
    || a.id.localeCompare(b.id) || Number(a.installation)-Number(b.installation) || Number(a.remove)-Number(b.remove));
  return {events,built,duration:Math.min(40000,events.length*250)};
}
export function replayFrame(replay,step) {
  const active=new Map();
  for (let i=0;i<step;i++) {
    const e=replay.events[i];
    if (!e.remove) active.set(e.id,e);
    else if (active.get(e.id)?.installation===e.installation) active.delete(e.id);
  }
  const end=step===replay.events.length;
  const historical=end ? new Set() : new Set([...active.values()].filter(e=>e.historical).map(e=>e.id));
  return {historical,ids:end?new Set(replay.built):new Set(active.keys()),end,event:replay.events[step-1]};
}
