import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createStarfieldCatalog, equatorialToEclipticDir } from '../render/starfield.js';
import {
  buildSphereMesh,
  buildRingDiscMesh,
  createTimeflowHybridRenderer,
  GRAPHICS_TIERS,
} from '../render/timeflow-webgl.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function createMemAdapter() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createMockWebGLContext({ webgl2 = true } = {}) {
  let nextId = 1;
  const stats = {
    programsCreated: 0,
    programsDeleted: 0,
    buffersCreated: 0,
    buffersDeleted: 0,
    vaosCreated: 0,
    vaosDeleted: 0,
    drawArraysCalls: 0,
    drawElementsCalls: 0,
    pointDrawsTotal: 0,
  };
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    UNSIGNED_SHORT: 0x1403,
    TRIANGLES: 0x0004,
    TRIANGLE_STRIP: 0x0005,
    POINTS: 0x0000,
    LINES: 0x0001,
    DEPTH_TEST: 0x0b71,
    LEQUAL: 0x0203,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE: 1,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE2: 0x84c2,
    viewport() {},
    clearColor() {},
    clearDepth() {},
    clear() {},
    enable() {},
    disable() {},
    depthFunc() {},
    depthMask() {},
    blendFunc() {},
    createShader: () => ({ id: nextId++ }),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader() {},
    createProgram: () => {
      stats.programsCreated += 1;
      return { id: nextId++ };
    },
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram() {
      stats.programsDeleted += 1;
    },
    useProgram() {},
    getAttribLocation: (_p, name) => name.length % 7,
    getUniformLocation: (_p, name) => ({ name }),
    createBuffer: () => {
      stats.buffersCreated += 1;
      return { id: nextId++ };
    },
    deleteBuffer() {
      stats.buffersDeleted += 1;
    },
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
    drawArrays(mode, _first, count) {
      stats.drawArraysCalls += 1;
      if (mode === gl.POINTS) stats.pointDrawsTotal += count;
    },
    drawElements() {
      stats.drawElementsCalls += 1;
    },
    _stats: stats,
  };
  if (webgl2) {
    gl.createVertexArray = () => {
      stats.vaosCreated += 1;
      return { id: nextId++ };
    };
    gl.bindVertexArray = () => {};
    gl.deleteVertexArray = () => {
      stats.vaosDeleted += 1;
    };
  }
  return gl;
}

test('Stage 5.1-3 Starfield (2,636 spectral stars, J2000 Ecliptic rotation) & Sphere/Ring UV meshes', () => {
  const sky = createStarfieldCatalog();
  assert.ok(sky.starCount >= 2600, `Expected >= 2600 stars, got ${sky.starCount}`);
  assert.equal(sky.brightStars.length, 36);
  assert.equal(sky.dirs.length, sky.starCount * 3);
  assert.equal(sky.colors.length, sky.starCount * 3);
  assert.equal(sky.milkyWayBandCount, 420);
  assert.ok(sky.constellations.length >= 6);

  // Verify Polaris ICRS -> Ecliptic J2000 unit vector matches cos(23.44 deg) Z ~ 0.917
  const pol = sky.brightStars.find((s) => s.id === 'polaris');
  assert.ok(pol);
  assert.ok(Math.abs(Math.hypot(...pol.dir) - 1) < 1e-6);
  assert.ok(pol.dir[2] > 0.9 && pol.dir[2] < 0.94, `Expected Polaris Ecliptic Z ~ 0.917, got ${pol.dir[2]}`);

  const vec = equatorialToEclipticDir(0, 0); // Vernal Equinox -> exact +X Ecliptic axis
  assert.ok(Math.abs(vec[0] - 1) < 1e-12 && Math.abs(vec[1]) < 1e-12 && Math.abs(vec[2]) < 1e-12);

  // Verify sphere & ring UV geometry
  const sphere = buildSphereMesh(24, 36);
  assert.equal(sphere.normals.length, 25 * 37 * 3);
  assert.equal(sphere.uvs[0], 0);
  assert.equal(sphere.uvs[1], 0); // North pole v=0
  assert.ok(Math.abs(sphere.normals[2] - 1) < 1e-6); // +Z north pole normal
  const lastUIdx = sphere.uvs.length - 1;
  assert.equal(sphere.uvs[lastUIdx], 1); // South pole v=1
  const maxVertIdx = (sphere.positions.length / 3) - 1;
  for (let i = 0; i < sphere.indices.length; i += 1) {
    assert.ok(sphere.indices[i] <= maxVertIdx);
  }

  const ring = buildRingDiscMesh(1.24, 2.35, 64);
  assert.equal(ring.indexCount, 64 * 6);
  assert.ok(Math.abs(ring.positions[0] - 1.24) < 1e-5);
  assert.ok(Math.abs(ring.positions[3] - 2.35) < 1e-5);
});

