/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, and sub-tab router
 * for RelativMap 6.0 Cosmos.
 * Mirrors gravity-handoff.js, velocity-handoff.js, and observatory-handoff.js.
 */

import { PhysicsValidationError } from './errors.js';

export const COSMOS_SUBTABS = Object.freeze([
  'expansion',
  'distances',
  'horizons',
  'timeline',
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
  'redshift',
  'modelId',
  'contextLabel',
  'caveatNote',
  'provenance',
]);

let globalSeq = 0;

export function nextCosmosIntentSeq() {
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

export function validateCosmosIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'cosmosIntent must be a plain object or null', {
      field: 'cosmosIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown cosmosIntent key "${key}"`, {
        field: `cosmosIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'cosmosIntent.seq must be an integer >= 1', {
      field: 'cosmosIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid cosmosIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'cosmosIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!COSMOS_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid cosmosIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'cosmosIntent.targetSub', value: intent.targetSub },
    );
  }
  if (intent.redshift !== undefined && intent.redshift !== null) {
    if (typeof intent.redshift !== 'number' || !Number.isFinite(intent.redshift) || intent.redshift <= -1) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        'cosmosIntent.redshift must be a finite number > -1 or null',
        { field: 'cosmosIntent.redshift', value: intent.redshift },
      );
    }
  }
  assertOptionalString(intent.modelId, 'cosmosIntent.modelId');
  assertOptionalString(intent.contextLabel, 'cosmosIntent.contextLabel');
  assertOptionalString(intent.caveatNote, 'cosmosIntent.caveatNote');
  assertOptionalString(intent.provenance, 'cosmosIntent.provenance');
}

export function cosmosIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of INTENT_ALLOWED_KEYS) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

export function normalizeCosmosHandoff(intent) {
  validateCosmosIntent(intent);
  if (!intent) return null;
  const z = intent.redshift === undefined || intent.redshift === null ? null : Math.max(-0.99, intent.redshift);
  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    redshift: z,
    modelId: intent.modelId ?? null,
    contextLabel: intent.contextLabel ?? null,
    caveatNote: intent.caveatNote ?? null,
    provenance: intent.provenance ?? null,
  });
}

export function buildCosmosIntentFromObservatory({
  galaxy = null,
  modelId = 'planck-2018',
  seq = nextCosmosIntentSeq(),
} = {}) {
  const z = Number.isFinite(galaxy?.redshift) && galaxy.redshift > 0 ? galaxy.redshift : 1.0;
  const name = galaxy?.name || `Galaxy (z=${z})`;
  return {
    seq,
    sourceWorkspace: 'observatory',
    targetSub: 'distances',
    redshift: z,
    modelId: modelId || null,
    contextLabel: `From Observatory: ${name} (z=${z})`,
    caveatNote: `Inspecting FLRW D_C, D_A, D_L, and lookback time for ${name}. Extragalactic redshift arises from cumulative spacetime expansion rather than peculiar Doppler velocity.`,
    provenance: 'data/observatory-catalog.json',
  };
}

export function buildCosmosIntentFromGravity({
  zSource = 1.5,
  zLens = 0.5,
  modelId = 'planck-2018',
  seq = nextCosmosIntentSeq(),
} = {}) {
  const z = Number.isFinite(zSource) && zSource > 0 ? zSource : 1.5;
  return {
    seq,
    sourceWorkspace: 'gravity',
    targetSub: 'distances',
    redshift: z,
    modelId: modelId || null,
    contextLabel: `From Gravity Lensing: Source z_S=${z.toFixed(2)} (lens z_L=${Number(zLens).toFixed(2)})`,
    caveatNote: 'FLRW angular-diameter distances D_L, D_S, and D_LS replace naive flat Euclidean D_S − D_L inside gravitational lensing (Hogg 1999 Eq. 20).',
    provenance: 'Gravity Lensing Lab',
  };
}

export function buildCosmosIntentFromTransit({
  destLabel = 'Andromeda',
  seq = nextCosmosIntentSeq(),
} = {}) {
  return {
    seq,
    sourceWorkspace: 'transit',
    targetSub: 'horizons',
    redshift: 0,
    modelId: null,
    contextLabel: `From Transit: ${destLabel} vs. Cosmic Event Horizon`,
    caveatNote: '1g brachistochrone voyages assume flat local Minkowski space; beyond cosmic scales, metric expansion creates a finite Event Horizon (~16.69 Gly today in Planck ΛCDM).',
    provenance: 'Transit Voyage Board',
  };
}

export function buildCosmosIntentFromAtlas({
  siteName = 'Earth Origin',
  distance_m = 12661540,
  seq = nextCosmosIntentSeq(),
} = {}) {
  const km = Number.isFinite(distance_m) ? distance_m / 1000 : 12661;
  return {
    seq,
    sourceWorkspace: 'atlas',
    targetSub: 'compare',
    redshift: 1.0,
    modelId: null,
    contextLabel: `From Atlas (${siteName}, ${km.toFixed(0)} km) vs. Cosmic Scale`,
    caveatNote: 'Comparing Earth WGS84 surface geodesics (~10^7 m) against Gpc-scale FLRW cosmological horizons (~10^26 m, ~19 orders of magnitude wider).',
    provenance: 'Atlas Spatial Scale Anchor',
  };
}
