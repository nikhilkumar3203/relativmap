import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createCamera3D } from '../render/camera3d.js';
import { projectToEdgeChevron } from '../render/wayfinder-hud.js';
import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { createTimeflowClockBar } from '../ui/tf-clock-bar.js';
import { findHostOrbiters } from '../ui/tf-hud-dock.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { createToastController } from '../ui/badges.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeGLCenterOffsetSpy() {
  const uniform2fCalls = [];
  let activeProgram = null;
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
    getAttribLocation: (_p, name) => name.length % 7,
    getUniformLocation: (_p, name) => ({ name }),
    createBuffer: () => ({}),
    deleteBuffer() {},
    bindBuffer() {},
    bufferData() {},
    enableVertexAttribArray() {},
    disableVertexAttribArray() {},
    vertexAttribPointer() {},
    uniform1i() {},
    uniform1f() {},
    uniform2f(loc, x, y) {
      if (loc?.name) uniform2fCalls.push({ name: loc.name, x, y, prog: activeProgram });
    },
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
    getParameter: (p) => (p === 0x1F01 ? 'Adreno Mock GPU' : 'WebGL 2.0 Mock'),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    createVertexArray: () => ({}),
    bindVertexArray() {},
    deleteVertexArray() {},
    drawArrays() {},
    drawElements() {},
    _uniform2fCalls: uniform2fCalls,
  };
}

test('Stage 5.4-1 Camera2D, WebGL uCenterOffset & Wayfinder stay pixel-locked under upward half-sheet offset', async () => {
  const cam = createCamera3D({ scaleMode: 'enhanced', distance: 6, viewportOffsetY_px: -104 });
  const basis = cam.getBasis();
  const originCenter = cam.projectPoint([0, 0, 0], 360, 520, basis);
  // Half-height is 260 px; with -104 px sheet offset, projected focal center must shift to 156 px
  assert.ok(Math.abs(originCenter.y - 156) < 0.01, `Expected y=156, got ${originCenter.y}`);

  // Wayfinder bottom-edge clamp lifts above the open lower half-sheet
  const offBottom = projectToEdgeChevron({
    scenePos: [0, -1e13, 0],
    camPos: basis.eye,
    basis,
    focalPx: 260,
    width: 360,
    height: 520,
    marginBottom: 230,
    centerOffsetY_px: -104,
  });
  assert.ok(offBottom && offBottom.y <= 520 - 230 + 0.01, `Chevron bottom clamp ${offBottom?.y} must stay above half-sheet`);

  // WebGL hybrid renderer passes matching NDC uCenterOffset = (0, -(2 * offsetY) / height)
  await withMockDom({}, async ({ document }) => {
    const glSpy = makeGLCenterOffsetSpy();
    const wrap = document.createElement('div');
    const glCanvas = document.createElement('canvas');
    const overlayCanvas = document.createElement('canvas');
    wrap.appendChild(glCanvas);
    wrap.appendChild(overlayCanvas);
    overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 520 });
    glCanvas.getContext = (kind) => (kind === 'webgl2' ? glSpy : null);
    overlayCanvas.getContext = () => MockElement.prototype.getContext.call(overlayCanvas, '2d');

    const data = loadDataBundleFromDisk();
    const engine = createRelativEngine(data);
    const split = engine.time.createSplitEpoch(2460676.5);
    const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

    const renderer = createTimeflowHybridRenderer(
      { glCanvas, overlayCanvas },
      engine,
      { initialTier: GRAPHICS_TIERS.BALANCED },
    );
    renderer.resize();
    renderer.camera.setState({ viewportOffsetY_px: -104 }, { preserveTransition: true });
    glSpy._uniform2fCalls.length = 0;
    renderer.setSnapshot(snap);
    renderer.draw();

    const offsets = glSpy._uniform2fCalls.filter((c) => c.name === 'uCenterOffset');
    assert.ok(offsets.length >= 2, `Expected multiple WebGL passes receiving uCenterOffset, got ${offsets.length}`);
    const vpH = renderer.getViewportSize()?.height || 520;
    const expectedNdcY = -(2 * -104) / vpH;
    for (const call of offsets) {
      assert.ok(Math.abs(call.y - expectedNdcY) < 1e-5, `uCenterOffset.y=${call.y} expected ${expectedNdcY}`);
    }
    renderer.destroy();
  });
});

