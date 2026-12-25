/**
 * HiDPI Canvas 2D renderer for RelativMap's Andromeda Paradox Simultaneity Sweeper.
 * Visualizes how walking slowly (v in [-10, +10] m/s) tilts an observer's plane
 * of simultaneous "now" (t = v * x / c^2) by multiple Earth days across 2.537 Mly.
 *
 * Horizontal distance is log-compressed and the tilt angle is visually scaled so
 * cosmic distance stations remain readable; the plotted day shifts are exact SR.
 */

import { drawFittedText } from './visual-engine.js';

export function createAndromedaRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let state = {
    walkSpeed_ms: 1.4,
    andromedaShift_days: 4.3273,
    oppositeGap_days: 8.6546,
  };

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return false;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    return true;
  }

  function setState(patch) {
    state = { ...state, ...patch };
    draw();
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const padL = 26;
    const padR = 48;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(120, width - padL - padR);
    const ph = Math.max(90, height - padT - padB);
    const midY = padT + ph / 2;
    const maxDays = 35;

    const stations = [
      { label: 'Earth', frac: 0.0, color: '#E6EDF5' },
      { label: 'Moon', frac: 0.16, color: '#7A8CA3' },
      { label: 'Sun', frac: 0.34, color: '#F59E0B' },
      { label: 'Proxima', frac: 0.56, color: '#38BDF8' },
      { label: 'Sgr A*', frac: 0.77, color: '#F43F5E' },
      { label: 'Andromeda', frac: 1.0, color: '#2DD4BF' },
    ];

    const mapX = (frac) => padL + frac * pw;
    const mapY = (days) => midY - (Math.max(-maxDays, Math.min(maxDays, days)) / maxDays) * (ph * 0.44);

    // Header
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    drawFittedText(ctx, 'SIMULTANEITY SLICE ("NOW") · ANDROMEDA PARADOX', 12, 17, Math.max(80, width - 24), 'left');

    // Station vertical guide lines
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.16)';
    ctx.lineWidth = 0.8;
    for (const s of stations) {
      const x = mapX(s.frac);
      ctx.beginPath();
      ctx.moveTo(x, padT + 4);
      ctx.lineTo(x, padT + ph - 6);
      ctx.stroke();
    }

    // Rest observer horizontal "Now" line (t = 0)
    ctx.strokeStyle = '#7A8CA3';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(mapX(0), midY);
    ctx.lineTo(mapX(1), midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Opposite walker (-v) dashed slice for contrast
    const v = state.walkSpeed_ms;
    const shiftDays = state.andromedaShift_days;
    if (Math.abs(v) >= 0.05) {
      const oppY = mapY(-shiftDays);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(mapX(0), midY);
      ctx.lineTo(mapX(1), oppY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Vertical conflict bracket at Andromeda
      const ax = mapX(1);
      const yA = mapY(shiftDays);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax + 6, yA);
      ctx.lineTo(ax + 6, oppY);
      ctx.stroke();
    }

    // Active walker (+v) solid simultaneity slice (EXACT shift at Andromeda; linear interpolation in display x)
    const activeColor = v > 0.02 ? '#2DD4BF' : v < -0.02 ? '#F59E0B' : '#E6EDF5';
    const endY = mapY(shiftDays);
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(mapX(0), midY);
    ctx.lineTo(mapX(1), endY);
    ctx.stroke();

    // Intersection marker at Andromeda
    ctx.fillStyle = activeColor;
    ctx.beginPath();
    ctx.arc(mapX(1), endY, 5, 0, Math.PI * 2);
    ctx.fill();

    // Observer dot on Earth
    ctx.fillStyle = '#E6EDF5';
    ctx.beginPath();
    ctx.arc(mapX(0), midY, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Time ticks at right edge (Andromeda)
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText(`+${maxDays}d`, mapX(1) + 9, mapY(maxDays) + 3);
    ctx.fillText('0d', mapX(1) + 9, midY + 3);
    ctx.fillText(`-${maxDays}d`, mapX(1) + 9, mapY(-maxDays) + 3);

    // Station labels along bottom
    ctx.textAlign = 'center';
    for (const s of stations) {
      ctx.fillStyle = s.color;
      ctx.fillText(s.label, mapX(s.frac), padT + ph + 10);
    }

    // Direction + visual scaling legend
    const botUsable = Math.max(80, width - 24);
    ctx.fillStyle = activeColor;
    const dirTxt =
      Math.abs(v) < 0.05
        ? 'Rest frame (0 shift)'
        : `${v >= 0 ? 'Toward' : 'Away'} ${Math.abs(v).toFixed(1)} m/s -> ${shiftDays >= 0 ? '+' : ''}${shiftDays.toFixed(2)}d`;
    drawFittedText(ctx, dirTxt, 12, height - 8, Math.floor(botUsable * 0.56), 'left');

    ctx.fillStyle = '#94A3B8';
    drawFittedText(ctx, 'Visual angle scaled (log x)', width - 10, height - 8, Math.floor(botUsable * 0.42), 'right');
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    destroy() {
      ro?.disconnect();
    },
  };
}
