/**
 * render/flight-controller.js
 * Fly-By-Wire Guided Pilot Controller for RELATIVMAP: TIMEFLOW (Stage 5 / v5.7.0).
 * Solves astronomical scale cliffs (100 m near ISS -> 100 AU deep space) via logarithmic
 * surface-distance auto-throttle, local Hill-sphere frame lock, surface collision cushion,
 * smart Autopilot (Brake / Lock Orbit / Cruise To Target / Snap Home), and 3rd-Person Chase Probe.
 */

import {
  normalizeVec3,
  crossVec3,
  dotVec3,
  quatIdentity,
  quatFromAxisAngle,
  quatMultiply,
  quatRotateVec3,
  quatNormalize,
} from './reference-frames.js';

const DEFAULT_AU_M = 149597870700;

/**
 * Logarithmic distance-scaled maximum velocity formula:
 *   v_max(d_min) = clamp(0.65 * d_min / s, 200 m/s in AU/s, 4.0 AU/s)
 */
export function computeAutoMaxSpeedAU_s(nearestSurfaceDistAU, auM = DEFAULT_AU_M) {
  const minAuS = 200 / auM;
  const maxAuS = 4.0;
  const raw = Math.max(0, Number(nearestSurfaceDistAU) || 0) * 0.65;
  return Math.max(minAuS, Math.min(maxAuS, raw));
}

