import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { invertProjectionPoint } from '../render/projections.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadD3InGlobal() {
  const ctx = { window: {}, globalThis: {}, self: {}, Math };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/d3-array.min.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/d3-geo.min.js'), 'utf8'), ctx);
  return ctx.d3;
}

test('Andromeda Paradox walking speed math matches exact simultaneity checkpoints', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.constants.c.value;
  const dayS = engine.constants.day_s.value;
  const dAndromeda = engine.cosmicBodies.destinations.find((d) => d.id === 'andromeda').distance_m;

  // Walking +1.4 m/s toward Andromeda -> ~+4.3273 days single, ~8.6546 days opposite conflict
  const resWalk = engine.sr.simultaneityShift(dAndromeda, 1.4 / c);
  assert.equal(resWalk.tier, engine.accuracy.ACCURACY_TIERS.EXACT_MODEL);
  const daysWalk = -resWalk.value / dayS;
  assert.ok(Math.abs(daysWalk - 4.3273) < 0.002, `Expected ~4.3273d, got ${daysWalk}`);

  // Walking away (-1.4 m/s) has exact opposite sign
  const resAway = engine.sr.simultaneityShift(dAndromeda, -1.4 / c);
  const gapDays = Math.abs(-resWalk.value - -resAway.value) / dayS;
  assert.ok(Math.abs(gapDays - 8.6546) < 0.004, `Expected ~8.6546d opposite gap, got ${gapDays}`);

  // Sprint 10 m/s -> ~30.9094 days
  const resSprint = engine.sr.simultaneityShift(dAndromeda, 10.0 / c);
  const daysSprint = -resSprint.value / dayS;
  assert.ok(Math.abs(daysSprint - 30.9094) < 0.01, `Expected ~30.9094d, got ${daysSprint}`);
});

test('invertProjectionPoint safely validates surface hits and rejects off-globe pixels', () => {
  const d3 = loadD3InGlobal();
  const prevD3 = globalThis.d3;
  globalThis.d3 = d3;
  try {
    const ortho = d3.geoOrthographic().translate([200, 150]).scale(120).rotate([-86.18, -22.8, 0]).clipAngle(90);
    const centerHit = invertProjectionPoint(ortho, 'orthographic', 400, 300, 200, 150);
    assert.ok(centerHit && Math.abs(centerHit.lon - 86.18) < 0.05 && Math.abs(centerHit.lat - 22.8) < 0.05);
    assert.equal(invertProjectionPoint(ortho, 'orthographic', 400, 300, 10, 10), null);

    const eq = d3.geoEqualEarth().translate([200, 150]).scale(80).rotate([0, 0, 0]);
    const eqHit = invertProjectionPoint(eq, 'equalEarth', 400, 300, 200, 150);
    assert.ok(eqHit && Math.abs(eqHit.lon) < 0.1 && Math.abs(eqHit.lat) < 0.1);
    assert.equal(invertProjectionPoint(eq, 'equalEarth', 400, 300, 10, 10), null);
  } finally {
    globalThis.d3 = prevD3;
  }
});

test('Experiment Bus accepts custom tap destLabel string/null and rejects invalid types', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const s1 = engine.bus.publish({ destId: 'custom-tap-pin', destLabel: 'Pin (12.34°, 56.78°)', distance_m: 123456 });
  assert.equal(s1.destLabel, 'Pin (12.34°, 56.78°)');
  assert.throws(() => engine.bus.publish({ destLabel: 42 }), (e) => e.code === 'INVALID_DEST_LABEL');
});

test('v1.3+ UI, User Manual, CI Capacitor Share/Filesystem plugins, and SW precache parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 10300);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./render/andromeda-canvas.js'"), 'sw.js must precache andromeda-canvas.js');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/, 'sw.js CACHE_VERSION invalid');

  const buildApk = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  assert.ok(buildApk.includes('actions/setup-java@v5'), 'Expected updated setup-java@v5');
  assert.ok(buildApk.includes('@capacitor/filesystem'), 'APK workflow should bundle @capacitor/filesystem');
  assert.ok(buildApk.includes('@capacitor/share'), 'APK workflow should bundle @capacitor/share');

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Andromeda Paradox', 'Scale-Shadow Overlay', 'Tap Anywhere', 'Share']) {
    assert.ok(manualText.includes(term), `User Manual missing v1.3.0 coverage for: ${term}`);
  }
});
