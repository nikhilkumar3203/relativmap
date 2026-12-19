/**
 * HiDPI Canvas 2D Space & HUD Overlay Renderer for RELATIVMAP: TIMEFLOW.
 * Serves both as the crisp 2D reticle/label/orbit overlay over WebGL AND the complete
 * zero-dependency Canvas 2D fallback renderer when WebGL is disabled or lost.
 * Uses Float64 camera-relative subtraction via render/camera3d.js.
 */

import { createCamera3D } from './camera3d.js';
import { createStarfieldCatalog } from './starfield.js';

const DEG2RAD = Math.PI / 180;

export function createTimeflowRenderer(
  canvas,
  engine,
  { onSelectBody = null, onDoubleTapBody = null, onCameraChange = null, onRenderFrame = null, hudOnly = false, starfield = null } = {},
) {
  const ctx = canvas.getContext('2d');
  const auM = engine.constants.AU.value;
  const camera = createCamera3D();
  const sky = starfield ?? createStarfieldCatalog();

  let width = 0;
  let height = 0;
  let hudOverlayMode = Boolean(hudOnly);
  let showOrbits = true;
  let showTrails = true;
  let showLabels = true;
  let showRefBeam = true;
  let showConstellations = false;
  let isolateOrbit = false;
  let showPredicted = true;
  let activeFilter = 'all'; // 'all' | 'planet' | 'moon' | 'dwarf-planet' | 'asteroid' | 'comet' | 'spacecraft'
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

  function drawRingPolyline3D(ptsAU, bodyMeta, focusPosAU, focusMeta, basis, strokeStyle, lineWidth = 1, dashed = false) {
    if (!ptsAU || ptsAU.length < 2) return;
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < ptsAU.length; i += 1) {
      const sVec = camera.mapBodyScenePos(ptsAU[i], focusPosAU, bodyMeta, focusMeta);
      const p = camera.projectPoint(sVec, width, height, basis);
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

  function drawPlanetRings(body, centerScenePos, bodyScalePx, proj, focusPosAU, focusMeta, basis) {
    if (!body.ringOuterRadius_m || !body.ringInnerRadius_m) return;
    const tilt = (body.axialTilt_deg ?? 26.73) * DEG2RAD;
    const node = (body.tiltNodeLon_deg ?? 169.5) * DEG2RAD;
    const ci = Math.cos(tilt);
    const si = Math.sin(tilt);
    const cn = Math.cos(node);
    const sn = Math.sin(node);

    // Match scale ratio used for visual disk so rings proportionally wrap Saturn
    const baseRadiusAU = body.radius_m / auM;
    const visRatio = Math.max(1, bodyScalePx / Math.max(1e-12, baseRadiusAU * proj.scale));
    const rInAU = (body.ringInnerRadius_m / auM) * (camera.state.scaleMode === 'physical' ? 1 : visRatio);
    const rOutAU = (body.ringOuterRadius_m / auM) * (camera.state.scaleMode === 'physical' ? 1 : visRatio);
    const midAU = 0.5 * (rInAU + rOutAU);

    const pts = [];
    for (let k = 0; k <= 36; k += 1) {
      const a = (k / 36) * Math.PI * 2;
      const lx = midAU * Math.cos(a);
      const ly = midAU * Math.sin(a);
      const x1 = lx;
      const y1 = ci * ly;
      const z1 = si * ly;
      const rx = cn * x1 - sn * y1;
      const ry = sn * x1 + cn * y1;
      const rz = z1;
      const p = camera.projectPoint([centerScenePos[0] + rx, centerScenePos[1] + ry, centerScenePos[2] + rz], width, height, basis);
      if (p.visible) pts.push(p);
    }
    if (pts.length < 12) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(234, 214, 184, 0.55)';
    ctx.lineWidth = Math.max(1.5, Math.min(5, (rOutAU - rInAU) * proj.scale));
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const basis = camera.getBasis();
    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((camera.state.fov_deg * 0.5 * Math.PI) / 180);

    if (!hudOverlayMode) {
      // Space backdrop gradient in standalone Canvas 2D fallback mode
      const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.8);
      bg.addColorStop(0, '#0E1728');
      bg.addColorStop(1, '#06090F');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Infinite sky sphere spectral stars (every star if few, strided nicely for fast 2D fallback + all bright stars)
      const stride = sky.starCount > 900 ? 4 : 1;
      for (let i = 0; i < sky.starCount; i += 1) {
        if (i >= sky.brightStars.length && (i % stride) !== 0) continue;
        const dx = sky.dirs[i * 3];
        const dy = sky.dirs[i * 3 + 1];
        const dz = sky.dirs[i * 3 + 2];
        const zc = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
        if (zc <= 0.15) continue;
        const xc = dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2];
        const yc = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2];
        const sx = width * 0.5 + (xc / zc) * focalPx;
        const sy = height * 0.5 - (yc / zc) * focalPx;
        if (sx < 0 || sx > width || sy < 0 || sy > height) continue;
        const r = Math.round(sky.colors[i * 3] * 255);
        const g = Math.round(sky.colors[i * 3 + 1] * 255);
        const b = Math.round(sky.colors[i * 3 + 2] * 255);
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
      lastSceneProjection = { width, height, basis, focalPx, focusPosAU: [0, 0, 0], renderItems: [], sunItem: null };
      onRenderFrame?.(lastSceneProjection);
      return;
    }

    const catalog = [...engine.ephemeris.listBodies()];
    const metaById = new Map(catalog.map((b) => [b.id, b]));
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
    const focusMeta = metaById.get(camera.state.focusId) ?? metaById.get('sun');
    const focusState = snapshot.bodies[camera.state.focusId] ?? snapshot.bodies.sun;
    const focusPosAU = [focusState.rVec[0] / auM, focusState.rVec[1] / auM, focusState.rVec[2] / auM];

    // Reference ecliptic scale grid rings (centered at focus or Sun)
    const gridRadiiAU =
      camera.state.scaleMode === 'local' && camera.state.focusId !== 'sun'
        ? [0.00257] // Moon mean distance 384,400 km ~ 0.00257 AU
        : [1, 5.2, 30];
    for (const rRing of gridRadiiAU) {
      const ringPts = [];
      for (let k = 0; k <= 64; k += 1) {
        const a = (k / 64) * Math.PI * 2;
        const base = camera.state.scaleMode === 'local' ? focusPosAU : [0, 0, 0];
        ringPts.push([base[0] + rRing * Math.cos(a), base[1] + rRing * Math.sin(a), base[2]]);
      }
      drawRingPolyline3D(ringPts, null, focusPosAU, focusMeta, basis, 'rgba(122, 140, 163, 0.16)', 1, true);
    }

    // Vernal Equinox +X reference axis tick
    const eqAxis = [[0, 0, 0], [1.25, 0, 0]];
    if (camera.state.scaleMode !== 'local' || camera.state.focusId === 'sun') {
      drawRingPolyline3D(eqAxis, null, focusPosAU, focusMeta, basis, 'rgba(56, 189, 248, 0.28)', 1, false);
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
          drawRingPolyline3D(ptsAU, body, focusPosAU, focusMeta, basis, stroke, isSel && !nbodyFade ? 1.8 : 1.0, body.kind === 'comet' || nbodyFade);
        } else if (camera.state.scaleMode === 'local' && body.parentId === camera.state.focusId && body.elements?.a_km) {
          // Draw circularized / local moon orbit ring around focused host planet
          const pts = [];
          const rAU = (body.elements.a_km * 1000) / auM;
          for (let k = 0; k <= 48; k += 1) {
            const ang = (k / 48) * Math.PI * 2;
            pts.push([focusPosAU[0] + rAU * Math.cos(ang), focusPosAU[1] + rAU * Math.sin(ang), focusPosAU[2]]);
          }
          const isSel = body.id === selectedId;
          drawRingPolyline3D(pts, body, focusPosAU, focusMeta, basis, isSel && !nbodyFade ? body.colorHex : 'rgba(148,163,184,0.22)', isSel && !nbodyFade ? 1.5 : 0.9, nbodyFade);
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
          drawRingPolyline3D(ptsAU, body, focusPosAU, focusMeta, basis, isSel ? 'rgba(245, 158, 11, 0.58)' : `${body.colorHex}44`, isSel ? 5.0 : 3.5, false);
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
            drawRingPolyline3D(arcPts, body, focusPosAU, focusMeta, basis, isSel ? 'rgba(245, 158, 11, 0.72)' : `${body.colorHex}66`, isSel ? 5.0 : 3.5, false);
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
        drawRingPolyline3D(rgbPts, snapshot.bodies.sun, focusPosAU, focusMeta, basis, 'rgba(249, 115, 22, 0.78)', 2.2, false);
      }
    }

    // Dynamic ring-buffer trajectory trails (age-colored alpha ribbon past -> present)
    if (showTrails && trailBuffer) {
      for (const body of catalog) {
        if (!snapshot.bodies[body.id] || !isBodyVisibleByFilter(body) || !isOrbitVisible(body)) continue;
        const ptsAU = trailBuffer.getOrderedPointsAU(body.id, auM);
        if (ptsAU.length < 2) continue;
        const segs = 4;
        const chunk = Math.max(2, Math.ceil(ptsAU.length / segs));
        for (let b = 0; b < segs; b += 1) {
          const iStart = b * (chunk - 1);
          if (iStart >= ptsAU.length - 1) break;
          const iEnd = Math.min(ptsAU.length, iStart + chunk);
          const slice = ptsAU.slice(iStart, iEnd);
          const alphaHex = ['35', '65', '9A', 'EE'][b] ?? 'CC';
          const col = body.id === selectedId ? `#2DD4BF${alphaHex}` : `${body.colorHex || '#38BDF8'}${alphaHex}`;
          drawRingPolyline3D(slice, body, focusPosAU, focusMeta, basis, col, body.id === selectedId ? 2.0 : 1.35, false);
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
        drawRingPolyline3D(ptsAU, body, focusPosAU, focusMeta, basis, col, isSel ? 2.1 : 1.15, true);
      }
    }

    // Project bodies + sort back-to-front by camera depth
    const renderItems = [];
    const maxGlobePx = Math.max(28, Math.min(width, height) * 0.34);
    for (const body of catalog) {
      const st = snapshot.bodies[body.id];
      if (!st || !isBodyVisibleByFilter(body)) continue;
      const worldAU = [st.rVec[0] / auM, st.rVec[1] / auM, st.rVec[2] / auM];
      const scenePos = camera.mapBodyScenePos(worldAU, focusPosAU, body, focusMeta);
      const proj = camera.projectPoint(scenePos, width, height, basis);
      if (!proj.visible) continue;

      let drawR = 3.5;
      const truePx = (body.radius_m / auM) * proj.scale;
      if (camera.state.scaleMode === 'physical') {
        drawR = Math.max(1.2, Math.min(maxGlobePx, truePx));
      } else if (body.id === 'sun') {
        drawR = camera.state.scaleMode === 'local' && camera.state.focusId !== 'sun' ? 6 : Math.max(9, Math.min(maxGlobePx, truePx * 1.4));
      } else if (body.kind === 'planet') {
        const logPx = 3.5 + Math.log10(Math.max(1, body.radius_m / 2.4e6)) * 4.5;
        drawR = camera.state.scaleMode === 'local' ? Math.max(5.5, Math.min(maxGlobePx, truePx > 4 ? truePx : logPx)) : Math.max(4.0, Math.min(11.5, logPx));
      } else if (body.kind === 'moon' || body.kind === 'dwarf-planet') {
        drawR = camera.state.scaleMode === 'local' ? Math.max(3.5, Math.min(maxGlobePx * 0.7, truePx > 3.5 ? truePx : 4.2)) : Math.max(3.0, Math.min(6.5, truePx > 3 ? truePx : 3.4));
      } else {
        drawR = 3.2;
      }

      renderItems.push({ body, st, scenePos, proj, drawR, truePx });
    }

    renderItems.sort((a, b) => b.proj.depth - a.proj.depth);
    lastProjected = renderItems;
    const sunItem = renderItems.find((x) => x.body.id === 'sun');
    lastSceneProjection = { width, height, basis, focalPx, focusPosAU, renderItems, sunItem, chaosProfile };
    onRenderFrame?.(lastSceneProjection);

    // Optional reference light-time comparison beam between referenceId and selectedId
    const selItem = renderItems.find((x) => x.body.id === selectedId);
    const refItem = renderItems.find((x) => x.body.id === referenceId);
    if (showRefBeam && selItem && refItem && selItem !== refItem) {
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
      const obsProj = camera.projectPoint(camera.mapBodyScenePos(obsAU, focusPosAU, null, focusMeta), width, height, basis);
      const emitProj = camera.projectPoint(camera.mapBodyScenePos(emitAU, focusPosAU, null, focusMeta), width, height, basis);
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

    for (const item of renderItems) {
      const { body, scenePos, proj, drawR, truePx } = item;
      const isSel = body.id === selectedId;
      const isFocus = body.id === camera.state.focusId;

      if (!hudOverlayMode && body.ringOuterRadius_m && camera.state.scaleMode !== 'physical') {
        drawPlanetRings(body, scenePos, drawR, proj, focusPosAU, focusMeta, basis);
      }

      if (body.isArtificial) {
        // Distinct diamond + solar wing glyph for spacecraft (always crisp 2D vector even over WebGL)
        const s = 4.5;
        ctx.save();
        ctx.translate(proj.x, proj.y);
        ctx.strokeStyle = body.colorHex;
        ctx.fillStyle = body.colorHex;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-s * 1.6, 0);
        ctx.lineTo(s * 1.6, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s, 0);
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
          // Illuminated 3D sphere shading facing projected Sun direction
          let lx = -drawR * 0.35;
          let ly = -drawR * 0.35;
          if (sunItem) {
            const dx = sunItem.proj.x - proj.x;
            const dy = sunItem.proj.y - proj.y;
            const d = Math.hypot(dx, dy);
            if (d > 1) {
              lx = (dx / d) * drawR * 0.45;
              ly = (dy / d) * drawR * 0.45;
            }
          }
          const grad = ctx.createRadialGradient(proj.x + lx, proj.y + ly, Math.max(0.5, drawR * 0.12), proj.x, proj.y, drawR);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.35, body.colorHex);
          grad.addColorStop(1, '#111827');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, drawR, 0, Math.PI * 2);
          ctx.fill();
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

      // In True 1:1 Scale mode, draw calibrated reticle around sub-pixel targets so location stays clear without fake disk scaling
      if (!body.isArtificial && camera.state.scaleMode === 'physical' && truePx < 1.8) {
        ctx.strokeStyle = `${body.colorHex}88`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (isSel || isFocus) {
        ctx.strokeStyle = isSel ? '#2DD4BF' : '#F59E0B';
        ctx.lineWidth = isSel ? 1.7 : 1.1;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, drawR + 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Priority-sorted 2D bounding-box label collision culling
    lastPlacedLabels = [];
    if (showLabels) {
      const labelCandidates = [];
      for (const item of renderItems) {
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
  }

  // Unified Pointer & Two-Finger Touch Gestures (Rotate, Pinch Zoom, Pan, Single Tap Pick & Double-Tap Focus)
  const activePointers = new Map();
  let gesture = null;
  let movedPx = 0;
  let tapStartX = 0;
  let tapStartY = 0;
  let lastTapMs = 0;
  let lastTapId = null;

  function findHitBodyId(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let bestId = null;
    let bestD = 28; // generous touch hit target >= 56px diameter
    for (const item of lastProjected) {
      const d = Math.hypot(item.proj.x - px, item.proj.y - py);
      if (d < bestD) {
        bestD = d;
        bestId = item.body.id;
      }
    }
    return bestId;
  }

  function handleTap(clientX, clientY) {
    const bestId = findHitBodyId(clientX, clientY);
    if (!bestId) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastTapId === bestId && now - lastTapMs <= 340 && onDoubleTapBody) {
      lastTapId = null;
      lastTapMs = 0;
      onDoubleTapBody(bestId);
      return;
    }
    lastTapId = bestId;
    lastTapMs = now;
    onSelectBody?.(bestId);
  }

  canvas.addEventListener('pointerdown', (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    if (activePointers.size === 1) {
      movedPx = 0;
      tapStartX = e.clientX;
      tapStartY = e.clientY;
      gesture = { type: 'orbit', prevX: e.clientX, prevY: e.clientY };
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = 0.5 * (pts[0].x + pts[1].x);
      const midY = 0.5 * (pts[0].y + pts[1].y);
      gesture = { type: 'pinch', prevDist: Math.max(8, dist), prevMidX: midX, prevMidY: midY };
      movedPx = 999; // prevent accidental tap select after pinch
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId) || !gesture) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1 && gesture.type === 'orbit') {
      const dx = e.clientX - gesture.prevX;
      const dy = e.clientY - gesture.prevY;
      movedPx = Math.max(movedPx, Math.hypot(e.clientX - tapStartX, e.clientY - tapStartY));
      gesture.prevX = e.clientX;
      gesture.prevY = e.clientY;
      if (e.shiftKey) {
        const span = camera.state.distance * 0.0025;
        camera.pan(-dx * span, dy * span);
      } else {
        camera.orbit(-dx * 0.007, dy * 0.007);
      }
      draw();
      onCameraChange?.(camera.state);
    } else if (activePointers.size >= 2 && gesture.type === 'pinch') {
      const pts = Array.from(activePointers.values());
      const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = 0.5 * (pts[0].x + pts[1].x);
      const midY = 0.5 * (pts[0].y + pts[1].y);
      camera.zoomByFactor(gesture.prevDist / dist);
      const span = camera.state.distance * 0.0022;
      camera.pan(-(midX - gesture.prevMidX) * span, (midY - gesture.prevMidY) * span);
      gesture.prevDist = dist;
      gesture.prevMidX = midX;
      gesture.prevMidY = midY;
      draw();
      onCameraChange?.(camera.state);
    }
  });

  const endPointer = (e) => {
    const wasSingle = activePointers.size === 1;
    activePointers.delete(e.pointerId);
    if (wasSingle && gesture?.type === 'orbit' && movedPx < 9 && e.type === 'pointerup') {
      handleTap(e.clientX, e.clientY);
    }
    if (activePointers.size === 0) gesture = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.14 : 0.875;
      camera.zoomByFactor(factor);
      draw();
      onCameraChange?.(camera.state);
    },
    { passive: false },
  );

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    camera,
    resize,
    draw,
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
    setOptions({
      orbits,
      trails,
      labels,
      refBeam,
      isolateOrbit: nextIsolate,
      predicted: nextPredicted,
      filter,
      select,
      ref,
      simMode: nextSimMode,
      isHypothetical,
      chaosProfile: nextChaos,
      retardedOverlay: nextRetarded,
      predictedPaths: nextPredPaths,
      hudOnly: nextHudOnly,
      constellations,
    } = {}) {
      if (orbits !== undefined) showOrbits = Boolean(orbits);
      if (trails !== undefined) showTrails = Boolean(trails);
      if (labels !== undefined) showLabels = Boolean(labels);
      if (refBeam !== undefined) showRefBeam = Boolean(refBeam);
      if (nextIsolate !== undefined) isolateOrbit = Boolean(nextIsolate);
      if (nextPredicted !== undefined) showPredicted = Boolean(nextPredicted);
      if (nextHudOnly !== undefined) hudOverlayMode = Boolean(nextHudOnly);
      if (constellations !== undefined) showConstellations = Boolean(constellations);
      if (filter !== undefined) activeFilter = filter;
      if (select !== undefined) selectedId = select;
      if (ref !== undefined) referenceId = ref;
      if (nextSimMode !== undefined) simMode = nextSimMode;
      if (isHypothetical !== undefined) isHypotheticalSim = Boolean(isHypothetical);
      if (nextChaos !== undefined) chaosProfile = nextChaos;
      if (nextRetarded !== undefined) retardedOverlay = nextRetarded;
      if (nextPredPaths !== undefined) predictedPaths = nextPredPaths;
      draw();
    },
    getStarfield: () => sky,
    getSceneProjection: () => lastSceneProjection,
    getProjectedBodies: () => lastProjected,
    getPlacedLabels: () => lastPlacedLabels,
    destroy() {
      ro?.disconnect();
    },
  };
}
