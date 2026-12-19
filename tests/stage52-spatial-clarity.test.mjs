import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createTrailBuffer } from '../core/physics/trails.js';
import { createCamera3D } from '../render/camera3d.js';
import { createCameraRig } from '../render/camera-rig.js';
import { clipSegmentToDepthRange, parseRgbaString } from '../render/webgl-lines.js';
import { projectToEdgeChevron, findWayfinderHit } from '../render/wayfinder-hud.js';
import { createPerfMonitor } from '../render/perf-monitor.js';
import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { attachTimeflowKeyboardShortcuts } from '../ui/tf-keyboard.js';
import { createTimeflowWorkerBridge } from '../ui/tf-worker-bridge.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { createToastController } from '../ui/badges.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeGLStage1Spy() {
  const calls = {
    drawArrays: [],
    drawElements: [],
    depthMaskChanges: [],
    programsDeleted: 0,
    buffersDeleted: 0,
    vaosDeleted: 0,
  };
  let activeProgram = null;
  let boundVao = null;
  return {
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    DEPTH_TEST: 0x0B71,
    CULL_FACE: 0x0B44,
    BLEND: 0x0BE2,
    LEQUAL: 0x0203,
    SRC_ALPHA: 0x0302,
    ONE: 1,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88E4,
    DYNAMIC_DRAW: 0x88E8,
    FLOAT: 0x1406,
    UNSIGNED_SHORT: 0x1403,
    POINTS: 0,
    LINES: 1,
    TRIANGLES: 4,
    TRIANGLE_STRIP: 5,
    TEXTURE_2D: 0x0DE1,
    TEXTURE0: 0x84C0,
    TEXTURE1: 0x84C1,
    TEXTURE2: 0x84C2,
    RENDERER: 0x1F01,
    VERSION: 0x1F02,
    SHADING_LANGUAGE_VERSION: 0x8B8C,
    FRAGMENT_SHADER: 0x8B30,
    VERTEX_SHADER: 0x8B31,
    HIGH_FLOAT: 0x8DF2,
    COMPILE_STATUS: 0x8B81,
    LINK_STATUS: 0x8B82,
    viewport() {},
    clearColor() {},
    clearDepth() {},
    clear() {},
    enable() {},
    disable() {},
    depthFunc() {},
    depthMask(flag) { calls.depthMaskChanges.push(Boolean(flag)); },
    blendFunc() {},
    createShader: () => ({}),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader() {},
    createProgram: () => ({ id: Math.random() }),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram() { calls.programsDeleted += 1; },
    useProgram(p) { activeProgram = p; },
    getAttribLocation: (_p, name) => name.length % 7,
    getUniformLocation: (_p, name) => ({ name }),
    createBuffer: () => ({}),
    deleteBuffer() { calls.buffersDeleted += 1; },
    bindBuffer() {},
    bufferData() {},
    enableVertexAttribArray() {},
    disableVertexAttribArray() {},
    vertexAttribPointer() {},
    uniform1i() {},
    uniform1f() {},
    uniform2f() {},
    uniform3f() {},
    uniform4f() {},
    uniform3fv() {},
    uniformMatrix3fv() {},
    activeTexture() {},
    bindTexture() {},
    createTexture: () => ({}),
    deleteTexture() {},
    pixelStorei() {},
    texParameteri() {},
    texImage2D() {},
    generateMipmap() {},
    getExtension: () => null,
    getParameter: (p) => (p === 0x1F01 ? 'Adreno (TM) Mock GPU' : 'WebGL 2.0 Mock'),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    createVertexArray: () => ({}),
    bindVertexArray(v) { boundVao = v; },
    deleteVertexArray() { calls.vaosDeleted += 1; },
    drawArrays(mode, first, count) {
      calls.drawArrays.push({ mode, first, count, boundVao, prog: activeProgram });
    },
    drawElements(mode, count) {
      calls.drawElements.push({ mode, count, prog: activeProgram });
    },
    _calls: calls,
  };
}

