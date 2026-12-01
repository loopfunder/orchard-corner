import {watchCatalogue} from './live.mjs';
import {createStreet} from './street.mjs';
import {createCatalogue, partMeta, credit} from './catalogue.mjs';
import {previewItem} from './preview.mjs';
import {validateDesign} from './design-check.mjs';
import {parseStrictJson} from './design-json.mjs';

const $ = selector => document.querySelector(selector);
let street, items = [], live = true;
let selected = null, preview = null, previewRevision = 0, sceneProblem = '';
const byId = id => items.find(i=>i.item_id===id);

function showLabel(id) {
  const item=byId(id);
  if (!item) return;
  if (selected===id && !$('#place-note').hidden) return;
  selected=id;
  $('#place-title').textContent=item.title;
  $('#place-meta').textContent=partMeta(item);
  $('#place-desk').hidden=!!item.design;
  $('#place-note').hidden=false;
  street?.emphasize(id);
}
function clearLabel() {
  selected=null;
  $('#place-note').hidden=true;
  street?.emphasize(null);
}
function findPart(id) {
  if (!street || !byId(id)) return;
  street.locate(id);
  showLabel(id);
  const canvas=$('canvas');
  canvas.focus({preventScroll:true});
  canvas.scrollIntoView({block:'center'});
}
const catalogue=createCatalogue({onLocate:{available:()=>!!street,show:findPart}});
$('#place-detail').onclick=()=>catalogue.detail(selected);
$('#place-note .dismiss').onclick=()=>{clearLabel();$('canvas').focus({preventScroll:true});};
window.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !$('#part-dialog').open) {clearLabel();$('#arrivals').open=false;}
});

try {
  street=createStreet({
    onSelect:showLabel,onClear:clearLabel,
    onActivate:id=>catalogue.detail(id),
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

function update(nextItems, arrivals, initial) {
  street?.sync(nextItems,preview,new Set(arrivals.map(i=>i.item_id)));
  items=nextItems;
  catalogue.update(items);
  if (selected) {
    const id=selected;
    clearLabel();
    showLabel(id);
  }
  if (arrivals.length) {
    $('#arrival-message').textContent=arrivals.map(item=>'Arrived · '+item.title+' · '+credit(item)).join('  /  ');
  }
  const id=initial && new URLSearchParams(location.search).get('proposal');
  if (id && previewRevision===0) void proposal(id);
}

const watcher=watchCatalogue({
  onUpdate:update,
  onFailure:({initial})=>{
    $('#status').dataset.catalogueError='true';
    $('#status').textContent=initial ? 'Catalogue unavailable · Retry in 20 seconds' : 'Update unavailable · Last catalogue shown';
    if (initial) $('#catalogue-status').textContent='The catalogue could not load.';
  },
  onSuccess:()=>{
    if (!$('#status').dataset.catalogueError) return;
    delete $('#status').dataset.catalogueError;
    $('#status').textContent=preview ? 'Unpublished preview' : sceneProblem;
  },
});

$('#live').onclick=()=>{
  live=!live;
  $('#live').setAttribute('aria-pressed',String(live));
  $('#live-text').textContent=live?'Live updates':'Paused';
  watcher.setLive(live);
};
window.addEventListener('pagehide',event=>{
  if (event.persisted) watcher.setLive(false);
  else watcher.dispose();
});
window.addEventListener('pageshow',event=>{if (event.persisted) watcher.setLive(live);});
