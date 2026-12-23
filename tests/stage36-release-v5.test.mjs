import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { WORKSPACES } from '../core/bus.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = createRelativEngine(loadDataBundleFromDisk());

test('Stage TF-7 (v5.0.0+) release parity across workspaces, manual, PWA cache, Android versionCode & benchmarks', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 50000);
  assert.equal(MANUAL_VERSION, pkg.version);

  assert.equal(WORKSPACES.length, 8);
  assert.ok(WORKSPACES.includes('timeflow') && WORKSPACES.includes('observatory') && WORKSPACES.includes('cosmos'));
  assert.equal(MANUAL_CHAPTERS.length, 11);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version.replace(/\./g, '.')}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`), `sw.js CACHE_VERSION synced to v${pkg.version}`);
  for (const required of [
    './core/time/timescale.js',
    './core/physics/frames.js',
    './core/physics/kepler.js',
    './core/physics/sgp4.js',
    './core/physics/ephemeris.js',
    './core/physics/trails.js',
    './core/physics/nbody.js',
    './core/physics/timeflow-analysis.js',
    './render/camera3d.js',
    './render/timeflow-canvas.js',
    './ui/timeflow-view.js',
    './workers/timeflow-worker.js',
    './data/timeflow-catalog.json',
  ]) {
    assert.ok(sw.includes(`'${required}'`), `sw.js missing ${required}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`**v${pkg.version}**`) && readme.includes('56') && readme.includes('34'));

  const diag = buildDiagnosticsReport(engine);
  assert.equal(diag.constantsFrozen, true);
  assert.equal(diag.benchmarks.allPassed, true);
  assert.ok(diag.benchmarks.total >= 56);
  assert.equal(diag.benchmarks.passed, diag.benchmarks.total);
  assert.equal(diag.float64Safety.passed, true);
  assert.equal(diag.catalog.timeflowBodiesCount, 40);
  assert.equal(diag.catalog.timeflowEventsCount, 10);
  assert.equal(diag.catalog.formulasCount, 34);
});
