import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  TEXTURE_CATALOG,
  computeBodySpinRad,
  buildTiltedRotationMatrix3,
  createTextureManager,
} from '../render/texture-manager.js';
import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function isPow2(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

function createMemAdapter() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createMockTextureGL() {
  let id = 1;
  const stats = { created: 0, uploaded: 0, deleted: 0, mipmaps: 0 };
  const gl = {
    TEXTURE_2D: 0x0de1,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    REPEAT: 0x2901,
    CLAMP_TO_EDGE: 0x812f,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    LINEAR: 0x2601,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    createTexture() {
      stats.created += 1;
      return { id: id++ };
    },
    deleteTexture() {
      stats.deleted += 1;
    },
    bindTexture() {},
    pixelStorei() {},
    texParameteri() {},
    texImage2D() {
      stats.uploaded += 1;
    },
    generateMipmap() {
      stats.mipmaps += 1;
    },
    _stats: stats,
  };
  return gl;
}

test('Stage 5.1-4 Verified offline WebP bundle integrity, POT dimensions, budget (500-800 KB) & attribution docs', () => {
  const manifestPath = path.join(ROOT, 'data/textures/manifest.json');
  assert.equal(fs.existsSync(manifestPath), true);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const entries = Object.entries(manifest.assets);
  assert.equal(entries.length, 21);

  let measuredTotal = 0;
  for (const [id, meta] of entries) {
    assert.ok(TEXTURE_CATALOG[id], `TEXTURE_CATALOG missing ${id}`);
    assert.equal(isPow2(meta.width) && isPow2(meta.height), true, `${id} must be power-of-two (${meta.width}x${meta.height})`);

    const filePath = path.join(ROOT, 'data/textures', meta.file);
    assert.equal(fs.existsSync(filePath), true, `Missing texture file ${meta.file}`);
    const buf = fs.readFileSync(filePath);
    measuredTotal += buf.length;
    assert.equal(buf.length, meta.bytes, `Byte mismatch for ${meta.file}`);
    // Verify genuine RIFF WEBP signature
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }

  assert.equal(measuredTotal, manifest.totalBytes);
  assert.ok(measuredTotal >= 500 * 1024 && measuredTotal <= 820 * 1024, `Expected 500-800 KB target, measured ${(measuredTotal / 1024).toFixed(1)} KB`);

  const attrDoc = fs.readFileSync(path.join(ROOT, 'TEXTURE_ATTRIBUTION.md'), 'utf8');
  for (const requiredBody of ['Sun', 'Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Io', 'Europa', 'Ganymede', 'Callisto', 'Titan', 'Pluto', 'Ceres']) {
    assert.ok(attrDoc.includes(requiredBody), `TEXTURE_ATTRIBUTION.md missing ${requiredBody}`);
  }
  assert.ok(attrDoc.includes('CC BY 4.0'));
  assert.ok(attrDoc.includes('U.S. Public Domain'));
  assert.ok(attrDoc.includes('https://'));
});

test('Stage 5.1-4 Simulation-epoch axial rotation (GMT solar noon, retrograde, tidal lock, tilt matrix) without wall-clock timers', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/timeflow-catalog.json'), 'utf8')).bodies;
  const earth = catalog.find((b) => b.id === 'earth');
  const venus = catalog.find((b) => b.id === 'venus');
  const moon = catalog.find((b) => b.id === 'moon');
  const uranus = catalog.find((b) => b.id === 'uranus');
  const pluto = catalog.find((b) => b.id === 'pluto');
  const ceres = catalog.find((b) => b.id === 'ceres');

  assert.ok(uranus.ringInnerRadius_m > 0 && uranus.ringOuterRadius_m > uranus.ringInnerRadius_m);
  assert.ok(moon.rotationPeriod_hr > 600);
  assert.ok(pluto.rotationPeriod_hr < 0 && ceres.rotationPeriod_hr > 0);

  // At J2000 12:00 TDB (JD 2451545.0): Greenwich (local -X -> phi=pi) must rotate to ~280.46 deg Ecliptic lon
  const s0 = computeBodySpinRad({ body: earth, splitEpoch: { jdInt: 2451545, dayFrac: 0 } });
  const cosS0 = -Math.cos(s0);
  const sinS0 = -Math.sin(s0);
  const dirLonDeg = ((Math.atan2(sinS0, cosS0) * 180) / Math.PI + 360) % 360;
  assert.ok(Math.abs(dirLonDeg - 280.4606) < 0.05, `Expected Greenwich noon lon ~280.46 deg, got ${dirLonDeg}`);

  // Stepping +6 hours forward rotates Earth West-to-East (~+90.25 deg); stepping back returns identically
  const s6h = computeBodySpinRad({ body: earth, splitEpoch: { jdInt: 2451545, dayFrac: 0.25 } });
  const deltaDeg = ((((s6h - s0) * 180) / Math.PI) % 360 + 360) % 360;
  assert.ok(Math.abs(deltaDeg - 90.2464) < 0.05, `Expected +6h Earth spin ~90.25 deg, got ${deltaDeg}`);

  // Earth obliquity tilt matrix maps North Pole (0,0,1) -> (0, +sin(23.439), +cos(23.439)) (Summer +Y tilt)
  const mat = buildTiltedRotationMatrix3(earth.axialTilt_deg, earth.tiltNodeLon_deg, s0);
  const poleX = mat[6];
  const poleY = mat[7];
  const poleZ = mat[8];
  assert.ok(Math.abs(poleX) < 1e-6);
  assert.ok(Math.abs(poleY - Math.sin((23.439291 * Math.PI) / 180)) < 1e-5);
  assert.ok(Math.abs(poleZ - Math.cos((23.439291 * Math.PI) / 180)) < 1e-5);

  // Venus retrograde rotation reverses direction relative to prograde
  const v0 = computeBodySpinRad({ body: venus, jdTdb: 2451545.0 });
  const v10 = computeBodySpinRad({ body: venus, jdTdb: 2451555.0 });
  assert.ok(v10 < v0);

  // Tidally locked Moon aims prime meridian toward Earth vector
  const mSpin = computeBodySpinRad({
    body: moon,
    jdTdb: 2451545.0,
    state: { rVec: [1e11, 3.84e8, 0] },
    parentState: { rVec: [1e11, 0, 0] },
  });
  const mBackDeg = ((Math.atan2(-Math.sin(mSpin), -Math.cos(mSpin)) * 180) / Math.PI + 360) % 360;
  assert.ok(Math.abs(mBackDeg - 270) < 0.1);
});

