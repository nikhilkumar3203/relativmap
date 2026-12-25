import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createExperimentStateManager } from '../core/interaction-engine.js';
import {
  SANDBOX_CHALLENGE_SPECS,
  listWorkspaceSandboxChallenges,
  createWorkspaceChallengeEngine,
} from '../core/sandbox-challenges.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeInspector(document, engine) {
  const dlg = document.createElement('dialog');
  const t = document.createElement('h2');
  const b = document.createElement('div');
  const c = document.createElement('button');
  dlg.append(t, b, c);
  return createInspectorController(dlg, t, b, c, engine.accuracy);
}

test('Stage 6 Pure Core: ExperimentStateManager history, injected persistence & Backup v2 adaptiveExperiments', () => {
  const mem = new Map();
  const storageAdapter = {
    get: (k) => (mem.has(k) ? mem.get(k) : null),
    set: (k, v) => mem.set(k, String(v)),
  };

  const mgr1 = createExperimentStateManager({
    workspace: 'gravity',
    presets: [{ id: 'p-limb', label: 'Solar Limb', params: { sub: 'eclipse', b: 1.0 } }],
    storageAdapter,
    storageKey: 'test.exp.gravity',
    maxHistory: 5,
  });
  mgr1.applyPreset('p-limb');
  mgr1.saveUserExperiment('Custom Grazing', { b: 1.2 }, { summary: 'test run' });
  mgr1.captureComparison('A', 'Base', { params: { b: 1.0 }, metrics: { defl: { value: 1.75, unit: 'arcsec' } } });
  assert.equal(mgr1.listHistory().length, 3);
  assert.equal(mgr1.listHistory()[0].action, 'compare');

  // Re-instantiate using same pure adapter: saved setups, history & comparison slots restore identically
  const mgr2 = createExperimentStateManager({
    workspace: 'gravity',
    presets: [{ id: 'p-limb', label: 'Solar Limb', params: { sub: 'eclipse', b: 1.0 } }],
    storageAdapter,
    storageKey: 'test.exp.gravity',
  });
  assert.equal(mgr2.listSaved().length, 1);
  assert.equal(mgr2.listSaved()[0].label, 'Custom Grazing');
  assert.equal(mgr2.listHistory().length, 3);
  assert.equal(mgr2.getComparison().slotA.label, 'Base');

  // Backup schema safely preserves adaptiveExperiments without altering zero-skip keys
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const bkJson = serializeWorkspaceBackup({
    appVersion: '7.6.0-alpha.1',
    gazetteerPayload: engine.gazetteer.exportJson(),
    adaptiveExperiments: { gravity: mgr2.serializeState() },
  });
  const parsed = parseWorkspaceBackup(bkJson);
  assert.equal(parsed.adaptiveExperiments.gravity.saved[0].label, 'Custom Grazing');
  assert.equal(parsed.skippedEntries.adaptiveExperiments, undefined);
});

test('Stage 6 Pure Challenges: all 9 Sandbox Inquiries across 8 workspaces verify live physics predictions cleanly', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(SANDBOX_CHALLENGE_SPECS.length, 9);

  const expectedMatches = {
    'grav-bending': 'double',
    'grav-bh-tide': 'smbh',
    'atlas-everest-clock': 'higher-faster',
    'vel-terrell-vs-lorentz': 'rotated-circle',
    'transit-twin-proxima': 'frame-jump',
    'cosmos-da-turnaround': 'peaks',
    'obs-mdwarf-transit': 'much-deeper',
    'tf-1pn-precession': 'prograde',
    'ver-cancellation-trap': 'only-4',
  };

  for (const ws of ['gravity', 'atlas', 'velocity', 'transit', 'cosmos', 'observatory', 'timeflow', 'verify']) {
    const items = listWorkspaceSandboxChallenges(ws);
    assert.ok(items.length >= 1, `Missing sandbox challenge for ${ws}`);
    const chEng = createWorkspaceChallengeEngine(engine, ws);
    for (const item of items) {
      chEng.select(item.id);
      chEng.submitPrediction('wrong-id');
      const wrong = chEng.evaluate({});
      assert.equal(wrong.matched, false);

      chEng.submitPrediction(expectedMatches[item.id]);
      const right = chEng.evaluate({});
      assert.equal(right.matched, true, `Expected hypothesis match for ${item.id}`);
      assert.ok(right.summary.length > 10 && right.explanation.length > 20 && right.equation);
    }
  }
});

