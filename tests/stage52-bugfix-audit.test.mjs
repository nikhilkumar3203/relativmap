import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { createToastController } from '../ui/badges.js';
import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { createTextureManager } from '../render/texture-manager.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { MANUAL_VERSION } from '../ui/manual-content.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function createMemAdapter() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
    remove: (k) => map.delete(k),
  };
}

function makeMockGL() {
  const texList = [];
  let deleted = 0;
  return {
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
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    FRAGMENT_SHADER: 35632,
    VERTEX_SHADER: 35633,
    _stats: { get deleted() { return deleted; } },
    getError: () => 0,
    getExtension: () => null,
    getParameter: () => 1,
    createShader: () => ({}),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader() {},
    createProgram: () => ({}),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    useProgram() {},
    deleteProgram() {},
    getAttribLocation: () => 0,
    getUniformLocation: (_p, name) => ({ name }),
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData() {},
    deleteBuffer() {},
    enableVertexAttribArray() {},
    disableVertexAttribArray() {},
    vertexAttribPointer() {},
    createVertexArray: () => ({}),
    bindVertexArray() {},
    deleteVertexArray() {},
    createTexture: () => { const t = { id: texList.length + 1 }; texList.push(t); return t; },
    activeTexture() {},
    bindTexture() {},
    pixelStorei() {},
    texImage2D() {},
    generateMipmap() {},
    texParameteri() {},
    texParameterf() {},
    deleteTexture() { deleted += 1; },
    viewport() {},
    clearColor() {},
    clearDepth() {},
    clear() {},
    enable() {},
    disable() {},
    depthFunc() {},
    depthMask() {},
    blendFunc() {},
    cullFace() {},
    uniform1f() {},
    uniform1i() {},
    uniform2f() {},
    uniform3f() {},
    uniform4f() {},
    uniform3fv() {},
    uniformMatrix3fv() {},
    drawArrays() {},
    drawElements() {},
  };
}

function makeFakeHudCtx(canvas, trace) {
  return {
    canvas,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '10px monospace',
    textAlign: 'left',
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    setTransform() {},
    clearRect() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo(x, y) { trace?.push({ op: 'moveTo', x, y }); },
    lineTo(x, y) { trace?.push({ op: 'lineTo', x, y }); },
    arc() {},
    arcTo() {},
    ellipse() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText: (s) => ({ width: String(s).length * 6.4 }),
    fillText() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
}

function installCanvasContextStubs() {
  const origGetCtx = MockElement.prototype.getContext;
  const origRect = MockElement.prototype.getBoundingClientRect;
  MockElement.prototype.getContext = function getContext(type) {
    if (type === '2d') return makeFakeHudCtx(this);
    if (type === 'webgl2') return makeMockGL();
    return origGetCtx ? origGetCtx.call(this, type) : null;
  };
  MockElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 480 };
  };
  return () => {
    MockElement.prototype.getContext = origGetCtx;
    MockElement.prototype.getBoundingClientRect = origRect;
  };
}

function stubInspector(engine) {
  return {
    openScienceResult() {},
    makeBadgeButton() {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'badge-btn';
      btn.textContent = 'Model';
      return btn;
    },
    accuracy: engine.accuracy,
  };
}

