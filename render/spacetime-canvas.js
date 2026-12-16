/**
 * HiDPI Canvas 2D renderer for RelativMap Stage 2 Gravity & Spacetime Lab.
 * Modes:
 *  - 'flamm': Symmetric Flamm's paraboloid radial spatial embedding slice
 *             z(r) = 2 * sqrt(r_s * (r - r_s)) with horizon / photon sphere /
 *             shadow / ISCO markers and honest non-funnel framing.
 *  - 'hk':    Hafele-Keating cumulative GR, SR, and Net nanosecond drift curves
 *             vs the 1971 multi-leg observed error bars.
 */

export function createSpacetimeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let mode = 'flamm';
  let flammState = {
    bodyName: 'Neutron Star',
    rRatio: 2.5,
    dtauOverDt: 0.77,
    surfaceRatio: null, // r_surface / r_s if physical surface exists
  };
  let hkState = {
    direction: 'east',
    lapHours: 44.6,
    grNs: 174.8,
    srNs: -263.6,
    netNs: -88.8,
    observedNs: -59,
    observedErrNs: 10,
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

  function setFlamm(patch) {
    mode = 'flamm';
    flammState = { ...flammState, ...patch };
    draw();
  }

  function setHafeleKeating(patch) {
    mode = 'hk';
    hkState = { ...hkState, ...patch };
    draw();
  }

  function drawFlamm() {
    const padX = 18;
    const padTop = 30;
    const cx = width / 2;
    const rMaxPlot = 10; // plot 0..10 r_s symmetrically
    const halfW = (width - padX * 2) / 2;
    const zMax = 2 * Math.sqrt(rMaxPlot - 1); // 6.0 r_s
    const plotH = Math.max(90, height - padTop - 44);
    const mapX = (rSigned) => cx + (rSigned / rMaxPlot) * halfW;
    const mapY = (zNorm) => padTop + (1 - zNorm / zMax) * plotH;

    // Header
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`FLAMM SPATIAL SLICE  ·  ${flammState.bodyName}  (NOT A GRAVITY FUNNEL)`, padX, 17);

    // Subtle reference grid
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
    ctx.lineWidth = 0.7;
    for (const rTick of [1, 1.5, 2.598, 3, 6, 9]) {
      for (const s of [-1, 1]) {
        const x = mapX(s * rTick);
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.stroke();
      }
    }

    // Event horizon throat shading (|r| <= 1 r_s)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
    ctx.fillRect(mapX(-1), padTop, mapX(1) - mapX(-1), plotH);
    ctx.strokeStyle = '#F43F5E';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(mapX(-1), padTop);
    ctx.lineTo(mapX(-1), padTop + plotH);
    ctx.moveTo(mapX(1), padTop);
    ctx.lineTo(mapX(1), padTop + plotH);
    ctx.stroke();

    // If solid body surface exists outside horizon (e.g. neutron star r/rs ~ 2.42)
    if (flammState.surfaceRatio && flammState.surfaceRatio > 1 && flammState.surfaceRatio < rMaxPlot) {
      const xL = mapX(-flammState.surfaceRatio);
      const xR = mapX(flammState.surfaceRatio);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.11)';
      ctx.fillRect(xL, padTop, xR - xL, plotH);
    }

    // Draw symmetric Flamm embedding curve z(r) = 2 * sqrt(r - 1) (normalized by r_s)
    const drawBranch = (sign) => {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const steps = 100;
      for (let i = 0; i <= steps; i++) {
        // Sample densely near horizon r = 1
        const u = i / steps;
        const r = 1 + (rMaxPlot - 1) * (u * u);
        const z = 2 * Math.sqrt(Math.max(0, r - 1));
        const px = mapX(sign * r);
        const py = mapY(z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    drawBranch(1);
    drawBranch(-1);

    // Key analytical radii markers on right wing
    const markers = [
      { r: 1.5, color: '#38BDF8', label: '1.5' },
      { r: 2.598, color: '#E6EDF5', label: '2.6*' },
      { r: 3.0, color: '#2DD4BF', label: '3.0' },
    ];
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (const m of markers) {
      const z = 2 * Math.sqrt(m.r - 1);
      const px = mapX(m.r);
      const py = mapY(z);
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(m.label, px, py + 13);
    }

    // Observer dot (clamped visually to 10 r_s)
    const rPlot = Math.max(1.01, Math.min(rMaxPlot, flammState.rRatio));
    const zObs = 2 * Math.sqrt(rPlot - 1);
    const ox = mapX(rPlot);
    const oy = mapY(zObs);
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#080B10';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Footer legend
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F43F5E';
    ctx.fillText('r_s', cx, padTop + plotH + 14);
    ctx.fillStyle = '#9FB0C4';
    ctx.fillText(
      `1.5 r_s = photon sphere  ·  2.6* = shadow  ·  3.0 r_s = ISCO  ·  r = ${flammState.rRatio.toFixed(2)} r_s`,
      cx,
      height - 9,
    );
  }

  function drawHafeleKeating() {
    const padL = 48;
    const padR = 16;
    const padT = 30;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(90, height - padT - padB);

    const vals = [0, hkState.grNs, hkState.srNs, hkState.netNs, hkState.observedNs + hkState.observedErrNs, hkState.observedNs - hkState.observedErrNs];
    const minV = Math.min(...vals) * 1.18 - 20;
    const maxV = Math.max(...vals) * 1.18 + 20;
    const mapX = (frac) => padL + frac * pw;
    const mapY = (v) => padT + ((maxV - v) / (maxV - minV)) * ph;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `HAFELE-KEATING ${hkState.direction.toUpperCase()}  ·  IDEALIZED EQUATORIAL LAP (${hkState.lapHours.toFixed(1)} h)`,
      12,
      17,
    );

    // Zero line
    const y0 = mapY(0);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y0);
    ctx.lineTo(padL + pw, y0);
    ctx.stroke();

    // Axes
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.stroke();

    // Real 1971 observed uncertainty band at end of lap
    const obsTop = mapY(hkState.observedNs + hkState.observedErrNs);
    const obsBot = mapY(hkState.observedNs - hkState.observedErrNs);
    ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
    ctx.fillRect(padL, obsTop, pw, Math.max(3, obsBot - obsTop));
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.65)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, mapY(hkState.observedNs));
    ctx.lineTo(padL + pw, mapY(hkState.observedNs));
    ctx.stroke();
    ctx.setLineDash([]);

    const drawLine = (endVal, color, lineW = 2) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(mapX(0), mapY(0));
      ctx.lineTo(mapX(1), mapY(endVal));
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mapX(1), mapY(endVal), 3.6, 0, Math.PI * 2);
      ctx.fill();
    };

    drawLine(hkState.grNs, '#F59E0B', 1.8);
    drawLine(hkState.srNs, '#38BDF8', 1.8);
    drawLine(hkState.netNs, hkState.netNs < 0 ? '#F43F5E' : '#2DD4BF', 2.6);

    // Labels
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText(`${Math.round(maxV)} ns`, padL - 5, padT + 6);
    ctx.fillText('0 ns', padL - 5, y0 + 3);
    ctx.fillText(`${Math.round(minV)} ns`, padL - 5, padT + ph);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9FB0C4';
    ctx.fillText(
      `Amber: GR  ·  Cyan: SR  ·  Bold: Net (${hkState.netNs.toFixed(1)} ns)  ·  Band: 1971 Obs (${hkState.observedNs}±${hkState.observedErrNs} ns)`,
      width / 2,
      height - 10,
    );
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (mode === 'hk') drawHafeleKeating();
    else drawFlamm();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setFlamm,
    setHafeleKeating,
    destroy() {
      ro?.disconnect();
    },
  };
}
