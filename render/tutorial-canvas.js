/**
 * RelativMap v9.1.0 — Interactive 2D Canvas Tutorial Renderer.
 * Renders clean, phone-legible scientific diagrams directly from tutorial computeFrame() data,
 * reusing render/visual-engine.js responsive typography helpers (zero animation loops, zero external assets).
 */

import { drawFittedText, drawSplitHeader } from './visual-engine.js';

const BG = '#090E1A';
const PANEL = '#101828';
const GRID = '#1E293B';
const MUTED = '#94A3B8';
const TEXT = '#E2E8F0';
const EXACT = '#2DD4BF';
const SR = '#38BDF8';
const GR = '#F59E0B';
const WARN = '#F43F5E';
const PURPLE = '#A855F7';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function drawGridBg(ctx, w, h, titleLeft, titleRight) {
  ctx.save();
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = GRID;
  ctx.lineWidth = 0.7;
  const step = Math.max(24, Math.round(w / 11));
  for (let x = step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, h - 18);
    ctx.stroke();
  }
  for (let y = 32; y < h - 18; y += step) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(w - 10, y);
    ctx.stroke();
  }

  drawSplitHeader(ctx, titleLeft, titleRight, w, 15, {
    leftColor: TEXT,
    rightColor: EXACT,
  });
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, frac, color, labelLeft, labelRight) {
  ctx.save();
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = GRID;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  const fillW = clamp(Math.abs(frac), 0, 1) * w;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, fillW, h);
  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, labelLeft, x + 6, y + h / 2 + 3.5, Math.max(24, w * 0.56), 'left', 6.5);
  drawFittedText(ctx, labelRight, x + w - 6, y + h / 2 + 3.5, Math.max(24, w * 0.4), 'right', 6.5);
  ctx.restore();
}

function renderGpsClock(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, 'GPS Atomic Clocks (SR + GR)', frame.einsteinOn ? 'CALIBRATED ON' : 'UNCORRECTED OFF');
  const cx = clamp(w * 0.23, 54, 110);
  const cy = h * 0.56;
  const rOrbit = Math.min(cx - 12, (h - 46) * 0.43);

  ctx.save();
  ctx.strokeStyle = SR;
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, rOrbit, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Earth core
  ctx.fillStyle = '#0EA5E9';
  ctx.beginPath();
  ctx.arc(cx, cy, rOrbit * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // GPS satellite marker
  const sx = cx + Math.cos(-0.6) * rOrbit;
  const sy = cy + Math.sin(-0.6) * rOrbit;
  ctx.fillStyle = frame.einsteinOn ? EXACT : GR;
  ctx.beginPath();
  ctx.arc(sx, sy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, 'GPS 20,189 km', cx, cy + rOrbit + 13, rOrbit * 2 + 24, 'center', 6.2);

  // Comparison bars right side
  const bx = cx + rOrbit + 16;
  const bw = Math.max(80, w - bx - 12);
  const bH = 22;
  const topY = 34;
  drawBar(ctx, bx, topY, bw, bH, Math.abs(frame.srUsPerDay) / 50, SR, 'SR Speed (−7.21 μs/d)', `${frame.srUsPerDay.toFixed(2)}`);
  drawBar(ctx, bx, topY + 28, bw, bH, frame.grUsPerDay / 50, GR, 'GR Gravity (+45.79 μs/d)', `+${frame.grUsPerDay.toFixed(2)}`);
  drawBar(
    ctx,
    bx,
    topY + 56,
    bw,
    bH,
    frame.einsteinOn ? 0.02 : frame.netUsPerDay / 50,
    frame.einsteinOn ? EXACT : WARN,
    frame.einsteinOn ? `Calibrated (${frame.days}d)` : `Net Drift (${frame.days}d)`,
    `${frame.totalUs.toFixed(1)} μs · ${frame.driftKm.toFixed(1)} km`,
  );
  ctx.restore();
}

