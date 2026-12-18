/**
 * Universal Variable & Conic Keplerian Orbital Mechanics Module (pure, DOM-free).
 * Supports all orbital regimes seamlessly in SI (m, m/s, s, m^3/s^2):
 *  - Circular & Elliptic (0 <= e < 1): Mikkola cubic seed + Halley 3rd-order Kepler solver.
 *  - Parabolic (e == 1): Exact Barker's cubic formula from perihelion q.
 *  - Hyperbolic (e > 1): Halley hyperbolic Kepler solver + v_infinity escape telemetry.
 *  - Universal Variable Stumpff Propagator (Bate-Mueller-White / Conway-Laguerre):
 *    singularity-free state transition (r0, v0, dt) -> (r, v) across all conics, +dt and -dt.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertFinite, assertNonNegative, assertPositive, PhysicsValidationError } from '../errors.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TWO_PI = 2 * Math.PI;

export function wrapTwoPi(rad) {
  const w = rad % TWO_PI;
  return w < 0 ? w + TWO_PI : w;
}

/**
 * Stumpff functions c2(z), c3(z) with smooth Maclaurin series near parabolic transition z = 0.
 */
export function stumpffC2C3(z) {
  assertFinite(z, 'z');
  if (Math.abs(z) < 1e-6) {
    const c2 = 0.5 - z / 24 + (z * z) / 720 - (z * z * z) / 40320;
    const c3 = 1 / 6 - z / 120 + (z * z) / 5040 - (z * z * z) / 362880;
    return { c2, c3 };
  }
  if (z > 0) {
    const s = Math.sqrt(z);
    return {
      c2: (1 - Math.cos(s)) / z,
      c3: (s - Math.sin(s)) / (s * z),
    };
  }
  const s = Math.sqrt(-z);
  return {
    c2: (Math.cosh(s) - 1) / (-z),
    c3: (Math.sinh(s) - s) / (-s * z),
  };
}

