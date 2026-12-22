import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCamera3D, CAMERA_PRESETS } from '../render/camera3d.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeSpyCanvas(width = 360, height = 560) {
  const listeners = new Map();
  const strokes = [];
  const lineDashes = [];
  const texts = [];
  let currentDash = [];
  let currentStrokeStyle = '';

  const gradientStub = () => ({ addColorStop() {} });
  const ctx = {
    canvas: null,
    fillStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    globalAlpha: 1,
    get strokeStyle() {
      return currentStrokeStyle;
    },
    set strokeStyle(v) {
      currentStrokeStyle = String(v);
    },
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
    clip() {},
    drawImage() {},
    setLineDash(arr) {
      currentDash = Array.isArray(arr) ? [...arr] : [];
      if (currentDash.length) lineDashes.push([...currentDash]);
    },
    stroke() {
      strokes.push({ strokeStyle: currentStrokeStyle, dash: [...currentDash] });
    },
    measureText(str) {
      return { width: String(str).length * 6.5 };
    },
    fillText(text, x, y) {
      texts.push({ text: String(text), x, y });
    },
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
      return { left: 0, top: 0, width: canvas.clientWidth, height: canvas.clientHeight };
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
      const e = {
        preventDefault() {},
        ...evt,
      };
      for (const fn of listeners.get(e.type) ?? []) {
        fn(e);
      }
    },
    _resetSpy() {
      strokes.length = 0;
      lineDashes.length = 0;
      texts.length = 0;
    },
    _spy: { strokes, lineDashes, texts },
  };
  return canvas;
}

test('Stage 5.1-5 nbody.predictTrajectories: zero side-effects, signed forward/reverse, & Sandbox reaction', () => {
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const sim = engine.nbody.createSimulationFromPreset('solar-8', 0);

  // Snapshot before prediction to verify zero side effects
  const posBefore = Array.from(sim.pos);
  const velBefore = Array.from(sim.vel);
  const tdbBefore = sim.tdbOffset_s;

  const fwd = engine.nbody.predictTrajectories(sim, {
    horizon_s: 90 * 86400,
    samples: 18,
    frameOrigin: 'helio',
    maxTotalSubsteps: 180,
  });

  assert.deepEqual(Array.from(sim.pos), posBefore, 'predictTrajectories must not mutate source positions');
  assert.deepEqual(Array.from(sim.vel), velBefore, 'predictTrajectories must not mutate source velocities');
  assert.equal(sim.tdbOffset_s, tdbBefore, 'predictTrajectories must not advance source sim clock');

  assert.equal(fwd.samples, 18);
  assert.equal(fwd.horizon_s, 90 * 86400);
  assert.equal(fwd.paths.earth.length, 19);
  assert.deepEqual(fwd.paths.sun[0], [0, 0, 0], 'Heliocentric origin centers Sun at [0,0,0]');

  // Earth advances forward (~90 deg over ~90 days)
  const e0 = fwd.paths.earth[0];
  const e1 = fwd.paths.earth[18];
  const crossFwd = e0[0] * e1[1] - e0[1] * e1[0];
  assert.ok(crossFwd > 0, `Expected prograde forward angular displacement (cross=${crossFwd})`);

  // Reverse horizon moves backward around Sun
  const rev = engine.nbody.predictTrajectories(sim, {
    horizon_s: -90 * 86400,
    samples: 18,
    frameOrigin: 'helio',
    maxTotalSubsteps: 180,
  });
  const r0 = rev.paths.earth[0];
  const r1 = rev.paths.earth[18];
  const crossRev = r0[0] * r1[1] - r0[1] * r1[0];
  assert.ok(crossRev < 0, `Expected retrograde reverse displacement (cross=${crossRev})`);

  // Sandbox speed kick alters predicted endpoint immediately
  engine.nbody.mutateBodyState(sim, 'earth', { speedMult: 1.25 });
  const kicked = engine.nbody.predictTrajectories(sim, {
    horizon_s: 90 * 86400,
    samples: 18,
    frameOrigin: 'helio',
    maxTotalSubsteps: 180,
  });
  const kEnd = kicked.paths.earth[18];
  const dispM = Math.hypot(kEnd[0] - e1[0], kEnd[1] - e1[1], kEnd[2] - e1[2]);
  assert.ok(dispM > 1e9, `Expected >1e6 km trajectory divergence after 25% kick, got ${dispM}`);
});

