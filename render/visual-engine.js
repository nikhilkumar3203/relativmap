/**
 * RelativMap v9.0.0 Universal Visual Engine
 *
 * Shared, offline-first visual infrastructure reusing TIMEFLOW's proven WebGL2/1
 * shaders, mesh builders, and tier discipline across RelativMap's workspaces:
 *  - Scene lifecycle & WebGL2/WebGL1/Canvas2D fallback host with context-loss recovery
 *  - Resource registry guaranteeing clean GL buffer/texture/program disposal
 *  - Damped 3D Orbit Camera + pure ray-sphere coordinate picking & 3D projection helpers
 *  - Unified Single-Finger Tap/Drag + Two-Finger Pinch/Pan Gesture Controller
 * Shared Graphics Tier Manager (PERFORMANCE / BALANCED / HIGH) — NEVER degrades Float64 math
 *  - Responsive Canvas 2D Typography & Anti-Overlap Fit Helpers (fitCanvasText / drawFittedText / drawSplitHeader)
 *  - Optional Visual Annotation Overlay helper (never auto-mounted over viewports)
 */

import { GRAPHICS_TIERS, compileProgram, buildSphereMesh } from './timeflow-webgl.js';
import { ACCURACY_TIERS } from '../core/accuracy.js';
import { escapeHtml } from '../ui/badges.js';

export { GRAPHICS_TIERS, compileProgram, buildSphereMesh };

function measureCtxText(ctx, str) {
  if (typeof ctx?.measureText === 'function') {
    const w = ctx.measureText(str)?.width;
    if (Number.isFinite(w) && w >= 0) return w;
  }
  const m = String(ctx?.font || '').match(/([\d.]+)px/);
  const px = m ? Number(m[1]) : 10;
  const mono = String(ctx?.font || '').includes('monospace');
  return String(str).length * px * (mono ? 0.62 : 0.56);
}

/**
 * Truncates text cleanly with an ellipsis so Canvas 2D labels never clip past `maxWidth`.
 */
