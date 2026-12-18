import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('WGS84 Vincenty geodesy matches Flinders Peak-Buninyong reference and edge cases', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // Vincenty (1975) / Geoscience Australia published test line
  const flinders = { lat: -(37 + 57 / 60 + 3.7203 / 3600), lon: 144 + 25 / 60 + 29.5244 / 3600 };
  const buninyong = { lat: -(37 + 39 / 60 + 10.1561 / 3600), lon: 143 + 55 / 60 + 35.3839 / 3600 };
  const ref = engine.geo.ellipsoidalDistanceVincenty(flinders, buninyong);
  assert.ok(Math.abs(ref.value.distance_m - 54972.271) < 0.01, `got ${ref.value.distance_m}`);
  assert.ok(Math.abs(ref.value.forwardAzimuthDeg - 306.868158) < 0.001, `got ${ref.value.forwardAzimuthDeg}`);
  assert.equal(ref.value.converged, true);
  assert.equal(ref.value.usedSphericalFallback, false);
  assert.equal(ref.model, 'geo-wgs84-vincenty-ellipsoid');

  // Jamshedpur -> London ellipsoid delta vs spherical Haversine
  const jsr = engine.gazetteer.getById('in-jamshedpur');
  const lon = engine.gazetteer.getById('gb-london');
  const jl = engine.geo.ellipsoidalDistanceVincenty(jsr, lon);
  assert.ok(jl.value.distance_m > jl.value.sphericalHaversine_m);
  assert.ok(jl.value.ellipsoidDelta_m > 5000 && jl.value.ellipsoidDelta_m < 25000);

  // Coincident points
  const zero = engine.geo.ellipsoidalDistanceVincenty(jsr, jsr);
  assert.equal(zero.value.distance_m, 0);
  assert.equal(zero.value.ellipsoidDelta_m, 0);

  // Nearly antipodal pair falls back cleanly to spherical Haversine
  const anti = engine.geo.ellipsoidalDistanceVincenty({ lat: 0, lon: 0 }, { lat: 0.00001, lon: 179.99999 });
  assert.equal(anti.value.usedSphericalFallback, true);
  assert.ok(anti.value.distance_m > 19900000);
});

test('orbitalLinkGeometry computes ISS/GPS zenith and limb light lags and rejects invalid radii', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const iss = engine.geo.orbitalLinkGeometry(0, 6786000);
  assert.equal(iss.model, 'geo-earth-to-orbit-link');
  assert.ok(iss.value.zenithRange_m > 400000 && iss.value.zenithRange_m < 420000);
  assert.ok(iss.value.limbSlantRange_m > iss.value.zenithRange_m);
  assert.ok(iss.value.limbLight_s > iss.value.zenithLight_s);
  assert.ok(iss.value.maxHorizonAngleDeg > 18 && iss.value.maxHorizonAngleDeg < 23, `got ${iss.value.maxHorizonAngleDeg}`);

  const gps = engine.geo.orbitalLinkGeometry(0, 26560000);
  assert.ok(gps.value.zenithLight_s > 0.06 && gps.value.zenithLight_s < 0.08);
  assert.ok(gps.value.limbLight_s > 0.08 && gps.value.limbLight_s < 0.09);

  assert.throws(() => engine.geo.orbitalLinkGeometry(1000, 6370000));
});

test('somiglianaGravity agrees with WGS84 equator/pole values and free-air altitude drop', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const eq = engine.gr.somiglianaGravity(0, 0);
  const pole = engine.gr.somiglianaGravity(90, 0);
  const high = engine.gr.somiglianaGravity(0, 10000);

  assert.equal(eq.model, 'gr-wgs84-somigliana-gravity');
  assert.ok(Math.abs(eq.value.gamma0_ms2 - 9.7803253359) < 1e-6);
  assert.ok(Math.abs(pole.value.gamma0_ms2 - 9.8321849378) < 1e-6);
  assert.ok(pole.value.clockSensitivityPer100m_nsDay > eq.value.clockSensitivityPer100m_nsDay);
  assert.ok(high.value.localG_ms2 < eq.value.localG_ms2);

  assert.throws(() => engine.gr.somiglianaGravity(0, 60000));
  assert.throws(() => engine.gr.somiglianaGravity(0, -15000));
});

