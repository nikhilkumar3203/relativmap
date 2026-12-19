import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRelativEngine } from '../core/engine.js';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { computeEclipseOccluders } from '../render/shadow-solver.js';
import {
  SPACECRAFT_ARCHETYPES,
  resolveSpacecraftMeshKey,
  buildSpacecraftMeshByType,
} from '../render/meshes/spacecraft-meshes.js';
import {
  createTimeflowHybridRenderer,
  GRAPHICS_TIERS,
  buildSpacecraftMesh,
} from '../render/timeflow-webgl.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { createTextureManager } from '../render/texture-manager.js';
import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function createMockCanvas(width = 360, height = 520) {
  const spy = { strokes: [] };
  const ctx = {
    canvas: { width, height },
    font: '11px sans-serif',
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'top',
    globalAlpha: 1,
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    clip() {},
    rect() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    strokeRect() {},
    fill() {},
    fillRect() {},
    clearRect() {},
    setLineDash() {},
    measureText: (t) => ({ width: String(t).length * 6.5 }),
    fillText() {},
    stroke() {
      spy.strokes.push({ strokeStyle: this.strokeStyle, lineWidth: this.lineWidth });
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return {
    width,
    height,
    style: {},
    clientWidth: width,
    clientHeight: height,
    parentElement: {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener() {},
    removeEventListener() {},
    _spy: spy,
  };
}

function makeHudAndGlCanvases(width = 360, height = 520) {
  const hudCanvas = createMockCanvas(width, height);
  const stats = {
    drawCalls: [],
    programs: 0,
    deletedPrograms: 0,
    buffers: 0,
    deletedBuffers: 0,
    vaos: 0,
    deletedVaos: 0,
  };
  let boundProg = null;
  let nextProgUniforms = new Map();
  let curUniformState = {};

  const gl = {
    ARRAY_BUFFER: 34962,
    ELEMENT_ARRAY_BUFFER: 34963,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    UNSIGNED_SHORT: 5123,
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    COLOR_BUFFER_BIT: 16384,
    DEPTH_BUFFER_BIT: 256,
    DEPTH_TEST: 2929,
    BLEND: 3042,
    CULL_FACE: 2884,
    LEQUAL: 515,
    SRC_ALPHA: 770,
    ONE_MINUS_SRC_ALPHA: 771,
    ONE: 1,
    TRIANGLES: 4,
    TRIANGLE_STRIP: 5,
    LINES: 1,
    POINTS: 0,
    TEXTURE0: 33984,
    TEXTURE1: 33985,
    TEXTURE2: 33986,
    TEXTURE_2D: 3553,
    createShader: (type) => ({ type }),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: () => {},
    createProgram: () => {
      stats.programs += 1;
      const p = { id: stats.programs };
      nextProgUniforms.set(p, {});
      return p;
    },
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: () => { stats.deletedPrograms += 1; },
    createBuffer: () => {
      stats.buffers += 1;
      return { id: stats.buffers };
    },
    bindBuffer: () => {},
    bufferData: () => {},
    deleteBuffer: () => { stats.deletedBuffers += 1; },
    createTexture: () => ({ id: Math.random() }),
    deleteTexture: () => {},
    pixelStorei: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    generateMipmap: () => {},
    createVertexArray: () => {
      stats.vaos += 1;
      return { id: stats.vaos };
    },
    bindVertexArray: () => {},
    deleteVertexArray: () => { stats.deletedVaos += 1; },
    getAttribLocation: (_p, name) => String(name).length % 7,
    enableVertexAttribArray: () => {},
    disableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    getUniformLocation: (prog, name) => ({ prog, name }),
    useProgram: (prog) => {
      boundProg = prog;
      curUniformState = nextProgUniforms.get(prog) ?? {};
    },
    uniform1i: (loc, v) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = v; },
    uniform1f: (loc, v) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = v; },
    uniform2f: (loc, a, b) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = [a, b]; },
    uniform3f: (loc, a, b, c) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = [a, b, c]; },
    uniform4f: (loc, a, b, c, d) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = [a, b, c, d]; },
    uniform3fv: (loc, v) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = Array.from(v); },
    uniformMatrix3fv: (loc, _t, v) => { if (loc?.prog) nextProgUniforms.get(loc.prog)[loc.name] = Array.from(v); },
    activeTexture: () => {},
    bindTexture: () => {},
    viewport: () => {},
    clearColor: () => {},
    clearDepth: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    depthFunc: () => {},
    depthMask: () => {},
    blendFunc: () => {},
    getParameter: () => 4096,
    getExtension: () => null,
    drawArrays: () => {},
    drawElements: (mode, count) => {
      stats.drawCalls.push({
        progId: boundProg?.id ?? null,
        mode,
        count,
        uniforms: { ...curUniformState },
      });
    },
  };

  const glCanvas = {
    width,
    height,
    style: {},
    clientWidth: width,
    clientHeight: height,
    parentElement: {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    },
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
  };
  return { hudCanvas, glCanvas, gl, stats };
}