function renderProjectionTissot(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, frame.equalArea ? 'Equal Earth (Area-True)' : 'Mercator (Conformal)', `φ = ${frame.latDeg}°`);
  const leftX = w * 0.28;
  const rightX = w * 0.72;
  const cy = h * 0.56;
  const baseR = clamp(Math.min(w, h) * 0.095, 11, 20);

  ctx.save();
  // Equator circle
  ctx.strokeStyle = EXACT;
  ctx.lineWidth = 2;
  ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
  ctx.beginPath();
  ctx.arc(leftX, cy, baseR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sample latitude Tissot ellipse/circle
  if (frame.equalArea) {
    const shear = clamp(frame.mercatorK * 0.65, 1.0, 2.2);
    ctx.strokeStyle = GR;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
    ctx.beginPath();
    ctx.ellipse(rightX, cy, baseR * shear, baseR / shear, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const rScaled = clamp(baseR * Math.sqrt(frame.mercatorAreaScale), baseR, Math.min(w * 0.22, h * 0.34));
    ctx.strokeStyle = WARN;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
    ctx.beginPath();
    ctx.arc(rightX, cy, rScaled, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, 'Equator 0° (1.00× Area)', leftX, h - 18, w * 0.44, 'center', 6.5);
  drawFittedText(
    ctx,
    frame.equalArea ? `${frame.latDeg}° Area = 1.00× (sheared)` : `${frame.latDeg}° Area = ${frame.mercatorAreaScale.toFixed(1)}×!`,
    rightX,
    h - 18,
    w * 0.46,
    'center',
    6.5,
  );
  ctx.restore();
}

function renderLorentzTerrell(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, 'Ruler Measurement vs Optical Photo', `β = ${frame.beta.toFixed(2)}c`);
  const cy = h * 0.54;
  const size = clamp(Math.min(w, h) * 0.26, 26, 46);

  // Left: Lorentz ruler frame (L = L0 / gamma)
  const lx = w * 0.27;
  const contractedW = Math.max(4, size * frame.contractRatio);
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = MUTED;
  ctx.strokeRect(lx - size / 2, cy - size / 2, size, size);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.strokeStyle = SR;
  ctx.lineWidth = 2;
  ctx.fillRect(lx - contractedW / 2, cy - size / 2, contractedW, size);
  ctx.strokeRect(lx - contractedW / 2, cy - size / 2, contractedW, size);

  // Right: Terrell optical rotation (front face narrows cos(phi) while side face sin(phi) appears!)
  const rx = w * 0.72;
  if (frame.opticalMode) {
    const phi = Math.asin(clamp(frame.beta, 0, 0.985));
    const frontW = size * Math.cos(phi);
    const sideW = size * Math.sin(phi);
    const totalW = frontW + sideW;
    const x0 = rx - totalW / 2;
    ctx.fillStyle = 'rgba(45, 212, 191, 0.22)';
    ctx.strokeStyle = EXACT;
    ctx.fillRect(x0, cy - size / 2, sideW, size);
    ctx.strokeRect(x0, cy - size / 2, sideW, size);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.strokeStyle = GR;
    ctx.fillRect(x0 + sideW, cy - size / 2, frontW, size);
    ctx.strokeRect(x0 + sideW, cy - size / 2, frontW, size);
  } else {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.strokeStyle = MUTED;
    ctx.strokeRect(rx - size / 2, cy - size / 2, size, size);
  }

  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.fillStyle = SR;
  drawFittedText(ctx, `RULER L=${(frame.contractRatio * 100).toFixed(0)}% L₀`, lx, h - 18, w * 0.44, 'center', 6.5);
  ctx.fillStyle = EXACT;
  drawFittedText(
    ctx,
    frame.opticalMode ? `OPTICAL Rot ${frame.terrellRotDeg.toFixed(0)}° (side seen)` : 'Rest Cube (Toggle Optical)',
    rx,
    h - 18,
    w * 0.46,
    'center',
    6.5,
  );
  ctx.restore();
}

function renderLightClock(ctx, w, h, frame) {
  const flipped = frame.shipWatchesLab;
  drawGridBg(ctx, w, h, flipped ? 'Ship Watching Moving Lab Clock' : 'Lab Watching Moving Ship Clock', `γ = ${frame.gamma.toFixed(3)}×`);
  const topY = 38;
  const botY = h - 34;
  const lx = w * 0.22;
  const rx = w * 0.72;
  const dx = clamp((botY - topY) * frame.beta * 0.52, 10, w * 0.2);

  ctx.save();
  // Rest clock vertical bounce
  ctx.strokeStyle = MUTED;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(lx - 18, topY);
  ctx.lineTo(lx + 18, topY);
  ctx.moveTo(lx - 18, botY);
  ctx.lineTo(lx + 18, botY);
  ctx.stroke();

  ctx.strokeStyle = EXACT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lx, botY);
  ctx.lineTo(lx, topY);
  ctx.stroke();

  // Moving clock diagonal bounce
  ctx.strokeStyle = SR;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rx - dx - 16, botY);
  ctx.lineTo(rx - dx + 16, botY);
  ctx.moveTo(rx - 16, topY);
  ctx.lineTo(rx + 16, topY);
  ctx.moveTo(rx + dx - 16, botY);
  ctx.lineTo(rx + dx + 16, botY);
  ctx.stroke();

  ctx.strokeStyle = GR;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(rx - dx, botY);
  ctx.lineTo(rx, topY);
  ctx.lineTo(rx + dx, botY);
  ctx.stroke();

  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.fillStyle = EXACT;
  drawFittedText(ctx, 'Own Clock: cΔτ/2 = L', lx, h - 14, w * 0.38, 'center', 6.5);
  ctx.fillStyle = GR;
  drawFittedText(ctx, `Diagonal: ${frame.gamma.toFixed(2)}L (slower)`, rx, h - 14, w * 0.48, 'center', 6.5);
  ctx.restore();
}

