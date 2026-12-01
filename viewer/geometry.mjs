// Geometry is shared by the street, thumbnail renderer and trusted checker. Coordinates are
// metres in the walk's frame: X along Orchard towards Delancey, Y up, Z towards the street.
import { validateDesign } from './design-check.mjs';
export { validateDesign };

const iron = '#393d39', steel = '#606a68', zinc = '#798481', timber = '#73513b';
const stone = '#b98668', buff = '#d4ac84', granite = '#a5a399', brass = '#bc9160';
const pane = '#66858d', darkPane = '#475e65', canvas = '#477766', cream = '#decfae';
const each = (count, fn) => { for (let i = 0; i < count; i++) fn(i); };
const spread = (i, count, size) => size * (i / (count - 1) - 0.5);

export function previewDesign(item) {
  const s = item.spec;
  if (s.family === 'legacy-balcony') return {
    slot: item.item_id, width_m: 3.64, projection_m: .91, rail_height_m: .93,
    front_pickets: 16, side_pickets: 4, deck_bars: 27, finish: 'blackened-iron'
  };
  const d = {slot: item.item_id, anchor: s.anchor.name, offset_m: [0, 0, 0]};
  for (const [k, [lo, hi]] of Object.entries(s.ranges)) {
    d[k] = k === 'divisions' ? Math.ceil((Math.max(lo, s.limits.min_divisions) + hi) / 2) :
      Number(((lo + hi) / 2).toFixed(5));
  }
  d.profile = s.profiles[0];
  return d;
}

export function buildMembers(item, design) {
  validateDesign(item, design);
  const s = item.spec, origin = s.anchor.at.map((p, i) => p + (design.offset_m?.[i] ?? 0));
  const members = [];
  const world = p => p.map((v, i) => v + origin[i]);
  const beam = (role, a, b, width, depth = width, color = iron) => {
    members.push({role, a: world(a), b: world(b), width, depth, color});
  };
  const box = (role,x,y,z,w,h,d,color) =>
    beam(role,[x,y-h/2,z],[x,y+h/2,z],w,d,color);
  if (s.family === 'legacy-balcony') {
    // Origin is the middle of the back deck stringer.
    const w=design.width_m,p=design.projection_m,h=design.rail_height_m;
    const renewal=s.anchor.name==='corner-renewal-wall-tie';
    const rear=.405;
    const project = ([x,y,z]) => [x,y,renewal ?
      rear-origin[2]+(z-.1)*(p-rear)/(p-.1) : z-.1];
    if(renewal) beam('wall-tie',[0,0,0],[0,0,rear-origin[2]],.017,.017,'#34383a');
    const rod=(role,a,b,t)=>beam(role,project(a),project(b),t,t,'#34383a');
    for (const z of [p,.1]) rod('stringer',[-w/2,0,z],[w/2,0,z],.085);
    for (const side of [-1,1]) {
      const x=side*w/2;
      rod('stringer',[x,0,.085],[x,0,p],.08);
      rod('handrail',[x,h,.07],[x,h,p],.055);
      rod('brace',[x,-.54,.04],[x,-.03,p-.05],.061);
      each(design.side_pickets+1,i=>{
        const z=.07+(p-.07)*i/design.side_pickets;
        rod('picket',[x,0,z],[x,h,z],.028);
      });
    }
    rod('handrail',[-w/2,h,p],[w/2,h,p],.055);
    each(design.front_pickets+1,i=>{
      const x=-w/2+w*i/design.front_pickets;
      rod('picket',[x,0,p],[x,h,p],.026);
    });
    each(design.deck_bars,i=>{
      const x=-w/2+w*(i+.5)/design.deck_bars;
      rod('grate',[x,0,.06],[x,0,p],.04);
    });
    return members;
  }
  const {width_m:w,height_m:h,depth_m:d,divisions:n,gauge_m:g}=design;
  const v=s.profiles.indexOf(design.profile);
  // Some mounts sit at the edge of the assembly rather than its visual centre.
  let shift = s.family === 'pit' || s.family === 'rack' ? [0,0,d/2] :
    s.family === 'balcony' ? [0,0,.35] : [0,0,0];
  if (s.mount_reach_m) {
    shift=[0,0,s.mount_reach_m];
    // A standoff crosses the depth of the surviving stone or iron relief. The
    // mating end starts at the surveyed surface and the outer end meets the bed.
    const pins = s.family==='brackets' ? Array.from({length:n},(_,i)=>spread(i,n,w-g*4)) :
      s.family==='arch' ? [0,w] : s.family==='lintel' || s.family==='sill' ? [-w*.24,w*.24] : [0];
    const lift=s.family==='brackets'?h*.10:0;
    for(const x of pins) beam('mount-pin',[x,lift,0],[x,lift,shift[2]+.002],.016,.016,
      ['arch','lintel','sill'].includes(s.family)?stone:steel);
    // The central setting block is also the named architectural datum.
    if (!pins.includes(0) || lift) {
      beam('mount-pin',[0,0,0],[0,0,shift[2]+.002],.014,.014,steel);
      if (lift) beam('setting-block',[0,0,shift[2]],[0,lift,shift[2]],.02,.02,steel);
    }
  }
  if (s.family==='stair') shift=[0,0,s.lower_apron_m];
  if (s.family==='ladder') {
    shift=[0,-.054,0];
    beam('hanger',[0,0,0],[0,-.054,0],g*1.8,g*1.8);
  }
  const shifted = p => p.map((c,i)=>c+shift[i]);
  const context={w,h,d,n,g,v,
    box:(role,x,y,z,...rest)=>box(role,...shifted([x,y,z]),...rest),
    beam:(role,a,b,...rest)=>beam(role,shifted(a),shifted(b),...rest)};
  if(s.family==='balcony') beam('wall-tie',[0,0,0],[0,0,.35],.017);
  if(s.family==='stair') {
    const aprons=[[0,0,s.lower_apron_m],[w,h,s.upper_apron_m]];
    for(const [x,y,reach] of aprons) context.box('bridge-plate',x,y-.015,-reach/2,.40,.03,reach,steel);
  }
  recipes[s.family](context);
  return members;
}

