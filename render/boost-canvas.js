/**
 * HiDPI Canvas 2D renderer for the interactive 1+1D Minkowski Lorentz Boost Diagram.
 * Stage C fixes & upgrades:
 *  - Fixes legacy ct' projection bug: projects parallel to x' onto the PRIMED ct' axis
 *    (x = beta*ct, ct = (ct_e - beta*x_e)/(1 - beta^2)) and parallel to ct' onto x'.
 *  - Keeps displayed axes and projection slopes strictly consistent at |eta| <= 3.0 cap.
 *  - Supports signed boost (-beta <-> +beta), Moving-Frame-Upright shear view,
 *    up to 3 named Event pins with pairwise order-reversal callouts, pointerId-guarded
 *    44 px handle drag (+ Lock Canvas Drag), dirty-rAF coalescing, and destroy().
 */

/**
 * Pure analytical projection of event (x, ct) parallel to x' onto ct' axis,
 * and parallel to ct' onto x' axis in unprimed (x, ct) coordinates.
 */
export function projectEventOntoPrimedAxes(x, ct, beta) {
  const safeB = Math.max(-0.999999, Math.min(0.999999, beta || 0));
  const denom = 1 - safeB * safeB;
  const gamma = 1 / Math.sqrt(denom);
  const tPrime = gamma * (ct - safeB * x);
  const xPrime = gamma * (x - safeB * ct);
  const ctInt = (ct - safeB * x) / denom;
  const xOnTPrime = safeB * ctInt;
  const xInt = (x - safeB * ct) / denom;
  const ctOnXPrime = safeB * xInt;
  return {
    onTPrime: { x: xOnTPrime, ct: ctInt },
    onXPrime: { x: xInt, ct: ctOnXPrime },
    tPrime,
    xPrime,
    gamma,
  };
}

