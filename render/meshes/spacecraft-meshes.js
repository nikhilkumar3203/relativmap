/**
 * render/meshes/spacecraft-meshes.js
 * Procedural Multi-Part 3D Spacecraft Mesh Library (Stage 4 / v5.6.0).
 * Encodes clean material zones into vertex UVs `(matCode, accent)`:
 *   u in [0.05..0.15] -> Photovoltaic Solar Array Blue
 *   u in [0.22..0.32] -> Metallic Aluminum / Titanium Truss & Bus
 *   u in [0.42..0.52] -> Gold Kapton Foil / Beryllium-Gold Hex Mirror
 *   u in [0.62..0.72] -> Carbon Composite / TPS Heat Shield / Optical Tube
 *   u in [0.80..0.90] -> Matte White High-Gain Dish / Radiator
 *   u in [0.92..0.98] -> Silver-Violet Kapton Sunshield
 * Keeps exact `(aPos, aNormal, aUv)` attribute layout shared with WebGL sphere VAOs (zero extra `.glb` bloat).
 */

export const SPACECRAFT_ARCHETYPES = Object.freeze([
  'iss',
  'hubble',
  'jwst',
  'voyager',
  'cassini',
  'new-horizons',
  'parker-solar-probe',
]);

export function resolveSpacecraftMeshKey(bodyId) {
  if (bodyId === 'iss') return 'iss';
  if (bodyId === 'hubble') return 'hubble';
  if (bodyId === 'jwst') return 'jwst';
  if (bodyId === 'voyager-1' || bodyId === 'voyager-2') return 'voyager';
  if (bodyId === 'cassini') return 'cassini';
  if (bodyId === 'new-horizons') return 'new-horizons';
  if (bodyId === 'parker-solar-probe') return 'parker-solar-probe';
  return 'voyager';
}

function createBuilder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const pushTri = (a, b, c, nrm, u = 0.25, v = 0.5) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c);
    normals.push(...nrm, ...nrm, ...nrm);
    uvs.push(u, v, u, v, u, v);
    indices.push(base, base + 1, base + 2);
  };

  const pushQuad = (a, b, c, d, nrm, u = 0.25, v = 0.5) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    normals.push(...nrm, ...nrm, ...nrm, ...nrm);
    uvs.push(u, v, u, v, u, v, u, v);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const addBox = (cx, cy, cz, hx, hy, hz, u = 0.25) => {
    pushQuad([cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz], [0, 0, 1], u);
    pushQuad([cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz], [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz], [0, 0, -1], u);
    pushQuad([cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz - hz], [1, 0, 0], u);
    pushQuad([cx - hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz - hz], [cx - hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz + hz], [-1, 0, 0], u);
    pushQuad([cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz], [0, 1, 0], u);
    pushQuad([cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz], [0, -1, 0], u);
  };

  const addCylinder = (cx, cy, cz, r, halfLen, axis = 'z', segs = 10, u = 0.25, uCap = null) => {
    const capU = uCap ?? u;
    const toWorld = (c1, c2, l) => {
      if (axis === 'x') return [cx + l, cy + c1, cz + c2];
      if (axis === 'y') return [cx + c1, cy + l, cz + c2];
      return [cx + c1, cy + c2, cz + l];
    };
    const toNrm = (nx, ny) => {
      if (axis === 'x') return [0, nx, ny];
      if (axis === 'y') return [nx, 0, ny];
      return [nx, ny, 0];
    };
    const endNrmPos = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    const endNrmNeg = axis === 'x' ? [-1, 0, 0] : axis === 'y' ? [0, -1, 0] : [0, 0, -1];
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0) * r, s0 = Math.sin(a0) * r;
      const c1 = Math.cos(a1) * r, s1 = Math.sin(a1) * r;
      const nx = Math.cos(0.5 * (a0 + a1)), ny = Math.sin(0.5 * (a0 + a1));
      pushQuad(toWorld(c0, s0, -halfLen), toWorld(c1, s1, -halfLen), toWorld(c1, s1, halfLen), toWorld(c0, s0, halfLen), toNrm(nx, ny), u);
      pushTri(toWorld(0, 0, halfLen), toWorld(c0, s0, halfLen), toWorld(c1, s1, halfLen), endNrmPos, capU);
      pushTri(toWorld(0, 0, -halfLen), toWorld(c1, s1, -halfLen), toWorld(c0, s0, -halfLen), endNrmNeg, capU);
    }
  };

  const addDish = (cx, cy, cz, radius, depth, axisDir = [0, 0, 1], segs = 14, u = 0.85) => {
    // Axis-aligned parabolic dish along +Y or +Z
    const alongY = Math.abs(axisDir[1]) > 0.5;
    const sign = alongY ? Math.sign(axisDir[1]) : Math.sign(axisDir[2]) || 1;
    const pt = (r0, a) => {
      const c = Math.cos(a) * r0;
      const s = Math.sin(a) * r0;
      const d = sign * depth * ((r0 / radius) ** 2);
      return alongY ? [cx + c, cy + d, cz + s] : [cx + c, cy + s, cz + d];
    };
    const apex = alongY ? [cx, cy, cz] : [cx, cy, cz];
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = pt(radius, a0);
      const p1 = pt(radius, a1);
      const nVec = alongY ? [Math.cos(a0) * 0.25, sign * 0.96, Math.sin(a0) * 0.25] : [Math.cos(a0) * 0.25, Math.sin(a0) * 0.25, sign * 0.96];
      pushTri(apex, p0, p1, nVec, u);
      pushTri(apex, p1, p0, [-nVec[0], -nVec[1], -nVec[2]], 0.25);
    }
  };

  const build = (meshKey) => ({
    meshKey,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
    indexCount: indices.length,
  });

  return { pushTri, pushQuad, addBox, addCylinder, addDish, build };
}

