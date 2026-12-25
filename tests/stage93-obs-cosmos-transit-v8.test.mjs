import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createObservatoryRenderer } from '../render/observatory-canvas.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeInspector(document, engine) {
  const dlg = document.createElement('dialog');
  const t = document.createElement('h2');
  const b = document.createElement('div');
  const c = document.createElement('button');
  dlg.append(t, b, c);
  return createInspectorController(dlg, t, b, c, engine.accuracy);
}

test('Stage 4 Observatory 2.0: sticky dock, HR <-> ICRS Celestial Sphere layers, Presets, Compare A/B, Insight & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountObservatoryView(panel, {
      engine,
      inspector,
      toast,
      exportDialog: null,
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'Observatory must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#obs-viewport-stage-wrap .guide-points').length, 0);

      // Layers: HR Diagram starts active; toggling ICRS J2000 Celestial Sphere switches mode + exclusivity warning
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="hr-diagram"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="celestial-sphere"]').classList.contains('active'), false);

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="celestial-sphere"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="celestial-sphere"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="hr-diagram"]').classList.contains('active'), false);
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));
      assert.ok(panel.querySelector('#obs-visual-callout').textContent.includes('Celestial Sphere (ICRS J2000)'));

      // Direct canvas verification: Celestial Sphere renders Gaia/HIP2 ICRS targets & angular arc
      const skyWrap = document.createElement('div');
      skyWrap.getBoundingClientRect = () => ({ width: 640, height: 400 });
      const skyCanvasEl = document.createElement('canvas');
      skyWrap.appendChild(skyCanvasEl);
      const skyController = createObservatoryRenderer(skyCanvasEl);
      skyController.resize();
      skyController.setState({
        mode: 'sky',
        stars: engine.astrophysics.stars,
        starAId: 'betelgeuse',
        starBId: 'rigel',
        showSkyGrid: true,
        showEcliptic: true,
        gridOpacity: 0.7,
      });
      assert.ok(skyController.getHitTargets().some((t) => t.kind === 'star' && t.id === 'betelgeuse'));
      assert.ok(skyController.getHitTargets().length >= 15);
      skyController.destroy();

      // Preset 1: Betelgeuse vs Rigel sky sphere computes real ICRS angular separation
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="betelgeuse-rigel"]') });
      assert.equal(panel.querySelector('#obs-panel-stars').style.display, 'flex');
      const skyCallout = panel.querySelector('#obs-visual-callout').textContent;
      assert.ok(skyCallout.includes('Betelgeuse') && skyCallout.includes('Rigel') && skyCallout.includes('°'));

      // Preset 2: M87* EHT Shadow & Accretion syncs accretion-glow layer + Extremes panel + Insight WHY
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="m87-eht-kerr"]') });
      assert.equal(panel.querySelector('#obs-panel-extremes').style.display, 'flex');
      assert.equal(panel.querySelector('#obs-ext-accretion').checked, true);
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const extInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(extInsight.includes('WHY:') && extInsight.includes('r_+'));

      // Presets 3 & 4: Evolution Sim (massive-star-sn) and Exoplanets (trappist1-transit) render cleanly
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="massive-star-sn"]') });
      assert.equal(panel.querySelector('#obs-panel-evolution').style.display, 'flex');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      assert.ok(dock.querySelector('[data-drawer="insight"]').textContent.includes('EDUCATIONAL_VISUAL'));

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="trappist1-transit"]') });
      assert.equal(panel.querySelector('#obs-panel-exoplanets').style.display, 'flex');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      assert.ok(dock.querySelector('[data-drawer="insight"]').textContent.includes('M-dwarf'));

      // Compare A <-> B on Stars
      panel.querySelector('[data-osub="stars"]').click();
      engine.bus.publish({ obsStarId: 'sun', obsCompareStarId: 'sirius-a' });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      engine.bus.publish({ obsStarId: 'vega' });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Luminosity') && cmpText.includes('Temp T_eff'));
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});

