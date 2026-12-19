/**
 * Unified RelativMap Pure Core Engine Factory.
 * Accepts plain JSON data bundles via Dependency Injection (safe in Node,
 * browser PWAs, Web Workers, and Capacitor Android WebViews without import assertions).
 */

import {
  deepFreeze,
  ACCURACY_TIERS,
  ACCURACY_TIER_META,
  SCIENTIFIC_LEVELS,
  REPRESENTATIONS,
  DATA_QUALITY_TIERS,
  DATA_QUALITY_META,
  createScienceResult,
  isValidScienceResult,
  isValidDataQualityTag,
} from './accuracy.js';
import * as units from './units.js';
import { PhysicsValidationError } from './errors.js';
import { createSrModule } from './physics/sr.js';
import { createGrModule } from './physics/gr.js';
import { createJourneysModule } from './physics/journeys.js';
import { createTerrellModule } from './physics/terrell.js';
import { createLensingModule } from './physics/lensing.js';
import { createOrbitsModule } from './physics/orbits.js';
import { createCosmologyModule } from './physics/cosmology.js';
import { createAstrophysicsModule } from './physics/astrophysics.js';
import { createTimeModule } from './time/timescale.js';
import { createLiveClockController, CLOCK_MODES, CLOCK_SYNC_STATUS } from './time/live-clock.js';
import { createFramesModule } from './physics/frames.js';
import { createKeplerModule } from './physics/kepler.js';
import { createSgp4Module } from './physics/sgp4.js';
import { createEphemerisModule } from './physics/ephemeris.js';
import { createNBodyModule } from './physics/nbody.js';
import * as trails from './physics/trails.js';
import { createTimeflowAnalysisModule } from './physics/timeflow-analysis.js';
import { createTimeflowProfilesModule } from './physics/timeflow-profiles.js';
import { createTimeflowDiscoveryModule } from './physics/timeflow-discovery.js';
import { createTransferModule } from './physics/transfer.js';
import { createEventRadarModule } from './physics/event-radar.js';
import { createRelativitySimModule } from './physics/relativity-sim.js';
import { createExoWorldsModule } from './physics/exo-worlds.js';
import { createChallengesModule } from './physics/challenges.js';
import { createFormulasModule } from './physics/formulas.js';
import { createGeodesicsModule } from './geo/geodesics.js';
import { createGazetteerStore } from './gazetteer.js';
import { createExperimentBus } from './bus.js';
import { runAllBenchmarks } from './benchmarks.js';

