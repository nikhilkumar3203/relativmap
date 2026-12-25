/**
 * Hybrid WebGL 2 / WebGL 1 + 2D HUD + Canvas 2D Fallback Renderer for RELATIVMAP: TIMEFLOW.
 * Uses pure Float64 camera-relative coordinates from render/camera3d.js, shares render/starfield.js
 * and projection state with render/timeflow-canvas.js so 2D reticles & WebGL globes align sub-pixel
 * identically, supports webglcontextlost/restored recovery, and offers clean Stage 4 texture hooks.
 */

import { createTimeflowRenderer } from './timeflow-canvas.js';
import { createStarfieldCatalog } from './starfield.js';

export const GRAPHICS_TIERS = Object.freeze({
  PERFORMANCE: 'performance',
  BALANCED: 'balanced',
  HIGH: 'high',
});

const DEG2RAD = Math.PI / 180;

/**
 * Pure equirectangular UV sphere mesh generator (longitude u: 0->1 eastward, latitude v: 0 North -> 1 South).
 */
export function buildSphereMesh(latBands = 28, lonBands = 44) {
  const vertCount = (latBands + 1) * (lonBands + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(latBands * lonBands * 6);

  let pIdx = 0;
  let uIdx = 0;
  for (let lat = 0; lat <= latBands; lat += 1) {
    const v = lat / latBands; // 0 = North Pole (+Z), 1 = South Pole (-Z)
    const theta = v * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonBands; lon += 1) {
      const u = lon / lonBands; // 0 -> 1 eastward around +Z polar axis
      const phi = u * Math.PI * 2;
      const nx = sinT * Math.cos(phi);
      const ny = sinT * Math.sin(phi);
      const nz = cosT;
      positions[pIdx] = nx;
      positions[pIdx + 1] = ny;
      positions[pIdx + 2] = nz;
      normals[pIdx] = nx;
      normals[pIdx + 1] = ny;
      normals[pIdx + 2] = nz;
      pIdx += 3;
      uvs[uIdx] = u;
      uvs[uIdx + 1] = v;
      uIdx += 2;
    }
  }

  let iIdx = 0;
  for (let lat = 0; lat < latBands; lat += 1) {
    for (let lon = 0; lon < lonBands; lon += 1) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices[iIdx++] = first;
      indices[iIdx++] = second;
      indices[iIdx++] = first + 1;
      indices[iIdx++] = second;
      indices[iIdx++] = second + 1;
      indices[iIdx++] = first + 1;
    }
  }

  return { positions, normals, uvs, indices, indexCount: indices.length };
}

/**
 * Pure planetary ring annulus mesh in body equatorial XY plane (u = radial 0 inner -> 1 outer).
 */
export function buildRingDiscMesh(innerRatio = 1.24, outerRatio = 2.35, segments = 72) {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices = new Uint16Array(segments * 6);

  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const v0 = i * 2;
    positions[v0 * 3] = innerRatio * ca;
    positions[v0 * 3 + 1] = innerRatio * sa;
    positions[v0 * 3 + 2] = 0;
    uvs[v0 * 2] = 0;
    uvs[v0 * 2 + 1] = i / segments;

    const v1 = v0 + 1;
    positions[v1 * 3] = outerRatio * ca;
    positions[v1 * 3 + 1] = outerRatio * sa;
    positions[v1 * 3 + 2] = 0;
    uvs[v1 * 2] = 1;
    uvs[v1 * 2 + 1] = i / segments;
  }

  let k = 0;
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[k++] = a;
    indices[k++] = b;
    indices[k++] = c;
    indices[k++] = c;
    indices[k++] = b;
    indices[k++] = d;
  }

  return { positions, uvs, indices, indexCount: indices.length };
}

/**
 * Pure 3D procedural spacecraft geometry (central gold-foil bus + twin solar array wings + HGA dish)
 * oriented inside unit radius [-1, 1] so Close-Up inspects articulated craft without external assets.
 */
export function buildSpacecraftMesh() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const pushQuad = (a, b, c, d, nrm, u0 = 0.1, u1 = 0.9) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    normals.push(...nrm, ...nrm, ...nrm, ...nrm);
    uvs.push(u0, 0.2, u1, 0.2, u1, 0.8, u0, 0.8);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Central octagonal module prism along Z [-0.28 .. +0.28], radius 0.22
  const segs = 8;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const x0 = Math.cos(a0) * 0.22, y0 = Math.sin(a0) * 0.22;
    const x1 = Math.cos(a1) * 0.22, y1 = Math.sin(a1) * 0.22;
    const nx = Math.cos(0.5 * (a0 + a1)), ny = Math.sin(0.5 * (a0 + a1));
    pushQuad([x0, y0, -0.26], [x1, y1, -0.26], [x1, y1, 0.26], [x0, y0, 0.26], [nx, ny, 0], 0.45, 0.65);
  }
  // End caps (+Z / -Z)
  for (const [z, nz] of [[0.26, 1], [-0.26, -1]]) {
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const base = positions.length / 3;
      positions.push(0, 0, z, Math.cos(a0) * 0.22, Math.sin(a0) * 0.22, z, Math.cos(a1) * 0.22, Math.sin(a1) * 0.22, z);
      normals.push(0, 0, nz, 0, 0, nz, 0, 0, nz);
      uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
      indices.push(base, base + 1, base + 2);
    }
  }
  // Twin Solar Array Wings along +X [0.30..0.98] & -X [-0.98..-0.30], double-sided normal tilt
  pushQuad([0.28, -0.22, 0.02], [0.98, -0.22, 0.06], [0.98, 0.22, 0.06], [0.28, 0.22, 0.02], [0, 0, 1], 0.05, 0.35);
  pushQuad([0.28, 0.22, -0.02], [0.98, 0.22, 0.02], [0.98, -0.22, 0.02], [0.28, -0.22, -0.02], [0, 0, -1], 0.05, 0.35);
  pushQuad([-0.98, -0.22, 0.06], [-0.28, -0.22, 0.02], [-0.28, 0.22, 0.02], [-0.98, 0.22, 0.06], [0, 0, 1], 0.05, 0.35);
  pushQuad([-0.98, 0.22, 0.02], [-0.28, 0.22, -0.02], [-0.28, -0.22, -0.02], [-0.98, -0.22, 0.02], [0, 0, -1], 0.05, 0.35);
  // High-Gain Parabolic Dish Antenna along +Y [0.24..0.52]
  for (let i = 0; i < 10; i += 1) {
    const a0 = (i / 10) * Math.PI * 2;
    const a1 = ((i + 1) / 10) * Math.PI * 2;
    const base = positions.length / 3;
    positions.push(
      0, 0.28, 0,
      Math.cos(a0) * 0.26, 0.36, Math.sin(a0) * 0.26,
      Math.cos(a1) * 0.26, 0.36, Math.sin(a1) * 0.26,
    );
    normals.push(0, 1, 0, Math.cos(a0) * 0.3, 0.9, Math.sin(a0) * 0.3, Math.cos(a1) * 0.3, 0.9, Math.sin(a1) * 0.3);
    uvs.push(0.85, 0.5, 0.85, 0.5, 0.85, 0.5);
    indices.push(base, base + 1, base + 2);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
    indexCount: indices.length,
  };
}