function buildISSMesh() {
  const b = createBuilder();
  // Integrated Truss along X [-0.96..0.96]
  b.addBox(0, 0, 0, 0.96, 0.04, 0.04, 0.26);
  // Pressurized Lab/Habitation spine along Y [-0.36..0.38]
  b.addCylinder(0, 0.02, 0, 0.065, 0.36, 'y', 10, 0.28, 0.85);
  b.addBox(0, 0.14, 0, 0.18, 0.045, 0.045, 0.28);
  // Radiator wings near center
  b.addBox(-0.18, -0.14, 0.03, 0.07, 0.16, 0.008, 0.85);
  b.addBox(0.18, -0.14, 0.03, 0.07, 0.16, 0.008, 0.85);
  // 4 Twin-Wing Solar Arrays along outer X stations
  for (const xOff of [-0.82, -0.58, 0.58, 0.82]) {
    b.addBox(xOff, 0.36, 0.02, 0.085, 0.30, 0.009, 0.10);
    b.addBox(xOff, -0.36, 0.02, 0.085, 0.30, 0.009, 0.10);
  }
  return b.build('iss');
}

function buildHubbleMesh() {
  const b = createBuilder();
  // Main silver optical barrel along Z [-0.48..0.46]
  b.addCylinder(0, 0, -0.02, 0.17, 0.44, 'z', 12, 0.26, 0.65);
  // Angled open aperture door at front (+Z)
  b.pushQuad([-0.15, 0.15, 0.42], [0.15, 0.15, 0.42], [0.15, 0.34, 0.60], [-0.15, 0.34, 0.60], [0, 0.7, -0.7], 0.28);
  // Aft Spacecraft Bus collar
  b.addCylinder(0, 0, -0.36, 0.21, 0.12, 'z', 10, 0.45, 0.26);
  // Twin double-wing blue Solar Arrays along +-X
  b.addBox(-0.62, 0, 0.04, 0.36, 0.14, 0.012, 0.10);
  b.addBox(0.62, 0, 0.04, 0.36, 0.14, 0.012, 0.10);
  // Twin HGA TDRS communication masts
  b.addBox(0, 0.34, -0.25, 0.015, 0.18, 0.015, 0.28);
  b.addBox(0, -0.34, -0.25, 0.015, 0.18, 0.015, 0.28);
  return b.build('hubble');
}

