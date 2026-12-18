import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { runAllBenchmarks } from '../core/benchmarks.js';
import { MODEL_PROVENANCE, SCIENTIFIC_LEVELS } from '../core/provenance.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Formal Levels 1-5 provenance populates formula, variables, constants, assumptions, method & uncertainty', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.deepEqual(Object.keys(SCIENTIFIC_LEVELS), ['1', '2', '3', '4', '5']);
  assert.ok(Object.keys(MODEL_PROVENANCE).length >= 50);

  const l1 = engine.sr.lorentzFactor(0.8);
  assert.equal(l1.scientificLevel, 1);
  assert.match(l1.levelTitle, /^Level 1:/);
  assert.ok(l1.formula.includes('gamma'));

  const l2 = engine.gr.gpsClockComparison();
  assert.equal(l2.scientificLevel, 2);
  assert.ok(l2.constantsUsed.includes('W0_geoid'));

  const l3 = engine.gr.weakFieldHeightClockShift(10);
  assert.equal(l3.scientificLevel, 3);
  assert.ok(l3.uncertainty.includes('50 km'));

  const l4 = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: 10, eccentricity: 0.2, orbits: 1, dPhi: 0.02 });
  assert.equal(l4.scientificLevel, 4);
  assert.ok(l4.numericalMethod.includes('Runge-Kutta'));

  const l5 = engine.journeys.brachistochroneJourney(4.2465 * engine.constants.ly.value);
  assert.equal(l5.scientificLevel, 5);
  assert.ok(l5.assumptions.includes('dust'));
});

test('Expanded 21-benchmark suite passes cleanly and diagnoses synthetic failures explicitly', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const report = engine.runBenchmarks();
  assert.ok(report.total >= 21);
  assert.equal(report.passedCount, report.total);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  assert.equal(byId['hk-1971-midlat-east'].passed, true);
  assert.equal(byId['hk-1971-midlat-west'].passed, true);
  assert.ok(byId['hafele-keating-east-idealized'].diagnosis.includes('~-88.8 ns'));
  assert.equal(byId['sr-velocity-add-80c'].benchmarkOrigin, 'analytical-identity');
  assert.equal(byId['geo-equator-wgs84-spin'].benchmarkOrigin, 'analytical-identity');
  assert.equal(byId['astro-moon-roundtrip-echo'].category, 'Astronomy');

  // Verify explicit failure explanation without mutating engine data
  const brokenBench = {
    benchmarks: [{ ...bundle.benchmarksData.benchmarks[0], toleranceAbs: 1e-12 }],
  };
  const failed = runAllBenchmarks(engine, brokenBench);
  assert.equal(failed.allPassed, false);
  assert.ok(failed.results[0].diagnosis.startsWith('FAILED ('));
});

test('Stage 14 UI integration: Inspector L1-5 metadata, Atlas Azimuth, Astronomical Lensing & Cruise mode', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    // 1. Inspector exposes Formula, Constants, Method, Uncertainty & Level 1-5
    inspector.openScienceResult('GPS vs W0', engine.gr.gpsClockComparison());
    assert.equal(dlg.open, true);
    for (const label of ['Level 2', 'Formula', 'Variables', 'Constants', 'Assumptions', 'Method', 'Uncertainty']) {
      assert.ok(body.textContent.includes(label), `Inspector missing ${label}`);
    }
    closeBtn.click();
    assert.equal(dlg.open, false);

    // 2. Atlas surfaces forward Azimuth bearing
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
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
    assert.ok(atlasEl.textContent.includes('Azimuth'), 'Atlas light layer must display Azimuth bearing');

    // 3. Gravity Lensing displays physical Einstein ring theta_E
    const gravityEl = document.createElement('section');
    document.body.appendChild(gravityEl);
    mountGravityView(gravityEl, { engine, inspector, toast, exportDialog: null });
    gravityEl.querySelector('[data-gsub="lensing"]').click();
    assert.ok(gravityEl.textContent.includes('Physical Ring θE'));
    const astroSel = gravityEl.querySelector('#glens-astro');
    astroSel.value = 'cluster-abell';
    astroSel.dispatchEvent({ type: 'change' });
    assert.ok(gravityEl.textContent.includes('Galaxy Cluster'));

    // 4. Transit Constant Cruise mode exercises constantSpeedJourney cleanly
    const runsStore = await createRunsStore();
    const transitEl = document.createElement('section');
    document.body.appendChild(transitEl);
    mountTransitView(transitEl, { engine, inspector, toast, runsStore, exportDialog: null });
    const tripSel = transitEl.querySelector('#tv-trip-mode');
    tripSel.value = 'cruise-80';
    tripSel.dispatchEvent({ type: 'change' });
    assert.ok(transitEl.textContent.includes('L_ship:'));
    assert.ok(transitEl.textContent.includes('0.800000c'));

    // 5. Verify displays 21/21 benchmarks & Level 1..5 taxonomy
    const verifyEl = document.createElement('section');
    document.body.appendChild(verifyEl);
    mountVerifyView(verifyEl, {
      engine,
      inspector,
      toast,
      runsStore,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
    });
    const summaryReport = engine.runBenchmarks();
    assert.ok(verifyEl.textContent.includes(`${summaryReport.total}/${summaryReport.total} benchmarks PASSED`));
    assert.ok(verifyEl.textContent.includes('Level 1: Exact Mathematical Result'));
    assert.ok(verifyEl.textContent.includes('Level 5: Conceptual Demonstration'));
  });
});

test('Stage 14 (v2.2.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 20200);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./core/provenance.js'"), 'sw.js missing core/provenance.js');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Azimuth', 'Physical Ring Scale', 'Constant Cruise', 'Checks', 'Levels 1–5']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 14 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/v[2345]\./.test(readme) && /\b2[1-9]\b|\b3[0-9]\b/.test(readme));
});
