/**
 * RelativMap User Manual content data (pure ES module, zero DOM, zero external URLs).
 * Organized into 11 browsable & searchable chapters covering all 8 workspaces,
 * controls, scientific caveats, accuracy tiers, and offline/privacy behavior.
 */

export const MANUAL_VERSION = '6.0.0';

export const MANUAL_REPRESENTATIONS = Object.freeze([
  Object.freeze({
    id: 'MEASUREMENT',
    colorClass: 'sr',
    summary: 'Equal-time coordinate measurement made by synchronized rulers/clocks in a chosen reference frame (e.g., Lorentz length L0/γ).',
  }),
  Object.freeze({
    id: 'OPTICAL',
    colorClass: 'exact',
    summary: 'What a pinhole camera or eye actually sees from photons arriving simultaneously (e.g., Terrell–Penrose rotation, Doppler shift, lensing).',
  }),
  Object.freeze({
    id: 'GEOMETRIC',
    colorClass: 'gr',
    summary: 'Pure spatial or cartographic projection geometry (e.g., Tissot distortion circles, Flamm embedding slice) — never confuse with physical gravity.',
  }),
  Object.freeze({
    id: 'REFERENCE',
    colorClass: 'warn',
    summary: 'Published baseline constants, historical observations, or target benchmarks used for live verification.',
  }),
]);

export const MANUAL_MISCONCEPTIONS = Object.freeze([
  Object.freeze({
    myth: 'Mercator pole blow-up represents relativity or gravity.',
    reality: 'It is pure 2D map projection stretching. Turn on Tissot Shield in Atlas to prove it.',
  }),
  Object.freeze({
    myth: 'A fast cube photographs squished flat along its motion.',
    reality: 'A camera sees Terrell–Penrose rotation (and spheres stay circular). Squishing is Ruler-Frame MEASUREMENT only.',
  }),
  Object.freeze({
    myth: 'Flamm’s paraboloid is a real funnel pulling planets down.',
    reality: 'It only maps stretched radial rulers (dr / √(1 − r_s/r)) at one instant; gravity comes from spacetime time-rate curvature.',
  }),
  Object.freeze({
    myth: 'Equatorial spin slows sea-level clocks relative to the poles.',
    reality: 'On the rotating sea-level geoid (W0), centrifugal SR slowdown cancels oblate GR depth, so sea-level clocks agree worldwide.',
  }),
  Object.freeze({
    myth: '1g brachistochrone trips to Andromeda are practically achievable.',
    reality: 'The math is exact in flat SR, but omits fuel mass ratios, interstellar dust impacts, radiation, and cosmic expansion.',
  }),
]);

