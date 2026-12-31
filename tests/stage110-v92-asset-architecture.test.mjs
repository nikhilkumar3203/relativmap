import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadAssetsManifestFromDisk } from '../core/data-node.js';
import {
  ASSET_TIERS,
  MEDIA_KINDS,
  VRAM_BUDGET_BYTES,
  estimateTextureVramBytes,
  selectBestAssetVariant,
  createMediaFallbackSpec,
  validateAssetManifest,
  createAssetRegistry,
} from '../core/assets/asset-registry.js';
import { createTextureManager } from '../render/texture-manager.js';
import { GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { renderMediaFrameHtml, attachMediaFallbacks } from '../ui/media-card.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function collectDiskFiles(rootDir) {
  const set = new Set();
  for (const sub of ['data', 'core', 'render', 'ui', 'css', 'vendor', 'icons', 'workers']) {
    const abs = path.join(rootDir, sub);
    if (!fs.existsSync(abs)) continue;
    const walk = (d) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, ent.name);
        if (ent.isDirectory()) walk(full);
        else set.add(path.relative(rootDir, full).replace(/\\/g, '/'));
      }
    };
    walk(abs);
  }
  return set;
}

test('Stage 1A: data/assets-manifest.json validates all bundled WebP textures & media, disk byte counts, licenses & budgets', () => {
  const manifest = loadAssetsManifestFromDisk();
  const known = collectDiskFiles(ROOT);
  const res = validateAssetManifest(manifest, { knownFileSet: known, checkDisk: true });
  assert.equal(res.valid, true, `Manifest validation errors: ${res.errors.join('; ')}`);
  assert.equal(res.summary.textureCount, 21);
  assert.equal(res.summary.mediaCount, 46);
  assert.ok(res.summary.eagerBytes > 700 * 1024 && res.summary.eagerBytes < 8 * 1024 * 1024);
  assert.ok(res.summary.lazyBytes > 1 * 1024 * 1024 && res.summary.lazyBytes < 45 * 1024 * 1024);

  for (const [id, tex] of Object.entries(manifest.textures)) {
    const diskBytes = fs.statSync(path.join(ROOT, tex.path)).size;
    assert.equal(tex.bytes, diskBytes, `Byte mismatch for ${id}`);
  }

  const reg = createAssetRegistry(manifest);
  const earthVis = reg.getPrimaryVisualForObject('earth');
  assert.equal(earthVis.isFallback, false);
  assert.equal(earthVis.asset.mediaKind, MEDIA_KINDS.SCIENTIFIC_MOSAIC);

  const moonVis = reg.getPrimaryVisualForObject('moon');
  assert.equal(moonVis.asset.license, 'U.S. Public Domain');

  const haumeaVis = reg.getPrimaryVisualForObject('haumea', { name: 'Haumea', category: 'dwarf-planet' });
  assert.equal(haumeaVis.isFallback, true);
  assert.equal(haumeaVis.mediaKind, MEDIA_KINDS.ILLUSTRATION);
  const lazyPaths = reg.getLazyBundledPaths();
  assert.ok(lazyPaths.includes('data/countries-50m.json'));
  assert.equal(lazyPaths.filter((p) => p.startsWith('data/media/')).length, 46);
});

test('Stage 1B: validateAssetManifest catches missing files, external paths, bad mediaKind, missing licenses & budget overruns', () => {
  const bad = {
    budgets: { corePrecacheTargetBytes: 500, bundledMediaTargetBytes: 1000 },
    bundledExtras: ['data/missing-extra.json'],
    textures: {
      t1: { id: 't1', path: 'https://example.com/a.webp', mediaKind: 'FAKE', width: 128, height: 64, bytes: 800, cachePolicy: 'eager', license: '', attribution: '' },
    },
    mediaAssets: {
      t1: { id: 't1', path: 'data/media/missing.webp', mediaKind: 'REAL_PHOTO', width: 0, height: 100, bytes: 1200, cachePolicy: 'lazy', license: 'PD', attribution: 'NASA' },
    },
  };
  const r = validateAssetManifest(bad, { knownFileSet: new Set(), checkDisk: true });
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('Duplicate asset id')));
  assert.ok(r.errors.some((e) => e.includes('relative local offline path')));
  assert.ok(r.errors.some((e) => e.includes('invalid mediaKind')));
  assert.ok(r.errors.some((e) => e.includes('missing explicit license')));
  assert.ok(r.errors.some((e) => e.includes('corePrecacheTargetBytes')));
  assert.ok(r.errors.some((e) => e.includes('bundledMediaTargetBytes')));
  assert.ok(r.errors.some((e) => e.includes('missing file')));
});

