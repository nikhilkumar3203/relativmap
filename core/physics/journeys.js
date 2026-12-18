/**
 * Relativistic journeys, light-time calculations, and energy-reality helpers.
 * Pure, DOM-free ES module.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import {
  assertNonNegative,
  assertPositive,
  assertFinite,
  PhysicsValidationError,
} from '../errors.js';

export function createJourneysModule(constants, srModule) {
  const c = constants.c.value;
  const c2 = c * c;
  const g0 = constants.g0.value;
  const tntJ = constants.tnt_joules_per_tonne.value;
  const fiberFrac = constants.fiber_speed_fraction.value;
  const { rawOneMinusBetaFromRapidity, rawGammaMinusOneFromRapidity } = srModule._math;

  function constantSpeedJourney(distance_m, beta) {
    assertNonNegative(distance_m, 'distance_m');
    assertFinite(beta, 'beta');
    if (beta <= 0 || beta >= 1) {
      throw new PhysicsValidationError(
        beta >= 1 ? 'SUPERLUMINAL_BETA' : 'NON_POSITIVE_BETA',
        `beta must satisfy 0 < beta < 1 (received ${beta})`,
        { field: 'beta', value: beta, constraint: '(0, 1)' },
      );
    }
    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    const coordTime_s = distance_m / (beta * c);
    const properTime_s = coordTime_s / gamma;

    return createScienceResult({
      value: {
        coordTime_s,
        properTime_s,
        contractedDistance_m: distance_m / gamma,
        gamma,
        rapidity: eta,
      },
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-constant-speed-journey',
      validRange: '0 < beta < 1, flat spacetime, ignores acceleration phases',
      approximationNote: 'One-way inertial cruise neglecting launch/braking acceleration and gravity.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Symmetric accelerate-half, decelerate-half relativistic brachistochrone.
   * Uses hyperbolic rapidity so peakOneMinusBeta never collapses to 0 prematurely.
   */
  function brachistochroneJourney(distance_m, accel_ms2 = g0) {
    assertPositive(distance_m, 'distance_m');
    assertPositive(accel_ms2, 'accel_ms2');

    const halfD = distance_m / 2;
    const arg = Math.acosh(1 + (accel_ms2 * halfD) / c2); // peak rapidity
    const properTime_s = (2 * c / accel_ms2) * arg;
    const coordTime_s = (2 * c / accel_ms2) * Math.sinh(arg);
    const peakGamma = Math.cosh(arg);
    const peakBeta = Math.tanh(arg);
    const peakOneMinusBeta = rawOneMinusBetaFromRapidity(arg);
    const peakKineticEnergyPerKg_J = rawGammaMinusOneFromRapidity(arg) * c2;

    return createScienceResult({
      value: {
        coordTime_s,
        properTime_s,
        peakRapidity: arg,
        peakGamma,
        peakBeta,
        peakOneMinusBeta,
        peakKineticEnergyPerKg_J,
      },
      unit: 's',
      tier: ACCURACY_TIERS.HYPOTHETICAL,
      model: 'sr-brachistochrone-constant-proper-accel',
      validRange: 'Flat spacetime, sustained proper acceleration, omits propellant & dust drag',
      approximationNote: 'Exact kinematics of ideal constant-a flip-and-burn; omits propulsion mass ratio, interstellar dust impact, and cosmic expansion at Mly scales.',
      sourceRef: 'Rindler hyperbolic motion (flat SR)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function twinParadoxRoundTrip(oneWayDistance_m, beta) {
    assertPositive(oneWayDistance_m, 'oneWayDistance_m');
    assertFinite(beta, 'beta');
    if (beta <= 0 || beta >= 1) {
      throw new PhysicsValidationError(
        beta >= 1 ? 'SUPERLUMINAL_BETA' : 'NON_POSITIVE_BETA',
        `beta must satisfy 0 < beta < 1 (received ${beta})`,
        { field: 'beta', value: beta, constraint: '(0, 1)' },
      );
    }
    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    const earthTime_s = (2 * oneWayDistance_m) / (beta * c);
    const travelerTime_s = earthTime_s / gamma;

    return createScienceResult({
      value: {
        earthTime_s,
        travelerTime_s,
        ageDifference_s: earthTime_s - travelerTime_s,
        gamma,
        rapidity: eta,
      },
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-twin-paradox-ideal-turnaround',
      validRange: '0 < beta < 1, flat Minkowski spacetime, instantaneous turnaround',
      approximationNote: 'Instant turnaround idealization; proper-time difference equals Minkowski worldline length gap.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function lightTravelTime(distance_m) {
    assertNonNegative(distance_m, 'distance_m');
    return createScienceResult({
      value: distance_m / c,
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-vacuum-light-time',
      validRange: 'Vacuum, flat spacetime',
      approximationNote: 'Omits Shapiro gravitational path delay and medium refractive index.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function fiberTravelTime(distance_m, speedFraction = fiberFrac) {
    assertNonNegative(distance_m, 'distance_m');
    assertFinite(speedFraction, 'speedFraction');
    if (speedFraction <= 0 || speedFraction > 1) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `speedFraction must be in (0, 1] (received ${speedFraction})`,
        { field: 'speedFraction', value: speedFraction, constraint: '(0, 1]' },
      );
    }
    return createScienceResult({
      value: distance_m / (speedFraction * c),
      unit: 's',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'telecom-silica-fiber-latency',
      validRange: 'Nominal silica fiber (~0.67c), excludes router switching & slack',
      approximationNote: 'Nominal propagation speed only; real submarine cables add routing detour and repeater latency.',
      sourceRef: 'Nominal silica fiber refractive index (~1.49)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function energyEquivalency(energy_J) {
    assertNonNegative(energy_J, 'energy_J');
    return createScienceResult({
      value: {
        energy_J,
        massEquivalent_kg: energy_J / c2,
        tonnesTNT: energy_J / tntJ,
      },
      unit: 'J',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'physics-energy-equivalency',
      validRange: 'E >= 0',
      approximationNote: 'Uses exact E/c^2 mass-energy equivalence and NIST conventional tonne TNT (4.184e9 J).',
      sourceRef: 'NIST conventional TNT equivalent / SI',
      representation: REPRESENTATIONS.REFERENCE,
    });
  }

  /**
   * Exact Special-Relativistic Ackeret rocket mass ratio M0 / Mf = exp(Delta_eta / beta_exhaust).
   * Keeps finite log10MassRatio even when chemical/ion drives exceed Float64 exp() limits.
   */
  function relativisticRocketRatio(totalDeltaEta, exhaustSpeed_ms = c) {
    assertNonNegative(totalDeltaEta, 'totalDeltaEta');
    assertPositive(exhaustSpeed_ms, 'exhaustSpeed_ms');
    if (exhaustSpeed_ms > c) {
      throw new PhysicsValidationError(
        'SUPERLUMINAL_EXHAUST',
        `exhaustSpeed_ms must satisfy 0 < v_exhaust <= c (received ${exhaustSpeed_ms})`,
        { field: 'exhaustSpeed_ms', value: exhaustSpeed_ms, max: c },
      );
    }

    const betaExhaust = exhaustSpeed_ms / c;
    const lnMassRatio = totalDeltaEta / betaExhaust;
    const log10MassRatio = lnMassRatio / Math.LN10;
    const massRatio = log10MassRatio <= 15 ? Math.exp(lnMassRatio) : null;
    const propellantFraction =
      lnMassRatio < 1e-7
        ? -Math.expm1(-lnMassRatio)
        : lnMassRatio <= 36
          ? 1 - Math.exp(-lnMassRatio)
          : 1;

    return createScienceResult({
      value: {
        totalDeltaEta,
        exhaustSpeed_ms,
        betaExhaust,
        lnMassRatio,
        log10MassRatio,
        massRatio,
        propellantFraction,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-ackeret-rocket-mass-ratio',
      validRange: '0 < v_exhaust <= c, ideal single-stage zero-loss reaction drive in flat SR',
      approximationNote: 'Assumes 100% exhaust conversion efficiency, zero dry-tank penalty, and zero interstellar drag.',
      sourceRef: 'Ackeret (1946), Helv. Phys. Acta 19, 103',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * 3-phase relativistic journey: Accelerate (proper accel a) -> Coast (maxBeta) -> Decelerate (a).
   * Automatically degrades to a symmetric triangle brachistochrone when distance < 2 * d_accel.
   */
  function threePhaseJourney({ distance_m, accel_ms2 = g0, maxBeta = 0.5 }) {
    assertPositive(distance_m, 'distance_m');
    assertPositive(accel_ms2, 'accel_ms2');
    assertFinite(maxBeta, 'maxBeta');
    if (maxBeta <= 0 || maxBeta >= 1) {
      throw new PhysicsValidationError(
        maxBeta >= 1 ? 'SUPERLUMINAL_BETA' : 'NON_POSITIVE_BETA',
        `maxBeta must satisfy 0 < maxBeta < 1 (received ${maxBeta})`,
        { field: 'maxBeta', value: maxBeta, constraint: '(0, 1)' },
      );
    }

    const etaMax = Math.atanh(maxBeta);
    const gammaMinusOneMax = rawGammaMinusOneFromRapidity(etaMax);
    const dAccel = (c2 / accel_ms2) * gammaMinusOneMax;

    let reachedMaxBeta;
    let peakRapidity;
    let peakGamma;
    let peakBeta;
    let peakOneMinusBeta;
    let peakKineticEnergyPerKg_J;
    let phaseAccel;
    let phaseCoast;
    let phaseDecel;

    if (2 * dAccel >= distance_m) {
      reachedMaxBeta = false;
      const halfD = distance_m / 2;
      peakRapidity = Math.acosh(1 + (accel_ms2 * halfD) / c2);
      peakGamma = Math.cosh(peakRapidity);
      peakBeta = Math.tanh(peakRapidity);
      peakOneMinusBeta = rawOneMinusBetaFromRapidity(peakRapidity);
      peakKineticEnergyPerKg_J = rawGammaMinusOneFromRapidity(peakRapidity) * c2;
      const tauLeg = (c / accel_ms2) * peakRapidity;
      const tLeg = (c / accel_ms2) * Math.sinh(peakRapidity);
      phaseAccel = { distance_m: halfD, coordTime_s: tLeg, properTime_s: tauLeg };
      phaseCoast = { distance_m: 0, coordTime_s: 0, properTime_s: 0 };
      phaseDecel = { distance_m: halfD, coordTime_s: tLeg, properTime_s: tauLeg };
    } else {
      reachedMaxBeta = true;
      peakRapidity = etaMax;
      peakGamma = Math.cosh(etaMax);
      peakBeta = maxBeta;
      peakOneMinusBeta = rawOneMinusBetaFromRapidity(etaMax);
      peakKineticEnergyPerKg_J = gammaMinusOneMax * c2;
      const tauLeg = (c / accel_ms2) * etaMax;
      const tLeg = (c / accel_ms2) * Math.sinh(etaMax);
      const dCoast = distance_m - 2 * dAccel;
      const tCoast = dCoast / (maxBeta * c);
      const tauCoast = tCoast / peakGamma;
      phaseAccel = { distance_m: dAccel, coordTime_s: tLeg, properTime_s: tauLeg };
      phaseCoast = { distance_m: dCoast, coordTime_s: tCoast, properTime_s: tauCoast };
      phaseDecel = { distance_m: dAccel, coordTime_s: tLeg, properTime_s: tauLeg };
    }

    const coordTime_s = phaseAccel.coordTime_s + phaseCoast.coordTime_s + phaseDecel.coordTime_s;
    const properTime_s = phaseAccel.properTime_s + phaseCoast.properTime_s + phaseDecel.properTime_s;
    const totalDeltaEta = 2 * peakRapidity;

    return createScienceResult({
      value: {
        distance_m,
        accel_ms2,
        maxBetaCap: maxBeta,
        reachedMaxBeta,
        coordTime_s,
        properTime_s,
        peakRapidity,
        peakGamma,
        peakBeta,
        peakOneMinusBeta,
        totalDeltaEta,
        peakKineticEnergyPerKg_J,
        phaseAccel,
        phaseCoast,
        phaseDecel,
      },
      unit: 's',
      tier: ACCURACY_TIERS.HYPOTHETICAL,
      scientificLevel: 5,
      model: 'sr-three-phase-journey',
      validRange: '0 < maxBeta < 1, positive proper acceleration, flat SR spacetime',
      approximationNote: 'Idealized accel -> constant-cruise -> brake kinematics; omits propellant staging, dust drag, and cosmic expansion.',
      sourceRef: 'Rindler hyperbolic motion + flat SR cruise leg',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    constantSpeedJourney,
    brachistochroneJourney,
    threePhaseJourney,
    twinParadoxRoundTrip,
    lightTravelTime,
    fiberTravelTime,
    energyEquivalency,
    relativisticRocketRatio,
  });
}
