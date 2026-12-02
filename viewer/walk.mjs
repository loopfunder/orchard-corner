import {watchActivity,claimUrl,validHandle} from './activity.mjs';
import {worldPresence} from './presence.mjs';
import {playback} from './playback.mjs';
import {happeningStrip} from './happening.mjs';
import {watchCatalogue} from './live.mjs';
import {createStreet} from './street.mjs';
import {createCatalogue, partMeta, credit} from './catalogue.mjs';
import {rankInstalled} from './focus.mjs';
import {previewItem} from './preview.mjs';
import {validateDesign} from './design-check.mjs';
import {parseStrictJson} from './design-json.mjs';

const $ = selector => document.querySelector(selector);
let street, items = [], installedOrder = [], live = true;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let activity=null, visitorsWanted=!reduced.matches, presenceEnabled=null, presenceJoined=false, peopleCount=0;
let closed=false, catalogueReady=false;
const observed=new Map();
let selected = null, preview = null, previewRevision = 0, sceneProblem = '';
const byId = id => items.find(i=>i.item_id===id);

const getActivity=id=>{
  if (byId(id)?.design) return null;
  return activity?.live.get(id) || (activity?.accepted.has(id) ? {state:'accepted'} : null);
};
function creditLine(item) {
  return item.builder ? 'Built by ' + item.builder : credit(item);
}
function showLabel(id,force=false) {
  const item=byId(id);
  if (!item) return;
  if (!force && selected===id && !$('#place-note').hidden) return;
  selected=id;
  $('#place-title').textContent=item.title;
  $('#place-meta').textContent=partMeta(item,getActivity(id));
  const built=!!item.design;
  $('#place-credit').textContent=built ? creditLine(item) : '';
  $('#place-credit').hidden=!built;
  const canStep=built && installedOrder.length>1 && !player.active;
  $('#place-prev').hidden=!canStep;
  $('#place-next').hidden=!canStep;
  $('#place-overview').hidden=!street;
  $('#place-image').src=item.preview;
  $('#place-desk').href=claimUrl(id);
  $('#place-desk').hidden=built || !!getActivity(id) || player.active;
  $('#place-how').hidden=$('#place-desk').hidden;
  $('#place-note').hidden=false;
  street?.emphasize(id);
}
function clearLabel() {
  selected=null;
  $('#place-note').hidden=true;
  street?.emphasize(null);
}
function findPart(id, scroll=true) {
  if (!street || !byId(id)) return;
  street.locate(id);
  showLabel(id,true);
  const canvas=$('canvas');
  if (scroll) {
    canvas.focus({preventScroll:true});
    canvas.scrollIntoView({block:'center'});
  }
}
function stepInstalled(delta) {
  if (!installedOrder.length) return;
  const index=installedOrder.findIndex(i=>i.item_id===selected);
  const next=installedOrder[((index < 0 ? 0 : index) + delta + installedOrder.length) % installedOrder.length];
  if (next) findPart(next.item_id,false);
}
function returnOverview() {
  if (!street) return;
  history.replaceState(null,'','#overview');
  street.pose('overview');
  clearLabel();
  $('canvas').focus({preventScroll:true});
}
const catalogue=createCatalogue({
  getActivity,
  onLocate:{available:()=>!!street,show:id=>findPart(id,true)},
  onInspect:id=>street ? findPart(id,true) : catalogue.detail(id),
});
$('#place-detail').onclick=()=>catalogue.detail(selected);
$('#place-overview').onclick=returnOverview;
$('#place-prev').onclick=()=>stepInstalled(-1);
$('#place-next').onclick=()=>stepInstalled(1);
$('#place-note .dismiss').onclick=()=>{clearLabel();$('canvas').focus({preventScroll:true});};
window.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !$('#part-dialog').open) {clearLabel();$('#arrivals').open=false;}
});

try {
  street=createStreet({
    onSelect:showLabel,onClear:clearLabel,onPoint:p=>presence.move(p),
    onActivate:id=>{
      if (player.active) {catalogue.detail(id);return;}
      if (byId(id)?.design) {
        if (selected===id && street.currentView()==='part') catalogue.detail(id);
        else findPart(id,false);
        return;
      }
      showLabel(id,true);
      const action=$('#place-desk').hidden?$('#place-detail'):$('#place-desk');
      action.focus({preventScroll:true});
    },
    onReady:()=>{if (!preview && !$('#status').dataset.catalogueError) $('#status').textContent='';},
    onError:()=>{sceneProblem='Street model unavailable · Reload to retry';$('#status').textContent=sceneProblem;},
  });
} catch {
  sceneProblem='3D unavailable · Explore the parts catalogue below';
  $('#status').textContent=sceneProblem;
  for (const button of document.querySelectorAll('[data-view]')) button.disabled=true;
}

