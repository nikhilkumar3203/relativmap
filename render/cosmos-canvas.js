import {
  createOrbitCameraController,
  createUnifiedPointerController,
  projectPoint3D,
} from './visual-engine.js';

/**
 * HiDPI Canvas 2D renderer for RelativMap's Cosmos workspace.
 * Stage 19 modes + v9 3D Comoving Lattice:
 *  - 'grid': Orbitable 3D FLRW Comoving Expansion Lattice + propagating photon showing why D_now > c * t_lookback.
 *  - 'distances': Multi-curve Cosmological Distance-vs-Redshift plotter (D_L, D_C, c*t_L, D_A).
 */

export function createCosmosRenderer(canvas, cosmology) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;

  const gridCamera = createOrbitCameraController({
    lonDeg: 34,
    latDeg: 24,
    zoom: 1.0,
    minZoom: 0.72,
    maxZoom: 2.8,
    baseDistance: 4.2,
    fovDeg: 40,
  });

  let state = {
    mode: 'grid', // 'grid' | 'distances' | 'horizons' | 'timeline' | 'wedge' | 'filament' | 'compare'
    presetId: 'planck-2018',
    params: null,
    zTarget: 1.0,
    progress: 1.0, // 0 = emission (a_emit), 1 = today (a = 1)
    photonTraj: null,
    curves: [],
    zMaxCurve: 6,
    distRangeMode: 'auto', // 'auto' | '6' | '20' | 'log1100'
    transitions: null,
    activeDist: null,
    history: [],
    presentAge_Gyr: 13.8,
    horizonLayers: { ph: true, eh: true, rh: true },
    horScrubA: null,
    horActivePt: null,
    hasFiniteParticleHorizon: true,
    hasFiniteEventHorizon: true,
    milestone: null,
    wedgeGalaxies: [],
    comparison: null,
    cmpMetric: 'dc', // 'dc' | 'da' | 'dl' | 'hz' | 'at'
    cmpHistA: [],
    cmpHistB: [],
  };
  let lastPlot = null;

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
    const basis = gridCamera.getBasis();
    const fovDeg = gridCamera.getState().fovDeg;
    const proj = (v) => projectPoint3D(v, { basis, width, height, fovDeg, panX: 0, panY: 6 });
    const halfSpan = 0.95 * aCur;
    const step = halfSpan;

    // Header
    ctx.font = '600 11px ui-monospace, monospace';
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
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'right';
    ctx.font = '600 10.5px ui-monospace, monospace';
    ctx.fillText('L5 · fixed scale · Drag 3D', width - 14, 27);

    // 3D Expanding Comoving Cubic Lattice [-1..+1]^3
    const idxList = [-1, 0, 1];
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = 1;
    for (const a of idxList) {
      for (const b of idxList) {
        const lines3D = [
          [[-halfSpan, a * step, b * step], [halfSpan, a * step, b * step]],
          [[a * step, -halfSpan, b * step], [a * step, halfSpan, b * step]],
          [[a * step, b * step, -halfSpan], [a * step, b * step, halfSpan]],
        ];
        for (const [p0Raw, p1Raw] of lines3D) {
          const p0 = proj(p0Raw);
          const p1 = proj(p1Raw);
          if (!p0 || !p1) continue;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
    }

    // Comoving galaxy nodes riding the 3D Hubble grid (zero peculiar motion)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.52)';
    for (const ix of idxList) {
      for (const iy of idxList) {
        for (const iz of idxList) {
          if (iy === 0 && iz === 0 && (ix === 0 || ix === 1)) continue;
          const gp = proj([ix * step, iy * step, iz * step]);
          if (!gp) continue;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Observer (Us at chi=0, origin) vs Target Galaxy (comoving +X lattice edge)
    const obsPt = proj([0, 0, 0]) || { x: cx, y: cy };
    const tgtWorldX = step * 1.0;
    const tgtPt = proj([tgtWorldX, 0, 0]) || { x: cx + 70 * aCur, y: cy };

    // Connecting proper separation baseline stretching with a(t)
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.52)';
    ctx.lineWidth = 1.7;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(obsPt.x, obsPt.y);
    ctx.lineTo(tgtPt.x, tgtPt.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target Galaxy (emits photon at p=0 toward Observer as space behind photon expands)
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(tgtPt.x, tgtPt.y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Observer dot
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(obsPt.x, obsPt.y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Photon wavepacket traveling along FLRW null geodesic chi(t) in 3D comoving lattice
    const photPt = proj([chiNorm * tgtWorldX, 0, 0]) || {
      x: obsPt.x + chiNorm * (tgtPt.x - obsPt.x),
      y: obsPt.y + chiNorm * (tgtPt.y - obsPt.y),
    };
    const waveLenPx = 4 + 9 * p; // Illustrative wavelength stretching along flight
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(photPt.x, photPt.y - 11, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(photPt.x - waveLenPx, photPt.y - 11);
    ctx.lineTo(photPt.x + waveLenPx, photPt.y - 11);
    ctx.stroke();

    ctx.font = '600 10.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2DD4BF';
    ctx.fillText('Observer', obsPt.x, obsPt.y + 18);
    ctx.fillStyle = '#F59E0B';
    ctx.fillText(`Galaxy z=${z >= 100 ? z.toFixed(0) : z.toFixed(1)}`, tgtPt.x, tgtPt.y + 18);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(p >= 0.99 ? 'Photon arrived (stretched 1+z)' : `Null geodesic χ(t)=${chiNorm.toFixed(2)}`, Math.max(70, Math.min(width - 70, photPt.x)), photPt.y - 21);

    ctx.fillStyle = visualClamped ? '#F59E0B' : '#94A3B8';
    ctx.textAlign = 'center';
    ctx.font = '600 10.5px ui-monospace, monospace';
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
    const padB = 38;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);
    const zMax = Math.max(1, state.zMaxCurve || 6);
    const isLog = state.distRangeMode === 'log1100';

    const maxY = Math.max(
      1,
      ...curves.map((pt) => Math.max(pt.dl_Gly || 0, pt.dc_Gly || 0, pt.lt_Gly || 0, pt.da_Gly || 0)),
    );
    const yCap = isLog ? Math.max(10, ...curves.map((pt) => Math.max(pt.dc_Gly || 0, pt.lt_Gly || 0, pt.da_Gly || 0))) * 1.15 : maxY * 1.08;

    const logDenom = Math.log10(1 + zMax);
    const mapX = (z) => {
      const zClamped = Math.max(0, Math.min(zMax, z));
      if (isLog) return padL + (Math.log10(1 + zClamped) / logDenom) * pw;
      return padL + (zClamped / zMax) * pw;
    };
    const mapY = (gly) => padT + (1 - Math.min(yCap, Math.max(0, gly)) / yCap) * ph;

    lastPlot = { mode: 'distances', padL, padR, padT, padB, pw, ph, zMax, isLog };

    ctx.font = '600 11px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `COSMOLOGICAL DISTANCES vs REDSHIFT (Gly, ${isLog ? 'log 0..1100' : `0..${zMax}`})`,
      12,
      16,
    );
    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'right';
    ctx.font = '700 10.5px ui-monospace, monospace';
    ctx.fillText('[L4 NUMERICAL]', width - 10, 16);

    // Subtle axes & Y grid
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.16)';
    ctx.lineWidth = 0.7;
    for (let i = 1; i <= 4; i += 1) {
      const yVal = (yCap * i) / 4;
      const py = mapY(yVal);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + pw, py);
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'right';
      ctx.font = '600 10.5px ui-monospace, monospace';
      ctx.fillText(`${yVal.toFixed(0)}`, padL - 5, py + 3);
    }

    // X-axis ticks
    const xTicks = isLog
      ? [0, 1, 2, 6, 20, 100, 1090]
      : zMax <= 7
        ? [0, 1, 2, 3, 4, 5, 6]
        : [0, 5, 10, 15, zMax];
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 10.5px ui-monospace, monospace';
    for (const tk of xTicks) {
      if (tk > zMax) continue;
      const tx = mapX(tk);
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.18)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(tx, padT + ph);
      ctx.lineTo(tx, padT + ph + 4);
      ctx.stroke();
      ctx.fillText(`${tk}`, tx, padT + ph + 13);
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
      let started = false;
      for (const pt of curves) {
        const val = pt[key];
        if (!Number.isFinite(val)) continue;
        if (isLog && key === 'dl_Gly' && val > yCap * 1.05) continue;
        const px = mapX(pt.z);
        const py = mapY(val);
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

    drawSeries('dl_Gly', '#F59E0B', false);
    drawSeries('dc_Gly', '#2DD4BF', false);
    drawSeries('lt_Gly', '#94A3B8', true);
    drawSeries('da_Gly', '#38BDF8', false);

    // Pin D_A turnaround peak from transitions helper (exact golden-section peak)
    const tr = state.transitions;
    if (tr && Number.isFinite(tr.zTurn) && Number.isFinite(tr.dAMaxGly) && tr.zTurn <= zMax) {
      const pkX = mapX(tr.zTurn);
      const pkY = mapY(tr.dAMaxGly);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(pkX, pkY);
      ctx.lineTo(pkX, padT + ph);
      ctx.stroke();
      ctx.setLineDash([]);

      // Diamond pin
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#070B14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pkX, pkY - 5.5);
      ctx.lineTo(pkX + 5.5, pkY);
      ctx.lineTo(pkX, pkY + 5.5);
      ctx.lineTo(pkX - 5.5, pkY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const pinLbl = `D_A peak z=${tr.zTurn.toFixed(2)} (${tr.dAMaxGly.toFixed(2)} Gly)`;
      ctx.font = '700 8.5px ui-monospace, monospace';
      ctx.fillStyle = '#7DD3FC';
      const placeRight = pkX < padL + pw * 0.56;
      ctx.textAlign = placeRight ? 'left' : 'right';
      ctx.fillText(pinLbl, placeRight ? pkX + 8 : pkX - 8, Math.max(padT + 26, pkY - 8));
    }

    // Highlight current zTarget
    const zCur = Math.max(0, Math.min(zMax, state.zTarget));
    const curX = mapX(zCur);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    const curD = state.activeDist
      ?? (cosmology && state.params ? cosmology.cosmologicalDistances(zCur, state.params).value : null);
    if (curD) {
      const markers = [
        { val: curD.luminosityDistance_Gly, color: '#F59E0B', clip: isLog && curD.luminosityDistance_Gly > yCap },
        { val: curD.comovingDistance_Gly, color: '#2DD4BF', clip: false },
        { val: curD.lightTravelDistance_Gly, color: '#94A3B8', clip: false },
        { val: curD.angularDiameterDistance_Gly, color: '#38BDF8', clip: false },
      ];
      for (const m of markers) {
        if (m.clip || !Number.isFinite(m.val)) continue;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(curX, mapY(m.val), 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#070B14';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Legend
    const legend = [
      { label: isLog ? 'D_L (clipped)' : 'D_L (Lum)', color: '#F59E0B' },
      { label: 'D_C (Now)', color: '#2DD4BF' },
      { label: 'c·t_L', color: '#94A3B8' },
      { label: 'D_A (Ang)', color: '#38BDF8' },
    ];
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.textAlign = 'left';
    let lx = padL + 6;
    for (const item of legend) {
      ctx.fillStyle = item.color;
      ctx.fillRect(lx, padT + 6, 8, 3);
      ctx.fillText(item.label, lx + 11, padT + 10);
      lx += isLog ? 76 : 66;
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 10.5px ui-monospace, monospace';
    ctx.fillText(
      `Tap or drag curve horizontally to scrub z (0 → ${zMax})${isLog ? ' · log(1+z)' : ''}`,
      padL + pw / 2,
      height - 8,
    );
  }

  function drawHorizonsCone() {
    const pts = (state.history ?? []).filter((pt) => Number.isFinite(pt.age_Gyr));
    const layers = state.horizonLayers || { ph: true, eh: true, rh: true };
    const padL = 44;
    const padR = 16;
    const padT = 28;
    const padB = 38;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    const tNow = state.presentAge_Gyr ?? 13.8;
    const maxT = Math.max(tNow * 1.15, ...pts.map((p) => p.age_Gyr || 0), 1);
    const maxD = Math.max(
      10,
      ...pts.map((p) => Math.max(
        layers.ph ? (p.properParticleHorizon_Gly || 0) : 0,
        layers.eh ? (p.properEventHorizon_Gly || 0) : 0,
        layers.rh ? (p.hubbleRadius_Gly || 0) : 0,
        p.lightConeProper_Gly || 0,
      )),
    );

    const mapD = (d) => padL + (d / (maxD * 1.05)) * pw;
    const mapT = (t) => padT + (1 - t / (maxT * 1.04)) * ph;

    lastPlot = { mode: 'horizons', padL, padR, padT, padB, pw, ph, maxT, maxD, pts };

    ctx.font = '600 11px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText('OBSERVABLE HORIZONS & PAST LIGHT CONE (Gly vs Gyr)', 12, 16);
    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'right';
    ctx.font = '700 10.5px ui-monospace, monospace';
    ctx.fillText('[L4 NUMERICAL]', width - 10, 16);

    // Subtle Y age ticks
    ctx.font = '600 10.5px ui-monospace, monospace';
    ctx.textAlign = 'right';
    for (let i = 1; i <= 3; i += 1) {
      const tVal = (maxT * i) / 4;
      const ty = mapT(tVal);
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(padL, ty);
      ctx.lineTo(padL + pw, ty);
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(`${tVal.toFixed(0)}`, padL - 5, ty + 3);
    }

    // Subtle X distance ticks
    ctx.textAlign = 'center';
    for (let i = 0; i <= 3; i += 1) {
      const dVal = (maxD * i) / 3;
      const dx = mapD(dVal);
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(`${dVal.toFixed(0)}`, dx, padT + ph + 14);
    }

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
      ctx.textAlign = 'left';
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

    if (layers.ph) drawCurve((p) => p.properParticleHorizon_Gly, '#2DD4BF', false);
    if (layers.rh) drawCurve((p) => p.hubbleRadius_Gly, '#F59E0B', false);
    if (layers.eh) drawCurve((p) => p.properEventHorizon_Gly, '#F43F5E', true);
    drawCurve((p) => (p.a <= 1.0001 ? p.lightConeProper_Gly : null), '#38BDF8', false);

    // Highlight active scrubbed epoch / emission point on past light cone
    let markerPt = state.horActivePt;
    if (!markerPt && cosmology && state.params) {
      const zCur = Math.max(0, state.zTarget);
      const d = cosmology.cosmologicalDistances(zCur, state.params).value;
      const dEmitGly = zCur === 0 ? 0 : d.comovingDistance_Gly / (1 + zCur);
      const hubVal = cosmology.hubbleAtRedshift(zCur, state.params).value;
      if (d.ageAtZ_Gyr !== null && Number.isFinite(dEmitGly)) {
        markerPt = {
          a: 1 / (1 + zCur),
          z: zCur,
          age_Gyr: d.ageAtZ_Gyr,
          dEmit_Gly: dEmitGly,
          hubbleRadius_Gly: hubVal.hubbleRadius_Gly,
          isSuperluminal: dEmitGly > hubVal.hubbleRadius_Gly,
        };
      }
    }
    if (markerPt && Number.isFinite(markerPt.age_Gyr)) {
      const ey = mapT(markerPt.age_Gyr);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, ey);
      ctx.lineTo(padL + pw, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      if (layers.rh && Number.isFinite(markerPt.hubbleRadius_Gly)) {
        const rhX = mapD(markerPt.hubbleRadius_Gly);
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(rhX, ey, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (markerPt.a <= 1.0001 && Number.isFinite(markerPt.dEmit_Gly)) {
        const ex = mapD(markerPt.dEmit_Gly);
        ctx.fillStyle = markerPt.isSuperluminal ? '#F43F5E' : '#38BDF8';
        ctx.beginPath();
        ctx.arc(ex, ey, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#070B14';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.font = '700 8.5px ui-monospace, monospace';
        ctx.textAlign = ex < padL + pw * 0.65 ? 'left' : 'right';
        ctx.fillStyle = markerPt.isSuperluminal ? '#FDA4AF' : '#7DD3FC';
        const lbl = markerPt.isSuperluminal
          ? `a=${markerPt.a.toFixed(2)} · v_rec>c (outside R_H)`
          : `a=${markerPt.a.toFixed(2)} · D_emit=${markerPt.dEmit_Gly.toFixed(1)} Gly`;
        ctx.fillText(lbl, ex < padL + pw * 0.65 ? ex + 8 : ex - 8, Math.max(padT + 24, ey - 6));
      } else {
        ctx.font = '700 8.5px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(`Future a=${markerPt.a.toFixed(2)} (t=${markerPt.age_Gyr.toFixed(1)} Gyr)`, padL + 8, Math.max(padT + 24, ey - 6));
      }
    }

    const leg = [
      { label: state.hasFiniteParticleHorizon === false ? 'Particle ∞' : 'Particle H.', color: '#2DD4BF', on: layers.ph },
      { label: 'Light Cone', color: '#38BDF8', on: true },
      { label: 'Hubble R_H', color: '#F59E0B', on: layers.rh },
      { label: state.hasFiniteEventHorizon === false ? 'Event ∞' : 'Event H.', color: '#F43F5E', on: layers.eh },
    ];
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.textAlign = 'left';
    let lx = padL + 4;
    for (const it of leg) {
      ctx.fillStyle = it.on ? it.color : 'rgba(100, 116, 139, 0.45)';
      ctx.fillRect(lx, padT + 5, 8, 3);
      ctx.fillText(it.label, lx + 11, padT + 9);
      lx += 70;
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText('Proper Distance (Gly) · Tap epoch or drag horizontally to scrub a', padL + pw / 2, height - 8);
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

  function drawGalaxyWedge() {
    const gals = Array.isArray(state.wedgeGalaxies) ? state.wedgeGalaxies : [];
    const cx = width * 0.5;
    const cy = height * 0.56;
    const maxR = Math.max(60, Math.min(width * 0.44, height * 0.40));

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`REAL CATALOG REDSHIFT WEDGE (${gals.length} CURATED GALAXIES)`, 12, 16);

    ctx.font = '700 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#2DD4BF';
    ctx.textAlign = 'right';
    ctx.fillText('NO SDSS/DESI BULK DATA · REAL ONLY', width - 12, 16);

    // Log-distance rings: 1 Mly, 100 Mly, 1 Gly, 10 Gly, 40 Gly
    const ringVals = [0.001, 0.1, 1, 10, 40];
    const logMax = Math.log10(1 + 45);
    const mapR = (gly) => Math.max(4, (Math.log10(1 + Math.max(0, gly)) / logMax) * maxR);

    for (const rv of ringVals) {
      const rr = mapR(rv);
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.2)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.font = '600 7.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(rv < 1 ? `${Math.round(rv * 1000)} Mly` : `${rv} Gly`, cx + rr + 3, cy - 2);
    }

    // RA radial spokes (0h, 6h, 12h, 18h)
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillStyle = '#64748B';
    for (const [deg, lbl] of [[0, '0h'], [90, '6h'], [180, '12h'], [270, '18h']]) {
      const th = (deg * Math.PI) / 180 - Math.PI / 2;
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(th) * maxR, cy + Math.sin(th) * maxR);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(lbl, cx + Math.cos(th) * (maxR + 12), cy + Math.sin(th) * (maxR + 12) + 3);
    }

    // Plot ONLY actual catalog galaxies
    gals.forEach((g) => {
      const distGly = Number.isFinite(g.distGly) ? Math.max(0, g.distGly) : 0;
      const rr = mapR(distGly);
      const th = ((Number(g.ra_deg) || 0) * Math.PI) / 180 - Math.PI / 2;
      const px = cx + Math.cos(th) * rr;
      const py = cy + Math.sin(th) * rr;
      const isBlueshift = g.redshift < 0;
      const color = g.redshift >= 1 ? '#F43F5E' : isBlueshift ? '#38BDF8' : g.id === 'milky-way' ? '#2DD4BF' : '#F59E0B';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, g.id === 'milky-way' ? 4.2 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#070B14';
      ctx.lineWidth = 1;
      ctx.stroke();

      if (['milky-way', 'andromeda-m31', 'm87-galaxy', 'ic-1101', 'quasar-3c273', 'gn-z11', 'jades-gs-z14-0'].includes(g.id)) {
        ctx.font = '600 7.6px ui-monospace, monospace';
        ctx.fillStyle = '#CBD5E1';
        ctx.textAlign = px >= cx ? 'left' : 'right';
        ctx.fillText(g.shortName || g.name.split(' (')[0], px >= cx ? px + 5 : px - 5, py + 3);
      }
    });

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillText('Polar RA vs log(1+D_C) · Source: data/observatory-catalog.json · Blue=local z<0 peculiar motion', cx, height - 8);
  }

  function drawFilamentSchematic() {
    const aRaw = Number(state.milestone?.a ?? 1.0);
    const aVis = Math.max(0.35, Math.min(1.35, Math.pow(Math.max(0.05, aRaw), 0.32)));
    const cx = width * 0.5;
    const cy = height * 0.52;
    const span = Math.min(width, height) * 0.36;

    // Deterministic seeded procedural nodes (NEVER presented as survey data!)
    const nodes = [];
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 22; i += 1) {
      const ang = nextRand() * Math.PI * 2;
      const rad = (0.18 + 0.82 * Math.sqrt(nextRand())) * span;
      nodes.push({
        x: cx + Math.cos(ang) * rad * aVis,
        y: cy + Math.sin(ang) * rad * aVis,
        mass: 2 + nextRand() * 3.5,
      });
    }

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#F59E0B';
    ctx.textAlign = 'left';
    ctx.fillText('L5 EDUCATIONAL_VISUAL — Procedural schematic (NOT SDSS/DESI)', 12, 16);

    // Subtle filament edges between nearby nodes
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.lineWidth = 1.2;
    const maxEdge = span * 0.62 * aVis;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        if (d < maxEdge) {
          ctx.beginPath();
          ctx.moveTo(nodes[i].x, nodes[i].y);
          ctx.lineTo(nodes[j].x, nodes[j].y);
          ctx.stroke();
        }
      }
    }
    for (const n of nodes) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.mass, 0, Math.PI * 2);
      ctx.fill();
    }

    // Unremovable bottom watermark badge
    ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
    ctx.textAlign = 'center';
    ctx.font = '700 8.5px ui-monospace, monospace';
    ctx.fillText(
      `WATERMARK: L5 EDUCATIONAL_VISUAL · Seeded filament illustration · a=${aRaw < 0.001 ? aRaw.toExponential(1) : aRaw.toFixed(3)} · NOT real survey data`,
      cx,
      height - 8,
    );
  }

  function drawComparisonCurves() {
    const cmp = state.comparison;
    const metric = state.cmpMetric || 'dc';
    const padL = 48;
    const padR = 16;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);
    const zMax = Math.max(1, cmp?.zMaxCurve || 6);

    const metaMap = {
      dc: { title: `COMOVING D_C(z) IN Gly (0..${zMax})`, key: 'dc_Gly', unit: 'Gly', yFmt: (v) => v.toFixed(0), xLabel: `Redshift z (0 -> ${zMax})` },
      da: { title: `ANGULAR-DIAMETER D_A(z) IN Gly (0..${zMax})`, key: 'da_Gly', unit: 'Gly', yFmt: (v) => v.toFixed(1), xLabel: `Redshift z (0 -> ${zMax})` },
      dl: { title: `LUMINOSITY D_L(z) IN Gly (0..${zMax})`, key: 'dl_Gly', unit: 'Gly', yFmt: (v) => v.toFixed(0), xLabel: `Redshift z (0 -> ${zMax})` },
      hz: { title: `HUBBLE RATE H(z) IN km/s/Mpc (0..${zMax})`, key: 'H_km_s_Mpc', unit: 'km/s/Mpc', yFmt: (v) => v.toFixed(0), xLabel: `Redshift z (0 -> ${zMax})` },
      at: { title: 'SCALE FACTOR EVOLUTION a(t) (Gyr)', key: 'a', unit: 'a', yFmt: (v) => v.toFixed(2), xLabel: 'Cosmic Time t (Gyr)' },
    };
    const meta = metaMap[metric] ?? metaMap.dc;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`MODEL COMPARISON: ${meta.title}`, 12, 16);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    if (metric === 'at') {
      const hA = (state.cmpHistA ?? []).filter((pt) => Number.isFinite(pt.age_Gyr) && Number.isFinite(pt.a));
      const hB = (state.cmpHistB ?? []).filter((pt) => Number.isFinite(pt.age_Gyr) && Number.isFinite(pt.a));
      if (!hA.length && !hB.length) {
        ctx.fillStyle = '#F43F5E';
        ctx.textAlign = 'center';
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillText('No finite Big Bang age trajectory for selected models', padL + pw / 2, padT + ph / 2);
        return;
      }
      const maxT = Math.max(15, ...hA.map((p) => p.age_Gyr), ...hB.map((p) => p.age_Gyr));
      const maxA = Math.max(1.5, ...hA.map((p) => p.a), ...hB.map((p) => p.a));
      const mapX = (t) => padL + (t / (maxT * 1.04)) * pw;
      const mapY = (a) => padT + (1 - a / (maxA * 1.08)) * ph;

      for (let i = 1; i <= 4; i += 1) {
        const yVal = (maxA * i) / 4;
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
        ctx.fillText(meta.yFmt(yVal), padL - 5, py + 3);
      }
      const strokeHist = (pts, color, dashed) => {
        if (!pts.length) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        if (dashed) ctx.setLineDash([5, 3]);
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const px = mapX(pt.age_Gyr);
          const py = mapY(pt.a);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);
      };
      strokeHist(hB, '#F59E0B', true);
      strokeHist(hA, '#2DD4BF', false);
    } else {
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
        ...aCurve.map((pt) => pt[meta.key] || 0),
        ...bCurve.map((pt) => pt[meta.key] || 0),
      );
      const mapX = (z) => padL + (z / zMax) * pw;
      const mapY = (val) => padT + (1 - val / (maxY * 1.08)) * ph;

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
        ctx.fillText(meta.yFmt(yVal), padL - 5, py + 3);
      }

      const strokeCurve = (pts, color, dashed = false) => {
        if (!pts.length) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        if (dashed) ctx.setLineDash([5, 3]);
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const px = mapX(pt.z);
          const py = mapY(pt[meta.key] || 0);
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

      const valFromModel = (m) => {
        if (!m?.valid) return null;
        if (metric === 'da') return m.dist.angularDiameterDistance_Gly;
        if (metric === 'dl') return m.dist.luminosityDistance_Gly;
        if (metric === 'hz') return m.dist.H_km_s_Mpc;
        return m.dist.comovingDistance_Gly;
      };
      const valA = valFromModel(cmp?.modelA);
      const valB = valFromModel(cmp?.modelB);
      if (Number.isFinite(valA) && zCur <= zMax) {
        ctx.fillStyle = '#2DD4BF';
        ctx.beginPath();
        ctx.arc(curX, mapY(valA), 4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (Number.isFinite(valB) && zCur <= zMax) {
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(curX, mapY(valB), 4, 0, Math.PI * 2);
        ctx.fill();
      }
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
    ctx.fillText(`${meta.xLabel}  ·  Compare H0, Ωm, ΩΛ & w0 trajectories`, padL + pw / 2, height - 10);
  }

  function mapPointerToTarget(localX, localY, { axis = 'tap', requireInside = true } = {}) {
    if (!lastPlot) return null;
    const { mode, padL, padT, pw, ph } = lastPlot;
    if (requireInside) {
      if (localX < padL - 10 || localX > padL + pw + 10 || localY < padT - 10 || localY > padT + ph + 10) {
        return null;
      }
    }
    if (mode === 'distances') {
      const u = Math.max(0, Math.min(1, (localX - padL) / pw));
      const zVal = lastPlot.isLog ? Math.pow(1 + lastPlot.zMax, u) - 1 : u * lastPlot.zMax;
      return { mode: 'distances', z: zVal };
    }
    if (mode === 'horizons' && Array.isArray(lastPlot.pts) && lastPlot.pts.length >= 2) {
      const pts = lastPlot.pts;
      if (axis === 'dragX') {
        const u = Math.max(0, Math.min(1, (localX - padL) / pw));
        const aMin = pts[0].a;
        const aMax = pts[pts.length - 1].a;
        return { mode: 'horizons', a: aMin + u * (aMax - aMin) };
      }
      const uT = 1 - Math.max(0, Math.min(1, (localY - padT) / ph));
      const tVal = uT * (lastPlot.maxT * 1.04);
      let best = pts[0];
      let bestDiff = Math.abs(pts[0].age_Gyr - tVal);
      for (let i = 1; i < pts.length; i += 1) {
        const diff = Math.abs(pts[i].age_Gyr - tVal);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = pts[i];
        }
      }
      return { mode: 'horizons', a: best.a };
    }
    return null;
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (state.mode === 'distances') {
      drawDistanceCurves();
    } else if (state.mode === 'horizons') {
      drawHorizonsCone();
    } else {
      lastPlot = null;
      if (state.mode === 'timeline') drawTimelineCurve();
      else if (state.mode === 'wedge') drawGalaxyWedge();
      else if (state.mode === 'filament') drawFilamentSchematic();
      else if (state.mode === 'compare') drawComparisonCurves();
      else drawExpandingGrid();
    }
  }

  const gridPtrCtrl = createUnifiedPointerController(canvas, {
    tapSlopPx: 10,
    dragSlopPx: 4,
    capturePointer: false,
    onDrag({ dx, dy }) {
      if (state.mode !== 'grid') return;
      gridCamera.orbitBy(-dx * 0.45, dy * 0.45);
      draw();
    },
    onPinch({ scaleFactor }) {
      if (state.mode !== 'grid') return;
      gridCamera.zoomBy(scaleFactor);
      draw();
    },
    onWheel({ deltaY }) {
      if (state.mode !== 'grid') return;
      gridCamera.zoomBy(deltaY < 0 ? 1.12 : 0.89);
      draw();
    },
  });

  function getGridCameraState() {
    return gridCamera.getState();
  }

  function resetGridCamera() {
    gridCamera.reset({ instant: true });
    draw();
  }

  function destroy() {
    stopAnim();
    gridPtrCtrl?.destroy();
    ro?.disconnect();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    startAnim,
    stopAnim,
    draw,
    mapPointerToTarget,
    getGridCameraState,
    resetGridCamera,
    destroy,
  };
}

/**
 * Bare-Node DPR-safe Canvas 2D stacked energy-density evolution chart:
 * Ω_r(a), Ω_m(a), Ω_Λ(a), Ω_k(a) across log10(a) with transition epoch pins.
 */
export function drawOmegaHistoryChart(canvas, { points = [], transitions = null, activeA = 1.0 } = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const rect = canvas.parentElement?.getBoundingClientRect?.();
  const w = Math.max(180, rect?.width || canvas.width || 320);
  const h = Math.max(90, rect?.height || canvas.height || 128);
  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const valid = points.filter((p) => p.valid !== false && Number.isFinite(p.a) && p.a > 0);
  const padL = 34;
  const padR = 10;
  const padT = 18;
  const padB = 22;
  const pw = Math.max(60, w - padL - padR);
  const ph = Math.max(40, h - padT - padB);

  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = '#9FB0C4';
  ctx.textAlign = 'left';
  ctx.fillText('COMPOSITION Ω(a): Radiation · Matter · Λ · Curvature', 8, 12);

  if (valid.length < 2) {
    ctx.fillStyle = '#F43F5E';
    ctx.textAlign = 'center';
    ctx.fillText('Invalid Ω(a) domain', padL + pw / 2, padT + ph / 2);
    return false;
  }

  const lMin = Math.log10(valid[0].a);
  const lMax = Math.log10(valid[valid.length - 1].a);
  const span = Math.max(1e-6, lMax - lMin);
  const mapX = (a) => padL + ((Math.log10(Math.max(valid[0].a, Math.min(valid[valid.length - 1].a, a))) - lMin) / span) * pw;
  const mapY = (frac) => padT + (1 - Math.max(0, Math.min(1, frac))) * ph;

  // Compute normalized positive-stacked layers (for visual area stability)
  const layers = [
    { key: 'omegaR', color: 'rgba(236, 72, 153, 0.72)' },
    { key: 'omegaM', color: 'rgba(56, 189, 248, 0.72)' },
    { key: 'omegaLambda', color: 'rgba(45, 212, 191, 0.72)' },
    { key: 'omegaK', color: 'rgba(245, 158, 11, 0.68)' },
  ];
  const totals = valid.map((p) => {
    const s = Math.max(0, p.omegaR) + Math.max(0, p.omegaM) + Math.max(0, p.omegaLambda) + Math.max(0, Math.abs(p.omegaK));
    return s > 0 ? s : 1;
  });
  const base = new Array(valid.length).fill(0);
  for (const lyr of layers) {
    const next = valid.map((p, idx) => {
      const v = lyr.key === 'omegaK' ? Math.abs(p.omegaK) : Math.max(0, p[lyr.key]);
      return base[idx] + v / totals[idx];
    });
    ctx.fillStyle = lyr.color;
    ctx.beginPath();
    for (let i = 0; i < valid.length; i += 1) {
      const px = mapX(valid[i].a);
      const py = mapY(next[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = valid.length - 1; i >= 0; i -= 1) {
      ctx.lineTo(mapX(valid[i].a), mapY(base[i]));
    }
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < valid.length; i += 1) base[i] = next[i];
  }

  // Transition vertical markers
  const markers = [
    { z: transitions?.zEqMR, label: 'eq m-r', color: '#F9A8D4' },
    { z: transitions?.zAcc, label: 'z_acc', color: '#FDE68A' },
    { z: transitions?.zEqML, label: 'eq m-Λ', color: '#99F6E4' },
  ];
  ctx.font = '700 7.5px ui-monospace, monospace';
  for (const m of markers) {
    if (!Number.isFinite(m.z) || m.z < -0.99) continue;
    const ma = 1 / (1 + m.z);
    if (ma < valid[0].a || ma > valid[valid.length - 1].a) continue;
    const mx = mapX(ma);
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(mx, padT);
    ctx.lineTo(mx, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = m.color;
    ctx.textAlign = 'center';
    ctx.fillText(m.label, Math.max(padL + 16, Math.min(w - 18, mx)), padT + ph + 10);
  }

  // Active milestone cursor
  if (Number.isFinite(activeA) && activeA > 0) {
    const ax = mapX(activeA);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax, padT);
    ctx.lineTo(ax, padT + ph);
    ctx.stroke();
  }

  // Axes ticks
  ctx.fillStyle = '#64748B';
  ctx.font = '600 7.5px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText('100%', padL - 3, padT + 6);
  ctx.fillText('50%', padL - 3, padT + ph / 2 + 3);
  ctx.fillText('0%', padL - 3, padT + ph);
  ctx.textAlign = 'center';
  ctx.fillText('a=10⁻⁴', padL + 10, h - 2);
  ctx.fillText('a=1', mapX(1), h - 2);
  return true;
}
