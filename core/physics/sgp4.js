/**
 * Pure Vallado / NORAD Spacetrack Report #3 Near-Earth SGP4 Propagator (pure, DOM-free).
 * Supports both standard NASA/NORAD Two-Line Elements (TLE) and CCSDS OMM JSON.
 * Constants: WGS-72 (consistent with official Spacetrack #3 / AFSPC operational TLE fits).
 * Explicitly tracks TLE epoch age and flags atmospheric-drag staleness (>7-14 days).
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertFinite, PhysicsValidationError } from '../errors.js';

const DEG2RAD = Math.PI / 180;
const TWO_PI = 2 * Math.PI;
const XPDOTP = 1440.0 / TWO_PI; // min/day / (2*pi)

// Official WGS-72 constants required by SGP4 TLE fitting
const WGS72 = {
  mu: 398600.8,
  radiusearthkm: 6378.135,
  xke: 60.0 / Math.sqrt((6378.135 * 6378.135 * 6378.135) / 398600.8),
  j2: 0.001082616,
  j3: -0.00000253881,
  j4: -0.00000165597,
};
WGS72.tumin = 1.0 / WGS72.xke;
WGS72.j3oj2 = WGS72.j3 / WGS72.j2;

export function computeTleChecksum(line) {
  let sum = 0;
  for (let i = 0; i < 68; i += 1) {
    const ch = line[i];
    if (ch >= '0' && ch <= '9') sum += Number(ch);
    else if (ch === '-') sum += 1;
  }
  return sum % 10;
}

function parseTleExponential(str) {
  const clean = str.trim();
  if (!clean) return 0;
  const m = clean.match(/^([+-]?)(\d{5})([+-]\d)$/);
  if (!m) {
    throw new PhysicsValidationError('INVALID_TLE', `Malformed TLE exponential field "${str}"`);
  }
  const sign = m[1] === '-' ? -1 : 1;
  const mant = Number(`0.${m[2]}`);
  const exp = Number(m[3]);
  return sign * mant * Math.pow(10, exp);
}

function daysFromYearAndDayOfYear(year, dayOfYear) {
  // Compute UTC JD at Jan 0.0 of `year` + dayOfYear
  const y = year - 1;
  const b = 2 - Math.floor(y / 100) + Math.floor(Math.floor(y / 100) / 4);
  const jdJan0 = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * 14) + 0 + b - 1524.5;
  return jdJan0 + dayOfYear;
}

export function createSgp4Module(constants = {}, framesModule = null) {
  const dayS = constants.day_s?.value ?? 86400;

  /**
   * Parse 2-line NORAD TLE into validated OMM-compatible parameters + WGS-72 SGP4 state.
   */
  function parseTle(line1, line2, { strictChecksum = true } = {}) {
    if (typeof line1 !== 'string' || typeof line2 !== 'string') {
      throw new PhysicsValidationError('INVALID_TLE', 'TLE line1 and line2 must be strings');
    }
    const l1 = line1.trim();
    const l2 = line2.trim();
    if (l1.length < 69 || l2.length < 69 || !l1.startsWith('1 ') || !l2.startsWith('2 ')) {
      throw new PhysicsValidationError('INVALID_TLE', 'TLE lines must be 69+ characters starting with "1 " and "2 "');
    }
    if (strictChecksum) {
      const c1 = computeTleChecksum(l1);
      const c2 = computeTleChecksum(l2);
      if (c1 !== Number(l1[68]) || c2 !== Number(l2[68])) {
        throw new PhysicsValidationError(
          'INVALID_TLE_CHECKSUM',
          `TLE checksum mismatch (line1 expected ${c1} got ${l1[68]}; line2 expected ${c2} got ${l2[68]})`,
        );
      }
    }

    const noradId = l1.slice(2, 7).trim();
    if (l2.slice(2, 7).trim() !== noradId) {
      throw new PhysicsValidationError('INVALID_TLE', `NORAD ID mismatch between TLE line 1 (${noradId}) and line 2`);
    }

    const epYr2 = Number(l1.slice(18, 20));
    const epochYear = epYr2 < 57 ? 2000 + epYr2 : 1900 + epYr2;
    const epochDays = Number(l1.slice(20, 32));
    const epochJD = daysFromYearAndDayOfYear(epochYear, epochDays);

    const bstar = parseTleExponential(l1.slice(53, 61));
    const ndot = Number(l1.slice(33, 43)) / (XPDOTP * 1440.0);
    const nddot = parseTleExponential(l1.slice(44, 52)) / (XPDOTP * 1440.0 * 1440.0);

    const inclo = Number(l2.slice(8, 16)) * DEG2RAD;
    const nodeo = Number(l2.slice(17, 25)) * DEG2RAD;
    const ecco = Number(`0.${l2.slice(26, 33).trim()}`);
    const argpo = Number(l2.slice(34, 42)) * DEG2RAD;
    const mo = Number(l2.slice(43, 51)) * DEG2RAD;
    const noKozai = Number(l2.slice(52, 63)) / XPDOTP; // rad/min

    return initSgp4Record({
      noradId,
      epochYear,
      epochDays,
      epochJD,
      bstar,
      ndot,
      nddot,
      inclo,
      nodeo,
      ecco,
      argpo,
      mo,
      no_kozai: noKozai,
    });
  }

  /**
   * Parse CCSDS OMM JSON object into SGP4 state record.
   */
  function parseOmm(omm) {
    if (!omm || typeof omm !== 'object') {
      throw new PhysicsValidationError('INVALID_OMM', 'OMM payload must be an object');
    }
    const noKozai = Number(omm.MEAN_MOTION) / XPDOTP;
    const ecco = Number(omm.ECCENTRICITY);
    const inclo = Number(omm.INCLINATION) * DEG2RAD;
    const nodeo = Number(omm.RA_OF_ASC_NODE) * DEG2RAD;
    const argpo = Number(omm.ARG_OF_PERICENTER) * DEG2RAD;
    const mo = Number(omm.MEAN_ANOMALY) * DEG2RAD;
    const bstar = Number(omm.BSTAR ?? 0);
    const epochMs = Date.parse(String(omm.EPOCH ?? '2000-01-01T12:00:00Z'));
    if (!Number.isFinite(epochMs)) {
      throw new PhysicsValidationError('INVALID_OMM', `Invalid OMM EPOCH "${String(omm.EPOCH)}"`);
    }
    const epochJD = epochMs / (dayS * 1000) + 2440587.5;
    return initSgp4Record({
      noradId: String(omm.NORAD_CAT_ID ?? 'OMM'),
      epochJD,
      bstar,
      ndot: Number(omm.MEAN_MOTION_DOT ?? 0) / (XPDOTP * 1440.0),
      nddot: 0,
      inclo,
      nodeo,
      ecco,
      argpo,
      mo,
      no_kozai: noKozai,
    });
  }

  /**
   * Vallado SGP4 Initialization (near-Earth LEO/MEO period < 225 min).
   */
  function initSgp4Record(raw) {
    assertFinite(raw.ecco, 'ecco');
    assertFinite(raw.no_kozai, 'no_kozai');
    if (raw.ecco < 0 || raw.ecco >= 1) {
      throw new PhysicsValidationError('OUT_OF_RANGE', `SGP4 eccentricity must lie in [0, 1) (received ${raw.ecco})`);
    }
    if (raw.no_kozai <= 0) {
      throw new PhysicsValidationError('NON_POSITIVE_VALUE', 'SGP4 mean motion must be positive');
    }

    const { mu, radiusearthkm, xke, j2, j4, j3oj2 } = WGS72;
    const x2o3 = 2.0 / 3.0;
    const cosio = Math.cos(raw.inclo);
    const cosio2 = cosio * cosio;
    const theta2 = cosio2;
    const x3thm1 = 3.0 * theta2 - 1.0;
    const x1mth2 = 1.0 - theta2;
    const x7thm1 = 7.0 * theta2 - 1.0;
    const eccsq = raw.ecco * raw.ecco;
    const omeosq = 1.0 - eccsq;
    const rteosq = Math.sqrt(omeosq);

    // Recover original mean motion (no_unkozai) and semi-major axis (aodp) from Kozai input
    const a1 = Math.pow(xke / raw.no_kozai, x2o3);
    const temp = ((1.5 * j2 * 0.5) * x3thm1) / (rteosq * omeosq);
    const del1 = temp / (a1 * a1);
    const a0 = a1 * (1.0 - del1 * (0.3333333333333333 + del1 * (1.0 + 1.345679012345679 * del1)));
    const del0 = temp / (a0 * a0);
    const noUnkozai = raw.no_kozai / (1.0 + del0);
    const aodp = a0 / (1.0 - del0);

    const periodMin = TWO_PI / noUnkozai;
    if (periodMin >= 225.0) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `SGP4 supports near-Earth orbits (< 225 min period; got ${periodMin.toFixed(1)} min — deep-space SDP4 required)`,
        { field: 'period_min', value: periodMin, max: 225.0 },
      );
    }

    const sinio = Math.sin(raw.inclo);
    const rp = aodp * (1.0 - raw.ecco);
    const perige = (rp - 1.0) * radiusearthkm;
    const isimp = rp < 220.0 / radiusearthkm + 1.0 ? 1 : 0;

    let sfour = 78.0 / radiusearthkm + 1.0;
    let qzms24 = Math.pow((120.0 - 78.0) / radiusearthkm, 4);
    if (perige < 156.0) {
      sfour = perige <= 98.0 ? 20.0 : perige - 78.0;
      qzms24 = Math.pow((120.0 - sfour) / radiusearthkm, 4);
      sfour = sfour / radiusearthkm + 1.0;
    }

    const pinvsq = 1.0 / (aodp * aodp * omeosq * omeosq);
    const tsi = 1.0 / (aodp - sfour);
    const eta = aodp * raw.ecco * tsi;
    const etasq = eta * eta;
    const eeta = raw.ecco * eta;
    const psisq = Math.abs(1.0 - etasq);
    const coef = qzms24 * Math.pow(tsi, 4);
    const coef1 = coef / Math.pow(psisq, 3.5);

    const cc2 =
      coef1 *
      noUnkozai *
      (aodp * (1.0 + 1.5 * etasq + eeta * (4.0 + etasq)) +
        ((0.375 * j2 * tsi) / psisq) * x3thm1 * (8.0 + 3.0 * etasq * (8.0 + etasq)));
    const cc1 = raw.bstar * cc2;
    const cc3 = raw.ecco > 1.0e-4 ? (-2.0 * coef * tsi * j3oj2 * noUnkozai * sinio) / raw.ecco : 0.0;
    const cc4 =
      2.0 *
      noUnkozai *
      coef1 *
      aodp *
      omeosq *
      (eta * (2.0 + 0.5 * etasq) +
        raw.ecco * (0.5 + 2.0 * etasq) -
        ((j2 * tsi) / (aodp * psisq)) *
          (-3.0 * x3thm1 * (1.0 - 2.0 * eeta + etasq * (1.5 - 0.5 * eeta)) +
            0.75 * x1mth2 * (2.0 * etasq - eeta * (1.0 + etasq)) * Math.cos(2.0 * raw.argpo)));
    const cc5 = 2.0 * coef1 * aodp * omeosq * (1.0 + 2.75 * (etasq + eeta) + eeta * etasq);

    const theta4 = theta2 * theta2;
    const temp1 = 1.5 * j2 * pinvsq * noUnkozai;
    const temp2 = 0.5 * temp1 * j2 * pinvsq;
    const temp3 = -0.46875 * j4 * pinvsq * pinvsq * noUnkozai;

    const mdot =
      noUnkozai +
      0.5 * temp1 * rteosq * x3thm1 +
      0.0625 * temp2 * rteosq * (13.0 - 78.0 * theta2 + 137.0 * theta4);
    const argpdot =
      -0.5 * temp1 * (1.0 - 5.0 * theta2) +
      0.0625 * temp2 * (7.0 - 114.0 * theta2 + 395.0 * theta4) +
      temp3 * (3.0 - 36.0 * theta2 + 49.0 * theta4);
    const xhdot1 = -temp1 * cosio;
    const nodedot =
      xhdot1 + (0.5 * temp2 * (4.0 - 19.0 * theta2) + 2.0 * temp3 * (3.0 - 7.0 * theta2)) * cosio;

    const omgcof = raw.bstar * cc3 * Math.cos(raw.argpo);
    const xmcof = raw.ecco > 1.0e-4 ? (-x2o3 * coef * raw.bstar) / eeta : 0.0;
    const nodecf = 3.5 * omeosq * xhdot1 * cc1;
    const t2cof = 1.5 * cc1;
    const xlcof =
      Math.abs(cosio + 1.0) > 1.5e-12
        ? (-0.25 * j3oj2 * sinio * (3.0 + 5.0 * cosio)) / (1.0 + cosio)
        : (-0.25 * j3oj2 * sinio * (3.0 + 5.0 * cosio)) / 1.5e-12;
    const aycof = -0.5 * j3oj2 * sinio;
    const delmo = Math.pow(1.0 + eta * Math.cos(raw.mo), 3);
    const sinmao = Math.sin(raw.mo);

    let d2 = 0.0;
    let d3 = 0.0;
    let d4 = 0.0;
    let t3cof = 0.0;
    let t4cof = 0.0;
    let t5cof = 0.0;
    if (isimp === 0) {
      const cc1sq = cc1 * cc1;
      d2 = 4.0 * aodp * tsi * cc1sq;
      const tempD = (d2 * tsi * cc1) / 3.0;
      d3 = (17.0 * aodp + sfour) * tempD;
      d4 = 0.5 * tempD * aodp * tsi * (221.0 * aodp + 31.0 * sfour) * cc1;
      t3cof = d2 + 2.0 * cc1sq;
      t4cof = 0.25 * (3.0 * d3 + cc1 * (12.0 * d2 + 10.0 * cc1sq));
      t5cof = 0.2 * (3.0 * d4 + 12.0 * cc1 * d3 + 6.0 * d2 * d2 + 15.0 * cc1sq * (2.0 * d2 + cc1sq));
    }

    return Object.freeze({
      ...raw,
      mu,
      radiusearthkm,
      xke,
      j2,
      aodp,
      noUnkozai,
      periodMin,
      isimp,
      cosio,
      sinio,
      con41: -x3thm1,
      x1mth2,
      x7thm1,
      cc1,
      cc4,
      cc5,
      d2,
      d3,
      d4,
      mdot,
      argpdot,
      nodedot,
      omgcof,
      xmcof,
      nodecf,
      t2cof,
      t3cof,
      t4cof,
      t5cof,
      xlcof,
      aycof,
      delmo,
      sinmao,
      eta,
    });
  }

  /**
   * Propagate initialized SGP4 record to tsince_min minutes after TLE epoch.
   * Returns geocentric TEME state (m, m/s) + J2000 Ecliptic/Equatorial transform when framesModule available.
   */
  function propagate(satrec, tsince_min = 0, { maxValidDays = 14 } = {}) {
    assertFinite(tsince_min, 'tsince_min');
    const {
      mu,
      radiusearthkm,
      xke,
      j2,
      isimp,
      ecco,
      argpo,
      nodeo,
      mo,
      noUnkozai,
      bstar,
      cc1,
      cc4,
      cc5,
      d2,
      d3,
      d4,
      mdot,
      argpdot,
      nodedot,
      omgcof,
      xmcof,
      nodecf,
      t2cof,
      t3cof,
      t4cof,
      t5cof,
      xlcof,
      aycof,
      delmo,
      sinmao,
      eta,
      cosio,
      sinio,
      con41,
      x1mth2,
      x7thm1,
    } = satrec;

    const xmdf = mo + mdot * tsince_min;
    const argpdf = argpo + argpdot * tsince_min;
    const nodedf = nodeo + nodedot * tsince_min;
    let argpm = argpdf;
    let mm = xmdf;
    const t2 = tsince_min * tsince_min;
    let nodem = nodedf + nodecf * t2;
    let tempa = 1.0 - cc1 * tsince_min;
    let tempe = bstar * cc4 * tsince_min;
    let templ = t2cof * t2;

    if (isimp === 0) {
      const delomg = omgcof * tsince_min;
      const delmtemp = 1.0 + eta * Math.cos(xmdf);
      const delm = xmcof * (delmtemp * delmtemp * delmtemp - delmo);
      const temp = delomg + delm;
      mm = xmdf + temp;
      argpm = argpdf - temp;
      const t3 = t2 * tsince_min;
      const t4 = t3 * tsince_min;
      tempa = tempa - d2 * t2 - d3 * t3 - d4 * t4;
      tempe = tempe + bstar * cc5 * (Math.sin(mm) - sinmao);
      templ = templ + t3cof * t3 + t4 * (t4cof + tsince_min * t5cof);
    }

    let nm = noUnkozai;
    let em = ecco;
    if (nm <= 0.0) {
      throw new PhysicsValidationError('ORBIT_DECAYED', 'Mean motion <= 0 during SGP4 propagation');
    }
    const am = Math.pow(xke / nm, 2.0 / 3.0) * tempa * tempa;
    nm = xke / Math.pow(am, 1.5);
    em = em - tempe;
    if (em >= 1.0 || em < -0.001) {
      throw new PhysicsValidationError('ORBIT_DECAYED', `SGP4 eccentricity out of bounds (${em}) — element extrapolated past orbital decay`);
    }
    if (em < 1.0e-6) em = 1.0e-6;

    mm = mm + noUnkozai * templ;
    const xlm = mm + argpm + nodem;
    nodem = nodem % TWO_PI;
    argpm = argpm % TWO_PI;
    const mmMod = (xlm - argpm - nodem) % TWO_PI;

    // Long periodics
    const axnl = em * Math.cos(argpm);
    const tempA = 1.0 / (am * (1.0 - em * em));
    const aynl = em * Math.sin(argpm) + tempA * aycof;
    const xl = mmMod + argpm + nodem + tempA * xlcof * axnl;

    // Solve generalized Kepler's equation U = (E+omega) - aynl*cos(U) + axnl*sin(U)
    const u = (xl - nodem) % TWO_PI;
    let eo1 = u;
    let sineo1 = 0;
    let coseo1 = 1;
    for (let iter = 0; iter < 12; iter += 1) {
      sineo1 = Math.sin(eo1);
      coseo1 = Math.cos(eo1);
      const tem5 = 1.0 - coseo1 * axnl - sineo1 * aynl;
      const dEo1 = (u - aynl * coseo1 + axnl * sineo1 - eo1) / tem5;
      const bounded = Math.max(-0.95, Math.min(0.95, dEo1));
      eo1 += bounded;
      if (Math.abs(bounded) < 1e-12) break;
    }

    const ecose = axnl * coseo1 + aynl * sineo1;
    const esine = axnl * sineo1 - aynl * coseo1;
    const el2 = axnl * axnl + aynl * aynl;
    const pl = am * (1.0 - el2);
    if (pl < 0.0) {
      throw new PhysicsValidationError('ORBIT_DECAYED', 'Semi-latus rectum < 0 — orbital decay boundary reached');
    }

    const rl = am * (1.0 - ecose);
    const rdotl = (Math.sqrt(am) * esine) / rl;
    const rvdotl = Math.sqrt(pl) / rl;
    const betal = Math.sqrt(1.0 - el2);
    const tempB = esine / (1.0 + betal);
    const sinu = (am / rl) * (sineo1 - aynl - axnl * tempB);
    const cosu = (am / rl) * (coseo1 - axnl + aynl * tempB);
    const su = Math.atan2(sinu, cosu);
    const sin2u = (cosu + cosu) * sinu;
    const cos2u = 1.0 - 2.0 * sinu * sinu;

    const temp1 = (0.5 * j2) / pl;
    const temp2 = temp1 / pl;
    const x3thm1 = -con41;

    // Short-period updates
    const rk = rl * (1.0 - 1.5 * temp2 * betal * x3thm1) + 0.5 * temp1 * x1mth2 * cos2u;
    const uk = su - 0.25 * temp2 * x7thm1 * sin2u;
    const xnodek = nodem + 1.5 * temp2 * cosio * sin2u;
    const xinck = satrec.inclo + 1.5 * temp2 * cosio * sinio * cos2u;
    const rdotk = rdotl - (nm * temp1 * x1mth2 * sin2u) / xke;
    const rvdotk = rvdotl + (nm * temp1 * (x1mth2 * cos2u + 1.5 * x3thm1)) / xke;

    // Orientation vectors
    const sinuk = Math.sin(uk);
    const cosuk = Math.cos(uk);
    const sinik = Math.sin(xinck);
    const cosik = Math.cos(xinck);
    const sinnok = Math.sin(xnodek);
    const cosnok = Math.cos(xnodek);

    const xmx = -sinnok * cosik;
    const xmy = cosnok * cosik;
    const ux = xmx * sinuk + cosnok * cosuk;
    const uy = xmy * sinuk + sinnok * cosuk;
    const uz = sinik * sinuk;
    const vx = xmx * cosuk - cosnok * sinuk;
    const vy = xmy * cosuk - sinnok * sinuk;
    const vz = sinik * cosuk;

    const vkmpersec = (radiusearthkm * xke) / 60.0;
    const rTemeKm = [rk * ux * radiusearthkm, rk * uy * radiusearthkm, rk * uz * radiusearthkm];
    const vTemeKms = [
      (rdotk * ux + rvdotk * vx) * vkmpersec,
      (rdotk * uy + rvdotk * vy) * vkmpersec,
      (rdotk * uz + rvdotk * vz) * vkmpersec,
    ];

    const rVecTeme_m = rTemeKm.map((x) => x * 1000);
    const vVecTeme_ms = vTemeKms.map((v) => v * 1000);
    const radius_km = Math.hypot(...rTemeKm);
    const altitude_km = radius_km - radiusearthkm;
    const speed_ms = Math.hypot(...vVecTeme_ms);

    const jdTarget = satrec.epochJD + tsince_min / 1440.0;
    const j2k = framesModule
      ? framesModule.temeToJ2000({ rVec: rVecTeme_m, vVec: vVecTeme_ms, jdTT: jdTarget })
      : { rEcl: rVecTeme_m, vEcl: vVecTeme_ms, rEq: rVecTeme_m, vEq: vVecTeme_ms };

    const epochAge_days = tsince_min / 1440.0;
    const absAge = Math.abs(epochAge_days);
    const staleness =
      absAge <= 3
        ? 'FRESH'
        : absAge <= maxValidDays
          ? 'AGING'
          : 'STALE';

    return createScienceResult({
      value: {
        noradId: satrec.noradId,
        epochJD: satrec.epochJD,
        targetJD: jdTarget,
        epochAge_days,
        staleness,
        maxValidDays,
        rVecTeme_m,
        vVecTeme_ms,
        rVecEqJ2000_m: j2k.rEq,
        vVecEqJ2000_ms: j2k.vEq,
        rVecEclJ2000_m: j2k.rEcl,
        vVecEclJ2000_ms: j2k.vEcl,
        altitude_km,
        radius_km,
        speed_ms,
        orbitalPeriod_min: satrec.periodMin,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'sgp4-leo-wgs72',
      validRange: `Near-Earth LEO orbit (<225 min period) within +/-${maxValidDays} d of TLE epoch`,
      approximationNote:
        staleness === 'STALE'
          ? `STALE ELEMENT (${absAge.toFixed(1)} d from TLE epoch): atmospheric drag & unmodeled maneuvers degrade LEO position by tens to hundreds of km!`
          : `Vallado SGP4 WGS-72 perturbation model (${absAge.toFixed(2)} d from epoch) transformed TEME -> J2000.`,
      sourceRef: 'Vallado et al. (2006) AIAA Revisiting Spacetrack Report #3',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    parseTle,
    parseOmm,
    initSgp4Record,
    propagate,
    computeTleChecksum,
  });
}
