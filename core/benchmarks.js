/**
 * Live experimental benchmark runner powering Stage 0 CLI verification
 * and Stage 1+ Verify workspace. Zero DOM or Node deps.
 */

import { deepFreeze } from './accuracy.js';

export function runAllBenchmarks(engine, benchmarksData) {
  const { constants, sr, gr, journeys, lensing, orbits, cosmology, astrophysics, time, frames, kepler, sgp4, ephemeris, nbody, timeflowAnalysis, geo, verify } = engine;
  const rEq = constants.R_earth_eq.value;
  const rMean = constants.R_earth_mean.value;
  const muEarth = constants.GM_earth.value;
  const rIss = rMean + 408000;
  const vIss = Math.sqrt(muEarth / rIss);

  const evaluators = {
    'gps-factory-offset': () => {
      const res = gr.gpsClockComparison();
      return { computed: res.value.netUsPerDay, result: res };
    },
    'iss-leo-clock': () => {
      const res = gr.orbitalClockBreakdown({
        orbitalRadius_m: rIss,
        orbitalSpeed_ms: vIss,
        referencePotential_m2s2: muEarth / rMean,
        mu_m3s2: muEarth,
        referenceLabel: 'static mean-radius Earth surface',
      });
      return { computed: res.value.netUsPerDay, result: res };
    },
    'jila-2022-1mm': () => {
      const res = gr.weakFieldHeightClockShift(0.001);
      return { computed: res.value.fractionalShift, result: res };
    },
    'nist-2010-33cm': () => {
      const res = gr.weakFieldHeightClockShift(0.33);
      return { computed: res.value.fractionalShift, result: res };
    },
    'everest-clock': () => {
      const res = gr.weakFieldHeightClockShift(8848.86);
      return { computed: res.value.nsPerDay, result: res };
    },
    'gravity-probe-a': () => {
      const res = gr.gravitationalPotentialDiff(rEq, rEq + 10224000, muEarth);
      return { computed: res.value.fractionalShift, result: res };
    },
    'eddington-1919': () => {
      const res = gr.solarLightDeflection();
      return { computed: res.value.deflection_arcsec, result: res };
    },
    'mercury-precession': () => {
      const res = gr.mercuryPrecessionRate();
      return { computed: res.value.arcsecPerCentury, result: res };
    },
    'frisch-smith-muon': () => {
      const res = sr.muonSurvival(1907, 0.994);
      return { computed: res.value.relativisticMeanRange_m, result: res };
    },
    'hafele-keating-east-idealized': () => {
      const res = gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'east' });
      return { computed: res.value.netNs, result: res };
    },
    'hafele-keating-west-idealized': () => {
      const res = gr.hafeleKeatingIdealized({ altitude_m: 10000, airspeed_ms: 250, direction: 'west' });
      return { computed: res.value.netNs, result: res };
    },
    'hk-1971-midlat-east': () => {
      const res = gr.hafeleKeatingMultiLeg([{ label: 'East 1971 approx', altitude_m: 9100, airspeed_ms: 230, latitude_deg: 38, heading_deg: 90, duration_s: 41.2 * 3600 }]);
      return { computed: res.value.netNs, result: res };
    },
    'hk-1971-midlat-west': () => {
      const res = gr.hafeleKeatingMultiLeg([{ label: 'West 1971 approx', altitude_m: 9300, airspeed_ms: 230, latitude_deg: 38, heading_deg: 270, duration_s: 48.6 * 3600 }]);
      return { computed: res.value.netNs, result: res };
    },
    'sr-velocity-add-80c': () => {
      const res = sr.velocityAddition1D(0.8, 0.8);
      return { computed: res.value.beta, result: res };
    },
    'sr-doppler-transverse-60c': () => {
      const res = sr.dopplerWavelengthShift(0.6, 532);
      return { computed: res.value.transverseWavelength_nm, result: res };
    },
    'sr-brachistochrone-proxima': () => {
      const res = journeys.brachistochroneJourney(4.2465 * constants.ly.value, constants.g0.value);
      return { computed: res.value.properTime_s / constants.julian_year_s.value, result: res };
    },
    'gr-kerr-isco-0998': () => {
      const res = gr.kerrBlackHoleProfile(constants.GM_sun.value * 1e6, 0.998);
      return { computed: res.value.progradeIscoFactor, result: res };
    },
    'gr-beloborodov-ns-14': () => {
      const rsNS = gr.schwarzschildRadiusFromGM(1.4 * constants.GM_sun.value).value;
      const res = lensing.neutronStarSurfaceVisibility(10000, rsNS);
      return { computed: res.value.visibleFraction, result: res };
    },
    'gr-orbit-1pn-ell20': () => {
      const res = orbits.integrateSchwarzschildOrbit({ ellTilde: 20, eccentricity: 0.25, orbits: 1.5, dPhi: 0.002, includeGR: true });
      return { computed: res.value.measuredShift_deg, result: res };
    },
    'astro-moon-roundtrip-echo': () => {
      const res = journeys.lightTravelTime(384400000);
      return { computed: res.value * 2, result: res };
    },
    'geo-equator-wgs84-spin': () => {
      const res = geo.earthRotationSpeedAtLat(0);
      return { computed: res.value, result: res };
    },
    'geo-wgs84-vincenty-flinders': () => {
      const flinders = { lat: -(37 + 57 / 60 + 3.7203 / 3600), lon: 144 + 25 / 60 + 29.5244 / 3600 };
      const buninyong = { lat: -(37 + 39 / 60 + 10.1561 / 3600), lon: 143 + 55 / 60 + 35.3839 / 3600 };
      const res = geo.ellipsoidalDistanceVincenty(flinders, buninyong);
      return { computed: res.value.distance_m, result: res };
    },
    'gr-wgs84-somigliana-pole': () => {
      const res = gr.somiglianaGravity(90, 0);
      return { computed: res.value.gamma0_ms2, result: res };
    },
    'sr-aberration-headlight-60c': () => {
      const res = sr.aberrationAndBeaming(90, 0.6);
      return { computed: res.value.thetaObsDeg, result: res };
    },
    'sr-three-phase-1ly-50c': () => {
      const res = journeys.threePhaseJourney({
        distance_m: constants.ly.value,
        accel_ms2: constants.g0.value,
        maxBeta: 0.5,
      });
      return { computed: res.value.properTime_s / constants.julian_year_s.value, result: res };
    },
    'gr-schwarzschild-proper-radial-2rs': () => {
      const res = gr.schwarzschildProperRadialDistance({ rInner_m: 1000, rOuter_m: 2000, rs_m: 1000 });
      return { computed: res.value.stretchRatio, result: res };
    },
    'gr-gw-quadrupole-gw150914-isco': () => {
      const res = gr.gravitationalWaveBinaryQuadrupole({
        m1Solar: 36,
        m2Solar: 29,
        separationOverRsTot: 3.0,
        distanceMpc: 410,
      });
      return { computed: res.value.gwFreq_hz, result: res };
    },
    'cosmo-eds-age': () => {
      const res = cosmology.cosmicAgeAndHorizons(0, cosmology.getPreset('einstein-de-sitter'));
      return { computed: res.value.presentAge_Gyr, result: res };
    },
    'cosmo-planck18-age': () => {
      const res = cosmology.cosmicAgeAndHorizons(0, cosmology.getPreset('planck-2018'));
      return { computed: res.value.presentAge_Gyr, result: res };
    },
    'cosmo-planck18-comoving-z1': () => {
      const res = cosmology.cosmologicalDistances(1.0, cosmology.getPreset('planck-2018'));
      return { computed: res.value.comovingDistance_Mpc, result: res };
    },
    'cosmo-etherington-duality-open': () => {
      const res = cosmology.cosmologicalDistances(2.5, cosmology.getPreset('open-matter'));
      return { computed: res.value.etheringtonRatio, result: res };
    },
    'cosmo-planck18-particle-horizon': () => {
      const res = cosmology.cosmicAgeAndHorizons(0, cosmology.getPreset('planck-2018'));
      return { computed: res.value.properParticleHorizon_Gly, result: res };
    },
    'cosmo-planck18-event-horizon': () => {
      const res = cosmology.cosmicAgeAndHorizons(0, cosmology.getPreset('planck-2018'));
      return { computed: res.value.properEventHorizon_Gly, result: res };
    },
    'cosmo-flrw-lensing-einstein-ring': () => {
      const res = cosmology.cosmologicalEinsteinLens(0.5, 2.0, {
        lensSolarMass: 1e12,
        rawParams: cosmology.getPreset('planck-2018'),
      });
      return { computed: res.value.thetaE_arcsec, result: res };
    },
    'astro-solar-stefan-boltzmann': () => {
      const res = astrophysics.stefanBoltzmannLuminosity({ radius_solar: 1, teff_K: 5772 });
      return { computed: res.value.luminosity_solar, result: res };
    },
    'astro-sirius-distance-modulus': () => {
      const res = astrophysics.magnitudeDistanceModulus({ distance_pc: 2.637, absMag: 1.43 });
      return { computed: res.value.appMag, result: res };
    },
    'astro-solar-log-g': () => {
      const res = astrophysics.stellarSurfaceGravityAndDensity({ mass_solar: 1, radius_solar: 1 });
      return { computed: res.value.logG_cgs, result: res };
    },
    'astro-kepler-1au-year': () => {
      const res = astrophysics.keplerianExoplanetMetrics({
        starMass_solar: 1.0,
        starRadius_solar: 1.0,
        starTeff_K: 5772,
        semiMajorAxis_au: 1.0,
      });
      return { computed: res.value.period_days, result: res };
    },
    'astro-earth-teq-albedo30': () => {
      const res = astrophysics.keplerianExoplanetMetrics({
        starMass_solar: 1.0,
        starRadius_solar: 1.0,
        starTeff_K: 5772,
        semiMajorAxis_au: 1.0,
        bondAlbedo: 0.3,
      });
      return { computed: res.value.teq_K, result: res };
    },
    'astro-h-alpha-photon-ev': () => {
      const res = astrophysics.photonMessengerEnergy({ wavelength_m: 656.28e-9 });
      return { computed: res.value.energy_eV, result: res };
    },
    'tf-j2000-julian-date': () => {
      const res = time.convertFromUtc({ year: 2000, month: 1, day: 1, hour: 12, minute: 0, second: 0 });
      return { computed: res.value.utc.jd, result: res };
    },
    'tf-tt-minus-utc-2025': () => {
      const res = time.convertFromUtc({ year: 2025, month: 6, day: 15, hour: 12, minute: 0, second: 0 });
      return { computed: res.value.tt.ttMinusUtcOrUt1_s, result: res };
    },
    'tf-tdb-tt-quadrature-shift': () => {
      const split = time.calendarToSplitJD({ year: 2000, month: 4, day: 3, hour: 12, minute: 0, second: 0 });
      const res = time.convertFromUtc({ year: 2000, month: 4, day: 3, hour: 12, minute: 0, second: 0 });
      return { computed: res.value.tdb.tdbMinusTt_s * 1000, result: res };
    },
    'tf-mercury-perihelion-speed': () => {
      const res = kepler.elementsToState({
        semiMajorAxis_m: constants.mercury_semi_major_axis_m.value,
        eccentricity: constants.mercury_eccentricity.value,
        inclination_deg: 7.005,
        raan_deg: 48.331,
        argPeriapsis_deg: 29.124,
        meanAnomaly_deg: 0,
        mu_m3s2: constants.GM_sun.value,
      });
      return { computed: res.value.speed_kms, result: res };
    },
    'tf-oumuamua-hyperbolic-vinf': () => {
      const res = kepler.elementsToState({
        semiMajorAxis_m: -1.2798 * constants.AU.value,
        eccentricity: 1.20113,
        inclination_deg: 122.74,
        raan_deg: 24.599,
        argPeriapsis_deg: 241.7,
        meanAnomaly_deg: 10,
        mu_m3s2: constants.GM_sun.value,
      });
      return { computed: res.value.hyperbolicExcessSpeed_ms / 1000, result: res };
    },
    'tf-obliquity-norm-identity': () => {
      const res = frames.eclipticToEquatorial({ rVec: [constants.AU.value, 0.25 * constants.AU.value, -0.1 * constants.AU.value] });
      const normAU = Math.hypot(...res.value.rVec) / constants.AU.value;
      return { computed: normAU, result: res };
    },
    'tf-2020-great-conjunction': () => {
      const ep = time.calendarToSplitJD({ year: 2020, month: 12, day: 21, hour: 18, minute: 20 });
      const res = ephemeris.evaluateRelativeGeometry('jupiter', 'saturn', ep, { observerId: 'earth' });
      return { computed: res.value.angularSep_deg, result: res };
    },
    'tf-2024-total-eclipse-align': () => {
      const ep = time.calendarToSplitJD({ year: 2024, month: 4, day: 8, hour: 18, minute: 17 });
      const res = ephemeris.evaluateRelativeGeometry('moon', 'sun', ep, { observerId: 'earth' });
      return { computed: res.value.angularSep_deg, result: res };
    },
    'tf-voyager1-2025-distance': () => {
      const ep = time.calendarToSplitJD({ year: 2025, month: 1, day: 1, hour: 0 });
      const res = ephemeris.getAllStatesAtEpoch(ep);
      return { computed: res.value.bodies['voyager-1'].heliocentricDist_AU, result: res };
    },
    'tf-sgp4-vallado-00005-x': () => {
      const rec = sgp4.parseTle(
        '1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753',
        '2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667',
      );
      const res = sgp4.propagate(rec, 0);
      return { computed: res.value.rVecTeme_m[0] / 1000, result: res };
    },
    'tf-nbody-yoshida4-energy': () => {
      const sim = nbody.createSimulationFromPreset('inner-solar-1pn', 2460676.5, { integrator: 'yoshida4', dt_s: 43200, include1PN: false });
      nbody.stepSimulation(sim, 1000 * 86400, { maxSubsteps: 10000 });
      const res = nbody.getSnapshot(sim);
      return { computed: res.value.energyDriftRel, result: res };
    },
    'tf-nbody-1pn-mercury-precession': () => {
      const muSun = constants.GM_sun.value;
      const initM = kepler.elementsToState({
        semiMajorAxis_m: constants.mercury_semi_major_axis_m.value,
        eccentricity: constants.mercury_eccentricity.value,
        inclination_deg: 0, raan_deg: 0, argPeriapsis_deg: 0, meanAnomaly_deg: 0, mu_m3s2: muSun,
      }).value;
      const makeSim = (pn) => nbody.createSimulation({
        bodies: [
          { id: 'sun', name: 'Sun', kind: 'star', gm_m3s2: muSun, rVec: [0, 0, 0], vVec: [0, 0, 0] },
          { id: 'mercury', name: 'Mercury', kind: 'planet', gm_m3s2: 2.2e13, rVec: initM.rVec, vVec: initM.vVec },
        ],
        integrator: 'yoshida4', dt_s: 10800, include1PN: pn, centerBarycenter: true, centralIndex: 0,
      });
      const sN = makeSim(false);
      const sP = makeSim(true);
      const years = 10;
      nbody.stepSimulation(sN, years * constants.julian_year_s.value, { maxSubsteps: 50000 });
      nbody.stepSimulation(sP, years * constants.julian_year_s.value, { maxSubsteps: 50000 });
      const snapN = nbody.getSnapshot(sN);
      const snapP = nbody.getSnapshot(sP);
      const elN = kepler.stateToElements({ rVec: snapN.value.bodies.mercury.rVec, vVec: snapN.value.bodies.mercury.vVec, mu_m3s2: muSun }).value;
      const elP = kepler.stateToElements({ rVec: snapP.value.bodies.mercury.rVec, vVec: snapP.value.bodies.mercury.vVec, mu_m3s2: muSun }).value;
      const arcsecPerCy = (((elP.argPeriapsis_deg - elN.argPeriapsis_deg + 540) % 360 - 180) * 3600) * (100 / years);
      return { computed: arcsecPerCy, result: snapP };
    },
    'tf-galilean-laplace-ratio': () => {
      const res = timeflowAnalysis.analyzeResonances(2451545.0);
      return { computed: res.value.pGaOverPIo, result: res };
    },
    'tf-faint-young-sun-luminosity': () => {
      const res = timeflowAnalysis.evaluateSecularChaos(-4.5e9);
      return { computed: res.value.solarLuminosity_L, result: res };
    },
    'tf-retarded-jupiter-lag-arcsec': () => {
      const res = timeflowAnalysis.evaluateRetardedState('jupiter', 'earth', 2451545.0);
      return { computed: res.value.apparentAngularShift_arcsec, result: res };
    },
    'tf-mercury-tcb-clock-rate': () => {
      const res = timeflowAnalysis.evaluateOrbitalProperTime('mercury', 2451545.0);
      return { computed: res.value.orbitalRateVsTcb_usDay, result: res };
    },
    'sr-lightclock-60c': () => {
      const res = sr.lightClockProfile({ height_m: 1, beta: 0.6 });
      return { computed: res.value.coordTick_s / res.value.tau0_s, result: res };
    },
    'sr-collision-inelastic-80c': () => {
      const res = sr.relativisticCollision1D({
        mA_kg: 1, etaA: Math.atanh(0.8), mB_kg: 1, etaB: -Math.atanh(0.8), elasticity: 0,
      });
      return { computed: res.value.mInv_kg, result: res };
    },
    'sr-collision-elastic-asym': () => {
      const res = sr.relativisticCollision1D({
        mA_kg: 10, etaA: Math.atanh(0.6), mB_kg: 1, etaB: -Math.atanh(0.9), elasticity: 1,
      });
      return { computed: res.value.labFrame.energyResidualRel, result: res };
    },
    'sr-doppler-emit-vs-obs-90': () => {
      const res = sr.dopplerAtAngle({ eta: Math.atanh(0.6), thetaEmitDeg: 90, restWavelength_nm: 532 });
      return { computed: res.value.dopplerFactor, result: res };
    },
    'sr-boost-ctprime-proj': () => {
      const b = 0.8;
      const res = sr.lorentzTransform1D({ x_m: 1.2 * constants.c.value, t_s: 0.6, beta: b });
      const ctIntersect = res.value.tPrime_s * res.value.gamma;
      return { computed: ctIntersect, result: res };
    },
    'astro-ms-lifetime-sun': () => {
      const res = astrophysics.mainSequenceLifetimeEstimate({ mass_solar: 1, luminosity_solar: 1 });
      return { computed: res.value.lifetime_Gyr, result: res };
    },
    'astro-rv-semiamplitude-earth': () => {
      const res = astrophysics.radialVelocitySemiAmplitude({
        starMass_solar: 1,
        planetMass_mearth: 1,
        period_days: 365.25636,
        eccentricity: 0,
        inclination_deg: 90,
      });
      return { computed: res.value.semiAmplitude_ms, result: res };
    },
    'astro-wd-sirius-b-redshift': () => {
      const sb = astrophysics.getExtreme('sirius-b-wd');
      const res = astrophysics.degenerateCompactProfile({
        kind: sb.category,
        mass_solar: sb.mass_solar,
        radius_km: sb.radius_km,
      });
      return { computed: res.value.gravRedshiftZ, result: res };
    },
    'astro-etherington-duality-z1': () => {
      const res = astrophysics.observationAppearance({
        physicalDiameter_m: 1e20,
        absMag: -21,
        redshift: 1.0,
        cosmoModel: 'planck-2018',
      });
      return { computed: res.value.dL_pc / res.value.dA_pc, result: res };
    },
    'cosmo-radiation-only-horizon': () => {
      const res = cosmology.cosmicAgeAndHorizons(0, 'radiation-only');
      return { computed: res.value.properParticleHorizon_Gly / res.value.hubbleRadius_Gly, result: res };
    },
    'cosmo-planck18-z-acc': () => {
      const res = cosmology.findTransitionRedshifts('planck-2018');
      return { computed: res.value.zAcc, result: res };
    },
    'cosmo-planck18-da-turnaround': () => {
      const res = cosmology.findTransitionRedshifts('planck-2018');
      return { computed: res.value.zTurn, result: res };
    },
    'cosmo-desitter-event-horizon': () => {
      const res = cosmology.cosmicAgeAndHorizons(0, 'de-sitter');
      return { computed: res.value.properEventHorizon_Gly / res.value.hubbleRadius_Gly, result: res };
    },
    'sr-rindler-moon-1g-time': () => {
      const res = journeys.sampleJourneyTrajectory({
        mode: 'brach',
        distance_m: 384400000,
        accel_ms2: constants.g0.value,
      });
      return { computed: res.value.coordTime_s, result: res };
    },
    'sr-twin-asymmetric-jump': () => {
      const res = journeys.twinParadoxProfile({
        oneWayDistance_m: 4 * constants.ly.value,
        betaOut: 0.8,
        betaIn: 0.6,
        turnMode: 'instant',
      });
      return { computed: res.value.nowSliceJump_s / constants.julian_year_s.value, result: res };
    },
    'sr-twin-ping-conservation': () => {
      const res = journeys.twinParadoxProfile({
        oneWayDistance_m: 4 * constants.ly.value,
        betaOut: 0.8,
        betaIn: 0.8,
        turnMode: 'instant',
      });
      return {
        computed: (res.value.outboundPings + res.value.inboundPings) / res.value.totalPings,
        result: res,
      };
    },
    'sr-rindler-converges-kink': () => {
      const highG = journeys.twinParadoxProfile({
        oneWayDistance_m: 4 * constants.ly.value,
        betaOut: 0.8,
        betaIn: 0.8,
        turnMode: 'rindler',
        turnAccelG: 1000,
      });
      const symRef = journeys.twinParadoxProfile({
        oneWayDistance_m: 4 * constants.ly.value,
        betaOut: 0.8,
        betaIn: 0.8,
        turnMode: 'instant',
      });
      return {
        computed: Math.abs(highG.value.travelerTime_s - symRef.value.travelerTime_s) / constants.julian_year_s.value,
        result: highG,
      };
    },
    'geo-wgs84-ecef-equator-radius': () => {
      const res = geo.geodeticToGeocentricAndEcef({ lat: 0, lon: 0, height_m: 0 });
      return { computed: res.value.x_m, result: res };
    },
    'geo-wgs84-geocentric-offset-45': () => {
      const res = geo.geodeticToGeocentricAndEcef({ lat: 45, lon: 0, height_m: 0 });
      return { computed: res.value.geodeticMinusGeocentricArcmin, result: res };
    },
    'geo-wgs84-antipodal-ecef-diameter': () => {
      const res = geo.compareLocations3D(
        { lat: 0, lon: 0, elevation_m: 0 },
        { lat: 0, lon: 180, elevation_m: 0 },
      );
      return { computed: res.value.euclidean3D_m, result: res };
    },
    'geo-subsolar-solstice-declination': () => {
      const res = geo.solarSubsolarPoint({
        utcEpoch: { year: 2024, month: 6, day: 20, hour: 20, minute: 51, second: 0 },
      });
      return { computed: res.value.solarDeclinationDeg, result: res };
    },
    'ver-four-momentum-high-gamma': () => {
      const res = verify.runPhysicalLawCheck('sr-four-momentum', { eta: 6.0, mass_kg: 3.0 });
      return { computed: res.value.lhs, result: res };
    },
    'ver-acosh1p-cancellation-digits': () => {
      const res = verify.analyzeNumericalAccuracy({ fnId: 'acosh-one-plus', testX: 1e-12 });
      return { computed: res.value.point.naiveLostDigits, result: res };
    },
    'ver-ast-schwarzschild-dimensional': () => {
      const res = verify.verifyEquationExpression({
        title: 'Solar r_s',
        lhsExpr: '2 * G * M / c^2',
        rhsExpr: 'r_s',
        variables: { M: { value: 1, unit: 'Msun' }, r_s: { value: 2953.25007610025, unit: 'm' } },
      });
      return { computed: res.value.lhsValue, result: res };
    },
    'ver-wgs84-bowring-roundtrip': () => {
      const res = verify.runPhysicalLawCheck('geo-wgs84-inverse', { beta: 0.5 });
      return { computed: res.value.lhs, result: res };
    },
    'astro-betelgeuse-dmod-err': () => {
      const res = astrophysics.magnitudeDistanceModulus({ distance_pc: 168, distance_err_pc: 30, absMag: -5.85 });
      return { computed: res.value.distanceModulusErr, result: res };
    },
    'verify-wien-solar-peak': () => {
      const res = astrophysics.stefanBoltzmannLuminosity({ radius_solar: 1, teff_K: 5772 });
      return { computed: res.value.wienPeak_nm, result: res };
    },
    'verify-compton-electron-wavelength': () => {
      const res = verify.verifyEquationExpression({
        title: 'Electron Compton Wavelength',
        lhsExpr: 'h_planck / (m_e * c)',
        rhsExpr: 'lam_c',
        variables: { lam_c: { value: 2.42631023538e-12, unit: 'm' } },
      });
      return { computed: res.value.lhsValue, result: res };
    },
    'geo-egm96-deg4-indian-low': () => {
      const res = geo.estimateGeoidUndulation({ lat: 4.5, lon: 78.5 });
      return { computed: res.value.undulation_m, result: res };
    },
  };

  const results = (benchmarksData.benchmarks ?? []).map((spec) => {
    const fn = evaluators[spec.id];
    if (!fn) {
      return {
        id: spec.id,
        title: spec.title,
        passed: false,
        diagnosis: `FAILED: No evaluator registered in core/benchmarks.js for "${spec.id}".`,
        error: `No evaluator registered for benchmark "${spec.id}"`,
      };
    }

    const { computed, result } = fn();
    const absError = Math.abs(computed - spec.publishedValue);
    const relError = spec.publishedValue !== 0 ? absError / Math.abs(spec.publishedValue) : absError;
    const sameSign = Math.sign(computed) === Math.sign(spec.publishedValue);

    let passed = false;
    let tolDesc = 'unspecified';
    if (spec.comparisonMode === 'sign-and-order') {
      tolDesc = `same sign & abs <= ${spec.toleranceAbs} ${spec.unit}`;
      passed = sameSign && absError <= spec.toleranceAbs;
    } else if (typeof spec.toleranceAbs === 'number') {
      tolDesc = `abs <= ${spec.toleranceAbs} ${spec.unit}`;
      passed = absError <= spec.toleranceAbs;
    } else if (typeof spec.toleranceRel === 'number') {
      tolDesc = `rel <= ${(spec.toleranceRel * 100).toFixed(3)}%`;
      passed = relError <= spec.toleranceRel;
    }

    const zScore =
      typeof spec.uncertainty === 'number' && spec.uncertainty > 0 ? absError / spec.uncertainty : null;

    const diagnosis = !passed
      ? `FAILED (${tolDesc}): computed ${computed} vs reference ${spec.publishedValue} (absError=${absError.toExponential(3)}, rel=${(relError * 100).toFixed(3)}%).`
      : spec.biasNote ?? null;

    return {
      id: spec.id,
      title: spec.title,
      category: spec.category,
      benchmarkOrigin: spec.benchmarkOrigin ?? 'theoretical-reference',
      tier: result.tier,
      scientificLevel: result.scientificLevel,
      levelTitle: result.levelTitle,
      model: result.model,
      computed,
      publishedValue: spec.publishedValue,
      unit: spec.unit,
      absError,
      relError,
      zScore,
      comparisonMode: spec.comparisonMode,
      toleranceDesc: tolDesc,
      passed,
      diagnosis,
      note: spec.note,
      sourceRef: spec.sourceRef,
    };
  });

  return deepFreeze({
    total: results.length,
    passedCount: results.filter((r) => r.passed).length,
    allPassed: results.every((r) => r.passed),
    results,
  });
}
