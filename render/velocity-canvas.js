/**
 * HiDPI Canvas 2D renderer for RelativMap's Velocity workspace.
 * Strictly renders Ruler-Frame Coordinate Measurement (L0 vs L0/gamma)
 * and the gamma(beta) curve — NEVER fake camera squashing.
 */

import { drawFittedText } from './visual-engine.js';

export function createVelocityRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let state = {
    beta: 0,
    gamma: 1,
    eta: 0,
    baselineLabel: 'Baseline',
    restLabel: '12,661.54 km',
    contractedLabel: '12,661.54 km',
    framePerspective: 'lab', // 'lab' | 'ship'
  };

  function getDpr() {
    return Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = getDpr();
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

    const isCompact = height < 175;
    const padX = 16;
    const barW = Math.max(80, width - padX * 2);
    const isShip = state.framePerspective === 'ship';

    // Top section: Symmetric Ruler-Frame Coordinate Measurement
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    drawFittedText(
      ctx,
      `MEASUREMENT (${isShip ? 'SHIP FRAME' : 'LAB FRAME'}) · ${state.baselineLabel}`,
      padX,
      isCompact ? 14 : 16,
      Math.max(80, width - padX * 2),
      'left',
    );

    const yRest = isCompact ? 21 : 32;
    ctx.strokeStyle = '#7A8CA3';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, yRest + 11);
    ctx.lineTo(padX + barW, yRest + 11);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i <= 10; i++) {
      const tx = padX + (barW * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tx, yRest + (i % 5 === 0 ? 5 : 8));
      ctx.lineTo(tx, yRest + 15);
      ctx.stroke();
    }
    ctx.fillStyle = '#9FB0C4';
    drawFittedText(
      ctx,
      `${isShip ? 'Ship rest L0 (your frame)' : 'Lab rest L0 (your frame)'}: ${state.restLabel}`,
      padX,
      yRest + (isCompact ? 25 : 28),
      Math.max(80, width - padX * 2),
      'left',
    );

    // Contracted ruler of the OTHER moving object (symmetric!)
    const yMov = isCompact ? 54 : 78;
    const movBoxH = isCompact ? 13 : 18;
    const contractedW = Math.max(4, barW / Math.max(1, state.gamma));
    const xStart = padX + (barW - contractedW) / 2;

    ctx.fillStyle = isShip ? 'rgba(45, 212, 191, 0.22)' : 'rgba(56, 189, 248, 0.22)';
    ctx.fillRect(xStart, yMov + 2, contractedW, movBoxH);
    ctx.strokeStyle = isShip ? '#2DD4BF' : '#38BDF8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xStart, yMov + 2 + movBoxH * 0.5);
    ctx.lineTo(xStart + contractedW, yMov + 2 + movBoxH * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(xStart, yMov + 2);
    ctx.lineTo(xStart, yMov + 2 + movBoxH);
    ctx.moveTo(xStart + contractedW, yMov + 2);
    ctx.lineTo(xStart + contractedW, yMov + 2 + movBoxH);
    ctx.stroke();

    ctx.fillStyle = isShip ? '#2DD4BF' : '#38BDF8';
    drawFittedText(
      ctx,
      `${isShip ? 'Lab corridor' : 'Moving ship'} L = L0/γ: ${state.contractedLabel} (${(100 / Math.max(1, state.gamma)).toFixed(2)}%)`,
      padX,
      yMov + (isCompact ? 26 : 32),
      Math.max(80, width - padX * 2),
      'left',
    );

    // Bottom section: Cancellation-free gamma(eta) / gamma(beta) curve
    // Switch cleanly to gamma(eta) log-y mode when gamma > 50 so ultra-relativistic speeds never clamp flat!
    const useEtaAxis = state.gamma > 50;
    const gx = padX + 34;
    const gy = isCompact ? 91 : 122;
    const gw = width - gx - padX;
    const gh = Math.max(26, height - gy - 17);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy + gh);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.stroke();

    if (!useEtaAxis) {
      // Asymptote at beta = 1
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(gx + gw, gy);
      ctx.lineTo(gx + gw, gy + gh);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const maxEtaPlot = useEtaAxis ? Math.max(6, Math.min(15.5, state.eta * 1.15)) : 4.7;
    const maxPlotGamma = useEtaAxis ? Math.cosh(maxEtaPlot) : Math.max(10, Math.min(100, state.gamma * 1.25));
    const logMax = Math.log10(Math.max(10, maxPlotGamma));
    const mapY = (g) => gy + gh - Math.min(1, Math.log10(Math.max(1, g)) / logMax) * gh;

    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    const samples = 140;
    if (useEtaAxis) {
      for (let i = 0; i <= samples; i++) {
        const e = (i / samples) * maxEtaPlot;
        const px = gx + (e / maxEtaPlot) * gw;
        const py = mapY(Math.cosh(e));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    } else {
      // Sample uniformly in rapidity up to acosh(maxPlotGamma) so curve reaches exact top axis (no γ=70.7 gap!)
      const etaCap = Math.acosh(maxPlotGamma);
      for (let i = 0; i <= samples; i++) {
        const e = (i / samples) * etaCap;
        const b = Math.tanh(e);
        const px = gx + b * gw;
        const py = mapY(Math.cosh(e));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();

    const dotX = useEtaAxis
      ? gx + Math.min(1, state.eta / maxEtaPlot) * gw
      : gx + Math.min(1, state.beta) * gw;
    const dotY = mapY(state.gamma);
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 9px ui-monospace, monospace';
    const axY = Math.min(height - 5, gy + gh + 11);
    ctx.textAlign = 'left';
    ctx.fillText('0', gx, axY);
    drawFittedText(ctx, useEtaAxis ? 'rapidity η (log-γ)' : 'beta (v/c) · sampled in η', gx + gw / 2, axY, Math.max(40, gw - 48), 'center');
    ctx.textAlign = 'right';
    ctx.fillStyle = useEtaAxis ? '#38BDF8' : '#F43F5E';
    ctx.fillText(useEtaAxis ? `η=${maxEtaPlot.toFixed(1)}` : 'c', gx + gw, axY);
    ctx.fillStyle = '#7A8CA3';
    const topLabel = maxPlotGamma >= 1000 ? maxPlotGamma.toExponential(0) : `${Math.round(maxPlotGamma)}`;
    ctx.fillText(topLabel, gx - 4, Math.min(height - 16, gy + 7));
    ctx.fillText('1', gx - 4, Math.min(height - 5, gy + gh + 2));
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    draw,
    destroy() {
      ro?.disconnect();
    },
  };
}
