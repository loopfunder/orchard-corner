import * as T from '../vendor/three.mjs';
import {validate} from './balcony.mjs';
const canvas=document.querySelector('canvas'),status=document.querySelector('#status');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,1,.08,300);
scene.background=new T.Color(0xbbcdd8);
let renderer;
try{renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});}
catch(e){status.textContent='3D unavailable on this device. Download the Blender source below.';throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
scene.add(new T.HemisphereLight(0xf4f4ff,0xb7a390,2.1));
const sun=new T.DirectionalLight(0xffeccd,2.2);sun.position.set(19,36,27);scene.add(sun);
const vec=(x,y,z)=>new T.Vector3(x,y,z);
const w=20.34;
let yaw=0,pitch=0, ready=false,part=null;
const views={
 corner:[[31,2.0,29],[10.3,7.6,-1]],
 balcony:[[19.1,1.70,8.4],[w*.765,4.4,.4]],
 delancey:[[30.5,1.70,-13],[18.3,6.2,-4]]
};
function pose(id){
 if(!views[id])id='corner';
 const [p,t]=views[id];camera.position.set(...p);
 if(id==='corner'&&innerWidth<650)camera.position.add(vec(9,0,13));
 const d=vec(...t).sub(camera.position).normalize();yaw=Math.atan2(-d.x,-d.z);pitch=Math.asin(d.y);
 for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===id));
}
function resize(){const {width,height}=canvas.getBoundingClientRect();renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe(canvas);resize();pose(location.hash.slice(1));
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{history.replaceState(null,'','#'+b.dataset.view);pose(b.dataset.view);canvas.focus({preventScroll:true});};
window.addEventListener('hashchange',()=>pose(location.hash.slice(1)));
const held=new Set(),keys=['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
window.addEventListener('keydown',e=>{if(keys.includes(e.code)&&!e.ctrlKey&&!e.metaKey){e.preventDefault();held.add(e.code);}});
window.addEventListener('keyup',e=>held.delete(e.code));window.addEventListener('blur',()=>held.clear());
for(const b of document.querySelectorAll('[data-key]')){
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.add(b.dataset.key);};
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>held.delete(b.dataset.key);
}
let drag=null;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];};
canvas.onpointerup=canvas.onpointercancel=()=>drag=null;
canvas.onpointermove=e=>{if(drag){yaw-=(e.clientX-drag[0])*.004;pitch=Math.max(-1.3,Math.min(1.35,pitch-(e.clientY-drag[1])*.0035));drag=[e.clientX,e.clientY];}};
function allowed(x,z){return x>=-12&&x<=49&&z>=-25&&z<=51&&!(x>=-7.25&&x<=w+.25&&z<=.25&&z>=-15.1);}
let stamp=0;
renderer.setAnimationLoop(now=>{
 const dt=Math.min(.05,(now-stamp)/1000);stamp=now;
 const forward=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'));
 const right=Number(held.has('KeyD'))-Number(held.has('KeyA'));
 yaw+=1.6*dt*(Number(held.has('ArrowLeft'))-Number(held.has('ArrowRight')));
 const speed=dt*3.4/Math.max(1,Math.hypot(forward,right));
 const x=camera.position.x+speed*(-Math.sin(yaw)*forward+Math.cos(yaw)*right);
 const z=camera.position.z+speed*(-Math.cos(yaw)*forward-Math.sin(yaw)*right);
 if(allowed(x,camera.position.z))camera.position.x=x;if(allowed(camera.position.x,z))camera.position.z=z;
 camera.rotation.order='YXZ';camera.rotation.set(pitch,yaw,0,'YXZ');renderer.render(scene,camera);
});
const steel=new T.MeshStandardMaterial({color:0x34383a,roughness:.69,metalness:.30}),cube=new T.BoxGeometry();
function fit(design){
 const d=validate(design), bars=[],cx=w*.765,el=4.04,W=d.width_m,P=d.projection_m,H=d.rail_height_m;
 const bar=(a,b,thickness,depth=thickness)=>{const A=vec(...a),B=vec(...b),delta=B.clone().sub(A),obj=new T.Object3D();obj.position.copy(A).lerp(B,.5);obj.quaternion.setFromUnitVectors(vec(0,1,0),delta.clone().normalize());obj.scale.set(thickness,delta.length(),depth);obj.updateMatrix();bars.push(obj.matrix);};
 for(const z of [P,.1])bar([cx-W/2,el,z],[cx+W/2,el,z],.085);
 for(const side of [-1,1]){
  const x=cx+side*W/2;
  bar([x,el,.085],[x,el,P],.08);bar([x,el+H,.07],[x,el+H,P],.055);
  bar([x,el-.54,.04],[x,el-.03,P-.05],.061);
  for(let i=0;i<=d.side_pickets;i++){let z=.07+(P-.07)*i/d.side_pickets;bar([x,el,z],[x,el+H,z],.028);}
 }
 bar([cx-W/2,el+H,P],[cx+W/2,el+H,P],.055);
 for(let i=0;i<=d.front_pickets;i++){let x=cx-W/2+W*i/d.front_pickets;bar([x,el,P],[x,el+H,P],.026);}
 for(let i=0;i<d.deck_bars;i++){let x=cx-W/2+W*(i+.5)/d.deck_bars;bar([x,el,.06],[x,el,P],.04);}
 if(part){scene.remove(part);part.dispose();}
 part=new T.InstancedMesh(cube,steel,bars.length);bars.forEach((mat,i)=>part.setMatrixAt(i,mat));scene.add(part);
}
async function json(url){const r=await fetch(url);if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
let loadingToken=0;
async function start(){
 try{
 const gltf=await new T.GLTFLoader().loadAsync('assets/corner.glb');scene.add(gltf.scene);ready=true;
 const token=loadingToken;
 const id=new URLSearchParams(location.search).get('proposal');
 if(id){
  if(!/^[1-9][0-9]{0,6}$/.test(id))throw Error('Invalid proposal');
  const repo='https://api.github.com/repos/loopfunder/orchard-corner';
  const pr=await json(repo+'/pulls/'+id);
  if(pr.title!=='orchard-balcony'||!/^[0-9a-f]{40}$/.test(pr.head.sha)||pr.base.ref!=='main')throw Error('Wrong ticket');
  const data=await json('https://raw.githubusercontent.com/loopfunder/orchard-corner/'+pr.head.sha+'/parts/orchard-balcony.json');
  if(token!==loadingToken)return;fit(data);status.textContent='Balcony proposal · PR #'+id;return;
 }
 const data=await json('parts/catalog.json');if(token!==loadingToken)return;
 if(data.balcony){fit(data.balcony);status.textContent='Built corner · Balcony fitted';}else status.textContent='Starter corner · Balcony slot open';
 }catch(e){status.textContent=ready?'Corner loaded · Part unavailable':'Could not load the corner · Reload to retry';console.error(e);}
}
document.querySelector('#file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>4096)throw Error('File exceeds 4 KiB');const d=JSON.parse(await f.text());fit(d);loadingToken++;pose('balcony');status.textContent='Local balcony preview';}catch(err){status.textContent='Part rejected · '+err.message;}};
start();
