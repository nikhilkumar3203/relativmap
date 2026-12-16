import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const engine = createRelativEngine(loadDataBundleFromDisk());
const { sr, constants } = engine;
const c = constants.c.value;

function assertCloseRel(actual, expected, tolRel, label = '') {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(err <= tolRel, `${label}: expected ${expected}, got ${actual} (relErr=${err})`);
}

test('Lorentz factor analytical checkpoints', () => {
  assert.equal(sr.lorentzFactor(0).value, 1);
  assertCloseRel(sr.lorentzFactor(0.5).value, 2 / Math.sqrt(3), 1e-12, 'gamma(0.5)');
  assertCloseRel(sr.lorentzFactor(Math.sqrt(3) / 2).value, 2, 1e-12, 'gamma(sqrt(3)/2)');
  assertCloseRel(sr.lorentzFactor(0.99).value, 1 / Math.sqrt(1 - 0.99 ** 2), 1e-12, 'gamma(0.99)');
});

test('velocity addition, Doppler reciprocity, and Lorentz interval invariance', () => {
  const w = sr.velocityAddition1D(0.7, 0.7).value;
  assertCloseRel(w.beta, 1.4 / 1.49, 1e-12, '0.7c + 0.7c');
  assert.ok(w.beta < 1);

  const dopApp = sr.relativisticDoppler(0.9, 1).value.factor;
  const dopRec = sr.relativisticDoppler(-0.9, 1).value.factor;
  assertCloseRel(dopApp, Math.sqrt(1.9 / 0.1), 1e-12, 'Doppler approaching');
  assertCloseRel(dopApp * dopRec, 1, 1e-12, 'Doppler reciprocity');

  const x = 1.5e7;
  const t = 0.08;
  const s2 = c * c * t * t - x * x;
  const boosted = sr.lorentzTransform1D({ x_m: x, t_s: t, beta: 0.75 }).value;
  const s2Prime = c * c * boosted.tPrime_s ** 2 - boosted.xPrime_m ** 2;
  assertCloseRel(s2Prime, s2, 1e-11, 'Minkowski interval invariance');
});

test('rapidity round-trip holds across ultra-low and ultra-high beta', () => {
  for (const beta of [1e-9, 1e-4, 0.1, 0.5, 0.9, 0.999, 0.999999, 0.99999999]) {
    const eta = sr.rapidityFromBeta(beta).value;
    const roundTrip = sr.betaFromRapidity(eta).value;
    assertCloseRel(roundTrip.beta, beta, 1e-12, `round-trip beta=${beta}`);
    assert.ok(roundTrip.oneMinusAbsBeta > 0);
  }
});

test('kinetic energy avoids Float64 cancellation at walking speed and matches E=gamma mc^2 at 0.9c', () => {
  const vWalk = 1.4; // m/s
  const m = 70; // kg
  const classicalKE = 0.5 * m * vWalk * vWalk;
  const relKE = sr.kineticEnergy(m, vWalk / c).value;
  assertCloseRel(relKE, classicalKE, 1e-10, 'walking speed KE matches 1/2 mv^2');

  const ke90 = sr.kineticEnergy(1, 0.9).value;
  assertCloseRel(ke90, (1 / Math.sqrt(1 - 0.81) - 1) * c * c, 1e-12, 'KE/kg at 0.9c');

  // Energy-momentum relation E^2 = (pc)^2 + (mc^2)^2
  const E = sr.totalEnergy(2, 0.86).value;
  const p = sr.momentum(2, 0.86).value;
  assertCloseRel(E * E, (p * c) ** 2 + (2 * c * c) ** 2, 1e-12, 'E^2 = (pc)^2 + (mc^2)^2');
});

test('cosmic-ray muon survival matches Frisch-Smith range benchmark', () => {
  const muon = sr.muonSurvival(1907, 0.994).value;
  assertCloseRel(muon.gamma, 9.142434, 1e-5, 'muon gamma');
  assertCloseRel(muon.classicalMeanRange_m, 655.6, 1e-3, 'classical range');
  assertCloseRel(muon.relativisticMeanRange_m, 5993.7, 1e-3, 'relativistic range');
  assert.ok(muon.relativisticSurvivalFraction > muon.classicalSurvivalFraction * 10);
});