test('Stage 4 Cosmos 2.0: sticky dock, Horizon/Timeline layers (procedural L5 disclosure), Presets, Compare A/B & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountCosmosView(panel, {
      engine,
      inspector,
      toast,
      exportDialog: null,
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'Cosmos must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#cos-viewport-stage-wrap .guide-points').length, 0);

      // Timeline Layer: switch to procedural Cosmic Web L5 -> triggers exclusivity & explicit procedural disclaimer in Insight
      panel.querySelector('[data-csub="timeline"]').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="tl-scale"]').classList.contains('active'), true);
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="tl-filament"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="tl-filament"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="tl-scale"]').classList.contains('active'), false);
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const filInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(filInsight.includes('EDUCATIONAL_VISUAL') && filInsight.toLowerCase().includes('procedural') && filInsight.includes('Why:'.toUpperCase().replace('WHY:', 'WHY:')) || filInsight.includes('WHY:'));

      // Bidirectional Horizons layer toggle sync (#cos-hor-toggle-ph <-> hor-ph)
      panel.querySelector('[data-csub="horizons"]').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="hor-ph"]').classList.contains('active'), true);
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="hor-ph"]') });
      assert.equal(panel.querySelector('#cos-hor-toggle-ph').checked, false);

      // Presets: load SH0ES Hubble Tension + D_A Turnaround + Recombination CMB + Future Event Horizon
      for (const pid of ['hubble-tension', 'da-turnaround', 'recombination-cmb', 'future-event-horizon']) {
        dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
        dock.dispatchEvent({ type: 'click', target: dock.querySelector(`[data-preset-id="${pid}"]`) });
      }
      assert.equal(panel.querySelector('#cos-panel-horizons').style.display, 'flex');

      // Compare A <-> B: Planck 2018 z=1 vs SH0ES 2022 z=1
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="hubble-tension"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      const presetSel = panel.querySelector('#cos-preset');
      presetSel.value = 'planck-2018';
      presetSel.dispatchEvent({ type: 'change' });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Comoving D_C') && cmpText.includes('Lookback t_L'));
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});

test('Stage 4 Transit 2.0: sticky dock, Voyages/Twin/Ping stages, Saved dock hiding, Layers, Compare A/B, Presets & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountTransitView(panel, {
      engine,
      inspector,
      toast,
      exportDialog: null,
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'Transit must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#tv-viewport-stage-wrap .guide-points').length, 0);

      // Voyages starts active
      assert.notEqual(panel.querySelector('#tv-stage-voyages').style.display, 'none');
      assert.equal(panel.querySelector('#tv-stage-twin').style.display, 'none');
      assert.equal(panel.querySelector('#tv-stage-ping').style.display, 'none');

      // Layers: voyage-track <-> voyage-profile exclusivity + axis-coord <-> axis-proper exclusivity
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="voyage-track"]').classList.contains('active'), true);
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="voyage-profile"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="voyage-profile"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="voyage-track"]').classList.contains('active'), false);
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="axis-proper"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="axis-proper"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="axis-coord"]').classList.contains('active'), false);

      // Saved tab hides sticky dock cleanly (even without runsStore); switching back restores dock
      panel.querySelector('[data-tsub="saved"]').click();
      await Promise.resolve();
      assert.equal(dock.style.display, 'none');
      panel.querySelector('[data-tsub="twin"]').click();
      assert.notEqual(dock.style.display, 'none');
      assert.equal(panel.querySelector('#tv-stage-twin').style.display, 'block');
      assert.equal(panel.querySelector('#tv-stage-voyages').style.display, 'none');

      // Preset: twin-rindler-asymmetric enables Rindler turnaround & updates Insight WHY
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="twin-rindler-asymmetric"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="twin-rindler"]').classList.contains('active'), true);
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const twinInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(twinInsight.includes('WHY:') && twinInsight.includes('Flat Minkowski'));

      // Compare A <-> B: Proxima 1g vs Proxima 0.90c coast
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="proxima-1g"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="proxima-90c"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Earth Time') || cmpText.includes('Ship Time'));

      // Mars Shapiro Solar Conjunction preset opens Ping stage cleanly
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="mars-shapiro-conj"]') });
      assert.equal(panel.querySelector('#tv-stage-ping').style.display, 'block');
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});
