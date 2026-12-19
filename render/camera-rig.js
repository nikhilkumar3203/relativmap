/**
 * Continuous Float64 World-Space Camera Cruise Rig for RELATIVMAP: TIMEFLOW.
 * Eliminates jarring t = 0 coordinate-origin teleports when changing focus targets by
 * smoothly interpolating worldAnchor_AU in Float64 along a parabolic logarithmic arc
 * before Float32 GPU upload. Wraps render/camera3d.js cleanly.
 */

import {
  computeSurfaceEnuFrame,
  buildSkyDomeCameraBasis,
  computeSkyBodyAltAz,
  buildSynodicRotation,
  applySynodicBasis,
  buildVelocityChaseBasis,
  normalizeVec3,
} from './reference-frames.js';
import { createFlightController } from './flight-controller.js';

const SCHEMATIC_ORDER = Object.freeze([
  'sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'ceres',
  'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'eris', 'voyager-1',
]);

function mapByScaleMode(scaleMode, worldAU, focusPosAU, bodyMeta, focusMeta) {
  if (scaleMode === 'physical' || scaleMode === 'enhanced' || scaleMode === 'local') {
    return [
      worldAU[0] - focusPosAU[0],
      worldAU[1] - focusPosAU[1],
      worldAU[2] - focusPosAU[2],
    ];
  }
  const mapHelio = (vec, meta) => {
    const r = Math.hypot(vec[0], vec[1], vec[2]);
    if (r === 0) return [0, 0, 0];
    if (scaleMode === 'log') {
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
  const pW = mapHelio(worldAU, bodyMeta);
  const pF = mapHelio(focusPosAU, focusMeta);
  return [pW[0] - pF[0], pW[1] - pF[1], pW[2] - pF[2]];
}

export function createCameraRig(camera, { auM = 149597870700 } = {}) {
  let activeCruise = null;
  let lastEffectiveAnchorAU = [0, 0, 0];
  let getWorldPosFn = null;

  // Stage 5 (v5.7.0) Reference Frame, Surface Sky-Dome & Guided Pilot state
  let frameMode = 'inertial'; // 'inertial' | 'sky-dome' | 'corotating-em' | 'corotating-se' | 'chase' | 'pilot'
  let dualMidpointOverrideAU = null;
  let savedScaleBeforeSky = null;
  let savedFovBeforeSky = 46;
  const skySite = {
    bodyId: 'earth',
    lat_deg: 22.8,
    lon_deg: 86.18,
    siteName: 'Jamshedpur',
    azimuth_deg: 180,
    elevation_deg: 22,
  };
  const flightController = createFlightController({ auM });

  function resolveBodyWorldAU(bodyId, snapshot) {
    if (typeof getWorldPosFn === 'function') {
      const custom = getWorldPosFn(bodyId, snapshot);
      if (Array.isArray(custom) && custom.length === 3) return custom;
    }
    const st = snapshot?.bodies?.[bodyId] ?? snapshot?.bodies?.sun;
    if (!st?.rVec) return [0, 0, 0];
    return [st.rVec[0] / auM, st.rVec[1] / auM, st.rVec[2] / auM];
  }

  function setSnapshotPosResolver(fn) {
    getWorldPosFn = typeof fn === 'function' ? fn : null;
  }

  function wrapAngleDelta(fromRad, toRad) {
    let d = (toRad - fromRad) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /**
   * Begin a smooth continuous 3D world-space cruise toward a preset or framing level.
   * When targetFocusId differs from the starting focus, interpolates the Float64 world
   * anchor and pulls outward along a parabolic log-distance arch instead of teleporting at t = 0.
   */
  function startCruise({
    presetId,
    zoomLevel = null,
    opts = {},
    snapshot = null,
    durationMs = null,
    nowMs = null,
  } = {}) {
    const startMs = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const fromAnchor = activeCruise
      ? [...lastEffectiveAnchorAU]
      : resolveBodyWorldAU(camera.state.focusId, snapshot);
    const fromScaleMode = activeCruise ? activeCruise.toScaleMode : camera.state.scaleMode;
    const fromYaw = camera.state.yaw_rad;
    const fromPitch = camera.state.pitch_rad;
    const fromDist = Math.max(1e-12, camera.state.distance);
    const fromPanRight = camera.state.panRight;
    const fromPanUp = camera.state.panUp;

    // Resolve target state via underlying camera3d framing math without snapping immediately
    const resolvedOpts = { ...opts };
    const snapBefore = { ...camera.state };
    if (zoomLevel) camera.applyZoomLevel(zoomLevel, resolvedOpts);
    else camera.applyPreset(presetId, resolvedOpts);
    const target = { ...camera.state };

    const toAnchorInitial = resolveBodyWorldAU(target.focusId, snapshot);
    const travelAU = Math.hypot(
      toAnchorInitial[0] - fromAnchor[0],
      toAnchorInitial[1] - fromAnchor[1],
      toAnchorInitial[2] - fromAnchor[2],
    );

    const autoDuration = travelAU > 0.04
      ? Math.round(Math.max(680, Math.min(1380, 560 + Math.log1p(travelAU) * 240)))
      : 380;
    const finalDur = durationMs !== null && durationMs !== undefined ? durationMs : autoDuration;

    if (!finalDur || finalDur <= 0) {
      activeCruise = null;
      lastEffectiveAnchorAU = toAnchorInitial;
      return { started: false, travelAU, target };
    }

    // Restore starting camera pose while updating logical focusId/scaleMode/preset metadata immediately
    Object.assign(camera.state, snapBefore);
    camera.setLimits({ minDistance: Math.min(snapBefore.minDistance, target.minDistance), maxDistance: Math.max(snapBefore.maxDistance, target.maxDistance) });
    camera.state.focusId = target.focusId;
    camera.state.scaleMode = target.scaleMode;
    camera.state.viewPreset = target.viewPreset;
    camera.state.zoomLevel = target.zoomLevel;

    // Parabolic arch pull-out prevents grazing through the Sun or losing depth context during cross-system jumps
    const logFrom = Math.log(fromDist);
    const logTo = Math.log(Math.max(1e-12, target.distance));
    let archLiftLog = 0;
    if (travelAU > 0.04) {
      const peakDist = Math.min(
        target.maxDistance || 1200,
        Math.max(fromDist, target.distance, Math.min(55, Math.max(0.28, travelAU * 0.56))),
      );
      archLiftLog = Math.max(0, Math.log(peakDist) - Math.max(logFrom, logTo));
    }

    activeCruise = {
      startMs,
      durationMs: finalDur,
      fromAnchor,
      toFocusId: target.focusId,
      fromScaleMode,
      toScaleMode: target.scaleMode,
      fromYaw,
      dYaw: wrapAngleDelta(fromYaw, target.yaw_rad),
      fromPitch,
      toPitch: target.pitch_rad,
      logFrom,
      logTo,
      archLiftLog,
      fromPanRight,
      toPanRight: target.panRight,
      fromPanUp,
      toPanUp: target.panUp,
      target,
      ease: 0,
      travelAU,
    };
    return { started: true, travelAU, durationMs: finalDur, target };
  }

  function finishCruise(snapshot = null) {
    if (!activeCruise) return false;
    const t = activeCruise.target;
    Object.assign(camera.state, t);
    camera.setLimits({ minDistance: t.minDistance, maxDistance: t.maxDistance });
    camera.state.distance = Math.max(t.minDistance, Math.min(t.maxDistance, t.distance));
    lastEffectiveAnchorAU = resolveBodyWorldAU(t.focusId, snapshot);
    activeCruise = null;
    return true;
  }

  function stepCruise(nowMs = null, snapshot = null) {
    if (!activeCruise) return false;
    const tNow = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const raw = (tNow - activeCruise.startMs) / activeCruise.durationMs;
    if (raw >= 1) {
      finishCruise(snapshot);
      return true;
    }
    const u = Math.max(0, Math.min(1, raw));
    const ease = u * u * (3 - 2 * u);
    activeCruise.ease = ease;

    const toAnchor = resolveBodyWorldAU(activeCruise.toFocusId, snapshot);
    lastEffectiveAnchorAU = [
      activeCruise.fromAnchor[0] + (toAnchor[0] - activeCruise.fromAnchor[0]) * ease,
      activeCruise.fromAnchor[1] + (toAnchor[1] - activeCruise.fromAnchor[1]) * ease,
      activeCruise.fromAnchor[2] + (toAnchor[2] - activeCruise.fromAnchor[2]) * ease,
    ];

    camera.state.yaw_rad = activeCruise.fromYaw + activeCruise.dYaw * ease;
    camera.state.pitch_rad = Math.max(-1.55, Math.min(1.55, activeCruise.fromPitch + (activeCruise.toPitch - activeCruise.fromPitch) * ease));
    const archFactor = Math.sin(Math.PI * ease);
    const logD = activeCruise.logFrom + (activeCruise.logTo - activeCruise.logFrom) * ease + activeCruise.archLiftLog * archFactor;
    const minD = Math.min(activeCruise.target.minDistance, Math.exp(activeCruise.logFrom) * 0.9);
    const maxD = Math.max(activeCruise.target.maxDistance, Math.exp(logD) * 1.05);
    camera.setLimits({ minDistance: minD, maxDistance: maxD });
    camera.state.distance = Math.exp(logD);
    camera.state.panRight = activeCruise.fromPanRight + (activeCruise.toPanRight - activeCruise.fromPanRight) * ease;
    camera.state.panUp = activeCruise.fromPanUp + (activeCruise.toPanUp - activeCruise.fromPanUp) * ease;
    return true;
  }

  function skipCruise(snapshot = null) {
    return finishCruise(snapshot);
  }

  function cancelCruise() {
    if (!activeCruise) return false;
    activeCruise = null;
    return true;
  }

  function getEffectiveAnchorAU(snapshot = null) {
    if (activeCruise) {
      const e = activeCruise.ease;
      const toAnchor = resolveBodyWorldAU(activeCruise.toFocusId, snapshot);
      lastEffectiveAnchorAU = [
        activeCruise.fromAnchor[0] + (toAnchor[0] - activeCruise.fromAnchor[0]) * e,
        activeCruise.fromAnchor[1] + (toAnchor[1] - activeCruise.fromAnchor[1]) * e,
        activeCruise.fromAnchor[2] + (toAnchor[2] - activeCruise.fromAnchor[2]) * e,
      ];
      return lastEffectiveAnchorAU;
    }
    lastEffectiveAnchorAU = resolveBodyWorldAU(camera.state.focusId, snapshot);
    return lastEffectiveAnchorAU;
  }

  function mapWorldToScenePos(worldAU, anchorAU, bodyMeta = null, focusMeta = null) {
    if (!activeCruise || activeCruise.fromScaleMode === activeCruise.toScaleMode) {
      const activeMode = activeCruise ? activeCruise.toScaleMode : camera.state.scaleMode;
      return mapByScaleMode(activeMode, worldAU, anchorAU, bodyMeta, focusMeta);
    }
    const e = activeCruise.ease;
    const pFrom = mapByScaleMode(activeCruise.fromScaleMode, worldAU, anchorAU, bodyMeta, focusMeta);
    const pTo = mapByScaleMode(activeCruise.toScaleMode, worldAU, anchorAU, bodyMeta, focusMeta);
    return [
      pFrom[0] + (pTo[0] - pFrom[0]) * e,
      pFrom[1] + (pTo[1] - pFrom[1]) * e,
      pFrom[2] + (pTo[2] - pFrom[2]) * e,
    ];
  }

  function setDualMidpointOverride(midAU = null) {
    dualMidpointOverrideAU = Array.isArray(midAU) && midAU.length === 3 ? [...midAU] : null;
  }

  function setSkySite(patch = {}) {
    if (!patch || typeof patch !== 'object') return;
    if (patch.bodyId !== undefined) skySite.bodyId = String(patch.bodyId);
    if (Number.isFinite(patch.lat_deg)) skySite.lat_deg = Math.max(-89.9, Math.min(89.9, Number(patch.lat_deg)));
    if (Number.isFinite(patch.lon_deg)) skySite.lon_deg = Math.max(-180, Math.min(180, Number(patch.lon_deg)));
    if (patch.siteName !== undefined) skySite.siteName = String(patch.siteName);
    if (Number.isFinite(patch.azimuth_deg)) skySite.azimuth_deg = ((Number(patch.azimuth_deg) % 360) + 360) % 360;
    if (Number.isFinite(patch.elevation_deg)) skySite.elevation_deg = Math.max(-18, Math.min(89.5, Number(patch.elevation_deg)));
  }

  function orbitSkyLook(dAz_deg, dEl_deg) {
    skySite.azimuth_deg = ((skySite.azimuth_deg + dAz_deg) % 360 + 360) % 360;
    skySite.elevation_deg = Math.max(-18, Math.min(89.5, skySite.elevation_deg + dEl_deg));
  }

  function setFrameMode(
    nextMode = 'inertial',
    { snapshot = null, catalog = [], skySitePatch = null, selectedId = null } = {},
  ) {
    const valid = ['inertial', 'sky-dome', 'corotating-em', 'corotating-se', 'chase', 'pilot'];
    const resolved = valid.includes(nextMode) ? nextMode : 'inertial';
    const prevMode = frameMode;

    if (skySitePatch) setSkySite(skySitePatch);
    if (prevMode === 'sky-dome' && resolved !== 'sky-dome') {
      if (savedScaleBeforeSky) {
        camera.setState({ scaleMode: savedScaleBeforeSky }, { preserveTransition: true });
        savedScaleBeforeSky = null;
      }
      camera.setFovDeg?.(savedFovBeforeSky || 46);
    }
    if (prevMode === 'pilot' && resolved !== 'pilot') {
      flightController.exitPilot();
    }

    dualMidpointOverrideAU = null;
    frameMode = resolved;
    camera.setState({ customBasis: null }, { preserveTransition: true });

    if (resolved === 'sky-dome') {
      if (!savedScaleBeforeSky) savedScaleBeforeSky = camera.state.scaleMode;
      savedFovBeforeSky = camera.state.fov_deg || 46;
      camera.setState({ scaleMode: 'physical', panRight: 0, panUp: 0 }, { preserveTransition: true });
      const targetBody = skySitePatch?.bodyId
        ?? (selectedId && !['sun', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(selectedId) ? selectedId : skySite.bodyId);
      const bMeta = catalog.find((b) => b.id === targetBody);
      if (bMeta && !bMeta.isArtificial && bMeta.kind !== 'star') {
        skySite.bodyId = bMeta.id;
      }
      camera.state.focusId = skySite.bodyId;
    } else if (resolved === 'pilot') {
      activeCruise = null;
      const anchorAU = lastEffectiveAnchorAU;
      const prevBasis = camera.getBasis();
      if (camera.state.scaleMode === 'log' || camera.state.scaleMode === 'schematic') {
        camera.setState({ scaleMode: 'enhanced' }, { preserveTransition: true });
      }
      flightController.enterFromCameraBasis(prevBasis, anchorAU, selectedId || camera.state.focusId || 'earth');
    } else if (resolved === 'corotating-em') {
      camera.state.focusId = 'earth';
      camera.setState({ scaleMode: 'local', minDistance: 0.0001, distance: Math.max(camera.state.distance, 0.006) });
    } else if (resolved === 'corotating-se') {
      camera.state.focusId = 'earth';
      camera.setState({ scaleMode: 'local', minDistance: 0.0005, distance: Math.max(0.028, Math.min(camera.state.distance, 0.09)) });
    } else if (resolved === 'chase' && selectedId) {
      camera.state.focusId = selectedId;
      camera.setState({ scaleMode: 'local' });
    }
    return frameMode;
  }

  function applyNeighborMoonGuard(basis, anchorAU, snapshot = null, catalog = []) {
    if (!snapshot?.bodies || !Array.isArray(catalog) || frameMode === 'sky-dome' || frameMode === 'pilot') {
      return basis;
    }
    const focusBody = catalog.find((x) => x.id === camera.state.focusId);
    const camWorld = [
      anchorAU[0] + basis.eye[0],
      anchorAU[1] + basis.eye[1],
      anchorAU[2] + basis.eye[2],
    ];
    for (const b of catalog) {
      if (!b?.id || b.id === camera.state.focusId || b.isArtificial) continue;
      const st = snapshot.bodies[b.id];
      if (!st?.rVec) continue;
      const rAU = (Number(b.radius_m) || 0) / auM;
      if (rAU <= 0) continue;
      const dx = camWorld[0] - st.rVec[0] / auM;
      const dy = camWorld[1] - st.rVec[1] / auM;
      const dz = camWorld[2] - st.rVec[2] / auM;
      const dist = Math.hypot(dx, dy, dz);
      // Host planets permit close LEO / ring-grazing inspection down to 1.015 R without clipping crust
      const factor = b.id === focusBody?.parentId ? 1.015 : 1.35;
      const minSafe = rAU * factor;
      if (dist < minSafe) {
        const n = normalizeVec3([dx, dy, dz], [0, 0, 1]);
        const push = minSafe - dist;
        return {
          ...basis,
          eye: [
            basis.eye[0] + n[0] * push,
            basis.eye[1] + n[1] * push,
            basis.eye[2] + n[2] * push,
          ],
        };
      }
    }
    return basis;
  }

  function resolveActiveBasis(
    snapshot = null,
    { catalog = [], splitEpoch = null, jdTdb = 2451545.0, frames = null, targetId = 'sun' } = {},
  ) {
    if (frameMode === 'sky-dome' && snapshot?.bodies) {
      const standBody = catalog.find((b) => b.id === skySite.bodyId) ?? catalog.find((b) => b.id === 'earth');
      const standState = standBody ? snapshot.bodies[standBody.id] : null;
      if (standBody && standState?.rVec) {
        const parentState = standBody.parentId ? snapshot.bodies[standBody.parentId] : null;
        const skyEnu = computeSurfaceEnuFrame({
          body: standBody,
          bodyState: standState,
          parentState,
          lat_deg: skySite.lat_deg,
          lon_deg: skySite.lon_deg,
          jdTdb,
          splitEpoch,
          frames,
          auM,
        });
        const basis = buildSkyDomeCameraBasis(skyEnu, {
          azimuth_deg: skySite.azimuth_deg,
          elevation_deg: skySite.elevation_deg,
        });
        lastEffectiveAnchorAU = [...skyEnu.observerWorld_AU];
        const lookBody = catalog.find((b) => b.id === targetId);
        const lookSt = lookBody ? snapshot.bodies[lookBody.id] : null;
        const sunSt = snapshot.bodies.sun;
        const sunMeta = catalog.find((b) => b.id === 'sun');
        return {
          frameMode,
          basis: { eye: basis.eye, right: basis.right, up: basis.up, forward: basis.forward },
          anchorWorldAU: skyEnu.observerWorld_AU,
          skyEnu,
          skySunAltAz: sunSt ? computeSkyBodyAltAz(skyEnu, sunSt, sunMeta) : null,
          skyTargetAltAz: lookSt && lookBody?.id !== standBody.id ? computeSkyBodyAltAz(skyEnu, lookSt, lookBody) : null,
          standBodyId: standBody.id,
          pilotTelemetry: null,
        };
      }
    }

    if (frameMode === 'pilot' && flightController.state.active) {
      const pBasis = flightController.getCameraBasis();
      lastEffectiveAnchorAU = [...pBasis.anchorWorldAU];
      return {
        frameMode,
        basis: { eye: pBasis.eye, right: pBasis.right, up: pBasis.up, forward: pBasis.forward },
        anchorWorldAU: pBasis.anchorWorldAU,
        skyEnu: null,
        pilotTelemetry: flightController.getTelemetry(targetId, snapshot),
      };
    }

    const baseAnchor = getEffectiveAnchorAU(snapshot);
    const anchorWorldAU = dualMidpointOverrideAU ? [...dualMidpointOverrideAU] : baseAnchor;
    let basis = camera.getBasis();

    if (frameMode === 'corotating-em' && snapshot?.bodies?.earth && snapshot?.bodies?.moon) {
      const syn = buildSynodicRotation({ primaryState: snapshot.bodies.earth, secondaryState: snapshot.bodies.moon });
      basis = applySynodicBasis(basis, syn);
    } else if (frameMode === 'corotating-se' && snapshot?.bodies?.sun && snapshot?.bodies?.earth) {
      const syn = buildSynodicRotation({ primaryState: snapshot.bodies.sun, secondaryState: snapshot.bodies.earth });
      basis = applySynodicBasis(basis, syn);
    } else if (frameMode === 'chase' && snapshot?.bodies) {
      const tMeta = catalog.find((b) => b.id === (targetId || camera.state.focusId));
      const tSt = snapshot.bodies[targetId || camera.state.focusId];
      if (tSt?.vVec) {
        const pSt = tMeta?.parentId ? snapshot.bodies[tMeta.parentId] : snapshot.bodies.sun;
        const chaseRot = buildVelocityChaseBasis({ targetState: tSt, parentState: pSt });
        basis = applySynodicBasis(basis, chaseRot);
      }
    }

    if (camera.state.scaleMode === 'physical' || camera.state.scaleMode === 'local') {
      basis = applyNeighborMoonGuard(basis, anchorWorldAU, snapshot, catalog);
    }

    return {
      frameMode,
      basis,
      anchorWorldAU,
      skyEnu: null,
      pilotTelemetry: null,
    };
  }

  return {
    camera,
    flightController,
    skySite,
    setSkySite,
    orbitSkyLook,
    setDualMidpointOverride,
    setFrameMode,
    getFrameMode: () => frameMode,
    resolveActiveBasis,
    setSnapshotPosResolver,
    startCruise,
    stepCruise,
    skipCruise,
    cancelCruise,
    isCruising: () => Boolean(activeCruise),
    getCruiseState: () => (activeCruise ? {
      toFocusId: activeCruise.toFocusId,
      ease: activeCruise.ease,
      travelAU: activeCruise.travelAU,
      durationMs: activeCruise.durationMs,
      fromScaleMode: activeCruise.fromScaleMode,
      toScaleMode: activeCruise.toScaleMode,
    } : null),
    getEffectiveAnchorAU,
    mapWorldToScenePos,
  };
}
