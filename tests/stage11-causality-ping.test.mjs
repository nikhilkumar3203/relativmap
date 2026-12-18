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

test('invariantInterval1D classifies TIMELIKE, LIGHTLIKE, and SPACELIKE intervals and preserves s^2 invariance', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.constants.c.value;

  // Timelike: 2.0 s gap across 1.0 light-second
  const tl = engine.sr.invariantInterval1D({ dt_s: 2.0, dx_m: 1.0 * c, beta: 0.6 }).value;
  assert.equal(tl.classification, 'TIMELIKE');
  assert.ok(Math.abs(tl.properTime_s - Math.sqrt(3)) < 1e-12);
  assert.ok(Math.abs(tl.requiredBetaToConnect - 0.5) < 1e-12);
  assert.equal(tl.orderReversed, false);
  assert.ok(Math.abs(tl.transformedIntervalSq_m2 - tl.intervalSq_m2) / Math.abs(tl.intervalSq_m2) < 1e-12);

  // Lightlike: exact photon ray dt = 1 s, dx = c
  const ll = engine.sr.invariantInterval1D({ dt_s: 1.0, dx_m: c, beta: 0.8 }).value;
  assert.equal(ll.classification, 'LIGHTLIKE');
  assert.equal(ll.properTime_s, 0);

  // Spacelike: dt = 0.01 s across 0.02 light-seconds (t reversal threshold = 0.5c -> reversed at beta = 0.8)
  const sl = engine.sr.invariantInterval1D({ dt_s: 0.01, dx_m: 0.02 * c, beta: 0.8 }).value;
  assert.equal(sl.classification, 'SPACELIKE');
  assert.ok(Math.abs(sl.properDistance_m - Math.sqrt(3) * 0.01 * c) < 1e-5);
  assert.ok(Math.abs(sl.requiredBetaToReverseOrder - 0.5) < 1e-12);
  assert.equal(sl.orderReversed, true);
  assert.ok(sl.dtPrime_s < 0);
  assert.ok(Math.abs(sl.transformedIntervalSq_m2 - sl.intervalSq_m2) / Math.abs(sl.intervalSq_m2) < 1e-12);
});

test('Stage 11 UI wiring, Clean Recording toggle, precache, version parity, and User Manual', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 10800);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="clean-mode-btn"') && html.includes(`>v${pkg.version}<`));

  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(css.includes('body.clean-ui .guide-points'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  assert.ok(fs.readFileSync(path.join(ROOT, 'render/globe-canvas.js'), 'utf8').includes('[10, 20, 30]'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'render/solar-canvas.js'), 'utf8').includes("state.mode === 'ladder'"));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/velocity-view.js'), 'utf8').includes('vel-causal-card'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/transit-view.js'), 'utf8').includes('tp-mode-ladder'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8').includes('clean-mode-btn'));

  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(engine.formulas.list().length, 15);

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Clean UI Toggle', 'Surface Isochrone Rings', 'Minkowski Interval (s²)', 'Solar Radio Lag']) {
    assert.ok(manualText.includes(term), `Manual missing v1.8.0 term: ${term}`);
  }
});
