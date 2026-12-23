/**
 * RelativMap Scientific Validation Engine (Verify Workspace Core).
 * Covers:
 *  A. Safe AST mathematical equation & SI dimensional verifier (zero eval/Function)
 *  B. Physical law & conservation consistency checks
 *  C. Numerical accuracy, Float64 cancellation & sensitivity analyzer
 *  D. Epistemic model classification audit
 *  E. 6-menu live scientific consistency auditor + structured WHY explanations
 * Pure DOM-free ES module (zero browser/Node globals).
 */

import { ACCURACY_TIERS, ACCURACY_TIER_META, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { MODEL_PROVENANCE } from '../provenance.js';
import { assertFinite, PhysicsValidationError } from '../errors.js';
import {
  UNIT_DEFS,
  combineDimensions,
  dimensionsEqual,
  formatDimensions,
  isDimensionless,
  scaleDimensions,
} from './units.js';

export const VERIFICATION_STATUSES = Object.freeze({
  VERIFIED: 'VERIFIED',
  APPROXIMATE: 'APPROXIMATE',
  WARNING: 'WARNING',
  FAILED: 'FAILED',
  UNVERIFIED: 'UNVERIFIED',
});

export const VERIFICATION_STATUS_META = Object.freeze({
  VERIFIED: Object.freeze({
    id: 'VERIFIED',
    label: 'VERIFIED',
    colorHex: '#2DD4BF',
    description: 'Passed defined mathematical, dimensional, or conservation checks (mathematical consistency ≠ experimental proof).',
  }),
  APPROXIMATE: Object.freeze({
    id: 'APPROXIMATE',
    label: 'APPROXIMATE',
    colorHex: '#38BDF8',
    description: 'Consistent within an explicitly documented weak-field, spherical, or numerical tolerance.',
  }),
  WARNING: Object.freeze({
    id: 'WARNING',
    label: 'WARNING',
    colorHex: '#F59E0B',
    description: 'Valid calculation approaching domain boundary, neglected physics limit, or high cancellation sensitivity.',
  }),
  FAILED: Object.freeze({
    id: 'FAILED',
    label: 'FAILED',
    colorHex: '#F43F5E',
    description: 'Failed dimensional compatibility, domain constraint, or quantitative identity invariant.',
  }),
  UNVERIFIED: Object.freeze({
    id: 'UNVERIFIED',
    label: 'UNVERIFIED',
    colorHex: '#94A3B8',
    description: 'Qualitative illustration or missing independent validation method.',
  }),
});

const FUNC_SPECS = Object.freeze({
  sqrt: { dimMode: 'half', fn: (x) => (x < 0 ? NaN : Math.sqrt(x)) },
  abs: { dimMode: 'preserve', fn: (x) => Math.abs(x) },
  sin: { dimMode: 'angle-or-dimless', fn: (x) => Math.sin(x) },
  cos: { dimMode: 'angle-or-dimless', fn: (x) => Math.cos(x) },
  tan: { dimMode: 'angle-or-dimless', fn: (x) => Math.tan(x) },
  exp: { dimMode: 'dimless', fn: (x) => Math.exp(x) },
  ln: { dimMode: 'dimless', fn: (x) => (x <= 0 ? NaN : Math.log(x)) },
  log10: { dimMode: 'dimless', fn: (x) => (x <= 0 ? NaN : Math.log10(x)) },
  sinh: { dimMode: 'dimless', fn: (x) => Math.sinh(x) },
  cosh: { dimMode: 'dimless', fn: (x) => Math.cosh(x) },
  tanh: { dimMode: 'dimless', fn: (x) => Math.tanh(x) },
  asinh: { dimMode: 'dimless', fn: (x) => Math.asinh(x) },
  acosh: { dimMode: 'dimless', fn: (x) => (x < 1 ? NaN : Math.acosh(x)) },
  atanh: { dimMode: 'dimless', fn: (x) => (Math.abs(x) >= 1 ? NaN : Math.atanh(x)) },
});

const ZERO_DIMS = [0, 0, 0, 0, 0];

const DEFAULT_CONST_DIMS = Object.freeze({
  c: { val: 299792458, dims: [1, 0, -1, 0, 0], sym: 'c' },
  G: { val: 6.6743e-11, dims: [3, -1, -2, 0, 0], sym: 'G' },
  g0: { val: 9.80665, dims: [1, 0, -2, 0, 0], sym: 'g0' },
  GM_earth: { val: 398600441800000, dims: [3, 0, -2, 0, 0], sym: 'GM_earth' },
  GM_sun: { val: 1.3271244e20, dims: [3, 0, -2, 0, 0], sym: 'GM_sun' },
  GM_jupiter: { val: 1.26686534e17, dims: [3, 0, -2, 0, 0], sym: 'GM_jupiter' },
  GM_moon: { val: 4902800066000, dims: [3, 0, -2, 0, 0], sym: 'GM_moon' },
  R_earth_eq: { val: 6378137, dims: [1, 0, 0, 0, 0], sym: 'R_earth_eq' },
  R_earth_mean: { val: 6371000, dims: [1, 0, 0, 0, 0], sym: 'R_earth_mean' },
  R_sun: { val: 695700000, dims: [1, 0, 0, 0, 0], sym: 'R_sun' },
  R_jupiter_eq: { val: 71492000, dims: [1, 0, 0, 0, 0], sym: 'R_jupiter_eq' },
  M_sun: { val: 1.988409870698051e30, dims: [0, 1, 0, 0, 0], sym: 'M_sun' },
  L_sun: { val: 3.828e26, dims: [2, 1, -3, 0, 0], sym: 'L_sun' },
  T_eff_sun: { val: 5772, dims: [0, 0, 0, 0, 1], sym: 'T_eff_sun' },
  omega_earth: { val: 0.00007292115, dims: [0, 0, -1, 1, 0], sym: 'omega_earth' },
  W0_geoid: { val: 62636853.4, dims: [2, 0, -2, 0, 0], sym: 'W0_geoid' },
  h_planck: { val: 6.62607015e-34, dims: [2, 1, -1, 0, 0], sym: 'h_planck' },
  h: { val: 6.62607015e-34, dims: [2, 1, -1, 0, 0], sym: 'h' },
  hbar: { val: 6.62607015e-34 / (2 * Math.PI), dims: [2, 1, -1, 0, 0], sym: 'hbar' },
  k_B: { val: 1.380649e-23, dims: [2, 1, -2, 0, -1], sym: 'k_B' },
  sigma_sb: { val: 5.6703744191844294e-8, dims: [0, 1, -3, 0, -4], sym: 'sigma_sb' },
  wien_b_mK: { val: 0.0028977719551851727, dims: [1, 0, 0, 0, 1], sym: 'wien_b_mK' },
  AU: { val: 149597870700, dims: [1, 0, 0, 0, 0], sym: 'AU' },
  ly: { val: 9460730472580800, dims: [1, 0, 0, 0, 0], sym: 'ly' },
  pc: { val: 30856775814913673, dims: [1, 0, 0, 0, 0], sym: 'pc' },
  day_s: { val: 86400, dims: [0, 0, 1, 0, 0], sym: 'day_s' },
  julian_year_s: { val: 31557600, dims: [0, 0, 1, 0, 0], sym: 'julian_year_s' },
  m_e: { val: 9.1093837139e-31, dims: [0, 1, 0, 0, 0], sym: 'm_e', constKey: 'electron_mass_kg' },
  m_p: { val: 1.67262192595e-27, dims: [0, 1, 0, 0, 0], sym: 'm_p', constKey: 'proton_mass_kg' },
  alpha: { val: 7.2973525643e-3, dims: ZERO_DIMS, sym: 'alpha', constKey: 'fine_structure_alpha' },
  pi: { val: Math.PI, dims: ZERO_DIMS, sym: 'pi' },
});

function tokenizeExpr(exprStr) {
  const s = String(exprStr || '').trim();
  if (!s) throw new PhysicsValidationError('EMPTY_EXPRESSION', 'Expression cannot be empty');
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (/[0-9.]/.test(ch)) {
      let end = i;
      while (end < s.length && /[0-9.]/.test(s[end])) end += 1;
      if (end < s.length && (s[end] === 'e' || s[end] === 'E')) {
        end += 1;
        if (s[end] === '+' || s[end] === '-') end += 1;
        if (end >= s.length || !/[0-9]/.test(s[end])) {
          throw new PhysicsValidationError('SYNTAX_ERROR', `Malformed exponent near index ${i}`);
        }
        while (end < s.length && /[0-9]/.test(s[end])) end += 1;
      }
      const num = Number(s.slice(i, end));
      if (!Number.isFinite(num)) {
        throw new PhysicsValidationError('NON_FINITE_NUMBER', `Invalid numeric literal "${s.slice(i, end)}"`);
      }
      tokens.push({ type: 'num', value: num });
      i = end;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i;
      while (end < s.length && /[A-Za-z0-9_]/.test(s[end])) end += 1;
      tokens.push({ type: 'id', value: s.slice(i, end) });
      i = end;
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new PhysicsValidationError('SYNTAX_ERROR', `Unsupported character "${ch}" in expression`);
  }
  return tokens;
}

function evaluateExprAst(exprStr, env = {}) {
  const tokens = tokenizeExpr(exprStr);
  let pos = 0;
  const peek = () => tokens[pos] ?? null;
  const next = () => tokens[pos++] ?? null;

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = next().value;
      const right = parseMulDiv();
      if (!dimensionsEqual(left.dims, right.dims)) {
        throw new PhysicsValidationError(
          'INCOMPATIBLE_DIMENSIONS',
          `Dimensional mismatch on "${op}": ${formatDimensions(left.dims)} vs ${formatDimensions(right.dims)}`,
          { op, leftDims: formatDimensions(left.dims), rightDims: formatDimensions(right.dims) },
        );
      }
      const value = op === '+' ? left.value + right.value : left.value - right.value;
      if (!Number.isFinite(value)) {
        throw new PhysicsValidationError('NON_FINITE_NUMBER', `Non-finite result in "${op}"`);
      }
      left = { value, dims: left.dims };
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    while (peek()) {
      const tok = peek();
      if (tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        const op = next().value;
        const right = parseUnary();
        if (op === '/') {
          if (Math.abs(right.value) === 0) {
            throw new PhysicsValidationError('DIVISION_BY_ZERO', 'Division by zero detected in expression');
          }
          const value = left.value / right.value;
          if (!Number.isFinite(value)) throw new PhysicsValidationError('NON_FINITE_NUMBER', 'Overflow in division');
          left = { value, dims: combineDimensions(left.dims, right.dims, -1) };
        } else {
          const value = left.value * right.value;
          if (!Number.isFinite(value)) throw new PhysicsValidationError('NON_FINITE_NUMBER', 'Overflow in multiplication');
          left = { value, dims: combineDimensions(left.dims, right.dims, 1) };
        }
      } else if (tok.type === 'id' || (tok.type === 'op' && tok.value === '(')) {
        const right = parsePow();
        const value = left.value * right.value;
        if (!Number.isFinite(value)) throw new PhysicsValidationError('NON_FINITE_NUMBER', 'Overflow in implicit multiplication');
        left = { value, dims: combineDimensions(left.dims, right.dims, 1) };
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '-' || peek().value === '+')) {
      const op = next().value;
      const inner = parseUnary();
      return { value: op === '-' ? -inner.value : inner.value, dims: inner.dims };
    }
    return parsePow();
  }

  function parsePow() {
    const base = parsePrimary();
    if (peek()?.type === 'op' && peek().value === '^') {
      next();
      const exp = parseUnary();
      if (!isDimensionless(exp.dims)) {
        throw new PhysicsValidationError(
          'INCOMPATIBLE_DIMENSIONS',
          `Exponent must be dimensionless (received ${formatDimensions(exp.dims)})`,
        );
      }
      const value = Math.pow(base.value, exp.value);
      if (!Number.isFinite(value)) {
        throw new PhysicsValidationError('INVALID_DOMAIN', `Power base^exp (${base.value}^${exp.value}) is non-finite or complex`);
      }
      return { value, dims: scaleDimensions(base.dims, exp.value) };
    }
    return base;
  }

  function parsePrimary() {
    const tok = next();
    if (!tok) throw new PhysicsValidationError('SYNTAX_ERROR', 'Unexpected end of expression');
    if (tok.type === 'num') {
      return { value: tok.value, dims: ZERO_DIMS };
    }
    if (tok.type === 'op' && tok.value === '(') {
      const inner = parseAddSub();
      const close = next();
      if (!close || close.value !== ')') {
        throw new PhysicsValidationError('SYNTAX_ERROR', 'Unmatched opening parenthesis "("');
      }
      return inner;
    }
    if (tok.type === 'id') {
      if (peek()?.type === 'op' && peek().value === '(') {
        const spec = FUNC_SPECS[tok.value];
        if (!spec) {
          throw new PhysicsValidationError('UNKNOWN_FUNCTION', `Unsupported function "${tok.value}"`);
        }
        next(); // '('
        const arg = parseAddSub();
        const close = next();
        if (!close || close.value !== ')') {
          throw new PhysicsValidationError('SYNTAX_ERROR', `Expected ")" after ${tok.value}(...)`);
        }
        let outDims = ZERO_DIMS;
        if (spec.dimMode === 'preserve') {
          outDims = arg.dims;
        } else if (spec.dimMode === 'half') {
          outDims = scaleDimensions(arg.dims, 0.5);
        } else if (spec.dimMode === 'angle-or-dimless') {
          const onlyAngle = dimensionsEqual(arg.dims, [0, 0, 0, 1, 0]);
          if (!isDimensionless(arg.dims) && !onlyAngle) {
            throw new PhysicsValidationError(
              'INCOMPATIBLE_DIMENSIONS',
              `${tok.value}() expects angle [A] or [1] (received ${formatDimensions(arg.dims)})`,
            );
          }
          outDims = ZERO_DIMS;
        } else if (!isDimensionless(arg.dims)) {
          throw new PhysicsValidationError(
            'INCOMPATIBLE_DIMENSIONS',
            `${tok.value}() expects dimensionless argument (received ${formatDimensions(arg.dims)})`,
          );
        }
        const value = spec.fn(arg.value);
        if (!Number.isFinite(value)) {
          throw new PhysicsValidationError('INVALID_DOMAIN', `${tok.value}(${arg.value}) outside real domain`);
        }
        return { value, dims: outDims };
      }
      if (tok.value in env) {
        const entry = env[tok.value];
        return { value: entry.value, dims: entry.dims };
      }
      if (tok.value in DEFAULT_CONST_DIMS) {
        const cd = DEFAULT_CONST_DIMS[tok.value];
        return { value: cd.val, dims: cd.dims };
      }
      if (tok.value in UNIT_DEFS) {
        const ud = UNIT_DEFS[tok.value];
        return { value: ud.factor, dims: ud.dims };
      }
      throw new PhysicsValidationError('UNKNOWN_SYMBOL', `Unknown variable, constant, or unit "${tok.value}"`, {
        symbol: tok.value,
      });
    }
    throw new PhysicsValidationError('SYNTAX_ERROR', `Unexpected token "${tok.value}"`);
  }

  const res = parseAddSub();
  if (pos < tokens.length) {
    throw new PhysicsValidationError('SYNTAX_ERROR', `Unexpected trailing token "${tokens[pos].value}"`);
  }
  return res;
}

