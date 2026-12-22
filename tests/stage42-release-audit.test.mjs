import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { semverToVersionCode, patchAndroidBuildGradle } from '../tools/configure-android-release.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5.1-6 Android WebView hardening, safe-area CSS, Capacitor CI checks & release parity', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50100, `Expected >= 5.1.0, got ${pkg.version}`);
  assert.ok(semverToVersionCode(pkg.version) >= 50100, 'Android versionCode must stay monotonic >= 50100');

  const patched = patchAndroidBuildGradle(
    'defaultConfig {\n  versionCode 50000\n  versionName "5.0.0"\n}\n',
    pkg.version,
  );
  assert.equal(patched.versionCode, semverToVersionCode(pkg.version));
  assert.equal(patched.versionName, pkg.version);

  // Android WebView touch-callout / user-select / top safe-area CSS guards
  const css = readFileSync(join(ROOT_DIR, 'css', 'layout.css'), 'utf8');
  assert.ok(css.includes('env(safe-area-inset-top'), '.topbar must respect Android punch-hole/status-bar top safe area');
  assert.ok(css.includes('env(safe-area-inset-bottom'), '.tabbar must respect bottom gesture navigation bar');
  assert.ok(css.includes('-webkit-touch-callout: none'), '.canvas-stage must suppress WebView long-press callout');
  assert.ok(css.includes('-webkit-user-select: none'), '.canvas-stage must suppress WebView text selection during pinch');
  assert.ok(css.includes('touch-action: none'), '.canvas-stage must lock multi-touch gestures onto the canvas');

  // GitHub Actions APK CI verifies plugins & TIMEFLOW 5.1 textures/attribution/worker assets
  const apkYml = readFileSync(join(ROOT_DIR, '.github', 'workflows', 'build-apk.yml'), 'utf8');
  assert.ok(apkYml.includes('node tools/verify-cli.mjs'), 'APK workflow runs scientific benchmark verification CLI');
  assert.ok(apkYml.includes('assets/public/data/textures/manifest.json'), 'APK workflow verifies WebP texture manifest inside built APK');
  assert.ok(apkYml.includes('assets/public/TEXTURE_ATTRIBUTION.md'), 'APK workflow verifies TEXTURE_ATTRIBUTION.md inside built APK');
  assert.ok(apkYml.includes('assets/public/workers/timeflow-worker.js'), 'APK workflow verifies N-body Web Worker inside built APK');

  // Cross-file version & User Manual honesty check
  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  const idx = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  const readme = readFileSync(join(ROOT_DIR, 'README.md'), 'utf8');
  const release = readFileSync(join(ROOT_DIR, 'RELEASE.md'), 'utf8');
  const manual = readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8');

  assert.ok(sw.includes(`relativmap-v${pkg.version.replace(/\./g, '.')}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`), `sw.js CACHE_VERSION synced to v${pkg.version}`);
  assert.ok(sw.includes('TEXTURE_ATTRIBUTION.md'), 'sw.js stages & precaches CC BY 4.0 TEXTURE_ATTRIBUTION.md');
  assert.ok(existsSync(join(ROOT_DIR, 'TEXTURE_ATTRIBUTION.md')), 'TEXTURE_ATTRIBUTION.md exists at root');
  assert.ok(idx.includes(`v${pkg.version}`), `index.html badge synced to v${pkg.version}`);
  assert.ok(readme.includes(`v${pkg.version}`), `README.md synced to v${pkg.version}`);
  assert.ok(release.includes('v5.1.0'), 'RELEASE.md documents v5.1.0');
  assert.ok(manual.includes(`MANUAL_VERSION = '${pkg.version}'`), `MANUAL_VERSION synced to ${pkg.version}`);
  assert.equal(manual.includes('Smooth Without WebGL'), false, 'Stale pre-WebGL manual heading must be replaced');
  assert.ok(manual.includes('Hybrid WebGL 2/1 + Adaptive Performance Tier'), 'Manual documents WebGL + mobile adaptive tiering');
  assert.ok(manual.includes('50100'), 'Manual documents v5.1.0 versionCode 50100');
});
