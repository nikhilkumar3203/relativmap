import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createSpacetimeRenderer } from '../render/spacetime-canvas.js';
import { createOpticsRenderer } from '../render/optics-canvas.js';
import { buildGravityCardSpec } from '../ui/gravity-export.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeRecordingCtx() {
  const texts = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', font: '', textAlign: 'left',
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, fill() {}, stroke() {}, setLineDash() {},
    setTransform() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText(t) { texts.push(String(t)); },
  };
  return { ctx, texts };
}

function makeFakeCanvas(width = 360, height = 260) {
  const listeners = new Map();
  const { ctx, texts } = makeRecordingCtx();
  const canvas = {
    width, height,
    parentElement: { getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }) },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
    setPointerCapture() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, evt) {
      for (const fn of listeners.get(type) ?? []) fn(evt);
    },
    _texts: texts,
  };
  return canvas;
}

test('Stage C: Spacetime canvas draws dtau/dt∞, Kerr Flamm note, Shadow edge arrow & enforces pointerId', () => {
  const canvas = makeFakeCanvas(360, 260);
  const dragged = [];
  const r = createSpacetimeRenderer(canvas, { onRadiusDrag: (v) => dragged.push(v) });
  r.resize();

  canvas._texts.length = 0;
  r.setFlamm({ bodyName: 'Test BH', rRatio: 3.0, dtauOverDt: 0.8165, surfaceRatio: null, spinChi: 0.9 });
  assert.ok(canvas._texts.some((t) => t.includes('dτ/dt∞ = 0.8165')), 'Flamm must render dtau/dt_inf');
  assert.ok(canvas._texts.some((t) => t.includes('χ = 0 only')), 'Flamm must note static limit when spinChi > 0');

  canvas._texts.length = 0;
  r.setShadowOverlay({
    bodyId: 'sgr-a-star', bodyName: 'Sgr A*', rRatio: 25.0, rsLabel: '12.7M km',
    shadowLabel: '33M km', refLabel: 'Mercury', refRatio: 4.5, surfaceRatio: null,
    spinChi: 0.9, rPlusOverRs: 0.72, progradeIscoOverRs: 1.16, progradePhotonOverRs: 0.78,
  });
  assert.ok(canvas._texts.some((t) => t.includes('25.0 r_s →')), 'Shadow overlay must show edge arrow beyond plot max');

  // Lock drag so anywhere triggers handle, then verify pointerId 2 cannot hijack pointerId 1
  r.setDragLocked(true);
  canvas.dispatch('pointerdown', { pointerId: 1, clientX: 250, clientY: 135 });
  assert.equal(dragged.length, 1);
  canvas.dispatch('pointermove', { pointerId: 2, clientX: 185, clientY: 135 });
  assert.equal(dragged.length, 1, 'Mismatched pointerId must be ignored');
  canvas.dispatch('pointerup', { pointerId: 2 });
  canvas.dispatch('pointermove', { pointerId: 1, clientX: 210, clientY: 135 });
  assert.equal(dragged.length, 2, 'Active pointerId 1 must remain captured after pointer 2 lifts');
  canvas.dispatch('pointerup', { pointerId: 1 });
  r.destroy();
});