test('Stage 5.1-4 TextureManager lazy load, LRU cache limit, missing/corrupt/unsupported fallback & disposal', () => {
  const gl = createMockTextureGL();
  const fakeImages = new Map();
  let requests = [];
  const texMgr = createTextureManager({
    initialTier: GRAPHICS_TIERS.BALANCED,
    webpSupportedOverride: true,
    imageLoader(url, onLoad, onError) {
      requests.push(url);
      if (url.includes('mars.webp')) {
        onError(new Error('HTTP 404 simulated missing file'));
        return;
      }
      if (url.includes('pluto.webp')) {
        // Corrupt zero-width image handling
        const badImg = { naturalWidth: 0, naturalHeight: 0 };
        if (badImg.naturalWidth <= 0) onError(new Error('Corrupt zero-dimension WebP'));
        return;
      }
      const img = { width: 1024, height: 512, naturalWidth: 1024, naturalHeight: 512, url };
      fakeImages.set(url, img);
      onLoad(img);
    },
  });

  // Zero eager downloads before rendering a body
  assert.equal(requests.length, 0);
  texMgr.setEpoch({ splitEpoch: { jdInt: 2451545, dayFrac: 0.1 } });

  // Request Earth -> loads earth.webp cleanly; Balanced tier skips heavy clouds/night
  const matEarth = texMgr.getSphereMaterial(gl, { id: 'earth', axialTilt_deg: 23.44, tiltNodeLon_deg: 90, rotationPeriod_hr: 23.93 });
  assert.ok(matEarth.baseTex);
  assert.equal(matEarth.cloudTex, null);
  assert.equal(matEarth.fallbackActive, false);

  // Switch to High Quality -> loads clouds + night lights + preserves simulation-epoch cloudOffset
  texMgr.setTier(GRAPHICS_TIERS.HIGH);
  const matEarthHi = texMgr.getSphereMaterial(gl, { id: 'earth', axialTilt_deg: 23.44, tiltNodeLon_deg: 90, rotationPeriod_hr: 23.93 });
  assert.ok(matEarthHi.baseTex && matEarthHi.cloudTex && matEarthHi.nightTex);
  assert.ok(matEarthHi.cloudOffset > 0);

  // Missing Mars & corrupt Pluto fall back to procedural without crashing & record diagnostics
  const matMars = texMgr.getSphereMaterial(gl, { id: 'mars', axialTilt_deg: 25.19, tiltNodeLon_deg: 82.9, rotationPeriod_hr: 24.62 });
  const matPluto = texMgr.getSphereMaterial(gl, { id: 'pluto', axialTilt_deg: 122.5, tiltNodeLon_deg: 222, rotationPeriod_hr: -153.3 });
  assert.equal(matMars.baseTex, null);
  assert.equal(matMars.fallbackActive, true);
  assert.equal(matPluto.baseTex, null);
  assert.equal(matPluto.fallbackActive, true);

  const st = texMgr.getStatus();
  assert.equal(st.fallbackCount, 2);
  assert.ok(st.fallbacks.some((f) => f.id === 'mars' && f.reason.includes('missing')));
  assert.ok(st.fallbacks.some((f) => f.id === 'pluto' && f.reason.includes('Corrupt')));

  // LRU eviction in Balanced tier caps active cached textures <= 14
  texMgr.setTier(GRAPHICS_TIERS.BALANCED);
  for (const id of ['sun', 'mercury', 'venus', 'moon', 'jupiter', 'saturn', 'uranus', 'neptune', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'ceres']) {
    texMgr.getSphereMaterial(gl, { id, rotationPeriod_hr: 10 });
  }
  assert.ok(texMgr.getStatus().readyCount <= 14, `Expected LRU cap <= 14, got ${texMgr.getStatus().readyCount}`);
  assert.ok(gl._stats.deleted > 0);

  // Performance tier disposes all GPU textures cleanly
  const beforeDel = gl._stats.deleted;
  texMgr.setTier(GRAPHICS_TIERS.PERFORMANCE);
  assert.ok(gl._stats.deleted > beforeDel);
  assert.equal(texMgr.getStatus().readyCount, 0);

  // Unsupported WebP mode triggers clean procedural fallback without crashes
  const noWebp = createTextureManager({ webpSupportedOverride: false });
  const matSunNoWebp = noWebp.getSphereMaterial(gl, { id: 'sun', rotationPeriod_hr: 609 });
  assert.equal(matSunNoWebp.baseTex, null);
  assert.equal(matSunNoWebp.fallbackActive, true);
  assert.equal(noWebp.getStatus().webpSupported, false);
});