export function fitCanvasText(ctx, text, maxWidth, suffix = '…') {
  const s = String(text ?? '');
  if (!Number.isFinite(maxWidth) || maxWidth <= 8) return '';
  if (measureCtxText(ctx, s) <= maxWidth) return s;
  const sufW = measureCtxText(ctx, suffix);
  if (sufW >= maxWidth) return '';
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const sub = s.slice(0, mid).trimEnd();
    if (measureCtxText(ctx, sub) + sufW <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  const cut = s.slice(0, lo).trimEnd();
  return cut ? `${cut}${suffix}` : '';
}

function scaledFontStr(fontStr, targetPx) {
  const s = String(fontStr || '10px ui-monospace, monospace');
  if (/[\d.]+px/.test(s)) return s.replace(/[\d.]+px/, `${targetPx.toFixed(1)}px`);
  return `${targetPx.toFixed(1)}px sans-serif`;
}

/**
 * Aligns and fits a single-line Canvas 2D label inside `[pad..width-pad]` without clipping,
 * scaling font size down gracefully before truncating with an ellipsis.
 */
export function drawFittedText(ctx, text, x, y, maxWidth, align = 'left', minFontPx = 6.2) {
  if (!ctx || !Number.isFinite(maxWidth) || maxWidth <= 8) return '';
  const s = String(text ?? '');
  const prevFont = ctx.font;
  let curW = measureCtxText(ctx, s);
  if (curW > maxWidth) {
    const m = String(prevFont || '').match(/([\d.]+)px/);
    const origPx = m ? Number(m[1]) : 10;
    if (origPx > minFontPx) {
      const scaledPx = Math.max(minFontPx, (origPx * maxWidth) / Math.max(1, curW) * 0.98);
      ctx.font = scaledFontStr(prevFont, scaledPx);
      curW = measureCtxText(ctx, s);
    }
  }
  ctx.textAlign = align;
  const fitted = curW <= maxWidth ? s : fitCanvasText(ctx, s, maxWidth);
  if (fitted) ctx.fillText(fitted, x, y, maxWidth);
  ctx.font = prevFont;
  return fitted;
}

/**
 * Renders left header title + right epistemic/hint tag on the same header row without colliding on narrow mobile widths.
 */
export function drawSplitHeader(
  ctx,
  leftText,
  rightText,
  width,
  y = 16,
  {
    padX = 12,
    gap = 10,
    leftColor = '#9FB0C4',
    rightColor = '#94A3B8',
    leftFont = '600 10px ui-monospace, monospace',
    rightFont = '600 8.5px ui-monospace, monospace',
  } = {},
) {
  if (!ctx || width < 40) return;
  const prevFont = ctx.font;
  const usable = Math.max(24, width - padX * 2);
  let rightW = 0;
  let fittedRight = '';
  let usedRightFont = rightFont;
  if (rightText) {
    ctx.font = rightFont;
    const maxRightW = Math.min(usable * 0.44, Math.max(60, width * 0.4));
    let rW = measureCtxText(ctx, rightText);
    if (rW > maxRightW) {
      const m = String(rightFont || '').match(/([\d.]+)px/);
      const origPx = m ? Number(m[1]) : 8.5;
      if (origPx > 6.2) {
        usedRightFont = scaledFontStr(rightFont, Math.max(6.2, (origPx * maxRightW) / Math.max(1, rW) * 0.98));
        ctx.font = usedRightFont;
        rW = measureCtxText(ctx, rightText);
      }
    }
    fittedRight = rW <= maxRightW ? String(rightText) : fitCanvasText(ctx, rightText, maxRightW);
    rightW = fittedRight ? measureCtxText(ctx, fittedRight) : 0;
  }
  const leftMaxW = rightW > 0 ? Math.max(36, usable - rightW - gap) : usable;
  ctx.font = leftFont;
  ctx.fillStyle = leftColor;
  drawFittedText(ctx, leftText, padX, y, leftMaxW, 'left', 6.0);
  if (fittedRight) {
    ctx.font = usedRightFont;
    ctx.fillStyle = rightColor;
    ctx.textAlign = 'right';
    ctx.fillText(fittedRight, width - padX, y, rightW + 2);
  }
  ctx.font = prevFont;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export const VISUAL_RELATION_TYPES = Object.freeze({
  CALCULATION: 'calculation',
  DATASET: 'dataset',
  APPROXIMATION: 'approximation',
  EDUCATIONAL: 'educational',
});

export const TIER_PROFILES = Object.freeze({
  [GRAPHICS_TIERS.PERFORMANCE]: Object.freeze({
    id: GRAPHICS_TIERS.PERFORMANCE,
    label: 'Performance',
    maxDpr: 1.0,
    sphereLatBands: 20,
    sphereLonBands: 32,
    enableTextures: false,
    enableClouds: false,
    enableNightLights: false,
    enableAtmosphere: false,
    enableGlow: false,
    targetFpsHint: 30,
    precisionPreserved: true,
  }),
  [GRAPHICS_TIERS.BALANCED]: Object.freeze({
    id: GRAPHICS_TIERS.BALANCED,
    label: 'Balanced',
    maxDpr: 1.5,
    sphereLatBands: 32,
    sphereLonBands: 48,
    enableTextures: true,
    enableClouds: true,
    enableNightLights: true,
    enableAtmosphere: true,
    enableGlow: true,
    targetFpsHint: 45,
    precisionPreserved: true,
  }),
  [GRAPHICS_TIERS.HIGH]: Object.freeze({
    id: GRAPHICS_TIERS.HIGH,
    label: 'High Quality',
    maxDpr: 2.0,
    sphereLatBands: 44,
    sphereLonBands: 72,
    enableTextures: true,
    enableClouds: true,
    enableNightLights: true,
    enableAtmosphere: true,
    enableGlow: true,
    targetFpsHint: 60,
    precisionPreserved: true,
  }),
});

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * Normalizes visual object provenance so every scene entity discloses its model origin
 * and epistemic tier accurately.
 */
export function normalizeVisualObjectMeta(meta = {}) {
  const validTiers = Object.values(ACCURACY_TIERS);
  const validRelations = Object.values(VISUAL_RELATION_TYPES);
  return Object.freeze({
    id: String(meta.id || 'object'),
    label: String(meta.label || 'Celestial Object'),
    category: String(meta.category || 'object'),
    relation: validRelations.includes(meta.relation) ? meta.relation : VISUAL_RELATION_TYPES.CALCULATION,
    tier: validTiers.includes(meta.tier) ? meta.tier : ACCURACY_TIERS.EXACT_MODEL,
    dataSource: String(meta.dataSource || 'RelativMap deterministic Float64 physics engine'),
    summary: String(meta.summary || ''),
  });
}

/**
 * Shared graphics tier preference manager synced across 3D/2D renderers without
 * touching scientific precision.
 */
export function createVisualTierManager({
  initialTier = GRAPHICS_TIERS.BALANCED,
  storageAdapter = null,
  storageKey = 'relativmap.visualTier.v1',
} = {}) {
  const validSet = new Set(Object.values(GRAPHICS_TIERS));
  let currentTier = validSet.has(initialTier) ? initialTier : GRAPHICS_TIERS.BALANCED;
  const listeners = new Set();

  if (storageAdapter && typeof storageAdapter.get === 'function') {
    try {
      const saved = storageAdapter.get(storageKey);
      if (validSet.has(saved)) currentTier = saved;
    } catch {
      // Ignore unavailable storage
    }
  } else if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (validSet.has(saved)) currentTier = saved;
    } catch {
      // Ignore storage failures
    }
  }

  function set(nextTier) {
    if (!validSet.has(nextTier) || nextTier === currentTier) return false;
    currentTier = nextTier;
    if (storageAdapter && typeof storageAdapter.set === 'function') {
      try {
        storageAdapter.set(storageKey, currentTier);
      } catch {
        // Ignore quota/storage errors
      }
    } else if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(storageKey, currentTier);
      } catch {
        // Ignore quota/storage errors
      }
    }
    for (const fn of listeners) {
      try {
        fn(currentTier, TIER_PROFILES[currentTier]);
      } catch {
        // Ignore subscriber failure
      }
    }
    return true;
  }

  return {
    get: () => currentTier,
    getProfile: () => TIER_PROFILES[currentTier],
    set,
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    destroy() {
      listeners.clear();
    },
  };
}

