import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createObservatoryRenderer } from '../render/observatory-canvas.js';
import { createCosmosRenderer } from '../render/cosmos-canvas.js';
import { createVoyageRenderer } from '../render/voyage-canvas.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTransitView } from '../ui/transit-view.js';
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

function makeSizedCanvas(document, w = 400, h = 260) {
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
  baseCtx.fillText = (text, ...rest) => {
    ops.push(String(text));
    return origFillText(text, ...rest);
  };
  return { wrap, canvas, ops };
}

test('Stage 4 Observatory 3.0: 3D ICRS Celestial Sphere orbit/pinch/parallax + all catalog star hitTargets preserved', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { canvas, ops } = makeSizedCanvas(document);
    const stars = engine.astrophysics.stars;
    const ctrl = createObservatoryRenderer(canvas);
    try {
      ctrl.resize();
      ctrl.setState({ mode: 'sky', stars, starAId: 'sun', starBId: 'betelgeuse', showParallaxDepth: false });
      const hits = ctrl.getHitTargets();
      assert.ok(hits.length >= 15, `Expected >=15 transparent 3D celestial hit targets, got ${hits.length}`);
      assert.ok(hits.some((h) => h.id === 'betelgeuse'), 'Betelgeuse must remain selectable even on back hemisphere');
      assert.ok(ops.some((t) => t.includes('3D ICRS J2000 CELESTIAL SPHERE')));

      const before = ctrl.getSkyCameraState();
      // Orbit drag
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 120, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 170, clientY: 95 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 170, clientY: 95 });
      const afterDrag = ctrl.getSkyCameraState();
      assert.notEqual(afterDrag.lonDeg, before.lonDeg);

      // Pinch zoom
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 100, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: 180, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: 250, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 100, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 2, clientX: 250, clientY: 120 });
      assert.ok(ctrl.getSkyCameraState().zoom > afterDrag.zoom);

      // Switch to 3D Parallax mode & reset camera
      ops.length = 0;
      ctrl.setState({ showParallaxDepth: true });
      assert.ok(ops.some((t) => t.includes('LOG10 pc')));
      ctrl.resetSkyCamera();
      assert.equal(Math.round(ctrl.getSkyCameraState().zoom * 100), 100);
    } finally {
      ctrl.destroy();
    }

    // UI View integration: #obs-sky-mode-pill <-> obsLayerManager + #obs-sky-parallax
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);
    const view = mountObservatoryView(panel, { engine, inspector, toast, exportDialog: null });
    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      const skyPill = panel.querySelector('#obs-sky-mode-pill');
      const parallaxWrap = panel.querySelector('#obs-sky-parallax-wrap');
      const parallaxChk = panel.querySelector('#obs-sky-parallax');
      assert.ok(skyPill && parallaxChk);
      assert.equal(parallaxWrap.style.display, 'none');

      skyPill.click();
      assert.equal(skyPill.classList.contains('active'), true);
      assert.equal(parallaxWrap.style.display, 'inline-flex');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="celestial-sphere"]').classList.contains('active'), true);

      parallaxChk.checked = true;
      parallaxChk.dispatchEvent({ type: 'change' });
      panel.querySelector('#obs-sky-reset').click();
    } finally {
      view.destroy();
    }
  });
});

test('Stage 4 Cosmos 3.0: 3D Comoving Lattice orbit/pinch isolated from 2D Distances/Horizons scrubbing', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { canvas, ops } = makeSizedCanvas(document);
    const ctrl = createCosmosRenderer(canvas, engine.cosmology);
    try {
      ctrl.resize();
      ctrl.setState({ mode: 'grid', zTarget: 10, progress: 0.65 });
      assert.ok(ops.some((t) => t.includes('COMOVING EXPANSION GRID')));
      assert.ok(ops.some((t) => t.includes('No explosion center')));

      const before = ctrl.getGridCameraState();
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 100, clientY: 100 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 155, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 155, clientY: 120 });
      const afterOrbit = ctrl.getGridCameraState();
      assert.notEqual(afterOrbit.lonDeg, before.lonDeg);

      // Switching to 2D distances must NOT rotate 3D gridCamera
      ctrl.setState({ mode: 'distances', curves: [] });
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 120, clientY: 100 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 190, clientY: 100 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 190, clientY: 100 });
      assert.equal(ctrl.getGridCameraState().lonDeg, afterOrbit.lonDeg);

      ctrl.resetGridCamera();
      assert.equal(ctrl.getGridCameraState().lonDeg, before.lonDeg);
    } finally {
      ctrl.destroy();
    }

    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);
    const view = mountCosmosView(panel, { engine, inspector, toast, exportDialog: null });
    try {
      const resetBtn = panel.querySelector('#cos-grid-reset');
      assert.ok(resetBtn);
      resetBtn.click();
    } finally {
      view.destroy();
    }
  });
});

test('Stage 4 Transit 3.0: 3D Flight Corridor decoupled camera + direct canvas scrub on Dual-Frame Track', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { canvas, ops } = makeSizedCanvas(document);
    const proxM = engine.cosmicBodies.destinations.find((d) => d.id === 'proxima-centauri').distance_m;
    const traj = engine.journeys.sampleJourneyTrajectory({
      mode: 'brach',
      distance_m: proxM,
      accel_ms2: engine.constants.g0.value,
      steps: 32,
      axis: 'coord',
    }).value;

    const scrubbed = [];
    const ctrl = createVoyageRenderer(canvas, {
      formatDuration: (s) => engine.units.formatDuration(s),
      formatDistance: (m) => engine.units.formatDistance(m, { auM: engine.constants.AU.value, lyM: engine.constants.ly.value }),
      onScrub: (f) => scrubbed.push(f),
    });

    try {
      ctrl.resize();
      ctrl.setState({ viewMode: 'track', trajectory: traj, progress: 0.25 });
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 200, clientY: 100 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 200, clientY: 100 });
      assert.equal(scrubbed.length, 1);
      assert.ok(scrubbed[0] > 0.35 && scrubbed[0] < 0.7);

      // 3D Flight Corridor mode
      ops.length = 0;
      ctrl.setState({ viewMode: 'corridor', progress: 0.5 });
      assert.ok(ops.some((t) => t.includes('3D FLIGHT CORRIDOR')));
      assert.ok(ops.some((t) => t.includes('VISUAL CAMERA ≠ SPACECRAFT PROPULSION')));

      const before = ctrl.getCorridorCameraState();
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 150, clientY: 120 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 210, clientY: 95 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 210, clientY: 95 });
      assert.notEqual(ctrl.getCorridorCameraState().lonDeg, before.lonDeg);

      ctrl.resetCorridorCamera();
      assert.equal(ctrl.getCorridorCameraState().lonDeg, before.lonDeg);
    } finally {
      ctrl.destroy();
    }

    // Transit UI bidirectional corridor layer & pill check
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);
    const view = mountTransitView(panel, { engine, inspector, toast, exportDialog: null });
    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      const corrBtn = panel.querySelector('[data-tviz="corridor"]');
      const resetBtn = panel.querySelector('#tv-corridor-reset');
      assert.ok(corrBtn && resetBtn);
      assert.equal(resetBtn.style.display, 'none');

      corrBtn.click();
      assert.equal(resetBtn.style.display, 'inline-flex');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="voyage-corridor"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="voyage-track"]').classList.contains('active'), false);
    } finally {
      view.destroy();
    }
  });
});
