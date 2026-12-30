/**
 * HiDPI HTML5 Canvas 2D renderer for RelativMap's Atlas workspace.
 * Idle FPS = 0; requestAnimationFrame runs ONLY while light-pulse or focus-glide animation is active.
 */

import {
  buildGeoCircle,
  buildReferenceParallels,
  buildSolarNightPolygon,
  buildTissotCircles,
  createProjection,
  invertProjectionPoint,
  isPointVisible,
} from './projections.js';
import { drawFittedText } from './visual-engine.js';
import {
  buildAtlasLabelCandidates,
  resolveLabelTier,
  selectAdaptiveLabels,
} from '../core/geo/adaptive-labels.js';

export function createGlobeRenderer(
  canvas,
  countriesGeoJson,
  { onSelectEntry, onSelectOrbit, onTapCoordinates, onHoverCoordinates } = {},
) {
  const ctx = canvas.getContext('2d');
  const d3 = globalThis.d3;
  const graticule = d3.geoGraticule10();
  const sphere = { type: 'Sphere' };
  const tissot = buildTissotCircles();
  const refLines = buildReferenceParallels();

  let state = {
    mode: 'orthographic', // 'orthographic' | 'equalEarth' | 'mercator'
    rotation: [-86.18, -22.8, 0],
    zoom: 1,
    showBoundaries: true,
    showGrid: true,
    showRefLines: true,
    showTerminator: true,
    terminatorOpacity: 0.44,
    showIsochrones: true,
    showTissot: false,
    showAtmosphere: false,
    atmosphereOpacity: 0.6,
    showDipoleField: false,
    dipoleOpacity: 0.65,
    scalarField: 'none', // 'none' | 'egm96-geoid' | 'somigliana-g'
    scalarFieldOpacity: 0.55,
    scalarCells: [], // precomputed GeoJSON features with { geometry, fill }
    subsolar: null, // { lat, lon }
    layer: 'light', // 'light' | 'gps' | 'height'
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
    activeOrbit: null, // { id, name, inclinationDeg, orbital_radius_m, elevation_m, horizonAngleDeg, phaseLonDeg }
    orbitMarkers: [], // selectable orbital nodes [{ id, name, shortTag, lon, lat, color, elevation_m, ... }]
    pulseProgress: 0, // 0..1 relative to fiberDuration
    pulseRunning: false,
    atlasCountriesDb: null,
    atlasCitiesDb: null,
    atlasExtraTowns: [],
    showAdaptiveLabels: true,
    searchHighlight: null,
  };

  let width = 0;
  let height = 0;
  let dpr = 1;
  let currentProjection = null;
  let rafId = null;
  let glideRafId = null;
  let pulseStartMs = 0;
  let suspended = false;

  const isReducedMotion = () =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  function getDpr() {
    if (typeof window === 'undefined') return 1;
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  function resize() {
    if (suspended) return false;
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return false;
    dpr = getDpr();
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    return true;
  }

  function stopGlide() {
    if (glideRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(glideRafId);
    }
    glideRafId = null;
  }

  function stopPulse() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
    state.pulseRunning = false;
  }

  function replayPulse() {
    stopPulse();
    if (isReducedMotion() || state.layer !== 'light' || typeof requestAnimationFrame !== 'function') {
      state.pulseProgress = 0.65;
      draw();
      return;
    }
    state.pulseRunning = true;
    state.pulseProgress = 0;
    pulseStartMs = performance.now();
    const visualDurationMs = 2600; // slowed-down visual playback representing fiber transit time

    const tick = (now) => {
      const elapsed = now - pulseStartMs;
      const p = Math.min(1, elapsed / visualDurationMs);
      state.pulseProgress = p;
      draw();
      if (p < 1 && state.pulseRunning) {
        rafId = requestAnimationFrame(tick);
      } else {
        state.pulseRunning = false;
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function shortestLonDelta(fromLon, toLon) {
    let d = toLon - fromLon;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  }

  function focusOn(lon, lat, opts = {}) {
    stopGlide();
    const { instant = false } = (opts && typeof opts === 'object') ? opts : {};
    const targetRot = [-lon, Math.max(-85, Math.min(85, -lat)), 0];
    if (instant || isReducedMotion() || typeof requestAnimationFrame !== 'function') {
      state.rotation = targetRot;
      draw();
      return;
    }
    const startRot = [...state.rotation];
    const dLon = shortestLonDelta(startRot[0], targetRot[0]);
    const dLat = targetRot[1] - startRot[1];
    if (Math.hypot(dLon, dLat) < 0.25) {
      state.rotation = targetRot;
      draw();
      return;
    }
    const startMs = performance.now();
    const durMs = 420;
    const step = (now) => {
      const t = Math.min(1, (now - startMs) / durMs);
      const ease = 1 - (1 - t) ** 3;
      state.rotation = [startRot[0] + dLon * ease, startRot[1] + dLat * ease, 0];
      draw();
      if (t < 1 && glideRafId !== null) {
        glideRafId = requestAnimationFrame(step);
      } else {
        state.rotation = targetRot;
        glideRafId = null;
        draw();
      }
    };
    glideRafId = requestAnimationFrame(step);
  }

  function setState(patch) {
    state = { ...state, ...patch };
    draw();
  }

  function setCountriesGeoJson(nextGeoJson) {
    countriesGeoJson = nextGeoJson;
    draw();
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawGpsInset(projection) {
    if (state.layer !== 'gps' || !state.origin) return;
    const insetSize = Math.min(118, width * 0.34);
    const pad = 10;
    const x0 = width - insetSize - pad;
    const y0 = pad;
    const cx = x0 + insetSize / 2;
    const cy = y0 + insetSize / 2;

    const driftKm = state.gpsDriftRadius_m / 1000;
    const maxScaleKm = Math.max(25, Math.ceil((driftKm * 1.35) / 5) * 5);
    const pxPerKm = (insetSize * 0.41) / maxScaleKm;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 11, 16, 0.92)';
    ctx.strokeStyle = state.gpsEinsteinOff ? '#F43F5E' : '#2DD4BF';
    ctx.lineWidth = 1;
    roundRect(ctx, x0, y0, insetSize, insetSize + 18, 10);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(122, 140, 163, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, maxScaleKm * pxPerKm, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, (maxScaleKm / 2) * pxPerKm, 0, Math.PI * 2);
    ctx.stroke();

    if (state.gpsEinsteinOff && driftKm > 0) {
      const rPx = Math.max(2, driftKm * pxPerKm);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.20)';
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#E6EDF5';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9FB0C4';
    ctx.fillText(`LOCAL INSET (±${maxScaleKm} km)`, cx, y0 + 11);
    ctx.fillStyle = state.gpsEinsteinOff ? '#F43F5E' : '#2DD4BF';
    ctx.fillText(
      state.gpsEinsteinOff ? `${driftKm.toFixed(1)} km drift` : 'Einstein ON (<15 m*)',
      cx,
      y0 + insetSize + 11,
    );
    ctx.restore();
    void projection;
  }

  function drawArcDot(projection, frac, color, tag) {
    const idx = Math.min(state.arcPoints.length - 1, Math.max(0, Math.round(frac * (state.arcPoints.length - 1))));
    const pt = state.arcPoints[idx];
    if (!pt || !isPointVisible(projection, state.mode, pt.lon, pt.lat)) return;
    const xy = projection([pt.lon, pt.lat]);
    if (!xy) return;
    ctx.beginPath();
    ctx.arc(xy[0], xy[1], 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.font = '700 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E6EDF5';
    ctx.fillText(tag, xy[0], xy[1] - 8);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const projection = createProjection(state.mode, width, height, state.rotation, state.zoom);
    currentProjection = projection;
    const path = d3.geoPath(projection, ctx);

    ctx.save();
    if (state.mode === 'mercator') {
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
    }

    // Optional L5 Illustrative Atmospheric Limb Glow (orthographic only)
    if (state.showAtmosphere && state.mode === 'orthographic') {
      const rGlobe = Math.min(width, height) * 0.44 * state.zoom;
      const alpha = Math.max(0.08, Math.min(1, state.atmosphereOpacity ?? 0.6));
      const grad = ctx.createRadialGradient(width / 2, height / 2, rGlobe * 0.92, width / 2, height / 2, rGlobe * 1.13);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.28 * alpha).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, rGlobe * 1.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ocean / sphere backdrop
    ctx.beginPath();
    path(sphere);
    ctx.fillStyle = '#0D1726';
    ctx.fill();
    ctx.strokeStyle = '#2B3E57';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Base graticule
    if (state.showGrid) {
      ctx.beginPath();
      path(graticule);
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.16)';
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }

    // Scalar geophysical field layer: EGM96 n<=4 (L3) OR Somigliana g(phi) (L1)
    if (state.scalarField !== 'none' && Array.isArray(state.scalarCells) && state.scalarCells.length) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, state.scalarFieldOpacity ?? 0.55));
      for (const cell of state.scalarCells) {
        ctx.beginPath();
        path(cell.geometry);
        ctx.fillStyle = cell.fill;
        ctx.fill();
      }
      ctx.restore();
    }

    // Countries (Political boundary dataset 110m / 50m)
    if (state.showBoundaries && countriesGeoJson) {
      ctx.beginPath();
      path(countriesGeoJson);
      ctx.fillStyle = state.scalarField !== 'none' ? 'rgba(24, 36, 54, 0.42)' : '#182436';
      ctx.fill();
      ctx.strokeStyle = '#334B69';
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }

    // Solar Day / Night Terminator (calculated from Earth ephemeris + IAU ERA)
    if (state.showTerminator && state.subsolar && Number.isFinite(state.subsolar.lat) && Number.isFinite(state.subsolar.lon)) {
      const nightPoly = buildSolarNightPolygon(state.subsolar.lat, state.subsolar.lon);
      if (nightPoly) {
        const termAlpha = Math.max(0.08, Math.min(0.85, state.terminatorOpacity ?? 0.44));
        ctx.beginPath();
        path(nightPoly);
        ctx.fillStyle = `rgba(3, 6, 14, ${termAlpha.toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.48)';
        ctx.lineWidth = 1.05;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (isPointVisible(projection, state.mode, state.subsolar.lon, state.subsolar.lat)) {
        const sunXY = projection([state.subsolar.lon, state.subsolar.lat]);
        if (sunXY) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
          ctx.beginPath();
          ctx.arc(sunXY[0], sunXY[1], 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.arc(sunXY[0], sunXY[1], 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '700 8.5px ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#F59E0B';
          ctx.fillText('Subsolar', sunXY[0] + 7, sunXY[1] + 3);
        }
      }
    }

    // Geographic Reference Parallels & Meridians (Equator, Tropics, Polar Circles, Prime Meridian)
    if (state.showRefLines) {
      ctx.beginPath();
      path(refLines.equator);
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.48)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.beginPath();
      path(refLines.primeMeridian);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.44)';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      ctx.beginPath();
      path(refLines.tropicNorth);
      path(refLines.tropicSouth);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.34)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([4, 4]);
      ctx.stroke();

      ctx.beginPath();
      path(refLines.arcticCircle);
      path(refLines.antarcticCircle);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Tissot's indicatrix (Projection Misconception Shield - L5 ILLUSTRATIVE)
    if (state.showTissot) {
      ctx.beginPath();
      path(tissot);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.62)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // Great-circle arc between origin and dest
    if (state.origin && state.dest && state.arcPoints.length > 1) {
      const lineGeo = {
        type: 'LineString',
        coordinates: state.arcPoints.map((p) => [p.lon, p.lat]),
      };
      ctx.beginPath();
      path(lineGeo);
      ctx.strokeStyle = state.layer === 'height' ? '#F59E0B' : 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Optional Earth-to-Space Orbital Ground-Track Shell + Horizon Cap Overlay
    if (state.activeOrbit && typeof state.activeOrbit.inclinationDeg === 'number') {
      const inc = state.activeOrbit.inclinationDeg;
      const trackCoords = [];
      for (let lon = -180; lon <= 180; lon += 4) {
        const lat = inc === 0 ? 0 : inc * Math.sin((lon * Math.PI) / 180);
        trackCoords.push([lon, lat]);
      }
      ctx.beginPath();
      path({ type: 'LineString', coordinates: trackCoords });
      ctx.strokeStyle = state.activeOrbit.id === 'orb-gps' ? '#38BDF8' : '#2DD4BF';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      const satLon = Number.isFinite(state.activeOrbit.phaseLonDeg) ? state.activeOrbit.phaseLonDeg : (state.origin?.lon ?? 0);
      const satLat = inc === 0 ? 0 : inc * Math.sin((satLon * Math.PI) / 180);
      if (Number.isFinite(state.activeOrbit.horizonAngleDeg) && state.activeOrbit.horizonAngleDeg > 1) {
        const footprint = buildGeoCircle(satLon, satLat, Math.min(89, state.activeOrbit.horizonAngleDeg));
        ctx.beginPath();
        path(footprint);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 0.9;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (isPointVisible(projection, state.mode, satLon, satLat)) {
        const satXY = projection([satLon, satLat]);
        if (satXY) {
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(satXY[0] - 4, satXY[1] - 4, 8, 8);
          ctx.font = '700 8.5px ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#38BDF8';
          ctx.fillText(state.activeOrbit.shortTag || 'SAT', satXY[0] + 6, satXY[1] + 3);
        }
      }
    }

    // Clickable Orbit Satellites (ISS / GPS / GEO) along current phase
    if (Array.isArray(state.orbitMarkers) && state.orbitMarkers.length) {
      for (const sat of state.orbitMarkers) {
        if (!Number.isFinite(sat.lon) || !Number.isFinite(sat.lat)) continue;
        if (!isPointVisible(projection, state.mode, sat.lon, sat.lat)) continue;
        const satXY = projection([sat.lon, sat.lat]);
        if (!satXY) continue;
        const isSel = state.activeOrbit?.id === sat.id;
        ctx.save();
        ctx.strokeStyle = sat.color || '#38BDF8';
        ctx.fillStyle = isSel ? '#38BDF8' : 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = isSel ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.arc(satXY[0], satXY[1], isSel ? 6.5 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (!isSel) {
          ctx.font = '700 8px ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#93C5FD';
          ctx.fillText(sat.shortTag || 'SAT', satXY[0] + 7, satXY[1] + 3);
        }
        ctx.restore();
      }
    }

    // L5 EDUCATIONAL_VISUAL: 11-deg Tilted Geomagnetic Dipole Schematic (clearly labeled)
    if (state.showDipoleField) {
      const dipoleOpacity = Math.max(0.1, Math.min(1, state.dipoleOpacity ?? 0.65));
      const tiltRad = (11.0 * Math.PI) / 180;
      const lonOffset = -72;
      ctx.save();
      ctx.globalAlpha = dipoleOpacity;
      for (const meridianDeg of [-135, -90, -45, 0, 45, 90, 135, 180]) {
        const arcCoords = [];
        for (let th = -80; th <= 80; th += 8) {
          const lat = th + 11 * Math.cos(((meridianDeg - lonOffset) * Math.PI) / 180) * Math.cos((th * Math.PI) / 180) * Math.sin(tiltRad * 2.5);
          arcCoords.push([meridianDeg, Math.max(-85, Math.min(85, lat))]);
        }
        ctx.beginPath();
        path({ type: 'LineString', coordinates: arcCoords });
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.68)';
        ctx.lineWidth = 1.0;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const magNPole = [-72, 79];
      if (isPointVisible(projection, state.mode, magNPole[0], magNPole[1])) {
        const mpXY = projection(magNPole);
        if (mpXY) {
          ctx.fillStyle = '#A78BFA';
          ctx.beginPath();
          ctx.arc(mpXY[0], mpXY[1], 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '700 8.5px ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.fillText('MAG ~79N (L5)', mpXY[0] + 6, mpXY[1] + 3);
        }
      }
      ctx.restore();
    }

    // Height & Spin Layer: Elevation Halos on Origin (A) & Dest (B)
    if (state.layer === 'height') {
      for (const pt of [state.origin, state.dest]) {
        if (!pt || !Number.isFinite(pt.elevation_m) || !isPointVisible(projection, state.mode, pt.lon, pt.lat)) continue;
        const xy = projection([pt.lon, pt.lat]);
        if (!xy) continue;
        const hAbs = Math.abs(pt.elevation_m);
        const rHalo = Math.min(24, 7 + Math.log10(1 + hAbs / 250) * 8);
        ctx.save();
        ctx.beginPath();
        ctx.arc(xy[0], xy[1], rHalo, 0, Math.PI * 2);
        ctx.strokeStyle = pt === state.origin ? 'rgba(45, 212, 191, 0.78)' : 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // Layer: Light-cone wavefront + vacuum light vs fiber pulse + 10/20/30 ms isochrones
    if (state.layer === 'light' && state.origin && state.dest && state.arcPoints.length > 1) {
      if (state.showIsochrones) {
        for (const isoMs of [10, 20, 30]) {
          const deg = ((isoMs * 1e-3 * 299792458) / 6371000) * (180 / Math.PI);
          const isoCircle = buildGeoCircle(state.origin.lon, state.origin.lat, deg);
          ctx.beginPath();
          path(isoCircle);
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.22)';
          ctx.lineWidth = 0.85;
          ctx.setLineDash([2, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      const tFiber = Math.max(1e-9, state.fiberDuration_s);
      const tLight = Math.max(1e-9, state.lightDuration_s);
      const lightFrac = Math.min(1, (state.pulseProgress * tFiber) / tLight);
      const fiberFrac = Math.min(1, state.pulseProgress);

      const totalDeg =
        d3.geoDistance([state.origin.lon, state.origin.lat], [state.dest.lon, state.dest.lat]) *
        (180 / Math.PI);
      if (state.pulseProgress > 0 && totalDeg > 0.1) {
        const waveCircle = buildGeoCircle(state.origin.lon, state.origin.lat, Math.min(179, totalDeg * lightFrac));
        ctx.beginPath();
        path(waveCircle);
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.42)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      drawArcDot(projection, fiberFrac, '#38BDF8', 'fiber');
      drawArcDot(projection, lightFrac, '#2DD4BF', 'c');
    }

    // Layer: GPS true-angle circle on globe (visible when large/zoomed in)
    if (state.layer === 'gps' && state.origin && state.gpsEinsteinOff) {
      const angularDeg = (state.gpsDriftRadius_m / 6371000) * (180 / Math.PI);
      const gpsCircle = buildGeoCircle(state.origin.lon, state.origin.lat, Math.max(0.05, angularDeg));
      ctx.beginPath();
      path(gpsCircle);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Gazetteer pins (plus active ephemeral custom destination if present)
    const drawEntries =
      state.dest &&
      state.dest.lat !== null &&
      state.dest.lon !== null &&
      !state.entries.some((e) => e.id === state.dest.id)
        ? [...state.entries, state.dest]
        : state.entries;
    for (const entry of drawEntries) {
      if (entry.kind === 'orbit' || entry.lat === null || entry.lon === null) continue;
      if (!isPointVisible(projection, state.mode, entry.lon, entry.lat)) continue;
      const xy = projection([entry.lon, entry.lat]);
      if (!xy) continue;
      const isOrigin = state.origin?.id === entry.id;
      const isDest = state.dest?.id === entry.id;
      const isHome = state.homeId === entry.id;

      ctx.beginPath();
      ctx.arc(xy[0], xy[1], isOrigin || isDest ? 5.2 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isOrigin
        ? '#2DD4BF'
        : isDest
          ? '#F59E0B'
          : entry.kind === 'peak'
            ? '#F59E0B'
            : '#9FB0C4';
      ctx.fill();

      if (isHome || isOrigin || isDest) {
        ctx.beginPath();
        ctx.arc(xy[0], xy[1], isOrigin || isDest ? 9 : 6.5, 0, Math.PI * 2);
        ctx.strokeStyle = isOrigin ? '#2DD4BF' : isDest ? '#F59E0B' : 'rgba(45, 212, 191, 0.65)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      if (isOrigin || isDest || isHome) {
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#080B10';
        ctx.fillText(entry.name, xy[0] + 10, xy[1] + 4);
        ctx.fillStyle = '#E6EDF5';
        ctx.fillText(entry.name, xy[0] + 9, xy[1] + 3);
      }
    }

    // Adaptive 3-tier Zoom-LOD Countries, Capitals, Cities & Search Highlight (2D projections)
    const activeLodTier = resolveLabelTier(state.zoom);
    if (state.showAdaptiveLabels && (state.atlasCountriesDb || state.atlasCitiesDb || state.searchHighlight || (state.atlasExtraTowns?.length ?? 0) > 0)) {
      const cands = buildAtlasLabelCandidates({
        countriesDb: state.atlasCountriesDb,
        citiesDb: state.atlasCitiesDb,
        extraTowns: state.atlasExtraTowns,
        zoom: state.zoom,
        searchHighlight: state.searchHighlight,
      });
      const projected = [];
      for (const c of cands) {
        if (!isPointVisible(projection, state.mode, c.lon, c.lat)) continue;
        const xy = projection([c.lon, c.lat]);
        if (!xy) continue;
        projected.push({ ...c, x: xy[0], y: xy[1] });
      }
      const hudBoxes = [
        { x0: 0, y0: 0, x1: width, y1: width < 480 ? 54 : 38 },
        { x0: Math.max(0, width - 160), y0: Math.max(0, height - 56), x1: width, y1: height },
      ];
      const { placed } = selectAdaptiveLabels({
        projectedCandidates: projected,
        width,
        height,
        hudReservedBoxes: hudBoxes,
        zoom: state.zoom,
      });
      ctx.save();
      for (const item of placed) {
        if (item.kind === 'highlight') {
          ctx.beginPath();
          ctx.arc(item.x, item.y, 8, 0, Math.PI * 2);
          ctx.strokeStyle = '#FBBF24';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(item.x, item.y, 3.6, 0, Math.PI * 2);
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
        ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
        ctx.fillText(item.display, item.tx + 1, item.ty + 1);
        ctx.fillStyle = item.color;
        ctx.fillText(item.display, item.tx, item.ty);
      }
      ctx.restore();
    }

    ctx.restore();

    drawGpsInset(projection);

    // Keep bottom-left badges and disclosures strictly left of `.canvas-overlay-br` (+ / - / Home controls)
    const maxFootW = Math.max(96, width - 166);
    if (state.scalarField !== 'none' || state.showDipoleField || state.showAtmosphere) {
      ctx.save();
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      const tags = [];
      if (state.scalarField === 'egm96-geoid') tags.push('EGM96 n<=4 [L3]');
      else if (state.scalarField === 'somigliana-g') tags.push('SOMIGLIANA g [L1]');
      if (state.showDipoleField) tags.push('11° DIPOLE [L5]');
      if (state.showAtmosphere) tags.push('ATMOS [L5]');
      const badgeTxt = tags.join(' · ');
      const estW = Math.min(maxFootW - 8, (typeof ctx.measureText === 'function' ? ctx.measureText(badgeTxt).width : badgeTxt.length * 5.2));
      const padW = Math.min(maxFootW, estW + 12);
      ctx.fillStyle = 'rgba(8, 11, 16, 0.84)';
      roundRect(ctx, 8, height - 34, padW, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#FBBF24';
      drawFittedText(ctx, badgeTxt, 14, height - 23, Math.max(40, maxFootW - 12), 'left');
      ctx.restore();
    }

    // Clear visual vs geodetic distinction footer inside canvas (left-bounded away from zoom buttons)
    ctx.save();
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(159, 176, 196, 0.78)';
    drawFittedText(ctx, `Spherical preview · LOD:${activeLodTier.toUpperCase()} · WGS84`, 10, height - 8, maxFootW, 'left');
    ctx.restore();
  }

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startRot = null;
  let moved = 0;

  const onPointerDown = (e) => {
    if (suspended) return;
    stopGlide();
    dragging = true;
    moved = 0;
    startX = e.clientX;
    startY = e.clientY;
    startRot = [...state.rotation];
    canvas.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (suspended) return;
    if (dragging && startRot) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      moved = Math.hypot(dx, dy);
      const sensitivity = 0.35 / Math.max(0.6, state.zoom);
      state.rotation = [
        startRot[0] + dx * sensitivity,
        Math.max(-85, Math.min(85, startRot[1] - dy * sensitivity)),
        0,
      ];
      draw();
      return;
    }
    if (!dragging && currentProjection && typeof onHoverCoordinates === 'function') {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      onHoverCoordinates(invertProjectionPoint(currentProjection, state.mode, width, height, px, py));
    }
  };

  const onPointerUp = (e) => {
    if (suspended || !dragging) return;
    dragging = false;
    if (moved < 8 && currentProjection) {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      let best = null;
      let bestDist = 26;
      for (const entry of state.entries) {
        if (entry.kind === 'orbit' || entry.lat === null || entry.lon === null) continue;
        if (!isPointVisible(currentProjection, state.mode, entry.lon, entry.lat)) continue;
        const xy = currentProjection([entry.lon, entry.lat]);
        if (!xy) continue;
        const d = Math.hypot(xy[0] - px, xy[1] - py);
        if (d < bestDist) {
          bestDist = d;
          best = entry;
        }
      }
      let bestSat = null;
      let bestSatDist = 24;
      if (Array.isArray(state.orbitMarkers)) {
        for (const sat of state.orbitMarkers) {
          if (!Number.isFinite(sat.lon) || !Number.isFinite(sat.lat)) continue;
          if (!isPointVisible(currentProjection, state.mode, sat.lon, sat.lat)) continue;
          const sxy = currentProjection([sat.lon, sat.lat]);
          if (!sxy) continue;
          const d = Math.hypot(sxy[0] - px, sxy[1] - py);
          if (d < bestSatDist) {
            bestSatDist = d;
            bestSat = sat;
          }
        }
      }
      if (bestSat && typeof onSelectOrbit === 'function') {
        onSelectOrbit(bestSat);
      } else if (best && typeof onSelectEntry === 'function') {
        onSelectEntry(best);
      } else if (!best && typeof onTapCoordinates === 'function') {
        const coords = invertProjectionPoint(currentProjection, state.mode, width, height, px, py);
        if (coords) onTapCoordinates(coords);
      }
    }
  };

  const onPointerCancel = () => {
    dragging = false;
  };

  const onWheel = (e) => {
    if (suspended || !Number.isFinite(e.deltaY) || e.deltaY === 0) return;
    e.preventDefault?.();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    state.zoom = Math.max(0.75, Math.min(6, state.zoom * factor));
    draw();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    setSuspended(next) {
      suspended = Boolean(next);
    },
    resize,
    setState,
    setCountriesGeoJson,
    focusOn,
    replayPulse,
    stopPulse,
    zoomBy(mult) {
      state.zoom = Math.max(0.75, Math.min(6, state.zoom * mult));
      draw();
    },
    resetView() {
      state.zoom = 1;
      if (state.origin) {
        focusOn(state.origin.lon, state.origin.lat);
      } else {
        draw();
      }
    },
    destroy() {
      stopPulse();
      stopGlide();
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
}
