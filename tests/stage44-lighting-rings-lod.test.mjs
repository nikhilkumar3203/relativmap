import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCamera3D } from '../render/camera3d.js';
import {
  createTimeflowHybridRenderer,
  buildSpacecraftMesh,
  GRAPHICS_TIERS,
} from '../render/timeflow-webgl.js';
import { createTextureManager } from '../render/texture-manager.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function createRecordingWebGLContext() {
  const progUniforms = new WeakMap();
  const drawCalls = [];
  const depthSplits = [];
  let activeProgram = null;
  let cullDisabled = false;
  let clearCount = 0;

  const getUniformMap = (prog) => {
    if (!prog) return new Map();
    if (!progUniforms.has(prog)) progUniforms.set(prog, new Map());
    return progUniforms.get(prog);
  };

  const gl = {
    COLOR_BUFFER_BIT: 16384,
    DEPTH_BUFFER_BIT: 256,
    DEPTH_TEST: 2929,
    CULL_FACE: 2884,
    BLEND: 3042,
    LEQUAL: 515,
    SRC_ALPHA: 770,
    ONE: 1,
    ONE_MINUS_SRC_ALPHA: 771,
    ARRAY_BUFFER: 34962,
    ELEMENT_ARRAY_BUFFER: 34963,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    UNSIGNED_SHORT: 5123,
    POINTS: 0,
    LINES: 1,
    TRIANGLE_STRIP: 5,
    TRIANGLES: 4,
    TEXTURE_2D: 3553,
    TEXTURE0: 33984,
    TEXTURE1: 33985,
    TEXTURE2: 33986,
    RGBA: 6408,
    UNSIGNED_BYTE: 5121,
    TEXTURE_WRAP_S: 10242,
    TEXTURE_WRAP_T: 10243,
    TEXTURE_MIN_FILTER: 10241,
    TEXTURE_MAG_FILTER: 10240,
    CLAMP_TO_EDGE: 33071,
    REPEAT: 10497,
    LINEAR: 9729,
    LINEAR_MIPMAP_LINEAR: 9987,
    UNPACK_FLIP_Y_WEBGL: 37440,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    viewport() {},
    clearColor() {},
    clearDepth() {},
    clear(mask) {
      if (mask === 256) clearCount += 1;
    },
    enable() {},
    disable(cap) {
      if (cap === gl.CULL_FACE) cullDisabled = true;
    },
    depthFunc() {},
    depthMask() {},
    blendFunc() {},
    createShader: () => ({}),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader() {},
    createProgram: () => ({ id: Math.random(), uniforms: new Map() }),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram() {},
    useProgram(p) {
      activeProgram = p;
    },
    getAttribLocation: (_p, name) => name.length % 7,
    getUniformLocation: (p, name) => {
      if (!p) throw new Error(`Null/undefined WebGLProgram passed to getUniformLocation('${name}')`);
      return { prog: p, name };
    },
    createBuffer: () => ({}),
    deleteBuffer() {},
    bindBuffer() {},
    bufferData() {},
    enableVertexAttribArray() {},
    disableVertexAttribArray() {},
    vertexAttribPointer() {},
    uniform1i(loc, v) { if (loc?.prog) getUniformMap(loc.prog).set(loc.name, v); },
    uniform1f(loc, v) { if (loc?.prog) getUniformMap(loc.prog).set(loc.name, v); },
    uniform2f(loc, a, b) {
      if (loc?.prog) getUniformMap(loc.prog).set(loc.name, [a, b]);
      if (loc?.name === 'uDepthParams') depthSplits.push([a, b]);
    },
    uniform3f(loc, a, b, c) { if (loc?.prog) getUniformMap(loc.prog).set(loc.name, [a, b, c]); },
    uniform4f(loc, a, b, c, d) { if (loc?.prog) getUniformMap(loc.prog).set(loc.name, [a, b, c, d]); },
    uniform3fv(loc, v) { if (loc?.prog) getUniformMap(loc.prog).set(loc.name, Array.from(v)); },
    uniformMatrix3fv(loc, _t, v) { if (loc?.prog) getUniformMap(loc.prog).set(loc.name, Array.from(v)); },
    activeTexture() {},
    bindTexture() {},
    createTexture: () => ({}),
    deleteTexture() {},
    pixelStorei() {},
    texParameteri() {},
    texImage2D() {},
    generateMipmap() {},
    getExtension: () => null,
    drawArrays() {},
    drawElements(mode, count) {
      const u = getUniformMap(activeProgram);
      drawCalls.push({
        mode,
        count,
        isCometTail: u.get('uIsCometTail') ?? 0,
        ringRadii: u.get('uRingRadii') ? [...u.get('uRingRadii')] : null,
        lightDir: u.get('uLightDir') ? [...u.get('uLightDir')] : null,
        shapeScale: u.get('uShapeScale') ? [...u.get('uShapeScale')] : null,
        bodyRadius: u.get('uBodyRadius'),
        isSun: u.get('uIsSun'),
        depthParams: u.get('uDepthParams') ? [...u.get('uDepthParams')] : null,
      });
    },
    createVertexArray: () => ({}),
    bindVertexArray() {},
    deleteVertexArray() {},
    _stats: {
      drawCalls,
      depthSplits,
      get cullDisabled() { return cullDisabled; },
      get depthPassClears() { return clearCount; },
    },
  };
  return gl;
}