/**
 * Pure right-handed 3D orbit basis in Z-up world coordinates (`lat = +90° -> +Z` North Pole):
 * - At `lonDeg = 0, latDeg = 0`, camera sits along `+X` looking toward origin (`forward = [-1, 0, 0]`).
 * - Returns `{ forward, right, up, camPos }`.
 */
export function computeOrbitBasis({ lonDeg = 0, latDeg = 20, distance = 3.0 } = {}) {
  const lon = lonDeg * DEG2RAD;
  const lat = Math.max(-89.5, Math.min(89.5, latDeg)) * DEG2RAD;
  const cl = Math.cos(lat);
  const sl = Math.sin(lat);
  const co = Math.cos(lon);
  const so = Math.sin(lon);

  // Camera position direction on unit sphere from origin
  const cx = cl * co;
  const cy = cl * so;
  const cz = sl;
  const camPos = [cx * distance, cy * distance, cz * distance];

  // Camera looks toward origin: forward = -camDir
  const fx = -cx;
  const fy = -cy;
  const fz = -cz;

  // right = normalize(forward x worldUp(0,0,1)) = (-sin(lon), cos(lon), 0)
  const rx = -so;
  const ry = co;
  const rz = 0;

  // up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  return {
    forward: [fx, fy, fz],
    right: [rx, ry, rz],
    up: [ux, uy, uz],
    camPos,
  };
}

/**
 * Pure perspective projection of a 3D world point `[x, y, z]` onto canvas pixels.
 */
export function projectPoint3D(
  worldPos,
  { basis, width = 360, height = 220, fovDeg = 42, panX = 0, panY = 0 } = {},
) {
  if (!basis || !worldPos) return null;
  const relX = worldPos[0] - basis.camPos[0];
  const relY = worldPos[1] - basis.camPos[1];
  const relZ = worldPos[2] - basis.camPos[2];

  const xCam = relX * basis.right[0] + relY * basis.right[1] + relZ * basis.right[2];
  const yCam = relX * basis.up[0] + relY * basis.up[1] + relZ * basis.up[2];
  const zCam = relX * basis.forward[0] + relY * basis.forward[1] + relZ * basis.forward[2];
  if (zCam <= 0.05) return null;

  const halfMin = Math.min(width, height) * 0.5;
  const fScale = halfMin / Math.tan((fovDeg * 0.5) * DEG2RAD);
  const px = width * 0.5 + panX + (xCam / zCam) * fScale;
  const py = height * 0.5 + panY - (yCam / zCam) * fScale;
  return { x: px, y: py, depth: zCam, xCam, yCam };
}

