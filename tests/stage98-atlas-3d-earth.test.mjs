import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { decodeWorldCountries } from '../render/projections.js';
import { createAtlas3DRenderer, geoToUnit3D } from '../render/atlas-webgl.js';
import { GRAPHICS_TIERS } from '../render/visual-engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMockWebGL2() {
  const deleted = { programs: 0, buffers: 0, textures: 0 };
  let drawElementsCount = 0;
  return {
    deleted,
    getDraws: () => drawElementsCount,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    BACK: 0x0405,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    UNSIGNED_SHORT: 0x1403,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE2: 0x84c2,
    isContextLost: () => false,
    createShader: () => ({}),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    deleteShader() {},
    createProgram: () => ({}),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    deleteProgram() { deleted.programs += 1; },
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData() {},
    deleteBuffer() { deleted.buffers += 1; },
    createTexture: () => ({}),
    deleteTexture() { deleted.textures += 1; },
    getAttribLocation: () => 0,
    getUniformLocation: (_, name) => ({ name }),
    useProgram() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    uniform1f() {},
    uniform1i() {},
    uniform2f() {},
    uniform3fv() {},
    activeTexture() {},
    bindTexture() {},
    viewport() {},
    clearColor() {},
    clear() {},
    enable() {},
    cullFace() {},
    drawElements() { drawElementsCount += 1; },
  };
}

function makeInspector(document, engine) {
  const dlg = document.createElement('dialog');
  const t = document.createElement('h2');
  const b = document.createElement('div');
  const c = document.createElement('button');
  dlg.append(t, b, c);
  return createInspectorController(dlg, t, b, c, engine.accuracy);
}

test('Stage 2 Atlas 3D: spherical WebGL Earth, exact ray-pick, pinch zoom, context recovery & cleanup', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const countries = decodeWorldCountries(topo110);
    const parentWrap = document.createElement('div');
    parentWrap.getBoundingClientRect = () => ({ width: 360, height: 220, left: 0, top: 0 });
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.getBoundingClientRect = () => ({ width: 360, height: 220, left: 0, top: 0 });
    parentWrap.appendChild(overlayCanvas);

    // Install mock WebGL2 onto injected rm-gl-canvas-layer
    const origCreate = document.createElement.bind(document);
    const mockGl = makeMockWebGL2();
    let glLayer = null;
    document.createElement = (tag) => {
      const el = origCreate(tag);
      if (String(tag).toLowerCase() === 'canvas' && !glLayer) {
        glLayer = el;
        el.getContext = (type) => (type === 'webgl2' ? mockGl : null);
      }
      return el;
    };

    let tappedCoords = null;
    let selectedSat = null;
    const atlas3d = createAtlas3DRenderer(overlayCanvas, countries, {
      onTapCoordinates(coords) { tappedCoords = coords; },
      onSelectOrbit(sat) { selectedSat = sat; },
    });
    document.createElement = origCreate;

    assert.ok(glLayer && glLayer.className.includes('rm-gl-canvas-layer'));
    atlas3d.resize();
    atlas3d.setState({
      mode: 'earth3d',
      showSurfaceTexture: true,
      showClouds: true,
      showNightLights: true,
      subsolar: { lat: 15, lon: 60 },
      orbitMarkers: [{ id: 'orb-iss', name: 'ISS', shortTag: 'ISS', lon: -120, lat: 20, inclinationDeg: 51.6, elevation_m: 408000 }],
    });
    assert.ok(mockGl.getDraws() >= 1, 'Expected WebGL2 drawElements call for 3D Earth sphere');

    // Focus instant on London (51.5N, -0.12W) and pick center pixel -> verify geographic coordinates
    atlas3d.focusOn(-0.12, 51.5, 1.4, { instant: true });
    overlayCanvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 180, clientY: 110 });
    overlayCanvas.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 180, clientY: 110 });
    assert.ok(tappedCoords, 'Center tap on 3D globe must return geographic lat/lon');
    assert.ok(Math.abs(tappedCoords.lat - 51.5) < 0.25);
    assert.ok(Math.abs(tappedCoords.lon - (-0.12)) < 0.25);

    // Tap directly over elevated 3D ISS satellite (after focusing over it) -> hits satellite selector
    atlas3d.focusOn(-120, 20, 1.0, { instant: true });
    overlayCanvas.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: 180, clientY: 110 });
    overlayCanvas.dispatchEvent({ type: 'pointerup', pointerId: 2, clientX: 180, clientY: 110 });
    assert.equal(selectedSat?.id, 'orb-iss');

    // Two-finger pinch zoom increases zoom factor cleanly
    const prevZoom = atlas3d.getCameraState().zoom;
    overlayCanvas.dispatchEvent({ type: 'pointerdown', pointerId: 10, clientX: 140, clientY: 110 });
    overlayCanvas.dispatchEvent({ type: 'pointerdown', pointerId: 11, clientX: 220, clientY: 110 });
    overlayCanvas.dispatchEvent({ type: 'pointermove', pointerId: 11, clientX: 260, clientY: 110 });
    overlayCanvas.dispatchEvent({ type: 'pointerup', pointerId: 11, clientX: 260, clientY: 110 });
    overlayCanvas.dispatchEvent({ type: 'pointerup', pointerId: 10, clientX: 140, clientY: 110 });
    assert.ok(atlas3d.getCameraState().zoom > prevZoom, 'Two-finger pinch spread must zoom in');

    // WebGL context loss drops smoothly to Canvas 2D fallback & frees GL handles
    glLayer.dispatchEvent({ type: 'webglcontextlost', preventDefault() {} });
    assert.equal(atlas3d.getDiagnostics().api, 'canvas2d');
    assert.ok(mockGl.deleted.programs >= 1 && mockGl.deleted.buffers >= 1);

    // Context restore recovers WebGL2 seamlessly
    glLayer.dispatchEvent({ type: 'webglcontextrestored' });
    assert.equal(atlas3d.getDiagnostics().api, 'webgl2');

    // Unit vector helper sanity
    const vEq = geoToUnit3D(0, 0, 1);
    assert.ok(Math.abs(vEq[0] - 1) < 1e-6 && Math.abs(vEq[2]) < 1e-6);

    atlas3d.destroy();
  });
});

