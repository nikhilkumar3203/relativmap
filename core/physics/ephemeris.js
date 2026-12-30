/**
 * Analytical Solar System, Moon & Spacecraft Ephemeris Engine (pure, DOM-free).
 * Combines:
 *  - NASA JPL Standish (1992) osculating J2000 elements + centennial rates + b/c/s/f outer-planet
 *    Fourier series (valid ~3000 BCE to 3000 CE; flagged degraded outside +/-3000 yr).
 *  - Meeus Ch. 47 / ELP2000-82 truncated principal lunar periodic series + EMB->Earth barycenter offset.
 *  - Planetocentric major moons tilted onto host axial obliquity (Galilean, Saturnian, Triton).
 *  - Osculating dwarfs, NEAs, comets & hyperbolic interstellar/spacecraft orbits via kepler.js.
 *  - Near-Earth SGP4 LEO satellites (ISS, Hubble) + Sun-Earth L2 JWST halo approximation.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { assertFinite, PhysicsValidationError } from '../errors.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export const EPHEMERIS_VALIDITY = Object.freeze({
  VALIDATED: 'validated',
  APPROXIMATE: 'approximate',
  EXTRAPOLATED: 'extrapolated',
  EDUCATIONAL: 'educational',
  UNAVAILABLE: 'unavailable',
});

// Top 30 Longitude (Sigma_l in 1e-6 deg) + 20 Distance (Sigma_r in meters) + 16 Latitude (Sigma_b in 1e-6 deg)
// terms from Meeus "Astronomical Algorithms" Ch. 47 (derived from Chapront-Touze & Chapront ELP2000-82).
// Columns: [D, M, Mp, F, lonCoeff_uDeg, distCoeff_m]
const LUNAR_LR_TERMS = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
];

// [D, M, Mp, F, latCoeff_uDeg]
const LUNAR_B_TERMS = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
];

function rotatePlanetEquatorToEcliptic(rLoc, vLoc, axialTilt_deg = 0, tiltNodeLon_deg = 0) {
  if (!axialTilt_deg) return { rVec: rLoc, vVec: vLoc };
  const inc = axialTilt_deg * DEG2RAD;
  const node = tiltNodeLon_deg * DEG2RAD;
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  const cn = Math.cos(node);
  const sn = Math.sin(node);

  const rot = (v) => {
    // R_x(inc) then R_z(node)
    const x1 = v[0];
    const y1 = ci * v[1] - si * v[2];
    const z1 = si * v[1] + ci * v[2];
    return [cn * x1 - sn * y1, sn * x1 + cn * y1, z1];
  };
  return { rVec: rot(rLoc), vVec: rot(vLoc) };
}

export function createEphemerisModule(constants = {}, rawCatalog = {}, { time, kepler, sgp4, frames } = {}) {
  const gmSun = constants.GM_sun?.value ?? 1.3271244e20;
  const gmEarth = constants.GM_earth?.value ?? 3.986004418e14;
  const gmMoon = constants.GM_moon?.value ?? 4.902800066e12;
  const auM = constants.AU?.value ?? 149597870700;
  const dayS = constants.day_s?.value ?? 86400;
  const c = constants.c?.value ?? 299792458;

  const moonEarthMassFrac = gmMoon / (gmEarth + gmMoon);
  const baseBodies = deepFreeze(Array.isArray(rawCatalog.bodies) ? rawCatalog.bodies : []);
  const customBodies = new Map();
  let customVersion = 0;
  const epochSnapCache = new Map();

  // Cache parsed SGP4 records per body ID + TLE text so repeated frame ticks run in O(1)
  const sgp4Cache = new Map();

  function listBodies() {
    if (customBodies.size === 0) return baseBodies;
    return [...baseBodies, ...customBodies.values()];
  }

  function getBody(id) {
    return customBodies.get(id) ?? baseBodies.find((b) => b.id === id) ?? null;
  }

  function registerCustomBody(bodyDef) {
    if (!bodyDef || typeof bodyDef.id !== 'string' || !bodyDef.id.trim()) {
      throw new PhysicsValidationError('INVALID_BODY', 'Custom body requires non-empty id');
    }
    if (bodyDef.propagator === 'sgp4-leo' && !bodyDef.omm && !(bodyDef.tle?.line1 && bodyDef.tle?.line2)) {
      throw new PhysicsValidationError('INVALID_BODY', 'sgp4-leo custom body requires tle.line1/line2 or CCSDS omm object');
    }
    customBodies.set(bodyDef.id, deepFreeze(structuredClone(bodyDef)));
    sgp4Cache.delete(bodyDef.id);
    customVersion += 1;
    epochSnapCache.clear();
    return customBodies.get(bodyDef.id);
  }

  function unregisterCustomBody(bodyId) {
    if (!bodyId) return false;
    sgp4Cache.delete(bodyId);
    const deleted = customBodies.delete(bodyId);
    if (deleted) {
      customVersion += 1;
      epochSnapCache.clear();
    }
    return deleted;
  }

  function clearCustomBodies() {
    for (const id of customBodies.keys()) sgp4Cache.delete(id);
    if (customBodies.size > 0) {
      customVersion += 1;
      epochSnapCache.clear();
    }
    customBodies.clear();
  }

  function resolveTdbSplit(tdbInput) {
    if (tdbInput === undefined || tdbInput === null) return time.createSplitEpoch(2451545.0);
    return time.createSplitEpoch(tdbInput);
  }

  /**
   * Evaluate truncated Meeus Ch. 47 / ELP2000-82 geocentric ecliptic position (date-ecliptic, J2000 ~ within arcsec)
   * of Earth's Moon in meters.
   */
  function evalLunarGeocentricPos(tdbSplit) {
    const T = time.splitEpochToJulianCenturies(tdbSplit);
    const T2 = T * T;
    const T3 = T2 * T;
    const T4 = T3 * T;

    const lp = (218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000) % 360;
    const D = ((297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000) % 360) * DEG2RAD;
    const M = ((357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000) % 360) * DEG2RAD;
    const Mp = ((134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000) % 360) * DEG2RAD;
    const F = ((93.2720950 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000) % 360) * DEG2RAD;

    const A1 = ((119.75 + 131.849 * T) % 360) * DEG2RAD;
    const A2 = ((53.09 + 479264.290 * T) % 360) * DEG2RAD;
    const A3 = ((313.45 + 481266.484 * T) % 360) * DEG2RAD;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    const E2 = E * E;

    let sumL = 0;
    let sumR = 0;
    for (let i = 0; i < LUNAR_LR_TERMS.length; i += 1) {
      const [cD, cM, cMp, cF, lAmp, rAmp] = LUNAR_LR_TERMS[i];
      const arg = cD * D + cM * M + cMp * Mp + cF * F;
      const eFac = Math.abs(cM) === 1 ? E : Math.abs(cM) === 2 ? E2 : 1;
      sumL += lAmp * eFac * Math.sin(arg);
      if (rAmp !== 0) sumR += rAmp * eFac * Math.cos(arg);
    }
    // Additive Jupiter/Venus/flattening corrections (Meeus eq. 47.2)
    sumL += 3958 * Math.sin(A1) + 1962 * Math.sin(lp * DEG2RAD - F) + 318 * Math.sin(A2);

    let sumB = 0;
    for (let i = 0; i < LUNAR_B_TERMS.length; i += 1) {
      const [cD, cM, cMp, cF, bAmp] = LUNAR_B_TERMS[i];
      const arg = cD * D + cM * M + cMp * Mp + cF * F;
      const eFac = Math.abs(cM) === 1 ? E : Math.abs(cM) === 2 ? E2 : 1;
      sumB += bAmp * eFac * Math.sin(arg);
    }
    sumB += -2235 * Math.sin(lp * DEG2RAD) + 382 * Math.sin(A3) + 175 * Math.sin(A1 - F) + 175 * Math.sin(A1 + F) + 127 * Math.sin(lp * DEG2RAD - Mp) - 115 * Math.sin(lp * DEG2RAD + Mp);

    const lonDeg = lp + sumL / 1e6;
    const latDeg = sumB / 1e6;
    const dist_m = 385000560 + sumR;

    const lam = lonDeg * DEG2RAD;
    const bet = latDeg * DEG2RAD;
    const cosB = Math.cos(bet);
    return {
      rVec: [dist_m * cosB * Math.cos(lam), dist_m * cosB * Math.sin(lam), dist_m * Math.sin(bet)],
      lonDeg: ((lonDeg % 360) + 360) % 360,
      latDeg,
      dist_m,
    };
  }

  function evalLunarGeocentricState(tdbSplit) {
    const dt = 60; // +/- 60s central velocity difference (< 0.01 mm/s error vs orbit curvature)
    const center = evalLunarGeocentricPos(tdbSplit);
    const prev = evalLunarGeocentricPos(time.advanceSplitEpoch(tdbSplit, -dt)).rVec;
    const next = evalLunarGeocentricPos(time.advanceSplitEpoch(tdbSplit, dt)).rVec;
    const vVec = [(next[0] - prev[0]) / (2 * dt), (next[1] - prev[1]) / (2 * dt), (next[2] - prev[2]) / (2 * dt)];
    return { ...center, vVec };
  }

  /**
   * Evaluate Standish J2000 planetary elements (+ b,c,s,f terms for outer planets) at TDB epoch.
   */
  function evalStandishHelioState(body, tdbSplit) {
    const el = body.elements;
    const T = time.splitEpochToJulianCenturies(tdbSplit);
    const a_AU = el.a_AU + (el.aDot ?? 0) * T;
    const e = Math.max(0, Math.min(0.999999, el.e + (el.eDot ?? 0) * T));
    const i_deg = el.i_deg + (el.iDot ?? 0) * T;
    const Omega_deg = el.Omega_deg + (el.OmegaDot ?? 0) * T;
    const varpi_deg = el.varpi_deg + (el.varpiDot ?? 0) * T;
    const L_deg = el.L_deg + (el.LDot ?? 0) * T;

    const omega_deg = varpi_deg - Omega_deg;
    let M_deg = L_deg - varpi_deg;
    if (body.propagator === 'standish-fourier') {
      const fT = ((el.f ?? 0) * T) * DEG2RAD;
      M_deg += (el.b ?? 0) * T * T + (el.c ?? 0) * Math.cos(fT) + (el.s ?? 0) * Math.sin(fT);
    }

    const res = kepler.elementsToState({
      semiMajorAxis_m: Math.max(0.01, a_AU) * auM,
      eccentricity: e,
      inclination_deg: i_deg,
      raan_deg: Omega_deg,
      argPeriapsis_deg: omega_deg,
      meanAnomaly_deg: M_deg,
      mu_m3s2: gmSun,
    });

    // Standish Table 2a covers 1800-2050 CE (T in [-2, +0.51]); Table 2b covers 3000 BCE-3000 CE (T in [-50, +10])
    const isFourier = body.propagator === 'standish-fourier';
    let validityStatus = EPHEMERIS_VALIDITY.VALIDATED;
    let outOfFitSpan = false;
    let validityNote = 'Inside Standish (1992) Table 2a primary 1800–2050 CE fit interval.';

    if (Math.abs(T) > 50000) {
      validityStatus = EPHEMERIS_VALIDITY.UNAVAILABLE;
      outOfFitSpan = true;
      validityNote = 'Beyond ±5 Myr Solar System Lyapunov horizon: deterministic orbital phase is unavailable.';
    } else if (T < -50 || T > 10) {
      validityStatus = EPHEMERIS_VALIDITY.EXTRAPOLATED;
      outOfFitSpan = true;
      validityNote = `Extrapolated ${Math.round(Math.abs(T) * 100)} yr from J2000: outside Standish 3000 BCE–3000 CE fit span.`;
    } else if (!isFourier && (T < -5 || T > 5)) {
      validityStatus = EPHEMERIS_VALIDITY.EXTRAPOLATED;
      outOfFitSpan = true;
      validityNote = 'Outside linear inner-planet Table 2a span (1800–2050 CE): multi-millennium secular elements extrapolated.';
    } else if (T < -2 || T > 0.51) {
      validityStatus = EPHEMERIS_VALIDITY.APPROXIMATE;
      outOfFitSpan = false;
      validityNote = isFourier
        ? 'Inside Standish Table 2b outer-planet Fourier span (3000 BCE–3000 CE).'
        : 'Outside primary 1800–2050 CE Table 2a span: approximate secular drift only.';
    }

    return {
      rVec: res.value.rVec,
      vVec: res.value.vVec,
      elements: { a_AU, e, i_deg, Omega_deg, omega_deg, M_deg, trueAnomaly_deg: res.value.trueAnomaly_deg },
      validityStatus,
      validityNote,
      outOfFitSpan,
    };
  }

  function evalOsculatingHelioState(body, tdbSplit) {
    const el = body.elements;
    const T = time.splitEpochToJulianCenturies(tdbSplit);
    const parentBody = body.parentId && body.parentId !== 'sun' ? getBody(body.parentId) : null;
    const muParent = parentBody?.gm_m3s2 ?? gmSun;

    if (body.propagator === 'kepler-hyperbolic' || (el.e ?? 0) > 1) {
      const periSplit = time.createSplitEpoch(el.perihelionJD);
      const dt_s = time.compareSplitEpochs(tdbSplit, periSplit) * dayS;
      const res = kepler.elementsToState({
        semiMajorAxis_m: el.a_AU * auM,
        eccentricity: el.e,
        inclination_deg: el.i_deg,
        raan_deg: el.Omega_deg,
        argPeriapsis_deg: el.omega_deg,
        dtFromPeriapsis_s: dt_s,
        mu_m3s2: muParent,
      });
      const absDays = Math.abs(dt_s / dayS);
      const validityStatus =
        Math.abs(T) > 50000
          ? EPHEMERIS_VALIDITY.UNAVAILABLE
          : absDays > 36525
            ? EPHEMERIS_VALIDITY.EXTRAPOLATED
            : EPHEMERIS_VALIDITY.APPROXIMATE;
      return {
        rVec: res.value.rVec,
        vVec: res.value.vVec,
        elements: { a_AU: el.a_AU, e: el.e, i_deg: el.i_deg, Omega_deg: el.Omega_deg, omega_deg: el.omega_deg, trueAnomaly_deg: res.value.trueAnomaly_deg },
        validityStatus,
        validityNote: body.perturbationWarning ?? 'Two-body hyperbolic orbit around Sun (planetary perturbations excluded).',
        outOfFitSpan: absDays > 36525,
      };
    }

    const a_m = el.a_AU ? el.a_AU * auM : (el.a_km ?? 1e5) * 1000;
    const nRadPerDay = el.period_days ? (2 * Math.PI) / el.period_days : Math.sqrt(muParent / (a_m * a_m * a_m)) * dayS;
    const epochSplit = time.createSplitEpoch(el.epochJD);
    const dtDays = time.compareSplitEpochs(tdbSplit, epochSplit);
    const M_deg = (el.M0_deg ?? 0) + (nRadPerDay * dtDays) * RAD2DEG;
    const res = kepler.elementsToState({
      semiMajorAxis_m: a_m,
      eccentricity: el.e,
      inclination_deg: el.i_deg,
      raan_deg: el.Omega_deg,
      argPeriapsis_deg: el.omega_deg,
      meanAnomaly_deg: M_deg,
      mu_m3s2: muParent,
    });
    const absDtDays = Math.abs(dtDays);
    const flybyExceeded = Boolean(body.id === 'apophis' && dtDays > 15);
    const spanWarn = flybyExceeded || (Boolean(body.perturbationWarning) && absDtDays > 3652.5);
    let validityStatus = EPHEMERIS_VALIDITY.VALIDATED;
    if (Math.abs(T) > 50000) validityStatus = EPHEMERIS_VALIDITY.UNAVAILABLE;
    else if (flybyExceeded || absDtDays > 3652.5) validityStatus = EPHEMERIS_VALIDITY.EXTRAPOLATED;
    else if (absDtDays > 365.25) validityStatus = EPHEMERIS_VALIDITY.APPROXIMATE;

    return {
      rVec: res.value.rVec,
      vVec: res.value.vVec,
      elements: { a_AU: a_m / auM, e: el.e, i_deg: el.i_deg, Omega_deg: el.Omega_deg, omega_deg: el.omega_deg, M_deg, trueAnomaly_deg: res.value.trueAnomaly_deg },
      validityStatus,
      validityNote: body.perturbationWarning ?? `Two-body Keplerian osculating at JD ${el.epochJD}.`,
      outOfFitSpan: spanWarn,
    };
  }

  function evalSpacecraftHelioState(body, tdbSplit, earthState) {
    const jd = time.splitEpochToJD(tdbSplit);
    if (body.propagator === 'sgp4-leo') {
      if (!sgp4) {
        throw new PhysicsValidationError('MISSING_DEPENDENCY', 'sgp4 module required for LEO spacecraft propagation');
      }
      let satrec = sgp4Cache.get(body.id);
      if (!satrec) {
        satrec = body.omm
          ? sgp4.parseOmm(body.omm)
          : sgp4.parseTle(body.tle.line1, body.tle.line2, { strictChecksum: true });
        sgp4Cache.set(body.id, satrec);
      }
      const satEpochSplit = time.createSplitEpoch(satrec.epochJD);
      const epochAge_days = time.compareSplitEpochs(tdbSplit, satEpochSplit);
      const tsinceMin = epochAge_days * 1440.0;
      if (Math.abs(epochAge_days) <= 90) {
        try {
          const res = sgp4.propagate(satrec, tsinceMin, { maxValidDays: body.maxValidDays ?? 14 });
          const rRel = res.value.rVecEclJ2000_m;
          const vRel = res.value.vVecEclJ2000_ms;
          const stTag = res.value.staleness;
          const validityStatus =
            stTag === 'FRESH'
              ? EPHEMERIS_VALIDITY.VALIDATED
              : stTag === 'AGING'
                ? EPHEMERIS_VALIDITY.APPROXIMATE
                : EPHEMERIS_VALIDITY.EXTRAPOLATED;
          return {
            rVec: [earthState.rVec[0] + rRel[0], earthState.rVec[1] + rRel[1], earthState.rVec[2] + rRel[2]],
            vVec: [earthState.vVec[0] + vRel[0], earthState.vVec[1] + vRel[1], earthState.vVec[2] + vRel[2]],
            rRel_m: rRel,
            vRel_ms: vRel,
            relSpeed_kms: res.value.speed_ms / 1000,
            altitude_km: res.value.altitude_km,
            staleness: stTag,
            epochAge_days: res.value.epochAge_days,
            validityStatus,
            validityNote: res.approximationNote,
            outOfFitSpan: stTag === 'STALE',
            tierOverride: ACCURACY_TIERS.WEAK_FIELD_APPROX,
          };
        } catch {
          // Falls through cleanly to epoch-clamped unperturbed Kepler ring if drag decays trajectory
        }
      }

      // Far-epoch fallback (>= 90 d from TLE epoch): avoid unphysical secular atmospheric decay blow-up
      const elSat = kepler.elementsToState({
        semiMajorAxis_m: satrec.aodp * 6378135,
        eccentricity: satrec.ecco,
        inclination_deg: (satrec.inclo * 180) / Math.PI,
        raan_deg: (satrec.nodeo * 180) / Math.PI,
        argPeriapsis_deg: (satrec.argpo * 180) / Math.PI,
        meanAnomaly_deg: ((satrec.mo + satrec.noUnkozai * tsinceMin) * 180) / Math.PI,
        mu_m3s2: gmEarth,
      });
      const j2k = frames.temeToJ2000({ rVec: elSat.value.rVec, vVec: elSat.value.vVec, jdTT: tdbSplit });
      const rRel = j2k.rEcl;
      const vRel = j2k.vEcl;
      return {
        rVec: [earthState.rVec[0] + rRel[0], earthState.rVec[1] + rRel[1], earthState.rVec[2] + rRel[2]],
        vVec: [earthState.vVec[0] + vRel[0], earthState.vVec[1] + vRel[1], earthState.vVec[2] + vRel[2]],
        rRel_m: rRel,
        vRel_ms: vRel,
        relSpeed_kms: Math.hypot(...vRel) / 1000,
        altitude_km: elSat.value.r_m / 1000 - 6371,
        staleness: 'UNVALIDATED_FAR_EPOCH',
        epochAge_days,
        validityStatus: EPHEMERIS_VALIDITY.EDUCATIONAL,
        validityNote: `Bundled TLE is ${Math.abs(epochAge_days).toFixed(0)} d away from epoch (limit ±14 d): SGP4 drag decay invalid; rendering schematic orbital shell only. Import fresh offline TLE JSON for real live overhead tracking.`,
        outOfFitSpan: true,
        tierOverride: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
      };
    }

    // JWST Sun-Earth L2 Halo Schematic Approximation
    if (body.propagator === 'l2-halo-approx') {
      const el = body.elements;
      const rE = Math.hypot(earthState.rVec[0], earthState.rVec[1], earthState.rVec[2]);
      const ux = earthState.rVec[0] / rE;
      const uy = earthState.rVec[1] / rE;
      const uz = earthState.rVec[2] / rE;
      // Tangent unit vector in ecliptic plane
      const tx = -uy;
      const ty = ux;
      const elSplit = time.createSplitEpoch(el.epochJD);
      const dtL2Days = time.compareSplitEpochs(tdbSplit, elSplit);
      const phase = (dtL2Days / el.period_days) * 2 * Math.PI;
      const l2Off = el.l2Offset_AU * auM;
      const dxIn = (el.haloAmpInPlane_km * 1000) * Math.cos(phase);
      const dxCross = (el.haloAmpCross_km * 1000) * Math.sin(phase);
      const dz = (el.haloAmpZ_km * 1000) * Math.cos(phase);
      const rRel = [
        ux * (l2Off + dxIn) + tx * dxCross,
        uy * (l2Off + dxIn) + ty * dxCross,
        uz * (l2Off + dxIn) + dz,
      ];
      return {
        rVec: [earthState.rVec[0] + rRel[0], earthState.rVec[1] + rRel[1], earthState.rVec[2] + rRel[2]],
        vVec: [...earthState.vVec],
        rRel_m: rRel,
        validityStatus: EPHEMERIS_VALIDITY.EDUCATIONAL,
        validityNote: body.perturbationWarning,
        outOfFitSpan: false,
        tierOverride: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
      };
    }

    return evalOsculatingHelioState(body, tdbSplit);
  }

  /**
   * Compute full state snapshot for every body at TDB epoch.
   * frameOrigin: 'helio' (Sun at [0,0,0]) | 'ssb' (Solar System Barycenter at [0,0,0])
   */
  function getAllStatesAtEpoch(tdbInput, { frameOrigin = 'helio' } = {}) {
    if (frameOrigin !== 'helio' && frameOrigin !== 'ssb') {
      throw new PhysicsValidationError('INVALID_FRAME_ORIGIN', `frameOrigin must be 'helio' or 'ssb' (received ${frameOrigin})`);
    }
    const tdbSplit = resolveTdbSplit(tdbInput);
    const cacheKey = `${tdbSplit.jdInt}:${tdbSplit.dayFrac}:${frameOrigin}:${customVersion}`;
    const cached = epochSnapCache.get(cacheKey);
    if (cached) return cached;
    const catalog = listBodies();

    const sunHelio = { rVec: [0, 0, 0], vVec: [0, 0, 0] };
    const helioStates = new Map();

    // Pass 1: Planets, Dwarfs, Asteroids, Comets & Moon
    const embBody = getBody('earth');
    const embState = evalStandishHelioState(embBody, tdbSplit);
    const moonGeo = evalLunarGeocentricState(tdbSplit);

    // True Earth center offset from Earth-Moon Barycenter
    const earthHelio = {
      rVec: [
        embState.rVec[0] - moonEarthMassFrac * moonGeo.rVec[0],
        embState.rVec[1] - moonEarthMassFrac * moonGeo.rVec[1],
        embState.rVec[2] - moonEarthMassFrac * moonGeo.rVec[2],
      ],
      vVec: [
        embState.vVec[0] - moonEarthMassFrac * moonGeo.vVec[0],
        embState.vVec[1] - moonEarthMassFrac * moonGeo.vVec[1],
        embState.vVec[2] - moonEarthMassFrac * moonGeo.vVec[2],
      ],
      elements: embState.elements,
      validityNote: embState.validityNote,
      outOfFitSpan: embState.outOfFitSpan,
    };

    const tLunar = time.splitEpochToJulianCenturies(tdbSplit);
    const lunarOutOfSpan = tLunar < -50 || tLunar > 20;
    const lunarStatus =
      Math.abs(tLunar) > 50000
        ? EPHEMERIS_VALIDITY.UNAVAILABLE
        : lunarOutOfSpan
          ? EPHEMERIS_VALIDITY.EXTRAPOLATED
          : Math.abs(tLunar) <= 5
            ? EPHEMERIS_VALIDITY.VALIDATED
            : EPHEMERIS_VALIDITY.APPROXIMATE;

    helioStates.set('sun', {
      id: 'sun',
      name: 'Sun',
      kind: 'star',
      isArtificial: false,
      ...sunHelio,
      rRel_m: [0, 0, 0],
      outOfFitSpan: false,
      validityStatus: EPHEMERIS_VALIDITY.VALIDATED,
      validityNote: 'Origin in heliocentric frame; wobbles ~1-2 R_sun around SSB.',
    });
    helioStates.set('earth', { id: 'earth', name: 'Earth', kind: 'planet', isArtificial: false, ...earthHelio, rRel_m: earthHelio.rVec, validityStatus: embState.validityStatus });
    helioStates.set('moon', {
      id: 'moon',
      name: 'Moon',
      kind: 'moon',
      isArtificial: false,
      rVec: [
        earthHelio.rVec[0] + moonGeo.rVec[0],
        earthHelio.rVec[1] + moonGeo.rVec[1],
        earthHelio.rVec[2] + moonGeo.rVec[2],
      ],
      vVec: [
        earthHelio.vVec[0] + moonGeo.vVec[0],
        earthHelio.vVec[1] + moonGeo.vVec[1],
        earthHelio.vVec[2] + moonGeo.vVec[2],
      ],
      rRel_m: moonGeo.rVec,
      vRel_ms: moonGeo.vVec,
      relSpeed_kms: Math.hypot(...moonGeo.vVec) / 1000,
      geocentricDist_km: moonGeo.dist_m / 1000,
      geocentricLon_deg: moonGeo.lonDeg,
      geocentricLat_deg: moonGeo.latDeg,
      validityStatus: lunarStatus,
      outOfFitSpan: lunarOutOfSpan,
      validityNote: 'Meeus Ch. 47 / ELP2000-82 principal lunar series (~10 arcsec precision 1500–2500 CE).',
    });

    for (const body of catalog) {
      if (body.id === 'sun' || body.id === 'earth' || body.id === 'moon') continue;
      if (body.propagator === 'standish' || body.propagator === 'standish-fourier') {
        const s = evalStandishHelioState(body, tdbSplit);
        helioStates.set(body.id, { id: body.id, name: body.name, kind: body.kind, isArtificial: false, ...s, rRel_m: s.rVec });
      } else if (body.propagator === 'kepler-osculating' || body.propagator === 'kepler-hyperbolic') {
        const s = evalOsculatingHelioState(body, tdbSplit);
        helioStates.set(body.id, { id: body.id, name: body.name, kind: body.kind, isArtificial: Boolean(body.isArtificial), ...s, rRel_m: s.rVec });
      }
    }

    // Pass 2: Planetocentric Moons & Earth-referenced Spacecraft
    for (const body of catalog) {
      if (helioStates.has(body.id)) continue;
      if (body.propagator === 'planetocentric-kepler') {
        const parent = getBody(body.parentId);
        const parentState = helioStates.get(body.parentId);
        const rawRel = evalOsculatingHelioState(body, tdbSplit);
        const rot = rotatePlanetEquatorToEcliptic(rawRel.rVec, rawRel.vVec, parent?.axialTilt_deg ?? 0, parent?.tiltNodeLon_deg ?? 0);
        helioStates.set(body.id, {
          id: body.id,
          name: body.name,
          kind: body.kind,
          isArtificial: Boolean(body.isArtificial),
          rVec: [
            parentState.rVec[0] + rot.rVec[0],
            parentState.rVec[1] + rot.rVec[1],
            parentState.rVec[2] + rot.rVec[2],
          ],
          vVec: [
            parentState.vVec[0] + rot.vVec[0],
            parentState.vVec[1] + rot.vVec[1],
            parentState.vVec[2] + rot.vVec[2],
          ],
          rRel_m: rot.rVec,
          vRel_ms: rot.vVec,
          relSpeed_kms: Math.hypot(...rot.vVec) / 1000,
          validityStatus: parentState.validityStatus ?? EPHEMERIS_VALIDITY.APPROXIMATE,
          outOfFitSpan: parentState.outOfFitSpan,
          validityNote: body.perturbationWarning ?? `Planetocentric Keplerian ${body.isArtificial ? 'reference orbit' : 'moon'} (${body.resonanceLabel ?? 'mean elements'}) rotated by ${parent?.axialTilt_deg ?? 0} deg host obliquity.`,
        });
      } else if (body.kind === 'spacecraft') {
        const s = evalSpacecraftHelioState(body, tdbSplit, earthHelio);
        helioStates.set(body.id, { id: body.id, name: body.name, kind: body.kind, isArtificial: true, ...s });
      }
    }

    // Compute Solar System Barycenter offset from weighted planetary masses
    let totalMu = gmSun;
    let sumMuX = 0;
    let sumMuY = 0;
    let sumMuZ = 0;
    let sumMuVx = 0;
    let sumMuVy = 0;
    let sumMuVz = 0;
    for (const body of catalog) {
      if (body.kind !== 'planet' && body.kind !== 'dwarf-planet') continue;
      const mu = body.gm_m3s2 ?? 0;
      const st = helioStates.get(body.id);
      if (!st || mu <= 0) continue;
      totalMu += mu;
      sumMuX += mu * st.rVec[0];
      sumMuY += mu * st.rVec[1];
      sumMuZ += mu * st.rVec[2];
      sumMuVx += mu * st.vVec[0];
      sumMuVy += mu * st.vVec[1];
      sumMuVz += mu * st.vVec[2];
    }
    const rSsbOffset = [sumMuX / totalMu, sumMuY / totalMu, sumMuZ / totalMu];
    const vSsbOffset = [sumMuVx / totalMu, sumMuVy / totalMu, sumMuVz / totalMu];

    const out = {};
    for (const [id, st] of helioStates.entries()) {
      const rVec = frameOrigin === 'ssb'
        ? [st.rVec[0] - rSsbOffset[0], st.rVec[1] - rSsbOffset[1], st.rVec[2] - rSsbOffset[2]]
        : st.rVec;
      const vVec = frameOrigin === 'ssb'
        ? [st.vVec[0] - vSsbOffset[0], st.vVec[1] - vSsbOffset[1], st.vVec[2] - vSsbOffset[2]]
        : st.vVec;
      const rHelio = Math.hypot(...st.rVec);
      out[id] = {
        ...st,
        rVec,
        vVec,
        speed_ms: Math.hypot(...vVec),
        speed_kms: Math.hypot(...vVec) / 1000,
        heliocentricDist_AU: rHelio / auM,
        heliocentricDist_m: rHelio,
      };
    }

    const scienceRes = createScienceResult({
      value: {
        splitEpoch: { jdInt: tdbSplit.jdInt, dayFrac: tdbSplit.dayFrac },
        jdTdb: time.splitEpochToJD(tdbSplit),
        julianCenturiesJ2000: time.splitEpochToJulianCenturies(tdbSplit),
        frame: 'HEJ2000',
        frameOrigin,
        ssbSunOffset_m: Math.hypot(...rSsbOffset),
        ssbSunOffset_rSun: Math.hypot(...rSsbOffset) / (constants.R_sun?.value ?? 695700000),
        bodyCount: Object.keys(out).length,
        bodies: out,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'ephem-standish-elp-hybrid',
      validRange: 'Best inside 1800-2050 CE (+/-3000 yr Standish outer terms; LEO TLE +/-14 d)',
      approximationNote: 'Hybrid analytical solar system ephemeris: JPL Standish planetary elements + Meeus/ELP2000-82 Moon + Keplerian satellites/minor bodies + SGP4 LEO spacecraft.',
      sourceRef: rawCatalog.attribution ?? 'Standish (1992); Meeus Ch. 47; Vallado SGP4; JPL SBDB',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
    if (epochSnapCache.size >= 4) {
      const oldestKey = epochSnapCache.keys().next().value;
      if (oldestKey !== undefined) epochSnapCache.delete(oldestKey);
    }
    epochSnapCache.set(cacheKey, scienceRes);
    return scienceRes;
  }

  /**
   * Instantaneous Euclidean separation, light-travel time, and angular separation between two bodies as seen from an observer.
   */
  function evaluateRelativeGeometry(targetId, referenceId = 'earth', tdbInput, { observerId = 'earth', frameOrigin = 'helio' } = {}) {
    const all = getAllStatesAtEpoch(tdbInput, { frameOrigin });
    const target = all.value.bodies[targetId];
    const ref = all.value.bodies[referenceId];
    const obs = all.value.bodies[observerId];
    if (!target || !ref || !obs) {
      throw new PhysicsValidationError('UNKNOWN_BODY', `Missing body in relative geometry (${targetId}, ${referenceId}, ${observerId})`);
    }
    const dx = target.rVec[0] - ref.rVec[0];
    const dy = target.rVec[1] - ref.rVec[1];
    const dz = target.rVec[2] - ref.rVec[2];
    const distance_m = Math.hypot(dx, dy, dz);

    // Geocentric/observer angular separation between target and reference
    const ax = target.rVec[0] - obs.rVec[0];
    const ay = target.rVec[1] - obs.rVec[1];
    const az = target.rVec[2] - obs.rVec[2];
    const bx = ref.rVec[0] - obs.rVec[0];
    const by = ref.rVec[1] - obs.rVec[1];
    const bz = ref.rVec[2] - obs.rVec[2];
    const na = Math.hypot(ax, ay, az);
    const nb = Math.hypot(bx, by, bz);
    let angularSep_deg = 0;
    if (na > 0 && nb > 0) {
      const cosAng = Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (na * nb)));
      angularSep_deg = Math.acos(cosAng) * RAD2DEG;
    }

    return createScienceResult({
      value: {
        targetId,
        referenceId,
        observerId,
        jdTdb: all.value.jdTdb,
        distance_m,
        distance_AU: distance_m / auM,
        distance_km: distance_m / 1000,
        oneWayLightTime_s: distance_m / c,
        roundTripLightTime_s: (2 * distance_m) / c,
        angularSep_deg,
        targetBody: target,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'ephem-standish-elp-hybrid',
      validRange: 'Analytical hybrid ephemeris geometry in HEJ2000 frame',
      approximationNote: 'Instantaneous coordinate separation at selected TDB epoch; use causal light-time solver in Stage TF-6 for emission retardation.',
      sourceRef: 'Standish (1992); Meeus Ch. 47; IAU 2012 AU',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    catalog: rawCatalog,
    listBodies,
    getBody,
    registerCustomBody,
    unregisterCustomBody,
    clearCustomBodies,
    evalLunarGeocentricPos,
    getAllStatesAtEpoch,
    evaluateRelativeGeometry,
  });
}
