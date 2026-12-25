/**
 * HiDPI Canvas 2D renderer for RelativMap Stage 2 Gravity & Spacetime Lab.
 * Modes:
 *  - 'flamm': Symmetric Flamm's paraboloid radial spatial embedding slice
 *             z(r) = 2 * sqrt(r_s * (r - r_s)) with horizon / photon sphere /
 *             shadow / ISCO markers and honest non-funnel framing.
 *  - 'hk':    Hafele-Keating cumulative GR, SR, and Net nanosecond drift curves
 *             vs the 1971 multi-leg observed error bars.
 */

import {
  createOrbitCameraController,
  createUnifiedPointerController,
  drawFittedText,
  projectPoint3D,
} from './visual-engine.js';

export function createSpacetimeRenderer(canvas, { onRadiusDrag } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let mode = 'flamm';
  const wellCamera = createOrbitCameraController({
    lonDeg: 34,
    latDeg: 28,
    zoom: 1.08,
    minZoom: 0.72,
    maxZoom: 2.5,
    baseDistance: 4.4,
    fovDeg: 38,
  });
  let flammState = {
    bodyName: 'Neutron Star',
    rRatio: 2.5,
    dtauOverDt: 0.77,
    surfaceRatio: null, // r_surface / r_s if physical surface exists
    spinChi: 0,
    showFieldVectors: false,
    fieldOpacity: 0.7,
    sliceOpacity: 1.0,
    view3d: false,
  };
  let shadowState = {
    bodyId: 'neutron-star-ref',
    bodyName: 'Neutron Star',
    rRatio: 2.5,
    rsLabel: '4.13 km',
    shadowLabel: '10.74 km',
    refLabel: '10 km NS surface (~2.42 r_s)',
    refRatio: 2.42,
    surfaceRatio: null,
    spinChi: 0,
    rPlusOverRs: 1.0,
    progradeIscoOverRs: 3.0,
    progradePhotonOverRs: 1.5,
    swirlPhase: 0,
    showFieldVectors: false,
    fieldOpacity: 0.7,
  };
  let hkState = {
    direction: 'east',
    lapHours: 44.6,
    grNs: 174.8,
    srNs: -263.6,
    netNs: -88.8,
    observedNs: -59,
    observedErrNs: 10,
    latitudeDeg: 0,
    legPoints: null,
    progressFrac: 1.0,
  };
  let swirlRafId = null;
  let swirlRunning = false;
  let swirlLastMs = 0;
  let hkRafId = null;
  let hkRunning = false;
  let hkStartMs = 0;
  let activePointerId = null;
  let dragLocked = false;
  let lastShadowLayout = { cx: 0, cy: 0, maxPlotR: 3.2, pxPerRs: 20 };

  function isReducedMotion() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );
  }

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

  function stopSwirlAnim() {
    if (swirlRafId !== null) {
      cancelAnimationFrame(swirlRafId);
      swirlRafId = null;
    }
    swirlRunning = false;
  }

  function startSwirlAnim() {
    stopSwirlAnim();
    if (isReducedMotion() || mode !== 'shadow' || shadowState.spinChi <= 0.01) {
      shadowState.swirlPhase = (shadowState.swirlPhase + 0.45) % (Math.PI * 2);
      draw();
      return false;
    }
    swirlRunning = true;
    swirlLastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!swirlRunning || mode !== 'shadow' || shadowState.spinChi <= 0.01) {
        stopSwirlAnim();
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (now - swirlLastMs) / 1000));
      swirlLastMs = now;
      shadowState.swirlPhase = (shadowState.swirlPhase + dt * (0.4 + shadowState.spinChi * 1.4)) % (Math.PI * 2);
      draw();
      swirlRafId = requestAnimationFrame(tick);
    };
    swirlRafId = requestAnimationFrame(tick);
    return true;
  }

  function stopHkAnim() {
    if (hkRafId !== null) {
      cancelAnimationFrame(hkRafId);
      hkRafId = null;
    }
    hkRunning = false;
  }

  function startHkAnim(durationMs = 4500, { onProgress, onDone } = {}) {
    stopHkAnim();
    if (isReducedMotion() || mode !== 'hk') {
      hkState.progressFrac = 1.0;
      draw();
      onProgress?.(1.0);
      onDone?.();
      return false;
    }
    hkRunning = true;
    hkState.progressFrac = 0;
    hkStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!hkRunning || mode !== 'hk') {
        stopHkAnim();
        return;
      }
      const p = Math.min(1, Math.max(0, (now - hkStartMs) / durationMs));
      hkState.progressFrac = p;
      draw();
      onProgress?.(p);
      if (p >= 1) {
        stopHkAnim();
        onDone?.();
        return;
      }
      hkRafId = requestAnimationFrame(tick);
    };
    hkRafId = requestAnimationFrame(tick);
    return true;
  }

  function setFlamm(patch) {
    stopSwirlAnim();
    stopHkAnim();
    mode = 'flamm';
    flammState = { ...flammState, ...patch };
    draw();
  }

  function setHafeleKeating(patch) {
    stopSwirlAnim();
    mode = 'hk';
    hkState = { ...hkState, ...patch };
    draw();
  }

  function setShadowOverlay(patch) {
    stopHkAnim();
    mode = 'shadow';
    shadowState = { ...shadowState, ...patch };
    draw();
  }

  function setDragLocked(locked) {
    dragLocked = Boolean(locked);
  }

  function drawFlamm() {
    if (flammState.view3d) {
      drawFlamm3D();
      return;
    }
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
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const shortBody2d = String(flammState.bodyName || '').split(' (')[0];
    drawFittedText(ctx, `FLAMM SLICE · ${shortBody2d} (NOT A GRAVITY FUNNEL)`, padX, 16, Math.max(80, width - padX * 2), 'left');
    if (flammState.spinChi > 0.01) {
      ctx.font = '500 8.5px ui-monospace, monospace';
      ctx.fillStyle = '#F59E0B';
      drawFittedText(ctx, `Exact for χ = 0 only · see Scale-Shadow for χ=${flammState.spinChi.toFixed(2)}`, padX, 27, Math.max(80, width - padX * 2), 'left');
    }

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
    const sliceAlpha = Math.max(0.1, Math.min(1, flammState.sliceOpacity ?? 1));
    const drawBranch = (sign) => {
      ctx.strokeStyle = `rgba(245, 158, 11, ${sliceAlpha})`;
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

    // Optional radial gravitational vector field overlay (-GM/r^2 arrows pointing toward center)
    if (flammState.showFieldVectors) {
      const fAlpha = Math.max(0.1, Math.min(1, flammState.fieldOpacity ?? 0.7));
      ctx.strokeStyle = `rgba(56, 189, 248, ${fAlpha})`;
      ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(1, fAlpha + 0.15)})`;
      ctx.lineWidth = 1.4;
      const baseY = padTop + plotH - 8;
      for (const rVal of [1.6, 2.5, 4.0, 6.2, 8.8]) {
        const lenPx = Math.max(8, Math.min(34, 62 / (rVal * rVal)));
        for (const sgn of [-1, 1]) {
          const x0 = mapX(sgn * rVal);
          const x1 = x0 - sgn * lenPx;
          ctx.beginPath();
          ctx.moveTo(x0, baseY);
          ctx.lineTo(x1, baseY);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x1, baseY);
          ctx.lineTo(x1 + sgn * 4.5, baseY - 3);
          ctx.lineTo(x1 + sgn * 4.5, baseY + 3);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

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

    // Observer dot (clamped visually to 10 r_s) + 44px touch handle halo + dtau/dt readout
    const rPlot = Math.max(1.01, Math.min(rMaxPlot, flammState.rRatio));
    const zObs = 2 * Math.sqrt(rPlot - 1);
    const ox = mapX(rPlot);
    const oy = mapY(zObs);
    ctx.strokeStyle = activePointerId !== null ? 'rgba(45, 212, 191, 0.72)' : 'rgba(45, 212, 191, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(ox, oy, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#080B10';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Render dtau/dt_inf right beside observer dot
    const rateLabel = `dτ/dt∞ = ${flammState.dtauOverDt.toFixed(4)}`;
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#2DD4BF';
    ctx.textAlign = ox > width - 108 ? 'right' : 'left';
    ctx.fillText(rateLabel, ox > width - 108 ? ox - 10 : ox + 10, Math.max(padTop + 12, oy - 9));

    // Footer legend
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F43F5E';
    ctx.fillText('r_s', cx, padTop + plotH + 14);
    ctx.fillStyle = '#9FB0C4';
    drawFittedText(
      ctx,
      `1.5r_s photon · 2.6* shadow · 3.0r_s ISCO · r=${flammState.rRatio.toFixed(2)}r_s`,
      cx,
      height - 9,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawFlamm3D() {
    const basis = wellCamera.getBasis();
    const cam = wellCamera.getState();
    const rMaxPlot = 10;
    const zMax = 2 * Math.sqrt(rMaxPlot - 1);
    const mapWell3 = (r, thetaRad) => {
      const nr = Math.max(1.0, Math.min(rMaxPlot, r));
      const nz = (2 * Math.sqrt(nr - 1)) / zMax - 0.55;
      const radNorm = (nr / rMaxPlot) * 1.45;
      return projectPoint3D(
        [radNorm * Math.cos(thetaRad), radNorm * Math.sin(thetaRad), nz * 1.15],
        { basis, width, height, fovDeg: cam.fovDeg, panX: cam.panX, panY: cam.panY },
      );
    };

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const shortBody3d = String(flammState.bodyName || '').split(' (')[0];
    drawFittedText(ctx, `3D FLAMM EMBEDDING (L5 ILLUSTRATIVE) · ${shortBody3d} · NOT FUNNEL`, 12, 16, Math.max(80, width - 24), 'left');
    if (flammState.spinChi > 0.01) {
      ctx.font = '500 8.5px ui-monospace, monospace';
      ctx.fillStyle = '#F59E0B';
      drawFittedText(ctx, `Exact for χ = 0 only · χ=${flammState.spinChi.toFixed(2)}`, 12, 27, Math.max(80, width - 24), 'left');
    }

    const alpha = Math.max(0.15, Math.min(1, flammState.sliceOpacity ?? 1));
    ctx.lineWidth = 1.05;
    // Radial latitude rings on the revolved surface
    for (const rVal of [1.0, 1.5, 2.598, 3.0, 4.8, 7.2, 10.0]) {
      const isHorizon = rVal === 1.0;
      const isPhoton = rVal === 1.5;
      const isIsco = rVal === 3.0;
      ctx.strokeStyle = isHorizon
        ? 'rgba(244, 63, 94, 0.92)'
        : isPhoton
          ? 'rgba(56, 189, 248, 0.78)'
          : isIsco
            ? 'rgba(45, 212, 191, 0.75)'
            : `rgba(245, 158, 11, ${0.42 * alpha})`;
      ctx.lineWidth = isHorizon ? 1.8 : 1.05;
      ctx.beginPath();
      let started = false;
      for (let d = 0; d <= 360; d += 12) {
        const pt = mapWell3(rVal, (d * Math.PI) / 180);
        if (pt) {
          if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
          else ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
    }

    // 16 Azimuthal Flamm curves z(r) = 2 sqrt(r - 1)
    ctx.strokeStyle = `rgba(245, 158, 11, ${0.52 * alpha})`;
    ctx.lineWidth = 1.0;
    for (let m = 0; m < 16; m += 1) {
      const th = (m / 16) * Math.PI * 2;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= 18; s += 1) {
        const u = s / 18;
        const r = 1.0 + (rMaxPlot - 1.0) * (u * u);
        const pt = mapWell3(r, th);
        if (pt) {
          if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
          else ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
    }

    if (flammState.showFieldVectors) {
      const fAlpha = Math.max(0.15, Math.min(1, flammState.fieldOpacity ?? 0.7));
      ctx.strokeStyle = `rgba(56, 189, 248, ${fAlpha})`;
      ctx.lineWidth = 1.4;
      for (const az of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
        const pOuter = mapWell3(7.5, az);
        const pInner = mapWell3(4.2, az);
        if (pOuter && pInner) {
          ctx.beginPath();
          ctx.moveTo(pOuter.x, pOuter.y);
          ctx.lineTo(pInner.x, pInner.y);
          ctx.stroke();
        }
      }
    }

    // Glowing Observer Bead on revolved 3D throat + exact clock rate readout
    const rPlot = Math.max(1.01, Math.min(rMaxPlot, flammState.rRatio));
    const obsPt = mapWell3(rPlot, 0.35);
    if (obsPt) {
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(obsPt.x, obsPt.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#080B10';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '600 9.5px ui-monospace, monospace';
      ctx.fillStyle = '#2DD4BF';
      ctx.fillText(`dτ/dt∞ = ${flammState.dtauOverDt.toFixed(4)}`, obsPt.x + 8, obsPt.y - 6);
    }

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    drawFittedText(
      ctx,
      `Drag/Pinch 3D · r=${flammState.rRatio.toFixed(2)} r_s · r_s | 1.5 | 3.0 r_s`,
      width / 2,
      height - 9,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawHkLatitudeInset(cx, cy, rOuter) {
    const latRad = ((hkState.latitudeDeg || 0) * Math.PI) / 180;
    const latR = Math.max(8, rOuter * Math.cos(latRad));

    // Earth disk & equator
    ctx.fillStyle = 'rgba(12, 17, 25, 0.88)';
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.5)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Earth spin arrow (CCW looking from North Pole)
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter + 5, -0.6, 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ωE', cx, cy + rOuter + 14);

    // Selected latitude ring
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.arc(cx, cy, latR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // North Pole dot
    ctx.fillStyle = '#9FB0C4';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Flight marker on latitude ring / meridian driven by progressFrac
    const frac = Math.max(0, Math.min(1, hkState.progressFrac ?? 1));
    let px;
    let py;
    let vx;
    let vy;
    if (hkState.direction === 'polar') {
      const a = -Math.PI / 2 + frac * Math.PI * 2;
      px = cx + Math.cos(a) * rOuter * 0.25;
      py = cy + Math.sin(a) * rOuter * 0.85;
      vx = -Math.sin(a) * 0.25;
      vy = Math.cos(a) * 0.85;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rOuter * 0.25, rOuter * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const sign = hkState.direction === 'east' ? -1 : 1; // CCW = East from North Pole
      const a = -Math.PI / 2 + sign * frac * Math.PI * 2;
      px = cx + Math.cos(a) * latR;
      py = cy + Math.sin(a) * latR;
      vx = -Math.sin(a) * sign;
      vy = Math.cos(a) * sign;
    }
    const vLen = Math.hypot(vx, vy) || 1;
    const ux = vx / vLen;
    const uy = vy / vLen;

    ctx.strokeStyle = hkState.netNs < 0 ? '#F43F5E' : '#2DD4BF';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + ux * 9, py + uy * 9);
    ctx.stroke();
    ctx.fillStyle = hkState.netNs < 0 ? '#F43F5E' : '#2DD4BF';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '600 7.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'center';
    ctx.fillText('N-POLE VIEW', cx, cy - rOuter - 5);
  }

  function drawHafeleKeating() {
    const showInset = width >= 250;
    const insetR = showInset ? Math.min(28, Math.max(20, width * 0.075)) : 0;
    const padT = 30;
    const padB = 34;
    const fracNow = Math.max(0, Math.min(1, hkState.progressFrac ?? 1));

    const hasObs = typeof hkState.observedNs === 'number' && typeof hkState.observedErrNs === 'number';
    const hasLegs = Array.isArray(hkState.legPoints) && hkState.legPoints.length > 0;
    const vals = [0, hkState.grNs, hkState.srNs, hkState.netNs];
    if (hasObs) {
      vals.push(hkState.observedNs + hkState.observedErrNs, hkState.observedNs - hkState.observedErrNs);
    }
    if (hasLegs) {
      for (const p of hkState.legPoints) {
        vals.push(p.grCum, p.srCum, p.netCum);
      }
    }
    const minV = Math.min(...vals) * 1.18 - 20;
    const maxV = Math.max(...vals) * 1.18 + 20;
    const padL = Math.max(48, Math.min(58, `${Math.round(minV)} ns`.length * 6.5 + 10));
    const padR = showInset ? insetR * 2 + 28 : 16;
    const pw = Math.max(80, width - padL - padR);
    const mapX = (frac) => padL + frac * pw;
    const ph = Math.max(90, height - padT - padB);
    const mapY = (v) => padT + ((maxV - v) / (maxV - minV)) * ph;

    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const latTag = hasLegs
      ? `${hkState.legPoints.length}-LEG ROUTE`
      : hkState.latitudeDeg && hkState.latitudeDeg > 0
        ? `@ ${hkState.latitudeDeg.toFixed(0)}°N`
        : 'EQUATORIAL';
    drawFittedText(
      ctx,
      hkState.direction === 'polar' && !hasLegs
        ? `POLAR MERIDIAN · NO CROSS-TERM (${hkState.lapHours.toFixed(1)}h)`
        : `HAFELE-KEATING ${hasLegs ? 'MULTI-LEG' : hkState.direction.toUpperCase()} · ${latTag} (${hkState.lapHours.toFixed(1)}h)`,
      12,
      16,
      Math.max(80, width - 24),
      'left',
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

    // Real 1971 observed uncertainty band at end of lap (East/West only)
    if (hasObs) {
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
    }

    const drawSeries = (key, endVal, color, lineW = 2) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(mapX(0), mapY(0));
      if (hasLegs) {
        for (const p of hkState.legPoints) {
          ctx.lineTo(mapX(p.frac), mapY(p[key]));
        }
      } else {
        ctx.lineTo(mapX(1), mapY(endVal));
      }
      ctx.stroke();

      ctx.fillStyle = color;
      if (hasLegs) {
        for (const p of hkState.legPoints) {
          ctx.beginPath();
          ctx.arc(mapX(p.frac), mapY(p[key]), 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.arc(mapX(1), mapY(endVal), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const evalSeriesAt = (key, endVal, frac) => {
      if (!hasLegs) return endVal * frac;
      let prevF = 0;
      let prevV = 0;
      for (const p of hkState.legPoints) {
        if (frac <= p.frac) {
          const span = Math.max(1e-9, p.frac - prevF);
          return prevV + ((frac - prevF) / span) * (p[key] - prevV);
        }
        prevF = p.frac;
        prevV = p[key];
      }
      return hkState.legPoints[hkState.legPoints.length - 1][key];
    };

    drawSeries('grCum', hkState.grNs, '#F59E0B', 1.8);
    drawSeries('srCum', hkState.srNs, '#38BDF8', 1.8);
    drawSeries('netCum', hkState.netNs, hkState.netNs < 0 ? '#F43F5E' : '#2DD4BF', 2.6);

    // Glowing progress playhead line & dots along active scrub fraction
    if (fracNow < 0.999) {
      const pxNow = mapX(fracNow);
      ctx.strokeStyle = 'rgba(230, 237, 245, 0.42)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(pxNow, padT);
      ctx.lineTo(pxNow, padT + ph);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const [k, endV, col] of [
        ['grCum', hkState.grNs, '#F59E0B'],
        ['srCum', hkState.srNs, '#38BDF8'],
        ['netCum', hkState.netNs, hkState.netNs < 0 ? '#F43F5E' : '#2DD4BF'],
      ]) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(pxNow, mapY(evalSeriesAt(k, endV, fracNow)), 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#080B10';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    if (showInset) {
      drawHkLatitudeInset(width - insetR - 14, padT + insetR + 18, insetR);
    }

    // Labels
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText(`${Math.round(maxV)} ns`, padL - 5, padT + 6);
    ctx.fillText('0 ns', padL - 5, y0 + 3);
    ctx.fillText(`${Math.round(minV)} ns`, padL - 5, padT + ph);

    ctx.fillStyle = '#9FB0C4';
    drawFittedText(
      ctx,
      hasObs
        ? `Amber GR · Cyan SR · Net ${hkState.netNs.toFixed(1)}ns · Obs ${hkState.observedNs}±${hkState.observedErrNs}ns`
        : `Amber GR · Cyan SR · Net ${hkState.netNs.toFixed(1)}ns · East/West midpoint`,
      width / 2,
      height - 10,
      Math.max(80, width - 16),
      'center',
    );
  }

  function drawShadowOverlay() {
    const cx = width / 2;
    const cy = height * 0.52;
    const maxPlotR = Math.max(3.2, Math.min(8, Math.max(shadowState.rRatio, shadowState.refRatio ?? 2.8, shadowState.surfaceRatio && shadowState.surfaceRatio < 9 ? shadowState.surfaceRatio : 0, 3.0)) * 1.08);
    const maxPx = Math.min(width * 0.38, height * 0.34);
    const pxPerRs = maxPx / maxPlotR;
    lastShadowLayout = { cx, cy, maxPlotR, pxPerRs };

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const shortShadowBody = String(shadowState.bodyName || '').split(' (')[0];
    drawFittedText(ctx, `SCALE-SHADOW RING · ${shortShadowBody} (HYPOTHETICAL SCALE)`, 12, 16, Math.max(80, width - 24), 'left');

    // Apparent EHT shadow capture disk (b_crit = 2.598 r_s)
    const rShadowPx = 2.598 * pxPerRs;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, rShadowPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Prograde ISCO ring (3.0 r_s at chi=0, shrinks to 0.619 r_s at chi=0.998)
    const proIscoOverRs = shadowState.progradeIscoOverRs ?? 3.0;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3, proIscoOverRs * pxPerRs), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Prograde photon orbit ring (shrinks from 1.5 r_s down toward 0.5 r_s as spinChi -> 1)
    const photonOverRs = shadowState.progradePhotonOverRs ?? 1.5;
    ctx.strokeStyle = shadowState.spinChi > 0.01 ? '#2DD4BF' : '#38BDF8';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3, photonOverRs * pxPerRs), 0, Math.PI * 2);
    ctx.stroke();

    // Equatorial ergosphere (r_s = 2*rg), Kerr horizon r_+, and prograde ZAMO swirl vectors
    const rPlusOverRs = shadowState.rPlusOverRs ?? 1.0;
    if (shadowState.spinChi > 0.01) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, 1.0 * pxPerRs), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw 4 prograde ZAMO frame-dragging curved arcs just outside r_+
      const swirlR = Math.max(5, ((rPlusOverRs + 1.0) * 0.5) * pxPerRs);
      const sweep = 0.25 + shadowState.spinChi * 0.65;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 4; k += 1) {
        const a0 = (k * Math.PI) / 2 + 0.15 + (shadowState.swirlPhase || 0);
        const a1 = a0 + sweep;
        ctx.beginPath();
        ctx.arc(cx, cy, swirlR, a0, a1);
        ctx.stroke();
        const tipX = cx + swirlR * Math.cos(a1);
        const tipY = cy + swirlR * Math.sin(a1);
        const tx = -Math.sin(a1);
        const ty = Math.cos(a1);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - tx * 5 + ty * 2.5, tipY - ty * 5 - tx * 2.5);
        ctx.lineTo(tipX - tx * 5 - ty * 2.5, tipY - ty * 5 + tx * 2.5);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = '#04060A';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3, rPlusOverRs * pxPerRs), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Optional radial inverse-square field vectors (distinct from spacetime metric)
    if (shadowState.showFieldVectors) {
      const fAlpha = Math.max(0.1, Math.min(1, shadowState.fieldOpacity ?? 0.7));
      ctx.strokeStyle = `rgba(56, 189, 248, ${fAlpha})`;
      ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(1, fAlpha + 0.15)})`;
      ctx.lineWidth = 1.25;
      for (let a = 0; a < 8; a += 1) {
        const th = (a * Math.PI) / 4;
        const ux = Math.cos(th);
        const uy = Math.sin(th);
        const rOuter = Math.min(maxPx * 0.95, Math.max(rShadowPx + 18, 2.8 * pxPerRs));
        const rInner = Math.max(rPlusOverRs * pxPerRs + 6, rOuter - 14);
        const x0 = cx + ux * rOuter;
        const y0 = cy + uy * rOuter;
        const x1 = cx + ux * rInner;
        const y1 = cy + uy * rInner;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + ux * 4 - uy * 2.4, y1 + uy * 4 + ux * 2.4);
        ctx.lineTo(x1 + ux * 4 + uy * 2.4, y1 + uy * 4 - ux * 2.4);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Reference comparison orbit or real surface ring
    if (typeof shadowState.refRatio === 'number' && shadowState.refRatio > 0 && shadowState.refRatio <= maxPlotR * 1.1) {
      const refPx = Math.min(maxPx * 1.05, Math.max(4, shadowState.refRatio * pxPerRs));
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, refPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Solid compact star surface ring (e.g. neutron star / white dwarf outside r_s)
    if (shadowState.surfaceRatio && shadowState.surfaceRatio > 1.01 && shadowState.surfaceRatio <= maxPlotR * 1.1) {
      const surfPx = Math.max(5, shadowState.surfaceRatio * pxPerRs);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.13)';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, surfPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Active observer radius ring (or right-edge arrow when beyond plotted max)
    if (shadowState.rRatio <= maxPlotR * 1.08) {
      const obsPx = Math.max(4, shadowState.rRatio * pxPerRs);
      ctx.strokeStyle = activePointerId !== null ? 'rgba(45, 212, 191, 0.72)' : 'rgba(45, 212, 191, 0.26)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(cx + obsPx, cy, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(cx + obsPx, cy, 4.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const edgeX = Math.min(width - 14, cx + maxPx * 1.08);
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.moveTo(edgeX, cy);
      ctx.lineTo(edgeX - 8, cy - 5);
      ctx.lineTo(edgeX - 8, cy + 5);
      ctx.closePath();
      ctx.fill();
      ctx.font = '600 9px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${shadowState.rRatio.toFixed(1)} r_s →`, edgeX - 10, cy - 8);
    }

    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F59E0B';
    ctx.fillText(
      shadowState.spinChi > 0.01
        ? `r+ = ${rPlusOverRs.toFixed(3)} r_s  ·  ISCO = ${proIscoOverRs.toFixed(3)} r_s (χ=${shadowState.spinChi.toFixed(2)})`
        : `r_s = ${shadowState.rsLabel}   |   Shadow (2.6 r_s) = ${shadowState.shadowLabel}`,
      cx,
      height - 22,
    );
    ctx.fillStyle = '#2DD4BF';
    ctx.fillText(`Ref: ${shadowState.refLabel}`, cx, height - 8);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (mode === 'hk') drawHafeleKeating();
    else if (mode === 'shadow') drawShadowOverlay();
    else drawFlamm();
  }

  // Pointer drag support for observer probe on Flamm & Shadow modes (pointerId-tracked)
  function emitRadiusFromPointer(e) {
    if (typeof onRadiusDrag !== 'function' || width < 10 || height < 10) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (mode === 'flamm') {
      const padX = 18;
      const halfW = Math.max(10, (width - padX * 2) / 2);
      const rRatio = Math.max(1.01, Math.min(100, (Math.abs(x - width / 2) / halfW) * 10));
      onRadiusDrag(rRatio);
    } else if (mode === 'shadow') {
      const distPx = Math.hypot(x - lastShadowLayout.cx, y - lastShadowLayout.cy);
      const rRatio = Math.max(1.01, Math.min(100, distPx / Math.max(1, lastShadowLayout.pxPerRs)));
      onRadiusDrag(rRatio);
    }
  }

  function isNearObserverHandle(e) {
    if (dragLocked) return true;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (mode === 'flamm') {
      const padX = 18;
      const padTop = 30;
      const cx = width / 2;
      const halfW = (width - padX * 2) / 2;
      const plotH = Math.max(90, height - padTop - 44);
      const rPlot = Math.max(1.01, Math.min(10, flammState.rRatio));
      const ox = cx + (rPlot / 10) * halfW;
      const oy = padTop + (1 - (2 * Math.sqrt(rPlot - 1)) / 6) * plotH;
      return Math.hypot(x - ox, y - oy) <= 28;
    }
    if (mode === 'shadow' && shadowState.rRatio <= lastShadowLayout.maxPlotR * 1.08) {
      const ox = lastShadowLayout.cx + Math.max(4, shadowState.rRatio * lastShadowLayout.pxPerRs);
      const oy = lastShadowLayout.cy;
      return Math.hypot(x - ox, y - oy) <= 28;
    }
    return false;
  }

  const wellPointerCtrl = createUnifiedPointerController(canvas, {
    tapSlopPx: 10,
    capturePointer: false,
    onDrag: ({ dx, dy }) => {
      if (mode !== 'flamm' || !flammState.view3d) return;
      wellCamera.orbitBy(-dx * 0.5, dy * 0.45);
      draw();
    },
    onPinch: ({ scaleFactor }) => {
      if (mode !== 'flamm' || !flammState.view3d) return;
      wellCamera.zoomBy(scaleFactor);
      draw();
    },
    onWheel: ({ factor }) => {
      if (mode !== 'flamm' || !flammState.view3d) return;
      wellCamera.zoomBy(factor);
      draw();
    },
    onTap: () => {
      if (mode !== 'flamm' || !flammState.view3d) return;
      wellCamera.reset({ instant: true });
      draw();
    },
  });

  const onPointerDown = (e) => {
    if (mode === 'flamm' && flammState.view3d) return;
    if ((mode !== 'flamm' && mode !== 'shadow') || typeof onRadiusDrag !== 'function') return;
    if (activePointerId !== null) return;
    if (!isNearObserverHandle(e)) return;
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    emitRadiusFromPointer(e);
  };
  const onPointerMove = (e) => {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    emitRadiusFromPointer(e);
  };
  const onPointerEnd = (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      activePointerId = null;
      draw();
    }
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setFlamm,
    setShadowOverlay,
    setHafeleKeating,
    setDragLocked,
    startSwirlAnim,
    stopSwirlAnim,
    isSwirlAnimating: () => swirlRunning,
    startHkAnim,
    stopHkAnim,
    isHkAnimating: () => hkRunning,
    getWellCameraState: () => wellCamera.getState(),
    destroy() {
      stopSwirlAnim();
      stopHkAnim();
      wellPointerCtrl.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      ro?.disconnect();
    },
  };
}
