import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const engine = createRelativEngine(loadDataBundleFromDisk());
const { terrell, lensing, orbits, gr, constants, accuracy } = engine;

function assertCloseRel(actual, expected, tolRel, label = '') {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(err <= tolRel, `${label}: expected ${expected}, got ${actual} (relErr=${err})`);
}

test('Penrose (1959): relativistic sphere silhouette stays circular in OPTICAL mode', () => {
  const opt = terrell.projectMesh({ shape: 'sphere', beta: 0.8, mode: 'OPTICAL', cameraDist: 500 });
  const meas = terrell.projectMesh({ shape: 'sphere', beta: 0.8, mode: 'MEASUREMENT', cameraDist: 500 });
  assert.equal(accuracy.isValidScienceResult(opt), true);
  assert.equal(opt.representation, 'OPTICAL');
  assert.equal(meas.representation, 'MEASUREMENT');
  assert.ok(Math.abs(opt.value.aspectRatio - 1.0) < 0.01, `Expected circular aspect ~1, got ${opt.value.aspectRatio}`);
  assertCloseRel(meas.value.aspectRatio, 0.6, 0.01, 'Lorentz coordinate sphere flattens to 1/gamma=0.6');
});

test('Terrell (1959): cube rotates by arcsin(beta) and reveals back face in OPTICAL mode', () => {
  const beta = 0.8;
  const opt = terrell.projectMesh({ shape: 'cube', beta, mode: 'OPTICAL', cameraDist: 500 }).value;
  assertCloseRel(opt.terrellRotation_deg, (Math.asin(beta) * 180) / Math.PI, 1e-10, 'arcsin(beta)');
  const backLeft = terrell.projectPoint({ xi: -1, eta: 0, zeta: -1, beta, cameraDist: 500, mode: 'OPTICAL' }).x;
  const frontLeft = terrell.projectPoint({ xi: -1, eta: 0, zeta: 1, beta, cameraDist: 500, mode: 'OPTICAL' }).x;
  const frontRight = terrell.projectPoint({ xi: 1, eta: 0, zeta: 1, beta, cameraDist: 500, mode: 'OPTICAL' }).x;
  assertCloseRel(frontLeft - backLeft, 2 * beta, 0.01, 'revealed left/back face ~ 2*sin(theta)');
  assertCloseRel(frontRight - frontLeft, 2 / Math.cosh(Math.atanh(beta)), 0.01, 'front face ~ 2*cos(theta)');
});

test('thin-lens Einstein ring, double-image invariant, and Beloborodov neutron star visibility', () => {
  const ring = lensing.pointMassImages(0, 1.0);
  assert.equal(accuracy.isValidScienceResult(ring), true);
  assert.equal(ring.value.isEinsteinRing, true);
  assertCloseRel(ring.value.thetaPlus, 1.0, 1e-12, 'theta_+ = thetaE');

  const dbl = lensing.pointMassImages(0.6, 1.0).value;
  assertCloseRel(dbl.thetaPlus * dbl.thetaMinus, -1.0, 1e-12, 'theta_+ * theta_- = -thetaE^2');
  assertCloseRel(dbl.thetaPlus + dbl.thetaMinus, 0.6, 1e-12, 'theta_+ + theta_- = beta');

  const rsNS = gr.schwarzschildRadiusFromGM(1.4 * constants.GM_sun.value).value;
  const vis = lensing.neutronStarSurfaceVisibility(10000, rsNS);
  assert.equal(accuracy.isValidScienceResult(vis), true);
  assertCloseRel(vis.value.psiMax_deg, 134.82, 1e-3, 'NS max polar angle');
  assertCloseRel(vis.value.visibleFraction, 0.8525, 2e-3, 'NS visible surface ~85.2%');
});

test('RK4 Schwarzschild geodesic conserves energy and converges to 1PN perihelion formula', () => {
  const orb = orbits.integrateSchwarzschildOrbit({ ellTilde: 20, eccentricity: 0.25, orbits: 1.5, dPhi: 0.002, includeGR: true });
  assert.equal(accuracy.isValidScienceResult(orb), true);
  assert.equal(orb.tier, 'NUMERICAL_SIM');
  assert.equal(orb.value.plunged, false);
  assert.ok(orb.value.maxEnergyDrift < 1e-10, `Energy drift too high: ${orb.value.maxEnergyDrift}`);
  assertCloseRel(orb.value.measuredShift_deg, orb.value.weakField1PN_deg, 0.01, '1PN convergence at ell=20');

  const newton = orbits.integrateSchwarzschildOrbit({ ellTilde: 4.5, eccentricity: 0.25, orbits: 1.5, dPhi: 0.005, includeGR: false }).value;
  assert.ok(Math.abs(newton.measuredShift_deg) < 0.01, `Newtonian orbit must not precess (got ${newton.measuredShift_deg})`);
});
