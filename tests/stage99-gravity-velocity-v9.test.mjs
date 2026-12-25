import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createTerrellRenderer } from '../render/terrell-canvas.js';
import { createSpacetimeRenderer } from '../render/spacetime-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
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

test('Stage 3 Velocity 3D: Terrell-Penrose vs Lorentz renderer orbits in 3D, pinches to zoom & resets cleanly', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const wrap = document.createElement('div');
    wrap.getBoundingClientRect = () => ({ width: 360, height: 220, left: 0, top: 0 });
    const canvas = document.createElement('canvas');
    wrap.appendChild(canvas);

    const tr = createTerrellRenderer(canvas, engine.terrell);
    tr.resize();
    tr.setState({ shape: 'cube', beta: 0.8, overlayMode: false });

    const c0 = tr.getCameraState();
    assert.equal(c0.lonDeg, 0);
    assert.equal(c0.zoom, 1.0);

    // Drag orbits 3D view around both cubes
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 120, clientY: 110 });
    canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 180, clientY: 90 });
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 180, clientY: 90 });
    assert.notEqual(tr.getCameraState().lonDeg, 0);

    // Two-finger pinch zoom increases magnification
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 10, clientX: 100, clientY: 110 });
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 11, clientX: 160, clientY: 110 });
    canvas.dispatchEvent({ type: 'pointermove', pointerId: 11, clientX: 220, clientY: 110 });
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 11, clientX: 220, clientY: 110 });
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 10, clientX: 100, clientY: 110 });
    assert.ok(tr.getCameraState().zoom > 1.0);

    // Programmatic instant reset clears zoom & rotation
    tr.resetCamera({ instant: true });
    assert.equal(tr.getCameraState().zoom, 1.0);
    assert.equal(tr.getCameraState().lonDeg, 0);
    tr.destroy();
  });
});

test('Stage 3 Gravity 3D: Flamm 3D revolved well orbits/pinches & UI toggles between 3D Well (L5) and 2D Radial Slice', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const wrap = document.createElement('div');
    wrap.getBoundingClientRect = () => ({ width: 360, height: 220, left: 0, top: 0 });
    const canvas = document.createElement('canvas');
    wrap.appendChild(canvas);

    const drawn = [];
    const origGetCtx = canvas.getContext.bind(canvas);
    canvas.getContext = (type) => {
      const ctx = origGetCtx(type);
      const origFillText = ctx.fillText.bind(ctx);
      ctx.fillText = (txt, ...rest) => {
        drawn.push(String(txt));
        return origFillText(txt, ...rest);
      };
      return ctx;
    };

    const sr = createSpacetimeRenderer(canvas);
    sr.resize();
    sr.setFlamm({ bodyName: 'Test Star', rRatio: 2.5, dtauOverDt: 0.7746, spinChi: 0, view3d: true });
    assert.ok(drawn.some((t) => t.includes('3D FLAMM EMBEDDING (L5 ILLUSTRATIVE)')));

    const yaw0 = sr.getWellCameraState().lonDeg;
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 140, clientY: 110 });
    canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 200, clientY: 100 });
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 200, clientY: 100 });
    assert.notEqual(sr.getWellCameraState().lonDeg, yaw0);
    sr.destroy();

    // Mounted Gravity + Velocity view checks
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const gPanel = document.createElement('section');
    document.body.appendChild(gPanel);
    const gv = mountGravityView(gPanel, { engine, inspector, toast, exportDialog: null });
    try {
      gPanel.querySelector('[data-gsub="spacetime"]').click();
      const flamm3dBtn = gPanel.querySelector('#st-flamm-3d-btn');
      assert.ok(flamm3dBtn);
      assert.ok(flamm3dBtn.textContent.includes('3D Well'));
      flamm3dBtn.click();
      assert.ok(flamm3dBtn.textContent.includes('2D Radial Slice'));
    } finally {
      gv.destroy();
    }

    const vPanel = document.createElement('section');
    document.body.appendChild(vPanel);
    const vv = mountVelocityView(vPanel, { engine, inspector, toast, exportDialog: null });
    try {
      vPanel.querySelector('#vel-mode-opt').click();
      assert.equal(vPanel.querySelector('#vel-opt-stage').style.display, 'block');
    } finally {
      vv.destroy();
    }
  });
});