function renderMinkowskiBoost(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, 'Minkowski Spacetime & Light Cone', `η=${frame.eta.toFixed(2)} (${frame.axisTiltDeg.toFixed(1)}°)`);
  const cx = w * 0.5;
  const cy = h * 0.62;
  const span = Math.min(w * 0.38, h * 0.42);

  ctx.save();
  // 45 deg light cone
  if (frame.showCone) {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - span, cy - span);
    ctx.lineTo(cx + span, cy - span);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = GR;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - span, cy + span * 0.4);
    ctx.lineTo(cx + span, cy - span);
    ctx.moveTo(cx - span, cy - span);
    ctx.lineTo(cx + span, cy + span * 0.4);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Orthogonal rest frame
  ctx.strokeStyle = MUTED;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - span * 1.1, cy);
  ctx.lineTo(cx + span * 1.1, cy);
  ctx.moveTo(cx, cy + span * 0.4);
  ctx.lineTo(cx, cy - span * 1.02);
  ctx.stroke();

  // Lorentz-boosted ct' and x'
  const beta = clamp(frame.beta, -0.95, 0.95);
  ctx.strokeStyle = SR;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + beta * span, cy - span);
  ctx.stroke();

  ctx.strokeStyle = EXACT;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - span * 0.95, cy + beta * span * 0.95);
  ctx.lineTo(cx + span * 0.95, cy - beta * span * 0.95);
  ctx.stroke();

  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = SR;
  drawFittedText(ctx, "ct′", cx + beta * span + 8, cy - span + 4, 34, 'left', 6.5);
  ctx.fillStyle = EXACT;
  drawFittedText(ctx, "x′ (Simultaneous)", cx + span * 0.95, cy - beta * span * 0.95 - 8, 96, 'right', 6.5);
  drawFittedText(ctx, '45° Null Light Cone', cx, h - 12, w * 0.7, 'center', 6.5);
  ctx.restore();
}

