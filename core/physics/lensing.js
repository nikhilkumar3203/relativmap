/**
 * Weak-field point-mass gravitational lensing & Beloborodov (2002)
 * neutron-star light bending module (pure, DOM-free).
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import {
  assertFinite,
  assertNonNegative,
  assertPositive,
  assertRange,
  PhysicsValidationError,
} from '../errors.js';

export function createLensingModule(constants) {
  const c = constants.c.value;
  const c2 = c * c;
  const arcsecPerRad = constants.arcsec_per_rad.value;

  function einsteinRadiusArcsec({ gm_m3s2, dLens_m, dSource_m }) {
    assertPositive(gm_m3s2, 'gm_m3s2');
    assertPositive(dLens_m, 'dLens_m');
    assertPositive(dSource_m, 'dSource_m');
    if (dSource_m <= dLens_m) {
      throw new PhysicsValidationError(
        'INVALID_LENS_GEOMETRY',
        'dSource_m must exceed dLens_m',
        { field: 'dSource_m', value: dSource_m, min: dLens_m },
      );
    }
    const dLS = dSource_m - dLens_m;
    const thetaE_rad = Math.sqrt(((4 * gm_m3s2) / c2) * (dLS / (dLens_m * dSource_m)));
    return createScienceResult({
      value: { thetaE_rad, thetaE_arcsec: thetaE_rad * arcsecPerRad },
      unit: 'arcsec',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-thin-lens-einstein-radius',
      validRange: 'Thin point-mass lens, small deflection angles',
      approximationNote: 'Standard small-angle cosmological/galactic point-mass Einstein radius.',
      sourceRef: 'Einstein (1936); thin-lens GR',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Solve point-mass lens images theta_+ and theta_- in units of thetaE.
   * betaNorm >= 0 is dimensionless source offset (beta / thetaE).
   */
  function pointMassImages(betaNorm, thetaE = 1) {
    assertNonNegative(betaNorm, 'betaNorm');
    assertPositive(thetaE, 'thetaE');
    const beta = betaNorm * thetaE;
    const root = Math.sqrt(beta * beta + 4 * thetaE * thetaE);
    const thetaPlus = 0.5 * (beta + root);
    const thetaMinus = 0.5 * (beta - root);
    const u = betaNorm;
    let magPlus = Infinity;
    let magMinus = Infinity;
    let totalMag = Infinity;
    if (u > 1e-6) {
      const term = (u * u + 2) / (u * Math.sqrt(u * u + 4));
      magPlus = 0.5 * (term + 1);
      magMinus = 0.5 * (term - 1);
      totalMag = term;
    }

    return createScienceResult({
      value: {
        thetaPlus,
        thetaMinus,
        isEinsteinRing: u < 0.02,
        magnificationPlus: Number.isFinite(magPlus) ? magPlus : 999,
        magnificationMinus: Number.isFinite(magMinus) ? magMinus : 999,
        totalMagnification: Number.isFinite(totalMag) ? totalMag : 999,
      },
      unit: 'thetaE',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-point-mass-thin-lens-images',
      validRange: 'Small deflection angle around point mass (magnification capped visually at 999 as u -> 0)',
      approximationNote: 'Infinite point-source magnification at u = 0 is regulated by finite source size in nature.',
      sourceRef: 'Thin-lens equation (beta = theta - thetaE^2 / theta)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Inverse lens ray map: given image-plane offset (tx, ty), return unlensed source (bx, by).
   */
  function inverseLensMap(tx, ty, thetaE = 1, softening = 0.02) {
    assertFinite(tx, 'tx');
    assertFinite(ty, 'ty');
    assertPositive(thetaE, 'thetaE');
    const r2 = tx * tx + ty * ty + softening * softening;
    const scale = 1 - (thetaE * thetaE) / r2;
    return { bx: tx * scale, by: ty * scale };
  }

  /**
   * Beloborodov (2002) analytical light-bending approximation for compact stars:
   *   1 - cos(alpha) = (1 - cos(psi)) * (1 - r_s / R)
   * Returns maximum visible polar angle psi_max and visible fraction of total surface area.
   */
  function neutronStarSurfaceVisibility(radius_m, rs_m) {
    assertPositive(radius_m, 'radius_m');
    assertPositive(rs_m, 'rs_m');
    const compactness = rs_m / radius_m;
    assertRange(compactness, 0.001, 0.499, 'r_s/R', 'COMPACTNESS_OUT_OF_RANGE');
    const cosPsiMax = -compactness / (1 - compactness);
    const psiMax_rad = Math.acos(Math.max(-1, Math.min(1, cosPsiMax)));
    const psiMax_deg = (psiMax_rad * 180) / Math.PI;
    const visibleFraction = (1 - cosPsiMax) / 2;

    return createScienceResult({
      value: {
        compactness,
        psiMax_deg,
        visibleFraction,
        extraHorizonDeg: psiMax_deg - 90,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-beloborodov-2002-bending',
      validRange: 'Static Schwarzschild star with r_s / R < 0.5 (accuracy ~1% for typical neutron stars)',
      approximationNote: 'Analytical light-bending law 1 - cos(a) = (1 - cos(psi))*(1 - u); ignores rapid oblate spin.',
      sourceRef: 'Beloborodov (2002), ApJ 566, L85',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  return Object.freeze({
    einsteinRadiusArcsec,
    pointMassImages,
    inverseLensMap,
    neutronStarSurfaceVisibility,
  });
}
