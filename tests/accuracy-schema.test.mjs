import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const engine = createRelativEngine(loadDataBundleFromDisk());

test('accuracy tiers expose all 5 approved enum IDs and metadata', () => {
  const expected = [
    'EXACT_MODEL',
    'WEAK_FIELD_APPROX',
    'NUMERICAL_SIM',
    'EDUCATIONAL_VISUAL',
    'HYPOTHETICAL',
  ];
  assert.deepEqual(Object.keys(engine.accuracy.ACCURACY_TIERS), expected);
  for (const id of expected) {
    assert.equal(engine.accuracy.ACCURACY_TIER_META[id].id, id);
    assert.ok(engine.accuracy.ACCURACY_TIER_META[id].label.length > 0);
    assert.match(engine.accuracy.ACCURACY_TIER_META[id].colorHex, /^#[0-9A-Fa-f]{6}$/);
  }
});

test('every public physics and geo calculation returns a frozen valid ScienceResult', () => {
  const samples = [
    engine.sr.rapidityFromBeta(0.5),
    engine.sr.betaFromRapidity(1.0),
    engine.sr.oneMinusBetaFromRapidity(12),
    engine.sr.gammaFromRapidity(1.5),
    engine.sr.lorentzFactor(0.8),
    engine.sr.timeDilation(10, 0.8),
    engine.sr.lengthContraction(1000, 0.8),
    engine.sr.simultaneityShift(1e7, 0.1),
    engine.sr.velocityAddition1D(0.7, 0.7),
    engine.sr.relativisticDoppler(0.9, 500),
    engine.sr.kineticEnergy(1, 0.9),
    engine.sr.totalEnergy(1, 0.9),
    engine.sr.momentum(1, 0.9),
    engine.sr.momentumFromRapidity(12, 1),
    engine.sr.dopplerSpectrumFromRapidity(4, 532),
    engine.sr.invariantInterval1D({ dt_s: 2, dx_m: 3e8, beta: 0.5 }),
    engine.sr.lorentzTransform1D({ x_m: 1000, t_s: 1e-5, beta: 0.5 }),
    engine.sr.muonSurvival(1907, 0.994),
    engine.gr.schwarzschildRadius(1.9884e30),
    engine.gr.schwarzschildRadiusFromGM(engine.constants.GM_sun.value),
    engine.gr.photonSphereRadius(2953),
    engine.gr.iscoRadius(2953),
    engine.gr.shadowCriticalImpactParameter(2953),
    engine.gr.schwarzschildClockRate(10000, 4135),
    engine.gr.schwarzschildRedshift(10000, 4135),
    engine.gr.gravitationalPotentialDiff(6378137, 26560000),
    engine.gr.weakFieldHeightClockShift(10),
    engine.gr.gpsClockComparison(),
    engine.gr.hafeleKeatingIdealized({ direction: 'east' }),
    engine.gr.solarLightDeflection(),
    engine.gr.mercuryPrecessionRate(),
    engine.gr.shapiroDelay(engine.constants.AU.value, 1.524 * engine.constants.AU.value, 2 * engine.constants.R_sun.value),
    engine.gr.flammEmbeddingZ(5000, 2953),
    engine.gr.kerrBlackHoleProfile(engine.constants.GM_sun.value * 10, 0.9),
    engine.gr.kerrFrameDraggingAtRadius(engine.constants.GM_sun.value * 10, 0.9, 50000),
    engine.gr.orbitalAndEscapeProfile(engine.constants.R_earth_eq.value),
    engine.gr.tidalAccelerationAtRadius(engine.constants.GM_sun.value * 10, 1e6),
    engine.gr.evaluateHeightClockDelta({ altA_m: 0, altB_m: 1000 }),
    engine.gr.marsConjunctionState({ phaseDeg: 175 }),
    engine.journeys.constantSpeedJourney(1e16, 0.5),
    engine.journeys.relativisticRocketRatio(4, engine.constants.c.value),
    engine.lensing.einsteinRadiusArcsec({ gm_m3s2: engine.constants.GM_sun.value, dLens_m: 1e20, dSource_m: 2e20 }),
    engine.lensing.pointMassImages(0.5),
    engine.lensing.neutronStarSurfaceVisibility(10000, 4135),
    engine.orbits.integrateSchwarzschildOrbit({ ellTilde: 4.5, eccentricity: 0.25, orbits: 1, dPhi: 0.02 }),
    engine.journeys.brachistochroneJourney(4.2465 * engine.constants.ly.value),
    engine.journeys.twinParadoxRoundTrip(4 * engine.constants.ly.value, 0.8),
    engine.journeys.lightTravelTime(engine.constants.AU.value),
    engine.journeys.fiberTravelTime(1e7),
    engine.journeys.energyEquivalency(1e15),
    engine.geo.haversineDistance({ lat: 22.8, lon: 86.18 }, { lat: 19.076, lon: 72.8777 }),
    engine.geo.chordDistanceThroughEarth({ lat: 22.8, lon: 86.18 }, { lat: 19.076, lon: 72.8777 }),
    engine.geo.greatCircleAzimuth({ lat: 22.8, lon: 86.18 }, { lat: 40.7128, lon: -74.006 }),
    engine.geo.interpolateGreatCircle({ lat: 22.8, lon: 86.18 }, { lat: 40.7128, lon: -74.006 }, 8),
    engine.geo.earthRotationSpeedAtLat(22.8),
    engine.geo.lightPathComparison({ lat: 22.8, lon: 86.18 }, { lat: 40.7128, lon: -74.006 }),
    engine.geo.gpsDriftRadius(38.574, 1),
    engine.geo.ellipsoidalDistanceVincenty({ lat: 22.8, lon: 86.18 }, { lat: 51.5074, lon: -0.1278 }),
    engine.geo.orbitalLinkGeometry(0, 26560000),
    engine.gr.somiglianaGravity(22.8, 135),
    engine.sr.aberrationAndBeaming(90, 0.6),
    engine.sr.minkowskiBoostGrid(0.8),
    engine.journeys.threePhaseJourney({ distance_m: engine.constants.ly.value, accel_ms2: engine.constants.g0.value, maxBeta: 0.5 }),
    engine.gr.schwarzschildProperRadialDistance({ rInner_m: 1000, rOuter_m: 2000, rs_m: 1000 }),
    engine.gr.gravitationalWaveBinaryQuadrupole({ m1Solar: 36, m2Solar: 29, separationOverRsTot: 3, distanceMpc: 410 }),
    engine.cosmology.hubbleAtRedshift(1.0, engine.cosmology.getPreset('planck-2018')),
    engine.cosmology.cosmologicalDistances(1.0, engine.cosmology.getPreset('planck-2018')),
    engine.cosmology.angularDiameterDistanceBetween(0.5, 2.0, engine.cosmology.getPreset('planck-2018')),
    engine.cosmology.cosmicAgeAndHorizons(0, engine.cosmology.getPreset('planck-2018')),
    engine.cosmology.redshiftComparisons(2.0, { rawParams: engine.cosmology.getPreset('planck-2018') }),
    engine.cosmology.sampleExpansionHistory({ aMin: 0.2, aMax: 1.5, steps: 6, rawParams: engine.cosmology.getPreset('planck-2018') }),
  ];

  for (const res of samples) {
    assert.equal(engine.accuracy.isValidScienceResult(res), true, `Invalid ScienceResult for model ${res?.model}`);
  }
});

test('EDUCATIONAL_VISUAL rejects missing exaggerationFactor and Optical tags stay explicit', () => {
  assert.throws(
    () =>
      engine.accuracy.createScienceResult({
        value: 1,
        unit: 'm',
        tier: 'EDUCATIONAL_VISUAL',
        model: 'test-no-factor',
        validRange: 'test',
        approximationNote: 'test',
        sourceRef: 'test',
      }),
    (err) => err.code === 'MISSING_EXAGGERATION_FACTOR',
  );
  assert.equal(engine.sr.relativisticDoppler(0.5).representation, 'OPTICAL');
  assert.equal(engine.sr.lengthContraction(100, 0.5).representation, 'MEASUREMENT');
});

test('scientific constants are deeply frozen at runtime', () => {
  assert.equal(Object.isFrozen(engine.constants), true);
  assert.throws(() => {
    engine.constants.c.value = 100;
  }, TypeError);
});
