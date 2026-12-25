/**
 * RelativMap v8.0 Stage 6 — Optional Predict-First Scientific Sandbox Inquiries.
 *
 * Pure, DOM-free challenge definitions mapped directly to live core/ physics engines
 * across all 8 workspaces (Atlas, Gravity, Velocity, Observatory, Cosmos, Transit,
 * TIMEFLOW, Verify). Prioritizes scientific hypothesis testing & WHY discovery —
 * zero compulsory locks, points, badges, or arcade streaks.
 */

import { ACCURACY_TIERS, deepFreeze } from './accuracy.js';
import { createSandboxChallengeEngine } from './interaction-engine.js';

export const SANDBOX_CHALLENGE_SPECS = deepFreeze([
  {
    id: 'grav-bending',
    workspace: 'gravity',
    title: 'Gravitational Light Bending (Eddington 1919)',
    prompt: 'A starbeam grazes the solar limb (b = 1.00 R_☉). How does General Relativity deflection compare to naive Newtonian corpuscular gravity?',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    setupPresetId: 'eddington-limb',
    hypotheses: [
      { id: 'same', label: 'Identical (~0.88″): gravity pulls light strictly linearly.' },
      { id: 'double', label: 'Twice Newtonian (~1.75″): temporal redshift + spatial curvature combine.' },
      { id: 'zero', label: 'Zero: photons carry no rest mass so light bends 0″.' },
    ],
    buildEvaluator(engine) {
      return (predId, live = {}) => {
        const bSolar = Math.max(1.0, Number(live.bSolar ?? 1.05));
        const b_m = bSolar * engine.constants.R_sun.value;
        const res = engine.gr.solarLightDeflection(b_m, engine.constants.GM_sun.value);
        const grArc = res.value.deflection_arcsec;
        const nwArc = res.value.newtonian_arcsec;
        return {
          matched: predId === 'double',
          summary: `At b = ${bSolar.toFixed(2)} R_☉: GR predicts ${grArc.toFixed(4)}″ vs Newtonian ${nwArc.toFixed(4)}″ (exact 2:1 weak-field ratio).`,
          explanation: 'In GR, weak-field solar gravitational potential contributes ~0.875″ and PPN spatial curvature γ=1 contributes a matching ~0.875″, doubling the deflection measured during the 1919 solar eclipse.',
          equation: 'θ_GR = 4GM / (c² b) = 2 × θ_Newton',
          tier: res.tier,
          actual: { grArc, nwArc, bSolar },
        };
      };
    },
  },
  {
    id: 'grav-bh-tide',
    workspace: 'gravity',
    title: 'Black Hole Horizon Tidal Gradient (Stellar vs SMBH)',
    prompt: 'You cross the event horizon of 10 M_☉ Cygnus X-1 vs 6.5×10⁹ M_☉ M87*. Which black hole exerts gentle sub-1g tides at the horizon?',
    tier: ACCURACY_TIERS.EXACT_MODEL,
    setupPresetId: 'kerr-gargantua',
    hypotheses: [
      { id: 'stellar', label: '10 M_☉ Stellar BH is gentler because it has far less total mass.' },
      { id: 'smbh', label: 'Giant SMBH (M87*) is trillions of times gentler because horizon tide scales as 1/M².' },
      { id: 'equal', label: 'Both exert identical infinite tidal forces right at the event horizon.' },
    ],
    buildEvaluator(engine) {
      return (predId) => {
        const g0 = engine.constants.g0.value;
        const muSun = engine.constants.GM_sun.value;
        const pStellar = engine.gr.kerrBlackHoleProfile(10 * muSun, 0.9).value;
        const pSmbh = engine.gr.kerrBlackHoleProfile(6.5e9 * muSun, 0.9).value;
        const tStellar = engine.gr.tidalAccelerationAtRadius(10 * muSun, pStellar.rPlus_m, 2.0).value.tidal_ms2 / g0;
        const tSmbh = engine.gr.tidalAccelerationAtRadius(6.5e9 * muSun, pSmbh.rPlus_m, 2.0).value.tidal_ms2 / g0;
        return {
          matched: predId === 'smbh',
          summary: `2 m horizon tide: 10 M_☉ stellar BH ≈ ${tStellar.toExponential(2)} g (lethal), whereas M87* (6.5e9 M_☉) ≈ ${tSmbh.toExponential(2)} g!`,
          explanation: 'Although GM grows linearly with M, horizon radius r_s = 2GM/c² also grows with M, so tidal gradient 2GM/r³ drops as 1/M² — letting observers cross an SMBH horizon smoothly before internal crushing.',
          equation: 'Δa_tide = 2GM Δr / r³  ∝  c⁶ / (4 G² M²)',
          tier: ACCURACY_TIERS.EXACT_MODEL,
          actual: { tStellar, tSmbh },
        };
      };
    },
  },
  {
    id: 'atlas-everest-clock',
    workspace: 'atlas',
    title: 'Earth Altitude Atomic Clock Offset (Everest vs Sea Level)',
    prompt: 'Two precision optical clocks sit at Mean Sea Level and Mount Everest (+8,848.86 m). Ignoring surface rotation vs WGS84 W₀ geoid potential, which ticks faster?',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    setupPresetId: 'sea-everest',
    hypotheses: [
      { id: 'higher-faster', label: 'Mount Everest ticks faster (~+83 ns/day): shallower gravity well = gravitational blueshift.' },
      { id: 'higher-slower', label: 'Mount Everest ticks slower because weaker gravity slows down oscillation frequency.' },
      { id: 'same-geoid', label: 'Both tick identically because Earth rotates as one rigid body.' },
    ],
    buildEvaluator(engine) {
      return (predId, live = {}) => {
        const altDiff = Number(live.altDiff_m ?? 8848.86);
        const shift = engine.gr.weakFieldHeightClockShift(altDiff || 8848.86);
        const nsDay = shift.value.fractionalShift * 86400 * 1e9;
        return {
          matched: predId === 'higher-faster',
          summary: `Across Δh = ${(altDiff || 8848.86).toFixed(1)} m, fractional clock offset = ${shift.value.fractionalShift.toExponential(3)} (${nsDay >= 0 ? '+' : ''}${nsDay.toFixed(2)} ns/day).`,
          explanation: 'Climbing out of Earth’s gravitational potential increases g_00 toward 1, so higher clocks accumulate slightly more proper time (+1.09×10⁻¹⁶ per meter near sea level, verified down to 1 mm at JILA).',
          equation: 'Δτ / τ ≈ (g · Δh) / c²',
          tier: shift.tier,
          actual: { altDiff, nsDay },
        };
      };
    },
  },
  {
    id: 'vel-terrell-vs-lorentz',
    workspace: 'velocity',
    title: 'Lorentz Contraction vs Terrell–Penrose Optical Appearance',
    prompt: 'A sphere flies past a camera perpendicular to sight at 0.90c (γ ≈ 2.29). What does a single-instant camera photograph record for the sphere’s circular outline?',
    tier: ACCURACY_TIERS.EXACT_MODEL,
    setupPresetId: 'gamma-2',
    hypotheses: [
      { id: 'pancake', label: 'Flattened ellipse (width L/γ): photographs record Lorentz contraction directly.' },
      { id: 'rotated-circle', label: 'Circular silhouette rotated (Terrell–Penrose): photon travel-time delays unmask the back face.' },
      { id: 'expanded', label: 'Stretched wider by γ due to forward headlight beaming.' },
    ],
    buildEvaluator(engine) {
      return (predId, live = {}) => {
        const beta = Math.min(0.999, Math.max(0.05, Number(live.beta ?? 0.9)));
        const gRes = engine.sr.lorentzFactor(beta);
        const g = Number(gRes.value);
        return {
          matched: predId === 'rotated-circle',
          summary: `At β=${beta.toFixed(3)} (γ=${g.toFixed(3)}), equal-time radar length contracts to ${(100 / g).toFixed(1)}%, yet photon arrival keeps a small sphere’s outline circular (Terrell rotation ${((Math.asin(beta) * 180) / Math.PI).toFixed(1)}°).`,
          explanation: 'Light from farther surface facets left earlier while the sphere moved behind them; simultaneously compensating for contraction turns Lorentz flattening into an apparent 3D rotation without circular squashing.',
          equation: 'Equal-time: L = L₀/γ  ≠  Optical: conformal rotation sin(θ) = β',
          tier: gRes.tier,
          actual: { beta, gamma: g },
        };
      };
    },
  },
  {
    id: 'transit-twin-proxima',
    workspace: 'transit',
    title: 'Proxima 1g Flip-and-Burn & Twin Paradox Asymmetry',
    prompt: 'A starship accelerates at 1g halfway to Proxima (4.2465 ly) and flips to brake at 1g. Why does the traveler return younger even though relative motion looks symmetric?',
    tier: ACCURACY_TIERS.EXACT_MODEL,
    setupPresetId: 'proxima-1g',
    hypotheses: [
      { id: 'accel-damage', label: 'Acceleration mechanically slows mechanical/biological springs while cruising is symmetric.' },
      { id: 'frame-jump', label: 'Non-inertial turnaround rotates the plane of simultaneity across Earth (Earth ages ~5.9 yr vs Ship ~3.6 yr).' },
      { id: 'equal-age', label: 'No asymmetry exists once cruising slows back to zero; both age 5.9 years.' },
    ],
    buildEvaluator(engine) {
      return (predId) => {
        const pcM = 4.2465 * engine.constants.ly.value;
        const jRes = engine.journeys.brachistochroneJourney(pcM, engine.constants.g0.value);
        const v = jRes.value;
        const yrS = 31557600;
        const coordYr = v.coordTime_s / yrS;
        const shipYr = v.properTime_s / yrS;
        return {
          matched: predId === 'frame-jump',
          summary: `Proxima 1g leg: Coordinate time t = ${coordYr.toFixed(2)} yr vs Ship proper time τ = ${shipYr.toFixed(2)} yr (peak γ = ${v.peakGamma.toFixed(2)}).`,
          explanation: 'Proper time equals the Minkowski spacetime arc length ∫√(dt² − dx²/c²). Only the turning ship jumps across two distinct inertial frame planes, giving Earth a longer straight inertial geodesic.',
          equation: 'τ = (2c/g) · acosh(1 + gD / (2c²))',
          tier: jRes.tier,
          actual: { coordYr, shipYr },
        };
      };
    },
  },
  {
    id: 'cosmos-da-turnaround',
    workspace: 'cosmos',
    title: 'High-Redshift Angular Diameter Turnaround (D_A vs D_L)',
    prompt: 'In Planck 2018 flat ΛCDM, how does Angular-Diameter Distance D_A(z) behave as galaxy redshift rises past z ≈ 1.6 toward CMB recombination (z = 1090)?',
    tier: ACCURACY_TIERS.EXACT_MODEL,
    setupPresetId: 'da-turnaround',
    hypotheses: [
      { id: 'increases', label: 'Grows forever with z: farther galaxies always subtend smaller angles.' },
      { id: 'peaks', label: 'Peaks near z ≈ 1.59 (~5.85 Gly) then shrinks: early-universe photons left when sources were closer.' },
      { id: 'constant', label: 'Stays fixed at the Hubble Radius R_H = c/H₀.' },
    ],
    buildEvaluator(engine) {
      return (predId) => {
        const preset = engine.cosmology.getPreset('planck-2018');
        const dAtPeak = engine.cosmology.cosmologicalDistances(1.59, preset).value;
        const dAtFive = engine.cosmology.cosmologicalDistances(5.0, preset).value;
        return {
          matched: predId === 'peaks',
          summary: `Planck ΛCDM: D_A(1.59) ≈ ${dAtPeak.angularDiameterDistance_Gly.toFixed(2)} Gly vs smaller D_A(5.0) ≈ ${dAtFive.angularDiameterDistance_Gly.toFixed(2)} Gly (while D_L grows by (1+z)²).`,
          explanation: 'Ancient high-z galaxies emitted light when space itself was much more compact; subsequent expansion stretches their wavefront angular diameter, making z=5 galaxies appear slightly wider across the sky than identical ones at z=1.6!',
          equation: 'D_A(z) = D_M(z) / (1 + z),  D_L(z) = (1 + z)² D_A(z)',
          tier: ACCURACY_TIERS.EXACT_MODEL,
          actual: { dA_159: dAtPeak.angularDiameterDistance_Gly, dA_50: dAtFive.angularDiameterDistance_Gly },
        };
      };
    },
  },
  {
    id: 'obs-mdwarf-transit',
    workspace: 'observatory',
    title: 'M-Dwarf Exoplanet Transit Signal Boost (TRAPPIST-1 e vs Earth–Sun)',
    prompt: 'TRAPPIST-1 e is nearly Earth-sized (0.92 R_⊕) orbiting a 0.119 R_☉ red dwarf. How does its transit dip compare to Earth transiting the Sun (~84 ppm)?',
    tier: ACCURACY_TIERS.EXACT_MODEL,
    setupPresetId: 'trappist1-transit',
    hypotheses: [
      { id: 'weaker', label: 'Weaker (~10 ppm) because red dwarfs emit less visible light.' },
      { id: 'much-deeper', label: 'Far deeper (~5,000+ ppm): transit fraction scales inversely with R_*².' },
      { id: 'same-depth', label: 'Identical ~84 ppm because planet size alone determines blocked area.' },
    ],
    buildEvaluator(engine) {
      return (predId) => {
        const sunDip = engine.astrophysics.transitLightCurveSamples({ starRadius_solar: 1.0, planetRadius_rearth: 1.0 }).value.transitDepth_ppm;
        const trapDip = engine.astrophysics.transitLightCurveSamples({ starRadius_solar: 0.1192, planetRadius_rearth: 0.920 }).value.transitDepth_ppm;
        return {
          matched: predId === 'much-deeper',
          summary: `Earth–Sun dip = ${sunDip.toFixed(0)} ppm vs TRAPPIST-1 e = ${trapDip.toFixed(0)} ppm (~${Math.round(trapDip / sunDip)}× deeper optical signal!).`,
          explanation: 'Uniform-disc transit dimming depends strictly on area ratio (R_p / R_*)². Shrinking the host star radius 8.4× concentrates stellar flux by ~70×, making rocky exoplanets far easier to detect around M dwarfs.',
          equation: 'ΔF / F ≈ (R_p / R_*)²',
          tier: ACCURACY_TIERS.EXACT_MODEL,
          actual: { sunDip, trapDip },
        };
      };
    },
  },
  {
    id: 'tf-1pn-precession',
    workspace: 'timeflow',
    title: 'Mercury 1PN GR Perihelion Advance & Symplectic Integration',
    prompt: 'When enabling +1PN General Relativity around the Sun in TIMEFLOW’s Yoshida-4 N-Body integrator, how does Mercury’s orbit behave over centuries?',
    tier: ACCURACY_TIERS.NUMERICAL_SIM,
    setupPresetId: 'mercury-1pn-precession',
    hypotheses: [
      { id: 'prograde', label: 'Perihelion rotates slowly FORWARD (+42.98″/cy) while energy oscillates stably.' },
      { id: 'retrograde', label: 'Perihelion pulls BACKWARD causing orbital decay inward into the Sun.' },
      { id: 'circularize', label: 'Relativity damps orbital eccentricity toward a circle.' },
    ],
    buildEvaluator(engine) {
      return (predId) => {
        const pRes = engine.gr.mercuryPrecessionRate();
        return {
          matched: predId === 'prograde',
          summary: `1PN anomalous perihelion rate = +${pRes.value.arcsecPerCentury.toFixed(2)}″/century; Symplectic Yoshida-4 conserves bounded Hamiltonian energy (unlike RK4 secular drift).`,
          explanation: 'Post-Newtonian 1/r³ correction slightly exceeds inverse-square central pull near perihelion, turning the ellipse prograde each orbit while conserving both orbital energy and angular momentum.',
          equation: 'Δω = 6π G M_☉ / [ c² a (1 − e²) ]  per orbit',
          tier: ACCURACY_TIERS.NUMERICAL_SIM,
          actual: { arcsecPerCentury: pRes.value.arcsecPerCentury },
        };
      };
    },
  },
  {
    id: 'ver-cancellation-trap',
    workspace: 'verify',
    title: 'Float64 Catastrophic Cancellation Trap (1 − √(1 − x))',
    prompt: 'Evaluating γ − 1 or gravitational shift at x = 10⁻¹² naively via (1 − √(1 − x)) in IEEE-754 double precision: roughly how many significant digits survive?',
    tier: ACCURACY_TIERS.EXACT_MODEL,
    setupPresetId: 'cancel-sqrt-1e12',
    hypotheses: [
      { id: 'all-16', label: 'All ~16 decimal digits survive because IEEE-754 doubles have 64 bits.' },
      { id: 'only-4', label: 'Only ~4 digits survive (~12 digits wiped out!) unless rewritten as x / (1 + √(1 − x)).' },
      { id: 'underflow', label: 'Immediate exact underflow to 0 with zero error.' },
    ],
    buildEvaluator(engine) {
      return (predId, live = {}) => {
        const testX = Number(live.testX ?? 1e-12);
        const res = engine.verify.analyzeNumericalAccuracy({ fnId: 'rationalized-sqrt', testX });
        const pt = res.value.point;
        return {
          matched: predId === 'only-4',
          summary: `At x = ${testX.toExponential(0)}: Naive retains ${pt.naiveDigitsRetained.toFixed(1)} digits (lost ${pt.naiveLostDigits.toFixed(1)}), while Rationalized retains all ${pt.safeDigitsRetained.toFixed(1)} digits!`,
          explanation: 'In binary64 (53-bit significand), adding/subtracting 1 and (1 − 0.5·10⁻¹²) pushes the x contribution 40 binary places past the leading 1, wiping out ~12 digits of mantissa precision.',
          equation: '1 − √(1 − x)  ≡  x / (1 + √(1 − x))',
          tier: res.tier,
          actual: { naiveDigits: pt.naiveDigitsRetained, safeDigits: pt.safeDigitsRetained },
        };
      };
    },
  },
]);

export function listWorkspaceSandboxChallenges(workspace = null) {
  if (!workspace) return SANDBOX_CHALLENGE_SPECS.map(({ buildEvaluator, ...pub }) => pub);
  return SANDBOX_CHALLENGE_SPECS.filter((c) => c.workspace === workspace).map(({ buildEvaluator, ...pub }) => pub);
}

export function createWorkspaceChallengeEngine(engine, workspace, { getLiveState = null } = {}) {
  const specs = SANDBOX_CHALLENGE_SPECS.filter((c) => c.workspace === workspace);
  const adapted = specs.map((spec) => ({
    id: spec.id,
    title: spec.title,
    workspace: spec.workspace,
    prompt: spec.prompt,
    tier: spec.tier,
    setupPresetId: spec.setupPresetId ?? null,
    hypotheses: spec.hypotheses,
    evaluate(predId, extraActual = {}) {
      const live = typeof getLiveState === 'function' ? { ...(getLiveState() || {}), ...extraActual } : extraActual;
      return spec.buildEvaluator(engine)(predId, live);
    },
  }));
  const core = createSandboxChallengeEngine(adapted);
  return {
    ...core,
    getSpec(id) {
      return specs.find((s) => s.id === id) ?? specs[0] ?? null;
    },
  };
}
