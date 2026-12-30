import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { loadAssetsManifestFromDisk, loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { MEDIA_KINDS, validateAssetManifest, createAssetRegistry } from '../core/assets/asset-registry.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 3A: All 46 bundled NASA WebP hero images are valid RIFF/WEBP, orphan-free & match manifest bytes', () => {
  const manifest = loadAssetsManifestFromDisk();
  const entries = Object.values(manifest.mediaAssets);
  assert.equal(entries.length, 46);
  assert.equal(manifest.counts.mediaAssets, 46);

  const mediaDir = path.join(ROOT, 'data/media');
  const diskFiles = fs.readdirSync(mediaDir).filter((f) => !f.startsWith('.')).sort();
  const manifestFiles = entries.map((e) => path.basename(e.path)).sort();
  assert.deepEqual(diskFiles, manifestFiles, 'Zero orphan or missing files allowed in data/media/');

  let measuredBytes = 0;
  for (const item of entries) {
    assert.equal(item.cachePolicy, 'lazy', `${item.id} must stay lazy so core SW precache remains compact`);
    assert.equal(item.format, 'webp');
    assert.equal(item.delivery, 'bundled');
    assert.equal(item.license, 'U.S. Public Domain');
    assert.ok(item.nasaId && item.nasaId.length >= 3, `Missing nasaId on ${item.id}`);
    assert.ok(item.attribution && item.attribution.includes(item.nasaId), `Attribution must cite nasaId on ${item.id}`);
    assert.ok(item.width > 0 && item.width <= 960 && item.height > 0 && item.height <= 960, `Dimensions out of cap on ${item.id}`);
    assert.ok(Object.values(MEDIA_KINDS).includes(item.mediaKind), `Invalid mediaKind on ${item.id}`);

    const abs = path.join(ROOT, item.path);
    const buf = fs.readFileSync(abs);
    assert.equal(buf.length, item.bytes, `Byte mismatch for ${item.id}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${item.id} missing RIFF header`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `${item.id} missing WEBP signature`);
    measuredBytes += buf.length;
  }

  assert.equal(measuredBytes, manifest.counts.totalMediaBytes);
  assert.ok(measuredBytes > 1 * 1024 * 1024 && measuredBytes < 10 * 1024 * 1024, `Unexpected gallery size ${measuredBytes}`);

  // Manifest JSON stays URL-free while TEXTURE_ATTRIBUTION.md documents every NASA ID & URL
  const rawManifest = fs.readFileSync(path.join(ROOT, 'data/assets-manifest.json'), 'utf8');
  assert.equal(/https?:\/\//i.test(rawManifest), false, 'assets-manifest.json must stay URL-free');
  const attr = fs.readFileSync(path.join(ROOT, 'TEXTURE_ATTRIBUTION.md'), 'utf8');
  for (const item of entries) {
    assert.ok(attr.includes(item.nasaId), `TEXTURE_ATTRIBUTION.md missing ${item.nasaId}`);
    assert.ok(attr.includes(`https://images.nasa.gov/details/${item.nasaId}`), `TEXTURE_ATTRIBUTION.md missing source URL for ${item.id}`);
  }
});

test('Stage 3B: Honest media provenance classifications & un-imaged fallback integrity', () => {
  const manifest = loadAssetsManifestFromDisk();
  const reg = createAssetRegistry(manifest);

  // Artist concepts & mission diagrams MUST NOT be mislabeled as REAL_PHOTO
  for (const id of ['oumuamua', 'voyager-2', 'cassini', 'psyche', 'eris']) {
    const vis = reg.getPrimaryVisualForObject(id);
    assert.equal(vis.isFallback, false, `${id} should have bundled NASA illustration`);
    assert.equal(vis.asset.mediaKind, MEDIA_KINDS.ILLUSTRATION, `${id} must be labeled ILLUSTRATION`);
  }

  // Non-visible EUV / radar / IR / color-stretched data MUST be labeled FALSE_COLOR_DATA
  for (const id of ['sun', 'venus', 'titan', 'pluto', 'andromeda-m31', 'milky-way']) {
    const vis = reg.getPrimaryVisualForObject(id);
    assert.equal(vis.asset.mediaKind, MEDIA_KINDS.FALSE_COLOR_DATA, `${id} must be labeled FALSE_COLOR_DATA`);
  }

  // Bodies without verified Stage 3 PD photographs stay honest SVG fallbacks
  for (const id of ['ryugu', 'haumea', 'makemake', 'pallas', 'hygiea', 'apophis']) {
    const vis = reg.getPrimaryVisualForObject(id, { name: id, category: 'object' });
    assert.equal(vis.isFallback, true, `${id} must remain fallback until verified PD media exists`);
    assert.equal(vis.mediaKind, MEDIA_KINDS.ILLUSTRATION);
  }

  // Celestial index surfaces hero media for 43/49 TIMEFLOW bodies + 3 Observatory landmarks
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const tfWithHero = engine.ephemeris.listBodies().filter((b) => !engine.celestialIndex.getVisualSpec(b.id).isFallback);
  assert.equal(tfWithHero.length, 43);
});

test('Stage 3C: prepare-web.mjs bundles all 46 lazy WebP assets offline while keeping eager precache compact', () => {
  const manifest = loadAssetsManifestFromDisk();
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-v92-s3-'));
  try {
    const out = execFileSync('node', [path.join(ROOT, 'tools/prepare-web.mjs'), tmpOut], { encoding: 'utf8' });
    assert.match(out, /eager=/);
    assert.match(out, /lazy=/);
    for (const item of Object.values(manifest.mediaAssets)) {
      assert.equal(fs.existsSync(path.join(tmpOut, item.path)), true, `Staged web missing ${item.path}`);
    }
    const res = validateAssetManifest(manifest, { checkDisk: false });
    assert.equal(res.valid, true);
    assert.ok(res.summary.eagerBytes < 2 * 1024 * 1024);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
