import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import {
  createLearningPreferencesManager,
  LEARNING_DEPTHS,
} from '../core/learning/learning-preferences.js';
import { HELP_BY_ID, resolveContextualHelp } from '../core/learning/help-catalog.js';
import { TUTORIAL_SPECS } from '../core/learning/tutorial-specs.js';
import { DISCOVERY_EXPERIMENTS, explainScienceResult } from '../core/learning/discovery-catalog.js';
import {
  validateHelpRegistry,
  auditControlCoverage,
  searchLearningIndex,
} from '../core/learning/help-registry.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { renderTutorialCanvas } from '../render/tutorial-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTutorialEngine } from '../ui/tutorial-engine.js';
import { mountHelpUI } from '../ui/help-ui.js';
import { mountDiscoverAndWelcome } from '../ui/discover-view.js';
import { mountManualView } from '../ui/manual-view.js';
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

function makeBoundsTrackingCtx(width, height, clipsOut) {
  let curFont = '10px ui-monospace, monospace';
  let curAlign = 'left';
  const measureWidth = (txt) => {
    const m = String(curFont || '').match(/([\d.]+)px/);
    const px = m ? Number(m[1]) : 10;
    const mono = String(curFont || '').includes('monospace');
    return String(txt ?? '').length * px * (mono ? 0.62 : 0.56);
  };
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    get font() {
      return curFont;
    },
    set font(v) {
      curFont = v;
    },
    get textAlign() {
      return curAlign;
    },
    set textAlign(v) {
      curAlign = v;
    },
    save() {},
    restore() {},
    setTransform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText(txt) {
      return { width: measureWidth(txt) };
    },
    fillText(txt, x, y, maxWidth) {
      const estW = maxWidth !== undefined ? Math.min(measureWidth(txt), maxWidth) : measureWidth(txt);
      let left = x;
      let right = x + estW;
      if (curAlign === 'center') {
        left = x - estW / 2;
        right = x + estW / 2;
      } else if (curAlign === 'right') {
        left = x - estW;
        right = x;
      }
      if (left < -0.5 || right > width + 0.5 || y < 0 || y > height + 2) {
        clipsOut.push({ txt: String(txt), x, y, left, right, width, height });
      }
    },
  };
}

test('Stage 10.1-10.3 RelativMap v9.1.0 release parity, registry validation & 100% actual interactive control coverage', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '9.1.0');
  assert.equal(MANUAL_VERSION, '9.1.0');
  assert.equal(semverToVersionCode(pkg.version), 90100);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>v9.1.0<'));
  assert.ok(html.includes('id="discover-open-btn"'));
  for (const id of ['rm-welcome-dialog', 'rm-discover-dialog', 'rm-help-sheet', 'rm-tutorial-dialog', 'rm-walkthrough-bar']) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v9.1.0-release';"));
  for (const rel of [
    './core/learning/learning-preferences.js',
    './core/learning/help-catalog.js',
    './core/learning/tutorial-specs.js',
    './core/learning/discovery-catalog.js',
    './core/learning/help-registry.js',
    './render/tutorial-canvas.js',
    './ui/help-ui.js',
    './ui/tutorial-engine.js',
    './ui/discover-view.js',
    './ui/workspace-learning-wiring.js',
  ]) {
    assert.ok(sw.includes(`'${rel}'`), `sw.js must precache ${rel}`);
  }

  const reg = validateHelpRegistry({ manualChapters: MANUAL_CHAPTERS });
  assert.equal(reg.valid, true, `Help Registry errors: ${reg.errors.join('; ')}`);
  assert.equal(reg.counts.tutorials, 14);
  assert.equal(reg.counts.experiments, 16);

  // Audit all interactive UI controls (<button>, <input>, <select>, <textarea>, <canvas>) across all 8 views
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
  const interactiveRe = /<(button|input|select|textarea|canvas)\b[^>]*\bid=["']([a-z0-9-]+)["'][^>]*>/gi;
  const actualByWs = {};
  for (const [ws, files] of Object.entries(wsFiles)) {
    const set = new Set();
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of src.matchAll(interactiveRe)) set.add(m[2]);
    }
    actualByWs[ws] = [...set].sort();
  }
  const cov = auditControlCoverage(actualByWs);
  assert.deepEqual(cov.uncoveredMeaningful, [], `Uncovered interactive controls: ${JSON.stringify(cov.uncoveredMeaningful)}`);
  assert.deepEqual(cov.staleControlIds, [], `Stale control IDs: ${JSON.stringify(cov.staleControlIds)}`);
  assert.deepEqual(cov.duplicateMappings, [], `Duplicate control mappings: ${JSON.stringify(cov.duplicateMappings)}`);
  assert.deepEqual(cov.missingTutorials, [], `Missing tutorial references: ${JSON.stringify(cov.missingTutorials)}`);
});

