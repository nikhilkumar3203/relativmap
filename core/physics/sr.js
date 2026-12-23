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
   * Cancellation-free collinear velocity composition strictly in rapidity space.
   * Exact identity: eta_w = eta_u + eta_v avoids near-c subtraction in 1 + u*v.
   */
  function velocityAdditionRapidity(etaU, etaV) {
    assertRapidity(etaU, 'etaU', false);
    assertRapidity(etaV, 'etaV', false);
    const etaW = etaU + etaV;
    const absEta = Math.abs(etaW);
    const expNeg2 = Math.exp(-2 * absEta);
    const oneMinusAbsBeta = (2 * expNeg2) / (1 + expNeg2);
    const beta = Math.tanh(etaW);
    const gamma = Math.cosh(etaW);
    return createScienceResult({
      value: {
        etaW,
        beta,
        oneMinusAbsBeta,
        gamma,
        speed_ms: beta * c,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-velocity-add-rapidity',
      validRange: '|etaU|, |etaV| <= 20 (exact rapidity additivity)',
      approximationNote: 'Composes boosts via eta_w = eta_u + eta_v with cancellation-free 1 - |beta|.',
      sourceRef: 'Einstein (1905); Taylor & Wheeler Spacetime Physics',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Dual-frame Light Clock bounce kinematics between parallel mirrors separated by height_m.
   */
  function lightClockProfile({ height_m = 1, beta = 0 } = {}) {
    assertPositive(height_m, 'height_m');
    assertSpeedBeta(beta, 'beta');
    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    const tau0_s = (2 * height_m) / c;
    const coordTick_s = gamma * tau0_s;
    const diagLeg_m = gamma * height_m;
    const mirrorShift_m = 2 * height_m * Math.sinh(eta);
    const halfShift = mirrorShift_m / 2;
    const pythResidual_m = Math.abs(Math.hypot(height_m, halfShift) - diagLeg_m);
    return createScienceResult({
      value: {
        height_m,
        beta,
        eta,
        gamma,
        tau0_s,
        coordTick_s,
        diagLeg_m,
        mirrorShift_m,
        pythResidual_m,
      },
      unit: 's',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-light-clock',
      validRange: 'height_m > 0, 0 <= beta < 1, rigid ideal flat mirrors in vacuum',
      approximationNote: 'Round-trip proper period tau0 = 2L/c extends to coordTick = gamma*tau0 because light follows the longer diagonal path at constant c.',
      sourceRef: 'Einstein (1905); Minkowski Flat Spacetime',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Exact 1+1D relativistic 2-body collision solver in rapidity space.
   * Uses cancellation-free hyperbolic identities:
   *   M_inv^2 = mA^2 + mB^2 + 2*mA*mB*cosh(etaA - etaB)
   *   eta_COM = 0.5 * ln((mA*e^+etaA + mB*e^+etaB) / (mA*e^-etaA + mB*e^-etaB))
   * elasticity: 1 = elastic bounce, 0 = completely inelastic stick (heat -> rest mass ΔM = Q/c^2).
   */
  function relativisticCollision1D({
    mA_kg = 1,
    etaA = Math.atanh(0.8),
    mB_kg = 1,
    etaB = -Math.atanh(0.8),
    elasticity = 0,
  } = {}) {
    assertPositive(mA_kg, 'mA_kg');
    assertPositive(mB_kg, 'mB_kg');
    assertRapidity(etaA, 'etaA', false);
    assertRapidity(etaB, 'etaB', false);
    if (elasticity !== 0 && elasticity !== 1) {
      throw new PhysicsValidationError(
        'INVALID_ELASTICITY',
        `elasticity must be 0 (inelastic stick) or 1 (elastic bounce); received ${elasticity}`,
        { field: 'elasticity', value: elasticity, constraint: '0 | 1' },
      );
    }

    const willCollide = etaA > etaB;
    const mRestSum = mA_kg + mB_kg;

    // Cancellation-free invariant mass and exact COM boost rapidity
    const mInv_kg = Math.sqrt(mA_kg * mA_kg + mB_kg * mB_kg + 2 * mA_kg * mB_kg * Math.cosh(etaA - etaB));
    const maxEtaAbs = Math.max(Math.abs(etaA), Math.abs(etaB));
    // Shift exponent by maxEtaAbs to prevent overflow even near |eta| = 20
    const ePlusScaled = mA_kg * Math.exp(etaA - maxEtaAbs) + mB_kg * Math.exp(etaB - maxEtaAbs);
    const eMinusScaled = mA_kg * Math.exp(-etaA - maxEtaAbs) + mB_kg * Math.exp(-etaB - maxEtaAbs);
    const etaCom = 0.5 * Math.log(ePlusScaled / eMinusScaled);
    const betaCom = Math.tanh(etaCom);

    // Final states in Lab frame (if non-colliding, particles continue unchanged)
    let afterParticles;
    let deltaMass_kg = 0;
    if (!willCollide) {
      afterParticles = [
        { id: 'A', m_kg: mA_kg, eta: etaA },
        { id: 'B', m_kg: mB_kg, eta: etaB },
      ];
    } else if (elasticity === 0) {
      deltaMass_kg = Math.max(0, mInv_kg - mRestSum);
      afterParticles = [{ id: 'AB', m_kg: mInv_kg, eta: etaCom }];
    } else {
      afterParticles = [
        { id: 'A', m_kg: mA_kg, eta: 2 * etaCom - etaA },
        { id: 'B', m_kg: mB_kg, eta: 2 * etaCom - etaB },
      ];
    }

    const beforeParticles = [
      { id: 'A', m_kg: mA_kg, eta: etaA },
      { id: 'B', m_kg: mB_kg, eta: etaB },
    ];

    function evalFrame(boostEta) {
      const evalList = (list) => {
        let totalE = 0;
        let totalP = 0;
        let totalRestE = 0;
        const items = list.map((pt) => {
          const eF = pt.eta - boostEta;
          const g = Math.cosh(eF);
          const gm1 = 2 * Math.sinh(eF / 2) ** 2;
          const E = g * pt.m_kg * c2;
          const p = Math.sinh(eF) * pt.m_kg * c;
          const restE = pt.m_kg * c2;
          const K = gm1 * pt.m_kg * c2;
          totalE += E;
          totalP += p;
          totalRestE += restE;
          return {
            id: pt.id,
            m_kg: pt.m_kg,
            eta: eF,
            beta: Math.tanh(eF),
            gamma: g,
            energy_J: E,
            restEnergy_J: restE,
            kineticEnergy_J: K,
            momentum_kgms: p,
          };
        });
        return {
          items,
          totalEnergy_J: totalE,
          totalRestEnergy_J: totalRestE,
          totalKineticEnergy_J: totalE - totalRestE,
          totalMomentum_kgms: totalP,
        };
      };

      const before = evalList(beforeParticles);
      const after = evalList(afterParticles);
      const energyResidualRel = Math.abs(after.totalEnergy_J - before.totalEnergy_J) / Math.max(1e-30, before.totalEnergy_J);
      const pScale = Math.max(1e-30, before.totalEnergy_J / c);
      const momentumResidualRel = Math.abs(after.totalMomentum_kgms - before.totalMomentum_kgms) / pScale;
      const mAfterInv = Math.sqrt(Math.max(0, (after.totalEnergy_J / c2) ** 2 - (after.totalMomentum_kgms / c) ** 2));
      const invMassResidualRel = Math.abs(mAfterInv - mInv_kg) / Math.max(1e-30, mInv_kg);
      return {
        boostEta,
        before,
        after,
        energyResidualRel,
        momentumResidualRel,
        invMassResidualRel,
      };
    }

    return createScienceResult({
      value: {
        elasticity,
        willCollide,
        mA_kg,
        mB_kg,
        etaA,
        etaB,
        mRestSum_kg: mRestSum,
        mInv_kg,
        deltaMass_kg,
        heatEnergy_J: deltaMass_kg * c2,
        etaCom,
        betaCom,
        labFrame: evalFrame(0),
        comFrame: evalFrame(etaCom),
      },
      unit: 'kg',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-collision-1d',
      validRange: 'mA, mB > 0, |etaA|, |etaB| <= 20, elasticity in {0, 1}',
      approximationNote: 'Collinear 1+1D flat-SR point particles; omits quantum pair-production thresholds, spin, radiation, and scattering angle.',
      sourceRef: 'Taylor & Wheeler Spacetime Physics; Landau & Lifshitz Vol. 2',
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

  function momentumFromRapidity(eta, mass_kg = 1) {
    assertRapidity(eta, 'eta', false);
    assertNonNegative(mass_kg, 'mass_kg');
    const p = Math.sinh(eta) * mass_kg * c; // exact identity: gamma * beta = sinh(eta)
    return createScienceResult({
      value: p,
      unit: 'kg*m/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-momentum-rapidity',
      validRange: `-20 <= eta <= 20, non-negative rest mass`,
      approximationNote: 'Computed directly via sinh(eta)*m*c without Float64 beta -> 1 cancellation.',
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

  function classifyEmBandAndHex(wavelength_nm) {
    if (wavelength_nm < 0.01) return { band: 'Gamma Ray', colorHex: '#E879F9' };
    if (wavelength_nm < 10) return { band: 'X-Ray', colorHex: '#818CF8' };
    if (wavelength_nm < 380) return { band: 'Ultraviolet', colorHex: '#A855F7' };
    if (wavelength_nm <= 750) {
      let r = 0;
      let g = 0;
      let b = 0;
      if (wavelength_nm < 440) {
        r = (440 - wavelength_nm) / 60;
        b = 1;
      } else if (wavelength_nm < 490) {
        g = (wavelength_nm - 440) / 50;
        b = 1;
      } else if (wavelength_nm < 510) {
        g = 1;
        b = (510 - wavelength_nm) / 20;
      } else if (wavelength_nm < 580) {
        r = (wavelength_nm - 510) / 70;
        g = 1;
      } else if (wavelength_nm < 645) {
        r = 1;
        g = (645 - wavelength_nm) / 65;
      } else {
        r = 1;
      }
      const edge = wavelength_nm > 700 ? 0.35 + 0.65 * ((750 - wavelength_nm) / 50) : wavelength_nm < 420 ? 0.45 + 0.55 * ((wavelength_nm - 380) / 40) : 1;
      const toHex = (v) => Math.max(0, Math.min(255, Math.round(v * edge * 255))).toString(16).padStart(2, '0');
      return { band: 'Visible', colorHex: `#${toHex(r)}${toHex(g)}${toHex(b)}` };
    }
    if (wavelength_nm <= 1e6) return { band: 'Infrared', colorHex: '#EF4444' };
    return { band: 'Microwave / Radio', colorHex: '#991B1B' };
  }

  /**
   * Relativistic optical Doppler shift of an electromagnetic wavelength across
   * approaching, receding, and 90-deg transverse lines of sight via exact rapidity eta.
   */
  function dopplerSpectrumFromRapidity(eta, restWavelength_nm = 532) {
    assertRapidity(eta, 'eta', true);
    assertPositive(restWavelength_nm, 'restWavelength_nm');

    const gamma = Math.cosh(eta);
    const beta = Math.tanh(eta);
    const approachingFactor = Math.exp(eta);
    const recedingFactor = Math.exp(-eta);
    const approachingWavelength_nm = restWavelength_nm * recedingFactor;
    const recedingWavelength_nm = restWavelength_nm * approachingFactor;
    const transverseWavelength_nm = gamma * restWavelength_nm;

    const restMeta = classifyEmBandAndHex(restWavelength_nm);
    const appMeta = classifyEmBandAndHex(approachingWavelength_nm);
    const recMeta = classifyEmBandAndHex(recedingWavelength_nm);
    const transMeta = classifyEmBandAndHex(transverseWavelength_nm);

    return createScienceResult({
      value: {
        eta,
        beta,
        gamma,
        restWavelength_nm,
        restBand: restMeta.band,
        restColorHex: restMeta.colorHex,
        approachingFactor,
        approachingWavelength_nm,
        approachingBand: appMeta.band,
        approachingColorHex: appMeta.colorHex,
        recedingFactor,
        recedingWavelength_nm,
        recedingBand: recMeta.band,
        recedingColorHex: recMeta.colorHex,
        transverseWavelength_nm,
        transverseBand: transMeta.band,
        transverseColorHex: transMeta.colorHex,
      },
      unit: 'nm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-doppler-em-spectrum',
      validRange: '0 <= eta <= 20, positive rest wavelength (vacuum dispersion)',
      approximationNote: 'Longitudinal shifts use exact exp(+/- eta); 90-deg transverse shift equals gamma*lambda0 from pure time dilation. Swatch hex approximates visible CIE bands outside camera tone-mapping.',
      sourceRef: 'Einstein (1905); Ives-Stilwell (1938)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  function dopplerWavelengthShift(beta, restWavelength_nm = 532) {
    assertSpeedBeta(beta);
    return dopplerSpectrumFromRapidity(Math.atanh(beta), restWavelength_nm);
  }

  /**
   * Minkowski Spacetime Interval s^2 = (c*dt)^2 - dx^2, causal classification
   * (TIMELIKE / LIGHTLIKE / SPACELIKE), Lorentz-transformed delta coordinates,
   * and frame time-order reversal threshold when spacelike.
   */
  function invariantInterval1D({ dt_s, dx_m, beta = 0 }) {
    assertFinite(dt_s, 'dt_s');
    assertFinite(dx_m, 'dx_m');
    assertSignedBeta(beta);

    const cDt = c * dt_s;
    const intervalSq_m2 = cDt * cDt - dx_m * dx_m;
    const scale = Math.max(Math.abs(cDt), Math.abs(dx_m), 1e-12);
    const tolSq = 1e-22 * scale * scale;

    let classification;
    let properTime_s = null;
    let properDistance_m = null;
    let requiredBetaToConnect = null;
    let requiredBetaToReverseOrder = null;

    if (intervalSq_m2 > tolSq) {
      classification = 'TIMELIKE';
      properTime_s = Math.sqrt(intervalSq_m2) / c;
      requiredBetaToConnect = Math.abs(dx_m) / Math.abs(cDt);
    } else if (intervalSq_m2 < -tolSq) {
      classification = 'SPACELIKE';
      properDistance_m = Math.sqrt(-intervalSq_m2);
      requiredBetaToReverseOrder = Math.abs(cDt) / Math.abs(dx_m);
    } else {
      classification = 'LIGHTLIKE';
      properTime_s = 0;
      properDistance_m = 0;
      requiredBetaToConnect = 1;
    }

    const boost = lorentzTransform1D({ x_m: dx_m, t_s: dt_s, beta }).value;
    const cDtPrime = c * boost.tPrime_s;
    const transformedIntervalSq_m2 = cDtPrime * cDtPrime - boost.xPrime_m * boost.xPrime_m;
    const orderReversed = dt_s !== 0 && boost.tPrime_s !== 0 && Math.sign(boost.tPrime_s) !== Math.sign(dt_s);

    return createScienceResult({
      value: {
        dt_s,
        dx_m,
        beta,
        intervalSq_m2,
        classification,
        properTime_s,
        properDistance_m,
        requiredBetaToConnect,
        requiredBetaToReverseOrder,
        dtPrime_s: boost.tPrime_s,
        dxPrime_m: boost.xPrime_m,
        transformedIntervalSq_m2,
        orderReversed,
      },
      unit: 'm^2',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-invariant-minkowski-interval',
      validRange: '-1 < beta < 1, flat 1+1D Minkowski spacetime',
      approximationNote: 'Invariance (c*dt\')^2 - dx\'^2 === (c*dt)^2 - dx^2 holds exactly across inertial frames; spacelike events invert time ordering above beta = c*|dt|/|dx|.',
      sourceRef: 'Minkowski (1908); SI Definition (1983/2019)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Relativistic aberration of light & headlight beaming (Doppler factor delta,
   * photon arrival / spectral flux boost delta^3, bolometric intensity delta^4).
   * Convention: thetaEmitDeg is photon propagation angle in source rest frame relative
   * to velocity vector +x (0 deg = straight ahead, 90 deg = sideways, 180 deg = behind).
   */
  function aberrationAndBeaming(thetaEmitDeg, beta) {
    assertFinite(thetaEmitDeg, 'thetaEmitDeg');
    if (thetaEmitDeg < 0 || thetaEmitDeg > 180) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `thetaEmitDeg must be in [0, 180] (received ${thetaEmitDeg})`,
        { field: 'thetaEmitDeg', value: thetaEmitDeg, constraint: '[0, 180]' },
      );
    }
    assertSpeedBeta(beta);

    const eta = Math.atanh(beta);
    const gamma = Math.cosh(eta);
    const thetaEmitRad = (thetaEmitDeg * Math.PI) / 180;
    const halfEmit = thetaEmitRad / 2;
    const thetaObsRad =
      thetaEmitDeg === 180
        ? Math.PI
        : thetaEmitDeg === 0
          ? 0
          : 2 * Math.atan(Math.exp(-eta) * Math.tan(halfEmit));
    const thetaObsDeg = (thetaObsRad * 180) / Math.PI;
    const cosEmit = Math.cos(thetaEmitRad);
    const cosObs = Math.cos(thetaObsRad);

    // Exact Lorentz boost of photon frequency: nu'/nu = gamma * (1 + beta * cos(theta_emit))
    const dopplerFactor = gamma * (1 + beta * cosEmit);
    const beamingSpectral = dopplerFactor * dopplerFactor * dopplerFactor;
    const beamingBolometric = beamingSpectral * dopplerFactor;
    // Half-cone into which the entire forward emitter hemisphere (theta_emit <= 90 deg) beams:
    // sin(theta_cone) = 1/gamma, cos(theta_cone) = beta, cancellation-free via 2*atan(e^-eta)
    const headlightConeDeg = (2 * Math.atan(Math.exp(-eta)) * 180) / Math.PI;

    return createScienceResult({
      value: {
        thetaEmitDeg,
        thetaObsDeg,
        angleShiftDeg: thetaObsDeg - thetaEmitDeg,
        cosEmit,
        cosObs,
        beta,
        eta,
        gamma,
        dopplerFactor,
        beamingSpectral,
        beamingBolometric,
        headlightConeDeg,
        isBeamedForward: thetaObsDeg < 90,
      },
      unit: 'deg',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-aberration-and-beaming',
      validRange: '0 <= thetaEmitDeg <= 180, 0 <= beta < 1 (flat SR vacuum)',
      approximationNote: 'Exact null 4-vector Lorentz boost in source-ahead convention (0° = forward motion, 180° = backward). Intensity scales as δ⁴ (bolometric) and δ³ (spectral at fixed rest frequency).',
      sourceRef: 'Einstein (1905); Rybicki & Lightman (1979) Ch. 4',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Cancellation-free continuous-angle relativistic Doppler shift via half-angle identity:
   *   delta = exp(+eta) * cos^2(theta_emit / 2) + exp(-eta) * sin^2(theta_emit / 2)
   * Explicitly separates:
   *   - Source emission angle theta_emit = 90 deg -> delta = gamma (BLUESHIFTED, aberrated forward)
   *   - Observer angle theta_obs = 90 deg       -> delta = 1/gamma (transverse REDSHIFT, lambda = gamma*lambda0)
   */
  function dopplerAtAngle({ eta = 0, thetaEmitDeg = 90, restWavelength_nm = 532 } = {}) {
    assertRapidity(eta, 'eta', false);
    assertFinite(thetaEmitDeg, 'thetaEmitDeg');
    if (thetaEmitDeg < 0 || thetaEmitDeg > 180) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `thetaEmitDeg must be in [0, 180] (received ${thetaEmitDeg})`,
        { field: 'thetaEmitDeg', value: thetaEmitDeg, constraint: '[0, 180]' },
      );
    }
    assertPositive(restWavelength_nm, 'restWavelength_nm');

    const absEta = Math.abs(eta);
    const gamma = Math.cosh(absEta);
    const beta = Math.tanh(eta);
    const half = ((thetaEmitDeg * Math.PI) / 180) / 2;
    const cHalf = Math.cos(half);
    const sHalf = Math.sin(half);
    // For eta >= 0: +x approaching (0 deg = blueshift exp(+eta), 180 deg = redshift exp(-eta))
    const dopplerFactor = Math.exp(eta) * (cHalf * cHalf) + Math.exp(-eta) * (sHalf * sHalf);
    const observedAngleRad =
      thetaEmitDeg === 180
        ? Math.PI
        : thetaEmitDeg === 0
          ? 0
          : 2 * Math.atan(Math.exp(-eta) * Math.tan(half));
    const observedAngleDeg = (observedAngleRad * 180) / Math.PI;
    const observedWavelength_nm = restWavelength_nm / dopplerFactor;
    const obsMeta = classifyEmBandAndHex(observedWavelength_nm);
    const restMeta = classifyEmBandAndHex(restWavelength_nm);
    const approachingWavelength_nm = restWavelength_nm * Math.exp(-absEta);
    const recedingWavelength_nm = restWavelength_nm * Math.exp(absEta);
    const source90Wavelength_nm = restWavelength_nm / gamma; // theta_emit = 90 deg (blueshift)
    const obs90Wavelength_nm = restWavelength_nm * gamma;    // theta_obs = 90 deg (transverse redshift)
    const headlightConeDeg = (2 * Math.atan(Math.exp(-absEta)) * 180) / Math.PI;

    return createScienceResult({
      value: {
        eta,
        beta,
        gamma,
        thetaEmitDeg,
        observedAngleDeg,
        dopplerFactor,
        restWavelength_nm,
        restBand: restMeta.band,
        restColorHex: restMeta.colorHex,
        observedWavelength_nm,
        observedBand: obsMeta.band,
        observedColorHex: obsMeta.colorHex,
        approachingWavelength_nm,
        recedingWavelength_nm,
        source90Wavelength_nm,
        obs90Wavelength_nm,
        headlightConeDeg,
      },
      unit: 'nm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-doppler-at-angle',
      validRange: '|eta| <= 20, 0 <= thetaEmitDeg <= 180, lambda0 > 0',
      approximationNote: 'Uses exp(+eta)cos^2(theta/2)+exp(-eta)sin^2(theta/2) so ultra-relativistic receding limits never cancel. theta_emit=90° blueshifts by γ; theta_obs=90° redshifts by γ.',
      sourceRef: 'Einstein (1905); Ives-Stilwell (1938); Rybicki & Lightman (1979)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Boosted Minkowski (x', ct') basis axes & invariant unit hyperbola samples
   * rendered on the interactive 1+1D spacetime diagram.
   */
  function minkowskiBoostGrid(eta) {
    assertRapidity(eta, 'eta', false);
    const absEta = Math.min(Math.abs(eta), 3.0);
    const signedEta = eta < 0 ? -absEta : absEta;
    const beta = Math.tanh(eta);
    const gamma = Math.cosh(eta);
    const axisTiltDeg = (Math.atan(Math.abs(beta)) * 180) / Math.PI;
    const scissorsAngleDeg = 90 - 2 * Math.atan(Math.abs(beta)) * (180 / Math.PI);

    const tPrimeUnit = { x: Math.sinh(signedEta), ct: Math.cosh(signedEta) };
    const xPrimeUnit = { x: Math.cosh(signedEta), ct: Math.sinh(signedEta) };
    const timelikeHyperbola = [];
    const spacelikeHyperbola = [];
    for (let i = -24; i <= 24; i += 1) {
      const s = (i / 24) * 2.2;
      timelikeHyperbola.push({ x: Math.sinh(s), ct: Math.cosh(s) });
      spacelikeHyperbola.push({ x: Math.cosh(s), ct: Math.sinh(s) });
    }

    return createScienceResult({
      value: {
        eta,
        beta,
        gamma,
        axisTiltDeg,
        scissorsAngleDeg,
        tPrimeUnit,
        xPrimeUnit,
        timelikeHyperbola,
        spacelikeHyperbola,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-minkowski-boost-axes',
      validRange: '|eta| <= 20 (diagram unit vectors clamped at |eta| = 3.0 for legibility)',
      approximationNote: 'Unit basis ticks lie along invariant hyperbolas (ct)^2 - x^2 = +/-1; axes close symmetrically around the 45 deg light cone.',
      sourceRef: 'Minkowski (1908); Taylor & Wheeler Spacetime Physics',
      representation: REPRESENTATIONS.GEOMETRIC,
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
    velocityAdditionRapidity,
    lightClockProfile,
    relativisticCollision1D,
    relativisticDoppler,
    dopplerWavelengthShift,
    dopplerSpectrumFromRapidity,
    dopplerAtAngle,
    classifyEmBandAndHex,
    aberrationAndBeaming,
    minkowskiBoostGrid,
    kineticEnergy,
    totalEnergy,
    momentum,
    momentumFromRapidity,
    lorentzTransform1D,
    invariantInterval1D,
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
