/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, and body-regime router
 * for RelativMap 6.0 Gravity Lab.
 * Preserves exact identity, GM, mass, radius, Kerr spin, and parent context from
 * Timeflow (all 40 bodies), Observatory (all 11 extremes), Cosmos, and Atlas.
 */

import { PhysicsValidationError } from './errors.js';

export const GRAVITY_SUBTABS = Object.freeze([
  'ladder',
  'spacetime',
  'hk',
  'muons',
  'lensing',
  'eclipse',
  'orbits',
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
  'presetId',
  'body',
  'altitudePair',
  'lensContext',
]);

const BODY_ALLOWED_KEYS = new Set([
  'id',
  'name',
  'category',
  'gm_m3s2',
  'mass_kg',
  'radius_m',
  'spinChi',
  'parentId',
  'parentName',
  'parentGm_m3s2',
  'parentRadius_m',
  'orbitalRadius_m',
  'provenance',
]);

const POSITIVE_OR_NULL_BODY_FIELDS = [
  'gm_m3s2',
  'mass_kg',
  'radius_m',
  'parentGm_m3s2',
  'parentRadius_m',
  'orbitalRadius_m',
];

let globalSeq = 0;

export function nextGravityIntentSeq() {
  globalSeq += 1;
  return globalSeq;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function assertOptionalPositive(val, field) {
  if (val === null || val === undefined) return;
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
    throw new PhysicsValidationError('INVALID_VALUE', `${field} must be a positive finite number or null`, {
      field,
      value: val,
    });
  }
}

export function validateGravityIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent must be a plain object or null', {
      field: 'gravityIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown gravityIntent key "${key}"`, {
        field: `gravityIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent.seq must be an integer >= 1', {
      field: 'gravityIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid gravityIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'gravityIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!GRAVITY_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid gravityIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'gravityIntent.targetSub', value: intent.targetSub },
    );
  }
  if (intent.presetId !== undefined && intent.presetId !== null && (typeof intent.presetId !== 'string' || !intent.presetId.trim())) {
    throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent.presetId must be a non-empty string or null', {
      field: 'gravityIntent.presetId',
      value: intent.presetId,
    });
  }
  if (intent.body !== undefined && intent.body !== null) {
    const b = intent.body;
    if (!isPlainObject(b)) {
      throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent.body must be an object or null', {
        field: 'gravityIntent.body',
        value: b,
      });
    }
    for (const key of Object.keys(b)) {
      if (!BODY_ALLOWED_KEYS.has(key)) {
        throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown gravityIntent.body key "${key}"`, {
          field: `gravityIntent.body.${key}`,
          value: b[key],
        });
      }
    }
    if (typeof b.id !== 'string' || !b.id.trim()) {
      throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent.body.id must be a non-empty string', {
        field: 'gravityIntent.body.id',
        value: b.id,
      });
    }
    if (typeof b.name !== 'string' || !b.name.trim()) {
      throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent.body.name must be a non-empty string', {
        field: 'gravityIntent.body.name',
        value: b.name,
      });
    }
    for (const f of POSITIVE_OR_NULL_BODY_FIELDS) {
      assertOptionalPositive(b[f], `gravityIntent.body.${f}`);
    }
    if (b.spinChi !== undefined && b.spinChi !== null) {
      if (typeof b.spinChi !== 'number' || !Number.isFinite(b.spinChi) || b.spinChi < 0 || b.spinChi > 0.998) {
        throw new PhysicsValidationError('OUT_OF_RANGE', 'gravityIntent.body.spinChi must be in [0, 0.998] or null', {
          field: 'gravityIntent.body.spinChi',
          value: b.spinChi,
        });
      }
    }
  }
  if (intent.altitudePair !== undefined && intent.altitudePair !== null) {
    const ap = intent.altitudePair;
    if (!isPlainObject(ap) || !Number.isFinite(ap.altA_m) || !Number.isFinite(ap.altB_m)) {
      throw new PhysicsValidationError(
        'INVALID_VALUE',
        'gravityIntent.altitudePair must have finite altA_m and altB_m',
        { field: 'gravityIntent.altitudePair', value: ap },
      );
    }
  }
  if (intent.lensContext !== undefined && intent.lensContext !== null) {
    const lc = intent.lensContext;
    if (!isPlainObject(lc)) {
      throw new PhysicsValidationError('INVALID_VALUE', 'gravityIntent.lensContext must be an object or null', {
        field: 'gravityIntent.lensContext',
        value: lc,
      });
    }
    if (lc.zLens !== undefined && lc.zLens !== null && (!Number.isFinite(lc.zLens) || lc.zLens < 0)) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'lensContext.zLens must be >= 0', { field: 'lensContext.zLens', value: lc.zLens });
    }
    if (lc.zSource !== undefined && lc.zSource !== null && (!Number.isFinite(lc.zSource) || lc.zSource <= 0)) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'lensContext.zSource must be > 0', { field: 'lensContext.zSource', value: lc.zSource });
    }
    assertOptionalPositive(lc.lensSolarMass, 'gravityIntent.lensContext.lensSolarMass');
  }
}