test('Stage 5.4-2 Host Proximity Reveal & Bottom Time Ribbon controller work cleanly', async () => {
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);
  const split = engine.time.createSplitEpoch(2460676.5);
  const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;
  const catalog = engine.ephemeris.listBodies();

  const earthOrbiters = findHostOrbiters('earth', catalog, snap).map((b) => b.id);
  assert.ok(earthOrbiters.includes('moon') && earthOrbiters.includes('iss'), 'Earth proximity badge detects Moon and ISS');
  const jupMoons = findHostOrbiters('jupiter', catalog, snap).map((b) => b.id);
  assert.equal(jupMoons.length, 4, 'Jupiter proximity badge detects 4 Galilean moons');

  await withMockDom({}, async ({ document }) => {
    const ribbonEl = document.createElement('div');
    ribbonEl.innerHTML = `
      <button id="tf-rib-rev" type="button"></button>
      <button id="tf-rib-play" type="button"></button>
      <button id="tf-rib-slower" type="button"></button>
      <button id="tf-rib-fwd" type="button"></button>
      <button id="tf-rib-speed-btn" type="button"></button>
      <button id="tf-rib-now" type="button"></button>
      <button id="tf-rib-time-btn" type="button"></button>
    `;

    const events = [];
    const bar = createTimeflowClockBar({
      ribbonEl,
      clockModes: { LIVE: 'LIVE', PLAYBACK: 'PLAYBACK' },
      syncStatuses: { LIVE: 'LIVE', PLAYBACK: 'PLAYBACK', REVERSE: 'REVERSE', OUT_OF_SYNC: 'OUT_OF_SYNC' },
      formatSpeedTag: (acc, st) => `${st} · ${acc.speed}x`,
      onTogglePlay: () => events.push('play'),
      onReverse: () => events.push('rev'),
      onFaster: () => events.push('fast'),
      onSlower: () => events.push('slow'),
      onReturnLive: () => events.push('live'),
      onOpenTimeSheet: (hint) => events.push(`sheet:${hint}`),
    });

    const conv = engine.time.convertFromTdb(split);
    bar.update({
      clockSnap: { mode: 'LIVE', utcConversion: conv },
      accState: { paused: false, speed: 1, direction: 1 },
      syncStatus: 'LIVE',
      isHypothetical: false,
    });
    assert.equal(ribbonEl.querySelector('#tf-rib-now').style.display, 'none', 'Return-Live pill hides when LIVE');
    assert.ok(ribbonEl.classList.contains('is-live'));

    bar.update({
      clockSnap: { mode: 'PLAYBACK', utcConversion: conv },
      accState: { paused: false, speed: 86400, direction: -1 },
      syncStatus: 'REVERSE',
      isHypothetical: true,
    });
    assert.equal(ribbonEl.querySelector('#tf-rib-now').style.display, '', 'Return-Live pill shows in Reverse/Playback');
    assert.ok(ribbonEl.classList.contains('is-rev') && ribbonEl.classList.contains('is-hypothetical'));

    ribbonEl.querySelector('#tf-rib-play').click();
    ribbonEl.querySelector('#tf-rib-rev').click();
    ribbonEl.querySelector('#tf-rib-fwd').click();
    ribbonEl.querySelector('#tf-rib-time-btn').click();
    assert.deepEqual(events, ['play', 'rev', 'fast', 'sheet:epoch']);
    bar.destroy();
  });
});

