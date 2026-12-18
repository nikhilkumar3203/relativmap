/**
 * RelativMap Self-Diagnostics & Readiness Audit (pure, DOM-free).
 * Reports engine immutability, benchmark status, Float64 safety, catalog counts,
 * and optional runtime environment capabilities.
 */

export function buildDiagnosticsReport(engine, runtimeEnv = {}) {
  const bench = engine.runBenchmarks();
  const rsEarth = engine.gr.schwarzschildRadiusFromGM(engine.constants.GM_earth.value).value;
  const xEarth = rsEarth / engine.constants.R_earth_mean.value;
  const naive = 1 - Math.sqrt(1 - xEarth);
  const rationalized = engine.gr._math.rationalizedOneMinusSqrtOneMinusX(xEarth);
  const naiveRelativeError = Math.abs(naive - rationalized) / rationalized;
  const jilaShift = engine.gr.weakFieldHeightClockShift(0.001).value.fractionalShift;
  let cosmologyQuadOk = false;
  if (engine.cosmology) {
    try {
      const cosDist = engine.cosmology.cosmologicalDistances(1.0, 'planck-2018').value;
      cosmologyQuadOk = Number.isFinite(cosDist.comovingDistance_Mpc) && cosDist.maxEstimatedError < 1e-10;
    } catch {
      cosmologyQuadOk = false;
    }
  }

  return Object.freeze({
    constantsFrozen: Object.isFrozen(engine.constants) && Object.isFrozen(engine.constants.c),
    benchmarks: Object.freeze({
      passed: bench.passedCount,
      total: bench.total,
      allPassed: bench.allPassed,
    }),
    float64Safety: Object.freeze({
      naiveEarthRelativeError: naiveRelativeError,
      jila1mmNonZero: Number.isFinite(jilaShift) && jilaShift > 0,
      cosmologyQuadOk,
      passed: Number.isFinite(rationalized) && rationalized > 0 && jilaShift > 0 && cosmologyQuadOk,
    }),
    catalog: Object.freeze({
      gazetteerCount: engine.gazetteer.list().length,
      destinationsCount: engine.cosmicBodies.destinations.length,
      formulasCount: engine.formulas.list().length,
      challengesCount: engine.challenges.list().length,
      cosmoPresetsCount: engine.cosmology?.presets?.length ?? 0,
      cosmoMilestonesCount: engine.cosmology?.milestones?.length ?? 0,
      cosmoTargetsCount: engine.cosmology?.referenceObjects?.length ?? 0,
      obsStarsCount: engine.astrophysics?.stars?.length ?? 0,
      obsExoplanetsCount: engine.astrophysics?.exoplanets?.length ?? 0,
      obsGalaxiesCount: engine.astrophysics?.galaxies?.length ?? 0,
      obsExtremesCount: engine.astrophysics?.extremes?.length ?? 0,
      obsEventsCount: engine.astrophysics?.events?.length ?? 0,
      obsDatasetsCount: engine.astrophysics?.datasets?.length ?? 0,
      timeflowBodiesCount: engine.ephemeris?.listBodies().length ?? 0,
      timeflowEventsCount: engine.timeflowAnalysis?.listEvents().length ?? 0,
    }),
    runtime: Object.freeze({
      storageBackend: runtimeEnv.storageBackend ?? 'memory',
      hasLocalStorage: Boolean(runtimeEnv.hasLocalStorage),
      hasServiceWorker: Boolean(runtimeEnv.hasServiceWorker),
      has50mCached: Boolean(runtimeEnv.has50mCached),
      exportCapabilityLabel: runtimeEnv.exportCapabilityLabel ?? 'Pure CLI / Node',
    }),
  });
}
