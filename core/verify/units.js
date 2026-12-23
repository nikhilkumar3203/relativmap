/**
 * Pure SI Dimensional Vector Algebra & Physical Unit Validator/Converter.
 * Zero host/browser/Node globals. Powers Verify's Unit & Equation Laboratory.
 * Dimension basis vector: [L, M, T, A, K] = [Length, Mass, Time, Angle, Temperature].
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertFinite, PhysicsValidationError } from '../errors.js';

export const UNIT_DEFS = Object.freeze({
  '1': Object.freeze({ label: 'dimensionless', factor: 1, dims: Object.freeze([0, 0, 0, 0, 0]) }),
  dimensionless: Object.freeze({ label: 'dimensionless', factor: 1, dims: Object.freeze([0, 0, 0, 0, 0]) }),
  ratio: Object.freeze({ label: 'ratio', factor: 1, dims: Object.freeze([0, 0, 0, 0, 0]) }),

  // Length [1, 0, 0, 0, 0]
  m: Object.freeze({ label: 'meter (SI)', factor: 1, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  mm: Object.freeze({ label: 'millimeter', factor: 1e-3, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  cm: Object.freeze({ label: 'centimeter', factor: 1e-2, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  km: Object.freeze({ label: 'kilometer', factor: 1e3, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  AU: Object.freeze({ label: 'astronomical unit (IAU)', factor: 149597870700, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  ly: Object.freeze({ label: 'light-year (IAU)', factor: 9460730472580800, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  pc: Object.freeze({ label: 'parsec (IAU)', factor: 30856775814913673, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  Mpc: Object.freeze({ label: 'megaparsec', factor: 3.0856775814913673e22, dims: Object.freeze([1, 0, 0, 0, 0]) }),
  Gly: Object.freeze({ label: 'giga light-year', factor: 9.4607304725808e24, dims: Object.freeze([1, 0, 0, 0, 0]) }),

  // Mass [0, 1, 0, 0, 0]
  kg: Object.freeze({ label: 'kilogram (SI)', factor: 1, dims: Object.freeze([0, 1, 0, 0, 0]) }),
  g: Object.freeze({ label: 'gram', factor: 1e-3, dims: Object.freeze([0, 1, 0, 0, 0]) }),
  t: Object.freeze({ label: 'metric tonne', factor: 1e3, dims: Object.freeze([0, 1, 0, 0, 0]) }),
  Mearth: Object.freeze({ label: 'Earth mass (IAU nom.)', factor: 5.9722e24, dims: Object.freeze([0, 1, 0, 0, 0]) }),
  Msun: Object.freeze({ label: 'Solar mass (IAU nom.)', factor: 1.988409870698051e30, dims: Object.freeze([0, 1, 0, 0, 0]) }),

  // Time [0, 0, 1, 0, 0]
  s: Object.freeze({ label: 'second (SI)', factor: 1, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  ms: Object.freeze({ label: 'millisecond', factor: 1e-3, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  us: Object.freeze({ label: 'microsecond', factor: 1e-6, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  ns: Object.freeze({ label: 'nanosecond', factor: 1e-9, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  min: Object.freeze({ label: 'minute', factor: 60, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  hr: Object.freeze({ label: 'hour', factor: 3600, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  d: Object.freeze({ label: 'day (86,400 s)', factor: 86400, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  yr: Object.freeze({ label: 'Julian year (365.25 d)', factor: 31557600, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  Myr: Object.freeze({ label: 'megayear', factor: 3.15576e13, dims: Object.freeze([0, 0, 1, 0, 0]) }),
  Gyr: Object.freeze({ label: 'gigayear', factor: 3.15576e16, dims: Object.freeze([0, 0, 1, 0, 0]) }),

  // Velocity [1, 0, -1, 0, 0]
  'm/s': Object.freeze({ label: 'meters per second', factor: 1, dims: Object.freeze([1, 0, -1, 0, 0]) }),
  'km/s': Object.freeze({ label: 'kilometers per second', factor: 1e3, dims: Object.freeze([1, 0, -1, 0, 0]) }),
  'km/h': Object.freeze({ label: 'kilometers per hour', factor: 1 / 3.6, dims: Object.freeze([1, 0, -1, 0, 0]) }),
  c: Object.freeze({ label: 'speed of light (c)', factor: 299792458, dims: Object.freeze([1, 0, -1, 0, 0]) }),

  // Acceleration [1, 0, -2, 0, 0]
  'm/s2': Object.freeze({ label: 'm/s^2 (SI)', factor: 1, dims: Object.freeze([1, 0, -2, 0, 0]) }),
  g0: Object.freeze({ label: 'standard gravity (9.80665 m/s^2)', factor: 9.80665, dims: Object.freeze([1, 0, -2, 0, 0]) }),

  // Gravitational Potential [2, 0, -2, 0, 0]
  'm2/s2': Object.freeze({ label: 'J/kg = m^2/s^2 (geopotential)', factor: 1, dims: Object.freeze([2, 0, -2, 0, 0]) }),
  'J/kg': Object.freeze({ label: 'J/kg (specific energy/potential)', factor: 1, dims: Object.freeze([2, 0, -2, 0, 0]) }),

  // Energy [2, 1, -2, 0, 0]
  J: Object.freeze({ label: 'joule (SI)', factor: 1, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  kJ: Object.freeze({ label: 'kilojoule', factor: 1e3, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  MJ: Object.freeze({ label: 'megajoule', factor: 1e6, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  eV: Object.freeze({ label: 'electronvolt', factor: 1.602176634e-19, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  MeV: Object.freeze({ label: 'megaelectronvolt', factor: 1.602176634e-13, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  GeV: Object.freeze({ label: 'gigaelectronvolt', factor: 1.602176634e-10, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  tTNT: Object.freeze({ label: 'tonne TNT equiv.', factor: 4.184e9, dims: Object.freeze([2, 1, -2, 0, 0]) }),
  MtTNT: Object.freeze({ label: 'megatonne TNT equiv.', factor: 4.184e15, dims: Object.freeze([2, 1, -2, 0, 0]) }),

  // Frequency [0, 0, -1, 0, 0]
  Hz: Object.freeze({ label: 'hertz (SI)', factor: 1, dims: Object.freeze([0, 0, -1, 0, 0]) }),
  kHz: Object.freeze({ label: 'kilohertz', factor: 1e3, dims: Object.freeze([0, 0, -1, 0, 0]) }),
  MHz: Object.freeze({ label: 'megahertz', factor: 1e6, dims: Object.freeze([0, 0, -1, 0, 0]) }),
  GHz: Object.freeze({ label: 'gigahertz', factor: 1e9, dims: Object.freeze([0, 0, -1, 0, 0]) }),

  // Angle [0, 0, 0, 1, 0]
  rad: Object.freeze({ label: 'radian', factor: 1, dims: Object.freeze([0, 0, 0, 1, 0]) }),
  deg: Object.freeze({ label: 'degree', factor: Math.PI / 180, dims: Object.freeze([0, 0, 0, 1, 0]) }),
  arcmin: Object.freeze({ label: 'arcminute', factor: Math.PI / (180 * 60), dims: Object.freeze([0, 0, 0, 1, 0]) }),
  arcsec: Object.freeze({ label: 'arcsecond', factor: Math.PI / (180 * 3600), dims: Object.freeze([0, 0, 0, 1, 0]) }),

  // Temperature [0, 0, 0, 0, 1]
  K: Object.freeze({ label: 'kelvin (SI)', factor: 1, dims: Object.freeze([0, 0, 0, 0, 1]) }),
});

const DIM_NAMES = ['L', 'M', 'T', 'A', 'K'];

export function getUnitDef(unitStr) {
  const clean = String(unitStr || '').trim();
  return UNIT_DEFS[clean] ?? null;
}

export function dimensionsEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== 5 || b.length !== 5) return false;
  for (let i = 0; i < 5; i += 1) {
    if (Math.abs((a[i] || 0) - (b[i] || 0)) > 1e-9) return false;
  }
  return true;
}

export function isDimensionless(dims) {
  return dimensionsEqual(dims, [0, 0, 0, 0, 0]);
}

export function formatDimensions(dims) {
  if (!Array.isArray(dims) || dims.length !== 5) return '[?]';
  const parts = [];
  for (let i = 0; i < 5; i += 1) {
    const p = dims[i] || 0;
    if (Math.abs(p) < 1e-9) continue;
    const pStr = Math.abs(p - Math.round(p)) < 1e-9 ? String(Math.round(p)) : p.toFixed(2);
    parts.push(pStr === '1' ? DIM_NAMES[i] : `${DIM_NAMES[i]}^${pStr}`);
  }
  return parts.length > 0 ? `[${parts.join(' ')}]` : '[1]';
}

export function combineDimensions(a, b, sign = 1) {
  return a.map((v, i) => (v || 0) + sign * (b[i] || 0));
}

export function scaleDimensions(a, exp) {
  return a.map((v) => {
    const prod = (v || 0) * exp;
    return Math.abs(prod) < 1e-12 ? 0 : prod;
  });
}

export function convertUnit({ value, fromUnit, toUnit }) {
  assertFinite(value, 'value');
  const fromDef = getUnitDef(fromUnit);
  const toDef = getUnitDef(toUnit);
  if (!fromDef) {
    throw new PhysicsValidationError('UNKNOWN_UNIT', `Unknown source unit "${String(fromUnit)}"`, {
      field: 'fromUnit',
      value: fromUnit,
    });
  }
  if (!toDef) {
    throw new PhysicsValidationError('UNKNOWN_UNIT', `Unknown target unit "${String(toUnit)}"`, {
      field: 'toUnit',
      value: toUnit,
    });
  }
  if (!dimensionsEqual(fromDef.dims, toDef.dims)) {
    throw new PhysicsValidationError(
      'INCOMPATIBLE_DIMENSIONS',
      `Cannot convert ${fromUnit} ${formatDimensions(fromDef.dims)} to ${toUnit} ${formatDimensions(toDef.dims)}`,
      { field: 'units', fromUnit, toUnit },
    );
  }
  const siValue = value * fromDef.factor;
  const converted = siValue / toDef.factor;
  const factor = fromDef.factor / toDef.factor;
  return createScienceResult({
    value: {
      input: value,
      fromUnit,
      toUnit,
      converted,
      siValue,
      factor,
      dimensions: formatDimensions(fromDef.dims),
    },
    unit: toUnit,
    tier: ACCURACY_TIERS.EXACT_MODEL,
    scientificLevel: 1,
    model: 'verify-si-unit-conversion',
    validRange: 'Exact SI / IAU / WGS84 multiplicative unit scaling with dimensional verification',
    approximationNote: 'Verifies matching 5-axis dimensional basis [L, M, T, A, K] before converting.',
    sourceRef: 'SI Brochure (9th ed.) / IAU 2012 / CGPM',
    representation: REPRESENTATIONS.MEASUREMENT,
  });
}

export function listSupportedUnits() {
  return Object.entries(UNIT_DEFS).map(([symbol, meta]) => ({
    symbol,
    label: meta.label,
    dims: meta.dims,
    dimensions: formatDimensions(meta.dims),
  }));
}
