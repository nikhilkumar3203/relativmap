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
    shape: 'cube', // 'cube' | 'sphere' | 'grid'
    beta: 0.8,
    overlayMode: false,
    optRes: null,
    measRes: null,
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

  function dopplerColor(factor) {
    if (factor >= 1.25) return '#38BDF8';
    if (factor >= 1.03) return '#2DD4BF';
    if (factor <= 0.8) return '#F43F5E';
    if (factor <= 0.97) return '#F59E0B';
    return '#E6EDF5';
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const isClamped = state.beta > 0.985;
    const beta = Math.max(0, Math.min(0.985, state.beta));
    const optRes = state.optRes ?? terrellModule.projectMesh({ shape: state.shape, beta, mode: 'OPTICAL', cameraDist: 22 });
    const measRes = state.measRes ?? terrellModule.projectMesh({ shape: state.shape, beta, mode: 'MEASUREMENT', cameraDist: 22 });

    const scale = Math.min(width, height) * (state.overlayMode ? 0.30 : 0.25);
    const cxL = state.overlayMode ? width * 0.5 : width * 0.28;
    const cxR = state.overlayMode ? width * 0.5 : width * 0.72;
    const cy = height * 0.53;

    if (!state.overlayMode) {
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(width / 2, 26);
      ctx.lineTo(width / 2, height - 22);
      ctx.stroke();
    }

    // MEASUREMENT (equal-time Lorentz ruler contraction)
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    if (!state.overlayMode) {
      ctx.fillStyle = '#7A8CA3';
      ctx.fillText('RULER MEASUREMENT (L0/γ)', cxL, 18);
    } else {
      ctx.fillStyle = '#9FB0C4';
      ctx.fillText('OVERLAY: DASHED MEASUREMENT vs TERRELL–PENROSE OPTICAL', width / 2, 18);
    }
    ctx.strokeStyle = state.overlayMode ? 'rgba(148, 163, 184, 0.65)' : '#7A8CA3';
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

    // OPTICAL (Terrell-Penrose retarded camera appearance + Doppler color)
    if (!state.overlayMode) {
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText('CAMERA OPTICAL (TERRELL–PENROSE)', cxR, 18);
    }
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

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'center';
    if (state.overlayMode) {
      ctx.fillText(
        `Meas W/H = ${measRes.value.aspectRatio.toFixed(3)} · Opt W/H = ${optRes.value.aspectRatio.toFixed(3)} · rot ${optRes.value.terrellRotation_deg.toFixed(1)}°`,
        width / 2,
        height - 20,
      );
    } else {
      ctx.fillText(`W/H = ${measRes.value.aspectRatio.toFixed(3)}`, cxL, height - 20);
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText(
        `W/H = ${optRes.value.aspectRatio.toFixed(3)} · rot ${optRes.value.terrellRotation_deg.toFixed(1)}°`,
        cxR,
        height - 20,
      );
    }

    ctx.fillStyle = isClamped ? '#F59E0B' : '#7A8CA3';
    ctx.fillText(
      `motion +x (${beta.toFixed(3)}c) →  ·  pinhole 22R${isClamped ? '  ·  β clamped ≤ 0.985' : ''}`,
      width / 2,
      height - 7,
    );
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
