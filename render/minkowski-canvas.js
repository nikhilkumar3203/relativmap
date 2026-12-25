/**
 * HiDPI Canvas 2D renderer for the Twin Paradox Minkowski (x, ct) diagram.
 * Shows home worldline, outbound/inbound traveler worldlines, annual 45-deg
 * light-ping rays from Earth, and the tilting simultaneity slice flipping at turnaround.
 */

import { drawFittedText } from './visual-engine.js';

export function createMinkowskiRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let state = {
    oneWayLy: 4,
    beta: 0.8,
    progress: 0.5, // 0..1 across full round trip (coordinate time fraction)
    profile: null, // Optional ScienceResult.value from journeys.twinParadoxProfile
  };
  let lastPlot = null;

  const YR_S = 31557600;
  const LY_M = 9.4607304725808e15;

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

  function interpolateProfile(prof, p) {
    const pts = prof?.samples;
    if (!Array.isArray(pts) || pts.length === 0) return null;
    const f = Math.max(0, Math.min(1, p));
    const idx = f * (pts.length - 1);
    const i0 = Math.floor(idx);
    const i1 = Math.min(pts.length - 1, i0 + 1);
    const t = idx - i0;
    const a = pts[i0];
    const b = pts[i1];
    const lerp = (u, v) => u + (v - u) * t;
    return {
      frac: f,
      t_s: lerp(a.t_s, b.t_s),
      x_m: lerp(a.x_m, b.x_m),
      tau_s: lerp(a.tau_s, b.tau_s),
      betaSigned: lerp(a.betaSigned, b.betaSigned),
      tEarthNow_s: lerp(a.tEarthNow_s, b.tEarthNow_s),
      earthPingsRec: lerp(a.earthPingsRec, b.earthPingsRec),
      phase: t < 0.5 ? a.phase : b.phase,
    };
  }

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const prof = state.profile;
    const D = prof ? prof.oneWayDistance_m / LY_M : state.oneWayLy;
    const bOut = prof ? prof.betaOut : Math.max(0.05, Math.min(0.995, state.beta));
    const bIn = prof ? prof.betaIn : bOut;
    const tTurn = prof ? prof.tTurn_s / YR_S : D / bOut;
    const tTotal = prof ? prof.earthTime_s / YR_S : D / bOut + D / bIn;

    const padL = tTotal >= 10 ? 50 : 44;
    const padR = 20;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    const xMax = D * 1.18;
    const tMax = tTotal * 1.08;
    const mapX = (x) => padL + (x / xMax) * pw;
    const mapT = (t) => padT + (1 - t / tMax) * ph;
    lastPlot = { padL, padR, padT, padB, pw, ph, xMax, tMax };

    // Header
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    const turnTag = prof?.turnMode === 'rindler' ? `RINDLER ${prof.turnAccelG}g` : 'INSTANT TURN';
    const speedTag = Math.abs(bOut - bIn) > 1e-4 ? `${bOut.toFixed(2)}c/${bIn.toFixed(2)}c` : `β=${bOut.toFixed(3)}c`;
    drawFittedText(ctx, `MINKOWSKI (x, ct) · D=${D.toFixed(1)} ly · ${speedTag} · ${turnTag}`, 12, 16, Math.max(80, width - 24), 'left');

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(122, 140, 163, 0.14)';
    ctx.lineWidth = 0.7;
    const tStep = Math.max(1, Math.ceil(tTotal / 6));
    for (let t = 0; t <= tMax; t += tStep) {
      const y = mapT(t);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + pw, y);
      ctx.stroke();
    }
    const xStep = Math.max(1, Math.ceil(D / 4));
    for (let x = 0; x <= xMax; x += xStep) {
      const px = mapX(x);
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, padT + ph);
      ctx.stroke();
    }

    // Annual Earth radio pings (45-deg light rays: x = t - t_emit)
    const pingStep = tTotal > 18 ? Math.ceil(tTotal / 8) : 1;
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    for (let t0 = pingStep; t0 < tTotal; t0 += pingStep) {
      let xHit = null;
      let tHit = null;
      if (prof?.samples?.length >= 2) {
        for (let i = 0; i < prof.samples.length - 1; i += 1) {
          const s0 = prof.samples[i];
          const s1 = prof.samples[i + 1];
          const f0 = s0.t_s / YR_S - s0.x_m / LY_M - t0;
          const f1 = s1.t_s / YR_S - s1.x_m / LY_M - t0;
          if (f0 <= 0 && f1 >= 0 && f1 !== f0) {
            const u = -f0 / (f1 - f0);
            tHit = (s0.t_s + (s1.t_s - s0.t_s) * u) / YR_S;
            xHit = (s0.x_m + (s1.x_m - s0.x_m) * u) / LY_M;
            break;
          }
        }
      } else {
        const tOutHit = t0 / (1 - bOut);
        if (tOutHit <= tTurn) {
          tHit = tOutHit;
          xHit = bOut * tHit;
        } else {
          const tInHit = (bIn * tTotal + t0) / (1 + bIn);
          if (tInHit <= tTotal) {
            tHit = tInHit;
            xHit = bIn * (tTotal - tInHit);
          }
        }
      }
      if (tHit !== null && xHit !== null) {
        ctx.beginPath();
        ctx.moveTo(mapX(0), mapT(t0));
        ctx.lineTo(mapX(xHit), mapT(tHit));
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // Axes
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    // Home twin worldline (x = 0)
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(mapX(0), mapT(0));
    ctx.lineTo(mapX(0), mapT(tTotal));
    ctx.stroke();

    // Traveler outbound + turnaround + inbound worldline
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (prof?.samples?.length >= 2) {
      prof.samples.forEach((s, idx) => {
        const px = mapX(s.x_m / LY_M);
        const py = mapT(s.t_s / YR_S);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
    } else {
      ctx.moveTo(mapX(0), mapT(0));
      ctx.lineTo(mapX(D), mapT(tTurn));
      ctx.lineTo(mapX(0), mapT(tTotal));
    }
    ctx.stroke();

    // Turnaround kink / apex dot
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(mapX(D), mapT(tTurn), 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Active traveler position & tilting simultaneity line
    const p = Math.max(0, Math.min(1, state.progress));
    let xCur;
    let tCur;
    let tEarthNow;
    let tauCur = null;
    if (prof?.samples?.length >= 2) {
      const cur = interpolateProfile(prof, p);
      xCur = cur.x_m / LY_M;
      tCur = cur.t_s / YR_S;
      tEarthNow = cur.tEarthNow_s / YR_S;
      tauCur = cur.tau_s / YR_S;
    } else {
      tCur = p * tTotal;
      const isOutbound = tCur <= tTurn;
      xCur = isOutbound ? bOut * tCur : bIn * (tTotal - tCur);
      const slope = isOutbound ? bOut : -bIn;
      tEarthNow = tCur - slope * xCur;
    }

    // Draw line of simultaneity from Earth axis to traveler
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(mapX(0), mapT(tEarthNow));
    ctx.lineTo(mapX(xCur), mapT(tCur));
    ctx.stroke();
    ctx.setLineDash([]);

    // Active dots
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(mapX(0), mapT(tEarthNow), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E6EDF5';
    ctx.beginPath();
    ctx.arc(mapX(xCur), mapT(tCur), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Axis ticks & labels
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#7A8CA3';
    ctx.textAlign = 'right';
    ctx.fillText(`${tTotal.toFixed(1)} yr`, padL - 5, mapT(tTotal) + 3);
    ctx.fillText(`${tTurn.toFixed(1)}`, padL - 5, mapT(tTurn) + 3);
    ctx.fillText('0', padL - 5, mapT(0) + 3);

    drawFittedText(ctx, 'x (ly) · Tap or drag horizontally to scrub trip', width / 2, height - 10, Math.max(80, width - 20), 'center');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F43F5E';
    ctx.fillText(`${D.toFixed(1)} ly`, Math.min(width - 20, mapX(D)), mapT(0) + 12);

    ctx.fillStyle = '#F59E0B';
    const simLbl = tauCur !== null
      ? `Earth "Now": ${tEarthNow.toFixed(2)} yr · Ship τ=${tauCur.toFixed(2)} yr`
      : `Earth "Now" slice: ${tEarthNow.toFixed(2)} yr`;
    const lblX = Math.max(padL + 6, Math.min(width - 175, mapX(0) + 8));
    drawFittedText(
      ctx,
      simLbl,
      lblX,
      Math.max(padT + 10, mapT(tEarthNow) - 6),
      Math.max(60, width - lblX - 8),
      'left',
    );
  }

  function mapPointerToProgress(localX, localY, { axis = 'tap', requireInside = true } = {}) {
    if (!lastPlot) return null;
    const { padL, padT, pw, ph, tMax } = lastPlot;
    if (requireInside) {
      if (localX < padL - 10 || localX > padL + pw + 10 || localY < padT - 10 || localY > padT + ph + 10) {
        return null;
      }
    }
    if (axis === 'dragX') {
      return Math.max(0, Math.min(1, (localX - padL) / pw));
    }
    const tVal = (1 - Math.max(0, Math.min(1, (localY - padT) / ph))) * tMax;
    const totalT = tMax / 1.08;
    return Math.max(0, Math.min(1, tVal / Math.max(1e-6, totalT)));
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    interpolateProfile,
    mapPointerToProgress,
    destroy() {
      ro?.disconnect();
    },
  };
}
