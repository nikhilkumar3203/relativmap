import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 2 Integrity: Verify AST supports h, hbar, k_B, sigma_sb, L_sun & warns on unparenthesized A/B*C', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // Stefan-Boltzmann Solar Luminosity dimensional & numerical match
  const sbEq = engine.verify.verifyEquationExpression({
    title: 'Solar Luminosity',
    lhsExpr: '4 * pi * R_sun^2 * sigma_sb * T_eff_sun^4',
    rhsExpr: 'L_sun',
    relTol: 1e-2,
  });
  assert.equal(sbEq.value.status, 'VERIFIED');
  assert.equal(sbEq.value.dimsMatch, true);
  assert.equal(sbEq.value.syntaxWarnings.length, 0);

  // Planck quantum h*nu = k_B*T
  const planckEq = engine.verify.verifyEquationExpression({
    title: 'Planck Thermal Relation',
    lhsExpr: 'h * nu',
    rhsExpr: 'k_B * T',
    variables: { nu: { value: 1.20268965579e14, unit: 'Hz' }, T: { value: 5772, unit: 'K' } },
    relTol: 1e-9,
  });
  assert.equal(planckEq.value.status, 'VERIFIED');
  assert.equal(planckEq.value.dimsMatch, true);

  const photonEq = engine.verify.verifyEquationExpression({
    title: 'Photon Energy Check',
    lhsExpr: 'h * c / lambda',
    rhsExpr: 'E',
    variables: { lambda: { value: 5e-7, unit: 'm' }, E: { value: 3.9728917143e-19, unit: 'J' } },
    relTol: 1e-9,
  });
  assert.equal(photonEq.value.status, 'VERIFIED');

  // Reduced Planck hbar dimension check [L^2*M*T^-1]
  const hbarEq = engine.verify.verifyEquationExpression({
    title: 'Reduced Planck Check',
    lhsExpr: 'hbar * 2 * pi',
    rhsExpr: 'h_planck',
    relTol: 1e-12,
  });
  assert.equal(hbarEq.value.status, 'VERIFIED');

  // Unparenthesized compound denominator hazard emits informational warning without breaking precedence
  const denomWarn = engine.verify.verifyEquationExpression({
    title: 'Left-associative parse check',
    lhsExpr: 'G * M_sun / 2 * R_sun',
    rhsExpr: '(G * M_sun / 2) * R_sun',
  });
  assert.equal(denomWarn.value.status, 'VERIFIED');
  assert.ok(denomWarn.value.syntaxWarnings.length >= 1, 'Expected precedence reminder warning');
});

test('Stage 2 Integrity: Distance modulus propagates Gaia distance_err_pc 1-sigma uncertainty safely', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const noErr = engine.astrophysics.magnitudeDistanceModulus({ distance_pc: 100, absMag: 5.0 });
  assert.equal(noErr.value.distanceModulusErr, null);
  assert.equal(noErr.value.distanceModulusBounds, null);

  const betel = engine.astrophysics.magnitudeDistanceModulus({
    distance_pc: 168,
    distance_err_pc: 30,
    absMag: -5.85,
  });
  const expectedErr = (5 / Math.LN10) * (30 / 168);
  assert.ok(Math.abs(betel.value.distanceModulusErr - expectedErr) < 1e-12);
  assert.ok(betel.value.distanceModulusBounds.lower < betel.value.distanceModulus);
  assert.ok(betel.value.distanceModulusBounds.upper > betel.value.distanceModulus);

  assert.throws(() => engine.astrophysics.magnitudeDistanceModulus({ distance_pc: 100, distance_err_pc: -1, absMag: 0 }));
});