export function createRelativEngine(dataBundle, options = {}) {
  if (!dataBundle || !dataBundle.constantsData || !dataBundle.constantsData.constants) {
    throw new PhysicsValidationError('MISSING_CONSTANTS', 'createRelativEngine requires dataBundle.constantsData.constants');
  }

  const constants = deepFreeze(structuredClone(dataBundle.constantsData.constants));
  const cosmicBodies = deepFreeze(structuredClone(dataBundle.cosmicBodiesData ?? { bodies: [], destinations: [] }));
  const cosmologyPresets = deepFreeze(
    structuredClone(dataBundle.cosmologyPresetsData ?? { presets: [], milestones: [], referenceObjects: [] }),
  );
  const observatoryCatalog = deepFreeze(
    structuredClone(
      dataBundle.observatoryCatalogData ?? {
        datasets: [],
        stars: [],
        exoplanets: [],
        galaxies: [],
        extremes: [],
        events: [],
      },
    ),
  );
  const baseCatalog = dataBundle.timeflowCatalogData ?? { schemaVersion: '1.0.0', bodies: [] };
  const missionsBundle = dataBundle.timeflowMissionsData ?? null;
  const mergedBodies = Array.isArray(missionsBundle?.bodies) && !dataBundle.excludeMissions
    ? [...(baseCatalog.bodies ?? []), ...missionsBundle.bodies]
    : [...(baseCatalog.bodies ?? [])];
  const timeflowCatalog = deepFreeze(
    structuredClone({
      ...baseCatalog,
      bodies: mergedBodies,
    }),
  );

  const baseProfiles = dataBundle.timeflowProfilesData ?? { schemaVersion: '1.0.0', profiles: {} };
  const mergedProfileMap = Array.isArray(missionsBundle?.bodies) && missionsBundle?.profiles && !dataBundle.excludeMissions
    ? { ...(baseProfiles.profiles ?? {}), ...missionsBundle.profiles }
    : { ...(baseProfiles.profiles ?? {}) };
  const timeflowProfilesData = deepFreeze(
    structuredClone({
      ...baseProfiles,
      profiles: mergedProfileMap,
    }),
  );
  const benchmarksData = deepFreeze(structuredClone(dataBundle.benchmarksData ?? { benchmarks: [] }));
  const rawGazetteer = dataBundle.gazetteerData ?? { schemaVersion: '1.0.0', defaultHomeCityId: null, entries: [] };

  const sr = createSrModule(constants);
  const gr = createGrModule(constants);
  const journeys = createJourneysModule(constants, sr);
  const terrell = createTerrellModule();
  const lensing = createLensingModule(constants);
  const orbits = createOrbitsModule();
  const cosmology = createCosmologyModule(constants, cosmologyPresets);
  const astrophysics = createAstrophysicsModule(constants, observatoryCatalog, { gr, cosmology });
  const time = createTimeModule(constants);
  const frames = createFramesModule(constants);
  const kepler = createKeplerModule(constants);
  const sgp4 = createSgp4Module(constants, frames);
  const ephemeris = createEphemerisModule(constants, timeflowCatalog, { time, kepler, sgp4, frames });
  const nbody = createNBodyModule(constants, ephemeris);
  const timeflowAnalysis = createTimeflowAnalysisModule(constants, timeflowCatalog, { time, ephemeris, astrophysics, gr });
  const timeflowProfiles = createTimeflowProfilesModule(constants, timeflowCatalog, timeflowProfilesData, { time, ephemeris, gr });
  const timeflowDiscovery = createTimeflowDiscoveryModule(constants, { ephemeris, units });
  const transfer = createTransferModule(constants, kepler, journeys);
  const eventRadar = createEventRadarModule(constants, ephemeris, timeflowAnalysis);
  const relativitySim = createRelativitySimModule(constants, { sr, gr, lensing, astrophysics });
  const exoWorlds = createExoWorldsModule(constants, { astrophysics, nbody });
  const geo = createGeodesicsModule(constants);
  const gazetteer = createGazetteerStore(rawGazetteer, options.storageAdapter ?? null);

  const home = gazetteer.getHomeCity();
  const initialWallMs = Number.isFinite(options.initialWallMs) ? options.initialWallMs : Date.now();
  const initialTdbConv = time.convertFromUnixMs(initialWallMs).value.tdb;
  const bus = createExperimentBus({
    originId: home?.id ?? null,
    altA_m: home?.elevation_m ?? 0,
    tfEpochJD: initialTdbConv.jd,
    tfSplitEpoch: { jdInt: initialTdbConv.jdInt, dayFrac: initialTdbConv.dayFrac },
    tfSpeed: 1,
    tfClockMode: CLOCK_MODES.LIVE,
    tfSyncStatus: CLOCK_SYNC_STATUS.LIVE,
    ...(options.initialContext ?? {}),
  });

  const challenges = createChallengesModule(() => engine);
  const formulas = createFormulasModule();

  const engine = {
    constants,
    cosmicBodies,
    cosmologyPresets,
    observatoryCatalog,
    timeflowCatalog,
    sr,
    gr,
    journeys,
    terrell,
    lensing,
    orbits,
    cosmology,
    astrophysics,
    time,
    CLOCK_MODES,
    CLOCK_SYNC_STATUS,
    createLiveClock: (clockOpts = {}) => createLiveClockController({ time, ...clockOpts }),
    frames,
    kepler,
    sgp4,
    ephemeris,
    nbody,
    timeflowAnalysis,
    timeflowProfiles,
    timeflowDiscovery,
    transfer,
    eventRadar,
    relativitySim,
    exoWorlds,
    trails: Object.freeze({ ...trails }),
    challenges,
    formulas,
    geo,
    gazetteer,
    bus,
    units: Object.freeze({ ...units }),
    accuracy: Object.freeze({
      ACCURACY_TIERS,
      ACCURACY_TIER_META,
      SCIENTIFIC_LEVELS,
      REPRESENTATIONS,
      DATA_QUALITY_TIERS,
      DATA_QUALITY_META,
      createScienceResult,
      isValidScienceResult,
      isValidDataQualityTag,
    }),
    runBenchmarks: () => runAllBenchmarks(engine, benchmarksData),
  };

  return Object.freeze(engine);
}
