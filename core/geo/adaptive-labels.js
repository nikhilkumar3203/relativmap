/**
 * RelativMap v9.2 — Pure Adaptive 3-Tier Zoom-LOD Cartography & Label Decluttering Engine.
 * Strictly DOM-free, zero browser/Node globals, zero external URLs.
 * Shared identically by 3D WebGL Earth (`render/atlas-webgl.js`) and 2D projections (`render/globe-canvas.js`).
 */

export const LABEL_LOD_TIERS = Object.freeze({
  FAR: 'far',
  MEDIUM: 'medium',
  CLOSE: 'close',
});

/**
 * Resolves the active cartographic label tier from the effective viewport zoom factor.
 * - far    (zoom < 1.65): countries & major territories + forced anchors/search
 * - medium (1.65..2.94):  countries + national capitals + Tier-1 megacities
 * - close  (zoom >= 2.95): countries + capitals + Tier-1/2/3 cities + regional/Jharkhand towns
 */
export function resolveLabelTier(zoom = 1) {
  const z = Number(zoom);
  if (!Number.isFinite(z) || z < 1.65) return LABEL_LOD_TIERS.FAR;
  if (z < 2.95) return LABEL_LOD_TIERS.MEDIUM;
  return LABEL_LOD_TIERS.CLOSE;
}

/**
 * Builds prioritized geographic label candidates from read-only Atlas reference stores
 * without mutating or duplicating the editable 30-anchor gazetteer.
 */
