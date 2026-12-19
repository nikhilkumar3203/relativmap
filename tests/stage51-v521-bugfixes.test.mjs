import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { createTextureManager } from '../render/texture-manager.js';
import { attachTimeflowWorker } from '../workers/timeflow-worker.js';
import { createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { serializeWorkspaceBackup } from '../core/workspace-backup.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeGLSpy({ webgl2 = true } = {}) {
  const progUniforms = new WeakMap();
  const enabledAttrs = new Set();
  const drawCalls = [];
  const texCreated = [];
  let activeProgram = null;
  let boundVao = null;

  const getUMap = (p) => {
    if (!progUniforms.has(p)) progUniforms.set(p, new Map());
    return progUniforms.get(p);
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
    clear() {},
    enable() {},
    disable() {},
    depthFunc() {},
    depthMask() {},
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
    deleteProgram() {},
    useProgram(p) { activeProgram = p; },
    getAttribLocation: (_p, name) => (name === 'aPos' ? 0 : name === 'aNormal' ? 1 : name === 'aUv' ? 2 : name.length % 5 + 3),
    getUniformLocation: (p, name) => ({ prog: p, name }),
    createBuffer: () => ({}),
    deleteBuffer() {},
    bindBuffer() {},
    bufferData() {},
    enableVertexAttribArray(idx) {
      if (!boundVao) enabledAttrs.add(idx);
    },
    disableVertexAttribArray(idx) {
      if (!boundVao) enabledAttrs.delete(idx);
    },
    vertexAttribPointer() {},
    uniform1i(loc, v) { if (loc?.prog) getUMap(loc.prog).set(loc.name, v); },
    uniform1f(loc, v) { if (loc?.prog) getUMap(loc.prog).set(loc.name, v); },
    uniform2f(loc, a, b) { if (loc?.prog) getUMap(loc.prog).set(loc.name, [a, b]); },
    uniform3f(loc, a, b, c) { if (loc?.prog) getUMap(loc.prog).set(loc.name, [a, b, c]); },
    uniform4f(loc, a, b, c, d) { if (loc?.prog) getUMap(loc.prog).set(loc.name, [a, b, c, d]); },
    uniform3fv(loc, v) { if (loc?.prog) getUMap(loc.prog).set(loc.name, Array.from(v)); },
    uniformMatrix3fv(loc, _t, v) { if (loc?.prog) getUMap(loc.prog).set(loc.name, Array.from(v)); },
    activeTexture() {},
    bindTexture() {},
    createTexture() { const t = {}; texCreated.push(t); return t; },
    deleteTexture() {},
    pixelStorei() {},
    texParameteri() {},
    texImage2D() {},
    generateMipmap() {},
    getExtension: () => null,
    drawArrays() {},
    drawElements(mode, count) {
      const u = getUMap(activeProgram);
      drawCalls.push({
        mode,
        count,
        bodyPos: u.get('uBodyPos') ? [...u.get('uBodyPos')] : null,
        baseColor: u.get('uBaseColor') ? [...u.get('uBaseColor')] : null,
        isSun: u.get('uIsSun'),
        depthParams: u.get('uDepthParams') ? [...u.get('uDepthParams')] : null,
      });
    },
    ...(webgl2 ? {
      createVertexArray: () => ({ vao: true }),
      bindVertexArray(v) { boundVao = v; },
      deleteVertexArray() {},
    } : {}),
    _spy: { drawCalls, enabledAttrs, texCreated },
  };
  return gl;
}

function makeCanvasPair(width = 360, height = 520, glOpts = { webgl2: true }) {
  const gl = makeGLSpy(glOpts);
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
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText: (s) => ({ width: String(s).length * 6 }),
    fillText() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const mk = (kind) => ({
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
    addEventListener() {},
    removeEventListener() {},
    getContext(t) {
      if (kind === 'hud' && t === '2d') { hudCtx.canvas = this; return hudCtx; }
      if (kind === 'gl' && (glOpts.webgl2 ? t === 'webgl2' : t === 'webgl')) return gl;
      return null;
    },
  });
  return { hudCanvas: mk('hud'), glCanvas: mk('gl'), gl };
}

