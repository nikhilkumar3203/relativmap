/**
 * HiDPI Canvas 2D Space & HUD Overlay Renderer for RELATIVMAP: TIMEFLOW.
 * Serves both as the crisp 2D reticle/label/orbit overlay over WebGL AND the complete
 * zero-dependency Canvas 2D fallback renderer when WebGL is disabled or lost.
 * Uses Float64 camera-relative subtraction via render/camera3d.js.
 */

import { createCamera3D } from './camera3d.js';
import { createCameraRig } from './camera-rig.js';
import { createStarfieldCatalog } from './starfield.js';
import { drawWayfinderMarkers, findWayfinderHit } from './wayfinder-hud.js';
import { buildGravityWellWireframe } from './gravity-well.js';

const DEG2RAD = Math.PI / 180;

export function createTimeflowRenderer(
  canvas,
  engine,
  {
    onSelectBody = null,
    onEmptyTap = null,
    onDoubleTapBody = null,
    onLongPressBody = null,
    onWayfinderTap = null,
    onCanvasGestureStart = null,
    onCameraChange = null,
    onRenderFrame = null,
    hudOnly = false,
    webglWorldLines = false,
    starfield = null,
  } = {},
) {
  const ctx = canvas.getContext('2d');
  const auM = engine.constants.AU.value;
  const camera = createCamera3D();
  const rig = createCameraRig(camera, { auM });
  const sky = starfield ?? createStarfieldCatalog();

  let width = 0;
  let height = 0;
  let hudOverlayMode = Boolean(hudOnly);
  let hasWebGLWorldLines = Boolean(webglWorldLines);
  let showOrbits = true;
  let showTrails = true;
  let showLabels = true;
  let showRefBeam = true;
  let showConstellations = false;
  let showGravityWell = false;
  let isolateOrbit = false;
  let showPredicted = true;
  let showWayfinder = true;
  let cleanMode = false;
  let perfMonitor = null;
  let slingshotPreview = null;
  let transferOverlay = null;
  let craftMarkers = null;
  let relativityState = null;
  let exoState = null;
  let interactiveTool = null;
  let lastWayfinderMarkers = [];
  let activeFilter = 'all'; // 'all' | 'planet' | 'moon' | 'dwarf-planet' | 'asteroid' | 'comet' | 'spacecraft' | 'fav'
  let favouriteIds = new Set();
  let simMode = 'ephemeris'; // 'ephemeris' | 'nbody' | 'sandbox'
  let isHypotheticalSim = false;
  let selectedId = 'earth';
  let referenceId = 'sun';
  let snapshot = null; // output of ephemeris or nbody snapshot
  let trailBuffer = null;
  let predictedPaths = null; // optional forward/reverse N-body trajectory map { [id]: [[x_m,y_m,z_m], ...] }
  let chaosProfile = null;
  let retardedOverlay = null;
  let lastProjected = [];
  let lastPlacedLabels = [];
  let lastSceneProjection = null;
  let epochJdTdb = 2451545.0;
  let epochSplit = null;

  function drawSkyDome2DBackdrop(b, skyEnu, sunDirWorld, focalPx) {
    if (!skyEnu) return;
    const pal = skyEnu.palette;
    if (!pal.hasAtmosphere) return;
    const U = skyEnu.up;
    const sunAlt = sunDirWorld[0] * U[0] + sunDirWorld[1] * U[1] + sunDirWorld[2] * U[2];
    const dayMix = Math.max(0, Math.min(1, (sunAlt + 0.18) / 0.42));
    const twMix = Math.exp(-Math.pow((sunAlt + 0.02) / 0.14, 2));
    const mixRgb = (a, c, t) => [
      Math.round((a[0] + (c[0] - a[0]) * t) * 255),
      Math.round((a[1] + (c[1] - a[1]) * t) * 255),
      Math.round((a[2] + (c[2] - a[2]) * t) * 255),
    ];
    const zRgb = mixRgb(pal.zenithNight, pal.zenithDay, dayMix);
    const hRgb = mixRgb(pal.zenithNight, pal.horizonDay, dayMix);
    const alpha = Math.min(0.9, (0.22 + 0.68 * dayMix + 0.35 * twMix) * pal.hazeDensity);
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, `rgba(${zRgb[0]}, ${zRgb[1]}, ${zRgb[2]}, ${alpha.toFixed(2)})`);
    grad.addColorStop(0.75, `rgba(${hRgb[0]}, ${hRgb[1]}, ${hRgb[2]}, ${alpha.toFixed(2)})`);
    grad.addColorStop(1, `rgba(${hRgb[0]}, ${hRgb[1]}, ${hRgb[2]}, ${alpha.toFixed(2)})`);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  function drawSkyDomeHorizonHud(b, skyEnu, sunDirWorld, focalPx, skySunAltAz, skyTargetAltAz, drawOpaqueGround) {
    if (!skyEnu) return;
    const pal = skyEnu.palette;
    const U = skyEnu.up;
    const cy = height * 0.5 + (Number(camera.state.viewportOffsetY_px) || 0);
    const dirs = [];
    for (let az = 0; az <= 360; az += 10) {
      const a = az * DEG2RAD;
      const wDir = [
        Math.sin(a) * skyEnu.east[0] + Math.cos(a) * skyEnu.north[0],
        Math.sin(a) * skyEnu.east[1] + Math.cos(a) * skyEnu.north[1],
        Math.sin(a) * skyEnu.east[2] + Math.cos(a) * skyEnu.north[2],
      ];
      const zc = wDir[0] * b.forward[0] + wDir[1] * b.forward[1] + wDir[2] * b.forward[2];
      const xc = wDir[0] * b.right[0] + wDir[1] * b.right[1] + wDir[2] * b.right[2];
      const yc = wDir[0] * b.up[0] + wDir[1] * b.up[1] + wDir[2] * b.up[2];
      if (zc > 0.05) {
        dirs.push({ az, sx: width * 0.5 + (xc / zc) * focalPx, sy: cy - (yc / zc) * focalPx });
      } else {
        dirs.push(null);
      }
    }

    if (drawOpaqueGround) {
      const sunAlt = sunDirWorld[0] * U[0] + sunDirWorld[1] * U[1] + sunDirWorld[2] * U[2];
      const lit = 0.22 + 0.78 * Math.max(0, sunAlt + 0.15);
      const gc = pal.groundColor;
      const gr = Math.round(gc[0] * lit * 255);
      const gg = Math.round(gc[1] * lit * 255);
      const gb = Math.round(gc[2] * lit * 255);
      ctx.save();
      ctx.fillStyle = `rgb(${gr}, ${gg}, ${gb})`;
      ctx.beginPath();
      let started = false;
      let firstX = 0;
      let lastX = width;
      for (const p of dirs) {
        if (!p) continue;
        if (!started) {
          firstX = p.sx;
          ctx.moveTo(p.sx, p.sy);
          started = true;
        } else {
          ctx.lineTo(p.sx, p.sy);
        }
        lastX = p.sx;
      }
      if (started) {
        ctx.lineTo(lastX, height + 40);
        ctx.lineTo(firstX, height + 40);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Horizon line & cardinal compass labels (N/NE/E/SE/S/SW/W/NW)
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    let pen = false;
    for (const p of dirs) {
      if (!p) { pen = false; continue; }
      if (!pen) { ctx.moveTo(p.sx, p.sy); pen = true; }
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.stroke();

    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.fillStyle = '#7DD3FC';
    ctx.textAlign = 'center';
    for (const p of dirs) {
      if (!p || !labels[p.az]) continue;
      if (p.sx >= 16 && p.sx <= width - 16 && p.sy >= 36 && p.sy <= height - 20) {
        ctx.fillText(labels[p.az], p.sx, p.sy + 12);
      }
    }

    // Top-right concise Alt/Az telemetry readout
    if (!cleanMode) {
      const lines = [
        `${rig.skySite.siteName || rig.skySite.bodyId} (${rig.skySite.lat_deg.toFixed(1)}°, ${rig.skySite.lon_deg.toFixed(1)}°) · FOV ${camera.state.fov_deg.toFixed(0)}°`,
      ];
      if (skySunAltAz) {
        lines.push(`Sun Alt ${skySunAltAz.altitude_deg.toFixed(1)}° · Az ${skySunAltAz.azimuth_deg.toFixed(1)}° (${skySunAltAz.angularDiameter_arcmin.toFixed(1)}′)`);
      }
      if (skyTargetAltAz) {
        lines.push(`Target Alt ${skyTargetAltAz.altitude_deg.toFixed(1)}° · Az ${skyTargetAltAz.azimuth_deg.toFixed(1)}°`);
      }
      lines.push('REPRESENTATIVE HORIZON · TRUE 1:1 SKY');
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.textAlign = 'left';
      for (let idx = 0; idx < lines.length; idx += 1) {
        ctx.fillText(lines[idx], 10, height - 66 + idx * 13);
      }
    }
    ctx.restore();
  }

  function drawPilotCockpitHud(pilotTelem) {
    if (!pilotTelem || cleanMode) return;
    const cx = width * 0.5;
    const cy = height * 0.5 + (Number(camera.state.viewportOffsetY_px) || 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.62)';
    ctx.lineWidth = 1.25;
    // Center reticle brackets
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.moveTo(cx + 10, cy);
    ctx.lineTo(cx + 26, cy);
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx, cy - 7);
    ctx.moveTo(cx, cy + 7);
    ctx.lineTo(cx, cy + 16);
    ctx.stroke();

    const spdLabel = pilotTelem.speed_c > 0.01
      ? `${(pilotTelem.speedAU_s).toFixed(3)} AU/s (${pilotTelem.speed_c.toFixed(1)} c viz)`
      : `${pilotTelem.speed_kms.toFixed(1)} km/s`;
    const altLabel = pilotTelem.nearestSurfaceDist_AU > 0.02
      ? `${pilotTelem.nearestSurfaceDist_AU.toFixed(3)} AU`
      : `${Math.round(pilotTelem.nearestSurfaceDist_km).toLocaleString()} km`;
    const hudStr = `PILOT (${pilotTelem.cockpitMode.toUpperCase()}) · ${spdLabel} · Alt above ${pilotTelem.nearestBodyName}: ${altLabel}`;
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(45, 212, 191, 0.94)';
    ctx.textAlign = 'left';
    ctx.fillText(hudStr, 10, height - 28);
    ctx.restore();
  }

  // Static orbital wireframe curves cache in heliocentric AU
  const helioCurveCache = new Map();

  function getHelioOrbitCurveAU(body) {
    if (helioCurveCache.has(body.id)) return helioCurveCache.get(body.id);
    if (!body.elements || body.parentId !== 'sun' || body.kind === 'star') return null;

    const el = body.elements;
    let curvePtsM = null;
    if (body.propagator === 'standish' || body.propagator === 'standish-emb' || body.propagator === 'standish-fourier') {
      curvePtsM = engine.kepler.sampleOrbitCurve({
        semiMajorAxis_m: el.a_AU * auM,
        eccentricity: el.e,
        inclination_deg: el.i_deg,
        raan_deg: el.Omega_deg,
        argPeriapsis_deg: el.varpi_deg - el.Omega_deg,
        steps: 96,
      }).points;
    } else if (body.propagator === 'kepler-osculating' || body.propagator === 'kepler-hyperbolic') {
      curvePtsM = engine.kepler.sampleOrbitCurve({
        semiMajorAxis_m: el.a_AU * auM,
        eccentricity: el.e,
        inclination_deg: el.i_deg,
        raan_deg: el.Omega_deg,
        argPeriapsis_deg: el.omega_deg,
        steps: 108,
        maxRadius_m: body.id === 'voyager-1' ? 200 * auM : 18 * auM,
      }).points;
    }
    if (!curvePtsM) return null;
    const ptsAU = curvePtsM.map((p) => [p[0] / auM, p[1] / auM, p[2] / auM]);
    helioCurveCache.set(body.id, ptsAU);
    return ptsAU;
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function isBodyVisibleByFilter(body) {
    if (body.id === 'sun' || body.id === selectedId || body.id === referenceId || body.id === camera.state.focusId) {
      return true;
    }
    // In Local Focus mode show moons/craft of focused parent, hide distant unrelated belt asteroids unless selected
    if (camera.state.scaleMode === 'local' && camera.state.focusId !== 'sun') {
      if (body.parentId === camera.state.focusId) return true;
      if (body.kind === 'planet') return true;
      return false;
    }
    if (activeFilter === 'fav') return favouriteIds.has(body.id);
    // Hide small planetocentric moons at wide Solar System overview unless Local mode or explicitly filtered
    if (body.kind === 'moon' && activeFilter !== 'moon') {
      if (camera.state.distance > 0.25) return false;
    }
    if ((body.id === 'iss' || body.id === 'hubble') && activeFilter !== 'spacecraft' && camera.state.distance > 0.01) {
      return false;
    }
    if (activeFilter === 'all') return true;
    return body.kind === activeFilter;
  }

  function drawScenePolyline2D(scenePts, basis, strokeStyle, lineWidth = 1, dashed = false) {
    if (!scenePts || scenePts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < scenePts.length; i += 1) {
      const p = camera.projectPoint(scenePts[i], width, height, basis);
      if (!p.visible || p.x < -width || p.x > width * 2 || p.y < -height || p.y > height * 2) {
        penDown = false;
        continue;
      }
      if (!penDown) {
        ctx.moveTo(p.x, p.y);
        penDown = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function pushWorldPolyline(
    worldPolylines,
    ptsAU,
    bodyMeta,
    focusPosAU,
    focusMeta,
    basis,
    strokeStyle,
    lineWidth = 1,
    dashed = false,
    extra = null,
  ) {
    if (!ptsAU || ptsAU.length < 2) return;
    const scenePts = new Array(ptsAU.length);
    for (let i = 0; i < ptsAU.length; i += 1) {
      scenePts[i] = rig.mapWorldToScenePos(ptsAU[i], focusPosAU, bodyMeta, focusMeta);
    }
    worldPolylines.push({
      points: scenePts,
      color: strokeStyle,
      widthPx: lineWidth,
      dashed,
      ...(extra || {}),
    });
    if (!hudOverlayMode || !hasWebGLWorldLines) {
      drawScenePolyline2D(scenePts, basis, strokeStyle, lineWidth, dashed);
    }
  }

  function drawPlanetRings(body, centerScenePos, bodyScalePx, proj, focusPosAU, focusMeta, basis) {
    if (!body.ringOuterRadius_m || !body.ringInnerRadius_m) return;
    const tilt = (body.axialTilt_deg ?? 26.73) * DEG2RAD;
    const node = (body.tiltNodeLon_deg ?? 169.5) * DEG2RAD;
    const ci = Math.cos(tilt);
    const si = Math.sin(tilt);
    const cn = Math.cos(node);
    const sn = Math.sin(node);

    // Match scale ratio used for visual disk so rings proportionally wrap Saturn/Uranus
    const baseRadiusAU = body.radius_m / auM;
    const visRatio = Math.max(1, bodyScalePx / Math.max(1e-12, baseRadiusAU * proj.scale));
    const scaleFactor = camera.state.scaleMode === 'physical' ? 1 : visRatio;
    const rInAU = (body.ringInnerRadius_m / auM) * scaleFactor;
    const rOutAU = (body.ringOuterRadius_m / auM) * scaleFactor;
    const ringOpacity = body.ringOpacity ?? (body.id === 'uranus' ? 0.36 : 1.0);
    const ringBaseRgb = body.id === 'uranus'
      ? '128, 216, 230'
      : body.id === 'jupiter'
        ? '186, 152, 126'
        : body.id === 'neptune'
          ? '158, 198, 224'
          : '234, 214, 184';
    const bands = [
      { rAU: rInAU + (rOutAU - rInAU) * 0.25, alpha: Math.min(0.75, 0.45 * ringOpacity), widthMul: 0.40 },
      { rAU: rInAU + (rOutAU - rInAU) * 0.72, alpha: Math.min(0.85, 0.62 * ringOpacity), widthMul: 0.45 },
    ];

    for (const band of bands) {
      ctx.save();
      ctx.strokeStyle = `rgba(${ringBaseRgb}, ${band.alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, Math.min(22, (rOutAU - rInAU) * proj.scale * band.widthMul));
      ctx.beginPath();
      let penDown = false;
      for (let k = 0; k <= 64; k += 1) {
        const a = (k / 64) * Math.PI * 2;
        const lx = band.rAU * Math.cos(a);
        const ly = band.rAU * Math.sin(a);
        const x1 = lx;
        const y1 = ci * ly;
        const z1 = si * ly;
        const rx = cn * x1 - sn * y1;
        const ry = sn * x1 + cn * y1;
        const rz = z1;
        const p = camera.projectPoint([centerScenePos[0] + rx, centerScenePos[1] + ry, centerScenePos[2] + rz], width, height, basis);
        if (!p.visible || p.x < -width * 1.5 || p.x > width * 2.5 || p.y < -height * 1.5 || p.y > height * 2.5) {
          penDown = false;
          continue;
        }
        if (!penDown) {
          ctx.moveTo(p.x, p.y);
          penDown = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const catalog = [...engine.ephemeris.listBodies()];
    const metaById = new Map(catalog.map((b) => [b.id, b]));
    if (snapshot?.bodies) {
      for (const [dynId, dynSt] of Object.entries(snapshot.bodies)) {
        if (!metaById.has(dynId)) {
          const dynMeta = {
            id: dynId,
            name: dynSt.name ?? dynId,
            kind: dynSt.kind ?? 'planet',
            radius_m: dynSt.radius_m ?? 69911000,
            colorHex: dynSt.colorHex ?? '#F43F5E',
            isArtificial: Boolean(dynSt.isArtificial),
            parentId: 'sun',
          };
          metaById.set(dynId, dynMeta);
          catalog.push(dynMeta);
        }
      }
    }

    const frameCtx = snapshot?.bodies
      ? rig.resolveActiveBasis(snapshot, {
          catalog,
          splitEpoch: snapshot.tdbSplit ?? epochSplit,
          jdTdb: snapshot.jdTdb ?? epochJdTdb,
          frames: engine.frames,
          targetId: selectedId,
        })
      : { frameMode: rig.getFrameMode(), basis: camera.getBasis(), anchorWorldAU: [0, 0, 0], skyEnu: null, pilotTelemetry: null };

    const basis = frameCtx.basis;
    const isSkyDome = frameCtx.frameMode === 'sky-dome' && Boolean(frameCtx.skyEnu);
    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((camera.state.fov_deg * 0.5 * Math.PI) / 180);

    let sunDirForSky = [0, 0, 1];
    if (isSkyDome && snapshot?.bodies?.sun?.rVec) {
      const sVec = snapshot.bodies.sun.rVec;
      const oVec = frameCtx.skyEnu.observerWorld_m;
      const dx = sVec[0] - oVec[0];
      const dy = sVec[1] - oVec[1];
      const dz = sVec[2] - oVec[2];
      const dm = Math.hypot(dx, dy, dz) || 1;
      sunDirForSky = [dx / dm, dy / dm, dz / dm];
    }

    if (!hudOverlayMode) {
      // Space backdrop gradient in standalone Canvas 2D fallback mode
      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.8);
      bg.addColorStop(0, '#0E1728');
      bg.addColorStop(1, '#06090F');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      if (isSkyDome) {
        drawSkyDome2DBackdrop(basis, frameCtx.skyEnu, sunDirForSky, focalPx);
      }

      // Infinite sky sphere spectral stars (every star if few, strided nicely for fast 2D fallback + all bright stars)
      const relBeta = relativityState?.beta ?? 0;
      const relHeading = relativityState?.headingUnit ?? [0, 1, 0];
      const useRelAb = relBeta > 0.0001 && Boolean(engine.relativitySim?.aberrateDirection);
      const stride = sky.starCount > 900 ? 4 : 1;
      for (let i = 0; i < sky.starCount; i += 1) {
        if (i >= sky.brightStars.length && (i % stride) !== 0) continue;
        let dx = sky.dirs[i * 3];
        let dy = sky.dirs[i * 3 + 1];
        let dz = sky.dirs[i * 3 + 2];
        let dopplerFac = 1;
        if (useRelAb) {
          const ab = engine.relativitySim.aberrateDirection([dx, dy, dz], relHeading, relBeta);
          dx = ab.aberratedDir[0];
          dy = ab.aberratedDir[1];
          dz = ab.aberratedDir[2];
          dopplerFac = ab.dopplerFactor;
        }
        if (isSkyDome && (dx * frameCtx.skyEnu.up[0] + dy * frameCtx.skyEnu.up[1] + dz * frameCtx.skyEnu.up[2]) < -0.02) {
          continue;
        }
        const zc = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
        if (zc <= 0.15) continue;
        const xc = dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2];
        const yc = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2];
        const sx = width * 0.5 + (xc / zc) * focalPx;
        const sy = height * 0.5 - (yc / zc) * focalPx;
        if (sx < 0 || sx > width || sy < 0 || sy > height) continue;
        let rC = sky.colors[i * 3];
        let gC = sky.colors[i * 3 + 1];
        let bC = sky.colors[i * 3 + 2];
        if (useRelAb) {
          const sh = Math.max(-0.85, Math.min(0.95, (dopplerFac - 1) * 0.55));
          if (sh >= 0) {
            rC += (0.42 - rC) * sh;
            gC += (0.85 - gC) * sh;
            bC += (1.0 - bC) * sh;
          } else {
            rC += (1.0 - rC) * (-sh);
            gC += (0.34 - gC) * (-sh);
            bC += (0.22 - bC) * (-sh);
          }
        }
        const r = Math.round(rC * 255);
        const g = Math.round(gC * 255);
        const b = Math.round(bC * 255);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${sky.alphas[i].toFixed(2)})`;
        const sz = sky.sizes[i];
        ctx.fillRect(sx, sy, sz, sz);
      }

      if (showConstellations) {
        ctx.save();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        for (const c of sky.constellations) {
          for (const [a, b] of c.segments) {
            const za = a[0] * basis.forward[0] + a[1] * basis.forward[1] + a[2] * basis.forward[2];
            const zb = b[0] * basis.forward[0] + b[1] * basis.forward[1] + b[2] * basis.forward[2];
            if (za <= 0.2 || zb <= 0.2) continue;
            const xa = a[0] * basis.right[0] + a[1] * basis.right[1] + a[2] * basis.right[2];
            const ya = a[0] * basis.up[0] + a[1] * basis.up[1] + a[2] * basis.up[2];
            const xb = b[0] * basis.right[0] + b[1] * basis.right[1] + b[2] * basis.right[2];
            const yb = b[0] * basis.up[0] + b[1] * basis.up[1] + b[2] * basis.up[2];
            ctx.moveTo(width * 0.5 + (xa / za) * focalPx, height * 0.5 - (ya / za) * focalPx);
            ctx.lineTo(width * 0.5 + (xb / zb) * focalPx, height * 0.5 - (yb / zb) * focalPx);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    if (!snapshot || !snapshot.bodies) {
      lastSceneProjection = { width, height, basis, focalPx, focusPosAU: [0, 0, 0], renderItems: [], sunItem: null, frameCtx };
      onRenderFrame?.(lastSceneProjection);
      if (isSkyDome) drawSkyDomeHorizonHud(basis, frameCtx.skyEnu, sunDirForSky, focalPx, null, null, !hudOverlayMode);
      return;
    }

    const focusMeta = metaById.get(camera.state.focusId) ?? metaById.get('sun');
    const focusPosAU = frameCtx.anchorWorldAU;
    const worldPolylines = [];

    // Reference ecliptic scale grid rings (hidden in Surface Sky-Dome & Pilot cockpit views)
    const gridRadiiAU = (isSkyDome || frameCtx.frameMode === 'pilot')
      ? []
      : camera.state.scaleMode === 'local' && camera.state.focusId !== 'sun'
        ? [0.00257] // Moon mean distance 384,400 km ~ 0.00257 AU
        : [1, 5.2, 30];
    for (const rRing of gridRadiiAU) {
      const ringPts = [];
      for (let k = 0; k <= 64; k += 1) {
        const a = (k / 64) * Math.PI * 2;
        const base = camera.state.scaleMode === 'local' ? focusPosAU : [0, 0, 0];
        ringPts.push([base[0] + rRing * Math.cos(a), base[1] + rRing * Math.sin(a), base[2]]);
      }
      pushWorldPolyline(worldPolylines, ringPts, null, focusPosAU, focusMeta, basis, 'rgba(122, 140, 163, 0.16)', 1, true);
    }

    // Vernal Equinox +X reference axis tick
    const eqAxis = [[0, 0, 0], [1.25, 0, 0]];
    if (camera.state.scaleMode !== 'local' || camera.state.focusId === 'sun') {
      pushWorldPolyline(worldPolylines, eqAxis, null, focusPosAU, focusMeta, basis, 'rgba(56, 189, 248, 0.28)', 1, false);
    }

    const isOrbitVisible = (body) => {
      if (!isolateOrbit) return true;
      const selMetaObj = metaById.get(selectedId);
      return (
        body.id === selectedId ||
        body.id === referenceId ||
        body.id === camera.state.focusId ||
        body.parentId === selectedId ||
        (selMetaObj?.parentId && body.id === selMetaObj.parentId)
      );
    };

    // Orbital wireframe paths (suppress in modified Sandbox / hypothetical runs; fade in N-body so integrated trails lead)
    if (showOrbits && simMode !== 'sandbox' && !isHypotheticalSim) {
      const nbodyFade = simMode === 'nbody';
      for (const body of catalog) {
        if (!snapshot.bodies[body.id]) continue; // Only draw paths for active bodies in current simulation mode
        if (!isBodyVisibleByFilter(body) || !isOrbitVisible(body)) continue;
        if (body.parentId === 'sun') {
          const ptsAU = getHelioOrbitCurveAU(body);
          if (!ptsAU) continue;
          const isSel = body.id === selectedId;
          const stroke = nbodyFade ? `${body.colorHex}26` : isSel ? body.colorHex : `${body.colorHex}55`;
          pushWorldPolyline(worldPolylines, ptsAU, body, focusPosAU, focusMeta, basis, stroke, isSel && !nbodyFade ? 1.8 : 1.0, body.kind === 'comet' || nbodyFade);
        } else if (camera.state.scaleMode === 'local' && body.parentId === camera.state.focusId && body.elements?.a_km) {
          // Draw circularized / local moon orbit ring around focused host planet
          const pts = [];
          const rAU = (body.elements.a_km * 1000) / auM;
          for (let k = 0; k <= 48; k += 1) {
            const ang = (k / 48) * Math.PI * 2;
            pts.push([focusPosAU[0] + rAU * Math.cos(ang), focusPosAU[1] + rAU * Math.sin(ang), focusPosAU[2]]);
          }
          const isSel = body.id === selectedId;
          pushWorldPolyline(worldPolylines, pts, body, focusPosAU, focusMeta, basis, isSel && !nbodyFade ? body.colorHex : 'rgba(148,163,184,0.22)', isSel && !nbodyFade ? 1.5 : 0.9, nbodyFade);
        }
      }
    }

    // Deep-Time (>5 Myr) Lyapunov Chaos phase-uncertainty rings + expanded Solar Red Giant photosphere shell
    if (chaosProfile?.showChaosRings) {
      const spreadDeg = Math.max(8, Math.min(360, chaosProfile.phaseSpread_deg ?? 360));
      for (const body of catalog) {
        const st = snapshot.bodies[body.id];
        if (!st || body.kind !== 'planet' || !isBodyVisibleByFilter(body)) continue;
        const ptsAU = getHelioOrbitCurveAU(body);
        if (!ptsAU || ptsAU.length < 12) continue;
        const isSel = body.id === selectedId;
        if (spreadDeg >= 350) {
          pushWorldPolyline(worldPolylines, ptsAU, body, focusPosAU, focusMeta, basis, isSel ? 'rgba(245, 158, 11, 0.58)' : `${body.colorHex}44`, isSel ? 4.8 : 3.4, false);
        } else {
          const curAng = Math.atan2(st.rVec[1], st.rVec[0]);
          const halfRad = (spreadDeg * 0.5) * DEG2RAD;
          const arcPts = ptsAU.filter((pt) => {
            const pa = Math.atan2(pt[1], pt[0]);
            let diff = pa - curAng;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            return Math.abs(diff) <= halfRad;
          });
          if (arcPts.length >= 2) {
            pushWorldPolyline(worldPolylines, arcPts, body, focusPosAU, focusMeta, basis, isSel ? 'rgba(245, 158, 11, 0.72)' : `${body.colorHex}66`, isSel ? 4.8 : 3.4, false);
          }
        }
      }

      if (chaosProfile.solarRadius_AU > 0.01 && snapshot.bodies.sun) {
        const sunPosAU = [snapshot.bodies.sun.rVec[0] / auM, snapshot.bodies.sun.rVec[1] / auM, snapshot.bodies.sun.rVec[2] / auM];
        const rgbPts = [];
        for (let k = 0; k <= 64; k += 1) {
          const a = (k / 64) * Math.PI * 2;
          rgbPts.push([
            sunPosAU[0] + chaosProfile.solarRadius_AU * Math.cos(a),
            sunPosAU[1] + chaosProfile.solarRadius_AU * Math.sin(a),
            sunPosAU[2],
          ]);
        }
        pushWorldPolyline(worldPolylines, rgbPts, snapshot.bodies.sun, focusPosAU, focusMeta, basis, 'rgba(249, 115, 22, 0.78)', 2.2, false);
      }
    }

    // Dynamic ring-buffer trajectory trails (age-colored alpha ribbon past -> present)
    if (showTrails && trailBuffer) {
      for (const body of catalog) {
        if (!snapshot.bodies[body.id] || !isBodyVisibleByFilter(body) || !isOrbitVisible(body)) continue;
        const ptsAU = trailBuffer.getOrderedPointsAU(body.id, auM);
        if (ptsAU.length < 2) continue;
        if (hudOverlayMode && hasWebGLWorldLines) {
          const scenePts = ptsAU.map((p) => rig.mapWorldToScenePos(p, focusPosAU, body, focusMeta));
          const col = body.id === selectedId ? '#2DD4BF' : (body.colorHex || '#38BDF8');
          worldPolylines.push({
            points: scenePts,
            color: col,
            widthPx: body.id === selectedId ? 2.1 : 1.4,
            dashed: false,
            fadeStartAlpha: 0.16,
            fadeEndAlpha: 0.94,
          });
        } else {
          const segs = 4;
          const chunk = Math.max(2, Math.ceil(ptsAU.length / segs));
          for (let b = 0; b < segs; b += 1) {
            const iStart = b * (chunk - 1);
            if (iStart >= ptsAU.length - 1) break;
            const iEnd = Math.min(ptsAU.length, iStart + chunk);
            const slice = ptsAU.slice(iStart, iEnd);
            const alphaHex = ['35', '65', '9A', 'EE'][b] ?? 'CC';
            const col = body.id === selectedId ? `#2DD4BF${alphaHex}` : `${body.colorHex || '#38BDF8'}${alphaHex}`;
            pushWorldPolyline([], slice, body, focusPosAU, focusMeta, basis, col, body.id === selectedId ? 2.0 : 1.35, false);
          }
        }
      }
    }

    // Forward/Reverse Predicted N-Body Trajectory Arcs (dashed amber ahead of moving bodies)
    if (showPredicted && simMode !== 'ephemeris' && predictedPaths) {
      for (const body of catalog) {
        if (!snapshot.bodies[body.id] || !isBodyVisibleByFilter(body) || !isOrbitVisible(body)) continue;
        const rawPts = predictedPaths[body.id];
        if (!rawPts || rawPts.length < 2) continue;
        const ptsAU = rawPts.map((p) => [p[0] / auM, p[1] / auM, p[2] / auM]);
        const isSel = body.id === selectedId;
        const col = isSel ? 'rgba(251, 191, 36, 0.92)' : 'rgba(251, 191, 36, 0.38)';
        pushWorldPolyline(worldPolylines, ptsAU, body, focusPosAU, focusMeta, basis, col, isSel ? 2.1 : 1.15, true);
      }
    }

    // Project bodies + sort back-to-front by camera depth
    const renderItems = [];
    const maxGlobePx = Math.max(36, Math.min(width, height) * 0.46);
    const sunWorld = snapshot.bodies.sun?.rVec ?? [0, 0, 0];
    const sunWorldAU = [sunWorld[0] / auM, sunWorld[1] / auM, sunWorld[2] / auM];

    for (const body of catalog) {
      if (isSkyDome && body.id === frameCtx.standBodyId) continue;
      const st = snapshot.bodies[body.id];
      if (!st || !isBodyVisibleByFilter(body)) continue;
      const worldAU = [st.rVec[0] / auM, st.rVec[1] / auM, st.rVec[2] / auM];
      const scenePos = rig.mapWorldToScenePos(worldAU, focusPosAU, body, focusMeta);
      if (isSkyDome) {
        const dH = Math.hypot(scenePos[0], scenePos[1], scenePos[2]) || 1;
        const elev = (scenePos[0] * frameCtx.skyEnu.up[0] + scenePos[1] * frameCtx.skyEnu.up[1] + scenePos[2] * frameCtx.skyEnu.up[2]) / dH;
        if (elev < -0.22) continue;
      }
      const extRadiusAU = Math.max((body.ringOuterRadius_m ?? body.radius_m) / auM, body.kind === 'comet' ? Math.max(body.radius_m * 4.5, 18000) / auM : 0);
      const proj = camera.projectSphereBounds(scenePos, Math.max(extRadiusAU * 1.15, 0.0005), width, height, basis);
      if (!proj.renderVisible) continue;

      // Physical heliocentric sunlight vector from body -> Sun (strictly camera-independent)
      const slx = sunWorld[0] - st.rVec[0];
      const sly = sunWorld[1] - st.rVec[1];
      const slz = sunWorld[2] - st.rVec[2];
      const sunDist_m = Math.hypot(slx, sly, slz);
      const lightDir = sunDist_m > 1 ? [slx / sunDist_m, sly / sunDist_m, slz / sunDist_m] : [1, 0, 0];
      const helioDist_AU = sunDist_m / auM;

      let velDir = [0, 1, 0];
      if (st.vVec) {
        const vm = Math.hypot(st.vVec[0], st.vVec[1], st.vVec[2]);
        if (vm > 1e-6) velDir = [st.vVec[0] / vm, st.vVec[1] / vm, st.vVec[2] / vm];
      }

      let drawR = 3.5;
      const truePx = (body.radius_m / auM) * proj.scale;
      const isFocusedOrNear =
        camera.state.scaleMode === 'local' ||
        body.id === camera.state.focusId ||
        truePx >= 3.2;

      if (camera.state.scaleMode === 'physical') {
        drawR = Math.max(1.2, Math.min(maxGlobePx, truePx));
      } else if (body.id === 'sun') {
        const sunFloor = camera.state.scaleMode === 'local' && camera.state.focusId !== 'sun' ? 6 : 9;
        drawR = camera.state.scaleMode === 'local' && camera.state.focusId !== 'sun'
          ? 6
          : Math.max(sunFloor, Math.min(maxGlobePx, truePx * (camera.state.scaleMode === 'local' ? 1.0 : 1.35)));
      } else if (body.kind === 'planet') {
        const logPx = Math.max(4.0, Math.min(11.5, 3.5 + Math.log10(Math.max(1, body.radius_m / 2.4e6)) * 4.5));
        drawR = isFocusedOrNear ? Math.max(logPx * 0.7, Math.min(maxGlobePx, truePx > logPx * 0.5 ? truePx : logPx)) : logPx;
      } else if (body.kind === 'moon' || body.kind === 'dwarf-planet') {
        const floorPx = camera.state.scaleMode === 'local' ? 4.2 : 3.4;
        drawR = isFocusedOrNear ? Math.max(3.5, Math.min(maxGlobePx * 0.9, truePx > 3.5 ? truePx : floorPx)) : Math.max(3.0, Math.min(6.5, truePx > 3 ? truePx : floorPx));
      } else if (body.kind === 'comet') {
        drawR = isFocusedOrNear ? Math.max(3.5, Math.min(maxGlobePx * 0.85, truePx)) : 3.6;
      } else {
        const craftBoundPx = body.isArtificial ? (Math.max(body.radius_m, 10.5) / auM) * proj.scale : truePx;
        drawR = isFocusedOrNear ? Math.max(3.4, Math.min(maxGlobePx * 0.85, craftBoundPx)) : 3.2;
      }

      renderItems.push({ body, st, scenePos, proj, drawR, truePx, lightDir, velDir, helioDist_AU });
    }

    renderItems.sort((a, b) => b.proj.depth - a.proj.depth);
    lastProjected = renderItems;
    const sunItem = renderItems.find((x) => x.body.id === 'sun');

    // Add WebGL 3D depth-tested ref beam, causal light beam & 3D comet ion/dust ribbons before invoking WebGL pass
    const selStateWorld = snapshot.bodies[selectedId];
    const refStateWorld = snapshot.bodies[referenceId];
    if (showRefBeam && selStateWorld?.rVec && refStateWorld?.rVec && selectedId !== referenceId) {
      const selMetaB = metaById.get(selectedId);
      const refMetaB = metaById.get(referenceId);
      const sSel = rig.mapWorldToScenePos([selStateWorld.rVec[0] / auM, selStateWorld.rVec[1] / auM, selStateWorld.rVec[2] / auM], focusPosAU, selMetaB, focusMeta);
      const sRef = rig.mapWorldToScenePos([refStateWorld.rVec[0] / auM, refStateWorld.rVec[1] / auM, refStateWorld.rVec[2] / auM], focusPosAU, refMetaB, focusMeta);
      if (hudOverlayMode && hasWebGLWorldLines) {
        worldPolylines.push({
          points: [sRef, sSel],
          color: 'rgba(45, 212, 191, 0.56)',
          widthPx: 1.5,
          dashed: true,
        });
      }
    }

    if (hudOverlayMode && hasWebGLWorldLines) {
      for (const item of renderItems) {
        const { body, scenePos, lightDir, velDir, helioDist_AU } = item;
        if (body.kind !== 'comet' || body.suppressCometTail || helioDist_AU >= 6.5) continue;
        const activity = Math.max(0.08, Math.min(1.0, Math.pow(1.0 / Math.max(0.35, helioDist_AU), 1.25)));
        const tailBaseAU = Math.min(0.65, Math.max(0.04, 0.36 * activity));
        const ionSegs = 6;
        const ionPts = [];
        const dustPts = [];
        const dVec = [
          -lightDir[0] * 0.85 - velDir[0] * 0.35,
          -lightDir[1] * 0.85 - velDir[1] * 0.35,
          -lightDir[2] * 0.85 - velDir[2] * 0.35,
        ];
        const dMag = Math.hypot(dVec[0], dVec[1], dVec[2]) || 1;
        for (let k = 0; k <= ionSegs; k += 1) {
          const frac = k / ionSegs;
          ionPts.push([
            scenePos[0] - lightDir[0] * tailBaseAU * frac,
            scenePos[1] - lightDir[1] * tailBaseAU * frac,
            scenePos[2] - lightDir[2] * tailBaseAU * frac,
          ]);
          dustPts.push([
            scenePos[0] + (dVec[0] / dMag) * tailBaseAU * 0.78 * frac,
            scenePos[1] + (dVec[1] / dMag) * tailBaseAU * 0.78 * frac,
            scenePos[2] + (dVec[2] / dMag) * tailBaseAU * 0.78 * frac,
          ]);
        }
        worldPolylines.push({
          points: ionPts,
          color: '#38BDF8',
          widthPx: 2.2,
          endWidthPx: 6.5,
          fadeStartAlpha: 0.52 * activity,
          fadeEndAlpha: 0.02,
        });
        worldPolylines.push({
          points: dustPts,
          color: '#FDE68A',
          widthPx: 3.0,
          endWidthPx: 9.0,
          fadeStartAlpha: 0.42 * activity,
          fadeEndAlpha: 0.02,
        });
      }
    }

    if (showGravityWell) {
      const gwMesh = buildGravityWellWireframe({
        snapshot,
        camera,
        resolveBodyMeta: (id) => metaById.get(id),
        focusPosAU,
        focusMeta,
        centerAU: focusPosAU,
        spanAU: Math.max(0.25, Math.min(28, camera.state.distance * 1.15)),
        gridSteps: cleanMode ? 18 : 22,
      });
      if (hudOverlayMode && hasWebGLWorldLines) {
        for (const seg of gwMesh.polylines) {
          worldPolylines.push({
            points: seg.points,
            color: seg.color,
            widthPx: seg.width,
          });
        }
      } else if (gwMesh.polylines.length) {
        ctx.save();
        for (const seg of gwMesh.polylines) {
          const p0 = camera.projectPoint(seg.points[0], width, height, basis);
          const p1 = camera.projectPoint(seg.points[1], width, height, basis);
          if (!p0.visible || !p1.visible) continue;
          ctx.strokeStyle = seg.color;
          ctx.lineWidth = seg.width;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (slingshotPreview?.conic?.pointsAU?.length >= 2) {
      const scPts = slingshotPreview.conic.pointsAU.map((wAU) => rig.mapWorldToScenePos(wAU, focusPosAU, null, focusMeta));
      const reg = slingshotPreview.conic.regime;
      const arcCol = reg === 'impact' ? 'rgba(244, 63, 94, 0.92)' : reg === 'escape' ? 'rgba(52, 211, 153, 0.92)' : 'rgba(56, 189, 248, 0.92)';
      if (hudOverlayMode && hasWebGLWorldLines) {
        worldPolylines.push({
          points: scPts,
          color: arcCol,
          widthPx: 2.3,
          dashed: true,
        });
      } else {
        ctx.save();
        ctx.strokeStyle = arcCol;
        ctx.lineWidth = 2.1;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        let started = false;
        for (const sp of scPts) {
          const p = camera.projectPoint(sp, width, height, basis);
          if (!p.visible) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    if (transferOverlay?.pointsHelio_m?.length >= 2) {
      const scPts = transferOverlay.pointsHelio_m.map((p) =>
        rig.mapWorldToScenePos([p[0] / auM, p[1] / auM, p[2] / auM], focusPosAU, null, focusMeta));
      const trCol = transferOverlay.mode === 'torchship'
        ? 'rgba(251, 146, 60, 0.92)'
        : transferOverlay.mode === 'hohmann'
          ? 'rgba(45, 212, 191, 0.90)'
          : 'rgba(56, 189, 248, 0.92)';
      if (hudOverlayMode && hasWebGLWorldLines) {
        worldPolylines.push({ points: scPts, color: trCol, widthPx: 2.3, dashed: true });
      } else {
        ctx.save();
        ctx.strokeStyle = trCol;
        ctx.lineWidth = 2.1;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        let started = false;
        for (const sp of scPts) {
          const p = camera.projectPoint(sp, width, height, basis);
          if (!p.visible) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    if (craftMarkers?.predictedPoints_m?.length >= 2) {
      const scPts = craftMarkers.predictedPoints_m.map((p) =>
        rig.mapWorldToScenePos([p[0] / auM, p[1] / auM, p[2] / auM], focusPosAU, null, focusMeta));
      const cCol = 'rgba(34, 211, 238, 0.86)';
      if (hudOverlayMode && hasWebGLWorldLines) {
        worldPolylines.push({ points: scPts, color: cCol, widthPx: 1.9, dashed: true });
      } else {
        ctx.save();
        ctx.strokeStyle = cCol;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        let started = false;
        for (const sp of scPts) {
          const p = camera.projectPoint(sp, width, height, basis);
          if (!p.visible) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    if (relativityState?.photonPulse?.pointsHelio_m?.length >= 2) {
      const scPts = relativityState.photonPulse.pointsHelio_m.map((p) =>
        rig.mapWorldToScenePos([p[0] / auM, p[1] / auM, p[2] / auM], focusPosAU, null, focusMeta));
      if (hudOverlayMode && hasWebGLWorldLines) {
        worldPolylines.push({ points: scPts, color: 'rgba(103, 232, 249, 0.88)', widthPx: 2.2, dashed: true });
      } else {
        ctx.save();
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        let started = false;
        for (const sp of scPts) {
          const p = camera.projectPoint(sp, width, height, basis);
          if (!p.visible) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    if (relativityState?.habitableZone?.hzInner_AU > 0 && relativityState?.habitableZone?.hzOuter_AU > 0) {
      const drawHzRing = (rAU, col) => {
        const pts = [];
        for (let k = 0; k <= 48; k += 1) {
          const a = (k / 48) * Math.PI * 2;
          pts.push(rig.mapWorldToScenePos([rAU * Math.cos(a), rAU * Math.sin(a), 0], focusPosAU, null, focusMeta));
        }
        if (hudOverlayMode && hasWebGLWorldLines) {
          worldPolylines.push({ points: pts, color: col, widthPx: 1.8, dashed: true });
        } else {
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          let started = false;
          for (const sp of pts) {
            const p = camera.projectPoint(sp, width, height, basis);
            if (!p.visible) { started = false; continue; }
            if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      };
      drawHzRing(relativityState.habitableZone.hzInner_AU, 'rgba(52, 211, 153, 0.72)');
      drawHzRing(relativityState.habitableZone.hzOuter_AU, 'rgba(56, 189, 248, 0.65)');
    }

    if (exoState?.rocheEvents?.length > 0) {
      for (const rv of exoState.rocheEvents) {
        const cxAU = rv.hostPos_m[0] / auM;
        const cyAU = rv.hostPos_m[1] / auM;
        const czAU = rv.hostPos_m[2] / auM;
        const rRingAU = (0.5 * (rv.ringInner_m + rv.ringOuter_m)) / auM;
        const ringPts = [];
        for (let k = 0; k <= 36; k += 1) {
          const a = (k / 36) * Math.PI * 2;
          ringPts.push(rig.mapWorldToScenePos([cxAU + rRingAU * Math.cos(a), cyAU + rRingAU * Math.sin(a), czAU], focusPosAU, null, focusMeta));
        }
        if (hudOverlayMode && hasWebGLWorldLines) {
          worldPolylines.push({ points: ringPts, color: 'rgba(251, 146, 60, 0.88)', widthPx: 2.2, dashed: true });
        } else {
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
          ctx.lineWidth = 2.0;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          let st = false;
          for (const sp of ringPts) {
            const p = camera.projectPoint(sp, width, height, basis);
            if (!p.visible) { st = false; continue; }
            if (!st) { ctx.moveTo(p.x, p.y); st = true; } else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }
    }

    lastSceneProjection = { width, height, basis, focalPx, focusPosAU, sunWorldAU, renderItems, sunItem, chaosProfile, relativityState, exoState, worldPolylines, frameCtx };
    onRenderFrame?.(lastSceneProjection);

    // Reference & optical light beams in Canvas 2D fallback / non-WebGL mode
    const selItem = renderItems.find((x) => x.body.id === selectedId);
    const refItem = renderItems.find((x) => x.body.id === referenceId);
    if ((!hudOverlayMode || !hasWebGLWorldLines) && showRefBeam && selItem && refItem && selItem !== refItem) {
      ctx.save();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.52)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(refItem.proj.x, refItem.proj.y);
      ctx.lineTo(selItem.proj.x, selItem.proj.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Causal Retarded Light-Time Dual Optical Marker (t_emit = t_obs - |r(t_emit) - r_obs|/c)
    if (retardedOverlay?.rRetardedEmit_m && retardedOverlay?.observerHelio_m) {
      const obsAU = [retardedOverlay.observerHelio_m[0] / auM, retardedOverlay.observerHelio_m[1] / auM, retardedOverlay.observerHelio_m[2] / auM];
      const emitAU = [retardedOverlay.rRetardedEmit_m[0] / auM, retardedOverlay.rRetardedEmit_m[1] / auM, retardedOverlay.rRetardedEmit_m[2] / auM];
      const obsProj = camera.projectPoint(rig.mapWorldToScenePos(obsAU, focusPosAU, null, focusMeta), width, height, basis);
      const emitProj = camera.projectPoint(rig.mapWorldToScenePos(emitAU, focusPosAU, null, focusMeta), width, height, basis);
      if (emitProj.visible) {
        ctx.save();
        if (obsProj.visible) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(obsProj.x, obsProj.y);
          ctx.lineTo(emitProj.x, emitProj.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(emitProj.x, emitProj.y, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = '10px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#38BDF8';
        ctx.textAlign = 'left';
        ctx.fillText(`OPTICAL Emit (−${(retardedOverlay.oneWayLightTime_s / 60).toFixed(1)}m · ${retardedOverlay.apparentAngularShift_arcsec.toFixed(1)}″)`, emitProj.x + 12, emitProj.y + 3);
        ctx.restore();
      }
    }

    // Active Slingshot Velocity Vector Arrow & Live Conic Telemetry Badge
    if (slingshotPreview?.anchorAU && slingshotPreview?.conic) {
      const aScene = rig.mapWorldToScenePos(slingshotPreview.anchorAU, focusPosAU, null, focusMeta);
      const aProj = camera.projectPoint(aScene, width, height, basis);
      const eScene = slingshotPreview.velEndAU ? rig.mapWorldToScenePos(slingshotPreview.velEndAU, focusPosAU, null, focusMeta) : aScene;
      const eProj = camera.projectPoint(eScene, width, height, basis);
      if (aProj.visible) {
        const reg = slingshotPreview.conic.regime;
        const vecCol = reg === 'impact' ? '#F43F5E' : reg === 'escape' ? '#34D399' : '#38BDF8';
        ctx.save();
        ctx.fillStyle = slingshotPreview.colorHex || vecCol;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(aProj.x, aProj.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (eProj.visible) {
          ctx.strokeStyle = vecCol;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(aProj.x, aProj.y);
          ctx.lineTo(eProj.x, eProj.y);
          ctx.stroke();
          ctx.fillStyle = vecCol;
          ctx.beginPath();
          ctx.arc(eProj.x, eProj.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        const badgeTxt = `${slingshotPreview.conic.speed_kms.toFixed(1)} km/s · ${reg.toUpperCase()} e=${slingshotPreview.conic.eccentricity.toFixed(2)}`;
        ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = vecCol;
        ctx.textAlign = 'left';
        ctx.fillText(badgeTxt, aProj.x + 10, aProj.y - 8);
        ctx.restore();
      }
    }

    const drawOrbitalDiamondMarker = (posM, label, colorHex) => {
      if (!posM || posM.length !== 3) return;
      const scPos = rig.mapWorldToScenePos([posM[0] / auM, posM[1] / auM, posM[2] / auM], focusPosAU, null, focusMeta);
      const mp = camera.projectPoint(scPos, width, height, basis);
      if (!mp.visible) return;
      ctx.save();
      ctx.fillStyle = colorHex;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mp.x, mp.y - 5);
      ctx.lineTo(mp.x + 5, mp.y);
      ctx.lineTo(mp.x, mp.y + 5);
      ctx.lineTo(mp.x - 5, mp.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = colorHex;
      ctx.textAlign = 'left';
      ctx.fillText(label, mp.x + 8, mp.y + 3);
      ctx.restore();
    };

    if (transferOverlay?.flipPoint_m) {
      drawOrbitalDiamondMarker(
        transferOverlay.flipPoint_m,
        `1g FLIP · τ ${(transferOverlay.properTime_days ?? 0).toFixed(2)}d`,
        '#FB923C',
      );
    }
    if (craftMarkers) {
      if (craftMarkers.periapsisPos_m) {
        const peStr = (craftMarkers.periapsis_AU ?? 0) < 0.02
          ? `PE ${Math.round((craftMarkers.periapsis_m ?? 0) / 1000).toLocaleString()} km`
          : `PE ${(craftMarkers.periapsis_AU ?? 0).toFixed(3)} AU`;
        drawOrbitalDiamondMarker(craftMarkers.periapsisPos_m, peStr, '#22D3EE');
      }
      if (craftMarkers.apoapsisPos_m) {
        const apStr = (craftMarkers.apoapsis_AU ?? 0) < 0.02
          ? `AP ${Math.round((craftMarkers.apoapsis_m ?? 0) / 1000).toLocaleString()} km`
          : `AP ${(craftMarkers.apoapsis_AU ?? 0).toFixed(3)} AU`;
        drawOrbitalDiamondMarker(craftMarkers.apoapsisPos_m, apStr, '#A78BFA');
      }
      if (craftMarkers.closestApproach?.point_m) {
        const ca = craftMarkers.closestApproach;
        const caStr = ca.minDist_AU < 0.05
          ? `CA ${Math.round(ca.minDist_km).toLocaleString()} km`
          : `CA ${ca.minDist_AU.toFixed(3)} AU`;
        drawOrbitalDiamondMarker(ca.point_m, caStr, '#34D399');
      }
    }

    if (relativityState?.photonPulse?.pulsePos_m) {
      const pp = relativityState.photonPulse;
      const pSc = rig.mapWorldToScenePos([pp.pulsePos_m[0] / auM, pp.pulsePos_m[1] / auM, pp.pulsePos_m[2] / auM], focusPosAU, null, focusMeta);
      const pProj = camera.projectPoint(pSc, width, height, basis);
      if (pProj.visible) {
        ctx.save();
        const grad = ctx.createRadialGradient(pProj.x, pProj.y, 1, pProj.x, pProj.y, 13);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.45, 'rgba(34, 211, 238, 0.95)');
        grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pProj.x, pProj.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#67E8F9';
        ctx.textAlign = 'left';
        const shapStr = pp.shapiroExcess_us > 0 ? ` · Shapiro +${pp.shapiroExcess_us.toFixed(1)}µs` : '';
        ctx.fillText(`1c PHOTON · ${pp.traveled_AU.toFixed(3)} AU (${(pp.progress * 100).toFixed(0)}%)${shapStr}`, pProj.x + 12, pProj.y - 6);
        ctx.restore();
      }
    }

    if (relativityState?.blackHole?.active && sunItem?.proj?.visible) {
      const bh = relativityState.blackHole;
      const bx = sunItem.proj.x;
      const by = sunItem.proj.y;
      if (!hudOverlayMode) {
        const bR = Math.max(14, Math.min(72, sunItem.drawR * 1.4));
        ctx.save();
        const halo = ctx.createRadialGradient(bx, by, bR * 0.45, bx, by, bR * 1.8);
        halo.addColorStop(0, 'rgba(0,0,0,0.98)');
        halo.addColorStop(0.48, 'rgba(251, 146, 60, 0.85)');
        halo.addColorStop(0.75, 'rgba(56, 189, 248, 0.35)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(bx, by, bR * 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(bx, by, bR * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#FDBA74';
      ctx.textAlign = 'left';
      ctx.fillText(`BLACK HOLE ${bh.mass_solar >= 1e3 ? bh.mass_solar.toExponential(1) : bh.mass_solar.toFixed(1)} M☉ · r_s ${bh.rs_km < 1000 ? `${bh.rs_km.toFixed(2)} km` : `${(bh.rs_m / auM).toFixed(2)} AU`}`, bx + 18, by + 18);
      ctx.restore();
    }

    if (exoState?.rocheEvents?.length > 0) {
      for (const rv of exoState.rocheEvents) {
        drawOrbitalDiamondMarker(rv.satellitePos_m, `ROCHE: ${rv.title}`, '#FB923C');
      }
    }

    if (exoState?.impactFlashes?.length > 0) {
      for (const fl of exoState.impactFlashes) {
        const scPos = rig.mapWorldToScenePos([fl.posHelio_m[0] / auM, fl.posHelio_m[1] / auM, fl.posHelio_m[2] / auM], focusPosAU, null, focusMeta);
        const mp = camera.projectPoint(scPos, width, height, basis);
        if (!mp.visible) continue;
        ctx.save();
        const blast = ctx.createRadialGradient(mp.x, mp.y, 1, mp.x, mp.y, 22);
        blast.addColorStop(0, '#FFFFFF');
        blast.addColorStop(0.35, 'rgba(251, 146, 60, 0.95)');
        blast.addColorStop(0.75, 'rgba(244, 63, 94, 0.55)');
        blast.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = blast;
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#FDA4AF';
        ctx.textAlign = 'left';
        ctx.fillText(`IMPACT ${fl.relSpeed_kms.toFixed(1)} km/s (${fl.energy_J.toExponential(1)} J)`, mp.x + 16, mp.y - 6);
        ctx.restore();
      }
    }

    for (const item of renderItems) {
      const { body, scenePos, proj, drawR, truePx, lightDir, velDir, helioDist_AU } = item;
      const isSel = body.id === selectedId;
      const isFocus = body.id === camera.state.focusId;

      if (!hudOverlayMode && body.ringOuterRadius_m
        && (camera.state.scaleMode !== 'physical' || truePx >= 4)
        && (!body.ringOpacity || body.ringOpacity >= 0.35 || drawR >= 14 || isFocus)) {
        drawPlanetRings(body, scenePos, drawR, proj, focusPosAU, focusMeta, basis);
      }

      // Guard 2D sphere drawing cleanly when planet center is clipped off behind lens (while keeping WebGL rings intact)
      if (!proj.visible) continue;

      // Project anti-sunward Comet Ion & Dust tails only in Canvas 2D fallback (WebGL draws 3D depth-tested comet ribbons)
      if (body.kind === 'comet' && !body.suppressCometTail && helioDist_AU < 6.5 && (!hudOverlayMode || !hasWebGLWorldLines)) {
        const activity = Math.max(0.08, Math.min(1.0, Math.pow(1.0 / Math.max(0.35, helioDist_AU), 1.25)));
        const tailLenPx = Math.max(14, Math.min(110, Math.max(drawR * 3.8, 22) * activity));
        const ionDirCamX = -(lightDir[0] * basis.right[0] + lightDir[1] * basis.right[1] + lightDir[2] * basis.right[2]);
        const ionDirCamY = lightDir[0] * basis.up[0] + lightDir[1] * basis.up[1] + lightDir[2] * basis.up[2];
        const ionNorm = Math.hypot(ionDirCamX, ionDirCamY) || 1;
        const ix = ionDirCamX / ionNorm;
        const iy = ionDirCamY / ionNorm;

        const dust3D = [
          -lightDir[0] * 0.85 - velDir[0] * 0.35,
          -lightDir[1] * 0.85 - velDir[1] * 0.35,
          -lightDir[2] * 0.85 - velDir[2] * 0.35,
        ];
        const dxCam = dust3D[0] * basis.right[0] + dust3D[1] * basis.right[1] + dust3D[2] * basis.right[2];
        const dyCam = -(dust3D[0] * basis.up[0] + dust3D[1] * basis.up[1] + dust3D[2] * basis.up[2]);
        const dNorm = Math.hypot(dxCam, dyCam) || 1;
        const dx = dxCam / dNorm;
        const dy = dyCam / dNorm;

        ctx.save();
        if (!hudOverlayMode) {
          const comaGrad = ctx.createRadialGradient(proj.x, proj.y, drawR * 0.3, proj.x, proj.y, Math.max(8, drawR * 2.1));
          comaGrad.addColorStop(0, `rgba(103, 232, 249, ${(0.45 * activity).toFixed(2)})`);
          comaGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
          ctx.fillStyle = comaGrad;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, Math.max(8, drawR * 2.1), 0, Math.PI * 2);
          ctx.fill();
        }

        // Straight blue Ion tail (strictly anti-sunward)
        const ionGrad = ctx.createLinearGradient(proj.x, proj.y, proj.x + ix * tailLenPx, proj.y + iy * tailLenPx);
        ionGrad.addColorStop(0, `rgba(56, 189, 248, ${(0.55 * activity).toFixed(2)})`);
        ionGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.strokeStyle = ionGrad;
        ctx.lineWidth = Math.max(2, Math.min(8, drawR * 0.45));
        ctx.beginPath();
        ctx.moveTo(proj.x, proj.y);
        ctx.lineTo(proj.x + ix * tailLenPx, proj.y + iy * tailLenPx);
        ctx.stroke();

        // Swept golden Dust tail (radiation pressure + orbital velocity lag)
        const dustGrad = ctx.createLinearGradient(proj.x, proj.y, proj.x + dx * tailLenPx * 0.78, proj.y + dy * tailLenPx * 0.78);
        dustGrad.addColorStop(0, `rgba(253, 230, 138, ${(0.44 * activity).toFixed(2)})`);
        dustGrad.addColorStop(1, 'rgba(253, 230, 138, 0)');
        ctx.strokeStyle = dustGrad;
        ctx.lineWidth = Math.max(2.5, Math.min(11, drawR * 0.7));
        ctx.beginPath();
        ctx.moveTo(proj.x, proj.y);
        ctx.lineTo(proj.x + dx * tailLenPx * 0.78, proj.y + dy * tailLenPx * 0.78);
        ctx.stroke();
        ctx.restore();
      }

      if (body.isArtificial && (!hudOverlayMode || drawR < 7)) {
        // Distinct scaled diamond + solar wing glyph for spacecraft (always sharp; scales smoothly in 2D HUD)
        const s = Math.max(4.5, Math.min(maxGlobePx * 0.55, drawR * 0.62));
        ctx.save();
        ctx.translate(proj.x, proj.y);
        ctx.strokeStyle = body.colorHex;
        ctx.fillStyle = body.colorHex;
        ctx.lineWidth = Math.max(1.4, Math.min(3.0, s * 0.14));
        ctx.beginPath();
        ctx.moveTo(-s * 1.65, 0);
        ctx.lineTo(s * 1.65, 0);
        ctx.stroke();
        if (s > 10) {
          ctx.strokeRect(-s * 1.65, -s * 0.36, s * 0.9, s * 0.72);
          ctx.strokeRect(s * 0.75, -s * 0.36, s * 0.9, s * 0.72);
        }
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.55, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (!hudOverlayMode) {
        if (body.id === 'sun') {
          const isRgb = Boolean(chaosProfile?.solarRadius_AU > 0.05);
          const rgbPx = isRgb ? Math.min(72, Math.max(drawR, chaosProfile.solarRadius_AU * proj.scale)) : drawR;
          const g = ctx.createRadialGradient(proj.x, proj.y, rgbPx * 0.2, proj.x, proj.y, rgbPx * 2.1);
          g.addColorStop(0, isRgb ? '#FED7AA' : '#FFFBEB');
          g.addColorStop(0.45, isRgb ? '#EA580C' : '#FDB813');
          g.addColorStop(1, isRgb ? 'rgba(234, 88, 12, 0)' : 'rgba(253, 184, 19, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, rgbPx * 2.1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Camera-independent physical 3D illumination projected from authoritative Ecliptic Sun vector
          const lxCam = lightDir[0] * basis.right[0] + lightDir[1] * basis.right[1] + lightDir[2] * basis.right[2];
          const lyCam = lightDir[0] * basis.up[0] + lightDir[1] * basis.up[1] + lightDir[2] * basis.up[2];
          const lzCam = lightDir[0] * basis.forward[0] + lightDir[1] * basis.forward[1] + lightDir[2] * basis.forward[2];
          // lzCam < 0 => Sun is BEHIND the camera => viewer looks onto the SUNLIT DAY side!
          const sunBehindCamera = lzCam < 0;
          const hx = lxCam * drawR * (sunBehindCamera ? 0.35 : 0.72);
          const hy = -lyCam * drawR * (sunBehindCamera ? 0.35 : 0.72);
          const innerR = sunBehindCamera ? Math.max(1, drawR * (0.28 + 0.52 * (-lzCam))) : Math.max(0.5, drawR * 0.12);

          const grad = ctx.createRadialGradient(proj.x + hx, proj.y + hy, innerR, proj.x, proj.y, drawR);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(sunBehindCamera ? 0.78 : 0.32, body.colorHex);
          grad.addColorStop(1, sunBehindCamera ? body.colorHex : '#0D1321');
          ctx.fillStyle = grad;

          if (body.kind === 'asteroid' && drawR >= 7) {
            // Irregular faceted silhouette for rocky minor bodies in close-up
            ctx.beginPath();
            const nVerts = 14;
            for (let v = 0; v <= nVerts; v += 1) {
              const ang = (v / nVerts) * Math.PI * 2;
              const jag = 0.84 + 0.18 * Math.sin(ang * 3 + body.id.length) + 0.08 * Math.cos(ang * 5);
              const px = proj.x + Math.cos(ang) * drawR * jag * (body.id === 'eros' ? 1.28 : 1.0);
              const py = proj.y + Math.sin(ang) * drawR * jag * (body.id === 'eros' ? 0.72 : 0.92);
              if (v === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(proj.x, proj.y, drawR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (body.id === 'sun') {
        // Subtle outer solar corona glow wrapping cleanly around WebGL granulated photosphere without tinting the disk center
        const isRgb = Boolean(chaosProfile?.solarRadius_AU > 0.05);
        const rgbPx = isRgb ? Math.min(72, Math.max(drawR, chaosProfile.solarRadius_AU * proj.scale)) : drawR;
        const g = ctx.createRadialGradient(proj.x, proj.y, rgbPx * 0.82, proj.x, proj.y, rgbPx * 2.15);
        g.addColorStop(0, 'rgba(253, 184, 19, 0)');
        g.addColorStop(0.18, isRgb ? 'rgba(234, 88, 12, 0.34)' : 'rgba(253, 184, 19, 0.32)');
        g.addColorStop(1, 'rgba(253, 184, 19, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, rgbPx * 2.15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sub-pixel / small-object calibrated reticle so tiny moons, NEAs, comets & True 1:1 bodies stay discoverable
      const isFav = favouriteIds.has(body.id);
      if ((camera.state.scaleMode === 'physical' && truePx < 2.2) || (!body.isArtificial && drawR <= 4.0 && (isSel || isFav || body.kind === 'comet' || body.kind === 'dwarf-planet'))) {
        const retR = Math.max(5.5, drawR + 3.0);
        ctx.save();
        ctx.strokeStyle = isFav ? 'rgba(250, 204, 21, 0.78)' : `${body.colorHex || '#38BDF8'}99`;
        ctx.lineWidth = isFav ? 1.2 : 1;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, retR, 0, Math.PI * 2);
        ctx.moveTo(proj.x - retR - 3, proj.y);
        ctx.lineTo(proj.x - retR + 1.5, proj.y);
        ctx.moveTo(proj.x + retR - 1.5, proj.y);
        ctx.lineTo(proj.x + retR + 3, proj.y);
        ctx.moveTo(proj.x, proj.y - retR - 3);
        ctx.lineTo(proj.x, proj.y - retR + 1.5);
        ctx.moveTo(proj.x, proj.y + retR - 1.5);
        ctx.lineTo(proj.x, proj.y + retR + 3);
        ctx.stroke();
        ctx.restore();
      } else if (isFav && !isSel) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, drawR + 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (isSel || isFocus) {
        const ringR = Math.max(7.5, drawR + 5.5);
        ctx.strokeStyle = isSel ? '#2DD4BF' : '#F59E0B';
        ctx.lineWidth = isSel ? 1.7 : 1.1;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Priority-sorted 2D bounding-box label collision culling
    lastPlacedLabels = [];
    if (showLabels) {
      const labelCandidates = [];
      for (const item of renderItems) {
        if (!item.proj.visible) continue;
        const { body, proj, drawR } = item;
        const isSel = body.id === selectedId;
        const isFocus = body.id === camera.state.focusId;
        const eligible =
          isSel ||
          isFocus ||
          body.kind === 'planet' ||
          body.kind === 'star' ||
          camera.state.distance < 1.5 ||
          body.id === 'pluto' ||
          body.id === 'halley';
        if (!eligible) continue;
        const prio =
          (isSel ? 1000 : 0) +
          (isFocus ? 600 : 0) +
          (body.id === 'sun' ? 450 : 0) +
          (body.id === referenceId ? 400 : 0) +
          (body.kind === 'planet' ? 240 : body.kind === 'dwarf-planet' ? 160 : body.kind === 'comet' ? 130 : body.kind === 'moon' ? 95 : 70);
        const tag = body.isArtificial ? `${body.name.split(' ')[0]} [Craft]` : body.name;
        labelCandidates.push({ body, proj, drawR, isSel, prio, tag });
      }
      labelCandidates.sort((a, b) => b.prio - a.prio || b.proj.depth - a.proj.depth);

      // Reserve top-left floating overlay chip strip so labels never collide with epoch HUD pills
      const placedBoxes = [{ x0: 4, y0: 4, x1: Math.min(260, width * 0.7), y1: 38 }];
      const overlaps = (b) =>
        b.x0 < 4 ||
        b.x1 > width - 4 ||
        b.y0 < 4 ||
        b.y1 > height - 4 ||
        placedBoxes.some((o) => !(b.x1 <= o.x0 || b.x0 >= o.x1 || b.y1 <= o.y0 || b.y0 >= o.y1));

      for (const c of labelCandidates) {
        const w = Math.max(24, c.tag.length * 6.4 + 6);
        const h = 13;
        const padR = c.drawR + 6;
        const slots = [
          { tx: c.proj.x + padR, ty: c.proj.y + 3, align: 'left', bx: c.proj.x + padR - 2, by: c.proj.y - 8 },
          { tx: c.proj.x, ty: c.proj.y - c.drawR - 6, align: 'center', bx: c.proj.x - w * 0.5, by: c.proj.y - c.drawR - 17 },
          { tx: c.proj.x, ty: c.proj.y + c.drawR + 14, align: 'center', bx: c.proj.x - w * 0.5, by: c.proj.y + c.drawR + 3 },
        ];
        for (const s of slots) {
          const box = { x0: s.bx, y0: s.by, x1: s.bx + w, y1: s.by + h };
          if (!overlaps(box) || c.isSel) {
            placedBoxes.push(box);
            lastPlacedLabels.push({ id: c.body.id, text: c.tag, ...box });
            ctx.font = c.isSel ? '700 10.5px ui-monospace, monospace' : '500 9.5px ui-monospace, monospace';
            ctx.textAlign = s.align;
            ctx.fillStyle = 'rgba(8, 11, 16, 0.85)';
            ctx.fillText(c.tag, s.tx + 1, s.ty + 1);
            ctx.fillStyle = c.isSel ? '#2DD4BF' : '#E6EDF5';
            ctx.fillText(c.tag, s.tx, s.ty);
            break;
          }
        }
      }
    }

    if (isSkyDome) {
      drawSkyDomeHorizonHud(basis, frameCtx.skyEnu, sunDirForSky, focalPx, frameCtx.skySunAltAz, frameCtx.skyTargetAltAz, !hudOverlayMode);
    } else if (frameCtx.frameMode === 'pilot') {
      drawPilotCockpitHud(frameCtx.pilotTelemetry);
    }

    // Screen-Edge Off-Screen Wayfinder Compass Chevrons (selected target + Sun when off-screen)
    lastWayfinderMarkers = [];
    if (showWayfinder && !cleanMode && snapshot?.bodies) {
      const wfCandidates = [];
      const selMetaW = metaById.get(selectedId);
      const selW = snapshot.bodies[selectedId];
      if (selW?.rVec) {
        const wAU = [selW.rVec[0] / auM, selW.rVec[1] / auM, selW.rVec[2] / auM];
        const dAU = Math.hypot(wAU[0] - focusPosAU[0], wAU[1] - focusPosAU[1], wAU[2] - focusPosAU[2]);
        wfCandidates.push({ id: selectedId, label: selMetaW?.name ?? selectedId, worldAU: wAU, meta: selMetaW, color: '#2DD4BF', distAU: dAU });
      }
      if (selectedId !== 'sun' && snapshot.bodies.sun?.rVec) {
        const sAU = [snapshot.bodies.sun.rVec[0] / auM, snapshot.bodies.sun.rVec[1] / auM, snapshot.bodies.sun.rVec[2] / auM];
        const dSun = Math.hypot(sAU[0] - focusPosAU[0], sAU[1] - focusPosAU[1], sAU[2] - focusPosAU[2]);
        wfCandidates.push({ id: 'sun', label: 'Sun', worldAU: sAU, meta: metaById.get('sun'), color: '#FBBF24', distAU: dSun });
      }
      lastWayfinderMarkers = drawWayfinderMarkers(ctx, {
        markers: wfCandidates,
        width,
        height,
        camera,
        basis,
        focalPx,
        focusPosAU,
        focusMeta,
      });
    }

    perfMonitor?.drawOverlayChip?.(ctx, width, cleanMode);
  }

  // Unified Pointer & Two-Finger Touch Gestures (Rotate, Pinch Zoom, Pan, Tap Pick, Double-Tap Focus & 450ms Long-Press Context Menu)
  const activePointers = new Map();
  let gesture = null;
  let movedPx = 0;
  let tapStartX = 0;
  let tapStartY = 0;
  let lastTapMs = 0;
  let lastTapId = null;
  let longPressTimer = null;
  let longPressFired = false;
  const LONG_PRESS_MS = 450;

  function cancelLongPress() {
    if (longPressTimer !== null) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function findHitBodyCandidates(clientX, clientY, { radiusPx = 32, maxCandidates = 6 } = {}) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const hits = [];
    for (const item of lastProjected) {
      if (!item.proj.visible) continue;
      const distPx = Math.hypot(item.proj.x - px, item.proj.y - py);
      const effectiveRadius = Math.max(radiusPx, (item.drawR || 0) + 12);
      if (distPx <= effectiveRadius) {
        const edgeDist = Math.max(0, distPx - Math.min(item.drawR || 0, 28) * 0.45);
        hits.push({
          id: item.body.id,
          name: item.body.name,
          kind: item.body.kind,
          colorHex: item.body.colorHex,
          distPx,
          edgeDist,
          drawR: item.drawR || 0,
          depth: item.proj.depth ?? 0,
          x: item.proj.x,
          y: item.proj.y,
        });
      }
    }
    hits.sort((a, b) => a.edgeDist - b.edgeDist || a.distPx - b.distPx || a.depth - b.depth);
    return hits.slice(0, Math.max(1, maxCandidates));
  }

  function findHitBodyId(clientX, clientY) {
    return findHitBodyCandidates(clientX, clientY, { radiusPx: 28, maxCandidates: 1 })[0]?.id ?? null;
  }

  function emitInspectMenuAt(clientX, clientY, triggerType = 'longpress') {
    const candidates = findHitBodyCandidates(clientX, clientY, { radiusPx: 36, maxCandidates: 6 });
    if (candidates.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const payload = {
      bodyId: candidates[0].id,
      candidates,
      clientX,
      clientY,
      x: clientX - rect.left,
      y: clientY - rect.top,
      width: rect.width || width,
      height: rect.height || height,
      rect,
      triggerType,
    };
    if (triggerType === 'longpress') longPressFired = true;
    onLongPressBody?.(payload);
    return payload;
  }

  function handleTap(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const wfHit = findWayfinderHit(lastWayfinderMarkers, px, py);
    if (wfHit) {
      onWayfinderTap?.(wfHit.id);
      return;
    }
    if (rig.isCruising()) {
      rig.skipCruise(snapshot);
      draw();
      onCameraChange?.(camera.state);
      return;
    }
    const candidates = findHitBodyCandidates(clientX, clientY, { radiusPx: 30, maxCandidates: 6 });
    const bestId = candidates[0]?.id ?? null;
    if (!bestId) {
      onEmptyTap?.({ px, py });
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastTapId === bestId && now - lastTapMs <= 340 && onDoubleTapBody) {
      lastTapId = null;
      lastTapMs = 0;
      onDoubleTapBody(bestId, candidates);
      return;
    }
    lastTapId = bestId;
    lastTapMs = now;
    onSelectBody?.(bestId, candidates);
  }

  const onPointerDown = (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    onCanvasGestureStart?.({ type: 'pointerdown', clientX: e.clientX, clientY: e.clientY });
    if (activePointers.size === 1) {
      movedPx = 0;
      longPressFired = false;
      tapStartX = e.clientX;
      tapStartY = e.clientY;
      if (interactiveTool?.isActive?.()) {
        cancelLongPress();
        const rect = canvas.getBoundingClientRect();
        gesture = { type: 'tool', px: e.clientX - rect.left, py: e.clientY - rect.top };
        interactiveTool.onStart?.({ px: e.clientX - rect.left, py: e.clientY - rect.top, width, height, camera, rig });
        draw();
        return;
      }
      gesture = { type: 'orbit', prevX: e.clientX, prevY: e.clientY };
      cancelLongPress();
      if (onLongPressBody && (e.button === undefined || e.button === 0)) {
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          if (activePointers.size === 1 && gesture?.type === 'orbit' && movedPx < 9) {
            emitInspectMenuAt(tapStartX, tapStartY, 'longpress');
          }
        }, LONG_PRESS_MS);
      }
    } else if (activePointers.size === 2) {
      cancelLongPress();
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = 0.5 * (pts[0].x + pts[1].x);
      const midY = 0.5 * (pts[0].y + pts[1].y);
      gesture = { type: 'pinch', prevDist: Math.max(8, dist), prevMidX: midX, prevMidY: midY };
      movedPx = 999; // prevent accidental tap select after pinch
    }
  };
  canvas.addEventListener('pointerdown', onPointerDown);

  const onPointerMove = (e) => {
    if (!activePointers.has(e.pointerId) || !gesture) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const sens = Math.max(0.35, Math.min(2.5, camera.state.sensitivity ?? 1.0));
    if (activePointers.size === 1 && gesture.type === 'tool') {
      const rect = canvas.getBoundingClientRect();
      movedPx = Math.max(movedPx, Math.hypot(e.clientX - tapStartX, e.clientY - tapStartY));
      interactiveTool?.onMove?.({ px: e.clientX - rect.left, py: e.clientY - rect.top, width, height, camera, rig });
      draw();
      return;
    }
    if (activePointers.size === 1 && gesture.type === 'orbit') {
      const dx = e.clientX - gesture.prevX;
      const dy = e.clientY - gesture.prevY;
      movedPx = Math.max(movedPx, Math.hypot(e.clientX - tapStartX, e.clientY - tapStartY));
      if (movedPx >= 9) cancelLongPress();
      gesture.prevX = e.clientX;
      gesture.prevY = e.clientY;
      if (e.shiftKey && rig.getFrameMode() !== 'sky-dome' && rig.getFrameMode() !== 'pilot') {
        rig.cancelCruise();
        const span = camera.state.distance * 0.0025 * sens;
        camera.pan(-dx * span, dy * span);
      } else if (rig.getFrameMode() === 'sky-dome') {
        rig.cancelCruise();
        const fovFactor = Math.max(0.15, (camera.state.fov_deg || 46) / 46);
        rig.orbitSkyLook(dx * 0.16 * sens * fovFactor, dy * 0.16 * sens * fovFactor);
      } else if (rig.getFrameMode() === 'pilot') {
        rig.cancelCruise();
        rig.flightController.steer(dx * 0.0045 * sens, -dy * 0.0045 * sens, 0);
      } else {
        rig.cancelCruise();
        camera.orbit(-dx * 0.007 * sens, dy * 0.007 * sens);
      }
      draw();
      onCameraChange?.(camera.state);
    } else if (activePointers.size >= 2 && gesture.type === 'pinch') {
      cancelLongPress();
      rig.cancelCruise();
      const pts = Array.from(activePointers.values());
      const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = 0.5 * (pts[0].x + pts[1].x);
      const midY = 0.5 * (pts[0].y + pts[1].y);
      const zoomRatio = Math.pow(gesture.prevDist / dist, sens);
      if (rig.getFrameMode() === 'sky-dome') {
        camera.setFovDeg?.((camera.state.fov_deg || 46) * zoomRatio);
      } else {
        camera.zoomByFactor(zoomRatio);
        const span = camera.state.distance * 0.0022 * sens;
        camera.pan(-(midX - gesture.prevMidX) * span, (midY - gesture.prevMidY) * span);
      }
      gesture.prevDist = dist;
      gesture.prevMidX = midX;
      gesture.prevMidY = midY;
      draw();
      onCameraChange?.(camera.state);
    }
  };
  canvas.addEventListener('pointermove', onPointerMove);

  const endPointer = (e) => {
    cancelLongPress();
    const wasSingle = activePointers.size === 1;
    activePointers.delete(e.pointerId);
    if (wasSingle && gesture?.type === 'tool') {
      const rect = canvas.getBoundingClientRect();
      interactiveTool?.onEnd?.({ px: (e.clientX ?? tapStartX) - rect.left, py: (e.clientY ?? tapStartY) - rect.top, width, height, camera, rig, canceled: e.type === 'pointercancel' });
      draw();
      if (activePointers.size === 0) gesture = null;
      return;
    }
    if (wasSingle && gesture?.type === 'orbit' && movedPx < 9 && e.type === 'pointerup' && !longPressFired) {
      handleTap(e.clientX, e.clientY);
    }
    if (activePointers.size === 0) gesture = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  const onContextMenu = (e) => {
    e.preventDefault?.();
    cancelLongPress();
    emitInspectMenuAt(e.clientX ?? tapStartX, e.clientY ?? tapStartY, 'contextmenu');
  };
  canvas.addEventListener('contextmenu', onContextMenu);

  const onWheel = (e) => {
    e.preventDefault();
    cancelLongPress();
    rig.cancelCruise();
    onCanvasGestureStart?.({ type: 'wheel' });
    const sens = Math.max(0.35, Math.min(2.5, camera.state.sensitivity ?? 1.0));
    const base = e.deltaY > 0 ? 1.14 : 0.875;
    if (rig.getFrameMode() === 'sky-dome') {
      camera.setFovDeg?.((camera.state.fov_deg || 46) * Math.pow(base, sens));
    } else {
      camera.zoomByFactor(Math.pow(base, sens));
    }
    draw();
    onCameraChange?.(camera.state);
  };
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    camera,
    rig,
    resize,
    draw,
    setEpochState({ jdTdb = null, splitEpoch = null } = {}) {
      if (Number.isFinite(jdTdb)) epochJdTdb = jdTdb;
      if (splitEpoch) epochSplit = splitEpoch;
    },
    setSnapshot(nextSnap) {
      snapshot = nextSnap;
      draw();
    },
    setTrailBuffer(buf) {
      trailBuffer = buf;
      draw();
    },
    setChaosProfile(nextProfile) {
      chaosProfile = nextProfile;
      draw();
    },
    setRetardedOverlay(nextOverlay) {
      retardedOverlay = nextOverlay;
      draw();
    },
    setPredictedPaths(nextPaths) {
      predictedPaths = nextPaths ?? null;
      draw();
    },
    setTransferOverlay(nextTransfer) {
      transferOverlay = nextTransfer ?? null;
      draw();
    },
    setCraftMarkers(nextMarkers) {
      craftMarkers = nextMarkers ?? null;
      draw();
    },
    setRelativityState(nextRel) {
      relativityState = nextRel ?? null;
      draw();
    },
    setExoState(nextExo) {
      exoState = nextExo ?? null;
      draw();
    },
    setPerfMonitor(mon) {
      perfMonitor = mon ?? null;
    },
    setOptions({
      orbits,
      trails,
      labels,
      refBeam,
      isolateOrbit: nextIsolate,
      predicted: nextPredicted,
      filter,
      favourites,
      select,
      ref,
      simMode: nextSimMode,
      isHypothetical,
      chaosProfile: nextChaos,
      retardedOverlay: nextRetarded,
      predictedPaths: nextPredPaths,
      relativityState: nextRelState,
      hudOnly: nextHudOnly,
      webglWorldLines: nextWebglWorldLines,
      wayfinder: nextWayfinder,
      cleanMode: nextCleanMode,
      constellations,
      gravityWell: nextGravityWell,
      slingshotPreview: nextSlingshotPreview,
    } = {}) {
      if (orbits !== undefined) showOrbits = Boolean(orbits);
      if (trails !== undefined) showTrails = Boolean(trails);
      if (labels !== undefined) showLabels = Boolean(labels);
      if (refBeam !== undefined) showRefBeam = Boolean(refBeam);
      if (nextIsolate !== undefined) isolateOrbit = Boolean(nextIsolate);
      if (nextPredicted !== undefined) showPredicted = Boolean(nextPredicted);
      if (nextHudOnly !== undefined) hudOverlayMode = Boolean(nextHudOnly);
      if (nextWebglWorldLines !== undefined) hasWebGLWorldLines = Boolean(nextWebglWorldLines);
      if (nextWayfinder !== undefined) showWayfinder = Boolean(nextWayfinder);
      if (nextCleanMode !== undefined) cleanMode = Boolean(nextCleanMode);
      if (constellations !== undefined) showConstellations = Boolean(constellations);
      if (nextGravityWell !== undefined) showGravityWell = Boolean(nextGravityWell);
      if (nextSlingshotPreview !== undefined) slingshotPreview = nextSlingshotPreview;
      if (filter !== undefined) activeFilter = filter;
      if (favourites !== undefined) favouriteIds = new Set(Array.isArray(favourites) ? favourites : Array.from(favourites || []));
      if (select !== undefined) selectedId = select;
      if (ref !== undefined) referenceId = ref;
      if (nextSimMode !== undefined) simMode = nextSimMode;
      if (isHypothetical !== undefined) isHypotheticalSim = Boolean(isHypothetical);
      if (nextChaos !== undefined) chaosProfile = nextChaos;
      if (nextRetarded !== undefined) retardedOverlay = nextRetarded;
      if (nextPredPaths !== undefined) predictedPaths = nextPredPaths;
      if (nextRelState !== undefined) relativityState = nextRelState;
      draw();
    },
    getStarfield: () => sky,
    setInteractiveTool(tool) { interactiveTool = tool || null; },
    getViewportSize: () => ({ width, height }),
    getSceneProjection: () => lastSceneProjection,
    getProjectedBodies: () => lastProjected,
    getPlacedLabels: () => lastPlacedLabels,
    getLastWayfinderMarkers: () => [...lastWayfinderMarkers],
    getHitCandidatesAt: (clientX, clientY, opts) => findHitBodyCandidates(clientX, clientY, opts),
    inspectAtClientPoint: (clientX, clientY, triggerType = 'programmatic') => emitInspectMenuAt(clientX, clientY, triggerType),
    destroy() {
      cancelLongPress();
      canvas.removeEventListener?.('pointerdown', onPointerDown);
      canvas.removeEventListener?.('pointermove', onPointerMove);
      canvas.removeEventListener?.('pointerup', endPointer);
      canvas.removeEventListener?.('pointercancel', endPointer);
      canvas.removeEventListener?.('contextmenu', onContextMenu);
      canvas.removeEventListener?.('wheel', onWheel);
      ro?.disconnect();
    },
  };
}
