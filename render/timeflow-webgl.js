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

function hexToRgbNorm(hex) {
  const clean = String(hex || '#94A3B8').replace('#', '');
  const full = clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [0.6, 0.7, 0.8];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function buildBodyRotationMatrix(tiltDeg = 0, spinRad = 0) {
  const tilt = tiltDeg * DEG2RAD;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const cs = Math.cos(spinRad);
  const ss = Math.sin(spinRad);
  // Rx(tilt) * Rz(spin): column-major mat3 for GLSL
  return new Float32Array([
    cs, ct * ss, st * ss,
    -ss, ct * cs, st * cs,
    0, -st, ct,
  ]);
}

function compileProgram(gl, vsSrc, fsSrc) {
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
    vec3 rotPos = uBodyRot * aPos;
    vec3 rotNrm = normalize(uBodyRot * aNormal);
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
      max(n, zCam)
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
        : mix(vec3(0.99, 0.72, 0.08), vec3(1.0, 0.97, 0.84), pow(ndv, 0.55));
      if (uSunRedGiant > 0.5) {
        coreCol = mix(coreCol, vec3(0.92, 0.34, 0.08), 0.68);
      }
      // Realistic solar limb darkening
      float limbDark = 0.58 + 0.42 * pow(ndv, 0.45);
      gl_FragColor = vec4(coreCol * limbDark * 1.08, 1.0);
      return;
    }

    vec3 L = normalize(uLightDir);
    float ndl = dot(N, L);
    float diff = smoothstep(-0.08, 0.92, ndl) * 0.94 + 0.06;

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

    // Optional real night-lights emission on dark side when provided
    if (uHasNight > 0.5) {
      float nightMask = smoothstep(0.08, -0.25, ndl);
      lit += texture2D(uNightTex, vUv).rgb * nightMask * 0.85;
    }

    // Optional simulated cloud shell tied to simulation rotation offset
    if (uHasClouds > 0.5) {
      vec2 cUv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
      float cld = texture2D(uCloudTex, cUv).r;
      lit = mix(lit, vec3(0.97, 0.98, 1.0) * diff, clamp(cld * 0.72, 0.0, 0.78));
    }

    // Atmospheric Fresnel scattering rim on lit crescent
    if (uAtmGlow > 0.01) {
      float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.8);
      float sunSide = clamp(ndl * 0.7 + 0.35, 0.1, 1.0);
      lit += uAtmColor * fresnel * sunSide * uAtmGlow;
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
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  varying vec2 vUv;
  varying vec3 vLocalRingPos;
  void main() {
    vec3 rotPos = uBodyRot * aPos;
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
      max(n, zCam)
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
  void main() {
    vec3 col;
    float alpha;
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
    if (alpha < 0.02) discard;

    // Analytic planet shadow cylinder behind planet along -uLightDir
    vec3 L = normalize(uLightDir);
    float along = dot(vLocalRingPos, L);
    float shadow = 1.0;
    if (along < 0.0) {
      vec3 perp = vLocalRingPos - along * L;
      float dPerp = length(perp);
      shadow = smoothstep(uShadowRadiusRatio * 0.96, uShadowRadiusRatio * 1.04, dPerp);
      shadow = mix(0.14, 1.0, shadow);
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
    onCameraChange = null,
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

      const latBands = tier === GRAPHICS_TIERS.HIGH ? 38 : 28;
      const lonBands = tier === GRAPHICS_TIERS.HIGH ? 56 : 42;
      const sphereMesh = buildSphereMesh(latBands, lonBands);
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

      const ringMesh = buildRingDiscMesh(1.24, 2.35, 72);
      const rgPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rgPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, ringMesh.positions, gl.STATIC_DRAW);

      const rgUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rgUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, ringMesh.uvs, gl.STATIC_DRAW);

      const rgIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rgIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ringMesh.indices, gl.STATIC_DRAW);

      const sphereVao = isWebGL2 && typeof gl.createVertexArray === 'function' ? gl.createVertexArray() : null;
      if (sphereVao) {
        gl.bindVertexArray(sphereVao);
        const pLoc = gl.getAttribLocation(sphereProg, 'aPos');
        const nLoc = gl.getAttribLocation(sphereProg, 'aNormal');
        const uLoc = gl.getAttribLocation(sphereProg, 'aUv');
        gl.bindBuffer(gl.ARRAY_BUFFER, spPosBuf);
        gl.enableVertexAttribArray(pLoc);
        gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, spNrmBuf);
        gl.enableVertexAttribArray(nLoc);
        gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, spUvBuf);
        gl.enableVertexAttribArray(uLoc);
        gl.vertexAttribPointer(uLoc, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spIdxBuf);
        gl.bindVertexArray(null);
      }

      glResources = {
        programs: [bgProg, starProg, lineProg, sphereProg, ringProg],
        buffers: [quadBuf, starDirBuf, starColBuf, starSizeBuf, starAlphaBuf, mwDirBuf, mwColBuf, mwSizeBuf, mwAlphaBuf, constBuf, spPosBuf, spNrmBuf, spUvBuf, spIdxBuf, rgPosBuf, rgUvBuf, rgIdxBuf],
        vaos: sphereVao ? [sphereVao] : [],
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
        rgPosBuf,
        rgUvBuf,
        rgIdxBuf,
        ringIndexCount: ringMesh.indexCount,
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
    const bgPosLoc = gl.getAttribLocation(glResources.bgProg, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, glResources.quadBuf);
    gl.enableVertexAttribArray(bgPosLoc);
    gl.vertexAttribPointer(bgPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(bgPosLoc);

    // 2. Milky Way haze + 2,636 spectral O/B/A/F/G/K/M starfield
    const projX = (2.0 * focalPx) / width;
    const projY = (2.0 * focalPx) / height;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(glResources.starProg);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uRight'), basis.right);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uUp'), basis.up);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uForward'), basis.forward);
    gl.uniform2f(gl.getUniformLocation(glResources.starProg, 'uProjScale'), projX, projY);
    gl.uniform1f(gl.getUniformLocation(glResources.starProg, 'uDpr'), dpr);

    const sDir = gl.getAttribLocation(glResources.starProg, 'aDir');
    const sCol = gl.getAttribLocation(glResources.starProg, 'aColor');
    const sSz = gl.getAttribLocation(glResources.starProg, 'aSize');
    const sAlp = gl.getAttribLocation(glResources.starProg, 'aAlpha');

    const drawPointBatch = (dBuf, cBuf, szBuf, aBuf, count, softGlow) => {
      gl.uniform1f(gl.getUniformLocation(glResources.starProg, 'uSoftGlow'), softGlow ? 1.0 : 0.0);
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
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(glResources.lineProg);
      gl.uniform3fv(gl.getUniformLocation(glResources.lineProg, 'uRight'), basis.right);
      gl.uniform3fv(gl.getUniformLocation(glResources.lineProg, 'uUp'), basis.up);
      gl.uniform3fv(gl.getUniformLocation(glResources.lineProg, 'uForward'), basis.forward);
      gl.uniform2f(gl.getUniformLocation(glResources.lineProg, 'uProjScale'), projX, projY);
      gl.uniform4f(gl.getUniformLocation(glResources.lineProg, 'uColor'), 0.49, 0.83, 0.99, 0.22);
      const lLoc = gl.getAttribLocation(glResources.lineProg, 'aDir');
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.constBuf);
      gl.enableVertexAttribArray(lLoc);
      gl.vertexAttribPointer(lLoc, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, glResources.constVertCount);
      gl.disableVertexAttribArray(lLoc);
    }

    if (!renderItems || renderItems.length === 0) return;

    // 4. Depth-tested 3D UV spheres
    const camState = overlayRenderer.camera.state;
    const camPos = [
      basis.eye[0] + basis.right[0] * camState.panRight + basis.up[0] * camState.panUp,
      basis.eye[1] + basis.right[1] * camState.panRight + basis.up[1] * camState.panUp,
      basis.eye[2] + basis.right[2] * camState.panRight + basis.up[2] * camState.panUp,
    ];
    const nearZ = Math.max(1e-7, camState.distance * 0.002);
    const farZ = Math.max(2000, camState.distance * 80);

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.useProgram(glResources.sphereProg);
    gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uRight'), basis.right);
    gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uUp'), basis.up);
    gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uForward'), basis.forward);
    gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uProjScale'), projX, projY);
    gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uDepthParams'), nearZ, farZ);

    if (glResources.sphereVao && isWebGL2) {
      gl.bindVertexArray(glResources.sphereVao);
    } else {
      const pLoc = gl.getAttribLocation(glResources.sphereProg, 'aPos');
      const nLoc = gl.getAttribLocation(glResources.sphereProg, 'aNormal');
      const uLoc = gl.getAttribLocation(glResources.sphereProg, 'aUv');
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.spPosBuf);
      gl.enableVertexAttribArray(pLoc);
      gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.spNrmBuf);
      gl.enableVertexAttribArray(nLoc);
      gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.spUvBuf);
      gl.enableVertexAttribArray(uLoc);
      gl.vertexAttribPointer(uLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glResources.spIdxBuf);
    }

    const ringedItems = [];
    for (const item of renderItems) {
      const { body, scenePos, proj, drawR } = item;
      if (body.isArtificial) continue; // Crisp vector glyph rendered on 2D HUD layer

      const sceneRadius = Math.min(proj.depth * 0.48, drawR / Math.max(1e-6, proj.scale));
      const col = hexToRgbNorm(body.colorHex);
      const isSun = body.id === 'sun';
      const sunScene = sunItem ? sunItem.scenePos : [-scenePos[0], -scenePos[1], -scenePos[2]];
      const lx = sunScene[0] - scenePos[0];
      const ly = sunScene[1] - scenePos[1];
      const lz = sunScene[2] - scenePos[2];
      const ld = Math.hypot(lx, ly, lz) || 1;
      const lightDir = [lx / ld, ly / ld, lz / ld];

      // Hook for Stage 4 texture provider + simulation-epoch axial spin
      const texInfo = textureProvider?.getSphereMaterial?.(gl, body, item.st, tier) ?? null;
      const rotMat = texInfo?.rotMatrix ?? buildBodyRotationMatrix(body.axialTilt_deg ?? 0, texInfo?.spinRad ?? 0);

      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uBodyPos'), scenePos);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uBodyRadius'), sceneRadius);
      gl.uniformMatrix3fv(gl.getUniformLocation(glResources.sphereProg, 'uBodyRot'), false, rotMat);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uBaseColor'), col);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uLightDir'), lightDir);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uIsSun'), isSun ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uSunRedGiant'), isSun && chaosProfile?.solarRadius_AU > 0.05 ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uGasBandMode'), (body.id === 'jupiter' || body.id === 'saturn') ? 1.0 : 0.0);
      const atmGlow = body.id === 'earth' ? 0.52 : body.id === 'venus' ? 0.44 : body.id === 'titan' ? 0.68 : (body.id === 'jupiter' || body.id === 'saturn') ? 0.22 : 0.0;
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uAtmGlow'), atmGlow);
      if (body.id === 'venus') {
        gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uAtmColor'), 0.96, 0.80, 0.45);
      } else if (body.id === 'titan') {
        gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uAtmColor'), 0.94, 0.65, 0.22);
      } else {
        gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uAtmColor'), 0.35, 0.68, 1.0);
      }

      if (texInfo?.baseTex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texInfo.baseTex);
        gl.uniform1i(gl.getUniformLocation(glResources.sphereProg, 'uTex'), 0);
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasTexture'), 1.0);
      } else {
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasTexture'), 0.0);
      }

      if (texInfo?.cloudTex) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texInfo.cloudTex);
        gl.uniform1i(gl.getUniformLocation(glResources.sphereProg, 'uCloudTex'), 1);
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasClouds'), 1.0);
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCloudOffset'), texInfo.cloudOffset ?? 0.0);
      } else {
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasClouds'), 0.0);
      }

      if (texInfo?.nightTex) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, texInfo.nightTex);
        gl.uniform1i(gl.getUniformLocation(glResources.sphereProg, 'uNightTex'), 2);
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasNight'), 1.0);
      } else {
        gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasNight'), 0.0);
      }

      gl.drawElements(gl.TRIANGLES, glResources.sphereIndexCount, gl.UNSIGNED_SHORT, 0);

      if (body.ringOuterRadius_m && camState.scaleMode !== 'physical') {
        ringedItems.push({ body, scenePos, sceneRadius, lightDir, rotMat });
      }
    }

    if (glResources.sphereVao && isWebGL2) {
      gl.bindVertexArray(null);
    }

    // 5. Depth-tested translucent planetary rings (Saturn / Uranus)
    if (ringedItems.length > 0 && glResources.ringIndexCount > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(glResources.ringProg);
      gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uRight'), basis.right);
      gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uUp'), basis.up);
      gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uForward'), basis.forward);
      gl.uniform2f(gl.getUniformLocation(glResources.ringProg, 'uProjScale'), projX, projY);
      gl.uniform2f(gl.getUniformLocation(glResources.ringProg, 'uDepthParams'), nearZ, farZ);

      const rpLoc = gl.getAttribLocation(glResources.ringProg, 'aPos');
      const ruLoc = gl.getAttribLocation(glResources.ringProg, 'aUv');
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.rgPosBuf);
      gl.enableVertexAttribArray(rpLoc);
      gl.vertexAttribPointer(rpLoc, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.rgUvBuf);
      gl.enableVertexAttribArray(ruLoc);
      gl.vertexAttribPointer(ruLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glResources.rgIdxBuf);

      for (const rItem of ringedItems) {
        const texRing = textureProvider?.getRingTexture?.(gl, rItem.body, tier) ?? null;
        const isUranus = rItem.body.id === 'uranus';
        gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uBodyPos'), rItem.scenePos);
        gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uBodyRadius'), rItem.sceneRadius);
        gl.uniformMatrix3fv(gl.getUniformLocation(glResources.ringProg, 'uBodyRot'), false, rItem.rotMat);
        gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uLightDir'), rItem.lightDir);
        gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uShadowRadiusRatio'), 1.0);
        gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uRingOpacity'), isUranus ? 0.38 : 1.0);
        gl.uniform3f(gl.getUniformLocation(glResources.ringProg, 'uRingColor'), isUranus ? 0.55 : 0.91, isUranus ? 0.74 : 0.84, isUranus ? 0.84 : 0.72);
        if (texRing) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texRing);
          gl.uniform1i(gl.getUniformLocation(glResources.ringProg, 'uRingTex'), 0);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uHasTexture'), 1.0);
        } else {
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uHasTexture'), 0.0);
        }
        gl.drawElements(gl.TRIANGLES, glResources.ringIndexCount, gl.UNSIGNED_SHORT, 0);
      }

      gl.disableVertexAttribArray(rpLoc);
      gl.disableVertexAttribArray(ruLoc);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  let webglAvailable = tier !== GRAPHICS_TIERS.PERFORMANCE && tryAttachWebGL();

  const overlayRenderer = createTimeflowRenderer(overlayCanvas, engine, {
    onSelectBody,
    onDoubleTapBody,
    onCameraChange,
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
        else if (!glResources) webglAvailable = initGLResources();
        else webglAvailable = true;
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
    getProjectedBodies: () => overlayRenderer.getProjectedBodies(),
    getPlacedLabels: () => overlayRenderer.getPlacedLabels(),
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
