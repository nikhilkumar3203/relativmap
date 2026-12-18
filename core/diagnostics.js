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
      passed: Number.isFinite(rationalized) && rationalized > 0 && jilaShift > 0,
    }),
    catalog: Object.freeze({
      gazetteerCount: engine.gazetteer.list().length,
      destinationsCount: engine.cosmicBodies.destinations.length,
      formulasCount: engine.formulas.list().length,
      challengesCount: engine.challenges.list().length,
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
