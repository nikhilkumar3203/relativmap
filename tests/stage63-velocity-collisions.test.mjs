import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCollisionRenderer } from '../render/collision-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { buildVelocityCardSpec } from '../ui/velocity-export.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(width = 480, height = 300) {
  const texts = [];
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
    fillText(t) { texts.push(String(t)); },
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
    _texts: texts,
  };
}

test('sr.relativisticCollision1D matches exact sticky mass creation, elastic bounce, COM p=0 & extreme eta conservation', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // 1. Equal 1 kg head-on inelastic at ±0.8c -> M_inv = 10/3 kg, ΔM = 4/3 kg!
  const sticky = engine.sr.relativisticCollision1D({
    mA_kg: 1, etaA: Math.atanh(0.8), mB_kg: 1, etaB: -Math.atanh(0.8), elasticity: 0,
  }).value;
  assert.equal(sticky.willCollide, true);
  assert.ok(Math.abs(sticky.mInv_kg - 10 / 3) < 1e-12);
  assert.ok(Math.abs(sticky.deltaMass_kg - 4 / 3) < 1e-12);
  assert.ok(Math.abs(sticky.betaCom) < 1e-14);
  assert.ok(sticky.labFrame.energyResidualRel < 1e-12);
  assert.ok(sticky.labFrame.momentumResidualRel < 1e-12);
  assert.ok(sticky.comFrame.invMassResidualRel < 1e-12);

  // 2. Asymmetric heavy vs light elastic bounce
  const asym = engine.sr.relativisticCollision1D({
    mA_kg: 10, etaA: Math.atanh(0.6), mB_kg: 1, etaB: -Math.atanh(0.9), elasticity: 1,
  }).value;
  assert.equal(asym.deltaMass_kg, 0);
  assert.ok(asym.labFrame.energyResidualRel < 1e-12);
  assert.ok(asym.labFrame.momentumResidualRel < 1e-12);
  assert.ok(asym.labFrame.invMassResidualRel < 1e-12);
  assert.ok(Math.abs(asym.comFrame.before.totalMomentum_kgms) / (asym.comFrame.before.totalEnergy_J / engine.constants.c.value) < 1e-12);

  // 3. Extreme ultra-relativistic (eta = ±10) — zero overflow/cancellation!
  const ext = engine.sr.relativisticCollision1D({
    mA_kg: 2, etaA: 10, mB_kg: 1, etaB: -10, elasticity: 1,
  }).value;
  assert.ok(Number.isFinite(ext.mInv_kg) && ext.mInv_kg > 1e4);
  assert.ok(ext.labFrame.energyResidualRel < 1e-12);
  assert.ok(ext.comFrame.energyResidualRel < 1e-12);

  // 4. Same-direction extreme (etaA = 10, etaB = 9.9) — invariant mass stays exact!
  const sameDir = engine.sr.relativisticCollision1D({
    mA_kg: 1, etaA: 10, mB_kg: 1, etaB: 9.9, elasticity: 0,
  }).value;
  const expectedM = Math.sqrt(2 + 2 * Math.cosh(0.1));
  assert.ok(Math.abs(sameDir.mInv_kg - expectedM) < 1e-12);
  assert.ok(Math.abs(sameDir.etaCom - 9.95) < 1e-12);

  // 5. Non-colliding guard (v_A <= v_B)
  const noHit = engine.sr.relativisticCollision1D({
    mA_kg: 1, etaA: -0.2, mB_kg: 1, etaB: 0.5, elasticity: 0,
  }).value;
  assert.equal(noHit.willCollide, false);
  assert.equal(noHit.deltaMass_kg, 0);

  // 6. Validation guards
  assert.throws(() => engine.sr.relativisticCollision1D({ mA_kg: 0, etaA: 0.5, mB_kg: 1, etaB: -0.5, elasticity: 0 }));
  assert.throws(() => engine.sr.relativisticCollision1D({ mA_kg: 1, etaA: 0.5, mB_kg: 1, etaB: -0.5, elasticity: 0.5 }));
});

test('collision-canvas runs safely in bare Node with zero idle rAF and destroy()', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const r = engine.sr.relativisticCollision1D({
    mA_kg: 1, etaA: Math.atanh(0.8), mB_kg: 1, etaB: -Math.atanh(0.8), elasticity: 0,
  }).value;
  const canvas = makeStubCanvas(480, 300);
  const cr = createCollisionRenderer(canvas);
  cr.resize();
  cr.setState({ result: r, frame: 'com' });
  assert.equal(cr.isRunning(), false);
  assert.ok(canvas._texts.some((t) => t.includes('COM FRAME')));
  assert.ok(canvas._texts.some((t) => t.includes('ΔM = +1.3333 kg')));
  cr.setProgress(0.8);
  assert.ok(canvas._texts.some((t) => t.includes('A+B (3.33 kg)')));
  cr.destroy();
});

test('mountVelocityView Stage D: Collisions presets, COM frame, elastic toggle & card export', async () => {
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

    panel.querySelector('[data-vsub="collisions"]').click();
    assert.ok(panel.querySelector('#collision-canvas'));
    assert.ok(panel.querySelector('#vel-col-preview').textContent.includes('3.3333 kg'));
    assert.ok(panel.querySelector('#vel-col-preview').textContent.includes('+1.3333 kg'));

    panel.querySelector('[data-cpre="asymmetric"]').click();
    assert.equal(panel.querySelector('#vel-col-ma').value, '10');
    assert.ok(panel.querySelector('#vel-col-preview').textContent.includes('0 kg'));

    panel.querySelector('#vel-col-frame-com').click();
    assert.ok(panel.querySelector('#vel-col-frame-com').className.includes('active'));

    const card = buildVelocityCardSpec({
      activeSubTab: 'collisions',
      engine,
      eta: 0.5,
      collisionInfo: engine.sr.relativisticCollision1D({ mA_kg: 1, etaA: Math.atanh(0.8), mB_kg: 1, etaB: -Math.atanh(0.8), elasticity: 0 }).value,
      collisionFrame: 'com',
    });
    assert.equal(card.title, 'Inelastic Sticky Collision');
    assert.ok(card.rows[1].value.includes('1.3333 kg'));

    handle.onHide();
    handle.destroy();
  });
});
