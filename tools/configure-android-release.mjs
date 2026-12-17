/**
 * Synchronizes Android Gradle versionCode and versionName with package.json semver
 * so future signed Release APKs always upgrade cleanly in place on Android devices.
 *
 * Mapping: MAJOR.MINOR.PATCH -> MAJOR * 10000 + MINOR * 100 + PATCH (e.g., 1.3.1 -> 10301).
 * Usage: node tools/configure-android-release.mjs [gradlePath] [packageJsonPath]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function semverToVersionCode(versionStr) {
  const m = String(versionStr || '').trim().match(/^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/);
  if (!m) {
    throw new Error(`Invalid semver version string: "${String(versionStr)}"`);
  }
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (minor >= 100 || patch >= 100) {
    throw new Error(`MINOR and PATCH must be < 100 for monotonic 10000/100 packing (received ${versionStr})`);
  }
  return major * 10000 + minor * 100 + patch;
}

export function patchAndroidBuildGradle(gradleSrc, versionStr) {
  const code = semverToVersionCode(versionStr);
  let codeMatches = 0;
  let nameMatches = 0;

  let next = gradleSrc.replace(/^(\s*versionCode\s+)\d+(\b.*)$/gm, (_, pre, post) => {
    codeMatches += 1;
    return `${pre}${code}${post}`;
  });
  next = next.replace(/^(\s*versionName\s+)["'][^"']*["'](.*)$/gm, (_, pre, post) => {
    nameMatches += 1;
    return `${pre}"${String(versionStr).trim()}"${post}`;
  });

  if (codeMatches !== 1 || nameMatches !== 1) {
    throw new Error(
      `Expected exactly 1 versionCode and 1 versionName in build.gradle (matched versionCode=${codeMatches}, versionName=${nameMatches})`,
    );
  }
  return { gradleSrc: next, versionCode: code, versionName: String(versionStr).trim() };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const gradlePath = path.resolve(process.argv[2] ?? path.join(ROOT, 'android/app/build.gradle'));
  const pkgPath = path.resolve(process.argv[3] ?? path.join(ROOT, 'package.json'));
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const src = fs.readFileSync(gradlePath, 'utf8');
  const res = patchAndroidBuildGradle(src, pkg.version);
  fs.writeFileSync(gradlePath, res.gradleSrc, 'utf8');
  console.log(`Configured Android build: versionName=${res.versionName}, versionCode=${res.versionCode}`);
}
