import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  COSMOS_SUBTABS,
  buildCosmosIntentFromGravity,
  buildCosmosIntentFromObservatory,
  buildCosmosIntentFromTransit,
  cosmosIntentsEqual,
  normalizeCosmosHandoff,
  validateCosmosIntent,
} from '../core/cosmos-handoff.js';
import { createCosmosRenderer } from '../render/cosmos-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { buildCosmosCardSpec } from '../ui/cosmos-export.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 600, h = 340) {
  const texts = [];
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    setTransform() {},
    clearRect() {},
    fillRect() {},
    rect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    fillText(t) {
      texts.push(String(t));
    },
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    texts,
    parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
    getContext: () => ctx,
  };
}

test('cosmos-handoff validates keys, ranges, equality, and builders cleanly', () => {
  assert.equal(COSMOS_SUBTABS.length, 5);
  const obs = buildCosmosIntentFromObservatory({ galaxy: { name: 'GN-z11', redshift: 10.6 }, modelId: 'planck-2018', seq: 1 });
  validateCosmosIntent(obs);
  assert.equal(obs.targetSub, 'distances');
  assert.equal(obs.redshift, 10.6);
  assert.ok(cosmosIntentsEqual(obs, { ...obs }));
  assert.equal(cosmosIntentsEqual(obs, { ...obs, seq: 2 }), false);

  const gr = buildCosmosIntentFromGravity({ zSource: 2.0, zLens: 0.5, seq: 2 });
  assert.equal(normalizeCosmosHandoff(gr).redshift, 2.0);
  const tr = buildCosmosIntentFromTransit({ destLabel: 'Andromeda', seq: 3 });
  assert.equal(tr.targetSub, 'horizons');

  assert.throws(() => validateCosmosIntent({ seq: 1, sourceWorkspace: 'gravity', targetSub: 'distances', bad: 1 }));
  assert.throws(() => validateCosmosIntent({ seq: 1, sourceWorkspace: 'gravity', targetSub: 'distances', redshift: -1 }));
});

test('cosmology.js Stage B helpers: findTransitionRedshifts, densityHistory, photonFlightTrajectory & prose fixes', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const tr = eng.cosmology.findTransitionRedshifts('planck-2018').value;
  assert.ok(Math.abs(tr.zAcc - 0.631) < 0.01, `Expected zAcc ~0.631, got ${tr.zAcc}`);
  assert.ok(Math.abs(tr.zTurn - 1.59) < 0.05, `Expected zTurn ~1.59, got ${tr.zTurn}`);
  assert.ok(Math.abs(tr.dAMaxGly - 5.854) < 0.05);
  assert.ok(tr.zEqMR > 3000 && tr.zEqMR < 4000);
  assert.equal(tr.phantomRipTime_Gyr, null);

  const ph = eng.cosmology.findTransitionRedshifts({ H0_km_s_Mpc: 67.36, omegaM: 0.3153, omegaLambda: 0.6847, w0: -1.3, enforceFlatness: true }).value;
  assert.ok(Number.isFinite(ph.phantomRipTime_Gyr) && ph.phantomRipTime_Gyr > 10);

  const dh = eng.cosmology.densityHistory('planck-2018', { aMin: 1e-4, aMax: 2.0, steps: 20 }).value.points;
  for (const pt of dh) {
    assert.ok(Math.abs(pt.omegaR + pt.omegaM + pt.omegaLambda + pt.omegaK - 1) < 1e-11);
  }

  const traj = eng.cosmology.photonFlightTrajectory(3.0, 'planck-2018', 24);
  assert.equal(traj.length, 25);
  assert.equal(traj[0].chiNorm, 1);
  assert.equal(traj[traj.length - 1].chiNorm, 0);
  for (let i = 1; i < traj.length; i += 1) {
    assert.ok(traj[i].chiNorm <= traj[i - 1].chiNorm + 1e-12);
    assert.ok(traj[i].a >= traj[i - 1].a);
  }

  // Preset prose fixes verified
  const radNote = eng.cosmology.getPreset('radiation-only').note;
  assert.ok(!radNote.includes('2*R_H') && radNote.includes('D_ph = R_H'));
  const presentSum = eng.cosmology.milestones.find((m) => m.id === 'present').summary;
  assert.ok(presentSum.includes('16.69'));
});

