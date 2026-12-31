import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  COSMIC_SCALE_ANCHORS,
  DEEP_SPACE_PRESETS,
  LADDER_LOG_MIN,
  LADDER_LOG_MAX,
  formatCosmicSpan,
  buildScaleLadderComparison,
  compareStellarEntries,
} from '../core/physics/cosmic-scale-ladder.js';
import { COMPARISON_PRESETS } from '../core/physics/timeflow-profiles.js';
import { buildComparisonScaleSvg } from '../ui/timeflow-compare-dialog.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 9 pure cosmic scale ladder: monotonicity, exact physical intuition, Schwarzschild r_s & deep-space comparison', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const constants = bundle.constantsData.constants;
  const split = engine.time.createSplitEpoch(2451545.0);
  const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

  // 1. Anchors span > 26 orders of magnitude and sort monotonically in log10(m)
  assert.ok(COSMIC_SCALE_ANCHORS.length >= 18);
  const logs = COSMIC_SCALE_ANCHORS.map((a) => Math.log10(a.span_m));
  for (let i = 1; i < logs.length; i += 1) {
    assert.ok(logs[i] > logs[i - 1], `Anchor order violation at index ${i}`);
  }
  assert.ok(logs[0] >= LADDER_LOG_MIN && logs[logs.length - 1] <= LADDER_LOG_MAX);
  assert.ok(logs[logs.length - 1] - logs[0] > 26, 'Expected >26 orders of magnitude from spacecraft to observable universe');

  // 2. Unit formatting spans mm -> m -> km -> AU -> ly -> kpc -> Mpc -> Gly
  assert.equal(formatCosmicSpan(0.00887, constants), '8.87 mm');
  assert.equal(formatCosmicSpan(0.5, constants), '50.00 cm');
  assert.ok(formatCosmicSpan(6371000, constants).includes('km'));
  assert.ok(formatCosmicSpan(30.07 * constants.AU.value, constants).includes('AU'));
  assert.ok(formatCosmicSpan(constants.ly.value, constants).includes('ly'));
  assert.ok(formatCosmicSpan(16000 * constants.pc.value, constants).includes('kpc'));
  assert.ok(formatCosmicSpan(46.5e9 * constants.ly.value, constants).includes('Gly'));

  // 3. Jupiter vs Earth ladder intuition metrics match analytical physics
  const jupEarth = engine.timeflowProfiles.compareObjectProfiles('jupiter', 'earth', { snapshot: snap, tdbSplit: split }).value;
  const ladderJE = buildScaleLadderComparison(jupEarth.profileA, jupEarth.profileB, { constants });
  assert.equal(ladderJE.bothNaturalBodies, true);
  assert.equal(ladderJE.largerName, 'Jupiter');
  assert.equal(ladderJE.smallerName, 'Earth');
  assert.ok(Math.abs(ladderJE.volumeFitCount - 1321) < 12, `Expected ~1321 Earths inside Jupiter, got ${ladderJE.volumeFitCount}`);
  assert.ok(Math.abs(ladderJE.ordersOfMagnitude - Math.log10(69911 / 6371)) < 0.005);
  assert.ok(ladderJE.weightOnB_kg > 98 && ladderJE.weightOnB_kg < 102, '100 kg on Earth ~ 100 kg');
  assert.ok(ladderJE.weightOnA_kg > 240 && ladderJE.weightOnA_kg < 270, '100 kg on Earth feels like ~253 kg on Jupiter');
  assert.ok(Math.abs(ladderJE.schwarzschildB_m - 0.00887) < 0.0002, 'Earth Schwarzschild radius ~8.87 mm');
  assert.ok(Math.abs(ladderJE.lightCrossB_s - (2 * 6371000) / constants.c.value) < 1e-6);

  // 4. Spacecraft vs Asteroid flags non-natural body so volume fit is not misleading
  const v1v2 = engine.timeflowProfiles.compareObjectProfiles('voyager-1', 'voyager-2', { snapshot: snap, tdbSplit: split }).value;
  const ladderV = buildScaleLadderComparison(v1v2.profileA, v1v2.profileB, { constants });
  assert.equal(ladderV.bothNaturalBodies, false);
  assert.equal(ladderV.ordersOfMagnitude, 0);

  // 5. Observatory deep-space stellar & black hole comparisons (honest Schwarzschild r_s, no fake photosphere)
  const sunBet = compareStellarEntries('sun', 'betelgeuse', { celestialIndex: engine.celestialIndex, constants });
  assert.equal(engine.accuracy.isValidScienceResult(sunBet), true);
  assert.ok(Math.abs(sunBet.value.ratiosAtoB.radius - (1 / 764)) < 1e-4);
  assert.ok(sunBet.value.ordersOfMagnitude > 2.8);
  assert.ok(sunBet.value.disclosure.includes('Observatory catalog comparison'));

  const sgrM87 = compareStellarEntries('sgr-a-star-ext', 'm87-star-ext', { celestialIndex: engine.celestialIndex, constants });
  assert.ok(sgrM87.value.a.spanLabel.includes('Schwarzschild'));
  assert.ok(sgrM87.value.b.spanLabel.includes('Schwarzschild'));
  assert.ok(Math.abs(sgrM87.value.ratiosAtoB.mass - (4297000 / 6.5e9)) < 1e-5);
  assert.equal(DEEP_SPACE_PRESETS.length, 6);

  // 6. Purity & offline constraints
  const ladderSrc = readFileSync(join(ROOT_DIR, 'core/physics/cosmic-scale-ladder.js'), 'utf8');
  assert.equal(/https?:\/\//i.test(ladderSrc), false, 'Zero external URLs in cosmic-scale-ladder.js');
  for (const banned of ['window.', 'document.', 'navigator.', 'localStorage', 'indexedDB', 'fetch(', 'node:']) {
    assert.equal(ladderSrc.includes(banned), false, `Forbidden browser/node reference "${banned}" in core module`);
  }
  assert.ok(readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8').includes('./core/physics/cosmic-scale-ladder.js'));

  // 7. New Stage 2 comparison presets present alongside original 7
  const presetIds = new Set(COMPARISON_PRESETS.map((p) => p.id));
  for (const expectedId of ['earth-mars', 'ryugu-bennu', 'voyager1-2', 'jupiter-juno', 'saturn-cassini', 'earth-parker', 'halley-halebopp']) {
    assert.ok(presetIds.has(expectedId), `Missing comparison preset "${expectedId}"`);
  }

  // 8. Cosmic Ladder SVG renders clean dark matte diagram with explicit logarithmic disclosure
  const svgLadder = buildComparisonScaleSvg(jupEarth, 'ladder', { constants });
  assert.ok(svgLadder.includes('COSMIC SCALE LADDER'));
  assert.ok(svgLadder.includes('Observable Universe'));
  assert.ok(svgLadder.includes('Logarithmic visual scale'));
  assert.ok(svgLadder.includes('Jupiter') && svgLadder.includes('Earth'));
});