export function gravityIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.seq === b.seq &&
    a.sourceWorkspace === b.sourceWorkspace &&
    a.targetSub === b.targetSub &&
    a.presetId === b.presetId &&
    a.body?.id === b.body?.id &&
    a.body?.spinChi === b.body?.spinChi &&
    a.body?.orbitalRadius_m === b.body?.orbitalRadius_m &&
    a.altitudePair?.altA_m === b.altitudePair?.altA_m &&
    a.altitudePair?.altB_m === b.altitudePair?.altB_m &&
    a.lensContext?.zLens === b.lensContext?.zLens &&
    a.lensContext?.zSource === b.lensContext?.zSource
  );
}

export function classifyBodyRegime(body) {
  if (!body) return 'unknown';
  const cat = String(body.category || '').toLowerCase();
  if (cat === 'black-hole' || cat === 'stellar-bh' || cat === 'imbh' || cat === 'smbh' || body.id === 'custom-bh') {
    return 'black-hole';
  }
  if (cat === 'white-dwarf' || cat === 'neutron-star' || cat === 'pulsar' || cat === 'magnetar' || cat === 'compact') {
    return 'compact-star';
  }
  if (cat === 'star') return 'star';
  if (cat === 'moon') return 'moon';
  if (cat === 'spacecraft') return 'spacecraft';
  if (cat === 'comet' || cat === 'asteroid') return 'small-body';
  return 'planet';
}

function posOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function deriveGm(gm, massKg, constants) {
  const cleanGm = posOrNull(gm);
  if (cleanGm !== null) return cleanGm;
  const cleanMass = posOrNull(massKg);
  if (cleanMass !== null && constants?.G?.value) return cleanMass * constants.G.value;
  return null;
}

/**
 * Normalize an incoming validated gravityIntent into an immutable scenario object
 * ready for ui/gravity-view.js without discarding identity or physical fields.
 */
export function normalizeGravityHandoff(intent, constants) {
  validateGravityIntent(intent);
  if (!intent) return null;

  let normalizedBody = null;
  if (intent.body) {
    const b = intent.body;
    const gm_m3s2 = deriveGm(b.gm_m3s2, b.mass_kg, constants);
    const mass_kg = posOrNull(b.mass_kg) ?? (gm_m3s2 && constants?.G?.value ? gm_m3s2 / constants.G.value : null);
    const radius_m = posOrNull(b.radius_m);
    const parentGm_m3s2 = posOrNull(b.parentGm_m3s2);
    const parentRadius_m = posOrNull(b.parentRadius_m);
    const orbitalRadius_m = posOrNull(b.orbitalRadius_m);
    const rs_m = gm_m3s2 && constants?.c?.value ? (2 * gm_m3s2) / (constants.c.value * constants.c.value) : null;
    const regime = classifyBodyRegime(b);

    normalizedBody = Object.freeze({
      id: b.id,
      name: b.name,
      category: b.category || regime,
      regime,
      gm_m3s2,
      mass_kg,
      radius_m,
      spinChi: typeof b.spinChi === 'number' && Number.isFinite(b.spinChi) ? Math.max(0, Math.min(0.998, b.spinChi)) : null,
      parentId: b.parentId ?? null,
      parentName: b.parentName ?? null,
      parentGm_m3s2,
      parentRadius_m,
      orbitalRadius_m,
      rs_m,
      negligibleSelfGravity: rs_m !== null && rs_m < 1e-6,
      provenance: b.provenance || 'cross-menu-handoff',
    });
  }

  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    presetId: intent.presetId ?? null,
    body: normalizedBody,
    altitudePair: intent.altitudePair ? Object.freeze({ ...intent.altitudePair }) : null,
    lensContext: intent.lensContext ? Object.freeze({ ...intent.lensContext }) : null,
  });
}

