import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  createCamera3D,
  ZOOM_LEVELS,
  computeDistanceForFill,
  computeObjectFramingInfo,
} from '../render/camera3d.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeSpyCanvas(width = 360, height = 520) {
  const listeners = new Map();
  const gradientStub = () => ({ addColorStop() {} });
  const ctx = {
    canvas: null,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    globalAlpha: 1,
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    setTransform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    clip() {},
    drawImage() {},
    setLineDash() {},
    measureText(s) {
      return { width: String(s).length * 6 };
    },
    fillText() {},
    strokeText() {},
    createRadialGradient: gradientStub,
    createLinearGradient: gradientStub,
  };
  const canvas = {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    style: {},
    parentElement: {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect() {
        return { left: 0, top: 0, width, height };
      },
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width, height };
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    getContext(kind) {
      if (kind !== '2d') return null;
      ctx.canvas = canvas;
      return ctx;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const e = { preventDefault() {}, ...evt };
      for (const fn of listeners.get(e.type) ?? []) fn(e);
    },
  };
  return canvas;
}

test('Stage 5.2-1 camera3d: category framing across Earth, Moon, Saturn rings, Bennu asteroid, Halley comet & ISS', () => {
  assert.equal(ZOOM_LEVELS.length, 5);
  const data = loadDataBundleFromDisk();
  const byId = Object.fromEntries(data.timeflowCatalogData.bodies.map((b) => [b.id, b]));
  const auM = data.constantsData.constants.AU.value;
  const vpW = 360;
  const vpH = 520;
  const minDim = Math.min(vpW, vpH);

  // Check framing projected diameter ratios at Close-Up and Extreme across all object classes
  for (const id of ['earth', 'moon', 'jupiter', 'saturn', 'bennu', 'halley', 'iss']) {
    const meta = byId[id];
    const framing = computeObjectFramingInfo(meta, {
      viewportWidth: vpW,
      viewportHeight: vpH,
      fov_deg: 46,
      scaleMode: 'local',
    });

    assert.ok(
      framing.distances.overview > framing.distances.regional || id === 'jupiter',
      `${id}: expected hierarchical zoom distances`,
    );
    assert.ok(framing.distances.regional > framing.distances.approach, `${id}: regional > approach`);
    assert.ok(framing.distances.approach > framing.distances.closeup, `${id}: approach > closeup`);
    assert.ok(framing.distances.closeup >= framing.distances.extreme, `${id}: closeup >= extreme`);
    assert.ok(framing.distances.extreme >= framing.minDistAU, `${id}: extreme >= minDistAU (${framing.minDistAU})`);

    const cam = createCamera3D();
    cam.applyZoomLevel('closeup', {
      focusId: id,
      bodyMeta: meta,
      viewportWidth: vpW,
      viewportHeight: vpH,
      sunDir: [1, 0.2, 0],
    });
    assert.equal(cam.state.focusId, id, `${id}: Close-Up must center directly on ${id} (never hijack spacecraft to Earth)`);
    assert.equal(cam.state.scaleMode, 'local');
    assert.equal(cam.state.zoomLevel, 'closeup');

    const proj = cam.projectPoint([0, 0, 0], vpW, vpH);
    assert.equal(proj.visible, true, `${id}: focused object must remain strictly visible ahead of near plane`);

    // Projected visual bound diameter should fill ~45%..72% of minor viewport cleanly without cropping
    const boundDiaPx = framing.boundRadiusAU * 2 * proj.scale;
    const fillRatio = boundDiaPx / minDim;
    assert.ok(
      fillRatio >= 0.45 && fillRatio <= 0.72,
      `${id}: expected uncropped Close-Up bounding fill ratio 0.45..0.72, got ${fillRatio.toFixed(3)}`,
    );

    // Safe surface minimum limit blocks zooming inside planet / surface
    cam.zoomByFactor(1e-8);
    assert.ok(
      cam.state.distance >= framing.minDistAU - 1e-13,
      `${id}: max manual zoom must stop safely exterior to body at minDistAU=${framing.minDistAU}`,
    );
  }

  // Sunlit 3/4 phase check: camera sits ~0.56 rad off sunward vector so target shows illuminated crescent/gibbous face
  const camEarth = createCamera3D();
  camEarth.applyZoomLevel('closeup', { focusId: 'earth', bodyMeta: byId.earth, sunDir: [0, 1, 0] });
  const basis = camEarth.getBasis();
  const eyeUnit = [
    basis.eye[0] / camEarth.state.distance,
    basis.eye[1] / camEarth.state.distance,
    basis.eye[2] / camEarth.state.distance,
  ];
  const sunDot = eyeUnit[0] * 0 + eyeUnit[1] * 1 + eyeUnit[2] * 0;
  assert.ok(sunDot > 0.65, `Expected sunlit 3/4 camera hemisphere (dot with Sun > 0.65), got ${sunDot.toFixed(3)}`);
});

