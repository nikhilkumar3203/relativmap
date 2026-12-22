import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { EPHEMERIS_VALIDITY } from '../core/physics/ephemeris.js';
import { createTrailBuffer } from '../core/physics/trails.js';
import { attachTimeflowWorker } from '../workers/timeflow-worker.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function createMemAdapter() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createInProcessMockWorkerClass() {
  return class MockWorker {
    constructor() {
      this._listeners = [];
      this.onmessage = null;
      this.onerror = null;
      this.terminated = false;
      const host = {
        addEventListener: (type, fn) => {
          if (type === 'message') this._listeners.push(fn);
        },
        postMessage: (payload) => {
          if (this.terminated) return;
          if (typeof this.onmessage === 'function') {
            this.onmessage({ data: payload });
          }
        },
      };
      attachTimeflowWorker(host);
    }

    postMessage(msg) {
      if (this.terminated) return;
      MockWorker.postedMessages.push(msg);
      for (const fn of this._listeners) {
        fn({ data: msg });
      }
    }

    terminate() {
      this.terminated = true;
    }
  };
}

test('Stage 5.1-2 Ephemeris 5-tier validityStatus, Standish +3000 CE upper bound, split-JD & far-epoch SGP4', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const { ephemeris, time } = engine;

  // Live 2026-12-18: Mercury & Jupiter are validated; ISS (TLE 2024-04-01) > 90 d is educational schematic; JWST is educational
  const liveSplit = time.convertFromUnixMs(Date.UTC(2026, 11, 18, 12, 0, 0)).value.tdb;
  const liveRes = ephemeris.getAllStatesAtEpoch(liveSplit, { frameOrigin: 'helio' });
  assert.ok(liveRes.value.splitEpoch);
  assert.equal(liveRes.value.bodies.mercury.validityStatus, EPHEMERIS_VALIDITY.VALIDATED);
  assert.equal(liveRes.value.bodies.mercury.outOfFitSpan, false);
  assert.equal(liveRes.value.bodies.jupiter.validityStatus, EPHEMERIS_VALIDITY.VALIDATED);
  assert.equal(liveRes.value.bodies.iss.staleness, 'UNVALIDATED_FAR_EPOCH');
  assert.equal(liveRes.value.bodies.iss.validityStatus, EPHEMERIS_VALIDITY.EDUCATIONAL);
  assert.equal(liveRes.value.bodies.iss.outOfFitSpan, true);
  assert.equal(liveRes.value.bodies.jwst.validityStatus, EPHEMERIS_VALIDITY.EDUCATIONAL);
  assert.equal(liveRes.value.bodies.jwst.outOfFitSpan, false);

  // Near TLE epoch (2024-04-01T00:00Z + 10 d -> AGING / approximate)
  const nearIssTdb = { jdInt: 2460410, dayFrac: 0.5 };
  const nearIssRes = ephemeris.getAllStatesAtEpoch(nearIssTdb, { frameOrigin: 'helio' });
  assert.equal(nearIssRes.value.bodies.iss.staleness, 'AGING');
  assert.equal(nearIssRes.value.bodies.iss.validityStatus, EPHEMERIS_VALIDITY.APPROXIMATE);

  // Year 1200 CE (T = -8 centuries from J2000): inner planets outside Table 2a span -> extrapolated; Jupiter Fourier -> approximate
  const yr1200Tdb = { jdInt: 2451545 - 8 * 36525, dayFrac: 0 };
  const yr1200 = ephemeris.getAllStatesAtEpoch(yr1200Tdb, { frameOrigin: 'helio' });
  assert.equal(yr1200.value.bodies.mercury.validityStatus, EPHEMERIS_VALIDITY.EXTRAPOLATED);
  assert.equal(yr1200.value.bodies.mercury.outOfFitSpan, true);
  assert.equal(yr1200.value.bodies.jupiter.validityStatus, EPHEMERIS_VALIDITY.APPROXIMATE);
  assert.equal(yr1200.value.bodies.jupiter.outOfFitSpan, false);

  // Year 5000 CE (T = +30 centuries -> strictly > +10 Standish +3000 CE limit): both inner and outer must be extrapolated
  const yr5000Tdb = { jdInt: 2451545 + 30 * 36525, dayFrac: 0 };
  const yr5000 = ephemeris.getAllStatesAtEpoch(yr5000Tdb, { frameOrigin: 'helio' });
  assert.equal(yr5000.value.bodies.mercury.validityStatus, EPHEMERIS_VALIDITY.EXTRAPOLATED);
  assert.equal(yr5000.value.bodies.mercury.outOfFitSpan, true);
  assert.equal(yr5000.value.bodies.jupiter.validityStatus, EPHEMERIS_VALIDITY.EXTRAPOLATED);
  assert.equal(yr5000.value.bodies.jupiter.outOfFitSpan, true);

  // Deep-time > 5 Myr (T = +60000 centuries): deterministic phase unavailable
  const yr6mTdb = { jdInt: 2451545 + 60000 * 36525, dayFrac: 0 };
  const yr6m = ephemeris.getAllStatesAtEpoch(yr6mTdb, { frameOrigin: 'helio' });
  assert.equal(yr6m.value.bodies.mercury.validityStatus, EPHEMERIS_VALIDITY.UNAVAILABLE);
  assert.equal(yr6m.value.bodies.mercury.outOfFitSpan, true);
});

