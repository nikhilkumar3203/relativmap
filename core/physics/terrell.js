/**
 * Exact retarded-time Terrell-Penrose optical projection module (pure, DOM-free).
 * Explicitly separates:
 *  - MEASUREMENT: equal-time Lorentz coordinate contraction (x = xi/gamma)
 *  - OPTICAL:     simultaneous photon arrival at pinhole camera (0, 0, D),
 *                 producing Terrell-Penrose apparent rotation + Doppler tinting.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertFinite, assertPositive, PhysicsValidationError } from '../errors.js';

export function createTerrellModule() {
  function assertBeta(beta) {
    assertFinite(beta, 'beta');
    if (Math.abs(beta) >= 1) {
      throw new PhysicsValidationError(
        'SUPERLUMINAL_BETA',
        `beta must satisfy |beta| < 1 (received ${beta})`,
        { field: 'beta', value: beta, constraint: '(-1, 1)' },
      );
    }
  }

  /**
   * Project a single rest-frame point (xi, eta, zeta) moving broadside at +beta*c along +x.
   * For a broadside snapshot centered visually at x_emit = 0 at t_obs = 0, object center
   * sits at x_c = +beta * cameraDist.
   */
  function projectPoint({ xi, eta, zeta, beta, cameraDist = 250, mode = 'OPTICAL' }) {
    assertBeta(beta);
    assertPositive(cameraDist, 'cameraDist');
    if (mode !== 'OPTICAL' && mode !== 'MEASUREMENT') {
      throw new PhysicsValidationError('INVALID_MODE', `mode must be OPTICAL or MEASUREMENT (received ${String(mode)})`);
    }

    const gamma = Math.cosh(Math.atanh(beta));
    const zDepth = Math.max(0.1, cameraDist - zeta);

    if (mode === 'MEASUREMENT') {
      // Equal lab-frame coordinate snapshot (t = 0): parallel axis contracted by 1/gamma
      const xCoord = xi / gamma;
      return {
        x: (xCoord / zDepth) * cameraDist,
        y: (eta / zDepth) * cameraDist,
        z: zeta,
        tRet: 0,
        dopplerFactor: 1,
      };
    }

    // Exact causal retarded time root for light arriving at (0, 0, cameraDist) at t_obs = 0
    const xCenter = beta * cameraDist;
    const a0 = xCenter + xi / gamma;
    const rPerp2 = eta * eta + zDepth * zDepth;
    const tRet = gamma * gamma * (a0 * beta - Math.sqrt(a0 * a0 + rPerp2 / (gamma * gamma)));
    const xEmit = a0 + beta * tRet;
    const dist = Math.max(1e-9, -tRet);
    const nx = -xEmit / dist; // x-component of unit vector pointing toward camera
    const dopplerFactor = 1 / (gamma * (1 - beta * nx));

    return {
      x: (xEmit / zDepth) * cameraDist,
      y: (eta / zDepth) * cameraDist,
      z: zeta,
      tRet,
      dopplerFactor,
    };
  }

  function buildCubeMesh(halfSize = 1) {
    const s = halfSize;
    const vertices = [
      [-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s], // back face (z = -s)
      [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s],     // front face (z = +s)
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0], // back face
      [4, 5], [5, 6], [6, 7], [7, 4], // front face
      [0, 4], [1, 5], [2, 6], [3, 7], // side struts
    ];
    const faceTags = {
      back: [0, 1, 2, 3],
      front: [4, 5, 6, 7],
      left: [0, 3, 7, 4],
      right: [1, 2, 6, 5],
    };
    return { vertices, edges, faceTags };
  }

  function buildSphereMesh(radius = 1, latRings = 8, lonRings = 12) {
    const vertices = [];
    const edges = [];
    for (let i = 0; i <= latRings; i++) {
      const lat = -Math.PI / 2 + (Math.PI * i) / latRings;
      for (let j = 0; j < lonRings; j++) {
        const lon = (2 * Math.PI * j) / lonRings;
        vertices.push([
          radius * Math.cos(lat) * Math.cos(lon),
          radius * Math.sin(lat),
          radius * Math.cos(lat) * Math.sin(lon),
        ]);
      }
    }
    const idx = (i, j) => i * lonRings + (j % lonRings);
    for (let i = 0; i <= latRings; i++) {
      for (let j = 0; j < lonRings; j++) {
        if (i > 0 && i < latRings) edges.push([idx(i, j), idx(i, j + 1)]);
        if (i < latRings) edges.push([idx(i, j), idx(i + 1, j)]);
      }
    }
    return { vertices, edges };
  }

  /**
   * 3D relativistic street-grid corridor with twin vertical towers/blocks
   * so users can see straight lines curve in wide-angle OPTICAL view vs pure compression in MEASUREMENT.
   */
  function buildGridMesh(halfSpan = 1.2, divisions = 4) {
    const vertices = [];
    const edges = [];
    const yGround = -0.8;
    const zMid = 0;

    // Flat ground lattice along x (motion axis) and z (depth)
    const idxGrid = (ix, iz) => ix * (divisions + 1) + iz;
    for (let ix = 0; ix <= divisions; ix++) {
      const x = -halfSpan + (2 * halfSpan * ix) / divisions;
      for (let iz = 0; iz <= divisions; iz++) {
        const z = -halfSpan * 0.7 + (1.4 * halfSpan * iz) / divisions;
        vertices.push([x, yGround, z]);
      }
    }
    for (let ix = 0; ix <= divisions; ix++) {
      for (let iz = 0; iz <= divisions; iz++) {
        if (ix < divisions) edges.push([idxGrid(ix, iz), idxGrid(ix + 1, iz)]);
        if (iz < divisions) edges.push([idxGrid(ix, iz), idxGrid(ix, iz + 1)]);
      }
    }

    // Two slender architectural pillars rising from ground lattice
    const addBlock = (cx, cz, w, h) => {
      const base = vertices.length;
      vertices.push(
        [cx - w, yGround, cz - w], [cx + w, yGround, cz - w], [cx + w, yGround, cz + w], [cx - w, yGround, cz + w],
        [cx - w, yGround + h, cz - w], [cx + w, yGround + h, cz - w], [cx + w, yGround + h, cz + w], [cx - w, yGround + h, cz + w],
      );
      edges.push(
        [base + 0, base + 1], [base + 1, base + 2], [base + 2, base + 3], [base + 3, base + 0],
        [base + 4, base + 5], [base + 5, base + 6], [base + 6, base + 7], [base + 7, base + 4],
        [base + 0, base + 4], [base + 1, base + 5], [base + 2, base + 6], [base + 3, base + 7],
      );
    };
    addBlock(-0.55, zMid, 0.22, 1.55);
    addBlock(0.55, zMid, 0.22, 1.15);

    return { vertices, edges };
  }

  function projectMesh({ shape = 'cube', beta, mode = 'OPTICAL', cameraDist = 250 }) {
    assertBeta(beta);
    const mesh =
      shape === 'sphere'
        ? buildSphereMesh(1, 12, 24)
        : shape === 'grid'
          ? buildGridMesh(1.2, 4)
          : buildCubeMesh(1);
    const projected = mesh.vertices.map(([xi, eta, zeta]) =>
      projectPoint({ xi, eta, zeta, beta, cameraDist, mode }),
    );
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    const rotationAngle_deg = (Math.asin(Math.abs(beta)) * 180) / Math.PI;

    return createScienceResult({
      value: {
        shape,
        mode,
        vertices: projected,
        edges: mesh.edges,
        width,
        height,
        aspectRatio: height > 0 ? width / height : 1,
        terrellRotation_deg: mode === 'OPTICAL' ? rotationAngle_deg : 0,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: mode === 'OPTICAL' ? 'sr-terrell-penrose-retarded' : 'sr-lorentz-coordinate-mesh',
      validRange: '-1 < beta < 1, broadside pinhole snapshot (object center appears at origin)',
      approximationNote:
        mode === 'OPTICAL'
          ? 'Exact light-time retardation + Lorentz contraction produces apparent rotation arcsin(beta) and preserves spherical silhouettes; includes local Doppler factors.'
          : 'Equal-time coordinate measurement slice (synchronized lab rulers), NOT what a camera photographs.',
      sourceRef: 'Terrell (1959) Phys. Rev. 116, 1041; Penrose (1959)',
      representation: mode === 'OPTICAL' ? REPRESENTATIONS.OPTICAL : REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    projectPoint,
    projectMesh,
    buildCubeMesh,
    buildSphereMesh,
    buildGridMesh,
  });
}
