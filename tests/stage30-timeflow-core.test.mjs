import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = createRelativEngine(loadDataBundleFromDisk());

function assertCloseRel(actual, expected, relTol, label) {
  const err = Math.abs(actual - expected) / Math.max(1e-18, Math.abs(expected));
  assert.ok(err <= relTol, `${label}: actual=${actual}, expected=${expected}, relErr=${err}`);
}

test('Stage TF-1 Time Scales: JD/MJD/Calendar round-trips, Gregorian 1582 jump, UTC-TAI-TT-TDB & 10^8 yr split precision', () => {
  const { time } = engine;

  // Fundamental J2000 & Julian Day 0 (-4712-01-01 12:00 Julian) identities
  const j2k = time.calendarToSplitJD({ year: 2000, month: 1, day: 1, hour: 12, minute: 0, second: 0 });
  assert.equal(j2k.jdInt, 2451545);
  assert.equal(j2k.dayFrac, 0);
  assert.equal(time.splitEpochToMJD(j2k), 51544.5);

  const jdZero = time.calendarToSplitJD({ year: -4712, month: 1, day: 1, hour: 12, minute: 0, second: 0 });
  assert.equal(jdZero.jdInt, 0);
  assert.equal(jdZero.dayFrac, 0);

  // Gregorian calendar reform continuity: 1582-10-04 Julian + 1 day === 1582-10-15 Gregorian
  const julLast = time.calendarToSplitJD({ year: 1582, month: 10, day: 4, hour: 12, minute: 0, second: 0 });
  const gregFirst = time.calendarToSplitJD({ year: 1582, month: 10, day: 15, hour: 12, minute: 0, second: 0 });
  assert.equal(gregFirst.jdInt - julLast.jdInt, 1);

  // Calendar round-trips across negative, historic, and modern dates
  for (const calIn of [
    { year: -2000, month: 6, day: 21, hour: 6, minute: 30, second: 12.5 },
    { year: 1054, month: 7, day: 4, hour: 18, minute: 0, second: 0 },
    { year: 1969, month: 7, day: 20, hour: 20, minute: 17, second: 40 },
    { year: 2029, month: 4, day: 13, hour: 21, minute: 46, second: 0 },
  ]) {
    const split = time.calendarToSplitJD(calIn);
    const calOut = time.splitJDToCalendar(split);
    assert.equal(calOut.year, calIn.year);
    assert.equal(calOut.month, calIn.month);
    assert.equal(calOut.day, calIn.day);
    assert.equal(calOut.hour, calIn.hour);
    assert.equal(calOut.minute, calIn.minute);
    assert.ok(Math.abs(calOut.second - calIn.second) < 1e-6);
  }

  // Modern UTC -> TAI -> TT -> TDB -> UTC inversion (< 1e-9 s round-trip error)
  const conv2025 = time.convertFromUtc({ year: 2025, month: 4, day: 3, hour: 12, minute: 0, second: 0 });
  assert.equal(conv2025.value.isAtomicEra, true);
  assert.equal(conv2025.value.tai.taiMinusUtc_s, 37);
  assertCloseRel(conv2025.value.tt.ttMinusUtcOrUt1_s, 69.184, 1e-12, 'TT-UTC 2025');
  assert.ok(Math.abs(conv2025.value.tdb.tdbMinusTt_s) > 0.0016 && Math.abs(conv2025.value.tdb.tdbMinusTt_s) < 0.0017);
  const back = time.convertFromTdb(conv2025.value.tdb);
  const rtDeltaDays = time.compareSplitEpochs(back.utcOrUt1, conv2025.value.utc);
  assert.ok(Math.abs(rtDeltaDays * 86400) < 1e-8, `TDB->UTC round-trip residual=${rtDeltaDays * 86400}s`);

  // Pre-1972 historical Delta-T switches cleanly to WEAK_FIELD_APPROX
  const conv1919 = time.convertFromUtc({ year: 1919, month: 5, day: 29, hour: 14, minute: 0, second: 0 });
  assert.equal(conv1919.value.isAtomicEra, false);
  assert.equal(conv1919.tier, 'WEAK_FIELD_APPROX');
  assert.ok(conv1919.value.tt.ttMinusUtcOrUt1_s > 18 && conv1919.value.tt.ttMinusUtcOrUt1_s < 24);

  // Split-epoch accumulator invariance at +100 million years (NO 1x ULP freeze)
  const deepFutureDays = Math.round(1e8 * 365.25);
  const acc = time.createClockAccumulator({
    initialTdb: { jdInt: 2451545 + deepFutureDays, dayFrac: 0.25 },
    speedMultiplier: 1,
    direction: 1,
  });
  for (let i = 0; i < 100; i += 1) acc.step(0.01); // 1.00 simulated second total
  const elapsedSec = (acc.getEpoch().dayFrac - 0.25) * 86400;
  assert.ok(Math.abs(elapsedSec - 1.0) < 1e-9, `100 Myr 1x clock froze/drifted: ${elapsedSec} s`);

  // Speed expression parser & chaos regime gating
  assert.equal(time.parseSpeedExpression('1 d/s').value.multiplier, 86400);
  assert.equal(time.parseSpeedExpression('10 Myr/s').value.regime, 'lyapunov-chaos-envelope');
});

