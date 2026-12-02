import {slotLabel} from './activity.mjs';
import {arrivalFrame} from './live.mjs';
import * as T from '../vendor/three.mjs';
import {buildMembers, previewDesign} from './geometry.mjs';
import {partCameraPlan} from './focus.mjs';

const vec = (x, y, z) => new T.Vector3(x, y, z);
const up = vec(0, 1, 0);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const views = {
  corner: [[31, 2, 29], [10.3, 7.6, -1]],
  balcony: [[19.1, 1.7, 8.4], [15.56, 4.4, .4]],
  delancey: [[30.5, 1.7, -13], [18.3, 6.2, -4]],
};
const viewNames = {overview:'Block overview', corner:'Street corner', balcony:'Orchard balcony', delancey:'Delancey Street', part:'Part detail'};

function partMesh(cube, item, design, ghost) {
  const members = buildMembers(item, design);
  const wire = {color:0x335d59, transparent:true, opacity:.27, depthWrite:false, wireframe:true, roughness:1};
  const glazing = new Set(['glass','pane','sash']);
  function instances(list, options) {
    const mesh = new T.InstancedMesh(cube, new T.MeshStandardMaterial(options), list.length);
    const beam = new T.Object3D(), a = vec(), b = vec(), delta = vec(), color = new T.Color();
    list.forEach((member, i) => {
      a.fromArray(member.a);
      b.fromArray(member.b);
      delta.subVectors(b, a);
      beam.scale.set(member.width, delta.length(), member.depth);
      beam.position.copy(a).lerp(b, .5);
      beam.quaternion.setFromUnitVectors(up, delta.normalize());
      beam.updateMatrix();
      mesh.setMatrixAt(i, beam.matrix);
      if (!ghost) mesh.setColorAt(i, color.set(member.color));
    });
    mesh.computeBoundingBox();
    return mesh;
  }
  if (ghost) return instances(members,wire);
  const mesh = instances(members.filter(m=>!glazing.has(m.role)),{roughness:.76, metalness:.12});
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const panes = members.filter(m=>glazing.has(m.role));
  if (panes.length) {
    const glass = instances(panes,{transparent:true, opacity:.46, depthWrite:false, roughness:.14, metalness:.32});
    glass.receiveShadow = true;
    mesh.add(glass);
    mesh.boundingBox.union(glass.boundingBox);
  }
  return mesh;
}

// Distance along a world-space pointer ray to the first face of a part's box.
function nearFace(origin, dir, box) {
  let front = 0, back = Infinity;
  for (const axis of ['x','y','z']) {
    const min = box.min[axis] - .07, max = box.max[axis] + .07;
    if (Math.abs(dir[axis]) < 1e-8) {
      if (origin[axis] < min || origin[axis] > max) return Infinity;
    } else {
      const a = (min-origin[axis])/dir[axis], b = (max-origin[axis])/dir[axis];
      front = Math.max(front, Math.min(a,b));
      back = Math.min(back, Math.max(a,b));
      if (front > back) return Infinity;
    }
  }
  return front;
}

