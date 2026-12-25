import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 7 RelativMap v7.0.0+ release parity: monotonic versionCode >= 70000, manual, SW precache, APK CI, constants & 85 benchmarks', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(semverToVersionCode(pkg.version) >= 70000);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const [baseVer, preVer] = pkg.version.split('-');
  const expectedCache = `relativmap-v${baseVer}-${(preVer || 'release').replace(/\./g, '-')}`;
  assert.ok(sw.includes(`const CACHE_VERSION = '${expectedCache}';`));

  const missingSw = [];
  for (const dir of ['core', 'render', 'ui', 'workers']) {
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const rel = path.posix.join(d, ent.name);
        if (ent.isDirectory()) walk(rel);
        else if (ent.name.endsWith('.js') && ent.name !== 'data-node.js') {
          if (!sw.includes(`'./${rel}'`)) missingSw.push(`./${rel}`);
        }
      }
    };
    walk(dir);
  }
  assert.deepEqual(missingSw, [], `Unprecached runtime modules in sw.js: ${missingSw.join(', ')}`);

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  for (const rel of [
    'assets/public/data/constants.json',
    'assets/public/data/benchmarks.json',
    'assets/public/core/geo/geodesics.js',
    'assets/public/ui/storage-idb.js',
  ]) {
    assert.ok(wf.includes(`'${rel}'`), `build-apk.yml missing ${rel}`);
  }

  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(Object.keys(engine.constants).length, 51);
  assert.equal(engine.formulas.list().length, 36);

  const report = engine.runBenchmarks();
  assert.equal(report.total, 85);
  assert.equal(report.passedCount, 85);

  const ma = engine.verify.auditModelClassification().value;
  assert.equal(ma.status, 'VERIFIED');
  assert.ok(ma.totalProvenanceModels >= 135);
  assert.equal(ma.anomalies.length, 0);

  const audit = engine.verify.auditAllWorkspaces(engine).value;
  assert.equal(audit.audits.length, 7);
  assert.ok(audit.audits.some((a) => a.workspace === 'timeflow'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['7-Workspace Live Scientific Audit', 'EGM96', 'OMM JSON', '85 Checks', 'UNVERIFIED']) {
    assert.ok(manualText.includes(term), `User Manual missing v7.0.0 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v7.0.0') && readme.includes('70000') && readme.includes('85/85'));
  const relDoc = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(relDoc.includes('v7.0.0') && relDoc.includes('70000') && relDoc.includes('UNVERIFIED'));

  const rep = fs.readFileSync(path.join(ROOT, 'docs/RELATIVMAP_V7_RELEASE_REPORT.md'), 'utf8');
  const mat = fs.readFileSync(path.join(ROOT, 'docs/RELATIVMAP_V7_TEST_MATRIX.md'), 'utf8');
  assert.ok(rep.includes('UNVERIFIED') && mat.includes('UNVERIFIED'), 'Reports must explicitly keep Android hardware telemetry UNVERIFIED offline');
});
