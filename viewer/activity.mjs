export const project='orchard-corner';
const board='https://loopfunder.com/help-build/'+project;
export const claimUrl=id=>board+'?claim='+encodeURIComponent(id);
export const deskUrl=action=>new URL('https://loopfunder.com/api/desk?'+new URLSearchParams({action,project}));
const states=new Set(['claimed','submitted','checked','agreeing']);
export function validHandle(value) {
  return typeof value==='string' && /^[~@][a-z0-9][a-z0-9-]{0,38}$/i.test(value) ? value : '';
}
export function slotLabel(row) {
  if (!row) return '';
  const handle=validHandle(row.handle);
  if (row.state==='accepted') return 'Accepted · awaiting published part';
  if (row.state==='claimed') return handle?'Claimed by '+handle:'Claimed';
  return handle?'Being checked · '+handle:'Being checked';
}

export function activityState(previous,page) {
  if (typeof page?.cursor!=='string' || !Array.isArray(page.live) || !Array.isArray(page.events)) throw Error('Invalid activity');
  const live=new Map(), accepted=new Map(previous?.accepted);
  for (const row of page.live) {
    if (typeof row?.item_id==='string' && states.has(row.state)) live.set(row.item_id,row);
  }
  let seq=previous?.seq ?? -1;
  for (const e of page.events) {
    if (!Number.isSafeInteger(e?.seq) || e.seq<=seq || typeof e.item_id!=='string') continue;
    seq=e.seq;
    if (e.kind==='accepted') accepted.set(e.item_id,e);
    if (e.kind==='removed') accepted.delete(e.item_id);
  }
  return {live,accepted,seq,cursor:page.cursor};
}

// Desk ticket numbers from the public board read; null when the read is missing or malformed.
export function boardCounters(board) {
  if (board?.project?.slug!==project || !Array.isArray(board.items) || board.truncated) return null;
  const {open,merged}=board.counters??{};
  if (![open,merged].every(n=>Number.isInteger(n) && n>=0)) return null;
  return {open,merged,tickets:board.items.length,ids:new Set(board.items.map(item=>item?.item_id))};
}

// One honest count: founding parts are built parts that are not desk tickets; contributors' parts and
// the open and ticket numbers come only from the desk. Without the desk only the built number shows.
export function countLine(items,desk) {
  const built=(items??[]).filter(item=>item?.design);
  if (!desk) return {built:built.length,text:built.length+' built'};
  const founding=built.filter(item=>!desk.ids.has(item.item_id)).length, total=founding+desk.merged;
  const detail=founding ? founding+' founding, '+desk.merged+' by contributors' : total ? 'all by contributors' : '';
  const lead=detail ? (founding?': ':', ')+detail : '';
  return {built:total,detail:lead,open:desk.open,tickets:desk.tickets,
    text:total+' built'+lead+' · '+desk.open+' open of '+desk.tickets+' parts'};
}

export function watchActivity({onUpdate,onOffline,get=fetch,schedule=setTimeout,cancel=clearTimeout,board=false}) {
  let enabled=false, timer, request, state, delay=15000;
  async function read() {
    const current=new AbortController();
    request=current;
    try {
      const url=deskUrl('activity');
      if (state?.cursor) url.searchParams.set('since',state.cursor);
      const signal=AbortSignal.any([current.signal,AbortSignal.timeout(10000)]);
      const [response,boardRead]=await Promise.all([get(url,{credentials:'omit',signal}),
        board ? get(deskUrl('board'),{credentials:'omit',signal}).then(r=>r.ok?r.json():null).catch(()=>null) : null]);
      if (!response.ok) throw Error('Activity unavailable');
      const page=await response.json();
      if (current.signal.aborted) return;
      state={...activityState(state,page),desk:boardCounters(boardRead)};
      delay=15000;
      onUpdate(state);
    } catch {
      if (current.signal.aborted) return;
      delay=Math.min(120000,delay*2);
      onOffline();
    } finally {
      if (request===current && enabled) timer=schedule(read,delay);
    }
  }
  return {setLive(next) {
    if (next===enabled) return;
    enabled=next;
    if (enabled) {delay=15000;void read();}
    else {cancel(timer);request?.abort();request=null;}
  }};
}

export function relativeTime(at,now=Date.now()) {
  const age=Math.max(0,(now-Date.parse(at))/1000);
  if (!Number.isFinite(age)) return 'Time unrecorded';
  if (age<60) return 'Just now';
  if (age<3600) return Math.floor(age/60)+'m ago';
  if (age<86400) return Math.floor(age/3600)+'h ago';
  return Math.floor(age/86400)+'d ago';
}
