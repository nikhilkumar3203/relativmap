/**
 * RelativMap Stage 0 Termux CLI verification report.
 * Run independently via: `node tools/verify-cli.mjs`
 */

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

const bundle = loadDataBundleFromDisk();
const engine = createRelativEngine(bundle);

console.log('=== RELATIVMAP VERIFICATION & DIAGNOSTIC AUDIT ===\n');

// 1. Live benchmark suite
const bench = engine.runBenchmarks();
console.log(`[1] Scientific Benchmarks: ${bench.passedCount}/${bench.total} PASSED`);
for (const r of bench.results) {
  const status = r.passed ? 'PASS' : 'FAIL';
  const compStr = Math.abs(r.computed) < 1e-4 && r.computed !== 0 ? r.computed.toExponential(4) : r.computed.toFixed(4);
  const pubStr = Math.abs(r.publishedValue) < 1e-4 && r.publishedValue !== 0 ? r.publishedValue.toExponential(4) : r.publishedValue;
  console.log(`  [${status}] ${r.id.padEnd(30)} computed=${compStr} ${r.unit}  ref=${pubStr}  (L${r.scientificLevel} ${r.tier})`);
  if (r.diagnosis) {
    console.log(`         note: ${r.diagnosis}`);
  }
}

// 2. Editable Home City baselines (default: Jamshedpur)
const home = engine.gazetteer.getHomeCity();
console.log(`\n[2] Default Home Anchor: ${home.name}, ${home.region} (${home.lat}N, ${home.lon}E, ${home.elevation_m} m)`);
console.log(`    Surface rotational speed: ${engine.geo.earthRotationSpeedAtLat(home.lat).value.toFixed(2)} m/s`);
for (const entry of engine.gazetteer.list()) {
  if (entry.id === home.id || entry.kind === 'orbit') continue;
  const paths = engine.geo.lightPathComparison(home, entry).value;
  const dh = entry.elevation_m - home.elevation_m;
  const grav = engine.gr.weakFieldHeightClockShift(dh).value;
  console.log(
    `  -> ${entry.name.padEnd(18)} arc=${(paths.arcDistance_m / 1000).toFixed(2).padStart(8)} km` +
    ` | chord=${(paths.chordDistance_m / 1000).toFixed(2).padStart(8)} km` +
    ` | light=${(paths.arcLight_s * 1000).toFixed(3).padStart(6)} ms` +
    ` | dH=${dh >= 0 ? '+' : ''}${dh.toFixed(2).padStart(7)} m` +
    ` | dT=${grav.nsPerDay >= 0 ? '+' : ''}${grav.nsPerDay.toFixed(3)} ns/d`,
  );
}

// 3. Float64 cancellation audit
const rsEarth = engine.gr.schwarzschildRadiusFromGM(engine.constants.GM_earth.value).value;
const xEarth = rsEarth / engine.constants.R_earth_mean.value;
const naive = 1 - Math.sqrt(1 - xEarth);
const rationalized = engine.gr._math.rationalizedOneMinusSqrtOneMinusX(xEarth);
const relErr = Math.abs(naive - rationalized) / rationalized;
const andromeda = engine.journeys.brachistochroneJourney(2.537e6 * engine.constants.ly.value).value;
console.log('\n[3] Float64 Numerical Safety Audit:');
console.log(`  Earth r_s: ${(rsEarth * 1000).toFixed(4)} mm`);
console.log(`  1 - sqrt(1 - x) naive error at Earth surface: ${relErr.toExponential(3)} (eliminated by rationalized form)`);
console.log(`  JILA 1 mm shift: ${engine.gr.weakFieldHeightClockShift(0.001).value.fractionalShift.toExponential(4)} (nonzero, exact weak-field)`);
console.log(`  Andromeda 1g peak: tau=${engine.units.sToYears(andromeda.properTime_s).toFixed(3)} yr, speed=${engine.units.formatBetaFromRapidity(andromeda.peakRapidity)}`);

if (!bench.allPassed) {
  process.exitCode = 1;
}