test('Stage TF-1 Reference Frames: HEJ2000 <-> EQJ2000 norm preservation, GMST earth rotation & TEME -> J2000', () => {
  const { frames, constants } = engine;
  const rTest = [constants.AU.value, 0.4 * constants.AU.value, -0.15 * constants.AU.value];
  const vTest = [-12000, 29780, 3200];

  const eqRes = frames.eclipticToEquatorial({ rVec: rTest, vVec: vTest });
  const rBack = frames.equatorialToEclipticVec(eqRes.value.rVec);
  const vBack = frames.equatorialToEclipticVec(eqRes.value.vVec);

  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(rBack[i] - rTest[i]) < 1e-4, `r roundtrip axis ${i}`);
    assert.ok(Math.abs(vBack[i] - vTest[i]) < 1e-11, `v roundtrip axis ${i}`);
  }
  assertCloseRel(Math.hypot(...eqRes.value.rVec), Math.hypot(...rTest), 1e-14, 'Obliquity r norm');

  // GMST increases by ~2*pi*1.002737909 per solar day & TEME <-> ECEF round-trips exactly
  const jd0 = 2451545.0;
  const gmst0 = frames.gmstFromUT1(jd0);
  const gmst1 = frames.gmstFromUT1(jd0 + 1);
  assertCloseRel((gmst1 - gmst0 + 2 * Math.PI) % (2 * Math.PI), 0.01720279, 1e-4, 'Sidereal advance/solar day');

  const ecef = [6778000, 0, 0];
  const teme = frames.ecefToTemeVec(ecef, jd0);
  const ecefBack = frames.temeToEcefVec(teme, jd0);
  assert.ok(Math.hypot(ecefBack[0] - ecef[0], ecefBack[1] - ecef[1], ecefBack[2] - ecef[2]) < 1e-9);

  const j2k = frames.temeToJ2000({ rVec: teme, vVec: [0, 7660, 0], jdTT: jd0 });
  assertCloseRel(Math.hypot(...j2k.rEcl), Math.hypot(...ecef), 1e-12, 'TEME->J2000 norm');

  // Double-precision origin subtraction at 1 AU separates 408 km ISS altitude accurately
  const sunEarth = [constants.AU.value, 0, 0];
  const issHelio = [constants.AU.value + 6779000, 1200000, -400000];
  const rel = frames.shiftOriginFloat64(issHelio, sunEarth);
  assert.ok(Math.abs(rel[0] - 6779000) < 0.05 && Math.abs(rel[1] - 1200000) < 0.05);
});