test('Stage 15 benchmark suite passes 23/23 including Vincenty and Somigliana checks', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 23);
  assert.equal(report.passedCount, 23);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  assert.equal(byId['geo-wgs84-vincenty-flinders'].passed, true);
  assert.equal(byId['gr-wgs84-somigliana-pole'].passed, true);
});

test('Atlas 3.0 mounts cleanly in mock DOM and updates geodesy, Somigliana, orbits, and comparison matrix', async () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);
    const atlasEl = document.createElement('section');
    document.body.appendChild(atlasEl);

    mountAtlasView(atlasEl, {
      engine,
      countriesTopo: topo110,
      inspector,
      toast,
      onGazetteerChange() {},
      exportDialog: null,
    });

    // 1. Light layer exposes WGS84 Geodesic, Azimuth, and ellipsoid vs sphere delta
    assert.ok(atlasEl.textContent.includes('WGS84 Geodesic'));
    assert.ok(atlasEl.textContent.includes('Azimuth'));
    assert.ok(atlasEl.textContent.includes('WGS84 Ellipsoid vs Sphere'));

    // 2. Height & Spin layer exposes Somigliana g(phi)
    const heightBtn = atlasEl.querySelector('[data-layer="height"]');
    heightBtn.dispatchEvent({ type: 'click' });
    assert.ok(atlasEl.textContent.includes('Somigliana g='));

    // 3. Orbital Reference selector switches ISS -> GPS -> None
    const orbitSel = atlasEl.querySelector('#atlas-orbit-sel');
    assert.ok(atlasEl.querySelector('#atlas-orbit-metrics').textContent.includes('Zenith Light Lag'));
    orbitSel.value = 'orb-gps';
    orbitSel.dispatchEvent({ type: 'change' });
    assert.ok(atlasEl.querySelector('#atlas-orbit-metrics').textContent.includes('Orbit Clock vs W0'));
    orbitSel.value = 'none';
    orbitSel.dispatchEvent({ type: 'change' });
    assert.equal(atlasEl.querySelector('#atlas-orbit-metrics').textContent.trim(), '');

    // 4. Multi-place preset & slot selectors update comparison matrix rows
    const matrixBody = atlasEl.querySelector('#atlas-matrix-body');
    const deadSeaBtn = atlasEl.querySelector('[data-mpreset="deadsea-alma"]');
    deadSeaBtn.dispatchEvent({ type: 'click' });
    assert.ok(matrixBody.textContent.includes('Dead Sea'), `Expected Dead Sea in matrix: ${matrixBody.textContent}`);
    assert.ok(matrixBody.textContent.includes('ALMA'), `Expected ALMA in matrix: ${matrixBody.textContent}`);

    const cmpCSel = atlasEl.querySelector('#atlas-cmp-c');
    cmpCSel.value = 'gb-london';
    cmpCSel.dispatchEvent({ type: 'change' });
    assert.ok(matrixBody.textContent.includes('London'));

    const cmpDSel = atlasEl.querySelector('#atlas-cmp-d');
    cmpDSel.value = 'us-new-york';
    cmpDSel.dispatchEvent({ type: 'change' });
    assert.ok(matrixBody.textContent.includes('New York'));

    const everestBtn = atlasEl.querySelector('[data-mpreset="everest-london"]');
    everestBtn.dispatchEvent({ type: 'click' });
    assert.ok(matrixBody.textContent.includes('Everest'), `Expected Everest in matrix: ${matrixBody.textContent}`);
    assert.ok(matrixBody.textContent.includes('London'), `Expected London in matrix: ${matrixBody.textContent}`);
  });
});

test('Stage 15 (v2.3.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(pkg.version, '2.3.0');
  assert.ok(semverToVersionCode(pkg.version) >= 20300);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.3\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Vincenty', 'Somigliana', 'Orbital Reference', 'Multi-Place Comparison Matrix', '23 Checks']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 15 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.3.0') && readme.includes('23') && readme.includes('24'));
});