function getTriaxialAsteroidShape(body) {
  if (!body) return [1, 1, 1, 0];
  if (body.id === 'eros') return [1.65, 0.72, 0.62, 0.16];
  if (body.id === 'bennu') return [1.06, 1.02, 0.88, 0.15];
  if (body.id === 'apophis') return [1.32, 0.86, 0.74, 0.16];
  if (body.id === 'vesta') return [1.09, 1.05, 0.84, 0.08];
  if (body.id === 'haumea') return [1.62, 1.24, 0.74, 0.02];
  if (body.id === 'comet-67p') return [1.45, 0.86, 0.72, 0.22];
  if (body.id === 'oumuamua') return [1.9, 0.55, 0.45, 0.12];
  if (body.kind === 'asteroid') return [1.22, 0.94, 0.82, 0.14];
  if (body.kind === 'comet') return [1.28, 0.92, 0.80, 0.18];
  return [1, 1, 1, 0];
}

function hexToRgbNorm(hex) {
  const clean = String(hex || '#94A3B8').replace('#', '');
  const full = clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [0.6, 0.7, 0.8];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function buildBodyRotationMatrix(tiltDeg = 0, spinRad = 0, out = null) {
  const tilt = tiltDeg * DEG2RAD;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const cs = Math.cos(spinRad);
  const ss = Math.sin(spinRad);
  // Rx(tilt) * Rz(spin): column-major mat3 for GLSL
  const m = out instanceof Float32Array && out.length >= 9 ? out : new Float32Array(9);
  m[0] = cs;
  m[1] = ct * ss;
  m[2] = st * ss;
  m[3] = -ss;
  m[4] = ct * cs;
  m[5] = st * cs;
  m[6] = 0;
  m[7] = -st;
  m[8] = ct;
  return m;
}

export function compileProgram(gl, vsSrc, fsSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(vs);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error(`VS compile error: ${log}`);
  }
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(fs);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error(`FS compile error: ${log}`);
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

// GLSL ES 1.00 shaders work identically across WebGL 2 & older Android WebGL 1 GPUs
const BG_VS = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.999, 1.0);
  }
`;

const BG_FS = `
  precision mediump float;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - vec2(0.5, 0.55)) * vec2(1.0, 0.85));
    float t = clamp(d / 0.85, 0.0, 1.0);
    vec3 innerCol = vec3(0.055, 0.090, 0.157);
    vec3 outerCol = vec3(0.024, 0.035, 0.059);
    gl_FragColor = vec4(mix(innerCol, outerCol, t), 1.0);
  }
`;

const STAR_VS = `
  attribute vec3 aDir;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform float uDpr;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float zc = dot(aDir, uForward);
    if (zc <= 0.12) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = aColor;
      return;
    }
    float xc = dot(aDir, uRight);
    float yc = dot(aDir, uUp);
    gl_Position = vec4(uProjScale.x * xc / zc, uProjScale.y * yc / zc, 0.995, 1.0);
    gl_PointSize = aSize * uDpr;
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;

const STAR_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uSoftGlow;
  void main() {
    if (vAlpha <= 0.0) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    if (r > 1.0) discard;
    float falloff = uSoftGlow > 0.5 ? exp(-r * r * 2.6) : smoothstep(1.0, 0.15, r);
    gl_FragColor = vec4(vColor, vAlpha * falloff);
  }
`;

const LINE_VS = `
  attribute vec3 aDir;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  void main() {
    float zc = dot(aDir, uForward);
    if (zc <= 0.15) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float xc = dot(aDir, uRight);
    float yc = dot(aDir, uUp);
    gl_Position = vec4(uProjScale.x * xc / zc, uProjScale.y * yc / zc, 0.994, 1.0);
  }
`;

const LINE_FS = `
  precision mediump float;
  uniform vec4 uColor;
  void main() {
    gl_FragColor = uColor;
  }
`;

const SPHERE_VS = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec2 aUv;
  uniform vec3 uBodyPos;
  uniform float uBodyRadius;
  uniform mat3 uBodyRot;
  uniform vec3 uShapeScale;
  uniform float uShapeRough;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocalPos;
  void main() {
    float ripple = 1.0 + uShapeRough * (sin(aPos.x * 5.2 + aPos.y * 4.1) * cos(aPos.z * 6.3));
    vec3 shapedPos = aPos * uShapeScale * ripple;
    vec3 shapedNrm = normalize(aNormal / max(vec3(0.25), uShapeScale));
    vec3 rotPos = uBodyRot * shapedPos;
    vec3 rotNrm = normalize(uBodyRot * shapedNrm);
    vec3 pScene = uBodyPos + uBodyRadius * rotPos;
    vec3 rel = pScene - uCamPos;
    float xCam = dot(rel, uRight);
    float yCam = dot(rel, uUp);
    float zCam = dot(rel, uForward);
    float n = uDepthParams.x;
    float f = uDepthParams.y;
    gl_Position = vec4(
      uProjScale.x * xCam,
      uProjScale.y * yCam,
      ((f + n) * zCam - 2.0 * f * n) / (f - n),
      zCam
    );
    vWorldNormal = rotNrm;
    vViewDir = normalize(-rel);
    vUv = aUv;
    vLocalPos = aPos;
  }
`;

const SPHERE_FS = `
  precision mediump float;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocalPos;
  uniform vec3 uBaseColor;
  uniform vec3 uLightDir;
  uniform float uIsSun;
  uniform float uHasTexture;
  uniform sampler2D uTex;
  uniform float uHasClouds;
  uniform sampler2D uCloudTex;
  uniform float uCloudOffset;
  uniform float uHasNight;
  uniform sampler2D uNightTex;
  uniform float uGasBandMode;
  uniform float uAtmGlow;
  uniform vec3 uAtmColor;
  uniform float uSunRedGiant;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewDir);
    if (uIsSun > 0.5) {
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      vec3 coreCol = uHasTexture > 0.5
        ? texture2D(uTex, vUv).rgb
        : mix(vec3(0.99, 0.72, 0.08), vec3(1.0, 0.97, 0.84), pow(max(0.0001, ndv), 0.55));
      if (uSunRedGiant > 0.5) {
        coreCol = mix(coreCol, vec3(0.92, 0.34, 0.08), 0.68);
      }
      // Realistic solar limb darkening
      float limbDark = 0.58 + 0.42 * pow(max(0.0001, ndv), 0.45);
      gl_FragColor = vec4(coreCol * limbDark * 1.08, 1.0);
      return;
    }

    // Strictly camera-independent incoming sunlight direction
    float lenL = length(uLightDir);
    vec3 L = lenL > 0.0001 ? (uLightDir / lenL) : vec3(1.0, 0.0, 0.0);
    float ndl = dot(N, L);
    float dayDot = max(0.0, ndl);
    float twilight = smoothstep(-0.14, 0.08, ndl);
    float diff = 0.038 + 0.092 * twilight + 0.870 * pow(max(0.0001, dayDot), 0.90);

    vec3 albedo;
    if (uHasTexture > 0.5) {
      albedo = texture2D(uTex, vUv).rgb;
    } else if (uGasBandMode > 0.5) {
      float lat = vLocalPos.z;
      float band = 0.5 + 0.5 * sin(lat * 26.0 + sin(vUv.x * 12.566) * 0.35);
      albedo = mix(uBaseColor * 0.76, min(vec3(1.0), uBaseColor * 1.22 + vec3(0.08)), band);
    } else {
      albedo = uBaseColor;
    }

    vec3 lit = albedo * diff;

    // Optional real night-lights emission on unlit hemisphere only
    if (uHasNight > 0.5) {
      float nightMask = smoothstep(0.06, -0.25, ndl);
      lit += texture2D(uNightTex, vUv).rgb * nightMask * 0.88;
    }

    // Optional simulated cloud shell tied to simulation rotation offset
    if (uHasClouds > 0.5) {
      vec2 cUv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
      float cld = texture2D(uCloudTex, cUv).r;
      lit = mix(lit, vec3(0.97, 0.98, 1.0) * diff, clamp(cld * 0.72, 0.0, 0.78));
    }

    // Atmospheric Fresnel scattering rim on lit crescent only (never casts artificial camera shadow)
    if (uAtmGlow > 0.01) {
      float rimTerm = max(0.0001, 1.0 - clamp(dot(N, V), 0.0, 1.0));
      float fresnel = pow(rimTerm, 2.8);
      float sunSide = smoothstep(-0.22, 0.35, ndl);
      lit += uAtmColor * fresnel * (0.14 + 0.86 * sunSide) * uAtmGlow;
    }

    gl_FragColor = vec4(lit, 1.0);
  }
`;