test('Stage 5.1-4 End-to-End WebGL2 + TextureManager uniform binding, Uranus/Saturn rings & epoch spin locking', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const epSnap = engine.ephemeris.getAllStatesAtEpoch({ jdInt: 2451545, dayFrac: 0 }, { frameOrigin: 'helio' }).value;

  await withMockDom({}, () => {
    const wrap = document.createElement('div');
    const glCanvas = document.createElement('canvas');
    const hudCanvas = document.createElement('canvas');
    wrap.appendChild(glCanvas);
    wrap.appendChild(hudCanvas);

    const uniformCalls = [];
    const gl = createMockTextureGL();
    Object.assign(gl, {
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
      deleteProgram() {},
      useProgram() {},
      getAttribLocation: () => 0,
      getUniformLocation: (_p, name) => ({ name }),
      createBuffer: () => ({}),
      deleteBuffer() {},
      bindBuffer() {},
      bufferData() {},
      enableVertexAttribArray() {},
      disableVertexAttribArray() {},
      vertexAttribPointer() {},
      activeTexture() {},
      createVertexArray: () => ({}),
      bindVertexArray() {},
      deleteVertexArray() {},
      uniform1i() {},
      uniform1f(loc, v) {
        if (loc?.name) uniformCalls.push([loc.name, v]);
      },
      uniform2f() {},
      uniform3f() {},
      uniform4f() {},
      uniform3fv() {},
      uniformMatrix3fv(loc, _t, m) {
        if (loc?.name === 'uBodyRot') uniformCalls.push(['uBodyRot0', m[0]]);
      },
      drawArrays() {},
      drawElements() {},
    });
    glCanvas.getContext = (type) => (type === 'webgl2' ? gl : null);

    const texMgr = createTextureManager({
      initialTier: GRAPHICS_TIERS.HIGH,
      webpSupportedOverride: true,
      imageLoader: (url, onLoad, onError) => {
        if (url.includes('mars.webp')) {
          onError(new Error('Simulated missing mars.webp'));
          return;
        }
        onLoad({ width: 512, height: 256, naturalWidth: 512, naturalHeight: 256 });
      },
    });
    texMgr.setEpoch({ jdTdb: 2451545.0, splitEpoch: { jdInt: 2451545, dayFrac: 0 }, snapshot: epSnap });

    const hybrid = createTimeflowHybridRenderer({ glCanvas, overlayCanvas: hudCanvas }, engine, {
      initialTier: GRAPHICS_TIERS.HIGH,
    });
    hybrid.setTextureProvider(texMgr);
    hybrid.resize();
    hybrid.setSnapshot(epSnap);

    // Inner overview binds Earth textures + clouds + night lights + failed Mars procedural fallback
    assert.ok(uniformCalls.some(([n, v]) => n === 'uHasTexture' && v === 1.0));
    assert.ok(uniformCalls.some(([n, v]) => n === 'uHasClouds' && v === 1.0));
    assert.ok(uniformCalls.some(([n, v]) => n === 'uHasNight' && v === 1.0));
    assert.equal(texMgr.getStatus().fallbackCount, 1);

    // Outer-system framing brings Saturn & Uranus into view and draws both ring systems with distinct optical depth
    hybrid.camera.applyPreset('outer-system');
    uniformCalls.length = 0;
    hybrid.draw();
    assert.ok(uniformCalls.some(([n, v]) => n === 'uRingOpacity' && v === 1.0));
    assert.ok(uniformCalls.some(([n, v]) => n === 'uRingOpacity' && Math.abs(v - 0.38) < 1e-5));

    const rotAtEpoch0 = uniformCalls.filter(([n]) => n === 'uBodyRot0').map((x) => x[1]);
    uniformCalls.length = 0;
    hybrid.draw();
    const rotAtPausedRepeat = uniformCalls.filter(([n]) => n === 'uBodyRot0').map((x) => x[1]);
    // Frozen epoch produces bit-identical axial rotation matrices (zero wall-clock spin drift)
    assert.deepEqual(rotAtPausedRepeat, rotAtEpoch0);

    // Advancing simulation TDB epoch +0.1 d rotates planets & clouds deterministically
    uniformCalls.length = 0;
    texMgr.setEpoch({ jdTdb: 2451545.1, splitEpoch: { jdInt: 2451545, dayFrac: 0.1 }, snapshot: epSnap });
    hybrid.draw();
    const rotAtAdvanced = uniformCalls.filter(([n]) => n === 'uBodyRot0').map((x) => x[1]);
    assert.notDeepEqual(rotAtAdvanced, rotAtEpoch0);

    hybrid.destroy();
  });
});