test('Stage 10.4 All 14 visual tutorials compute physics cleanly and render with 0 Canvas text clips on 338x176 & 338x150', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  for (const spec of TUTORIAL_SPECS) {
    assert.ok(spec.steps.length >= 3, `${spec.id} needs >= 3 steps`);
    for (let i = 0; i < spec.steps.length; i += 1) {
      const frame = spec.computeFrame(spec.defaults, i, engine);
      assert.ok(frame && typeof frame.readout === 'string' && frame.readout.length > 4, `${spec.id} step ${i} readout missing`);

      for (const [w, h] of [[338, 176], [338, 150]]) {
        const clips = [];
        const ctx = makeBoundsTrackingCtx(w, h, clips);
        const mockCanvas = {
          width: w,
          height: h,
          style: {},
          parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
          getContext: () => ctx,
        };
        renderTutorialCanvas(mockCanvas, frame);
        assert.deepEqual(clips, [], `Tutorial ${spec.id} clipped at ${w}x${h}: ${JSON.stringify(clips)}`);
      }
    }
  }
});

test('Stage 10.5-10.7 End-to-end 8-workspace help buttons, live context modes, Tutorial isolation/Undo, Discover/Welcome, Search & Backup', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    // Load actual index.html dialogs into mock document
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/);
    assert.ok(bodyMatch, 'index.html body parse failed');
    document.body.innerHTML = bodyMatch[1];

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

    const views = {};
    views.atlas = mountAtlasView(document.getElementById('panel-atlas'), { engine, countriesTopo, inspector, toast, onGazetteerChange() {}, exportDialog: null });
    views.velocity = mountVelocityView(document.getElementById('panel-velocity'), { engine, inspector, toast, exportDialog: null });
    views.gravity = mountGravityView(document.getElementById('panel-gravity'), { engine, inspector, toast, exportDialog: null });
    views.transit = mountTransitView(document.getElementById('panel-transit'), { engine, inspector, toast, exportDialog: null });
    views.cosmos = mountCosmosView(document.getElementById('panel-cosmos'), { engine, inspector, toast, exportDialog: null });
    views.observatory = mountObservatoryView(document.getElementById('panel-obs'), { engine, inspector, toast, exportDialog: null });
    views.timeflow = mountTimeflowView(document.getElementById('panel-timeflow'), { engine, inspector, toast, exportDialog: null, storageAdapter: memStore });
    views.verify = mountVerifyView(document.getElementById('panel-verify'), {
      engine,
      inspector,
      toast,
      runsStore: null,
      storageAdapter: memStore,
      learningPrefs,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
      deferInitialAudit: true,
    });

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

    let helpUI = null;
    let tutorialCtrl = null;
    let discoverView = null;

    const manual = mountManualView({
      triggerBtn: document.getElementById('manual-open-btn'),
      dialogEl: document.getElementById('manual-dialog'),
      engine,
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onOpenHelp: (id) => helpUI?.openHelp(id),
      onOpenTutorial: (id) => tutorialCtrl?.openTutorial(id),
      onStartExperiment: (id) => discoverView?.startExperimentById(id),
    });

    tutorialCtrl = mountTutorialEngine({
      dialogEl: document.getElementById('rm-tutorial-dialog'),
      engine,
      learningPrefs,
      onCaptureWorkspace: (ws) => captureWorkspaceSnapshot({ workspaceId: ws, views, engine }),
      onApplyToWorkspace: (payload) => applyWorkspaceLearningPayload({ payload, views, engine }),
      onRestoreWorkspace: (ws, snap) => restoreWorkspaceSnapshot({ workspaceId: ws, snapshot: snap, views, engine }),
      onOpenHelp: (hid) => helpUI?.openHelp(hid),
      showToast: toast,
    });

    helpUI = mountHelpUI({
      sheetEl: document.getElementById('rm-help-sheet'),
      walkthroughBarEl: document.getElementById('rm-walkthrough-bar'),
      learningPrefs,
      getLiveContextForWorkspace: (wsId, key) => resolveLiveWorkspaceContext({ workspaceId: wsId, controlOrHelpId: key, views, engine }),
      onOpenTutorial: (tid) => tutorialCtrl.openTutorial(tid),
      onOpenManual: (cid) => manual.open(cid || 'all'),
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onNavigateSubtab: (ws, sub) => views[ws]?.setSubtab?.(sub),
      onExplainKey: (ws, key) => inspector.openPlainExplanation(buildWorkspaceExplanation({ workspaceId: ws, explainKey: key, views, engine })),
      showToast: toast,
    });

    for (const [wsId, panelEl] of Object.entries(panels)) {
      panelEl.addEventListener('rm-explain-trigger', (ev) => {
        inspector.openPlainExplanation(buildWorkspaceExplanation({ workspaceId: ev?.detail?.wsId || wsId, explainKey: ev?.detail?.explainKey || 'summary', views, engine }));
      });
    }

    wireAllWorkspaceContextualTriggers({ containerMap: panels, helpUI });

    discoverView = mountDiscoverAndWelcome({
      welcomeDialogEl: document.getElementById('rm-welcome-dialog'),
      discoverDialogEl: document.getElementById('rm-discover-dialog'),
      discoverOpenBtn: document.getElementById('discover-open-btn'),
      learningPrefs,
      manualChapters: MANUAL_CHAPTERS,
      tutorialController: tutorialCtrl,
      helpUI,
      onLaunchExperiment: (exp) => applyWorkspaceLearningPayload({ payload: { workspace: exp.workspace, subtab: exp.subtab, ...(exp.launchAction || {}) }, views, engine }),
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onOpenManual: (ch) => manual.open(ch || 'all'),
      showToast: toast,
    });

    try {
      // 1. First-run Welcome lifecycle: shows first time -> Skip hides & remembers -> Replay reopens
      assert.equal(discoverView.maybeShowFirstRunWelcome(), true);
      assert.equal(document.getElementById('rm-welcome-dialog').open, true);
      document.getElementById('rm-welcome-skip').click();
      assert.equal(document.getElementById('rm-welcome-dialog').open, false);
      assert.equal(learningPrefs.shouldShowWelcome(), false);

      // 2. Experiment preservation when clicking '?' help across ALL 8 workspaces
      engine.bus.publish({ rapidity: 1.5, cosmoRedshift: 2.34 });
      for (const [wsId, panel] of Object.entries(panels)) {
        const qBtns = panel.querySelectorAll('.rm-help-q');
        assert.ok(qBtns.length >= 2, `${wsId} must expose >= 2 contextual ? help buttons (found ${qBtns.length})`);
        qBtns[0].click();
        assert.equal(document.getElementById('rm-help-sheet').open, true, `Help sheet failed to open for ${wsId}`);
        assert.equal(engine.bus.getSnapshot().rapidity, 1.5, `Help sheet must not reset rapidity in ${wsId}`);
        assert.equal(engine.bus.getSnapshot().cosmoRedshift, 2.34, `Help sheet must not reset redshift in ${wsId}`);
        document.getElementById('rm-help-close').click();
      }

      // 3. Depth switching changes Help Sheet whyText live
      learningPrefs.setDepth(LEARNING_DEPTHS.BEGINNER);
      const rBeg = helpUI.openHelp('gravity.spacetime.flamm');
      learningPrefs.setDepth(LEARNING_DEPTHS.ADVANCED);
      const rAdv = helpUI.openHelp('gravity.spacetime.flamm');
      assert.notEqual(rBeg.whyText, rAdv.whyText);
      assert.equal(rAdv.showAdvancedDefault, true);
      helpUI.closeHelp();

      // 4. Mode-aware resolution check (Velocity Optical vs Measurement, Gravity 3D Well vs Shadow)
      panels.velocity.querySelector('#vel-mode-opt').click();
      const velOptHelp = helpUI.openHelp('velocity.workspace.overview');
      assert.match(velOptHelp.activeModeLabel, /OPTICAL/i);
      helpUI.closeHelp();

      // 5. Tutorial Isolation in Preview + Explicit Live Transfer + Reversible Undo
      const beforeRap = engine.bus.getSnapshot().rapidity;
      assert.equal(beforeRap, 1.5);
      tutorialCtrl.openTutorial('velocity.lorentz-vs-terrell');
      const tutSlider = document.getElementById('rm-tut-slider');
      tutSlider.value = '0.94';
      tutSlider.dispatchEvent({ type: 'input' });
      // Preview change MUST NOT alter live bus!
      assert.equal(engine.bus.getSnapshot().rapidity, 1.5, 'Preview slider must be isolated from live workspace');
      document.getElementById('rm-tut-try-live').click();
      assert.notEqual(engine.bus.getSnapshot().rapidity, 1.5, 'Try in Live Workspace must update live state');
      assert.equal(tutorialCtrl.hasUndoSnapshot(), true);
      tutorialCtrl.undoLastTransfer();
      assert.equal(engine.bus.getSnapshot().rapidity, 1.5, 'Undo must restore pre-transfer rapidity');

      // 6. Discover Search + Launching Guided Experiment + Non-Blocking Walkthrough Highlight
      discoverView.openDiscover({ query: 'terrell' });
      const hits = searchLearningIndex('terrell', { manualChapters: MANUAL_CHAPTERS });
      assert.ok(hits.length >= 2);
      discoverView.startExperimentById('exp-gps-clock-drift');
      assert.equal(helpUI.isWalkthroughActive(), true);
      assert.equal(document.getElementById('rm-walkthrough-bar').style.display, '');
      const walkedNext = document.querySelector('#rm-walkthrough-bar [data-walk-next]');
      assert.ok(walkedNext);
      document.querySelector('#rm-walkthrough-bar [data-walk-done]').click();
      assert.equal(helpUI.isWalkthroughActive(), false);

      // 7. Explain This Result & Chart across workspaces preserves L1-L5 tiers
      for (const wsId of Object.keys(panels)) {
        const explanation = buildWorkspaceExplanation({ workspaceId: wsId, explainKey: 'summary', views, engine });
        assert.ok(explanation.title && explanation.doesNotImply && Array.isArray(explanation.chartAxes));
        inspector.openPlainExplanation(explanation);
        assert.equal(document.getElementById('inspector-dialog').open, true);
        document.getElementById('inspector-close').click();
      }

      // 8. Manual bidirectional links
      manual.open('atlas');
      assert.ok(document.querySelector('#manual-body .manual-help-btn'), 'Manual must expose ? Guide button');
      assert.ok(document.querySelector('#manual-body .manual-tut-btn'), 'Manual must expose 2D Tutorial button');
      manual.close();

      // 9. Backup & Restore preserves learningPreferences
      const rawJson = serializeWorkspaceBackup({
        appVersion: '9.1.0',
        learningPreferences: learningPrefs.exportSnapshot(),
      });
      const parsed = parseWorkspaceBackup(rawJson);
      assert.equal(parsed.learningPreferences.depth, LEARNING_DEPTHS.ADVANCED);
      assert.equal(parsed.learningPreferences.onboardingSkipped, true);
      assert.ok(parsed.learningPreferences.completedTutorials.includes('velocity.lorentz-vs-terrell'));
    } finally {
      for (const v of Object.values(views)) {
        v.destroy?.();
      }
    }
  });
});
