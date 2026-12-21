import test from 'node:test';
import assert from 'node:assert/strict';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCamera3D } from '../render/camera3d.js';
import {
  createExplorationCamera,
  classifyNavLevel,
  formatVisualCameraSpeed,
  MIN_FREE_SPEED_AU_S,
  MAX_FREE_SPEED_AU_S,
} from '../render/exploration-camera.js';
import { createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

function makeSnapshot(auM, overrides = {}) {
  return {
    bodies: {
      sun: { rVec: [0, 0, 0], vVec: [0, 0, 0] },
      earth: { rVec: [1 * auM, 0, 0], vVec: [0, 29780, 0] },
      mars: { rVec: [1.524 * auM, 0.2 * auM, 0], vVec: [-3000, 24000, 0] },
      jupiter: { rVec: [0, 5.2 * auM, 0], vVec: [-13070, 0, 0] },
      ...overrides,
    },
  };
}

function makeFixedMemStorage() {
  const m = new Map();
  return {
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => m.set(k, String(v)),
  };
}

test('Stage 5.3-1: Free-Flight 6-DOF movement, pitch clamping, speed scaling & stop behavior', () => {
  const auM = 1.495978707e11;
  const cam = createCamera3D({ yaw_rad: 0, pitch_rad: 0, distance: 4.0, focusId: 'sun', scaleMode: 'enhanced' });
  const exp = createExplorationCamera({ camera: cam, auM });
  const snap = makeSnapshot(auM);

  exp.setMode('free-flight', { snapshot: snap });
  assert.equal(exp.getMode(), 'free-flight');
  assert.equal(cam.state.freeFlight, true);

  // At yaw=0, pitch=0: eye was (+4,0,0), forward is (-1,0,0), right is (0,+1,0), up is (0,0,+1)
  const start = exp.getWorldPositionAU(snap);
  assert.ok(Math.abs(start[0] - 4.0) < 1e-10);
  assert.ok(Math.abs(start[1]) < 1e-10);
  assert.ok(Math.abs(start[2]) < 1e-10);

  exp.setAutoScaleSpeed(false);
  exp.setManualSpeedAU_s(1.0);
  exp.setSpeedMultiplier(1.0);

  // Forward (-X)
  exp.setKeyInput('forward', true);
  for (let i = 0; i < 40; i += 1) exp.stepMove(0.05, { snapshot: snap });
  const afterFwd = exp.getWorldPositionAU(snap);
  assert.ok(afterFwd[0] < start[0] - 1.5, `Expected forward along -X, got ${afterFwd[0]}`);
  exp.stopMovement();
  const afterStop = exp.getWorldPositionAU(snap);
  exp.stepMove(0.05, { snapshot: snap });
  assert.deepEqual(exp.getWorldPositionAU(snap), afterStop, 'Stop must halt camera with zero drift');

  // Backward (+X)
  exp.setKeyInput('back', true);
  for (let i = 0; i < 20; i += 1) exp.stepMove(0.05, { snapshot: snap });
  assert.ok(exp.getWorldPositionAU(snap)[0] > afterStop[0] + 0.5, 'Expected backward along +X');
  exp.stopMovement();

  // Right (+Y) & Left (-Y)
  const pLat0 = exp.getWorldPositionAU(snap);
  exp.setKeyInput('right', true);
  for (let i = 0; i < 20; i += 1) exp.stepMove(0.05, { snapshot: snap });
  const pRight = exp.getWorldPositionAU(snap);
  assert.ok(pRight[1] > pLat0[1] + 0.5, 'Expected strafe right along +Y');
  exp.stopMovement();
  exp.setKeyInput('left', true);
  for (let i = 0; i < 20; i += 1) exp.stepMove(0.05, { snapshot: snap });
  assert.ok(exp.getWorldPositionAU(snap)[1] < pRight[1] - 0.5, 'Expected strafe left along -Y');
  exp.stopMovement();

  // Up (+Z) & Down (-Z)
  const pVert0 = exp.getWorldPositionAU(snap);
  exp.setKeyInput('up', true);
  for (let i = 0; i < 20; i += 1) exp.stepMove(0.05, { snapshot: snap });
  const pUp = exp.getWorldPositionAU(snap);
  assert.ok(pUp[2] > pVert0[2] + 0.5, 'Expected vertical up along +Z');
  exp.stopMovement();
  exp.setKeyInput('down', true);
  for (let i = 0; i < 20; i += 1) exp.stepMove(0.05, { snapshot: snap });
  assert.ok(exp.getWorldPositionAU(snap)[2] < pUp[2] - 0.5, 'Expected vertical down along -Z');
  exp.stopMovement();

  // Pitch clamping prevents camera flipping
  cam.look(0, 10.0);
  assert.ok(cam.state.pitch_rad <= 1.55 + 1e-12 && cam.state.pitch_rad >= -1.55 - 1e-12);
  cam.look(0, -25.0);
  assert.ok(cam.state.pitch_rad >= -1.55 - 1e-12);

  // Extreme speed clamps safely
  exp.setManualSpeedAU_s(1e9);
  assert.equal(exp.getConfiguredSpeedAU_s(), MAX_FREE_SPEED_AU_S);
  exp.setManualSpeedAU_s(1e-15);
  exp.setSpeedMultiplier(0.05);
  assert.ok(exp.getConfiguredSpeedAU_s() >= MIN_FREE_SPEED_AU_S);

  // Hierarchical level classification & honest speed formatting
  assert.equal(classifyNavLevel(1.5).id, 'solar-system');
  assert.equal(classifyNavLevel(0.02).id, 'planetary-system');
  assert.equal(classifyNavLevel(0.0005).id, 'local-object');
  assert.match(formatVisualCameraSpeed(0.5), /AU\/s/);
  assert.match(formatVisualCameraSpeed(1e-4), /km\/s/);
});

test('Stage 5.3-1: Frame-rate independence & jump-free camera mode switching', () => {
  const auM = 1.495978707e11;
  const snap = makeSnapshot(auM);

  const runSim = (fps, totalSec) => {
    const cam = createCamera3D({ yaw_rad: 0, pitch_rad: 0, distance: 10.0, focusId: 'sun', scaleMode: 'enhanced' });
    const exp = createExplorationCamera({ camera: cam, auM, damping: 10.0 });
    exp.setMode('free-flight', { snapshot: snap });
    exp.setAutoScaleSpeed(false);
    exp.setManualSpeedAU_s(1.0);
    exp.setJoystickInput(0, 1);
    const steps = Math.round(totalSec * fps);
    const dt = 1 / fps;
    for (let i = 0; i < steps; i += 1) exp.stepMove(dt, { snapshot: snap });
    return exp.getWorldPositionAU(snap);
  };

  const p30 = runSim(30, 1.5);
  const p60 = runSim(60, 1.5);
  const p120 = runSim(120, 1.5);
  assert.ok(Math.abs(p30[0] - p60[0]) < 0.04, `30fps (${p30[0]}) vs 60fps (${p60[0]}) must stay closely matched`);
  assert.ok(Math.abs(p60[0] - p120[0]) < 0.02, `60fps (${p60[0]}) vs 120fps (${p120[0]}) must stay closely matched`);

  // Jump-free mode switching: orbit -> free-flight -> orbit -> follow
  const cam = createCamera3D({ yaw_rad: -0.62, pitch_rad: 0.41, distance: 0.05, panRight: 0.004, panUp: -0.002, focusId: 'earth', scaleMode: 'enhanced' });
  const exp = createExplorationCamera({ camera: cam, auM });
  const beforeWorld = exp.getWorldPositionAU(snap);
  const beforeFwd = cam.getBasis().forward;

  exp.setMode('free-flight', { snapshot: snap, targetId: 'earth' });
  const freeWorld = exp.getWorldPositionAU(snap);
  const freeFwd = cam.getBasis().forward;
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(freeWorld[i] - beforeWorld[i]) < 1e-12, 'No position jump entering free-flight');
    assert.ok(Math.abs(freeFwd[i] - beforeFwd[i]) < 1e-12, 'No orientation jump entering free-flight');
  }

  // Stationary free-flight camera stays put while Earth moves along orbit
  const movedSnap = makeSnapshot(auM, {
    earth: { rVec: [0.8 * auM, 0.6 * auM, 0], vVec: [-18000, 24000, 0] },
  });
  const stillFree = exp.getWorldPositionAU(movedSnap);
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(stillFree[i] - freeWorld[i]) < 1e-12, 'Free camera must not drift with moving planet');
  }

  // Switch back to follow with Mars ahead of camera — pose stays continuous
  exp.setMode('follow', { snapshot: movedSnap, targetId: 'earth' });
  assert.equal(exp.getMode(), 'follow');
  const afterReturn = exp.getWorldPositionAU(movedSnap);
  const afterReturnFwd = cam.getBasis().forward;
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(afterReturn[i] - freeWorld[i]) < 1e-10, 'No position jump returning from free-flight');
    assert.ok(Math.abs(afterReturnFwd[i] - freeFwd[i]) < 1e-10, 'No orientation jump returning from free-flight');
  }
});

