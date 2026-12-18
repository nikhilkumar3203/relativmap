/**
 * Predict-First Relativistic Field Challenges powered dynamically by core/ engine modules.
 * Pure, DOM-free ES module: zero browser, Node, or DOM dependencies.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { PhysicsValidationError } from '../errors.js';

const CHALLENGE_DEFINITIONS = Object.freeze([
  {
    id: 'gps-drift',
    category: 'GR + SR',
    title: 'GPS Without Einstein',
    prompt:
      'If GPS atomic clocks dropped relativity corrections for 24 hours, roughly how far would positioning drift over your home city?',
    choices: Object.freeze([
      { id: 'meters', label: 'About 12 meters per day (barely noticeable)' },
      { id: 'km', label: 'About 11.6 kilometers per day (breaks navigation in hours)' },
      { id: 'earth', label: 'Over 40,000 kilometers per day (laps Earth)' },
    ]),
    correctId: 'km',
    computeProof(engine) {
      const res = engine.gr.gpsClockComparison();
      const driftMetersPerDay = res.value.uncorrectedDriftMPerDay;
      return {
        result: res,
        summary: `GPS ticks +${res.value.netUsPerDay.toFixed(2)} us/day faster than geoid W0, causing +${(driftMetersPerDay / 1000).toFixed(2)} km/day ranging error.`,
        explanation:
          'Weaker gravity at 20,200 km speeds clocks by ~+45.8 us/day while orbital speed slows them by ~-7.2 us/day. Multiplied by c, +38.575 us/day equals ~+11.56 km of navigation error every day.',
      };
    },
  },
  {
    id: 'geoid-paradox',
    category: 'GR + Geodesy',
    title: 'Sea-Level Equator vs North Pole Paradox',
    prompt:
      'At sea level, the Equator spins at ~465 m/s while the North Pole does not spin at all. How do sea-level atomic clocks compare?',
    choices: Object.freeze([
      { id: 'pole-faster', label: 'North Pole clock ticks significantly faster (no rotational SR dilation)' },
      { id: 'same', label: 'Both tick at the exact same rate on Earth’s rotating geoid (W0)' },
      { id: 'eq-faster', label: 'Equator clock ticks faster because it sits farther from center' },
    ]),
    correctId: 'same',
    computeProof(engine) {
      const vEq = engine.constants.omega_earth.value * engine.constants.R_earth_eq.value;
      const w0Res = engine.gr.gpsClockComparison();
      return {
        result: engine.accuracy.createScienceResult({
          value: { vEq_ms: vEq, w0_m2s2: engine.constants.W0_geoid.value },
          unit: 'm/s',
          tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
          model: 'gr-sr-rotating-geoid-w0-cancelation',
          validRange: 'Mean sea-level equipotential surface (IAG 2015 W0)',
          approximationNote: 'Equatorial bulge (~21.4 km radius excess) lifts equatorial potential to cancel -v_eq^2/(2c^2) spin slowing.',
          sourceRef: 'IAG 2015 W0; Ashby (2003)',
          representation: REPRESENTATIONS.MEASUREMENT,
        }),
        summary: `Equatorial rotation is ${vEq.toFixed(1)} m/s, yet effective geopotential W0 = ${engine.constants.W0_geoid.value.toFixed(1)} m^2/s^2 stays constant across sea level (match with ${w0Res.model}).`,
        explanation:
          'Earth’s centrifugal spin flattens the planet into an oblate spheroid (~21.4 km wider at the Equator). Being shallower in the gravity well speeds up equatorial clocks by exact magnitude to cancel SR rotational slowing!',
      };
    },
  },
  {
    id: 'andromeda-walk',
    category: 'SR Simultaneity',
    title: 'Andromeda Paradox at Walking Speed',
    prompt:
      'Two pedestrians cross paths at ±1.4 m/s looking at the Andromeda Galaxy (2.537 Mly away). By how much do their "Now" planes disagree at Andromeda?',
    choices: Object.freeze([
      { id: 'femto', label: 'Less than a femtosecond — walking speed is tiny' },
      { id: 'days', label: 'Roughly 8.65 days apart across opposite walkers' },
      { id: 'years', label: 'Over 2.5 million years apart' },
    ]),
    correctId: 'days',
    computeProof(engine) {
      const dAndr = 2.537e6 * engine.constants.ly.value;
      const walkBeta = 1.4 / engine.constants.c.value;
      const res = engine.sr.simultaneityShift(dAndr, walkBeta);
      const shiftDays = Math.abs(res.value) / engine.constants.day_s.value;
      const gapDays = shiftDays * 2;
      return {
        result: res,
        summary: `Each +/-1.4 m/s walker shifts Andromeda "Now" by +/-${shiftDays.toFixed(3)} days -> ${gapDays.toFixed(3)} days gap.`,
        explanation:
          'In Δt′ = -γ·v·Δx/c², Δx is ~2.4e22 m so even 1.4 m/s tilts the hyperplane of simultaneity across ~8.65 days. Neither walker can send faster-than-light signals or learn Andromeda’s future early.',
      };
    },
  },
  {
    id: 'terrell-sphere',
    category: 'Optical SR',
    title: 'Camera Photograph of a 0.95c Sphere',
    prompt:
      'You snap a real pinhole photograph of a solid sphere flying past at 0.95c. Ignoring Doppler color, what shape appears on the sensor?',
    choices: Object.freeze([
      { id: 'pancake', label: 'A severely squashed pancake 3.2x thinner in width' },
      { id: 'circle', label: 'Still an undistorted circle, rotated to expose part of the rear face' },
      { id: 'cone', label: 'A stretched horizontal teardrop' },
    ]),
    correctId: 'circle',
    computeProof(engine) {
      const res = engine.terrell.projectMesh({ shape: 'sphere', beta: 0.95, mode: 'OPTICAL', cameraDist: 22 });
      const axisRatio = res.value.aspectRatio;
      return {
        result: res,
        summary: `Terrell-Penrose optical projection gives width/height = ${axisRatio.toFixed(3)} with apparent rotation ${res.value.terrellRotation_deg.toFixed(1)} deg.`,
        explanation:
          'While synchronized lab rulers measure Lorentz contraction (width ~ 0.312x rest), light from the sphere’s far side left earlier in time and catches up with near-side light. Terrell & Penrose (1959) proved small-angle spheres always photograph circular!',
      };
    },
  },
  {
    id: 'eddington-limb',
    category: 'GR Optics',
    title: 'Solar Eclipse Starlight Deflection',
    prompt:
      'How does General Relativity’s predicted bending angle for starlight grazing the Sun’s edge (1.75 arcsec) compare to a naive Newtonian corpuscle calculation?',
    choices: Object.freeze([
      { id: 'half', label: 'Half as large (~0.88 arcsec)' },
      { id: 'equal', label: 'Identical (~0.88 arcsec); only time dilation differs' },
      { id: 'twice', label: 'Exactly twice as large (~1.751 arcsec vs 0.876 arcsec)' },
    ]),
    correctId: 'twice',
    computeProof(engine) {
      const res = engine.gr.solarLightDeflection();
      return {
        result: res,
        summary: `GR grazing solar limb angle = ${res.value.deflection_arcsec.toFixed(4)} arcsec vs naive Newtonian ${res.value.newtonian_arcsec.toFixed(4)} arcsec.`,
        explanation:
          'Newtonian deflection includes only temporal curvature (GM/r). Einstein’s 1915 metric adds an equal spatial curvature term, doubling light bending to 4GM/(c²b) = 1.751 arcsec — famously confirmed by Eddington & Dyson in 1919.',
      };
    },
  },
  {
    id: 'proxima-rocket',
    category: 'Propulsion',
    title: '1g Flip-and-Burn Rocket to Proxima Centauri',
    prompt:
      'In a 1g flip-and-burn trip to Proxima Centauri (4.25 ly), how does the required ideal photon rocket (exhaust = c) mass ratio compare to a chemical rocket (4.5 km/s)?',
    choices: Object.freeze([
      { id: 'close', label: 'Chemical needs roughly 50x more fuel than Photon drive' },
      { id: 'astro', label: 'Photon needs ~36:1 mass ratio, while Chemical exceeds 10^100,000 : 1' },
      { id: 'same', label: 'Both need about 1,000:1 because distance is identical' },
    ]),
    correctId: 'astro',
    computeProof(engine) {
      const d = 4.2465 * engine.constants.ly.value;
      const brach = engine.journeys.brachistochroneJourney(d, engine.constants.g0.value);
      const totalEta = 2 * brach.value.peakRapidity;
      const photon = engine.journeys.relativisticRocketRatio(totalEta, engine.constants.c.value);
      const chem = engine.journeys.relativisticRocketRatio(totalEta, 4500);
      return {
        result: photon,
        summary: `Ideal photon drive M0/Mf = ${photon.value.massRatio.toFixed(2)}:1, while chemical (4.5 km/s) requires 10^${Math.round(chem.value.log10MassRatio).toLocaleString('en-US')}:1!`,
        explanation:
          'The relativistic Ackeret equation M0/Mf = exp(Δη/β_e) puts exhaust speed in the exponent denominator. Raising exhaust speed to c brings Proxima into conceivable ratios (~36:1 ideal photon), while chemical exhaust diverges by over 100,000 orders of magnitude.',
      };
    },
  },
  {
    id: 'kerr-isco',
    category: 'Strong-Field GR',
    title: 'Spinning Gargantua-Class Black Hole ISCO',
    prompt:
      'Compared to a non-spinning Schwarzschild black hole (ISCO = 3.0 r_s), where does the Innermost Stable Circular Orbit sit for prograde gas around an extreme Kerr hole (χ = 0.998)?',
    choices: Object.freeze([
      { id: 'wider', label: 'Farther out (~6.0 r_s) due to centrifugal frame dragging' },
      { id: 'unchanged', label: 'Always stays at 3.0 r_s regardless of spin' },
      { id: 'inward', label: 'Much closer (~0.62 r_s), deep inside the static Schwarzschild photon sphere!' },
    ]),
    correctId: 'inward',
    computeProof(engine) {
      const res = engine.gr.kerrBlackHoleProfile(engine.constants.GM_sun.value * 1e8, 0.998);
      return {
        result: res,
        summary: `At χ = 0.998, outer horizon r_+ = ${(res.value.rPlusFactor / 2).toFixed(3)} r_s and prograde ISCO plunges to ${(res.value.progradeIscoFactor / 2).toFixed(3)} r_s.`,
        explanation:
          'Co-rotating spacetime frame-dragging supports prograde matter much closer to the event horizon, explaining both rapid X-ray disk variability and how Interstellar’s Gargantua keeps stable deep-potential orbits near r_+.',
      };
    },
  },
  {
    id: 'smbh-horizon-tide',
    category: 'Tidal Tensors',
    title: 'Spaghettification at Sgr A* vs a 5 Msun Hole',
    prompt:
      'A 2 m astronaut falls freely toward two black hole event horizons. Where is radial tidal stretching gentle enough to cross alive?',
    choices: Object.freeze([
      { id: 'stellar', label: 'Only at the small 5 Msun hole (smaller energy)' },
      { id: 'smbh', label: 'At supermassive Sgr A* (~4.3M Msun), where horizon tides are mild' },
      { id: 'neither', label: 'Tidal forces always go to infinity right at the event horizon' },
    ]),
    correctId: 'smbh',
    computeProof(engine) {
      const sgrMu = engine.constants.GM_sun.value * 4.3e6;
      const sgrRs = (2 * sgrMu) / (engine.constants.c.value ** 2);
      const res = engine.gr.tidalAccelerationAtRadius(sgrMu, sgrRs, 2.0);
      return {
        result: res,
        summary: `Sgr A* horizon 2 m tidal pull = ${res.value.horizonTidal_g.toExponential(2)} g (safe!), because tidal acceleration scales as 1/M^2 at r = r_s.`,
        explanation:
          'Tidal stretch 2GM·h/r³ evaluated at r = 2GM/c² scales inversely with M². A stellar 5 Msun hole shreds astronauts hundreds of km outside r_s, while supermassive holes like Sgr A* and M87* have surprisingly gentle horizons!',
      };
    },
  },
]);

export function createChallengesModule(engineGetter) {
  function list() {
    return CHALLENGE_DEFINITIONS;
  }

  function evaluateAttempt(challengeId, selectedChoiceId) {
    const def = CHALLENGE_DEFINITIONS.find((c) => c.id === challengeId);
    if (!def) {
      throw new PhysicsValidationError(
        'UNKNOWN_CHALLENGE',
        `Unknown field challenge "${String(challengeId)}"`,
        { field: 'challengeId', value: challengeId },
      );
    }
    const validChoice = def.choices.some((ch) => ch.id === selectedChoiceId);
    if (!validChoice) {
      throw new PhysicsValidationError(
        'INVALID_CHOICE',
        `Choice "${String(selectedChoiceId)}" does not exist for challenge "${def.id}"`,
        { field: 'selectedChoiceId', value: selectedChoiceId },
      );
    }

    const engine = engineGetter();
    const proof = def.computeProof(engine);
    const correct = selectedChoiceId === def.correctId;

    return createScienceResult({
      value: {
        challengeId: def.id,
        selectedChoiceId,
        correctId: def.correctId,
        correct,
        computedSummary: proof.summary,
        explanation: proof.explanation,
        proofResult: proof.result,
      },
      unit: proof.result.unit,
      tier: proof.result.tier,
      model: `challenge-${def.id}`,
      validRange: proof.result.validRange,
      approximationNote: proof.result.approximationNote,
      sourceRef: proof.result.sourceRef,
      representation: proof.result.representation,
    });
  }

  return Object.freeze({
    list,
    evaluateAttempt,
  });
}
