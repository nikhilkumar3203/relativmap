import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRelativEngine } from '../core/engine.js';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { applyIdbSchemaUpgrade, createRunsStore } from '../ui/storage-idb.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { createTimeflowWorkerBridge } from '../ui/tf-worker-bridge.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataBundle = loadDataBundleFromDisk();

function makeEngine(initialWallMs = Date.UTC(2024, 3, 1, 0, 0, 0)) {
  return createRelativEngine(dataBundle, { initialWallMs });
}

test('Stage 6.1 Transfer Planner: Earth-Mars Hohmann Δv, TOF & Phase Angle match astrodynamics truth', () => {
  const engine = makeEngine();
  const auM = engine.constants.AU.value;
  const res = engine.transfer.planHohmannTransfer({
    originOrbitR_m: 1.0 * auM,
    targetOrbitR_m: 1.52368 * auM,
    originLon_rad: 0,
    targetLon_rad: 0.773,
  });

  assert.equal(res.tier, 'WEAK_FIELD_APPROX');
  assert.ok(Math.abs(res.value.dvDeparture_ms - 2945) < 60, `Expected dv1 ~2945 m/s, got ${res.value.dvDeparture_ms}`);
  assert.ok(Math.abs(res.value.dvArrival_ms - 2650) < 60, `Expected dv2 ~2650 m/s, got ${res.value.dvArrival_ms}`);
  assert.ok(Math.abs(res.value.tof_days - 258.9) < 2.0, `Expected TOF ~258.9d, got ${res.value.tof_days}`);
  assert.ok(Math.abs(res.value.requiredPhase_deg - 44.3) < 2.0, `Expected phase ~44.3 deg, got ${res.value.requiredPhase_deg}`);
  assert.ok(res.value.pointsHelio_m.length >= 16);
});

test('Stage 6.2 Universal Lambert Solver: kepler.propagateUniversalState round-trip < 1 km & 180 deg collinear guard', () => {
  const engine = makeEngine();
  const auM = engine.constants.AU.value;
  const mu = engine.constants.GM_sun.value;

  // Non-collinear 3D test: propagate an eccentric inclined orbit 115 days to get ground-truth r1 -> r2
  const r1 = [1.0 * auM, 0.12 * auM, 0.04 * auM];
  const vStart = [-3200, 29900, 2400];
  const tofS = 115 * 86400;
  const truth = engine.kepler.propagateUniversalState({ rVec: r1, vVec: vStart, mu_m3s2: mu, dt_s: tofS }).value;

  const lam = engine.transfer.solveLambertUniversal({
    r1Vec_m: r1,
    r2Vec_m: truth.rVec,
    tof_s: tofS,
    mu_m3s2: mu,
    prograde: true,
  });

  assert.equal(lam.tier, 'EXACT_MODEL');
  assert.equal(lam.value.collinearGuardApplied, false);
  assert.ok(lam.value.closureResidual_m < 1000, `Expected closure < 1000 m, got ${lam.value.closureResidual_m} m`);
  assert.ok(Math.hypot(
    lam.value.v1Vec_ms[0] - vStart[0],
    lam.value.v1Vec_ms[1] - vStart[1],
    lam.value.v1Vec_ms[2] - vStart[2],
  ) < 1.0, 'Lambert v1 should match generator velocity to < 1 m/s');

  // Exact 180-degree antiparallel collinear boundary guard
  const rAntiA = [1.0 * auM, 0, 0];
  const rAntiB = [-1.52368 * auM, 0, 0];
  const lam180 = engine.transfer.solveLambertUniversal({
    r1Vec_m: rAntiA,
    r2Vec_m: rAntiB,
    tof_s: 258.9 * 86400,
    mu_m3s2: mu,
    prograde: true,
  });
  assert.equal(lam180.value.collinearGuardApplied, true);
  assert.ok(lam180.value.v1Vec_ms.every(Number.isFinite));
  assert.ok(lam180.value.closureResidual_m < 0.002 * auM, '180° guard must avoid NaN and stay near target');
});

