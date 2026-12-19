/**
 * Hybrid WebGL 2 / WebGL 1 + 2D HUD + Canvas 2D Fallback Renderer for RELATIVMAP: TIMEFLOW.
 * Uses pure Float64 camera-relative coordinates from render/camera3d.js, shares render/starfield.js
 * and projection state with render/timeflow-canvas.js so 2D reticles & WebGL globes align sub-pixel
 * identically, supports webglcontextlost/restored recovery, and offers clean Stage 4 texture hooks.
 */

import { createTimeflowRenderer } from './timeflow-canvas.js';
import { createStarfieldCatalog } from './starfield.js';
import { createWebGLLineBatcher } from './webgl-lines.js';
import { createPerfMonitor } from './perf-monitor.js';
import { computeEclipseOccluders } from './shadow-solver.js';
import {
  SPACECRAFT_ARCHETYPES,
  resolveSpacecraftMeshKey,
  buildSpacecraftMeshByType,
} from './meshes/spacecraft-meshes.js';
import { buildSkyDomeMesh } from './meshes/sky-dome.js';
import {
  BG_VS,
  BG_FS,
  STAR_VS,
  STAR_FS,
  LINE_VS,
  LINE_FS,
  SPHERE_V2_VS,
  SPHERE_V2_FS,
  RING_VS,
  RING_FS,
} from './shaders/sphere-v2.js';
import { ATMOS_VS, ATMOS_FS } from './shaders/atmos-shell.js';
import { SKY_DOME_VS, SKY_DOME_FS } from './shaders/sky-dome.js';
import { STAR_REL_VS, STAR_REL_FS, BH_LENS_VS, BH_LENS_FS } from './shaders/blackhole-lens.js';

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
 * Pure 3D procedural spacecraft geometry (ISS, Hubble, JWST, Voyager, Cassini, New Horizons, Parker Solar Probe)
 * oriented inside unit radius [-1, 1] so Close-Up inspects distinct articulated silhouettes without external assets.
 */
