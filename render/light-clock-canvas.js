/**
 * HiDPI Canvas 2D renderer for RelativMap 6.0 Velocity Light Clock Lab.
 * Dual synchronized mirror-tube visualization:
 *  - Rest frame (proper time tau): vertical photon bounce, 2L per round-trip.
 *  - Moving frame (coordinate time t): diagonal sawtooth path, 2*gamma*L per round-trip.
 * Zero idle animation: requestAnimationFrame runs strictly during explicit start().
 * Photon speed is held strictly identical in both panes; mirror speed = beta * photonSpeed.
 */

export function createLightClockRenderer(canvas, { onTick, onStop } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;
  let running = false;
  let lastFrameMs = 0;

  let state = {
    beta: 0.6,
    gamma: 1.25,
    eta: Math.atanh(0.6),
    height_m: 1,
    tau0_s: 2 / 299792458,
    coordTick_s: (2 * 1.25) / 299792458,
    diagLeg_m: 1.25,
    mirrorShift_m: 1.5,
    perspective: 'lab-watches-ship', // 'lab-watches-ship' | 'ship-watches-lab'
    elapsedCoordTicks: 0, // continuous coordinate-time units (1.0 = one moving round-trip)
    visualScaleNote: 'Light slowed visually',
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
    draw();
  }

  function notifyTick() {
    const restTicks = state.elapsedCoordTicks * state.gamma; // straight-frame proper ticks elapsed
    const movingTicks = state.elapsedCoordTicks; // moving clock ticks elapsed (slower by 1/gamma)
    onTick?.({
      restTicks,
      movingTicks,
      restTime_s: restTicks * state.tau0_s,
      movingTime_s: movingTicks * state.tau0_s,
    });
  }

  function stopLoop(emitStop = true) {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
    const wasRunning = running;
    running = false;
    if (wasRunning && emitStop) onStop?.();
  }

  function start() {
    if (running) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      stepOneTick();
      onStop?.();
      return;
    }
    running = true;
    lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!running) return;
      const cur = typeof now === 'number' ? now : Date.now();
      const dtSec = Math.min(0.05, Math.max(0, (cur - lastFrameMs) / 1000));
      lastFrameMs = cur;
      // 1 rest-frame round-trip takes ~1.6 s visually; moving clock takes gamma * 1.6 s
      const restRate = dtSec / 1.6;
      state.elapsedCoordTicks += restRate / Math.max(1, state.gamma);
      draw();
      notifyTick();
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function pause() {
    stopLoop(true);
  }

  function stepOneTick() {
    stopLoop(true);
    state.elapsedCoordTicks = Math.floor(state.elapsedCoordTicks + 1e-9) + 1;
    draw();
    notifyTick();
  }

  function reset() {
    stopLoop(true);
    state.elapsedCoordTicks = 0;
    draw();
    notifyTick();
  }

  function isRunning() {
    return running;
  }

  // Exact triangle-wave bounce position in [0, 1] for continuous phase u
  function bounceFrac(u) {
    const f = ((u % 1) + 1) % 1;
    return f < 0.5 ? f * 2 : (1 - f) * 2;
  }

  function drawMirrorTube(cx, topY, botY, mirrorW, photonY, accent, label) {
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - mirrorW / 2, topY);
    ctx.lineTo(cx + mirrorW / 2, topY);
    ctx.moveTo(cx - mirrorW / 2, botY);
    ctx.lineTo(cx + mirrorW / 2, botY);
    ctx.stroke();

    // Subtle struts
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(cx - mirrorW / 2 + 4, topY);
    ctx.lineTo(cx - mirrorW / 2 + 4, botY);
    ctx.moveTo(cx + mirrorW / 2 - 4, topY);
    ctx.lineTo(cx + mirrorW / 2 - 4, botY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Photon
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, photonY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#070B14';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (label) {
      ctx.font = '600 9px ui-monospace, monospace';
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, botY + 14);
    }
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const beta = Math.max(0, Math.min(0.999999, state.beta));
    const gamma = Math.max(1, state.gamma);
    const stacked = width < 430;
    const isShipWatchesLab = state.perspective === 'ship-watches-lab';
    const restLabel = isShipWatchesLab ? 'SHIP REST CLOCK (τ)' : 'LAB REST CLOCK (τ)';
    const movingLabel = isShipWatchesLab ? 'LAB CLOCK SEEN BY SHIP (t)' : 'SHIP CLOCK SEEN BY LAB (t)';

    // Header
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`LIGHT CLOCK LAB  ·  β = ${beta.toFixed(4)}c  ·  γ = ${gamma >= 1000 ? gamma.toExponential(2) : gamma.toFixed(3)}`, 12, 16);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#F59E0B';
    ctx.fillText('EDUCATIONAL_VISUAL · slowed c', width - 12, 16);

    const restPhase = state.elapsedCoordTicks * gamma; // proper ticks in observer frame
    const movPhase = state.elapsedCoordTicks; // moving clock ticks

    const restXRegion = stacked ? { x: 14, w: width - 28, top: 30, h: (height - 62) * 0.43 }
      : { x: 14, w: width * 0.34, top: 34, h: height - 62 };
    const movRegion = stacked ? { x: 14, w: width - 28, top: restXRegion.top + restXRegion.h + 18, h: (height - 62) * 0.50 }
      : { x: restXRegion.x + restXRegion.w + 18, w: width - (restXRegion.x + restXRegion.w + 32), top: 34, h: height - 62 };

    // Pane dividers / matte backing
    ctx.fillStyle = 'rgba(12, 17, 25, 0.55)';
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.25)';
    ctx.lineWidth = 1;
    ctx.fillRect(restXRegion.x, restXRegion.top, restXRegion.w, restXRegion.h);
    ctx.strokeRect(restXRegion.x, restXRegion.top, restXRegion.w, restXRegion.h);
    ctx.fillRect(movRegion.x, movRegion.top, movRegion.w, movRegion.h);
    ctx.strokeRect(movRegion.x, movRegion.top, movRegion.w, movRegion.h);

    // 1. Rest Clock (vertical bounce)
    const rTop = restXRegion.top + 22;
    const rBot = restXRegion.top + restXRegion.h - 24;
    const rSpan = Math.max(24, rBot - rTop);
    const rCx = restXRegion.x + restXRegion.w / 2;
    const rFrac = bounceFrac(restPhase);
    const rPhotonY = rBot - rFrac * rSpan;

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#2DD4BF';
    ctx.textAlign = 'left';
    ctx.fillText(restLabel, restXRegion.x + 8, restXRegion.top + 13);

    // Vertical beam line
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rCx, rTop);
    ctx.lineTo(rCx, rBot);
    ctx.stroke();

    drawMirrorTube(rCx, rTop, rBot, Math.min(46, restXRegion.w * 0.45), rPhotonY, '#2DD4BF', `ticks: ${Math.floor(restPhase)} · path: 2L`);

    // 2. Moving Clock (diagonal sawtooth path with exact slope matching beta)
    const mTop = movRegion.top + 22;
    const mBot = movRegion.top + movRegion.h - 24;
    const mSpan = Math.max(24, mBot - mTop);
    const usableW = Math.max(60, movRegion.w - 48);
    // Display one full round-trip wrapped smoothly inside movRegion
    // True geometric ratio: horizontal advance per half-tick = beta * gamma * L = sinh(eta) * L.
    // Clamp displayed horizontal span gently at extreme gamma so diagonal fits comfortably, noting scale.
    const rawRatio = beta * gamma; // dx_half / L = sinh(eta)
    const maxDisplayHalf = usableW * 0.44;
    const visualHalfRatio = Math.min(rawRatio, 2.2);
    const isClamped = rawRatio > 2.2;
    const xStart = movRegion.x + movRegion.w / 2 - Math.min(maxDisplayHalf, visualHalfRatio * mSpan * 0.55);
    const halfStepPx = Math.min(maxDisplayHalf, visualHalfRatio * mSpan * 0.55);
    const cycleFrac = ((movPhase % 1) + 1) % 1;
    const mFrac = bounceFrac(cycleFrac);
    const mPhotonX = xStart + cycleFrac * (2 * halfStepPx);
    const mPhotonY = mBot - mFrac * mSpan;

    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'left';
    ctx.fillText(movingLabel, movRegion.x + 8, movRegion.top + 13);

    // Sawtooth dashed guide path
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(xStart, mBot);
    ctx.lineTo(xStart + halfStepPx, mTop);
    ctx.lineTo(xStart + 2 * halfStepPx, mBot);
    ctx.stroke();
    ctx.setLineDash([]);

    // Active traced diagonal segment
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(xStart, mBot);
    if (cycleFrac <= 0.5) {
      ctx.lineTo(mPhotonX, mPhotonY);
    } else {
      ctx.lineTo(xStart + halfStepPx, mTop);
      ctx.lineTo(mPhotonX, mPhotonY);
    }
    ctx.stroke();

    // Pythagorean right-triangle overlay (L, v*dt/2, c*dt/2)
    if (beta > 0.02 && halfStepPx > 14) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(xStart, mBot);
      ctx.lineTo(xStart + halfStepPx, mBot);
      ctx.lineTo(xStart + halfStepPx, mTop);
      ctx.stroke();
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.fillStyle = '#F59E0B';
      ctx.textAlign = 'center';
      ctx.fillText('v·Δt/2', xStart + halfStepPx / 2, mBot - 4);
      ctx.textAlign = 'left';
      ctx.fillText('L', xStart + halfStepPx + 3, (mTop + mBot) / 2 + 3);
    }

    drawMirrorTube(
      mPhotonX,
      mTop,
      mBot,
      Math.min(38, usableW * 0.28),
      mPhotonY,
      '#38BDF8',
      `ticks: ${Math.floor(movPhase)} · path: 2γL${isClamped ? ' (x capped)' : ''}`,
    );

    // Bottom formula strip
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'center';
    ctx.fillText(
      `Δt = γ·Δτ₀ = ${gamma >= 1000 ? gamma.toExponential(2) : gamma.toFixed(4)} × Δτ₀   |   (cΔt/2)² − (vΔt/2)² = L²`,
      width / 2,
      height - 8,
    );
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    start,
    pause,
    stepOneTick,
    reset,
    isRunning,
    draw,
    destroy() {
      stopLoop(false);
      ro?.disconnect();
    },
  };
}
