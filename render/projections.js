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

export function buildSolarNightPolygon(subsolarLat, subsolarLon) {
  if (!Number.isFinite(subsolarLat) || !Number.isFinite(subsolarLon)) return null;
  const antiLat = -subsolarLat;
  let antiLon = subsolarLon + 180;
  if (antiLon > 180) antiLon -= 360;
  if (antiLon < -180) antiLon += 360;
  return buildGeoCircle(antiLon, antiLat, 90);
}

export function buildReferenceParallels() {
  const sampleParallel = (lat) => {
    const coords = [];
    for (let lon = -180; lon <= 180; lon += 4) coords.push([lon, lat]);
    return { type: 'LineString', coordinates: coords };
  };
  const sampleMeridian = (lon) => {
    const coords = [];
    for (let lat = -88; lat <= 88; lat += 4) coords.push([lon, lat]);
    return { type: 'LineString', coordinates: coords };
  };
  const obliquity = 23.439291;
  return {
    equator: sampleParallel(0),
    tropicNorth: sampleParallel(obliquity),
    tropicSouth: sampleParallel(-obliquity),
    arcticCircle: sampleParallel(90 - obliquity),
    antarcticCircle: sampleParallel(-(90 - obliquity)),
    primeMeridian: sampleMeridian(0),
    antiMeridian: sampleMeridian(180),
  };
}

export function isPointVisible(projection, mode, lon, lat) {
  if (mode !== 'orthographic') return true;
  const d3 = globalThis.d3;
  const rot = projection.rotate();
  const center = [-rot[0], -rot[1]];
  return d3.geoDistance([lon, lat], center) < Math.PI / 2 - 0.01;
}

/**
 * Safely convert a tapped screen pixel [px, py] into geographic { lat, lon } using
 * round-trip validation so taps off the Earth globe or outside Equal Earth return null.
 */
export function invertProjectionPoint(projection, mode, width, height, px, py) {
  if (!projection || typeof projection.invert !== 'function') return null;
  if (!Number.isFinite(px) || !Number.isFinite(py) || px < 0 || py < 0 || px > width || py > height) {
    return null;
  }
  const ll = projection.invert([px, py]);
  if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) return null;
  const lon = ((ll[0] + 180) % 360 + 360) % 360 - 180;
  const lat = ll[1];
  const maxLat = mode === 'mercator' ? 85 : 89.5;
  if (Math.abs(lat) > maxLat || Math.abs(lon) > 180) return null;
  const back = projection([lon, lat]);
  if (!back || !Number.isFinite(back[0]) || !Number.isFinite(back[1])) return null;
  if (Math.hypot(back[0] - px, back[1] - py) > 3) return null;
  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
  };
}
