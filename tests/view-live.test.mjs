import test from 'node:test';
import assert from 'node:assert/strict';
import {watchCatalogue, arrivalFrame} from '../viewer/live.mjs';

const item = (id, design = null) => ({item_id:id,design,builder:design ? '~fixture-builder' : null});
const data = items => new Response(JSON.stringify({version:2,items}));
const idle = () => new Promise(resolve=>setImmediate(resolve));

function fixture(read) {
  const calls=[], updates=[], errors=[], timers=new Map();
  let time=0, successes=0, next=1;
  const controller=watchCatalogue({
    get:(url,options)=>{calls.push({url,options});return read();},
    now:()=>time,
    every:(fn,ms)=>{const id=next++;timers.set(id,{fn,ms});return id;},
    cancel:id=>timers.delete(id),
    onUpdate:(items,arrivals,initial)=>updates.push({items,arrivals,initial}),
    onFailure:failure=>errors.push(failure),
    onSuccess:()=>successes++,
  });
  return {controller,calls,updates,errors,timers,
    get successes(){return successes;},
    async advance(){
      time+=20_000;
      for(const {fn} of timers.values()) await fn();
    },
  };
}

test('live catalogue loads immediately, polls every 20 seconds and announces only new arrivals',async()=>{
  const a=item('first',{count:3}), b=item('second');
  let rows=[a,b];
  const f=fixture(()=>data(rows));
  try {
    await idle();
    assert.equal(f.calls.length,1);
    assert.equal([...f.timers.values()][0].ms,20_000);
    assert.equal(f.calls[0].options.cache,'no-store');
    assert.deepEqual(f.updates,[{items:rows,arrivals:[],initial:true}]);
    await f.advance();
    assert.equal(f.calls.length,2);
    assert.notEqual(f.calls[0].url,f.calls[1].url);
    assert.equal(f.updates.length,1);
    rows=[a,item('second',{count:5})];
    await f.advance();
    assert.deepEqual(f.updates.at(-1),{items:rows,arrivals:[rows[1]],initial:false});
    rows=[a,b]; // removal reopens the same published slot
    await f.advance();
    assert.deepEqual(f.updates.at(-1),{items:rows,arrivals:[],initial:false});
    rows=[a,item('second',{count:8})];
    await f.advance();
    assert.deepEqual(f.updates.at(-1).arrivals,[rows[1]]);
  } finally {f.controller.dispose();}
  assert.equal(f.timers.size,0);
});

test('offline, HTTP and malformed catalogue failures preserve the last good generation and retry',async()=>{
  let reply=()=>Promise.reject(Error('offline'));
  const f=fixture(()=>reply());
  try {
    await idle();
    assert.equal(f.errors[0].initial,true);
    const a=item('first',{count:2}),b=item('second',{count:8});
    reply=()=>data([a]);await f.advance();
    const initial=f.updates[0];
    for (const response of [new Response('',{status:503}),new Response('{'),new Response('{"version":1,"items":[]}')]) {
      reply=()=>response;await f.advance();
      assert.deepEqual(f.updates,[initial]);
      assert.equal(f.errors.at(-1).initial,false);
    }
    reply=()=>data([a,b]);await f.advance();
    assert.deepEqual(f.updates.at(-1).arrivals,[b]);
    assert.equal(f.successes,2);
  } finally {f.controller.dispose();}
});

test('pause and disposal clear timers, abort fetches and ignore late responses from superseded requests',async()=>{
  const resolvers=[];
  const f=fixture(()=>new Promise(resolve=>resolvers.push(resolve)));
  await f.advance();
  assert.equal(f.calls.length,1,'pending poll should not overlap');
  f.controller.setLive(false);
  assert.equal(f.timers.size,0);
  assert.equal(f.calls[0].options.signal.aborted,true);
  f.controller.setLive(true);
  f.controller.setLive(true);
  assert.equal(f.timers.size,1);
  assert.equal(f.calls.length,2);
  resolvers[1](data([item('current')]));await idle();
  resolvers[0](data([item('superseded')]));await idle();
  assert.deepEqual(f.updates.map(u=>u.items),[[item('current')]]);
  const poll=f.advance();
  f.controller.dispose();
  f.controller.dispose();
  f.controller.setLive(true);
  assert.equal(f.timers.size,0);
  assert.equal(f.calls[2].options.signal.aborted,true);
  resolvers[2](data([item('disposed')]));await poll;
  assert.equal(f.updates.length,1);
  assert.equal(f.errors.length,0);
});

test('an arrival fades, settles and loses its highlight in 1.6 seconds, or immediately with reduced motion',()=>{
  const initial={lift:.48,opacity:0,glow:.7,done:false};
  const final={lift:0,opacity:1,glow:0,done:true};
  assert.deepEqual(arrivalFrame(100,80,false),initial);
  assert.deepEqual(arrivalFrame(100,100,false),initial);
  const middle=arrivalFrame(100,500,false);
  assert(middle.lift>0 && middle.lift<initial.lift);
  assert(middle.glow>0 && middle.glow<initial.glow);
  assert.equal(middle.opacity,.5);
  assert.deepEqual(arrivalFrame(100,1700,false),final);
  assert.deepEqual(arrivalFrame(100,1800,false),final);
  assert.deepEqual(arrivalFrame(100,100,true),final);
});
