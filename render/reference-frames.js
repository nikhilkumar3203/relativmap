/**
 * render/reference-frames.js
 * Quaternion Reference Frame Engine for RELATIVMAP: TIMEFLOW (Stage 5 / v5.7.0).
 * Computes orthonormal camera bases & Float64 anchor offsets across:
 *   - 'inertial': HEJ2000 / Barycentric orbital view
 *   - 'sky-dome': "Stand on This World" Surface ENU horizon frame (gmstFromUT1 + spin matrix)
 *   - 'corotating-em': Earth–Moon synodic co-rotating frame
 *   - 'corotating-se': Sun–Earth L1/L2 synodic co-rotating frame
 *   - 'chase': Velocity-aligned chase camera following any moving body
 * Zero DOM dependencies, zero geolocation APIs, pure offline math.
 */

import { computeBodySpinRad, buildTiltedRotationMatrix3 } from './texture-manager.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const DEFAULT_AU_M = 149597870700;
const J2000_OBLIQUITY_RAD = (84381.448 / 206264.80624709636);

export const REFERENCE_FRAME_MODES = Object.freeze([
  Object.freeze({ id: 'inertial', label: 'Inertial HEJ2000', shortLabel: 'Inertial' }),
  Object.freeze({ id: 'sky-dome', label: 'Surface Sky-Dome', shortLabel: 'Sky-Dome' }),
  Object.freeze({ id: 'corotating-em', label: 'Earth–Moon Co-Rot', shortLabel: 'E-M Synodic' }),
  Object.freeze({ id: 'corotating-se', label: 'Sun–Earth L2 Co-Rot', shortLabel: 'S-E L2' }),
  Object.freeze({ id: 'chase', label: 'Velocity Chase Cam', shortLabel: 'Chase Cam' }),
]);

export const ATMOSPHERIC_SKY_PALETTES = Object.freeze({
  earth: Object.freeze({
    hasAtmosphere: true,
    zenithDay: [0.07, 0.25, 0.58],
    horizonDay: [0.46, 0.72, 0.94],
    twilightGlow: [0.95, 0.45, 0.20],
    zenithNight: [0.015, 0.024, 0.045],
    groundColor: [0.055, 0.075, 0.095],
    hazeDensity: 0.72,
    tag: 'Rayleigh Blue N2/O2 Sky (Representative Horizon)',
  }),
  mars: Object.freeze({
    hasAtmosphere: true,
    zenithDay: [0.36, 0.23, 0.16],
    horizonDay: [0.76, 0.51, 0.34],
    twilightGlow: [0.45, 0.58, 0.78], // Martian blue sunset scatter near Sun
    zenithNight: [0.018, 0.016, 0.024],
    groundColor: [0.16, 0.085, 0.055],
    hazeDensity: 0.58,
    tag: 'Dusty CO2 Butterscotch Sky + Blue Sunset Halo (Representative)',
  }),
  titan: Object.freeze({
    hasAtmosphere: true,
    zenithDay: [0.34, 0.24, 0.08],
    horizonDay: [0.78, 0.52, 0.18],
    twilightGlow: [0.92, 0.62, 0.20],
    zenithNight: [0.025, 0.018, 0.012],
    groundColor: [0.12, 0.08, 0.04],
    hazeDensity: 0.88,
    tag: 'Thick N2/CH4 Tholin Orange Haze (Representative Horizon)',
  }),
  venus: Object.freeze({
    hasAtmosphere: true,
    zenithDay: [0.58, 0.44, 0.20],
    horizonDay: [0.84, 0.68, 0.36],
    twilightGlow: [0.95, 0.72, 0.35],
    zenithNight: [0.03, 0.022, 0.015],
    groundColor: [0.18, 0.12, 0.06],
    hazeDensity: 0.94,
    tag: 'Dense Supercritical CO2 Sulfuric Cloud Deck (Representative)',
  }),
  airless: Object.freeze({
    hasAtmosphere: false,
    zenithDay: [0.012, 0.016, 0.028],
    horizonDay: [0.024, 0.032, 0.052],
    twilightGlow: [0.04, 0.05, 0.07],
    zenithNight: [0.008, 0.012, 0.022],
    groundColor: [0.075, 0.080, 0.090],
    hazeDensity: 0.0,
    tag: 'Airless Regolith Horizon — Zero Atmospheric Scatter',
  }),
});

export function getSkyPaletteForBody(bodyId) {
  if (bodyId === 'earth') return ATMOSPHERIC_SKY_PALETTES.earth;
  if (bodyId === 'mars') return ATMOSPHERIC_SKY_PALETTES.mars;
  if (bodyId === 'titan') return ATMOSPHERIC_SKY_PALETTES.titan;
  if (bodyId === 'venus') return ATMOSPHERIC_SKY_PALETTES.venus;
  return ATMOSPHERIC_SKY_PALETTES.airless;
}

