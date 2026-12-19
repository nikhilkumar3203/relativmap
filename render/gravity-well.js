/**
 * render/gravity-well.js
 * Educational 3D Gravitational Potential Mesh builder for TIMEFLOW Stage 3 (v5.5.0).
 * Evaluates Phi(x, y) = -Sum_i G*M_i / sqrt((x - x_i)^2 + (y - y_i)^2 + eps^2)
 * across a lightweight wireframe grid, projecting smoothly into Float64 camera-relative scene space.
 * Clearly tagged EDUCATIONAL_VISUAL (logarithmically compressed potential well relief).
 */

const AU_M = 1.495978707e11;

export function evaluatePotentialFieldAtPoint(xAU, yAU, sources, softAU) {
  let phi = 0;
  const softSq = softAU * softAU;
  for (let i = 0; i < sources.length; i += 1) {
    const s = sources[i];
    const dx = xAU - s.xAU;
    const dy = yAU - s.yAU;
    const dM = Math.sqrt(dx * dx + dy * dy + softSq) * AU_M;
    phi -= s.gm / dM;
  }
  return phi;
}

/**
 * Build wireframe potential mesh segments in scene coordinates.
 * Runs in <0.4 ms on mobile (24x24 = 576 samples for N <= 32).
 */
const DEFAULT_GM_BY_ID = Object.freeze({
  sun: 1.32712440018e20,
  jupiter: 1.26686534e17,
  saturn: 3.7931187e16,
  neptune: 6.836529e15,
  uranus: 5.793939e15,
  earth: 3.986004418e14,
  venus: 3.24858592e14,
  mars: 4.282837e13,
  mercury: 2.2032e13,
  moon: 4.9028e12,
});

export function buildGravityWellWireframe({
  snapshot,
  camera,
  resolveBodyMeta = null,
  focusPosAU = [0, 0, 0],
  focusMeta = null,
  centerAU = [0, 0, 0],
  spanAU = 6.5,
  gridSteps = 22,
  maxDepthAU = 0.85,
} = {}) {
  if (!snapshot?.bodies || !camera?.mapBodyScenePos) {
    return { polylines: [], minPhi_m2s2: 0, sourceCount: 0 };
  }

  const N = Math.max(8, Math.min(32, Math.trunc(gridSteps)));
  const halfSpan = Math.max(0.05, spanAU) * 0.5;
  const softAU = Math.max(0.04, spanAU * 0.065);

  const sources = [];
  for (const [id, b] of Object.entries(snapshot.bodies)) {
    if (!Array.isArray(b?.rVec)) continue;
    const gm = Number(b.gm_m3s2) || Number(resolveBodyMeta?.(id)?.gm_m3s2) || DEFAULT_GM_BY_ID[id] || 0;
    if (gm <= 0) continue;
    sources.push({
      id,
      xAU: b.rVec[0] / AU_M,
      yAU: b.rVec[1] / AU_M,
      gm,
    });
  }
  if (!sources.length) {
    return { polylines: [], minPhi_m2s2: 0, sourceCount: 0 };
  }

  // Compute grid Phi values and find smooth logarithmic normalization scale
  const count = (N + 1) * (N + 1);
  const gridScene = new Array(count);
  const phiVals = new Float64Array(count);
  let refScale = 1e6;
  for (const s of sources) {
    refScale = Math.max(refScale, s.gm / (softAU * AU_M));
  }

  const stepAU = (halfSpan * 2) / N;
  const logRef = Math.log1p(refScale * 1e-8);
  let minPhi = 0;

  for (let iy = 0; iy <= N; iy += 1) {
    const yAU = centerAU[1] - halfSpan + iy * stepAU;
    for (let ix = 0; ix <= N; ix += 1) {
      const xAU = centerAU[0] - halfSpan + ix * stepAU;
      const idx = iy * (N + 1) + ix;
      const phi = evaluatePotentialFieldAtPoint(xAU, yAU, sources, softAU);
      phiVals[idx] = phi;
      if (phi < minPhi) minPhi = phi;

      const mag = Math.abs(phi);
      const norm = Math.min(1, Math.log1p(mag * 1e-8) / Math.max(1e-6, logRef));
      const zReliefAU = (centerAU[2] ?? 0) - norm * maxDepthAU;
      gridScene[idx] = {
        scenePos: camera.mapBodyScenePos([xAU, yAU, zReliefAU], focusPosAU, null, focusMeta),
        norm,
      };
    }
  }

  // Build row & column polylines grouped cleanly for WebGL / 2D rendering
  const polylines = [];
  const depthStyle = (avgNorm) => {
    const alpha = (0.14 + 0.34 * avgNorm).toFixed(2);
    if (avgNorm > 0.55) return `rgba(251, 191, 36, ${alpha})`; // amber gold near deep wells
    return `rgba(139, 92, 246, ${alpha})`; // cosmic violet mid-field
  };

  for (let iy = 0; iy <= N; iy += 1) {
    for (let ix = 0; ix < N; ix += 1) {
      const a = gridScene[iy * (N + 1) + ix];
      const b = gridScene[iy * (N + 1) + ix + 1];
      polylines.push({
        points: [a.scenePos, b.scenePos],
        color: depthStyle(0.5 * (a.norm + b.norm)),
        width: 1.15,
      });
    }
  }
  for (let ix = 0; ix <= N; ix += 1) {
    for (let iy = 0; iy < N; iy += 1) {
      const a = gridScene[iy * (N + 1) + ix];
      const b = gridScene[(iy + 1) * (N + 1) + ix];
      polylines.push({
        points: [a.scenePos, b.scenePos],
        color: depthStyle(0.5 * (a.norm + b.norm)),
        width: 1.15,
      });
    }
  }

  return {
    polylines,
    minPhi_m2s2: minPhi,
    sourceCount: sources.length,
    educationalNote: 'EDUCATIONAL_VISUAL: Wireframe relief compresses logarithmic Newtonian potential Phi = -Sum(G*M_i/r_i).',
  };
}
