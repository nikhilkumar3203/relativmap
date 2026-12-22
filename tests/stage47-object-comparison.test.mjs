import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildComparisonScaleSvg } from '../ui/timeflow-compare-dialog.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5.2-5 pure comparison engine: cross-category scaling ratios, light lag, closing rates & extreme dynamic range', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const split = engine.time.createSplitEpoch(2451545.0);
  const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

  // 1. Jupiter vs Earth scaling ratios (R_J ~ 10.97 R_E, Vol ~ 1321x, M ~ 317.8x)
  const jupEarth = engine.timeflowProfiles.compareObjectProfiles('jupiter', 'earth', { snapshot: snap, tdbSplit: split });
  assert.equal(engine.accuracy.isValidScienceResult(jupEarth), true);
  assert.ok(Math.abs(jupEarth.value.ratiosAtoB.radius - 10.973) < 0.02);
  assert.ok(Math.abs(jupEarth.value.ratiosAtoB.volume - 1321) < 10);
  assert.ok(Math.abs(jupEarth.value.ratiosAtoB.mass - 317.8) < 1);
  assert.ok(jupEarth.value.liveGeometry.separation_AU > 4.0 && jupEarth.value.liveGeometry.oneWayLight_s > 2000);
  assert.ok(jupEarth.value.deltasAminusB.clockOffset_usPerDay > 0, 'Jupiter sits deeper out of Solar well than Earth');

  // 2. Extreme pair: Sun vs Bennu (~2.84e6 radius ratio) -> flags extremeRatio & finite log bars
  const sunBennu = engine.timeflowProfiles.compareObjectProfiles('sun', 'bennu', { snapshot: snap, tdbSplit: split });
  assert.equal(engine.accuracy.isValidScienceResult(sunBennu), true);
  assert.equal(sunBennu.value.scaleGraphicSpec.extremeRatio, true);
  assert.ok(sunBennu.value.scaleGraphicSpec.logFracB > 0.05 && sunBennu.value.scaleGraphicSpec.logFracB < 0.6);

  const svgLin = buildComparisonScaleSvg(sunBennu.value, 'linear');
  const svgLog = buildComparisonScaleSvg(sunBennu.value, 'log');
  assert.ok(svgLin.includes('sub-pixel') && svgLin.includes('<0.7 px'));
  assert.ok(svgLog.includes('<rect') && svgLog.includes('LOG10 RADIUS'));

  // 3. Comet vs Interstellar ('Oumuamua has null mass -> mass ratio must be null, zero NaN)
  const halOum = engine.timeflowProfiles.compareObjectProfiles('halley', 'oumuamua', { snapshot: snap, tdbSplit: split });
  assert.equal(engine.accuracy.isValidScienceResult(halOum), true);
  assert.equal(halOum.value.ratiosAtoB.mass, null);
  assert.ok(halOum.value.liveGeometry.relSpeedVector_kms > 5);

  // 4. Cross-category Spacecraft vs Planet (ISS vs Earth) & Self-Comparison (Earth vs Earth)
  const issEarth = engine.timeflowProfiles.compareObjectProfiles('iss', 'earth', { snapshot: snap, tdbSplit: split });
  assert.equal(engine.accuracy.isValidScienceResult(issEarth), true);
  assert.ok(issEarth.value.liveGeometry.separation_km > 6500 && issEarth.value.liveGeometry.separation_km < 7100);

  const sameRes = engine.timeflowProfiles.compareObjectProfiles('earth', 'earth', { snapshot: snap, tdbSplit: split });
  assert.equal(sameRes.value.sameBody, true);
  assert.equal(sameRes.value.ratiosAtoB.radius, 1);
  assert.equal(sameRes.value.liveGeometry.separation_km, 0);
});

test('Stage 5.2-5 UI integration: Comparison Lab selectors, Swap A<->B, presets, Log scale toggle, 3D Link & v5.1.5 parity', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();

      // Open from Telemetry header Compare button
      const cmpBtn = tfEl.querySelector('#tf-open-compare-btn');
      assert.ok(cmpBtn, '#tf-open-compare-btn exists in Telemetry header');
      cmpBtn.click();

      assert.equal(view.getCompareDialogState().isOpen, true);
      const dlg = document.getElementById('tf-compare-dialog');
      assert.ok(dlg, '#tf-compare-dialog mounted in document');
      assert.ok(dlg.querySelector('.tf-info-controls .guide-points'), 'Comparison dialog includes inline guide-points');

      // Swap A <-> B swaps pair immediately
      const before = view.getCompareDialogState();
      assert.equal(before.idA, 'earth');
      dlg.querySelector('#tf-cmp-swap-btn').click();
      const swapped = view.getCompareDialogState();
      assert.equal(swapped.idA, before.idB);
      assert.equal(swapped.idB, before.idA);

      // Select preset "Saturn vs Titan" & toggle Log10 Scale Bars
      dlg.querySelector('[data-tfcmp-preset="sat-titan"]').click();
      assert.deepEqual(
        { idA: view.getCompareDialogState().idA, idB: view.getCompareDialogState().idB },
        { idA: 'saturn', idB: 'titan' },
      );
      dlg.querySelector('[data-tfcmpscale="log"]').click();
      assert.equal(view.getCompareDialogState().graphicScale, 'log');
      assert.ok(dlg.querySelector('#tf-cmp-body').innerHTML || dlg.querySelector('svg'), 'SVG scale graphic rendered');

      // Link A <-> B in 3D updates selected/reference selectors & closes dialog
      dlg.querySelector('#tf-cmp-link-btn').click();
      assert.equal(view.getCompareDialogState().isOpen, false);
      assert.equal(tfEl.querySelector('#tf-body-select').value, 'saturn');
      assert.equal(tfEl.querySelector('#tf-ref-select').value, 'titan');

      // Launch from Context Menu -> Compare on Mars opens Compare dialog cleanly
      view.openObjectMenu({
        bodyId: 'mars',
        candidates: [{ id: 'mars', name: 'Mars' }],
        x: 150,
        y: 160,
        stageWidth: 360,
        stageHeight: 480,
      });
      tfEl.querySelector('#tf-context-menu [data-tfctx-action="compare"]').click();
      assert.equal(view.getCompareDialogState().isOpen, true);
      assert.equal(view.getCompareDialogState().idA, 'mars');

      // Verify v5.1.5 + sw.js precache parity
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      assert.ok(maj * 10000 + min * 100 + pat >= 50105, `Expected >= 5.1.5, got ${pkg.version}`);
      const swTxt = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
      assert.ok(swTxt.includes('./ui/timeflow-compare-dialog.js'));
      assert.ok(swTxt.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'index.html'), 'utf8').includes(`v${pkg.version}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
