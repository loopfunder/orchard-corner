import {claimUrl,countLine,slotLabel} from './activity.mjs';
import {rankInstalled} from './focus.mjs';
const $ = selector => document.querySelector(selector);
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

export function partMeta(item,activity) {
  return [item.design ? 'Built' : slotLabel(activity) || 'Open', item.detail.tier, item.detail.effort.minutes + ' min'].join(' · ');
}
export function credit(item) {
  return item.builder || 'Builder unrecorded';
}
function creditLabel(item) {
  return item.builder ? 'Built by ' + item.builder : 'Builder unrecorded';
}
function shortName(title) { return title.replace(/^(?:Build|Fit|Make|Design) (?:the |a |an )?/i,''); }
function label(key) {
  const words = key.replace(/_m$/, '').replaceAll('_',' ');
  return words[0].toUpperCase() + words.slice(1);
}

export function createCatalogue({onLocate,onInspect,getActivity}) {
  const cards = $('#cards'), dialog = $('#part-dialog'), arrivals = $('#arrivals');
  const builtShelf = $('#built-shelf'), builtCards = $('#built-cards');
  const earlyWrap = $('#early-pieces'), earlyCards = $('#early-cards');
  const rows = new Map();
  let builtRows = [];
  const narrow = matchMedia('(max-width: 650px)');
  let byId, filter = 'all', page = 0, builtPage = 0, currentId = null, currentItems = [], desk = null;

  function showBuiltPage() {
    if (!builtCards) return;
    const pageSize = narrow.matches ? 6 : Math.max(1, builtRows.length);
    const last = Math.max(0, Math.ceil(builtRows.length / pageSize) - 1);
    builtPage = Math.min(Math.max(0, builtPage), last);
    const start = builtPage * pageSize;
    const shown = new Set(builtRows.slice(start, start + pageSize));
    for (const row of builtRows) row.hidden = !shown.has(row);
    $('#built-pages').hidden = last === 0;
    $('#built-prev').disabled = builtPage === 0;
    $('#built-next').disabled = builtPage === last;
    const status = last > 0 ? 'Installed ' + (start + 1) + '–' + (start + shown.size) + ' of ' + builtRows.length : '';
    if ($('#built-status').textContent !== status) $('#built-status').textContent = status;
  }

  function showPage() {
    if (!byId) return;
    const matches = [];
    for (const [id, row] of rows) {
      const item = byId.get(id);
      if (filter === 'all' || (filter === 'built' ? !!item.design : !item.design && !getActivity(id))) {
        matches.push(row);
      }
    }
    const pageSize = narrow.matches ? 6 : Math.max(1, matches.length);
    const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
    page = Math.min(Math.max(0, page), last);
    const start = page * pageSize;
    const shown = new Set(matches.slice(start, start + pageSize));
    const focusedRow = document.activeElement?.closest('.part-card');
    for (const row of rows.values()) row.hidden = !shown.has(row);
    if (focusedRow?.hidden && focusedRow.parentElement === cards) matches[start]?.focus();
    $('#parts-pages').hidden = last === 0;
    $('#parts-prev').disabled = page === 0;
    $('#parts-next').disabled = page === last;
    const status = matches.length === 0 ? 'No ' + (filter === 'all' ? '' : filter + ' ') + 'parts to show.'
      : last > 0 ? 'Parts ' + (start + 1) + '–' + (start + shown.size) + ' of ' + matches.length : '';
    if ($('#catalogue-status').textContent !== status) $('#catalogue-status').textContent = status;
  }
  for (const button of document.querySelectorAll('[data-filter]')) button.onclick = () => {
    filter = button.dataset.filter;
    page = 0;
    for (const b of document.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed',String(b===button));
    showPage();
  };
  function turnPage(change) {
    page += change;
    showPage();
    cards.querySelector('button:not([hidden])')?.focus();
  }
  $('#parts-prev').onclick = () => turnPage(-1);
  $('#parts-next').onclick = () => turnPage(1);
  $('#built-prev').onclick = () => {
    builtPage -= 1;
    showBuiltPage();
    builtCards.querySelector('button:not([hidden])')?.focus();
  };
  $('#built-next').onclick = () => {
    builtPage += 1;
    showBuiltPage();
    builtCards.querySelector('button:not([hidden])')?.focus();
  };
  narrow.addEventListener('change', () => {page = 0; builtPage = 0; showPage(); showBuiltPage();});
  function addFact(key,value) {
    const row=make('div');
    row.append(make('dt',key),make('dd',value));
    $('#dialog-facts').append(row);
  }
  function detail(id) {
    const item=byId?.get(id);
    if (!item) return;
    if (currentId!==id) $('#copy-status').textContent='';
    currentId=id;
    const link=new URL(location.href);
    link.hash=id;
    history.replaceState(null,'',link);
    const d=item.detail;
    $('#dialog-image').src=item.preview;
    $('#dialog-title').textContent=item.title;
    $('#dialog-summary').textContent=d.summary;
    $('#dialog-meta').textContent=d.tier+' · '+d.effort.minutes+' min · '+d.effort.model+' compute';
    $('#dialog-status').textContent=item.design?'Built on Orchard Street':slotLabel(getActivity(id)) || 'Open on Orchard Street';
    $('#dialog-facts').replaceChildren();
    $('#facts-title').textContent=item.design?'As built':'Slot details';
    if (item.design) {
      addFact('Built by',credit(item));
      if (item.memberCount) addFact('Structural members',item.memberCount);
      if (item.roleCount) addFact('Member roles',item.roleCount);
      for (const [key,value] of Object.entries(item.design)) {
        if (key==='slot' || key==='offset_m') continue;
        addFact(label(key),String(value)+(key.endsWith('_m')?' m':''));
      }
    } else {
      addFact('Mount',item.spec.anchor.name);
      if (item.spec.ranges) {
        for (const key of ['width_m','height_m','depth_m']) {
          const range = item.spec.ranges[key];
          if (range) addFact(label(key),range.join('–')+' m');
        }
      }
      addFact('Estimated work',d.effort.why);
    }
    $('#dialog-needs').replaceChildren(...d.needs.map(s=>make('li',s)));
    $('#contribute').href=claimUrl(id);
    $('#contribute').hidden=!!item.design || !!getActivity(id);
    $('#dialog-how').hidden=$('#contribute').hidden;
    $('#locate').disabled=!onLocate.available();
    if (!dialog.open) dialog.showModal();
  }
  $('#dialog-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    if (location.hash.slice(1)===currentId) history.replaceState(null,'',location.pathname+location.search);
    currentId=null;
  });
  $('#copy-link').onclick=async()=>{
    const url=new URL(location.pathname,location.origin);
    url.hash=currentId;
    try {await navigator.clipboard.writeText(url.href);$('#copy-status').textContent='Link copied';}
    catch {
      const field=make('input');
      field.readOnly=true;field.value=url.href;field.setAttribute('aria-label','Part link to copy');
      $('#copy-status').replaceChildren(field);field.select();
    }
  };
  dialog.addEventListener('click',e=>{
    if (e.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
  });
  $('#locate').onclick=()=>{
    const id=currentId;
    dialog.close();
    onLocate.show(id);
  };

  function update(items) {
    byId=new Map(items.map(i=>[i.item_id,i]));
    for (const [id,row] of rows) if (!byId.has(id)) {row.remove();rows.delete(id);}
    const built=items.filter(i=>i.design);
    currentItems=items;
    tally();
    const recent=built.slice().sort((a,b)=>(b.arrivedAt||'').localeCompare(a.arrivedAt||'') || a.item_id.localeCompare(b.item_id));
    const headline=recent.length ? 'Latest · '+shortName(recent[0].title) : 'Recent arrivals';
    arrivals.querySelector('summary').textContent=headline;
    const arrivalList=$('#arrivals-list');
    arrivalList.replaceChildren();
    for (const item of recent.slice(0,5)) {
      const li=make('li'), b=make('button',item.title);
      b.type='button';
      b.append(make('small',credit(item)+(item.arrivedAt?' · '+item.arrivedAt.slice(0,10):'')));
      b.onclick=()=>{arrivals.open=false;detail(item.item_id);};
      li.append(b); arrivalList.append(li);
    }
    if (!recent.length) arrivalList.append(make('li','Waiting for the first part.'));
    const ranked=rankInstalled(items);
    if (builtShelf) {
      builtShelf.hidden=ranked.all.length===0;
      $('#built-shelf-count').textContent=ranked.all.length+' installed';
      const buildCard=(item,isEarly)=>{
        const button=make('button',undefined,'part-card');
        button.type='button';
        button.dataset.id=item.item_id;
        button.onclick=()=>(onInspect ? onInspect(item.item_id) : detail(item.item_id));
        const img=make('img');
        img.src=item.preview; img.alt=''; img.loading='lazy'; img.decoding='async';
        const badge=isEarly ? ['Early piece', item.detail.tier] : [item.detail.tier, item.memberCount ? item.memberCount + ' members' : 'built'];
        button.append(
          img,
          make('span',badge.join(' · '),'meta'),
          make('strong',item.title),
          make('span',creditLabel(item),'credit'),
          make('span',item.detail.summary,'summary')
        );
        return button;
      };
      builtRows=ranked.featured.map(item=>buildCard(item,false));
      builtCards.replaceChildren(...builtRows);
      showBuiltPage();
      earlyWrap.hidden=ranked.early.length===0;
      earlyCards.replaceChildren(...ranked.early.map(item=>buildCard(item,true)));
    }
    for (const item of items) {
      let row=rows.get(item.item_id);
      if (!row) {
        row=make('button',undefined,'part-card');
        row.type='button';row.dataset.id=item.item_id;
        row.onclick=()=>detail(item.item_id);
        rows.set(item.item_id,row);cards.append(row);
      }
      const img=make('img');
      img.src=item.preview; img.alt=''; img.loading='lazy'; img.decoding='async';
      const children=[img,make('span',partMeta(item,getActivity(item.item_id)),'meta'),make('strong',item.title)];
      if (item.design) children.push(make('span',creditLabel(item),'credit'));
      children.push(make('span',item.detail.summary,'summary'));
      row.replaceChildren(...children);
    }
    showPage();
    if (currentId && dialog.open) {
      if (byId.has(currentId)) detail(currentId);
      else dialog.close();
    }
  }
  function tally() {
    const line=countLine(currentItems,desk);
    $('#built-count').textContent=line.built;
    $('#built-detail').textContent=line.detail ?? '';
    $('#open-part').hidden=line.open===undefined;
    $('#open-count').textContent=line.open ?? '';
    $('#open-total').textContent=line.tickets===undefined ? '' : ' of '+line.tickets+' parts';
    $('#count-line').textContent=line.text;
    const progress=$('#completion');
    progress.hidden=line.tickets===undefined;
    progress.max=Math.max(1,line.built+(line.open ?? 0));
    progress.value=line.built;
  }
  function refreshActivity(nextDesk=null) {
    desk=nextDesk;
    tally();
    for (const [id,row] of rows) {
      const item=byId.get(id), activity=getActivity(id);
      const meta=partMeta(item,activity);
      if (row.querySelector('.meta').textContent!==meta) row.querySelector('.meta').textContent=meta;
    }
    showPage();
    if (dialog.open && currentId) detail(currentId);
  }
  return {update,detail,refreshActivity};
}