test('Stage 2 Atlas UI: preserves state across 3D Earth <-> Equal Earth <-> WGS84 Slice & tier cycling', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const toast = createToastController(document.createElement('div'));
    const inspector = makeInspector(document, engine);
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    document.body.appendChild(panel);

    const view = mountAtlasView(panel, { engine, countriesTopo: topo110, inspector, toast, exportDialog: null });
    try {
      const originSel = panel.querySelector('#atlas-origin');
      const initialOrigin = originSel.value;

      // Default mode starts on 3D Earth
      assert.ok(panel.querySelector('#atlas-proj-chip').textContent.includes('3D EARTH'));
      assert.ok(panel.querySelector('[data-proj="earth3d"]').classList.contains('active'));

      // Switch to Equal Earth 2D projection and verify state preserved
      panel.querySelector('[data-proj="equalEarth"]').dispatchEvent({ type: 'click' });
      assert.equal(panel.querySelector('#atlas-proj-chip').textContent, 'EQUAL EARTH');
      assert.equal(panel.querySelector('#atlas-origin').value, initialOrigin);

      // Switch to WGS84 Meridian Slice and back to 3D Earth
      panel.querySelector('#atlas-vp-view-geo').dispatchEvent({ type: 'click' });
      assert.equal(panel.querySelector('#atlas-geodesy-stage-wrap').style.display, '');
      panel.querySelector('#atlas-vp-view-globe').dispatchEvent({ type: 'click' });
      panel.querySelector('[data-proj="earth3d"]').dispatchEvent({ type: 'click' });
      assert.ok(panel.querySelector('#atlas-proj-chip').textContent.includes('3D EARTH'));

      // Graphics tier toggles cleanly without disturbing metric outputs
      const tierBtn = panel.querySelector('#atlas-tier-btn');
      const beforeTier = tierBtn.textContent;
      tierBtn.dispatchEvent({ type: 'click' });
      assert.notEqual(tierBtn.textContent, beforeTier);
      assert.ok(tierBtn.textContent.includes(GRAPHICS_TIERS.HIGH) || tierBtn.textContent.includes('High'));

      // Offline SW precache & no external URL check
      const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      assert.ok(sw.includes("'./render/atlas-webgl.js'"));
      const src = fs.readFileSync(path.join(ROOT, 'render/atlas-webgl.js'), 'utf8');
      assert.ok(!/https?:\/\//i.test(src), 'render/atlas-webgl.js must remain strictly offline');
    } finally {
      view.destroy();
    }
  });
});
