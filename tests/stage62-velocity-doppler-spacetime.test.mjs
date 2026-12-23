import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createDopplerRenderer } from '../render/doppler-canvas.js';
import { createBoostRenderer, projectEventOntoPrimedAxes } from '../render/boost-canvas.js';
import { createAndromedaRenderer } from '../render/andromeda-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVelocityView } from '../ui/velocity-view.js';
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
    globalAlpha: 1,
  };
  return {
    width: 0,
    height: 0,
    parentElement: { getBoundingClientRect: () => ({ width, height }) },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    _texts: texts,
  };
}

test('sr.dopplerAtAngle is cancellation-free at eta=15 and separates theta_emit=90 vs theta_obs=90', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // At beta = 0.6 (gamma = 1.25): theta_emit=90 blueshifts to 532/1.25 = 425.6 nm;
  // theta_obs=90 redshifts to 532*1.25 = 665.0 nm!
  const d60 = engine.sr.dopplerAtAngle({ eta: Math.atanh(0.6), thetaEmitDeg: 90, restWavelength_nm: 532 }).value;
  assert.ok(Math.abs(d60.dopplerFactor - 1.25) < 1e-12);
  assert.ok(Math.abs(d60.source90Wavelength_nm - 425.6) < 1e-9);
  assert.ok(Math.abs(d60.obs90Wavelength_nm - 665.0) < 1e-9);
  assert.ok(Math.abs(d60.observedAngleDeg - 53.13010235415598) < 1e-8);

  // Ultra-relativistic receding (eta=15, theta_emit=180 deg) never cancels to 0 or NaN
  const d15 = engine.sr.dopplerAtAngle({ eta: 15, thetaEmitDeg: 180, restWavelength_nm: 532 }).value;
  assert.ok(Number.isFinite(d15.dopplerFactor) && d15.dopplerFactor > 0);
  assert.ok(Math.abs(d15.dopplerFactor - Math.exp(-15)) / Math.exp(-15) < 1e-12);
  assert.ok(Math.abs(d15.observedWavelength_nm - 532 * Math.exp(15)) / (532 * Math.exp(15)) < 1e-12);

  // Guards
  assert.throws(() => engine.sr.dopplerAtAngle({ eta: 0.5, thetaEmitDeg: -1, restWavelength_nm: 532 }));
  assert.throws(() => engine.sr.dopplerAtAngle({ eta: 0.5, thetaEmitDeg: 181, restWavelength_nm: 532 }));
  assert.throws(() => engine.sr.dopplerAtAngle({ eta: 0.5, thetaEmitDeg: 90, restWavelength_nm: 0 }));
});

test('projectEventOntoPrimedAxes fixes ct-prime projection bug cleanly', () => {
  // At beta = 0.8, event (1.2, 0.6):
  // Legacy bug plotted (0, -0.360) on unprimed ct axis.
  // True intersection with ct' axis (x = beta*ct) is (-0.800, -1.000), t' = -0.600!
  const p = projectEventOntoPrimedAxes(1.2, 0.6, 0.8);
  assert.ok(Math.abs(p.onTPrime.x - (-0.8)) < 1e-12);
  assert.ok(Math.abs(p.onTPrime.ct - (-1.0)) < 1e-12);
  assert.ok(Math.abs(p.tPrime - (-0.6)) < 1e-12);
  // Check point truly lies on ct' line (x = beta * ct)
  assert.ok(Math.abs(p.onTPrime.x - 0.8 * p.onTPrime.ct) < 1e-12);
  // Check point on x' truly lies on x' line (ct = beta * x)
  assert.ok(Math.abs(p.onXPrime.ct - 0.8 * p.onXPrime.x) < 1e-12);
});

test('Doppler, Boost, and Andromeda renderers run cleanly in bare Node with destroy()', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  const dopCanvas = makeStubCanvas(460, 310);
  const dop = createDopplerRenderer(dopCanvas);
  dop.resize();
  dop.setState({ eta: Math.atanh(0.6), beta: 0.6, gamma: 1.25, thetaEmitDeg: 90, observedAngleDeg: 53.13, dopplerFactor: 1.25 });
  assert.ok(dopCanvas._texts.some((t) => t.includes('DOPPLER & ABERRATION')));
  assert.ok(dopCanvas._texts.some((t) => t.includes('emit90°')));
  assert.ok(dopCanvas._texts.some((t) => t.includes('obs90°')));
  dop.destroy();

  const bCanvas = makeStubCanvas(460, 290);
  const br = createBoostRenderer(bCanvas);
  br.resize();
  br.setState({
    beta: Math.tanh(5),
    eta: 5,
    signedEta: 5,
    viewFrame: 'moving',
    boostGrid: engine.sr.minkowskiBoostGrid(5).value,
    eventNormX: 0.8,
    eventNormT: 0.4,
    classification: 'SPACELIKE',
    pinnedEvents: [{ label: 'B', x: -0.3, ct: 0.2, classification: 'SPACELIKE' }],
  });
  assert.ok(bCanvas._texts.some((t) => t.includes('Axes capped |η|=3.0')));
  assert.ok(bCanvas._texts.some((t) => t.includes("S' UPRIGHT")));
  br.destroy();

  const aCanvas = makeStubCanvas(460, 260);
  const ar = createAndromedaRenderer(aCanvas);
  ar.resize();
  ar.destroy();
});

test('mountVelocityView Stage C: Doppler canvas, drag locks, signed boost, S-prime upright & pinned events', async () => {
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

    // Doppler tab mounts live canvas + drag lock toggle + theta_emit vs theta_obs labels
    panel.querySelector('[data-vsub="doppler"]').click();
    assert.ok(panel.querySelector('#doppler-canvas'));
    panel.querySelector('#vel-dop-lock').click();
    assert.ok(panel.querySelector('#vel-doppler-stage').className.includes('drag-locked'));
    assert.ok(panel.querySelector('#vel-spec-swatches').textContent.includes('Source θ_emit=90°'));
    assert.ok(panel.querySelector('#vel-spec-swatches').textContent.includes('Observer θ_obs=90°'));

    // Spacetime tab: drag lock, signed boost (-beta), S' upright, Pin/Clear events
    panel.querySelector('[data-vsub="spacetime"]').click();
    panel.querySelector('#vel-boost-lock').click();
    assert.ok(panel.querySelector('#vel-boost-stage').className.includes('drag-locked'));

    panel.querySelector('[data-beta="0.5"]').click();
    panel.querySelector('#vel-boost-dir-neg').click();
    assert.ok(panel.querySelector('#vel-boost-dir-neg').className.includes('active'));
    // Transit bus rapidity remains non-negative magnitude!
    assert.ok(engine.bus.getSnapshot().rapidity > 0);

    panel.querySelector('#vel-boost-view-mov').click();
    assert.ok(panel.querySelector('#vel-boost-view-mov').className.includes('active'));

    panel.querySelector('#vel-boost-pin').click();
    assert.equal(panel.querySelector('#vel-pin-summary').style.display, 'block');
    assert.ok(panel.querySelector('#vel-pin-summary').textContent.includes('B↔A'));

    panel.querySelector('#vel-boost-clear').click();
    assert.equal(panel.querySelector('#vel-pin-summary').style.display, 'none');

    handle.destroy();
  });
});
