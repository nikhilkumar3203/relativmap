import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('aberrationAndBeaming matches analytical headlight cone, longitudinal limits, and guards', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const r90 = engine.sr.aberrationAndBeaming(90, 0.6);
  assert.equal(r90.model, 'sr-aberration-and-beaming');
  assert.ok(Math.abs(r90.value.thetaObsDeg - 53.13010235415598) < 1e-8);
  assert.ok(Math.abs(r90.value.headlightConeDeg - 53.13010235415598) < 1e-8);
  assert.ok(Math.abs(r90.value.dopplerFactor - 1.25) < 1e-12);
  assert.ok(Math.abs(r90.value.beamingSpectral - 1.25 ** 3) < 1e-12);
  assert.ok(Math.abs(r90.value.beamingBolometric - 1.25 ** 4) < 1e-12);
  assert.equal(r90.value.isBeamedForward, true);

  const r0 = engine.sr.aberrationAndBeaming(0, 0.8);
  assert.equal(r0.value.thetaObsDeg, 0);
  assert.ok(Math.abs(r0.value.dopplerFactor - 3) < 1e-12);

  const r180 = engine.sr.aberrationAndBeaming(180, 0.8);
  assert.equal(r180.value.thetaObsDeg, 180);
  assert.ok(Math.abs(r180.value.dopplerFactor - 1 / 3) < 1e-12);
  assert.equal(r180.value.isBeamedForward, false);

  assert.throws(() => engine.sr.aberrationAndBeaming(-5, 0.5));
  assert.throws(() => engine.sr.aberrationAndBeaming(185, 0.5));
  assert.throws(() => engine.sr.aberrationAndBeaming(90, 1.0));
});

test('minkowskiBoostGrid preserves invariant hyperbola identity and scissor angles', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const g = engine.sr.minkowskiBoostGrid(Math.atanh(0.6));
  assert.equal(g.model, 'sr-minkowski-boost-axes');
  const { tPrimeUnit, xPrimeUnit, axisTiltDeg, scissorsAngleDeg, timelikeHyperbola, spacelikeHyperbola } = g.value;
  assert.ok(Math.abs(tPrimeUnit.ct ** 2 - tPrimeUnit.x ** 2 - 1) < 1e-12);
  assert.ok(Math.abs(xPrimeUnit.x ** 2 - xPrimeUnit.ct ** 2 - 1) < 1e-12);
  assert.ok(Math.abs(axisTiltDeg + scissorsAngleDeg / 2 - 45) < 1e-12);
  assert.ok(timelikeHyperbola.length > 10 && spacelikeHyperbola.length > 10);
});

test('threePhaseJourney handles cruise trapezoid, short-hop triangle fallback, and guards', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const ly = engine.constants.ly.value;
  const g0 = engine.constants.g0.value;
  const yr = engine.constants.julian_year_s.value;

  const trap = engine.journeys.threePhaseJourney({ distance_m: ly, accel_ms2: g0, maxBeta: 0.5 });
  assert.equal(trap.model, 'sr-three-phase-journey');
  assert.equal(trap.value.reachedMaxBeta, true);
  assert.ok(trap.value.phaseCoast.distance_m > 0.69 * ly && trap.value.phaseCoast.distance_m < 0.71 * ly);
  assert.ok(Math.abs(trap.value.properTime_s / yr - 2.27716) < 0.001);
  assert.ok(Math.abs(trap.value.coordTime_s / yr - 2.51913) < 0.001);

  const tri = engine.journeys.threePhaseJourney({ distance_m: 0.1 * ly, accel_ms2: g0, maxBeta: 0.8 });
  assert.equal(tri.value.reachedMaxBeta, false);
  assert.equal(tri.value.phaseCoast.distance_m, 0);
  assert.equal(tri.value.phaseCoast.coordTime_s, 0);
  assert.ok(tri.value.peakBeta > 0.3 && tri.value.peakBeta < 0.32);

  assert.throws(() => engine.journeys.threePhaseJourney({ distance_m: ly, accel_ms2: g0, maxBeta: 1.0 }));
  assert.throws(() => engine.journeys.threePhaseJourney({ distance_m: ly, accel_ms2: g0, maxBeta: 0 }));
});

test('Stage 16 benchmark suite passes 25/25 including aberration and 3-phase transit', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 25);
  assert.equal(report.passedCount, 25);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  assert.equal(byId['sr-aberration-headlight-60c'].passed, true);
  assert.equal(byId['sr-three-phase-1ly-50c'].passed, true);
});

test('Velocity 3.0 & Transit 3.0 mount cleanly in mock DOM and update boost, beaming, and 3-phase timeline', async () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const runsStore = await createRunsStore();

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    // 1. Velocity 3.0: Minkowski Boost mode & Aberration/Beaming card
    const velEl = document.createElement('section');
    document.body.appendChild(velEl);
    mountVelocityView(velEl, { engine, inspector, toast, exportDialog: null });

    const boostBtn = velEl.querySelector('#vel-mode-boost');
    boostBtn.dispatchEvent({ type: 'click' });
    assert.equal(velEl.querySelector('#vel-boost-stage').style.display, 'block');
    assert.ok(velEl.querySelector('#vel-mode-callout').textContent.includes('Minkowski Boost'));

    velEl.querySelector('[data-beta="0.5"]').dispatchEvent({ type: 'click' });
    velEl.querySelector('[data-bdeg="45"]').dispatchEvent({ type: 'click' });
    assert.ok(velEl.querySelector('#vel-beam-angle-lbl').textContent.includes('45°'));
    assert.ok(velEl.querySelector('#vel-beam-metrics').textContent.includes('Bolometric Beam'));

    // 2. Transit 3.0: 3-Phase Accel -> Coast -> Brake profile & timeline
    const trEl = document.createElement('section');
    document.body.appendChild(trEl);
    mountTransitView(trEl, { engine, inspector, toast, runsStore, exportDialog: null });

    const tripSel = trEl.querySelector('#tv-trip-mode');
    tripSel.value = 'three-phase';
    tripSel.dispatchEvent({ type: 'change' });
    assert.equal(trEl.querySelector('#tv-vmax-wrap').style.display, 'block');
    assert.equal(trEl.querySelector('#tv-phases-card').style.display, 'block');
    assert.ok(trEl.querySelector('#tv-phases-list').textContent.includes('1. Accelerate'));
    assert.ok(trEl.querySelector('#tv-phases-list').textContent.includes('2. Coast'));
    assert.ok(trEl.querySelector('#tv-phases-list').textContent.includes('3. Decelerate'));

    const vmaxInput = trEl.querySelector('#tv-vmax');
    vmaxInput.value = '800';
    vmaxInput.dispatchEvent({ type: 'input' });
    assert.ok(trEl.querySelector('#tv-vmax-lbl').textContent.includes('0.800c'));
  });
});

test('Stage 16 (v2.4.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(pkg.version, '2.4.0');
  assert.ok(semverToVersionCode(pkg.version) >= 20400);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./render/boost-canvas.js'"), 'sw.js missing boost-canvas.js');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.4\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Minkowski Boost', 'Headlight Beaming', '3-Phase', '25 Checks']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 16 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.4.0') && readme.includes('25'));
});
