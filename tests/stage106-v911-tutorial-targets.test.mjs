import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createLearningPreferencesManager } from '../core/learning/learning-preferences.js';
import { HELP_BY_ID } from '../core/learning/help-catalog.js';
import { DISCOVERY_EXPERIMENTS } from '../core/learning/discovery-catalog.js';
import { TUTORIAL_BY_ID } from '../core/learning/tutorial-specs.js';
import { validateHelpRegistry, validateTutorialTargets } from '../core/learning/help-registry.js';
import { MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTutorialEngine } from '../ui/tutorial-engine.js';
import { mountHelpUI, buildWalkthroughStepsFromEntry } from '../ui/help-ui.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { resolveLiveWorkspaceContext, wireAllWorkspaceContextualTriggers } from '../ui/workspace-learning-wiring.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function scanControlIdsByWorkspace() {
  const wsFiles = {
    atlas: ['ui/atlas-view.js'],
    velocity: ['ui/velocity-view.js'],
    gravity: ['ui/gravity-view.js'],
    transit: ['ui/transit-view.js'],
    cosmos: ['ui/cosmos-view.js'],
    observatory: ['ui/observatory-view.js'],
    timeflow: ['ui/timeflow-view.js', 'ui/exploration-controls.js', 'ui/moon-system-explorer.js'],
    verify: ['ui/verify-view.js'],
  };
  const re = /<(button|input|select|textarea|canvas)\b[^>]*\bid=["']([a-z0-9-]+)["'][^>]*>/gi;
  const map = {};
  for (const [ws, files] of Object.entries(wsFiles)) {
    const s = new Set();
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of src.matchAll(re)) s.add(m[2]);
    }
    map[ws] = [...s].sort();
  }
  return map;
}

test('Stage 2 Validator: 100% explicit tutorial/experiment target declarations across all 8 workspaces & ISS prose parity', () => {
  const reg = validateHelpRegistry({ manualChapters: MANUAL_CHAPTERS });
  assert.equal(reg.valid, true, `Registry invalid: ${reg.errors.join('; ')}`);

  const controlIdsByWorkspace = scanControlIdsByWorkspace();
  const audit = validateTutorialTargets({ controlIdsByWorkspace });
  assert.equal(audit.ok, true, `Tutorial target audit failed:\n${JSON.stringify(audit, null, 2)}`);
  assert.deepEqual(Object.keys(audit.byWorkspace).sort(), [
    'atlas',
    'cosmos',
    'gravity',
    'observatory',
    'timeflow',
    'transit',
    'velocity',
    'verify',
  ]);
  assert.ok(audit.counts.totalStepsAudited >= 150);
  assert.ok(audit.counts.totalExplicitTargets > 120);
  assert.ok(audit.counts.totalNoTargetSteps >= 5, 'Conceptual/observational steps should declare explicit null target');

  // Verify fixed semantic DISCOVERY_EXPERIMENTS targets
  const lensing = DISCOVERY_EXPERIMENTS.find((e) => e.id === 'exp-eclipse-lensing');
  assert.equal(lensing.guidedSteps[0].targetControlId, 'glens-ring');
  assert.equal(lensing.guidedSteps[1].targetControlId, 'glens-offset');

  const parallax = DISCOVERY_EXPERIMENTS.find((e) => e.id === 'exp-stars-3d-parallax');
  assert.equal(parallax.guidedSteps[0].targetControlId, 'obs-sky-mode-pill');
  assert.equal(parallax.guidedSteps[1].targetControlId, 'obs-sky-parallax');

  const projDist = DISCOVERY_EXPERIMENTS.find((e) => e.id === 'exp-map-projection-distortion');
  assert.equal(projDist.guidedSteps[0].targetControlId, 'atlas-tissot-btn');
  assert.equal(projDist.guidedSteps[1].targetControlId, 'atlas-proj-equal');

  // Verify cosmos.distances.lab now has explicit button controlIds & stepTargets
  const cosDist = HELP_BY_ID['cosmos.distances.lab'];
  assert.equal(cosDist.controlIds.length, 7);
  assert.deepEqual(
    cosDist.stepTargets.map((s) => s.targetControlId),
    ['cos-drange-log1100', 'cosmos-canvas', 'cos-line-lya'],
  );

  // Verify stale -28.5 us/d ISS prose fixed in tutorial-specs.js
  const gravTut = JSON.stringify(TUTORIAL_BY_ID['gravity.gravitational-dilation'].steps);
  assert.ok(!gravTut.includes('28.5'), 'gravity.gravitational-dilation must not cite stale -28.5 us/d ISS value');
  assert.ok(gravTut.includes('24.64'), 'gravity.gravitational-dilation should cite -24.64 us/d ISS value');
});

