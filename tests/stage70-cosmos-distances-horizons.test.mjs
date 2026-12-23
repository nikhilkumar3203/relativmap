import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCosmosRenderer } from '../render/cosmos-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 600, h = 340) {
  const texts = [];
  let strokes = 0;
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
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() { strokes += 1; },
    fill() {},
    fillText(t) { texts.push(String(t)); },
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    texts,
    getStrokes: () => strokes,
    resetMetrics() {
      texts.length = 0;
      strokes = 0;
    },
    parentElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }) },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    getContext: () => ctx,
  };
}

test('Stage C: D(z) renderer pins D_A turnaround peak, supports log 0..1100 & maps pointers accurately', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const p = eng.cosmology.normalizeCosmologyParams('planck-2018');
  const tr = eng.cosmology.findTransitionRedshifts(p).value;
  const curves = [];
  for (let i = 0; i <= 24; i += 1) {
    const z = (6 * i) / 24;
    const d = eng.cosmology.cosmologicalDistances(z, p).value;
    curves.push({
      z,
      dl_Gly: d.luminosityDistance_Gly,
      dc_Gly: d.comovingDistance_Gly,
      lt_Gly: d.lightTravelDistance_Gly,
      da_Gly: d.angularDiameterDistance_Gly,
    });
  }
  const c = makeStubCanvas(600, 340);
  const renderer = createCosmosRenderer(c, eng.cosmology);
  renderer.resize();
  c.resetMetrics();
  renderer.setState({
    mode: 'distances',
    params: p,
    zTarget: 1.5,
    curves,
    zMaxCurve: 6,
    distRangeMode: 'auto',
    transitions: tr,
    activeDist: eng.cosmology.cosmologicalDistances(1.5, p).value,
  });
  assert.ok(c.texts.some((t) => t.includes('D_A peak z=1.59') && t.includes('5.85')), `Missing D_A peak pin in: ${c.texts.join(' | ')}`);
  const linHit = renderer.mapPointerToTarget(46 + (600 - 62) * 0.5, 160, { axis: 'tap' });
  assert.ok(linHit && Math.abs(linHit.z - 3.0) < 0.05, `Expected z≈3.0, got ${JSON.stringify(linHit)}`);

  // Log 0..1100 mode
  c.resetMetrics();
  renderer.setState({
    distRangeMode: 'log1100',
    zMaxCurve: 1100,
    zTarget: 1089.92,
  });
  assert.ok(c.texts.some((t) => t.includes('log 0..1100')));
  assert.ok(c.texts.some((t) => t.includes('D_A peak z=1.59')));
  const logMid = renderer.mapPointerToTarget(46 + (600 - 62) * 0.5, 160, { axis: 'tap' });
  const expectedMidZ = Math.sqrt(1101) - 1;
  assert.ok(logMid && Math.abs(logMid.z - expectedMidZ) < 0.5, `Expected log mid z≈${expectedMidZ.toFixed(2)}, got ${JSON.stringify(logMid)}`);

  // Outside plot bounds returns null for tap
  assert.equal(renderer.mapPointerToTarget(5, 5, { axis: 'tap', requireInside: true }), null);
  renderer.destroy();
});