function buildJWSTMesh() {
  const b = createBuilder();
  // Iconic 5-layer kite/diamond Kapton sunshield spanning XY plane (slight stepped Z offsets)
  for (let l = 0; l < 3; l += 1) {
    const z = -0.10 - l * 0.045;
    const s = 0.94 - l * 0.04;
    const w = 0.46 - l * 0.02;
    const uCol = l === 0 ? 0.94 : 0.96;
    b.pushTri([0, s, z], [w, 0.06, z], [0, -s * 0.62, z], [0, 0, 1], uCol);
    b.pushTri([0, s, z], [0, -s * 0.62, z], [-w, 0.06, z], [0, 0, 1], uCol);
    b.pushTri([0, s, z], [0, -s * 0.62, z], [w, 0.06, z], [0, 0, -1], 0.65);
    b.pushTri([0, s, z], [-w, 0.06, z], [0, -s * 0.62, z], [0, 0, -1], 0.65);
  }
  // 18-segment Gold Beryllium Primary Mirror ring + center segments facing +Z/forward
  const ringPts = [
    [0, 0.14], [0.12, 0.07], [0.12, -0.07], [0, -0.14], [-0.12, -0.07], [-0.12, 0.07],
    [0, 0.27], [0.24, 0.14], [0.24, -0.14], [0, -0.27], [-0.24, -0.14], [-0.24, 0.14],
  ];
  for (const [mx, my] of ringPts) {
    b.addCylinder(mx, my + 0.05, 0.08, 0.068, 0.025, 'z', 6, 0.46, 0.46);
  }
  // Black Optical Backplane + Deployable Tower Assembly
  b.addBox(0, 0.05, 0.02, 0.24, 0.26, 0.03, 0.65);
  // Tripod struts holding Secondary Mirror out at z = +0.56
  b.addBox(0, 0.26, 0.34, 0.014, 0.12, 0.24, 0.65);
  b.addBox(-0.18, -0.14, 0.34, 0.014, 0.12, 0.24, 0.65);
  b.addBox(0.18, -0.14, 0.34, 0.014, 0.12, 0.24, 0.65);
  b.addCylinder(0, 0.04, 0.56, 0.055, 0.02, 'z', 8, 0.46, 0.46);
  return b.build('jwst');
}

function buildVoyagerMesh() {
  const b = createBuilder();
  // Decagonal central bus
  b.addCylinder(0, 0, -0.08, 0.20, 0.10, 'z', 10, 0.45, 0.26);
  // Large 3.7m-proportion white parabolic High-Gain Antenna Dish facing +Z
  b.addDish(0, 0, 0.02, 0.44, 0.16, [0, 0, 1], 14, 0.85);
  // Long horizontal Magnetometer Boom (+X)
  b.addBox(0.56, 0, -0.08, 0.42, 0.018, 0.018, 0.26);
  // Angled RTG nuclear power boom (-X, -Y)
  b.addCylinder(-0.36, -0.12, -0.08, 0.045, 0.24, 'x', 8, 0.66, 0.66);
  // Scan Platform & Telemetry boom (+Y)
  b.addBox(0, 0.36, -0.08, 0.03, 0.24, 0.03, 0.45);
  // Twin V-shaped plasma wave whip antennas
  b.addBox(-0.28, 0.34, -0.08, 0.26, 0.01, 0.01, 0.28);
  b.addBox(0.28, 0.34, -0.08, 0.26, 0.01, 0.01, 0.28);
  return b.build('voyager');
}

