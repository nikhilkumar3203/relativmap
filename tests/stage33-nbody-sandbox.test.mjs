import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = createRelativEngine(loadDataBundleFromDisk());

function eccentricityVector(r, v, mu) {
  const rMag = Math.hypot(r[0], r[1], r[2]);
  const vSq = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const rDotV = r[0] * v[0] + r[1] * v[1] + r[2] * v[2];
  const c1 = vSq - mu / rMag;
  return [
    (c1 * r[0] - rDotV * v[0]) / mu,
    (c1 * r[1] - rDotV * v[1]) / mu,
    (c1 * r[2] - rDotV * v[2]) / mu,
  ];
}

test('Stage TF-4 Trails circular ring buffer wraps at capacity, gates jitter, and preserves chronological order', () => {
  const auM = engine.constants.AU.value;
  const buf = engine.trails.createTrailBuffer(4);
  for (let i = 0; i < 6; i += 1) {
    assert.equal(buf.pushPoint('earth', [i * 1e10, 0, 0], 2460676.5 + i, 1e16), true);
  }
  const pts = buf.getOrderedPointsAU('earth', auM);
  assert.equal(pts.length, 4);
  assert.ok(Math.abs(pts[0][0] * auM - 2e10) < 1 && Math.abs(pts[3][0] * auM - 5e10) < 1);

  // Jitter below minStepSq is filtered out cleanly
  assert.equal(buf.pushPoint('earth', [5e10 + 100, 0, 0], 2460682.5, 1e16), false);
  assert.equal(buf.stats().totalPoints, 4);

  buf.clear();
  assert.equal(buf.stats().totalPoints, 0);
});

test('Stage TF-4 Symplectic N-Body conserves energy/angular momentum, reverses in time, and reproduces 1PN Mercury precession', () => {
  // 100 Mercury orbits (~8800 d) under Yoshida-4 vs Classical RK4 drift
  const simY4 = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460676.5, {
    integrator: 'yoshida4',
    include1PN: false,
    dt_s: 43200,
  });
  const stepChunk = 88 * 86400; // 1 Mercury orbit per chunk * 100 = 8800 d
  for (let c = 0; c < 100; c += 1) {
    engine.nbody.stepSimulation(simY4, stepChunk, { maxSubsteps: 1000 });
  }
  const snapY4 = engine.nbody.getSnapshot(simY4);
  assert.ok(snapY4.value.energyDriftRel < 1e-8, `Yoshida4 dE/E0 too large: ${snapY4.value.energyDriftRel}`);
  assert.ok(snapY4.value.angularMomDriftRel < 1e-12, `Yoshida4 dL/L0 too large: ${snapY4.value.angularMomDriftRel}`);
  assert.equal(snapY4.tier, engine.accuracy.ACCURACY_TIERS.NUMERICAL_SIM);

  const simRK4 = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460676.5, {
    integrator: 'rk4',
    include1PN: false,
    dt_s: 259200,
  });
  for (let c = 0; c < 100; c += 1) {
    engine.nbody.stepSimulation(simRK4, stepChunk, { maxSubsteps: 1000 });
  }
  const snapRK4 = engine.nbody.getSnapshot(simRK4);
  assert.ok(snapRK4.value.energyDriftRel > snapY4.value.energyDriftRel * 100, 'Classical RK4 exhibits secular drift contrast');

  // Symplectic time reversibility: 5 years forward then backward
  const simRev = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460676.5, {
    integrator: 'yoshida4',
    include1PN: false,
    dt_s: 43200,
  });
  const m0 = [...engine.nbody.getSnapshot(simRev).value.bodies.mercury.rVec];
  engine.nbody.stepSimulation(simRev, 5 * 365.25 * 86400, { maxSubsteps: 5000 });
  engine.nbody.stepSimulation(simRev, -5 * 365.25 * 86400, { maxSubsteps: 5000 });
  const mBack = engine.nbody.getSnapshot(simRev).value.bodies.mercury.rVec;
  const revErrM = Math.hypot(mBack[0] - m0[0], mBack[1] - m0[1], mBack[2] - m0[2]);
  assert.ok(revErrM < 1.0, `Time reversibility error exceeded 1 m: ${revErrM}`);

  // 1PN Solar GR excess perihelion precession on Inner Solar System (~42.98"/century)
  const simNewt = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460676.5, {
    integrator: 'yoshida4',
    include1PN: false,
    dt_s: 21600,
  });
  const sim1PN = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460676.5, {
    integrator: 'yoshida4',
    include1PN: true,
    dt_s: 21600,
  });
  for (let y = 0; y < 10; y += 1) {
    engine.nbody.stepSimulation(simNewt, 365.25 * 86400, { maxSubsteps: 5000 });
    engine.nbody.stepSimulation(sim1PN, 365.25 * 86400, { maxSubsteps: 5000 });
  }
  const muSun = engine.constants.GM_sun.value;
  const mNewt = engine.nbody.getSnapshot(simNewt).value.bodies.mercury;
  const m1PN = engine.nbody.getSnapshot(sim1PN).value.bodies.mercury;
  const eN = eccentricityVector(mNewt.rVec, mNewt.vVec, muSun);
  const eG = eccentricityVector(m1PN.rVec, m1PN.vVec, muSun);
  let dPhi = Math.atan2(eG[1], eG[0]) - Math.atan2(eN[1], eN[0]);
  while (dPhi > Math.PI) dPhi -= Math.PI * 2;
  while (dPhi < -Math.PI) dPhi += Math.PI * 2;
  const rateArcsecCy = Math.abs(dPhi) * (180 / Math.PI) * 3600 * 10;
  assert.ok(Math.abs(rateArcsecCy - 42.98) < 1.5, `Expected ~42.98"/cy 1PN excess, got ${rateArcsecCy.toFixed(2)}"/cy`);
});

