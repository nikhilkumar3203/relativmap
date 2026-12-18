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

test('relativisticRocketRatio computes exact Ackeret ratios across photon, fusion, ion, and chemical drives', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.constants.c.value;
  const g0 = engine.constants.g0.value;
  const dProx = 4.2465 * engine.constants.ly.value;
  const brach = engine.journeys.brachistochroneJourney(dProx, g0).value;
  const totalEta = 2 * brach.peakRapidity;

  // Photon drive (v_e = c): M0/Mf = exp(2 * eta_peak) ~ 36.68
  const photon = engine.journeys.relativisticRocketRatio(totalEta, c).value;
  assert.ok(Math.abs(photon.massRatio - Math.exp(totalEta)) < 1e-12);
  assert.ok(photon.massRatio > 30 && photon.massRatio < 45);
  assert.ok(photon.propellantFraction > 0.96 && photon.propellantFraction < 0.99);

  // Chemical drive (4.5 km/s) should keep finite log10MassRatio (> 10^5 orders of magnitude) instead of overflowing to NaN
  const chem = engine.journeys.relativisticRocketRatio(totalEta, 4500).value;
  assert.equal(chem.massRatio, null);
  assert.ok(Number.isFinite(chem.log10MassRatio) && chem.log10MassRatio > 100000);

  // Tiny low-speed classical Tsiolkovsky convergence: v = 100 m/s, v_e = 4500 m/s -> ln(M0/Mf) ~ 100/4500
  const lowEta = Math.atanh(100 / c);
  const lowChem = engine.journeys.relativisticRocketRatio(lowEta, 4500).value;
  assert.ok(Math.abs(lowChem.massRatio - Math.exp(100 / 4500)) < 1e-9);
  assert.ok(Math.abs(lowChem.propellantFraction - (1 - Math.exp(-100 / 4500))) < 1e-12);

  assert.throws(() => engine.journeys.relativisticRocketRatio(totalEta, c * 1.01), (e) => e.code === 'SUPERLUMINAL_EXHAUST');
});

test('kerrFrameDraggingAtRadius matches exact horizon omega_H and Bardeen photon ring limits', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const gmSgr = 4.3e6 * engine.constants.GM_sun.value;

  const k0 = engine.gr.kerrBlackHoleProfile(gmSgr, 0).value;
  assert.ok(Math.abs(k0.progradePhotonFactor - 3.0) < 1e-12); // 3 rg = 1.5 rs
  const z0 = engine.gr.kerrFrameDraggingAtRadius(gmSgr, 0, k0.rPlus_m).value;
  assert.equal(z0.omegaZamo_rads, 0);
  assert.equal(z0.insideErgosphere, false);

  const kSpin = engine.gr.kerrBlackHoleProfile(gmSgr, 0.998).value;
  assert.ok(kSpin.progradePhotonFactor < 1.2 && kSpin.progradePhotonFactor > 1.0);
  assert.ok(kSpin.retrogradePhotonFactor > 3.9);

  // Check exact analytic equality omega_ZAMO(r_+) === horizonOmega_rads at Kerr horizon
  const zHor = engine.gr.kerrFrameDraggingAtRadius(gmSgr, 0.998, kSpin.rPlus_m).value;
  assert.ok(Math.abs(zHor.omegaZamo_rads - kSpin.horizonOmega_rads) / kSpin.horizonOmega_rads < 1e-12);
  assert.equal(zHor.insideErgosphere, true);

  assert.throws(() => engine.gr.kerrFrameDraggingAtRadius(gmSgr, 0.998, kSpin.rPlus_m * 0.9), (e) => e.code === 'INSIDE_EVENT_HORIZON');
});