test('Stage 6.3 1g Relativistic Torchship Bridge: wraps brachistochroneJourney with Proper vs Coordinate time', () => {
  const engine = makeEngine();
  const auM = engine.constants.AU.value;
  const res = engine.transfer.evaluateTorchshipTransfer({
    originVec_m: [1 * auM, 0, 0],
    targetVec_m: [-5.2 * auM, 0, 0],
  });
  assert.equal(res.tier, 'HYPOTHETICAL');
  assert.ok(res.value.coordTime_s > res.value.properTime_s);
  assert.ok(res.value.peakGamma > 1.0);
  assert.ok(res.value.flipPoint_m[0] < 0);
  assert.equal(res.value.pointsHelio_m[0][0], 1 * auM);
});

test('Stage 6.4 Massless Test-Particle Integrator: 128 cap, zero perturbation on planets, LEO periapsis stepdown & 6 burn locks', () => {
  const engine = makeEngine();
  const sim = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460400.5, { dt_s: 43200 });
  const baseline = engine.nbody.importStateMirror(engine.nbody.exportStateMirror(sim));

  // Spawn MAX_TEST_PARTICLES (128) massless spacecraft
  const auM = engine.constants.AU.value;
  const cap = engine.nbody.maxTestParticles;
  assert.equal(cap, 128);
  for (let i = 0; i < cap; i += 1) {
    engine.nbody.launchTestCraft(sim, {
      id: `craft-${i}`,
      name: `Swarm-${i}`,
      rVec: [(0.9 + 0.004 * i) * auM, 0, 0],
      vVec: [0, 29780, 0],
    });
  }
  assert.throws(() => {
    engine.nbody.launchTestCraft(sim, { id: 'craft-overflow', rVec: [auM, 0, 0], vVec: [0, 29780, 0] });
  }, { code: 'TOO_MANY_TEST_PARTICLES' });

  // Step both sims 20 days; planets must match baseline bit-for-bit (< 1e-9 rel drift) since test craft are massless
  for (let d = 0; d < 20; d += 1) {
    engine.nbody.stepSimulation(sim, 86400);
    engine.nbody.stepSimulation(baseline, 86400);
  }
  for (let k = 0; k < baseline.n * 3; k += 1) {
    assert.ok(Math.abs(sim.pos[k] - baseline.pos[k]) < 1e-3, 'Massless swarm must not perturb massive bodies');
  }

  // Test mirror export/import preserves test particles cleanly
  const mirror = engine.nbody.exportStateMirror(sim);
  assert.equal(mirror.tpCount, 128);
  const restored = engine.nbody.importStateMirror(mirror);
  assert.equal(restored.tpCount, 128);

  // Test LEO periapsis auto-stepdown safety & 6 RTN/Prograde burn axes
  const simLeo = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460400.5, { dt_s: 43200 });
  const snapLeo = engine.nbody.getSnapshot(simLeo, { frameOrigin: 'helio' }).value;
  const eState = snapLeo.bodies.earth;
  const rLeo = 6371000 + 600000;
  const vLeo = Math.sqrt(eState.gm_m3s2 / rLeo);
  engine.nbody.launchTestCraft(simLeo, {
    id: 'leo-probe',
    name: 'LEO Probe',
    rVec: [eState.rVec[0] + rLeo, eState.rVec[1], eState.rVec[2]],
    vVec: [eState.vVec[0], eState.vVec[1] + vLeo, eState.vVec[2]],
  });

  const stepInfo = engine.nbody.stepSimulation(simLeo, 2700, { maxSubsteps: 240 });
  assert.equal(stepInfo.periapsisStepdown, true, 'LEO orbit should engage close-approach dt stepdown automatically');
  const mBefore = engine.nbody.computeCraftConicMarkers(simLeo, 'leo-probe', { centralBodyId: 'earth', targetBodyId: 'mars' });
  assert.ok(mBefore.isBound && mBefore.e < 0.08, `Craft should stay bound near circular LEO, got e=${mBefore.e}`);

  // Fire all 6 burn modes & verify Prograde raises apoapsis cleanly
  const proRes = engine.nbody.applyCraftBurn(simLeo, 'leo-probe', { mode: 'prograde', dv_ms: 400, centralBodyId: 'earth' });
  assert.ok(Math.abs(proRes.appliedMag_ms - 400) < 1e-6);
  const mAfterPro = engine.nbody.computeCraftConicMarkers(simLeo, 'leo-probe', { centralBodyId: 'earth', targetBodyId: 'mars' });
  assert.ok(mAfterPro.apoapsis_m > mBefore.apoapsis_m * 1.15, 'Prograde burn must raise apoapsis');
  assert.ok(mAfterPro.closestApproach && Number.isFinite(mAfterPro.closestApproach.minDist_km));

  for (const mode of ['retrograde', 'radial-in', 'radial-out', 'normal', 'anti-normal']) {
    const res = engine.nbody.applyCraftBurn(simLeo, 'leo-probe', { mode, dv_ms: 25, centralBodyId: 'earth' });
    assert.equal(res.mode, mode);
    assert.ok(Number.isFinite(res.newSpeed_ms));
  }
});

