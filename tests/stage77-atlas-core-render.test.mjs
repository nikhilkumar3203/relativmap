import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { listAtlasChallenges, evaluateAtlasChallenge } from '../core/geo/atlas-challenges.js';
import {
  buildAtlasIntentFromGravity,
  buildAtlasIntentFromVelocity,
  buildAtlasIntentFromObservatory,
  buildAtlasIntentFromCosmos,
  buildAtlasIntentFromTransit,
  buildAtlasIntentFromTimeflow,
  normalizeAtlasHandoff,
  validateAtlasIntent,
} from '../core/atlas-handoff.js';
import { createGeodesyRenderer } from '../render/geodesy-canvas.js';
import { buildReferenceParallels, buildSolarNightPolygon } from '../render/projections.js';
import { buildAtlasCardSpec } from '../ui/atlas-export.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Atlas Core: DD <-> DMS <-> WGS84 Geodetic/Geocentric <-> ECEF XYZ conversions, guards & 3D chord', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // 1. DD <-> DMS round-trip and negative hemispheres
  const dmsLat = engine.geo.decimalToDms(-33.8688, true);
  assert.equal(dmsLat.hemi, 'S');
  assert.equal(dmsLat.deg, 33);
  const backLat = engine.geo.dmsToDecimal(dmsLat, true);
  assert.ok(Math.abs(backLat - -33.8688) < 1e-4);

  assert.throws(() => engine.geo.dmsToDecimal({ deg: 10, min: 65, sec: 0, hemi: 'N' }, true), (e) => e.code === 'OUT_OF_RANGE');
  assert.throws(() => engine.geo.dmsToDecimal({ deg: 10, min: 0, sec: 0, hemi: 'Z' }, true), (e) => e.code === 'INVALID_VALUE');
  assert.throws(() => engine.geo.geodeticToGeocentricAndEcef({ lat: 95, lon: 0, height_m: 0 }), (e) => e.code === 'INVALID_LATITUDE');

  // 2. WGS84 Equator, Pole & 45-degree geodetic vs geocentric offset + ECEF round-trip
  const eq = engine.geo.geodeticToGeocentricAndEcef({ lat: 0, lon: 0, height_m: 0 });
  assert.equal(eq.value.x_m, engine.constants.R_earth_eq.value);
  assert.equal(eq.value.y_m, 0);
  assert.equal(eq.value.z_m, 0);
  assert.ok(engine.accuracy.isValidScienceResult(eq));

  const p45 = engine.geo.geodeticToGeocentricAndEcef({ lat: 45, lon: -74.006, height_m: 1250, surfaceRef: 'ellipsoidal' });
  assert.ok(Math.abs(p45.value.geodeticMinusGeocentricArcmin - 11.545) < 0.02);
  assert.equal(p45.value.surfaceRef, 'ellipsoidal');
  const inv = engine.geo.ecefToGeodetic({ x_m: p45.value.x_m, y_m: p45.value.y_m, z_m: p45.value.z_m });
  assert.ok(engine.accuracy.isValidScienceResult(inv));
  assert.ok(Math.abs(inv.value.latDeg - 45) < 1e-11);
  assert.ok(Math.abs(inv.value.lonDeg - -74.006) < 1e-11);
  assert.ok(Math.abs(inv.value.height_m - 1250) < 1e-7);

  // Polar ECEF inverse branch
  const pole = engine.geo.geodeticToGeocentricAndEcef({ lat: -90, lon: 0, height_m: 0 });
  const invPole = engine.geo.ecefToGeodetic({ x_m: 0, y_m: 0, z_m: pole.value.z_m });
  assert.ok(Math.abs(invPole.value.latDeg - -90) < 1e-12);

  // 3. 3D Comparison (surface geodesic vs Haversine vs exact 3D ECEF chord)
  const jsr = engine.gazetteer.getById('in-jamshedpur');
  const nyc = engine.gazetteer.getById('us-new-york');
  const cmp = engine.geo.compareLocations3D(jsr, nyc);
  assert.ok(engine.accuracy.isValidScienceResult(cmp));
  assert.ok(cmp.value.surfaceGeodesic_m > cmp.value.euclidean3D_m);
  assert.ok(cmp.value.midpointDepthBelowEllipsoid_m > 2000000);
  assert.ok(cmp.value.deltaLonDeg < -100 && cmp.value.deltaLonDeg >= -180);

  // 4. Solar Subsolar Terminator across June Solstice & site day/night status
  const sol = engine.geo.solarSubsolarPoint({
    utcEpoch: { year: 2024, month: 6, day: 20, hour: 20, minute: 51, second: 0 },
    siteLat: 22.8,
    siteLon: 86.18,
  });
  assert.ok(engine.accuracy.isValidScienceResult(sol));
  assert.ok(Math.abs(sol.value.solarDeclinationDeg - 23.435) < 0.05);
  assert.ok(sol.value.subsolarLonDeg < -120 && sol.value.subsolarLonDeg > -145);

  // 5. All 4 Predict-First Geodesy Challenges evaluate validly
  const challenges = listAtlasChallenges();
  assert.equal(challenges.length, 4);
  for (const ch of challenges) {
    const res = evaluateAtlasChallenge(engine, ch.id, ch.correctId);
    assert.equal(res.value.correct, true);
    assert.ok(engine.accuracy.isValidScienceResult(res));
  }
});