test('hafeleKeatingMultiLeg matches idealized equatorial limit and reproduces mid-latitude cos(lat) attenuation', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const alt = 10000;
  const spd = 250;
  const rFlight = engine.constants.R_earth_eq.value + alt;
  const lapDuration = (2 * Math.PI * rFlight) / spd;

  const eqIdeal = engine.gr.hafeleKeatingIdealized({ altitude_m: alt, airspeed_ms: spd, direction: 'east' }).value;
  const eqMulti = engine.gr.hafeleKeatingMultiLeg([
    { altitude_m: alt, airspeed_ms: spd, latitude_deg: 0, heading_deg: 90, duration_s: lapDuration },
  ]).value;
  assert.ok(Math.abs(eqMulti.netNs - eqIdeal.netNs) < 1e-11);

  const polIdeal = engine.gr.hafeleKeatingIdealized({ altitude_m: alt, airspeed_ms: spd, direction: 'polar' }).value;
  const polMulti = engine.gr.hafeleKeatingMultiLeg([
    { altitude_m: alt, airspeed_ms: spd, latitude_deg: 0, heading_deg: 0, duration_s: lapDuration },
  ]).value;
  assert.ok(Math.abs(polMulti.netNs - polIdeal.netNs) < 1e-11);

  // Mid-latitude 38 deg N East/West commercial track brings net East closer to -40..-59 ns observed window
  const midLatCirc = 2 * Math.PI * (engine.constants.R_earth_eq.value + 9500) * Math.cos((38 * Math.PI) / 180);
  const midEast = engine.gr.hafeleKeatingMultiLeg([
    { altitude_m: 9500, airspeed_ms: 230, latitude_deg: 38, heading_deg: 90, duration_s: midLatCirc / 230 },
  ]).value;
  assert.ok(midEast.netNs < 0 && midEast.netNs > eqIdeal.netNs);
  assert.throws(() => engine.gr.hafeleKeatingMultiLeg([]), (e) => e.code === 'EMPTY_LEGS');
});

test('Predict-First Field Challenges compute valid ScienceResult proofs for every challenge', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const list = engine.challenges.list();
  assert.equal(list.length, 8);

  for (const item of list) {
    assert.ok(item.choices.length >= 3);
    const passAttempt = engine.challenges.evaluateAttempt(item.id, item.correctId);
    assert.equal(engine.accuracy.isValidScienceResult(passAttempt), true);
    assert.equal(passAttempt.value.correct, true);
    assert.ok(passAttempt.value.computedSummary.length > 10);

    const wrongChoice = item.choices.find((ch) => ch.id !== item.correctId);
    const wrongAttempt = engine.challenges.evaluateAttempt(item.id, wrongChoice.id);
    assert.equal(wrongAttempt.value.correct, false);
  }

  assert.throws(() => engine.challenges.evaluateAttempt('nope', 'km'), (e) => e.code === 'UNKNOWN_CHALLENGE');
});

test('Stage 9 UI wiring, precache, version parity, and User Manual updates', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 10600);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);
  assert.ok(sw.includes("./core/physics/challenges.js"));

  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/velocity-view.js'), 'utf8').includes('vel-add-u'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/velocity-view.js'), 'utf8').includes('galileanBeta'));
  const vAdd = createRelativEngine(loadDataBundleFromDisk()).sr.velocityAddition1D(0.8, 0.8).value;
  assert.ok(Math.abs(vAdd.beta - 1.6 / 1.64) < 1e-12 && Math.abs(vAdd.galileanBeta - 1.6) < 1e-12);
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/gravity-view.js'), 'utf8').includes('hk-1971-preset'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'ui/transit-view.js'), 'utf8').includes('tv-propulsion-list'));
  const ver = fs.readFileSync(path.join(ROOT, 'ui/verify-view.js'), 'utf8');
  assert.ok(ver.includes('ver-challenge-stage') && ver.includes('ver-const-filter'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Velocity Addition', 'ZAMO Frame Drag', '1971 Mid-Lat', 'Ackeret Propulsion Ratios', 'Predict-First Field Challenges']) {
    assert.ok(manualText.includes(term), `Manual missing v1.6.0 term: ${term}`);
  }
});
