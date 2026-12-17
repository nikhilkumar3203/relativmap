/**
 * HiDPI Canvas 2D renderer for Stage 4 optical GR labs:
 *  - 'lensing':    Draggable weak-field point-mass Einstein Ring & warped grid
 *  - 'eclipse':    Eddington 1919 solar-limb star shift (Newton vs GR magnified vectors)
 *  - 'orbits':     RK4 Schwarzschild rosette precession vs Newtonian ellipse
 */

export function createOpticsRenderer(canvas, lensingModule, { onLensDrag } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let mode = 'lensing';

  let lensState = { srcX: 0.45, srcY: 0.0, thetaE: 1.0 };
  let eclipseState = { showGR: true, showNewton: true, exag: 600 };
  let orbitState = { points: [], newtonPoints: [], ellTilde: 3.8, plunged: false, cursorFrac: -1 };
  let orbitRafId = null;
  let orbitAnimRunning = false;
  let orbitAnimStartMs = 0;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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

  function stopOrbitAnim() {
    if (orbitRafId !== null) {
      cancelAnimationFrame(orbitRafId);
      orbitRafId = null;
    }
    orbitAnimRunning = false;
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
    mode = 'orbits';
    orbitState = { ...orbitState, ...patch };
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

    // Draw lensed background grid using inverse ray mapping
    const imgExtent = 3.2;
    const step = 0.09;
    const gridPeriod = 0.7;
    ctx.fillStyle = 'rgba(122, 140, 163, 0.36)';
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

    // Unlensed background source marker
    const sx = lensState.srcX;
    const sy = lensState.srcY;
    const betaMag = Math.hypot(sx, sy);
    const imgRes = lensingModule.pointMassImages(betaMag / tE, tE).value;

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx + sx * scale, cy - sy * scale, 5, 0, Math.PI * 2);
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
    ctx.fillText(
      imgRes.isEinsteinRing
        ? 'EINSTEIN RING FORMED (u ≈ 0)'
        : `θ+ = ${imgRes.thetaPlus.toFixed(2)} θE  ·  θ− = ${imgRes.thetaMinus.toFixed(2)} θE  ·  μ_tot = ${imgRes.totalMagnification.toFixed(2)}×`,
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

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`EDDINGTON 1919 PLATE  ·  VECTORS MAGNIFIED ${eclipseState.exag}× (ILLUSTRATIVE)`, 12, 16);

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

    // Representative surrounding stars (angles & radial distance b / R_sun)
    const stars = [
      { ang: 0.3, b: 1.15 }, { ang: 1.1, b: 1.45 }, { ang: 2.0, b: 1.25 },
      { ang: 2.85, b: 1.65 }, { ang: 3.7, b: 1.18 }, { ang: 4.55, b: 1.5 },
      { ang: 5.4, b: 1.3 },
    ];
    for (const s of stars) {
      const rx = Math.cos(s.ang);
      const ry = Math.sin(s.ang);
      const x0 = cx + rx * s.b * rSun;
      const y0 = cy - ry * s.b * rSun;
      const grArcsec = 1.7512 / s.b;
      const nArcsec = grArcsec / 2;

      // True unshifted star
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.arc(x0, y0, 2.8, 0, Math.PI * 2);
      ctx.fill();

      if (eclipseState.showNewton) {
        const xn = x0 + rx * nArcsec * pxPerArcsec;
        const yn = y0 - ry * nArcsec * pxPerArcsec;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(xn, yn);
        ctx.stroke();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(xn, yn, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (eclipseState.showGR) {
        const xg = x0 + rx * grArcsec * pxPerArcsec;
        const yg = y0 - ry * grArcsec * pxPerArcsec;
        ctx.strokeStyle = '#2DD4BF';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(xg, yg);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#2DD4BF';
        ctx.beginPath();
        ctx.arc(xg, yg, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9FB0C4';
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillText('Slate: True star · Cyan: Newton (0.876") · Teal: GR (1.751" at limb)', cx, height - 10);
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

    // Newtonian closed ellipse ghost
    if (nPts.length > 1) {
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
    if (pts.length > 1) {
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

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9FB0C4';
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillText(
      orbitState.plunged
        ? 'PLUNGED INTO EVENT HORIZON (r ≤ r_s)!'
        : 'Dashed slate: Newton closed ellipse  ·  Amber: GR rosette precession',
      cx,
      height - 10,
    );
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (mode === 'eclipse') drawEclipse();
    else if (mode === 'orbits') drawOrbits();
    else drawLensing();
  }

  // Drag source star in lensing mode
  let dragging = false;
  function updateLensFromPointer(e) {
    if (mode !== 'lensing' || typeof onLensDrag !== 'function') return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(width, height) * 0.22;
    const sx = Math.max(-2.2, Math.min(2.2, (e.clientX - rect.left - width / 2) / scale));
    const sy = Math.max(-1.6, Math.min(1.6, -(e.clientY - rect.top - (height / 2 + 6)) / scale));
    onLensDrag(sx, sy);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'lensing') return;
    dragging = true;
    canvas.setPointerCapture?.(e.pointerId);
    updateLensFromPointer(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    updateLensFromPointer(e);
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setLensing,
    setEclipse,
    setOrbits,
    startOrbitAnim,
    stopOrbitAnim,
    isOrbitAnimating: () => orbitAnimRunning,
    destroy() {
      stopOrbitAnim();
      ro?.disconnect();
    },
  };
}