function balcony({w,h,d,n,g,v,box,beam}) {
  for (const z of [0,d]) box('stringer',0,0,z,w,.09,g*2,iron);
  for (const k of [-1,1]) {
    const x=k*w/2;
    box('stringer',x,0,d/2,g*2,.09,d,iron);
    box('handrail',x,h,d/2,g*1.5,g*1.5,d,iron);
    beam('brace',[x,-.47,0],[x,-.04,d-.06],g*1.65);
    each(Math.ceil(d/.19)+1,i=>{
      const z=i*d/Math.ceil(d/.19);
      box('picket',x,h/2,z,g,h,g,iron);
    });
  }
  const gates = [-1.1,1.1], gap=.42;
  const railSpans=[[-w/2,gates[0]-gap/2],[gates[0]+gap/2,gates[1]-gap/2],[gates[1]+gap/2,w/2]];
  for(const [l,r] of railSpans) {
    box('handrail',(l+r)/2,h,d,r-l,g*1.7,g*1.7,iron);
    box('knee-rail',(l+r)/2,h*(.24+.12*v),d,r-l,g,g,steel);
  }
  for(const x of gates) box('landing',x,-.018,(d+1.05)/2,gap,.036,1.05-d,steel);
  // Profiles change the rail course and the alternating knot rhythm.

  each(n+1,i=>{
    const x=spread(i,n+1,w);
    if (gates.some(c=>Math.abs(c-x)<gap/2)) return;
    box('picket',x,h/2,d,g,h,g,iron);
    if (i%(4-v)===0) box('knuckle',x,h*.68,d,g*1.9,g*2.8,g*1.9,steel);
  });
  each(n+6+2*v,i=>box('grate',spread(i,n+6+2*v,w-.09),0,d/2,g,.05,d,steel));
}

