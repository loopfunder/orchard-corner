import {relativeTime,slotLabel,validHandle} from './activity.mjs';

export function happeningStrip(open) {
  const list=document.querySelector('#activity-list'), announcement=document.querySelector('#arrival-message');
  let previous=new Map();
  return function update(items,activity,observed) {
    const lines=[];
    for (const item of items) {
      const id=item.item_id, row=activity?.live.get(id);
      if (!item.design && row) lines.push({id,title:item.title,status:slotLabel(row),at:row.since});
    }
    const arrivals=[];
    for (const item of items) {
      const id=item.item_id, event=activity?.accepted.get(id);
      if (!item.design && !event) continue;
      if (!item.design && activity?.live.has(id)) continue;
      const handle=validHandle(item.builder)||validHandle(event?.handle);
      const status=!item.design?'Accepted · awaiting published part':handle?'Placed by '+handle:'Placed · builder unrecorded';
      arrivals.push({id,title:item.title,status,at:item.arrivedAt||event?.at||observed.get(id)});
    }
    arrivals.sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
    lines.push(...arrivals.slice(0,5));
    const next=new Map(lines.map(line=>[line.id,line.status]));
    const changes=lines.filter(line=>previous.get(line.id)!==line.status).map(l=>l.title+' · '+l.status);
    for (const [id,status] of previous) {
      if (!next.has(id) && /^(Claimed|Being checked|Placed|Accepted)/.test(status)) {
        const item=items.find(i=>i.item_id===id);
        if (activity?.online!==false && item && !item.design) changes.push(item.title+' · Slot reopened');
      }
    }
    // Relative times can refresh silently. Announce state transitions once per read.
    if (changes.length) announcement.textContent=changes.join('. ');
    previous=next;
    const existing=new Map([...list.children].map(li=>[li.dataset.id,li]));
    for (const [i,line] of lines.entries()) {
      let li=existing.get(line.id);
      if (!li) {
        li=document.createElement('li');li.dataset.id=line.id;
        const link=document.createElement('a');
        link.href='#'+line.id;link.textContent=line.title;
        link.onclick=e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();open(line.id);}};
        li.append(link,document.createElement('small'));
      }
      const text=line.status+' · '+relativeTime(line.at);
      if (li.lastChild.textContent!==text) li.lastChild.textContent=text;
      if (list.children[i]!==li) list.insertBefore(li,list.children[i]??null);
      existing.delete(line.id);
    }
    for (const li of existing.values()) li.remove();
    if (!lines.length) {
      const li=document.createElement('li');li.textContent='Waiting for the first arrival.';list.append(li);
    }
  };
}
