import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('schwarzschildProperRadialDistance matches closed-form integral and weak-field safety', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // Analytical r_s -> 2 r_s = sqrt(2) + acosh(sqrt(2)) = 2.295587149...
  const strong = engine.gr.schwarzschildProperRadialDistance({ rInner_m: 1000, rOuter_m: 2000, rs_m: 1000 });
  assert.equal(strong.model, 'gr-schwarzschild-proper-radial');
  assert.ok(Math.abs(strong.value.stretchRatio - (Math.SQRT2 + Math.acosh(Math.SQRT2))) < 1e-12);
  assert.ok(strong.value.properDistance_m > strong.value.coordDelta_m);

  // Weak field Earth altitude (1 m -> 1000 m) preserves small positive excess without Float64 loss
  const rsEarth = engine.gr.schwarzschildRadiusFromGM(engine.constants.GM_earth.value).value;
  const rEq = engine.constants.R_earth_eq.value;
  const weak = engine.gr.schwarzschildProperRadialDistance({ rInner_m: rEq, rOuter_m: rEq + 1000, rs_m: rsEarth });
  assert.ok(weak.value.spatialExcess_m > 0 && weak.value.spatialExcess_m < 1e-5);

  assert.throws(() => engine.gr.schwarzschildProperRadialDistance({ rInner_m: 900, rOuter_m: 2000, rs_m: 1000 }));
  assert.throws(() => engine.gr.schwarzschildProperRadialDistance({ rInner_m: 2000, rOuter_m: 1500, rs_m: 1000 }));
});

test('gravitationalWaveBinaryQuadrupole reproduces GW150914 chirp scale, scaling laws, and guards', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const gw = engine.gr.gravitationalWaveBinaryQuadrupole({
    m1Solar: 36,
    m2Solar: 29,
    separationOverRsTot: 3.0,
    distanceMpc: 410,
  });
  assert.equal(gw.model, 'gr-gw-quadrupole-circular-binary');
  assert.ok(Math.abs(gw.value.chirpMassSolar - 28.0956) < 0.001);
  assert.ok(gw.value.gwFreq_hz > 60 && gw.value.gwFreq_hz < 80);
  assert.ok(gw.value.strainAmplitude > 1e-21 && gw.value.strainAmplitude < 2e-21);
  assert.equal(gw.value.isStrongFieldRegime, true);

  // Doubling distance halves strain exactly (1/D scaling)
  const far = engine.gr.gravitationalWaveBinaryQuadrupole({
    m1Solar: 36,
    m2Solar: 29,
    separationOverRsTot: 3.0,
    distanceMpc: 820,
  });
  assert.ok(Math.abs(gw.value.strainAmplitude / far.value.strainAmplitude - 2.0) < 1e-12);

  assert.throws(() => engine.gr.gravitationalWaveBinaryQuadrupole({ m1Solar: 10, m2Solar: 10, separationOverRsTot: 0.5, distanceMpc: 100 }));
  assert.throws(() => engine.gr.gravitationalWaveBinaryQuadrupole({ m1Solar: -1, m2Solar: 10, separationOverRsTot: 5, distanceMpc: 100 }));
});

test('Stage 17 benchmark suite (27/27), searchable 19 formulas, and Self-Diagnostics pass cleanly', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 27);
  assert.equal(report.passedCount, 27);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  assert.equal(byId['gr-schwarzschild-proper-radial-2rs'].passed, true);
  assert.equal(byId['gr-gw-quadrupole-gw150914-isco'].passed, true);

  assert.equal(engine.formulas.list().length, 19);
  assert.ok(engine.formulas.search('quadrupole').length >= 1);
  assert.ok(engine.formulas.search('Vincenty').length >= 1);

  const diag = buildDiagnosticsReport(engine);
  assert.equal(diag.benchmarks.total, 27);
  assert.equal(diag.benchmarks.allPassed, true);
  assert.equal(diag.catalog.formulasCount, 19);
});

test('Gravity 3.0 mounts cleanly in mock DOM and updates Proper Radial Distance & GW Binary Lab', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const gEl = document.createElement('section');
    document.body.appendChild(gEl);
    mountGravityView(gEl, { engine, inspector, toast, exportDialog: null });

    // 1. Spacetime tab displays Schwarzschild Proper Radial Distance
    gEl.querySelector('[data-gsub="spacetime"]').dispatchEvent({ type: 'click' });
    assert.ok(gEl.textContent.includes('Proper Radial Δℓ (r_s→r)'));

    // 2. Orbits & NS tab exposes GW Quadrupole Lab presets & sliders
    gEl.querySelector('[data-gsub="orbits"]').dispatchEvent({ type: 'click' });
    assert.ok(gEl.textContent.includes('Gravitational-Wave Binary Quadrupole Lab'));
    assert.ok(gEl.querySelector('#ggw-metrics').textContent.includes('GW Freq'));
    assert.ok(gEl.querySelector('#ggw-metrics').textContent.includes('Strain h₀'));

    const nsPresetBtn = gEl.querySelector('[data-gwid="gw170817"]');
    nsPresetBtn.dispatchEvent({ type: 'click' });
    assert.ok(gEl.querySelector('#ggw-dist-lbl').textContent.includes('40 Mpc'));

    const sepSlider = gEl.querySelector('#ggw-sep');
    sepSlider.value = '50';
    sepSlider.dispatchEvent({ type: 'input' });
    assert.ok(gEl.querySelector('#ggw-sep-lbl').textContent.includes('50.0 r_s'));
  });
});

test('Stage 17 (v2.5.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(pkg.version, '2.5.0');
  assert.ok(semverToVersionCode(pkg.version) >= 20500);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.5\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Proper Radial Distance', 'Gravitational-Wave Binary Quadrupole', '27 Checks']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 17 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.5.0') && readme.includes('27') && readme.includes('19') && readme.includes('26'));
});
