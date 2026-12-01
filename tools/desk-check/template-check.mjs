import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMembers, previewDesign } from '../../viewer/geometry.mjs';
import { effectiveItem } from '../../viewer/design-check.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';
import { decodeUtf8, ITEM_ID_RE, readBaseJson, readBoundedFile } from './lib/common.mjs';
import { bounds, boxDistance, broadOverlap, fingerprint, memberBox, penetration, shapeDistance, solidBox } from './lib/geometry.mjs';

const trustedRoot = fileURLToPath(new URL('../../', import.meta.url));
const maxItems = 96, maxSolids = 1024, maxMembers = 384, maxBytes = 4096;
const nearContact = 1e-6;

function readText(file, limit) {
  const data = decodeUtf8(readBoundedFile(file, limit, {allowEmpty:false}));
  if (data.reason) throw Error(data.reason);
  return data.text;
}

function readScene(root) {
  const raw = parseStrictJson(readText(join(root,'desk/solids.json'), 256*1024));
  if (!Array.isArray(raw) || !raw.length || raw.length > maxSolids) throw Error('Expected 1–' + maxSolids + ' building solids.');
  return raw.map(solidBox);
}

function parseDesign(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > maxBytes) throw Error('Submit UTF-8 JSON of at most ' + maxBytes + ' bytes.');
  return parseStrictJson(text, {maxDepth:2, maxLength:maxBytes});
}

function getItem(root, id) {
  if (typeof id !== 'string' || !id || ITEM_ID_RE.exec(id)?.[0] !== id) throw Error('Invalid ticket ID.');
  const path = join(root, 'desk/items', id+'.json');
  if (!existsSync(path)) throw Error('Unknown ticket ' + id + '.');
  const item = readBaseJson(path);
  if (item.item_id !== id || item.slot_path !== 'parts/'+id+'.json') throw Error('Ticket and assigned slot disagree.');
  return item;
}

function measures(item, design) {
  const members = buildMembers(item, design);
  if (members.length < 1 || members.length > maxMembers) throw Error(members.length+' members. The work budget is 1–'+maxMembers+'.');
  const boxes = members.map(memberBox);
  const extent = bounds(boxes);
  const signature = fingerprint(boxes, extent);
  return {item, design, boxes, extent, signature, memberCount:boxes.length, roleCount:signature.roles.size};
}

function floor(piece) {
  const {item, design, boxes, extent, memberCount, roleCount} = piece;
  const {anchor, tolerance_m, envelope, limits} = item.spec;
  if (!(memberCount >= limits.min_members && memberCount <= limits.max_members)) {
    throw Error(memberCount+' members ('+memberCount*12+' triangles). This slot requires '+limits.min_members+'–'+limits.max_members+' members.');
  }
  if (!(roleCount >= limits.min_roles)) throw Error(roleCount+' structural roles. This slot requires '+limits.min_roles+'.');
  if (item.spec.family === 'legacy-balcony') {
    if (!(design.front_pickets >= limits.min_divisions)) throw Error(design.front_pickets+' front intervals. This slot requires '+limits.min_divisions+'.');
    if (limits.max_spacing_m !== undefined && !(design.width_m/design.front_pickets <= limits.max_spacing_m)) {
      throw Error('Front spacing '+(design.width_m/design.front_pickets).toFixed(4)+' m exceeds '+limits.max_spacing_m+' m.');
    }
  }
  const ghost = measures(item, previewDesign(item));
  const distance = shapeDistance(piece.signature, ghost.signature);
  if (!(distance >= limits.min_distance)) {
    throw Error('Shape distance to the slot outline is '+distance.toFixed(5)+'. Required '+limits.min_distance+'. Adjust the proportions, profile or member rhythm.');
  }
  for (const [i,axis] of ['X','Y','Z'].entries()) {
    if (!(extent.min[i] >= envelope.min[i]-nearContact && extent.max[i] <= envelope.max[i]+nearContact)) {
      throw Error(axis+' extent '+extent.min[i].toFixed(4)+'–'+extent.max[i].toFixed(4)+' m exceeds the slot envelope '+envelope.min[i]+'–'+envelope.max[i]+' m.');
    }
  }
  for (const mount of [{...anchor,tolerance_m}, ...(item.spec.contacts ?? [])]) {
    const distance = Math.min(...boxes.map(b => boxDistance(b, mount.at)));
    if (!(distance <= mount.tolerance_m+nearContact)) {
      throw Error(mount.name+' is '+distance.toFixed(4)+' m from the nearest member. Maximum mounting gap '+mount.tolerance_m+' m.');
    }
  }
}