test('v5.2.1 Bugfix 1: Stratified WebGL depth bins keep Earth unclipped from ISS & Moon close-ups + WebGL1 cleanup + tier rebuild + GLSL guards', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const split = engine.time.createSplitEpoch(2460402.0);
    const snapshot = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

    // 1. Shader safety source checks (pow lower bounds + symmetric coma glow)
    const glSrc = readFileSync(join(ROOT_DIR, 'render', 'timeflow-webgl.js'), 'utf8');
    assert.equal(glSrc.includes('pow(dayDot'), false, 'SPHERE_FS must guard pow(dayDot) against 0 base');
    assert.equal(glSrc.includes('pow(1.0 - max('), false, 'SPHERE_FS fresnel must clamp dot(N,V) <= 1.0');
    assert.equal(glSrc.includes('sin(clamp(vUv.y'), false, 'RING_FS comet coma must use symmetric radial vUv.x');

    // 2. ISS Close-Up: BOTH ISS AND Earth must render cleanly with scene depth strictly inside pass [nearZ, farZ]
    const { hudCanvas, glCanvas, gl } = makeCanvasPair(360, 520, { webgl2: true });
    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });
    try {
      renderer.resize();
      renderer.camera.applyZoomLevel('closeup', {
        focusId: 'iss',
        bodyMeta: engine.ephemeris.getBody('iss'),
        viewportWidth: 360,
        viewportHeight: 520,
      });
      renderer.setOptions({ select: 'iss', ref: 'earth' });
      renderer.setSnapshot(snapshot);

      const basis = renderer.camera.getBasis();
      const camPos = basis.eye;
      const bodyDrawDepth = (d) =>
        (d.bodyPos[0] - camPos[0]) * basis.forward[0] +
        (d.bodyPos[1] - camPos[1]) * basis.forward[1] +
        (d.bodyPos[2] - camPos[2]) * basis.forward[2];

      const craftDraw = gl._spy.drawCalls.find((d) => d.count === 198 || d.count === 186 || (d.isSun === 0 && bodyDrawDepth(d) < 1e-6));
      assert.ok(craftDraw, 'ISS spacecraft mesh must render in near pass');
      const earthCloseToIss = gl._spy.drawCalls.find((d) => {
        const z = bodyDrawDepth(d);
        return d.isSun === 0 && z > 2e-5 && z < 1e-4;
      });
      assert.ok(earthCloseToIss, 'Earth (~4.5e-5 AU behind ISS) must NOT vanish into the old (farZ..0.15] clip dead-zone');
      const ez = bodyDrawDepth(earthCloseToIss);
      assert.ok(
        ez > earthCloseToIss.depthParams[0] && ez < earthCloseToIss.depthParams[1],
        `Earth depth ${ez} must lie strictly within assigned pass [nearZ=${earthCloseToIss.depthParams[0]}, farZ=${earthCloseToIss.depthParams[1]}]`,
      );

      // Moon Close-Up: Earth (~0.00257 AU) must ALSO remain strictly inside its assigned pass [nearZ, farZ]
      gl._spy.drawCalls.length = 0;
      renderer.camera.applyZoomLevel('closeup', {
        focusId: 'moon',
        bodyMeta: engine.ephemeris.getBody('moon'),
        viewportWidth: 360,
        viewportHeight: 520,
      });
      renderer.setOptions({ select: 'moon', ref: 'earth' });
      renderer.setSnapshot(snapshot);
      const earthFromMoon = gl._spy.drawCalls.find((d) => {
        const z = bodyDrawDepth(d);
        return d.isSun === 0 && z > 0.001 && z < 0.005;
      });
      assert.ok(earthFromMoon, 'Earth must stay rendered in Moon Close-Up instead of vanishing past farZ');
      const emz = bodyDrawDepth(earthFromMoon);
      assert.ok(emz > earthFromMoon.depthParams[0] && emz < earthFromMoon.depthParams[1]);

      // Switching Balanced -> High upgrades high-LOD sphere mesh from 44x66 (17424) to 60x90 (32400)
      gl._spy.drawCalls.length = 0;
      renderer.setTier(GRAPHICS_TIERS.HIGH);
      renderer.camera.applyZoomLevel('closeup', { focusId: 'earth', bodyMeta: engine.ephemeris.getBody('earth'), viewportWidth: 360, viewportHeight: 520 });
      renderer.setSnapshot(snapshot);
      assert.ok(gl._spy.drawCalls.some((d) => d.count === 60 * 90 * 6), 'High quality tier rebuilds 60x90 high-detail sphere mesh');
    } finally {
      renderer.destroy();
    }

    // 3. WebGL 1 attribute cleanup verification: no dangling enabledVertexAttribArray after draw
    const wgl1 = makeCanvasPair(360, 520, { webgl2: false });
    const r1 = createTimeflowHybridRenderer({ glCanvas: wgl1.glCanvas, overlayCanvas: wgl1.hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });
    try {
      r1.resize();
      r1.camera.applyPreset('solar-overview');
      r1.setSnapshot(snapshot);
      assert.equal(wgl1.gl._spy.enabledAttrs.size, 0, 'WebGL 1 must disable all vertex attrib arrays after passes finish');
    } finally {
      r1.destroy();
    }

    // 4. Async image load finishing AFTER switch to PERFORMANCE (2D) must not upload GPU textures
    let deferredOnLoad = null;
    const texMgr = createTextureManager({
      initialTier: GRAPHICS_TIERS.BALANCED,
      imageLoader: (_url, onLoad) => { deferredOnLoad = onLoad; },
    });
    texMgr.getSphereMaterial(gl, engine.ephemeris.getBody('earth'), snapshot.bodies.earth);
    assert.ok(typeof deferredOnLoad === 'function');
    const beforeTexCount = gl._spy.texCreated.length;
    texMgr.setTier(GRAPHICS_TIERS.PERFORMANCE);
    deferredOnLoad({ naturalWidth: 2048, naturalHeight: 1024 });
    assert.equal(gl._spy.texCreated.length, beforeTexCount, 'Downgrading to Performance cancels in-flight GPU texture upload');
  });
});

