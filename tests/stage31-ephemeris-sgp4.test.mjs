import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = createRelativEngine(loadDataBundleFromDisk());

test('Stage TF-2 Catalog completeness, DATA_QUALITY_TIERS tags, Helio vs SSB invariance & EMB offset', () => {
  const { ephemeris, time, accuracy, constants } = engine;
  const bodies = ephemeris.listBodies();
  assert.equal(bodies.length, 36);

  const byKind = new Map();
  for (const b of bodies) {
    assert.ok(accuracy.isValidDataQualityTag(b.qualityTag), `Invalid qualityTag on ${b.id}`);
    byKind.set(b.kind, (byKind.get(b.kind) ?? 0) + 1);
  }
  assert.equal(byKind.get('star'), 1);
  assert.equal(byKind.get('planet'), 8);
  assert.equal(byKind.get('moon'), 8);
  assert.equal(byKind.get('dwarf-planet'), 5);
  assert.equal(byKind.get('asteroid'), 6);
  assert.equal(byKind.get('comet'), 4);
  assert.equal(byKind.get('spacecraft'), 4);

  const ep2025 = time.calendarToSplitJD({ year: 2025, month: 1, day: 1, hour: 0 });
  const helio = ephemeris.getAllStatesAtEpoch(ep2025, { frameOrigin: 'helio' }).value;
  const ssb = ephemeris.getAllStatesAtEpoch(ep2025, { frameOrigin: 'ssb' }).value;

  // Sun stays at [0,0,0] in helio and wobbles ~1-2.2 R_sun in SSB
  assert.equal(Math.hypot(...helio.bodies.sun.rVec), 0);
  const sunSsbR = Math.hypot(...ssb.bodies.sun.rVec);
  assert.ok(sunSsbR > constants.R_sun.value * 0.5 && sunSsbR < constants.R_sun.value * 2.5);

  // Translation invariance: Sun-Mars distance identical in helio and SSB frames
  const dHelio = Math.hypot(...helio.bodies.mars.rVec);
  const dSsb = Math.hypot(
    ssb.bodies.mars.rVec[0] - ssb.bodies.sun.rVec[0],
    ssb.bodies.mars.rVec[1] - ssb.bodies.sun.rVec[1],
    ssb.bodies.mars.rVec[2] - ssb.bodies.sun.rVec[2],
  );
  assert.ok(Math.abs(dHelio - dSsb) < 1e-2, `Frame delta=${Math.abs(dHelio - dSsb)}`);

  // Moon geocentric bounds + Earth-Moon distance sanity
  const moonDistKm = helio.bodies.moon.geocentricDist_km;
  assert.ok(moonDistKm >= 355000 && moonDistKm <= 408000, `Unexpected Moon distance ${moonDistKm}`);
});

test('Stage TF-2 Ephemeris reproduces real astronomical events & orbital configurations', () => {
  const { ephemeris, time } = engine;

  // 2020 Jupiter-Saturn Great Conjunction (~0.1 deg)
  const conj20 = ephemeris.evaluateRelativeGeometry(
    'jupiter',
    'saturn',
    time.calendarToSplitJD({ year: 2020, month: 12, day: 21, hour: 18, minute: 20 }),
  ).value;
  assert.ok(conj20.angularSep_deg < 0.2, `2020 Great Conjunction sep=${conj20.angularSep_deg}`);

  // 2024-04-08 Total Solar Eclipse geocentric alignment (< 0.8 deg)
  const ecl24 = ephemeris.evaluateRelativeGeometry(
    'moon',
    'sun',
    time.calendarToSplitJD({ year: 2024, month: 4, day: 8, hour: 18, minute: 17 }),
  ).value;
  assert.ok(ecl24.angularSep_deg < 0.8, `2024 Eclipse sep=${ecl24.angularSep_deg}`);

  // 2017-09-09 'Oumuamua perihelion (~0.255 AU)
  const oum = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 2017, month: 9, day: 9, hour: 12 })).value.bodies.oumuamua;
  assert.ok(oum.heliocentricDist_AU > 0.25 && oum.heliocentricDist_AU < 0.265);

  // 2029-04-13 Apophis passes well inside Lunar orbit (< 0.003 AU) around osculating flyby arc
  const apo = ephemeris.evaluateRelativeGeometry(
    'apophis',
    'earth',
    time.calendarToSplitJD({ year: 2029, month: 4, day: 13, hour: 21, minute: 46 }),
  ).value;
  assert.ok(apo.distance_AU < 0.003, `Apophis dist AU=${apo.distance_AU}`);

  // 1986-02-09 Halley perihelion (~0.587 AU) & 2061 return (< 1.4 AU + explicit perturbation caveat)
  const hal86 = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 1986, month: 2, day: 9, hour: 12 })).value.bodies.halley;
  const hal61 = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 2061, month: 7, day: 28, hour: 12 })).value.bodies.halley;
  assert.ok(hal86.heliocentricDist_AU > 0.57 && hal86.heliocentricDist_AU < 0.62, `Halley 1986 AU=${hal86.heliocentricDist_AU}`);
  assert.ok(hal61.heliocentricDist_AU < 1.4 && Boolean(ephemeris.getBody('halley').perturbationWarning), `Halley 2061 AU=${hal61.heliocentricDist_AU}`);

  // Artificial flag separation: only spacecraft have isArtificial === true
  const bodies = ephemeris.listBodies();
  for (const b of bodies) {
    assert.equal(Boolean(b.isArtificial), b.kind === 'spacecraft');
  }
});

