/**
 * render/meshes/sky-dome.js
 * Lightweight Planetary Surface Horizon Dome & Ground Apron Skirt Meshes (Stage 5 / v5.7.0).
 * Generates compact hemisphere rings (~480 tris total) oriented in local Surface ENU coords
 * (local +Z = Zenith Up, +X = East, +Y = North). Zero external .glb assets.
 */

export function buildSkyDomeMesh(latSteps = 12, lonSteps = 28) {
  // 1. Upper atmosphere hemisphere dome (alt: 0 -> +90 deg)
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= latSteps; i += 1) {
    const v = i / latSteps; // 0 = horizon (alt=0), 1 = zenith (alt=90)
    const alt = v * (Math.PI * 0.5);
    const cosAlt = Math.cos(alt);
    const sinAlt = Math.sin(alt);
    for (let j = 0; j <= lonSteps; j += 1) {
      const u = j / lonSteps;
      const az = u * Math.PI * 2;
      const east = cosAlt * Math.sin(az);
      const north = cosAlt * Math.cos(az);
      positions.push(east, north, sinAlt);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < latSteps; i += 1) {
    for (let j = 0; j < lonSteps; j += 1) {
      const a = i * (lonSteps + 1) + j;
      const b = a + lonSteps + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  // 2. Ground Horizon Mask Apron (alt: 0 -> -89.5 deg; clipped over stars/planets below horizon)
  const groundPositions = [];
  const groundUvs = [];
  const groundIndices = [];
  const gLatSteps = 4;
  for (let i = 0; i <= gLatSteps; i += 1) {
    const v = i / gLatSteps; // 0 = horizon, 1 = nadir
    const alt = -v * (Math.PI * 0.497);
    const cosAlt = Math.cos(alt);
    const sinAlt = Math.sin(alt);
    for (let j = 0; j <= lonSteps; j += 1) {
      const u = j / lonSteps;
      const az = u * Math.PI * 2;
      groundPositions.push(cosAlt * Math.sin(az), cosAlt * Math.cos(az), sinAlt);
      groundUvs.push(u, v);
    }
  }
  for (let i = 0; i < gLatSteps; i += 1) {
    for (let j = 0; j < lonSteps; j += 1) {
      const a = i * (lonSteps + 1) + j;
      const b = a + lonSteps + 1;
      groundIndices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  return {
    sky: {
      positions: new Float32Array(positions),
      uvs: new Float32Array(uvs),
      indices: new Uint16Array(indices),
      indexCount: indices.length,
    },
    ground: {
      positions: new Float32Array(groundPositions),
      uvs: new Float32Array(groundUvs),
      indices: new Uint16Array(groundIndices),
      indexCount: groundIndices.length,
    },
  };
}