function renderDopplerBeaming(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, 'Doppler Shift & Photon Aberration', `δ = ${frame.dopplerFactor.toFixed(2)}×`);
  const cx = w * 0.34;
  const cy = h * 0.54;
  const R = Math.min(w * 0.22, h * 0.32);

  ctx.save();
  ctx.strokeStyle = GRID;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();

  // Motion arrow (+x right)
  ctx.strokeStyle = SR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy);
  ctx.lineTo(cx + R * 0.7, cy);
  ctx.stroke();

  // Emitted vs Observed angle vectors
  const radEmit = (frame.thetaEmitDeg * Math.PI) / 180;
  const radObs = (frame.observedAngleDeg * Math.PI) / 180;
  ctx.strokeStyle = MUTED;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(radEmit) * R, cy - Math.sin(radEmit) * R);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = frame.observedColorHex || EXACT;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(radObs) * R * 1.15, cy - Math.sin(radObs) * R * 1.15);
  ctx.stroke();

  // Right sine-wave wavelength gauge
  const wx0 = w * 0.58;
  const ww = w * 0.36;
  ctx.strokeStyle = frame.observedColorHex || EXACT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const cycles = clamp(3.5 * frame.dopplerFactor, 1.5, 16);
  for (let i = 0; i <= 48; i++) {
    const px = wx0 + (i / 48) * ww;
    const py = cy + Math.sin((i / 48) * Math.PI * 2 * cycles) * 16;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, `θ_emit=${frame.thetaEmitDeg}° → θ_obs=${frame.observedAngleDeg.toFixed(1)}°`, cx, h - 14, w * 0.52, 'center', 6.5);
  drawFittedText(ctx, `λ_obs=${frame.observedWavelength_nm.toFixed(0)} nm`, wx0 + ww / 2, h - 14, ww + 12, 'center', 6.5);
  ctx.restore();
}

function renderGravityDilation(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, 'Altitude Clock Rate Ladder (μs/d)', frame.includeOrbitalSR ? 'GR + ORBITAL SR' : 'STATIONARY GR');
  const padL = 32;
  const padR = 14;
  const topY = 34;
  const botY = h - 26;
  const gw = w - padL - padR;

  ctx.save();
  // Baseline zero clock shift line
  const zeroY = (topY + botY) * 0.58;
  ctx.strokeStyle = MUTED;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(padL, zeroY);
  ctx.lineTo(padL + gw, zeroY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Curve from log10(h)=0 to 7.6
  ctx.strokeStyle = frame.includeOrbitalSR ? SR : GR;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const logH = (i / 40) * 7.6;
    const altM = Math.pow(10, logH);
    const r = 6371000 + altM;
    const grShift = (1 / 6371000 - 1 / r) * 58; // proportional μs/d visual mapping
    const srShift = frame.includeOrbitalSR ? (-31.5 * 6371000) / r : 0;
    const net = grShift + srShift;
    const px = padL + (i / 40) * gw;
    const py = clamp(zeroY - (net / 60) * (zeroY - topY), topY + 2, botY - 2);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Active marker dot
  const logCur = clamp(Math.log10(Math.max(1, frame.alt_m)), 0, 7.6);
  const mx = padL + (logCur / 7.6) * gw;
  const my = clamp(zeroY - (frame.netUsPerDay / 60) * (zeroY - topY), topY + 2, botY - 2);
  ctx.fillStyle = frame.netUsPerDay >= 0 ? EXACT : WARN;
  ctx.beginPath();
  ctx.arc(mx, my, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, '1m', padL, h - 10, 30, 'left', 6.2);
  drawFittedText(ctx, 'ISS (~5.6)', padL + (5.61 / 7.6) * gw, h - 10, 58, 'center', 6.2);
  drawFittedText(ctx, 'GPS (~7.3)', Math.min(w - padR, padL + (7.31 / 7.6) * gw), h - 10, 58, 'right', 6.2);
  ctx.restore();
}