test('Stage TF-4 Sandbox mutator & all 5 N-Body presets preserve ScienceResult contracts', () => {
  for (const preset of engine.nbody.presets) {
    const sim = engine.nbody.createSimulationFromPreset(preset.id, 2460676.5);
    engine.nbody.stepSimulation(sim, preset.defaultDt_s * 5, { maxSubsteps: 64 });
    const snap = engine.nbody.getSnapshot(sim);
    assert.ok(snap.value.bodyCount >= 2 && snap.value.stepCount === 5);
  }

  const sandboxSim = engine.nbody.createSimulationFromPreset('giant-planets-5-2', 2460676.5, { isHypothetical: false });
  engine.nbody.mutateBodyState(sandboxSim, 'jupiter', { massMult: 10, speedMult: 1.15 });
  engine.nbody.addHypotheticalBody(sandboxSim, {
    id: 'rogue-alpha',
    name: 'Rogue Alpha',
    kind: 'planet',
    radius_m: 7e7,
    gm_m3s2: 2e18,
    colorHex: '#F43F5E',
    rVec: [3 * engine.constants.AU.value, 0, 0],
    vVec: [0, 18000, 0],
  });
  const snap = engine.nbody.getSnapshot(sandboxSim);
  assert.equal(snap.tier, engine.accuracy.ACCURACY_TIERS.HYPOTHETICAL);
  assert.ok(snap.value.bodies['rogue-alpha']);
});

