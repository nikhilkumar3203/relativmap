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

test('Stage 6 Adaptive Storytelling Overlay: Annot toggle, setInsight auto-sync, Clean mode CSS & cleanup across workspaces', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);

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
      assert.equal(adaptive.isStoryVisible(), true);
      const annotBtn = host.querySelector('.rm-tb-btn[data-tb="story"]');
      assert.ok(annotBtn && annotBtn.classList.contains('active'));

      // Setting insight automatically mirrors concise causal annotation onto .rm-story-overlay
      adaptive.setInsight({
        title: 'Jamshedpur vs New York (WGS84)',
        tier: 'WEAK_FIELD_APPROX',
        summary: 'Geodesic 12,186 km · Elevation Δτ = −12.4 ns/day',
        why: 'W0 rotating geoid cancels equatorial centrifugal slowdown.',
      });
      const storyEl = host.querySelector('.rm-story-overlay');
      assert.ok(storyEl);
      assert.notEqual(storyEl.style.display, 'none');
      assert.ok(storyEl.textContent.includes('Jamshedpur vs New York'));
      assert.ok(storyEl.textContent.includes('Geodesic 12,186 km'));

      // Toggling Annot button clears and restores annotation overlay without mutating drawers
      const dock = host.querySelector('.rm-viewport-dock');
      dock.dispatchEvent({ type: 'click', target: annotBtn });
      assert.equal(adaptive.isStoryVisible(), false);
      assert.equal(storyEl.style.display, 'none');

      dock.dispatchEvent({ type: 'click', target: annotBtn });
      assert.equal(adaptive.isStoryVisible(), true);
      assert.notEqual(storyEl.style.display, 'none');

      // Explicit setStory & clearStory API
      adaptive.setStory({ title: 'Solar Terminator', detail: 'Day/night twilight boundary at J2000 UTC', tier: 'EXACT_MODEL' });
      assert.ok(storyEl.textContent.includes('Solar Terminator'));
      adaptive.clearStory();
      assert.equal(storyEl.style.display, 'none');
    } finally {
      adaptive.destroy();
    }

    // Verify mounted workspaces emit live story overlays and clean teardown without throwing
    const mounts = [
      ['atlas', (el, ctx) => mountAtlasView(el, { ...ctx, countriesTopo, onGazetteerChange() {} })],
      ['velocity', mountVelocityView],
      ['gravity', mountGravityView],
      ['observatory', mountObservatoryView],
      ['cosmos', mountCosmosView],
      ['transit', mountTransitView],
    ];
    for (const [name, mountFn] of mounts) {
      const panel = document.createElement('section');
      panel.className = 'workspace-panel active';
      document.body.appendChild(panel);
      const view = mountFn(panel, { engine, inspector, toast, exportDialog: null });
      try {
        const storyOverlay = panel.querySelector('.rm-story-overlay');
        assert.ok(storyOverlay, `${name} must mount .rm-story-overlay inside adaptive dock`);
        assert.ok(panel.querySelector('.rm-tb-btn[data-tb="story"]'), `${name} must expose Annot toggle button`);
      } finally {
        view.destroy();
      }
    }
  });
});

test('Stage 6 User Manual v9 parity: documents 3D Earth, Visual Engine tiers, 3D wells/sky/lattice/corridor, apsis & residual inspector', () => {
  const manualJson = JSON.stringify(MANUAL_CHAPTERS);
  const expectedKeywords = [
    'render/visual-engine.js',
    'earth.webp',
    'earth-clouds.webp',
    'earth-night.webp',
    'Annot',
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
});