test('Stage 5.6 (Gemini Neon Stage 4) Missions & Minor-Moons catalog, New Horizons flyby, Parker Sun Dive & strict null honesty', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const catalog = engine.ephemeris.listBodies();

  assert.equal(catalog.length, 47);

  const expectedIds = [
    'phobos', 'deimos',
    'miranda', 'ariel', 'titania', 'oberon',
    'charon',
    'voyager-2', 'cassini', 'new-horizons', 'parker-solar-probe',
  ];
  for (const id of expectedIds) {
    assert.ok(catalog.some((b) => b.id === id), `Catalog includes ${id}`);
    assert.equal(engine.timeflowProfiles.hasProfile(id), true, `Curated 7-section profile includes ${id}`);
  }

  // Zero external URLs across Stage 4 JSON/JS assets
  for (const rel of [
    'data/timeflow-missions.json',
    'render/shadow-solver.js',
    'render/meshes/spacecraft-meshes.js',
    'render/shaders/sphere-v2.js',
    'render/shaders/atmos-shell.js',
  ]) {
    const src = readFileSync(join(ROOT_DIR, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `${rel} contains zero external URLs`);
  }

  // 'Oumuamua preserves kind:'comet' while suppressing fake cometary tail/coma
  const oumMeta = engine.ephemeris.getBody('oumuamua');
  assert.equal(oumMeta.kind, 'comet');
  assert.equal(oumMeta.suppressCometTail, true);

  // Strict null honesty for spacecraft unmeasured bulk density / axial tilt / spin
  const pspProf = engine.timeflowProfiles.buildObjectProfile('parker-solar-probe').value;
  assert.equal(pspProf.physicalProperties.meanDensity_kgm3, null);
  assert.equal(pspProf.physicalProperties.axialTilt_deg, null);

  // New Horizons passes Pluto within ~13,700 km (< 25,000 km) on July 14, 2015 11:49 UTC
  const nhJd = Date.parse('2015-07-14T11:49:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const nhSplit = engine.time.normalizeSplitEpoch(Math.floor(nhJd), nhJd - Math.floor(nhJd));
  const nhRel = engine.ephemeris.evaluateRelativeGeometry('new-horizons', 'pluto', nhSplit).value;
  assert.ok(nhRel.distance_km < 25000, `NH-Pluto 2015 flyby must be < 25,000 km (got ${nhRel.distance_km.toFixed(1)} km)`);

  // Parker Solar Probe Perihelion #22 reaches < 0.05 AU & > 185 km/s on Dec 24, 2024 11:53 UTC
  const pspJd = Date.parse('2024-12-24T11:53:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const pspSplit = engine.time.normalizeSplitEpoch(Math.floor(pspJd), pspJd - Math.floor(pspJd));
  const pspAll = engine.ephemeris.getAllStatesAtEpoch(pspSplit).value;
  const pspState = pspAll.bodies['parker-solar-probe'];
  assert.ok(pspState.heliocentricDist_AU < 0.05, `Parker perihelion < 0.05 AU (got ${pspState.heliocentricDist_AU})`);
  assert.ok(pspState.speed_kms > 185, `Parker speed > 185 km/s (got ${pspState.speed_kms})`);

  // Cassini stays flagged isArtificial around Saturn & stale ISS reports transparent referenceOrbitLabel
  assert.equal(pspAll.bodies.cassini.isArtificial, true);
  assert.equal(engine.ephemeris.getBody('cassini').parentId, 'saturn');
  const casSatDist_km = engine.ephemeris.evaluateRelativeGeometry('cassini', 'saturn', pspSplit).value.distance_km;
  assert.ok(casSatDist_km > 100000 && casSatDist_km < 3000000, `Cassini-Saturn separation inside Saturn tour orbit (${casSatDist_km.toFixed(0)} km)`);
  const ep1950 = engine.time.calendarToSplitJD({ year: 1950, month: 6, day: 15, hour: 12 });
  const issFar = engine.ephemeris.getAllStatesAtEpoch(ep1950).value.bodies.iss;
  assert.equal(issFar.validityStatus, 'educational');
  assert.equal(issFar.referenceOrbitLabel, 'Reference Orbit (Approximate LEO Shell)');
});

test('Stage 5.6 Analytic Mutual Eclipse & Transit Solver (ecl-2024 Solar, lun-2025 Lunar Red Umbra, Galilean Jupiter Transit)', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const catalog = engine.ephemeris.listBodies();

  // 1. April 8, 2024 Total Solar Eclipse: Moon umbra falls on Earth
  const eclJd = Date.parse('2024-04-08T18:17:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const eclSplit = engine.time.normalizeSplitEpoch(Math.floor(eclJd), eclJd - Math.floor(eclJd));
  const eclSnap = engine.ephemeris.getAllStatesAtEpoch(eclSplit).value;
  const eclItems = Object.entries(eclSnap.bodies).map(([id, st]) => ({ body: catalog.find((b) => b.id === id), st }));
  const earthOcc = computeEclipseOccluders({
    targetItem: eclItems.find((x) => x.body.id === 'earth'),
    allItems: eclItems,
    sunWorld_m: eclSnap.bodies.sun.rVec,
  });
  assert.ok(earthOcc.count >= 1, 'Solar eclipse solver detects Moon occluder');
  assert.equal(earthOcc.activeNames[0], 'Moon');
  assert.equal(earthOcc.umbraMeta[1], 0.0, 'Solar eclipse on Earth has no red lunar-eclipse tint');
  assert.ok(earthOcc.umbraMeta[0] > 0 && earthOcc.umbraMeta[0] < 0.05, `Moon umbra stays physically narrow (${earthOcc.umbraMeta[0]})`);

  // 2. March 14, 2025 Total Lunar Eclipse: Earth's wide coppery-red umbra engulfs the Moon
  const lunJd = Date.parse('2025-03-14T06:58:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const lunSplit = engine.time.normalizeSplitEpoch(Math.floor(lunJd), lunJd - Math.floor(lunJd));
  const lunSnap = engine.ephemeris.getAllStatesAtEpoch(lunSplit).value;
  const lunItems = Object.entries(lunSnap.bodies).map(([id, st]) => ({ body: catalog.find((b) => b.id === id), st }));
  const moonOcc = computeEclipseOccluders({
    targetItem: lunItems.find((x) => x.body.id === 'moon'),
    allItems: lunItems,
    sunWorld_m: lunSnap.bodies.sun.rVec,
  });
  assert.ok(moonOcc.count >= 1, 'Lunar eclipse solver detects Earth occluder');
  assert.equal(moonOcc.activeNames[0], 'Earth');
  assert.equal(moonOcc.umbraMeta[1], 1.0, 'Earth-on-Moon eclipse sets redTint = 1.0 for Rayleigh copper refraction');
  assert.ok(moonOcc.umbraMeta[0] > 1.8, 'Earth umbra is larger than the Moon diameter');

  // 3. Galilean shadow transit geometry across Jupiter
  const jupMeta = catalog.find((b) => b.id === 'jupiter');
  const ioMeta = catalog.find((b) => b.id === 'io');
  const sunWorld = [0, 0, 0];
  const jupPos = [5.2 * 1.495978707e11, 0, 0];
  const ioPos = [jupPos[0] - 4.217e8, 0, 0];
  const jupOcc = computeEclipseOccluders({
    targetItem: { body: jupMeta, st: { rVec: jupPos } },
    allItems: [
      { body: jupMeta, st: { rVec: jupPos } },
      { body: ioMeta, st: { rVec: ioPos } },
    ],
    sunWorld_m: sunWorld,
  });
  assert.equal(jupOcc.count, 1);
  assert.equal(jupOcc.activeNames[0], 'Io');
  assert.ok(jupOcc.posPen[3] > jupOcc.umbraMeta[0] && jupOcc.umbraMeta[0] > 0);
});

test('Stage 5.6 Bespoke 7-Archetype Spacecraft Meshes, WebGL Shader Uniforms, Atmosphere Rim, Ring Shadow & Oumuamua Suppression', async () => {
  assert.equal(SPACECRAFT_ARCHETYPES.length, 7);
  const indexCounts = new Set();
  for (const key of SPACECRAFT_ARCHETYPES) {
    const mesh = buildSpacecraftMeshByType(key);
    assert.ok(mesh.positions instanceof Float32Array && mesh.positions.length >= 90, `Spacecraft ${key} has rich 3D geometry`);
    assert.equal(mesh.normals.length, mesh.positions.length);
    assert.equal((mesh.uvs.length / 2), (mesh.positions.length / 3));
    assert.ok(mesh.indexCount >= 48);
    indexCounts.add(mesh.indexCount);
  }
  assert.ok(indexCounts.size >= 5, 'Distinct spacecraft families produce distinct 3D mesh structures');
  assert.equal(resolveSpacecraftMeshKey('voyager-1'), 'voyager');
  assert.equal(resolveSpacecraftMeshKey('voyager-2'), 'voyager');
  assert.equal(resolveSpacecraftMeshKey('parker-solar-probe'), 'parker-solar-probe');
  assert.ok(buildSpacecraftMesh('jwst').indexCount !== buildSpacecraftMesh('parker-solar-probe').indexCount);

  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { hudCanvas, glCanvas, gl, stats } = makeHudAndGlCanvases(360, 520);
    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.HIGH,
    });
    const texMgr = createTextureManager({ initialTier: GRAPHICS_TIERS.HIGH });
    renderer.setTextureProvider(texMgr);

    try {
      renderer.resize();
      // Earth Close-Up: detail micro-noise + ocean glint + volumetric atmosphere limb + sun corona
      const j2000Snap = engine.ephemeris.getAllStatesAtEpoch(engine.time.presets.J2000).value;
      const earthMeta = engine.ephemeris.getBody('earth');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'earth', bodyMeta: earthMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'earth' });
      renderer.setSnapshot(j2000Snap);

      const earthDraw = stats.drawCalls.find((d) => d.uniforms.uOceanGlint > 0 && d.uniforms.uIsSun === 0);
      assert.ok(earthDraw, 'Earth Close-Up receives ocean specular glint uniform');
      assert.ok(earthDraw.uniforms.uDetailStrength > 0, 'Earth Close-Up enables procedural fBm micro-detail');
      assert.ok(stats.drawCalls.some((d) => d.uniforms.uIsCorona === 0 && d.uniforms.uShellRadius > 0), 'Volumetric atmosphere limb shader runs in High/Balanced tier');

      // Saturn Close-Up: analytic ring-on-planet shadow uniforms
      stats.drawCalls.length = 0;
      const satMeta = engine.ephemeris.getBody('saturn');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'saturn', bodyMeta: satMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'saturn' });
      renderer.setSnapshot(j2000Snap);
      const satDraw = stats.drawCalls.find((d) => d.uniforms.uHasRingShadow === 1.0);
      assert.ok(satDraw, 'Saturn Close-Up enables analytic ring-on-planet shadow projection');
      assert.ok(Array.isArray(satDraw.uniforms.uRingShadowRadii) && satDraw.uniforms.uRingShadowRadii[1] > 2.0);

      // Parker Solar Probe Perihelion #22: bespoke mesh + glowing TPS heat shield
      const pspJd = Date.parse('2024-12-24T11:53:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
      const pspSnap = engine.ephemeris.getAllStatesAtEpoch(engine.time.normalizeSplitEpoch(Math.floor(pspJd), pspJd - Math.floor(pspJd))).value;
      const pspMeta = engine.ephemeris.getBody('parker-solar-probe');
      const pspMesh = buildSpacecraftMeshByType('parker-solar-probe');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'parker-solar-probe', bodyMeta: pspMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'parker-solar-probe' });
      stats.drawCalls.length = 0;
      renderer.setSnapshot(pspSnap);
      const pspDraw = stats.drawCalls.find((d) => d.uniforms.uCraftMode === 1.0 && d.count === pspMesh.indexCount);
      assert.ok(pspDraw, 'Parker Solar Probe renders its bespoke TPS heat-shield 3D mesh');
      assert.ok(pspDraw.uniforms.uCraftHeatGlow > 0.8, `Parker TPS shield glows near sun (got ${pspDraw.uniforms.uCraftHeatGlow})`);

      // 1I/'Oumuamua suppresses cometary coma/tail both in WebGL AND Canvas 2D fallback
      const oumJd = 2458006.007;
      const oumSnap = engine.ephemeris.getAllStatesAtEpoch(engine.time.normalizeSplitEpoch(Math.floor(oumJd), oumJd - Math.floor(oumJd))).value;
      const oumMeta = engine.ephemeris.getBody('oumuamua');
      renderer.camera.applyZoomLevel('closeup', { focusId: 'oumuamua', bodyMeta: oumMeta, viewportWidth: 360, viewportHeight: 520 });
      renderer.setOptions({ select: 'oumuamua' });
      stats.drawCalls.length = 0;
      renderer.setSnapshot(oumSnap);
      assert.equal(stats.drawCalls.some((d) => d.uniforms.uIsCometTail === 1.0), false, 'Oumuamua suppresses WebGL comet coma disc');

      const c2d = createMockCanvas(360, 520);
      const r2d = createTimeflowRenderer(c2d, engine, {});
      r2d.resize();
      r2d.camera.applyZoomLevel('closeup', { focusId: 'oumuamua', bodyMeta: oumMeta, viewportWidth: 360, viewportHeight: 520 });
      r2d.setOptions({ select: 'oumuamua' });
      r2d.setSnapshot(oumSnap);
      assert.equal(c2d._spy.strokes.some((s) => String(s.strokeStyle).includes('56, 189, 248') && s.lineWidth > 1), false, 'Oumuamua suppresses Canvas 2D ion tail');
      r2d.destroy();
    } finally {
      texMgr.disposeAll(gl);
      renderer.destroy();
      assert.equal(stats.deletedPrograms, stats.programs, 'Every GL program cleanly deleted on destroy()');
      assert.equal(stats.deletedBuffers, stats.buffers, 'Every GL buffer cleanly deleted on destroy()');
      assert.equal(stats.deletedVaos, stats.vaos, 'Every GL VAO cleanly deleted on destroy()');
    }
  });
});

