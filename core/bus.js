/**
 * Shared Experiment Bus interconnecting all 8 RelativMap workspaces
 * (Atlas, Velocity, Gravity, Transit, Cosmos, Observatory, Timeflow, Verify) without DOM coupling.
 */

import { deepFreeze } from './accuracy.js';
import { PhysicsValidationError } from './errors.js';
import { validateGravityIntent, gravityIntentsEqual } from './gravity-handoff.js';
import { validateVelocityIntent, velocityIntentsEqual } from './velocity-handoff.js';
import { validateObservatoryIntent, observatoryIntentsEqual } from './observatory-handoff.js';
import { validateCosmosIntent, cosmosIntentsEqual } from './cosmos-handoff.js';
import { validateTransitIntent, transitIntentsEqual } from './transit-handoff.js';
import { validateAtlasIntent, atlasIntentsEqual } from './atlas-handoff.js';
import { validateVerifyIntent, verifyIntentsEqual } from './verify-handoff.js';

export const WORKSPACES = Object.freeze(['atlas', 'velocity', 'gravity', 'transit', 'cosmos', 'observatory', 'timeflow', 'verify']);
export const REFERENCE_CLOCKS = Object.freeze(['geoid', 'infinity']);
export const REP_MODES = Object.freeze(['MEASUREMENT', 'OPTICAL']);

export const TF_CLOCK_MODES = Object.freeze(['live', 'playback']);
export const TF_SYNC_STATUSES = Object.freeze(['LIVE', 'PLAYBACK', 'PAUSED', 'REVERSE', 'RESYNCING', 'OUT_OF_SYNC']);

const ALLOWED_KEYS = new Set([
  'activeWorkspace',
  'originId',
  'destId',
  'destLabel',
  'distance_m',
  'altA_m',
  'altB_m',
  'rapidity',
  'mass_kg',
  'bodyId',
  'radius_m',
  'referenceClock',
  'representationMode',
  'cosmoModelId',
  'cosmoRedshift',
  'cosmoCustomParams',
  'obsStarId',
  'obsCompareStarId',
  'obsPlanetId',
  'obsGalaxyId',
  'obsExtremeId',
  'obsEventId',
  'tfBodyId',
  'tfReferenceId',
  'tfScaleMode',
  'tfFrameOrigin',
  'tfEpochJD',
  'tfSplitEpoch',
  'tfSpeed',
  'tfClockMode',
  'tfSyncStatus',
  'tfMarsPhaseDeg',
  'gravityIntent',
  'velocityIntent',
  'observatoryIntent',
  'cosmosIntent',
  'transitIntent',
  'atlasIntent',
  'verifyIntent',
]);