test('Stage 5.1-3 Hybrid Renderer: WebGL2, WebGL1 fallback, context-lost/restored recovery, tier swap & disposal', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const epSnap = engine.ephemeris.getAllStatesAtEpoch({ jdInt: 2461000, dayFrac: 0.5 }, { frameOrigin: 'helio' }).value;

  await withMockDom({}, () => {
    const wrap = document.createElement('div');
    const glCanvas = document.createElement('canvas');
    const hudCanvas = document.createElement('canvas');
    wrap.appendChild(glCanvas);
    wrap.appendChild(hudCanvas);

    const hudCtx = hudCanvas.getContext('2d');
    hudCtx.drawImage = () => {};
    hudCanvas.getContext = () => hudCtx;

    let glMode = 'webgl2';
    const mockGl2 = createMockWebGLContext({ webgl2: true });
    const mockGl1 = createMockWebGLContext({ webgl2: false });
    glCanvas.getContext = (type) => {
      if (glMode === 'none') return null;
      if (type === 'webgl2' && glMode === 'webgl2') return mockGl2;
      if ((type === 'webgl' || type === 'experimental-webgl') && glMode === 'webgl1') return mockGl1;
      return null;
    };

    const statusLog = [];
    const hybrid = createTimeflowHybridRenderer(
      { glCanvas, overlayCanvas: hudCanvas },
      engine,
      {
        initialTier: GRAPHICS_TIERS.BALANCED,
        constellations: true,
        onRendererStatus: (st) => statusLog.push(st),
      },
    );

    assert.equal(hybrid.getDiagnostics().api, 'webgl2');
    hybrid.resize();
    hybrid.setSnapshot(epSnap);

    // WebGL2 must render Milky Way + 2636 stars + celestial spheres + Saturn rings
    assert.ok(mockGl2._stats.drawArraysCalls >= 3);
    assert.ok(mockGl2._stats.pointDrawsTotal >= 2636);
    assert.ok(mockGl2._stats.drawElementsCalls > 5);

    // Composite export canvas works smoothly without throwing
    const expCanvas = hybrid.getExportCanvas();
    assert.ok(expCanvas);

    // Context-lost cleanly transitions to Canvas 2D fallback without losing app stability
    let prevented = false;
    glCanvas.dispatchEvent({
      type: 'webglcontextlost',
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true);
    assert.equal(hybrid.getDiagnostics().contextLost, true);
    assert.equal(hybrid.getDiagnostics().api, 'canvas2d');
    assert.ok(mockGl2._stats.programsDeleted >= 5);
    assert.ok(mockGl2._stats.buffersDeleted >= 15);
    assert.ok(mockGl2._stats.vaosDeleted >= 1);

    // Subsequent draw while lost operates cleanly in Canvas 2D mode
    hybrid.draw();

    // Context-restored reinitializes GPU programs and restores WebGL2
    glCanvas.dispatchEvent({ type: 'webglcontextrestored' });
    assert.equal(hybrid.getDiagnostics().contextLost, false);
    assert.equal(hybrid.getDiagnostics().api, 'webgl2');

    // Performance tier drops down to standalone Canvas 2D cleanly; switching back restores WebGL2
    hybrid.setTier(GRAPHICS_TIERS.PERFORMANCE);
    assert.equal(hybrid.getDiagnostics().api, 'canvas2d');
    hybrid.setTier(GRAPHICS_TIERS.HIGH);
    assert.equal(hybrid.getDiagnostics().api, 'webgl2');
    hybrid.destroy();

    // Verify WebGL1 GPU path (no createVertexArray) also works cleanly
    glMode = 'webgl1';
    const glCanvas1 = document.createElement('canvas');
    const hudCanvas1 = document.createElement('canvas');
    wrap.appendChild(glCanvas1);
    wrap.appendChild(hudCanvas1);
    glCanvas1.getContext = (type) => (type === 'webgl' ? mockGl1 : null);
    const hybrid1 = createTimeflowHybridRenderer({ glCanvas: glCanvas1, overlayCanvas: hudCanvas1 }, engine);
    assert.equal(hybrid1.getDiagnostics().api, 'webgl1');
    hybrid1.resize();
    hybrid1.setSnapshot(epSnap);
    assert.ok(mockGl1._stats.drawElementsCalls > 5);
    assert.equal(mockGl1._stats.vaosCreated, 0);
    hybrid1.destroy();
  });
});

