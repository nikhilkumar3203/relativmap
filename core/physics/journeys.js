/**
 * Relativistic journeys, light-time calculations, and energy-reality helpers.
 * Pure, DOM-free ES module.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import {
  assertNonNegative,
  assertPositive,
  assertFinite,
  assertRange,
  PhysicsValidationError,
} from '../errors.js';

export function createJourneysModule(constants, srModule) {
  const c = constants.c.value;
  const c2 = c * c;
  const g0 = constants.g0.value;
  const tntJ = constants.tnt_joules_per_tonne.value;
  const fiberFrac = constants.fiber_speed_fraction.value;
  const { rawOneMinusBetaFromRapidity, rawGammaMinusOneFromRapidity } = srModule._math;
  // Cancellation-free acosh(1 + x) = 2 * asinh(sqrt(x / 2)) preserving full Float64 precision at low speed (e.g. Moon 1g)
  const acoshOnePlus = (x) => (x < 1e-2 ? 2 * Math.asinh(Math.sqrt(0.5 * x)) : Math.acosh(1 + x));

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
    const arg = acoshOnePlus((accel_ms2 * halfD) / c2); // peak rapidity (cancellation-free)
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
      peakRapidity = acoshOnePlus((accel_ms2 * halfD) / c2);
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

  /**
   * Closed-form Rindler / SR trajectory sampler for cruise, brachistochrone, and 3-phase profiles.
   * Uses cancellation-free rawGammaMinusOneFromRapidity & rawOneMinusBetaFromRapidity so both
   * Moon 1g (eta ~ 2e-4) and Andromeda 1g (1-beta ~ 2.9e-13) stay exact.
   */
  function sampleJourneyTrajectory({
    mode = 'brach',
    distance_m,
    accel_ms2 = g0,
    beta = 0.5,
    maxBeta = 0.5,
    steps = 64,
    axis = 'coord',
  } = {}) {
    assertPositive(distance_m, 'distance_m');
    assertRange(steps, 4, 240, 'steps', 'OUT_OF_RANGE');
    const isProper = axis === 'proper';

    if (mode === 'cruise') {
      const cr = constantSpeedJourney(distance_m, beta).value;
      const totAxis = isProper ? cr.properTime_s : cr.coordTime_s;
      const samples = [];
      for (let i = 0; i <= steps; i += 1) {
        const frac = i / steps;
        const val = frac * totAxis;
        const t_s = i === steps ? cr.coordTime_s : isProper ? val * cr.gamma : val;
        const tau_s = i === steps ? cr.properTime_s : isProper ? val : val / cr.gamma;
        const x_m = i === steps ? distance_m : beta * c * t_s;
        samples.push({
          frac,
          x_m,
          t_s,
          tau_s,
          beta,
          oneMinusBeta: rawOneMinusBetaFromRapidity(cr.rapidity),
          gamma: cr.gamma,
          phase: 'coast',
        });
      }
      return createScienceResult({
        value: {
          mode: 'cruise',
          axis: isProper ? 'proper' : 'coord',
          distance_m,
          coordTime_s: cr.coordTime_s,
          properTime_s: cr.properTime_s,
          peakBeta: beta,
          peakOneMinusBeta: rawOneMinusBetaFromRapidity(cr.rapidity),
          peakGamma: cr.gamma,
          reachedMaxBeta: true,
          samples,
        },
        unit: 's',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        scientificLevel: 1,
        model: 'sr-journey-trajectory',
        validRange: '0 < beta < 1, flat Minkowski SR cruise',
        approximationNote: 'Uniform inertial cruise; ignores acceleration/braking phases and gravitational wells.',
        sourceRef: 'SI Definition (1983/2019)',
        representation: REPRESENTATIONS.MEASUREMENT,
      });
    }

    assertPositive(accel_ms2, 'accel_ms2');
    const info = mode === 'three-phase'
      ? threePhaseJourney({ distance_m, accel_ms2, maxBeta }).value
      : (() => {
        const b = brachistochroneJourney(distance_m, accel_ms2).value;
        const legT = b.coordTime_s / 2;
        const legTau = b.properTime_s / 2;
        return {
          ...b,
          reachedMaxBeta: false,
          phaseAccel: { distance_m: distance_m / 2, coordTime_s: legT, properTime_s: legTau },
          phaseCoast: { distance_m: 0, coordTime_s: 0, properTime_s: 0 },
          phaseDecel: { distance_m: distance_m / 2, coordTime_s: legT, properTime_s: legTau },
        };
      })();

    const tA = info.phaseAccel.coordTime_s;
    const tauA = info.phaseAccel.properTime_s;
    const dA = info.phaseAccel.distance_m;
    const tC = info.phaseCoast.coordTime_s;
    const tauC = info.phaseCoast.properTime_s;
    const totT = info.coordTime_s;
    const totTau = info.properTime_s;
    const totAxis = isProper ? totTau : totT;

    const samples = [];
    for (let i = 0; i <= steps; i += 1) {
      const frac = i / steps;
      if (i === 0) {
        samples.push({ frac: 0, x_m: 0, t_s: 0, tau_s: 0, beta: 0, oneMinusBeta: 1, gamma: 1, phase: 'accel' });
        continue;
      }
      if (i === steps) {
        samples.push({ frac: 1, x_m: distance_m, t_s: totT, tau_s: totTau, beta: 0, oneMinusBeta: 1, gamma: 1, phase: 'decel' });
        continue;
      }
      const val = frac * totAxis;
      const leg1End = isProper ? tauA : tA;
      const leg2End = isProper ? tauA + tauC : tA + tC;
      if (val <= leg1End) {
        const eta = isProper ? (accel_ms2 * val) / c : Math.asinh((accel_ms2 * val) / c);
        const t_s = isProper ? (c / accel_ms2) * Math.sinh(eta) : val;
        const tau_s = isProper ? val : (c / accel_ms2) * eta;
        const x_m = (c2 / accel_ms2) * rawGammaMinusOneFromRapidity(eta);
        samples.push({
          frac,
          x_m,
          t_s,
          tau_s,
          beta: Math.tanh(eta),
          oneMinusBeta: rawOneMinusBetaFromRapidity(eta),
          gamma: Math.cosh(eta),
          phase: 'accel',
        });
      } else if (val <= leg2End && tC > 0) {
        const u = val - leg1End;
        const dt = isProper ? u * info.peakGamma : u;
        const dtau = isProper ? u : u / info.peakGamma;
        samples.push({
          frac,
          x_m: dA + info.peakBeta * c * dt,
          t_s: tA + dt,
          tau_s: tauA + dtau,
          beta: info.peakBeta,
          oneMinusBeta: info.peakOneMinusBeta,
          gamma: info.peakGamma,
          phase: 'coast',
        });
      } else {
        const rem = Math.max(0, totAxis - val);
        const eta = isProper ? (accel_ms2 * rem) / c : Math.asinh((accel_ms2 * rem) / c);
        const tRem = isProper ? (c / accel_ms2) * Math.sinh(eta) : rem;
        const tauRem = isProper ? rem : (c / accel_ms2) * eta;
        const xRem = (c2 / accel_ms2) * rawGammaMinusOneFromRapidity(eta);
        samples.push({
          frac,
          x_m: Math.max(0, distance_m - xRem),
          t_s: Math.max(0, totT - tRem),
          tau_s: Math.max(0, totTau - tauRem),
          beta: Math.tanh(eta),
          oneMinusBeta: rawOneMinusBetaFromRapidity(eta),
          gamma: Math.cosh(eta),
          phase: 'decel',
        });
      }
    }

    return createScienceResult({
      value: {
        mode: mode === 'three-phase' ? 'three-phase' : 'brach',
        axis: isProper ? 'proper' : 'coord',
        distance_m,
        accel_ms2,
        coordTime_s: totT,
        properTime_s: totTau,
        peakRapidity: info.peakRapidity,
        peakBeta: info.peakBeta,
        peakOneMinusBeta: info.peakOneMinusBeta,
        peakGamma: info.peakGamma,
        reachedMaxBeta: info.reachedMaxBeta,
        samples,
      },
      unit: 's',
      tier: ACCURACY_TIERS.HYPOTHETICAL,
      scientificLevel: 5,
      model: 'sr-journey-trajectory',
      validRange: 'Flat Minkowski spacetime, constant proper accel a > 0, omits propellant & expansion',
      approximationNote: 'Closed-form Rindler legs with cancellation-free hyperbolic identities; playback visually compresses elapsed time.',
      sourceRef: 'Rindler hyperbolic motion (flat SR)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Generalized Twin Paradox round-trip profile supporting asymmetric outbound/inbound
   * speeds AND optional finite-acceleration smooth Rindler turnaround (decel + re-accel).
   * Tracks cumulative Earth annual pings received via exact light-cone intercept t_e = t - x/c.
   */
  function twinParadoxProfile({
    oneWayDistance_m,
    betaOut = 0.8,
    betaIn = betaOut,
    turnMode = 'instant',
    turnAccelG = 1.0,
    steps = 64,
  } = {}) {
    assertPositive(oneWayDistance_m, 'oneWayDistance_m');
    assertFinite(betaOut, 'betaOut');
    assertFinite(betaIn, 'betaIn');
    if (betaOut <= 0 || betaOut >= 1 || betaIn <= 0 || betaIn >= 1) {
      throw new PhysicsValidationError(
        betaOut >= 1 || betaIn >= 1 ? 'SUPERLUMINAL_BETA' : 'NON_POSITIVE_BETA',
        'betaOut and betaIn must satisfy 0 < beta < 1',
        { betaOut, betaIn },
      );
    }
    assertRange(steps, 4, 240, 'steps', 'OUT_OF_RANGE');

    const yrS = constants.julian_year_s?.value ?? 31557600;
    const isRindler = turnMode === 'rindler';
    let a = g0;
    if (isRindler) {
      assertPositive(turnAccelG, 'turnAccelG');
      a = turnAccelG * g0;
    }

    const etaOutWanted = Math.atanh(betaOut);
    const etaInWanted = Math.atanh(betaIn);

    let clampedToBrach = false;
    let dBrakeOut = 0;
    let dAccIn = 0;
    let etaOut = etaOutWanted;
    let etaIn = etaInWanted;

    if (isRindler) {
      const dOutNeed = (c2 / a) * rawGammaMinusOneFromRapidity(etaOutWanted);
      const dInNeed = (c2 / a) * rawGammaMinusOneFromRapidity(etaInWanted);
      if (dOutNeed > oneWayDistance_m) {
        clampedToBrach = true;
        dBrakeOut = oneWayDistance_m;
        etaOut = acoshOnePlus((a * oneWayDistance_m) / c2);
      } else {
        dBrakeOut = dOutNeed;
      }
      if (dInNeed > oneWayDistance_m) {
        clampedToBrach = true;
        dAccIn = oneWayDistance_m;
        etaIn = acoshOnePlus((a * oneWayDistance_m) / c2);
      } else {
        dAccIn = dInNeed;
      }
    }

    const betaOutEff = Math.tanh(etaOut);
    const betaInEff = Math.tanh(etaIn);
    const gammaOut = Math.cosh(etaOut);
    const gammaIn = Math.cosh(etaIn);

    const dCoastOut = Math.max(0, oneWayDistance_m - dBrakeOut);
    const dCoastIn = Math.max(0, oneWayDistance_m - dAccIn);

    const t1 = dCoastOut / (betaOutEff * c);
    const tau1 = t1 / gammaOut;
    const t2 = isRindler ? (c / a) * Math.sinh(etaOut) : 0;
    const tau2 = isRindler ? (c / a) * etaOut : 0;
    const tTurn = t1 + t2;
    const tauTurn = tau1 + tau2;

    const t3 = isRindler ? (c / a) * Math.sinh(etaIn) : 0;
    const tau3 = isRindler ? (c / a) * etaIn : 0;
    const t4 = dCoastIn / (betaInEff * c);
    const tau4 = t4 / gammaIn;

    const earthTime_s = tTurn + t3 + t4;
    const travelerTime_s = tauTurn + tau3 + tau4;
    const ageDifference_s = earthTime_s - travelerTime_s;
    const nowSliceJump_s = ((betaOutEff + betaInEff) * oneWayDistance_m) / c;
    const outboundPings = (tTurn - oneWayDistance_m / c) / yrS;
    const inboundPings = (earthTime_s - (tTurn - oneWayDistance_m / c)) / yrS;

    const evalAtCoordTime = (t) => {
      if (t <= 0) {
        return { t_s: 0, x_m: 0, tau_s: 0, betaSigned: betaOutEff, gamma: gammaOut, phase: 'outbound' };
      }
      if (t >= earthTime_s) {
        return { t_s: earthTime_s, x_m: 0, tau_s: travelerTime_s, betaSigned: -betaInEff, gamma: gammaIn, phase: 'inbound' };
      }
      if (t <= t1) {
        const x = betaOutEff * c * t;
        return { t_s: t, x_m: x, tau_s: t / gammaOut, betaSigned: betaOutEff, gamma: gammaOut, phase: 'outbound' };
      }
      if (isRindler && t <= tTurn) {
        const remT = tTurn - t;
        const eta = Math.asinh((a * remT) / c);
        const xRem = (c2 / a) * rawGammaMinusOneFromRapidity(eta);
        const tauRem = (c / a) * eta;
        return {
          t_s: t,
          x_m: oneWayDistance_m - xRem,
          tau_s: tauTurn - tauRem,
          betaSigned: Math.tanh(eta),
          gamma: Math.cosh(eta),
          phase: 'turnaround',
        };
      }
      if (isRindler && t <= tTurn + t3) {
        const dt = t - tTurn;
        const eta = Math.asinh((a * dt) / c);
        const dx = (c2 / a) * rawGammaMinusOneFromRapidity(eta);
        return {
          t_s: t,
          x_m: oneWayDistance_m - dx,
          tau_s: tauTurn + (c / a) * eta,
          betaSigned: -Math.tanh(eta),
          gamma: Math.cosh(eta),
          phase: 'turnaround',
        };
      }
      const dt = t - (tTurn + t3);
      const x = Math.max(0, dCoastIn - betaInEff * c * dt);
      return {
        t_s: t,
        x_m: x,
        tau_s: tauTurn + tau3 + dt / gammaIn,
        betaSigned: -betaInEff,
        gamma: gammaIn,
        phase: 'inbound',
      };
    };

    const samples = [];
    for (let i = 0; i <= steps; i += 1) {
      const frac = i / steps;
      const st = evalAtCoordTime(frac * earthTime_s);
      const tEarthNow_s = st.t_s - (st.betaSigned * st.x_m) / c;
      const earthPingsRec = Math.max(0, (st.t_s - st.x_m / c) / yrS);
      samples.push({
        frac,
        ...st,
        tEarthNow_s,
        earthPingsRec,
      });
    }

    return createScienceResult({
      value: {
        oneWayDistance_m,
        turnMode: isRindler ? 'rindler' : 'instant',
        turnAccelG: isRindler ? turnAccelG : null,
        clampedToBrach,
        betaOut: betaOutEff,
        betaIn: betaInEff,
        gammaOut,
        gammaIn,
        earthTime_s,
        travelerTime_s,
        ageDifference_s,
        tTurn_s: tTurn,
        tauTurn_s: tauTurn,
        nowSliceJump_s,
        outboundPings,
        inboundPings,
        totalPings: earthTime_s / yrS,
        samples,
      },
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: isRindler ? 'sr-twin-paradox-rindler' : 'sr-twin-paradox-ideal-turnaround',
      validRange: '0 < betaOut, betaIn < 1, flat Minkowski spacetime',
      approximationNote: isRindler
        ? 'Smooth hyperbolic Rindler turnaround decelerates at -a to apex D and re-accelerates inward; omits propellant and gravity.'
        : 'Asymmetric instant turnaround idealization; proper-time deficit reflects inertial frame switch across 2-leg worldline.',
      sourceRef: 'Taylor & Wheeler Spacetime Physics / Rindler Hyperbolic Motion',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    constantSpeedJourney,
    brachistochroneJourney,
    threePhaseJourney,
    sampleJourneyTrajectory,
    twinParadoxRoundTrip,
    twinParadoxProfile,
    lightTravelTime,
    fiberTravelTime,
    energyEquivalency,
    relativisticRocketRatio,
  });
}