test('Stage 5.3-1: Scale-mode preservation & high-precision Float64 camera subtraction near Earth', () => {
  const auM = 1.495978707e11;
  const earthPos = [1.0, 0.0, 0.0];
  const camPos = [1.0 + 1000000 / auM, 0, 0]; // 1,000 km from Earth center at 1 AU
  const cam = createCamera3D({ scaleMode: 'local' });
  const exp = createExplorationCamera({ camera: cam, auM });
  const snap = makeSnapshot(auM);

  exp.setFreeWorldPosition(camPos, { yaw_rad: 0, pitch_rad: 0, scaleMode: 'local' });
  const relScene = cam.mapBodyScenePos(earthPos, [0, 0, 0]);
  assert.ok(Math.abs(relScene[0] - (-1000000 / auM)) < 1e-15, 'Float64 subtraction preserves sub-meter precision at 1 AU');

  // Switching enhanced -> log -> enhanced preserves world AU position
  exp.setFreeWorldPosition([2.5, -1.2, 0.3], { yaw_rad: 0.4, pitch_rad: 0.2, scaleMode: 'enhanced' });
  cam.setState({ scaleMode: 'log' }, { preserveTransition: true });
  exp.handleScaleModeChange('enhanced', 'log', { snapshot: snap });
  const logAU = exp.getWorldPositionAU(snap);
  assert.ok(Math.hypot(logAU[0] - 2.5, logAU[1] + 1.2, logAU[2] - 0.3) < 1e-9, 'World AU preserved across Enhanced -> Log');

  cam.setState({ scaleMode: 'enhanced' }, { preserveTransition: true });
  exp.handleScaleModeChange('log', 'enhanced', { snapshot: snap });
  const backAU = exp.getWorldPositionAU(snap);
  assert.ok(Math.hypot(backAU[0] - 2.5, backAU[1] + 1.2, backAU[2] - 0.3) < 1e-9, 'World AU preserved across Log -> Enhanced');
});

