import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = createRelativEngine(loadDataBundleFromDisk());

test('Stage TF-6 Retarded Light-Time solver distinguishes OPTICAL emission state from Coordinate Now', () => {
  const res = engine.timeflowAnalysis.evaluateRetardedState('jupiter', 'earth', 2451545.0);
  assert.equal(res.representation, engine.accuracy.REPRESENTATIONS.OPTICAL);
  assert.ok(Math.abs(res.value.oneWayLightTime_s - 2305.72) < 1.0);
  assert.ok(res.value.aberrationLead_km > 31000 && res.value.aberrationLead_km < 33000);
  assert.ok(Math.abs(res.value.apparentAngularShift_arcsec - 9.26) < 0.05);
  assert.ok(res.value.convergenceResidual_s < 1e-6);

  // Deep-space Voyager 1 retarded photon travel > 22 hours at 2025.0
  const voy = engine.timeflowAnalysis.evaluateRetardedState('voyager-1', 'earth', 2460676.5);
  assert.ok(voy.value.oneWayLightTime_s > 80000);
});

test('Stage TF-6 Orbital Proper Time & 3D Elliptical Mars Shapiro compute exact weak-field rates', () => {
  const merc = engine.timeflowAnalysis.evaluateOrbitalProperTime('mercury', 2451545.0).value;
  const nep = engine.timeflowAnalysis.evaluateOrbitalProperTime('neptune', 2451545.0).value;
  assert.ok(merc.diffOrbitalVsEarth_usDay < -1000, 'Mercury ticks noticeably slower than Earth');
  assert.ok(nep.diffOrbitalVsEarth_usDay > 1000, 'Outer Neptune ticks faster than Earth in solar well');

  // Conjunction exact line-of-sight blackout vs 2 days later grazing limb (~219 us Shapiro)
  const blackoutShap = engine.timeflowAnalysis.evaluateEllipticalMarsShapiro(2460266.5).value;
  assert.equal(blackoutShap.blackout, true);
  assert.equal(blackoutShap.shapiroRoundTrip_s, null);

  const grazingShap = engine.timeflowAnalysis.evaluateEllipticalMarsShapiro(2460268.5).value;
  assert.ok(grazingShap.phaseDeg > 175 && grazingShap.passesSolarSide === true && grazingShap.blackout === false);
  assert.ok(grazingShap.shapiroRoundTrip_s > 2e-4 && grazingShap.shapiroRoundTrip_s < 2.5e-4);
});

test('Stage TF-6 IndexedDB v3 stores and Workspace Backup round-trip bookmarks & ephemeris packs cleanly', async () => {
  const store = await createRunsStore();
  assert.equal(store.dbVersion, 3);

  const bm = await store.saveTimeflowBookmark({
    id: 'bm-test-1',
    title: 'Jupiter Conj Test',
    jdTdb: 2459205.263889,
    bodyId: 'jupiter',
    refId: 'saturn',
    scaleMode: 'enhanced',
    simMode: 'ephemeris',
  });
  const pk = await store.saveTimeflowPack({
    packId: 'pk-test-1',
    name: 'Test NEA Pack',
    sourceOrg: 'Unit Test',
    bodies: [{ id: 'test-nea', name: 'Test NEA', kind: 'asteroid' }],
  });

  assert.equal((await store.listTimeflowBookmarks()).length, 1);
  assert.equal((await store.listTimeflowPacks()).length, 1);

  const json = serializeWorkspaceBackup({
    appVersion: '4.6.0',
    homeCityId: 'in-jamshedpur',
    gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
    timeflowPacks: [pk],
    timeflowBookmarks: [bm],
  });
  const parsed = parseWorkspaceBackup(json);
  assert.equal(parsed.timeflowBookmarks[0].id, 'bm-test-1');
  assert.equal(parsed.timeflowPacks[0].packId, 'pk-test-1');

  await store.removeTimeflowBookmark('bm-test-1');
  await store.removeTimeflowPack('pk-test-1');
  assert.equal((await store.listTimeflowBookmarks()).length, 0);
  assert.equal((await store.listTimeflowPacks()).length, 0);
});

test('Stage TF-6 UI Light-Time Optical toggle, Bookmark/Pack persistence & Transit Shapiro Bridge in mock-dom', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const localEngine = createRelativEngine(loadDataBundleFromDisk());
    const store = await createRunsStore();
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, localEngine.accuracy);

    const tfEl = document.createElement('section');
    const trEl = document.createElement('section');
    document.body.appendChild(tfEl);
    document.body.appendChild(trEl);

    const transitView = mountTransitView(trEl, { engine: localEngine, inspector, toast, runsStore: store, exportDialog: null });
    const tfView = mountTimeflowView(tfEl, { engine: localEngine, inspector, toast, runsStore: store, exportDialog: null });
    tfView.onShow();

    // Select Jupiter & switch to Light-Time & Packs tab
    const sel = tfEl.querySelector('#tf-body-select');
    sel.value = 'jupiter';
    sel.dispatchEvent(new Event('change'));
    tfEl.querySelector('[data-tfanalysistab="relativity"]').click();
    assert.equal(tfView.getActiveAnalysisTab(), 'relativity');

    // Toggle Optical Retarded Ring on -> populates retardedOverlay
    tfEl.querySelector('#tf-tog-retarded').click();
    const ov = tfView.getRetardedOverlay();
    assert.ok(ov && ov.targetId === 'jupiter' && ov.oneWayLightTime_s > 1800);

    // Save Timeline Bookmark via UI & check persistence
    tfEl.querySelector('#tf-save-bm-btn').click();
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(tfView.getBookmarks().length >= 1 && (await store.listTimeflowBookmarks()).length >= 1);

    // Load offline Sample NEA Pack -> dynamically registers into ephemeris catalog
    tfEl.querySelector('#tf-load-sample-pack').click();
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(localEngine.ephemeris.getBody('nea-2024yr4-ref'));
    assert.ok(tfEl.querySelector('#tf-body-select').textContent.includes('2024 YR4'));

    // Cross-workspace Elliptical Mars Shapiro Bridge into Transit
    tfEl.querySelector('#tf-mars-shapiro-btn').click();
    const snap = localEngine.bus.getSnapshot();
    assert.equal(snap.activeWorkspace, 'transit');
    assert.ok(Number.isFinite(snap.tfMarsPhaseDeg));

    // Cross-workspace Observatory Bridge
    tfEl.querySelector('#tf-obs-btn').click();
    assert.equal(localEngine.bus.getSnapshot().activeWorkspace, 'observatory');
    assert.equal(localEngine.bus.getSnapshot().obsStarId, 'sun');

    tfView.destroy();
    transitView.onHide();
  });
});

test('Stage TF-6 v4.6.0+ parity: 56+ benchmarks, 34+ formulas, diagnostics, precache & manual sync', () => {
  const report = engine.runBenchmarks();
  assert.ok(report.total >= 56 && report.allPassed === true, `Expected >=56 passing benchmarks, got ${report.total}`);
  assert.ok(engine.formulas.list().length >= 34);

  const diag = buildDiagnosticsReport(engine);
  assert.equal(diag.catalog.timeflowEventsCount, 10);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(semverToVersionCode(pkg.version) >= 40600);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));

  const tfChapterText = JSON.stringify(MANUAL_CHAPTERS.find((c) => c.id === 'timeflow'));
  assert.ok(tfChapterText.includes('Retarded Emit Ring') && tfChapterText.includes('IndexedDB v3'));
});
