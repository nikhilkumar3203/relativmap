/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, and sub-tab router
 * for RelativMap 6.0 Velocity Lab.
 * Mirrors core/gravity-handoff.js with strict key allow-listing, finite range
 * guards, and mechanism-contrast tags (e.g., FLRW expansion != SR Doppler).
 */

import { PhysicsValidationError } from './errors.js';

export const VELOCITY_SUBTABS = Object.freeze([
  'motion',
  'lightclock',
  'doppler',
  'spacetime',
  'collisions',
]);

export const VELOCITY_MECHANISM_TAGS = Object.freeze([
  'SR_DOPPLER',
  'COSMO_EXPANSION_CONTRAST',
  'ORBITAL_SPEED',
  'ESCAPE_SPEED',
  'GRAV_MUON',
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

const VALID_SUB_MODES = Object.freeze([
  'MEASUREMENT',
  'OPTICAL',
  'boost',
  'andromeda',
]);

const INTENT_ALLOWED_KEYS = new Set([
  'seq',
  'sourceWorkspace',
  'targetSub',
  'subMode',
  'presetId',
  'rapidity',
  'restWavelength_nm',
  'thetaEmitDeg',
  'distance_m',
  'mechanismTag',
  'contextLabel',
  'caveatNote',
  'provenance',
]);

const MAX_UI_RAPIDITY = 15;

let globalSeq = 0;

export function nextVelocityIntentSeq() {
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

export function validateVelocityIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'velocityIntent must be a plain object or null', {
      field: 'velocityIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown velocityIntent key "${key}"`, {
        field: `velocityIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'velocityIntent.seq must be an integer >= 1', {
      field: 'velocityIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid velocityIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'velocityIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!VELOCITY_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid velocityIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'velocityIntent.targetSub', value: intent.targetSub },
    );
  }
  if (intent.subMode !== undefined && intent.subMode !== null && !VALID_SUB_MODES.includes(intent.subMode)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid velocityIntent.subMode "${String(intent.subMode)}"`,
      { field: 'velocityIntent.subMode', value: intent.subMode },
    );
  }
  if (intent.rapidity !== undefined && intent.rapidity !== null) {
    if (typeof intent.rapidity !== 'number' || !Number.isFinite(intent.rapidity) || Math.abs(intent.rapidity) > MAX_UI_RAPIDITY) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `velocityIntent.rapidity must be finite with |eta| <= ${MAX_UI_RAPIDITY}`,
        { field: 'velocityIntent.rapidity', value: intent.rapidity },
      );
    }
  }
  if (intent.restWavelength_nm !== undefined && intent.restWavelength_nm !== null) {
    if (typeof intent.restWavelength_nm !== 'number' || !Number.isFinite(intent.restWavelength_nm) || intent.restWavelength_nm <= 0) {
      throw new PhysicsValidationError(
        'INVALID_VALUE',
        'velocityIntent.restWavelength_nm must be a positive finite number or null',
        { field: 'velocityIntent.restWavelength_nm', value: intent.restWavelength_nm },
      );
    }
  }
  if (intent.thetaEmitDeg !== undefined && intent.thetaEmitDeg !== null) {
    if (typeof intent.thetaEmitDeg !== 'number' || !Number.isFinite(intent.thetaEmitDeg) || intent.thetaEmitDeg < 0 || intent.thetaEmitDeg > 180) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        'velocityIntent.thetaEmitDeg must be in [0, 180] or null',
        { field: 'velocityIntent.thetaEmitDeg', value: intent.thetaEmitDeg },
      );
    }
  }
  if (intent.distance_m !== undefined && intent.distance_m !== null) {
    if (typeof intent.distance_m !== 'number' || !Number.isFinite(intent.distance_m) || intent.distance_m <= 0) {
      throw new PhysicsValidationError(
        'INVALID_VALUE',
        'velocityIntent.distance_m must be a positive finite number or null',
        { field: 'velocityIntent.distance_m', value: intent.distance_m },
      );
    }
  }
  if (intent.mechanismTag !== undefined && intent.mechanismTag !== null && !VELOCITY_MECHANISM_TAGS.includes(intent.mechanismTag)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid velocityIntent.mechanismTag "${String(intent.mechanismTag)}"`,
      { field: 'velocityIntent.mechanismTag', value: intent.mechanismTag },
    );
  }
  assertOptionalString(intent.presetId, 'velocityIntent.presetId');
  assertOptionalString(intent.contextLabel, 'velocityIntent.contextLabel');
  assertOptionalString(intent.caveatNote, 'velocityIntent.caveatNote');
  assertOptionalString(intent.provenance, 'velocityIntent.provenance');
}

export function velocityIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of INTENT_ALLOWED_KEYS) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

function clampRapidity(eta) {
  if (typeof eta !== 'number' || !Number.isFinite(eta)) return 0;
  return Math.max(-MAX_UI_RAPIDITY, Math.min(MAX_UI_RAPIDITY, eta));
}

export function normalizeVelocityHandoff(intent) {
  validateVelocityIntent(intent);
  if (!intent) return null;
  const rawEta = intent.rapidity === null || intent.rapidity === undefined ? null : clampRapidity(intent.rapidity);
  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    subMode: intent.subMode ?? null,
    presetId: intent.presetId ?? null,
    rapidity: rawEta,
    absRapidity: rawEta === null ? null : Math.abs(rawEta),
    direction: rawEta === null ? 1 : rawEta < 0 ? -1 : 1,
    restWavelength_nm: intent.restWavelength_nm ?? null,
    thetaEmitDeg: intent.thetaEmitDeg ?? null,
    distance_m: intent.distance_m ?? null,
    mechanismTag: intent.mechanismTag ?? null,
    contextLabel: intent.contextLabel ?? null,
    caveatNote: intent.caveatNote ?? null,
    provenance: intent.provenance ?? null,
  });
}

export function buildVelocityIntentFromCosmos({
  z = 0,
  naiveBeta = 0,
  modelId = 'planck-2018',
  restWavelength_nm = 656.3,
  seq = nextVelocityIntentSeq(),
} = {}) {
  const safeBeta = typeof naiveBeta === 'number' && Number.isFinite(naiveBeta)
    ? Math.max(0, Math.min(0.999999, naiveBeta))
    : 0;
  const eta = safeBeta === 0 ? 0 : clampRapidity(Math.atanh(safeBeta));
  const safeZ = typeof z === 'number' && Number.isFinite(z) && z > -1 ? z : 0;
  return {
    seq,
    sourceWorkspace: 'cosmos',
    targetSub: 'doppler',
    subMode: null,
    presetId: null,
    rapidity: eta,
    restWavelength_nm: Number.isFinite(restWavelength_nm) && restWavelength_nm > 0 ? restWavelength_nm : 656.3,
    thetaEmitDeg: 180,
    distance_m: null,
    mechanismTag: 'COSMO_EXPANSION_CONTRAST',
    contextLabel: `Cosmos FLRW Contrast (z=${safeZ.toFixed(3)}, ${modelId})`,
    caveatNote: `Equivalent flat-SR speed β_naive = ${safeBeta.toFixed(5)}c matches 1+z=${(1 + safeZ).toFixed(3)} mathematically, NOT physically: cosmic redshift is cumulative metric expansion, not Doppler motion through static space.`,
    provenance: `Cosmos (${modelId})`,
  };
}

export function buildVelocityIntentFromTimeflow({
  bodyMeta,
  speed_ms = 0,
  c_ms = 299792458,
  targetSub = 'motion',
  seq = nextVelocityIntentSeq(),
} = {}) {
  if (!bodyMeta || !bodyMeta.id) {
    throw new PhysicsValidationError('INVALID_VALUE', 'buildVelocityIntentFromTimeflow requires bodyMeta with id');
  }
  const safeC = Number.isFinite(c_ms) && c_ms > 0 ? c_ms : 299792458;
  const safeSpeed = Number.isFinite(speed_ms) && speed_ms >= 0 ? Math.min(speed_ms, safeC * 0.999999) : 0;
  const beta = safeSpeed / safeC;
  const eta = beta === 0 ? 0 : clampRapidity(Math.atanh(beta));
  const safeSub = VELOCITY_SUBTABS.includes(targetSub) ? targetSub : 'motion';
  return {
    seq,
    sourceWorkspace: 'timeflow',
    targetSub: safeSub,
    subMode: safeSub === 'motion' ? 'MEASUREMENT' : null,
    presetId: null,
    rapidity: eta,
    restWavelength_nm: null,
    thetaEmitDeg: null,
    distance_m: null,
    mechanismTag: 'ORBITAL_SPEED',
    contextLabel: `Timeflow: ${String(bodyMeta.name || bodyMeta.id)} (${(safeSpeed / 1000).toFixed(2)} km/s)`,
    caveatNote: 'Orbital speed comes from instantaneous Timeflow ephemeris/N-body frame. Real clocks in orbit also experience gravitational potential shift — compare in Gravity for combined GR+SR.',
    provenance: 'data/timeflow-catalog.json',
  };
}

export function buildVelocityIntentFromObservatory({
  galaxy = null,
  star = null,
  restWavelength_nm = null,
  c_ms = 299792458,
  seq = nextVelocityIntentSeq(),
} = {}) {
  if (galaxy && galaxy.id) {
    const z = Number.isFinite(galaxy.redshift) ? galaxy.redshift : 0;
    const isCosmo = z > 0.005;
    // Relativistic Doppler inversion: 1 + z = exp(eta) => eta = ln(1 + z)
    const safeZ = Math.max(-0.99, z);
    const eta = clampRapidity(Math.log1p(safeZ));
    const safeWave = Number.isFinite(restWavelength_nm) && restWavelength_nm > 0 ? restWavelength_nm : (z > 2 ? 121.6 : 656.3);
    const absBeta = Math.tanh(Math.abs(eta));
    return {
      seq,
      sourceWorkspace: 'observatory',
      targetSub: 'doppler',
      subMode: null,
      presetId: null,
      rapidity: eta,
      restWavelength_nm: safeWave,
      thetaEmitDeg: eta >= 0 ? 180 : 0,
      distance_m: null,
      mechanismTag: isCosmo ? 'COSMO_EXPANSION_CONTRAST' : 'SR_DOPPLER',
      contextLabel: `Observatory: ${String(galaxy.name || galaxy.id)} (z=${z.toFixed(4)})`,
      caveatNote: isCosmo
        ? `Local SR velocity β_equiv = ${absBeta.toFixed(5)}c reproduces 1+z numerically, but extragalactic redshift arises from FLRW metric expansion rather than peculiar velocity.`
        : 'Local Group peculiar motion (e.g., blueshift toward Milky Way) is dominated by gravitational infall rather than Hubble expansion.',
      provenance: 'data/observatory-catalog.json',
    };
  }
  const safeC = Number.isFinite(c_ms) && c_ms > 0 ? c_ms : 299792458;
  const rv_ms = Number.isFinite(star?.radialVelocity_kms) ? star.radialVelocity_kms * 1000 : 0;
  const clampedRv = Math.max(-0.999999 * safeC, Math.min(0.999999 * safeC, rv_ms));
  const eta = clampRapidity(Math.atanh(clampedRv / safeC));
  return {
    seq,
    sourceWorkspace: 'observatory',
    targetSub: 'doppler',
    subMode: null,
    presetId: null,
    rapidity: eta,
    restWavelength_nm: Number.isFinite(restWavelength_nm) && restWavelength_nm > 0 ? restWavelength_nm : 656.3,
    thetaEmitDeg: eta >= 0 ? 180 : 0,
    distance_m: null,
    mechanismTag: 'SR_DOPPLER',
    contextLabel: `Observatory: ${String(star?.name || star?.id || 'Spectral Target')}`,
    caveatNote: 'Line-of-sight radial velocity in flat Minkowski SR approximation; excludes gravitational redshift at stellar photosphere.',
    provenance: 'data/observatory-catalog.json',
  };
}

export function buildVelocityIntentFromAtlas({
  distance_m = null,
  label = 'Atlas Corridor',
  seq = nextVelocityIntentSeq(),
} = {}) {
  const safeD = Number.isFinite(distance_m) && distance_m > 0 ? distance_m : null;
  return {
    seq,
    sourceWorkspace: 'atlas',
    targetSub: 'motion',
    subMode: 'MEASUREMENT',
    presetId: null,
    rapidity: null,
    restWavelength_nm: null,
    thetaEmitDeg: null,
    distance_m: safeD,
    mechanismTag: null,
    contextLabel: String(label || 'Atlas Corridor'),
    caveatNote: 'Baseline length L0 imported from active Atlas route (equal-time ruler measurement frame).',
    provenance: 'Atlas Gazetteer',
  };
}

export function buildVelocityIntentFromGravity({
  rapidity = null,
  label = 'Gravity Link',
  mechanismTag = 'GRAV_MUON',
  seq = nextVelocityIntentSeq(),
} = {}) {
  const safeEta = rapidity === null || rapidity === undefined ? null : clampRapidity(rapidity);
  return {
    seq,
    sourceWorkspace: 'gravity',
    targetSub: 'motion',
    subMode: 'MEASUREMENT',
    presetId: null,
    rapidity: safeEta,
    restWavelength_nm: null,
    thetaEmitDeg: null,
    distance_m: null,
    mechanismTag: VELOCITY_MECHANISM_TAGS.includes(mechanismTag) ? mechanismTag : 'GRAV_MUON',
    contextLabel: String(label || 'Gravity Link'),
    caveatNote: 'Flat-SR kinematic view only; switch back to Gravity to include gravitational potential or altitude survival.',
    provenance: 'Gravity Lab',
  };
}

export function resolveLegacyVelocityPatch(patch, snap) {
  if (!patch || typeof patch !== 'object') return null;
  if (patch.activeWorkspace !== 'velocity') return null;
  if ('velocityIntent' in patch && patch.velocityIntent) return null;
  if ('rapidity' in patch && Number.isFinite(patch.rapidity) && patch.rapidity > 0) {
    const beta = Math.tanh(Math.min(MAX_UI_RAPIDITY, Math.abs(patch.rapidity)));
    return Object.freeze({
      sourceWorkspace: 'external',
      targetSub: 'motion',
      subMode: patch.representationMode || null,
      mechanismTag: 'COSMO_EXPANSION_CONTRAST',
      contextLabel: `Imported Speed (β = ${beta.toFixed(5)}c)`,
      caveatNote: 'If arriving from a cosmological redshift jump, remember cosmic 1+z is metric expansion rather than Doppler motion through flat space.',
      provenance: 'Bus rapidity bridge',
    });
  }
  if ('representationMode' in patch && (patch.representationMode === 'MEASUREMENT' || patch.representationMode === 'OPTICAL')) {
    return Object.freeze({
      sourceWorkspace: 'atlas',
      targetSub: 'motion',
      subMode: patch.representationMode,
      mechanismTag: null,
      contextLabel: snap?.distance_m ? `Atlas Baseline (${(snap.distance_m / 1000).toFixed(1)} km)` : 'Atlas Baseline',
      caveatNote: 'Equal-time ruler measurement baseline synced from Atlas.',
      provenance: 'Atlas route',
    });
  }
  return null;
}
