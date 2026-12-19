/**
 * Astronomical Time Scales, Calendars & Float64 Split-Epoch Accumulator (pure, DOM-free).
 * Implements:
 *  - Twin-component Float64 Split Julian Date { jdInt, dayFrac } with dayFrac in [0, 1)
 *    preserving ~10 ps sub-day precision across +/- 10 billion years without ULP stagnation.
 *  - Proleptic Gregorian / Julian astronomical calendar conversions (Meeus Ch. 7 / Fliegel).
 *  - IERS Bulletin C leap-second table (UTC <-> TAI, 1972-2017+) & historical Delta-T spline.
 *  - TT = TAI + 32.184 s & analytical Fairhead-Bretagnon / USNO TDB - TT periodic terms.
 *  - Frame-rate-independent Kahan-compensated speed accumulator & custom multiplier parser.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { assertFinite, assertRange, PhysicsValidationError } from '../errors.js';

// Documented IERS Bulletin C TAI - UTC steps since 1972-01-01 (JD at 00:00:00 UTC)
export const IERS_LEAP_SECONDS = deepFreeze([
  { jdUtc: 2441317.5, isoDate: '1972-01-01', taiMinusUtc_s: 10 },
  { jdUtc: 2441499.5, isoDate: '1972-07-01', taiMinusUtc_s: 11 },
  { jdUtc: 2441683.5, isoDate: '1973-01-01', taiMinusUtc_s: 12 },
  { jdUtc: 2442048.5, isoDate: '1974-01-01', taiMinusUtc_s: 13 },
  { jdUtc: 2442413.5, isoDate: '1975-01-01', taiMinusUtc_s: 14 },
  { jdUtc: 2442778.5, isoDate: '1976-01-01', taiMinusUtc_s: 15 },
  { jdUtc: 2443144.5, isoDate: '1977-01-01', taiMinusUtc_s: 16 },
  { jdUtc: 2443509.5, isoDate: '1978-01-01', taiMinusUtc_s: 17 },
  { jdUtc: 2443874.5, isoDate: '1979-01-01', taiMinusUtc_s: 18 },
  { jdUtc: 2444239.5, isoDate: '1980-01-01', taiMinusUtc_s: 19 },
  { jdUtc: 2444786.5, isoDate: '1981-07-01', taiMinusUtc_s: 20 },
  { jdUtc: 2445151.5, isoDate: '1982-07-01', taiMinusUtc_s: 21 },
  { jdUtc: 2445516.5, isoDate: '1983-07-01', taiMinusUtc_s: 22 },
  { jdUtc: 2446247.5, isoDate: '1985-07-01', taiMinusUtc_s: 23 },
  { jdUtc: 2447161.5, isoDate: '1988-01-01', taiMinusUtc_s: 24 },
  { jdUtc: 2447892.5, isoDate: '1990-01-01', taiMinusUtc_s: 25 },
  { jdUtc: 2448257.5, isoDate: '1991-01-01', taiMinusUtc_s: 26 },
  { jdUtc: 2448804.5, isoDate: '1992-07-01', taiMinusUtc_s: 27 },
  { jdUtc: 2449169.5, isoDate: '1993-07-01', taiMinusUtc_s: 28 },
  { jdUtc: 2449534.5, isoDate: '1994-07-01', taiMinusUtc_s: 29 },
  { jdUtc: 2450083.5, isoDate: '1996-01-01', taiMinusUtc_s: 30 },
  { jdUtc: 2450630.5, isoDate: '1997-07-01', taiMinusUtc_s: 31 },
  { jdUtc: 2451179.5, isoDate: '1999-01-01', taiMinusUtc_s: 32 },
  { jdUtc: 2453736.5, isoDate: '2006-01-01', taiMinusUtc_s: 33 },
  { jdUtc: 2454832.5, isoDate: '2009-01-01', taiMinusUtc_s: 34 },
  { jdUtc: 2456109.5, isoDate: '2012-07-01', taiMinusUtc_s: 35 },
  { jdUtc: 2457204.5, isoDate: '2015-07-01', taiMinusUtc_s: 36 },
  { jdUtc: 2457754.5, isoDate: '2017-01-01', taiMinusUtc_s: 37 },
]);

export const TIMEFLOW_SPEED_PRESETS = deepFreeze([
  { id: 'pause', label: '0x Pause', multiplier: 0, regime: 'real-time' },
  { id: '0.1x', label: '0.1x', multiplier: 0.1, regime: 'real-time' },
  { id: '1x', label: '1x Real', multiplier: 1, regime: 'real-time' },
  { id: '60x', label: '60x (1m/s)', multiplier: 60, regime: 'real-time' },
  { id: '3600x', label: '3,600x (1h/s)', multiplier: 3600, regime: 'orbital-ephemeris' },
  { id: '86400x', label: '1 day/s', multiplier: 86400, regime: 'orbital-ephemeris' },
  { id: '604800x', label: '1 wk/s', multiplier: 604800, regime: 'orbital-ephemeris' },
  { id: '2629800x', label: '1 mo/s', multiplier: 2629800, regime: 'orbital-ephemeris' },
  { id: '1yr', label: '1 yr/s', multiplier: 31557600, regime: 'orbital-ephemeris' },
  { id: '100yr', label: '1 century/s', multiplier: 3155760000, regime: 'secular-millennia' },
  { id: '1000yr', label: '1 kyr/s', multiplier: 31557600000, regime: 'secular-millennia' },
  { id: '1Myr', label: '1 Myr/s', multiplier: 3.15576e13, regime: 'lyapunov-chaos-envelope' },
  { id: '100Myr', label: '100 Myr/s', multiplier: 3.15576e15, regime: 'lyapunov-chaos-envelope' },
]);

export function createTimeModule(constants = {}) {
  const dayS = constants.day_s?.value ?? 86400;
  const julianYearS = constants.julian_year_s?.value ?? 31557600;
  const jdJ2000 = constants.JD_J2000?.value ?? 2451545.0;
  const mjdOffset = constants.MJD_OFFSET?.value ?? 2400000.5;
  const ttMinusTai_s = constants.TT_MINUS_TAI_s?.value ?? 32.184;
  const jdIntJ2000 = Math.trunc(jdJ2000);

  /**
   * Normalizes { jdInt, dayFrac } so jdInt is integer and 0 <= dayFrac < 1.
   * Integer precision holds cleanly up to +/- 10 billion years (|jdInt| < 9e15).
   */
  function normalizeSplitEpoch(jdInt = jdIntJ2000, dayFrac = 0) {
    assertFinite(jdInt, 'jdInt');
    assertFinite(dayFrac, 'dayFrac');

    const wholeFromInt = Math.floor(jdInt);
    let frac = dayFrac + (jdInt - wholeFromInt);
    const extra = Math.floor(frac);
    let whole = wholeFromInt + extra;
    frac -= extra;

    // Guard float rounding at boundary (e.g. -1e-17 or 1.0)
    if (frac >= 1.0) {
      whole += 1;
      frac = 0;
    } else if (frac < 0) {
      whole -= 1;
      frac += 1;
    }
    if (Math.abs(whole) > 9e15) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'Split Julian epoch exceeds Float64 exact integer range (~10^10 yr)', {
        field: 'jdInt',
        value: whole,
      });
    }
    return { jdInt: whole, dayFrac: frac === 0 ? 0 : frac };
  }

  function createSplitEpoch(jd = jdJ2000) {
    if (jd && typeof jd === 'object' && 'jdInt' in jd) {
      return normalizeSplitEpoch(jd.jdInt, jd.dayFrac ?? 0);
    }
    assertFinite(jd, 'jd');
    return normalizeSplitEpoch(Math.floor(jd), jd - Math.floor(jd));
  }

  function splitEpochToJD(split) {
    const s = createSplitEpoch(split);
    return s.jdInt + s.dayFrac;
  }

  function splitEpochToMJD(split) {
    const s = createSplitEpoch(split);
    return (s.jdInt - 2400000) + (s.dayFrac - 0.5);
  }

  function splitEpochToJ2000Days(split) {
    const s = createSplitEpoch(split);
    return (s.jdInt - jdIntJ2000) + s.dayFrac;
  }

  function splitEpochToJ2000Seconds(split) {
    return splitEpochToJ2000Days(split) * dayS;
  }

  function splitEpochToJulianCenturies(split) {
    return splitEpochToJ2000Days(split) / 36525.0;
  }

  function advanceSplitEpoch(split, deltaSeconds) {
    assertFinite(deltaSeconds, 'deltaSeconds');
    const s = createSplitEpoch(split);
    const wholeDays = Math.trunc(deltaSeconds / dayS);
    const remSec = deltaSeconds - wholeDays * dayS;
    return normalizeSplitEpoch(s.jdInt + wholeDays, s.dayFrac + remSec / dayS);
  }

  function compareSplitEpochs(a, b) {
    const sa = createSplitEpoch(a);
    const sb = createSplitEpoch(b);
    return (sa.jdInt - sb.jdInt) + (sa.dayFrac - sb.dayFrac);
  }

  /**
   * Astronomical calendar (Gregorian from 1582-10-15, optional proleptic Gregorian) -> Split JD.
   * Year numbering is astronomical (Year 0 = 1 BCE, Year -1 = 2 BCE).
   */
  function calendarToSplitJD({
    year = 2000,
    month = 1,
    day = 1,
    hour = 12,
    minute = 0,
    second = 0,
    prolepticGregorian = false,
  } = {}) {
    assertFinite(year, 'year');
    assertRange(month, 1, 12, 'month');
    assertRange(day, 1, 31, 'day');
    assertRange(hour, 0, 23, 'hour');
    assertRange(minute, 0, 60, 'minute');
    assertRange(second, 0, 61, 'second'); // allows 60.x during UTC leap seconds

    const yInt = Math.trunc(year);
    const mInt = Math.trunc(month);
    const dInt = Math.trunc(day);

    let y = yInt;
    let m = mInt;
    if (m <= 2) {
      y -= 1;
      m += 12;
    }

    const isGregorian =
      prolepticGregorian ||
      yInt > 1582 ||
      (yInt === 1582 && (mInt > 10 || (mInt === 10 && dInt >= 15)));

    let b = 0;
    if (isGregorian) {
      const a = Math.floor(y / 100);
      b = 2 - a + Math.floor(a / 4);
    }

    // Meeus Ch. 7 integer day at noon (12:00:00) using -1524 offset
    const jdNoon =
      Math.floor(365.25 * (y + 4716)) +
      Math.floor(30.6001 * (m + 1)) +
      dInt +
      b -
      1524;

    const fracFromNoon = (hour - 12 + minute / 60 + second / 3600) / 24;
    return normalizeSplitEpoch(jdNoon, fracFromNoon);
  }

  /**
   * Split JD -> Calendar date components & formatted ISO-like string.
   */
  function splitJDToCalendar(split, { prolepticGregorian = false } = {}) {
    const s = createSplitEpoch(split);
    // Add 0.5 day to shift JD noon epoch to midnight
    const shifted = normalizeSplitEpoch(s.jdInt, s.dayFrac + 0.5);
    const z = shifted.jdInt;
    const f = shifted.dayFrac;

    let a = z;
    if (prolepticGregorian || z >= 2299161) {
      const alpha = Math.floor((z - 1867216.25) / 36524.25);
      a = z + 1 + alpha - Math.floor(alpha / 4);
    }
    const b = a + 1524;
    const c = Math.floor((b - 122.1) / 365.25);
    const d = Math.floor(365.25 * c);
    const e = Math.floor((b - d) / 30.6001);

    const day = b - d - Math.floor(30.6001 * e);
    const month = e < 14 ? e - 1 : e - 13;
    const year = month > 2 ? c - 4716 : c - 4715;

    const totalSec = f * dayS;
    let hour = Math.floor(totalSec / 3600);
    let minute = Math.floor((totalSec - hour * 3600) / 60);
    let second = totalSec - hour * 3600 - minute * 60;
    if (second >= 59.9999999) {
      second = 0;
      minute += 1;
      if (minute >= 60) {
        minute = 0;
        hour += 1;
      }
    }
    if (hour >= 24) {
      hour = 23;
      minute = 59;
      second = 59.999;
    }

    const absYrStr = String(Math.abs(year)).padStart(4, '0');
    const yrStr = year < 0 ? `-${absYrStr}` : absYrStr;
    const moStr = String(month).padStart(2, '0');
    const dyStr = String(day).padStart(2, '0');
    const hrStr = String(hour).padStart(2, '0');
    const mnStr = String(minute).padStart(2, '0');
    const scStr = second.toFixed(2).padStart(5, '0');

    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      decimalYear: year + (month - 0.5) / 12,
      astronomicalYearLabel: formatAstronomicalYear(year),
      isoString: `${yrStr}-${moStr}-${dyStr} ${hrStr}:${mnStr}:${scStr}`,
    };
  }

  /**
   * Format integer astronomical year clearly with CE / BCE notation (Year 0 = 1 BCE).
   */
  function formatAstronomicalYear(year) {
    assertFinite(year, 'year');
    const y = Math.trunc(year);
    if (y >= 1) return `${y} CE`;
    if (y === 0) return '1 BCE (Astro 0)';
    return `${1 - y} BCE (Astro ${y})`;
  }

  /**
   * Compare two split epochs for equality within tolerance in days (default 1e-12 d ~ 86 ns).
   */
  function splitEpochsEqual(a, b, tolDays = 1e-12) {
    return Math.abs(compareSplitEpochs(a, b)) <= tolDays;
  }

  /**
   * Convert Unix epoch milliseconds (strictly UTC) -> twin-Float64 split UTC Julian Date.
   * Immune to host local timezone and Daylight Saving Time rules.
   */
  function unixMsToUtcSplit(unixMs) {
    assertFinite(unixMs, 'unixMs');
    const wholeDays = Math.floor(unixMs / 86400000);
    const msInDay = unixMs - wholeDays * 86400000;
    // Unix epoch 1970-01-01 00:00:00.000 UTC === JD 2440587.5
    return normalizeSplitEpoch(2440587 + wholeDays, 0.5 + msInDay / 86400000);
  }

  /**
   * Convert twin-Float64 split UTC Julian Date -> Unix epoch milliseconds.
   */
  function splitUtcToUnixMs(utcSplit) {
    const s = createSplitEpoch(utcSplit);
    return ((s.jdInt - 2440587) + (s.dayFrac - 0.5)) * 86400000;
  }

  /**
   * Look up TAI - UTC integer leap seconds for UTC splits >= 1972-01-01.
   * Returns null prior to 1972 when UTC leap seconds did not exist.
   */
  function getTaiMinusUtc(utcSplit) {
    const jd = splitEpochToJD(utcSplit);
    if (jd < IERS_LEAP_SECONDS[0].jdUtc) return null;
    let offset = IERS_LEAP_SECONDS[0].taiMinusUtc_s;
    for (let i = 1; i < IERS_LEAP_SECONDS.length; i += 1) {
      if (jd >= IERS_LEAP_SECONDS[i].jdUtc) {
        offset = IERS_LEAP_SECONDS[i].taiMinusUtc_s;
      } else {
        break;
      }
    }
    return offset;
  }

  /**
   * Espenak & Meeus / Stephenson historical Delta-T (TT - UT1) polynomial estimate in seconds.
   * Distinct from modern exact IERS atomic leap-second offsets.
   */
  function estimateDeltaT_s(decimalYear) {
    assertFinite(decimalYear, 'decimalYear');
    if (decimalYear >= 1972 && decimalYear <= 2026) {
      const approxSplit = calendarToSplitJD({ year: Math.trunc(decimalYear), month: 7, day: 1, hour: 0 });
      const leap = getTaiMinusUtc(approxSplit) ?? 37;
      return leap + ttMinusTai_s;
    }
    if (decimalYear < -500) {
      const u = (decimalYear - 1820) / 100;
      return -20 + 32 * u * u;
    }
    if (decimalYear < 500) {
      const u = decimalYear / 100;
      return 10583.6 - 1014.41 * u + 33.78311 * u * u - 5.952053 * u ** 3 - 0.1798452 * u ** 4 + 0.022174192 * u ** 5 + 0.0090316521 * u ** 6;
    }
    if (decimalYear < 1600) {
      const u = (decimalYear - 1000) / 100;
      return 1574.2 - 556.01 * u + 71.23472 * u * u + 0.319781 * u ** 3 - 0.8503463 * u ** 4 - 0.005050998 * u ** 5 + 0.0083572073 * u ** 6;
    }
    if (decimalYear < 1972) {
      const u = decimalYear - 1900;
      return -2.79 + 1.494119 * u - 0.0598939 * u * u + 0.0061966 * u ** 3 - 0.000197 * u ** 4;
    }
    // Extrapolation beyond 2026 using long-term LOD tidal parabola
    const u = (decimalYear - 1820) / 100;
    return -20 + 32 * u * u - 0.5628 * (2150 - decimalYear);
  }

  /**
   * Fairhead & Bretagnon (1990) / USNO Astronomical Almanac TDB - TT periodic offset (seconds).
   */
  function computeTdbMinusTt_s(ttSplit) {
    const T = splitEpochToJulianCenturies(ttSplit);
    const gRad = ((357.5277233 + 35999.05034 * T) * Math.PI) / 180;
    return 0.001657 * Math.sin(gRad) + 0.00001385 * Math.sin(2 * gRad);
  }

  function _convertUtcSplitPipeline(utcSplit, extraValue = {}) {
    const normalizedUtc = createSplitEpoch(utcSplit);
    const cal = splitJDToCalendar(normalizedUtc);
    const taiMinusUtc = getTaiMinusUtc(normalizedUtc);
    const isAtomicEra = taiMinusUtc !== null;

    let taiSplit = null;
    let ttSplit;
    let deltaT_s;

    if (isAtomicEra) {
      taiSplit = advanceSplitEpoch(normalizedUtc, taiMinusUtc);
      ttSplit = advanceSplitEpoch(taiSplit, ttMinusTai_s);
      deltaT_s = taiMinusUtc + ttMinusTai_s;
    } else {
      deltaT_s = estimateDeltaT_s(cal.decimalYear);
      ttSplit = advanceSplitEpoch(normalizedUtc, deltaT_s);
    }

    const tdbMinusTt_s = computeTdbMinusTt_s(ttSplit);
    const tdbSplit = advanceSplitEpoch(ttSplit, tdbMinusTt_s);

    return createScienceResult({
      value: {
        ...extraValue,
        utc: {
          ...normalizedUtc,
          jd: splitEpochToJD(normalizedUtc),
          mjd: splitEpochToMJD(normalizedUtc),
          iso: cal.isoString,
          calendar: cal,
        },
        tai: taiSplit ? { ...taiSplit, jd: splitEpochToJD(taiSplit), taiMinusUtc_s: taiMinusUtc } : null,
        tt: { ...ttSplit, jd: splitEpochToJD(ttSplit), mjd: splitEpochToMJD(ttSplit), ttMinusUtcOrUt1_s: deltaT_s },
        tdb: {
          ...tdbSplit,
          jd: splitEpochToJD(tdbSplit),
          mjd: splitEpochToMJD(tdbSplit),
          julianCenturiesJ2000: splitEpochToJulianCenturies(tdbSplit),
          tdbMinusTt_s,
          iso: splitJDToCalendar(tdbSplit).isoString,
        },
        isAtomicEra,
      },
      unit: 'd',
      tier: isAtomicEra ? ACCURACY_TIERS.EXACT_MODEL : ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: isAtomicEra ? 1 : 3,
      model: isAtomicEra ? 'time-utc-tai-tt-tdb' : 'time-historical-delta-t',
      validRange: isAtomicEra
        ? '1972-01-01 to present IERS leap-second table + USNO 2-term TDB periodic series'
        : 'Historical/future UT1->TT quadratic Delta-T approximation outside 1972+ atomic leap-second table',
      approximationNote: isAtomicEra
        ? 'UTC->TAI uses IERS Bulletin C integer leap seconds; TT = TAI + 32.184 s; TDB-TT uses Fairhead & Bretagnon 2-term solar eccentricity series (~20 us).'
        : 'Pre-1972 / far-epoch dates lack atomic UTC leap seconds and use Stephenson/Espenak quadratic Earth rotation Delta-T spline.',
      sourceRef: isAtomicEra
        ? 'IERS Bulletin C; IAU 2006 Resolution B3; USNO Circular 179'
        : 'Stephenson, Morrison & Hohenkerk (2016); Espenak & Meeus',
      representation: REPRESENTATIONS.REFERENCE,
    });
  }

  /**
   * Full UTC -> TAI -> TT -> TDB conversion pipeline wrapped in a formal ScienceResult.
   */
  function convertFromUtc({
    year = 2000,
    month = 1,
    day = 1,
    hour = 12,
    minute = 0,
    second = 0,
  } = {}) {
    const utcSplit = calendarToSplitJD({ year, month, day, hour, minute, second });
    return _convertUtcSplitPipeline(utcSplit);
  }

  /**
   * Convert Unix epoch milliseconds (device UTC clock) through UTC -> TAI -> TT -> TDB.
   */
  function convertFromUnixMs(unixMs) {
    assertFinite(unixMs, 'unixMs');
    const utcSplit = unixMsToUtcSplit(unixMs);
    return _convertUtcSplitPipeline(utcSplit, { unixMs });
  }

  /**
   * Convert dynamical TDB split epoch -> TT -> UTC/UT1 display state.
   */
  function convertFromTdb(tdbSplitInput) {
    const tdbSplit = createSplitEpoch(tdbSplitInput);
    // 2 fixed-point steps invert tdb = tt + f(tt) to < 1e-13 s
    let ttGuess = tdbSplit;
    for (let i = 0; i < 2; i += 1) {
      ttGuess = advanceSplitEpoch(tdbSplit, -computeTdbMinusTt_s(ttGuess));
    }
    const tdbMinusTt_s = computeTdbMinusTt_s(ttGuess);
    const taiGuess = advanceSplitEpoch(ttGuess, -ttMinusTai_s);
    const utcCandidate = advanceSplitEpoch(taiGuess, -(getTaiMinusUtc(taiGuess) ?? 37));
    const taiMinusUtc = getTaiMinusUtc(utcCandidate);
    const isAtomicEra = taiMinusUtc !== null;

    let displayUtcSplit;
    let deltaT_s;
    if (isAtomicEra) {
      displayUtcSplit = advanceSplitEpoch(taiGuess, -taiMinusUtc);
      deltaT_s = taiMinusUtc + ttMinusTai_s;
    } else {
      const calRough = splitJDToCalendar(ttGuess);
      deltaT_s = estimateDeltaT_s(calRough.decimalYear);
      displayUtcSplit = advanceSplitEpoch(ttGuess, -deltaT_s);
    }

    const calDisplay = splitJDToCalendar(displayUtcSplit);
    return {
      tdb: {
        ...tdbSplit,
        jd: splitEpochToJD(tdbSplit),
        mjd: splitEpochToMJD(tdbSplit),
        julianCenturiesJ2000: splitEpochToJulianCenturies(tdbSplit),
      },
      tt: { ...ttGuess, jd: splitEpochToJD(ttGuess), tdbMinusTt_s },
      utcOrUt1: {
        ...displayUtcSplit,
        jd: splitEpochToJD(displayUtcSplit),
        iso: calDisplay.isoString,
        calendar: calDisplay,
        scaleLabel: isAtomicEra ? 'UTC' : 'UT1 (approx)',
        deltaT_s,
        isAtomicEra,
      },
    };
  }

  /**
   * Parse speed expressions such as "86400x", "1 d/s", "2.5 yr/s", "10 Myr/s"
   * and attach dynamical predictability regime classification.
   */
  function parseSpeedExpression(expr) {
    let multiplier;
    if (typeof expr === 'number') {
      assertFinite(expr, 'multiplier');
      multiplier = expr;
    } else {
      const raw = String(expr ?? '').trim().toLowerCase();
      const m = raw.match(/^([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(x|s\/s|m\/s|min\/s|h\/s|hr\/s|d\/s|day\/s|wk\/s|mo\/s|yr\/s|century\/s|kyr\/s|myr\/s|gyr\/s)?$/);
      if (!m) {
        throw new PhysicsValidationError('INVALID_SPEED_EXPR', `Cannot parse speed multiplier "${String(expr)}"`, {
          field: 'expr',
          value: expr,
        });
      }
      const n = Number(m[1]);
      assertFinite(n, 'multiplier');
      const unit = m[2] ?? 'x';
      const factors = {
        x: 1,
        's/s': 1,
        'm/s': 60,
        'min/s': 60,
        'h/s': 3600,
        'hr/s': 3600,
        'd/s': dayS,
        'day/s': dayS,
        'wk/s': 7 * dayS,
        'mo/s': julianYearS / 12,
        'yr/s': julianYearS,
        'century/s': 100 * julianYearS,
        'kyr/s': 1000 * julianYearS,
        'myr/s': 1e6 * julianYearS,
        'gyr/s': 1e9 * julianYearS,
      };
      multiplier = n * factors[unit];
    }

    const absM = Math.abs(multiplier);
    const regime =
      absM === 0
        ? 'paused'
        : absM <= 120
          ? 'real-time'
          : absM <= 5e8
            ? 'orbital-ephemeris'
            : absM <= 5e11
              ? 'secular-millennia'
              : 'lyapunov-chaos-envelope';

    const predictabilityNote =
      regime === 'lyapunov-chaos-envelope'
        ? 'Beyond ~5 Myr Lyapunov horizon: exact planetary orbital phase is unpredictable due to deterministic chaos; use secular/stellar envelope views.'
        : regime === 'secular-millennia'
          ? 'Multi-century / millennia speed: analytic ephemerides degrade outside +/-3000 yr fit spans; watch integration/ephemeris validity bounds.'
          : 'Smooth dynamical rate inside high-precision orbital/ephemeris regime.';

    return createScienceResult({
      value: {
        multiplier,
        simDaysPerRealSecond: multiplier / dayS,
        simYearsPerRealSecond: multiplier / julianYearS,
        regime,
        predictabilityNote,
      },
      unit: 's/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'time-utc-tai-tt-tdb',
      validRange: 'Any finite scalar or time-rate expression (regime-tagged at >1e8x)',
      approximationNote: 'Speed controls rate of simulated time progression only; physical predictability depends separately on ephemeris span and dynamical chaos.',
      sourceRef: 'IAU Julian Year / SI Second',
      representation: REPRESENTATIONS.REFERENCE,
    });
  }

  /**
   * Frame-rate-independent Kahan-compensated epoch accumulator.
   */
  function createClockAccumulator({
    initialTdb = { jdInt: jdIntJ2000, dayFrac: 0 },
    speedMultiplier = 1,
    direction = 1,
    maxWallDt_s = 0.05,
  } = {}) {
    let epoch = createSplitEpoch(initialTdb);
    let speed = speedMultiplier;
    let dir = direction >= 0 ? 1 : -1;
    let paused = speedMultiplier === 0;
    let secComp = 0; // Kahan compensation residual in seconds

    function step(wallDt_s) {
      assertFinite(wallDt_s, 'wallDt_s');
      if (paused || wallDt_s <= 0 || speed === 0) return epoch;
      const clampedWall = Math.min(maxWallDt_s, Math.max(0, wallDt_s));
      const deltaSim_s = dir * speed * clampedWall;

      // Flush large integer days directly, accumulate small sub-second delta via Kahan compensation
      if (Math.abs(deltaSim_s) >= dayS) {
        epoch = advanceSplitEpoch(epoch, deltaSim_s);
      } else {
        const y = deltaSim_s - secComp;
        const nextDaySec = epoch.dayFrac * dayS + y;
        const roundedDays = Math.floor(nextDaySec / dayS);
        const remSec = nextDaySec - roundedDays * dayS;
        secComp = (remSec - epoch.dayFrac * dayS + roundedDays * dayS) - y;
        if (!Number.isFinite(secComp)) secComp = 0;
        epoch = normalizeSplitEpoch(epoch.jdInt + roundedDays, remSec / dayS);
      }
      return epoch;
    }

    return {
      step,
      getEpoch: () => epoch,
      setEpoch: (next) => {
        epoch = createSplitEpoch(next);
        secComp = 0;
        return epoch;
      },
      setSpeed: (nextSpeed) => {
        assertFinite(nextSpeed, 'nextSpeed');
        speed = Math.abs(nextSpeed);
        if (speed === 0) paused = true;
      },
      setDirection: (nextDir) => {
        dir = nextDir >= 0 ? 1 : -1;
      },
      setPaused: (isPaused) => {
        paused = Boolean(isPaused);
      },
      getState: () => ({ epoch, speed, direction: dir, paused }),
    };
  }

  return Object.freeze({
    presets: TIMEFLOW_SPEED_PRESETS,
    leapSeconds: IERS_LEAP_SECONDS,
    createSplitEpoch,
    normalizeSplitEpoch,
    splitEpochToJD,
    splitEpochToMJD,
    splitEpochToJ2000Days,
    splitEpochToJ2000Seconds,
    splitEpochToJulianCenturies,
    advanceSplitEpoch,
    compareSplitEpochs,
    splitEpochsEqual,
    calendarToSplitJD,
    splitJDToCalendar,
    formatAstronomicalYear,
    unixMsToUtcSplit,
    splitUtcToUnixMs,
    getTaiMinusUtc,
    estimateDeltaT_s,
    computeTdbMinusTt_s,
    convertFromUtc,
    convertFromUnixMs,
    convertFromTdb,
    parseSpeedExpression,
    createClockAccumulator,
  });
}
