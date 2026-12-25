/**
 * HiDPI Canvas 2D renderer for RelativMap 6.0 Doppler & Aberration Observatory.
 * Upper band: Continuous log-wavelength EM spectrum with exact ticks for:
 *   - 0 deg approaching (exp(-eta)*lambda0)
 *   - theta_emit = 90 deg (lambda0 / gamma — source sideways, BLUESHIFTED!)
 *   - lambda0 (rest emitter)
 *   - theta_obs = 90 deg (gamma * lambda0 — observer overhead, transverse REDSHIFT!)
 *   - 180 deg receding (exp(+eta)*lambda0)
 * Lower band: Polar aberration & headlight cone (1/gamma) with pointerId-guarded
 * drag on the emission angle handle (44 px hit zone or full-canvas when drag-locked).
 * Zero idle rAF loops.
 */

import { drawFittedText, drawSplitHeader } from './visual-engine.js';

function wavelengthToShort(nm) {
  if (nm >= 1e9) return `${(nm / 1e9).toExponential(1)}m`;
  if (nm >= 1e6) return `${(nm / 1e6).toFixed(1)}mm`;
  if (nm >= 10000) return `${(nm / 1000).toFixed(1)}µm`;
  if (nm < 0.01) return `${(nm * 1000).toExponential(1)}pm`;
  return `${nm >= 100 ? Math.round(nm) : nm.toFixed(1)}nm`;
}

