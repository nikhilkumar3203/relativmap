/**
 * HiDPI Interactive 3D & 2D Canvas Renderer comparing:
 *  - Faint dashed Lorentz coordinate contraction (MEASUREMENT)
 *  - Bright Doppler-tinted Terrell-Penrose camera wireframe & translucent faces (OPTICAL)
 * Stage 3 v9.0 Upgrade:
 *  - Reuses Universal Visual Engine (`createOrbitCameraController` & `createUnifiedPointerController`)
 *    so users can drag in 3D (yaw/pitch) and two-finger pinch-zoom around both 3D shapes
 *    simultaneously, or tap once to snap/glide back to front pinhole alignment.
 */

import {
  createOrbitCameraController,
  createUnifiedPointerController,
  drawFittedText,
  prefersReducedMotion,
} from './visual-engine.js';

const DEG2RAD = Math.PI / 180;

export function createTerrellRenderer(canvas, terrellModule) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let glideRafId = null;
  let isDestroyed = false;

  const camera = createOrbitCameraController({
    lonDeg: 0,
    latDeg: 0,
    zoom: 1.0,
    minZoom: 0.75,
    maxZoom: 2.6,
    baseDistance: 5.5,
    fovDeg: 38,
  });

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

  function stopGlide() {
    if (glideRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(glideRafId);
    }
    glideRafId = null;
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

  function resetCamera({ instant = false } = {}) {
    const anim = camera.focusOn(0, 0, 1.0, { instant: instant || prefersReducedMotion() });
    if (!anim || typeof requestAnimationFrame !== 'function') {
      draw();
      return;
    }
    stopGlide();
    let prev = performance.now();
    const step = (now) => {
      if (isDestroyed) { stopGlide(); return; }
      const dt = (now - prev) / 1000;
      prev = now;
      const keep = camera.step(dt);
      draw();
      if (keep) glideRafId = requestAnimationFrame(step);
      else stopGlide();
    };
    glideRafId = requestAnimationFrame(step);
  }

  function rotateVertex(v, yawRad, pitchRad, camZoom, scale, cx, cy) {
    const x0 = v.x || 0;
    const y0 = v.y || 0;
    const z0 = v.z || 0;
    const cyaw = Math.cos(yawRad);
    const syaw = Math.sin(yawRad);
    const x1 = x0 * cyaw + z0 * syaw;
    const z1 = -x0 * syaw + z0 * cyaw;
    const cpit = Math.cos(pitchRad);
    const spit = Math.sin(pitchRad);
    const y2 = y0 * cpit - z1 * spit;
    const z2 = y0 * spit + z1 * cpit;
    const persp = 4.6 / Math.max(1.2, 4.6 - z2 * 0.65);
    return {
      px: cx + x1 * scale * camZoom * persp,
      py: cy - y2 * scale * camZoom * persp,
      zDepth: z2,
    };
  }

  function dopplerColor(factor) {
    if (factor >= 1.25) return '#38BDF8';
    if (factor >= 1.03) return '#2DD4BF';
    if (factor <= 0.8) return '#F43F5E';
    if (factor <= 0.97) return '#F59E0B';
    return '#E6EDF5';
  }

  function dopplerFillColor(factor) {
    if (factor >= 1.25) return 'rgba(56, 189, 248, 0.11)';
    if (factor >= 1.03) return 'rgba(45, 212, 191, 0.10)';
    if (factor <= 0.8) return 'rgba(244, 63, 94, 0.10)';
    if (factor <= 0.97) return 'rgba(245, 158, 11, 0.10)';
    return 'rgba(230, 237, 245, 0.08)';
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const isClamped = state.beta > 0.985;
    const beta = Math.max(0, Math.min(0.985, state.beta));
    const optRes = state.optRes ?? terrellModule.projectMesh({ shape: state.shape, beta, mode: 'OPTICAL', cameraDist: 22 });
    const measRes = state.measRes ?? terrellModule.projectMesh({ shape: state.shape, beta, mode: 'MEASUREMENT', cameraDist: 22 });

    const cam = camera.getState();
    const yawRad = cam.lonDeg * DEG2RAD;
    const pitchRad = cam.latDeg * DEG2RAD;
    const isOrbited = Math.abs(cam.lonDeg) > 0.5 || Math.abs(cam.latDeg) > 0.5 || Math.abs(cam.zoom - 1.0) > 0.02;

    const scale = Math.min(width, height) * (state.overlayMode ? 0.30 : 0.25);
    const cxL = state.overlayMode ? width * 0.5 : width * 0.28;
    const cxR = state.overlayMode ? width * 0.5 : width * 0.72;
    const cy = height * 0.52;

    if (!state.overlayMode) {
      ctx.strokeStyle = 'rgba(122, 140, 163, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(width / 2, 26);
      ctx.lineTo(width / 2, height - 24);
      ctx.stroke();
    }

    // MEASUREMENT (equal-time Lorentz ruler contraction)
    ctx.font = '600 9.5px ui-monospace, monospace';
    if (!state.overlayMode) {
      ctx.fillStyle = '#7A8CA3';
      drawFittedText(ctx, 'RULER MEAS. (L0/γ)', cxL, 16, Math.max(60, width * 0.44), 'center');
    } else {
      ctx.fillStyle = '#9FB0C4';
      drawFittedText(ctx, 'OVERLAY: MEASUREMENT vs TERRELL OPTICAL', width / 2, 16, Math.max(80, width - 20), 'center');
    }

    const measPts = measRes.value.vertices.map((v) => rotateVertex(v, yawRad, pitchRad, cam.zoom, scale, cxL, cy));
    ctx.strokeStyle = state.overlayMode ? 'rgba(148, 163, 184, 0.65)' : '#7A8CA3';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    for (const [i, j] of measRes.value.edges) {
      const a = measPts[i];
      const b = measPts[j];
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // OPTICAL (Terrell-Penrose retarded camera appearance + translucent Doppler cube facets + color)
    if (!state.overlayMode) {
      ctx.fillStyle = '#2DD4BF';
      drawFittedText(ctx, 'CAMERA (TERRELL–PENROSE)', cxR, 16, Math.max(60, width * 0.46), 'center');
    }

    const optPts = optRes.value.vertices.map((v) => rotateVertex(v, yawRad, pitchRad, cam.zoom, scale, cxR, cy));
    if (state.shape === 'cube' && optRes.value.vertices.length === 8) {
      const faces = [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 3, 7, 4],
        [1, 2, 6, 5],
        [3, 2, 6, 7],
        [0, 1, 5, 4],
      ];
      const sorted = faces
        .map((idxs) => ({
          idxs,
          depth: idxs.reduce((s, k) => s + optPts[k].zDepth, 0) / 4,
          avgDop: idxs.reduce((s, k) => s + optRes.value.vertices[k].dopplerFactor, 0) / 4,
        }))
        .sort((a, b) => a.depth - b.depth);
      for (const f of sorted) {
        ctx.fillStyle = dopplerFillColor(f.avgDop);
        ctx.beginPath();
        ctx.moveTo(optPts[f.idxs[0]].px, optPts[f.idxs[0]].py);
        for (let k = 1; k < 4; k += 1) ctx.lineTo(optPts[f.idxs[k]].px, optPts[f.idxs[k]].py);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.lineWidth = 1.8;
    const sortedEdges = [...optRes.value.edges]
      .map(([i, j]) => ({ i, j, depth: 0.5 * (optPts[i].zDepth + optPts[j].zDepth) }))
      .sort((a, b) => a.depth - b.depth);
    for (const { i, j } of sortedEdges) {
      const aV = optRes.value.vertices[i];
      const bV = optRes.value.vertices[j];
      const a = optPts[i];
      const b = optPts[j];
      const avgDop = 0.5 * (aV.dopplerFactor + bV.dopplerFactor);
      ctx.strokeStyle = dopplerColor(avgDop);
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
      ctx.stroke();
    }

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    if (state.overlayMode) {
      drawFittedText(
        ctx,
        `Meas W/H=${measRes.value.aspectRatio.toFixed(2)} · Opt W/H=${optRes.value.aspectRatio.toFixed(2)} · rot ${optRes.value.terrellRotation_deg.toFixed(1)}°`,
        width / 2,
        height - 20,
        Math.max(80, width - 16),
        'center',
      );
    } else {
      drawFittedText(ctx, `W/H = ${measRes.value.aspectRatio.toFixed(3)}`, cxL, height - 20, Math.max(50, width * 0.44), 'center');
      ctx.fillStyle = '#2DD4BF';
      drawFittedText(
        ctx,
        `W/H=${optRes.value.aspectRatio.toFixed(2)} · rot ${optRes.value.terrellRotation_deg.toFixed(1)}°`,
        cxR,
        height - 20,
        Math.max(50, width * 0.46),
        'center',
      );
    }

    const camNote = isOrbited
      ? `3D (${Math.round(cam.lonDeg)}°,${Math.round(cam.latDeg)}°) ${cam.zoom.toFixed(1)}× · Tap reset`
      : 'Drag/Pinch 3D orbit';
    ctx.fillStyle = isClamped ? '#F59E0B' : '#7A8CA3';
    drawFittedText(
      ctx,
      `+x (${beta.toFixed(3)}c) · pinhole 22R · ${camNote}${isClamped ? ' · β clamped ≤ 0.985' : ''}`,
      width / 2,
      height - 7,
      Math.max(80, width - 16),
      'center',
    );
  }

  const pointerCtrl = createUnifiedPointerController(canvas, {
    tapSlopPx: 10,
    onGestureStart: () => stopGlide(),
    onDrag: ({ dx, dy }) => {
      camera.orbitBy(-dx * 0.45, dy * 0.45);
      draw();
    },
    onPinch: ({ scaleFactor }) => {
      camera.zoomBy(scaleFactor);
      draw();
    },
    onWheel: ({ factor }) => {
      camera.zoomBy(factor);
      draw();
    },
    onTap: () => resetCamera(),
  });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    draw,
    resetCamera,
    getCameraState: () => camera.getState(),
    destroy() {
      isDestroyed = true;
      stopGlide();
      pointerCtrl.destroy();
      ro?.disconnect();
    },
  };
}