export function createExperimentBus(initialOverrides = {}) {
  const bootApproxJD = 2440587.5 + Date.now() / 86400000;
  let context = {
    activeWorkspace: 'atlas',
    originId: 'in-jamshedpur',
    destId: 'us-new-york',
    destLabel: null,
    distance_m: 12661540,
    altA_m: 159,
    altB_m: 10,
    rapidity: 0,
    mass_kg: 1,
    bodyId: 'earth',
    radius_m: 6371000,
    referenceClock: 'geoid',
    representationMode: 'MEASUREMENT',
    cosmoModelId: 'planck-2018',
    cosmoRedshift: 1.0,
    cosmoCustomParams: null,
    obsStarId: 'sun',
    obsCompareStarId: 'sirius-a',
    obsPlanetId: 'trappist-1-e',
    obsGalaxyId: 'm87-galaxy',
    obsExtremeId: 'sgr-a-star-ext',
    obsEventId: 'gw170817',
    tfBodyId: 'earth',
    tfReferenceId: 'sun',
    tfScaleMode: 'enhanced',
    tfFrameOrigin: 'helio',
    tfEpochJD: bootApproxJD,
    tfSplitEpoch: { jdInt: Math.floor(bootApproxJD), dayFrac: bootApproxJD - Math.floor(bootApproxJD) },
    tfSpeed: 1,
    tfClockMode: 'live',
    tfSyncStatus: 'LIVE',
    tfMarsPhaseDeg: null,
    gravityIntent: null,
    velocityIntent: null,
    observatoryIntent: null,
    cosmosIntent: null,
    transitIntent: null,
    atlasIntent: null,
    verifyIntent: null,
    ...initialOverrides,
  };

  const listeners = new Set();

  function validatePatch(patch) {
    if (!patch || typeof patch !== 'object') {
      throw new PhysicsValidationError('INVALID_PATCH', 'Experiment Bus patch must be an object');
    }
    for (const [key, value] of Object.entries(patch)) {
      if (!ALLOWED_KEYS.has(key)) {
        throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown ExperimentContext key "${key}"`, {
          field: key,
          value,
        });
      }
      if (key === 'activeWorkspace' && !WORKSPACES.includes(value)) {
        throw new PhysicsValidationError('INVALID_WORKSPACE', `Invalid workspace "${String(value)}"`, {
          field: key,
          value,
        });
      }
      if (key === 'referenceClock' && !REFERENCE_CLOCKS.includes(value)) {
        throw new PhysicsValidationError('INVALID_REFERENCE_CLOCK', `Invalid referenceClock "${String(value)}"`, {
          field: key,
          value,
        });
      }
      if (key === 'representationMode' && !REP_MODES.includes(value)) {
        throw new PhysicsValidationError('INVALID_REP_MODE', `Invalid representationMode "${String(value)}"`, {
          field: key,
          value,
        });
      }
      if (key === 'destLabel' && value !== null && typeof value !== 'string') {
        throw new PhysicsValidationError('INVALID_DEST_LABEL', 'destLabel must be a string or null', {
          field: key,
          value,
        });
      }
      if (key === 'cosmoModelId' && (typeof value !== 'string' || !value.trim())) {
        throw new PhysicsValidationError('INVALID_VALUE', 'cosmoModelId must be a non-empty string', {
          field: key,
          value,
        });
      }
      if (['obsStarId', 'obsCompareStarId', 'obsPlanetId', 'obsGalaxyId', 'obsExtremeId', 'obsEventId', 'tfBodyId', 'tfReferenceId', 'tfScaleMode', 'tfFrameOrigin'].includes(key)) {
        if (typeof value !== 'string' || !value.trim()) {
          throw new PhysicsValidationError('INVALID_VALUE', `${key} must be a non-empty string`, {
            field: key,
            value,
          });
        }
      }
      if (key === 'tfClockMode' && !TF_CLOCK_MODES.includes(value)) {
        throw new PhysicsValidationError('INVALID_VALUE', `tfClockMode must be one of ${TF_CLOCK_MODES.join(', ')}`, {
          field: key,
          value,
        });
      }
      if (key === 'tfSyncStatus' && !TF_SYNC_STATUSES.includes(value)) {
        throw new PhysicsValidationError('INVALID_VALUE', `tfSyncStatus must be one of ${TF_SYNC_STATUSES.join(', ')}`, {
          field: key,
          value,
        });
      }
      if (key === 'tfSplitEpoch' && value !== null) {
        if (
          typeof value !== 'object' ||
          Array.isArray(value) ||
          !Number.isFinite(value.jdInt) ||
          !Number.isFinite(value.dayFrac)
        ) {
          throw new PhysicsValidationError('INVALID_VALUE', 'tfSplitEpoch must be { jdInt, dayFrac } or null', {
            field: key,
            value,
          });
        }
      }
      if (['tfEpochJD', 'tfSpeed'].includes(key)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new PhysicsValidationError('NON_FINITE_NUMBER', `${key} must be a finite number`, {
            field: key,
            value,
          });
        }
      }
      if (key === 'cosmoRedshift') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= -1) {
          throw new PhysicsValidationError('OUT_OF_RANGE', 'cosmoRedshift must be a finite number > -1', {
            field: key,
            value,
          });
        }
      }
      if (key === 'cosmoCustomParams' && value !== null) {
        if (typeof value !== 'object' || Array.isArray(value)) {
          throw new PhysicsValidationError('INVALID_VALUE', 'cosmoCustomParams must be an object or null', {
            field: key,
            value,
          });
        }
      }
      if (key === 'tfMarsPhaseDeg' && value !== null) {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 180) {
          throw new PhysicsValidationError('OUT_OF_RANGE', 'tfMarsPhaseDeg must be a finite number in [0, 180] or null', {
            field: key,
            value,
          });
        }
      }
      if (key === 'gravityIntent') {
        validateGravityIntent(value);
      }
      if (key === 'velocityIntent') {
        validateVelocityIntent(value);
      }
      if (key === 'observatoryIntent') {
        validateObservatoryIntent(value);
      }
      if (key === 'cosmosIntent') {
        validateCosmosIntent(value);
      }
      if (key === 'transitIntent') {
        validateTransitIntent(value);
      }
      if (key === 'atlasIntent') {
        validateAtlasIntent(value);
      }
      if (key === 'verifyIntent') {
        validateVerifyIntent(value);
      }
      if (['distance_m', 'altA_m', 'altB_m', 'rapidity', 'mass_kg', 'radius_m'].includes(key)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new PhysicsValidationError('NON_FINITE_NUMBER', `${key} must be a finite number`, {
            field: key,
            value,
          });
        }
      }
    }
  }

  validatePatch(context);
  const initialSnapshot = deepFreeze({ ...context });

  function getSnapshot() {
    return deepFreeze({ ...context });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new PhysicsValidationError('INVALID_LISTENER', 'Bus subscriber must be a function');
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function publish(patch) {
    validatePatch(patch);
    let changed = false;
    const next = { ...context };
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'tfSplitEpoch' && next[key] && value) {
        if (next[key].jdInt === value.jdInt && next[key].dayFrac === value.dayFrac) continue;
        next[key] = { jdInt: value.jdInt, dayFrac: value.dayFrac };
        changed = true;
      } else if (key === 'gravityIntent') {
        if (gravityIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (key === 'velocityIntent') {
        if (velocityIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (key === 'observatoryIntent') {
        if (observatoryIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (key === 'cosmosIntent') {
        if (cosmosIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (key === 'transitIntent') {
        if (transitIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (key === 'atlasIntent') {
        if (atlasIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (key === 'verifyIntent') {
        if (verifyIntentsEqual(next[key], value)) continue;
        next[key] = value ? structuredClone(value) : null;
        changed = true;
      } else if (next[key] !== value) {
        next[key] = value;
        changed = true;
      }
    }
    if (!changed) {
      return getSnapshot();
    }
    context = next;
    const snapshot = getSnapshot();
    for (const listener of listeners) {
      listener(snapshot, patch);
    }
    return snapshot;
  }

  function reset() {
    return publish({ ...initialSnapshot });
  }

  return Object.freeze({
    getSnapshot,
    subscribe,
    publish,
    reset,
  });
}
