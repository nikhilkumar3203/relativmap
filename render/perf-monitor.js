/**
 * Real-Device Performance Telemetry Monitor & Adaptive DPR Thermal Brake.
 * Tracks rolling frame timings (fps, avg/p95 ms), GPU/WebGL driver capability strings,
 * world-line draw budgets, Worker step duration, and automatically scales down DPR if
 * sustained playback frame times exceed mobile WebView thermal thresholds (> 28 ms).
 */

export function createPerfMonitor({ windowSize = 60 } = {}) {
  const frameSamplesMs = new Float64Array(windowSize);
  let sampleIdx = 0;
  let sampleCount = 0;
  let lastFrameStampMs = null;

  let enabled = false;
  let dprScaleFactor = 1.0;
  let slowFrames = 0;
  let fastFrames = 0;

  let gpuInfo = {
    api: 'canvas2d',
    gpuRenderer: 'Software / 2D Canvas',
    webglVersion: '-',
    glslVersion: '-',
    highpFragSupported: false,
  };
  let lastWorkerStepMs = 0;
  let lastLineStats = { segmentsDrawn: 0, verticesDrawn: 0, drawCalls: 0 };
  let lastEffectiveDpr = 1;

  function inspectGlCapabilities(gl, apiName = 'webgl1') {
    if (!gl) {
      gpuInfo = {
        api: 'canvas2d',
        gpuRenderer: 'Software / 2D Canvas',
        webglVersion: '-',
        glslVersion: '-',
        highpFragSupported: false,
      };
      return getSnapshot();
    }
    let renderer = 'WebGL GPU';
    let version = apiName;
    let glsl = 'GLSL ES 1.00';
    let highp = true;
    try {
      const dbg = gl.getExtension?.('WEBGL_debug_renderer_info');
      if (dbg && typeof gl.getParameter === 'function') {
        renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gl.getParameter(gl.RENDERER ?? 0x1F01) || renderer;
      } else if (typeof gl.getParameter === 'function') {
        renderer = gl.getParameter(gl.RENDERER ?? 0x1F01) || renderer;
      }
      if (typeof gl.getParameter === 'function') {
        version = gl.getParameter(gl.VERSION ?? 0x1F02) || version;
        glsl = gl.getParameter(gl.SHADING_LANGUAGE_VERSION ?? 0x8B8C) || glsl;
      }
      if (typeof gl.getShaderPrecisionFormat === 'function') {
        const fmt = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER ?? 35632, gl.HIGH_FLOAT ?? 36338);
        highp = Boolean(fmt && fmt.precision > 0);
      }
    } catch {
      // Safe fallback when driver masks renderer strings or in spy contexts
    }
    gpuInfo = {
      api: apiName,
      gpuRenderer: String(renderer),
      webglVersion: String(version),
      glslVersion: String(glsl),
      highpFragSupported: highp,
    };
    return getSnapshot();
  }

  function recordFrame(nowMs = null, { isActivePlayback = false } = {}) {
    const t = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (lastFrameStampMs !== null) {
      const dt = t - lastFrameStampMs;
      if (dt > 0.2 && dt < 2000) {
        frameSamplesMs[sampleIdx] = dt;
        sampleIdx = (sampleIdx + 1) % windowSize;
        if (sampleCount < windowSize) sampleCount += 1;

        if (isActivePlayback) {
          if (dt > 28) {
            slowFrames += 1;
            fastFrames = 0;
            if (slowFrames >= 24) {
              dprScaleFactor = Math.max(0.55, Number((dprScaleFactor * 0.85).toFixed(2)));
              slowFrames = 0;
            }
          } else if (dt < 18) {
            fastFrames += 1;
            slowFrames = 0;
            if (fastFrames >= 90 && dprScaleFactor < 1.0) {
              dprScaleFactor = Math.min(1.0, Number((dprScaleFactor + 0.1).toFixed(2)));
              fastFrames = 0;
            }
          }
        }
      }
    }
    lastFrameStampMs = t;
  }

  function computeEffectiveDpr(nativeDpr = 1, maxCap = 1.5) {
    const scaled = Math.min(maxCap, Math.max(1, nativeDpr) * dprScaleFactor);
    lastEffectiveDpr = Math.max(1, Number(scaled.toFixed(2)));
    return lastEffectiveDpr;
  }

  function setWorkerStepMs(ms) {
    if (Number.isFinite(ms) && ms >= 0) lastWorkerStepMs = ms;
  }

  function setLineStats(stats) {
    if (stats) lastLineStats = { ...stats };
  }

  function setEnabled(val) {
    enabled = Boolean(val);
    return enabled;
  }

  function resetAdaptiveDpr() {
    dprScaleFactor = 1.0;
    slowFrames = 0;
    fastFrames = 0;
  }

  function getSnapshot() {
    if (sampleCount === 0) {
      return {
        enabled,
        fps: 0,
        avgFrameMs: 0,
        p95FrameMs: 0,
        sampleCount: 0,
        dprScaleFactor,
        effectiveDpr: lastEffectiveDpr,
        adaptiveDprThrottled: dprScaleFactor < 0.99,
        workerStepMs: lastWorkerStepMs,
        lineStats: { ...lastLineStats },
        ...gpuInfo,
      };
    }
    const vals = [];
    let sum = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const v = frameSamplesMs[i];
      vals.push(v);
      sum += v;
    }
    vals.sort((a, b) => a - b);
    const avg = sum / sampleCount;
    const p95 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))];
    return {
      enabled,
      fps: avg > 0 ? Math.min(240, Math.round(1000 / avg)) : 0,
      avgFrameMs: Number(avg.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      sampleCount,
      dprScaleFactor,
      effectiveDpr: lastEffectiveDpr,
      adaptiveDprThrottled: dprScaleFactor < 0.99,
      workerStepMs: Number(lastWorkerStepMs.toFixed(2)),
      lineStats: { ...lastLineStats },
      ...gpuInfo,
    };
  }

  function drawOverlayChip(ctx, width, cleanMode = false) {
    if (!enabled || cleanMode || !ctx || width < 140) return;
    const s = getSnapshot();
    const lines = [
      `${s.api.toUpperCase()} · ${s.fps} FPS (${s.avgFrameMs.toFixed(1)} ms, p95 ${s.p95FrameMs.toFixed(1)})`,
      `DPR ${s.effectiveDpr}x${s.adaptiveDprThrottled ? ' (THR)' : ''} · Lines ${s.lineStats.segmentsDrawn} (${s.lineStats.drawCalls} DC) · Wkr ${s.workerStepMs.toFixed(1)} ms`,
    ];
    ctx.save();
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const wBox = Math.min(width - 16, Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1]).width) + 16);
    const x0 = width - wBox - 8;
    const y0 = 8;
    ctx.fillStyle = 'rgba(8, 11, 16, 0.84)';
    ctx.strokeStyle = s.adaptiveDprThrottled ? 'rgba(245, 158, 11, 0.7)' : 'rgba(45, 212, 191, 0.55)';
    ctx.lineWidth = 1;
    ctx.fillRect(x0, y0, wBox, 36);
    ctx.strokeRect(x0, y0, wBox, 36);
    ctx.fillStyle = s.adaptiveDprThrottled ? '#FBBF24' : '#2DD4BF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(lines[0], x0 + 8, y0 + 6);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(lines[1], x0 + 8, y0 + 20);
    ctx.restore();
  }

  return {
    inspectGlCapabilities,
    recordFrame,
    computeEffectiveDpr,
    setWorkerStepMs,
    setLineStats,
    setEnabled,
    isEnabled: () => enabled,
    resetAdaptiveDpr,
    getSnapshot,
    drawOverlayChip,
  };
}
