import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { effectiveItem } from '../viewer/design-check.mjs';
import { buildMembers, previewDesign } from '../viewer/geometry.mjs';
import { runTemplateCheck, validateCatalogue } from '../tools/desk-check/template-check.mjs';
import { memberBox, solidBox, boxDistance, broadOverlap, penetration, bounds, fingerprint, shapeDistance } from '../tools/desk-check/lib/geometry.mjs';

const repository = fileURLToPath(new URL('../',import.meta.url));
const block = {name:'back wall',min:[-20,-2,-4],max:[20,18,0]};
const item = {
  item_id:'corner-door', slot_path:'parts/corner-door.json', detail:{tier:'standard'},
  spec:{
    family:'door', anchor:{name:'shop-threshold',at:[0,0,1]}, tolerance_m:.018,
    envelope:{min:[-1,-.03,.9],max:[1,3,1.3]},
    ranges:{width_m:[.93,1.38],height_m:[1.95,2.32],depth_m:[.12,.19],divisions:[2,12],gauge_m:[.036,.057]},
    profiles:['plain','bead','reed'], limits:{min_members:12,max_members:36,min_roles:4,min_divisions:4,min_distance:.016}
  }
};
const design = {slot:'corner-door',anchor:'shop-threshold',offset_m:[0,0,0],width_m:1.08,height_m:2.25,
  depth_m:.14,divisions:10,gauge_m:.04,profile:'reed'};
const encode = obj => JSON.stringify(obj)+'\n';
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'orchard-fit-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'desk/items'),{recursive:true});
  mkdirSync(join(root,'parts'));
  const write = (file,data) => writeFileSync(join(root,file),encode(data));
  const ticket = it => write('desk/items/'+it.item_id+'.json', it);
  const check = (data=design,id=data.slot) => runTemplateCheck({text:encode(data),itemId:id,root});
  ticket(item);
  write('desk/legacy.json',[]);
  write('desk/solids.json',[block]);
  return {root,write,ticket,check};
}

test('local and CI core accepts a mounted multi-role design within its physical envelope', t => {
  const f = fixture(t);
  const verdict = f.check();
  assert.ok(verdict.accepted);
  assert.match(verdict.summary,/members, \d+ roles, \d+ triangles/);
});

test('submission is bounded UTF-8 JSON with exact schema, finite numbers, integer repetition and named mount', t => {
  const f = fixture(t);
  for (const [patch,reason] of [
    [{slot:'different-id'}, /slot must/], [{anchor:'other'},/attachment/], [{offset_m:[.015,.015,0]},/0.0212 m exceeds 0.018/],
    [{width_m:'1'},/width_m=/], [{width_m:2},/0.93 to 1.38/], [{divisions:4.5},/whole number/],
    [{profile:'foreign'},/3 profiles/], [{x:2},/Unexpected: x/], [{gauge_m:undefined},/Missing: gauge_m/],
    [{offset_m:[0,0]},/3 finite/], [{divisions:3},/3 divisions supplied/]
  ]) assert.throws(() => f.check({...design,...patch},item.item_id), reason);
  const raw = text => runTemplateCheck({text,itemId:item.item_id,root:f.root});
  assert.throws(()=>raw(encode(design).replace('"profile":','"profile":"plain","profile":')),/duplicate key/);
  assert.throws(()=>raw(encode(design).replace('"divisions":10','"divisions":1e999')),/out of range/);
  assert.throws(()=>raw(' '.repeat(4095)+'é'),/4096 bytes/);
  assert.throws(()=>raw('{"slot":[[{}]]}'),/nesting/);
});

test('trusted ticket controls surface gap, full member envelope, functional roles and primitive count', t => {
  const f = fixture(t);
  for (const [patch,reason] of [
    [{contacts:[{name:'far socket',at:[3,0,1],tolerance_m:.01}]},/far socket is .*Maximum mounting gap 0.01 m/],
    [{envelope:{min:[-.4,0,1],max:[.4,3,2]}},/X extent .* -0.4–0.4 m/],
    [{limits:{...item.spec.limits,min_roles:12}},/roles.*12/],
    [{limits:{...item.spec.limits,max_members:14}},/triangles.*12–14 members/],
    [{limits:{...item.spec.limits,min_members:25}},/triangles.*25–36 members/]
  ]) {
    f.ticket({...item,spec:{...item.spec,...patch}});
    assert.throws(()=>f.check(),reason);
  }
});

