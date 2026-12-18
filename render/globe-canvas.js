/**
 * HiDPI HTML5 Canvas 2D renderer for RelativMap's Atlas workspace.
 * Idle FPS = 0; requestAnimationFrame runs ONLY while light-pulse animation is active.
 */

import {
  buildGeoCircle,
  buildTissotCircles,
  createProjection,
  invertProjectionPoint,
  isPointVisible,
} from './projections.js';

export function createGlobeRenderer(canvas, countriesGeoJson, { onSelectEntry, onTapCoordinates } = {}) {
  const ctx = canvas.getContext('2d');
  const d3 = globalThis.d3;
  const graticule = d3.geoGraticule10();
  const sphere = { type: 'Sphere' };
  const tissot = buildTissotCircles();

  let state = {
    mode: 'orthographic', // 'orthographic' | 'equalEarth' | 'mercator'
    rotation: [-86.18, -22.8, 0],
    zoom: 1,
    showTissot: false,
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
    activeOrbit: null, // { id, name, inclinationDeg, orbital_radius_m, elevation_m }
    pulseProgress: 0, // 0..1 relative to fiberDuration
    pulseRunning: false,
  };

  let width = 0;
  let height = 0;
  let dpr = 1;
  let currentProjection = null;
  let rafId = null;
  let pulseStartMs = 0;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    return true;
  }

  function stopPulse() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    state.pulseRunning = false;
  }

  function replayPulse() {
    stopPulse();
    if (prefersReducedMotion || state.layer !== 'light') {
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

  function focusOn(lon, lat) {
    state.rotation = [-lon, -lat, 0];
    draw();
  }

  function setState(patch) {
    state = { ...state, ...patch };
    draw();
  }

  function setCountriesGeoJson(nextGeoJson) {
    countriesGeoJson = nextGeoJson;
    draw();
  }

  function drawGpsInset(projection) {
    if (state.layer !== 'gps' || !state.origin) return;
    const insetSize = Math.min(118, width * 0.34);
    const pad = 10;
    const x0 = width - insetSize - pad;
    const y0 = pad;
    const cx = x0 + insetSize / 2;
    const cy = y0 + insetSize / 2;

    // Choose honest scale radius so ring stays visible from 1 day (11.56 km) to 30 days (347 km)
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

    // Scale rings
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, maxScaleKm * pxPerKm, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, (maxScaleKm / 2) * pxPerKm, 0, Math.PI * 2);
    ctx.stroke();

    // True-scale drift ring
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

    // Center dot
    ctx.fillStyle = '#E6EDF5';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Labels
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

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const projection = createProjection(state.mode, width, height, state.rotation, state.zoom);
    currentProjection = projection;
    const path = d3.geoPath(projection, ctx);

    // Clip Mercator vertically so poles stay neat
    ctx.save();
    if (state.mode === 'mercator') {
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
    }

    // Ocean / sphere backdrop
    ctx.beginPath();
    path(sphere);
    ctx.fillStyle = '#0D1726';
    ctx.fill();
    ctx.strokeStyle = '#2B3E57';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Graticule
    ctx.beginPath();
    path(graticule);
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.17)';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Countries
    ctx.beginPath();
    path(countriesGeoJson);
    ctx.fillStyle = '#182436';
    ctx.fill();
    ctx.strokeStyle = '#334B69';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Tissot's indicatrix (Projection Misconception Shield)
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

    // Optional Earth-to-Space Orbital Ground-Track Shell Overlay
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
    }

    // Layer: Light-cone wavefront + vacuum light vs fiber pulse + 10/20/30 ms isochrones
    if (state.layer === 'light' && state.origin && state.dest && state.arcPoints.length > 1) {
      for (const isoMs of [10, 20, 30]) {
        const deg = ((isoMs * 1e-3 * 299792458) / 6371000) * (180 / Math.PI);
        const isoCircle = buildGeoCircle(state.origin.lon, state.origin.lat, deg);
        ctx.beginPath();
        path(isoCircle);
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.20)';
        ctx.lineWidth = 0.85;
        ctx.setLineDash([2, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const tFiber = Math.max(1e-9, state.fiberDuration_s);
      const tLight = Math.max(1e-9, state.lightDuration_s);
      const lightFrac = Math.min(1, (state.pulseProgress * tFiber) / tLight);
      const fiberFrac = Math.min(1, state.pulseProgress);

      // Expanding circular wavefront around origin (angular radius = distance * lightFrac)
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

      // Draw pulse dots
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

    ctx.restore();

    // True-scale local inset for GPS drift layer
    drawGpsInset(projection);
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

  // Pointer drag + tap picking
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startRot = null;
  let moved = 0;

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = 0;
    startX = e.clientX;
    startY = e.clientY;
    startRot = [...state.rotation];
    canvas.setPointerCapture?.(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || !startRot) return;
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
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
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
      if (best && typeof onSelectEntry === 'function') {
        onSelectEntry(best);
      } else if (!best && typeof onTapCoordinates === 'function') {
        const coords = invertProjectionPoint(currentProjection, state.mode, width, height, px, py);
        if (coords) onTapCoordinates(coords);
      }
    }
  });

  canvas.addEventListener('pointercancel', () => {
    dragging = false;
  });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    setCountriesGeoJson,
    focusOn,
    replayPulse,
    stopPulse,
    zoomBy(mult) {
      state.zoom = Math.max(0.75, Math.min(5, state.zoom * mult));
      draw();
    },
    resetView() {
      state.zoom = 1;
      if (state.origin) {
        state.rotation = [-state.origin.lon, -state.origin.lat, 0];
      }
      draw();
    },
    destroy() {
      stopPulse();
      ro?.disconnect();
    },
  };
}