function renderFlammLensing(ctx, w, h, frame) {
  if (frame.lensingMode) {
    drawGridBg(ctx, w, h, 'Strong Gravitational Lensing', `θ₊=${frame.thetaPlus.toFixed(2)}, θ₋=${frame.thetaMinus.toFixed(2)}`);
    const cx = w * 0.5;
    const cy = h * 0.54;
    const rE = Math.min(w, h) * 0.28;
    ctx.save();
    ctx.strokeStyle = GR;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, rE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#020617';
    ctx.strokeStyle = EXACT;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Lensed primary/secondary arcs
    ctx.strokeStyle = SR;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rE * clamp(frame.thetaPlus, 0.4, 1.5), -0.35, 0.35);
    ctx.stroke();
    ctx.strokeStyle = WARN;
    ctx.beginPath();
    ctx.arc(cx, cy, rE * clamp(Math.abs(frame.thetaMinus), 0.3, 1.4), Math.PI - 0.3, Math.PI + 0.3);
    ctx.stroke();

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = TEXT;
    drawFittedText(ctx, 'Dashed Gold = Einstein Ring Radius θ_E', cx, h - 14, w - 20, 'center', 6.5);
    ctx.restore();
    return;
  }

  drawGridBg(ctx, w, h, 'Flamm t=const Spatial Slice (Not a Funnel)', `r = ${frame.rRatio.toFixed(2)} r_s`);
  const cx = w * 0.5;
  const botY = h - 32;
  const maxSpan = w * 0.42;
  const rScale = maxSpan / 8;

  ctx.save();
  ctx.strokeStyle = EXACT;
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 30; i++) {
      const rr = 1.0 + (i / 30) * 7.0;
      const z = 2 * Math.sqrt(rr - 1);
      const px = cx + side * rr * rScale;
      const py = botY - (z / 5.4) * (h * 0.46);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  const pz = 2 * Math.sqrt(Math.max(0, frame.rRatio - 1));
  const mx = cx + frame.rRatio * rScale;
  const my = botY - (pz / 5.4) * (h * 0.46);
  ctx.fillStyle = GR;
  ctx.beginPath();
  ctx.arc(mx, my, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, `Clock rate dτ/dt∞ = ${frame.dtau.toFixed(4)}`, cx, h - 12, w - 20, 'center', 6.5);
  ctx.restore();
}

function renderProperDistance(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, 'Schwarzschild Ruler Δℓ vs Coordinate Δr', `${frame.stretchRatio.toFixed(2)}× stretched`);
  const padX = 16;
  const bw = w - padX * 2;
  drawBar(ctx, padX, 44, bw, 28, frame.coordDelta / frame.properDelta, SR, 'Coordinate Label Δr = r_out − r_in', `${frame.coordDelta.toFixed(2)} r_s`);
  drawBar(ctx, padX, 82, bw, 28, 1.0, GR, 'Physical Radial Ruler Δℓ = ∫ dr / √(1−r_s/r)', `${frame.properDelta.toFixed(2)} r_s`);

  ctx.save();
  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.fillStyle = MUTED;
  drawFittedText(ctx, `Inner radius r_in = ${frame.rInnerRatio.toFixed(2)} r_s → r_out = 6.00 r_s`, w / 2, h - 16, bw, 'center', 6.5);
  ctx.restore();
}

