import {makeReplay,replayFrame,readTimeline} from './replay.mjs';
import {validHandle} from './activity.mjs';
const $=id=>document.getElementById(id);
const formatter=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});

export function playback({items,draw,onMode,reduced}) {
  let active=false, historyRead, plan, frameId, playing=false, step=0, elapsed=0, stamp=0;
  const range=$('scrubber'), play=$('play');
  function pause() {
    playing=false;
    cancelAnimationFrame(frameId);
    play.textContent=plan?.events.length && step===plan.events.length?'Play again':'Play';
  }
  function show(next,animate=false) {
    step=next;
    const frame=replayFrame(plan,step), e=frame.event;
    draw(frame,animate);
    range.value=String(step);
    const date=e?.at || (!step && plan.events[0]?.at);
    $('replay-date').textContent=date && Number.isFinite(Date.parse(date))?formatter.format(new Date(date))+' UTC':'Date unrecorded';
    $('replay-count').textContent=frame.ids.size+' part'+(frame.ids.size===1?'':'s')+' on the street';
    const item=e && items().find(i=>i.item_id===e.id), handle=validHandle(e?.handle);
    $('replay-event').textContent=e ? [item?.title || e.title,e.remove?'Removed':handle?'Placed by '+handle:'Placed',
      !item?'Slot retired':!e.remove && (!item.design || e.historical)?'Historical outline':''].filter(Boolean).join(' · ') : 'Before the first arrival';
    range.setAttribute('aria-valuetext',[$('replay-date').textContent,$('replay-count').textContent,$('replay-event').textContent].join(', '));
  }
  function tick(now) {
    if (!playing) return;
    elapsed+=Math.max(0,now-stamp)*Number($('speed').value);stamp=now;
    const next=Math.min(plan.events.length,Math.floor(elapsed/plan.duration*plan.events.length));
    if (next!==step) show(next,true);
    if (next===plan.events.length) pause();else frameId=requestAnimationFrame(tick);
  }
  function start() {
    if (!plan?.events.length) return;
    if (step===plan.events.length) {elapsed=0;show(0);}
    playing=true;stamp=performance.now();play.textContent='Pause';frameId=requestAnimationFrame(tick);
  }
  play.onclick=()=>playing?pause():start();
  range.oninput=()=>{
    pause();show(Number(range.value));
    elapsed=plan.duration*step/(plan.events.length||1);
    pause();
  };
  function toggleUI(replay) {
    document.body.classList.toggle('replaying',replay);
    $('replay-panel').hidden=!replay;
    for (const id of ['happening','replay','people','live','arrivals']) $(id).hidden=replay;
    $('file').disabled=replay;
    onMode(replay);
  }
  let generation=0;
  async function enter() {
    if (active) return;
    const turn=++generation;
    active=true;toggleUI(true);
    const url=new URL(location.href);url.searchParams.set('replay','1');url.searchParams.delete('proposal');history.replaceState(null,'',url);
    range.disabled=true;play.disabled=true;
    $('replay-date').textContent='Loading history…';$('replay-count').textContent='';$('replay-event').textContent='';
    draw({ids:new Set(),end:false},false);
    historyRead??=readTimeline();
    const data=await historyRead;
    if (!active || turn!==generation) return;
    plan=makeReplay(items(),data?.items);
    range.max=String(plan.events.length);range.disabled=play.disabled=!plan.events.length;
    elapsed=0;show(0);pause();
    if (!reduced.matches && !document.hidden) start();
  }
  function leave() {
    if (!active) return;
    active=false;++generation;pause();plan=null;
    const url=new URL(location.href);url.searchParams.delete('replay');history.replaceState(null,'',url);
    toggleUI(false);draw(null,false);$('replay').focus({preventScroll:true});
  }
  $('replay').onclick=e=>{
    if (e.metaKey||e.ctrlKey||e.shiftKey||e.altKey) return;
    e.preventDefault();void enter();$('back-live').focus({preventScroll:true});
  };
  $('back-live').onclick=leave;
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
  reduced.addEventListener('change',()=>{if(reduced.matches) pause();});
  return {enter,leave,pause,get active(){return active;}};
}