test('Stage TF-1 Kepler & Universal Variable Engine covers e=0, Halley (0.9671), Barker (1.0), and Hyperbolic (1.201)', () => {
  const { kepler, constants } = engine;
  const muSun = constants.GM_sun.value;
  const au = constants.AU.value;

  // 1. High-eccentricity Halley Kepler equation solver (< 1e-13 rad)
  for (const e of [0, 0.20563, 0.96714, 0.9995]) {
    for (const M of [0.001, 0.25, Math.PI, 5.9]) {
      const sol = kepler.solveKeplerAnomaly(M, e);
      assert.ok(sol.residual_rad < 1e-13, `Kepler residual e=${e}, M=${M}: ${sol.residual_rad}`);
    }
  }

  // 2. Elliptic Elements <-> State 3D round-trip + Vis-Viva energy invariance
  const elIn = {
    semiMajorAxis_m: 17.834 * au,
    eccentricity: 0.96714,
    inclination_deg: 162.26, // retrograde
    raan_deg: 58.42,
    argPeriapsis_deg: 111.33,
    meanAnomaly_deg: 37.5,
    mu_m3s2: muSun,
  };
  const st = kepler.elementsToState(elIn);
  const elOut = kepler.stateToElements({ rVec: st.value.rVec, vVec: st.value.vVec, mu_m3s2: muSun });
  assertCloseRel(elOut.value.semiMajorAxis_m, elIn.semiMajorAxis_m, 1e-12, 'a roundtrip');
  assertCloseRel(elOut.value.eccentricity, elIn.eccentricity, 1e-12, 'e roundtrip');
  assertCloseRel(elOut.value.inclination_deg, elIn.inclination_deg, 1e-11, 'i roundtrip');
  assertCloseRel(elOut.value.raan_deg, elIn.raan_deg, 1e-11, 'Omega roundtrip');
  assertCloseRel(elOut.value.argPeriapsis_deg, elIn.argPeriapsis_deg, 1e-11, 'omega roundtrip');
  assert.ok(Math.abs(elOut.value.meanAnomaly_deg - elIn.meanAnomaly_deg) < 1e-10);

  // 3. Parabolic Barker e === 1.0 exact zero specific energy
  const para = kepler.elementsToState({
    perihelion_m: 0.5 * au,
    eccentricity: 1.0,
    inclination_deg: 45,
    raan_deg: 10,
    argPeriapsis_deg: 20,
    dtFromPeriapsis_s: 35 * 86400,
    mu_m3s2: muSun,
  });
  assert.equal(para.value.regime, 'parabolic');
  assert.ok(Math.abs(para.value.specificEnergy_Jkg) < 1e-4, `Parabolic E=${para.value.specificEnergy_Jkg}`);

  // 4. Hyperbolic e > 1 positive specific energy = v_inf^2 / 2
  const hyp = kepler.elementsToState({
    semiMajorAxis_m: -1.2798 * au,
    eccentricity: 1.20113,
    inclination_deg: 122.74,
    raan_deg: 24.6,
    argPeriapsis_deg: 241.7,
    dtFromPeriapsis_s: 40 * 86400,
    mu_m3s2: muSun,
  });
  assert.equal(hyp.value.regime, 'hyperbolic');
  assertCloseRel(hyp.value.specificEnergy_Jkg, 0.5 * hyp.value.hyperbolicExcessSpeed_ms ** 2, 1e-12, 'Hyperbolic C3/2');

  // 5. Universal Variable Stumpff forward + reverse time-reversibility across all conics
  for (const state of [st.value, para.value, hyp.value]) {
    const dt = 120 * 86400;
    const fwd = kepler.propagateUniversalState({ rVec: state.rVec, vVec: state.vVec, mu_m3s2: muSun, dt_s: dt });
    assert.ok(fwd.value.LagrangeIdentityErr < 1e-11);
    const back = kepler.propagateUniversalState({ rVec: fwd.value.rVec, vVec: fwd.value.vVec, mu_m3s2: muSun, dt_s: -dt });
    assertCloseRel(back.value.rVec[0], state.rVec[0], 1e-10, 'Stumpff reverse rx');
    assertCloseRel(back.value.vVec[1], state.vVec[1], 1e-10, 'Stumpff reverse vy');
  }

  // 6. Orbit curve sampler concentrates elliptical samples + caps hyperbolic open bounds
  const curveEll = kepler.sampleOrbitCurve({ semiMajorAxis_m: au, eccentricity: 0.9, steps: 64 });
  assert.equal(curveEll.closed, true);
  assert.equal(curveEll.points.length, 65);
  const curveHyp = kepler.sampleOrbitCurve({ semiMajorAxis_m: -1.3 * au, eccentricity: 1.2, steps: 64, maxRadius_m: 15 * au });
  assert.equal(curveHyp.closed, false);
  assert.equal(curveHyp.points.length, 65);
});

test('Stage TF-1 release v4.1.0 parity: 46 benchmarks, 26 formulas, sw.js precache & manual alignment', () => {
  const report = engine.runBenchmarks();
  assert.equal(report.total, 46);
  assert.equal(report.allPassed, true);
  assert.equal(engine.formulas.list().length, 26);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '4.1.0');
  assert.equal(semverToVersionCode(pkg.version), 40100);
  assert.equal(MANUAL_VERSION, '4.1.0');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const rel of ['./core/time/timescale.js', './core/physics/frames.js', './core/physics/kepler.js']) {
    assert.ok(sw.includes(`'${rel}'`), `sw.js missing ${rel}`);
  }
});
