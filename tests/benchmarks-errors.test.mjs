import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { PhysicsValidationError } from '../core/errors.js';

const engine = createRelativEngine(loadDataBundleFromDisk());

test('all 34 published and reference benchmarks pass', () => {
  const report = engine.runBenchmarks();
  assert.equal(report.total, 34);
  const failures = report.results.filter((r) => !r.passed);
  assert.equal(failures.length, 0, `Benchmark failures: ${JSON.stringify(failures, null, 2)}`);
  assert.equal(report.allPassed, true);
});

test('typed PhysicsValidationError guards reject illegal/non-finite physical inputs', () => {
  const cases = [
    [() => engine.sr.lorentzFactor(1.0), 'SUPERLUMINAL_BETA'],
    [() => engine.sr.lorentzFactor(1.2), 'SUPERLUMINAL_BETA'],
    [() => engine.sr.lorentzFactor(-0.1), 'NEGATIVE_BETA'],
    [() => engine.sr.lorentzFactor(NaN), 'NON_FINITE_NUMBER'],
    [() => engine.sr.lorentzFactor(Infinity), 'NON_FINITE_NUMBER'],
    [() => engine.sr.muonSurvival(1000, 0), 'NON_POSITIVE_BETA'],
    [() => engine.gr.schwarzschildRadius(0), 'NON_POSITIVE_VALUE'],
    [() => engine.gr.schwarzschildRadius(-5), 'NON_POSITIVE_VALUE'],
    [() => engine.gr.schwarzschildClockRate(1000, 1000), 'INSIDE_OR_AT_HORIZON'],
    [() => engine.gr.schwarzschildClockRate(500, 1000), 'INSIDE_OR_AT_HORIZON'],
    [() => engine.gr.flammEmbeddingZ(500, 1000), 'INSIDE_HORIZON'],
    [() => engine.gr.weakFieldHeightClockShift(1e6), 'OUT_OF_RANGE'],
    [() => engine.journeys.brachistochroneJourney(-10), 'NON_POSITIVE_VALUE'],
  ];

  for (const [fn, expectedCode] of cases) {
    assert.throws(
      fn,
      (err) => err instanceof PhysicsValidationError && err.code === expectedCode,
      `Expected PhysicsValidationError(${expectedCode})`,
    );
  }
});
