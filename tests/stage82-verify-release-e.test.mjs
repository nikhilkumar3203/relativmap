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

test('Stage 82 Verify Release E: versionCode 60600, v6.6.0-alpha.1 parity, 81/81 benchmarks, 36 formulas & APK/SW assets', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '6.6.0-alpha.1');
  assert.equal(MANUAL_VERSION, '6.6.0-alpha.1');
  assert.equal(semverToVersionCode(pkg.version), 60600);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v6.6.0-alpha.1<'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v6.6.0-alpha-1';"));

  const requiredAssets = [
    './core/verify-handoff.js',
    './core/verify/units.js',
    './core/verify/validator.js',
    './render/verify-canvas.js',
    './ui/verify-export.js',
    './ui/verify-view.js',
  ];
  for (const a of requiredAssets) {
    assert.ok(sw.includes(`'${a}'`), `sw.js missing ${a}`);
  }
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
  assert.deepEqual(missingSw, [], `sw.js missing runtime modules: ${missingSw.join(', ')}`);

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  for (const a of requiredAssets) {
    const clean = `assets/public/${a.slice(2)}`;
    assert.ok(wf.includes(`'${clean}'`), `build-apk.yml missing ${clean}`);
  }

  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.passedCount, 81);
  assert.equal(report.total, 81);
  assert.equal(engine.formulas.list().length, 36);

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of [
    '6-Menu Live Audit',
    'Equations & Laws',
    'Float64 Cancellation',
    'UNVERIFIED',
    'Verification History Log',
    'Predict-First Field Challenges',
    '8 Engine-Verified Intuition Tests',
    'Interactive Equation & Numerical Reference Sheet',
    '30 built-in entries',
  ]) {
    assert.ok(manualText.includes(term), `User Manual missing term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('6.6.0-alpha.1'));
  assert.ok(readme.includes('60600'));
  assert.ok(readme.includes('81/81'));

  const rel = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(rel.includes('v6.6.0-alpha.1'));
  assert.ok(rel.includes('60600'));
  assert.ok(rel.includes('77 → 81'));
});
