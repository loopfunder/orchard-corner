import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { effectiveItem } from '../viewer/design-check.mjs';
import { memberBox } from './desk-check/lib/geometry.mjs';
import { buildMembers, previewDesign } from '../viewer/geometry.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dot = (a, b) => a.reduce((sum, x, i) => sum + x*b[i], 0);
const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
const unit = a => a.map(x => x / Math.hypot(...a));
const scale = (v,s) => v.map(n => n*s);
const add = (a,b) => a.map((n,i) => n+b[i]);
const diff = (a,b) => a.map((n,i) => n-b[i]);

function corners(member) {
  const {center,basis,half}=memberBox(member);
  return [-1,1].flatMap(y => [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z]) =>
    [x,y,z].reduce((p,sign,i)=>add(p,scale(basis[i],sign*half[i])),center)));
}

const faces = [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
const crcTable = Uint32Array.from({length:256}, (_,n) => {
  for (let b=0;b<8;b++) n = n&1 ? 0xedb88320 ^ (n>>>1) : n>>>1;
  return n>>>0;
});
function chunk(name, bytes) {
  const data = Buffer.concat([Buffer.from(name), bytes]);
  let crc = 0xffffffff;
  for (const b of data) crc = crcTable[(crc^b)&255] ^ (crc>>>8);
  const size = Buffer.alloc(4), sum = Buffer.alloc(4);
  size.writeUInt32BE(bytes.length);
  sum.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([size,data,sum]);
}
function png(rgb, width, height) {
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height,4);
  header[8]=8; header[9]=2;
  const stride=width*3, rows=Buffer.alloc((stride+1)*height);
  for (let y=0;y<height;y++) rgb.copy(rows,(stride+1)*y+1,y*stride,(y+1)*stride);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}

function render(members, ghost, height=132, zoom=1) {
  const width=256, samples=2, W=width*samples, H=height*samples;
  const background=[240,237,226], eye=unit([.49,.46,1]), right=unit(cross([0,1,0],eye)), up=cross(eye,right);
  const light=unit([-.4,.9,.7]);
  const meshes=members.map(m => {
    const points=corners(m);
    return {points,coords:points.map(p=>[dot(p,right),-dot(p,up),dot(p,eye)]),color:m.color};
  });
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const mesh of meshes) for(const [x,y] of mesh.coords) {
    x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
  }
  const fit=zoom*Math.min((W-28)/(x1-x0),(H-20)/(y1-y0));
  const pixels=Buffer.alloc(W*H*3), depths=new Float64Array(W*H).fill(-Infinity);
  for(let i=0;i<pixels.length;i+=3) pixels.set(background,i);
  function triangle(a,b,c,color) {
    const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],area=dx*ey-dy*ex;
    if(Math.abs(area)<1e-8)return;
    for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));y<=Math.min(H-1,Math.ceil(Math.max(a[1],b[1],c[1])));y++)
      for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));x<=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0])));x++) {
        const u=((x+.5-a[0])*ey-(y+.5-a[1])*ex)/area,v=(dx*(y+.5-a[1])-dy*(x+.5-a[0]))/area;
        if(u<0||v<0||u+v>1)continue;
        const depth=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]),i=y*W+x;
        if(depth>depths[i]) { depths[i]=depth; pixels.set(color,i*3); }
      }
  }
  for(const mesh of meshes) {
    const coords=mesh.coords.map(([x,y,z])=>[(x-(x0+x1)/2)*fit+W/2,(y-(y0+y1)/2)*fit+H/2,z]);
    let hex=typeof mesh.color==='number'?mesh.color:parseInt(mesh.color.replace('#',''),16);
    const rgb=[(hex>>16)&255,(hex>>8)&255,hex&255];
    const brightness=dot(rgb,[.30,.59,.11]);
    const base=ghost?[45+.54*brightness,65+.55*brightness,55+.56*brightness]:rgb;
    for(const face of faces) {
      const [a,b,c]=face.map(i=>mesh.points[i]);
      const normal=unit(cross(diff(b,a),diff(c,a)));
      const shade=.69+.38*Math.max(0,dot(normal,light));
      const color=base.map(v=>Math.min(255,Math.round(v*shade+(ghost?15:4))));
      const [p,q,r,s]=face.map(i=>coords[i]);
      triangle(p,q,r,color);triangle(p,r,s,color);
    }
  }
  const rgb=Buffer.alloc(width*height*3);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) for(let c=0;c<3;c++) {
    const i=3*(2*y*W+2*x)+c;
    rgb[3*(y*width+x)+c]=(pixels[i]+pixels[i+3]+pixels[i+3*W]+pixels[i+3*W+3])/4;
  }
  return png(rgb,width,height).toString('base64');
}

