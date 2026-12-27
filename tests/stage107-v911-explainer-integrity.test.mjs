import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { EXPLAIN_PROVENANCE, createExplainContext } from '../core/learning/discovery-catalog.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createLearningPreferencesManager } from '../core/learning/learning-preferences.js';
import { buildWorkspaceExplanation } from '../ui/workspace-learning-wiring.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 3 Source Purity: zero hardcoded Gravity 2.5, Transit Proxima, TIMEFLOW Date.now(), Verify -12, Atlas +38.64, or ISS -28.5 in wiring/views', () => {
  const wiringSrc = fs.readFileSync(path.join(ROOT, 'ui/workspace-learning-wiring.js'), 'utf8');
  assert.ok(!wiringSrc.includes('schwarzschildClockRate(Math.max(1.05, 2.5)'), 'Hardcoded Gravity r/r_s=2.5 must be removed');
  assert.ok(!wiringSrc.includes('4.2465 * engine.constants.ly.value'), 'Hardcoded Transit Proxima fallback must be removed');
  assert.ok(!wiringSrc.includes('convertFromUnixMs(Date.now())'), 'TIMEFLOW live Date.now() fallback must be removed');
  assert.ok(!wiringSrc.includes("analyzeNumericalAccuracy('rationalized-sqrt', -12)"), 'Hardcoded Verify (-12) fallback must be removed');
  assert.ok(!wiringSrc.includes('28.5'), 'Stale ISS -28.5 us/d prose must be removed from wiring');
  assert.ok(!wiringSrc.includes('45.79'), 'Hardcoded GPS +45.79 prose must be removed from wiring');

  const atlasSrc = fs.readFileSync(path.join(ROOT, 'ui/atlas-view.js'), 'utf8');
  assert.ok(!atlasSrc.includes('+45.85 us/d (GR) - 7.21 us/d (SR) = +38.64'), 'Hardcoded GPS split equation must be replaced by live computed values');

  const gravitySrc = fs.readFileSync(path.join(ROOT, 'ui/gravity-view.js'), 'utf8');
  assert.ok(!gravitySrc.includes("const lad = lastLadderSnap || { heightLabel: 'GPS'"), 'Hardcoded Gravity fake zero GPS fallback must be removed');

  const transitSrc = fs.readFileSync(path.join(ROOT, 'ui/transit-view.js'), 'utf8');
  assert.ok(!transitSrc.includes("const v = lastVoyageSnap || { destName: 'Proxima'"), 'Hardcoded Transit fake Proxima fallback must be removed');
});

test('Stage 3 Contract Guards: missing result, cross-workspace rejection, stale revision rejection, and immutability', () => {
  const ctx = createExplainContext({
    workspaceId: 'gravity',
    mode: 'ladder',
    provenance: EXPLAIN_PROVENANCE.GENERAL_CONCEPT,
    formattedValue: '999 fake',
    unit: 'FAKE',
    metrics: [{ label: 'Fake', value: 999 }],
  });
  assert.equal(ctx.formattedValue, 'No active calculation result', 'General concept must never expose invented values');
  assert.equal(ctx.unit, 'N/A');
  assert.equal(ctx.metrics.length, 0);
  assert.equal(Object.isFrozen(ctx), true);

  // Missing result -> General Concept Explanation
  const missingExp = buildWorkspaceExplanation({
    workspaceId: 'gravity',
    views: { gravity: { getExplainContext: () => null, getLearningState: () => ({ subtab: 'ladder' }) } },
    engine: {},
  });
  assert.equal(missingExp.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT);
  assert.equal(missingExp.provenanceLabel, 'General Concept Explanation');
  assert.equal(missingExp.formattedValue, 'No active calculation result');
  assert.ok(missingExp.missingReason.length > 10);

  // Cross-workspace payload -> rejected cleanly!
  const foreignExp = buildWorkspaceExplanation({
    workspaceId: 'atlas',
    views: {
      atlas: {
        getExplainContext: () => ({
          workspaceId: 'transit',
          mode: 'voyages',
          revision: 5,
          insight: { title: 'Transit leak', summary: 'Should NOT appear in Atlas!' },
        }),
      },
    },
    engine: {},
  });
  assert.equal(foreignExp.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT);
  assert.match(foreignExp.missingReason, /transit.*atlas/i);
  assert.ok(!foreignExp.title.includes('Transit leak'));

  // Stale revision -> rejected cleanly!
  const staleExp = buildWorkspaceExplanation({
    workspaceId: 'velocity',
    expectedRevision: 10,
    views: {
      velocity: {
        getExplainContext: () => ({
          workspaceId: 'velocity',
          mode: 'motion',
          revision: 4,
          insight: { title: 'Stale Motion', summary: 'Old snapshot' },
        }),
      },
    },
    engine: {},
  });
  assert.equal(staleExp.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT);
  assert.match(staleExp.missingReason, /stale snapshot/i);
});