test('Stage 6.5 Worker Bridge IPC: LAUNCH_CRAFT, APPLY_BURN & REMOVE_CRAFT with reqId/generation fencing', () => {
  const engine = makeEngine();
  const sim = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460400.5);
  const posted = [];
  class FakeWorker {
    constructor() { this.listeners = new Map(); }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    postMessage(msg) { posted.push(msg); }
    terminate() {}
  }
  const origWorker = globalThis.Worker;
  globalThis.Worker = FakeWorker;
  try {
    const bridge = createTimeflowWorkerBridge({
      nbody: engine.nbody,
      constants: engine.constants,
      getFrameOrigin: () => 'helio',
    });
    bridge.startOrSync(sim);
    const auM = engine.constants.AU.value;
    assert.equal(bridge.postLaunchCraft({ craft: { id: 'wcraft', rVec: [auM, 0, 0], vVec: [0, 29780, 0] } }), true);
    assert.equal(bridge.postApplyBurn({ craftId: 'wcraft', burn: { mode: 'prograde', dv_ms: 250 } }), true);
    assert.equal(bridge.postRemoveCraft('wcraft'), true);

    assert.equal(posted[0].type, 'INIT');
    assert.equal(posted[1].type, 'LAUNCH_CRAFT');
    assert.equal(posted[2].type, 'APPLY_BURN');
    assert.equal(posted[3].type, 'REMOVE_CRAFT');
    assert.ok(posted[2].reqId > posted[1].reqId);
  } finally {
    globalThis.Worker = origWorker;
  }
});

