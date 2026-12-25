/**
 * HiDPI Canvas 2D renderer for Earth-Sun-Mars ping & Shapiro conjunction geometry.
 * Idle FPS = 0; requestAnimationFrame runs ONLY during active ping animation.
 */

import { drawFittedText } from './visual-engine.js';

export function createSolarRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;
  let pingStartMs = 0;
  let pingDurationMs = 1800;

  let state = {
    mode: 'mars', // 'mars' | 'moon' | 'ladder'
    phaseDeg: 175,
    blackout: false,
    pingFrac: -1, // -1 idle, 0..1 round trip
    targetName: 'Voyager 1 (~165 AU)',
    targetDistLabel: '165.0 AU',
    roundTripLabel: '45.7 hr RT',
  };

  function isReducedMotion() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function stopPing() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function triggerPing(durationMs = 1800, onDone = null) {
    stopPing();
    if (isReducedMotion() || typeof requestAnimationFrame !== 'function') {
      state.pingFrac = 0.5;
      draw();
      if (onDone) onDone();
      return;
    }
    pingDurationMs = durationMs;
    pingStartMs = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - pingStartMs) / pingDurationMs);
      state.pingFrac = p;
      draw();
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        state.pingFrac = -1;
        draw();
        if (onDone) onDone();
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function setState(patch) {
    state = { ...state, ...patch };
    draw();
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height / 2 + 8;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.textAlign = 'left';

    if (state.mode === 'moon') {
      const rMoon = Math.min(width, height) * 0.34;
      ctx.fillStyle = '#9FB0C4';
      drawFittedText(ctx, 'EARTH-MOON PING · 384,400 km · 2.56s RT', 12, 16, Math.max(80, width - 24), 'left');

      ctx.strokeStyle = 'rgba(122, 140, 163, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rMoon, 0, Math.PI * 2);
      ctx.stroke();

      // Earth & Moon
      const ex = cx - rMoon * 0.78;
      const mx = cx + rMoon * 0.78;
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(ex, cy);
      ctx.lineTo(mx, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(ex, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.arc(mx, cy, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#E6EDF5';
      ctx.fillText('Earth', ex, cy + 26);
      ctx.fillText('Moon', mx, cy + 20);

      if (state.pingFrac >= 0) {
        const leg = state.pingFrac <= 0.5 ? state.pingFrac * 2 : 2 - state.pingFrac * 2;
        const px = ex + (mx - ex) * leg;
        ctx.fillStyle = state.pingFrac <= 0.5 ? '#2DD4BF' : '#F59E0B';
        ctx.beginPath();
        ctx.arc(px, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (state.mode === 'ladder') {
      const marginX = Math.max(54, width * 0.16);
      const ex = marginX;
      const tx = width - marginX;
      ctx.fillStyle = '#9FB0C4';
      drawFittedText(
        ctx,
        `RADIO LAG · ${String(state.targetName).split(' (')[0].toUpperCase()} (${state.targetDistLabel})`,
        12,
        16,
        Math.max(80, width - 24),
        'left',
      );

      // Signal track
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(ex, cy);
      ctx.lineTo(tx, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Earth and target nodes
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(ex, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(tx, cy, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#E6EDF5';
      ctx.fillText('Earth', ex, cy + 26);
      drawFittedText(ctx, String(state.targetName).split(' (')[0], tx, cy + 24, Math.max(50, marginX * 1.8), 'center');
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText(state.roundTripLabel, cx, cy - 22);

      if (state.pingFrac >= 0) {
        const leg = state.pingFrac <= 0.5 ? state.pingFrac * 2 : 2 - state.pingFrac * 2;
        const px = ex + (tx - ex) * leg;
        ctx.fillStyle = state.pingFrac <= 0.5 ? '#2DD4BF' : '#F59E0B';
        ctx.beginPath();
        ctx.arc(px, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        drawFittedText(ctx, state.pingFrac <= 0.5 ? 'Command ->' : '<- Telemetry Reply', cx, cy + 40, Math.max(80, width - 24), 'center');
      } else {
        ctx.fillStyle = '#7A8CA3';
        drawFittedText(ctx, 'Tap Send Ping to watch command + echo at c', cx, cy + 40, Math.max(80, width - 24), 'center');
      }
      return;
    }

    // Mars Shapiro conjunction view (simplified circular plane)
    const maxR = Math.min(width, height) * 0.37;
    const rMarsPx = maxR;
    const rEarthPx = maxR / 1.524;
    const phi = (state.phaseDeg * Math.PI) / 180;

    const ex = cx + rEarthPx;
    const ey = cy;
    const mx = cx + rMarsPx * Math.cos(phi);
    const my = cy - rMarsPx * Math.sin(phi);

    ctx.fillStyle = '#9FB0C4';
    drawFittedText(ctx, `EARTH-SUN-MARS · PHASE ${state.phaseDeg.toFixed(1)}° · COPLANAR`, 12, 16, Math.max(80, width - 24), 'left');

    // Orbits
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, rEarthPx, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(244, 63, 94, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, rMarsPx, 0, Math.PI * 2);
    ctx.stroke();

    // Signal ray
    ctx.strokeStyle = state.blackout ? '#F43F5E' : 'rgba(45, 212, 191, 0.72)';
    ctx.lineWidth = state.blackout ? 2 : 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sun (drawn slightly larger for legibility, labeled)
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();

    // Earth & Mars
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(ex, ey, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(mx, my, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#F59E0B';
    ctx.fillText('Sun', cx, cy + 22);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('Earth', ex, ey + 17);
    ctx.fillStyle = '#F43F5E';
    ctx.fillText('Mars', mx, my - 10);

    if (state.pingFrac >= 0) {
      const leg = state.pingFrac <= 0.5 ? state.pingFrac * 2 : 2 - state.pingFrac * 2;
      const px = ex + (mx - ex) * leg;
      const py = ey + (my - ey) * leg;
      ctx.fillStyle = state.pingFrac <= 0.5 ? '#2DD4BF' : '#F59E0B';
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    triggerPing,
    stopPing,
    destroy() {
      stopPing();
      ro?.disconnect();
    },
  };
}