test('Stage TF-2 Vallado SGP4 matches Spacetrack #3 reference vector, enforces checksums/staleness & handles far-epoch cleanly', () => {
  const { sgp4, ephemeris, time } = engine;

  // Official Vallado #00005 verification vector at t = 0 & t = 360 min
  const l1 = '1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753';
  const l2 = '2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667';
  const rec = sgp4.parseTle(l1, l2);
  const p0 = sgp4.propagate(rec, 0).value;
  const p360 = sgp4.propagate(rec, 360).value;
  assert.ok(Math.abs(p0.rVecTeme_m[0] / 1000 - 7022.465293) < 0.002);
  assert.ok(Math.abs(p0.rVecTeme_m[1] / 1000 + 1400.082968) < 0.002);
  assert.ok(Math.abs(p360.rVecTeme_m[0] / 1000 + 7154.0312) < 0.01);

  // Corrupted TLE checksum must be rejected
  assert.throws(
    () => sgp4.parseTle(`${l1.slice(0, 68)}0`, l2),
    (e) => e.code === 'INVALID_TLE_CHECKSUM',
  );

  // ISS near epoch is FRESH (~420 km alt, ~7.66 km/s), aging/stale past 14 d
  const issBody = ephemeris.getBody('iss');
  const issRec = sgp4.parseTle(issBody.tle.line1, issBody.tle.line2);
  const issFresh = sgp4.propagate(issRec, 0, { maxValidDays: 10 }).value;
  const issStale = sgp4.propagate(issRec, 25 * 1440, { maxValidDays: 10 }).value;
  assert.equal(issFresh.staleness, 'FRESH');
  assert.equal(issStale.staleness, 'STALE');
  assert.ok(issFresh.altitude_km > 390 && issFresh.altitude_km < 450);

  // Far historical/future epochs (1900 CE, 3000 CE) do not crash global ephemeris due to LEO drag decay
  for (const yr of [1900, 2061, 2800]) {
    const ep = time.calendarToSplitJD({ year: yr, month: 6, day: 15, hour: 12 });
    const all = ephemeris.getAllStatesAtEpoch(ep).value;
    assert.equal(all.bodyCount, 36);
    assert.equal(all.bodies.iss.staleness, 'UNVALIDATED_FAR_EPOCH');
    assert.equal(all.bodies.iss.outOfFitSpan, true);
  }

  // Deep space orbit (>= 225 min) explicitly rejects SGP4 near-Earth model
  assert.throws(
    () => sgp4.parseOmm({ NORAD_CAT_ID: 99999, EPOCH: '2025-01-01T00:00:00Z', MEAN_MOTION: 1.0027, ECCENTRICITY: 0.0001, INCLINATION: 0.1, RA_OF_ASC_NODE: 0, ARG_OF_PERICENTER: 0, MEAN_ANOMALY: 0 }),
    (e) => e.code === 'OUT_OF_RANGE',
  );
});

test('Stage TF-2 v4.2.0 release parity: 50 benchmarks, 28 formulas, 36 catalog bodies, diagnostics & sw.js precache', () => {
  const report = engine.runBenchmarks();
  assert.equal(report.total, 50);
  assert.equal(report.allPassed, true);
  assert.equal(engine.formulas.list().length, 28);

  const diag = buildDiagnosticsReport(engine);
  assert.equal(diag.catalog.timeflowBodiesCount, 36);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '4.2.0');
  assert.equal(semverToVersionCode(pkg.version), 40200);
  assert.equal(MANUAL_VERSION, '4.2.0');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const rel of ['./data/timeflow-catalog.json', './core/physics/sgp4.js', './core/physics/ephemeris.js']) {
    assert.ok(sw.includes(`'${rel}'`), `sw.js missing ${rel}`);
  }
});
