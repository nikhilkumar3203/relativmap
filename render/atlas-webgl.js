/**
 * RelativMap v9.0 Stage 2 — True Interactive 3D Earth Renderer (`Atlas 3.0`).
 *
 * Combines:
 *  - Genuine spherical UV WebGL2 / WebGL1 globe (`buildSphereMesh`) using verified
 *    offline NASA/Solar System Scope WebP imagery (`earth.webp`, `earth-clouds.webp`,
 *    `earth-night.webp`) managed by `render/texture-manager.js`
 *  - Exact geographic bijection (`pickUnitSphereRay`, `projectPoint3D`) from
 *    `render/visual-engine.js` for sub-0.1 deg coordinate picking on rotating 3D Earth
 *  - 2D scientific/geodesic overlay compositor (coastlines, 10° graticule, solar
 *    terminator, EGM96/Somigliana fields, 11° L5 dipole field loops, elevated 3D
 *    ISS/GPS/GEO satellites, WGS84 geodesic arc & light/fiber pulse)
 *  - Seamless Canvas 2D spherical fallback (`PERFORMANCE` tier / WebGL loss / MockDOM)
 *    plus full delegation to `render/globe-canvas.js` for `equalEarth` / `mercator` / `orthographic`.
 */

import { createGlobeRenderer } from './globe-canvas.js';
import { createTextureManager } from './texture-manager.js';
import {
  buildAtlasLabelCandidates,
  resolveLabelTier,
  selectAdaptiveLabels,
} from '../core/geo/adaptive-labels.js';
import {
  GRAPHICS_TIERS,
  compileProgram,
  buildSphereMesh,
  computeOrbitBasis,
  projectPoint3D,
  pickUnitSphereRay,
  createOrbitCameraController,
  createUnifiedPointerController,
  createVisualSceneHost,
  createVisualTierManager,
  drawFittedText,
  prefersReducedMotion,
} from './visual-engine.js';

const DEG2RAD = Math.PI / 180;

const ATLAS_EARTH_VS = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec2 aUv;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uPanOffset;
  uniform vec2 uDepthParams;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  void main() {
    // Rotate buildSphereMesh around +Z by 180 deg so u=0.5 (Greenwich) sits at world +X (lon=0 deg)
    vec3 worldPos = vec3(-aPos.x, -aPos.y, aPos.z);
    vec3 worldNrm = vec3(-aNormal.x, -aNormal.y, aNormal.z);
    vec3 rel = worldPos - uCamPos;
    float xCam = dot(rel, uRight);
    float yCam = dot(rel, uUp);
    float zCam = dot(rel, uForward);
    float n = uDepthParams.x;
    float f = uDepthParams.y;
    gl_Position = vec4(
      xCam * uProjScale.x + uPanOffset.x * zCam,
      yCam * uProjScale.y + uPanOffset.y * zCam,
      ((f + n) * zCam - 2.0 * f * n) / (f - n),
      zCam
    );
    vWorldNormal = worldNrm;
    vViewDir = normalize(-rel);
    vUv = aUv;
  }
`;

const ATLAS_EARTH_FS = `
  precision mediump float;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  uniform vec3 uLightDir;
  uniform float uHasEarthTex;
  uniform sampler2D uEarthTex;
  uniform float uShowSurface;
  uniform float uHasClouds;
  uniform sampler2D uCloudTex;
  uniform float uCloudOffset;
  uniform float uCloudOpacity;
  uniform float uHasNight;
  uniform sampler2D uNightTex;
  uniform float uTerminatorOn;
  uniform float uTerminatorOpacity;
  uniform float uAtmGlow;
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(uLightDir);
    float ndl = dot(N, L);

    vec3 baseCol = vec3(0.055, 0.115, 0.215);
    if (uShowSurface > 0.5 && uHasEarthTex > 0.5) {
      baseCol = texture2D(uEarthTex, vUv).rgb;
    }

    float twilight = smoothstep(-0.14, 0.08, ndl);
    float minAmbient = uTerminatorOn > 0.5 ? mix(0.65, 0.075, clamp(uTerminatorOpacity, 0.0, 1.0)) : 0.78;
    float diff = uTerminatorOn > 0.5
      ? minAmbient + (1.0 - minAmbient) * (0.14 * twilight + 0.86 * pow(max(0.0001, ndl), 0.85))
      : 0.72 + 0.28 * max(0.0, ndl);

    vec3 lit = baseCol * diff;

    if (uTerminatorOn > 0.5 && uHasNight > 0.5) {
      float nightMask = smoothstep(0.05, -0.24, ndl);
      lit += texture2D(uNightTex, vUv).rgb * nightMask * 0.95;
    }

    if (uHasClouds > 0.5) {
      vec2 cUv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
      float cld = texture2D(uCloudTex, cUv).r;
      float cDiff = uTerminatorOn > 0.5 ? (minAmbient + (1.0 - minAmbient) * max(0.0, ndl)) : 0.9;
      lit = mix(lit, vec3(0.96, 0.98, 1.0) * cDiff, clamp(cld * uCloudOpacity, 0.0, 0.82));
    }

    if (uAtmGlow > 0.01) {
      float rimTerm = max(0.0001, 1.0 - clamp(dot(N, V), 0.0, 1.0));
      float fresnel = pow(rimTerm, 2.75);
      float sunSide = uTerminatorOn > 0.5 ? smoothstep(-0.22, 0.35, ndl) : 0.85;
      lit += vec3(0.24, 0.68, 0.98) * fresnel * (0.18 + 0.82 * sunSide) * uAtmGlow;
    }

    gl_FragColor = vec4(lit, 1.0);
  }
