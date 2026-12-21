/**
 * Modular Free-Flight Camera & Mode Controller for RelativMap TIMEFLOW 5.3.
 *
 * Design principles:
 *  - Reuses render/camera3d.js for Float64 camera-relative origin subtraction so
 *    kilometer-scale motion around moons/spacecraft stays jitter-free at 1-30+ AU.
 *  - Independent of the simulation clock: planets move around a stationary camera
 *    in Free Flight, and the camera flies freely while simulation time is paused.
 *  - Visual navigation camera only (never alters physical ephemeris/N-body states
 *    and never claims camera speed represents spacecraft propulsion physics).
 */

import { SCHEMATIC_ORDER, computeObjectFramingInfo } from './camera3d.js';

export const AU_M_REF = 1.495978707e11;

export const CAMERA_MODES = Object.freeze([
  Object.freeze({ id: 'orbit', label: 'Orbit', shortLabel: 'ORBIT', summary: 'Rotate around the selected object without locking onto its future motion.' }),
  Object.freeze({ id: 'follow', label: 'Follow', shortLabel: 'FOLLOW', summary: 'Keep the selected object centered as simulation time advances.' }),
  Object.freeze({ id: 'focus', label: 'Focus', shortLabel: 'FOCUS', summary: 'Smoothly frame the selected object at an adapted viewing distance.' }),
  Object.freeze({ id: 'free-flight', label: 'Free Flight', shortLabel: 'FREE', summary: 'Move independently in 3D space across the Solar System (visual camera only).' }),
]);

export const NAV_LEVELS = Object.freeze([
  Object.freeze({ id: 'solar-system', label: 'Solar System', thresholdAU: 0.20, baseSpeedAU_s: 0.65 }),
  Object.freeze({ id: 'planetary-system', label: 'Planetary System', thresholdAU: 0.0025, baseSpeedAU_s: 0.014 }),
  Object.freeze({ id: 'local-object', label: 'Local Object', thresholdAU: 0.0, baseSpeedAU_s: 0.00018 }),
]);

export const MIN_FREE_SPEED_AU_S = 1e-8;   // ~1.5 km/s visual speed for ISS/Moon close inspection
export const MAX_FREE_SPEED_AU_S = 250.0;  // Rapid outer-system / Voyager visual cruise
export const MAX_DT_S = 0.1;               // Cap frame delta to protect against background-tab jumps

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function clampPitch(p) {
  return clamp(p, -1.55, 1.55);
}

/**
 * Forward/inverse radial mapping helpers matching render/camera3d.js exactly.
 */
export function mapHelioToScene(vecAU, scaleMode, bodyMeta = null) {
  if (!Array.isArray(vecAU)) return [0, 0, 0];
  if (scaleMode === 'physical' || scaleMode === 'enhanced' || scaleMode === 'local') {
    return [vecAU[0], vecAU[1], vecAU[2]];
  }
  const r = Math.hypot(vecAU[0], vecAU[1], vecAU[2]);
  if (r <= 0) return [0, 0, 0];
  if (scaleMode === 'log') {
    const s = (2.4 * Math.log(1 + 2.2 * r)) / r;
    return [vecAU[0] * s, vecAU[1] * s, vecAU[2] * s];
  }
  let targetShell = 1.8 * Math.log(1 + 1.8 * r);
  if (bodyMeta?.id) {
    const idx = SCHEMATIC_ORDER.indexOf(bodyMeta.id);
    if (idx > 0) targetShell = idx * 1.45;
  }
  const s = targetShell / r;
  return [vecAU[0] * s, vecAU[1] * s, vecAU[2] * s];
}

export function unmapSceneToHelio(sceneVec, scaleMode) {
  if (!Array.isArray(sceneVec)) return [0, 0, 0];
  if (scaleMode === 'physical' || scaleMode === 'enhanced' || scaleMode === 'local') {
    return [sceneVec[0], sceneVec[1], sceneVec[2]];
  }
  const rS = Math.hypot(sceneVec[0], sceneVec[1], sceneVec[2]);
  if (rS <= 0) return [0, 0, 0];
  let rAU = rS;
  if (scaleMode === 'log') {
    rAU = Math.max(0, (Math.exp(Math.min(40, rS / 2.4)) - 1) / 2.2);
  } else {
    rAU = Math.max(0, (Math.exp(Math.min(40, rS / 1.8)) - 1) / 1.8);
  }
  const s = rAU / rS;
  return [sceneVec[0] * s, sceneVec[1] * s, sceneVec[2] * s];
}

