/**
 * RelativMap TIMEFLOW Stage 6 (v5.8.0) Living Event Radar, Curiosity Sparks & Interactive Physics Challenges.
 * Pure, DOM-free ES module scanning upcoming/recent Solar & Lunar Eclipses, Galilean Shadow Transits,
 * Planetary Oppositions/Conjunctions, and Comet Perihelions directly from ephemeris vectors.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { PhysicsValidationError } from '../errors.js';

const RAD2DEG = 180 / Math.PI;
const PLANET_IDS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
const COMET_IDS = ['halley', '67p', 'neowise', 'hale-bopp', 'encke'];
const GALILEAN_MOONS = ['io', 'europa', 'ganymede'];

function vecMag(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

function normalizeSplit(jdInt, dayFrac = 0) {
  const whole0 = Math.floor(jdInt);
  let frac = dayFrac + (jdInt - whole0);
  const extra = Math.floor(frac);
  let whole = whole0 + extra;
  frac -= extra;
  if (frac >= 1) {
    whole += 1;
    frac = 0;
  } else if (frac < 0) {
    whole -= 1;
    frac += 1;
  }
  return { jdInt: whole, dayFrac: frac === 0 ? 0 : frac };
}

function toSplit(epoch) {
  if (epoch && typeof epoch === 'object' && 'jdInt' in epoch) {
    return normalizeSplit(epoch.jdInt, epoch.dayFrac ?? 0);
  }
  const j = Number(epoch);
  return normalizeSplit(Math.floor(j), j - Math.floor(j));
}

function addDaysSplit(split, deltaDays) {
  return normalizeSplit(split.jdInt, split.dayFrac + deltaDays);
}

/**
 * Evaluate spherical shadow cone miss metric between occluder and target relative to Sun at origin.
 * Returns { overlaps: boolean, ratio: number (perp / (targetR + penumbraR)), umbraHit: boolean, along_m }
 */
function shadowConeMetrics(occPos, occR, targetPos, targetR, solarR_m) {
  const toSunX = -targetPos[0];
  const toSunY = -targetPos[1];
  const toSunZ = -targetPos[2];
  const dSun = Math.hypot(toSunX, toSunY, toSunZ);
  if (dSun <= solarR_m * 1.1 || occR <= 0 || targetR <= 0) {
    return { overlaps: false, ratio: 99, umbraHit: false };
  }
  const lx = toSunX / dSun;
  const ly = toSunY / dSun;
  const lz = toSunZ / dSun;

  const dx = occPos[0] - targetPos[0];
  const dy = occPos[1] - targetPos[1];
  const dz = occPos[2] - targetPos[2];
  const along = dx * lx + dy * ly + dz * lz;
  if (along <= targetR * 0.25 || along >= dSun * 0.999) {
    return { overlaps: false, ratio: 99, umbraHit: false };
  }

  const px = dx - along * lx;
  const py = dy - along * ly;
  const pz = dz - along * lz;
  const perp = Math.hypot(px, py, pz);

  const coneRatio = along / Math.max(1e6, dSun - along);
  const penumbraR = occR + (solarR_m + occR) * coneRatio;
  const umbraR = Math.max(0, occR - (solarR_m - occR) * coneRatio);
  const bound = targetR + penumbraR;

  return {
    overlaps: perp <= bound,
    ratio: bound > 0 ? perp / bound : 99,
    umbraHit: perp <= targetR + umbraR,
    perp_m: perp,
    penumbraR_m: penumbraR,
    umbraR_m: umbraR,
  };
}

