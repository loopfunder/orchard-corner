import {arrivalFrame} from './live.mjs';
import * as T from '../vendor/three.mjs';
import {buildMembers, previewDesign} from './geometry.mjs';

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
  const panes = members.filter(m=>glazing.has(m.role));
  if (panes.length) {
    const glass = instances(panes,{transparent:true, opacity:.34, depthWrite:false, roughness:.28});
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

export function createStreet({onSelect, onClear, onActivate, onReady, onError}) {
  const canvas = document.querySelector('canvas');
  const renderer = new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const camera = new T.PerspectiveCamera(45, 1, .08, 400), scene = new T.Scene();
  scene.background = new T.Color(0xc5d4d8);
  scene.add(new T.HemisphereLight(0xf8f5ed, 0xb5a18b, 2.1));
  const sun = new T.DirectionalLight(0xffedcd, 2.2);
  sun.position.set(19,36,27);
  scene.add(sun);
  const cube = new T.BoxGeometry();
  cube.computeBoundingBox();
  const records = new Map(), animations = new Map();
  let yaw = 0, pitch = 0, view = 'overview', selected = null, poseChanged = true;
  const held = new Set();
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

  function setView(id) {
    view = Object.hasOwn(views,id) || id === 'part' ? id : 'overview';
    document.querySelector('#camera-name').textContent = viewNames[view];
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(b.dataset.view===view));
    pad.hidden = view === 'overview';
  }
  function pose(id) {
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
    setView('part');
    // Ground markings need a higher viewpoint than an upright facade piece.
    const size = record.mesh.boundingBox.getSize(vec());
    frame(record.mesh.boundingBox, vec(.28,size.y < .15 ? 1.2 : .32,1));
    renderPose();
  }
  function emphasize(id) {
    if (id === selected) return;
    for (const [key,opacity] of [[selected,.27],[id,.76]]) {
      const r = records.get(key);
      if (r?.ghost) r.mesh.material.opacity = opacity;
    }
    selected = id;
  }
  function add(item, design, signature, ghost, arrive) {
    const mesh = partMesh(cube,item,design,ghost);
    scene.add(mesh);
    const pin = document.createElement('button');
    pin.className = 'hotspot';
    pin.type = 'button';
    pin.setAttribute('aria-label', item.title + ' · ' + item.detail.tier + ' · ' + item.detail.effort.minutes + ' minutes');
    pin.addEventListener('focus', () => {
      if (!pin.dataset.visible) locate(item.item_id);
      onSelect(item.item_id);
    });
    pin.addEventListener('click', () => onActivate(item.item_id));
    hotspotLayer.append(pin);
    const record = {id:item.item_id, signature, ghost, mesh, pin, center:mesh.boundingBox.getCenter(vec())};
    records.set(item.item_id,record);
    if (arrive && !reducedMotion.matches) {
      mesh.material.transparent = true;
      mesh.material.opacity = 0;
      for (const pane of mesh.children) pane.material.opacity = 0;
      mesh.material.depthWrite = false;
      mesh.position.y = .48;
      mesh.material.emissive.set(0xb66d2e);
      mesh.material.emissiveIntensity = .7;
      animations.set(mesh,performance.now());
    }
    poseChanged = true;
  }

  function remove(record) {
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
      const distance = nearFace(camera.position,ray,record.mesh.boundingBox);
      if (distance < nearest) {nearest=distance; id=record.id;}
    }
    if (id) onSelect(id);
    return id;
  }

  function renderPose() {
    camera.rotation.set(pitch,yaw,0,'YXZ');
    camera.updateMatrixWorld(true);
    const {clientWidth:width,clientHeight:height} = canvas;
    const projected = vec();
    for (const r of records.values()) {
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
    poseChanged = false;
  }

  function resize() {
    const {width,height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    if (view==='overview') overview();
    poseChanged=true;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  pose(location.hash.slice(1));
  window.addEventListener('hashchange', () => {
    if (location.hash === '#catalogue') return;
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
    if (drag && !drag.moved && !pick(e.clientX,e.clientY)) onClear();
    drag = null;
  };
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;};

  function allowed(x,z) {
    const left = Math.min(-7,...Array.from(records.values(),r=>r.mesh.boundingBox.min.x));
    return x>=left-10 && x<=60 && z>=-27 && z<=65 && !(x>=left-.25 && x<=20.59 && z<=.25 && z>=-15.1);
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
    for (const [mesh,start] of animations) {
      const frame=arrivalFrame(start,now,reducedMotion.matches);
      mesh.position.y=frame.lift;
      mesh.material.opacity=frame.opacity;
      for (const pane of mesh.children) pane.material.opacity=.34*frame.opacity;
      mesh.material.emissiveIntensity=frame.glow;
      if (frame.done) {
        mesh.material.transparent=false;
        mesh.material.depthWrite=true;
        mesh.material.needsUpdate=true;
        animations.delete(mesh);
      }
    }
    if (poseChanged) renderPose();
    renderer.render(scene,camera);
  });
  new T.GLTFLoader().loadAsync('assets/corner.glb').then(gltf=>{scene.add(gltf.scene);onReady();},onError);
  return {sync,locate,emphasize};
}