export function createBoostRenderer(canvas, { onEventDrag } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let activePointerId = null;
  let dragLocked = false;
  let pendingRaf = null;
  let dirty = false;

  let state = {
    beta: 0,
    eta: 0,
    signedEta: 0, // includes boost direction sign (-15..+15)
    viewFrame: 'lab', // 'lab' | 'moving'
    boostGrid: null,
    eventNormX: 0.7,
    eventNormT: 1.0,
    classification: 'TIMELIKE',
    pinnedEvents: [], // [{ label, x, ct, classification }]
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

  function setState(patch) {
    state = { ...state, ...patch };
    scheduleDraw();
  }

  function setDragLocked(locked) {
    dragLocked = Boolean(locked);
  }

  function getGeom() {
    const cx = width * 0.5;
    const cy = height * 0.54;
    const span = Math.min(width * 0.43, height * 0.40);
    const maxCoord = 2.2;
    const scale = span / maxCoord;
    return { cx, cy, maxCoord, scale };
  }

  function toPx(x, ct) {
    const { cx, cy, scale } = getGeom();
    return [cx + x * scale, cy - ct * scale];
  }

  function fromPx(px, py) {
    const { cx, cy, scale, maxCoord } = getGeom();
    return {
      x: Math.max(-maxCoord * 0.9, Math.min(maxCoord * 0.9, (px - cx) / scale)),
      ct: Math.max(-maxCoord * 0.9, Math.min(maxCoord * 0.9, (cy - py) / scale)),
    };
  }

  function getEffectivePlotEta() {
    const raw = Number.isFinite(state.signedEta) ? state.signedEta : (state.eta || 0);
    const capped = Math.max(-3.0, Math.min(3.0, raw));
    return { raw, capped, isCapped: Math.abs(raw) > 3.0 };
  }

  function transformForView(x, ct, etaPlot) {
    if (state.viewFrame !== 'moving') return { x, ct };
    // Active Lorentz boost puts moving observer (S') upright orthogonal while preserving s^2!
    const g = Math.cosh(etaPlot);
    const s = Math.sinh(etaPlot);
    return { x: g * x - s * ct, ct: g * ct - s * x };
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const { cx, cy, maxCoord } = getGeom();
    const { raw, capped: etaPlot, isCapped } = getEffectivePlotEta();
    const betaPlot = Math.tanh(etaPlot);
    const tilt = (Math.atan(Math.abs(betaPlot)) * 180) / Math.PI;
    const isMovingView = state.viewFrame === 'moving';

    // Header readout
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    const bTrue = Math.tanh(raw);
    ctx.fillText(
      `MINKOWSKI (${isMovingView ? "S' UPRIGHT" : 'LAB'}) · β=${bTrue >= 0 ? '+' : ''}${bTrue.toFixed(4)}c · tilt=${tilt.toFixed(1)}°`,
      10,
      15,
    );
    if (isCapped) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('Axes capped |η|=3.0', width - 10, 15);
    }

    // Subtle background grid
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
    ctx.lineWidth = 0.7;
    for (let k = -2; k <= 2; k += 1) {
      const [x1, y1] = toPx(k, -maxCoord);
      const [x2, y2] = toPx(k, maxCoord);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      const [hx1, hy1] = toPx(-maxCoord, k);
      const [hx2, hy2] = toPx(maxCoord, k);
      ctx.beginPath(); ctx.moveTo(hx1, hy1); ctx.lineTo(hx2, hy2); ctx.stroke();
    }

    // Light cone shaded future/past regions
    ctx.fillStyle = 'rgba(45, 212, 191, 0.06)';
    const [flX, flY] = toPx(-maxCoord, maxCoord);
    const [frX, frY] = toPx(maxCoord, maxCoord);
    const [plX, plY] = toPx(-maxCoord, -maxCoord);
    const [prX, prY] = toPx(maxCoord, -maxCoord);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(flX, flY); ctx.lineTo(frX, frY); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(plX, plY); ctx.lineTo(prX, prY); ctx.closePath(); ctx.fill();

    // 45-degree invariant null rays
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.6)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(plX, plY); ctx.lineTo(frX, frY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(prX, prY); ctx.lineTo(flX, flY); ctx.stroke();
    ctx.setLineDash([]);

    // Invariant unit hyperbolas (ct)^2 - x^2 = +/- 1
    if (state.boostGrid) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      for (const pts of [state.boostGrid.timelikeHyperbola, state.boostGrid.spacelikeHyperbola]) {
        ctx.beginPath();
        let started = false;
        for (const p of pts) {
          if (Math.abs(p.x) > maxCoord || Math.abs(p.ct) > maxCoord) { started = false; continue; }
          const [px, py] = toPx(p.x, p.ct);
          if (!started) { ctx.moveTo(px, py); started = true; }
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }

    // Orthogonal view axes
    ctx.strokeStyle = isMovingView ? '#38BDF8' : '#64748B';
    ctx.lineWidth = isMovingView ? 1.8 : 1.3;
    const [axL, ayL] = toPx(-maxCoord, 0);
    const [axR, ayR] = toPx(maxCoord, 0);
    const [atB, ayB] = toPx(0, -maxCoord);
    const [atT, ayT] = toPx(0, maxCoord);
    ctx.beginPath(); ctx.moveTo(axL, ayL); ctx.lineTo(axR, ayR); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(atB, ayB); ctx.lineTo(atT, ayT); ctx.stroke();

    ctx.fillStyle = isMovingView ? '#38BDF8' : '#94A3B8';
    ctx.textAlign = 'left';
    ctx.fillText(isMovingView ? "ct'" : 'ct', atT + 5, ayT + 9);
    ctx.fillText(isMovingView ? "x'" : 'x', axR - 14, ayR - 6);

    // Other frame's scissoring axes (consistent with etaPlot!)
    const drawEta = isMovingView ? -etaPlot : etaPlot;
    const tVec = { x: Math.sinh(drawEta), ct: Math.cosh(drawEta) };
    const xVec = { x: Math.cosh(drawEta), ct: Math.sinh(drawEta) };
    const nT = Math.hypot(tVec.x, tVec.ct) || 1;
    const nX = Math.hypot(xVec.x, xVec.ct) || 1;
    const lenAxis = maxCoord * 1.1;

    ctx.strokeStyle = isMovingView ? '#94A3B8' : '#38BDF8';
    ctx.lineWidth = isMovingView ? 1.4 : 2.0;
    const [tp1x, tp1y] = toPx((-tVec.x / nT) * lenAxis, (-tVec.ct / nT) * lenAxis);
    const [tp2x, tp2y] = toPx((tVec.x / nT) * lenAxis, (tVec.ct / nT) * lenAxis);
    ctx.beginPath(); ctx.moveTo(tp1x, tp1y); ctx.lineTo(tp2x, tp2y); ctx.stroke();

    ctx.strokeStyle = isMovingView ? '#94A3B8' : '#F59E0B';
    ctx.lineWidth = isMovingView ? 1.4 : 2.0;
    const [xp1x, xp1y] = toPx((-xVec.x / nX) * lenAxis, (-xVec.ct / nX) * lenAxis);
    const [xp2x, xp2y] = toPx((xVec.x / nX) * lenAxis, (xVec.ct / nX) * lenAxis);
    ctx.beginPath(); ctx.moveTo(xp1x, xp1y); ctx.lineTo(xp2x, xp2y); ctx.stroke();

    // Unit ticks along invariant hyperbolas
    if (Math.abs(tVec.x) <= maxCoord && Math.abs(tVec.ct) <= maxCoord) {
      const [utx, uty] = toPx(tVec.x, tVec.ct);
      ctx.fillStyle = isMovingView ? '#94A3B8' : '#38BDF8';
      ctx.beginPath(); ctx.arc(utx, uty, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    if (Math.abs(xVec.x) <= maxCoord && Math.abs(xVec.ct) <= maxCoord) {
      const [uxx, uxy] = toPx(xVec.x, xVec.ct);
      ctx.fillStyle = isMovingView ? '#94A3B8' : '#F59E0B';
      ctx.beginPath(); ctx.arc(uxx, uxy, 3.2, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = isMovingView ? '#94A3B8' : '#38BDF8';
    ctx.fillText(isMovingView ? 'ct' : "ct'", Math.min(width - 26, Math.max(10, tp2x + 4)), Math.max(24, tp2y + 8));
    ctx.fillStyle = isMovingView ? '#94A3B8' : '#F59E0B';
    ctx.fillText(isMovingView ? 'x' : "x' (now)", Math.min(width - 54, Math.max(10, xp2x - 24)), Math.max(24, xp2y - 6));

    // Pinned reference events (Event B, C) & pairwise causality connectors
    const exRaw = Math.max(-1.9, Math.min(1.9, state.eventNormX));
    const etRaw = Math.max(-1.9, Math.min(1.9, state.eventNormT));
    const evA = transformForView(exRaw, etRaw, etaPlot);
    const [epx, epy] = toPx(evA.x, evA.ct);

    if (Array.isArray(state.pinnedEvents)) {
      for (const pin of state.pinnedEvents) {
        const pv = transformForView(pin.x, pin.ct, etaPlot);
        const [px, py] = toPx(pv.x, pv.ct);
        const dxPair = exRaw - pin.x;
        const dtPair = etRaw - pin.ct;
        const dtPrimePair = Math.cosh(etaPlot) * dtPair - Math.sinh(etaPlot) * dxPair;
        const reversed = dtPair !== 0 && dtPrimePair !== 0 && Math.sign(dtPair) !== Math.sign(dtPrimePair);
        ctx.strokeStyle = reversed ? 'rgba(244, 63, 94, 0.7)' : 'rgba(148, 163, 184, 0.38)';
        ctx.lineWidth = reversed ? 1.5 : 1.0;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(epx, epy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = pin.classification === 'SPACELIKE' ? '#F59E0B' : '#94A3B8';
        ctx.beginPath(); ctx.arc(px, py, 4.0, 0, Math.PI * 2); ctx.fill();
        ctx.fillText(pin.label + (reversed ? ' (flip!)' : ''), Math.min(width - 66, px + 6), Math.max(24, py - 4));
      }
    }

    // FIXED exact projection parallel to x' onto PRIMED ct' axis (and parallel to ct' onto x' axis)
    if (Math.abs(betaPlot) > 0.004) {
      if (!isMovingView) {
        const proj = projectEventOntoPrimedAxes(exRaw, etRaw, betaPlot);
        const [tx, ty] = toPx(proj.onTPrime.x, proj.onTPrime.ct);
        const [xx, xy] = toPx(proj.onXPrime.x, proj.onXPrime.ct);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(epx, epy); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath(); ctx.moveTo(epx, epy); ctx.lineTo(xx, xy); ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#F59E0B';
        ctx.beginPath(); ctx.arc(tx, ty, 3.0, 0, Math.PI * 2); ctx.fill();
      } else {
        // In Moving-Frame-Upright view, projections drop straight perpendicularly onto upright (x', ct')
        const [tx, ty] = toPx(0, evA.ct);
        const [xx, xy] = toPx(evA.x, 0);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(epx, epy); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath(); ctx.moveTo(epx, epy); ctx.lineTo(xx, xy); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    const evColor =
      state.classification === 'TIMELIKE'
        ? '#2DD4BF'
        : state.classification === 'SPACELIKE'
          ? '#F43F5E'
          : '#38BDF8';
    ctx.fillStyle = evColor;
    ctx.beginPath(); ctx.arc(epx, epy, 6.0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#070B14';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = evColor;
    ctx.textAlign = 'left';
    ctx.fillText(`A (${state.classification})`, Math.min(width - 108, Math.max(10, epx + 8)), Math.max(26, epy + 4));

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText("Light cone 45° invariant · projections hit primed ct' & x' axes", cx, height - 8);
  }

  function emitDrag(e) {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const pt = fromPx(px, py);
    const { capped: etaPlot } = getEffectivePlotEta();
    const raw = state.viewFrame === 'moving'
      ? { x: Math.cosh(etaPlot) * pt.x + Math.sinh(etaPlot) * pt.ct, ct: Math.cosh(etaPlot) * pt.ct + Math.sinh(etaPlot) * pt.x }
      : pt;
    onEventDrag?.({
      normX: Math.max(-1.9, Math.min(1.9, raw.x)),
      normT: Math.max(-1.9, Math.min(1.9, raw.ct)),
    });
  }

  function onPointerDown(e) {
    if (activePointerId !== null) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { capped: etaPlot } = getEffectivePlotEta();
    const evA = transformForView(state.eventNormX, state.eventNormT, etaPlot);
    const [epx, epy] = toPx(evA.x, evA.ct);
    const hitHandle = Math.hypot(px - epx, py - epy) <= 24;
    if (!dragLocked && !hitHandle) return;
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    emitDrag(e);
  }

  function onPointerMove(e) {
    if (e.pointerId !== activePointerId) return;
    emitDrag(e);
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