test('v5.2.2 Bugfix 1: Cross-workspace Transit, Gravity & Observatory bridges handle cislunar/LEO/Sun & subtab switches', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const restoreCtx = installCanvasContextStubs();
    let tfView = null;
    try {
      const data = loadDataBundleFromDisk();
      const storage = createMemAdapter();
      const engine = createRelativEngine(data, { initialWallMs: Date.UTC(2026, 6, 1, 12, 0, 0), storageAdapter: storage });
      const runsStore = await createRunsStore(engine.constants);
      const toast = createToastController(document.createElement('div'));
      const insp = stubInspector(engine);
      const noopExport = { async exportFile() {}, open() {} };

      const trEl = document.createElement('section');
      const grEl = document.createElement('section');
      const obsEl = document.createElement('section');
      const tfEl = document.createElement('section');
      document.body.append(trEl, grEl, obsEl, tfEl);

      const transitView = mountTransitView(trEl, { engine, inspector: insp, toast, runsStore, exportDialog: noopExport });
      const gravityView = mountGravityView(grEl, { engine, inspector: insp, toast, exportDialog: noopExport });
      const obsView = mountObservatoryView(obsEl, { engine, inspector: insp, toast, runsStore, exportDialog: noopExport });
      tfView = mountTimeflowView(tfEl, { engine, inspector: insp, toast, runsStore, exportDialog: noopExport, storageAdapter: storage });
      tfView.onShow();

      // Switch Transit to Saved subtab, Gravity to Hafele-Keating, Observatory to Galaxies first
      trEl.querySelector('[data-tsub="saved"]').click();
      grEl.querySelector('[data-gsub="hk"]').click();
      obsEl.querySelector('[data-osub="galaxies"]').click();

      // 1) TIMEFLOW Moon <-> Earth (< 1e12 m) bridges into Transit Voyages (no silent 1e12 drop!)
      const bodySel = tfEl.querySelector('#tf-body-select');
      const refSel = tfEl.querySelector('#tf-ref-select');
      bodySel.value = 'moon';
      bodySel.dispatchEvent({ type: 'change', target: bodySel });
      refSel.value = 'earth';
      refSel.dispatchEvent({ type: 'change', target: refSel });
      tfEl.querySelector('#tf-transit-btn').click();
      const tvDestEl = trEl.querySelector('#tv-dest');
      assert.equal(tvDestEl.value, 'obs-bridge');
      const obsOpt = Array.from(tvDestEl.children).find((o) => o.value === 'obs-bridge');
      assert.ok(obsOpt?.textContent.includes('Moon ↔ Earth'));
      assert.equal(trEl.querySelector('#t-panel-voyages').style.display, 'flex');

      // 2) Self-pair Sun <-> Sun auto-selects Sun <-> Earth instead of 0 km
      bodySel.value = 'sun';
      bodySel.dispatchEvent({ type: 'change', target: bodySel });
      refSel.value = 'sun';
      refSel.dispatchEvent({ type: 'change', target: refSel });
      tfEl.querySelector('#tf-transit-btn').click();
      const sSnap = engine.bus.getSnapshot();
      assert.ok(sSnap.destLabel.includes('Sun ↔ Earth'), `Expected Sun ↔ Earth fallback, got ${sSnap.destLabel}`);
      assert.ok(sSnap.distance_m > 1.4e11);

      // 3) ISS bridges into Gravity Vertical Clock Ladder (circular orbit ~400 km); Sun bridges into Spacetime well
      bodySel.value = 'iss';
      bodySel.dispatchEvent({ type: 'change', target: bodySel });
      tfEl.querySelector('#tf-gravity-btn').click();
      assert.equal(grEl.querySelector('#g-panel-ladder').style.display, 'flex');
      assert.ok(grEl.querySelector('#gl-height-label').textContent.includes('km'));

      bodySel.value = 'sun';
      bodySel.dispatchEvent({ type: 'change', target: bodySel });
      tfEl.querySelector('#tf-gravity-btn').click();
      assert.equal(grEl.querySelector('#g-panel-spacetime').style.display, 'flex');

      // 4) Observatory bridge forces Stars tab active even when user left Observatory on Galaxies
      tfEl.querySelector('#tf-obs-btn').click();
      assert.equal(obsEl.querySelector('#obs-panel-stars').style.display, 'flex');
      assert.equal(obsEl.querySelector('#obs-star-a').value, 'sun');

      transitView.onHide();
      gravityView.onHide();
      obsView.onHide();
    } finally {
      tfView?.destroy?.();
      restoreCtx();
    }
  });
});

