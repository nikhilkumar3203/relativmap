/**
 * Pure Astrophysical Observatory Physics Engine (DOM-free).
 * Connects RelativMap's frozen SI/CODATA/IAU constants, GR compact-object engine,
 * and FLRW cosmology to stellar structure, exoplanet Keplerian mechanics, galaxy
 * observations, degenerate matter limits, and multi-messenger channel physics.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import {
  assertFinite,
  assertNonNegative,
  assertPositive,
  assertRange,
  PhysicsValidationError,
} from '../errors.js';

export function createAstrophysicsModule(constants, catalogData = {}, { gr = null, cosmology = null } = {}) {
  const c = constants.c.value;
  const G = constants.G.value;
  const sigmaSB = constants.sigma_sb.value;
  const hPlanck = constants.h_planck.value;
  const eV_J = constants.eV_J.value;
  const wienB = constants.wien_b_mK.value;
  const gmSun = constants.GM_sun.value;
  const rSun = constants.R_sun.value;
  const lSun = constants.L_sun.value;
  const tEffSun = constants.T_eff_sun.value;
  const mSun = constants.M_sun.value;
  const gmEarth = constants.GM_earth.value;
  const rEarth = constants.R_earth_mean.value;
  const au = constants.AU.value;
  const pc = constants.pc.value;
  const mpc = constants.Mpc.value;
  const dayS = constants.day_s.value;
  const yrS = constants.julian_year_s.value;
  const mCh = constants.M_chandrasekhar_solar.value;

  const DATASETS = deepFreeze(Array.isArray(catalogData.datasets) ? catalogData.datasets : []);
  const STARS = deepFreeze(Array.isArray(catalogData.stars) ? catalogData.stars : []);
  const EXOPLANETS = deepFreeze(Array.isArray(catalogData.exoplanets) ? catalogData.exoplanets : []);
  const GALAXIES = deepFreeze(Array.isArray(catalogData.galaxies) ? catalogData.galaxies : []);
  const EXTREMES = deepFreeze(Array.isArray(catalogData.extremes) ? catalogData.extremes : []);
  const EVENTS = deepFreeze(Array.isArray(catalogData.events) ? catalogData.events : []);

  const byId = (arr, id) => arr.find((item) => item.id === id) ?? null;

  function blackbodyColorFromTeff(teff_K) {
    if (teff_K >= 28000) return '#9BB8FF';
    if (teff_K >= 10000) return '#B8CEFF';
    if (teff_K >= 7500) return '#E5EDFF';
    if (teff_K >= 6000) return '#FFF6E8';
    if (teff_K >= 5000) return '#FFE6B0';
    if (teff_K >= 3700) return '#FFBA7A';
    return '#FF8A65';
  }

  /**
   * Exact spherical blackbody Stefan–Boltzmann luminosity & Wien peak wavelength.
   */
  function stefanBoltzmannLuminosity({ radius_solar = 1, teff_K = tEffSun } = {}) {
    assertPositive(radius_solar, 'radius_solar');
    assertPositive(teff_K, 'teff_K');
    assertRange(teff_K, 100, 1e7, 'teff_K', 'OUT_OF_RANGE');

    const radius_m = radius_solar * rSun;
    const area_m2 = 4 * Math.PI * radius_m * radius_m;
    const t4 = Math.pow(teff_K, 4);
    const luminosity_W = area_m2 * sigmaSB * t4;
    const luminosity_solar = luminosity_W / lSun;
    const wienPeak_m = wienB / teff_K;

    return createScienceResult({
      value: {
        radius_solar,
        radius_m,
        teff_K,
        luminosity_W,
        luminosity_solar,
        wienPeak_nm: wienPeak_m * 1e9,
        wienPeak_um: wienPeak_m * 1e6,
        colorHex: blackbodyColorFromTeff(teff_K),
      },
      unit: 'W',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'astro-stefan-boltzmann',
      validRange: 'radius_solar > 0, 100 K <= T_eff <= 10^7 K (isotropic spherical photosphere)',
      approximationNote: 'Uses L = 4*pi*R^2*sigma*T_eff^4 with IAU 2015 R_sun, L_sun, and CODATA 2022 Stefan-Boltzmann constant.',
      sourceRef: 'IAU 2015 Resolution B3; CODATA 2022',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Stellar / compact surface gravity (SI + cgs log g), mean density, and GR compactness ratio.
   */
  function stellarSurfaceGravityAndDensity({ mass_solar = 1, radius_solar = 1 } = {}) {
    assertPositive(mass_solar, 'mass_solar');
    assertPositive(radius_solar, 'radius_solar');

    const gm = mass_solar * gmSun;
    const mass_kg = mass_solar * mSun;
    const radius_m = radius_solar * rSun;
    const g_ms2 = gm / (radius_m * radius_m);
    const gEarthSurface = gmEarth / (rEarth * rEarth);
    const g_cgs = g_ms2 * 100;
    const logG_cgs = Math.log10(g_cgs);
    const volume_m3 = (4 / 3) * Math.PI * radius_m * radius_m * radius_m;
    const meanDensity_kg_m3 = mass_kg / volume_m3;
    const meanDensity_g_cm3 = meanDensity_kg_m3 / 1000;
    const escapeSpeed_ms = Math.sqrt((2 * gm) / radius_m);
    const rs_m = gr ? gr.schwarzschildRadiusFromGM(gm).value : (2 * gm) / (c * c);
    const compactness = rs_m / radius_m;

    return createScienceResult({
      value: {
        mass_solar,
        radius_solar,
        radius_m,
        g_ms2,
        g_overEarth: g_ms2 / gEarthSurface,
        logG_cgs,
        meanDensity_kg_m3,
        meanDensity_g_cm3,
        escapeSpeed_km_s: escapeSpeed_ms / 1000,
        rs_m,
        compactness,
      },
      unit: 'm/s^2',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'astro-surface-gravity-density',
      validRange: 'mass_solar > 0, radius_solar > 0, R > r_s (spherical Newtonian surface gravity + compactness)',
      approximationNote: 'Uniform spherical Newtonian gravity g = GM/R^2 with exact Schwarzschild compactness r_s/R diagnostic.',
      sourceRef: 'IAU 2015 Resolution B3; CODATA 2022 G',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Extinction-free Distance Modulus relation m - M = 5*log10(d_pc / 10).
   * Provide any two of { distance_pc, absMag, appMag } to solve the third.
   * Optional distance_err_pc propagates 1-sigma first-order uncertainty sigma_mu = (5/ln10)*(sigma_d/d).
   */
  function magnitudeDistanceModulus({ distance_pc = null, distance_err_pc = null, absMag = null, appMag = null } = {}) {
    let dPc = distance_pc;
    let mAbs = absMag;
    let mApp = appMag;
    const distErrPc = distance_err_pc !== null && distance_err_pc !== undefined ? distance_err_pc : null;
    if (distErrPc !== null) {
      assertNonNegative(distErrPc, 'distance_err_pc');
    }

    if (dPc !== null && mAbs !== null && mApp === null) {
      assertPositive(dPc, 'distance_pc');
      assertFinite(mAbs, 'absMag');
      const mu = 5 * Math.log10(dPc / 10);
      mApp = mAbs + mu;
    } else if (dPc !== null && mApp !== null && mAbs === null) {
      assertPositive(dPc, 'distance_pc');
      assertFinite(mApp, 'appMag');
      const mu = 5 * Math.log10(dPc / 10);
      mAbs = mApp - mu;
    } else if (mApp !== null && mAbs !== null && dPc === null) {
      assertFinite(mApp, 'appMag');
      assertFinite(mAbs, 'absMag');
      const mu = mApp - mAbs;
      dPc = 10 * Math.pow(10, mu / 5);
    } else if (dPc !== null && mAbs !== null && mApp !== null) {
      assertPositive(dPc, 'distance_pc');
      assertFinite(mAbs, 'absMag');
      assertFinite(mApp, 'appMag');
    } else {
      throw new PhysicsValidationError(
        'MISSING_MAGNITUDE_INPUTS',
        'Provide at least two of { distance_pc, absMag, appMag }',
      );
    }

    const distanceModulus = 5 * Math.log10(dPc / 10);
    const impliedAppMag = mAbs + distanceModulus;
    const fluxRatioToZero = Math.pow(10, -0.4 * impliedAppMag);
    const hasDistErr = distErrPc !== null && distErrPc > 0 && dPc > 0;
    const distanceModulusErr = hasDistErr ? (5 / Math.LN10) * (distErrPc / dPc) : null;
    const distanceModulusBounds = hasDistErr
      ? {
          lower: 5 * Math.log10(Math.max(1e-12, dPc - distErrPc) / 10),
          upper: 5 * Math.log10((dPc + distErrPc) / 10),
        }
      : null;

    return createScienceResult({
      value: {
        distance_pc: dPc,
        distance_err_pc: distErrPc,
        distance_ly: (dPc * pc) / constants.ly.value,
        absMag: mAbs,
        appMag: mApp,
        distanceModulus,
        distanceModulusErr,
        distanceModulusBounds,
        residualMag: mApp - impliedAppMag,
        fluxRatioToVegaZero: fluxRatioToZero,
      },
      unit: 'mag',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'astro-distance-modulus',
      validRange: 'd_pc > 0; assumes zero interstellar dust extinction (A_V = 0) and flat local Euclidean space',
      approximationNote: hasDistErr
        ? `Propagates 1σ distance uncertainty ±${distErrPc} pc (±${distanceModulusErr.toFixed(3)} mag); omits dust extinction A_V.`
        : 'Omits dust extinction/reddening A_V; cosmological K-correction required for z > 0.05.',
      sourceRef: 'Pogson (1856) / IAU photometric distance modulus',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Approximate nuclear-burning Main Sequence lifetime scaling t_MS ~ 10 Gyr * (M/M_sun)/(L/L_sun).
   */
  function mainSequenceLifetimeEstimate({ mass_solar = 1, luminosity_solar = null } = {}) {
    assertPositive(mass_solar, 'mass_solar');
    assertRange(mass_solar, 0.08, 120, 'mass_solar', 'OUT_OF_RANGE');

    let lEst = luminosity_solar;
    let lumSource = 'catalog';
    if (lEst === null || lEst === undefined) {
      lumSource = 'mass-luminosity-scaling';
      if (mass_solar < 0.43) lEst = 0.23 * Math.pow(mass_solar, 2.3);
      else if (mass_solar < 2) lEst = Math.pow(mass_solar, 4.0);
      else if (mass_solar < 20) lEst = 1.4 * Math.pow(mass_solar, 3.5);
      else lEst = 32000 * mass_solar;
    }
    assertPositive(lEst, 'luminosity_solar');

    const solarMsGyr = 10.0;
    const lifetime_Gyr = solarMsGyr * (mass_solar / lEst);

    return createScienceResult({
      value: {
        mass_solar,
        luminosity_solar: lEst,
        luminositySource: lumSource,
        lifetime_Gyr,
        lifetime_Myr: lifetime_Gyr * 1000,
      },
      unit: 'Gyr',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 3,
      model: 'astro-ms-lifetime',
      validRange: '0.08 <= M/M_sun <= 120 hydrogen-burning main sequence',
      approximationNote: 'Approximate nuclear fuel fraction scaling t_MS ≈ 10 Gyr · (M/L); neglects metallicity, rotation, and convective overshooting.',
      sourceRef: 'Kippenhahn, Weigert & Weiss; Hansen, Kawaler & Trimble',
      representation: REPRESENTATIONS.REFERENCE,
    });
  }

  /**
   * Simplified educational Stellar Evolution pathway selector (0.04 M_sun to 60 M_sun).
   * Explicitly distinguishes physical regimes & caveats from numerical Henyey stellar codes.
   */
  function stellarEvolutionTrack(initialMass_solar = 1.0) {
    assertPositive(initialMass_solar, 'initialMass_solar');
    assertRange(initialMass_solar, 0.03, 100, 'initialMass_solar', 'OUT_OF_RANGE');

    let regimeId;
    let remnant;
    let remnantMassSolar;
    let stages;

    if (initialMass_solar < 0.08) {
      regimeId = 'substellar-brown-dwarf';
      remnant = 'Cooling Brown Dwarf (no sustained H-1 fusion)';
      remnantMassSolar = initialMass_solar;
      stages = [
        { phase: 'Protostar Collapse', ageLabel: '0–1 Myr', rSolar: 2.5, teff_K: 2800, lSolar: 0.05 },
        { phase: 'Brief Deuterium Burn', ageLabel: '1–10 Myr', rSolar: 0.16, teff_K: 2600, lSolar: 0.002 },
        { phase: 'Degenerate Cooling Track', ageLabel: '10 Myr – 10+ Gyr', rSolar: 0.10, teff_K: 1100, lSolar: 1e-5 },
      ];
    } else if (initialMass_solar < 0.5) {
      regimeId = 'fully-convective-red-dwarf';
      remnant = 'Helium White Dwarf (in > 100 Gyr, older than current Universe)';
      remnantMassSolar = initialMass_solar * 0.95;
      const tGyr = mainSequenceLifetimeEstimate({ mass_solar: initialMass_solar }).value.lifetime_Gyr;
      stages = [
        { phase: 'Protostar', ageLabel: '0–50 Myr', rSolar: 1.4, teff_K: 3400, lSolar: 0.2 },
        { phase: 'Main Sequence (Red Dwarf)', ageLabel: `~${tGyr.toFixed(0)} Gyr`, rSolar: Math.pow(initialMass_solar, 0.8), teff_K: 3000 + initialMass_solar * 1200, lSolar: 0.23 * Math.pow(initialMass_solar, 2.3) },
        { phase: 'Blue Dwarf -> He WD', ageLabel: 'Trillion-year future', rSolar: 0.015, teff_K: 9000, lSolar: 0.001 },
      ];
    } else if (initialMass_solar < 8.0) {
      regimeId = 'low-intermediate-agb-wd';
      remnant = 'Carbon–Oxygen White Dwarf (within Planetary Nebula)';
      // Empirical Kalirai et al. (2008) initial-final mass relation
      remnantMassSolar = Math.min(1.38, 0.109 * initialMass_solar + 0.394);
      const tGyr = mainSequenceLifetimeEstimate({ mass_solar: initialMass_solar }).value.lifetime_Gyr;
      const lMs = initialMass_solar < 2 ? Math.pow(initialMass_solar, 4) : 1.4 * Math.pow(initialMass_solar, 3.5);
      stages = [
        { phase: 'Protostar (Hayashi)', ageLabel: '0–10 Myr', rSolar: 3.0 * Math.pow(initialMass_solar, 0.5), teff_K: 4200, lSolar: 2.0 * initialMass_solar },
        { phase: 'Main Sequence (Core H)', ageLabel: `${tGyr < 0.1 ? `${(tGyr * 1000).toFixed(0)} Myr` : `${tGyr.toFixed(2)} Gyr`}`, rSolar: Math.pow(initialMass_solar, 0.8), teff_K: Math.min(20000, 5772 * Math.pow(initialMass_solar, 0.55)), lSolar: lMs },
        { phase: 'Red Giant / AGB Envelope', ageLabel: `+${(tGyr * 0.15).toFixed(2)} Gyr`, rSolar: 80 * Math.pow(initialMass_solar, 0.4), teff_K: 3400, lSolar: 1200 * Math.pow(initialMass_solar, 1.3) },
        { phase: 'Planetary Nebula Ejection', ageLabel: '~30 kyr', rSolar: 0.5, teff_K: 85000, lSolar: 3500 },
        { phase: 'White Dwarf Cooling', ageLabel: 'Gyrs -> ∞', rSolar: 0.012, teff_K: 25000, lSolar: 0.05 },
      ];
    } else if (initialMass_solar < 20.0) {
      regimeId = 'core-collapse-neutron-star';
      remnant = 'Neutron Star / Pulsar (Core-Collapse Supernova)';
      remnantMassSolar = 1.4 + Math.min(0.7, (initialMass_solar - 8) * 0.05);
      const tMyr = mainSequenceLifetimeEstimate({ mass_solar: initialMass_solar }).value.lifetime_Myr;
      stages = [
        { phase: 'Massive Protostar', ageLabel: '0–0.2 Myr', rSolar: 12, teff_K: 15000, lSolar: 5000 },
        { phase: 'O/B Main Sequence', ageLabel: `${tMyr.toFixed(1)} Myr`, rSolar: Math.pow(initialMass_solar, 0.65), teff_K: Math.min(40000, 5772 * Math.pow(initialMass_solar, 0.6)), lSolar: 1.4 * Math.pow(initialMass_solar, 3.5) },
        { phase: 'Red/Yellow Supergiant', ageLabel: '~1–2 Myr', rSolar: 650, teff_K: 3650, lSolar: 90000 },
        { phase: 'Type II Core-Collapse SN', ageLabel: 'Seconds (core) / Months', rSolar: 2000, teff_K: 100000, lSolar: 1e9 },
        { phase: 'Neutron Star Remnant', ageLabel: 'Post-explosion', rSolar: 1.6e-5, teff_K: 600000, lSolar: 0.1 },
      ];
    } else {
      regimeId = 'massive-black-hole';
      remnant = 'Stellar-Mass Black Hole (Core Collapse / Direct Collapse)';
      remnantMassSolar = Math.max(5.0, initialMass_solar * 0.32);
      const tMyr = mainSequenceLifetimeEstimate({ mass_solar: initialMass_solar }).value.lifetime_Myr;
      stages = [
        { phase: 'O-Type Giant/Protostar', ageLabel: '0–0.1 Myr', rSolar: 15, teff_K: 30000, lSolar: 50000 },
        { phase: 'Massive O-Star MS', ageLabel: `${tMyr.toFixed(1)} Myr`, rSolar: Math.pow(initialMass_solar, 0.6), teff_K: 38000, lSolar: 32000 * initialMass_solar },
        { phase: 'Blue / LBV Supergiant', ageLabel: '< 1 Myr', rSolar: 120, teff_K: 14000, lSolar: 32000 * initialMass_solar },
        { phase: 'Core Collapse / SN / Direct Implosion', ageLabel: 'Milliseconds – Seconds', rSolar: 0.001, teff_K: 1e6, lSolar: 1e9 },
        { phase: 'Stellar Black Hole Horizon', ageLabel: 'Final remnant', rSolar: (remnantMassSolar * 2953) / rSun, teff_K: 1, lSolar: 1e-12 },
      ];
    }

    return createScienceResult({
      value: {
        initialMass_solar,
        regimeId,
        remnant,
        remnantMassSolar,
        stages,
      },
      unit: 'M_sun',
      tier: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
      scientificLevel: 5,
      exaggerationFactor: 1,
      model: 'astro-stellar-evolution-track',
      validRange: '0.03 <= M_initial/M_sun <= 100 solar-metallicity isolated single star',
      approximationNote: 'Educational evolutionary pathway illustration (single solar-metallicity star); mass-loss winds, binary mass transfer, and fallback islands shift exact M_BH / M_NS boundaries.',
      sourceRef: 'Kalirai et al. (2008); Woosley, Heger & Weaver (2002); Kippenhahn & Weigert',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Exoplanet Keplerian orbit, transit depth, insolation flux, and zero-greenhouse equilibrium T_eq.
   */
  function keplerianExoplanetMetrics({
    starMass_solar = 1,
    starRadius_solar = 1,
    starTeff_K = tEffSun,
    semiMajorAxis_au = 1,
    planetRadius_rearth = null,
    planetMass_mearth = null,
    bondAlbedo = 0.3,
    isPulsarHost = false,
  } = {}) {
    assertPositive(starMass_solar, 'starMass_solar');
    assertPositive(starRadius_solar, 'starRadius_solar');
    assertPositive(starTeff_K, 'starTeff_K');
    assertPositive(semiMajorAxis_au, 'semiMajorAxis_au');
    assertRange(bondAlbedo, 0, 0.99, 'bondAlbedo', 'OUT_OF_RANGE');

    const mPlanetOverSun = planetMass_mearth !== null && planetMass_mearth > 0
      ? (planetMass_mearth * (gmEarth / gmSun))
      : 0;
    const gmTotal = (starMass_solar + mPlanetOverSun) * gmSun;
    const a_m = semiMajorAxis_au * au;
    const period_s = 2 * Math.PI * Math.sqrt((a_m * a_m * a_m) / gmTotal);
    const period_days = period_s / dayS;
    const meanSpeed_ms = (2 * Math.PI * a_m) / period_s;

    const lStar_solar = isPulsarHost
      ? null
      : stefanBoltzmannLuminosity({ radius_solar: starRadius_solar, teff_K: starTeff_K }).value.luminosity_solar;
    const insolation_earth = isPulsarHost ? null : lStar_solar / (semiMajorAxis_au * semiMajorAxis_au);
    const starRadius_m = starRadius_solar * rSun;
    const teq_K = isPulsarHost
      ? null
      : starTeff_K * Math.sqrt(starRadius_m / (2 * a_m)) * Math.pow(1 - bondAlbedo, 0.25);

    let transitDepth_ppm = null;
    if (planetRadius_rearth !== null && planetRadius_rearth > 0) {
      const rp_m = planetRadius_rearth * rEarth;
      transitDepth_ppm = Math.pow(rp_m / starRadius_m, 2) * 1e6;
    }

    let planetGravity_earth = null;
    if (planetMass_mearth !== null && planetMass_mearth > 0 && planetRadius_rearth !== null && planetRadius_rearth > 0) {
      planetGravity_earth = planetMass_mearth / (planetRadius_rearth * planetRadius_rearth);
    }

    return createScienceResult({
      value: {
        starMass_solar,
        semiMajorAxis_au,
        period_days,
        period_yr: period_s / yrS,
        orbitalSpeed_km_s: meanSpeed_ms / 1000,
        insolation_earth,
        bondAlbedo,
        teq_K,
        transitDepth_ppm,
        planetGravity_earth,
        habitabilityCaveat:
          'Equilibrium temperature T_eq assumes isotropic blackbody re-radiation WITHOUT atmosphere, greenhouse warming, magnetic shielding, or stellar flare stripping — NOT a habitability assessment.',
      },
      unit: 'd',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'astro-exoplanet-kepler-teq',
      validRange: 'Circular/mean semi-major axis a > 0, zero-greenhouse uniform albedo 0 <= A_B < 1',
      approximationNote: 'Keplerian period is exact two-body Newtonian; T_eq omits greenhouse warming (e.g. Earth T_eq=255 K vs surface 288 K, Venus T_eq~227 K vs 737 K!).',
      sourceRef: 'Seager (2010) Exoplanet Atmospheres; IAU 2015 constants',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Degenerate White Dwarf & Neutron Star / Magnetar scaling diagnostics.
   * Delegates Schwarzschild radius & surface redshift to existing gr.js cleanly!
   */
  function degenerateCompactProfile({
    kind = 'neutron-star',
    mass_solar = 1.4,
    radius_km = 10,
    period_ms = null,
    bField_T = null,
  } = {}) {
    assertPositive(mass_solar, 'mass_solar');
    assertPositive(radius_km, 'radius_km');

    const radius_m = radius_km * 1000;
    const gm = mass_solar * gmSun;
    const mass_kg = mass_solar * mSun;
    const volume_m3 = (4 / 3) * Math.PI * Math.pow(radius_m, 3);
    const meanDensity_kg_m3 = mass_kg / volume_m3;
    const rs_m = gr ? gr.schwarzschildRadiusFromGM(gm).value : (2 * gm) / (c * c);
    if (radius_m <= rs_m) {
      throw new PhysicsValidationError('INSIDE_OR_AT_HORIZON', 'Compact object radius must exceed Schwarzschild r_s');
    }
    const gravRedshiftZ = gr
      ? gr.schwarzschildRedshift(radius_m, rs_m).value
      : 1 / Math.sqrt(1 - rs_m / radius_m) - 1;
    const surfaceG_ms2 = gm / (radius_m * radius_m);

    const spinFreq_hz = period_ms && period_ms > 0 ? 1000 / period_ms : null;
    const equatorialSpeed_overC = spinFreq_hz !== null ? (2 * Math.PI * radius_m * spinFreq_hz) / c : null;
    const chandrasekharFraction = mass_solar / mCh;

    // Characteristic magnetic energy density u_B = B^2 / (2*mu0), mu0 = 4e-7 * pi
    const mu0 = 4e-7 * Math.PI;
    const magPressure_Pa = bField_T !== null && bField_T > 0 ? (bField_T * bField_T) / (2 * mu0) : null;

    return createScienceResult({
      value: {
        kind,
        mass_solar,
        radius_km,
        rs_km: rs_m / 1000,
        compactness: rs_m / radius_m,
        gravRedshiftZ,
        surfaceG_ms2,
        meanDensity_g_cm3: meanDensity_kg_m3 / 1000,
        chandrasekharFraction,
        spinFreq_hz,
        equatorialSpeed_overC,
        magPressure_Pa,
      },
      unit: 'g/cm^3',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 3,
      model: 'astro-compact-remnant',
      validRange: 'M > 0, R > r_s outside horizon (spherical non-rotating static redshift + Newtonian density)',
      approximationNote: 'Combines exact Schwarzschild exterior surface redshift from gr.js with uniform-density & dipole-order magnetic diagnostics; true NS interior requires dense-matter EoS.',
      sourceRef: 'Chandrasekhar (1931); Shapiro & Teukolsky (1983); LVK / NICER constraints',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Exact electromagnetic messenger photon relation E = h*nu = h*c/lambda across Radio..Gamma.
   */
  function photonMessengerEnergy({ wavelength_m = null, frequency_hz = null, energy_eV = null } = {}) {
    let lambda_m;
    let nu_hz;
    let E_eV;
    if (wavelength_m !== null) {
      assertPositive(wavelength_m, 'wavelength_m');
      lambda_m = wavelength_m;
      nu_hz = c / lambda_m;
      E_eV = (hPlanck * nu_hz) / eV_J;
    } else if (frequency_hz !== null) {
      assertPositive(frequency_hz, 'frequency_hz');
      nu_hz = frequency_hz;
      lambda_m = c / nu_hz;
      E_eV = (hPlanck * nu_hz) / eV_J;
    } else if (energy_eV !== null) {
      assertPositive(energy_eV, 'energy_eV');
      E_eV = energy_eV;
      nu_hz = (E_eV * eV_J) / hPlanck;
      lambda_m = c / nu_hz;
    } else {
      throw new PhysicsValidationError('MISSING_PHOTON_INPUT', 'Provide wavelength_m, frequency_hz, or energy_eV');
    }

    let channel = 'Radio';
    if (E_eV >= 1e5) channel = 'Gamma rays';
    else if (E_eV >= 100) channel = 'X-rays';
    else if (E_eV >= 3.1) channel = 'Ultraviolet';
    else if (E_eV >= 1.65) channel = 'Optical (Visible)';
    else if (lambda_m <= 1e-3) channel = 'Infrared';

    return createScienceResult({
      value: {
        wavelength_m: lambda_m,
        frequency_hz: nu_hz,
        energy_J: E_eV * eV_J,
        energy_eV: E_eV,
        channel,
      },
      unit: 'eV',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'astro-photon-messenger',
      validRange: 'lambda > 0, nu > 0, E > 0 vacuum dispersion E = h*nu = h*c/lambda',
      approximationNote: 'Exact SI 2019 Planck-Einstein & wavelength relations in vacuum.',
      sourceRef: 'SI Definition (2019) h_planck, e, c',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Observation Simulator: connects intrinsic diameter & absolute magnitude to Earth-observed
   * angular diameter (using D_A at cosmological z) and apparent brightness (using D_L).
   */
  function observationAppearance({
    physicalDiameter_m = 1e20,
    absMag = -21,
    distance_pc = null,
    redshift = null,
    cosmoModel = 'planck-2018',
    aperture_m = 2.4,
    obsWavelength_nm = 550,
  } = {}) {
    assertPositive(physicalDiameter_m, 'physicalDiameter_m');
    assertFinite(absMag, 'absMag');
    assertPositive(aperture_m, 'aperture_m');
    assertPositive(obsWavelength_nm, 'obsWavelength_nm');

    let dA_m;
    let dL_m;
    let distSource = 'local-euclidean';
    if (redshift !== null && redshift > 0.005 && cosmology) {
      const cd = cosmology.cosmologicalDistances(redshift, cosmoModel).value;
      dA_m = cd.angularDiameterDistance_Mpc * mpc;
      dL_m = cd.luminosityDistance_Mpc * mpc;
      distSource = `FLRW (${cd.params.modelName}, z=${redshift})`;
    } else if (distance_pc !== null && distance_pc > 0) {
      dA_m = distance_pc * pc;
      dL_m = dA_m;
    } else {
      throw new PhysicsValidationError('MISSING_OBS_DISTANCE', 'Provide positive distance_pc or cosmological redshift > 0.005');
    }

    const angularRad = physicalDiameter_m / dA_m;
    const angularArcsec = angularRad * constants.arcsec_per_rad.value;
    const dL_pc = dL_m / pc;
    const appMag = absMag + 5 * Math.log10(dL_pc / 10);
    const diffractionRad = (1.22 * (obsWavelength_nm * 1e-9)) / aperture_m;
    const diffractionArcsec = diffractionRad * constants.arcsec_per_rad.value;

    return createScienceResult({
      value: {
        physicalDiameter_m,
        absMag,
        dA_pc: dA_m / pc,
        dL_pc,
        distSource,
        angularArcsec,
        angularMas: angularArcsec * 1000,
        appMag,
        diffractionLimit_arcsec: diffractionArcsec,
        isResolvedByAperture: angularArcsec >= diffractionArcsec,
      },
      unit: 'arcsec',
      tier: redshift !== null && redshift > 0.005 ? ACCURACY_TIERS.NUMERICAL_SIM : ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: redshift !== null && redshift > 0.005 ? 4 : 2,
      model: 'astro-observation-appearance',
      validRange: `Small-angle theta = D/D_A and distance modulus via D_L (${distSource})`,
      approximationNote: 'Separates angular-diameter distance D_A (apparent size) from luminosity distance D_L (brightness) and omits K-corrections & seeing/atmospheric turbulence.',
      sourceRef: 'Rayleigh diffraction 1.22*lambda/D; Hogg (1999) cosmological distance duality',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Exact two-body Keplerian host-star radial velocity semi-amplitude K (m/s)
   * and phase curve samples (argument of periastron omega = 0 deg).
   */
  function radialVelocitySemiAmplitude({
    starMass_solar = 1,
    planetMass_mearth = null,
    period_days = 365.25636,
    eccentricity = 0,
    inclination_deg = 90,
    points = 96,
  } = {}) {
    assertPositive(starMass_solar, 'starMass_solar');
    assertPositive(period_days, 'period_days');
    assertRange(eccentricity, 0, 0.95, 'eccentricity', 'OUT_OF_RANGE');
    assertRange(inclination_deg, 0, 90, 'inclination_deg', 'OUT_OF_RANGE');
    const nPts = Math.max(16, Math.min(240, Math.round(points)));

    if (planetMass_mearth === null || planetMass_mearth === undefined) {
      return createScienceResult({
        value: {
          available: false,
          reason: 'Unmeasured planetary mass (transit-only constraint).',
          semiAmplitude_ms: null,
          inclination_deg,
          eccentricity,
          period_days,
          samples: [],
        },
        unit: 'm/s',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        scientificLevel: 1,
        model: 'astro-rv-semiamplitude',
        validRange: 'M_p > 0, P > 0, 0 <= e <= 0.95, 0 <= i <= 90 deg',
        approximationNote: 'Two-body Keplerian reflex velocity unavailable without measured mass or M sin i.',
        sourceRef: 'Lovis & Fischer (2010) Radial Velocity Techniques; IAU 2015 GM constants',
        representation: REPRESENTATIONS.MEASUREMENT,
      });
    }

    assertPositive(planetMass_mearth, 'planetMass_mearth');
    const gmStar = starMass_solar * gmSun;
    const gmPlanet = planetMass_mearth * gmEarth;
    const gmTot = gmStar + gmPlanet;
    const period_s = period_days * dayS;
    const sinI = Math.sin((inclination_deg * Math.PI) / 180);
    const k_ms =
      Math.cbrt((2 * Math.PI) / period_s) *
      ((gmPlanet * sinI) / Math.pow(gmTot, 2 / 3)) *
      (1 / Math.sqrt(1 - eccentricity * eccentricity));

    const samples = [];
    for (let idx = 0; idx < nPts; idx += 1) {
      const phase = idx / (nPts - 1);
      const meanAnom = 2 * Math.PI * phase;
      let E = meanAnom;
      for (let it = 0; it < 6; it += 1) {
        E -= (E - eccentricity * Math.sin(E) - meanAnom) / (1 - eccentricity * Math.cos(E));
      }
      const cosNu = (Math.cos(E) - eccentricity) / (1 - eccentricity * Math.cos(E));
      samples.push({ phase, rv_ms: k_ms * (cosNu + eccentricity) });
    }

    return createScienceResult({
      value: {
        available: true,
        semiAmplitude_ms: k_ms,
        inclination_deg,
        eccentricity,
        period_days,
        omegaDeg: 0,
        samples,
      },
      unit: 'm/s',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'astro-rv-semiamplitude',
      validRange: 'M_* > 0, M_p > 0, P > 0, 0 <= e <= 0.95, 0 <= i <= 90 deg (omega = 0 deg)',
      approximationNote: 'Uses exact IAU GM constants directly to avoid G cancellation; curve plots omega = 0 deg periastron orientation.',
      sourceRef: 'Lovis & Fischer (2010) Radial Velocity Techniques; IAU 2015 GM constants',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Uniform-disc analytical transit light-curve F/F0(phase) with phase in [-0.5, +0.5].
   * Exact bottom depth 1 - (R_p/R_*)^2 at phase = 0 when b <= 1 - p, and flat 1.0 out of transit.
   * Explicitly omits stellar limb darkening (never faked).
   */
  function transitLightCurveSamples({
    starRadius_solar = 1,
    planetRadius_rearth = null,
    impactParam = 0,
    points = 121,
  } = {}) {
    assertPositive(starRadius_solar, 'starRadius_solar');
    assertRange(impactParam, 0, 1.5, 'impactParam', 'OUT_OF_RANGE');
    const nPts = Math.max(25, Math.min(301, Math.round(points)));

    if (planetRadius_rearth === null || planetRadius_rearth === undefined) {
      return createScienceResult({
        value: {
          available: false,
          reason: 'Unmeasured planetary radius (RV-only or pulsar-timing detection).',
          radiusRatio: null,
          transitDepth_ppm: null,
          midTransitFlux: 1.0,
          isTransiting: false,
          isGrazing: false,
          impactParam,
          samples: [],
        },
        unit: 'relative_flux',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        scientificLevel: 2,
        model: 'astro-transit-lightcurve',
        validRange: 'R_* > 0, R_p > 0, 0 <= b <= 1.5 (uniform stellar disc)',
        approximationNote: 'Uniform-disc circle-circle overlap unavailable without measured planetary radius.',
        sourceRef: 'Mandel & Agol (2002) uniform-disc limit; Seager & Mallen-Ornelas (2003)',
        representation: REPRESENTATIONS.OPTICAL,
      });
    }

    assertPositive(planetRadius_rearth, 'planetRadius_rearth');
    const p = (planetRadius_rearth * rEarth) / (starRadius_solar * rSun);
    const maxDepth = Math.min(1, p * p);
    const isTransiting = impactParam < 1 + p;
    const isGrazing = isTransiting && impactParam > Math.abs(1 - p);
    const halfSpanX = Math.max(0.5, (1 + p) * 1.45);

    const overlapFrac = (d) => {
      if (d >= 1 + p) return 0;
      if (d <= Math.abs(1 - p)) return p >= 1 ? 1 : p * p;
      const c1 = Math.max(-1, Math.min(1, (d * d + 1 - p * p) / (2 * d)));
      const c2 = Math.max(-1, Math.min(1, (d * d + p * p - 1) / (2 * d * p)));
      const term = (-d + 1 + p) * (d + 1 - p) * (d - 1 + p) * (d + 1 + p);
      const area = Math.acos(c1) + p * p * Math.acos(c2) - 0.5 * Math.sqrt(Math.max(0, term));
      return Math.min(1, area / Math.PI);
    };

    const samples = [];
    for (let idx = 0; idx < nPts; idx += 1) {
      const phase = -0.5 + idx / (nPts - 1);
      const x = phase * 2 * halfSpanX;
      const d = Math.hypot(x, impactParam);
      const flux = 1 - overlapFrac(d);
      samples.push({ phase, x, d, flux });
    }
    const midTransitFlux = 1 - overlapFrac(impactParam);

    return createScienceResult({
      value: {
        available: true,
        radiusRatio: p,
        halfSpanX,
        impactParam,
        isTransiting,
        isGrazing,
        midTransitFlux,
        maxDepthFrac: maxDepth,
        transitDepth_ppm: (1 - midTransitFlux) * 1e6,
        fullDepth_ppm: maxDepth * 1e6,
        samples,
      },
      unit: 'relative_flux',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'astro-transit-lightcurve',
      validRange: 'R_* > 0, R_p > 0, 0 <= b <= 1.5, phase in [-0.5, +0.5] (uniform stellar disc)',
      approximationNote: 'Exact uniform-disc two-circle occultation geometry (omits stellar limb darkening and spot crossings).',
      sourceRef: 'Mandel & Agol (2002) uniform-disc limit; Seager & Mallen-Ornelas (2003)',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  return Object.freeze({
    datasets: DATASETS,
    stars: STARS,
    exoplanets: EXOPLANETS,
    galaxies: GALAXIES,
    extremes: EXTREMES,
    events: EVENTS,
    getStar: (id) => byId(STARS, id),
    getExoplanet: (id) => byId(EXOPLANETS, id),
    getGalaxy: (id) => byId(GALAXIES, id),
    getExtreme: (id) => byId(EXTREMES, id),
    getEvent: (id) => byId(EVENTS, id),
    stefanBoltzmannLuminosity,
    stellarSurfaceGravityAndDensity,
    magnitudeDistanceModulus,
    mainSequenceLifetimeEstimate,
    stellarEvolutionTrack,
    keplerianExoplanetMetrics,
    radialVelocitySemiAmplitude,
    transitLightCurveSamples,
    degenerateCompactProfile,
    photonMessengerEnergy,
    observationAppearance,
  });
}
