/**
 * HiDPI Canvas 2D renderer for RelativMap 6.0 Gravity Clock Lab (`ladder` sub-tab).
 * Draws side-by-side Reference vs Probe analog clock dials, an altitude/radius gauge,
 * and an exact accumulated proper-time difference (Delta tau) strip.
 * Zero idle animation: ticks ONLY after explicit start() call; pauses cleanly on hide/background.
 */

export function createGravityClocksRenderer(canvas, { onTick } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let rafId = null;
  let running = false;
  let lastFrameMs = 0;

  let state = {
    scenarioTitle: 'Earth (IAG 2015 Geoid W0)',
    refLabel: 'Reference (Geoid W0)',
    refSub: 'Coordinate / sea-level',
    probeLabel: 'Probe Clock',
    probeSub: 'GPS 20,189 km',
    // Fractional rate difference: (d_tau_probe - d_tau_ref) / dt_ref
    // Positive = Probe ticks faster than Reference.
    fractionalDiff: 4.464e-10,
    rateLabel: '+38.575 us/d',
    altitudeFrac: 0.72, // normalized 0..1 on visual tower/well gauge
    altitudeDisplay: '20,189 km',
    timeScale: 86400, // simulated reference seconds per 1 real second
    timeScaleLabel: '1 day/s',
    elapsedRefS: 0,
    isStrongField: false,
    equationLabel: 'ΔΦ/c² − v²/(2c²)',
    frameBadge: 'Weak-field vs W0',
  };

  function isReducedMotion() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );
  }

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

  function resetAccum() {
    state.elapsedRefS = 0;
    draw();
    onTick?.(getTelemetry());
  }

  function getTelemetry() {
    const deltaTauS = state.elapsedRefS * state.fractionalDiff;
    return {
      elapsedRefS: state.elapsedRefS,
      deltaTauS,
      fractionalDiff: state.fractionalDiff,
      running,
    };
  }

  function step(dtRealS) {
    if (!Number.isFinite(dtRealS) || dtRealS <= 0) return getTelemetry();
    const clamped = Math.min(dtRealS, 0.25);
    state.elapsedRefS += clamped * state.timeScale;
    draw();
    const tel = getTelemetry();
    onTick?.(tel);
    return tel;
  }

  function stop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    running = false;
    draw();
  }

  function start() {
    if (running) return true;
    if (isReducedMotion()) {
      // Deterministic single-step preview instead of looping animation
      state.elapsedRefS += state.timeScale;
      draw();
      onTick?.(getTelemetry());
      return false;
    }
    running = true;
    lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!running) {
        stop();
        return;
      }
      const dtS = Math.max(0, (now - lastFrameMs) / 1000);
      lastFrameMs = now;
      step(dtS);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return true;
  }

  function formatCompactDuration(sec) {
    const a = Math.abs(sec);
    if (a < 60) return `${sec.toFixed(1)} s`;
    if (a < 3600) return `${(sec / 60).toFixed(2)} min`;
    if (a < 86400) return `${(sec / 3600).toFixed(2)} hr`;
    if (a < 365.25 * 86400) return `${(sec / 86400).toFixed(2)} d`;
    return `${(sec / (365.25 * 86400)).toFixed(2)} yr`;
  }

  function formatDeltaTau(dtS) {
    const a = Math.abs(dtS);
    const sign = dtS >= 0 ? '+' : '-';
    if (a === 0) return '0.000 ns';
    if (a < 1e-12) return `${sign}${(a * 1e15).toFixed(2)} fs`;
    if (a < 1e-9) return `${sign}${(a * 1e12).toFixed(3)} ps`;
    if (a < 1e-6) return `${sign}${(a * 1e9).toFixed(3)} ns`;
    if (a < 1e-3) return `${sign}${(a * 1e6).toFixed(3)} us`;
    if (a < 1) return `${sign}${(a * 1e3).toFixed(3)} ms`;
    if (a < 3600) return `${sign}${a.toFixed(3)} s`;
    return `${sign}${formatCompactDuration(a)}`;
  }

  function drawDial(cx, cy, radius, angleRad, accentColor, label, sub, valueText) {
    // Outer dial ring
    ctx.fillStyle = 'rgba(16, 22, 32, 0.92)';
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Accent top ring arc showing running state
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 3, -Math.PI / 2, -Math.PI / 2 + (((angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)));
    ctx.stroke();

    // 12 tick marks
    for (let i = 0; i < 12; i += 1) {
      const a = (i * Math.PI) / 6 - Math.PI / 2;
      const major = i % 3 === 0;
      const r0 = radius - (major ? 10 : 7);
      const r1 = radius - 4;
      ctx.strokeStyle = major ? '#9FB0C4' : 'rgba(122, 140, 163, 0.45)';
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Main hand (rotates with elapsed proper time)
    const handAngle = angleRad - Math.PI / 2;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(handAngle) * (radius * 0.68), cy + Math.sin(handAngle) * (radius * 0.68));
    ctx.stroke();

    // Center hub
    ctx.fillStyle = '#E6EDF5';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Labels above & below dial
    ctx.textAlign = 'center';
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.fillStyle = '#E6EDF5';
    ctx.fillText(label, cx, cy - radius - 14);
    ctx.font = '500 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText(sub, cx, cy - radius - 3);

    ctx.font = '700 10.5px ui-monospace, monospace';
    ctx.fillStyle = accentColor;
    ctx.fillText(valueText, cx, cy + radius + 15);
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    // Subtle header
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(
      `CLOCK LAB  ·  ${state.scenarioTitle.toUpperCase()}  ·  ${running ? `RUNNING (${state.timeScaleLabel})` : 'PAUSED'}`,
      12,
      16,
    );

    const dialAreaY = height * 0.48;
    const dialR = Math.max(30, Math.min(54, width * 0.145, height * 0.25));
    const leftCx = width * 0.26;
    const rightCx = width * 0.74;
    const midX = width * 0.5;

    // Center altitude / gravitational-well tower gauge
    const towerTop = dialAreaY - dialR + 6;
    const towerBot = dialAreaY + dialR - 6;
    const towerH = Math.max(40, towerBot - towerTop);

    ctx.strokeStyle = 'rgba(122, 140, 163, 0.35)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(midX, towerTop);
    ctx.lineTo(midX, towerBot);
    ctx.stroke();

    const frac = Math.max(0, Math.min(1, state.altitudeFrac));
    const probeY = state.isStrongField
      ? towerTop + frac * towerH // deeper well closer to bottom
      : towerBot - frac * towerH; // higher altitude closer to top

    // Active gauge segment
    ctx.strokeStyle = state.isStrongField ? '#F43F5E' : '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(midX, state.isStrongField ? towerTop : towerBot);
    ctx.lineTo(midX, probeY);
    ctx.stroke();

    // Probe dot on tower
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(midX, probeY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#080B10';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.fillText(state.isStrongField ? 'r∞' : 'High', midX, towerTop - 7);
    ctx.fillText(state.isStrongField ? 'r_s' : 'Ref', midX, towerBot + 12);
    ctx.fillStyle = '#E6EDF5';
    ctx.fillText(state.altitudeDisplay, midX, probeY - 9);

    // Choose visually legible sweep base period matching current timeScale (1 turn per 12 * timeScale)
    const refTurns = state.timeScale > 0 ? state.elapsedRefS / Math.max(1, state.timeScale * 4) : 0;
    const probeTurns = refTurns * (1 + state.fractionalDiff);
    const refAngle = refTurns * Math.PI * 2;
    const probeAngle = probeTurns * Math.PI * 2;

    const deltaTauS = state.elapsedRefS * state.fractionalDiff;
    const probeColor = state.fractionalDiff >= 0 ? '#2DD4BF' : '#F43F5E';

    drawDial(
      leftCx,
      dialAreaY,
      dialR,
      refAngle,
      '#38BDF8',
      state.refLabel,
      state.refSub,
      `t = ${formatCompactDuration(state.elapsedRefS)}`,
    );
    drawDial(
      rightCx,
      dialAreaY,
      dialR,
      probeAngle,
      probeColor,
      state.probeLabel,
      state.probeSub,
      state.rateLabel,
    );

    // Bottom exact accumulated Delta tau strip
    const barY = height - 42;
    ctx.fillStyle = 'rgba(12, 17, 25, 0.9)';
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.95)';
    ctx.lineWidth = 1;
    ctx.fillRect(12, barY, width - 24, 30);
    ctx.strokeRect(12, barY, width - 24, 30);

    ctx.textAlign = 'left';
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.fillText(`ACCUMULATED Δτ (τ_probe − t_ref):`, 20, barY + 13);
    ctx.textAlign = 'right';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillStyle = probeColor;
    ctx.fillText(formatDeltaTau(deltaTauS), width - 20, barY + 13);

    ctx.textAlign = 'center';
    ctx.font = '500 8.8px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    const handNote = Math.abs(state.fractionalDiff) < 1e-3 && state.elapsedRefS > 0
      ? 'Dial hands match true fractional ratio (sub-pixel drift shown exactly in Δτ above)'
      : 'Hands track exact elapsed ratio dτ/dt';
    ctx.fillText(`${state.frameBadge} · ${handNote}`, width / 2, barY + 25);
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    resetAccum,
    step,
    start,
    stop,
    isRunning: () => running,
    getTelemetry,
    destroy() {
      stop();
      ro?.disconnect();
    },
  };
}
