import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMembers } from '../viewer/geometry.mjs';
import { effectiveItem } from '../viewer/design-check.mjs';
import { memberBox } from '../tools/desk-check/lib/geometry.mjs';
import { rankInstalled, partCameraPlan } from '../viewer/focus.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = (...p) => JSON.parse(readFileSync(join(root, ...p), 'utf8'));

function worldBounds(id) {
  const ticket = readJson('desk/items', `${id}.json`);
  const design = readJson('parts', `${id}.json`);
  const item = id === 'orchard-balcony' ? ticket : effectiveItem(ticket);
  const boxes = buildMembers(item, design).map(memberBox);
  return {
    spec: item.spec,
    min: [0, 1, 2].map(i => Math.min(...boxes.map(b => b.min[i]))),
    max: [0, 1, 2].map(i => Math.max(...boxes.map(b => b.max[i]))),
  };
}

test('rankInstalled puts highest tier and newest verified acceptance first and groups historic pieces separately', () => {
  const sample = [
    { item_id: 'areaway-rail', design: {}, historic: false, detail: { tier: 'starter' }, arrivedAt: '2026-12-01T19:50:15Z', builder: '~orchard-b' },
    { item_id: 'shop-awning', design: {}, historic: false, detail: { tier: 'showcase' }, arrivedAt: '2026-12-01T19:26:36Z', builder: '~orchard-b' },
    { item_id: 'shop-corner-bay', design: {}, historic: false, detail: { tier: 'showcase' }, arrivedAt: '2026-12-02T00:15:48Z', builder: '~orchard-b' },
    { item_id: 'shop-door', design: {}, historic: false, detail: { tier: 'standard' }, arrivedAt: '2026-12-01T19:28:54Z', builder: '~orchard-b' },
    { item_id: 'orchard-balcony', design: {}, historic: true, detail: { tier: 'starter' }, arrivedAt: '2026-12-01T18:44:13Z', builder: '~orchard-ironworker-75e0' },
    { item_id: 'undated-showcase', design: {}, historic: false, detail: { tier: 'showcase' }, arrivedAt: null, builder: '@maker' },
    { item_id: 'open-slot', design: null, historic: false, detail: { tier: 'showcase' }, arrivedAt: null, builder: null },
  ];
  const ranked = rankInstalled(sample);
  assert.deepEqual(ranked.featured.map(i => i.item_id), [
    'shop-corner-bay',
    'shop-awning',
    'undated-showcase',
    'shop-door',
    'areaway-rail',
  ]);
  assert.deepEqual(ranked.early.map(i => i.item_id), ['orchard-balcony']);
  assert.equal(ranked.lead.item_id, 'shop-corner-bay');
  assert.equal(ranked.all.length, 6);

  const onlyHistoric = rankInstalled([sample[4], sample[6]]);
  assert.equal(onlyHistoric.featured.length, 0);
  assert.equal(onlyHistoric.lead.item_id, 'orchard-balcony');

  const empty = rankInstalled([sample[6]]);
  assert.equal(empty.lead, null);
  assert.equal(empty.all.length, 0);
});

test('partCameraPlan frames real authored parts closely at both 375 and 1440 without clipping ground or facade', () => {
  const bay = worldBounds('shop-corner-bay');
  const phoneBay = partCameraPlan(bay, 343 / 365, 45, bay.spec);
  const deskBay = partCameraPlan(bay, 1308 / 556, 45, bay.spec);
  const dist = plan => Math.hypot(
    plan.position[0] - plan.target[0],
    plan.position[1] - plan.target[1],
    plan.position[2] - plan.target[2]
  );

  // Close view at 375px must stay genuinely close rather than backing out ~9.5m.
  assert.ok(dist(phoneBay) < 6.2, `Expected phone close view < 6.2m, got ${dist(phoneBay).toFixed(2)}m`);
  assert.ok(dist(deskBay) < 5.2, `Expected desktop close view < 5.2m, got ${dist(deskBay).toFixed(2)}m`);
  assert.ok(phoneBay.position[1] >= 0.48 && phoneBay.position[1] < 3.0, 'Phone bay camera should be near storefront height');
  assert.ok(phoneBay.position[2] > bay.max[2] + 0.45, 'Camera must remain in front of storefront glazing');

  // Compact parts get closer than the old 2.2m floor.
  const hydrant = worldBounds('corner-hydrant');
  const hydrantPlan = partCameraPlan(hydrant, 1308 / 556, 45, hydrant.spec);
  assert.ok(dist(hydrantPlan) < 1.9, `Expected close hydrant distance < 1.9m, got ${dist(hydrantPlan).toFixed(2)}m`);
  assert.ok(hydrantPlan.position[1] >= 0.48);

  // Wide cornice brackets frame a readable close-up rather than backing out 25m.
  const cornice = worldBounds('cornice-brackets');
  const cornicePlan = partCameraPlan(cornice, 343 / 365, 45, cornice.spec);
  assert.ok(dist(cornicePlan) < 6.0, `Expected close cornice distance < 6m, got ${dist(cornicePlan).toFixed(2)}m`);

  // Ground markings stay elevated to read stripes clearly.
  const crosswalk = worldBounds('orchard-crosswalk');
  const crossPlan = partCameraPlan(crosswalk, 1308 / 556, 45, crosswalk.spec);
  assert.ok(crossPlan.position[1] > crosswalk.max[1] + 2.0);
});

test('viewer page copy follows project copy rules', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const textOnly = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(textOnly, /\btoken\b/i);
  assert.doesNotMatch(textOnly, /\bsokoban\b/i);
  assert.doesNotMatch(textOnly, /!/);
});