test('Stage 5.1-2 N-Body split-JD, reversible integral properTimeDiff_s, mirror parity & throttling telemetry', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const { nbody } = engine;
  const startSplit = { jdInt: 2461000, dayFrac: 0.25 };

  const sim = nbody.createSimulationFromPreset('inner-solar-1pn', startSplit, {
    integrator: 'yoshida4',
    include1PN: false,
  });

  const pos0 = [sim.pos[3], sim.pos[4], sim.pos[5]];
  const oneYear_s = 365.25 * 86400;

  // Forward 1 yr
  const fwdInfo = nbody.stepSimulation(sim, oneYear_s, { maxSubsteps: 2000 });
  assert.equal(fwdInfo.throttled, false);
  assert.equal(fwdInfo.achievedRatio, 1);
  assert.ok(sim.splitEpoch.jdInt > startSplit.jdInt);

  const midSnap = nbody.getSnapshot(sim, { frameOrigin: 'helio' });
  const mercTauDiff = midSnap.value.bodies.mercury.properTimeDiff_s;
  assert.ok(mercTauDiff < -0.5 && mercTauDiff > -2.0, `Expected Mercury 1-yr GR+SR proper time lag ~ -1.2 s/yr vs TCB, got ${mercTauDiff}`);
  assert.ok(Math.abs(midSnap.value.bodies.mercury.properTime_s - (sim.elapsedSim_s + mercTauDiff)) < 1e-9);

  // Mirror export/import preserves splitEpoch and properDiff_s exactly
  const mirror = nbody.exportStateMirror(sim);
  const restored = nbody.importStateMirror(mirror);
  assert.equal(restored.splitEpoch.jdInt, sim.splitEpoch.jdInt);
  assert.ok(Math.abs(restored.splitEpoch.dayFrac - sim.splitEpoch.dayFrac) < 1e-15);
  assert.equal(restored.properDiff_s[1], sim.properDiff_s[1]);

  // Reverse -1 yr in symplectic Newtonian Yoshida-4: closes position AND ∫(dτ−dt) cleanly
  const revInfo = nbody.stepSimulation(restored, -oneYear_s, { maxSubsteps: 2000 });
  assert.equal(revInfo.throttled, false);
  const posErr_m = Math.hypot(restored.pos[3] - pos0[0], restored.pos[4] - pos0[1], restored.pos[5] - pos0[2]);
  assert.ok(posErr_m < 0.05, `Expected time-reversible position closure < 5 cm (< 1e-12 rel), got ${posErr_m} m`);
  assert.ok(Math.abs(restored.properDiff_s[1]) < 1e-12, `Expected reversible properDiff closure < 1e-12 s, got ${restored.properDiff_s[1]}`);
  assert.equal(restored.splitEpoch.jdInt, startSplit.jdInt);
  assert.ok(Math.abs(restored.splitEpoch.dayFrac - startSplit.dayFrac) < 1e-11);

  // Throttling telemetry when requesting more steps than maxSubsteps allows
  const bigReq_s = 1000 * oneYear_s;
  const capInfo = nbody.stepSimulation(sim, bigReq_s, { maxSubsteps: 10 });
  assert.equal(capInfo.throttled, true);
  assert.equal(capInfo.substepsUsed, 10);
  assert.ok(capInfo.achievedRatio > 0 && capInfo.achievedRatio < 0.05);
  assert.ok(capInfo.actualAdvanced_s < bigReq_s);
});