test('Stage 2 Validator fault detection: missing targetControlId, invalid ID, wrong workspace, duplicate step id', () => {
  const controlIdsByWorkspace = { atlas: ['atlas-canvas'], velocity: ['vel-eta-slider'] };
  const badEntries = [
    {
      id: 'atlas.bad',
      workspace: 'atlas',
      steps: ['Step A', 'Step B', 'Step C', 'Step D'],
      stepTargets: [
        { id: 'dup', prompt: 'x' }, // missing targetControlId key
        { id: 'dup', targetControlId: 'nonexistent-btn' }, // duplicate id + invalid control ID
        { id: 'cross', targetControlId: 'vel-eta-slider' }, // wrong workspace
        { id: 'ok-null', targetControlId: null }, // valid conceptual step
      ],
    },
  ];
  const res = validateTutorialTargets({ helpEntries: badEntries, experiments: [], controlIdsByWorkspace });
  assert.equal(res.ok, false);
  assert.equal(res.missingStepTargets.length, 1);
  assert.equal(res.duplicateStepIds.length, 1);
  assert.equal(res.invalidTargetIds.length, 1);
  assert.equal(res.wrongWorkspaceTargets.length, 1);
  assert.equal(res.counts.helpNoTargetSteps, 1);
});

test('Stage 2 Regression: Atlas overview mismatch, explicit no-target steps, wrong-ws/missing DOM guards, nav cleanup & unknown tutorial', async () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(css.includes('scroll-margin-top: 72px;'), 'Highlighted control must clear sticky header');
  assert.ok(css.includes('scroll-margin-bottom: 168px;'), 'Highlighted control must clear bottom walkthrough bar');
  assert.ok(css.includes('.rm-walk-warn'), 'Missing fallback warning style');

  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    document.body.innerHTML = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/)[1];

    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
    const learningPrefs = createLearningPreferencesManager(memStore);
    const toasts = [];
    const toast = (m) => toasts.push(String(m));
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
    const panels = {
      atlas: document.getElementById('panel-atlas'),
      velocity: document.getElementById('panel-velocity'),
      gravity: document.getElementById('panel-gravity'),
      transit: document.getElementById('panel-transit'),
      cosmos: document.getElementById('panel-cosmos'),
      observatory: document.getElementById('panel-obs'),
      timeflow: document.getElementById('panel-timeflow'),
      verify: document.getElementById('panel-verify'),
    };
    const validationIssues = [];
    const tutorialCtrl = mountTutorialEngine({
      dialogEl: document.getElementById('rm-tutorial-dialog'),
      engine,
      learningPrefs,
      showToast: toast,
    });
    const helpUI = mountHelpUI({
      sheetEl: document.getElementById('rm-help-sheet'),
      walkthroughBarEl: document.getElementById('rm-walkthrough-bar'),
      learningPrefs,
      getLiveContextForWorkspace: (wsId, key) => resolveLiveWorkspaceContext({ workspaceId: wsId, controlOrHelpId: key, views, engine }),
      onOpenTutorial: (tid) => tutorialCtrl.openTutorial(tid),
      onOpenManual: () => {},
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onNavigateSubtab: (ws, sub) => views[ws]?.setSubtab?.(sub),
      onExplainKey: () => {},
      onTargetValidationIssue: (issue) => validationIssues.push(issue),
      showToast: toast,
    });
    wireAllWorkspaceContextualTriggers({ containerMap: panels, helpUI });

    try {
      // 1. Unknown tutorial ID must NOT silently fall back to atlas.gps-clock
      const missingTut = tutorialCtrl.openTutorial('nonexistent.tutorial');
      assert.equal(missingTut, null);
      assert.equal(document.getElementById('rm-tutorial-dialog').open, false);

      // 2. CRITICAL REGRESSION: Atlas overview mismatch
      // Instruction about tapping a location or satellite MUST highlight #atlas-canvas, NOT #atlas-vp-view-globe!
      engine.bus.publish({ rapidity: 1.4, cosmoRedshift: 2.1 });
      const atlasOverviewSteps = buildWalkthroughStepsFromEntry(HELP_BY_ID['atlas.workspace.overview']);
      assert.deepEqual(
        atlasOverviewSteps.map((s) => s.targetControlId),
        ['atlas-canvas', 'atlas-canvas', 'atlas-vp-view-globe'],
      );
      helpUI.startWalkthrough({
        title: 'Atlas Overview',
        workspace: 'atlas',
        subtab: 'explorer',
        steps: atlasOverviewSteps,
      });
      assert.equal(document.getElementById('atlas-canvas').classList.contains('rm-help-highlight'), true);
      document.querySelector('#rm-walkthrough-bar [data-walk-next]').click(); // Step 2: Tap site or satellite
      assert.equal(document.getElementById('atlas-canvas').classList.contains('rm-help-highlight'), true, 'Step 2 must highlight atlas-canvas');
      assert.equal(document.getElementById('atlas-vp-view-globe').classList.contains('rm-help-highlight'), false, 'Step 2 must NEVER highlight atlas-vp-view-globe');
      document.querySelector('#rm-walkthrough-bar [data-walk-next]').click(); // Step 3: View mode pills
      assert.equal(document.getElementById('atlas-canvas').classList.contains('rm-help-highlight'), false, 'Previous highlight must be removed');
      assert.equal(document.getElementById('atlas-vp-view-globe').classList.contains('rm-help-highlight'), true, 'Step 3 must highlight atlas-vp-view-globe');
      // Highlighting must never alter physics state
      assert.equal(engine.bus.getSnapshot().rapidity, 1.4);
      assert.equal(engine.bus.getSnapshot().cosmoRedshift, 2.1);

      // 3. Workspace navigation clears stale highlights
      helpUI.onWorkspaceActivated('velocity');
      assert.equal(document.getElementById('atlas-vp-view-globe').classList.contains('rm-help-highlight'), false, 'Workspace switch must clear stale highlight');
      helpUI.stopWalkthrough();

      // 4. Explicit no-target conceptual step clears highlight with zero warning
      helpUI.startWalkthrough({
        title: 'Conceptual Test',
        workspace: 'atlas',
        steps: [
          { id: 's1', targetControlId: 'atlas-alt-a-slider', prompt: 'Adjust Altitude A.' },
          { id: 's2', targetControlId: null, prompt: 'Observe clock drift readout.' },
        ],
      });
      assert.equal(document.getElementById('atlas-alt-a-slider').classList.contains('rm-help-highlight'), true);
      document.querySelector('#rm-walkthrough-bar [data-walk-next]').click();
      assert.equal(document.getElementById('atlas-alt-a-slider').classList.contains('rm-help-highlight'), false);
      assert.equal(helpUI.getLastHighlightStatus().status, 'no-target');
      assert.equal(helpUI.getLastHighlightStatus().warning, '');
      assert.equal(document.querySelector('#rm-walkthrough-bar .rm-walk-warn'), null);
      helpUI.stopWalkthrough();

      // 5. Missing declaration, missing DOM element, and wrong-workspace targets fail gracefully without highlighting wrong controls
      helpUI.startWalkthrough({
        title: 'Fault Test',
        workspace: 'atlas',
        steps: [
          { id: 'missing-key', prompt: 'No targetControlId declared.' },
          { id: 'missing-dom', targetControlId: 'atlas-does-not-exist', prompt: 'Missing control.' },
          { id: 'wrong-ws', targetControlId: 'vel-eta-slider', prompt: 'Belongs to Velocity!' },
        ],
      });
      assert.equal(helpUI.getLastHighlightStatus().status, 'missing-declaration');
      assert.ok(document.querySelector('#rm-walkthrough-bar .rm-walk-warn'));
      document.querySelector('#rm-walkthrough-bar [data-walk-next]').click();
      assert.equal(helpUI.getLastHighlightStatus().status, 'missing-dom');
      assert.ok(document.querySelector('#rm-walkthrough-bar .rm-walk-warn'));
      document.querySelector('#rm-walkthrough-bar [data-walk-next]').click();
      assert.equal(helpUI.getLastHighlightStatus().status, 'wrong-workspace');
      assert.equal(document.getElementById('vel-eta-slider').classList.contains('rm-help-highlight'), false, 'Wrong-workspace target must NEVER be highlighted');
      assert.equal(validationIssues.length, 3);
      helpUI.stopWalkthrough();

      // 6. Collapsed <details> ancestor auto-expands safely when target lies inside it
      const hiddenDet = document.createElement('details');
      hiddenDet.id = 'test-collapsed-det';
      hiddenDet.open = false;
      const innerBtn = document.createElement('button');
      innerBtn.id = 'atlas-inner-test-btn';
      hiddenDet.appendChild(innerBtn);
      panels.atlas.appendChild(hiddenDet);
      helpUI.startWalkthrough({
        title: 'Details Expand',
        workspace: 'atlas',
        steps: [{ id: 'open-det', targetControlId: 'atlas-inner-test-btn', prompt: 'Click hidden button.' }],
      });
      assert.equal(hiddenDet.open, true, 'Collapsed ancestor <details> must open cleanly');
      assert.equal(innerBtn.classList.contains('rm-help-highlight'), true);
      helpUI.stopWalkthrough();
      hiddenDet.remove();

      // 7. Verify all 8 workspaces have non-empty valid buildWalkthroughStepsFromEntry() highlighting cleanly
      const spotChecks = [
        ['atlas.gps.drift', ['atlas-einstein-off', 'atlas-gps-days', 'atlas-einstein-on']],
        ['velocity.workspace.overview', ['vel-eta-slider', 'vel-mode-opt', 'terrell-canvas']],
        ['gravity.ladder.controls', ['gl-slider', 'gl-mode-orb', 'gl-clock-toggle']],
        ['transit.voyages.lab', ['tv-dest', 'tv-trip-mode', 'tv-v-play']],
        ['cosmos.distances.lab', ['cos-drange-log1100', 'cosmos-canvas', 'cos-line-lya']],
        ['observatory.stars.hr', ['obs-star-search', 'obs-sky-mode-pill', 'obs-hr-tracks']],
        ['timeflow.viewport.nav', ['tf-canvas', 'tf-canvas', 'tf-gfx-tier']],
        ['verify.eq.lab', ['ver-eq-preset', 'ver-eq-run', 'ver-law-run']],
      ];
      for (const [hid, expected] of spotChecks) {
        const steps = buildWalkthroughStepsFromEntry(HELP_BY_ID[hid]);
        assert.deepEqual(steps.map((s) => s.targetControlId), expected, `${hid} step targets mismatch`);
      }

      // 8. Verify every single discovery experiment runs its walkthrough without crashing or wrong-workspace highlights
      const preIssueCount = validationIssues.length;
      for (const exp of DISCOVERY_EXPERIMENTS) {
        helpUI.startWalkthrough({
          title: exp.title,
          workspace: exp.workspace,
          subtab: exp.subtab,
          steps: exp.guidedSteps,
        });
        for (let i = 0; i < exp.guidedSteps.length; i += 1) {
          const st = exp.guidedSteps[i];
          const res = helpUI.getLastHighlightStatus();
          assert.equal(res.status, st.targetControlId === null ? 'no-target' : 'highlighted', `${exp.id} step ${st.id} got ${res.status}`);
          if (i < exp.guidedSteps.length - 1) {
            document.querySelector('#rm-walkthrough-bar [data-walk-next]').click();
          }
        }
        helpUI.stopWalkthrough();
      }
      assert.equal(validationIssues.length, preIssueCount, `Unexpected validation issues in experiments: ${JSON.stringify(validationIssues.slice(preIssueCount))}`);

      // 9. Verify safe scrolling was invoked gracefully (no crash) and Walkthrough Done fires cleanly once
      assert.equal(helpUI.isWalkthroughActive(), false);
    } finally {
      for (const v of Object.values(views)) v.destroy?.();
    }
  });
});
