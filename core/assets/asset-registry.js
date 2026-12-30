/**
 * RelativMap v9.2 — Pure Offline Asset Registry, Manifest Validator,
 * Resolution-Tier Selector & Media Provenance Taxonomy.
 * Strictly DOM-free, zero browser/Node globals, zero external URLs.
 */

import { deepFreeze } from '../accuracy.js';

export const ASSET_TIERS = Object.freeze({
  PERFORMANCE: 'performance',
  BALANCED: 'balanced',
  HIGH: 'high',
});

export const MEDIA_KINDS = Object.freeze({
  REAL_PHOTO: 'REAL_PHOTO',
  SCIENTIFIC_MOSAIC: 'SCIENTIFIC_MOSAIC',
  FALSE_COLOR_DATA: 'FALSE_COLOR_DATA',
  SIMULATION_RENDER: 'SIMULATION_RENDER',
  ILLUSTRATION: 'ILLUSTRATION',
});

export const MEDIA_KIND_META = deepFreeze({
  REAL_PHOTO: {
    id: 'REAL_PHOTO',
    label: 'REAL PHOTO',
    tone: 'exact',
    disclosure: 'Direct spacecraft, telescope, or orbital photograph (verified source & license).',
  },
  SCIENTIFIC_MOSAIC: {
    id: 'SCIENTIFIC_MOSAIC',
    label: 'DATA MOSAIC',
    tone: 'exact',
    disclosure: 'Calibrated multi-frame mission mosaic derived from real instrument measurements.',
  },
  FALSE_COLOR_DATA: {
    id: 'FALSE_COLOR_DATA',
    label: 'FALSE COLOR',
    tone: 'sr',
    disclosure: 'Measured non-visible wavelength, radar, or mineralogical data mapped to visible colors.',
  },
  SIMULATION_RENDER: {
    id: 'SIMULATION_RENDER',
    label: 'SIM RENDER',
    tone: 'gr',
    disclosure: 'Representative rendering or model-driven layer informed by mission observations.',
  },
  ILLUSTRATION: {
    id: 'ILLUSTRATION',
    label: 'ILLUSTRATION',
    tone: 'visual',
    disclosure: 'Schematic or artistic visual placeholder — NOT a direct photograph.',
  },
});

export const VRAM_BUDGET_BYTES = Object.freeze({
  performance: 0,
  balanced: 48 * 1024 * 1024,
  high: 96 * 1024 * 1024,
});

const VALID_MEDIA_KINDS = new Set(Object.values(MEDIA_KINDS));
const VALID_CACHE_POLICIES = new Set(['eager', 'lazy']);

/**
 * Estimates RGBA8 GPU texture memory footprint in bytes (including ~1.33x mipmap chain).
 */
export function estimateTextureVramBytes(width, height, { hasMipmaps = true } = {}) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  if (!w || !h) return 0;
  return Math.round(w * h * 4 * (hasMipmaps ? 4 / 3 : 1));
}

/**
 * Selects the best bundled variant for the active graphics tier and rendered viewport size,
 * avoiding wasteful high-res decodes on compact thumbnails or Performance tier.
 */
export function selectBestAssetVariant(variants, { tier = ASSET_TIERS.BALANCED, viewportPx = 320 } = {}) {
  if (!Array.isArray(variants) || variants.length === 0) return null;
  const clean = variants.filter((v) => v && typeof v.path === 'string' && v.path.trim());
  if (!clean.length) return null;
  const sorted = [...clean].sort((a, b) => (Number(a.width) || 0) - (Number(b.width) || 0));

  if (tier === ASSET_TIERS.PERFORMANCE) return sorted[0];
  const targetMax = tier === ASSET_TIERS.HIGH
    ? Math.max(256, Number(viewportPx) || 320) * 2
    : Math.max(256, Number(viewportPx) || 320) * 1.25;

  return sorted.find((v) => (Number(v.width) || 0) >= targetMax) || sorted[sorted.length - 1];
}

