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
  {
    onSelectBody = null,
    onDoubleTapBody = null,
    onLongPressBody = null,
    onCanvasGestureStart = null,
    onCameraChange = null,
    onFreeFlightPinchThrust = null,
    onRenderFrame = null,
    hudOnly = false,
    starfield = null,
  } = {},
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
  let showApsisMarkers = true;
  let isolateOrbit = false;
  let showPredicted = true;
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

  // Static orbital wireframe curves cache in heliocentric AU
  const helioCurveCache = new Map();
  const planetocentricCurveCache = new Map();

  function getLocalChildOrbitCurveAU(body, st, focusState, focusPosAU, focusMeta) {
    if (body.elements?.a_km) {
      const cacheKey = `${body.id}:${focusMeta?.id ?? ''}:${focusMeta?.axialTilt_deg ?? 0}:${focusMeta?.tiltNodeLon_deg ?? 0}`;
      let relPtsAU = planetocentricCurveCache.get(cacheKey);
      if (!relPtsAU) {
        const el = body.elements;
        const ptsM = engine.kepler.sampleOrbitCurve({
          semiMajorAxis_m: el.a_km * 1000,
          eccentricity: el.e ?? 0,
          inclination_deg: el.i_deg ?? 0,
          raan_deg: el.Omega_deg ?? 0,
          argPeriapsis_deg: el.omega_deg ?? 0,
          steps: 64,
        }).points;
        const inc = (focusMeta?.axialTilt_deg ?? 0) * DEG2RAD;
        const node = (focusMeta?.tiltNodeLon_deg ?? 0) * DEG2RAD;
        const ci = Math.cos(inc);
        const si = Math.sin(inc);
        const cn = Math.cos(node);
        const sn = Math.sin(node);
        relPtsAU = ptsM.map((v) => {
          const x1 = v[0];
          const y1 = ci * v[1] - si * v[2];
          const z1 = si * v[1] + ci * v[2];
          return [(cn * x1 - sn * y1) / auM, (sn * x1 + cn * y1) / auM, z1 / auM];
        });
        planetocentricCurveCache.set(cacheKey, relPtsAU);
      }
      return relPtsAU.map((p) => [focusPosAU[0] + p[0], focusPosAU[1] + p[1], focusPosAU[2] + p[2]]);
    }

    // Osculating orbital plane for ELP2000 Moon & SGP4 LEO satellites (ISS, Hubble)
    if (!st?.rVec) return null;
    const rx = st.rRel_m ? st.rRel_m[0] : (focusState ? st.rVec[0] - focusState.rVec[0] : 0);
    const ry = st.rRel_m ? st.rRel_m[1] : (focusState ? st.rVec[1] - focusState.rVec[1] : 0);
    const rz = st.rRel_m ? st.rRel_m[2] : (focusState ? st.rVec[2] - focusState.rVec[2] : 0);
    const vx = st.vRel_ms ? st.vRel_ms[0] : (focusState ? st.vVec[0] - focusState.vVec[0] : 0);
    const vy = st.vRel_ms ? st.vRel_ms[1] : (focusState ? st.vVec[1] - focusState.vVec[1] : 0);
    const vz = st.vRel_ms ? st.vRel_ms[2] : (focusState ? st.vVec[2] - focusState.vVec[2] : 0);
    const rMag = Math.hypot(rx, ry, rz);
    if (!(rMag > 1)) return null;
    const ux = rx / rMag;
    const uy = ry / rMag;
    const uz = rz / rMag;
    const hx = ry * vz - rz * vy;
    const hy = rz * vx - rx * vz;
    const hz = rx * vy - ry * vx;
    const hMag = Math.hypot(hx, hy, hz);
    if (!(hMag > 1)) return null;
    const hnx = hx / hMag;
    const hny = hy / hMag;
    const hnz = hz / hMag;
    const wx = hny * uz - hnz * uy;
    const wy = hnz * ux - hnx * uz;
    const wz = hnx * uy - hny * ux;

    const mu = focusMeta?.gm_m3s2 ?? 0;
    let useConic = false;
    let eu = 0;
    let ew = 0;
    let pAU = rMag / auM;
    if (mu > 0) {
      const rv = rx * vx + ry * vy + rz * vz;
      const v2 = vx * vx + vy * vy + vz * vz;
      const c1 = v2 - mu / rMag;
      const ex = (c1 * rx - rv * vx) / mu;
      const ey = (c1 * ry - rv * vy) / mu;
      const ez = (c1 * rz - rv * vz) / mu;
      if (Math.hypot(ex, ey, ez) < 0.85) {
        eu = ex * ux + ey * uy + ez * uz;
        ew = ex * wx + ey * wy + ez * wz;
        pAU = ((hMag * hMag) / mu) / auM;
        useConic = pAU > 0;
      }
    }

    const rFallbackAU = rMag / auM;
    const pts = [];
    for (let k = 0; k <= 64; k += 1) {
      const ang = (k / 64) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const denom = useConic ? (1 + eu * ca + ew * sa) : 1;
      const rLoopAU = useConic && denom > 0.1 ? pAU / denom : rFallbackAU;
      pts.push([
        focusPosAU[0] + rLoopAU * (ca * ux + sa * wx),
        focusPosAU[1] + rLoopAU * (ca * uy + sa * wy),
        focusPosAU[2] + rLoopAU * (ca * uz + sa * wz),
      ]);
    }
    return pts;
  }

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

  let cachedBgGrad = null;
  let cachedBgW = 0;
  let cachedBgH = 0;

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
    // In Free Flight show planets, nearby moons, and spacecraft relative to free camera distance
    if (camera.state.freeFlight) {
      if (activeFilter === 'fav') return favouriteIds.has(body.id);
      if (body.kind === 'moon' && activeFilter !== 'moon') {
        if (camera.state.distance > 0.25) return false;
      }
      if ((body.id === 'iss' || body.id === 'hubble') && activeFilter !== 'spacecraft' && camera.state.distance > 0.015) {
        return false;
      }
      if (activeFilter === 'all') return true;
      return body.kind === activeFilter;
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

    // Match scale ratio used for visual disk so rings proportionally wrap Saturn/Uranus
    const baseRadiusAU = body.radius_m / auM;
    const visRatio = Math.max(1, bodyScalePx / Math.max(1e-12, baseRadiusAU * proj.scale));
    const scaleFactor = camera.state.scaleMode === 'physical' ? 1 : visRatio;
    const rInAU = (body.ringInnerRadius_m / auM) * scaleFactor;
    const rOutAU = (body.ringOuterRadius_m / auM) * scaleFactor;
    const bands = [
      { rAU: rInAU + (rOutAU - rInAU) * 0.25, alpha: body.id === 'uranus' ? 0.28 : 0.45, widthMul: 0.40 },
      { rAU: rInAU + (rOutAU - rInAU) * 0.72, alpha: body.id === 'uranus' ? 0.36 : 0.62, widthMul: 0.45 },
    ];

    for (const band of bands) {
      ctx.save();
      ctx.strokeStyle = body.id === 'uranus' ? `rgba(128, 216, 230, ${band.alpha})` : `rgba(234, 214, 184, ${band.alpha})`;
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

    const basis = camera.getBasis();
    const focalPx = (0.5 * Math.min(width, height)) / Math.tan((camera.state.fov_deg * 0.5 * Math.PI) / 180);

    if (!hudOverlayMode) {
      // Space backdrop gradient cached by viewport dimensions in standalone Canvas 2D mode
      if (!cachedBgGrad || cachedBgW !== width || cachedBgH !== height) {
        cachedBgGrad = ctx.createRadialGradient(width * 0.5, height * 0.45, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.8);
        cachedBgGrad.addColorStop(0, '#0E1728');
        cachedBgGrad.addColorStop(1, '#06090F');
        cachedBgW = width;
        cachedBgH = height;
      }
      ctx.fillStyle = cachedBgGrad;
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
    const focusMeta = camera.state.freeFlight ? null : (metaById.get(camera.state.focusId) ?? metaById.get('sun'));
    const focusState = snapshot.bodies[camera.state.focusId] ?? snapshot.bodies.sun;
    const focusPosAU = camera.state.freeFlight && Array.isArray(camera.state.freeOriginPos)
      ? [camera.state.freeOriginPos[0], camera.state.freeOriginPos[1], camera.state.freeOriginPos[2]]
      : [focusState.rVec[0] / auM, focusState.rVec[1] / auM, focusState.rVec[2] / auM];

    // Reference ecliptic scale grid rings (centered at focus or Sun; fixed at Sun in Free Flight)
    const isLocalFocusRing = camera.state.scaleMode === 'local' && !camera.state.freeFlight && camera.state.focusId !== 'sun';
    const gridRadiiAU = isLocalFocusRing
      ? [0.00257] // Moon mean distance 384,400 km ~ 0.00257 AU
      : [1, 5.2, 30];
    for (const rRing of gridRadiiAU) {
      const ringPts = [];
      for (let k = 0; k <= 64; k += 1) {
        const a = (k / 64) * Math.PI * 2;
        const base = isLocalFocusRing ? focusPosAU : [0, 0, 0];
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
        } else if (camera.state.scaleMode === 'local' && body.parentId === camera.state.focusId) {
          // Draw true inclined Keplerian or osculating orbital path around focused host body
          const focusState = snapshot.bodies[camera.state.focusId];
          const pts = getLocalChildOrbitCurveAU(body, snapshot.bodies[body.id], focusState, focusPosAU, focusMeta);
          if (!pts || pts.length < 2) continue;
          const isSel = body.id === selectedId;
          drawRingPolyline3D(pts, body, focusPosAU, focusMeta, basis, isSel && !nbodyFade ? body.colorHex : 'rgba(148,163,184,0.28)', isSel && !nbodyFade ? 1.5 : 0.9, nbodyFade);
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
    const maxGlobePx = Math.max(36, Math.min(width, height) * 0.46);
    const sunWorld = snapshot.bodies.sun?.rVec ?? [0, 0, 0];
    const sunWorldAU = [sunWorld[0] / auM, sunWorld[1] / auM, sunWorld[2] / auM];

    for (const body of catalog) {
      const st = snapshot.bodies[body.id];
      if (!st || !isBodyVisibleByFilter(body)) continue;
      const worldAU = [st.rVec[0] / auM, st.rVec[1] / auM, st.rVec[2] / auM];
      const scenePos = camera.mapBodyScenePos(worldAU, focusPosAU, body, focusMeta);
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
    lastSceneProjection = {
      width,
      height,
      basis,
      focalPx,
      focusPosAU,
      sunWorldAU,
      renderItems,
      sunItem,
      chaosProfile,
      focusId: camera.state.focusId,
      selectedId,
    };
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
      const { body, scenePos, proj, drawR, truePx, lightDir, velDir, helioDist_AU } = item;
      const isSel = body.id === selectedId;
      const isFocus = body.id === camera.state.focusId;

      if (!hudOverlayMode && body.ringOuterRadius_m && (camera.state.scaleMode !== 'physical' || truePx >= 4)) {
        drawPlanetRings(body, scenePos, drawR, proj, focusPosAU, focusMeta, basis);
      }

      // Guard 2D sphere drawing cleanly when planet center is clipped off behind lens (while keeping WebGL rings intact)
      if (!proj.visible) continue;

      // Project anti-sunward Comet Ion & Dust tails in both WebGL HUD and Canvas 2D fallback
      if (body.kind === 'comet' && helioDist_AU < 6.5) {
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
        if (isSel && showApsisMarkers) {
          ctx.beginPath();
          ctx.moveTo(proj.x - ringR - 4, proj.y);
          ctx.lineTo(proj.x - ringR, proj.y);
          ctx.moveTo(proj.x + ringR, proj.y);
          ctx.lineTo(proj.x + ringR + 4, proj.y);
          ctx.moveTo(proj.x, proj.y - ringR - 4);
          ctx.lineTo(proj.x, proj.y - ringR);
          ctx.moveTo(proj.x, proj.y + ringR);
          ctx.lineTo(proj.x, proj.y + ringR + 4);
          ctx.stroke();
        }
      }
    }

    // Selected elliptical apsis markers (Perihelion q / Aphelion Q) for orbital geometry inspection
    if (
      showApsisMarkers &&
      showOrbits &&
      camera.state.scaleMode !== 'schematic' &&
      selItem &&
      selItem.body.id !== 'sun' &&
      selItem.body.elements
    ) {
      const el = selItem.body.elements;
      const e = Number(el.e ?? 0);
      const aAU = Number.isFinite(el.a_AU) ? el.a_AU : Number.isFinite(el.a_km) ? (el.a_km * 1000) / auM : 0;
      if (e >= 0.015 && aAU > 0 && !selItem.body.elements.a_km) {
        const inc = (Number(el.i_deg ?? 0)) * DEG2RAD;
        const ran = (Number(el.Omega_deg ?? 0)) * DEG2RAD;
        const argp = (Number(el.omega_deg ?? 0)) * DEG2RAD;
        const rotOrb = (xOrb) => {
          const cw = Math.cos(argp);
          const sw = Math.sin(argp);
          const ci = Math.cos(inc);
          const si = Math.sin(inc);
          const cO = Math.cos(ran);
          const sO = Math.sin(ran);
          const x1 = xOrb * cw;
          const y1 = xOrb * sw;
          const y2 = y1 * ci;
          const z2 = y1 * si;
          return [cO * x1 - sO * y2, sO * x1 + cO * y2, z2];
        };
        const qAU = aAU * (1 - e);
        const QAU = aAU * (1 + e);
        for (const [valAU, tag, col] of [[qAU, `q ${qAU.toFixed(2)}`, '#38BDF8'], [-QAU, `Q ${QAU.toFixed(2)}`, '#F59E0B']]) {
          const p3 = rotOrb(valAU);
          const scPos = camera.mapBodyScenePos(p3, focusPosAU, null, focusMeta);
          const p2 = camera.projectPoint(scPos, width, height, basis);
          if (!p2.visible || p2.x < 4 || p2.x > width - 38 || p2.y < 14 || p2.y > height - 6) continue;
          ctx.save();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(p2.x, p2.y - 4);
          ctx.lineTo(p2.x + 4, p2.y);
          ctx.lineTo(p2.x, p2.y + 4);
          ctx.lineTo(p2.x - 4, p2.y);
          ctx.closePath();
          ctx.fill();
          ctx.font = '600 9px ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.fillText(tag, p2.x + 6, p2.y + 3);
          ctx.restore();
        }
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

      // Reserve top-left/top floating overlay chip strip so labels never collide with epoch HUD pills
      const hudReserveBottom = width < 480 ? 58 : 38;
      const placedBoxes = [{ x0: 4, y0: 4, x1: width < 480 ? width - 4 : Math.min(340, width * 0.78), y1: hudReserveBottom }];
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
        let chosenSlot = null;
        let chosenBox = null;
        for (const s of slots) {
          const box = { x0: s.bx, y0: s.by, x1: s.bx + w, y1: s.by + h };
          if (!overlaps(box)) {
            chosenSlot = s;
            chosenBox = box;
            break;
          }
        }
        if (!chosenSlot && c.isSel) {
          const cx0 = Math.max(4, Math.min(width - w - 4, slots[1].bx));
          const cy0 = Math.max(hudReserveBottom + 2, Math.min(height - h - 4, slots[1].by));
          chosenBox = { x0: cx0, y0: cy0, x1: cx0 + w, y1: cy0 + h };
          chosenSlot = { tx: cx0 + w * 0.5, ty: cy0 + 11, align: 'center' };
        }
        if (chosenSlot && chosenBox) {
          placedBoxes.push(chosenBox);
          lastPlacedLabels.push({ id: c.body.id, text: c.tag, ...chosenBox });
          ctx.font = c.isSel ? '700 10.5px ui-monospace, monospace' : '500 9.5px ui-monospace, monospace';
          ctx.textAlign = chosenSlot.align;
          ctx.fillStyle = 'rgba(8, 11, 16, 0.85)';
          ctx.fillText(c.tag, chosenSlot.tx + 1, chosenSlot.ty + 1);
          ctx.fillStyle = c.isSel ? '#2DD4BF' : '#E6EDF5';
          ctx.fillText(c.tag, chosenSlot.tx, chosenSlot.ty);
        }
      }
    }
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
  let lastLongPressMs = 0;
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
    if (triggerType === 'longpress') {
      longPressFired = true;
      lastLongPressMs = Date.now();
    }
    onLongPressBody?.(payload);
    return payload;
  }

  function handleTap(clientX, clientY) {
    const candidates = findHitBodyCandidates(clientX, clientY, { radiusPx: 30, maxCandidates: 6 });
    const bestId = candidates[0]?.id ?? null;
    if (!bestId) return;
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
    if (activePointers.size === 1 && gesture.type === 'orbit') {
      const dx = e.clientX - gesture.prevX;
      const dy = e.clientY - gesture.prevY;
      movedPx = Math.max(movedPx, Math.hypot(e.clientX - tapStartX, e.clientY - tapStartY));
      if (movedPx >= 9) cancelLongPress();
      gesture.prevX = e.clientX;
      gesture.prevY = e.clientY;
      if (camera.state.freeFlight) {
        // Free-Flight look: dragging right turns right (-yaw), dragging up looks up (-pitch)
        camera.look(-dx * 0.0055 * sens, dy * 0.0055 * sens);
      } else if (e.shiftKey) {
        const span = camera.state.distance * 0.0025 * sens;
        camera.pan(-dx * span, dy * span);
      } else {
        camera.orbit(-dx * 0.007 * sens, dy * 0.007 * sens);
      }
      draw();
      onCameraChange?.(camera.state);
    } else if (activePointers.size >= 2 && gesture.type === 'pinch') {
      cancelLongPress();
      const pts = Array.from(activePointers.values());
      const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = 0.5 * (pts[0].x + pts[1].x);
      const midY = 0.5 * (pts[0].y + pts[1].y);
      const zoomRatio = Math.pow(gesture.prevDist / dist, sens);
      if (camera.state.freeFlight && typeof onFreeFlightPinchThrust === 'function') {
        onFreeFlightPinchThrust(zoomRatio);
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
    if (longPressFired || Date.now() - lastLongPressMs < 900) return;
    emitInspectMenuAt(e.clientX ?? tapStartX, e.clientY ?? tapStartY, 'contextmenu');
  };
  canvas.addEventListener('contextmenu', onContextMenu);

  const onWheel = (e) => {
    e.preventDefault();
    cancelLongPress();
    onCanvasGestureStart?.({ type: 'wheel' });
    const sens = Math.max(0.35, Math.min(2.5, camera.state.sensitivity ?? 1.0));
    const base = e.deltaY > 0 ? 1.14 : 0.875;
    const wheelRatio = Math.pow(base, sens);
    if (camera.state.freeFlight && typeof onFreeFlightPinchThrust === 'function') {
      onFreeFlightPinchThrust(wheelRatio);
    } else {
      camera.zoomByFactor(wheelRatio);
    }
    draw();
    onCameraChange?.(camera.state);
  };
  canvas.addEventListener('wheel', onWheel, { passive: false });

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
      favourites,
      select,
      ref,
      simMode: nextSimMode,
      isHypothetical,
      chaosProfile: nextChaos,
      retardedOverlay: nextRetarded,
      predictedPaths: nextPredPaths,
      hudOnly: nextHudOnly,
      constellations,
      apsisMarkers,
    } = {}) {
      if (orbits !== undefined) showOrbits = Boolean(orbits);
      if (trails !== undefined) showTrails = Boolean(trails);
      if (labels !== undefined) showLabels = Boolean(labels);
      if (refBeam !== undefined) showRefBeam = Boolean(refBeam);
      if (nextIsolate !== undefined) isolateOrbit = Boolean(nextIsolate);
      if (nextPredicted !== undefined) showPredicted = Boolean(nextPredicted);
      if (nextHudOnly !== undefined) hudOverlayMode = Boolean(nextHudOnly);
      if (constellations !== undefined) showConstellations = Boolean(constellations);
      if (apsisMarkers !== undefined) showApsisMarkers = Boolean(apsisMarkers);
      if (filter !== undefined) activeFilter = filter;
      if (favourites !== undefined) favouriteIds = new Set(Array.isArray(favourites) ? favourites : Array.from(favourites || []));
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
    getViewportSize: () => ({ width, height }),
    getSceneProjection: () => lastSceneProjection,
    getProjectedBodies: () => lastProjected,
    getPlacedLabels: () => lastPlacedLabels,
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
