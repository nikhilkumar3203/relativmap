/**
 * HiDPI Canvas 2D renderer for the Twin Paradox Minkowski (x, ct) diagram.
 * Shows home worldline, outbound/inbound traveler worldlines, annual 45-deg
 * light-ping rays from Earth, and the tilting simultaneity slice flipping at turnaround.
 */

export function createMinkowskiRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let state = {
    oneWayLy: 4,
    beta: 0.8,
    progress: 0.5, // 0..1 across full round trip (coordinate time fraction)
  };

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

  function draw() {
    if (width < 10 || height < 10) return;
    ctx.clearRect(0, 0, width, height);

    const D = state.oneWayLy;
    const b = Math.max(0.05, Math.min(0.995, state.beta));
    const tTurn = D / b;
    const tTotal = 2 * tTurn;

    const padL = 44;
    const padR = 20;
    const padT = 28;
    const padB = 34;
    const pw = Math.max(80, width - padL - padR);
    const ph = Math.max(80, height - padT - padB);

    const xMax = D * 1.18;
    const tMax = tTotal * 1.08;
    const mapX = (x) => padL + (x / xMax) * pw;
    const mapT = (t) => padT + (1 - t / tMax) * ph;

    // Header
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#9FB0C4';
    ctx.textAlign = 'left';
    ctx.fillText(`MINKOWSKI (x, ct)  ·  D = ${D.toFixed(1)} ly  ·  beta = ${b.toFixed(3)}c`, 12, 16);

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
      // Intersect with outbound (x = b*t) or inbound (x = b*(tTotal - t))
      let xHit = null;
      let tHit = null;
      const tOutHit = t0 / (1 - b);
      if (tOutHit <= tTurn) {
        tHit = tOutHit;
        xHit = b * tHit;
      } else {
        const tInHit = (b * tTotal + t0) / (1 + b);
        if (tInHit <= tTotal) {
          tHit = tInHit;
          xHit = b * (tTotal - tInHit);
        }
      }
      if (tHit !== null) {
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

    // Traveler outbound + inbound worldline
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(mapX(0), mapT(0));
    ctx.lineTo(mapX(D), mapT(tTurn));
    ctx.lineTo(mapX(0), mapT(tTotal));
    ctx.stroke();

    // Turnaround kink dot
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(mapX(D), mapT(tTurn), 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Active traveler position & tilting simultaneity line
    const p = Math.max(0, Math.min(1, state.progress));
    const tCur = p * tTotal;
    const isOutbound = p <= 0.5;
    const xCur = isOutbound ? b * tCur : b * (tTotal - tCur);
    const slope = isOutbound ? b : -b; // t_Earth_sim = tCur - slope * xCur
    const tEarthNow = tCur - slope * xCur;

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

    ctx.textAlign = 'center';
    ctx.fillText('x (light-years)', padL + pw / 2, height - 10);
    ctx.fillStyle = '#F43F5E';
    ctx.fillText(`${D.toFixed(1)} ly`, mapX(D), mapT(0) + 12);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F59E0B';
    ctx.fillText(
      `Earth "Now" slice: ${tEarthNow.toFixed(2)} yr`,
      Math.min(width - 140, mapX(0) + 8),
      Math.max(padT + 10, mapT(tEarthNow) - 6),
    );
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    resize,
    setState,
    destroy() {
      ro?.disconnect();
    },
  };
}
