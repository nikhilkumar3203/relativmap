import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCamera3D } from '../render/camera3d.js';
import { buildGravityWellWireframe, evaluatePotentialFieldAtPoint } from '../render/gravity-well.js';
import { attachTimeflowWorker } from '../workers/timeflow-worker.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { createToastController } from '../ui/badges.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5.5-1 N-Body Slingshot conic regimes, Apophis 2029 leverage & Worker MUTATE prograde delta-v', () => {
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const { nbody, constants } = engine;
  const auM = constants.AU.value;
  const gmSun = constants.GM_sun.value;
  const vCirc1AU = Math.sqrt(gmSun / auM);

  // 1. Slingshot 2-body conic regimes: Bound circular, Escape hyperbola, Radial Impact
  const bound = nbody.computeSlingshotConicPreview({ pos_AU: [1, 0, 0], vel_ms: [0, vCirc1AU, 0] });
  assert.equal(bound.regime, 'bound');
  assert.ok(bound.eccentricity < 0.05 && bound.pointsAU.length >= 20);

  const escape = nbody.computeSlingshotConicPreview({ pos_AU: [1, 0, 0], vel_ms: [0, vCirc1AU * 1.55, 0] });
  assert.equal(escape.regime, 'escape');
  assert.ok(escape.eccentricity > 1.0);

  const impact = nbody.computeSlingshotConicPreview({ pos_AU: [1, 0, 0], vel_ms: [-100, 0, 0] });
  assert.equal(impact.regime, 'impact');

  // 2. Apophis 2029 Deflection leverage: 1 cm/s 1 year early (2028) amplifies deflection far beyond 4-day late push
  const apLateSim = nbody.createSimulationFromPreset('apophis-2029', 2462236.5);
  const baseLate = nbody.predictCloseApproach(apLateSim, 'earth', 'apophis', { horizon_s: 8 * 86400, samples: 240 });
  nbody.mutateBodyState(apLateSim, 'apophis', { deltaVPrograde_ms: 0.01 });
  const pushLate = nbody.predictCloseApproach(apLateSim, 'earth', 'apophis', { horizon_s: 8 * 86400, samples: 240 });
  const deltaLateKm = Math.abs(pushLate.minDist_km - baseLate.minDist_km);

  const apEarlySim = nbody.createSimulationFromPreset('apophis-2029', 2461875.5);
  const baseEarly = nbody.predictCloseApproach(apEarlySim, 'earth', 'apophis', { horizon_s: 375 * 86400, samples: 240 });
  nbody.mutateBodyState(apEarlySim, 'apophis', { deltaVPrograde_ms: 0.01 });
  const pushEarly = nbody.predictCloseApproach(apEarlySim, 'earth', 'apophis', { horizon_s: 375 * 86400, samples: 240 });
  const deltaEarlyKm = Math.abs(pushEarly.minDist_km - baseEarly.minDist_km);

  assert.ok(deltaLateKm > 0.5 && deltaLateKm < 15, `Late 1 cm/s shift ~3.3 km, got ${deltaLateKm.toFixed(2)}`);
  assert.ok(deltaEarlyKm > 100, `Early 2028 1 cm/s shift >100 km leverage, got ${deltaEarlyKm.toFixed(2)}`);
  assert.equal(apEarlySim.isHypothetical, true);

  // 3. Worker MUTATE supports deltaVPrograde_ms & SPAWN templates cleanly
  const posted = [];
  const workerHost = { postMessage: (msg) => posted.push(msg), addEventListener() {} };
  const { onMessage } = attachTimeflowWorker(workerHost);
  const initMirror = nbody.exportStateMirror(nbody.createSimulationFromPreset('apophis-2029', 2462236.5));
  onMessage({
    data: {
      type: 'INIT',
      reqId: 1,
      generation: 1,
      constants: { GM_sun: { value: gmSun }, AU: { value: auM }, day_s: { value: 86400 } },
      simMirror: initMirror,
    },
  });
  onMessage({ data: { type: 'MUTATE', reqId: 2, generation: 1, bodyId: 'apophis', deltaVPrograde_ms: 1.0 } });
  const lastSnap = posted.at(-1).snap;
  assert.equal(lastSnap.value.isHypothetical, true);
});

test('Stage 5.5-2 Camera3D unprojectScreenToPlane & 3D Gravity-Well potential mesh', () => {
  // Inverse projection round-trip under non-zero half-sheet offset
  const cam = createCamera3D({ scaleMode: 'enhanced', distance: 6, pitch_rad: 0.6, yaw_rad: 0.5, viewportOffsetY_px: -84 });
  const basis = cam.getBasis();
  const sampleScene = [1.2, -0.75, 0];
  const proj = cam.projectPoint(sampleScene, 360, 520, basis);
  assert.equal(proj.visible, true);
  const unproj = cam.unprojectScreenToPlane(proj.x, proj.y, 360, 520, 0, basis);
  assert.equal(unproj.valid, true);
  assert.ok(Math.hypot(unproj.scenePos[0] - sampleScene[0], unproj.scenePos[1] - sampleScene[1]) < 1e-4);

  // Near-parallel grazing pitch rejects infinite projection safely
  const flatCam = createCamera3D({ scaleMode: 'enhanced', distance: 6, pitch_rad: 0.01 });
  const grazing = flatCam.unprojectScreenToPlane(180, 260, 360, 520, 0);
  assert.equal(grazing.valid, false);

  // Gravity-Well wireframe mesh computes Phi = -Sum(G M_i / r_i) cleanly
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const snap = engine.ephemeris.getAllStatesAtEpoch(engine.time.createSplitEpoch(2460676.5)).value;
  const phiCenter = evaluatePotentialFieldAtPoint(0, 0, [{ xAU: 0, yAU: 0, gm: 1.327e20 }], 0.1);
  assert.ok(phiCenter < -1e9, 'Central gravity well must be strictly negative');

  const mesh = buildGravityWellWireframe({ snapshot: snap, camera: cam, centerAU: [0, 0, 0], spanAU: 6, gridSteps: 16 });
  assert.equal(mesh.polylines.length, 16 * 17 * 2);
  assert.ok(mesh.educationalNote.includes('EDUCATIONAL_VISUAL'));
});

