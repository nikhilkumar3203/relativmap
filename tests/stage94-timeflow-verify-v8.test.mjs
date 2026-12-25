import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { createVerifyRenderer } from '../render/verify-canvas.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeInspector(document, engine) {
  const dlg = document.createElement('dialog');
  const t = document.createElement('h2');
  const b = document.createElement('div');
  const c = document.createElement('button');
  dlg.append(t, b, c);
  return createInspectorController(dlg, t, b, c, engine.accuracy);
}

function makeMemStorage() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
  };
}

test('Stage 5 Verify 2.0: sticky dock, bench-error residual chart, Layers, Presets, Compare A/B, Insight & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    // Direct canvas verification of new 'bench-error' residual mode + tolerance line
    const canvasTexts = [];
    const probeCanvas = document.createElement('canvas');
    probeCanvas.parentElement = { getBoundingClientRect: () => ({ width: 380, height: 220 }) };
    const ctx = probeCanvas.getContext('2d');
    const origFillText = ctx.fillText.bind(ctx);
    ctx.fillText = (str, ...rest) => {
      canvasTexts.push(String(str));
      return origFillText(str, ...rest);
    };
    probeCanvas.getContext = () => ctx;
    const benchReport = engine.runBenchmarks();
    const vc = createVerifyRenderer(probeCanvas);
    vc.resize();
    vc.setState({
      mode: 'bench-error',
      benchmarkStats: { passed: benchReport.passedCount, total: benchReport.total },
      benchmarkResults: benchReport.results,
      showToleranceBounds: true,
    });
    assert.ok(canvasTexts.some((t) => t.includes('MODEL vs REFERENCE RESIDUALS')));
    vc.destroy();

    const view = mountVerifyView(panel, {
      engine,
      inspector,
      toast,
      runsStore: null,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
      deferInitialAudit: false,
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      const plotterCard = panel.querySelector('#ver-plotter-card');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'Verify must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#ver-viewport-stage-wrap .guide-points').length, 0);

      // eq and system tabs hide both sticky dock and plotter card cleanly
      panel.querySelector('[data-vsub="eq"]').click();
      assert.equal(dock.style.display, 'none');
      assert.equal(plotterCard.style.display, 'none');

      panel.querySelector('[data-vsub="numerical"]').click();
      assert.notEqual(dock.style.display, 'none');
      assert.equal(plotterCard.style.display, '');

      // Layers: exclusive plot modes sync with #ver-plot-mode-* buttons
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="plot-bench"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="plot-bench"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="plot-precision"]').classList.contains('active'), false);
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));
      assert.equal(panel.querySelector('#ver-plot-mode-bench').classList.contains('active'), true);

      // Presets: GPS Geoid Residual & Cancel 1-sqrt(1-x)
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="gps-w0-bench"]') });
      assert.equal(panel.querySelector('#ver-panel-benchmarks').style.display, 'flex');
      assert.equal(panel.querySelector('#ver-bench-filter').value, 'GPS');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      assert.ok(dock.querySelector('[data-drawer="insight"]').textContent.includes('UNVERIFIED'));

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="cancel-sqrt-1e12"]') });
      assert.equal(panel.querySelector('#ver-panel-numerical').style.display, 'flex');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const numInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(numInsight.includes('WHY:') && numInsight.includes('10^-12'));

      // Compare A <-> B across cancellation probes (x = 10^-6 vs 10^-12)
      const expSlider = panel.querySelector('#ver-num-exp');
      expSlider.value = '-6';
      expSlider.dispatchEvent({ type: 'input' });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      expSlider.value = '-12';
      expSlider.dispatchEvent({ type: 'input' });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Naive Digits') && cmpText.includes('Digits Lost'));

      // AST preset switches cleanly to eq and hides dock
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="schwarzschild-ast"]') });
      assert.equal(panel.querySelector('#ver-panel-eq').style.display, 'flex');
      assert.equal(dock.style.display, 'none');
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});

test('Stage 5 TIMEFLOW 2.0: sticky dock, Helio/SSB & Retarded layers, Fullscreen sync, N-Body/Ephemeris Presets, Compare A/B & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountTimeflowView(panel, {
      engine,
      inspector,
      toast,
      runsStore: null,
      exportDialog: null,
      storageAdapter: makeMemStorage(),
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'TIMEFLOW must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#tf-viewport-stage-wrap .guide-points').length, 0);
      assert.ok(dock.querySelector('#tf-canvas-stage'), '3D stage must reside inside sticky dock');

      // Fullscreen button <-> Adaptive mode stay synchronized
      panel.querySelector('#tf-fullscreen-btn').click();
      assert.equal(panel.querySelector('#tf-fullscreen-btn').getAttribute('aria-pressed'), 'true');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-vmode="normal"]') });
      assert.equal(panel.querySelector('#tf-fullscreen-btn').getAttribute('aria-pressed'), 'false');

      // Layers: origin-helio <-> origin-ssb mutual exclusion syncs with #tf-origin-ssb + frame pill
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="origin-helio"]').classList.contains('active'), true);
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="origin-ssb"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="origin-ssb"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="origin-helio"]').classList.contains('active'), false);
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));
      assert.ok(panel.querySelector('#tf-origin-ssb').className.includes('active'));
      assert.ok(panel.querySelector('#tf-frame-pill').textContent.includes('SSB'));

      // Bidirectional toggle from TIMEFLOW button updates LayerManager
      panel.querySelector('#tf-tog-orbits').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="tf-orbits"]').classList.contains('active'), false);

      // Presets: Earth-Moon Optical Retarded enables tf-retarded and updates Insight WHY
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="earth-moon-retarded"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const retInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(retInsight.includes('Retarded Optical') && retInsight.includes('WHY:'));

      // Preset: Mercury 1PN GR N-Body switches simMode to nbody & exposes symplectic Insight WHY
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="mercury-1pn-precession"]') });
      assert.equal(view.getSimMode(), 'nbody');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const nbInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(nbInsight.includes('L4 ') && nbInsight.includes('Yoshida'));

      // Compare A <-> B across Earth vs Jupiter in Ephemeris
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="apophis-2029-flyby"]') });
      assert.equal(view.getSimMode(), 'ephemeris');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="j2020-conjunction"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Helio Distance') && cmpText.includes('Orbital Speed'));
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});
