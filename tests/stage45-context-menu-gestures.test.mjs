import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import {
  getContextMenuActions,
  computeClampedMenuPosition,
} from '../ui/timeflow-context-menu.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeSpyCanvas(width = 360, height = 500) {
  const listeners = new Map();
  const gradientStub = () => ({ addColorStop() {} });
  const ctx = {
    canvas: null,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    globalAlpha: 1,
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
    setLineDash() {},
    measureText: (txt) => ({ width: String(txt ?? '').length * 6.4 }),
    fillText() {},
    createLinearGradient: gradientStub,
    createRadialGradient: gradientStub,
  };
  const canvas = {
    width,
    height,
    style: {},
    parentElement: {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height, right: width, bottom: height }),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height, right: width, bottom: height }),
    getContext: () => ctx,
    setPointerCapture() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
    dispatchEvent(evt) {
      const e = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        ...evt,
      };
      for (const fn of [...(listeners.get(e.type) ?? [])]) {
        fn(e);
      }
      return e;
    },
  };
  ctx.canvas = canvas;
  return canvas;
}

test('Stage 5.2-3 pure helpers: category-filtered actions & narrow-portrait menu clamping', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const catalog = engine.ephemeris.listBodies();
  const byId = (id) => catalog.find((b) => b.id === id);

  // Earth has Moon -> gets Show Moons (1), no Follow Parent
  const earthAct = getContextMenuActions(byId('earth'), { catalog });
  assert.equal(earthAct.primaryActions.length, 5);
  assert.deepEqual(
    earthAct.primaryActions.map((a) => a.id),
    ['zoom-in', 'zoom-out', 'track', 'compare', 'info'],
  );
  assert.ok(earthAct.secondaryActions.some((a) => a.id === 'show-moons' && a.moonCount === 1));
  assert.ok(!earthAct.secondaryActions.some((a) => a.id === 'follow-parent'));

  // Venus has NO catalog moons -> Show Moons must NOT appear
  const venusAct = getContextMenuActions(byId('venus'), { catalog });
  assert.ok(!venusAct.secondaryActions.some((a) => a.id === 'show-moons'));

  // Saturn gets Show Moons (2+) AND Ring Plane View
  const saturnAct = getContextMenuActions(byId('saturn'), { catalog });
  assert.ok(saturnAct.secondaryActions.some((a) => a.id === 'show-moons' && a.moonCount >= 2));
  assert.ok(saturnAct.secondaryActions.some((a) => a.id === 'inspect-rings'));

  // Titan is a moon of Saturn -> gets Follow Saturn, NO Show Moons
  const titanAct = getContextMenuActions(byId('titan'), { catalog, hostMeta: byId('saturn') });
  assert.ok(titanAct.secondaryActions.some((a) => a.id === 'follow-parent' && a.label.includes('Saturn')));
  assert.ok(!titanAct.secondaryActions.some((a) => a.id === 'show-moons'));

  // ISS is LEO spacecraft -> Mission Info + Follow Earth
  const issAct = getContextMenuActions(byId('iss'), { catalog, hostMeta: byId('earth') });
  assert.ok(issAct.secondaryActions.some((a) => a.id === 'mission-info'));
  assert.ok(issAct.secondaryActions.some((a) => a.id === 'follow-parent' && a.label.includes('Earth')));

  // Halley comet -> Comet Tail View; Bennu asteroid -> Orbital Elements; Sun -> no View Orbit
  const halleyAct = getContextMenuActions(byId('halley'), { catalog });
  assert.ok(halleyAct.secondaryActions.some((a) => a.id === 'tail-view'));
  const bennuAct = getContextMenuActions(byId('bennu'), { catalog });
  assert.ok(bennuAct.secondaryActions.some((a) => a.id === 'orbital-info'));
  const sunAct = getContextMenuActions(byId('sun'), { catalog });
  assert.ok(!sunAct.secondaryActions.some((a) => a.id === 'view-orbit'));

  // Narrow mobile viewport (340x500) edge-clamping prevents clipping from every corner
  for (const [ax, ay] of [
    [2, 2],
    [336, 495],
    [338, 12],
    [10, 495],
    [900, 900],
  ]) {
    const pos = computeClampedMenuPosition({
      anchorX: ax,
      anchorY: ay,
      stageWidth: 340,
      stageHeight: 500,
      menuWidth: 244,
      menuHeight: 265,
      margin: 8,
    });
    assert.ok(pos.left >= 8, `left=${pos.left} must respect margin >= 8`);
    assert.ok(pos.top >= 8, `top=${pos.top} must respect margin >= 8`);
    assert.ok(pos.left + pos.maxWidth <= 332, `right=${pos.left + pos.maxWidth} must fit <= 332`);
    assert.ok(pos.top + pos.maxHeight <= 492, `maxHeight fits cleanly inside stage`);
  }
});