test('Stage C: Optics canvas enforces pointerId isolation on Lensing & Eclipse drag', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const q = [];
  globalThis.requestAnimationFrame = (fn) => { q.push(fn); return q.length; };
  globalThis.cancelAnimationFrame = () => {};

  try {
    const lensCanvas = makeFakeCanvas(360, 260);
    const lensEvents = [];
    const lr = createOpticsRenderer(lensCanvas, engine.lensing, { onLensDrag: (sx, sy) => lensEvents.push([sx, sy]) });
    lr.resize();
    lr.setLensing({ srcX: 0.4, srcY: 0, thetaE: 1.0, physicalLabel: '1.000"' });
    assert.ok(lensCanvas._texts.some((t) => t.includes('1 θE = 1.000"')), 'Lensing footer must show physical θE scale');

    lensCanvas.dispatch('pointerdown', { pointerId: 10, clientX: 210, clientY: 136 });
    lensCanvas.dispatch('pointermove', { pointerId: 11, clientX: 300, clientY: 136 }); // stray finger
    lensCanvas.dispatch('pointerup', { pointerId: 11 });
    lensCanvas.dispatch('pointercancel', { pointerId: 11 });
    assert.equal(lr.getActivePointerId(), 10, 'Stray finger must not release pointer 10');
    lensCanvas.dispatch('pointerup', { pointerId: 10 });
    assert.equal(lensEvents.length, 1, 'Flushed drag should commit pointer 10 position only');
    lr.destroy();

    const eclCanvas = makeFakeCanvas(360, 260);
    const eclEvents = [];
    const er = createOpticsRenderer(eclCanvas, engine.lensing, { onEclipseDrag: (b, ang) => eclEvents.push([b, ang]) });
    er.resize();
    er.setEclipse({ showGR: true, showNewton: true, exag: 1, probeB: 1.5, probeAngle: 0, grArcsec: 1.167, newtonArcsec: 0.584 });
    assert.ok(eclCanvas._texts.some((t) => t.includes('NEAR TRUE SCALE')), '1x magnification must disclose true-scale invisibility');
    er.setDragLocked(true);
    eclCanvas.dispatch('pointerdown', { pointerId: 5, clientX: 180 + 114, clientY: 138 });
    eclCanvas.dispatch('pointermove', { pointerId: 6, clientX: 180 + 180, clientY: 138 });
    eclCanvas.dispatch('pointerup', { pointerId: 5 });
    assert.equal(eclEvents.length, 1);
    assert.ok(eclEvents[0][0] >= 1.9 && eclEvents[0][0] <= 2.1, `Expected b ~ 2.0 R_sun, got ${eclEvents[0][0]}`);
    er.destroy();
  } finally {
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }
});