function makeHudAndGlCanvases(width = 360, height = 520) {
  const listeners = new Map();
  const hudGradStops = [];
  const hudCtx = {
    canvas: null,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    setTransform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    clip() {},
    drawImage() {},
    setLineDash() {},
    measureText: (s) => ({ width: String(s).length * 6 }),
    fillText() {},
    strokeText() {},
    createLinearGradient: () => ({ addColorStop(t, c) { hudGradStops.push([t, c]); } }),
    createRadialGradient: () => ({ addColorStop(t, c) { hudGradStops.push([t, c]); } }),
    _hudGradStops: hudGradStops,
  };
  const gl = createRecordingWebGLContext();
  const makeElem = (kind) => ({
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    style: {},
    parentElement: {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setPointerCapture() {},
    releasePointerCapture() {},
    getContext(t) {
      if (kind === 'hud' && t === '2d') {
        hudCtx.canvas = this;
        return hudCtx;
      }
      if (kind === 'gl' && t === 'webgl2') return gl;
      return null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener() {},
  });
  return { hudCanvas: makeElem('hud'), glCanvas: makeElem('gl'), gl, hudCtx };
}

test('Stage 5.2-2 Multi-angle Earth & Moon sunlight invariance when Sun is behind camera', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const tdbSplit = engine.time.createSplitEpoch(2460676.5);
    const snapshot = engine.ephemeris.getAllStatesAtEpoch(tdbSplit, { frameOrigin: 'helio' }).value;

    // Ground truth physical Ecliptic Earth -> Sun vector
    const s = snapshot.bodies.sun.rVec;
    const e = snapshot.bodies.earth.rVec;
    const ex = [s[0] - e[0], s[1] - e[1], s[2] - e[2]];
    const emag = Math.hypot(ex[0], ex[1], ex[2]);
    const trueLightDir = [ex[0] / emag, ex[1] / emag, ex[2] / emag];

    const { hudCanvas, glCanvas, gl } = makeHudAndGlCanvases(360, 520);
    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });

    try {
      renderer.resize();
      // Place camera strictly BETWEEN Earth and Sun (Sun behind camera -> sun proj.visible = false!)
      const sunYaw = Math.atan2(trueLightDir[1], trueLightDir[0]);
      const anglesToTest = [
        { name: 'between Sun & Earth (day side)', yaw: sunYaw, pitch: 0.02 },
        { name: 'behind Earth (night side)', yaw: sunYaw + Math.PI, pitch: 0.02 },
        { name: 'perpendicular dawn/dusk terminator', yaw: sunYaw + Math.PI * 0.5, pitch: 0.1 },
        { name: 'north ecliptic oblique', yaw: sunYaw - 0.6, pitch: 0.85 },
      ];

      for (const a of anglesToTest) {
        gl._stats.drawCalls.length = 0;
        renderer.camera.setState({
          focusId: 'earth',
          scaleMode: 'local',
          distance: 0.00018,
          yaw_rad: a.yaw,
          pitch_rad: a.pitch,
        });
        renderer.setOptions({ select: 'earth', ref: 'sun' });
        renderer.setSnapshot(snapshot);

        // Find Earth's GL draw call (isSun === 0, single non-ring sphere matching near depth)
        const earthDraw = gl._stats.drawCalls.find((d) => d.isSun === 0 && d.lightDir && d.depthParams?.[1] < 10);
        assert.ok(earthDraw, `${a.name}: Earth WebGL draw call must occur`);
        const magL = Math.hypot(...earthDraw.lightDir);
        assert.ok(Math.abs(magL - 1.0) < 1e-6, `${a.name}: lightDir must stay normalized (mag=${magL}, never 0!)`);
        const align =
          earthDraw.lightDir[0] * trueLightDir[0] +
          earthDraw.lightDir[1] * trueLightDir[1] +
          earthDraw.lightDir[2] * trueLightDir[2];
        assert.ok(align > 0.9999, `${a.name}: uLightDir must stay invariant to camera angle (dot=${align})`);
      }

      // Verify Canvas 2D fallback ALSO brightens day side cleanly when Sun is behind camera
      const { hudCanvas: c2d, hudCtx } = makeHudAndGlCanvases(360, 520);
      const canvasRenderer = createTimeflowRenderer(c2d, engine);
      canvasRenderer.resize();
      canvasRenderer.camera.setState({
        focusId: 'earth',
        scaleMode: 'local',
        distance: 0.00018,
        yaw_rad: sunYaw, // Sun strictly behind camera
        pitch_rad: 0.0,
      });
      canvasRenderer.setSnapshot(snapshot);
      // Day-side fill uses body.colorHex at stop 1 instead of night #0D1321
      const finalStops = hudCtx._hudGradStops.slice(-3).map((x) => x[1]);
      assert.ok(
        !finalStops.includes('#0D1321'),
        `Canvas 2D facing Sun-lit day side must not fill night #0D1321 edge (stops=${JSON.stringify(finalStops)})`,
      );
      canvasRenderer.destroy();
    } finally {
      renderer.destroy();
    }
  });
});

