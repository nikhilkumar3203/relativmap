/**
 * HiDPI Canvas 2D renderer for the interactive 1+1D Minkowski Lorentz Boost Diagram.
 * Displays rest grid (x, ct), 45-degree causal light cone, invariant hyperbolas,
 * tilted primed observer axes (x', ct'), and the live synced spacetime event (dx, c*dt).
 */

export function createBoostRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let state = {
    beta: 0,
    eta: 0,
    boostGrid: null,
    eventNormX: 0.7, // normalized x in [-1.8, 1.8]
    eventNormT: 1.0, // normalized c*dt in [-1.8, 1.8]
    classification: 'TIMELIKE',
  };

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.54;
    const span = Math.min(width * 0.43, height * 0.41);
    const maxCoord = 2.2;
    const scale = span / maxCoord;
    const toPx = (x, ct) => [cx + x * scale, cy - ct * scale];

    // Header readout
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    const b = Math.min(0.9999, Math.abs(state.beta));
    const tilt = (Math.atan(b) * 180) / Math.PI;
    ctx.fillText(`MINKOWSKI BOOST  ·  beta = ${b.toFixed(4)}c  ·  axis tilt = ${tilt.toFixed(1)}°`, 12, 16);

    // Subtle rest grid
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
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const [flX, flY] = toPx(-maxCoord, maxCoord);
    const [frX, frY] = toPx(maxCoord, maxCoord);
    ctx.lineTo(flX, flY); ctx.lineTo(frX, frY); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const [plX, plY] = toPx(-maxCoord, -maxCoord);
    const [prX, prY] = toPx(maxCoord, -maxCoord);
    ctx.lineTo(plX, plY); ctx.lineTo(prX, prY); ctx.closePath(); ctx.fill();

    // 45-degree null light rays (invariant across all frames!)
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.6)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(plX, plY); ctx.lineTo(frX, frY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(prX, prY); ctx.lineTo(flX, flY); ctx.stroke();
    ctx.setLineDash([]);

    // Invariant unit hyperbolas (c^2 t^2 - x^2 = +/-1)
    if (state.boostGrid) {
      const { timelikeHyperbola, spacelikeHyperbola, tPrimeUnit, xPrimeUnit } = state.boostGrid;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      timelikeHyperbola.forEach((p, idx) => {
        if (Math.abs(p.x) > maxCoord || Math.abs(p.ct) > maxCoord) return;
        const [px, py] = toPx(p.x, p.ct);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.beginPath();
      spacelikeHyperbola.forEach((p, idx) => {
        if (Math.abs(p.x) > maxCoord || Math.abs(p.ct) > maxCoord) return;
        const [px, py] = toPx(p.x, p.ct);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Rest axes (x, ct)
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.3;
      const [axL, ayL] = toPx(-maxCoord, 0);
      const [axR, ayR] = toPx(maxCoord, 0);
      const [atB, ayB] = toPx(0, -maxCoord);
      const [atT, ayT] = toPx(0, maxCoord);
      ctx.beginPath(); ctx.moveTo(axL, ayL); ctx.lineTo(axR, ayR); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(atB, ayB); ctx.lineTo(atT, ayT); ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'left';
      ctx.fillText('ct', atT + 5, ayT + 9);
      ctx.fillText('x', axR - 10, ayR - 6);

      // Boosted primed axes (x', ct') closing symmetrically onto the light cone
      const normT = Math.hypot(tPrimeUnit.x, tPrimeUnit.ct) || 1;
      const normX = Math.hypot(xPrimeUnit.x, xPrimeUnit.ct) || 1;
      const lenAxis = maxCoord * 1.15;
      const dirTx = tPrimeUnit.x / normT;
      const dirTt = tPrimeUnit.ct / normT;
      const dirXx = xPrimeUnit.x / normX;
      const dirXt = xPrimeUnit.ct / normX;

      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.0;
      const [tp1x, tp1y] = toPx(-dirTx * lenAxis, -dirTt * lenAxis);
      const [tp2x, tp2y] = toPx(dirTx * lenAxis, dirTt * lenAxis);
      ctx.beginPath(); ctx.moveTo(tp1x, tp1y); ctx.lineTo(tp2x, tp2y); ctx.stroke();

      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.0;
      const [xp1x, xp1y] = toPx(-dirXx * lenAxis, -dirXt * lenAxis);
      const [xp2x, xp2y] = toPx(dirXx * lenAxis, dirXt * lenAxis);
      ctx.beginPath(); ctx.moveTo(xp1x, xp1y); ctx.lineTo(xp2x, xp2y); ctx.stroke();

      // Unit ticks along invariant hyperbolas
      const [utx, uty] = toPx(tPrimeUnit.x, tPrimeUnit.ct);
      const [uxx, uxy] = toPx(xPrimeUnit.x, xPrimeUnit.ct);
      if (Math.abs(tPrimeUnit.x) <= maxCoord && Math.abs(tPrimeUnit.ct) <= maxCoord) {
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath(); ctx.arc(utx, uty, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      if (Math.abs(xPrimeUnit.x) <= maxCoord && Math.abs(xPrimeUnit.ct) <= maxCoord) {
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath(); ctx.arc(uxx, uxy, 3.5, 0, Math.PI * 2); ctx.fill();
      }

      ctx.fillStyle = '#38BDF8';
      ctx.fillText("ct'", Math.min(width - 26, Math.max(12, tp2x + 4)), Math.max(26, tp2y + 8));
      ctx.fillStyle = '#F59E0B';
      ctx.fillText("x' (now)", Math.min(width - 54, Math.max(12, xp2x - 24)), Math.max(26, xp2y - 6));
    }

    // Active synced Event point (dx, c*dt) from Causal Light-Cone controls
    const ex = Math.max(-1.9, Math.min(1.9, state.eventNormX));
    const et = Math.max(-1.9, Math.min(1.9, state.eventNormT));
    const [epx, epy] = toPx(ex, et);
    const evColor =
      state.classification === 'TIMELIKE'
        ? '#2DD4BF'
        : state.classification === 'SPACELIKE'
          ? '#F43F5E'
          : '#38BDF8';

    // Parallel projection line onto ct' along x' ("simultaneous in moving frame")
    if (state.boostGrid && b > 0.005) {
      const slope = state.beta; // t_prime constant => ct - beta*x = const
      const ctIntercept = et - slope * ex;
      const [ix, iy] = toPx(0, ctIntercept);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(epx, epy); ctx.lineTo(ix, iy); ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = evColor;
    ctx.beginPath(); ctx.arc(epx, epy, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#070B14';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = evColor;
    ctx.textAlign = 'left';
    ctx.fillText(`Event (${state.classification})`, Math.min(width - 120, epx + 8), Math.max(28, epy + 4));

    // Bottom legend
    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillText("Light cone 45° invariant  ·  Hyperbolas = constant s² = (ct)² − x²", cx, height - 10);
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return { resize, setState, draw };
}
