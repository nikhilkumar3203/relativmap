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
import { createGeodesyRenderer } from '../render/geodesy-canvas.js';
import { createCosmosRenderer } from '../render/cosmos-canvas.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 3 Viz: Verify hides plotter on eq/system mobile tabs and shows on crossmenu/numerical/benchmarks', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    dlg.append(document.createElement('h2'), document.createElement('div'), document.createElement('button'));
    const inspector = createInspectorController(dlg, dlg.children[0], dlg.children[1], dlg.children[2], engine.accuracy);
    const panel = document.createElement('section');
    document.body.appendChild(panel);

    const view = mountVerifyView(panel, {
      engine,
      inspector,
      toast,
      runsStore: await createRunsStore(),
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
      deferInitialAudit: true,
    });

    const plotterCard = panel.querySelector('#ver-plotter-card');
    assert.ok(plotterCard, 'Plotter card must exist');
    assert.notEqual(plotterCard.style.display, 'none', 'Plotter card visible on initial crossmenu tab');

    for (const hiddenTab of ['eq', 'system']) {
      panel.querySelector(`[data-vsub="${hiddenTab}"]`).dispatchEvent({ type: 'click' });
      assert.equal(plotterCard.style.display, 'none', `Plotter card hidden on ${hiddenTab}`);
    }
    for (const shownTab of ['numerical', 'benchmarks', 'crossmenu']) {
      panel.querySelector(`[data-vsub="${shownTab}"]`).dispatchEvent({ type: 'click' });
      assert.equal(plotterCard.style.display, '', `Plotter card restored on ${shownTab}`);
    }
    await new Promise((r) => setTimeout(r, 25));
    view.destroy();
  });
});

function captureCanvasTexts(canvas) {
  const texts = [];
  const ctx = canvas.getContext('2d');
  const orig = ctx.fillText.bind(ctx);
  ctx.fillText = (str, ...rest) => {
    texts.push(String(str));
    return orig(str, ...rest);
  };
  canvas.getContext = () => ctx;
  canvas.parentElement = { getBoundingClientRect: () => ({ width: 360, height: 220 }) };
  return texts;
}

test('Stage 3 Viz: Canvases expose epistemic corner badges & TIMEFLOW Inspector displays Surface Map badge', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const vCanvas = document.createElement('canvas');
    const vTexts = captureCanvasTexts(vCanvas);
    const vRend = createVerifyRenderer(vCanvas);
    vRend.resize();
    vRend.setState({ mode: 'precision', testX: 1e-12, sweep: [], formula: '1 - sqrt(1 - x)' });
    assert.ok(vTexts.some((t) => t.includes('[L1 EXACT IDENTITY]')));
    vRend.setState({ mode: 'status', summaryCounts: { VERIFIED: 6, APPROXIMATE: 1, WARNING: 0, FAILED: 0, UNVERIFIED: 0 }, benchmarkStats: { passed: 81, total: 81 } });
    assert.ok(vTexts.some((t) => t.includes('[L1–L3 AUDIT]')));
    vRend.destroy();

    const gCanvas = document.createElement('canvas');
    const gTexts = captureCanvasTexts(gCanvas);
    const gRend = createGeodesyRenderer(gCanvas);
    gRend.resize();
    assert.ok(gTexts.some((t) => t.includes('L5 VISUAL (48x FLATTENING)')));
    gRend.destroy();

    const cCanvas = document.createElement('canvas');
    const cTexts = captureCanvasTexts(cCanvas);
    const cRend = createCosmosRenderer(cCanvas, engine.cosmology);
    cRend.resize();
    cRend.setState({ mode: 'distances', curves: [{ z: 0, dc: 0, da: 0, dl: 0, ctl: 0 }], zMaxCurve: 6 });
    assert.ok(cTexts.some((t) => t.includes('[L4 NUMERICAL]')));
    cRend.destroy();

    // TIMEFLOW Inspector surface badge: NASA MAP for Earth, PROCEDURAL SHADED for Apophis
    const dlg = document.createElement('dialog');
    dlg.append(document.createElement('h2'), document.createElement('div'), document.createElement('button'));
    const inspector = createInspectorController(dlg, dlg.children[0], dlg.children[1], dlg.children[2], engine.accuracy);
    const toast = createToastController(document.createElement('div'));
    const tfContainer = document.createElement('section');
    document.body.appendChild(tfContainer);

    const view = mountTimeflowView(tfContainer, {
      engine,
      inspector,
      toast,
      runsStore: await createRunsStore(),
      exportDialog: null,
      glCanvasFactory: () => null,
    });
    const surfBadgeEarth = tfContainer.querySelector('#tf-surface-badge');
    assert.ok(surfBadgeEarth && surfBadgeEarth.textContent.includes('NASA MAP'));

    const bodySel = tfContainer.querySelector('#tf-body-select');
    bodySel.value = 'apophis';
    bodySel.dispatchEvent({ type: 'change' });
    const surfBadgeApophis = tfContainer.querySelector('#tf-surface-badge');
    assert.ok(surfBadgeApophis && surfBadgeApophis.textContent.includes('PROCEDURAL'));
    await new Promise((r) => setTimeout(r, 25));
    view.destroy();
  });
});
