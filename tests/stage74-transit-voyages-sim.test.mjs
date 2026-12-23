import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createVoyageRenderer } from '../render/voyage-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountTransitView } from '../ui/transit-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 600, h = 240) {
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
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    fillText(t) { texts.push(String(t)); },
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    texts,
    resetTexts() { texts.length = 0; },
    parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
    getContext: () => ctx,
  };
}

test('sampleJourneyTrajectory matches exact endpoints, Moon 1g low-beta, Andromeda 1g high-gamma & guards', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const g0 = eng.constants.g0.value;
  const moon = eng.cosmicBodies.destinations.find((d) => d.id === 'moon').distance_m;
  const prox = eng.cosmicBodies.destinations.find((d) => d.id === 'proxima-centauri').distance_m;
  const andr = eng.cosmicBodies.destinations.find((d) => d.id === 'andromeda').distance_m;

  // 1. Brachistochrone Proxima on both coord & proper axes
  const refBr = eng.journeys.brachistochroneJourney(prox, g0).value;
  for (const axis of ['coord', 'proper']) {
    const tr = eng.journeys.sampleJourneyTrajectory({ mode: 'brach', distance_m: prox, accel_ms2: g0, steps: 48, axis }).value;
    const first = tr.samples[0];
    const last = tr.samples[tr.samples.length - 1];
    assert.equal(first.x_m, 0);
    assert.equal(last.x_m, prox);
    assert.ok(Math.abs(last.t_s - refBr.coordTime_s) / refBr.coordTime_s < 1e-12);
    assert.ok(Math.abs(last.tau_s - refBr.properTime_s) / refBr.properTime_s < 1e-12);
    assert.equal(last.beta, 0);
    for (let i = 1; i < tr.samples.length; i += 1) {
      assert.ok(tr.samples[i].x_m >= tr.samples[i - 1].x_m);
      assert.ok(tr.samples[i].t_s >= tr.samples[i - 1].t_s);
      assert.ok(tr.samples[i].tau_s >= tr.samples[i - 1].tau_s);
    }
  }

  // 2. Three-phase endpoint exactness & coast phase presence
  const refTp = eng.journeys.threePhaseJourney({ distance_m: prox, accel_ms2: g0, maxBeta: 0.5 }).value;
  const tpTr = eng.journeys.sampleJourneyTrajectory({ mode: 'three-phase', distance_m: prox, accel_ms2: g0, maxBeta: 0.5, steps: 64 }).value;
  assert.ok(tpTr.samples.some((s) => s.phase === 'coast'));
  assert.ok(Math.abs(tpTr.samples[tpTr.samples.length - 1].tau_s - refTp.properTime_s) / refTp.properTime_s < 1e-12);

  // 3. Cruise exactness
  const refCr = eng.journeys.constantSpeedJourney(prox, 0.99).value;
  const crTr = eng.journeys.sampleJourneyTrajectory({ mode: 'cruise', distance_m: prox, beta: 0.99, steps: 20 }).value;
  assert.ok(Math.abs(crTr.samples[20].tau_s - refCr.properTime_s) / refCr.properTime_s < 1e-12);

  // 4. Moon 1g low-beta & Andromeda 1g cancellation-free safety
  const moonTr = eng.journeys.sampleJourneyTrajectory({ mode: 'brach', distance_m: moon, accel_ms2: g0, steps: 32 }).value;
  assert.ok(Math.abs(moonTr.samples[16].x_m - moon / 2) / moon < 1e-9);
  assert.ok(moonTr.coordTime_s - moonTr.properTime_s > 0);
  const andrTr = eng.journeys.sampleJourneyTrajectory({ mode: 'brach', distance_m: andr, accel_ms2: g0, steps: 32 }).value;
  assert.ok(Math.abs(andrTr.peakOneMinusBeta - 2.91595e-13) < 1e-15);

  // 5. Validation guards
  assert.throws(() => eng.journeys.sampleJourneyTrajectory({ mode: 'cruise', distance_m: prox, beta: 1.0 }));
  assert.throws(() => eng.journeys.sampleJourneyTrajectory({ mode: 'three-phase', distance_m: prox, maxBeta: 1.0 }));
  assert.throws(() => eng.journeys.sampleJourneyTrajectory({ mode: 'brach', distance_m: prox, accel_ms2: 0 }));
});