export function thumbnail(item, design) {
  const built=Boolean(design), members=buildMembers(item,design??previewDesign(item));
  const boxes=members.map(memberBox);
  const span=i=>Math.max(...boxes.map(b=>b.max[i]))-Math.min(...boxes.map(b=>b.min[i]));
  const longRun=span(0)>12*Math.max(span(1),span(2));
  const picture=(height,y,zoom)=>`<image y="${y}" width="256" height="${height}" href="data:image/png;base64,${render(members,!built,height,zoom)}"/>`;
  const art=longRun ? picture(44,9,1)+picture(65,67,7)+
    '<path d="M10 58h236" stroke="#c4c5b6"/><text x="9" y="71" fill="#354a41" font-family="system-ui,sans-serif" font-size="8">CENTRE DETAIL</text>' : picture(132,0,1);
  const [x,y,z]=item.spec.anchor.at;
  // A small elevation and a plan locate both wall and pavement tickets.
  const ex=(9+(x+20.5)*2.4).toFixed(1), ey=(167-y*1.43).toFixed(1);
  const px=(138+(x+20.5)*2.15).toFixed(1), py=(146+z*1.6).toFixed(1);
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 174" role="img"><title>${escape(item.title)} · ${built?'Built':item.detail.tier+' slot'}</title>
<rect width="256" height="174" fill="#f0ede2"/>${art}
<path fill="#dfded0" stroke="#a7ac9e" d="M9 167v-21h16v3h16v-3h17v-4h49v25z M138 146v-7h88v7z"/>
<path d="M8 168h113m17-15h94" fill="none" stroke="#a7ac9e"/><g fill="#ac472e" stroke="#fff7dd" stroke-width="1"><circle cx="${ex}" cy="${ey}" r="3.5"/><circle cx="${px}" cy="${py}" r="3.5"/></g>
<text x="9" y="12" font-family="system-ui,sans-serif" font-weight="650" font-size="9" letter-spacing="1.1" fill="#354a41">${built?'BUILT':item.detail.tier.toUpperCase()}</text></svg>\n`;
  if(Buffer.byteLength(svg)>=20000) throw Error(`${item.item_id} thumbnail exceeds 20 KB`);
  return svg;
}
export function writeThumbnail(root,item,design) {
  const dir=join(root,'thumbs'), id=item.item_id;
  const path=`thumbs/${design?'':'slot-'}${id}.svg`;
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(root,path),thumbnail(item,design));
  rmSync(join(dir,`${design?'slot-':''}${id}.svg`),{force:true});
  return path;
}
if(import.meta.main) {
  const {validateCatalogue}=await import('./desk-check/template-check.mjs');
  const built=new Map(validateCatalogue().map(row=>[row.item.item_id,row]));
  for(const file of readdirSync(join(root,'desk/items')).filter(f=>f.endsWith('.json')).sort()) {
    const item=JSON.parse(readFileSync(join(root,'desk/items',file),'utf8'));
    const installation=built.get(item.item_id);
    writeThumbnail(root,installation?.item??effectiveItem(item),installation?.design??null);
  }
}
