import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { PhysicsValidationError } from '../core/errors.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Observatory catalog integrity: valid data-quality tags, attribution metadata, and explicit multi-messenger channels', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const cat = engine.observatoryCatalog;
  const astro = engine.astrophysics;

  assert.ok(cat.datasets.length >= 4);
  assert.ok(astro.stars.length >= 25);
  assert.ok(astro.exoplanets.length >= 18);
  assert.ok(astro.galaxies.length >= 13);
  assert.ok(astro.extremes.length >= 11);
  assert.ok(astro.events.length >= 5);

  for (const ds of cat.datasets) {
    assert.ok(ds.name && ds.sourceOrg && ds.releaseVersion && ds.coordinateSystem && ds.limitations);
  }

  for (const group of [astro.stars, astro.exoplanets, astro.galaxies, astro.extremes, astro.events]) {
    for (const item of group) {
      assert.ok(item.id && item.name && item.sourceRef, `Missing metadata on ${item?.id}`);
      assert.equal(engine.accuracy.isValidDataQualityTag(item.qualityTag), true, `Bad qualityTag on ${item.id}`);
    }
  }

  // Every event must explicitly document detected vs undetected channels (zero fabricated detections)
  const expectedChannels = ['radio', 'infrared', 'optical', 'uv', 'xray', 'gamma', 'gw', 'neutrino'];
  for (const ev of astro.events) {
    for (const ch of expectedChannels) {
      assert.ok(ch in ev.channels, `${ev.id} missing channel ${ch}`);
      assert.equal(typeof ev.channels[ch].observed, 'boolean');
    }
  }
  assert.equal(astro.getEvent('gw150914').channels.optical.observed, false);
  assert.equal(astro.getEvent('gw170817').channels.neutrino.observed, false);
});

test('Astrophysics core: Stefan-Boltzmann, log g, distance modulus, MS lifetime, and evolution branching', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const astro = engine.astrophysics;

  const sbSun = astro.stefanBoltzmannLuminosity({ radius_solar: 1, teff_K: 5772 });
  assert.equal(engine.accuracy.isValidScienceResult(sbSun), true);
  assert.ok(Math.abs(sbSun.value.luminosity_solar - 1.0) < 1e-4);
  assert.ok(Math.abs(sbSun.value.wienPeak_nm - 502.04) < 0.2);

  const gravSiriusB = astro.stellarSurfaceGravityAndDensity({ mass_solar: 1.018, radius_solar: 0.008098 });
  assert.equal(engine.accuracy.isValidScienceResult(gravSiriusB), true);
  assert.ok(gravSiriusB.value.meanDensity_g_cm3 > 1e5);
  assert.ok(gravSiriusB.value.logG_cgs > 8.0);

  // Distance modulus 3-way solve round-trip
  const dmFromDist = astro.magnitudeDistanceModulus({ distance_pc: 100, absMag: 5.0 });
  assert.ok(Math.abs(dmFromDist.value.appMag - 10.0) < 1e-12);
  const dmBack = astro.magnitudeDistanceModulus({ appMag: 10.0, absMag: 5.0 });
  assert.ok(Math.abs(dmBack.value.distance_pc - 100) < 1e-11);

  assert.throws(
    () => astro.magnitudeDistanceModulus({ distance_pc: 10 }),
    (e) => e instanceof PhysicsValidationError && e.code === 'MISSING_MAGNITUDE_INPUTS',
  );

  // Evolution branching across initial mass regimes
  assert.equal(astro.stellarEvolutionTrack(0.05).value.regimeId, 'substellar-brown-dwarf');
  assert.equal(astro.stellarEvolutionTrack(0.25).value.regimeId, 'fully-convective-red-dwarf');
  assert.equal(astro.stellarEvolutionTrack(1.0).value.regimeId, 'low-intermediate-agb-wd');
  assert.equal(astro.stellarEvolutionTrack(12.0).value.regimeId, 'core-collapse-neutron-star');
  assert.equal(astro.stellarEvolutionTrack(35.0).value.regimeId, 'massive-black-hole');
});