/**
 * Exact ray-sphere inverse pick converting pixel coordinates `(px, py)` back into
 * geographic `(latDeg, lonDeg)` on the unit sphere (or `null` if off-sphere).
 */
export function pickUnitSphereRay({
  px,
  py,
  width = 360,
  height = 220,
  fovDeg = 42,
  lonDeg = 0,
  latDeg = 20,
  distance = 3.0,
  panX = 0,
  panY = 0,
} = {}) {
  if (width <= 0 || height <= 0) return null;
  const basis = computeOrbitBasis({ lonDeg, latDeg, distance });
  const halfMin = Math.min(width, height) * 0.5;
  const fScale = halfMin / Math.tan((fovDeg * 0.5) * DEG2RAD);

  const ndcX = (px - (width * 0.5 + panX)) / fScale;
  const ndcY = ((height * 0.5 + panY) - py) / fScale;

  // Ray direction in world space (normalized)
  let dx = basis.forward[0] + ndcX * basis.right[0] + ndcY * basis.up[0];
  let dy = basis.forward[1] + ndcX * basis.right[1] + ndcY * basis.up[1];
  let dz = basis.forward[2] + ndcX * basis.right[2] + ndcY * basis.up[2];
  const dLen = Math.hypot(dx, dy, dz);
  if (dLen <= 1e-12) return null;
  dx /= dLen;
  dy /= dLen;
  dz /= dLen;

  const ox = basis.camPos[0];
  const oy = basis.camPos[1];
  const oz = basis.camPos[2];

  // Solve |O + t*D|^2 = 1 -> t^2 + 2*(O.D)*t + (|O|^2 - 1) = 0
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - 1.0;
  const disc = b * b - c;
  if (disc < 0) return null;

  const t = -b - Math.sqrt(disc);
  if (t <= 0) return null;

  const hx = ox + t * dx;
  const hy = oy + t * dy;
  const hz = oz + t * dz;

  const lat = Math.asin(Math.max(-1, Math.min(1, hz))) * RAD2DEG;
  let lon = Math.atan2(hy, hx) * RAD2DEG;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lat, lon, hitPos: [hx, hy, hz] };
}

/**
 * Shared smooth 3D orbit camera controller with focus glides, presets, and pan/zoom bounds.
 */
