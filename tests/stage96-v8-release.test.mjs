import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { SANDBOX_CHALLENGE_SPECS } from '../core/sandbox-challenges.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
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

test('Stage 7 RelativMap v8.0.0+ release parity: versionCode >= 80000, manual, SW complete precache, CI APK & strict offline purity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.version, /^(8|9)\.\d+\.\d+$/);
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(semverToVersionCode(pkg.version) >= 80000);

  const patchedGradle = patchAndroidBuildGradle('android {\n  defaultConfig {\n    versionCode 70000\n    versionName "7.0.0"\n  }\n}\n', pkg.version);
  assert.equal(patchedGradle.versionCode, semverToVersionCode(pkg.version));
  assert.equal(patchedGradle.versionName, pkg.version);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`), `index.html manual version badge must show v${pkg.version}`);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`const CACHE_VERSION = 'relativmap-v${pkg.version}-release';`), `sw.js must use relativmap-v${pkg.version}-release`);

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

  for (const pureCore of ['core/interaction-engine.js', 'core/sandbox-challenges.js', 'core/workspace-backup.js']) {
    const src = fs.readFileSync(path.join(ROOT, pureCore), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `${pureCore} must remain strictly offline`);
    assert.ok(!/\b(?:window|document|navigator)\./.test(src), `${pureCore} must stay free of browser/DOM globals`);
  }
  const uiAdaptiveSrc = fs.readFileSync(path.join(ROOT, 'ui/adaptive-workspace.js'), 'utf8');
  assert.ok(!/https?:\/\//i.test(uiAdaptiveSrc), 'ui/adaptive-workspace.js must remain strictly offline');
  assert.ok(!uiAdaptiveSrc.includes('navigator.geolocation'), 'ui/adaptive-workspace.js must never access geolocation');

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  for (const rel of [
    'assets/public/core/interaction-engine.js',
    'assets/public/core/sandbox-challenges.js',
    'assets/public/ui/adaptive-workspace.js',
  ]) {
    const count = wf.split(`'${rel}'`).length - 1;
    assert.ok(count >= 2, `build-apk.yml must verify ${rel} in both Debug and Signed Release APK stages (found ${count})`);
  }

  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(Object.keys(engine.constants).length, 51);
  assert.equal(engine.formulas.list().length, 36);
  assert.equal(SANDBOX_CHALLENGE_SPECS.length, 9);

  const report = engine.runBenchmarks();
  assert.equal(report.total, 85);
  assert.equal(report.passedCount, 85);

  const ma = engine.verify.auditModelClassification().value;
  assert.equal(ma.status, 'VERIFIED');
  assert.ok(ma.totalProvenanceModels >= 135);
  assert.equal(ma.anomalies.length, 0);

  const audit = engine.verify.auditAllWorkspaces(engine).value;
  assert.equal(audit.audits.length, 7);
  assert.ok(audit.audits.some((a) => a.workspace === 'timeflow'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Sticky Adaptive Viewport', 'Predict drawer', 'Recent Experiment History', '80000', 'UNVERIFIED']) {
    assert.ok(manualText.includes(term), `User Manual missing v8.0.0 term: ${term}`);
  }
});

test('Stage 7 Cross-Workspace Integration, Persistence, Backup Restore & Teardown across all 8 views', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ window, document, localStorage }) => {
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

    const mounted = specs.map(([name, mountFn]) => {
      const panel = document.createElement('section');
      panel.className = 'workspace-panel active';
      document.body.appendChild(panel);
      return { name, panel, handle: mountFn(panel) };
    });

    try {
      for (const { name, panel, handle } of mounted) {
        assert.ok(panel.classList.contains('rm-has-adaptive'), `${name} missing rm-has-adaptive`);
        assert.ok(panel.querySelector('.rm-adaptive-shell'), `${name} missing .rm-adaptive-shell`);
        assert.ok(panel.querySelector('.rm-viewport-dock'), `${name} missing .rm-viewport-dock`);
        handle.onShow?.();
        handle.onHide?.();
      }

      // Cross-workspace ExperimentBus publishes typed intent channels cleanly
      engine.bus.publish({
        activeWorkspace: 'gravity',
        altA_m: 8848.86,
        altB_m: 0,
        gravityIntent: {
          seq: 1,
          sourceWorkspace: 'atlas',
          targetSub: 'ladder',
          altitudePair: { altA_m: 8848.86, altB_m: 0 },
        },
      });
      const busSnap = engine.bus.getSnapshot();
      assert.equal(busSnap.gravityIntent.sourceWorkspace, 'atlas');
      assert.equal(busSnap.gravityIntent.altitudePair.altA_m, 8848.86);

      // End-to-end save -> export -> wipe -> restore -> relativmap-backup-restored hydration
      const grav = mounted.find((m) => m.name === 'gravity');
      const gravDock = grav.panel.querySelector('.rm-viewport-dock');
      gravDock.dispatchEvent({ type: 'click', target: gravDock.querySelector('[data-tb="presets"]') });
      gravDock.querySelector('[data-save-label]').value = 'v8.0 Release Probe';
      gravDock.dispatchEvent({ type: 'click', target: gravDock.querySelector('[data-save-current]') });

      const rawSaved = localStorage.getItem('relativmap.adaptive.v1.gravity');
      assert.ok(rawSaved && rawSaved.includes('v8.0 Release Probe'));
      const backupJson = serializeWorkspaceBackup({
        appVersion: '8.0.0',
        adaptiveExperiments: { gravity: JSON.parse(rawSaved) },
      });

      localStorage.removeItem('relativmap.adaptive.v1.gravity');
      const restored = parseWorkspaceBackup(backupJson);
      assert.equal(restored.adaptiveExperiments.gravity.saved[0].label, 'v8.0 Release Probe');
      localStorage.setItem('relativmap.adaptive.v1.gravity', JSON.stringify(restored.adaptiveExperiments.gravity));

      if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('relativmap-backup-restored'));
        assert.ok(gravDock.querySelector('.rm-saved-list').textContent.includes('v8.0 Release Probe'));
      }
    } finally {
      for (const { panel, handle } of mounted) {
        handle.destroy?.();
        assert.equal(panel.classList.contains('rm-has-adaptive'), false);
      }
    }
  });
});

test('Stage 7 Documentation & UNVERIFIED hardware telemetry discipline across v8.0.0 reports', () => {
  const relDoc = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  for (const doc of [relDoc, readme]) {
    assert.ok(doc.includes('v8.0.0') && doc.includes('80000'));
    assert.ok(doc.includes('v7.0.0') && doc.includes('70000') && doc.includes('UNVERIFIED'));
    assert.ok(doc.includes('v6.6.0') && doc.includes('60600'));
  }

  for (const docFile of [
    'docs/RELATIVMAP_V8_INTERACTION_ARCHITECTURE.md',
    'docs/RELATIVMAP_V8_TEST_MATRIX.md',
    'docs/RELATIVMAP_V8_RELEASE_REPORT.md',
  ]) {
    const abs = path.join(ROOT, docFile);
    assert.ok(fs.existsSync(abs), `Missing required documentation deliverable: ${docFile}`);
    const body = fs.readFileSync(abs, 'utf8');
    assert.ok(body.includes('8.0.0') && body.includes('80000'), `${docFile} must document v8.0.0 / 80000`);
    if (docFile !== 'docs/RELATIVMAP_V8_INTERACTION_ARCHITECTURE.md') {
      assert.ok(body.includes('UNVERIFIED'), `${docFile} must mark physical Android Realme 12x runtime UNVERIFIED`);
    }
  }
});