test('Stage 2 Integrity: 7-Workspace audit includes TIMEFLOW & Ephemeris supports offline CCSDS OMM JSON', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  // 7th audit covers TIMEFLOW dynamically (fresh vs stale TLE)
  engine.bus.publish({ tfBodyId: 'iss', tfEpochJD: 2460400.5 });
  const freshAudit = engine.verify.auditAllWorkspaces(engine).value;
  assert.equal(freshAudit.audits.length, 7);
  const tfFresh = freshAudit.audits.find((a) => a.workspace === 'timeflow');
  assert.equal(tfFresh.status, 'VERIFIED', 'ISS at its 2460400.5 TLE epoch should audit VERIFIED');

  // Direct CCSDS OMM registration & propagation in ephemeris core
  assert.throws(() => engine.ephemeris.registerCustomBody({ id: 'bad-leo', name: 'Bad', propagator: 'sgp4-leo' }));
  engine.ephemeris.registerCustomBody({
    id: 'omm-test-sat',
    name: 'OMM Test Sat',
    kind: 'spacecraft',
    parentId: 'earth',
    gm_m3s2: 0,
    mass_kg: 500,
    radius_m: 5,
    colorHex: '#38BDF8',
    propagator: 'sgp4-leo',
    maxValidDays: 14,
    omm: {
      OBJECT_NAME: 'OMM TEST SAT',
      NORAD_CAT_ID: 99001,
      EPOCH: '2026-12-23T00:00:00.000Z',
      MEAN_MOTION: 15.5,
      ECCENTRICITY: 0.0005,
      INCLINATION: 51.64,
      RA_OF_ASC_NODE: 120.0,
      ARG_OF_PERICENTER: 45.0,
      MEAN_ANOMALY: 10.0,
      BSTAR: 0.0001,
    },
  });
  const dec2026JD = 2440587.5 + Date.parse('2026-12-23T06:00:00Z') / 86400000;
  const ommEphem = engine.ephemeris.getAllStatesAtEpoch(dec2026JD).value.bodies['omm-test-sat'];
  assert.equal(ommEphem.staleness, 'FRESH');
  assert.ok(ommEphem.altitude_km > 350 && ommEphem.altitude_km < 550);

  engine.bus.publish({ tfBodyId: 'omm-test-sat', tfEpochJD: dec2026JD });
  const ommAudit = engine.verify.auditAllWorkspaces(engine).value.audits.find((a) => a.workspace === 'timeflow');
  assert.equal(ommAudit.status, 'VERIFIED');
  engine.ephemeris.unregisterCustomBody('omm-test-sat');

  // Mounted TIMEFLOW UI offline TLE paste test (zero network fetch)
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const tfEngine = createRelativEngine(loadDataBundleFromDisk());
    const runsStore = await createRunsStore();
    const dlg = document.createElement('dialog');
    const dlgTitle = document.createElement('h2');
    const dlgBody = document.createElement('div');
    const dlgClose = document.createElement('button');
    dlg.append(dlgTitle, dlgBody, dlgClose);
    const inspector = createInspectorController(dlg, dlgTitle, dlgBody, dlgClose, tfEngine.accuracy);
    const toast = createToastController(document.createElement('div'));
    const container = document.createElement('section');
    document.body.appendChild(container);

    const view = mountTimeflowView(container, {
      engine: tfEngine,
      inspector,
      toast,
      runsStore,
      exportDialog: null,
      glCanvasFactory: () => null,
    });

    await new Promise((r) => setTimeout(r, 25));
    container.querySelector('[data-tfanalysistab="relativity"]').click();
    const pasteBox = container.querySelector('#tf-tle-paste');
    const pasteBtn = container.querySelector('#tf-tle-paste-btn');
    assert.ok(pasteBox && pasteBtn, 'Offline TLE/OMM paste controls must render inside TIMEFLOW Analysis drawer');

    pasteBox.value = JSON.stringify({
      OBJECT_NAME: 'DEMO LEO CUBESAT',
      NORAD_CAT_ID: 99555,
      EPOCH: new Date().toISOString(),
      MEAN_MOTION: 15.2,
      ECCENTRICITY: 0.0004,
      INCLINATION: 53.0,
      RA_OF_ASC_NODE: 90.0,
      ARG_OF_PERICENTER: 10.0,
      MEAN_ANOMALY: 20.0,
      BSTAR: 0.0001,
    });
    await pasteBtn.click();
    await new Promise((r) => setTimeout(r, 25));

    assert.equal(container.querySelector('#tf-body-select').value, 'tle-99555');
    assert.ok(container.querySelector('#tf-pack-list').textContent.includes('DEMO LEO CUBESAT'));
    view.destroy();
  });
});
