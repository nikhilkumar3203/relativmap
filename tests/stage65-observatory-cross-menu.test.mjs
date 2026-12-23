import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Observatory Stage B minimal caller patches: Timeflow, Gravity, and Cosmos hand off safely', async () => {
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

    const obsEl = document.createElement('section');
    const grEl = document.createElement('section');
    const cosEl = document.createElement('section');
    const tfEl = document.createElement('section');
    document.body.append(obsEl, grEl, cosEl, tfEl);

    const obsHandle = mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    mountGravityView(grEl, { engine, inspector, toast, exportDialog: null });
    mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    const tfHandle = mountTimeflowView(tfEl, { engine, inspector, toast, runsStore, exportDialog: null, storageAdapter: null });

    // 1. Timeflow -> Observatory (preserves obsStarId='sun' while passing contextual banner!)
    tfEl.querySelector('#tf-obs-btn').click();
    let snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'observatory');
    assert.equal(snap.obsStarId, 'sun');
    assert.equal(snap.observatoryIntent?.sourceWorkspace, 'timeflow');
    assert.equal(obsEl.querySelector('#obs-panel-stars').style.display, 'flex');
    assert.equal(obsEl.querySelector('#obs-handoff-banner').style.display, 'flex');

    // 2. Gravity Spacetime -> Observatory Extremes
    grEl.querySelector('[data-gsub="spacetime"]').click();
    grEl.querySelector('[data-bid="m87-star"]').click();
    assert.equal(grEl.querySelector('#st-obs-wrap').style.display, 'flex');
    grEl.querySelector('#st-obs-btn').click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'observatory');
    assert.equal(snap.obsExtremeId, 'm87-star-ext');
    assert.equal(snap.observatoryIntent?.sourceWorkspace, 'gravity');
    assert.equal(obsEl.querySelector('#obs-panel-extremes').style.display, 'flex');

    // 3. Cosmos -> Observatory Galaxies (nearest-z galaxy)
    engine.bus.publish({ cosmoRedshift: 10.5 });
    const cosObsBtns = Array.from(cosEl.querySelectorAll('button')).filter((b) =>
      String(b.textContent).includes('in Observatory'),
    );
    assert.ok(cosObsBtns.length >= 1, 'Expected Cosmos Observatory bridge button');
    cosObsBtns[0].click();
    snap = engine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'observatory');
    assert.equal(snap.obsGalaxyId, 'gn-z11');
    assert.equal(snap.observatoryIntent?.sourceWorkspace, 'cosmos');
    assert.equal(obsEl.querySelector('#obs-panel-galaxies').style.display, 'flex');

    // Clean teardown
    obsHandle.destroy();
    tfHandle.onHide();
  });
});