export function createStreet({onSelect, onClear, onActivate, onReady, onError, onPoint}) {
  const canvas = document.querySelector('canvas');
  const renderer = new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const camera = new T.PerspectiveCamera(45, 1, .08, 400), scene = new T.Scene();
  scene.background = new T.Color(0xc5d4d8);
  scene.add(new T.HemisphereLight(0xf8f5ed, 0xb09c86, 1.55));
  const sun = new T.DirectionalLight(0xffeed0, 2.25);
  sun.position.set(16,30,26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.radius = 2.5;
  sun.shadow.bias = -.0006;
  sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, {left:-16, right:24, top:20, bottom:-10, near:6, far:65});
  scene.add(sun);
  const cube = new T.BoxGeometry();
  cube.computeBoundingBox();
  const records = new Map(), animations = new Map();
  let yaw = 0, pitch = 0, view = 'overview', selected = null, focusedId = null, poseChanged = true;
  const held = new Set();
  let visitors=[], focusPoint=null, dirty=true, checking=false;
  const hotspotLayer = document.querySelector('#hotspots');
  const pad = document.querySelector('.pad');

  function look(position, target) {
    camera.position.copy(position);
    const direction = target.clone().sub(position).normalize();
    yaw = Math.atan2(-direction.x,-direction.z);
    pitch = Math.asin(direction.y);
    poseChanged = true;
  }

  function frame(box, direction) {
    const center = box.getCenter(vec()), out = direction.normalize();
    const right = vec().crossVectors(up,out).normalize(), vertical = vec().crossVectors(out,right);
    const tangent = Math.tan(camera.fov * Math.PI / 360);
    let distance = 2.2;
    for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y]) for (const z of [box.min.z,box.max.z]) {
      const local = vec(x,y,z).sub(center), along = local.dot(out);
      distance = Math.max(distance, along + 1.13 * Math.abs(local.dot(vertical)) / tangent,
        along + 1.13 * Math.abs(local.dot(right)) / (tangent * camera.aspect));
    }
    look(center.clone().addScaledVector(out,distance),center);
  }

  function overview() {
    const bounds = cube.boundingBox.clone().set(vec(-7,0,-15),vec(20.5,17,0));
    for (const r of records.values()) bounds.union(r.mesh.boundingBox);
    frame(bounds,vec(.48,.42,1));
  }

  function setView(id, label) {
    view = Object.hasOwn(views,id) || id === 'part' ? id : 'overview';
    document.querySelector('#camera-name').textContent = label || viewNames[view];
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(b.dataset.view===view));
    pad.hidden = view === 'overview' || view === 'part';
  }
  function pose(id) {
    focusedId = null;
    setView(id === 'part' ? 'overview' : id);
    held.clear();
    if (view === 'overview') overview();
    else {
      const [position,target] = views[view], p = vec(...position);
      if (view === 'corner' && camera.aspect < 1) p.add(vec(8,0,11));
      look(p,vec(...target));
    }
  }
  function locate(id) {
    const record = records.get(id);
    if (!record) return;
    focusedId = id;
    setView('part', 'Close view · ' + record.item.title);
    const plan = partCameraPlan(record.mesh.boundingBox, camera.aspect, camera.fov, record.item.spec);
    look(vec(...plan.position), vec(...plan.target));
    renderPose();
  }
  function emphasize(id) {
    if (id === selected) return;
    for (const [key,opacity] of [[selected,.27],[id,.76]]) {
      const r = records.get(key);
      if (r?.ghost) r.mesh.material.opacity = opacity;
    }
    selected = id;dirty=true;poseChanged=true;
  }
  function settle(mesh) {
    if (reducedMotion.matches) return;
    mesh.material.transparent=true;
    mesh.material.opacity=0;
    for (const pane of mesh.children) pane.material.opacity=0;
    mesh.material.depthWrite=false;
    mesh.position.y=.48;
    mesh.material.emissive.set(0xb66d2e);
    mesh.material.emissiveIntensity=.7;
    animations.set(mesh,performance.now());
  }
  function add(item, design, signature, ghost, arrive) {
    const mesh = partMesh(cube,item,design,ghost);
    scene.add(mesh);
    const pin = document.createElement('button');
    pin.className = 'hotspot';
    pin.type = 'button';
    pin.dataset.id=item.item_id;
    pin.setAttribute('aria-label', item.title + ' · ' + item.detail.tier + ' · ' + item.detail.effort.minutes + ' minutes');
    pin.addEventListener('focus', () => {
      if (!pin.dataset.visible) locate(item.item_id);
      onSelect(item.item_id);
    });
    pin.addEventListener('pointerenter', e=>{if(e.pointerType==='mouse') onSelect(item.item_id);});
    pin.addEventListener('click', () => onActivate(item.item_id));
    hotspotLayer.append(pin);
    const record = {item,id:item.item_id, signature, ghost, mesh, pin, center:mesh.boundingBox.getCenter(vec())};
    records.set(item.item_id,record);
    record.baseLabel=pin.getAttribute('aria-label');
    if (arrive) settle(mesh);
    poseChanged = true;
  }

  // Four uprights, rails and cross-braces around the published mount.
  function scaffold(box) {
    const lo=box.min, hi=box.max, x0=lo.x-.1, x1=hi.x+.1, z0=lo.z-.1, z1=hi.z+.1;
    const y0=lo.y, y1=Math.max(y0+.5,hi.y+.15);
    const rods=[];
    for (const x of [x0,x1]) for (const z of [z0,z1]) rods.push([[x,y0,z],[x,y1,z]]);
    for (const y of [y0,y1]) rods.push([[x0,y,z1],[x1,y,z1]],[[x0,y,z0],[x1,y,z0]]);
    rods.push([[x0,y0,z1],[x1,y1,z1]],[[x0,y1,z1],[x1,y0,z1]]);
    const mesh=new T.InstancedMesh(cube,new T.MeshStandardMaterial({color:0xb26a32}),rods.length);
    const rod=new T.Object3D();
    rods.forEach(([a,b],i)=>{
      const start=vec(...a),end=vec(...b),delta=end.clone().sub(start);
      rod.position.copy(start).lerp(end,.5);
      rod.scale.set(.045,delta.length(),.045);
      rod.quaternion.setFromUnitVectors(up,delta.normalize());
      rod.updateMatrix();mesh.setMatrixAt(i,rod.matrix);
    });
    scene.add(mesh);
    return mesh;
  }
  function clearScaffold(r) {
    if (!r.scaffold) return;
    scene.remove(r.scaffold);r.scaffold.dispose();r.scaffold.material.dispose();r.scaffold=null;
  }
  function placed(id,label) {
    const r=records.get(id);
    if (!r) return;
    r.pin.dataset.placed=label;
    clearTimeout(r.labelTimer);
    r.labelTimer=setTimeout(()=>{delete r.pin.dataset.placed;},3500);
  }
  function activity(live) {
    checking=false;
    for (const r of records.values()) {
      const row=r.ghost && live?.get(r.id), state=row?.state;
      const label=slotLabel(row);
      checking ||= !!state && state!=='claimed';
      if (r.state===state && r.label===label) continue;
      r.state=state;r.label=label;dirty=true;
      if (state==='claimed' && !r.scaffold) r.scaffold=scaffold(r.mesh.boundingBox);
      if (state!=='claimed') clearScaffold(r);
      r.checking=!!state && state!=='claimed';
      if (r.ghost) {
        r.mesh.material.color.set(r.checking ? 0x24653a : 0x335d59);
        r.mesh.material.opacity=r.checking || r.id===selected ? .76 : .27;
      }
      if (state) r.pin.dataset.state=state;
      else delete r.pin.dataset.state;
      r.pin.textContent=label;
      r.pin.title=label || r.baseLabel;
      r.pin.setAttribute('aria-label',label ? r.baseLabel+' · '+label : r.baseLabel);
    }
  }
  function replayVisibility(frame,animate) {
    for (const r of records.values()) {
      delete r.pin.dataset.placed;
      const showing=!frame || frame.end || frame.ids.has(r.id);
      const historical=!!frame?.historical?.has(r.id) && !r.ghost;
      if (historical && !r.outline) {
        r.outline=partMesh(cube,r.item,previewDesign(r.item),true);
        scene.add(r.outline);
      }
      if (r.outline) r.outline.visible=historical;
      if (animate && showing && !historical && !r.mesh.visible && !r.ghost) settle(r.mesh);
      if (!animate && animations.has(r.mesh)) finishArrival(r.mesh);
      r.mesh.visible=showing && !historical;
      r.pin.hidden=!showing;
    }
    poseChanged=true;
  }
  function setVisitors(peers) {
    const layer=document.querySelector('#visitors');
    visitors=peers.map(p=>{
      const pin=document.createElement('span');
      pin.className='visitor';pin.title=p.handle;
      return {pin,center:records.get(p.slot)?.center ?? vec(p.x,.8,p.y)};
    });
    layer.replaceChildren(...visitors.map(v=>v.pin));
    poseChanged=true;
  }
  function remove(record) {
    clearScaffold(record);clearTimeout(record.labelTimer);
    if (record.outline) {
      scene.remove(record.outline);record.outline.material.dispose();record.outline.dispose();
    }
    scene.remove(record.mesh);
    record.pin.remove();
    animations.delete(record.mesh);
    record.mesh.traverse(object => {
      object.dispose();
      object.material.dispose();
    });
    records.delete(record.id);
  }

  function sync(items, preview, arriving) {
    const ids = new Set(items.map(i => i.item_id));
    for (const r of records.values()) if (!ids.has(r.id)) remove(r);
    for (const item of items) {
      const active = preview?.design.slot === item.item_id;
      const geometryItem = active ? preview.item : item;
      const design = active ? preview.design : item.design;
      const ghost = !design, rendered = design || previewDesign(geometryItem);
      const signature = JSON.stringify([geometryItem.spec,rendered]);
      const previous = records.get(item.item_id);
      if (previous?.ghost === ghost && previous.signature === signature) continue;
      if (previous) remove(previous);
      add(geometryItem,rendered,signature,ghost,arriving.has(item.item_id) && !ghost);
    }
    if (view === 'overview' && poseChanged) overview();
  }

  function pick(x, y) {
    const rect = canvas.getBoundingClientRect();
    const ray = vec((x-rect.left)/rect.width*2-1, 1-(y-rect.top)/rect.height*2, .5)
      .unproject(camera).sub(camera.position).normalize();
    let nearest = Infinity, id = null;
    for (const record of records.values()) {
      if (!record.mesh.visible && !record.outline?.visible) continue;
      const distance = nearFace(camera.position,ray,record.mesh.boundingBox);
      if (distance < nearest) {nearest=distance; id=record.id;}
    }
    if (id) {
      const point=records.get(id).center;
      focusPoint={x:point.x,y:point.z,slot:id};
      onSelect(id);
    } else {
      const reach=ray.y<-.01 ? Math.min(60,-camera.position.y/ray.y) : 15;
      const point=camera.position.clone().addScaledVector(ray,reach);
      focusPoint={x:point.x,y:point.z};
    }
    return id;
  }

  function renderPose() {
    camera.rotation.set(pitch,yaw,0,'YXZ');
    camera.updateMatrixWorld(true);
    const {clientWidth:width,clientHeight:height} = canvas;
    const projected = vec();
    for (const r of [...records.values(),...visitors]) {
      projected.copy(r.center).project(camera);
      const visible = Math.abs(projected.x) <= .99 && Math.abs(projected.y) <= .99 && Math.abs(projected.z) < 1;
      if (visible) {
        r.pin.style.left = (projected.x*.5+.5)*width+'px';
        r.pin.style.top = (-projected.y*.5+.5)*height+'px';
        r.pin.dataset.visible = 'true';
      } else {
        delete r.pin.dataset.visible;
        r.pin.style.left = '-30px';
      }
    }
    const direction=camera.getWorldDirection(vec());
    const distance=direction.y<-.01 ? Math.min(60,-camera.position.y/direction.y) : 15;
    const center=camera.position.clone().addScaledVector(direction,distance);
    const slot=records.get(selected);
    focusPoint=slot ? {x:slot.center.x,y:slot.center.z,slot:selected} : {x:center.x,y:center.z};
    poseChanged = false;dirty=true;
  }

  function resize() {
    const {width,height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    if (view==='overview') overview();
    else if (view==='part' && focusedId && records.has(focusedId)) locate(focusedId);
    poseChanged=true;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  pose(location.hash.slice(1));
  window.addEventListener('hashchange', () => {
    if (location.hash === '#catalogue' || records.has(location.hash.slice(1))) return;
    pose(location.hash.slice(1));
    onClear();
  });
  for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => {
    history.replaceState(null,'','#'+b.dataset.view);
    pose(b.dataset.view);
    onClear();
    canvas.focus({preventScroll:true});
  };
  const movement = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
  function startMove(key) {
    if (view==='overview') pose('corner');
    else if (view==='part') pad.hidden=false;
    held.add(key);
  }
  canvas.addEventListener('keydown', e => {
    if (movement.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {e.preventDefault(); startMove(e.code);}
  });
  window.addEventListener('keyup', e => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('blur', () => held.clear());
  document.addEventListener('visibilitychange', () => held.clear());
  for (const b of document.querySelectorAll('[data-key]')) {
    b.onpointerdown=e=>{e.preventDefault(); b.setPointerCapture(e.pointerId); startMove(b.dataset.key);};
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>held.delete(b.dataset.key);
    b.onkeydown=e=>{if (e.code==='Space'||e.code==='Enter') {e.preventDefault();startMove(b.dataset.key);}};
    b.onkeyup=()=>held.delete(b.dataset.key);
    b.onblur=()=>held.delete(b.dataset.key);
  }
  let drag = null;
  canvas.onpointerdown = e => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({preventScroll:true});
    drag = {x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
  };
  canvas.onpointermove = e => {
    if (drag) {
      if (Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>4) drag.moved=true;
      if (drag.moved) {
        yaw-=(e.clientX-drag.x)*.004;
        pitch=Math.max(-1.3,Math.min(1.35,pitch-(e.clientY-drag.y)*.0035));
        poseChanged = true;
        onClear();
      }
      drag.x=e.clientX; drag.y=e.clientY;
    } else if (e.pointerType !== 'touch') {
      canvas.style.cursor = pick(e.clientX,e.clientY) ? 'pointer' : 'grab';
    }
  };
  canvas.onpointerup = e => {
    if (drag && !drag.moved) {
      const id=pick(e.clientX,e.clientY);
      if (id) onActivate(id);else onClear();
    }
    drag = null;
  };
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;};

  function allowed(x,z) {
    const left = Math.min(-7,...Array.from(records.values(),r=>r.mesh.boundingBox.min.x));
    return x>=left-10 && x<=60 && z>=-27 && z<=65 && !(x>=left-.25 && x<=20.59 && z<=.25 && z>=-15.1);
  }
  function finishArrival(mesh) {
    mesh.position.y=0;mesh.material.opacity=1;mesh.material.emissiveIntensity=0;
    for (const pane of mesh.children) pane.material.opacity=.46;
    mesh.material.transparent=false;
    mesh.material.depthWrite=true;
    mesh.material.needsUpdate=true;
    animations.delete(mesh);
  }
  let stamp = 0;
  renderer.setAnimationLoop(now => {
    const dt=Math.min(.05,(now-stamp)/1000);stamp=now;
    if (held.size) {
      const forward=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'));
      const right=Number(held.has('KeyD'))-Number(held.has('KeyA'));
      yaw+=1.6*dt*(Number(held.has('ArrowLeft'))-Number(held.has('ArrowRight')));
      const speed=dt*3.4/Math.max(1,Math.hypot(forward,right));
      const x=camera.position.x+speed*(-Math.sin(yaw)*forward+Math.cos(yaw)*right);
      const z=camera.position.z+speed*(-Math.cos(yaw)*forward-Math.sin(yaw)*right);
      if (allowed(x,camera.position.z)) camera.position.x=x;
      if (allowed(camera.position.x,z)) camera.position.z=z;
      poseChanged=true;
    }
    if (animations.size) dirty=true;
    for (const [mesh,start] of animations) {
      const frame=arrivalFrame(start,now,reducedMotion.matches);
      mesh.position.y=frame.lift;
      mesh.material.opacity=frame.opacity;
      for (const pane of mesh.children) pane.material.opacity=.46*frame.opacity;
      mesh.material.emissiveIntensity=frame.glow;
      if (frame.done) finishArrival(mesh);
    }
    if (checking && !reducedMotion.matches) dirty=true;
    if (checking && dirty) for (const r of records.values()) if (r.checking) {
      r.mesh.material.opacity=reducedMotion.matches ? .86 : .6+.32*Math.sin(now/300);
    }
    if (poseChanged) renderPose();
    if (focusPoint) onPoint?.(focusPoint);
    if (dirty) {renderer.render(scene,camera);dirty=false;}
  });
  new T.GLTFLoader().loadAsync('assets/corner.glb').then(gltf=>{
    gltf.scene.traverse(obj=>{if(obj.isMesh){obj.castShadow=true;obj.receiveShadow=true;}});
    scene.add(gltf.scene);dirty=true;canvas.dataset.ready="true";onReady();
  },onError);
  return {sync,locate,emphasize,activity,replayVisibility,setVisitors,placed,pose,
    currentView(){return view;},
    replayView(){if(view==='part') pose('overview');},
  };
}
