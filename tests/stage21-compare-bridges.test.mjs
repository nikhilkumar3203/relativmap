import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('compareCosmologies & cosmologicalEinsteinLens verify model deltas, turnaround safety, and Hogg (1999) FLRW lensing', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const cmpRes = engine.cosmology.compareCosmologies('planck-2018', 'shoes-2022', { z: 1.0 });
  assert.equal(cmpRes.value.modelA.valid, true);
  assert.equal(cmpRes.value.modelB.valid, true);
  assert.ok(cmpRes.value.deltas.presentAgeDiff_Gyr > 1.0); // Planck ~13.80 vs SH0ES ~12.72
  assert.ok(cmpRes.value.deltas.h0Diff_km_s_Mpc < 0);

  // Big Bounce / Loitering closed combination (small Omega_m, large Omega_Lambda => H^2 <= 0 in past) halts safely
  const badCmp = engine.cosmology.compareCosmologies(
    { H0_km_s_Mpc: 70, omegaM: 0.05, omegaLambda: 2.5, enforceFlatness: false },
    'planck-2018',
    { z: 2.0 },
  );
  assert.equal(badCmp.value.modelA.valid, false);
  assert.equal(badCmp.value.modelA.errorCode, 'COSMO_INVALID_EXPANSION');
  assert.equal(badCmp.value.deltas, null);

  // Benchmark verification
  const report = engine.runBenchmarks();
  assert.ok(report.total >= 34);
  assert.equal(report.passedCount, report.total);
  const flrwLensBench = report.results.find((r) => r.id === 'cosmo-flrw-lensing-einstein-ring');
  assert.equal(flrwLensBench?.passed, true);
});

test('Cosmos Compare sub-tab, custom FLRW sliders, turnaround protection, and Gravity/Velocity/Transit bridges mount in mock DOM', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const cosEl = document.createElement('section');
    const gravEl = document.createElement('section');
    document.body.append(cosEl, gravEl);

    mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    mountGravityView(gravEl, { engine, inspector, toast, exportDialog: null });

    // Switch to Compare & Bridges tab
    cosEl.querySelector('[data-csub="compare"]').dispatchEvent({ type: 'click' });
    assert.equal(cosEl.querySelector('#cos-panel-compare').style.display, 'flex');
    assert.ok(cosEl.querySelector('#cos-cmp-metrics').textContent.includes('Cosmic Age t0'));
    assert.ok(cosEl.querySelector('#cos-bridge-list').textContent.includes('Velocity Bridge'));
    assert.ok(cosEl.querySelector('#cos-bridge-list').textContent.includes('Gravity Bridge'));
    assert.ok(cosEl.querySelector('#cos-bridge-list').textContent.includes('Transit Bridge'));

    // Uncheck Enforce Flatness and tune Omega_Lambda to non-flat open geometry -> publishes cosmoCustomParams
    const flatBox = cosEl.querySelector('#cos-cust-flat');
    flatBox.checked = false;
    flatBox.dispatchEvent({ type: 'change' });
    const olSlider = cosEl.querySelector('#cos-cust-ol');
    olSlider.value = '20'; // Omega_Lambda = 0.20 (Open cosmology)
    olSlider.dispatchEvent({ type: 'input' });

    const snapAfterCustom = engine.bus.getSnapshot();
    assert.equal(snapAfterCustom.cosmoModelId, 'custom-flrw');
    assert.equal(snapAfterCustom.cosmoCustomParams.omegaLambda, 0.2);
    assert.ok(cosEl.querySelector('#cos-cmp-metrics').textContent.includes('OPEN'));

    // Gravity Lensing tab evaluates FLRW Cosmological Lens bridge cleanly
    gravEl.querySelector('[data-gsub="lensing"]').dispatchEvent({ type: 'click' });
    const astroSel = gravEl.querySelector('#glens-astro');
    astroSel.value = 'flrw-cosmos-lens';
    astroSel.dispatchEvent({ type: 'change' });
    assert.ok(gravEl.querySelector('#glens-metrics').textContent.includes('FLRW zL='));

    // Velocity Bridge button switches activeWorkspace to 'velocity' and sets positive rapidity
    const velBridgeBtn = cosEl.querySelector('#cos-bridge-list button');
    velBridgeBtn.dispatchEvent({ type: 'click' });
    const afterBridge = engine.bus.getSnapshot();
    assert.equal(afterBridge.activeWorkspace, 'velocity');
    assert.ok(afterBridge.rapidity > 0.5);

    // Reset custom cosmology back to Planck 2018
    cosEl.querySelector('#cos-cust-reset').dispatchEvent({ type: 'click' });
    assert.equal(engine.bus.getSnapshot().cosmoModelId, 'planck-2018');
    assert.equal(engine.bus.getSnapshot().cosmoCustomParams, null);
  });
});

test('Stage 21 (v2.9.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 20900);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.9\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Custom FLRW Comparison', 'Hogg 1999 Lensing', '34 Checks']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 21 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.9.0') && readme.includes('34') && readme.includes('30'));
});
