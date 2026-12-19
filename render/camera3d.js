/**
 * Zero-dependency 3D Spherical Trackball & Perspective Camera for TIMEFLOW (Canvas 2D & WebGL).
 * Performs Float64 camera-relative origin subtraction before 3D projection so
 * kilometer-scale LEO / lunar / asteroid / spacecraft inspection stays rock-steady
 * at 1 AU+ heliocentric coordinates without floating-point jitter.
 */

export const TIMEFLOW_SCALE_MODES = Object.freeze([
  { id: 'enhanced', label: 'Enhanced', summary: 'True 1:1 AU distances, scaled readable planet disks (explicit factor shown).' },
  { id: 'physical', label: 'True 1:1', summary: 'Unmodified 1:1 AU distances & physical planet radii (sub-pixel crosshair reticles).' },
  { id: 'log', label: 'Log Radial', summary: 'True 3D directions with logarithmic radial scaling r\' = 2.4*ln(1 + 2.2*r_AU).' },
  { id: 'local', label: 'Local Focus', summary: 'Origin shifted onto focused body (Earth-Moon-ISS, Galilean moons, Saturn rings).' },
  { id: 'schematic', label: 'Schematic', summary: 'Uniformly spaced radial shells preserving true ecliptic phase angles & inclinations.' },
]);

export const CAMERA_PRESETS = Object.freeze([
  { id: 'solar-overview', label: 'Overview', targetFocus: 'sun' },
  { id: 'top-down', label: 'Top-Down', targetFocus: null },
  { id: 'edge-on', label: 'Inclination', targetFocus: null },
  { id: 'outer-system', label: 'Outer Giants', targetFocus: 'sun' },
  { id: 'earth-moon', label: 'Earth–Moon', targetFocus: 'earth' },
  { id: 'jovian-system', label: 'Jupiter Moons', targetFocus: 'jupiter' },
  { id: 'saturn-rings', label: 'Saturn Rings', targetFocus: 'saturn' },
]);

export const ZOOM_LEVELS = Object.freeze([
  { id: 'overview', label: 'Overview', fillFraction: null },
  { id: 'regional', label: 'Regional', fillFraction: 0.08 },
  { id: 'approach', label: 'Approach', fillFraction: 0.24 },
  { id: 'closeup', label: 'Close-Up', fillFraction: 0.56 },
  { id: 'extreme', label: 'Extreme', fillFraction: 0.80 },
]);

const AU_M_DEFAULT = 1.495978707e11;

export const SCHEMATIC_ORDER = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'mars',
  'vesta',
  'ceres',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
  'eris',
];

/**
 * Exact perspective camera distance for a target bounding radius to subtend
 * `fillFraction` of the limiting minor viewport dimension (`Math.min(width, height)`).
 */
export function computeDistanceForFill(radiusAU, fillFraction = 0.56, fovDeg = 46) {
  const r = Math.max(1e-13, Number(radiusAU) || 1e-13);
  const f = Math.max(0.02, Math.min(0.95, Number(fillFraction) || 0.56));
  const halfFov = ((Math.max(3.5, Math.min(100, fovDeg)) * 0.5) * Math.PI) / 180;
  const denom = f * Math.tan(halfFov);
  return r * Math.sqrt(1 + 1 / Math.max(1e-9, denom * denom));
}

/**
 * Dual-body smart framing: encloses both selectedId and referenceId simultaneously inside FOV.
 */
export function computeDualBodyFraming(
  metaA,
  stateA,
  metaB,
  stateB,
  { fov_deg = 46, auM = AU_M_DEFAULT } = {},
) {
  if (!stateA?.rVec || !stateB?.rVec) return null;
  const aAU = [stateA.rVec[0] / auM, stateA.rVec[1] / auM, stateA.rVec[2] / auM];
  const bAU = [stateB.rVec[0] / auM, stateB.rVec[1] / auM, stateB.rVec[2] / auM];
  const sepAU = Math.hypot(bAU[0] - aAU[0], bAU[1] - aAU[1], bAU[2] - aAU[2]);
  const rA = (Number(metaA?.radius_m) || 1e6) / auM;
  const rB = (Number(metaB?.radius_m) || 1e6) / auM;
  const boundAU = Math.max(rA * 2.5, rB * 2.5, sepAU * 0.62 + Math.max(rA, rB));
  const dx = bAU[0] - aAU[0];
  const dy = bAU[1] - aAU[1];
  const sepYaw = Math.atan2(dy, dx);
  const midAU = [0.5 * (aAU[0] + bAU[0]), 0.5 * (aAU[1] + bAU[1]), 0.5 * (aAU[2] + bAU[2])];
  return {
    midpointAU: midAU,
    separationAU: sepAU,
    distanceAU: computeDistanceForFill(boundAU, 0.72, fov_deg),
    yaw_rad: sepYaw + Math.PI * 0.35,
    pitch_rad: 0.38,
  };
}

