import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createLearningPreferencesManager, LEARNING_DEPTHS } from '../core/learning/learning-preferences.js';
import { HELP_ENTRIES, HELP_BY_ID, CONTROL_TO_HELP_ID } from '../core/learning/help-catalog.js';
import {
  validateHelpRegistry,
  auditControlCoverage,
  auditRenderedHelpTriggers,
  SECONDARY_SHORTCUT_CONTROLS,
} from '../core/learning/help-registry.js';
import { MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTutorialEngine } from '../ui/tutorial-engine.js';
import { mountHelpUI } from '../ui/help-ui.js';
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
  wireAllWorkspaceContextualTriggers,
  captureWorkspaceSnapshot,
  applyWorkspaceLearningPayload,
  restoreWorkspaceSnapshot,
} from '../ui/workspace-learning-wiring.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Simulates faithful W3C DOM click bubbling with working stopPropagation() inside MockDOM. */
function bubbleClick(el) {
  let stopped = false;
  let defaultPrevented = false;
  const evt = {
    type: 'click',
    target: el,
    currentTarget: el,
    defaultPrevented: false,
    preventDefault() {
      defaultPrevented = true;
      evt.defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
  };
  let cur = el;
  while (cur) {
    evt.currentTarget = cur;
    const list = cur._listeners?.get?.('click');
    if (list && list.length) {
      for (const fn of [...list]) {
        fn.call(cur, evt);
      }
    }
    if (stopped) break;
    cur = cur.parentElement || null;
  }
  return { stopped, defaultPrevented };
}

test('Stage 1 Tier A & B: all 53 help entries satisfy beginner-friendly structure & factual ISS prose parity', () => {
  const reg = validateHelpRegistry({ manualChapters: MANUAL_CHAPTERS });
  assert.equal(reg.valid, true, `Registry errors: ${reg.errors.join('; ')}`);
  assert.equal(reg.counts.helpEntries, 53);

  for (const e of HELP_ENTRIES) {
    assert.ok(e.shortDescription && e.shortDescription.length >= 15, `${e.id}: shortDescription`);
    assert.ok(e.purpose && e.purpose.length >= 15, `${e.id}: purpose`);
    assert.ok(Array.isArray(e.practicalUses) && e.practicalUses.length >= 1, `${e.id}: practicalUses missing`);
    assert.ok(Array.isArray(e.steps) && e.steps.length >= 1, `${e.id}: steps`);
    assert.ok(e.observe && e.observe.length >= 10, `${e.id}: observe`);
    assert.ok(e.whySimple && e.whySimple.length >= 15, `${e.id}: whySimple`);
    assert.ok(Array.isArray(e.limitations) && e.limitations.length >= 1, `${e.id}: limitations`);
  }

  // Fact-check ISS clock drift in help catalog matches verified benchmark (-24.6429 us/day)
  const ladder = HELP_BY_ID['gravity.ladder.controls'];
  assert.ok(!JSON.stringify(ladder).includes('28.5'), 'gravity.ladder.controls must not cite stale -28.5 us/d ISS value');
  assert.ok(JSON.stringify(ladder).includes('24.64'), 'gravity.ladder.controls should cite ~-24.64 us/d ISS value');

  // Verify tf-reset-target moved to timeflow.time.ephemeris
  assert.equal(CONTROL_TO_HELP_ID['tf-reset-target'], 'timeflow.time.ephemeris');

  // Tier B mapping audit remains 100% clean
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
  assert.deepEqual(cov.uncoveredMeaningful, []);
  assert.deepEqual(cov.staleControlIds, []);
  assert.deepEqual(cov.duplicateMappings, []);
});

test('Stage 1 Regression: single generic card-level ? trigger CANNOT satisfy unrelated controls in same card', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const panel = document.createElement('div');
    panel.id = 'panel-atlas';
    panel.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Corridor &amp; Projection</h2>
          <button type="button" class="rm-help-q" data-help="atlas.corridor.sites" data-help-scope="group">?</button>
        </div>
        <select id="atlas-origin"></select>
        <select id="atlas-dest"></select>
        <button id="atlas-swap-btn" type="button">Swap</button>
        <button id="atlas-tissot-btn" type="button">Tissot</button>
        <input id="atlas-tap-name" type="text" />
      </div>
    `;
    document.body.appendChild(panel);

    const syntheticEntries = HELP_ENTRIES.filter((e) =>
      ['atlas.corridor.sites', 'atlas.projections.mode', 'atlas.pin.custom'].includes(e.id),
    );
    const failAudit = auditRenderedHelpTriggers(
      { atlas: panel },
      { helpEntries: syntheticEntries },
    );
    assert.equal(failAudit.ok, false, 'One generic card ? must fail multi-entry coverage');
    assert.equal(failAudit.shadowedMultiEntryCards.length, 1);
    assert.deepEqual(
      failAudit.shadowedMultiEntryCards[0].missingHelpIds.sort(),
      ['atlas.pin.custom', 'atlas.projections.mode'],
    );
    assert.deepEqual(
      failAudit.orphanedRegistryEntries.map((o) => o.helpId).sort(),
      ['atlas.pin.custom', 'atlas.projections.mode'],
    );

    // Related controls (origin, dest, swap) sharing ONE atlas.corridor.sites trigger MUST pass
    const card = panel.querySelector('.card');
    const projBtn = document.createElement('button');
    projBtn.className = 'rm-help-q';
    projBtn.setAttribute('data-help', 'atlas.projections.mode');
    projBtn.setAttribute('data-help-scope', 'group');
    card.appendChild(projBtn);

    const pinBtn = document.createElement('button');
    pinBtn.className = 'rm-help-q';
    pinBtn.setAttribute('data-help', 'atlas.pin.custom');
    pinBtn.setAttribute('data-help-scope', 'group');
    card.appendChild(pinBtn);

    const passAudit = auditRenderedHelpTriggers(
      { atlas: panel },
      { helpEntries: syntheticEntries },
    );
    assert.equal(passAudit.ok, true, `Adding per-group triggers should pass: ${JSON.stringify(passAudit)}`);
  });
});

test('Stage 1 Auditor fault detection: invalid IDs, duplicate triggers, and unexposed shortcut guards', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const panel = document.createElement('div');
    panel.innerHTML = `
      <div class="card">
        <div class="card-header">
          <button type="button" class="rm-help-q" data-help="timeflow.dialogs.info" data-help-scope="group">?</button>
          <button type="button" class="rm-help-q" data-help="timeflow.dialogs.info" data-help-scope="group">?</button>
          <button type="button" class="rm-help-q" data-help="timeflow.nonexistent.id" data-help-scope="group">?</button>
        </div>
        <button id="tf-open-info-btn" type="button">Info</button>
        <button id="tf-travel-sel-btn" type="button">Travel</button>
      </div>
    `;
    document.body.appendChild(panel);

    const res = auditRenderedHelpTriggers(
      { timeflow: panel },
      {
        helpEntries: HELP_ENTRIES.filter((e) => ['timeflow.dialogs.info', 'timeflow.explorer.camera'].includes(e.id)),
        secondaryShortcuts: SECONDARY_SHORTCUT_CONTROLS,
      },
    );
    assert.equal(res.ok, false);
    assert.deepEqual(res.invalidTriggerIds, [{ workspace: 'timeflow', dataHelp: 'timeflow.nonexistent.id' }]);
    assert.equal(res.duplicateTriggers.length, 1);
    assert.equal(res.duplicateTriggers[0].helpId, 'timeflow.dialogs.info');
    // tf-travel-sel-btn MUST NOT be exempted when timeflow.explorer.camera lacks a primary visible trigger!
    assert.ok(
      res.uncoveredControlGroups.some((u) => u.helpId === 'timeflow.explorer.camera'),
      'Shortcut must not exempt an entry with no visible primary trigger',
    );
  });
});

test('Stage 1 Tier C: all 8 workspaces expose 53/53 discoverable triggers, zero shadowing, exact clicks & mobile CSS guards', async () => {
  // Check compact mobile styling & touch-target expansion in layout.css
  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(css.includes('.rm-help-q--inline'), 'Missing compact inline trigger class');
  assert.ok(css.includes('inset: -10px;'), 'Inline trigger must expand touch hit area');
  assert.ok(css.includes('.rm-help-group-head'), 'Missing inline group header layout rule');
  assert.ok(css.includes('width: calc(100vw - 12px);'), 'Missing compact 480px help dialog rule');

  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/);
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

    const manual = mountManualView({
      triggerBtn: document.getElementById('manual-open-btn'),
      dialogEl: document.getElementById('manual-dialog'),
      engine,
      onNavigateWorkspace: () => {},
      onOpenHelp: () => {},
      onOpenTutorial: () => {},
      onStartExperiment: () => {},
    });
    const tutorialCtrl = mountTutorialEngine({
      dialogEl: document.getElementById('rm-tutorial-dialog'),
      engine,
      learningPrefs,
      onCaptureWorkspace: (ws) => captureWorkspaceSnapshot({ workspaceId: ws, views, engine }),
      onApplyToWorkspace: (payload) => applyWorkspaceLearningPayload({ payload, views, engine }),
      onRestoreWorkspace: (ws, snap) => restoreWorkspaceSnapshot({ workspaceId: ws, snapshot: snap, views, engine }),
      onOpenHelp: () => {},
      showToast: toast,
    });
    const helpUI = mountHelpUI({
      sheetEl: document.getElementById('rm-help-sheet'),
      walkthroughBarEl: document.getElementById('rm-walkthrough-bar'),
      learningPrefs,
      getLiveContextForWorkspace: (wsId, key) => resolveLiveWorkspaceContext({ workspaceId: wsId, controlOrHelpId: key, views, engine }),
      onOpenTutorial: (tid) => tutorialCtrl.openTutorial(tid),
      onOpenManual: (cid) => manual.open(cid || 'all'),
      onNavigateWorkspace: (ws) => engine.bus.publish({ activeWorkspace: ws }),
      onNavigateSubtab: (ws, sub) => views[ws]?.setSubtab?.(sub),
      onExplainKey: () => {},
      showToast: toast,
    });

    wireAllWorkspaceContextualTriggers({ containerMap: panels, helpUI });

    // Visit Transit Saved subtab so dynamically rendered Saved card is mounted & audited
    views.transit.setSubtab('saved');
    await new Promise((r) => setTimeout(r, 25));

    try {
      const uiAudit = auditRenderedHelpTriggers(panels);
      assert.equal(uiAudit.ok, true, `Rendered UI trigger audit failed:\n${JSON.stringify(uiAudit, null, 2)}`);
      const totalUnique = Object.values(uiAudit.byWorkspace).reduce((acc, w) => acc + w.uniqueHelpIdsExposed, 0);
      assert.equal(totalUnique, 53, `Expected 53/53 unique help entries exposed in DOM, got ${totalUnique}`);

      // Every visible [data-help] trigger opens its exact matching help entry without altering live rapidity
      engine.bus.publish({ rapidity: 1.2 });
      for (const [wsId, panel] of Object.entries(panels)) {
        const triggers = panel.querySelectorAll('.rm-help-q[data-help]');
        for (const btn of triggers) {
          const targetId = btn.getAttribute('data-help');
          bubbleClick(btn);
          const active = helpUI.getActiveHelp();
          assert.equal(active?.id, targetId, `${wsId} trigger opened ${active?.id} instead of ${targetId}`);
          assert.equal(engine.bus.getSnapshot().rapidity, 1.2, `Clicking ? in ${wsId} must not reset bus state`);
          bubbleClick(document.getElementById('rm-help-close'));
        }
      }

      // Dynamic triggers: Transit Saved, Timeflow Exploration bar, Timeflow Moon Explorer (verified via bubbling delegation)
      const dynTargets = [
        [panels.transit, 'transit.saved.runs'],
        [panels.timeflow, 'timeflow.explorer.camera'],
        [panels.timeflow, 'timeflow.moons.explorer'],
      ];
      for (const [panel, hid] of dynTargets) {
        const btn = panel.querySelector(`[data-help="${hid}"]`);
        assert.ok(btn, `Missing dynamic trigger for ${hid}`);
        bubbleClick(btn);
        assert.equal(helpUI.getActiveHelp()?.id, hid, `Dynamic trigger failed to open ${hid}`);
        bubbleClick(document.getElementById('rm-help-close'));
      }

      // Depth pill tooltip fix (meta.summary, NOT "undefined") + single listener firing under real bubbling
      helpUI.openHelp('atlas.gps.drift');
      const depthBtns = document.querySelectorAll('#rm-help-depth-pills [data-help-depth]');
      assert.equal(depthBtns.length, 3);
      for (const db of depthBtns) {
        const title = db.getAttribute('title');
        assert.ok(title && title !== 'undefined' && title.length > 10, `Invalid depth tooltip: ${title}`);
      }
      let setDepthCalls = 0;
      const origSetDepth = learningPrefs.setDepth;
      learningPrefs.setDepth = (d) => {
        setDepthCalls += 1;
        return origSetDepth(d);
      };
      bubbleClick(depthBtns[0]);
      assert.equal(setDepthCalls, 1, 'Depth pill click must fire exactly once (no duplicate listener)');
      assert.equal(learningPrefs.getState().depth, LEARNING_DEPTHS.BEGINNER);
      learningPrefs.setDepth = origSetDepth;
      helpUI.closeHelp();
    } finally {
      for (const v of Object.values(views)) {
        v.destroy?.();
      }
    }
  });
});
