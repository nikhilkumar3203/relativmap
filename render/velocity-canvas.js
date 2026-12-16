/**
 * HiDPI Canvas 2D renderer for RelativMap's Velocity workspace.
 * Strictly renders Ruler-Frame Coordinate Measurement (L0 vs L0/gamma)
 * and the gamma(beta) curve — NEVER fake camera squashing.
 */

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

    const padX = 16;
    const barW = Math.max(80, width - padX * 2);

    // Top section: Ruler-Frame Corridor Comparison
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'left';
    ctx.fillText(`RULER-FRAME MEASUREMENT  ·  ${state.baselineLabel}`, padX, 18);

    // Rest frame L0 ruler
    const yRest = 36;
    ctx.strokeStyle = '#7A8CA3';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, yRest + 12);
    ctx.lineTo(padX + barW, yRest + 12);
    ctx.stroke();
    ctx.setLineDash([]);
    // End ticks
    for (let i = 0; i <= 10; i++) {
      const tx = padX + (barW * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tx, yRest + (i % 5 === 0 ? 5 : 8));
      ctx.lineTo(tx, yRest + 16);
      ctx.stroke();
    }
    ctx.fillStyle = '#9FB0C4';
    ctx.fillText(`L0 (rest): ${state.restLabel}`, padX, yRest + 29);

    // Moving frame contracted ruler L = L0 / gamma
    const yMov = 82;
    const contractedW = Math.max(4, barW / state.gamma);
    const xStart = padX + (barW - contractedW) / 2;

    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fillRect(xStart, yMov + 2, contractedW, 18);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xStart, yMov + 11);
    ctx.lineTo(xStart + contractedW, yMov + 11);
    ctx.stroke();
    // Moving end caps
    ctx.beginPath();
    ctx.moveTo(xStart, yMov + 2);
    ctx.lineTo(xStart, yMov + 20);
    ctx.moveTo(xStart + contractedW, yMov + 2);
    ctx.lineTo(xStart + contractedW, yMov + 20);
    ctx.stroke();

    ctx.fillStyle = '#38BDF8';
    ctx.fillText(`L = L0 / gamma: ${state.contractedLabel}  (${(100 / state.gamma).toFixed(2)}%)`, padX, yMov + 34);

    // Bottom section: Lorentz factor gamma(beta) curve
    const gx = padX + 26;
    const gy = 132;
    const gw = width - gx - padX;
    const gh = Math.max(54, height - gy - 22);

    // Axes
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy + gh);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.stroke();

    // Asymptote at beta = 1
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(gx + gw, gy);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.stroke();
    ctx.setLineDash([]);

    const maxPlotGamma = Math.max(10, Math.min(200, state.gamma * 1.15));
    const mapY = (g) => gy + gh - Math.min(1, (Math.log10(g) / Math.log10(maxPlotGamma))) * gh;

    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const b = (i / 120) * 0.9999;
      const g = 1 / Math.sqrt(1 - b * b);
      const px = gx + b * gw;
      const py = mapY(g);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Active dot
    const dotX = gx + Math.min(0.9999, state.beta) * gw;
    const dotY = mapY(state.gamma);
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('0', gx, gy + gh + 12);
    ctx.textAlign = 'center';
    ctx.fillText('beta (v/c)', gx + gw / 2, gy + gh + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F43F5E';
    ctx.fillText('c', gx + gw, gy + gh + 12);
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText(`${Math.round(maxPlotGamma)}`, gx - 4, gy + 7);
    ctx.fillText('1', gx - 4, gy + gh + 2);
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
