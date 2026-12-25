import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GRAPHICS_TIERS,
  TIER_PROFILES,
  VISUAL_RELATION_TYPES,
  computeOrbitBasis,
  projectPoint3D,
  pickUnitSphereRay,
  createOrbitCameraController,
  createUnifiedPointerController,
  createVisualTierManager,
  createVisualSceneHost,
  createVisualAnnotationOverlay,
  normalizeVisualObjectMeta,
} from '../render/visual-engine.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMockWebGLContext(lost = false) {
  const deleted = { programs: 0, buffers: 0, textures: 0 };
  return {
    deleted,
    _lost: lost,
    isContextLost: () => lost,
    viewport() {},
    createProgram: () => ({ id: 'prog' }),
    createBuffer: () => ({ id: 'buf' }),
    createTexture: () => ({ id: 'tex' }),
    deleteProgram() { deleted.programs += 1; },
    deleteBuffer() { deleted.buffers += 1; },
    deleteTexture() { deleted.textures += 1; },
  };
}

test('Stage 1 Visual Engine: exact ray-sphere inverse picking & damped 3D orbit camera transitions', () => {
  const cam = createOrbitCameraController({ lonDeg: 86.18, latDeg: 22.8, zoom: 1.2 });
  const basis = cam.getBasis();

  // Project a 3D surface point at (lon=86.18, lat=22.8) and ray-pick that exact screen coordinate back!
  const latRad = (22.8 * Math.PI) / 180;
  const lonRad = (86.18 * Math.PI) / 180;
  const surfacePt = [Math.cos(latRad) * Math.cos(lonRad), Math.cos(latRad) * Math.sin(lonRad), Math.sin(latRad)];
  const proj = projectPoint3D(surfacePt, { basis, width: 360, height: 220, fovDeg: 42 });
  assert.ok(proj, 'Center surface point must project visibly');

  const picked = pickUnitSphereRay({
    px: proj.x,
    py: proj.y,
    width: 360,
    height: 220,
    fovDeg: 42,
    lonDeg: 86.18,
    latDeg: 22.8,
    distance: cam.getState().distance,
  });
  assert.ok(picked, 'Ray pick on center pixel must hit unit sphere');
  assert.ok(Math.abs(picked.lat - 22.8) < 1e-6);
  assert.ok(Math.abs(picked.lon - 86.18) < 1e-6);

  // Corner miss returns null
  const miss = pickUnitSphereRay({
    px: 2,
    py: 2,
    width: 360,
    height: 220,
    fovDeg: 42,
    lonDeg: 0,
    latDeg: 0,
    distance: 3.1,
  });
  assert.equal(miss, null, 'Off-limb sky pixel must return null');

  // Smooth camera transition & preset
  assert.equal(cam.focusOn(-74.0, 40.7, 2.0), true);
  for (let i = 0; i < 60; i += 1) cam.step(0.05);
  assert.ok(Math.abs(cam.getState().lonDeg - (-74.0)) < 0.5);
  assert.ok(Math.abs(cam.getState().latDeg - 40.7) < 0.5);
  assert.ok(Math.abs(cam.getState().zoom - 2.0) < 0.05);
  cam.reset({ instant: true });
  assert.ok(Math.abs(cam.getState().lonDeg - 86.18) < 1e-6);
});

test('Stage 1 Visual Engine: unified single-finger tap/drag, two-finger pinch zoom & zero phantom taps', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const el = document.createElement('canvas');
    const events = [];
    const ctrl = createUnifiedPointerController(el, {
      tapSlopPx: 10,
      onTap: (pt) => events.push({ kind: 'tap', ...pt }),
      onDrag: (d) => events.push({ kind: 'drag', ...d }),
      onPinch: (p) => events.push({ kind: 'pinch', ...p }),
      onWheel: (w) => events.push({ kind: 'wheel', ...w }),
    });

    // 1. Tap within slop (< 10px)
    el.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 100, clientY: 100 });
    el.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 102, clientY: 101 });
    el.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 102, clientY: 101 });
    assert.equal(events.filter((e) => e.kind === 'tap').length, 1);

    // 2. Single-finger drag (> 10px) suppresses tap
    el.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: 100, clientY: 100 });
    el.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: 140, clientY: 115 });
    el.dispatchEvent({ type: 'pointerup', pointerId: 2, clientX: 140, clientY: 115 });
    assert.equal(events.filter((e) => e.kind === 'tap').length, 1);
    assert.equal(events.filter((e) => e.kind === 'drag').length, 1);

    // 3. Two-finger pinch zoom emits scaleFactor > 1 and zero tap on lift
    el.dispatchEvent({ type: 'pointerdown', pointerId: 10, clientX: 100, clientY: 120 });
    el.dispatchEvent({ type: 'pointerdown', pointerId: 11, clientX: 160, clientY: 120 });
    el.dispatchEvent({ type: 'pointermove', pointerId: 11, clientX: 220, clientY: 120 });
    el.dispatchEvent({ type: 'pointerup', pointerId: 11, clientX: 220, clientY: 120 });
    el.dispatchEvent({ type: 'pointerup', pointerId: 10, clientX: 100, clientY: 120 });
    const pinches = events.filter((e) => e.kind === 'pinch');
    assert.equal(pinches.length, 1);
    assert.equal(pinches[0].scaleFactor, 2.0);
    assert.equal(events.filter((e) => e.kind === 'tap').length, 1);

    ctrl.destroy();
  });
});

