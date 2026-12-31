/**
 * RelativMap v9.2 — Pure Cosmic Scale Ladder & Deep-Space Cross-Comparison Engine.
 * Spans ~27 orders of magnitude (spacecraft meters -> asteroids -> planets -> stars
 * -> AU -> light-year -> galaxies -> observable universe particle horizon).
 *
 * Strictly pure JS: zero DOM, browser, network, or Node built-in imports. Zero URLs.
 * Every missing measurement remains explicitly null — never guessed or fabricated.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';

const DEFAULT_C_MS = 299792458;
const DEFAULT_G = 6.6743e-11;
const DEFAULT_G0 = 9.80665;
const DEFAULT_AU_M = 149597870700;
const DEFAULT_LY_M = 9460730472580800;
const DEFAULT_PC_M = 30856775814913673;
const DEFAULT_R_SUN_M = 695700000;
const DEFAULT_M_SUN_KG = 1.988409870698051e30;

// Log10 domain boundaries in meters (1 m .. 10^27 m).
export const LADDER_LOG_MIN = 0;
export const LADDER_LOG_MAX = 27;

/**
 * Curated, sourced cosmic scale anchors (all lengths are characteristic radii or half-spans in meters).
 * Discloses whether each anchor is an exact unit benchmark, physical body radius, orbital radius,
 * or model-dependent cosmological horizon.
 */
