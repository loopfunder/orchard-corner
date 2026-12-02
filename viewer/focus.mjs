const tierWeight = { showcase: 3, standard: 2, starter: 1 };

function arrivalStamp(item) {
  const value = Date.parse(item?.arrivedAt ?? '');
  return Number.isFinite(value) ? value : -Infinity;
}

function compareInstalled(a, b) {
  const tierDiff = (tierWeight[b?.detail?.tier] ?? 0) - (tierWeight[a?.detail?.tier] ?? 0);
  if (tierDiff) return tierDiff;
  const timeDiff = arrivalStamp(b) - arrivalStamp(a);
  if (timeDiff) return timeDiff;
  return String(a?.item_id ?? '').localeCompare(String(b?.item_id ?? ''));
}

// Rank installed parts by documented tier and quality provenance, then newest
// verified acceptance, keeping documented historic pieces in their own cohort.
export function rankInstalled(items) {
  const installed = (items ?? []).filter(item => Boolean(item?.design));
  const featured = installed.filter(item => !item.historic).sort(compareInstalled);
  const early = installed.filter(item => Boolean(item.historic)).sort((a, b) => {
    const timeDiff = arrivalStamp(b) - arrivalStamp(a);
    if (timeDiff) return timeDiff;
    return String(a?.item_id ?? '').localeCompare(String(b?.item_id ?? ''));
  });
  const all = [...featured, ...early];
  return { featured, early, all, lead: all[0] ?? null };
}

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function unit(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function viewDirection(size, center, family) {
  if (size[1] < 0.15) return [0.28, 1.15, 1];
  if (family === 'brackets' || family === 'dentils' || center[1] > 14) return [0.42, -0.14, 1];
  if (family === 'storefront') return [0.34, 0.06, 1];
  if (family === 'awning') return [0.38, 0.14, 1];
  if (family === 'door' || family === 'transom' || family === 'arch' || family === 'lintel' || family === 'sill') {
    return [0.32, 0.08, 1];
  }
  if (family === 'balcony' || family === 'legacy-balcony' || family === 'stair' || family === 'ladder') {
    return [0.46, 0.22, 1];
  }
  if (center[1] < 1.3) return [0.4, 0.34, 1];
  return [0.36, 0.12, 1];
}

// Compute a close, readable architectural viewpoint from real authored world bounds.
export function partCameraPlan(bounds, aspect, fovDeg = 45, spec = null) {
  const min = Array.isArray(bounds.min) ? bounds.min : [bounds.min.x, bounds.min.y, bounds.min.z];
  const max = Array.isArray(bounds.max) ? bounds.max : [bounds.max.x, bounds.max.y, bounds.max.z];
  const size = sub(max, min);
  const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const family = spec?.family ?? '';
  const safeAspect = Math.max(0.45, Number.isFinite(aspect) && aspect > 0 ? aspect : 1);
  const out = unit(viewDirection(size, center, family));
  const up = [0, 1, 0];
  const right = unit(cross(up, out));
  const vertical = cross(out, right);
  const tangent = Math.tan((fovDeg * Math.PI) / 360);

  // For long narrow linear courses (such as cornice modillions or dentils),
  // frame a representative central section up close instead of backing out to the full block width.
  const fitMin = [...min];
  const fitMax = [...max];
  const linearRun = size[1] >= 0.15 && size[0] > 6 * size[1];
  if (linearRun) {
    const halfSection = Math.min(size[0], Math.max(size[1] * 6, 3.2)) / 2;
    fitMin[0] = center[0] - halfSection;
    fitMax[0] = center[0] + halfSection;
  }

  let vDist = 0.95;
  let hDist = 0.95;
  for (const x of [fitMin[0], fitMax[0]]) {
    for (const y of [fitMin[1], fitMax[1]]) {
      for (const z of [fitMin[2], fitMax[2]]) {
        const local = sub([x, y, z], center);
        const along = dot(local, out);
        vDist = Math.max(vDist, along + (1.16 * Math.abs(dot(local, vertical))) / tangent);
        hDist = Math.max(hDist, along + (1.14 * Math.abs(dot(local, right))) / (tangent * safeAspect));
      }
    }
  }

  let distance = Math.max(vDist, hDist);
  // Keep wide storefront bays close enough on narrow phones that jambs, glazing and shadows stay clear.
  if (!linearRun && size[1] >= 0.15 && size[0] > 1.8 * size[1]) {
    distance = Math.min(distance, Math.max(vDist * 1.15, 2.4));
  }

  const position = [
    center[0] + out[0] * distance,
    Math.max(0.48, center[1] + out[1] * distance),
    Math.max(max[2] + 0.45, center[2] + out[2] * distance),
  ];
  return { position, target: center };
}