test('voyage-canvas runs in bare Node (DPR/rAF guard), renders track & profile, FLAT SR LIMIT & destroy()', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const andr = eng.cosmicBodies.destinations.find((d) => d.id === 'andromeda').distance_m;
  const tr = eng.journeys.sampleJourneyTrajectory({ mode: 'brach', distance_m: andr, accel_ms2: eng.constants.g0.value, steps: 32 }).value;

  const c = makeStubCanvas(600, 240);
  const renderer = createVoyageRenderer(c, {
    formatDuration: (s) => eng.units.formatDuration(s),
    formatDistance: (m) => eng.units.formatDistance(m, { auM: eng.constants.AU.value, lyM: eng.constants.ly.value }),
  });
  renderer.resize();
  renderer.setState({ viewMode: 'track', trajectory: tr, destName: 'Andromeda M31', progress: 0.5 });
  assert.ok(c.texts.some((t) => t.includes('DUAL-FRAME TRACK')));
  assert.ok(c.texts.some((t) => t.includes('FLAT SR LIMIT')));
  assert.ok(c.texts.some((t) => t.includes('Time-compressed')));

  c.resetTexts();
  renderer.setState({ viewMode: 'profile', progress: 0.5 });
  assert.ok(c.texts.some((t) => t.includes('VELOCITY β & LORENTZ γ')));
  assert.ok(c.texts.some((t) => t.includes('1.0c limit')));
  renderer.destroy();
});

test('Transit Stage C UI: zero trajEvals on scrub, custom 0.99c cruise, hypo chips, Andromeda warn & Saved restore', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const runsStore = await createRunsStore();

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
    const handle = mountTransitView(el, { engine, inspector, toast, runsStore, exportDialog: null });

    // 1. Scrubbing progress & switching view performs 0 trajectory recomputations
    const evalsBefore = handle.getEvalStats().trajEvals;
    const prog = el.querySelector('#tv-v-prog');
    for (const v of ['150', '500', '850']) {
      prog.value = v;
      prog.dispatchEvent({ type: 'input' });
    }
    el.querySelector('[data-tviz="profile"]').click();
    el.querySelector('[data-tviz="track"]').click();
    assert.equal(handle.getEvalStats().trajEvals, evalsBefore, 'Scrubbing & toggling view must perform 0 trajEvals!');
    assert.ok(el.querySelector('#tv-sim-tag').textContent.includes('Time-compressed playback'));

    // 2. Hypothetical chips & Andromeda expansion warning
    el.querySelector('[data-hypo="andr-1g"]').click();
    assert.equal(el.querySelector('#tv-expansion-warn').style.display, 'block');
    assert.ok(el.querySelector('#tv-expansion-warn').textContent.includes('FLAT SR LIMIT'));

    // 3. Custom cruise 0.99c quick pill & Saved Runs round-trip
    el.querySelector('[data-hypo="prox-99"]').click();
    assert.equal(el.querySelector('#tv-trip-mode').value, 'cruise-custom');
    assert.equal(el.querySelector('#tv-cruise-wrap').style.display, 'block');
    assert.ok(el.querySelector('#tv-cruise-lbl').textContent.includes('0.990c'));
    el.querySelector('#tv-save-btn').click();
    await new Promise((r) => setTimeout(r, 20));

    // Switch away to 0.1g brach, then restore from Saved
    el.querySelector('[data-ag="0.1"]').click();
    el.querySelector('#tv-trip-mode').value = 'brach';
    el.querySelector('#tv-trip-mode').dispatchEvent({ type: 'change' });
    assert.equal(el.querySelector('#tv-accel-lbl').textContent, '0.10 g');

    el.querySelector('[data-tsub="saved"]').click();
    await new Promise((r) => setTimeout(r, 20));
    el.querySelector('[data-load]').click();
    assert.equal(el.querySelector('#tv-trip-mode').value, 'cruise-custom');
    assert.equal(el.querySelector('#tv-cruise-beta').value, '990');

    // Step/Reset buttons & reduced-motion Play jump
    el.querySelector('#tv-v-play').click();
    assert.equal(el.querySelector('#tv-v-prog-lbl').textContent, '100%');
    el.querySelector('#tv-v-reset').click();
    assert.equal(el.querySelector('#tv-v-prog-lbl').textContent, '0%');
    el.querySelector('#tv-v-next').click();
    assert.equal(el.querySelector('#tv-v-prog-lbl').textContent, '10%');

    handle.onHide();
    handle.destroy();
  });
});