test('Stage 5.6 (>= v5.6.0 / versionCode 50600) Version, Offline Precache, User Manual, README & Quick Epochs UI Parity', async () => {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 50600);
  assert.equal(MANUAL_VERSION, pkg.version);

  const html = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes(`v${pkg.version}`));

  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`));
  for (const rel of [
    './data/timeflow-missions.json',
    './render/shadow-solver.js',
    './render/meshes/spacecraft-meshes.js',
    './render/shaders/sphere-v2.js',
    './render/shaders/atmos-shell.js',
  ]) {
    assert.ok(sw.includes(`'${rel}'`), `sw.js missing ${rel}`);
  }

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  assert.ok(tfChapter.guidePoints.some((g) => g.includes('47 real Solar System bodies')));
  assert.ok(JSON.stringify(tfChapter).includes('Mutual Eclipses'));

  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const { container } = { container: document.createElement('section') };
    document.body.appendChild(container);
    const noopInspector = { makeBadgeButton: () => document.createElement('button') };
    const view = mountTimeflowView(container, { engine, inspector: noopInspector, toast: () => {} });
    try {
      assert.equal(container.querySelector('#tf-count-lbl').textContent, '47');
      for (const eid of ['lun-2025', 'cas-2009', 'nh-2015', 'psp-2024']) {
        assert.ok(container.querySelector(`[data-tfevent="${eid}"]`), `Missing quick epoch button ${eid}`);
      }
      // Jump to far epoch 1950 + select ISS -> Telemetry shows explicit referenceOrbitLabel
      container.querySelector('#tf-date-jump').value = '1950-06-15 12:00';
      container.querySelector('#tf-apply-date').click();
      const bodySel = container.querySelector('#tf-body-select');
      bodySel.value = 'iss';
      bodySel.dispatchEvent({ type: 'change' });
      assert.ok(container.textContent.includes('Reference Orbit (Approximate LEO Shell)'));
    } finally {
      view.destroy();
    }
  });
});