/**
 * Build a complete Gravity intent from any of the 40 Timeflow catalog bodies.
 * Routing keeps existing test contracts:
 *  - 'sun' -> 'spacetime' (matches stage52 test assertion)
 *  - 'iss', 'hubble', 'jwst', moons -> 'ladder' (matches stage52 ISS assertion)
 *  - planets, dwarf planets, asteroids, comets, voyager-1 -> 'ladder' Active Body mode
 */
export function buildGravityIntentFromTimeflow({ bodyMeta, parentMeta = null, orbitalRadius_m = null, seq = nextGravityIntentSeq() }) {
  if (!bodyMeta || !bodyMeta.id) {
    throw new PhysicsValidationError('INVALID_VALUE', 'buildGravityIntentFromTimeflow requires bodyMeta with id');
  }
  const cat = String(bodyMeta.category || bodyMeta.kind || bodyMeta.type || 'planet').toLowerCase();
  const gm = posOrNull(bodyMeta.gm_m3s2);
  const mass = posOrNull(bodyMeta.mass_kg);
  const radius = posOrNull(bodyMeta.radius_m);
  const parentGm = posOrNull(parentMeta?.gm_m3s2);
  const parentRadius = posOrNull(parentMeta?.radius_m);
  const orbR = posOrNull(orbitalRadius_m);
  const targetSub = bodyMeta.id === 'sun' ? 'spacetime' : 'ladder';

  return {
    seq,
    sourceWorkspace: 'timeflow',
    targetSub,
    presetId: bodyMeta.id === 'sun' ? 'sun' : null,
    body: {
      id: String(bodyMeta.id),
      name: String(bodyMeta.name || bodyMeta.id),
      category: cat,
      gm_m3s2: gm,
      mass_kg: mass,
      radius_m: radius,
      spinChi: null,
      parentId: parentMeta?.id ?? bodyMeta.parentId ?? null,
      parentName: parentMeta?.name ?? null,
      parentGm_m3s2: parentGm,
      parentRadius_m: parentRadius,
      orbitalRadius_m: orbR,
      provenance: 'data/timeflow-catalog.json',
    },
    altitudePair: null,
    lensContext: null,
  };
}

/**
 * Build a Gravity intent from any Observatory extreme object, preserving Kerr spinChi,
 * physical solid radius_m (so Sirius B stays a white dwarf, never a black hole!),
 * and unclipped mass (including TON 618 at 4e10 M_sun).
 */
export function buildGravityIntentFromObservatory(extreme, constants, { seq = nextGravityIntentSeq() } = {}) {
  if (!extreme || !extreme.id) {
    throw new PhysicsValidationError('INVALID_VALUE', 'buildGravityIntentFromObservatory requires extreme with id');
  }
  const gmSun = constants.GM_sun.value;
  const mSun = constants.M_sun.value;
  const massSolar = posOrNull(extreme.mass_solar);
  const gm_m3s2 = massSolar !== null ? massSolar * gmSun : null;
  const mass_kg = massSolar !== null ? massSolar * mSun : null;
  const radius_m = posOrNull(extreme.radius_km) !== null ? extreme.radius_km * 1000 : null;
  const spinChi =
    typeof extreme.spinChi === 'number' && Number.isFinite(extreme.spinChi)
      ? Math.max(0, Math.min(0.998, extreme.spinChi))
      : null;

  let presetId = null;
  if (extreme.id === 'sgr-a-star-ext') presetId = 'sgr-a-star';
  else if (extreme.id === 'm87-star-ext') presetId = 'm87-star';

  return {
    seq,
    sourceWorkspace: 'observatory',
    targetSub: 'spacetime',
    presetId,
    body: {
      id: String(extreme.id),
      name: String(extreme.name || extreme.id),
      category: String(extreme.category || 'compact'),
      gm_m3s2,
      mass_kg,
      radius_m,
      spinChi,
      parentId: null,
      parentName: null,
      parentGm_m3s2: null,
      parentRadius_m: null,
      orbitalRadius_m: null,
      provenance: extreme.sourceRef || 'data/observatory-catalog.json',
    },
    altitudePair: null,
    lensContext: null,
  };
}

export function buildGravityIntentFromCosmos({ zLens = 0.5, zSource = 1.5, lensSolarMass = 1e12, modelId = 'planck-2018', seq = nextGravityIntentSeq() } = {}) {
  return {
    seq,
    sourceWorkspace: 'cosmos',
    targetSub: 'lensing',
    presetId: 'flrw-cosmos-lens',
    body: null,
    altitudePair: null,
    lensContext: {
      zLens: Math.max(0, Number(zLens) || 0.5),
      zSource: Math.max(0.1, Number(zSource) || 1.5),
      lensSolarMass: posOrNull(lensSolarMass) ?? 1e12,
      modelId: String(modelId || 'planck-2018'),
    },
  };
}

