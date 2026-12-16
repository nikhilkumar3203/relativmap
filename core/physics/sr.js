/**
 * Special Relativity physics engine module (pure, DOM-free).
 * Uses rapidity (eta = artanh(beta)) internally to eliminate Float64
 * cancellation both near beta = 0 and near beta -> 1.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import {
  assertFinite,
  assertNonNegative,
  assertPositive,
  PhysicsValidationError,
} from '../errors.js';

const MAX_SAFE_RAPIDITY = 20; // cosh(20) ~ 2.4e8; keeps Float64 well below overflow

export function createSrModule(constants) {
  const c = constants.c.value;
  const c2 = c * c;
  const defaultMuonTau0 = constants.muon_proper_lifetime_s.value;

  function assertSignedBeta(beta, field = 'beta') {
    assertFinite(beta, field);
    if (Math.abs(beta) >= 1) {
      throw new PhysicsValidationError(
        'SUPERLUMINAL_BETA',
        `${field} must satisfy |${field}| < 1 for massive particles/frames (received ${beta})`,
        { field, value: beta, constraint: '(-1, 1)' },
      );
    }
    return beta;
  }

  function assertSpeedBeta(beta, field = 'beta') {
    assertFinite(beta, field);
    if (beta < 0) {
      throw new PhysicsValidationError(
        'NEGATIVE_BETA',
        `${field} must be >= 0 (received ${beta})`,
        { field, value: beta, constraint: '[0, 1)' },
      );
    }
    if (beta >= 1) {
      throw new PhysicsValidationError(
        'SUPERLUMINAL_BETA',
        `${field} must be < 1 (received ${beta})`,
        { field, value: beta, constraint: '[0, 1)' },
      );
    }
    return beta;
  }

  function assertRapidity(eta, field = 'eta', requireNonNegative = false) {
    assertFinite(eta, field);
    if (requireNonNegative && eta < 0) {
      throw new PhysicsValidationError(
        'NEGATIVE_VALUE',
        `${field} must be >= 0 (received ${eta})`,
        { field, value: eta, constraint: '>= 0' },
      );
    }
    if (Math.abs(eta) > MAX_SAFE_RAPIDITY) {
      throw new PhysicsValidationError(
        'RAPIDITY_OUT_OF_RANGE',
        `${field} magnitude must be <= ${MAX_SAFE_RAPIDITY} (received ${eta})`,
        { field, value: eta, constraint: `[-${MAX_SAFE_RAPIDITY}, ${MAX_SAFE_RAPIDITY}]` },
      );
    }
    return eta;
  }

  // Raw cancellation-free numeric helpers (exported for composition by journeys/terrell)
  const rawRapidityFromBeta = (beta) => {
    assertSignedBeta(beta);
    return Math.atanh(beta);
  };
  const rawBetaFromRapidity = (eta) => {
    assertRapidity(eta);
    return Math.tanh(eta);
  };
  const rawOneMinusBetaFromRapidity = (eta) => {
    assertRapidity(eta, 'eta', true);
    const e = Math.exp(-2 * eta);
    return (2 * e) / (1 + e);
  };
  const rawGammaFromRapidity = (eta) => {
    assertRapidity(eta);
    return Math.cosh(eta);
  };
  const rawGammaMinusOneFromRapidity = (eta) => {
    assertRapidity(eta);
    const s = Math.sinh(eta / 2);
    return 2 * s * s;
  };

  function rapidityFromBeta(beta) {
    const eta = rawRapidityFromBeta(beta);
    return createScienceResult({
      value: eta,
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-rapidity',
      validRange: '-1 < beta < 1',
      approximationNote: 'Additive velocity parameter in flat Minkowski spacetime.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function betaFromRapidity(eta) {
    const beta = rawBetaFromRapidity(eta);
    const absEta = Math.abs(eta);
    return createScienceResult({
      value: {
        beta,
        oneMinusAbsBeta: rawOneMinusBetaFromRapidity(absEta),
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-beta-from-rapidity',
      validRange: `|eta| <= ${MAX_SAFE_RAPIDITY}`,
      approximationNote: 'Provides oneMinusAbsBeta cancellation-free to avoid false rounding to 1.0.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function oneMinusBetaFromRapidity(eta) {
    const val = rawOneMinusBetaFromRapidity(eta);
    return createScienceResult({
      value: val,
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-one-minus-beta',
      validRange: `0 <= eta <= ${MAX_SAFE_RAPIDITY}`,
      approximationNote: 'Computed via 2*exp(-2*eta)/(1+exp(-2*eta)) to preserve precision near beta -> 1.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function gammaFromRapidity(eta) {
    const gamma = rawGammaFromRapidity(eta);
    const gammaMinusOne = rawGammaMinusOneFromRapidity(eta);
    return createScienceResult({
      value: { gamma, gammaMinusOne, inverseGamma: 1 / gamma },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-gamma-from-rapidity',
      validRange: `|eta| <= ${MAX_SAFE_RAPIDITY}`,
      approximationNote: 'Uses cosh(eta) and 2*sinh^2(eta/2) to avoid Float64 cancellation.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function lorentzFactor(beta) {
    assertSpeedBeta(beta);
    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    return createScienceResult({
      value: gamma,
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-lorentz-factor',
      validRange: '0 <= beta < 1 (inertial flat spacetime)',
      approximationNote: 'Ignores gravity and acceleration.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function timeDilation(properTime_s, beta) {
    assertNonNegative(properTime_s, 'properTime_s');
    assertSpeedBeta(beta);
    const gamma = Math.cosh(Math.atanh(beta));
    return createScienceResult({
      value: {
        coordinateTime_s: gamma * properTime_s,
        properTime_s,
        gamma,
      },
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-time-dilation',
      validRange: '0 <= beta < 1, inertial frames',
      approximationNote: 'Symmetric between inertial frames; ignores gravity and acceleration.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function lengthContraction(properLength_m, beta) {
    assertNonNegative(properLength_m, 'properLength_m');
    assertSpeedBeta(beta);
    const gamma = Math.cosh(Math.atanh(beta));
    return createScienceResult({
      value: {
        contractedLength_m: properLength_m / gamma,
        properLength_m,
        gamma,
        contractionFactor: 1 / gamma,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-length-contraction-parallel',
      validRange: '0 <= beta < 1, parallel to motion only',
      approximationNote: 'Coordinate measurement at equal observer time — NOT optical appearance (see Terrell-Penrose rotation in Stage 4).',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function simultaneityShift(deltaX_m, beta) {
    assertFinite(deltaX_m, 'deltaX_m');
    assertSignedBeta(beta);
    const gamma = Math.cosh(Math.atanh(beta));
    const deltaTPrime_s = -(gamma * beta * deltaX_m) / c;
    return createScienceResult({
      value: deltaTPrime_s,
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-simultaneity-shift',
      validRange: '-1 < beta < 1, flat Minkowski spacetime',
      approximationNote: 'Time offset dt\' = -gamma * v * dx / c^2 for events simultaneous (dt = 0) in unprimed frame.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function velocityAddition1D(uBeta, vBeta) {
    assertSignedBeta(uBeta, 'uBeta');
    assertSignedBeta(vBeta, 'vBeta');
    const combinedBeta = (uBeta + vBeta) / (1 + uBeta * vBeta);
    return createScienceResult({
      value: {
        beta: combinedBeta,
        speed_ms: combinedBeta * c,
        galileanBeta: uBeta + vBeta,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-velocity-addition-1d',
      validRange: '-1 < uBeta, vBeta < 1 (collinear)',
      approximationNote: 'Collinear 1D addition; perpendicular velocities scale by 1/gamma.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Relativistic longitudinal Doppler effect.
   * Convention: beta > 0 means source APPROACHING observer (blueshift, factor > 1);
   * beta < 0 means source RECEDING (redshift, factor < 1).
   */
  function relativisticDoppler(beta, sourceFreq_hz = 1) {
    assertSignedBeta(beta);
    assertPositive(sourceFreq_hz, 'sourceFreq_hz');
    const eta = Math.atanh(beta);
    const factor = Math.exp(eta); // exact identity: sqrt((1+b)/(1-b)) = exp(artanh(b))
    return createScienceResult({
      value: {
        factor,
        observedFreq_hz: sourceFreq_hz * factor,
        wavelengthRatio: 1 / factor,
      },
      unit: 'Hz',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-doppler-longitudinal',
      validRange: '-1 < beta < 1 (radial/collinear line of sight)',
      approximationNote: 'Positive beta = approaching (blueshift). Transverse Doppler adds pure 1/gamma shift.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  function kineticEnergy(mass_kg, beta) {
    assertNonNegative(mass_kg, 'mass_kg');
    assertSpeedBeta(beta);
    const eta = Math.atanh(beta);
    const gammaMinusOne = rawGammaMinusOneFromRapidity(eta);
    const energy_J = gammaMinusOne * mass_kg * c2;
    return createScienceResult({
      value: energy_J,
      unit: 'J',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-kinetic-energy',
      validRange: '0 <= beta < 1, invariant rest mass',
      approximationNote: 'Uses cancellation-free 2*sinh^2(eta/2)*m*c^2; accurate down to walking speed.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function totalEnergy(mass_kg, beta) {
    assertNonNegative(mass_kg, 'mass_kg');
    assertSpeedBeta(beta);
    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    return createScienceResult({
      value: gamma * mass_kg * c2,
      unit: 'J',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-total-energy',
      validRange: '0 <= beta < 1, free particle',
      approximationNote: 'E = gamma * m * c^2 with invariant rest mass m.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function momentum(mass_kg, beta) {
    assertNonNegative(mass_kg, 'mass_kg');
    assertSpeedBeta(beta);
    const eta = Math.atanh(beta);
    const p = Math.sinh(eta) * mass_kg * c; // exact identity: gamma * beta = sinh(eta)
    return createScienceResult({
      value: p,
      unit: 'kg*m/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-momentum',
      validRange: '0 <= beta < 1',
      approximationNote: 'Computed via sinh(eta)*m*c.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function lorentzTransform1D({ x_m, t_s, beta }) {
    assertFinite(x_m, 'x_m');
    assertFinite(t_s, 't_s');
    assertSignedBeta(beta);
    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    const v = beta * c;
    const xPrime_m = gamma * (x_m - v * t_s);
    const tPrime_s = gamma * (t_s - (beta * x_m) / c);
    return createScienceResult({
      value: { xPrime_m, tPrime_s, gamma },
      unit: 'm,s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-lorentz-transform-1d',
      validRange: '-1 < beta < 1, standard boost along +x',
      approximationNote: 'Preserves invariant interval s^2 = c^2*t^2 - x^2.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function muonSurvival(distance_m, beta, properLifetime_s = defaultMuonTau0) {
    assertNonNegative(distance_m, 'distance_m');
    assertFinite(beta, 'beta');
    if (beta <= 0) {
      throw new PhysicsValidationError(
        'NON_POSITIVE_BETA',
        `beta must be > 0 for muon flight (received ${beta})`,
        { field: 'beta', value: beta, constraint: '(0, 1)' },
      );
    }
    assertSpeedBeta(beta);
    assertPositive(properLifetime_s, 'properLifetime_s');

    const gamma = Math.cosh(Math.atanh(beta));
    const speed_ms = beta * c;
    const coordTime_s = distance_m / speed_ms;
    const classicalMeanRange_m = speed_ms * properLifetime_s;
    const relativisticMeanRange_m = gamma * classicalMeanRange_m;
    const classicalSurvivalFraction = Math.exp(-coordTime_s / properLifetime_s);
    const relativisticSurvivalFraction = Math.exp(-coordTime_s / (gamma * properLifetime_s));

    return createScienceResult({
      value: {
        gamma,
        coordTime_s,
        classicalMeanRange_m,
        relativisticMeanRange_m,
        classicalSurvivalFraction,
        relativisticSurvivalFraction,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-muon-survival',
      validRange: '0 < beta < 1, constant vertical speed, ignores atmospheric energy loss',
      approximationNote: 'Compares classical exponential decay against dilated mean lifetime gamma*tau0.',
      sourceRef: 'Frisch & Smith (1963), Am. J. Phys. 31, 342',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    rapidityFromBeta,
    betaFromRapidity,
    oneMinusBetaFromRapidity,
    gammaFromRapidity,
    lorentzFactor,
    timeDilation,
    lengthContraction,
    simultaneityShift,
    velocityAddition1D,
    relativisticDoppler,
    kineticEnergy,
    totalEnergy,
    momentum,
    lorentzTransform1D,
    muonSurvival,
    _math: Object.freeze({
      rawRapidityFromBeta,
      rawBetaFromRapidity,
      rawOneMinusBetaFromRapidity,
      rawGammaFromRapidity,
      rawGammaMinusOneFromRapidity,
    }),
  });
}