export function createFlightController({ auM = DEFAULT_AU_M } = {}) {
  const state = {
    active: false,
    pos_AU: [1.0, -0.02, 0.015],
    vel_AU_s: [0, 0, 0],
    quat: quatIdentity(),
    throttle: 0, // -1 .. +1 (logarithmic forward/reverse thumb pill)
    cockpitMode: 'first-person', // 'first-person' | 'third-person'
    autoLevel: true,
    localFrameLock: true,
    nearestBodyId: 'earth',
    nearestBodyName: 'Earth',
    nearestSurfaceDist_AU: 0.001,
    nearestSurfaceDist_m: 149597870,
    nearSurfacePromptBodyId: null, // triggers 'Enter Surface Sky-Dome' when < 1.08 R or altitude < 0.08 R
    autopilot: null, // null | { kind: 'cruise' | 'orbit', targetId, orbitDirSign }
    lastBodyRefPos_AU: null, // previous host pos in AU for local frame motion co-drift
  };

  function getForwardVec() {
    return normalizeVec3(quatRotateVec3(state.quat, [0, 1, 0]), [0, 1, 0]);
  }

  function getRightVec() {
    return normalizeVec3(quatRotateVec3(state.quat, [1, 0, 0]), [1, 0, 0]);
  }

  function getUpVec() {
    return normalizeVec3(crossVec3(getRightVec(), getForwardVec()), [0, 0, 1]);
  }

  function lookAtDirection(dirVec, hintUp = [0, 0, 1]) {
    const fwd = normalizeVec3(dirVec, [0, 1, 0]);
    let right = crossVec3(fwd, hintUp);
    if (Math.hypot(...right) < 1e-6) right = crossVec3(fwd, [0, 1, 0]);
    right = normalizeVec3(right, [1, 0, 0]);
    const up = normalizeVec3(crossVec3(right, fwd), [0, 0, 1]);
    // Standard column basis: R, F (or -F), U matching local [1,0,0]->Right, [0,1,0]->Forward, [0,0,1]->Up
    const m00 = right[0], m01 = fwd[0], m02 = up[0];
    const m10 = right[1], m11 = fwd[1], m12 = up[1];
    const m20 = right[2], m21 = fwd[2], m22 = up[2];
    const tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
      const s = Math.sqrt(tr + 1) * 2;
      q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    } else if (m11 > m22) {
      const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
    } else {
      const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
    }
    state.quat = quatNormalize(q);
  }

  function enterFromCameraBasis(cameraBasis, anchorWorldAU, bodyId = 'earth') {
    state.active = true;
    state.pos_AU = [
      anchorWorldAU[0] + cameraBasis.eye[0],
      anchorWorldAU[1] + cameraBasis.eye[1],
      anchorWorldAU[2] + cameraBasis.eye[2],
    ];
    state.vel_AU_s = [0, 0, 0];
    state.throttle = 0;
    state.autopilot = null;
    state.lastBodyRefPos_AU = null;
    state.nearestBodyId = bodyId;
    lookAtDirection(cameraBasis.forward, cameraBasis.up);
  }

  function exitPilot() {
    state.active = false;
    state.throttle = 0;
    state.vel_AU_s = [0, 0, 0];
    state.autopilot = null;
    state.lastBodyRefPos_AU = null;
  }

  /**
   * Steer camera heading smoothly in ship-local frame (yaw around Up or Ecliptic Z, pitch around Right).
   */
  function steer(dYaw_rad, dPitch_rad, dRoll_rad = 0) {
    state.autopilot = null;
    const upAxis = state.autoLevel ? [0, 0, 1] : getUpVec();
    const rightAxis = getRightVec();
    const fwdAxis = getForwardVec();
    if (Math.abs(dYaw_rad) > 1e-7) {
      state.quat = quatMultiply(quatFromAxisAngle(upAxis, -dYaw_rad), state.quat);
    }
    if (Math.abs(dPitch_rad) > 1e-7) {
      const newQ = quatMultiply(quatFromAxisAngle(rightAxis, dPitch_rad), state.quat);
      const nextFwd = normalizeVec3(quatRotateVec3(newQ, [0, 1, 0]));
      if (!state.autoLevel || Math.abs(nextFwd[2]) < 0.96) {
        state.quat = newQ;
      }
    }
    if (!state.autoLevel && Math.abs(dRoll_rad) > 1e-7) {
      state.quat = quatMultiply(quatFromAxisAngle(fwdAxis, dRoll_rad), state.quat);
    }
  }

  function setThrottle(val) {
    state.throttle = Math.max(-1, Math.min(1, Number(val) || 0));
    if (Math.abs(state.throttle) > 0.02) state.autopilot = null;
  }

  function brakeHover() {
    state.throttle = 0;
    state.vel_AU_s = [0, 0, 0];
    state.autopilot = null;
  }

  function lockOrbit(targetId = null) {
    const id = targetId || state.nearestBodyId || 'earth';
    state.throttle = 0;
    state.autopilot = { kind: 'orbit', targetId: id };
  }

  function cruiseToTarget(targetId) {
    if (!targetId) return;
    state.throttle = 0;
    state.autopilot = { kind: 'cruise', targetId };
  }

  function snapHome(snapshot = null) {
    const earthR = snapshot?.bodies?.earth?.rVec ?? [auM, 0, 0];
    state.throttle = 0;
    state.vel_AU_s = [0, 0, 0];
    state.autopilot = null;
    state.pos_AU = [earthR[0] / auM, earthR[1] / auM - 0.002, earthR[2] / auM + 0.001];
    state.nearestBodyId = 'earth';
    state.lastBodyRefPos_AU = [earthR[0] / auM, earthR[1] / auM, earthR[2] / auM];
    lookAtDirection([0, 1, -0.35], [0, 0, 1]);
  }

  /**
   * Find closest massive/catalog body & evaluate surface proximity cushion.
   */
  function findNearestBody(posAU, catalog = [], snapshot = null) {
    if (!snapshot?.bodies) return null;
    let best = null;
    let bestDist = Infinity;
    for (const body of catalog) {
      const st = snapshot.bodies[body.id];
      if (!st?.rVec) continue;
      const bx = st.rVec[0] / auM;
      const by = st.rVec[1] / auM;
      const bz = st.rVec[2] / auM;
      const distAU = Math.hypot(posAU[0] - bx, posAU[1] - by, posAU[2] - bz);
      const rAU = (Number(body.radius_m) || 1e6) / auM;
      const surfAU = Math.max(0, distAU - rAU);
      // Weight massive worlds inside Hill/visual dominance over tiny spacecraft
      const score = body.isArtificial ? surfAU * 20 : surfAU;
      if (score < bestDist) {
        bestDist = score;
        best = { body, centerAU: [bx, by, bz], distAU, surfAU, rAU };
      }
    }
    return best;
  }

  /**
   * Advance kinematic pilot frame smoothly (dt_s clamped to avoid tab-sleep jumps).
   */
  function step(dt_s = 1 / 60, { catalog = [], snapshot = null } = {}) {
    if (!state.active || !snapshot?.bodies) return null;
    const dt = Math.max(0.001, Math.min(0.1, Number(dt_s) || 1 / 60));

    // Co-drift with local host planet when Local Frame Lock is active so planets stay steady under your wings
    if (state.localFrameLock && state.nearestBodyId && snapshot.bodies[state.nearestBodyId]?.rVec) {
      const hostR = snapshot.bodies[state.nearestBodyId].rVec;
      const hostAU = [hostR[0] / auM, hostR[1] / auM, hostR[2] / auM];
      if (state.lastBodyRefPos_AU) {
        const moveDist = Math.hypot(
          hostAU[0] - state.lastBodyRefPos_AU[0],
          hostAU[1] - state.lastBodyRefPos_AU[1],
          hostAU[2] - state.lastBodyRefPos_AU[2],
        );
        // Only apply gentle co-drift when ship is well within ~2 AU (prevents discontinuous jumps across whole-solar swaps)
        if (moveDist > 0 && moveDist < 2.0) {
          state.pos_AU[0] += hostAU[0] - state.lastBodyRefPos_AU[0];
          state.pos_AU[1] += hostAU[1] - state.lastBodyRefPos_AU[1];
          state.pos_AU[2] += hostAU[2] - state.lastBodyRefPos_AU[2];
        }
      }
    }

    const nearest = findNearestBody(state.pos_AU, catalog, snapshot);
    if (nearest) {
      state.nearestBodyId = nearest.body.id;
      state.nearestBodyName = nearest.body.name;
      state.nearestSurfaceDist_AU = nearest.surfAU;
      state.nearestSurfaceDist_m = nearest.surfAU * auM;
      state.lastBodyRefPos_AU = [...nearest.centerAU];
    }

    const vMax = computeAutoMaxSpeedAU_s(state.nearestSurfaceDist_AU, auM);
    const fwd = getForwardVec();

    if (state.autopilot?.kind === 'cruise') {
      const targetMeta = catalog.find((b) => b.id === state.autopilot.targetId);
      const targetSt = snapshot.bodies[state.autopilot.targetId];
      if (!targetSt?.rVec) {
        state.autopilot = null;
      } else {
        const tc = [targetSt.rVec[0] / auM, targetSt.rVec[1] / auM, targetSt.rVec[2] / auM];
        const toT = [tc[0] - state.pos_AU[0], tc[1] - state.pos_AU[1], tc[2] - state.pos_AU[2]];
        const dist = Math.hypot(...toT);
        const rT = (Number(targetMeta?.radius_m) || 6371000) / auM;
        const stopDist = rT * 2.6;
        if (dist <= stopDist * 1.05) {
          state.vel_AU_s = [0, 0, 0];
          state.autopilot = null;
        } else {
          const dir = normalizeVec3(toT);
          lookAtDirection(dir, [0, 0, 1]);
          const speed = Math.max(200 / auM, Math.min(4.0, (dist - stopDist) * 1.15));
          state.vel_AU_s = [dir[0] * speed, dir[1] * speed, dir[2] * speed];
        }
      }
    } else if (state.autopilot?.kind === 'orbit') {
      const oMeta = catalog.find((b) => b.id === state.autopilot.targetId);
      const oSt = snapshot.bodies[state.autopilot.targetId];
      if (!oSt?.rVec) {
        state.autopilot = null;
      } else {
        const oc = [oSt.rVec[0] / auM, oSt.rVec[1] / auM, oSt.rVec[2] / auM];
        const rel = [state.pos_AU[0] - oc[0], state.pos_AU[1] - oc[1], state.pos_AU[2] - oc[2]];
        const dist = Math.hypot(...rel) || 1e-6;
        const rO = (Number(oMeta?.radius_m) || 6371000) / auM;
        const desiredR = Math.max(rO * 2.8, Math.min(dist, rO * 8.0));
        const rHat = normalizeVec3(rel, [1, 0, 0]);
        let tan = crossVec3([0, 0, 1], rHat);
        if (Math.hypot(...tan) < 1e-4) tan = crossVec3([1, 0, 0], rHat);
        tan = normalizeVec3(tan);
        const angVel = 0.28 * dt;
        const nextRHat = normalizeVec3([rHat[0] + tan[0] * angVel, rHat[1] + tan[1] * angVel, rHat[2] + tan[2] * angVel]);
        const newDist = dist + (desiredR - dist) * Math.min(1, dt * 2.2);
        state.pos_AU = [oc[0] + nextRHat[0] * newDist, oc[1] + nextRHat[1] * newDist, oc[2] + nextRHat[2] * newDist];
        state.vel_AU_s = [tan[0] * 0.28 * newDist, tan[1] * 0.28 * newDist, tan[2] * 0.28 * newDist];
        lookAtDirection(normalizeVec3([-nextRHat[0], -nextRHat[1], -nextRHat[2]]), [0, 0, 1]);
      }
    } else {
      // Exponential cubic thumb feel: gentle precision at small drags, crisp warp near max throttle
      const signedThrust = Math.sign(state.throttle) * Math.pow(Math.abs(state.throttle), 1.65);
      const targetSpeed = signedThrust * vMax;
      const targetV = [fwd[0] * targetSpeed, fwd[1] * targetSpeed, fwd[2] * targetSpeed];
      const damp = Math.abs(state.throttle) > 0.02 ? Math.min(1, dt * 6.0) : Math.min(1, dt * 3.8);
      state.vel_AU_s = [
        state.vel_AU_s[0] + (targetV[0] - state.vel_AU_s[0]) * damp,
        state.vel_AU_s[1] + (targetV[1] - state.vel_AU_s[1]) * damp,
        state.vel_AU_s[2] + (targetV[2] - state.vel_AU_s[2]) * damp,
      ];
    }

    if (state.autopilot?.kind !== 'orbit') {
      state.pos_AU[0] += state.vel_AU_s[0] * dt;
      state.pos_AU[1] += state.vel_AU_s[1] * dt;
      state.pos_AU[2] += state.vel_AU_s[2] * dt;
    }

    // Surface collision guard at 1.08 * R_body + triggers 'Enter Surface Sky-Dome' hint
    state.nearSurfacePromptBodyId = null;
    const afterNearest = findNearestBody(state.pos_AU, catalog, snapshot);
    if (afterNearest) {
      const guardR = afterNearest.rAU * 1.08;
      if (afterNearest.distAU < guardR) {
        const pushDir = normalizeVec3([
          state.pos_AU[0] - afterNearest.centerAU[0],
          state.pos_AU[1] - afterNearest.centerAU[1],
          state.pos_AU[2] - afterNearest.centerAU[2],
        ], [0, 0, 1]);
        state.pos_AU = [
          afterNearest.centerAU[0] + pushDir[0] * guardR,
          afterNearest.centerAU[1] + pushDir[1] * guardR,
          afterNearest.centerAU[2] + pushDir[2] * guardR,
        ];
        // Zero inward radial velocity
        const vDotR = dotVec3(state.vel_AU_s, pushDir);
        if (vDotR < 0) {
          state.vel_AU_s[0] -= pushDir[0] * vDotR;
          state.vel_AU_s[1] -= pushDir[1] * vDotR;
          state.vel_AU_s[2] -= pushDir[2] * vDotR;
        }
      }
      const isSolidWorld = !afterNearest.body.isArtificial
        && afterNearest.body.kind !== 'star'
        && !['jupiter', 'saturn', 'uranus', 'neptune'].includes(afterNearest.body.id);
      if (isSolidWorld && afterNearest.distAU <= afterNearest.rAU * 1.45) {
        state.nearSurfacePromptBodyId = afterNearest.body.id;
      }
    }

    return getCameraBasis();
  }

  function getCameraBasis() {
    const right = getRightVec();
    const up = getUpVec();
    const forward = getForwardVec();
    return {
      eye: [0, 0, 0],
      right,
      up,
      forward,
      anchorWorldAU: [...state.pos_AU],
    };
  }

  function getTelemetry(selectedId = null, snapshot = null) {
    const speedAU_s = Math.hypot(...state.vel_AU_s);
    const speed_kms = (speedAU_s * auM) / 1000;
    const speed_c = (speedAU_s * auM) / 299792458;
    let targetDistAU = null;
    if (selectedId && snapshot?.bodies?.[selectedId]?.rVec) {
      const r = snapshot.bodies[selectedId].rVec;
      targetDistAU = Math.hypot(
        state.pos_AU[0] - r[0] / auM,
        state.pos_AU[1] - r[1] / auM,
        state.pos_AU[2] - r[2] / auM,
      );
    }
    return {
      active: state.active,
      cockpitMode: state.cockpitMode,
      throttle: state.throttle,
      speedAU_s,
      speed_kms,
      speed_c,
      nearestBodyId: state.nearestBodyId,
      nearestBodyName: state.nearestBodyName,
      nearestSurfaceDist_AU: state.nearestSurfaceDist_AU,
      nearestSurfaceDist_km: state.nearestSurfaceDist_m / 1000,
      nearSurfacePromptBodyId: state.nearSurfacePromptBodyId,
      targetDistAU,
      autopilotKind: state.autopilot?.kind ?? null,
    };
  }

  return {
    state,
    enterFromCameraBasis,
    exitPilot,
    steer,
    setThrottle,
    brakeHover,
    lockOrbit,
    cruiseToTarget,
    snapHome,
    step,
    getCameraBasis,
    getTelemetry,
    setOptions(opts = {}) {
      if (opts.cockpitMode === 'first-person' || opts.cockpitMode === 'third-person') state.cockpitMode = opts.cockpitMode;
      if (opts.autoLevel !== undefined) state.autoLevel = Boolean(opts.autoLevel);
      if (opts.localFrameLock !== undefined) state.localFrameLock = Boolean(opts.localFrameLock);
    },
  };
}