export function buildGravityIntentFromAtlas({ altA_m = 0, altB_m = 0, labelA = 'Origin A', labelB = 'Destination B', seq = nextGravityIntentSeq() } = {}) {
  return {
    seq,
    sourceWorkspace: 'atlas',
    targetSub: 'ladder',
    presetId: null,
    body: null,
    altitudePair: {
      altA_m: Number.isFinite(altA_m) ? altA_m : 0,
      altB_m: Number.isFinite(altB_m) ? altB_m : 0,
      labelA: String(labelA || 'Origin A'),
      labelB: String(labelB || 'Destination B'),
    },
    lensContext: null,
  };
}

/**
 * Legacy fallback when callers publish raw { bodyId, radius_m, mass_kg } without gravityIntent.
 * Checks cosmic-bodies.json first, then resolves any of the 40 Timeflow catalog bodies.
 */
export function resolveLegacyGravityPatch(patch, engine) {
  if (!patch || !('bodyId' in patch) || !patch.bodyId) return null;
  const bid = String(patch.bodyId);

  if (bid === 'earth' && Number.isFinite(patch.radius_m)) {
    return normalizeGravityHandoff(
      {
        seq: nextGravityIntentSeq(),
        sourceWorkspace: 'timeflow',
        targetSub: 'ladder',
        presetId: 'earth',
        body: {
          id: 'earth',
          name: 'Earth',
          category: 'planet',
          gm_m3s2: engine.constants.GM_earth.value,
          mass_kg: engine.constants.M_earth?.value ?? engine.constants.GM_earth.value / engine.constants.G.value,
          radius_m: engine.constants.R_earth_mean.value,
          orbitalRadius_m: Math.max(engine.constants.R_earth_mean.value + 0.001, patch.radius_m),
          parentId: 'earth',
          parentName: 'Earth',
          parentGm_m3s2: engine.constants.GM_earth.value,
          parentRadius_m: engine.constants.R_earth_mean.value,
          provenance: 'legacy-bus-earth-radius',
        },
        altitudePair: null,
        lensContext: null,
      },
      engine.constants,
    );
  }

  const cosmicMatch = engine.cosmicBodies?.bodies?.find((b) => b.id === bid);
  if (cosmicMatch) {
    return normalizeGravityHandoff(
      {
        seq: nextGravityIntentSeq(),
        sourceWorkspace: 'gravity',
        targetSub: 'spacetime',
        presetId: cosmicMatch.id,
        body: {
          id: cosmicMatch.id,
          name: cosmicMatch.name,
          category: cosmicMatch.kind || 'compact',
          gm_m3s2: cosmicMatch.gm_m3s2,
          mass_kg: cosmicMatch.gm_m3s2 / engine.constants.G.value,
          radius_m: cosmicMatch.radius_m,
          spinChi: null,
          provenance: cosmicMatch.source || 'data/cosmic-bodies.json',
        },
        altitudePair: null,
        lensContext: null,
      },
      engine.constants,
    );
  }

  if (bid === 'custom-bh') {
    const massKg = Number.isFinite(patch.mass_kg) && patch.mass_kg > 0
      ? patch.mass_kg
      : 1e8 * engine.constants.M_sun.value;
    return normalizeGravityHandoff(
      {
        seq: nextGravityIntentSeq(),
        sourceWorkspace: 'gravity',
        targetSub: 'spacetime',
        presetId: 'custom-bh',
        body: {
          id: 'custom-bh',
          name: 'Custom BH',
          category: 'black-hole',
          gm_m3s2: massKg * engine.constants.G.value,
          mass_kg: massKg,
          radius_m: null,
          spinChi: null,
          provenance: 'legacy-bus-custom-bh',
        },
        altitudePair: null,
        lensContext: null,
      },
      engine.constants,
    );
  }

  // Also resolve any Timeflow catalog body ID passed directly on the legacy bus
  const tfBody = engine.ephemeris?.getBody?.(bid);
  if (tfBody) {
    const parentMeta = tfBody.parentId ? engine.ephemeris?.getBody?.(tfBody.parentId) ?? null : null;
    const rawIntent = buildGravityIntentFromTimeflow({
      bodyMeta: tfBody,
      parentMeta,
      orbitalRadius_m: Number.isFinite(patch.radius_m) ? patch.radius_m : null,
    });
    return normalizeGravityHandoff(rawIntent, engine.constants);
  }

  return null;
}