test('a stock outline and a translated, fractionally resized accepted design both fail the distance floor', t => {
  const f = fixture(t);
  assert.throws(()=>f.check(previewDesign(item)),/distance to the slot outline is 0.00000/);
  const neighbour = structuredClone(item);
  neighbour.item_id = 'other-door';
  neighbour.slot_path = 'parts/other-door.json';
  neighbour.spec.anchor = {name:'other-threshold',at:[10,0,1]};
  f.ticket(neighbour);
  f.write(neighbour.slot_path,{...design,slot:neighbour.item_id,anchor:'other-threshold',height_m:design.height_m+.001});
  assert.throws(()=>f.check(),/distance to other-door is .*Required 0.016/);
});

test('checks retained building solids and occupied members of distinct accepted shapes', t => {
  const f = fixture(t);
  const member = buildMembers(item, design).map(memberBox)[0];
  f.write('desk/solids.json',[{name:'stone threshold',min:member.min,max:member.max}]);
  assert.throws(()=>f.check(),/penetrates stone threshold by .* m/);
  f.write('desk/solids.json',[block]);
  const neighbour = {...item,item_id:'other-door',slot_path:'parts/other-door.json'};
  f.ticket(neighbour);
  f.write(neighbour.slot_path,{...design,slot:'other-door',divisions:5});
  assert.throws(()=>f.check(),/penetrates other-door by .* m/);
});

test('oriented collision permits face contact and empty corners of sloping members', () => {
  const a = memberBox({a:[0,0,0],b:[2,2,0],width:.15,depth:.12,role:'brace'});
  const empty = solidBox({name:'corner',min:[1.4,.1,0],max:[1.6,.19,.03]});
  assert.ok(broadOverlap(a,empty));
  assert.equal(penetration(a,empty),0);
  const hit = solidBox({name:'socket',min:[.98,.98,-.02],max:[1.02,1.02,.02]});
  assert.ok(penetration(a,hit) > .01);
  const end = solidBox({name:'socket',min:[.98,.98,.06],max:[1.02,1.02,.08]});
  assert.equal(penetration(a,end),0);
  const shallow = solidBox({name:'socket',min:[.98,.98,.059],max:[1.02,1.02,.08]});
  assert.ok(Math.abs(penetration(a,shallow)-.001) < 1e-9);
  assert.equal(boxDistance(a,[1,1,0]),0);
  assert.ok(boxDistance(a,[1.4,.15,0]) > .6);
});

test('shape distance ignores reordering, translation, mirroring and uniform scale', () => {
  const members = buildMembers(item,design);
  const mirror = v => v.map((x,i)=>(i===0 ? -x:x)*2+10*i);
  const changed = members.toReversed().map(m => ({...m,a:mirror(m.a),b:mirror(m.b),width:m.width*2,depth:m.depth*2}));
  const fingerprintOf = list => {
    const boxes = list.map(memberBox);
    return fingerprint(boxes,bounds(boxes));
  };
  assert.ok(shapeDistance(fingerprintOf(members),fingerprintOf(changed)) < 1e-6);
});

test('legacy publication binds its exception to the recorded bytes and never exempts a new submission', t => {
  const f = fixture(t);
  const ticket = structuredClone(item);
  ticket.spec.limits.min_roles = 40;
  f.ticket(ticket);
  f.write(item.slot_path,design);
  const sha256 = createHash('sha256').update(encode(design)).digest('hex');
  f.write('desk/legacy.json',[{item_id:item.item_id,sha256}]);
  assert.equal(validateCatalogue({root:f.root})[0].item.item_id,item.item_id);
  assert.throws(()=>f.check(),/requires 40/);
  f.write(item.slot_path,{...design,height_m:design.height_m+.01});
  assert.throws(()=>validateCatalogue({root:f.root}),/requires 40/);
});

