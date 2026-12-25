import {
  createOrbitCameraController,
  createUnifiedPointerController,
  projectPoint3D,
} from './visual-engine.js';
import { CONSTELLATION_DEFS } from './starfield.js';

/**
 * HiDPI Canvas 2D renderer for RelativMap's Observatory workspace.
 * Stage Obs-2 modes + v9 3D Celestial Sphere:
 *  - 'hr': Interactive Hertzsprung-Russell diagram separating catalog stars (solid)
 *          from optional theoretical ZAMS & post-MS evolutionary tracks (dashed).
 *  - 'sky': Orbitable 3D ICRS J2000 Celestial Sphere + optional Gaia/HIP2 log10 parallax depth.
 *  - 'evolution': Mass-dependent qualitative stellar lifecycle stage trajectory.
 */

export function createObservatoryRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let hitTargets = [];

  const skyCamera = createOrbitCameraController({
    lonDeg: -75,
    latDeg: 14,
    zoom: 1.0,
    minZoom: 0.65,
    maxZoom: 3.4,
    baseDistance: 3.4,
    fovDeg: 40,
  });

  function icrsToVec3(raDeg, decDeg, radius = 1) {
    const ra = ((Number(raDeg) || 0) * Math.PI) / 180;
    const dec = ((Number(decDeg) || 0) * Math.PI) / 180;
    const c = Math.cos(dec);
    return [radius * c * Math.cos(ra), radius * c * Math.sin(ra), radius * Math.sin(dec)];
  }

  let state = {
    mode: 'hr', // 'hr' | 'sky' | 'evolution' | 'exoplanets' | 'galaxies' | 'extremes' | 'multimessenger' | 'datapacks'
    stars: [],
    starAId: 'sun',
    starBId: 'sirius-a',
    showTracks: true,
    showSkyGrid: true,
    showEcliptic: true,
    showConstellations: true,
    showParallaxDepth: false,
    gridOpacity: 0.25,
    evoTrack: null,
    evoStageIdx: 0,
    evoProgress: null,
    exoSystemPlanets: [],
    activePlanetId: 'trappist-1-e',
    exoTimeDays: 0,
    galaxyPoints: [],
    galaxyAId: 'm87-galaxy',
    galaxyBId: 'andromeda-m31',
    obsAppearance: null,
    obsApertureLabel: 'HST 2.4 m',
    obsAperture_m: 2.4,
    obsWavelength_nm: 550,
    extremeObj: null,
    extremeData: null,
    extShowAccretion: false,
    extScaleRefs: [],
    mmEvent: null,
    mmChannelKey: 'gw',
    mmPhoton: null,
    dpSummary: null,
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

  function getHitTarget(px, py, maxDist = 24) {
    let best = null;
    let bestD = maxDist;
    for (const t of hitTargets) {
      if (t.rect) {
        if (px >= t.rect.x && px <= t.rect.x + t.rect.w && py >= t.rect.y && py <= t.rect.y + t.rect.h) {
          return t;
        }
        continue;
      }
      const d = Math.hypot(px - t.x, py - t.y);
      const limit = Math.max(t.r ?? 0, maxDist);
      if (d <= limit && d <= bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  function getHitTargets() {
    return hitTargets.map((t) => ({ ...t }));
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
      hitTargets.push({ kind: 'star', id: s.id, x: sx, y: sy, r: 10 });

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
        ? 'Solid = Catalog (Tap dot) · Dashed = Theoretical ZAMS & 1 M☉ Track · Hot←T_eff→Cool'
        : 'Observed/Catalog Stars Only (Tap dot) · Left = Hotter (35,000 K), Right = Cooler',
      padL + pw / 2,
      height - 10,
    );
  }

  function interpolateEvoStage(stages, progress) {
    if (!stages.length) return null;
    const clamped = Math.max(0, Math.min(stages.length - 1, progress));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(stages.length - 1, i0 + 1);
    const t = clamped - i0;
    const a = stages[i0];
    const b = stages[i1];
    const lerpLog = (va, vb) => {
      const la = Math.log10(Math.max(1e-12, va));
      const lb = Math.log10(Math.max(1e-12, vb));
      return Math.pow(10, la + (lb - la) * t);
    };
    return {
      idx: Math.round(clamped),
      frac: clamped,
      rSolar: lerpLog(a.rSolar, b.rSolar),
      teff_K: lerpLog(a.teff_K, b.teff_K),
      lSolar: lerpLog(a.lSolar, b.lSolar),
      phase: (t < 0.5 ? a : b).phase,
    };
  }

  function drawEvolutionCurve() {
    const track = state.evoTrack;
    const stages = track?.stages ?? [];
    const hasInset = width >= 300 && height >= 170;
    const padL = 46;
    const padR = hasInset ? Math.min(136, Math.round(width * 0.28)) : 16;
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
    const prog = Number.isFinite(state.evoProgress) ? state.evoProgress : state.evoStageIdx;
    const cur = interpolateEvoStage(stages, prog);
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
      hitTargets.push({ kind: 'evoStage', id: String(idx), x: px, y: py, r: 16 });
      ctx.fillStyle = active ? '#2DD4BF' : colorForTeff(st.teff_K);
      ctx.beginPath();
      ctx.arc(px, py, active ? 5.5 : 3.8, 0, Math.PI * 2);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = '#E6EDF5';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.fillStyle = active ? '#2DD4BF' : '#9FB0C4';
      ctx.font = `${active ? '700' : '600'} 8px ui-monospace, monospace`;
      ctx.textAlign = idx === 0 ? 'left' : idx === stages.length - 1 ? 'right' : 'center';
      ctx.fillText(st.phase.split(' (')[0].slice(0, 14), px, Math.max(padT + 10, py - 9));
    });

    // Live animated marker along Log R track
    if (cur) {
      const mx = mapX(cur.frac);
      const my = mapY(cur.rSolar);
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx, my, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Right-hand dual inset: Mini HR trajectory + Log-scaled star-globe schematic
    if (hasInset && cur) {
      const ix = padL + pw + 12;
      const iw = width - ix - 10;
      const hrH = Math.round(ph * 0.56);
      const hrY = padT;

      ctx.fillStyle = 'rgba(8, 16, 28, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(ix, hrY, iw, hrH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#9FB0C4';
      ctx.font = '700 7.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('INSET HR (T← / L↑)', ix + 5, hrY + 11);

      const hLogTMax = Math.log10(120000);
      const hLogTMin = Math.log10(800);
      const hLogLMin = -5.5;
      const hLogLMax = 9.5;
      const hMapX = (T) => {
        const lt = Math.log10(Math.max(800, Math.min(120000, T)));
        return ix + 6 + ((hLogTMax - lt) / (hLogTMax - hLogTMin)) * (iw - 12);
      };
      const hMapY = (L) => {
        const ll = Math.max(hLogLMin, Math.min(hLogLMax, Math.log10(Math.max(1e-6, L))));
        return hrY + 16 + ((hLogLMax - ll) / (hLogLMax - hLogLMin)) * Math.max(20, hrH - 22);
      };
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      stages.forEach((st, idx) => {
        const hx = hMapX(st.teff_K);
        const hy = hMapY(st.lSolar);
        if (idx === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = colorForTeff(cur.teff_K);
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(hMapX(cur.teff_K), hMapY(cur.lSolar), 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bottom-right live blackbody star globe (log-scaled schematic)
      const gTop = hrY + hrH + 8;
      const gH = Math.max(44, padT + ph - gTop);
      ctx.fillStyle = 'rgba(8, 16, 28, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(ix, gTop, iw, gH);
      ctx.fill();
      ctx.stroke();

      const normR = (Math.log10(Math.max(1e-5, cur.rSolar)) + 5.5) / 9.0;
      const maxGlobeR = Math.max(10, Math.min(iw, gH) * 0.34);
      const globeR = Math.max(3.5, Math.min(maxGlobeR, 4 + normR * (maxGlobeR - 4)));
      const gx = ix + iw * 0.5;
      const gy = gTop + gH * 0.54;
      const isBH = cur.phase.toLowerCase().includes('black hole');
      ctx.fillStyle = isBH ? '#020408' : colorForTeff(cur.teff_K);
      ctx.beginPath();
      ctx.arc(gx, gy, globeR, 0, Math.PI * 2);
      ctx.fill();
      if (isBH) {
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.fillStyle = '#9FB0C4';
      ctx.font = '700 7.2px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(isBH ? 'BH (LOG)' : 'LOG-R DISC', gx, gTop + 11);
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.8px ui-monospace, monospace';
    ctx.fillText(`Educational Trajectory (L5 ILLUSTRATIVE) · Tap nodes or Play · Remnant: ${track.remnant.split(' (')[0]}`, padL + pw / 2, height - 10);
  }

  function drawExoplanetSystem() {
    const sysPlanets = [...(state.exoSystemPlanets ?? [])].sort((a, b) => a.semiMajorAxis_au - b.semiMajorAxis_au);
    const active = sysPlanets.find((p) => p.id === state.activePlanetId) ?? sysPlanets[0];
    const cx = width * 0.5;
    const cy = height * 0.52;
    const maxR = Math.min(width * 0.43, height * 0.38);

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `SYSTEM ORBITS: ${active ? active.hostName.toUpperCase() : 'EXOPLANET'} (${sysPlanets.length} known)`,
      12,
      16,
    );

    if (!active) return;

    const maxAu = Math.max(0.02, ...sysPlanets.map((p) => p.semiMajorAxis_au));
    // Square-root radial scaling reveals inner compact planets while preserving order
    const scaleAu = (auVal) => 22 + Math.sqrt(Math.max(0, auVal) / maxAu) * (maxR - 22);

    // Subtle temperate insolation zone band (main-sequence hosts ONLY — never pulsar hosts!)
    const isPulsarHost = active.discoveryMethod === 'Pulsar Timing' || active.insolation_earth === null;
    if (!isPulsarHost) {
      const hostLumEst = Math.pow(active.hostRadius_solar, 2) * Math.pow(active.hostTeff_K / 5772, 4);
      const rInnerAu = Math.sqrt(hostLumEst / 1.5);
      const rOuterAu = Math.sqrt(hostLumEst / 0.25);
      if (rInnerAu < maxAu * 1.4) {
        const rxIn = Math.min(maxR, scaleAu(rInnerAu));
        const rxOut = Math.min(maxR, scaleAu(rOuterAu));
        if (rxOut > rxIn + 2) {
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.14)';
          ctx.lineWidth = Math.max(2, rxOut - rxIn);
          ctx.beginPath();
          ctx.arc(cx, cy, (rxIn + rxOut) * 0.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // Host star dot
    ctx.fillStyle = colorForTeff(active.hostTeff_K);
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();

    // Orbits & planet markers
    sysPlanets.forEach((p, idx) => {
      const rPx = scaleAu(p.semiMajorAxis_au);
      const isSel = p.id === active.id;
      const e = Math.min(0.6, p.eccentricity || 0);
      const ryPx = rPx * Math.sqrt(1 - e * e);
      const cOffset = rPx * e;

      ctx.strokeStyle = isSel ? '#2DD4BF' : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = isSel ? 2.0 : 1.0;
      ctx.beginPath();
      ctx.ellipse(cx - cOffset, cy, rPx, ryPx, 0, 0, Math.PI * 2);
      ctx.stroke();

      const baseAngle = (idx * 1.15) - 0.55;
      const periodD = Math.max(0.1, Number(p.period_days) || 10);
      const angle = baseAngle + ((state.exoTimeDays || 0) / periodD) * Math.PI * 2;
      const px = cx - cOffset + rPx * Math.cos(angle);
      const py = cy + ryPx * Math.sin(angle);
      const dotR = isSel ? 5.6 : 3.8;
      hitTargets.push({ kind: 'planet', id: p.id, x: px, y: py, r: 12 });

      ctx.fillStyle = isSel ? '#2DD4BF' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(px, py, dotR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isSel ? '#E6EDF5' : '#94A3B8';
      ctx.font = `${isSel ? '700' : '600'} 9px ui-monospace, monospace`;
      ctx.textAlign = px >= cx ? 'left' : 'right';
      const shortName = p.name.replace(p.hostName, '').trim() || p.name;
      ctx.fillText(`${shortName} (${p.semiMajorAxis_au.toFixed(3)} AU)`, px + (px >= cx ? 7 : -7), py + 3);
    });

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText(
      isPulsarHost
        ? 'Sqrt radial AU scale · Tap planet dot · Non-blackbody pulsar wind (no HZ band)'
        : 'Sqrt radial AU scale · Tap planet dot · Teal band = 0.25–1.5× Earth flux (NOT habitability)',
      cx,
      height - 10,
    );
  }

  function galaxyColorForKind(kind) {
    if (kind === 'spiral') return '#38BDF8';
    if (kind === 'elliptical') return '#F59E0B';
    if (kind === 'lenticular') return '#A855F7';
    if (kind === 'irregular') return '#2DD4BF';
    if (kind === 'quasar') return '#EC4899';
    return '#94A3B8';
  }

  function formatAngScale(arcsec) {
    if (!Number.isFinite(arcsec) || arcsec <= 0) return '—';
    if (arcsec >= 60) return `${(arcsec / 60).toFixed(2)}'`;
    if (arcsec >= 0.1) return `${arcsec.toFixed(2)}"`;
    return `${(arcsec * 1000).toFixed(2)} mas`;
  }

  function drawGalaxiesChart() {
    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);

    const pts = state.galaxyPoints || [];
    const padL = 56;
    const padR = 20;
    const padT = 32;
    const splitY = Math.round(height * 0.62);
    const plotW = Math.max(120, width - padL - padR);
    const plotH = Math.max(70, splitY - padT - 26);

    // Upper plot: Distance (D_L Mpc log scale: 0.005 .. 200000 Mpc) vs Physical Diameter (kpc: 0.3 .. 200)
    const minLogD = Math.log10(0.005);
    const maxLogD = Math.log10(250000);
    const minLogKpc = Math.log10(0.3);
    const maxLogKpc = Math.log10(200);

    const xForD = (dMpc) => {
      const ld = Math.log10(Math.max(0.005, Math.min(250000, dMpc)));
      return padL + ((ld - minLogD) / (maxLogD - minLogD)) * plotW;
    };
    const yForKpc = (kpc) => {
      const lk = Math.log10(Math.max(0.3, Math.min(200, kpc)));
      return padT + plotH - ((lk - minLogKpc) / (maxLogKpc - minLogKpc)) * plotH;
    };

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 9px ui-monospace, monospace';

    [0.01, 1, 100, 10000, 100000].forEach((d) => {
      const x = xForD(d);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.textAlign = 'center';
      const lbl = d >= 1000 ? `${d / 1000} Gpc` : `${d} Mpc`;
      ctx.fillText(lbl, x, padT + plotH + 13);
    });

    [1, 10, 100].forEach((kpc) => {
      const y = yForKpc(kpc);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(`${kpc} kpc`, padL - 6, y + 3);
    });

    ctx.fillStyle = '#9FB1C8';
    ctx.textAlign = 'left';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillText('CATALOG GALAXIES: LUMINOSITY DISTANCE D_L vs PHYSICAL SIZE', padL, 18);

    pts.forEach((g) => {
      if (!(g.plotDL_Mpc > 0) || !(g.diameter_kpc > 0)) return;
      const x = xForD(g.plotDL_Mpc);
      const y = yForKpc(g.diameter_kpc);
      const isA = g.id === state.galaxyAId;
      const isB = g.id === state.galaxyBId;
      const col = galaxyColorForKind(g.kind);
      const r = isA ? 6.5 : isB ? 5.5 : 3.6;

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      hitTargets.push({ kind: 'galaxy', id: g.id, x, y, r: 12 });

      if (isA || isB) {
        ctx.strokeStyle = isA ? '#2DD4BF' : '#F59E0B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = isA ? '#E6EDF5' : '#FCD34D';
        ctx.font = '700 9.5px ui-monospace, monospace';
        ctx.textAlign = x > width * 0.68 ? 'right' : 'left';
        const dx = x > width * 0.68 ? -11 : 11;
        ctx.fillText(`${isA ? '[A]' : '[B]'} ${g.name.split('(')[0].trim()}`, x + dx, y + (isA ? -4 : 9));
      }
    });

    // Lower section: Schematic Aperture Diffraction + Hubble Morphology Class Icon (NOT telescope photo)
    const obs = state.obsAppearance;
    const activeGal = pts.find((g) => g.id === state.galaxyAId) ?? pts[0] ?? null;
    const hasMorphBox = width >= 310;
    const morphW = hasMorphBox ? 98 : 0;
    const morphGap = hasMorphBox ? 8 : 0;
    const boxTop = splitY + 6;
    const boxH = Math.max(58, height - boxTop - 22);
    const gaugeW = Math.max(120, plotW - morphW - morphGap);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.fillStyle = 'rgba(13, 25, 42, 0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(padL, boxTop, gaugeW, boxH);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'left';
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillText(`DIFFRACTION GAUGE (SCHEMATIC) · ${state.obsApertureLabel} @ ${state.obsWavelength_nm} nm`, padL + 8, boxTop + 14);

    if (obs) {
      // Log scale from 0.00001 arcsec (10 uas) to 100000 arcsec (~28 deg)
      const minA = -5;
      const maxA = 5;
      const barX = padL + 10;
      const barW = Math.max(80, gaugeW - 20);
      const mapA = (arcsec) => {
        const la = Math.log10(Math.max(1e-5, Math.min(1e5, arcsec)));
        return ((la - minA) / (maxA - minA)) * barW;
      };

      const angW = mapA(obs.angularArcsec);
      const diffW = mapA(obs.diffractionLimit_arcsec);

      const y1 = boxTop + 24;
      ctx.fillStyle = 'rgba(45, 212, 191, 0.24)';
      ctx.fillRect(barX, y1, angW, 9);
      ctx.fillStyle = '#2DD4BF';
      ctx.fillRect(barX, y1, Math.min(barW, Math.max(3, angW)), 9);

      const y2 = boxTop + 39;
      ctx.fillStyle = obs.isResolvedByAperture ? '#F59E0B' : '#EF4444';
      ctx.fillRect(barX, y2, Math.min(barW, Math.max(3, diffW)), 9);

      ctx.fillStyle = '#E6EDF5';
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(
        `θ=${formatAngScale(obs.angularArcsec)} | 1.22λ/D=${formatAngScale(obs.diffractionLimit_arcsec)} | ${obs.isResolvedByAperture ? 'RESOLVED' : 'UNRESOLVED'}`,
        barX,
        Math.min(boxTop + boxH - 6, y2 + 22),
      );
    }

    if (hasMorphBox && activeGal) {
      const mx = padL + gaugeW + morphGap;
      const mcx = mx + morphW * 0.5;
      const mcy = boxTop + boxH * 0.52;
      const col = galaxyColorForKind(activeGal.kind);
      ctx.fillStyle = 'rgba(13, 25, 42, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(mx, boxTop, morphW, boxH);
      ctx.fill();
      ctx.stroke();

      // Schematic Hubble morphology silhouette (strictly class icon, NOT photo!)
      if (activeGal.kind === 'spiral') {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        for (let arm = 0; arm < 2; arm += 1) {
          ctx.beginPath();
          for (let s = 0; s <= 18; s += 1) {
            const t = s / 18;
            const ang = arm * Math.PI + t * 2.5;
            const rr = 3 + t * 18;
            const px = mcx + Math.cos(ang) * rr;
            const py = mcy + Math.sin(ang) * rr * 0.65;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.fillStyle = '#FFF4DC';
        ctx.beginPath();
        ctx.arc(mcx, mcy, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeGal.kind === 'elliptical') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(mcx, mcy, 20, 12, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FCD34D';
        ctx.beginPath();
        ctx.ellipse(mcx, mcy, 9, 5.5, -0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeGal.kind === 'lenticular') {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(mcx, mcy, 24, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.beginPath();
        ctx.arc(mcx, mcy, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeGal.kind === 'irregular') {
        ctx.fillStyle = 'rgba(45, 212, 191, 0.35)';
        [[-8, -3, 7], [2, -6, 6], [9, 3, 7], [-3, 6, 5], [1, 1, 6]].forEach(([dx, dy, rr]) => {
          ctx.beginPath();
          ctx.arc(mcx + dx, mcy + dy, rr, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (activeGal.kind === 'quasar') {
        ctx.strokeStyle = '#EC4899';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mcx - 18, mcy - 12);
        ctx.lineTo(mcx + 18, mcy + 12);
        ctx.stroke();
        ctx.fillStyle = '#FDF2F8';
        ctx.beginPath();
        ctx.arc(mcx, mcy, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // dwarf diffuse cluster
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
        [[-6, -2, 2.2], [4, -4, 1.8], [1, 3, 2.4], [-3, 4, 1.6], [7, 2, 1.5], [-1, -5, 1.4]].forEach(([dx, dy, rr]) => {
          ctx.beginPath();
          ctx.arc(mcx + dx, mcy + dy, rr, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.fillStyle = col;
      ctx.font = '700 7.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(activeGal.kind.toUpperCase(), mcx, boxTop + 12);
      ctx.fillStyle = '#7A8CA3';
      ctx.font = '600 6.8px ui-monospace, monospace';
      ctx.fillText('Class schematic', mcx, boxTop + boxH - 5);
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillText('Tap dot to select · Class schematic — NOT individual photo · Blue=Spiral Amber=Ellip Purple=Lent Teal=Irr Pink=QSO', width * 0.5, height - 6);
  }

  function drawExtremesDiagram() {
    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);
    const obj = state.extremeObj;
    const data = state.extremeData;
    if (!obj || !data) return;

    const cx = width * 0.36;
    const cy = height * 0.5;
    const maxR = Math.min(width * 0.28, height * 0.38);

    ctx.fillStyle = '#9FB1C8';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`COMPACT & HORIZON ANATOMY (SCHEMATIC): ${obj.name.toUpperCase()}`, 18, 22);

    if (data.isBlackHole) {
      // Normalize against prograde ISCO (<= 6 r_g = 3 r_s) so outer rings always fit nicely
      const scaleR = (rM) => (rM / Math.max(data.isco_m, data.rs_m * 3.1)) * maxR;
      const rsPx = Math.max(10, scaleR(data.rs_m));
      const rPlusPx = Math.max(8, scaleR(data.rPlus_m));
      const phPx = scaleR(data.photon_m);
      const iscoPx = Math.min(maxR * 1.05, scaleR(data.isco_m));

      // Ergosphere faint dashed outer boundary at r_s
      if (data.spinChi > 0.01) {
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, rsPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Optional illustrative accretion-glow ring (explicitly NOT GRMHD simulation!)
      if (state.extShowAccretion) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.34)';
        ctx.lineWidth = Math.max(4, Math.min(12, maxR * 0.16));
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(iscoPx, phPx * 1.45), Math.max(iscoPx, phPx * 1.45) * 0.34, -0.22, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Outer Event Horizon r_+
      ctx.fillStyle = '#020408';
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rPlusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Photon sphere r_ph+
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, phPx, 0, Math.PI * 2);
      ctx.stroke();

      // Prograde ISCO
      ctx.strokeStyle = '#2DD4BF';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, iscoPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Right-side legend panel
      const lx = Math.max(cx + maxR + 22, width * 0.62);
      ctx.textAlign = 'left';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.fillStyle = '#EF4444';
      ctx.fillText(`● Event Horizon r_+`, lx, 70);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText(`○ Photon Orbit r_ph+`, lx, 95);
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText(`◌ Prograde ISCO`, lx, 120);
      ctx.fillStyle = '#A855F7';
      ctx.fillText(`◌ Ergosphere (eq. r_s)`, lx, 145);

      ctx.fillStyle = data.spaghettifiesOutsideHorizon ? '#EF4444' : '#2DD4BF';
      ctx.font = '700 10.5px ui-monospace, monospace';
      ctx.fillText(
        data.spaghettifiesOutsideHorizon ? 'TIDAL: SPAGHETTIFIES >10g OUTSIDE' : 'TIDAL: GENTLE AT HORIZON (<10g)',
        lx,
        185,
      );
      ctx.fillStyle = '#E6EDF5';
      ctx.font = '600 9.5px ui-monospace, monospace';
      ctx.fillText(`Horizon (2m): ${data.horizonTidal_g.toExponential(2)} g`, lx, 204);
      ctx.fillText(`Kerr Spin a*: ${data.spinChi.toFixed(3)}`, lx, 222);
    } else {
      // Compact Degenerate Remnant: Neutron Star / Magnetar / White Dwarf
      const bodyR = Math.min(maxR * 0.85, Math.max(24, maxR * 0.72));
      const rsFrac = Math.min(0.95, Math.max(0.08, data.compactness));
      const rsPx = bodyR * rsFrac;

      ctx.fillStyle = obj.category === 'magnetar' ? 'rgba(168, 85, 247, 0.25)' : obj.category === 'white-dwarf' ? 'rgba(226, 232, 240, 0.25)' : 'rgba(56, 189, 248, 0.28)';
      ctx.strokeStyle = obj.category === 'magnetar' ? '#A855F7' : obj.category === 'white-dwarf' ? '#E2E8F0' : '#38BDF8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner dashed r_s reference (schematic fraction)
      ctx.strokeStyle = '#EF4444';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, rsPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const lx = Math.max(cx + bodyR + 22, width * 0.62);
      ctx.textAlign = 'left';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.fillStyle = '#38BDF8';
      ctx.fillText(`● Surface R = ${obj.radius_km} km`, lx, 75);
      ctx.fillStyle = '#EF4444';
      ctx.fillText(`◌ Schwarzschild r_s = ${data.rs_km.toFixed(2)} km`, lx, 100);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText(`Compactness r_s/R: ${data.compactness.toFixed(4)}`, lx, 125);
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText(`Surface Redshift z: ${data.gravRedshiftZ.toFixed(4)}`, lx, 150);
      if (data.equatorialSpeed_overC !== null) {
        ctx.fillStyle = '#E6EDF5';
        ctx.fillText(`Equator Spin v/c: ${(data.equatorialSpeed_overC * 100).toFixed(2)}% c`, lx, 175);
      }
      if (obj.bField_T) {
        ctx.fillStyle = '#A855F7';
        ctx.fillText(`B-Field: ${obj.bField_T.toExponential(1)} T`, lx, 200);
      }
    }

    // Compact-object scale comparison strip (Sirius B vs Crab Pulsar vs Sgr A* log10 r_s & R)
    const refs = state.extScaleRefs ?? [];
    if (refs.length > 0 && height >= 200) {
      const stripY = height - 48;
      const sx0 = 18;
      const sw = Math.max(120, width - 36);
      ctx.fillStyle = 'rgba(13, 25, 42, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(sx0, stripY, sw, 26);
      ctx.fill();
      ctx.stroke();

      const colW = sw / refs.length;
      refs.forEach((rf, i) => {
        const bx = sx0 + i * colW + 8;
        const barMax = Math.max(24, colW - 16);
        const ratio = Math.min(1, Math.max(0.04, rf.compactness));
        ctx.fillStyle = '#9FB1C8';
        ctx.font = '700 7.2px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${rf.label} (r_s/R=${rf.compactness >= 1 ? '1.00 BH' : rf.compactness.toFixed(3)})`, bx, stripY + 10);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.fillRect(bx, stripY + 14, barMax, 6);
        ctx.fillStyle = rf.color || '#2DD4BF';
        ctx.fillRect(bx, stripY + 14, barMax * ratio, 6);
      });
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.2px ui-monospace, monospace';
    ctx.fillText(
      state.extShowAccretion && data.isBlackHole
        ? 'Schematic gr.js scale + ILLUSTRATIVE accretion glow (NOT GRMHD photo)'
        : 'Schematic relativity scale using gr.js Schwarzschild/Kerr & redshift (NOT direct optical picture)',
      width * 0.5,
      height - 8,
    );
  }

  function drawMultiMessengerBoard() {
    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);
    const ev = state.mmEvent;
    if (!ev) return;

    ctx.fillStyle = '#9FB1C8';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`8-CHANNEL MULTI-MESSENGER MATRIX: ${ev.name.split('(')[0].trim().toUpperCase()}`, 16, 22);

    const orderedKeys = [
      { k: 'gw', label: 'Grav. Waves' },
      { k: 'neutrino', label: 'Neutrinos' },
      { k: 'gamma', label: 'Gamma-Ray' },
      { k: 'xray', label: 'X-Ray' },
      { k: 'uv', label: 'Ultraviolet' },
      { k: 'optical', label: 'Optical' },
      { k: 'infrared', label: 'Infrared' },
      { k: 'radio', label: 'Radio' },
    ];

    const cols = 4;
    const padX = 16;
    const gap = 8;
    const cardW = (width - padX * 2 - gap * (cols - 1)) / cols;
    const cardH = Math.min(62, Math.round((height * 0.54) / 2));

    orderedKeys.forEach((item, idx) => {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      const x = padX + colIdx * (cardW + gap);
      const y = 36 + rowIdx * (cardH + gap);
      const ch = ev.channels?.[item.k] ?? { observed: false, reason: 'Not recorded' };
      const isSelected = item.k === state.mmChannelKey;

      ctx.fillStyle = ch.observed ? 'rgba(45, 212, 191, 0.14)' : 'rgba(148, 163, 184, 0.06)';
      ctx.strokeStyle = isSelected ? '#F59E0B' : ch.observed ? '#2DD4BF' : 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = isSelected ? 2.2 : 1.1;
      if (!ch.observed && !isSelected) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.rect(x, y, cardW, cardH);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      hitTargets.push({ kind: 'mmChannel', id: item.k, rect: { x, y, w: cardW, h: cardH } });

      ctx.fillStyle = ch.observed ? '#E6EDF5' : '#94A3B8';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(item.label, x + 7, y + 17);

      ctx.fillStyle = ch.observed ? '#2DD4BF' : '#F87171';
      ctx.font = '700 8.5px ui-monospace, monospace';
      ctx.fillText(ch.observed ? 'DETECTED' : 'NOT DETECTED', x + 7, y + 32);

      ctx.fillStyle = '#9FB1C8';
      ctx.font = '600 8px ui-monospace, monospace';
      const detail = ch.observed ? (ch.delayText || '') : 'Upper limit / N/A';
      ctx.fillText(detail.slice(0, 18), x + 7, y + 46);
    });

    // Arrival-delay timeline strip (highlights GW170817 +1.7 s gamma delay or observed delays)
    const tlY = 36 + 2 * (cardH + gap) + 4;
    const tlH = 26;
    if (tlY + tlH + 54 < height) {
      ctx.fillStyle = 'rgba(13, 25, 42, 0.85)';
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(padX, tlY, width - padX * 2, tlH);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9FB1C8';
      ctx.font = '700 7.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      const delayTxt = ev.id === 'gw170817'
        ? 'ARRIVAL TIMELINE:  GW (t = 0.0 s)  →  Gamma GRB 170817A (+1.7 s)  →  Optical (+11 hr)  →  X-Ray (+9 d)  →  Radio (+16 d)'
        : `ARRIVAL TIMELINE:  ${orderedKeys.filter((it) => ev.channels?.[it.k]?.observed).map((it) => `${it.label} (${ev.channels[it.k].delayText || 'obs'})`).join('  ·  ')}`;
      ctx.fillText(delayTxt.slice(0, Math.max(36, Math.floor((width - 40) / 4.8))), padX + 8, tlY + 16);
    }

    // Bottom photon spectrum ladder
    const ph = state.mmPhoton;
    const barY = height - 56;
    const barX = 20;
    const barW = Math.max(100, width - 40);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.fillStyle = 'rgba(13, 25, 42, 0.9)';
    ctx.beginPath();
    ctx.rect(barX, barY, barW, 32);
    ctx.fill();
    ctx.stroke();

    if (ph) {
      // log10(energy_eV) across -7 (Radio) to +15 (PeV Gamma)
      const logE = Math.log10(Math.max(1e-7, Math.min(1e16, ph.energy_eV)));
      const px = barX + ((logE + 7) / 23) * barW;
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(Math.max(barX + 2, Math.min(barX + barW - 6, px - 3)), barY + 4, 6, 24);
      ctx.fillStyle = '#E6EDF5';
      ctx.font = '700 9px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`Messenger Photon: E = ${ph.energy_eV.toExponential(3)} eV (${ph.channel})`, barX + 10, barY - 7);
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText('Explicit non-detections distinguish missing instruments, beamed off-axis jets, or pure vacuum mergers', width * 0.5, height - 8);
  }

  function drawDataPacksSummary() {
    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);
    const s = state.dpSummary;
    if (!s) return;

    ctx.fillStyle = '#9FB1C8';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('OFFLINE CATALOG PACKS & INDEXEDDB USER IMPORTS', 18, 22);

    const bars = [
      { label: 'Stars (Gaia/HIP2)', count: s.starsCount, color: '#38BDF8' },
      { label: 'Exoplanets (NASA)', count: s.exoplanetsCount, color: '#2DD4BF' },
      { label: 'Galaxies/AGN (NED)', count: s.galaxiesCount, color: '#A855F7' },
      { label: 'Extremes (BH/NS/WD)', count: s.extremesCount, color: '#F59E0B' },
      { label: 'Multi-Messenger', count: s.eventsCount, color: '#EC4899' },
      { label: 'User Packs (IDB)', count: s.userRecordsCount, color: '#10B981' },
    ];
    const maxCount = Math.max(26, ...bars.map((b) => b.count));
    const startY = 48;
    const rowH = Math.min(38, Math.round((height - 90) / bars.length));
    const labelX = 18;
    const barX = 165;
    const maxBarW = Math.max(80, width - barX - 64);

    bars.forEach((b, i) => {
      const y = startY + i * rowH;
      ctx.fillStyle = '#E6EDF5';
      ctx.font = '600 9.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(b.label, labelX, y + 14);

      const bw = b.count > 0 ? Math.max(6, (b.count / maxCount) * maxBarW) : 0;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.fillRect(barX, y + 4, maxBarW, 14);
      if (bw > 0) {
        ctx.fillStyle = b.color;
        ctx.fillRect(barX, y + 4, bw, 14);
      }

      ctx.fillStyle = b.color;
      ctx.font = '700 9.5px ui-monospace, monospace';
      ctx.fillText(String(b.count), barX + maxBarW + 10, y + 15);
    });

    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'center';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText(`Zero background network requests · User packs stored locally in IndexedDB (${s.userPacksCount} pack(s))`, width * 0.5, height - 10);
  }

  function drawSkySphere() {
    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);

    const basis = skyCamera.getBasis();
    const camState = skyCamera.getState();
    const fovDeg = camState.fovDeg;
    const proj = (v) => projectPoint3D(v, { basis, width, height, fovDeg, panX: 0, panY: 8 });

    const cx = width * 0.5;
    const cy = height * 0.52;
    const projEdge = proj([basis.right[0], basis.right[1], basis.right[2]]);
    const sphereR = projEdge ? Math.max(46, Math.hypot(projEdge.x - cx, projEdge.y - cy)) : Math.max(54, Math.min(width, height) * 0.36);

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      state.showParallaxDepth
        ? '3D GAIA/HIP2 NEIGHBORHOOD (LOG10 pc)  ·  DRAG ORBIT · TAP STAR'
        : '3D ICRS J2000 CELESTIAL SPHERE  ·  DRAG ORBIT · TAP STAR',
      12,
      16,
    );

    // Translucent 3D celestial sphere boundary halo
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.fillStyle = 'rgba(12, 20, 34, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3D ICRS RA/Dec Wireframe Grid
    const gAlpha = Math.max(0.08, Math.min(1, state.gridOpacity ?? 0.25));
    if (state.showSkyGrid !== false) {
      ctx.strokeStyle = `rgba(122, 140, 163, ${gAlpha})`;
      ctx.lineWidth = 0.8;
      for (const dec of [-60, -30, 0, 30, 60]) {
        ctx.beginPath();
        let started = false;
        for (let ra = 0; ra <= 360; ra += 10) {
          const p = proj(icrsToVec3(ra, dec, 1));
          if (!p) continue;
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      for (const ra of [0, 45, 90, 135, 180, 225, 270, 315]) {
        ctx.beginPath();
        let started = false;
        for (let dec = -85; dec <= 85; dec += 5) {
          const p = proj(icrsToVec3(ra, dec, 1));
          if (!p) continue;
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      const pN = proj([0, 0, 1.07]);
      const p0 = proj([1.08, 0, 0]);
      const p6 = proj([0, 1.08, 0]);
      ctx.font = '600 8px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.textAlign = 'center';
      if (pN) ctx.fillText('+90° NCP', pN.x, pN.y);
      if (p0) ctx.fillText('0h RA', p0.x, p0.y);
      if (p6) ctx.fillText('6h RA', p6.x, p6.y);
    }

    // Optional 3D Ecliptic plane schematic (23.439 deg obliquity)
    if (state.showEcliptic !== false) {
      ctx.strokeStyle = `rgba(245, 158, 11, ${Math.min(0.85, gAlpha + 0.18)})`;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let started = false;
      for (let ra = 0; ra <= 360; ra += 10) {
        const decEcl = 23.439 * Math.sin((ra * Math.PI) / 180);
        const p = proj(icrsToVec3(ra, decEcl, 1));
        if (!p) continue;
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Constellation reference asterisms on outer celestial shell
    if (state.showConstellations !== false && Array.isArray(CONSTELLATION_DEFS)) {
      ctx.strokeStyle = state.showParallaxDepth ? 'rgba(148, 163, 184, 0.13)' : 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 0.9;
      for (const cdef of CONSTELLATION_DEFS) {
        for (const seg of cdef.segments || []) {
          const p0 = proj(icrsToVec3(seg[0][0] * 15, seg[0][1], 1));
          const p1 = proj(icrsToVec3(seg[1][0] * 15, seg[1][1], 1));
          if (!p0 || !p1) continue;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
    }

    const starVec = (s) => {
      if (state.showParallaxDepth) {
        if (s.id === 'sun') return [0, 0, 0];
        const distPc = Number(s.distance_pc ?? s.dist_pc ?? 0);
        const r = Number.isFinite(distPc) && distPc > 0
          ? 0.22 + 0.78 * Math.min(1, Math.log10(1 + distPc) / 3.4)
          : 1.0;
        return icrsToVec3(s.ra_deg, s.dec_deg, r);
      }
      return icrsToVec3(s.ra_deg, s.dec_deg, 1.0);
    };

    const camEyeDist = camState.baseDistance / camState.zoom;
    let ptA = null;
    let ptB = null;
    for (const s of state.stars) {
      if (!Number.isFinite(s.ra_deg) || !Number.isFinite(s.dec_deg)) continue;
      const v = starVec(s);
      const pos = proj(v);
      if (!pos) continue;
      const isFront = pos.depth <= camEyeDist + 0.08;
      const isA = s.id === state.starAId;
      const isB = s.id === state.starBId;
      if (isA) ptA = { s, v, isFront, ...pos };
      if (isB) ptB = { s, v, isFront, ...pos };
      hitTargets.push({ kind: 'star', id: s.id, x: pos.x, y: pos.y, r: 12 });

      if (state.showParallaxDepth && (isA || isB) && s.id !== 'sun') {
        const pOrig = proj([0, 0, 0]);
        if (pOrig) {
          ctx.save();
          ctx.strokeStyle = isA ? 'rgba(45, 212, 191, 0.45)' : 'rgba(245, 158, 11, 0.45)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(pOrig.x, pOrig.y);
          ctx.lineTo(pos.x, pos.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      const magScale = Number.isFinite(s.appMag_V) ? Math.max(2.6, Math.min(5.6, 4.6 - s.appMag_V * 0.28)) : 3.2;
      ctx.save();
      ctx.globalAlpha = isFront || isA || isB ? 1.0 : 0.3;
      ctx.fillStyle = colorForTeff(s.teff_K || 5772);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, isA || isB ? magScale + 1.4 : magScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    let sepStr = state.showParallaxDepth
      ? 'Solar Origin · Log10 parallax shell (Sun at center)'
      : 'Select non-solar stars with ICRS coordinates for angular separation';
    if (ptA && ptB && ptA.s.id !== ptB.s.id) {
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      if (state.showParallaxDepth) {
        ctx.moveTo(ptA.x, ptA.y);
        ctx.lineTo(ptB.x, ptB.y);
      } else {
        const uA = icrsToVec3(ptA.s.ra_deg, ptA.s.dec_deg, 1.01);
        const uB = icrsToVec3(ptB.s.ra_deg, ptB.s.dec_deg, 1.01);
        let arcStarted = false;
        for (let k = 0; k <= 16; k += 1) {
          const t = k / 16;
          const vx = uA[0] * (1 - t) + uB[0] * t;
          const vy = uA[1] * (1 - t) + uB[1] * t;
          const vz = uA[2] * (1 - t) + uB[2] * t;
          const len = Math.hypot(vx, vy, vz) || 1;
          const pArc = proj([(vx / len) * 1.01, (vy / len) * 1.01, (vz / len) * 1.01]);
          if (!pArc) continue;
          if (!arcStarted) { ctx.moveTo(pArc.x, pArc.y); arcStarted = true; } else ctx.lineTo(pArc.x, pArc.y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);

      const d1 = (ptA.s.dec_deg * Math.PI) / 180;
      const d2 = (ptB.s.dec_deg * Math.PI) / 180;
      const da = ((ptA.s.ra_deg - ptB.s.ra_deg) * Math.PI) / 180;
      const cosSep = Math.max(-1, Math.min(1, Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(da)));
      const sepDeg = (Math.acos(cosSep) * 180) / Math.PI;
      sepStr = `Angular Sep(A↔B) = ${sepDeg.toFixed(2)}°  ·  ${state.showParallaxDepth ? '3D Gaia/HIP2 Parallax' : 'ICRS J2000 (Gaia/HIP2)'}`;
    }

    if (ptB && ptB.s.id !== ptA?.s.id) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(ptB.x, ptB.y, 8.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.font = '700 9px ui-monospace, monospace';
      ctx.textAlign = ptB.x > width - 105 ? 'right' : 'left';
      ctx.fillText(`B: ${ptB.s.name.split(' (')[0]}`, ptB.x + (ptB.x > width - 105 ? -10 : 10), ptB.y + 11);
    }

    if (ptA) {
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ptA.x, ptA.y, 9.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#2DD4BF';
      ctx.font = '700 9px ui-monospace, monospace';
      ctx.textAlign = ptA.x > width - 105 ? 'right' : 'left';
      ctx.fillText(`A: ${ptA.s.name.split(' (')[0]}`, ptA.x + (ptA.x > width - 105 ? -11 : 11), ptA.y - 6);
    }

    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'center';
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillText(sepStr, cx, height - 8);
  }

  const skyPtrCtrl = createUnifiedPointerController(canvas, {
    tapSlopPx: 10,
    dragSlopPx: 4,
    capturePointer: false,
    onDrag({ dx, dy }) {
      if (state.mode !== 'sky') return;
      skyCamera.orbitBy(-dx * 0.42, dy * 0.42);
      draw();
    },
    onPinch({ scaleFactor }) {
      if (state.mode !== 'sky') return;
      skyCamera.zoomBy(scaleFactor);
      draw();
    },
    onWheel({ deltaY }) {
      if (state.mode !== 'sky') return;
      skyCamera.zoomBy(deltaY < 0 ? 1.12 : 0.89);
      draw();
    },
  });

  function resetSkyCamera() {
    skyCamera.reset({ instant: true });
    draw();
  }

  function setSkyView(lonDeg, latDeg, zoom) {
    skyCamera.focusOn(lonDeg, latDeg, zoom, { instant: true });
    draw();
  }

  function getSkyCameraState() {
    return skyCamera.getState();
  }

  function draw() {
    hitTargets = [];
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (state.mode === 'sky') drawSkySphere();
    else if (state.mode === 'evolution') drawEvolutionCurve();
    else if (state.mode === 'exoplanets') drawExoplanetSystem();
    else if (state.mode === 'galaxies') drawGalaxiesChart();
    else if (state.mode === 'extremes') drawExtremesDiagram();
    else if (state.mode === 'multimessenger') drawMultiMessengerBoard();
    else if (state.mode === 'datapacks') drawDataPacksSummary();
    else drawHrDiagram();
  }

  function destroy() {
    ro?.disconnect();
    skyPtrCtrl?.destroy();
    hitTargets = [];
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    draw,
    getHitTarget,
    getHitTargets,
    resetSkyCamera,
    setSkyView,
    getSkyCameraState,
    destroy,
  };
}
