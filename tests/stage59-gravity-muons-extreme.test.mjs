import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createMuonRenderer } from '../render/muon-canvas.js';
import { createOpticsRenderer } from '../render/optics-canvas.js';
import { buildGravityCardSpec } from '../ui/gravity-export.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeFakeCanvas(width = 360, height = 270) {
  const texts = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', globalAlpha: 1, font: '', textAlign: 'left',
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, fill() {}, stroke() {}, setLineDash() {},
    setTransform() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText(t) { texts.push(String(t)); },
  };
  return {
    width, height,
    parentElement: { getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }) },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
    setPointerCapture() {},
    addEventListener() {},
    removeEventListener() {},
    _texts: texts,
  };
}

test('Stage D: Muon stratified-quantile cohort matches sr.muonSurvival within ±1/N across presets and lifetimes', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const canvas = makeFakeCanvas();
  const mr = createMuonRenderer(canvas);
  mr.resize();

  const cases = [
    { h: 1917, beta: 0.994, tau0: 2.2e-6 },
    { h: 8848.86, beta: 0.994, tau0: 2.2e-6 },
    { h: 15000, beta: 0.994, tau0: 2.2e-6 },
    { h: 1917, beta: 0.99, tau0: 5.0e-6 },
    { h: 1917, beta: 0.98, tau0: 1.0e-6 },
  ];

  for (const N of [100, 500]) {
    for (const c of cases) {
      const res = engine.sr.muonSurvival(c.h, c.beta, c.tau0).value;
      mr.setState({
        height_m: c.h,
        beta: c.beta,
        gamma: res.gamma,
        tau0_us: c.tau0 * 1e6,
        classicalMeanRange_m: res.classicalMeanRange_m,
        relativisticMeanRange_m: res.relativisticMeanRange_m,
        classicalSurvival: res.classicalSurvivalFraction,
        relativisticSurvival: res.relativisticSurvivalFraction,
        cohortSize: N,
        frame: 'muon',
        progress: 1.0,
      });
      const counts = mr.getCohortCounts(1.0);
      assert.equal(counts.N, N);
      assert.ok(
        Math.abs(counts.clsAlive / N - res.classicalSurvivalFraction) <= 1 / N + 1e-9,
        `Classical cohort mismatch for h=${c.h}, N=${N}: ${counts.clsAlive}/${N} vs ${res.classicalSurvivalFraction}`,
      );
      assert.ok(
        Math.abs(counts.relAlive / N - res.relativisticSurvivalFraction) <= 1 / N + 1e-9,
        `Relativistic cohort mismatch for h=${c.h}, N=${N}: ${counts.relAlive}/${N} vs ${res.relativisticSurvivalFraction}`,
      );
    }
  }
  assert.ok(canvas._texts.some((t) => t.includes('MUON FRAME (CONTRACTED h/γ')));
  mr.destroy();
});

test('Stage D: Optics canvas renders Beloborodov NS bending and Peters-Mathews GW non-NR disclaimer', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const canvas = makeFakeCanvas();
  const r = createOpticsRenderer(canvas, engine.lensing);
  r.resize();

  const rsNS = engine.gr.schwarzschildRadiusFromGM(1.4 * engine.constants.GM_sun.value).value;
  const vis = engine.lensing.neutronStarSurfaceVisibility(10000, rsNS).value;
  r.setNsBending(vis);
  assert.ok(canvas._texts.some((t) => t.includes('BELOBORODOV (2002)')));
  assert.ok(canvas._texts.some((t) => t.includes('85.2%') || t.includes('85.3%')));

  canvas._texts.length = 0;
  const gw = engine.gr.gravitationalWaveBinaryQuadrupole({ m1Solar: 36, m2Solar: 29, separationOverRsTot: 3.0, distanceMpc: 410 }).value;
  r.setGwWaveform({
    label: 'GW150914', m1: 36, m2: 29, sepOverRs: 3.0, distMpc: 410,
    gwFreq_hz: gw.gwFreq_hz, strainAmplitude: gw.strainAmplitude, vOverC: gw.vOverC, isStrongFieldRegime: gw.isStrongFieldRegime,
  });
  assert.ok(canvas._texts.some((t) => t.includes('NOT NR')));
  assert.ok(canvas._texts.some((t) => t.includes('Leading-order quadrupole')));
  r.destroy();
});

