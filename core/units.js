/**
 * Pure SI unit conversion and display formatting helpers.
 * Zero DOM or Node dependencies.
 */

import { assertFinite } from './errors.js';

export const degToRad = (deg) => assertFinite(deg, 'deg') * (Math.PI / 180);
export const radToDeg = (rad) => assertFinite(rad, 'rad') * (180 / Math.PI);
export const radToArcsec = (rad, arcsecPerRad = 206264.80624709636) =>
  assertFinite(rad, 'rad') * arcsecPerRad;

export const kmToM = (km) => assertFinite(km, 'km') * 1e3;
export const mToKm = (m) => assertFinite(m, 'm') * 1e-3;
export const sToMs = (s) => assertFinite(s, 's') * 1e3;
export const sToUs = (s) => assertFinite(s, 's') * 1e6;
export const sToNs = (s) => assertFinite(s, 's') * 1e9;
export const sToDays = (s, dayS = 86400) => assertFinite(s, 's') / dayS;
export const sToYears = (s, yearS = 31557600) => assertFinite(s, 's') / yearS;

export const fractionalToUsPerDay = (frac, dayS = 86400) =>
  assertFinite(frac, 'frac') * dayS * 1e6;
export const fractionalToNsPerDay = (frac, dayS = 86400) =>
  assertFinite(frac, 'frac') * dayS * 1e9;

export function formatDuration(seconds, { julianYearS = 31557600, dayS = 86400 } = {}) {
  assertFinite(seconds, 'seconds');
  const sign = seconds < 0 ? '-' : '';
  const abs = Math.abs(seconds);
  if (abs === 0) return '0 s';
  if (abs < 1e-9) return `${sign}${(abs * 1e12).toFixed(2)} ps`;
  if (abs < 1e-6) return `${sign}${(abs * 1e9).toFixed(2)} ns`;
  if (abs < 1e-3) return `${sign}${(abs * 1e6).toFixed(2)} us`;
  if (abs < 1) return `${sign}${(abs * 1e3).toFixed(2)} ms`;
  if (abs < 120) return `${sign}${abs.toFixed(2)} s`;
  if (abs < 7200) return `${sign}${(abs / 60).toFixed(2)} min`;
  if (abs < dayS * 2) return `${sign}${(abs / 3600).toFixed(2)} hr`;
  if (abs < julianYearS) return `${sign}${(abs / dayS).toFixed(2)} d`;
  return `${sign}${(abs / julianYearS).toFixed(3)} yr`;
}

export function formatDistance(meters, { auM = 149597870700, lyM = 9460730472580800 } = {}) {
  assertFinite(meters, 'meters');
  const sign = meters < 0 ? '-' : '';
  const abs = Math.abs(meters);
  if (abs === 0) return '0 m';
  if (abs < 1e-2) return `${sign}${(abs * 1e3).toFixed(3)} mm`;
  if (abs < 1e3) return `${sign}${abs.toFixed(2)} m`;
  if (abs < 0.05 * auM) return `${sign}${(abs / 1e3).toFixed(2)} km`;
  if (abs < 0.2 * lyM) return `${sign}${(abs / auM).toFixed(3)} AU`;
  if (abs < 1e6 * lyM) return `${sign}${(abs / lyM).toFixed(3)} ly`;
  return `${sign}${(abs / (1e6 * lyM)).toFixed(3)} Mly`;
}

/**
 * Formats beta cleanly without falsely rounding ultra-relativistic speeds to "1.0000c".
 */
export function formatBetaFromRapidity(eta) {
  assertFinite(eta, 'eta');
  const sign = eta < 0 ? '-' : '';
  const absEta = Math.abs(eta);
  const expNeg2 = Math.exp(-2 * absEta);
  const oneMinusBeta = (2 * expNeg2) / (1 + expNeg2);
  if (oneMinusBeta < 1e-6) {
    return `${sign}(1 - ${oneMinusBeta.toExponential(2)})c`;
  }
  const beta = Math.tanh(absEta);
  return `${sign}${beta.toFixed(6)}c`;
}
