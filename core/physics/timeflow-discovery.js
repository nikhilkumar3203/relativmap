/**
 * RelativMap TIMEFLOW 5.2 Stage 7 — Guided Cosmic Tours, Pairwise Distance Calculator
 * & Educational What-If Sandbox Scenarios (pure DOM-free ES module).
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { PhysicsValidationError } from '../errors.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_RADIUS_M = 6371000;

export const GUIDED_TOURS = deepFreeze([
  {
    id: 'grand-solar-tour',
    title: 'Grand Solar System Survey',
    subtitle: 'Sun -> Mercury -> Earth -> Mars -> Jupiter -> Saturn -> Uranus -> Pluto',
    category: 'survey',
    stops: [
      {
        bodyId: 'sun',
        refId: 'earth',
        zoomLevel: 'regional',
        caption: 'Central G2V star holding 99.86% of Solar System mass and anchoring heliocentric light & gravity.',
      },
      {
        bodyId: 'mercury',
        refId: 'sun',
        zoomLevel: 'closeup',
        caption: 'Innermost 3:2 spin-orbit world where solar curvature shifts perihelion by +42.98 arcsec/century.',
      },
      {
        bodyId: 'earth',
        refId: 'moon',
        zoomLevel: 'closeup',
        caption: 'Reference WGS84 oceanic planet whose surface potential defines UTC/TAI/TT clock rates.',
      },
      {
        bodyId: 'mars',
        refId: 'earth',
        zoomLevel: 'closeup',
        caption: 'Cold ferric desert world with polar ice caps and variable 3–22 min Earth–Mars light lag.',
      },
      {
        bodyId: 'jupiter',
        refId: 'io',
        zoomLevel: 'regional',
        caption: 'Gas giant kingpin ~11× wider than Earth, shepherding Galilean moons and asteroid resonances.',
      },
      {
        bodyId: 'saturn',
        refId: 'titan',
        zoomLevel: 'closeup',
        camPreset: 'saturn-rings',
        caption: 'Low-density giant encircled by 99% pure water-ice A/B/C rings and translucent planet shadow.',
      },
      {
        bodyId: 'uranus',
        refId: 'sun',
        zoomLevel: 'closeup',
        caption: 'Sideways 97.8° tilted ice giant rolling on its orbital plane with 13 dark narrow rings.',
      },
      {
        bodyId: 'pluto',
        refId: 'neptune',
        zoomLevel: 'approach',
        caption: 'Kuiper Belt dwarf protected from Neptune collisions inside an exact 3:2 mean-motion resonance.',
      },
    ],
  },
  {
    id: 'moons-and-oceans',
    title: 'Galilean & Saturnian Worlds',
    subtitle: 'Jupiter -> Io -> Europa -> Ganymede -> Enceladus -> Titan -> Triton',
    category: 'moons',
    stops: [
      {
        bodyId: 'moon',
        refId: 'earth',
        zoomLevel: 'closeup',
        caption: 'Earth’s tidally locked silicate partner sculpted by giant impact history (~384,400 km away).',
      },
      {
        bodyId: 'io',
        refId: 'jupiter',
        zoomLevel: 'closeup',
        caption: 'Most volcanically active body known, heated by forced eccentricity inside Jupiter’s 4:2:1 Laplace lock.',
      },
      {
        bodyId: 'europa',
        refId: 'jupiter',
        zoomLevel: 'closeup',
        caption: 'Fractured water-ice crust sheltering a global salty subsurface ocean warmed by tidal flexing.',
      },
      {
        bodyId: 'ganymede',
        refId: 'jupiter',
        zoomLevel: 'closeup',
        caption: 'Solar System’s largest moon — bigger than Mercury and generating its own intrinsic magnetosphere.',
      },
      {
        bodyId: 'enceladus',
        refId: 'saturn',
        zoomLevel: 'closeup',
        caption: 'South-polar cryovolcanic geysers eject H2O & hydrothermal H2 directly into Saturn’s E-ring.',
      },
      {
        bodyId: 'titan',
        refId: 'saturn',
        zoomLevel: 'closeup',
        caption: 'Only moon with a dense ~1.45 bar N2 atmosphere and liquid methane-ethane rivers & lakes.',
      },
      {
        bodyId: 'triton',
        refId: 'neptune',
        zoomLevel: 'closeup',
        caption: 'Retrograde captured Kuiper Belt world orbiting backward around Neptune every 5.88 days.',
      },
    ],
  },
  {
    id: 'spacecraft-frontier',
    title: 'Human & Robotic Frontier',
    subtitle: 'ISS (LEO) -> Hubble (535 km) -> JWST (L2) -> Voyager 1 (165+ AU)',
    category: 'spacecraft',
    stops: [
      {
        bodyId: 'iss',
        refId: 'earth',
        jdTdb: 2460402.0,
        zoomLevel: 'closeup',
        caption: 'Crewed 415 km orbital laboratory (2024 TLE baseline) completing ~15.5 orbits per day.',
      },
      {
        bodyId: 'hubble',
        refId: 'earth',
        jdTdb: 2460402.0,
        zoomLevel: 'closeup',
        caption: '2.4 m space observatory at 535 km altitude calibrating the Cepheid/SN Ia cosmic distance ladder.',
      },
      {
        bodyId: 'jwst',
        refId: 'earth',
        zoomLevel: 'approach',
        caption: '6.5 m gold-mirror infrared observatory stationed ~1.5 million km anti-sunward near L2 Halo.',
      },
      {
        bodyId: 'voyager-1',
        refId: 'earth',
        zoomLevel: 'approach',
        caption: 'Humanity’s farthest probe (>165 AU), requiring nearly a full Earth day for 1-way radio signals.',
      },
    ],
  },
  {
    id: 'comets-and-neas',
    title: 'Small Worlds & Visitors',
    subtitle: 'Bennu -> 2029 Apophis -> 67P -> Halley 1986 -> 1I/\'Oumuamua',
    category: 'small-bodies',
    stops: [
      {
        bodyId: 'bennu',
        refId: 'earth',
        zoomLevel: 'closeup',
        caption: '490 m carbonaceous spinning-top asteroid sampled by NASA’s OSIRIS-REx (121.6 g returned).',
      },
      {
        bodyId: 'apophis',
        refId: 'earth',
        jdTdb: 2462240.406944,
        zoomLevel: 'regional',
        caption: 'April 13, 2029 flyby inside the geostationary ring (~31,600 km above Earth’s surface).',
      },
      {
        bodyId: 'comet-67p',
        refId: 'sun',
        jdTdb: 2457247.5,
        zoomLevel: 'approach',
        caption: 'Bilobed Jupiter-family comet near August 2015 perihelion when ESA Rosetta mapped active cliffs.',
      },
      {
        bodyId: 'halley',
        refId: 'sun',
        jdTdb: 2446470.95,
        zoomLevel: 'approach',
        caption: 'February 9, 1986 retrograde perihelion showing twin anti-sunward blue plasma and curved dust tails.',
      },
      {
        bodyId: 'oumuamua',
        refId: 'sun',
        jdTdb: 2458006.007,
        zoomLevel: 'approach',
        caption: 'First confirmed interstellar visitor passing perihelion on September 9, 2017 at e = 1.201.',
      },
    ],
  },
  {
    id: 'einstein-laboratory',
    title: 'Relativity in Real Orbits',
    subtitle: 'Mercury 1PN Precession -> ISS Time Dilation -> Jupiter Light Lag',
    category: 'relativity',
    stops: [
      {
        bodyId: 'mercury',
        refId: 'sun',
        zoomLevel: 'approach',
        caption: 'Steep solar gravity gradient makes Mercury gain extra prograde perihelion precession (42.98″/cy).',
      },
      {
        bodyId: 'iss',
        refId: 'earth',
        jdTdb: 2460402.0,
        zoomLevel: 'closeup',
        caption: 'Unlike high GPS satellites (+38.6 us/day), ISS moves at 7.66 km/s so SR slowdown dominates (-24.6 us/day).',
      },
      {
        bodyId: 'jupiter',
        refId: 'earth',
        jdTdb: 2459205.263889,
        zoomLevel: 'approach',
        caption: 'Light from Jupiter takes ~35–52 minutes to reach Earth (toggle Retarded Light-Time to inspect shift).',
      },
    ],
  },
]);

export const WHAT_IF_SCENARIOS = deepFreeze([
  {
    id: 'sun-2x-mass',
    title: 'Double Solar Mass (2× M☉)',
    summary: 'Doubles the Sun’s gravitational parameter GM inside Symplectic N-Body — watch inner planets fall inward into tighter eccentric ellipses.',
    presetId: 'inner-solar-1pn',
    targetId: 'sun',
    mutation: { massMult: 2.0, speedMult: null, spawnRogue: false },
    recommendedSpeed: 2629800,
    warning: 'HYPOTHETICAL EXPERIMENT: Breaks real Solar System ephemeris conservation to demonstrate Kepler/Newtonian orbital contraction.',
  },
  {
    id: 'jupiter-5x-mass',
    title: 'Super-Jupiter Perturber (5× M_Jup)',
    summary: 'Amplifies Jupiter’s mass fivefold in the Outer Giants Jupiter–Saturn 5:2 system to observe enhanced mutual gravitational perturbations.',
    presetId: 'giant-planets-5-2',
    targetId: 'jupiter',
    mutation: { massMult: 5.0, speedMult: null, spawnRogue: false },
    recommendedSpeed: 31557600,
    warning: 'HYPOTHETICAL EXPERIMENT: Illustrates planetary stability sensitivity under massive-perturber N-Body torques.',
  },
  {
    id: 'earth-speed-boost',
    title: 'Eccentric Earth Orbit (+28% Speed)',
    summary: 'Accelerates Earth’s instantaneous velocity by 1.28× (~38 km/s) near Solar escape boundary (v_esc ≈ 42.1 km/s), stretching Earth’s orbit far outward.',
    presetId: 'inner-solar-1pn',
    targetId: 'earth',
    mutation: { massMult: null, speedMult: 1.28, spawnRogue: false },
    recommendedSpeed: 2629800,
    warning: 'HYPOTHETICAL EXPERIMENT: Kinetic boost toward Mars/Belt crossing region without physical spacecraft thrust.',
  },
  {
    id: 'rogue-intruder',
    title: 'Rogue 15 M_Jup Brown Dwarf Intruder',
    summary: 'Spawns an inclined 15 Jupiter-mass brown dwarf at 1.65 AU plowing through the inner Solar System.',
    presetId: 'inner-solar-1pn',
    targetId: 'earth',
    mutation: { massMult: null, speedMult: null, spawnRogue: true },
    recommendedSpeed: 2629800,
    warning: 'HYPOTHETICAL EXPERIMENT: Demonstrates three-body scattering and orbital eccentricity excitation.',
  },
]);

export function createTimeflowDiscoveryModule(constants, { ephemeris = null, units = null } = {}) {
  const auM = constants?.AU?.value ?? 149597870700;
  const cMs = constants?.c?.value ?? 299792458;

  function listTours() {
    return GUIDED_TOURS;
  }

  function getTour(id) {
    return GUIDED_TOURS.find((t) => t.id === id) ?? null;
  }

  function listWhatIfScenarios() {
    return WHAT_IF_SCENARIOS;
  }

  function getWhatIfScenario(id) {
    return WHAT_IF_SCENARIOS.find((s) => s.id === id) ?? null;
  }

  /**
   * Computes exact Float64 pairwise distance, light-travel delay, line-of-sight radial velocity,
   * Sun–A–B triangle angles, and baseline straight-line transit benchmarks between any two objects.
   */
  function measurePairwiseDistance({ idA, idB, snapshot, simMode = 'ephemeris' } = {}) {
    if (!snapshot?.bodies?.[idA] || !snapshot?.bodies?.[idB]) {
      throw new PhysicsValidationError('MISSING_BODY_STATE', `Cannot measure distance between ${String(idA)} and ${String(idB)} at current snapshot`);
    }
    const stA = snapshot.bodies[idA];
    const stB = snapshot.bodies[idB];
    const metaA = ephemeris?.getBody?.(idA);
    const metaB = ephemeris?.getBody?.(idB);
    const nameA = metaA?.name ?? stA.name ?? idA;
    const nameB = metaB?.name ?? stB.name ?? idB;

    const dx = stB.rVec[0] - stA.rVec[0];
    const dy = stB.rVec[1] - stA.rVec[1];
    const dz = stB.rVec[2] - stA.rVec[2];
    const distance_m = Math.hypot(dx, dy, dz);
    const distance_km = distance_m / 1000;
    const distance_AU = distance_m / auM;
    const earthRadiiMultiple = distance_m / EARTH_RADIUS_M;
    const lunarAvgMultiple = distance_m / 384399000;

    const oneWayLight_s = distance_m / cMs;
    const roundTripLight_s = (2 * distance_m) / cMs;

    let relSpeed_kms = 0;
    let radialRate_kms = 0;
    let radialStatus = idA === idB ? 'Identical object' : 'Roughly constant separation';
    if (stA.vVec && stB.vVec) {
      const dvx = stB.vVec[0] - stA.vVec[0];
      const dvy = stB.vVec[1] - stA.vVec[1];
      const dvz = stB.vVec[2] - stA.vVec[2];
      relSpeed_kms = Math.hypot(dvx, dvy, dvz) / 1000;
      if (distance_m > 1) {
        radialRate_kms = (dx * dvx + dy * dvy + dz * dvz) / (distance_m * 1000);
        if (Math.abs(radialRate_kms) >= 0.005) {
          radialStatus = radialRate_kms < 0 ? 'Approaching' : 'Receding';
        }
      }
    }

    // Heliocentric phase angle Sun-origin angle between A and B when neither is Sun
    let helioSepDeg = null;
    if (idA !== 'sun' && idB !== 'sun' && idA !== idB) {
      const la = Math.hypot(stA.rVec[0], stA.rVec[1], stA.rVec[2]);
      const lb = Math.hypot(stB.rVec[0], stB.rVec[1], stB.rVec[2]);
      if (la > 1000 && lb > 1000) {
        const dot = (stA.rVec[0] * stB.rVec[0] + stA.rVec[1] * stB.rVec[1] + stA.rVec[2] * stB.rVec[2]) / (la * lb);
        helioSepDeg = Math.acos(Math.max(-1, Math.min(1, dot))) * RAD2DEG;
      }
    }

    // Straight-line kinematic reference travel times (not orbital Hohmann transfer delta-v!)
    const refSpeeds = [
      { id: 'escape', label: 'Earth Escape (~11.2 km/s)', speed_ms: 11186 },
      { id: 'voyager', label: 'Voyager 1 (~17.0 km/s)', speed_ms: 17000 },
      { id: '1pct-c', label: '0.01 c (3,000 km/s)', speed_ms: 0.01 * cMs },
      { id: '10pct-c', label: '0.10 c (~30,000 km/s)', speed_ms: 0.1 * cMs },
      { id: 'c', label: 'Light / Radio (1.00 c)', speed_ms: cMs },
    ];
    const transitBenchmarks = refSpeeds.map((s) => ({
      id: s.id,
      label: s.label,
      duration_s: distance_m / s.speed_ms,
      durationFormatted: units?.formatDuration ? units.formatDuration(distance_m / s.speed_ms) : `${(distance_m / s.speed_ms).toFixed(1)} s`,
    }));

    return createScienceResult({
      value: {
        idA,
        idB,
        nameA,
        nameB,
        distance_m,
        distance_km,
        distance_AU,
        earthRadiiMultiple,
        lunarAvgMultiple,
        oneWayLight_s,
        roundTripLight_s,
        relSpeed_kms,
        radialRate_kms,
        radialStatus,
        helioSepDeg,
        transitBenchmarks,
      },
      unit: 'm, km, AU, s, km/s',
      tier: simMode === 'sandbox' || snapshot.isHypothetical ? ACCURACY_TIERS.HYPOTHETICAL : ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: simMode === 'sandbox' ? 5 : 2,
      model: 'timeflow-pairwise-distance-calculator',
      validRange: 'Euclidean J2000 HEJ/SSB vector separation at active simulation epoch',
      approximationNote:
        'Measures instantaneous coordinate 3D vector distance and straight-line c/spacecraft kinematic benchmarks; real interplanetary flights follow curved Keplerian transfer arcs.',
      sourceRef: 'RelativMap TIMEFLOW Ephemeris + SI c = 299,792,458 m/s',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    listTours,
    getTour,
    listWhatIfScenarios,
    getWhatIfScenario,
    measurePairwiseDistance,
  });
}