test('Exoplanets, degenerate remnants, photon channels, and Observation Simulator preserve guards and distance types', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const astro = engine.astrophysics;

  const trapE = astro.getExoplanet('trappist-1-e');
  const kepE = astro.keplerianExoplanetMetrics({
    starMass_solar: trapE.hostMass_solar,
    starRadius_solar: trapE.hostRadius_solar,
    starTeff_K: trapE.hostTeff_K,
    semiMajorAxis_au: trapE.semiMajorAxis_au,
    planetRadius_rearth: trapE.planetRadius_rearth,
    planetMass_mearth: trapE.planetMass_mearth,
  });
  assert.equal(engine.accuracy.isValidScienceResult(kepE), true);
  assert.ok(Math.abs(kepE.value.period_days - trapE.period_days) < 0.15);
  assert.ok(kepE.value.transitDepth_ppm > 4000 && kepE.value.transitDepth_ppm < 6000);
  assert.ok(kepE.value.habitabilityCaveat.includes('NOT a habitability assessment'));
  assert.throws(() => astro.keplerianExoplanetMetrics({ bondAlbedo: 1.0 }));

  const fastPsr = astro.degenerateCompactProfile({ kind: 'pulsar', mass_solar: 1.4, radius_km: 12, period_ms: 1.396 });
  assert.equal(engine.accuracy.isValidScienceResult(fastPsr), true);
  assert.ok(fastPsr.value.equatorialSpeed_overC > 0.15 && fastPsr.value.equatorialSpeed_overC < 0.22);
  assert.ok(fastPsr.value.gravRedshiftZ > 0.18 && fastPsr.value.gravRedshiftZ < 0.28);
  assert.throws(() => astro.degenerateCompactProfile({ mass_solar: 2.0, radius_km: 4.0 })); // inside 2*r_s ~ 5.9 km!

  const radio21 = astro.photonMessengerEnergy({ wavelength_m: 0.21106 });
  assert.equal(radio21.value.channel, 'Radio');
  const gammaTeV = astro.photonMessengerEnergy({ energy_eV: 1e12 });
  assert.equal(gammaTeV.value.channel, 'Gamma rays');

  // High-z galaxy observation correctly distinguishes D_A (angular size) vs D_L (brightness)
  const gnz11 = astro.observationAppearance({
    physicalDiameter_m: 500 * 1000 * engine.constants.pc.value,
    absMag: -21.5,
    redshift: 10.6,
    aperture_m: 6.5, // JWST scale
    obsWavelength_nm: 2000,
  });
  assert.equal(engine.accuracy.isValidScienceResult(gnz11), true);
  assert.ok(gnz11.value.dL_pc > gnz11.value.dA_pc * 100);
});

test('IndexedDB v2 fallback dataset store & 40/40 scientific benchmarks pass with v3.1.0 parity', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 40);
  assert.equal(report.passedCount, 40);
  assert.equal(report.allPassed, true);

  const store = await createRunsStore();
  await store.saveDataset({
    datasetId: 'test-nasa-pack',
    name: 'Test Exoplanet Subset',
    category: 'exoplanets',
    records: [{ id: 'x1', name: 'Test b' }],
  });
  const packs = await store.listDatasets();
  assert.equal(packs.length, 1);
  assert.equal(packs[0].recordCount, 1);
  await store.removeDataset('test-nasa-pack');
  assert.equal((await store.listDatasets()).length, 0);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.1.0');
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(semverToVersionCode(pkg.version), 30100);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v3\.1\.0-[a-z0-9-]+';/);
  assert.ok(sw.includes("'./data/observatory-catalog.json'") && sw.includes("'./core/physics/astrophysics.js'"));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v3.1.0') && readme.includes('40') && readme.includes('32'));
  assert.ok(JSON.stringify(MANUAL_CHAPTERS).includes('40 Checks'));
});