export const CURIOSITY_SPARKS_BY_BODY = deepFreeze({
  sun: '99.86% of the Solar System’s mass bends spacetime at ~2.1e-6 RS/r, slowing surface atomic clocks by ~67 s/yr.',
  mercury: 'Residing deep in the Sun’s gravity well, Mercury rotates 3 times every 2 orbits and precesses +42.98″/century by GR.',
  venus: 'Retrograde rotation takes 243 Earth days—longer than Venus’s 224.7-day heliocentric year.',
  earth: 'Earth’s geoid defines the SI TAI/UTC clock baseline; ISS astronauts age slower by velocity SR but faster by altitude GR (net −26 µs/day).',
  moon: 'Receding ~3.8 cm/yr via tidal torques, Moon’s disk (~0.52°) matches the Sun’s apparent width, enabling total eclipses.',
  mars: 'Varying from ~0.37 to 2.67 AU from Earth, one-way radio light lag shifts from ~3 min at opposition to >22 min.',
  jupiter: 'Fastest-spinning planet (~9.9 h day), flattening its poles and locking Io–Europa–Ganymede in a 4:2:1 Laplace tidal furnace.',
  io: 'Closest Galilean moon—squished every 1.77-day orbit inside the 4:2:1 Laplace resonance into nonstop volcanism.',
  europa: 'Fractured water-ice shell hiding a global ocean ~100 km deep, warmed continuously by tidal flexing.',
  ganymede: 'Largest moon in the Solar System (wider than Mercury!) and the only moon known to generate an intrinsic magnetosphere.',
  saturn: 'A/B/C water-ice rings lie inside Saturn’s Roche limit and cast crisp bands onto clouds when Saturn’s 26.7° tilt faces the Sun.',
  uranus: 'Axial tilt of 97.77° puts Uranus’s equator almost vertical, giving each pole ~42 continuous Earth years of sunlight.',
  neptune: 'Discovered mathematically from Uranus perturbations; protects Pluto inside a stable 3:2 mean-motion resonance.',
  pluto: 'Eccentric e≈0.249 orbit crosses Neptune’s heliocentric distance yet avoids collisions by 3:2 resonant phase locking.',
  halley: 'Retrograde 75–76 year comet whose dust/ion tails ALWAYS point away from the Sun via solar wind and radiation pressure.',
  apophis: 'On April 13, 2029 this ~340 m NEA skims ~31,600 km above Earth—inside geostationary ring altitude.',
  oumuamua: 'First known interstellar interloper (e ≈ 1.20); hyperbolically unbound to the Sun with zero classical cometary coma.',
  jwst: 'Hovers in a halo orbit around Earth–Sun L2 (~1.5M km sunward shade) so its sunshield keeps mirrors below 50 K.',
  iss: 'Orbits ~408 km up at ~7.66 km/s (~92 min/rev); SR time dilation (−28 µs/day) outweighs weaker GR altitude (+2 µs/day).',
});