test('Stage C: Horizons renderer respects 3 layer toggles, unbounded models & superluminal marker', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const p = eng.cosmology.normalizeCosmologyParams('planck-2018');
  const hist = eng.cosmology.sampleExpansionHistory({ aMin: 0.04, aMax: 1.4, steps: 24, rawParams: p }).value.points;
  const c = makeStubCanvas(600, 340);
  const renderer = createCosmosRenderer(c, eng.cosmology);
  renderer.resize();

  c.resetMetrics();
  renderer.setState({
    mode: 'horizons',
    params: p,
    zTarget: 3.0,
    history: hist,
    presentAge_Gyr: 13.795,
    horizonLayers: { ph: true, eh: true, rh: true },
    hasFiniteParticleHorizon: true,
    hasFiniteEventHorizon: true,
    horActivePt: {
      a: 0.25,
      z: 3.0,
      age_Gyr: 2.15,
      dEmit_Gly: 5.2,
      hubbleRadius_Gly: 3.0,
      isSuperluminal: true,
    },
  });
  const allStrokes = c.getStrokes();
  assert.ok(c.texts.some((t) => t.includes('v_rec>c (outside R_H)')));

  // Disable all 3 optional horizon curves -> fewer strokes
  c.resetMetrics();
  renderer.setState({ horizonLayers: { ph: false, eh: false, rh: false } });
  assert.ok(c.getStrokes() < allStrokes, `Expected fewer strokes when hiding horizons (${c.getStrokes()} vs ${allStrokes})`);

  // Unbounded labels for EdS / Milne / de Sitter
  c.resetMetrics();
  renderer.setState({ hasFiniteParticleHorizon: false, hasFiniteEventHorizon: false });
  assert.ok(c.texts.some((t) => t.includes('Particle ∞')));
  assert.ok(c.texts.some((t) => t.includes('Event ∞')));

  // Horizontal drag maps linearly across a range
  const dragHit = renderer.mapPointerToTarget(46 + (600 - 60) * 0.5, 160, { axis: 'dragX', requireInside: false });
  assert.ok(dragHit && dragHit.mode === 'horizons' && dragHit.a > 0.5 && dragHit.a < 0.9);
  renderer.destroy();
});