function renderTransitTwins(ctx, w, h, frame) {
  if (frame.showTwinDiagram) {
    drawGridBg(ctx, w, h, 'Twin Paradox Turnaround & Simultaneity Sweep', `${frame.shipYrs.toFixed(2)}y ship vs ${frame.earthYrs.toFixed(2)}y Earth`);
    const ox = w * 0.28;
    const botY = h - 24;
    const topY = 36;
    const turnX = ox + clamp(frame.peakBeta * w * 0.34, 42, w * 0.48);
    const midY = (botY + topY) / 2;

    ctx.save();
    // Stay-home Earth worldline
    ctx.strokeStyle = EXACT;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ox, botY);
    ctx.lineTo(ox, topY);
    ctx.stroke();

    // Ship out-and-back worldline
    ctx.strokeStyle = GR;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ox, botY);
    ctx.lineTo(turnX, midY);
    ctx.lineTo(ox, topY);
    ctx.stroke();

    // Outbound vs inbound simultaneity tilt
    ctx.strokeStyle = SR;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(turnX, midY);
    ctx.lineTo(ox, midY + 26);
    ctx.moveTo(turnX, midY);
    ctx.lineTo(ox, midY - 26);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = SR;
    drawFittedText(ctx, 'Turnaround flips "Earth Now" jump!', w * 0.64, midY + 3, w * 0.34, 'center', 6.2);
    ctx.restore();
    return;
  }

  drawGridBg(ctx, w, h, `1g Flip-and-Burn (Proxima 4.25 ly @ ${frame.accelG.toFixed(1)}g)`, `peak ${frame.peakBeta.toFixed(3)}c`);
  const padX = 16;
  const bw = w - padX * 2;
  drawBar(ctx, padX, 44, bw, 28, 1.0, SR, 'Earth Coordinate Time Δt', `${frame.earthYrs.toFixed(2)} yr`);
  drawBar(ctx, padX, 82, bw, 28, frame.shipYrs / Math.max(0.01, frame.earthYrs), EXACT, 'Ship Crew Proper Time Δτ', `${frame.shipYrs.toFixed(2)} yr`);
  ctx.save();
  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.fillStyle = GR;
  drawFittedText(ctx, `Symmetric accelerate → flip 180° at midpoint → decelerate (L2/L4 Idealized)`, w / 2, h - 16, bw, 'center', 6.4);
  ctx.restore();
}

function renderCosmosExpansion(ctx, w, h, frame) {
  if (frame.showDistancesCurve) {
    drawGridBg(ctx, w, h, 'FLRW Cosmological Distances vs z', `z=${frame.z.toFixed(1)} (a=${frame.a.toFixed(3)})`);
    const padX = 16;
    const bw = w - padX * 2;
    const maxD = Math.max(1, frame.dl_Gly);
    drawBar(ctx, padX, 38, bw, 22, frame.da_Gly / maxD, EXACT, 'Angular Diameter D_A(z) [peaks ~z≈1.6!]', `${frame.da_Gly.toFixed(2)} Gly`);
    drawBar(ctx, padX, 66, bw, 22, frame.dc_Gly / maxD, SR, 'Comoving Distance D_C(z)', `${frame.dc_Gly.toFixed(2)} Gly`);
    drawBar(ctx, padX, 94, bw, 22, 1.0, GR, 'Luminosity Distance D_L = (1+z)² D_A', `${frame.dl_Gly.toFixed(2)} Gly`);
    ctx.save();
    ctx.font = '600 8.8px ui-monospace, monospace';
    ctx.fillStyle = MUTED;
    drawFittedText(ctx, `Beyond z≈1.6, emitted galaxy light left when cosmos was CLOSER → D_A shrinks!`, w / 2, h - 14, bw, 'center', 6.2);
    ctx.restore();
    return;
  }

  drawGridBg(ctx, w, h, 'Comoving Wavelength Stretch λ_obs = (1+z) λ₀', `1+z = ${(1 + frame.z).toFixed(2)}×`);
  const cx = w * 0.5;
  ctx.save();
  // Emitted vs stretched wave
  ctx.strokeStyle = SR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const px = 18 + (i / 48) * (w - 36);
    const py = h * 0.42 + Math.sin((i / 48) * Math.PI * 2 * 6) * 12;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.strokeStyle = WARN;
  ctx.beginPath();
  const stretchedCycles = 6 / (1 + frame.z * 0.4);
  for (let i = 0; i <= 48; i++) {
    const px = 18 + (i / 48) * (w - 36);
    const py = h * 0.68 + Math.sin((i / 48) * Math.PI * 2 * stretchedCycles) * 12;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, `Scale factor a = ${frame.a.toFixed(3)} → photon crest stretches ${(1 + frame.z).toFixed(2)}×`, cx, h - 14, w - 24, 'center', 6.4);
  ctx.restore();
}