test('Stage 5.4-3 TIMEFLOW Viewport-First Half-Sheet, 4-Mode Dock, Swipe Gesture & 1-Tap Quick Pill Integration', async () => {
  const data = loadDataBundleFromDisk();
  const engine = createRelativEngine(data);

  await withMockDom({}, async ({ document }) => {
    const workspaceArea = document.createElement('div');
    workspaceArea.className = 'workspace-area';
    const tfEl = document.createElement('section');
    tfEl.id = 'panel-timeflow';
    workspaceArea.appendChild(tfEl);
    const toastEl = document.createElement('div');
    document.body.appendChild(workspaceArea);
    document.body.appendChild(toastEl);

    const store = new Map();
    const storageAdapter = {
      get: (k) => store.get(k) ?? null,
      set: (k, v) => { store.set(k, String(v)); },
    };

    const view = mountTimeflowView(tfEl, {
      engine,
      toast: createToastController(toastEl),
      inspector: { makeBadgeButton: () => document.createElement('button'), openScienceResult() {} },
      storageAdapter,
    });

    // 1. onShow locks .workspace-area viewport; onHide releases it for sibling tabs
    view.onShow();
    assert.ok(workspaceArea.classList.contains('tf-viewport-active'), 'onShow locks viewport height cleanly');

    // Half-sheet starts collapsed with 0 focal offset
    const sheetEl = tfEl.querySelector('#tf-half-sheet');
    assert.equal(sheetEl.dataset.open, 'false');
    assert.equal(view.getCameraState().viewportOffsetY_px, 0);

    // 2. Every new Stage 2 dock / sheet / quick-pill group has inline guide-points
    assert.ok(tfEl.querySelector('#tf-quick-pill .guide-points'), 'Quick pill has inline guide-points');
    assert.ok(tfEl.querySelector('.tf-sheet-header .guide-points'), 'Half-sheet header has inline guide-points');
    assert.ok(tfEl.querySelector('.tf-chrome-bars .guide-points'), 'Bottom ribbon/dock has inline guide-points');

    // 3. Tapping Experiment dock switches from ephemeris -> nbody, opens sheet, & shifts camera UP
    tfEl.querySelector('#tf-dock-experiment').click();
    assert.equal(sheetEl.dataset.open, 'true');
    assert.equal(view.getHudState().activeSheetTab, 'experiment');
    assert.ok(view.getSimMode() === 'nbody', 'Experiment dock auto-activates N-body mode');
    assert.ok(view.getCameraState().viewportOffsetY_px < 0, 'Open half-sheet shifts target focal center upward');

    // Switching to Sandbox activates conditional HYPOTHETICAL top bar exit pill
    view.setSimMode('sandbox');
    const hypoPill = tfEl.querySelector('#tf-hypothetical-pill');
    assert.equal(hypoPill.style.display, '', 'Sandbox shows HYPOTHETICAL Exit-to-Real-Sky pill');
    hypoPill.click();
    assert.equal(view.getSimMode(), 'ephemeris', 'Clicking Exit to Real Sky returns cleanly to Ephemeris');
    assert.equal(hypoPill.style.display, 'none');

    // 4. Swiping down on sheet grabber collapses half-sheet and resets camera offset to 0
    const handleEl = tfEl.querySelector('#tf-sheet-handle');
    handleEl.dispatchEvent({ type: 'pointerdown', clientY: 120 });
    handleEl.dispatchEvent({ type: 'pointermove', clientY: 190 });
    handleEl.dispatchEvent({ type: 'pointerup', clientY: 190 });
    assert.equal(sheetEl.dataset.open, 'false', 'Downward swipe closes half-sheet');
    assert.equal(view.getCameraState().viewportOffsetY_px, 0, 'Closing sheet resets viewportOffsetY_px to 0');

    // 5. Selecting Earth reveals 1-tap Quick Pill with +4 Orbiters Proximity Badge
    view.openQuickPillForSelected();
    const qp = tfEl.querySelector('#tf-quick-pill');
    const proxBtn = tfEl.querySelector('#tf-proximity-btn');
    assert.equal(qp.style.display, '');
    assert.equal(proxBtn.style.display, '');
    assert.ok(proxBtn.textContent.includes('+'), `Expected +N badge, got ${proxBtn.textContent}`);

    // Clicking Track inside Quick Pill locks tracking; Proximity badge reveals orbiters; Close dismisses pill
    tfEl.querySelector('#tf-qp-track').click();
    assert.equal(view.isTrackingObject(), true);
    proxBtn.click();
    assert.equal(sheetEl.dataset.open, 'true', 'Proximity reveal opens host satellite explorer cleanly');
    assert.ok(view.getCameraState().viewportOffsetY_px < 0);
    tfEl.querySelector('#tf-sheet-close-btn').click();
    assert.equal(sheetEl.dataset.open, 'false');
    tfEl.querySelector('#tf-qp-close').click();
    assert.equal(qp.style.display, 'none', 'Closing Quick Pill dismisses it cleanly');

    // Dismissing Micro-Hint persists flag
    tfEl.querySelector('#tf-micro-hint-dismiss').click();
    assert.equal(tfEl.querySelector('#tf-micro-hint').style.display, 'none');
    assert.equal(store.get('relativmap.tfMicroHintDismissed'), '1');

    view.onHide();
    assert.ok(!workspaceArea.classList.contains('tf-viewport-active'), 'onHide releases viewport lock');
    view.destroy();
  });
});

test('Stage 5.4-4 Release parity (>= v5.4.0 / versionCode 50400), precache assets, CSS rules, Manual docs & offline hygiene', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 50400);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`'relativmap-v${pkg.version}-release'`));
  for (const mod of ['./ui/tf-clock-bar.js', './ui/tf-hud-dock.js']) {
    assert.ok(sw.includes(mod), `sw.js missing ${mod}`);
    assert.ok(fs.existsSync(path.join(ROOT, mod.slice(2))), `Missing file on disk: ${mod}`);
  }

  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(css.includes('.workspace-area.tf-viewport-active'));
  assert.ok(css.includes('.tf-half-sheet[data-open=\'true\']'));
  assert.ok(css.includes('body.clean-ui .tf-micro-hint'));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Swipeable Half-Sheets') && manualText.includes('Proximity Reveal Badges'));
  assert.ok(manualText.includes('50400'), 'Manual documents versionCode 50400');

  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(idx.includes(`v${pkg.version}`));

  const rel = fs.readFileSync(path.join(ROOT, 'RELEASE.md'), 'utf8');
  assert.ok(rel.includes('v5.4.0') && rel.includes('50400'));

  for (const relPath of ['ui/tf-clock-bar.js', 'ui/tf-hud-dock.js', 'ui/timeflow-view.js']) {
    const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `No external URLs allowed in ${relPath}`);
    assert.ok(!/geolocation/i.test(src), `No geolocation allowed in ${relPath}`);
  }
});
