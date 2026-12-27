/**
 * RelativMap v9.1.0 — Unified Contextual Help Catalog & Mode-Aware Context Resolver.
 * Combines Workspaces 1–4 and 5–8 catalogs + explicit coverage exclusions + live context resolution.
 * Pure DOM-free module.
 */

import { HELP_ENTRIES_EARTH_REL } from './help-catalog-earth-rel.js';
import { HELP_ENTRIES_COSMOS_VER } from './help-catalog-cosmos-ver.js';
import { LEARNING_DEPTHS } from './learning-preferences.js';
import { ACCURACY_TIERS, deepFreeze } from '../accuracy.js';

export const HELP_ENTRIES = deepFreeze([
  ...HELP_ENTRIES_EARTH_REL,
  ...HELP_ENTRIES_COSMOS_VER,
]);

export const HELP_BY_ID = Object.freeze(
  Object.fromEntries(HELP_ENTRIES.map((e) => [e.id, e])),
);

/**
 * Pure offline scientific glossary linking plain-English Beginner explanations,
 * concise technical notes, and verified workspace help/tutorial destinations.
 */
export const SCIENTIFIC_GLOSSARY = deepFreeze([
  {
    id: 'wgs84-ellipsoid',
    term: 'WGS84 Ellipsoid',
    aliases: ['wgs84', 'ellipsoid', 'oblate', 'geodetic'],
    workspace: 'atlas',
    plain: 'Earth bulges slightly at the equator from spinning, so mapmakers model it as a slightly flattened sphere rather than a perfect ball.',
    technical: 'Standard reference ellipsoid (a = 6,378,137 m, 1/f = 298.257223563) underlying GPS coordinates and Vincenty surface geodesics.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'atlas.geodesy.lab',
    tutorialId: 'atlas.projection-tissot',
    relatedTerms: ['geoid-w0', 'egm96-undulation', 'tissot-indicatrix'],
  },
  {
    id: 'geoid-w0',
    term: 'Geoid & W₀',
    aliases: ['geoid', 'w0', 'sea level', 'equipotential'],
    workspace: 'atlas',
    plain: 'Mean sea level is a bumpy gravity surface where water sits still—a clock placed anywhere along it ticks at the exact same rate.',
    technical: 'Reference gravitational equipotential surface (W₀ = 6.26368534×10⁷ m²/s² per IAU 2015 B3) fixing the SI second on Earth.',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    helpId: 'atlas.altitude.sliders',
    tutorialId: 'atlas.gps-clock',
    relatedTerms: ['wgs84-ellipsoid', 'egm96-undulation', 'gps-relativistic-offset'],
  },
  {
    id: 'egm96-undulation',
    term: 'EGM96 Geoid Undulation',
    aliases: ['egm96', 'undulation', 'geoid height', 'orthometric'],
    workspace: 'atlas',
    plain: 'The gap between smooth mapmaker sea level and real gravity sea level, caused by uneven rock masses inside Earth (up to ~106 m).',
    technical: 'Harmonic expansion offset N separating ellipsoidal height h (GPS) from orthometric elevation H above the geoid: h = H + N.',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    helpId: 'atlas.geodesy.lab',
    tutorialId: null,
    relatedTerms: ['wgs84-ellipsoid', 'geoid-w0'],
  },
  {
    id: 'tissot-indicatrix',
    term: 'Tissot’s Indicatrix',
    aliases: ['tissot', 'indicatrix', 'mercator', 'equal earth', 'distortion'],
    workspace: 'atlas',
    plain: 'Tiny identical circles placed across a globe so you can instantly see how flattening Earth stretches sizes or twists angles.',
    technical: 'Local Jacobian ellipse of a map projection: Mercator preserves angles (k = sec φ, area ∝ sec²φ), while Equal Earth preserves area (det J = 1).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'atlas.projections.mode',
    tutorialId: 'atlas.projection-tissot',
    relatedTerms: ['wgs84-ellipsoid'],
  },
  {
    id: 'gps-relativistic-offset',
    term: 'GPS Relativistic Offset',
    aliases: ['gps', 'einstein calibration', 'synthesizer', '38.57', 'clock drift'],
    workspace: 'atlas',
    plain: 'High-flying GPS clocks speed up because gravity is weaker (+45.78 μs/d) while their fast speed slows them down (−7.21 μs/d), leaving +38.57 μs/d fast unless tuned before launch.',
    technical: 'Weak-field balance Δf/f ≈ ΔΦ/c² − v²/(2c²); factory offset detunes the 10.23 MHz carrier by −4.4647×10⁻¹⁰ (≈ −38.57 μs/day) for nominal MEO orbits.',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    helpId: 'atlas.gps.drift',
    tutorialId: 'atlas.gps-clock',
    relatedTerms: ['geoid-w0', 'lorentz-factor', 'proper-time'],
  },
  {
    id: 'rapidity-eta',
    term: 'Rapidity (η)',
    aliases: ['rapidity', 'eta', 'hyperbolic', 'tanh'],
    workspace: 'velocity',
    plain: 'A smooth speed dial that never gets jammed near the speed of light—equal steps add nicely even at 99.99% of light speed.',
    technical: 'Hyperbolic velocity parameter η = atanh(β) so β = tanh η, γ = cosh η, and collinear boosts add linearly: η_net = η₁ + η₂.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'velocity.rapidity.controls',
    tutorialId: 'velocity.minkowski-boost',
    relatedTerms: ['lorentz-factor', 'minkowski-interval'],
  },
  {
    id: 'lorentz-factor',
    term: 'Lorentz Factor (γ)',
    aliases: ['lorentz', 'gamma', 'time dilation', 'length contraction'],
    workspace: 'velocity',
    plain: 'The stretch number telling you how much slower moving clocks tick and how much shorter moving objects measure as speed grows.',
    technical: 'Dimensionless factor γ = (1 − β²)⁻¹/² = cosh η governing Δt = γΔτ, L = L₀/γ, and relativistic energy E = γmc² (computed cancellation-free via cosh η).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'velocity.rapidity.controls',
    tutorialId: 'velocity.light-clock',
    relatedTerms: ['rapidity-eta', 'proper-time', 'terrell-penrose'],
  },
  {
    id: 'terrell-penrose',
    term: 'Terrell–Penrose Rotation',
    aliases: ['terrell', 'penrose', 'optical rotation', 'photon lag'],
    workspace: 'velocity',
    plain: 'Because light from the back of a fast-moving object arrives late at your camera, a fast cube looks turned around instead of simply squashed flat.',
    technical: 'Purely optical light-travel-time effect distinct from simultaneous Lorentz length contraction: rays reaching a pinhole camera concurrently reveal a rotated silhouette by arcsin(β).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'velocity.workspace.overview',
    tutorialId: 'velocity.lorentz-vs-terrell',
    relatedTerms: ['lorentz-factor', 'relativistic-doppler'],
  },
  {
    id: 'proper-time',
    term: 'Proper Time (τ)',
    aliases: ['proper time', 'tau', 'wrist clock', 'worldline'],
    workspace: 'velocity',
    plain: 'The time actually ticked off on a clock travelling right alongside you—every observer agrees on what their own wristwatch reads.',
    technical: 'Lorentz-invariant arc length along a timelike worldline: dτ = √(−ds²)/c; strictly maximized along unaccelerated inertial paths in flat spacetime.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'velocity.lightclock.lab',
    tutorialId: 'velocity.light-clock',
    relatedTerms: ['minkowski-interval', 'twin-paradox'],
  },
  {
    id: 'minkowski-interval',
    term: 'Minkowski Interval (s²)',
    aliases: ['minkowski', 'light cone', 'spacetime interval', 'timelike', 'spacelike'],
    workspace: 'velocity',
    plain: 'Even when observers disagree on distances and times separately, everyone measures the exact same combined spacetime separation between two events.',
    technical: 'Pseudo-Euclidean invariant ds² = −c²dt² + dx² + dy² + dz²; classifies separations into timelike (s²<0), null light cone (s²=0), and spacelike (s²>0).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'velocity.spacetime.minkowski',
    tutorialId: 'velocity.minkowski-boost',
    relatedTerms: ['rapidity-eta', 'proper-time', 'twin-paradox'],
  },
  {
    id: 'relativistic-doppler',
    term: 'Relativistic Doppler & Aberration',
    aliases: ['doppler', 'blueshift', 'beaming', 'aberration', 'headlight'],
    workspace: 'velocity',
    plain: 'Fast approaching light looks bluer, brighter, and squished forward like headlights in rain; side-on motion still redshifts slightly because moving clocks run slow.',
    technical: 'Frequency shift δ = [γ(1 − β cos θ_obs)]⁻¹ = γ(1 + β cos θ_emit); θ_emit = 90° yields blueshift δ = γ, whereas θ_obs = 90° isolates transverse redshift δ = 1/γ.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'velocity.doppler.lab',
    tutorialId: 'velocity.doppler-beaming',
    relatedTerms: ['lorentz-factor', 'terrell-penrose', 'cosmological-redshift'],
  },
  {
    id: 'schwarzschild-radius',
    term: 'Schwarzschild Radius (r_s)',
    aliases: ['schwarzschild', 'event horizon', 'r_s', 'black hole radius'],
    workspace: 'gravity',
    plain: 'How tightly you would have to squeeze a mass so that not even light can climb back out—for the Sun, that would be about 3 km wide.',
    technical: 'Event-horizon coordinate radius of a static, uncharged, spherical mass: r_s = 2GM/c². External static clocks tick at dτ/dt∞ = √(1 − r_s/r).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'gravity.spacetime.flamm',
    tutorialId: 'gravity.proper-distance',
    relatedTerms: ['kerr-spin', 'isco', 'flamm-paraboloid'],
  },
  {
    id: 'kerr-spin',
    term: 'Kerr Spin (χ)',
    aliases: ['kerr', 'spin', 'frame dragging', 'ergosphere', 'chi'],
    workspace: 'gravity',
    plain: 'A spinning black hole twists space around itself like a whirlpool, letting nearby gas orbit closer and shrinking its horizon radius slightly.',
    technical: 'Dimensionless angular momentum parameter χ = a/M = cJ/(GM²) ∈ [0, 1]; shifts outer horizon to r_+ = M(1 + √(1 − χ²)) and drags inertial frames (Lense–Thirring).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'gravity.spacetime.flamm',
    tutorialId: 'gravity.flamm-lensing',
    relatedTerms: ['schwarzschild-radius', 'isco'],
  },
  {
    id: 'isco',
    term: 'ISCO',
    aliases: ['innermost stable circular orbit', 'accretion disk'],
    workspace: 'gravity',
    plain: 'The closest safe racetrack ring where matter can keep orbiting a black hole without spiralling straight inward.',
    technical: 'Innermost Stable Circular Orbit: r_ISCO = 3 r_s (6M) for Schwarzschild (χ = 0), falling to 1M for prograde extremal Kerr (χ → 1) and rising to 9M retrograde.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'gravity.orbits.gw',
    tutorialId: null,
    relatedTerms: ['schwarzschild-radius', 'kerr-spin'],
  },
  {
    id: 'shapiro-delay',
    term: 'Shapiro Time Delay',
    aliases: ['shapiro', 'radar delay', 'cassini', 'grazing'],
    workspace: 'transit',
    plain: 'Radio signals passing right near the Sun take an extra ~200 microseconds to arrive because space and time stretch inside the Sun’s gravity well.',
    technical: 'Fourth classical test of GR: round-trip light delay Δt ≈ 4GM/c³ · ln(4 r₁ r₂ / b²), tested to ~2×10⁻⁵ by Cassini solar conjunction tracking.',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    helpId: 'transit.shapiro.ping',
    tutorialId: null,
    relatedTerms: ['einstein-ring', 'schwarzschild-radius'],
  },
  {
    id: 'flamm-paraboloid',
    term: 'Flamm’s Paraboloid',
    aliases: ['flamm', 'rubber sheet', 'embedding', 'funnel'],
    workspace: 'gravity',
    plain: 'A frozen snapshot drawing how rulers stretch near a star or black hole—it is NOT a marble funnel showing why things fall downward.',
    technical: 'Isometric embedding z(r) = 2√(r_s(r − r_s)) of the t = const, θ = π/2 Schwarzschild spatial slice; excludes time curvature (g_tt) that drives low-speed falling.',
    accuracyClass: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
    helpId: 'gravity.spacetime.flamm',
    tutorialId: 'gravity.flamm-lensing',
    relatedTerms: ['schwarzschild-radius', 'proper-time'],
  },
  {
    id: 'einstein-ring',
    term: 'Einstein Ring (θ_E)',
    aliases: ['einstein ring', 'gravitational lensing', 'eddington', 'deflection'],
    workspace: 'gravity',
    plain: 'When a star or galaxy lines up straight behind a massive foreground object, its bent light smears into a glowing circle around the mass.',
    technical: 'Point-mass thin-lens radius θ_E = √(4GM D_ls / (c² D_l D_s)); solar-limb weak-field bending α = 4GM/(c²R☉) ≈ 1.751″ (double Newtonian 0.875″).',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    helpId: 'gravity.lensing.lab',
    tutorialId: 'gravity.flamm-lensing',
    relatedTerms: ['shapiro-delay', 'da-dl-duality'],
  },
  {
    id: 'brachistochrone',
    term: 'Brachistochrone Trajectory',
    aliases: ['brachistochrone', 'flip and burn', '1g', 'constant acceleration'],
    workspace: 'transit',
    plain: 'A hypothetical rocket journey that speeds up comfortably at 1g halfway there, flips around at the midpoint, and brakes smoothly to arrive at rest.',
    technical: 'Hyperbolic Rindler motion: x(τ) = (c²/a)(cosh(aτ/c) − 1), t(τ) = (c/a)sinh(aτ/c) per leg; assumes continuous proper acceleration well beyond current propulsion.',
    accuracyClass: ACCURACY_TIERS.HYPOTHETICAL,
    helpId: 'transit.voyages.lab',
    tutorialId: 'transit.brachistochrone-twins',
    relatedTerms: ['twin-paradox', 'proper-time'],
  },
  {
    id: 'twin-paradox',
    term: 'Twin Paradox Turnaround',
    aliases: ['twin paradox', 'simultaneity jump', 'aging', 'turnaround'],
    workspace: 'transit',
    plain: 'The traveling twin ages less because they switch directions halfway home—that turn breaks the symmetry and skips across years of Earth’s timeline.',
    technical: 'Non-inertial velocity reversal tilts the traveler’s hyperplane of simultaneity across the stay-at-home worldline, producing a strictly shorter proper time ∫dτ.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'transit.twin.lab',
    tutorialId: 'transit.brachistochrone-twins',
    relatedTerms: ['proper-time', 'minkowski-interval', 'brachistochrone'],
  },
  {
    id: 'flrw-scale-factor',
    term: 'FLRW Scale Factor (a)',
    aliases: ['flrw', 'scale factor', 'comoving', 'friedmann', 'lambda-cdm'],
    workspace: 'cosmos',
    plain: 'A cosmic ruler tracking how far apart average galaxies sit compared to today (a = 1 right now; a = 0.5 when the universe was half its present stretch).',
    technical: 'Metric expansion function a(t) = (1 + z)⁻¹ evolving under the Friedmann equation H²(a) = H₀²[Ω_r a⁻⁴ + Ω_m a⁻³ + Ω_k a⁻² + Ω_Λ].',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    helpId: 'cosmos.expansion.lab',
    tutorialId: 'cosmos.expansion-horizons',
    relatedTerms: ['cosmological-redshift', 'da-dl-duality', 'hubble-sphere'],
  },
  {
    id: 'cosmological-redshift',
    term: 'Cosmological Redshift (z)',
    aliases: ['redshift', 'lambda', 'stretching', 'planck', 'sh0es'],
    workspace: 'cosmos',
    plain: 'As space expands while light travels for billions of years, its waves stretch out longer and redder—telling us how much the universe grew since launch.',
    technical: 'Defined by 1 + z = λ_obs / λ_emit = a₀ / a(t_emit); physically caused by FLRW metric expansion rather than a static-space Doppler recoil.',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    helpId: 'cosmos.model.redshift',
    tutorialId: 'cosmos.expansion-horizons',
    relatedTerms: ['flrw-scale-factor', 'da-dl-duality', 'relativistic-doppler'],
  },
  {
    id: 'da-dl-duality',
    term: 'D_A vs D_L Duality',
    aliases: ['angular diameter', 'luminosity distance', 'etherington', 'turnaround'],
    workspace: 'cosmos',
    plain: 'Very distant galaxies can actually look wider on the sky than closer ones because they sent their light when the young universe was much more compact.',
    technical: 'Etherington distance duality D_L = (1+z) D_C = (1+z)² D_A (flat FLRW); D_A(z) peaks near z ≈ 1.6 in Planck 2018 ΛCDM before declining at higher z.',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    helpId: 'cosmos.distances.lab',
    tutorialId: 'cosmos.expansion-horizons',
    relatedTerms: ['flrw-scale-factor', 'cosmological-redshift', 'einstein-ring'],
  },
  {
    id: 'hubble-sphere',
    term: 'Hubble Sphere vs Horizon',
    aliases: ['hubble sphere', 'particle horizon', 'event horizon', 'recession'],
    workspace: 'cosmos',
    plain: 'The Hubble sphere marks where space stretches faster than light right now—yet light emitted past it can still reach us later if the expansion rate slows.',
    technical: 'Distinct cosmological boundaries: Hubble radius D_H = c/H(z) vs causal Particle Horizon (past visibility) and Cosmic Event Horizon (future reachability).',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    helpId: 'cosmos.horizons.lab',
    tutorialId: 'cosmos.expansion-horizons',
    relatedTerms: ['flrw-scale-factor', 'cosmological-redshift'],
  },
  {
    id: 'hr-diagram',
    term: 'HR Diagram',
    aliases: ['hertzsprung', 'russell', 'main sequence', 'spectral', 'luminosity'],
    workspace: 'observatory',
    plain: 'A cosmic family photo sorting stars by color temperature (hot blue on the left, cool red on the right) and true brightness, revealing giants and dwarfs.',
    technical: 'Plots luminosity L = 4πR²σ_SB T_eff⁴ (or absolute magnitude M_V) against inverted T_eff; separates Main Sequence hydrogen burners from giants and white dwarfs.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'observatory.stars.hr',
    tutorialId: 'observatory.hr-parallax',
    relatedTerms: ['stellar-parallax', 'transit-depth'],
  },
  {
    id: 'stellar-parallax',
    term: 'Stellar Parallax (pc)',
    aliases: ['parallax', 'parsec', 'arcsecond', 'gaia', 'hipparcos'],
    workspace: 'observatory',
    plain: 'Hold a thumb in front of your face and blink left/right—nearby stars wiggle against far stars as Earth swings around the Sun, revealing their true distance.',
    technical: 'Trigonometric distance d_pc = 1 / p_arcsec for baseline 1 AU (1 pc ≈ 3.26156 ly); catalogue stars draw directly on Gaia/Hipparcos astrometry.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'observatory.stars.hr',
    tutorialId: 'observatory.hr-parallax',
    relatedTerms: ['hr-diagram'],
  },
  {
    id: 'transit-depth',
    term: 'Transit Depth (ppm)',
    aliases: ['transit', 'exoplanet', 'dip', 'light curve', 'ppm'],
    workspace: 'observatory',
    plain: 'When a planet passes directly in front of its star, it blocks a tiny fraction of starlight—big planets block more light, letting telescopes measure their size.',
    technical: 'Geometric flux drop ΔF/F ≈ (R_p / R_*)² (ignoring limb darkening), expressed in percent or parts per million (1% = 10,000 ppm).',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'observatory.exoplanets.lab',
    tutorialId: 'observatory.hr-parallax',
    relatedTerms: ['hr-diagram'],
  },
  {
    id: 'tdb-time-standards',
    term: 'TDB & Time Standards',
    aliases: ['tdb', 'utc', 'tai', 'tt', 'leap second', 'ephemeris'],
    workspace: 'timeflow',
    plain: 'Civil clocks (UTC) occasionally add leap seconds to match Earth’s spin, while astronomy uses smooth atomic clocks adjusted for Earth’s orbit and gravity (TDB).',
    technical: 'Time chain UTC → TAI (+ΔAT leap s) → TT (+32.184 s) → TDB (periodic ±1.66 ms solar-potential correction) driving ephemeris positions cleanly.',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    helpId: 'timeflow.time.ephemeris',
    tutorialId: 'timeflow.observatory-intro',
    relatedTerms: ['ssb-barycenter', 'symplectic-1pn'],
  },
  {
    id: 'ssb-barycenter',
    term: 'Solar System Barycenter (SSB)',
    aliases: ['barycenter', 'ssb', 'wobble', 'jupiter', 'center of mass'],
    workspace: 'timeflow',
    plain: 'Because Jupiter is so heavy, the true balance point of our Solar System wanders right near—and sometimes outside—the edge of the Sun itself.',
    technical: 'Inertial origin of Solar System ephemerides computed via mass-weighted sum r_SSB = Σ m_i r_i / Σ m_i across planets and Sun.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'timeflow.nbody.sandbox',
    tutorialId: 'timeflow.observatory-intro',
    relatedTerms: ['tdb-time-standards', 'symplectic-1pn'],
  },
  {
    id: 'symplectic-1pn',
    term: 'Symplectic Integrator & 1PN',
    aliases: ['symplectic', 'leapfrog', 'yoshida', '1pn', 'n-body', 'precession'],
    workspace: 'timeflow',
    plain: 'A special step-by-step physics solver that keeps orbital energy from drifting wildly over long runs, plus Einstein’s first gravity tweak that shifts Mercury’s orbit.',
    technical: 'Time-reversible symplectic integrator (e.g., Velocity Verlet / Yoshida) preserving phase-space volume, optionally augmented by 1PN EIH perihelion-precession acceleration.',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    helpId: 'timeflow.nbody.sandbox',
    tutorialId: 'timeflow.observatory-intro',
    relatedTerms: ['ssb-barycenter', 'tdb-time-standards', 'schwarzschild-radius'],
  },
  {
    id: 'ieee754-cancellation',
    term: 'IEEE-754 Cancellation',
    aliases: ['float64', 'cancellation', 'precision', 'catastrophic', '16 digits'],
    workspace: 'verify',
    plain: 'Standard computer numbers store about 16 digits. Subtracting two nearly identical values wipes out the meaningful digits—like measuring a hairline with a shaky ruler.',
    technical: 'Loss of significance when computing f(x) = 1 − √(1−x) for |x| ≪ 1 in binary64; eliminated analytically by rationalizing to x / (1 + √(1−x)) or hyperbolic cosh/sinh identities.',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    helpId: 'verify.numerical.precision',
    tutorialId: 'verify.precision-benchmarks',
    relatedTerms: ['rapidity-eta'],
  },
]);