function collision(piece, objectBounds, otherBoxes, label) {
  if (!broadOverlap(piece.extent, objectBounds)) return;
  for (const a of piece.boxes) {
    if (!broadOverlap(a, objectBounds)) continue;
    for (const b of otherBoxes) {
      const depth = penetration(a,b);
      if (depth > 0) throw Error(a.role+' penetrates '+label+' by '+depth.toFixed(6)+' m. Joint tolerance '+nearContact.toFixed(6)+' m.');
    }
  }
}

function compare(a, b) {
  const label = b.item.item_id;
  const distance = shapeDistance(a.signature, b.signature);
  const min = Math.max(a.item.spec.limits.min_distance,b.item.spec.limits.min_distance);
  if (!(distance >= min)) throw Error('Shape distance to '+label+' is '+distance.toFixed(5)+'. Required '+min+'. Vary the structure, spacing or proportions.');
  collision(a,b.extent,b.boxes,label);
}

function isRecorded(history, id, text) {
  const digest = createHash('sha256').update(text).digest('hex');
  return history.some(entry => entry.item_id === id && entry.sha256 === digest);
}

function accepted(root, history, skipId) {
  const filenames = readdirSync(join(root, 'parts')).filter(f => f.endsWith('.json') && f !== 'catalog.json');
  if (filenames.length > maxItems) throw Error('Catalogue has '+filenames.length+' pieces. Maximum '+maxItems+'.');
  const pieces = [];
  for (const name of filenames.sort()) {
    const id = name.slice(0,-5);
    if (id === skipId) continue; // local CLI may be inspecting the newly authored slot in parts/
    const item = getItem(root,id);
    const text = readText(join(root,item.slot_path),maxBytes);
    const historic = isRecorded(history, id, text);
    pieces.push({...measures(effectiveItem(item,{historic}),parseDesign(text)), historic});
  }
  return pieces;
}

function checkSiteFit(piece, solids, neighbours) {
  floor(piece);
  for (const solid of solids) collision(piece, solid, [solid], solid.name);
  for (const other of neighbours) compare(piece, other);
}

export function runTemplateCheck({text, itemId, root = trustedRoot}) {
  const item = effectiveItem(getItem(root, itemId));
  const history = readBaseJson(join(root,'desk/legacy.json'));
  const piece = measures(item, parseDesign(text));
  checkSiteFit(piece, readScene(root), accepted(root,history,itemId));
  if (isRecorded(history,itemId,text)) throw Error('These exact bytes identify 1 archived installation. Submit your own replacement design.');
  return {accepted:true,stage:'balcony',item_id:itemId,summary:
    itemId+' fits its mounts and envelope with '+piece.memberCount+' members, '+piece.roleCount+' roles, '+piece.memberCount*12+' triangles.'};
}

export function validateCatalogue({root = trustedRoot} = {}) {
  const solids = readScene(root);
  const pieces = accepted(root,readBaseJson(join(root,'desk/legacy.json')));
  // A grandfathered design still participates in all checks on new pieces.
  for (let i=0; i<pieces.length; i++) {
    const piece = pieces[i];
    if (!piece.historic) checkSiteFit(piece, solids, []);
    for (let j=0; j<i; j++) {
      if (!(piece.historic && pieces[j].historic)) compare(piece, pieces[j]);
    }
  }
  return pieces.map(({item,design,memberCount,roleCount,historic}) => ({item,design,memberCount,roleCount,historic}));
}
