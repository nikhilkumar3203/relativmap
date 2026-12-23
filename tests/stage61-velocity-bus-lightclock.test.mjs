import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  VELOCITY_SUBTABS,
  validateVelocityIntent,
  velocityIntentsEqual,
  normalizeVelocityHandoff,
  buildVelocityIntentFromCosmos,
  buildVelocityIntentFromTimeflow,
  buildVelocityIntentFromObservatory,
  buildVelocityIntentFromAtlas,
  buildVelocityIntentFromGravity,
  resolveLegacyVelocityPatch,
} from '../core/velocity-handoff.js';
import { createLightClockRenderer } from '../render/light-clock-canvas.js';
import { createVelocityRenderer } from '../render/velocity-canvas.js';
import { createTerrellRenderer } from '../render/terrell-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { buildVelocityCardSpec } from '../ui/velocity-export.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(width = 480, height = 280) {
  const calls = [];
  const ctx = {
    setTransform() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    fillRect() {},
    strokeRect() {},
    setLineDash() {},
    fillText(text) { calls.push(String(text)); },
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
  };
  return {
    width: 0,
    height: 0,
    parentElement: { getBoundingClientRect: () => ({ width, height }) },
    getContext: () => ctx,
    _texts: calls,
  };
}

test('velocity-handoff validates strict keys, ranges, equality, and all 5 builders', () => {
  const cos = buildVelocityIntentFromCosmos({ z: 1.5, naiveBeta: 0.724138, modelId: 'planck-2018' });
  assert.equal(cos.targetSub, 'doppler');
  assert.equal(cos.mechanismTag, 'COSMO_EXPANSION_CONTRAST');
  validateVelocityIntent(cos);

  const tf = buildVelocityIntentFromTimeflow({
    bodyMeta: { id: 'mercury', name: 'Mercury' },
    speed_ms: 47870,
  });
  assert.equal(tf.targetSub, 'motion');
  assert.equal(tf.mechanismTag, 'ORBITAL_SPEED');
  assert.ok(tf.rapidity > 1e-4 && tf.rapidity < 2e-4);

  const obsGal = buildVelocityIntentFromObservatory({
    galaxy: { id: 'm87-galaxy', name: 'M87', redshift: 0.00428 },
  });
  assert.equal(obsGal.targetSub, 'doppler');
  assert.equal(obsGal.mechanismTag, 'SR_DOPPLER');

  const obsCos = buildVelocityIntentFromObservatory({
    galaxy: { id: 'gn-z11', name: 'GN-z11', redshift: 10.6 },
  });
  assert.equal(obsCos.mechanismTag, 'COSMO_EXPANSION_CONTRAST');
  assert.equal(obsCos.restWavelength_nm, 121.6);

  const atl = buildVelocityIntentFromAtlas({ distance_m: 12661540, label: 'Jamshedpur -> NYC' });
  assert.equal(atl.subMode, 'MEASUREMENT');

  const grav = buildVelocityIntentFromGravity({ rapidity: Math.atanh(0.994), label: 'Muon 0.994c' });
  assert.equal(grav.mechanismTag, 'GRAV_MUON');

  assert.equal(velocityIntentsEqual(cos, { ...cos }), true);
  assert.equal(velocityIntentsEqual(cos, { ...cos, seq: cos.seq + 1 }), false);
  assert.equal(normalizeVelocityHandoff(obsCos).direction, 1);
  assert.equal(normalizeVelocityHandoff({ ...obsGal, rapidity: -0.01 }).direction, -1);

  assert.throws(() => validateVelocityIntent({ ...cos, bogusKey: 1 }));
  assert.throws(() => validateVelocityIntent({ ...cos, rapidity: 16 }));
  assert.throws(() => validateVelocityIntent({ ...cos, targetSub: 'unknown' }));
  assert.throws(() => validateVelocityIntent({ ...cos, thetaEmitDeg: 190 }));
  assert.throws(() => validateVelocityIntent({ ...cos, restWavelength_nm: -5 }));

  const leg = resolveLegacyVelocityPatch({ activeWorkspace: 'velocity', rapidity: 0.5 }, {});
  assert.equal(leg.mechanismTag, 'COSMO_EXPANSION_CONTRAST');
  assert.equal(resolveLegacyVelocityPatch({ activeWorkspace: 'velocity', velocityIntent: cos }, {}), null);
});

