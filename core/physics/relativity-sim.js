/**
 * RelativMap TIMEFLOW Stage 7 (v5.9.0) Playable Relativity, Photon Rides, Black Hole Lab & Deep-Time HZ Engine.
 * Pure, DOM-free ES module composing sr, gr, lensing, and astrophysics modules without duplication.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { assertFinite, assertNonNegative, assertPositive, assertRange, PhysicsValidationError } from '../errors.js';

const RAD2DEG = 180 / Math.PI;

export const PHOTON_PRESETS = deepFreeze([
  { id: 'sun-earth', originId: 'sun', targetId: 'earth', label: 'Sun -> Earth (8m 19s)', suggestedSpeed: 10 },
  { id: 'earth-moon', originId: 'earth', targetId: 'moon', label: 'Earth -> Moon (1.28s)', suggestedSpeed: 1 },
  { id: 'earth-mars', originId: 'earth', targetId: 'mars', label: 'Earth -> Mars (3–22 min)', suggestedSpeed: 60 },
  { id: 'sun-pluto', originId: 'sun', targetId: 'pluto', label: 'Sun -> Pluto (~5.5 hr)', suggestedSpeed: 600 },
]);

export const BLACK_HOLE_PRESETS = deepFreeze([
  {
    id: 'sun-1msun',
    name: '1 M☉ Black Hole (Sun Twin Mass)',
    mass_solar: 1.0,
    spinChi: 0.0,
    replaceSun: true,
    note: 'Identical GM = GM_sun: all planets remain on unchanged Keplerian/N-body orbits.',
  },
  {
    id: 'cygnus-x1',
    name: 'Cygnus X-1 (21.2 M☉ · Kerr a*=0.95)',
    mass_solar: 21.2,
    spinChi: 0.95,
    replaceSun: false,
    note: 'High-spin X-ray binary compact remnant with pulled-in prograde ISCO.',
  },
  {
    id: 'sgr-a-star',
    name: 'Sagittarius A* (4.3×10⁶ M☉ · Galactic Core)',
    mass_solar: 4.3e6,
    spinChi: 0.5,
    replaceSun: false,
    note: 'Milky Way supermassive black hole imaged by Event Horizon Telescope.',
  },
  {
    id: 'm87-star',
    name: 'M87* (6.5×10⁹ M☉ · Relativistic Jet Core)',
    mass_solar: 6.5e9,
    spinChi: 0.9,
    replaceSun: false,
    note: 'Horizon exceeds Pluto’s orbit (~130 AU), gentle tidal gradient at crossing.',
  },
]);

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}

function normalize3(v) {
  const m = Math.hypot(v[0], v[1], v[2]);
  if (!(m > 0)) return [0, 1, 0];
  return [v[0] / m, v[1] / m, v[2] / m];
}

export function createRelativitySimModule(constants = {}, deps = {}) {
  const { sr, gr, lensing, astrophysics } = deps;
  if (!sr || !gr || !lensing || !astrophysics) {
    throw new PhysicsValidationError(
      'MISSING_DEPENDENCY',
      'relativitySim requires sr, gr, lensing, and astrophysics modules',
    );
  }

  const c = constants.c?.value ?? 299792458;
  const auM = constants.AU?.value ?? 149597870700;
  const gmSun = constants.GM_sun?.value ?? 1.32712440018e20;
  const rSun = constants.R_sun?.value ?? 695700000;
  const pcM = constants.pc?.value ?? 3.085677581491367e16;
  const julianYearS = constants.julian_year_s?.value ?? 31557600;

  /**
   * Pure 3D Relativistic Stellar Aberration & Doppler factor for source direction `dirUnit`
   * viewed by an observer moving at speed `beta` along `headingUnit`.
   * Exact Lorentz boost preserving |aberratedUnit| === 1 in Float64.
   */
  function aberrateDirection(dirUnit, headingUnit, beta = 0) {
    assertRange(beta, 0, 0.999999, 'beta', 'OUT_OF_RANGE');
    const n = normalize3(dirUnit);
    const h = normalize3(headingUnit);
    if (beta === 0) {
      return { aberratedDir: n, dopplerFactor: 1, cosThetaObs: n[0] * h[0] + n[1] * h[1] + n[2] * h[2], cosThetaApparent: n[0] * h[0] + n[1] * h[1] + n[2] * h[2] };
    }
    const eta = sr._math.rawRapidityFromBeta(beta);
    const gamma = sr._math.rawGammaFromRapidity(eta);
    const mu = Math.max(-1, Math.min(1, n[0] * h[0] + n[1] * h[1] + n[2] * h[2]));
    const denom = 1 + beta * mu;
    const muPrime = (mu + beta) / denom;
    const invGammaDenom = 1 / (gamma * denom);
    const px = n[0] - mu * h[0];
    const py = n[1] - mu * h[1];
    const pz = n[2] - mu * h[2];
    const raw = [
      muPrime * h[0] + px * invGammaDenom,
      muPrime * h[1] + py * invGammaDenom,
      muPrime * h[2] + pz * invGammaDenom,
    ];
    const aberratedDir = normalize3(raw);
    const dopplerFactor = gamma * denom;
    return {
      aberratedDir,
      dopplerFactor,
      cosThetaObs: mu,
      cosThetaApparent: muPrime,
    };
  }

  /**
   * "Follow a Photon" (1c) wave-packet pulse propagator between two 3D positions.
   */
  function evaluatePhotonPulse({
    originPos_m,
    targetPos_m,
    elapsed_s = 0,
    includeShapiro = true,
    originName = 'Sun',
    targetName = 'Earth',
    rSun_m = rSun,
    gmSun_m3s2 = gmSun,
    samples = 36,
  } = {}) {
    if (!isVec3(originPos_m) || !isVec3(targetPos_m)) {
      throw new PhysicsValidationError('INVALID_STATE_VEC', 'originPos_m and targetPos_m must be 3-vectors');
    }
    assertNonNegative(elapsed_s, 'elapsed_s');

    const dx = targetPos_m[0] - originPos_m[0];
    const dy = targetPos_m[1] - originPos_m[1];
    const dz = targetPos_m[2] - originPos_m[2];
    const distance_m = Math.hypot(dx, dy, dz);
    assertPositive(distance_m, 'distance_m');

    const vacuumTime_s = distance_m / c;
    const progress = Math.max(0, Math.min(1, elapsed_s / vacuumTime_s));
    const pulsePos_m = [
      originPos_m[0] + dx * progress,
      originPos_m[1] + dy * progress,
      originPos_m[2] + dz * progress,
    ];
    const traveled_m = distance_m * progress;
    const remaining_s = Math.max(0, vacuumTime_s - elapsed_s);

    // Closest distance from Sun [0, 0, 0] along finite segment [origin -> target]
    const dotSeg = -(originPos_m[0] * dx + originPos_m[1] * dy + originPos_m[2] * dz);
    const tClosest = dotSeg / (distance_m * distance_m);
    const tClamped = Math.max(0, Math.min(1, tClosest));
    const cx = originPos_m[0] + dx * tClamped;
    const cy = originPos_m[1] + dy * tClamped;
    const cz = originPos_m[2] + dz * tClamped;
    const minSunDist_m = Math.hypot(cx, cy, cz);
    const r1 = Math.hypot(originPos_m[0], originPos_m[1], originPos_m[2]);
    const r2 = Math.hypot(targetPos_m[0], targetPos_m[1], targetPos_m[2]);
    const passesSunSide = tClosest > 0.02 && tClosest < 0.98 && r1 > rSun_m && r2 > rSun_m;
    const occultedBySun = passesSunSide && minSunDist_m <= rSun_m;

    let shapiroExcess_s = 0;
    let limbDeflection_arcsec = 0;
    if (includeShapiro && passesSunSide && minSunDist_m > rSun_m) {
      shapiroExcess_s = gr.shapiroDelay(r1, r2, minSunDist_m, gmSun_m3s2).value.oneWay_s;
      limbDeflection_arcsec = gr.solarLightDeflection(minSunDist_m, gmSun_m3s2).value.deflection_arcsec;
    }

    const nPts = Math.max(8, Math.min(64, Math.trunc(samples)));
    const pointsHelio_m = [];
    for (let i = 0; i <= nPts; i += 1) {
      const f = i / nPts;
      pointsHelio_m.push([
        originPos_m[0] + dx * f,
        originPos_m[1] + dy * f,
        originPos_m[2] + dz * f,
      ]);
    }

    return createScienceResult({
      value: {
        originName,
        targetName,
        originPos_m: [...originPos_m],
        targetPos_m: [...targetPos_m],
        pulsePos_m,
        progress,
        arrived: progress >= 1,
        distance_m,
        distance_km: distance_m / 1000,
        distance_AU: distance_m / auM,
        traveled_m,
        traveled_AU: traveled_m / auM,
        elapsed_s,
        vacuumTime_s,
        remaining_s,
        passesSunSide,
        occultedBySun,
        impactParameter_rSun: minSunDist_m / rSun_m,
        shapiroExcess_s,
        shapiroExcess_us: shapiroExcess_s * 1e6,
        limbDeflection_arcsec,
        pointsHelio_m,
      },
      unit: 's',
      tier: shapiroExcess_s > 0 ? ACCURACY_TIERS.WEAK_FIELD_APPROX : ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: shapiroExcess_s > 0 ? 'photon-pulse-1c-shapiro-gr' : 'photon-pulse-1c-null-ray',
      validRange: 'Flat/weak-field vacuum light ray c = 299,792,458 m/s between two J2000 positions',
      approximationNote: shapiroExcess_s > 0
        ? 'Displays instantaneous straight chord plus 1PN solar Shapiro coordinate lag & gravitational bending.'
        : 'Exact vacuum null ray progress d = c * dt.',
      sourceRef: 'Taylor & Wheeler; Shapiro (1964) PRL 13, 789',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Evaluate Schwarzschild / Kerr Black Hole Lab parameters + Einstein lensing halo.
   */
  function evaluateBlackHoleLab({
    presetId = 'sun-1msun',
    mass_solar = null,
    spinChi = null,
    probeRadius_m = null,
    dLens_m = auM,
    dSource_m = 1000 * pcM,
  } = {}) {
    const preset = BLACK_HOLE_PRESETS.find((p) => p.id === presetId) ?? BLACK_HOLE_PRESETS[0];
    const effMassSolar = mass_solar !== null ? Number(mass_solar) : preset.mass_solar;
    const effSpin = spinChi !== null ? Number(spinChi) : preset.spinChi;
    assertPositive(effMassSolar, 'mass_solar');
    assertRange(effSpin, 0, 0.998, 'spinChi', 'OUT_OF_RANGE');

    const mu_m3s2 = effMassSolar * gmSun;
    const kerr = gr.kerrBlackHoleProfile(mu_m3s2, effSpin).value;
    const rs_m = kerr.rs_m;
    const defaultProbeR = Math.max(kerr.progradeIsco_m * 1.1, rs_m * 3.2);
    const rProbe = probeRadius_m !== null ? Number(probeRadius_m) : (preset.id === 'sun-1msun' ? auM : defaultProbeR);
    assertPositive(rProbe, 'probeRadius_m');

    const insideHorizon = rProbe <= kerr.rPlus_m;
    let dtauOverDtInf = 0;
    let orbitalPeriod_s = null;
    let circularSpeed_ms = null;
    if (!insideHorizon && rProbe > rs_m) {
      const orbProf = gr.orbitalAndEscapeProfile(rProbe, mu_m3s2).value;
      dtauOverDtInf = orbProf.dtauOverDtInf;
      orbitalPeriod_s = orbProf.orbitalPeriod_s;
      circularSpeed_ms = orbProf.circularSpeed_ms;
    }

    const tidal = gr.tidalAccelerationAtRadius(mu_m3s2, Math.max(rProbe, kerr.rPlus_m * 1.001), 2.0).value;
    const lens = lensing.einsteinRadiusArcsec({
      gm_m3s2: mu_m3s2,
      dLens_m: Math.max(1e6, dLens_m),
      dSource_m: Math.max(Math.max(1e6, dLens_m) * 2, dSource_m),
    }).value;

    return createScienceResult({
      value: {
        presetId: preset.id,
        name: effMassSolar === preset.mass_solar ? preset.name : `Custom ${effMassSolar.toExponential(2)} M☉ Black Hole`,
        replaceSun: Boolean(preset.replaceSun && Math.abs(effMassSolar - 1.0) < 1e-6),
        mass_solar: effMassSolar,
        spinChi: effSpin,
        mu_m3s2,
        rs_m,
        rs_km: rs_m / 1000,
        rs_AU: rs_m / auM,
        rPlus_m: kerr.rPlus_m,
        photonSphere_m: kerr.progradePhoton_m,
        isco_m: kerr.progradeIsco_m,
        iscoFactor: kerr.progradeIscoFactor,
        probeRadius_m: rProbe,
        probeOverRs: rProbe / rs_m,
        insideHorizon,
        dtauOverDtInf,
        circularSpeed_ms,
        orbitalPeriod_s,
        tidalAccel2m_g: tidal.accelDiff_g,
        spaghettifiesOutsideHorizon: tidal.spaghettifiesOutsideHorizon,
        einsteinRadius_arcsec: lens.thetaE_arcsec,
        shadowCriticalImpact_m: kerr.progradePhotonFactor > 0 ? Math.sqrt(27) * (0.5 * rs_m) : 2.598 * rs_m,
        earthOrbitInvariant: Math.abs(effMassSolar - 1.0) < 1e-9,
      },
      unit: 'm',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'gr-kerr-blackhole-lab',
      validRange: 'Stationary Kerr black hole 0 <= a* <= 0.998; exterior r > r_+',
      approximationNote: Math.abs(effMassSolar - 1.0) < 1e-6
        ? 'Replacing the Sun with a 1 M☉ Black Hole changes solar light & horizon radius (r_s ≈ 2.95 km) while leaving all planetary GM/r² orbits unchanged.'
        : 'Exact Boyer-Lindquist horizon/ISCO/photon radii + Schwarzschild clock dilation & thin-lens Einstein ring scale.',
      sourceRef: 'Schwarzschild (1916); Kerr (1963); Bardeen-Press-Teukolsky (1972)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  /**
   * Evaluate Relativistic Flight state (0..0.995c) for Cockpit HUD & aberration shader uniforms.
   */
  function evaluateRelativisticFlight({ beta = 0, headingUnit = [0, 1, 0], targetDirUnit = [1, 0, 0] } = {}) {
    assertRange(beta, 0, 0.999999, 'beta', 'OUT_OF_RANGE');
    const h = normalize3(headingUnit);
    const eta = sr._math.rawRapidityFromBeta(beta);
    const gamma = sr._math.rawGammaFromRapidity(eta);
    const oneMinusBeta = sr._math.rawOneMinusBetaFromRapidity(eta);
    const abPerp = aberrateDirection(targetDirUnit, h, beta);
    const headAngleDeg = Math.acos(Math.max(-1, Math.min(1, abPerp.cosThetaApparent))) * RAD2DEG;
    const obsAngleDeg = Math.acos(Math.max(-1, Math.min(1, abPerp.cosThetaObs))) * RAD2DEG;

    return createScienceResult({
      value: {
        beta,
        eta,
        gamma,
        oneMinusBeta,
        clockRateRatio: 1 / gamma,
        headingUnit: h,
        dopplerBow: gamma * (1 + beta),
        dopplerStern: gamma * (1 - beta),
        perpStarOrigDeg: obsAngleDeg,
        perpStarApparentDeg: headAngleDeg,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 1,
      model: 'sr-cockpit-aberration-doppler',
      validRange: 'Special Relativistic inertial boost 0 <= beta < 0.999999 via rapidity',
      approximationNote: 'Exact cancellation-free Lorentz stellar aberration & relativistic Doppler beaming; starfield compresses forward into the bow.',
      sourceRef: 'Einstein (1905); McKinley (1979) Am. J. Phys.',
      representation: REPRESENTATIONS.CALCULATION,
    });
  }

  /**
   * Deep-Time Solar Habitable-Zone Evolution coupled directly to astrophysics.stellarEvolutionTrack(1.0).
   */
  function evaluateSolarHabitableZone({ age_Gyr = 4.57 } = {}) {
    assertRange(age_Gyr, 0.01, 12.2, 'age_Gyr', 'OUT_OF_RANGE');
    const track = astrophysics.stellarEvolutionTrack(1.0).value;

    // Anchor physically grounded solar evolution milestones derived with track stages:
    // ZAMS (0.01) -> Faint Young Sun (0.7) -> Present G2V (4.57) -> Subgiant (10.5) -> RGB Tip (12.0) -> WD (12.2)
    let phaseLabel = 'G2V Main Sequence';
    let luminosity_solar = 1.0;
    let radius_solar = 1.0;
    let teff_K = 5772;

    if (age_Gyr <= 4.57) {
      const f = age_Gyr / 4.57;
      luminosity_solar = 0.70 + 0.30 * f;
      radius_solar = 0.88 + 0.12 * f;
      teff_K = 5620 + 152 * f;
      phaseLabel = age_Gyr < 1.5 ? 'Faint Young Sun (Early MS)' : 'G2V Main Sequence';
    } else if (age_Gyr <= 10.0) {
      const f = (age_Gyr - 4.57) / (10.0 - 4.57);
      luminosity_solar = 1.0 + 1.25 * Math.pow(f, 1.7);
      radius_solar = 1.0 + 0.55 * Math.pow(f, 1.6);
      teff_K = 5772 - 190 * f;
      phaseLabel = age_Gyr > 8.5 ? 'Late Main Sequence (Warming)' : 'G2V Main Sequence';
    } else if (age_Gyr <= 11.4) {
      const f = (age_Gyr - 10.0) / 1.4;
      luminosity_solar = 2.25 + 18.0 * Math.pow(f, 2.0);
      radius_solar = 1.55 + 6.5 * Math.pow(f, 2.0);
      teff_K = 5580 - 1400 * f;
      phaseLabel = 'Subgiant Branch';
    } else if (age_Gyr <= 12.05) {
      const rgbStage = track.stages.find((s) => s.phase.includes('Red Giant')) ?? { rSolar: 80, lSolar: 1200, teff_K: 3400 };
      const f = Math.min(1, (age_Gyr - 11.4) / 0.65);
      luminosity_solar = 20.25 + (rgbStage.lSolar - 20.25) * Math.pow(f, 2.0);
      radius_solar = 8.05 + (rgbStage.rSolar - 8.05) * Math.pow(f, 2.0);
      teff_K = 4180 + (rgbStage.teff_K - 4180) * f;
      phaseLabel = 'Red Giant Branch (RGB)';
    } else {
      const wdStage = track.stages.find((s) => s.phase.includes('White Dwarf')) ?? { rSolar: 0.012, lSolar: 0.05, teff_K: 25000 };
      luminosity_solar = wdStage.lSolar;
      radius_solar = wdStage.rSolar;
      teff_K = wdStage.teff_K;
      phaseLabel = 'Carbon–Oxygen White Dwarf Remnant';
    }

    const sqrtL = Math.sqrt(Math.max(1e-6, luminosity_solar));
    const hzInner_AU = 0.95 * sqrtL;
    const hzOuter_AU = 1.67 * sqrtL;
    const radius_AU = (radius_solar * rSun) / auM;
    const teqEarth_K = 255 * Math.pow(luminosity_solar, 0.25);
    const teqMars_K = teqEarth_K / Math.sqrt(1.52368);

    const earthInsideHz = 1.0 >= hzInner_AU && 1.0 <= hzOuter_AU;
    const marsInsideHz = 1.52368 >= hzInner_AU && 1.52368 <= hzOuter_AU;
    const earthStatus = radius_AU >= 0.98
      ? 'Engulfed/Tidal Disruption'
      : earthInsideHz
        ? 'Inside Conservative Habitable Zone'
        : 1.0 < hzInner_AU
          ? 'Runaway Greenhouse (Inner Edge)'
          : 'Glaciated (Outer Edge)';

    return createScienceResult({
      value: {
        age_Gyr,
        phaseLabel,
        luminosity_solar,
        radius_solar,
        radius_AU,
        teff_K,
        hzInner_AU,
        hzOuter_AU,
        teqEarth_K,
        teqMars_K,
        earthInsideHz,
        marsInsideHz,
        earthStatus,
        remnantSummary: track.remnant,
      },
      unit: 'AU',
      tier: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
      scientificLevel: 5,
      model: 'solar-deep-time-habitable-zone',
      validRange: '0.01 <= age_Gyr <= 12.2 Gyr illustrative 1.0 M☉ stellar track',
      approximationNote: 'Pairs astrophysics.stellarEvolutionTrack(1.0) with Kopparapu square-root insolation bounds (0.95–1.67 AU scaled by sqrt(L)).',
      sourceRef: 'Sackmann, Boothroyd & Kraemer (1993); Kopparapu et al. (2013)',
      representation: REPRESENTATIONS.MODEL,
      exaggerationFactor: 1,
    });
  }

  return Object.freeze({
    photonPresets: PHOTON_PRESETS,
    blackHolePresets: BLACK_HOLE_PRESETS,
    aberrateDirection,
    evaluatePhotonPulse,
    evaluateBlackHoleLab,
    evaluateRelativisticFlight,
    evaluateSolarHabitableZone,
  });
}