test('Stage D: Gravity UI Muons tau0/honest bar, RK4 cache, NS compactness & Hulse-Taylor unclipped log sliders', async () => {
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
      // 1. Muons: honest Everest bar (1px, NOT 1%!), N=500, tau0 slider, dual frame parity
      gEl.querySelector('[data-gsub="muons"]').click();
      assert.equal(gView.getMuonRunning(), false);
      gEl.querySelector('#mu-ev').click();
      assert.equal(gEl.querySelector('#mu-cls-bar').style.height, '1px', 'Tiny classical Everest survival must not inflate to 1% bar');
      assert.ok(gEl.querySelector('#mu-cls-pct').textContent.includes('<0.01%'));

      gEl.querySelector('#mu-mw').click();
      const earthCounts = gView.getMuonCounts();
      gEl.querySelector('#mu-frame-muon').click();
      const muonCounts = gView.getMuonCounts();
      assert.deepEqual(earthCounts, muonCounts, 'Earth and Muon frames must yield identical survivor counts');
      assert.ok(gEl.querySelector('#mu-callout').textContent.includes('column contracts'));

      gEl.querySelector('#mu-n-500').click();
      assert.equal(gView.getMuonCounts().N, 500);

      const tauSlider = gEl.querySelector('#mu-tau');
      tauSlider.value = '50'; // 5.0 us
      tauSlider.dispatchEvent({ type: 'input' });
      assert.ok(gEl.querySelector('#mu-tau-lbl').textContent.includes('5.00 us'));
      assert.ok(gView.getMuonCounts().relAlive > earthCounts.relAlive * 4, 'Longer tau0 must increase survivor count');

      // Muon PNG card spec respects tau0
      const muCard = buildGravityCardSpec({
        activeSub: 'muons', engine, muonHeight_m: 1917, muonBeta: 0.994, muonTau0_s: 5.0e-6, getLadderExportData: () => ({}),
      });
      assert.ok(muCard.subtitle.includes('τ₀=5.00 us'));

      // 2. Orbits & Extreme Gravity: RK4 caching, phase scrub, NS compactness, Hulse-Taylor log sliders
      gEl.querySelector('[data-gsub="orbits"]').click();
      assert.equal(gView.getGwRunning(), false);
      const evals1 = gView.getOrbitEvalCount();
      assert.equal(evals1, 1);

      const scrub = gEl.querySelector('#gorb-scrub');
      scrub.value = '500';
      scrub.dispatchEvent({ type: 'input' });
      gEl.querySelector('#gext-mode-ns').click();
      gEl.querySelector('#gext-mode-gw').click();
      gEl.querySelector('#gext-mode-orbits').click();
      assert.equal(gView.getOrbitEvalCount(), 1, 'Scrub and mode switches must reuse cached RK4 orbit');

      const ell = gEl.querySelector('#gorb-ell');
      ell.value = '50';
      ell.dispatchEvent({ type: 'input' });
      assert.equal(gView.getOrbitEvalCount(), 2, 'Changing ellTilde must recompute RK4 orbit once');

      // Beloborodov NS compactness slider
      const nsComp = gEl.querySelector('#gns-compact');
      nsComp.value = '100';
      nsComp.dispatchEvent({ type: 'input' });
      assert.ok(gEl.querySelector('#gns-metrics').textContent.includes('55.6%'));
      gEl.querySelector('#gns-preset-14').click();
      assert.equal(gView.getExtVisualMode(), 'ns-bending');
      assert.ok(gEl.querySelector('#gns-metrics').textContent.includes('85.2%') || gEl.querySelector('#gns-metrics').textContent.includes('85.3%'));

      // Hulse-Taylor wide binary log sliders must NOT clip 230,000 r_s or 6.4 kpc
      gEl.querySelector('[data-gwid="hulse-taylor"]').click();
      assert.equal(gView.getGwState().wideLog, true);
      assert.equal(gView.getGwState().sepOverRs, 230000);
      assert.equal(gView.getGwState().distMpc, 0.0064);
      assert.ok(gEl.querySelector('#ggw-sep-lbl').textContent.includes('230,000 r_s'));
      assert.ok(gEl.querySelector('#ggw-dist-lbl').textContent.includes('6.4 kpc'));
      // Dragging slightly in wide log mode stays near 230k r_s (no jump to 3 r_s!)
      const sepSlider = gEl.querySelector('#ggw-sep');
      sepSlider.value = String(Number(sepSlider.value) - 10);
      sepSlider.dispatchEvent({ type: 'input' });
      assert.ok(gView.getGwState().sepOverRs > 100000, `Wide log drag must stay near Hulse-Taylor scale, got ${gView.getGwState().sepOverRs}`);
      assert.ok(gEl.textContent.includes('NOT') && gEl.textContent.includes('numerical-relativity'));

      // sw.js precache & version hold
      const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      assert.ok(sw.includes("'./render/muon-canvas.js'"));
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
      assert.ok(semverToVersionCode(pkg.version) >= 60000);
    } finally {
      gView.destroy();
    }
  });
});
