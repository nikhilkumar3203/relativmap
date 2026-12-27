import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createLearningPreferencesManager, LEARNING_DEPTHS } from '../core/learning/learning-preferences.js';
import { HELP_ENTRIES, SCIENTIFIC_GLOSSARY } from '../core/learning/help-catalog.js';
import { TUTORIAL_SPECS } from '../core/learning/tutorial-specs.js';
import { EXPLAIN_PROVENANCE } from '../core/learning/discovery-catalog.js';
import { searchLearningIndex } from '../core/learning/help-registry.js';
import { MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountHelpUI } from '../ui/help-ui.js';
import { mountTutorialEngine } from '../ui/tutorial-engine.js';
import { mountDiscoverAndWelcome } from '../ui/discover-view.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import {
  resolveLiveWorkspaceContext,
  buildWorkspaceExplanation,
  wireAllWorkspaceContextualTriggers,
  captureWorkspaceSnapshot,
  applyWorkspaceLearningPayload,
  restoreWorkspaceSnapshot,
} from '../ui/workspace-learning-wiring.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadAppBody(document) {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/);
  assert.ok(bodyMatch, 'index.html body parse failed');
  document.body.innerHTML = bodyMatch[1];
}

test('Stage 5A: Cross-workspace help sheet closure, walkthrough pause/resume, back-nav stack & stale-highlight prevention', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    loadAppBody(document);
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
    const views = {
      atlas: mountAtlasView(panels.atlas, { engine, countriesTopo, inspector, toast, onGazetteerChange() {}, exportDialog: null }),
      velocity: mountVelocityView(panels.velocity, { engine, inspector, toast, exportDialog: null }),
      gravity: mountGravityView(panels.gravity, { engine, inspector, toast, exportDialog: null }),
      transit: mountTransitView(panels.transit, { engine, inspector, toast, exportDialog: null }),
      cosmos: mountCosmosView(panels.cosmos, { engine, inspector, toast, exportDialog: null }),
      observatory: mountObservatoryView(panels.observatory, { engine, inspector, toast, exportDialog: null }),
      timeflow: mountTimeflowView(panels.timeflow, { engine, inspector, toast, exportDialog: null, storageAdapter: memStore }),
      verify: mountVerifyView(panels.verify, {
        engine, inspector, toast, runsStore: null, storageAdapter: memStore, learningPrefs,
        onGazetteerChange() {}, onRunsChange() {}, onOpenManual() {}, exportDialog: null, deferInitialAudit: true,
      }),
    };

    const explainCalls = [];
    const tutCtrl = mountTutorialEngine({
      dialogEl: document.getElementById('rm-tutorial-dialog'),
      engine, learningPrefs,
      onCaptureWorkspace: (ws) => captureWorkspaceSnapshot({ workspaceId: ws, views, engine }),
      onApplyToWorkspace: (payload) => applyWorkspaceLearningPayload({ payload, views, engine }),
      onRestoreWorkspace: (ws, snap) => restoreWorkspaceSnapshot({ workspaceId: ws, snapshot: snap, views, engine }),
      onOpenHelp: (hid) => helpUI.openHelp(hid),
      showToast: toast,
    });

    const helpUI = mountHelpUI({
      sheetEl: document.getElementById('rm-help-sheet'),
      walkthroughBarEl: document.getElementById('rm-walkthrough-bar'),
      learningPrefs,
      getLiveContextForWorkspace: (wsId, key) => resolveLiveWorkspaceContext({ workspaceId: wsId, controlOrHelpId: key, views, engine }),
      onOpenTutorial: (tid) => tutCtrl.openTutorial(tid),
      onOpenManual() {},
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onNavigateSubtab: (ws, sub) => views[ws]?.setSubtab?.(sub),
      onExplainKey: (ws, key) => explainCalls.push({ ws, key }),
      showToast: toast,
    });

    for (const [wsId, panelEl] of Object.entries(panels)) {
      panelEl.addEventListener('rm-explain-trigger', (ev) => {
        explainCalls.push({ ws: ev?.detail?.wsId || wsId, key: ev?.detail?.explainKey || 'summary' });
      });
    }

    const discoverView = mountDiscoverAndWelcome({
      welcomeDialogEl: document.getElementById('rm-welcome-dialog'),
      discoverDialogEl: document.getElementById('rm-discover-dialog'),
      discoverOpenBtn: document.getElementById('discover-open-btn'),
      learningPrefs, manualChapters: MANUAL_CHAPTERS, tutorialController: tutCtrl, helpUI,
      onLaunchExperiment: (exp) => applyWorkspaceLearningPayload({ payload: { workspace: exp.workspace, subtab: exp.subtab, ...(exp.launchAction || {}) }, views, engine }),
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onOpenManual() {},
      showToast: toast,
    });

    try {
      // 1. Repeated wireAllWorkspaceContextualTriggers() must be 100% idempotent
      const onExplainDirect = (ws, key) => explainCalls.push({ ws, key });
      wireAllWorkspaceContextualTriggers({ containerMap: panels, helpUI, onExplainKey: onExplainDirect });
      const firstQCount = Object.values(panels).reduce((sum, p) => sum + p.querySelectorAll('.rm-help-q').length, 0);
      const firstExpCount = Object.values(panels).reduce((sum, p) => sum + p.querySelectorAll('.rm-explain-btn').length, 0);
      wireAllWorkspaceContextualTriggers({ containerMap: panels, helpUI, onExplainKey: onExplainDirect });
      const secondQCount = Object.values(panels).reduce((sum, p) => sum + p.querySelectorAll('.rm-help-q').length, 0);
      const secondExpCount = Object.values(panels).reduce((sum, p) => sum + p.querySelectorAll('.rm-explain-btn').length, 0);
      assert.equal(secondQCount, firstQCount, 'Repeated wiring must not duplicate .rm-help-q buttons');
      assert.equal(secondExpCount, firstExpCount, 'Repeated wiring must not duplicate .rm-explain-btn buttons');

      // 2. Direct Explain trigger inside Adaptive Sheet Bar works cleanly
      const atlasExpBtn = panels.atlas.querySelector('.rm-sheet-bar .rm-explain-btn');
      assert.ok(atlasExpBtn, 'Atlas adaptive sheet bar must contain Explain Result button');
      atlasExpBtn.click();
      assert.equal(explainCalls.length, 1);
      assert.equal(explainCalls[0].ws, 'atlas');

      // 3. Help sheet opened on Atlas closes automatically when switching to Gravity (no stale foreign help!)
      helpUI.openHelp('atlas.gps.drift');
      assert.equal(document.getElementById('rm-help-sheet').open, true);
      helpUI.onWorkspaceActivated('atlas');
      assert.equal(document.getElementById('rm-help-sheet').open, true, 'Same-workspace activation keeps help open');
      helpUI.onWorkspaceActivated('gravity');
      assert.equal(document.getElementById('rm-help-sheet').open, false, 'Cross-workspace activation must close stale help sheet');

      // 4. Walkthrough pause on foreign workspace & target recovery upon returning
      discoverView.startExperimentById('exp-gps-clock-drift');
      assert.equal(helpUI.isWalkthroughActive(), true);
      assert.equal(helpUI.getActiveWalkthroughWorkspace(), 'atlas');
      assert.equal(document.getElementById('rm-walkthrough-bar').style.display, '');
      assert.equal(helpUI.getLastHighlightStatus().status, 'highlighted');
      const targetBefore = helpUI.getLastHighlightStatus().targetControlId;
      assert.equal(targetBefore, 'atlas-einstein-off');

      // Navigate away to Transit: highlight cleared AND bar hidden
      helpUI.onWorkspaceActivated('transit');
      assert.equal(document.getElementById('rm-walkthrough-bar').style.display, 'none', 'Foreign walkthrough bar must hide when navigating away');
      assert.equal(helpUI.getLastHighlightStatus().status, 'idle', 'Foreign highlight must clear on navigation');
      assert.equal(panels.atlas.querySelector('.rm-help-highlight'), null);

      // Return to Atlas: bar restored AND exact step target re-highlighted
      helpUI.onWorkspaceActivated('atlas');
      assert.equal(document.getElementById('rm-walkthrough-bar').style.display, '');
      assert.equal(helpUI.getLastHighlightStatus().status, 'highlighted');
      assert.equal(helpUI.getLastHighlightStatus().targetControlId, 'atlas-einstein-off');
      helpUI.stopWalkthrough();

      // 5. Parameter change updates live explanation + stale/cross-workspace rejection
      const gravBefore = buildWorkspaceExplanation({ workspaceId: 'gravity', views, engine });
      assert.equal(gravBefore.provenance, EXPLAIN_PROVENANCE.ACTIVE_CALCULATION);
      const revBefore = gravBefore.revision;
      const gSlider = panels.gravity.querySelector('#gl-slider');
      gSlider.value = String(Number(gSlider.value) + 1);
      gSlider.dispatchEvent({ type: 'input' });
      const gravAfter = buildWorkspaceExplanation({ workspaceId: 'gravity', views, engine });
      assert.ok(gravAfter.revision >= revBefore);
      const staleCheck = buildWorkspaceExplanation({ workspaceId: 'gravity', views, engine, expectedRevision: gravAfter.revision + 5 });
      assert.equal(staleCheck.provenance, EXPLAIN_PROVENANCE.GENERAL_CONCEPT, 'Stale snapshot must be rejected');

      // 6. Learning depth persists across reload & workspace navigation without corrupting bus state
      engine.bus.publish({ rapidity: 1.1, cosmoRedshift: 2.0 });
      learningPrefs.setDepth(LEARNING_DEPTHS.BEGINNER);
      const reloadedPrefs = createLearningPreferencesManager(memStore);
      assert.equal(reloadedPrefs.getState().depth, LEARNING_DEPTHS.BEGINNER);
      assert.equal(engine.bus.getSnapshot().rapidity, 1.1);
      assert.equal(engine.bus.getSnapshot().cosmoRedshift, 2.0);
      learningPrefs.setDepth(LEARNING_DEPTHS.ADVANCED);
      assert.equal(helpUI.openHelp('cosmos.distances.lab').depth, LEARNING_DEPTHS.ADVANCED);
      helpUI.closeHelp();

      // 7. Discovery-to-workspace offline concept navigation
      discoverView.openDiscover({ query: 'tdb' });
      const openBtn = document.querySelectorAll('#rm-disc-results [data-search-act]').find((b) =>
        String(b.getAttribute('data-search-act')).includes('"type":"glossary"'),
      );
      assert.ok(openBtn, 'Offline Discovery must surface TDB glossary hit');
      openBtn.click();
      assert.equal(engine.bus.getSnapshot().activeWorkspace, 'timeflow');
      assert.equal(helpUI.getActiveHelp().workspace, 'timeflow');
      assert.equal(document.getElementById('rm-help-sheet').open, true);
      helpUI.closeHelp();

      // 8. Clean event listener teardown via dispose()
      helpUI.dispose();
      tutCtrl.dispose();
      discoverView.dispose();
      assert.equal(helpUI.isWalkthroughActive(), false);
      assert.equal(tutCtrl.getActiveTutorialId(), null);
      // Re-attaching after dispose works cleanly (WeakSet entry removed)
      helpUI.attachWorkspaceRoot(panels.atlas, 'atlas');
    } finally {
      for (const v of Object.values(views)) {
        try { v?.destroy?.(); } catch { /* ignore */ }
      }
    }
  });
});

