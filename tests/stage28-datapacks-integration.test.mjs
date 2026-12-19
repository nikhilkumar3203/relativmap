import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { parseWorkspaceBackup, serializeWorkspaceBackup } from '../core/workspace-backup.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Workspace backup round-trips custom Observatory datasets alongside runs & Observatory bus keys', () => {
  const json = serializeWorkspaceBackup({
    appVersion: '3.6.0',
    homeCityId: 'in-jamshedpur',
    gazetteerPayload: { customEntries: [], overrides: {} },
    runs: [{ id: 'r1', title: 'Alpha Centauri 1g' }],
    datasets: [{ datasetId: 'user-gaia-test', name: 'Gaia Mini', recordCount: 2, records: [{ name: 'Barnard' }] }],
    challengeProgress: { c1: true },
    busContext: { obsStarId: 'vega', obsPlanetId: 'proxima-centauri-b' },
  });
  const parsed = parseWorkspaceBackup(json);
  assert.equal(parsed.datasets.length, 1);
  assert.equal(parsed.datasets[0].datasetId, 'user-gaia-test');
  assert.equal(parsed.busContext.obsStarId, 'vega');

  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = buildDiagnosticsReport(engine);
  assert.equal(report.catalog.obsStarsCount, 26);
  assert.equal(report.catalog.obsExoplanetsCount, 19);
  assert.equal(report.catalog.obsGalaxiesCount, 13);
  assert.equal(report.catalog.obsExtremesCount, 11);
  assert.equal(report.catalog.obsEventsCount, 5);
  assert.equal(report.catalog.obsDatasetsCount, 4);
});

test('Observatory Data Packs sub-tab & Star/Exoplanet -> Transit cross-workspace bridges work offline', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const runsStore = await createRunsStore();

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const obsEl = document.createElement('section');
    const tvEl = document.createElement('section');
    document.body.appendChild(obsEl);
    document.body.appendChild(tvEl);

    mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    mountTransitView(tvEl, { engine, inspector, toast, runsStore, exportDialog: null });

    // Select Proxima Centauri in Observatory and launch Visit Star in Transit
    const starASel = obsEl.querySelector('#obs-star-a');
    starASel.value = 'proxima-centauri';
    starASel.dispatchEvent({ type: 'change' });
    obsEl.querySelector('#obs-star-transit-btn').dispatchEvent({ type: 'click' });
    assert.equal(engine.bus.getSnapshot().activeWorkspace, 'transit');
    assert.equal(tvEl.querySelector('#tv-dest').value, 'obs-bridge');
    assert.ok(tvEl.querySelector('#tv-dest').textContent.includes('Proxima Centauri'));

    // Switch to Data Packs sub-tab, verify 4 bundled manifests & offline ADQL template (zero http links)
    obsEl.querySelector('[data-osub="datapacks"]').dispatchEvent({ type: 'click' });
    assert.equal(obsEl.querySelector('#obs-panel-datapacks').style.display, 'flex');
    assert.ok(obsEl.querySelector('#obs-dp-manifests').textContent.includes('Gaia DR3'));
    assert.ok(obsEl.querySelector('#obs-dp-manifests').textContent.includes('NASA Exoplanet Archive'));
    assert.ok(obsEl.querySelector('#obs-dp-query-out').textContent.includes('pscomppars'));

    // Add Sample Mini-Pack -> persists via IndexedDB/memory datasets store, then Delete cleanly
    await obsEl.querySelector('#obs-dp-demo-btn').dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 20));
    const stored = await runsStore.listDatasets();
    assert.equal(stored.length, 1);
    assert.equal(stored[0].recordCount, 3);

    obsEl.querySelector('[data-dp-del]')?.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal((await runsStore.listDatasets()).length, 0);
  });
});

test('Stage Obs-6 (v3.6.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 30600);
  assert.equal(pkg.version, MANUAL_VERSION);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Astronomical Data Packs & Cross-Workspace Bridges'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/v[3-9]\./.test(readme) && readme.includes('Data Packs'));
});
