import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { decodeWorldCountries } from '../render/projections.js';
import { createGlobeRenderer } from '../render/globe-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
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

test('Stage 2 Atlas 2.0: sticky viewport, EGM96/Somigliana exclusivity, 11-deg dipole, clickable satellites, UTC timeline & linked altitude lab', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountAtlasView(panel, {
      engine,
      countriesTopo: topo110,
      inspector,
      toast,
      onGazetteerChange() {},
      exportDialog: null,
    });
    try {

    const dock = panel.querySelector('.rm-viewport-dock');
    assert.ok(panel.classList.contains('rm-has-adaptive'));
    assert.ok(dock, 'Persistent sticky dock must mount');
    // Sticky dock stays lean: zero inline guide-points stuffed inside `#atlas-vp-wrap`
    assert.equal(panel.querySelectorAll('#atlas-vp-wrap .guide-points').length, 0);

    // Viewport switch between Globe and Meridian Slice (plus auto-switch on Geodesy tab)
    panel.querySelector('[data-asub="geodesy"]').click();
    assert.equal(panel.querySelector('#atlas-geodesy-stage-wrap').style.display, '');
    panel.querySelector('#atlas-vp-view-globe').click();
    assert.equal(panel.querySelector('#atlas-globe-stage-wrap').style.display, '');
    panel.querySelector('[data-asub="explorer"]').click();

    // Open Layers drawer and test EGM96 vs Somigliana mutual exclusion + opacity slider + 11-deg dipole + atmosphere
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="layers"]') });
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="egm96-geoid"]') });
    assert.equal(dock.querySelector('[data-layer-toggle="egm96-geoid"]').classList.contains('active'), true);

    const egmOpacity = dock.querySelector('[data-layer-opacity="egm96-geoid"]');
    assert.ok(egmOpacity);
    egmOpacity.value = '0.3';
    dock.dispatchEvent({ type: 'input', target: egmOpacity });

    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="somigliana-g"]') });
    assert.equal(dock.querySelector('[data-layer-toggle="somigliana-g"]').classList.contains('active'), true);
    assert.equal(dock.querySelector('[data-layer-toggle="egm96-geoid"]').classList.contains('active'), false);
    assert.ok(dock.querySelector('.rm-layer-warn').textContent.includes('disables incompatible layer'));

    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="dipole-mag"]') });
    assert.equal(dock.querySelector('[data-layer-toggle="dipole-mag"]').classList.contains('active'), true);
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-layer-toggle="atmosphere"]') });
    assert.equal(dock.querySelector('[data-layer-toggle="atmosphere"]').classList.contains('active'), true);

    // Apply Sea <-> Everest preset -> height controls & 1d/1y/100y clock offset bars respond live
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-preset-id="sea-everest"]') });
    assert.equal(panel.querySelector('#atlas-height-controls').style.display, 'block');
    const altCmpTxt = panel.querySelector('#atlas-alt-compare').textContent;
    assert.ok(altCmpTxt.includes('1 Day') && altCmpTxt.includes('1 Year') && altCmpTxt.includes('100 Years'));
    assert.ok(altCmpTxt.includes('rotating geoid') && altCmpTxt.includes('W0') && altCmpTxt.includes('Somigliana'));

    // Direct elevation slider updates metrics & offset bars synchronously under Node (debounceMs: 0)
    const altASlider = panel.querySelector('#atlas-alt-a-slider');
    const altBSlider = panel.querySelector('#atlas-alt-b-slider');
    altASlider.value = '0';
    altASlider.dispatchEvent({ type: 'input' });
    altBSlider.value = '15000';
    altBSlider.dispatchEvent({ type: 'input' });
    assert.ok(panel.querySelector('#atlas-alt-b-lbl').textContent.includes('15000 m'));

    // Compare A vs B across altitude shifts
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="compare"]') });
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="A"]') });
    altBSlider.value = '1000';
    altBSlider.dispatchEvent({ type: 'input' });
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-compare-capture="B"]') });
    assert.ok(dock.querySelector('[data-drawer="compare"]').textContent.includes('Height Clock Shift'));

    // Insight drawer WHY & equation
    dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="insight"]') });
    assert.ok(dock.querySelector('[data-drawer="insight"]').textContent.includes('WHY:'));

    // UTC timeline step advances Solar label cleanly
    const prevUtc = panel.querySelector('#atlas-utc-lbl').textContent;
    dock.querySelector('.rm-tl-next').dispatchEvent({ type: 'click' });
    assert.notEqual(panel.querySelector('#atlas-utc-lbl').textContent, prevUtc);

    // Direct satellite tap inside globe renderer hits onSelectOrbit cleanly
    const canvas = document.createElement('canvas');
    const parentWrap = document.createElement('div');
    parentWrap.getBoundingClientRect = () => ({ width: 320, height: 220, left: 0, top: 0 });
    canvas.getBoundingClientRect = () => ({ width: 320, height: 220, left: 0, top: 0 });
    parentWrap.appendChild(canvas);
    let selectedOrbit = null;
    const gr = createGlobeRenderer(canvas, decodeWorldCountries(topo110), {
      onSelectOrbit(sat) { selectedOrbit = sat; },
    });
    gr.resize();
    gr.setState({
      mode: 'orthographic',
      rotation: [0, 0, 0],
      orbitMarkers: [{ id: 'orb-iss', name: 'ISS (Zarya)', shortTag: 'ISS', lon: 0, lat: 0, inclinationDeg: 51.6, elevation_m: 408000 }],
    });
    canvas.dispatchEvent({ type: 'pointerdown', clientX: 160, clientY: 110, pointerId: 1 });
    canvas.dispatchEvent({ type: 'pointerup', clientX: 160, clientY: 110, pointerId: 1 });
    assert.equal(selectedOrbit?.id, 'orb-iss');
    gr.destroy();
    } finally {
      view.destroy();
    }
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});
