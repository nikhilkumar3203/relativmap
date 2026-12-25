import {
  createOrbitCameraController,
  createUnifiedPointerController,
  drawFittedText,
  drawSplitHeader,
  projectPoint3D,
} from './visual-engine.js';

/**
 * HiDPI Canvas 2D renderer for RelativMap Transit Voyages.
 * Pure Canvas 2D (zero WebGL, bare-Node DPR & rAF safe, zero idle rAF).
 *  - 'track':    Dual-Frame Journey Track (Earth Frame (x, t) vs Ship Frame (L', tau)).
 *  - 'corridor': Orbitable 3D Spacecraft Flight Corridor (camera decoupled from relativistic propulsion).
 *  - 'profile':  Analytical relativistic velocity beta(frac) & Lorentz gamma(frac) curve.
 */

export function createVoyageRenderer(canvas, { formatDuration, formatDistance, distOpts, onScrub } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;

  const corridorCamera = createOrbitCameraController({
    lonDeg: -16,
    latDeg: 14,
    zoom: 1.0,
    minZoom: 0.7,
    maxZoom: 2.6,
    baseDistance: 3.9,
    fovDeg: 42,
  });

  let state = {
    viewMode: 'track', // 'track' | 'corridor' | 'profile'
    trajectory: null, // ScienceResult.value from journeys.sampleJourneyTrajectory
    destName: 'Proxima Centauri',
    progress: 0, // 0..1 along sampled trajectory axis
  };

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

  function setState(patch) {
    state = { ...state, ...patch };
    draw();
  }

  function stopAnim() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function startAnim(onTick, onDone, durationMs = 6000) {
    if (typeof requestAnimationFrame !== 'function') return false;
    stopAnim();
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / durationMs);
      onTick?.(p);
      if (p < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
        onDone?.();
      }
    };
    rafId = requestAnimationFrame(step);
    return true;
  }

  function interpolateSample(traj, frac) {
    const pts = traj?.samples;
    if (!Array.isArray(pts) || pts.length === 0) return null;
    const p = Math.max(0, Math.min(1, frac));
    if (p <= 0) return pts[0];
    if (p >= 1) return pts[pts.length - 1];
    const idx = p * (pts.length - 1);
    const i0 = Math.floor(idx);
    const i1 = Math.min(pts.length - 1, i0 + 1);
    const t = idx - i0;
    const a = pts[i0];
    const b = pts[i1];
    return {
      frac: p,
      x_m: a.x_m + (b.x_m - a.x_m) * t,
      t_s: a.t_s + (b.t_s - a.t_s) * t,
      tau_s: a.tau_s + (b.tau_s - a.tau_s) * t,
      beta: a.beta + (b.beta - a.beta) * t,
      oneMinusBeta: a.oneMinusBeta + (b.oneMinusBeta - a.oneMinusBeta) * t,
      gamma: a.gamma + (b.gamma - a.gamma) * t,
      phase: t < 0.5 ? a.phase : b.phase,
    };
  }

  function fmtDur(s) {
    return typeof formatDuration === 'function' ? formatDuration(s) : `${(s / 31557600).toFixed(2)} yr`;
  }

  function fmtDist(m) {
    return typeof formatDistance === 'function' ? formatDistance(m, distOpts) : `${(m / 9.4607e15).toFixed(2)} ly`;
  }

  function drawShipMarker(x, y, phase, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + 9, y);
    ctx.lineTo(x - 6, y - 5);
    ctx.lineTo(x - 3, y);
    ctx.lineTo(x - 6, y + 5);
    ctx.closePath();
    ctx.fill();

    // Illustrative thrust plume aligned with accel/decel phase
    if (phase === 'accel') {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 3);
      ctx.lineTo(x - 14, y);
      ctx.lineTo(x - 5, y + 3);
      ctx.closePath();
      ctx.fill();
    } else if (phase === 'decel') {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.beginPath();
      ctx.moveTo(x + 9, y - 3);
      ctx.lineTo(x + 17, y);
      ctx.lineTo(x + 9, y + 3);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawTrack(traj, cur) {
    const D = Math.max(1, traj.distance_m);
    const padX = 28;
    const trackW = Math.max(80, width - padX * 2);
    const isCosmic = D >= 9.4607304725808e21; // >= 1 Mly
    const xFrac = Math.max(0, Math.min(1, cur.x_m / D));

    const cleanDest = String(state.destName || 'Target').split(' (')[0].toUpperCase();
    drawSplitHeader(
      ctx,
      `DUAL-FRAME TRACK · ${cleanDest} · ${cur.phase.toUpperCase()}`,
      isCosmic ? 'FLAT SR LIMIT (omits H₀)' : '',
      width,
      15,
      { rightColor: '#F59E0B', leftFont: '600 9.5px ui-monospace, monospace', rightFont: '700 8px ui-monospace, monospace' },
    );

    // Upper lane: Earth Frame (fixed rest distance D)
    const yEarth = height * 0.34;
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = '#38BDF8';
    drawFittedText(ctx, `EARTH FRAME (x, t) · D=${fmtDist(D)} · t=${fmtDur(cur.t_s)}`, padX, yEarth - 16, Math.max(80, width - padX - 10), 'left');

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, yEarth);
    ctx.lineTo(padX + trackW, yEarth);
    ctx.stroke();

    // Departure & destination nodes
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(padX, yEarth, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(padX + trackW, yEarth, 5, 0, Math.PI * 2);
    ctx.fill();

    drawShipMarker(padX + xFrac * trackW, yEarth, cur.phase, '#38BDF8');

    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'left';
    ctx.fillText('Earth (0)', padX, yEarth + 17);
    ctx.textAlign = 'right';
    ctx.fillText(`Dest (${fmtDist(D)})`, padX + trackW, yEarth + 17);

    // Lower lane: Ship Frame (Lorentz-contracted separation D / gamma)
    const yShip = height * 0.68;
    const gammaSafe = Math.max(1, cur.gamma || 1);
    const contracted_m = D / gammaSafe;
    // Clamp visual min length so endpoints stay readable at gamma ~ 1e6
    const rawFrac = 1 / gammaSafe;
    const visFrac = Math.max(0.08, Math.min(1, rawFrac));
    const shipBarW = trackW * visFrac;
    const shipStartX = padX + (trackW - shipBarW) * 0.5;
    const shipEndX = shipStartX + shipBarW;
    const destPosInShip = shipEndX - xFrac * shipBarW;

    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = '#2DD4BF';
    drawFittedText(
      ctx,
      `SHIP FRAME (L', τ) · L'=D/γ=${fmtDist(contracted_m)} · τ=${fmtDur(cur.tau_s)}`,
      padX,
      yShip - 16,
      Math.max(80, width - padX - 10),
      'left',
    );

    ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(shipStartX, yShip);
    ctx.lineTo(shipEndX, yShip);
    ctx.stroke();

    // Ship fixed at left end of contracted span; destination rushes inward
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(destPosInShip, yShip, 5, 0, Math.PI * 2);
    ctx.fill();
    drawShipMarker(shipStartX, yShip, cur.phase, '#2DD4BF');

    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillStyle = rawFrac < 0.08 ? '#F59E0B' : '#94A3B8';
    drawFittedText(
      ctx,
      rawFrac < 0.08
        ? `Visual bar >=8% (true L'/D = 1/${gammaSafe >= 1e4 ? gammaSafe.toExponential(1) : gammaSafe.toFixed(1)})`
        : `Instantaneous Lorentz contraction γ = ${gammaSafe.toFixed(3)}`,
      width * 0.5,
      yShip + 18,
      Math.max(80, width - 16),
      'center',
    );

    // Explicit time-compression disclosure
    const ratePerSec = traj.coordTime_s / 6.0;
    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 8px ui-monospace, monospace';
    drawFittedText(
      ctx,
      `VISUAL PLAYBACK ≠ PHYSICAL SPEED · Time-compressed (~${fmtDur(ratePerSec)} / s) · Flat SR`,
      width * 0.5,
      height - 8,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawProfile(traj, cur) {
    const pts = traj.samples ?? [];
    const padL = 44;
    const padR = 54;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    drawFittedText(
      ctx,
      `VELOCITY β & LORENTZ γ (${traj.axis === 'proper' ? 'vs Ship Proper τ' : 'vs Earth Coord t'})`,
      12,
      16,
      Math.max(80, width - 24),
      'left',
    );

    const maxBetaAxis = 1.05;
    const maxGamma = Math.max(1.5, ...pts.map((p) => p.gamma || 1));
    const logG = maxGamma > 20;
    const gMin = logG ? Math.log10(1) : 1;
    const gMax = logG ? Math.log10(maxGamma) : maxGamma;
    const mapX = (f) => padL + f * pw;
    const mapB = (b) => padT + (1 - Math.min(maxBetaAxis, b) / maxBetaAxis) * ph;
    const mapG = (g) => {
      const val = logG ? Math.log10(Math.max(1, g)) : g;
      return padT + (1 - (val - gMin) / Math.max(1e-6, gMax - gMin)) * ph;
    };

    // Phase shading
    for (let i = 0; i < pts.length - 1; i += 1) {
      const x0 = mapX(pts[i].frac);
      const x1 = mapX(pts[i + 1].frac);
      const phName = pts[i].phase;
      ctx.fillStyle = phName === 'accel'
        ? 'rgba(245, 158, 11, 0.08)'
        : phName === 'decel'
          ? 'rgba(244, 63, 94, 0.08)'
          : 'rgba(45, 212, 191, 0.06)';
      ctx.fillRect(x0, padT, Math.max(1, x1 - x0), ph);
    }

    // c = 1.0 asymptote line
    const yC = mapB(1.0);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, yC);
    ctx.lineTo(padL + pw, yC);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#FDA4AF';
    ctx.font = '700 8px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('1.0c limit', padL + pw - 2, yC - 3);

    // Axes
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    // beta curve
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(mapX(p.frac), mapB(p.beta));
      else ctx.lineTo(mapX(p.frac), mapB(p.beta));
    });
    ctx.stroke();

    // gamma curve
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 2]);
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(mapX(p.frac), mapG(p.gamma));
      else ctx.lineTo(mapX(p.frac), mapG(p.gamma));
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Active progress marker
    const cx = mapX(cur.frac);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + ph);
    ctx.stroke();

    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(cx, mapB(cur.beta), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(cx, mapG(cur.gamma), 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Ticks
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('1.0c', padL - 4, mapB(1.0) + 3);
    ctx.fillText('0.5c', padL - 4, mapB(0.5) + 3);
    ctx.fillText('0', padL - 4, mapB(0) + 3);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F59E0B';
    drawFittedText(
      ctx,
      maxGamma >= 1e3 ? `γ=${maxGamma.toExponential(1)}` : `γ=${maxGamma.toFixed(1)}`,
      padL + pw + 3,
      padT + 8,
      Math.max(24, width - (padL + pw + 5)),
      'left',
    );
    ctx.fillText('γ=1', padL + pw + 3, padT + ph);

    ctx.fillStyle = '#7A8CA3';
    drawFittedText(
      ctx,
      `${logG ? 'Log10(γ) axis · ' : ''}Massive ship approaches c asymptotically`,
      width * 0.5,
      height - 8,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawCorridor3D(traj, cur) {
    const D = Math.max(1, traj.distance_m);
    const xFrac = Math.max(0, Math.min(1, cur.x_m / D));
    const gammaSafe = Math.max(1, cur.gamma || 1);
    const betaSafe = Math.max(0, Math.min(0.999999, cur.beta || 0));
    const visContract = Math.max(0.16, Math.min(1, 1 / gammaSafe));

    const basis = corridorCamera.getBasis();
    const fovDeg = corridorCamera.getState().fovDeg;
    const proj = (v) => projectPoint3D(v, { basis, width, height, fovDeg, panX: 0, panY: 4 });
    const halfSpan = 1.25;

    const cleanDest3d = String(state.destName || 'Target').split(' (')[0].toUpperCase();
    drawSplitHeader(
      ctx,
      `3D FLIGHT CORRIDOR · ${cleanDest3d} · γ=${gammaSafe >= 1e3 ? gammaSafe.toExponential(1) : gammaSafe.toFixed(2)}`,
      'Drag 3D · Pinch',
      width,
      15,
    );

    // 3D Lorentz-contracted corridor frame rings along Earth->Target X axis
    const ringCount = 7;
    const ringR = 0.28;
    for (let k = 0; k < ringCount; k += 1) {
      const f = -1 + (2 * k) / (ringCount - 1);
      const rx = f * halfSpan * visContract;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      let started = false;
      for (let a = 0; a <= 16; a += 1) {
        const th = (a / 16) * Math.PI * 2;
        const p = proj([rx, ringR * Math.cos(th), ringR * Math.sin(th)]);
        if (!p) continue;
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Relativistic aberration starfield streaks (intensity scales with beta, clamped visually)
    const streakLen = 0.04 + betaSafe * 0.22;
    for (let i = 0; i < 18; i += 1) {
      const sx = -1.1 + ((i * 37) % 19) * 0.12;
      const ang = i * 1.9;
      const sr = 0.42 + ((i * 13) % 7) * 0.06;
      const sy = Math.cos(ang) * sr;
      const sz = Math.sin(ang) * sr;
      const pHead = proj([sx - streakLen, sy, sz]);
      const pTail = proj([sx + streakLen, sy, sz]);
      if (!pHead || !pTail) continue;
      ctx.strokeStyle = betaSafe > 0.35 ? 'rgba(56, 189, 248, 0.42)' : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pHead.x, pHead.y);
      ctx.lineTo(pTail.x, pTail.y);
      ctx.stroke();
    }

    // Earth <-> Target axis spine
    const pEarth = proj([-halfSpan, 0, 0]);
    const pDest = proj([halfSpan, 0, 0]);
    if (pEarth && pDest) {
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(pEarth.x, pEarth.y);
      ctx.lineTo(pDest.x, pDest.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(pEarth.x, pEarth.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(pDest.x, pDest.y, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.fillStyle = '#2DD4BF';
      ctx.textAlign = 'center';
      ctx.fillText('Earth', pEarth.x, pEarth.y + 15);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText(String(state.destName).split(' ')[0], pDest.x, pDest.y + 15);
    }

    // Ship position in corridor + thrust/brake plume aligned with motion direction
    const shipX = (-1 + 2 * xFrac) * halfSpan;
    const pShip = proj([shipX, 0, 0]);
    const pAhead = proj([shipX + 0.16, 0, 0]);
    const pBehind = proj([shipX - 0.18, 0, 0]);
    if (pShip) {
      if (cur.phase === 'accel' && pBehind) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.88)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pShip.x, pShip.y);
        ctx.lineTo(pBehind.x, pBehind.y);
        ctx.stroke();
      } else if (cur.phase === 'decel' && pAhead) {
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.88)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pShip.x, pShip.y);
        ctx.lineTo(pAhead.x, pAhead.y);
        ctx.stroke();
      }
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(pShip.x, pShip.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 8.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`t=${fmtDur(cur.t_s)} · τ=${fmtDur(cur.tau_s)}`, pShip.x, pShip.y - 11);
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 8px ui-monospace, monospace';
    drawFittedText(
      ctx,
      `VISUAL CAMERA ≠ SPACECRAFT PROPULSION · VISUAL PLAYBACK ≠ PHYSICAL SPEED · β=${betaSafe.toFixed(4)}c · Flat SR`,
      width * 0.5,
      height - 8,
      Math.max(80, width - 16),
      'center',
    );
  }

  function mapFracFromClientX(clientX) {
    const rect = canvas.getBoundingClientRect?.();
    if (!rect || width < 40) return null;
    const px = clientX - rect.left;
    const frac = state.viewMode === 'profile'
      ? (px - 44) / Math.max(40, width - 84)
      : (px - 28) / Math.max(40, width - 56);
    if (frac < -0.05 || frac > 1.05) return null;
    return Math.max(0, Math.min(1, frac));
  }

  const voyagePtrCtrl = createUnifiedPointerController(canvas, {
    tapSlopPx: 10,
    dragSlopPx: 4,
    capturePointer: false,
    onTap({ clientX }) {
      if (state.viewMode === 'corridor' || typeof onScrub !== 'function') return;
      const frac = mapFracFromClientX(clientX);
      if (frac !== null) onScrub(frac);
    },
    onDrag({ dx, dy, clientX }) {
      if (state.viewMode === 'corridor') {
        corridorCamera.orbitBy(-dx * 0.45, dy * 0.45);
        draw();
        return;
      }
      if (typeof onScrub === 'function' && Math.abs(dx) >= Math.abs(dy)) {
        const frac = mapFracFromClientX(clientX);
        if (frac !== null) onScrub(frac);
      }
    },
    onPinch({ scaleFactor }) {
      if (state.viewMode !== 'corridor') return;
      corridorCamera.zoomBy(scaleFactor);
      draw();
    },
    onWheel({ deltaY }) {
      if (state.viewMode !== 'corridor') return;
      corridorCamera.zoomBy(deltaY < 0 ? 1.12 : 0.89);
      draw();
    },
  });

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    const traj = state.trajectory;
    if (!traj || !Array.isArray(traj.samples) || traj.samples.length === 0) return;
    const cur = interpolateSample(traj, state.progress);
    if (!cur) return;
    if (state.viewMode === 'profile') drawProfile(traj, cur);
    else if (state.viewMode === 'corridor') drawCorridor3D(traj, cur);
    else drawTrack(traj, cur);
  }

  function getCorridorCameraState() {
    return corridorCamera.getState();
  }

  function resetCorridorCamera() {
    corridorCamera.reset({ instant: true });
    draw();
  }

  function destroy() {
    stopAnim();
    voyagePtrCtrl?.destroy();
    ro?.disconnect();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    startAnim,
    stopAnim,
    draw,
    interpolateSample,
    getCorridorCameraState,
    resetCorridorCamera,
    destroy,
  };
}
