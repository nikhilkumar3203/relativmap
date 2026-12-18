import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup, BACKUP_SCHEMA_VERSION } from '../core/workspace-backup.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Full Workspace Backup serializes, validates, and parses all stores without data loss', () => {
  const raw = serializeWorkspaceBackup({
    appVersion: '2.0.0',
    homeCityId: 'in-jamshedpur',
    gazetteerPayload: { customEntries: [{ id: 'custom-test', name: 'Test Observatory', lat: 23, lon: 86, elevation_m: 300 }] },
    runs: [{ id: 'run-1', title: 'Proxima 1g', kind: 'voyage' }],
    challengeProgress: { 'gps-drift': true, 'geoid-paradox': true },
    busContext: { activeWorkspace: 'transit', rapidity: 1.5 },
  });

  const parsed = parseWorkspaceBackup(raw);
  assert.equal(parsed.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.equal(parsed.homeCityId, 'in-jamshedpur');
  assert.equal(parsed.gazetteer.customEntries.length, 1);
  assert.equal(parsed.runs.length, 1);
  assert.equal(parsed.challengeProgress['gps-drift'], true);
  assert.equal(parsed.busContext.rapidity, 1.5);

  assert.throws(() => parseWorkspaceBackup('{broken'), (e) => e.code === 'INVALID_BACKUP_JSON');
  assert.throws(() => parseWorkspaceBackup('[]'), (e) => e.code === 'INVALID_BACKUP_SCHEMA');
  assert.throws(() => parseWorkspaceBackup(JSON.stringify({ gazetteer: {}, runs: 'bad' })), (e) => e.code === 'INVALID_BACKUP_SCHEMA');
});

test('Self-Diagnostics audit verifies frozen constants, benchmarks, Float64 safety, and catalog counts', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = buildDiagnosticsReport(engine, {
    storageBackend: 'indexeddb',
    hasLocalStorage: true,
    hasServiceWorker: true,
    has50mCached: true,
    exportCapabilityLabel: 'Capacitor APK',
  });

  assert.equal(report.constantsFrozen, true);
  assert.equal(report.benchmarks.allPassed, true);
  assert.equal(report.benchmarks.passed, report.benchmarks.total);
  assert.ok(report.benchmarks.total >= 21);
  assert.equal(report.float64Safety.passed, true);
  assert.equal(report.catalog.gazetteerCount, 30);
  assert.equal(report.catalog.formulasCount, 15);
  assert.equal(report.catalog.challengesCount, 8);
  assert.equal(report.runtime.exportCapabilityLabel, 'Capacitor APK');
});

test('Stage 12 (v2.0.0+) final milestone parity, Node 24 workflows, precache, a11y, and User Manual', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 20000);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);
  assert.ok(sw.includes("./core/workspace-backup.js"));
  assert.ok(sw.includes("./core/diagnostics.js"));

  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/verify-view.js'), 'utf8').includes('ver-diag-grid'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/verify-view.js'), 'utf8').includes('ver-backup-export'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8').includes('ArrowRight'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8').includes('prefers-reduced-motion'));

  const testYml = fs.readFileSync(path.join(ROOT, '.github/workflows/test.yml'), 'utf8');
  const pagesYml = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  const apkYml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  assert.ok(testYml.includes('actions/checkout@v7') && testYml.includes('actions/setup-node@v7'));
  assert.ok(pagesYml.includes('actions/configure-pages@v6') && pagesYml.includes('actions/upload-pages-artifact@v5') && pagesYml.includes('actions/deploy-pages@v5'));
  assert.ok(apkYml.includes('actions/upload-artifact@v7') && apkYml.includes('actions/setup-java@v5'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Full Workspace Backup', 'Self-Diagnostics', 'Navigation & Keyboard Support', '30 built-in entries']) {
    assert.ok(manualText.includes(term), `Manual missing v2.0.0 term: ${term}`);
  }
});