export const CURIOSITY_CHALLENGES = deepFreeze([
  {
    id: 'chall-mercury-gr',
    title: '1. Catch Mercury’s General Relativistic Perihelion Excess',
    difficulty: 'Intermediate',
    focusBodyId: 'mercury',
    prompt: 'General Relativity shifts Mercury’s perihelion beyond Newtonian planets by how many arcseconds per Julian century?',
    hint: 'Check Verify -> Benchmarks or Mercury 1PN precession in Gravity/Atlas (around 42–43″/century).',
    unit: 'arcsec/century',
    expectedValue: 42.98,
    tolerance: 0.6,
    rewardNote: 'Exact Schwarzschild weak-field prediction: Δω = 6πGM/(c² a(1-e²)) ≈ 42.98″/cy.',
  },
  {
    id: 'chall-mars-hohmann',
    title: '2. Hit the Earth–Mars Hohmann Phase Window',
    difficulty: 'Flight Ops',
    focusBodyId: 'mars',
    prompt: 'How many degrees ahead of Earth must Mars sit at Hohmann departure for minimum-energy rendezvous (~44.3°)?',
    hint: 'Open Transfer Planner -> Origin Earth, Target Mars -> Hohmann mode to read Required Phase.',
    unit: 'deg',
    expectedValue: 44.3,
    tolerance: 4.0,
    rewardNote: 'Mars sweeps 135.7° during the ~258.9-day half-ellipse, so Mars must lead by ~44.3° at launch.',
  },
  {
    id: 'chall-laplace-lock',
    title: '3. Decode Jupiter’s 4:2:1 Laplace Lock',
    difficulty: 'Orbital Dynamics',
    focusBodyId: 'io',
    prompt: 'Measure Io–Europa–Ganymede resonant phase φ_L = λ_Io − 3λ_Eu + 2λ_Ga (degrees around 180°).',
    hint: 'Even over millennia, Jupiter’s three inner Galilean moons stay locked near φ_L ≈ 180°.',
    unit: 'deg',
    expectedValue: 180,
    tolerance: 15,
    rewardNote: 'Triple conjunctions of Io, Europa & Ganymede are forbidden because φ_L librates tight around 180°!',
  },
  {
    id: 'chall-apophis-leverage',
    title: '4. Deflect (99942) Apophis Early vs Late',
    difficulty: 'Planetary Defense',
    focusBodyId: 'apophis',
    prompt: 'Compare 1 m/s deflection applied 1 year BEFORE April 2029 vs 4 days before: by what factor does early miss grow?',
    hint: 'Launch Apophis 2029 Encounter or check d(miss) ≈ Δv · Δt (1 year is ~90× longer than 4 days!).',
    unit: '× amplification',
    expectedValue: 90,
    tolerance: 30,
    rewardNote: 'Orbital deflection scales linearly with lead time—even a cm/s nudge years early outperforms huge late burns!',
  },
  {
    id: 'chall-jamshedpur-gmst',
    title: '5. Sidereal Zenith Shift in 12 Hours',
    difficulty: 'Sky Geometry',
    focusBodyId: 'earth',
    prompt: 'In Surface Sky-Dome frame, how many degrees does Earth’s sidereal GMST angle rotate in 12.0 hours (43,200 s)?',
    hint: 'Earth completes 360° in 86,164.1 s (one sidereal day, slightly shorter than 24 h solar!).',
    unit: 'deg',
    expectedValue: 180.49,
    tolerance: 1.5,
    rewardNote: 'Because Earth orbits the Sun ~1°/day, a sidereal day is 23h 56m 4s — so 12 solar hours turns ~180.49°!',
  },
]);

