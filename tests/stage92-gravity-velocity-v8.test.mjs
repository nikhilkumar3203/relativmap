import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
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

test('Stage 3 Gravity 2.0: sticky viewport across 7 subtabs, Flamm vs Shadow exclusivity, -GM/r^2 vectors, Insight WHY, Compare A/B & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountGravityView(panel, {
      engine,
      inspector,
      toast,
      exportDialog: null,
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'Gravity must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#g-viewport-stage-wrap .guide-points').length, 0);

      // Subtab canvas visibility tracks only the active stage inside the dock
      assert.notEqual(panel.querySelector('#g-stage-ladder').style.display, 'none');
      assert.equal(panel.querySelector('#g-stage-spacetime').style.display, 'none');

      panel.querySelector('[data-gsub="spacetime"]').click();
      assert.equal(panel.querySelector('#g-panel-spacetime').style.display, 'flex');
      assert.equal(panel.querySelector('#g-stage-spacetime').style.display, 'block');
      assert.equal(panel.querySelector('#g-stage-ladder').style.display, 'none');

      // Layers drawer: Flamm Slice vs Scale-Shadow Ring mutual exclusion + -GM/r^2 Vector field + opacity
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="flamm-slice"]').classList.contains('active'), true);

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="scale-shadow"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="scale-shadow"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="flamm-slice"]').classList.contains('active'), false);
      assert.ok(panel.querySelector('#st-mode-shadow').className.includes('active'));
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="grav-field"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="grav-field"]').classList.contains('active'), true);
      const vecOpacity = dock.querySelector('[data-layer-opacity="grav-field"]');
      assert.ok(vecOpacity);
      vecOpacity.value = '0.45';
      dock.dispatchEvent({ type: 'input', target: vecOpacity });

      // Reverse UI toggle updates LayerManager cleanly
      panel.querySelector('#st-mode-flamm').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="flamm-slice"]').classList.contains('active'), true);

      // Insight drawer on Spacetime explicitly distinguishes Flamm slice from rubber gravity funnel
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const stInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(stInsight.includes('WHY:') && stInsight.includes('NOT a rubber funnel'));

      // Presets: load Eddington 1919 preset -> switches to eclipse & verifies curve-gr / curve-newton layer sync
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="eddington-limb"]') });
      assert.equal(panel.querySelector('#g-panel-eclipse').style.display, 'flex');
      assert.equal(panel.querySelector('#g-stage-eclipse').style.display, 'block');
      assert.ok(panel.querySelector('#gecl-b-lbl').textContent.includes('1.05'));

      // Bidirectional Eclipse layer toggle
      panel.querySelector('#gecl-nw').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="curve-newton"]').classList.contains('active'), false);

      // Compare A <-> B on Clock Ladder across two altitudes
      panel.querySelector('[data-gsub="ladder"]').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      panel.querySelector('[data-h="408000"]').click(); // ISS 408 km
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Net Offset') && cmpText.includes('GR Potential Gain'));

      // Orbits Rosette preset & Insight
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="rosette-precession"]') });
      assert.equal(panel.querySelector('#g-panel-orbits').style.display, 'flex');
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      assert.ok(dock.querySelector('[data-drawer="insight"]').textContent.includes('precess'));
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});

test('Stage 3 Velocity 2.0: sticky viewport across 5 subtabs, Ruler vs Terrell exclusivity, Andromeda & Collisions Compare/Presets & teardown', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountVelocityView(panel, {
      engine,
      inspector,
      toast,
      exportDialog: null,
    });

    try {
      const dock = panel.querySelector('.rm-viewport-dock');
      assert.ok(panel.classList.contains('rm-has-adaptive'));
      assert.ok(dock, 'Velocity must mount inside shared sticky dock');
      assert.equal(panel.querySelectorAll('#vel-viewport-stage-wrap .guide-points').length, 0);

      // Motion starts on Ruler-Frame MEASUREMENT canvas
      assert.equal(panel.querySelector('#vel-meas-stage').style.display, 'block');
      assert.equal(panel.querySelector('#vel-opt-stage').style.display, 'none');

      // Layers drawer: toggle Terrell Camera View OPTICAL -> swaps stage & warns about exclusivity
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="terrell-optical"]') });
      assert.equal(dock.querySelector('[data-layer-toggle="terrell-optical"]').classList.contains('active'), true);
      assert.equal(dock.querySelector('[data-layer-toggle="ruler-frame"]').classList.contains('active'), false);
      assert.equal(panel.querySelector('#vel-opt-stage').style.display, 'block');
      assert.equal(panel.querySelector('#vel-meas-stage').style.display, 'none');
      assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));

      // Insight separates optical Terrell rotation from equal-time Lorentz contraction
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
      const optInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(optInsight.includes('Terrell') && optInsight.includes('WHY:') && optInsight.includes('MEASUREMENT'));

      // Switch to Doppler tab -> only doppler stage displays; Insight explains 90-deg emit vs obs difference
      panel.querySelector('[data-vsub="doppler"]').click();
      assert.equal(panel.querySelector('#vel-doppler-stage').style.display, 'block');
      assert.equal(panel.querySelector('#vel-opt-stage').style.display, 'none');
      const dopInsight = dock.querySelector('[data-drawer="insight"]').textContent;
      assert.ok(dopInsight.includes('emit') && dopInsight.includes('obs'));

      // Presets: load Andromeda walk -> moves to Spacetime & activates Andromeda stage
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="andromeda-walk"]') });
      assert.equal(panel.querySelector('#v-panel-spacetime').style.display, 'flex');
      assert.equal(panel.querySelector('#vel-andromeda-stage').style.display, 'block');
      assert.equal(panel.querySelector('#vel-boost-stage').style.display, 'none');

      // Compare A <-> B on Motion rapidities (0.5c vs 0.866c)
      panel.querySelector('[data-vsub="motion"]').click();
      panel.querySelector('[data-beta="0.5"]').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
      panel.querySelector('[data-beta="0.86602540378"]').click();
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
      const cmpText = dock.querySelector('[data-drawer="compare"]').textContent;
      assert.ok(cmpText.includes('Lorentz') && cmpText.includes('Length Ratio'));

      // Presets: load Sticky Mass Creation -> switches to Collisions & shows Delta-M in summary strip
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="sticky-mass"]') });
      assert.equal(panel.querySelector('#v-panel-collisions').style.display, 'flex');
      assert.equal(panel.querySelector('#vel-col-stage').style.display, 'block');
      assert.ok(dock.querySelector('.rm-viewport-summary').textContent.includes('3.333 kg'));
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});
