import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { projectEventOntoPrimedAxes } from '../render/boost-canvas.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Velocity Stage E: v6.1.0-alpha.1 (versionCode 60100), manual, SW precache & APK CI parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '6.1.0-alpha.1');
  assert.equal(MANUAL_VERSION, '6.1.0-alpha.1');
  assert.equal(semverToVersionCode(pkg.version), 60100);
  assert.ok(semverToVersionCode(pkg.version) > 60000, 'versionCode must exceed Gravity v6.0.0-alpha.1 (60000)');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v6.1.0-alpha.1<'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v6.1.0-alpha-1';"));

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
    'core/velocity-handoff.js',
    'render/light-clock-canvas.js',
    'render/doppler-canvas.js',
    'render/collision-canvas.js',
    'ui/velocity-export.js',
  ]) {
    assert.ok(apkYml.includes(`assets/public/${rel}`), `build-apk.yml missing ${rel}`);
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must remain strictly offline`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must not use geolocation`);
  }

  const velChapter = MANUAL_CHAPTERS.find((c) => c.id === 'velocity');
  const velText = JSON.stringify(velChapter);
  for (const term of [
    'Light Clock',
    'Doppler & Aberration',
    'Minkowski Boost',
    'Collision Lab',
    'Lock Canvas Drag',
    'Terrell–Penrose',
    'Andromeda Paradox',
    'θ_emit = 90°',
    'θ_obs = 90°',
  ]) {
    assert.ok(velText.includes(term), `Manual Velocity chapter missing Stage E term: ${term}`);
  }

  const release = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(release.includes('v6.1.0-alpha.1') && release.includes('60100'));
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v6.1.0-alpha.1') && readme.includes('60100'));
});

test('Velocity Stage E: 61/61 scientific benchmarks pass & ct-prime projection matches core/benchmarks.js', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 61);
  assert.equal(report.passedCount, 61);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  for (const id of [
    'sr-lightclock-60c',
    'sr-collision-inelastic-80c',
    'sr-collision-elastic-asym',
    'sr-doppler-emit-vs-obs-90',
    'sr-boost-ctprime-proj',
  ]) {
    assert.equal(byId[id]?.passed, true, `Benchmark ${id} failed`);
  }

  const proj = projectEventOntoPrimedAxes(1.2, 0.6, 0.8);
  assert.ok(Math.abs(proj.onTPrime.ct - byId['sr-boost-ctprime-proj'].computed) < 1e-12);
});
