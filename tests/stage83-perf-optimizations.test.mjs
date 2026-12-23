import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createTextureManager } from '../render/texture-manager.js';
import { createTimeflowHybridRenderer } from '../render/timeflow-webgl.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 1 Perf: Ephemeris LRU epoch cache returns exact cached reference and invalidates on custom bodies', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const ep = engine.time.createSplitEpoch(2460676.5);

  const first = engine.ephemeris.getAllStatesAtEpoch(ep, { frameOrigin: 'helio' });
  const second = engine.ephemeris.getAllStatesAtEpoch(ep, { frameOrigin: 'helio' });
  assert.strictEqual(first, second, 'Repeated query at identical epoch must return cached ScienceResult');

  const ssb = engine.ephemeris.getAllStatesAtEpoch(ep, { frameOrigin: 'ssb' });
  assert.notStrictEqual(first, ssb);

  engine.ephemeris.registerCustomBody({
    id: 'stage1-probe',
    name: 'Probe',
    kind: 'spacecraft',
    isArtificial: true,
    parentId: 'sun',
    gm_m3s2: 1,
    radius_m: 10,
    colorHex: '#2DD4BF',
    propagator: 'kepler-osculating',
    elements: { epochJD: 2451545.0, a_AU: 1.2, e: 0.05, i_deg: 2, Omega_deg: 10, omega_deg: 20, M0_deg: 30 },
  });
  const afterAdd = engine.ephemeris.getAllStatesAtEpoch(ep, { frameOrigin: 'helio' });
  assert.notStrictEqual(afterAdd, first);
  assert.ok(afterAdd.value.bodies['stage1-probe']);

  assert.equal(engine.ephemeris.unregisterCustomBody('stage1-probe'), true);
  const afterDel = engine.ephemeris.getAllStatesAtEpoch(ep, { frameOrigin: 'helio' });
  assert.equal(afterDel.value.bodies['stage1-probe'], undefined);
});

test('Stage 1 Perf: TextureManager reuses per-body Float32Array rotation buffers without cross-body overwrite', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const tm = createTextureManager({ webpSupportedOverride: true });
  const ep = engine.time.createSplitEpoch(2460676.5);
  const snap = engine.ephemeris.getAllStatesAtEpoch(ep).value;
  tm.setEpoch({ jdTdb: snap.jdTdb, splitEpoch: ep, snapshot: snap });

  const saturn = engine.ephemeris.getBody('saturn');
  const uranus = engine.ephemeris.getBody('uranus');

  const matSat1 = tm.getSphereMaterial(null, saturn, snap.bodies.saturn, 'balanced').rotMatrix;
  const matUra1 = tm.getSphereMaterial(null, uranus, snap.bodies.uranus, 'balanced').rotMatrix;
  assert.notStrictEqual(matSat1, matUra1, 'Saturn and Uranus must keep separate scratch rotation buffers');

  tm.setEpoch({ jdTdb: snap.jdTdb + 0.1, splitEpoch: engine.time.createSplitEpoch(2460676.6), snapshot: snap });
  const matSat2 = tm.getSphereMaterial(null, saturn, snap.bodies.saturn, 'balanced').rotMatrix;
  assert.strictEqual(matSat2, matSat1, 'Saturn must reuse its existing Float32Array across frames');
});