test('Stage 5.1-5 camera3d: proportional closeup-selected framing, log-distance glides, shortest yaw & cancel', () => {
  assert.ok(Array.isArray(CAMERA_PRESETS) && CAMERA_PRESETS.length >= 6);
  const cam = createCamera3D({ distance: 40, yaw_rad: 3.0, pitch_rad: 0.4, scaleMode: 'enhanced' });

  // Proportional close-up distance scales monotonically with body radius
  cam.applyPreset('closeup-selected', { focusId: 'moon', radius_m: 1737400 });
  const dMoon = cam.state.distance;
  cam.applyPreset('closeup-selected', { focusId: 'earth', radius_m: 6371000 });
  const dEarth = cam.state.distance;
  cam.applyPreset('closeup-selected', { focusId: 'saturn', radius_m: 58232000 });
  const dSaturn = cam.state.distance;
  assert.ok(dEarth > dMoon && dSaturn > dEarth, `Expected proportional close-up distances Moon(${dMoon}) < Earth(${dEarth}) < Saturn(${dSaturn})`);
  assert.equal(cam.state.focusId, 'saturn');

  // Shortest circular yaw wrapping across +/-pi boundary during flyToPreset
  cam.applyPreset('edge-on');
  const edgeYaw = cam.state.yaw_rad;
  const edgeDist = cam.state.distance;
  const startYaw = edgeYaw + Math.PI + 0.35; // Naive subtraction goes DOWN (-3.49 rad); shortest arc goes UP (+2.79 rad)
  cam.setState({ distance: 100, yaw_rad: startYaw, pitch_rad: 0.35 });
  cam.flyToPreset('edge-on', { durationMs: 400, nowMs: 1000 });
  assert.equal(cam.isAnimating(), true);
  cam.stepTransition(1200);
  const mid = { ...cam.state };
  // Mid log-distance must stay well below arithmetic midpoint 0.5*(100 + edgeDist)
  const arithMid = 0.5 * (100 + edgeDist);
  assert.ok(mid.distance > edgeDist && mid.distance < arithMid * 0.75, `Expected exponential log-distance midpoint <${arithMid * 0.75}, got ${mid.distance}`);
  assert.ok(mid.yaw_rad > startYaw, `Expected shortest arc increasing past startYaw=${startYaw}, got yaw=${mid.yaw_rad}`);

  // Manual gesture cancels transition immediately
  cam.orbit(0.12, 0.04);
  assert.equal(cam.isAnimating(), false, 'Manual orbit drag must cancel camera transition');

  // Completing uninterrupted glide reaches exact target & clears animating flag
  cam.flyToPreset('top-down', { durationMs: 300, nowMs: 2000 });
  cam.stepTransition(2350);
  assert.equal(cam.isAnimating(), false);
  assert.ok(cam.state.pitch_rad > 1.4, `Expected top-down pitch near pi/2, got ${cam.state.pitch_rad}`);
});