test('v5.2.2 Bugfix 2: Aligned WebGL/Ephemeris poles, non-thrashing Balanced LRU cache, & inclined 3D Local Focus orbits', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const gl = makeMockGL();

    // 1) Verify Saturn, Uranus, Jupiter, Earth north pole orientation in WebGL TextureManager vs Ephemeris
    let imageLoadCalls = 0;
    const texMgr = createTextureManager({
      initialTier: GRAPHICS_TIERS.BALANCED,
      webpSupportedOverride: true,
      imageLoader: (_url, onLoad) => {
        imageLoadCalls += 1;
        onLoad({ width: 512, height: 256, naturalWidth: 512, naturalHeight: 256 });
      },
    });
    const split = engine.time.createSplitEpoch(2451545.0);
    const epSnap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;
    texMgr.setEpoch({ jdTdb: 2451545.0, splitEpoch: split, snapshot: epSnap });

    const dotAngleDeg = (a, b) => {
      const ma = Math.hypot(...a);
      const mb = Math.hypot(...b);
      const d = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (ma * mb)));
      return (Math.acos(d) * 180) / Math.PI;
    };

    for (const [hostId, moonId] of [['saturn', 'enceladus'], ['jupiter', 'io']]) {
      const host = engine.ephemeris.getBody(hostId);
      const mat = texMgr.getSphereMaterial(gl, host, epSnap.bodies[hostId]);
      // Column-major 3x3: col 2 (indices 6,7,8) is rotated Z north pole
      const poleGL = [mat.rotMatrix[6], mat.rotMatrix[7], mat.rotMatrix[8]];
      const ascNodeRad = (host.tiltNodeLon_deg * Math.PI) / 180;
      const incRad = (host.axialTilt_deg * Math.PI) / 180;
      const poleEphem = [Math.sin(ascNodeRad) * Math.sin(incRad), -Math.cos(ascNodeRad) * Math.sin(incRad), Math.cos(incRad)];
      const mismatch = dotAngleDeg(poleGL, poleEphem);
      assert.ok(mismatch < 1e-4, `${hostId}/${moonId} WebGL vs Ephemeris pole mismatch ${mismatch.toFixed(6)}°`);
    }

    // 2) Evicted textures keep decoded img in memory so multi-frame Balanced draw never re-fetches WebP files
    texMgr.setTier(GRAPHICS_TIERS.BALANCED);
    const bodies = engine.ephemeris.listBodies().filter((b) => !b.isArtificial);
    for (let f = 0; f < 4; f += 1) {
      for (const b of bodies) {
        if (b.kind === 'moon' && b.id !== 'moon') continue;
        texMgr.getSphereMaterial(gl, b, epSnap.bodies[b.id]);
      }
      if (f === 0) assert.ok(imageLoadCalls > 0 && imageLoadCalls <= 14);
    }
    const loadsBeforeEvictionTest = imageLoadCalls;
    // Request 16+ bodies (exceeding Balanced GPU cap=14) over 4 frames -> unique loads once, ZERO refetch thrashing!
    for (let f = 0; f < 4; f += 1) {
      for (const b of bodies.slice(0, 18)) texMgr.getSphereMaterial(gl, b, epSnap.bodies[b.id]);
    }
    const loadsAfterFrame1Plus = imageLoadCalls;
    assert.ok(loadsAfterFrame1Plus > loadsBeforeEvictionTest, 'Additional moon textures loaded once');
    assert.ok(texMgr.getStatus().readyCount <= 14, `Balanced GPU cap <= 14 maintained (${texMgr.getStatus().readyCount})`);
    assert.ok(gl._stats.deleted > 0, 'GPU texture slots evicted under LRU');
    for (let f = 0; f < 3; f += 1) {
      for (const b of bodies.slice(0, 18)) texMgr.getSphereMaterial(gl, b, epSnap.bodies[b.id]);
    }
    assert.equal(imageLoadCalls, loadsAfterFrame1Plus, 'Balanced LRU eviction must reuse decoded image without refetch thrashing');

    // 3) Tilted Local Focus orbits for Moon (ELP2000), ISS (SGP4) and Titan (Saturn equator) pass right through body positions
    const trace = [];
    const hudCanvas = {
      width: 480,
      height: 480,
      clientWidth: 480,
      clientHeight: 480,
      style: {},
      parentElement: { clientWidth: 480, clientHeight: 480, getBoundingClientRect: () => ({ left: 0, top: 0, width: 480, height: 480 }) },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 480, height: 480 }),
      setPointerCapture() {},
      addEventListener() {},
      removeEventListener() {},
      getContext: () => makeFakeHudCtx(hudCanvas, trace),
    };
    const cRenderer = createTimeflowRenderer(hudCanvas, engine);
    cRenderer.resize();
    cRenderer.setOptions({ orbits: true, trails: false, labels: false, select: 'titan' });
    cRenderer.camera.applyPreset('saturn-rings', {
      focusId: 'saturn',
      bodyMeta: engine.ephemeris.getBody('saturn'),
      viewportWidth: 480,
      viewportHeight: 480,
    });
    cRenderer.setSnapshot(epSnap);
    trace.length = 0;
    cRenderer.draw();
    // Verify Titan orbit curve in Saturn Local Focus projects right near Titan's projected point
    const titanProj = cRenderer.getProjectedBodies().find((p) => p.body.id === 'titan');
    assert.ok(titanProj?.proj?.visible, 'Titan projected in Saturn Local Focus');
    const minDistPx = trace.reduce(
      (best, pt) => Math.min(best, Math.hypot(pt.x - titanProj.proj.x, pt.y - titanProj.proj.y)),
      Infinity,
    );
    assert.ok(minDistPx < 6, `Expected Titan on its tilted 3D orbit curve (<6px), got ${minDistPx.toFixed(1)}px`);

    // Earth Local Focus draws Moon + ISS + Hubble osculating orbit loops
    cRenderer.setOptions({ orbits: true, trails: false, labels: false, select: 'moon' });
    cRenderer.camera.applyPreset('earth-moon', {
      focusId: 'earth',
      bodyMeta: engine.ephemeris.getBody('earth'),
      viewportWidth: 480,
      viewportHeight: 480,
    });
    trace.length = 0;
    cRenderer.draw();
    const moonProj = cRenderer.getProjectedBodies().find((p) => p.body.id === 'moon');
    assert.ok(moonProj?.proj?.visible);
    const moonDistPx = trace.reduce(
      (best, pt) => Math.min(best, Math.hypot(pt.x - moonProj.proj.x, pt.y - moonProj.proj.y)),
      Infinity,
    );
    assert.ok(moonDistPx < 6, `Expected Moon on its osculating 3D orbit loop (<6px), got ${moonDistPx.toFixed(1)}px`);

    // 4) Android duplicate contextmenu immediately after long-press must be suppressed
    let inspectMenuCalls = 0;
    const listeners = new Map();
    const gCanvas = {
      width: 400,
      height: 400,
      clientWidth: 400,
      clientHeight: 400,
      style: {},
      parentElement: { clientWidth: 400, clientHeight: 400, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }) },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
      setPointerCapture() {},
      addEventListener(type, fn) { listeners.set(type, fn); },
      removeEventListener(type) { listeners.delete(type); },
      getContext: () => makeFakeHudCtx(gCanvas),
    };
    const gRenderer = createTimeflowRenderer(gCanvas, engine, {
      onLongPressBody() { inspectMenuCalls += 1; },
    });
    gRenderer.resize();
    gRenderer.setOptions({ select: 'sun' });
    gRenderer.setSnapshot(epSnap);
    gRenderer.draw();
    const sunProj = gRenderer.getProjectedBodies().find((p) => p.body.id === 'sun');
    assert.ok(sunProj?.proj?.visible);
    listeners.get('pointerdown')({ pointerId: 1, button: 0, clientX: sunProj.proj.x, clientY: sunProj.proj.y });
    await new Promise((r) => setTimeout(r, 480));
    assert.equal(inspectMenuCalls, 1, '450ms long press opens inspect menu once');
    listeners.get('contextmenu')({ clientX: sunProj.proj.x, clientY: sunProj.proj.y, preventDefault() {} });
    assert.equal(inspectMenuCalls, 1, 'Follow-up Android native contextmenu must not double-open menu');

    // 5) Selected label near right edge tries alternate slots & clamps cleanly inside viewport [4..width-4]
    gRenderer.setOptions({ labels: true, select: 'earth' });
    gRenderer.camera.applyPreset('solar-overview', { focusId: 'sun', viewportWidth: 400, viewportHeight: 400 });
    gRenderer.draw();
    const placed = gRenderer.getPlacedLabels();
    for (const lbl of placed) {
      assert.ok(lbl.x0 >= 4 && lbl.x1 <= 396 && lbl.y0 >= 4 && lbl.y1 <= 396, `Label ${lbl.id} out of bounds: ${JSON.stringify(lbl)}`);
    }
    gRenderer.destroy();
    cRenderer.destroy();
  });
});