test('Stage 6.6 Living Event Radar & 5 Curiosity Challenges: dynamically finds ecl-2024 & lun-2025 eclipses', () => {
  const engine = makeEngine();

  // Dynamically discover April 8, 2024 Total Solar Eclipse starting 10 days earlier
  const scan2024 = engine.eventRadar.scanUpcomingEvents({
    startSplitEpoch: 2460399.5,
    spanDays: 20,
    stepDays: 0.5,
  });
  const solEv = scan2024.value.events.find((e) => e.category === 'eclipse-solar');
  assert.ok(solEv, 'Event Radar should dynamically detect 2024 solar eclipse');
  assert.ok(Math.abs(solEv.jdTdb - 2460409.26) < 0.4, `Detected solar eclipse JD=${solEv.jdTdb} should be within <0.4d of ecl-2024`);
  assert.ok(solEv.spark.length > 20);

  // Dynamically discover March 14, 2025 Total Lunar Eclipse starting 8 days earlier
  const scan2025 = engine.eventRadar.scanUpcomingEvents({
    startSplitEpoch: 2460740.5,
    spanDays: 16,
    stepDays: 0.5,
  });
  const lunEv = scan2025.value.events.find((e) => e.category === 'eclipse-lunar');
  assert.ok(lunEv, 'Event Radar should dynamically detect 2025 lunar eclipse');
  assert.ok(Math.abs(lunEv.jdTdb - 2460748.79) < 0.4, `Detected lunar eclipse JD=${lunEv.jdTdb} should be within <0.4d of lun-2025`);

  // Verify 5 Curiosity Challenges grading
  assert.equal(engine.eventRadar.challenges.length, 5);
  assert.equal(engine.eventRadar.evaluateChallengeAttempt('chall-mercury-gr', 42.98).passed, true);
  assert.equal(engine.eventRadar.evaluateChallengeAttempt('chall-mercury-gr', 10.0).passed, false);
  assert.equal(engine.eventRadar.evaluateChallengeAttempt('chall-mars-hohmann', 44.3).passed, true);
  assert.equal(engine.eventRadar.evaluateChallengeAttempt('chall-laplace-lock', 180).passed, true);
  assert.equal(engine.eventRadar.evaluateChallengeAttempt('chall-apophis-leverage', 90).passed, true);
  assert.equal(engine.eventRadar.evaluateChallengeAttempt('chall-jamshedpur-gmst', 180.5).passed, true);
});

test('Stage 6.7 IndexedDB v3 -> v4 Migration & Workspace Backup Parity', async () => {
  // Simulate upgrading an existing v3 IndexedDB database containing legacy stores
  const existingStores = new Set(['runs', 'datasets', 'timeflow_packs', 'timeflow_bookmarks']);
  const created = [];
  const mockDb = {
    objectStoreNames: { contains: (name) => existingStores.has(name) },
    createObjectStore(name, opts) {
      existingStores.add(name);
      created.push({ name, keyPath: opts?.keyPath });
    },
  };
  applyIdbSchemaUpgrade(mockDb);

  // Legacy v3 stores remain untouched; v4 stores are cleanly added
  for (const legacy of ['runs', 'datasets', 'timeflow_packs', 'timeflow_bookmarks']) {
    assert.ok(existingStores.has(legacy));
    assert.equal(created.some((c) => c.name === legacy), false, `Must not recreate/wipe legacy store ${legacy}`);
  }
  assert.ok(existingStores.has('timeflow_field_log'));
  assert.ok(existingStores.has('timeflow_scenarios'));

  // Test memory-backed store CRUD + Workspace Backup round-trip
  const store = await createRunsStore();
  assert.equal(store.dbVersion, 4);
  const savedLog = await store.saveFieldLogEntry({
    title: 'Eclipse Sighting',
    focusId: 'moon',
    epochJD: 2460409.26,
    isoUtc: '2024-04-08T18:17:00Z',
    summary: 'Umbra crossed North America',
  });
  const savedSc = await store.saveTimeflowScenario({
    title: 'Earth -> Mars Hohmann',
    mode: 'hohmann',
    originId: 'earth',
    targetId: 'mars',
    payload: { tof_days: 258.9 },
  });
  const logs = await store.listFieldLogEntries();
  const scens = await store.listTimeflowScenarios();
  assert.equal(logs[0].id, savedLog.id);
  assert.equal(scens[0].id, savedSc.id);

  const engine = makeEngine();
  const backupJson = serializeWorkspaceBackup({
    appVersion: '5.8.0',
    homeCityId: engine.gazetteer.getHomeCity()?.id ?? null,
    gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
    timeflowFieldLog: logs,
    timeflowScenarios: scens,
  });
  const parsed = parseWorkspaceBackup(backupJson);
  assert.equal(parsed.timeflowFieldLog.length, 1);
  assert.equal(parsed.timeflowScenarios.length, 1);
  assert.equal(parsed.timeflowFieldLog[0].title, 'Eclipse Sighting');
});

