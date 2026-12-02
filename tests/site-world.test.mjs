import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/orchard-desk.json',import.meta.url)));
const load=async name=>import('../viewer/'+name+'.mjs').catch(e=>{
  if(e.code==='ERR_MODULE_NOT_FOUND')assert.fail('Missing viewer feature: '+name);
  throw e;
});
const items=[{item_id:'street-mailbox',title:'Street mailbox'}, {item_id:'orchard-balcony',title:'Orchard balcony',design:{},arrivedAt:'2026-12-01T18:44:13Z'}];

test('activity snapshots replace scaffolds, checking states and attribution without publishing geometry',async()=>{
  const {activityState,slotLabel,claimUrl}=await load('activity');
  let state=activityState(null,fixture.activity[0]);
  assert.equal(slotLabel(state.live.get('street-mailbox')),'Claimed by ~ada');
  for(const value of ['submitted','checked','agreeing'])assert.equal(slotLabel({state:value,handle:'~ada'}),'Being checked · ~ada');
  state=activityState(state,fixture.activity[1]);
  assert.equal(state.live.has('street-tree'),false);
  assert.equal(slotLabel(state.live.get('street-mailbox')),'Being checked · ~ada');
  state=activityState(state,fixture.activity[2]);
  assert.equal(state.live.size,0);
  assert.equal(state.accepted.get('street-mailbox').handle,'~ada');
  assert.equal(items[0].design,undefined);
  state=activityState(state,fixture.activity[3]);
  assert.equal(state.accepted.has('street-mailbox'),false);
  assert.equal(claimUrl('street-mailbox'),'https://loopfunder.com/help-build/orchard-corner?claim=street-mailbox');
});
test('visible desk polling sends the cursor, backs off offline, aborts stale reads and resumes',async()=>{
  const {watchActivity}=await load('activity');
  const calls=[], pending=[], timers=new Map(), updates=[];
  let failed=0;
  const w=watchActivity({get:(url,opts)=>{calls.push([new URL(url),opts]);return new Promise(resolve=>pending.push(resolve));},
    schedule:(fn,ms)=>{timers.clear();timers.set(ms,fn);return ms;},cancel:id=>timers.delete(id),
    onUpdate:s=>updates.push(s),onOffline:()=>failed++});
  const idle=()=>new Promise(resolve=>setImmediate(resolve));
  w.setLive(true);
  pending.shift()(Response.json(fixture.activity[0]));await idle();
  timers.get(15000)();
  assert.equal(calls.at(-1)[0].searchParams.get('since'),'first-page');
  assert.equal(calls.at(-1)[1].credentials,'omit');
  pending.shift()(new Response('',{status:503}));await idle();
  assert.equal(failed,1);
  timers.get(30000)();w.setLive(false);
  assert.equal(calls.at(-1)[1].signal.aborted,true);
  pending.shift()(Response.json(fixture.activity[1]));await idle();
  assert.equal(updates.length,1); assert.equal(timers.size,0);
  w.setLive(true);pending.shift()(Response.json(fixture.activity[2]));await idle();
  assert.equal(updates.at(-1).cursor,'third-page');w.setLive(false);
});
test('history leaves removed installations out, ends at publication and falls back offline',async()=>{
  const {makeReplay,replayFrame}=await load('replay');
  const replay=makeReplay(items,[...fixture.timeline.items].reverse());
  assert.deepEqual(replay.events.map(e=>e.id),['orchard-balcony']);
  assert(replay.events.every(e=>!e.remove));
  assert.deepEqual([...replayFrame(replay,0).ids],[]);
  assert.deepEqual([...replayFrame(replay,1).ids],['orchard-balcony']);
  assert(replay.duration<=750);
  const fallback=makeReplay(items,null);
  assert.deepEqual([...replayFrame(fallback,fallback.events.length).ids],['orchard-balcony']);
  const drift=makeReplay(items,fixture.timeline.items.slice(0,1));
  assert.deepEqual([...replayFrame(drift,drift.events.length).ids],['orchard-balcony']);
});
test('optional presence joins, throttles world points, limits and validates peers and leaves quietly',async()=>{
  const {worldPresence}=await load('presence');
  const sent=[], draws=[];let options,leaves=0,now=0;
  const module={join(project,opts){assert.equal(project,'orchard-corner');options=opts;},move:p=>sent.push(p),leave:()=>leaves++};
  const p=worldPresence({load:async()=>module,onChange:peers=>draws.push(peers),now:()=>now});
  await p.enable(true);p.move({x:15,y:2,slot:'street-tree'});p.move({x:16,y:2});now=201;p.move({x:17,y:3});
  assert.equal(sent.length,2);assert.deepEqual(sent[0],{x:15,y:2,slot:'street-tree'});
  options.onChange([{x:NaN,y:0},{x:'1',y:5},...Array(70).fill({x:1e7,y:5,handle:'<img src=x>'})]);
  assert.equal(draws.at(-1).length,50);assert(draws.at(-1)[0].x<1000);
  assert.equal(draws.at(-1)[0].handle,'a visitor');
  await p.enable(false);assert.equal(leaves,1);options.onChange([{x:1,y:2}]);assert.deepEqual(draws.at(-1),[]);
  const absent=worldPresence({load:async()=>{throw Error('offline');},onChange(){}});
  assert.equal(await absent.enable(true),false);
});