test('Stage 5.3-1 Trails: reversing time unwinds turnaround samples without double-back overlap', () => {
  const trails = createTrailBuffer(32);
  const au = 1.495978707e11;
  // Move forward jd = 100..104
  for (let i = 0; i < 5; i += 1) {
    trails.pushPoint('earth', [(1 + i * 0.1) * au, 0, 0], 2461000 + i, 0);
  }
  assert.equal(trails.getOrderedPointsAU('earth', au).length, 5);

  // Reverse direction to jd = 2461002.5 -> samples > 2461002.5 must be unwound cleanly
  trails.pushPoint('earth', [1.25 * au, 0, 0], 2461002.5, 0);
  let pts = trails.getOrderedPointsAU('earth', au);
  assert.equal(pts.length, 4, `Expected [1.0, 1.1, 1.2, 1.25], got ${pts.map((p) => p[0].toFixed(2))}`);
  assert.ok(Math.abs(pts[3][0] - 1.25) < 1e-6);

  // Continue monotonic backward steps -> extends backward cleanly without self-clearing valid reverse leg
  trails.pushPoint('earth', [1.15 * au, 0, 0], 2461001.5, 0);
  trails.pushPoint('earth', [1.05 * au, 0, 0], 2461000.5, 0);
  pts = trails.getOrderedPointsAU('earth', au);
  assert.equal(pts.length, 6);
  assert.ok(Math.abs(pts[5][0] - 1.05) < 1e-6);
});

test('Stage 5.3-2 CameraRig: continuous Float64 world cruise with parabolic pull-out arch & skip/cancel', () => {
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const auM = engine.constants.AU.value;
  const split = engine.time.createSplitEpoch(2460676.5);
  const snapshot = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

  const cam = createCamera3D({ focusId: 'earth', scaleMode: 'local', distance: 0.00025 });
  const rig = createCameraRig(cam, { auM });

  const earthAU = snapshot.bodies.earth.rVec.map((v) => v / auM);
  const saturnAU = snapshot.bodies.saturn.rVec.map((v) => v / auM);
  const saturnMeta = engine.ephemeris.getBody('saturn');

  const res = rig.startCruise({
    presetId: 'closeup-selected',
    opts: { focusId: 'saturn', bodyMeta: saturnMeta },
    snapshot,
    nowMs: 1000,
  });
  assert.equal(res.started, true);
  assert.ok(res.travelAU > 5, `Expected multi-AU cruise travel, got ${res.travelAU}`);
  assert.equal(cam.state.focusId, 'saturn', 'Logical focusId updates for selectors immediately');

  // At t=0: anchor stays continuously at Earth (zero coordinate jump at start!)
  const a0 = rig.getEffectiveAnchorAU(snapshot);
  assert.ok(Math.hypot(a0[0] - earthAU[0], a0[1] - earthAU[1], a0[2] - earthAU[2]) < 1e-6);

  // Midpoint: pulls outward along logarithmic arch and halfway across Solar System
  const midMs = 1000 + res.durationMs * 0.5;
  rig.stepCruise(midMs, snapshot);
  const aMid = rig.getEffectiveAnchorAU(snapshot);
  const distToEarth = Math.hypot(aMid[0] - earthAU[0], aMid[1] - earthAU[1], aMid[2] - earthAU[2]);
  const distToSaturn = Math.hypot(aMid[0] - saturnAU[0], aMid[1] - saturnAU[1], aMid[2] - saturnAU[2]);
  assert.ok(Math.abs(distToEarth - distToSaturn) < 0.05, 'Midpoint sits midway between Earth and Saturn');
  assert.ok(cam.state.distance > 0.25, `Expected parabolic cruise pull-out arch > 0.25 AU, got ${cam.state.distance}`);

  // Arrival: settles smoothly onto Saturn
  rig.stepCruise(1000 + res.durationMs + 50, snapshot);
  assert.equal(rig.isCruising(), false);
  const aEnd = rig.getEffectiveAnchorAU(snapshot);
  assert.ok(Math.hypot(aEnd[0] - saturnAU[0], aEnd[1] - saturnAU[1], aEnd[2] - saturnAU[2]) < 1e-6);

  // Skip & Cancel behave cleanly
  rig.startCruise({ presetId: 'solar-overview', opts: { focusId: 'sun' }, snapshot, nowMs: 5000 });
  assert.equal(rig.isCruising(), true);
  rig.cancelCruise();
  assert.equal(rig.isCruising(), false);
  rig.startCruise({ presetId: 'solar-overview', opts: { focusId: 'sun' }, snapshot, nowMs: 6000 });
  rig.skipCruise(snapshot);
  assert.equal(rig.isCruising(), false);
  assert.equal(cam.state.focusId, 'sun');
});

