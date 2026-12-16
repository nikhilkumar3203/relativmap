import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const engine = createRelativEngine(loadDataBundleFromDisk());
const { gr, constants } = engine;

function assertCloseRel(actual, expected, tolRel, label = '') {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(err <= tolRel, `${label}: expected ${expected}, got ${actual} (relErr=${err})`);
}

test('Schwarzschild radii and horizon markers across Earth to M87*', () => {
  const rsEarth = gr.schwarzschildRadiusFromGM(constants.GM_earth.value).value;
  assertCloseRel(rsEarth * 1000, 8.8701, 1e-3, 'Earth r_s mm');

  const rsSun = gr.schwarzschildRadiusFromGM(constants.GM_sun.value).value;
  assertCloseRel(rsSun / 1000, 2.9533, 1e-3, 'Sun r_s km');

  const rsSgrA = gr.schwarzschildRadiusFromGM(4.3e6 * constants.GM_sun.value).value;
  assertCloseRel(rsSgrA / 1000, 1.2699e7, 1e-3, 'Sgr A* r_s km');

  const rsM87 = gr.schwarzschildRadiusFromGM(6.5e9 * constants.GM_sun.value).value;
  assertCloseRel(rsM87 / constants.AU.value, 128.32, 1e-3, 'M87* r_s AU');

  assertCloseRel(gr.photonSphereRadius(rsSun).value, 1.5 * rsSun, 1e-12, 'photon sphere');
  assertCloseRel(gr.iscoRadius(rsSun).value, 3 * rsSun, 1e-12, 'ISCO');
  assertCloseRel(gr.shadowCriticalImpactParameter(rsSun).value / rsSun, 2.598076, 1e-5, 'shadow b_crit');
});

test('Float64 rationalized 1 - sqrt(1 - x) beats naive subtraction at Earth surface', () => {
  const rsEarth = gr.schwarzschildRadiusFromGM(constants.GM_earth.value).value;
  const xEarth = rsEarth / constants.R_earth_mean.value;
  const naive = 1 - Math.sqrt(1 - xEarth);
  const rationalized = gr._math.rationalizedOneMinusSqrtOneMinusX(xEarth);
  // Compare against high-precision Taylor series x/2 + x^2/8
  const taylorRef = xEarth / 2 + (xEarth * xEarth) / 8;
  const naiveErr = Math.abs(naive - taylorRef) / taylorRef;
  const ratErr = Math.abs(rationalized - taylorRef) / taylorRef;
  assert.ok(naiveErr > 1e-8, `expected noticeable naive error, got ${naiveErr}`);
  assert.ok(ratErr < 1e-14, `expected near-exact rationalized error, got ${ratErr}`);
  assert.ok(naiveErr / Math.max(ratErr, 1e-30) > 1e6);
});

test('neutron star surface redshift and weak-field height clocks (1 mm, 33 cm, 1 m, Everest)', () => {
  const rsNS = gr.schwarzschildRadiusFromGM(1.4 * constants.GM_sun.value).value;
  const rate = gr.schwarzschildClockRate(10000, rsNS).value;
  const z = gr.schwarzschildRedshift(10000, rsNS).value;
  assertCloseRel(rate.dtauOverDt, 0.765862, 1e-5, 'NS dtau/dt');
  assertCloseRel(z, 0.30572, 1e-4, 'NS z');

  const mm = gr.weakFieldHeightClockShift(0.001).value.fractionalShift;
  const cm33 = gr.weakFieldHeightClockShift(0.33).value.fractionalShift;
  const oneM = gr.weakFieldHeightClockShift(1).value.fractionalShift;
  const everest = gr.weakFieldHeightClockShift(8848.86).value.nsPerDay;

  assert.ok(mm > 0);
  assertCloseRel(mm, 1.091e-19, 1e-3, 'JILA 1 mm');
  assertCloseRel(cm33, 3.601e-17, 1e-3, 'NIST 33 cm');
  assertCloseRel(oneM, 1.091e-16, 1e-3, '1 meter');
  assertCloseRel(everest, 83.422, 1e-3, 'Everest ns/day');
});

test('GPS geoid W0 breakdown matches factory offset within 0.01 us/day', () => {
  const gps = gr.gpsClockComparison().value;
  assert.ok(Math.abs(gps.grUsPerDay - 45.787) < 0.01);
  assert.ok(Math.abs(gps.srUsPerDay - -7.214) < 0.01);
  assert.ok(Math.abs(gps.netUsPerDay - gps.factoryCompensatedUsPerDay) < 0.01);
  assert.ok(Math.abs(gps.uncorrectedDriftMPerDay / 1000 - 11.564) < 0.02);
});

test('solar limb deflection, Mercury precession, and Shapiro delay', () => {
  assertCloseRel(gr.solarLightDeflection().value.deflection_arcsec, 1.7512, 1e-4, 'Eddington deflection');
  assertCloseRel(gr.solarLightDeflection().value.newtonian_arcsec, 0.8756, 1e-4, 'Newtonian half');
  assertCloseRel(gr.mercuryPrecessionRate().value.arcsecPerCentury, 42.9807, 1e-4, 'Mercury precession');

  const shapiro = gr.shapiroDelay(
    constants.AU.value,
    1.524 * constants.AU.value,
    2 * constants.R_sun.value,
  ).value;
  assertCloseRel(shapiro.roundTrip_s * 1e6, 219.9, 2e-3, 'Shapiro round-trip us');
});