test('v5.2.1 Bugfix 2: Live ticks preserve modal scrollTop & <select> identity, sync native Esc close, & promote popover toasts', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const toastEl = document.createElement('div');
    let popoverShown = 0;
    toastEl.showPopover = () => { popoverShown += 1; };
    toastEl.hidePopover = () => {};
    const toast = createToastController(toastEl);

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast,
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();
      tfEl.querySelector('[data-tfspeed="86400"]').click();

      // 1. Object Info Dialog: Orbit live tab preserves scrollTop; static Physical tab doesn't rebuild body; Esc close syncs isOpen
      view.openObjectInfo('earth', 'orbit');
      const infoDlg = document.getElementById('tf-info-dialog');
      const infoBody = infoDlg.querySelector('#tf-info-body');
      const infoActionsRef = infoDlg.querySelector('#tf-info-actions');
      infoBody.scrollTop = 180;
      const baseMs = Date.now();
      view.tickNow(baseMs, 100);
      view.tickNow(baseMs + 300, 400);
      assert.equal(infoDlg.querySelector('#tf-info-actions'), infoActionsRef, 'Info dialog header/actions stay intact across live ticks');
      assert.equal(infoDlg.querySelector('#tf-info-body').scrollTop, 180, 'Orbit live tick must preserve #tf-info-body.scrollTop');

      // Popover toast fires above top-layer when clicking Fav inside Info dialog
      infoDlg.querySelector('#tf-info-fav-btn').click();
      assert.ok(popoverShown >= 1, 'Toast promotes via showPopover() over open showModal() top-layer');

      // Native close event without clicking close button still resets isOpen = false
      infoDlg.open = false;
      infoDlg.dispatchEvent({ type: 'close' });
      assert.equal(view.getInfoDialogState().isOpen, false);

      // 2. Compare Lab: <select> elements keep strict object identity & body keeps scrollTop across live ticks
      view.openObjectComparison('earth', 'mars');
      const cmpDlg = document.getElementById('tf-compare-dialog');
      const selARef = cmpDlg.querySelector('#tf-cmp-select-a');
      const selBRef = cmpDlg.querySelector('#tf-cmp-select-b');
      const cmpBody = cmpDlg.querySelector('#tf-cmp-body');
      cmpBody.scrollTop = 140;
      view.tickNow(baseMs + 600, 700);
      assert.equal(cmpDlg.querySelector('#tf-cmp-select-a'), selARef, 'Compare picker A must stay mounted across ticks');
      assert.equal(cmpDlg.querySelector('#tf-cmp-select-b'), selBRef, 'Compare picker B must stay mounted across ticks');
      assert.equal(cmpDlg.querySelector('#tf-cmp-body').scrollTop, 140, 'Compare scrollTop must survive live ticks');
      cmpDlg.open = false;
      cmpDlg.dispatchEvent({ type: 'close' });
      assert.equal(view.getCompareDialogState().isOpen, false);

      // 3. Discovery Labs (Distance & Tours): pickers stay mounted & scrollTop preserved
      view.openDiscoveryLabs({ tab: 'distance', idA: 'earth', idB: 'jupiter' });
      const discDlg = document.getElementById('tf-discovery-dialog');
      const dSelA = discDlg.querySelector('#tf-dist-select-a');
      const dSelB = discDlg.querySelector('#tf-dist-select-b');
      const discBody = discDlg.querySelector('#tf-disc-body');
      discBody.scrollTop = 95;
      view.tickNow(baseMs + 900, 1000);
      assert.equal(discDlg.querySelector('#tf-dist-select-a'), dSelA, 'Distance picker A must stay mounted across ticks');
      assert.equal(discDlg.querySelector('#tf-dist-select-b'), dSelB, 'Distance picker B must stay mounted across ticks');
      assert.equal(discDlg.querySelector('#tf-disc-body').scrollTop, 95, 'Distance scrollTop must survive live ticks');
      discDlg.open = false;
      discDlg.dispatchEvent({ type: 'close' });
      assert.equal(view.getDiscoveryState().isOpen, false);
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});