function buildCassiniMesh() {
  const b = createBuilder();
  // Tall golden-wrapped multi-stage main body cylinder
  b.addCylinder(0, 0, 0, 0.18, 0.34, 'z', 10, 0.46, 0.26);
  // Upper white High-Gain Antenna dish + black feed tripod crown
  b.addDish(0, 0, 0.34, 0.34, 0.14, [0, 0, 1], 14, 0.85);
  // Flank-mounted conical Gold/Copper Huygens Probe on +X
  b.addDish(0.22, 0, 0.02, 0.16, 0.08, [0, 0, 1], 10, 0.46);
  // Long Magnetometer boom (-X)
  b.addBox(-0.56, 0, 0.05, 0.42, 0.015, 0.015, 0.26);
  // Base RTG shades & twin main thruster bells (-Z)
  b.addCylinder(0, 0, -0.38, 0.12, 0.07, 'z', 8, 0.66, 0.66);
  return b.build('cassini');
}

function buildNewHorizonsMesh() {
  const b = createBuilder();
  // Iconic "grand piano" triangular gold Kapton foil spacecraft body
  const tri = [[0, 0.24], [0.24, -0.18], [-0.24, -0.18]];
  b.pushTri([...tri[0], 0.08], [...tri[1], 0.08], [...tri[2], 0.08], [0, 0, 1], 0.46);
  b.pushTri([...tri[0], -0.08], [...tri[2], -0.08], [...tri[1], -0.08], [0, 0, -1], 0.46);
  for (let i = 0; i < 3; i += 1) {
    const p0 = tri[i];
    const p1 = tri[(i + 1) % 3];
    b.pushQuad([p0[0], p0[1], -0.08], [p1[0], p1[1], -0.08], [p1[0], p1[1], 0.08], [p0[0], p0[1], 0.08], [p0[0] + p1[0], p0[1] + p1[1], 0], 0.46);
  }
  // Top white 2.1m High-Gain Dish (+Z)
  b.addDish(0, -0.02, 0.08, 0.36, 0.14, [0, 0, 1], 14, 0.85);
  // Protruding black RTG cylinder (-Y) + LORRI optical telescope cylinder (+X)
  b.addCylinder(0, -0.36, 0, 0.05, 0.22, 'y', 8, 0.66, 0.66);
  b.addCylinder(0.24, 0.08, 0.02, 0.045, 0.12, 'x', 8, 0.66, 0.26);
  return b.build('new-horizons');
}

function buildParkerMesh() {
  const b = createBuilder();
  // Iconic carbon-carbon Hexagonal Thermal Protection System (TPS) Heat Shield facing sunward (+Z)
  b.addCylinder(0, 0, 0.26, 0.42, 0.035, 'z', 6, 0.66, 0.66);
  // Tapered spacecraft instrument bus hidden behind shield umbra cone
  b.addCylinder(0, 0, -0.06, 0.16, 0.28, 'z', 8, 0.26, 0.46);
  // Twin angled cooling solar wings peeking cleanly near the aft section
  b.addBox(-0.34, 0, -0.22, 0.22, 0.09, 0.012, 0.10);
  b.addBox(0.34, 0, -0.22, 0.22, 0.09, 0.012, 0.10);
  // 4 thin FIELDS antenna booms extending diagonally behind the shield
  b.addBox(0, 0.36, 0.16, 0.012, 0.28, 0.012, 0.28);
  b.addBox(0, -0.36, 0.16, 0.012, 0.28, 0.012, 0.28);
  return b.build('parker-solar-probe');
}

export function buildSpacecraftMeshByType(meshKey = 'voyager') {
  if (meshKey === 'iss') return buildISSMesh();
  if (meshKey === 'hubble') return buildHubbleMesh();
  if (meshKey === 'jwst') return buildJWSTMesh();
  if (meshKey === 'cassini') return buildCassiniMesh();
  if (meshKey === 'new-horizons') return buildNewHorizonsMesh();
  if (meshKey === 'parker-solar-probe') return buildParkerMesh();
  return buildVoyagerMesh();
}
