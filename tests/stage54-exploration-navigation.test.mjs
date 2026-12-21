import test from 'node:test';
import assert from 'node:assert/strict';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCamera3D } from '../render/camera3d.js';
import { createExplorationCamera } from '../render/exploration-camera.js';
import { createExplorationNavigation } from '../render/exploration-navigation.js';
import { createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

function makeFixedMemStorage() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)) };
}

test('Stage 5.3-2: Continuous interplanetary travel Earth -> Mars & Moon-level Jupiter -> Europa (no teleport)', () => {
  const auM = 1.495978707e11;
  const cam = createCamera3D({ yaw_rad: -0.6, pitch_rad: 0.35, distance: 0.002, focusId: 'earth', scaleMode: 'enhanced' });
  const exp = createExplorationCamera({ camera: cam, auM });
  const arrivedEvents = [];
  const nav = createExplorationNavigation({
    camera: cam,
    explorationCamera: exp,
    auM,
    onArrive: (evt) => arrivedEvents.push(evt),
  });

  const snap = {
    bodies: {
      sun: { rVec: [0, 0, 0] },
      earth: { rVec: [1.0 * auM, 0, 0] },
      mars: { rVec: [1.524 * auM, 0.3 * auM, 0.01 * auM] },
      jupiter: { rVec: [5.2 * auM, 0, 0] },
      europa: { rVec: [5.2 * auM + 671034e3, 0, 0] },
      iss: { rVec: [1.0 * auM + 6771e3, 0, 0] },
    },
  };
  const marsMeta = { id: 'mars', name: 'Mars', kind: 'planet', radius_m: 3389500 };
  const europaMeta = { id: 'europa', name: 'Europa', kind: 'moon', radius_m: 1560800 };
  const issMeta = { id: 'iss', name: 'ISS', kind: 'spacecraft', radius_m: 54, isArtificial: true };

  // Start continuous Earth -> Mars journey
  const startPos = exp.getWorldPositionAU(snap);
  assert.equal(nav.startTravel('mars', { snapshot: snap, targetMeta: marsMeta }), true);
  assert.equal(nav.getState().isTraveling, true);
  assert.equal(nav.getState().targetId, 'mars');

  // Verify single step advances continuously without teleporting
  nav.step(0.05, { snapshot: snap, targetMeta: marsMeta });
  const midPos = exp.getWorldPositionAU(snap);
  const firstStepDist = Math.hypot(midPos[0] - startPos[0], midPos[1] - startPos[1], midPos[2] - startPos[2]);
  assert.ok(firstStepDist > 0.001 && firstStepDist < 0.08, `Expected smooth continuous step, got ${firstStepDist} AU`);
  assert.ok(nav.getState().progressPct > 0 && nav.getState().progressPct < 100);

  // Pause & Resume
  nav.pauseTravel();
  assert.equal(nav.getState().status, 'paused');
  const pausedPos = exp.getWorldPositionAU(snap);
  nav.step(0.05, { snapshot: snap, targetMeta: marsMeta });
  assert.deepEqual(exp.getWorldPositionAU(snap), pausedPos, 'Paused journey must not advance');
  nav.resumeTravel();
  assert.equal(nav.getState().status, 'traveling');

  // Drive to arrival
  for (let i = 0; i < 400 && nav.getState().isTraveling; i += 1) {
    nav.step(0.05, { snapshot: snap, targetMeta: marsMeta });
  }
  assert.equal(nav.getState().status, 'arrived');
  assert.equal(arrivedEvents.length, 1);
  assert.equal(arrivedEvents[0].targetId, 'mars');
  assert.ok(nav.getState().progressPct === 100);
  const marsStandOff = nav.getState().arrivalDistAU;

  // Return to previous Earth view works cleanly
  assert.equal(exp.restoreSavedView(), true);
  const backAU = exp.getWorldPositionAU(snap);
  assert.ok(Math.hypot(backAU[0] - startPos[0], backAU[1] - startPos[1], backAU[2] - startPos[2]) < 1e-8);

  // Category-adapted arrival distances: Planet > Moon > Spacecraft
  nav.startTravel('europa', { snapshot: snap, targetMeta: europaMeta });
  const europaStandOff = nav.getState().arrivalDistAU;
  nav.startTravel('iss', { snapshot: snap, targetMeta: issMeta });
  const issStandOff = nav.getState().arrivalDistAU;
  assert.ok(marsStandOff > europaStandOff, 'Mars arrival stand-off must exceed Europa moon stand-off');
  assert.ok(europaStandOff > issStandOff, 'Europa arrival stand-off must exceed ISS spacecraft stand-off');

  // Cancel preserves current position
  nav.step(0.05, { snapshot: snap, targetMeta: issMeta });
  const cancelPos = exp.getWorldPositionAU(snap);
  nav.cancelTravel();
  assert.equal(nav.getState().status, 'cancelled');
  nav.step(0.05, { snapshot: snap, targetMeta: issMeta });
  assert.deepEqual(exp.getWorldPositionAU(snap), cancelPos);
});

