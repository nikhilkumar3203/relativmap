import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const engine = createRelativEngine(loadDataBundleFromDisk());
const { gr, sr, gazetteer, constants } = engine;

function assertCloseRel(actual, expected, tolRel, label = '') {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(err <= tolRel, `${label}: expected ${expected}, got ${actual} (relErr=${err})`);
}

test('Stage 2 expanded gazetteer includes scientific landmarks and GEO orbit', () => {
  for (const id of ['jo-dead-sea', 'ae-burj-khalifa', 'us-mount-washington', 'pe-la-rinconada', 'in-bengaluru', 'orb-geo']) {
    const entry = gazetteer.getById(id);
    assert.ok(entry, `Missing Stage 2 landmark ${id}`);
  }
  const geo = gazetteer.getById('orb-geo');
  const orb = gr.orbitalClockBreakdown({
    orbitalRadius_m: geo.orbital_radius_m,
    orbitalSpeed_ms: geo.orbital_speed_ms,
    referencePotential_m2s2: constants.W0_geoid.value,
    mu_m3s2: constants.GM_earth.value,
  }).value;
  assertCloseRel(orb.grUsPerDay, 51.127, 1e-3, 'GEO GR us/d');
  assertCloseRel(orb.srUsPerDay, -4.544, 1e-3, 'GEO SR us/d');
  assertCloseRel(orb.netUsPerDay, 46.583, 1e-3, 'GEO net us/d');
});

test('Flamm paraboloid embedding matches exact analytical values and carries EDUCATIONAL_VISUAL metadata', () => {
  const rsSun = gr.schwarzschildRadiusFromGM(constants.GM_sun.value).value;
  const f2 = gr.flammEmbeddingZ(2 * rsSun, rsSun);
  const f3 = gr.flammEmbeddingZ(3 * rsSun, rsSun);
  assert.equal(f2.tier, 'EDUCATIONAL_VISUAL');
  assert.equal(f2.representation, 'GEOMETRIC');
  assert.equal(f2.exaggerationFactor, 1);
  assertCloseRel(f2.value, 2 * rsSun, 1e-12, 'z(2 r_s) = 2 r_s');
  assertCloseRel(f3.value, 2 * Math.sqrt(2) * rsSun, 1e-12, 'z(3 r_s) = 2*sqrt(2)*r_s');
});

test('atmospheric muon column matches Mt. Washington and Everest survival checkpoints', () => {
  const mw = sr.muonSurvival(1917, 0.994).value;
  assertCloseRel(mw.classicalSurvivalFraction, 0.0537, 5e-3, 'Mt. Washington classical');
  assertCloseRel(mw.relativisticSurvivalFraction, 0.7263, 5e-3, 'Mt. Washington relativistic');

  const ev = sr.muonSurvival(8848.86, 0.994).value;
  assert.ok(ev.classicalSurvivalFraction < 1e-5);
  assertCloseRel(ev.relativisticSurvivalFraction, 0.2285, 5e-3, 'Everest relativistic');
});
