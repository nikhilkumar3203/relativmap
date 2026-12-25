/**
 * HiDPI Canvas 2D renderer for Stage 4 optical GR labs:
 *  - 'lensing':    Draggable weak-field point-mass Einstein Ring & warped grid
 *  - 'eclipse':    Eddington 1919 solar-limb star shift (Newton vs GR magnified vectors)
 *  - 'orbits':     RK4 Schwarzschild rosette precession vs Newtonian ellipse
 */

import { drawFittedText } from './visual-engine.js';

export function createOpticsRenderer(canvas, lensingModule, { onLensDrag, onEclipseDrag } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let mode = 'lensing';

  let lensState = {
    srcX: 0.45,
    srcY: 0.0,
    thetaE: 1.0,
    physicalLabel: '',
    showGrid: true,
    gridOpacity: 0.36,
    showVectorField: false,
    vectorOpacity: 0.7,
  };
  let eclipseState = {
    showGR: true,
    showNewton: true,
    exag: 600,
    probeB: 1.15,
    probeAngle: 0.35,
    grArcsec: 1.7512 / 1.15,
    newtonArcsec: (1.7512 / 1.15) / 2,
  };
  let orbitState = {
    points: [],
    newtonPoints: [],
    ellTilde: 3.8,
    plunged: false,
    cursorFrac: -1,
    showGR: true,
    showNewton: true,
    showVectorField: false,
    vectorOpacity: 0.65,
  };
  let nsState = { compactness: 0.413, psiMax_deg: 134.8, visibleFraction: 0.852, extraHorizonDeg: 44.8 };
  let gwState = {
    label: 'GW150914', m1: 36, m2: 29, sepOverRs: 3.0, distMpc: 410,
    gwFreq_hz: 68, strainAmplitude: 1.3e-21, vOverC: 0.4, isStrongFieldRegime: true, phase: 0,
  };
  let orbitRafId = null;
  let orbitAnimRunning = false;
  let orbitAnimStartMs = 0;
  let gwAnimRunning = false;
  let gwLastMs = 0;
  let dragRafId = null;
  let pendingLensDrag = null;
  let pendingEclipseDrag = null;
  let activePointerId = null;
  let dragLocked = false;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min((typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function stopOrbitAnim() {
    if (orbitRafId !== null) {
      cancelAnimationFrame(orbitRafId);
      orbitRafId = null;
    }
    orbitAnimRunning = false;
    gwAnimRunning = false;
  }

  function startGwAnim() {
    stopOrbitAnim();
    if (prefersReducedMotion || mode !== 'gw-waveform') {
      gwState.phase = (gwState.phase + 0.5) % (Math.PI * 2);
      draw();
      return false;
    }
    gwAnimRunning = true;
    gwLastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!gwAnimRunning || mode !== 'gw-waveform') {
        stopOrbitAnim();
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (now - gwLastMs) / 1000));
      gwLastMs = now;
      const rate = gwState.isStrongFieldRegime ? 4.2 : 1.6;
      gwState.phase = (gwState.phase + dt * rate) % (Math.PI * 2);
      draw();
      orbitRafId = requestAnimationFrame(tick);
    };
    orbitRafId = requestAnimationFrame(tick);
    return true;
  }

  function startOrbitAnim(durationMs = 8000) {
    stopOrbitAnim();
    if (prefersReducedMotion || mode !== 'orbits' || orbitState.points.length < 2) {
      orbitState.cursorFrac = 0.25;
      draw();
      return false;
    }
    orbitAnimRunning = true;
    orbitAnimStartMs = performance.now();
    const tick = (now) => {
      if (!orbitAnimRunning || mode !== 'orbits') {
        stopOrbitAnim();
        return;
      }
      const p = ((now - orbitAnimStartMs) % durationMs) / durationMs;
      orbitState.cursorFrac = p;
      draw();
      orbitRafId = requestAnimationFrame(tick);
    };
    orbitRafId = requestAnimationFrame(tick);
    return true;
  }

  function setLensing(patch) {
    stopOrbitAnim();
    mode = 'lensing';
    lensState = { ...lensState, ...patch };
    draw();
  }

  function setEclipse(patch) {
    stopOrbitAnim();
    mode = 'eclipse';
    eclipseState = { ...eclipseState, ...patch };
    draw();
  }

  function setOrbits(patch) {
    if (mode !== 'orbits') stopOrbitAnim();
    mode = 'orbits';
    orbitState = { ...orbitState, ...patch };
    draw();
  }

  function setNsBending(patch) {
    stopOrbitAnim();
    mode = 'ns-bending';
    nsState = { ...nsState, ...patch };
    draw();
  }

  function setGwWaveform(patch) {
    if (mode !== 'gw-waveform') stopOrbitAnim();
    mode = 'gw-waveform';
    gwState = { ...gwState, ...patch };
    draw();
  }

  function drawLensing() {
    const cx = width / 2;
    const cy = height / 2 + 6;
    const scale = Math.min(width, height) * 0.22; // 1 thetaE in px
    const tE = lensState.thetaE;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText('POINT-MASS WEAK-FIELD LENSING  ·  DRAG SOURCE STAR', 12, 16);

    // Draw lensed background grid using inverse ray mapping (adaptive step while dragging)
    if (lensState.showGrid !== false) {
      const imgExtent = 3.2;
      const step = activePointerId !== null ? 0.11 : 0.08;
      const gridPeriod = 0.7;
      const gAlpha = Math.max(0.08, Math.min(1, lensState.gridOpacity ?? 0.36));
      ctx.fillStyle = `rgba(122, 140, 163, ${gAlpha})`;
      for (let ix = -imgExtent; ix <= imgExtent; ix += step) {
        for (let iy = -imgExtent * 0.8; iy <= imgExtent * 0.8; iy += step) {
          const { bx, by } = lensingModule.inverseLensMap(ix, iy, tE, 0.04);
          const modX = Math.abs(((bx % gridPeriod) + gridPeriod) % gridPeriod);
          const modY = Math.abs(((by % gridPeriod) + gridPeriod) % gridPeriod);
          if (modX < 0.09 || modY < 0.09) {
            ctx.fillRect(cx + ix * scale - 0.8, cy - iy * scale - 0.8, 1.6, 1.6);
          }
        }
      }
    }

    // Optional lensing deflection vector field (weak-field alpha = thetaE^2 / theta)
    if (lensState.showVectorField) {
      const vAlpha = Math.max(0.1, Math.min(1, lensState.vectorOpacity ?? 0.7));
      ctx.strokeStyle = `rgba(56, 189, 248, ${vAlpha})`;
      ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(1, vAlpha + 0.15)})`;
      ctx.lineWidth = 1.2;
      for (const ringR of [1.25 * tE, 2.1 * tE]) {
        const lenPx = Math.max(7, Math.min(20, (tE * tE / ringR) * 16));
        for (let k = 0; k < 8; k += 1) {
          const th = (k * Math.PI) / 4;
          const ux = Math.cos(th);
          const uy = Math.sin(th);
          const x0 = cx + ux * ringR * scale;
          const y0 = cy + uy * ringR * scale;
          const x1 = x0 - ux * lenPx;
          const y1 = y0 - uy * lenPx;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + ux * 4 - uy * 2.2, y1 + uy * 4 + ux * 2.2);
          ctx.lineTo(x1 + ux * 4 + uy * 2.2, y1 + uy * 4 - ux * 2.2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Dashed Einstein radius ring
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, tE * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Lens mass center
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Unlensed background source marker + 44 px dashed touch handle halo
    const sx = lensState.srcX;
    const sy = lensState.srcY;
    const betaMag = Math.hypot(sx, sy);
    const imgRes = lensingModule.pointMassImages(betaMag / tE, tE).value;
    const srcPxX = cx + sx * scale;
    const srcPxY = cy - sy * scale;

    ctx.strokeStyle = activePointerId !== null ? 'rgba(56, 189, 248, 0.85)' : 'rgba(148, 163, 184, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(srcPxX, srcPxY, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(srcPxX, srcPxY, 5, 0, Math.PI * 2);
    ctx.stroke();

    // Lensed images (or full Einstein ring when aligned)
    if (imgRes.isEinsteinRing) {
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, tE * scale, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const ux = sx / Math.max(1e-9, betaMag);
      const uy = sy / Math.max(1e-9, betaMag);
      const pPlus = { x: cx + ux * imgRes.thetaPlus * scale, y: cy - uy * imgRes.thetaPlus * scale };
      const pMinus = { x: cx + ux * imgRes.thetaMinus * scale, y: cy - uy * imgRes.thetaMinus * scale };

      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(pPlus.x, pPlus.y, Math.min(11, 4 + Math.sqrt(imgRes.magnificationPlus) * 2.2), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(pMinus.x, pMinus.y, Math.min(10, 3.2 + Math.sqrt(Math.max(0.1, imgRes.magnificationMinus)) * 2.2), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9FB0C4';
    ctx.font = '600 9.5px ui-monospace, monospace';
    const scaleTag = lensState.physicalLabel ? ` · 1 θE = ${lensState.physicalLabel}` : '';
    ctx.fillText(
      imgRes.isEinsteinRing
        ? `EINSTEIN RING FORMED (u ≈ 0)${scaleTag}`
        : `θ+ = ${imgRes.thetaPlus.toFixed(2)} · θ− = ${imgRes.thetaMinus.toFixed(2)} · μ = ${imgRes.totalMagnification.toFixed(2)}×${scaleTag}`,
      cx,
      height - 10,
    );
  }

  function drawEclipse() {
    const cx = width / 2;
    const cy = height / 2 + 8;
    const rSun = Math.min(width, height) * 0.22;
    // Scale exaggeration: 1.7512" displayed outward by exag factor relative to 960" solar angular radius
    const pxPerArcsec = (rSun / 960) * eclipseState.exag;

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const exagTag = eclipseState.exag <= 10
      ? `NEAR TRUE SCALE (${eclipseState.exag}× · shift < 1 px!)`
      : `VECTORS MAGNIFIED ${eclipseState.exag}× (ILLUSTRATIVE)`;
    drawFittedText(ctx, `EDDINGTON 1919 PLATE · ${exagTag}`, 12, 16, Math.max(80, width - 24), 'left');

    // Eclipsed Sun silhouette + corona glow
    const grad = ctx.createRadialGradient(cx, cy, rSun * 0.9, cx, cy, rSun * 1.45);
    grad.addColorStop(0, 'rgba(245, 158, 11, 0.35)');
    grad.addColorStop(1, 'rgba(8, 11, 16, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rSun * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#080B10';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rSun, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Representative surrounding reference stars (illustrative layout, not Hyades plate astrometry)
    const stars = [
      { ang: 1.15, b: 1.45 }, { ang: 2.05, b: 1.25 },
      { ang: 2.88, b: 1.65 }, { ang: 3.72, b: 1.22 }, { ang: 4.58, b: 1.52 },
      { ang: 5.42, b: 1.32 },
    ];
    for (const s of stars) {
      const rx = Math.cos(s.ang);
      const ry = Math.sin(s.ang);
      const x0 = cx + rx * s.b * rSun;
      const y0 = cy - ry * s.b * rSun;
      const grArcsec = 1.7512 / s.b;
      const nArcsec = grArcsec / 2;

      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.beginPath();
      ctx.arc(x0, y0, 2.3, 0, Math.PI * 2);
      ctx.fill();

      if (eclipseState.showNewton) {
        const xn = x0 + rx * nArcsec * pxPerArcsec;
        const yn = y0 - ry * nArcsec * pxPerArcsec;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(xn, yn);
        ctx.stroke();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(xn, yn, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      if (eclipseState.showGR) {
        const xg = x0 + rx * grArcsec * pxPerArcsec;
        const yg = y0 - ry * grArcsec * pxPerArcsec;
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(xg, yg);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#2DD4BF';
        ctx.beginPath();
        ctx.arc(xg, yg, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Highlighted draggable probe star with 44 px dashed touch halo
    const pAng = eclipseState.probeAngle ?? 0.35;
    const pB = Math.max(1.02, Math.min(3.5, eclipseState.probeB ?? 1.15));
    const prx = Math.cos(pAng);
    const pry = Math.sin(pAng);
    const px0 = cx + prx * pB * rSun;
    const py0 = cy - pry * pB * rSun;
    ctx.strokeStyle = activePointerId !== null ? 'rgba(245, 158, 11, 0.9)' : 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(px0, py0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(px0, py0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    if (eclipseState.showNewton) {
      const xn = px0 + prx * eclipseState.newtonArcsec * pxPerArcsec;
      const yn = py0 - pry * eclipseState.newtonArcsec * pxPerArcsec;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(px0, py0);
      ctx.lineTo(xn, yn);
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(xn, yn, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (eclipseState.showGR) {
      const xg = px0 + prx * eclipseState.grArcsec * pxPerArcsec;
      const yg = py0 - pry * eclipseState.grArcsec * pxPerArcsec;
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(px0, py0);
      ctx.lineTo(xg, yg);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(xg, yg, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#9FB0C4';
    ctx.font = '600 9px ui-monospace, monospace';
    drawFittedText(
      ctx,
      `b=${pB.toFixed(2)} R☉ · Newton ${eclipseState.newtonArcsec.toFixed(3)}" · GR ${eclipseState.grArcsec.toFixed(3)}"`,
      cx,
      height - 10,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawOrbits() {
    const cx = width / 2;
    const cy = height / 2 + 8;
    const pts = orbitState.points;
    const nPts = orbitState.newtonPoints;

    let maxR = 10;
    for (const p of pts) if (p.rOverRs > maxR) maxR = p.rOverRs;
    for (const p of nPts) if (p.rOverRs > maxR) maxR = p.rOverRs;
    const scale = (Math.min(width, height) * 0.41) / maxR;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`SCHWARZSCHILD RK4 GEODESIC  ·  ℓ̃ = ${orbitState.ellTilde.toFixed(1)}`, 12, 16);

    // Optional Newtonian radial gravitational field vectors (-GM/r^2 overlay)
    if (orbitState.showVectorField) {
      const fAlpha = Math.max(0.1, Math.min(1, orbitState.vectorOpacity ?? 0.65));
      ctx.strokeStyle = `rgba(56, 189, 248, ${fAlpha})`;
      ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(1, fAlpha + 0.15)})`;
      ctx.lineWidth = 1.15;
      for (const rUnit of [maxR * 0.45, maxR * 0.78]) {
        const arrLen = rUnit < maxR * 0.6 ? 15 : 8;
        for (let k = 0; k < 8; k += 1) {
          const th = (k * Math.PI) / 4 + Math.PI / 8;
          const ux = Math.cos(th);
          const uy = Math.sin(th);
          const x0 = cx + ux * rUnit * scale;
          const y0 = cy + uy * rUnit * scale;
          const x1 = x0 - ux * arrLen;
          const y1 = y0 - uy * arrLen;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + ux * 3.8 - uy * 2, y1 + uy * 3.8 + ux * 2);
          ctx.lineTo(x1 + ux * 3.8 + uy * 2, y1 + uy * 3.8 - ux * 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Newtonian closed ellipse ghost
    if (orbitState.showNewton !== false && nPts.length > 1) {
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      nPts.forEach((p, idx) => {
        const px = cx + p.x * scale;
        const py = cy - p.y * scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // GR precessing rosette
    if (orbitState.showGR !== false && pts.length > 1) {
      ctx.strokeStyle = orbitState.plunged ? '#F43F5E' : '#F59E0B';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = cx + p.x * scale;
        const py = cy - p.y * scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Animated particle cursor tracing the rosette when active
      if (orbitState.cursorFrac >= 0) {
        const idx = Math.min(pts.length - 1, Math.max(0, Math.floor(orbitState.cursorFrac * (pts.length - 1))));
        const pt = pts[idx];
        ctx.fillStyle = '#2DD4BF';
        ctx.beginPath();
        ctx.arc(cx + pt.x * scale, cy - pt.y * scale, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#080B10';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Central event horizon (1 r_s)
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3.5, 1 * scale), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9FB0C4';
    ctx.font = '600 9px ui-monospace, monospace';
    drawFittedText(
      ctx,
      orbitState.plunged
        ? 'PLUNGED INTO EVENT HORIZON (r <= r_s)!'
        : 'Dashed: Newton ellipse · Amber: GR rosette',
      cx,
      height - 10,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawNsBending() {
    const cx = width * 0.42;
    const cy = height * 0.52;
    const R = Math.max(30, Math.min(width * 0.22, height * 0.30));
    const psiMaxRad = (Math.max(90, Math.min(179, nsState.psiMax_deg)) * Math.PI) / 180;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`BELOBORODOV (2002) SKY BENDING  ·  r_s/R = ${nsState.compactness.toFixed(3)}`, 12, 16);

    // Observer eye marker on right
    const eyeX = Math.min(width - 28, cx + R * 2.15);
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(eyeX, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('OBSERVER', eyeX, cy + 16);

    // Hidden back-side sector fill
    ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Visible cap facing right (angle from +x axis: -psiMax .. +psiMax)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, -psiMaxRad, psiMaxRad);
    ctx.closePath();
    ctx.fill();

    // Star outline
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    // Flat-space 90-degree hemisphere reference line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - R - 10);
    ctx.lineTo(cx, cy + R + 10);
    ctx.stroke();
    ctx.setLineDash([]);

    // Illustrative curved photon rays from visible limb +/-psiMax bending to observer
    for (const sgn of [-1, 1]) {
      const ang = sgn * psiMaxRad;
      const sx = cx + Math.cos(ang) * R;
      const sy = cy + Math.sin(ang) * R;
      const ctrlX = cx + R * 0.65;
      const ctrlY = cy + sgn * R * 1.48;
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      const ex = eyeX - 5;
      const steps = 16;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const omt = 1 - t;
        const px = omt * omt * sx + 2 * omt * t * ctrlX + t * t * ex;
        const py = omt * omt * sy + 2 * omt * t * ctrlY + t * t * cy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    drawFittedText(
      ctx,
      `Visible ${(nsState.visibleFraction * 100).toFixed(1)}% (flat 50%) · ψ=${nsState.psiMax_deg.toFixed(1)}° (+${nsState.extraHorizonDeg.toFixed(1)}°)`,
      width / 2,
      height - 10,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawGwWaveform() {
    const padX = 14;
    const cx = width * 0.5;
    const binY = Math.max(54, height * 0.30);
    const orbitSepNorm = Math.min(1, Math.max(0, Math.log10(Math.max(3, gwState.sepOverRs) / 3) / Math.log10(100000)));
    const binR = Math.min(34, 16 + orbitSepNorm * 18);
    const ph = gwState.phase || 0;

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`GW BINARY QUADRUPOLE APPROX  ·  ${gwState.label}  (NOT NR)`, 12, 15);

    // Binary orbit circle & two masses (visually scaled!)
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(cx, binY, binR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const mTot = Math.max(1e-6, gwState.m1 + gwState.m2);
    const r1 = binR * (gwState.m2 / mTot) * 1.4;
    const r2 = binR * (gwState.m1 / mTot) * 1.4;
    const x1 = cx + Math.cos(ph) * r1;
    const y1 = binY + Math.sin(ph) * r1 * 0.55;
    const x2 = cx - Math.cos(ph) * r2;
    const y2 = binY - Math.sin(ph) * r2 * 0.55;
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(x1, y1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(x2, y2, 4.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '500 8.5px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'left';
    ctx.fillText(`a = ${gwState.sepOverRs >= 1000 ? gwState.sepOverRs.toLocaleString('en-US') : gwState.sepOverRs.toFixed(1)} r_s (scaled)`, cx + binR + 10, binY + 3);

    // Waveform box (bottom half)
    const waveTop = Math.max(binY + binR + 12, height * 0.48);
    const waveH = Math.max(54, height - waveTop - 28);
    const waveMid = waveTop + waveH / 2;
    const waveW = Math.max(80, width - padX * 2);

    ctx.fillStyle = 'rgba(12, 17, 25, 0.78)';
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.8)';
    ctx.lineWidth = 1;
    ctx.fillRect(padX, waveTop, waveW, waveH);
    ctx.strokeRect(padX, waveTop, waveW, waveH);

    // Zero strain line
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.28)';
    ctx.beginPath();
    ctx.moveTo(padX, waveMid);
    ctx.lineTo(padX + waveW, waveMid);
    ctx.stroke();

    // Leading-order Peters-Mathews inspiral chirp envelope (clamped visually near merger)
    const isChirp = Boolean(gwState.isStrongFieldRegime || gwState.sepOverRs < 50);
    const samples = 220;
    ctx.strokeStyle = isChirp ? '#2DD4BF' : '#38BDF8';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    let accPhi = -ph * 2;
    for (let i = 0; i <= samples; i += 1) {
      const u = i / samples;
      const px = padX + u * waveW;
      const envScale = isChirp ? Math.pow(1 - 0.78 * u, -0.25) : 1.0;
      const fLocal = isChirp ? Math.pow(1 - 0.78 * u, -0.375) : 1.0;
      if (i > 0) accPhi += (fLocal * (Math.PI * 10)) / samples;
      const maxEnv = isChirp ? Math.pow(0.22, -0.25) : 1.0;
      const hNorm = (envScale / maxEnv) * Math.cos(accPhi);
      const py = waveMid - hNorm * (waveH * 0.42);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = gwState.isStrongFieldRegime ? '#F59E0B' : '#9FB0C4';
    const fStr = gwState.gwFreq_hz >= 1 ? `${gwState.gwFreq_hz.toFixed(2)} Hz` : `${gwState.gwFreq_hz.toExponential(2)} Hz`;
    drawFittedText(
      ctx,
      `h₀≈${gwState.strainAmplitude.toExponential(2)} · f=${fStr} · Leading-order quadrupole (not NR)`,
      width / 2,
      height - 9,
      Math.max(80, width - 16),
      'center',
    );
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (mode === 'eclipse') drawEclipse();
    else if (mode === 'orbits') drawOrbits();
    else if (mode === 'ns-bending') drawNsBending();
    else if (mode === 'gw-waveform') drawGwWaveform();
    else drawLensing();
  }

  function setDragLocked(locked) {
    dragLocked = Boolean(locked);
  }

  function flushDrag() {
    dragRafId = null;
    if (pendingLensDrag && typeof onLensDrag === 'function') {
      const { sx, sy } = pendingLensDrag;
      pendingLensDrag = null;
      onLensDrag(sx, sy);
    }
    if (pendingEclipseDrag && typeof onEclipseDrag === 'function') {
      const { b, angle } = pendingEclipseDrag;
      pendingEclipseDrag = null;
      onEclipseDrag(b, angle);
    }
  }

  function scheduleDragFlush() {
    if (typeof requestAnimationFrame !== 'function') {
      flushDrag();
      return;
    }
    if (dragRafId === null) {
      dragRafId = requestAnimationFrame(flushDrag);
    }
  }

  function queueLensFromPointer(e) {
    if (mode !== 'lensing' || typeof onLensDrag !== 'function') return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(width, height) * 0.22;
    const sx = Math.max(-2.2, Math.min(2.2, (e.clientX - rect.left - width / 2) / scale));
    const sy = Math.max(-1.6, Math.min(1.6, -(e.clientY - rect.top - (height / 2 + 6)) / scale));
    pendingLensDrag = { sx, sy };
    scheduleDragFlush();
  }

  function queueEclipseFromPointer(e) {
    if (mode !== 'eclipse' || typeof onEclipseDrag !== 'function') return;
    const rect = canvas.getBoundingClientRect();
    const cx = width / 2;
    const cy = height / 2 + 8;
    const rSun = Math.max(10, Math.min(width, height) * 0.22);
    const dx = e.clientX - rect.left - cx;
    const dy = -(e.clientY - rect.top - cy);
    const b = Math.max(1.02, Math.min(3.5, Math.hypot(dx, dy) / rSun));
    const angle = Math.atan2(dy, dx);
    pendingEclipseDrag = { b, angle };
    scheduleDragFlush();
  }

  function isNearEclipseProbe(e) {
    if (dragLocked) return true;
    const rect = canvas.getBoundingClientRect();
    const cx = width / 2;
    const cy = height / 2 + 8;
    const rSun = Math.min(width, height) * 0.22;
    const pAng = eclipseState.probeAngle ?? 0.35;
    const pB = Math.max(1.02, Math.min(3.5, eclipseState.probeB ?? 1.15));
    const px = cx + Math.cos(pAng) * pB * rSun;
    const py = cy - Math.sin(pAng) * pB * rSun;
    return Math.hypot(e.clientX - rect.left - px, e.clientY - rect.top - py) <= 28;
  }

  const onPointerDown = (e) => {
    if (activePointerId !== null) return;
    if (mode === 'lensing' && typeof onLensDrag === 'function') {
      activePointerId = e.pointerId;
      canvas.setPointerCapture?.(e.pointerId);
      queueLensFromPointer(e);
    } else if (mode === 'eclipse' && typeof onEclipseDrag === 'function' && isNearEclipseProbe(e)) {
      activePointerId = e.pointerId;
      canvas.setPointerCapture?.(e.pointerId);
      queueEclipseFromPointer(e);
    }
  };
  const onPointerMove = (e) => {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    if (mode === 'lensing') queueLensFromPointer(e);
    else if (mode === 'eclipse') queueEclipseFromPointer(e);
  };
  const onPointerEnd = (e) => {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    activePointerId = null;
    if (dragRafId !== null) {
      cancelAnimationFrame(dragRafId);
      dragRafId = null;
    }
    flushDrag();
    draw();
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setLensing,
    setEclipse,
    setOrbits,
    setNsBending,
    setGwWaveform,
    setDragLocked,
    startOrbitAnim,
    startGwAnim,
    stopOrbitAnim,
    isOrbitAnimating: () => orbitAnimRunning,
    isGwAnimating: () => gwAnimRunning,
    getActivePointerId: () => activePointerId,
    destroy() {
      stopOrbitAnim();
      if (dragRafId !== null) {
        cancelAnimationFrame(dragRafId);
        dragRafId = null;
      }
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      ro?.disconnect();
    },
  };
}
