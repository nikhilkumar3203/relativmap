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

test('Transit Stage E: v6.4.0-alpha.1 (versionCode 60400), manual, SW precache & APK CI parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '6.4.0-alpha.1');
  assert.equal(MANUAL_VERSION, '6.4.0-alpha.1');
  assert.equal(semverToVersionCode(pkg.version), 60400);
  assert.ok(semverToVersionCode(pkg.version) > 60300, 'versionCode must exceed Cosmos v6.3.0-alpha.1 (60300)');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v6.4.0-alpha.1<'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v6.4.0-alpha-1';"));

  const missing = [];
  for (const dir of ['core', 'render', 'ui', 'workers']) {
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const rel = path.posix.join(d, ent.name);
        if (ent.isDirectory()) walk(rel);
        else if (ent.name.endsWith('.js') && ent.name !== 'data-node.js') {
          if (!sw.includes(`'./${rel}'`)) missing.push(rel);
        }
      }
    };
    walk(dir);
  }
  assert.deepEqual(missing, [], `Unprecached runtime modules in sw.js: ${missing.join(', ')}`);

  const apkYml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  for (const rel of [
    'core/transit-handoff.js',
    'render/voyage-canvas.js',
    'ui/transit-export.js',
  ]) {
    assert.ok(apkYml.includes(`assets/public/${rel}`), `build-apk.yml missing ${rel}`);
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must remain strictly offline`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must not use geolocation`);
  }

  const trChapter = MANUAL_CHAPTERS.find((c) => c.id === 'transit');
  const trText = JSON.stringify(trChapter);
  for (const term of [
    '3-Phase',
    'Solar Radio Lag',
    'Dual-Frame Track',
    'β & γ Profile',
    'VISUAL PLAYBACK ≠ PHYSICAL SPEED',
    '0.05c–0.999c',
    '0.01g–10g',
    'acoshOnePlus',
    'FLAT SR LIMIT',
    'Finite Rindler Turn',
    'Symmetric β_in = β_out',
    'Bondi',
    'Predict-First Spaceflight Challenges',
    'Saved Runs',
    '1080×1920',
  ]) {
    assert.ok(trText.includes(term), `Manual Transit chapter missing Stage E term: ${term}`);
  }

  const release = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(release.includes('v6.4.0-alpha.1') && release.includes('60400'));
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v6.4.0-alpha.1') && readme.includes('60400'));
});

test('Transit Stage E: 73/73 scientific benchmarks pass including 4 new SR Transit checks', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 73);
  assert.equal(report.passedCount, 73);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  for (const id of [
    'sr-rindler-moon-1g-time',
    'sr-twin-asymmetric-jump',
    'sr-twin-ping-conservation',
    'sr-rindler-converges-kink',
  ]) {
    assert.equal(byId[id]?.passed, true, `Benchmark ${id} failed`);
  }
  assert.ok(byId['sr-rindler-converges-kink'].computed < 0.005);
});
