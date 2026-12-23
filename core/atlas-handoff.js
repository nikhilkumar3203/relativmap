/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, and sub-tab router
 * for RelativMap 6.0 Atlas (Earth & Geodesy Instrument).
 * Mirrors gravity-handoff.js, velocity-handoff.js, observatory-handoff.js,
 * cosmos-handoff.js, and transit-handoff.js.
 */

import { PhysicsValidationError } from './errors.js';

export const ATLAS_SUBTABS = Object.freeze([
  'explorer',
  'coords',
  'geodesy',
  'compare',
]);

const VALID_WORKSPACES = Object.freeze([
  'atlas',
  'velocity',
  'gravity',
  'transit',
  'cosmos',
  'observatory',
  'timeflow',
  'verify',
  'manual',
]);

const INTENT_ALLOWED_KEYS = new Set([
  'seq',
  'sourceWorkspace',
  'targetSub',
  'layer',
  'projMode',
  'siteId',
  'lat',
  'lon',
  'elevation_m',
  'utcUnixMs',
  'showTerminator',
  'orbitId',
  'probeLat',
  'probeAlt_m',
  'contextLabel',
  'caveatNote',
  'provenance',
]);

let globalSeq = 0;

export function nextAtlasIntentSeq() {
  globalSeq += 1;
  return globalSeq;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function assertOptionalString(val, field) {
  if (val === null || val === undefined) return;
  if (typeof val !== 'string' || !val.trim()) {
    throw new PhysicsValidationError('INVALID_VALUE', `${field} must be a non-empty string or null`, {
      field,
      value: val,
    });
  }
}

export function validateAtlasIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'atlasIntent must be a plain object or null', {
      field: 'atlasIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown atlasIntent key "${key}"`, {
        field: `atlasIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'atlasIntent.seq must be an integer >= 1', {
      field: 'atlasIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid atlasIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'atlasIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!ATLAS_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid atlasIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'atlasIntent.targetSub', value: intent.targetSub },
    );
  }
  if (intent.lat !== undefined && intent.lat !== null) {
    if (typeof intent.lat !== 'number' || !Number.isFinite(intent.lat) || intent.lat < -90 || intent.lat > 90) {
      throw new PhysicsValidationError('INVALID_LATITUDE', 'atlasIntent.lat must be in [-90, 90] or null', {
        field: 'atlasIntent.lat',
        value: intent.lat,
      });
    }
  }
  if (intent.lon !== undefined && intent.lon !== null) {
    if (typeof intent.lon !== 'number' || !Number.isFinite(intent.lon) || intent.lon < -180 || intent.lon > 180) {
      throw new PhysicsValidationError('INVALID_LONGITUDE', 'atlasIntent.lon must be in [-180, 180] or null', {
        field: 'atlasIntent.lon',
        value: intent.lon,
      });
    }
  }
  if (intent.probeLat !== undefined && intent.probeLat !== null) {
    if (typeof intent.probeLat !== 'number' || !Number.isFinite(intent.probeLat) || intent.probeLat < -90 || intent.probeLat > 90) {
      throw new PhysicsValidationError('INVALID_LATITUDE', 'atlasIntent.probeLat must be in [-90, 90] or null', {
        field: 'atlasIntent.probeLat',
        value: intent.probeLat,
      });
    }
  }
  for (const numKey of ['elevation_m', 'utcUnixMs', 'probeAlt_m']) {
    if (intent[numKey] !== undefined && intent[numKey] !== null) {
      if (typeof intent[numKey] !== 'number' || !Number.isFinite(intent[numKey])) {
        throw new PhysicsValidationError('NON_FINITE_NUMBER', `atlasIntent.${numKey} must be finite or null`, {
          field: `atlasIntent.${numKey}`,
          value: intent[numKey],
        });
      }
    }
  }
  for (const optBool of ['showTerminator']) {
    if (intent[optBool] !== undefined && intent[optBool] !== null && typeof intent[optBool] !== 'boolean') {
      throw new PhysicsValidationError('INVALID_VALUE', `atlasIntent.${optBool} must be boolean or null`, {
        field: `atlasIntent.${optBool}`,
        value: intent[optBool],
      });
    }
  }
  assertOptionalString(intent.layer, 'atlasIntent.layer');
  assertOptionalString(intent.projMode, 'atlasIntent.projMode');
  assertOptionalString(intent.siteId, 'atlasIntent.siteId');
  assertOptionalString(intent.orbitId, 'atlasIntent.orbitId');
  assertOptionalString(intent.contextLabel, 'atlasIntent.contextLabel');
  assertOptionalString(intent.caveatNote, 'atlasIntent.caveatNote');
  assertOptionalString(intent.provenance, 'atlasIntent.provenance');
}

export function atlasIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of INTENT_ALLOWED_KEYS) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

export function normalizeAtlasHandoff(intent) {
  validateAtlasIntent(intent);
  if (!intent) return null;
  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    layer: intent.layer ?? null,
    projMode: intent.projMode ?? null,
    siteId: intent.siteId ?? null,
    lat: intent.lat ?? null,
    lon: intent.lon ?? null,
    elevation_m: intent.elevation_m ?? null,
    utcUnixMs: intent.utcUnixMs ?? null,
    showTerminator: intent.showTerminator ?? null,
    orbitId: intent.orbitId ?? null,
    probeLat: intent.probeLat ?? null,
    probeAlt_m: intent.probeAlt_m ?? null,
    contextLabel: intent.contextLabel ?? null,
    caveatNote: intent.caveatNote ?? null,
    provenance: intent.provenance ?? null,
  });
}

export function buildAtlasIntentFromGravity({
  altB_m = 0,
  label = 'Gravity Clock Site',
  seq = nextAtlasIntentSeq(),
} = {}) {
  const safeAlt = Number.isFinite(altB_m) ? Math.max(-11000, Math.min(50000, altB_m)) : 0;
  return {
    seq,
    sourceWorkspace: 'gravity',
    targetSub: 'geodesy',
    probeAlt_m: safeAlt,
    contextLabel: `From Gravity: ${label} (${safeAlt.toFixed(0)} m)`,
    caveatNote: 'Atlas Geodesy Lab models WGS84 Somigliana normal gravity g(φ, h) vs W0 geoid potential; Earth local terrain mass anomalies are omitted.',
    provenance: 'Gravity Clock Lab',
  };
}

export function buildAtlasIntentFromVelocity({
  beta = 0,
  distance_m = null,
  seq = nextAtlasIntentSeq(),
} = {}) {
  const distKm = Number.isFinite(distance_m) && distance_m > 0 ? (distance_m / 1000).toFixed(0) : null;
  return {
    seq,
    sourceWorkspace: 'velocity',
    targetSub: 'explorer',
    layer: 'height',
    contextLabel: distKm
      ? `From Velocity (β=${Number(beta).toFixed(3)}c): Corridor ${distKm} km`
      : `From Velocity: Earth Surface Spin vs Lab Frame`,
    caveatNote: 'Earth rotation speeds on the geoid (≤465 m/s) are tiny compared to SR test velocities, yet sea-level clocks stay synchronized via oblate geoid shape W0.',
    provenance: 'Velocity SR Lab',
  };
}

export function buildAtlasIntentFromObservatory({
  siteId = 'obs-mauna-kea',
  objectName = 'Catalog Target',
  seq = nextAtlasIntentSeq(),
} = {}) {
  return {
    seq,
    sourceWorkspace: 'observatory',
    targetSub: 'coords',
    siteId: String(siteId || 'obs-mauna-kea'),
    contextLabel: `From Observatory (${objectName}): Ground Site Coordinates`,
    caveatNote: 'Inspecting WGS84 geodetic vs geocentric observatory coordinates and sky/horizon altitude context.',
    provenance: 'Observatory Site Reference',
  };
}

export function buildAtlasIntentFromCosmos({
  z = 1.0,
  modelId = 'planck-2018',
  seq = nextAtlasIntentSeq(),
} = {}) {
  return {
    seq,
    sourceWorkspace: 'cosmos',
    targetSub: 'compare',
    contextLabel: `From Cosmos (${modelId}, z=${Number(z).toFixed(2)}): Earth Scale Anchor`,
    caveatNote: 'Bridges cosmic Gpc distances back down to Earth’s WGS84 geodesic chord and orbital satellite shells (~10²²× scale span).',
    provenance: 'Cosmos FLRW Lab',
  };
}

export function buildAtlasIntentFromTransit({
  pingMode = 'moon',
  destLabel = 'Transit Target',
  seq = nextAtlasIntentSeq(),
} = {}) {
  const isOrbitFocus = pingMode === 'mars' || pingMode === 'moon';
  return {
    seq,
    sourceWorkspace: 'transit',
    targetSub: 'compare',
    orbitId: isOrbitFocus ? 'orb-gps' : null,
    contextLabel: `From Transit: Terrestrial vs ${destLabel}`,
    caveatNote: 'Compares ms-scale terrestrial geodesic light/fiber delays against 2.56 s Moon echoes and multi-minute interplanetary light-time.',
    provenance: 'Transit Lab',
  };
}

export function buildAtlasIntentFromTimeflow({
  bodyId = 'earth',
  bodyName = 'Earth',
  utcUnixMs = null,
  seq = nextAtlasIntentSeq(),
} = {}) {
  const isIss = String(bodyId).toLowerCase() === 'iss';
  return {
    seq,
    sourceWorkspace: 'timeflow',
    targetSub: 'explorer',
    utcUnixMs: Number.isFinite(utcUnixMs) ? utcUnixMs : null,
    showTerminator: true,
    orbitId: isIss ? 'orb-iss' : null,
    contextLabel: `From Timeflow (${bodyName}): Synced Solar Terminator`,
    caveatNote: isIss
      ? 'ISS orbital shell (~408 km, 51.6° inclination) overlaid on synchronized Earth UTC day/night terminator.'
      : 'Day/night solar terminator computed from Timeflow UTC epoch via J2000 Earth vector & IAU ERA.',
    provenance: 'TIMEFLOW Ephemeris',
  };
}