export function normalizeVec3(v, fallback = [0, 0, 1]) {
  const m = Math.hypot(v[0], v[1], v[2]);
  if (!Number.isFinite(m) || m < 1e-18) return [...fallback];
  return [v[0] / m, v[1] / m, v[2] / m];
}

export function crossVec3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function dotVec3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Pure unit quaternion utilities [x, y, z, w] for gimbal-lock-free camera orientation.
 */
export function quatIdentity() {
  return [0, 0, 0, 1];
}

export function quatNormalize(q) {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function quatFromAxisAngle(axis, rad) {
  const u = normalizeVec3(axis);
  const half = rad * 0.5;
  const s = Math.sin(half);
  return [u[0] * s, u[1] * s, u[2] * s, Math.cos(half)];
}

export function quatMultiply(a, b) {
  return quatNormalize([
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ]);
}

export function quatRotateVec3(q, v) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const ix = qw * v[0] + qy * v[2] - qz * v[1];
  const iy = qw * v[1] + qz * v[0] - qx * v[2];
  const iz = qw * v[2] + qx * v[1] - qy * v[0];
  const iw = -qx * v[0] - qy * v[1] - qz * v[2];
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

export function quatSlerp(qA, qB, t) {
  const u = Math.max(0, Math.min(1, t));
  let b = qB;
  let dot = qA[0] * b[0] + qA[1] * b[1] + qA[2] * b[2] + qA[3] * b[3];
  if (dot < 0) {
    dot = -dot;
    b = [-b[0], -b[1], -b[2], -b[3]];
  }
  if (dot > 0.9995) {
    return quatNormalize([
      qA[0] + (b[0] - qA[0]) * u,
      qA[1] + (b[1] - qA[1]) * u,
      qA[2] + (b[2] - qA[2]) * u,
      qA[3] + (b[3] - qA[3]) * u,
    ]);
  }
  const theta0 = Math.acos(dot);
  const theta = theta0 * u;
  const sinT0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - dot * (Math.sin(theta) / sinT0);
  const s1 = Math.sin(theta) / sinT0;
  return quatNormalize([
    qA[0] * s0 + b[0] * s1,
    qA[1] * s0 + b[1] * s1,
    qA[2] * s0 + b[2] * s1,
    qA[3] * s0 + b[3] * s1,
  ]);
}

export function basisToQuat(right, up, forward) {
  // Basis columns: R, U, -F
  const r = normalizeVec3(right);
  const u = normalizeVec3(up);
  const b = normalizeVec3([-forward[0], -forward[1], -forward[2]]);
  const m00 = r[0], m01 = u[0], m02 = b[0];
  const m10 = r[1], m11 = u[1], m12 = b[1];
  const m20 = r[2], m21 = u[2], m22 = b[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return quatNormalize(q);
}

function mulColMat3Vec(m, v) {
  return [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
}

function computeEarthGmstRad(tdbSplit, jdTdb = 2451545.0, frames = null) {
  if (typeof frames?.gmstFromUT1 === 'function') {
    return frames.gmstFromUT1(tdbSplit ?? jdTdb);
  }
  const d = tdbSplit && 'jdInt' in tdbSplit
    ? (tdbSplit.jdInt - 2451545) + (tdbSplit.dayFrac ?? 0)
    : jdTdb - 2451545.0;
  const tut1 = d / 36525.0;
  const sec = 67310.54841 + (876600 * 3600 + 8640184.812866) * tut1 + 0.093104 * tut1 * tut1 - 6.2e-6 * tut1 * tut1 * tut1;
  const twoPi = 2 * Math.PI;
  const r = ((sec / 240) * DEG2RAD) % twoPi;
  return r < 0 ? r + twoPi : r;
}

/**
 * Compute surface ENU (East, North, Up) unit basis in Ecliptic J2000 (HEJ2000) coordinates
 * and the exact Float64 surface observer world coordinate in meters & AU.
 */
export function computeSurfaceEnuFrame({
  body,
  bodyState,
  parentState = null,
  lat_deg = 22.8,
  lon_deg = 86.18,
  altitudeAboveR_frac = 1.0004,
  jdTdb = 2451545.0,
  splitEpoch = null,
  frames = null,
  auM = DEFAULT_AU_M,
} = {}) {
  const lat = Math.max(-89.9, Math.min(89.9, Number(lat_deg) || 0)) * DEG2RAD;
  const lon = (Number(lon_deg) || 0) * DEG2RAD;
  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);

  let eastEcl;
  let northEcl;
  let upEcl;

  if (body?.id === 'earth') {
    // True IAU GMST + Equatorial -> Ecliptic rotation so Jamshedpur sunrise/noon match real astronomical tables
    const gmst = computeEarthGmstRad(splitEpoch, jdTdb, frames);
    const cg = Math.cos(gmst);
    const sg = Math.sin(gmst);
    const cEps = Math.cos(J2000_OBLIQUITY_RAD);
    const sEps = Math.sin(J2000_OBLIQUITY_RAD);
    const ecefToEcl = (v) => {
      const rx = cg * v[0] - sg * v[1];
      const ry = sg * v[0] + cg * v[1];
      const rz = v[2];
      return [rx, cEps * ry + sEps * rz, -sEps * ry + cEps * rz];
    };
    eastEcl = normalizeVec3(ecefToEcl([-sinLon, cosLon, 0]));
    northEcl = normalizeVec3(ecefToEcl([-sinLat * cosLon, -sinLat * sinLon, cosLat]));
    upEcl = normalizeVec3(ecefToEcl([cosLat * cosLon, cosLat * sinLon, sinLat]));
  } else {
    // Match exact procedural/texture sphere orientation from render/texture-manager.js
    const spinRad = computeBodySpinRad({
      body,
      jdTdb,
      splitEpoch,
      state: bodyState,
      parentState,
    });
    const rotMat = buildTiltedRotationMatrix3(body?.axialTilt_deg ?? 0, body?.tiltNodeLon_deg ?? 0, spinRad);
    // In buildSphereMesh, Prime Meridian (lon=0) sits at u=0.5 (-X) with +lon advancing around +Z
    const eastLocal = [sinLon, -cosLon, 0];
    const northLocal = [sinLat * cosLon, sinLat * sinLon, cosLat];
    const upLocal = [-cosLat * cosLon, -cosLat * sinLon, sinLat];
    eastEcl = normalizeVec3(mulColMat3Vec(rotMat, eastLocal));
    northEcl = normalizeVec3(mulColMat3Vec(rotMat, northLocal));
    upEcl = normalizeVec3(mulColMat3Vec(rotMat, upLocal));
  }

  const r_m = (Number(body?.radius_m) || 6371000) * altitudeAboveR_frac;
  const centerR = bodyState?.rVec ?? [0, 0, 0];
  const observerWorld_m = [
    centerR[0] + upEcl[0] * r_m,
    centerR[1] + upEcl[1] * r_m,
    centerR[2] + upEcl[2] * r_m,
  ];
  const observerWorld_AU = [
    observerWorld_m[0] / auM,
    observerWorld_m[1] / auM,
    observerWorld_m[2] / auM,
  ];

  return {
    east: eastEcl,
    north: northEcl,
    up: upEcl,
    observerWorld_m,
    observerWorld_AU,
    lat_deg: lat * RAD2DEG,
    lon_deg: lon * RAD2DEG,
    palette: getSkyPaletteForBody(body?.id),
  };
}

/**
 * Convert Surface ENU frame + camera look (azimuth_deg: 0=N, 90=E; elevation_deg: 0=horizon, 90=zenith)
 * into a standard camera basis { eye: [0,0,0], right, up, forward, anchorWorldAU }.
 */
export function buildSkyDomeCameraBasis(enu, { azimuth_deg = 180, elevation_deg = 22 } = {}) {
  const az = (Number(azimuth_deg) || 0) * DEG2RAD;
  const el = Math.max(-18, Math.min(89.5, Number(elevation_deg) || 0)) * DEG2RAD;
  const cEl = Math.cos(el);
  const sEl = Math.sin(el);
  const cAz = Math.cos(az);
  const sAz = Math.sin(az);

  const forward = normalizeVec3([
    cEl * (cAz * enu.north[0] + sAz * enu.east[0]) + sEl * enu.up[0],
    cEl * (cAz * enu.north[1] + sAz * enu.east[1]) + sEl * enu.up[1],
    cEl * (cAz * enu.north[2] + sAz * enu.east[2]) + sEl * enu.up[2],
  ]);
  const right = normalizeVec3([
    cAz * enu.east[0] - sAz * enu.north[0],
    cAz * enu.east[1] - sAz * enu.north[1],
    cAz * enu.east[2] - sAz * enu.north[2],
  ]);
  const up = normalizeVec3(crossVec3(right, forward));

  return {
    eye: [0, 0, 0],
    right,
    up,
    forward,
    anchorWorldAU: enu.observerWorld_AU,
    azimuth_deg: ((az * RAD2DEG) % 360 + 360) % 360,
    elevation_deg: el * RAD2DEG,
  };
}

/**
 * Compute target Altitude (deg), Azimuth (deg) & angular diameter (arcmin/deg) from Surface ENU frame.
 */
export function computeSkyBodyAltAz(enu, targetState, targetBody = null) {
  if (!enu || !targetState?.rVec) return null;
  const dx = targetState.rVec[0] - enu.observerWorld_m[0];
  const dy = targetState.rVec[1] - enu.observerWorld_m[1];
  const dz = targetState.rVec[2] - enu.observerWorld_m[2];
  const dist_m = Math.hypot(dx, dy, dz);
  if (dist_m < 1) return null;
  const dir = [dx / dist_m, dy / dist_m, dz / dist_m];
  const sinAlt = Math.max(-1, Math.min(1, dotVec3(dir, enu.up)));
  const altitude_deg = Math.asin(sinAlt) * RAD2DEG;
  const eProj = dotVec3(dir, enu.east);
  const nProj = dotVec3(dir, enu.north);
  const azRaw = Math.atan2(eProj, nProj) * RAD2DEG;
  const azimuth_deg = ((azRaw % 360) + 360) % 360;
  const r_m = Number(targetBody?.radius_m) || 0;
  const angularDiameter_deg = r_m > 0 ? 2 * Math.asin(Math.min(1, r_m / dist_m)) * RAD2DEG : 0;

  return {
    altitude_deg,
    azimuth_deg,
    distance_m: dist_m,
    angularDiameter_deg,
    angularDiameter_arcmin: angularDiameter_deg * 60,
    aboveHorizon: altitude_deg > -0.25,
  };
}

/**
 * Build Co-Rotating Synodic Rotation Matrix (row basis E_x, E_y, E_z) aligning
 * Primary -> Secondary along +X and orbital angular momentum h = r × v along +Z.
 * Orbit cam angles (yaw, pitch, distance) operate cleanly inside the rotating synodic frame!
 */
export function buildSynodicRotation({ primaryState, secondaryState, fallbackUp = [0, 0, 1] } = {}) {
  const rp = primaryState?.rVec ?? [0, 0, 0];
  const rs = secondaryState?.rVec ?? [1, 0, 0];
  const vp = primaryState?.vVec ?? [0, 0, 0];
  const vs = secondaryState?.vVec ?? [0, 1, 0];

  const relR = [rs[0] - rp[0], rs[1] - rp[1], rs[2] - rp[2]];
  const relV = [vs[0] - vp[0], vs[1] - vp[1], vs[2] - vp[2]];
  const xAxis = normalizeVec3(relR, [1, 0, 0]);
  const zAxis = normalizeVec3(crossVec3(relR, relV), fallbackUp);
  const yAxis = normalizeVec3(crossVec3(zAxis, xAxis), [0, 1, 0]);

  return { xAxis, yAxis, zAxis };
}

/**
 * Map an Ecliptic camera basis { eye, right, up, forward } into Synodic or Velocity-Chase rotating basis.
 */
export function applySynodicBasis(baseBasis, synodic) {
  const mapVec = (v) => [
    v[0] * synodic.xAxis[0] + v[1] * synodic.yAxis[0] + v[2] * synodic.zAxis[0],
    v[0] * synodic.xAxis[1] + v[1] * synodic.yAxis[1] + v[2] * synodic.zAxis[1],
    v[0] * synodic.xAxis[2] + v[1] * synodic.yAxis[2] + v[2] * synodic.zAxis[2],
  ];
  return {
    eye: mapVec(baseBasis.eye),
    right: normalizeVec3(mapVec(baseBasis.right)),
    up: normalizeVec3(mapVec(baseBasis.up)),
    forward: normalizeVec3(mapVec(baseBasis.forward)),
  };
}

/**
 * Build Velocity-Aligned Chase basis: +X tracks body velocity direction vHat,
 * +Z aligns with orbital angular momentum h = r × v.
 */
export function buildVelocityChaseBasis({ targetState, parentState = null } = {}) {
  const rv = targetState?.rVec ?? [1, 0, 0];
  const pv = parentState?.rVec ?? [0, 0, 0];
  const vv = targetState?.vVec ?? [0, 1, 0];
  const pvv = parentState?.vVec ?? [0, 0, 0];

  const relR = [rv[0] - pv[0], rv[1] - pv[1], rv[2] - pv[2]];
  const relV = [vv[0] - pvv[0], vv[1] - pvv[1], vv[2] - pvv[2]];
  const xAxis = normalizeVec3(relV, [0, 1, 0]);
  const zAxis = normalizeVec3(crossVec3(relR, relV), [0, 0, 1]);
  const yAxis = normalizeVec3(crossVec3(zAxis, xAxis), [-1, 0, 0]);
  return { xAxis, yAxis, zAxis };
}