test('Stage 3 End-to-End Live Result Integrity across ALL 8 workspaces (Atlas, Velocity, Gravity, Transit, Cosmos, Observatory, TIMEFLOW, Verify)', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    document.body.innerHTML = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/)[1];

    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
    const learningPrefs = createLearningPreferencesManager(memStore);
    const toast = createToastController(document.getElementById('toast'));
    const inspector = createInspectorController(
      document.getElementById('inspector-dialog'),
      document.getElementById('inspector-title'),
      document.getElementById('inspector-body'),
      document.getElementById('inspector-close'),
      engine.accuracy,
    );

    const views = {
      atlas: mountAtlasView(document.getElementById('panel-atlas'), { engine, countriesTopo, inspector, toast, onGazetteerChange() {}, exportDialog: null }),
      velocity: mountVelocityView(document.getElementById('panel-velocity'), { engine, inspector, toast, exportDialog: null }),
      gravity: mountGravityView(document.getElementById('panel-gravity'), { engine, inspector, toast, exportDialog: null }),
      transit: mountTransitView(document.getElementById('panel-transit'), { engine, inspector, toast, exportDialog: null }),
      cosmos: mountCosmosView(document.getElementById('panel-cosmos'), { engine, inspector, toast, exportDialog: null }),
      observatory: mountObservatoryView(document.getElementById('panel-obs'), { engine, inspector, toast, exportDialog: null }),
      timeflow: mountTimeflowView(document.getElementById('panel-timeflow'), { engine, inspector, toast, exportDialog: null, storageAdapter: memStore }),
      verify: mountVerifyView(document.getElementById('panel-verify'), {
        engine, inspector, toast, runsStore: null, storageAdapter: memStore, learningPrefs,
        onGazetteerChange() {}, onRunsChange() {}, onOpenManual() {}, exportDialog: null, deferInitialAudit: true,
      }),
    };

    try {
      // 1. ATLAS: Light-vs-Fiber & Equal Earth MUST NOT emit GPS drift; GPS Drift uses exact live computed values!
      const atlasLight = buildWorkspaceExplanation({ workspaceId: 'atlas', explainKey: 'summary', views, engine });
      assert.equal(atlasLight.provenance, EXPLAIN_PROVENANCE.ACTIVE_CALCULATION);
      assert.ok(!/GPS Orbital Clock/i.test(atlasLight.title), 'Light mode must NOT explain GPS');
      assert.ok(!atlasLight.equation.includes('us/d'), 'Light mode equation must NOT show GPS us/d');

      document.getElementById('atlas-proj-equal').click();
      const atlasProj = buildWorkspaceExplanation({ workspaceId: 'atlas', explainKey: 'chart', views, engine });
      assert.equal(atlasProj.mode, 'projection:equalEarth');
      assert.ok(atlasProj.formattedValue.includes('equalEarth'));
      assert.ok(!/GPS Orbital Clock/i.test(atlasProj.title), 'Equal Earth projection must NOT fall back to GPS');

      document.getElementById('atlas-layer-gps').click();
      const atlasGpsOff = buildWorkspaceExplanation({ workspaceId: 'atlas', explainKey: 'summary', views, engine });
      assert.equal(atlasGpsOff.mode, 'gps');
      assert.ok(atlasGpsOff.equation.includes('38.574'), `Expected live ~38.574 us/d in equation, got: ${atlasGpsOff.equation}`);
      assert.ok(!atlasGpsOff.equation.includes('38.64'));
      assert.ok(atlasGpsOff.revision > atlasProj.revision, 'Revision must advance on mode switch');
      document.getElementById('atlas-einstein-on').click();
      const atlasGpsOn = buildWorkspaceExplanation({ workspaceId: 'atlas', explainKey: 'summary', views, engine });
      assert.ok(atlasGpsOn.formattedValue.includes('residual'), 'Calibrated GPS must report computed residual');
      assert.ok(!atlasGpsOn.formattedValue.includes('0.00 μs/day'), 'Must not hardcode 0.00 residual string');

      // 2. VELOCITY: tracks rapidity live & switches subtab explanation cleanly
      engine.bus.publish({ rapidity: 0.5 });
      const velLow = buildWorkspaceExplanation({ workspaceId: 'velocity', explainKey: 'summary', views, engine });
      engine.bus.publish({ rapidity: 2.0 });
      const velHigh = buildWorkspaceExplanation({ workspaceId: 'velocity', explainKey: 'summary', views, engine });
      assert.equal(velLow.provenance, EXPLAIN_PROVENANCE.ACTIVE_CALCULATION);
      assert.notEqual(velLow.inputsUsed, velHigh.inputsUsed);
      assert.ok(velHigh.revision > velLow.revision);
      views.velocity.setSubtab('doppler');
      const velDop = buildWorkspaceExplanation({ workspaceId: 'velocity', explainKey: 'summary', views, engine });
      assert.equal(velDop.mode, 'doppler');
      assert.match(velDop.title, /Doppler/i);

      // 3. GRAVITY: no hardcoded r/r_s = 2.5; live altitude & subtab switching verified
      views.gravity.applyLearningAction({ subtab: 'ladder', presetHeight_m: 8848.86, orbital: false });
      const gravEverest = buildWorkspaceExplanation({ workspaceId: 'gravity', explainKey: 'summary', views, engine });
      assert.equal(gravEverest.mode, 'ladder');
      assert.equal(gravEverest.accuracyTier, 'WEAK_FIELD_APPROX');
      assert.ok(gravEverest.magnitudeNote.includes('83.4') || gravEverest.formattedValue.includes('0.083'), `Expected live Everest ~0.083 us/d, got: ${gravEverest.formattedValue} | ${gravEverest.magnitudeNote}`);
      assert.ok(!gravEverest.magnitudeNote.includes('GPS satellites gain'), 'Everest explanation must NOT quote hardcoded GPS gain');

      views.gravity.setSubtab('spacetime');
      const gravSt = buildWorkspaceExplanation({ workspaceId: 'gravity', explainKey: 'summary', views, engine });
      assert.equal(gravSt.mode, 'spacetime');
      assert.ok(gravSt.revision > gravEverest.revision);
      assert.ok(!gravSt.title.includes('Clock Ladder'));

      // 4. TRANSIT: no hardcoded Proxima 4.2465 ly when another destination is selected; Saved tab -> GENERAL_CONCEPT
      const tvDest = document.getElementById('tv-dest');
      const altOpt = Array.from(tvDest.querySelectorAll('option') || []).find((o) => {
        const val = o.value || o.getAttribute?.('value') || '';
        return val && !/proxima/i.test(val) && val !== 'proxima-centauri';
      });
      assert.ok(altOpt, 'Need non-Proxima destination option');
      const altVal = altOpt.value || altOpt.getAttribute('value');
      tvDest.value = altVal;
      tvDest.dispatchEvent({ type: 'change' });
      const trAlt = buildWorkspaceExplanation({ workspaceId: 'transit', explainKey: 'summary', views, engine });
      assert.equal(trAlt.provenance, EXPLAIN_PROVENANCE.ACTIVE_CALCULATION);
      assert.equal(trAlt.accuracyTier, 'HYPOTHETICAL');
      assert.ok(!/Proxima/i.test(trAlt.title), `Expected selected mission (${altVal}), NOT Proxima! Got: ${trAlt.title}`);

      views.transit.setSubtab('saved');
      const trSaved = buildWorkspaceExplanation({ workspaceId: 'transit', explainKey: 'summary', views, engine });
      assert.equal(trSaved.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT);
      assert.equal(trSaved.formattedValue, 'No active calculation result');

      // 5. COSMOS: reflects active redshift & model live
      engine.bus.publish({ cosmoRedshift: 0.5 });
      const cosLow = buildWorkspaceExplanation({ workspaceId: 'cosmos', explainKey: 'summary', views, engine });
      engine.bus.publish({ cosmoRedshift: 3.0 });
      const cosHigh = buildWorkspaceExplanation({ workspaceId: 'cosmos', explainKey: 'summary', views, engine });
      assert.equal(cosLow.accuracyTier, 'NUMERICAL_SIM');
      assert.ok(cosLow.inputsUsed.includes('0.500'));
      assert.ok(cosHigh.inputsUsed.includes('3.000'));
      assert.notEqual(cosLow.formattedValue, cosHigh.formattedValue);

      // 6. OBSERVATORY: switches across stars / exoplanets / datapacks accurately
      const obsStars = buildWorkspaceExplanation({ workspaceId: 'observatory', explainKey: 'summary', views, engine });
      assert.equal(obsStars.mode, 'stars');
      views.observatory.setSubtab('evolution');
      const obsEvo = buildWorkspaceExplanation({ workspaceId: 'observatory', explainKey: 'summary', views, engine });
      assert.equal(obsEvo.provenance, EXPLAIN_PROVENANCE.ILLUSTRATIVE_EXAMPLE);
      assert.equal(obsEvo.accuracyTier, 'EDUCATIONAL_VISUAL');
      views.observatory.setSubtab('datapacks');
      const obsDp = buildWorkspaceExplanation({ workspaceId: 'observatory', explainKey: 'summary', views, engine });
      assert.equal(obsDp.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT);

      // 7. TIMEFLOW: reflects active simulation epoch (not hardcoded wall clock)
      const tfSnap = views.timeflow.getExplainContext();
      assert.ok(tfSnap && tfSnap.workspaceId === 'timeflow', 'TIMEFLOW should expose active simulation frame context');
      const tfExp = buildWorkspaceExplanation({ workspaceId: 'timeflow', explainKey: 'summary', views, engine });
      assert.ok(tfExp.inputsUsed.includes('JD TDB'), 'TIMEFLOW explanation must cite active simulation JD TDB epoch');

      // 8. VERIFY: deferred audit -> GENERAL_CONCEPT; switching to numerical precision with exp=-16 -> live result!
      const verInit = buildWorkspaceExplanation({ workspaceId: 'verify', explainKey: 'summary', views, engine });
      assert.equal(verInit.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT, 'Deferred audit with zero runs must show General Concept');
      views.verify.applyLearningAction({ subtab: 'numerical', plotMode: 'precision', numExp: -16 });
      const verPrec = buildWorkspaceExplanation({ workspaceId: 'verify', explainKey: 'summary', views, engine });
      assert.equal(verPrec.provenance, EXPLAIN_PROVENANCE.ACTIVE_CALCULATION);
      assert.equal(verPrec.mode, 'precision');
      assert.ok(verPrec.inputsUsed.includes('-16'), `Expected active exponent -16 in Verify explanation, got: ${verPrec.inputsUsed}`);

      // UI dialog presentation renders provenance badge cleanly for both Active and General Concept
      inspector.openPlainExplanation(verPrec);
      assert.ok(document.getElementById('inspector-body').querySelector('.rm-explain-prov--active'));
      document.getElementById('inspector-close').click();
      inspector.openPlainExplanation(verInit);
      assert.ok(document.getElementById('inspector-body').querySelector('.rm-explain-prov--general'));
      assert.ok(document.getElementById('inspector-body').textContent.includes('Why No Active Result Is Shown'));
      document.getElementById('inspector-close').click();
    } finally {
      for (const v of Object.values(views)) v.destroy?.();
    }
  });
});
