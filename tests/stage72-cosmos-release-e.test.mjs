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

test('Cosmos Stage E: v6.3.0-alpha.1 (versionCode 60300), manual, SW precache & APK CI parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '6.3.0-alpha.1');
  assert.equal(MANUAL_VERSION, '6.3.0-alpha.1');
  assert.equal(semverToVersionCode(pkg.version), 60300);
  assert.ok(semverToVersionCode(pkg.version) > 60200, 'versionCode must exceed Observatory v6.2.0-alpha.1 (60200)');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v6.3.0-alpha.1<'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v6.3.0-alpha-1';"));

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
  for (const rel of ['core/cosmos-handoff.js', 'ui/cosmos-export.js']) {
    assert.ok(apkYml.includes(`assets/public/${rel}`), `build-apk.yml missing ${rel}`);
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must remain strictly offline`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must not use geolocation`);
  }

  const cosChapter = MANUAL_CHAPTERS.find((c) => c.id === 'cosmos');
  const cosText = JSON.stringify(cosChapter);
  for (const term of [
    'Comoving',
    'Etherington',
    'Planck 2018 vs SH0ES 2022',
    'Observable Horizons & Light Cone',
    'Cosmic Evolution Timeline',
    'null geodesic',
    'D_A turnaround peak',
    '0–1100 (log)',
    'EM Wavelength Strip',
    'Trace Photon',
    'D_emit',
    'Real 13-Galaxy Redshift Wedge',
    'L5 EDUCATIONAL_VISUAL',
    'Big Rip',
    'Friedmann equation',
    'Predict-First Cosmology Challenges',
    '1080×1920',
  ]) {
    assert.ok(cosText.includes(term), `Manual Cosmos chapter missing Stage E term: ${term}`);
  }

  const release = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(release.includes('v6.3.0-alpha.1') && release.includes('60300'));
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v6.3.0-alpha.1') && readme.includes('60300'));
});

test('Cosmos Stage E: 69/69 scientific benchmarks pass including 4 new Cosmos checks', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 69);
  assert.equal(report.passedCount, 69);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  for (const id of [
    'cosmo-radiation-only-horizon',
    'cosmo-planck18-z-acc',
    'cosmo-planck18-da-turnaround',
    'cosmo-desitter-event-horizon',
  ]) {
    assert.equal(byId[id]?.passed, true, `Benchmark ${id} failed`);
  }
});