function stair({w,h,d,n,g,v,beam,box}) {
  // The two landing centres are the ends of the rising near stringer.
  for (const z of [0,d]) {
    beam('stringer',[0,0,z],[w,h,z],g*2,g*1.3);
    beam('handrail',[0,.65,z],[w,h+.65,z],g);
    for (let i=0;i<=n;i+=2) {
      const t=i/n;
      beam('newel',[t*w,t*h,z],[t*w,t*h+.65,z],g*.76);
    }
  }
  for (const [x,y] of [[0,0],[w,h]]) box('landing',x,y-.015,d/2,.40,.030,d,steel);
  each(n,i=>{
    const t=(i+.5)/n;
    box('tread',t*w,t*h,d/2,w/n*1.10,g*1.4,d,steel);
    box('nosing',t*w-w/n*.48,t*h+g*.55,d/2,g,g*.6,d,zinc);
    if (v>0 && i%(4-v)===0) beam('tie',[t*w,t*h,0],[t*w+w/n,t*h+.33,d*.04],g*.8);
  });
}

function ladder({w,h,d,n,g,v,box,beam}) {
  // Origin on the upper wall plate. Ladder descends towards the shop floor.
  box('mount',0,0,0,w+g*2,g*3,g*2,steel);
  for (const k of [-1,1]) {
    const x=k*w/2;
    beam('stand-off',[x,0,0],[x,0,d],g*1.4);
    beam('stile',[x,0,d],[x,-h,d],g*1.45,g*1.1);
    beam('heel',[x,-h,d],[x,-h+.13,d+.065],g,g,steel);
  }
  each(n,i=>box('rung',0,-(i+.5)*h/n,d,w,g*(1.1+v*.2),g*1.5,zinc));
}

function brackets({w,h,d,n,g,v,box,beam}) {
  box('backing',0,h*.10,0,w,g*2,g*2,iron);
  each(n,i=>{
    const x=spread(i,n,w-g*4);
    box('wall-plate',x,h*.40,0,g*3,h*.8,g*2,steel);
    box('capital',x,h,d/2,g*4.2,g*2.4,d,zinc);
    beam('haunch',[x,h*.17,0],[x,h-g,d*.93],g*2.4,g*2.4,steel);
    box('heel',x,h*(.53+.10*v),d*.23,g*3.4,g*2,d*.46,iron);
  });
}

function dentils({w,h,d,n,g,v,box}) {
  box('fillet',0,0,0,w,g,g,zinc);
  box('bed',0,h-g/2,d/2,w,g,d,steel);
  each(n,i=>{
    const x=-w/2+(i+.5)*w/n;
    const tall=h*(i%(4-v)===0?1:.77);
    box('tooth',x,h-tall/2,d*.49,w/n*(.46+.06*v),tall,d*.96,iron);
    box('face',x,h-tall+g/2,d*.56,w/n*.52,g,d*.87,zinc);
  });
}

function lintel({w,h,d,n,g,v,box}) {
  box('bed',0,g/2,d/2,w,g,d,buff);
  box('hood',0,h-g/2,d/2,w+g,g,d,buff);
  each(n,i=>{
    const x=spread(i,n,w-w/n), mid=i===Math.floor(n/2);
    box('ashlar',x,h/2,d*.39,w/n-.007,h-g*1.35,d*.76,mid?buff:stone);
    if (mid||i%(4-v)===0) box('boss',x,h*.52,d*.78,w/n*.56,g*1.6,d*.22,buff);
  });
}

function sill({w,h,d,n,g,v,box}) {
  box('stool',0,g/2,d*.35,w*.93,g,d*.72,stone);
  box('nose',0,h-g/2,d*.5,w+g,g,d,buff);
  box('throat',0,h*.57,d*.42,w,h*.34,d*.84,stone);
  each(n,i=>box('corbel',spread(i,n,w*.86),h*.31,d*(.33+.035*v),w/(n*2.4),h*.56,d*.63,buff));
}

