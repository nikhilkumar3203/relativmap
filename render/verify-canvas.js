/**
 * Canvas 2D Verification & Numerical Accuracy Plotter for RelativMap Verify.
 * Modes:
 *  - 'precision': Float64 significant digits retained (Naive vs Cancellation-Safe across x = 10^-2 .. 10^-16)
 *  - 'status': Verification status & benchmark summary bar chart across 7 workspaces + published checks
 *  - 'bench-error': Log10 relative residuals & tolerance margins across published benchmarks
 * Zero idle rAF loops; safe in bare Node and mock-dom environments.
 */

import { drawFittedText, drawSplitHeader } from './visual-engine.js';

export function createVerifyRenderer(canvas, { onSelectExp, onInspectBench } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 360;
  let height = 220;
  let dpr = 1;
  let benchRowBoxes = [];

  let state = {
    mode: 'precision', // 'precision' | 'status' | 'bench-error'
    fnId: 'rationalized-sqrt',
    testX: 1e-12,
    formula: '1 − √(1 − x)  vs  x / (1 + √(1 − x))',
    sweep: [],
    point: null,
    summaryCounts: { VERIFIED: 4, APPROXIMATE: 2, WARNING: 0, FAILED: 0, UNVERIFIED: 0 },
    benchmarkStats: { passed: 85, total: 85 },
    benchmarkResults: [],
    showToleranceBounds: true,
    selectedBenchId: null,
    audits: [],
  };

  function getDpr() {
    if (typeof window === 'undefined') return 1;
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect?.();
    if (rect && rect.width >= 10 && rect.height >= 10) {
      width = rect.width;
      height = rect.height;
    }
    dpr = getDpr();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform?.(dpr, 0, 0, dpr, 0, 0);
    draw();
    return true;
  }

  function setState(next) {
    state = { ...state, ...next };
    draw();
  }

  function getPlotBox() {
    return {
      left: 44,
      right: Math.max(120, width - 16),
      top: 38,
      bottom: Math.max(96, height - 30),
    };
  }

  function drawGrid(box) {
    const plotW = box.right - box.left;
    const plotH = box.bottom - box.top;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let d = 0; d <= 16; d += 4) {
      const y = box.bottom - (d / 16) * plotH;
      ctx.beginPath();
      ctx.moveTo(box.left, y);
      ctx.lineTo(box.right, y);
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.font = '11px monospace';
      ctx.fillText(String(d), 14, y + 4);
    }
    for (const exp of [-2, -6, -10, -14, -16]) {
      const t = (-2 - exp) / 14;
      const x = box.left + t * plotW;
      ctx.beginPath();
      ctx.moveTo(x, box.top);
      ctx.lineTo(x, box.bottom);
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.font = '11px monospace';
      ctx.fillText(`10^${exp}`, Math.min(box.right - 40, x - 14), box.bottom + 15);
    }
  }

  function drawPrecisionMode() {
    const box = getPlotBox();
    const plotW = box.right - box.left;
    const plotH = box.bottom - box.top;

    // Header banner inside canvas + Epistemic tier badge
    drawSplitHeader(
      ctx,
      'IEEE-754 FLOAT64 PRECISION',
      '[L1 EXACT IDENTITY]',
      width,
      16,
      { padX: 14, leftColor: '#E2E8F0', rightColor: '#2DD4BF', leftFont: 'bold 11px sans-serif', rightFont: 'bold 10px monospace' },
    );
    ctx.fillStyle = '#94A3B8';
    ctx.font = '10.5px monospace';
    drawFittedText(ctx, String(state.formula || ''), 14, 30, Math.max(80, width - 28), 'left');

    drawGrid(box);

    const sweep = Array.isArray(state.sweep) && state.sweep.length > 0 ? state.sweep : [];
    const xFromExp = (exp) => box.left + ((-2 - Math.max(-16, Math.min(-2, exp))) / 14) * plotW;
    const yFromDigits = (dig) => box.bottom - (Math.max(0, Math.min(16, dig)) / 16) * plotH;

    if (sweep.length > 0) {
      // Naive curve (red-coral)
      ctx.strokeStyle = '#F87171';
      ctx.lineWidth = 2;
      ctx.beginPath();
      sweep.forEach((pt, idx) => {
        const px = xFromExp(pt.exp);
        const py = yFromDigits(pt.naiveDigitsRetained);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Safe curve (teal)
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      sweep.forEach((pt, idx) => {
        const px = xFromExp(pt.exp);
        const py = yFromDigits(pt.safeDigitsRetained);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Points
      sweep.forEach((pt) => {
        const px = xFromExp(pt.exp);
        ctx.fillStyle = '#F87171';
        ctx.beginPath();
        ctx.arc(px, yFromDigits(pt.naiveDigitsRetained), 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2DD4BF';
        ctx.beginPath();
        ctx.arc(px, yFromDigits(pt.safeDigitsRetained), 2.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Active testX probe line
    const testExp = Math.max(-16, Math.min(-2, Math.log10(Math.max(1e-16, state.testX || 1e-12))));
    const probeX = xFromExp(testExp);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(probeX, box.top);
    ctx.lineTo(probeX, box.bottom);
    ctx.stroke();

    if (state.point) {
      const pyNaive = yFromDigits(state.point.naiveDigitsRetained ?? 0);
      const pySafe = yFromDigits(state.point.safeDigitsRetained ?? 15.95);
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(probeX, pyNaive, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(probeX, pySafe, 4.5, 0, Math.PI * 2);
      ctx.fill();

      const lostD = Number(state.point.naiveLostDigits ?? 0).toFixed(1);
      const safeD = Number(state.point.safeDigitsRetained ?? 15.95).toFixed(1);
      const probeReadout = `Probe x=10^${Math.round(testExp)} · Lost ${lostD} dig · Safe ${safeD}`;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(box.left + 4, box.bottom - 20, Math.min(plotW - 8, probeReadout.length * 6.2 + 12), 16);
      ctx.fillStyle = '#FDE68A';
      ctx.font = 'bold 10px monospace';
      drawFittedText(ctx, probeReadout, box.left + 9, box.bottom - 8, Math.max(40, plotW - 14), 'left');
    }

    // Legend pills bottom right
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#2DD4BF';
    drawFittedText(ctx, '● Safe', Math.max(box.left + 58, box.right - 92), box.top + 13, 86, 'right');
    ctx.fillStyle = '#F87171';
    drawFittedText(ctx, '● Naive', box.right - 4, box.top + 13, 86, 'right');

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10.5px sans-serif';
    drawFittedText(ctx, 'Digits (left)', 6, box.top - 5, 90, 'left');
    drawFittedText(ctx, 'Tap/drag x-axis to probe threshold', width / 2, height - 4, Math.max(80, width - 20), 'center');
  }

  function drawStatusMode() {
    drawSplitHeader(
      ctx,
      'VERIFICATION & BENCHMARK AUDIT',
      '[L1–L3 AUDIT]',
      width,
      17,
      { padX: 14, leftColor: '#E2E8F0', rightColor: '#38BDF8', leftFont: 'bold 11px sans-serif', rightFont: 'bold 10px monospace' },
    );

    const sc = state.summaryCounts || {};
    const bars = [
      { key: 'VERIFIED', label: 'VERIFIED', count: sc.VERIFIED || 0, color: '#2DD4BF' },
      { key: 'APPROXIMATE', label: 'APPROXIMATE', count: sc.APPROXIMATE || 0, color: '#38BDF8' },
      { key: 'WARNING', label: 'WARNING', count: sc.WARNING || 0, color: '#FBBF24' },
      { key: 'FAILED', label: 'FAILED', count: sc.FAILED || 0, color: '#F87171' },
      { key: 'UNVERIFIED', label: 'UNVERIFIED', count: sc.UNVERIFIED || 0, color: '#94A3B8' },
    ];
    const maxCount = Math.max(6, ...bars.map((b) => b.count));
    const barLeft = Math.min(108, Math.round(width * 0.32));
    const barW = Math.max(70, width - barLeft - 42);
    const rowStep = Math.min(24, Math.max(18, Math.floor((height - 76) / bars.length)));

    bars.forEach((b, idx) => {
      const y = 34 + idx * rowStep;
      ctx.fillStyle = '#CBD5E1';
      ctx.font = 'bold 10px monospace';
      drawFittedText(ctx, b.label, 14, y + 10, barLeft - 18, 'left');

      ctx.fillStyle = '#1E293B';
      ctx.fillRect(barLeft, y, barW, 13);
      const fillW = (b.count / maxCount) * barW;
      ctx.fillStyle = b.color;
      ctx.fillRect(barLeft, y, fillW, 13);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 10.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(String(b.count), barLeft + barW + 8, y + 10);
    });

    const bm = state.benchmarkStats || { passed: 0, total: 0 };
    const ratio = bm.total > 0 ? bm.passed / bm.total : 0;
    const bmY = height - 22;
    ctx.fillStyle = '#E2E8F0';
    ctx.font = 'bold 10.5px sans-serif';
    drawFittedText(ctx, `Benchmarks: ${bm.passed}/${bm.total} (WebView: UNVERIFIED in Node)`, 14, bmY - 6, Math.max(80, width - 28), 'left');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(14, bmY, width - 28, 11);
    ctx.fillStyle = ratio >= 1 ? '#2DD4BF' : '#FBBF24';
    ctx.fillRect(14, bmY, (width - 28) * Math.min(1, ratio), 11);
  }

  function drawBenchErrorMode() {
    benchRowBoxes = [];
    drawSplitHeader(
      ctx,
      'MODEL vs REFERENCE RESIDUALS (TAP ROW)',
      '[L1–L3 TOL]',
      width,
      17,
      { padX: 12, leftColor: '#E2E8F0', rightColor: '#38BDF8', leftFont: 'bold 10.5px sans-serif', rightFont: 'bold 10px monospace' },
    );

    const rowStep = 20;
    const topStart = 30;
    const maxRows = Math.max(3, Math.floor((height - topStart - 38) / rowStep));
    const rows = (Array.isArray(state.benchmarkResults) ? state.benchmarkResults : [])
      .filter((r) => Number.isFinite(r?.relError))
      .slice()
      .sort((a, b) => (b.relError || 0) - (a.relError || 0))
      .slice(0, maxRows);

    if (rows.length === 0) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '11px monospace';
      drawFittedText(ctx, 'Run Benchmarks to plot model-vs-ref residuals.', 14, 62, Math.max(80, width - 28), 'left');
      return;
    }

    const leftX = Math.min(120, Math.round(width * 0.35));
    const rightX = Math.max(leftX + 76, width - 58);
    const barMaxW = rightX - leftX;
    const mapLogErr = (rel) => {
      const lg = Math.max(-16, Math.min(0, Math.log10(Math.max(1e-16, rel || 1e-16))));
      return ((lg + 16) / 16) * barMaxW;
    };

    // Grid ticks at 10^-16, 10^-12, 10^-8, 10^-4, 1
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    const gridBot = topStart + rows.length * rowStep + 2;
    for (const lg of [-16, -12, -8, -4, 0]) {
      const gx = leftX + ((lg + 16) / 16) * barMaxW;
      ctx.beginPath();
      ctx.moveTo(gx, topStart);
      ctx.lineTo(gx, gridBot);
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.font = '9.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lg === 0 ? '1' : `1e${lg}`, Math.max(leftX + 12, Math.min(rightX - 10, gx)), height - 6);
    }

    let inspected = null;
    rows.forEach((r, idx) => {
      const y = topStart + idx * rowStep;
      const isSel = state.selectedBenchId && r.id === state.selectedBenchId;
      if (isSel) inspected = r;
      benchRowBoxes.push({ id: r.id, row: r, x: 8, y: y - 2, w: width - 16, h: 16 });
      if (isSel) {
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(8, y - 2, width - 16, 16);
      }

      const titleTxt = String(r.title || r.id || '');
      ctx.fillStyle = isSel ? '#FDE68A' : '#CBD5E1';
      ctx.font = '10px monospace';
      drawFittedText(ctx, titleTxt, 10, y + 10, Math.max(40, leftX - 14), 'left');

      ctx.fillStyle = '#1E293B';
      ctx.fillRect(leftX, y, barMaxW, 12);

      const errW = Math.max(3, mapLogErr(r.relError));
      ctx.fillStyle = !r.passed ? '#F87171' : r.tier === 'EXACT_MODEL' ? '#2DD4BF' : '#38BDF8';
      ctx.fillRect(leftX, y, errW, 12);

      if (state.showToleranceBounds !== false) {
        const m = String(r.toleranceDesc || '').match(/rel <= ([\d.eE+-]+)%/);
        const tolRel = m ? Number(m[1]) / 100 : null;
        if (Number.isFinite(tolRel) && tolRel > 0) {
          const tx = leftX + mapLogErr(tolRel);
          ctx.strokeStyle = '#FBBF24';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(tx, y - 1);
          ctx.lineTo(tx, y + 13);
          ctx.stroke();
        }
      }

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(Number(r.relError).toExponential(1), rightX + 4, y + 10);
    });

    const summaryRow = inspected || rows[0];
    if (summaryRow) {
      ctx.fillStyle = '#FDE68A';
      ctx.font = '9.5px monospace';
      drawFittedText(
        ctx,
        `${inspected ? 'INSPECT' : 'TOP'}: ${String(summaryRow.title || summaryRow.id)} (${Number(summaryRow.relError).toExponential(1)} · ${summaryRow.toleranceDesc || 'tol'})`,
        10,
        height - 20,
        Math.max(80, width - 20),
        'left',
      );
    }
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#090E17';
    ctx.fillRect(0, 0, width, height);
    if (state.mode !== 'bench-error') benchRowBoxes = [];
    if (state.mode === 'status') drawStatusMode();
    else if (state.mode === 'bench-error') drawBenchErrorMode();
    else drawPrecisionMode();
  }

  let pointerActive = false;
  function handlePointer(e, isTapDown = false) {
    const rect = canvas.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * width;
    const y = ((e.clientY - rect.top) / rect.height) * height;
    if (state.mode === 'bench-error') {
      if (!isTapDown) return;
      const hit = benchRowBoxes.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
      if (hit?.row) {
        state = { ...state, selectedBenchId: hit.id };
        draw();
        onInspectBench?.(hit.row);
      }
      return;
    }
    if (state.mode !== 'precision' || typeof onSelectExp !== 'function') return;
    const box = getPlotBox();
    const frac = Math.max(0, Math.min(1, (x - box.left) / Math.max(1, box.right - box.left)));
    const exp = -2 - Math.round(frac * 14);
    onSelectExp(exp);
  }

  const onPointerDown = (e) => {
    pointerActive = true;
    handlePointer(e, true);
  };
  const onPointerMove = (e) => {
    if (pointerActive) handlePointer(e, false);
  };
  const onPointerUp = () => {
    pointerActive = false;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    getInteractiveRows: () => benchRowBoxes.slice(),
    destroy() {
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