test('Stage 5.2-1 camera3d & renderer: non-destructive preserveTransition, uncapped zoom growth & sensitivity scaling', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const tdbSplit = engine.time.createSplitEpoch(2460676.5);
    const snapshot = engine.ephemeris.getAllStatesAtEpoch(tdbSplit, { frameOrigin: 'helio' }).value;

    // 1. Metadata setState with preserveTransition: true never kills an active glide
    const cam = createCamera3D();
    const started = cam.flyToPreset('closeup-selected', {
      focusId: 'earth',
      bodyMeta: engine.ephemeris.getBody('earth'),
      durationMs: 400,
      nowMs: 1000,
    });
    assert.equal(started, true);
    cam.setState({ scaleMode: 'local' }, { preserveTransition: true });
    assert.equal(cam.isAnimating(), true, 'Updating scaleMode metadata must not cancel active fly-to glide');
    cam.stepTransition(1200);
    assert.equal(cam.isAnimating(), true);
    cam.stepTransition(1450);
    assert.equal(cam.isAnimating(), false);

    // 2. Renderer lets Earth grow well beyond old 11.5 px cap in Enhanced AND Bennu/ISS grow beyond 3.2 px in Close-Up
    const canvas = makeSpyCanvas(360, 520);
    const renderer = createTimeflowRenderer(canvas, engine);
    try {
      renderer.resize();
      // Zoom camera near Earth while keeping scaleMode='enhanced'
      renderer.camera.setState({ focusId: 'earth', scaleMode: 'enhanced', distance: 0.00025 });
      renderer.setOptions({ select: 'earth', ref: 'sun' });
      renderer.setSnapshot(snapshot);
      const earthClose = renderer.getProjectedBodies().find((b) => b.body.id === 'earth');
      assert.ok(earthClose && earthClose.drawR > 25, `Earth in zoomed Enhanced view must grow past 25 px radius (got ${earthClose?.drawR})`);

      // Bennu Close-Up grows prominently instead of staying stuck at 3.2 px
      const bennuMeta = engine.ephemeris.getBody('bennu');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'bennu', bodyMeta: bennuMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'bennu', ref: 'earth' });
      renderer.setSnapshot(snapshot);
      const bennuClose = renderer.getProjectedBodies().find((b) => b.body.id === 'bennu');
      assert.ok(bennuClose && bennuClose.drawR > 40, `Bennu Close-Up must scale past 40 px radius (got ${bennuClose?.drawR})`);

      // ISS Close-Up frames ISS spacecraft span cleanly > 35 px without Earth hijack
      const issMeta = engine.ephemeris.getBody('iss');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'iss', bodyMeta: issMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'iss', ref: 'earth' });
      renderer.setSnapshot(snapshot);
      const issClose = renderer.getProjectedBodies().find((b) => b.body.id === 'iss');
      assert.ok(issClose && issClose.drawR > 35, `ISS Close-Up must frame visibly > 35 px radius (got ${issClose?.drawR})`);

      // 3. Sensitivity multiplier scales pointer orbit deltas proportionally
      renderer.camera.setState({ yaw_rad: 0, pitch_rad: 0.3, distance: 6.8 });
      renderer.camera.setSensitivity(0.5);
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 100, clientY: 200 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 150, clientY: 200 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 150, clientY: 200 });
      const deltaLow = Math.abs(renderer.camera.state.yaw_rad);

      renderer.camera.setState({ yaw_rad: 0, pitch_rad: 0.3, distance: 6.8 });
      renderer.camera.setSensitivity(2.0);
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: 100, clientY: 200 });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: 150, clientY: 200 });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 2, clientX: 150, clientY: 200 });
      const deltaHigh = Math.abs(renderer.camera.state.yaw_rad);
      assert.ok(Math.abs(deltaHigh / deltaLow - 4.0) < 0.05, `2.0x vs 0.5x sensitivity must scale orbit 4:1 (ratio=${(deltaHigh / deltaLow).toFixed(2)})`);
    } finally {
      renderer.destroy();
    }
  });
});