function arch({w,h,d,n,g,v,beam,box}) {
  // Origin is the left spring. Chorded intrados, outer course and radial keyed joints.
  const at=(a,r,z)=>[w/2-Math.cos(a)*w/2*r,Math.sin(a)*h*r,z];
  for (const k of [0,1]) box('impost',k*w,0,d*.4,g*4,g*2,d,buff);
  each(n,i=>{
    const a=Math.PI*i/n,b=Math.PI*(i+1)/n, key=i===Math.floor(n/2);
    beam(key?'keystone':'voussoir',at(a+.006,1,d*.49),at(b-.006,1,d*.49),g*(key?2.9:2.25),d,key?buff:stone);
    beam('hood',at(a,1.11+v*.017,d*.38),at(b,1.11+v*.017,d*.38),g*.83,d*.83,buff);
    if (i%2===0) beam('joint',at(a,.95,d*.62),at(a,1.11,d*.62),g*.42,d*.66,buff);
  });
}

function storefront({w,h,d,n,g,v,box}) {
  box('plinth',0,g*2,d/2,w,g*4,d,timber);
  box('head',0,h-g,d/2,w,g*2,d,steel);
  const rail=h*(.69+v*.055);
  each(n,i=>{
    const x=-w/2+(i+.5)*w/n;
    box('glass',x,(h+g*2)/2,d*.17,w/n-g*.86,h-g*5,d*.28,i%3===0?darkPane:pane);
    box('kickplate',x,h*.11,d*.5,w/n-g*.95,h*.17,d*.32,timber);
    box('crossbar',x,rail,d*.74,w/n,g,d*.45,steel);
  });
  each(n+1,i=>box('mullion',spread(i,n+1,w-g),h/2,d*.64,g,h,d*.65,zinc));
}

function transom({w,h,d,n,g,v,box,beam}) {
  for (const y of [g*.9,h-g*.9]) box('rail',0,y,d/2,w,g*1.8,d,timber);
  each(n,i=>{
    const x=-w/2+(i+.5)*w/n;
    box('glass',x,h/2,d*.35,w/n-g,h-g,d*.40,pane);
    if (i%2===v%2) beam('lead',[x-w/n*.40,g,d*.68],[x+w/n*.40,h-g,d*.68],g*.42,g*.55,brass);
  });
  each(n+1,i=>box('muntin',spread(i,n+1,w-g),h/2,d*.65,g,h,d*.6,zinc));
}

function door({w,h,d,n,g,v,box}) {
  // The leaf height varies below a fixed casing that seats the independent fanlight.
  const casing=2.20;
  box('casing',0,(h+casing)/2,d*.5,w,casing-h,d,timber);
  box('head-bead',0,casing-g/2,d*.70,w,g,d*.63,brass);
  box('threshold',0,g/2,d/2,w,g,d,granite);
  for(const k of [-1,1]) box('jamb',k*(w-g)/2,h/2,d*.52,g,h,d,timber);
  box('head',0,h-g/2,d*.52,w,g,d,timber);
  box('pane',0,h*.63,d*.25,w-g*2,h*.65,d*.4,pane);
  box('kickplate',0,h*.18,d*.52,w-g*2,h*.31,d*.75,timber);
  each(n,i=>box('reed',spread(i,n,w*.73),h*.18,d*.88,g*.47,h*.24,d*.16,brass));
  box('meeting-rail',0,h*(.36+.025*v),d*.53,w-g,g*1.35,d*.85,timber);
  box('pull',w*.34,h*.51,d*1.03,g*.7,h*.16,d*.25,brass);
}