export function createOrbitCameraController(initial = {}) {
  const presets = {
    global: { lonDeg: 78, latDeg: 22, zoom: 1.0, panX: 0, panY: 0 },
    northern: { lonDeg: 0, latDeg: 52, zoom: 1.15, panX: 0, panY: 0 },
    equatorial: { lonDeg: 20, latDeg: 4, zoom: 1.25, panX: 0, panY: 0 },
    oblique: { lonDeg: -45, latDeg: 28, zoom: 1.05, panX: 0, panY: 0 },
    polar: { lonDeg: 0, latDeg: 84, zoom: 1.1, panX: 0, panY: 0 },
  };

  const defaults = {
    lonDeg: 86.18,
    latDeg: 22.8,
    zoom: 1.0,
    minZoom: 0.65,
    maxZoom: 7.0,
    baseDistance: 3.1,
    fovDeg: 42,
    panX: 0,
    panY: 0,
    sensitivity: 1.0,
    ...initial,
  };

  let state = { ...defaults };
  let target = null;

  function clampState() {
    while (state.lonDeg > 180) state.lonDeg -= 360;
    while (state.lonDeg < -180) state.lonDeg += 360;
    state.latDeg = Math.max(-86, Math.min(86, state.latDeg));
    state.zoom = Math.max(state.minZoom, Math.min(state.maxZoom, state.zoom));
    state.panX = Math.max(-240, Math.min(240, state.panX));
    state.panY = Math.max(-240, Math.min(240, state.panY));
  }

  function wrapLonDelta(from, to) {
    let d = ((to - from + 540) % 360) - 180;
    return d;
  }

  return {
    getState: () => ({ ...state, distance: state.baseDistance / Math.max(0.25, state.zoom) }),
    getBasis: () => computeOrbitBasis({
      lonDeg: state.lonDeg,
      latDeg: state.latDeg,
      distance: state.baseDistance / Math.max(0.25, state.zoom),
    }),
    orbitBy(dLonDeg, dLatDeg) {
      target = null;
      const scale = state.sensitivity / Math.max(0.65, Math.sqrt(state.zoom));
      state.lonDeg -= dLonDeg * scale;
      state.latDeg += dLatDeg * scale;
      clampState();
    },
    panBy(dx, dy) {
      target = null;
      state.panX += dx;
      state.panY += dy;
      clampState();
    },
    zoomBy(mult) {
      if (!Number.isFinite(mult) || mult <= 0) return;
      target = null;
      state.zoom *= mult;
      clampState();
    },
    setZoom(nextZoom) {
      if (!Number.isFinite(nextZoom)) return;
      target = null;
      state.zoom = nextZoom;
      clampState();
    },
    focusOn(lonDeg, latDeg, nextZoom = null, { instant = false } = {}) {
      const next = {
        lonDeg: Number.isFinite(lonDeg) ? lonDeg : state.lonDeg,
        latDeg: Math.max(-86, Math.min(86, Number.isFinite(latDeg) ? latDeg : state.latDeg)),
        zoom: Number.isFinite(nextZoom) ? Math.max(state.minZoom, Math.min(state.maxZoom, nextZoom)) : state.zoom,
        panX: 0,
        panY: 0,
      };
      if (instant || prefersReducedMotion()) {
        state = { ...state, ...next };
        clampState();
        target = null;
        return false;
      }
      target = next;
      return true;
    },
    setPreset(presetNameOrObj, opts = {}) {
      const p = typeof presetNameOrObj === 'string' ? presets[presetNameOrObj] : presetNameOrObj;
      if (!p) return false;
      return this.focusOn(p.lonDeg, p.latDeg, p.zoom ?? state.zoom, opts);
    },
    step(dt_s = 0.016) {
      if (!target) return false;
      const alpha = 1 - Math.exp(-9.0 * Math.max(0.001, Math.min(0.1, dt_s)));
      const dLon = wrapLonDelta(state.lonDeg, target.lonDeg);
      const dLat = target.latDeg - state.latDeg;
      const dZoom = target.zoom - state.zoom;
      const dPx = target.panX - state.panX;
      const dPy = target.panY - state.panY;

      state.lonDeg += dLon * alpha;
      state.latDeg += dLat * alpha;
      state.zoom += dZoom * alpha;
      state.panX += dPx * alpha;
      state.panY += dPy * alpha;
      clampState();

      if (
        Math.abs(dLon) < 0.04 &&
        Math.abs(dLat) < 0.04 &&
        Math.abs(dZoom) < 0.003 &&
        Math.abs(dPx) < 0.5 &&
        Math.abs(dPy) < 0.5
      ) {
        state = { ...state, ...target };
        clampState();
        target = null;
        return false;
      }
      return true;
    },
    isTransitioning: () => Boolean(target),
    reset(opts = {}) {
      return this.focusOn(defaults.lonDeg, defaults.latDeg, defaults.zoom, opts);
    },
  };
}

/**
 * Unified single-pointer + multi-touch pinch/pan + wheel gesture recognizer.
 * Guarantees crisp tap vs drag arbitration and zero phantom taps after two-finger pinch.
 */
