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

test('kerrBlackHoleProfile matches Bardeen-Press-Teukolsky analytical ISCO & r_+ across spin chi', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const gmSun = engine.constants.GM_sun.value;

  const s0 = engine.gr.kerrBlackHoleProfile(gmSun, 0).value;
  assert.ok(Math.abs(s0.rPlusFactor - 2.0) < 1e-12);
  assert.ok(Math.abs(s0.progradeIscoFactor - 6.0) < 1e-9);
  assert.ok(Math.abs(s0.retrogradeIscoFactor - 6.0) < 1e-9);

  const s998 = engine.gr.kerrBlackHoleProfile(gmSun, 0.998).value;
  assert.ok(Math.abs(s998.rPlusFactor - 1.0632) < 0.001, `Expected ~1.0632 r_g, got ${s998.rPlusFactor}`);
  assert.ok(Math.abs(s998.progradeIscoFactor - 1.237) < 0.002, `Expected ~1.237 r_g, got ${s998.progradeIscoFactor}`);
  assert.ok(Math.abs(s998.retrogradeIscoFactor - 8.9944) < 0.002);

  assert.throws(() => engine.gr.kerrBlackHoleProfile(gmSun, 1.05), (e) => e.code === 'OUT_OF_RANGE');
});

test('tidalAccelerationAtRadius distinguishes stellar-BH spaghettification vs gentle supermassive horizon', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const gm10 = 10 * engine.constants.GM_sun.value;
  const rs10 = engine.gr.schwarzschildRadiusFromGM(gm10).value;
  const tide10 = engine.gr.tidalAccelerationAtRadius(gm10, rs10, 2.0).value;
  assert.equal(tide10.spaghettifiesOutsideHorizon, true);
  assert.ok(tide10.horizonTidal_g > 1e7);

  const gmM87 = 6.5e9 * engine.constants.GM_sun.value;
  const rsM87 = engine.gr.schwarzschildRadiusFromGM(gmM87).value;
  const tideM87 = engine.gr.tidalAccelerationAtRadius(gmM87, rsM87, 2.0).value;
  assert.equal(tideM87.spaghettifiesOutsideHorizon, false);
  assert.ok(tideM87.horizonTidal_g < 1e-9);
});

test('Terrell City Corridor Grid mesh projects finite retarded coordinates and Doppler factors', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const opt = engine.terrell.projectMesh({ shape: 'grid', beta: 0.85, mode: 'OPTICAL', cameraDist: 22 });
  const meas = engine.terrell.projectMesh({ shape: 'grid', beta: 0.85, mode: 'MEASUREMENT', cameraDist: 22 });
  assert.equal(opt.value.shape, 'grid');
  assert.ok(opt.value.vertices.length === meas.value.vertices.length && opt.value.vertices.length >= 25);
  assert.ok(opt.value.edges.length >= 40);
  assert.ok(opt.value.terrellRotation_deg > 50);
});

test('Observatory gazetteer, Verify filter, UI hooks, and User Manual parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 10500);

  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(engine.gazetteer.list().length, 30);
  for (const id of ['obs-cern-geneva', 'obs-ligo-hanford', 'obs-jila-boulder', 'obs-alma-chajnantor']) {
    assert.ok(engine.gazetteer.getById(id), `Missing observatory ${id}`);
  }

  const grav = fs.readFileSync(path.join(ROOT, 'ui/gravity-view.js'), 'utf8');
  assert.ok(grav.includes('st-spin-slider'));
  const vel = fs.readFileSync(path.join(ROOT, 'ui/velocity-view.js'), 'utf8');
  assert.ok(vel.includes('vel-shape-grid'));
  const ver = fs.readFileSync(path.join(ROOT, 'ui/verify-view.js'), 'utf8');
  assert.ok(ver.includes('ver-city-filter'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Kerr Spin', 'spaghettifies', 'City Corridor Grid', 'CERN', 'LIGO']) {
    assert.ok(manualText.includes(term), `Manual missing v1.5.0 term: ${term}`);
  }
});
