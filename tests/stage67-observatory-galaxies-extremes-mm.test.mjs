import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createObservatoryRenderer } from '../render/observatory-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 640, h = 400) {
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
    strokeRect() {},
    rect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    stroke() {},
    fill() {},
    fillText(t) {
      texts.push(String(t));
    },
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    texts,
    parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
    getContext: () => ctx,
  };
}

test('Stage D canvas renders all 6 galaxy morphologies, tappable galaxy dots, compact scale strip, and 8 MM tiles', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const c = makeStubCanvas(640, 400);
  const renderer = createObservatoryRenderer(c);
  renderer.resize();

  const kinds = ['spiral', 'elliptical', 'lenticular', 'irregular', 'dwarf', 'quasar'];
  const pts = kinds.map((k, i) => ({
    id: `g-${k}`,
    name: `Gal ${k}`,
    kind: k,
    plotDL_Mpc: Math.pow(10, i - 1),
    diameter_kpc: 5 + i * 10,
  }));
  for (const k of kinds) {
    c.texts.length = 0;
    renderer.setState({
      mode: 'galaxies',
      galaxyPoints: pts,
      galaxyAId: `g-${k}`,
      galaxyBId: 'g-spiral',
      obsAppearance: { angularArcsec: 12, diffractionLimit_arcsec: 0.1, isResolvedByAperture: true },
    });
    assert.ok(c.texts.some((t) => t.includes('Class schematic')));
    assert.ok(renderer.getHitTargets().filter((h) => h.kind === 'galaxy').length === 6);
  }

  c.texts.length = 0;
  renderer.setState({
    mode: 'extremes',
    extremeObj: eng.astrophysics.getExtreme('sgr-a-star-ext'),
    extremeData: { isBlackHole: true, rs_m: 1.27e10, rPlus_m: 1e10, photon_m: 1.5e10, isco_m: 3e10, spinChi: 0.9, horizonTidal_g: 1e-4, spaghettifiesOutsideHorizon: false },
    extShowAccretion: true,
    extScaleRefs: [
      { label: 'Sirius B', compactness: 0.0005, color: '#E2E8F0' },
      { label: 'Crab Pulsar', compactness: 0.41, color: '#38BDF8' },
      { label: 'Sgr A*', compactness: 1.0, color: '#EF4444' },
    ],
  });
  assert.ok(c.texts.some((t) => t.includes('ILLUSTRATIVE accretion')));
  assert.ok(c.texts.some((t) => t.includes('Sirius B')) && c.texts.some((t) => t.includes('Crab Pulsar')) && c.texts.some((t) => t.includes('Sgr A*')));

  c.texts.length = 0;
  const ev = eng.astrophysics.getEvent('gw170817');
  renderer.setState({ mode: 'multimessenger', mmEvent: ev, mmChannelKey: 'gw', mmPhoton: null });
  const mmHits = renderer.getHitTargets().filter((h) => h.kind === 'mmChannel');
  assert.equal(mmHits.length, 8);
  assert.ok(c.texts.some((t) => t.includes('+1.7 s')));
  const first = mmHits[0];
  assert.equal(renderer.getHitTarget(first.rect.x + 5, first.rect.y + 5)?.id, 'gw');
  renderer.destroy();
});

test('Observatory Stage D wires challenges, Moon 31′ compare, aperture slider, Etherington toggle, accretion toggle, schema preview & 6 PNG buttons', async () => {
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

    // 1. All 6 science tab PNG export buttons exist
    ['#obs-export-star', '#obs-export-evo', '#obs-export-exo', '#obs-export-gal', '#obs-export-ext', '#obs-export-mm'].forEach((id) => {
      assert.ok(el.querySelector(id), `Missing export button ${id}`);
    });

    // 2. Predict-First Discovery Challenges (4 live-computed prompts)
    assert.ok(el.querySelector('#obs-challenges-list'));
    el.querySelector('[data-chopt="ch-wd-dim-0"]').click();
    assert.ok(el.querySelector('#obs-challenges-list').textContent.includes('Correct'));
    el.querySelector('[data-chopt="ch-transit-dip-0"]').click();
    assert.ok(el.querySelector('#obs-challenges-list').textContent.includes('TRAPPIST-1e'));

    // 3. Galaxies: Moon 31' ratio, continuous aperture slider, Etherington toggle
    el.querySelector('[data-osub="galaxies"]').click();
    assert.ok(el.querySelector('#obs-gal-metrics').textContent.includes('Full Moon'));
    const apSlider = el.querySelector('#obs-obs-ap-slider');
    apSlider.value = '1000';
    apSlider.dispatchEvent({ type: 'input' });
    assert.ok(el.querySelector('#obs-obs-ap-lbl').textContent.includes('km'));
    el.querySelector('#obs-gal-a').value = 'gn-z11';
    el.querySelector('#obs-gal-a').dispatchEvent({ type: 'change' });
    const ethChk = el.querySelector('#obs-obs-etherington');
    ethChk.checked = false;
    ethChk.dispatchEvent({ type: 'change' });
    assert.ok(el.querySelector('#obs-obs-metrics').textContent.includes('Naive Off'));
    ethChk.checked = true;
    ethChk.dispatchEvent({ type: 'change' });

    // 4. Extremes accretion toggle
    el.querySelector('[data-osub="extremes"]').click();
    const accChk = el.querySelector('#obs-ext-accretion');
    accChk.checked = true;
    accChk.dispatchEvent({ type: 'change' });
    assert.equal(el.querySelector('#obs-ext-acc-wrap').style.display, 'inline-flex');

    // 5. Data Packs schema preview
    el.querySelector('[data-osub="datapacks"]').click();
    assert.ok(el.querySelector('#obs-dp-schema-preview').textContent.includes('"datasetId"'));

    handle.onHide();
    handle.destroy();
  });
});