test('velocityIntent works cleanly on Experiment Bus with dedup and clone isolation', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  let events = 0;
  const unsub = engine.bus.subscribe(() => { events += 1; });

  const intent = buildVelocityIntentFromCosmos({ z: 2.0, naiveBeta: 0.8 });
  engine.bus.publish({ velocityIntent: intent });
  assert.equal(events, 1);
  // Same intent dedupes
  engine.bus.publish({ velocityIntent: { ...intent } });
  assert.equal(events, 1);
  // External mutation does not corrupt stored intent
  intent.contextLabel = 'MUTATED';
  assert.ok(engine.bus.getSnapshot().velocityIntent.contextLabel.includes('Cosmos FLRW Contrast'));

  assert.throws(() => engine.bus.publish({ velocityIntent: { seq: 0, sourceWorkspace: 'cosmos', targetSub: 'doppler' } }));
  unsub();
});

test('sr.velocityAdditionRapidity and sr.lightClockProfile stay cancellation-free and exact', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const cancel = engine.sr.velocityAdditionRapidity(10, -10).value;
  assert.equal(cancel.etaW, 0);
  assert.equal(cancel.beta, 0);
  assert.equal(cancel.oneMinusAbsBeta, 1);

  const high = engine.sr.velocityAdditionRapidity(12, -11.5).value;
  assert.ok(Math.abs(high.etaW - 0.5) < 1e-14);
  assert.ok(Math.abs(high.beta - Math.tanh(0.5)) < 1e-14);
  assert.ok(Math.abs(high.oneMinusAbsBeta - (1 - Math.tanh(0.5))) < 1e-14);
  assert.throws(() => engine.sr.velocityAdditionRapidity(21, 0));

  for (const beta of [0, 0.6, 0.994, 0.999999]) {
    const lc = engine.sr.lightClockProfile({ height_m: 100, beta }).value;
    const gamma = Math.cosh(Math.atanh(beta));
    assert.ok(Math.abs(lc.coordTick_s / lc.tau0_s - gamma) < 1e-12);
    assert.ok(lc.pythResidual_m < 1e-11 * lc.diagLeg_m);
  }
  const lc60 = engine.sr.lightClockProfile({ height_m: 1, beta: 0.6 }).value;
  assert.ok(Math.abs(lc60.gamma - 1.25) < 1e-12);
  assert.ok(Math.abs(lc60.diagLeg_m - 1.25) < 1e-12);
  assert.ok(Math.abs(lc60.mirrorShift_m - 1.5) < 1e-12);
  assert.throws(() => engine.sr.lightClockProfile({ height_m: 0, beta: 0.5 }));
  assert.throws(() => engine.sr.lightClockProfile({ height_m: 1, beta: 1.0 }));
});

test('Velocity Stage B renderers run safely in bare Node (zero idle rAF, gamma>200, Terrell clamp)', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // 1. Light clock renderer
  const lcCanvas = makeStubCanvas(480, 280);
  const lc = createLightClockRenderer(lcCanvas);
  lc.resize();
  assert.equal(lc.isRunning(), false);
  assert.ok(lcCanvas._texts.some((t) => t.includes('LIGHT CLOCK LAB')));
  assert.ok(lcCanvas._texts.some((t) => t.includes('EDUCATIONAL_VISUAL')));
  lc.stepOneTick();
  assert.equal(lc.isRunning(), false);
  assert.ok(lcCanvas._texts.some((t) => t.includes('ticks: 1')));
  lc.reset();
  lc.destroy();

  // 2. Velocity renderer handles gamma > 200 without pinning flat on beta axis
  const vCanvas = makeStubCanvas(460, 260);
  const vr = createVelocityRenderer(vCanvas);
  vr.resize();
  vr.setState({ beta: Math.tanh(8), gamma: Math.cosh(8), eta: 8, framePerspective: 'ship' });
  assert.ok(vCanvas._texts.some((t) => t.includes('SHIP FRAME')));
  assert.ok(vCanvas._texts.some((t) => t.includes('rapidity η')));
  vr.destroy();

  // 3. Terrell renderer uses precomputed meshes, overlayMode, and discloses beta clamp
  const tCanvas = makeStubCanvas(460, 260);
  const tr = createTerrellRenderer(tCanvas, engine.terrell);
  const optRes = engine.terrell.projectMesh({ shape: 'cube', beta: 0.985, mode: 'OPTICAL', cameraDist: 22 });
  const measRes = engine.terrell.projectMesh({ shape: 'cube', beta: 0.985, mode: 'MEASUREMENT', cameraDist: 22 });
  tr.resize();
  tr.setState({ shape: 'cube', beta: 0.994, overlayMode: true, optRes, measRes });
  assert.ok(tCanvas._texts.some((t) => t.includes('OVERLAY')));
  assert.ok(tCanvas._texts.some((t) => t.includes('β clamped ≤ 0.985')));
  tr.destroy();
});