for (const [tier,id,lazy,reason] of [
  ['starter','window-3-sill', d => ({...d,divisions:2}), /2 divisions supplied.*at least 4/],
  ['standard','street-mailbox', (_d,it) => previewDesign(it), /distance to the slot outline/],
  ['showcase','street-tree', d => ({...d,divisions:4}), /4 divisions supplied.*at least 7/],
]) {
  test(tier+' ticket accepts a fitted witness and rejects a shortcut', t => {
    // Isolate the neighbour population so a future merge cannot invalidate the
    // fixture. Current base ticket and retained solids still drive the check.
    const f = fixture(t);
    copyFileSync(join(repository,'desk/solids.json'),join(f.root,'desk/solids.json'));
    const it = JSON.parse(readFileSync(join(repository,'desk/items',id+'.json')));
    const witness = JSON.parse(readFileSync(join(repository,'tests/fixtures',id+'.json')));
    assert.equal(it.detail.tier,tier);
    f.ticket(it);
    assert.ok(f.check(witness).accepted);
    assert.throws(()=>f.check(lazy(witness,it)),reason);
  });
}

test('the archived lower platform stays on its original mount and a reopened slot accepts a new wall tie', t => {
  const f = fixture(t);
  for (const file of ['solids.json','legacy.json','items/orchard-balcony.json']) {
    copyFileSync(join(repository,'desk',file),join(f.root,'desk',file));
  }
  // Recreate the archived fixture explicitly so this test still runs after a
  // removal. Only the historical catalogue path may recognize its digest.
  const archived = {
    slot:'orchard-balcony',width_m:3.69,projection_m:.91,rail_height_m:.94,
    front_pickets:18,side_pickets:4,deck_bars:31,finish:'blackened-iron'
  };
  const text = JSON.stringify(archived,null,2)+'\n';
  assert.throws(()=>runTemplateCheck({root:f.root,itemId:archived.slot,text}),/archived installation/);
  writeFileSync(join(f.root,'parts/orchard-balcony.json'),text);
  const [history] = validateCatalogue({root:f.root});
  assert.equal(history.historic,true);
  assert.equal(history.memberCount,69);
  assert.deepEqual(history.item.spec.anchor.at,[15.5601,4.04,.1]);

  rmSync(join(f.root,'parts/orchard-balcony.json'));
  const replacement = JSON.parse(readFileSync(join(repository,'tests/fixtures/orchard-balcony-replacement.json')));
  assert.equal(f.check(replacement).accepted,true);
  f.write('parts/orchard-balcony.json',replacement);
  const [newPart] = validateCatalogue({root:f.root});
  assert.equal(newPart.historic,false);
  assert.equal(newPart.memberCount,75);
  assert.deepEqual(newPart.item.spec.anchor.at,[15.5601,4.04,.0225]);
  assert.ok(buildMembers(newPart.item,newPart.design).some(m=>m.role==='wall-tie'));
});

test('every ticket outline reaches its sockets and clears the street and adjacent outlines', () => {
  const solids = JSON.parse(readFileSync(join(repository,'desk/solids.json'))).map(solidBox);
  const placed = [];
  const files = readdirSync(join(repository,'desk/items')).filter(name=>name.endsWith('.json'));
  for (const file of files) {
    const ticket = effectiveItem(JSON.parse(readFileSync(join(repository,'desk/items',file))));
    const boxes = buildMembers(ticket,previewDesign(ticket)).map(memberBox);
    const extent = bounds(boxes), spec = ticket.spec;
    for (const mount of [spec.anchor,...spec.contacts??[]]) {
      const gap = Math.min(...boxes.map(box=>boxDistance(box,mount.at)));
      assert.ok(gap <= (mount.tolerance_m??spec.tolerance_m)+1e-6, file+' misses '+mount.name+' by '+gap+' m');
    }
    for(let i=0;i<3;i++){
      assert.ok(extent.min[i]>=spec.envelope.min[i]-1e-6 && extent.max[i]<=spec.envelope.max[i]+1e-6,
        file+' extends past its axis '+i+' envelope');
    }
    for (const solid of solids.filter(solid=>broadOverlap(solid,extent))) {
      assert.ok(!boxes.some(box=>penetration(box,solid)>0),file+' intersects '+solid.name);
    }
    for (const other of placed.filter(other=>broadOverlap(other.extent,extent))) {
      assert.ok(!boxes.some(box=>other.boxes.some(peer=>penetration(box,peer)>0)),file+' intersects '+other.file);
    }
    placed.push({file,boxes,extent});
  }
});