export const COSMIC_SCALE_ANCHORS = deepFreeze([
  { id: 'parker-solar-probe', label: 'Parker', span_m: 1.5, kind: 'spacecraft', spanBasis: 'radius-equiv', qualityTag: 'CATALOG_REPORTED', sourceRef: 'JHUAPL / NASA Parker Solar Probe' },
  { id: 'iss', label: 'ISS', span_m: 54, kind: 'spacecraft', spanBasis: 'half-span', qualityTag: 'CATALOG_REPORTED', sourceRef: 'NASA ISS 108.5 m truss half-span' },
  { id: 'bennu', label: 'Bennu', span_m: 245, kind: 'asteroid', spanBasis: 'mean-radius', qualityTag: 'DIRECTLY_OBSERVED', sourceRef: 'OSIRIS-REx / JPL SBDB' },
  { id: 'ryugu', label: 'Ryugu', span_m: 448, kind: 'asteroid', spanBasis: 'mean-radius', qualityTag: 'DIRECTLY_OBSERVED', sourceRef: 'Hayabusa2 / JAXA' },
  { id: 'halley', label: 'Halley', span_m: 5500, kind: 'comet', spanBasis: 'mean-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'JPL SBDB (1P/Halley)' },
  { id: 'phobos', label: 'Phobos', span_m: 11100, kind: 'moon', spanBasis: 'mean-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'NASA NSSDC Martian Satellite Fact Sheet' },
  { id: 'ceres', label: 'Ceres', span_m: 469730, kind: 'dwarf-planet', spanBasis: 'mean-radius', qualityTag: 'DIRECTLY_OBSERVED', sourceRef: 'Dawn / JPL SBDB (1 Ceres)' },
  { id: 'moon', label: 'Moon', span_m: 1737400, kind: 'moon', spanBasis: 'mean-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'IAU / NASA Lunar Fact Sheet' },
  { id: 'earth', label: 'Earth', span_m: 6371000, kind: 'planet', spanBasis: 'mean-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'IUGG / WGS84 mean spherical radius' },
  { id: 'jupiter', label: 'Jupiter', span_m: 69911000, kind: 'planet', spanBasis: 'mean-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'IAU 2015 / NASA Planetary Fact Sheet' },
  { id: 'sun', label: 'Sun', span_m: DEFAULT_R_SUN_M, kind: 'star', spanBasis: 'nominal-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'IAU 2015 Resolution B3' },
  { id: 'sirius-a', label: 'Sirius A', span_m: 1.711 * DEFAULT_R_SUN_M, kind: 'star', spanBasis: 'radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'Bond et al. (2017) ApJ 840' },
  { id: 'betelgeuse', label: 'Betelgeuse', span_m: 764 * DEFAULT_R_SUN_M, kind: 'star', spanBasis: 'photospheric-radius', qualityTag: 'MODEL_DEPENDENT', sourceRef: 'Joyce et al. (2020) ApJ 902' },
  { id: 'neptune-orbit', label: 'Neptune Orb.', span_m: 30.07 * DEFAULT_AU_M, kind: 'orbit', spanBasis: 'semi-major-axis', qualityTag: 'CATALOG_REPORTED', sourceRef: 'NASA Planetary Fact Sheet' },
  { id: 'helio-100au', label: '100 AU', span_m: 100 * DEFAULT_AU_M, kind: 'benchmark', spanBasis: 'reference-span', qualityTag: 'EXACT_UNIT', sourceRef: 'IAU 2012 AU definition × 100' },
  { id: 'one-ly', label: '1 ly', span_m: DEFAULT_LY_M, kind: 'benchmark', spanBasis: 'reference-span', qualityTag: 'EXACT_UNIT', sourceRef: 'IAU Julian light-year' },
  { id: 'milky-way', label: 'Milky Way', span_m: 16000 * DEFAULT_PC_M, kind: 'galaxy', spanBasis: 'disk-radius', qualityTag: 'MODEL_DEPENDENT', sourceRef: 'GRAVITY / Goodwin (~32 kpc diameter / 2)' },
  { id: 'andromeda-m31', label: 'Andromeda', span_m: 23250 * DEFAULT_PC_M, kind: 'galaxy', spanBasis: 'disk-radius', qualityTag: 'CATALOG_REPORTED', sourceRef: 'McConnachie (2012) / NED (~46.5 kpc diameter / 2)' },
  { id: 'local-group', label: 'Local Grp', span_m: 1.5e6 * DEFAULT_PC_M, kind: 'structure', spanBasis: 'approx-radius', qualityTag: 'MODEL_DEPENDENT', sourceRef: 'McConnachie (2012) ~3 Mpc span / 2' },
  { id: 'obs-universe', label: 'Obs. Univ.', span_m: 46.5e9 * DEFAULT_LY_M, kind: 'cosmology', spanBasis: 'particle-horizon-radius', qualityTag: 'MODEL_DEPENDENT', sourceRef: 'Planck 2018 Lambda-CDM comoving horizon' },
]);

/**
 * Curated deep-space Observatory pairs for cross-category scale comparison inside Comparison Lab.
 */
export const DEEP_SPACE_PRESETS = deepFreeze([
  { id: 'sun-betelgeuse', label: 'Sun vs Betelgeuse', idA: 'sun', idB: 'betelgeuse' },
  { id: 'sun-sirius-a', label: 'Sun vs Sirius A', idA: 'sun', idB: 'sirius-a' },
  { id: 'sirius-pair', label: 'Sirius A vs B', idA: 'sirius-a', idB: 'sirius-b' },
  { id: 'alpha-prox', label: 'Alpha Cen A vs Proxima', idA: 'alpha-cen-a', idB: 'proxima-centauri' },
  { id: 'mw-m31', label: 'Milky Way vs M31', idA: 'milky-way', idB: 'andromeda-m31' },
  { id: 'sgra-m87', label: 'Sgr A* vs M87*', idA: 'sgr-a-star-ext', idB: 'm87-star-ext' },
]);

function safePos(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function safeFinite(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function safeRatio(a, b) {
  const pa = safePos(a);
  const pb = safePos(b);
  if (pa === null || pb === null) return null;
  const r = pa / pb;
  return Number.isFinite(r) ? r : null;
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

export function normalizeLogPosition(meters, logMin = LADDER_LOG_MIN, logMax = LADDER_LOG_MAX) {
  const m = safePos(meters);
  if (m === null) return null;
  const lg = Math.log10(m);
  return {
    log10_m: lg,
    pos: clamp01((lg - logMin) / Math.max(1e-9, logMax - logMin)),
    inDomain: lg >= logMin && lg <= logMax,
  };
}

/**
 * Formats an astronomical/cosmic length cleanly across 27 orders of magnitude.
 */
export function formatCosmicSpan(meters, constants = null) {
  const m = safePos(meters);
  if (m === null) return '—';
  const auM = constants?.AU?.value ?? DEFAULT_AU_M;
  const lyM = constants?.ly?.value ?? DEFAULT_LY_M;
  const pcM = constants?.pc?.value ?? DEFAULT_PC_M;
  if (m < 0.01) return `${(m * 1000).toFixed(2)} mm`;
  if (m < 1) return `${(m * 100).toFixed(2)} cm`;
  if (m < 1000) return `${m.toFixed(m < 10 ? 2 : 0)} m`;
  if (m < 0.05 * auM) {
    const km = m / 1000;
    return km >= 1e6 ? `${km.toExponential(2)} km` : `${km.toLocaleString('en-US', { maximumFractionDigits: km >= 100 ? 0 : 2 })} km`;
  }
  if (m < 0.1 * lyM) {
    const au = m / auM;
    return au >= 1000 ? `${au.toExponential(2)} AU` : `${au.toFixed(au >= 10 ? 1 : 2)} AU`;
  }
  if (m < 1000 * pcM) {
    return `${(m / lyM).toFixed(m / lyM >= 100 ? 0 : 2)} ly`;
  }
  if (m < 1e6 * pcM) {
    return `${(m / (1000 * pcM)).toFixed(2)} kpc`;
  }
  if (m < 1e9 * lyM) {
    return `${(m / (1e6 * pcM)).toFixed(2)} Mpc`;
  }
  return `${(m / (1e9 * lyM)).toFixed(2)} Gly`;
}

/**
 * Computes logarithmic cosmic-ladder coordinates and physical intuition metrics for any
 * two TIMEFLOW object profiles (from `timeflowProfiles.compareObjectProfiles`).
 */
export function buildScaleLadderComparison(profileA, profileB, { constants = null, anchors = COSMIC_SCALE_ANCHORS } = {}) {
  const cMs = constants?.c?.value ?? DEFAULT_C_MS;
  const gConst = constants?.G?.value ?? DEFAULT_G;
  const g0 = constants?.g0?.value ?? DEFAULT_G0;

  const phA = profileA?.physicalProperties ?? {};
  const phB = profileB?.physicalProperties ?? {};
  const rA_m = safePos(phA.radius_km) !== null ? phA.radius_km * 1000 : null;
  const rB_m = safePos(phB.radius_km) !== null ? phB.radius_km * 1000 : null;
  const mA_kg = safePos(phA.mass_kg);
  const mB_kg = safePos(phB.mass_kg);
  const gA = safePos(phA.surfaceGravity_ms2);
  const gB = safePos(phB.surfaceGravity_ms2);

  const normA = normalizeLogPosition(rA_m);
  const normB = normalizeLogPosition(rB_m);

  const radiusRatio_AtoB = safeRatio(rA_m, rB_m);
  const ordersOfMagnitude = radiusRatio_AtoB !== null ? Math.abs(Math.log10(radiusRatio_AtoB)) : null;

  const isArtA = Boolean(profileA?.kind === 'spacecraft' || profileA?.isArtificial);
  const isArtB = Boolean(profileB?.kind === 'spacecraft' || profileB?.isArtificial);
  const bothNaturalBodies = !isArtA && !isArtB && rA_m !== null && rB_m !== null;

  let largerName = null;
  let smallerName = null;
  let volumeFitCount = null;
  if (rA_m !== null && rB_m !== null) {
    if (Math.abs(rA_m - rB_m) <= 1e-9 * Math.max(rA_m, rB_m)) {
      largerName = profileA?.name ?? 'Object A';
      smallerName = profileB?.name ?? 'Object B';
      volumeFitCount = 1;
    } else if (rA_m > rB_m) {
      largerName = profileA?.name ?? 'Object A';
      smallerName = profileB?.name ?? 'Object B';
      volumeFitCount = Math.pow(rA_m / rB_m, 3);
    } else {
      largerName = profileB?.name ?? 'Object B';
      smallerName = profileA?.name ?? 'Object A';
      volumeFitCount = Math.pow(rB_m / rA_m, 3);
    }
    if (!Number.isFinite(volumeFitCount)) volumeFitCount = null;
  }

  const schwarzschildA_m = mA_kg !== null ? (2 * gConst * mA_kg) / (cMs * cMs) : null;
  const schwarzschildB_m = mB_kg !== null ? (2 * gConst * mB_kg) / (cMs * cMs) : null;
  const compactnessA = schwarzschildA_m !== null && rA_m !== null ? schwarzschildA_m / rA_m : null;
  const compactnessB = schwarzschildB_m !== null && rB_m !== null ? schwarzschildB_m / rB_m : null;

  const mappedAnchors = anchors
    .map((a) => {
      const norm = normalizeLogPosition(a.span_m);
      return norm ? { ...a, ...norm } : null;
    })
    .filter(Boolean)
    .sort((x, y) => x.log10_m - y.log10_m);

  return deepFreeze({
    logMin: LADDER_LOG_MIN,
    logMax: LADDER_LOG_MAX,
    anchors: mappedAnchors,
    pinA: {
      id: profileA?.bodyId ?? profileA?.id ?? 'a',
      name: profileA?.name ?? 'Object A',
      radius_m: rA_m,
      formattedSpan: formatCosmicSpan(rA_m, constants),
      log10_m: normA?.log10_m ?? null,
      pos: normA?.pos ?? null,
      inDomain: normA?.inDomain ?? false,
      colorHex: profileA?.colorHex ?? '#38BDF8',
    },
    pinB: {
      id: profileB?.bodyId ?? profileB?.id ?? 'b',
      name: profileB?.name ?? 'Object B',
      radius_m: rB_m,
      formattedSpan: formatCosmicSpan(rB_m, constants),
      log10_m: normB?.log10_m ?? null,
      pos: normB?.pos ?? null,
      inDomain: normB?.inDomain ?? false,
      colorHex: profileB?.colorHex ?? '#F59E0B',
    },
    radiusRatio_AtoB: safeFinite(radiusRatio_AtoB),
    ordersOfMagnitude: safeFinite(ordersOfMagnitude),
    bothNaturalBodies,
    largerName,
    smallerName,
    volumeFitCount: safeFinite(volumeFitCount),
    weightRef_kg: 100,
    weightOnA_kg: gA !== null ? (100 * gA) / g0 : null,
    weightOnB_kg: gB !== null ? (100 * gB) / g0 : null,
    lightCrossA_s: rA_m !== null ? (2 * rA_m) / cMs : null,
    lightCrossB_s: rB_m !== null ? (2 * rB_m) / cMs : null,
    schwarzschildA_m: safeFinite(schwarzschildA_m),
    schwarzschildB_m: safeFinite(schwarzschildB_m),
    compactnessA: safeFinite(compactnessA),
    compactnessB: safeFinite(compactnessB),
    densityRatio_AtoB: safeRatio(phA.meanDensity_kgm3, phB.meanDensity_kgm3),
    note: 'Logarithmic visual scale — each major tick marks a 10× jump in radius/span (not linear).',
  });
}

/**
 * Extracts a normalized physical characteristic-size record from any canonical celestialIndex entry
 * (stars, galaxies, compact objects, exoplanets, or Solar System bodies) without inventing missing data.
 */
export function extractDeepSpaceMetrics(rec, constants = null) {
  if (!rec) return null;
  const cMs = constants?.c?.value ?? DEFAULT_C_MS;
  const gConst = constants?.G?.value ?? DEFAULT_G;
  const rSunM = constants?.R_sun?.value ?? DEFAULT_R_SUN_M;
  const mSunKg = constants?.M_sun?.value ?? DEFAULT_M_SUN_KG;
  const pcM = constants?.pc?.value ?? DEFAULT_PC_M;
  const rEarthM = constants?.R_earth_mean?.value ?? 6371000;
  const raw = rec.raw ?? {};
  const astro = rec.astrophysics ?? {};

  let radius_m = null;
  let spanLabel = 'Radius';
  if (safePos(raw.radius_solar) !== null) {
    radius_m = raw.radius_solar * rSunM;
    spanLabel = 'Stellar radius';
  } else if (safePos(raw.diameter_kpc) !== null) {
    radius_m = (raw.diameter_kpc * 1000 * pcM) / 2;
    spanLabel = 'Disk half-span (D/2)';
  } else if (safePos(raw.radius_km) !== null) {
    radius_m = raw.radius_km * 1000;
    spanLabel = 'Body radius';
  } else if (safePos(raw.planetRadius_rearth) !== null) {
    radius_m = raw.planetRadius_rearth * rEarthM;
    spanLabel = 'Planet radius';
  } else if (safePos(raw.radius_m) !== null) {
    radius_m = raw.radius_m;
    spanLabel = 'Mean radius';
  }

  let mass_solar = safePos(raw.mass_solar);
  if (mass_solar === null && rec.id === 'sun') mass_solar = 1.0;
  const mass_kg = mass_solar !== null ? mass_solar * mSunKg : null;
  const schwarzschild_m = mass_kg !== null ? (2 * gConst * mass_kg) / (cMs * cMs) : null;

  // For black holes where photospheric radius is undefined, report event-horizon Schwarzschild radius explicitly
  if (radius_m === null && (raw.category === 'stellar-bh' || raw.category === 'imbh' || raw.category === 'smbh') && schwarzschild_m !== null) {
    radius_m = schwarzschild_m;
    spanLabel = 'Schwarzschild r_s (non-spinning ref.)';
  }

  const distance_pc = safePos(raw.distance_pc)
    ?? safePos(astro.distance_pc)
    ?? (safePos(raw.distance_kpc) !== null ? raw.distance_kpc * 1000 : null)
    ?? (safePos(raw.distance_Mpc) !== null ? raw.distance_Mpc * 1e6 : null);

  return {
    id: rec.id,
    name: rec.name,
    category: rec.category,
    classification: rec.classification,
    colorHex: rec.colorHex ?? '#38BDF8',
    qualityTag: rec.qualityTag ?? raw.qualityTag ?? 'CATALOG_REPORTED',
    sourceRef: rec.sourceRef ?? raw.sourceRef ?? 'Observatory Catalog',
    radius_m: safeFinite(radius_m),
    spanLabel,
    formattedSpan: formatCosmicSpan(radius_m, constants),
    logPos: normalizeLogPosition(radius_m),
    mass_solar: safeFinite(mass_solar),
    schwarzschild_km: schwarzschild_m !== null ? schwarzschild_m / 1000 : null,
    lightCross_s: radius_m !== null ? (2 * radius_m) / cMs : null,
    teff_K: safePos(raw.teff_K) ?? safePos(astro.teff_K),
    luminosity_solar: safePos(raw.luminosity_solar) ?? safePos(astro.luminosity_solar),
    distance_pc: safeFinite(distance_pc),
    absMag_V: safeFinite(raw.absMag_V ?? astro.absMag_V),
    redshift: safeFinite(raw.redshift),
    isOrbitalSimulationBody: Boolean(rec.isOrbitalSimulationBody),
  };
}

/**
 * Pure deep-space / stellar cross-comparison backed by `celestialIndex`.
 * Explicitly marks results as Observatory catalog comparisons rather than live orbital simulations.
 */
export function compareStellarEntries(idOrRecA, idOrRecB, { celestialIndex = null, constants = null } = {}) {
  const recA = typeof idOrRecA === 'string' ? celestialIndex?.getObject?.(idOrRecA) : idOrRecA;
  const recB = typeof idOrRecB === 'string' ? celestialIndex?.getObject?.(idOrRecB) : idOrRecB;
  if (!recA || !recB) return null;

  const a = extractDeepSpaceMetrics(recA, constants);
  const b = extractDeepSpaceMetrics(recB, constants);
  const radiusRatio = safeRatio(a.radius_m, b.radius_m);
  const hasModelDep = a.qualityTag === 'MODEL_DEPENDENT' || b.qualityTag === 'MODEL_DEPENDENT';

  const tier = hasModelDep ? ACCURACY_TIERS.EDUCATIONAL_VISUAL : ACCURACY_TIERS.WEAK_FIELD_APPROX;

  return createScienceResult({
    value: {
      a,
      b,
      ratiosAtoB: {
        radius: safeFinite(radiusRatio),
        volume: radiusRatio !== null && Number.isFinite(Math.pow(radiusRatio, 3)) ? Math.pow(radiusRatio, 3) : null,
        mass: safeRatio(a.mass_solar, b.mass_solar),
        luminosity: safeRatio(a.luminosity_solar, b.luminosity_solar),
        teff: safeRatio(a.teff_K, b.teff_K),
        distance: safeRatio(a.distance_pc, b.distance_pc),
      },
      ordersOfMagnitude: radiusRatio !== null ? Math.abs(Math.log10(radiusRatio)) : null,
      disclosure: 'Observatory catalog comparison — deep-space entries are not simulated inside TIMEFLOW AU orbital mechanics.',
    },
    unit: 'Ratios / R_sun / M_sun / L_sun / K / pc',
    tier,
    exaggerationFactor: tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL ? 1 : null,
    scientificLevel: 2,
    model: 'cosmic-scale-deep-space-comparison',
    validRange: 'Curated Gaia DR3 / Hipparcos / NED / EHT / IAU nominal catalog entries',
    approximationNote: 'Black hole sizes show non-spinning Schwarzschild r_s = 2GM/c^2 reference radius; unmeasured values stay null.',
    sourceRef: `${a.sourceRef} · ${b.sourceRef}`,
    representation: REPRESENTATIONS.MEASUREMENT,
  });
}
