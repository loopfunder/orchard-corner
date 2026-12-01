const $ = selector => document.querySelector(selector);
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

export function partMeta(item) {
  return [item.design ? 'Built' : 'Open', item.detail.tier, item.detail.effort.minutes + ' min'].join(' · ');
}
export function credit(item) {
  return item.builder || 'Builder unrecorded';
}
function shortName(title) { return title.replace(/^(?:Build|Fit|Make|Design) (?:the |a |an )?/i,''); }
function label(key) {
  const words = key.replace(/_m$/, '').replaceAll('_',' ');
  return words[0].toUpperCase() + words.slice(1);
}

export function createCatalogue({onLocate}) {
  const cards = $('#cards'), dialog = $('#part-dialog'), arrivals = $('#arrivals');
  const rows = new Map();
  let byId = new Map(), filter = 'all', currentId = null;

  function setFilter(next) {
    filter=next;
    let visible=0;
    for (const [id,row] of rows) {
      const item=byId.get(id);
      row.hidden = filter==='open' ? !!item.design : filter==='built' && !item.design;
      if (!row.hidden) visible++;
    }
    for (const b of document.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
    $('#catalogue-status').textContent = visible ? '' : 'No '+(filter==='all'?'':filter+' ')+'parts to show.';
  }
  for (const b of document.querySelectorAll('[data-filter]')) b.onclick=()=>setFilter(b.dataset.filter);
  function addFact(key,value) {
    const row=make('div');
    row.append(make('dt',key),make('dd',value));
    $('#dialog-facts').append(row);
  }
  function detail(id) {
    const item=byId.get(id);
    if (!item) return;
    currentId=id;
    const d=item.detail;
    $('#dialog-image').src=item.preview;
    $('#dialog-title').textContent=item.title;
    $('#dialog-summary').textContent=d.summary;
    $('#dialog-meta').textContent=d.tier+' · '+d.effort.minutes+' min · '+d.effort.model+' compute';
    $('#dialog-status').textContent=item.design?'Built on Orchard Street':'Open on Orchard Street';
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
    $('#contribute').hidden=!!item.design;
    $('#locate').disabled=!onLocate.available();
    if (!dialog.open) dialog.showModal();
  }
  $('#dialog-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{currentId=null;});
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
    $('#built-count').textContent=built.length;
    $('#open-count').textContent=items.length-built.length;
    const progress=$('#completion');
    progress.max=items.length || 1;
    progress.value=built.length;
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
      row.replaceChildren(img,make('span',partMeta(item),'meta'),make('strong',item.title),make('span',item.detail.summary,'summary'));
    }
    setFilter(filter);
    if (currentId && dialog.open) {
      if (byId.has(currentId)) detail(currentId);
      else dialog.close();
    }
  }
  return {update,detail};
}
