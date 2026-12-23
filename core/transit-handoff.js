/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, and sub-tab router
 * for RelativMap 6.0 Transit.
 * Mirrors gravity-handoff.js, velocity-handoff.js, observatory-handoff.js, and cosmos-handoff.js.
 */

import { PhysicsValidationError } from './errors.js';

export const TRANSIT_SUBTABS = Object.freeze([
  'voyages',
  'twin',
  'ping',
  'saved',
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

const VALID_PING_MODES = Object.freeze(['mars', 'moon', 'ladder']);

const INTENT_ALLOWED_KEYS = new Set([
  'seq',
  'sourceWorkspace',
  'targetSub',
  'destLabel',
  'distance_m',
  'rapidity',
  'marsPhaseDeg',
  'pingMode',
  'contextLabel',
  'caveatNote',
  'provenance',
]);

let globalSeq = 0;

export function nextTransitIntentSeq() {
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

export function validateTransitIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'transitIntent must be a plain object or null', {
      field: 'transitIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown transitIntent key "${key}"`, {
        field: `transitIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'transitIntent.seq must be an integer >= 1', {
      field: 'transitIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid transitIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'transitIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!TRANSIT_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid transitIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'transitIntent.targetSub', value: intent.targetSub },
    );
  }
  if (intent.distance_m !== undefined && intent.distance_m !== null) {
    if (typeof intent.distance_m !== 'number' || !Number.isFinite(intent.distance_m) || intent.distance_m <= 0) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'transitIntent.distance_m must be finite > 0 or null', {
        field: 'transitIntent.distance_m',
        value: intent.distance_m,
      });
    }
  }
  if (intent.rapidity !== undefined && intent.rapidity !== null) {
    if (typeof intent.rapidity !== 'number' || !Number.isFinite(intent.rapidity) || intent.rapidity <= 0) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'transitIntent.rapidity must be finite > 0 or null', {
        field: 'transitIntent.rapidity',
        value: intent.rapidity,
      });
    }
  }
  if (intent.marsPhaseDeg !== undefined && intent.marsPhaseDeg !== null) {
    if (typeof intent.marsPhaseDeg !== 'number' || !Number.isFinite(intent.marsPhaseDeg) || intent.marsPhaseDeg < 0 || intent.marsPhaseDeg > 180) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'transitIntent.marsPhaseDeg must be in [0, 180] or null', {
        field: 'transitIntent.marsPhaseDeg',
        value: intent.marsPhaseDeg,
      });
    }
  }
  if (intent.pingMode !== undefined && intent.pingMode !== null && !VALID_PING_MODES.includes(intent.pingMode)) {
    throw new PhysicsValidationError('INVALID_VALUE', `Invalid transitIntent.pingMode "${String(intent.pingMode)}"`, {
      field: 'transitIntent.pingMode',
      value: intent.pingMode,
    });
  }
  assertOptionalString(intent.destLabel, 'transitIntent.destLabel');
  assertOptionalString(intent.contextLabel, 'transitIntent.contextLabel');
  assertOptionalString(intent.caveatNote, 'transitIntent.caveatNote');
  assertOptionalString(intent.provenance, 'transitIntent.provenance');
}

export function transitIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of INTENT_ALLOWED_KEYS) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

export function normalizeTransitHandoff(intent) {
  validateTransitIntent(intent);
  if (!intent) return null;
  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    destLabel: intent.destLabel ?? null,
    distance_m: intent.distance_m ?? null,
    rapidity: intent.rapidity ?? null,
    marsPhaseDeg: intent.marsPhaseDeg ?? null,
    pingMode: intent.pingMode ?? null,
    contextLabel: intent.contextLabel ?? null,
    caveatNote: intent.caveatNote ?? null,
    provenance: intent.provenance ?? null,
  });
}

export function buildTransitIntentFromVelocity({
  eta = 1.0,
  beta = null,
  seq = nextTransitIntentSeq(),
} = {}) {
  const safeEta = Number.isFinite(eta) && eta > 0 ? eta : 0.5;
  const betaVal = Number.isFinite(beta) ? beta : Math.tanh(Math.min(15, safeEta));
  return {
    seq,
    sourceWorkspace: 'velocity',
    targetSub: 'twin',
    rapidity: safeEta,
    contextLabel: `From Velocity: Cruise β = ${betaVal.toFixed(3)}c (η = ${safeEta.toFixed(2)})`,
    caveatNote: 'Loaded into Twin Lab for round-trip comparison. Constant-speed SR cruise neglects launch/braking acceleration unless Rindler turnaround is enabled.',
    provenance: 'Velocity SR Lab',
  };
}

export function buildTransitIntentFromObservatory({
  destLabel = 'Observatory Target',
  distance_m = null,
  kind = 'star',
  provenance = 'data/observatory-catalog.json',
  seq = nextTransitIntentSeq(),
} = {}) {
  return {
    seq,
    sourceWorkspace: 'observatory',
    targetSub: 'voyages',
    destLabel,
    distance_m: Number.isFinite(distance_m) && distance_m > 0 ? distance_m : null,
    contextLabel: `From Observatory (${kind}): ${destLabel}`,
    caveatNote: 'Interstellar voyage assumes flat local Minkowski spacetime; omits host gravity wells, propellant tank mass, dust drag, and cosmic expansion.',
    provenance,
  };
}

export function buildTransitIntentFromTimeflow({
  destLabel = 'Solar System Transfer',
  distance_m = null,
  marsPhaseDeg = null,
  seq = nextTransitIntentSeq(),
} = {}) {
  const isMars = Number.isFinite(marsPhaseDeg);
  return {
    seq,
    sourceWorkspace: 'timeflow',
    targetSub: isMars ? 'ping' : 'voyages',
    destLabel: isMars ? null : destLabel,
    distance_m: isMars ? null : (Number.isFinite(distance_m) && distance_m > 0 ? distance_m : null),
    marsPhaseDeg: isMars ? Math.max(0, Math.min(180, marsPhaseDeg)) : null,
    pingMode: isMars ? 'mars' : null,
    contextLabel: isMars
      ? `From Timeflow: Elliptical Mars Phase ${marsPhaseDeg.toFixed(1)}°`
      : `From Timeflow: ${destLabel}`,
    caveatNote: isMars
      ? 'Shapiro lab maps your live 3D elliptical phase angle onto a simplified coplanar circular Earth–Sun–Mars plane.'
      : 'Bridged instantaneous 3D separation into flat SR voyage kinematics (omits orbital curvature & Δv gravity assists).',
    provenance: 'TIMEFLOW Ephemeris',
  };
}

export function buildTransitIntentFromCosmos({
  z = 1.0,
  dEventHorizon_Gly = null,
  modelId = 'planck-2018',
  seq = nextTransitIntentSeq(),
} = {}) {
  const ehNote = Number.isFinite(dEventHorizon_Gly)
    ? ` (Event Horizon ≈ ${dEventHorizon_Gly.toFixed(2)} Gly today)`
    : '';
  return {
    seq,
    sourceWorkspace: 'cosmos',
    targetSub: 'voyages',
    destLabel: null,
    distance_m: null,
    contextLabel: `From Cosmos (${modelId}, z=${Number(z).toFixed(2)}): 1g vs. Event Horizon`,
    caveatNote: `Flat SR 1g voyages ignore metric expansion${ehNote}; beyond Mly scales, Hubble recession dominates travel time.`,
    provenance: 'Cosmos FLRW Lab',
  };
}

export function buildTransitIntentFromAtlas({
  originName = 'Origin A',
  destName = 'Dest B',
  distance_m = null,
  pingMode = 'moon',
  seq = nextTransitIntentSeq(),
} = {}) {
  const kmStr = Number.isFinite(distance_m) && distance_m > 0 ? `${(distance_m / 1000).toFixed(1)} km` : 'Earth baseline';
  return {
    seq,
    sourceWorkspace: 'atlas',
    targetSub: pingMode === 'voyages' ? 'voyages' : 'ping',
    destLabel: `${originName} → ${destName} (${kmStr})`,
    distance_m: null,
    marsPhaseDeg: null,
    pingMode: pingMode === 'voyages' ? null : 'moon',
    contextLabel: `From Atlas (${kmStr}): Terrestrial vs Moon/Deep-Space Light Lag`,
    caveatNote: 'Contrasts ms-scale WGS84 surface signal lag against 2.56 s Moon echoes and multi-minute DSN links.',
    provenance: 'Atlas WGS84 Corridor',
  };
}
