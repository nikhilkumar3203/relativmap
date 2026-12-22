import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { semverToVersionCode, patchAndroidBuildGradle } from '../tools/configure-android-release.mjs';
import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

const STAGE_52_FILES = [
  'data/timeflow-profiles.json',
  'core/physics/timeflow-profiles.js',
  'core/physics/timeflow-discovery.js',
  'ui/timeflow-context-menu.js',
  'ui/timeflow-info-dialog.js',
  'ui/timeflow-compare-dialog.js',
  'ui/timeflow-explorer.js',
  'ui/timeflow-discovery-dialog.js',
];

test('Stage 5.2-8 final release v5.2.0+ audit: version parity, monotonic Android versionCode >= 50200, SW precache, zero external URLs & APK CI checks', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const code = semverToVersionCode(pkg.version);
  assert.ok(code >= 50200, `Expected versionCode >= 50200, got ${code} (${pkg.version})`);
  assert.equal(MANUAL_VERSION, pkg.version);

  const patched = patchAndroidBuildGradle(
    'defaultConfig {\n  versionCode 50100\n  versionName "5.1.0"\n}\n',
    pkg.version,
  );
  assert.equal(patched.versionCode, code);
  assert.equal(patched.versionName, pkg.version);

  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version.replace(/\./g, '.')}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`), `sw.js CACHE_VERSION synced to v${pkg.version}`);

  for (const rel of STAGE_52_FILES) {
    const abs = join(ROOT_DIR, rel);
    assert.equal(existsSync(abs), true, `Missing required file ${rel}`);
    assert.ok(sw.includes(`./${rel}`), `sw.js PRECACHE_ASSETS must include ./${rel}`);
    const content = readFileSync(abs, 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must contain zero external URLs`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must never use navigator.geolocation`);
  }

  for (const coreRel of ['core/physics/timeflow-profiles.js', 'core/physics/timeflow-discovery.js']) {
    const coreTxt = readFileSync(join(ROOT_DIR, coreRel), 'utf8');
    for (const banned of ['window', 'document', 'localStorage', 'navigator', 'node:fs', 'fetch(']) {
      assert.ok(!coreTxt.includes(banned), `${coreRel} must stay strictly free of DOM/Node global "${banned}"`);
    }
  }

  // Responsive WebView CSS guards & cross-file documentation sync
  const css = readFileSync(join(ROOT_DIR, 'css', 'layout.css'), 'utf8');
  assert.ok(css.includes('.tf-tour-hud') && css.includes('-webkit-touch-callout: none'));
  const idx = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  const readme = readFileSync(join(ROOT_DIR, 'README.md'), 'utf8');
  const release = readFileSync(join(ROOT_DIR, 'RELEASE.md'), 'utf8');
  const apkYml = readFileSync(join(ROOT_DIR, '.github', 'workflows', 'build-apk.yml'), 'utf8');

  assert.ok(idx.includes(`v${pkg.version}`));
  assert.ok(readme.includes(`v${pkg.version}`) && readme.includes(String(code)));
  assert.ok(release.includes('v5.2.0') && release.includes('50200') && release.includes(`v${pkg.version}`));
  assert.ok(apkYml.includes('assets/public/data/timeflow-profiles.json'));
  assert.ok(apkYml.includes('assets/public/ui/timeflow-discovery-dialog.js'));

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  assert.ok(tfChapter && tfChapter.sections.some((s) => s.items.some((i) => i.term.includes('Guided Cosmic Tours'))));
  assert.ok(tfChapter.sections.some((s) => s.items.some((i) => i.term.includes('Object Comparison Lab'))));
  assert.ok(tfChapter.sections.some((s) => s.items.some((i) => i.term.includes('Object Information Centre'))));
});

test('Stage 5.2-8 end-to-end TIMEFLOW 5.2 observatory journey in mock-dom', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();

      // 1. Search "titan" -> pick chip -> Track + Zoom In to Saturn's moon -> Switch host via Context Menu
      const searchIn = tfEl.querySelector('#tf-search-input');
      searchIn.value = 'titan';
      searchIn.dispatchEvent({ type: 'input' });
      tfEl.querySelector('[data-tfexplorepick="titan"]').click();
      assert.equal(view.getCameraState().focusId, 'titan');
      assert.equal(view.isTrackingObject(), true);

      // 2. Context Menu -> Information -> Check Tab 4 Structure -> Launch Compare -> Check Swap -> Launch Grand Tour
      view.openObjectMenu({ bodyId: 'titan', candidates: [{ id: 'titan', name: 'Titan' }], x: 140, y: 140, stageWidth: 360, stageHeight: 480 });
      tfEl.querySelector('#tf-context-menu [data-tfctx-action="info"]').click();
      assert.equal(view.getInfoDialogState().activeBodyId, 'titan');
      document.getElementById('tf-info-dialog').querySelector('[data-tfinfotab="structure"]').click();
      assert.ok(document.getElementById('tf-info-body').textContent.includes('N2'));
      document.getElementById('tf-info-compare-btn').click();
      assert.equal(view.getCompareDialogState().isOpen, true);
      document.getElementById('tf-cmp-close-btn').click();

      tfEl.querySelector('#tf-open-tours-btn').click();
      document.getElementById('tf-discovery-dialog').querySelector('[data-tfstart-tour="grand-solar-tour"]').click();
      assert.equal(view.getCameraState().focusId, 'sun');
      tfEl.querySelector('#tf-tour-next').click();
      assert.equal(view.getCameraState().focusId, 'mercury');
      tfEl.querySelector('#tf-tour-exit').click();
      assert.equal(view.getDiscoveryState().activeTourId, null);
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