function awning({w,h,d,n,g,v,box,beam}) {
  box('wall-rail',0,0,0,w,g*2,g*2,steel);
  for(const k of [-1,1]) {
    const x=k*(w-g)/2;
    beam('stay',[x,-h*1.8,0],[x,-h,d],g);
    beam('rafter',[x,0,0],[x,-h,d],g);
  }
  each(n,i=>{
    const x=-w/2+(i+.5)*w/n;
    const color=(i+v)%(v===2?3:2)===0?cream:canvas;
    // This chord lies in YZ, leaving its local X width horizontal.
    beam('cloth',[x,0,0],[x,-h,d],w/n-.003,g*.65,color);
    box('valance',x,-h-g*1.7,d,w/n-.004,g*(3+(i%2)*.5),g*.69,color);
  });
  box('roller',0,-h,d,w,g*1.6,g*1.7,timber);
}

function stoop({w,h,d,n,g,v,box,beam}) {
  each(n,i=>{
    const rise=h*(n-i)/n,z=d*(i+.5)/n;
    box('riser',0,rise/2,z,w,rise,d/n,stone);
    box('tread',0,rise-g/2,z+g*.3,w+g,g,d/n+g*.6,buff);
  });
  for(const k of [-1,1]) {
    const x=k*(w/2-g);
    for(const t of [0,.5,1]) beam('post',[x,h*(1-t),t*d],[x,h*(1-t)+.52,t*d],g);
    beam('rail',[x,h+.52,0],[x,.52,d],g*(1.1+.16*v));
  }
}

function cellar({w,h,d,n,g,v,box,beam}) {
  box('sill',0,g/2,0,w,g,g*2,granite);
  for(const k of [-1,1]) {
    const x=k*w/4;
    beam('leaf',[x,h,0],[x,g,d],w/2-g*.5,g*1.4,steel);
    each(n,i=>{
      const t=(i+.5)/n;
      box('batten',x,h*(1-t)+g*(1+t),t*d,w*.45,g,g*1.5,zinc);
    });
    box('hinge',k*w*.43,h+g,0,g*2,g*1.6,g*3,iron);
    box('pull',k*w*.10,h*.48+g*2,d*.54,g*(1.5+v*.25),g,g*3,brass);
  }
}

function rail({w,h,d,n,g,v,box}) {
  box('footing',0,g,d/2,w,g*2,d,granite);
  for(const y of [g*3,h*(.23+.08*v),h]) box('rail',0,y,d/2,w,g*1.5,g*1.8,iron);
  each(n+1,i=>{
    const x=spread(i,n+1,w-g*2);
    box('spindle',x,h/2,d/2,g,h,g,iron);
    if(i%3===0) box('collar',x,h*.78,d/2,g*2,g*1.65,g*2,steel);
  });
}

function lamp({w,h,d,n,g,v,box,beam}) {
  box('plinth',0,h*.032,0,d,h*.064,d,iron);
  box('pedestal',0,h*.103,0,d*.7,h*.08,d*.7,steel);
  box('standard',0,h*.46,0,g*2.6,h*.78,g*2.6,iron);
  for (const t of [.13,.18,.82,.86]) box('collar',0,h*t,0,g*4.3,g*1.15,g*4.3,zinc);
  const at=t=>[w*(1-Math.cos(t*Math.PI))*.5,h*(.85+.14*Math.sin(t*Math.PI)),0];
  each(n,i=>beam('crook',at(i/n),at((i+1)/n),g,g,iron));
  box('shade',w,h*.83,0,d*1.05,g*1.5,d,iron);
  box('globe',w,h*.80,0,d*(.63+.07*v),h*.06,d*.65,cream);
  box('finial',w,h*.76,0,g*2,g*1.5,g*2,brass);
}

