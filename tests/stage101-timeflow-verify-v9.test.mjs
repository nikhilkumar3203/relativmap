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
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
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

function makeSizedCanvas(document, w = 420, h = 240) {
  const wrap = document.createElement('div');
  wrap.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h });
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h });
  wrap.appendChild(canvas);
  document.body.appendChild(wrap);
  const ops = [];
  const baseCtx = canvas.getContext('2d');
  canvas.getContext = () => baseCtx;
  const origFillText = baseCtx.fillText.bind(baseCtx);
  baseCtx.fillText = (txt, ...rest) => {
    ops.push(String(txt));
    return origFillText(txt, ...rest);
  };
  return { wrap, canvas, ops };
}

test('Stage 5 Verify 3.0: interactive Float64 probe readout + clickable bench-error residual row inspection', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { canvas, ops } = makeSizedCanvas(document);
    const inspected = [];
    const ctrl = createVerifyRenderer(canvas, {
      onInspectBench: (row) => inspected.push(row),
    });

    try {
      ctrl.resize();
      ctrl.setState({
        mode: 'precision',
        point: { naiveDigitsRetained: 4.1, safeDigitsRetained: 15.95, naiveLostDigits: 11.85 },
        testX: 1e-12,
      });
      assert.ok(ops.some((t) => t.includes('Probe x=10^-12') && t.includes('Lost 11.8 dig')));

      ops.length = 0;
      ctrl.setState({
        mode: 'bench-error',
        benchmarkResults: [
          { id: 'b1', title: 'GPS W0 Potential Offset', relError: 2.3e-5, toleranceDesc: 'rel <= 0.01%', passed: true, tier: 'WEAK_FIELD_APPROX' },
          { id: 'b2', title: 'Michelson Identity', relError: 1e-15, toleranceDesc: 'rel <= 1e-12%', passed: true, tier: 'EXACT_MODEL' },
        ],
      });
      const rows = ctrl.getInteractiveRows();
      assert.equal(rows.length, 2);
      assert.ok(ops.some((t) => t.includes('TAP ROW')));

      const hitRow = rows[0];
      canvas.dispatchEvent({
        type: 'pointerdown',
        pointerId: 1,
        clientX: hitRow.x + 12,
        clientY: hitRow.y + hitRow.h * 0.5,
      });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: hitRow.x + 12, clientY: hitRow.y + hitRow.h * 0.5 });
      assert.equal(inspected.length, 1);
      assert.equal(inspected[0].id, 'b1');
    } finally {
      ctrl.destroy();
    }

    // Mounted Verify view integration (#ver-plot-inspect)
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);
    const view = mountVerifyView(panel, {
      engine,
      inspector,
      toast,
      storageAdapter: makeMemStorage(),
      deferInitialAudit: false,
    });
    try {
      panel.querySelector('[data-vsub="benchmarks"]').click();
      panel.querySelector('#ver-plot-mode-bench').click();
      const verCanvas = panel.querySelector('#ver-canvas');
      verCanvas.getBoundingClientRect = () => verCanvas.parentElement?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 640, height: 380, right: 640, bottom: 380 };
      verCanvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 60, clientY: 42 });
      verCanvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 60, clientY: 42 });
      const inspectCallout = panel.querySelector('#ver-plot-inspect');
      assert.equal(inspectCallout.style.display, 'block');
      assert.ok(inspectCallout.textContent.includes('relErr='));

      // Switching away hides inspector cleanly
      panel.querySelector('#ver-plot-mode-status').click();
      assert.equal(inspectCallout.style.display, 'none');
    } finally {
      view.destroy();
    }
  });
});

test('Stage 5 TIMEFLOW 3.0: apsis q/Q orbit markers, tf-apsis-markers layer, and unified VisualTierManager sync', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { canvas, ops } = makeSizedCanvas(document, 640, 420);
    const tfRenderer = createTimeflowRenderer(canvas, engine);
    try {
      tfRenderer.resize();
      const ephem = engine.ephemeris.getAllStatesAtEpoch(2451545.0).value;
      tfRenderer.camera.applyPreset('solar-overview');
      tfRenderer.setSnapshot(ephem);
      tfRenderer.setOptions({ select: 'mercury', orbits: true, apsisMarkers: true });
      assert.ok(ops.some((t) => t.startsWith('q ')) && ops.some((t) => t.startsWith('Q ')), 'Expected Perihelion q and Aphelion Q tags for eccentric Mercury orbit');

      ops.length = 0;
      tfRenderer.setOptions({ select: 'mercury', orbits: true, apsisMarkers: false });
      assert.equal(ops.some((t) => t.startsWith('q ')), false);
    } finally {
      tfRenderer.destroy();
    }

    const storage = makeMemStorage();
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);
    const view = mountTimeflowView(panel, {
      engine,
      inspector,
      toast,
      storageAdapter: storage,
    });
    try {
      const tierMgr = view.getVisualTierManager();
      assert.ok(tierMgr);
      assert.equal(tierMgr.get(), 'balanced');

      const gfxSel = panel.querySelector('#tf-gfx-tier');
      gfxSel.value = 'high';
      gfxSel.dispatchEvent({ type: 'change' });
      assert.equal(tierMgr.get(), 'high');

      const dock = panel.querySelector('.rm-viewport-dock');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      const apsisBtn = dock.querySelector('[data-layer-toggle="tf-apsis-markers"]');
      assert.ok(apsisBtn && apsisBtn.classList.contains('active'));
      dock.dispatchEvent({ type: 'click', target: apsisBtn });
      assert.equal(dock.querySelector('[data-layer-toggle="tf-apsis-markers"]').classList.contains('active'), false);
    } finally {
      view.destroy();
    }
  });
});