export function createUnifiedPointerController(
  element,
  {
    tapSlopPx = 10,
    dragSlopPx = 4,
    onTap = null,
    onDrag = null,
    onPinch = null,
    onWheel = null,
    onHover = null,
    onGestureStart = null,
    onGestureEnd = null,
    capturePointer = true,
  } = {},
) {
  const pointers = new Map();
  let singleMoved = 0;
  let lastSingle = null;
  let multiHadPinch = false;
  let prevPinch = null;
  let destroyed = false;

  const computeTwoFingerMetrics = () => {
    const pts = Array.from(pointers.values());
    const a = pts[0];
    const b = pts[1];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    return { dist: Math.max(4, dist), midX, midY };
  };

  const onPointerDown = (e) => {
    if (destroyed) return;
    const id = e.pointerId ?? 1;
    const x = Number(e.clientX) || 0;
    const y = Number(e.clientY) || 0;
    pointers.set(id, { x, y, startX: x, startY: y });
    if (capturePointer) element?.setPointerCapture?.(id);

    if (pointers.size === 1) {
      singleMoved = 0;
      lastSingle = { x, y };
      multiHadPinch = false;
      prevPinch = null;
      onGestureStart?.({ pointerCount: 1, clientX: x, clientY: y });
    } else if (pointers.size === 2) {
      multiHadPinch = true;
      prevPinch = computeTwoFingerMetrics();
      onGestureStart?.({ pointerCount: 2, clientX: prevPinch.midX, clientY: prevPinch.midY });
    }
  };

  const onPointerMove = (e) => {
    if (destroyed) return;
    const id = e.pointerId ?? 1;
    const x = Number(e.clientX) || 0;
    const y = Number(e.clientY) || 0;

    if (!pointers.has(id)) {
      onHover?.({ clientX: x, clientY: y });
      return;
    }

    const rec = pointers.get(id);
    rec.x = x;
    rec.y = y;

    if (pointers.size >= 2) {
      multiHadPinch = true;
      const cur = computeTwoFingerMetrics();
      if (prevPinch) {
        const scaleFactor = cur.dist / prevPinch.dist;
        const panDx = cur.midX - prevPinch.midX;
        const panDy = cur.midY - prevPinch.midY;
        onPinch?.({
          scaleFactor,
          panDx,
          panDy,
          midpointX: cur.midX,
          midpointY: cur.midY,
          distance: cur.dist,
        });
      }
      prevPinch = cur;
      return;
    }

    if (lastSingle && !multiHadPinch) {
      const dx = x - lastSingle.x;
      const dy = y - lastSingle.y;
      const totalDx = x - rec.startX;
      const totalDy = y - rec.startY;
      singleMoved = Math.max(singleMoved, Math.hypot(totalDx, totalDy));
      if (singleMoved >= dragSlopPx) {
        lastSingle = { x, y };
        onDrag?.({ dx, dy, totalDx, totalDy, clientX: x, clientY: y });
      }
    }
  };

  const handleRelease = (e, allowTap) => {
    const id = e.pointerId ?? 1;
    const x = Number(e.clientX) || 0;
    const y = Number(e.clientY) || 0;
    const hadRecord = pointers.has(id);
    pointers.delete(id);

    if (pointers.size < 2) prevPinch = null;
    if (pointers.size === 0) {
      if (allowTap && hadRecord && !multiHadPinch && singleMoved < tapSlopPx) {
        onTap?.({ clientX: x, clientY: y });
      }
      lastSingle = null;
      singleMoved = 0;
      multiHadPinch = false;
      onGestureEnd?.({ clientX: x, clientY: y });
    }
  };

  const onPointerUp = (e) => {
    if (!destroyed) handleRelease(e, true);
  };
  const onPointerCancel = (e) => {
    if (!destroyed) handleRelease(e, false);
  };

  const onWheelEvt = (e) => {
    if (destroyed || !Number.isFinite(e.deltaY) || e.deltaY === 0) return;
    e.preventDefault?.();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    onWheel?.({ factor, deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY });
  };

  element?.addEventListener?.('pointerdown', onPointerDown);
  element?.addEventListener?.('pointermove', onPointerMove);
  element?.addEventListener?.('pointerup', onPointerUp);
  element?.addEventListener?.('pointercancel', onPointerCancel);
  element?.addEventListener?.('wheel', onWheelEvt, { passive: false });

  return {
    getPointerCount: () => pointers.size,
    destroy() {
      destroyed = true;
      pointers.clear();
      element?.removeEventListener?.('pointerdown', onPointerDown);
      element?.removeEventListener?.('pointermove', onPointerMove);
      element?.removeEventListener?.('pointerup', onPointerUp);
      element?.removeEventListener?.('pointercancel', onPointerCancel);
      element?.removeEventListener?.('wheel', onWheelEvt);
    },
  };
}

/**
 * Shared WebGL2/WebGL1 + Canvas 2D lifecycle host handling resizing, DPR clamping,
 * rAF coalescing, GL resource cleanup, and `webglcontextlost`/`webglcontextrestored`.
 */
