import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Observatory Galaxies & Obs sub-tab mounts morphology filters, Local Blueshift guard, FLRW duality & Cosmos bridge', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toastEl = document.createElement('div');
    const toast = createToastController(toastEl);
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const obsEl = document.createElement('section');
    document.body.appendChild(obsEl);
    mountObservatoryView(obsEl, { engine, inspector, toast, exportDialog: null });

    // Switch to Galaxies & Obs sub-tab
    obsEl.querySelector('[data-osub="galaxies"]').dispatchEvent({ type: 'click' });
    assert.equal(obsEl.querySelector('#obs-panel-galaxies').style.display, 'flex');

    // Filter to quasars -> 3 objects (3C 273, GN-z11, JADES-GS-z14-0)
    obsEl.querySelector('#obs-gal-filters [data-gfilt="quasar"]').dispatchEvent({ type: 'click' });
    const qBadgeText = obsEl.querySelector('#obs-gal-qbadge').textContent;
    assert.ok(qBadgeText.includes('(3/13)'));

    // Select GN-z11 (z=10.60): FLRW distance duality (1+z)^2 and optical unmeasured message
    const galASel = obsEl.querySelector('#obs-gal-a');
    galASel.value = 'gn-z11';
    galASel.dispatchEvent({ type: 'change' });
    const galMetricsTxt = obsEl.querySelector('#obs-gal-metrics').textContent;
    assert.ok(galMetricsTxt.includes('Unmeasured optical V'));
    assert.ok(obsEl.querySelector('#obs-obs-metrics').textContent.includes('Etherington (1+z)'));

    // Check diffraction resolution flips between Naked Eye (7 mm) and EHT (10,000 km) on GN-z11 (~0.12 arcsec)
    obsEl.querySelector('#obs-obs-ap-pills [data-ap="0.007"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-obs-metrics').textContent.includes('UNRESOLVED POINT SOURCE'));
    obsEl.querySelector('#obs-obs-ap-pills [data-ap="10000000"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-obs-metrics').textContent.includes('DIFFRACTION RESOLVED'));

    // Bridge button publishes Cosmos redshift = 10.60 and switches workspace
    obsEl.querySelector('#obs-gal-cosmos-btn').dispatchEvent({ type: 'click' });
    const snapCosmos = engine.bus.getSnapshot();
    assert.equal(snapCosmos.activeWorkspace, 'cosmos');
    assert.equal(snapCosmos.cosmoRedshift, 10.6);

    // Filter to spiral & pick Andromeda M31 (z < 0 local blueshift)
    obsEl.querySelector('#obs-gal-filters [data-gfilt="spiral"]').dispatchEvent({ type: 'click' });
    galASel.value = 'andromeda-m31';
    galASel.dispatchEvent({ type: 'change' });
    assert.ok(obsEl.querySelector('#obs-gal-metrics').textContent.includes('Local Blueshift'));
    assert.ok(obsEl.querySelector('#obs-gal-metrics').textContent.includes('NOT Hubble flow'));

    // Clicking bridge on negative-z galaxy must keep cosmoRedshift positive & toast cleanly
    obsEl.querySelector('#obs-gal-cosmos-btn').dispatchEvent({ type: 'click' });
    assert.equal(engine.bus.getSnapshot().cosmoRedshift, 10.6);
    assert.ok(toastEl.textContent.includes('Local Group'));
  });
});

test('Stage Obs-4 (v3.4.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 30400);
  assert.equal(pkg.version, MANUAL_VERSION);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Galaxy Exploration Laboratory & Observation Simulator') && manualText.includes('Cosmos FLRW Bridge'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/v[345]\./.test(readme) && readme.includes('Observation Simulator'));
});