test('Stage 5.3-1: Mounted TIMEFLOW UI integrates Free Flight while simulation is paused & guards keyboard', async () => {
  await withMockDom({}, async ({ document: doc }) => {
    const winListeners = new Map();
    const fakeWin = {
      addEventListener(type, fn) {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = winListeners.get(type);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatch(type, evt) {
        for (const fn of winListeners.get(type) ?? []) fn(evt);
      },
    };
    doc.defaultView = fakeWin;

    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);
    const root = new MockElement('div');
    doc.body.appendChild(root);

    const toast = createToastController(new MockElement('div'));
    const view = mountTimeflowView(root, { engine, inspector: { makeBadgeButton: () => new MockElement('button'), openScienceResult() {} }, toast, storageAdapter: makeFixedMemStorage() });
    view.onShow();

    // Pause simulation clock first
    const playBtn = root.querySelector('#tf-play-btn');
    playBtn.click();
    assert.equal(view.getClockSnapshot().paused, true);
    const pausedJD = view.getClockSnapshot().jdTdb;

    // Enter Free Flight via quickbar pill
    const ffBtn = root.querySelector('#tf-freeflight-btn');
    assert.ok(ffBtn, 'Free Flight quickbar button must exist');
    ffBtn.click();
    assert.equal(view.getCameraMode(), 'free-flight');
    const overlay = root.querySelector('#tf-ff-overlay');
    assert.equal(overlay.style.display, 'flex', 'Mobile joystick overlay should appear in Free Flight');

    // Move while simulation clock is paused
    const startWorld = view.getExplorationState().freePosAU;
    view.getExplorationCamera().setJoystickInput(0.3, 0.9);
    for (let i = 0; i < 10; i += 1) view.stepExploration(0.05);
    const endWorld = view.getExplorationState().freePosAU;
    assert.ok(Math.hypot(endWorld[0] - startWorld[0], endWorld[1] - startWorld[1], endWorld[2] - startWorld[2]) > 0.01, 'Camera moves while simulation is paused');
    assert.equal(view.getClockSnapshot().jdTdb, pausedJD, 'Camera movement must not change simulation clock');

    // Joystick pointerdown stops propagation / keeps selection intact
    const joyZone = root.querySelector('#tf-joy-zone');
    let leakedToStage = false;
    root.querySelector('#tf-canvas-stage').addEventListener('pointerdown', () => { leakedToStage = true; });
    joyZone.dispatchEvent({ type: 'pointerdown', pointerId: 9, clientX: 44, clientY: 44, stopPropagation() {}, preventDefault() {} });
    assert.equal(leakedToStage, false, 'Joystick must isolate pointer events from canvas tap picking');
    joyZone.dispatchEvent({ type: 'pointerup', pointerId: 9, clientX: 44, clientY: 44, stopPropagation() {} });

    // Typing inside search input must NOT trigger Free Flight toggle ('KeyX')
    const searchInput = root.querySelector('#tf-search-input');
    fakeWin.dispatch('keydown', { code: 'KeyX', target: searchInput });
    assert.equal(view.getCameraMode(), 'free-flight', 'KeyX inside input must not toggle camera mode');

    // Pressing KeyX outside inputs cleanly toggles Free Flight off and back on
    fakeWin.dispatch('keydown', { code: 'KeyX', target: doc.body });
    assert.equal(view.getCameraMode(), 'follow', 'KeyX outside inputs exits Free Flight cleanly');
    assert.equal(overlay.style.display, 'none', 'Joystick overlay hides when exiting Free Flight');
    fakeWin.dispatch('keydown', { code: 'KeyX', target: doc.body });
    assert.equal(view.getCameraMode(), 'free-flight', 'KeyX outside inputs re-enters Free Flight');

    // Pressing Space stops movement immediately
    view.getExplorationCamera().setKeyInput('forward', true);
    view.stepExploration(0.05);
    assert.ok(view.getExplorationState().effectiveSpeedAU_s > 0);
    fakeWin.dispatch('keydown', { code: 'Space', target: doc.body, preventDefault() {} });
    assert.equal(view.getExplorationState().effectiveSpeedAU_s, 0, 'Space halts free-flight velocity immediately');

    // Clean switch back via mode button
    root.querySelector('[data-tfcammode="follow"]').click();
    assert.equal(view.getCameraMode(), 'follow');
    assert.equal(overlay.style.display, 'none', 'Joystick overlay hides when exiting Free Flight');

    view.destroy();
  });
});
