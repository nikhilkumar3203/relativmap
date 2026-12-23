import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTestInspector(document, engine) {
  return createInspectorController(
    document.createElement('dialog'),
    document.createElement('h2'),
    document.createElement('div'),
    document.createElement('button'),
    engine.accuracy,
  );
}

test('Atlas UI: 4 subtabs, DMS/DD manual coordinate plot, WHY drawers, challenges, 3D compare & destroy()', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeTestInspector(document, engine);
    const atlasEl = document.createElement('section');
    document.body.appendChild(atlasEl);

    const view = mountAtlasView(atlasEl, {
      engine,
      countriesTopo: topo110,
      inspector,
      toast,
      onGazetteerChange() {},
      exportDialog: null,
    });

    // Cycle all 4 subtabs cleanly
    for (const sub of ['coords', 'geodesy', 'compare', 'explorer']) {
      atlasEl.querySelector(`[data-asub="${sub}"]`).click();
      assert.equal(atlasEl.querySelector(`#atlas-panel-${sub}`).style.display, 'flex');
    }

    // Coordinates subtab: switch to DMS, apply Tokyo-like coordinate manually, verify metrics
    atlasEl.querySelector('[data-asub="coords"]').click();
    atlasEl.querySelector('[data-coordfmt="dms"]').click();
    atlasEl.querySelector('#atlas-dms-lat-d').value = '35';
    atlasEl.querySelector('#atlas-dms-lat-m').value = '40';
    atlasEl.querySelector('#atlas-dms-lat-s').value = '34';
    atlasEl.querySelector('#atlas-dms-lat-h').value = 'N';
    atlasEl.querySelector('#atlas-dms-lon-d').value = '139';
    atlasEl.querySelector('#atlas-dms-lon-m').value = '39';
    atlasEl.querySelector('#atlas-dms-lon-s').value = '1';
    atlasEl.querySelector('#atlas-dms-lon-h').value = 'E';
    atlasEl.querySelector('#atlas-coord-elev').value = '45';
    atlasEl.querySelector('#atlas-coord-apply').click();
    assert.equal(engine.bus.getSnapshot().destId, 'custom-tap-pin');
    assert.ok(atlasEl.querySelector('#atlas-coord-metrics').textContent.includes('Geodetic'));
    assert.ok(atlasEl.querySelector('#atlas-pin-intel').textContent.includes('Origin (A)'));

    // Geodesy subtab: preset 45 deg + challenge interaction + WHY drawers
    atlasEl.querySelector('[data-asub="geodesy"]').click();
    atlasEl.querySelector('[data-geopreset="45"]').click();
    assert.ok(atlasEl.querySelector('#atlas-geodesy-metrics').textContent.includes('11.545'));
    const challengeChoice = atlasEl.querySelector('#atlas-challenges-list .pill-btn');
    challengeChoice.click();
    assert.ok(atlasEl.querySelector('#atlas-challenges-list').textContent.includes('PASS') || atlasEl.querySelector('#atlas-challenges-list').textContent.includes('REVIEW'));

    // Compare subtab: 3D compare + scale ladder + orbital shell
    atlasEl.querySelector('[data-asub="compare"]').click();
    assert.ok(atlasEl.querySelector('#atlas-compare-3d').textContent.includes('Exact 3D ECEF Chord'));
    assert.ok(atlasEl.querySelector('#atlas-scale-links').textContent.includes('Moon:'));

    view.onHide();
    view.destroy();
  });
});

test('Atlas Cross-Menu Integration: minimal caller patches publish valid atlasIntent & banner', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeTestInspector(document, engine);
    const runsStore = await createRunsStore();

    const atlasEl = document.createElement('section');
    const velEl = document.createElement('section');
    const gravEl = document.createElement('section');
    const obsEl = document.createElement('section');
    const cosEl = document.createElement('section');
    const trEl = document.createElement('section');
    document.body.append(atlasEl, velEl, gravEl, obsEl, cosEl, trEl);

    const atlas = mountAtlasView(atlasEl, { engine, countriesTopo: topo110, inspector, toast, onGazetteerChange() {}, exportDialog: null });
    const vel = mountVelocityView(velEl, { engine, inspector, toast, exportDialog: null });
    const grav = mountGravityView(gravEl, { engine, inspector, toast, exportDialog: null });
    const obs = mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    const cos = mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    const tr = mountTransitView(trEl, { engine, inspector, toast, runsStore, exportDialog: null });

    velEl.querySelector('#vel-send-atlas').click();
    assert.equal(engine.bus.getSnapshot().activeWorkspace, 'atlas');
    assert.equal(engine.bus.getSnapshot().atlasIntent.sourceWorkspace, 'velocity');
    assert.equal(atlasEl.querySelector('#atlas-handoff-banner').style.display, 'flex');

    gravEl.querySelector('#gl-open-atlas').click();
    assert.equal(engine.bus.getSnapshot().atlasIntent.sourceWorkspace, 'gravity');
    assert.equal(atlasEl.querySelector('#atlas-panel-geodesy').style.display, 'flex');

    obsEl.querySelector('[data-osub="galaxies"]').click();
    obsEl.querySelector('#obs-gal-atlas-btn').click();
    assert.equal(engine.bus.getSnapshot().atlasIntent.sourceWorkspace, 'observatory');
    assert.equal(atlasEl.querySelector('#atlas-panel-coords').style.display, 'flex');

    cosEl.querySelector('[data-csub="compare"]').click();
    cosEl.querySelector('.bench-row .btn')?.click(); // First bridge button or find Atlas bridge explicitly:
    const cosAtlasBtn = Array.from(cosEl.querySelectorAll('button')).find((b) => b.textContent.includes('Return to Atlas Globe'));
    cosAtlasBtn.click();
    assert.equal(engine.bus.getSnapshot().atlasIntent.sourceWorkspace, 'cosmos');
    assert.equal(atlasEl.querySelector('#atlas-panel-compare').style.display, 'flex');

    trEl.querySelector('#tv-atlas-btn').click();
    assert.equal(engine.bus.getSnapshot().atlasIntent.sourceWorkspace, 'transit');

    atlas.destroy();
    vel.destroy?.();
    grav.destroy?.();
    obs.destroy?.();
    cos.destroy?.();
    tr.destroy?.();
  });
});
