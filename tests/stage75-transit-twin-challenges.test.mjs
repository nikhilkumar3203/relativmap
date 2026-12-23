import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createMinkowskiRenderer } from '../render/minkowski-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountTransitView } from '../ui/transit-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 560, h = 300) {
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
    parentElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }) },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    getContext: () => ctx,
  };
}

test('twinParadoxProfile supports asymmetric speeds, ping conservation, finite Rindler turn & high-g convergence', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const ly = eng.constants.ly.value;
  const yr = eng.constants.julian_year_s.value;
  const D = 4 * ly;

  // 1. Asymmetric instant turnaround: jump = (0.8 + 0.6) * 4 = 5.6 yr; total pings === Earth time
  const asym = eng.journeys.twinParadoxProfile({ oneWayDistance_m: D, betaOut: 0.8, betaIn: 0.6, turnMode: 'instant' }).value;
  assert.ok(Math.abs(asym.nowSliceJump_s / yr - 5.6) < 1e-12);
  assert.ok(Math.abs((asym.outboundPings + asym.inboundPings) - asym.totalPings) < 1e-12);
  assert.ok(Math.abs(asym.samples[asym.samples.length - 1].earthPingsRec - asym.totalPings) < 1e-12);
  assert.ok(Math.abs(asym.samples[asym.samples.length - 1].x_m) < 1e-6);

  // 2. Finite Rindler turn at 1000g converges cleanly to instant turnaround
  const symRef = eng.journeys.twinParadoxRoundTrip(D, 0.8).value;
  const highG = eng.journeys.twinParadoxProfile({ oneWayDistance_m: D, betaOut: 0.8, betaIn: 0.8, turnMode: 'rindler', turnAccelG: 1000 }).value;
  assert.equal(highG.clampedToBrach, false);
  assert.ok(Math.abs(highG.travelerTime_s - symRef.travelerTime_s) / yr < 0.005);
  assert.ok(Math.abs((highG.outboundPings + highG.inboundPings) - highG.totalPings) < 1e-12);

  // 3. Very gentle accel (0.1g over 4 ly at 0.9c) safely triggers clampedToBrach instead of negative coast
  const gentle = eng.journeys.twinParadoxProfile({ oneWayDistance_m: D, betaOut: 0.9, betaIn: 0.9, turnMode: 'rindler', turnAccelG: 0.1 }).value;
  assert.equal(gentle.clampedToBrach, true);
  assert.ok(gentle.travelerTime_s > 0 && gentle.earthTime_s > gentle.travelerTime_s);

  // 4. Guards
  assert.throws(() => eng.journeys.twinParadoxProfile({ oneWayDistance_m: D, betaOut: 1.0, betaIn: 0.5 }));
  assert.throws(() => eng.journeys.twinParadoxProfile({ oneWayDistance_m: D, betaOut: 0.5, betaIn: 0, turnMode: 'rindler' }));
});

test('minkowski-canvas renders asymmetric & Rindler profiles and maps pointers cleanly', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const prof = eng.journeys.twinParadoxProfile({
    oneWayDistance_m: 4 * eng.constants.ly.value,
    betaOut: 0.8,
    betaIn: 0.6,
    turnMode: 'rindler',
    turnAccelG: 5,
    steps: 48,
  }).value;

  const c = makeStubCanvas(560, 300);
  const renderer = createMinkowskiRenderer(c);
  renderer.resize();
  renderer.setState({ oneWayLy: 4, beta: 0.8, progress: 0.5, profile: prof });
  assert.ok(c.texts.some((t) => t.includes('0.80c/0.60c') && t.includes('RINDLER 5g')));
  assert.ok(c.texts.some((t) => t.includes('Ship τ=')));

  const hit = renderer.mapPointerToProgress(44 + (560 - 64) * 0.5, 150, { axis: 'dragX', requireInside: false });
  assert.ok(Math.abs(hit - 0.5) < 0.02);
  renderer.destroy();
});

test('Transit Stage D UI: asymmetric/Rindler Twin Lab, ping tally, <=10px canvas slop, 0 twinEvals on scrub & 4 Challenges', async () => {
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

    // 1. Verify all 4 Predict-First Spaceflight Challenges answer accurately live
    const chBtns = el.querySelectorAll('#tv-challenges-list button');
    assert.equal(chBtns.length, 12, 'Expected 4 challenges × 3 options');
    for (const id of ['tv-ch-prox-1', 'tv-ch-chem-1', 'tv-ch-twin-0', 'tv-ch-mars-1']) {
      el.querySelector(`[data-tvch="${id}"]`).click();
    }
    assert.equal((el.querySelector('#tv-challenges-list').textContent.match(/✓ Correct:/g) || []).length, 4);

    // 2. Twin Lab: asymmetric beta + Finite Rindler Turn
    el.querySelector('[data-tsub="twin"]').click();
    const minkCanvas = el.querySelector('#minkowski-canvas');
    minkCanvas.parentElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 560, height: 300 });
    minkCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 560, height: 300 });
    handle.onShow();

    el.querySelector('[data-tturn="rindler"]').click();
    assert.equal(el.querySelector('#tw-turn-accel-wrap').style.display, 'block');
    const symChk = el.querySelector('#tw-sym-chk');
    symChk.checked = false;
    symChk.dispatchEvent({ type: 'change' });
    assert.equal(el.querySelector('#tw-beta-in-wrap').style.display, 'block');
    el.querySelector('#tw-beta-in').value = '600';
    el.querySelector('#tw-beta-in').dispatchEvent({ type: 'input' });
    assert.ok(el.querySelector('#tw-live-tally').textContent.includes('Earth Annual Pings Received'));

    // 3. Scrubbing progress & horizontal canvas drag perform 0 twinEvals; vertical scroll ignored
    const beforeScrub = handle.getEvalStats().twinEvals;
    const prog = el.querySelector('#tw-prog');
    for (const v of ['20', '55', '90']) {
      prog.value = v;
      prog.dispatchEvent({ type: 'input' });
    }
    assert.equal(handle.getEvalStats().twinEvals, beforeScrub, 'Scrubbing Twin progress must perform 0 twinEvals!');

    // Vertical drag (>10 px, |dy| > |dx|) must be ignored
    minkCanvas.dispatchEvent({ type: 'pointerdown', clientX: 200, clientY: 150, pointerId: 1 });
    minkCanvas.dispatchEvent({ type: 'pointermove', clientX: 203, clientY: 195, pointerId: 1 });
    minkCanvas.dispatchEvent({ type: 'pointerup', clientX: 203, clientY: 195, pointerId: 1 });
    assert.equal(el.querySelector('#tw-prog').value, '90');

    // Horizontal drag scrubs progress smoothly
    minkCanvas.dispatchEvent({ type: 'pointerdown', clientX: 400, clientY: 150, pointerId: 2 });
    minkCanvas.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 152, pointerId: 2 });
    minkCanvas.dispatchEvent({ type: 'pointerup', clientX: 200, clientY: 152, pointerId: 2 });
    assert.ok(Number(el.querySelector('#tw-prog').value) < 50);

    handle.onHide();
    handle.destroy();
  });
});