test('Stage 1 Perf: WebGL hybrid renderer caches uniform/attrib locations once at link time (0 lookups per frame)', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    let initDone = false;
    let uniformLookupsAfterInit = 0;
    let attribLookupsAfterInit = 0;
    const mockGl = {
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      ARRAY_BUFFER: 0x8892,
      ELEMENT_ARRAY_BUFFER: 0x8893,
      STATIC_DRAW: 0x88e4,
      COLOR_BUFFER_BIT: 0x4000,
      DEPTH_BUFFER_BIT: 0x0100,
      DEPTH_TEST: 0x0b71,
      LEQUAL: 0x0203,
      BLEND: 0x0be2,
      SRC_ALPHA: 0x0302,
      ONE: 1,
      ONE_MINUS_SRC_ALPHA: 0x0303,
      POINTS: 0,
      LINES: 1,
      TRIANGLES: 4,
      TRIANGLE_STRIP: 5,
      FLOAT: 0x1406,
      UNSIGNED_SHORT: 0x1403,
      TEXTURE_2D: 0x0de1,
      TEXTURE0: 0x84c0,
      TEXTURE1: 0x84c1,
      TEXTURE2: 0x84c2,
      createShader: () => ({}),
      shaderSource() {},
      compileShader() {},
      getShaderParameter: () => true,
      deleteShader() {},
      createProgram: () => ({}),
      attachShader() {},
      linkProgram() {},
      getProgramParameter: () => true,
      deleteProgram() {},
      createBuffer: () => ({}),
      deleteBuffer() {},
      bindBuffer() {},
      bufferData() {},
      createVertexArray: () => ({}),
      deleteVertexArray() {},
      bindVertexArray() {},
      getAttribLocation() {
        if (initDone) attribLookupsAfterInit += 1;
        return 0;
      },
      getUniformLocation() {
        if (initDone) uniformLookupsAfterInit += 1;
        return {};
      },
      viewport() {},
      clearColor() {},
      clearDepth() {},
      clear() {},
      disable() {},
      enable() {},
      depthMask() {},
      depthFunc() {},
      blendFunc() {},
      useProgram() {},
      enableVertexAttribArray() {},
      disableVertexAttribArray() {},
      vertexAttribPointer() {},
      drawArrays() {},
      drawElements() {},
      uniform1f() {},
      uniform1i() {},
      uniform2f() {},
      uniform3f() {},
      uniform3fv() {},
      uniform4f() {},
      uniformMatrix3fv() {},
      activeTexture() {},
      bindTexture() {},
    };

    const wrap = document.createElement('div');
    wrap.getBoundingClientRect = () => ({ width: 360, height: 520, left: 0, top: 0 });
    const glCanvas = document.createElement('canvas');
    const overlayCanvas = document.createElement('canvas');
    const origGetCtx = glCanvas.getContext.bind(glCanvas);
    glCanvas.getContext = (type) => (type === 'webgl2' || type === 'webgl' ? mockGl : origGetCtx(type));
    wrap.append(glCanvas, overlayCanvas);
    document.body.appendChild(wrap);

    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas }, engine, { initialTier: 'balanced' });
    initDone = true;
    const ep = engine.time.createSplitEpoch(2460676.5);
    const snap = engine.ephemeris.getAllStatesAtEpoch(ep).value;
    renderer.resize();
    renderer.setSnapshot(snap);
    renderer.draw();
    renderer.draw();

    assert.equal(uniformLookupsAfterInit, 0, 'Zero getUniformLocation calls allowed inside render frames');
    assert.equal(attribLookupsAfterInit, 0, 'Zero getAttribLocation calls allowed inside render frames');
    renderer.destroy();
  });
});

test('Stage 1 Perf: Verify deferInitialAudit skips blocking 81-benchmark run on boot and populates onShow()', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  let benchCalls = 0;
  const origRun = engine.runBenchmarks;
  const wrappedEngine = Object.freeze({
    ...engine,
    runBenchmarks() {
      benchCalls += 1;
      return origRun();
    },
  });

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, wrappedEngine.accuracy);
    const toast = createToastController(document.createElement('div'));
    const panel = document.createElement('section');
    document.body.appendChild(panel);

    const view = mountVerifyView(panel, {
      engine: wrappedEngine,
      inspector,
      toast,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
      deferInitialAudit: true,
    });
    assert.equal(benchCalls, 0, 'Cold boot with deferInitialAudit must not run 81 benchmarks synchronously');

    view.onShow();
    assert.ok(benchCalls >= 1, 'Visiting Verify tab via onShow() immediately executes benchmarks');
    assert.ok(panel.textContent.includes('85/85 benchmarks PASSED'));
    view.destroy();
  });
});
