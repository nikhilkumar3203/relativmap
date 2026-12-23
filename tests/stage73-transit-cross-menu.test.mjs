import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Transit Stage B minimal caller patches: Velocity, Observatory, and Cosmos send typed transitIntent safely', async () => {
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
    const trEl = document.createElement('section');
    const velEl = document.createElement('section');
    const obsEl = document.createElement('section');
    const cosEl = document.createElement('section');
    document.body.append(trEl, velEl, obsEl, cosEl);

    const trHandle = mountTransitView(trEl, { engine, inspector, toast, runsStore, exportDialog: null });
    mountVelocityView(velEl, { engine, inspector, toast, exportDialog: null });
    const obsHandle = mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    const cosHandle = mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });

    // 1. Velocity -> Transit (twin)
    velEl.querySelector('[data-beta="0.5"]').click();
    velEl.querySelector('#vel-send-transit').click();
    let snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'transit');
    assert.equal(snap.transitIntent?.sourceWorkspace, 'velocity');
    assert.equal(trEl.querySelector('#t-panel-twin').style.display, 'flex');
    assert.equal(trEl.querySelector('#tv-handoff-banner').style.display, 'flex');

    // 2. Observatory Star -> Transit (voyages)
    obsEl.querySelector('[data-osub="stars"]').click();
    engine.bus.publish({ obsStarId: 'proxima-centauri' });
    obsEl.querySelector('#obs-star-transit-btn').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'transit');
    assert.equal(snap.transitIntent?.sourceWorkspace, 'observatory');
    assert.equal(trEl.querySelector('#t-panel-voyages').style.display, 'flex');
    assert.equal(trEl.querySelector('#tv-dest').value, 'obs-bridge');

    // 3. Cosmos -> Transit (voyages)
    const trBridgeBtn = cosEl.querySelectorAll('#cos-bridge-list button').find((b) => b.textContent.includes('in Transit'));
    assert.ok(trBridgeBtn, 'Expected Cosmos Transit bridge button');
    trBridgeBtn.click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'transit');
    assert.equal(snap.transitIntent?.sourceWorkspace, 'cosmos');
    assert.equal(trEl.querySelector('#t-panel-voyages').style.display, 'flex');

    trHandle.destroy();
    obsHandle.destroy();
    cosHandle.destroy();
  });
});