const RING_VS = `
  attribute vec3 aPos;
  attribute vec2 aUv;
  uniform vec3 uBodyPos;
  uniform float uBodyRadius;
  uniform mat3 uBodyRot;
  uniform vec2 uRingRadii;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  varying vec2 vUv;
  varying vec3 vLocalRingPos;
  void main() {
    float baseLen = max(0.001, length(aPos.xy));
    vec2 radialUnit = aPos.xy / baseLen;
    float rRatio = mix(uRingRadii.x, uRingRadii.y, aUv.x);
    vec3 scaledPos = vec3(radialUnit * rRatio, aPos.z);
    vec3 rotPos = uBodyRot * scaledPos;
    vec3 pScene = uBodyPos + uBodyRadius * rotPos;
    vec3 rel = pScene - uCamPos;
    float xCam = dot(rel, uRight);
    float yCam = dot(rel, uUp);
    float zCam = dot(rel, uForward);
    float n = uDepthParams.x;
    float f = uDepthParams.y;
    // Unclamped homogeneous clip w = zCam enables clean hardware frustum clipping at close zoom
    gl_Position = vec4(
      uProjScale.x * xCam,
      uProjScale.y * yCam,
      ((f + n) * zCam - 2.0 * f * n) / (f - n),
      zCam
    );
    vUv = aUv;
    vLocalRingPos = rotPos;
  }
`;

const RING_FS = `
  precision mediump float;
  varying vec2 vUv;
  varying vec3 vLocalRingPos;
  uniform vec3 uRingColor;
  uniform vec3 uLightDir;
  uniform float uHasTexture;
  uniform sampler2D uRingTex;
  uniform float uShadowRadiusRatio;
  uniform float uRingOpacity;
  uniform float uIsCometTail;
  void main() {
    vec3 col;
    float alpha;
    if (uIsCometTail > 0.5) {
      // vUv.x runs radially inner->outer [0..1] across 360 deg (vUv.y is azimuthal)
      float radial = 1.0 - clamp(vUv.x, 0.0, 1.0);
      col = uRingColor;
      alpha = radial * radial * uRingOpacity;
      if (alpha < 0.008) discard;
      gl_FragColor = vec4(col, alpha);
      return;
    }
    if (uHasTexture > 0.5) {
      vec4 t = texture2D(uRingTex, vec2(vUv.x, 0.5));
      col = t.rgb;
      alpha = t.a * uRingOpacity;
    } else {
      float cassini = smoothstep(0.02, 0.06, abs(vUv.x - 0.61));
      float fade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
      col = uRingColor * (0.85 + 0.15 * sin(vUv.x * 48.0));
      alpha = (0.35 + 0.35 * fade) * cassini * uRingOpacity;
    }
    if (alpha < 0.008) discard;

    // Analytic planet shadow cylinder behind planet along -uLightDir
    float lenL = length(uLightDir);
    vec3 L = lenL > 0.0001 ? (uLightDir / lenL) : vec3(1.0, 0.0, 0.0);
    float along = dot(vLocalRingPos, L);
    float shadow = 1.0;
    if (along < 0.0) {
      vec3 perp = vLocalRingPos - along * L;
      float dPerp = length(perp);
      shadow = smoothstep(uShadowRadiusRatio * 0.96, uShadowRadiusRatio * 1.04, dPerp);
      shadow = mix(0.16, 1.0, shadow);
    }
    gl_FragColor = vec4(col * shadow, alpha);
  }
`;