test('Stage 5.3-2: Dynamic moving-target tracking & non-linear Log scale reports true physical distance', () => {
  const auM = 1.495978707e11;
  const cam = createCamera3D({ yaw_rad: -0.5, pitch_rad: 0.3, distance: 1.0, focusId: 'sun', scaleMode: 'enhanced' });
  const exp = createExplorationCamera({ camera: cam, auM });
  const nav = createExplorationNavigation({ camera: cam, explorationCamera: exp, auM });

  const marsMeta = { id: 'mars', name: 'Mars', kind: 'planet', radius_m: 3389500 };
  const snap0 = { bodies: { sun: { rVec: [0, 0, 0] }, mars: { rVec: [1.5 * auM, 0, 0] } } };
  nav.startTravel('mars', { snapshot: snap0, targetMeta: marsMeta });

  // Move Mars significantly while traveling (simulating high time acceleration!)
  for (let i = 0; i < 400 && nav.getState().isTraveling; i += 1) {
    const theta = i * 0.008;
    const movingSnap = {
      bodies: {
        sun: { rVec: [0, 0, 0] },
        mars: { rVec: [1.5 * auM * Math.cos(theta), 1.5 * auM * Math.sin(theta), 0] },
      },
    };
    nav.step(0.05, { snapshot: movingSnap, targetMeta: marsMeta });
    if (nav.getState().status === 'arrived') {
      const endPos = exp.getWorldPositionAU(movingSnap);
      const tx = 1.5 * Math.cos(theta);
      const ty = 1.5 * Math.sin(theta);
      const finalGap = Math.hypot(endPos[0] - tx, endPos[1] - ty, endPos[2]);
      assert.ok(finalGap <= nav.getState().arrivalDistAU * 1.1, `Arrived near MOVING Mars position, got gap ${finalGap}`);
      break;
    }
  }
  assert.equal(nav.getState().status, 'arrived', 'Dynamic tracking must still reach moving target');

  // Verify Log scale reports physical AU distance honestly
  cam.setState({ scaleMode: 'log' }, { preserveTransition: true });
  const logSnap = { bodies: { sun: { rVec: [0, 0, 0] }, jupiter: { rVec: [5.2 * auM, 0, 0] } } };
  exp.setFreeWorldPosition([1.0, 0, 0], { yaw_rad: Math.PI, pitch_rad: 0, scaleMode: 'log' });
  nav.startTravel('jupiter', { snapshot: logSnap, targetMeta: { id: 'jupiter', name: 'Jupiter', kind: 'planet', radius_m: 69911000 } });
  const stLog = nav.getState();
  assert.equal(stLog.isVisualScale, true);
  assert.ok(Math.abs(stLog.distanceAU - 4.2) < 0.05, `Expected true physical distance ~4.2 AU even in Log mode, got ${stLog.distanceAU}`);
});

test('Stage 5.3-2: Mounted UI travel controls, HUD textContent updates & Retarget flow', async () => {
  await withMockDom({}, async ({ document: doc }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);
    const root = new MockElement('div');
    doc.body.appendChild(root);

    const toast = createToastController(new MockElement('div'));
    const view = mountTimeflowView(root, { engine, inspector: { makeBadgeButton: () => new MockElement('button'), openScienceResult() {} }, toast, storageAdapter: makeFixedMemStorage() });
    view.onShow();

    // Pause simulation clock to verify independent travel
    root.querySelector('#tf-play-btn').click();
    const pausedJD = view.getClockSnapshot().jdTdb;

    // Trigger travel via destination dropdown & Travel button
    const sel = root.querySelector('#tf-nav-dest-select');
    assert.ok(sel && sel.querySelectorAll('option').some((o) => o.value === 'jupiter'), 'Destination dropdown populated with Jupiter');
    sel.value = 'jupiter';
    root.querySelector('#tf-nav-go-btn').click();

    const hud = root.querySelector('#tf-nav-hud');
    assert.equal(hud.style.display, 'flex', 'Navigation HUD appears on travel start');
    assert.equal(view.getNavigationState().targetId, 'jupiter');
    assert.match(root.querySelector('#tf-nav-dest').textContent, /Jupiter/);

    // Step travel & retarget mid-flight to Saturn
    view.stepExploration(0.05);
    assert.ok(view.getNavigationState().progressPct > 0);
    view.travelToBody('saturn');
    assert.equal(view.getNavigationState().targetId, 'saturn');
    assert.match(root.querySelector('#tf-nav-dest').textContent, /Saturn/);
    assert.equal(view.getClockSnapshot().jdTdb, pausedJD, 'Travel leaves simulation epoch untouched');

    // Pause & cancel via HUD buttons
    root.querySelector('#tf-nav-pause-btn').click();
    assert.equal(view.getNavigationState().status, 'paused');
    root.querySelector('#tf-nav-cancel-btn').click();
    assert.equal(view.getNavigationState().status, 'cancelled');
    assert.equal(hud.style.display, 'none', 'HUD hides on cancel');

    view.destroy();
  });
});
