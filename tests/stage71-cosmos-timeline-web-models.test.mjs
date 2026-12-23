import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCosmosRenderer, drawOmegaHistoryChart } from '../render/cosmos-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 600, h = 340) {
  const texts = [];
  let arcs = 0;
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
    arc() { arcs += 1; },
    stroke() {},
    fill() {},
    fillText(t) { texts.push(String(t)); },
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    texts,
    getArcs: () => arcs,
    resetMetrics() {
      texts.length = 0;
      arcs = 0;
    },
    parentElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }) },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    getContext: () => ctx,
  };
}

test('Stage D renderers: Ω(a) stacked chart, real 13-galaxy wedge, L5 watermarked filament & 5 compare metrics', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const p = eng.cosmology.normalizeCosmologyParams('planck-2018');
  const tr = eng.cosmology.findTransitionRedshifts(p).value;
  const dh = eng.cosmology.densityHistory(p, { aMin: 1e-4, aMax: 2.5, steps: 24 }).value.points;

  // 1. Stacked Ω(a) chart
  const oc = makeStubCanvas(360, 128);
  assert.equal(drawOmegaHistoryChart(oc, { points: dh, transitions: tr, activeA: 0.5 }), true);
  assert.ok(oc.texts.some((t) => t.includes('COMPOSITION Ω(a)')));
  assert.ok(oc.texts.some((t) => t.includes('eq m-r')));
  assert.ok(oc.texts.some((t) => t.includes('z_acc')));
  assert.ok(oc.texts.some((t) => t.includes('eq m-Λ')));

  // 2. Real 13-galaxy wedge vs watermarked L5 filament
  const c = makeStubCanvas(600, 340);
  const renderer = createCosmosRenderer(c, eng.cosmology);
  renderer.resize();
  const realGals = eng.astrophysics.galaxies.map((g) => ({
    id: g.id,
    name: g.name,
    shortName: g.name.split(' (')[0],
    ra_deg: g.ra_deg,
    dec_deg: g.dec_deg,
    redshift: g.redshift,
    distGly: Number.isFinite(g.distance_Mpc) ? g.distance_Mpc * 0.00326156 : 32,
  }));
  assert.equal(realGals.length, 13);

  c.resetMetrics();
  renderer.setState({ mode: 'wedge', wedgeGalaxies: realGals });
  assert.ok(c.texts.some((t) => t.includes('13 CURATED GALAXIES')));
  assert.ok(c.texts.some((t) => t.includes('NO SDSS/DESI BULK DATA')));
  assert.ok(c.texts.some((t) => t.includes('GN-z11')));
  // 5 distance rings + 13 galaxies = 18 arcs
  assert.equal(c.getArcs(), 18, `Expected 5 rings + 13 galaxies = 18 arcs, got ${c.getArcs()}`);

  c.resetMetrics();
  renderer.setState({ mode: 'filament', milestone: { a: 0.5 } });
  assert.ok(c.texts.some((t) => t.includes('L5 EDUCATIONAL_VISUAL — Procedural schematic (NOT SDSS/DESI)')));
  assert.ok(c.texts.some((t) => t.includes('WATERMARK: L5 EDUCATIONAL_VISUAL')));

  // 3. Compare metric switcher: dc, da, dl, hz, at
  const cmp = eng.cosmology.compareCosmologies('planck-2018', 'shoes-2022', { z: 1.0 }).value;
  const histA = eng.cosmology.sampleExpansionHistory({ aMin: 0.05, aMax: 2.0, steps: 12, rawParams: 'planck-2018' }).value.points;
  const histB = eng.cosmology.sampleExpansionHistory({ aMin: 0.05, aMax: 2.0, steps: 12, rawParams: 'shoes-2022' }).value.points;
  for (const [metric, expectTitle] of [
    ['dc', 'COMOVING D_C(z)'],
    ['da', 'ANGULAR-DIAMETER D_A(z)'],
    ['dl', 'LUMINOSITY D_L(z)'],
    ['hz', 'HUBBLE RATE H(z)'],
    ['at', 'SCALE FACTOR EVOLUTION a(t)'],
  ]) {
    c.resetMetrics();
    renderer.setState({ mode: 'compare', comparison: cmp, cmpMetric: metric, cmpHistA: histA, cmpHistB: histB });
    assert.ok(c.texts.some((t) => t.includes(expectTitle)), `Missing ${expectTitle} for metric ${metric}`);
  }
  renderer.destroy();
});