export function createTimeflowHybridRenderer(
  { glCanvas, overlayCanvas },
  engine,
  {
    onSelectBody = null,
    onDoubleTapBody = null,
    onLongPressBody = null,
    onCanvasGestureStart = null,
    onCameraChange = null,
    onFreeFlightPinchThrust = null,
    onRendererStatus = null,
    initialTier = GRAPHICS_TIERS.BALANCED,
    constellations = false,
  } = {},
) {
  const starfield = createStarfieldCatalog({ fieldCount: 2600 });
  let tier = Object.values(GRAPHICS_TIERS).includes(initialTier) ? initialTier : GRAPHICS_TIERS.BALANCED;
  let showConstellations = Boolean(constellations);
  let chaosProfile = null;
  let textureProvider = null;

  let gl = null;
  let isWebGL2 = false;
  let contextLost = false;
  let glResources = null;
  let dpr = 1;
  let cachedWidth = 0;
  let cachedHeight = 0;
  let compositeCanvas = null;
  const fallbackRotCache = new Map();
  const scratchCometMat = new Float32Array(9);
  const scratchCamPos = new Float32Array(3);
  const scratchLightDir = [1, 0, 0];

  function computeEffectiveApi() {
    if (tier === GRAPHICS_TIERS.PERFORMANCE || contextLost || !gl || !glResources) {
      return 'canvas2d';
    }
    return isWebGL2 ? 'webgl2' : 'webgl1';
  }

  function emitStatus() {
    onRendererStatus?.({
      api: computeEffectiveApi(),
      tier,
      contextLost,
      webglSupported: Boolean(gl),
      starCount: starfield.starCount,
    });
  }

  function disposeGLResources() {
    if (!gl || !glResources) {
      glResources = null;
      return;
    }
    try {
      textureProvider?.disposeAll?.(gl);
      const { programs, buffers, vaos } = glResources;
      if (isWebGL2 && vaos && typeof gl.deleteVertexArray === 'function') {
        for (const v of vaos) if (v) gl.deleteVertexArray(v);
      }
      for (const b of buffers) if (b) gl.deleteBuffer(b);
      for (const p of programs) if (p) gl.deleteProgram(p);
    } catch {
      // Safe no-op during lost context teardown
    }
    glResources = null;
  }

  function initGLResources() {
    if (!gl || contextLost) return false;
    disposeGLResources();
    try {
      const bgProg = compileProgram(gl, BG_VS, BG_FS);
      const starProg = compileProgram(gl, STAR_VS, STAR_FS);
      const lineProg = compileProgram(gl, LINE_VS, LINE_FS);
      const sphereProg = compileProgram(gl, SPHERE_VS, SPHERE_FS);
      const ringProg = compileProgram(gl, RING_VS, RING_FS);

      const quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      const starDirBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, starDirBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.dirs, gl.STATIC_DRAW);

      const starColBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, starColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.colors, gl.STATIC_DRAW);

      const starSizeBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, starSizeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.sizes, gl.STATIC_DRAW);

      const starAlphaBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, starAlphaBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.alphas, gl.STATIC_DRAW);

      const mwDirBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mwDirBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.mwDirs, gl.STATIC_DRAW);

      const mwColBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mwColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.mwColors, gl.STATIC_DRAW);

      const mwSizeBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mwSizeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.mwSizes, gl.STATIC_DRAW);

      const mwAlphaBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mwAlphaBuf);
      gl.bufferData(gl.ARRAY_BUFFER, starfield.mwAlphas, gl.STATIC_DRAW);

      const constVerts = [];
      for (const c of starfield.constellations) {
        for (const [a, b] of c.segments) {
          constVerts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
        }
      }
      const constBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, constBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(constVerts), gl.STATIC_DRAW);

      const lowLat = 22;
      const lowLon = 34;
      const highLat = tier === GRAPHICS_TIERS.HIGH ? 60 : 44;
      const highLon = tier === GRAPHICS_TIERS.HIGH ? 90 : 66;
      const sphereMesh = buildSphereMesh(lowLat, lowLon);
      const spPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, spPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, sphereMesh.positions, gl.STATIC_DRAW);

      const spNrmBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, spNrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, sphereMesh.normals, gl.STATIC_DRAW);

      const spUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, spUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, sphereMesh.uvs, gl.STATIC_DRAW);

      const spIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphereMesh.indices, gl.STATIC_DRAW);

      const sphereHighMesh = buildSphereMesh(highLat, highLon);
      const spHiPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, spHiPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, sphereHighMesh.positions, gl.STATIC_DRAW);

      const spHiNrmBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, spHiNrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, sphereHighMesh.normals, gl.STATIC_DRAW);

      const spHiUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, spHiUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, sphereHighMesh.uvs, gl.STATIC_DRAW);

      const spHiIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spHiIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphereHighMesh.indices, gl.STATIC_DRAW);

      const craftMesh = buildSpacecraftMesh();
      const crPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, crPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, craftMesh.positions, gl.STATIC_DRAW);

      const crNrmBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, crNrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, craftMesh.normals, gl.STATIC_DRAW);

      const crUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, crUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, craftMesh.uvs, gl.STATIC_DRAW);

      const crIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, crIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, craftMesh.indices, gl.STATIC_DRAW);

      const ringMesh = buildRingDiscMesh(1.24, 2.35, 96);
      const rgPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rgPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, ringMesh.positions, gl.STATIC_DRAW);

      const rgUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rgUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, ringMesh.uvs, gl.STATIC_DRAW);

      const rgIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rgIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ringMesh.indices, gl.STATIC_DRAW);

      const makeMeshVao = (pB, nB, uB, iB) => {
        if (!isWebGL2 || typeof gl.createVertexArray !== 'function') return null;
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const pLoc = gl.getAttribLocation(sphereProg, 'aPos');
        const nLoc = gl.getAttribLocation(sphereProg, 'aNormal');
        const uLoc = gl.getAttribLocation(sphereProg, 'aUv');
        gl.bindBuffer(gl.ARRAY_BUFFER, pB);
        gl.enableVertexAttribArray(pLoc);
        gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, nB);
        gl.enableVertexAttribArray(nLoc);
        gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, uB);
        gl.enableVertexAttribArray(uLoc);
        gl.vertexAttribPointer(uLoc, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iB);
        gl.bindVertexArray(null);
        return vao;
      };
      const sphereVao = makeMeshVao(spPosBuf, spNrmBuf, spUvBuf, spIdxBuf);
      const sphereHighVao = makeMeshVao(spHiPosBuf, spHiNrmBuf, spHiUvBuf, spHiIdxBuf);
      const craftVao = makeMeshVao(crPosBuf, crNrmBuf, crUvBuf, crIdxBuf);

      glResources = {
        programs: [bgProg, starProg, lineProg, sphereProg, ringProg],
        aBgPos: gl.getAttribLocation(bgProg, 'aPos'),
        aStar: {
          dir: gl.getAttribLocation(starProg, 'aDir'),
          color: gl.getAttribLocation(starProg, 'aColor'),
          size: gl.getAttribLocation(starProg, 'aSize'),
          alpha: gl.getAttribLocation(starProg, 'aAlpha'),
        },
        uStar: {
          right: gl.getUniformLocation(starProg, 'uRight'),
          up: gl.getUniformLocation(starProg, 'uUp'),
          forward: gl.getUniformLocation(starProg, 'uForward'),
          projScale: gl.getUniformLocation(starProg, 'uProjScale'),
          dpr: gl.getUniformLocation(starProg, 'uDpr'),
          softGlow: gl.getUniformLocation(starProg, 'uSoftGlow'),
        },
        aLineDir: gl.getAttribLocation(lineProg, 'aDir'),
        uLine: {
          right: gl.getUniformLocation(lineProg, 'uRight'),
          up: gl.getUniformLocation(lineProg, 'uUp'),
          forward: gl.getUniformLocation(lineProg, 'uForward'),
          projScale: gl.getUniformLocation(lineProg, 'uProjScale'),
          color: gl.getUniformLocation(lineProg, 'uColor'),
        },
        aSphere: {
          pos: gl.getAttribLocation(sphereProg, 'aPos'),
          normal: gl.getAttribLocation(sphereProg, 'aNormal'),
          uv: gl.getAttribLocation(sphereProg, 'aUv'),
        },
        uSphere: {
          camPos: gl.getUniformLocation(sphereProg, 'uCamPos'),
          right: gl.getUniformLocation(sphereProg, 'uRight'),
          up: gl.getUniformLocation(sphereProg, 'uUp'),
          forward: gl.getUniformLocation(sphereProg, 'uForward'),
          projScale: gl.getUniformLocation(sphereProg, 'uProjScale'),
          depthParams: gl.getUniformLocation(sphereProg, 'uDepthParams'),
          bodyPos: gl.getUniformLocation(sphereProg, 'uBodyPos'),
          bodyRadius: gl.getUniformLocation(sphereProg, 'uBodyRadius'),
          bodyRot: gl.getUniformLocation(sphereProg, 'uBodyRot'),
          shapeScale: gl.getUniformLocation(sphereProg, 'uShapeScale'),
          shapeRough: gl.getUniformLocation(sphereProg, 'uShapeRough'),
          baseColor: gl.getUniformLocation(sphereProg, 'uBaseColor'),
          lightDir: gl.getUniformLocation(sphereProg, 'uLightDir'),
          isSun: gl.getUniformLocation(sphereProg, 'uIsSun'),
          sunRedGiant: gl.getUniformLocation(sphereProg, 'uSunRedGiant'),
          gasBandMode: gl.getUniformLocation(sphereProg, 'uGasBandMode'),
          atmGlow: gl.getUniformLocation(sphereProg, 'uAtmGlow'),
          atmColor: gl.getUniformLocation(sphereProg, 'uAtmColor'),
          tex: gl.getUniformLocation(sphereProg, 'uTex'),
          hasTexture: gl.getUniformLocation(sphereProg, 'uHasTexture'),
          cloudTex: gl.getUniformLocation(sphereProg, 'uCloudTex'),
          hasClouds: gl.getUniformLocation(sphereProg, 'uHasClouds'),
          cloudOffset: gl.getUniformLocation(sphereProg, 'uCloudOffset'),
          nightTex: gl.getUniformLocation(sphereProg, 'uNightTex'),
          hasNight: gl.getUniformLocation(sphereProg, 'uHasNight'),
        },
        aRing: {
          pos: gl.getAttribLocation(ringProg, 'aPos'),
          uv: gl.getAttribLocation(ringProg, 'aUv'),
        },
        uRing: {
          camPos: gl.getUniformLocation(ringProg, 'uCamPos'),
          right: gl.getUniformLocation(ringProg, 'uRight'),
          up: gl.getUniformLocation(ringProg, 'uUp'),
          forward: gl.getUniformLocation(ringProg, 'uForward'),
          projScale: gl.getUniformLocation(ringProg, 'uProjScale'),
          depthParams: gl.getUniformLocation(ringProg, 'uDepthParams'),
          isCometTail: gl.getUniformLocation(ringProg, 'uIsCometTail'),
          ringRadii: gl.getUniformLocation(ringProg, 'uRingRadii'),
          bodyPos: gl.getUniformLocation(ringProg, 'uBodyPos'),
          bodyRadius: gl.getUniformLocation(ringProg, 'uBodyRadius'),
          bodyRot: gl.getUniformLocation(ringProg, 'uBodyRot'),
          lightDir: gl.getUniformLocation(ringProg, 'uLightDir'),
          shadowRadiusRatio: gl.getUniformLocation(ringProg, 'uShadowRadiusRatio'),
          ringOpacity: gl.getUniformLocation(ringProg, 'uRingOpacity'),
          ringColor: gl.getUniformLocation(ringProg, 'uRingColor'),
          ringTex: gl.getUniformLocation(ringProg, 'uRingTex'),
          hasTexture: gl.getUniformLocation(ringProg, 'uHasTexture'),
        },
        buffers: [
          quadBuf, starDirBuf, starColBuf, starSizeBuf, starAlphaBuf,
          mwDirBuf, mwColBuf, mwSizeBuf, mwAlphaBuf, constBuf,
          spPosBuf, spNrmBuf, spUvBuf, spIdxBuf,
          spHiPosBuf, spHiNrmBuf, spHiUvBuf, spHiIdxBuf,
          crPosBuf, crNrmBuf, crUvBuf, crIdxBuf,
          rgPosBuf, rgUvBuf, rgIdxBuf,
        ],
        vaos: [sphereVao, sphereHighVao, craftVao].filter(Boolean),
        bgProg,
        starProg,
        lineProg,
        sphereProg,
        ringProg,
        quadBuf,
        starDirBuf,
        starColBuf,
        starSizeBuf,
        starAlphaBuf,
        mwDirBuf,
        mwColBuf,
        mwSizeBuf,
        mwAlphaBuf,
        constBuf,
        constVertCount: constVerts.length / 3,
        spPosBuf,
        spNrmBuf,
        spUvBuf,
        spIdxBuf,
        sphereIndexCount: sphereMesh.indexCount,
        sphereVao,
        spHiPosBuf,
        spHiNrmBuf,
        spHiUvBuf,
        spHiIdxBuf,
        sphereHighIndexCount: sphereHighMesh.indexCount,
        sphereHighVao,
        crPosBuf,
        crNrmBuf,
        crUvBuf,
        crIdxBuf,
        craftIndexCount: craftMesh.indexCount,
        craftVao,
        rgPosBuf,
        rgUvBuf,
        rgIdxBuf,
        ringIndexCount: ringMesh.indexCount,
        builtTier: tier,
      };
      return true;
    } catch {
      disposeGLResources();
      gl = null;
      return false;
    }
  }

  function tryAttachWebGL() {
    if (!glCanvas || typeof glCanvas.getContext !== 'function') return false;
    const opts = { alpha: false, antialias: true, powerPreference: 'default', preserveDrawingBuffer: false };
    let ctx2 = glCanvas.getContext('webgl2', opts);
    if (ctx2) {
      gl = ctx2;
      isWebGL2 = true;
    } else {
      ctx2 = glCanvas.getContext('webgl', opts) || glCanvas.getContext('experimental-webgl', opts);
      if (ctx2) {
        gl = ctx2;
        isWebGL2 = false;
      }
    }
    if (!gl) return false;
    return initGLResources();
  }

  function renderWebGLScene(scene) {
    if (!gl || !glResources || contextLost || tier === GRAPHICS_TIERS.PERFORMANCE) return;
    if (!scene || scene.width < 10 || scene.height < 10) return;

    const { width, height, basis, focalPx, renderItems, sunItem } = scene;
    const glW = Math.round(width * dpr);
    const glH = Math.round(height * dpr);
    if (glCanvas.width !== glW || glCanvas.height !== glH) {
      glCanvas.width = glW;
      glCanvas.height = glH;
    }
    gl.viewport(0, 0, glW, glH);
    gl.clearColor(0.024, 0.035, 0.059, 1.0);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Background gradient
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(glResources.bgProg);
    const bgPosLoc = glResources.aBgPos;
    gl.bindBuffer(gl.ARRAY_BUFFER, glResources.quadBuf);
    gl.enableVertexAttribArray(bgPosLoc);
    gl.vertexAttribPointer(bgPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(bgPosLoc);

    // 2. Milky Way haze + 2,636 spectral O/B/A/F/G/K/M starfield
    const projX = (2.0 * focalPx) / width;
    const projY = (2.0 * focalPx) / height;
    const uStar = glResources.uStar;
    const aStar = glResources.aStar;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(glResources.starProg);
    gl.uniform3fv(uStar.right, basis.right);
    gl.uniform3fv(uStar.up, basis.up);
    gl.uniform3fv(uStar.forward, basis.forward);
    gl.uniform2f(uStar.projScale, projX, projY);
    gl.uniform1f(uStar.dpr, dpr);

    const sDir = aStar.dir;
    const sCol = aStar.color;
    const sSz = aStar.size;
    const sAlp = aStar.alpha;

    const drawPointBatch = (dBuf, cBuf, szBuf, aBuf, count, softGlow) => {
      gl.uniform1f(uStar.softGlow, softGlow ? 1.0 : 0.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, dBuf);
      gl.enableVertexAttribArray(sDir);
      gl.vertexAttribPointer(sDir, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, cBuf);
      gl.enableVertexAttribArray(sCol);
      gl.vertexAttribPointer(sCol, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, szBuf);
      gl.enableVertexAttribArray(sSz);
      gl.vertexAttribPointer(sSz, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, aBuf);
      gl.enableVertexAttribArray(sAlp);
      gl.vertexAttribPointer(sAlp, 1, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, count);
    };

    drawPointBatch(glResources.mwDirBuf, glResources.mwColBuf, glResources.mwSizeBuf, glResources.mwAlphaBuf, starfield.milkyWayBandCount, true);
    drawPointBatch(glResources.starDirBuf, glResources.starColBuf, glResources.starSizeBuf, glResources.starAlphaBuf, starfield.starCount, false);
    gl.disableVertexAttribArray(sDir);
    gl.disableVertexAttribArray(sCol);
    gl.disableVertexAttribArray(sSz);
    gl.disableVertexAttribArray(sAlp);

    // 3. Optional subtle constellation asterisms
    if (showConstellations && glResources.constVertCount > 0) {
      const uLine = glResources.uLine;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(glResources.lineProg);
      gl.uniform3fv(uLine.right, basis.right);
      gl.uniform3fv(uLine.up, basis.up);
      gl.uniform3fv(uLine.forward, basis.forward);
      gl.uniform2f(uLine.projScale, projX, projY);
      gl.uniform4f(uLine.color, 0.49, 0.83, 0.99, 0.22);
      const lLoc = glResources.aLineDir;
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.constBuf);
      gl.enableVertexAttribArray(lLoc);
      gl.vertexAttribPointer(lLoc, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, glResources.constVertCount);
      gl.disableVertexAttribArray(lLoc);
    }

    if (!renderItems || renderItems.length === 0) return;

    if (gl.CULL_FACE !== undefined) gl.disable(gl.CULL_FACE);

    // 4. Two-Pass Depth-Precision Solid Body Rendering + Double-Sided Rings & Comet Tails
    const camState = overlayRenderer.camera.state;
    scratchCamPos[0] = basis.eye[0] + basis.right[0] * camState.panRight + basis.up[0] * camState.panUp;
    scratchCamPos[1] = basis.eye[1] + basis.right[1] * camState.panRight + basis.up[1] * camState.panUp;
    scratchCamPos[2] = basis.eye[2] + basis.right[2] * camState.panRight + basis.up[2] * camState.panUp;
    const camPos = scratchCamPos;

    const bindSolidMesh = (meshKind) => {
      let vao = glResources.sphereVao;
      let pB = glResources.spPosBuf;
      let nB = glResources.spNrmBuf;
      let uB = glResources.spUvBuf;
      let iB = glResources.spIdxBuf;
      let idxCount = glResources.sphereIndexCount;
      if (meshKind === 'high') {
        vao = glResources.sphereHighVao;
        pB = glResources.spHiPosBuf;
        nB = glResources.spHiNrmBuf;
        uB = glResources.spHiUvBuf;
        iB = glResources.spHiIdxBuf;
        idxCount = glResources.sphereHighIndexCount;
      } else if (meshKind === 'craft') {
        vao = glResources.craftVao;
        pB = glResources.crPosBuf;
        nB = glResources.crNrmBuf;
        uB = glResources.crUvBuf;
        iB = glResources.crIdxBuf;
        idxCount = glResources.craftIndexCount;
      }
      if (vao && isWebGL2) {
        gl.bindVertexArray(vao);
      } else {
        const aSph = glResources.aSphere;
        gl.bindBuffer(gl.ARRAY_BUFFER, pB);
        gl.enableVertexAttribArray(aSph.pos);
        gl.vertexAttribPointer(aSph.pos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, nB);
        gl.enableVertexAttribArray(aSph.normal);
        gl.vertexAttribPointer(aSph.normal, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, uB);
        gl.enableVertexAttribArray(aSph.uv);
        gl.vertexAttribPointer(aSph.uv, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iB);
      }
      return idxCount;
    };

    const uSph = glResources.uSphere;
    const uRng = glResources.uRing;
    const aSph = glResources.aSphere;
    const aRng = glResources.aRing;

    const drawPass = (itemsSubset, nearZ, farZ) => {
      if (itemsSubset.length === 0) return;
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.useProgram(glResources.sphereProg);
      gl.uniform3fv(uSph.camPos, camPos);
      gl.uniform3fv(uSph.right, basis.right);
      gl.uniform3fv(uSph.up, basis.up);
      gl.uniform3fv(uSph.forward, basis.forward);
      gl.uniform2f(uSph.projScale, projX, projY);
      gl.uniform2f(uSph.depthParams, nearZ, farZ);

      const ringedItems = [];
      const cometItems = [];
      let activeMeshKind = null;
      let activeIdxCount = 0;

      for (const item of itemsSubset) {
        const { body, scenePos, proj, drawR, lightDir, velDir, helioDist_AU } = item;
        // Distant spacecraft render cleanly as crisp HUD diamond glyphs; zoomed spacecraft render 3D mesh
        if (body.isArtificial && drawR < 7) continue;

        const meshKind = body.isArtificial ? 'craft' : (drawR >= 22 || item.proj.partiallyClipped ? 'high' : 'low');
        if (meshKind !== activeMeshKind) {
          activeMeshKind = meshKind;
          activeIdxCount = bindSolidMesh(meshKind);
        }

        const rawRadiusScene = drawR / Math.max(1e-12, proj.scale);
        const sceneRadius = item.proj.partiallyClipped
          ? rawRadiusScene
          : Math.min(Math.max(proj.depth, nearZ * 1.1) * 0.72, rawRadiusScene);
        const col = hexToRgbNorm(body.colorHex);
        const isSun = body.id === 'sun';
        // Strictly physical camera-independent incoming sunlight vector
        let lDir;
        if (Array.isArray(lightDir) && lightDir.length === 3) {
          lDir = lightDir;
        } else {
          const sPos = sunItem ? sunItem.scenePos : [0, 0, 0];
          const lx = sPos[0] - scenePos[0];
          const ly = sPos[1] - scenePos[1];
          const lz = sPos[2] - scenePos[2];
          const ld = Math.hypot(lx, ly, lz);
          if (ld > 1e-12) {
            scratchLightDir[0] = lx / ld;
            scratchLightDir[1] = ly / ld;
            scratchLightDir[2] = lz / ld;
          } else {
            scratchLightDir[0] = 1;
            scratchLightDir[1] = 0;
            scratchLightDir[2] = 0;
          }
          lDir = scratchLightDir;
        }

        const skipDistantMoonTex =
          tier === GRAPHICS_TIERS.BALANCED &&
          body.kind === 'moon' &&
          drawR < 4.5 &&
          body.id !== scene.focusId &&
          body.id !== scene.selectedId &&
          body.parentId !== scene.focusId;
        const texInfo = (body.isArtificial || skipDistantMoonTex)
          ? null
          : (textureProvider?.getSphereMaterial?.(gl, body, item.st, tier) ?? null);
        let rotMat = texInfo?.rotMatrix;
        if (!rotMat) {
          let fb = fallbackRotCache.get(body.id);
          if (!fb) {
            fb = new Float32Array(9);
            fallbackRotCache.set(body.id, fb);
          }
          rotMat = buildBodyRotationMatrix(body.axialTilt_deg ?? 0, texInfo?.spinRad ?? 0, fb);
        }
        const shape = getTriaxialAsteroidShape(body);

        gl.uniform3fv(uSph.bodyPos, scenePos);
        gl.uniform1f(uSph.bodyRadius, sceneRadius);
        gl.uniformMatrix3fv(uSph.bodyRot, false, rotMat);
        gl.uniform3f(uSph.shapeScale, shape[0], shape[1], shape[2]);
        gl.uniform1f(uSph.shapeRough, shape[3]);
        gl.uniform3fv(uSph.baseColor, col);
        gl.uniform3fv(uSph.lightDir, lDir);
        gl.uniform1f(uSph.isSun, isSun ? 1.0 : 0.0);
        gl.uniform1f(uSph.sunRedGiant, isSun && chaosProfile?.solarRadius_AU > 0.05 ? 1.0 : 0.0);
        gl.uniform1f(uSph.gasBandMode, (body.id === 'jupiter' || body.id === 'saturn') ? 1.0 : 0.0);
        const atmGlow = body.id === 'earth' ? 0.56 : body.id === 'venus' ? 0.44 : body.id === 'titan' ? 0.68 : (body.id === 'jupiter' || body.id === 'saturn') ? 0.22 : 0.0;
        gl.uniform1f(uSph.atmGlow, atmGlow);
        if (body.id === 'venus') {
          gl.uniform3f(uSph.atmColor, 0.96, 0.80, 0.45);
        } else if (body.id === 'titan') {
          gl.uniform3f(uSph.atmColor, 0.94, 0.65, 0.22);
        } else {
          gl.uniform3f(uSph.atmColor, 0.35, 0.68, 1.0);
        }

        if (texInfo?.baseTex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texInfo.baseTex);
          gl.uniform1i(uSph.tex, 0);
          gl.uniform1f(uSph.hasTexture, 1.0);
        } else {
          gl.uniform1f(uSph.hasTexture, 0.0);
        }

        if (texInfo?.cloudTex) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, texInfo.cloudTex);
          gl.uniform1i(uSph.cloudTex, 1);
          gl.uniform1f(uSph.hasClouds, 1.0);
          gl.uniform1f(uSph.cloudOffset, texInfo.cloudOffset ?? 0.0);
        } else {
          gl.uniform1f(uSph.hasClouds, 0.0);
        }

        if (texInfo?.nightTex) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, texInfo.nightTex);
          gl.uniform1i(uSph.nightTex, 2);
          gl.uniform1f(uSph.hasNight, 1.0);
        } else {
          gl.uniform1f(uSph.hasNight, 0.0);
        }

        gl.drawElements(gl.TRIANGLES, activeIdxCount, gl.UNSIGNED_SHORT, 0);

        if (body.ringOuterRadius_m && (camState.scaleMode !== 'physical' || item.truePx >= 4)) {
          const innerR = (body.ringInnerRadius_m || body.radius_m * 1.24) / body.radius_m;
          const outerR = body.ringOuterRadius_m / body.radius_m;
          ringedItems.push({ body, scenePos, sceneRadius, lightDir: [lDir[0], lDir[1], lDir[2]], rotMat, innerR, outerR });
        }
        if (body.kind === 'comet' && helioDist_AU < 6.5) {
          cometItems.push({ body, scenePos, sceneRadius, lightDir: [lDir[0], lDir[1], lDir[2]], velDir, helioDist_AU });
        }
      }

      if (isWebGL2 && (glResources.sphereVao || glResources.sphereHighVao || glResources.craftVao)) {
        gl.bindVertexArray(null);
      } else if (activeMeshKind !== null) {
        gl.disableVertexAttribArray(aSph.pos);
        gl.disableVertexAttribArray(aSph.normal);
        gl.disableVertexAttribArray(aSph.uv);
      }

      // 5. Depth-tested double-sided translucent rings & comet tail glow
      if ((ringedItems.length > 0 || cometItems.length > 0) && glResources.ringIndexCount > 0) {
        if (gl.CULL_FACE !== undefined) gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(glResources.ringProg);
        gl.uniform3fv(uRng.camPos, camPos);
        gl.uniform3fv(uRng.right, basis.right);
        gl.uniform3fv(uRng.up, basis.up);
        gl.uniform3fv(uRng.forward, basis.forward);
        gl.uniform2f(uRng.projScale, projX, projY);
        gl.uniform2f(uRng.depthParams, nearZ, farZ);

        gl.bindBuffer(gl.ARRAY_BUFFER, glResources.rgPosBuf);
        gl.enableVertexAttribArray(aRng.pos);
        gl.vertexAttribPointer(aRng.pos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, glResources.rgUvBuf);
        gl.enableVertexAttribArray(aRng.uv);
        gl.vertexAttribPointer(aRng.uv, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glResources.rgIdxBuf);

        for (const rItem of ringedItems) {
          const texRing = textureProvider?.getRingTexture?.(gl, rItem.body, tier) ?? null;
          const isUranus = rItem.body.id === 'uranus';
          gl.uniform1f(uRng.isCometTail, 0.0);
          gl.uniform2f(uRng.ringRadii, rItem.innerR, rItem.outerR);
          gl.uniform3fv(uRng.bodyPos, rItem.scenePos);
          gl.uniform1f(uRng.bodyRadius, rItem.sceneRadius);
          gl.uniformMatrix3fv(uRng.bodyRot, false, rItem.rotMat);
          gl.uniform3fv(uRng.lightDir, rItem.lightDir);
          gl.uniform1f(uRng.shadowRadiusRatio, 1.0);
          gl.uniform1f(uRng.ringOpacity, isUranus ? 0.38 : 1.0);
          gl.uniform3f(uRng.ringColor, isUranus ? 0.55 : 0.91, isUranus ? 0.74 : 0.84, isUranus ? 0.84 : 0.72);
          if (texRing) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texRing);
            gl.uniform1i(uRng.ringTex, 0);
            gl.uniform1f(uRng.hasTexture, 1.0);
          } else {
            gl.uniform1f(uRng.hasTexture, 0.0);
          }
          gl.drawElements(gl.TRIANGLES, glResources.ringIndexCount, gl.UNSIGNED_SHORT, 0);
        }

        // Comet translucent anti-sunward coma disc (radial fade)
        scratchCometMat[0] = basis.right[0];
        scratchCometMat[1] = basis.right[1];
        scratchCometMat[2] = basis.right[2];
        scratchCometMat[3] = basis.up[0];
        scratchCometMat[4] = basis.up[1];
        scratchCometMat[5] = basis.up[2];
        scratchCometMat[6] = -basis.forward[0];
        scratchCometMat[7] = -basis.forward[1];
        scratchCometMat[8] = -basis.forward[2];
        for (const cItem of cometItems) {
          const activity = Math.max(0.12, Math.min(1.0, Math.pow(1.0 / Math.max(0.35, cItem.helioDist_AU), 1.25)));
          gl.uniform1f(uRng.isCometTail, 1.0);
          gl.uniform2f(uRng.ringRadii, 0.4, 3.6 * activity + 1.2);
          gl.uniform3fv(uRng.bodyPos, cItem.scenePos);
          gl.uniform1f(uRng.bodyRadius, cItem.sceneRadius);
          gl.uniformMatrix3fv(uRng.bodyRot, false, scratchCometMat);
          gl.uniform3fv(uRng.lightDir, cItem.lightDir);
          gl.uniform1f(uRng.ringOpacity, 0.48 * activity);
          gl.uniform3f(uRng.ringColor, 0.40, 0.91, 0.98);
          gl.uniform1f(uRng.hasTexture, 0.0);
          gl.drawElements(gl.TRIANGLES, glResources.ringIndexCount, gl.UNSIGNED_SHORT, 0);
        }

        gl.disableVertexAttribArray(aRng.pos);
        gl.disableVertexAttribArray(aRng.uv);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    };

    const maxFar = Math.max(3000, camState.distance * 80);
    if (camState.distance < 0.25) {
      // Back-to-front stratified depth bins prevent farZ < splitCutDepth clip holes across close-up spacecraft/moon/planet scales
      const maxStratFar = camState.distance * 60 < 0.15 ? 0.15 : 25;
      const bins = [];
      let n = Math.max(1e-11, camState.distance * 0.025);
      while (n < 0.04) {
        const f = Math.min(maxStratFar, Math.max(n * 2400, camState.distance * 60));
        const hi = f * 0.85;
        bins.push({ nearZ: n, farZ: f, hi });
        n = Math.min(0.04, Math.max(n * 400, hi * 0.18));
      }
      bins.push({ nearZ: Math.max(0.04, n), farZ: maxFar, hi: maxFar });

      let anyDrawn = false;
      for (let i = bins.length - 1; i >= 0; i -= 1) {
        const b = bins[i];
        const binLo = i === 0 ? -Infinity : bins[i - 1].hi;
        const subset = renderItems.filter((it) => it.proj.depth > binLo && it.proj.depth <= b.hi);
        if (subset.length > 0) {
          if (anyDrawn) gl.clear(gl.DEPTH_BUFFER_BIT);
          drawPass(subset, b.nearZ, b.farZ);
          anyDrawn = true;
        }
      }
    } else {
      const nearZ = Math.max(0.01, camState.distance * 0.005);
      drawPass(renderItems, nearZ, maxFar);
    }
  }

  let webglAvailable = tier !== GRAPHICS_TIERS.PERFORMANCE && tryAttachWebGL();

  const overlayRenderer = createTimeflowRenderer(overlayCanvas, engine, {
    onSelectBody,
    onDoubleTapBody,
    onLongPressBody,
    onCanvasGestureStart,
    onCameraChange,
    onFreeFlightPinchThrust,
    starfield,
    hudOnly: webglAvailable && tier !== GRAPHICS_TIERS.PERFORMANCE,
    onRenderFrame: (scene) => {
      cachedWidth = scene.width;
      cachedHeight = scene.height;
      dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, tier === GRAPHICS_TIERS.HIGH ? 2 : 1.5);
      if (webglAvailable && tier !== GRAPHICS_TIERS.PERFORMANCE && !contextLost) {
        renderWebGLScene(scene);
      }
    },
  });

  function syncCanvasVisibility() {
    const activeGl = computeEffectiveApi() !== 'canvas2d';
    if (glCanvas?.style) {
      glCanvas.style.display = activeGl ? 'block' : 'none';
    }
    overlayRenderer.setOptions({ hudOnly: activeGl, constellations: showConstellations });
    emitStatus();
  }

  const onContextLost = (e) => {
    e?.preventDefault?.();
    contextLost = true;
    disposeGLResources();
    syncCanvasVisibility();
  };

  const onContextRestored = () => {
    contextLost = false;
    webglAvailable = initGLResources();
    textureProvider?.onContextRestored?.(gl);
    syncCanvasVisibility();
  };

  glCanvas?.addEventListener?.('webglcontextlost', onContextLost, false);
  glCanvas?.addEventListener?.('webglcontextrestored', onContextRestored, false);

  syncCanvasVisibility();

  return {
    camera: overlayRenderer.camera,
    resize() {
      dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, tier === GRAPHICS_TIERS.HIGH ? 2 : 1.5);
      overlayRenderer.resize();
    },
    draw() {
      overlayRenderer.draw();
    },
    setSnapshot(nextSnap) {
      overlayRenderer.setSnapshot(nextSnap);
    },
    setTrailBuffer(buf) {
      overlayRenderer.setTrailBuffer(buf);
    },
    setChaosProfile(nextProfile) {
      chaosProfile = nextProfile;
      overlayRenderer.setChaosProfile(nextProfile);
    },
    setRetardedOverlay(nextOverlay) {
      overlayRenderer.setRetardedOverlay(nextOverlay);
    },
    setPredictedPaths(nextPaths) {
      overlayRenderer.setPredictedPaths(nextPaths);
    },
    setOptions(opts = {}) {
      if (opts.constellations !== undefined) showConstellations = Boolean(opts.constellations);
      if (opts.chaosProfile !== undefined) chaosProfile = opts.chaosProfile;
      overlayRenderer.setOptions({
        ...opts,
        hudOnly: computeEffectiveApi() !== 'canvas2d',
        constellations: showConstellations,
      });
    },
    setTier(nextTier) {
      if (!Object.values(GRAPHICS_TIERS).includes(nextTier)) return;
      tier = nextTier;
      textureProvider?.setTier?.(nextTier);
      if (tier !== GRAPHICS_TIERS.PERFORMANCE && !contextLost) {
        if (!gl) webglAvailable = tryAttachWebGL();
        else if (!glResources || glResources.builtTier !== tier) {
          webglAvailable = initGLResources();
          if (webglAvailable) textureProvider?.onContextRestored?.(gl);
        } else webglAvailable = true;
      } else if (tier === GRAPHICS_TIERS.PERFORMANCE) {
        // Free GPU textures cleanly in low-memory / battery-saver mode
        textureProvider?.disposeAll?.(gl);
      }
      syncCanvasVisibility();
    },
    setTextureProvider(provider) {
      textureProvider = provider;
      overlayRenderer.draw();
    },
    getStarfield: () => starfield,
    getViewportSize: () => overlayRenderer.getViewportSize?.() ?? { width: cachedWidth || 360, height: cachedHeight || 520 },
    getProjectedBodies: () => overlayRenderer.getProjectedBodies(),
    getPlacedLabels: () => overlayRenderer.getPlacedLabels(),
    getHitCandidatesAt: (clientX, clientY, opts) => overlayRenderer.getHitCandidatesAt?.(clientX, clientY, opts) ?? [],
    inspectAtClientPoint: (clientX, clientY, triggerType = 'programmatic') => overlayRenderer.inspectAtClientPoint?.(clientX, clientY, triggerType) ?? null,
    getDiagnostics() {
      return {
        api: computeEffectiveApi(),
        tier,
        contextLost,
        webglSupported: Boolean(gl),
        isWebGL2,
        starCount: starfield.starCount,
        textureStatus: textureProvider?.getStatus?.() ?? null,
      };
    },
    getExportCanvas() {
      if (computeEffectiveApi() === 'canvas2d' || !glCanvas) {
        overlayRenderer.draw();
        return overlayCanvas;
      }
      // Force synchronous render before compositing so preserveDrawingBuffer stays false
      overlayRenderer.draw();
      const doc = overlayCanvas.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
      if (!doc || cachedWidth < 10 || cachedHeight < 10) return overlayCanvas;
      if (!compositeCanvas) compositeCanvas = doc.createElement('canvas');
      compositeCanvas.width = overlayCanvas.width || Math.round(cachedWidth * dpr);
      compositeCanvas.height = overlayCanvas.height || Math.round(cachedHeight * dpr);
      const cctx = compositeCanvas.getContext('2d');
      cctx.clearRect(0, 0, compositeCanvas.width, compositeCanvas.height);
      if (typeof cctx?.drawImage === 'function') {
        try {
          cctx.drawImage(glCanvas, 0, 0, compositeCanvas.width, compositeCanvas.height);
        } catch {
          // Fallback if WebGL buffer cannot be sampled
        }
        cctx.drawImage(overlayCanvas, 0, 0, compositeCanvas.width, compositeCanvas.height);
      }
      return compositeCanvas;
    },
    destroy() {
      glCanvas?.removeEventListener?.('webglcontextlost', onContextLost);
      glCanvas?.removeEventListener?.('webglcontextrestored', onContextRestored);
      disposeGLResources();
      gl = null;
      overlayRenderer.destroy();
    },
  };
}
