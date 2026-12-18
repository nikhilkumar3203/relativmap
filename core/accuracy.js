/**
 * Five-tier epistemic accuracy system and frozen ScienceResult envelope.
 * Every quantitative function in core/physics/* and core/geo/* MUST return
 * a ScienceResult created via createScienceResult().
 * Zero DOM or Node dependencies.
 */

import { assertNonEmptyString, PhysicsValidationError } from './errors.js';
import { SCIENTIFIC_LEVELS, resolveModelProvenance } from './provenance.js';

export { SCIENTIFIC_LEVELS };

export const ACCURACY_TIERS = Object.freeze({
  EXACT_MODEL: 'EXACT_MODEL',
  WEAK_FIELD_APPROX: 'WEAK_FIELD_APPROX',
  NUMERICAL_SIM: 'NUMERICAL_SIM',
  EDUCATIONAL_VISUAL: 'EDUCATIONAL_VISUAL',
  HYPOTHETICAL: 'HYPOTHETICAL',
});

export const ACCURACY_TIER_META = Object.freeze({
  EXACT_MODEL: Object.freeze({
    id: 'EXACT_MODEL',
    label: 'EXACT',
    defaultScientificLevel: 1,
    colorHex: '#2DD4BF',
    description: 'Closed-form analytical result inside stated idealized assumptions (Level 1 / 2).',
  }),
  WEAK_FIELD_APPROX: Object.freeze({
    id: 'WEAK_FIELD_APPROX',
    label: 'WEAK-FIELD',
    defaultScientificLevel: 3,
    colorHex: '#F59E0B',
    description: 'Perturbative or empirical physical model with explicit error bounds (Level 2 / 3).',
  }),
  NUMERICAL_SIM: Object.freeze({
    id: 'NUMERICAL_SIM',
    label: 'NUMERICAL',
    defaultScientificLevel: 4,
    colorHex: '#38BDF8',
    description: 'Iterative numerical integration or solver with stated step/tolerance (Level 4).',
  }),
  EDUCATIONAL_VISUAL: Object.freeze({
    id: 'EDUCATIONAL_VISUAL',
    label: 'ILLUSTRATIVE',
    defaultScientificLevel: 5,
    colorHex: '#94A3B8',
    description: 'Deliberately scaled or embedded representation to reveal subtle effects (Level 5).',
  }),
  HYPOTHETICAL: Object.freeze({
    id: 'HYPOTHETICAL',
    label: 'HYPOTHETICAL',
    defaultScientificLevel: 5,
    colorHex: '#F43F5E',
    description: 'Idealized thought experiment omitting major physical/engineering constraints (Level 5).',
  }),
});

export const REPRESENTATIONS = Object.freeze({
  MEASUREMENT: 'MEASUREMENT',
  OPTICAL: 'OPTICAL',
  GEOMETRIC: 'GEOMETRIC',
  REFERENCE: 'REFERENCE',
});

const VALID_TIER_SET = new Set(Object.values(ACCURACY_TIERS));
const VALID_REP_SET = new Set(Object.values(REPRESENTATIONS));

export function deepFreeze(target) {
  if (target === null || typeof target !== 'object') {
    return target;
  }
  if (Object.isFrozen(target)) {
    return target;
  }
  for (const key of Object.keys(target)) {
    deepFreeze(target[key]);
  }
  return Object.freeze(target);
}

function areAllNumbersFinite(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val);
  }
  if (typeof val === 'boolean' || typeof val === 'string' || val === null) {
    return true;
  }
  if (Array.isArray(val)) {
    return val.every(areAllNumbersFinite);
  }
  if (typeof val === 'object') {
    return Object.values(val).every(areAllNumbersFinite);
  }
  return false;
}

/**
 * Construct a deeply frozen ScienceResult envelope.
 * Rejects non-finite numeric values, unknown tiers, or missing metadata.
 */
