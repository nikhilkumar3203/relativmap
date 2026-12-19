import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRelativEngine } from '../core/engine.js';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import {
  computeSurfaceEnuFrame,
  buildSkyDomeCameraBasis,
  computeSkyBodyAltAz,
  buildSynodicRotation,
  buildVelocityChaseBasis,
  quatFromAxisAngle,
  quatRotateVec3,
  quatSlerp,
  dotVec3,
  normalizeVec3,
} from '../render/reference-frames.js';
import { buildSkyDomeMesh } from '../render/meshes/sky-dome.js';
import { createFlightController, computeAutoMaxSpeedAU_s } from '../render/flight-controller.js';
import { computeDualBodyFraming } from '../render/camera3d.js';
import {
  createTimeflowHybridRenderer,
  GRAPHICS_TIERS,
} from '../render/timeflow-webgl.js';
import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeHudAndGlCanvases(width = 360, height = 520) {
  const ctx = {
    canvas: { width, height },
    font: '11px sans-serif',
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'top',
    globalAlpha: 1,
    save() {}, restore() {}, setTransform() {}, translate() {}, rotate() {}, scale() {},
    beginPath() {}, closePath() {}, clip() {}, rect() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, arc() {}, ellipse() {}, strokeRect() {}, fill() {}, fillRect() {},
    clearRect() {}, setLineDash() {}, measureText: (t) => ({ width: String(t).length * 6.5 }),
    fillText() {}, stroke() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const hudCanvas = {
    width, height, style: {}, clientWidth: width, clientHeight: height,
    parentElement: { clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener() {}, removeEventListener() {},
  };

  const stats = { drawCalls: [], programs: 0, deletedPrograms: 0, buffers: 0, deletedBuffers: 0, vaos: 0, deletedVaos: 0 };
  let boundProg = null;
  const progUniforms = new WeakMap();
  const getMap = (p) => {
    if (!p) return new Map();
    if (!progUniforms.has(p)) progUniforms.set(p, new Map());
    return progUniforms.get(p);
  };

  const gl = {
    ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, STATIC_DRAW: 35044, FLOAT: 5126, UNSIGNED_SHORT: 5123,
    VERTEX_SHADER: 35633, FRAGMENT_SHADER: 35632, COMPILE_STATUS: 35713, LINK_STATUS: 35714,
    COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256, DEPTH_TEST: 2929, BLEND: 3042, CULL_FACE: 2884,
    LEQUAL: 515, SRC_ALPHA: 770, ONE_MINUS_SRC_ALPHA: 771, ONE: 1, TRIANGLES: 4, TRIANGLE_STRIP: 5, LINES: 1, POINTS: 0,
    TEXTURE0: 33984, TEXTURE1: 33985, TEXTURE2: 33986, TEXTURE_2D: 3553,
    createShader: (type) => ({ type }),
    shaderSource() {}, compileShader() {}, getShaderParameter: () => true, getShaderInfoLog: () => '', deleteShader() {},
    createProgram: () => { stats.programs += 1; return { id: stats.programs }; },
    attachShader() {}, linkProgram() {}, getProgramParameter: () => true, getProgramInfoLog: () => '',
    deleteProgram: () => { stats.deletedPrograms += 1; },
    createBuffer: () => { stats.buffers += 1; return { id: stats.buffers }; },
    bindBuffer() {}, bufferData() {}, deleteBuffer: () => { stats.deletedBuffers += 1; },
    createVertexArray: () => { stats.vaos += 1; return { id: stats.vaos }; },
    bindVertexArray() {}, deleteVertexArray: () => { stats.deletedVaos += 1; },
    getAttribLocation: (_p, n) => String(n).length % 7,
    enableVertexAttribArray() {}, disableVertexAttribArray() {}, vertexAttribPointer() {},
    getUniformLocation: (prog, name) => ({ prog, name }),
    useProgram: (prog) => { boundProg = prog; },
    uniform1i: (loc, v) => { if (loc?.prog) getMap(loc.prog).set(loc.name, v); },
    uniform1f: (loc, v) => { if (loc?.prog) getMap(loc.prog).set(loc.name, v); },
    uniform2f: (loc, a, b) => { if (loc?.prog) getMap(loc.prog).set(loc.name, [a, b]); },
    uniform3f: (loc, a, b, c) => { if (loc?.prog) getMap(loc.prog).set(loc.name, [a, b, c]); },
    uniform4f: (loc, a, b, c, d) => { if (loc?.prog) getMap(loc.prog).set(loc.name, [a, b, c, d]); },
    uniform3fv: (loc, v) => { if (loc?.prog) getMap(loc.prog).set(loc.name, Array.from(v)); },
    uniformMatrix3fv: (loc, _t, v) => { if (loc?.prog) getMap(loc.prog).set(loc.name, Array.from(v)); },
    viewport() {}, clearColor() {}, clearDepth() {}, clear() {}, enable() {}, disable() {},
    depthFunc() {}, depthMask() {}, blendFunc() {}, getParameter: () => 4096, getExtension: () => null,
    drawArrays() {},
    drawElements: (mode, count) => {
      stats.drawCalls.push({ mode, count, uniforms: Object.fromEntries(getMap(boundProg).entries()) });
    },
  };
  const glCanvas = {
    width, height, style: {}, clientWidth: width, clientHeight: height,
    parentElement: { clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) },
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
  };
  return { hudCanvas, glCanvas, gl, stats };
}

test('Stage 5.7 (Gemini Neon Stage 5) Surface ENU Sky-Dome: Jamshedpur Solar Alt/Az & Tidally Locked Io Zenith', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const catalog = engine.ephemeris.listBodies();
  const earth = catalog.find((b) => b.id === 'earth');
  const sun = catalog.find((b) => b.id === 'sun');
  const io = catalog.find((b) => b.id === 'io');
  const jup = catalog.find((b) => b.id === 'jupiter');

  // Home City from Gazetteer (no GPS / no geolocation!) defaults to Jamshedpur (22.8N, 86.18E)
  const home = engine.gazetteer.getHomeCity();
  assert.ok(Math.abs(home.lat - 22.8) < 0.01 && Math.abs(home.lon - 86.18) < 0.01);

  // March 20, 2025 Equinox solar noon (~06:15 UTC) & sunrise (~00:15 UTC) at Jamshedpur
  const noonJd = Date.parse('2025-03-20T06:15:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const noonSplit = engine.time.normalizeSplitEpoch(Math.floor(noonJd), noonJd - Math.floor(noonJd));
  const noonSnap = engine.ephemeris.getAllStatesAtEpoch(noonSplit).value;
  const enuNoon = computeSurfaceEnuFrame({
    body: earth,
    bodyState: noonSnap.bodies.earth,
    lat_deg: home.lat,
    lon_deg: home.lon,
    jdTdb: noonJd,
    splitEpoch: noonSplit,
    frames: engine.frames,
  });
  const sunNoon = computeSkyBodyAltAz(enuNoon, noonSnap.bodies.sun, sun);
  assert.ok(Math.abs(sunNoon.altitude_deg - 67.2) < 2.5, `Equinox noon Sun altitude ~67.2 deg (got ${sunNoon.altitude_deg})`);
  assert.ok(Math.abs(sunNoon.azimuth_deg - 180) < 8, `Noon Sun due South (~180 deg, got ${sunNoon.azimuth_deg})`);
  assert.ok(Math.abs(sunNoon.angularDiameter_arcmin - 32.0) < 1.5, `True 1:1 solar angular diameter ~32' (got ${sunNoon.angularDiameter_arcmin})`);

  const riseJd = Date.parse('2025-03-20T00:15:00Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const riseSplit = engine.time.normalizeSplitEpoch(Math.floor(riseJd), riseJd - Math.floor(riseJd));
  const riseSnap = engine.ephemeris.getAllStatesAtEpoch(riseSplit).value;
  const enuRise = computeSurfaceEnuFrame({
    body: earth,
    bodyState: riseSnap.bodies.earth,
    lat_deg: home.lat,
    lon_deg: home.lon,
    jdTdb: riseJd,
    splitEpoch: riseSplit,
    frames: engine.frames,
  });
  const sunRise = computeSkyBodyAltAz(enuRise, riseSnap.bodies.sun, sun);
  assert.ok(Math.abs(sunRise.altitude_deg) < 4, `Equinox sunrise near 0 deg horizon (got ${sunRise.altitude_deg})`);
  assert.ok(Math.abs(sunRise.azimuth_deg - 90) < 5, `Equinox sunrise due East ~90 deg (got ${sunRise.azimuth_deg})`);

  // Standing on Io (0N, 0E) holds massive ~19 deg wide Jupiter fixed near zenith across 24 hr
  for (const iso of ['2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z']) {
    const jd = Date.parse(iso) / 86400000 + 2440587.5;
    const sp = engine.time.normalizeSplitEpoch(Math.floor(jd), jd - Math.floor(jd));
    const snap = engine.ephemeris.getAllStatesAtEpoch(sp).value;
    const enuIo = computeSurfaceEnuFrame({
      body: io,
      bodyState: snap.bodies.io,
      parentState: snap.bodies.jupiter,
      lat_deg: 0,
      lon_deg: 0,
      jdTdb: jd,
      splitEpoch: sp,
    });
    const jupSky = computeSkyBodyAltAz(enuIo, snap.bodies.jupiter, jup);
    assert.ok(jupSky.altitude_deg > 85, `Tidally locked Jupiter sits overhead on Io (got ${jupSky.altitude_deg})`);
    assert.ok(jupSky.angularDiameter_deg > 18 && jupSky.angularDiameter_deg < 21, `Jupiter subtends ~19 deg across Io sky (got ${jupSky.angularDiameter_deg})`);
  }

  // Camera basis orthonormality from ENU look angles
  const camB = buildSkyDomeCameraBasis(enuNoon, { azimuth_deg: 180, elevation_deg: 25 });
  assert.ok(Math.abs(dotVec3(camB.right, camB.forward)) < 1e-12);
  assert.ok(Math.abs(dotVec3(camB.right, camB.up)) < 1e-12);
  assert.ok(Math.abs(dotVec3(camB.up, camB.forward)) < 1e-12);
});

test('Stage 5.7 Quaternions, Synodic L2/E-M Frames, Velocity Chase, Dual-Body Framing & Guided Pilot Auto-Throttle/Cushion', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const catalog = engine.ephemeris.listBodies();
  const snap = engine.ephemeris.getAllStatesAtEpoch(engine.time.presets.J2000).value;

  // Quaternion unit rotation & SLERP sanity
  const q1 = quatFromAxisAngle([0, 0, 1], 0);
  const q2 = quatFromAxisAngle([0, 0, 1], Math.PI / 2);
  const qMid = quatSlerp(q1, q2, 0.5);
  const rotMid = quatRotateVec3(qMid, [1, 0, 0]);
  assert.ok(Math.abs(rotMid[0] - Math.SQRT1_2) < 1e-6 && Math.abs(rotMid[1] - Math.SQRT1_2) < 1e-6);

  // Synodic Sun-Earth L2 frame aligns +X from Sun -> Earth
  const synSE = buildSynodicRotation({ primaryState: snap.bodies.sun, secondaryState: snap.bodies.earth });
  const rSE = normalizeVec3([
    snap.bodies.earth.rVec[0] - snap.bodies.sun.rVec[0],
    snap.bodies.earth.rVec[1] - snap.bodies.sun.rVec[1],
    snap.bodies.earth.rVec[2] - snap.bodies.sun.rVec[2],
  ]);
  assert.ok(dotVec3(synSE.xAxis, rSE) > 0.9999);

  // Velocity Chase aligns +X strictly along comet/craft velocity
  const chase = buildVelocityChaseBasis({ targetState: snap.bodies.halley, parentState: snap.bodies.sun });
  assert.ok(dotVec3(chase.xAxis, normalizeVec3(snap.bodies.halley.vVec)) > 0.9999);

  // Dual-Body Framing encloses Earth & Moon dynamically
  const dual = computeDualBodyFraming(
    catalog.find((b) => b.id === 'earth'),
    snap.bodies.earth,
    catalog.find((b) => b.id === 'moon'),
    snap.bodies.moon,
    { auM: engine.constants.AU.value },
  );
  assert.ok(dual.separationAU > 0.002 && dual.distanceAU > dual.separationAU * 1.2);

  // Logarithmic auto-throttle scaling across 10 orders of magnitude (200 m/s min -> 4.0 AU/s cap)
  const auM = engine.constants.AU.value;
  assert.ok(Math.abs(computeAutoMaxSpeedAU_s(0, auM) - 200 / auM) < 1e-12);
  assert.ok(computeAutoMaxSpeedAU_s(10.0, auM) === 4.0);
  const vSaturnKmS = computeAutoMaxSpeedAU_s(0.01, auM) * auM / 1000;
  assert.ok(vSaturnKmS > 500000 && vSaturnKmS < 1200000);

  // Guided Pilot collision cushion stops penetration inside 1.08 * R_mars & emits Sky-Dome surface prompt
  const fc = createFlightController({ auM });
  const marsMeta = catalog.find((b) => b.id === 'mars');
  const marsCenterAU = snap.bodies.mars.rVec.map((x) => x / auM);
  const marsRAU = marsMeta.radius_m / auM;
  fc.enterFromCameraBasis(
    { eye: [0, 0, 0], right: [1, 0, 0], up: [0, 0, 1], forward: [-1, 0, 0] },
    [marsCenterAU[0] + marsRAU * 1.15, marsCenterAU[1], marsCenterAU[2]],
    'mars',
  );
  fc.setThrottle(1.0);
  for (let i = 0; i < 40; i += 1) {
    fc.step(0.05, { catalog, snapshot: snap });
  }
  const distPostAU = Math.hypot(
    fc.state.pos_AU[0] - marsCenterAU[0],
    fc.state.pos_AU[1] - marsCenterAU[1],
    fc.state.pos_AU[2] - marsCenterAU[2],
  );
  assert.ok(distPostAU >= marsRAU * 1.079, `Pilot surface collision cushion enforces >= 1.08 R_mars (${distPostAU} vs ${marsRAU * 1.08})`);
  assert.equal(fc.state.nearSurfacePromptBodyId, 'mars');

  // Lock Orbit + Cruise To Target + Brake + Snap Home never yield NaNs
  fc.cruiseToTarget('earth');
  fc.step(0.05, { catalog, snapshot: snap });
  assert.equal(fc.state.autopilot.kind, 'cruise');
  fc.lockOrbit('mars');
  fc.step(0.05, { catalog, snapshot: snap });
  assert.equal(fc.state.autopilot.kind, 'orbit');
  fc.brakeHover();
  assert.equal(fc.state.throttle, 0);
  fc.snapHome(snap);
  assert.ok(Number.isFinite(fc.state.pos_AU[0]));
});

test('Stage 5.7 Sky-Dome GL/2D Pipeline, Neighbor Moon Guard, Pilot Half-Sheet UI & v5.7.0 Parity', async () => {
  // Zero external URLs & zero geolocation calls across all new Stage 5 files
  for (const rel of [
    'render/reference-frames.js',
    'render/flight-controller.js',
    'render/meshes/sky-dome.js',
    'render/shaders/sky-dome.js',
    'ui/tf-pilot-controls.js',
  ]) {
    const src = readFileSync(join(ROOT_DIR, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `${rel} contains zero external URLs`);
    assert.ok(!/navigator\.geolocation/i.test(src), `${rel} contains zero geolocation APIs`);
  }

  const sdMesh = buildSkyDomeMesh(12, 28);
  assert.ok(sdMesh.sky.indexCount > 300 && sdMesh.ground.indexCount > 100);

  await withMockDom({ rootDir: ROOT_DIR }, async () => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const snap = engine.ephemeris.getAllStatesAtEpoch(engine.time.presets.J2000).value;
    const { hudCanvas, glCanvas, stats } = makeHudAndGlCanvases(360, 520);
    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.BALANCED,
    });

    try {
      renderer.resize();
      // Sky-Dome draws both atmosphere upper hemisphere (uIsGround=0) AND horizon apron ground mask (uIsGround=1)
      renderer.rig.setFrameMode('sky-dome', {
        snapshot: snap,
        catalog: engine.ephemeris.listBodies(),
        skySitePatch: { bodyId: 'earth', lat_deg: 22.8, lon_deg: 86.18, siteName: 'Jamshedpur' },
      });
      stats.drawCalls.length = 0;
      renderer.setSnapshot(snap);
      assert.ok(stats.drawCalls.some((d) => d.uniforms.uIsGround === 0), 'WebGL renders upper Sky-Dome scattering layer');
      assert.ok(stats.drawCalls.some((d) => d.uniforms.uIsGround === 1), 'WebGL renders opaque Sky-Dome horizon mask skirt');
      assert.equal(renderer.camera.state.scaleMode, 'physical', 'Sky-Dome forces True 1:1 physical angular scale');

      // Neighbor moon collision guard pushes camera outside overlapping Moon when in Jovian/Earth system
      renderer.rig.setFrameMode('inertial', { snapshot: snap, catalog: engine.ephemeris.listBodies() });
      const auM = engine.constants.AU.value;
      const earthR = snap.bodies.earth.rVec.map((x) => x / auM);
      const moonR = snap.bodies.moon.rVec.map((x) => x / auM);
      const dEM = Math.hypot(moonR[0] - earthR[0], moonR[1] - earthR[1], moonR[2] - earthR[2]);
      renderer.camera.setState({
        scaleMode: 'local',
        focusId: 'earth',
        distance: dEM,
        yaw_rad: Math.atan2(moonR[1] - earthR[1], moonR[0] - earthR[0]),
        pitch_rad: Math.asin((moonR[2] - earthR[2]) / dEM),
      });
      const guarded = renderer.rig.resolveActiveBasis(snap, { catalog: engine.ephemeris.listBodies() });
      const camWorld = [
        guarded.anchorWorldAU[0] + guarded.basis.eye[0],
        guarded.anchorWorldAU[1] + guarded.basis.eye[1],
        guarded.anchorWorldAU[2] + guarded.basis.eye[2],
      ];
      const distCamMoon = Math.hypot(camWorld[0] - moonR[0], camWorld[1] - moonR[1], camWorld[2] - moonR[2]);
      const moonRAU = engine.ephemeris.getBody('moon').radius_m / auM;
      assert.ok(distCamMoon >= moonRAU * 1.34, 'Neighbor moon guard prevents camera from clipping inside Moon');

      // Exit cleanly restores GL resources
    } finally {
      renderer.destroy();
      assert.equal(stats.deletedPrograms, stats.programs);
      assert.equal(stats.deletedBuffers, stats.buffers);
      assert.equal(stats.deletedVaos, stats.vaos);
    }

    // Mount full TIMEFLOW View & exercise Pilot half-sheet controls + guide-points + v5.7.0 parity
    const section = document.createElement('section');
    document.body.appendChild(section);
    const view = mountTimeflowView(section, {
      engine,
      inspector: { makeBadgeButton: () => document.createElement('button') },
      toast: () => {},
    });
    try {
      const pilotHost = section.querySelector('#tf-pilot-host');
      assert.ok(pilotHost, 'Pilot control host exists inside half-sheet');
      assert.ok(pilotHost.querySelectorAll('.guide-points').length >= 3, 'Compact guide-points sit directly above every Pilot option group');

      // Stand at Home City (Atlas) jumps straight to Sky-Dome on Earth + Jamshedpur coordinates
      section.querySelector('#tf-sky-home-btn').click();
      assert.equal(view.getFrameMode(), 'sky-dome');
      assert.equal(view.getRenderer().camera.state.scaleMode, 'physical');
      assert.ok(section.querySelector('#tf-sky-readout').textContent.includes('Jamshedpur'));

      // Engage Guided Pilot reveals right-edge logarithmic throttle pill & exits Sky-Dome cleanly
      section.querySelector('[data-tfframe="pilot"]').click();
      assert.equal(view.getFrameMode(), 'pilot');
      assert.equal(section.querySelector('#tf-pilot-throttle-wrap').style.display, 'flex');

      // Return to Inertial Orbit hides throttle pill
      section.querySelector('[data-tfframe="inertial"]').click();
      assert.equal(view.getFrameMode(), 'inertial');
      assert.equal(section.querySelector('#tf-pilot-throttle-wrap').style.display, 'none');
    } finally {
      view.destroy();
    }
  });

  // Version & SW Precache & Manual parity
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 50700);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`));
  for (const rel of [
    './render/reference-frames.js',
    './render/flight-controller.js',
    './render/meshes/sky-dome.js',
    './render/shaders/sky-dome.js',
    './ui/tf-pilot-controls.js',
  ]) {
    assert.ok(sw.includes(`'${rel}'`), `sw.js missing ${rel}`);
  }

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  assert.ok(JSON.stringify(tfChapter).includes('Surface Sky-Dome'));
  assert.ok(JSON.stringify(tfChapter).includes('Guided Pilot'));
});