test('Stage 5.2-1 UI integration: smart Zoom In, 5 Zoom Tiers, Track Object across reverse/speedup/mode switches, sensitivity & v5.1.1 parity', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);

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
        exportDialog: { open() {} },
      });

      // Inline guide-points exist above Zoom Tiers card section (global/inline-ui-help-points.md)
      const zoomStrip = tfEl.querySelector('#tf-zoom-levels');
      assert.ok(zoomStrip, '#tf-zoom-levels pill row must exist');
      assert.equal(zoomStrip.querySelectorAll('[data-tfzoom]').length, 5, 'All 5 zoom tiers rendered');
      const siblings = zoomStrip.parentElement.children;
      const zIdx = siblings.indexOf(zoomStrip);
      assert.ok(zIdx > 0 && siblings[zIdx - 1].classList.contains('guide-points'), 'Guide points must directly precede #tf-zoom-levels');

      // Select Mars and click header + Zoom In -> should automatically engage Track Object & zoom straight to Mars Close-Up
      const bodySel = tfEl.querySelector('#tf-body-select');
      bodySel.value = 'mars';
      bodySel.dispatchEvent({ type: 'change' });
      tfEl.querySelector('#tf-zoom-in').click();

      let cam = view.getCameraState();
      assert.equal(cam.focusId, 'mars', 'Zoom In from overview auto-targets selected body Mars');
      assert.equal(view.isTrackingObject(), true, 'Zoom In engages active Track Object state');
      const trackBadge = tfEl.querySelector('#tf-overlay-track');
      assert.equal(trackBadge.style.display, '', 'Tracking overlay badge visible');
      assert.ok(trackBadge.textContent.includes('MARS'), 'Tracking badge names active tracked body');

      // Switching between all 5 Zoom Tiers adapts camera cleanly
      tfEl.querySelector('[data-tfzoom="extreme"]').click();
      const extremeDist = view.getCameraState().distance;
      tfEl.querySelector('[data-tfzoom="regional"]').click();
      const regionalDist = view.getCameraState().distance;
      assert.ok(regionalDist > extremeDist * 5, `Regional (${regionalDist}) must be much wider than Extreme (${extremeDist})`);

      // Reverse playback, fast multiplier, date jump, and N-Body switch preserve Track Object on ISS directly!
      tfEl.querySelector('[data-tffocusbar="iss"]').click();
      assert.equal(view.getCameraState().focusId, 'iss', 'Quick Focus ISS tracks ISS directly without Earth redirect');
      const distLocked = view.getCameraState().distance;

      tfEl.querySelector('#tf-rev-btn').click();
      tfEl.querySelector('[data-tfspeed="86400"]').click();
      tfEl.querySelector('#tf-date-jump').value = '2026-06-15 00:00';
      tfEl.querySelector('#tf-apply-date').click();
      assert.equal(view.getCameraState().focusId, 'iss', 'Reverse & date jump preserve Track Object focusId=iss');
      assert.ok(Math.abs(view.getCameraState().distance - distLocked) < 1e-12, 'Tracking preserves chosen camera distance');

      // Switching to Symplectic N-Body selects valid N-Body body and maintains Track Object cleanly
      tfEl.querySelector('[data-tfmode="nbody"]').click();
      assert.equal(view.isTrackingObject(), true, 'N-Body mode switch preserves Track Object');

      // Reset Cam clears Tracking back to Overview
      tfEl.querySelector('#tf-reset-cam-btn').click();
      assert.equal(view.isTrackingObject(), false, 'Reset Cam releases Track Object cleanly');
      assert.equal(view.getCameraState().focusId, 'sun');

      // Camera sensitivity slider updates camera state immediately
      const sensEl = tfEl.querySelector('#tf-cam-sens');
      sensEl.value = '1.8';
      sensEl.dispatchEvent({ type: 'input' });
      assert.equal(view.getCameraState().sensitivity, 1.8);

      // Cross-file v5.1.1+ parity
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      assert.ok(maj * 10000 + min * 100 + pat >= 50101, `Expected >= 5.1.1, got ${pkg.version}`);
      assert.ok(readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8').includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
