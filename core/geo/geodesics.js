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

const VALID_HEIGHT_REFS = new Set(['msl-approx', 'ellipsoidal']);

export function createGeodesicsModule(constants, deps = {}) {
  const c = constants.c.value;
  const rMean = constants.R_earth_mean.value;
  const rEq = constants.R_earth_eq.value;
  const omega = constants.omega_earth.value;
  const fiberFrac = constants.fiber_speed_fraction.value;
  const Wgs84InvF = 298.257223563;
  const Wgs84F = 1 / Wgs84InvF;
  const Wgs84B = rEq * (1 - Wgs84F);
  const Wgs84E2 = Wgs84F * (2 - Wgs84F);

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

  /**
   * Format decimal degrees into { deg, min, sec, hemi, formatted } with sign/hemisphere normalization.
   */
  function decimalToDms(decimalDeg, isLat = true) {
    const limit = isLat ? 90 : 180;
    assertRange(decimalDeg, -limit, limit, isLat ? 'lat' : 'lon', isLat ? 'INVALID_LATITUDE' : 'INVALID_LONGITUDE');
    const hemi = isLat ? (decimalDeg >= 0 ? 'N' : 'S') : (decimalDeg >= 0 ? 'E' : 'W');
    const absVal = Math.abs(decimalDeg);
    let deg = Math.floor(absVal + 1e-12);
    const remMin = Math.max(0, (absVal - deg) * 60);
    let min = Math.floor(remMin + 1e-11);
    let sec = Math.max(0, (remMin - min) * 60);
    if (sec >= 59.9999) {
      sec = 0;
      min += 1;
      if (min >= 60) {
        min = 0;
        deg += 1;
      }
    }
    const formatted = `${deg}° ${String(min).padStart(2, '0')}′ ${sec.toFixed(2).padStart(5, '0')}″ ${hemi}`;
    return { deg, min, sec, hemi, formatted };
  }

  /**
   * Convert DMS components { deg, min, sec, hemi } -> signed decimal degrees with strict range validation.
   */
  function dmsToDecimal({ deg = 0, min = 0, sec = 0, hemi = 'N' } = {}, isLat = true) {
    assertFinite(deg, 'deg');
    assertFinite(min, 'min');
    assertFinite(sec, 'sec');
    if (deg < 0 || min < 0 || min >= 60 || sec < 0 || sec >= 60) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'DMS components require deg >= 0 and 0 <= min, sec < 60', {
        field: 'dms',
        value: { deg, min, sec, hemi },
      });
    }
    const h = String(hemi || '').trim().toUpperCase();
    const validHemi = isLat ? new Set(['N', 'S']) : new Set(['E', 'W']);
    if (!validHemi.has(h)) {
      throw new PhysicsValidationError('INVALID_VALUE', `Invalid hemisphere "${h}"`, { field: 'hemi', value: h });
    }
    const sign = h === 'S' || h === 'W' ? -1 : 1;
    const dec = sign * (deg + min / 60 + sec / 3600);
    const limit = isLat ? 90 : 180;
    assertRange(dec, -limit, limit, isLat ? 'lat' : 'lon', isLat ? 'INVALID_LATITUDE' : 'INVALID_LONGITUDE');
    return dec;
  }

  /**
   * WGS84 Geodetic (phi, lambda, h) <-> Geocentric (psi, lambda, r) & 3D ECEF Cartesian (X, Y, Z),
   * including meridional rho(phi), prime-vertical nu(phi), Gauss mean radius, and oblate spin speed.
   */
  function geodeticToGeocentricAndEcef({ lat = 0, lon = 0, height_m = 0, surfaceRef = 'msl-approx' } = {}) {
    assertPoint({ lat, lon }, 'point');
    assertFinite(height_m, 'height_m');
    if (height_m < -12000 || height_m > 100000000) {
      throw new PhysicsValidationError('OUT_OF_RANGE', `height_m (${height_m} m) outside terrestrial/orbital bound`, {
        field: 'height_m',
        value: height_m,
      });
    }
    const refMode = VALID_HEIGHT_REFS.has(surfaceRef) ? surfaceRef : 'msl-approx';
    const phi = degToRad(lat);
    const lam = degToRad(lon);
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const sinL = Math.sin(lam);
    const cosL = Math.cos(lam);
    const denom = Math.sqrt(Math.max(1e-12, 1 - Wgs84E2 * sinP * sinP));
    const nu_m = rEq / denom;
    const rho_m = (rEq * (1 - Wgs84E2)) / (denom * denom * denom);
    const gaussRadius_m = Math.sqrt(rho_m * nu_m);
    const parallelRadius_m = (nu_m + height_m) * Math.max(0, cosP);

    const x_m = (nu_m + height_m) * cosP * cosL;
    const y_m = (nu_m + height_m) * cosP * sinL;
    const z_m = (nu_m * (1 - Wgs84E2) + height_m) * sinP;
    const pHoriz_m = Math.hypot(x_m, y_m);
    const geocentricRadius_m = Math.hypot(pHoriz_m, z_m);
    const geocentricLatDeg = radToDeg(Math.atan2(z_m, pHoriz_m));
    const geodeticMinusGeocentricDeg = lat - geocentricLatDeg;
    const geodeticMinusGeocentricArcmin = geodeticMinusGeocentricDeg * 60;
    const oblateSpinSpeed_ms = omega * parallelRadius_m;
    const centrifugalAccel_ms2 = omega * omega * parallelRadius_m;

    return createScienceResult({
      value: {
        latDeg: lat,
        lonDeg: lon,
        height_m,
        surfaceRef: refMode,
        latDms: decimalToDms(lat, true),
        lonDms: decimalToDms(lon, false),
        geocentricLatDeg,
        geodeticMinusGeocentricDeg,
        geodeticMinusGeocentricArcmin,
        geocentricRadius_m,
        ellipsoidSurfaceRadius_m: Math.hypot(nu_m * cosP, nu_m * (1 - Wgs84E2) * sinP),
        primeVerticalRadius_m: nu_m,
        meridionalRadius_m: rho_m,
        gaussRadius_m,
        x_m,
        y_m,
        z_m,
        oblateSpinSpeed_ms,
        centrifugalAccel_ms2,
        wgs84SemiMajor_m: rEq,
        wgs84SemiMinor_m: Wgs84B,
        wgs84InvFlattening: Wgs84InvF,
        wgs84Flattening: Wgs84F,
        wgs84EccentricitySq: Wgs84E2,
        heightCaveat: refMode === 'msl-approx'
          ? 'Gazetteer / MSL orthometric height H treated as ellipsoidal height h (EGM2008 geoid undulation N up to +/-106 m not loaded offline).'
          : 'Treats height_m strictly as WGS84 ellipsoidal height h above the reference biaxial ellipsoid.',
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'geo-wgs84-ecef-geodetic-geocentric',
      validRange: 'WGS84 reference ellipsoid: lat in [-90, 90], lon in [-180, 180], height in [-12 km, 100,000 km]',
      approximationNote: 'Closed-form WGS84 ellipsoidal normal, geocentric spherical reduction, and ECEF XYZ; orthometric MSL vs ellipsoidal undulation N disclosed.',
      sourceRef: 'NIMA TR8350.2 (WGS84); Hofmann-Wellenhof & Moritz Physical Geodesy',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Iterative Bowring / Fukushima inverse transform from 3D ECEF (X, Y, Z) -> WGS84 (lat, lon, h).
   */
  function ecefToGeodetic({ x_m = rEq, y_m = 0, z_m = 0 } = {}) {
    assertFinite(x_m, 'x_m');
    assertFinite(y_m, 'y_m');
    assertFinite(z_m, 'z_m');
    if (Math.hypot(x_m, y_m, z_m) < 1) {
      throw new PhysicsValidationError('OUT_OF_RANGE', 'ECEF magnitude too close to Earth center (< 1 m)', {
        field: 'ecef',
        value: { x_m, y_m, z_m },
      });
    }
    const p = Math.hypot(x_m, y_m);
    const lonDeg = radToDeg(Math.atan2(y_m, x_m));
    const ep2 = (rEq * rEq - Wgs84B * Wgs84B) / (Wgs84B * Wgs84B);
    if (p < 1e-11) {
      const latDeg = z_m >= 0 ? 90 : -90;
      const height_m = Math.abs(z_m) - Wgs84B;
      return createScienceResult({
        value: { latDeg, lonDeg: 0, height_m, iterations: 0 },
        unit: 'deg',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        scientificLevel: 2,
        model: 'geo-wgs84-ecef-to-geodetic',
        validRange: 'Global non-singular ECEF XYZ exterior/surface region',
        approximationNote: 'Polar branch at p < 1e-11 m.',
        sourceRef: 'NIMA TR8350.2 (WGS84); Bowring (1985)',
        representation: REPRESENTATIONS.GEOMETRIC,
      });
    }
    const theta = Math.atan2(z_m * rEq, p * Wgs84B);
    let phi = Math.atan2(z_m + ep2 * Wgs84B * Math.sin(theta) ** 3, p - Wgs84E2 * rEq * Math.cos(theta) ** 3);
    let iter = 0;
    for (let i = 0; i < 8; i += 1) {
      iter += 1;
      const sinP = Math.sin(phi);
      const nu = rEq / Math.sqrt(1 - Wgs84E2 * sinP * sinP);
      const nextPhi = Math.atan2(z_m + Wgs84E2 * nu * sinP, p);
      if (Math.abs(nextPhi - phi) < 1e-13) {
        phi = nextPhi;
        break;
      }
      phi = nextPhi;
    }
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const nu = rEq / Math.sqrt(1 - Wgs84E2 * sinP * sinP);
    const height_m = Math.abs(cosP) > 1e-8 ? p / cosP - nu : Math.abs(z_m) - nu * (1 - Wgs84E2);
    return createScienceResult({
      value: {
        latDeg: radToDeg(phi),
        lonDeg,
        height_m,
        iterations: iter,
      },
      unit: 'deg',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'geo-wgs84-ecef-to-geodetic',
      validRange: 'WGS84 ECEF -> Geodetic inverse converged to < 1e-13 rad',
      approximationNote: 'Converged Hirvonen/Bowring fixed-point iteration on WGS84 biaxial ellipsoid.',
      sourceRef: 'NIMA TR8350.2 (WGS84); Bowring (1985)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Full 3D Spatial Comparison between Point A and Point B:
   *  - WGS84 surface ellipsoid geodesic (Vincenty + fallback status)
   *  - Mean-sphere Haversine comparison
   *  - Exact 3D Euclidean ECEF chord ||r_B - r_A|| (using site lat, lon, elevation_m)
   *  - Wrapped dLon, dLat, dHeight, chord midpoint depth, and light/fiber latencies
   */
  function compareLocations3D(aPoint, bPoint, { surfaceRef = 'msl-approx', fiberSpeedFraction = fiberFrac } = {}) {
    assertPoint(aPoint, 'a');
    assertPoint(bPoint, 'b');
    const hA = Number.isFinite(Number(aPoint.elevation_m)) ? Number(aPoint.elevation_m) : 0;
    const hB = Number.isFinite(Number(bPoint.elevation_m)) ? Number(bPoint.elevation_m) : 0;

    const vinc = ellipsoidalDistanceVincenty(aPoint, bPoint);
    const ecefA = geodeticToGeocentricAndEcef({ lat: aPoint.lat, lon: aPoint.lon, height_m: hA, surfaceRef }).value;
    const ecefB = geodeticToGeocentricAndEcef({ lat: bPoint.lat, lon: bPoint.lon, height_m: hB, surfaceRef }).value;

    const dx = ecefB.x_m - ecefA.x_m;
    const dy = ecefB.y_m - ecefA.y_m;
    const dz = ecefB.z_m - ecefA.z_m;
    const euclidean3D_m = Math.hypot(dx, dy, dz);

    const midX = 0.5 * (ecefA.x_m + ecefB.x_m);
    const midY = 0.5 * (ecefA.y_m + ecefB.y_m);
    const midZ = 0.5 * (ecefA.z_m + ecefB.z_m);
    const midR = Math.hypot(midX, midY, midZ);
    let midpointDepthBelowEllipsoid_m = 0;
    if (midR > 1) {
      const midGeo = ecefToGeodetic({ x_m: midX, y_m: midY, z_m: midZ }).value;
      midpointDepthBelowEllipsoid_m = Math.max(0, -midGeo.height_m);
    } else {
      midpointDepthBelowEllipsoid_m = 0.5 * (ecefA.ellipsoidSurfaceRadius_m + ecefB.ellipsoidSurfaceRadius_m);
    }

    const rA = ecefA.geocentricRadius_m;
    const rB = ecefB.geocentricRadius_m;
    const dot = ecefA.x_m * ecefB.x_m + ecefA.y_m * ecefB.y_m + ecefA.z_m * ecefB.z_m;
    const cosAng = rA > 0 && rB > 0 ? Math.max(-1, Math.min(1, dot / (rA * rB))) : 1;
    const geocentricAngleDeg = radToDeg(Math.acos(cosAng));

    let deltaLonDeg = bPoint.lon - aPoint.lon;
    while (deltaLonDeg > 180) deltaLonDeg -= 360;
    while (deltaLonDeg <= -180) deltaLonDeg += 360;

    return createScienceResult({
      value: {
        surfaceGeodesic_m: vinc.value.distance_m,
        sphericalHaversine_m: vinc.value.sphericalHaversine_m,
        ellipsoidDelta_m: vinc.value.ellipsoidDelta_m,
        ellipsoidDeltaPct: vinc.value.ellipsoidDeltaPct,
        forwardAzimuthDeg: vinc.value.forwardAzimuthDeg,
        reverseAzimuthDeg: vinc.value.reverseAzimuthDeg,
        usedSphericalFallback: vinc.value.usedSphericalFallback,
        euclidean3D_m,
        surfaceMinus3D_m: vinc.value.distance_m - euclidean3D_m,
        midpointDepthBelowEllipsoid_m,
        geocentricAngleDeg,
        deltaLatDeg: bPoint.lat - aPoint.lat,
        deltaLonDeg,
        deltaHeight_m: hB - hA,
        geodesicLight_s: vinc.value.distance_m / c,
        geodesicFiber_s: vinc.value.distance_m / (fiberSpeedFraction * c),
        euclidean3DLight_s: euclidean3D_m / c,
        ecefA,
        ecefB,
      },
      unit: 'm',
      tier: vinc.value.usedSphericalFallback ? ACCURACY_TIERS.WEAK_FIELD_APPROX : ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: vinc.value.usedSphericalFallback ? 3 : 2,
      model: 'geo-wgs84-3d-comparison',
      validRange: 'Global WGS84 ellipsoid surface geodesic vs 3D ECEF straight-line Euclidean distance',
      approximationNote: 'Ellipsoidal surface path ignores topographic elevation relief; 3D straight-line chord traverses Earth interior; site heights use MSL-as-ellipsoidal unless EGM undulation is supplied.',
      sourceRef: 'NIMA TR8350.2 (WGS84); Vincenty (1975); Bowring (1985)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Compute Subsolar Point (lat, lon) & Solar Zenith/Elevation state for any UTC Unix timestamp
   * or split UTC epoch using the app's offline planetary Ephemeris + IAU Frame transforms.
   */
  function solarSubsolarPoint({ unixMs = null, utcEpoch = null, siteLat = null, siteLon = null } = {}, runtimeDeps = deps) {
    const timeMod = runtimeDeps?.time;
    const framesMod = runtimeDeps?.frames;
    const ephMod = runtimeDeps?.ephemeris;
    if (!timeMod || !framesMod || !ephMod) {
      throw new PhysicsValidationError(
        'MISSING_DEPENDENCY',
        'solarSubsolarPoint requires engine { time, frames, ephemeris } modules',
        { field: 'deps' },
      );
    }
    const utcRes = utcEpoch && typeof utcEpoch === 'object' && 'year' in utcEpoch
      ? timeMod.convertFromUtc(utcEpoch)
      : timeMod.convertFromUnixMs(unixMs === null || unixMs === undefined ? 946728000000 : unixMs);

    const tdbSplit = { jdInt: utcRes.value.tdb.jdInt, dayFrac: utcRes.value.tdb.dayFrac };
    const utcSplit = { jdInt: utcRes.value.utc.jdInt, dayFrac: utcRes.value.utc.dayFrac };
    const states = ephMod.getAllStatesAtEpoch(tdbSplit, { frameOrigin: 'helio' });
    const earth = states?.value?.bodies?.earth;
    if (!earth?.rVec) {
      throw new PhysicsValidationError('MISSING_EPHEMERIS', 'Earth heliocentric state unavailable for subsolar computation');
    }
    const sunFromEarthEcl = [-earth.rVec[0], -earth.rVec[1], -earth.rVec[2]];
    const sunEq = framesMod.eclipticToEquatorialVec(sunFromEarthEcl);
    const raRad = Math.atan2(sunEq[1], sunEq[0]);
    const decRad = Math.atan2(sunEq[2], Math.hypot(sunEq[0], sunEq[1]));
    const eraRad = framesMod.earthRotationAngleFromUT1(utcSplit);

    let subsolarLonDeg = radToDeg(raRad - eraRad);
    while (subsolarLonDeg > 180) subsolarLonDeg -= 360;
    while (subsolarLonDeg <= -180) subsolarLonDeg += 360;
    const subsolarLatDeg = radToDeg(decRad);

    let siteSolarElevDeg = null;
    if (siteLat !== null && siteLon !== null) {
      assertPoint({ lat: siteLat, lon: siteLon }, 'site');
      const pS = degToRad(siteLat);
      const p0 = degToRad(subsolarLatDeg);
      const dL = degToRad(siteLon - subsolarLonDeg);
      const cosZ = Math.max(-1, Math.min(1, Math.sin(pS) * Math.sin(p0) + Math.cos(pS) * Math.cos(p0) * Math.cos(dL)));
      siteSolarElevDeg = 90 - radToDeg(Math.acos(cosZ));
    }

    return createScienceResult({
      value: {
        subsolarLatDeg,
        subsolarLonDeg,
        solarDeclinationDeg: subsolarLatDeg,
        solarRaHours: ((radToDeg(raRad) % 360 + 360) % 360) / 15,
        utcIso: utcRes.value.utc.iso,
        utcJd: utcRes.value.utc.jd,
        siteSolarElevDeg,
        siteIsDay: siteSolarElevDeg !== null ? siteSolarElevDeg > 0 : null,
      },
      unit: 'deg',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'geo-solar-subsolar-terminator',
      validRange: 'Astronomical day/night terminator via J2000 Earth ephemeris + IAU ERA',
      approximationNote: 'Geometric center-of-Sun terminator (omits ~0.83 deg atmospheric refraction/solar disk radius twilight shift, ~20 arcsec aberration, and UT1-UTC < 0.9 s).',
      sourceRef: 'Standish J2000 Elements / IAU 2006 ERA / IAU 1976 Obliquity',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  // NASA/NIMA EGM96 fully normalized Stokes spherical harmonics (degrees 2-4 from egm96_to360.ascii)
  // minus WGS84 normal gravity reference zonal terms (J2_ref, J4_ref from NIMA TR8350.2 Eq. 4-1).
  const EGM96_R_M = 6378136.3;
  const Wgs84Ep = Math.sqrt(rEq * rEq - Wgs84B * Wgs84B) / Wgs84B;
  const Wgs84Q0 = 0.5 * ((1 + 3 / (Wgs84Ep * Wgs84Ep)) * Math.atan(Wgs84Ep) - 3 / Wgs84Ep);
  const Wgs84M = (omega * omega * rEq * rEq * Wgs84B) / (constants?.GM_earth?.value ?? 398600441800000);
  const Wgs84J2 = (Wgs84E2 / 3) * (1 - (2 / 15) * ((Wgs84M * Wgs84Ep) / Wgs84Q0));
  const Wgs84J4 = ((-3 * Wgs84E2 * Wgs84E2) / 35) * (1 - 2 + (10 * Wgs84J2) / Wgs84E2);
  const C20_REF = -Wgs84J2 / Math.sqrt(5);
  const C40_REF = -Wgs84J4 / 3;
  const EGM96_DEG4_TERMS = [
    [2, 0, -0.484165371736e-3 - C20_REF, 0],
    [2, 1, -0.186987635955e-9, 0.119528012031e-8],
    [2, 2, 0.243914352398e-5, -0.140016683654e-5],
    [3, 0, 0.957254173792e-6, 0],
    [3, 1, 0.202998882184e-5, 0.248513158716e-6],
    [3, 2, 0.904627768605e-6, -0.619025944205e-6],
    [3, 3, 0.721072657057e-6, 0.141435626958e-5],
    [4, 0, 0.539873863789e-6 - C40_REF, 0],
    [4, 1, -0.536321616971e-6, -0.473440265853e-6],
    [4, 2, 0.350346369045e-6, 0.665471465524e-6],
    [4, 3, 0.990865584841e-7, -0.303744950346e-6],
    [4, 4, -0.192453004841e-6, -0.317997500583e-6],
  ];

  function evalNormalizedLegendre4(phiRad) {
    const s = Math.sin(phiRad);
    const c = Math.cos(phiRad);
    const P = [
      [1, 0, 0, 0, 0],
      [Math.sqrt(3) * s, Math.sqrt(3) * c, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ];
    for (let n = 2; n <= 4; n += 1) {
      P[n][n] = Math.sqrt((2 * n + 1) / (2 * n)) * c * P[n - 1][n - 1];
      P[n][n - 1] = Math.sqrt(2 * n + 1) * s * P[n - 1][n - 1];
      for (let m = 0; m <= n - 2; m += 1) {
        const a1 = Math.sqrt(((2 * n + 1) * (2 * n - 1)) / ((n - m) * (n + m)));
        const a2 = Math.sqrt(((2 * n + 1) * (n + m - 1) * (n - m - 1)) / ((2 * n - 3) * (n + m) * (n - m)));
        P[n][m] = a1 * s * P[n - 1][m] - a2 * P[n - 2][m];
      }
    }
    return P;
  }

  /**
   * Estimate long-wavelength geoid undulation N = h_WGS84 - H_orthometric using
   * NASA/NIMA EGM96 fully normalized Stokes harmonics up to degree/order 4 (~5000 km scale).
   */
  function estimateGeoidUndulation({ lat = 0, lon = 0 } = {}) {
    assertPoint({ lat, lon }, 'point');
    const phiRad = degToRad(lat);
    const lamRad = degToRad(lon);
    const P = evalNormalizedLegendre4(phiRad);
    let harmonicSum = 0;
    for (let k = 0; k < EGM96_DEG4_TERMS.length; k += 1) {
      const [n, m, dC, S] = EGM96_DEG4_TERMS[k];
      harmonicSum += (dC * Math.cos(m * lamRad) + S * Math.sin(m * lamRad)) * P[n][m];
    }
    const undulation_m = EGM96_R_M * harmonicSum;

    return createScienceResult({
      value: {
        latDeg: lat,
        lonDeg: lon,
        undulation_m,
        maxDegree: 4,
        modelResolutionLabel: 'Long-wavelength n<=4 (~5,000 km)',
      },
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 3,
      model: 'geo-egm96-deg4-undulation',
      validRange: 'Global (-90..90 deg lat, -180..180 deg lon); captures continent/ocean dipole (~60-75% amplitude) only',
      approximationNote: 'Long-wavelength spherical harmonic degree 2-4 truncation of NASA/NIMA EGM96 (omits short-wavelength crustal anomalies of degrees 5-2190, +/-15 to 45 m residual).',
      sourceRef: 'NASA/NIMA EGM96 (egm96_to360.ascii n<=4); NIMA TR8350.2 WGS84 Normal Field',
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
    decimalToDms,
    dmsToDecimal,
    geodeticToGeocentricAndEcef,
    ecefToGeodetic,
    compareLocations3D,
    solarSubsolarPoint,
    estimateGeoidUndulation,
  });
}