function renderObsHrTransit(ctx, w, h, frame) {
  if (frame.transitMode) {
    drawGridBg(ctx, w, h, 'Exoplanet Transit Light-Curve Dip', `Dip ΔF = ${frame.depthPct.toFixed(3)}%`);
    const sx = w * 0.22;
    const sy = h * 0.52;
    const sr = clamp(Math.min(w, h) * 0.22, 18, 34);
    const pr = clamp(sr * (frame.rpPct / 100), 2, 14);

    ctx.save();
    ctx.fillStyle = GR;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = BG;
    ctx.beginPath();
    ctx.arc(sx + sr * 0.2, sy, pr, 0, Math.PI * 2);
    ctx.fill();

    // Right: flat light curve with square-bottom transit dip
    const gx0 = w * 0.46;
    const gw = w * 0.48;
    const topY = 44;
    const dipH = clamp(frame.depthPct * 14, 4, h * 0.45);
    ctx.strokeStyle = EXACT;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(gx0, topY);
    ctx.lineTo(gx0 + gw * 0.34, topY);
    ctx.lineTo(gx0 + gw * 0.42, topY + dipH);
    ctx.lineTo(gx0 + gw * 0.58, topY + dipH);
    ctx.lineTo(gx0 + gw * 0.66, topY);
    ctx.lineTo(gx0 + gw, topY);
    ctx.stroke();

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = TEXT;
    drawFittedText(ctx, `Area block (R_p/R_*)² = (${frame.rpPct}%)²`, w / 2, h - 14, w - 24, 'center', 6.4);
    ctx.restore();
    return;
  }

  drawGridBg(ctx, w, h, 'Hertzsprung–Russell Diagram (Inverted T_eff)', 'HOT LEFT → COOL RIGHT');
  const padL = 24;
  const padR = 20;
  const topY = 34;
  const botY = h - 26;
  ctx.save();
  // Diagonal Main Sequence band
  ctx.strokeStyle = SR;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(padL + 16, topY + 12);
  ctx.lineTo(w - padR - 14, botY - 8);
  ctx.stroke();
  // Sun marker near middle
  const sx = w * 0.54;
  const sy = (topY + botY) * 0.54;
  ctx.fillStyle = GR;
  ctx.beginPath();
  ctx.arc(sx, sy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = TEXT;
  drawFittedText(ctx, 'Sun (G2V)', sx + 8, sy + 3, 72, 'left', 6.5);
  drawFittedText(ctx, 'O/B Hot Luminous', padL, h - 10, 120, 'left', 6.2);
  drawFittedText(ctx, 'M Cool Red', w - padR, h - 10, 90, 'right', 6.2);
  ctx.restore();
}

function renderTimeflowIntro(ctx, w, h, frame) {
  drawGridBg(ctx, w, h, `TIMEFLOW Observatory (${frame.speedMult.toLocaleString('en-US')}×)`, frame.trueScale ? 'TRUE 1:1 SCALE' : 'ENHANCED VIEW');
  const cx = w * 0.5;
  const cy = h * 0.56;
  const maxR = Math.min(w * 0.42, h * 0.36);

  ctx.save();
  // Sun + rings
  ctx.fillStyle = GR;
  ctx.beginPath();
  ctx.arc(cx, cy, frame.trueScale ? 3 : 8, 0, Math.PI * 2);
  ctx.fill();

  const radii = [0.24, 0.44, 0.72, 1.0];
  const cols = [MUTED, SR, WARN, GR];
  const names = ['Mercury', 'Earth', 'Mars', 'Jupiter'];
  radii.forEach((f, idx) => {
    const r = maxR * f;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    const ang = idx * 1.1 + frame.stepIdx * 0.35;
    const bx = cx + Math.cos(ang) * r;
    const by = cy + Math.sin(ang) * r;
    ctx.fillStyle = cols[idx];
    ctx.beginPath();
    ctx.arc(bx, by, frame.trueScale ? 1.8 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    if (frame.trueScale && idx === 1) {
      ctx.strokeStyle = EXACT;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx - 7, by - 7, 14, 14);
    }
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillStyle = TEXT;
    drawFittedText(ctx, names[idx], bx + 8, by + 3, 56, 'left', 6.0);
  });

  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = EXACT;
  drawFittedText(
    ctx,
    frame.trueScale ? 'True 1:1 shrinks spheres — reticles highlight sub-pixel bodies' : 'Enhanced view scales spheres clearly alongside orbits & Free-Flight',
    cx,
    h - 12,
    w - 20,
    'center',
    6.2,
  );
  ctx.restore();
}

function renderVerifyPrecision(ctx, w, h, frame) {
  if (frame.showResidualsMode) {
    drawGridBg(ctx, w, h, 'Benchmark Log₁₀ Residuals & Tolerance', 'LEFT OF GOLD = PASS');
    const padX = 16;
    const bw = w - padX * 2;
    drawBar(ctx, padX, 40, bw, 22, 0.14, EXACT, 'SR γ=cosh(η) identity [relErr ~1e-16]', 'PASS');
    drawBar(ctx, padX, 70, bw, 22, 0.28, SR, 'GPS W0 +38.57 μs/d [Ashby 2003]', 'PASS');
    drawBar(ctx, padX, 100, bw, 22, 0.36, GR, 'Planck D_L(z=1.6) [G7-K15 1e-14]', 'PASS');
    ctx.save();
    ctx.font = '600 8.5px ui-monospace, monospace';
    ctx.fillStyle = PURPLE;
    drawFittedText(ctx, 'Note: Software verification ≠ Physical hardware device certification', w / 2, h - 14, bw, 'center', 6.2);
    ctx.restore();
    return;
  }

  drawGridBg(ctx, w, h, 'Float64 Cancellation: Naive vs Rationalized', `x = 10^${frame.exp}`);
  const padX = 16;
  const bw = w - padX * 2;
  drawBar(ctx, padX, 44, bw, 28, frame.naiveDigits / 16, WARN, `Naive 1 − √(1−x) digits kept`, `${frame.naiveDigits.toFixed(1)} / 16`);
  drawBar(ctx, padX, 82, bw, 28, frame.safeDigits / 16, EXACT, `Safe x / (1 + √(1−x)) digits kept`, `${frame.safeDigits.toFixed(1)} / 16`);
  ctx.save();
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = MUTED;
  drawFittedText(ctx, `Lost to cancellation at x=10^${frame.exp}: ${frame.lostDigits.toFixed(1)} decimal digits`, w / 2, h - 16, bw, 'center', 6.4);
  ctx.restore();
}

const RENDERERS = {
  'gps-clock': renderGpsClock,
  'projection-tissot': renderProjectionTissot,
  'lorentz-terrell': renderLorentzTerrell,
  'light-clock': renderLightClock,
  'minkowski-boost': renderMinkowskiBoost,
  'doppler-beaming': renderDopplerBeaming,
  'gravity-dilation': renderGravityDilation,
  'flamm-lensing': renderFlammLensing,
  'proper-distance': renderProperDistance,
  'transit-twins': renderTransitTwins,
  'cosmos-expansion': renderCosmosExpansion,
  'obs-hr-transit': renderObsHrTransit,
  'timeflow-intro': renderTimeflowIntro,
  'verify-precision': renderVerifyPrecision,
};

export function renderTutorialCanvas(canvas, frame) {
  if (!canvas || !frame) return;
  const rect = canvas.parentElement?.getBoundingClientRect?.();
  const cssW = clamp(rect?.width || canvas.width || 338, 220, 640);
  const cssH = clamp(rect?.height || canvas.height || 176, 150, 240);
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;

  if (canvas.width !== Math.round(cssW * dpr)) canvas.width = Math.round(cssW * dpr);
  if (canvas.height !== Math.round(cssH * dpr)) canvas.height = Math.round(cssH * dpr);
  if (canvas.style) {
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fn = RENDERERS[frame.kind] || renderGpsClock;
  fn(ctx, cssW, cssH, frame);
  ctx.restore();
}
