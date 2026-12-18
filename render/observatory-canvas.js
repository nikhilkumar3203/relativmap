/**
 * HiDPI Canvas 2D renderer for RelativMap's Observatory workspace.
 * Stage Obs-2 modes:
 *  - 'hr': Interactive Hertzsprung-Russell diagram separating catalog stars (solid)
 *          from optional theoretical ZAMS & post-MS evolutionary tracks (dashed).
 *  - 'evolution': Mass-dependent qualitative stellar lifecycle stage trajectory.
 */

export function createObservatoryRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;

  let state = {
    mode: 'hr', // 'hr' | 'evolution'
    stars: [],
    starAId: 'sun',
    starBId: 'sirius-a',
    showTracks: true,
    evoTrack: null,
    evoStageIdx: 0,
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

  function colorForTeff(T) {
    if (T >= 25000) return '#9BB8FF';
    if (T >= 10000) return '#C2D6FF';
    if (T >= 7500) return '#EDF2FF';
    if (T >= 5800) return '#FFF4DC';
    if (T >= 4800) return '#FFE19E';
    if (T >= 3700) return '#FFB370';
    return '#FF7E5F';
  }

  function drawHrDiagram() {
    const padL = 44;
    const padR = 16;
    const padT = 34;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    const logTMax = Math.log10(38000);
    const logTMin = Math.log10(2300);
    const logLMin = -4.8;
    const logLMax = 6.2;

    // Inverted x-axis: hot blue stars left -> cool red stars right
    const mapX = (T) => {
      const lt = Math.log10(Math.max(2300, Math.min(38000, T)));
      return padL + ((logTMax - lt) / (logTMax - logTMin)) * pw;
    };
    const mapY = (L) => {
      const ll = Math.max(logLMin, Math.min(logLMax, Math.log10(Math.max(1e-6, L))));
      return padT + ((logLMax - ll) / (logLMax - logLMin)) * ph;
    };

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText('HERTZSPRUNG–RUSSELL DIAGRAM (Log L vs Hot→Cool T_eff)', 12, 16);

    // Subtle spectral band ticks along top axis
    const spectralTicks = [
      { label: 'O', T: 32000 },
      { label: 'B', T: 18000 },
      { label: 'A', T: 9200 },
      { label: 'F', T: 6700 },
      { label: 'G', T: 5700 },
      { label: 'K', T: 4300 },
      { label: 'M', T: 3000 },
    ];
    ctx.font = '600 8.5px ui-monospace, monospace';
    for (const sp of spectralTicks) {
      const sx = mapX(sp.T);
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sx, padT);
      ctx.lineTo(sx, padT + ph);
      ctx.stroke();
      ctx.fillStyle = colorForTeff(sp.T);
      ctx.textAlign = 'center';
      ctx.fillText(sp.label, sx, padT - 4);
    }

    // Horizontal Luminosity grid lines
    for (const ll of [-4, -2, 0, 2, 4, 6]) {
      const py = mapY(Math.pow(10, ll));
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + pw, py);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'right';
      ctx.fillText(`10^${ll}`, padL - 5, py + 3);
    }

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    // Region annotations
    ctx.font = '700 8.5px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.textAlign = 'left';
    ctx.fillText('SUPERGIANTS', padL + 10, padT + 14);
    ctx.fillText('RED GIANTS', mapX(4600) - 24, mapY(250));
    ctx.fillText('WHITE DWARFS', mapX(24000) - 10, mapY(0.008));

    // Optional Theoretical ZAMS & Evolutionary Tracks (explicitly dashed)
    if (state.showTracks) {
      const drawTrack = (pts, stroke, dash = [5, 4]) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.setLineDash(dash);
        ctx.beginPath();
        pts.forEach(([T, L], i) => {
          const px = mapX(T);
          const py = mapY(L);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);
      };
      // Qualitative Zero-Age Main Sequence baseline
      drawTrack(
        [
          [32000, 120000],
          [18000, 3500],
          [10000, 40],
          [7000, 4.5],
          [5772, 1.0],
          [4400, 0.16],
          [3100, 0.004],
          [2560, 0.00055],
        ],
        'rgba(56, 189, 248, 0.45)',
        [4, 4],
      );
      // Qualitative 1 M_sun post-MS Giant -> WD track
      drawTrack(
        [
          [5772, 1.0],
          [5100, 2.2],
          [4200, 45],
          [3400, 1400],
          [30000, 3000],
          [25000, 0.05],
        ],
        'rgba(245, 158, 11, 0.42)',
        [3, 3],
      );
    }

    // Plot catalog stars (solid circles)
    let ptA = null;
    let ptB = null;
    for (const s of state.stars) {
      if (!s.teff_K || !s.luminosity_solar) continue;
      const sx = mapX(s.teff_K);
      const sy = mapY(s.luminosity_solar);
      if (s.id === state.starAId) ptA = { s, sx, sy };
      if (s.id === state.starBId) ptB = { s, sx, sy };

      ctx.fillStyle = colorForTeff(s.teff_K);
      ctx.beginPath();
      ctx.arc(sx, sy, s.id === state.starAId || s.id === state.starBId ? 5.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Connecting line A <-> B
    if (ptA && ptB && ptA.s.id !== ptB.s.id) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(ptA.sx, ptA.sy);
      ctx.lineTo(ptB.sx, ptB.sy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Highlight rings & labels
    if (ptB && ptB.s.id !== ptA?.s.id) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ptB.sx, ptB.sy, 8.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.font = '700 9.5px ui-monospace, monospace';
      ctx.textAlign = ptB.sx > width - 105 ? 'right' : 'left';
      ctx.fillText(`B: ${ptB.s.name}`, ptB.sx + (ptB.sx > width - 105 ? -10 : 10), ptB.sy + 12);
    }

    if (ptA) {
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(ptA.sx, ptA.sy, 9.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#2DD4BF';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.textAlign = ptA.sx > width - 105 ? 'right' : 'left';
      ctx.fillText(`A: ${ptA.s.name}`, ptA.sx + (ptA.sx > width - 105 ? -11 : 11), ptA.sy - 8);
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.8px ui-monospace, monospace';
    ctx.fillText(
      state.showTracks
        ? 'Solid = Catalog Stars  ·  Dashed = Theoretical ZAMS & 1 M☉ Track  ·  Hot←T_eff→Cool'
        : 'Observed/Catalog Stars Only  ·  Left = Hotter (35,000 K), Right = Cooler (2,500 K)',
      padL + pw / 2,
      height - 10,
    );
  }

  function drawEvolutionCurve() {
    const track = state.evoTrack;
    const stages = track?.stages ?? [];
    const padL = 46;
    const padR = 16;
    const padT = 30;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `EVOLUTION PATHWAY (M_init = ${track ? track.initialMass_solar.toFixed(2) : '1.00'} M☉ · Log R_star)`,
      12,
      16,
    );

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    if (!stages.length) return;
    const minLogR = -5.5;
    const maxLogR = 3.5;
    const mapX = (idx) => (stages.length <= 1 ? padL + pw / 2 : padL + (idx / (stages.length - 1)) * pw);
    const mapY = (rSol) => {
      const lr = Math.max(minLogR, Math.min(maxLogR, Math.log10(Math.max(1e-6, rSol))));
      return padT + ((maxLogR - lr) / (maxLogR - minLogR)) * ph;
    };

    for (const lr of [-4, -2, 0, 2]) {
      const py = mapY(Math.pow(10, lr));
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + pw, py);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'right';
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.fillText(`10^${lr}`, padL - 5, py + 3);
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    stages.forEach((st, idx) => {
      const px = mapX(idx);
      const py = mapY(st.rSolar);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    stages.forEach((st, idx) => {
      const px = mapX(idx);
      const py = mapY(st.rSolar);
      const active = idx === state.evoStageIdx;
      ctx.fillStyle = active ? '#2DD4BF' : colorForTeff(st.teff_K);
      ctx.beginPath();
      ctx.arc(px, py, active ? 6.5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = '#E6EDF5';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.fillStyle = active ? '#2DD4BF' : '#9FB0C4';
      ctx.font = `${active ? '700' : '600'} 8.5px ui-monospace, monospace`;
      ctx.textAlign = idx === 0 ? 'left' : idx === stages.length - 1 ? 'right' : 'center';
      ctx.fillText(st.phase.split(' (')[0], px, Math.max(padT + 10, py - 10));
    });

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.8px ui-monospace, monospace';
    ctx.fillText(`Educational Trajectory (L5 ILLUSTRATIVE) · Remnant: ${track.remnant}`, padL + pw / 2, height - 10);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (state.mode === 'evolution') drawEvolutionCurve();
    else drawHrDiagram();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return { resize, setState, draw };
}