test('Stage 5.3-3 WebGL World-Lines Batcher & Hybrid Pipeline: depth-tested 3D orbits & HUD non-occlusion', async () => {
  const seg = clipSegmentToDepthRange(0, 0, 0, 0, 0, 10, [0, 0, 0], [0, 0, 1], 2, 6);
  assert.ok(seg && Math.abs(seg[2] - 2) < 1e-9 && Math.abs(seg[5] - 6) < 1e-9);
  assert.equal(clipSegmentToDepthRange(0, 0, 8, 0, 0, 10, [0, 0, 0], [0, 0, 1], 2, 6), null);
  const cParsed = parseRgbaString('rgba(45, 212, 191, 0.5)');
  assert.ok(Math.abs(cParsed[1] - 212 / 255) < 1e-3 && Math.abs(cParsed[3] - 0.5) < 1e-6);

  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const split = engine.time.createSplitEpoch(2460676.5);
  const snapshot = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

  await withMockDom({}, () => {
    const wrap = document.createElement('div');
    const glCanvas = document.createElement('canvas');
    const hudCanvas = document.createElement('canvas');
    wrap.appendChild(glCanvas);
    wrap.appendChild(hudCanvas);

    let hudStrokeCount = 0;
    const hudCtx = hudCanvas.getContext('2d');
    hudCtx.drawImage = () => {};
    hudCtx.stroke = () => { hudStrokeCount += 1; };
    hudCanvas.getContext = () => hudCtx;

    const glSpy = makeGLStage1Spy();
    glCanvas.getContext = (type) => (type === 'webgl2' ? glSpy : null);

    const hybrid = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });
    assert.equal(hybrid.getDiagnostics().webglWorldLines, true);
    hybrid.resize();
    hybrid.setSnapshot(snapshot);

    // GL draws extruded ribbon TRIANGLES for depth-tested orbits/grids/beams while HUD Canvas skips 2D orbit paths
    const ribbonDraws = glSpy._calls.drawArrays.filter((d) => d.mode === glSpy.TRIANGLES && d.count > 0);
    assert.ok(ribbonDraws.length >= 1, 'Expected WebGL depth-tested ribbon TRIANGLES draw calls');
    assert.ok(hybrid.getDiagnostics().perf.lineStats.segmentsDrawn > 50, 'Expected orbit + grid segments rendered via WebGL');

    // In WebGL HUD mode with orbits ON and labels OFF/reticles only, Canvas 2D strokes remain minimal (reticles only, zero ~300+ orbit strokes)
    const strokesInWebGLMode = hudStrokeCount;
    hybrid.setTier(GRAPHICS_TIERS.PERFORMANCE);
    hudStrokeCount = 0;
    hybrid.draw();
    assert.ok(hudStrokeCount > strokesInWebGLMode + 10, `Canvas 2D fallback must draw orbits (${hudStrokeCount}) vs WebGL HUD (${strokesInWebGLMode})`);

    hybrid.destroy();
    assert.ok(glSpy._calls.programsDeleted >= 6, 'WebGL dispose frees base + ribbon programs cleanly');
  });
});

test('Stage 5.3-4 Wayfinder & PerfMonitor: edge chevron clamping, behind-camera direction & Auto-DPR thermal brake', () => {
  const basis = {
    right: [1, 0, 0],
    up: [0, 1, 0],
    forward: [0, 0, 1],
  };
  const camPos = [0, 0, 0];
  // On screen -> null
  assert.equal(projectToEdgeChevron({ scenePos: [0, 0, 10], camPos, basis, focalPx: 300, width: 360, height: 520 }), null);
  // Far right off-screen -> clamped to right border
  const rightEdge = projectToEdgeChevron({ scenePos: [20, 0, 5], camPos, basis, focalPx: 300, width: 360, height: 520 });
  assert.ok(rightEdge && rightEdge.x > 300 && rightEdge.behindCamera === false);
  // Behind camera -> behindCamera true & edge chevron projected cleanly
  const behind = projectToEdgeChevron({ scenePos: [-5, 2, -10], camPos, basis, focalPx: 300, width: 360, height: 520 });
  assert.ok(behind && behind.behindCamera === true);
  assert.ok(findWayfinderHit([{ id: 'saturn', x: behind.x, y: behind.y, radius: 22 }], behind.x + 5, behind.y - 4)?.id === 'saturn');

  const pm = createPerfMonitor({ windowSize: 60 });
  pm.setEnabled(true);
  // Simulate 26 slow playback frames (34 ms each) -> auto-DPR throttles down
  let t = 1000;
  pm.recordFrame(t, { isActivePlayback: true });
  for (let i = 0; i < 26; i += 1) {
    t += 34;
    pm.recordFrame(t, { isActivePlayback: true });
  }
  const throttled = pm.getSnapshot();
  assert.equal(throttled.adaptiveDprThrottled, true);
  assert.ok(pm.computeEffectiveDpr(2.0, 2.0) < 2.0, `Expected reduced DPR, got ${pm.computeEffectiveDpr(2.0, 2.0)}`);

  // Simulate 92 fast frames (12 ms each) -> recovers DPR smoothly
  for (let i = 0; i < 95; i += 1) {
    t += 12;
    pm.recordFrame(t, { isActivePlayback: true });
  }
  assert.ok(pm.computeEffectiveDpr(2.0, 2.0) > throttled.effectiveDpr);
});