test('Stage 5.1-2 TrailBuffer ensureContext & direct Worker generation fencing', () => {
  const trails = createTrailBuffer(50);
  trails.ensureContext({ frameOrigin: 'helio', simMode: 'ephemeris', presetId: null });
  trails.pushPoint('earth', [1.496e11, 0, 0], 2461000.5, 0);
  assert.equal(trails.stats().totalPoints, 1);

  // Changing frameOrigin or simMode/preset flushes incompatible trails automatically
  assert.equal(trails.ensureContext({ frameOrigin: 'helio', simMode: 'ephemeris', presetId: null }), false);
  assert.equal(trails.stats().totalPoints, 1);
  assert.equal(trails.ensureContext({ frameOrigin: 'ssb', simMode: 'ephemeris', presetId: null }), true);
  assert.equal(trails.stats().totalPoints, 0);

  // Direct attachTimeflowWorker generation & SPAWN / MUTATE / CONFIG verification
  const received = [];
  const listeners = [];
  attachTimeflowWorker({
    addEventListener: (t, fn) => t === 'message' && listeners.push(fn),
    postMessage: (msg) => received.push(msg),
  });
  const send = (data) => listeners.forEach((fn) => fn({ data }));
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const baseSim = engine.nbody.createSimulationFromPreset('inner-solar-1pn', { jdInt: 2461000, dayFrac: 0.5 });

  send({
    type: 'INIT',
    reqId: 1,
    generation: 2,
    constants: {
      G: { value: engine.constants.G.value },
      c: { value: engine.constants.c.value },
      AU: { value: engine.constants.AU.value },
      day_s: { value: engine.constants.day_s.value },
      R_sun: { value: engine.constants.R_sun.value },
    },
    simMirror: engine.nbody.exportStateMirror(baseSim),
    frameOrigin: 'helio',
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].generation, 2);

  // Stale generation command is ignored
  send({ type: 'STEP', reqId: 2, generation: 1, deltaSim_s: 86400 });
  assert.equal(received.length, 1);

  // Valid STEP + MUTATE + SPAWN update Worker simMirror cleanly
  send({ type: 'STEP', reqId: 3, generation: 2, deltaSim_s: 86400 * 10 });
  assert.equal(received.length, 2);
  assert.equal(received[1].simMirror.stepCount > 0, true);

  send({ type: 'MUTATE', reqId: 4, generation: 2, bodyId: 'earth', massMult: 5 });
  assert.equal(received[2].simMirror.isHypothetical, true);

  send({ type: 'CONFIG', reqId: 5, generation: 2, integrator: 'verlet', include1PN: true });
  assert.equal(received[3].simMirror.integrator, 'verlet');
  assert.equal(received[3].simMirror.include1PN, true);

  send({
    type: 'SPAWN',
    reqId: 6,
    generation: 2,
    body: {
      id: 'rogue-test',
      name: 'Rogue Test',
      gm_m3s2: 1.9e21,
      rVec: [2 * engine.constants.AU.value, 0, 0],
      vVec: [0, 21000, 0],
    },
  });
  assert.equal(received[4].simMirror.n, baseSim.n + 1);
});