test('Stage TF-4 Workspace UI switches modes, steps sync fallback, accumulates trails, mutates & spawns rogue planet in mock-dom', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    const view = mountTimeflowView(tfEl, { engine, inspector, toast, exportDialog: null });
    view.onShow();

    // Ephemeris mode initially hides N-body card
    assert.equal(view.getSimMode(), 'ephemeris');
    assert.equal(tfEl.querySelector('#tf-nbody-card').style.display, 'none');

    // Switch to Symplectic N-Body
    tfEl.querySelector('[data-tfmode="nbody"]').click();
    assert.equal(view.getSimMode(), 'nbody');
    assert.notEqual(tfEl.querySelector('#tf-nbody-card').style.display, 'none');
    assert.equal(tfEl.querySelector('#tf-sandbox-tools').style.display, 'none');
    assert.ok(tfEl.querySelector('#tf-regime-pill').textContent.includes('N-Body'));

    // Advance multiple chunks -> trails accumulate & conservation metrics populate
    for (let i = 0; i < 12; i += 1) {
      view.stepNBody(10 * 86400);
    }
    const nState = view.getNBodyState();
    assert.ok(nState.stepCount >= 120);
    // 1PN velocity-dependent terms cause tiny O(v^2/c^2 ~ 1e-8) Newtonian energy oscillation; check tight bound & exact ΔE/E0 in Newtonian mode
    assert.ok(nState.energyDriftRel < 1e-6, `Expected tight 1PN energy bound, got ${nState.energyDriftRel}`);
    assert.ok(view.getTrailStats().totalPoints > 10);
    assert.ok(tfEl.querySelector('#tf-nbody-metrics').textContent.includes('Energy Drift'));

    // Toggle 1PN GR off -> reset & step pure Newtonian -> verify <1e-9 conservation, then re-enable 1PN
    tfEl.querySelector('#tf-nbody-1pn').click();
    assert.equal(view.getNBodyState().include1PN, false);
    tfEl.querySelector('#tf-nbody-reset').click();
    for (let i = 0; i < 6; i += 1) view.stepNBody(15 * 86400);
    assert.ok(view.getNBodyState().energyDriftRel < 1e-9, `Expected Newtonian Yoshida-4 <1e-9 drift, got ${view.getNBodyState().energyDriftRel}`);
    tfEl.querySelector('#tf-nbody-1pn').click();
    assert.equal(view.getNBodyState().include1PN, true);

    // Switch to Experimental Sandbox -> mutate & spawn Rogue Planet
    tfEl.querySelector('[data-tfmode="sandbox"]').click();
    assert.equal(view.getSimMode(), 'sandbox');
    assert.notEqual(tfEl.querySelector('#tf-sandbox-tools').style.display, 'none');
    const beforeCount = view.getNBodyState().bodyCount;

    tfEl.querySelector('#tf-sb-vel-up').click();
    assert.ok(tfEl.querySelector('#tf-caveat-box').textContent.includes('HYPOTHETICAL'));

    tfEl.querySelector('#tf-sb-spawn').click();
    assert.equal(view.getNBodyState().bodyCount, beforeCount + 1);
    assert.ok(tfEl.querySelector('#tf-inspector-head').textContent.includes('Rogue Brown Dwarf #1'));

    // Clear trails & reset N-body
    tfEl.querySelector('#tf-clear-trails').click();
    assert.equal(view.getTrailStats().totalPoints, 0);
    tfEl.querySelector('#tf-nbody-reset').click();
    assert.equal(view.getNBodyState().bodyCount, beforeCount);

    // Switch back to Ephemeris cleanly
    tfEl.querySelector('[data-tfmode="ephemeris"]').click();
    assert.equal(view.getSimMode(), 'ephemeris');
    assert.equal(tfEl.querySelector('#tf-nbody-card').style.display, 'none');

    view.destroy();
  });
});

test('Stage TF-4 v4.4.0+ parity: 52+ benchmarks, 30+ formulas, Web Worker asset, precache & manual sync', () => {
  const report = engine.runBenchmarks();
  assert.ok(report.total >= 52 && report.allPassed === true, `Expected >=52 passing benchmarks, got ${report.total}/${report.passed}`);
  assert.ok(engine.formulas.list().length >= 30);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(semverToVersionCode(pkg.version) >= 40400);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
  for (const asset of ['./core/physics/trails.js', './core/physics/nbody.js', './workers/timeflow-worker.js']) {
    assert.ok(sw.includes(`'${asset}'`), `sw.js missing precache entry ${asset}`);
  }

  const workerSrc = fs.readFileSync(path.join(ROOT, 'workers/timeflow-worker.js'), 'utf8');
  assert.ok(workerSrc.includes('createNBodyModule') && workerSrc.includes('postMessage'));
  assert.ok(!/https?:\/\//i.test(workerSrc), 'Worker must contain zero external URLs');

  const tfChapterText = JSON.stringify(MANUAL_CHAPTERS.find((c) => c.id === 'timeflow'));
  assert.ok(tfChapterText.includes('Yoshida') && tfChapterText.includes('1PN') && tfChapterText.includes('Sandbox'));
});
