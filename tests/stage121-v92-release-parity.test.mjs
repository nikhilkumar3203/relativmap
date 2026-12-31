import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { validateAssetManifest } from '../core/assets/asset-registry.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 12 RelativMap v9.2.0 release parity, versionCode 90200, manual, SW, CI APK & offline bundle integrity', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '9.2.0');
  assert.equal(semverToVersionCode(pkg.version), 90200);
  assert.equal(MANUAL_VERSION, '9.2.0');

  const html = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes('>v9.2.0<'));

  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v9.2.0-release';"));
  assert.ok(sw.includes('./ATLAS_DATA_ATTRIBUTION.md'));
  assert.ok(sw.includes('./TEXTURE_ATTRIBUTION.md'));
  assert.ok(sw.includes('./core/physics/cosmic-scale-ladder.js'));
  assert.ok(sw.includes('./core/physics/timeflow-missions.js'));
  assert.ok(sw.includes('./core/geo/adaptive-labels.js'));
  assert.ok(sw.includes('./core/geo/atlas-gazetteer-db.js'));
  assert.ok(sw.includes('./core/celestial-index.js'));
  assert.ok(sw.includes('./core/assets/asset-registry.js'));
  assert.ok(sw.includes('./ui/media-card.js'));

  const ci = readFileSync(join(ROOT_DIR, '.github/workflows/build-apk.yml'), 'utf8');
  for (const needle of [
    'assets/public/ATLAS_DATA_ATTRIBUTION.md',
    'assets/public/data/assets-manifest.json',
    'assets/public/data/atlas-countries.json',
    'assets/public/data/atlas-cities.json',
    'assets/public/data/atlas-jharkhand.json',
    'assets/public/core/physics/cosmic-scale-ladder.js',
    'assets/public/core/physics/timeflow-missions.js',
    'assets/public/data/media/earth-hero.webp',
    'assets/public/data/media/bennu-hero.webp',
    'assets/public/data/media/voyager-1-hero.webp',
  ]) {
    const matches = ci.split(needle).length - 1;
    assert.ok(matches >= 2, `Expected "${needle}" verified in BOTH Debug and Release APK steps (got ${matches})`);
  }

  // Verify bundled asset manifest checks out against real disk files and budgets
  const manifest = JSON.parse(readFileSync(join(ROOT_DIR, 'data/assets-manifest.json'), 'utf8'));
  const diskSet = new Set();
  for (const bucket of [manifest.textures, manifest.mediaAssets]) {
    for (const entry of Object.values(bucket || {})) {
      const clean = String(entry.path || '').replace(/^\.\//, '');
      if (existsSync(join(ROOT_DIR, clean))) diskSet.add(clean);
    }
  }
  for (const extra of manifest.bundledExtras || []) {
    const clean = String(extra || '').replace(/^\.\//, '');
    if (existsSync(join(ROOT_DIR, clean))) diskSet.add(clean);
  }
  const report = validateAssetManifest(manifest, { knownFileSet: diskSet, checkDisk: true });
  assert.equal(report.valid, true, `Asset manifest errors: ${report.errors.join('; ')}`);
  assert.equal(report.summary.textureCount, 21);
  assert.equal(report.summary.mediaCount, 46);
  assert.equal(report.summary.totalAssets, 67);

  // Manual mentions v9.2.0 highlights cleanly with no unexpanded template token
  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.equal(manualText.includes('${CACHE_VERSION}'), false, 'Unexpanded template token in manual-content.js');
  assert.ok(manualText.includes('v9.2.0'));
  assert.ok(manualText.includes('90200'));
  assert.ok(manualText.includes('49-Body Library'));
  assert.ok(manualText.includes('Jharkhand Detail'));
  assert.ok(manualText.includes('Cosmic Scale Ladder'));
  assert.ok(manualText.includes('6-Tab Discovery Labs'));
});
