import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAdaptiveWorkspace } from '../ui/adaptive-workspace.js';
import { MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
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

test('Stage 6 / v9.0.1 Unobstructed Adaptive Viewports: zero .rm-story-overlay, zero Annot toggle, safe stub compat & Insight preservation', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };

    const host = document.createElement('section');
    const vp = document.createElement('div');
    const ctrls = document.createElement('div');
    document.body.appendChild(host);

    const adaptive = mountAdaptiveWorkspace(host, {
      workspace: 'atlas',
      title: 'Atlas',
      viewportEl: vp,
      controlsEl: ctrls,
    });

    try {
      assert.equal(adaptive.isStoryVisible(), false);
      assert.equal(host.querySelector('.rm-tb-btn[data-tb="story"]'), null, 'Annot toggle button must be removed');
      assert.equal(host.querySelector('.rm-story-overlay'), null, 'Floating .rm-story-overlay must never block canvas');

      // Setting insight updates drawer safely without mounting any floating overlay on viewport
      adaptive.setInsight({
        title: 'Jamshedpur vs New York (WGS84)',
        tier: 'WEAK_FIELD_APPROX',
        summary: 'Geodesic 12,186 km · Elevation Δτ = −12.4 ns/day',
        why: 'W0 rotating geoid cancels equatorial centrifugal slowdown.',
      });
      assert.equal(host.querySelector('.rm-story-overlay'), null);
      assert.equal(adaptive.isStoryVisible(), false);
      assert.ok(host.querySelector('.rm-insight-drawer')?.textContent.includes('Jamshedpur vs New York'));

      // Legacy setStory / clearStory / setStoryVisible remain harmless no-op stubs
      adaptive.setStoryVisible(true);
      adaptive.setStory({ title: 'Solar Terminator', detail: 'Day/night twilight boundary at J2000 UTC', tier: 'EXACT_MODEL' });
      adaptive.clearStory();
      assert.equal(host.querySelector('.rm-story-overlay'), null);
      assert.equal(adaptive.isStoryVisible(), false);
    } finally {
      adaptive.destroy();
    }

    // Verify all 8 mounted workspaces keep viewports unobstructed without .rm-story-overlay or Annot button
    const mounts = [
      ['atlas', (el, ctx) => mountAtlasView(el, { ...ctx, countriesTopo, onGazetteerChange() {} })],
      ['velocity', mountVelocityView],
      ['gravity', mountGravityView],
      ['observatory', mountObservatoryView],
      ['cosmos', mountCosmosView],
      ['transit', mountTransitView],
      ['timeflow', (el, ctx) => mountTimeflowView(el, { ...ctx, storageAdapter: memStore })],
      ['verify', (el, ctx) => mountVerifyView(el, { ...ctx, runsStore: null, storageAdapter: memStore, onGazetteerChange() {}, onRunsChange() {}, onOpenManual() {}, deferInitialAudit: true })],
    ];
    for (const [name, mountFn] of mounts) {
      const panel = document.createElement('section');
      panel.className = 'workspace-panel active';
      document.body.appendChild(panel);
      const view = mountFn(panel, { engine, inspector, toast, exportDialog: null });
      try {
        assert.equal(panel.querySelector('.rm-story-overlay'), null, `${name} must NOT mount .rm-story-overlay`);
        assert.equal(panel.querySelector('.rm-tb-btn[data-tb="story"]'), null, `${name} must NOT expose Annot button`);
      } finally {
        view.destroy();
      }
    }
  });
});

test('Stage 6 User Manual v9.0.1 parity: documents unobstructed viewports, 3D Earth, Visual Engine tiers, 3D wells/sky/lattice/corridor, apsis & residual inspector', () => {
  const manualJson = JSON.stringify(MANUAL_CHAPTERS);
  const expectedKeywords = [
    'render/visual-engine.js',
    'earth.webp',
    'earth-clouds.webp',
    'earth-night.webp',
    'Unobstructed Canvas',
    'Terrell–Penrose',
    '3D Well (L5)',
    '3D Flight Corridor',
    'VISUAL CAMERA ≠ SPACECRAFT PROPULSION',
    '3D ICRS',
    '3D Parallax (pc)',
    'Perihelion (q) and Aphelion (Q)',
    'Benchmark Residual',
    '8 bottom tabs',
    '85 Checks',
  ];
  for (const kw of expectedKeywords) {
    assert.ok(manualJson.includes(kw), `Manual must document "${kw}"`);
  }
  assert.ok(!manualJson.includes('toggle Annot') && !manualJson.includes('Annot callouts'), 'Manual must not advertise removed Annot overlay');
});
