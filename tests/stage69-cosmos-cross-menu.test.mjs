import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Cosmos Stage B minimal caller patches: Observatory, Gravity, and Transit send typed cosmosIntent safely', async () => {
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
    const cosEl = document.createElement('section');
    const obsEl = document.createElement('section');
    const grEl = document.createElement('section');
    const trEl = document.createElement('section');
    document.body.append(cosEl, obsEl, grEl, trEl);

    const cosHandle = mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    const obsHandle = mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    mountGravityView(grEl, { engine, inspector, toast, exportDialog: null });
    const trHandle = mountTransitView(trEl, { engine, inspector, toast, runsStore, exportDialog: null });

    // 1. Observatory -> Cosmos (GN-z11 z=10.6 -> distances)
    obsEl.querySelector('[data-osub="galaxies"]').click();
    obsEl.querySelector('#obs-gal-a').value = 'gn-z11';
    obsEl.querySelector('#obs-gal-a').dispatchEvent({ type: 'change' });
    obsEl.querySelector('#obs-gal-cosmos-btn').click();
    let snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'cosmos');
    assert.equal(snap.cosmoRedshift, 10.6);
    assert.equal(snap.cosmosIntent?.sourceWorkspace, 'observatory');
    assert.equal(cosEl.querySelector('#cos-panel-distances').style.display, 'flex');
    assert.equal(cosEl.querySelector('#cos-handoff-banner').style.display, 'flex');

    // 2. Gravity Lensing -> Cosmos (distances)
    grEl.querySelector('[data-gsub="lensing"]').click();
    grEl.querySelector('#glens-cosmos-btn').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'cosmos');
    assert.equal(snap.cosmosIntent?.sourceWorkspace, 'gravity');
    assert.equal(cosEl.querySelector('#cos-panel-distances').style.display, 'flex');

    // 3. Transit -> Cosmos (horizons)
    trEl.querySelector('#tv-cosmos-btn').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'cosmos');
    assert.equal(snap.cosmosIntent?.sourceWorkspace, 'transit');
    assert.equal(cosEl.querySelector('#cos-panel-horizons').style.display, 'flex');

    cosHandle.destroy();
    obsHandle.destroy();
    trHandle.onHide();
  });
});