test('Stage C UI: D(z) tap/slop guard/scrub, EM strip, Horizons toggles, epoch scrub (0 coreEvals) & future a>1', async () => {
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

    const canvas = el.querySelector('#cosmos-canvas');
    canvas.parentElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 340 });
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 340 });
    handle.onShow();

    // 1. Distances sub-tab + EM strip + range pills
    el.querySelector('[data-csub="distances"]').dispatchEvent({ type: 'click' });
    assert.ok(el.querySelector('#cos-em-strip').textContent.includes('FLRW metric stretch (not SR Doppler)'));
    assert.ok(el.querySelector('#cos-em-strip').textContent.includes('Ultraviolet'));

    // Switch emission line to H-alpha at z=1 -> Infrared
    el.querySelector('[data-tz="1"]').dispatchEvent({ type: 'click' });
    el.querySelector('[data-cnm="656.3"]').dispatchEvent({ type: 'click' });
    const stripTxt = el.querySelector('#cos-em-strip').textContent;
    assert.ok(stripTxt.includes('Visible') && stripTxt.includes('Infrared'), `Expected Visible -> Infrared, got: ${stripTxt}`);

    // Log 0-1100 pill & CMB target -> Microwave / Radio
    el.querySelector('[data-drange="log1100"]').dispatchEvent({ type: 'click' });
    el.querySelector('[data-tz="1089.92"]').dispatchEvent({ type: 'click' });
    el.querySelector('[data-cnm="656.3"]').dispatchEvent({ type: 'click' });
    assert.ok(el.querySelector('#cos-em-strip').textContent.includes('Infrared') || el.querySelector('#cos-em-strip').textContent.includes('mm'));

    // Return to 0-20 range & test pointer tap vs vertical scroll slop vs horizontal drag
    el.querySelector('[data-drange="20"]').dispatchEvent({ type: 'click' });
    engine.bus.publish({ cosmoRedshift: 1.0 });
    // Tap at midpoint of plot (padL=46, pw=538 -> x=315 -> z≈10)
    canvas.dispatchEvent({ type: 'pointerdown', clientX: 315, clientY: 160, pointerId: 1 });
    canvas.dispatchEvent({ type: 'pointerup', clientX: 318, clientY: 163, pointerId: 1 });
    const afterTapZ = engine.bus.getSnapshot().cosmoRedshift;
    assert.ok(Math.abs(afterTapZ - 10) < 0.6, `Expected tap z≈10, got ${afterTapZ}`);

    // Vertical drag (>10 px, |dy| > |dx|) MUST be ignored (scroll slop guard)
    canvas.dispatchEvent({ type: 'pointerdown', clientX: 120, clientY: 150, pointerId: 2 });
    canvas.dispatchEvent({ type: 'pointermove', clientX: 123, clientY: 195, pointerId: 2 });
    canvas.dispatchEvent({ type: 'pointerup', clientX: 123, clientY: 195, pointerId: 2 });
    assert.equal(engine.bus.getSnapshot().cosmoRedshift, afterTapZ, 'Vertical scroll gesture must not change z!');

    // Horizontal drag (>10 px, |dx| >= |dy|) scrubs z continuously
    canvas.dispatchEvent({ type: 'pointerdown', clientX: 200, clientY: 160, pointerId: 3 });
    canvas.dispatchEvent({ type: 'pointermove', clientX: 100, clientY: 162, pointerId: 3 });
    canvas.dispatchEvent({ type: 'pointerup', clientX: 100, clientY: 162, pointerId: 3 });
    assert.ok(engine.bus.getSnapshot().cosmoRedshift < 4.0, `Expected horizontal scrub left to lower z, got ${engine.bus.getSnapshot().cosmoRedshift}`);

    // 2. Horizons sub-tab: 3 toggles, D_emit vs D_now, superluminal v_rec>c, zero-eval epoch scrub & future a>1
    engine.bus.publish({ cosmoRedshift: 3.0 });
    el.querySelector('[data-csub="horizons"]').dispatchEvent({ type: 'click' });
    const dCmpTxt = el.querySelector('#cos-hor-dcompare').textContent;
    assert.ok(dCmpTxt.includes('At Emission (D_emit') && dCmpTxt.includes('Today (D_now'), `Missing D_emit vs D_now: ${dCmpTxt}`);
    assert.ok(dCmpTxt.includes('v_rec=') && dCmpTxt.includes('> c'), `Expected superluminal v_rec>c at z=3, got: ${dCmpTxt}`);

    // Toggle checkboxes
    for (const id of ['#cos-hor-toggle-ph', '#cos-hor-toggle-eh', '#cos-hor-toggle-rh']) {
      const chk = el.querySelector(id);
      chk.checked = false;
      chk.dispatchEvent({ type: 'change' });
      chk.checked = true;
      chk.dispatchEvent({ type: 'change' });
    }

    // Epoch slider scrub performs 0 core quadratures & supports future a=1.25 safely
    const evalsBefore = handle.getEvalStats().coreEvals;
    const epSlider = el.querySelector('#cos-hor-epoch-slider');
    for (const v of ['150', '400', '750', '1250']) {
      epSlider.value = v;
      epSlider.dispatchEvent({ type: 'input' });
    }
    assert.equal(handle.getEvalStats().coreEvals, evalsBefore, 'Horizons epoch scrub MUST perform 0 core quadratures!');
    assert.ok(el.querySelector('#cos-hor-epoch-lbl').textContent.includes('Future'));
    assert.ok(el.querySelector('#cos-hor-dcompare').textContent.includes('Future Epoch'));
    assert.ok(engine.bus.getSnapshot().cosmoRedshift >= 0);

    // Check Milne & de Sitter unbounded horizon handling
    const presetSel = el.querySelector('#cos-preset');
    presetSel.value = 'milne-open';
    presetSel.dispatchEvent({ type: 'change' });
    const milneTxt = el.querySelector('#cos-hor-metrics').textContent;
    assert.ok((milneTxt.match(/Unbounded \(∞\)/g) || []).length >= 2, `Expected Milne to have 2 unbounded horizons, got: ${milneTxt}`);

    presetSel.value = 'de-sitter';
    presetSel.dispatchEvent({ type: 'change' });
    const dsTxt = el.querySelector('#cos-hor-metrics').textContent;
    assert.ok(dsTxt.includes('Unbounded (∞)') && !dsTxt.includes('Event Horizon D_ehUnbounded'), `Unexpected de Sitter text: ${dsTxt}`);

    handle.onHide();
    handle.destroy();
    engine.bus.publish({ cosmoRedshift: 0.5 });
  });
});