/**
 * Classifies the hierarchical exploration scale tier from nearest reference distance (AU).
 */
export function classifyNavLevel(nearestDistAU) {
  const d = Number.isFinite(nearestDistAU) ? Math.max(0, nearestDistAU) : 1.0;
  if (d >= NAV_LEVELS[0].thresholdAU) return NAV_LEVELS[0];
  if (d >= NAV_LEVELS[1].thresholdAU) return NAV_LEVELS[1];
  return NAV_LEVELS[2];
}

/**
 * Formats visual camera speed in readable units while keeping scientific honesty
 * (callers label this as Visual Camera Speed, never physical spacecraft speed).
 */
export function formatVisualCameraSpeed(speedAU_s, auM = AU_M_REF) {
  const v = Math.abs(Number(speedAU_s) || 0);
  if (v < 1e-11) return '0 km/s';
  if (v >= 0.05) return `${v.toFixed(v >= 10 ? 1 : 2)} AU/s`;
  const kmS = (v * auM) / 1000;
  if (kmS >= 1e6) return `${(kmS / 1e6).toFixed(2)} Mkm/s`;
  if (kmS >= 1000) return `${(kmS / 1000).toFixed(1)}k km/s`;
  return `${kmS.toFixed(kmS >= 100 ? 0 : 1)} km/s`;
}

/**
 * Creates the independent exploration camera state controller wrapping a Camera3D instance.
 */