test('Stage 5.2-2 Saturn ring visibility at Close-Up, unclamped clip-space, off-screen center, Two-Pass depth & catalog radii', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const tdbSplit = engine.time.createSplitEpoch(2460676.5);
    const snapshot = engine.ephemeris.getAllStatesAtEpoch(tdbSplit, { frameOrigin: 'helio' }).value;

    // 1. Check clip-space w fix inside actual shader source
    const glSrc = readFileSync(join(ROOT_DIR, 'render', 'timeflow-webgl.js'), 'utf8');
    assert.equal(glSrc.includes('max(n, zCam)'), false, 'SPHERE_VS & RING_VS must use unclamped zCam for clean near-plane clipping');

    const { hudCanvas, glCanvas, gl } = makeHudAndGlCanvases(360, 520);
    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });

    try {
      renderer.resize();
      // Saturn Close-Up in local mode
      const satMeta = engine.ephemeris.getBody('saturn');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'saturn', bodyMeta: satMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'saturn', ref: 'sun' });
      renderer.setSnapshot(snapshot);

      assert.equal(gl._stats.cullDisabled, true, 'Rings require CULL_FACE disabled for double-sided north/south viewing');
      assert.ok(gl._stats.depthPassClears >= 1, 'Close-up depth uses two-pass split clearing distant solar objects first');

      const satRingDraw = gl._stats.drawCalls.find((d) => d.ringRadii && d.isCometTail === 0 && d.depthParams?.[1] < 10);
      assert.ok(satRingDraw, 'Saturn Close-Up ring draw call executed in Pass 2 tight depth range');
      const expectedIn = satMeta.ringInnerRadius_m / satMeta.radius_m;
      const expectedOut = satMeta.ringOuterRadius_m / satMeta.radius_m;
      assert.ok(
        Math.abs(satRingDraw.ringRadii[0] - expectedIn) < 1e-4 &&
        Math.abs(satRingDraw.ringRadii[1] - expectedOut) < 1e-4,
        `Saturn rings must match exact catalog ratios (${expectedIn.toFixed(4)}..${expectedOut.toFixed(4)}), got ${satRingDraw.ringRadii}`,
      );

      const uranusMeta = engine.ephemeris.getBody('uranus');
      const uranusRingDraw = gl._stats.drawCalls.find((d) => d.ringRadii && d.isCometTail === 0 && d.depthParams?.[1] >= 10);
      if (uranusRingDraw) {
        assert.ok(
          Math.abs(uranusRingDraw.ringRadii[0] - uranusMeta.ringInnerRadius_m / uranusMeta.radius_m) < 1e-4,
          `Uranus background ring uses exact catalog ratio (${(uranusMeta.ringInnerRadius_m / uranusMeta.radius_m).toFixed(4)})`,
        );
      }

      // Verify tight near/far depth precision ratio in close-up pass (< 5000 vs old > 1e8!)
      const closePassDepth = satRingDraw.depthParams;
      assert.ok(
        closePassDepth && closePassDepth[1] / closePassDepth[0] < 5000,
        `Local ring pass farZ/nearZ ratio must stay tight (<5000), got ${closePassDepth[1] / closePassDepth[0]}`,
      );

      // Even when Saturn's center sits slightly behind camera eye while its 2.35 R rings extend ahead, projectSphereBounds keeps Saturn renderVisible!
      const cam = createCamera3D({ focusId: 'saturn', scaleMode: 'local', distance: 0.001, pitch_rad: 0.25 });
      const bCam = cam.getBasis();
      const satBound = satMeta.ringOuterRadius_m / engine.constants.AU.value;
      // Place Saturn center 0.0002 AU behind camera lens along -bCam.forward (zCam = -0.0002 < near, zCam + satBound > near)
      const behindPt = [
        bCam.eye[0] - bCam.forward[0] * 0.0002,
        bCam.eye[1] - bCam.forward[1] * 0.0002,
        bCam.eye[2] - bCam.forward[2] * 0.0002,
      ];
      const prBehind = cam.projectSphereBounds(behindPt, satBound, 360, 520, bCam);
      assert.equal(prBehind.visible, false, 'Center point behind camera');
      assert.equal(prBehind.renderVisible, true, 'Saturn with 2.35 R rings extending ahead stays renderVisible');

      // Rings also render in zoomed True 1:1 ('physical') when angular diameter >= 4px!
      gl._stats.drawCalls.length = 0;
      renderer.camera.setState({ scaleMode: 'physical', focusId: 'saturn', distance: 0.0038 });
      renderer.setOptions({ select: 'saturn' });
      renderer.setSnapshot(snapshot);
      const physRing = gl._stats.drawCalls.find((d) => d.ringRadii && d.isCometTail === 0);
      assert.ok(physRing, 'Zoomed True 1:1 Saturn (truePx >= 4) preserves rings');
    } finally {
      renderer.destroy();
    }
  });
});

