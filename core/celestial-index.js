/**
 * RelativMap v9.2 — Unified Pure Celestial Index (DOM-free, zero external URLs).
 * Combines TIMEFLOW's Solar System orbital catalog (stars/planets/moons/dwarfs/
 * asteroids/comets/spacecraft) with Observatory's deep-space catalog (stars,
 * exoplanets, galaxies, extreme objects & astrophysical events) into one single
 * canonical searchable index with zero conflicting duplicate records (e.g., Sun
 * merges cleanly across TIMEFLOW and Observatory via explicit crossLinks).
 */

import { deepFreeze } from './accuracy.js';

export const CELESTIAL_CATEGORIES = Object.freeze([
  'star',
  'planet',
  'moon',
  'dwarf-planet',
  'asteroid',
  'comet',
  'spacecraft',
  'exoplanet',
  'galaxy',
  'extreme',
  'event',
]);

export const CATEGORY_LABELS = deepFreeze({
  star: 'Stars',
  planet: 'Planets',
  moon: 'Moons',
  'dwarf-planet': 'Dwarf Planets',
  asteroid: 'Asteroids',
  comet: 'Comets',
  spacecraft: 'Spacecraft',
  exoplanet: 'Exoplanets',
  galaxy: 'Galaxies',
  extreme: 'Compact & Extreme',
  event: 'Astrophysical Events',
});

// Explicit bidirectional domain associations beyond parentId <-> child links.
const STATIC_RELATED_PAIRS = [
  ['sun', 'parker-solar-probe'],
  ['jupiter', 'voyager-1'],
  ['saturn', 'voyager-1'],
  ['jupiter', 'voyager-2'],
  ['saturn', 'voyager-2'],
  ['uranus', 'voyager-2'],
  ['neptune', 'voyager-2'],
  ['pluto', 'new-horizons'],
  ['jupiter', 'new-horizons'],
  ['jupiter', 'juno'],
  ['saturn', 'cassini'],
  ['enceladus', 'cassini'],
  ['titan', 'cassini'],
  ['moon', 'artemis-1'],
  ['earth', 'iss'],
  ['earth', 'hubble'],
  ['earth', 'jwst'],
  ['proxima-centauri', 'proxima-cen-b'],
  ['sirius-a', 'sirius-b'],
  ['procyon-a', 'procyon-b'],
  ['alpha-cen-a', 'alpha-cen-b'],
  ['alpha-cen-a', 'proxima-centauri'],
  ['trappist-1', 'trappist-1-e'],
  ['milky-way', 'sgr-a-star-ext'],
];

function addUnique(list, item) {
  if (item && !list.includes(item)) list.push(item);
}

/**
 * Creates a unified, immutable celestial index backed by live injected data bundles.
 */