test('Stage 5.1-2 UI integration: Worker simMirror sync, crash fallback continuity, throttling HUD, trail flush & Sandbox clean orbits', async () => {
  const MockWorker = createInProcessMockWorkerClass();
  MockWorker.postedMessages = [];
  const origWorker = globalThis.Worker;
  globalThis.Worker = MockWorker;

  try {
    await withMockDom({}, () => {
      const storageAdapter = createMemAdapter();
      const wallMs = Date.UTC(2026, 11, 18, 12, 0, 0);
      const engine = createRelativEngine(loadDataBundleFromDisk(), { initialWallMs: wallMs, storageAdapter });
      const toast = createToastController(document.createElement('div'));
      const dlg = document.createElement('dialog');
      const title = document.createElement('h2');
      const body = document.createElement('div');
      const closeBtn = document.createElement('button');
      const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);
      const tfEl = document.createElement('section');
      document.body.appendChild(tfEl);

      const view = mountTimeflowView(tfEl, {
        engine,
        inspector,
        toast,
        exportDialog: null,
        storageAdapter,
        clockOptions: { getWallMs: () => wallMs, getPerfMs: () => 1000 },
      });
      view.onShow();

      // Switch to Symplectic N-Body -> dispatches INIT with complete { value } constants
      tfEl.querySelector('[data-tfmode="nbody"]').click();
      const initMsg = MockWorker.postedMessages.find((m) => m.type === 'INIT');
      assert.ok(initMsg, 'Expected Worker INIT message');
      assert.equal(typeof initMsg.constants.G.value, 'number');
      assert.equal(typeof initMsg.constants.c.value, 'number');
      assert.equal(typeof initMsg.constants.AU.value, 'number');
      assert.equal(typeof initMsg.constants.day_s.value, 'number');
      assert.equal(typeof initMsg.constants.R_sun.value, 'number');

      // Step through Worker -> mirrors stepCount back into main-thread activeSim
      view.stepNBody(30 * 86400);
      const ws1 = view.getWorkerState();
      assert.equal(ws1.workerReady, true);
      assert.ok(ws1.activeSim.stepCount > 0, 'Main-thread activeSim must stay synchronized with Worker snapshots');
      const countAtMirror = ws1.activeSim.stepCount;
      assert.ok(tfEl.querySelector('#tf-nbody-metrics').textContent.includes('∫(dτ−dt)='));

      // Simulate mid-run Worker crash -> main-thread resumes from countAtMirror cleanly!
      MockWorker.postedMessages.length = 0;
      const onErr = tfEl.querySelector('#tf-canvas');
      assert.ok(onErr);
      view.getRenderer(); // smoke access
      // Trigger worker error handler via Worker instance by stepping after terminating via global mock hook
      // Access active worker instance via a second step after simulating worker error:
      const prevWorkerCtor = globalThis.Worker;
      // Trigger onerror directly on all constructed mock workers isn't stored globally; wrap once:
      view.setSimMode('ephemeris');
      const spawnedWorkers = [];
      globalThis.Worker = class TrackedWorker extends MockWorker {
        constructor() {
          super();
          spawnedWorkers.push(this);
        }
      };
      tfEl.querySelector('[data-tfmode="nbody"]').click();
      assert.equal(spawnedWorkers.length, 1);
      view.stepNBody(10 * 86400);
      const syncedStepCount = view.getWorkerState().activeSim.stepCount;
      assert.ok(syncedStepCount > 0);
      assert.ok(countAtMirror > 0);

      // Fire fatal Worker onerror mid-run
      spawnedWorkers[0].onerror(new Error('Simulated mobile worker OOM'));
      assert.equal(view.getWorkerState().workerReady, false);

      // Next step executes synchronously on main thread CONTINUING from syncedStepCount!
      view.stepNBody(5 * 86400);
      assert.ok(view.getWorkerState().activeSim.stepCount > syncedStepCount);

      // Exceeding maxSubsteps triggers transparent throttling disclosure in HUD + metrics
      view.stepNBody(500 * 365.25 * 86400);
      assert.equal(view.getLastStepStats().throttled, true);
      assert.ok(view.getLastStepStats().achievedRatio < 1);
      assert.ok(tfEl.querySelector('#tf-regime-pill').textContent.includes('% speed'));
      assert.ok(tfEl.querySelector('#tf-nbody-metrics').textContent.includes('Capped at'));

      // Switching frame origin (Helio -> SSB) flushes incompatible orbital trails
      assert.ok(view.getTrailStats().totalPoints > 0);
      tfEl.querySelector('#tf-origin-ssb').click();
      // Only fresh single SSB point recorded, old multi-step helio points flushed
      assert.ok(view.getTrailStats().totalPoints <= Object.keys(view.getNBodyState().bodies).length);

      // Switching to Experimental Sandbox hides static catalog orbit wireframes
      tfEl.querySelector('[data-tfmode="sandbox"]').click();
      assert.equal(view.getSimMode(), 'sandbox');
      assert.equal(tfEl.querySelector('#tf-regime-pill').textContent, 'Hypothetical Sandbox');

      // Direct renderer check: Sandbox / isHypothetical suppresses catalog orbit ellipse strokes
      const hostWrap = document.createElement('div');
      hostWrap.getBoundingClientRect = () => ({ width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600 });
      const testCanvas = document.createElement('canvas');
      hostWrap.appendChild(testCanvas);
      const rawCtx = testCanvas.getContext('2d');
      testCanvas.getContext = () => rawCtx;
      let strokeCount = 0;
      const origStroke = rawCtx.stroke.bind(rawCtx);
      rawCtx.stroke = (...args) => {
        strokeCount += 1;
        return origStroke(...args);
      };
      const renderer = createTimeflowRenderer(testCanvas, engine);
      renderer.resize();
      const epSnap = engine.ephemeris.getAllStatesAtEpoch({ jdInt: 2461000, dayFrac: 0.5 }, { frameOrigin: 'helio' }).value;
      renderer.setOptions({ orbits: true, trails: false, simMode: 'ephemeris', isHypothetical: false });
      strokeCount = 0;
      renderer.setSnapshot(epSnap);
      const ephemStrokes = strokeCount;
      strokeCount = 0;
      renderer.setOptions({ orbits: true, trails: false, simMode: 'sandbox', isHypothetical: true });
      const sandboxStrokes = strokeCount;
      assert.ok(ephemStrokes > sandboxStrokes + 10, `Expected Sandbox to suppress catalog orbits (${sandboxStrokes} vs ${ephemStrokes})`);
      renderer.destroy();

      globalThis.Worker = prevWorkerCtor;
      view.destroy();
    });
  } finally {
    globalThis.Worker = origWorker;
  }
});

test('Stage 5.1-2 v5.0.2 cross-file version & manual documentation parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50002, `Expected >= 5.0.2, got ${pkg.version}`);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`v${pkg.version}`));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`v${pkg.version}`));

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const text = JSON.stringify(tfChapter);
  assert.ok(text.includes('validityStatus'));
  assert.ok(text.includes('simMirror'));
  assert.ok(text.includes('requested-vs-achieved'));
  assert.ok(text.includes('throttling'));
  assert.ok(text.includes('∫(dτ − dt)'));
});
