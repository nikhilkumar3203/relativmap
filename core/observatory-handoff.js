/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, internal cross-link map,
 * and sub-tab router for RelativMap 6.0 Observatory.
 * Mirrors core/gravity-handoff.js and core/velocity-handoff.js with strict key
 * allow-listing, finite range guards, and honest mechanism/model caveats.
 */

import { PhysicsValidationError } from './errors.js';

export const OBSERVATORY_SUBTABS = Object.freeze([
  'stars',
  'evolution',
  'exoplanets',
  'galaxies',
  'extremes',
  'multimessenger',
  'datapacks',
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
  'objectId',
  'compareId',
  'evoMassSolar',
  'contextLabel',
  'caveatNote',
  'provenance',
]);

export const OBSERVATORY_CROSS_LINKS = Object.freeze({
  starToExtreme: Object.freeze({
    'sirius-b': 'sirius-b-wd',
  }),
  extremeToStar: Object.freeze({
    'sirius-b-wd': 'sirius-b',
  }),
  extremeToEvent: Object.freeze({
    'gw150914-remnant': 'gw150914',
    'crab-pulsar': 'crab-nebula-pulsar',
  }),
  eventToExtreme: Object.freeze({
    gw150914: 'gw150914-remnant',
    'crab-nebula-pulsar': 'crab-pulsar',
  }),
});

let globalSeq = 0;

