import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createExoDetectionRenderer } from '../render/exo-detection-canvas.js';
import { createObservatoryRenderer } from '../render/observatory-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 560, h = 240) {
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    setTransform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    rect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    stroke() {},
    fill() {},
    fillText() {},
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
    getContext: () => ctx,
  };
}

test('radialVelocitySemiAmplitude reproduces Earth-Sun wobble, face-on zero, eccentricity & null mass', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());

  const earth = eng.astrophysics.radialVelocitySemiAmplitude({
    starMass_solar: 1,
    planetMass_mearth: 1,
    period_days: 365.25636,
    eccentricity: 0,
    inclination_deg: 90,
  }).value;
  assert.equal(earth.available, true);
  assert.ok(Math.abs(earth.semiAmplitude_ms - 0.08945) < 0.0005, `Expected ~0.0895 m/s, got ${earth.semiAmplitude_ms}`);
  assert.equal(earth.samples.length, 96);

  const faceOn = eng.astrophysics.radialVelocitySemiAmplitude({
    starMass_solar: 1,
    planetMass_mearth: 1,
    period_days: 365.25636,
    eccentricity: 0,
    inclination_deg: 0,
  }).value;
  assert.equal(faceOn.semiAmplitude_ms, 0);

  const ecc = eng.astrophysics.radialVelocitySemiAmplitude({
    starMass_solar: 1,
    planetMass_mearth: 1,
    period_days: 365.25636,
    eccentricity: 0.6,
    inclination_deg: 90,
  }).value;
  assert.ok(Math.abs(ecc.semiAmplitude_ms / earth.semiAmplitude_ms - 1.25) < 1e-12);

  const missing = eng.astrophysics.radialVelocitySemiAmplitude({ starMass_solar: 0.5, planetMass_mearth: null, period_days: 120 }).value;
  assert.equal(missing.available, false);
  assert.equal(missing.semiAmplitude_ms, null);
});

test('transitLightCurveSamples hits exact uniform-disc depth at phase=0, flat 1.0 out of transit & guards miss/null', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const e = eng.astrophysics.getExoplanet('trappist-1-e');
  const lc = eng.astrophysics.transitLightCurveSamples({
    starRadius_solar: e.hostRadius_solar,
    planetRadius_rearth: e.planetRadius_rearth,
    impactParam: 0,
    points: 121,
  }).value;
  assert.equal(lc.available, true);
  assert.equal(lc.isTransiting, true);
  const expectedDepth = Math.pow((e.planetRadius_rearth * eng.constants.R_earth_mean.value) / (e.hostRadius_solar * eng.constants.R_sun.value), 2);
  assert.ok(Math.abs(lc.midTransitFlux - (1 - expectedDepth)) < 1e-12);
  assert.equal(lc.samples[0].flux, 1.0);
  assert.equal(lc.samples[lc.samples.length - 1].flux, 1.0);
  const mid = lc.samples.find((s) => Math.abs(s.phase) < 1e-9);
  assert.ok(Math.abs(mid.flux - (1 - expectedDepth)) < 1e-12);

  const miss = eng.astrophysics.transitLightCurveSamples({
    starRadius_solar: e.hostRadius_solar,
    planetRadius_rearth: e.planetRadius_rearth,
    impactParam: 1.4,
  }).value;
  assert.equal(miss.isTransiting, false);
  assert.ok(miss.samples.every((s) => s.flux === 1.0));

  const unmeasured = eng.astrophysics.transitLightCurveSamples({
    starRadius_solar: 1,
    planetRadius_rearth: null,
  }).value;
  assert.equal(unmeasured.available, false);
});

test('exo-detection-canvas and observatory-canvas exoplanet hit targets run safely in bare Node', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const p = eng.astrophysics.getExoplanet('trappist-1-e');
  const det = createExoDetectionRenderer(makeStubCanvas(480, 220));
  det.resize();
  const td = eng.astrophysics.transitLightCurveSamples({ starRadius_solar: p.hostRadius_solar, planetRadius_rearth: p.planetRadius_rearth }).value;
  const rv = eng.astrophysics.radialVelocitySemiAmplitude({ starMass_solar: p.hostMass_solar, planetMass_mearth: p.planetMass_mearth, period_days: p.period_days }).value;
  det.setState({ mode: 'transit', transitData: td, phase: 0, isPulsar: false });
  det.setState({ mode: 'rv', rvData: rv, phase: 0.25 });
  det.destroy();

  const main = createObservatoryRenderer(makeStubCanvas(600, 360));
  main.resize();
  const sys = eng.astrophysics.exoplanets.filter((x) => x.hostName === 'TRAPPIST-1');
  main.setState({ mode: 'exoplanets', exoSystemPlanets: sys, activePlanetId: 'trappist-1-e', exoTimeDays: 3.0 });
  const hits = main.getHitTargets();
  assert.equal(hits.filter((h) => h.kind === 'planet').length, 7);
  main.destroy();
});

test('Observatory Exoplanets Stage C wires Transit/RV toggle, inclination=0, miss state & honest N/A cards', async () => {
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
    const handle = mountObservatoryView(el, { engine, inspector, toast, exportDialog: null });

    el.querySelector('[data-osub="exoplanets"]').click();
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('ppm'));

    // Impact parameter miss
    const bSlider = el.querySelector('#obs-exo-impact');
    bSlider.value = '125';
    bSlider.dispatchEvent({ type: 'input' });
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('Misses disc'));

    // RV mode + inclination 0 -> 0.000 m/s
    el.querySelector('[data-detmode="rv"]').click();
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('m/s'));
    el.querySelector('#obs-exo-incl-pills [data-incl="0"]').click();
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('0.000 m/s'));

    // Transit-only planet (toi-700-d) has null mass -> honest RV N/A
    const exoSel = el.querySelector('#obs-exo-a');
    exoSel.value = 'toi-700-d';
    exoSel.dispatchEvent({ type: 'change' });
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('N/A — Unmeasured'));

    // RV-only planet (51-peg-b) in Transit mode -> honest RV-only N/A
    el.querySelector('[data-detmode="transit"]').click();
    exoSel.value = '51-peg-b';
    exoSel.dispatchEvent({ type: 'change' });
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('N/A — RV-only'));

    // Pulsar timing planet (psr-b1257-c) in Transit mode -> honest Pulsar N/A
    exoSel.value = 'psr-b1257-c';
    exoSel.dispatchEvent({ type: 'change' });
    assert.ok(el.querySelector('#obs-exo-detect-metrics').textContent.includes('N/A — Pulsar'));

    // Clean teardown
    handle.onHide();
    handle.destroy();
  });
});
