/**
 * RelativMap TIMEFLOW Stage 6 (v5.8.0) Orbital Transfer & Relativistic Mission Planner.
 * Pure, DOM-free ES module implementing:
 *  - Circular-coplanar Hohmann Transfer planner (Δv1, Δv2, phase angle, synodic wait)
 *  - Universal-Variable Lambert Solver (using Stumpff c2/c3 from kepler.js with 180° collinearity guard)
 *  - Relativistic 1g Torchship Brachistochrone Trajectory Evaluator (wrapping journeys.brachistochroneJourney)
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertPositive, assertFinite, PhysicsValidationError } from '../errors.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

function norm2Pi(rad) {
  return ((rad % TWO_PI) + TWO_PI) % TWO_PI;
}

function normPi(rad) {
  let a = norm2Pi(rad);
  if (a > Math.PI) a -= TWO_PI;
  return a;
}

function vecSub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vecAdd(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function vecScale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function vecDot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function vecMag(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}

export function createTransferModule(constants = {}, keplerModule = null, journeysModule = null) {
  const stumpffC2C3 = keplerModule?._math?.stumpffC2C3 ?? keplerModule?.stumpffC2C3;
  const propagateState = keplerModule?.propagateUniversalState;
  if (!keplerModule || typeof stumpffC2C3 !== 'function' || typeof propagateState !== 'function') {
    throw new PhysicsValidationError('MISSING_DEPENDENCY', 'transfer module requires keplerModule');
  }
  const gmSun = constants.GM_sun?.value ?? 1.32712440018e20;
  const auM = constants.AU?.value ?? 149597870700;
  const dayS = constants.day_s?.value ?? 86400;
  const g0 = constants.g0?.value ?? 9.80665;

  /**
   * Plan a circular-coplanar Hohmann transfer between two orbits around central `mu_m3s2`.
   */
  function planHohmannTransfer({
    originOrbitR_m = null,
    targetOrbitR_m = null,
    originLon_rad = null,
    targetLon_rad = null,
    originPos_m = null,
    targetPos_m = null,
    mu_m3s2 = gmSun,
    samples = 56,
  } = {}) {
    assertPositive(mu_m3s2, 'mu_m3s2');

    let r1 = originOrbitR_m;
    let lon1 = originLon_rad ?? 0;
    if (isVec3(originPos_m)) {
      if (!Number.isFinite(r1) || r1 <= 0) r1 = vecMag(originPos_m);
      if (originLon_rad === null || originLon_rad === undefined) lon1 = Math.atan2(originPos_m[1], originPos_m[0]);
    }
    let r2 = targetOrbitR_m;
    let lon2 = targetLon_rad ?? 0;
    if (isVec3(targetPos_m)) {
      if (!Number.isFinite(r2) || r2 <= 0) r2 = vecMag(targetPos_m);
      if (targetLon_rad === null || targetLon_rad === undefined) lon2 = Math.atan2(targetPos_m[1], targetPos_m[0]);
    }

    assertPositive(r1, 'originOrbitR_m');
    assertPositive(r2, 'targetOrbitR_m');

    const aT = 0.5 * (r1 + r2);
    const eT = Math.abs(r2 - r1) / (r1 + r2);
    const vc1 = Math.sqrt(mu_m3s2 / r1);
    const vc2 = Math.sqrt(mu_m3s2 / r2);
    const vt1 = Math.sqrt(mu_m3s2 * (2 / r1 - 1 / aT));
    const vt2 = Math.sqrt(mu_m3s2 * (2 / r2 - 1 / aT));

    const dvDepSigned = vt1 - vc1;
    const dvArrSigned = vc2 - vt2;
    const dv1 = Math.abs(dvDepSigned);
    const dv2 = Math.abs(dvArrSigned);
    const dvTotal = dv1 + dv2;
    const tof_s = Math.PI * Math.sqrt((aT * aT * aT) / mu_m3s2);

    const n1 = Math.sqrt(mu_m3s2 / (r1 * r1 * r1));
    const n2 = Math.sqrt(mu_m3s2 / (r2 * r2 * r2));
    const reqPhaseRad = normPi(Math.PI - n2 * tof_s);
    const curPhaseRad = normPi(lon2 - lon1);
    const synodicRate = Math.abs(n1 - n2);
    let waitTime_s = 0;
    if (synodicRate > 1e-16) {
      // Relative angular separation phi = lon2 - lon1 evolves at d(phi)/dt = n2 - n1.
      const deltaAngle = n2 > n1
        ? norm2Pi(reqPhaseRad - curPhaseRad)
        : norm2Pi(curPhaseRad - reqPhaseRad);
      waitTime_s = deltaAngle / synodicRate;
    }

    // Build heliocentric half-ellipse in ecliptic/origin plane rotated from originLon_rad -> originLon_rad + pi
    const tiltZ = isVec3(originPos_m) ? (originPos_m[2] / Math.max(1, vecMag(originPos_m))) : 0;
    const isOutward = r2 >= r1;
    const pSemilatus = aT * (1 - eT * eT);
    const nPts = Math.max(16, Math.min(96, Math.trunc(samples)));
    const pointsHelio_m = [];
    for (let i = 0; i <= nPts; i += 1) {
      const frac = i / nPts;
      const nu = isOutward ? frac * Math.PI : Math.PI + frac * Math.PI;
      const rNu = pSemilatus / Math.max(1e-6, 1 + eT * Math.cos(nu));
      const ang = lon1 + (nu - (isOutward ? 0 : Math.PI));
      const x = rNu * Math.cos(ang);
      const y = rNu * Math.sin(ang);
      const z = rNu * tiltZ * Math.cos(frac * Math.PI);
      pointsHelio_m.push([x, y, z]);
    }

    return createScienceResult({
      value: {
        mode: 'hohmann',
        r1_m: r1,
        r2_m: r2,
        r1_AU: r1 / auM,
        r2_AU: r2 / auM,
        aTransfer_m: aT,
        aTransfer_AU: aT / auM,
        eTransfer: eT,
        vCircularOrigin_ms: vc1,
        vCircularTarget_ms: vc2,
        vTransferDep_ms: vt1,
        vTransferArr_ms: vt2,
        dvDeparture_ms: dv1,
        dvArrival_ms: dv2,
        dvTotal_ms: dvTotal,
        dvTotal_kms: dvTotal / 1000,
        tof_s,
        tof_days: tof_s / dayS,
        requiredPhase_deg: reqPhaseRad * RAD2DEG,
        currentPhase_deg: curPhaseRad * RAD2DEG,
        phaseError_deg: normPi(curPhaseRad - reqPhaseRad) * RAD2DEG,
        waitTime_s,
        waitDays: waitTime_s / dayS,
        synodicPeriod_days: synodicRate > 1e-16 ? TWO_PI / (synodicRate * dayS) : null,
        pointsHelio_m,
      },
      unit: 'm/s',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'hohmann-circular-coplanar',
      validRange: 'Two-body circular coplanar approximation between coaxial orbits (r1, r2 > 0)',
      approximationNote: 'Assumes circular coplanar orbits and impulsive tangential burns at periapsis/apoapsis; neglects planetary eccentricity, inclination, and capture/escape Oberth burns.',
      sourceRef: 'Bate, Mueller & White, Fundamentals of Astrodynamics (Ch. 3)',
      representation: REPRESENTATIONS.CALCULATION,
    });
  }

  /**
   * Solve the 2-body Universal-Variable Lambert Boundary Value Problem (r1 -> r2 in time tof_s).
   * Includes clean 180-degree collinearity fallback guard and Stumpff evaluation via kepler.js.
   */
  function solveLambertUniversal({
    r1Vec_m,
    r2Vec_m,
    tof_s,
    mu_m3s2 = gmSun,
    prograde = true,
    v1Origin_ms = null,
    v2Target_ms = null,
    maxIter = 64,
    samples = 56,
  } = {}) {
    if (!isVec3(r1Vec_m) || !isVec3(r2Vec_m)) {
      throw new PhysicsValidationError('INVALID_STATE_VEC', 'r1Vec_m and r2Vec_m must be 3-vectors');
    }
    assertPositive(tof_s, 'tof_s');
    assertPositive(mu_m3s2, 'mu_m3s2');

    const r1 = vecMag(r1Vec_m);
    const r2 = vecMag(r2Vec_m);
    if (r1 <= 1e-3 || r2 <= 1e-3) {
      throw new PhysicsValidationError('DEGENERATE_RADIUS', 'Origin/target radius must be positive');
    }

    const r2Eff = [...r2Vec_m];
    const cosDnuRaw = Math.max(-1, Math.min(1, vecDot(r1Vec_m, r2Eff) / (r1 * r2)));
    const cross = vecCross(r1Vec_m, r2Eff);
    let dnu = Math.acos(cosDnuRaw);
    if (prograde) {
      if (cross[2] < 0) dnu = TWO_PI - dnu;
    } else if (cross[2] >= 0) {
      dnu = TWO_PI - dnu;
    }

    // Collinear 0° or 180° guard: perturb slightly out of ecliptic-XY/normal so orbital plane & A stay finite
    let collinearGuardApplied = false;
    if (Math.abs(dnu - Math.PI) < 2e-4 || dnu < 2e-4 || TWO_PI - dnu < 2e-4) {
      collinearGuardApplied = true;
      const tiltAxis = Math.abs(r1Vec_m[2] / r1) < 0.9 ? [0, 0, 1] : [0, 1, 0];
      const ortho = vecCross(tiltAxis, r1Vec_m);
      const oMag = Math.max(1e-6, vecMag(ortho));
      const epsLen = r2 * 4e-4 * (prograde ? 1 : -1);
      r2Eff[0] += (ortho[0] / oMag) * epsLen;
      r2Eff[1] += (ortho[1] / oMag) * epsLen;
      r2Eff[2] += (ortho[2] / oMag) * epsLen;
    }

    const r2EffMag = vecMag(r2Eff);
    const cosDnu = Math.max(-0.99999999, Math.min(0.99999999, vecDot(r1Vec_m, r2Eff) / (r1 * r2EffMag)));
    const crossEff = vecCross(r1Vec_m, r2Eff);
    let dnuEff = Math.acos(cosDnu);
    if (prograde) {
      if (crossEff[2] < 0) dnuEff = TWO_PI - dnuEff;
    } else if (crossEff[2] >= 0) {
      dnuEff = TWO_PI - dnuEff;
    }

    const sinDnu = Math.sin(dnuEff);
    const A = sinDnu * Math.sqrt((r1 * r2EffMag) / Math.max(1e-12, 1 - cosDnu));
    if (!Number.isFinite(A) || Math.abs(A) < 1e-6) {
      throw new PhysicsValidationError('COLLINEAR_LAMBERT', 'Degenerate Lambert geometry (A ≈ 0)');
    }

    const sqrtMu = Math.sqrt(mu_m3s2);
    const targetChiT = sqrtMu * tof_s;

    const evalY = (z) => {
      const { c2, c3 } = stumpffC2C3(z);
      const sc2 = Math.sqrt(Math.max(1e-16, c2));
      return { y: r1 + r2EffMag + (A * (z * c3 - 1)) / sc2, c2, c3 };
    };

    const evalF = (z) => {
      const { y, c2, c3 } = evalY(z);
      if (!Number.isFinite(y) || y <= 0) return { valid: false, y, c2, c3, F: -targetChiT };
      const ratio = y / Math.max(1e-16, c2);
      const x = Math.sqrt(ratio);
      const F = x * x * x * c3 + A * Math.sqrt(y) - targetChiT;
      return { valid: true, y, c2, c3, F };
    };

    // Bracket single-rev solution safely on valid domain where y(z) > 0
    // Mathematical identity: F(z) strictly increases on (z_min, 4*pi^2).
    let zLow = 0;
    let zHigh = TWO_PI * TWO_PI * 0.9999; // 4 * pi^2 * 0.9999
    const fAtZero = evalF(0);

    if (fAtZero.valid && fAtZero.F <= 0) {
      // Elliptic / Parabolic: root lies strictly in [0, 4*pi^2)
      zLow = 0;
    } else {
      // Hyperbolic (or near-zero y(0)): step downward cleanly in z <= 0 ONLY
      let lastValidHigh = fAtZero.valid ? 0 : 0.25;
      let stepZ = -1;
      for (let k = 0; k < 50; k += 1) {
        const zCand = stepZ;
        const ev = evalF(zCand);
        if (ev.valid) {
          if (ev.F <= 0) {
            zLow = zCand;
            zHigh = lastValidHigh;
            break;
          }
          lastValidHigh = zCand;
          stepZ *= 2;
        } else {
          // Crossed y(z)=0 boundary between zCand and lastValidHigh; narrow cleanly into y > 0 with F <= 0
          let a = zCand;
          let b = lastValidHigh;
          for (let m = 0; m < 40; m += 1) {
            const mid = 0.5 * (a + b);
            const evM = evalF(mid);
            if (evM.valid) {
              b = mid;
              if (evM.F <= 0) {
                zLow = mid;
                zHigh = lastValidHigh;
                break;
              }
            } else {
              a = mid;
            }
          }
          if (zLow >= lastValidHigh) zLow = b;
          zHigh = lastValidHigh;
          break;
        }
      }
    }

    // Ensure zHigh has valid y > 0 and F >= 0
    for (let k = 0; k < 30; k += 1) {
      const ev = evalF(zHigh);
      if (ev.valid && ev.F >= 0) break;
      if (!ev.valid) {
        zHigh = 0.5 * (zLow + zHigh);
      } else {
        zHigh = zHigh + 0.5 * (TWO_PI * TWO_PI - zHigh);
      }
    }

    let z = 0.5 * (zLow + zHigh);
    let best = evalF(z);
    for (let iter = 0; iter < maxIter; iter += 1) {
      z = 0.5 * (zLow + zHigh);
      best = evalF(z);
      if (!best.valid) {
        if (A > 0) zLow = z;
        else zHigh = z;
        continue;
      }
      if (Math.abs(best.F) <= 1e-10 * Math.max(1, targetChiT) || Math.abs(zHigh - zLow) < 1e-12) {
        break;
      }
      if (best.F < 0) zLow = z;
      else zHigh = z;
    }

    if (!best.valid || best.y <= 0) {
      throw new PhysicsValidationError('LAMBERT_NO_CONVERGENCE', 'Lambert universal solver failed to bracket y(z) > 0');
    }

    const y = best.y;
    const f = 1 - y / r1;
    const g = A * Math.sqrt(y / mu_m3s2);
    const gDot = 1 - y / r2EffMag;
    if (Math.abs(g) < 1e-9) {
      throw new PhysicsValidationError('LAMBERT_SINGULAR_G', 'Singular g coefficient in Lambert solution');
    }

    const v1Vec = vecScale(vecSub(r2Eff, vecScale(r1Vec_m, f)), 1 / g);
    const v2Vec = vecScale(vecSub(vecScale(r2Eff, gDot), r1Vec_m), 1 / g);

    // Compute conic elements of the solution arc + sample 3D points via kepler.propagateUniversalState
    const v1Mag = vecMag(v1Vec);
    const specEnergy = 0.5 * v1Mag * v1Mag - mu_m3s2 / r1;
    const a_m = Math.abs(specEnergy) > 1e-14 ? -mu_m3s2 / (2 * specEnergy) : Infinity;
    const hVec = vecCross(r1Vec_m, v1Vec);
    const hMag = vecMag(hVec);
    const rDotV = vecDot(r1Vec_m, v1Vec);
    const eVec = vecScale(vecSub(vecScale(r1Vec_m, v1Mag * v1Mag - mu_m3s2 / r1), vecScale(v1Vec, rDotV)), 1 / mu_m3s2);
    const e = vecMag(eVec);

    const nPts = Math.max(12, Math.min(96, Math.trunc(samples)));
    const pointsHelio_m = [];
    for (let i = 0; i <= nPts; i += 1) {
      const tFrac = (i / nPts) * tof_s;
      const prop = propagateState({ rVec: r1Vec_m, vVec: v1Vec, mu_m3s2, dt_s: tFrac }).value;
      pointsHelio_m.push(prop.rVec);
    }

    const endCheck = pointsHelio_m[pointsHelio_m.length - 1];
    const closureResidual_m = vecMag(vecSub(endCheck, r2Vec_m));

    const dvDep_ms = isVec3(v1Origin_ms) ? vecMag(vecSub(v1Vec, v1Origin_ms)) : v1Mag;
    const dvArr_ms = isVec3(v2Target_ms) ? vecMag(vecSub(v2Target_ms, v2Vec)) : vecMag(v2Vec);
    const dvTotal_ms = isVec3(v1Origin_ms) && isVec3(v2Target_ms) ? dvDep_ms + dvArr_ms : null;

    return createScienceResult({
      value: {
        mode: 'lambert',
        prograde: Boolean(prograde),
        collinearGuardApplied,
        tof_s,
        tof_days: tof_s / dayS,
        deltaNu_deg: dnuEff * RAD2DEG,
        zUniversal: z,
        a_m,
        a_AU: Number.isFinite(a_m) ? a_m / auM : null,
        e,
        hMag_m2s: hMag,
        v1Vec_ms: v1Vec,
        v2Vec_ms: v2Vec,
        v1Speed_ms: v1Mag,
        v2Speed_ms: vecMag(v2Vec),
        dvDeparture_ms: isVec3(v1Origin_ms) ? dvDep_ms : null,
        dvArrival_ms: isVec3(v2Target_ms) ? dvArr_ms : null,
        dvTotal_ms,
        dvTotal_kms: dvTotal_ms !== null ? dvTotal_ms / 1000 : null,
        closureResidual_m,
        pointsHelio_m,
      },
      unit: 'm/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'lambert-universal-stumpff',
      validRange: 'Single-revolution 2-body universal-variable boundary problem (elliptic, parabolic, hyperbolic)',
      approximationNote: collinearGuardApplied
        ? '180°/0° collinear boundary encountered; infinitesimal out-of-plane guard applied cleanly.'
        : 'Exact 2-body Keplerian universal-variable transfer connecting r1 -> r2 in specified TOF.',
      sourceRef: 'Bate, Mueller & White, Fundamentals of Astrodynamics (Ch. 5); Stumpff c2/c3',
      representation: REPRESENTATIONS.CALCULATION,
    });
  }

  /**
   * Evaluate a continuous 1g Relativistic Torchship Brachistochrone trajectory between two 3D points.
   */
  function evaluateTorchshipTransfer({ originVec_m, targetVec_m, accel_ms2 = g0, samples = 40 } = {}) {
    if (!journeysModule || typeof journeysModule.brachistochroneJourney !== 'function') {
      throw new PhysicsValidationError('MISSING_DEPENDENCY', 'journeysModule required for 1g Torchship transfer');
    }
    if (!isVec3(originVec_m) || !isVec3(targetVec_m)) {
      throw new PhysicsValidationError('INVALID_STATE_VEC', 'originVec_m and targetVec_m must be 3-vectors');
    }
    assertPositive(accel_ms2, 'accel_ms2');

    const diff = vecSub(targetVec_m, originVec_m);
    const distance_m = vecMag(diff);
    assertPositive(distance_m, 'distance_m');

    const brach = journeysModule.brachistochroneJourney(distance_m, accel_ms2);
    const bv = brach.value;
    const dirUnit = vecScale(diff, 1 / distance_m);

    const nPts = Math.max(8, Math.min(80, Math.trunc(samples)));
    const pointsHelio_m = [];
    for (let i = 0; i <= nPts; i += 1) {
      const f = i / nPts;
      pointsHelio_m.push(vecAdd(originVec_m, vecScale(diff, f)));
    }

    return createScienceResult({
      value: {
        mode: 'torchship',
        accel_ms2,
        accel_g: accel_ms2 / g0,
        distance_m,
        distance_AU: distance_m / auM,
        dirUnit,
        originVec_m: [...originVec_m],
        targetVec_m: [...targetVec_m],
        coordTime_s: bv.coordTime_s,
        coordTime_days: bv.coordTime_s / dayS,
        properTime_s: bv.properTime_s,
        properTime_days: bv.properTime_s / dayS,
        timeDilationDiff_s: bv.coordTime_s - bv.properTime_s,
        peakBeta: bv.peakBeta,
        peakGamma: bv.peakGamma,
        peakOneMinusBeta: bv.peakOneMinusBeta,
        peakSpeed_kms: (bv.peakBeta * (constants.c?.value ?? 299792458)) / 1000,
        peakKineticEnergyPerKg_J: bv.peakKineticEnergyPerKg_J,
        flipPoint_m: vecAdd(originVec_m, vecScale(diff, 0.5)),
        pointsHelio_m,
      },
      unit: 's',
      tier: ACCURACY_TIERS.HYPOTHETICAL,
      scientificLevel: 5,
      model: 'torchship-brachistochrone-sr',
      validRange: 'Flat-Minkowski straight-line continuous constant proper acceleration + midpoint flip',
      approximationNote: 'HYPOTHETICAL fusion/antimatter-class constant 1g flip-burn brachistochrone trajectory; illustrates Special Relativistic proper time vs coordinate time.',
      sourceRef: 'Taylor & Wheeler, Spacetime Physics; Misner, Thorne & Wheeler Ch. 6',
      representation: REPRESENTATIONS.MODEL,
    });
  }

  /**
   * Compute transfer plan directly from two TIMEFLOW snapshot bodies + optimal/custom TOF.
   */
  function planTransferBetweenBodies({
    originState,
    targetState,
    mode = 'lambert',
    tof_days = null,
    prograde = true,
    accel_ms2 = g0,
    mu_m3s2 = gmSun,
  } = {}) {
    if (!originState?.rVec || !targetState?.rVec) {
      throw new PhysicsValidationError('MISSING_BODY', 'Origin and Target states required');
    }
    if (mode === 'torchship') {
      return evaluateTorchshipTransfer({
        originVec_m: originState.rVec,
        targetVec_m: targetState.rVec,
        accel_ms2,
      });
    }
    const hohmann = planHohmannTransfer({
      originPos_m: originState.rVec,
      targetPos_m: targetState.rVec,
      mu_m3s2,
    });
    if (mode === 'hohmann') return hohmann;

    const effTofS = Number.isFinite(tof_days) && tof_days > 0
      ? tof_days * dayS
      : hohmann.value.tof_s;

    const lam = solveLambertUniversal({
      r1Vec_m: originState.rVec,
      r2Vec_m: targetState.rVec,
      tof_s: effTofS,
      mu_m3s2,
      prograde,
      v1Origin_ms: originState.vVec ?? null,
      v2Target_ms: targetState.vVec ?? null,
    });

    return createScienceResult({
      ...lam,
      value: {
        ...lam.value,
        originId: originState.id ?? null,
        targetId: targetState.id ?? null,
        hohmannRefDv_kms: hohmann.value.dvTotal_kms,
        hohmannRefTof_days: hohmann.value.tof_days,
      },
    });
  }

  return Object.freeze({
    planHohmannTransfer,
    solveLambertUniversal,
    evaluateTorchshipTransfer,
    planTransferBetweenBodies,
  });
}