export function createVisualSceneHost(
  glCanvas,
  {
    tierManager = null,
    preferWebGL = true,
    onInitGL = null,
    onDisposeGL = null,
    onRenderGL = null,
    onRender2D = null,
    onResize = null,
    onContextStatusChange = null,
  } = {},
) {
  let gl = null;
  let isWebGL2 = false;
  let contextLost = false;
  let destroyed = false;
  let rafId = null;
  let drawQueued = false;
  let width = 360;
  let height = 220;
  let dpr = 1;

  const trackedPrograms = new Set();
  const trackedBuffers = new Set();
  const trackedTextures = new Set();

  function getProfile() {
    return tierManager ? tierManager.getProfile() : TIER_PROFILES[GRAPHICS_TIERS.BALANCED];
  }

  const initRect = glCanvas?.parentElement?.getBoundingClientRect?.();
  if (initRect && initRect.width >= 10 && initRect.height >= 10) {
    width = initRect.width;
    height = initRect.height;
    dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, getProfile().maxDpr);
  }

  function disposeTrackedGL() {
    if (!gl) {
      trackedPrograms.clear();
      trackedBuffers.clear();
      trackedTextures.clear();
      return;
    }
    try {
      onDisposeGL?.(gl);
    } catch {
      // Ignore cleanup hooks during context loss
    }
    for (const p of trackedPrograms) {
      try {
        gl.deleteProgram?.(p);
      } catch {
        // Ignore lost context
      }
    }
    for (const b of trackedBuffers) {
      try {
        gl.deleteBuffer?.(b);
      } catch {
        // Ignore lost context
      }
    }
    for (const t of trackedTextures) {
      try {
        gl.deleteTexture?.(t);
      } catch {
        // Ignore lost context
      }
    }
    trackedPrograms.clear();
    trackedBuffers.clear();
    trackedTextures.clear();
  }

  function tryInitGL() {
    const profile = getProfile();
    if (!preferWebGL || !glCanvas || typeof glCanvas.getContext !== 'function' || profile.id === GRAPHICS_TIERS.PERFORMANCE) {
      return false;
    }
    if (!gl) {
      const attrs = { alpha: true, antialias: profile.maxDpr > 1, depth: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
      gl = glCanvas.getContext('webgl2', attrs);
      isWebGL2 = Boolean(gl);
      if (!gl) {
        gl = glCanvas.getContext('webgl', attrs) || glCanvas.getContext('experimental-webgl', attrs);
        isWebGL2 = false;
      }
    }
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
      return false;
    }
    if (typeof onInitGL === 'function') {
      const ok = onInitGL(gl, { isWebGL2, profile, registry });
      return ok !== false;
    }
    return true;
  }

  const registry = {
    trackProgram(prog) {
      if (prog) trackedPrograms.add(prog);
      return prog;
    },
    trackBuffer(buf) {
      if (buf) trackedBuffers.add(buf);
      return buf;
    },
    trackTexture(tex) {
      if (tex) trackedTextures.add(tex);
      return tex;
    },
  };

  let glReady = tryInitGL();

  function activeMode() {
    const profile = getProfile();
    if (profile.id === GRAPHICS_TIERS.PERFORMANCE) return 'canvas2d';
    if (!glReady || contextLost || !gl) return 'canvas2d';
    return isWebGL2 ? 'webgl2' : 'webgl1';
  }

  function notifyStatus() {
    onContextStatusChange?.({
      api: activeMode(),
      contextLost,
      tier: getProfile().id,
      width,
      height,
      dpr,
    });
  }

  function resize() {
    if (destroyed) return false;
    const rect = glCanvas?.parentElement?.getBoundingClientRect?.();
    if (!rect || rect.width < 10 || rect.height < 10) return false;
    const profile = getProfile();
    dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, profile.maxDpr);
    width = rect.width;
    height = rect.height;
    if (glCanvas) {
      glCanvas.width = Math.round(width * dpr);
      glCanvas.height = Math.round(height * dpr);
    }
    onResize?.({ width, height, dpr, api: activeMode() });
    drawNow();
    return true;
  }

  function drawNow() {
    drawQueued = false;
    if (destroyed) return;
    const mode = activeMode();
    const profile = getProfile();
    if (mode !== 'canvas2d' && gl && typeof onRenderGL === 'function') {
      gl.viewport?.(0, 0, glCanvas.width || Math.round(width * dpr), glCanvas.height || Math.round(height * dpr));
      onRenderGL(gl, { width, height, dpr, profile, isWebGL2, api: mode });
    }
    if (typeof onRender2D === 'function') {
      onRender2D({ width, height, dpr, profile, api: mode, webglActive: mode !== 'canvas2d' });
    }
  }

  function requestDraw() {
    if (destroyed) return;
    if (typeof requestAnimationFrame !== 'function') {
      drawNow();
      return;
    }
    if (drawQueued) return;
    drawQueued = true;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      drawNow();
    });
  }

  const onContextLost = (e) => {
    e?.preventDefault?.();
    contextLost = true;
    disposeTrackedGL();
    glReady = false;
    notifyStatus();
    drawNow();
  };

  const onContextRestored = () => {
    contextLost = false;
    glReady = tryInitGL();
    notifyStatus();
    drawNow();
  };

  glCanvas?.addEventListener?.('webglcontextlost', onContextLost, false);
  glCanvas?.addEventListener?.('webglcontextrestored', onContextRestored, false);

  const ro = typeof ResizeObserver !== 'undefined' && glCanvas?.parentElement ? new ResizeObserver(() => resize()) : null;
  if (ro && glCanvas?.parentElement) ro.observe(glCanvas.parentElement);

  const onOrientation = () => resize();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('orientationchange', onOrientation);
  }

  const unsubTier = tierManager
    ? tierManager.subscribe(() => {
        if (destroyed) return;
        const prof = getProfile();
        if (prof.id === GRAPHICS_TIERS.PERFORMANCE) {
          disposeTrackedGL();
          glReady = false;
        } else if (!contextLost) {
          glReady = tryInitGL();
        }
        notifyStatus();
        resize();
      })
    : null;

  notifyStatus();

  return {
    resize,
    drawNow,
    requestDraw,
    getGL: () => gl,
    getRegistry: () => registry,
    getDiagnostics: () => ({
      api: activeMode(),
      contextLost,
      webglSupported: Boolean(gl),
      isWebGL2,
      tier: getProfile().id,
      width,
      height,
      dpr,
      trackedResources: {
        programs: trackedPrograms.size,
        buffers: trackedBuffers.size,
        textures: trackedTextures.size,
      },
    }),
    destroy() {
      destroyed = true;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      drawQueued = false;
      unsubTier?.();
      ro?.disconnect();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('orientationchange', onOrientation);
      }
      glCanvas?.removeEventListener?.('webglcontextlost', onContextLost);
      glCanvas?.removeEventListener?.('webglcontextrestored', onContextRestored);
      disposeTrackedGL();
      gl = null;
    },
  };
}