test('Stage 1 Visual Engine: GL lifecycle, context-loss recovery, Canvas 2D fallback & Tier invariance', async () => {
  const mem = new Map();
  const storageAdapter = {
    get: (k) => mem.get(k) ?? null,
    set: (k, v) => mem.set(k, v),
  };
  const tierMgr = createVisualTierManager({ initialTier: GRAPHICS_TIERS.BALANCED, storageAdapter });
  assert.equal(TIER_PROFILES[GRAPHICS_TIERS.PERFORMANCE].precisionPreserved, true);

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const wrap = document.createElement('div');
    wrap.getBoundingClientRect = () => ({ width: 380, height: 240 });
    const glCanvas = document.createElement('canvas');
    wrap.appendChild(glCanvas);

    let mockGl = makeMockWebGLContext(false);
    glCanvas.getContext = (type) => (type === 'webgl2' ? mockGl : null);

    let glRenderCount = 0;
    let fallbackRenderCount = 0;
    let lastStatus = null;

    const host = createVisualSceneHost(glCanvas, {
      tierManager: tierMgr,
      onInitGL: (gl, { registry }) => {
        registry.trackProgram(gl.createProgram());
        registry.trackBuffer(gl.createBuffer());
        registry.trackTexture(gl.createTexture());
        return true;
      },
      onRenderGL: () => { glRenderCount += 1; },
      onRender2D: ({ webglActive }) => { if (!webglActive) fallbackRenderCount += 1; },
      onContextStatusChange: (s) => { lastStatus = s; },
    });

    assert.equal(lastStatus.api, 'webgl2');
    host.resize();
    assert.equal(glRenderCount, 1);

    // WebGL context loss drops cleanly to Canvas 2D fallback and cleans GPU handles
    glCanvas.dispatchEvent({ type: 'webglcontextlost', preventDefault() {} });
    assert.equal(host.getDiagnostics().contextLost, true);
    assert.equal(host.getDiagnostics().api, 'canvas2d');
    assert.equal(mockGl.deleted.programs, 1);
    assert.equal(mockGl.deleted.buffers, 1);
    assert.equal(mockGl.deleted.textures, 1);
    assert.ok(fallbackRenderCount >= 1);

    // Restore brings WebGL2 back online cleanly
    glCanvas.dispatchEvent({ type: 'webglcontextrestored' });
    assert.equal(host.getDiagnostics().contextLost, false);
    assert.equal(host.getDiagnostics().api, 'webgl2');

    // Switching to PERFORMANCE tier switches safely to Canvas 2D without downgrading math
    tierMgr.set(GRAPHICS_TIERS.PERFORMANCE);
    assert.equal(host.getDiagnostics().api, 'canvas2d');
    assert.equal(mem.get('relativmap.visualTier.v1'), GRAPHICS_TIERS.PERFORMANCE);

    // Overlay + object metadata provenance contract
    const overlay = createVisualAnnotationOverlay(wrap);
    overlay.setStory({ title: 'WGS84 Geoid vs Ellipsoid', detail: 'Altitude changes clock rate via GM/r.', badge: 'EXACT' });
    assert.ok(overlay.el.innerHTML.includes('WGS84 Geoid vs Ellipsoid'));
    const meta = normalizeVisualObjectMeta({
      id: 'iss',
      label: 'ISS',
      category: 'spacecraft',
      relation: VISUAL_RELATION_TYPES.CALCULATION,
      dataSource: 'SGP4 / EGM96',
    });
    assert.equal(meta.relation, 'calculation');

    overlay.destroy();
    host.destroy();
    tierMgr.destroy();
  });

  // Strict offline & SW parity checks
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./render/visual-engine.js'"), 'sw.js must precache render/visual-engine.js');
  const src = fs.readFileSync(path.join(ROOT, 'render/visual-engine.js'), 'utf8');
  assert.ok(!/https?:\/\//i.test(src), 'render/visual-engine.js must stay 100% offline');
});