test('Stage 5.2-3 canvas gestures: 450ms long-press, overlap disambiguation, drag/pinch cancel & contextmenu', async () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const canvas = makeSpyCanvas(380, 520);

  const taps = [];
  const longPresses = [];
  const gestureStarts = [];

  const renderer = createTimeflowRenderer(canvas, engine, {
    onSelectBody: (id, cands) => taps.push({ id, cands }),
    onLongPressBody: (payload) => longPresses.push(payload),
    onCanvasGestureStart: (info) => gestureStarts.push(info),
  });

  try {
    const split = engine.time.createSplitEpoch(2451545.0);
    const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;
    renderer.resize();
    // Zoom to regional Earth-Moon distance (0.16 AU) where Moon becomes visible and clusters closely with Earth
    renderer.camera.setState({ focusId: 'earth', scaleMode: 'enhanced', distance: 0.16 });
    renderer.setSnapshot(snap);

    const earthItem = renderer.getProjectedBodies().find((p) => p.body.id === 'earth');
    assert.ok(earthItem && earthItem.proj.visible, 'Earth must be projected in solar overview');
    const ex = earthItem.proj.x;
    const ey = earthItem.proj.y;

    // 1. Overlapping candidates near Earth should include Earth and Moon at Solar Overview
    const hitCands = renderer.getHitCandidatesAt(ex, ey, { radiusPx: 36 });
    assert.ok(hitCands.some((c) => c.id === 'earth'), 'Earth present in candidate hit cluster');
    assert.ok(hitCands.some((c) => c.id === 'moon'), 'Moon overlaps inside 36px touch cluster at overview');
    assert.ok(hitCands.length >= 2, `Expected >=2 overlapping candidates near Earth, got ${hitCands.length}`);

    // 2. 450ms Long-press fires onLongPressBody with cluster & releasing pointer does NOT double-fire tap
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: ex, clientY: ey });
    assert.equal(longPresses.length, 0, 'Must not fire before 450ms');
    await new Promise((r) => setTimeout(r, 490));
    assert.equal(longPresses.length, 1, '450ms hold triggers long-press inspect payload');
    assert.equal(longPresses[0].triggerType, 'longpress');
    assert.ok(longPresses[0].candidates.length >= 2, 'Payload preserves overlapping candidate list');

    const tapsBeforeLift = taps.length;
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: ex, clientY: ey });
    assert.equal(taps.length, tapsBeforeLift, 'Releasing after long-press must NOT fire onSelectBody');

    // 3. Moving >= 9px cancels pending long-press
    const lpAfterHold = longPresses.length;
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: ex, clientY: ey });
    canvas.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: ex + 16, clientY: ey });
    await new Promise((r) => setTimeout(r, 480));
    assert.equal(longPresses.length, lpAfterHold, 'Dragging >= 9px cancels long-press timer');
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 2, clientX: ex + 16, clientY: ey });

    // 4. Two-finger pinch cancels pending long-press
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 3, clientX: ex, clientY: ey });
    canvas.dispatchEvent({ type: 'pointerdown', pointerId: 4, clientX: ex + 30, clientY: ey });
    await new Promise((r) => setTimeout(r, 480));
    assert.equal(longPresses.length, lpAfterHold, 'Two-finger pinch cancels long-press timer');
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 4, clientX: ex + 30, clientY: ey });
    canvas.dispatchEvent({ type: 'pointerup', pointerId: 3, clientX: ex, clientY: ey });

    // 5. Desktop right-click contextmenu prevents default & fires immediately
    const ctxEvt = canvas.dispatchEvent({ type: 'contextmenu', clientX: ex, clientY: ey });
    assert.equal(ctxEvt.defaultPrevented, true, 'contextmenu must call preventDefault()');
    assert.equal(longPresses.length, lpAfterHold + 1);
    assert.equal(longPresses[longPresses.length - 1].triggerType, 'contextmenu');
    assert.ok(gestureStarts.length >= 1, 'Pointer interactions emit gesture-start hook for auto-dismissal');
  } finally {
    renderer.destroy();
  }
});

