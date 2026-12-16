/**
 * HiDPI Canvas 2D renderer comparing:
 *  - Faint dashed Lorentz coordinate contraction (MEASUREMENT)
 *  - Bright Doppler-tinted Terrell-Penrose camera wireframe (OPTICAL)
 */

export function createTerrellRenderer(canvas, terrellModule) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let state = {
    shape: 'cube', // 'cube' | 'sphere'
    beta: 0.8,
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

  function dopplerColor(factor) {
    // factor > 1 => blueshift (#38BDF8 -> #2DD4BF); factor < 1 => redshift (#F59E0B -> #F43F5E)
    if (factor >= 1.25) return '#38BDF8';
    if (factor >= 1.03) return '#2DD4BF';
    if (factor <= 0.8) return '#F43F5E';
    if (factor <= 0.97) return '#F59E0B';
    return '#E6EDF5';
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const beta = Math.max(0, Math.min(0.985, state.beta));
    const optRes = terrellModule.projectMesh({ shape: state.shape, beta, mode: 'OPTICAL', cameraDist: 22 });
    const measRes = terrellModule.projectMesh({ shape: state.shape, beta, mode: 'MEASUREMENT', cameraDist: 22 });

    const scale = Math.min(width, height) * 0.25;
    const cxL = width * 0.28;
    const cxR = width * 0.72;
    const cy = height * 0.54;

    // Header divider
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 2, 26);
    ctx.lineTo(width / 2, height - 18);
    ctx.stroke();

    // Left: MEASUREMENT (equal-time Lorentz contraction)
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText('RULER MEASUREMENT', cxL, 18);
    ctx.strokeStyle = '#7A8CA3';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    for (const [i, j] of measRes.value.edges) {
      const a = measRes.value.vertices[i];
      const b = measRes.value.vertices[j];
      ctx.beginPath();
      ctx.moveTo(cxL + a.x * scale, cy - a.y * scale);
      ctx.lineTo(cxL + b.x * scale, cy - b.y * scale);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#9FB0C4';
    ctx.fillText(`W/H = ${measRes.value.aspectRatio.toFixed(3)}`, cxL, height - 12);

    // Right: OPTICAL (Terrell-Penrose retarded camera view + Doppler color)
    ctx.fillStyle = '#2DD4BF';
    ctx.fillText('CAMERA OPTICAL (TERRELL-PENROSE)', cxR, 18);
    ctx.lineWidth = 1.8;
    for (const [i, j] of optRes.value.edges) {
      const a = optRes.value.vertices[i];
      const b = optRes.value.vertices[j];
      const avgDop = 0.5 * (a.dopplerFactor + b.dopplerFactor);
      ctx.strokeStyle = dopplerColor(avgDop);
      ctx.beginPath();
      ctx.moveTo(cxR + a.x * scale, cy - a.y * scale);
      ctx.lineTo(cxR + b.x * scale, cy - b.y * scale);
      ctx.stroke();
    }
    ctx.fillStyle = '#2DD4BF';
    ctx.fillText(
      `W/H = ${optRes.value.aspectRatio.toFixed(3)} · rot ${optRes.value.terrellRotation_deg.toFixed(1)}°`,
      cxR,
      height - 12,
    );

    // Motion arrow indicator
    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillText(`motion +x (${beta.toFixed(3)}c) →`, width / 2, height - 26);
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