test('Atlas Contracts & Renderers: atlasIntent validation, geodesy-canvas, projections & 4-tab PNG cards', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  for (const builder of [
    () => buildAtlasIntentFromGravity({ altB_m: 8848.86 }),
    () => buildAtlasIntentFromVelocity({ beta: 0.9, distance_m: 1200000 }),
    () => buildAtlasIntentFromObservatory({ siteId: 'obs-alma-chajnantor', objectName: 'M87' }),
    () => buildAtlasIntentFromCosmos({ z: 1.5, modelId: 'planck-2018' }),
    () => buildAtlasIntentFromTransit({ pingMode: 'moon', destLabel: 'Proxima' }),
    () => buildAtlasIntentFromTimeflow({ bodyId: 'iss', bodyName: 'ISS', utcUnixMs: 1718916660000 }),
  ]) {
    const raw = builder();
    validateAtlasIntent(raw);
    const norm = normalizeAtlasHandoff(raw);
    assert.ok(norm && Object.isFrozen(norm));
  }

  assert.throws(() => engine.bus.publish({ atlasIntent: { seq: 1, sourceWorkspace: 'atlas', targetSub: 'bad', lat: 0 } }), (e) => e.code === 'INVALID_VALUE');
  assert.throws(() => engine.bus.publish({ atlasIntent: { seq: 1, sourceWorkspace: 'atlas', targetSub: 'explorer', lat: 120 } }), (e) => e.code === 'INVALID_LATITUDE');

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const canvas = document.createElement('canvas');
    const r = createGeodesyRenderer(canvas);
    r.setState({ latDeg: 45, geocentricLatDeg: 44.808, offsetArcmin: 11.545, gamma0_ms2: 9.8062, spin_ms: 329.4 });
    r.destroy();

    const parallels = buildReferenceParallels();
    assert.ok(parallels.equator.coordinates.length > 50);
    const night = buildSolarNightPolygon(23.4, -132.3);
    assert.ok(night && Array.isArray(night.coordinates));

    const a = engine.gazetteer.getById('in-jamshedpur');
    const b = engine.gazetteer.getById('us-new-york');
    const cmp3D = engine.geo.compareLocations3D(a, b).value;
    const coordProfile = engine.geo.geodeticToGeocentricAndEcef({ lat: b.lat, lon: b.lon, height_m: b.elevation_m }).value;
    for (const sub of ['explorer', 'coords', 'geodesy', 'compare']) {
      const spec = buildAtlasCardSpec({
        activeSub: sub,
        layer: 'light',
        origin: a,
        dest: b,
        cmp3D,
        coordProfile,
        geodesyState: { latDeg: 45, localG_ms2: 9.806, clockSensitivityPer100m_nsDay: 0.094, offsetArcmin: 11.545 },
      });
      assert.ok(spec.title && spec.rows.length === 4 && spec.filename.endsWith('.png'));
    }
  });
});
