/**
 * HiDPI Canvas 2D renderer for RelativMap 6.0 Cosmic Ray Lab (`muons` sub-tab).
 * Draws side-by-side Classical (no SR dilation, tau_0) vs Relativistic (gamma * tau_0)
 * atmospheric muon cohorts using deterministic stratified-quantile decay depths
 * so the fraction reaching sea level matches exp(-h / meanRange) to within +/- 1/N.
 * Zero idle animation: animates only during explicit startDrop() one-shot descent.
 */

import { drawFittedText } from './visual-engine.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createMuonRenderer(canvas, { onProgress, onDone } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;
  let running = false;
  let startMs = 0;

  let state = {
    height_m: 1917,
    beta: 0.994,
    gamma: 9.14,
    tau0_us: 2.2,
    classicalMeanRange_m: 655.6,
    relativisticMeanRange_m: 5993.8,
    classicalSurvival: 0.0537,
    relativisticSurvival: 0.7263,
    cohortSize: 100,
    frame: 'earth', // 'earth' | 'muon'
    progress: 1.0, // 0 = top of atmosphere, 1 = sea level arrival
  };

  // Preallocated typed buffers for deterministic cohort (max 500 particles)
  const MAX_N = 500;
  const xFracBuf = new Float64Array(MAX_N);
  const clsDecayDepthBuf = new Float64Array(MAX_N);
  const relDecayDepthBuf = new Float64Array(MAX_N);
  let lastCohortKey = '';

  function isReducedMotion() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );
  }

  function rebuildCohort() {
    const N = state.cohortSize === 500 ? 500 : 100;
    const key = `${N}|${state.classicalMeanRange_m.toFixed(4)}|${state.relativisticMeanRange_m.toFixed(4)}|${state.height_m.toFixed(2)}`;
    if (key === lastCohortKey) return;
    lastCohortKey = key;

    const rng = mulberry32(19630601);
    const orderCls = new Uint16Array(N);
    const orderRel = new Uint16Array(N);
    for (let i = 0; i < N; i += 1) {
      xFracBuf[i] = 0.08 + rng() * 0.84;
      orderCls[i] = i;
      orderRel[i] = i;
    }
    // Deterministic Fisher-Yates shuffle so quantile survival ranks distribute evenly across X
    for (let i = N - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = orderCls[i];
      orderCls[i] = orderCls[j];
      orderCls[j] = tmp;
      const k = Math.floor(rng() * (i + 1));
      const tmpR = orderRel[i];
      orderRel[i] = orderRel[k];
      orderRel[k] = tmpR;
    }

    const hMax = Math.max(1, state.height_m);
    const clsRange = Math.max(1e-6, state.classicalMeanRange_m);
    const relRange = Math.max(1e-6, state.relativisticMeanRange_m);
    for (let i = 0; i < N; i += 1) {
      // Stratified quantiles u in (0, 1): fraction surviving h is exp(-h/range) +/- 1/N
      const uCls = (orderCls[i] + 0.5) / N;
      const uRel = (orderRel[i] + 0.5) / N;
      clsDecayDepthBuf[i] = Math.min(hMax * 2, -clsRange * Math.log(uCls)) / hMax;
      relDecayDepthBuf[i] = Math.min(hMax * 2, -relRange * Math.log(uRel)) / hMax;
    }
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min((typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function getCohortCounts(atProgress = 1.0) {
    rebuildCohort();
    const N = state.cohortSize === 500 ? 500 : 100;
    let clsAlive = 0;
    let relAlive = 0;
    for (let i = 0; i < N; i += 1) {
      if (clsDecayDepthBuf[i] >= atProgress) clsAlive += 1;
      if (relDecayDepthBuf[i] >= atProgress) relAlive += 1;
    }
    return { N, clsAlive, relAlive };
  }

  function setState(patch) {
    state = { ...state, ...patch };
    rebuildCohort();
    draw();
  }

  function stop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    running = false;
  }

  function startDrop(durationMs = 3400) {
    stop();
    if (isReducedMotion()) {
      state.progress = 1.0;
      draw();
      onProgress?.(1.0);
      onDone?.();
      return false;
    }
    running = true;
    state.progress = 0;
    startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!running) {
        stop();
        return;
      }
      const p = Math.min(1, Math.max(0, (now - startMs) / durationMs));
      state.progress = p;
      draw();
      onProgress?.(p);
      if (p >= 1) {
        stop();
        onDone?.();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return true;
  }

  function drawLane(x0, laneW, topY, plotH, decayBuf, accentColor, label, aliveCount, N, exactPct) {
    // Lane box
    ctx.fillStyle = 'rgba(12, 17, 25, 0.72)';
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.8)';
    ctx.lineWidth = 1;
    ctx.fillRect(x0, topY, laneW, plotH);
    ctx.strokeRect(x0, topY, laneW, plotH);

    // Subtle horizontal altitude grid ticks (25%, 50%, 75%)
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
    ctx.lineWidth = 0.8;
    for (const f of [0.25, 0.5, 0.75]) {
      const gy = topY + f * plotH;
      ctx.beginPath();
      ctx.moveTo(x0, gy);
      ctx.lineTo(x0 + laneW, gy);
      ctx.stroke();
    }

    // Sea-level detector bar
    ctx.fillStyle = 'rgba(45, 212, 191, 0.12)';
    ctx.fillRect(x0, topY + plotH - 5, laneW, 5);

    const pNow = Math.max(0, Math.min(1, state.progress));
    for (let i = 0; i < N; i += 1) {
      const px = x0 + xFracBuf[i] * laneW;
      const d = decayBuf[i];
      if (d < pNow) {
        // Decayed flash dot at exact decay depth (faded)
        const dy = topY + d * plotH;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(px - 1, dy - 1, 2, 2);
      } else {
        // Active traveling muon track + bright head
        const hy = topY + pNow * plotH;
        const tailLen = Math.min(14, pNow * plotH);
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = N === 500 ? 0.35 : 0.55;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(px, hy - tailLen);
        ctx.lineTo(px, hy);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(px, hy, N === 500 ? 1.5 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Lane header & footer count
    ctx.textAlign = 'center';
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = accentColor;
    ctx.fillText(label, x0 + laneW / 2, topY - 12);
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#E6EDF5';
    const pctStr = exactPct < 0.01 ? `<0.01% (${exactPct.toExponential(1)}%)` : `${exactPct.toFixed(2)}%`;
    ctx.fillText(`${aliveCount}/${N} survive (${pctStr})`, x0 + laneW / 2, topY + plotH + 13);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    const { N, clsAlive, relAlive } = getCohortCounts(state.progress);

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const frameTag = state.frame === 'muon'
      ? `MUON FRAME (CONTRACTED h/γ = ${(state.height_m / state.gamma).toFixed(0)} m)`
      : `EARTH FRAME (DILATED γτ₀ = ${(state.gamma * state.tau0_us).toFixed(2)} μs)`;
    drawFittedText(ctx, `COSMIC-RAY COHORT (N=${N}) · ${frameTag}`, 12, 15, Math.max(80, width - 24), 'left');

    const topY = 44;
    const botPad = 32;
    const plotH = Math.max(80, height - topY - botPad);
    const gap = 16;
    const sidePad = 42;
    const laneW = Math.max(70, (width - sidePad - 14 - gap) / 2);
    const xCls = sidePad;
    const xRel = sidePad + laneW + gap;

    // Altitude ruler on left (Earth h vs Muon h/gamma)
    const displayH = state.frame === 'muon' ? state.height_m / state.gamma : state.height_m;
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(displayH)} m`, sidePad - 5, topY + 6);
    ctx.fillText(`${Math.round(displayH * 0.5)} m`, sidePad - 5, topY + plotH * 0.5 + 3);
    ctx.fillText('0 m', sidePad - 5, topY + plotH);

    drawLane(
      xCls, laneW, topY, plotH, clsDecayDepthBuf,
      '#F43F5E', `Classical (τ₀=${state.tau0_us.toFixed(2)} μs)`,
      clsAlive, N, state.classicalSurvival * 100,
    );
    drawLane(
      xRel, laneW, topY, plotH, relDecayDepthBuf,
      '#2DD4BF', `Relativistic (γ=${state.gamma.toFixed(2)})`,
      relAlive, N, state.relativisticSurvival * 100,
    );

    ctx.font = '500 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    drawFittedText(
      ctx,
      'Stratified quantile cohort · matches exp(−h/meanRange) ±1/N',
      width / 2,
      height - 7,
      Math.max(80, width - 16),
      'center',
    );
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    getCohortCounts,
    startDrop,
    stop,
    isRunning: () => running,
    destroy() {
      stop();
      ro?.disconnect();
    },
  };
}
