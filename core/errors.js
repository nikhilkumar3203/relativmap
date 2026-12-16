/**
 * Typed validation errors and guard helpers for RelativMap's pure physics core.
 * Zero DOM or Node dependencies.
 */

export class PhysicsValidationError extends Error {
  /**
   * @param {string} code - Machine-readable error code (e.g. 'SUPERLUMINAL_BETA')
   * @param {string} message - Human-readable diagnostic
   * @param {object} [details] - { field, value, constraint }
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'PhysicsValidationError';
    this.code = code;
    this.field = details.field ?? null;
    this.value = details.value ?? null;
    this.constraint = details.constraint ?? null;
  }
}

export function assertFinite(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new PhysicsValidationError(
      'NON_FINITE_NUMBER',
      `${field} must be a finite number (received ${String(value)})`,
      { field, value, constraint: 'finite number' },
    );
  }
  return value;
}

export function assertPositive(value, field) {
  assertFinite(value, field);
  if (value <= 0) {
    throw new PhysicsValidationError(
      'NON_POSITIVE_VALUE',
      `${field} must be > 0 (received ${value})`,
      { field, value, constraint: '> 0' },
    );
  }
  return value;
}

export function assertNonNegative(value, field) {
  assertFinite(value, field);
  if (value < 0) {
    throw new PhysicsValidationError(
      'NEGATIVE_VALUE',
      `${field} must be >= 0 (received ${value})`,
      { field, value, constraint: '>= 0' },
    );
  }
  return value;
}

export function assertRange(value, min, max, field, code = 'OUT_OF_RANGE') {
  assertFinite(value, field);
  if (value < min || value > max) {
    throw new PhysicsValidationError(
      code,
      `${field} must be in [${min}, ${max}] (received ${value})`,
      { field, value, constraint: `[${min}, ${max}]` },
    );
  }
  return value;
}

export function assertNonEmptyString(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new PhysicsValidationError(
      'INVALID_STRING',
      `${field} must be a non-empty string`,
      { field, value, constraint: 'non-empty string' },
    );
  }
  return value;
}
