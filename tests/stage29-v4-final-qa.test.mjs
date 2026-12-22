import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('RelativMap 5.0 (v4.0.0) final QA: all 7 Observatory subtabs, Cosmos & Verify pass offline end-to-end', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const runsStore = await createRunsStore();
  const report = buildDiagnosticsReport(engine, { storageBackend: runsStore.backend });

  assert.equal(report.constantsFrozen, true);
  assert.ok(report.benchmarks.total >= 40);
  assert.equal(report.benchmarks.allPassed, true);
  assert.equal(report.float64Safety.passed, true);

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const obsEl = document.createElement('section');
    const cosEl = document.createElement('section');
    const verEl = document.createElement('section');
    document.body.append(obsEl, cosEl, verEl);

    mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    mountVerifyView(verEl, {
      engine,
      inspector,
      toast,
      runsStore,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
    });

    const subtabs = ['stars', 'evolution', 'exoplanets', 'galaxies', 'extremes', 'multimessenger', 'datapacks'];
    for (const sub of subtabs) {
      const btn = obsEl.querySelector(`[data-osub="${sub}"]`);
      assert.ok(btn, `Missing Observatory subtab ${sub}`);
      btn.dispatchEvent({ type: 'click' });
      assert.equal(obsEl.querySelector(`#obs-panel-${sub}`).style.display, 'flex', `Panel ${sub} did not open`);
    }
  });
});

test('RelativMap 5.0+ (v4.0.0+) versionCode >= 40000, manual, precache, README, and RELEASE.md parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 40000);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version.replace(/\./g, '.')}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`), `sw.js CACHE_VERSION synced to v${pkg.version}`);
  for (const requiredAsset of [
    './core/physics/astrophysics.js',
    './data/observatory-catalog.json',
    './render/observatory-canvas.js',
    './ui/observatory-view.js',
  ]) {
    assert.ok(sw.includes(`'${requiredAsset}'`), `sw.js missing ${requiredAsset}`);
  }

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Observatory'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const release = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(readme.includes(pkg.version) && release.includes('v4.0.0'));
});
