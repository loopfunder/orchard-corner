// Boxes use the same local X thickness, Y length, Z depth and up-to-direction
// rotation as the instanced unit cubes in the street viewer.
const EPS = 0.000001;
const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const delta = (a, b) => a.map((v, i) => v - b[i]);
const midpoint = (a, b) => a.map((v, i) => (v+b[i])/2);
const finiteVector = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);

function rotation(up) {
  // Quaternion.setFromUnitVectors([0,1,0],up), including its anti-parallel case.
  const r = 1 + up[1];
  if (r < 1e-8) return [[-1,0,0], [0,-1,0], [0,0,1]];
  const norm = Math.hypot(up[2], up[0], r);
  const x = up[2]/norm, z = -up[0]/norm, w = r/norm;
  return [[1-2*z*z,2*z*w,2*x*z], up, [2*x*z,-2*x*w,1-2*x*x]];
}

export function memberBox(member) {
  const { a, b, width, depth, role } = member;
  if (!finiteVector(a) || !finiteVector(b) || !Number.isFinite(width) || width <= 0 ||
      !Number.isFinite(depth) || depth <= 0 || typeof role !== 'string' || !role.length) {
    throw Error('Recipe produced an invalid structural member.');
  }
  const displacement = delta(b, a);
  const length = Math.hypot(...displacement);
  if (!(length > 0 && Number.isFinite(length))) throw Error('Member length must exceed 0 m.');
  const center = midpoint(a, b);
  const basis = rotation(displacement.map(x => x/length));
  const half = [width/2, length/2, depth/2];
  const radius = axes.map((_, i) => half.reduce((sum, h, k) => sum + h*Math.abs(basis[k][i]), 0));
  return { basis, half, center, min: delta(center, radius), max: center.map((v,i) => v+radius[i]), role };
}

export function solidBox({min, max, name}) {
  if (!name || !finiteVector(min) || !finiteVector(max) || min.some((v, i) => v >= max[i])) {
    throw Error('Building solids need a name and 3 positive extents.');
  }
  return { center: midpoint(min, max), min, max, half: delta(max, min).map(v => v/2), basis: axes, name };
}

export function bounds(boxes) {
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (const box of boxes) {
    for (let i=0; i<3; i++) {
      min[i] = Math.min(min[i], box.min[i]);
      max[i] = Math.max(max[i], box.max[i]);
    }
  }
  return { min, max };
}

export function boxDistance(box, point) {
  const v = delta(point, box.center);
  return Math.hypot(...box.basis.map((axis, i) => Math.max(0, Math.abs(dot(v, axis))-box.half[i])));
}

export function broadOverlap(a, b) {
  return axes.every((_, i) => Math.min(a.max[i],b.max[i])-Math.max(a.min[i],b.min[i]) > EPS);
}

// A separating axis can be a face normal or the cross product of two edge
// directions. A flat joint is allowed; return positive penetration in metres.
export function penetration(a, b) {
  if (!broadOverlap(a, b)) return 0;
  const displacement = delta(a.center, b.center);
  let smallest = Infinity;
  const radius = (box, axis) => box.half.reduce((sum,h,i) => sum+h*Math.abs(dot(box.basis[i],axis)),0);
  const separated = axis => {
    const norm = Math.hypot(...axis);
    if (norm < 1e-10) return false;
    const overlap = (radius(a,axis) + radius(b,axis) - Math.abs(dot(displacement,axis))) / norm;
    smallest = Math.min(smallest, overlap);
    return overlap <= EPS;
  };
  for (const axis of [...a.basis, ...b.basis]) if (separated(axis)) return 0;
  for (const u of a.basis) for (const v of b.basis) if (separated(cross(u,v))) return 0;
  return smallest;
}

// Fingerprints ignore location, color, member ordering, mirroring and uniform
// scale. Compare structural role frequencies and distributions of member size
// and distance from the piece's centre. Quantiles are bounded by the box cap.
export function fingerprint(boxes, extent) {
  const center = midpoint(extent.min, extent.max);
  const scale = Math.hypot(...delta(extent.max, extent.min));
  const roles = new Map(), features = [[],[],[],[]];
  for (const box of boxes) {
    roles.set(box.role, (roles.get(box.role) ?? 0) + 1/boxes.length);
    const [width,length,depth] = box.half.map(v => 2*v);
    const values = [length, Math.min(width,depth), Math.max(width,depth), Math.hypot(...delta(box.center,center))];
    values.forEach((v,i) => features[i].push(v/scale));
  }
  const quantiles = features.map(values => {
    values.sort((a,b) => a-b);
    return Array.from({length: 16}, (_, i) => {
      const index = (values.length-1)*(i+0.5)/16, low = Math.floor(index);
      return values[low] + (values[Math.ceil(index)]-values[low])*(index-low);
    });
  });
  return {roles, quantiles, count:boxes.length};
}

export function shapeDistance(a, b) {
  let affinity = 0;
  for (const [role, proportion] of a.roles) affinity += Math.sqrt(proportion*(b.roles.get(role) ?? 0));
  const roleDistance = Math.sqrt(Math.max(0, 1-affinity));
  let geometry = 0;
  for (let i = 0; i < a.quantiles.length; i++) {
    for (let j = 0; j < 16; j++) {
      const x = a.quantiles[i][j], y = b.quantiles[i][j];
      geometry += Math.abs(x-y)/Math.max(.002,x,y);
    }
  }
  const countDistance = Math.abs(a.count-b.count)/Math.max(a.count,b.count);
  return Math.max(roleDistance, geometry/64, countDistance);
}