test('v5.2.1 Bugfix 3: Async Worker What-If/Sandbox race guard, N-Body preset horizons & Verify backup hot-reload', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document, storage }) => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);

    // 1. Preset ID horizon fix check on actual NBODY_PRESETS IDs
    const galSim = engine.nbody.createSimulationFromPreset('galilean-resonance', 2451545.0);
    const galPred = engine.nbody.predictTrajectories(galSim, { samples: 10, maxTotalSubsteps: 200 });
    assert.ok(galPred.paths.io.length === 11);
    // 28 days for 1.77d Io completes full revolutions cleanly rather than skipping 1.2 yrs (~11d/step)
    const gsSim = engine.nbody.createSimulationFromPreset('giant-planets-5-2', 2451545.0);
    const gsPred = engine.nbody.predictTrajectories(gsSim, { samples: 12, maxTotalSubsteps: 400 });
    assert.ok(gsPred.paths.jupiter.length === 13);

    // 2. Active async Web Worker race guard
    const origWorker = globalThis.Worker;
    const queuedMsgs = [];
    let workerInstance = null;
    class DeferredWorker {
      constructor() {
        workerInstance = this;
        this.onmessage = null;
        this._listeners = [];
        this.workerCore = attachTimeflowWorker({
          addEventListener: (_t, fn) => this._listeners.push(fn),
          postMessage: (payload) => queuedMsgs.push(payload),
        });
      }
      postMessage(msg) {
        for (const fn of this._listeners) fn({ data: msg });
      }
      terminate() {}
    }
    globalThis.Worker = DeferredWorker;

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const tfEl = document.createElement('section');
    const verEl = document.createElement('section');
    document.body.appendChild(tfEl);
    document.body.appendChild(verEl);
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
        storageAdapter: storage,
      });
      view.onShow();

      // Launch Rogue Intruder BEFORE flushing async Worker snapshots
      view.runWhatIfScenario('rogue-intruder');
      assert.ok(view.getNBodyState()?.bodies?.['rogue-1'], 'rogue-1 must exist synchronously on main thread before Worker responds');
      assert.equal(tfEl.querySelector('#tf-body-select').value, 'rogue-1', 'selectedId must remain rogue-1 instead of resetting to mercury');
      assert.ok(view.getPredictedPaths()?.['rogue-1'], 'Predicted trajectories include rogue-1 immediately');

      // Mutate Jupiter mass before stale queued Worker packet delivers -> stale reqId must be ignored
      queuedMsgs.length = 0;
      tfEl.querySelector('#tf-sb-mass-up').click(); // mutates rogue-1 mass x5 & advances minExpectedWorkerReqId
      const rogueMassAfterMut = view.getNBodyState().bodies['rogue-1'].gm_m3s2;
      workerInstance.onmessage({
        data: {
          type: 'SNAPSHOT',
          reqId: 1, // deliberately stale reqId from earlier STEP/INIT
          generation: view.getWorkerState().simGeneration,
          snap: engine.nbody.getSnapshot(view.getWorkerState().activeSim),
        },
      });
      // Now apply real Worker response matching latest queued reqId
      const latestWorkerMsg = queuedMsgs[queuedMsgs.length - 1];
      workerInstance.onmessage({ data: latestWorkerMsg });
      assert.equal(view.getNBodyState().bodies['rogue-1'].gm_m3s2, rogueMassAfterMut);

      // 3. Verify backup restore hot-reloads TIMEFLOW favourites immediately via refreshExternalData()
      const verifyView = mountVerifyView(verEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        storageAdapter: storage,
        onGazetteerChange() {},
        onRunsChange: () => view.refreshExternalData(),
        onOpenManual() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      const backupJson = serializeWorkspaceBackup({
        appVersion: '5.2.1',
        homeCityId: engine.gazetteer.getHomeCity()?.id ?? null,
        gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
        runs: [],
        timeflowFavourites: ['titan', 'halley'],
      });
      const fileIn = verEl.querySelector('#ver-backup-file');
      fileIn.files = [{ async text() { return backupJson; } }];
      await fileIn.dispatchEvent({ type: 'change' });
      // Allow promise microtasks in async change listener & refreshExternalData() to finish
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(view.getFavourites().includes('titan') && view.getFavourites().includes('halley'), 'Backup restore must hot-reload TIMEFLOW favourites');
      verifyView.onShow();
    } finally {
      view?.destroy?.();
      globalThis.Worker = origWorker;
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
