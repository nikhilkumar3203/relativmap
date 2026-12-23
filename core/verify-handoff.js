/**
 * Pure, DOM-free cross-menu handoff validator, normalizer, and sub-tab router
 * for RelativMap 6.0 Verify (Scientific Validation & Consistency Laboratory).
 */

import { PhysicsValidationError } from './errors.js';

export const VERIFY_SUBTABS = Object.freeze([
  'crossmenu',
  'eq',
  'numerical',
  'benchmarks',
  'system',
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
  'focusWorkspace',
  'lawId',
  'lhsExpr',
  'rhsExpr',
  'fnId',
  'contextLabel',
  'caveatNote',
  'provenance',
]);

let globalSeq = 0;

export function nextVerifyIntentSeq() {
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

export function validateVerifyIntent(intent) {
  if (intent === null || intent === undefined) return;
  if (!isPlainObject(intent)) {
    throw new PhysicsValidationError('INVALID_VALUE', 'verifyIntent must be a plain object or null', {
      field: 'verifyIntent',
      value: intent,
    });
  }
  for (const key of Object.keys(intent)) {
    if (!INTENT_ALLOWED_KEYS.has(key)) {
      throw new PhysicsValidationError('UNKNOWN_CONTEXT_KEY', `Unknown verifyIntent key "${key}"`, {
        field: `verifyIntent.${key}`,
        value: intent[key],
      });
    }
  }
  if (!Number.isInteger(intent.seq) || intent.seq < 1) {
    throw new PhysicsValidationError('INVALID_VALUE', 'verifyIntent.seq must be an integer >= 1', {
      field: 'verifyIntent.seq',
      value: intent.seq,
    });
  }
  if (!VALID_WORKSPACES.includes(intent.sourceWorkspace)) {
    throw new PhysicsValidationError(
      'INVALID_WORKSPACE',
      `Invalid verifyIntent.sourceWorkspace "${String(intent.sourceWorkspace)}"`,
      { field: 'verifyIntent.sourceWorkspace', value: intent.sourceWorkspace },
    );
  }
  if (!VERIFY_SUBTABS.includes(intent.targetSub)) {
    throw new PhysicsValidationError(
      'INVALID_VALUE',
      `Invalid verifyIntent.targetSub "${String(intent.targetSub)}"`,
      { field: 'verifyIntent.targetSub', value: intent.targetSub },
    );
  }
  assertOptionalString(intent.focusWorkspace, 'verifyIntent.focusWorkspace');
  assertOptionalString(intent.lawId, 'verifyIntent.lawId');
  assertOptionalString(intent.lhsExpr, 'verifyIntent.lhsExpr');
  assertOptionalString(intent.rhsExpr, 'verifyIntent.rhsExpr');
  assertOptionalString(intent.fnId, 'verifyIntent.fnId');
  assertOptionalString(intent.contextLabel, 'verifyIntent.contextLabel');
  assertOptionalString(intent.caveatNote, 'verifyIntent.caveatNote');
  assertOptionalString(intent.provenance, 'verifyIntent.provenance');
}

export function verifyIntentsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of INTENT_ALLOWED_KEYS) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

export function normalizeVerifyHandoff(intent) {
  validateVerifyIntent(intent);
  if (!intent) return null;
  return Object.freeze({
    seq: intent.seq,
    sourceWorkspace: intent.sourceWorkspace,
    targetSub: intent.targetSub,
    focusWorkspace: intent.focusWorkspace ?? null,
    lawId: intent.lawId ?? null,
    lhsExpr: intent.lhsExpr ?? null,
    rhsExpr: intent.rhsExpr ?? null,
    fnId: intent.fnId ?? null,
    contextLabel: intent.contextLabel ?? null,
    caveatNote: intent.caveatNote ?? null,
    provenance: intent.provenance ?? null,
  });
}

export function buildVerifyIntentFromWorkspace({
  sourceWorkspace = 'atlas',
  targetSub = 'crossmenu',
  lawId = null,
  lhsExpr = null,
  rhsExpr = null,
  fnId = null,
  contextLabel = null,
  caveatNote = null,
  provenance = null,
  seq = nextVerifyIntentSeq(),
} = {}) {
  const src = VALID_WORKSPACES.includes(sourceWorkspace) ? sourceWorkspace : 'atlas';
  const sub = VERIFY_SUBTABS.includes(targetSub) ? targetSub : 'crossmenu';
  return {
    seq,
    sourceWorkspace: src,
    targetSub: sub,
    focusWorkspace: src,
    lawId,
    lhsExpr,
    rhsExpr,
    fnId,
    contextLabel: contextLabel || `Live Scientific Audit (${src.toUpperCase()})`,
    caveatNote:
      caveatNote ||
      'Verify checks mathematical identities, dimensional consistency, and model assumptions — software checks do not replace experimental measurement.',
    provenance: provenance || `Verify Audit <- ${src}`,
  };
}