test('Stage 5.3-5 Keyboard Adapter, Worker Bridge & End-to-End TIMEFLOW Stage 1 UI Integration (v5.3.0 parity)', async () => {
  // 1. Standalone keyboard input guard & callback routing
  const docListeners = new Map();
  let mockDialogOpen = false;
  const mockDoc = {
    addEventListener(t, fn) { docListeners.set(t, fn); },
    removeEventListener(t) { docListeners.delete(t); },
    querySelector: (sel) => (sel === 'dialog[open]' && mockDialogOpen ? {} : null),
  };
  let toggledPlay = 0;
  let orbited = 0;
  const kb = attachTimeflowKeyboardShortcuts({
    hostDoc: mockDoc,
    onTogglePlay: () => { toggledPlay += 1; },
    onOrbit: () => { orbited += 1; },
  });
  docListeners.get('keydown')({ key: ' ', target: { tagName: 'DIV' } });
  docListeners.get('keydown')({ key: 'd', target: { tagName: 'BODY' } });
  docListeners.get('keydown')({ key: ' ', target: { tagName: 'INPUT' } }); // must ignore typing
  mockDialogOpen = true;
  docListeners.get('keydown')({ key: 'd', target: { tagName: 'BODY' } }); // must ignore when dialog open
  assert.equal(toggledPlay, 1);
  assert.equal(orbited, 1);
  kb.destroy();

  // 2. Worker bridge standalone verification
  const bridge = createTimeflowWorkerBridge({
    nbody: { exportStateMirror: () => ({ splitEpoch: { jdInt: 2460676, dayFrac: 0 }, jdTdb: 2460676 }) },
    constants: { G: { value: 6.6743e-11 }, c: { value: 299792458 }, AU: { value: 149597870700 }, day_s: { value: 86400 }, R_sun: { value: 695700000 } },
    getFrameOrigin: () => 'helio',
  });
  assert.equal(bridge.postStep(100), false); // cleanly inactive when no active worker

  // 3. Full mounted TIMEFLOW Stage 1 integration in mock-dom
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      if (kind === 'webgl2') return makeGLStage1Spy();
      return null;
    };

    try {
      const data = loadDataBundleFromDisk();
      const engine = createRelativEngine(data);
      const panel = document.createElement('section');
      document.body.appendChild(panel);
      const toast = createToastController(document.getElementById('toast') ?? document.createElement('div'));

      const view = mountTimeflowView(panel, { engine, inspector: { makeBadgeButton: () => document.createElement('button') }, toast });
      view.onShow();

      const wfBtn = panel.querySelector('#tf-tog-wayfinder');
      const perfBtn = panel.querySelector('#tf-tog-perf');
      assert.ok(wfBtn && perfBtn, 'Wayfinder and Perf HUD toggles must exist');
      assert.equal(view.getRendererDiagnostics().webglWorldLines, true);

      perfBtn.click();
      assert.equal(view.getPerfSnapshot().enabled, true);
      wfBtn.click();
      wfBtn.click();

      // Keyboard shortcut N cycles forward (earth -> mars) and P cycles back (mars -> earth)
      document.dispatchEvent({ type: 'keydown', key: 'n', target: document.body });
      assert.equal(view.getCameraState().focusId, 'mars');
      document.dispatchEvent({ type: 'keydown', key: 'p', target: document.body });
      assert.equal(view.getCameraState().focusId, 'earth');

      view.destroy();
    } finally {
      MockElement.prototype.getContext = origGetCtx;
    }
  });

  // 4. Release parity check (>= v5.3.0 / versionCode 50300)
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 50300);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`'relativmap-v${pkg.version}-release'`));
  for (const mod of [
    './render/camera-rig.js',
    './render/webgl-lines.js',
    './render/wayfinder-hud.js',
    './render/perf-monitor.js',
    './ui/tf-worker-bridge.js',
    './ui/tf-keyboard.js',
  ]) {
    assert.ok(sw.includes(mod), `sw.js PRECACHE_ASSETS missing ${mod}`);
    assert.ok(fs.existsSync(path.join(ROOT, mod.slice(2))), `Missing module file on disk: ${mod}`);
  }
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(idx.includes(`v${pkg.version}`));
  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Depth-Tested 3D Orbits') && manualText.includes('Continuous World-Space Cruise'));
});
