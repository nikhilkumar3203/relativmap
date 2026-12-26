import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode, patchAndroidBuildGradle } from '../tools/configure-android-release.mjs';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { createGlobeRenderer } from '../render/globe-canvas.js';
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

test('Stage 7 RelativMap v9 release lineage parity: monotonic versionCode >= 90001, manual, SW complete precache, CSS HUD & CI APK assets', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(semverToVersionCode(pkg.version) >= 90001);

  const patchedGradle = patchAndroidBuildGradle(
    'android {\n  defaultConfig {\n    versionCode 90000\n    versionName "9.0.0"\n  }\n}\n',
    pkg.version,
  );
  assert.equal(patchedGradle.versionCode, semverToVersionCode(pkg.version));
  assert.equal(patchedGradle.versionName, pkg.version);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`), `index.html manual badge must display v${pkg.version}`);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`const CACHE_VERSION = 'relativmap-v${pkg.version}-release';`));

  const layoutCss = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(layoutCss.includes('.canvas-overlay-bl'), 'css/layout.css must define .canvas-overlay-bl for Atlas coordinate HUD');
  assert.ok(!layoutCss.includes('.rm-story-overlay'), 'css/layout.css must remove dead .rm-story-overlay rules');

  const missingSw = [];
  for (const dir of ['core', 'render', 'ui', 'workers']) {
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const rel = path.posix.join(d, ent.name);
        if (ent.isDirectory()) walk(rel);
        else if (ent.name.endsWith('.js') && ent.name !== 'data-node.js') {
          if (!sw.includes(`'./${rel}'`)) missingSw.push(`./${rel}`);
        }
      }
    };
    walk(dir);
  }
  assert.deepEqual(missingSw, [], `Unprecached runtime modules in sw.js: ${missingSw.join(', ')}`);

  for (const mod of ['render/visual-engine.js', 'render/atlas-webgl.js']) {
    const src = fs.readFileSync(path.join(ROOT, mod), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `${mod} must remain strictly offline`);
    assert.ok(!src.includes('navigator.geolocation'), `${mod} must never access geolocation`);
  }

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  for (const rel of [
    'assets/public/render/visual-engine.js',
    'assets/public/render/atlas-webgl.js',
    'assets/public/ui/adaptive-workspace.js',
  ]) {
    const count = wf.split(`'${rel}'`).length - 1;
    assert.ok(count >= 2, `build-apk.yml must check ${rel} in Debug & Release APK steps (found ${count})`);
  }

  const engine = createRelativEngine(loadDataBundleFromDisk());
  const rep = engine.runBenchmarks();
  assert.equal(rep.total, 85);
  assert.equal(rep.passedCount, 85);

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const kw of ['90001', 'earth.webp', 'render/visual-engine.js', 'Unobstructed Canvas', 'UNVERIFIED']) {
    assert.ok(manualText.includes(kw), `Manual missing v9.0.1 keyword: ${kw}`);
  }
});

test('Stage 7 RelativMap v9.0.1 8-workspace visual & adaptive lifecycle parity (mount/show/hide/no-story-overlay/3D-orbit-pan/destroy)', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };

    const specs = [
      ['atlas', (el) => mountAtlasView(el, { engine, countriesTopo, inspector, toast, onGazetteerChange() {}, exportDialog: null })],
      ['velocity', (el) => mountVelocityView(el, { engine, inspector, toast, exportDialog: null })],
      ['gravity', (el) => mountGravityView(el, { engine, inspector, toast, exportDialog: null })],
      ['observatory', (el) => mountObservatoryView(el, { engine, inspector, toast, exportDialog: null })],
      ['cosmos', (el) => mountCosmosView(el, { engine, inspector, toast, exportDialog: null })],
      ['transit', (el) => mountTransitView(el, { engine, inspector, toast, exportDialog: null })],
      ['timeflow', (el) => mountTimeflowView(el, { engine, inspector, toast, exportDialog: null, storageAdapter: memStore })],
      ['verify', (el) => mountVerifyView(el, { engine, inspector, toast, runsStore: null, storageAdapter: memStore, onGazetteerChange() {}, onRunsChange() {}, onOpenManual() {}, exportDialog: null, deferInitialAudit: true })],
    ];

    const mounted = specs.map(([name, fn]) => {
      const panel = document.createElement('section');
      panel.className = 'workspace-panel active';
      document.body.appendChild(panel);
      return { name, panel, handle: fn(panel) };
    });

    try {
      for (const { name, panel, handle } of mounted) {
        assert.ok(panel.classList.contains('rm-has-adaptive'), `${name} missing .rm-has-adaptive`);
        assert.equal(panel.querySelector('.rm-story-overlay'), null, `${name} must not mount blocking .rm-story-overlay`);
        assert.equal(panel.querySelector('.rm-tb-btn[data-tb="story"]'), null, `${name} must not mount Annot button`);
        handle.onShow?.();
        handle.onHide?.();
      }

      // Active 3D Orbit stages must not lock vertical touch dragging with .pan-y-stage
      const velOptStage = mounted.find((m) => m.name === 'velocity').panel.querySelector('#vel-opt-stage');
      assert.ok(velOptStage && !velOptStage.classList.contains('pan-y-stage'), 'Velocity 3D Terrell cube must allow vertical pitch drag');
      const cosStage = mounted.find((m) => m.name === 'cosmos').panel.querySelector('#cos-viewport-stage-wrap .canvas-stage');
      assert.ok(cosStage && !cosStage.classList.contains('pan-y-stage'), 'Cosmos 3D Expansion lattice must allow vertical pitch drag');

      // createGlobeRenderer.focusOn(lon, lat, null) must not throw TypeError in 2D projection modes
      const g2Canvas = document.createElement('canvas');
      const g2 = createGlobeRenderer(g2Canvas, { type: 'FeatureCollection', features: [] });
      try {
        assert.doesNotThrow(() => g2.focusOn(-74.006, 40.7128, null));
      } finally {
        g2.destroy();
      }
    } finally {
      for (const { panel, handle } of mounted) {
        handle.destroy?.();
        assert.equal(panel.classList.contains('rm-has-adaptive'), false);
      }
    }
  });
});

test('Stage 7 RelativMap v9.0.1 documentation deliverables & UNVERIFIED hardware honesty audit', () => {
  const relDoc = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  for (const doc of [relDoc, readme]) {
    assert.ok(doc.includes('v9.0.1') && doc.includes('90001'));
    assert.ok(doc.includes('v9.0.0') && doc.includes('90000'));
    assert.ok(doc.includes('v8.0.0') && doc.includes('80000') && doc.includes('UNVERIFIED'));
  }

  for (const docFile of [
    'docs/RELATIVMAP_V9_VISUAL_ENGINE.md',
    'docs/RELATIVMAP_V9_ASSET_ATTRIBUTION.md',
    'docs/RELATIVMAP_V9_TEST_MATRIX.md',
    'docs/RELATIVMAP_V9_RELEASE_REPORT.md',
  ]) {
    const abs = path.join(ROOT, docFile);
    assert.ok(fs.existsSync(abs), `Missing required v9 doc: ${docFile}`);
    const body = fs.readFileSync(abs, 'utf8');
    assert.ok(body.includes('9.0.0'), `${docFile} must mention 9.0.0`);
    if (docFile !== 'docs/RELATIVMAP_V9_ASSET_ATTRIBUTION.md') {
      assert.ok(body.includes('UNVERIFIED'), `${docFile} must mark physical Android Realme 12x runtime UNVERIFIED`);
    }
  }
});