export function buildAtlasLabelCandidates({
  countriesDb = null,
  citiesDb = null,
  extraTowns = [],
  zoom = 1,
  searchHighlight = null,
} = {}) {
  const tier = resolveLabelTier(zoom);
  const out = [];
  const seen = new Set();

  const push = (item) => {
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon) || !item.label) return;
    const key = item.id || `${item.kind}:${item.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  if (searchHighlight && Number.isFinite(searchHighlight.lat) && Number.isFinite(searchHighlight.lon)) {
    push({
      id: `hl:${searchHighlight.id || searchHighlight.name}`,
      label: String(searchHighlight.name || searchHighlight.label || 'Selected'),
      lat: searchHighlight.lat,
      lon: searchHighlight.lon,
      kind: 'highlight',
      priority: 100000,
      force: true,
      dotRadius: 4.5,
      color: '#FBBF24',
      font: '700 10.5px system-ui, sans-serif',
      charW: 6.2,
    });
  }

  // Country & territory labels across all tiers (sovereign countries prioritized by area & pop).
  const countries = countriesDb?.listCountries?.() ?? [];
  for (const c of countries) {
    if (!c?.centroid) continue;
    const isSovereign = c.entityType === 'country';
    const areaScore = Math.log10(Math.max(10, c.area_km2 || 500));
    const popScore = Math.log10(Math.max(100, c.population || 1000));
    if (tier === LABEL_LOD_TIERS.FAR && !isSovereign && (c.area_km2 || 0) < 120000) continue;
    push({
      id: `c:${c.id}`,
      label: String(c.name).length > 18 ? String(c.name).replace('United States of America', 'United States').replace('Democratic Republic of the Congo', 'DR Congo').replace('Central African Republic', 'Central African Rep.') : String(c.name),
      lat: c.centroid.lat,
      lon: c.centroid.lon,
      kind: 'country',
      priority: (isSovereign ? 500 : 300) + areaScore * 20 + popScore * 14,
      force: false,
      dotRadius: 0,
      color: isSovereign ? 'rgba(203, 213, 225, 0.88)' : 'rgba(148, 163, 184, 0.78)',
      font: tier === LABEL_LOD_TIERS.FAR ? '600 9px system-ui, sans-serif' : '600 8.5px system-ui, sans-serif',
      charW: 5.5,
      uppercase: true,
    });
  }

  // Cities & capitals unlock cleanly at Medium & Close zoom.
  if (tier !== LABEL_LOD_TIERS.FAR) {
    const maxCityTier = tier === LABEL_LOD_TIERS.MEDIUM ? 1 : 3;
    const cities = citiesDb?.listCities?.({ maxTier: maxCityTier }) ?? [];
    for (const city of cities) {
      const popScore = Math.log10(Math.max(1000, city.population || 10000));
      push({
        id: `city:${city.id}`,
        label: String(city.name),
        lat: city.lat,
        lon: city.lon,
        kind: city.isCapital ? 'capital' : 'city',
        priority: (city.isCapital ? 420 : 220) + popScore * 18,
        force: false,
        dotRadius: city.isCapital ? 2.6 : 1.9,
        color: city.isCapital ? '#7DD3FC' : '#E2E8F0',
        font: city.isCapital ? '600 9.2px system-ui, sans-serif' : '500 8.8px system-ui, sans-serif',
        charW: 5.3,
      });
    }
    if (tier === LABEL_LOD_TIERS.MEDIUM) {
      // Also include smaller national capitals in medium view when room permits
      const caps = citiesDb?.listCities?.({ capitalsOnly: true }) ?? [];
      for (const cap of caps) {
        const popScore = Math.log10(Math.max(1000, cap.population || 10000));
        push({
          id: `city:${cap.id}`,
          label: String(cap.name),
          lat: cap.lat,
          lon: cap.lon,
          kind: 'capital',
          priority: 360 + popScore * 12,
          force: false,
          dotRadius: 2.3,
          color: '#7DD3FC',
          font: '600 8.8px system-ui, sans-serif',
          charW: 5.2,
        });
      }
    }
  }

  // Regional / Jharkhand extra towns (Stage 8) unlock strictly at Close zoom.
  if (tier === LABEL_LOD_TIERS.CLOSE && Array.isArray(extraTowns) && extraTowns.length > 0) {
    for (const t of extraTowns) {
      const isHq = Boolean(t.isDistrictHq || t.isCapital);
      push({
        id: `town:${t.id}`,
        label: String(t.name),
        lat: t.lat,
        lon: t.lon,
        kind: isHq ? 'district' : 'town',
        priority: (isHq ? 480 : 260) + (t.priority ?? 0) + Math.log10(Math.max(1000, t.population || 5000)) * 10,
        force: false,
        dotRadius: isHq ? 2.8 : 1.7,
        color: isHq ? '#5EEAD4' : '#CBD5E1',
        font: isHq ? '600 9.4px system-ui, sans-serif' : '500 8.4px system-ui, sans-serif',
        charW: 5.2,
      });
    }
  }

  return out;
}

function boxesOverlap(a, b, pad = 2) {
  return !(
    a.x1 + pad <= b.x0 ||
    a.x0 - pad >= b.x1 ||
    a.y1 + pad <= b.y0 ||
    a.y0 - pad >= b.y1
  );
}

/**
 * Deterministic 4-slot greedy bounding-box collision avoidance for projected screen candidates.
 * Guarantees zero overlapping placed non-forced labels and avoids HUD reserve rectangles.
 */
export function selectAdaptiveLabels({
  projectedCandidates = [],
  width = 360,
  height = 240,
  hudReservedBoxes = [],
  initialOccupiedBoxes = [],
  zoom = 1,
  maxLabels = null,
} = {}) {
  const tier = resolveLabelTier(zoom);
  const cap = Number.isFinite(maxLabels) && maxLabels > 0
    ? maxLabels
    : tier === LABEL_LOD_TIERS.FAR
      ? (width < 460 ? 18 : 30)
      : tier === LABEL_LOD_TIERS.MEDIUM
        ? (width < 460 ? 28 : 48)
        : (width < 460 ? 38 : 68);

  const occupied = [...hudReservedBoxes, ...initialOccupiedBoxes];
  const sorted = [...projectedCandidates].sort((a, b) => {
    if (Boolean(a.force) !== Boolean(b.force)) return a.force ? -1 : 1;
    return (b.priority ?? 0) - (a.priority ?? 0);
  });

  const placed = [];
  let hiddenCount = 0;

  for (const c of sorted) {
    if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) {
      hiddenCount += 1;
      continue;
    }
    if (!c.force && placed.length >= cap) {
      hiddenCount += 1;
      continue;
    }

    const display = c.uppercase ? String(c.label).toUpperCase() : String(c.label);
    const charW = c.charW ?? 5.4;
    const tw = Math.min(width * 0.44, Math.max(20, display.length * charW + 4));
    const th = c.kind === 'country' ? 11 : 12;

    const slots = c.kind === 'country'
      ? [
          { tx: c.x, ty: c.y + 3, align: 'center', bx: c.x - tw * 0.5, by: c.y - 7 },
          { tx: c.x, ty: c.y - 8, align: 'center', bx: c.x - tw * 0.5, by: c.y - 18 },
          { tx: c.x, ty: c.y + 14, align: 'center', bx: c.x - tw * 0.5, by: c.y + 4 },
        ]
      : [
          { tx: c.x + 7, ty: c.y + 3, align: 'left', bx: c.x + 5, by: c.y - 8 },
          { tx: c.x, ty: c.y - 8, align: 'center', bx: c.x - tw * 0.5, by: c.y - 18 },
          { tx: c.x, ty: c.y + 14, align: 'center', bx: c.x - tw * 0.5, by: c.y + 4 },
          { tx: c.x - 7, ty: c.y + 3, align: 'right', bx: c.x - tw - 7, by: c.y - 8 },
        ];

    let chosen = null;
    let chosenBox = null;
    for (const s of slots) {
      const box = { x0: s.bx, y0: s.by, x1: s.bx + tw, y1: s.by + th };
      if (box.x0 < 4 || box.x1 > width - 4 || box.y0 < 4 || box.y1 > height - 28) continue;
      if (!occupied.some((o) => boxesOverlap(box, o))) {
        chosen = s;
        chosenBox = box;
        break;
      }
    }

    if (!chosen && c.force) {
      const bx = Math.max(6, Math.min(width - tw - 6, c.x + 7));
      const by = Math.max(8, Math.min(height - 40, c.y - 8));
      chosen = { tx: bx, ty: by + 9, align: 'left' };
      chosenBox = { x0: bx, y0: by, x1: bx + tw, y1: by + th };
    }

    if (!chosen || !chosenBox) {
      hiddenCount += 1;
      continue;
    }

    occupied.push(chosenBox);
    placed.push({
      ...c,
      display,
      tx: chosen.tx,
      ty: chosen.ty,
      align: chosen.align,
      box: chosenBox,
    });
  }

  return { tier, placed, hiddenCount };
}
