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

test('dopplerSpectrumFromRapidity and dopplerWavelengthShift compute exact EM band & transverse redshift', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  // Beta = 0.6 -> gamma = 1.25, exp(eta) = sqrt(1.6/0.4) = 2.0
  const s = engine.sr.dopplerWavelengthShift(0.6, 532).value;
  assert.ok(Math.abs(s.gamma - 1.25) < 1e-12);
  assert.ok(Math.abs(s.approachingWavelength_nm - 266) < 1e-10);
  assert.equal(s.approachingBand, 'Ultraviolet');
  assert.ok(Math.abs(s.recedingWavelength_nm - 1064) < 1e-10);
  assert.equal(s.recedingBand, 'Infrared');
  assert.ok(Math.abs(s.transverseWavelength_nm - 665) < 1e-10);
  assert.equal(s.transverseBand, 'Visible');
  assert.match(s.transverseColorHex, /^#[0-9a-f]{6}$/);

  // Ultra-relativistic rapidity still computes without beta = 1 Float64 blowup
  const extreme10 = engine.sr.dopplerSpectrumFromRapidity(10, 532).value;
  assert.equal(extreme10.approachingBand, 'X-Ray');
  assert.equal(extreme10.recedingBand, 'Microwave / Radio');
  assert.ok(extreme10.transverseWavelength_nm > 1e6);

  const extreme12 = engine.sr.dopplerSpectrumFromRapidity(12, 532).value;
  assert.equal(extreme12.approachingBand, 'Gamma Ray');

  assert.throws(() => engine.sr.dopplerWavelengthShift(0.6, 0), (e) => e.code === 'NON_POSITIVE_VALUE');
});

test('orbitalAndEscapeProfile bridges Newtonian escape speed and Schwarzschild compactness r_s/r', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.constants.c.value;
  const rEq = engine.constants.R_earth_eq.value;

  const surf = engine.gr.orbitalAndEscapeProfile(rEq).value;
  assert.ok(surf.escapeSpeed_ms > 11170 && surf.escapeSpeed_ms < 11200);
  assert.ok(surf.circularSpeed_ms > 7900 && surf.circularSpeed_ms < 7915);
  assert.ok(Math.abs(surf.compactnessRatio - (surf.escapeSpeed_ms / c) ** 2) < 1e-22);
  assert.ok(surf.fractionalStaticSlowdown > 6e-10 && surf.fractionalStaticSlowdown < 7.5e-10);

  const rsEarth = engine.gr.schwarzschildRadiusFromGM(engine.constants.GM_earth.value).value;
  assert.throws(() => engine.gr.orbitalAndEscapeProfile(rsEarth * 0.9), (e) => e.code === 'INSIDE_EVENT_HORIZON');
});

test('Formula Reference catalog is searchable and covers valid tiers', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const all = engine.formulas.list();
  assert.ok(all.length >= 14);
  for (const f of all) {
    assert.ok(engine.accuracy.ACCURACY_TIER_META[f.tier], `Unknown tier on formula ${f.id}`);
    assert.ok(f.equation.length > 5 && f.variables.length > 5);
  }
  assert.ok(engine.formulas.search('Ackeret').length >= 1);
  assert.ok(engine.formulas.search('Kerr').length >= 1);
  assert.equal(engine.formulas.search('nonexistent-xyz').length, 0);
});

test('Stage 10 UI wiring, precache, version parity, and User Manual updates', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 10700);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);
  assert.ok(sw.includes("./core/physics/formulas.js"));

  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/atlas-view.js'), 'utf8').includes('orbitalAndEscapeProfile'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/velocity-view.js'), 'utf8').includes('vel-spec-swatches'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/gravity-view.js'), 'utf8').includes('hk-add-leg-form'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/verify-view.js'), 'utf8').includes('ver-formula-filter'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Escape Speed Bridge', 'Optical Doppler Spectrum', 'Transverse Redshift', 'Custom Multi-Leg Flight Builder', 'Equation & Numerical Reference Sheet']) {
    assert.ok(manualText.includes(term), `Manual missing v1.7.0 term: ${term}`);
  }
});