function hydrant({w,h,d,n,g,v,box,beam}) {
  box('flange',0,g,0,w*.8,g*2,d,iron);
  box('barrel',0,h*.44,0,w*.46,h*.77,d*.65,'#995840');
  for(const t of [.17,.65,.77]) box('collar',0,h*t,0,w*.55,g*1.5,d*.76,iron);
  for(const k of [-1,1]) {
    beam('nozzle',[0,h*.53,0],[k*w/2,h*.53,0],d*.47,d*.5,'#9d6748');
    box('cap',k*w*.48,h*.53,0,g*1.5,d*.56,d*.56,brass);
  }
  box('bonnet',0,h*.85,0,w*.48,h*.15,d*.66,'#995840');
  box('nut',0,h*.96,0,g*2.5,h*.08,g*2.5,brass);
  each(n,i=>{
    const a=2*Math.PI*i/n;
    box('bolt',Math.cos(a)*w*.30,g*2,Math.sin(a)*d*.39,g,g*(1+.2*v),g,zinc);
  });
}

function pit({w,h,d,n,g,v,box}) {
  // Empty centre admits the trunk. The long rims carry the removable grating leaves.
  for(const k of [-1,1]) {
    box('rim',0,h/2,k*d/2,w,h,g*2,granite);
    box('rim',k*w/2,h/2,0,g*2,h,d,granite);
    box('bearer',0,h*.6,k*d*.22,w*.94,g,g,steel);
    each(n,i=>{
      const x=spread(i,n,w-g*5);
      const clear=Math.abs(x)<w*.18?d*(.18+.02*v):g*.4;
      const end=d/2-g;
      box('grate',x,h*.87,k*(clear+end)/2,g,g,end-clear,iron);
    });
  }
  // The slot origin coincides with the centre of the near rim.
}

function tree({w,h,d,n,g,v,box,beam}) {
  const fork=[w*.035,h*.49,0];
  beam('trunk',[0,0,0],fork,g*3,g*3,timber);
  beam('leader',fork,[w*.06,h*.85,d*.05],g*1.8,g*1.8,timber);
  each(n,i=>{
    const t=(i+.5)/n,a=i*2.39996+v*.53;
    const b=[w*(.18+.19*(1-t))*Math.cos(a),h*(.62+.32*t),d*.34*Math.sin(a)];
    const start=[fork[0],h*(.34+.40*t),0];
    beam('bough',start,b,g*(1.05-.35*t),g,timber);
    for(const k of [-1,1]) {
      const tip=[b[0]+w*.10*Math.cos(a+k*.72),b[1]+h*.072,b[2]+d*.14*Math.sin(a+k*.72)];
      beam('twig',b,tip,g*.47,g*.47,timber);
      const size=(1-t*.45)*g*(3.8+v*.6);
      box('leaf-cluster',tip[0],tip[1],tip[2],size*1.4,size,size*1.1,
        ['#687b52','#788b62','#526c51'][(i+(k+1)/2)%3]);
    }
  });
}

function rack({w,h,d,n,g,v,beam,box}) {
  // Two rows of sockets support a run of inverted-U hoops.
  for(const k of [-1,1]) box('base',0,g/2,k*d/2,w,g,g*3,steel);
  each(n,i=>{
    const x=spread(i,n,w-g*4),shoulder=h*(.73+v*.04);
    for(const k of [-1,1]) {
      box('shoe',x,g,k*d/2,g*2.8,g*2,g*2.8,zinc);
      beam('leg',[x,g,k*d/2],[x,shoulder,k*d/2],g);
      beam('bend',[x,shoulder,k*d/2],[x,h,k*d*.29],g);
    }
    beam('crown',[x,h,-d*.29],[x,h,d*.29],g);
  });
}

function standpipe({w,h,d,n,g,v,box,beam}) {
  box('backplate',0,h*.4,0,w*.85,h*.80,g*1.5,iron);
  beam('feed',[0,h*.37,0],[0,h*.37,d*.75],g*3,g*3,steel);
  for(const k of [-1,1]) {
    beam('wye',[0,h*.38,d*.57],[k*w*.38,h*.68,d*.86],g*2,g*2,brass);
    box('cap',k*w*.38,h*.68,d*.90,g*3,g*3,d*.2,brass);
    each(n,i=>{
      const t=i/(n-1);
      box('chain',k*w*(.38-.30*t),h*(.68-.39*Math.sin(t*Math.PI)-.28*t),d*(.90-.33*t),g*.7,g*(1+v*.1),g*.65,steel);
    });
  }
}

