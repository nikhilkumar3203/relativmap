/**
 * Pure spherical geodesy helpers (zero DOM, zero d3-geo dependency).
 * Handles surface arcs, straight-through-Earth chords, SlERP interpolation,
 * rotation speed by latitude, light-path comparison, and GPS drift radius.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import {
  assertFinite,
  assertNonNegative,
  assertRange,
  PhysicsValidationError,
} from '../errors.js';
import { degToRad, radToDeg } from '../units.js';

export function createGeodesicsModule(constants) {
  const c = constants.c.value;
  const rMean = constants.R_earth_mean.value;
  const rEq = constants.R_earth_eq.value;
  const omega = constants.omega_earth.value;
  const fiberFrac = constants.fiber_speed_fraction.value;

  function assertPoint(point, label) {
    if (!point || typeof point !== 'object') {
      throw new PhysicsValidationError(
        'INVALID_COORDINATE',
        `${label} must be an object with { lat, lon }`,
        { field: label, value: point, constraint: '{ lat: [-90, 90], lon: [-180, 180] }' },
      );
    }
    assertRange(point.lat, -90, 90, `${label}.lat`, 'INVALID_LATITUDE');
    assertRange(point.lon, -180, 180, `${label}.lon`, 'INVALID_LONGITUDE');
  }

  function centralAngleRad(a, b) {
    const p1 = degToRad(a.lat);
    const p2 = degToRad(b.lat);
    const dp = degToRad(b.lat - a.lat);
    const dl = degToRad(b.lon - a.lon);
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function haversineDistance(a, b, radius_m = rMean) {
    assertPoint(a, 'a');
    assertPoint(b, 'b');
    assertFinite(radius_m, 'radius_m');
    const theta = centralAngleRad(a, b);
    return createScienceResult({
      value: radius_m * theta,
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'geo-spherical-haversine',
      validRange: 'Global sphere approximation (R_mean = 6371 km)',
      approximationNote: 'Differs from WGS84 ellipsoid geodesic by up to ~0.3–0.5% due to Earth flattening.',
      sourceRef: 'IUGG mean spherical Earth radius',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function chordDistanceThroughEarth(a, b, radius_m = rMean) {
    assertPoint(a, 'a');
    assertPoint(b, 'b');
    const theta = centralAngleRad(a, b);
    const chord_m = 2 * radius_m * Math.sin(theta / 2);
    return createScienceResult({
      value: chord_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'geo-spherical-chord',
      validRange: 'Exact straight-line chord on sphere of radius R_mean',
      approximationNote: 'Straight Euclidean path passing through Earth interior.',
      sourceRef: 'IUGG mean spherical Earth radius',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function greatCircleAzimuth(a, b) {
    assertPoint(a, 'a');
    assertPoint(b, 'b');
    const p1 = degToRad(a.lat);
    const p2 = degToRad(b.lat);
    const dl = degToRad(b.lon - a.lon);
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    const bearingDeg = (radToDeg(Math.atan2(y, x)) + 360) % 360;
    return createScienceResult({
      value: bearingDeg,
      unit: 'deg',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'geo-spherical-initial-azimuth',
      validRange: '0..360 deg clockwise from North on spherical Earth',
      approximationNote: 'Initial forward bearing on mean sphere.',
      sourceRef: 'IUGG mean spherical Earth radius',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function interpolateGreatCircle(a, b, segments = 32) {
    assertPoint(a, 'a');
    assertPoint(b, 'b');
    if (!Number.isInteger(segments) || segments < 1) {
      throw new PhysicsValidationError(
        'INVALID_SEGMENTS',
        `segments must be an integer >= 1 (received ${segments})`,
        { field: 'segments', value: segments, constraint: 'integer >= 1' },
      );
    }

    const theta = centralAngleRad(a, b);
    const points = [];
    if (theta < 1e-12) {
      for (let i = 0; i <= segments; i++) {
        points.push({ lat: a.lat, lon: a.lon });
      }
    } else if (Math.abs(Math.PI - theta) < 1e-9) {
      // Antipodal fallback: interpolate linearly in latitude via North-bearing meridian
      for (let i = 0; i <= segments; i++) {
        const f = i / segments;
        const lat = a.lat + f * (b.lat - a.lat);
        const lon = f < 0.5 ? a.lon : b.lon;
        points.push({ lat, lon });
      }
    } else {
      const p1 = degToRad(a.lat);
      const l1 = degToRad(a.lon);
      const p2 = degToRad(b.lat);
      const l2 = degToRad(b.lon);
      const sinTheta = Math.sin(theta);

      for (let i = 0; i <= segments; i++) {
        const f = i / segments;
        const A = Math.sin((1 - f) * theta) / sinTheta;
        const B = Math.sin(f * theta) / sinTheta;
        const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
        const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
        const z = A * Math.sin(p1) + B * Math.sin(p2);
        points.push({
          lat: radToDeg(Math.atan2(z, Math.hypot(x, y))),
          lon: radToDeg(Math.atan2(y, x)),
        });
      }
    }

    return createScienceResult({
      value: points,
      unit: 'deg',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'geo-slerp-great-circle',
      validRange: 'Spherical Earth arc interpolation',
      approximationNote: 'Equal-angle great-circle waypoints on mean sphere (for Atlas rendering).',
      sourceRef: 'IUGG mean spherical Earth radius',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function earthRotationSpeedAtLat(latDeg) {
    assertRange(latDeg, -90, 90, 'latDeg', 'INVALID_LATITUDE');
    const v_ms = omega * rEq * Math.cos(degToRad(latDeg));
    return createScienceResult({
      value: v_ms,
      unit: 'm/s',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'geo-equatorial-rotation-speed',
      validRange: '-90 <= latDeg <= 90 (sea-level spherical approx using R_eq)',
      approximationNote: 'Surface tangential spin speed alone; on the rotating geoid W0 this SR slowdown cancels against oblate GR depth so all sea-level clocks match.',
      sourceRef: 'WGS84',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function lightPathComparison(a, b, fiberSpeedFraction = fiberFrac) {
    assertPoint(a, 'a');
    assertPoint(b, 'b');
    const theta = centralAngleRad(a, b);
    const arcDistance_m = rMean * theta;
    const chordDistance_m = 2 * rMean * Math.sin(theta / 2);
    const arcLight_s = arcDistance_m / c;
    const chordLight_s = chordDistance_m / c;
    const fiberSurface_s = arcDistance_m / (fiberSpeedFraction * c);

    return createScienceResult({
      value: {
        arcDistance_m,
        chordDistance_m,
        arcLight_s,
        chordLight_s,
        fiberSurface_s,
      },
      unit: 's',
      tier: ACCURACY_TIERS.HYPOTHETICAL,
      model: 'geo-light-arc-vs-chord-vs-fiber',
      validRange: 'Global surface pairs on R_mean sphere',
      approximationNote: 'Straight chord neutrino/vacuum tunnel through Earth is hypothetical; ignores Earth core attenuation & submarine cable detours.',
      sourceRef: 'SI Definition / IUGG mean Earth / nominal fiber (~0.67c)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * WGS84 ellipsoidal inverse geodesic (Vincenty 1975): distance, forward & reverse azimuth,
   * and direct delta vs spherical Haversine approximation (R_mean = 6,371 km).
   */
  function ellipsoidalDistanceVincenty(aPoint, bPoint) {
    assertPoint(aPoint, 'a');
    assertPoint(bPoint, 'b');

    const a = rEq;
    const f = 1 / 298.257223563;
    const b = a * (1 - f);
    const phi1 = degToRad(aPoint.lat);
    const phi2 = degToRad(bPoint.lat);
    const L = degToRad(bPoint.lon - aPoint.lon);

    const sphereDist = haversineDistance(aPoint, bPoint).value;
    if (Math.abs(aPoint.lat - bPoint.lat) < 1e-12 && Math.abs(aPoint.lon - bPoint.lon) < 1e-12) {
      return createScienceResult({
        value: {
          distance_m: 0,
          forwardAzimuthDeg: 0,
          reverseAzimuthDeg: 0,
          sphericalHaversine_m: 0,
          ellipsoidDelta_m: 0,
          ellipsoidDeltaPct: 0,
          converged: true,
          usedSphericalFallback: false,
        },
        unit: 'm',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        scientificLevel: 2,
        model: 'geo-wgs84-vincenty-ellipsoid',
        validRange: 'WGS84 reference ellipsoid (a = 6,378,137 m, 1/f = 298.257223563)',
        approximationNote: 'Zero separation baseline on WGS84 ellipsoid.',
        sourceRef: 'WGS84; Vincenty (1975) Survey Review 23(176)',
        representation: REPRESENTATIONS.GEOMETRIC,
      });
    }

    const U1 = Math.atan((1 - f) * Math.tan(phi1));
    const U2 = Math.atan((1 - f) * Math.tan(phi2));
    const sinU1 = Math.sin(U1);
    const cosU1 = Math.cos(U1);
    const sinU2 = Math.sin(U2);
    const cosU2 = Math.cos(U2);

    let lam = L;
    let lamPrev = L;
    let iter = 0;
    let sinSigma = 0;
    let cosSigma = 0;
    let sigma = 0;
    let sinAlpha = 0;
    let cosSqAlpha = 0;
    let cos2SigmaM = 0;

    do {
      const sinLam = Math.sin(lam);
      const cosLam = Math.cos(lam);
      sinSigma = Math.hypot(cosU2 * sinLam, cosU1 * sinU2 - sinU1 * cosU2 * cosLam);
      if (sinSigma === 0) break;
      cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLam;
      sigma = Math.atan2(sinSigma, cosSigma);
      sinAlpha = (cosU1 * cosU2 * sinLam) / sinSigma;
      cosSqAlpha = 1 - sinAlpha * sinAlpha;
      cos2SigmaM = cosSqAlpha > 1e-15 ? cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha : 0;
      const C = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha));
      lamPrev = lam;
      lam =
        L +
        (1 - C) *
          f *
          sinAlpha *
          (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
      iter += 1;
    } while (Math.abs(lam - lamPrev) > 1e-12 && iter < 200);

    const converged = iter < 200 && sinSigma !== 0;
    if (!converged) {
      const azFallback = greatCircleAzimuth(aPoint, bPoint).value;
      const revFallback = (greatCircleAzimuth(bPoint, aPoint).value + 180) % 360;
      return createScienceResult({
        value: {
          distance_m: sphereDist,
          forwardAzimuthDeg: azFallback,
          reverseAzimuthDeg: revFallback,
          sphericalHaversine_m: sphereDist,
          ellipsoidDelta_m: 0,
          ellipsoidDeltaPct: 0,
          converged: false,
          usedSphericalFallback: true,
        },
        unit: 'm',
        tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
        scientificLevel: 3,
        model: 'geo-spherical-haversine',
        validRange: 'Near-antipodal fallback to spherical Haversine when Vincenty iteration does not converge',
        approximationNote: 'Nearly antipodal points fell back to spherical Earth arc (~0.5% accuracy).',
        sourceRef: 'WGS84; Vincenty (1975)',
        representation: REPRESENTATIONS.GEOMETRIC,
      });
    }

    const uSq = (cosSqAlpha * (a * a - b * b)) / (b * b);
    const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
    const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
    const dSigma =
      B *
      sinSigma *
      (cos2SigmaM +
        (B / 4) *
          (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
            (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));

    const distance_m = b * A * (sigma - dSigma);
    const sinLam = Math.sin(lam);
    const cosLam = Math.cos(lam);
    const forwardAzimuthDeg =
      (radToDeg(Math.atan2(cosU2 * sinLam, cosU1 * sinU2 - sinU1 * cosU2 * cosLam)) + 360) % 360;
    const reverseAzimuthDeg =
      (radToDeg(Math.atan2(cosU1 * sinLam, -sinU1 * cosU2 + cosU1 * sinU2 * cosLam)) + 360) % 360;

    const delta_m = distance_m - sphereDist;
    const deltaPct = distance_m > 0 ? (delta_m / distance_m) * 100 : 0;

    return createScienceResult({
      value: {
        distance_m,
        forwardAzimuthDeg,
        reverseAzimuthDeg,
        sphericalHaversine_m: sphereDist,
        ellipsoidDelta_m: delta_m,
        ellipsoidDeltaPct: deltaPct,
        converged: true,
        usedSphericalFallback: false,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'geo-wgs84-vincenty-ellipsoid',
      validRange: 'WGS84 ellipsoid non-antipodal pairs (iterated to 1e-12 rad)',
      approximationNote: 'Sub-millimeter geodesic distance and azimuth on WGS84 reference ellipsoid (elevation relief excluded).',
      sourceRef: 'WGS84; Vincenty (1975) Survey Review 23(176)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Zenith and horizon-limb geometric distance & vacuum light travel time from a ground
   * site (altitude surfaceAlt_m) up to an Earth-orbiting shell (orbitalRadius_m).
   */
  function orbitalLinkGeometry(surfaceAlt_m = 0, orbitalRadius_m = 26560000) {
    assertFinite(surfaceAlt_m, 'surfaceAlt_m');
    assertPositiveOrRadius(orbitalRadius_m, rMean + surfaceAlt_m);
    const rSite = rMean + surfaceAlt_m;
    const zenithRange_m = orbitalRadius_m - rSite;
    const limbSlantRange_m = Math.sqrt(Math.max(0, orbitalRadius_m * orbitalRadius_m - rSite * rSite));
    const maxHorizonAngleDeg = radToDeg(Math.acos(Math.min(1, rSite / orbitalRadius_m)));

    return createScienceResult({
      value: {
        orbitalRadius_m,
        surfaceAlt_m,
        zenithRange_m,
        zenithLight_s: zenithRange_m / c,
        limbSlantRange_m,
        limbLight_s: limbSlantRange_m / c,
        maxHorizonAngleDeg,
      },
      unit: 's',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 3,
      model: 'geo-earth-to-orbit-link',
      validRange: 'Circular spherical Earth R_mean below orbitalRadius_m',
      approximationNote: 'Geometric line-of-sight range from ground station to orbital altitude (omits ionospheric delay & Shapiro term).',
      sourceRef: 'WGS84 / IUGG mean radius; SI 2019 c',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function assertPositiveOrRadius(val, minVal) {
    assertFinite(val, 'orbitalRadius_m');
    if (val <= minVal) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `orbitalRadius_m (${val} m) must exceed site radius (${minVal} m)`,
        { field: 'orbitalRadius_m', value: val, min: minVal },
      );
    }
  }
  function gpsDriftRadius(netDrift_usPerDay, days = 1) {
    assertFinite(netDrift_usPerDay, 'netDrift_usPerDay');
    assertNonNegative(days, 'days');
    const totalError_s = netDrift_usPerDay * 1e-6 * days;
    const radius_m = Math.abs(totalError_s) * c;
    return createScienceResult({
      value: { radius_m, totalError_s },
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gps-uncorrected-range-drift',
      validRange: 'Illustrative single-range c*dt drift accumulation',
      approximationNote: 'Converts accumulated clock offset directly via c*dt; actual 3D receiver error also depends on satellite geometry (PDOP).',
      sourceRef: 'Ashby (2003), Living Reviews in Relativity 6, 1',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    haversineDistance,
    ellipsoidalDistanceVincenty,
    chordDistanceThroughEarth,
    greatCircleAzimuth,
    interpolateGreatCircle,
    earthRotationSpeedAtLat,
    lightPathComparison,
    gpsDriftRadius,
    orbitalLinkGeometry,
  });
}