test('Stage 1C: resolution-tier selector, VRAM byte estimation & byte-budget LRU eviction in texture-manager.js', () => {
  assert.equal(estimateTextureVramBytes(512, 8, { hasMipmaps: false }), 512 * 8 * 4);
  const vram2k = estimateTextureVramBytes(2048, 1024, { hasMipmaps: true });
  assert.ok(vram2k > 10 * 1024 * 1024 && vram2k < 11 * 1024 * 1024); // ~10.67 MiB (11.18 MB decimal)

  const variants = [
    { path: 'a-256.webp', width: 256, height: 128 },
    { path: 'a-512.webp', width: 512, height: 256 },
    { path: 'a-1024.webp', width: 1024, height: 512 },
  ];
  assert.equal(selectBestAssetVariant(variants, { tier: ASSET_TIERS.PERFORMANCE, viewportPx: 400 }).path, 'a-256.webp');
  assert.equal(selectBestAssetVariant(variants, { tier: ASSET_TIERS.BALANCED, viewportPx: 300 }).path, 'a-512.webp');
  assert.equal(selectBestAssetVariant(variants, { tier: ASSET_TIERS.HIGH, viewportPx: 450 }).path, 'a-1024.webp');

  // Force tight 15 MB VRAM budget so uploading two 2048x1024 maps (~11.2 MB each) evicts the oldest
  let deleted = 0;
  let texSeq = 1;
  const mockGl = {
    TEXTURE_2D: 3553,
    TEXTURE_WRAP_S: 1,
    TEXTURE_WRAP_T: 2,
    TEXTURE_MIN_FILTER: 3,
    TEXTURE_MAG_FILTER: 4,
    CLAMP_TO_EDGE: 5,
    REPEAT: 6,
    LINEAR: 7,
    LINEAR_MIPMAP_LINEAR: 8,
    RGBA: 9,
    UNSIGNED_BYTE: 10,
    UNPACK_FLIP_Y_WEBGL: 11,
    createTexture: () => ({ id: texSeq++ }),
    bindTexture() {},
    pixelStorei() {},
    texParameteri() {},
    texImage2D() {},
    generateMipmap() {},
    getExtension: () => null,
    deleteTexture() { deleted += 1; },
  };
  const mgr = createTextureManager({
    initialTier: GRAPHICS_TIERS.BALANCED,
    vramBudgetOverride: { balanced: 15 * 1024 * 1024 },
    imageLoader: (src, onLoad) => onLoad({ naturalWidth: 2048, naturalHeight: 1024, src }),
  });

  // Register custom mock catalog entry cleanly
  const regCount = mgr.registerCatalogEntries({
    'test-extra': { file: 'mars.webp', layer: 'base', width: 512, height: 256, bytes: 1024, license: 'CC BY 4.0', attribution: 'Test' },
  });
  assert.equal(regCount, 1);
  assert.equal(mgr.getStatus().catalogCount, 22);
  assert.equal(VRAM_BUDGET_BYTES.balanced, 48 * 1024 * 1024);

  mgr.ensureTexture(mockGl, 'earth');
  mgr.ensureTexture(mockGl, 'moon');
  assert.ok(deleted >= 1, 'VRAM byte-budget cap must evict oldest GL texture when exceeded');
  const st = mgr.getStatus();
  assert.equal(st.vramBudgetBytes, 15 * 1024 * 1024);
  assert.ok(st.estimatedVramBytes <= st.vramBudgetBytes, 'Active VRAM must stay within tier budget');

  // Reclaim unused textures cleanly
  const freed = mgr.disposeUnused(mockGl, new Set(['moon']));
  assert.ok(freed >= 0);
  mgr.disposeAll(mockGl);
});

test('Stage 1D: Media Frame renders provenance badge, lazy WebP attributes & honest onerror ILLUSTRATION fallback', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const manifest = loadAssetsManifestFromDisk();
    const reg = createAssetRegistry(manifest);
    const host = document.createElement('div');
    document.body.appendChild(host);

    const earth = reg.getPrimaryVisualForObject('earth');
    host.innerHTML = renderMediaFrameHtml({ asset: earth.asset, alt: 'Earth mosaic' });
    attachMediaFallbacks(host);

    const fig = host.querySelector('.rm-media-frame');
    assert.equal(fig.getAttribute('data-media-kind'), 'SCIENTIFIC_MOSAIC');
    const img = host.querySelector('.rm-media-img');
    assert.equal(img.getAttribute('loading'), 'lazy');
    assert.equal(img.getAttribute('decoding'), 'async');
    assert.equal(img.getAttribute('src'), './data/media/earth-hero.webp');

    // Simulate decode error -> swaps cleanly to honest ILLUSTRATION fallback
    img.dispatchEvent({ type: 'error' });
    assert.equal(fig.getAttribute('data-media-kind'), 'ILLUSTRATION');
    assert.equal(fig.getAttribute('data-media-fallback'), '1');
    assert.match(host.textContent, /schematic placeholder/i);

    // Direct null-asset fallback renders ILLUSTRATION immediately
    const fb = createMediaFallbackSpec({ objectId: 'ryugu', name: '162173 Ryugu', category: 'asteroid' });
    host.innerHTML = renderMediaFrameHtml({ asset: null, fallbackSpec: fb });
    assert.equal(host.querySelector('.rm-media-frame').getAttribute('data-media-kind'), 'ILLUSTRATION');
    assert.match(host.textContent, /162173 Ryugu/);
  });
});

test('Stage 1E: prepare-web.mjs stages eager + lazy bundled assets separately and sw.js isolates lazy media cache', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-v92-s1-'));
  try {
    const out = execFileSync('node', [path.join(ROOT, 'tools/prepare-web.mjs'), tmpOut], { encoding: 'utf8' });
    assert.match(out, /eager=/);
    assert.match(out, /lazy=/);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/assets-manifest.json')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'core/assets/asset-registry.js')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'ui/media-card.js')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/countries-50m.json')), true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /data\/media\//);
  assert.match(sw, /-media/);
  assert.ok(sw.includes("const CACHE_VERSION = 'relativmap-v9.2.0-release';"));
});