test('Stage 5.2-3 UI integration: Actions button, disambiguation switching, More drawer, Favourites, Escape & v5.1.3 parity', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const origCreate = document.createElement.bind(document);
    document.createElement = (tag) => {
      const el = origCreate(tag);
      if (tag === 'canvas') {
        el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 380, height: 500, right: 380, bottom: 500 });
        el.parentElement = { clientWidth: 380, clientHeight: 500 };
      }
      return el;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    const toasts = [];
    const memStore = new Map();
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast: (msg) => toasts.push(msg),
        exportDialog: { async exportFile() {}, open() {} },
        storageAdapter: {
          get: (k) => memStore.get(k) ?? null,
          set: (k, v) => memStore.set(k, v),
        },
      });
      view.onShow();

      const ctxBtn = tfEl.querySelector('#tf-context-btn');
      assert.ok(ctxBtn, 'Accessible Actions button (#tf-context-btn) present on Quick Bar');

      const stageBox = tfEl.querySelector('#tf-canvas-stage');
      stageBox.clientWidth = 360;
      stageBox.clientHeight = 500;

      // Open context menu programmatically with overlapping Earth/Moon/ISS cluster on portrait stage
      const opened = view.openObjectMenu({
        bodyId: 'earth',
        candidates: [
          { id: 'earth', name: 'Earth' },
          { id: 'moon', name: 'Moon' },
          { id: 'iss', name: 'ISS (Zarya)' },
        ],
        x: 325,
        y: 470,
        stageWidth: 360,
        stageHeight: 500,
      });
      assert.equal(opened, true);
      assert.equal(view.getContextMenuState().isOpen, true);

      const menuEl = tfEl.querySelector('#tf-context-menu');
      assert.ok(menuEl, '#tf-context-menu mounted inside #tf-canvas-stage');
      assert.ok(menuEl.querySelector('.tf-ctx-guide.guide-points'), 'Context menu includes inline guide points');
      assert.ok(parseInt(menuEl.style.left, 10) + 244 <= 352, `Menu clamped inside right edge (${menuEl.style.left})`);
      assert.ok(parseInt(menuEl.style.top, 10) >= 8, `Menu top clamped (${menuEl.style.top})`);

      // Disambiguate: click ISS candidate pill -> menu stays open & updates category/secondary tools for ISS
      const issPill = menuEl.querySelector('[data-tfctx-candidate="iss"]');
      assert.ok(issPill, 'Disambiguation pill for ISS must exist');
      issPill.click();
      assert.equal(view.getContextMenuState().activeBodyId, 'iss');
      assert.equal(tfEl.querySelector('#tf-body-select').value, 'iss');

      // Toggle More drawer -> ISS shows Mission Info & Follow Earth (NOT Show Moons)
      menuEl.querySelector('#tf-ctx-more-toggle').click();
      assert.ok(menuEl.querySelector('[data-tfctx-action="mission-info"]'), 'ISS has Mission Info action');
      assert.ok(menuEl.querySelector('[data-tfctx-action="follow-parent"]'), 'ISS has Follow Earth action');
      assert.equal(menuEl.querySelector('[data-tfctx-action="show-moons"]'), null, 'ISS must not have Show Moons');

      // Toggle Favourite persists ISS & keeps menu open cleanly
      menuEl.querySelector('[data-tfctx-action="toggle-favourite"]').click();
      assert.ok(view.getFavourites().includes('iss'), 'ISS added to favourites');
      assert.equal(view.getContextMenuState().isOpen, true, 'Toggle favourite keeps menu open to confirm state');

      // Toggle Track Object keeps menu open & activates Track Object
      menuEl.querySelector('[data-tfctx-action="track"]').click();
      assert.equal(view.isTrackingObject(), true);

      // Escape dismisses menu cleanly
      document.dispatchEvent({ type: 'keydown', key: 'Escape' });
      assert.equal(view.getContextMenuState().isOpen, false, 'Escape dismisses floating context menu');

      // Reopen via accessible Actions button, switch to Saturn, Zoom In closes menu & focuses Saturn rings
      ctxBtn.click();
      assert.equal(view.getContextMenuState().isOpen, true);
      tfEl.querySelector('#tf-body-select').value = 'saturn';
      tfEl.querySelector('#tf-body-select').dispatchEvent({ type: 'change' });
      // Menu refreshes with Saturn
      assert.equal(tfEl.querySelector('#tf-ctx-title').textContent, 'Saturn');
      tfEl.querySelector('[data-tfctx-action="zoom-in"]').click();
      assert.equal(view.getContextMenuState().isOpen, false, 'Zoom In closes context menu');
      assert.equal(view.getCameraState().focusId, 'saturn', 'Zoom In focuses Saturn');

      // Assert sw.js & v5.1.3 cross-file parity
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      assert.ok(maj * 10000 + min * 100 + pat >= 50103, `Expected >= 5.1.3, got ${pkg.version}`);
      const swTxt = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
      assert.ok(swTxt.includes('./ui/timeflow-context-menu.js'), 'sw.js must precache ui/timeflow-context-menu.js');
      assert.ok(swTxt.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'index.html'), 'utf8').includes(`v${pkg.version}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