export function createScienceResult({
  value,
  unit,
  tier,
  model,
  validRange,
  approximationNote,
  sourceRef,
  representation = REPRESENTATIONS.MEASUREMENT,
  exaggerationFactor = null,
  scientificLevel = null,
  formula = null,
  variables = null,
  constantsUsed = null,
  assumptions = null,
  numericalMethod = null,
  uncertainty = null,
}) {
  if (value === undefined || !areAllNumbersFinite(value)) {
    throw new PhysicsValidationError(
      'INVALID_RESULT_VALUE',
      `ScienceResult value contains undefined, NaN, or non-finite numbers (model: ${String(model)})`,
      { field: 'value', value, constraint: 'finite number/structure' },
    );
  }
  assertNonEmptyString(unit, 'unit');
  assertNonEmptyString(model, 'model');
  assertNonEmptyString(validRange, 'validRange');
  assertNonEmptyString(approximationNote, 'approximationNote');
  assertNonEmptyString(sourceRef, 'sourceRef');

  if (!VALID_TIER_SET.has(tier)) {
    throw new PhysicsValidationError(
      'INVALID_ACCURACY_TIER',
      `Unknown accuracy tier: ${String(tier)}`,
      { field: 'tier', value: tier, constraint: Array.from(VALID_TIER_SET).join('|') },
    );
  }
  if (!VALID_REP_SET.has(representation)) {
    throw new PhysicsValidationError(
      'INVALID_REPRESENTATION',
      `Unknown representation: ${String(representation)}`,
      { field: 'representation', value: representation, constraint: Array.from(VALID_REP_SET).join('|') },
    );
  }
  if (tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL) {
    if (typeof exaggerationFactor !== 'number' || !Number.isFinite(exaggerationFactor) || exaggerationFactor <= 0) {
      throw new PhysicsValidationError(
        'MISSING_EXAGGERATION_FACTOR',
        'EDUCATIONAL_VISUAL results must include a positive finite exaggerationFactor',
        { field: 'exaggerationFactor', value: exaggerationFactor, constraint: '> 0' },
      );
    }
  }

  const provenance = resolveModelProvenance({
    tier,
    model,
    validRange,
    approximationNote,
    sourceRef,
    scientificLevel,
    formula,
    variables,
    constantsUsed,
    assumptions,
    numericalMethod,
    uncertainty,
  });

  return deepFreeze({
    value,
    unit,
    tier,
    model,
    validRange,
    approximationNote,
    sourceRef,
    representation,
    ...provenance,
    ...(exaggerationFactor !== null ? { exaggerationFactor } : {}),
  });
}

export function isValidScienceResult(obj) {
  if (!obj || typeof obj !== 'object' || !Object.isFrozen(obj)) return false;
  if (obj.value === undefined || !areAllNumbersFinite(obj.value)) return false;
  if (typeof obj.unit !== 'string' || !obj.unit.trim()) return false;
  if (typeof obj.model !== 'string' || !obj.model.trim()) return false;
  if (typeof obj.validRange !== 'string' || !obj.validRange.trim()) return false;
  if (typeof obj.approximationNote !== 'string' || !obj.approximationNote.trim()) return false;
  if (typeof obj.sourceRef !== 'string' || !obj.sourceRef.trim()) return false;
  if (!VALID_TIER_SET.has(obj.tier)) return false;
  if (!VALID_REP_SET.has(obj.representation)) return false;
  if (!Number.isInteger(obj.scientificLevel) || obj.scientificLevel < 1 || obj.scientificLevel > 5) return false;
  if (typeof obj.formula !== 'string' || !obj.formula.trim()) return false;
  if (typeof obj.assumptions !== 'string' || !obj.assumptions.trim()) return false;
  if (typeof obj.uncertainty !== 'string' || !obj.uncertainty.trim()) return false;
  if (obj.tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL) {
    if (typeof obj.exaggerationFactor !== 'number' || !Number.isFinite(obj.exaggerationFactor) || obj.exaggerationFactor <= 0) {
      return false;
    }
  }
  return true;
}