export function createCelestialIndex({
  timeflowCatalog = {},
  timeflowProfilesData = {},
  observatoryCatalog = {},
  assetRegistry = null,
} = {}) {
  const byId = new Map();
  const relatedMap = new Map();
  const mergedIds = [];

  const ensureRel = (id) => {
    if (!relatedMap.has(id)) relatedMap.set(id, []);
    return relatedMap.get(id);
  };

  const linkPair = (a, b) => {
    if (!a || !b || a === b) return;
    if (!byId.has(a) || !byId.has(b)) return;
    addUnique(ensureRel(a), b);
    addUnique(ensureRel(b), a);
  };

  const profiles = timeflowProfilesData?.profiles ?? {};
  const tfBodies = Array.isArray(timeflowCatalog?.bodies) ? timeflowCatalog.bodies : [];

  // 1. Register TIMEFLOW Solar System orbital bodies first (canonical orbital truth).
  for (const body of tfBodies) {
    if (!body?.id) continue;
    const prof = profiles[body.id] ?? {};
    const missionNames = Array.isArray(prof.explorationMissions) ? prof.explorationMissions : [];
    const status = prof.spacecraftDetail?.status ?? null;
    const record = {
      id: body.id,
      name: body.name,
      category: body.kind,
      primaryWorkspace: 'timeflow',
      workspaces: ['timeflow'],
      isOrbitalSimulationBody: true,
      isArtificial: Boolean(body.isArtificial),
      parentId: body.parentId ?? null,
      colorHex: body.colorHex ?? '#38BDF8',
      propagator: body.propagator ?? null,
      qualityTag: body.qualityTag ?? 'CATALOG_REPORTED',
      sourceRef: body.sourceRef ?? null,
      classification: prof.classification ?? body.kind,
      summary: prof.summary ?? '',
      missionStatus: status,
      missions: missionNames,
      spectralClass: prof.spectralClass ?? null,
      linkedCatalogIds: { timeflow: body.id },
      searchText: [
        body.id,
        body.name,
        body.kind,
        body.parentId ?? '',
        body.propagator ?? '',
        body.sourceRef ?? '',
        prof.classification ?? '',
        prof.summary ?? '',
        status ?? '',
        ...missionNames,
      ].join(' ').toLowerCase(),
      raw: body,
    };
    byId.set(body.id, record);
  }

  // 2. Merge Observatory stars — merging 'sun' onto TIMEFLOW's Sun so zero duplicate exists.
  const obsStars = Array.isArray(observatoryCatalog?.stars) ? observatoryCatalog.stars : [];
  for (const star of obsStars) {
    if (!star?.id) continue;
    if (byId.has(star.id)) {
      const existing = byId.get(star.id);
      if (!existing.workspaces.includes('observatory')) existing.workspaces.push('observatory');
      existing.linkedCatalogIds.observatory = star.id;
      existing.spectralClass = existing.spectralClass ?? star.spectralClass ?? null;
      existing.astrophysics = {
        catalogId: star.catalogId ?? null,
        spectralClass: star.spectralClass ?? null,
        luminosityClass: star.luminosityClass ?? null,
        distance_pc: star.distance_pc ?? null,
        teff_K: star.teff_K ?? null,
        luminosity_solar: star.luminosity_solar ?? null,
        absMag_V: star.absMag_V ?? null,
        appMag_V: star.appMag_V ?? null,
      };
      existing.searchText = `${existing.searchText} ${star.catalogId ?? ''} ${star.spectralClass ?? ''} ${star.note ?? ''}`.toLowerCase();
      mergedIds.push(star.id);
      continue;
    }
    byId.set(star.id, {
      id: star.id,
      name: star.name,
      category: 'star',
      primaryWorkspace: 'observatory',
      workspaces: ['observatory'],
      isOrbitalSimulationBody: false,
      isArtificial: false,
      parentId: null,
      colorHex: (star.teff_K ?? 5778) > 9000 ? '#93C5FD' : (star.teff_K ?? 5778) < 4200 ? '#FCA5A5' : '#FDE68A',
      propagator: null,
      qualityTag: star.qualityTag ?? 'CATALOG_REPORTED',
      sourceRef: star.sourceRef ?? null,
      classification: `${star.spectralClass ?? 'Star'} · ${star.luminosityClass ?? 'Observatory Catalog'}`,
      summary: star.note ?? '',
      missionStatus: null,
      missions: [],
      spectralClass: star.spectralClass ?? null,
      astrophysics: {
        catalogId: star.catalogId ?? null,
        spectralClass: star.spectralClass ?? null,
        luminosityClass: star.luminosityClass ?? null,
        distance_pc: star.distance_pc ?? null,
        teff_K: star.teff_K ?? null,
        luminosity_solar: star.luminosity_solar ?? null,
        absMag_V: star.absMag_V ?? null,
        appMag_V: star.appMag_V ?? null,
      },
      linkedCatalogIds: { observatory: star.id },
      searchText: `${star.id} ${star.name} star ${star.catalogId ?? ''} ${star.spectralClass ?? ''} ${star.note ?? ''} ${star.sourceRef ?? ''}`.toLowerCase(),
      raw: star,
    });
  }

  // 3. Register remaining Observatory deep-space buckets honestly as non-orbital Observatory entries.
  const obsBuckets = [
    ['exoplanets', 'exoplanet', '#34D399'],
    ['galaxies', 'galaxy', '#C084FC'],
    ['extremes', 'extreme', '#F43F5E'],
    ['events', 'event', '#FB923C'],
  ];

  for (const [key, category, fallbackColor] of obsBuckets) {
    const items = Array.isArray(observatoryCatalog?.[key]) ? observatoryCatalog[key] : [];
    for (const item of items) {
      if (!item?.id || byId.has(item.id)) continue;
      byId.set(item.id, {
        id: item.id,
        name: item.name ?? item.title ?? item.id,
        category,
        primaryWorkspace: 'observatory',
        workspaces: ['observatory'],
        isOrbitalSimulationBody: false,
        isArtificial: false,
        parentId: item.hostStarId ?? null,
        colorHex: fallbackColor,
        propagator: null,
        qualityTag: item.qualityTag ?? 'CATALOG_REPORTED',
        sourceRef: item.sourceRef ?? null,
        classification: item.morphology ?? item.category ?? item.spectralClass ?? CATEGORY_LABELS[category] ?? category,
        summary: item.note ?? item.summary ?? '',
        missionStatus: null,
        missions: [],
        spectralClass: null,
        linkedCatalogIds: { observatory: item.id },
        searchText: `${item.id} ${item.name ?? item.title ?? ''} ${category} ${item.catalogId ?? ''} ${item.morphology ?? ''} ${item.category ?? ''} ${item.note ?? ''} ${item.sourceRef ?? ''}`.toLowerCase(),
        raw: item,
      });
    }
  }

  // 4. Build bidirectional parent <-> child and curated cross-links.
  for (const rec of byId.values()) {
    if (rec.parentId && byId.has(rec.parentId)) {
      linkPair(rec.id, rec.parentId);
    }
  }
  for (const [a, b] of STATIC_RELATED_PAIRS) {
    linkPair(a, b);
  }

  // Link exoplanets sharing host star prefix (e.g., trappist-1-* -> trappist-1).
  for (const rec of byId.values()) {
    if (rec.category === 'exoplanet' && rec.raw?.hostStarId && byId.has(rec.raw.hostStarId)) {
      linkPair(rec.id, rec.raw.hostStarId);
    }
  }

  const allRecords = deepFreeze([...byId.values()]);
  const frozenById = new Map(allRecords.map((r) => [r.id, r]));

  const byCategoryCounts = {};
  for (const cat of CELESTIAL_CATEGORIES) byCategoryCounts[cat] = 0;
  for (const rec of allRecords) {
    byCategoryCounts[rec.category] = (byCategoryCounts[rec.category] ?? 0) + 1;
  }

  const counts = deepFreeze({
    totalCanonical: allRecords.length,
    timeflowBodies: tfBodies.length,
    observatoryStars: obsStars.length,
    observatoryTotal: obsStars.length
      + (observatoryCatalog?.exoplanets?.length ?? 0)
      + (observatoryCatalog?.galaxies?.length ?? 0)
      + (observatoryCatalog?.extremes?.length ?? 0)
      + (observatoryCatalog?.events?.length ?? 0),
    mergedIds: [...mergedIds],
    byCategory: byCategoryCounts,
  });

  function getVisualSpec(id, { reason } = {}) {
    const rec = frozenById.get(id);
    if (!rec) return null;
    if (assetRegistry && typeof assetRegistry.getPrimaryVisualForObject === 'function') {
      return assetRegistry.getPrimaryVisualForObject(id, {
        name: rec.name,
        category: rec.category,
        colorHex: rec.colorHex,
        ...(reason ? { reason } : {}),
      });
    }
    return Object.freeze({
      isFallback: true,
      objectId: rec.id,
      name: rec.name,
      category: rec.category,
      colorHex: rec.colorHex,
      mediaKind: 'ILLUSTRATION',
      badgeLabel: 'ILLUSTRATION',
      disclosure: reason ?? 'No bundled asset registry supplied for this session.',
    });
  }

  function getObject(id) {
    return frozenById.get(String(id ?? '')) ?? null;
  }

  function listAll() {
    return allRecords;
  }

  function listByCategory(category) {
    return allRecords.filter((r) => r.category === category);
  }

  function listByWorkspace(workspace = 'all') {
    if (workspace === 'all') return allRecords;
    return allRecords.filter((r) => r.workspaces.includes(workspace));
  }

  function listOrbitalBodies() {
    return allRecords.filter((r) => r.isOrbitalSimulationBody);
  }

  function getCrossLinks(id) {
    const rec = frozenById.get(String(id ?? ''));
    if (!rec) return null;
    const relIds = relatedMap.get(rec.id) ?? [];
    const related = relIds.map((rid) => {
      const target = frozenById.get(rid);
      return target
        ? {
            id: target.id,
            name: target.name,
            category: target.category,
            primaryWorkspace: target.primaryWorkspace,
            isOrbitalSimulationBody: target.isOrbitalSimulationBody,
          }
        : null;
    }).filter(Boolean);
    return deepFreeze({
      id: rec.id,
      workspaces: rec.workspaces,
      linkedCatalogIds: rec.linkedCatalogIds,
      parentId: rec.parentId,
      children: allRecords.filter((r) => r.parentId === rec.id).map((c) => c.id),
      related,
    });
  }

  function search(query = '', { category = 'all', workspace = 'all', includeNonOrbital = true } = {}) {
    const q = String(query ?? '').trim().toLowerCase();
    const filtered = allRecords.filter((r) => {
      if (!includeNonOrbital && !r.isOrbitalSimulationBody) return false;
      if (category !== 'all' && r.category !== category) return false;
      if (workspace !== 'all' && !r.workspaces.includes(workspace)) return false;
      if (!q) return true;
      return r.searchText.includes(q);
    });
    if (!q) return filtered;
    return [...filtered].sort((a, b) => {
      const aExact = a.id === q || a.name.toLowerCase() === q ? 0 : a.name.toLowerCase().startsWith(q) || a.id.startsWith(q) ? 1 : 2;
      const bExact = b.id === q || b.name.toLowerCase() === q ? 0 : b.name.toLowerCase().startsWith(q) || b.id.startsWith(q) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      if (a.isOrbitalSimulationBody !== b.isOrbitalSimulationBody) return a.isOrbitalSimulationBody ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  return Object.freeze({
    getCounts: () => counts,
    listAll,
    listByCategory,
    listByWorkspace,
    listOrbitalBodies,
    getObject,
    getCrossLinks,
    getVisualSpec,
    search,
  });
}
