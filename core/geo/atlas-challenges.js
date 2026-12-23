/**
 * Predict-First Geodesy & Spatial Field Challenges powered live by core/ engine modules.
 * Pure, DOM-free ES module: zero browser, Node, or DOM globals.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { PhysicsValidationError } from '../errors.js';

const ATLAS_CHALLENGES = Object.freeze([
  {
    id: 'atlas-geodetic-vs-geocentric',
    title: 'Geodetic vs Geocentric Latitude Peak',
    prompt:
      'Because Earth is an oblate WGS84 spheroid (~21.4 km wider at the Equator), where is the angle (phi − psi) between true vertical plumb-line (geodetic) and center-pointing (geocentric) radius largest?',
    choices: Object.freeze([
      { id: 'zero', label: '0° everywhere — vertical always points directly at Earth’s center' },
      { id: '45deg', label: 'Around 45° latitude (~11.54 arcmin ≈ 21.4 km offset at surface)' },
      { id: 'pole', label: 'At the North and South Poles (> 1° difference)' },
    ]),
    correctId: '45deg',
    evaluate(engine) {
      const res = engine.geo.geodeticToGeocentricAndEcef({ lat: 45, lon: 0, height_m: 0 });
      const offsetArcmin = res.value.geodeticMinusGeocentricArcmin;
      return {
        result: res,
        summary: `At 45° N on WGS84: geodetic φ − geocentric ψ = ${offsetArcmin.toFixed(3)}′ (${res.value.geodeticMinusGeocentricDeg.toFixed(4)}°).`,
        explanation:
          'At 0° and 90° symmetry axes both angles agree (0′). Maximum flattening tilt occurs near φ ≈ 45° where tan(ψ) = (1 − e²)·tan(φ) shifts the center ray equatorward by ~11.54′.',
      };
    },
  },
  {
    id: 'atlas-wgs84-vs-sphere',
    title: 'WGS84 Ellipsoid vs Spherical Haversine',
    prompt:
      'Across a long corridor like London ↔ Jamshedpur (~7,795 km), how accurate is a quick spherical Haversine formula using mean radius 6,371 km?',
    choices: Object.freeze([
      { id: 'exact', label: 'Exact to within 1 meter — Earth is nearly spherical' },
      { id: 'delta', label: 'Differs by roughly 10–30 km (up to ~0.3–0.5% globally)' },
      { id: 'half', label: 'Underestimates by 50% near the Equator' },
    ]),
    correctId: 'delta',
    evaluate(engine) {
      const res = engine.geo.ellipsoidalDistanceVincenty(
        { lat: 51.5072, lon: -0.1276 },
        { lat: 22.8, lon: 86.18 },
      );
      return {
        result: res,
        summary: `London ↔ Jamshedpur WGS84 Vincenty = ${(res.value.distance_m / 1000).toFixed(2)} km vs Sphere Haversine ${(res.value.sphericalHaversine_m / 1000).toFixed(2)} km (delta ${(res.value.ellipsoidDelta_m / 1000).toFixed(2)} km).`,
        explanation:
          'Earth’s flattening f = 1/298.257 stretches equatorial radii and flattens polar curvature, creating ~0.3–0.5% systematic geodesic differences compared with a mean sphere.',
      };
    },
  },
  {
    id: 'atlas-chord-vs-surface',
    title: '3D ECEF Interior Chord vs Surface Geodesic',
    prompt:
      'Compare the surface WGS84 geodesic between Jamshedpur and New York City (~12,662 km) against a straight Euclidean 3D chord passing through Earth’s interior.',
    choices: Object.freeze([
      { id: 'longer', label: 'The straight 3D tunnel is longer due to core gravity' },
      { id: 'shorter', label: 'Always strictly shorter (~10,678 km) — piercing ~2,700+ km beneath the ellipsoid' },
      { id: 'equal', label: 'Equal whenever elevation difference Δh = 0' },
    ]),
    correctId: 'shorter',
    evaluate(engine) {
      const res = engine.geo.compareLocations3D(
        { lat: 22.8, lon: 86.18, elevation_m: 159 },
        { lat: 40.7128, lon: -74.006, elevation_m: 10 },
      );
      return {
        result: res,
        summary: `Surface WGS84 = ${(res.value.surfaceGeodesic_m / 1000).toFixed(1)} km vs 3D ECEF Chord = ${(res.value.euclidean3D_m / 1000).toFixed(1)} km (midpoint depth ~${(res.value.midpointDepthBelowEllipsoid_m / 1000).toFixed(0)} km).`,
        explanation:
          'In 3D Euclidean geometry a straight chord between non-coincident boundary points is always shorter than any surface path, saving ~1,983 km (~6.6 ms of vacuum light travel time) on Jamshedpur ↔ NYC.',
      };
    },
  },
  {
    id: 'atlas-somigliana-slope',
    title: 'Gravity & Vertical Clock Sensitivity Equator vs Pole',
    prompt:
      'How does WGS84 Somigliana surface gravity g(φ) change from the Equator to the Poles, and what does that mean for vertical clock rate (g·Δh/c²)?',
    choices: Object.freeze([
      { id: 'pole-stronger', label: 'Stronger at the Pole (~9.832 vs ~9.780 m/s², +0.53% stronger clock slope per 100 m)' },
      { id: 'eq-stronger', label: 'Stronger at the Equator because rotation adds downward force' },
      { id: 'constant', label: 'Identical g0 = 9.80665 m/s² at every sea-level latitude' },
    ]),
    correctId: 'pole-stronger',
    evaluate(engine) {
      const eq = engine.gr.somiglianaGravity(0, 0);
      const pole = engine.gr.somiglianaGravity(90, 0);
      const pct = ((pole.value.gamma0_ms2 - eq.value.gamma0_ms2) / eq.value.gamma0_ms2) * 100;
      return {
        result: pole,
        summary: `WGS84 Somigliana g(0°) = ${eq.value.gamma0_ms2.toFixed(4)} vs g(90°) = ${pole.value.gamma0_ms2.toFixed(4)} m/s² (+${pct.toFixed(3)}%).`,
        explanation:
          'Polar flattening moves the poles ~21.4 km closer to Earth’s mass center and removes outward centrifugal acceleration, raising g by ~0.53% from Equator to Pole.',
      };
    },
  },
]);

export function listAtlasChallenges() {
  return ATLAS_CHALLENGES;
}

export function evaluateAtlasChallenge(engine, challengeId, selectedChoiceId) {
  const def = ATLAS_CHALLENGES.find((c) => c.id === challengeId);
  if (!def) {
    throw new PhysicsValidationError('UNKNOWN_CHALLENGE', `Unknown Atlas challenge "${String(challengeId)}"`, {
      field: 'challengeId',
      value: challengeId,
    });
  }
  if (!def.choices.some((ch) => ch.id === selectedChoiceId)) {
    throw new PhysicsValidationError('INVALID_CHOICE', `Invalid choice "${String(selectedChoiceId)}"`, {
      field: 'selectedChoiceId',
      value: selectedChoiceId,
    });
  }
  const proof = def.evaluate(engine);
  return createScienceResult({
    value: {
      challengeId: def.id,
      selectedChoiceId,
      correctId: def.correctId,
      correct: selectedChoiceId === def.correctId,
      computedSummary: proof.summary,
      explanation: proof.explanation,
      proofResult: proof.result,
    },
    unit: proof.result.unit,
    tier: proof.result.tier ?? ACCURACY_TIERS.EXACT_MODEL,
    model: `challenge-${def.id}`,
    validRange: proof.result.validRange,
    approximationNote: proof.result.approximationNote,
    sourceRef: proof.result.sourceRef,
    representation: proof.result.representation ?? REPRESENTATIONS.GEOMETRIC,
  });
}