test('Stage C: Gravity UI Spacetime, HK scrub/cache, Lensing mass multiplier & Eclipse 1919 probe', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const gEl = document.createElement('section');
    document.body.appendChild(gEl);
    const gView = mountGravityView(gEl, { engine, inspector, toast, exportDialog: null });

    try {
      // 1. Spacetime: drag lock toggle, swirl button visibility, tidal gauge
      gEl.querySelector('[data-gsub="spacetime"]').click();
      assert.equal(gView.getSwirlRunning(), false);
      const stLock = gEl.querySelector('#st-drag-lock');
      stLock.click();
      assert.equal(stLock.getAttribute('aria-pressed'), 'true');
      assert.ok(gEl.querySelector('#spacetime-canvas').parentElement.classList.contains('drag-locked'));
      stLock.click();
      assert.equal(stLock.getAttribute('aria-pressed'), 'false');

      // Swirl button hidden at chi=0, shown in shadow mode with spin > 0
      const swirlBtn = gEl.querySelector('#st-swirl-btn');
      assert.equal(swirlBtn.style.display, 'none');
      gEl.querySelector('#st-mode-shadow').click();
      gEl.querySelector('[data-chi="0.9"]').click();
      assert.equal(swirlBtn.style.display, 'inline-flex');

      // Tidal gauge distinguishes gentle M87* vs extreme neutron star / stellar BH
      gEl.querySelector('[data-bid="m87-star"]').click();
      assert.ok(gEl.querySelector('#st-tidal-lbl').textContent.includes('below 10 g'));
      gEl.querySelector('[data-bid="neutron-star-ref"]').click();
      assert.ok(gEl.querySelector('#st-tidal-lbl').textContent.includes('> 10 g!'));

      // 2. HK: scrub slider updates readout & single-lap adjustments do NOT recompute multi-leg unnecessarily
      gEl.querySelector('[data-gsub="hk"]').click();
      assert.equal(gView.getHkRunning(), false);
      const evalsAfterFirst = gView.getHkMultiLegEvalCount();
      const hkAlt = gEl.querySelector('#hk-alt');
      hkAlt.value = '14000';
      hkAlt.dispatchEvent({ type: 'input' });
      const hkSpd = gEl.querySelector('#hk-spd');
      hkSpd.value = '300';
      hkSpd.dispatchEvent({ type: 'input' });
      assert.equal(gView.getHkMultiLegEvalCount(), evalsAfterFirst, 'Single-lap mode must reuse cached multi-leg report');

      const hkScrub = gEl.querySelector('#hk-scrub');
      hkScrub.value = '500';
      hkScrub.dispatchEvent({ type: 'input' });
      assert.ok(gEl.querySelector('#hk-scrub-readout').textContent.startsWith('50%'));
      hkScrub.value = '0';
      hkScrub.dispatchEvent({ type: 'input' });
      assert.ok(gEl.querySelector('#hk-scrub-readout').textContent.includes('+0.0 ns'));

      // 3. Lensing: 4x lens mass doubles thetaE both visually and physically
      gEl.querySelector('[data-gsub="lensing"]').click();
      gEl.querySelector('#glens-astro').value = 'galaxy-macrolens';
      gEl.querySelector('#glens-astro').dispatchEvent({ type: 'change' });
      const th1Text = gEl.querySelector('#glens-metrics').textContent;
      const m1 = th1Text.match(/(\d+\.\d+)"/);
      assert.ok(m1, `Expected arcsec θE in ${th1Text}`);

      const massSlider = gEl.querySelector('#glens-mass');
      massSlider.value = '400'; // 4.00x mass -> 2.00x thetaE
      massSlider.dispatchEvent({ type: 'input' });
      assert.equal(gView.getLensMassMult(), 4.0);
      assert.ok(gEl.querySelector('#glens-mass-lbl').textContent.includes('×2.00'));
      const m4 = gEl.querySelector('#glens-metrics').textContent.match(/(\d+\.\d+)"/);
      assert.ok(m4 && Math.abs(Number(m4[1]) / Number(m1[1]) - 2.0) < 0.01, `Expected 4x mass to double θE (${m1[1]} -> ${m4?.[1]})`);

      // 4. Eclipse 1919: b = 2.00 R_sun halves deflection while keeping GR/Newton = 2.000
      gEl.querySelector('[data-gsub="eclipse"]').click();
      gEl.querySelector('#gecl-b-2').click();
      assert.equal(gView.getEclipseState().probeB, 2.0);
      const eclTxt = gEl.querySelector('#gecl-metrics').textContent;
      assert.ok(eclTxt.includes('0.8756"'), `Expected 0.8756" GR @ 2 R_sun, got ${eclTxt}`);
      assert.ok(eclTxt.includes('0.4378"'), `Expected 0.4378" Newton @ 2 R_sun, got ${eclTxt}`);
      gEl.querySelector('#gecl-exag-1').click();
      assert.ok(gEl.querySelector('#gecl-exag-lbl').textContent.includes('near true'));
      assert.ok(gEl.textContent.includes('Sobral') && gEl.textContent.includes('VLBI/Gaia'));

      // Card export respects Stage C lensMassMult, eclipseProbeB & eclipseExag
      const eclCard = buildGravityCardSpec({
        activeSub: 'eclipse', engine, eclipseProbeB: 2.0, eclipseExag: 1, getLadderExportData: () => ({}),
      });
      assert.ok(eclCard.subtitle.includes('2.00 R_sun'));
      assert.ok(eclCard.rows[0].value.includes('0.8756"'));
      assert.ok(eclCard.rows[3].value.includes('1x'));

      const lensCard = buildGravityCardSpec({
        activeSub: 'lensing', engine, lensSrcX: 0.4, lensSrcY: 0, lensMassMult: 4.0, getLadderExportData: () => ({}),
      });
      assert.ok(lensCard.subtitle.includes('4.00x mass'));

      // Zero idle animation
      assert.equal(gView.getSwirlRunning(), false);
      assert.equal(gView.getHkRunning(), false);
    } finally {
      gView.destroy();
    }
  });
});
