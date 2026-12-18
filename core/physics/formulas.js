/**
 * Core Physics Equation & Numerical Stability Reference Sheet.
 * Pure, DOM-free ES module powering Verify's searchable Formula Reference.
 */

import { ACCURACY_TIERS } from '../accuracy.js';

const FORMULA_ENTRIES = Object.freeze([
  {
    id: 'sr-lorentz-rapidity',
    category: 'SR Kinematics',
    name: 'Lorentz Factor via Rapidity',
    equation: 'η = artanh(β),   γ = cosh(η),   1 − β = 2·e^(−2η) / (1 + e^(−2η))',
    variables: 'β = v/c, η = rapidity (dimensionless), γ = time-dilation factor',
    caveat: 'Avoids Float64 underflow at ultra-high speed (keeps 1 − β exact even at γ > 10⁶).',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'sr-length-contraction',
    category: 'SR Kinematics',
    name: 'Lorentz Length Contraction (Ruler Frame)',
    equation: 'L = L₀ / γ = L₀ · sech(η)',
    variables: 'L₀ = rest length (m), L = simultaneous coordinate length along motion',
    caveat: 'MEASUREMENT frame only — pinhole cameras photograph Terrell–Penrose rotation instead of flat squishing.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'sr-simultaneity',
    category: 'SR Kinematics',
    name: 'Relativity of Simultaneity & Andromeda Gap',
    equation: 'Δt′ = −γ · v · Δx / c²',
    variables: 'v = observer speed (m/s), Δx = separation (m), c = 299,792,458 m/s',
    caveat: 'At 2.537 Mly (Andromeda), ±1.4 m/s walkers differ by ±4.33 days (~8.65 days apart), with zero FTL signaling.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'sr-velocity-add',
    category: 'SR Kinematics',
    name: '1D Relativistic Velocity Addition',
    equation: 'w = (u + v) / (1 + u·v / c²)   [equivalently η_w = η_u + η_v]',
    variables: 'u, v = collinear speeds (|u|, |v| < c), w = combined frame speed',
    caveat: 'Rapidities add linearly in 1D so |w| stays strictly subluminal regardless of input.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'sr-kinetic-energy',
    category: 'SR Kinematics',
    name: 'Cancellation-Free Kinetic Energy',
    equation: 'K = (γ − 1)·m·c² = 2·sinh²(η/2)·m·c²',
    variables: 'm = rest mass (kg), K = relativistic kinetic energy (J)',
    caveat: 'Evaluating (γ − 1) directly fails near walking speed; 2·sinh²(η/2) retains full precision.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'sr-invariant-interval',
    category: 'SR Kinematics',
    name: 'Minkowski Invariant Spacetime Interval',
    equation: 's² = (c·Δt)² − (Δx)² = (c·Δt′)² − (Δx′)²',
    variables: 'Δt = time interval (s), Δx = separation (m); s² > 0 Timelike, s² < 0 Spacelike',
    caveat: 'Spacelike events (s² < 0) cannot causally influence each other and reverse time order for fast observers.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'opt-doppler-spectrum',
    category: 'Optical & Spectrum',
    name: 'Optical Longitudinal & Transverse Doppler Shift',
    equation: 'λ_app = λ₀·e^(−η),   λ_rec = λ₀·e^(+η),   λ_⊥(90°) = γ·λ₀',
    variables: 'λ₀ = rest wavelength (nm), γ = cosh(η), η = artanh(β)',
    caveat: '90° transverse redshift λ_⊥ = γ·λ₀ arises purely from SR time dilation with no Newtonian analog.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'opt-terrell-rotation',
    category: 'Optical & Spectrum',
    name: 'Terrell–Penrose Optical Arrival & Rotation',
    equation: 'c·(t_cam − t_emit) = |r_cam − r_emit(t_emit)|,   θ_rot = arcsin(β)',
    variables: 'β = v/c, camera pinhole retardation along line of sight',
    caveat: 'Spherical silhouettes remain circular in pinhole snapshots (Penrose 1959) while back faces swing into view.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'gr-weak-height-gps',
    category: 'Weak-Field GR & GPS',
    name: 'Weak-Field Height Redshift & GPS vs Geoid W₀',
    equation: 'Δf/f₀ = g·Δh/c²,   GPS_net = (W₀ − GM/r_gps)/c² − v²/(2c²) ≈ +38.575 µs/d',
    variables: 'W₀ = 62,636,853.4 m²/s² (IAG 2015), g = 9.80665 m/s²',
    caveat: 'Never subtract Earth’s equatorial spin a second time when referencing clocks to the rotating geoid W₀.',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
  },
  {
    id: 'gr-hk-multileg',
    category: 'Weak-Field GR & GPS',
    name: 'Rotating-Geoid Path Integral (Hafele–Keating)',
    equation: 'Δτ/Δt = (GM/R − GM/(R+h))/c² − (2·ω·R·cosφ·v_E + v_g²) / (2c²)',
    variables: 'φ = latitude, v_E = v_g·sin(heading), ω = Earth angular velocity',
    caveat: 'Flying due North/South (heading 0°/180°) zeros the Sagnac cross-term symmetrically.',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
  },
  {
    id: 'gr-escape-bridge',
    category: 'Weak-Field GR & GPS',
    name: 'Escape Speed to Schwarzschild Compactness Bridge',
    equation: 'r_s / r = 2·GM / (c²·r) ≡ (v_esc / c)²,   dτ/dt_∞ = √(1 − (v_esc/c)²)',
    variables: 'v_esc = √(2GM/r), r_s = 2GM/c²',
    caveat: 'Rationalized identity 1 − √(1 − x) = x / (1 + √(1 − x)) avoids Float64 loss near x ~ 10⁻⁹.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'gr-kerr-profile',
    category: 'Strong-Field & Kerr',
    name: 'Kerr Black Hole Horizon, Photon Ring, ISCO & ZAMO Drag',
    equation: 'r_+ = r_g(1+√(1−χ²)),   ω(r) = 2χc / [r_g(r̃³ + χ²r̃ + 2χ²)]',
    variables: 'r_g = GM/c², χ = Jc/(GM²) ∈ [0, 0.998], r̃ = r/r_g',
    caveat: 'Equatorial ergosphere stays at r_s = 2r_g while prograde photon & ISCO orbits tighten sharply as χ → 1.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'gr-horizon-tides',
    category: 'Strong-Field & Kerr',
    name: 'Radial Tidal Acceleration (Spaghettification Tensor)',
    equation: '|a_tidal| = 2·GM·h / r³   →   at r = r_s: |a_tidal| ∝ 1 / M²',
    variables: 'h = radial body span (2.0 m astronaut), r = coordinate radius (m)',
    caveat: 'Stellar BHs shred astronauts outside r_s, while supermassive horizons like M87* are gentler than 10⁻¹⁰ g.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'gr-lensing-shapiro',
    category: 'Strong-Field & Kerr',
    name: 'Thin-Lens Einstein Ring & Shapiro Echo Delay',
    equation: 'θ − β = θ_E² / θ,   Δt_Shapiro = (4GM/c³)·ln(4·r_E·r_M / b²)',
    variables: 'θ_E = Einstein angle, b = closest solar impact distance (m)',
    caveat: 'Solar limb deflection (4GM/(c²b) = 1.7512″) is twice the naive Newtonian value.',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
  },
  {
    id: 'propulsion-ackeret',
    category: 'Propulsion & Numerical',
    name: 'Relativistic Ackeret Rocket Mass Ratio',
    equation: 'M₀ / M_f = exp(Δη / β_e) = [(1+β_tot)/(1−β_tot)]^(1/(2β_e))',
    variables: 'Δη = 2·η_peak (flip-and-burn), β_e = v_exhaust / c',
    caveat: 'Ideal zero-tank reaction drive in flat SR; storing log₁₀(M₀/M_f) = (Δη/β_e)/ln(10) prevents Infinity overflow.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'opt-aberration-beaming',
    category: 'Optical & Spectrum',
    name: 'Relativistic Aberration & Headlight Beaming',
    equation: "tan(θ′/2) = e^(−η)·tan(θ/2),   δ = γ(1 + β cosθ),   I′/I = δ⁴",
    variables: 'θ = rest-frame emission angle (0° ahead), β = v/c, δ = Doppler factor',
    caveat: 'Entire forward emitter hemisphere crowds into half-angle cone sin θ_cone = 1/γ as β → 1.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'geo-vincenty-somigliana',
    category: 'WGS84 Geodesy',
    name: 'WGS84 Vincenty Geodesic & Somigliana Gravity g(φ)',
    equation: 'γ₀(φ) = γ_e·(1 + k·sin²φ) / √(1 − e²·sin²φ)',
    variables: 'γ_e = 9.7803253 m/s², k = 0.00193185, e² = 0.00669438 (WGS84)',
    caveat: 'Oblate Earth adds +12–20 km on long geodesics vs mean-sphere Haversine while shifting surface g from 9.780 to 9.832 m/s².',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'gr-proper-radial-distance',
    category: 'Strong-Field & Kerr',
    name: 'Schwarzschild Proper Radial Distance Integral',
    equation: 'Δℓ = ∫ dr / √(1 − r_s/r) = Δr + r_s·[…]',
    variables: 'r_s = 2·GM/c², Δr = r₂ − r₁ coordinate span (m)',
    caveat: 'Curved spatial rulers exceed coordinate Δr by +29.6% between r_s and 2 r_s (exact Float64 excess formula avoids cancellation).',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'gr-gw-quadrupole',
    category: 'Strong-Field & Kerr',
    name: 'Compact-Binary Gravitational-Wave Quadrupole Strain',
    equation: 'h₀ = 4·(G·M_c)^(5/3)·(π·f_gw)^(2/3) / (c⁴·D),   M_c = (m₁m₂)^(3/5)/(m₁+m₂)^(1/5)',
    variables: 'M_c = chirp mass, f_gw = 2·f_orb, D = luminosity distance (Mpc)',
    caveat: 'Leading Peters–Mathews circular quadrupole approximation; strong-field inspiral near ISCO (a ≈ 3 r_s) deviates from post-Newtonian merger waves.',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
  },
  {
    id: 'cosmo-friedmann-hubble',
    category: 'Cosmology',
    name: 'Friedmann Expansion Rate H(z) & Curvature Closure',
    equation: 'H(z) = H₀·√[Ω_r(1+z)⁴ + Ω_m(1+z)³ + Ω_k(1+z)² + Ω_Λ(1+z)^(3(1+w₀))]',
    variables: 'Ω_k = 1 − Ω_m − Ω_r − Ω_Λ, a = 1/(1+z), q(z) = −ä·a/ȧ²',
    caveat: 'Smooth homogeneous FLRW spacetime; unphysical combinations causing H² ≤ 0 along the path halt cleanly as turnaround/bounce regimes.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'cosmo-etherington-distances',
    category: 'Cosmology',
    name: 'FLRW Comoving D_C, D_A, D_L & Etherington Reciprocity',
    equation: 'D_C = (c/H₀)∫₀^z dz′/E(z′),   D_A = D_M/(1+z),   D_L = (1+z)² D_A',
    variables: 'D_M = transverse comoving (sinh/id/sin for Ω_k), c·t_L = lookback light-travel dist',
    caveat: 'Evaluated with adaptive 7/15-point Gauss–Kronrod quadrature (relTol 1e-11); D_A peaks near z ≈ 1.6 while D_L grows monotonically.',
    tier: ACCURACY_TIERS.NUMERICAL_SIM,
  },
  {
    id: 'cosmo-horizons',
    category: 'Cosmology',
    name: 'Particle Horizon, Event Horizon & Hubble Sphere',
    equation: 'D_ph = a·D_H ∫₀^a da′/(a′²E),   D_eh = a·D_H ∫_a^∞ da′/(a′²E),   R_H = c/H(z)',
    variables: 'D_ph = past causal horizon, D_eh = future limit, R_H = v_rec = c threshold',
    caveat: 'R_H is NOT a causal horizon; D_eh is unbounded without dark-energy acceleration (w₀ < −1/3).',
    tier: ACCURACY_TIERS.NUMERICAL_SIM,
  },
  {
    id: 'cosmo-redshift-stretch',
    category: 'Cosmology',
    name: 'Cosmological Wavelength Stretch vs. SR Doppler',
    equation: 'λ_obs / λ_emit = 1 + z = a₀ / a_emit   (≠ √[(1+β)/(1−β)])',
    variables: '1+z = cosmic scale stretch, E_obs/E_emit = 1/(1+z)',
    caveat: 'Cumulative scale-factor stretching in expanding space, NOT a local Minkowski velocity boost or static potential well.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'tf-time-scales',
    category: 'Timeflow',
    name: 'Astronomical Time Scales (UTC ↔ TAI ↔ TT ↔ TDB)',
    equation: 'TAI = UTC + ΔAT,   TT = TAI + 32.184 s,   TDB − TT ≈ 0.001657 sin(g) + 0.000014 sin(2g) s',
    variables: 'ΔAT = IERS leap seconds, g = Earth solar mean anomaly at Julian century T',
    caveat: 'Atomic leap seconds exist only from 1972 onward; pre-1972 historical epochs require Earth-rotation ΔT = TT − UT1 fits.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'tf-kepler-universal',
    category: 'Timeflow',
    name: 'Kepler Equation, Vis-Viva & Universal Stumpff Transition',
    equation: 'M = E − e sin(E),   v² = μ(2/r − 1/a),   √μ·Δt = (r₀·v₀/√μ)χ²c₂(z) + (1 − αr₀)χ³c₃(z) + r₀χ',
    variables: 'α = 1/a, z = αχ², e < 1 elliptic, e = 1 parabolic (Barker), e > 1 hyperbolic (v_∞ = √(−μ/a))',
    caveat: 'Unperturbed two-body Newtonian conic; mutual planetary perturbations and GR 1PN precession accumulate over time.',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'tf-frames-obliquity',
    category: 'Timeflow',
    name: 'J2000 Ecliptic ↔ Equatorial Frame & GMST Rotation',
    equation: 'r_eq = R_x(+ε₀)·r_ecl   (ε₀ = 84,381.448″ = 23.439291°),   r_ECEF = R_z(+GMST)·r_TEME',
    variables: 'HEJ2000 (ecliptic) vs EQJ2000 (ICRF equatorial); GMST(UT1) Earth sidereal angle',
    caveat: 'Fixed-epoch J2000 obliquity ties ecliptic planes accurately; LEO satellite SGP4 TEME transforms omit small nutation (~17″).',
    tier: ACCURACY_TIERS.EXACT_MODEL,
  },
  {
    id: 'tf-ephemeris-barycenter',
    category: 'Timeflow',
    name: 'Planetary Barycenter Offset & Standish/ELP2000 Synthesis',
    equation: 'r_Earth = r_EMB − (μ_moon/(μ_E+μ_moon))·r_Moon,   r_SSB = Σ(μ_i r_i)/Σμ_i',
    variables: 'r_EMB = Earth-Moon Barycenter, SSB = Solar System Barycenter (~1–2 R☉ wobble)',
    caveat: 'Analytical Standish elements span ~3000 BCE–3000 CE; Moon ELP principal terms achieve ~10″ accuracy without full numerical JPL DE440.',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
  },
  {
    id: 'tf-sgp4-leo-drag',
    category: 'Timeflow',
    name: 'Vallado SGP4 LEO Secular Precession & BSTAR Drag',
    equation: 'ṅ, Ω̇_J2 = −(3/2) J₂ (R_e/p)² n cos(i),   a(t) = a₀(1 − C₁ Δt)²',
    variables: 'WGS-72 J2/J3/J4, BSTAR drag term, TLE/OMM epoch age Δt',
    caveat: 'Near-Earth (< 225 min period) only; atmospheric density shifts rapidly degrade LEO TLEs past ±7–14 days.',
    tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
  },
  {
    id: 'tf-nbody-symplectic',
    category: 'Timeflow',
    name: 'Symplectic N-Body Mutual Gravity & Yoshida 4th-Order Shadow Hamiltonian',
    equation: 'aᵢ = Σ_{j≠i} G mⱼ (rⱼ − rᵢ) / |rⱼ − rᵢ|³,   w₁ = 1/(2 − 2^{1/3}),   w₀ = −2^{1/3}/(2 − 2^{1/3})',
    variables: 'Fixed step Δt preserves phase-space Liouville volume & time reversibility',
    caveat: 'Classical RK4 drifts monotonically in energy/radius over centuries; symplectic Yoshida-4 keeps ΔE/E₀ bounded, while adaptive RK45 prioritizes close-flyby stability.',
    tier: ACCURACY_TIERS.NUMERICAL_SIM,
  },
  {
    id: 'tf-1pn-eih-acceleration',
    category: 'Timeflow',
    name: '1st Post-Newtonian Solar Acceleration (Live Perihelion Precession)',
    equation: 'a_{1PN} = (μ☉ / c² r³) · [(4μ☉/r − v²) r + 4(r·v) v]',
    variables: 'r, v relative to central solar mass; harmonic/EIH relativistic gauge',
    caveat: 'Weak-field solar 1PN approximation; reproduces Einstein’s +42.98″/century Mercury advance directly inside live N-body runs.',
    tier: ACCURACY_TIERS.NUMERICAL_SIM,
  },
]);

export function createFormulasModule() {
  function list() {
    return FORMULA_ENTRIES;
  }

  function search(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return FORMULA_ENTRIES;
    return FORMULA_ENTRIES.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.equation.toLowerCase().includes(q) ||
        f.variables.toLowerCase().includes(q) ||
        f.caveat.toLowerCase().includes(q),
    );
  }

  return Object.freeze({
    list,
    search,
  });
}