test('Stage 5.1-5 renderer: label collision culling, Isolate Orbit pruning, predicted arcs & double-tap/pinch safety', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const tdbSplit = engine.time.createSplitEpoch(2460676.5);
    const snapshot = engine.ephemeris.getAllStatesAtEpoch(tdbSplit, { frameOrigin: 'helio' }).value;

    const canvas = makeSpyCanvas(340, 520);
    const taps = [];
    const doubleTaps = [];
    const renderer = createTimeflowRenderer(canvas, engine, {
      onSelectBody: (id) => taps.push(id),
      onDoubleTapBody: (id) => doubleTaps.push(id),
    });

    try {
      renderer.resize();
      // Cluster scene tightly in zoomed-out overview on small portrait phone width (340x520)
      renderer.camera.applyPreset('solar-overview');
      renderer.setOptions({
        select: 'earth',
        ref: 'sun',
        labels: true,
        orbits: true,
        trails: false,
      });
      renderer.setSnapshot(snapshot);

      const placed = renderer.getPlacedLabels();
      assert.ok(placed.length >= 2, 'Expected at least 2 priority labels placed');
      for (let i = 0; i < placed.length; i += 1) {
        const a = placed[i];
        // Assert no HUD top-left overlap: badge strip occupies [0..230, 0..56]
        const hitsHud = a.x0 < 230 && a.x1 > 0 && a.y0 < 56 && a.y1 > 0;
        assert.equal(hitsHud, false, `Label ${a.id} overlaps top-left HUD strip: ${JSON.stringify(a)}`);
        for (let j = i + 1; j < placed.length; j += 1) {
          const b = placed[j];
          const overlap = a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
          assert.equal(overlap, false, `Labels ${a.id} and ${b.id} overlap: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
        }
      }

      // Isolate Orbit trims orbit strokes significantly compared to full catalog
      canvas._resetSpy();
      renderer.setOptions({ isolateOrbit: false });
      const allOrbitStrokes = canvas._spy.strokes.length;

      canvas._resetSpy();
      renderer.setOptions({ isolateOrbit: true, select: 'earth' });
      const isolatedStrokes = canvas._spy.strokes.length;
      assert.ok(
        isolatedStrokes < allOrbitStrokes * 0.5,
        `Expected isolated orbit strokes (${isolatedStrokes}) to be <50% of full strokes (${allOrbitStrokes})`,
      );

      // Forward predicted N-body path renders dashed amber arcs
      const sim = engine.nbody.createSimulationFromPreset('solar-8', 0);
      const pred = engine.nbody.predictTrajectories(sim, { horizon_s: 120 * 86400, samples: 16 });
      canvas._resetSpy();
      renderer.setOptions({
        simMode: 'nbody',
        predicted: true,
        predictedPaths: pred.paths,
      });
      const amberDashed = canvas._spy.strokes.filter(
        (s) => s.strokeStyle.includes('251, 191, 36') && s.dash.length >= 2,
      );
      assert.ok(amberDashed.length >= 1, 'Expected dashed amber (#f59e0b) stroke for predicted trajectory arcs');

      // Double-tap on a projected body fires onDoubleTapBody; two-finger pinch suppresses tap/double-tap
      const projectedEarth = renderer.getProjectedBodies().find((b) => b.body.id === 'earth');
      assert.ok(projectedEarth && projectedEarth.proj.visible, 'Earth must be projected & clickable');
      const { x, y } = projectedEarth.proj;

      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: x, clientY: y });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: x, clientY: y });
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: x, clientY: y });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: x, clientY: y });
      assert.equal(doubleTaps.length, 1, 'Rapid second tap on same body must trigger onDoubleTapBody');
      assert.equal(doubleTaps[0], 'earth');

      // Two-finger pinch must NOT fire tap or double-tap
      const tapsBeforePinch = taps.length;
      const dblBeforePinch = doubleTaps.length;
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 10, clientX: x, clientY: y });
      canvas.dispatchEvent({ type: 'pointerdown', pointerId: 11, clientX: x + 30, clientY: y });
      canvas.dispatchEvent({ type: 'pointermove', pointerId: 11, clientX: x + 55, clientY: y });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 11, clientX: x + 55, clientY: y });
      canvas.dispatchEvent({ type: 'pointerup', pointerId: 10, clientX: x, clientY: y });
      assert.equal(taps.length, tapsBeforePinch, 'Two-finger pinch lift must not trigger single-tap select');
      assert.equal(doubleTaps.length, dblBeforePinch, 'Two-finger pinch lift must not trigger double-tap');
    } finally {
      renderer.destroy();
    }
  });
});

test('Stage 5.1-5 UI integration: Quick Focus Bar, Scale Honesty Bar, Fold Drawers, Isolate Orbit, Predicted Arc & v5.0.5 parity', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document, window }) => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);

    // Ensure WebGL fallback does not prevent deterministic 2D + overlay inspection, and test real MockDom wiring
    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function getContextPatched(kind, opts) {
      if (kind === '2d') {
        return origGetCtx.call(this, kind, opts);
      }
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

      // 1. Inline guide-points precede Quick Focus Bar (global/inline-ui-help-points.md)
      const quickBar = tfEl.querySelector('#tf-stage-quickbar');
      assert.ok(quickBar, '#tf-stage-quickbar must exist');
      const quickIdx = tfEl.innerHTML ? 0 : 0; // check sibling guide-points above #tf-stage-quickbar in parent
      const quickParentChildren = quickBar.parentElement.children;
      const qbPos = quickParentChildren.indexOf(quickBar);
      assert.ok(qbPos > 0, '#tf-stage-quickbar should have preceding guide points');
      assert.ok(
        quickParentChildren[qbPos - 1].classList.contains('guide-points'),
        'Direct sibling before #tf-stage-quickbar must be .guide-points',
      );

      // 2. Quick Focus Bar focus + Follow Lock + Close-Up
      tfEl.querySelector('[data-tffocusbar="solar-overview"]').click();
      const overviewDist = view.getCameraState().distance;
      assert.ok(overviewDist >= 5, `Expected solar-overview distance >= 5 AU, got ${overviewDist}`);

      const earthBtn = tfEl.querySelector('[data-tffocusbar="earth"]');
      assert.ok(earthBtn, '[data-tffocusbar="earth"] quick focus pill must exist');
      earthBtn.click();
      let cam = view.getCameraState();
      const followBtn = tfEl.querySelector('#tf-tog-follow');
      assert.equal(cam.focusId, 'earth', 'Quick focus Earth must set focusId=earth');
      assert.equal(followBtn.getAttribute('aria-pressed'), 'true', 'Quick focus Earth engages Follow Lock');
      assert.ok(cam.distance > 0 && cam.distance < 0.005 && cam.distance < overviewDist * 0.01, `Quick focus Earth must fly to proportional close-up <0.005 AU (got ${cam.distance})`);

      followBtn.click();
      assert.equal(followBtn.getAttribute('aria-pressed'), 'false', 'Clicking Follow Lock again releases followSelected');

      // Jump back to overview then test dedicated #tf-closeup-btn
      tfEl.querySelector('[data-tffocusbar="solar-overview"]').click();
      assert.equal(view.getCameraState().focusId, 'sun', 'Solar overview shifts camera focus to Sun while selected body remains Earth');
      tfEl.querySelector('#tf-closeup-btn').click();
      cam = view.getCameraState();
      assert.equal(cam.focusId, 'earth');
      assert.ok(cam.distance > 0 && cam.distance < 0.005 && cam.distance < overviewDist * 0.01, `Close-Up button must fly back to selected body close-up (got ${cam.distance})`);
      assert.equal(followBtn.getAttribute('aria-pressed'), 'true');

      // 3. Dynamic Scale Honesty Explainer updates per scale mode & close-up auto-local transition
      const explainerEl = tfEl.querySelector('#tf-scale-explainer');
      assert.ok(explainerEl.textContent.includes('Local Focus'), 'Close-Up automatically engages Local Focus scale explainer');
      tfEl.querySelector('[data-tfscale="enhanced"]').click();
      assert.ok(explainerEl.textContent.includes('Enhanced'), 'Switching to enhanced updates explainer to Enhanced');
      tfEl.querySelector('[data-tfscale="physical"]').click();
      assert.ok(explainerEl.textContent.includes('True 1:1'), 'Switching to physical updates explainer to True 1:1');
      tfEl.querySelector('[data-tfscale="enhanced"]').click();

      // 4. Collapsible phone drawers & compact Fold Panels toggle keep controls mounted in DOM
      const compactBtn = tfEl.querySelector('#tf-compact-ui-btn');
      const controlsBody = tfEl.querySelector('#tf-drawer-controls');
      const telemetryBody = tfEl.querySelector('#tf-drawer-telemetry');
      const analysisBody = tfEl.querySelector('#tf-drawer-analysis');
      assert.deepEqual(view.getDrawerStates(), { controls: true, telemetry: true, analysis: true });
      compactBtn.click();
      assert.deepEqual(view.getDrawerStates(), { controls: false, telemetry: false, analysis: false });
      assert.equal(controlsBody.style.display, 'none');
      assert.equal(telemetryBody.style.display, 'none');
      assert.equal(analysisBody.style.display, 'none');
      assert.equal(compactBtn.getAttribute('aria-pressed'), 'true');
      // Individual drawer expands independently while controls stay intact in DOM
      tfEl.querySelector('[data-tfdrawer="telemetry"]').click();
      assert.equal(telemetryBody.style.display, '');
      assert.equal(view.getDrawerStates().telemetry, true);
      compactBtn.click(); // expand all again or fold cleanly

      // 5. Isolate Orbit + N-Body Predicted Arc + Sandbox mutation updates paths
      const isolateBtn = tfEl.querySelector('#tf-tog-isolate');
      isolateBtn.click();
      assert.ok(isolateBtn.classList.contains('active'));

      const nbodyTab = tfEl.querySelector('[data-tfmode="nbody"]');
      nbodyTab.click();
      const predPathsNbody = view.getPredictedPaths();
      assert.ok(predPathsNbody && Array.isArray(predPathsNbody.earth) && predPathsNbody.earth.length >= 9, 'N-Body computes predicted Earth arc');

      const sandboxTab = tfEl.querySelector('[data-tfmode="sandbox"]');
      sandboxTab.click();
      const endBeforeKick = [...view.getPredictedPaths().earth.at(-1)];
      tfEl.querySelector('#tf-sb-vel-up').click();
      const endAfterKick = view.getPredictedPaths().earth.at(-1);
      const shiftM = Math.hypot(
        endAfterKick[0] - endBeforeKick[0],
        endAfterKick[1] - endBeforeKick[1],
        endAfterKick[2] - endBeforeKick[2],
      );
      assert.ok(shiftM > 1e8, `Sandbox Speed ×1.2 must update predicted trajectory endpoint (shift=${shiftM} m)`);

      const rogueCountBefore = Object.keys(view.getPredictedPaths()).length;
      tfEl.querySelector('#tf-sb-spawn').click();
      const rogueCountAfter = Object.keys(view.getPredictedPaths()).length;
      assert.equal(rogueCountAfter, rogueCountBefore + 1, 'Spawning Rogue Planet adds its predicted trajectory arc');

      // 6. Cross-file v5.0.5+ parity (package.json, sw.js, index.html, README.md, manual-content.js)
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
      const idx = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
      const readme = readFileSync(join(ROOT_DIR, 'README.md'), 'utf8');
      const manual = readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8');

      assert.ok(maj * 10000 + min * 100 + pat >= 50005, `Expected >= 5.0.5, got ${pkg.version}`);
      assert.ok(sw.includes(`relativmap-v${pkg.version.replace(/\./g, '.')}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`), `sw.js CACHE_VERSION synced to v${pkg.version}`);
      assert.ok(idx.includes(`v${pkg.version}`), `index.html manual version badge must show v${pkg.version}`);
      assert.ok(readme.includes(`v${pkg.version}`), `README.md must mention v${pkg.version}`);
      assert.ok(manual.includes(`MANUAL_VERSION = '${pkg.version}'`), `MANUAL_VERSION must equal ${pkg.version}`);
      assert.ok(manual.includes('Quick Focus Bar') && manual.includes('Isolate Orbit') && manual.includes('Predicted Arc'));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
