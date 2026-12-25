/**
 * Compact HiDPI Canvas 2D renderer for RelativMap Observatory Stage C:
 *  - 'transit': Uniform-disc star occultation chord + exact F/F0 light-curve dip.
 *  - 'rv': Barycentric host-star reflex wobble + Keplerian Doppler v_r(t) curve.
 * Strictly zero idle rAF, DPR-guarded for bare Node, destroy()-clean.
 */

import { drawFittedText } from './visual-engine.js';

export function createExoDetectionRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;

  let state = {
    mode: 'transit', // 'transit' | 'rv'
    planetName: 'TRAPPIST-1 e',
    hostTeff_K: 2566,
    isPulsar: false,
    phase: 0, // transit: [-0.5, +0.5]; rv: [0, 1]
    transitData: null,
    rvData: null,
  };

  function colorForTeff(T) {
    if (T >= 25000) return '#9BB8FF';
    if (T >= 10000) return '#C2D6FF';
    if (T >= 7500) return '#EDF2FF';
    if (T >= 5800) return '#FFF4DC';
    if (T >= 4800) return '#FFE19E';
    if (T >= 3700) return '#FFB370';
    return '#FF7E5F';
  }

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

  function drawEmptyState(title, subtitle) {
    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(14, 14, width - 28, height - 28);
    ctx.setLineDash([]);
    ctx.fillStyle = '#F59E0B';
    ctx.font = '700 10.5px ui-monospace, monospace';
    drawFittedText(ctx, title, width * 0.5, height * 0.43, Math.max(80, width - 36), 'center');
    ctx.fillStyle = '#9FB0C4';
    ctx.font = '600 9px ui-monospace, monospace';
    drawFittedText(ctx, subtitle, width * 0.5, height * 0.58, Math.max(80, width - 36), 'center');
  }

  function drawTransit() {
    const td = state.transitData;
    if (state.isPulsar) {
      drawEmptyState(
        'N/A — PULSAR TIMING HOST',
        'No optical main-sequence transit curve applies to PSR B1257+12.',
      );
      return;
    }
    if (!td || !td.available) {
      drawEmptyState(
        'N/A — UNMEASURED RADIUS (RV-ONLY)',
        'Transit depth ΔF/F = (R_p/R_*)² requires a measured planetary radius.',
      );
      return;
    }

    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);

    const discCx = width * 0.5;
    const discCy = Math.max(40, height * 0.28);
    const starR = Math.max(20, Math.min(width * 0.14, height * 0.18));
    const pRatio = td.radiusRatio;
    const planetR = Math.max(2.5, Math.min(starR * 0.9, starR * pRatio));

    // Top star disc + crossing chord
    ctx.fillStyle = '#9FB0C4';
    ctx.font = '700 9.5px ui-monospace, monospace';
    drawFittedText(
      ctx,
      `TRANSIT (UNIFORM DISC) · b=${td.impactParam.toFixed(2)} · Rp/R*=${pRatio.toFixed(4)}`,
      12,
      15,
      Math.max(80, width - 24),
      'left',
    );

    // Chord line
    const chordY = discCy - td.impactParam * starR;
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.25)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(discCx - starR * 2.2, chordY);
    ctx.lineTo(discCx + starR * 2.2, chordY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Host star disc (uniform brightness — no fake limb darkening)
    ctx.fillStyle = colorForTeff(state.hostTeff_K);
    ctx.beginPath();
    ctx.arc(discCx, discCy, starR, 0, Math.PI * 2);
    ctx.fill();

    // Crossing planet silhouette
    const pPhase = Math.max(-0.5, Math.min(0.5, state.phase));
    const px = discCx + pPhase * 2 * td.halfSpanX * starR;
    ctx.fillStyle = '#05080F';
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, chordY, planetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bottom relative flux plot F/F0
    const padL = 54;
    const padR = 16;
    const plotTop = Math.round(height * 0.56);
    const plotH = Math.max(46, height - plotTop - 26);
    const plotW = Math.max(80, width - padL - padR);

    const depthSpan = Math.max(td.fullDepth_ppm / 1e6, 0.0005);
    const yMin = 1 - depthSpan * 1.35;
    const yMax = 1 + depthSpan * 0.25;
    const mapX = (ph) => padL + (ph + 0.5) * plotW;
    const mapY = (fl) => plotTop + ((yMax - fl) / (yMax - yMin)) * plotH;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, plotTop);
    ctx.lineTo(padL, plotTop + plotH);
    ctx.lineTo(padL + plotW, plotTop + plotH);
    ctx.stroke();

    // Out-of-transit 1.0 baseline
    const y1 = mapY(1.0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, y1);
    ctx.lineTo(padL + plotW, y1);
    ctx.stroke();
    ctx.setLineDash([]);

    // Flux curve
    ctx.strokeStyle = td.isTransiting ? '#2DD4BF' : '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    td.samples.forEach((s, idx) => {
      const sx = mapX(s.phase);
      const sy = mapY(s.flux);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    // Active phase marker
    const nearSample = td.samples.reduce((best, s) =>
      Math.abs(s.phase - pPhase) < Math.abs(best.phase - pPhase) ? s : best,
    td.samples[0]);
    if (nearSample) {
      ctx.fillStyle = '#E6EDF5';
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(mapX(nearSample.phase), mapY(nearSample.flux), 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('1.000', padL - 5, y1 + 3);
    ctx.fillText((1 - depthSpan).toFixed(depthSpan < 0.002 ? 4 : 3), padL - 5, mapY(1 - depthSpan) + 3);

    const verdict = !td.isTransiting
      ? 'MISSES DISC (b >= 1+p)'
      : td.isGrazing
        ? 'GRAZING TRANSIT'
        : `Depth ΔF/F = ${Math.round(td.transitDepth_ppm).toLocaleString('en-US')} ppm`;
    drawFittedText(ctx, `${verdict} · Uniform disc · Ph ${pPhase.toFixed(2)}`, width * 0.5, height - 8, Math.max(80, width - 16), 'center');
  }

  function drawRV() {
    const rv = state.rvData;
    if (!rv || !rv.available) {
      drawEmptyState(
        'N/A — UNMEASURED MASS (TRANSIT-ONLY)',
        'Radial velocity K requires measured planet mass (or M sin i).',
      );
      return;
    }

    ctx.fillStyle = '#08101C';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#9FB0C4';
    ctx.font = '700 9.5px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      `RADIAL VELOCITY WOBBLE (ω=0°) · i=${rv.inclination_deg.toFixed(0)}° · K=${rv.semiAmplitude_ms.toFixed(3)} m/s`,
      12,
      15,
    );

    // Top barycentric schematic
    const cx = width * 0.5;
    const cy = Math.max(40, height * 0.27);
    const orbitR = Math.max(24, Math.min(width * 0.14, height * 0.14));
    const normPhase = ((state.phase % 1) + 1) % 1;
    const theta = normPhase * Math.PI * 2;
    const wobScale = Math.sin((rv.inclination_deg * Math.PI) / 180) * 10;

    // Barycenter cross
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy);
    ctx.lineTo(cx + 5, cy);
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx, cy + 5);
    ctx.stroke();

    // Planet orbit circle (exaggerated visual clarity)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, orbitR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const sx = cx - Math.cos(theta) * wobScale;
    const sy = cy - Math.sin(theta) * wobScale * 0.45;
    const px = cx + Math.cos(theta) * orbitR;
    const py = cy + Math.sin(theta) * orbitR * 0.45;

    ctx.fillStyle = colorForTeff(state.hostTeff_K);
    ctx.beginPath();
    ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fill();

    // Bottom Doppler curve v_r(phase)
    const padL = 54;
    const padR = 16;
    const plotTop = Math.round(height * 0.56);
    const plotH = Math.max(46, height - plotTop - 26);
    const plotW = Math.max(80, width - padL - padR);
    const yAmp = Math.max(0.01, rv.semiAmplitude_ms * (1 + rv.eccentricity) * 1.25);

    const mapX = (ph) => padL + ph * plotW;
    const mapY = (v) => plotTop + plotH * 0.5 - (v / yAmp) * (plotH * 0.46);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, plotTop);
    ctx.lineTo(padL, plotTop + plotH);
    ctx.lineTo(padL + plotW, plotTop + plotH);
    ctx.stroke();

    const y0 = mapY(0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, y0);
    ctx.lineTo(padL + plotW, y0);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    rv.samples.forEach((s, idx) => {
      const rx = mapX(s.phase);
      const ry = mapY(s.rv_ms);
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.stroke();

    const near = rv.samples.reduce((best, s) =>
      Math.abs(s.phase - normPhase) < Math.abs(best.phase - normPhase) ? s : best,
    rv.samples[0]);
    if (near) {
      ctx.fillStyle = near.rv_ms >= 0 ? '#F87171' : '#38BDF8';
      ctx.strokeStyle = '#E6EDF5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mapX(near.phase), mapY(near.rv_ms), 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`+${yAmp >= 10 ? yAmp.toFixed(0) : yAmp.toFixed(2)}`, padL - 5, plotTop + 9);
    ctx.fillText('0 m/s', padL - 5, y0 + 3);
    ctx.fillText(`-${yAmp >= 10 ? yAmp.toFixed(0) : yAmp.toFixed(2)}`, padL - 5, plotTop + plotH - 2);

    drawFittedText(
      ctx,
      rv.inclination_deg === 0
        ? 'Face-on orbit (i=0°) -> K = 0.000 m/s'
        : `Red=receding · Blue=approaching · Phase ${normPhase.toFixed(2)}`,
      width * 0.5,
      height - 8,
      Math.max(80, width - 16),
      'center',
    );
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);
    if (state.mode === 'rv') drawRV();
    else drawTransit();
  }

  function destroy() {
    ro?.disconnect();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return { resize, setState, draw, destroy };
}
