/**
 * Bridge over vendored global d3-geo (v3.1.2) and topojson-client (v3.1.0).
 * Lives strictly in render/ so core/ remains 100% dependency-free.
 */

export function decodeWorldCountries(topology) {
  const topojson = globalThis.topojson;
  if (!topojson || typeof topojson.feature !== 'function') {
    throw new Error('topojson-client not loaded');
  }
  return topojson.feature(topology, topology.objects.countries);
}

export function createProjection(mode, width, height, rotation = [-86, -22, 0], zoomFactor = 1) {
  const d3 = globalThis.d3;
  if (!d3 || typeof d3.geoOrthographic !== 'function') {
    throw new Error('d3-geo not loaded');
  }
  const minDim = Math.min(width, height);
  if (mode === 'equalEarth') {
    const scale = (minDim / 2.85) * (width / minDim > 1.3 ? 1.15 : 0.95) * zoomFactor;
    return d3.geoEqualEarth().scale(scale).translate([width / 2, height / 2]).rotate([rotation[0], 0, 0]);
  }
  if (mode === 'mercator') {
    const scale = (width / (2 * Math.PI)) * 0.96 * zoomFactor;
    return d3
      .geoMercator()
      .scale(scale)
      .translate([width / 2, height * 0.54])
      .rotate([rotation[0], 0, 0]);
  }
  // Default: orthographic globe
  const radius = minDim * 0.44 * zoomFactor;
  return d3
    .geoOrthographic()
    .scale(radius)
    .translate([width / 2, height / 2])
    .rotate(rotation)
    .clipAngle(90);
}

/**
 * Generates Tissot's indicatrix circles (5 deg angular radius) across a lat/lon grid
 * to visualize cartographic projection distortion (Projection Misconception Shield).
 */
export function buildTissotCircles() {
  const d3 = globalThis.d3;
  const circles = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    for (let lon = -150; lon <= 180; lon += 30) {
      circles.push(d3.geoCircle().center([lon, lat]).radius(5)());
    }
  }
  return { type: 'FeatureCollection', features: circles.map((g) => ({ type: 'Feature', geometry: g, properties: {} })) };
}

export function buildGeoCircle(lon, lat, angularRadiusDeg) {
  return globalThis.d3.geoCircle().center([lon, lat]).radius(angularRadiusDeg)();
}

export function isPointVisible(projection, mode, lon, lat) {
  if (mode !== 'orthographic') return true;
  const d3 = globalThis.d3;
  const rot = projection.rotate();
  const center = [-rot[0], -rot[1]];
  return d3.geoDistance([lon, lat], center) < Math.PI / 2 - 0.01;
}