test('cosmos-canvas runs in bare Node (DPR guard), renders geodesic clamp note & exposes destroy()', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const c = makeStubCanvas(600, 340);
  const renderer = createCosmosRenderer(c, eng.cosmology);
  renderer.resize();
  const traj = eng.cosmology.photonFlightTrajectory(10.6, 'planck-2018', 16);
  renderer.setState({ mode: 'grid', zTarget: 10.6, progress: 0.4, photonTraj: traj });
  assert.ok(c.texts.some((t) => t.includes('clamped a_min')));
  assert.ok(c.texts.some((t) => t.includes('Observable ≠ entire universe')));
  renderer.destroy();
});

test('cosmos-export generates context-aware card specs across all 5 sub-tabs', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const p = eng.cosmology.normalizeCosmologyParams('planck-2018');
  const hub = eng.cosmology.hubbleAtRedshift(1, p).value;
  const dist = eng.cosmology.cosmologicalDistances(1, p).value;
  const hor = eng.cosmology.cosmicAgeAndHorizons(1, p).value;
  const cmp = eng.cosmology.compareCosmologies('planck-2018', 'shoes-2022', { z: 1 }).value;
  const ms = eng.cosmology.milestones[2];
  const msHub = eng.cosmology.hubbleAtRedshift(ms.redshift, p).value;
  const msHor = eng.cosmology.cosmicAgeAndHorizons(ms.redshift, p).value;
  for (const args of [
    { activeSub: 'expansion', presetObj: p, z: 1, hub, dist },
    { activeSub: 'distances', presetObj: p, z: 1, dist },
    { activeSub: 'horizons', presetObj: p, z: 1, hor },
    { activeSub: 'timeline', presetObj: p, z: 1, milestone: ms, msHub, msHor },
    { activeSub: 'compare', presetObj: p, z: 1, cmp },
  ]) {
    const spec = buildCosmosCardSpec(args);
    assert.ok(spec.title && spec.filename.endsWith('.png') && spec.rows.length === 4);
  }
});

test('Cosmos Stage B: zero core quadratures on progress scrub, z=0 pill, extended z, cosmosIntent banner & destroy()', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const inspector = createInspectorController(
      document.createElement('dialog'),
      document.createElement('h2'),
      document.createElement('div'),
      document.createElement('button'),
      engine.accuracy,
    );
    const el = document.createElement('section');
    document.body.appendChild(el);
    const handle = mountCosmosView(el, { engine, inspector, toast, exportDialog: null });

    const beforeScrub = handle.getEvalStats().coreEvals;
    const prog = el.querySelector('#cos-prog');
    for (const v of ['10', '35', '60', '85']) {
      prog.value = v;
      prog.dispatchEvent({ type: 'input' });
    }
    assert.equal(handle.getEvalStats().coreEvals, beforeScrub, 'Progress scrub MUST perform 0 core quadratures!');
    assert.equal(el.querySelectorAll('#cos-exp-omega-bar .cos-omega-seg').length, 4);

    // z = 0 quick pill & extended z mode
    el.querySelector('#cos-z-zero-pill').click();
    assert.equal(engine.bus.getSnapshot().cosmoRedshift, 0);
    const extChk = el.querySelector('#cos-z-ext');
    extChk.checked = true;
    extChk.dispatchEvent({ type: 'change' });
    const zs = el.querySelector('#cos-z-slider');
    zs.value = '1000';
    zs.dispatchEvent({ type: 'input' });
    assert.ok(engine.bus.getSnapshot().cosmoRedshift > 1000);

    // Incoming cosmosIntent banner & routing
    engine.bus.publish({
      cosmosIntent: buildCosmosIntentFromObservatory({ galaxy: { name: 'GN-z11', redshift: 10.6 }, modelId: 'planck-2018', seq: 42 }),
    });
    assert.equal(el.querySelector('#cos-panel-distances').style.display, 'flex');
    assert.equal(el.querySelector('#cos-handoff-banner').style.display, 'flex');
    el.querySelector('#cos-banner-dismiss').click();
    assert.equal(el.querySelector('#cos-handoff-banner').style.display, 'none');

    // Clean teardown
    handle.onHide();
    handle.destroy();
    engine.bus.publish({ cosmoRedshift: 2.0 });
  });
});
