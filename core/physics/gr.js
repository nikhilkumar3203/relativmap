/**
 * General Relativity & Earth-geoid clock physics engine module (pure, DOM-free).
 * Enforces cancellation-free differential algebra (rationalized 1 - sqrt(1 - x)
 * and W0 geopotential differences) so Earth-scale effects remain accurate in Float64.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import {
  assertFinite,
  assertNonNegative,
  assertPositive,
  assertRange,
  PhysicsValidationError,
} from '../errors.js';

export function createGrModule(constants) {
  const c = constants.c.value;
  const c2 = c * c;
  const c3 = c2 * c;
  const c4 = c2 * c2;
  const c5 = c3 * c2;
  const G = constants.G.value;
  const pcM = constants.pc.value;
  const g0 = constants.g0.value;
  const muEarth = constants.GM_earth.value;
  const rEarthEq = constants.R_earth_eq.value;
  const rEarthMean = constants.R_earth_mean.value;
  const omegaEarth = constants.omega_earth.value;
  const W0 = constants.W0_geoid.value;
  const muSun = constants.GM_sun.value;
  const rSun = constants.R_sun.value;
  const auM = constants.AU.value;
  const dayS = constants.day_s.value;
  const julianYearS = constants.julian_year_s.value;
  const arcsecPerRad = constants.arcsec_per_rad.value;

  /**
   * Cancellation-free calculation of 1 - sqrt(1 - x) for 0 <= x < 1.
   * Algebraically identical to x / (1 + sqrt(1 - x)).
   */
  function rationalizedOneMinusSqrtOneMinusX(x) {
    assertRange(x, 0, 1 - Number.EPSILON, 'x', 'OUT_OF_RANGE');
    return x / (1 + Math.sqrt(1 - x));
  }

  function assertOutsideHorizon(radius_m, rs_m) {
    assertPositive(rs_m, 'schwarzschildRadius_m');
    assertPositive(radius_m, 'radius_m');
    if (radius_m <= rs_m) {
      throw new PhysicsValidationError(
        'INSIDE_OR_AT_HORIZON',
        `Static clock radius (${radius_m} m) must be strictly greater than Schwarzschild radius (${rs_m} m)`,
        { field: 'radius_m', value: radius_m, constraint: `> ${rs_m}` },
      );
    }
  }

  function schwarzschildRadius(mass_kg) {
    assertPositive(mass_kg, 'mass_kg');
    const rs_m = (2 * G * mass_kg) / c2;
    return createScienceResult({
      value: rs_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-radius',
      validRange: 'Static, non-rotating, uncharged spherical mass',
      approximationNote: 'Exact Schwarzschild coordinate radius r_s = 2GM/c^2.',
      sourceRef: 'CODATA 2022 (NIST)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function schwarzschildRadiusFromGM(mu_m3s2) {
    assertPositive(mu_m3s2, 'mu_m3s2');
    const rs_m = (2 * mu_m3s2) / c2;
    return createScienceResult({
      value: rs_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-radius-gm',
      validRange: 'Static, non-rotating, uncharged spherical mass',
      approximationNote: 'Uses GM directly to avoid separate uncertainty in G and M.',
      sourceRef: 'WGS84 / IAU 2015 Resolution B3',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function photonSphereRadius(rs_m) {
    assertPositive(rs_m, 'rs_m');
    return createScienceResult({
      value: 1.5 * rs_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-photon-sphere',
      validRange: 'Static non-rotating black hole (a = 0)',
      approximationNote: 'Unstable circular null geodesic radius at 1.5 * r_s.',
      sourceRef: 'Schwarzschild metric (1916)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function iscoRadius(rs_m) {
    assertPositive(rs_m, 'rs_m');
    return createScienceResult({
      value: 3 * rs_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-isco',
      validRange: 'Static non-rotating black hole (a = 0)',
      approximationNote: 'Innermost stable circular orbit for massive test particles.',
      sourceRef: 'Schwarzschild metric (1916)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  function shadowCriticalImpactParameter(rs_m) {
    assertPositive(rs_m, 'rs_m');
    return createScienceResult({
      value: 1.5 * Math.sqrt(3) * rs_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-shadow-radius',
      validRange: 'Observer at infinity, static non-rotating black hole',
      approximationNote: 'Apparent shadow radius b_crit = (3*sqrt(3)/2)*r_s (~2.598*r_s), larger than r_s due to lensing.',
      sourceRef: 'EHT Collaboration (2019, 2022)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  function schwarzschildClockRate(radius_m, rs_m) {
    assertOutsideHorizon(radius_m, rs_m);
    const x = rs_m / radius_m;
    const dtauOverDt = Math.sqrt(1 - x);
    const oneMinusDtauOverDt = rationalizedOneMinusSqrtOneMinusX(x);
    return createScienceResult({
      value: {
        dtauOverDt,
        timeDilationFactor: 1 / dtauOverDt,
        oneMinusDtauOverDt,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-clock-rate',
      validRange: 'r > r_s, static hovering observer vs observer at infinity',
      approximationNote: 'Uses rationalized x/(1+sqrt(1-x)) for oneMinusDtauOverDt to prevent Float64 cancellation.',
      sourceRef: 'Schwarzschild metric (1916)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function schwarzschildRedshift(radius_m, rs_m) {
    assertOutsideHorizon(radius_m, rs_m);
    const x = rs_m / radius_m;
    const root = Math.sqrt(1 - x);
    // Exact rewrite of (1 / sqrt(1 - x)) - 1 avoiding cancellation for small x
    const z = x / (root * (1 + root));
    return createScienceResult({
      value: z,
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-redshift',
      validRange: 'r > r_s, photon emitted statically and received at infinity',
      approximationNote: 'Uses cancellation-free x / (sqrt(1-x) * (1 + sqrt(1-x))).',
      sourceRef: 'Schwarzschild metric (1916)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  function gravitationalPotentialDiff(r1_m, r2_m, mu_m3s2 = muEarth) {
    assertPositive(r1_m, 'r1_m');
    assertPositive(r2_m, 'r2_m');
    assertPositive(mu_m3s2, 'mu_m3s2');
    // Positive result means clock at r2 runs faster than clock at r1 (when r2 > r1)
    const dPhi_m2s2 = mu_m3s2 * (1 / r1_m - 1 / r2_m);
    const fractionalShift = dPhi_m2s2 / c2;
    return createScienceResult({
      value: { dPhi_m2s2, fractionalShift },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-weak-field-potential-diff',
      validRange: '|Phi|/c^2 << 1, non-rotating spherical body',
      approximationNote: 'First-order weak-field redshift (Phi(r2) - Phi(r1))/c^2 computed directly without subtracting near-1 values.',
      sourceRef: 'WGS84 / Vessot et al. (1980)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function weakFieldHeightClockShift(deltaH_m, g_ms2 = g0) {
    assertFinite(deltaH_m, 'deltaH_m');
    assertPositive(g_ms2, 'g_ms2');
    if (Math.abs(deltaH_m) > 5e5) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `deltaH_m exceeds constant-g weak-field envelope (|deltaH_m| <= 500000 m, received ${deltaH_m})`,
        { field: 'deltaH_m', value: deltaH_m, constraint: '[-500000, 500000]' },
      );
    }
    const fractionalShift = (g_ms2 * deltaH_m) / c2;
    return createScienceResult({
      value: {
        fractionalShift,
        nsPerDay: fractionalShift * dayS * 1e9,
        nsPerYear: fractionalShift * julianYearS * 1e9,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-weak-field-gh-c2',
      validRange: '|deltaH| << R_earth (constant local g approximation)',
      approximationNote: 'Neglects radial drop-off in g and local geoid/terrain anomalies; valid for laboratory heights up to Everest.',
      sourceRef: 'Chou et al. (2010); Bothwell et al. (2022)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function orbitalClockBreakdown({
    orbitalRadius_m,
    orbitalSpeed_ms,
    referencePotential_m2s2 = W0,
    mu_m3s2 = muEarth,
    referenceLabel = 'IAG 2015 rotating geoid W0',
  }) {
    assertPositive(orbitalRadius_m, 'orbitalRadius_m');
    assertPositive(orbitalSpeed_ms, 'orbitalSpeed_ms');
    assertPositive(referencePotential_m2s2, 'referencePotential_m2s2');
    assertPositive(mu_m3s2, 'mu_m3s2');

    // Note: positive referencePotential_m2s2 = -Phi_ref (geodetic positive-down convention for W0)
    const grFractional = (referencePotential_m2s2 - mu_m3s2 / orbitalRadius_m) / c2;
    const srFractional = -(orbitalSpeed_ms * orbitalSpeed_ms) / (2 * c2);
    const netFractional = grFractional + srFractional;

    return createScienceResult({
      value: {
        grFractional,
        srFractional,
        netFractional,
        grUsPerDay: grFractional * dayS * 1e6,
        srUsPerDay: srFractional * dayS * 1e6,
        netUsPerDay: netFractional * dayS * 1e6,
        uncorrectedDriftMPerDay: netFractional * dayS * c,
      },
      unit: 'us/day',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-sr-orbital-clock-weak-field',
      validRange: '|Phi|/c^2 << 1 and v << c circular orbit',
      approximationNote: `Compares circular orbit against ${referenceLabel}; omits orbital eccentricity and J2 harmonic terms.`,
      sourceRef: 'Ashby (2003), Living Reviews in Relativity 6, 1; IAG 2015 W0',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function gpsClockComparison(orbitalRadius_m = constants.gps_orbit_radius_m.value) {
    assertPositive(orbitalRadius_m, 'orbitalRadius_m');
    const vCircular_ms = Math.sqrt(muEarth / orbitalRadius_m);
    const breakdown = orbitalClockBreakdown({
      orbitalRadius_m,
      orbitalSpeed_ms: vCircular_ms,
      referencePotential_m2s2: W0,
      mu_m3s2: muEarth,
      referenceLabel: 'IAG 2015 rotating geoid W0',
    });
    const factoryOffset = constants.gps_factory_offset.value;
    const factoryCompensatedUsPerDay = -factoryOffset * dayS * 1e6;
    return createScienceResult({
      value: {
        ...breakdown.value,
        orbitalSpeed_ms: vCircular_ms,
        factoryOffset,
        factoryCompensatedUsPerDay,
        factoryAdjustedFreq_hz: constants.gps_nominal_freq_hz.value * (1 + factoryOffset),
      },
      unit: 'us/day',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-sr-gps-geoid-w0',
      validRange: 'Nominal circular GPS orbit (r ~ 26,560 km) vs rotating Earth geoid W0',
      approximationNote: 'W0 already embeds Earth rotational centrifugal term; do not subtract v_eq^2/(2c^2) a second time.',
      sourceRef: 'Ashby (2003), Living Reviews in Relativity 6, 1; IS-GPS-200',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Idealized single equatorial lap Hafele-Keating estimate (sign & order-of-magnitude model).
   * Explicitly distinct from the multi-leg 1971 commercial flight paths.
   */
  function hafeleKeatingIdealized({ altitude_m = 10000, airspeed_ms = 250, direction = 'east' } = {}) {
    assertPositive(altitude_m, 'altitude_m');
    assertPositive(airspeed_ms, 'airspeed_ms');
    if (direction !== 'east' && direction !== 'west' && direction !== 'polar') {
      throw new PhysicsValidationError(
        'INVALID_DIRECTION',
        `direction must be 'east', 'west', or 'polar' (received ${String(direction)})`,
        { field: 'direction', value: direction, constraint: 'east|west|polar' },
      );
    }
    const rFlight = rEarthEq + altitude_m;
    const lapTime_s = (2 * Math.PI * rFlight) / airspeed_ms;
    const vEq = omegaEarth * rEarthEq;
    const grFrac = (muEarth / rEarthEq - muEarth / rFlight) / c2;
    let srFrac;
    if (direction === 'polar') {
      // Flying perpendicular to Earth's spin eliminates the +/- 2*vEq*airspeed Sagnac cross-term vs rotating W0 geoid
      srFrac = -(airspeed_ms * airspeed_ms) / (2 * c2);
    } else {
      const vInertial = direction === 'east' ? vEq + airspeed_ms : vEq - airspeed_ms;
      srFrac = -(vInertial * vInertial - vEq * vEq) / (2 * c2);
    }
    const netFrac = grFrac + srFrac;

    return createScienceResult({
      value: {
        lapTime_s,
        grNs: grFrac * lapTime_s * 1e9,
        srNs: srFrac * lapTime_s * 1e9,
        netNs: netFrac * lapTime_s * 1e9,
      },
      unit: 'ns',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-sr-hafele-keating-idealized-equatorial',
      validRange: 'Single constant-altitude circular lap (east, west, or meridian polar track)',
      approximationNote:
        direction === 'polar'
          ? 'Polar track perpendicular to Earth spin removes Sagnac cross-term relative to rotating geoid W0.'
          : 'Idealized equatorial path; real 1971 Hafele-Keating flights followed multi-leg mid-latitude commercial routes.',
      sourceRef: 'Hafele & Keating (1972), Science 177, 166–170',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function solarLightDeflection(impactParameter_m = rSun, mu_m3s2 = muSun) {
    assertPositive(impactParameter_m, 'impactParameter_m');
    assertPositive(mu_m3s2, 'mu_m3s2');
    const deflection_rad = (4 * mu_m3s2) / (c2 * impactParameter_m);
    const deflection_arcsec = deflection_rad * arcsecPerRad;
    return createScienceResult({
      value: {
        deflection_rad,
        deflection_arcsec,
        newtonian_arcsec: deflection_arcsec / 2,
      },
      unit: 'arcsec',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-weak-field-light-deflection',
      validRange: 'b >> r_s (grazing solar limb and wider)',
      approximationNote: 'First-order GR deflection 4GM/(c^2*b); twice naive Newtonian corpuscular value.',
      sourceRef: 'IAU 2015 Resolution B3; Dyson/Eddington/Davidson (1919)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  function mercuryPrecessionRate(
    semiMajorAxis_m = constants.mercury_semi_major_axis_m.value,
    eccentricity = constants.mercury_eccentricity.value,
    orbitalPeriod_s = constants.mercury_period_s.value,
    mu_m3s2 = muSun,
  ) {
    assertPositive(semiMajorAxis_m, 'semiMajorAxis_m');
    assertRange(eccentricity, 0, 1 - 1e-12, 'eccentricity');
    assertPositive(orbitalPeriod_s, 'orbitalPeriod_s');
    assertPositive(mu_m3s2, 'mu_m3s2');

    const radPerOrbit = (6 * Math.PI * mu_m3s2) / (c2 * semiMajorAxis_m * (1 - eccentricity * eccentricity));
    const orbitsPerCentury = (100 * julianYearS) / orbitalPeriod_s;
    const arcsecPerCentury = radPerOrbit * orbitsPerCentury * arcsecPerRad;

    return createScienceResult({
      value: { radPerOrbit, arcsecPerCentury, orbitsPerCentury },
      unit: 'arcsec/century',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-perihelion-precession-1pn',
      validRange: 'r_s << a(1 - e^2), test particle orbiting spherical mass',
      approximationNote: 'Leading post-Newtonian anomalous advance; omits Newtonian planetary perturbations.',
      sourceRef: 'Einstein (1915); NASA Planetary Fact Sheet',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function shapiroDelay(r1_m, r2_m, impactParameter_m, mu_m3s2 = muSun) {
    assertPositive(r1_m, 'r1_m');
    assertPositive(r2_m, 'r2_m');
    assertPositive(impactParameter_m, 'impactParameter_m');
    assertPositive(mu_m3s2, 'mu_m3s2');
    const oneWay_s = ((2 * mu_m3s2) / c3) * Math.log((4 * r1_m * r2_m) / (impactParameter_m * impactParameter_m));
    return createScienceResult({
      value: { oneWay_s, roundTrip_s: 2 * oneWay_s },
      unit: 's',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-shapiro-delay-superior-conjunction',
      validRange: 'b << r1, r2 and b >> r_s (signal grazing past central mass)',
      approximationNote: 'Logarithmic weak-field superior-conjunction approximation (omits +1 coordinate-gauge constant term).',
      sourceRef: 'Shapiro (1964); IAU 2015 Resolution B3',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function flammEmbeddingZ(radius_m, rs_m) {
    assertPositive(rs_m, 'rs_m');
    assertFinite(radius_m, 'radius_m');
    if (radius_m < rs_m) {
      throw new PhysicsValidationError(
        'INSIDE_HORIZON',
        `Flamm spatial embedding requires radius_m >= r_s (received ${radius_m})`,
        { field: 'radius_m', value: radius_m, constraint: `>= ${rs_m}` },
      );
    }
    const z_m = 2 * Math.sqrt(rs_m * (radius_m - rs_m));
    return createScienceResult({
      value: z_m,
      unit: 'm',
      tier: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
      model: 'gr-flamm-paraboloid-embedding',
      validRange: 'r >= r_s (equatorial constant-t spatial slice only)',
      approximationNote: 'Spatial curvature embedding diagram — NOT a physical gravity funnel pulling masses downward.',
      sourceRef: 'Flamm (1916); Schwarzschild spatial slice',
      representation: REPRESENTATIONS.GEOMETRIC,
      exaggerationFactor: 1,
    });
  }

  /**
   * Exact analytical Kerr rotating black hole radii (Boyer-Lindquist equatorial coordinates).
   * Dimensionless spin chi = a / r_g in [0, 0.998] (Thorne spin limit ~ 0.998).
   */
  function kerrBlackHoleProfile(mu_m3s2, spinChi = 0) {
    assertPositive(mu_m3s2, 'mu_m3s2');
    assertRange(spinChi, 0, 0.998, 'spinChi', 'OUT_OF_RANGE');

    const rg_m = mu_m3s2 / c2;
    const rs_m = 2 * rg_m;
    const rPlusFactor = 1 + Math.sqrt(1 - spinChi * spinChi);
    const z1 = 1 + Math.cbrt(1 - spinChi * spinChi) * (Math.cbrt(1 + spinChi) + Math.cbrt(1 - spinChi));
    const z2 = Math.sqrt(3 * spinChi * spinChi + z1 * z1);
    const rootTerm = Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
    const progradeIscoFactor = 3 + z2 - rootTerm;
    const retrogradeIscoFactor = 3 + z2 + rootTerm;

    const rPlus_m = rPlusFactor * rg_m;
    const progradeIsco_m = progradeIscoFactor * rg_m;
    const retrogradeIsco_m = retrogradeIscoFactor * rg_m;
    const progradePhotonFactor = 2 * (1 + Math.cos((2 / 3) * Math.acos(-spinChi)));
    const retrogradePhotonFactor = 2 * (1 + Math.cos((2 / 3) * Math.acos(spinChi)));
    const progradePhoton_m = progradePhotonFactor * rg_m;
    const retrogradePhoton_m = retrogradePhotonFactor * rg_m;
    const horizonOmega_rads = (spinChi * c) / (2 * rPlus_m);

    return createScienceResult({
      value: {
        rg_m,
        rs_m,
        spinChi,
        rPlusFactor,
        rPlus_m,
        ergosphereEq_m: rs_m,
        progradePhotonFactor,
        progradePhoton_m,
        retrogradePhotonFactor,
        retrogradePhoton_m,
        progradeIscoFactor,
        progradeIsco_m,
        retrogradeIscoFactor,
        retrogradeIsco_m,
        horizonOmega_rads,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-kerr-analytical-equatorial',
      validRange: '0 <= spinChi <= 0.998 (stationary Kerr metric, zero charge)',
      approximationNote: 'Exact Boyer-Lindquist outer horizon r_+, equatorial ergosphere (2*GM/c^2), photon orbits, and Bardeen-Press-Teukolsky ISCO.',
      sourceRef: 'Kerr (1963); Bardeen, Press & Teukolsky (1972) ApJ 178, 347',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Equatorial Boyer-Lindquist frame-dragging angular velocity omega(r) = -g_{t,phi} / g_{phi,phi}
   * experienced by a Zero Angular Momentum Observer (ZAMO).
   * Factored form omega(r) = 2*a_*c / [rg*(r~^3 + a_*^2*r~ + 2*a_*^2)] matches horizonOmega at r_+.
   */
  function kerrFrameDraggingAtRadius(mu_m3s2, spinChi = 0, radius_m) {
    assertPositive(mu_m3s2, 'mu_m3s2');
    assertRange(spinChi, 0, 0.998, 'spinChi', 'OUT_OF_RANGE');
    assertPositive(radius_m, 'radius_m');

    const rg_m = mu_m3s2 / c2;
    const rs_m = 2 * rg_m;
    const rPlus_m = (1 + Math.sqrt(1 - spinChi * spinChi)) * rg_m;
    if (radius_m < rPlus_m) {
      throw new PhysicsValidationError(
        'INSIDE_EVENT_HORIZON',
        `radius_m must be >= Kerr horizon r_+ (${rPlus_m.toExponential(4)} m)`,
        { field: 'radius_m', value: radius_m, min: rPlus_m },
      );
    }

    const rTilde = radius_m / rg_m;
    const a2 = spinChi * spinChi;
    const denomFactor = rTilde * rTilde * rTilde + a2 * rTilde + 2 * a2;
    const omegaZamo_rads = (2 * spinChi * c) / (rg_m * denomFactor);
    const sqrtGPhiPhi_m = rg_m * Math.sqrt(rTilde * rTilde + a2 + (2 * a2) / rTilde);
    const zamoTangentialOverC = (omegaZamo_rads * sqrtGPhiPhi_m) / c;
    const insideErgosphere = spinChi > 0 && radius_m < rs_m;

    return createScienceResult({
      value: {
        radius_m,
        rg_m,
        rs_m,
        rPlus_m,
        spinChi,
        omegaZamo_rads,
        zamoTangentialOverC,
        insideErgosphere,
      },
      unit: 'rad/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-kerr-equatorial-zamo-frame-drag',
      validRange: 'Equatorial plane (theta = pi/2), radius_m >= r_+, 0 <= spinChi <= 0.998',
      approximationNote: 'Exact coordinate ZAMO angular speed omega(r) = -g_{t,phi}/g_{phi,phi}; equals c*chi/(2*r_+) at horizon r_+.',
      sourceRef: 'Bardeen, Press & Teukolsky (1972) ApJ 178, 347',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Latitude- and heading-weighted multi-leg Hafele-Keating path integral relative to rotating W0 geoid.
   * Each leg: { label?, altitude_m, airspeed_ms, latitude_deg, heading_deg, duration_s }.
   */
  function hafeleKeatingMultiLeg(legs) {
    if (!Array.isArray(legs) || legs.length === 0) {
      throw new PhysicsValidationError('EMPTY_LEGS', 'hafeleKeatingMultiLeg requires at least one flight leg', { field: 'legs' });
    }
    let totalDuration_s = 0;
    let totalGrNs = 0;
    let totalSrNs = 0;
    const breakdown = [];

    for (let i = 0; i < legs.length; i += 1) {
      const leg = legs[i] ?? {};
      const altitude_m = leg.altitude_m ?? 0;
      const airspeed_ms = leg.airspeed_ms ?? 0;
      const latitude_deg = leg.latitude_deg ?? 0;
      const heading_deg = leg.heading_deg ?? 90;
      const duration_s = leg.duration_s;
      assertNonNegative(altitude_m, `legs[${i}].altitude_m`);
      assertNonNegative(airspeed_ms, `legs[${i}].airspeed_ms`);
      assertRange(latitude_deg, -90, 90, `legs[${i}].latitude_deg`);
      assertFinite(heading_deg, `legs[${i}].heading_deg`);
      assertPositive(duration_s, `legs[${i}].duration_s`);

      const latRad = (latitude_deg * Math.PI) / 180;
      const headRad = (heading_deg * Math.PI) / 180;
      const rFlight = rEarthEq + altitude_m;
      const vSurfaceRot = omegaEarth * rEarthEq * Math.cos(latRad);
      const vEastGround = airspeed_ms * Math.sin(headRad);
      const grFrac = (muEarth / rEarthEq - muEarth / rFlight) / c2;
      const srFrac = -(2 * vSurfaceRot * vEastGround + airspeed_ms * airspeed_ms) / (2 * c2);
      const grNs = grFrac * duration_s * 1e9;
      const srNs = srFrac * duration_s * 1e9;
      const netNs = grNs + srNs;

      totalDuration_s += duration_s;
      totalGrNs += grNs;
      totalSrNs += srNs;
      breakdown.push({
        label: typeof leg.label === 'string' && leg.label ? leg.label : `Leg ${i + 1}`,
        altitude_m,
        airspeed_ms,
        latitude_deg,
        heading_deg,
        duration_s,
        grNs,
        srNs,
        netNs,
      });
    }

    return createScienceResult({
      value: {
        totalDuration_s,
        grNs: totalGrNs,
        srNs: totalSrNs,
        netNs: totalGrNs + totalSrNs,
        legs: breakdown,
      },
      unit: 'ns',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      model: 'gr-sr-hafele-keating-multileg',
      validRange: 'Low-altitude subsonic/supersonic legs referenced to rotating WGS84/IAG W0 geoid',
      approximationNote: 'Integrates inverse-square GR height gain and latitude-weighted Earth-spin Sagnac cross-term cos(lat)*sin(heading) per leg.',
      sourceRef: 'Hafele & Keating (1972), Science 177, 166–170',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Connects classical orbital & escape speeds cleanly to Schwarzschild compactness:
   * (v_esc / c)^2 === 2*GM / (c^2 * r) === r_s / r, so d_tau/dt_inf = sqrt(1 - (v_esc/c)^2).
   */
  function orbitalAndEscapeProfile(radius_m, mu_m3s2 = muEarth) {
    assertPositive(radius_m, 'radius_m');
    assertPositive(mu_m3s2, 'mu_m3s2');

    const rs_m = (2 * mu_m3s2) / c2;
    if (radius_m <= rs_m) {
      throw new PhysicsValidationError(
        'INSIDE_EVENT_HORIZON',
        `radius_m must exceed Schwarzschild horizon r_s (${rs_m.toExponential(4)} m)`,
        { field: 'radius_m', value: radius_m, min: rs_m },
      );
    }

    const escapeSpeed_ms = Math.sqrt((2 * mu_m3s2) / radius_m);
    const circularSpeed_ms = Math.sqrt(mu_m3s2 / radius_m);
    const orbitalPeriod_s = (2 * Math.PI * radius_m) / circularSpeed_ms;
    const compactnessRatio = rs_m / radius_m;
    const fractionalStaticSlowdown = rationalizedOneMinusSqrtOneMinusX(compactnessRatio);

    return createScienceResult({
      value: {
        radius_m,
        mu_m3s2,
        rs_m,
        escapeSpeed_ms,
        circularSpeed_ms,
        orbitalPeriod_s,
        compactnessRatio,
        fractionalStaticSlowdown,
        dtauOverDtInf: Math.sqrt(1 - compactnessRatio),
      },
      unit: 'm/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-escape-compactness-bridge',
      validRange: 'Spherically symmetric static mass outside r > r_s',
      approximationNote: 'Newtonian v_esc = sqrt(2GM/r) matches exact Schwarzschild compactness r_s/r = (v_esc/c)^2; free-fall circular orbit speed is Newtonian coordinate speed in weak fields.',
      sourceRef: 'Schwarzschild (1916); WGS84 / IAU 2015',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Radial tidal stretching acceleration across height bodyHeight_m at coordinate radius r.
   * Exact along Schwarzschild radial free-fall geodesics in Fermi normal coordinates: |a_tidal| = 2*GM*h / r^3.
   */
  function tidalAccelerationAtRadius(mu_m3s2, radius_m, bodyHeight_m = 2.0, spagThreshold_ms2 = 10 * g0) {
    assertPositive(mu_m3s2, 'mu_m3s2');
    assertPositive(radius_m, 'radius_m');
    assertPositive(bodyHeight_m, 'bodyHeight_m');
    assertPositive(spagThreshold_ms2, 'spagThreshold_ms2');

    const rs_m = (2 * mu_m3s2) / c2;
    const accelDiff_ms2 = (2 * mu_m3s2 * bodyHeight_m) / (radius_m * radius_m * radius_m);
    const accelDiff_g = accelDiff_ms2 / g0;
    const horizonTidal_ms2 = (2 * mu_m3s2 * bodyHeight_m) / (rs_m * rs_m * rs_m);
    const spaghettificationRadius_m = Math.cbrt((2 * mu_m3s2 * bodyHeight_m) / spagThreshold_ms2);

    return createScienceResult({
      value: {
        accelDiff_ms2,
        accelDiff_g,
        horizonTidal_ms2,
        horizonTidal_g: horizonTidal_ms2 / g0,
        spaghettificationRadius_m,
        spaghettificationRatioToRs: spaghettificationRadius_m / rs_m,
        spaghettifiesOutsideHorizon: spaghettificationRadius_m > rs_m,
      },
      unit: 'm/s^2',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      model: 'gr-schwarzschild-radial-tidal-tensor',
      validRange: 'Free-falling frame outside r = 0, point/spherical mass',
      approximationNote: 'Radial tidal eigenvalue (2*GM/r^3)*h; spaghettification cutoff uses 10g across bodyHeight_m.',
      sourceRef: 'Schwarzschild geodesic deviation tensor',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Unified weak-field clock comparison between two altitudes above a planetary body.
   * Switches seamlessly from local constant-g (|alt| <= 50 km) to inverse-square potential diff
   * above 50 km so Atlas and Gravity always share consistent physical scaling.
   */
  function evaluateHeightClockDelta({
    altA_m = 0,
    altB_m = 0,
    bodyRadius_m = rEarthMean,
    mu_m3s2 = muEarth,
    g_ms2 = g0,
  } = {}) {
    assertFinite(altA_m, 'altA_m');
    assertFinite(altB_m, 'altB_m');
    assertPositive(bodyRadius_m, 'bodyRadius_m');
    assertPositive(mu_m3s2, 'mu_m3s2');
    assertPositive(g_ms2, 'g_ms2');
    const rA = bodyRadius_m + altA_m;
    const rB = bodyRadius_m + altB_m;
    if (rA <= 0 || rB <= 0) {
      throw new PhysicsValidationError('INVALID_ALTITUDE', 'Body radius + altitude must remain > 0', {
        field: 'alt_m',
        value: Math.min(altA_m, altB_m),
      });
    }

    const deltaH_m = altB_m - altA_m;
    if (Math.abs(deltaH_m) <= 50000 && Math.abs(altA_m) <= 50000 && Math.abs(altB_m) <= 50000) {
      const res = weakFieldHeightClockShift(deltaH_m, g_ms2);
      return createScienceResult({
        value: {
          deltaH_m,
          fractionalShift: res.value.fractionalShift,
          nsPerDay: res.value.nsPerDay,
          nsPerYear: res.value.nsPerYear,
          usPerDay: res.value.nsPerDay / 1000,
          usedInverseSquare: false,
        },
        unit: 'ns/day',
        tier: res.tier,
        model: res.model,
        validRange: res.validRange,
        approximationNote: res.approximationNote,
        sourceRef: res.sourceRef,
        representation: res.representation,
      });
    }

    const pot = gravitationalPotentialDiff(rA, rB, mu_m3s2);
    const fractionalShift = pot.value.fractionalShift;
    return createScienceResult({
      value: {
        deltaH_m,
        fractionalShift,
        nsPerDay: fractionalShift * dayS * 1e9,
        nsPerYear: fractionalShift * julianYearS * 1e9,
        usPerDay: fractionalShift * dayS * 1e6,
        usedInverseSquare: true,
      },
      unit: 'ns/day',
      tier: pot.tier,
      model: pot.model,
      validRange: '|h| > 50 km weak-field inverse-square GM*(1/rA - 1/rB)/c^2',
      approximationNote: 'Accounts for radial fall-off of Earth gravity g(r) above 50 km altitude.',
      sourceRef: 'WGS84 / Vessot et al. (1980)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Canonical coplanar circular Earth-Sun-Mars geometry & Shapiro conjunction delay.
   * Shared by Transit interactive Ping lab and 1080x1920 PNG card export.
   */
  function marsConjunctionState({ phaseDeg = 175, marsOrbitAU = 1.524 } = {}) {
    assertRange(phaseDeg, 0, 180, 'phaseDeg', 'OUT_OF_RANGE');
    assertPositive(marsOrbitAU, 'marsOrbitAU');

    const rE = auM;
    const rM = marsOrbitAU * auM;
    const phi = (phaseDeg * Math.PI) / 180;
    const dx = rM * Math.cos(phi) - rE;
    const dy = rM * Math.sin(phi);
    const dist_m = Math.hypot(dx, dy);
    const tProj = -(rE * dx) / (dist_m * dist_m);
    const b_m = Math.abs(rE * dy) / dist_m;
    const passesSolarSide = tProj > 0 && tProj < 1;
    const blackout = passesSolarSide && b_m <= 1.05 * rSun;
    const lightOneWay_s = dist_m / c;
    const lightRoundTrip_s = 2 * lightOneWay_s;

    let shapiroRoundTrip_s = null;
    if (passesSolarSide && b_m > rSun) {
      shapiroRoundTrip_s = shapiroDelay(rE, rM, b_m).value.roundTrip_s;
    }

    return createScienceResult({
      value: {
        phaseDeg,
        dist_m,
        dist_AU: dist_m / auM,
        b_m,
        bOverRsun: b_m / rSun,
        passesSolarSide,
        blackout,
        lightOneWay_s,
        lightRoundTrip_s,
        shapiroRoundTrip_s,
      },
      unit: 's',
      tier: passesSolarSide && b_m > rSun ? ACCURACY_TIERS.WEAK_FIELD_APPROX : ACCURACY_TIERS.EXACT_MODEL,
      model: passesSolarSide && b_m > rSun ? 'gr-shapiro-mars-conjunction' : 'sr-vacuum-light-time',
      validRange: '0 <= phaseDeg <= 180 circular coplanar Mars orbit (1.524 AU)',
      approximationNote: 'Coplanar circular Earth (1 AU) and Mars (1.524 AU) orbits; blackout triggers when ray impact b <= 1.05 R_sun.',
      sourceRef: 'Shapiro (1964) PRL 13, 789 / Viking & Cassini Tests',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * WGS84 Somigliana normal gravity across latitude (and height free-air scaling) on the rotating geoid.
   * Uses official WGS84 parameters (gamma_e, gamma_p, k, e^2) and returns vertical lapse per 100 m.
   */
  function somiglianaGravity(latDeg = 0, height_m = 0) {
    assertRange(latDeg, -90, 90, 'latDeg', 'INVALID_LATITUDE');
    assertFinite(height_m, 'height_m');
    if (height_m < -12000 || height_m > 50000) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `height_m for Somigliana free-air model must sit in [-12000, 50000] m (received ${height_m})`,
        { field: 'height_m', value: height_m, constraint: '[-12000, 50000]' },
      );
    }

    const gammaE = 9.7803253359;
    const k = 0.00193185265241;
    const e2 = 0.00669437999014;
    const s = Math.sin((latDeg * Math.PI) / 180);
    const s2 = s * s;
    const gamma0_ms2 = (gammaE * (1 + k * s2)) / Math.sqrt(1 - e2 * s2);
    const freeAirFactor = 1 - (2 * height_m) / rEarthEq;
    const localG_ms2 = gamma0_ms2 * freeAirFactor;
    const clockSensitivityPer100m_nsDay = ((localG_ms2 * 100) / c2) * dayS * 1e9;

    return createScienceResult({
      value: {
        latDeg,
        height_m,
        gamma0_ms2,
        localG_ms2,
        clockSensitivityPer100m_nsDay,
      },
      unit: 'm/s^2',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'gr-wgs84-somigliana-gravity',
      validRange: '-90 <= latDeg <= 90, -12,000 <= height_m <= 50,000 m on WGS84 ellipsoid',
      approximationNote: 'Somigliana surface normal gravity + standard linear free-air gradient -2g/R_eq*h; omits local crustal gravity anomalies.',
      sourceRef: 'WGS84 / Somigliana (1929) / NIMA TR8350.2',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Exact static Schwarzschild proper radial distance integral between rInner_m >= r_s
   * and rOuter_m >= rInner_m along a constant-t equatorial slice:
   *   Delta_ell = integral(dr / sqrt(1 - r_s/r))
   * Uses rationalized algebraic excess formula to prevent Float64 cancellation when r >> r_s.
   */
  function schwarzschildProperRadialDistance({ rInner_m, rOuter_m, rs_m }) {
    assertPositive(rs_m, 'rs_m');
    assertPositive(rInner_m, 'rInner_m');
    assertPositive(rOuter_m, 'rOuter_m');
    if (rInner_m < rs_m) {
      throw new PhysicsValidationError(
        'INSIDE_EVENT_HORIZON',
        `rInner_m (${rInner_m} m) must be >= Schwarzschild radius r_s (${rs_m} m)`,
        { field: 'rInner_m', value: rInner_m, min: rs_m },
      );
    }
    if (rOuter_m < rInner_m) {
      throw new PhysicsValidationError(
        'OUT_OF_RANGE',
        `rOuter_m (${rOuter_m} m) must be >= rInner_m (${rInner_m} m)`,
        { field: 'rOuter_m', value: rOuter_m, min: rInner_m },
      );
    }

    const coordDelta_m = rOuter_m - rInner_m;
    const xIn = rs_m / rInner_m;
    const xOut = rs_m / rOuter_m;
    const sqIn = Math.sqrt(Math.max(0, 1 - xIn));
    const sqOut = Math.sqrt(Math.max(0, 1 - xOut));
    const algTerm = (1 / (1 + sqIn) - 1 / (1 + sqOut));
    const logTerm = Math.log((Math.sqrt(rOuter_m) + Math.sqrt(Math.max(0, rOuter_m - rs_m))) / (Math.sqrt(rInner_m) + Math.sqrt(Math.max(0, rInner_m - rs_m))));
    const spatialExcess_m = rs_m * (algTerm + logTerm);
    const properDistance_m = coordDelta_m + spatialExcess_m;
    const stretchRatio = coordDelta_m > 0 ? properDistance_m / coordDelta_m : 1 / sqOut;

    return createScienceResult({
      value: {
        rInner_m,
        rOuter_m,
        rs_m,
        coordDelta_m,
        properDistance_m,
        spatialExcess_m,
        stretchRatio,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'gr-schwarzschild-proper-radial',
      validRange: 'rOuter_m >= rInner_m >= r_s (static Schwarzschild constant-t slice)',
      approximationNote: 'Closed-form proper spatial distance integral dr / sqrt(1 - r_s/r); diverges logarithmically from coordinate (rOuter - rInner) near r_s.',
      sourceRef: 'Schwarzschild (1916); Misner, Thorne & Wheeler Ch. 23',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Leading-order Peters & Mathews (1963) circular compact-binary gravitational-wave
   * quadrupole radiation estimator: chirp mass, orbital/GW frequencies, strain h0 at D,
   * quadrupole luminosity L_gw, and circular merger coalescence time tau_merge.
   */
  function gravitationalWaveBinaryQuadrupole({
    m1Solar = 36,
    m2Solar = 29,
    separation_m = null,
    separationOverRsTot = 3.0,
    distanceMpc = 410,
  } = {}) {
    assertPositive(m1Solar, 'm1Solar');
    assertPositive(m2Solar, 'm2Solar');
    assertPositive(distanceMpc, 'distanceMpc');

    const totalMassSolar = m1Solar + m2Solar;
    const gm1 = m1Solar * muSun;
    const gm2 = m2Solar * muSun;
    const gmTot = gm1 + gm2;
    const rsTot_m = (2 * gmTot) / c2;

    let a_m;
    if (separation_m !== null && separation_m !== undefined) {
      assertPositive(separation_m, 'separation_m');
      a_m = separation_m;
    } else {
      assertPositive(separationOverRsTot, 'separationOverRsTot');
      a_m = separationOverRsTot * rsTot_m;
    }

    if (a_m < rsTot_m) {
      throw new PhysicsValidationError(
        'INSIDE_EVENT_HORIZON',
        `Binary separation (${a_m.toExponential(3)} m) must exceed combined r_s (${rsTot_m.toExponential(3)} m)`,
        { field: 'separation_m', value: a_m, min: rsTot_m },
      );
    }

    const chirpMassSolar = Math.pow(m1Solar * m2Solar, 0.6) / Math.pow(totalMassSolar, 0.2);
    const gmChirp = chirpMassSolar * muSun;
    const orbitalFreq_hz = Math.sqrt(gmTot / (a_m * a_m * a_m)) / (2 * Math.PI);
    const gwFreq_hz = 2 * orbitalFreq_hz;
    const distance_m = distanceMpc * 1e6 * pcM;

    const strainAmplitude =
      (4 * Math.pow(gmChirp, 5 / 3) * Math.pow(Math.PI * gwFreq_hz, 2 / 3)) / (c4 * distance_m);
    const luminosity_W =
      (32 / 5) * ((gm1 * gm1 * gm2 * gm2 * gmTot) / (G * c5 * Math.pow(a_m, 5)));
    const orbitalSpeed_ms = Math.sqrt(gmTot / a_m);
    const vOverC = orbitalSpeed_ms / c;
    const coalescenceTime_s = (5 * c5 * Math.pow(a_m, 4)) / (256 * gm1 * gm2 * gmTot);

    return createScienceResult({
      value: {
        m1Solar,
        m2Solar,
        totalMassSolar,
        chirpMassSolar,
        rsTot_m,
        separation_m: a_m,
        separationOverRsTot: a_m / rsTot_m,
        distanceMpc,
        orbitalFreq_hz,
        gwFreq_hz,
        strainAmplitude,
        luminosity_W,
        orbitalSpeed_ms,
        vOverC,
        coalescenceTime_s,
        isStrongFieldRegime: a_m <= 6 * rsTot_m,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'gr-gw-quadrupole-circular-binary',
      validRange: 'Circular Newtonian-orbit quadrupole approximation (strong-field inspiral & ringdown deviate near ISCO a ~ 3*r_s)',
      approximationNote: 'Leading Peters-Mathews (1963) circular quadrupole radiation h0 = 4*(G*Mc)^(5/3)*(pi*f_gw)^(2/3)/(c^4*D); omits eccentricity, inclination cos(i), and numerical-relativity merger corrections.',
      sourceRef: 'Peters & Mathews (1963) Phys. Rev. 131, 435; Abbott et al. (2016) PRL 116, 061102',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    schwarzschildRadius,
    schwarzschildRadiusFromGM,
    photonSphereRadius,
    iscoRadius,
    shadowCriticalImpactParameter,
    schwarzschildClockRate,
    schwarzschildRedshift,
    schwarzschildProperRadialDistance,
    gravitationalWaveBinaryQuadrupole,
    gravitationalPotentialDiff,
    weakFieldHeightClockShift,
    evaluateHeightClockDelta,
    somiglianaGravity,
    orbitalClockBreakdown,
    gpsClockComparison,
    hafeleKeatingIdealized,
    solarLightDeflection,
    mercuryPrecessionRate,
    shapiroDelay,
    marsConjunctionState,
    flammEmbeddingZ,
    kerrBlackHoleProfile,
    kerrFrameDraggingAtRadius,
    hafeleKeatingMultiLeg,
    orbitalAndEscapeProfile,
    tidalAccelerationAtRadius,
    _math: Object.freeze({
      rationalizedOneMinusSqrtOneMinusX,
    }),
  });
}