export function createKeplerModule(constants = {}) {
  const gmSun = constants.GM_sun?.value ?? 1.3271244e20;
  const auM = constants.AU?.value ?? 149597870700;
  const dayS = constants.day_s?.value ?? 86400;

  /**
   * Solve M = E - e * sin(E) for 0 <= e < 1 using Mikkola (1987) cubic starter + Halley polish.
   */
  function solveKeplerAnomaly(meanAnomaly_rad, eccentricity, tol = 1e-14) {
    assertFinite(meanAnomaly_rad, 'meanAnomaly_rad');
    assertFinite(eccentricity, 'eccentricity');
    if (eccentricity < 0 || eccentricity >= 1) {
      throw new PhysicsValidationError('OUT_OF_RANGE', `Elliptic Kepler solver requires 0 <= e < 1 (received ${eccentricity})`, {
        field: 'eccentricity',
        value: eccentricity,
      });
    }
    if (eccentricity === 0) {
      return { eccentricAnomaly_rad: wrapTwoPi(meanAnomaly_rad), iterations: 0, residual_rad: 0 };
    }

    const M = wrapTwoPi(meanAnomaly_rad);
    const Mred = M > Math.PI ? M - TWO_PI : M;

    // Mikkola 1987 cubic analytical seed
    const alpha = (1 - eccentricity) / (4 * eccentricity + 0.5);
    const beta = (0.5 * Mred) / (4 * eccentricity + 0.5);
    const disc = beta * beta + alpha * alpha * alpha;
    const w = beta + Math.sign(beta || 1) * Math.sqrt(disc);
    let z = Math.cbrt(w);
    if (z !== 0) z = z - alpha / z;
    else z = 0;
    let E = Mred + eccentricity * (3 * z - 4 * z * z * z);

    let iterations = 0;
    let residual = 0;
    for (; iterations < 20; iterations += 1) {
      const sinE = Math.sin(E);
      const cosE = Math.cos(E);
      const f = E - eccentricity * sinE - Mred;
      residual = Math.abs(f);
      if (residual <= tol) break;
      const fp = 1 - eccentricity * cosE;
      const fpp = eccentricity * sinE;
      const delta = (-2 * f * fp) / (2 * fp * fp - f * fpp);
      E += delta;
    }

    const Ewrap = wrapTwoPi(E);
    return {
      eccentricAnomaly_rad: Ewrap,
      iterations,
      residual_rad: Math.abs(wrapTwoPi(Ewrap - eccentricity * Math.sin(Ewrap)) - M),
    };
  }

  /**
   * Solve hyperbolic Kepler equation: Mh = e * sinh(H) - H for e > 1.
   */
  function solveHyperbolicAnomaly(hyperbolicMeanAnomaly_rad, eccentricity, tol = 1e-13) {
    assertFinite(hyperbolicMeanAnomaly_rad, 'hyperbolicMeanAnomaly_rad');
    assertFinite(eccentricity, 'eccentricity');
    if (eccentricity <= 1) {
      throw new PhysicsValidationError('OUT_OF_RANGE', `Hyperbolic solver requires e > 1 (received ${eccentricity})`, {
        field: 'eccentricity',
        value: eccentricity,
      });
    }
    const Mh = hyperbolicMeanAnomaly_rad;
    if (Mh === 0) return { hyperbolicAnomaly_rad: 0, iterations: 0, residual_rad: 0 };

    // Asymptotic log starter safe even for huge |Mh| or near e -> 1+
    const absMh = Math.abs(Mh);
    let H =
      absMh < 5
        ? Math.sign(Mh) * Math.min(3, Math.cbrt((6 * absMh) / eccentricity))
        : Math.sign(Mh) * Math.log((2 * absMh) / eccentricity + 1.8);

    let iterations = 0;
    let residual = 0;
    for (; iterations < 35; iterations += 1) {
      const sinhH = Math.sinh(H);
      const coshH = Math.cosh(H);
      const f = eccentricity * sinhH - H - Mh;
      residual = Math.abs(f);
      if (residual <= tol * Math.max(1, absMh)) break;
      const fp = eccentricity * coshH - 1;
      const fpp = eccentricity * sinhH;
      const denom = 2 * fp * fp - f * fpp;
      const delta = denom !== 0 ? (-2 * f * fp) / denom : -f / fp;
      H += Math.max(-2.5, Math.min(2.5, delta));
    }
    return {
      hyperbolicAnomaly_rad: H,
      iterations,
      residual_rad: Math.abs(eccentricity * Math.sinh(H) - H - Mh),
    };
  }

  /**
   * Solve exact parabolic Barker's equation (e === 1) for time since periapsis dt_s and perihelion q_m.
   */
  function solveParabolicBarker(dt_s, q_m, mu_m3s2 = gmSun) {
    assertFinite(dt_s, 'dt_s');
    assertPositive(q_m, 'q_m');
    assertPositive(mu_m3s2, 'mu_m3s2');

    const W = 1.5 * Math.sqrt(mu_m3s2 / (2 * q_m * q_m * q_m)) * dt_s;
    const Y = Math.cbrt(W + Math.sqrt(W * W + 1));
    const D = Y - 1 / Y; // D = tan(nu / 2)
    const nu = 2 * Math.atan(D);
    const r_m = q_m * (1 + D * D);
    return { D, trueAnomaly_rad: wrapTwoPi(nu), r_m };
  }

  /**
   * Compute 3D perifocal-to-frame rotation basis (P, Q, W) in J2000 reference coordinates.
   */
  function buildPerifocalBasis(inclination_deg = 0, raan_deg = 0, argPeriapsis_deg = 0) {
    const inc = inclination_deg * DEG2RAD;
    const om = raan_deg * DEG2RAD;
    const w = argPeriapsis_deg * DEG2RAD;

    const cO = Math.cos(om);
    const sO = Math.sin(om);
    const cI = Math.cos(inc);
    const sI = Math.sin(inc);
    const cW = Math.cos(w);
    const sW = Math.sin(w);

    const P = [cO * cW - sO * sW * cI, sO * cW + cO * sW * cI, sW * sI];
    const Q = [-cO * sW - sO * cW * cI, -sO * sW + cO * cW * cI, cW * sI];
    const W = [sO * sI, -cO * sI, cI];
    return { P, Q, W };
  }

  /**
   * Orbital elements -> 3D Cartesian state { rVec, vVec } in SI (m, m/s) + diagnostics.
   * For elliptic/hyperbolic orbits provide semiMajorAxis_m (negative for e > 1) OR perihelion_m.
   * For parabolic orbits (|1 - e| < 1e-9), provide perihelion_m and dtFromPeriapsis_s.
   */
  function elementsToState({
    semiMajorAxis_m = null,
    perihelion_m = null,
    eccentricity = 0,
    inclination_deg = 0,
    raan_deg = 0,
    argPeriapsis_deg = 0,
    meanAnomaly_deg = 0,
    dtFromPeriapsis_s = null,
    mu_m3s2 = gmSun,
  } = {}) {
    assertNonNegative(eccentricity, 'eccentricity');
    assertFinite(inclination_deg, 'inclination_deg');
    assertFinite(raan_deg, 'raan_deg');
    assertFinite(argPeriapsis_deg, 'argPeriapsis_deg');
    assertPositive(mu_m3s2, 'mu_m3s2');

    const isParabolic = Math.abs(eccentricity - 1) < 1e-9;
    const isHyperbolic = !isParabolic && eccentricity > 1;
    let a_m = semiMajorAxis_m;
    let q_m = perihelion_m;

    if (isParabolic) {
      if (q_m === null) {
        throw new PhysicsValidationError('MISSING_PERIHELION', 'Parabolic orbit (e=1) requires perihelion_m');
      }
      assertPositive(q_m, 'perihelion_m');
    } else if (isHyperbolic) {
      if (a_m === null && q_m !== null) {
        a_m = -q_m / (eccentricity - 1);
      }
      assertFinite(a_m, 'semiMajorAxis_m');
      if (a_m >= 0) {
        throw new PhysicsValidationError('OUT_OF_RANGE', 'Hyperbolic orbit (e > 1) requires semiMajorAxis_m < 0', {
          field: 'semiMajorAxis_m',
          value: a_m,
        });
      }
      q_m = -a_m * (eccentricity - 1);
    } else {
      if (a_m === null && q_m !== null) {
        a_m = q_m / (1 - eccentricity);
      }
      assertPositive(a_m, 'semiMajorAxis_m');
      q_m = a_m * (1 - eccentricity);
    }

    const { P, Q } = buildPerifocalBasis(inclination_deg, raan_deg, argPeriapsis_deg);
    let xP;
    let yP;
    let vxP;
    let vyP;
    let r_m;
    let anomaly_rad;
    let trueAnomaly_rad;
    let orbitalPeriod_s = null;
    let meanMotion_rads = null;
    let hyperbolicExcessSpeed_ms = null;

    if (isParabolic) {
      const dt = dtFromPeriapsis_s ?? 0;
      const barker = solveParabolicBarker(dt, q_m, mu_m3s2);
      const D = barker.D;
      r_m = barker.r_m;
      anomaly_rad = D;
      trueAnomaly_rad = barker.trueAnomaly_rad;
      xP = q_m * (1 - D * D);
      yP = 2 * q_m * D;
      const fac = Math.sqrt(mu_m3s2 / (2 * q_m)) * (2 / (1 + D * D));
      vxP = -fac * D;
      vyP = fac;
    } else if (isHyperbolic) {
      const aAbs = -a_m;
      meanMotion_rads = Math.sqrt(mu_m3s2 / (aAbs * aAbs * aAbs));
      const Mh = dtFromPeriapsis_s !== null ? meanMotion_rads * dtFromPeriapsis_s : meanAnomaly_deg * DEG2RAD;
      const sol = solveHyperbolicAnomaly(Mh, eccentricity);
      const H = sol.hyperbolicAnomaly_rad;
      const coshH = Math.cosh(H);
      const sinhH = Math.sinh(H);
      const sqrtE2Minus1 = Math.sqrt(eccentricity * eccentricity - 1);
      r_m = aAbs * (eccentricity * coshH - 1);
      xP = aAbs * (eccentricity - coshH);
      yP = aAbs * sqrtE2Minus1 * sinhH;
      const vFac = Math.sqrt(mu_m3s2 * aAbs) / r_m;
      vxP = -vFac * sinhH;
      vyP = vFac * sqrtE2Minus1 * coshH;
      anomaly_rad = H;
      trueAnomaly_rad = wrapTwoPi(Math.atan2(yP, xP));
      hyperbolicExcessSpeed_ms = Math.sqrt(mu_m3s2 / aAbs);
    } else {
      meanMotion_rads = Math.sqrt(mu_m3s2 / (a_m * a_m * a_m));
      orbitalPeriod_s = TWO_PI / meanMotion_rads;
      const M = dtFromPeriapsis_s !== null ? meanMotion_rads * dtFromPeriapsis_s : meanAnomaly_deg * DEG2RAD;
      const sol = solveKeplerAnomaly(M, eccentricity);
      const E = sol.eccentricAnomaly_rad;
      const cosE = Math.cos(E);
      const sinE = Math.sin(E);
      const sqrt1MinusE2 = Math.sqrt(1 - eccentricity * eccentricity);
      r_m = a_m * (1 - eccentricity * cosE);
      xP = a_m * (cosE - eccentricity);
      yP = a_m * sqrt1MinusE2 * sinE;
      const vFac = Math.sqrt(mu_m3s2 * a_m) / r_m;
      vxP = -vFac * sinE;
      vyP = vFac * sqrt1MinusE2 * cosE;
      anomaly_rad = E;
      trueAnomaly_rad = wrapTwoPi(Math.atan2(yP, xP));
    }

    const rVec = [
      xP * P[0] + yP * Q[0],
      xP * P[1] + yP * Q[1],
      xP * P[2] + yP * Q[2],
    ];
    const vVec = [
      vxP * P[0] + vyP * Q[0],
      vxP * P[1] + vyP * Q[1],
      vxP * P[2] + vyP * Q[2],
    ];
    const speed_ms = Math.hypot(vVec[0], vVec[1], vVec[2]);
    const specificEnergy_Jkg = 0.5 * speed_ms * speed_ms - mu_m3s2 / r_m;

    return createScienceResult({
      value: {
        regime: isParabolic ? 'parabolic' : isHyperbolic ? 'hyperbolic' : eccentricity === 0 ? 'circular' : 'elliptic',
        rVec,
        vVec,
        r_m,
        r_AU: r_m / auM,
        speed_ms,
        speed_kms: speed_ms / 1000,
        semiMajorAxis_m: isParabolic ? null : a_m,
        eccentricity,
        perihelion_m: q_m,
        aphelion_m: eccentricity < 1 ? a_m * (1 + eccentricity) : null,
        orbitalPeriod_s,
        orbitalPeriod_days: orbitalPeriod_s !== null ? orbitalPeriod_s / dayS : null,
        meanMotion_rads,
        anomaly_rad,
        trueAnomaly_rad,
        trueAnomaly_deg: trueAnomaly_rad * RAD2DEG,
        hyperbolicExcessSpeed_ms,
        specificEnergy_Jkg,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'kepler-conic-elements',
      validRange: 'Exact unperturbed two-body Newtonian conic (elliptic, parabolic, hyperbolic)',
      approximationNote: 'Two-body point-mass Keplerian orbit; neglects planetary perturbations, J2 oblateness, non-gravitational outgassing, and GR precession.',
      sourceRef: 'Kepler (1609/1619); Bate, Mueller & White; Vallado',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Inverse converter: Cartesian 3D state { rVec, vVec, mu_m3s2 } -> Classical orbital elements.
   */
  function stateToElements({ rVec, vVec, mu_m3s2 = gmSun } = {}) {
    assertPositive(mu_m3s2, 'mu_m3s2');
    const r = Math.hypot(rVec[0], rVec[1], rVec[2]);
    const v2 = vVec[0] * vVec[0] + vVec[1] * vVec[1] + vVec[2] * vVec[2];
    if (r === 0) {
      throw new PhysicsValidationError('SINGULAR_ORBIT', 'Position magnitude r must be > 0');
    }

    const hx = rVec[1] * vVec[2] - rVec[2] * vVec[1];
    const hy = rVec[2] * vVec[0] - rVec[0] * vVec[2];
    const hz = rVec[0] * vVec[1] - rVec[1] * vVec[0];
    const h = Math.hypot(hx, hy, hz);
    if (h === 0) {
      throw new PhysicsValidationError('RECTILINEAR_ORBIT', 'Zero angular momentum rectilinear orbit cannot define orbital plane');
    }

    // Node vector n = k x h = (-hy, hx, 0)
    const nx = -hy;
    const ny = hx;
    const n = Math.hypot(nx, ny);

    const rDotV = rVec[0] * vVec[0] + rVec[1] * vVec[1] + rVec[2] * vVec[2];
    const eScale = v2 - mu_m3s2 / r;
    const ex = (eScale * rVec[0] - rDotV * vVec[0]) / mu_m3s2;
    const ey = (eScale * rVec[1] - rDotV * vVec[1]) / mu_m3s2;
    const ez = (eScale * rVec[2] - rDotV * vVec[2]) / mu_m3s2;
    const eccentricity = Math.hypot(ex, ey, ez);

    const specificEnergy_Jkg = 0.5 * v2 - mu_m3s2 / r;
    const semiMajorAxis_m = Math.abs(eccentricity - 1) < 1e-11 ? null : -mu_m3s2 / (2 * specificEnergy_Jkg);
    const perihelion_m = (h * h / mu_m3s2) / (1 + eccentricity);

    const incRad = Math.acos(Math.max(-1, Math.min(1, hz / h)));
    let raanRad = 0;
    if (n > 1e-12 * h) {
      raanRad = Math.acos(Math.max(-1, Math.min(1, nx / n)));
      if (ny < 0) raanRad = TWO_PI - raanRad;
    }

    let argPerRad = 0;
    if (eccentricity > 1e-11) {
      if (n > 1e-12 * h) {
        argPerRad = Math.acos(Math.max(-1, Math.min(1, (nx * ex + ny * ey) / (n * eccentricity))));
        if (ez < 0) argPerRad = TWO_PI - argPerRad;
      } else {
        argPerRad = wrapTwoPi(Math.atan2(ey, ex));
      }
    }

    let nuRad;
    if (eccentricity > 1e-11) {
      const cosNu = (ex * rVec[0] + ey * rVec[1] + ez * rVec[2]) / (eccentricity * r);
      nuRad = Math.acos(Math.max(-1, Math.min(1, cosNu)));
      if (rDotV < 0) nuRad = TWO_PI - nuRad;
    } else if (n > 1e-12 * h) {
      const cosU = (nx * rVec[0] + ny * rVec[1]) / (n * r);
      nuRad = Math.acos(Math.max(-1, Math.min(1, cosU)));
      if (rVec[2] < 0) nuRad = TWO_PI - nuRad;
    } else {
      nuRad = wrapTwoPi(Math.atan2(rVec[1], rVec[0]));
    }

    let meanAnomaly_rad = null;
    if (eccentricity < 1 - 1e-9) {
      const tanE2 = Math.sqrt((1 - eccentricity) / (1 + eccentricity)) * Math.tan(nuRad / 2);
      const E = wrapTwoPi(2 * Math.atan(tanE2));
      meanAnomaly_rad = wrapTwoPi(E - eccentricity * Math.sin(E));
    } else if (eccentricity > 1 + 1e-9) {
      const tanhH2 = Math.sqrt((eccentricity - 1) / (eccentricity + 1)) * Math.tan(nuRad / 2);
      const safeTanh = Math.max(-0.9999999999, Math.min(0.9999999999, tanhH2));
      const H = 2 * Math.atanh(safeTanh);
      meanAnomaly_rad = eccentricity * Math.sinh(H) - H;
    }

    return createScienceResult({
      value: {
        semiMajorAxis_m,
        semiMajorAxis_AU: semiMajorAxis_m !== null ? semiMajorAxis_m / auM : null,
        eccentricity,
        inclination_deg: incRad * RAD2DEG,
        raan_deg: raanRad * RAD2DEG,
        argPeriapsis_deg: argPerRad * RAD2DEG,
        trueAnomaly_deg: nuRad * RAD2DEG,
        meanAnomaly_deg: meanAnomaly_rad !== null ? meanAnomaly_rad * RAD2DEG : null,
        perihelion_m,
        specificAngularMomentum_m2s: h,
        specificEnergy_Jkg,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'kepler-conic-elements',
      validRange: 'Non-rectilinear 3D Keplerian orbit (h > 0)',
      approximationNote: 'Osculating instantaneous two-body elements inverted from Cartesian position/velocity.',
      sourceRef: 'Bate, Mueller & White; Vallado Fundamentals of Astrodynamics',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Singularity-free Universal Variable state propagator (dt_s positive or negative).
   * Uses Laguerre-Conway root finder with Stumpff series c2(z), c3(z).
   */
  function propagateUniversalState({ rVec, vVec, mu_m3s2 = gmSun, dt_s = 0 } = {}) {
    assertFinite(dt_s, 'dt_s');
    assertPositive(mu_m3s2, 'mu_m3s2');

    const r0 = Math.hypot(rVec[0], rVec[1], rVec[2]);
    const v02 = vVec[0] * vVec[0] + vVec[1] * vVec[1] + vVec[2] * vVec[2];
    if (r0 === 0) {
      throw new PhysicsValidationError('SINGULAR_ORBIT', 'Initial position r0 must be > 0');
    }
    if (dt_s === 0) {
      return createScienceResult({
        value: { rVec: [...rVec], vVec: [...vVec], r_m: r0, speed_ms: Math.sqrt(v02), chi: 0, dt_s: 0, f: 1, g: 0, fDot: 0, gDot: 1 },
        unit: 'm',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        scientificLevel: 1,
        model: 'kepler-universal-stumpff',
        validRange: 'All two-body conics (dt = 0 identity)',
        approximationNote: 'Zero time-step exact identity.',
        sourceRef: 'Bate, Mueller & White; Conway (1986)',
        representation: REPRESENTATIONS.MEASUREMENT,
      });
    }

    const sqrtMu = Math.sqrt(mu_m3s2);
    const r0DotV0 = rVec[0] * vVec[0] + rVec[1] * vVec[1] + rVec[2] * vVec[2];
    const alpha = 2 / r0 - v02 / mu_m3s2; // alpha = 1 / a

    // Initial guess for universal anomaly chi
    let chi;
    if (alpha > 1e-18) {
      chi = sqrtMu * dt_s * alpha;
    } else if (alpha < -1e-18) {
      const a = 1 / alpha;
      const num = -2 * mu_m3s2 * alpha * dt_s;
      const den = r0DotV0 + Math.sign(dt_s) * Math.sqrt(-mu_m3s2 * a) * (1 - r0 * alpha);
      chi = Math.sign(dt_s) * Math.sqrt(-a) * Math.log(Math.max(1e-12, Math.abs(num / (den || 1))));
    } else {
      chi = (sqrtMu * dt_s) / r0;
    }

    let z = 0;
    let c2 = 0.5;
    let c3 = 1 / 6;
    let r = r0;
    let iterations = 0;
    const target = sqrtMu * dt_s;
    const tol = 1e-12 * Math.max(1, Math.abs(target));

    for (; iterations < 50; iterations += 1) {
      const chi2 = chi * chi;
      z = alpha * chi2;
      const st = stumpffC2C3(z);
      c2 = st.c2;
      c3 = st.c3;

      const term1 = (r0DotV0 / sqrtMu) * chi2 * c2;
      const term2 = (1 - alpha * r0) * chi2 * chi * c3;
      const fVal = term1 + term2 + r0 * chi - target;
      if (Math.abs(fVal) <= tol) break;

      const fp = (r0DotV0 / sqrtMu) * chi * (1 - z * c3) + (1 - alpha * r0) * chi2 * c2 + r0;
      const fpp = (1 - alpha * r0) * chi * (1 - z * c3) + (r0DotV0 / sqrtMu) * (1 - z * c2);

      // Laguerre-Conway (n = 5) unconditionally convergent bracketed step
      const nLag = 5;
      const disc = Math.max(0, (nLag - 1) * (nLag - 1) * fp * fp - nLag * (nLag - 1) * fVal * fpp);
      const signFp = fp >= 0 ? 1 : -1;
      const denom = fp + signFp * Math.sqrt(disc);
      const step = denom !== 0 ? (nLag * fVal) / denom : fVal / (fp || 1);
      chi -= step;
    }

    const chi2 = chi * chi;
    const zFinal = alpha * chi2;
    const stF = stumpffC2C3(zFinal);
    c2 = stF.c2;
    c3 = stF.c3;

    const f = 1 - (chi2 / r0) * c2;
    const g = dt_s - (chi2 * chi / sqrtMu) * c3;

    const rVecOut = [
      f * rVec[0] + g * vVec[0],
      f * rVec[1] + g * vVec[1],
      f * rVec[2] + g * vVec[2],
    ];
    r = Math.hypot(rVecOut[0], rVecOut[1], rVecOut[2]);

    const fDot = (sqrtMu / (r * r0)) * chi * (zFinal * c3 - 1);
    const gDot = 1 - (chi2 / r) * c2;
    const vVecOut = [
      fDot * rVec[0] + gDot * vVec[0],
      fDot * rVec[1] + gDot * vVec[1],
      fDot * rVec[2] + gDot * vVec[2],
    ];

    return createScienceResult({
      value: {
        rVec: rVecOut,
        vVec: vVecOut,
        r_m: r,
        speed_ms: Math.hypot(vVecOut[0], vVecOut[1], vVecOut[2]),
        chi,
        dt_s,
        iterations,
        f,
        g,
        fDot,
        gDot,
        LagrangeIdentityErr: Math.abs(f * gDot - fDot * g - 1),
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'kepler-universal-stumpff',
      validRange: 'All two-body conics (circular, elliptic, parabolic, hyperbolic) for positive or negative dt_s',
      approximationNote: 'Universal-variable Stumpff formulation with Laguerre-Conway solver; preserves angular momentum & energy to ~1e-13.',
      sourceRef: 'Bate, Mueller & White Ch. 4; Conway (1986) Celest. Mech.',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Sample smooth 3D orbit curve points (in meters) concentrated cleanly around high-curvature periapsis.
   */
  function sampleOrbitCurve({
    semiMajorAxis_m = null,
    perihelion_m = null,
    eccentricity = 0,
    inclination_deg = 0,
    raan_deg = 0,
    argPeriapsis_deg = 0,
    steps = 128,
    maxRadius_m = 50 * auM,
  } = {}) {
    assertNonNegative(eccentricity, 'eccentricity');
    assertPositive(steps, 'steps');

    const isParabolic = Math.abs(eccentricity - 1) < 1e-9;
    const isHyperbolic = !isParabolic && eccentricity > 1;
    const { P, Q } = buildPerifocalBasis(inclination_deg, raan_deg, argPeriapsis_deg);
    const points = [];

    if (isParabolic) {
      const q = perihelion_m;
      assertPositive(q, 'perihelion_m');
      const dMax = Math.sqrt(Math.max(0, maxRadius_m / q - 1));
      for (let k = 0; k <= steps; k += 1) {
        const D = -dMax + (2 * dMax * k) / steps;
        const xP = q * (1 - D * D);
        const yP = 2 * q * D;
        points.push([
          xP * P[0] + yP * Q[0],
          xP * P[1] + yP * Q[1],
          xP * P[2] + yP * Q[2],
        ]);
      }
    } else if (isHyperbolic) {
      let aAbs = semiMajorAxis_m !== null ? Math.abs(semiMajorAxis_m) : null;
      if (aAbs === null && perihelion_m !== null) aAbs = perihelion_m / (eccentricity - 1);
      assertPositive(aAbs, 'semiMajorAxis_m');
      const coshMax = Math.max(1, (maxRadius_m / aAbs + 1) / eccentricity);
      const hMax = Math.acosh(coshMax);
      const sqrtE2Minus1 = Math.sqrt(eccentricity * eccentricity - 1);
      for (let k = 0; k <= steps; k += 1) {
        const H = -hMax + (2 * hMax * k) / steps;
        const xP = aAbs * (eccentricity - Math.cosh(H));
        const yP = aAbs * sqrtE2Minus1 * Math.sinh(H);
        points.push([
          xP * P[0] + yP * Q[0],
          xP * P[1] + yP * Q[1],
          xP * P[2] + yP * Q[2],
        ]);
      }
    } else {
      let a = semiMajorAxis_m;
      if (a === null && perihelion_m !== null) a = perihelion_m / (1 - eccentricity);
      assertPositive(a, 'semiMajorAxis_m');
      const b = a * Math.sqrt(1 - eccentricity * eccentricity);
      for (let k = 0; k <= steps; k += 1) {
        // Uniform in Eccentric Anomaly E -> automatically refines perihelion curvature
        const E = (TWO_PI * k) / steps;
        const xP = a * (Math.cos(E) - eccentricity);
        const yP = b * Math.sin(E);
        points.push([
          xP * P[0] + yP * Q[0],
          xP * P[1] + yP * Q[1],
          xP * P[2] + yP * Q[2],
        ]);
      }
    }

    return { points, closed: !isParabolic && !isHyperbolic };
  }

  return Object.freeze({
    solveKeplerAnomaly,
    solveHyperbolicAnomaly,
    solveParabolicBarker,
    elementsToState,
    stateToElements,
    propagateUniversalState,
    sampleOrbitCurve,
    _math: Object.freeze({ stumpffC2C3, wrapTwoPi, buildPerifocalBasis }),
  });
}
