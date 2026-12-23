import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createVerifyRenderer } from '../render/verify-canvas.js';
import { buildVerifyCardSpec } from '../ui/verify-export.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Verify Core: SI dimensional unit converter, safe AST (zero eval), 7 laws, Float64 lab & 6-menu audit', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // 1. Zero eval / Function anywhere in core/verify/
  for (const rel of ['core/verify/units.js', 'core/verify/validator.js', 'core/verify-handoff.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/\beval\s*\(|new\s+Function\b/.test(src), false, `${rel} must never use eval or new Function`);
  }

  // 2. Unit converter & incompatible dimension trap
  const au2km = engine.verifyUnits.convertUnit({ value: 1, fromUnit: 'AU', toUnit: 'km' });
  assert.ok(Math.abs(au2km.value.converted - 149597870.7) < 1e-3);
  assert.equal(au2km.value.dimensions, '[L]');
  assert.throws(
    () => engine.verifyUnits.convertUnit({ value: 10, fromUnit: 'm', toUnit: 's' }),
    (err) => err.code === 'INCOMPATIBLE_DIMENSIONS' && /Cannot convert m \[L\] to s \[T\]/.test(err.message),
  );

  // 3. Safe AST Equation Verifier
  const kin = engine.verify.verifyEquationExpression({
    title: 'Kinetic Check',
    lhsExpr: '0.5 * m * v^2',
    rhsExpr: 'E',
    variables: { m: { value: 2, unit: 'kg' }, v: { value: 3, unit: 'm/s' }, E: { value: 9, unit: 'J' } },
  });
  assert.equal(kin.value.status, 'VERIFIED');
  assert.equal(kin.value.dimsMatch, true);
  assert.equal(kin.value.lhsDimensions, '[L^2 M T^-2]');

  const mis = engine.verify.verifyEquationExpression({
    title: 'Mismatch Catch',
    lhsExpr: '10 m + 5 s',
    rhsExpr: '15 m',
    variables: {},
  });
  assert.equal(mis.value.status, 'FAILED');
  assert.match(mis.value.errorMsg, /mismatch/i);

  const div0 = engine.verify.verifyEquationExpression({
    title: 'Div Zero',
    lhsExpr: '10 m / 0 s',
    rhsExpr: '',
    variables: {},
  });
  assert.equal(div0.value.status, 'FAILED');

  // 4. All 7 Physical Laws pass and expose structured WHY explanations
  assert.equal(engine.verify.PHYSICAL_LAWS.length, 7);
  for (const law of engine.verify.PHYSICAL_LAWS) {
    const res = engine.verify.runPhysicalLawCheck(law.id, { eta: 4.0, beta: 0.75 });
    assert.equal(res.value.passed, true, `Physical law failed: ${law.id}`);
    assert.ok(res.value.why.tested && res.value.why.equation && res.value.why.assumptions && res.value.why.limitations);
  }

  // 5. Numerical Cancellation Lab
  const num = engine.verify.analyzeNumericalAccuracy({ fnId: 'acosh-one-plus', testX: 1e-12 });
  assert.ok(num.value.sweep.length >= 8);
  assert.ok(num.value.point.naiveLostDigits > 10);
  assert.ok(num.value.point.safeDigitsRetained > 15);

  // 6. Model Classification Audit
  const ma = engine.verify.auditModelClassification();
  assert.equal(ma.value.status, 'VERIFIED');
  assert.equal(ma.value.tierCount, 5);
  assert.ok(ma.value.totalProvenanceModels >= 134);
  assert.equal(ma.value.anomalies.length, 0);

  // 7. Cross-Menu Audit detects Sirius B, >=1 Mly Andromeda limit, & TIMEFLOW SGP4 currency dynamically
  engine.bus.publish({ obsStarId: 'sirius-b', distance_m: 2.4e22, tfBodyId: 'iss', tfEpochJD: 2461000.5 });
  const audit = engine.verify.auditAllWorkspaces(engine);
  assert.equal(audit.value.audits.length, 7);
  const obsAudit = audit.value.audits.find((a) => a.workspace === 'observatory');
  const trAudit = audit.value.audits.find((a) => a.workspace === 'transit');
  const tfAudit = audit.value.audits.find((a) => a.workspace === 'timeflow');
  assert.equal(obsAudit.status, 'WARNING');
  assert.equal(trAudit.status, 'WARNING');
  assert.ok(tfAudit && tfAudit.status === 'WARNING', 'Far-epoch bundled ISS TLE triggers TIMEFLOW WARNING');
});

test('Verify Render & Export: Canvas 2D precision/status chart + 4-mode PNG specs without idle rAF', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const num = engine.verify.analyzeNumericalAccuracy({ fnId: 'rationalized-sqrt', testX: 1e-12 }).value;
  const audit = engine.verify.auditAllWorkspaces(engine).value;
  const ma = engine.verify.auditModelClassification().value;

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const canvas = document.createElement('canvas');
    let pickedExp = null;
    const renderer = createVerifyRenderer(canvas, { onSelectExp: (x) => { pickedExp = x; } });
    renderer.resize();
    renderer.setState({ mode: 'precision', sweep: num.sweep, point: num.point, testX: num.testX, formula: num.point.formula });
    renderer.setState({ mode: 'status', summaryCounts: audit.summaryCounts, benchmarkStats: { passed: 81, total: 81 }, audits: audit.audits });
    renderer.destroy();
    assert.equal(pickedExp, null);

    const specCm = buildVerifyCardSpec({ activeSub: 'crossmenu', auditResult: audit });
    const specEq = buildVerifyCardSpec({ activeSub: 'eq', lastEqResult: engine.verify.verifyEquationExpression({ lhsExpr: 'c * 1 s', rhsExpr: '299792458 m' }).value });
    const specNum = buildVerifyCardSpec({ activeSub: 'numerical', numericalResult: num, modelAuditResult: ma });
    const specBm = buildVerifyCardSpec({ activeSub: 'benchmarks', benchmarkResults: [{ passed: true }], modelAuditResult: ma, historyCount: 2 });
    assert.equal(specCm.filename, 'relativmap-verify-audit.png');
    assert.equal(specEq.tierLabel, 'VERIFIED');
    assert.equal(specNum.filename, 'relativmap-verify-numerical.png');
    assert.equal(specBm.filename, 'relativmap-verify-benchmarks.png');
  });
});