test('Stage 9 UI integration: hero media pair with fallback, Cosmic Ladder mode, intuition strip & Observatory deep-space comparator', async () => {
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

      tfEl.querySelector('#tf-open-compare-btn').click();
      const dlg = document.getElementById('tf-compare-dialog');
      assert.ok(dlg);

      // Select Ryugu vs Bennu preset -> verifies honest fallback schematic on Ryugu + real image on Bennu
      dlg.querySelector('[data-tfcmp-preset="ryugu-bennu"]').click();
      assert.deepEqual(
        { idA: view.getCompareDialogState().idA, idB: view.getCompareDialogState().idB },
        { idA: 'ryugu', idB: 'bennu' },
      );
      const mediaPair = dlg.querySelector('.tf-cmp-media-pair');
      assert.ok(mediaPair, 'Hero media pair strip must render inside Comparison Lab');
      const frames = mediaPair.querySelectorAll('.rm-media-frame');
      assert.equal(frames.length, 2, 'Expected 2 side-by-side media frames');
      assert.equal(frames[0].getAttribute('data-media-fallback'), '1', 'Ryugu must show honest ILLUSTRATION fallback');
      assert.ok(frames[1].getAttribute('data-media-id')?.includes('bennu'), 'Bennu must show bundled NASA hero image');

      // Switch to Cosmic Ladder (Log10) scale graphic
      dlg.querySelector('[data-tfcmpscale="ladder"]').click();
      assert.equal(view.getCompareDialogState().graphicScale, 'ladder');
      assert.ok(dlg.querySelector('#tf-cmp-body').innerHTML.includes('COSMIC SCALE LADDER'));

      // Verify scientific intuition strip & inline guide points exist
      assert.ok(dlg.querySelector('#tf-cmp-intuition'), 'Scientific intuition strip must render');
      assert.ok(dlg.querySelector('#tf-cmp-body .guide-points'), 'Inline guide-points must sit above scale controls');

      // Switch deep-space comparator preset to Sgr A* vs M87*
      const deepPresetBtn = dlg.querySelector('[data-tfcmp-deep-preset="sgra-m87"]');
      assert.ok(deepPresetBtn, 'Deep-space Observatory preset button must render');
      deepPresetBtn.click();
      const deepBodyHtml = dlg.querySelector('#tf-cmp-deep-details').innerHTML;
      assert.ok(deepBodyHtml.includes('Sagittarius A*') && deepBodyHtml.includes('M87*'));
      assert.ok(deepBodyHtml.includes('Schwarzschild r_s'));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