export function nextObservatoryIntentSeq() {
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

export function validateObservatoryIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'observatoryIntent must be a plain object or null', {
      field: 'observatoryIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown observatoryIntent key "${key}"`, {
        field: `observatoryIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'observatoryIntent.seq must be an integer >= 1', {
      field: 'observatoryIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid observatoryIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'observatoryIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!OBSERVATORY_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid observatoryIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'observatoryIntent.targetSub', value: intent.targetSub },
    );
  }
  if (intent.evoMassSolar !== undefined && intent.evoMassSolar !== null) {
    if (
      typeof intent.evoMassSolar !== 'number' ||
      !Number.isFinite(intent.evoMassSolar) ||
      intent.evoMassSolar < 0.03 ||
      intent.evoMassSolar > 100
    ) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        'observatoryIntent.evoMassSolar must be a finite number in [0.03, 100] or null',
        { field: 'observatoryIntent.evoMassSolar', value: intent.evoMassSolar },
      );
    }
  }
  assertOptionalString(intent.objectId, 'observatoryIntent.objectId');
  assertOptionalString(intent.compareId, 'observatoryIntent.compareId');
  assertOptionalString(intent.contextLabel, 'observatoryIntent.contextLabel');
  assertOptionalString(intent.caveatNote, 'observatoryIntent.caveatNote');
  assertOptionalString(intent.provenance, 'observatoryIntent.provenance');
}

export function observatoryIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of INTENT_ALLOWED_KEYS) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

export function normalizeObservatoryHandoff(intent) {
  validateObservatoryIntent(intent);
  if (!intent) return null;
  const rawMass = intent.evoMassSolar ?? null;
  const clampedMass = rawMass === null ? null : Math.max(0.03, Math.min(100, rawMass));
  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    objectId: intent.objectId ?? null,
    compareId: intent.compareId ?? null,
    evoMassSolar: clampedMass,
    contextLabel: intent.contextLabel ?? null,
    caveatNote: intent.caveatNote ?? null,
    provenance: intent.provenance ?? null,
  });
}

export function getInternalCrossLinks({ kind, id, exoplanets = [] } = {}) {
  const links = [];
  if (!id) return links;
  if (kind === 'star') {
    const extId = OBSERVATORY_CROSS_LINKS.starToExtreme[id];
    if (extId) {
      links.push({
        id: `xlink-star-ext-${id}`,
        targetSub: 'extremes',
        objectId: extId,
        label: 'Inspect Compact Remnant in Extremes →',
      });
    }
    const hosted = Array.isArray(exoplanets) ? exoplanets.find((p) => p.hostStarId === id) : null;
    if (hosted) {
      links.push({
        id: `xlink-star-exo-${id}`,
        targetSub: 'exoplanets',
        objectId: hosted.id,
        label: `Inspect Hosted Exoplanets (${hosted.hostName}) →`,
      });
    }
  } else if (kind === 'exoplanet') {
    const planet = Array.isArray(exoplanets) ? exoplanets.find((p) => p.id === id) : null;
    if (planet?.hostStarId) {
      links.push({
        id: `xlink-exo-star-${id}`,
        targetSub: 'stars',
        objectId: planet.hostStarId,
        label: `Inspect Host Star (${planet.hostName}) on HR →`,
      });
    }
  } else if (kind === 'extreme') {
    const starId = OBSERVATORY_CROSS_LINKS.extremeToStar[id];
    if (starId) {
      links.push({
        id: `xlink-ext-star-${id}`,
        targetSub: 'stars',
        objectId: starId,
        label: 'Inspect Sirius B on HR Diagram →',
      });
    }
    const evId = OBSERVATORY_CROSS_LINKS.extremeToEvent[id];
    if (evId) {
      links.push({
        id: `xlink-ext-mm-${id}`,
        targetSub: 'multimessenger',
        objectId: evId,
        label: `Inspect Event (${evId === 'gw150914' ? 'GW150914' : 'Crab'}) in Multi-Messenger →`,
      });
    }
  } else if (kind === 'event') {
    const extId = OBSERVATORY_CROSS_LINKS.eventToExtreme[id];
    if (extId) {
      links.push({
        id: `xlink-mm-ext-${id}`,
        targetSub: 'extremes',
        objectId: extId,
        label: `Inspect Remnant (${extId === 'gw150914-remnant' ? 'GW150914 BH' : 'Crab Pulsar'}) in Extremes →`,
      });
    }
  }
  return links;
}

export function buildObservatoryIntentFromTimeflow({
  bodyMeta = null,
  seq = nextObservatoryIntentSeq(),
} = {}) {
  const bId = bodyMeta?.id || 'sun';
  const bName = String(bodyMeta?.name || bId);
  const isSun = bId === 'sun';
  return {
    seq,
    sourceWorkspace: 'timeflow',
    targetSub: 'stars',
    objectId: 'sun',
    compareId: isSun ? 'sirius-a' : 'proxima-centauri',
    evoMassSolar: null,
    contextLabel: isSun
      ? 'From Timeflow: Sun (Sol) — Solar Reference'
      : `From Timeflow: ${bName} → Host Star Sun`,
    caveatNote: isSun
      ? 'Opened Sun in Observatory Stars & HR to compare physical properties against 25 other catalog stars.'
      : `Observatory catalogs stars, exoplanets, galaxies, and compact objects rather than individual Solar System bodies. Showing host star Sun alongside nearby stars for context with ${bName}.`,
    provenance: 'Timeflow Solar System Explorer',
  };
}

export function buildObservatoryIntentFromGravity({
  bodyId = 'sgr-a-star',
  bodyName = null,
  mass_solar = null,
  seq = nextObservatoryIntentSeq(),
} = {}) {
  let extremeId = 'sgr-a-star-ext';
  if (bodyId === 'm87-star') extremeId = 'm87-star-ext';
  else if (bodyId === 'white-dwarf-ref') extremeId = 'sirius-b-wd';
  else if (bodyId === 'neutron-star-ref') extremeId = 'crab-pulsar';
  else if (bodyId === 'custom-bh') {
    const m = Number.isFinite(mass_solar) && mass_solar > 0 ? mass_solar : 1e8;
    if (m >= 1e9) extremeId = 'ton-618';
    else if (m >= 1e5) extremeId = 'sgr-a-star-ext';
    else if (m >= 100) extremeId = 'hlx-1';
    else extremeId = 'cygnus-x1';
  }
  const label = bodyName || bodyId;
  return {
    seq,
    sourceWorkspace: 'gravity',
    targetSub: 'extremes',
    objectId: extremeId,
    compareId: null,
    evoMassSolar: null,
    contextLabel: `From Gravity: ${label}`,
    caveatNote:
      bodyId === 'custom-bh'
        ? `Mapped custom black-hole mass (~${Number.isFinite(mass_solar) ? mass_solar.toExponential(1) : '?'} M☉) to the nearest catalog extreme object; adjust Kerr spin χ directly here or inspect observational citations.`
        : 'Observatory displays catalog mass, uncertainties, spin measurements, and primary citations alongside gr.js horizon/redshift scales.',
    provenance: 'Gravity & Spacetime Lab',
  };
}

export function buildObservatoryIntentFromCosmos({
  z = 1.0,
  modelId = 'planck-2018',
  galaxies = [],
  seq = nextObservatoryIntentSeq(),
} = {}) {
  const safeZ = Number.isFinite(z) ? z : 1.0;
  let chosen = null;
  if (Array.isArray(galaxies) && galaxies.length > 0) {
    if (safeZ <= 0.005) {
      chosen = galaxies.find((g) => g.id === 'andromeda-m31') ?? galaxies[0];
    } else {
      const cosmoGals = galaxies.filter((g) => Number.isFinite(g.redshift) && g.redshift > 0.005);
      if (cosmoGals.length > 0) {
        chosen = cosmoGals.reduce((best, g) =>
          Math.abs(g.redshift - safeZ) < Math.abs(best.redshift - safeZ) ? g : best,
        );
      } else {
        chosen = galaxies[0];
      }
    }
  }
  const targetId = chosen?.id ?? 'm87-galaxy';
  const targetZ = Number.isFinite(chosen?.redshift) ? chosen.redshift : safeZ;
  return {
    seq,
    sourceWorkspace: 'cosmos',
    targetSub: 'galaxies',
    objectId: targetId,
    compareId: null,
    evoMassSolar: null,
    contextLabel: `From Cosmos (z=${safeZ.toFixed(3)}, ${modelId}) → ${chosen?.name || targetId}`,
    caveatNote: `Nearest catalog galaxy redshift is z=${targetZ} (Δz=${(targetZ - safeZ).toFixed(3)}). Distance calculations automatically reuse your active Cosmos FLRW model (${modelId}).`,
    provenance: `Cosmos (${modelId})`,
  };
}

export function buildObservatoryIntentFromAtlas({
  siteName = 'Site',
  latDeg = 0,
  lonDeg = 0,
  elevation_m = 0,
  seq = nextObservatoryIntentSeq(),
} = {}) {
  return {
    seq,
    sourceWorkspace: 'atlas',
    targetSub: 'stars',
    objectId: 'sun',
    compareId: 'sirius-a',
    evoMassSolar: null,
    contextLabel: `From Atlas (${siteName}: ${Number(latDeg).toFixed(2)}°, ${Number(lonDeg).toFixed(2)}°, ${Number(elevation_m).toFixed(0)} m)`,
    caveatNote: 'Atlas supplies observer WGS84 location & elevation context; Observatory displays catalog stellar/extragalactic parameters independent of local horizon weather.',
    provenance: 'Atlas Gazetteer Site',
  };
}