export const MANUAL_CHAPTERS = Object.freeze([
  Object.freeze({
    id: 'start',
    label: 'Start',
    title: 'Quick Start & Navigation',
    workspace: null,
    guidePoints: [
      'Use the bottom 8-tab bar (horizontally scrollable on narrow phones) to switch between Atlas, Velocity, Gravity, Transit, Cosmos, Observ., Timeflow, and Verify.',
      'Open this Manual anytime from the top-right Manual button without losing your active simulation.',
    ],
    sections: [
      {
        heading: 'Interface Overview',
        items: [
          {
            term: 'Navigation & Keyboard Support',
            detail: 'Tap the 8 bottom tabs (or use Left/Right/Home/End keys on hardware keyboards) to move between Atlas, Velocity, Gravity, Transit, Cosmos, Observ. (Observatory), Timeflow, and Verify.',
          },
          {
            term: 'Top Context Pill',
            detail: 'Shows your active route (e.g., Jamshedpur ↔ New York City), relativistic speed in Velocity, cosmic redshift z in Cosmos, selected star in Observatory, or active epoch & body in Timeflow.',
          },
          {
            term: 'Offline Status Dot',
            detail: 'Teal means online with offline cache active; amber means offline mode is active. All physics runs locally either way.',
          },
          {
            term: 'Inline Guide Points & Clean UI Toggle',
            detail: 'Blue-bordered bullets appear above every control group, slider, and chart. Need an uncluttered dark UI for screenshots or Shorts? Tap "Clean" in the top bar anytime to hide/restore guide boxes cleanly.',
          },
          {
            term: 'Accuracy Badges',
            detail: 'Every telemetry card carries a badge (EXACT, WEAK-FIELD, NUMERICAL, ILLUSTRATIVE, or HYPOTHETICAL). Tap any badge to open its model inspector.',
          },
        ],
      },
      {
        heading: 'Shared Experiment Bus',
        items: [
          {
            term: 'Connected Workspaces',
            detail: 'Changing Origin/Destination in Atlas automatically updates Velocity’s default baseline length (L0) and Gravity’s Home comparison.',
          },
          {
            term: 'One-Tap Handoffs',
            detail: 'Use "→ Open in Velocity", "→ Compare in Gravity", and "→ Preview in Transit" to carry values straight into the next lab.',
          },
        ],
      },
      {
        heading: 'Suggested First Tour (3 Minutes)',
        items: [
          {
            term: '1. Atlas',
            detail: 'Pick Jamshedpur → New York City, press Replay Pulse, then toggle GPS Drift (Einstein OFF vs ON).',
          },
          {
            term: '2. Velocity',
            detail: 'Slide rapidity to 0.99c, then switch between Ruler-Frame (MEASUREMENT) and Camera View (OPTICAL / Terrell–Penrose).',
          },
          {
            term: '3. Gravity & Transit',
            detail: 'Drag the Clock Ladder from 1 mm to GPS, then scrub Twin Lab past 50% and trigger the 2.56 s Moon ping.',
          },
          {
            term: '4. Cosmos',
            detail: 'Select Planck 2018 vs SH0ES 2022, press ▶ Animate to watch space expand under a traveling photon, then inspect Distances & Redshift.',
          },
          {
            term: '5. Verify',
            detail: 'Tap Re-run Live to watch all 33 published benchmarks pass right on your device.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'atlas',
    label: 'Atlas',
    title: 'Atlas — Earth Explorer',
    workspace: 'atlas',
    guidePoints: [
      'Drag the globe to rotate; tap any city pin to set Destination (B). Zero GPS or location permission is ever used.',
      'Use the + / − / Home buttons in the bottom-right corner of the canvas to zoom or re-center on Origin (A).',
    ],
    sections: [
      {
        heading: 'Corridor & Map Projections',
        items: [
          {
            term: 'Origin (A), Destination (B) — Tap Anywhere & Swap A ↔ B',
            detail: 'Choose from 30 built-in cities and physics observatories (CERN, LIGO, JILA, ALMA/EHT, Mauna Kea, Greenwich) plus custom entries, tap a pin, tap anywhere on empty land/ocean to drop a custom Pin (B) with editable elevation (m), or tap Swap A ↔ B.',
          },
          {
            term: 'Globe / Equal Earth / Mercator',
            detail: 'Compare a 3D orthographic view, an area-preserving flat map (Equal Earth), and a conformal navigation map (Mercator).',
          },
          {
            term: 'Tissot Shield',
            detail: 'Draws equal-sized 5° spherical circles onto the map so polar stretching is clearly exposed as cartographic distortion — not physics.',
          },
          {
            term: '50m Map (Optional)',
            detail: 'Starts with fast 110m offline borders (177 regions, 106 KB). Tap "50m Map" to lazy-load finer 241-region borders (739 KB raw) on demand.',
          },
        ],
      },
      {
        heading: 'Active Physics Layers',
        items: [
          {
            term: 'Light vs Fiber, WGS84 Vincenty & Surface Isochrone Rings',
            detail: 'Races vacuum light (c, teal dot) against silica fiber (~0.67c, cyan dot) across concentric 10 ms, 20 ms, and 30 ms surface light-cone rings centered on Origin (A), computing true WGS84 ellipsoidal Vincenty geodesic distance alongside spherical Haversine delta, forward great-circle Azimuth bearing, and chord tunnel lag.',
          },
          {
            term: 'GPS Drift',
            detail: 'Shows why GPS clocks tick +38.574 µs/day faster vs the rotating geoid (W0): +45.787 µs/d GR gain minus 7.214 µs/d SR loss. Slide Days (1–30) and toggle Einstein OFF/ON to inspect the true-scale local range-error inset (11.56 km/day).',
          },
          {
            term: 'Height, Spin, Somigliana g(φ) & Escape Speed Bridge',
            detail: 'Compares elevation clock shift (using g0·Δh/c² within ±50 km and exact inverse-square potential difference above 50 km) alongside latitude-dependent WGS84 Somigliana normal gravity g(φ), Earth spin speed (m/s), and local escape vs circular orbit speed.',
          },
          {
            term: 'Earth-to-Space Orbital Reference (ISS / GPS / GEO)',
            detail: 'Selects an orbital shell from the Gazetteer to draw its inclined sinusoidal ground-track overlay on the map and compare zenith vs horizon limb slant light lag and net orbital clock rate.',
          },
          {
            term: 'Multi-Place Comparison Matrix (2–4 Locations)',
            detail: 'Compares Origin (A), Destination (B), and Slots C & D side by side (WGS84 geodesic distance, 1-way light lag, Δh, clock shift Δt, Somigliana g(φ), and spin Δv) with quick presets and JSON export.',
          },
          {
            term: 'Export 1080×1920 Card',
            detail: 'Every science workspace (Atlas, Velocity, Gravity, and Transit) includes an Export 1080×1920 Card button to generate clean dark-mode PNG cards for Shorts or study notes.',
          },
        ],
      },
      {
        heading: 'Tips & Caveats',
        items: [
          {
            term: 'Slowed Pulse Playback',
            detail: 'Real Earth-crossing light takes milliseconds, so the pulse animation is deliberately slowed down for visual clarity.',
          },
          {
            term: 'Single-Range GPS Error',
            detail: 'The 11.56 km/day figure is c × Δt for an uncompensated clock; real GPS accuracy also depends on atmosphere, ephemeris, and satellite geometry.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'velocity',
    label: 'Velocity',
    title: 'Velocity — SR & Optical Lab',
    workspace: 'velocity',
    guidePoints: [
      'Use the top toggle to separate Ruler-Frame MEASUREMENT (equal-time Lorentz contraction) from Camera View OPTICAL (Terrell–Penrose appearance).',
      'Rapidity (η = artanh β) replaces raw β so one slider works smoothly from walking speed (1.4 m/s) up to γ > 10⁶.',
    ],
    sections: [
      {
        heading: 'Representation & Paradox Modes',
        items: [
          {
            term: 'Ruler-Frame (MEASUREMENT)',
            detail: 'Plots Lorentz factor γ and contracted length L = L0 / γ measured simultaneously by a grid of synchronized lab rulers.',
          },
          {
            term: 'Camera View (OPTICAL / Terrell–Penrose)',
            detail: 'Ray-traces equal arrival time at a pinhole camera across Wireframe Cube, Wireframe Sphere, or City Corridor Grid: spheres stay circular, cubes rotate, straight street lines curve subtly under wide-angle light delay, and colors show Doppler blueshift vs redshift.',
          },
          {
            term: 'Andromeda Paradox (Simultaneity)',
            detail: 'Reveals how slow walking (−10 to +10 m/s) tilts your flat "Now" slice across 2.537 Mly: strolling at ±1.4 m/s creates a 4.33-day single shift and an 8.65-day disagreement between two passersby.',
          },
          {
            term: 'Minkowski Boost (x, ct) & Invariant Hyperbolas',
            detail: 'Plots rest axes (x, ct), invariant 45° light cone, unit hyperbolas (ct)² − x² = ±1, boosted primed axes (x′, ct′) scissoring by ±atan(β), and your live Causal Light-Cone event projected onto ct′.',
          },
          {
            term: 'Relativistic Aberration & Headlight Beaming (δ³ / δ⁴)',
            detail: 'Maps source rest-frame photon emission angle (0° ahead to 180° behind) into observer angle θ′ via tan(θ′/2) = e⁻ᶯ·tan(θ/2), headlight half-cone (1/γ), spectral flux δ³, and bolometric beaming δ⁴.',
          },
        ],
      },
      {
        heading: 'Controls & Presets',
        items: [
          {
            term: 'Rapidity Slider & − / + Steppers',
            detail: 'Uses a non-linear curve spanning η = 0 to 15 (Float64-safe via sinh/exp formulas so 1 − β never rounds falsely to 0 at extreme speeds). Steppers adjust by 0.01 (slow) or 0.05 (fast).',
          },
          {
            term: 'Quick Presets',
            detail: 'Jump straight to 0c, Walk 1.4 m/s, 0.1c, 0.5c, 0.866c (γ = 2), 0.99c, or Muon 0.994c.',
          },
          {
            term: 'Baseline Length (L0) & Mass',
            detail: 'Choose Active Atlas Route, Earth Diameter, 1 AU, 1 km, or 1 m stick. Mass (0.1 kg to 100,000 kg) updates kinetic-energy reality checks in Joules and TNT equivalent.',
          },
        ],
      },
      {
        heading: 'Live Readouts (8 Cards)',
        items: [
          {
            term: 'γ, L, Time Dilation (1 hr)',
            detail: 'Exact Lorentz factor, contracted parallel length, and how long 1.00 hour of moving proper time lasts in the rest frame.',
          },
          {
            term: 'Doppler Shift',
            detail: 'Exact longitudinal factor exp(±η) for approaching vs receding light sources.',
          },
          {
            term: 'Kinetic Energy, Momentum (γmv) & Total Energy (γmc²)',
            detail: 'Computes kinetic energy (2·sinh²(η/2)·m·c²), mass-energy K/c², cancellation-free relativistic momentum p = sinh(η)·m·c, and full rest+kinetic energy E = γ·m·c².',
          },
          {
            term: 'Velocity Addition (1D Combiner)',
            detail: 'Combine ship boost u with launch speed v via Einstein’s (u + v) / (1 + uv/c²) law so combined speed never crosses c even when classical u + v exceeds c.',
          },
          {
            term: 'Optical Doppler Spectrum & 90° Transverse Redshift',
            detail: 'Track how visible lasers (532 nm, 589 nm Sodium, 656 nm H-α, or 122 nm Lyman UV) shift wavelength and color band when approaching (e^−η), receding (e^+η), and even at 90° transverse angle (γ·λ0) from pure time dilation.',
          },
          {
            term: 'Causal Light-Cone & Minkowski Interval (s²)',
            detail: 'Slide Time Gap Δt (ms) and Separation Δx (km) between two events to classify whether s² = (cΔt)² − Δx² is TIMELIKE (causal signal can connect them) or SPACELIKE (no signal possible, time ordering flips above β = c·Δt/Δx).',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'gravity',
    label: 'Gravity',
    title: 'Gravity & Spacetime Lab',
    workspace: 'gravity',
    guidePoints: [
      'Use the 7 sub-tabs at the top of Gravity to jump between weak-field Earth clocks, black holes, historical tests, lensing, and strong-field orbits.',
      'Sliders update in place so touch dragging stays smooth on Android screens.',
    ],
    sections: [
      {
        heading: '1. Clock Ladder & Geoid Paradox',
        items: [
          {
            term: 'Log Altitude Slider & Presets',
            detail: 'Sweeps from 1 mm (JILA) and 33 cm (NIST) up through Burj Khalifa, Everest, Jet (10 km), ISS (408 km), GP-A (10,224 km), GPS (20,189 km), and GEO (35,793 km).',
          },
          {
            term: 'Circular Orbit vs Static Hover',
            detail: 'Circular Orbit adds SR orbital-speed slowdown (cyan) against GR gravitational speedup (amber); Static Hover isolates GR potential alone.',
          },
          {
            term: 'Sea-Level Geoid Paradox (W0)',
            detail: 'Compares Equator, your Home city, London, and North Pole: spin speeds differ wildly yet clocks agree to 0.000 ns/d on the IAG 2015 rotating geoid.',
          },
        ],
      },
      {
        heading: '2. Spacetime (Flamm Slice & Scale-Shadow)',
        items: [
          {
            term: 'Flamm Spatial Slice vs Scale-Shadow Overlay',
            detail: 'Compare stretched radial rulers (ds_r = dr/√(1−r_s/r)) or switch to Scale-Shadow Overlay to view r_s, Photon Sphere (1.5 r_s), and EHT Shadow (2.6 r_s) beside familiar objects or Mercury/Neptune orbits (size intuition only).',
          },
          {
            term: '6 Compact Objects + Custom BH (M☉)',
            detail: 'Compare Earth, Sun, White Dwarf (0.6 M☉), Neutron Star (1.4 M☉, 10 km), Sagittarius A*, M87*, OR switch to Custom BH to slide any black-hole mass from 0.5 M☉ up to 10¹⁰ M☉.',
          },
          {
            term: 'Proper Radial Distance Δℓ vs Coordinate Δr',
            detail: 'Evaluates the exact static Schwarzschild proper spatial integral Δℓ = ∫ dr/√(1−r_s/r) from horizon r_s out to observer radius r, showing curved spatial stretching (e.g. 2.296× between r_s and 2 r_s) without Float64 cancellation.',
          },
          {
            term: 'Kerr Spin χ, ZAMO Frame Drag & Horizon Tides',
            detail: 'Slide Kerr spin χ from 0 (static) up to 0.998 (Gargantua-class) to watch outer horizon r_+, prograde photon ring, and ISCO shrink inward, inspect clockwise ZAMO frame-dragging ω(r) swirl inside the ergosphere, and test whether a 2 m astronaut spaghettifies outside r_s (stellar BH) or crosses safely (M87*).',
          },
        ],
      },
      {
        heading: '3. Hafele–Keating (Equator, Mid-Lat 1971 & Polar)',
        items: [
          {
            term: 'Eastward, Westward, Polar Meridian & Route Latitude φ',
            detail: 'Adjust altitude, airspeed, and latitude φ (0° Equator up to 75°) — or tap "1971 Mid-Lat (38°N)" — to see how cos(φ) shrinks Earth’s spin cross-term onto real commercial airline bands (−59 ± 10 ns East, +273 ± 7 ns West), while Polar Meridian (90°) removes the spin bias cleanly.',
          },
          {
            term: 'Custom Multi-Leg Flight Builder',
            detail: 'Switch from a single-lap circle to a piecewise Multi-Leg Flight Plan (add/remove legs with custom latitude, heading, altitude, airspeed, and hours) to watch cumulative GR/SR traces leg-by-leg across realistic multi-stop jet routes.',
          },
          {
            term: 'USNO Reference Bands',
            detail: 'Eastward and Westward views show actual 1971 observed values (−59 ± 10 ns East, +273 ± 7 ns West).',
          },
        ],
      },
      {
        heading: '4. Atmospheric Muons (Frisch–Smith 1963)',
        items: [
          {
            term: 'Survival Shaft',
            detail: 'Pick Mt. Washington (1,917 m), Everest, or Upper Atmosphere (15 km) and adjust speed to compare classical no-dilation survival (crimson) against relativistic survival (teal).',
          },
        ],
      },
      {
        heading: '5. Weak-Field Lensing',
        items: [
          {
            term: 'Interactive Drag Canvas & Physical Ring Scale (θE)',
            detail: 'Drag the background star directly behind the amber lens mass — or tap "Align Einstein Ring (u = 0)" — to watch double images stretch into an Einstein ring, and select a Galaxy, Cluster, or Star system to compute real physical Einstein radius θE in arcsec/mas.',
          },
        ],
      },
      {
        heading: '6. Eclipse 1919 Test',
        items: [
          {
            term: 'GR vs Newton Toggle',
            detail: 'Toggle Einstein’s outward shift (1.7512″) against Newtonian half-deflection (0.8756″). Arrows use 600× ILLUSTRATIVE magnification because true bending is ~1/550 of the Sun’s radius.',
          },
        ],
      },
      {
        heading: '7. Orbits & Neutron Star Bending',
        items: [
          {
            term: 'Schwarzschild RK4 Precession & Playback',
            detail: 'Adjust angular momentum ℓ̃ and eccentricity e, and tap "▶ Animate" to watch a test particle trace the amber GR rosette vs the dashed Newtonian ellipse (or plunge inside r_s). Energy drift |ΔE| verifies integrator stability.',
          },
          {
            term: 'Beloborodov (2002) Neutron Star',
            detail: 'Shows why ~85.2% of a 1.4 M☉, 10 km neutron star surface (ψ_max = 134.8°) is visible from a single side instead of flat-space 50%.',
          },
          {
            term: 'Gravitational-Wave Binary Quadrupole Lab',
            detail: 'Explore GW150914 (36+29 M☉), GW170817 neutron stars, and the Hulse–Taylor pulsar via Peters–Mathews circular quadrupole math: sweep separation a/r_s and distance D (Mpc) to inspect chirp mass Mc, f_gw = 2 f_orb, strain amplitude h₀, GW luminosity, and merger time τ.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'transit',
    label: 'Transit',
    title: 'Transit — Voyages, Twins & Pings',
    workspace: 'transit',
    guidePoints: [
      'Explore 4 sub-tabs: Voyages (constant-g star trips), Twin Lab (Minkowski diagram), Shapiro/Ping (solar delay & live Moon echo), and Saved (offline IndexedDB snapshots).',
      'Export any Voyage as a 1080×1920 vertical PNG poster card ready for sharing or explainer videos.',
    ],
    sections: [
      {
        heading: '1. Voyages (Brachistochrone Mission Board)',
        items: [
          {
            term: 'Flip-and-Burn, 3-Phase Accel/Coast/Brake, Constant Cruise & Ackeret Propulsion Ratios',
            detail: 'Select any of 10 cosmic targets (Moon → Andromeda Galaxy), switch Trajectory Profile between Flip-and-Burn, 3-Phase (Accel → Coast at v_max → Brake with automatic short-trip triangle fallback and leg-by-leg timeline), or Steady Constant Cruise Speed (0.50c–0.95c with Lorentz-contracted ship distance), and inspect exponential Ackeret fuel-to-payload mass ratios M0/Mf = exp(Δη / β_exhaust).',
          },
          {
            term: 'Save Snapshot, Export & Share Card',
            detail: 'Save runs locally into IndexedDB, download a 1080×1920 PNG summary card with tier label and energy sanity check, or tap "Share / Preview" to share or long-press save reliably inside Android APKs.',
          },
          {
            term: 'Sanity Warning',
            detail: 'Brachistochrone journeys carry a HYPOTHETICAL badge: while kinematics and Ackeret ratios are exact in flat SR, interstellar missions omit tank mass, shielding, dust impact, and cosmic expansion.',
          },
        ],
      },
      {
        heading: '2. Twin Lab (Minkowski Diagram)',
        items: [
          {
            term: 'Distance, Cruise β & Animate Trip',
            detail: 'Scrub Trip Progress manually OR tap "▶ Animate Trip" to watch the dashed amber "Earth Now" simultaneity slice leap forward by 2βD at the turnaround kink. Includes a dedicated 1080×1920 PNG card export.',
          },
          {
            term: '45° Light Pings',
            detail: 'Teal dashed diagonals show annual light pulses from Earth: redshifted slow pings outbound and blueshifted fast pings inbound.',
          },
        ],
      },
      {
        heading: '3. Shapiro / Ping',
        items: [
          {
            term: 'Mars Conjunction (Shapiro Delay)',
            detail: 'Slide Earth–Sun–Mars angle toward 175°–179.5° to see extra GR round-trip light delay (~215–240 µs) or solar-limb blackout when rays hit the Sun.',
          },
          {
            term: 'Moon Real-Time Ping (2.56 s), Solar Radio Lag & Card Export',
            detail: 'Tap Send Ping to watch a live 1:1 real-time Moon echo (2.564 s), OR switch to Solar Radio Lag (DSN) to explore command-to-reply waits out to Mars, Jupiter, Neptune, and Voyager-scale 165 AU (~45.7 hr RT), with 1080×1920 PNG card export for all three modes.',
          },
        ],
      },
      {
        heading: '4. Saved Runs (IndexedDB Offline Store)',
        items: [
          {
            term: 'Load / Delete',
            detail: 'Tap Load on any saved voyage to restore its exact destination and acceleration in Voyages, or Delete to clear it.',
          },
          {
            term: 'Export / Preview / Import Runs JSON',
            detail: 'Back up saved experiments as a portable JSON file. Inside Android APKs or restricted WebViews, use "Preview / Copy JSON" or the Share sheet so exports are never silently dropped.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'cosmos',
    label: 'Cosmos',
    title: 'Cosmos — Cosmic Evolution & Expansion',
    workspace: 'cosmos',
    guidePoints: [
      'Explore how FLRW spacetime expands between galaxies: choose a cosmology parameter set (Planck 2018, SH0ES 2022, Einstein–de Sitter, Milne, de Sitter) and slide redshift z.',
      'Cosmological recession velocities above c reflect metric expansion between comoving coordinates — galaxies never break c locally!',
    ],
    sections: [
      {
        heading: '1. Expansion & Comoving Grid',
        items: [
          {
            term: 'Animate Comoving Grid & Photon Flight',
            detail: 'Watch the comoving lattice stretch from emission scale factor a_emit = 1/(1+z) to today a = 1 while a photon crosses from galaxy to observer, showing why today’s proper distance D_now exceeds c · t_lookback.',
          },
          {
            term: 'Planck 2018 vs SH0ES 2022 (Hubble Tension)',
            detail: 'Switch between Planck CMB flat ΛCDM (H0 = 67.36 ± 0.54 km/s/Mpc) and SH0ES 2022 local ladder (H0 = 73.04 ± 1.04 km/s/Mpc) to inspect how the ~8.4% tension shifts cosmic age (~13.8 vs 12.7 Gyr) and distances.',
          },
          {
            term: 'Hubble Rate H(z), q(z), T_CMB(z) & Card Export',
            detail: 'Inspect exact Friedmann H(z), deceleration parameter q(z), blackbody temperature T(z) = 2.72548·(1+z) K, and export a 1080×1920 vertical PNG card.',
          },
        ],
      },
      {
        heading: '2. Cosmological Distance Calculator & Redshift Comparator',
        items: [
          {
            term: 'Comoving D_C, Transverse D_M, Angular-Diameter D_A & Luminosity D_L',
            detail: 'Adaptive G7-K15 FLRW integrals explain why D_A peaks near z ≈ 1.6 (distant early galaxies emitted light when closer to us) while D_L = (1+z)² D_A always obeys Etherington’s reciprocity theorem.',
          },
          {
            term: 'Cosmological vs Doppler vs Gravitational Redshift',
            detail: 'Pick Ly-α, H-β, 532 nm, or H-α to see FLRW scale stretching λ_obs = (1+z)λ_0 alongside what an equivalent flat-SR Doppler speed β_naive or static Schwarzschild radius r/r_s would look like — without equating the mechanisms.',
          },
        ],
      },
      {
        heading: '3. Observable Horizons & Light Cone',
        items: [
          {
            term: 'Particle Horizon, Event Horizon & Hubble Sphere (Never Confuse!)',
            detail: 'Plots our Past Light-Cone teardrop alongside the Particle Horizon (past causal boundary ~46.1 Gly), Event Horizon (future causal limit ~16.7 Gly in Planck ΛCDM, or Unbounded ∞ without accelerated expansion), and the Hubble Sphere R_H = c/H(t) (recession v = c threshold, NOT a horizon!).',
          },
        ],
      },
      {
        heading: '4. Cosmic Evolution Timeline',
        items: [
          {
            term: 'BBN → Recombination (CMB) → First Stars → Solar System → Future',
            detail: 'Scrub cosmic epochs across exact FLRW ages and CMB temperatures with explicit [OBSERVATIONAL] vs. [MODEL-DEPENDENT] vs. [THEORETICAL-EXTRAPOLATION] labels.',
          },
        ],
      },
      {
        heading: '5. Custom FLRW Comparison & Cross-Workspace Bridges',
        items: [
          {
            term: 'Custom H0, Ωm, ΩΛ, w0 & Flatness Toggle',
            detail: 'Customize cosmological density parameters with constrained flatness (Ωk = 0 locks ΩΛ = 1−Ωm−Ωr) or free spatial curvature, halting safely if H² ≤ 0 produces an unphysical bounce/turnaround.',
          },
          {
            term: 'Velocity, Gravity (Hogg 1999 Lensing), Transit & Atlas Bridges',
            detail: 'Test naive Minkowski Doppler velocity β_naive in Velocity, evaluate exact curved/expanding FLRW angular-diameter lensing D_A(zL, zS) in Gravity, compare Andromeda 1g voyages against the Event Horizon in Transit, and contrast Atlas Earth scales.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'observatory',
    label: 'Observatory',
    title: 'Observatory — Stars, Exoplanets, Galaxies & Extremes',
    workspace: 'observatory',
    guidePoints: [
      'Explore 26 benchmark stars on an interactive Hertzsprung–Russell diagram (Gaia DR3 / Hipparcos), 19 exoplanets (NASA Archive), 13 galaxies/quasars spanning Milky Way to z=14.32, 11 compact/black-hole extremes, and 5 multi-messenger events.',
      'Observed/catalog measurements stay visibly separate from dashed theoretical ZAMS tracks, radiative T_eq approximations, FLRW D_A/D_L distances, schematic diffraction bars, and explicit non-detection channel caveats.',
    ],
    sections: [
      {
        heading: '1. Stellar Observatory & HR Diagram',
        items: [
          {
            term: 'Luminosity-Class Filters & Star A vs. Star B Compare',
            detail: 'Filter by Main Sequence, Giants, Supergiants, or White Dwarfs; inspect Stefan–Boltzmann L = 4πR²σT⁴, Wien color peak, surface gravity log g, mean density, extinction-free distance modulus (m − M), and compare ratios side by side.',
          },
          {
            term: 'Observed Points vs. Theoretical Evolutionary Tracks',
            detail: 'Toggle dashed theoretical ZAMS and 1 M☉ post-MS paths over solid catalog star dots; check each star’s Data-Quality tag (DIRECTLY OBSERVED, CATALOG REPORTED, MODEL EST.) before interpreting radii or ages.',
          },
        ],
      },
      {
        heading: '2. Stellar Evolution Pathway Simulator',
        items: [
          {
            term: 'Initial Mass Branching (0.04–50 M☉)',
            detail: 'Scrub initial stellar mass across Brown Dwarfs (<0.08 M☉), Red Dwarfs (<0.5 M☉), Planetary Nebula + White Dwarfs (0.5–8 M☉), Core-Collapse Neutron Stars (8–20 M☉), and Black Holes (>20 M☉). Labeled L5 Educational simulation.',
          },
        ],
      },
      {
        heading: '3. Exoplanet Exploration Laboratory',
        items: [
          {
            term: 'Search, Filters & Multi-Planet System Orbits',
            detail: 'Search and filter confirmed worlds (TRAPPIST-1, Kepler-186, Proxima b, 51 Peg b) by size, period, and discovery method; compare sibling planetary orbits side by side.',
          },
          {
            term: 'Equilibrium Temp T_eq vs. Surface Habitability Caveat',
            detail: 'Vary assumed Bond Albedo A_B to recompute radiative equilibrium temperatures, noting explicitly that temperate flux NEVER guarantees habitability without atmosphere, geology, and stellar-activity constraints.',
          },
        ],
      },
      {
        heading: '4. Galaxy Exploration Laboratory & Observation Simulator',
        items: [
          {
            term: 'Morphology Filters, Local Blueshift vs. Cosmos FLRW Bridge',
            detail: 'Filter 13 galaxies and quasars by morphology (Spiral, Elliptical, Lenticular, Irregular, Dwarf, Quasar). Local Group neighbors (Andromeda z=−0.0010, M33 z=−0.0006) are explicitly flagged as local gravitational approach rather than Hubble flow, while z > 0 galaxies link directly into the Cosmos FLRW workspace.',
          },
          {
            term: 'Aperture Diffraction Simulator (1.22λ/D) & D_A vs. D_L Duality',
            detail: 'Test Eye (7 mm), 80 mm, HST (2.4 m), JWST (6.5 m), ELT (39 m), and EHT (10,000 km) across Optical/UV/IR/Sub-mm bands, separating angular-diameter distance D_A (θ = D/D_A) from luminosity distance D_L (brightness) with clear seeing and non-imagery disclaimers.',
          },
        ],
      },
      {
        heading: '5. Extreme Cosmic Objects & Multi-Messenger Astronomy',
        items: [
          {
            term: 'Black Holes, Pulsars, Magnetars & White Dwarfs (via gr.js)',
            detail: 'Compare Stellar BHs (Cygnus X-1, GW150914), IMBH, SMBHs (Sgr A*, M87*, TON 618), Millisecond Pulsars (PSR J0740+6620, J1748-2446ad), Extreme Magnetar SGR 1806-20 (2×10¹¹ T), and White Dwarf Sirius B. Uses gr.js directly for Kerr r_+, ISCO, horizon tidal gradients, and surface gravitational redshift z.',
          },
          {
            term: '8-Channel Multi-Messenger Matrix & Photon Energy Lab',
            detail: 'Inspect GW170817, SN 1987A (3-hour early neutrino arrival), TXS 0506+056, GW150914, and the Crab Nebula across GW, Neutrinos, and 6 EM bands — showing explicit scientific reasons for every non-detection — plus exact E = hν = hc/λ photon energy conversion.',
          },
        ],
      },
      {
        heading: '6. Astronomical Data Packs & Cross-Workspace Bridges',
        items: [
          {
            term: 'Bundled Provenance, IndexedDB Custom Packs & ADQL Query Builder',
            detail: 'Inspect all 4 bundled catalog manifests (Gaia DR3, NASA Exoplanet Archive, SIMBAD/NED/JWST, LVK/IceCube/Fermi), import/export custom JSON data packs offline in IndexedDB v2, or copy TAP/ADQL query templates — with zero background network calls or external URLs.',
          },
          {
            term: 'Cross-Workspace Bridges (Transit, Cosmos, Gravity & Backup Sync)',
            detail: 'Send any star or exoplanet distance straight to Transit (Visit Star in Transit), launch high-z galaxies into Cosmos FLRW expansion, open Black Holes/Neutron Stars inside Gravity Spacetime, and include custom Data Packs inside Verify → Full Workspace Backup.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'timeflow',
    label: 'Timeflow',
    title: 'TIMEFLOW — 3D Space & Time Machine',
    workspace: 'timeflow',
    guidePoints: [
      'TIMEFLOW plots 47 real Solar System bodies & spacecraft in interactive Float64-shifted 3D using Standish planetary ephemerides, Meeus/ELP2000 Moon terms, Universal Kepler conics, and Vallado SGP4, with depth-tested WebGL 3D orbital ribbons and continuous world-space camera cruises.',
      'Opens synchronized to your device UTC clock (LIVE 1×) via UTC→TAI→TT→TDB. Use Sync to Now, Return to Live, Reset Sim, Reset Cam, Screen-Edge Wayfinder chevrons, Perf HUD telemetry, or optional external keyboard shortcuts alongside 5 Scale Modes.',
    ],
    sections: [
      {
        heading: '1. Live Real-Time Sync, Astronomical Clocks & Reset System',
        items: [
          {
            term: 'LIVE REAL-TIME vs. SIMULATION PLAYBACK',
            detail: 'On first opening, TIMEFLOW reads your device UTC timestamp and locks to real time at 1× via UTC → TAI → TT → TDB without accumulating animation drift. Changing speed, reversing, scrubbing, or jumping dates transitions cleanly into independent Simulation Playback. Cold restarts preserve prior historical/sandbox sessions behind an optional Restore Saved banner.',
          },
          {
            term: 'UTC / TAI / TT / TDB & Split Julian Date',
            detail: 'Tracks both civil UTC/UT1 (switching cleanly between IERS atomic leap seconds 1972+ and historical Delta-T polynomials prior to 1972, with CE/BCE astronomical year labels) and continuous dynamical TDB using a twin-component Float64 { jdInt, dayFrac } accumulator preserved directly through Ephemeris, N-Body, and Worker snapshots.',
          },
          {
            term: 'Sync to Now, Return to Live, Reset Sim & Reset Cam',
            detail: 'Sync to Now / Return to Live snap atomically back to current device UTC at 1× forward. Reset Sim restores defaults using your selected Reset Target (Current UTC Live vs. Starting Epoch). Reset Cam restores the 3D Solar Overview camera without disturbing the simulation clock.',
          },
          {
            term: 'Play, Pause, Reverse, Presets & Custom Speeds',
            detail: 'Control time independently of display frame rate from 0.01x slow motion to 1 Myr/s via speed pills, custom expressions (1 d/s, 5 yr/s, 100 yr/s), ±50 yr scrubbing, or direct Date/JD and historical event jumps.',
          },
          {
            term: 'Speed Capability, Out-of-Sync Guards & Physical Reliability',
            detail: 'Flags OUT OF SYNC / RESYNCING states honestly if the device clock steps backward or resumes from background sleep. Fast speeds advance the clock cleanly, while Standish fits apply mainly across 3000 BCE–3000 CE and deterministic phases break down past ~5 Myr.',
          },
        ],
      },
      {
        heading: '2. Viewport-First Spatial HUD, 3D Space Controls & Five Scale Modes',
        items: [
          {
            term: 'Viewport-First Locked Portrait HUD, 4-Mode Dock & Swipeable Half-Sheets',
            detail: 'TIMEFLOW locks cleanly into the workspace viewport without pushing the 3D universe off-screen. Floating Top Micro-Bar chips show your focused object, UTC epoch, speed, and conditional HYPOTHETICAL exit pill. Use the permanent Bottom Time Ribbon for pause/reverse/speed or tap Observe, Pilot, Experiment, or Journeys in the 4-Mode Dock to slide up a 38–42% swipeable Half-Sheet — while centered planets automatically shift upward in both WebGL and Canvas 2D so they remain unobstructed above open panels.',
          },
          {
            term: '1-Tap Contextual Object Pill, Proximity Reveal Badges & Dismissible Hint',
            detail: 'Single-tapping any 3D object reveals a floating Quick Pill with 1-tap Cruise, Track, Info, and Actions ⋯ plus an automatic Proximity Reveal Badge (+N Orbiters/Moons/Craft) when orbiting moons or spacecraft cluster around a host planet; tap empty sky or × to dismiss. The compact first-time gesture hint can be dismissed permanently and hides automatically in Clean UI mode.',
          },
          {
            term: 'Touch Gestures, Quick Focus Bar, 5 Zoom Tiers & Sensitivity',
            detail: 'One-finger drag orbits in 3D, two-finger pinch/drag zooms & pans cleanly (pinch cancels accidental taps), single tap selects any body, and double-tap (<340 ms) flies smoothly into a viewport-framed Close-Up. Step across 5 category-adapted zoom levels (Overview → Regional → Approach → Close-Up → Extreme Detail) using the zoom tier pills, smart +/− Zoom In (which auto-tracks your selected body from any distance), Quick Focus Bar (including Mars & ISS), or instant presets. Adjust the Camera Drag / Pinch Sensitivity slider (0.4×–2.2×) anytime; manual gestures interrupt camera glides immediately.',
          },
          {
            term: 'Long-Press Context Menu, Overlap Disambiguation & Actions ⋯',
            detail: 'Long-press (450 ms) or right-click any 3D object — or tap Actions ⋯ on the Quick Bar — to open an edge-clamped contextual menu with Nearby Object disambiguation pills (e.g. Earth / Moon / ISS when clustered), 5 primary actions (Zoom In, Zoom Out, Track Object, Compare, Information), and a category-filtered More drawer (View Orbit, Show Moons only when satellites exist, Follow Host Planet for moons/LEO spacecraft, Mission Info, Orbital Elements, Comet Tail View, Ring Plane View, Measure Distance, Favourites, and 1080×1920 Share Card). Cancels cleanly on drag, pinch, wheel, canvas touch, or Escape.',
          },
          {
            term: 'Adaptive Full-Screen Framing, Bounding Volumes & Safe Zoom Limits',
            detail: 'Zoom destinations compute directly from each object’s full visual bounding radius (including Saturn’s 2.35 R rings, comet comas, and spacecraft spans), viewport width/height aspect ratio, and sunlit 3/4 phase angles so Earth, Moon, Saturn’s rings, Bennu, and ISS are all inspectable clearly in Float64 without entering surfaces or freezing at small dot caps.',
          },
          {
            term: 'Physical-Epoch Track Object Mode',
            detail: 'Toggle Track Object (or tap any Quick Focus / Zoom tier on a body) to center the camera smoothly on the body’s exact computed epoch coordinates — surviving accelerated playback, reverse time, date jumps, and Ephemeris ↔ N-Body switches, with a live TRACKING pill in the canvas overlay.',
          },
          {
            term: 'True 1:1, Enhanced, Log Radial, Local Focus & Schematic + Dynamic Honesty Bar',
            detail: 'True 1:1 uses calibrated sub-pixel reticles to show true emptiness without oversized disks; Enhanced keeps 1:1 AU distances; Log Radial preserves 3D angles while compressing AU ratios; Local Focus centers km/Earth-Moon scales in Float64; Schematic shows phase order. A dynamic Scale Honesty strip directly under the quick bar updates live to warn when Enhanced/Schematic scaling exaggerates planetary radii relative to 1:1 AU space.',
          },
          {
            term: 'Priority-Sorted Label Collision Culling, Isolate Orbit & Collapsible Mobile Drawers',
            detail: 'Visible text labels pass through a priority-sorted 2D bounding-box collision filter reserving the top-left HUD badge strip so dense clusters never stack unreadable text. Toggle Isolate Orbit to show only the selected body (plus its host planet/moons), and use Fold Panels or section headers (Controls, Telemetry, Catalog & Lab) to collapse drawers cleanly on mobile screens without interrupting live rendering.',
          },
          {
            term: 'Hybrid WebGL 2/1 + 2D HUD, Depth-Tested 3D Orbits, Dual LOD & Extended Structures',
            detail: 'Renders depth-lit 3D UV spheres, double-sided translucent rings (Saturn, Uranus, and close-up Jupiter/Neptune dust/ring hints), and GLSL ES 1.00 depth-tested extruded 3D orbital ellipses, age-faded trails, predicted N-body curves, reference beams, and 3D comet tail ribbons in WebGL 2/1 across stratified local depth bins (<0.25 AU) so background arcs pass cleanly behind foreground planets — while recovering cleanly onto Canvas 2D fallback whenever WebGL is unsupported or fires webglcontextlost with adaptive ~30 fps LIVE 1× battery throttling. Preserves camera-independent physical heliocentric sunlight, clip-space rings, dual sphere LOD, triaxial asteroids, 7 bespoke 3D spacecraft meshes, and Perf HUD thermal auto-DPR stepdown (>28 ms).',
          },
          {
            term: 'Mutual Eclipses, Transits, Atmospheric Limbs & Material Immersion',
            detail: 'Evaluates analytic up-to-4-occluder Mutual Eclipses & Transits (render/shadow-solver.js: 2024 Moon umbra on North America, coppery-red 2025 Lunar Eclipse on the Moon, Galilean shadows across Jupiter, plus Saturn/Uranus ring-on-planet shadows) together with 2-octave fBm close-up procedural micro-detail & crater terminator relief, Earth/Titan ocean solar glint, and volumetric Rayleigh atmospheric limbs & solar corona additive shells (Balanced/High tiers).',
          },
          {
            term: 'Surface Sky-Dome ("Stand on This World"), Co-Rotating L2, Velocity Chase & Dual-Body Framing',
            detail: 'Open the Pilot dock tab to switch Reference Frames seamlessly: stand on Earth (including one-tap Atlas Home City coordinates in Jamshedpur or custom Lat/Lon), Moon, Mars, Io, Titan, Venus, or Pluto via Surface Sky-Dome (enforcing True 1:1 angular diameters + 46°→4° binocular zoom with a REPRESENTATIVE HORIZON skirt masking sub-horizon objects), lock into Earth–Moon or Sun–Earth L2 Co-Rotating frames to inspect JWST’s halo orbit, ride behind bodies in Velocity Chase Cam, or tap Frame Both (A ↔ B) to enclose two worlds simultaneously while neighboring moons automatically repel camera clipping.',
          },
          {
            term: 'Fly-By-Wire Guided Pilot, Auto-Scaled Throttle & 3rd-Person Scout Probe',
            detail: 'Engage Guided Pilot to fly freely across space using 1-finger pitch/yaw steering and the right-edge vertical throttle pill: maximum speed automatically scales logarithmically with nearest-surface clearance (km/s near moons/ISS up to 4 AU/s in deep space), auto-cushions cleanly outside 1.08× body radius (surfacing a one-tap Land / Sky-Dome pill), keeps Host Local Frame Lock active (capping >3600× speed unless overridden), offers Lock Orbit / Cruise To Target / Brake / Snap Home, and toggles 1st-Person Cockpit HUD vs. 3rd-Person Scout Probe.',
          },
          {
            term: 'Physical Orbital Flight (Prograde/Retrograde/Normal Burns), Transfer Planner (Hohmann, Lambert & 1g Torchship) & Living Event Radar',
            detail: 'Launch up to 128 massless test spacecraft inside Symplectic/RK45 N-Body (with periapsis auto-stepdown safety and mandatory Local/Physical 1:1 scale enforcement so GM/r² gravity stays authentic), lock Prograde/Retrograde/Radial/Normal burn directions (thrusters auto-locked while scrubbing backward in reverse time), and view live predicted PE/AP/Closest-Approach diamond markers. Open Radar & Transfers to scan upcoming eclipses/Jovian shadow transits/oppositions/comet perihelions (throttled ≤ 1 Hz) with Curiosity Sparks, test 5 Physics Puzzles, plan Hohmann / Stumpff Universal Lambert / Hypothetical 1g Torchship trajectories with Auto-Execute & Ride or Transit bridge, and save observations to IndexedDB v4 Cosmic Field Log.',
          },
          {
            term: 'Playable Relativity Lab: 1c Photon Rides, Replace-Sun Black Hole, Kerr ISCO & 0.995c Cockpit',
            detail: 'Launch live c = 299,792 km/s Photon wave-packets (Sun→Earth 8m 19s, Earth→Moon 1.28s, Earth→Mars, Sun→Pluto) with grazing solar Shapiro GR delay and limb deflection readouts; swap the Sun cleanly to a 1 M☉ Black Hole (or Cygnus X-1 / Sgr A* / M87* with single-pass analytic Einstein lensing + Doppler accretion glow and Kerr spin a* up to 0.998) proving planetary orbits stay unchanged; dial Relativistic Cockpit speed (0–0.995c) for real-time GPU/2D Lorentz stellar aberration & Doppler color shifts; and scrub 0–12.1 Gyr Solar Evolution Habitable Zone rings coupled to astrophysics.stellarEvolutionTrack(1.0).',
          },
          {
            term: 'Alien Star Systems, Custom Star Builder, Roche Tidal Rings & Shareable Scenario Capsules',
            detail: 'Launch catalog-sourced Exoplanet Star Systems (TRAPPIST-1 7-world resonant chain, Kepler-186, Circumbinary Twin Suns, PSR B1257+12 Pulsar) or synthesize custom main-sequence stars (0.08–5.0 M☉ Star Builder) directly in Symplectic N-Body; monitor Fluid & Rigid Roche Limit breaches (d < 2.44 R_M (ρ_M/ρ_m)^(1/3)) and surface impact energy flashes with real-time 3D debris rings; and package offline RMCAP1 share codes, Capsule JSON, or 1080×1920 Storyboard PNG cards.',
          },
          {
            term: 'Continuous World-Space Cruise, Screen-Edge Wayfinder & Keyboard Controls',
            detail: 'Switching focus targets executes a parabolic Float64 world-space spatial cruise (tap empty sky to skip or drag to interrupt) instead of an instant origin snap, and smoothly blends radial scale modes. Toggle Wayfinder for screen-edge compass arrows pointing toward off-screen targets & the Sun (tap any arrow to cruise there), and use Space / WASD / Arrows / +− / [] / F / N / P / R on external keyboards.',
          },
          {
            term: 'Reverse-Time Trail Cleanup & Modular Worker IPC Bridge',
            detail: 'Reversing simulation time cleanly unwinds overwritten trail samples along your turnaround epoch instead of drawing double-back polylines, while ui/tf-worker-bridge.js isolates off-thread N-body integration and measures Worker round-trip timings.',
          },
          {
            term: 'Hybrid Planetary Texture System (21 Offline WebP Maps) & Resolution Disclosure',
            detail: 'Loads 21 documented, strictly power-of-two WebP planetary, cloud, and ring textures (745.5 KB total; credited in TEXTURE_ATTRIBUTION.md) lazily via render/texture-manager.js with LRU GPU disposal, anisotropic filtering, WebP codec checks, and automatic procedural shader fallback. When zoomed past native mosaic resolution, Telemetry explicitly discloses interpolated pixel limits alongside synthetic procedural micro-detail blending rather than claiming unmeasured topography.',
          },
          {
            term: 'Epoch-Locked Axial Spin, Obliquity, Clouds, Rings & Venus Radar Distinction',
            detail: 'Planetary spin angles (W), axial tilts, Earth Greenwich solar-noon alignment, Earth drifting clouds/night lights (High Quality tier), and tidally locked moon orientations compute strictly from the simulation TDB clock — pausing, reversing, and jumping cleanly with time. Scientifically distinguishes NASA LRO Moon phases, Saturn/Uranus translucent ring shadows, representative gas giant cloud decks, Ceres PIA19977 false-color, Pluto dark southern polar night, and Venus visible cloud deck vs. user-toggled Magellan SAR radar surface.',
          },
          {
            term: 'Spectral O–M Skyfield (2,636 Stars), Milky Way & Constellations',
            detail: 'Projects 36 bright navigation stars (Sirius, Canopus, Vega, Polaris, etc.) plus 2,600 O/B/A/F/G/K/M stars, Galactic Plane Milky Way glow, and optional Constellations transformed from J2000 ICRS into Ecliptic J2000 coordinates.',
          },
          {
            term: 'Heliocentric vs. Solar System Barycenter (SSB)',
            detail: 'Switch frame origin to SSB to observe the Sun orbiting the barycenter (~1.6 solar radii offset from giant-planet torques in 2025). Switching frame origin, mode, or preset automatically flushes incompatible orbital trail histories cleanly.',
          },
        ],
      },
      {
        heading: '3. Catalog, SGP4 Ephemeris Limits & Bridges',
        items: [
          {
            term: 'Natural Bodies vs. Artificial Spacecraft (47-Body Catalog & 7 3D Meshes)',
            detail: 'Inspect 8 planets, 15 moons (including Galilean Laplace 1:2:4 resonance, Phobos/Deimos, Uranus’s Miranda/Ariel/Titania/Oberon, retrograde Triton, and Pluto’s Charon), 5 dwarfs, 6 asteroids/NEAs, 4 comets/interstellar objects (Halley, 67P, NEOWISE, and tail-free 1I/′Oumuamua), plus 8 artificial spacecraft rendered as bespoke multi-part 3D WebGL meshes in close-up (ISS truss/modules, Hubble barrel, JWST gold hex mirror & sunshield, Voyager 1/2 magnetometer boom & dish, Cassini/Huygens Saturn orbiter, New Horizons 2015 Pluto flyby, and Parker Solar Probe carbon TPS shield with glowing perihelion heat).',
          },
          {
            term: '7-Section Scientific Object Information Centre (Object Info ⓘ)',
            detail: 'Tap Object Info ⓘ in Telemetry — or pick Information / Mission Info / Orbital Elements from the long-press menu — to inspect 7 structured panels for any of the 47 bodies: (1) Overview & Parent/Moon Hierarchy, (2) Physical & Rotational Properties (explicitly flagging unmeasured quantities rather than guessing), (3) Conic Orbit & Live Energetics, (4) Interior Shells / Atmosphere / Rings / Spacecraft Subsystems, (5) Light-Time, Solar Flux & Orbital Clocks with Transit/Gravity bridges, (6) Discovery History & Ephemeris Limits, and (7) Offline SVG Interior & Orbital Schematics.',
          },
          {
            term: 'Cross-Category Object Comparison Lab (Compare ⇄)',
            detail: 'Tap Compare ⇄ in Telemetry — or Compare inside any Context Menu or Info Centre — to place any two stars, planets, moons, dwarfs, asteroids, comets, or spacecraft side by side. Inspect Radius/Area/Volume/Mass/Gravity/Escape/Flux ratios, Swap A ↔ B, switch Linear 1:1 Radii (with sub-pixel warnings past 80:1) vs. Log10 Size Bars, view live 3D separation, 1-way/round-trip light lag, vector closing speed & orbital clock offset Δ(dτ/dt), or Link A ↔ B in 3D.',
          },
          {
            term: 'Instant Search, Category/Favourites Filters, Hierarchy Bar & Sub-Pixel Reticles',
            detail: 'Filter all 47 bodies live by category (Planets, Moons, Dwarfs, Asteroids, Comets, Spacecraft, ★ Favourites) or type a name, parent planet, spectral class, or mission keyword (e.g. "Saturn", "67P", "JWST", "Parker") into Search — tapping a result focuses it in 3D immediately. Use the Parent ↔ Satellite Hierarchy strip above Inspect Object to step cleanly between planets and moons, pin objects with ☆ Fav (automatically backed up inside Verify → Full Workspace Backup JSON), and spot distant sub-pixel bodies cleanly via calibrated crosshair/star reticles.',
          },
          {
            term: 'Guided Cosmic Tours, Distance Calculator & What-If Sandbox Labs',
            detail: 'Tap Tours & Labs ✦ on the Quick Bar — or Distance ↔ in Telemetry / Measure Distance in the Context Menu — to launch 5 multi-stop Guided Tours (with a compact floating Prev/Next/Info Tour HUD over the 3D view), compute real-time Euclidean separations, 1-way/2-way light lag, radial closing rates & baseline flight times into Transit, or trigger 4 explicitly labeled HYPOTHETICAL Symplectic N-Body What-If experiments (Double Solar Mass, 5× Jupiter, +28% Earth Speed, 15 M_Jup Rogue Intruder) with one-tap Restore Real Solar System.',
          },
          {
            term: 'Ephemeris Validity Tiers, Standish Span & SGP4 Staleness Warnings',
            detail: 'Every body reports an honest 5-level validityStatus (validated, approximate, extrapolated, educational, unavailable). Standish planetary fits enforce 3000 BCE–3000 CE (1800–2050 CE inner band) and tag dates outside range as extrapolated. ISS and HST TLEs flag epoch age (FRESH/AGING/STALE and educational far-epoch schematic rings past >90 days) because atmospheric drag degrades LEO predictions after ~1–2 weeks; Apophis warns that its 2029 Earth encounter scatters its post-flyby orbit.',
          },
          {
            term: '1080×1920 PNG Cards & Transit / Gravity Links',
            detail: 'Send any live planet/spacecraft distance & 1-way light lag directly to Transit or orbital radius to Gravity, and export dark-mode 1080×1920 infographic cards.',
          },
        ],
      },
      {
        heading: '4. Symplectic N-Body Physics Engine, Ring Trails & Experimental Sandbox',
        items: [
          {
            term: 'Ephemeris vs. Symplectic N-Body vs. Experimental Sandbox',
            detail: 'Switch cleanly between 47-body analytical Ephemeris, live gravitational Symplectic N-Body simulation (run authoritatively inside workers/timeflow-worker.js with full constant parity and live simMirror state synchronization so main-thread fallback resumes seamlessly on error), and Hypothetical Sandbox perturbations (where static catalog Kepler ellipses are suppressed).',
          },
          {
            term: 'Yoshida-4, Velocity Verlet, Adaptive RK45 & Classical RK4 Contrast',
            detail: 'Symplectic Yoshida 4th-order (default) and Velocity Verlet preserve Hamiltonian structure cleanly over hundreds of orbits (ΔE/E0 ≲ 10⁻⁹, exact t ↔ -t reversibility); switch to Classical RK4 specifically to observe secular energy drift in contrast, or Adaptive RK45 for high-eccentricity close encounters. N-body explicitly discloses requested-vs-achieved speed throttling whenever per-frame substep caps limit high multipliers.',
          },
          {
            term: '+1PN Solar GR, Mercury Precession & Reversible Proper Time ∫(dτ−dt)',
            detail: 'Enable +1PN Solar GR to add post-Newtonian relativistic terms around the Sun — dynamically producing Mercury’s ~42.98 arcsec/century anomalous perihelion advance and integrating symmetric, time-reversible cumulative proper-time differential ∫(dτ − dt) per body right inside the N-body solver.',
          },
          {
            term: 'Circular Ring-Buffer Trails, Predicted N-Body Arcs, Auto Reset & Rogue Spawner',
            detail: 'Fixed-capacity Float64Array circular buffers (400 pts/body) track frame/mode/preset context and auto-clear on Helio ↔ SSB swaps or mutations so mixed frames never tangle. Toggle Predicted Arc to project zero-side-effect forward or reverse N-body dashed amber trajectories directly from the live gravitational state — recomputing immediately after mass/speed kicks or 15 M_Jup brown-dwarf spawns in Experimental Sandbox (tagged HYPOTHETICAL).',
          },
          {
            term: 'Tactile Tap-and-Drag Slingshot Spawner, Sculptor Sliders & 3D Gravity-Well Mesh',
            detail: 'Inside N-Body & Chaos (Experimental Sandbox), choose from 6 astrophysical templates (Asteroid, Moon-Size, Earth-Like, Super-Jupiter, Brown Dwarf, Red Dwarf 0.15 M☉), tap Place via Slingshot, and drag across the 3D sky to aim a velocity vector with live 2-body impact/bound/escape conic preview arcs before launch. Use Mass (0.1×–10×) & Speed (0.5×–1.8×) sliders, or toggle Gravity Well to render a compressed logarithmic wireframe surface Φ = −ΣGMᵢ/rᵢ (EDUCATIONAL_VISUAL).',
          },
          {
            term: 'Apophis April 2029 Flyby Deflection Lab',
            detail: 'Load the Sun + Earth + Moon + (99942) Apophis N-body preset at either its 4-day April 2029 approach window or Jump 1 Yr Early (2028) to test how firing tiny ±1 cm/s or ±1 m/s prograde delta-v kicks produces orders-of-magnitude larger Earth miss-distance changes (km) years later.',
          },
        ],
      },
      {
        heading: '5. Astronomical Events, Alignment Scanner, Resonances & Deep-Time Chaos (>5 Myr)',
        items: [
          {
            term: 'Documented Astronomical Events & Quick Mission / Eclipse Presets',
            detail: 'Filter and jump instantaneously to J2000.0, Halley 1986 & 2061, Shoemaker–Levy 9 Jupiter Impact (1994), Transit of Venus (2012), 1I/′Oumuamua (2017), Jupiter–Saturn Great Conjunction (2020), ISS TLE Window, 2024 Total Solar Eclipse, 2025 Total Lunar Eclipse (red Rayleigh umbra), 2009 Cassini Saturn Tour, 2015 New Horizons Pluto Flyby, 2024 Parker Solar Probe Sun Dive, and Apophis 2029 Earth Flyby.',
          },
          {
            term: 'Opposition, Conjunction & Quadrature Alignment Scanner',
            detail: 'Scans live geocentric solar elongations, distinguishes Inferior vs. Superior Conjunctions and Oppositions, and detects close apparent planet pairings (like the 2020-12-21 0.10° Jupiter–Saturn conjunction) with one-tap reference linking.',
          },
          {
            term: 'Orbital Resonance Explorer (4:2:1, 3:2, 5:2 & Kirkwood Gaps)',
            detail: 'Inspects period commensurabilities and live phase angles for Io:Europa:Ganymede (Laplace Φ_L = λ_Io − 3λ_Eu + 2λ_Ga), Neptune–Pluto 3:2 protection, Jupiter–Saturn 5:2 Great Inequality, and main-belt 3:1 / 5:2 / 2:1 Kirkwood gaps.',
          },
          {
            term: 'Lyapunov Chaos Horizon (>5 Myr) & Solar Evolution Coupling',
            detail: 'Deterministically extrapolating planetary longitudes past ~5 Myr violates chaotic dynamics. Timeflow couples Laskar’s Lyapunov phase-dispersion rings in 3D with canonical 1 M☉ Solar Main Sequence brightening (Gough 1981) and Red Giant / C-O White Dwarf tracks from astrophysics.js.',
          },
        ],
      },
      {
        heading: '6. Retarded Light-Time, Orbital Clocks, IndexedDB v3 Packs & Bridges',
        items: [
          {
            term: 'Coordinate State (MEASUREMENT) vs. Retarded Emit Ring (OPTICAL)',
            detail: 'Solves t_emit = t_obs − |r_target(t_emit) − r_obs|/c to sub-microsecond convergence, rendering a dashed cyan photon-emission reticle alongside Jupiter (~38 min lag, ~9.3″ shift) or Voyager 1 (~22.9 hr lag).',
          },
          {
            term: 'Orbital Proper Time (dτ/dt_TCB) & Elliptical Mars Shapiro Bridge',
            detail: 'Computes local GR + SR proper clock rates vs. Earth geoid (Mercury ~−1.19 ms/d at J2000; ~−3.1 ms/d at perihelion) and sends true 3D elliptical Earth–Mars phase angles directly into Transit’s Shapiro radio delay lab.',
          },
          {
            term: 'IndexedDB v3 Timeline Bookmarks, Custom JSON Packs & Backup',
            detail: 'Stores Timeline Bookmarks and imported custom conic/TLE ephemeris packs offline inside IndexedDB DB_VERSION = 3, included seamlessly in Full Workspace JSON Backups in Verify.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'verify',
    label: 'Verify',
    title: 'Verify, Home City & Constants',
    workspace: 'verify',
      guidePoints: [
        'Verify lets you independently check RelativMap’s live pure core/ physics engine against 56 published and analytical benchmarks across SR, GR, Strong-Field Kerr/NS/GW, Cosmology (FLRW & Horizons), Astrophysics, Timeflow Ephemeris/SGP4, N-Body/1PN GR, Resonances/Deep-Time Evolution & Retarded Light-Time/Proper-Time Clocks, and WGS84 Geodesy.',
        'Customize your Home city and personal gazetteer right here without granting location permission.',
      ],
    sections: [
      {
        heading: 'Published Experiment Benchmarks',
        items: [
          {
            term: 'Re-run Live (56 Checks + Bias Diagnostics)',
            detail: 'Recalculates GPS, ISS, JILA 1 mm, NIST 33 cm, Everest, Gravity Probe A, Eddington 1919, Mercury precession, muons, equatorial AND 38°N multi-leg Hafele–Keating flights, SR velocity addition, transverse Doppler, relativistic aberration/headlight cone, 3-phase spacecraft proper time, Kerr ISCO, Schwarzschild proper radial distance stretch, GW150914 quadrupole chirp frequency, Beloborodov NS bending, RK4 orbit convergence, Moon echo, WGS84 spin, Vincenty ellipsoidal geodesy, Somigliana polar normal gravity, FLRW Cosmology & Lensing, 6 Astrophysics checks, 10 Timeflow TF-1/TF-2 Ephemeris/SGP4 checks, 2 Timeflow TF-4 Symplectic N-Body/1PN checks, 2 Timeflow TF-5 Resonance & Faint Young Sun checks, AND 2 Timeflow TF-6 Retarded Light-Time & Mercury TCB Proper-Time checks right in your browser.',
          },
          {
            term: 'PASS / FAIL Tags',
            detail: 'Green PASS confirms the computed result agrees with the published reference within the stated numerical tolerance.',
          },
        ],
      },
      {
        heading: 'Editable Home City & Gazetteer',
        items: [
          {
            term: 'Set Home',
            detail: 'Sets your default reference city for Atlas and Gravity’s Geoid table. Ships with Jamshedpur as an editable starting anchor.',
          },
          {
            term: 'Filter, Add, Edit & Delete',
            detail: 'Filter the 30+ city and observatory list by name/region/country, or enter decimal degrees (negative = South latitude or West longitude) and elevation in meters. Items marked (Ref) are protected scientific/orbital baselines.',
          },
          {
            term: 'Export / Preview / Import JSON',
            detail: 'Save or restore your custom location list offline as a portable JSON file, or tap "Preview / Copy JSON" to copy directly inside Android APKs.',
          },
        ],
      },
      {
        heading: 'Predict-First Field Challenges',
        items: [
          {
            term: '8 Engine-Verified Intuition Tests',
            detail: 'Predict the answer first (GPS drift, Sea-Level Geoid paradox, Andromeda stroll, Terrell sphere, Eddington deflection, Proxima rocket mass ratio, Kerr ISCO, Sgr A* horizon tides) and verify against live engine formulas. Progress saves locally.',
          },
        ],
      },
      {
        heading: 'Equation Sheet & Scientific Constants',
        items: [
          {
            term: 'Interactive Equation & Numerical Reference Sheet',
            detail: 'Filter 34 fundamental RelativMap formulas (Lorentz rapidity, Doppler spectrum, Minkowski interval s², Terrell rotation, Geoid W0, Kerr ZAMO ω(r), horizon tides, Ackeret rocket mass ratios, FLRW Cosmology, AND Timeflow UTC/TAI/TT/TDB scales, Kepler Universal Stumpff orbits, J2000 Frame transforms, Standish/ELP2000 Barycentric Ephemeris, Vallado SGP4, Yoshida-4 Symplectic + 1PN GR N-Body, Laplace Resonances, Lyapunov Chaos/Gough Sun, Retarded Light-Time & Orbital Proper Time) alongside their Float64 cancellation notes.',
          },
          {
            term: 'Five Accuracy Tiers',
            detail: 'Quick reference legend for every badge used across the app, with an Open Manual button that jumps straight to the Tiers chapter.',
          },
          {
            term: 'Frozen & Searchable Constants Registry',
            detail: 'Filter read-only SI, CODATA 2022, WGS84, IAG 2015 (W0), and IAU 2015 constants live by symbol, source, or unit.',
          },
          {
            term: 'Full Workspace Backup & Self-Diagnostics',
            detail: 'Export or restore one portable JSON file containing your Home city, custom places, Saved Voyages, Field Challenge score, and active bus context — plus inspect frozen constants, Float64 safety, storage backend, native Capacitor vs Web Share export capability, and offline map readiness.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'tiers',
    label: 'Tiers',
    title: 'Accuracy Tiers & Scientific Honesty',
    workspace: null,
    guidePoints: [
      'RelativMap classifies every output under both a 5-badge Accuracy Tier and formal Scientific Levels 1–5 (Exact Math, Established Physical Model, Controlled Approximation, Numerical Simulation, Conceptual Demonstration).',
      'Tap any tier badge anywhere in the app to open its formula, variable definitions, constants used, assumptions, valid range, numerical method, error uncertainty, and citation.',
    ],
    showLiveTiers: true,
    showRepresentations: true,
    showMisconceptions: true,
    sections: [],
  }),

  Object.freeze({
    id: 'offline',
    label: 'Offline & FAQ',
    title: 'Offline, Privacy & FAQ',
    workspace: null,
    guidePoints: [
      'RelativMap runs 100% locally after first load — zero accounts, zero cloud AI APIs, zero CDNs, and zero location permissions.',
      'Check the tips below if an update looks stale or if file downloads behave differently inside an Android APK WebView.',
    ],
    sections: [
      {
        heading: 'Privacy & Architecture Guarantees',
        items: [
          {
            term: 'Zero Network Dependency',
            detail: 'Physics, geodesy, 110m map borders, 74 curated astrophysics records, 21 offline WebP planetary textures (745.5 KB; see TEXTURE_ATTRIBUTION.md), and D3/TopoJSON libraries are all self-hosted and precached by the Service Worker. Only the optional 50m map loads on demand (then caches locally).',
          },
          {
            term: 'Zero Permissions & Tracking',
            detail: 'No GPS/location API, no camera/mic requests, no analytics, and no external scripts or fonts.',
          },
          {
            term: 'Local Data Storage',
            detail: 'Custom Home city/gazetteer uses localStorage (safely falling back to the 30 built-in entries if storage gets corrupted); Saved Voyages use IndexedDB. Use Verify → Export Full Backup JSON before switching builds or clearing app storage.',
          },
        ],
      },
      {
        heading: 'Android & Mobile Tips (Realme 12x / PWA)',
        items: [
          {
            term: 'Hybrid WebGL 2/1 + Adaptive Performance Tier',
            detail: 'Atlas through Observatory run lightweight 2D Canvas and CSS transitions. TIMEFLOW uses a hardware-accelerated Hybrid WebGL 2/1 renderer + Canvas 2D HUD (with automatic Canvas 2D fallback, Performance / Balanced / High Quality switcher, LRU texture disposal, and adaptive ~30 fps LIVE 1× mobile frame throttling) to keep Android WebViews cool and responsive.',
          },
          {
            term: 'Exporting PNG Cards & JSON',
            detail: 'Browser/PWA downloads use a delayed blob release for Android Chrome reliability. Capacitor APKs built via GitHub Actions bundle native Filesystem + Share plugins so Share taps open Android’s native share sheet directly (alongside an in-app Preview / Copy JSON fallback).',
          },
          {
            term: 'Updates & Signed Release APKs',
            detail: 'In Chrome/PWA, close open tabs and reopen online once so the new Service Worker activates. For Android APKs (v6.0.0, versionCode 60000, upgrading seamlessly in place over v5.1.0–v5.9.0 versionCode 50100/50400/50500/50600/50700/50800/50900), use persistent signed release builds (app-release.apk) — never mix debug APKs and signed release APKs over the same install without exporting JSON backups first.',
          },
        ],
      },
      {
        heading: 'Quick FAQ',
        items: [
          {
            term: 'Why are Earth map borders slightly simplified?',
            detail: 'The default 110m map is tiny (106 KB raw) for instant offline boot. Tap "50m Map" in Atlas whenever you want sharper coastlines.',
          },
          {
            term: 'Why does the GPS clock error use 38.574 µs/day instead of 38.64 µs/day?',
            detail: 'Using the exact IAG 2015 rotating geoid W0 and nominal GPS orbit (r = 26,560 km) yields +38.574 µs/d, matching the real IS-GPS-200 factory offset (+38.575 µs/d) to 0.002 µs/d.',
          },
          {
            term: 'Does RelativMap need an internet AI API to explain results?',
            detail: 'No. Every calculation uses deterministic Float64 physics modules inside core/ with verified equations and built-in inline guides.',
          },
        ],
      },
    ],
  }),
]);