function mailbox({w,h,d,n,g,v,box,beam}) {
  box('shoe',0,g/2,0,w*.84,g,d*.8,iron);
  for(const k of [-1,1]) box('leg',k*w*.31,h*.20,0,g*2,h*.4,d*.40,iron);
  box('case',0,h*.59,0,w,h*.49,d,'#486475');
  each(n,i=>{
    const a=Math.PI*i/n,b=Math.PI*(i+1)/n;
    const at=t=>[0,h*.82+h*.16*Math.sin(t),Math.cos(t)*d*.5];
    beam('hood',at(a),at(b),w,g,'#536f80');
  });
  box('mouth',0,h*(.70+.018*v),d*.508,w*.66,g,d*.055,iron);
  box('pull',0,h*.655,d*.55,w*.42,g*.65,d*.10,zinc);
}

function bollards({w,h,d,n,g,v,box}) {
  // Origin is the first flush pavement socket.
  each(n,i=>{
    const x=i*w/(n-1);
    box('socket',x,g,0,d,g*2,d,granite);
    box('shaft',x,h*.46,0,d*.63,h*.88,d*.63,iron);
    box('collar',x,h*(.65+.08*v),0,d*.81,g*1.6,d*.81,zinc);
    box('head',x,h*.94,0,d*.79,h*.12,d*.79,iron);
  });
}

function kerb({w,h,d,n,g,v,box}) {
  each(n,i=>{
    const x=(i+.5)*w/n, narrow=w/n-g*.30;
    box('block',x,h*.44,0,narrow,h*.88,d,granite);
    box('arris',x,h*.92,-d*.06,narrow,h*.16,d*.87,buff);
    if(i%(4-v)===0) box('scupper',x,h*.33,d*.49,w/n*.22,g*.82,d*.04,iron);
  });
}

function crosswalk({w,h,d,n,g,v,box}) {
  // First stripe centre is the reference pin at the edge of the junction.
  each(n,i=>{
    const z=i*d/(n-1), tread=d/(n-1)*(.40+.035*v);
    // Worn paint splits in three; the construction joints stay asphalt-coloured.
    const spans=[.28,.44,.28];
    let left=-w/2;
    for(const [j,span] of spans.entries()) {
      const width=w*span;
      box(['left-panel','middle-panel','right-panel'][j],left+width/2,h/2,z,width-g,h,tread,j===1?'#d8d1be':'#c8c3b1');
      left+=width;
    }
  });
}

function frontage({w,h,d,n,g,v,box}) {
  box('base',0,g/2,d/2,w,g,d,granite);
  const levels=4,story=h/levels,bay=w/n;
  for(let j=0;j<levels;j++) {
    const bottom=j*story;
    box('belt',0,bottom+story*.94,d*.54,w,g*(j===3?3:1.4),d*.94,j===3?steel:stone);
    each(n,i=>{
      const x=spread(i,n,w-bay), opening=bay*(j===0?.82:.58+v*.04);
      box('reveal',x,bottom+story*.52,d*.23,opening+g*2,story*.71,d*.43,timber);
      box('sash',x,bottom+story*.52,d*.48,opening,story*.65,d*.13,i%2===j%2?pane:darkPane);
      box('muntin',x,bottom+story*.52,d*.62,g,story*.65,d*.19,steel);
      box('meeting-rail',x,bottom+story*(.54+.022*v),d*.63,opening,g,d*.19,steel);
      box('sill',x,bottom+story*.17,d*.56,opening+g*3,g*1.8,d*.96,buff);
    });
  }
}

const recipes = {balcony,stair,ladder,brackets,dentils,lintel,sill,arch,storefront,transom,door,
  awning,stoop,cellar,rail,lamp,hydrant,pit,tree,rack,standpipe,mailbox,bollards,kerb,crosswalk,frontage};
