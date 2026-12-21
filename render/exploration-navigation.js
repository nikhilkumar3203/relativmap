/**
 * Continuous Interplanetary & Moon-System Camera Travel Controller for TIMEFLOW 5.3.
 *
 * Key guarantees:
 *  - Continuous frame-by-frame flight through actual 3D space (never teleports).
 *  - Dynamic target tracking: reads target coordinates from the authoritative
 *    ephemeris / N-body snapshot on every step as simulation time advances.
 *  - Category-adapted arrival stand-off distances via computeObjectFramingInfo.
 *  - Honest HUD telemetry: reports true physical astronomical distances (AU / km)
 *    even in Log/Schematic scale modes, and marks speed/ETA strictly as
 *    visual navigation estimates (not physical spacecraft flight time).
 */

import { computeObjectFramingInfo } from './camera3d.js';
import {
  AU_M_REF,
  classifyNavLevel,
  mapHelioToScene,
  unmapSceneToHelio,
} from './exploration-camera.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeAngleDelta(d) {
  let out = d % (Math.PI * 2);
  if (out > Math.PI) out -= Math.PI * 2;
  if (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function formatPhysicalDistance(distAU, auM = AU_M_REF) {
  const d = Math.max(0, Number(distAU) || 0);
  if (d >= 0.01) return `${d.toFixed(d >= 10 ? 2 : 3)} AU`;
  const km = (d * auM) / 1000;
  if (km >= 1000) return `${Math.round(km).toLocaleString('en-US')} km`;
  if (km >= 1) return `${km.toFixed(1)} km`;
  return `${Math.round(km * 1000)} m`;
}

export function createExplorationNavigation({
  camera,
  explorationCamera,
  auM = AU_M_REF,
  onStateChange = null,
  onArrive = null,
} = {}) {
  let status = 'idle'; // 'idle' | 'traveling' | 'paused' | 'arrived' | 'cancelled'
  let targetId = null;
  let targetName = '';
  let targetKind = 'planet';
  let startDistAU = 0;
  let currentDistAU = 0;
  let currentSceneGap = 0;
  let startSceneGap = 0;
  let arrivalDistAU = 0.001;
  let travelSpeedMult = 1.0; // 0.1x .. 10x visual cruise speed multiplier
  let stopOnArrival = true;
  let lastSpeedAU_s = 0;
  let lastSceneSpeed = 0;
  let eta_s = 0;
  let bearingDeg = 0;
  let elevationDeg = 0;
  let progressPct = 0;
  let lastScaleMode = camera?.state?.scaleMode ?? 'enhanced';
  let prevTargetScene = null;

  function getBodyPosAU(snapshot, id) {
    const st = snapshot?.bodies?.[id];
    if (!st?.rVec) return null;
    return [st.rVec[0] / auM, st.rVec[1] / auM, st.rVec[2] / auM];
  }

  function computeArrivalStandOffAU(targetMeta, { viewportWidth = 360, viewportHeight = 520 } = {}) {
    const info = computeObjectFramingInfo(targetMeta, {
      viewportWidth,
      viewportHeight,
      fov_deg: camera.state.fov_deg,
      scaleMode: camera.state.scaleMode,
    });
    // Planets, moons, dwarf planets, asteroids, comets, and spacecraft each get
    // category-adapted close-up stand-off distances strictly outside their surface/rings.
    return Math.max(info.minDistAU * 1.08, info.distances.closeup);
  }

  function computeTargetLookAngles(dx, dy, dz) {
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-12) return null;
    // camera3d forward = (-cos(p)*cos(y), -cos(p)*sin(y), -sin(p))
    // so looking along (dx, dy, dz) means (-dx, -dy, -dz) matches eye direction
    const yaw = Math.atan2(-dy, -dx);
    const pitch = clamp(Math.asin(clamp(-dz / dist, -1, 1)), -1.55, 1.55);
    return { yaw, pitch };
  }

  function emitChange() {
    onStateChange?.(getState());
  }

  function startTravel(
    nextTargetId,
    {
      snapshot,
      targetMeta,
      viewportWidth = 360,
      viewportHeight = 520,
      savePrevious = true,
      selectedIdForSave = null,
    } = {},
  ) {
    if (!nextTargetId) return false;
    const tPosAU = getBodyPosAU(snapshot, nextTargetId);
    if (!tPosAU) return false;

    if (savePrevious && status !== 'traveling' && status !== 'paused') {
      explorationCamera.saveCurrentView({
        snapshot,
        selectedId: selectedIdForSave ?? nextTargetId,
      });
    }

    // Enter free-flight seamlessly at exact current world position (zero jump!)
    explorationCamera.stopMovement();
    explorationCamera.setMode('free-flight', {
      snapshot,
      targetId: nextTargetId,
      targetMeta,
    });

    targetId = nextTargetId;
    targetName = targetMeta?.name ?? nextTargetId;
    targetKind = targetMeta?.kind ?? (targetMeta?.isArtificial ? 'spacecraft' : 'planet');
    lastScaleMode = camera.state.scaleMode;

    const camWorldAU = explorationCamera.getWorldPositionAU(snapshot);
    const camScene = explorationCamera.getSceneOrigin(snapshot);
    const tScene = mapHelioToScene(tPosAU, lastScaleMode, targetMeta);
    prevTargetScene = [...tScene];

    arrivalDistAU = computeArrivalStandOffAU(targetMeta, { viewportWidth, viewportHeight });
    const dxW = tPosAU[0] - camWorldAU[0];
    const dyW = tPosAU[1] - camWorldAU[1];
    const dzW = tPosAU[2] - camWorldAU[2];
    currentDistAU = Math.hypot(dxW, dyW, dzW);
    startDistAU = Math.max(currentDistAU, arrivalDistAU);

    const dxS = tScene[0] - camScene[0];
    const dyS = tScene[1] - camScene[1];
    const dzS = tScene[2] - camScene[2];
    const dS = Math.hypot(dxS, dyS, dzS);
    startSceneGap = Math.max(0, dS - arrivalDistAU);
    currentSceneGap = startSceneGap;

    const bYaw = Math.atan2(dyW, dxW);
    bearingDeg = ((bYaw * 180) / Math.PI + 360) % 360;
    elevationDeg = currentDistAU > 1e-12 ? (Math.asin(clamp(dzW / currentDistAU, -1, 1)) * 180) / Math.PI : 0;

    if (currentDistAU <= arrivalDistAU * 1.05 && lastScaleMode !== 'log' && lastScaleMode !== 'schematic') {
      // Already at destination stand-off: smoothly orient and mark arrived
      const look = computeTargetLookAngles(dxW, dyW, dzW);
      if (look) camera.setFreePose({ yaw_rad: look.yaw, pitch_rad: look.pitch, distanceHint: Math.max(1e-9, currentDistAU) });
      progressPct = 100;
      lastSpeedAU_s = 0;
      eta_s = 0;
      status = 'arrived';
      emitChange();
      onArrive?.({ targetId, targetName, targetMeta, distanceAU: currentDistAU });
      return true;
    }

    progressPct = 0;
    status = 'traveling';
    emitChange();
    return true;
  }

  function retarget(nextTargetId, opts = {}) {
    if (!nextTargetId) return false;
    return startTravel(nextTargetId, { ...opts, savePrevious: false });
  }

  function pauseTravel() {
    if (status !== 'traveling') return false;
    status = 'paused';
    lastSpeedAU_s = 0;
    lastSceneSpeed = 0;
    eta_s = 0;
    emitChange();
    return true;
  }

  function resumeTravel() {
    if (status !== 'paused' || !targetId) return false;
    status = 'traveling';
    emitChange();
    return true;
  }

  function cancelTravel() {
    if (status === 'idle') return false;
    status = 'cancelled';
    lastSpeedAU_s = 0;
    lastSceneSpeed = 0;
    eta_s = 0;
    explorationCamera.stopMovement();
    emitChange();
    return true;
  }

  function clearStatus() {
    status = 'idle';
    targetId = null;
    targetName = '';
    prevTargetScene = null;
    lastSpeedAU_s = 0;
    lastSceneSpeed = 0;
    eta_s = 0;
    progressPct = 0;
    emitChange();
  }

  /**
   * Advances continuous navigation one delta-time step toward the live target position.
   */
  function step(dt_s, { snapshot, targetMeta = null, viewportWidth = 360, viewportHeight = 520 } = {}) {
    if (status !== 'traveling' || !targetId || !snapshot?.bodies?.[targetId]) {
      return false;
    }
    const dt = clamp(Number(dt_s) || 0, 0, 0.1);
    if (dt <= 0) return false;

    const activeScale = camera.state.scaleMode;
    const isLinear = activeScale === 'physical' || activeScale === 'enhanced' || activeScale === 'local';
    if (activeScale !== lastScaleMode) {
      lastScaleMode = activeScale;
      const tPosCheck = getBodyPosAU(snapshot, targetId);
      const camCheck = explorationCamera.getSceneOrigin(snapshot);
      if (tPosCheck) {
        const tSCheck = mapHelioToScene(tPosCheck, activeScale, targetMeta);
        prevTargetScene = [...tSCheck];
        startSceneGap = Math.max(startSceneGap, Math.hypot(tSCheck[0] - camCheck[0], tSCheck[1] - camCheck[1], tSCheck[2] - camCheck[2]));
      }
    }

    const tWorldAU = getBodyPosAU(snapshot, targetId);
    if (!tWorldAU) return false;
    const camScene = explorationCamera.getSceneOrigin(snapshot);
    const camWorldAU = unmapSceneToHelio(camScene, activeScale);
    const tScene = mapHelioToScene(tWorldAU, activeScale, targetMeta);

    // Estimate instantaneous target motion to prevent fast-forwarded orbits from outrunning pursuit
    let targetSpeedS = 0;
    if (prevTargetScene && dt > 1e-6) {
      const rawTSpd = Math.hypot(
        tScene[0] - prevTargetScene[0],
        tScene[1] - prevTargetScene[1],
        tScene[2] - prevTargetScene[2],
      ) / dt;
      // Ignore massive instant date-jump spikes (> 4x start gap per second)
      const cap = Math.max(startSceneGap * 4.0, 2.0);
      if (rawTSpd <= cap) targetSpeedS = rawTSpd;
    }
    prevTargetScene = [...tScene];

    // Physical astronomical distance (always true AU, never distorted by log/schematic!)
    const dxW = tWorldAU[0] - camWorldAU[0];
    const dyW = tWorldAU[1] - camWorldAU[1];
    const dzW = tWorldAU[2] - camWorldAU[2];
    currentDistAU = Math.hypot(dxW, dyW, dzW);

    const bYaw = Math.atan2(dyW, dxW);
    bearingDeg = ((bYaw * 180) / Math.PI + 360) % 360;
    elevationDeg = currentDistAU > 1e-12 ? (Math.asin(clamp(dzW / currentDistAU, -1, 1)) * 180) / Math.PI : 0;

    // Scene-space travel vector (equals physical AU vector in linear modes!)
    const dxS = tScene[0] - camScene[0];
    const dyS = tScene[1] - camScene[1];
    const dzS = tScene[2] - camScene[2];
    const distS = Math.hypot(dxS, dyS, dzS);
    const standOffS = isLinear ? arrivalDistAU : Math.min(arrivalDistAU, Math.max(0.015, distS * 0.2));
    const gapS = Math.max(0, distS - standOffS);
    currentSceneGap = gapS;

    // Smooth steering toward moving destination (no sudden snaps!)
    const lookTarget = computeTargetLookAngles(dxS, dyS, dzS);
    if (lookTarget) {
      const steerAlpha = 1 - Math.exp(-6.5 * dt);
      const dYaw = normalizeAngleDelta(lookTarget.yaw - camera.state.yaw_rad);
      const dPitch = lookTarget.pitch - camera.state.pitch_rad;
      camera.look(dYaw * steerAlpha, dPitch * steerAlpha);
    }

    // Check arrival threshold
    const arrivedTol = Math.max(standOffS * 0.015, 1e-9);
    const maxCruiseS = Math.max(startSceneGap * 0.36, 1e-7);
    const floorSpeedS = Math.max(startSceneGap * 0.035, 1e-7);
    // Smooth ramp-down as gap narrows, plus pursuit closure boost when target orbits fast
    const baseCruiseS = Math.min(maxCruiseS, Math.max(floorSpeedS, gapS * 1.45));
    const pursuitMinS = targetSpeedS > 1e-9 && gapS > arrivedTol ? Math.min(targetSpeedS * 1.45, Math.max(startSceneGap * 3.0, 2.0)) : 0;
    const desiredSpeedS = clamp(Math.max(baseCruiseS, pursuitMinS), 1e-9, 250) * travelSpeedMult;
    const stepS = desiredSpeedS * dt;

    if (gapS <= arrivedTol || stepS >= gapS) {
      // Final smooth arrival stand-off along incoming ray
      const inv = distS > 1e-12 ? 1 / distS : 0;
      const arrivalScenePos = distS > 1e-12
        ? [tScene[0] - dxS * inv * standOffS, tScene[1] - dyS * inv * standOffS, tScene[2] - dzS * inv * standOffS]
        : camScene;
      const arrivalWorldAU = isLinear ? arrivalScenePos : unmapSceneToHelio(arrivalScenePos, activeScale);
      const finalLook = computeTargetLookAngles(tScene[0] - arrivalScenePos[0], tScene[1] - arrivalScenePos[1], tScene[2] - arrivalScenePos[2]);
      explorationCamera.setFreeWorldPosition(arrivalWorldAU, {
        yaw_rad: finalLook?.yaw ?? camera.state.yaw_rad,
        pitch_rad: finalLook?.pitch ?? camera.state.pitch_rad,
        scaleMode: activeScale,
        distanceHint: Math.max(1e-9, standOffS),
      });
      // Re-apply exact scene origin for non-linear scale modes
      if (!isLinear) {
        camera.setFreePose({
          originPos: arrivalScenePos,
          yaw_rad: finalLook?.yaw ?? camera.state.yaw_rad,
          pitch_rad: finalLook?.pitch ?? camera.state.pitch_rad,
          distanceHint: Math.max(1e-9, standOffS),
        });
      }
      currentDistAU = isLinear ? standOffS : Math.hypot(tWorldAU[0] - arrivalWorldAU[0], tWorldAU[1] - arrivalWorldAU[1], tWorldAU[2] - arrivalWorldAU[2]);
      progressPct = 100;
      lastSpeedAU_s = 0;
      lastSceneSpeed = 0;
      eta_s = 0;
      explorationCamera.stopMovement();
      if (stopOnArrival) {
        status = 'arrived';
      } else {
        status = 'arrived';
      }
      emitChange();
      onArrive?.({ targetId, targetName, targetMeta, distanceAU: currentDistAU, viewportWidth, viewportHeight });
      return true;
    }

    const inv = distS > 1e-12 ? 1 / distS : 0;
    const nextScenePos = [
      camScene[0] + dxS * inv * stepS,
      camScene[1] + dyS * inv * stepS,
      camScene[2] + dzS * inv * stepS,
    ];
    const nextWorldAU = unmapSceneToHelio(nextScenePos, activeScale);
    const actualAU_step = Math.hypot(nextWorldAU[0] - camWorldAU[0], nextWorldAU[1] - camWorldAU[1], nextWorldAU[2] - camWorldAU[2]);
    currentDistAU = Math.hypot(tWorldAU[0] - nextWorldAU[0], tWorldAU[1] - nextWorldAU[1], tWorldAU[2] - nextWorldAU[2]);

    camera.setFreePose({
      originPos: nextScenePos,
      distanceHint: Math.max(1e-9, isLinear ? Math.max(standOffS, distS - stepS) : Math.max(0.001, distS - stepS)),
    });
    if (isLinear) {
      explorationCamera.setFreeWorldPosition(nextScenePos, { scaleMode: activeScale, distanceHint: Math.max(1e-9, distS - stepS) });
    }
    explorationCamera.updateNearestReference(snapshot);

    lastSceneSpeed = desiredSpeedS;
    lastSpeedAU_s = dt > 0 ? actualAU_step / dt : 0;
    const remGap = Math.max(0, gapS - stepS);
    eta_s = desiredSpeedS > 1e-12 ? remGap / desiredSpeedS : 0;
    const denom = Math.max(1e-12, startSceneGap);
    progressPct = clamp((1 - remGap / denom) * 100, 0, 99.9);
    emitChange();
    return true;
  }

  function getState() {
    const activeScale = camera?.state?.scaleMode ?? 'enhanced';
    const isVisualScale = activeScale === 'enhanced' || activeScale === 'log' || activeScale === 'schematic';
    const level = classifyNavLevel(currentDistAU > 0 ? currentDistAU : explorationCamera.getState().nearestDistAU);
    return {
      status,
      isTraveling: status === 'traveling',
      targetId,
      targetName,
      targetKind,
      distanceAU: currentDistAU,
      distanceLabel: formatPhysicalDistance(currentDistAU, auM),
      arrivalDistAU,
      progressPct,
      bearingDeg,
      elevationDeg,
      speedAU_s: lastSpeedAU_s,
      sceneSpeed: lastSceneSpeed,
      eta_s,
      travelSpeedMult,
      stopOnArrival,
      navLevel: level,
      scaleMode: activeScale,
      isVisualScale,
    };
  }

  return {
    startTravel,
    retarget,
    pauseTravel,
    resumeTravel,
    cancelTravel,
    clearStatus,
    step,
    setTravelSpeedMult(mult) {
      travelSpeedMult = clamp(Number(mult) || 1.0, 0.1, 10.0);
      emitChange();
    },
    setStopOnArrival(enabled) {
      stopOnArrival = Boolean(enabled);
      emitChange();
    },
    getState,
    formatPhysicalDistance: (d) => formatPhysicalDistance(d, auM),
  };
}