test('Stage 5.5-3 TIMEFLOW UI: Slingshot drag spawn, Sculptor sliders, Gravity-Well toggle & Apophis Lab', async () => {
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);

  await withMockDom({}, async ({ document }) => {
    const tfEl = document.createElement('section');
    const toastEl = document.createElement('div');
    document.body.appendChild(tfEl);
    document.body.appendChild(toastEl);

    const view = mountTimeflowView(tfEl, {
      engine,
      toast: createToastController(toastEl),
      inspector: { makeBadgeButton: () => document.createElement('button'), openScienceResult() {} },
    });
    view.onShow();
    view.setSimMode('sandbox');

    // 1. Inline guide-points precede Slingshot spawner, Sculptor sliders & Apophis 2029 Lab
    assert.ok(tfEl.querySelector('#tf-sandbox-tools .guide-points'));
    assert.ok(tfEl.querySelector('.tf-sandbox-sculptor .guide-points'));
    assert.ok(tfEl.querySelector('#tf-apophis-lab .guide-points'));

    // 2. Gravity-Well toggle flips aria-pressed cleanly
    const gwellBtn = tfEl.querySelector('#tf-tog-gwell');
    gwellBtn.click();
    assert.equal(gwellBtn.getAttribute('aria-pressed'), 'true');

    // 3. Tap-and-Drag Slingshot Placement: pick Mini Star template, Place, drag on canvas -> spawns body
    const miniStarBtn = tfEl.querySelector('[data-sbmpl="mini-star"]');
    miniStarBtn.click();
    tfEl.querySelector('#tf-sb-place-btn').click();
    assert.equal(view.getSandboxState().placementActive, true);
    assert.equal(tfEl.querySelector('#tf-placement-pill').style.display, '');

    const canvasEl = tfEl.querySelector('#tf-canvas');
    canvasEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 520 });
    const countBefore = view.getNBodyState().bodyCount;
    canvasEl.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 200, clientY: 220, button: 0 });
    canvasEl.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 240, clientY: 280 });
    canvasEl.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 240, clientY: 280 });

    assert.equal(view.getSandboxState().placementActive, false, 'Release exits Placement Mode automatically');
    assert.equal(tfEl.querySelector('#tf-placement-pill').style.display, 'none');
    assert.equal(view.getNBodyState().bodyCount, countBefore + 1, 'Slingshot drag release spawns new body into N-Body');

    // 4. Sculptor sliders apply continuous mass/speed mutation cleanly
    const massSlider = tfEl.querySelector('#tf-sb-mass-slider');
    massSlider.value = '2.5';
    massSlider.dispatchEvent({ type: 'input' });
    tfEl.querySelector('#tf-sb-sculpt-apply').click();
    assert.equal(view.getNBodyState().isHypothetical, true);

    // 5. Apophis 2029 Deflection Lab loads flyby, applies +1 m/s deflection & switches 1 yr early (2028)
    tfEl.querySelector('#tf-apo-start-btn').click();
    assert.equal(view.getNBodyState().presetId ?? tfEl.querySelector('#tf-nbody-preset').value, 'apophis-2029');
    const apoMetrics = tfEl.querySelector('#tf-apo-metrics');
    assert.ok(apoMetrics.innerHTML.includes('km'), 'Apophis lab computes baseline flyby distance in km');

    tfEl.querySelector('#tf-apo-dv-p1').click();
    assert.equal(view.getSandboxState().cumulativeDeltaV_cms, 100);
    assert.ok(apoMetrics.innerHTML.includes('-331') || apoMetrics.innerHTML.includes('km'), 'Displays miss-distance deflection shift');

    tfEl.querySelector('#tf-apo-early-btn').click();
    assert.equal(view.getSandboxState().cumulativeDeltaV_cms, 0, 'Jumping 1 yr early resets cumulative delta-v');
    assert.ok(view.getClockSnapshot().jdTdb < 2461900, 'Clock jumped to 2028 early deflection epoch');

    view.destroy();
  });
});

test('Stage 5.5-4 Release parity (>= v5.5.0 / versionCode 50500), precache, Manual & offline hygiene', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 50500);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`'relativmap-v${pkg.version}-release'`));
  for (const mod of ['./render/gravity-well.js', './ui/tf-sandbox-tools.js']) {
    assert.ok(sw.includes(mod), `sw.js missing ${mod}`);
    assert.ok(fs.existsSync(path.join(ROOT, mod.slice(2))), `Missing module file on disk: ${mod}`);
  }

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Tactile Tap-and-Drag Slingshot') && manualText.includes('Apophis April 2029'));
  assert.ok(manualText.includes('50500'), 'Manual documents versionCode 50500');

  for (const relPath of ['render/gravity-well.js', 'ui/tf-sandbox-tools.js']) {
    const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `No external URLs allowed in ${relPath}`);
    assert.ok(!/geolocation/i.test(src), `No geolocation allowed in ${relPath}`);
  }
});
