import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { serializeWorkspaceBackup } from '../core/workspace-backup.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('RelativMap 4.0 diagnostics report & 23 searchable formulas include FLRW Cosmology', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const diag = buildDiagnosticsReport(engine);

  assert.equal(diag.benchmarks.total, 34);
  assert.equal(diag.benchmarks.allPassed, true);
  assert.equal(diag.float64Safety.cosmologyQuadOk, true);
  assert.equal(diag.float64Safety.passed, true);
  assert.ok(diag.catalog.formulasCount >= 23);
  assert.ok(diag.catalog.cosmoPresetsCount >= 8);
  assert.ok(diag.catalog.cosmoMilestonesCount >= 11);

  assert.ok(engine.formulas.search('Friedmann').length >= 1);
  assert.ok(engine.formulas.search('Etherington').length >= 1);
  assert.ok(engine.formulas.search('Horizons').length >= 1);
  assert.ok(engine.formulas.search('Cosmological').length >= 1);
});

test('Verify backup restore preserves custom FLRW cosmology context across Experiment Bus', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const verEl = document.createElement('section');
    document.body.appendChild(verEl);
    mountVerifyView(verEl, {
      engine,
      inspector,
      toast,
      runsStore: null,
      onGazetteerChange: () => {},
      onRunsChange: () => {},
      onOpenManual: () => {},
      exportDialog: null,
    });

    assert.ok(verEl.textContent.includes('Float64 & G7-K15 Guard'));
    assert.ok(verEl.textContent.includes('FLRW G7-K15 OK'));

    const backupJson = serializeWorkspaceBackup({
      appVersion: '3.0.0',
      homeCityId: 'in-jamshedpur',
      gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
      runs: [],
      challengeProgress: {},
      busContext: {
        originId: 'in-jamshedpur',
        destId: 'us-new-york',
        cosmoModelId: 'custom-flrw',
        cosmoRedshift: 2.5,
        cosmoCustomParams: { H0_km_s_Mpc: 70, omegaM: 0.28, omegaLambda: 0.72, enforceFlatness: true },
      },
    });

    const impInput = verEl.querySelector('#ver-backup-file');
    Object.defineProperty(impInput, 'files', {
      configurable: true,
      value: [{ text: async () => backupJson }],
    });
    impInput.dispatchEvent({ type: 'change' });
    await new Promise((r) => setTimeout(r, 20));

    const snap = engine.bus.getSnapshot();
    assert.equal(snap.cosmoModelId, 'custom-flrw');
    assert.equal(snap.cosmoRedshift, 2.5);
    assert.equal(snap.cosmoCustomParams?.H0_km_s_Mpc, 70);
  });
});

test('Stage 22 (v3.0.0) final RelativMap 4.0 release parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.0.0');
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(semverToVersionCode(pkg.version), 30000);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v3\.0\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v3.0.0<'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('23 fundamental') && manualText.includes('34 Checks'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v3.0.0') && readme.includes('34') && readme.includes('23') && readme.includes('31'));
});