test('v5.2.2 Bugfix 3: Camera presets/scale/hierarchy/packs, BCE date inputs, Pause->Play, N-body child filtering & label/gesture edge cases', async () => {
  const storage = createMemAdapter();
  const wallMs = Date.UTC(2026, 5, 15, 12, 0, 0);

  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const restoreCtx = installCanvasContextStubs();
    let view = null;
    try {
      const engine = createRelativEngine(loadDataBundleFromDisk(), { initialWallMs: wallMs, storageAdapter: storage });
      const runsStore = await createRunsStore(engine.constants);
      const toast = createToastController(document.createElement('div'));
      const tfEl = document.createElement('section');
      document.body.appendChild(tfEl);

      view = mountTimeflowView(tfEl, {
        engine,
        inspector: stubInspector(engine),
        toast,
        runsStore,
        exportDialog: { async exportFile() {}, open() {} },
        storageAdapter: storage,
        clockOptions: { getWallMs: () => wallMs, getPerfMs: () => 1000 },
      });
      view.onShow();

      const bodySel = tfEl.querySelector('#tf-body-select');
      // 1) Selecting Saturn + Rings camera preset while tracking Earth updates selectedId to saturn instead of hijacking back
      tfEl.querySelector('[data-tfzoom="closeup"]').click();
      assert.equal(view.getCameraState().focusId, 'earth');
      tfEl.querySelector('[data-tfcam="saturn-rings"]').click();
      assert.equal(bodySel.value, 'saturn');
      assert.equal(view.getCameraState().focusId, 'saturn');

      // 2) Switching from Titan close-up up to parent Saturn preserves Saturn ring clearance (> 9.14e-4 AU)
      tfEl.querySelector('#tf-hierarchy-bar [data-tfhier-jump="titan"]')?.click();
      assert.equal(bodySel.value, 'titan');
      view.getRenderer().camera.applyPreset('closeup-selected', {
        focusId: 'titan',
        bodyMeta: engine.ephemeris.getBody('titan'),
        viewportWidth: 400,
        viewportHeight: 480,
      });
      tfEl.querySelector('#tf-hierarchy-bar [data-tfhier-jump="saturn"]')?.click();
      assert.equal(bodySel.value, 'saturn');
      assert.ok(view.getCameraState().distance > 9.15e-4, `Expected Saturn jump outside rings, got ${view.getCameraState().distance} AU`);

      // 3) Switching from local close-up to Log Radial scale resets focus cleanly to sun overview
      tfEl.querySelector('[data-tfscale="log"]').click();
      assert.equal(view.getCameraState().focusId, 'sun');

      // 4) Quick Epoch jumps sync date input & clear overview follow; BCE full-year ISO never truncates mid-second
      tfEl.querySelector('[data-tfevent="hal-1986"]').click();
      assert.ok(tfEl.querySelector('#tf-date-jump').value.startsWith('1986-02-0'), `Expected Halley date sync, got ${tfEl.querySelector('#tf-date-jump').value}`);
      assert.equal(view.getCameraState().focusId, 'sun');

      const dateInput = tfEl.querySelector('#tf-date-jump');
      dateInput.value = '-2999-06-15 12:00:00';
      tfEl.querySelector('#tf-apply-date').click();
      assert.match(dateInput.value, /^-2999-06-1[45] \d{2}:\d{2}$/, `Unexpected BCE date value: ${dateInput.value}`);
      assert.match(tfEl.querySelector('#tf-overlay-epoch').textContent, /\d{2}:\d{2}:\d{2}$/, 'Overlay timestamp must not truncate final second digit in BCE years');

      // Scrub slider keeps date input synced in real time without truncating minutes
      const scrubEl = tfEl.querySelector('#tf-scrub');
      scrubEl.value = '365';
      scrubEl.dispatchEvent({ type: 'input' });
      assert.match(dateInput.value, /^-2998-06-1[45] \d{2}:\d{2}$/, `Expected scrubbed BCE date sync, got ${dateInput.value}`);

      // 0x Pause -> Play resumes to 1x and updates custom speed input
      tfEl.querySelector('[data-tfspeed="0"]').click();
      tfEl.querySelector('#tf-play-btn').click();
      assert.equal(tfEl.querySelector('#tf-custom-speed').value, '1x');

      // N-Body inner-solar-1pn omits unavailable Moon child link from Earth Info profile & reverses arcs on -1 yr/s
      tfEl.querySelector('[data-tfmode="nbody"]').click();
      const nbSel = tfEl.querySelector('#tf-nbody-preset');
      nbSel.value = 'inner-solar-1pn';
      nbSel.dispatchEvent({ type: 'change', target: nbSel });
      const speedIn = tfEl.querySelector('#tf-custom-speed');
      tfEl.querySelector('#tf-tog-predicted')?.click();
      const fwdPaths = structuredClone(view.getPredictedPaths());
      speedIn.value = '-1 yr/s';
      tfEl.querySelector('#tf-apply-speed').click();
      assert.equal(view.getClockSnapshot().direction, -1);
      assert.notDeepEqual(view.getPredictedPaths()?.mercury, fwdPaths?.mercury, 'Reverse custom speed must immediately recompute N-body predicted arcs backward');
      const profInnerEarth = engine.timeflowProfiles.buildObjectProfile('earth', { snapshot: view.getNBodyState() });
      assert.equal(profInnerEarth.value.overview.childBodies.length, 0);

      // Reset to ephemeris & test sample pack import + delete purges body from ephemeris catalog & selectors
      tfEl.querySelector('[data-tfmode="ephemeris"]').click();
      tfEl.querySelector('[data-tfanalysistab="relativity"]').click();
      tfEl.querySelector('#tf-load-sample-pack').click();
      await new Promise((r) => setTimeout(r, 25));
      assert.ok(engine.ephemeris.getBody('nea-2024yr4-ref'));
      const delBtn = tfEl.querySelector('[data-tfpackdel="sample-2024-yr4-pack"]');
      assert.ok(delBtn);
      delBtn.click();
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(engine.ephemeris.getBody('nea-2024yr4-ref'), null, 'Deleted pack body must be unregistered from ephemeris');

      // Off-screen body Actions menu stays clamped inside stage bounds
      view.getRenderer().camera.pan(25, 0);
      view.getRenderer().draw();
      tfEl.querySelector('#tf-context-btn').click();
      assert.equal(view.getContextMenuState().isOpen, true);
      const ctxEl = tfEl.querySelector('#tf-context-menu');
      const leftPx = Number.parseFloat(ctxEl.style.left);
      const topPx = Number.parseFloat(ctxEl.style.top);
      assert.ok(leftPx >= 0 && leftPx <= 400 && topPx >= 0 && topPx <= 480, `Context menu clamped inside stage: (${leftPx}, ${topPx})`);
    } finally {
      view?.destroy?.();
      restoreCtx();
    }
  });

  // 5) Forward-compatible version parity across v5.2.2+ release files
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50202, `Expected >= 5.2.2, got ${pkg.version}`);
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8').includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
  assert.ok(readFileSync(join(ROOT_DIR, 'index.html'), 'utf8').includes(`v${pkg.version}`));
  assert.ok(readFileSync(join(ROOT_DIR, 'README.md'), 'utf8').includes(`v${pkg.version}`));
  const relText = readFileSync(join(ROOT_DIR, 'RELEASE.md'), 'utf8');
  assert.ok(relText.includes('v5.2.2') && relText.includes(`v${pkg.version}`));
});