/**
 * Compute viewport-aware, category-adapted visual bounding radii, safe zoom bounds,
 * and five discrete zoom distances (`overview` -> `extreme`) for any celestial object.
 */
export function computeObjectFramingInfo(
  bodyMeta = null,
  {
    viewportWidth = 360,
    viewportHeight = 520,
    fov_deg = 46,
    scaleMode = 'enhanced',
    maxMoonOrbit_AU = null,
  } = {},
) {
  const r_m = Math.max(0.5, Number(bodyMeta?.radius_m) || 6371000);
  const rAU = r_m / AU_M_DEFAULT;
  const kind = bodyMeta?.kind || (bodyMeta?.isArtificial ? 'spacecraft' : 'planet');
  const isRinged = Number.isFinite(bodyMeta?.ringOuterRadius_m) && bodyMeta.ringOuterRadius_m > r_m;

  // Extended visual bounding radius prevents cropping Saturn's rings, comet coma/tail envelopes,
  // and small multi-module spacecraft structures while Extreme tier inspects the core body.
  let boundRadius_m = r_m;
  let extremeRadius_m = r_m;
  if (isRinged) {
    boundRadius_m = bodyMeta.ringOuterRadius_m;
    // Extreme Saturn frames ~1.45x planet radius (inner B/C rings + belt structure) cleanly
    extremeRadius_m = bodyMeta.id === 'saturn' ? r_m * 1.48 : r_m * 1.25;
  } else if (kind === 'comet') {
    boundRadius_m = Math.max(r_m * 4.5, 18000);
    extremeRadius_m = r_m * 1.4;
  } else if (kind === 'spacecraft' || bodyMeta?.isArtificial) {
    // ISS (54m half-span) vs HST (6.6m -> ~10m boom), JWST (10.1m), Voyager (~10m magnetometer)
    boundRadius_m = Math.max(r_m, 10.5);
    extremeRadius_m = Math.max(r_m, 7.5);
  }

  const boundAU = boundRadius_m / AU_M_DEFAULT;
  const extremeAU = extremeRadius_m / AU_M_DEFAULT;

  // Keep camera strictly exterior to surface / dense cloud-top so spheres never invert/clip
  const minDistAU = Math.max(1e-10, rAU * (kind === 'asteroid' || kind === 'comet' || kind === 'spacecraft' ? 1.55 : 1.48));
  const maxDistAU = 1200;

  // Minor-axis safety guarantees framing stays uncropped in both portrait and landscape phones
  const aspectRatio = viewportWidth > 0 && viewportHeight > 0 ? viewportWidth / viewportHeight : 1;
  const aspectPad = aspectRatio < 0.72 && isRinged ? 1.08 : 1.0;

  const extremeDistAU = Math.max(minDistAU, computeDistanceForFill(extremeAU, 0.80, fov_deg));
  const closeupDistAU = Math.max(minDistAU, computeDistanceForFill(boundAU, 0.56, fov_deg) * aspectPad);
  const approachDistAU = Math.max(closeupDistAU * 1.5, computeDistanceForFill(boundAU, 0.24, fov_deg) * aspectPad);

  let regionalDistAU;
  if (bodyMeta?.id === 'sun') {
    regionalDistAU = 2.4;
  } else if (Number.isFinite(maxMoonOrbit_AU) && maxMoonOrbit_AU > boundAU * 2) {
    regionalDistAU = computeDistanceForFill(maxMoonOrbit_AU, 0.68, fov_deg);
  } else if (kind === 'planet' || kind === 'dwarf-planet') {
    regionalDistAU = Math.max(approachDistAU * 2.5, rAU * 45);
  } else if (kind === 'moon') {
    regionalDistAU = Math.max(approachDistAU * 2.2, 0.004);
  } else if (kind === 'spacecraft') {
    regionalDistAU = bodyMeta?.id === 'jwst' ? 0.032 : bodyMeta?.parentId === 'earth' ? 0.00028 : 4.5;
  } else {
    // Asteroids & Comets: local perihelion / NEO neighborhood
    regionalDistAU = Math.max(approachDistAU * 4.0, 0.06);
  }

  const overviewDistAU = scaleMode === 'log' ? 14 : scaleMode === 'schematic' ? 18 : 6.8;

  return {
    radiusAU: rAU,
    boundRadiusAU: boundAU,
    minDistAU,
    maxDistAU,
    distances: {
      overview: overviewDistAU,
      regional: regionalDistAU,
      approach: approachDistAU,
      closeup: closeupDistAU,
      extreme: extremeDistAU,
    },
  };
}