test('velocity-export produces context-aware card specs including Minkowski Boost and Light Clock', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const boostCard = buildVelocityCardSpec({
    activeSubTab: 'spacetime',
    spacetimeMode: 'boost',
    engine,
    eta: Math.atanh(0.8),
    causalInfo: { classification: 'SPACELIKE', dtPrime_s: -0.02, orderReversed: true },
  });
  assert.equal(boostCard.title, 'Minkowski Boost & Causality');
  assert.equal(boostCard.filename, 'relativmap-minkowski-boost.png');

  const lcCard = buildVelocityCardSpec({ activeSubTab: 'lightclock', engine, eta: Math.atanh(0.6) });
  assert.equal(lcCard.title, 'Relativistic Light Clock Lab');

  const dopCard = buildVelocityCardSpec({ activeSubTab: 'doppler', engine, eta: Math.atanh(0.6), restWavelength_nm: 656.3, beamAngleDeg: 90 });
  assert.equal(dopCard.title, 'Relativistic Doppler & Beaming');

  const colCard = buildVelocityCardSpec({ activeSubTab: 'collisions', engine, eta: Math.atanh(0.8), mass_kg: 1 });
  assert.equal(colCard.title, 'Relativistic 4-Momentum');
});

test('mountVelocityView renders 5 sub-tabs, honest walking readout, Light Clock, Gravity handoff & teardown', async () => {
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
    const panel = document.createElement('section');
    document.body.appendChild(panel);
    const handle = mountVelocityView(panel, { engine, inspector, toast, exportDialog: null });

    // Exactly 5 sub-tabs matching approved layout
    const tabs = Array.from(panel.querySelectorAll('[data-vsub]')).map((b) => b.dataset.vsub);
    assert.deepEqual(tabs, [...VELOCITY_SUBTABS]);

    // Honest walking speed readout
    panel.querySelector('[data-walk]').click();
    assert.ok(panel.querySelector('#vel-speed-readout').textContent.includes('1.40 m/s'));

    // Frame symmetry toggle inside Motion
    panel.querySelector('#vel-frame-ship').click();
    assert.ok(panel.querySelector('#vel-mode-callout').textContent.includes('Ship Frame'));

    // Terrell overlay sits inside Motion alongside Ruler-Frame
    panel.querySelector('#vel-mode-opt').click();
    assert.equal(panel.querySelector('#v-panel-motion').style.display, 'flex');
    assert.equal(panel.querySelector('#vel-opt-stage').style.display, 'block');
    panel.querySelector('#vel-terrell-overlay').click();
    assert.ok(panel.querySelector('#vel-terrell-overlay').className.includes('active'));

    // Light Clock sub-tab switches cleanly and stays idle until started
    panel.querySelector('[data-vsub="lightclock"]').click();
    assert.equal(panel.querySelector('#v-panel-lightclock').style.display, 'flex');
    assert.ok(panel.querySelector('#vel-lc-metrics').textContent.includes('Proper Tick'));
    handle.onHide();

    // Outbound Gravity muon handoff uses existing gravityIntent contract
    panel.querySelector('#vel-send-gravity-muon').click();
    const gravSnap = engine.bus.getSnapshot();
    assert.equal(gravSnap.activeWorkspace, 'gravity');
    assert.equal(gravSnap.gravityIntent?.targetSub, 'muons');
    assert.equal(gravSnap.gravityIntent?.sourceWorkspace, 'velocity');

    // Inbound Cosmos velocityIntent routes to Doppler with mechanism contrast banner
    const cosIntent = buildVelocityIntentFromCosmos({ z: 1.0, naiveBeta: 0.6, modelId: 'planck-2018' });
    engine.bus.publish({ activeWorkspace: 'velocity', velocityIntent: cosIntent });
    assert.equal(panel.querySelector('#v-panel-doppler').style.display, 'flex');
    assert.equal(panel.querySelector('#vel-scenario-banner').style.display, 'block');
    assert.ok(panel.querySelector('#vel-banner-body').textContent.includes('metric expansion'));

    // Teardown detaches bus listener safely
    handle.destroy();
    const before = panel.querySelector('#vel-speed-readout').textContent;
    engine.bus.publish({ rapidity: 2.5 });
    assert.equal(panel.querySelector('#vel-speed-readout').textContent, before);
  });
});

test('core/velocity-handoff.js stays free of forbidden DOM/Node tokens', () => {
  const src = fs.readFileSync(path.join(ROOT, 'core/velocity-handoff.js'), 'utf8');
  assert.doesNotMatch(src, /\b(window|document|navigator|localStorage|indexedDB|fetch\(|node:)/);
});
