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

test('Atlas Stage E: v6.5.0-alpha.1 (versionCode 60500), manual, SW precache & APK CI parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '6.5.0-alpha.1');
  assert.equal(MANUAL_VERSION, '6.5.0-alpha.1');
  assert.equal(semverToVersionCode(pkg.version), 60500);
  assert.ok(semverToVersionCode(pkg.version) > 60400, 'versionCode must exceed Transit v6.4.0-alpha.1 (60400)');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v6.5.0-alpha.1<'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v6.5.0-alpha-1';"));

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
    'core/atlas-handoff.js',
    'core/geo/atlas-challenges.js',
    'render/geodesy-canvas.js',
    'ui/atlas-export.js',
  ]) {
    assert.ok(apkYml.includes(`assets/public/${rel}`), `build-apk.yml missing ${rel}`);
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must remain strictly offline`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must not use geolocation`);
  }

  const atlasChapter = MANUAL_CHAPTERS.find((c) => c.id === 'atlas');
  const atlasText = JSON.stringify(atlasChapter);
  for (const term of [
    'Tissot',
    '50m',
    'GPS',
    'Geoid',
    'Tap Anywhere',
    'Swap A ↔ B',
    'Surface Isochrone Rings',
    'Escape Speed Bridge',
    'Export 1080×1920 Card',
    'Solar Terminator',
    'Geodetic vs Geocentric',
    '3D ECEF Chord',
    'WHY Drawers',
    'Predict-First Geodesy Challenges',
    'DMS',
  ]) {
    assert.ok(atlasText.includes(term), `Manual Atlas chapter missing term: ${term}`);
  }

  const release = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(release.includes('v6.5.0-alpha.1') && release.includes('60500'));
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v6.5.0-alpha.1') && readme.includes('60500'));
});

test('Atlas Stage E: 77/77 scientific benchmarks pass including 4 new Geodesy/Ephemeris checks', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 77);
  assert.equal(report.passedCount, 77);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  for (const id of [
    'geo-wgs84-ecef-equator-radius',
    'geo-wgs84-geocentric-offset-45',
    'geo-wgs84-antipodal-ecef-diameter',
    'geo-subsolar-solstice-declination',
  ]) {
    assert.equal(byId[id]?.passed, true, `Benchmark ${id} failed`);
  }
});