test('Stage D UI: Timeline playback/step/reset, Ω transitions, structure views, Compare quick-diff, Friedmann eq, Big Rip & 4 Challenges', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document, window }) => {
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

    // 1. Timeline controls & transitions readout
    el.querySelector('[data-csub="timeline"]').dispatchEvent({ type: 'click' });
    const transTxt = el.querySelector('#cos-tl-transitions').textContent;
    assert.ok(transTxt.includes('z_eq(m-r)') && transTxt.includes('z_acc≈0.63') && transTxt.includes('z_eq(m-Λ)'), `Bad transitions: ${transTxt}`);

    const startIdx = Number(el.querySelector('#cos-tl-slider').value);
    el.querySelector('#cos-tl-next').dispatchEvent({ type: 'click' });
    assert.equal(Number(el.querySelector('#cos-tl-slider').value), startIdx + 1);
    el.querySelector('#cos-tl-prev').dispatchEvent({ type: 'click' });
    assert.equal(Number(el.querySelector('#cos-tl-slider').value), startIdx);
    el.querySelector('#cos-tl-reset').dispatchEvent({ type: 'click' });
    assert.equal(Number(el.querySelector('#cos-tl-slider').value), 0);

    // Default mock-dom has prefers-reduced-motion: reduce -> Play jumps to final epoch cleanly
    el.querySelector('#cos-tl-play').dispatchEvent({ type: 'click' });
    assert.equal(Number(el.querySelector('#cos-tl-slider').value), engine.cosmology.milestones.length - 1);

    // Disable reduced motion -> Play enters running state and switchSub stops it cleanly
    const origMatchMedia = window.matchMedia;
    window.matchMedia = () => ({ matches: false });
    el.querySelector('#cos-tl-reset').dispatchEvent({ type: 'click' });
    el.querySelector('#cos-tl-play').dispatchEvent({ type: 'click' });
    assert.equal(el.querySelector('#cos-tl-play').textContent, 'Pause');
    window.matchMedia = origMatchMedia;

    // Structure view toggle: wedge -> filament -> scale
    el.querySelector('[data-tlview="wedge"]').dispatchEvent({ type: 'click' });
    assert.ok(el.querySelector('#cos-web-note').textContent.includes('13 real galaxies'));
    assert.ok(el.querySelector('#cos-web-note').textContent.includes('observatory-catalog.json'));

    el.querySelector('[data-tlview="filament"]').dispatchEvent({ type: 'click' });
    assert.ok(el.querySelector('#cos-web-note').textContent.includes('L5 EDUCATIONAL_VISUAL — Procedural schematic (NOT SDSS/DESI)'));

    el.querySelector('[data-tlview="scale"]').dispatchEvent({ type: 'click' });

    // 2. Compare lab: stops Timeline playback cleanly
    el.querySelector('[data-csub="compare"]').dispatchEvent({ type: 'click' });
    assert.ok(el.querySelector('#cos-tl-play').textContent.includes('Play'));

    // Quick-diff: Phantom w = -1.3 triggers analytical Big Rip diagnostic
    el.querySelector('[data-cquick="phantom"]').dispatchEvent({ type: 'click' });
    assert.equal(el.querySelector('#cos-cmp-rip-note').style.display, 'block');
    assert.ok(el.querySelector('#cos-cmp-rip-note').textContent.includes('t_rip ≈'));

    // Quick-diff: Open vs Closed
    el.querySelector('[data-cquick="open-closed"]').dispatchEvent({ type: 'click' });
    assert.equal(el.querySelector('#cos-cmp-rip-note').style.display, 'none');
    assert.ok(el.querySelector('#cos-cmp-metrics').textContent.includes('OPEN'));

    // Quick-diff: Planck vs EdS + live Friedmann equation + metric pills
    el.querySelector('[data-cquick="planck-eds"]').dispatchEvent({ type: 'click' });
    assert.ok(el.querySelector('#cos-friedmann-body').textContent.includes('H²(z)/H₀²'));
    for (const m of ['da', 'dl', 'hz', 'at', 'dc']) {
      el.querySelector(`[data-cmetric="${m}"]`).dispatchEvent({ type: 'click' });
    }

    // 3. All 4 Predict-First Cosmology Challenges verify answers live
    const chButtons = el.querySelectorAll('#cos-challenges-list button');
    assert.equal(chButtons.length, 12, 'Expected 4 challenges × 3 options = 12 buttons');
    for (const cid of ['cos-ch-da-1', 'cos-ch-acc-1', 'cos-ch-eh-1', 'cos-ch-h0-1']) {
      el.querySelector(`[data-cosch="${cid}"]`).dispatchEvent({ type: 'click' });
    }
    const chTxt = el.querySelector('#cos-challenges-list').textContent;
    assert.equal((chTxt.match(/✓ Correct:/g) || []).length, 4);

    // 4. Bridge lock preserved: Velocity Bridge first button
    assert.ok(el.querySelector('#cos-bridge-list button').textContent.includes('in Velocity'));

    handle.onHide();
    handle.destroy();
  });
});
