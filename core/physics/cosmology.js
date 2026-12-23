/**
 * FLRW Cosmology & Cosmic Evolution Physics Engine (pure, DOM-free).
 * Computes Friedmann H(z), scale factor a(t), cosmological distances (D_C, D_M, D_A, D_L),
 * lookback time, cosmic age, Hubble/Particle/Event horizons, CMB temperature, and
 * cosmological vs Doppler vs gravitational redshift comparisons via adaptive 7/15-point
 * Gauss-Kronrod quadrature (G7-K15).
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import {
  assertFinite,
  assertNonNegative,
  assertPositive,
  assertRange,
  PhysicsValidationError,
} from '../errors.js';

// QUADPACK dqk15 symmetric positive nodes and weights on [-1, 1]
const XGK = [
  0.9914553711208126,
  0.9491079123427585,
  0.8648644233597691,
  0.7415311855993945,
  0.5860872354676911,
  0.4058451513773972,
  0.2077849550078985,
  0.0,
];
const WGK = [
  0.0229353220105292,
  0.0630920926299786,
  0.1047900103222502,
  0.1406532597155259,
  0.1690047266392679,
  0.1903505780647854,
  0.2044329400752989,
  0.2094821410847278,
];
const WG = [
  0.0,
  0.1294849661688697,
  0.0,
  0.2797053914892767,
  0.0,
  0.3818300505051189,
  0.0,
  0.4179591836734694,
];

function qk15Interval(fn, a, b) {
  const half = 0.5 * (b - a);
  const center = 0.5 * (a + b);
  const fCenter = fn(center);
  let resG = WG[7] * fCenter;
  let resK = WGK[7] * fCenter;

  for (let i = 0; i < 7; i += 1) {
    const dx = half * XGK[i];
    const fSum = fn(center - dx) + fn(center + dx);
    resK += WGK[i] * fSum;
    if (WG[i] !== 0) resG += WG[i] * fSum;
  }

  const valK = resK * half;
  const valG = resG * half;
  return {
    value: valK,
    error: Math.abs(valK - valG),
  };
}

/**
 * Adaptive 7/15-point Gauss-Kronrod quadrature over [a, b].
 * Exported via _math for independent convergence & refinement verification.
 */
export function adaptiveGaussKronrod(fn, a, b, { absTol = 1e-13, relTol = 1e-11, maxDepth = 18 } = {}) {
  assertFinite(a, 'a');
  assertFinite(b, 'b');
  if (a === b) return { value: 0, estimatedAbsError: 0, evaluations: 0, subintervals: 0 };

  const sign = b < a ? -1 : 1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  let evaluations = 0;
  let subintervals = 0;

  function recurse(left, right, depth, depthBudgetTol) {
    evaluations += 15;
    const { value, error } = qk15Interval(fn, left, right);
    const localTol = Math.max(absTol * depthBudgetTol, relTol * Math.abs(value));
    if (error <= localTol || depth >= maxDepth || Math.abs(right - left) <= 1e-15 * Math.max(1, Math.abs(left))) {
      subintervals += 1;
      return { value, estimatedAbsError: error };
    }
    const mid = 0.5 * (left + right);
    const lRes = recurse(left, mid, depth + 1, depthBudgetTol * 0.5);
    const rRes = recurse(mid, right, depth + 1, depthBudgetTol * 0.5);
    return {
      value: lRes.value + rRes.value,
      estimatedAbsError: lRes.estimatedAbsError + rRes.estimatedAbsError,
    };
  }

  const out = recurse(lo, hi, 0, 1);
  return {
    value: sign * out.value,
    estimatedAbsError: out.estimatedAbsError,
    evaluations,
    subintervals,
  };
}