// Bound remote previews while streaming, including servers that omit Content-Length.
async function readLimited(response, limit) {
  if (!response.ok) throw Error('Request returned HTTP '+response.status+'.');
  if (Number(response.headers.get('content-length'))>limit) throw Error('File exceeds '+limit+' bytes.');
  const reader=response.body.getReader(), chunks=[];
  let length=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      length+=value.length;
      if (length>limit) {
        await reader.cancel();
        throw Error('File exceeds '+limit+' bytes.');
      }
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  const joined=new Uint8Array(length);
  let offset=0;
  for (const chunk of chunks) {joined.set(chunk,offset);offset+=chunk.length;}
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(joined);
}

async function showPreview(text,source,revision,expectedId) {
  const design=parseStrictJson(text,{maxLength:4096,maxDepth:2});
  const published=byId(design?.slot);
  if (!published) throw Error('Choose a published slot from the catalogue.');
  if (expectedId && design.slot!==expectedId) throw Error('Proposal and part name different tickets.');
  const item=await previewItem(published,text);
  if (revision!==previewRevision) return;
  validateDesign(item,design);
  if (!street) throw Error('The 3D viewer is unavailable on this device.');
  const next={item,design};
  street.sync(items,next,new Set());
  preview=next;
  $('#status').textContent=source+' · Unpublished';
  $('#preview-label').textContent=source+' · '+item.title;
  $('#preview-bar').hidden=false;
  findPart(item.item_id);
}
function previewError(error) {
  $('#preview-label').textContent='Preview unavailable · '+error.message;
  $('#preview-bar').hidden=false;
  $('#preview-bar').scrollIntoView({block:'nearest'});
}
function stopPreview() {
  ++previewRevision;
  preview=null;
  $('#status').textContent=sceneProblem;
  street?.sync(items,null,new Set());
  clearLabel();
  $('#preview-bar').hidden=true;
}
$('#end-preview').onclick=stopPreview;
$('#file').onchange=async event=>{
  const file=event.target.files[0];
  if (!file) return;
  const revision=++previewRevision;
  try {
    if (file.size>4096) throw Error('File exceeds 4096 bytes.');
    const data=await file.arrayBuffer();
    if (revision!==previewRevision) return;
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data);
    await showPreview(text,'Local preview',revision);
  } catch(error) {if (revision===previewRevision) previewError(error);}
  finally {event.target.value='';}
};

async function proposal(id) {
  const revision=++previewRevision;
  try {
    if (!/^[1-9][0-9]{0,6}$/.test(id)) throw Error('Invalid proposal number.');
    const options={signal:AbortSignal.timeout(12_000),credentials:'omit'};
    const response=await fetch('https://api.github.com/repos/loopfunder/orchard-corner/pulls/'+id,options);
    const pr=JSON.parse(await readLimited(response,192*1024));
    const item=byId(pr.title);
    if (!item || !/^[0-9a-f]{40}$/.test(pr.head?.sha) || pr.base?.ref!=='main') throw Error('Proposal does not match a published ticket.');
    const url='https://raw.githubusercontent.com/loopfunder/orchard-corner/'+pr.head.sha+'/'+item.slot_path;
    const text=await readLimited(await fetch(url,options),4096);
    if (revision!==previewRevision) return;
    await showPreview(text,'Proposal #'+id,revision,item.item_id);
  } catch(error) {if (revision===previewRevision) previewError(error);}
}

