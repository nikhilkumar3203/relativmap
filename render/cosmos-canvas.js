/**
 * HiDPI Canvas 2D renderer for RelativMap's Cosmos workspace.
 * Stage 19 modes:
 *  - 'grid': Animated FLRW Comoving Expansion Grid + propagating photon showing why D_now > c * t_lookback.
 *  - 'distances': Multi-curve Cosmological Distance-vs-Redshift plotter (D_L, D_C, c*t_L, D_A).
 */

export function createCosmosRenderer(canvas, cosmology) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;

  let state = {
    mode: 'grid', // 'grid' | 'distances' | 'horizons' | 'timeline'
    presetId: 'planck-2018',
    params: null,
    zTarget: 1.0,
    progress: 1.0, // 0 = emission (a_emit), 1 = today (a = 1)
    photonTraj: null,
    curves: [],
    zMaxCurve: 6,
    history: [],
    presentAge_Gyr: 13.8,
    milestone: null,
    comparison: null,
  };

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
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

  function stopAnim() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function startAnim(onTick, onDone, durationMs = 6000) {
    if (typeof requestAnimationFrame !== 'function') return false;
    stopAnim();
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / durationMs);
      onTick?.(p);
      if (p < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
        onDone?.();
      }
    };
    rafId = requestAnimationFrame(step);
    return true;
  }

  function drawExpandingGrid() {
    const p = Math.max(0, Math.min(1, state.progress));
    const z = Math.max(0, state.zTarget);
    const aEmit = 1 / (1 + z);
    // Display scale factor smoothly expands from aDisplayEmit -> 1.0 (disclosed clamp for z > 4.55)
    const visualClamped = aEmit < 0.18;
    const visualMinScale = Math.max(0.18, aEmit);
    let actualA = aEmit + (1 - aEmit) * p;
    let chiNorm = 1 - p;
    if (Array.isArray(state.photonTraj) && state.photonTraj.length >= 2) {
      const idx = p * (state.photonTraj.length - 1);
      const i0 = Math.floor(idx);
      const i1 = Math.min(state.photonTraj.length - 1, i0 + 1);
      const t = idx - i0;
      const s0 = state.photonTraj[i0];
      const s1 = state.photonTraj[i1];
      actualA = s0.a + (s1.a - s0.a) * t;
      chiNorm = s0.chiNorm + (s1.chiNorm - s0.chiNorm) * t;
    }
    const aNorm = aEmit < 1 ? Math.max(0, Math.min(1, (actualA - aEmit) / (1 - aEmit))) : 1;
    const aCur = visualMinScale + (1 - visualMinScale) * aNorm;

    const cx = width * 0.5;
    const cy = height * 0.52;
    const baseSpan = Math.min(width, height) * 0.36;

    // Header
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `COMOVING EXPANSION GRID  ·  z=${z.toFixed(2)}  ·  a(t)=${actualA.toFixed(3)}`,
      12,
      16,
    );

    // Subtle fixed screen ruler bars near top-right for scale contrast
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width - 92, 14);
    ctx.lineTo(width - 22, 14);
    ctx.stroke();
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText('fixed screen scale', width - 22, 26);

    // Expanding comoving lattice lines
    const cells = 3;
    const halfCells = cells * aCur * (baseSpan / cells);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    for (let k = -cells; k <= cells; k += 1) {
      const offset = k * aCur * (baseSpan / cells);
      ctx.beginPath();
      ctx.moveTo(cx + offset, cy - halfCells);
      ctx.lineTo(cx + offset, cy + halfCells);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - halfCells, cy + offset);
      ctx.lineTo(cx + halfCells, cy + offset);
      ctx.stroke();
    }

    // Comoving galaxy nodes (zero local motion — riding the Hubble grid)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    for (let ix = -2; ix <= 2; ix += 1) {
      for (let iy = -2; iy <= 2; iy += 1) {
        if ((ix === 0 || ix === 2) && iy === 0) continue;
        const gx = cx + ix * aCur * (baseSpan / cells);
        const gy = cy + iy * aCur * (baseSpan / cells);
        ctx.beginPath();
        ctx.arc(gx, gy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Observer (Us at chi=0) vs Target Galaxy (comoving chi = 2 lattice units)
    const obsX = cx;
    const targetX = cx + 2 * aCur * (baseSpan / cells);

    // Connecting baseline showing stretching proper separation
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(obsX, cy);
    ctx.lineTo(targetX, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target Galaxy (emits photon at p=0 toward Observer as space behind photon also expands)
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(targetX, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Observer dot
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(obsX, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Photon wavepacket traveling along FLRW null geodesic chi(t) across expanding grid
    const photonX = obsX + chiNorm * (targetX - obsX);
    const waveLenPx = 4 + 9 * p; // Illustrative wavelength stretching along flight
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(photonX, cy - 12, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(photonX - waveLenPx, cy - 12);
    ctx.lineTo(photonX + waveLenPx, cy - 12);
    ctx.stroke();

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2DD4BF';
    ctx.fillText('Observer', obsX, cy + 19);
    ctx.fillStyle = '#F59E0B';
    ctx.fillText(`Galaxy z=${z >= 100 ? z.toFixed(0) : z.toFixed(1)}`, targetX, cy + 19);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(p >= 0.99 ? 'Photon arrived (stretched 1+z)' : `Null geodesic χ(t)=${chiNorm.toFixed(2)}`, Math.max(70, Math.min(width - 70, photonX)), cy - 22);

    ctx.fillStyle = visualClamped ? '#F59E0B' : '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.2px ui-monospace, monospace';
    ctx.fillText(
      visualClamped
        ? `Visual grid clamped a_min≥0.18 (true a_emit=${aEmit.toFixed(4)}) · No explosion center · Observable ≠ entire universe`
        : 'No explosion center · Observable ≠ entire universe · Grid stretches behind & ahead of light',
      cx,
      height - 10,
    );
  }

  function drawDistanceCurves() {
    const curves = state.curves ?? [];
    const padL = 46;
    const padR = 16;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);
    const zMax = Math.max(1, state.zMaxCurve || 6);

    const maxY = Math.max(
      1,
      ...curves.map((pt) => Math.max(pt.dl_Gly || 0, pt.dc_Gly || 0, pt.lt_Gly || 0)),
    );

    const mapX = (z) => padL + (z / zMax) * pw;
    const mapY = (gly) => padT + (1 - gly / (maxY * 1.08)) * ph;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`COSMOLOGICAL DISTANCES vs REDSHIFT (Gly, 0..${zMax})`, 12, 16);

    // Subtle axes & grid
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.16)';
    ctx.lineWidth = 0.7;
    for (let i = 1; i <= 4; i += 1) {
      const yVal = (maxY * i) / 4;
      const py = mapY(yVal);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + pw, py);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'right';
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.fillText(`${yVal.toFixed(0)}`, padL - 5, py + 3);
    }

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    const drawSeries = (key, color, dashed = false) => {
      if (!curves.length) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      curves.forEach((pt, idx) => {
        const px = mapX(pt.z);
        const py = mapY(pt[key]);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawSeries('dl_Gly', '#F59E0B', false);
    drawSeries('dc_Gly', '#2DD4BF', false);
    drawSeries('lt_Gly', '#94A3B8', true);
    drawSeries('da_Gly', '#38BDF8', false);

    // Highlight current zTarget
    const zCur = Math.max(0, Math.min(zMax, state.zTarget));
    const curX = mapX(zCur);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    if (cosmology && state.params) {
      const curD = cosmology.cosmologicalDistances(zCur, state.params).value;
      const markers = [
        { val: curD.luminosityDistance_Gly, color: '#F59E0B' },
        { val: curD.comovingDistance_Gly, color: '#2DD4BF' },
        { val: curD.lightTravelDistance_Gly, color: '#94A3B8' },
        { val: curD.angularDiameterDistance_Gly, color: '#38BDF8' },
      ];
      for (const m of markers) {
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(curX, mapY(m.val), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Legend
    const legend = [
      { label: 'D_L (Lum)', color: '#F59E0B' },
      { label: 'D_C (Now)', color: '#2DD4BF' },
      { label: 'c·t_L', color: '#94A3B8' },
      { label: 'D_A (Ang)', color: '#38BDF8' },
    ];
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    let lx = padL + 8;
    for (const item of legend) {
      ctx.fillStyle = item.color;
      ctx.fillRect(lx, padT + 6, 8, 3);
      ctx.fillText(item.label, lx + 11, padT + 10);
      lx += 66;
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.fillText(`Redshift z (0 → ${zMax})  ·  D_A peaks near z≈1.6!`, padL + pw / 2, height - 10);
  }

  function drawHorizonsCone() {
    const pts = (state.history ?? []).filter((pt) => Number.isFinite(pt.age_Gyr));
    const padL = 44;
    const padR = 16;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    const tNow = state.presentAge_Gyr ?? 13.8;
    const maxT = Math.max(tNow * 1.15, ...pts.map((p) => p.age_Gyr || 0), 1);
    const maxD = Math.max(
      10,
      ...pts.map((p) => Math.max(p.properParticleHorizon_Gly || 0, p.properEventHorizon_Gly || 0, p.hubbleRadius_Gly || 0, p.lightConeProper_Gly || 0)),
    );

    const mapD = (d) => padL + (d / (maxD * 1.05)) * pw;
    const mapT = (t) => padT + (1 - t / (maxT * 1.04)) * ph;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText('OBSERVABLE HORIZONS & PAST LIGHT CONE (Gly vs Gyr)', 12, 16);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    // Horizontal line at Today (t0)
    if (Number.isFinite(tNow)) {
      const yNow = mapT(tNow);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, yNow);
      ctx.lineTo(padL + pw, yNow);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.fillText(`Now (${tNow.toFixed(1)} Gyr)`, padL + 6, yNow - 4);
    }

    const drawCurve = (getter, color, dashed = false) => {
      let started = false;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.0;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (const p of pts) {
        const val = getter(p);
        if (val === null || val === undefined || !Number.isFinite(val)) continue;
        const px = mapD(val);
        const py = mapT(p.age_Gyr);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      if (started) ctx.stroke();
      ctx.setLineDash([]);
    };

    drawCurve((p) => p.properParticleHorizon_Gly, '#2DD4BF', false);
    drawCurve((p) => p.hubbleRadius_Gly, '#F59E0B', false);
    drawCurve((p) => p.properEventHorizon_Gly, '#F43F5E', true);
    drawCurve((p) => (p.a <= 1.0001 ? p.lightConeProper_Gly : null), '#38BDF8', false);

    // Plot active target z emission point on the past light cone
    if (cosmology && state.params) {
      const zCur = Math.max(0, state.zTarget);
      const d = cosmology.cosmologicalDistances(zCur, state.params).value;
      const dEmitGly = (d.properDistanceAtEmission_Mpc / d.comovingDistance_Mpc || 0) * d.comovingDistance_Gly;
      if (d.ageAtZ_Gyr !== null && Number.isFinite(dEmitGly)) {
        const ex = mapD(zCur === 0 ? 0 : dEmitGly);
        const ey = mapT(d.ageAtZ_Gyr);
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#070B14';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    const leg = [
      { label: 'Particle H.', color: '#2DD4BF' },
      { label: 'Light Cone', color: '#38BDF8' },
      { label: 'Hubble R_H', color: '#F59E0B' },
      { label: 'Event H.', color: '#F43F5E' },
    ];
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    let lx = padL + 6;
    for (const it of leg) {
      ctx.fillStyle = it.color;
      ctx.fillRect(lx, padT + 5, 8, 3);
      ctx.fillText(it.label, lx + 11, padT + 9);
      lx += 70;
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.fillText('Proper Distance (Gly)  ·  Light cone peaks right on R_H!', padL + pw / 2, height - 10);
  }

  function drawTimelineCurve() {
    const pts = (state.history ?? []).filter((pt) => Number.isFinite(pt.age_Gyr));
    const padL = 44;
    const padR = 16;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    const maxT = Math.max(15, ...pts.map((p) => p.age_Gyr || 0));
    const maxA = Math.max(1.5, ...pts.map((p) => p.a || 0));
    const mapT = (t) => padL + (t / (maxT * 1.04)) * pw;
    const mapA = (a) => padT + (1 - a / (maxA * 1.05)) * ph;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText('COSMIC SCALE FACTOR EVOLUTION a(t)', 12, 16);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    // Dashed Today marker (a = 1)
    const yOne = mapA(1);
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, yOne);
    ctx.lineTo(padL + pw, yOne);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#2DD4BF';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText('a = 1 (Present)', padL + 6, yOne - 4);

    if (pts.length) {
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = mapT(p.age_Gyr);
        const py = mapA(p.a);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    if (state.milestone && Number.isFinite(state.milestone.age_Gyr)) {
      const m = state.milestone;
      const mx = mapT(Math.min(maxT, m.age_Gyr));
      const my = mapA(Math.min(maxA, m.a));
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.textAlign = 'left';
      ctx.font = '600 9.5px ui-monospace, monospace';
      ctx.fillText(m.shortLabel, Math.min(width - 120, mx + 8), Math.max(30, my - 6));
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillText('Cosmic Time t (Gyr)  ·  Deceleration -> Dark-Energy Acceleration', padL + pw / 2, height - 10);
  }

  function drawComparisonCurves() {
    const cmp = state.comparison;
    const padL = 46;
    const padR = 16;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);
    const zMax = Math.max(1, cmp?.zMaxCurve || 6);

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`MODEL COMPARISON: COMOVING D_C(z) IN Gly (0..${zMax})`, 12, 16);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    const aCurve = cmp?.modelA?.valid ? cmp.modelA.curve : [];
    const bCurve = cmp?.modelB?.valid ? cmp.modelB.curve : [];
    if (!aCurve.length && !bCurve.length) {
      ctx.fillStyle = '#F43F5E';
      ctx.textAlign = 'center';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.fillText('Invalid FLRW parameter domain (H^2 <= 0 turnaround)', padL + pw / 2, padT + ph / 2);
      return;
    }

    const maxY = Math.max(
      1,
      ...aCurve.map((pt) => pt.dc_Gly || 0),
      ...bCurve.map((pt) => pt.dc_Gly || 0),
    );
    const mapX = (z) => padL + (z / zMax) * pw;
    const mapY = (gly) => padT + (1 - gly / (maxY * 1.08)) * ph;

    for (let i = 1; i <= 4; i += 1) {
      const yVal = (maxY * i) / 4;
      const py = mapY(yVal);
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.16)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + pw, py);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'right';
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.fillText(`${yVal.toFixed(0)}`, padL - 5, py + 3);
    }

    const strokeCurve = (pts, color, dashed = false) => {
      if (!pts.length) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      if (dashed) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const px = mapX(pt.z);
        const py = mapY(pt.dc_Gly);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    strokeCurve(bCurve, '#F59E0B', true);
    strokeCurve(aCurve, '#2DD4BF', false);

    const zCur = Math.max(0, Math.min(zMax, state.zTarget));
    const curX = mapX(zCur);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    if (cmp?.modelA?.valid && zCur <= zMax) {
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(curX, mapY(cmp.modelA.dist.comovingDistance_Gly), 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (cmp?.modelB?.valid && zCur <= zMax) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(curX, mapY(cmp.modelB.dist.comovingDistance_Gly), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2DD4BF';
    ctx.fillRect(padL + 8, padT + 6, 10, 3);
    ctx.fillText(`Model A: ${cmp?.modelA?.params?.modelName?.split(' (')[0] ?? 'Invalid'}`, padL + 22, padT + 10);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(padL + 8, padT + 20, 10, 3);
    ctx.fillText(`Model B: ${cmp?.modelB?.params?.modelName?.split(' (')[0] ?? 'Reference'}`, padL + 22, padT + 24);

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.fillText(`Redshift z (0 -> ${zMax})  ·  Compare H0, Ωm, ΩΛ & w0 trajectories`, padL + pw / 2, height - 10);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (state.mode === 'distances') drawDistanceCurves();
    else if (state.mode === 'horizons') drawHorizonsCone();
    else if (state.mode === 'timeline') drawTimelineCurve();
    else if (state.mode === 'compare') drawComparisonCurves();
    else drawExpandingGrid();
  }

  function destroy() {
    stopAnim();
    ro?.disconnect();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return { resize, setState, startAnim, stopAnim, draw, destroy };
}