test('Stage 5.2-2 Adaptive LOD, 3D Spacecraft/Comet/Asteroid geometry & close-up resolution disclosure', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    // Use 1986 Halley perihelion so Halley is well inside 6.5 AU and emits coma + tails!
    const halleySplit = engine.time.createSplitEpoch(2446470.5);
    const snapshot = engine.ephemeris.getAllStatesAtEpoch(halleySplit, { frameOrigin: 'helio' }).value;

    const craft = buildSpacecraftMesh();
    assert.ok(craft.indexCount >= 48 && craft.positions.length > 0, '3D spacecraft mesh has articulated bus, solar wings & dish');

    const { hudCanvas, glCanvas, gl } = makeHudAndGlCanvases(360, 520);
    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });

    try {
      renderer.resize();

      // Low overview sphere vs High Close-Up sphere subdivision count!
      renderer.camera.applyPreset('solar-overview');
      renderer.setOptions({ select: 'earth' });
      renderer.setSnapshot(snapshot);
      const lowIdxCount = 22 * 34 * 6;
      const highIdxCount = 44 * 66 * 6;
      const earthLow = gl._stats.drawCalls.find((d) => d.isSun === 0 && d.count === lowIdxCount);
      assert.ok(earthLow, `Overview planets use sphereLow (${lowIdxCount} indices)`);

      gl._stats.drawCalls.length = 0;
      renderer.camera.applyZoomLevel('closeup', { focusId: 'earth', bodyMeta: engine.ephemeris.getBody('earth'), viewportWidth: 360, viewportHeight: 520 });
      renderer.setSnapshot(snapshot);
      const earthHigh = gl._stats.drawCalls.find((d) => d.isSun === 0 && d.count === highIdxCount);
      assert.ok(earthHigh, `Close-Up planets upgrade to sphereHigh (${highIdxCount} indices)`);

      // Eros Asteroid Close-Up receives non-uniform triaxial shape uniform
      gl._stats.drawCalls.length = 0;
      const erosMeta = engine.ephemeris.getBody('eros');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'eros', bodyMeta: erosMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'eros' });
      renderer.setSnapshot(snapshot);
      const erosDraw = gl._stats.drawCalls.find((d) => d.shapeScale && d.shapeScale[0] > 1.3);
      assert.ok(erosDraw, `Eros asteroid must pass elongated triaxial uShapeScale (got ${erosDraw?.shapeScale})`);

      // 1986 Halley Close-Up emits coma/tail draw call
      gl._stats.drawCalls.length = 0;
      const halleyMeta = engine.ephemeris.getBody('halley');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'halley', bodyMeta: halleyMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'halley' });
      renderer.setSnapshot(snapshot);
      const comaDraw = gl._stats.drawCalls.find((d) => d.isCometTail === 1);
      assert.ok(comaDraw, 'Active Halley comet near perihelion emits 3D coma draw call');

      // ISS Close-Up draws articulated 3D spacecraft mesh!
      gl._stats.drawCalls.length = 0;
      const issMeta = engine.ephemeris.getBody('iss');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'iss', bodyMeta: issMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'iss' });
      renderer.setSnapshot(snapshot);
      const issDraw = gl._stats.drawCalls.find((d) => d.count === craft.indexCount);
      assert.ok(issDraw, `ISS Close-Up renders 3D spacecraft mesh (${craft.indexCount} indices)`);

      // Texture resolution honesty evaluator
      const texMgr = createTextureManager({ initialTier: GRAPHICS_TIERS.BALANCED });
      const satOversized = texMgr.evaluateTextureResolution('saturn', 1600);
      assert.equal(satOversized.status, 'interpolated-limit');
      assert.ok(satOversized.note.includes('without synthesizing fake features'));
      const bennuProc = texMgr.evaluateTextureResolution('bennu', 260);
      assert.equal(bennuProc.status, 'procedural-model');
    } finally {
      renderer.destroy();
    }
  });
});

test('Stage 5.2-2 v5.1.2+ version, SW precache, README & Manual parity', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50102, `Expected >= 5.1.2, got ${pkg.version}`);
  assert.ok(readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8').includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
  assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
});