/**
 * Optional visual annotation helper. Workspaces no longer auto-mount this over viewports;
 * live causal summaries stay in `.rm-viewport-summary` and the `Insight` drawer below.
 */
export function createVisualAnnotationOverlay(containerEl) {
  if (!containerEl || !containerEl.ownerDocument) {
    return { setStory() {}, clear() {}, destroy() {} };
  }
  const el = containerEl.ownerDocument.createElement('div');
  el.className = 'rm-story-overlay';
  el.style.display = 'none';
  el.setAttribute('aria-live', 'polite');
  containerEl.appendChild(el);

  return {
    el,
    setStory({ title = '', detail = '', badge = '' } = {}) {
      if (!title && !detail) {
        el.style.display = 'none';
        el.innerHTML = '';
        return;
      }
      el.style.display = '';
      el.innerHTML = `
        <div class="rm-story-head">
          <span class="rm-story-title">${escapeHtml(title)}</span>
          ${badge ? `<span class="rm-story-tier mono">${escapeHtml(badge)}</span>` : ''}
        </div>
        ${detail ? `<div class="rm-story-detail">${escapeHtml(detail)}</div>` : ''}
      `;
    },
    clear() {
      el.style.display = 'none';
      el.innerHTML = '';
    },
    destroy() {
      if (el.parentElement && typeof el.parentElement.removeChild === 'function') {
        el.parentElement.removeChild(el);
      }
    },
  };
}
