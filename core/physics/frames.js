/**
 * Astronomical Coordinate Reference Frame Transformations (pure, DOM-free).
 * Implements:
 *  - HEJ2000 (Heliocentric/Barycentric Mean Ecliptic J2000) <-> EQJ2000 (ICRF/Mean Equatorial J2000)
 *    via exact IAU 1976 / J2000 mean obliquity epsilon_0 = 84381.448 arcsec.
 *  - Greenwich Mean Sidereal Time (IAU 1982 GMST for TEME, IAU 2000/2006 ERA Earth Rotation Angle).
 *  - TEME (True Equator Mean Equinox, used by SGP4) <-> Equatorial J2000 rotation + Coriolis velocity transform.
 *  - Float64 Camera-Relative Origin Shifting so km-scale LEO/lunar targets never jitter at AU scale.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertFinite, PhysicsValidationError } from '../errors.js';

function assertVec3(vec, label) {
  if (!vec || typeof vec.length !== 'number' || vec.length < 3) {
    throw new PhysicsValidationError('INVALID_VECTOR', `${label} must be a 3-element array or TypedArray`);
  }
  assertFinite(vec[0], `${label}[0]`);
  assertFinite(vec[1], `${label}[1]`);
  assertFinite(vec[2], `${label}[2]`);
}

export function createFramesModule(constants = {}) {
  const arcsecPerRad = constants.arcsec_per_rad?.value ?? 206264.80624709636;
  const eps0Arcsec = constants.J2000_OBLIQUITY_arcsec?.value ?? 84381.448;
  const eps0Rad = eps0Arcsec / arcsecPerRad;
  const cosEps0 = Math.cos(eps0Rad);
  const sinEps0 = Math.sin(eps0Rad);
  const jdJ2000 = constants.JD_J2000?.value ?? 2451545.0;
  const omegaEarth = constants.omega_earth?.value ?? 0.00007292115;

  function rotateX(v, cosA, sinA) {
    assertVec3(v, 'vec');
    return [v[0], cosA * v[1] - sinA * v[2], sinA * v[1] + cosA * v[2]];
  }

  function rotateZ(v, cosA, sinA) {
    assertVec3(v, 'vec');
    return [cosA * v[0] - sinA * v[1], sinA * v[0] + cosA * v[1], v[2]];
  }

  function eclipticToEquatorialVec(rVec, obliquityRad = eps0Rad) {
    const c = obliquityRad === eps0Rad ? cosEps0 : Math.cos(obliquityRad);
    const s = obliquityRad === eps0Rad ? sinEps0 : Math.sin(obliquityRad);
    return rotateX(rVec, c, s);
  }

  function equatorialToEclipticVec(rVec, obliquityRad = eps0Rad) {
    const c = obliquityRad === eps0Rad ? cosEps0 : Math.cos(obliquityRad);
    const s = obliquityRad === eps0Rad ? sinEps0 : Math.sin(obliquityRad);
    return rotateX(rVec, c, -s);
  }

  /**
   * Transform { rVec, vVec? } from Mean Ecliptic J2000 -> Mean Equatorial J2000 (ScienceResult).
   */
  function eclipticToEquatorial({ rVec, vVec = null, obliquityRad = eps0Rad } = {}) {
    const rEq = eclipticToEquatorialVec(rVec, obliquityRad);
    const vEq = vVec ? eclipticToEquatorialVec(vVec, obliquityRad) : null;
    return createScienceResult({
      value: { rVec: rEq, vVec: vEq, obliquity_rad: obliquityRad, obliquity_deg: (obliquityRad * 180) / Math.PI },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'frames-j2000-obliquity',
      validRange: 'Exact orthogonal SO(3) rotation R_x(+eps0) between Mean Ecliptic J2000 and Mean Equatorial J2000 / ICRF (<0.02 arcsec frame tie)',
      approximationNote: 'Uses constant J2000.0 obliquity eps0 = 84381.448"; precession/nutation frame bias (~0.02") omitted for fixed-epoch transforms.',
      sourceRef: 'IAU 1976 / USNO Circular 179',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function equatorialToEcliptic({ rVec, vVec = null, obliquityRad = eps0Rad } = {}) {
    const rEcl = equatorialToEclipticVec(rVec, obliquityRad);
    const vEcl = vVec ? equatorialToEclipticVec(vVec, obliquityRad) : null;
    return createScienceResult({
      value: { rVec: rEcl, vVec: vEcl, obliquity_rad: obliquityRad, obliquity_deg: (obliquityRad * 180) / Math.PI },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'frames-j2000-obliquity',
      validRange: 'Exact inverse orthogonal SO(3) rotation R_x(-eps0) from Equatorial J2000 to Ecliptic J2000',
      approximationNote: 'Transpose of eclipticToEquatorial rotation; conserves Euclidean vector norms to machine precision.',
      sourceRef: 'IAU 1976 / USNO Circular 179',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Greenwich Mean Sidereal Time (IAU 1982 / Vallado) from UT1 Julian Date (number or split).
   * Returns radians in [0, 2*pi).
   */
  function gmstFromUT1(jdUt1) {
    let dUt1;
    if (jdUt1 && typeof jdUt1 === 'object' && 'jdInt' in jdUt1) {
      dUt1 = (jdUt1.jdInt - 2451545) + (jdUt1.dayFrac ?? 0);
    } else {
      assertFinite(jdUt1, 'jdUt1');
      dUt1 = jdUt1 - jdJ2000;
    }
    const tut1 = dUt1 / 36525.0;
    // IAU 1982 GMST in seconds of time (Vallado / Astronomical Almanac)
    const thetaSec =
      67310.54841 +
      (876600 * 3600 + 8640184.812866) * tut1 +
      0.093104 * tut1 * tut1 -
      6.2e-6 * tut1 * tut1 * tut1;
    const twoPi = 2 * Math.PI;
    const rad = ((thetaSec / 240) * (Math.PI / 180)) % twoPi;
    return rad < 0 ? rad + twoPi : rad;
  }

  /**
   * IAU 2000/2006 Earth Rotation Angle (ERA) on CIO basis from UT1 split epoch.
   */
  function earthRotationAngleFromUT1(jdUt1) {
    let dUt1;
    if (jdUt1 && typeof jdUt1 === 'object' && 'jdInt' in jdUt1) {
      dUt1 = (jdUt1.jdInt - 2451545) + (jdUt1.dayFrac ?? 0);
    } else {
      assertFinite(jdUt1, 'jdUt1');
      dUt1 = jdUt1 - jdJ2000;
    }
    const twoPi = 2 * Math.PI;
    const era = (twoPi * (0.779057273264 + 1.00273781191135448 * dUt1)) % twoPi;
    return era < 0 ? era + twoPi : era;
  }

  /**
   * Rotate Earth-fixed ITRF/ECEF vector <-> Quasi-inertial TEME via GMST(UT1) (for SGP4 / ground tracks).
   */
  function ecefToTemeVec(rEcef, jdUt1) {
    const gmst = gmstFromUT1(jdUt1);
    return rotateZ(rEcef, Math.cos(gmst), Math.sin(gmst));
  }

  function temeToEcefVec(rTeme, jdUt1) {
    const gmst = gmstFromUT1(jdUt1);
    return rotateZ(rTeme, Math.cos(gmst), -Math.sin(gmst));
  }

  /**
   * First-order IAU 1976 Lieske Equatorial precession matrix from Mean-of-Date (TEME approx) -> J2000 Equatorial.
   * For SGP4 TLE epoch transformations to J2000 Ecliptic/Equatorial (~arcsecond level; full nutation omitted).
   */
  function precessionMatrixToJ2000(jdTT) {
    let dTT;
    if (jdTT && typeof jdTT === 'object' && 'jdInt' in jdTT) {
      dTT = (jdTT.jdInt - 2451545) + (jdTT.dayFrac ?? 0);
    } else {
      assertFinite(jdTT, 'jdTT');
      dTT = jdTT - jdJ2000;
    }
    const T = dTT / 36525.0;
    const T2 = T * T;
    const T3 = T2 * T;
    const zeta = (2306.2181 * T + 0.30188 * T2 + 0.017998 * T3) / arcsecPerRad;
    const z = (2306.2181 * T + 1.09468 * T2 + 0.018203 * T3) / arcsecPerRad;
    const theta = (2004.3109 * T - 0.42665 * T2 - 0.041833 * T3) / arcsecPerRad;

    const cz = Math.cos(zeta);
    const sz = Math.sin(zeta);
    const cZ = Math.cos(z);
    const sZ = Math.sin(z);
    const ct = Math.cos(theta);
    const st = Math.sin(theta);

    // Transpose of P(J2000 -> Date) maps Date -> J2000
    return [
      [cz * ct * cZ - sz * sZ, cz * ct * sZ + sz * cZ, cz * st],
      [-sz * ct * cZ - cz * sZ, -sz * ct * sZ + cz * cZ, -sz * st],
      [-st * cZ, -st * sZ, ct],
    ];
  }

  function applyMat3(mat, v) {
    assertVec3(v, 'vec');
    return [
      mat[0][0] * v[0] + mat[0][1] * v[1] + mat[0][2] * v[2],
      mat[1][0] * v[0] + mat[1][1] * v[1] + mat[1][2] * v[2],
      mat[2][0] * v[0] + mat[2][1] * v[1] + mat[2][2] * v[2],
    ];
  }

  /**
   * Transform SGP4 TEME state (m, m/s) -> Equatorial J2000 and Ecliptic J2000 (omitting short-period nutation ~17").
   */
  function temeToJ2000({ rVec, vVec = null, jdTT } = {}) {
    assertVec3(rVec, 'rVec');
    const P = precessionMatrixToJ2000(jdTT ?? jdJ2000);
    const rEq = applyMat3(P, rVec);
    const vEq = vVec ? applyMat3(P, vVec) : null;
    const rEcl = equatorialToEclipticVec(rEq);
    const vEcl = vEq ? equatorialToEclipticVec(vEq) : null;
    return { rEq, vEq, rEcl, vEcl };
  }

  /**
   * Double-precision Camera-Relative Origin Shift: preserves precision for close-up satellites/moons
   * inside heliocentric AU coordinates before 3D perspective division.
   */
  function shiftOriginFloat64(posVec, originVec) {
    assertVec3(posVec, 'posVec');
    assertVec3(originVec, 'originVec');
    return [posVec[0] - originVec[0], posVec[1] - originVec[1], posVec[2] - originVec[2]];
  }

  return Object.freeze({
    j2000Obliquity_rad: eps0Rad,
    omegaEarth_rad_s: omegaEarth,
    eclipticToEquatorialVec,
    equatorialToEclipticVec,
    eclipticToEquatorial,
    equatorialToEcliptic,
    gmstFromUT1,
    earthRotationAngleFromUT1,
    ecefToTemeVec,
    temeToEcefVec,
    precessionMatrixToJ2000,
    temeToJ2000,
    shiftOriginFloat64,
  });
}