export const GLOSSARY_BY_ID = Object.freeze(
  Object.fromEntries(SCIENTIFIC_GLOSSARY.map((g) => [g.id, g])),
);

export const CONTROL_TO_HELP_ID = Object.freeze(
  HELP_ENTRIES.reduce((acc, entry) => {
    for (const cid of entry.controlIds || []) {
      acc[cid] = entry.id;
    }
    return acc;
  }, {}),
);

function matchGlossaryTermsForEntry(entry, maxTerms = 4) {
  const entryId = entry?.id || '';
  const ws = entry?.workspace || '';
  const hay = `${entry?.title || ''} ${entry?.shortDescription || ''} ${entry?.purpose || ''} ${entry?.scientificSummary || ''} ${entry?.equation || ''} ${entry?.whySimple || ''}`.toLowerCase();
  const scored = [];
  for (const g of SCIENTIFIC_GLOSSARY) {
    let score = 0;
    if (g.helpId === entryId) score += 20;
    if (g.workspace === ws) score += 3;
    const termLow = g.term.toLowerCase().replace(/\s*\([^)]*\)/g, '');
    if (termLow.length >= 4 && hay.includes(termLow)) score += 10;
    for (const alias of g.aliases || []) {
      const a = String(alias || '').toLowerCase();
      if (a.length >= 3 && hay.includes(a)) score += 4;
    }
    if (score >= 7 || g.helpId === entryId) {
      scored.push({ g, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.g.term.localeCompare(b.g.term));
  return scored.slice(0, maxTerms).map((x) => x.g);
}

/**
 * Transparently documented exclusions for the Stage 10.3 Control Coverage Audit:
 * Only generic modal chrome buttons, trivial dismiss buttons, duplicate subtab pills already
 * documented by their view/subtab help entry, and visual stepper pairs covered by parent sliders
 * are excluded (never hiding meaningful scientific inputs or toggles).
 */
export const COVERAGE_EXCLUSIONS = deepFreeze([
  { id: 'atlas-banner-dismiss', workspace: 'atlas', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'vel-banner-dismiss', workspace: 'velocity', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'cos-banner-dismiss', workspace: 'cosmos', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'tv-banner-dismiss', workspace: 'transit', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'obs-banner-dismiss', workspace: 'observatory', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'ver-banner-dismiss', workspace: 'verify', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'tf-cmp-close-btn', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Compare dialog' },
  { id: 'tf-ctx-close', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Context menu' },
  { id: 'tf-ctx-more-toggle', workspace: 'timeflow', reason: 'Expand/collapse secondary actions toggle in Context menu' },
  { id: 'tf-disc-close-btn', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Discovery dialog' },
  { id: 'tf-info-close-btn', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Info Centre' },
  { id: 'tf-cmp-info-a', workspace: 'timeflow', reason: 'Shortcut to Info Centre (covered by tf-open-info-btn)' },
  { id: 'tf-cmp-info-b', workspace: 'timeflow', reason: 'Shortcut to Info Centre (covered by tf-open-info-btn)' },
  { id: 'tf-cmp-select-a', workspace: 'timeflow', reason: 'Object picker inside Compare dialog (covered by timeflow.dialogs.info)' },
  { id: 'tf-cmp-select-b', workspace: 'timeflow', reason: 'Object picker inside Compare dialog (covered by timeflow.dialogs.info)' },
  { id: 'tf-cmp-swap-btn', workspace: 'timeflow', reason: 'Swap picker order inside Compare dialog' },
  { id: 'tf-cmp-link-btn', workspace: 'timeflow', reason: 'Sync comparison selection to active viewport' },
  { id: 'tf-cmp-transit-btn', workspace: 'timeflow', reason: 'Bridge compare pair directly into Transit (covered by timeflow.dialogs.info)' },
  { id: 'tf-dist-select-a', workspace: 'timeflow', reason: 'Distance calculator picker A (covered by timeflow.dialogs.info)' },
  { id: 'tf-dist-select-b', workspace: 'timeflow', reason: 'Distance calculator picker B (covered by timeflow.dialogs.info)' },
  { id: 'tf-dist-swap-btn', workspace: 'timeflow', reason: 'Swap distance calculator targets' },
  { id: 'tf-dist-beam-btn', workspace: 'timeflow', reason: 'Preview light beam between distance targets (covered by tf-tog-beam)' },
  { id: 'tf-dist-transit-btn', workspace: 'timeflow', reason: 'Bridge distance targets to Transit' },
  { id: 'tf-tour-exit', workspace: 'timeflow', reason: 'Tour overlay exit chrome button' },
  { id: 'tf-tour-info', workspace: 'timeflow', reason: 'Open Info Centre for active tour stop' },
  { id: 'tf-tour-next', workspace: 'timeflow', reason: 'Advance active Timeflow tour step' },
  { id: 'tf-tour-prev', workspace: 'timeflow', reason: 'Previous active Timeflow tour step' },
  { id: 'tf-whatif-restore-btn', workspace: 'timeflow', reason: 'Restore Solar System after What-If N-body perturbation' },
  { id: 'tf-info-bridge-gravity', workspace: 'timeflow', reason: 'Info Centre cross-link to Gravity (covered by timeflow.dialogs.info)' },
  { id: 'tf-info-bridge-transit', workspace: 'timeflow', reason: 'Info Centre cross-link to Transit (covered by timeflow.dialogs.info)' },
  { id: 'tf-info-compare-btn', workspace: 'timeflow', reason: 'Info Centre compare action' },
  { id: 'tf-info-fav-btn', workspace: 'timeflow', reason: 'Toggle favourite star in Info Centre' },
  { id: 'tf-info-parent-btn', workspace: 'timeflow', reason: 'Jump to host parent body from Info Centre' },
  { id: 'tf-info-track-btn', workspace: 'timeflow', reason: 'Track body from Info Centre' },
  { id: 'tf-info-zoom-btn', workspace: 'timeflow', reason: 'Zoom close-up from Info Centre' },
  { id: 'obs-export-evo', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-exo', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-ext', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-gal', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-mm', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-star', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'tf-edit-dismiss', workspace: 'timeflow', reason: 'Dismiss chrome button' },
  { id: 'ver-edit-id', workspace: 'verify', reason: 'Hidden input element tracking edited Gazetteer row ID' },
  { id: 'clean-mode-btn', workspace: 'shared', reason: 'Global topbar clean recording toggle' },
  { id: 'manual-open-btn', workspace: 'shared', reason: 'Global topbar Manual modal trigger' },
  { id: 'manual-close-btn', workspace: 'shared', reason: 'Manual modal close button' },
  { id: 'manual-search', workspace: 'shared', reason: 'Manual text search input' },
  { id: 'manual-search-clear', workspace: 'shared', reason: 'Manual search clear chrome button' },
  { id: 'inspector-close', workspace: 'shared', reason: 'Model Details modal close chrome button' },
  { id: 'export-close-btn', workspace: 'shared', reason: 'Export Preview close chrome button' },
  { id: 'export-copy-btn', workspace: 'shared', reason: 'Export JSON copy utility' },
  { id: 'export-download-btn', workspace: 'shared', reason: 'Export file download utility' },
  { id: 'export-share-btn', workspace: 'shared', reason: 'Export Web Share / Capacitor utility' },
  { id: 'tab-atlas', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-velocity', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-gravity', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-transit', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-cosmos', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-obs', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-timeflow', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-verify', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
]);

/**
 * Resolves a help entry by helpId OR controlId, overlaying active mode/disabled context
 * and shaping educational density according to learning depth preference.
 */
export function resolveContextualHelp(idOrControlId, liveCtx = {}, depth = LEARNING_DEPTHS.BALANCED) {
  const key = String(idOrControlId || '').trim();
  const base = HELP_BY_ID[key] || HELP_BY_ID[CONTROL_TO_HELP_ID[key]] || null;
  if (!base) return null;

  let merged = { ...base };
  let activeModeLabel = liveCtx?.modeLabel || '';
  if (base.contexts && typeof liveCtx?.activeContextKey === 'string' && base.contexts[liveCtx.activeContextKey]) {
    const ov = base.contexts[liveCtx.activeContextKey];
    merged = {
      ...merged,
      ...ov,
      limitations: ov.limitations || merged.limitations,
    };
    activeModeLabel = ov.modeLabel || activeModeLabel;
  }

  let disabledNote = '';
  if (liveCtx?.disabledReason) {
    disabledNote = String(liveCtx.disabledReason);
  } else if (liveCtx?.isDisabled) {
    disabledNote = 'This control is currently unavailable under the active mode or selection.';
  }

  const effectiveDepth = Object.values(LEARNING_DEPTHS).includes(depth) ? depth : LEARNING_DEPTHS.BALANCED;
  const accuracyClass = merged.accuracyClass || ACCURACY_TIERS.EXACT_MODEL;
  const visualNote =
    accuracyClass === ACCURACY_TIERS.EDUCATIONAL_VISUAL
      ? 'Visual-model note: shapes, scales, or colors in this view are simplified so the idea is easier to see—they are not literal 1:1 photographs.'
      : accuracyClass === ACCURACY_TIERS.HYPOTHETICAL
        ? 'Hypothetical scenario note: calculations use real physics equations, but the spacecraft propulsion or setup goes beyond current engineering.'
        : '';

  const keyTerms = matchGlossaryTermsForEntry(merged, 4);

  let depthModeLabel = 'Balanced — Core Science & Equations';
  let learningFocus = 'Connect what you see directly to the governing equation, units, and physical trade-offs.';
  let whyText = `${merged.whySimple}${merged.scientificSummary ? ` Key principle: ${merged.scientificSummary}` : ''}`;
  let showEquationInitially = Boolean(merged.equation);
  let showVariablesInitially = Boolean(merged.equation);
  let showAssumptionsInitially = true;
  let showAdvancedDefault = false;
  let limitationsHeader = 'Assumptions & Limitations';
  let technicalNotes = '';
  let sectionOrder = ['purpose', 'uses', 'steps', 'observe', 'why', 'equation', 'limits', 'details', 'actions'];

  if (effectiveDepth === LEARNING_DEPTHS.BEGINNER) {
    depthModeLabel = 'Beginner — Plain Language Guide';
    learningFocus = 'Start in everyday language: see what the control does, follow the numbered steps, and spot what changes on screen. Math stays optional below.';
    whyText = `${merged.whySimple}${visualNote ? ` (${visualNote})` : ''}`;
    showEquationInitially = false;
    showVariablesInitially = false;
    showAssumptionsInitially = false;
    showAdvancedDefault = false;
    limitationsHeader = 'Good to Know & Limits';
    technicalNotes = '';
    sectionOrder = ['purpose', 'steps', 'observe', 'why', 'terms', 'limits', 'math-optional', 'actions'];
  } else if (effectiveDepth === LEARNING_DEPTHS.ADVANCED) {
    depthModeLabel = 'Advanced — Full Model & Regime Limits';
    learningFocus = 'Inspect the exact formulation, variable definitions, numerical or analytical method, regime assumptions, and what this model explicitly omits.';
    const eqSnippet = merged.equation ? ` Governing form: ${merged.equation}.` : '';
    whyText = `Model (${accuracyClass}): ${merged.scientificSummary || merged.whySimple}${eqSnippet} Physical interpretation: ${merged.whySimple}`;
    showEquationInitially = true;
    showVariablesInitially = true;
    showAssumptionsInitially = true;
    showAdvancedDefault = true;
    limitationsHeader = 'Regime Limits & What This Model Does NOT Represent';
    technicalNotes = `Tier: ${accuracyClass} · ${(merged.assumptions || []).length} explicit assumption(s) · ${(merged.limitations || []).length} documented limit(s).`;
    sectionOrder = ['technical', 'limits', 'steps', 'why', 'terms', 'actions'];
  }

  return {
    ...merged,
    accuracyClass,
    depth: effectiveDepth,
    requestedDepth: effectiveDepth,
    depthModeLabel,
    learningFocus,
    activeModeLabel,
    disabledNote,
    liveParameterSummary: liveCtx?.liveParameterSummary || '',
    whyText,
    whyDisplayed: whyText,
    visualNote,
    keyTerms,
    sectionOrder,
    limitationsHeader,
    technicalNotes,
    showEquationInitially,
    showVariablesInitially,
    showAssumptionsInitially,
    showAdvancedDefault,
    showScienceExpandedByDefault: effectiveDepth === LEARNING_DEPTHS.ADVANCED,
  };
}
