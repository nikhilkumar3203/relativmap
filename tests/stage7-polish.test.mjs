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

test('Hafele-Keating idealized Polar lap removes Sagnac cross-term at exact East/West midpoint', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const east = engine.gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'east' }).value;
  const polar = engine.gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'polar' }).value;
  const west = engine.gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'west' }).value;

  assert.equal(polar.grNs, east.grNs);
  assert.ok(polar.srNs < 0 && polar.netNs > 0, 'Polar SR shift is pure -vAir^2/(2c^2), net positive');
  const midpointNet = 0.5 * (east.netNs + west.netNs);
  assert.ok(Math.abs(polar.netNs - midpointNet) < 1e-6, `Polar net (${polar.netNs}) should equal East/West midpoint (${midpointNet})`);
  assert.throws(() => engine.gr.hafeleKeatingIdealized({ direction: 'north-by-east' }), (e) => e.code === 'INVALID_DIRECTION');
});

test('Custom black hole mass scaling (e.g. 1e8 Msun) computes exact Schwarzschild & EHT shadow radii', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const customGM = 1e8 * engine.constants.GM_sun.value;
  const rsSun = engine.gr.schwarzschildRadiusFromGM(engine.constants.GM_sun.value).value;
  const rsCustom = engine.gr.schwarzschildRadiusFromGM(customGM).value;
  assert.ok(Math.abs(rsCustom / rsSun - 1e8) < 1e-3);
  const shadow = engine.gr.shadowCriticalImpactParameter(rsCustom).value;
  assert.ok(Math.abs(shadow / rsCustom - 1.5 * Math.sqrt(3)) < 1e-9);
});

test('Stage 7+ wires Swap A<->B, Custom BH, Polar HK, animation playback, universal PNG exports, and User Manual', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 10400);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const atlas = fs.readFileSync(path.join(ROOT, 'ui/atlas-view.js'), 'utf8');
  assert.ok(atlas.includes('atlas-swap-btn'));
  assert.ok(atlas.includes('atlas-export-card'));

  const vel = fs.readFileSync(path.join(ROOT, 'ui/velocity-view.js'), 'utf8');
  assert.ok(vel.includes('vel-export-card'));

  const grav = fs.readFileSync(path.join(ROOT, 'ui/gravity-view.js'), 'utf8');
  assert.ok(grav.includes('hk-polar'));
  assert.ok(grav.includes('st-custom-mass'));
  assert.ok(grav.includes('gorb-anim-btn'));
  assert.ok(grav.includes('g-export-card'));

  const tr = fs.readFileSync(path.join(ROOT, 'ui/transit-view.js'), 'utf8');
  assert.ok(tr.includes('tw-play-btn'));
  assert.ok(tr.includes('tw-export-card'));
  assert.ok(tr.includes('tp-export-card'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Swap A ↔ B', 'Custom BH', 'Polar Meridian', 'Animate Trip', 'Export 1080×1920 Card']) {
    assert.ok(manualText.includes(term), `Manual missing v1.4.0 term: ${term}`);
  }
});