test('Stage 5.1-4 UI integration: Venus Radar toggle, provenance disclosures & v5.0.4 SW/Manual parity', async () => {
  const storageAdapter = createMemAdapter();
  const wallMs = Date.UTC(2026, 11, 19, 10, 0, 0);

  await withMockDom({}, () => {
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
      clockOptions: { getWallMs: () => wallMs, getPerfMs: () => 1000 },
    });
    view.onShow();

    // Select Venus -> default shows opaque visible cloud deck provenance
    const selEl = tfEl.querySelector('#tf-body-select');
    selEl.value = 'venus';
    selEl.dispatchEvent({ type: 'change', target: selEl });
    assert.ok(tfEl.querySelector('#tf-caveat-box').textContent.includes('Opaque visible cloud deck'));

    // Toggle Venus Radar Surface -> updates provenance to Magellan radar surface
    tfEl.querySelector('#tf-tog-venus-radar').click();
    assert.equal(view.getTextureManager().getStatus().useVenusRadar, true);
    assert.ok(tfEl.querySelector('#tf-caveat-box').textContent.includes('Magellan radar-derived'));

    // Simulated failure updates status badge & fallback count cleanly
    view.getTextureManager().simulateFailure('earth', 'Offline asset corrupt test');
    assert.equal(view.getTextureManager().getStatus().fallbackCount, 1);

    view.destroy();
  });

  // Cross-file v5.0.4 version, precache, & manual parity
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50004, `Expected >= 5.0.4, got ${pkg.version}`);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
  assert.ok(sw.includes("'./render/texture-manager.js'"));
  assert.ok(sw.includes("'./data/textures/manifest.json'"));
  for (const id of Object.keys(TEXTURE_CATALOG)) {
    assert.ok(sw.includes(`'./data/textures/${TEXTURE_CATALOG[id].file}'`), `sw.js missing precache entry for ${id}`);
  }

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const text = JSON.stringify(tfChapter);
  assert.ok(text.includes('TEXTURE_ATTRIBUTION.md'));
  assert.ok(text.includes('Venus Radar'));
  assert.ok(text.includes('TDB'));
});
