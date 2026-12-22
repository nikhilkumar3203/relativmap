import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchAndroidBuildGradle, semverToVersionCode } from '../tools/configure-android-release.mjs';
import { MANUAL_VERSION } from '../ui/manual-content.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('semverToVersionCode produces strictly increasing Android versionCodes', () => {
  const c1 = semverToVersionCode('1.3.0');
  const c2 = semverToVersionCode('1.3.1');
  const c3 = semverToVersionCode('1.4.0');
  const c4 = semverToVersionCode('2.0.0');
  assert.equal(c1, 10300);
  assert.equal(c2, 10301);
  assert.equal(c3, 10400);
  assert.equal(c4, 20000);
  assert.ok(c1 < c2 && c2 < c3 && c3 < c4);

  assert.throws(() => semverToVersionCode('bad-version'));
  assert.throws(() => semverToVersionCode('1.100.0'));
});

test('patchAndroidBuildGradle updates versionCode and versionName cleanly', () => {
  const sampleGradle = `
android {
    defaultConfig {
        applicationId "io.relativmap.app"
        minSdkVersion 22
        targetSdkVersion 34
        versionCode 1
        versionName "1.0"
    }
}
`;
  const out = patchAndroidBuildGradle(sampleGradle, '1.3.1');
  assert.equal(out.versionCode, 10301);
  assert.equal(out.versionName, '1.3.1');
  assert.ok(out.gradleSrc.includes('versionCode 10301'));
  assert.ok(out.gradleSrc.includes('versionName "1.3.1"'));
  assert.throws(() => patchAndroidBuildGradle('android {}', '1.3.1'));
});

test('signing CI wiring, version parity, and SW cache bump', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/, 'sw.js CACHE_VERSION invalid');

  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  assert.ok(yml.includes('tools/configure-android-release.mjs'), 'Missing configure-android-release step in build-apk.yml');
  assert.ok(yml.includes('apksigner') && yml.includes('verify --print-certs'), 'Missing apksigner verification in build-apk.yml');
  assert.ok(yml.includes('if: always()'), 'Missing always() cleanup for temporary keystore in build-apk.yml');
  assert.ok(yml.includes('ANDROID_KEYSTORE_BASE64'));
  assert.ok(yml.includes('ANDROID_KEYSTORE_PASS'));
  assert.ok(yml.includes('ANDROID_KEY_ALIAS'));
  assert.ok(yml.includes('ANDROID_KEY_PASS'));
});