test('Stage 5.1-3 UI integration: Graphics Tier persistence, Constellations toggle & Adaptive 30fps LIVE throttling', async () => {
  const storageAdapter = createMemAdapter();
  let wallMs = Date.UTC(2026, 11, 19, 10, 0, 0);
  let perfMs = 1000;
  const mockGl2 = createMockWebGLContext({ webgl2: true });

  await withMockDom({}, () => {
    const origProtoGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function getContextHook(type) {
      if (type === 'webgl2') return mockGl2;
      return origProtoGetCtx.call(this, type);
    };

    const rafQueue = [];
    const origRaf = globalThis.requestAnimationFrame;
    const origMatchMedia = window.matchMedia;
    // Simulate active high-refresh mobile screen (prefersReducedMotion: false) to test 30fps live cap
    window.matchMedia = () => ({ matches: false });
    globalThis.requestAnimationFrame = (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    };

    try {
      const engine = createRelativEngine(loadDataBundleFromDisk(), { initialWallMs: wallMs, storageAdapter });
      const toast = createToastController(document.createElement('div'));
      const dlg = document.createElement('dialog');
      const title = document.createElement('h2');
      const body = document.createElement('div');
      const closeBtn = document.createElement('button');
      const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

      const tfEl = document.createElement('section');
      document.body.appendChild(tfEl);
      const view = mountTimeflowView(tfEl, {
        engine,
        inspector,
        toast,
        exportDialog: null,
        storageAdapter,
        clockOptions: { getWallMs: () => wallMs, getPerfMs: () => perfMs },
      });
      view.onShow();

      assert.equal(view.getRendererDiagnostics().api, 'webgl2');
      assert.equal(tfEl.querySelector('#tf-renderer-pill').textContent, 'WEBGL2');

      // Pump rAF at 120 Hz (8 ms steps) while in LIVE 1x mode -> adaptive 30 fps limiter skips sub-33ms ticks
      for (let i = 0; i < 6; i += 1) {
        const cb = rafQueue.shift();
        assert.ok(cb);
        perfMs += 8;
        wallMs += 8;
        cb(perfMs);
      }
      const stats1 = view.getLoopStats();
      assert.ok(stats1.liveThrottledFrames >= 3, `Expected LIVE 30fps throttle to skip 8ms ticks, got ${stats1.liveThrottledFrames}`);

      // Toggle constellations & switch Graphics Tier to High Quality -> persisted cleanly
      tfEl.querySelector('#tf-tog-constellations').click();
      const tierEl = tfEl.querySelector('#tf-gfx-tier');
      tierEl.value = GRAPHICS_TIERS.HIGH;
      tierEl.dispatchEvent({ type: 'change', target: tierEl });
      assert.equal(view.getRendererDiagnostics().tier, GRAPHICS_TIERS.HIGH);

      // Switch to Performance (Canvas 2D) -> cleanly drops to canvas2d
      tierEl.value = GRAPHICS_TIERS.PERFORMANCE;
      tierEl.dispatchEvent({ type: 'change', target: tierEl });
      assert.equal(view.getRendererDiagnostics().api, 'canvas2d');
      assert.equal(tfEl.querySelector('#tf-renderer-pill').textContent, 'CANVAS2D');

      view.destroy();

      // Remount verifies persisted tier ('performance') & constellations cleanly restored
      const tfEl2 = document.createElement('section');
      document.body.appendChild(tfEl2);
      const view2 = mountTimeflowView(tfEl2, {
        engine: createRelativEngine(loadDataBundleFromDisk(), { initialWallMs: wallMs, storageAdapter }),
        inspector,
        toast,
        exportDialog: null,
        storageAdapter,
        clockOptions: { getWallMs: () => wallMs, getPerfMs: () => perfMs },
      });
      assert.equal(view2.getRendererDiagnostics().tier, GRAPHICS_TIERS.PERFORMANCE);
      assert.equal(tfEl2.querySelector('#tf-gfx-tier').value, GRAPHICS_TIERS.PERFORMANCE);
      view2.destroy();
    } finally {
      MockElement.prototype.getContext = origProtoGetCtx;
      globalThis.requestAnimationFrame = origRaf;
      window.matchMedia = origMatchMedia;
    }
  });
});

test('Stage 5.1-3 v5.0.3 cross-file version, scoped WebGL guard, sw.js precache & User Manual parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50003, `Expected >= 5.0.3, got ${pkg.version}`);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
  assert.ok(sw.includes("'./render/starfield.js'"));
  assert.ok(sw.includes("'./render/timeflow-webgl.js'"));

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const text = JSON.stringify(tfChapter);
  assert.ok(text.includes('WebGL 2/1'));
  assert.ok(text.includes('webglcontextlost'));
  assert.ok(text.includes('2,636'));
  assert.ok(text.includes('30 fps'));
});
