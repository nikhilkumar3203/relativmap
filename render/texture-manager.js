/**
 * Hybrid Offline Planetary Texture Manager & Epoch-Locked Axial Orientation Engine.
 *  - Manages lazy loading, LRU caching, WebP decode verification, and gl.deleteTexture() disposal
 *    for the 21 verified offline WebP planetary/moon/ring/cloud maps in data/textures/.
 *  - Falls back cleanly to deterministic procedural shading on missing, corrupt, or unsupported assets
 *    and records fallback provenance directly in diagnostics.
 *  - Computes axial spin & obliquity purely from simulation TDB epoch (never wall-clock timers).
 */

import { GRAPHICS_TIERS } from './timeflow-webgl.js';
import { VRAM_BUDGET_BYTES, estimateTextureVramBytes } from '../core/assets/asset-registry.js';

const DEG2RAD = Math.PI / 180;
const J2000_JD = 2451545.0;

export const TEXTURE_CATALOG = Object.freeze({
  sun: Object.freeze({ file: 'sun.webp', layer: 'base', width: 1024, height: 512, bytes: 54582, category: 'representative-enhanced', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA SDO derived', note: 'Representative solar granulation (artist-enhanced from NASA imagery).' }),
  mercury: Object.freeze({ file: 'mercury.webp', layer: 'base', width: 1024, height: 512, bytes: 54638, category: 'scientific-mosaic-filled', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA MESSENGER derived', note: 'NASA MESSENGER surface mosaic with minor contrast/gap fill.' }),
  venus: Object.freeze({ file: 'venus.webp', layer: 'base', width: 1024, height: 512, bytes: 8850, category: 'cloud-deck-representative', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Pioneer/Magellan atmosphere', note: 'Opaque visible cloud deck; toggle Venus Radar to inspect Magellan SAR surface.' }),
  'venus-radar': Object.freeze({ file: 'venus-radar.webp', layer: 'surface-alt', width: 512, height: 256, bytes: 15826, category: 'radar-surface-false-color', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Magellan SAR radar', note: 'Magellan radar-derived surface height mosaic (false color beneath cloud deck).' }),
  earth: Object.freeze({ file: 'earth.webp', layer: 'base', width: 2048, height: 1024, bytes: 86976, category: 'scientific-derivative', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Blue Marble Next Generation', note: 'Real surface imagery (clouds, atmospheric rim & city lights layered separately).' }),
  'earth-clouds': Object.freeze({ file: 'earth-clouds.webp', layer: 'clouds', width: 1024, height: 512, bytes: 81600, category: 'representative-clouds', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA cloud composite', note: 'Simulated atmospheric cloud layer drifting strictly with TDB simulation time.' }),
  'earth-night': Object.freeze({ file: 'earth-night.webp', layer: 'night', width: 1024, height: 512, bytes: 10558, category: 'scientific-derivative', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Black Marble derived', note: 'Earth night-side artificial lights restricted to unlit hemisphere.' }),
  moon: Object.freeze({ file: 'moon.webp', layer: 'base', width: 2048, height: 1024, bytes: 149834, category: 'scientific-measured', license: 'U.S. Public Domain', attribution: 'NASA GSFC / Scientific Visualization Studio #4720 (LRO LROC / LOLA)', note: 'Scientific LRO LROC global lunar mosaic; illuminated phase reflects live Sun-Earth-Moon geometry.' }),
  mars: Object.freeze({ file: 'mars.webp', layer: 'base', width: 2048, height: 1024, bytes: 109290, category: 'scientific-mosaic-filled', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Viking / MGS derived', note: 'NASA Viking / Mars Global Surveyor global surface mosaic.' }),
  jupiter: Object.freeze({ file: 'jupiter.webp', layer: 'base', width: 2048, height: 1024, bytes: 69706, category: 'representative-atmospheric', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Cassini / HST derived', note: 'Representative atmospheric band map (static epoch-agnostic clouds).' }),
  saturn: Object.freeze({ file: 'saturn.webp', layer: 'base', width: 1024, height: 512, bytes: 6294, category: 'representative-atmospheric', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Cassini derived', note: 'Representative atmospheric cloud bands.' }),
  'saturn-ring': Object.freeze({ file: 'saturn-ring.webp', layer: 'ring', width: 512, height: 8, bytes: 1144, category: 'representative-ring-alpha', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Cassini rings', note: 'Saturn ring optical transparency & Cassini division profile.' }),
  uranus: Object.freeze({ file: 'uranus.webp', layer: 'base', width: 512, height: 256, bytes: 616, category: 'representative-atmospheric', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Voyager 2 palette', note: 'Representative cyan methane atmosphere.' }),
  neptune: Object.freeze({ file: 'neptune.webp', layer: 'base', width: 512, height: 256, bytes: 1518, category: 'representative-atmospheric', license: 'CC BY 4.0', attribution: 'Solar System Scope / INOVE (CC BY 4.0), NASA Voyager 2 palette', note: 'Representative deep-blue Neptunian clouds.' }),
  io: Object.freeze({ file: 'io.webp', layer: 'base', width: 512, height: 256, bytes: 13014, category: 'scientific-measured', license: 'U.S. Public Domain', attribution: 'USGS Astrogeology / NASA / JPL-Caltech (Galileo SSI)', note: 'Scientific Galileo SSI global color mosaic.' }),
  europa: Object.freeze({ file: 'europa.webp', layer: 'base', width: 512, height: 256, bytes: 12208, category: 'scientific-measured', license: 'U.S. Public Domain', attribution: 'USGS Astrogeology / Tammy Becker / NASA / JPL-Caltech', note: 'Scientific Voyager + Galileo global mosaic.' }),
  ganymede: Object.freeze({ file: 'ganymede.webp', layer: 'base', width: 512, height: 256, bytes: 22482, category: 'scientific-measured', license: 'U.S. Public Domain', attribution: 'NASA / JPL-Caltech / USGS Astrogeology', note: 'Scientific Voyager global mosaic.' }),
  callisto: Object.freeze({ file: 'callisto.webp', layer: 'base', width: 512, height: 256, bytes: 8730, category: 'scientific-measured', license: 'U.S. Public Domain', attribution: 'USGS Astrogeology / NASA / JPL-Caltech', note: 'Controlled Galileo + Voyager full-globe mosaic.' }),
  titan: Object.freeze({ file: 'titan.webp', layer: 'base', width: 512, height: 256, bytes: 13268, category: 'scientific-measured-nir-mosaic', license: 'U.S. Public Domain', attribution: 'NASA / JPL-Caltech / SSI (PIA14908)', note: 'Cassini 938nm NIR surface albedo mosaic beneath amber atmospheric haze.' }),
  pluto: Object.freeze({ file: 'pluto.webp', layer: 'base', width: 512, height: 256, bytes: 10062, category: 'scientific-mosaic-partial-polar', license: 'U.S. Public Domain', attribution: 'NASA / JHUAPL / SwRI (New Horizons)', note: 'New Horizons mosaic; unobserved southern polar winter night shown dark honestly.' }),
  ceres: Object.freeze({ file: 'ceres.webp', layer: 'base', width: 512, height: 256, bytes: 32214, category: 'scientific-false-color', license: 'U.S. Public Domain', attribution: 'NASA / JPL-Caltech / UCLA / MPS / DLR / IDA (Dawn PIA19977)', note: 'False-color Dawn mineralogical global mosaic.' }),
});

/**
 * Pure simulation-epoch axial spin angle (rad) in Ecliptic/body frame (zero wall-clock timers).
 * - Earth aligns Greenwich Prime Meridian cleanly with IAU Earth Rotation Angle / GMST at J2000 so solar noon matches real UTC.
 * - Tidally locked moons orient Prime Meridian toward parent body when `parentPos` is supplied.
 * - Retrograde worlds (`rotationPeriod_hr < 0`, e.g., Venus, Uranus, Pluto, Triton) naturally spin clockwise.
 */
export function computeBodySpinRad({ body, jdTdb = J2000_JD, splitEpoch = null, state = null, parentState = null } = {}) {
  const daysFromJ2000 = splitEpoch
    ? (splitEpoch.jdInt - 2451545) + splitEpoch.dayFrac
    : jdTdb - J2000_JD;

  if (body?.id === 'earth') {
    // At J2000 (12:00 UTC), Greenwich (u=0.5, local -X) points toward Solar Mean Lon ~280.46 deg = 180 + 100.46 deg
    const gmstDeg = (280.46061837 + 360.98564736629 * daysFromJ2000) % 360;
    return (gmstDeg - 180) * DEG2RAD;
  }

  // Tidally locked satellites keep 0-deg longitude facing host planet when orbital positions are present
  if (
    body?.kind === 'moon' &&
    state?.rVec &&
    parentState?.rVec
  ) {
    const dx = parentState.rVec[0] - state.rVec[0];
    const dy = parentState.rVec[1] - state.rVec[1];
    if (dx !== 0 || dy !== 0) {
      return Math.atan2(dy, dx) - Math.PI;
    }
  }

  const periodHr = Number(body?.rotationPeriod_hr);
  if (!Number.isFinite(periodHr) || periodHr === 0) {
    return 0;
  }
  const periodDays = periodHr / 24;
  return ((daysFromJ2000 / periodDays) * Math.PI * 2);
}

/**
 * Pure 3x3 column-major rotation matrix matching `tiltNodeLon_deg`, `axialTilt_deg`, and `spinRad`:
 *   M = Rz(node) * Ry(tilt) * Rz(-node) * Rz(spinRad)
 * Maps sphere North Pole (0, 0, +1) -> (cos(node)*sin(tilt), sin(node)*sin(tilt), cos(tilt)).
 */
export function buildTiltedRotationMatrix3(axialTilt_deg = 0, tiltNodeLon_deg = 0, spinRad = 0, out = null) {
  const tilt = axialTilt_deg * DEG2RAD;
  const node = tiltNodeLon_deg * DEG2RAD;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const cn = Math.cos(node);
  const sn = Math.sin(node);
  const cs = Math.cos(spinRad);
  const ss = Math.sin(spinRad);

  // T = Rz(node) * Ry(tilt) * Rz(-node) tilt transform in Ecliptic frame
  // Ry(tilt) = [[ct,0,st],[0,1,0],[-st,0,ct]]
  const t00 = cn * ct * cn + sn * sn;
  const t01 = cn * ct * sn - sn * cn;
  const t02 = cn * st;

  const t10 = sn * ct * cn - cn * sn;
  const t11 = sn * ct * sn + cn * cn;
  const t12 = sn * st;

  const t20 = -st * cn;
  const t21 = -st * sn;
  const t22 = ct;

  // Multiply T * Rz(spin) where Rz columns are [cs, ss, 0], [-ss, cs, 0], [0, 0, 1]; store column-major for GLSL
  const m = out instanceof Float32Array && out.length >= 9 ? out : new Float32Array(9);
  m[0] = t00 * cs + t01 * ss;
  m[1] = t10 * cs + t11 * ss;
  m[2] = t20 * cs + t21 * ss;

  m[3] = -t00 * ss + t01 * cs;
  m[4] = -t10 * ss + t11 * cs;
  m[5] = -t20 * ss + t21 * cs;

  m[6] = t02;
  m[7] = t12;
  m[8] = t22;
  return m;
}

export function createTextureManager({
  basePath = './data/textures',
  initialTier = GRAPHICS_TIERS.BALANCED,
  imageLoader = null,
  webpSupportedOverride = null,
  onStatusChange = null,
  extraCatalog = null,
  vramBudgetOverride = null,
} = {}) {
  let tier = Object.values(GRAPHICS_TIERS).includes(initialTier) ? initialTier : GRAPHICS_TIERS.BALANCED;
  let useVenusRadar = false;
  let currentEpochSplit = null;
  let currentJdTdb = J2000_JD;
  let currentSnapshot = null;
  let frameSeq = 0;
  const bodyRotScratch = new Map();
  const dynamicCatalog = new Map();

  function registerCatalogEntries(mapObj) {
    if (!mapObj || typeof mapObj !== 'object') return 0;
    let added = 0;
    for (const [id, meta] of Object.entries(mapObj)) {
      if (!id || !meta || typeof meta !== 'object' || !meta.file) continue;
      dynamicCatalog.set(id, Object.freeze({ ...meta }));
      added += 1;
    }
    return added;
  }

  function lookupMeta(texId) {
    return dynamicCatalog.get(texId) || TEXTURE_CATALOG[texId] || null;
  }

  function allCatalogIds() {
    return Array.from(new Set([...Object.keys(TEXTURE_CATALOG), ...dynamicCatalog.keys()]));
  }

  if (extraCatalog) registerCatalogEntries(extraCatalog);

  // Track WebP codec support (synchronous test via DataURL probe or override; true by default in modern WebViews/PWA)
  let webpSupported = typeof webpSupportedOverride === 'boolean' ? webpSupportedOverride : true;
  if (webpSupportedOverride === null && typeof document !== 'undefined') {
    try {
      const probe = document.createElement('canvas');
      if (probe && typeof probe.toDataURL === 'function') {
        const uri = probe.toDataURL('image/webp');
        if (typeof uri === 'string' && uri.length > 0 && !uri.startsWith('data:image/webp') && uri.startsWith('data:image/')) {
          webpSupported = false;
        }
      }
    } catch {
      // Retain default
    }
  }

  // Status per texture key: 'idle' | 'loading' | 'ready' | 'fallback'
  const entries = new Map();
  const simulatedFailures = new Set();
  let loadGeneration = 0;

  function maxCacheEntriesForTier(t) {
    if (t === GRAPHICS_TIERS.PERFORMANCE) return 0;
    if (t === GRAPHICS_TIERS.BALANCED) return 14;
    return 24;
  }

  function maxVramBytesForTier(t) {
    if (t === GRAPHICS_TIERS.PERFORMANCE) return 0;
    if (vramBudgetOverride && typeof vramBudgetOverride[t] === 'number' && vramBudgetOverride[t] >= 0) {
      return vramBudgetOverride[t];
    }
    return VRAM_BUDGET_BYTES[t] ?? VRAM_BUDGET_BYTES.balanced;
  }

  function estimateEntryVram(ent) {
    if (!ent?.meta) return 0;
    const isRingTex = ent.meta.layer === 'ring' || ent.meta.role === 'ring';
    return estimateTextureVramBytes(ent.meta.width, ent.meta.height, { hasMipmaps: !isRingTex });
  }

  function defaultImageLoader(src, onLoad, onError) {
    if (typeof Image !== 'function') {
      onError(new Error('Image constructor unavailable in non-DOM environment'));
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if ((img.naturalWidth || img.width || 0) <= 0 || (img.naturalHeight || img.height || 0) <= 0) {
        onError(new Error(`Corrupted zero-dimension image for ${src}`));
        return;
      }
      onLoad(img);
    };
    img.onerror = () => onError(new Error(`Failed to decode offline texture ${src}`));
    img.src = src;
  }

  const loadImage = imageLoader ?? defaultImageLoader;

  function evictOldestIfNeeded(gl, protectedId = null) {
    const cap = maxCacheEntriesForTier(tier);
    const vramCap = maxVramBytesForTier(tier);
    const readyList = [];
    let totalVram = 0;
    for (const [k, ent] of entries.entries()) {
      if (ent.status === 'ready' && ent.glTex) {
        const bytes = estimateEntryVram(ent);
        totalVram += bytes;
        readyList.push([k, ent, bytes]);
      }
    }
    if (readyList.length <= cap && totalVram <= vramCap) return;
    readyList.sort((a, b) => a[1].lastUsedFrame - b[1].lastUsedFrame);
    let remaining = readyList.length;
    for (let i = 0; i < readyList.length; i += 1) {
      if (remaining <= cap && totalVram <= vramCap) break;
      const [k, ent, bytes] = readyList[i];
      if (protectedId && k === protectedId) continue;
      try {
        if (gl && ent.glTex && typeof gl.deleteTexture === 'function') {
          gl.deleteTexture(ent.glTex);
        }
      } catch {
        // Ignore GL teardown race
      }
      ent.glTex = null;
      ent.glRef = null;
      ent.status = ent.img ? 'evicted' : 'idle';
      remaining -= 1;
      totalVram = Math.max(0, totalVram - bytes);
    }
  }

  function uploadToGL(gl, id, ent) {
    if (!gl || !ent.img || typeof gl.createTexture !== 'function') return null;
    try {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei?.(gl.UNPACK_FLIP_Y_WEBGL, false);
      const isRingTex = ent.meta?.layer === 'ring';
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, isRingTex ? gl.CLAMP_TO_EDGE : gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isRingTex ? gl.LINEAR : (gl.LINEAR_MIPMAP_LINEAR ?? gl.LINEAR));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ent.img);
      if (!isRingTex) gl.generateMipmap?.(gl.TEXTURE_2D);
      const anisoExt = gl.getExtension?.('EXT_texture_filter_anisotropic') ||
        gl.getExtension?.('MOZ_EXT_texture_filter_anisotropic') ||
        gl.getExtension?.('WEBKIT_EXT_texture_filter_anisotropic');
      if (anisoExt && typeof gl.getParameter === 'function') {
        const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
        gl.texParameterf?.(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, maxAniso));
      }
      ent.glTex = tex;
      ent.glRef = gl;
      evictOldestIfNeeded(gl, id);
      return tex;
    } catch (err) {
      ent.status = 'fallback';
      ent.error = err?.message ?? 'WebGL texture upload failed';
      ent.glTex = null;
      onStatusChange?.(getStatus());
      return null;
    }
  }

  function ensureTexture(gl, texId) {
    const meta = lookupMeta(texId);
    if (!meta || tier === GRAPHICS_TIERS.PERFORMANCE) return null;

    let ent = entries.get(texId);
    if (!ent) {
      ent = {
        id: texId,
        meta,
        status: 'idle',
        error: null,
        img: null,
        glTex: null,
        glRef: null,
        lastUsedFrame: 0,
      };
      entries.set(texId, ent);
    }
    ent.lastUsedFrame = ++frameSeq;

    if (simulatedFailures.has(texId) || !webpSupported) {
      if (ent.status !== 'fallback') {
        ent.status = 'fallback';
        ent.error = !webpSupported ? 'WebP unsupported -> procedural shader active' : 'Missing or corrupt texture -> procedural shader active';
        onStatusChange?.(getStatus());
      }
      return null;
    }

    if (ent.status === 'ready') {
      if (ent.glTex && ent.glRef === gl) return ent.glTex;
      if (ent.img && gl) return uploadToGL(gl, texId, ent);
      return null;
    }
    if (ent.status === 'evicted' && ent.img) {
      if (gl) {
        ent.status = 'ready';
        return uploadToGL(gl, texId, ent);
      }
      return null;
    }
    if (ent.status === 'loading' || ent.status === 'fallback') {
      return null;
    }

    ent.status = 'loading';
    const capturedGen = loadGeneration;
    const url = `${basePath.replace(/\/$/, '')}/${meta.file}`;
    loadImage(
      url,
      (img) => {
        // Re-check if reset, tier downgraded to Performance 2D, or failure happened asynchronously
        if (simulatedFailures.has(texId)) {
          ent.status = 'fallback';
          ent.error = 'Texture invalidated during load';
          onStatusChange?.(getStatus());
          return;
        }
        if (capturedGen !== loadGeneration || tier === GRAPHICS_TIERS.PERFORMANCE) {
          ent.img = null;
          ent.glTex = null;
          ent.status = 'idle';
          return;
        }
        ent.img = img;
        ent.status = 'ready';
        ent.error = null;
        if (gl) uploadToGL(gl, texId, ent);
        onStatusChange?.(getStatus());
      },
      (err) => {
        ent.status = 'fallback';
        ent.error = err?.message ?? 'Offline texture load error';
        ent.img = null;
        ent.glTex = null;
        onStatusChange?.(getStatus());
      },
    );
    return ent.status === 'ready' ? ent.glTex : null;
  }

  function resolveBaseKeyForBody(bodyId) {
    if (bodyId === 'venus' && useVenusRadar) return 'venus-radar';
    return lookupMeta(bodyId) ? bodyId : null;
  }

  function getSphereMaterial(gl, body, state = null, activeTier = tier) {
    if (activeTier !== tier) tier = activeTier;
    const parentState = body?.parentId && currentSnapshot?.bodies ? currentSnapshot.bodies[body.parentId] : null;
    const spinRad = computeBodySpinRad({
      body,
      jdTdb: currentJdTdb,
      splitEpoch: currentEpochSplit,
      state,
      parentState,
    });
    const hasPoleAz = Number.isFinite(body?.tiltPoleAzimuth_deg);
    const poleAz = hasPoleAz
      ? body.tiltPoleAzimuth_deg
      : (body?.id === 'earth' ? (body?.tiltNodeLon_deg ?? 90) : (Number.isFinite(body?.tiltNodeLon_deg) ? body.tiltNodeLon_deg - 90 : 0));
    const rotKey = body?.id || '__default';
    let rotScratch = bodyRotScratch.get(rotKey);
    if (!rotScratch) {
      rotScratch = new Float32Array(9);
      bodyRotScratch.set(rotKey, rotScratch);
    }
    const rotMatrix = buildTiltedRotationMatrix3(body?.axialTilt_deg ?? 0, poleAz, spinRad, rotScratch);

    const baseKey = resolveBaseKeyForBody(body?.id);
    const baseTex = baseKey ? ensureTexture(gl, baseKey) : null;

    let cloudTex = null;
    let cloudOffset = 0;
    let nightTex = null;
    if (body?.id === 'earth' && tier === GRAPHICS_TIERS.HIGH) {
      cloudTex = ensureTexture(gl, 'earth-clouds');
      nightTex = ensureTexture(gl, 'earth-night');
      const days = currentEpochSplit
        ? (currentEpochSplit.jdInt - 2451545) + currentEpochSplit.dayFrac
        : currentJdTdb - J2000_JD;
      cloudOffset = (((days * 0.035) % 1) + 1) % 1;
    }

    return {
      rotMatrix,
      spinRad,
      baseKey,
      baseTex,
      cloudTex,
      cloudOffset,
      nightTex,
      fallbackActive: Boolean(baseKey && !baseTex),
    };
  }

  function getRingTexture(gl, body) {
    if (body?.id === 'saturn') {
      return ensureTexture(gl, 'saturn-ring');
    }
    return null;
  }

  function disposeAll(gl = null) {
    loadGeneration += 1;
    for (const ent of entries.values()) {
      const targetGl = gl ?? ent.glRef;
      try {
        if (targetGl && ent.glTex && typeof targetGl.deleteTexture === 'function') {
          targetGl.deleteTexture(ent.glTex);
        }
      } catch {
        // Safe during context loss
      }
      ent.glTex = null;
      ent.glRef = null;
      ent.img = null;
      if (ent.status === 'ready' || ent.status === 'loading' || ent.status === 'evicted') {
        ent.status = 'idle';
      }
    }
    onStatusChange?.(getStatus());
  }

  function onContextRestored(gl) {
    for (const [id, ent] of entries.entries()) {
      ent.glTex = null;
      ent.glRef = null;
      if (ent.img && ent.status === 'ready' && gl && tier !== GRAPHICS_TIERS.PERFORMANCE) {
        uploadToGL(gl, id, ent);
      }
    }
    onStatusChange?.(getStatus());
  }

  function disposeUnused(gl = null, keepIds = new Set()) {
    const keep = keepIds instanceof Set ? keepIds : new Set(Array.isArray(keepIds) ? keepIds : []);
    let freed = 0;
    for (const [id, ent] of entries.entries()) {
      if (keep.has(id)) continue;
      if (ent.glTex || ent.img) {
        const targetGl = gl ?? ent.glRef;
        try {
          if (targetGl && ent.glTex && typeof targetGl.deleteTexture === 'function') {
            targetGl.deleteTexture(ent.glTex);
          }
        } catch {
          // Safe during context loss
        }
        ent.glTex = null;
        ent.glRef = null;
        ent.img = null;
        if (ent.status === 'ready' || ent.status === 'evicted') ent.status = 'idle';
        freed += 1;
      }
    }
    if (freed > 0) onStatusChange?.(getStatus());
    return freed;
  }

  function getStatus() {
    let readyCount = 0;
    let loadingCount = 0;
    let estimatedVramBytes = 0;
    const fallbacks = [];
    for (const [id, ent] of entries.entries()) {
      if (ent.status === 'ready') {
        readyCount += 1;
        if (ent.glTex) {
          estimatedVramBytes += estimateEntryVram(ent);
        }
      } else if (ent.status === 'loading') {
        loadingCount += 1;
      } else if (ent.status === 'fallback') {
        fallbacks.push({ id, reason: ent.error || 'Procedural fallback active' });
      }
    }
    const vramBudgetBytes = maxVramBytesForTier(tier);
    return {
      tier,
      useVenusRadar,
      webpSupported,
      catalogCount: allCatalogIds().length,
      readyCount,
      loadingCount,
      fallbackCount: fallbacks.length,
      fallbacks,
      estimatedVramBytes,
      vramBudgetBytes,
      vramUtilization: vramBudgetBytes > 0 ? Math.min(1, estimatedVramBytes / vramBudgetBytes) : 0,
      maxCachedTextures: maxCacheEntriesForTier(tier),
    };
  }

  function evaluateTextureResolution(bodyId, projDiameterPx = 0, useRadar = useVenusRadar) {
    const texKey = bodyId === 'venus' && useRadar ? 'venus-radar' : bodyId;
    const meta = lookupMeta(texKey);
    if (!meta) {
      return {
        status: 'procedural-model',
        texKey: null,
        nativeWidth: 0,
        note: 'No photographic global mosaic bundled for this object class; using physical shape & shader lighting.',
      };
    }
    const ent = entries.get(texKey);
    if (ent?.status === 'fallback') {
      return {
        status: 'fallback',
        texKey,
        nativeWidth: meta.width,
        note: ent.error || 'Procedural fallback active without inventing unmapped detail.',
      };
    }
    const overSampled = projDiameterPx > meta.width * 0.72;
    return {
      status: overSampled ? 'interpolated-limit' : 'native',
      texKey,
      nativeWidth: meta.width,
      nativeHeight: meta.height,
      note: overSampled
        ? `Zoom (${Math.round(projDiameterPx)} px) exceeds native ${meta.width}×${meta.height}px mosaic detail; bilinearly interpolated without synthesizing fake features.`
        : `Within native ${meta.width}×${meta.height}px texture resolution.`,
    };
  }

  return {
    setTier(nextTier) {
      if (!Object.values(GRAPHICS_TIERS).includes(nextTier)) return;
      tier = nextTier;
      if (tier === GRAPHICS_TIERS.PERFORMANCE) disposeAll();
      else onStatusChange?.(getStatus());
    },
    setEpoch({ jdTdb, splitEpoch = null, snapshot = null } = {}) {
      if (typeof jdTdb === 'number' && Number.isFinite(jdTdb)) currentJdTdb = jdTdb;
      if (splitEpoch) currentEpochSplit = splitEpoch;
      if (snapshot) currentSnapshot = snapshot;
    },
    setVenusRadar(enabled) {
      useVenusRadar = Boolean(enabled);
      onStatusChange?.(getStatus());
    },
    simulateFailure(texId, reason = 'Simulated missing/corrupted texture') {
      simulatedFailures.add(texId);
      let ent = entries.get(texId);
      const simMeta = lookupMeta(texId);
      if (!ent && simMeta) {
        ent = {
          id: texId,
          meta: simMeta,
          status: 'fallback',
          error: reason,
          img: null,
          glTex: null,
          glRef: null,
          lastUsedFrame: ++frameSeq,
        };
        entries.set(texId, ent);
      } else if (ent) {
        try {
          ent.glRef?.deleteTexture?.(ent.glTex);
        } catch {}
        ent.glTex = null;
        ent.img = null;
        ent.status = 'fallback';
        ent.error = reason;
      }
      onStatusChange?.(getStatus());
    },
    clearSimulatedFailure(texId) {
      simulatedFailures.delete(texId);
      const ent = entries.get(texId);
      if (ent && ent.status === 'fallback') {
        ent.status = 'idle';
        ent.error = null;
      }
      onStatusChange?.(getStatus());
    },
    registerCatalogEntries,
    getSphereMaterial,
    getRingTexture,
    ensureTexture,
    evaluateTextureResolution,
    disposeUnused,
    disposeAll,
    onContextRestored,
    getStatus,
  };
}
