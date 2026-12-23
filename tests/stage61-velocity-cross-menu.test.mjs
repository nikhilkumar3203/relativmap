import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Velocity Stage B minimal caller patches: Cosmos, Transit, Timeflow, and Observatory round-trip cleanly', async () => {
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

    const velEl = document.createElement('section');
    const cosEl = document.createElement('section');
    const trEl = document.createElement('section');
    const obsEl = document.createElement('section');
    const tfEl = document.createElement('section');
    document.body.append(velEl, cosEl, trEl, obsEl, tfEl);

    const velHandle = mountVelocityView(velEl, { engine, inspector, toast, exportDialog: null });
    mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    const trHandle = mountTransitView(trEl, { engine, inspector, toast, runsStore, exportDialog: null });
    mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    const tfHandle = mountTimeflowView(tfEl, { engine, inspector, toast, runsStore, exportDialog: null, storageAdapter: null });

    // 1. Cosmos -> Velocity (FLRW contrast banner in Doppler sub-tab)
    const cosBridgeBtns = Array.from(cosEl.querySelectorAll('button')).filter((b) =>
      String(b.textContent).includes('in Velocity'),
    );
    assert.ok(cosBridgeBtns.length >= 1, 'Expected Cosmos Velocity bridge button');
    cosBridgeBtns[0].click();
    let snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'velocity');
    assert.equal(snap.velocityIntent?.sourceWorkspace, 'cosmos');
    assert.equal(snap.velocityIntent?.mechanismTag, 'COSMO_EXPANSION_CONTRAST');
    assert.equal(velEl.querySelector('#v-panel-doppler').style.display, 'flex');
    assert.ok(velEl.querySelector('#vel-banner-body').textContent.includes('metric expansion'));

    // 2. Velocity -> Transit (syncs rapidity safely into Twin Lab beta)
    velEl.querySelector('[data-beta="0.5"]').click();
    velEl.querySelector('#vel-send-transit').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'transit');
    assert.equal(trEl.querySelector('#t-panel-twin').style.display, 'flex');
    assert.equal(trEl.querySelector('#tw-beta').value, '500');

    // 3. Observatory -> Velocity (galaxy Doppler contrast, including GN-z11 Lyman-alpha check)
    engine.bus.publish({ obsGalaxyId: 'm87-galaxy' });
    obsEl.querySelector('#obs-gal-velocity-btn').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'velocity');
    assert.equal(snap.velocityIntent?.sourceWorkspace, 'observatory');
    assert.equal(velEl.querySelector('#v-panel-doppler').style.display, 'flex');

    // 4. Timeflow -> Velocity (live body orbital speed into Motion sub-tab)
    tfEl.querySelector('#tf-velocity-btn').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'velocity');
    assert.equal(snap.velocityIntent?.sourceWorkspace, 'timeflow');
    assert.equal(snap.velocityIntent?.mechanismTag, 'ORBITAL_SPEED');
    assert.equal(velEl.querySelector('#v-panel-motion').style.display, 'flex');
    assert.ok(velEl.querySelector('#vel-banner-title').textContent.includes('Timeflow:'));

    // Clean teardown
    velHandle.destroy();
    trHandle.onHide();
    tfHandle.onHide();
  });
});