export function createCamera3D(initial = {}) {
  const state = {
    yaw_rad: -0.75,
    pitch_rad: 0.56,
    distance: 6.8, // scene units (default ~6.8 AU framing inner+Jupiter cleanly)
    minDistance: 1e-10,
    maxDistance: 1200,
    panRight: 0,
    panUp: 0,
    viewportOffsetY_px: 0,
    fov_deg: 46,
    sensitivity: 1.0,
    scaleMode: 'enhanced',
    focusId: 'sun',
    viewPreset: 'solar-overview',
    zoomLevel: 'overview',
    customBasis: null,
    ...initial,
  };

  function clampPitch(p) {
    return Math.max(-1.55, Math.min(1.55, p));
  }

  function clampDistance(d) {
    const lo = Math.max(1e-11, Number(state.minDistance) || 1e-10);
    const hi = Math.max(lo * 10, Number(state.maxDistance) || 1200);
    return Math.max(lo, Math.min(hi, d));
  }

  let activeTransition = null;

  const POSITIONAL_KEYS = ['yaw_rad', 'pitch_rad', 'distance', 'panRight', 'panUp', 'focusId'];

  function setState(patch, { preserveTransition = false } = {}) {
    if (!patch || typeof patch !== 'object') return;
    if (!preserveTransition && POSITIONAL_KEYS.some((k) => k in patch)) {
      activeTransition = null;
    }
    Object.assign(state, patch);
    state.pitch_rad = clampPitch(state.pitch_rad);
    state.distance = clampDistance(state.distance);
    if ('sensitivity' in patch) {
      state.sensitivity = Math.max(0.35, Math.min(2.5, Number(state.sensitivity) || 1.0));
    }
  }

  function setSensitivity(val) {
    state.sensitivity = Math.max(0.35, Math.min(2.5, Number(val) || 1.0));
  }

  function setLimits({ minDistance = null, maxDistance = null } = {}) {
    if (Number.isFinite(minDistance) && minDistance > 0) state.minDistance = minDistance;
    if (Number.isFinite(maxDistance) && maxDistance > 0) state.maxDistance = maxDistance;
    state.distance = clampDistance(state.distance);
  }

  function orbit(dYaw_rad, dPitch_rad) {
    activeTransition = null;
    state.yaw_rad += dYaw_rad;
    state.pitch_rad = clampPitch(state.pitch_rad + dPitch_rad);
  }

  function zoomByFactor(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    activeTransition = null;
    state.distance = clampDistance(state.distance * factor);
    state.zoomLevel = 'custom';
  }

  function pan(dxScreenUnits, dyScreenUnits) {
    activeTransition = null;
    state.panRight += dxScreenUnits;
    state.panUp += dyScreenUnits;
  }

  function resolveSunlitAngles(sunDir, fallbackYaw = -0.58, fallbackPitch = 0.34) {
    if (!Array.isArray(sunDir) || sunDir.length < 2) {
      return { yaw: fallbackYaw, pitch: fallbackPitch };
    }
    const len = Math.hypot(sunDir[0], sunDir[1], sunDir[2] || 0);
    if (!Number.isFinite(len) || len < 1e-12) {
      return { yaw: fallbackYaw, pitch: fallbackPitch };
    }
    // Orient camera ~32 deg (0.56 rad) off sunward vector so body shows crisp 3/4 lit phase + terminator
    const sunYaw = Math.atan2(sunDir[1], sunDir[0]);
    return { yaw: sunYaw + 0.56, pitch: fallbackPitch };
  }

  function computePresetTarget(
    presetId,
    {
      focusId = null,
      radius_m = null,
      ringOuterRadius_m = null,
      kind = null,
      bodyMeta = null,
      viewportWidth = 360,
      viewportHeight = 520,
      sunDir = null,
      maxMoonOrbit_AU = null,
      zoomLevel = null,
    } = {},
  ) {
    const resolvedMeta = bodyMeta ?? (
      focusId
        ? {
            id: focusId,
            radius_m: radius_m ?? (focusId === 'sun' ? 695700000 : 6371000),
            ringOuterRadius_m: ringOuterRadius_m ?? (focusId === 'saturn' ? 136775000 : focusId === 'uranus' ? 51149000 : null),
            kind: kind ?? (['iss', 'hubble', 'jwst', 'voyager-1', 'voyager-2'].includes(focusId) ? 'spacecraft' : focusId === 'sun' ? 'star' : 'planet'),
            isArtificial: ['iss', 'hubble', 'jwst', 'voyager-1', 'voyager-2'].includes(focusId),
          }
        : null
    );
    const framing = computeObjectFramingInfo(resolvedMeta, {
      viewportWidth,
      viewportHeight,
      fov_deg: state.fov_deg,
      scaleMode: state.scaleMode,
      maxMoonOrbit_AU,
    });

    const next = {
      yaw_rad: state.yaw_rad,
      pitch_rad: state.pitch_rad,
      distance: state.distance,
      minDistance: 1e-10,
      maxDistance: 1200,
      panRight: 0,
      panUp: 0,
      scaleMode: state.scaleMode,
      focusId: state.focusId,
      viewPreset: presetId,
      zoomLevel: zoomLevel ?? state.zoomLevel,
    };

    if (presetId === 'solar-overview' || presetId === 'zoom-overview') {
      next.focusId = 'sun';
      next.scaleMode = next.scaleMode === 'local' ? 'enhanced' : next.scaleMode;
      next.yaw_rad = -0.75;
      next.pitch_rad = 0.56;
      next.distance = next.scaleMode === 'log' ? 14 : next.scaleMode === 'schematic' ? 18 : 6.8;
      next.zoomLevel = 'overview';
    } else if (presetId === 'top-down') {
      next.yaw_rad = 0;
      next.pitch_rad = 1.54;
      next.distance = next.scaleMode === 'log' ? 15 : 8.5;
      next.zoomLevel = 'overview';
    } else if (presetId === 'edge-on') {
      next.yaw_rad = 0.2;
      next.pitch_rad = 0.04;
      next.distance = 6.2;
      next.zoomLevel = 'overview';
    } else if (presetId === 'outer-system') {
      next.focusId = 'sun';
      if (next.scaleMode === 'local') next.scaleMode = 'enhanced';
      next.yaw_rad = -0.85;
      next.pitch_rad = 0.52;
      next.distance = next.scaleMode === 'log' ? 20 : next.scaleMode === 'schematic' ? 24 : 72;
      next.zoomLevel = 'overview';
    } else if (presetId === 'earth-moon') {
      next.focusId = 'earth';
      next.scaleMode = 'local';
      next.yaw_rad = -0.6;
      next.pitch_rad = 0.48;
      next.minDistance = computeObjectFramingInfo({ id: 'earth', radius_m: 6371000, kind: 'planet' }).minDistAU;
      next.distance = computeDistanceForFill(384400000 / AU_M_DEFAULT, 0.70, state.fov_deg);
      next.zoomLevel = 'regional';
    } else if (presetId === 'jovian-system') {
      next.focusId = 'jupiter';
      next.scaleMode = 'local';
      next.yaw_rad = -0.5;
      next.pitch_rad = 0.42;
      next.minDistance = computeObjectFramingInfo({ id: 'jupiter', radius_m: 69911000, kind: 'planet' }).minDistAU;
      next.distance = computeDistanceForFill(1882709000 / AU_M_DEFAULT, 0.72, state.fov_deg);
      next.zoomLevel = 'regional';
    } else if (presetId === 'saturn-rings') {
      next.focusId = 'saturn';
      next.scaleMode = 'local';
      const satInfo = computeObjectFramingInfo({
        id: 'saturn',
        radius_m: 58232000,
        ringOuterRadius_m: 136775000,
        kind: 'planet',
      }, { viewportWidth, viewportHeight, fov_deg: state.fov_deg });
      next.yaw_rad = -0.65;
      next.pitch_rad = 0.42;
      next.minDistance = satInfo.minDistAU;
      next.distance = satInfo.distances.closeup;
      next.zoomLevel = 'closeup';
    } else if (presetId === 'zoom-regional' && focusId) {
      next.focusId = focusId;
      next.scaleMode = 'local';
      const ang = resolveSunlitAngles(sunDir, -0.6, 0.45);
      next.yaw_rad = ang.yaw;
      next.pitch_rad = ang.pitch;
      next.minDistance = framing.minDistAU;
      next.distance = framing.distances.regional;
      next.zoomLevel = 'regional';
    } else if ((presetId === 'focus-selected' || presetId === 'zoom-approach') && focusId) {
      next.focusId = focusId;
      next.scaleMode = 'local';
      const ang = resolveSunlitAngles(sunDir, -0.6, 0.40);
      next.yaw_rad = ang.yaw;
      next.pitch_rad = ang.pitch;
      next.minDistance = framing.minDistAU;
      next.distance = framing.distances.approach;
      next.zoomLevel = 'approach';
    } else if ((presetId === 'closeup-selected' || presetId === 'zoom-closeup') && focusId) {
      next.focusId = focusId;
      next.scaleMode = 'local';
      const defaultPitch = resolvedMeta?.ringOuterRadius_m ? 0.38 : 0.30;
      const ang = resolveSunlitAngles(sunDir, -0.58, defaultPitch);
      next.yaw_rad = ang.yaw;
      next.pitch_rad = ang.pitch;
      next.minDistance = framing.minDistAU;
      next.distance = framing.distances.closeup;
      next.zoomLevel = 'closeup';
    } else if (presetId === 'zoom-extreme' && focusId) {
      next.focusId = focusId;
      next.scaleMode = 'local';
      const defaultPitch = resolvedMeta?.ringOuterRadius_m ? 0.34 : 0.24;
      const ang = resolveSunlitAngles(sunDir, -0.58, defaultPitch);
      next.yaw_rad = ang.yaw;
      next.pitch_rad = ang.pitch;
      next.minDistance = framing.minDistAU;
      next.distance = framing.distances.extreme;
      next.zoomLevel = 'extreme';
    }

    return next;
  }

  function applyPreset(presetId, opts = {}) {
    activeTransition = null;
    Object.assign(state, computePresetTarget(presetId, opts));
    state.distance = clampDistance(state.distance);
  }

  function flyToPreset(presetId, { durationMs = 340, nowMs = null, ...opts } = {}) {
    const target = computePresetTarget(presetId, opts);
    if (!durationMs || durationMs <= 0) {
      applyPreset(presetId, opts);
      return false;
    }
    const startMs = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    // Lock focus, scaleMode & distance bounds up front so Float64 subtraction never jumps mid-flight
    state.focusId = target.focusId;
    state.scaleMode = target.scaleMode;
    state.viewPreset = target.viewPreset;
    state.zoomLevel = target.zoomLevel;
    state.minDistance = target.minDistance;
    state.maxDistance = target.maxDistance;
    let dYaw = (target.yaw_rad - state.yaw_rad) % (Math.PI * 2);
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    if (dYaw < -Math.PI) dYaw += Math.PI * 2;

    activeTransition = {
      startMs,
      durationMs,
      fromYaw: state.yaw_rad,
      dYaw,
      fromPitch: state.pitch_rad,
      toPitch: target.pitch_rad,
      fromLogDist: Math.log(Math.max(1e-12, state.distance)),
      toLogDist: Math.log(Math.max(1e-12, target.distance)),
      fromPanRight: state.panRight,
      toPanRight: target.panRight,
      fromPanUp: state.panUp,
      toPanUp: target.panUp,
      target,
    };
    return true;
  }

  function levelToPresetId(levelId) {
    if (levelId === 'overview') return 'solar-overview';
    if (levelId === 'regional') return 'zoom-regional';
    if (levelId === 'approach') return 'zoom-approach';
    if (levelId === 'extreme') return 'zoom-extreme';
    return 'closeup-selected';
  }

  function flyToZoomLevel(levelId, opts = {}) {
    return flyToPreset(levelToPresetId(levelId), { ...opts, zoomLevel: levelId });
  }

  function applyZoomLevel(levelId, opts = {}) {
    applyPreset(levelToPresetId(levelId), { ...opts, zoomLevel: levelId });
  }

  function stepTransition(nowMs = null) {
    if (!activeTransition) return false;
    const tNow = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const raw = (tNow - activeTransition.startMs) / activeTransition.durationMs;
    if (raw >= 1) {
      Object.assign(state, activeTransition.target);
      state.distance = clampDistance(state.distance);
      activeTransition = null;
      return true;
    }
    const u = Math.max(0, raw);
    const ease = u * u * (3 - 2 * u);
    state.yaw_rad = activeTransition.fromYaw + activeTransition.dYaw * ease;
    state.pitch_rad = clampPitch(activeTransition.fromPitch + (activeTransition.toPitch - activeTransition.fromPitch) * ease);
    state.distance = Math.exp(activeTransition.fromLogDist + (activeTransition.toLogDist - activeTransition.fromLogDist) * ease);
    state.panRight = activeTransition.fromPanRight + (activeTransition.toPanRight - activeTransition.fromPanRight) * ease;
    state.panUp = activeTransition.fromPanUp + (activeTransition.toPanUp - activeTransition.fromPanUp) * ease;
    return true;
  }

  function setFovDeg(fov) {
    if (!Number.isFinite(fov)) return;
    state.fov_deg = Math.max(3.5, Math.min(100, Number(fov)));
  }

  /**
   * Build 3D camera orthonormal basis [Right, Up, Forward] looking toward origin (shifted focus).
   * In Ecliptic coordinates: +X = vernal equinox, +Y = +90 deg ecliptic lon, +Z = North Ecliptic Pole.
   * Honors optional quaternion/reference-frame `state.customBasis` override cleanly.
   */
  function getBasis() {
    if (
      state.customBasis
      && Array.isArray(state.customBasis.right)
      && Array.isArray(state.customBasis.up)
      && Array.isArray(state.customBasis.forward)
    ) {
      return {
        eye: state.customBasis.eye ? [...state.customBasis.eye] : [0, 0, 0],
        right: [...state.customBasis.right],
        up: [...state.customBasis.up],
        forward: [...state.customBasis.forward],
      };
    }
    const cy = Math.cos(state.yaw_rad);
    const sy = Math.sin(state.yaw_rad);
    const cp = Math.cos(state.pitch_rad);
    const sp = Math.sin(state.pitch_rad);

    // Camera eye direction from origin: (cp*cy, cp*sy, sp) -> Forward looks back toward origin: -eye
    const fx = -cp * cy;
    const fy = -cp * sy;
    const fz = -sp;

    // Right = normalize(Forward x WorldUp[0,0,1]) = (-sy, cy, 0)
    const rx = -sy;
    const ry = cy;
    const rz = 0;

    // Up = Right x Forward
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    return {
      eye: [cp * cy * state.distance, cp * sy * state.distance, sp * state.distance],
      right: [rx, ry, rz],
      up: [ux, uy, uz],
      forward: [fx, fy, fz],
    };
  }

  /**
   * Map a 3D AU coordinate into scene space safely:
   *  - In linear modes ('physical', 'enhanced', 'local'): subtract focusPos_AU in Float64 FIRST
   *    to preserve sub-kilometer precision at 1 AU without floating-point jitter.
   *  - In radially compressed modes ('log', 'schematic'): apply radial compression relative to the Sun
   *    so concentric solar orbits stay centered, then translate smoothly to mapped focusPos.
   */
  function mapBodyScenePos(worldPos_AU, focusPos_AU, bodyMeta = null, focusMeta = null) {
    if (state.scaleMode === 'physical' || state.scaleMode === 'enhanced' || state.scaleMode === 'local') {
      return [
        worldPos_AU[0] - focusPos_AU[0],
        worldPos_AU[1] - focusPos_AU[1],
        worldPos_AU[2] - focusPos_AU[2],
      ];
    }
    const mapHelio = (vec, meta) => {
      const r = Math.hypot(vec[0], vec[1], vec[2]);
      if (r === 0) return [0, 0, 0];
      if (state.scaleMode === 'log') {
        const rLog = 2.4 * Math.log(1 + 2.2 * r);
        const s = rLog / r;
        return [vec[0] * s, vec[1] * s, vec[2] * s];
      }
      let targetShell = 1.8 * Math.log(1 + 1.8 * r);
      if (meta?.id) {
        const idx = SCHEMATIC_ORDER.indexOf(meta.id);
        if (idx > 0) targetShell = idx * 1.45;
      }
      const s = targetShell / r;
      return [vec[0] * s, vec[1] * s, vec[2] * s];
    };

    const pW = mapHelio(worldPos_AU, bodyMeta);
    const pF = mapHelio(focusPos_AU, focusMeta);
    return [pW[0] - pF[0], pW[1] - pF[1], pW[2] - pF[2]];
  }

  /**
   * Transform scene-space 3D coordinates into screen pixels [x, y, depth, scalePxPerUnit, visible].
   */
  function projectPoint(sceneVec, width, height, basis = null) {
    const b = basis ?? getBasis();
    const ox = sceneVec[0] - (b.eye[0] + b.right[0] * state.panRight + b.up[0] * state.panUp);
    const oy = sceneVec[1] - (b.eye[1] + b.right[1] * state.panRight + b.up[1] * state.panUp);
    const oz = sceneVec[2] - (b.eye[2] + b.right[2] * state.panRight + b.up[2] * state.panUp);

    const xCam = ox * b.right[0] + oy * b.right[1] + oz * b.right[2];
    const yCam = ox * b.up[0] + oy * b.up[1] + oz * b.up[2];
    const zCam = ox * b.forward[0] + oy * b.forward[1] + oz * b.forward[2];

    const isEyeOrigin = b.eye[0] === 0 && b.eye[1] === 0 && b.eye[2] === 0;
    const near = isEyeOrigin ? 1e-10 : Math.max(1e-12, Math.min(state.distance * 0.015, 0.05));
    if (zCam <= near) {
      return { x: 0, y: 0, depth: zCam, scale: 0, visible: false };
    }

    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((state.fov_deg * 0.5 * Math.PI) / 180);
    const persp = focalPx / zCam;
    const cy = height * 0.5 + (Number(state.viewportOffsetY_px) || 0);
    return {
      x: width * 0.5 + xCam * persp,
      y: cy - yCam * persp,
      depth: zCam,
      scale: persp,
      visible: true,
    };
  }

  /**
   * Extended bounding-volume projection so ringed planets (Saturn/Uranus), comets,
   * and close-up globes keep rendering smoothly even when their center point drifts
   * behind the near plane while their ring/outer geometry stays visible ahead of the lens.
   */
  function projectSphereBounds(sceneVec, boundRadiusScene = 0, width = 360, height = 520, basis = null) {
    const b = basis ?? getBasis();
    const ox = sceneVec[0] - (b.eye[0] + b.right[0] * state.panRight + b.up[0] * state.panUp);
    const oy = sceneVec[1] - (b.eye[1] + b.right[1] * state.panRight + b.up[1] * state.panUp);
    const oz = sceneVec[2] - (b.eye[2] + b.right[2] * state.panRight + b.up[2] * state.panUp);

    const xCam = ox * b.right[0] + oy * b.right[1] + oz * b.right[2];
    const yCam = ox * b.up[0] + oy * b.up[1] + oz * b.up[2];
    const zCam = ox * b.forward[0] + oy * b.forward[1] + oz * b.forward[2];

    const isEyeOrigin = b.eye[0] === 0 && b.eye[1] === 0 && b.eye[2] === 0;
    const near = isEyeOrigin ? 1e-10 : Math.max(1e-12, Math.min(state.distance * 0.015, 0.05));
    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((state.fov_deg * 0.5 * Math.PI) / 180);
    const rBound = Math.max(0, Number(boundRadiusScene) || 0);
    const cy = height * 0.5 + (Number(state.viewportOffsetY_px) || 0);

    if (zCam > near) {
      const persp = focalPx / zCam;
      return {
        x: width * 0.5 + xCam * persp,
        y: cy - yCam * persp,
        depth: zCam,
        scale: persp,
        visible: true,
        renderVisible: true,
        partiallyClipped: false,
      };
    }

    if (zCam + rBound > near) {
      const effDepth = Math.max(near * 1.1, zCam);
      const persp = focalPx / effDepth;
      return {
        x: width * 0.5 + xCam * persp,
        y: cy - yCam * persp,
        depth: zCam,
        scale: persp,
        visible: false,
        renderVisible: true,
        partiallyClipped: true,
      };
    }

    return {
      x: 0,
      y: 0,
      depth: zCam,
      scale: 0,
      visible: false,
      renderVisible: false,
      partiallyClipped: false,
    };
  }

  /**
   * Intersect screen pixel (px, py) with a horizontal scene-space plane z = planeZ_scene.
   * Honors current viewportOffsetY_px, panRight, panUp, and fov_deg exactly as projectPoint().
   */
  function unprojectScreenToPlane(px, py, width = 360, height = 520, planeZ_scene = 0, basis = null) {
    const b = basis ?? getBasis();
    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((state.fov_deg * 0.5 * Math.PI) / 180);
    const cy = height * 0.5 + (Number(state.viewportOffsetY_px) || 0);
    const xCam = (px - width * 0.5) / focalPx;
    const yCam = -(py - cy) / focalPx;

    // World ray in scene space: dir = xCam * right + yCam * up + 1 * forward
    const dx = xCam * b.right[0] + yCam * b.up[0] + b.forward[0];
    const dy = xCam * b.right[1] + yCam * b.up[1] + b.forward[1];
    const dz = xCam * b.right[2] + yCam * b.up[2] + b.forward[2];
    const dLen = Math.hypot(dx, dy, dz) || 1;
    const rdx = dx / dLen;
    const rdy = dy / dLen;
    const rdz = dz / dLen;

    const ex = b.eye[0] + b.right[0] * state.panRight + b.up[0] * state.panUp;
    const ey = b.eye[1] + b.right[1] * state.panRight + b.up[1] * state.panUp;
    const ez = b.eye[2] + b.right[2] * state.panRight + b.up[2] * state.panUp;

    // Guard against grazing rays nearly parallel to the orbital plane
    if (Math.abs(rdz) < 0.035) {
      return { valid: false, reason: 'grazing-angle', scenePos: null };
    }
    const t = (planeZ_scene - ez) / rdz;
    if (!Number.isFinite(t) || t <= 0 || t > state.distance * 12) {
      return { valid: false, reason: 'behind-or-far', scenePos: null };
    }
    return {
      valid: true,
      t,
      scenePos: [ex + rdx * t, ey + rdy * t, planeZ_scene],
    };
  }

  return {
    state,
    setState,
    setFovDeg,
    setSensitivity,
    setLimits,
    orbit,
    zoomByFactor,
    pan,
    applyPreset,
    flyToPreset,
    applyZoomLevel,
    flyToZoomLevel,
    stepTransition,
    isAnimating: () => Boolean(activeTransition),
    cancelTransition: () => { activeTransition = null; },
    getBasis,
    mapBodyScenePos,
    projectPoint,
    projectSphereBounds,
    unprojectScreenToPlane,
    getViewportFraming: (bodyMeta, viewportOpts = {}) => computeObjectFramingInfo(bodyMeta, { ...viewportOpts, fov_deg: state.fov_deg, scaleMode: state.scaleMode }),
  };
}
