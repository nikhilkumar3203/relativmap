/**
 * Zero-dependency 3D Spherical Trackball & Perspective Camera for TIMEFLOW (Canvas 2D).
 * Performs Float64 camera-relative origin subtraction before 3D projection so
 * kilometer-scale LEO / lunar systems stay rock-steady at 1 AU heliocentric coordinates.
 */

export const TIMEFLOW_SCALE_MODES = Object.freeze([
  { id: 'enhanced', label: 'Enhanced', summary: 'True 1:1 AU distances, scaled readable planet disks (explicit factor shown).' },
  { id: 'physical', label: 'True 1:1', summary: 'Unmodified 1:1 AU distances & physical planet radii (sub-pixel crosshair reticles).' },
  { id: 'log', label: 'Log Radial', summary: 'True 3D directions with logarithmic radial scaling r\' = 2.4*ln(1 + 2.2*r_AU).' },
  { id: 'local', label: 'Local Focus', summary: 'Origin shifted onto focused body (Earth-Moon-ISS, Galilean moons, Saturn rings).' },
  { id: 'schematic', label: 'Schematic', summary: 'Uniformly spaced radial shells preserving true ecliptic phase angles & inclinations.' },
]);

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

export function createCamera3D(initial = {}) {
  const state = {
    yaw_rad: -0.75,
    pitch_rad: 0.56,
    distance: 6.8, // scene units (default ~6.8 AU framing inner+Jupiter cleanly)
    panRight: 0,
    panUp: 0,
    fov_deg: 46,
    scaleMode: 'enhanced',
    focusId: 'sun',
    viewPreset: 'solar-overview',
    ...initial,
  };

  function clampPitch(p) {
    return Math.max(-1.55, Math.min(1.55, p));
  }

  function setState(patch) {
    Object.assign(state, patch);
    state.pitch_rad = clampPitch(state.pitch_rad);
    state.distance = Math.max(0.00001, Math.min(1200, state.distance));
  }

  function orbit(dYaw_rad, dPitch_rad) {
    state.yaw_rad += dYaw_rad;
    state.pitch_rad = clampPitch(state.pitch_rad + dPitch_rad);
  }

  function zoomByFactor(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    state.distance = Math.max(0.00001, Math.min(1200, state.distance * factor));
  }

  function pan(dxScreenUnits, dyScreenUnits) {
    state.panRight += dxScreenUnits;
    state.panUp += dyScreenUnits;
  }

  function applyPreset(presetId, { focusId = null } = {}) {
    state.panRight = 0;
    state.panUp = 0;
    state.viewPreset = presetId;
    if (presetId === 'solar-overview') {
      state.focusId = 'sun';
      state.scaleMode = state.scaleMode === 'local' ? 'enhanced' : state.scaleMode;
      state.yaw_rad = -0.75;
      state.pitch_rad = 0.56;
      state.distance = state.scaleMode === 'log' ? 14 : state.scaleMode === 'schematic' ? 18 : 6.8;
    } else if (presetId === 'top-down') {
      state.yaw_rad = 0;
      state.pitch_rad = 1.54;
      state.distance = state.scaleMode === 'log' ? 15 : 8.5;
    } else if (presetId === 'edge-on') {
      state.yaw_rad = 0.2;
      state.pitch_rad = 0.04;
      state.distance = 6.2;
    } else if (presetId === 'outer-system') {
      state.focusId = 'sun';
      if (state.scaleMode === 'local') state.scaleMode = 'enhanced';
      state.yaw_rad = -0.85;
      state.pitch_rad = 0.52;
      state.distance = state.scaleMode === 'log' ? 20 : state.scaleMode === 'schematic' ? 24 : 72;
    } else if (presetId === 'earth-moon') {
      state.focusId = 'earth';
      state.scaleMode = 'local';
      state.yaw_rad = -0.6;
      state.pitch_rad = 0.48;
      state.distance = 0.008; // ~1.2M km scene box frames Moon (~384,400 km = 0.00257 AU)
    } else if (presetId === 'jovian-system') {
      state.focusId = 'jupiter';
      state.scaleMode = 'local';
      state.yaw_rad = -0.5;
      state.pitch_rad = 0.42;
      state.distance = 0.032; // Callisto ~0.0126 AU
    } else if (presetId === 'saturn-rings') {
      state.focusId = 'saturn';
      state.scaleMode = 'local';
      state.yaw_rad = -0.65;
      state.pitch_rad = 0.38;
      state.distance = 0.022;
    } else if (presetId === 'focus-selected' && focusId) {
      state.focusId = focusId;
      state.scaleMode = 'local';
      state.yaw_rad = -0.6;
      state.pitch_rad = 0.45;
      if (focusId === 'iss' || focusId === 'hubble') {
        state.focusId = 'earth';
        state.distance = 0.00026; // ~38,000 km box for LEO shells around 6,371 km Earth
      } else if (focusId === 'jwst') {
        state.focusId = 'earth';
        state.distance = 0.032; // Earth-Moon-L2 framing
      } else if (focusId === 'sun') {
        state.distance = 4.5;
      } else {
        state.distance = 0.015;
      }
    }
  }

  /**
   * Build 3D camera orthonormal basis [Right, Up, Forward] looking toward origin (shifted focus).
   * In Ecliptic coordinates: +X = vernal equinox, +Y = +90 deg ecliptic lon, +Z = North Ecliptic Pole.
   */
  function getBasis() {
    const cy = Math.cos(state.yaw_rad);
    const sy = Math.sin(state.yaw_rad);
    const cp = Math.cos(state.pitch_rad);
    const sp = Math.sin(state.pitch_rad);

    // Camera eye direction from origin: (cp*cy, cp*sy, sp) -> Forward looks back toward origin: -eye
    const fx = -cp * cy;
    const fy = -cp * sy;
    const fz = -sp;

    // Right = normalize(Forward x WorldUp[0,0,1]) = (-sy, cy, 0) (wait: check (-sy)*cos vs cross!)
    // Forward x (0,0,1) = (fy*1 - fz*0, fz*0 - fx*1, fx*0 - fy*0) = (fy, -fx, 0) = (-cp*sy, cp*cy, 0) -> normalize = (-sy, cy, 0)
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

    const near = Math.max(1e-7, state.distance * 0.002);
    if (zCam <= near) {
      return { x: 0, y: 0, depth: zCam, scale: 0, visible: false };
    }

    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((state.fov_deg * 0.5 * Math.PI) / 180);
    const persp = focalPx / zCam;
    return {
      x: width * 0.5 + xCam * persp,
      y: height * 0.5 - yCam * persp,
      depth: zCam,
      scale: persp,
      visible: true,
    };
  }

  return {
    state,
    setState,
    orbit,
    zoomByFactor,
    pan,
    applyPreset,
    getBasis,
    mapBodyScenePos,
    projectPoint,
  };
}