test('presence reads the shared visitor envelope, total count, anonymous labels and project switch',async()=>{
  const {worldPresence}=await load('presence');
  let options,change;
  const p=worldPresence({load:async()=>({join(project,opts){options=opts;},leave(){},move(){}}),
    onChange:(peers,count)=>{change={peers,count};}});
  await p.enable(true);
  options.onChange({enabled:true,count:80,visitors:[{x:8,y:1,handle:'ada'}, {x:2,y:4}]});
  assert.deepEqual(change,{peers:[{x:8,y:1,handle:'ada'},{x:2,y:4,handle:'a visitor'}],count:80});
  assert.equal(options.endpoint,'https://loopfunder.com/api/desk');
  options.onChange({enabled:false,count:0,visitors:[]});
  assert.deepEqual(change,{peers:[],count:0});
  await p.enable(false);
});

test('timeline is a credential-free read with catalogue fallback on wrong project, HTTP failure or offline',async()=>{
  const {readTimeline}=await load('replay');
  const result=await readTimeline(async(url,opts)=>{
    assert.equal(url.searchParams.get('action'),'timeline');
    assert.equal(url.searchParams.get('project'),'orchard-corner');
    assert.equal(opts.credentials,'omit');
    return Response.json(fixture.timeline);
  });
  assert.deepEqual(result,fixture.timeline);
  for (const get of [()=>Response.json({project:'another-street',items:[]}),
    ()=>new Response('',{status:404}),()=>Promise.reject(Error('unavailable'))]) {
    assert.equal(await readTimeline(get),null);
  }
});

test('a refill arrives as a normal placement and undated catalogue pieces finish last',async()=>{
  const {makeReplay,replayFrame}=await load('replay');
  const current=[{item_id:'a',design:{}},{item_id:'b',design:{}}];
  const history=[
    {item_id:'a',accepted_at:'2026-01-01',removed_at:'2026-01-03'},
    {item_id:'a',accepted_at:'2026-01-02',removed_at:null},
  ];
  const plan=makeReplay(current,history);
  assert.equal(plan.events.length,2);
  assert.deepEqual([...replayFrame(plan,1).ids],['a']);
  assert.deepEqual([...replayFrame(plan,1).historical],[]);
  assert.deepEqual([...replayFrame(plan,2).ids],['a','b']);
  const many=makeReplay(current,Array.from({length:900},()=>history[1]));
  assert.equal(many.duration,40000);
});

test('a removed ticket never appears in the public replay',async()=>{
  const {makeReplay,replayFrame}=await load('replay');
  const plan=makeReplay(items,[...fixture.timeline.items,{item_id:'retired',title:'Former awning',handle:'~ada',
    accepted_at:'2025-01-01',removed_at:'2025-02-01'}]);
  assert(plan.events.every(e=>e.id!=='retired' && e.id!=='street-mailbox'));
  for (let step=0;step<=plan.events.length;step++) assert(!replayFrame(plan,step).ids.has('retired'));
});

test('the count line separates founding and contributors\' parts and takes open and ticket numbers from the desk',async()=>{
  const {boardCounters,countLine}=await load('activity');
  const built=[{item_id:'base-stoop',design:{}},{item_id:'street-tree',design:{}},{item_id:'shop-door',design:{}},{item_id:'street-lamp'}];
  const rows=['street-tree','shop-door','street-lamp','tree-pit'].map((item_id,i)=>({item_id,state:i<2?'merged':'open'}));
  const desk=boardCounters({project:{slug:'orchard-corner'},items:rows,counters:{open:2,merged:2}});
  assert.equal(countLine(built,desk).text,'3 built: 1 founding, 2 by contributors · 2 open of 4 parts');
  assert.equal(countLine(built.slice(1),desk).text,'2 built, all by contributors · 2 open of 4 parts');
  const ahead=boardCounters({project:{slug:'orchard-corner'},items:rows,counters:{open:1,merged:3}});
  assert.equal(countLine(built.slice(1),ahead).built,3,'a merged ticket counts before its part is published');
  assert.deepEqual(countLine(built,null),{built:3,text:'3 built'},'no open or ticket numbers without the desk');
  assert.equal(boardCounters({project:{slug:'other'},items:rows,counters:{open:2,merged:2}}),null);
  assert.equal(boardCounters({project:{slug:'orchard-corner'},items:rows,counters:{open:2}}),null);
});
