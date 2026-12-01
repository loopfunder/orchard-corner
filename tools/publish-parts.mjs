import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { effectiveItem } from '../viewer/design-check.mjs';
import { validateCatalogue } from './desk-check/template-check.mjs';
import { writeThumbnail } from './make-thumbs.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const original = {
  id: 'orchard-balcony',
  digest: '7a8ddb0bfe6fb6f6735afaf88fd8fcb771990c729896e231dfc32125f48e4724',
  builder: '~orchard-ironworker-75e0',
  arrivedAt: '2026-12-01T18:44:13Z'
};
const handle = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;

export function commitCredit(commit, deskBotId) {
  const login=commit?.author?.login, date=commit?.commit?.committer?.date;
  if (!date || !Number.isFinite(Date.parse(date))) throw Error('Missing part commit date');
  let builder=null;
  if(commit.author?.id===deskBotId) {
    const name=/^Builder: ~([a-z\d-]+)$/im.exec(commit.commit.message)?.[1];
    if(name && handle.test(name)) builder='~'+name;
  } else if(typeof login==='string' && handle.test(login)) builder='@'+login;
  return {builder,arrivedAt:date};
}

// Main builds pin the history lookup to the same revision as the checked-out
// geometry. Only the desk App's squash commits may name a desk builder.
export async function releaseCredit(item, revision, deskBotId, get=fetch) {
  const url=new URL('https://api.github.com/repos/loopfunder/orchard-corner/commits');
  url.search=new URLSearchParams({sha:revision,path:item.slot_path,per_page:'1'});
  const headers={Accept:'application/vnd.github+json'};
  if(process.env.GITHUB_TOKEN) headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
  const response=await get(url,{headers,signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error(`Part history for ${item.item_id} returned HTTP ${response.status}`);
  const records=await response.json();
  if(!Array.isArray(records)||records.length!==1) throw Error(`Missing commit for ${item.slot_path}`);
  return commitCredit(records[0],deskBotId);
}

export async function publish({root=projectRoot,revision=null,credit=releaseCredit}={}) {
  const built=new Map(validateCatalogue({root}).map(row=>[row.item.item_id,row]));
  const items=[], dir=join(root,'desk/items');
  const {desk_bot_id:botId}=JSON.parse(readFileSync(join(root,'desk/project.json'),'utf8'));
  for(const file of readdirSync(dir).filter(f=>f.endsWith('.json')).sort()) {
    const ticket=JSON.parse(readFileSync(join(dir,file),'utf8')), row=built.get(ticket.item_id);
    const item=row?.item??effectiveItem(ticket);
    const design=row?.design??null;
    const historicalDigest=row?.historic && item.item_id===original.id ? original.digest : null;
    let attribution={builder:null,arrivedAt:null};
    if(design && revision) attribution=await credit(item,revision,botId);
    else if(historicalDigest) attribution={builder:original.builder,arrivedAt:original.arrivedAt};
    const preview=writeThumbnail(root,item,design);
    // PR 1 stays inspectable at its original socket after a future desk removal.
    const archive=item.item_id===original.id ? {archivedMount:{
      sha256:original.digest,anchor:ticket.spec.anchor,envelope:ticket.spec.envelope
    }} : {};
    items.push({...item,...archive,detail:{...item.detail,preview},design,preview,...attribution,
      historic:row?.historic??false,historicalDigest,memberCount:row?.memberCount??null,roleCount:row?.roleCount??null});
  }
  const catalog={version:2,balcony:built.get('orchard-balcony')?.design??null,items};
  const path=join(root,'parts/catalog.json');
  writeFileSync(path+'.tmp',JSON.stringify(catalog)+'\n');
  renameSync(path+'.tmp',path);
  return catalog;
}
if(import.meta.main) {
  const revision=process.env.ORCHARD_RELEASE_SHA;
  if(revision && !/^[a-f0-9]{40}$/.test(revision)) throw Error('Expected a full release commit SHA');
  const catalog=await publish({revision});
  console.log(`Published ${catalog.items.length} places, ${catalog.items.filter(i=>i.design).length} built.`);
}
