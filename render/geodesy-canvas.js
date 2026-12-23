/**
 * Canvas 2D Meridian Cross-Section Diagram for Atlas Geodesy Lab.
 * Explicitly badged Level 5 EDUCATIONAL_VISUAL: exaggerates Earth's tiny 1/298.257 flattening
 * so Geodetic Normal (phi) vs Geocentric Radius (psi) separation becomes visually clear.
 * Idle FPS = 0; safe in bare Node tests and headless mock DOM.
 */

export function createGeodesyRenderer(canvas, { onSelectLat } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 360;
  let height = 220;
  let dpr = 1;

  let state = {
    latDeg: 45,
    geocentricLatDeg: 44.80757,
    offsetArcmin: 11.545,
    gamma0_ms2: 9.8062,
    spin_ms: 329.4,
    height_m: 0,
  };

  function getDpr() {
    if (typeof window === 'undefined') return 1;
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return false;
    dpr = getDpr();
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    return true;
  }

  function setState(next) {
    state = { ...state, ...next };
    draw();
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#090E17';
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.44;
    const cy = height * 0.52;
    const baseR = Math.min(width * 0.34, height * 0.38);
    // Exaggerate Earth flattening (real f = 1/298.257 ~ 0.335%) -> 16% visual oblateness (~48x)
    const visualF = 0.16;
    const rx = baseR * (1 + visualF * 0.45);
    const ry = baseR * (1 - visualF * 0.55);

    // Reference Mean Sphere (dashed circle)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.40)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Exaggerated WGS84 Oblate Ellipsoid
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(45, 212, 191, 0.08)';
    ctx.fill();
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Axes: Equator & Spin Axis
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - rx - 14, cy);
    ctx.lineTo(cx + rx + 14, cy);
    ctx.moveTo(cx, cy - ry - 14);
    ctx.lineTo(cx, cy + ry + 14);
    ctx.stroke();

    // Point P at geodetic-like parametric angle on exaggerated ellipse
    const phi = (state.latDeg * Math.PI) / 180;
    const e2Vis = 1 - (ry * ry) / (rx * rx);
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const denom = Math.sqrt(Math.max(1e-9, 1 - e2Vis * sinP * sinP));
    const px = cx + (rx * cosP) / denom;
    const py = cy - ((ry * ry) / rx) * (sinP / denom);

    // 1. Geocentric vector from Center (0,0) -> P (psi)
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. True Geodetic Normal (perpendicular to ellipse tangent, hits spin-axis offset below equator!)
    const nx = cosP;
    const ny = -sinP;
    const normalInnerLen = Math.min(baseR * 0.72, Math.abs(sinP) > 0.05 ? baseR * 0.65 : baseR * 0.6);
    const ix = px - nx * normalInnerLen;
    const iy = py - ny * normalInnerLen;
    const ox = px + nx * 24;
    const oy = py + ny * 24;
    ctx.beginPath();
    ctx.moveTo(ix, iy);
    ctx.lineTo(ox, oy);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 3. Spin radius & height indicator
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(px, py, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E6EDF5';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Labels (>= 11px for crisp Android readability + explicit L5 corner marker)
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('L5 VISUAL (48x FLATTENING)', 10, 17);
    ctx.fillStyle = '#E6EDF5';
    ctx.fillText('φ (Geodetic) vs ψ (Geocentric)', 10, 32);

    const tx = Math.max(width * 0.65, cx + rx + 12);
    if (tx < width - 70) {
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText(`φ = ${state.latDeg.toFixed(2)}°`, tx, cy - 40);
      ctx.fillStyle = '#38BDF8';
      ctx.fillText(`ψ = ${state.geocentricLatDeg.toFixed(3)}°`, tx, cy - 20);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText(`φ-ψ = ${state.offsetArcmin.toFixed(2)}′`, tx, cy);
      ctx.fillStyle = '#E6EDF5';
      ctx.fillText(`g = ${state.gamma0_ms2.toFixed(4)}`, tx, cy + 20);
      ctx.fillStyle = '#9FB0C4';
      ctx.fillText(`v = ${state.spin_ms.toFixed(1)} m/s`, tx, cy + 40);
    }

    ctx.fillStyle = '#2DD4BF';
    ctx.fillText('WGS84 Ellipsoid', 10, height - 24);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Dashed Circle = 6,371 km Mean Sphere', 10, height - 9);
    ctx.restore();
  }

  let pointerActive = false;
  let startX = 0;
  let startY = 0;

  function emitLatFromPointer(e) {
    if (typeof onSelectLat !== 'function') return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const cx = width * 0.44;
    const cy = height * 0.52;
    const dx = Math.abs(px - cx);
    const dy = cy - py;
    const lat = Math.max(-90, Math.min(90, (Math.atan2(dy, Math.max(4, dx)) * 180) / Math.PI));
    onSelectLat(Math.round(lat * 10) / 10);
  }

  const onPointerDown = (e) => {
    pointerActive = true;
    startX = e.clientX;
    startY = e.clientY;
  };
  const onPointerMove = (e) => {
    if (!pointerActive) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
      emitLatFromPointer(e);
    }
  };
  const onPointerUp = (e) => {
    if (!pointerActive) return;
    pointerActive = false;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) <= 10) {
      emitLatFromPointer(e);
    }
  };
  const onPointerCancel = () => {
    pointerActive = false;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    destroy() {
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
    },
  };
}