/**
 * Builds an honest ILLUSTRATION fallback payload whenever an object has no verified photo/mosaic.
 */
export function createMediaFallbackSpec({
  objectId = 'unknown',
  name = 'Celestial Object',
  category = 'object',
  colorHex = '#38BDF8',
  reason = 'No verified photograph or global mosaic is bundled for this object yet.',
} = {}) {
  return deepFreeze({
    isFallback: true,
    objectId: String(objectId),
    name: String(name),
    category: String(category),
    colorHex: /^#[0-9a-f]{6}$/i.test(String(colorHex)) ? String(colorHex) : '#38BDF8',
    mediaKind: MEDIA_KINDS.ILLUSTRATION,
    badgeLabel: MEDIA_KIND_META.ILLUSTRATION.label,
    disclosure: String(reason),
  });
}

/**
 * Validates manifest integrity, licensing completeness, uniqueness, disk existence (when supplied),
 * and eager/lazy storage budgets.
 */
export function validateAssetManifest(manifestData, { knownFileSet = null, checkDisk = false } = {}) {
  const errors = [];
  if (!manifestData || typeof manifestData !== 'object') {
    return { valid: false, errors: ['Asset manifest must be a JSON object'], summary: null };
  }

  const seenIds = new Set();
  const seenPaths = new Set();
  let eagerBytes = 0;
  let lazyBytes = 0;
  const byMediaKind = {};
  const byRole = {};

  const checkBucket = (bucketName, bucket) => {
    if (!bucket || typeof bucket !== 'object') return 0;
    let count = 0;
    for (const [key, item] of Object.entries(bucket)) {
      count += 1;
      const id = String(item?.id || key).trim();
      if (!id) errors.push(`${bucketName}: missing asset id for key "${key}"`);
      if (seenIds.has(id)) errors.push(`Duplicate asset id: ${id}`);
      seenIds.add(id);

      const relPath = String(item?.path || '').trim().replace(/^\.\//, '');
      if (!relPath) {
        errors.push(`${id}: missing local relative path`);
      } else if (/^https?:\/\//i.test(relPath) || relPath.startsWith('/')) {
        errors.push(`${id}: path must be relative local offline path (got "${relPath}")`);
      } else {
        if (seenPaths.has(relPath)) errors.push(`Duplicate asset path "${relPath}" on ${id}`);
        seenPaths.add(relPath);
        if (checkDisk && knownFileSet && !knownFileSet.has(relPath)) {
          errors.push(`${id}: referenced file missing from disk ("${relPath}")`);
        }
      }

      if (!VALID_MEDIA_KINDS.has(item?.mediaKind)) {
        errors.push(`${id}: invalid mediaKind "${String(item?.mediaKind)}"`);
      } else {
        byMediaKind[item.mediaKind] = (byMediaKind[item.mediaKind] || 0) + 1;
      }

      const role = String(item?.role || 'unknown');
      byRole[role] = (byRole[role] || 0) + 1;

      if (!item?.license || !String(item.license).trim()) {
        errors.push(`${id}: missing explicit license field`);
      }
      if (!item?.attribution || !String(item.attribution).trim()) {
        errors.push(`${id}: missing explicit attribution field`);
      }
      if (!(Number(item?.width) > 0) || !(Number(item?.height) > 0)) {
        errors.push(`${id}: width and height must be positive numbers`);
      }
      const bytes = Number(item?.bytes) || 0;
      if (bytes <= 0) errors.push(`${id}: bytes must be positive`);

      const cp = item?.cachePolicy || 'lazy';
      if (!VALID_CACHE_POLICIES.has(cp)) {
        errors.push(`${id}: invalid cachePolicy "${String(cp)}"`);
      } else if (cp === 'eager') {
        eagerBytes += bytes;
      } else {
        lazyBytes += bytes;
      }
    }
    return count;
  };

  const textureCount = checkBucket('textures', manifestData.textures);
  const mediaCount = checkBucket('mediaAssets', manifestData.mediaAssets);

  const budgets = manifestData.budgets || {};
  const coreCap = Number(budgets.corePrecacheTargetBytes) || 8 * 1024 * 1024;
  const mediaCap = Number(budgets.bundledMediaTargetBytes) || 45 * 1024 * 1024;
  if (eagerBytes > coreCap) {
    errors.push(`Eager texture bytes (${eagerBytes}) exceed corePrecacheTargetBytes (${coreCap})`);
  }
  if (lazyBytes > mediaCap) {
    errors.push(`Lazy media bytes (${lazyBytes}) exceed bundledMediaTargetBytes (${mediaCap})`);
  }

  for (const extra of manifestData.bundledExtras || []) {
    const clean = String(extra || '').replace(/^\.\//, '');
    if (checkDisk && knownFileSet && !knownFileSet.has(clean)) {
      errors.push(`bundledExtras: missing file "${clean}"`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      textureCount,
      mediaCount,
      totalAssets: textureCount + mediaCount,
      eagerBytes,
      lazyBytes,
      totalBytes: eagerBytes + lazyBytes,
      corePrecacheTargetBytes: coreCap,
      bundledMediaTargetBytes: mediaCap,
      byMediaKind,
      byRole,
    },
  };
}

/**
 * Pure runtime asset lookup façade backed by data/assets-manifest.json.
 */
export function createAssetRegistry(manifestData = {}) {
  const textures = manifestData?.textures && typeof manifestData.textures === 'object' ? manifestData.textures : {};
  const mediaAssets = manifestData?.mediaAssets && typeof manifestData.mediaAssets === 'object' ? manifestData.mediaAssets : {};
  const allById = { ...textures, ...mediaAssets };

  const texturesByObject = new Map();
  for (const item of Object.values(textures)) {
    const oid = String(item.objectId || item.id);
    if (!texturesByObject.has(oid)) texturesByObject.set(oid, []);
    texturesByObject.get(oid).push(item);
  }

  const mediaByObject = new Map();
  for (const item of Object.values(mediaAssets)) {
    const oid = String(item.objectId || item.id);
    if (!mediaByObject.has(oid)) mediaByObject.set(oid, []);
    mediaByObject.get(oid).push(item);
  }

  return deepFreeze({
    getAsset(id) {
      return allById[id] || null;
    },
    getTexture(id) {
      return textures[id] || null;
    },
    getTexturesForObject(objectId) {
      return texturesByObject.get(String(objectId)) || [];
    },
    getMediaForObject(objectId) {
      return mediaByObject.get(String(objectId)) || [];
    },
    getLazyBundledPaths() {
      const out = new Set();
      for (const extra of manifestData?.bundledExtras || []) {
        if (typeof extra === 'string' && extra.trim()) out.add(extra.replace(/^\.\//, ''));
      }
      for (const item of Object.values(allById)) {
        if (item?.cachePolicy === 'lazy' && item?.path) {
          out.add(String(item.path).replace(/^\.\//, ''));
        }
      }
      return [...out];
    },
    getPrimaryVisualForObject(objectId, fallbackMeta = {}) {
      const photos = mediaByObject.get(String(objectId)) || [];
      if (photos.length > 0) {
        const hero = photos.find((m) => m.role === 'hero') || photos[0];
        return { isFallback: false, asset: hero, meta: MEDIA_KIND_META[hero.mediaKind] || MEDIA_KIND_META.ILLUSTRATION };
      }
      const texs = texturesByObject.get(String(objectId)) || [];
      const baseTex = texs.find((t) => t.role === 'base');
      if (baseTex) {
        return { isFallback: false, asset: baseTex, meta: MEDIA_KIND_META[baseTex.mediaKind] || MEDIA_KIND_META.SCIENTIFIC_MOSAIC };
      }
      return {
        ...createMediaFallbackSpec({ objectId, ...fallbackMeta }),
        meta: MEDIA_KIND_META.ILLUSTRATION,
      };
    },
    getBudgetReport() {
      return validateAssetManifest(manifestData).summary;
    },
  });
}