const renderStrip=happeningStrip(id=>catalogue.detail(id));
function syncActivity() {
  street?.activity(player.active?null:activity?.live);
  catalogue.refreshActivity(activity?.online===false?null:activity?.desk??null);
  renderStrip(items,activity,observed);
  if (selected) showLabel(selected,true);
}
function routePart() {
  const id=location.hash.slice(1);
  if (byId(id)) {street?.locate(id);catalogue.detail(id);}
}
window.addEventListener('hashchange',routePart);
function update(nextItems, arrivals, initial) {
  for (const next of nextItems) {
    if (!next.design && byId(next.item_id)?.design) activity?.accepted.delete(next.item_id);
  }
  items=nextItems;catalogueReady=true;
  const ranked=rankInstalled(items);
  installedOrder=ranked.all;
  $('#replay').removeAttribute('aria-disabled');
  for (const item of arrivals) observed.set(item.item_id,new Date().toISOString());
  for (const item of items) if (!item.design) observed.delete(item.item_id);
  street?.sync(items,preview,new Set(arrivals.map(i=>i.item_id)));
  for (const item of arrivals) {
    const handle=validHandle(item.builder)||validHandle(activity?.accepted.get(item.item_id)?.handle);
    street?.placed(item.item_id,handle?'Placed by '+handle:'Placed · builder unrecorded');
  }
  catalogue.update(items);
  syncActivity();
  if (!initial) return;
  const query=new URLSearchParams(location.search);
  if (query.get('replay')==='1') void player.enter();
  else if (query.get('proposal') && previewRevision===0) void proposal(query.get('proposal'));
  else if (location.hash) routePart();
  else if (ranked.lead && street) findPart(ranked.lead.item_id,false);
  syncPresence();
}

function presenceUI() {
  const n=peopleCount;
  $('#people-count').textContent=presenceJoined && n>0 ? n+(n===1?' person here':' people here') : '';
  $('#people').textContent=visitorsWanted?'Hide visitors':'Show visitors';
  $('#people').setAttribute('aria-pressed',String(visitorsWanted));
}
const presence=worldPresence({onChange:(peers,count)=>{
  peopleCount=count;street?.setVisitors(peers);presenceUI();
}});
function syncPresence() {
  const enable=catalogueReady && !!street && visitorsWanted && !player.active && !document.hidden && !closed;
  if (enable===presenceEnabled) return;
  presenceEnabled=enable;presenceJoined=false;
  presenceUI();
  void presence.enable(enable).then(ok=>{
    if (presenceEnabled!==enable) return;
    presenceJoined=ok;
    if (enable && !ok) {visitorsWanted=false;presenceEnabled=null;}
    presenceUI();
  });
}
$('#people').onclick=()=>{visitorsWanted=!visitorsWanted;syncPresence();presenceUI();};
reduced.addEventListener('change',()=>{visitorsWanted=!reduced.matches;syncPresence();});
const desk=watchActivity({
  board:true,
  onUpdate:next=>{activity=next;syncActivity();},
  onOffline:()=>{if (activity?.live.size) {activity={...activity,online:false,live:new Map()};syncActivity();}},
});
const player=playback({items:()=>items,reduced,
  draw:(frame,animate)=>{
    street?.replayVisibility(frame,animate);
    street?.activity(!frame || frame.end ? activity?.live : null);
  },
  onMode:replay=>{
    if (replay) {stopPreview();street?.replayView();}
    clearLabel();syncActivity();syncReaders();
  },
});
$('#replay').setAttribute('aria-disabled','true');
$('#replay').addEventListener('click',e=>{
  if (!catalogueReady) {e.preventDefault();e.stopImmediatePropagation();}
},true);
const watcher=watchCatalogue({
  onUpdate:update,
  onFailure:({initial})=>{
    $('#status').dataset.catalogueError='true';
    $('#status').textContent=initial ? 'Catalogue unavailable · Retry in 20 seconds' : 'Update unavailable · Last catalogue shown';
    if (initial) $('#catalogue-status').textContent='The catalogue could not load.';
  },
  onSuccess:()=>{
    renderStrip(items,activity,observed);
    if (!$('#status').dataset.catalogueError) return;
    delete $('#status').dataset.catalogueError;
    $('#status').textContent=preview ? 'Unpublished preview' : sceneProblem;
  },
});

$('#live').onclick=()=>{
  live=!live;
  $('#live').setAttribute('aria-pressed',String(live));
  $('#live-text').textContent=live?'Live updates':'Paused';
  syncReaders();
};
function syncReaders() {
  const enabled=!closed && !document.hidden && !player.active && live;
  watcher.setLive(enabled);
  desk.setLive(enabled);
  syncPresence();
}
document.addEventListener('visibilitychange',syncReaders);
window.addEventListener('pagehide',()=>{closed=true;player.pause();syncReaders();});
window.addEventListener('pageshow',()=>{closed=false;syncReaders();});
syncReaders();