export function createEventRadarModule(constants = {}, ephemerisModule = null, analysisModule = null) {
  if (!ephemerisModule) {
    throw new PhysicsValidationError('MISSING_DEPENDENCY', 'eventRadar module requires ephemerisModule');
  }
  const rSunM = constants.R_sun?.value ?? 695700000;
  const auM = constants.AU?.value ?? 149597870700;

  function refineMinimum(fn, loSplit, hiSplit, iters = 7) {
    let a = loSplit;
    let b = hiSplit;
    const gr = (Math.sqrt(5) - 1) / 2;
    const span = (s1, s2) => (s2.jdInt - s1.jdInt) + (s2.dayFrac - s1.dayFrac);
    for (let k = 0; k < iters; k += 1) {
      const len = span(a, b);
      const m1 = addDaysSplit(b, -gr * len);
      const m2 = addDaysSplit(a, gr * len);
      if (fn(m1) <= fn(m2)) b = m2;
      else a = m1;
    }
    const mid = addDaysSplit(a, 0.5 * span(a, b));
    return { split: mid, val: fn(mid) };
  }

  /**
   * Scan upcoming events across [startSplitEpoch, startSplitEpoch + spanDays] dynamically using ephemeris.
   */
  function scanUpcomingEvents({
    startSplitEpoch = 2460400.5,
    spanDays = 60,
    stepDays = 0.5,
    includeSolarLunarEclipses = true,
    includeJovianTransits = true,
    includeAlignments = true,
    includePerihelions = true,
    maxEvents = 16,
  } = {}) {
    const startSplit = toSplit(startSplitEpoch);
    const totalSpan = Math.max(1, Math.min(400, Number(spanDays) || 60));
    const stepD = Math.max(0.25, Math.min(2, Number(stepDays) || 0.5));
    const nSteps = Math.min(360, Math.ceil(totalSpan / stepD));

    const discovered = [];
    const seenKeys = new Set();
    const pushEvent = (ev) => {
      if (discovered.length >= maxEvents * 2) return;
      if (seenKeys.has(ev.dedupKey)) return;
      seenKeys.add(ev.dedupKey);
      discovered.push(ev);
    };

    const rEarth = ephemerisModule.getBody('earth')?.radius_m ?? 6371000;
    const rMoon = ephemerisModule.getBody('moon')?.radius_m ?? 1737400;
    const rJup = ephemerisModule.getBody('jupiter')?.radius_m ?? 69911000;

    // 1. Dynamic Eclipse & Opposition/Conjunction & Comet Perihelion scan across [0 .. spanDays]
    const prevCometR = new Map();
    const prevPrevCometR = new Map();

    for (let s = 0; s <= nSteps; s += 1) {
      const dDay = s * stepD;
      const curSplit = addDaysSplit(startSplit, dDay);
      const snap = ephemerisModule.getAllStatesAtEpoch(curSplit, { frameOrigin: 'helio' }).value;
      const bMap = snap.bodies;
      const earth = bMap.earth;
      const moon = bMap.moon;
      if (!earth || !moon) continue;

      // Solar Eclipse: Moon casts cone onto Earth
      if (includeSolarLunarEclipses) {
        const solEval = (sp) => {
          const st = ephemerisModule.getAllStatesAtEpoch(sp, { frameOrigin: 'helio' }).value.bodies;
          return shadowConeMetrics(st.moon.rVec, rMoon, st.earth.rVec, rEarth, rSunM).ratio;
        };
        const curSol = shadowConeMetrics(moon.rVec, rMoon, earth.rVec, rEarth, rSunM);
        if (curSol.overlaps || curSol.ratio < 6.0) {
          const ref = refineMinimum(solEval, addDaysSplit(curSplit, -stepD), addDaysSplit(curSplit, stepD), 7);
          const refSt = ephemerisModule.getAllStatesAtEpoch(ref.split, { frameOrigin: 'helio' }).value.bodies;
          const m = shadowConeMetrics(refSt.moon.rVec, rMoon, refSt.earth.rVec, rEarth, rSunM);
          if (m.overlaps) {
            const peakJd = ref.split.jdInt + ref.split.dayFrac;
            const bucket = Math.round(peakJd / 5);
            pushEvent({
              id: `radar-sol-${bucket}`,
              dedupKey: `sol-${bucket}`,
              category: 'eclipse-solar',
              title: m.umbraHit ? 'Total/Annular Solar Eclipse Cone' : 'Partial Solar Eclipse Alignment',
              jdTdb: peakJd,
              splitEpoch: ref.split,
              offsetDays: peakJd - (startSplit.jdInt + startSplit.dayFrac),
              focusId: 'earth',
              refId: 'moon',
              viewPresetHint: 'moon-earth',
              severity: m.umbraHit ? 'highlight' : 'notable',
              spark: 'New Moon crosses the ecliptic node so its compact umbra/penumbra sweeps cleanly across Earth.',
              epistemicNote: 'Detected dynamically from Standish + ELP2000 3D shadow cones (~±15 min node tolerance).',
            });
          }
        }

        // Lunar Eclipse: Earth casts cone onto Moon
        const lunEval = (sp) => {
          const st = ephemerisModule.getAllStatesAtEpoch(sp, { frameOrigin: 'helio' }).value.bodies;
          return shadowConeMetrics(st.earth.rVec, rEarth, st.moon.rVec, rMoon, rSunM).ratio;
        };
        const curLun = shadowConeMetrics(earth.rVec, rEarth, moon.rVec, rMoon, rSunM);
        if (curLun.overlaps || curLun.ratio < 6.0) {
          const ref = refineMinimum(lunEval, addDaysSplit(curSplit, -stepD), addDaysSplit(curSplit, stepD), 7);
          const refSt = ephemerisModule.getAllStatesAtEpoch(ref.split, { frameOrigin: 'helio' }).value.bodies;
          const m = shadowConeMetrics(refSt.earth.rVec, rEarth, refSt.moon.rVec, rMoon, rSunM);
          if (m.overlaps) {
            const peakJd = ref.split.jdInt + ref.split.dayFrac;
            const bucket = Math.round(peakJd / 5);
            pushEvent({
              id: `radar-lun-${bucket}`,
              dedupKey: `lun-${bucket}`,
              category: 'eclipse-lunar',
              title: m.umbraHit ? 'Total/Umbral Lunar Eclipse' : 'Penumbral Lunar Eclipse',
              jdTdb: peakJd,
              splitEpoch: ref.split,
              offsetDays: peakJd - (startSplit.jdInt + startSplit.dayFrac),
              focusId: 'moon',
              refId: 'earth',
              viewPresetHint: 'moon-earth',
              severity: m.umbraHit ? 'highlight' : 'notable',
              spark: 'Full Moon dips into Earth’s shadow cone; Rayleigh scattering through Earth’s atmosphere reddens totality.',
              epistemicNote: 'Detected dynamically from Standish + ELP2000 Earth shadow cone geometry.',
            });
          }
        }
      }

      // Outer Planet Oppositions & Inner Inferior Conjunctions (sample on daily boundaries)
      if (includeAlignments && Math.abs(dDay - Math.round(dDay)) < 1e-6) {
        const toSun = [-earth.rVec[0], -earth.rVec[1], -earth.rVec[2]];
        const dSunMag = vecMag(toSun) || 1;
        for (const pid of PLANET_IDS) {
          const st = bMap[pid];
          if (!st) continue;
          const gVec = [st.rVec[0] - earth.rVec[0], st.rVec[1] - earth.rVec[1], st.rVec[2] - earth.rVec[2]];
          const gMag = vecMag(gVec) || 1;
          const cosEl = Math.max(-1, Math.min(1, (toSun[0] * gVec[0] + toSun[1] * gVec[1] + toSun[2] * gVec[2]) / (dSunMag * gMag)));
          const elong = Math.acos(cosEl) * RAD2DEG;
          const peakJd = curSplit.jdInt + curSplit.dayFrac;
          if (elong >= 177.5) {
            const bucket = Math.round(peakJd / 30);
            pushEvent({
              id: `radar-opp-${pid}-${bucket}`,
              dedupKey: `opp-${pid}-${bucket}`,
              category: 'opposition',
              title: `${ephemerisModule.getBody(pid).name} Opposition (${elong.toFixed(1)}°)`,
              jdTdb: peakJd,
              splitEpoch: curSplit,
              offsetDays: dDay,
              focusId: pid,
              refId: 'earth',
              viewPresetHint: 'ecliptic',
              severity: 'highlight',
              spark: `Earth passes directly between Sun and ${ephemerisModule.getBody(pid).name}, bringing closest approach and all-night visibility.`,
              epistemicNote: 'Detected dynamically from Standish heliocentric elongation >= 177.5°.',
            });
          } else if (elong <= 2.5) {
            const isInf = st.heliocentricDist_AU < earth.heliocentricDist_AU && gMag < dSunMag;
            const bucket = Math.round(peakJd / 30);
            pushEvent({
              id: `radar-conj-${pid}-${bucket}`,
              dedupKey: `conj-${pid}-${bucket}`,
              category: 'conjunction',
              title: `${ephemerisModule.getBody(pid).name} ${isInf ? 'Inferior' : 'Superior'} Conjunction`,
              jdTdb: peakJd,
              splitEpoch: curSplit,
              offsetDays: dDay,
              focusId: pid,
              refId: 'sun',
              viewPresetHint: 'ecliptic',
              severity: 'notable',
              spark: isInf
                ? `${ephemerisModule.getBody(pid).name} threads between Earth and the Sun at minimum separation and thin crescent phase.`
                : `${ephemerisModule.getBody(pid).name} lines up far behind the Sun; solar Shapiro delay peaks for radio signals.`,
              epistemicNote: 'Detected dynamically from Standish solar elongation <= 2.5°.',
            });
          }
        }
      }

      // Comet Perihelions (< 2.0 AU local minimum in r)
      if (includePerihelions && Math.abs(dDay - Math.round(dDay)) < 1e-6) {
        for (const cid of COMET_IDS) {
          const cst = bMap[cid];
          if (!cst) continue;
          const rAU = cst.heliocentricDist_AU;
          const rPrev = prevCometR.get(cid);
          const rPrev2 = prevPrevCometR.get(cid);
          if (rPrev !== undefined && rPrev2 !== undefined && rPrev < rPrev2 && rPrev <= rAU && rPrev < 2.0) {
            const periSplit = addDaysSplit(curSplit, -1);
            const peakJd = periSplit.jdInt + periSplit.dayFrac;
            const bucket = Math.round(peakJd / 60);
            pushEvent({
              id: `radar-peri-${cid}-${bucket}`,
              dedupKey: `peri-${cid}-${bucket}`,
              category: 'perihelion',
              title: `${cst.name} Perihelion (${rPrev.toFixed(3)} AU)`,
              jdTdb: peakJd,
              splitEpoch: periSplit,
              offsetDays: dDay - 1,
              focusId: cid,
              refId: 'sun',
              viewPresetHint: 'closeup',
              severity: 'highlight',
              spark: `Solar heating intensifies coma outgassing and pushes ${cst.name}’s ion/dust tails radially outward at peak orbital speed.`,
              epistemicNote: 'Local minimum of heliocentric Keplerian distance r_min.',
            });
          }
          prevPrevCometR.set(cid, rPrev);
          prevCometR.set(cid, rAU);
        }
      }
    }

    // 2. Fine Galilean Shadow Transit Scan across next 4 days (step = 2 hours)
    if (includeJovianTransits) {
      const jupStepD = 2 / 24;
      const nJup = Math.min(60, Math.ceil(Math.min(5, totalSpan) / jupStepD));
      for (let k = 0; k <= nJup; k += 1) {
        const curSplit = addDaysSplit(startSplit, k * jupStepD);
        const bMap = ephemerisModule.getAllStatesAtEpoch(curSplit, { frameOrigin: 'helio' }).value.bodies;
        const jup = bMap.jupiter;
        if (!jup) break;
        for (const mid of GALILEAN_MOONS) {
          const mst = bMap[mid];
          if (!mst) continue;
          const rM = ephemerisModule.getBody(mid)?.radius_m ?? 1800000;
          const sh = shadowConeMetrics(mst.rVec, rM, jup.rVec, rJup, rSunM);
          if (sh.overlaps) {
            const peakJd = curSplit.jdInt + curSplit.dayFrac;
            const bucket = Math.round(peakJd * 2); // ~12h bucket
            pushEvent({
              id: `radar-jtr-${mid}-${bucket}`,
              dedupKey: `jtr-${mid}-${bucket}`,
              category: 'jovian-transit',
              title: `${ephemerisModule.getBody(mid).name} Shadow Transit on Jupiter`,
              jdTdb: peakJd,
              splitEpoch: curSplit,
              offsetDays: k * jupStepD,
              focusId: 'jupiter',
              refId: mid,
              viewPresetHint: 'jupiter-system',
              severity: 'notable',
              spark: `${ephemerisModule.getBody(mid).name} sweeps inside Jupiter’s sunlight beam, projecting a sharp black umbra spot onto the cloud belts (Rømer’s 1676 light-speed clock!).`,
              epistemicNote: 'Detected dynamically from Galilean satellite + Jupiter 3D shadow cone.',
            });
            break;
          }
        }
      }
    }

    discovered.sort((a, b) => Math.abs(a.offsetDays) - Math.abs(b.offsetDays));
    const events = discovered.slice(0, maxEvents);

    // Optional alignment snapshot summary at start epoch
    const alignments = analysisModule?.scanAlignments?.(startSplit)?.value ?? null;

    return createScienceResult({
      value: {
        startJdTdb: startSplit.jdInt + startSplit.dayFrac,
        spanDays: totalSpan,
        scannedSteps: nSteps,
        count: events.length,
        events,
        closestAlignmentNow: alignments?.closestApparent ?? null,
      },
      unit: 'days',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'timeflow-living-event-radar',
      validRange: 'Real-time multi-epoch geometric eclipse, transit, alignment & perihelion scanner',
      approximationNote: 'Detects upcoming shadow alignments, oppositions, conjunctions, and perihelions directly from active Standish/ELP2000/JPL ephemerides.',
      sourceRef: 'Explanatory Supplement to the Astronomical Almanac; Rømer (1676)',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  /**
   * Return a concise 1-line "Why is this happening?" Curiosity Spark for the selected body or mode.
   */
  function getContextSpark({ selectedId = 'earth', snapshot = null, frameMode = 'inertial', scaleMode = 'enhanced' } = {}) {
    if (frameMode === 'surface-enu') {
      return 'Surface Sky-Dome rotates with IAU Earth GMST (~360° per 23h 56m 4s)—letting stars drift past your zenith just like real backyard night viewing.';
    }
    if (frameMode === 'rotating-earth-moon') {
      return 'In the Earth–Moon rotating frame, both worlds stay pinned while Sun & planets trace looping epicycles—revealing true L1–L5 balance zones.';
    }
    if (selectedId && CURIOSITY_SPARKS_BY_BODY[selectedId]) {
      return CURIOSITY_SPARKS_BY_BODY[selectedId];
    }
    const st = snapshot?.bodies?.[selectedId];
    if (st?.isTestParticle) {
      return `Live N-body spacecraft at ${(st.speed_kms ?? 0).toFixed(2)} km/s (${(st.heliocentricDist_AU ?? 0).toFixed(3)} AU); thrusting Prograde raises Apoapsis most efficiently via the Oberth effect.`;
    }
    if (scaleMode === 'physical') {
      return 'True 1:1 Physical Scale: even Jupiter fits inside a sub-millimeter dot from 5 AU away, revealing the vast emptiness of real interplanetary space.';
    }
    return `Live ${(st?.propagator ?? 'ephemeris')} state at ${(st?.speed_kms ?? 0).toFixed(2)} km/s and ${(st?.heliocentricDist_AU ?? 0).toFixed(3)} AU.`;
  }

  /**
   * Grade an interactive Curiosity Challenge submission strictly against tolerance.
   */
  function evaluateChallengeAttempt(challengeId, userNumericValue) {
    const ch = CURIOSITY_CHALLENGES.find((c) => c.id === challengeId);
    if (!ch) throw new PhysicsValidationError('UNKNOWN_CHALLENGE', `Unknown challenge "${challengeId}"`);
    const val = Number(userNumericValue);
    if (!Number.isFinite(val)) {
      return { passed: false, challenge: ch, error: null, feedback: 'Enter a finite numerical estimate to verify.' };
    }
    const err = Math.abs(val - ch.expectedValue);
    const passed = err <= ch.tolerance;
    return {
      passed,
      challenge: ch,
      submitted: val,
      expected: ch.expectedValue,
      tolerance: ch.tolerance,
      error: err,
      feedback: passed
        ? `Solved! (${val} vs exact ${ch.expectedValue} ${ch.unit}). ${ch.rewardNote}`
        : `Off by ${err.toFixed(2)} ${ch.unit}. Hint: ${ch.hint}`,
    };
  }

  return Object.freeze({
    challenges: CURIOSITY_CHALLENGES,
    scanUpcomingEvents,
    getContextSpark,
    evaluateChallengeAttempt,
  });
}
