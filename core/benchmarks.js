/**
 * Live experimental benchmark runner powering Stage 0 CLI verification
 * and Stage 1+ Verify workspace. Zero DOM or Node deps.
 */

import { deepFreeze } from './accuracy.js';

export function runAllBenchmarks(engine, benchmarksData) {
  const { constants, sr, gr } = engine;
  const rEq = constants.R_earth_eq.value;
  const rMean = constants.R_earth_mean.value;
  const muEarth = constants.GM_earth.value;
  const rIss = rMean + 408000;
  const vIss = Math.sqrt(muEarth / rIss);

  const evaluators = {
    'gps-factory-offset': () => {
      const res = gr.gpsClockComparison();
      return { computed: res.value.netUsPerDay, tier: res.tier, model: res.model };
    },
    'iss-leo-clock': () => {
      const res = gr.orbitalClockBreakdown({
        orbitalRadius_m: rIss,
        orbitalSpeed_ms: vIss,
        referencePotential_m2s2: muEarth / rMean,
        mu_m3s2: muEarth,
        referenceLabel: 'static mean-radius Earth surface',
      });
      return { computed: res.value.netUsPerDay, tier: res.tier, model: res.model };
    },
    'jila-2022-1mm': () => {
      const res = gr.weakFieldHeightClockShift(0.001);
      return { computed: res.value.fractionalShift, tier: res.tier, model: res.model };
    },
    'nist-2010-33cm': () => {
      const res = gr.weakFieldHeightClockShift(0.33);
      return { computed: res.value.fractionalShift, tier: res.tier, model: res.model };
    },
    'everest-clock': () => {
      const res = gr.weakFieldHeightClockShift(8848.86);
      return { computed: res.value.nsPerDay, tier: res.tier, model: res.model };
    },
    'gravity-probe-a': () => {
      const res = gr.gravitationalPotentialDiff(rEq, rEq + 10224000, muEarth);
      return { computed: res.value.fractionalShift, tier: res.tier, model: res.model };
    },
    'eddington-1919': () => {
      const res = gr.solarLightDeflection();
      return { computed: res.value.deflection_arcsec, tier: res.tier, model: res.model };
    },
    'mercury-precession': () => {
      const res = gr.mercuryPrecessionRate();
      return { computed: res.value.arcsecPerCentury, tier: res.tier, model: res.model };
    },
    'frisch-smith-muon': () => {
      const res = sr.muonSurvival(1907, 0.994);
      return { computed: res.value.relativisticMeanRange_m, tier: res.tier, model: res.model };
    },
    'hafele-keating-east-idealized': () => {
      const res = gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'east' });
      return { computed: res.value.netNs, tier: res.tier, model: res.model };
    },
    'hafele-keating-west-idealized': () => {
      const res = gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'west' });
      return { computed: res.value.netNs, tier: res.tier, model: res.model };
    },
  };

  const results = (benchmarksData.benchmarks ?? []).map((spec) => {
    const fn = evaluators[spec.id];
    if (!fn) {
      return {
        id: spec.id,
        title: spec.title,
        passed: false,
        error: `No evaluator registered for benchmark "${spec.id}"`,
      };
    }

    const { computed, tier, model } = fn();
    const absError = Math.abs(computed - spec.publishedValue);
    const relError = spec.publishedValue !== 0 ? absError / Math.abs(spec.publishedValue) : absError;
    const sameSign = Math.sign(computed) === Math.sign(spec.publishedValue);

    let passed = false;
    if (spec.comparisonMode === 'sign-and-order') {
      passed = sameSign && absError <= spec.toleranceAbs;
    } else if (typeof spec.toleranceAbs === 'number') {
      passed = absError <= spec.toleranceAbs;
    } else if (typeof spec.toleranceRel === 'number') {
      passed = relError <= spec.toleranceRel;
    }

    const zScore =
      typeof spec.uncertainty === 'number' && spec.uncertainty > 0 ? absError / spec.uncertainty : null;

    return {
      id: spec.id,
      title: spec.title,
      category: spec.category,
      tier,
      model,
      computed,
      publishedValue: spec.publishedValue,
      unit: spec.unit,
      absError,
      relError,
      zScore,
      comparisonMode: spec.comparisonMode,
      passed,
      note: spec.note,
      sourceRef: spec.sourceRef,
    };
  });

  return deepFreeze({
    total: results.length,
    passedCount: results.filter((r) => r.passed).length,
    allPassed: results.every((r) => r.passed),
    results,
  });
}
