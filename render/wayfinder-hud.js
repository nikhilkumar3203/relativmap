/**
 * Screen-Edge Off-Screen Target & Sun Wayfinder HUD.
 * Computes perimeter chevron markers whenever the selected target or Sun falls
 * outside the active camera viewport (or behind the lens) so users never get lost
 * after panning or across large AU zooms, and exposes hit regions for 1-tap cruise.
 */

export function projectToEdgeChevron({
  scenePos,
  camPos,
  basis,
  focalPx,
  width,
  height,
  marginLeft = 26,
  marginRight = 26,
  marginTop = 58,
  marginBottom = 28,
  centerOffsetY_px = 0,
}) {
  if (!scenePos || !camPos || !basis || width < 40 || height < 40) return null;
  const ox = scenePos[0] - camPos[0];
  const oy = scenePos[1] - camPos[1];
  const oz = scenePos[2] - camPos[2];

  const xCam = ox * basis.right[0] + oy * basis.right[1] + oz * basis.right[2];
  const yCam = ox * basis.up[0] + oy * basis.up[1] + oz * basis.up[2];
  const zCam = ox * basis.forward[0] + oy * basis.forward[1] + oz * basis.forward[2];
  const distScene = Math.hypot(ox, oy, oz);

  const cx = width * 0.5;
  const cy = height * 0.5 + centerOffsetY_px;
  const effBottom = Math.max(marginTop + 40, height - marginBottom);

  if (zCam > 1e-12) {
    const sx = cx + (xCam / zCam) * focalPx;
    const sy = cy - (yCam / zCam) * focalPx;
    if (sx >= 14 && sx <= width - 14 && sy >= 14 && sy <= effBottom) {
      return null; // Target already in visible canvas area
    }
  }

  // Screen-plane ray vector from viewport center (flipped cleanly if behind camera)
  let dx = xCam;
  let dy = -yCam;
  if (Math.hypot(dx, dy) < 1e-9) {
    dx = 0;
    dy = -1;
  }
  const norm = Math.hypot(dx, dy);
  dx /= norm;
  dy /= norm;

  const halfW = Math.max(20, cx - Math.max(marginLeft, marginRight));
  const halfH = Math.max(20, (effBottom - marginTop) * 0.5);
  const centerY = marginTop + halfH;

  const tx = Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Infinity;
  const scale = Math.min(tx, ty);

  return {
    x: cx + dx * scale,
    y: centerY + dy * scale,
    angleRad: Math.atan2(dy, dx),
    behindCamera: zCam <= 0,
    distScene,
  };
}

export function drawWayfinderMarkers(
  ctx,
  {
    markers = [],
    width,
    height,
    camera,
    basis,
    focalPx,
    focusPosAU,
    focusMeta,
  },
) {
  const placed = [];
  if (!ctx || !markers.length || !basis) return placed;
  const camPos = [
    basis.eye[0] + basis.right[0] * camera.state.panRight + basis.up[0] * camera.state.panUp,
    basis.eye[1] + basis.right[1] * camera.state.panRight + basis.up[1] * camera.state.panUp,
    basis.eye[2] + basis.right[2] * camera.state.panRight + basis.up[2] * camera.state.panUp,
  ];

  for (const m of markers) {
    if (!m?.worldAU) continue;
    const scenePos = camera.mapBodyScenePos(m.worldAU, focusPosAU, m.meta, focusMeta);
    const offsetY = Number(camera.state.viewportOffsetY_px) || 0;
    const bottomPad = offsetY < 0 ? Math.min(height * 0.48, Math.abs(offsetY) * 2 + 28) : 28;
    const edge = projectToEdgeChevron({ scenePos, camPos, basis, focalPx, width, height, marginBottom: bottomPad, centerOffsetY_px: offsetY });
    if (!edge) continue;

    // De-overlap consecutive edge chevrons slightly if close together
    for (const prev of placed) {
      if (Math.hypot(edge.x - prev.x, edge.y - prev.y) < 34) {
        edge.y = Math.max(58, Math.min(height - 28, edge.y + 34));
      }
    }

    ctx.save();
    ctx.translate(edge.x, edge.y);
    ctx.rotate(edge.angleRad);
    ctx.fillStyle = m.bg ?? 'rgba(11, 17, 28, 0.88)';
    ctx.strokeStyle = m.color ?? '#2DD4BF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const distLabel = m.distAU !== undefined
      ? (m.distAU < 0.01 ? `${(m.distAU * 149597870.7).toFixed(0)} km` : `${m.distAU.toFixed(2)} AU`)
      : '';
    const txt = distLabel ? `${m.label} · ${distLabel}` : m.label;
    ctx.save();
    ctx.font = '600 10px system-ui, -apple-system, sans-serif';
    const tw = ctx.measureText(txt).width;
    const pushIn = 15;
    const lx = Math.max(tw * 0.5 + 8, Math.min(width - tw * 0.5 - 8, edge.x - Math.cos(edge.angleRad) * (pushIn + tw * 0.35)));
    const ly = Math.max(56, Math.min(height - 16, edge.y - Math.sin(edge.angleRad) * (pushIn + 6)));
    ctx.fillStyle = 'rgba(8, 11, 16, 0.84)';
    ctx.strokeStyle = `${m.color ?? '#2DD4BF'}88`;
    ctx.lineWidth = 1;
    ctx.fillRect(lx - tw * 0.5 - 5, ly - 8, tw + 10, 16);
    ctx.strokeRect(lx - tw * 0.5 - 5, ly - 8, tw + 10, 16);
    ctx.fillStyle = m.color ?? '#2DD4BF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, lx, ly);
    ctx.restore();

    placed.push({
      id: m.id,
      label: m.label,
      x: edge.x,
      y: edge.y,
      radius: 22,
      behindCamera: edge.behindCamera,
      distAU: m.distAU ?? edge.distScene,
    });
  }

  return placed;
}

export function findWayfinderHit(placedMarkers, localX, localY) {
  if (!Array.isArray(placedMarkers) || !placedMarkers.length) return null;
  let best = null;
  let bestD = Infinity;
  for (const m of placedMarkers) {
    const d = Math.hypot(localX - m.x, localY - m.y);
    if (d <= (m.radius ?? 22) && d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}