`;

export function geoToUnit3D(latDeg, lonDeg, radius = 1.0) {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return [
    radius * cl * Math.cos(lon),
    radius * cl * Math.sin(lon),
    radius * Math.sin(lat),
  ];
}

export function createAtlas3DRenderer(
  overlayCanvas,
  initialCountriesGeoJson,
  {
    onSelectEntry,
    onSelectOrbit,
    onTapCoordinates,
    onHoverCoordinates,
    onRendererStatusChange,
    tierManager: externalTierMgr = null,
    storageAdapter = null,
  } = {},
) {
  const doc = overlayCanvas?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  const parentEl = overlayCanvas?.parentElement ?? null;

  // Create WebGL canvas layer directly beneath 2D overlay canvas inside .globe-stage
  let glCanvas = null;
  if (doc && parentEl) {
    glCanvas = doc.createElement('canvas');
    glCanvas.className = 'rm-gl-canvas-layer';
    glCanvas.setAttribute('aria-hidden', 'true');
    if (overlayCanvas.style) {
      overlayCanvas.style.position = 'relative';
      overlayCanvas.style.zIndex = '2';
      overlayCanvas.style.background = 'transparent';
    }
    if (typeof parentEl.insertBefore === 'function') {
      parentEl.insertBefore(glCanvas, overlayCanvas);
    } else {
      parentEl.appendChild(glCanvas);
    }
  }
  overlayCanvas?.classList?.add?.('rm-touch-viewport');

  const ownsTierMgr = !externalTierMgr;
  const tierManager = externalTierMgr ?? createVisualTierManager({ storageAdapter });
  const textureManager = createTextureManager({ initialTier: tierManager.get() });
  const unsubTexStatus = textureManager ? null : null;

  const camera = createOrbitCameraController({
    lonDeg: 86.18,
    latDeg: 22.8,
    zoom: 1.0,
    minZoom: 0.72,
    maxZoom: 6.5,
    baseDistance: 3.1,
    fovDeg: 42,
  });

  // Legacy 2D D3 Globe Renderer kept on hand for Equal Earth / Mercator / Orthographic 2D projections
  const globe2d = createGlobeRenderer(overlayCanvas, initialCountriesGeoJson, {
    onSelectEntry,
    onSelectOrbit,
    onTapCoordinates,
    onHoverCoordinates,
  });

  let countriesGeoJson = initialCountriesGeoJson;
  let glRes = null;
  let pulseRafId = null;
  let glideRafId = null;
  let pulseStartMs = 0;
  let width = 360;
  let height = 220;
  let dpr = 1;
  let isDestroyed = false;

  let state = {
    mode: 'earth3d', // 'earth3d' | 'orthographic' | 'equalEarth' | 'mercator'
    showSurfaceTexture: true,
    showClouds: true,
    cloudsOpacity: 0.55,
    showNightLights: true,
    showBoundaries: true,
    showGrid: true,
    showRefLines: true,
    showTerminator: true,
    terminatorOpacity: 0.58,
    showIsochrones: true,
    showTissot: false,
    showAtmosphere: true,
    atmosphereOpacity: 0.65,
    showDipoleField: false,
    dipoleOpacity: 0.65,
    scalarField: 'none',
    scalarFieldOpacity: 0.55,
    scalarCells: [],
    atlasCountriesDb: null,
    atlasCitiesDb: null,
    atlasExtraTowns: [],
    showAdaptiveLabels: true,
    searchHighlight: null,
    subsolar: { lat: 0, lon: 0 },
    utcMinutes: 720,
    layer: 'light',
    entries: [],
    homeId: null,
    origin: null,
    dest: null,
    arcPoints: [],
    lightDuration_s: 0.042,
    fiberDuration_s: 0.062,
    gpsDriftRadius_m: 11564,
    gpsDriftDays: 1,
    gpsEinsteinOff: true,
    activeOrbit: null,
    orbitMarkers: [],
    pulseProgress: 0,
    pulseRunning: false,
  };

  function is3DMode() {
    return state.mode === 'earth3d';
  }

  function initAtlasGL(gl, { registry, profile }) {
    try {
      const prog = registry.trackProgram(compileProgram(gl, ATLAS_EARTH_VS, ATLAS_EARTH_FS));
      const mesh = buildSphereMesh(profile.sphereLatBands, profile.sphereLonBands);
      const posBuf = registry.trackBuffer(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

      const nrmBuf = registry.trackBuffer(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

      const uvBuf = registry.trackBuffer(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);

      const idxBuf = registry.trackBuffer(gl.createBuffer());
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

      glRes = {
        prog,
        posBuf,
        nrmBuf,
        uvBuf,
        idxBuf,
        indexCount: mesh.indexCount,
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aNormal: gl.getAttribLocation(prog, 'aNormal'),
        aUv: gl.getAttribLocation(prog, 'aUv'),
        uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
        uRight: gl.getUniformLocation(prog, 'uRight'),
        uUp: gl.getUniformLocation(prog, 'uUp'),
        uForward: gl.getUniformLocation(prog, 'uForward'),
        uProjScale: gl.getUniformLocation(prog, 'uProjScale'),
        uPanOffset: gl.getUniformLocation(prog, 'uPanOffset'),
        uDepthParams: gl.getUniformLocation(prog, 'uDepthParams'),
        uLightDir: gl.getUniformLocation(prog, 'uLightDir'),
        uHasEarthTex: gl.getUniformLocation(prog, 'uHasEarthTex'),
        uEarthTex: gl.getUniformLocation(prog, 'uEarthTex'),
        uShowSurface: gl.getUniformLocation(prog, 'uShowSurface'),
        uHasClouds: gl.getUniformLocation(prog, 'uHasClouds'),
        uCloudTex: gl.getUniformLocation(prog, 'uCloudTex'),
        uCloudOffset: gl.getUniformLocation(prog, 'uCloudOffset'),
        uCloudOpacity: gl.getUniformLocation(prog, 'uCloudOpacity'),
        uHasNight: gl.getUniformLocation(prog, 'uHasNight'),
        uNightTex: gl.getUniformLocation(prog, 'uNightTex'),
        uTerminatorOn: gl.getUniformLocation(prog, 'uTerminatorOn'),
        uTerminatorOpacity: gl.getUniformLocation(prog, 'uTerminatorOpacity'),
        uAtmGlow: gl.getUniformLocation(prog, 'uAtmGlow'),
      };
      return true;
    } catch {
      glRes = null;
      return false;
    }
  }

  function renderAtlasGL(gl, { width: w, height: h, profile }) {
    if (!glRes || !is3DMode()) return;
    gl.clearColor(0.031, 0.043, 0.063, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    const cam = camera.getState();
    const basis = camera.getBasis();
    const halfMin = Math.min(w, h) * 0.5;
    const fScale = halfMin / Math.tan((cam.fovDeg * 0.5) * DEG2RAD);
    const sub = state.subsolar ?? { lat: 0, lon: 0 };
    const lightDir = geoToUnit3D(sub.lat, sub.lon, 1.0);

    const earthTex = profile.enableTextures && state.showSurfaceTexture
      ? textureManager.ensureTexture(gl, 'earth')
      : null;
    const cloudTex = profile.enableClouds && state.showClouds
      ? textureManager.ensureTexture(gl, 'earth-clouds')
      : null;
    const nightTex = profile.enableNightLights && state.showNightLights
      ? textureManager.ensureTexture(gl, 'earth-night')
      : null;

    gl.useProgram(glRes.prog);
    if (glRes.aPos >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, glRes.posBuf);
      gl.enableVertexAttribArray(glRes.aPos);
      gl.vertexAttribPointer(glRes.aPos, 3, gl.FLOAT, false, 0, 0);
    }
    if (glRes.aNormal >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, glRes.nrmBuf);
      gl.enableVertexAttribArray(glRes.aNormal);
      gl.vertexAttribPointer(glRes.aNormal, 3, gl.FLOAT, false, 0, 0);
    }
    if (glRes.aUv >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, glRes.uvBuf);
      gl.enableVertexAttribArray(glRes.aUv);
      gl.vertexAttribPointer(glRes.aUv, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glRes.idxBuf);

    gl.uniform3fv(glRes.uCamPos, basis.camPos);
    gl.uniform3fv(glRes.uRight, basis.right);
    gl.uniform3fv(glRes.uUp, basis.up);
    gl.uniform3fv(glRes.uForward, basis.forward);
    gl.uniform2f(glRes.uProjScale, fScale / (w * 0.5), fScale / (h * 0.5));
    gl.uniform2f(glRes.uPanOffset, cam.panX / (w * 0.5), -cam.panY / (h * 0.5));
    gl.uniform2f(glRes.uDepthParams, 0.08, 12.0);
    gl.uniform3fv(glRes.uLightDir, lightDir);

    gl.uniform1f(glRes.uShowSurface, state.showSurfaceTexture ? 1.0 : 0.0);
    gl.uniform1f(glRes.uHasEarthTex, earthTex ? 1.0 : 0.0);
    if (earthTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, earthTex);
      gl.uniform1i(glRes.uEarthTex, 0);
    }

    gl.uniform1f(glRes.uHasClouds, cloudTex ? 1.0 : 0.0);
    gl.uniform1f(glRes.uCloudOffset, ((state.utcMinutes || 0) / 1440) * 0.08);
    gl.uniform1f(glRes.uCloudOpacity, state.cloudsOpacity ?? 0.55);
    if (cloudTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, cloudTex);
      gl.uniform1i(glRes.uCloudTex, 1);
    }

    gl.uniform1f(glRes.uHasNight, nightTex ? 1.0 : 0.0);
    if (nightTex) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, nightTex);
      gl.uniform1i(glRes.uNightTex, 2);
    }

    gl.uniform1f(glRes.uTerminatorOn, state.showTerminator ? 1.0 : 0.0);
    gl.uniform1f(glRes.uTerminatorOpacity, state.terminatorOpacity ?? 0.58);
    gl.uniform1f(
      glRes.uAtmGlow,
      state.showAtmosphere && profile.enableAtmosphere
        ? (state.atmosphereOpacity ?? 0.65)
        : (profile.enableAtmosphere ? 0.2 : 0.0),
    );

    gl.drawElements(gl.TRIANGLES, glRes.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  function renderOverlay3D({ width: w, height: h, webglActive, profile }) {
    if (!overlayCanvas || !is3DMode()) return;
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) return;

    width = w;
    height = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cam = camera.getState();
    const basis = camera.getBasis();
    const camDirNorm = [
      basis.camPos[0] / cam.distance,
      basis.camPos[1] / cam.distance,
      basis.camPos[2] / cam.distance,
    ];
    const centerPt = projectPoint3D([0, 0, 0], { basis, width: w, height: h, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
    const halfMin = Math.min(w, h) * 0.5;
    const fScale = halfMin / Math.tan((cam.fovDeg * 0.5) * DEG2RAD);
    const globePxRadius = cam.distance > 1.01
      ? (fScale / Math.sqrt(cam.distance * cam.distance - 1.0))
      : halfMin * 0.9;
    const cx = centerPt?.x ?? w * 0.5 + cam.panX;
    const cy = centerPt?.y ?? h * 0.5 + cam.panY;

    // Fallback shaded Canvas 2D globe when WebGL is inactive or PERFORMANCE tier
    if (!webglActive) {
      const grad = ctx.createRadialGradient(
        cx - globePxRadius * 0.3,
        cy - globePxRadius * 0.3,
        globePxRadius * 0.12,
        cx,
        cy,
        globePxRadius,
      );
      grad.addColorStop(0, '#183457');
      grad.addColorStop(0.65, '#0b182c');
      grad.addColorStop(1, '#060c18');
      ctx.beginPath();
      ctx.arc(cx, cy, globePxRadius, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      if (state.showAtmosphere) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 * (state.atmosphereOpacity ?? 0.65)})`;
        ctx.lineWidth = 4.5;
        ctx.stroke();
      }
    }

    const proj3 = (lat, lon, r = 1.0) => {
      const p3 = geoToUnit3D(lat, lon, r);
      const vis = p3[0] * camDirNorm[0] + p3[1] * camDirNorm[1] + p3[2] * camDirNorm[2];
      if (vis < -0.02 && r <= 1.01) return null;
      return projectPoint3D(p3, { basis, width: w, height: h, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
    };

    // Front-hemisphere coastlines from offline Natural Earth 110m/50m
    if (state.showBoundaries && countriesGeoJson?.features) {
      ctx.save();
      ctx.strokeStyle = webglActive ? 'rgba(226, 232, 240, 0.32)' : 'rgba(148, 163, 184, 0.58)';
      ctx.lineWidth = 0.85;
      for (const feat of countriesGeoJson.features) {
        const geom = feat?.geometry;
        if (!geom) continue;
        const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
        for (const poly of polys) {
          for (const ring of poly) {
            ctx.beginPath();
            let drawing = false;
            const stride = ring.length > 60 ? 2 : 1;
            for (let i = 0; i < ring.length; i += stride) {
              const pt = proj3(ring[i][1], ring[i][0], 1.002);
              if (pt) {
                if (!drawing) { ctx.moveTo(pt.x, pt.y); drawing = true; }
                else ctx.lineTo(pt.x, pt.y);
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // 15° Graticule & Equator / Prime Meridian in 3D
    if (state.showGrid || state.showRefLines) {
      ctx.save();
      const lats = [-60, -30, 0, 30, 60];
      for (const lat of lats) {
        ctx.strokeStyle = lat === 0 ? 'rgba(45, 212, 191, 0.35)' : 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = lat === 0 ? 1.1 : 0.7;
        ctx.beginPath();
        let drawing = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const pt = proj3(lat, lon, 1.002);
          if (pt) {
            if (!drawing) { ctx.moveTo(pt.x, pt.y); drawing = true; }
            else ctx.lineTo(pt.x, pt.y);
          } else drawing = false;
        }
        ctx.stroke();
      }
      for (let lon = -150; lon <= 180; lon += 30) {
        ctx.strokeStyle = lon === 0 ? 'rgba(56, 189, 248, 0.32)' : 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = lon === 0 ? 1.05 : 0.7;
        ctx.beginPath();
        let drawing = false;
        for (let lat = -84; lat <= 84; lat += 6) {
          const pt = proj3(lat, lon, 1.002);
          if (pt) {
            if (!drawing) { ctx.moveTo(pt.x, pt.y); drawing = true; }
            else ctx.lineTo(pt.x, pt.y);
          } else drawing = false;
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Optional Scalar Field Overlay (EGM96 Geoid or Somigliana g) projected on sphere tiles
    if (state.scalarField !== 'none' && Array.isArray(state.scalarCells) && state.scalarCells.length) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.12, Math.min(0.85, state.scalarFieldOpacity ?? 0.55));
      for (const cell of state.scalarCells) {
        const ring = cell?.geometry?.coordinates?.[0];
        if (!ring || ring.length < 4) continue;
        const pts = [];
        let ok = true;
        for (let i = 0; i < 4; i += 1) {
          const p = proj3(ring[i][1], ring[i][0], 1.003);
          if (!p) { ok = false; break; }
          pts.push(p);
        }
        if (!ok) continue;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = cell.fill;
        ctx.fill();
      }
      ctx.restore();
    }

    // Educational 11° Tilted Magnetic Dipole Field Loops (L5 Schematic arcing outside sphere limb)
    if (state.showDipoleField) {
      ctx.save();
      ctx.strokeStyle = `rgba(167, 139, 250, ${Math.min(0.85, state.dipoleOpacity ?? 0.65)})`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      const tiltDipRad = 11 * DEG2RAD;
      const cosT = Math.cos(tiltDipRad);
      const sinT = Math.sin(tiltDipRad);
      for (const phiLon of [0, 60, 120, 180, 240, 300]) {
        const az = phiLon * DEG2RAD;
        ctx.beginPath();
        let started = false;
        for (let magLat = -74; magLat <= 74; magLat += 4) {
          const ml = magLat * DEG2RAD;
          const cl = Math.cos(ml);
          const rShell = 1.65 * cl * cl;
          if (rShell < 0.96) continue;
          const mx = rShell * cl * Math.cos(az);
          const my = rShell * cl * Math.sin(az);
          const mz = rShell * Math.sin(ml);
          // Tilt dipole axis 11° toward western Atlantic (~ -72° lon)
          const gx = mx * cosT + mz * sinT;
          const gy = my;
          const gz = -mx * sinT + mz * cosT;
          const dotFront = gx * camDirNorm[0] + gy * camDirNorm[1] + gz * camDirNorm[2];
          if (rShell < 1.0 && dotFront < 0) { started = false; continue; }
          const pt = projectPoint3D([gx, gy, gz], { basis, width: w, height: h, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
          if (pt) {
            if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
            else ctx.lineTo(pt.x, pt.y);
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3D Geodesic Arc + Light & Fiber Pulse between Origin A and Destination B
    if (Array.isArray(state.arcPoints) && state.arcPoints.length >= 2) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (const ptLonLat of state.arcPoints) {
        const elevArc = 1.006;
        const p = proj3(ptLonLat[1], ptLonLat[0], elevArc);
        if (p) {
          if (!started) { ctx.moveTo(p.x, p.y); started = true; }
          else ctx.lineTo(p.x, p.y);
        } else started = false;
      }
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.92)';
      ctx.lineWidth = 2.1;
      ctx.stroke();

      if (state.layer === 'light' && state.pulseProgress > 0) {
        const total = state.arcPoints.length - 1;
        const lightRatio = Math.max(0.1, state.lightDuration_s / Math.max(1e-6, state.fiberDuration_s));
        const lightFrac = Math.min(1, state.pulseProgress / lightRatio);
        const fiberFrac = Math.min(1, state.pulseProgress);

        const pLight = state.arcPoints[Math.round(lightFrac * total)];
        const pFiber = state.arcPoints[Math.round(fiberFrac * total)];
        const drawPulse = (ll, col, r) => {
          if (!ll) return;
          const pt = proj3(ll[1], ll[0], 1.012);
          if (!pt) return;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
        };
        drawPulse(pLight, '#FDE047', 4.6);
        drawPulse(pFiber, '#38BDF8', 4.2);
      }
      ctx.restore();
    }

    // Subsolar indicator & Night Hemisphere Canvas Fallback Shading
    if (state.showTerminator && state.subsolar) {
      const subPt = proj3(state.subsolar.lat, state.subsolar.lon, 1.008);
      if (subPt) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(subPt.x, subPt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.beginPath();
        ctx.arc(subPt.x, subPt.y, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Bounding-box anti-overlap for satellites vs surface Gazetteer pins + top/bottom HUD zones
    const hudTopReserve = w < 480 ? 54 : 38;
    const placedLabelBoxes = [
      { x0: 0, y0: 0, x1: w, y1: hudTopReserve },
      { x0: Math.max(0, w - 160), y0: Math.max(0, h - 56), x1: w, y1: h },
    ];
    const overlapsBox = (b) =>
      b.x0 < 4 || b.x1 > w - 4 || b.y0 < hudTopReserve || b.y1 > h - 38 ||
      placedLabelBoxes.some((o) => !(b.x1 <= o.x0 || b.x0 >= o.x1 || b.y1 <= o.y0 || b.y0 >= o.y1));

    const tryPlaceLabel = (anchorX, anchorY, labelStr, charW, fontStr, fillCol, outlineCol, forceIfImportant = false) => {
      const tw = Math.min(w * 0.45, Math.max(22, labelStr.length * charW + 4));
      const th = 12;
      const slots = [
        { tx: anchorX + 8, ty: anchorY + 3, align: 'left', bx: anchorX + 6, by: anchorY - 8 },
        { tx: anchorX, ty: anchorY - 9, align: 'center', bx: anchorX - tw * 0.5, by: anchorY - 19 },
        { tx: anchorX, ty: anchorY + 15, align: 'center', bx: anchorX - tw * 0.5, by: anchorY + 5 },
        { tx: anchorX - 8, ty: anchorY + 3, align: 'right', bx: anchorX - tw - 8, by: anchorY - 8 },
      ];
      let chosen = null;
      let chosenBox = null;
      for (const s of slots) {
        const box = { x0: s.bx, y0: s.by, x1: s.bx + tw, y1: s.by + th };
        if (!overlapsBox(box)) {
          chosen = s;
          chosenBox = box;
          break;
        }
      }
      if (!chosen && forceIfImportant) {
        const cx0 = Math.max(6, Math.min(w - tw - 6, anchorX + 8));
        const cy0 = Math.max(hudTopReserve + 2, Math.min(h - 46, anchorY - 8));
        chosenBox = { x0: cx0, y0: cy0, x1: cx0 + tw, y1: cy0 + th };
        chosen = { tx: cx0, ty: cy0 + 10, align: 'left' };
      }
      if (!chosen || !chosenBox) return;
      placedLabelBoxes.push(chosenBox);
      ctx.font = fontStr;
      ctx.textAlign = chosen.align;
      if (outlineCol) {
        ctx.fillStyle = outlineCol;
        ctx.fillText(labelStr, chosen.tx + 1, chosen.ty + 1);
      }
      ctx.fillStyle = fillCol;
      ctx.fillText(labelStr, chosen.tx, chosen.ty);
    };

    // 3D Orbital Rings & Clickable Satellites (ISS, GPS, GEO)
    if (Array.isArray(state.orbitMarkers) && state.orbitMarkers.length > 0) {
      ctx.save();
      for (const sat of state.orbitMarkers) {
        const orbitR = sat.id === 'orb-iss' ? 1.075 : sat.id === 'orb-gps' ? 1.24 : 1.42;
        const incRad = (Number(sat.inclinationDeg) || 0) * DEG2RAD;
        ctx.strokeStyle = sat.id === 'orb-gps' ? 'rgba(56, 189, 248, 0.42)' : sat.id === 'orb-geo' ? 'rgba(245, 158, 11, 0.42)' : 'rgba(45, 212, 191, 0.45)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        let drawRing = false;
        for (let deg = 0; deg <= 360; deg += 8) {
          const a = deg * DEG2RAD;
          const x = orbitR * Math.cos(a);
          const y = orbitR * Math.sin(a) * Math.cos(incRad);
          const z = orbitR * Math.sin(a) * Math.sin(incRad);
          // Hide segment strictly behind unit Earth globe
          const bDot = x * camDirNorm[0] + y * camDirNorm[1] + z * camDirNorm[2];
          const perp2 = (x * x + y * y + z * z) - bDot * bDot;
          if (bDot < 0 && perp2 < 0.98) { drawRing = false; continue; }
          const pt = projectPoint3D([x, y, z], { basis, width: w, height: h, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
          if (pt) {
            if (!drawRing) { ctx.moveTo(pt.x, pt.y); drawRing = true; }
            else ctx.lineTo(pt.x, pt.y);
          }
        }
        ctx.stroke();

        // Satellite node itself
        const p3 = geoToUnit3D(sat.lat, sat.lon, orbitR);
        const sPt = projectPoint3D(p3, { basis, width: w, height: h, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
        const bDot = p3[0] * camDirNorm[0] + p3[1] * camDirNorm[1] + p3[2] * camDirNorm[2];
        const perp2 = (p3[0] * p3[0] + p3[1] * p3[1] + p3[2] * p3[2]) - bDot * bDot;
        if (sPt && !(bDot < 0 && perp2 < 0.98)) {
          ctx.fillStyle = sat.color || '#38BDF8';
          ctx.beginPath();
          ctx.arc(sPt.x, sPt.y, 4.2, 0, Math.PI * 2);
          ctx.fill();
          tryPlaceLabel(sPt.x, sPt.y, sat.shortTag || sat.name, 5.8, '700 9.5px ui-monospace, monospace', '#E2E8F0', '#080B10', false);
        }
      }
      ctx.restore();
    }

    // Gazetteer surface pins + Origin A / Dest B
    const drawEntries = state.dest && state.dest.lat !== null && !state.entries.some((e) => e.id === state.dest.id)
      ? [...state.entries, state.dest]
      : state.entries;
    for (const entry of drawEntries) {
      if (!entry || entry.kind === 'orbit' || entry.lat === null || entry.lon === null) continue;
      const pt = proj3(entry.lat, entry.lon, 1.005);
      if (!pt) continue;
      const isOrigin = state.origin?.id === entry.id;
      const isDest = state.dest?.id === entry.id;
      const isHome = state.homeId === entry.id;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isOrigin || isDest ? 5.0 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = isOrigin ? '#2DD4BF' : isDest ? '#F59E0B' : '#94A3B8';
      ctx.fill();
      if (isOrigin || isDest || isHome) {
        tryPlaceLabel(pt.x, pt.y, entry.name, 6.2, '600 10.5px system-ui, sans-serif', '#F1F5F9', '#080B10', isOrigin || isDest);
      }
    }

    // Adaptive 3-tier Zoom-LOD Countries, Capitals, Cities & Search Highlight (strictly collision-avoided)
    let activeLodTier = resolveLabelTier(cam.zoom);
    if (state.showAdaptiveLabels && (state.atlasCountriesDb || state.atlasCitiesDb || state.searchHighlight || (state.atlasExtraTowns?.length ?? 0) > 0)) {
      const cands = buildAtlasLabelCandidates({
        countriesDb: state.atlasCountriesDb,
        citiesDb: state.atlasCitiesDb,
        extraTowns: state.atlasExtraTowns,
        zoom: cam.zoom,
        searchHighlight: state.searchHighlight,
      });
      const projected = [];
      for (const c of cands) {
        const p3 = geoToUnit3D(c.lat, c.lon, 1.004);
        const facing = p3[0] * camDirNorm[0] + p3[1] * camDirNorm[1] + p3[2] * camDirNorm[2];
        if (!c.force && facing < 0.14) continue;
        if (facing < 0) continue;
        const pt = projectPoint3D(p3, { basis, width: w, height: h, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
        if (!pt) continue;
        projected.push({ ...c, x: pt.x, y: pt.y });
      }
      const { tier, placed } = selectAdaptiveLabels({
        projectedCandidates: projected,
        width: w,
        height: h,
        initialOccupiedBoxes: placedLabelBoxes,
        zoom: cam.zoom,
      });
      activeLodTier = tier;
      ctx.save();
      for (const item of placed) {
        if (item.kind === 'highlight') {
          ctx.beginPath();
          ctx.arc(item.x, item.y, 8.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#FBBF24';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(item.x, item.y, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = '#FBBF24';
          ctx.fill();
        } else if (item.dotRadius > 0) {
          ctx.beginPath();
          ctx.arc(item.x, item.y, item.dotRadius, 0, Math.PI * 2);
          ctx.fillStyle = item.color;
          ctx.fill();
        }
        ctx.font = item.font;
        ctx.textAlign = item.align;
        ctx.fillStyle = 'rgba(6, 10, 18, 0.9)';
        ctx.fillText(item.display, item.tx + 1, item.ty + 1);
        ctx.fillStyle = item.color;
        ctx.fillText(item.display, item.tx, item.ty);
      }
      ctx.restore();
    }

    // Epistemic / Texture footer inside canvas (left-bounded strictly clear of bottom-right + / - / Home controls)
    ctx.save();
    const maxFootW = Math.max(96, w - 166);
    ctx.font = '600 8.5px ui-monospace, monospace';
    if (state.scalarField !== 'none' || state.showDipoleField || state.showClouds) {
      const badges = [];
      if (state.scalarField === 'egm96-geoid') badges.push('EGM96 n<=4 [L3]');
      else if (state.scalarField === 'somigliana-g') badges.push('SOMIGLIANA g [L1]');
      if (state.showDipoleField) badges.push('11° DIPOLE [L5]');
      if (state.showClouds && webglActive) badges.push('CLOUDS [UTC]');
      if (badges.length) {
        ctx.fillStyle = '#FBBF24';
        drawFittedText(ctx, badges.join(' · '), 10, h - 22, maxFootW, 'left');
      }
    }
    const modeFoot = webglActive
      ? `3D WebGL (${profile.label}) · LOD:${activeLodTier.toUpperCase()} · WGS84`
      : `3D 2D-Fallback · LOD:${activeLodTier.toUpperCase()} · WGS84`;
    ctx.fillStyle = 'rgba(159, 176, 196, 0.85)';
    drawFittedText(ctx, modeFoot, 10, h - 8, maxFootW, 'left');
    ctx.restore();
  }

  const sceneHost = createVisualSceneHost(glCanvas || overlayCanvas, {
    tierManager,
    preferWebGL: true,
    onInitGL: initAtlasGL,
    onDisposeGL: () => { glRes = null; },
    onRenderGL: renderAtlasGL,
    onRender2D: renderOverlay3D,
    onResize: ({ width: w, height: h, dpr: nextDpr }) => {
      width = w;
      height = h;
      dpr = nextDpr;
      if (overlayCanvas && is3DMode()) {
        overlayCanvas.width = Math.round(w * dpr);
        overlayCanvas.height = Math.round(h * dpr);
      }
    },
    onContextStatusChange: (s) => {
      if (glCanvas?.style) {
        glCanvas.style.display = is3DMode() && s.api !== 'canvas2d' ? 'block' : 'none';
      }
      onRendererStatusChange?.({ ...s, textureStatus: textureManager.getStatus() });
    },
  });

  function redraw3D() {
    if (!isDestroyed && is3DMode()) sceneHost.requestDraw();
  }

  function stopPulse() {
    if (pulseRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pulseRafId);
    }
    pulseRafId = null;
    state.pulseRunning = false;
    globe2d.stopPulse();
  }

  function stopGlide() {
    if (glideRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(glideRafId);
    }
    glideRafId = null;
  }

  function replayPulse() {
    if (!is3DMode()) {
      globe2d.replayPulse();
      return;
    }
    stopPulse();
    if (prefersReducedMotion() || state.layer !== 'light' || typeof requestAnimationFrame !== 'function') {
      state.pulseProgress = 0.65;
      sceneHost.drawNow();
      return;
    }
    state.pulseRunning = true;
    state.pulseProgress = 0;
    pulseStartMs = performance.now();
    const tick = (now) => {
      if (!state.pulseRunning || !is3DMode()) {
        stopPulse();
        return;
      }
      state.pulseProgress = Math.min(1, (now - pulseStartMs) / 2600);
      sceneHost.drawNow();
      if (state.pulseProgress < 1) {
        pulseRafId = requestAnimationFrame(tick);
      } else {
        stopPulse();
      }
    };
    pulseRafId = requestAnimationFrame(tick);
  }

  function focusOn(lonDeg, latDeg, zoom = null, { instant = false } = {}) {
    if (!is3DMode()) {
      globe2d.focusOn(lonDeg, latDeg, { instant });
      return;
    }
    const animating = camera.focusOn(lonDeg, latDeg, zoom, { instant });
    if (!animating || typeof requestAnimationFrame !== 'function') {
      sceneHost.drawNow();
      return;
    }
    stopGlide();
    let prev = performance.now();
    const stepGlide = (now) => {
      if (isDestroyed || !is3DMode()) {
        stopGlide();
        return;
      }
      const dt = (now - prev) / 1000;
      prev = now;
      const keepGoing = camera.step(dt);
      sceneHost.drawNow();
      if (keepGoing) glideRafId = requestAnimationFrame(stepGlide);
      else stopGlide();
    };
    glideRafId = requestAnimationFrame(stepGlide);
  }

  // Unified gesture controller ONLY active on 3D mode (2D modes use globe2d's own handlers)
  const pointerCtrl = createUnifiedPointerController(overlayCanvas, {
    tapSlopPx: 10,
    onGestureStart: () => { if (is3DMode()) stopGlide(); },
    onDrag: ({ dx, dy }) => {
      if (!is3DMode()) return;
      camera.orbitBy(dx * 0.35, dy * 0.35);
      sceneHost.drawNow();
    },
    onPinch: ({ scaleFactor, panDx, panDy }) => {
      if (!is3DMode()) return;
      camera.zoomBy(scaleFactor);
      if (Math.hypot(panDx, panDy) > 0.5) camera.panBy(panDx * 0.4, panDy * 0.4);
      sceneHost.drawNow();
    },
    onWheel: ({ factor }) => {
      if (!is3DMode()) return;
      camera.zoomBy(factor);
      sceneHost.drawNow();
    },
    onHover: ({ clientX, clientY }) => {
      if (!is3DMode() || typeof onHoverCoordinates !== 'function') return;
      const rect = overlayCanvas.getBoundingClientRect?.() ?? { left: 0, top: 0 };
      const cam = camera.getState();
      const picked = pickUnitSphereRay({
        px: clientX - rect.left,
        py: clientY - rect.top,
        width,
        height,
        fovDeg: cam.fovDeg,
        lonDeg: cam.lonDeg,
        latDeg: cam.latDeg,
        distance: cam.distance,
        panX: cam.panX,
        panY: cam.panY,
      });
      onHoverCoordinates(picked);
    },
    onTap: ({ clientX, clientY }) => {
      if (!is3DMode()) return;
      const rect = overlayCanvas.getBoundingClientRect?.() ?? { left: 0, top: 0 };
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const cam = camera.getState();
      const basis = camera.getBasis();
      const camDirNorm = [basis.camPos[0] / cam.distance, basis.camPos[1] / cam.distance, basis.camPos[2] / cam.distance];

      // 1. Check 3D orbital satellites first
      let bestSat = null;
      let bestSatDist = 24;
      for (const sat of state.orbitMarkers ?? []) {
        const orbitR = sat.id === 'orb-iss' ? 1.075 : sat.id === 'orb-gps' ? 1.24 : 1.42;
        const p3 = geoToUnit3D(sat.lat, sat.lon, orbitR);
        const sPt = projectPoint3D(p3, { basis, width, height, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
        if (!sPt) continue;
        const d = Math.hypot(sPt.x - px, sPt.y - py);
        if (d < bestSatDist) {
          bestSatDist = d;
          bestSat = sat;
        }
      }
      if (bestSat && typeof onSelectOrbit === 'function') {
        onSelectOrbit(bestSat);
        return;
      }

      // 2. Check visible surface Gazetteer entries
      let bestEntry = null;
      let bestDist = 26;
      for (const entry of state.entries ?? []) {
        if (!entry || entry.kind === 'orbit' || entry.lat === null || entry.lon === null) continue;
        const p3 = geoToUnit3D(entry.lat, entry.lon, 1.005);
        if (p3[0] * camDirNorm[0] + p3[1] * camDirNorm[1] + p3[2] * camDirNorm[2] < 0) continue;
        const pt = projectPoint3D(p3, { basis, width, height, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY });
        if (!pt) continue;
        const d = Math.hypot(pt.x - px, pt.y - py);
        if (d < bestDist) {
          bestDist = d;
          bestEntry = entry;
        }
      }
      if (bestEntry && typeof onSelectEntry === 'function') {
        onSelectEntry(bestEntry);
        return;
      }

      // 3. Exact Ray-Sphere Coordinate Pick on rotating 3D Earth
      const hit = pickUnitSphereRay({
        px,
        py,
        width,
        height,
        fovDeg: cam.fovDeg,
        lonDeg: cam.lonDeg,
        latDeg: cam.latDeg,
        distance: cam.distance,
        panX: cam.panX,
        panY: cam.panY,
      });
      if (hit && typeof onTapCoordinates === 'function') {
        onTapCoordinates({ lat: hit.lat, lon: hit.lon });
      }
    },
  });

  function syncModeVisibility() {
    const active3D = is3DMode();
    globe2d.setSuspended(active3D);
    const diag = sceneHost.getDiagnostics();
    if (glCanvas?.style) {
      glCanvas.style.display = active3D && diag.api !== 'canvas2d' ? 'block' : 'none';
    }
  }

  return {
    resize() {
      syncModeVisibility();
      if (is3DMode()) sceneHost.resize();
      else globe2d.resize();
    },
    setState(patch = {}) {
      const prevMode = state.mode;
      state = { ...state, ...patch };
      syncModeVisibility();
      if (is3DMode()) {
        if (prevMode !== 'earth3d') sceneHost.resize();
        else sceneHost.drawNow();
      } else {
        globe2d.setState({ ...state, mode: state.mode });
      }
    },
    setCountriesGeoJson(geo) {
      countriesGeoJson = geo;
      globe2d.setCountriesGeoJson(geo);
      redraw3D();
    },
    focusOn,
    replayPulse,
    stopPulse,
    zoomBy(mult) {
      if (is3DMode()) {
        camera.zoomBy(mult);
        sceneHost.drawNow();
      } else {
        globe2d.zoomBy(mult);
      }
    },
    resetView() {
      if (is3DMode()) {
        if (state.origin) focusOn(state.origin.lon, state.origin.lat, 1.0);
        else {
          camera.reset();
          sceneHost.drawNow();
        }
      } else {
        globe2d.resetView();
      }
    },
    getCameraState: () => camera.getState(),
    pickScreenPoint: (px, py) => {
      const cam = camera.getState();
      return pickUnitSphereRay({
        px,
        py,
        width,
        height,
        fovDeg: cam.fovDeg,
        lonDeg: cam.lonDeg,
        latDeg: cam.latDeg,
        distance: cam.distance,
        panX: cam.panX,
        panY: cam.panY,
      });
    },
    getTierManager: () => tierManager,
    getTextureManager: () => textureManager,
    getDiagnostics: () => ({
      ...sceneHost.getDiagnostics(),
      mode: state.mode,
      textureStatus: textureManager.getStatus(),
    }),
    destroy() {
      isDestroyed = true;
      stopPulse();
      stopGlide();
      pointerCtrl.destroy();
      textureManager.disposeAll(sceneHost.getGL());
      sceneHost.destroy();
      globe2d.destroy();
      if (ownsTierMgr) tierManager.destroy();
      if (glCanvas?.parentElement && typeof glCanvas.parentElement.removeChild === 'function') {
        glCanvas.parentElement.removeChild(glCanvas);
      }
    },
  };
}
