/**
 * HiDPI Canvas 2D renderer for RelativMap 6.0 Relativistic 1+1D Collision Lab.
 * Upper lane: 1D horizontal approach -> impact -> bounce/merge track with velocity arrows.
 * Lower lane: Before vs After stacked Rest-Mass (Σmc²) + Kinetic (K) = Total Energy (E)
 *             conservation bars + Momentum (p) bars proving E, p, and M_inv invariance
 *             (and highlighting real ΔM = Q/c² mass creation during inelastic stick!).
 * Zero idle rAF loops.
 */

export function createCollisionRenderer(canvas, { onProgress, onStop } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;
  let running = false;
  let lastFrameMs = 0;
  let progress = 0; // 0 -> 0.5 impact -> 1.0 after

  let state = {
    result: null, // sr.relativisticCollision1D().value
    frame: 'lab', // 'lab' | 'com'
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
    if (progress >= 0.999) progress = 0;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      progress = 0.85;
      draw();
      onProgress?.(progress);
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
      progress = Math.min(1, progress + dtSec / 3.4);
      draw();
      onProgress?.(progress);
      if (progress >= 1) {
        stopLoop(true);
        return;
      }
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

  function replay() {
    progress = 0;
    onProgress?.(0);
    start();
  }

  function pause() {
    stopLoop(true);
  }

  function reset() {
    stopLoop(true);
    progress = 0;
    draw();
    onProgress?.(0);
  }

  function setProgress(p) {
    progress = Math.max(0, Math.min(1, p));
    draw();
  }

  function isRunning() {
    return running;
  }

  function drawParticle(x, y, r, color, label, beta) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#070B14';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Velocity arrow scaled linearly in beta (visually legible)
    if (Math.abs(beta) > 0.02) {
      const len = Math.max(10, Math.min(46, Math.abs(beta) * 46)) * Math.sign(beta);
      const ax = x + Math.sign(beta) * (r + 3);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, y);
      ctx.lineTo(ax + len, y);
      ctx.stroke();
      const tip = ax + len;
      ctx.beginPath();
      ctx.moveTo(tip, y);
      ctx.lineTo(tip - Math.sign(beta) * 5, y - 3.5);
      ctx.lineTo(tip - Math.sign(beta) * 5, y + 3.5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = '#E6EDF5';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - r - 5);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const r = state.result;
    if (!r) return;
    const isCom = state.frame === 'com';
    const frameData = isCom ? r.comFrame : r.labFrame;
    const before = frameData.before;
    const after = frameData.after;
    const cx = width * 0.5;

    // Header
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `1+1D COLLIDER (${isCom ? 'COM FRAME · p=0' : 'LAB FRAME'}) · ${r.elasticity === 0 ? 'INELASTIC STICK' : 'ELASTIC BOUNCE'}`,
      12,
      16,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F59E0B';
    ctx.fillText('EDUCATIONAL_VISUAL', width - 12, 16);

    // Upper lane: 1D track
    const trackY = 66;
    const padX = 24;
    const trackW = Math.max(100, width - padX * 2);
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(padX, trackY);
    ctx.lineTo(padX + trackW, trackY);
    ctx.stroke();

    // Center impact tick
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, trackY - 24);
    ctx.lineTo(cx, trackY + 24);
    ctx.stroke();
    ctx.setLineDash([]);

    const spanHalf = trackW * 0.42;
    const rScale = (m) => Math.max(8, Math.min(18, 8 + Math.log10(Math.max(1, m)) * 7));

    if (!r.willCollide) {
      const pA = before.items[0];
      const pB = before.items[1];
      const xA = cx - spanHalf * 0.55 + progress * spanHalf * 0.35 * (pA.beta >= 0 ? 1 : -1);
      const xB = cx + spanHalf * 0.20 + progress * spanHalf * 0.45 * (pB.beta >= 0 ? 1 : -1);
      drawParticle(Math.max(padX + 14, Math.min(width - padX - 14, xA)), trackY, rScale(pA.m_kg), '#2DD4BF', `A (${pA.beta.toFixed(2)}c)`, pA.beta);
      drawParticle(Math.max(padX + 14, Math.min(width - padX - 14, xB)), trackY, rScale(pB.m_kg), '#38BDF8', `B (${pB.beta.toFixed(2)}c)`, pB.beta);
      ctx.font = '600 9px ui-monospace, monospace';
      ctx.fillStyle = '#F59E0B';
      ctx.textAlign = 'center';
      ctx.fillText('No collision: v_A ≤ v_B (particles never meet)', cx, trackY + 30);
    } else if (progress < 0.5) {
      const t = progress * 2; // 0..1 approaching impact
      const pA = before.items[0];
      const pB = before.items[1];
      const xA = cx - spanHalf * 0.72 * (1 - t);
      const xB = cx + spanHalf * 0.72 * (1 - t);
      drawParticle(Math.max(padX + 14, Math.min(width - padX - 14, xA)), trackY, rScale(pA.m_kg), '#2DD4BF', `A (${pA.beta.toFixed(2)}c)`, pA.beta);
      drawParticle(Math.max(padX + 14, Math.min(width - padX - 14, xB)), trackY, rScale(pB.m_kg), '#38BDF8', `B (${pB.beta.toFixed(2)}c)`, pB.beta);
    } else {
      const t = (progress - 0.5) * 2; // 0..1 post impact
      if (t < 0.22) {
        ctx.strokeStyle = `rgba(245, 158, 11, ${(1 - t / 0.22) * 0.9})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, trackY, 10 + t * 110, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (after.items.length === 1) {
        const ab = after.items[0];
        const xAB = cx + ab.beta * spanHalf * 0.85 * t;
        drawParticle(
          Math.max(padX + 18, Math.min(width - padX - 18, xAB)),
          trackY,
          Math.min(21, rScale(ab.m_kg) + 3),
          r.deltaMass_kg > 1e-6 ? '#F59E0B' : '#2DD4BF',
          `A+B (${ab.m_kg.toFixed(2)} kg)`,
          ab.beta,
        );
      } else {
        const pA = after.items[0];
        const pB = after.items[1];
        const xA = cx + Math.sign(pA.beta || -1) * Math.max(0.18, Math.abs(pA.beta)) * spanHalf * 0.85 * t;
        const xB = cx + Math.sign(pB.beta || 1) * Math.max(0.18, Math.abs(pB.beta)) * spanHalf * 0.85 * t;
        drawParticle(Math.max(padX + 14, Math.min(width - padX - 14, xA)), trackY, rScale(pA.m_kg), '#2DD4BF', `A′ (${pA.beta.toFixed(2)}c)`, pA.beta);
        drawParticle(Math.max(padX + 14, Math.min(width - padX - 14, xB)), trackY, rScale(pB.m_kg), '#38BDF8', `B′ (${pB.beta.toFixed(2)}c)`, pB.beta);
      }
    }

    // Lower lane: Stacked Energy Conservation Bars (Rest Σmc² + Kinetic K = Total E)
    const barL = 78;
    const barW = Math.max(90, width - barL - 20);
    const eMax = Math.max(1e-30, before.totalEnergy_J, after.totalEnergy_J);
    const drawEnergyBar = (y, label, snap) => {
      const restW = (snap.totalRestEnergy_J / eMax) * barW;
      const kinW = Math.max(0, (snap.totalKineticEnergy_J / eMax) * barW);
      ctx.font = '600 9px ui-monospace, monospace';
      ctx.fillStyle = '#9FB0C4';
      ctx.textAlign = 'right';
      ctx.fillText(label, barL - 8, y + 11);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(barL, y, barW, 15);
      ctx.fillStyle = '#2DD4BF';
      ctx.fillRect(barL, y, restW, 15);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(barL + restW, y, kinW, 15);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barL, y, barW, 15);
    };

    const yBars = height - 92;
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'left';
    ctx.fillText('CONSERVATION:  ■ Rest Σmc²   ■ Kinetic K', barL, yBars - 6);
    drawEnergyBar(yBars, 'BEFORE E', before);
    drawEnergyBar(yBars + 21, 'AFTER  E', after);

    // Signed Momentum bar (center = 0)
    const pY = yBars + 48;
    const c = 299792458;
    const pRef = Math.max(1e-30, before.totalEnergy_J / c);
    const pFrac = Math.max(-1, Math.min(1, before.totalMomentum_kgms / pRef));
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'right';
    ctx.fillText('MOMENTUM p', barL - 8, pY + 10);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(barL, pY, barW, 12);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.beginPath();
    ctx.moveTo(barL + barW / 2, pY - 2);
    ctx.lineTo(barL + barW / 2, pY + 14);
    ctx.stroke();
    const pW = Math.abs(pFrac) * (barW / 2);
    ctx.fillStyle = '#38BDF8';
    if (pFrac >= 0) ctx.fillRect(barL + barW / 2, pY + 2, Math.max(2, pW), 8);
    else ctx.fillRect(barL + barW / 2 - Math.max(2, pW), pY + 2, Math.max(2, pW), 8);
    ctx.strokeRect(barL, pY, barW, 12);

    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = r.deltaMass_kg > 1e-6 ? '#F59E0B' : '#2DD4BF';
    ctx.textAlign = 'center';
    ctx.fillText(
      r.deltaMass_kg > 1e-6
        ? `Kinetic → new rest mass! ΔM = +${r.deltaMass_kg.toFixed(4)} kg  ·  M_inv = ${r.mInv_kg.toFixed(4)} kg`
        : `Pure elastic: ΔM = 0 kg  ·  M_inv = ${r.mInv_kg.toFixed(4)} kg  ·  E & p strictly conserved`,
      cx,
      height - 8,
    );
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    start,
    replay,
    pause,
    reset,
    setProgress,
    isRunning,
    draw,
    destroy() {
      stopLoop(false);
      ro?.disconnect();
    },
  };
}
