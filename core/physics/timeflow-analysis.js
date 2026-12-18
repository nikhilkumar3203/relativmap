/**
 * RelativMap TIMEFLOW Stage TF-5 Analysis Module (pure, DOM-free).
 * Provides:
 *  - Authoritative documented astronomical event catalog accessor
 *  - Local Opposition / Conjunction / Elongation / Quadrature alignment scanner
 *  - Orbital Resonance analyzer (Galilean 4:2:1 Laplace lock, Neptune-Pluto 3:2, Jupiter-Saturn 5:2, Kirkwood gaps)
 *  - Deep-Time Secular Chaos & Solar Evolution evaluator coupled to astrophysics.stellarEvolutionTrack(1.0)
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { assertFinite, assertRange, PhysicsValidationError } from '../errors.js';

const DEG_PER_RAD = 180 / Math.PI;
const PLANET_AND_DWARF_ORDER = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
const SCAN_PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

function norm360(deg) {
  return ((deg % 360) + 360) % 360;
}

function eclipticLonDeg(vec) {
  return norm360(Math.atan2(vec[1], vec[0]) * DEG_PER_RAD);
}

function angularSeparationDeg(aVec, bVec) {
  const la = Math.hypot(aVec[0], aVec[1], aVec[2]);
  const lb = Math.hypot(bVec[0], bVec[1], bVec[2]);
  if (la <= 0 || lb <= 0) return 0;
  const dot = (aVec[0] * bVec[0] + aVec[1] * bVec[1] + aVec[2] * bVec[2]) / (la * lb);
  return Math.acos(Math.max(-1, Math.min(1, dot))) * DEG_PER_RAD;
}

export function createTimeflowAnalysisModule(constants, timeflowCatalog = {}, deps = {}) {
  const { time, ephemeris, astrophysics, gr = null } = deps;
  if (!time || !ephemeris || !astrophysics) {
    throw new PhysicsValidationError('MISSING_DEPENDENCY', 'timeflowAnalysis requires time, ephemeris, and astrophysics modules');
  }

  const auM = constants.AU?.value ?? 149597870700;
  const cMs = constants.c?.value ?? 299792458;
  const c2 = cMs * cMs;
  const dayS = constants.day_s?.value ?? 86400;
  const rSunM = constants.R_sun?.value ?? 695700000;
  const gmSun = constants.GM_sun?.value ?? 1.3271244e20;
  const gmEarth = constants.GM_earth?.value ?? 3.986004418e14;
  const rEarthMean = constants.R_earth_mean?.value ?? 6371000;
  const events = deepFreeze(Array.isArray(timeflowCatalog.events) ? timeflowCatalog.events : []);

  /**
   * List curated documented Solar System & mission astronomical events.
   */
  function listEvents({ category = 'all' } = {}) {
    if (!category || category === 'all') return events;
    return events.filter((ev) => ev.category === category);
  }

  /**
   * Scan solar elongations, oppositions, quadratures, inferior/superior conjunctions,
   * and apparent pairwise planetary conjunctions at a given TDB epoch.
   */
  function scanAlignments(tdbInput) {
    const snap = ephemeris.getAllStatesAtEpoch(tdbInput, { frameOrigin: 'helio' }).value;
    const conv = time.convertFromTdb(tdbInput);
    const bMap = snap.bodies;
    const earth = bMap.earth;
    if (!earth) {
      throw new PhysicsValidationError('MISSING_BODY', 'Earth state missing for alignment scan');
    }

    const toSunFromEarth = [-earth.rVec[0], -earth.rVec[1], -earth.rVec[2]];
    const planetaryElongations = [];
    const oppositions = [];
    const solarConjunctions = [];
    const quadratures = [];
    const geoDirs = new Map();

    for (const id of PLANET_AND_DWARF_ORDER) {
      const st = bMap[id];
      if (!st) continue;
      const meta = ephemeris.getBody(id);
      if (id === 'earth') {
        geoDirs.set(id, toSunFromEarth);
        continue;
      }
      const vecGeo = [st.rVec[0] - earth.rVec[0], st.rVec[1] - earth.rVec[1], st.rVec[2] - earth.rVec[2]];
      geoDirs.set(id, vecGeo);
      const elongDeg = angularSeparationDeg(toSunFromEarth, vecGeo);
      const distGeoAU = Math.hypot(vecGeo[0], vecGeo[1], vecGeo[2]) / auM;
      const helioLonDeg = eclipticLonDeg(st.rVec);
      const isInner = st.heliocentricDist_AU < earth.heliocentricDist_AU;

      let phaseTag = 'Normal Configuration';
      if (elongDeg >= 165) {
        phaseTag = 'Opposition';
        oppositions.push({ id, name: meta.name, elongation_deg: elongDeg, distance_AU: distGeoAU });
      } else if (elongDeg <= 15) {
        if (isInner) {
          phaseTag = distGeoAU < earth.heliocentricDist_AU ? 'Inferior Conjunction' : 'Superior Conjunction';
        } else {
          phaseTag = 'Superior Conjunction';
        }
        solarConjunctions.push({ id, name: meta.name, kind: phaseTag, elongation_deg: elongDeg, distance_AU: distGeoAU });
      } else if (Math.abs(elongDeg - 90) <= 10) {
        phaseTag = 'Quadrature (~90°)';
        quadratures.push({ id, name: meta.name, elongation_deg: elongDeg, distance_AU: distGeoAU });
      }

      planetaryElongations.push({
        id,
        name: meta.name,
        kind: meta.kind,
        elongation_deg: elongDeg,
        heliocentricLon_deg: helioLonDeg,
        geocentricDist_AU: distGeoAU,
        heliocentricDist_AU: st.heliocentricDist_AU,
        phaseTag,
      });
    }

    // Geocentric pairwise angular separations (detects visual great conjunctions like 2020 Jup-Sat ~0.10 deg)
    const geocentricPairings = [];
    for (let i = 0; i < SCAN_PLANETS.length; i += 1) {
      for (let j = i + 1; j < SCAN_PLANETS.length; j += 1) {
        const idA = SCAN_PLANETS[i];
        const idB = SCAN_PLANETS[j];
        const dirA = geoDirs.get(idA);
        const dirB = geoDirs.get(idB);
        if (!dirA || !dirB) continue;
        const sepDeg = angularSeparationDeg(dirA, dirB);
        geocentricPairings.push({
          idA,
          idB,
          nameA: ephemeris.getBody(idA).name,
          nameB: ephemeris.getBody(idB).name,
          geocentricSep_deg: sepDeg,
          isCloseConjunction: sepDeg <= 5.0,
        });
      }
    }
    geocentricPairings.sort((a, b) => a.geocentricSep_deg - b.geocentricSep_deg);

    // Closest heliocentric longitude pairings (for Earth-independent alignment context)
    const earthHelioLon = eclipticLonDeg(earth.rVec);
    const closestApparent = geocentricPairings[0] ?? null;

    return createScienceResult({
      value: {
        jdTdb: snap.jdTdb,
        utcIso: conv.utcOrUt1.iso,
        earthHelioLon_deg: earthHelioLon,
        planetaryElongations,
        geocentricPairings: geocentricPairings.slice(0, 8),
        closestApparent,
        oppositions,
        solarConjunctions,
        quadratures,
      },
      unit: 'deg',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'timeflow-alignment-scanner',
      validRange: 'Standish/ELP2000 planetary scan across -3000 CE to +3000 CE',
      approximationNote: 'Uses Standish mean-to-J2000 osculating vectors for elongation and apparent geocentric pair angular distance.',
      sourceRef: 'Standish (1992) / Explanatory Supplement to the Astronomical Almanac',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Analyze Solar System orbital mean-motion resonances at epoch tdbInput.
   */
  function analyzeResonances(tdbInput) {
    const snap = ephemeris.getAllStatesAtEpoch(tdbInput, { frameOrigin: 'helio' }).value;
    const bMap = snap.bodies;

    const getPeriodDays = (id) => {
      const m = ephemeris.getBody(id);
      if (m.elements?.period_days) return m.elements.period_days;
      if (m.elements?.a_AU) {
        const aM = Math.abs(m.elements.a_AU) * auM;
        return (2 * Math.PI * Math.sqrt((aM * aM * aM) / gmSun)) / 86400;
      }
      if (m.elements?.LDot) return (360 * 36525) / Math.abs(m.elements.LDot);
      return 365.2569;
    };

    const lonIo = bMap.io?.rRel_m ? eclipticLonDeg(bMap.io.rRel_m) : 0;
    const lonEu = bMap.europa?.rRel_m ? eclipticLonDeg(bMap.europa.rRel_m) : 0;
    const lonGa = bMap.ganymede?.rRel_m ? eclipticLonDeg(bMap.ganymede.rRel_m) : 0;
    const laplacePhaseDeg = norm360(lonIo - 3 * lonEu + 2 * lonGa);

    const pIo = getPeriodDays('io');
    const pEu = getPeriodDays('europa');
    const pGa = getPeriodDays('ganymede');

    const pNep = getPeriodDays('neptune');
    const pPlu = getPeriodDays('pluto');
    const lonNep = bMap.neptune ? eclipticLonDeg(bMap.neptune.rVec) : 0;
    const lonPlu = bMap.pluto ? eclipticLonDeg(bMap.pluto.rVec) : 0;
    const omegaBarPluto = ephemeris.getBody('pluto').elements?.omega_deg
      ? ephemeris.getBody('pluto').elements.Omega_deg + ephemeris.getBody('pluto').elements.omega_deg
      : 224.0;
    const nepPluResArgDeg = norm360(3 * lonPlu - 2 * lonNep - omegaBarPluto);

    const pJup = getPeriodDays('jupiter');
    const pSat = getPeriodDays('saturn');
    const aJupAU = ephemeris.getBody('jupiter').elements?.a_AU ?? 5.203;
    const kirkwood31AU = aJupAU * Math.pow(1 / 3, 2 / 3);
    const kirkwood52AU = aJupAU * Math.pow(2 / 5, 2 / 3);
    const kirkwood21AU = aJupAU * Math.pow(1 / 2, 2 / 3);

    const resonances = [
      {
        id: 'galilean-laplace',
        title: 'Galilean Moons Laplace Lock (4 : 2 : 1)',
        ratioText: `${(pGa / pIo).toFixed(3)} : ${(pGa / pEu).toFixed(3)} : 1 (periods ${pIo.toFixed(2)} d / ${pEu.toFixed(2)} d / ${pGa.toFixed(2)} d)`,
        livePhase_deg: laplacePhaseDeg,
        phaseLabel: 'Φ_L = λ_Io − 3λ_Eu + 2λ_Ga (librates ~180° in real tidal lock)',
        focusId: 'jupiter',
        camPreset: 'jovian-system',
        physicalNote: 'Circular mean elements approximate real tidal libration around 180°; inner Europa/Io tidal heating powers volcanism & subsurface oceans.',
      },
      {
        id: 'neptune-pluto',
        title: 'Neptune : Pluto Protection Lock (3 : 2)',
        ratioText: `P_Pluto / P_Neptune = ${(pPlu / pNep).toFixed(4)} (${(pPlu / 365.25).toFixed(1)} yr / ${(pNep / 365.25).toFixed(1)} yr)`,
        livePhase_deg: nepPluResArgDeg,
        phaseLabel: 'φ_3:2 = 3λ_Pluto − 2λ_Neptune − ϖ_Pluto',
        focusId: 'pluto',
        camPreset: 'outer-system',
        physicalNote: 'Whenever Pluto crosses inside Neptune’s 30.1 AU distance at perihelion (29.7 AU), their 3:2 libration keeps Neptune ≥ 90° away.',
      },
      {
        id: 'jupiter-saturn-5-2',
        title: 'Jupiter : Saturn Great Inequality (~5 : 2)',
        ratioText: `P_Saturn / P_Jupiter = ${(pSat / pJup).toFixed(4)} (${(pSat / 365.25).toFixed(2)} yr / ${(pJup / 365.25).toFixed(2)} yr)`,
        livePhase_deg: norm360(5 * eclipticLonDeg(bMap.saturn.rVec) - 2 * eclipticLonDeg(bMap.jupiter.rVec)),
        phaseLabel: 'Near-resonant angular slip (period ~883 yr)',
        focusId: 'jupiter',
        camPreset: 'outer-system',
        physicalNote: 'Near-commensurate 5:2 beats modulate Jupiter and Saturn longitudes smoothly over an ~883-year cycle.',
      },
      {
        id: 'kirkwood-gaps',
        title: 'Main Asteroid Belt Kirkwood Gaps (3:1, 5:2, 2:1)',
        ratioText: `Gaps at ${kirkwood31AU.toFixed(2)} AU (3:1), ${kirkwood52AU.toFixed(2)} AU (5:2), ${kirkwood21AU.toFixed(2)} AU (2:1)`,
        livePhase_deg: eclipticLonDeg(bMap.ceres.rVec),
        phaseLabel: `Ceres ${ephemeris.getBody('ceres').elements.a_AU.toFixed(2)} AU & Vesta ${ephemeris.getBody('vesta').elements.a_AU.toFixed(2)} AU live between gaps`,
        focusId: 'ceres',
        camPreset: 'solar-overview',
        physicalNote: 'Resonant Jovian kicks pump eccentricities inside Kirkwood gaps until asteroids cross Mars/Earth orbits; Ceres & Vesta survive outside the unstable bands.',
      },
    ];

    return createScienceResult({
      value: {
        jdTdb: snap.jdTdb,
        pEuOverPIo: pEu / pIo,
        pGaOverPIo: pGa / pIo,
        laplacePhaseDeg,
        nepPluRatio: pPlu / pNep,
        jupSatRatio: pSat / pJup,
        kirkwoodAU: { r31: kirkwood31AU, r52: kirkwood52AU, r21: kirkwood21AU },
        resonances,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'timeflow-orbital-resonances',
      validRange: 'Osculating and mean orbital commensurabilities from Standish & catalog periods',
      approximationNote: 'Mean-motion periods from catalog Kepler elements quantify exact commensurabilities; non-coupled circular Moon/Pluto series show linear drift relative to true tidal libration.',
      sourceRef: 'Peale (1976) Annu. Rev. Astron. Astrophys. 14; Murray & Dermott (1999)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Evaluate Solar System Lyapunov Chaos uncertainty envelope & coupled Solar evolution
   * (using astrophysics.stellarEvolutionTrack(1.0) + Gough 1981 MS brightening).
   * @param {number} yearOffsetFromJ2000 years relative to J2000 (-4.5e9 to +1.0e10)
   */
  function evaluateSecularChaos(yearOffsetFromJ2000 = 0) {
    assertFinite(yearOffsetFromJ2000, 'yearOffsetFromJ2000');
    assertRange(yearOffsetFromJ2000, -4.5e9, 1.0e10, 'yearOffsetFromJ2000', 'OUT_OF_RANGE');

    const LYAPUNOV_YR = 5.0e6;
    const absY = Math.abs(yearOffsetFromJ2000);
    const efolds = Math.min(20, absY / LYAPUNOV_YR);

    // Phase divergence: deterministic precision for |dt| <= 3000 yr, exponential divergence toward full 360 deg ring beyond ~5-15 Myr
    let regimeId = 'precision-ephemeris';
    let deterministicPhasesValid = true;
    let showChaosRings = false;
    let phaseSpread_deg = 0;

    if (absY <= 3000) {
      regimeId = 'precision-ephemeris';
      phaseSpread_deg = 0.001 * (absY / 3000);
    } else if (absY <= LYAPUNOV_YR) {
      regimeId = 'extrapolated-secular';
      deterministicPhasesValid = false;
      showChaosRings = absY >= 1e5;
      phaseSpread_deg = Math.min(45, 0.25 * Math.pow(absY / 1e4, 0.85));
    } else {
      regimeId = 'chaotic-ring';
      deterministicPhasesValid = false;
      showChaosRings = true;
      phaseSpread_deg = Math.min(360, 45 * Math.exp(Math.min(2.5, (absY - LYAPUNOV_YR) / (4.5e6))));
    }

    // Coupled Solar Evolution from canonical astrophysics.stellarEvolutionTrack(1.0)
    const track = astrophysics.stellarEvolutionTrack(1.0).value;
    const currentSolarAge_Gyr = 4.60;
    const solarAge_Gyr = Math.max(0.01, currentSolarAge_Gyr + yearOffsetFromJ2000 / 1e9);

    let solarPhase = 'Main Sequence (Core H Fusion)';
    let solarLuminosity_L = 1.0;
    let solarRadius_R = 1.0;
    let solarTeff_K = 5772;
    let solarMass_M = 1.0;
    let innerOrbitNote = 'Mercury (0.39 AU), Venus (0.72 AU), and Earth (1.00 AU) remain well outside Sun photosphere (0.00465 AU).';

    if (solarAge_Gyr < 0.05) {
      const hayashi = track.stages[0];
      solarPhase = hayashi.phase;
      solarLuminosity_L = hayashi.lSolar;
      solarRadius_R = hayashi.rSolar;
      solarTeff_K = hayashi.teff_K;
    } else if (solarAge_Gyr <= 10.0) {
      solarPhase = track.stages[1].phase;
      // Gough (1981) main-sequence solar luminosity curve anchored at L(4.60 Gyr) = 1.0 L_sun
      const tauRatio = solarAge_Gyr / currentSolarAge_Gyr;
      solarLuminosity_L = 1 / (1 + 0.4 * (1 - tauRatio));
      // Modest MS radius increase (~1 + 0.08 * (t - 4.6)/5.4 after ZAMS)
      solarRadius_R = Math.max(0.89, 0.89 + 0.11 * tauRatio + (solarAge_Gyr > 4.6 ? 0.35 * Math.pow((solarAge_Gyr - 4.6) / 5.4, 1.5) : 0));
      solarTeff_K = 5772 * Math.pow(solarLuminosity_L / (solarRadius_R * solarRadius_R), 0.25);
      if (yearOffsetFromJ2000 >= 1.0e9) {
        innerOrbitNote = `Moist-greenhouse onset: Solar luminosity reaches ${solarLuminosity_L.toFixed(2)} L_sun (~+${((solarLuminosity_L - 1) * 100).toFixed(0)}% above 2025).`;
      }
    } else if (solarAge_Gyr <= 11.8) {
      const rgb = track.stages[2];
      const frac = Math.min(1, (solarAge_Gyr - 10.0) / 1.8);
      solarPhase = rgb.phase;
      // Smoothly ramp from MS exit (~2.2 L_sun, ~1.4 R_sun) up through RGB/AGB envelope from astrophysics track
      solarLuminosity_L = 2.2 + (rgb.lSolar * (1 + 1.1 * frac) - 2.2) * Math.pow(frac, 1.6);
      solarRadius_R = 1.4 + (rgb.rSolar * (1 + 1.3 * frac) - 1.4) * Math.pow(frac, 1.6);
      solarTeff_K = rgb.teff_K;
      solarMass_M = 1.0 - 0.35 * frac;
      const rAU = (solarRadius_R * rSunM) / auM;
      const earthExpandedAU = 1.0 / solarMass_M;
      innerOrbitNote = `Red Giant Sun radius reaches ~${rAU.toFixed(2)} AU (Mercury & Venus engulfed; adiabatic mass loss expands Earth's orbit to ~${earthExpandedAU.toFixed(2)} AU — survival finely balanced).`;
    } else {
      const wd = track.stages[4];
      solarPhase = wd.phase;
      solarLuminosity_L = wd.lSolar;
      solarRadius_R = wd.rSolar;
      solarTeff_K = wd.teff_K;
      solarMass_M = track.remnantMassSolar;
      const remExp = (1.0 / solarMass_M).toFixed(2);
      innerOrbitNote = `Post-Planetary Nebula C-O White Dwarf (${solarMass_M.toFixed(3)} M_sun): surviving outer planets migrate ~${remExp}× wider in semi-major axis.`;
    }

    const solarRadius_AU = (solarRadius_R * rSunM) / auM;
    const isVisualChaos = absY > LYAPUNOV_YR;

    return createScienceResult({
      value: {
        yearOffsetFromJ2000,
        absYears: absY,
        lyapunovHorizonYr: LYAPUNOV_YR,
        efolds,
        regimeId,
        deterministicPhasesValid,
        showChaosRings,
        phaseSpread_deg,
        solarAge_Gyr,
        solarPhase,
        solarLuminosity_L,
        solarRadius_R,
        solarRadius_AU,
        solarTeff_K,
        solarMass_M,
        innerOrbitNote,
      },
      unit: 'yr',
      tier: isVisualChaos ? ACCURACY_TIERS.EDUCATIONAL_VISUAL : ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: isVisualChaos ? 5 : 3,
      exaggerationFactor: isVisualChaos ? 1 : undefined,
      model: 'timeflow-secular-chaos-evolution',
      validRange: '-4.5 Gyr <= dt <= +10.0 Gyr (Faint Young Sun through White Dwarf)',
      approximationNote: 'Deterministic planetary longitudes break down across the ~5 Myr Lyapunov horizon (Laskar 1989/2009); rendered beyond 5 Myr explicitly as orbital phase-uncertainty rings coupled to astrophysics.stellarEvolutionTrack(1.0).',
      sourceRef: 'Laskar (1989) Nature 338; Laskar & Gastineau (2009); Gough (1981); Kalirai et al. (2008)',
      representation: isVisualChaos ? REPRESENTATIONS.GEOMETRIC : REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Solve causal retarded light-time fixed point t_emit = t_obs - |r_target(t_emit) - r_obs(t_obs)| / c
   * distinguishing Equal-Time Coordinate State (MEASUREMENT) from Observed Photon Emission State (OPTICAL).
   */
  function evaluateRetardedState(targetId, observerId = 'earth', tdbInput, { maxIter = 4, customSnap = null } = {}) {
    const obsSplit = time.createSplitEpoch(tdbInput);
    const obsJD = time.splitEpochToJD(obsSplit);
    const snapNow = customSnap ?? ephemeris.getAllStatesAtEpoch(obsSplit, { frameOrigin: 'helio' }).value;
    const tNow = snapNow.bodies[targetId];
    const oNow = snapNow.bodies[observerId];
    if (!tNow || !oNow) {
      throw new PhysicsValidationError('MISSING_BODY', `Target "${targetId}" or observer "${observerId}" missing in snapshot`);
    }

    const rObs = oNow.rVec;
    const rCoordNow = [...tNow.rVec];
    let rEmit = [...tNow.rVec];
    let tau_s = Math.hypot(rCoordNow[0] - rObs[0], rCoordNow[1] - rObs[1], rCoordNow[2] - rObs[2]) / cMs;
    let residual_s = tau_s;

    for (let k = 0; k < maxIter; k += 1) {
      if (customSnap) {
        rEmit = [
          rCoordNow[0] - (tNow.vVec?.[0] ?? 0) * tau_s,
          rCoordNow[1] - (tNow.vVec?.[1] ?? 0) * tau_s,
          rCoordNow[2] - (tNow.vVec?.[2] ?? 0) * tau_s,
        ];
      } else {
        const emitSplit = time.createSplitEpoch({ jdInt: obsSplit.jdInt, dayFrac: obsSplit.dayFrac - tau_s / dayS });
        const emitSnap = ephemeris.getAllStatesAtEpoch(emitSplit, { frameOrigin: 'helio' }).value;
        const tEmit = emitSnap.bodies[targetId];
        if (tEmit?.rVec) rEmit = [...tEmit.rVec];
      }
      const nextTau = Math.hypot(rEmit[0] - rObs[0], rEmit[1] - rObs[1], rEmit[2] - rObs[2]) / cMs;
      residual_s = Math.abs(nextTau - tau_s);
      tau_s = nextTau;
      if (residual_s < 1e-7) break;
    }

    const leadVec = [rCoordNow[0] - rEmit[0], rCoordNow[1] - rEmit[1], rCoordNow[2] - rEmit[2]];
    const leadDist_km = Math.hypot(...leadVec) / 1000;
    const dirNow = [rCoordNow[0] - rObs[0], rCoordNow[1] - rObs[1], rCoordNow[2] - rObs[2]];
    const dirEmit = [rEmit[0] - rObs[0], rEmit[1] - rObs[1], rEmit[2] - rObs[2]];
    const apparentAngularShift_arcsec = angularSeparationDeg(dirNow, dirEmit) * 3600;

    return createScienceResult({
      value: {
        targetId,
        observerId,
        jdObs: obsJD,
        jdEmit: obsJD - tau_s / dayS,
        oneWayLightTime_s: tau_s,
        roundTripLightTime_s: 2 * tau_s,
        observerHelio_m: [...rObs],
        rCoordNow_m: rCoordNow,
        rRetardedEmit_m: rEmit,
        aberrationLead_km: leadDist_km,
        apparentAngularShift_arcsec,
        convergenceResidual_s: residual_s,
      },
      unit: 's',
      tier: customSnap ? ACCURACY_TIERS.NUMERICAL_SIM : ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: customSnap ? 4 : 2,
      model: 'timeflow-retarded-light-time',
      validRange: 'Finite-c Euclidean HEJ2000 past light-cone contraction (<= 1e-7 s residual)',
      approximationNote: 'Separates Equal-Time Coordinate state (MEASUREMENT at t_obs) from Photon-Emission position (OPTICAL at t_emit = t_obs - |r(t_emit) - r_obs|/c); Shapiro solar bending computed separately via gr.shapiroDelay.',
      sourceRef: 'IAU 2000 Relativistic Astrometry / Standish Light-Time Equation',
      representation: REPRESENTATIONS.OPTICAL,
    });
  }

  /**
   * Instantaneous weak-field Schwarzschild + SR orbital proper time rate (d tau / d t_TCB)
   * and daily drift differential (us/day) relative to Earth's sea-level reference clock.
   */
  function evaluateOrbitalProperTime(bodyId, tdbInput, { customSnap = null } = {}) {
    const snap = customSnap ?? ephemeris.getAllStatesAtEpoch(tdbInput, { frameOrigin: 'helio' }).value;
    const st = snap.bodies[bodyId];
    if (!st) {
      throw new PhysicsValidationError('MISSING_BODY', `Body "${bodyId}" missing for proper time rate`);
    }
    const meta = ephemeris.getBody(bodyId) ?? {};
    const radiusSafe = bodyId === 'sun' ? rSunM : Math.max(rSunM, st.heliocentricDist_m || auM);
    const phiSolar = gmSun / (c2 * radiusSafe);
    const kinSR = (st.speed_ms * st.speed_ms) / (2 * c2);
    const orbitalFracVsTcb = -(phiSolar + kinSR);
    const bodyGm = st.gm_m3s2 ?? meta.gm_m3s2 ?? 0;
    const bodyRad = st.radius_m ?? meta.radius_m ?? 0;
    const selfSurfaceGrav = bodyGm > 0 && bodyRad > 0 ? bodyGm / (c2 * bodyRad) : 0;
    const surfacePlusOrbitalVsTcb = orbitalFracVsTcb - selfSurfaceGrav;

    // Canonical Earth sea-level TCB slow-down benchmark (solar Phi_sun + v_E^2/2c^2 + Earth self-potential L_G)
    const earthSt = snap.bodies.earth;
    const earthSolar = earthSt
      ? gmSun / (c2 * earthSt.heliocentricDist_m) + (earthSt.speed_ms * earthSt.speed_ms) / (2 * c2)
      : gmSun / (c2 * auM) + (29784.7 ** 2) / (2 * c2);
    const earthSelf = gmEarth / (c2 * rEarthMean);
    const earthTotalVsTcb = -(earthSolar + earthSelf);

    const diffOrbitalVsEarth_usDay = (orbitalFracVsTcb - earthTotalVsTcb) * dayS * 1e6;
    const diffSurfaceVsEarth_usDay = (surfacePlusOrbitalVsTcb - earthTotalVsTcb) * dayS * 1e6;

    return createScienceResult({
      value: {
        bodyId,
        jdTdb: snap.jdTdb,
        orbitalFracVsTcb,
        surfacePlusOrbitalVsTcb,
        solarPotentialFrac: -phiSolar,
        kinematicSrFrac: -kinSR,
        selfSurfaceGravFrac: -selfSurfaceGrav,
        orbitalRateVsTcb_usDay: orbitalFracVsTcb * dayS * 1e6,
        diffOrbitalVsEarth_usDay,
        diffSurfaceVsEarth_usDay,
      },
      unit: 'dimensionless',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'timeflow-orbital-proper-time',
      validRange: 'Weak-field solar barycentric metric Phi/c^2 + v^2/(2c^2) << 1',
      approximationNote: 'Computes local orbital proper-time slow-down vs coordinate TCB and compares daily microsecond drift against Earth sea-level geoid.',
      sourceRef: 'IAU 2000 Resolution B1.5 (TCB/TCG/TT) / Ashby & Spilker',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * True 3D non-circular Earth-Mars geometry at epoch tdbInput bridged directly into gr.shapiroDelay.
   */
  function evaluateEllipticalMarsShapiro(tdbInput) {
    const snap = ephemeris.getAllStatesAtEpoch(tdbInput, { frameOrigin: 'helio' }).value;
    const ePos = snap.bodies.earth?.rVec;
    const mPos = snap.bodies.mars?.rVec;
    if (!ePos || !mPos) {
      throw new PhysicsValidationError('MISSING_BODY', 'Earth or Mars missing in snapshot');
    }
    const rE = Math.hypot(ePos[0], ePos[1], ePos[2]);
    const rM = Math.hypot(mPos[0], mPos[1], mPos[2]);
    const phaseDeg = angularSeparationDeg(ePos, mPos);
    const dx = mPos[0] - ePos[0];
    const dy = mPos[1] - ePos[1];
    const dz = mPos[2] - ePos[2];
    const dist_m = Math.hypot(dx, dy, dz);

    // Closest approach parameter b to solar center along Earth->Mars chord
    const tProj = -(ePos[0] * dx + ePos[1] * dy + ePos[2] * dz) / (dist_m * dist_m);
    const px = ePos[0] + tProj * dx;
    const py = ePos[1] + tProj * dy;
    const pz = ePos[2] + tProj * dz;
    const b_m = Math.hypot(px, py, pz);
    const passesSolarSide = tProj > 0 && tProj < 1;
    const blackout = passesSolarSide && b_m <= 1.05 * rSunM;

    let shapiroRoundTrip_s = null;
    if (passesSolarSide && b_m > rSunM && gr?.shapiroDelay) {
      shapiroRoundTrip_s = gr.shapiroDelay(rE, rM, b_m, gmSun).value.roundTrip_s;
    }

    return createScienceResult({
      value: {
        jdTdb: snap.jdTdb,
        phaseDeg,
        rEarth_AU: rE / auM,
        rMars_AU: rM / auM,
        dist_m,
        dist_AU: dist_m / auM,
        b_m,
        bOverRsun: b_m / rSunM,
        passesSolarSide,
        blackout,
        oneWayLightTime_s: dist_m / cMs,
        shapiroRoundTrip_s,
      },
      unit: 's',
      tier: passesSolarSide && b_m > rSunM ? ACCURACY_TIERS.WEAK_FIELD_APPROX : ACCURACY_TIERS.EXACT_MODEL,
      scientificLevel: 2,
      model: 'timeflow-elliptical-shapiro',
      validRange: 'Real 3D HEJ2000 Earth & Mars heliocentric chord + Shapiro weak-field delay',
      approximationNote: 'Replaces coplanar circular approximation (1.0 vs 1.524 AU) with live 3D Standish elliptical Earth/Mars positions routed through gr.shapiroDelay.',
      sourceRef: 'Shapiro (1964) PRL 13; Standish (1992); Viking/Cassini Ranging',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    listEvents,
    scanAlignments,
    analyzeResonances,
    evaluateSecularChaos,
    evaluateRetardedState,
    evaluateOrbitalProperTime,
    evaluateEllipticalMarsShapiro,
  });
}