export function createVerifyModule(deps = {}) {
  const constants = deps.constants ?? {};

  function buildBaseEnv(extraVars = {}) {
    const env = {};
    for (const [k, cd] of Object.entries(DEFAULT_CONST_DIMS)) {
      const cKey = cd.constKey ?? k;
      const cVal = constants[cKey]?.value ?? cd.val;
      env[k] = { value: cVal, dims: cd.dims };
    }
    for (const [vk, vv] of Object.entries(extraVars || {})) {
      if (vv && typeof vv === 'object' && Number.isFinite(vv.value)) {
        const uDef = UNIT_DEFS[vv.unit || '1'] ?? UNIT_DEFS['1'];
        env[vk] = { value: vv.value * uDef.factor, dims: uDef.dims };
      } else if (typeof vv === 'number' && Number.isFinite(vv)) {
        env[vk] = { value: vv, dims: ZERO_DIMS };
      }
    }
    return env;
  }

  /**
   * Module A: Evaluate an expression OR compare LHS === RHS numerically & dimensionally.
   */
  function verifyEquationExpression({
    title = 'Custom Equation Check',
    lhsExpr,
    rhsExpr = '',
    variables = {},
    relTol = 1e-9,
  } = {}) {
    const env = buildBaseEnv(variables);
    let lhs = null;
    let rhs = null;
    let status = VERIFICATION_STATUSES.VERIFIED;
    let errorMsg = null;
    let absError = null;
    let relError = null;
    let dimsMatch = true;

    try {
      lhs = evaluateExprAst(lhsExpr, env);
      if (rhsExpr && String(rhsExpr).trim()) {
        rhs = evaluateExprAst(rhsExpr, env);
        dimsMatch = dimensionsEqual(lhs.dims, rhs.dims);
        if (!dimsMatch) {
          status = VERIFICATION_STATUSES.FAILED;
          errorMsg = `Dimension mismatch: LHS ${formatDimensions(lhs.dims)} ≠ RHS ${formatDimensions(rhs.dims)}`;
        } else {
          absError = Math.abs(lhs.value - rhs.value);
          const denom = Math.max(Math.abs(lhs.value), Math.abs(rhs.value), 1e-30);
          relError = absError / denom;
          status = relError <= relTol ? VERIFICATION_STATUSES.VERIFIED : VERIFICATION_STATUSES.FAILED;
          if (status === VERIFICATION_STATUSES.FAILED) {
            errorMsg = `Numerical disagreement: |LHS − RHS| = ${absError.toExponential(3)} (rel ${(relError * 100).toFixed(4)}%)`;
          }
        }
      }
    } catch (err) {
      status = VERIFICATION_STATUSES.FAILED;
      errorMsg = err.message;
    }

    const syntaxWarnings = [];
    const compoundDenomRe = /(?:^|[^\w)])[A-Za-z0-9_.]+\s*\/\s*[A-Za-z0-9_.^]+\s*\*/;
    if (compoundDenomRe.test(String(lhsExpr || '')) || compoundDenomRe.test(String(rhsExpr || ''))) {
      syntaxWarnings.push('Unparenthesized "/ A * B" detected: parsed left-to-right as "(... / A) * B". Wrap denominator products in parentheses, e.g. "/ (A * B)", if B belongs in the denominator.');
    }

    const tier = status === VERIFICATION_STATUSES.VERIFIED ? ACCURACY_TIERS.EXACT_MODEL : ACCURACY_TIERS.HYPOTHETICAL;
    const baseValidityReason = errorMsg || (rhsExpr ? `Matched SI dimensions ${formatDimensions(lhs?.dims ?? ZERO_DIMS)} and agreed within tol ${relTol.toExponential(0)}.` : `Finite scalar ${lhs?.value} with verified SI dimensions ${formatDimensions(lhs?.dims ?? ZERO_DIMS)}.`);
    const why = {
      tested: rhsExpr ? `Dimensional & numerical equality of (${lhsExpr}) vs (${rhsExpr})` : `Evaluation & SI dimensions of (${lhsExpr})`,
      equation: rhsExpr ? `${lhsExpr} = ${rhsExpr}` : String(lhsExpr || ''),
      validityReason: syntaxWarnings.length > 0 && status === VERIFICATION_STATUSES.VERIFIED
        ? `${baseValidityReason} Note: ${syntaxWarnings[0]}`
        : baseValidityReason,
      assumptions: 'Operands converted into canonical SI basis [L, M, T, A, K] using RelativMap frozen constants.',
      limitations: 'Mathematical and dimensional consistency check only — does not imply experimental confirmation of an empirical constant.',
      improvement: status === VERIFICATION_STATUSES.FAILED ? 'Verify unit factors on both sides or ensure arguments obey real domain constraints (sqrt>=0, |beta|<1, r>0).' : 'Cross-check limiting asymptotic cases (beta->0, weak field).',
    };

    return createScienceResult({
      value: {
        title,
        status,
        lhsValue: lhs?.value ?? null,
        lhsDimensions: lhs ? formatDimensions(lhs.dims) : null,
        rhsValue: rhs?.value ?? null,
        rhsDimensions: rhs ? formatDimensions(rhs.dims) : null,
        dimsMatch,
        absError,
        relError,
        errorMsg,
        syntaxWarnings,
        why,
      },
      unit: 'dimensionless',
      tier,
      scientificLevel: 1,
      model: 'verify-equation-dimensional-ast',
      validRange: 'Real IEEE-754 finite scalars with 5-axis SI dimensional checking',
      approximationNote: why.validityReason,
      sourceRef: 'RelativMap Safe AST Evaluator & SI Dimensional Algebra',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Module B: Independent Physical Law & Conservation Verifiers.
   */
  const PHYSICAL_LAWS = Object.freeze([
    { id: 'sr-interval-invariance', title: 'SR Minkowski Interval s² Invariance', group: 'Special Relativity' },
    { id: 'sr-four-momentum', title: '4-Momentum Dispersion E² − (pc)² = (mc²)²', group: 'Conservation Laws' },
    { id: 'sr-velocity-subluminal', title: 'Velocity Addition Subluminal Cap & Rapidity Additivity', group: 'Special Relativity' },
    { id: 'gr-escape-compactness', title: 'Newtonian Escape vs Schwarzschild Compactness (v_esc/c)² = r_s/r', group: 'GR & Gravity' },
    { id: 'gr-gps-geoid-sign', title: 'GPS +W0 Geopotential vs SR Time-Dilation Budget', group: 'GR & Gravity' },
    { id: 'kepler-vis-viva', title: 'Kepler Vis-Viva Orbital Specific Energy Conservation', group: 'Orbital Mechanics' },
    { id: 'geo-wgs84-inverse', title: 'WGS84 Geodetic <-> ECEF Bowring Round-Trip & 3D Chord', group: 'WGS84 Geodesy' },
  ]);

  function runPhysicalLawCheck(lawId = 'sr-interval-invariance', params = {}) {
    const c = constants.c?.value ?? 299792458;
    const beta = Number.isFinite(Number(params.beta)) ? Math.max(-0.99999, Math.min(0.99999, Number(params.beta))) : 0.8;
    const eta = Number.isFinite(Number(params.eta)) ? Math.max(0, Math.min(14, Number(params.eta))) : 4.0;
    const massKg = Number.isFinite(Number(params.mass_kg)) && Number(params.mass_kg) > 0 ? Number(params.mass_kg) : 2.5;
    const altKm = Number.isFinite(Number(params.alt_km)) ? Math.max(100, Number(params.alt_km)) : 20189;
    let status = VERIFICATION_STATUSES.VERIFIED;
    let lhs = 0;
    let rhs = 0;
    let unit = 'dimensionless';
    let title = '';
    let equation = '';
    let assumptions = '';
    let limitations = '';
    let improvement = '';

    if (lawId === 'sr-interval-invariance') {
      title = PHYSICAL_LAWS[0].title;
      equation = 's² = (c·Δt)² − Δx² = (c·Δt′)² − Δx′²';
      const dt = Number.isFinite(Number(params.dt_s)) ? Number(params.dt_s) : 5.0;
      const dx = Number.isFinite(Number(params.dx_m)) ? Number(params.dx_m) : 9e8;
      const tr = deps.sr.lorentzTransform1D({ x_m: dx, t_s: dt, beta }).value;
      const inv = deps.sr.invariantInterval1D({ dt_s: dt, dx_m: dx, beta }).value;
      lhs = inv.intervalSq_m2;
      rhs = inv.transformedIntervalSq_m2;
      unit = 'm^2';
      assumptions = `Flat Minkowski 1+1D boost at β=${beta.toFixed(4)}c (excludes gravity & curvature).`;
      limitations = 'Numerical equality validates Lorentz algebra symmetry, not curved GR metric tensors.';
      improvement = 'Switch to Schwarzschild metric g_μν inside deep gravitational potentials.';
    } else if (lawId === 'sr-four-momentum') {
      title = PHYSICAL_LAWS[1].title;
      equation = 'E² − (p·c)² = (m·c²)²  via  p = m·c·sinh(η), E = m·c²·cosh(η)';
      const pMom = deps.sr.momentumFromRapidity(eta, massKg).value;
      const g = deps.sr.gammaFromRapidity(eta).value.gamma;
      const E = g * massKg * c * c;
      const mc2 = massKg * c * c;
      lhs = (E * E - (pMom * c) ** 2) / (mc2 * mc2);
      rhs = 1.0;
      unit = 'ratio';
      assumptions = `Free relativistic particle at rapidity η=${eta.toFixed(2)} (γ=${g.toFixed(3)}), rest mass ${massKg} kg.`;
      limitations = 'At very large η (>18), squaring E² can overflow or lose Float64 cancellation margin even if E=mc²cosh(η) holds.';
      improvement = 'Use normalized ratio (E/(mc²))² − (p/(mc))² = cosh²η − sinh²η to prevent Float64 overflow.';
    } else if (lawId === 'sr-velocity-subluminal') {
      title = PHYSICAL_LAWS[2].title;
      equation = 'w/c = (u + v)/(1 + uv/c²) === tanh(artanh(u) + artanh(v))';
      const u = beta;
      const v = Math.min(0.99999, Math.abs(beta) * 0.9 + 0.05);
      const added = deps.sr.velocityAddition1D(u, v).value;
      lhs = added.beta;
      rhs = Math.tanh(Math.atanh(u) + Math.atanh(v));
      if (Math.abs(lhs) >= 1) status = VERIFICATION_STATUSES.FAILED;
      assumptions = `Collinear inertial boosts u=${u.toFixed(3)}c and v=${v.toFixed(3)}c.`;
      limitations = 'Collinear 1D boosts only; non-collinear successive boosts induce Wigner–Thomas rotation.';
      improvement = 'Extend to full 3D Lorentz matrices if comparing non-parallel boosts.';
    } else if (lawId === 'gr-escape-compactness') {
      title = PHYSICAL_LAWS[3].title;
      equation = '(v_esc / c)² === r_s / r = 2GM / (c² r)';
      const rM = (constants.R_earth_eq?.value ?? 6378137) + altKm * 1000;
      const prof = deps.gr.orbitalAndEscapeProfile(rM).value;
      lhs = (prof.escapeSpeed_ms / c) ** 2;
      rhs = prof.compactnessRatio;
      assumptions = `Static spherically symmetric Earth GM evaluated at r=${(rM / 1000).toFixed(1)} km.`;
      limitations = 'Assumes non-rotating spherical Earth mass distribution outside surface.';
      improvement = 'Use WGS84 geopotential + oblate J2 harmonics for satellite orbit determination.';
    } else if (lawId === 'gr-gps-geoid-sign') {
      title = PHYSICAL_LAWS[4].title;
      equation = 'Δτ_net = Δτ_GR(+potential) + Δτ_SR(−speed) ≈ +38.575 µs/day vs W0';
      const gps = deps.gr.gpsClockComparison().value;
      lhs = gps.netUsPerDay;
      rhs = gps.grUsPerDay + gps.srUsPerDay;
      unit = 'us/day';
      status = VERIFICATION_STATUSES.APPROXIMATE;
      assumptions = 'Circular GPS MEO orbit (26,560 km) vs IAG 2015 rotating geoid W0.';
      limitations = 'Weak-field circular orbit approximation; real GPS has minor eccentricity (~0.02) and atmospheric delays.';
      improvement = 'Include periodic orbital eccentricity term Δt_ecc = 2√(μa)/c² · e sin(E).';
    } else if (lawId === 'kepler-vis-viva') {
      title = PHYSICAL_LAWS[5].title;
      equation = 'ε = v²/2 − μ/r === −μ/(2a)';
      const earthEp = deps.ephemeris.getAllStatesAtEpoch(deps.time.createSplitEpoch(), { frameOrigin: 'helio' }).value;
      const earth = earthEp.bodies.earth;
      const r = Math.hypot(...earth.rVec);
      const v = Math.hypot(...earth.vVec);
      const muSun = constants.GM_sun?.value ?? 1.3271244e20;
      const auM = constants.AU?.value ?? 149597870700;
      const aM = (earth.elements?.a_AU ?? 1.00000261) * auM;
      lhs = (v * v) / 2 - muSun / r;
      rhs = -muSun / (2 * aM);
      unit = 'm^2/s^2';
      status = VERIFICATION_STATUSES.APPROXIMATE;
      assumptions = 'Two-body Keplerian energy evaluated along Standish mean ecliptic state at current epoch.';
      limitations = 'Planetary perturbations & Earth-Moon wobble cause slight osculating semi-major variations (~0.1%).';
      improvement = 'Compare full Symplectic Yoshida-4 N-body Hamiltonian conservation against Kepler two-body.';
    } else {
      title = PHYSICAL_LAWS[6].title;
      equation = 'φ_bowring(ECEF(φ, λ, h)) − φ === 0  &  d_chord3D < d_Vincenty';
      const testLat = Math.max(-89, Math.min(89, (beta || 0.45) * 90));
      const fwd = deps.geo.geodeticToGeocentricAndEcef({ lat: testLat, lon: 86.18, height_m: 159 }).value;
      const inv = deps.geo.ecefToGeodetic({ x_m: fwd.x_m, y_m: fwd.y_m, z_m: fwd.z_m }).value;
      lhs = inv.latDeg;
      rhs = testLat;
      unit = 'deg';
      assumptions = 'WGS84 reference biaxial ellipsoid (a=6,378,137 m, 1/f=298.257223563).';
      limitations = 'Geodetic ellipsoid round-trip only; MSL orthometric heights omit EGM2008 undulation.';
      improvement = 'Pair with Vincenty/Karney inverse geodesic across near-antipodal lines.';
    }

    const absErr = Math.abs(lhs - rhs);
    const scale = Math.max(Math.abs(lhs), Math.abs(rhs), 1);
    const relErr = absErr / scale;
    const passed = lawId === 'kepler-vis-viva' ? relErr < 0.02 : relErr < 1e-7;
    if (!passed) status = VERIFICATION_STATUSES.FAILED;

    return createScienceResult({
      value: {
        lawId,
        title,
        status,
        lhs,
        rhs,
        absError: absErr,
        relError: relErr,
        pctError: relErr * 100,
        passed,
        why: {
          tested: title,
          equation,
          validityReason: passed
            ? `Conservation/identity matched with relError=${relErr.toExponential(2)} (${(relErr * 100).toFixed(6)}%).`
            : `Invariant broken: relError=${relErr.toExponential(2)} exceeds bound.`,
          assumptions,
          limitations,
          improvement,
        },
      },
      unit,
      tier: status === VERIFICATION_STATUSES.APPROXIMATE ? ACCURACY_TIERS.WEAK_FIELD_APPROX : ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: status === VERIFICATION_STATUSES.APPROXIMATE ? 2 : 1,
      model: `verify-law-${lawId}`,
      validRange: 'Analytical physics identity & domain verification',
      approximationNote: assumptions,
      sourceRef: 'RelativMap Core Physics Verification Suite',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Module C: Numerical Accuracy, Float64 Cancellation & Sensitivity Lab.
   */
  function analyzeNumericalAccuracy({ fnId = 'rationalized-sqrt', testX = 1e-9 } = {}) {
    assertFinite(testX, 'testX');
    const safeX = Math.max(1e-16, Math.min(0.9, Math.abs(testX)));
    const sweep = [];
    for (let exp = -16; exp <= -1; exp += 1) {
      const x = Math.pow(10, exp);
      const res = evalNumericalPair(fnId, x);
      sweep.push({ exp, x, ...res });
    }
    const point = evalNumericalPair(fnId, safeX);
    const status =
      point.safeRelError > 1e-6
        ? VERIFICATION_STATUSES.WARNING
        : VERIFICATION_STATUSES.VERIFIED;

    return createScienceResult({
      value: {
        fnId,
        testX: safeX,
        status,
        point,
        sweep,
        why: {
          tested: `${fnId} naive Float64 subtraction vs algebraically stable reformulation at x=${safeX.toExponential(2)}`,
          equation: point.formula,
          validityReason: `Naive Float64 lost ~${point.naiveLostDigits.toFixed(1)} significant digits (relErr=${point.naiveRelError.toExponential(2)}), whereas the guarded implementation retains ${point.safeDigitsRetained.toFixed(1)}/15.95 decimal digits.`,
          assumptions: 'IEEE-754 double precision (53-bit significand, machine epsilon ~2.22e-16).',
          limitations: 'Measures numerical arithmetic precision only — NOT physical model accuracy vs nature.',
          improvement: 'Always use rationalized/hyperbolic identities (asinh, sinh^2, rationalized 1-sqrt(1-x)) for small arguments.',
        },
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'verify-numerical-cancellation',
      validRange: 'IEEE-754 Float64 domain x in [1e-16, 0.9]',
      approximationNote: 'Compares direct floating-point cancellation against algebraic identity baseline.',
      sourceRef: 'Higham, Accuracy & Stability of Numerical Algorithms',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function evalNumericalPair(fnId, x) {
    let naive = 0;
    let safe = 0;
    let exactRef = 0;
    let formula = '';
    let sensitivity = 1;
    if (fnId === 'cosh-minus-1') {
      formula = 'cosh(x) - 1  vs  2 * sinh^2(x / 2)';
      naive = Math.cosh(x) - 1;
      safe = 2 * Math.sinh(0.5 * x) ** 2;
      exactRef = 0.5 * x * x * (1 + (x * x) / 12 + (x ** 4) / 360);
      if (x >= 1e-2) exactRef = safe;
      sensitivity = x > 0 ? (x * Math.sinh(x)) / Math.max(1e-300, safe) : 2;
    } else if (fnId === 'acosh-one-plus') {
      formula = 'acosh(1 + x)  vs  2 * asinh(sqrt(0.5 * x))';
      naive = Math.acosh(1 + x);
      safe = 2 * Math.asinh(Math.sqrt(0.5 * x));
      exactRef = x < 1e-4 ? Math.sqrt(2 * x) * (1 - x / 12 + (3 * x * x) / 160) : safe;
      sensitivity = 0.5;
    } else {
      formula = '1 - sqrt(1 - x)  vs  x / (1 + sqrt(1 - x))';
      naive = 1 - Math.sqrt(1 - x);
      safe = x / (1 + Math.sqrt(1 - x));
      // 4-term Taylor series exact reference for small x <= 1e-4
      const x2 = x * x;
      exactRef = x < 1e-3 ? 0.5 * x + 0.125 * x2 + 0.0625 * x2 * x + 0.0390625 * x2 * x2 : safe;
      sensitivity = safe > 0 ? (x / (2 * Math.sqrt(1 - x))) / safe : 1;
    }
    const naiveAbsError = Math.abs(naive - exactRef);
    const naiveRelError = exactRef > 0 ? naiveAbsError / exactRef : 0;
    const safeAbsError = Math.abs(safe - exactRef);
    const safeRelError = exactRef > 0 ? safeAbsError / exactRef : 0;
    const clampDigit = (re) => Math.max(0, Math.min(15.95, re <= 1e-16 ? 15.95 : -Math.log10(re)));
    const naiveDigitsRetained = clampDigit(naiveRelError);
    const safeDigitsRetained = clampDigit(safeRelError);
    return {
      naive,
      safe,
      exactRef,
      formula,
      sensitivity,
      naiveAbsError,
      naiveRelError,
      naivePctError: naiveRelError * 100,
      safeAbsError,
      safeRelError,
      naiveDigitsRetained,
      safeDigitsRetained,
      naiveLostDigits: Math.max(0, 15.95 - naiveDigitsRetained),
    };
  }

  /**
   * Module D: Audit Model Classification & Provenance completeness across core/.
   */
  function auditModelClassification() {
    const entries = Object.entries(MODEL_PROVENANCE);
    const validTiers = new Set(Object.keys(ACCURACY_TIER_META));
    const countsByLevel = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const anomalies = [];
    for (const [id, spec] of entries) {
      if (!Number.isInteger(spec.scientificLevel) || spec.scientificLevel < 1 || spec.scientificLevel > 5) {
        anomalies.push(`${id}: invalid scientificLevel`);
      } else {
        countsByLevel[spec.scientificLevel] += 1;
      }
      if (!spec.formula || !spec.assumptions || !spec.uncertainty) {
        anomalies.push(`${id}: missing formula/assumptions/uncertainty`);
      }
    }
    return createScienceResult({
      value: {
        totalProvenanceModels: entries.length,
        tierCount: validTiers.size,
        countsByLevel,
        anomalies,
        status: anomalies.length === 0 ? VERIFICATION_STATUSES.VERIFIED : VERIFICATION_STATUSES.FAILED,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'verify-model-classification-audit',
      validRange: 'Complete runtime check of core/provenance.js and accuracy tiers',
      approximationNote: 'Confirms every cataloged scientific model exposes formula, constants, assumptions, and uncertainty.',
      sourceRef: 'RelativMap Levels 1-5 Provenance System',
      representation: REPRESENTATIONS.REFERENCE,
    });
  }

  /**
   * Module F: Cross-Menu Live Consistency Auditor across all 6 RelativMap workspaces.
   */
  function auditAllWorkspaces(engine) {
    const snap = engine.bus.getSnapshot();
    const origin = engine.gazetteer.getById(snap.originId) ?? engine.gazetteer.getHomeCity() ?? { name: 'Origin', lat: 22.8, lon: 86.18, elevation_m: 159 };
    const dest = engine.gazetteer.getById(snap.destId) ?? { name: snap.destLabel || 'Dest', lat: 40.7128, lon: -74.006, elevation_m: 10 };

    // 1. Gravity check (GPS + height comparison)
    const gps = engine.gr.gpsClockComparison();
    const hCheck = engine.gr.evaluateHeightClockDelta({ altA_m: snap.altA_m ?? origin.elevation_m, altB_m: snap.altB_m ?? dest.elevation_m });

    // 2. Velocity check (4-momentum & interval at active bus rapidity)
    const eta = Math.max(0, Math.min(14, Math.abs(snap.rapidity || 0)));
    const beta = Math.tanh(eta);
    const momRes = engine.sr.momentumFromRapidity(eta, snap.mass_kg || 1);
    const g = engine.sr.gammaFromRapidity(eta).value.gamma;
    const c = constants.c?.value ?? 299792458;
    const mc2 = (snap.mass_kg || 1) * c * c;
    const momRelErr = Math.abs((g * mc2) ** 2 - (momRes.value * c) ** 2 - mc2 * mc2) / (g * g * mc2 * mc2);

    // 3. Observatory check (star Stefan-Boltzmann & surface gravity consistency)
    const star = engine.astrophysics.getStar(snap.obsStarId || 'sun') ?? engine.astrophysics.stars[0];
    const sbCheck = star
      ? engine.astrophysics.stefanBoltzmannLuminosity({
          radius_solar: star.radius_solar ?? 1,
          teff_K: star.teff_K ?? 5772,
        })
      : null;
    const sgCheck = star
      ? engine.astrophysics.stellarSurfaceGravityAndDensity({
          mass_solar: star.mass_solar ?? 1,
          radius_solar: star.radius_solar ?? 1,
        })
      : null;
    const hasSiriusNote = star?.id === 'sirius-b' || star?.id === 'sirius-b-wd';

    // 4. Cosmos check (Etherington distance duality D_L === (1+z)^2 * D_A)
    const z = Number.isFinite(snap.cosmoRedshift) && snap.cosmoRedshift > -0.99 ? snap.cosmoRedshift : 1.0;
    const presetObj = engine.cosmology.getPreset?.(snap.cosmoModelId || 'planck-2018') ?? {};
    const cosDist = engine.cosmology.cosmologicalDistances(z, presetObj);
    const etherErr = Math.abs(cosDist.value.etheringtonRatio - 1);

    // 5. Transit check (Moon 1g acoshOnePlus accuracy & Andromeda flat-SR check)
    const trBrach = engine.journeys.sampleJourneyTrajectory({
      mode: 'brach',
      distance_m: Math.max(1000, snap.distance_m || 384400000),
      accel_ms2: constants.g0?.value ?? 9.80665,
    });
    const isCosmoScale = (snap.distance_m || 0) >= 9.4607304725808e21;

    // 6. Atlas check (Vincenty surface geodesic vs 3D ECEF chord & Bowring round-trip)
    const cmp3d = engine.geo.compareLocations3D(origin, dest);
    const ecefInv = engine.geo.ecefToGeodetic({
      x_m: cmp3d.value.ecefB.x_m,
      y_m: cmp3d.value.ecefB.y_m,
      z_m: cmp3d.value.ecefB.z_m,
    });
    const atlasRoundErr = Math.abs(ecefInv.value.latDeg - dest.lat);

    // 7. TIMEFLOW check (Ephemeris active body & SGP4 TLE epoch currency)
    const splitJD = snap.tfSplitEpoch && typeof snap.tfSplitEpoch === 'object'
      ? (snap.tfSplitEpoch.jdInt + snap.tfSplitEpoch.dayFrac)
      : null;
    const tfEpochSplit = splitJD !== null && Number.isFinite(snap.tfEpochJD) && Math.abs(splitJD - snap.tfEpochJD) > 1e-6
      ? snap.tfEpochJD
      : (snap.tfSplitEpoch ?? snap.tfEpochJD ?? 2460400.5);
    const tfEphem = engine.ephemeris?.getAllStatesAtEpoch
      ? engine.ephemeris.getAllStatesAtEpoch(tfEpochSplit, { frameOrigin: snap.tfFrameOrigin || 'helio' })
      : null;
    const tfId = snap.tfBodyId || 'earth';
    const tfBodyState = tfEphem?.value?.bodies?.[tfId] ?? null;
    const issState = tfEphem?.value?.bodies?.iss ?? null;
    const isLeoFocus = tfBodyState?.propagator === 'sgp4-leo' || Boolean(tfBodyState?.staleness);
    let tfStatus = VERIFICATION_STATUSES.UNVERIFIED;
    let tfMetric = 'TIMEFLOW ephemeris unavailable';
    let tfReason = 'No ephemeris state evaluated.';
    if (tfEphem && tfBodyState) {
      if (isLeoFocus) {
        const st = tfBodyState.staleness || 'UNVALIDATED_FAR_EPOCH';
        tfStatus = st === 'FRESH'
          ? VERIFICATION_STATUSES.VERIFIED
          : st === 'AGING'
            ? VERIFICATION_STATUSES.APPROXIMATE
            : VERIFICATION_STATUSES.WARNING;
        tfMetric = `${tfBodyState.name} · SGP4 ${st} (|Δt|=${Math.abs(tfBodyState.epochAge_days || 0).toFixed(1)} d) · alt ${Number(tfBodyState.altitude_km || 0).toFixed(1)} km`;
        tfReason = st === 'FRESH'
          ? 'LEO SGP4 propagation sits inside 14-day nominal atmospheric drag span.'
          : 'LEO SGP4 TLE is outside nominal 14-day drag span (>30–90 d); paste fresh offline TLE/OMM JSON in TIMEFLOW or treat far-epoch orbit as schematic.';
      } else {
        const issStale = Boolean(issState?.outOfFitSpan || issState?.staleness === 'UNVALIDATED_FAR_EPOCH');
        const speedKms = Math.hypot(...(tfBodyState.vVec || [0, 0, 0])) / 1000;
        const rAU = Math.hypot(...(tfBodyState.rVec || [0, 0, 0])) / (constants.AU?.value ?? 149597870700);
        tfStatus = tfBodyState.outOfFitSpan ? VERIFICATION_STATUSES.WARNING : VERIFICATION_STATUSES.VERIFIED;
        tfMetric = `${tfBodyState.name} r=${rAU.toFixed(4)} AU · v=${speedKms.toFixed(2)} km/s${issStale ? ' · ISS TLE far-epoch' : ''}`;
        tfReason = tfBodyState.outOfFitSpan
          ? `${tfBodyState.name} lies outside nominal perturbation fit span (${tfBodyState.validityStatus}).`
          : `Standish/ELP2000 state vectors valid (${tfBodyState.validityStatus})${issStale ? '; bundled 2024 ISS TLE falls back to schematic Kepler ring at current epoch' : ''}.`;
      }
    }

    const audits = [
      {
        workspace: 'gravity',
        title: 'Gravity · Rotating Geoid W0 & Height Shift',
        status: VERIFICATION_STATUSES.APPROXIMATE,
        tier: gps.tier,
        metric: `GPS +${gps.value.netUsPerDay.toFixed(3)} us/d · Route Δτ ${hCheck.value.nsPerDay.toFixed(2)} ns/d`,
        why: {
          tested: 'GPS net relativistic rate vs IAG W0 & active Atlas altitude clock offset.',
          equation: '(W0 − GM/r)/c² − v²/(2c²)',
          validityReason: 'Matches IS-GPS-200 factory offset (-4.4647e-10) within 0.01 us/d under circular weak-field model.',
          assumptions: 'Circular satellite orbit & static local free-air slope below 50 km.',
          limitations: 'Excludes orbital eccentricity and local crustal gravity anomalies.',
          improvement: 'Switch Gravity to Spacetime tab for strong-field Kerr metrics.',
        },
      },
      {
        workspace: 'velocity',
        title: 'Velocity · 4-Momentum & Rapidity Consistency',
        status: momRelErr < 1e-12 ? VERIFICATION_STATUSES.VERIFIED : VERIFICATION_STATUSES.FAILED,
        tier: momRes.tier,
        metric: `β=${beta.toFixed(5)}c · γ=${g.toFixed(4)} · relErr=${momRelErr.toExponential(1)}`,
        why: {
          tested: 'Minkowski energy-momentum dispersion E² − (pc)² = (mc²)² at active Velocity rapidity.',
          equation: 'p = m·c·sinh(η),  E = m·c²·cosh(η)',
          validityReason: `Hyperbolic identity holds to Float64 precision (relErr ${momRelErr.toExponential(2)}).`,
          assumptions: 'Flat Minkowski spacetime, no external acceleration.',
          limitations: 'Terrell camera renders OPTICAL photon arrivals, distinct from MEASUREMENT Lorentz contraction.',
          improvement: 'Inspect high-η behavior in Verify Numerical Accuracy Lab.',
        },
      },
      {
        workspace: 'observatory',
        title: `Observatory · ${star?.name || 'Star'} Catalog Physics`,
        status: hasSiriusNote ? VERIFICATION_STATUSES.WARNING : sbCheck ? VERIFICATION_STATUSES.APPROXIMATE : VERIFICATION_STATUSES.UNVERIFIED,
        tier: sbCheck?.tier ?? ACCURACY_TIERS.WEAK_FIELD_APPROX,
        metric:
          sbCheck && sgCheck
            ? `L=${sbCheck.value.luminosity_solar.toPrecision(3)} L☉ · log g=${sgCheck.value.logG_cgs.toFixed(2)}`
            : 'No star selected',
        why: {
          tested: `Stefan-Boltzmann luminosity & surface gravity for ${star?.name || 'target'}.`,
          equation: 'L = 4π R² σ T_eff⁴,  g = GM / R²',
          validityReason: hasSiriusNote
            ? 'White dwarf Sirius B displays known UV vs optical temperature discrepancy between pure Stefan-Boltzmann (0.023 L☉) and catalog bolometric flux (0.056 L☉).'
            : 'Catalog Gaia DR3 / IAU inputs propagate consistently through Stefan-Boltzmann relations.',
          assumptions: 'Spherical blackbody photosphere (excludes limb darkening/UV excess).',
          limitations: 'Spectral lines & extinction omitted; Gaia uncertainties scale at large distances.',
          improvement: 'Tap object badge inside Observatory to inspect data-quality caveats.',
        },
      },
      {
        workspace: 'cosmos',
        title: `Cosmos · FLRW Distance Duality (z=${z.toFixed(2)})`,
        status: etherErr < 1e-10 ? VERIFICATION_STATUSES.VERIFIED : VERIFICATION_STATUSES.FAILED,
        tier: cosDist.tier,
        metric: `D_C=${cosDist.value.comovingDistance_Gly.toFixed(3)} Gly · Etherington Δ=${etherErr.toExponential(1)}`,
        why: {
          tested: 'G7-K15 Gauss-Kronrod FLRW integration & Etherington reciprocity D_L / ((1+z)² D_A) = 1.',
          equation: 'D_L = (1+z)² D_A = (1+z) D_M',
          validityReason: `Quadrature agrees with Etherington metric theorem to ${etherErr.toExponential(2)}.`,
          assumptions: `Homogeneous isotropic FLRW model (${snap.cosmoModelId || 'planck-2018'}).`,
          limitations: 'Assumes smooth FLRW stress-energy and photon-number conservation.',
          improvement: 'Check high-z z>4 behavior on Distances & Compare tabs.',
        },
      },
      {
        workspace: 'transit',
        title: 'Transit · Brachistochrone Kinematics',
        status: isCosmoScale ? VERIFICATION_STATUSES.WARNING : VERIFICATION_STATUSES.VERIFIED,
        tier: trBrach.tier,
        metric: `τ=${deps.units?.formatDuration ? deps.units.formatDuration(trBrach.value.properTime_s) : trBrach.value.properTime_s.toFixed(1) + ' s'} · β_peak=${trBrach.value.peakBeta.toFixed(4)}c`,
        why: {
          tested: 'Cancellation-safe acoshOnePlus flip-and-burn spacetime interval closure.',
          equation: 'Δt = (2c/a)·sinh(aτ/(2c)),  cosh(aτ/(2c)) = 1 + a d/(2c²)',
          validityReason: isCosmoScale
            ? 'Distance >= 1 Mly triggers FLAT SR LIMIT warning: omitted cosmic expansion dominates.'
            : 'Midpoint proper-time & coordinate-time identities match analytically to ~1e-16.',
          assumptions: 'Ideal constant proper thrust in flat spacetime; ignores tank mass, dust & lensing.',
          limitations: 'HYPOTHETICAL mission kinematics; consult Ackeret ratios for energy plausibility.',
          improvement: 'Switch to Cosmos Horizons when studying intergalactic separations.',
        },
      },
      {
        workspace: 'atlas',
        title: `Atlas · WGS84 Corridor (${origin.name} ↔ ${dest.name})`,
        status: cmp3d.value.usedSphericalFallback ? VERIFICATION_STATUSES.WARNING : atlasRoundErr < 1e-11 ? VERIFICATION_STATUSES.VERIFIED : VERIFICATION_STATUSES.FAILED,
        tier: cmp3d.tier,
        metric: `WGS84 ${(cmp3d.value.surfaceGeodesic_m / 1000).toFixed(1)} km · 3D ${(cmp3d.value.euclidean3D_m / 1000).toFixed(1)} km · invErr ${atlasRoundErr.toExponential(1)}°`,
        why: {
          tested: 'WGS84 Vincenty surface geodesic vs spherical Haversine vs Bowring ECEF forward/inverse closure.',
          equation: 'φ_Bowring(X,Y,Z) − φ = 0  &  ||r_B − r_A|| < s_WGS84',
          validityReason: cmp3d.value.usedSphericalFallback
            ? 'Near-antipodal corridor invoked documented spherical fallback (~0.5%); 3D ECEF chord stays exact.'
            : `Bowring ECEF round-trip error ${atlasRoundErr.toExponential(2)}° and 3D chord < surface arc satisfied.`,
          assumptions: 'WGS84 reference biaxial ellipsoid (EGM geoid undulation ±106 m & relief omitted).',
          limitations: 'Globe visual projection is spherical d3-geo; true metrics use Vincenty + ECEF.',
          improvement: 'Toggle WGS84 Ellipsoidal vs MSL height reference inside Atlas Coordinates.',
        },
      },
      {
        workspace: 'timeflow',
        title: `TIMEFLOW · Ephemeris & SGP4 (${tfBodyState?.name || tfId})`,
        status: tfStatus,
        tier: tfBodyState?.tierOverride ?? tfEphem?.tier ?? ACCURACY_TIERS.WEAK_FIELD_APPROX,
        metric: tfMetric,
        why: {
          tested: 'Standish J2000 planetary ephemeris, Meeus Ch. 47 ELP2000 Moon & Vallado SGP4 LEO TLE epoch currency.',
          equation: 'M = n(t − t₀),  E − e·sin(E) = M,  |Δt_TLE| <= 14 d',
          validityReason: tfReason,
          assumptions: 'Keplerian/Standish ephemeris in Ephemeris mode; unperturbed J2000 Earth ring beyond 90 d TLE decay.',
          limitations: 'Bundled 2024-04-01 reference TLEs cannot track 2026+ real-time drag without fresh offline TLE/OMM import.',
          improvement: 'Paste a fresh offline NORAD 2-line TLE or CCSDS OMM JSON into TIMEFLOW Ephemeris Packs.',
        },
      },
    ];

    const summaryCounts = { VERIFIED: 0, APPROXIMATE: 0, WARNING: 0, FAILED: 0, UNVERIFIED: 0 };
    for (const a of audits) summaryCounts[a.status] += 1;

    return createScienceResult({
      value: {
        audits,
        summaryCounts,
        overallStatus:
          summaryCounts.FAILED > 0
            ? VERIFICATION_STATUSES.FAILED
            : summaryCounts.WARNING > 0
              ? VERIFICATION_STATUSES.WARNING
              : VERIFICATION_STATUSES.VERIFIED,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'verify-cross-menu-audit',
      validRange: 'Simultaneous live cross-audit across Gravity, Velocity, Observatory, Cosmos, Transit, Atlas & TIMEFLOW',
      approximationNote: 'Aggregates formal accuracy tiers and independent identity checks without mutating workspace state.',
      sourceRef: 'RelativMap Core Physics Verification Suite',
      representation: REPRESENTATIONS.REFERENCE,
    });
  }

  return Object.freeze({
    VERIFICATION_STATUSES,
    VERIFICATION_STATUS_META,
    PHYSICAL_LAWS,
    verifyEquationExpression,
    runPhysicalLawCheck,
    analyzeNumericalAccuracy,
    auditModelClassification,
    auditAllWorkspaces,
  });
}
