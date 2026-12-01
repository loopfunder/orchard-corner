import test from 'node:test';
import assert from 'node:assert/strict';
import { commitCredit, releaseCredit } from '../tools/publish-parts.mjs';
const bot=363262555;
const commit=(id,login,message) => ({author:{id,login},commit:{message,committer:{date:'2026-12-01T18:44:13Z'}}});

test('credit follows the desk builder line only for a squash authored by the desk App',()=>{
  assert.equal(commitCredit(commit(bot,'desk[bot]','slot (#18)\n\nBuilder: ~brass-shop'),bot).builder,'~brass-shop');
  assert.equal(commitCredit(commit(7,'north-bay','Builder: ~someone-else'),bot).builder,'@north-bay');
  assert.equal(commitCredit(commit(bot,'desk[bot]','Builder: ~bad name'),bot).builder,null);
});

test('publisher binds attribution and arrival time to the release path and revision',async()=>{
  const item={item_id:'stub',slot_path:'parts/stub.json'}, sha='a'.repeat(40);
  const mock=async url=>{
    assert.equal(url.searchParams.get('sha'),sha);
    assert.equal(url.searchParams.get('path'),item.slot_path);
    return Response.json([commit(7,'north-bay','fit stub')]);
  };
  assert.deepEqual(await releaseCredit(item,sha,bot,mock),{builder:'@north-bay',arrivedAt:'2026-12-01T18:44:13Z'});
  await assert.rejects(releaseCredit(item,sha,bot,async()=>Response.json([])),/Missing commit/);
});

import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {publish} from '../tools/publish-parts.mjs';
import {thumbnail} from '../tools/make-thumbs.mjs';
import {loadProject,matchSlot} from '../tools/desk-check/lib/common.mjs';

const project=fileURLToPath(new URL('../',import.meta.url));
const readJson=(...p)=>JSON.parse(readFileSync(join(...p),'utf8'));

test('every ticket has one allowed file, an automatic tier, effort, needs and a preview',()=>{
  const config=loadProject(join(project,'desk/project.json'));
  const entries=readdirSync(join(project,'desk/items')).map(f=>readJson(project,'desk/items',f));
  assert.ok(entries.length>=31);
  for(const item of entries) {
    assert.equal(matchSlot(config,item.slot_path)?.itemId,item.item_id);
    assert.equal(item.check_kind,'auto');
    const {summary,tier,effort,needs,preview}=item.detail;
    assert.ok(['starter','standard','showcase'].includes(tier));
    assert.ok(effort.minutes>0 && ['light','standard','heavy'].includes(effort.model) && effort.why);
    assert.ok(summary.length>=50 && needs.length>=2 && preview.endsWith('.svg'));
    assert.ok(item.brief && item.acceptance);
  }
  assert.equal(matchSlot(config,'parts/unassigned.json'),null);
  // This distribution describes the issued batch, regardless of later arrivals.
  const batch=entries.filter(i=>i.item_id!=='orchard-balcony');
  assert.ok(batch.filter(i=>i.detail.tier==='standard').length>=batch.length/3);
  assert.ok(batch.filter(i=>i.detail.tier==='showcase').length>=batch.length/6);
});

test('offline publisher builds all empty slots deterministically and swaps previews on add and removal',async t=>{
  const root=mkdtempSync(join(tmpdir(),'orchard-publish-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  cpSync(join(project,'desk'),join(root,'desk'),{recursive:true});
  mkdirSync(join(root,'parts'));
  const empty=await publish({root});
  assert.ok(empty.items.every(i=>i.design===null&&i.builder===null&&i.arrivedAt===null));
  for(const item of empty.items) {
    const artifact=readFileSync(join(root,item.preview),'utf8');
    assert.ok(Buffer.byteLength(artifact)<20000);
    assert.ok(artifact.includes('<image')&&artifact.includes(item.detail.tier.toUpperCase()));
  }
  const balcony=empty.items.find(i=>i.item_id==='orchard-balcony');
  assert.equal(readFileSync(join(root,balcony.preview),'utf8'),thumbnail(balcony,null));
  // The recorded external submission is a historical fixture. A future removal
  // from the real catalogue must not disable this publication regression test.
  const historic='7a8ddb0bfe6fb6f6735afaf88fd8fcb771990c729896e231dfc32125f48e4724';
  const legacyPath=join(root,balcony.slot_path);
  const design={slot:'orchard-balcony',width_m:3.69,projection_m:.91,rail_height_m:.94,
    front_pickets:18,side_pickets:4,deck_bars:31,finish:'blackened-iron'};
  writeFileSync(legacyPath,JSON.stringify(design,null,2)+'\n');
  const bytes=readFileSync(legacyPath);
  assert.equal((await import('node:crypto')).createHash('sha256').update(bytes).digest('hex'),historic);
  const credited=(await publish({root})).items.find(i=>i.item_id===balcony.item_id);
  assert.deepEqual(credited.design,design);
  assert.equal(credited.builder,'~orchard-ironworker-75e0');
  assert.ok(credited.memberCount>50 && credited.roleCount>=3);
  assert.ok(existsSync(join(root,credited.preview)) && !existsSync(join(root,balcony.preview)));
  rmSync(legacyPath);
  const removed=(await publish({root})).items.find(i=>i.item_id===balcony.item_id);
  assert.equal(removed.design,null);
  assert.equal(removed.archivedMount.sha256,historic);
  assert.notDeepEqual(removed.archivedMount.anchor,removed.spec.anchor);
  assert.equal(removed.preview,balcony.preview);
  assert.ok(!existsSync(join(root,credited.preview)));
});