test('Stage 6.8 UI Integration: Orbital Flight scale guard, reverse lock, Discovery Radar & Version/SW/Manual parity', async () => {
  const engine = makeEngine();
  const store = await createRunsStore();
  const notices = [];

  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const ctrl = mountTimeflowView(container, {
      engine,
      inspector: { makeBadgeButton: () => document.createElement('button') },
      runsStore: store,
      toast: (msg) => notices.push(msg),
    });
    ctrl.onShow();

    // Verify scale starts enhanced -> launching spacecraft automatically switches to Local/Physical 1:1
    assert.equal(ctrl.getCameraState().scaleMode, 'enhanced');
    const orbCtrl = ctrl.getOrbitalFlightController();
    const radCtrl = ctrl.getDiscoveryRadarController();
    assert.ok(orbCtrl && radCtrl);

    const craft = orbCtrl.launchCraft();
    assert.ok(craft);
    assert.ok(ctrl.getCameraState().scaleMode === 'local' || ctrl.getCameraState().scaleMode === 'physical');
    assert.ok(orbCtrl.getState().hasActiveCraft);
    assert.ok(orbCtrl.getState().markers?.predictedPoints_m?.length >= 16);

    // Reverse time locks thrusters safely (#tf-rev-btn toggles forward <-> reverse)
    const revBtn = container.querySelector('#tf-rev-btn');
    assert.ok(revBtn, '#tf-rev-btn must exist');
    revBtn.click();
    const fireBtnRev = container.querySelector('#tf-orb-fire-btn');
    assert.equal(fireBtnRev?.disabled, true);
    assert.equal(orbCtrl.applyBurn('prograde', 300), null, 'Burn must stay locked in reverse time');

    // Toggle back to forward time enables burn
    revBtn.click();
    assert.equal(container.querySelector('#tf-orb-fire-btn')?.disabled, false);
    const burnRes = orbCtrl.applyBurn('prograde', 300);
    assert.ok(burnRes && Math.abs(burnRes.appliedMag_ms - 300) < 1e-6);

    // Discovery Radar + 1g Torchship + Challenge + Log flow + inline guide-points check
    assert.ok(container.querySelectorAll('#tf-orbital-flight-host .guide-points').length >= 1);
    assert.ok(container.querySelectorAll('#tf-radar-hub-host .guide-points').length >= 1);
    assert.ok(container.querySelector('#tf-spark-strip')?.textContent?.length > 15);

    radCtrl.setTab('transfers');
    radCtrl.setTab('puzzles');
    radCtrl.setTab('log');
    container.querySelector('#tf-log-add-btn')?.click();
    await new Promise((r) => setTimeout(r, 15));
    assert.ok((await store.listFieldLogEntries()).length >= 1);

    ctrl.destroy();
  });

  // Release & Offline PWA Parity Checks
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const html = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  const readme = readFileSync(join(ROOT_DIR, 'README.md'), 'utf8');
  const rel = readFileSync(join(ROOT_DIR, 'RELEASE.md'), 'utf8');

  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 50800);
  assert.ok(html.includes(`v${pkg.version}`));
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`));
  assert.ok(sw.includes('./core/physics/transfer.js'));
  assert.ok(sw.includes('./core/physics/event-radar.js'));
  assert.ok(sw.includes('./ui/tf-orbital-flight.js'));
  assert.ok(sw.includes('./ui/tf-discovery-radar.js'));
  assert.ok(readme.includes(`v${pkg.version}`) && readme.includes(String(semverToVersionCode(pkg.version))));
  assert.ok(rel.includes('v5.8.0') && rel.includes('50800'));
  const tfChap = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const tfItems = (tfChap?.sections ?? []).flatMap((s) => s.items ?? []);
  assert.ok(tfItems.some((it) => it.term.includes('Physical Orbital Flight') && it.detail.includes('128 massless')));
});