export function createCosmologyModule(constants, presetsData = {}) {
  const c = constants.c.value;
  const G = constants.G.value;
  const sigmaSB = constants.sigma_sb.value;
  const mpcM = constants.Mpc.value;
  const lyM = constants.ly.value;
  const gyrS = constants.Gyr_s.value;
  const defaultTcmb = constants.T_cmb_0_K.value;
  const defaultNeff = constants.N_eff_standard.value;
  const defaultH0 = constants.H0_planck_2018.value;

  const PRESETS = deepFreeze(Array.isArray(presetsData.presets) ? presetsData.presets : []);
  const MILESTONES = deepFreeze(Array.isArray(presetsData.milestones) ? presetsData.milestones : []);
  const REFERENCE_OBJECTS = deepFreeze(Array.isArray(presetsData.referenceObjects) ? presetsData.referenceObjects : []);

  function getPreset(id = 'planck-2018') {
    return PRESETS.find((p) => p.id === id) ?? null;
  }

  function h0ToInvS(H0_km_s_Mpc) {
    return (H0_km_s_Mpc * 1000) / mpcM;
  }

  function computeRadiationOmega0({ H0_km_s_Mpc, Tcmb0_K, Neff }) {
    const H0_s = h0ToInvS(H0_km_s_Mpc);
    const rhoGamma0 = (4 * sigmaSB * Math.pow(Tcmb0_K, 4)) / (c * c * c);
    const omegaGamma = (8 * Math.PI * G * rhoGamma0) / (3 * H0_s * H0_s);
    const neutrinoFactor = 1 + Neff * (7 / 8) * Math.pow(4 / 11, 4 / 3);
    return {
      omegaGamma,
      omegaR: omegaGamma * neutrinoFactor,
      neutrinoFactor,
    };
  }

  /**
   * Validate and normalize FLRW parameter sets so Omega_k always obeys the Friedmann constraint.
   */
  function normalizeCosmologyParams(input = {}) {
    let base = input;
    if (typeof input === 'string') {
      base = getPreset(input);
      if (!base) {
        throw new PhysicsValidationError('UNKNOWN_COSMO_PRESET', `Unknown cosmology preset "${input}"`, {
          field: 'presetId',
          value: input,
        });
      }
    } else if (input && typeof input === 'object' && input.presetId && Object.keys(input).length === 1) {
      base = getPreset(input.presetId);
      if (!base) {
        throw new PhysicsValidationError('UNKNOWN_COSMO_PRESET', `Unknown cosmology preset "${input.presetId}"`, {
          field: 'presetId',
          value: input.presetId,
        });
      }
    }

    const p = base ?? {};
    const H0_km_s_Mpc = p.H0_km_s_Mpc ?? defaultH0;
    const omegaM = p.omegaM ?? 0.3153;
    const w0 = p.w0 ?? -1.0;
    const includeRadiation = p.includeRadiation !== false;
    const Tcmb0_K = p.Tcmb0_K ?? (includeRadiation ? defaultTcmb : 0);
    const Neff = p.Neff ?? (includeRadiation ? defaultNeff : 0);
    const enforceFlatness = Boolean(p.enforceFlatness);

    assertPositive(H0_km_s_Mpc, 'H0_km_s_Mpc');
    assertRange(H0_km_s_Mpc, 1, 1000, 'H0_km_s_Mpc', 'OUT_OF_RANGE');
    assertRange(omegaM, 0, 10, 'omegaM', 'OUT_OF_RANGE');
    assertRange(w0, -3, 1, 'w0', 'OUT_OF_RANGE');
    assertNonNegative(Tcmb0_K, 'Tcmb0_K');
    assertNonNegative(Neff, 'Neff');

    let omegaR;
    let omegaGamma;
    if (typeof p.omegaR === 'number' && Number.isFinite(p.omegaR)) {
      assertRange(p.omegaR, 0, 10, 'omegaR', 'OUT_OF_RANGE');
      omegaR = p.omegaR;
      omegaGamma = omegaR;
    } else if (!includeRadiation || Tcmb0_K === 0) {
      omegaR = 0;
      omegaGamma = 0;
    } else {
      const rad = computeRadiationOmega0({ H0_km_s_Mpc, Tcmb0_K, Neff });
      omegaR = rad.omegaR;
      omegaGamma = rad.omegaGamma;
    }

    let omegaLambda = p.omegaLambda ?? 0.6847;
    assertRange(omegaLambda, -5, 10, 'omegaLambda', 'OUT_OF_RANGE');
    let omegaK;
    if (enforceFlatness) {
      omegaLambda = 1 - omegaM - omegaR;
      omegaK = 0;
    } else {
      omegaK = 1 - omegaM - omegaR - omegaLambda;
      if (Math.abs(omegaK) < 1e-14) omegaK = 0;
    }

    const H0_inv_s = h0ToInvS(H0_km_s_Mpc);
    const dH_m = c / H0_inv_s;
    const tH_s = 1 / H0_inv_s;

    if (omegaR === 0 && omegaM === 0 && omegaK === 0 && omegaLambda <= 0) {
      throw new PhysicsValidationError(
        'COSMO_INVALID_EXPANSION',
        'Invalid zero/negative energy density combination: Friedmann E^2 must stay positive',
        { omegaM, omegaR, omegaLambda, omegaK },
      );
    }

    return Object.freeze({
      modelId: p.id ?? p.modelId ?? 'custom-flrw',
      modelName: p.name ?? p.modelName ?? 'Custom FLRW Cosmology',
      H0_km_s_Mpc,
      H0_inv_s,
      dH_Mpc: dH_m / mpcM,
      dH_Gly: dH_m / (lyM * 1e9),
      dH_m,
      tH_s,
      tH_Gyr: tH_s / gyrS,
      omegaM,
      omegaR,
      omegaGamma,
      omegaLambda,
      omegaK,
      w0,
      Tcmb0_K,
      Neff,
      includeRadiation,
      enforceFlatness,
      geometry: Math.abs(omegaK) < 1e-6 ? 'flat' : omegaK > 0 ? 'open' : 'closed',
      sourceRef: p.sourceRef ?? 'User FLRW configuration',
    });
  }

  function eSquaredOfA(a, p) {
    const invA = 1 / a;
    const invA2 = invA * invA;
    const invA3 = invA2 * invA;
    const invA4 = invA2 * invA2;
    const deTerm = p.omegaLambda === 0 ? 0 : p.omegaLambda * Math.pow(a, -3 * (1 + p.w0));
    return p.omegaR * invA4 + p.omegaM * invA3 + p.omegaK * invA2 + deTerm;
  }

  function assertValidExpansionAtA(a, p, contextLabel = 'epoch') {
    const e2 = eSquaredOfA(a, p);
    if (!Number.isFinite(e2) || e2 <= 0) {
      throw new PhysicsValidationError(
        'COSMO_INVALID_EXPANSION',
        `Friedmann H^2 <= 0 at a=${a.toPrecision(4)} (${contextLabel}): parameter set exhibits bounce or turnaround`,
        { field: 'a', value: a, eSquared: e2 },
      );
    }
    return Math.sqrt(e2);
  }

  function assertRedshift(z, field = 'z') {
    assertFinite(z, field);
    if (z <= -1) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `${field} must satisfy z > -1 (a = 1/(1+z) > 0; received ${z})`,
        { field, value: z, minExclusive: -1 },
      );
    }
    return z;
  }

  function rawIntegralsToRedshift(z, p) {
    const aTarget = 1 / (1 + z);
    const uMax = Math.log(1 + z);
    // Validate expansion over samples between aTarget and 1 before integrating
    const steps = 16;
    for (let i = 0; i <= steps; i += 1) {
      const u = (uMax * i) / steps;
      const eVal = assertValidExpansionAtA(Math.exp(-u), p, `z=${(Math.exp(u) - 1).toFixed(3)}`);
      if (!Number.isFinite(eVal)) break;
    }

    const dcRes = adaptiveGaussKronrod(
      (u) => {
        const a = Math.exp(-u);
        const e = assertValidExpansionAtA(a, p, 'comoving distance');
        return Math.exp(u) / e;
      },
      0,
      uMax,
    );

    const tlRes = adaptiveGaussKronrod(
      (u) => {
        const a = Math.exp(-u);
        const e = assertValidExpansionAtA(a, p, 'lookback time');
        return 1 / e;
      },
      0,
      uMax,
    );

    const hasBigBang = p.omegaR > 0 || p.omegaM > 0 || p.omegaK > 0;
    let ageGyr = null;
    let presentAgeGyr = null;
    if (hasBigBang) {
      const sTarget = Math.sqrt(aTarget);
      for (let i = 1; i <= 12; i += 1) {
        const sSample = (Math.max(1, sTarget) * i) / 12;
        assertValidExpansionAtA(sSample * sSample, p, 'cosmic age history');
      }
      const ageFn = (s) => {
        if (s === 0) return 0;
        const a = s * s;
        const e = assertValidExpansionAtA(a, p, 'cosmic age');
        return 2 / (s * e);
      };
      const tNowInt = adaptiveGaussKronrod(ageFn, 0, 1);
      presentAgeGyr = p.tH_Gyr * tNowInt.value;
      if (z === 0) {
        ageGyr = presentAgeGyr;
      } else {
        const tZInt = adaptiveGaussKronrod(ageFn, 0, sTarget);
        ageGyr = p.tH_Gyr * tZInt.value;
      }
    }

    return {
      aTarget,
      chiOverDH: dcRes.value,
      tLookbackOverTH: tlRes.value,
      ageAtZ_Gyr: ageGyr,
      presentAge_Gyr: presentAgeGyr,
      subintervals: dcRes.subintervals + tlRes.subintervals,
      maxEstimatedError: Math.max(dcRes.estimatedAbsError, tlRes.estimatedAbsError),
    };
  }

  function transverseFromComoving(chi_Mpc, p) {
    const absOk = Math.abs(p.omegaK);
    if (absOk < 1e-12) return chi_Mpc;
    const sqrtK = Math.sqrt(absOk);
    const x = (sqrtK * chi_Mpc) / p.dH_Mpc;
    if (p.omegaK > 0) {
      return (p.dH_Mpc / sqrtK) * Math.sinh(x);
    }
    return (p.dH_Mpc / sqrtK) * Math.sin(x);
  }

  /**
   * Friedmann Hubble parameter H(z), density fractions Omega_i(z), deceleration q(z),
   * and CMB temperature T(z).
   */
  function hubbleAtRedshift(z = 0, rawParams = {}) {
    assertRedshift(z);
    const p = normalizeCosmologyParams(rawParams);
    const a = 1 / (1 + z);
    const E = assertValidExpansionAtA(a, p, `z=${z}`);
    const E2 = E * E;
    const onePlusZ = 1 + z;
    const H_km_s_Mpc = p.H0_km_s_Mpc * E;
    const H_inv_s = p.H0_inv_s * E;

    const rPart = p.omegaR * Math.pow(onePlusZ, 4);
    const mPart = p.omegaM * Math.pow(onePlusZ, 3);
    const kPart = p.omegaK * onePlusZ * onePlusZ;
    const dePart = p.omegaLambda * Math.pow(onePlusZ, 3 * (1 + p.w0));

    const omegaR_z = rPart / E2;
    const omegaM_z = mPart / E2;
    const omegaK_z = kPart / E2;
    const omegaLambda_z = dePart / E2;

    // Exact deceleration parameter q(z) = 0.5*Omega_m(z) + Omega_r(z) + 0.5*(1 + 3*w)*Omega_Lambda(z)
    const q = 0.5 * omegaM_z + omegaR_z + 0.5 * (1 + 3 * p.w0) * omegaLambda_z;
    const hubbleRadius_Mpc = c / H_inv_s / mpcM;
    const rhoCrit_kg_m3 = (3 * H_inv_s * H_inv_s) / (8 * Math.PI * G);

    return createScienceResult({
      value: {
        z,
        a,
        E,
        H_km_s_Mpc,
        H_inv_s,
        hubbleRadius_Mpc,
        hubbleRadius_Gly: (hubbleRadius_Mpc * mpcM) / (lyM * 1e9),
        hubbleTime_Gyr: 1 / H_inv_s / gyrS,
        decelerationQ: q,
        isAccelerating: q < 0,
        Tcmb_K: p.Tcmb0_K * onePlusZ,
        omegaR_z,
        omegaM_z,
        omegaK_z,
        omegaLambda_z,
        rhoCrit_kg_m3,
        params: p,
      },
      unit: 'km/(s*Mpc)',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'cosmo-friedmann-hubble',
      validRange: `z > -1 homogeneous isotropic FLRW (${p.modelName})`,
      approximationNote: 'Evaluates exact Friedmann-Lemaitre expansion rate E(z) for chosen cosmological density parameters.',
      sourceRef: p.sourceRef,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Full suite of FLRW cosmological distance measures & light-travel/lookback times to redshift z.
   */
  function cosmologicalDistances(z = 1.0, rawParams = {}) {
    assertRedshift(z);
    const p = normalizeCosmologyParams(rawParams);
    const hub = hubbleAtRedshift(z, p).value;
    const integ = rawIntegralsToRedshift(z, p);

    const dc_Mpc = p.dH_Mpc * integ.chiOverDH;
    const dm_Mpc = transverseFromComoving(dc_Mpc, p);
    const da_Mpc = dm_Mpc / (1 + z);
    const dl_Mpc = (1 + z) * dm_Mpc;
    const lookbackTime_Gyr = p.tH_Gyr * integ.tLookbackOverTH;
    const lightTravelDistance_Gly = lookbackTime_Gyr; // c * 1 Gyr === 1 Gly
    const lightTravelDistance_Mpc = (lookbackTime_Gyr * gyrS * c) / mpcM;
    const properDistanceNow_Mpc = dc_Mpc;
    const properDistanceAtEmission_Mpc = dc_Mpc / (1 + z);
    const etheringtonRatio = z === 0 || da_Mpc === 0 ? 1 : dl_Mpc / ((1 + z) * (1 + z) * da_Mpc);
    const distanceModulus = dl_Mpc > 0 ? 5 * Math.log10(dl_Mpc * 1e6) - 5 : null;

    // Cosmological proper recession rates v_rec = H(t) * D_proper (NOT peculiar velocity through space)
    const recessionVelocityNow_overC = dc_Mpc / p.dH_Mpc;
    const recessionVelocityAtEmission_overC = (hub.H_km_s_Mpc / p.H0_km_s_Mpc) * (properDistanceAtEmission_Mpc / p.dH_Mpc);

    const MpcToGly = mpcM / (lyM * 1e9);

    return createScienceResult({
      value: {
        z,
        a: hub.a,
        H_km_s_Mpc: hub.H_km_s_Mpc,
        comovingDistance_Mpc: dc_Mpc,
        comovingDistance_Gly: dc_Mpc * MpcToGly,
        transverseComoving_Mpc: dm_Mpc,
        transverseComoving_Gly: dm_Mpc * MpcToGly,
        angularDiameterDistance_Mpc: da_Mpc,
        angularDiameterDistance_Gly: da_Mpc * MpcToGly,
        luminosityDistance_Mpc: dl_Mpc,
        luminosityDistance_Gly: dl_Mpc * MpcToGly,
        properDistanceNow_Mpc,
        properDistanceAtEmission_Mpc,
        lookbackTime_Gyr,
        lightTravelDistance_Mpc,
        lightTravelDistance_Gly,
        ageAtZ_Gyr: integ.ageAtZ_Gyr,
        presentAge_Gyr: integ.presentAge_Gyr,
        distanceModulus,
        etheringtonRatio,
        recessionVelocityNow_overC,
        recessionVelocityAtEmission_overC,
        integrationSubintervals: integ.subintervals,
        maxEstimatedError: integ.maxEstimatedError,
        params: p,
      },
      unit: 'Mpc',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-flrw-distances',
      validRange: `z > -1 FLRW integration (${p.modelName}, adaptive G7-K15 tol 1e-11)`,
      approximationNote: 'Smooth homogeneous FLRW spacetime; excludes peculiar velocities and gravitational lensing magnification.',
      sourceRef: p.sourceRef,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Exact FLRW angular-diameter distance D_A(z1, z2) between zLens and zSource (arbitrary Omega_k).
   */
  function angularDiameterDistanceBetween(zLens, zSource, rawParams = {}) {
    assertNonNegative(zLens, 'zLens');
    assertRedshift(zSource, 'zSource');
    if (zSource <= zLens) {
      throw new PhysicsValidationError(
        'INVALID_LENS_GEOMETRY',
        `zSource (${zSource}) must strictly exceed zLens (${zLens})`,
        { field: 'zSource', value: zSource, minExclusive: zLens },
      );
    }
    const p = normalizeCosmologyParams(rawParams);
    const d1 = cosmologicalDistances(zLens, p).value;
    const d2 = cosmologicalDistances(zSource, p).value;

    const dm1 = d1.transverseComoving_Mpc;
    const dm2 = d2.transverseComoving_Mpc;
    const ok = p.omegaK;
    let dm12;
    if (Math.abs(ok) < 1e-12) {
      dm12 = dm2 - dm1;
    } else {
      const f1 = Math.sqrt(Math.max(0, 1 + (ok * dm1 * dm1) / (p.dH_Mpc * p.dH_Mpc)));
      const f2 = Math.sqrt(Math.max(0, 1 + (ok * dm2 * dm2) / (p.dH_Mpc * p.dH_Mpc)));
      dm12 = dm2 * f1 - dm1 * f2;
    }
    const dLS_Mpc = dm12 / (1 + zSource);

    return createScienceResult({
      value: {
        zLens,
        zSource,
        dLens_Mpc: d1.angularDiameterDistance_Mpc,
        dSource_Mpc: d2.angularDiameterDistance_Mpc,
        dLS_Mpc,
        dLens_m: d1.angularDiameterDistance_Mpc * mpcM,
        dSource_m: d2.angularDiameterDistance_Mpc * mpcM,
        dLS_m: dLS_Mpc * mpcM,
      },
      unit: 'Mpc',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-flrw-lensing-distances',
      validRange: '0 <= zLens < zSource in homogeneous FLRW metric (arbitrary Omega_k)',
      approximationNote: 'Replaces flat Euclidean (D_S - D_L) with exact FLRW curved/expanding transverse angular-diameter distance relation (Hogg 1999 Eq. 20).',
      sourceRef: `Hogg (1999) astro-ph/9905116; ${p.sourceRef}`,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Cosmic age, Hubble sphere R_H = c/H(z), Particle Horizon, and Cosmological Event Horizon.
   * Explicitly separates causal horizons (finite vs unbounded) from the Hubble radius.
   */
  function cosmicAgeAndHorizons(z = 0, rawParams = {}) {
    assertRedshift(z);
    const p = normalizeCosmologyParams(rawParams);
    const hub = hubbleAtRedshift(z, p).value;
    const a = hub.a;
    const MpcToGly = mpcM / (lyM * 1e9);

    const hasBigBang = p.omegaR > 0 || p.omegaM > 0 || p.omegaK > 0;
    const hasFiniteParticleHorizon = p.omegaR > 0 || p.omegaM > 0;
    const hasFiniteEventHorizon = p.omegaLambda > 0 && p.w0 < -1 / 3;

    let ageAtZ_Gyr = null;
    let presentAge_Gyr = null;
    if (hasBigBang) {
      const sMax = Math.sqrt(a);
      for (let i = 1; i <= 12; i += 1) {
        const sSample = (Math.max(1, sMax) * i) / 12;
        assertValidExpansionAtA(sSample * sSample, p, 'horizon age');
      }
      const ageFn = (s) => {
        if (s === 0) return 0;
        return 2 / (s * assertValidExpansionAtA(s * s, p, 'age integrand'));
      };
      ageAtZ_Gyr = p.tH_Gyr * adaptiveGaussKronrod(ageFn, 0, sMax).value;
      presentAge_Gyr = z === 0 ? ageAtZ_Gyr : p.tH_Gyr * adaptiveGaussKronrod(ageFn, 0, 1).value;
    }

    let comovingParticleHorizon_Mpc = null;
    let properParticleHorizon_Mpc = null;
    if (hasFiniteParticleHorizon) {
      const sMax = Math.sqrt(a);
      const phFn = (s) => {
        if (s === 0) return 0;
        const aVal = s * s;
        return 2 / (s * s * s * assertValidExpansionAtA(aVal, p, 'particle horizon'));
      };
      const chiPhOverDH = adaptiveGaussKronrod(phFn, 0, sMax).value;
      comovingParticleHorizon_Mpc = p.dH_Mpc * chiPhOverDH;
      properParticleHorizon_Mpc = a * comovingParticleHorizon_Mpc;
    }

    let comovingEventHorizon_Mpc = null;
    let properEventHorizon_Mpc = null;
    if (hasFiniteEventHorizon) {
      const uMax = 1 / a;
      // Check future trajectory sanity
      for (let i = 1; i <= 10; i += 1) {
        const uSample = (uMax * i) / 10;
        assertValidExpansionAtA(1 / uSample, p, 'future event horizon');
      }
      // Desingularize u -> 0 for w in (-1, -1/3) via u = v^m
      const pExp = p.w0 > -1 ? 1.5 * (1 + p.w0) : 0;
      const m = pExp > 0 ? 1 / (1 - pExp) : 1;
      const vMax = m === 1 ? uMax : Math.pow(uMax, 1 / m);
      const ehFn = (v) => {
        if (v === 0) {
          return pExp === 0 ? 1 / Math.sqrt(p.omegaLambda) : m / Math.sqrt(p.omegaLambda);
        }
        const u = m === 1 ? v : Math.pow(v, m);
        const jac = m === 1 ? 1 : m * Math.pow(v, m - 1);
        const eVal = assertValidExpansionAtA(1 / u, p, 'event horizon');
        return jac / eVal;
      };
      const chiEhOverDH = adaptiveGaussKronrod(ehFn, 0, vMax).value;
      comovingEventHorizon_Mpc = p.dH_Mpc * chiEhOverDH;
      properEventHorizon_Mpc = a * comovingEventHorizon_Mpc;
    }

    return createScienceResult({
      value: {
        z,
        a,
        ageAtZ_Gyr,
        presentAge_Gyr,
        hubbleRadius_Mpc: hub.hubbleRadius_Mpc,
        hubbleRadius_Gly: hub.hubbleRadius_Gly,
        hasFiniteParticleHorizon,
        comovingParticleHorizon_Mpc,
        properParticleHorizon_Mpc,
        properParticleHorizon_Gly: properParticleHorizon_Mpc !== null ? properParticleHorizon_Mpc * MpcToGly : null,
        comovingParticleHorizon_Gly: comovingParticleHorizon_Mpc !== null ? comovingParticleHorizon_Mpc * MpcToGly : null,
        hasFiniteEventHorizon,
        comovingEventHorizon_Mpc,
        properEventHorizon_Mpc,
        properEventHorizon_Gly: properEventHorizon_Mpc !== null ? properEventHorizon_Mpc * MpcToGly : null,
        comovingEventHorizon_Gly: comovingEventHorizon_Mpc !== null ? comovingEventHorizon_Mpc * MpcToGly : null,
        params: p,
      },
      unit: 'Mpc',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-horizons-age',
      validRange: `z > -1 FLRW causal boundary integrals (${p.modelName})`,
      approximationNote: 'Distinct boundaries: Particle Horizon = furthest past causal signal; Event Horizon = furthest future reachable emission (infinite without sustained acceleration w < -1/3); Hubble Sphere = v_rec = c threshold, NOT a horizon.',
      sourceRef: `Davis & Lineweaver (2004), PASA 21, 97; ${p.sourceRef}`,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Compare Cosmological Redshift (1 + z = a0/a_emit), naive flat-SR Doppler equivalence,
   * and static Schwarzschild gravitational redshift generating the same (1 + z).
   */
  function redshiftComparisons(z = 1.0, { restWavelength_nm = 532, rawParams = {} } = {}) {
    assertNonNegative(z, 'z');
    assertPositive(restWavelength_nm, 'restWavelength_nm');
    const p = normalizeCosmologyParams(rawParams);

    const stretchFactor = 1 + z;
    const observedWavelength_nm = restWavelength_nm * stretchFactor;
    const photonEnergyRatio = 1 / stretchFactor;
    const freqFactor = 1 / stretchFactor;

    // Naive flat-SR Doppler speed that would produce the same 1 + z = sqrt((1+b)/(1-b))
    const uSq = stretchFactor * stretchFactor;
    const naiveDopplerBeta = z === 0 ? 0 : (uSq - 1) / (uSq + 1);
    const naiveDopplerGamma = z === 0 ? 1 : (uSq + 1) / (2 * stretchFactor);

    // Static Schwarzschild radius r / r_s outside a spherical mass producing 1/sqrt(1 - r_s/r) = 1 + z
    const equivalentGravityROverRs = z === 0 ? null : uSq / (uSq - 1);

    const dist = cosmologicalDistances(z, p).value;

    return createScienceResult({
      value: {
        z,
        restWavelength_nm,
        observedWavelength_nm,
        stretchFactor,
        photonEnergyRatio,
        freqFactor,
        recessionVelocityNow_overC: dist.recessionVelocityNow_overC,
        naiveDopplerBeta,
        naiveDopplerGamma,
        equivalentGravityROverRs,
        distinctionNote:
          'Cosmological redshift arises from cumulative scale-factor expansion (a0/a_emit = 1+z), NOT a single global Minkowski velocity boost or static potential well.',
      },
      unit: 'nm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'cosmo-redshift-comparison',
      validRange: 'z >= 0, restWavelength_nm > 0',
      approximationNote: 'Cosmological lambda_obs/lambda_emit = 1+z is exact in homogeneous FLRW; SR Doppler beta_naive and Schwarzschild r/r_s are shown strictly for mechanism contrast.',
      sourceRef: 'Harrison (1993) ApJ 403, 28; Hogg (1999)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Sample scale-factor evolution & past light-cone boundaries across a grid of epochs.
   */
  function sampleExpansionHistory({ aMin = 0.05, aMax = 2.0, steps = 40, rawParams = {} } = {}) {
    assertPositive(aMin, 'aMin');
    assertPositive(aMax, 'aMax');
    assertRange(steps, 4, 240, 'steps', 'OUT_OF_RANGE');
    if (aMax <= aMin) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'aMax must exceed aMin', { field: 'aMax', value: aMax, min: aMin });
    }
    const p = normalizeCosmologyParams(rawParams);
    const points = [];
    const MpcToGly = mpcM / (lyM * 1e9);

    for (let i = 0; i <= steps; i += 1) {
      const a = aMin + ((aMax - aMin) * i) / steps;
      const z = 1 / a - 1;
      const hz = cosmicAgeAndHorizons(z, p).value;
      const dist = cosmologicalDistances(Math.max(-0.99, z), p).value;
      points.push({
        a,
        z,
        age_Gyr: hz.ageAtZ_Gyr,
        H_km_s_Mpc: hubbleAtRedshift(z, p).value.H_km_s_Mpc,
        hubbleRadius_Gly: hz.hubbleRadius_Gly,
        properParticleHorizon_Gly: hz.properParticleHorizon_Gly,
        properEventHorizon_Gly: hz.properEventHorizon_Gly,
        lightConeProper_Gly: Math.abs(dist.comovingDistance_Mpc * a * MpcToGly),
      });
    }

    return createScienceResult({
      value: {
        params: p,
        points,
      },
      unit: 'Gyr',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-expansion-history',
      validRange: `0 < ${aMin} <= a <= ${aMax} in ${p.modelName}`,
      approximationNote: 'Samples FLRW expansion age, Hubble sphere, causal horizons, and light-cone coordinates across cosmic time.',
      sourceRef: p.sourceRef,
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function evaluateModelSafe(rawSpec, z, zMaxCurve, curveSteps) {
    let params;
    try {
      params = normalizeCosmologyParams(rawSpec);
    } catch (err) {
      return {
        valid: false,
        errorCode: err.code || 'INVALID_COSMO_MODEL',
        errorMessage: err.message,
        params: null,
        curve: [],
      };
    }

    try {
      const hub = hubbleAtRedshift(z, params).value;
      const dist = cosmologicalDistances(z, params).value;
      const hor = cosmicAgeAndHorizons(z, params).value;
      const curve = [];
      for (let i = 0; i <= curveSteps; i += 1) {
        const zi = (zMaxCurve * i) / curveSteps;
        const di = cosmologicalDistances(zi, params).value;
        curve.push({
          z: zi,
          dc_Gly: di.comovingDistance_Gly,
          da_Gly: di.angularDiameterDistance_Gly,
          dl_Gly: di.luminosityDistance_Gly,
          H_km_s_Mpc: di.H_km_s_Mpc,
        });
      }
      return {
        valid: true,
        params,
        hub,
        dist,
        hor,
        curve,
      };
    } catch (err) {
      return {
        valid: false,
        errorCode: err.code || 'COSMO_INVALID_EXPANSION',
        errorMessage: err.message,
        params,
        curve: [],
      };
    }
  }

  /**
   * Side-by-side comparison of two FLRW cosmologies across distances, ages, H(z), and horizons.
   * Gracefully isolates invalid/bounce parameterizations without silent nonsensical outputs.
   */
  function compareCosmologies(modelSpecA = 'planck-2018', modelSpecB = 'shoes-2022', { z = 1.0, zMaxCurve = 6, curveSteps = 28 } = {}) {
    assertRedshift(z);
    assertPositive(zMaxCurve, 'zMaxCurve');
    assertRange(curveSteps, 4, 120, 'curveSteps', 'OUT_OF_RANGE');

    const a = evaluateModelSafe(modelSpecA, z, zMaxCurve, curveSteps);
    const b = evaluateModelSafe(modelSpecB, z, zMaxCurve, curveSteps);

    let deltas = null;
    if (a.valid && b.valid) {
      deltas = {
        h0Diff_km_s_Mpc: a.params.H0_km_s_Mpc - b.params.H0_km_s_Mpc,
        h0PctDiff: ((a.params.H0_km_s_Mpc - b.params.H0_km_s_Mpc) / b.params.H0_km_s_Mpc) * 100,
        dcDiff_Gly: a.dist.comovingDistance_Gly - b.dist.comovingDistance_Gly,
        dlDiff_Gly: a.dist.luminosityDistance_Gly - b.dist.luminosityDistance_Gly,
        presentAgeDiff_Gyr:
          a.hor.presentAge_Gyr !== null && b.hor.presentAge_Gyr !== null ? a.hor.presentAge_Gyr - b.hor.presentAge_Gyr : null,
      };
    }

    return createScienceResult({
      value: {
        z,
        zMaxCurve,
        modelA: a,
        modelB: b,
        deltas,
      },
      unit: 'Gly',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-model-comparison',
      validRange: `z > -1 homogeneous FLRW dual-model quadrature (${a.params?.modelName ?? 'Invalid A'} vs ${b.params?.modelName ?? 'Invalid B'})`,
      approximationNote: 'Solves Friedmann constraint Omega_k = 1 - Omega_m - Omega_r - Omega_Lambda for both models independently and halts evaluation on turnaround/bounce regimes.',
      sourceRef: `${a.params?.sourceRef ?? 'Custom FLRW'} vs ${b.params?.sourceRef ?? 'Reference FLRW'}`,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Bridge between FLRW angular-diameter distance matrix D_A(zL, zS) and physical Einstein radius theta_E.
   */
  function cosmologicalEinsteinLens(zLens = 0.5, zSource = 1.5, { lensSolarMass = 1e12, rawParams = {} } = {}) {
    assertPositive(lensSolarMass, 'lensSolarMass');
    const p = normalizeCosmologyParams(rawParams);
    const daRes = angularDiameterDistanceBetween(zLens, zSource, p);
    const da = daRes.value;
    const gmSun = constants.GM_sun?.value;
    assertPositive(gmSun, 'GM_sun');
    const gm = lensSolarMass * gmSun;
    const thetaERad = Math.sqrt((4 * gm * da.dLS_m) / (c * c * da.dLens_m * da.dSource_m));
    const thetaEArcsec = (thetaERad * 180 * 3600) / Math.PI;
    const einsteinRadiusKpc = (da.dLens_Mpc * 1000) * thetaERad;

    return createScienceResult({
      value: {
        zLens,
        zSource,
        lensSolarMass,
        ...da,
        thetaE_rad: thetaERad,
        thetaE_arcsec: thetaEArcsec,
        einsteinRadius_kpc: einsteinRadiusKpc,
        params: p,
      },
      unit: 'arcsec',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-flrw-einstein-lens',
      validRange: `0 <= zLens < zSource (${p.modelName}) in thin point-mass FLRW lens`,
      approximationNote: 'Combines curved/expanding FLRW angular-diameter distances D_L, D_S, D_LS (Hogg 1999) with weak-field point-mass Einstein ring optics.',
      sourceRef: `Hogg (1999) Eq. 20; Schneider, Ehlers & Falco (1992); ${p.sourceRef}`,
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Key cosmological transition epochs: acceleration onset z_acc (q=0),
   * matter-Lambda equality z_eq(m-L), matter-radiation equality z_eq(m-r),
   * angular-diameter turnaround peak z_turn, and analytical phantom Big Rip estimate (w0 < -1).
   */
  function findTransitionRedshifts(rawParams = {}) {
    const p = normalizeCosmologyParams(rawParams);
    const qOfZ = (z) => {
      const o = 1 + z;
      const rP = p.omegaR * Math.pow(o, 4);
      const mP = p.omegaM * Math.pow(o, 3);
      const kP = p.omegaK * o * o;
      const lP = p.omegaLambda * Math.pow(o, 3 * (1 + p.w0));
      const e2 = rP + mP + kP + lP;
      if (!Number.isFinite(e2) || e2 <= 0) return NaN;
      return (0.5 * mP + rP + 0.5 * (1 + 3 * p.w0) * lP) / e2;
    };
    const bisect = (fn, lo, hi) => {
      let flo = fn(lo);
      let fhi = fn(hi);
      if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
      let a = lo;
      let b = hi;
      for (let i = 0; i < 48; i += 1) {
        const mid = 0.5 * (a + b);
        const fm = fn(mid);
        if (!Number.isFinite(fm)) return null;
        if (Math.abs(fm) < 1e-12) return mid;
        if (flo * fm <= 0) {
          b = mid;
          fhi = fm;
        } else {
          a = mid;
          flo = fm;
        }
      }
      return 0.5 * (a + b);
    };

    const zAcc = bisect(qOfZ, 0, 12);
    const zEqML = p.omegaM > 0 && p.omegaLambda > 0 && p.w0 < 0
      ? bisect((z) => {
          const o = 1 + z;
          return p.omegaM * Math.pow(o, 3) - p.omegaLambda * Math.pow(o, 3 * (1 + p.w0));
        }, 0, 20)
      : null;
    const zEqMR = p.omegaM > 0 && p.omegaR > 0 ? Math.max(0, p.omegaM / p.omegaR - 1) : null;

    // Golden-section search for D_A(z) peak on [0.1, 8.0]
    let zTurn = null;
    let dAMaxGly = null;
    try {
      const phi = (Math.sqrt(5) - 1) / 2;
      let a = 0.1;
      let b = 8.0;
      let cPt = b - phi * (b - a);
      let dPt = a + phi * (b - a);
      const daOf = (z) => cosmologicalDistances(z, p).value.angularDiameterDistance_Gly;
      let fc = daOf(cPt);
      let fd = daOf(dPt);
      for (let i = 0; i < 24; i += 1) {
        if (fc < fd) {
          a = cPt;
          cPt = dPt;
          fc = fd;
          dPt = a + phi * (b - a);
          fd = daOf(dPt);
        } else {
          b = dPt;
          dPt = cPt;
          fd = fc;
          cPt = b - phi * (b - a);
          fc = daOf(cPt);
        }
      }
      const zPeak = 0.5 * (a + b);
      const daPeak = daOf(zPeak);
      if (zPeak > 0.12 && zPeak < 7.95 && Number.isFinite(daPeak)) {
        zTurn = zPeak;
        dAMaxGly = daPeak;
      }
    } catch {
      zTurn = null;
      dAMaxGly = null;
    }

    const phantomRipTime_Gyr = p.w0 < -1 && p.omegaLambda > 0
      ? (2 / (3 * Math.abs(1 + p.w0) * Math.sqrt(p.omegaLambda))) * p.tH_Gyr
      : null;

    return createScienceResult({
      value: {
        zAcc,
        zEqML,
        zEqMR,
        zTurn,
        dAMaxGly,
        phantomRipTime_Gyr,
        params: p,
      },
      unit: 'z',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      scientificLevel: 4,
      model: 'cosmo-transitions',
      validRange: `0 <= z <= 20 homogeneous FLRW (${p.modelName})`,
      approximationNote: 'Bisection locates q(z_acc)=0 and matter–dark-energy equality; golden-section locates D_A peak; phantom rip time uses Λ-dominated asymptote when w0 < -1.',
      sourceRef: p.sourceRef,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Pure algebraic energy-density budget Ω_r(a), Ω_m(a), Ω_Λ(a), Ω_k(a) across log-spaced scale factors.
   */
  function densityHistory(rawParams = {}, { aMin = 1e-4, aMax = 2.5, steps = 48 } = {}) {
    assertPositive(aMin, 'aMin');
    assertPositive(aMax, 'aMax');
    assertRange(steps, 4, 240, 'steps', 'OUT_OF_RANGE');
    const p = normalizeCosmologyParams(rawParams);
    const lMin = Math.log10(aMin);
    const lMax = Math.log10(aMax);
    const points = [];
    for (let i = 0; i <= steps; i += 1) {
      const a = Math.pow(10, lMin + ((lMax - lMin) * i) / steps);
      const invA = 1 / a;
      const rP = p.omegaR * Math.pow(invA, 4);
      const mP = p.omegaM * Math.pow(invA, 3);
      const kP = p.omegaK * invA * invA;
      const lP = p.omegaLambda === 0 ? 0 : p.omegaLambda * Math.pow(a, -3 * (1 + p.w0));
      const e2 = rP + mP + kP + lP;
      if (!Number.isFinite(e2) || e2 <= 0) {
        points.push({ a, z: invA - 1, valid: false, omegaR: 0, omegaM: 0, omegaLambda: 0, omegaK: 0 });
      } else {
        points.push({
          a,
          z: invA - 1,
          valid: true,
          omegaR: rP / e2,
          omegaM: mP / e2,
          omegaLambda: lP / e2,
          omegaK: kP / e2,
        });
      }
    }
    return createScienceResult({
      value: { params: p, points },
      unit: 'fraction',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'cosmo-density-history',
      validRange: `${aMin} <= a <= ${aMax} exact Friedmann density fractions`,
      approximationNote: 'Closed-form Ω_i(a) budget summing identically to 1.0 across cosmic epochs.',
      sourceRef: p.sourceRef,
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * FLRW null-geodesic photon trajectory from emission (zTarget, p=0) to observer (z=0, p=1)
   * sampled linearly in cosmic time so comoving chi(t) and scale factor a(t) move physically.
   */
  function photonFlightTrajectory(zTarget = 1.0, rawParams = {}, steps = 40) {
    assertNonNegative(zTarget, 'zTarget');
    assertRange(steps, 4, 120, 'steps', 'OUT_OF_RANGE');
    const p = normalizeCosmologyParams(rawParams);
    if (zTarget === 0) {
      return [
        { p: 0, a: 1, chiNorm: 0 },
        { p: 1, a: 1, chiNorm: 0 },
      ];
    }
    const aEmit = 1 / (1 + zTarget);
    const nGrid = Math.max(steps * 2, 64);
    const laMin = Math.log(aEmit);
    const raw = [{ a: aEmit, t: 0, chi: 0 }];
    let tAcc = 0;
    let chiAcc = 0;
    for (let i = 1; i <= nGrid; i += 1) {
      const a0 = Math.exp(laMin + ((0 - laMin) * (i - 1)) / nGrid);
      const a1 = Math.exp(laMin + ((0 - laMin) * i) / nGrid);
      const aMid = 0.5 * (a0 + a1);
      const e0 = assertValidExpansionAtA(a0, p, 'photon geodesic');
      const eMid = assertValidExpansionAtA(aMid, p, 'photon geodesic');
      const e1 = assertValidExpansionAtA(a1, p, 'photon geodesic');
      const da = a1 - a0;
      tAcc += (da / 6) * (1 / (a0 * e0) + 4 / (aMid * eMid) + 1 / (a1 * e1));
      chiAcc += (da / 6) * (1 / (a0 * a0 * e0) + 4 / (aMid * aMid * eMid) + 1 / (a1 * a1 * e1));
      raw.push({ a: a1, t: tAcc, chi: chiAcc });
    }
    const tTot = Math.max(1e-18, tAcc);
    const chiTot = Math.max(1e-18, chiAcc);
    const out = [];
    let j = 0;
    for (let s = 0; s <= steps; s += 1) {
      const frac = s / steps;
      const tWant = frac * tTot;
      while (j < raw.length - 2 && raw[j + 1].t < tWant) j += 1;
      const r0 = raw[j];
      const r1 = raw[Math.min(raw.length - 1, j + 1)];
      const alpha = r1.t > r0.t ? (tWant - r0.t) / (r1.t - r0.t) : 0;
      const aCur = r0.a + (r1.a - r0.a) * alpha;
      const chiDone = r0.chi + (r1.chi - r0.chi) * alpha;
      out.push({
        p: frac,
        a: aCur,
        chiNorm: Math.max(0, Math.min(1, 1 - chiDone / chiTot)),
      });
    }
    return out;
  }

  return Object.freeze({
    presets: PRESETS,
    milestones: MILESTONES,
    referenceObjects: REFERENCE_OBJECTS,
    getPreset,
    normalizeCosmologyParams,
    hubbleAtRedshift,
    cosmologicalDistances,
    angularDiameterDistanceBetween,
    cosmicAgeAndHorizons,
    redshiftComparisons,
    sampleExpansionHistory,
    compareCosmologies,
    cosmologicalEinsteinLens,
    findTransitionRedshifts,
    densityHistory,
    photonFlightTrajectory,
    _math: Object.freeze({
      adaptiveGaussKronrod,
      eSquaredOfA,
      computeRadiationOmega0,
    }),
  });
}