test('Stage 5B: Real-browser CustomEvent safety, Mobile CSS hardening & Offline SW resilience', () => {
  // 1. No plain-object dispatchEvent({ ... }) calls left anywhere in runtime code
  for (const dir of ['ui', 'render', 'core', 'workers']) {
    const abs = path.join(ROOT, dir);
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!ent.name.endsWith('.js')) continue;
      const src = fs.readFileSync(path.join(abs, ent.name), 'utf8');
      if (ent.name === 'workspace-learning-wiring.js') {
        assert.match(src, /new CustomEvent\('rm-explain-trigger'/);
      } else {
        assert.doesNotMatch(src, /dispatchEvent\(\s*\{/, `${dir}/${ent.name} must not dispatch plain object to DOM EventTarget`);
      }
    }
  }

  // 2. ui/app.js includes back navigation (popstate + workspaceHistory) and visualViewport keyboard hook
  const appSrc = fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8');
  assert.match(appSrc, /const workspaceHistory = \[\]/);
  assert.match(appSrc, /addEventListener\('popstate'/);
  assert.match(appSrc, /--rm-vvh/);
  assert.match(appSrc, /orientationchange/);

  // 3. Mobile CSS guards (compact 480px, short/keyboard 540px, scroll containment, zero horizontal overflow)
  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.match(css, /body:has\(dialog\[open\]\)\s*\{\s*overflow:\s*hidden;/);
  assert.match(css, /\.rm-learning-dialog[\s\S]*?overscroll-behavior:\s*contain/);
  assert.match(css, /\.rm-learning-dialog[\s\S]*?--rm-vvh/);
  assert.match(css, /\.rm-disc-controls\s+\.manual-search-row\s*\{\s*flex-wrap:\s*wrap;/);
  assert.match(css, /@media\s*\(max-width:\s*480px\)[\s\S]*?\.rm-disc-grid\s*\{\s*grid-template-columns:\s*1fr;/);
  assert.match(css, /@media\s*\(max-height:\s*540px\)[\s\S]*?\.rm-tut-stage canvas/);
  assert.match(css, /\.rm-walkthrough-bar[\s\S]*?max-height:\s*36dvh;/);
  assert.match(css, /overflow-wrap:\s*anywhere;/);

  // 4. Service Worker offline cache query-ignore fallback + offline 503 catch (version held at 9.1.0 until Stage 6)
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v9.1.0-release';"));
  assert.match(sw, /ignoreSearch:\s*true/);
  assert.match(sw, /status:\s*503/);

  // 5. Offline catalog completeness (zero network dependency for help, tutorials, glossary, search)
  assert.equal(HELP_ENTRIES.length, 53);
  assert.equal(TUTORIAL_SPECS.length, 14);
  assert.equal(SCIENTIFIC_GLOSSARY.length, 30);
  const offlineHits = searchLearningIndex('gps', { manualChapters: MANUAL_CHAPTERS });
  assert.ok(offlineHits.length >= 4);
});