test('Stage 6 UI Integration: persistent Named Saved setups, Replay History, Optional Predict Drawer across all 8 views', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);

    // 1. Gravity: name & save custom sandbox experiment, test Replay History & Optional Predict Challenge, verify persistence across remount
    const gPanel1 = document.createElement('section');
    gPanel1.className = 'workspace-panel active';
    document.body.appendChild(gPanel1);
    const gv1 = mountGravityView(gPanel1, { engine, inspector, toast, exportDialog: null });

    try {
      const dock = gPanel1.querySelector('.rm-viewport-dock');
      // Save with custom user label + record history
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="presets"]') });
      const nameInput = dock.querySelector('[data-save-label]');
      assert.ok(nameInput, 'Expected optional experiment name input in Presets drawer');
      nameInput.value = 'Everest Limb Check';
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-save-current]') });
      assert.ok(dock.querySelector('.rm-saved-list').textContent.includes('Everest Limb Check'));
      assert.ok(dock.querySelector('.rm-history-list').textContent.includes('Everest Limb Check'));

      // Replay first history entry
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-history-idx="0"]') });

      // Optional Predict drawer: switch to Black Hole Tides, load setup, pick SMBH hypothesis & evaluate live
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-tb="challenge"]') });
      assert.ok(dock.querySelector('[data-drawer="challenge"] .guide-points'));
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-ch-select="grav-bh-tide"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-ch-setup]') });
      assert.equal(gPanel1.querySelector('#g-panel-spacetime').style.display, 'flex');

      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-ch-hyp="smbh"]') });
      dock.dispatchEvent({ type: 'click', target: dock.querySelector('[data-ch-eval]') });
      const chText = dock.querySelector('[data-drawer="challenge"]').textContent;
      assert.ok(chText.includes('HYPOTHESIS CONFIRMED BY LIVE MODEL') && chText.includes('WHY:'));
    } finally {
      gv1.destroy();
    }

    // Confirm persistence into localStorage survived destroy & hydrates on remount
    assert.ok(localStorage.getItem('relativmap.adaptive.v1.gravity')?.includes('Everest Limb Check'));
    const gPanel2 = document.createElement('section');
    document.body.appendChild(gPanel2);
    const gv2 = mountGravityView(gPanel2, { engine, inspector, toast, exportDialog: null });
    try {
      const dock2 = gPanel2.querySelector('.rm-viewport-dock');
      dock2.dispatchEvent({ type: 'click', target: dock2.querySelector('[data-tb="presets"]') });
      assert.ok(dock2.querySelector('.rm-saved-list').textContent.includes('Everest Limb Check'));
    } finally {
      gv2.destroy();
    }

    // 2. Verify all remaining 7 workspaces expose enabled Predict button on adaptive toolbar & clean destroy
    const countriesTopo = await import('fs').then((fs) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8')));
    const memStore = { get: () => null, set: () => {} };
    const mounts = [
      (el) => mountAtlasView(el, { engine, countriesTopo, inspector, toast, exportDialog: null }),
      (el) => mountVelocityView(el, { engine, inspector, toast, exportDialog: null }),
      (el) => mountObservatoryView(el, { engine, inspector, toast, exportDialog: null }),
      (el) => mountCosmosView(el, { engine, inspector, toast, exportDialog: null }),
      (el) => mountTransitView(el, { engine, inspector, toast, exportDialog: null }),
      (el) => mountTimeflowView(el, { engine, inspector, toast, exportDialog: null, storageAdapter: memStore }),
      (el) => mountVerifyView(el, { engine, inspector, toast, runsStore: null, onGazetteerChange() {}, onRunsChange() {}, onOpenManual() {}, exportDialog: null, deferInitialAudit: true }),
    ];

    for (const mountFn of mounts) {
      const el = document.createElement('section');
      document.body.appendChild(el);
      const handle = mountFn(el);
      try {
        const chBtn = el.querySelector('.rm-viewport-dock [data-tb="challenge"]');
        assert.ok(chBtn, 'Missing Predict button on adaptive toolbar');
        assert.notEqual(chBtn.style.display, 'none', 'Predict button should be enabled on all 8 workspaces');
      } finally {
        handle.destroy();
      }
      assert.equal(el.classList.contains('rm-has-adaptive'), false);
    }
  });
});
