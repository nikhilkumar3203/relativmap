import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { withMockDom, loadOfflineGeoGlobals } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 4 Data: CODATA 2022 constants (m_e, m_p, alpha, N_A) & Verify Compton benchmark pass', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(Object.keys(engine.constants).length, 51);
  assert.ok(engine.constants.electron_mass_kg.uncertainty > 0);
  assert.ok(engine.constants.proton_mass_kg.uncertainty > 0);
  assert.ok(engine.constants.fine_structure_alpha.uncertainty > 0);
  assert.equal(engine.constants.avogadro_NA.uncertainty, 0);

  const astRatio = engine.verify.verifyEquationExpression({
    title: 'Proton-Electron Mass Ratio',
    lhsExpr: 'm_p / m_e',
    rhsExpr: '1836.15267343',
    relTol: 1e-8,
  });
  assert.equal(astRatio.value.status, 'VERIFIED');

  const compton = engine.verify.verifyEquationExpression({
    title: 'Electron Compton Wavelength',
    lhsExpr: 'h_planck / (m_e * c)',
    rhsExpr: 'lam_c',
    variables: { lam_c: { value: 2.42631023538e-12, unit: 'm' } },
    relTol: 1e-9,
  });
  assert.equal(compton.value.status, 'VERIFIED');

  const report = engine.runBenchmarks();
  assert.equal(report.total, 85);
  assert.equal(report.passedCount, 85);

  const ma = engine.verify.auditModelClassification().value;
  assert.equal(ma.status, 'VERIFIED');
  assert.ok(ma.totalProvenanceModels >= 135);
  assert.equal(ma.anomalies.length, 0);
});

test('Stage 4 Data: NASA/NIMA EGM96 deg<=4 geoid undulation model & Atlas Geodesy UI integration', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const southIndia = engine.geo.estimateGeoidUndulation({ lat: 4.5, lon: 78.5 });
  const newGuinea = engine.geo.estimateGeoidUndulation({ lat: -2.0, lon: 140.0 });
  const iceland = engine.geo.estimateGeoidUndulation({ lat: 65.0, lon: -18.0 });

  assert.equal(engine.accuracy.isValidScienceResult(southIndia), true);
  assert.equal(southIndia.tier, 'WEAK_FIELD_APPROX');
  assert.ok(southIndia.value.undulation_m < -55 && southIndia.value.undulation_m > -75);
  assert.ok(newGuinea.value.undulation_m > 55 && newGuinea.value.undulation_m < 80);
  assert.ok(iceland.value.undulation_m > 30 && iceland.value.undulation_m < 50);

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const fs = await import('node:fs');
    const topo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const { d3, topojson } = loadOfflineGeoGlobals(ROOT);
    globalThis.d3 = d3;
    globalThis.topojson = topojson;
    const dlg = document.createElement('dialog');
    dlg.append(document.createElement('h2'), document.createElement('div'), document.createElement('button'));
    const inspector = createInspectorController(dlg, dlg.children[0], dlg.children[1], dlg.children[2], engine.accuracy);
    const toast = createToastController(document.createElement('div'));
    const atlasEl = document.createElement('section');
    document.body.appendChild(atlasEl);
    const view = mountAtlasView(atlasEl, {
      engine,
      countriesTopo: topo,
      inspector,
      toast,
      exportDialog: null,
      runsStore: await createRunsStore(),
      onGazetteerChange() {},
    });
    atlasEl.querySelector('[data-asub="geodesy"]').click();
    assert.ok(atlasEl.textContent.includes('EGM96 Geoid N (deg≤4)'));
    await new Promise((r) => setTimeout(r, 20));
    view.destroy();
  });
});