export function buildSpacecraftMesh(kind = 'voyager') {
  return buildSpacecraftMeshByType(resolveSpacecraftMeshKey(kind));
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

export function createTimeflowHybridRenderer(
  { glCanvas, overlayCanvas },
  engine,
  {
    onSelectBody = null,
    onEmptyTap = null,
    onDoubleTapBody = null,
    onLongPressBody = null,
    onWayfinderTap = null,
    onCanvasGestureStart = null,
    onCameraChange = null,
    onRendererStatus = null,
    perfMonitor: externalPerfMonitor = null,
    initialTier = GRAPHICS_TIERS.BALANCED,
    constellations = false,
  } = {},
) {
  const starfield = createStarfieldCatalog({ fieldCount: 2600 });
  const perfMonitor = externalPerfMonitor ?? createPerfMonitor();
  let tier = Object.values(GRAPHICS_TIERS).includes(initialTier) ? initialTier : GRAPHICS_TIERS.BALANCED;
  let showConstellations = Boolean(constellations);
  let chaosProfile = null;
  let relativityState = null;
  let textureProvider = null;
  let isActivePlaybackHint = false;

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
      glResources.lineBatcher?.dispose?.();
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
      const starProg = compileProgram(gl, STAR_REL_VS, STAR_REL_FS);
      const lineProg = compileProgram(gl, LINE_VS, LINE_FS);
      const sphereProg = compileProgram(gl, SPHERE_V2_VS, SPHERE_V2_FS);
      const ringProg = compileProgram(gl, RING_VS, RING_FS);
      const atmosProg = compileProgram(gl, ATMOS_VS, ATMOS_FS);
      const skyDomeProg = compileProgram(gl, SKY_DOME_VS, SKY_DOME_FS);
      const bhProg = compileProgram(gl, BH_LENS_VS, BH_LENS_FS);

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

      const craftMeshes = {};
      const craftBuffers = [];
      const craftVaos = [];
      for (const archKey of SPACECRAFT_ARCHETYPES) {
        const cm = buildSpacecraftMeshByType(archKey);
        const pB = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, pB);
        gl.bufferData(gl.ARRAY_BUFFER, cm.positions, gl.STATIC_DRAW);

        const nB = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, nB);
        gl.bufferData(gl.ARRAY_BUFFER, cm.normals, gl.STATIC_DRAW);

        const uB = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, uB);
        gl.bufferData(gl.ARRAY_BUFFER, cm.uvs, gl.STATIC_DRAW);

        const iB = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iB);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cm.indices, gl.STATIC_DRAW);

        const vao = makeMeshVao(pB, nB, uB, iB);
        craftMeshes[archKey] = {
          posBuf: pB,
          nrmBuf: nB,
          uvBuf: uB,
          idxBuf: iB,
          indexCount: cm.indexCount,
          vao,
        };
        craftBuffers.push(pB, nB, uB, iB);
        if (vao) craftVaos.push(vao);
      }
      const primaryCraft = craftMeshes.voyager;
      const crPosBuf = primaryCraft.posBuf;
      const crNrmBuf = primaryCraft.nrmBuf;
      const crUvBuf = primaryCraft.uvBuf;
      const crIdxBuf = primaryCraft.idxBuf;
      const craftIndexCount = primaryCraft.indexCount;
      const craftVao = primaryCraft.vao;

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

      const skyDomeMeshes = buildSkyDomeMesh(12, 28);
      const skyPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, skyPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, skyDomeMeshes.sky.positions, gl.STATIC_DRAW);
      const skyUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, skyUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, skyDomeMeshes.sky.uvs, gl.STATIC_DRAW);
      const skyIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, skyIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skyDomeMeshes.sky.indices, gl.STATIC_DRAW);

      const grdPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, grdPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, skyDomeMeshes.ground.positions, gl.STATIC_DRAW);
      const grdUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, grdUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, skyDomeMeshes.ground.uvs, gl.STATIC_DRAW);
      const grdIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grdIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skyDomeMeshes.ground.indices, gl.STATIC_DRAW);

      const sphereVao = makeMeshVao(spPosBuf, spNrmBuf, spUvBuf, spIdxBuf);
      const sphereHighVao = makeMeshVao(spHiPosBuf, spHiNrmBuf, spHiUvBuf, spHiIdxBuf);
      let lineBatcher = null;
      try {
        lineBatcher = createWebGLLineBatcher(gl, { compileProgramFn: compileProgram });
      } catch {
        lineBatcher = null;
      }
      perfMonitor.inspectGlCapabilities(gl, isWebGL2 ? 'webgl2' : 'webgl1');

      glResources = {
        programs: [bgProg, starProg, lineProg, sphereProg, ringProg, atmosProg, skyDomeProg, bhProg],
        buffers: [
          quadBuf, starDirBuf, starColBuf, starSizeBuf, starAlphaBuf,
          mwDirBuf, mwColBuf, mwSizeBuf, mwAlphaBuf, constBuf,
          spPosBuf, spNrmBuf, spUvBuf, spIdxBuf,
          spHiPosBuf, spHiNrmBuf, spHiUvBuf, spHiIdxBuf,
          ...craftBuffers,
          rgPosBuf, rgUvBuf, rgIdxBuf,
          skyPosBuf, skyUvBuf, skyIdxBuf,
          grdPosBuf, grdUvBuf, grdIdxBuf,
        ],
        vaos: [sphereVao, sphereHighVao, ...craftVaos].filter(Boolean),
        bgProg,
        starProg,
        lineProg,
        sphereProg,
        ringProg,
        atmosProg,
        skyDomeProg,
        bhProg,
        skyPosBuf,
        skyUvBuf,
        skyIdxBuf,
        skyIndexCount: skyDomeMeshes.sky.indexCount,
        grdPosBuf,
        grdUvBuf,
        grdIdxBuf,
        groundIndexCount: skyDomeMeshes.ground.indexCount,
        craftMeshes,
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
        craftIndexCount,
        craftVao,
        rgPosBuf,
        rgUvBuf,
        rgIdxBuf,
        ringIndexCount: ringMesh.indexCount,
        lineBatcher,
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

    const { width, height, basis, focalPx, renderItems, sunItem, worldPolylines = [], frameCtx = null } = scene;
    const camState = overlayRenderer.camera.state;
    const offsetNdcY = -(2.0 * (Number(camState.viewportOffsetY_px) || 0)) / Math.max(1, height);
    const isSkyDome = frameCtx?.frameMode === 'sky-dome' && Boolean(frameCtx?.skyEnu);
    const projX = (2.0 * focalPx) / width;
    const projY = (2.0 * focalPx) / height;

    const drawSkyDomeLayer = (isGroundPass) => {
      if (!isSkyDome || !glResources.skyDomeProg) return;
      const enu = frameCtx.skyEnu;
      const pal = enu.palette;
      const sVec = sunItem?.scenePos ?? [0, 0, 1];
      const sm = Math.hypot(sVec[0], sVec[1], sVec[2]) || 1;
      const sunDir = [sVec[0] / sm, sVec[1] / sm, sVec[2] / sm];

      if (gl.CULL_FACE !== undefined) gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(glResources.skyDomeProg);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uEast'), enu.east);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uNorth'), enu.north);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uUp'), enu.up);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uRight'), basis.right);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uCamUp'), basis.up);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uForward'), basis.forward);
      gl.uniform2f(gl.getUniformLocation(glResources.skyDomeProg, 'uProjScale'), projX, projY);
      gl.uniform2f(gl.getUniformLocation(glResources.skyDomeProg, 'uCenterOffset'), 0, offsetNdcY);
      gl.uniform1f(gl.getUniformLocation(glResources.skyDomeProg, 'uIsGround'), isGroundPass ? 1.0 : 0.0);
      gl.uniform3fv(gl.getUniformLocation(glResources.skyDomeProg, 'uSunDir'), sunDir);
      gl.uniform3f(gl.getUniformLocation(glResources.skyDomeProg, 'uZenithDay'), pal.zenithDay[0], pal.zenithDay[1], pal.zenithDay[2]);
      gl.uniform3f(gl.getUniformLocation(glResources.skyDomeProg, 'uHorizonDay'), pal.horizonDay[0], pal.horizonDay[1], pal.horizonDay[2]);
      gl.uniform3f(gl.getUniformLocation(glResources.skyDomeProg, 'uTwilightGlow'), pal.twilightGlow[0], pal.twilightGlow[1], pal.twilightGlow[2]);
      gl.uniform3f(gl.getUniformLocation(glResources.skyDomeProg, 'uZenithNight'), pal.zenithNight[0], pal.zenithNight[1], pal.zenithNight[2]);
      gl.uniform3f(gl.getUniformLocation(glResources.skyDomeProg, 'uGroundColor'), pal.groundColor[0], pal.groundColor[1], pal.groundColor[2]);
      gl.uniform1f(gl.getUniformLocation(glResources.skyDomeProg, 'uHazeDensity'), pal.hazeDensity);

      const dLoc = gl.getAttribLocation(glResources.skyDomeProg, 'aLocalDir');
      const uLoc = gl.getAttribLocation(glResources.skyDomeProg, 'aUv');
      gl.bindBuffer(gl.ARRAY_BUFFER, isGroundPass ? glResources.grdPosBuf : glResources.skyPosBuf);
      gl.enableVertexAttribArray(dLoc);
      gl.vertexAttribPointer(dLoc, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, isGroundPass ? glResources.grdUvBuf : glResources.skyUvBuf);
      gl.enableVertexAttribArray(uLoc);
      gl.vertexAttribPointer(uLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, isGroundPass ? glResources.grdIdxBuf : glResources.skyIdxBuf);
      gl.drawElements(gl.TRIANGLES, isGroundPass ? glResources.groundIndexCount : glResources.skyIndexCount, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(dLoc);
      gl.disableVertexAttribArray(uLoc);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    };

    glResources.lineBatcher?.resetFrameStats?.();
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

    if (isSkyDome) drawSkyDomeLayer(false);

    // 2. Milky Way haze + 2,636 spectral O/B/A/F/G/K/M starfield
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(glResources.starProg);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uRight'), basis.right);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uUp'), basis.up);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uForward'), basis.forward);
    gl.uniform2f(gl.getUniformLocation(glResources.starProg, 'uProjScale'), projX, projY);
    gl.uniform2f(gl.getUniformLocation(glResources.starProg, 'uCenterOffset'), 0, offsetNdcY);
    gl.uniform1f(gl.getUniformLocation(glResources.starProg, 'uDpr'), dpr);
    const relBeta = relativityState?.beta ?? 0;
    const relGamma = relativityState?.gamma ?? 1;
    const relHead = relativityState?.headingUnit ?? [0, 1, 0];
    gl.uniform1f(gl.getUniformLocation(glResources.starProg, 'uRelBeta'), relBeta);
    gl.uniform1f(gl.getUniformLocation(glResources.starProg, 'uRelGamma'), relGamma);
    gl.uniform3fv(gl.getUniformLocation(glResources.starProg, 'uRelHeading'), relHead);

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
      gl.uniform2f(gl.getUniformLocation(glResources.lineProg, 'uCenterOffset'), 0, offsetNdcY);
      gl.uniform4f(gl.getUniformLocation(glResources.lineProg, 'uColor'), 0.49, 0.83, 0.99, 0.22);
      const lLoc = gl.getAttribLocation(glResources.lineProg, 'aDir');
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.constBuf);
      gl.enableVertexAttribArray(lLoc);
      gl.vertexAttribPointer(lLoc, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, glResources.constVertCount);
      gl.disableVertexAttribArray(lLoc);
    }

    if (!renderItems || renderItems.length === 0) {
      if (relativityState?.blackHole?.active && sunItem?.proj?.visible && glResources.bhProg) {
      const bh = relativityState.blackHole;
      const bhPx = Math.max(46, Math.min(240, (sunItem.drawR || 12) * 3.6));
      const cxNdc = (2.0 * sunItem.proj.x) / width - 1.0;
      const cyNdc = 1.0 - (2.0 * sunItem.proj.y) / height;
      const rxNdc = (2.0 * bhPx) / width;
      const ryNdc = (2.0 * bhPx) / height;
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(glResources.bhProg);
      gl.uniform2f(gl.getUniformLocation(glResources.bhProg, 'uBhCenterNdc'), cxNdc, cyNdc);
      gl.uniform2f(gl.getUniformLocation(glResources.bhProg, 'uBhRadiusNdc'), rxNdc, ryNdc);
      gl.uniform1f(gl.getUniformLocation(glResources.bhProg, 'uSpin'), Number(bh.spinChi) || 0);
      gl.uniform1f(gl.getUniformLocation(glResources.bhProg, 'uTimeSec'), (Date.now() % 60000) / 1000);
      const cLoc = gl.getAttribLocation(glResources.bhProg, 'aCorner');
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.quadBuf);
      gl.enableVertexAttribArray(cLoc);
      gl.vertexAttribPointer(cLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(cLoc);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (isSkyDome) drawSkyDomeLayer(true);
      return;
    }

    if (gl.CULL_FACE !== undefined) gl.disable(gl.CULL_FACE);

    // 4. Two-Pass Depth-Precision Solid Body Rendering + Double-Sided Rings & Comet Tails
    const camPos = [
      basis.eye[0] + basis.right[0] * camState.panRight + basis.up[0] * camState.panUp,
      basis.eye[1] + basis.right[1] * camState.panRight + basis.up[1] * camState.panUp,
      basis.eye[2] + basis.right[2] * camState.panRight + basis.up[2] * camState.panUp,
    ];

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
      } else if (meshKind.startsWith('craft:')) {
        const archKey = meshKind.slice(6);
        const cm = glResources.craftMeshes?.[archKey] ?? glResources.craftMeshes?.voyager;
        if (cm) {
          vao = cm.vao;
          pB = cm.posBuf;
          nB = cm.nrmBuf;
          uB = cm.uvBuf;
          iB = cm.idxBuf;
          idxCount = cm.indexCount;
        }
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
        const pLoc = gl.getAttribLocation(glResources.sphereProg, 'aPos');
        const nLoc = gl.getAttribLocation(glResources.sphereProg, 'aNormal');
        const uLoc = gl.getAttribLocation(glResources.sphereProg, 'aUv');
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
      }
      return idxCount;
    };

    const sunWorld_m = sunItem?.st?.rVec ?? [0, 0, 0];

    const drawPass = (itemsSubset, nearZ, farZ, clipMinZ = nearZ, clipMaxZ = farZ) => {
      const hasLines = Boolean(glResources.lineBatcher && worldPolylines.length > 0);
      if (itemsSubset.length === 0 && !hasLines) return;
      const ringedItems = [];
      const cometItems = [];
      const atmosItems = [];

      if (itemsSubset.length > 0) {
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
        gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uCenterOffset'), 0, offsetNdcY);

        let activeMeshKind = null;
        let activeIdxCount = 0;

        for (const item of itemsSubset) {
          const { body, scenePos, proj, drawR, lightDir, velDir, helioDist_AU } = item;
          // Distant spacecraft render cleanly as crisp HUD diamond glyphs; zoomed spacecraft render bespoke 3D meshes
          if (body.isArtificial && drawR < 7) continue;

          const meshKind = body.isArtificial
            ? `craft:${resolveSpacecraftMeshKey(body.id)}`
            : (drawR >= 22 || item.proj.partiallyClipped ? 'high' : 'low');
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
          const lDir = Array.isArray(lightDir) && lightDir.length === 3
            ? lightDir
            : (() => {
                const sPos = sunItem ? sunItem.scenePos : [0, 0, 0];
                const lx = sPos[0] - scenePos[0];
                const ly = sPos[1] - scenePos[1];
                const lz = sPos[2] - scenePos[2];
                const ld = Math.hypot(lx, ly, lz);
                return ld > 1e-12 ? [lx / ld, ly / ld, lz / ld] : [1, 0, 0];
              })();

          const texInfo = body.isArtificial ? null : (textureProvider?.getSphereMaterial?.(gl, body, item.st, tier) ?? null);
          const rotMat = texInfo?.rotMatrix ?? buildBodyRotationMatrix(body.axialTilt_deg ?? 0, texInfo?.spinRad ?? 0);
          const shape = getTriaxialAsteroidShape(body);

          gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uBodyPos'), scenePos);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uBodyRadius'), sceneRadius);
          gl.uniformMatrix3fv(gl.getUniformLocation(glResources.sphereProg, 'uBodyRot'), false, rotMat);
          gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uShapeScale'), shape[0], shape[1], shape[2]);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uShapeRough'), shape[3]);
          gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uBaseColor'), col);
          gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uLightDir'), lDir);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uIsSun'), isSun ? 1.0 : 0.0);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uSunRedGiant'), isSun && chaosProfile?.solarRadius_AU > 0.05 ? 1.0 : 0.0);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uGasBandMode'), (body.id === 'jupiter' || body.id === 'saturn') ? 1.0 : 0.0);
          const atmGlow = body.id === 'earth' ? 0.56
            : body.id === 'venus' ? 0.44
              : body.id === 'mars' ? 0.26
                : body.id === 'titan' ? 0.68
                  : body.id === 'uranus' ? 0.26
                    : body.id === 'neptune' ? 0.30
                      : (body.id === 'jupiter' || body.id === 'saturn') ? 0.22
                        : 0.0;
          const atmColor = body.id === 'venus'
            ? [0.96, 0.80, 0.45]
            : body.id === 'titan'
              ? [0.94, 0.65, 0.22]
              : body.id === 'mars'
                ? [0.92, 0.56, 0.36]
                : body.id === 'uranus'
                  ? [0.42, 0.85, 0.94]
                  : body.id === 'neptune'
                    ? [0.25, 0.52, 0.98]
                    : [0.35, 0.68, 1.0];
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uAtmGlow'), atmGlow);
          gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uAtmColor'), atmColor[0], atmColor[1], atmColor[2]);

          // Stage 4: Analytic Mutual Eclipses, Ring-on-Planet Shadows & Close-Up Material Immersion
          const occResult = (!isSun && !body.isArtificial && renderItems.length > 1)
            ? computeEclipseOccluders({ targetItem: item, allItems: renderItems, sunWorld_m })
            : { count: 0, posPen: null, umbraMeta: null };
          gl.uniform1i(gl.getUniformLocation(glResources.sphereProg, 'uOccCount'), occResult.count);
          for (let oi = 0; oi < 4; oi += 1) {
            const b4 = oi * 4;
            if (oi < occResult.count && occResult.posPen && occResult.umbraMeta) {
              gl.uniform4f(
                gl.getUniformLocation(glResources.sphereProg, `uOccPosPen[${oi}]`),
                occResult.posPen[b4],
                occResult.posPen[b4 + 1],
                occResult.posPen[b4 + 2],
                occResult.posPen[b4 + 3],
              );
              gl.uniform4f(
                gl.getUniformLocation(glResources.sphereProg, `uOccUmbra[${oi}]`),
                occResult.umbraMeta[b4],
                occResult.umbraMeta[b4 + 1],
                occResult.umbraMeta[b4 + 2],
                occResult.umbraMeta[b4 + 3],
              );
            } else {
              gl.uniform4f(gl.getUniformLocation(glResources.sphereProg, `uOccPosPen[${oi}]`), 0, 0, 0, 0);
              gl.uniform4f(gl.getUniformLocation(glResources.sphereProg, `uOccUmbra[${oi}]`), 0, 0, 0, 0);
            }
          }

          const hasRingShadow = tier !== GRAPHICS_TIERS.PERFORMANCE
            && (body.id === 'saturn' || body.id === 'uranus')
            && Boolean(body.ringOuterRadius_m);
          const ringInnerNorm = body.ringOuterRadius_m
            ? (body.ringInnerRadius_m || body.radius_m * 1.24) / body.radius_m
            : 1.24;
          const ringOuterNorm = body.ringOuterRadius_m
            ? body.ringOuterRadius_m / body.radius_m
            : 2.35;
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasRingShadow'), hasRingShadow ? 1.0 : 0.0);
          gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uRingShadowRadii'), ringInnerNorm, ringOuterNorm);
          gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uRingNormal'), rotMat[6], rotMat[7], rotMat[8]);

          const texRes = (!isSun && !body.isArtificial) ? textureProvider?.evaluateTextureResolution?.(body.id, drawR * 2) : null;
          const isFocusedCloseUp = body.id === camState.focusId && drawR >= 24;
          const isOverZoomed = Boolean(texRes?.status && texRes.status !== 'native' && drawR >= 22);
          const detailStrength = tier === GRAPHICS_TIERS.PERFORMANCE
            ? 0.0
            : (isSun || isFocusedCloseUp || isOverZoomed)
              ? (tier === GRAPHICS_TIERS.HIGH ? 0.85 : 0.65)
              : 0.0;
          const oceanGlint = (tier !== GRAPHICS_TIERS.PERFORMANCE && (body.id === 'earth' || body.id === 'titan')) ? 0.78 : 0.0;
          const craterRelief = (tier !== GRAPHICS_TIERS.PERFORMANCE
            && (body.kind === 'moon' || body.kind === 'asteroid' || body.kind === 'dwarf-planet' || body.id === 'mercury')
            && body.id !== 'titan' && body.id !== 'io' && body.id !== 'europa') ? 0.82 : 0.0;
          const craftHeatGlow = body.id === 'parker-solar-probe'
            ? Math.max(0, Math.min(1, (0.28 - helioDist_AU) / 0.22))
            : 0.0;
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uDetailStrength'), detailStrength);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uOceanGlint'), oceanGlint);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCraterRelief'), craterRelief);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCraftMode'), body.isArtificial ? 1.0 : 0.0);
          gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCraftHeatGlow'), craftHeatGlow);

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

          gl.drawElements(gl.TRIANGLES, activeIdxCount, gl.UNSIGNED_SHORT, 0);

          const showRing = body.ringOuterRadius_m
            && (camState.scaleMode !== 'physical' || item.truePx >= 4)
            && (!body.ringOpacity || body.ringOpacity >= 0.35 || drawR >= 14 || camState.focusId === body.id);
          if (showRing) {
            const innerR = (body.ringInnerRadius_m || body.radius_m * 1.24) / body.radius_m;
            const outerR = body.ringOuterRadius_m / body.radius_m;
            ringedItems.push({ body, scenePos, sceneRadius, lightDir: lDir, rotMat, innerR, outerR });
          }
          if (body.kind === 'comet' && !body.suppressCometTail && helioDist_AU < 6.5) {
            cometItems.push({ body, scenePos, sceneRadius, lightDir: lDir, velDir, helioDist_AU });
          }
          const isBhSun = Boolean(isSun && relativityState?.blackHole?.active);
          if (tier !== GRAPHICS_TIERS.PERFORMANCE && drawR >= 5 && !isBhSun && (isSun || atmGlow > 0.15)) {
            const sunRG = Boolean(isSun && chaosProfile?.solarRadius_AU > 0.05);
            atmosItems.push({
              scenePos,
              shellRadius: isSun ? sceneRadius * 1.18 : sceneRadius * (body.id === 'titan' ? 1.055 : 1.042),
              lightDir: lDir,
              color: isSun ? (sunRG ? [1.0, 0.42, 0.16] : [1.0, 0.72, 0.26]) : atmColor,
              intensity: isSun ? 0.58 : atmGlow * 0.78,
              isCorona: isSun,
              useHigh: meshKind === 'high',
            });
          }
        }

        if (isWebGL2 && activeMeshKind !== null) {
          gl.bindVertexArray(null);
        } else if (activeMeshKind !== null) {
          gl.disableVertexAttribArray(gl.getAttribLocation(glResources.sphereProg, 'aPos'));
          gl.disableVertexAttribArray(gl.getAttribLocation(glResources.sphereProg, 'aNormal'));
          gl.disableVertexAttribArray(gl.getAttribLocation(glResources.sphereProg, 'aUv'));
        }
      }

      // 4b. Depth-tested 3D WebGL Orbits, Trails, Predicted Arcs, Reference Beams & Comet Tail Ribbons
      if (hasLines) {
        glResources.lineBatcher.renderBin({
          polylines: worldPolylines,
          camPos,
          basis,
          projX,
          projY,
          nearZ,
          farZ,
          clipMinZ,
          clipMaxZ,
          viewportW: width,
          viewportH: height,
          centerOffset: [0, offsetNdcY],
          dpr,
        });
      }

      // 5. Depth-tested double-sided translucent rings & comet tail glow
      if ((ringedItems.length > 0 || cometItems.length > 0) && glResources.ringIndexCount > 0) {
        if (gl.CULL_FACE !== undefined) gl.disable(gl.CULL_FACE);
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
        gl.uniform2f(gl.getUniformLocation(glResources.ringProg, 'uCenterOffset'), 0, offsetNdcY);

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
          const rid = rItem.body.id;
          const ringAlpha = rItem.body.ringOpacity ?? (rid === 'uranus' ? 0.38 : rid === 'jupiter' ? 0.14 : rid === 'neptune' ? 0.16 : 1.0);
          const ringCol = rid === 'uranus'
            ? [0.55, 0.74, 0.84]
            : rid === 'jupiter'
              ? [0.73, 0.60, 0.49]
              : rid === 'neptune'
                ? [0.62, 0.78, 0.88]
                : [0.91, 0.84, 0.72];
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uIsCometTail'), 0.0);
          gl.uniform2f(gl.getUniformLocation(glResources.ringProg, 'uRingRadii'), rItem.innerR, rItem.outerR);
          gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uBodyPos'), rItem.scenePos);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uBodyRadius'), rItem.sceneRadius);
          gl.uniformMatrix3fv(gl.getUniformLocation(glResources.ringProg, 'uBodyRot'), false, rItem.rotMat);
          gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uLightDir'), rItem.lightDir);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uShadowRadiusRatio'), 1.0);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uRingOpacity'), ringAlpha);
          gl.uniform3f(gl.getUniformLocation(glResources.ringProg, 'uRingColor'), ringCol[0], ringCol[1], ringCol[2]);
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

        // Comet translucent anti-sunward coma disc (radial fade)
        for (const cItem of cometItems) {
          const activity = Math.max(0.12, Math.min(1.0, Math.pow(1.0 / Math.max(0.35, cItem.helioDist_AU), 1.25)));
          const orientMat = new Float32Array([
            basis.right[0], basis.right[1], basis.right[2],
            basis.up[0], basis.up[1], basis.up[2],
            -basis.forward[0], -basis.forward[1], -basis.forward[2],
          ]);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uIsCometTail'), 1.0);
          gl.uniform2f(gl.getUniformLocation(glResources.ringProg, 'uRingRadii'), 0.4, 3.6 * activity + 1.2);
          gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uBodyPos'), cItem.scenePos);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uBodyRadius'), cItem.sceneRadius);
          gl.uniformMatrix3fv(gl.getUniformLocation(glResources.ringProg, 'uBodyRot'), false, orientMat);
          gl.uniform3fv(gl.getUniformLocation(glResources.ringProg, 'uLightDir'), cItem.lightDir);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uRingOpacity'), 0.48 * activity);
          gl.uniform3f(gl.getUniformLocation(glResources.ringProg, 'uRingColor'), 0.40, 0.91, 0.98);
          gl.uniform1f(gl.getUniformLocation(glResources.ringProg, 'uHasTexture'), 0.0);
          gl.drawElements(gl.TRIANGLES, glResources.ringIndexCount, gl.UNSIGNED_SHORT, 0);
        }

        gl.disableVertexAttribArray(rpLoc);
        gl.disableVertexAttribArray(ruLoc);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // 6. Volumetric Additive Atmosphere Limb & Solar Corona Halos (Balanced / High tiers only)
      if (atmosItems.length > 0 && glResources.atmosProg && tier !== GRAPHICS_TIERS.PERFORMANCE) {
        if (gl.CULL_FACE !== undefined) gl.disable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(glResources.atmosProg);
        gl.uniform3fv(gl.getUniformLocation(glResources.atmosProg, 'uCamPos'), camPos);
        gl.uniform3fv(gl.getUniformLocation(glResources.atmosProg, 'uRight'), basis.right);
        gl.uniform3fv(gl.getUniformLocation(glResources.atmosProg, 'uUp'), basis.up);
        gl.uniform3fv(gl.getUniformLocation(glResources.atmosProg, 'uForward'), basis.forward);
        gl.uniform2f(gl.getUniformLocation(glResources.atmosProg, 'uProjScale'), projX, projY);
        gl.uniform2f(gl.getUniformLocation(glResources.atmosProg, 'uDepthParams'), nearZ, farZ);
        gl.uniform2f(gl.getUniformLocation(glResources.atmosProg, 'uCenterOffset'), 0, offsetNdcY);

        const apLoc = gl.getAttribLocation(glResources.atmosProg, 'aPos');
        const anLoc = gl.getAttribLocation(glResources.atmosProg, 'aNormal');
        let lastHigh = null;
        for (const aItem of atmosItems) {
          if (lastHigh !== aItem.useHigh) {
            lastHigh = aItem.useHigh;
            gl.bindBuffer(gl.ARRAY_BUFFER, aItem.useHigh ? glResources.spHiPosBuf : glResources.spPosBuf);
            gl.enableVertexAttribArray(apLoc);
            gl.vertexAttribPointer(apLoc, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, aItem.useHigh ? glResources.spHiNrmBuf : glResources.spNrmBuf);
            gl.enableVertexAttribArray(anLoc);
            gl.vertexAttribPointer(anLoc, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, aItem.useHigh ? glResources.spHiIdxBuf : glResources.spIdxBuf);
          }
          gl.uniform3fv(gl.getUniformLocation(glResources.atmosProg, 'uBodyPos'), aItem.scenePos);
          gl.uniform1f(gl.getUniformLocation(glResources.atmosProg, 'uShellRadius'), aItem.shellRadius);
          gl.uniform3fv(gl.getUniformLocation(glResources.atmosProg, 'uLightDir'), aItem.lightDir);
          gl.uniform3f(gl.getUniformLocation(glResources.atmosProg, 'uAtmColor'), aItem.color[0], aItem.color[1], aItem.color[2]);
          gl.uniform1f(gl.getUniformLocation(glResources.atmosProg, 'uIntensity'), aItem.intensity);
          gl.uniform1f(gl.getUniformLocation(glResources.atmosProg, 'uIsCorona'), aItem.isCorona ? 1.0 : 0.0);
          gl.drawElements(
            gl.TRIANGLES,
            aItem.useHigh ? glResources.sphereHighIndexCount : glResources.sphereIndexCount,
            gl.UNSIGNED_SHORT,
            0,
          );
        }
        gl.disableVertexAttribArray(apLoc);
        gl.disableVertexAttribArray(anLoc);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    };

    const isPilotMode = frameCtx?.frameMode === 'pilot';
    const effCloseDist = isSkyDome
      ? 4e-5
      : isPilotMode
        ? Math.max(1e-7, frameCtx?.pilotTelemetry?.nearestSurfaceDist_AU || 1e-4)
        : camState.distance;
    const maxFar = Math.max(3000, effCloseDist * 80);
    if (effCloseDist < 0.25 || isSkyDome || isPilotMode) {
      // Back-to-front stratified depth bins prevent farZ < splitCutDepth clip holes across close-up spacecraft/moon/planet scales
      const maxStratFar = effCloseDist * 60 < 0.15 ? 0.15 : 25;
      const bins = [];
      let n = Math.max(1e-11, effCloseDist * 0.025);
      while (n < 0.04) {
        const f = Math.min(maxStratFar, Math.max(n * 2400, effCloseDist * 60));
        const hi = f * 0.85;
        bins.push({ nearZ: n, farZ: f, hi });
        n = Math.min(0.04, Math.max(n * 400, hi * 0.18));
      }
      bins.push({ nearZ: Math.max(0.04, n), farZ: maxFar, hi: maxFar });

      const activeBins = [];
      let spanLo = -Infinity;
      for (let i = 0; i < bins.length; i += 1) {
        const b = bins[i];
        const subset = renderItems.filter((it) => it.proj.depth > spanLo && it.proj.depth <= b.hi);
        if (subset.length > 0 || i === bins.length - 1) {
          activeBins.push({
            nearZ: b.nearZ,
            farZ: b.farZ,
            clipLo: spanLo === -Infinity ? b.nearZ : Math.max(b.nearZ, spanLo),
            clipHi: b.hi,
            subset,
          });
          spanLo = b.hi;
        }
      }

      let anyDrawn = false;
      for (let i = activeBins.length - 1; i >= 0; i -= 1) {
        const b = activeBins[i];
        if (anyDrawn) gl.clear(gl.DEPTH_BUFFER_BIT);
        drawPass(b.subset, b.nearZ, b.farZ, b.clipLo, b.clipHi);
        anyDrawn = true;
      }
    } else {
      const nearZ = Math.max(0.01, camState.distance * 0.005);
      drawPass(renderItems, nearZ, maxFar, nearZ, maxFar);
    }

    // Optional 3rd-Person Guided Pilot Scout Probe slightly ahead & below cockpit lens
    if (isPilotMode && frameCtx?.pilotTelemetry?.cockpitMode === 'third-person' && glResources.craftMeshes?.['new-horizons']) {
      const cm = glResources.craftMeshes['new-horizons'];
      const probePos = [
        camPos[0] + basis.forward[0] * 0.000022 - basis.up[0] * 0.000007,
        camPos[1] + basis.forward[1] * 0.000022 - basis.up[1] * 0.000007,
        camPos[2] + basis.forward[2] * 0.000022 - basis.up[2] * 0.000007,
      ];
      const probeMat = new Float32Array([
        basis.right[0], basis.right[1], basis.right[2],
        basis.forward[0], basis.forward[1], basis.forward[2],
        basis.up[0], basis.up[1], basis.up[2],
      ]);
      const sunRotPos = sunItem?.scenePos ?? [0, 0, 0];
      const lx = sunRotPos[0] - probePos[0];
      const ly = sunRotPos[1] - probePos[1];
      const lz = sunRotPos[2] - probePos[2];
      const ld = Math.hypot(lx, ly, lz) || 1;
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(glResources.sphereProg);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uRight'), basis.right);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uUp'), basis.up);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uForward'), basis.forward);
      gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uProjScale'), projX, projY);
      gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uDepthParams'), 1e-7, 1e-3);
      gl.uniform2f(gl.getUniformLocation(glResources.sphereProg, 'uCenterOffset'), 0, offsetNdcY);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uBodyPos'), probePos);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uBodyRadius'), 0.0000032);
      gl.uniformMatrix3fv(gl.getUniformLocation(glResources.sphereProg, 'uBodyRot'), false, probeMat);
      gl.uniform3f(gl.getUniformLocation(glResources.sphereProg, 'uShapeScale'), 1, 1, 1);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uShapeRough'), 0);
      gl.uniform3fv(gl.getUniformLocation(glResources.sphereProg, 'uLightDir'), [lx / ld, ly / ld, lz / ld]);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uIsSun'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCraftMode'), 1.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCraftHeatGlow'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasTexture'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasClouds'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasNight'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uDetailStrength'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uOceanGlint'), 0.0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uCraterRelief'), 0.0);
      gl.uniform1i(gl.getUniformLocation(glResources.sphereProg, 'uOccCount'), 0);
      gl.uniform1f(gl.getUniformLocation(glResources.sphereProg, 'uHasRingShadow'), 0.0);
      const countP = bindSolidMesh('craft:new-horizons');
      gl.drawElements(gl.TRIANGLES, countP, gl.UNSIGNED_SHORT, 0);
      if (isWebGL2) {
        gl.bindVertexArray(null);
      } else {
        gl.disableVertexAttribArray(gl.getAttribLocation(glResources.sphereProg, 'aPos'));
        gl.disableVertexAttribArray(gl.getAttribLocation(glResources.sphereProg, 'aNormal'));
        gl.disableVertexAttribArray(gl.getAttribLocation(glResources.sphereProg, 'aUv'));
      }
    }

    if (relativityState?.blackHole?.active && sunItem?.proj?.visible && glResources.bhProg) {
      const bh = relativityState.blackHole;
      const bhPx = Math.max(46, Math.min(240, (sunItem.drawR || 12) * 3.6));
      const cxNdc = (2.0 * sunItem.proj.x) / width - 1.0;
      const cyNdc = 1.0 - (2.0 * sunItem.proj.y) / height;
      const rxNdc = (2.0 * bhPx) / width;
      const ryNdc = (2.0 * bhPx) / height;
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(glResources.bhProg);
      gl.uniform2f(gl.getUniformLocation(glResources.bhProg, 'uBhCenterNdc'), cxNdc, cyNdc);
      gl.uniform2f(gl.getUniformLocation(glResources.bhProg, 'uBhRadiusNdc'), rxNdc, ryNdc);
      gl.uniform1f(gl.getUniformLocation(glResources.bhProg, 'uSpin'), Number(bh.spinChi) || 0);
      gl.uniform1f(gl.getUniformLocation(glResources.bhProg, 'uTimeSec'), (Date.now() % 60000) / 1000);
      const cLoc = gl.getAttribLocation(glResources.bhProg, 'aCorner');
      gl.bindBuffer(gl.ARRAY_BUFFER, glResources.quadBuf);
      gl.enableVertexAttribArray(cLoc);
      gl.vertexAttribPointer(cLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(cLoc);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (isSkyDome) drawSkyDomeLayer(true);

    perfMonitor.setLineStats(glResources.lineBatcher?.getStats?.() ?? { segmentsDrawn: 0, verticesDrawn: 0, drawCalls: 0 });
  }

  let webglAvailable = tier !== GRAPHICS_TIERS.PERFORMANCE && tryAttachWebGL();

  const overlayRenderer = createTimeflowRenderer(overlayCanvas, engine, {
    onSelectBody,
    onEmptyTap,
    onDoubleTapBody,
    onLongPressBody,
    onWayfinderTap,
    onCanvasGestureStart,
    onCameraChange,
    starfield,
    hudOnly: webglAvailable && tier !== GRAPHICS_TIERS.PERFORMANCE,
    webglWorldLines: Boolean(glResources?.lineBatcher),
    onRenderFrame: (scene) => {
      cachedWidth = scene.width;
      cachedHeight = scene.height;
      perfMonitor.recordFrame(null, { isActivePlayback: isActivePlaybackHint });
      const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      dpr = perfMonitor.computeEffectiveDpr(rawDpr, tier === GRAPHICS_TIERS.HIGH ? 2 : 1.5);
      if (webglAvailable && tier !== GRAPHICS_TIERS.PERFORMANCE && !contextLost) {
        renderWebGLScene(scene);
      }
    },
  });
  overlayRenderer.setPerfMonitor?.(perfMonitor);

  function syncCanvasVisibility() {
    const activeGl = computeEffectiveApi() !== 'canvas2d';
    if (glCanvas?.style) {
      glCanvas.style.display = activeGl ? 'block' : 'none';
    }
    if (!activeGl) perfMonitor.inspectGlCapabilities(null);
    overlayRenderer.setOptions({
      hudOnly: activeGl,
      webglWorldLines: Boolean(activeGl && glResources?.lineBatcher),
      constellations: showConstellations,
    });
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
    rig: overlayRenderer.rig,
    perfMonitor,
    resize() {
      const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      dpr = perfMonitor.computeEffectiveDpr(rawDpr, tier === GRAPHICS_TIERS.HIGH ? 2 : 1.5);
      overlayRenderer.resize();
    },
    draw() {
      overlayRenderer.draw();
    },
    setEpochState(st) {
      overlayRenderer.setEpochState?.(st);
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
    setTransferOverlay(nextTransfer) {
      overlayRenderer.setTransferOverlay?.(nextTransfer);
    },
    setCraftMarkers(nextMarkers) {
      overlayRenderer.setCraftMarkers?.(nextMarkers);
    },
    setRelativityState(nextRel) {
      relativityState = nextRel ?? null;
      overlayRenderer.setRelativityState?.(relativityState);
    },
    setExoState(nextExo) {
      overlayRenderer.setExoState?.(nextExo ?? null);
    },
    setOptions(opts = {}) {
      if (opts.constellations !== undefined) showConstellations = Boolean(opts.constellations);
      if (opts.chaosProfile !== undefined) chaosProfile = opts.chaosProfile;
      if (opts.activePlayback !== undefined) isActivePlaybackHint = Boolean(opts.activePlayback);
      const activeGl = computeEffectiveApi() !== 'canvas2d';
      overlayRenderer.setOptions({
        ...opts,
        hudOnly: activeGl,
        webglWorldLines: Boolean(activeGl && glResources?.lineBatcher),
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
    setInteractiveTool: (tool) => overlayRenderer.setInteractiveTool?.(tool),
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
        webglWorldLines: Boolean(computeEffectiveApi() !== 'canvas2d' && glResources?.lineBatcher),
        starCount: starfield.starCount,
        textureStatus: textureProvider?.getStatus?.() ?? null,
        perf: perfMonitor.getSnapshot(),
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
