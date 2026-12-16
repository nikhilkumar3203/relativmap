import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const engine = createRelativEngine(loadDataBundleFromDisk());
const { journeys, geo, constants, units, gazetteer } = engine;

function assertCloseRel(actual, expected, tolRel, label = '') {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(err <= tolRel, `${label}: expected ${expected}, got ${actual} (relErr=${err})`);
}

test('twin paradox and 1g brachistochrone journeys match verified calculations', () => {
  const twin = journeys.twinParadoxRoundTrip(4 * constants.ly.value, 0.8).value;
  assertCloseRel(units.sToYears(twin.earthTime_s), 10.0, 1e-12, 'Twin Earth years');
  assertCloseRel(units.sToYears(twin.travelerTime_s), 6.0, 1e-12, 'Twin ship years');

  const prox = journeys.brachistochroneJourney(4.2465 * constants.ly.value).value;
  assertCloseRel(units.sToYears(prox.coordTime_s), 5.873, 1e-3, 'Proxima Earth yr');
  assertCloseRel(units.sToYears(prox.properTime_s), 3.542, 1e-3, 'Proxima ship yr');
  assertCloseRel(prox.peakBeta, 0.949654, 1e-5, 'Proxima peak beta');

  const andro = journeys.brachistochroneJourney(2.537e6 * constants.ly.value).value;
  assertCloseRel(units.sToYears(andro.properTime_s), 28.632, 1e-3, 'Andromeda ship yr');
  assert.ok(andro.peakOneMinusBeta > 0, '1 - beta must remain strictly > 0');
  assertCloseRel(andro.peakOneMinusBeta, 2.918e-13, 1e-2, 'Andromeda 1 - beta');
  assert.match(units.formatBetaFromRapidity(andro.peakRapidity), /^\(1 - /);
});

test('Mumbai-NYC great circle, chord, light time, and fiber latency', () => {
  const mum = gazetteer.getById('in-mumbai');
  const nyc = gazetteer.getById('us-new-york');
  const paths = geo.lightPathComparison(mum, nyc).value;
  assertCloseRel(paths.arcDistance_m / 1000, 12538.02, 1e-4, 'MUM-NYC arc km');
  assertCloseRel(paths.chordDistance_m / 1000, 10610.44, 1e-4, 'MUM-NYC chord km');
  assertCloseRel(paths.arcLight_s * 1000, 41.822, 1e-4, 'MUM-NYC arc light ms');
  assertCloseRel(paths.chordLight_s * 1000, 35.393, 1e-4, 'MUM-NYC chord light ms');
  assertCloseRel(paths.fiberSurface_s * 1000, 62.42, 1e-3, 'MUM-NYC fiber ms');
  assert.ok(paths.chordDistance_m < paths.arcDistance_m);
});

test('Jamshedpur baseline corridors and Everest clock offset', () => {
  const j = gazetteer.getById('in-jamshedpur');
  const bok = gazetteer.getById('in-bokaro');
  const dh = gazetteer.getById('in-dhanbad');
  const ev = gazetteer.getById('np-everest');
  const nyc = gazetteer.getById('us-new-york');

  assertCloseRel(geo.haversineDistance(j, bok).value / 1000, 96.79, 1e-3, 'JSR-Bokaro km');
  assertCloseRel(geo.haversineDistance(j, dh).value / 1000, 114.56, 1e-3, 'JSR-Dhanbad km');
  assertCloseRel(geo.haversineDistance(j, ev).value / 1000, 581.74, 1e-3, 'JSR-Everest km');
  assertCloseRel(geo.haversineDistance(j, nyc).value / 1000, 12661.54, 1e-4, 'JSR-NYC km');
  assertCloseRel(geo.earthRotationSpeedAtLat(j.lat).value, 428.76, 1e-3, 'JSR rot m/s');

  const dT = engine.gr.weakFieldHeightClockShift(ev.elevation_m - j.elevation_m).value.nsPerDay;
  assertCloseRel(dT, 81.923, 1e-3, 'Everest vs JSR ns/day');
});

test('SlERP great-circle interpolation preserves endpoints and uniform angular spacing', () => {
  const a = { lat: 22.8, lon: 86.18 };
  const b = { lat: 51.5072, lon: -0.1276 };
  const pts = geo.interpolateGreatCircle(a, b, 10).value;
  assert.equal(pts.length, 11);
  assert.ok(Math.abs(pts[0].lat - a.lat) < 1e-9);
  assert.ok(Math.abs(pts[10].lat - b.lat) < 1e-9);
  const step0 = geo.haversineDistance(pts[0], pts[1]).value;
  const step5 = geo.haversineDistance(pts[5], pts[6]).value;
  assertCloseRel(step5, step0, 1e-9, 'equal angular steps');
});
