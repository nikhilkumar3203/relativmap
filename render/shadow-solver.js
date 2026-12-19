/**
 * render/shadow-solver.js
 * Analytic Mutual Eclipse, Transit & Planetary Ring Shadow Solver (Stage 4 / v5.6.0).
 * Computes up to 4 active spherical shadow cones per target body from ephemeris geometry
 * in physical target-radius normalized coordinates so Moon umbrae (e.g., ecl-2024),
 * Earth coppery lunar eclipses, and Galilean shadow transits on Jupiter align physically
 * without shadow-map FBO passes.
 */

const MAX_OCCLUDERS = 4;

/**
 * Evaluate candidate eclipse/transit occluders for `targetItem` from `renderItems` (or snapshot fallback).
 * Returns `{ count, posPen: Float32Array(16), umbraMeta: Float32Array(16), activeNames: string[] }`.
 */
export function computeEclipseOccluders({
  targetItem,
  allItems = [],
  sunWorld_m = [0, 0, 0],
  solarRadius_m = 695700000,
} = {}) {
  const posPen = new Float32Array(MAX_OCCLUDERS * 4);
  const umbraMeta = new Float32Array(MAX_OCCLUDERS * 4);
  const activeNames = [];

  if (!targetItem?.st?.rVec || !targetItem?.body) {
    return { count: 0, posPen, umbraMeta, activeNames };
  }

  const target = targetItem.body;
  const targetR = Number(target.radius_m) || 0;
  if (targetR <= 0 || target.id === 'sun' || target.isArtificial) {
    return { count: 0, posPen, umbraMeta, activeNames };
  }

  const tr = targetItem.st.rVec;
  const toSunX = sunWorld_m[0] - tr[0];
  const toSunY = sunWorld_m[1] - tr[1];
  const toSunZ = sunWorld_m[2] - tr[2];
  const dSun_m = Math.hypot(toSunX, toSunY, toSunZ);
  if (dSun_m <= solarRadius_m * 1.1) {
    return { count: 0, posPen, umbraMeta, activeNames };
  }
  const lx = toSunX / dSun_m;
  const ly = toSunY / dSun_m;
  const lz = toSunZ / dSun_m;

  const candidates = [];
  for (let i = 0; i < allItems.length; i += 1) {
    const occ = allItems[i];
    if (!occ?.st?.rVec || !occ.body) continue;
    if (occ.body.id === target.id || occ.body.id === 'sun' || occ.body.isArtificial) continue;
    const occR = Number(occ.body.radius_m) || 0;
    if (occR <= 0) continue;

    const dx = occ.st.rVec[0] - tr[0];
    const dy = occ.st.rVec[1] - tr[1];
    const dz = occ.st.rVec[2] - tr[2];
    const along_m = dx * lx + dy * ly + dz * lz;
    if (along_m <= targetR * 0.25 || along_m >= dSun_m * 0.999) continue;

    // Perpendicular displacement from target center to candidate occluder along Sun axis
    const px = dx - along_m * lx;
    const py = dy - along_m * ly;
    const pz = dz - along_m * lz;
    const perp_m = Math.hypot(px, py, pz);

    const sunConeRatio = along_m / Math.max(1e6, dSun_m - along_m);
    const penumbraR_m = occR + (solarRadius_m + occR) * sunConeRatio;
    const umbraR_m = occR - (solarRadius_m - occR) * sunConeRatio;

    // Check if penumbra cone overlaps the target sphere
    if (perp_m > targetR + penumbraR_m * 1.05) continue;

    const isEarthOnMoon = occ.body.id === 'earth' && target.id === 'moon';
    // Rank by largest fractional coverage on the target disk
    const overlapScore = (penumbraR_m + targetR - perp_m) / Math.max(1, targetR);
    candidates.push({
      id: occ.body.id,
      name: occ.body.name || occ.body.id,
      nx: dx / targetR,
      ny: dy / targetR,
      nz: dz / targetR,
      penNorm: penumbraR_m / targetR,
      umbraNorm: Math.max(0.0, umbraR_m / targetR),
      redTint: isEarthOnMoon ? 1.0 : 0.0,
      alongNorm: along_m / targetR,
      score: overlapScore,
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.alongNorm - b.alongNorm);
  const count = Math.min(MAX_OCCLUDERS, candidates.length);
  for (let i = 0; i < count; i += 1) {
    const c = candidates[i];
    const b4 = i * 4;
    posPen[b4] = c.nx;
    posPen[b4 + 1] = c.ny;
    posPen[b4 + 2] = c.nz;
    posPen[b4 + 3] = c.penNorm;

    umbraMeta[b4] = c.umbraNorm;
    umbraMeta[b4 + 1] = c.redTint;
    umbraMeta[b4 + 2] = c.alongNorm;
    umbraMeta[b4 + 3] = 1.0;
    activeNames.push(c.name);
  }

  return { count, posPen, umbraMeta, activeNames };
}