export function createDopplerRenderer(canvas, { onAngleChange } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let activePointerId = null;
  let dragLocked = false;
  let pendingRaf = null;
  let dirty = false;

  let state = {
    eta: 0,
    beta: 0,
    gamma: 1,
    thetaEmitDeg: 90,
    observedAngleDeg: 90,
    dopplerFactor: 1,
    restWavelength_nm: 532,
    restColorHex: '#4BFF00',
    observedWavelength_nm: 532,
    observedColorHex: '#4BFF00',
    approachingWavelength_nm: 532,
    recedingWavelength_nm: 532,
    source90Wavelength_nm: 532,
    obs90Wavelength_nm: 532,
    headlightConeDeg: 90,
  };

  function getDpr() {
    return Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return false;
    const dpr = getDpr();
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
    scheduleDraw();
  }

  function setDragLocked(locked) {
    dragLocked = Boolean(locked);
  }

  function scheduleDraw() {
    if (dirty) return;
    dirty = true;
    if (typeof requestAnimationFrame === 'function') {
      pendingRaf = requestAnimationFrame(() => {
        pendingRaf = null;
        dirty = false;
        draw();
      });
    } else {
      dirty = false;
      draw();
    }
  }

  function getPolarGeom() {
    const cx = width * 0.5;
    const cy = Math.max(115, height - 30);
    const radius = Math.max(48, Math.min(width * 0.36, cy - 108));
    return { cx, cy, radius };
  }

  function angleToPt(cx, cy, r, deg) {
    const rad = (deg * Math.PI) / 180;
    return [cx + Math.cos(rad) * r, cy - Math.sin(rad) * r];
  }

  function drawSpectrumBand() {
    const padX = 16;
    const barW = Math.max(100, width - padX * 2);
    const barY = 34;
    const barH = 18;

    // Log wavelength domain: 1 nm (X-ray/UV) .. 1e5 nm (far IR) or expanded dynamically around shifted lines
    const loLog = Math.min(1.0, Math.log10(Math.max(1e-4, Math.min(state.approachingWavelength_nm, state.restWavelength_nm) * 0.5)));
    const hiLog = Math.max(4.0, Math.log10(Math.max(1e-2, Math.max(state.recedingWavelength_nm, state.restWavelength_nm) * 2.0)));
    const mapNm = (nm) => {
      const lg = Math.log10(Math.max(1e-12, nm));
      return padX + Math.max(0, Math.min(1, (lg - loLog) / Math.max(0.5, hiLog - loLog))) * barW;
    };

    // Painted continuous band approximation across EM spectrum
    const stops = 48;
    for (let i = 0; i < stops; i += 1) {
      const lg = loLog + ((i + 0.5) / stops) * (hiLog - loLog);
      const nm = Math.pow(10, lg);
      let col = '#6D28D9';
      if (nm < 0.01) col = '#E879F9';
      else if (nm < 10) col = '#6366F1';
      else if (nm < 380) col = '#8B5CF6';
      else if (nm < 450) col = '#3B82F6';
      else if (nm < 495) col = '#06B6D4';
      else if (nm < 560) col = '#22C55E';
      else if (nm < 595) col = '#EAB308';
      else if (nm < 640) col = '#F97316';
      else if (nm <= 750) col = '#EF4444';
      else if (nm <= 1e6) col = '#991B1B';
      else col = '#450A0A';
      const x0 = padX + (i / stops) * barW;
      const segW = barW / stops + 0.8;
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(x0, barY, segW, barH);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, barY, barW, barH);

    // Band text hints
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'left';
    ctx.fillText('← Shorter (UV/X/γ)', padX, barY - 4);
    ctx.textAlign = 'right';
    ctx.fillText('Longer (IR/Radio) →', padX + barW, barY - 4);

    // Reference ticks separating theta_emit=90 (blueshift) vs theta_obs=90 (redshift)
    const ticks = [
      { nm: state.source90Wavelength_nm, label: 'emit90°', col: '#38BDF8', above: false },
      { nm: state.restWavelength_nm, label: 'λ₀', col: '#E6EDF5', above: true },
      { nm: state.obs90Wavelength_nm, label: 'obs90°', col: '#F59E0B', above: false },
    ];
    for (const t of ticks) {
      const tx = mapNm(t.nm);
      ctx.strokeStyle = t.col;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(tx, barY - 2);
      ctx.lineTo(tx, barY + barH + 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = t.col;
      ctx.textAlign = 'center';
      ctx.font = '600 8px ui-monospace, monospace';
      ctx.fillText(t.label, Math.max(padX + 18, Math.min(padX + barW - 18, tx)), t.above ? barY + barH + 11 : barY + barH + 21);
    }

    // Active shifted observed marker
    const ox = mapNm(state.observedWavelength_nm);
    ctx.fillStyle = state.observedColorHex || '#2DD4BF';
    ctx.beginPath();
    ctx.arc(ox, barY + barH / 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#070B14';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = state.observedColorHex || '#2DD4BF';
    ctx.font = '700 9px ui-monospace, monospace';
    const oxClamped = Math.max(padX + 38, Math.min(padX + barW - 38, ox));
    ctx.fillText(`λ(θ)=${wavelengthToShort(state.observedWavelength_nm)}`, oxClamped, barY + barH + 33);
  }

  function drawPolarAberration() {
    const { cx, cy, radius } = getPolarGeom();
    const coneDeg = Math.max(0.5, Math.min(90, state.headlightConeDeg));
    const coneRad = (coneDeg * Math.PI) / 180;

    // Semicircle background rings
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.22)';
    ctx.lineWidth = 1;
    for (const frac of [0.5, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * frac, Math.PI, 0, false);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - radius - 10, cy);
    ctx.lineTo(cx + radius + 10, cy);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - radius - 8);
    ctx.stroke();

    // Forward headlight beaming cone (entire forward hemisphere squeezed into 1/gamma!)
    ctx.fillStyle = 'rgba(45, 212, 191, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, -coneRad, 0, false);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    const [hx, hy] = angleToPt(cx, cy, radius, coneDeg);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Source rest-frame emission ray (dashed gray, draggable handle)
    const [ex, ey] = angleToPt(cx, cy, radius, state.thetaEmitDeg);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);

    // Observed aberrated ray (Doppler-colored)
    const [ox, oy] = angleToPt(cx, cy, radius * 0.92, state.observedAngleDeg);
    ctx.strokeStyle = state.observedColorHex || '#2DD4BF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ox, oy);
    ctx.stroke();

    ctx.fillStyle = state.observedColorHex || '#2DD4BF';
    ctx.beginPath();
    ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Draggable handle on emission arc (theta_emit)
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#E6EDF5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Labels
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'left';
    ctx.fillText('0° Ahead', cx + radius + 4, cy + 12);
    ctx.fillStyle = '#F43F5E';
    ctx.textAlign = 'right';
    ctx.fillText('180° Rear', cx - radius - 4, cy + 12);
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'center';
    ctx.fillText('90° Side', cx, cy - radius - 10);

    const botAvail = Math.max(80, width - 26);
    const leftBotW = Math.min(115, botAvail * 0.34);
    const rightBotW = Math.max(80, botAvail - leftBotW - 8);
    ctx.fillStyle = '#2DD4BF';
    drawFittedText(ctx, `1/γ cone: ${coneDeg.toFixed(1)}°`, 12, height - 10, leftBotW, 'left');
    ctx.fillStyle = '#E6EDF5';
    drawFittedText(
      ctx,
      `θe=${Math.round(state.thetaEmitDeg)}°→θo=${state.observedAngleDeg.toFixed(1)}° · δ=${state.dopplerFactor >= 100 ? state.dopplerFactor.toExponential(1) : state.dopplerFactor.toFixed(2)}×`,
      width - 12,
      height - 10,
      rightBotW,
      'right',
    );
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    drawSplitHeader(
      ctx,
      `DOPPLER & ABERRATION · β=${state.beta.toFixed(3)}c · γ=${state.gamma >= 1000 ? state.gamma.toExponential(1) : state.gamma.toFixed(2)}`,
      dragLocked ? 'DRAG LOCKED' : 'Drag handle',
      width,
      16,
      { rightColor: '#7A8CA3' },
    );

    drawSpectrumBand();
    drawPolarAberration();
  }

  function updateFromPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { cx, cy } = getPolarGeom();
    const dx = px - cx;
    const dy = Math.max(0, cy - py);
    const deg = Math.max(0, Math.min(180, Math.round((Math.atan2(dy, dx) * 180) / Math.PI)));
    onAngleChange?.(deg);
  }

  function onPointerDown(e) {
    if (activePointerId !== null) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { cx, cy, radius } = getPolarGeom();
    const [ex, ey] = angleToPt(cx, cy, radius, state.thetaEmitDeg);
    const hitHandle = Math.hypot(px - ex, py - ey) <= 24; // ~48 px touch target diameter
    if (!dragLocked && !hitHandle) return;
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    updateFromPointer(e);
  }

  function onPointerMove(e) {
    if (e.pointerId !== activePointerId) return;
    updateFromPointer(e);
  }

  function onPointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    canvas.releasePointerCapture?.(e.pointerId);
    activePointerId = null;
  }

  canvas.addEventListener?.('pointerdown', onPointerDown);
  canvas.addEventListener?.('pointermove', onPointerMove);
  canvas.addEventListener?.('pointerup', onPointerUp);
  canvas.addEventListener?.('pointercancel', onPointerUp);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    setDragLocked,
    draw,
    destroy() {
      if (pendingRaf !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(pendingRaf);
        pendingRaf = null;
      }
      canvas.removeEventListener?.('pointerdown', onPointerDown);
      canvas.removeEventListener?.('pointermove', onPointerMove);
      canvas.removeEventListener?.('pointerup', onPointerUp);
      canvas.removeEventListener?.('pointercancel', onPointerUp);
      ro?.disconnect();
    },
  };
}
