import { validate as validateBalcony } from './balcony.mjs';

const fields = ['slot', 'anchor', 'offset_m', 'width_m', 'height_m', 'depth_m', 'divisions', 'gauge_m', 'profile'];
const numbers = ['width_m', 'height_m', 'depth_m', 'divisions', 'gauge_m'];

// The first balcony predates today's retention solids. The catalogue selects
// its original installation only for the recorded historical file. A reopened
// slot uses the new wall tie for checking, previews and publication.
export function effectiveItem(item, {historic = false} = {}) {
  if (item.spec.family !== 'legacy-balcony' || historic) return item;
  const {replacement_anchor, replacement_envelope} = item.spec;
  if (!replacement_anchor || !replacement_envelope) throw Error('Missing replacement balcony mount or envelope.');
  return {...item, spec:{...item.spec, anchor:replacement_anchor, envelope:replacement_envelope}};
}

export function validateDesign(item, design) {
  const { spec } = item;
  if (spec.family === 'legacy-balcony') return validateBalcony(design);
  if (!design || Array.isArray(design) || typeof design !== 'object') {
    throw Error('Submit one JSON object with ' + fields.length + ' fields.');
  }
  const extras = Object.keys(design).filter(key => !fields.includes(key));
  const missing = fields.filter(key => !Object.hasOwn(design, key));
  if (extras.length || missing.length) {
    throw Error('Expected ' + fields.length + ' fields. Missing: ' + (missing.join(', ') || 'none') +
      '. Unexpected: ' + (extras.join(', ') || 'none') + '.');
  }
  if (design.slot !== item.item_id) throw Error('The slot must be ' + item.item_id + '.');
  if (design.anchor !== spec.anchor.name) throw Error('Use the named attachment ' + spec.anchor.name + '.');
  if (!Array.isArray(design.offset_m) || design.offset_m.length !== 3 || !design.offset_m.every(Number.isFinite)) {
    throw Error('offset_m needs exactly 3 finite metre values in X, Y, Z order.');
  }
  const offset = Math.hypot(...design.offset_m);
  if (!(offset <= spec.tolerance_m)) {
    throw Error('Mount offset ' + offset.toFixed(4) + ' m exceeds ' + spec.tolerance_m + ' m at ' + spec.anchor.name + '.');
  }
  if (!spec.profiles.includes(design.profile)) throw Error('Choose one of ' + spec.profiles.length + ' profiles: ' + spec.profiles.join(', ') + '.');
  for (const key of numbers) {
    const value = design[key];
    const [min, max] = spec.ranges[key];
    if (!Number.isFinite(value) || !(value >= min && value <= max) || (key === 'divisions' && !Number.isInteger(value))) {
      throw Error(key + '=' + String(value).slice(0, 32) + ' must be ' + min + ' to ' + max + (key === 'divisions' ? ' (whole number).' : ' m.'));
    }
  }
  if (design.divisions < spec.limits.min_divisions) {
    throw Error(design.divisions + ' divisions supplied. This slot needs at least ' + spec.limits.min_divisions + '.');
  }
  if (spec.limits.max_spacing_m !== undefined) {
    const spacing = design[spec.spacing_axis] / design.divisions;
    if (!(spacing <= spec.limits.max_spacing_m)) {
      throw Error('Member spacing ' + spacing.toFixed(4) + ' m exceeds ' + spec.limits.max_spacing_m + ' m. Increase divisions or reduce ' + spec.spacing_axis + '.');
    }
  }
  return design;
}