export function createExplorationCamera({
  camera,
  auM = AU_M_REF,
  damping = 10.0,
  onModeChange = null,
} = {}) {
  let mode = 'orbit'; // 'orbit' | 'follow' | 'focus' | 'free-flight'
  let freePosAU = [4.0, -4.0, 3.0];
  let freeScenePos = [4.0, -4.0, 3.0];
  let freeScaleMode = camera?.state?.scaleMode ?? 'enhanced';
  let velocity = [0, 0, 0]; // scene units / s (equals AU/s in linear modes)
  let speedMultiplier = 1.0;
  let autoScaleSpeed = true;
  let manualSpeedAU_s = 0.25;
  let navLevel = NAV_LEVELS[0];
  let nearestBodyId = 'sun';
  let nearestDistAU = 6.8;
  let lastEffectiveSpeed = 0;
  let savedView = null;
  let baseModeBeforeFocus = 'follow';
  let moveLocked = false;

  const keyState = {
    forward: 0,
    back: 0,
    left: 0,
    right: 0,
    up: 0,
    down: 0,
    boost: false,
  };
  const joyState = { x: 0, y: 0 }; // x = strafe right [-1..1], y = forward [-1..1]
  const lookKeyState = { left: 0, right: 0, up: 0, down: 0 };
  const buttonThrust = { forward: 0, back: 0, left: 0, right: 0, up: 0, down: 0 };

  function getBodyPosAU(snapshot, id) {
    const st = snapshot?.bodies?.[id];
    if (!st?.rVec) return [0, 0, 0];
    return [st.rVec[0] / auM, st.rVec[1] / auM, st.rVec[2] / auM];
  }

  function resolveCurrentCameraWorldAU(snapshot = null, focusPosOverride = null) {
    if (camera.state.freeFlight && Array.isArray(camera.state.freeOriginPos)) {
      const sc = camera.state.freeOriginPos;
      return unmapSceneToHelio(sc, camera.state.scaleMode);
    }
    const fAU = focusPosOverride ?? getBodyPosAU(snapshot, camera.state.focusId || 'sun');
    const b = camera.getBasis();
    const ox = b.eye[0] + b.right[0] * camera.state.panRight + b.up[0] * camera.state.panUp;
    const oy = b.eye[1] + b.right[1] * camera.state.panRight + b.up[1] * camera.state.panUp;
    const oz = b.eye[2] + b.right[2] * camera.state.panRight + b.up[2] * camera.state.panUp;
    if (camera.state.scaleMode === 'physical' || camera.state.scaleMode === 'enhanced' || camera.state.scaleMode === 'local') {
      return [fAU[0] + ox, fAU[1] + oy, fAU[2] + oz];
    }
    const fMapped = mapHelioToScene(fAU, camera.state.scaleMode);
    return unmapSceneToHelio([fMapped[0] + ox, fMapped[1] + oy, fMapped[2] + oz], camera.state.scaleMode);
  }

  function resolveCurrentSceneOrigin(snapshot = null, focusPosOverride = null) {
    if (camera.state.freeFlight && Array.isArray(camera.state.freeOriginPos)) {
      return [...camera.state.freeOriginPos];
    }
    const fAU = focusPosOverride ?? getBodyPosAU(snapshot, camera.state.focusId || 'sun');
    const fMapped = mapHelioToScene(fAU, camera.state.scaleMode);
    const b = camera.getBasis();
    return [
      fMapped[0] + b.eye[0] + b.right[0] * camera.state.panRight + b.up[0] * camera.state.panUp,
      fMapped[1] + b.eye[1] + b.right[1] * camera.state.panRight + b.up[1] * camera.state.panUp,
      fMapped[2] + b.eye[2] + b.right[2] * camera.state.panRight + b.up[2] * camera.state.panUp,
    ];
  }

  function updateNearestReference(snapshot, focusMeta = null) {
    if (!snapshot?.bodies) return;
    const curAU = resolveCurrentCameraWorldAU(snapshot);
    let bestId = 'sun';
    let bestDist = Infinity;
    for (const [id, st] of Object.entries(snapshot.bodies)) {
      if (!st?.rVec) continue;
      const dx = st.rVec[0] / auM - curAU[0];
      const dy = st.rVec[1] / auM - curAU[1];
      const dz = st.rVec[2] / auM - curAU[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    if (Number.isFinite(bestDist)) {
      nearestBodyId = bestId;
      nearestDistAU = bestDist;
      navLevel = classifyNavLevel(bestDist);
    }
    // Keep camera.state.distance sensible for stratified WebGL depth bins and near-plane scaling
    if (camera.state.freeFlight && Number.isFinite(bestDist)) {
      const targetHint = clamp(bestDist, 1e-9, 1200);
      camera.state.distance = targetHint;
    }
    void focusMeta;
  }

  function getConfiguredSpeedAU_s() {
    const raw = autoScaleSpeed
      ? Math.max(MIN_FREE_SPEED_AU_S, nearestDistAU * 0.42 * speedMultiplier)
      : manualSpeedAU_s * speedMultiplier;
    const boostMul = keyState.boost ? 3.0 : 1.0;
    // Cap auto-scaled cruise smoothly around planetary/solar bounds while staying bounded overall
    const floor = autoScaleSpeed ? navLevel.baseSpeedAU_s * 0.08 * speedMultiplier : MIN_FREE_SPEED_AU_S;
    return clamp(Math.max(floor, raw) * boostMul, MIN_FREE_SPEED_AU_S, MAX_FREE_SPEED_AU_S);
  }

  function stopMovement() {
    velocity = [0, 0, 0];
    lastEffectiveSpeed = 0;
    keyState.forward = 0;
    keyState.back = 0;
    keyState.left = 0;
    keyState.right = 0;
    keyState.up = 0;
    keyState.down = 0;
    keyState.boost = false;
    joyState.x = 0;
    joyState.y = 0;
    lookKeyState.left = 0;
    lookKeyState.right = 0;
    lookKeyState.up = 0;
    lookKeyState.down = 0;
    buttonThrust.forward = 0;
    buttonThrust.back = 0;
    buttonThrust.left = 0;
    buttonThrust.right = 0;
    buttonThrust.up = 0;
    buttonThrust.down = 0;
  }

  function clearInputOnly() {
    keyState.forward = 0;
    keyState.back = 0;
    keyState.left = 0;
    keyState.right = 0;
    keyState.up = 0;
    keyState.down = 0;
    keyState.boost = false;
    joyState.x = 0;
    joyState.y = 0;
    lookKeyState.left = 0;
    lookKeyState.right = 0;
    lookKeyState.up = 0;
    lookKeyState.down = 0;
    buttonThrust.forward = 0;
    buttonThrust.back = 0;
    buttonThrust.left = 0;
    buttonThrust.right = 0;
    buttonThrust.up = 0;
    buttonThrust.down = 0;
  }

  function saveCurrentView({ snapshot = null, selectedId = 'earth' } = {}) {
    savedView = {
      mode,
      cameraState: {
        ...camera.state,
        freeOriginPos: Array.isArray(camera.state.freeOriginPos) ? [...camera.state.freeOriginPos] : null,
      },
      freePosAU: [...freePosAU],
      freeScenePos: [...freeScenePos],
      freeScaleMode,
      selectedId,
      savedWorldAU: resolveCurrentCameraWorldAU(snapshot),
    };
    return savedView;
  }

  function restoreSavedView() {
    if (!savedView) return false;
    stopMovement();
    mode = savedView.mode;
    freePosAU = [...savedView.freePosAU];
    freeScenePos = [...savedView.freeScenePos];
    freeScaleMode = savedView.freeScaleMode;
    camera.setState({
      ...savedView.cameraState,
      freeOriginPos: Array.isArray(savedView.cameraState.freeOriginPos) ? [...savedView.cameraState.freeOriginPos] : null,
    });
    onModeChange?.(mode, { restored: true, selectedId: savedView.selectedId });
    return true;
  }

  /**
   * Seamless mode transitions guaranteeing zero unwanted position or orientation jumps.
   */
  function setMode(nextMode, { snapshot = null, targetId = null, targetMeta = null, focusPosAU = null, preservePose = true } = {}) {
    const valid = ['orbit', 'follow', 'focus', 'free-flight'];
    if (!valid.includes(nextMode)) return mode;
    const prevMode = mode;

    if (nextMode === 'free-flight') {
      if (!camera.state.freeFlight) {
        const scOrigin = resolveCurrentSceneOrigin(snapshot, focusPosAU);
        const worldAU = resolveCurrentCameraWorldAU(snapshot, focusPosAU);
        freeScenePos = scOrigin;
        freePosAU = worldAU;
        freeScaleMode = camera.state.scaleMode;
        camera.setFreePose({
          originPos: scOrigin,
          yaw_rad: camera.state.yaw_rad,
          pitch_rad: camera.state.pitch_rad,
          distanceHint: Math.max(1e-9, camera.state.distance),
        });
      }
      velocity = [0, 0, 0];
      mode = 'free-flight';
      updateNearestReference(snapshot);
      if (prevMode !== mode) onModeChange?.(mode, { prevMode });
      return mode;
    }

    // Leaving free-flight -> orbit / follow / focus with exact pose preservation
    if (camera.state.freeFlight) {
      const targetKey = targetId ?? camera.state.focusId ?? 'sun';
      const targetWorldAU = focusPosAU ?? getBodyPosAU(snapshot, targetKey);
      const targetMapped = mapHelioToScene(targetWorldAU, camera.state.scaleMode, targetMeta);
      const camScene = resolveCurrentSceneOrigin(snapshot);
      const vx = camScene[0] - targetMapped[0];
      const vy = camScene[1] - targetMapped[1];
      const vz = camScene[2] - targetMapped[2];
      const basis = camera.getBasis();

      const framing = targetMeta
        ? computeObjectFramingInfo(targetMeta, { fov_deg: camera.state.fov_deg, scaleMode: camera.state.scaleMode })
        : null;
      const minD = framing?.minDistAU ?? 1e-10;
      const maxD = framing?.maxDistAU ?? 1200;

      // Exact zero-jump projection: solve d along -forward so pan absorbs perpendicular offset
      const dAlongBack = -(vx * basis.forward[0] + vy * basis.forward[1] + vz * basis.forward[2]);
      let newDist;
      let newYaw = camera.state.yaw_rad;
      let newPitch = camera.state.pitch_rad;
      let newPanR = 0;
      let newPanU = 0;

      if (preservePose && dAlongBack > minD) {
        newDist = clamp(dAlongBack, minD, maxD);
        // eye = -forward * newDist, so residual = v - eye
        const resX = vx + basis.forward[0] * newDist;
        const resY = vy + basis.forward[1] * newDist;
        const resZ = vz + basis.forward[2] * newDist;
        newPanR = resX * basis.right[0] + resY * basis.right[1] + resZ * basis.right[2];
        newPanU = resX * basis.up[0] + resY * basis.up[1] + resZ * basis.up[2];
      } else {
        const hyp = Math.hypot(vx, vy, vz);
        newDist = clamp(Math.max(minD, hyp), minD, maxD);
        if (hyp > 1e-12) {
          newYaw = Math.atan2(vy, vx);
          newPitch = clampPitch(Math.asin(clamp(vz / hyp, -1, 1)));
        }
      }

      camera.clearFreePose({
        focusId: targetKey,
        yaw_rad: newYaw,
        pitch_rad: newPitch,
        distance: newDist,
        minDistance: minD,
        maxDistance: maxD,
        panRight: newPanR,
        panUp: newPanU,
      });
      stopMovement();
    }

    if (nextMode === 'focus') {
      baseModeBeforeFocus = prevMode === 'orbit' ? 'orbit' : 'follow';
      mode = 'focus';
    } else {
      baseModeBeforeFocus = nextMode;
      mode = nextMode;
    }
    if (prevMode !== mode) onModeChange?.(mode, { prevMode });
    return mode;
  }

  function handleScaleModeChange(prevScaleMode, nextScaleMode, { snapshot = null } = {}) {
    if (!camera.state.freeFlight || prevScaleMode === nextScaleMode) {
      freeScaleMode = nextScaleMode;
      return;
    }
    // Preserve physical world AU across scale transitions so camera doesn't jump wildly
    const curWorldAU = unmapSceneToHelio(camera.state.freeOriginPos ?? freeScenePos, prevScaleMode);
    const nextScene = mapHelioToScene(curWorldAU, nextScaleMode);
    freePosAU = curWorldAU;
    freeScenePos = nextScene;
    freeScaleMode = nextScaleMode;
    camera.setFreePose({ originPos: nextScene });
    updateNearestReference(snapshot);
  }

  function setFreeWorldPosition(worldPosAU, { yaw_rad = null, pitch_rad = null, scaleMode = null, distanceHint = null } = {}) {
    const activeScale = scaleMode ?? camera.state.scaleMode;
    freePosAU = [Number(worldPosAU[0]) || 0, Number(worldPosAU[1]) || 0, Number(worldPosAU[2]) || 0];
    freeScenePos = mapHelioToScene(freePosAU, activeScale);
    freeScaleMode = activeScale;
    camera.setFreePose({
      originPos: freeScenePos,
      yaw_rad,
      pitch_rad,
      distanceHint: distanceHint ?? camera.state.distance,
    });
    mode = 'free-flight';
  }

  function stepMove(dt_s, { snapshot = null } = {}) {
    const dt = clamp(Number(dt_s) || 0, 0, MAX_DT_S);
    if (mode === 'focus' && !camera.isAnimating()) {
      mode = baseModeBeforeFocus;
      onModeChange?.(mode, { prevMode: 'focus', autoCompleted: true });
    }
    if (mode !== 'free-flight' || !camera.state.freeFlight || dt <= 0) {
      return false;
    }

    updateNearestReference(snapshot);

    // Apply keyboard camera look (yaw/pitch) consistently across frame rates
    const lookSpeed = 1.65; // rad/s
    const dLookYaw = (lookKeyState.left - lookKeyState.right) * lookSpeed * dt;
    const dLookPitch = (lookKeyState.down - lookKeyState.up) * lookSpeed * dt; // decreasing pitch tilts forward toward +Z
    if (dLookYaw !== 0 || dLookPitch !== 0) {
      camera.look(dLookYaw, dLookPitch);
    }

    const fwdAxis = clamp((keyState.forward - keyState.back) + joyState.y + (buttonThrust.forward - buttonThrust.back), -1, 1);
    const rightAxis = clamp((keyState.right - keyState.left) + joyState.x + (buttonThrust.right - buttonThrust.left), -1, 1);
    const upAxis = clamp((keyState.up - keyState.down) + (buttonThrust.up - buttonThrust.down), -1, 1);

    const basis = camera.getBasis();
    let tx = basis.forward[0] * fwdAxis + basis.right[0] * rightAxis + basis.up[0] * upAxis;
    let ty = basis.forward[1] * fwdAxis + basis.right[1] * rightAxis + basis.up[1] * upAxis;
    let tz = basis.forward[2] * fwdAxis + basis.right[2] * rightAxis + basis.up[2] * upAxis;

    const mag = Math.hypot(tx, ty, tz);
    const targetSpeed = getConfiguredSpeedAU_s();
    if (!moveLocked && mag > 1e-6) {
      const inv = Math.min(1, mag) / mag;
      tx *= inv * targetSpeed;
      ty *= inv * targetSpeed;
      tz *= inv * targetSpeed;
    } else {
      tx = 0;
      ty = 0;
      tz = 0;
    }

    // Exponential damping -> completely frame-rate independent inertia & predictable stops
    const alpha = 1 - Math.exp(-damping * dt);
    velocity[0] += (tx - velocity[0]) * alpha;
    velocity[1] += (ty - velocity[1]) * alpha;
    velocity[2] += (tz - velocity[2]) * alpha;

    const vMag = Math.hypot(velocity[0], velocity[1], velocity[2]);
    if (mag < 1e-6 && vMag < Math.max(1e-11, targetSpeed * 0.002)) {
      velocity[0] = 0;
      velocity[1] = 0;
      velocity[2] = 0;
      lastEffectiveSpeed = 0;
      return dLookYaw !== 0 || dLookPitch !== 0;
    }

    const dx = velocity[0] * dt;
    const dy = velocity[1] * dt;
    const dz = velocity[2] * dt;
    lastEffectiveSpeed = vMag;

    freeScenePos = [
      (camera.state.freeOriginPos?.[0] ?? freeScenePos[0]) + dx,
      (camera.state.freeOriginPos?.[1] ?? freeScenePos[1]) + dy,
      (camera.state.freeOriginPos?.[2] ?? freeScenePos[2]) + dz,
    ];
    freeScaleMode = camera.state.scaleMode;
    freePosAU = unmapSceneToHelio(freeScenePos, freeScaleMode);
    camera.setFreePose({ originPos: freeScenePos });
    updateNearestReference(snapshot);
    return true;
  }

  function nudgeStep(direction, stepFraction = 0.25, { snapshot = null } = {}) {
    if (mode !== 'free-flight' || !camera.state.freeFlight) return false;
    updateNearestReference(snapshot);
    const step = clamp(getConfiguredSpeedAU_s() * stepFraction, MIN_FREE_SPEED_AU_S, MAX_FREE_SPEED_AU_S);
    const b = camera.getBasis();
    let dirVec = b.forward;
    let sign = 1;
    if (direction === 'back') sign = -1;
    else if (direction === 'right') dirVec = b.right;
    else if (direction === 'left') { dirVec = b.right; sign = -1; }
    else if (direction === 'up') dirVec = b.up;
    else if (direction === 'down') { dirVec = b.up; sign = -1; }
    freeScenePos = [
      (camera.state.freeOriginPos?.[0] ?? freeScenePos[0]) + dirVec[0] * sign * step,
      (camera.state.freeOriginPos?.[1] ?? freeScenePos[1]) + dirVec[1] * sign * step,
      (camera.state.freeOriginPos?.[2] ?? freeScenePos[2]) + dirVec[2] * sign * step,
    ];
    freePosAU = unmapSceneToHelio(freeScenePos, camera.state.scaleMode);
    camera.setFreePose({ originPos: freeScenePos });
    updateNearestReference(snapshot);
    return true;
  }

  function applyPinchThrust(deltaFactor, { snapshot = null } = {}) {
    if (mode !== 'free-flight' || !camera.state.freeFlight || !Number.isFinite(deltaFactor)) return false;
    updateNearestReference(snapshot);
    const b = camera.getBasis();
    // zoomRatio < 1 => fingers spread => move forward; > 1 => fingers pinch => move back
    const signed = clamp(1 - deltaFactor, -0.5, 0.5);
    const dist = signed * Math.max(MIN_FREE_SPEED_AU_S * 10, nearestDistAU * 0.45 * speedMultiplier);
    freeScenePos = [
      (camera.state.freeOriginPos?.[0] ?? freeScenePos[0]) + b.forward[0] * dist,
      (camera.state.freeOriginPos?.[1] ?? freeScenePos[1]) + b.forward[1] * dist,
      (camera.state.freeOriginPos?.[2] ?? freeScenePos[2]) + b.forward[2] * dist,
    ];
    freePosAU = unmapSceneToHelio(freeScenePos, camera.state.scaleMode);
    camera.setFreePose({ originPos: freeScenePos });
    updateNearestReference(snapshot);
    return true;
  }

  function isActive() {
    if (mode !== 'free-flight') return false;
    const hasInput =
      Math.abs(joyState.x) > 0.01 ||
      Math.abs(joyState.y) > 0.01 ||
      keyState.forward || keyState.back || keyState.left || keyState.right || keyState.up || keyState.down ||
      buttonThrust.forward || buttonThrust.back || buttonThrust.left || buttonThrust.right || buttonThrust.up || buttonThrust.down ||
      lookKeyState.left || lookKeyState.right || lookKeyState.up || lookKeyState.down;
    const hasVel = Math.hypot(velocity[0], velocity[1], velocity[2]) > 1e-11;
    return Boolean(hasInput || hasVel);
  }

  return {
    getMode: () => mode,
    setMode,
    getState: () => ({
      mode,
      freeFlight: Boolean(camera.state.freeFlight),
      freePosAU: [...freePosAU],
      freeScenePos: [...freeScenePos],
      velocity: [...velocity],
      speedMultiplier,
      autoScaleSpeed,
      manualSpeedAU_s,
      configuredSpeedAU_s: getConfiguredSpeedAU_s(),
      effectiveSpeedAU_s: lastEffectiveSpeed,
      navLevel,
      nearestBodyId,
      nearestDistAU,
      yaw_rad: camera.state.yaw_rad,
      pitch_rad: camera.state.pitch_rad,
      hasSavedView: Boolean(savedView),
      moveLocked,
    }),
    getWorldPositionAU: (snapshot = null, focusPosOverride = null) => resolveCurrentCameraWorldAU(snapshot, focusPosOverride),
    getSceneOrigin: (snapshot = null, focusPosOverride = null) => resolveCurrentSceneOrigin(snapshot, focusPosOverride),
    getConfiguredSpeedAU_s,
    setSpeedMultiplier(val) {
      speedMultiplier = clamp(Number(val) || 1.0, 0.05, 50.0);
    },
    setAutoScaleSpeed(enabled) {
      autoScaleSpeed = Boolean(enabled);
    },
    setManualSpeedAU_s(val) {
      manualSpeedAU_s = clamp(Number(val) || 0.25, MIN_FREE_SPEED_AU_S, MAX_FREE_SPEED_AU_S);
    },
    setJoystickInput(x, y) {
      joyState.x = clamp(Number(x) || 0, -1, 1);
      joyState.y = clamp(Number(y) || 0, -1, 1);
    },
    setButtonThrust(dir, pressed) {
      if (dir in buttonThrust) buttonThrust[dir] = pressed ? 1 : 0;
    },
    setKeyInput(dir, pressed) {
      if (dir === 'boost') keyState.boost = Boolean(pressed);
      else if (dir in keyState) keyState[dir] = pressed ? 1 : 0;
    },
    setLookKey(dir, pressed) {
      if (dir in lookKeyState) lookKeyState[dir] = pressed ? 1 : 0;
    },
    setMoveLocked(locked) {
      moveLocked = Boolean(locked);
      if (moveLocked) velocity = [0, 0, 0];
    },
    setFreeWorldPosition,
    handleScaleModeChange,
    updateNearestReference,
    saveCurrentView,
    restoreSavedView,
    getSavedView: () => savedView,
    stopMovement,
    clearInputOnly,
    stepMove,
    nudgeStep,
    applyPinchThrust,
    isActive,
  };
}
