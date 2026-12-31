/**
 * RelativMap User Manual content data (pure ES module, zero DOM, zero external URLs).
 * Organized into 11 browsable & searchable chapters covering all 8 workspaces,
 * controls, scientific caveats, accuracy tiers, and offline/privacy behavior.
 */

export const MANUAL_VERSION = '9.2.0';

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
            term: 'Discover Centre, Contextual (?) Help, 2D Tutorials, Glossary & Explain Result (v9.1.1–v9.2.0)',
            detail: 'Tap Discover in the top bar for guided experiments, category filters, 30 browsable offline Key Concepts/glossary terms, and offline search across controls/equations/topics. Tap any blue (?) button beside its control group (94 visible triggers covering 53/53 entries) for structurally distinct Beginner (plain language, optional collapsed math, key terms), Balanced (core equations inline), or Advanced (technical formulation & regime limits) guidance. "Walk me through it" uses explicit step targets (never guessed array indices), pauses/hides when navigating away, and re-highlights on return. Every 2D Canvas tutorial displays a Goal on step 1 and Takeaway + Explore Next links on the final step. Tap "? Explain" in control headers or Insight drawers for live provenance-tagged explanations (Active Calculation vs General Concept vs Illustrative Example) with zero hardcoded defaults. Android Back / popstate closes open dialogs before stepping back through workspace history.',
          },
          {
            term: 'What’s New in v9.2.0 — Bundled Media, Expanded Atlas, Cosmic Ladder & Missions',
            detail: 'Ships 46 verified NASA U.S. Public Domain WebP hero images (plus 21 planetary textures = 67 bundled WebPs, ~3.43 MB, lazy-cached offline via relativmap-v9.2.0-release-media) with explicit REAL PHOTO / SCIENTIFIC MOSAIC / FALSE COLOR / ILLUSTRATION badges and honest fallback schematics; expands TIMEFLOW to 49 Solar System bodies & 122 canonical celestial entries; adds Global Countries (253), Global Cities (950), adaptive 3-tier FAR/MED/CLOSE globe labels, and Jharkhand (24 districts, 256 verified towns) inside Atlas; adds the Cosmic Scale Ladder (1 m → 10²⁷ m) & Observatory Deep-Space Comparator inside Comparison Lab; and adds Spacecraft Missions, Asteroids & Comets, and a 27-milestone Discovery Timeline inside Discovery Labs.',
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
            term: 'Sticky Adaptive Viewport, Unobstructed Canvas, Presets, Replay & Optional Predict Drawer',
            detail: 'Across all 8 workspaces, visualizations stay sticky near the top backed by render/visual-engine.js unified orbit/pinch/tap gestures while parameters scroll smoothly below without locking page touch scrolling (3D Orbit stages accept full 360° touch pitch & yaw). Viewports remain unobstructed by floating callout popups: inspect live summary chips, open Layers, Insight, Compare A↔B, or Presets (name and save custom sandbox setups offline across reloads and replay Recent Experiment History), or open the optional Predict drawer to test scientific hypotheses live without mandatory locks or points.',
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
            detail: 'Tap Re-run All 85 Checks to watch all 85 published & analytical benchmarks pass right on your device.',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'atlas',
    label: 'Atlas',
    title: 'Atlas — Earth Spatial & Geodesy Instrument',
    workspace: 'atlas',
    helpId: 'atlas.workspace.overview',
    tutorialId: 'atlas.gps-clock',
    experimentId: 'exp-gps-clock-drift',
    guidePoints: [
      'Explore 4 sub-tabs: Explorer & Layers (globe, solar terminator, Light vs Fiber, GPS Drift, Height & Spin), Coordinates (DD ↔ DMS ↔ WGS84 Geocentric ↔ ECEF XYZ), Geodesy (oblate ellipsoid meridian canvas, WHY Drawers & Challenges), and Distance & Orbits (3D chord vs surface arc & 4-place matrix).',
      'Drag the globe to rotate; tap any pin OR Tap Anywhere on Earth to set Destination (B) without GPS permission, or use + / − / Home to zoom and glide back to Origin (A).',
    ],
    sections: [
      {
        heading: '1. Explorer & Spatial Layers',
        items: [
          {
            term: 'Origin (A), Destination (B) — Tap Anywhere & Swap A ↔ B',
            detail: 'Choose from 30+ built-in cities and observatories (CERN, LIGO, JILA, ALMA/EHT, Mauna Kea, Greenwich) or custom entries, tap a pin, Tap Anywhere on land or ocean to drop a custom Pin (B) with editable elevation (m), or tap Swap A ↔ B.',
          },
          {
            term: 'Global Countries (253), Global Cities (950), Adaptive Labels & Jharkhand Detail (v9.2.0)',
            detail: 'Lazy-loads offline GeoNames/mledoze/Natural Earth databases (data/atlas-countries.json, data/atlas-cities.json, data/atlas-jharkhand.json; attributed in ATLAS_DATA_ATTRIBUTION.md) keeping the 30 editable gazetteer anchors untouched. Search all 253 countries/territories (193 UN members, 194 sovereign states incl. Vatican City, neutral status notes for disputed entities), 950 global cities across 240 countries/territories (3-tier LOD: T1=170, T2=530, T3=250), and all 24 Jharkhand districts / 256 towns (with local aliases like Adityapur/Bhetia and Medininagar/Daltonganj). Both 3D Earth and 2D projections run identical FAR/MED/CLOSE adaptive collision-avoidance decluttering with highlighted search selection.',
          },
          {
            term: 'True 3D Earth (WebGL) / Globe / Equal Earth / Mercator & Tissot Shield',
            detail: 'Start inside the True 3D Earth WebGL sphere (offline power-of-two NASA Blue Marble earth.webp day relief, UTC-driven earth-clouds.webp, earth-night.webp night city lights, solar terminator, Rayleigh atmospheric limb glow, and Canvas 2D fallback) — or compare 2D Globe, Equal Earth, and Mercator projections with Tissot Shield (L5 Illustrative 5° circles) and lazy-loaded offline 50m detailed borders (241 regions). Note: visual projections are distinct from exact WGS84 geodesic computations.',
          },
          {
            term: 'Solar Terminator & Reference Circles (Equator, Tropics, Polar Circles)',
            detail: 'Toggle Political Borders (Dataset), Equator / Prime Meridian / Tropics (±23.44°) / Polar Circles (±66.56°) (Geometric), and live or UTC-stepped Day/Night Solar Terminator computed via J2000 Earth ephemeris + IAU ERA.',
          },
          {
            term: 'Light vs Fiber, GPS Drift, Height & Spin, 3D Satellites, Tier Switcher & Scientific Layers',
            detail: 'Races vacuum light (c) vs silica fiber (~0.67c) inside concentric 10 ms, 20 ms, and 30 ms Surface Isochrone Rings centered on Origin (A), inspects uncorrected GPS clock drift (11.56 km/day) with Einstein OFF/ON, adjusts Origin/Destination altitudes directly using exact inverse-square potential above 50 km with live 1-day/1-yr/100-yr clock drift bars, toggles Day Surface / Cloud Cover / Night Lights / EGM96 Geoid (n<=4 L3) / Somigliana g(phi) (L1) / 3D 11-deg Dipole Loops (L5) / Atmosphere Limb Glow (L5) overlays with opacity sliders, taps elevated 3D ISS/GPS/GEO satellites and orbital rings directly on Earth, cycles GPU Performance 2D / Balanced WebGL / High GL tiers, animates Solar UTC terminator rotation, and bridges to Velocity, Gravity, Transit, Observatory, Cosmos, and Timeflow alongside Escape Speed Bridge and Export 1080×1920 Card.',
          },
        ],
      },
      {
        heading: '2. Coordinate Instrument & Pin Intelligence',
        items: [
          {
            term: 'Decimal Degrees (DD) ↔ DMS & Height Reference Surface (MSL vs h)',
            detail: 'Enter manual latitude/longitude in Decimal Degrees or Degrees/Minutes/Seconds (DMS) and choose Orthometric MSL approximation vs WGS84 Ellipsoidal Height h (disclosing omitted offline EGM2008 undulation N up to ±106 m).',
          },
          {
            term: 'WGS84 Geodetic vs Geocentric Latitude & ECEF Cartesian (X, Y, Z)',
            detail: 'Computes geodetic φ, geocentric ψ (showing up to 11.545′ plumb deflection near 45°), curvature radii ν(φ) and ρ(φ), exact 3D ECEF coordinates, and structured site cards linked to Observatory and Gravity.',
          },
        ],
      },
      {
        heading: '3. Earth Geometry, Geodesy Lab & WHY Drawers',
        items: [
          {
            term: 'Oblate WGS84 Ellipsoid vs Mean Sphere, EGM96 Degree ≤ 4 Geoid, WHY Drawers & Challenges',
            detail: 'Interactive 48× exaggerated meridian cross-section (L5 Illustrative) illustrating Geodetic Normal vs Geocentric Radius, Somigliana gravity g(φ,h) (9.780 to 9.832 m/s²), long-wavelength NASA/NIMA EGM96 degree ≤ 4 geoid undulation estimator N(φ,λ), expandable WHY Drawers (including sea-level W0 Geoid Paradox), and 4 live Predict-First Geodesy Challenges.',
          },
        ],
      },
      {
        heading: '4. Distance & Orbits (3D Compare & Matrix)',
        items: [
          {
            term: 'WGS84 Surface Geodesic vs Spherical Haversine vs 3D ECEF Chord',
            detail: 'Compares sub-millimeter ellipsoidal Vincenty distance (forward & reverse Azimuth bearings) against spherical Haversine (~0.3–0.5% delta), exact 3D Euclidean interior chord ||r_B − r_A||, chord midpoint depth, Earth-to-Space Orbital Reference (ISS / GPS / GEO horizon footprints & clocks), Multi-Place Comparison Matrix (4 sites) with JSON export, and Terrestrial-to-Cosmic Scale Bridge.',
          },
        ],
      },
      {
        heading: 'Tips & Caveats',
        items: [
          {
            term: 'Slowed Pulse Playback & No GPS Permission',
            detail: 'Earth-crossing light takes milliseconds so pulses slow for visibility; manual coordinate entry, IndexedDB snapshots, and LocalStorage gazetteer work 100% offline with zero location permission.',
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
    helpId: 'velocity.workspace.overview',
    tutorialId: 'velocity.lorentz-vs-terrell',
    experimentId: 'exp-terrell-vs-ruler',
    guidePoints: [
      'Explore Special Relativity across 5 matte sub-tabs inside the Adaptive Sticky Viewport: Motion (Ruler-Frame vs Terrell–Penrose), Light Clock, Doppler, Spacetime, and Collisions.',
      'Use Layers to toggle MEASUREMENT Ruler-Frame vs OPTICAL Terrell–Penrose or Minkowski vs Andromeda slices, Insight for equations & WHY explanations, Compare A↔B, and Presets.',
      'Vertical page scrolling stays unlocked (pan-y) on Android charts; tap Lock Canvas Drag on Doppler or Spacetime to drag freely across the full canvas.',
    ],
    sections: [
      {
        heading: '1. Motion Lab (MEASUREMENT vs OPTICAL)',
        items: [
          {
            term: 'Ruler-Frame (MEASUREMENT) & Frame Symmetry',
            detail: 'Plots Lorentz factor γ (sampled smoothly in rapidity η so high-γ curves never stop early) and equal-time ruler contraction L = L0 / γ. Switch Lab Watches Ship ↔ Ship Watches Lab to verify contraction is symmetric — neither object is physically crushed.',
          },
          {
            term: 'Camera View (OPTICAL / Orbitable 3D Terrell–Penrose)',
            detail: 'Ray-traces equal arrival time at a finite pinhole camera (22R) across an orbitable 3D Wireframe/Doppler-Faceted Cube (drag 1-finger to orbit, pinch/wheel zoom, tap to reset), Wireframe Sphere, or City Corridor Grid with Overlay Compare: spheres stay circular, cubes rotate, straight lines curve subtly under light delay, and β visually clamps at 0.985 for legibility — strictly distinct from Lorentz ruler contraction.',
          },
          {
            term: '1D Velocity Addition Track',
            detail: 'Visual rail comparing Ship u, Probe v, dashed Galilean u + v past c, and exact Einstein w = (u + v) / (1 + uv/c²) pinned strictly inside (−c, +c), backed by cancellation-free rapidity addition.',
          },
        ],
      },
      {
        heading: '2. Light Clock Lab',
        items: [
          {
            term: 'Dual-Frame Bounce & Pythagorean Overlay',
            detail: 'Side-by-side Rest proper-time clock (2L) and Moving coordinate-time clock (2γL) with Start/Pause, Step +1 Tick, Reset, Mirror Height (1 m / 100 m / 1 Light-Sec), and Lab ↔ Ship perspective. Zero idle animation; playback slows light visually (EDUCATIONAL_VISUAL) while exact SI residuals stay < 10⁻¹¹.',
          },
        ],
      },
      {
        heading: '3. Doppler & Aberration Observatory',
        items: [
          {
            term: 'Continuous Optical Doppler Spectrum & Polar Headlight Beaming (δ³ / δ⁴)',
            detail: 'Interactive log-wavelength EM spectrum strip and draggable polar cone (1/γ) with Lock Canvas Drag. Explicitly separates source-frame emission θ_emit = 90° (blueshift λ₀/γ, aberrated forward) from observer-frame θ_obs = 90° (Transverse Redshift γ·λ₀ from pure time dilation).',
          },
        ],
      },
      {
        heading: '4. Spacetime Explorer & Andromeda Paradox',
        items: [
          {
            term: 'Minkowski Boost (x, ct), Minkowski Interval (s²), Event Pins & S′ Upright',
            detail: 'Drag Event A directly (44 px handle or Lock Canvas Drag) — projection lines intersect the true primed ct′ and x′ axes (consistent at |η| ≤ 3.0 cap). Flip boost direction (±β), switch Lab Upright ↔ S′ Upright shear view, and pin up to 3 events to spot pairwise time-order flips across SPACELIKE intervals.',
          },
          {
            term: 'Andromeda Paradox (Simultaneity)',
            detail: 'Reveals how slow walking (−10 to +10 m/s) tilts your flat "Now" slice across 2.537 Mly: strolling at ±1.4 m/s yields a 4.33-day single shift and an 8.65-day disagreement between two passersby.',
          },
        ],
      },
      {
        heading: '5. Relativistic 1+1D Collision Lab',
        items: [
          {
            term: 'Elastic vs Inelastic Sticky Mass Creation (4-Momentum)',
            detail: '4 presets (Equal Elastic, Sticky Mass ±0.8c creating ΔM = +4/3 kg, Fixed Target, Heavy vs Light) with Lab ↔ Center-of-Momentum Frame (p = 0), Play/Replay/Reset/Scrub, and Before/After Σmc² + K = E conservation bars using cancellation-free hyperbolic invariant mass.',
          },
        ],
      },
      {
        heading: 'Controls, Exports & Cross-Menu Bridges',
        items: [
          {
            term: 'Rapidity Slider, Honest Walk Readout & Bridges',
            detail: 'Sweeps η = 0 to 15 (displays 1.40 m/s for walking speed instead of 0.000000c). Exports context-aware 1080×1920 PNG cards for all 7 views, links Muon 0.994c straight into Gravity’s Cosmic-Ray Muon Lab, previews active β in Transit Twin Lab, and displays FLRW-vs-Doppler contrast banners when arriving from Cosmos or Observatory.',
          },
          {
            term: 'Sticky Viewport, Layers, Insight, Compare A↔B & Presets',
            detail: 'Keeps the active relativity diagram pinned at the top while you scroll controls below (or switch Compact / Normal / Full / Scroll). Toggle mutually exclusive Layers (Ruler-Frame MEASUREMENT vs Terrell–Penrose OPTICAL; Minkowski Boost vs Andromeda Paradox), inspect live equations and WHY drawers distinguishing θ_emit=90° blueshift from θ_obs=90° redshift, capture Compare A↔B across speeds/collisions, or load 4 curated presets.',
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
    helpId: 'gravity.ladder.controls',
    tutorialId: 'gravity.gravitational-dilation',
    experimentId: 'exp-height-clocks',
    guidePoints: [
      'Use the 7 sub-tabs inside Gravity’s Adaptive Sticky Viewport: Clock Lab, Black Hole Explorer, Hafele–Keating Flight Lab, Cosmic-Ray Muons, Lensing Bench, Eclipse 1919, and Extreme Gravity.',
      'Open Layers to toggle Flamm Slice (L5) vs Scale-Shadow, overlay -GM/r² radial gravity/bending vectors (with opacity), or hide/show GR vs Newtonian curves; check Insight for WHY explanations.',
      'Sliders update in place cleanly and non-draggable canvases stay vertical-scroll friendly (pan-y) on Android; tap "Lock Canvas Drag" where offered to drag across the entire plot.',
    ],
    sections: [
      {
        heading: '1. Gravity Clock Lab & Geoid Paradox',
        items: [
          {
            term: 'Dual-Clock Simulation & Scenario Switcher',
            detail: 'Compare Reference vs Probe dials side-by-side with exact accumulated Δτ across Earth (W₀), any imported Active Body (40 Timeflow planets/moons/spacecraft with dynamic altitude slider), Neutron Star (1.4 M☉), or 10 M☉ Black Hole. Zero idle ticking — press Start Clocks and choose a rate multiplier (1 s/s to 100 yr/s).',
          },
          {
            term: 'Log Altitude Slider, Orbit vs Static & Equations',
            detail: 'Sweeps from 1 mm (JILA) and 33 cm (NIST) up through Burj Khalifa, Everest, Jet (10 km), ISS (408 km), GP-A (10,224 km), GPS (20,189 km), GEO (35,793 km), and dynamically wider for Moon handoffs. Circular Orbit highlights only at ≥100 km; expand Equations to check coordinate frame & assumptions.',
          },
          {
            term: 'Sea-Level Geoid Paradox (W0)',
            detail: 'Compares Equator, your Home city, London, and North Pole: spin speeds differ wildly yet clocks agree to 0.000 ns/d on the IAG 2015 rotating geoid.',
          },
        ],
      },
      {
        heading: '2. Spacetime (Black Hole Explorer)',
        items: [
          {
            term: '3D Flamm Curvature Well (L5), 2D Flamm Slice, Scale-Shadow Overlay & Probe Drag',
            detail: 'Toggle 3D Well (L5) ↔ 2D Radial Slice to orbit and pinch-zoom the revolved 3D Flamm paraboloid embedding with horizon/photon/shadow/ISCO rings, optional 3D -GM/r² radial vectors, and interactive dτ/dt∞ probe readout (explicitly disclosed as t=const embedding geometry, NEVER a funnel pulling matter), or drag the teal observer probe directly on 2D Slice / Scale-Shadow (44 px handle zone). Flamm displays a clear static-only note whenever Kerr spin χ > 0.',
          },
          {
            term: '6 Compact Objects, Custom BH (0.5–10¹¹ M☉) & External Stars',
            detail: 'Explore Earth, Sun, White Dwarf, Neutron Star, Sgr A*, M87*, Custom BH (unclipped up to 10¹¹ M☉ including TON 618 at 4×10¹⁰ M☉), and Observatory handoffs (Cygnus X-1 preserves spin 0.99; Sirius B stays a solid compact star, never turned into a black hole).',
          },
          {
            term: 'Proper Radial Distance Δℓ vs Coordinate Δr',
            detail: 'Evaluates the exact static Schwarzschild proper spatial integral Δℓ = ∫ dr/√(1−r_s/r) from horizon r_s out to observer radius r, showing curved spatial stretching (e.g. 2.296× between r_s and 2 r_s) without Float64 cancellation.',
          },
          {
            term: 'Kerr Spin χ, ZAMO Frame Drag & 2 m Tidal Gauge',
            detail: 'Slide Kerr spin χ from 0 up to 0.998 to inspect outer horizon r_+, prograde photon ring, ISCO, and optional user-triggered ZAMO swirl playback on Scale-Shadow; compare the 2 m astronaut tidal meter directly against the 10 g threshold (shows where a stellar BH spaghettifies outside r_s vs gentle supermassive horizons).',
          },
        ],
      },
      {
        heading: '3. Hafele–Keating (Relativity Flight Lab)',
        items: [
          {
            term: 'N-Pole Latitude Inset, Route Scrub & Play Lap',
            detail: 'Top-down North-Pole schematic compares Earth spin ωE against flight direction along the cos(φ) latitude ring. Drag the 0–100% route scrub slider or tap Play Lap to track live cumulative GR/SR/Net nanoseconds (multi-leg report cached outside single-lap edits).',
          },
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
        heading: '4. Atmospheric Muons (Cosmic-Ray Cohort Lab)',
        items: [
          {
            term: 'Deterministic Cohort, τ₀ Slider & Dual Frames',
            detail: 'Tap Drop Cohort to watch N=100 or N=500 stratified-quantile muons descend (matches exp(−h/meanRange) within ±1/N). Toggle Earth Frame (dilated γτ₀) vs Muon Frame (contracted h/γ) for identical survivors, tune proper lifetime τ₀ (0.5–10.0 μs), and read honest <0.01% classical hairlines (no fake 1% inflation on Everest).',
          },
        ],
      },
      {
        heading: '5. Weak-Field Lensing Bench',
        items: [
          {
            term: 'Pointer-Safe Drag, Lens Mass Multiplier & Physical Ring Scale (θE)',
            detail: 'Multi-touch-safe (pointerId-tracked) drag halo with rAF-coalesced adaptive grid lets you align background stars behind the lens mass. Slide Lens Mass Multiplier (0.25×–4.00×) to watch θE scale as √M, or bridge directly from Cosmos FLRW presets (live zL/zS preserved).',
          },
        ],
      },
      {
        heading: '6. Eclipse 1919 Test (Einstein vs Newton)',
        items: [
          {
            term: 'Draggable Probe Star, Magnification & Historical Limits',
            detail: 'Drag the amber probe star (or slide b/R☉ from 1.02 to 3.50) to see 1/b falloff while GR stays 2× Newton. Slide magnification from 1× True Scale (shift < 1 px, invisible to the naked eye!) to 1000×; read Dyson/Eddington/Davidson (1919) Sobral 4″ & Príncipe uncertainties alongside modern VLBI/Gaia (<0.01%).',
          },
        ],
      },
      {
        heading: '7. Extreme Gravity (Orbits, NS Bending & GW Wave)',
        items: [
          {
            term: 'Tri-Mode Canvas, RK4 Cache & Phase Scrub',
            detail: 'Switch one Canvas 2D stage between RK4 Orbit Precession (cached across scrub/mode changes with energy drift |ΔE| check), Beloborodov (2002) Neutron Star Sky Bending (interactive r_s/R compactness 0.05–0.48), and the GW Binary Quadrupole Waveform.',
          },
          {
            term: 'Beloborodov (2002) Neutron Star',
            detail: 'Curved photon rays illustrate why ~85.2% of a 1.4 M☉, 10 km neutron star surface (ψ_max = 134.8°) is visible from a single side instead of flat-space 50%.',
          },
          {
            term: 'Gravitational-Wave Binary Quadrupole Lab & Wide Log Sliders',
            detail: 'Explore GW150914, GW170817, and Hulse–Taylor (230,000 r_s, 6.4 kpc unclipped via automatic Wide Log separation & log10 distance sliders). Waveform playback explicitly uses leading-order Peters–Mathews circular quadrupole math — NOT a numerical-relativity merger simulation.',
          },
        ],
      },
      {
        heading: '8. Adaptive Viewport, Field Vectors & Compare A↔B',
        items: [
          {
            term: 'Pinned Viewport, Radial -GM/r² Vectors, Insight WHY & Presets',
            detail: 'Keeps the active Gravity diagram visible while scrolling sliders below. Use Layers to swap Flamm Spatial Slice (t=const L5 geometry — NOT a gravity funnel) vs Scale-Shadow, toggle -GM/r² / thin-lens radial vector fields with adjustable opacity, compare GR rosette / 1.7512" deflection vs Newtonian curves, inspect Insight assumptions & WHY drawers, capture Compare A↔B metrics, or launch 4 presets (GPS +38.6 µs/d, Kerr Sgr A*, Eddington Limb, RK4 Rosette).',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'transit',
    label: 'Transit',
    title: 'Transit — Voyages, Twin Lab, Pings & Challenges',
    workspace: 'transit',
    helpId: 'transit.voyages.lab',
    tutorialId: 'transit.brachistochrone-twins',
    experimentId: 'exp-shapiro-moon-echo',
    guidePoints: [
      'Explore 4 sub-tabs inside the Sticky Adaptive Viewport (automatically hidden on Saved Runs): Voyages (Dual-Frame Track vs β & γ Profile, Earth t / Ship τ axis toggle, and 4 Predict-First Spaceflight Challenges), Twin Lab (Instant Kink vs Finite Rindler Turnaround with asymmetric β_out / β_in & annual Bondi Doppler ping tally), Shapiro / Ping (solar delay & live Moon echo), and Saved Runs (full offline IndexedDB restore).',
      'Use the floating toolbar to switch Layers, open Insight WHY/equations (disclosing flat Minkowski SR domain), Compare A↔B journeys side by side, load 4 Presets (Proxima 1g, Proxima 0.90c, Rindler Twin, Mars Shapiro), or export 1080×1920 vertical PNG cards.',
    ],
    sections: [
      {
        heading: '1. Voyages (Brachistochrone Mission Board & Spaceflight Simulator)',
        items: [
          {
            term: 'Dual-Frame Track, 3D Flight Corridor & β & γ Profile Canvas',
            detail: 'Inspect Earth coordinate distance vs Lorentz-contracted Ship axis alongside synchronized Earth t and Ship τ clocks, scrub directly on Track/Profile canvas or slider, press Play/Pause playback, or switch to the orbitable 3D Flight Corridor (showing Lorentz-contracted rings and aberration streaks while explicitly keeping VISUAL CAMERA ≠ SPACECRAFT PROPULSION and VISUAL PLAYBACK ≠ PHYSICAL SPEED with 0 physics evals per scrub or frame).',
          },
          {
            term: 'Flip-and-Burn, 3-Phase Accel/Coast/Brake, Custom Cruise (0.05c–0.999c) & Ackeret Propulsion Ratios',
            detail: 'Select any of 10 cosmic targets (Moon → Andromeda Galaxy) plus 5 hypothetical drive presets, tune proper acceleration from 0.01g–10g or Steady Constant Cruise across 0.05c–0.999c (cancellation-safe acoshOnePlus kinematics), and inspect exponential Ackeret fuel-to-payload mass ratios M0/Mf = exp(Δη / β_exhaust) and 3-Phase leg timelines.',
          },
          {
            term: 'Predict-First Spaceflight Challenges & FLAT SR LIMIT',
            detail: 'Solve 4 live Predict-First Spaceflight Challenges inside Voyages before revealing physics answers. Missions ≥ 1 Mly (Andromeda) trigger a mandatory FLAT SR LIMIT honesty banner disclosing neglected cosmic expansion, gravitational lensing, dust erosion, and tank mass.',
          },
          {
            term: 'Save Snapshot, Export & Share Card',
            detail: 'Save full Voyage configurations locally into IndexedDB, download a context-aware 1080×1920 PNG summary card across all 4 Transit tabs with accuracy checks and energy sanity check, or tap "Share / Preview" inside Android APKs.',
          },
          {
            term: 'Sticky Adaptive Viewport, Layers, Insight WHY & Compare A↔B',
            detail: 'Keeps Voyages, Twin Lab, and Shapiro/Ping pinned above scrollable mission controls (hiding automatically on Saved Runs). Use Layers to swap Dual-Frame Track vs β & γ Profile, Earth t vs Ship τ axis, and Finite Rindler Turnaround; open Insight WHY/equations (disclosing flat Minkowski SR regime limits); capture Compare A↔B runs; or launch 4 presets (Proxima 1g, Proxima 0.90c, Rindler Twin, Mars Shapiro).',
          },
        ],
      },
      {
        heading: '2. Twin Lab (Minkowski Spacetime & Rindler Turnaround)',
        items: [
          {
            term: 'Instant Kink vs Finite Rindler Turn & Asymmetric β_out / β_in',
            detail: 'Switch between Instant Kink and Finite Rindler Turn (1–500 g with automatic brachistochrone clamp), uncheck Symmetric β_in = β_out to vary outbound and inbound speeds independently, scrub or drag the Minkowski canvas directly (0 profile evals per scrub), or tap Animate Trip to observe the Earth-Now simultaneity sweep (β_out + β_in) D / c.',
          },
          {
            term: '45° Light Pings & Annual Bondi Doppler Tally',
            detail: 'Teal dashed diagonals trace annual Bondi k-calculus light pulses emitted by Earth: the live tally verifies outbound redshifted pings + inbound blueshifted pings conserve 100% of Earth coordinate years at reunion.',
          },
        ],
      },
      {
        heading: '3. Shapiro / Ping',
        items: [
          {
            term: 'Mars Conjunction (Shapiro Delay)',
            detail: 'Slide Earth–Sun–Mars angle toward 175°–179.5° to see extra GR round-trip light delay (~215–240 µs) or solar-limb blackout when rays hit the Sun, plus Timeflow elliptical conjunction handoffs.',
          },
          {
            term: 'Moon Real-Time Ping (2.56 s), Solar Radio Lag & Card Export',
            detail: 'Tap Send Ping to watch a live 1:1 real-time Moon echo (2.564 s), OR switch to Solar Radio Lag (DSN) to explore command-to-reply waits out to Mars, Jupiter, Neptune, and Voyager-scale 165 AU (~45.7 hr RT), with 1080×1920 PNG card export.',
          },
        ],
      },
      {
        heading: '4. Saved Runs (IndexedDB Offline Store)',
        items: [
          {
            term: 'Full State Load / Delete',
            detail: 'Tap Load on any saved voyage to restore its complete configuration (target, trajectory mode, acceleration, coast β, custom Cruise β, and exhaust drive) directly into Voyages, or Delete to clear it.',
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
    helpId: 'cosmos.model.redshift',
    tutorialId: 'cosmos.expansion-horizons',
    experimentId: 'exp-cosmic-expansion-da',
    guidePoints: [
      'Explore how FLRW spacetime expands between galaxies inside the Sticky Adaptive Viewport: choose a cosmology parameter set (Planck 2018, SH0ES 2022, Einstein–de Sitter, Milne, de Sitter) and slide redshift z (0–20 standard or 0–1100 extended CMB mode, plus z = 0 Today pill).',
      'Use Layers to toggle Horizon boundaries (D_ph, D_eh, R_H) or switch Timeline between Scale Factor a(t), Real 13-Galaxy Wedge, and explicitly procedural Cosmic Web (L5 schematic — never survey data), inspect Insight Friedmann equations/WHY, Compare A↔B models, or load 4 Presets (SH0ES Hubble Tension, D_A Turnaround, Recombination CMB, Future Event Horizon). Cosmological v_rec > c never breaks c locally!',
    ],
    sections: [
      {
        heading: '1. Expansion & Comoving Grid',
        items: [
          {
            term: 'Animate 3D Comoving Lattice & Null-Geodesic Photon Flight',
            detail: 'Orbit and pinch-zoom the 3D comoving cubic spacetime lattice as it stretches from emission scale factor a_emit = 1/(1+z) to today a = 1 (without interfering with 2D Distances/Horizons horizontal scrubbing) while a photon tracks the exact FLRW null geodesic χ(t) with zero G7-K15 quadratures per animation frame, a disclosed visual clamp above z ≈ 4.55 (a_min ≥ 0.18), and an Ω_r/Ω_m/Ω_Λ/Ω_k budget strip.',
          },
          {
            term: 'Planck 2018 vs SH0ES 2022 (Hubble Tension)',
            detail: 'Switch between Planck CMB flat ΛCDM (H0 = 67.36 ± 0.54 km/s/Mpc) and SH0ES 2022 local ladder (H0 = 73.04 ± 1.04 km/s/Mpc) to inspect how the ~8.4% tension shifts cosmic age (~13.8 vs 12.7 Gyr) and distances.',
          },
          {
            term: 'Hubble Rate H(z), q(z), T_CMB(z) & 1080×1920 Card Exports',
            detail: 'Inspect exact Friedmann H(z), deceleration parameter q(z), blackbody temperature T(z) = 2.72548·(1+z) K, and export context-aware 1080×1920 vertical PNG cards for all 5 sub-tabs.',
          },
        ],
      },
      {
        heading: '2. Cosmological Distance Calculator & Redshift Comparator',
        items: [
          {
            term: 'Interactive D(z) Plot, D_A Peak Pin & 0–1100 (log) Range',
            detail: 'Tap or drag horizontally on the D(z) chart (≤10 px scroll slop guard) to scrub redshift z across Auto (0–6), 0–20, or 0–1100 (log). Adaptive G7-K15 FLRW integrals pin the D_A turnaround peak near z ≈ 1.59 (5.85 Gly in Planck 2018) while D_L = (1+z)² D_A always obeys Etherington’s reciprocity theorem.',
          },
          {
            term: 'Cosmological vs Doppler vs Gravitational Redshift & EM Wavelength Strip',
            detail: 'Pick Ly-α, H-β, 532 nm, or H-α to see the continuous EM Wavelength Strip shift rest λ₀ → observed λ_obs via FLRW metric expansion (1+z) and photon energy loss E/E₀ — explicitly distinct from flat-SR Doppler β_naive or static Schwarzschild r/r_s.',
          },
        ],
      },
      {
        heading: '3. Observable Horizons & Light Cone',
        items: [
          {
            term: 'Particle Horizon, Event Horizon & Hubble Sphere (Never Confuse!)',
            detail: 'Plots our Past Light-Cone teardrop with independent toggles for Particle Horizon (past causal boundary ~46.1 Gly), Event Horizon (future causal limit ~16.7 Gly in Planck ΛCDM, or Unbounded ∞ without accelerated expansion), and Hubble Sphere R_H = c/H(t) (v_rec = c threshold, NOT a horizon!).',
          },
          {
            term: 'Light-Cone Epoch Scrubber, Trace Photon & D_emit vs D_now',
            detail: 'Scrub scale factor a = 0.04–1.40 (or tap/drag horizontally; press ▶ Trace Photon with prefers-reduced-motion support) to watch superluminal v_rec > c light emitted outside R_H still reach us, comparing emission proper distance D_emit against present D_now = D_C.',
          },
        ],
      },
      {
        heading: '4. Cosmic Evolution Timeline & Honest Cosmic Structure Scope',
        items: [
          {
            term: 'Epoch Playback & Stacked Ω(a) Composition Chart',
            detail: 'Use Play / Pause / Step / Reset to traverse BBN → Recombination (CMB) → First Stars → Solar System → Future alongside the stacked Ω_r/Ω_m/Ω_Λ/Ω_k(a) evolution chart marking z_eq(m-r), z_acc ≈ 0.631, and z_eq(m-Λ) with [OBSERVATIONAL] vs. [MODEL-DEPENDENT] vs. [THEORETICAL-EXTRAPOLATION] tags.',
          },
          {
            term: 'Real 13-Galaxy Redshift Wedge vs. L5 Filament Schematic',
            detail: 'Toggle between a(t), the Real 13-Galaxy Redshift Wedge (data/observatory-catalog.json only; Local Group blueshifts highlighted), and an explicitly watermarked L5 EDUCATIONAL_VISUAL — Procedural schematic (NOT SDSS/DESI) illustrating expansion.',
          },
        ],
      },
      {
        heading: '5. Custom FLRW Comparison, Challenges & Cross-Workspace Bridges',
        items: [
          {
            term: 'Custom H0, Ωm, ΩΛ, w0, Overlay Metrics, Friedmann Equation & Big Rip',
            detail: 'Jump with quick-diff chips (Planck vs SH0ES, Planck vs EdS, Open vs Closed, Phantom w = −1.3), switch overlay metrics (D_C, D_A, D_L, H(z), a(t)), expand the live substituted Friedmann equation, and inspect analytical Big Rip t_rip when w₀ < −1. Turnaround/bounce states (H² ≤ 0) halt safely.',
          },
          {
            term: '4 Predict-First Cosmology Challenges',
            detail: 'Test intuition on D_A turnaround, acceleration onset z_acc, unbounded horizons, and Hubble-tension cosmic age with live proofs computed directly from cosmology.js.',
          },
          {
            term: 'Velocity, Gravity (Hogg 1999 Lensing), Transit, Observatory & Atlas Bridges',
            detail: 'Exchange typed cosmosIntent handoffs with Observatory, Gravity (curved/expanding FLRW lensing D_A(zL, zS)), Velocity (β_naive contrast), Transit (Andromeda 1g vs Event Horizon), and Atlas.',
          },
          {
            term: 'Sticky Adaptive Viewport, Layers, Insight WHY & Compare A↔B',
            detail: 'Keeps Expansion, D(z), Horizons, and Timeline pinned while scrolling FLRW parameters below. Use Layers to toggle Particle Horizon, Event Horizon, and Hubble Sphere or swap Timeline views cleanly between Scale Factor a(t), Real 13-Galaxy Wedge, and explicitly procedural Cosmic Web L5 (never survey data); open Insight Friedmann equations/WHY; capture Compare A↔B cosmologies; or load 4 presets (SH0ES Hubble Tension, D_A Turnaround, Recombination CMB, Future Event Horizon).',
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
    helpId: 'observatory.stars.hr',
    tutorialId: 'observatory.hr-parallax',
    experimentId: 'exp-exoplanet-transit',
    guidePoints: [
      'Explore 26 benchmark stars across either a tappable Hertzsprung–Russell diagram or an interactive ICRS J2000 Celestial Sphere (Gaia DR3 / Hipparcos RA/Dec, 23.4° ecliptic, Star A↔B angular separation), plus 19 exoplanets (NASA Archive), 13 galaxies/quasars spanning Milky Way to z=14.32, 11 compact/black-hole extremes, and 5 multi-messenger events.',
      'Keeps the active plot pinned in the Sticky Adaptive Viewport while scrolling filters below: toggle Layers (HR vs Celestial Sphere, Sky Grid, ZAMS Tracks, Illustrative Accretion L5), read Insight WHY/equations, capture Compare A↔B properties, or launch 4 Presets (Betelgeuse vs Rigel, 20 M☉ SN, TRAPPIST-1 e, M87* Kerr).',
    ],
    sections: [
      {
        heading: '1. Stellar Observatory, Tappable HR Diagram & Challenges',
        items: [
          {
            term: 'Search, Filters, Tap A/B & Log Radius Bars',
            detail: 'Filter by Main Sequence, Giants, Supergiants, or White Dwarfs; search by name/spectral class/catalog ID; toggle Tap: Star A/B to pick dots directly on the HR diagram; and compare log-scaled radius bars against the Sun.',
          },
          {
            term: 'Stefan–Boltzmann Discrepancies & Clickable Quality Badges',
            detail: 'Inspect Stefan–Boltzmann L = 4πR²σT⁴, Wien peak, log g, and distance modulus (m − M) with Gaia 1σ distance uncertainty propagation (±σ_μ). Where catalog values diverge (e.g., Sirius B 0.056 vs 0.023 L☉), Observatory discloses the offset transparently instead of altering cited data. Tap any quality badge to inspect citations.',
          },
          {
            term: 'Quick Observatory Discovery Challenges (Predict-First)',
            detail: 'Expand the collapsible 4-prompt card to test predictions against live catalog stars, uniform-disc transit depth, HST diffraction limit, and gr.js horizon tides.',
          },
        ],
      },
      {
        heading: '2. Stellar Evolution Pathway Simulator',
        items: [
          {
            term: 'Mass Branching (0.04–50 M☉) & Lifecycle Playback',
            detail: 'Scrub initial mass across Brown Dwarfs (<0.08 M☉), Red Dwarfs (<0.5 M☉), Planetary Nebula + White Dwarfs (0.5–8 M☉), Core-Collapse Neutron Stars (8–20 M☉), and Black Holes (>20 M☉). Use Play/Pause/Step/Reset/Scrub with the inset HR trajectory and log-scaled star globe (L5 Educational simulation; auto-pauses when hidden).',
          },
        ],
      },
      {
        heading: '3. Exoplanet Exploration Laboratory & Detection Lab',
        items: [
          {
            term: 'Search, Kepler Orbit Playback & Pulsar Guard',
            detail: 'Search and filter confirmed worlds (TRAPPIST-1, Kepler-186, Proxima b, 51 Peg b) by size, period, and discovery method; play Kepler-rate orbits and tap planet dots directly. Non-blackbody pulsar timing hosts (PSR B1257+12 c) explicitly display N/A — Pulsar instead of fake equilibrium temperatures.',
          },
          {
            term: 'Transit Light-Curve (ΔF/F) & Radial Velocity Wobble (K)',
            detail: 'Switch between exact uniform-disc transit overlap (no fake limb darkening; adjustable impact parameter b) and Keplerian Doppler wobble (adjustable inclination i down to 0° face-on). RV-only worlds show Transit N/A; transit-only worlds without mass show RV N/A.',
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
            term: 'Tappable Galaxies, Class Schematics & Moon 31′ Scale',
            detail: 'Filter 13 galaxies and quasars by morphology (Spiral, Elliptical, Lenticular, Irregular, Dwarf, Quasar) or tap dots directly on the D_L vs Size plot. Silhouettes show canonical Hubble class schematics (NOT individual photos), alongside Full Moon (31′) sky comparison. Local Group neighbors (M31 z=−0.0010, M33 z=−0.0006) are flagged as gravitational infall rather than Hubble flow.',
          },
          {
            term: 'Continuous Aperture Simulator (1.22λ/D), Etherington Toggle & Cosmos FLRW Bridge',
            detail: 'Use Eye (7 mm) to EHT (10,000 km) presets or the continuous log aperture slider across Optical/UV/IR/Sub-mm bands. Toggle Etherington D_L = (1+z)² D_A duality to see the exact magnitude underestimate if ignored at high z.',
          },
        ],
      },
      {
        heading: '5. Extreme Cosmic Objects & Multi-Messenger Astronomy',
        items: [
          {
            term: 'Compact Scale Strip, Accretion Glow & gr.js Coupling',
            detail: 'Compare Stellar BHs (Cygnus X-1, GW150914), IMBH, SMBHs (Sgr A*, M87*, TON 618), Pulsars, Magnetars (SGR 1806-20), and White Dwarf Sirius B. Includes the r_s/R scale strip (Sirius B vs Crab Pulsar vs Sgr A*), an optional illustrative accretion glow (NOT GRMHD), and direct links to Gravity Spacetime.',
          },
          {
            term: 'Tappable 8-Channel Multi-Messenger Matrix & Timeline',
            detail: 'Tap canvas tiles or pills for GW170817 (+1.7 s gamma delay), SN 1987A, TXS 0506+056, GW150914, and Crab — showing explicit reasons for every non-detection, an arrival-delay timeline strip, and exact E = hν = hc/λ photon conversion.',
          },
        ],
      },
      {
        heading: '6. Astronomical Data Packs & Cross-Workspace Bridges (6-Tab PNG Cards)',
        items: [
          {
            term: 'Bundled Manifests, Schema Preview & Active-Tab Rendering',
            detail: 'Inspect all 4 bundled catalog manifests (real record counts, license fallback, attribution), preview accepted offline JSON pack schemas, import/export custom packs in IndexedDB v2, or copy ADQL/TAP templates. Only the active sub-tab renders on switch.',
          },
          {
            term: 'Cross-Workspace Bridges & Universal 1080×1920 PNG Cards',
            detail: 'Every science sub-tab exports a dedicated 1080×1920 PNG card. Observatory integrates internal cross-links (Stars ↔ Evolution / Exoplanets / Extremes ↔ Multi-Messenger) plus handoff bridges with Timeflow, Gravity, Velocity, Cosmos, Transit, and Verify Backup.',
          },
          {
            term: 'Sticky Adaptive Viewport, 3D ICRS Celestial Sphere & Parallax Depth',
            detail: 'Pins the active sky/HR/evolution/exoplanet/galaxy/compact/multi-messenger plot above filters. Toggle 3D Sky Sphere (or open Layers) to orbit and pinch-zoom the transparent 3D ICRS J2000 Celestial Sphere (Gaia DR3 / HIP2 RA/Dec coordinates, constellation asterisms, 23.4° ecliptic schematic, and great-circle Star A↔B angular separation), optionally enable 3D Parallax (pc) to spread stars logarithmically from the Sun by Gaia/HIP2 distance, toggle ZAMS Tracks or Accretion L5, read Insight WHY/equations, capture Compare A↔B metrics, or launch 4 presets.',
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
    helpId: 'timeflow.viewport.nav',
    tutorialId: 'timeflow.observatory-intro',
    experimentId: 'exp-timeflow-laplace-moons',
    guidePoints: [
      'TIMEFLOW plots 40 real Solar System bodies, moons & spacecraft in Float64-shifted 3D inside the Sticky Adaptive Viewport (Ephemeris, Symplectic N-Body + 1PN GR, and Hypothetical Sandbox modes) using Standish ephemerides, Meeus/ELP2000 & JPL SSD terms, Universal conics, and Vallado SGP4.',
      'Use the floating toolbar above controls to toggle Layers (Heliocentric vs SSB barycenter, Orbits, Trails, Labels, Light Beam, Retarded OPTICAL t−r/c, Constellations, Isolate Orbit), inspect Insight dynamics/WHY, Compare A↔B bodies/epochs, or load 4 Presets — synced cleanly with UTC→TAI→TT→TDB playback and 5 Scale Modes.',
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
        heading: '2. 3D Space Controls & Five Viewing Scale Modes',
        items: [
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
            term: 'True 1:1, Enhanced, Log Radial, Local Focus, Schematic & Apsis Reticles (q / Q)',
            detail: 'True 1:1 uses calibrated quadrant sub-pixel reticles to show true emptiness without oversized disks; Enhanced keeps 1:1 AU distances; Log Radial preserves 3D angles while compressing AU ratios; Local Focus centers km/Earth-Moon scales in Float64; Schematic shows phase order. Eccentric Kepler orbits add Perihelion (q) and Aphelion (Q) diamond nodes (toggleable via Apsis Markers layer), while a dynamic Scale Honesty strip warns when Enhanced/Schematic scaling exaggerates planetary radii.',
          },
          {
            term: 'Priority-Sorted Label Collision Culling, Isolate Orbit & Collapsible Mobile Drawers',
            detail: 'Visible text labels pass through a priority-sorted 2D bounding-box collision filter reserving the top-left HUD badge strip so dense clusters never stack unreadable text. Toggle Isolate Orbit to show only the selected body (plus its host planet/moons), and use Fold Panels or section headers (Controls, Telemetry, Catalog & Lab) to collapse drawers cleanly on mobile screens without interrupting live rendering.',
          },
          {
            term: 'Hybrid WebGL 2/1 + 2D HUD, Dual LOD, Two-Pass Depth & Extended 3D Structures',
            detail: 'Renders depth-lit 3D UV spheres and double-sided translucent rings in WebGL 2/1 beneath a transparent Canvas 2D overlay (recovering cleanly onto Canvas 2D fallback whenever WebGL is unsupported or fires webglcontextlost) with adaptive ~30 fps LIVE 1× battery throttling. Uses camera-independent physical heliocentric sunlight (no artificial shadow when orbiting between Earth and the Sun), clip-space ring projection & two-pass local depth splitting so Saturn’s rings stay sharp at close range, close-up sphere mesh LOD upgrades, triaxial asteroids, comet coma + anti-sunward ion/dust tails, and 3D spacecraft meshes.',
          },
          {
            term: 'Hybrid Planetary Texture System (21 Offline WebP Maps) & Resolution Disclosure',
            detail: 'Loads 21 documented, strictly power-of-two WebP planetary, cloud, and ring textures (745.5 KB total; credited in TEXTURE_ATTRIBUTION.md) lazily via render/texture-manager.js with LRU GPU disposal, anisotropic filtering, WebP codec checks, and automatic procedural shader fallback. When zoomed past native mosaic resolution, Telemetry explicitly discloses interpolated pixel limits rather than inventing fake surface features.',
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
            term: 'Natural Bodies vs. Artificial Spacecraft (49-Body Library)',
            detail: 'Inspect 8 planets, 12 moons (Earth Moon, Mars Phobos/Deimos, Galilean Laplace 1:2:4 moons, Saturn Enceladus/Rhea/Titan/Iapetus, & retrograde Triton), 5 dwarfs, 8 asteroids/NEAs (incl. Ryugu & Psyche), 5 comets/interstellar objects (Halley, 67P, Hale-Bopp, NEOWISE, 1I/′Oumuamua), plus 10 tagged spacecraft icons (ISS/HST via Vallado SGP4, JWST L2 approx, Voyager 1 & 2, New Horizons, Parker Solar Probe, Juno, plus retired Cassini & completed Artemis I).',
          },
          {
            term: 'Free-Flight Camera, Mobile Virtual Joystick & Desktop Controls',
            detail: 'Switch cleanly among Orbit, Follow, Focus, and Free Flight from the Quick Bar or Exploration Control strip with zero position or orientation jump. In Free Flight, planets continue moving around a stationary camera (and the camera moves freely while simulation time is paused). Mobile: use the bottom-left MOVE virtual joystick, Up/Dn/Stop buttons, and drag open sky to look (pinch moves forward/back). Desktop: WASD move, E/Q (or R/F) up/down, Arrows look, Shift boost, Space stop, X toggle Free Flight. Camera speed is a visual navigation aid — never spacecraft propulsion physics.',
          },
          {
            term: 'Continuous Interplanetary Travel & Navigation HUD',
            detail: 'Select any destination in the Exploration Travel dropdown, Context Menu (Travel To), Moon Explorer, or Telemetry bar to fly continuously through 3D space with dynamic moving-target tracking, smooth approach deceleration, and category-adapted stand-off framing. Pause, Resume, Cancel, Retarget mid-flight, adjust cruise speed, or Return Prev view anytime. The compact HUD shows true physical distance (AU/km even in Log/Schematic modes), bearing, progress, and a clearly labeled visual navigation ETA estimate (not spacecraft flight time).',
          },
          {
            term: 'Planetary Moon System Explorer (Earth, Mars, Jupiter, Saturn & Neptune)',
            detail: 'Open the Planetary Moon System Explorer directly below Exploration Controls to browse bundled natural satellites (Earth: Moon; Mars: Phobos & Deimos via JPL SSD MAR099; Jupiter: Io/Europa/Ganymede/Callisto; Saturn: Enceladus/Rhea/Titan/Iapetus via JPL SSD SAT441; Neptune: Triton). Tap Enter [Planet] to frame the local moon system, inspect relative radius, orbital distance, period, inclination, eccentricity, and texture provenance (WebP vs Procedural), launch continuous moon-to-moon travel, isolate inclined orbits, or jump back with Return to [Parent]. Planets without bundled moons show an honest notice without fabricating missing data.',
          },
          {
            term: '7-Section Scientific Object Information Centre & Hero Gallery (Object Info ⓘ)',
            detail: 'Tap Object Info ⓘ in Telemetry — or pick Information / Mission Info / Orbital Elements from the long-press menu — to inspect 7 structured panels for any of the 49 bodies with a bundled NASA WebP hero gallery, surface/ring layer switcher, tap-to-zoom fullscreen Lightbox, color-coded spacecraft status pills, "3D view not to scale" disclosure, and Observatory cross-links: (1) Overview & Parent/Moon Hierarchy, (2) Physical & Rotational Properties (explicitly flagging unmeasured quantities rather than guessing), (3) Conic Orbit & Live Energetics, (4) Interior Shells / Atmosphere / Rings / Spacecraft Subsystems, (5) Light-Time, Solar Flux & Orbital Clocks with Transit/Gravity bridges, (6) Discovery History & Ephemeris Limits, and (7) Offline SVG Interior & Orbital Schematics.',
          },
          {
            term: 'Cosmic Scale Ladder & Object Comparison Lab (Compare ⇄)',
            detail: 'Tap Compare ⇄ in Telemetry — or Compare inside any Context Menu or Info Centre — to place any two planets, moons, dwarfs, asteroids, comets, or spacecraft side by side with bundled hero thumbnails (or honest fallback schematics), 13 curated presets, Linear 1:1 Radii, Log10 Size Bars, and the Cosmic Scale Ladder (1 m → 10²⁷ m Observable Universe) SVG, plus physical intuition cards (scale gap dex, volume fit, 100 kg weight, 2R/c light-cross, Schwarzschild r_s) and a collapsible Observatory Deep-Space & Stellar Scale Comparator.',
          },
          {
            term: 'Instant Search, Category/Favourites Filters, Hierarchy Bar & Sub-Pixel Reticles',
            detail: 'Filter all 49 bodies live by category (Planets, Moons, Dwarfs, Asteroids, Comets, Spacecraft, ★ Favourites) or type a name, parent planet, spectral class, or mission keyword (e.g. "Saturn", "Phobos", "67P", "L2") into Search — tapping a result focuses it in 3D immediately. Use the Parent ↔ Satellite Hierarchy strip above Inspect Object to step cleanly between planets and moons, pin objects with ☆ Fav (automatically backed up inside Verify → Full Workspace Backup JSON), and spot distant sub-pixel bodies cleanly via calibrated crosshair/star reticles.',
          },
          {
            term: '6-Tab Discovery Labs: Guided Cosmic Tours, Missions, Small Bodies & Timeline',
            detail: 'Tap Tours & Labs ✦ on the Quick Bar to access: (1) 5 Guided Tours with floating Prev/Next/Info Tour HUD, (2) Pairwise Distance & Light-Time Calculator with Transit bridge, (3) 4 HYPOTHETICAL N-Body What-If experiments with one-tap Restore Real Solar System, (4) Spacecraft Missions Explorer (10 probes: 8 active, 2 retired/completed historical references), (5) Asteroids & Comets Explorer (13 small bodies incl. Ryugu fallback vs Bennu NASA photo and interstellar 1I/′Oumuamua), and (6) 27-milestone Discovery Timeline (1705–2029) with pinned Jump to Epoch actions.',
          },
          {
            term: 'Ephemeris Validity Tiers, Standish Span & SGP4 Staleness Warnings',
            detail: 'Every body reports an honest 5-level validityStatus (validated, approximate, extrapolated, educational, unavailable). Standish planetary fits enforce 3000 BCE–3000 CE (1800–2050 CE inner band) and tag dates outside range as extrapolated. ISS and HST TLEs flag epoch age (FRESH/AGING/STALE and educational far-epoch schematic rings past >90 days) because atmospheric drag degrades LEO predictions after ~1–2 weeks; Apophis warns that its 2029 Earth encounter scatters its post-flyby orbit.',
          },
          {
            term: '1080×1920 PNG Cards & Transit / Gravity / Observatory Links',
            detail: 'Send any Solar System, Moon, or LEO spacecraft distance & 1-way light lag directly to Transit (across cislunar through deep-space scales), jump orbital altitudes (ISS/HST/Moon) into Gravity’s Vertical Clock Ladder or compact gravitational wells into Spacetime, open Solar Astrophysics directly in Observatory’s Stars tab, and export dark-mode 1080×1920 infographic cards.',
          },
        ],
      },
      {
        heading: '4. Symplectic N-Body Physics Engine, Ring Trails & Experimental Sandbox',
        items: [
          {
            term: 'Ephemeris vs. Symplectic N-Body vs. Experimental Sandbox',
            detail: 'Switch cleanly between 49-body analytical Ephemeris, live gravitational Symplectic N-Body simulation (run authoritatively inside workers/timeflow-worker.js with full constant parity and live simMirror state synchronization so main-thread fallback resumes seamlessly on error), and Hypothetical Sandbox perturbations (where static catalog Kepler ellipses are suppressed).',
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
        ],
      },
      {
        heading: '5. Astronomical Events, Alignment Scanner, Resonances & Deep-Time Chaos (>5 Myr)',
        items: [
          {
            term: 'Documented Astronomical Events Catalog (10)',
            detail: 'Filter and jump instantaneously to J2000.0, Halley 1986 & 2061, Shoemaker–Levy 9 Jupiter Impact (1994), Transit of Venus (2012), 1I/′Oumuamua (2017), Jupiter–Saturn Great Conjunction (2020), ISS TLE Window, 2024 Total Eclipse, and Apophis 2029 Earth Flyby.',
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
            term: 'IndexedDB v3 Timeline Bookmarks, Offline TLE/OMM Paste Packs, Surface Badge & Backup',
            detail: 'Caches repeated ephemeris epochs for mobile smoothness, displays an explicit NASA MAP vs PROCEDURAL SHADED surface badge in Inspector, lets you paste fresh 2-line NORAD TLE or CCSDS OMM JSON offline without internet access, and stores Timeline Bookmarks & Custom Packs durably in IndexedDB DB_VERSION = 3 (synced in Verify Full Workspace JSON Backups).',
          },
          {
            term: 'Sticky Adaptive Viewport, Layers, Insight WHY, Compare A↔B & Presets',
            detail: 'Pins the 3D WebGL/2D space environment across Compact, Normal, Fullscreen (synced with Fullscreen / Exit Full buttons), and Unpinned modes above Mission & Clock controls. Toggle Helio vs SSB barycenter, Orbit Paths, Trails, Light Beam, OPTICAL t−r/c Rings, Constellations, or Isolate Orbit; read dynamic Insight dynamics/WHY; compare any two epochs or bodies in Compare A↔B; or launch 4 presets (2020 Jupiter–Saturn Conjunction, Mercury 1PN GR N-Body, Earth–Moon Retarded, 2029 Apophis Flyby).',
          },
        ],
      },
    ],
  }),

  Object.freeze({
    id: 'verify',
    label: 'Verify',
    title: 'Verify, Audit, Units & Constants',
    workspace: 'verify',
    helpId: 'verify.crossmenu.audit',
    tutorialId: 'verify.precision-benchmarks',
    experimentId: 'exp-verify-benchmarks',
      guidePoints: [
        'Verify is a 5-subtab Scientific Validation Instrument mounted on the Sticky Adaptive Viewport (automatically hidden on Equations & Laws and System & Data): Cross-Menu Audit (7 live workspaces), Equations & Laws (safe AST + 5-axis SI dimensions + 7 laws + unit converter), Numerical & Models (Float64 cancellation precision vs theory + L1–L5 catalog audit), Benchmarks (85 Checks + Benchmark Residual log10 error plotter + Bias Diagnostics + Field Challenges), and System & Data (History Log, Gazetteer, Tiers, Formulas, Constants & Full Backup).',
        'Switch Layers between Audit Bars, Float64 Precision, and Benchmark Residuals (with gold tolerance bounds), inspect Insight error/assumption WHY drawers, Compare A↔B scenarios, or load 4 Presets. Consistency checks never substitute for empirical proof or on-device WebView telemetry.',
      ],
    sections: [
      {
        heading: 'Cross-Menu Live Scientific Auditor',
        items: [
          {
            term: '7-Workspace Live Scientific Audit & Status Taxonomy',
            detail: 'Audits Gravity (W0 geoid & height clock delta), Velocity (4-momentum E² − p²c²), Observatory (Stefan-Boltzmann & Sirius B discrepancy), Cosmos (Etherington reciprocity D_L = (1+z)²D_A), Transit (acoshOnePlus brachistochrone & ≥1 Mly flat-SR gate), Atlas (WGS84 Vincenty vs Bowring ECEF inverse), and TIMEFLOW (ephemeris energy & LEO SGP4 TLE epoch currency) with VERIFIED / APPROXIMATE / WARNING / FAILED / UNVERIFIED status badges, structured WHY drawers, and one-tap jump links.',
          },
          {
            term: 'Equation & 5-Axis SI Dimensional AST + SI Unit Converter + 7 Physical Laws',
            detail: 'Evaluates mathematical expressions safely (zero eval) while tracking full [L, M, T, A, K] SI dimensions across mechanical, thermal, quantum (h, hbar, k_B, sigma_sb, m_e, m_p, alpha), and astrophysical constants (catching mismatches like 10 m + 5 s and warning on unparenthesized A/B*C compounds), converts SI/astronomy units, tests 7 conservation & metric laws independently, and exports 1080×1920 verification PNG cards.',
          },
        ],
      },
      {
        heading: 'Float64 Numerical Accuracy Lab & Model Classification',
        items: [
          {
            term: 'Float64 Cancellation Plotter, Interactive Benchmark Residual Inspector & Sticky Tools',
            detail: 'Compares naive subtraction vs cancellation-safe identities (1−√(1−x), cosh(x)−1, acosh(1+x)) across 10⁻²..10⁻¹⁶ with an on-canvas Float64 probe readout, and plots 2D log10 benchmark model-vs-reference residuals with gold tolerance markers (tap any residual row to inspect exact relErr and bounds interactively; kept strictly analytical 2D without fake 3D chrome). Also provides Layers, Insight WHY drawers, Compare A↔B, and 4 reproducible Presets, while keeping Android WebView telemetry explicitly UNVERIFIED offline.',
          },
        ],
      },
      {
        heading: 'Published Experiment Benchmarks',
        items: [
          {
            term: 'Re-run Live (85 Checks + Bias Diagnostics)',
            detail: 'Recalculates GPS, ISS, JILA 1 mm, NIST 33 cm, Everest, Gravity Probe A, Eddington 1919, Mercury precession, muons, equatorial AND 38°N multi-leg Hafele–Keating flights, SR velocity addition, transverse Doppler, relativistic aberration/headlight cone, 3-phase spacecraft proper time, Kerr ISCO, Schwarzschild proper radial distance stretch, GW150914 quadrupole chirp frequency, Beloborodov NS bending, RK4 orbit convergence, Moon echo, WGS84 spin, Vincenty & EGM96 deg≤4 geodesy, Somigliana polar normal gravity, FLRW Cosmology & Lensing, 7 Astrophysics checks (including Betelgeuse d-mod error & Wien peak), 10 Timeflow TF-1/TF-2 Ephemeris/SGP4 checks, 2 Timeflow TF-4 Symplectic N-Body/1PN checks, 2 Timeflow TF-5 Resonance & Faint Young Sun checks, 2 Timeflow TF-6 Retarded Light-Time & Mercury TCB Proper-Time checks, AND 5 Verify AST/CODATA/Numerical/Law checks right in your browser.',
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
            detail: 'Filter 36 fundamental RelativMap formulas (Lorentz rapidity, Doppler spectrum, Minkowski interval s², Terrell rotation, Geoid W0, Kerr ZAMO ω(r), horizon tides, Ackeret rocket mass ratios, FLRW Cosmology, Timeflow Ephemeris/N-Body/Chaos/Proper-Time, WGS84 ECEF chord, AND 5-axis SI dimensional cancellation) alongside their Float64 cancellation notes.',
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
            term: 'Verification History Log, Full Workspace Backup & Self-Diagnostics',
            detail: 'Persistently logs up to 40 offline checks, exports or restores one portable JSON file containing your Home city, custom places, Saved Voyages, Field Challenge score, Verification History, and active bus context — plus inspects frozen constants, Float64 safety, storage backend, native Capacitor vs Web Share export capability, and offline map readiness.',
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
            detail: 'Custom Home city/gazetteer (safely falling back to the 30 built-in entries if storage gets corrupted) and per-workspace Sandbox Saved Setups / History use localStorage; Saved Voyages & Ephemeris Packs use IndexedDB. Verify → Export Full Backup JSON bundles all of them into 1 file before switching builds.',
          },
        ],
      },
      {
        heading: 'Android & Mobile Tips (Realme 12x / PWA)',
        items: [
          {
            term: 'Hybrid WebGL 2/1 + Adaptive Performance Tier & Shared Visual Engine',
            detail: 'TIMEFLOW and Atlas’s True 3D Earth share render/visual-engine.js GPU resource tracking, context-loss recovery, and Performance 2D / Balanced WebGL / High GL tiers (with mobile pixel-ratio capping and adaptive 30 fps 1× battery throttling), while Observatory, Cosmos, Transit, Gravity, Velocity, and Verify share unified pointer orbit/pinch/tap arbitration and crisp Canvas 2D rendering. Physical Realme 12x Android WebView GPU frame rate/thermal benchmarks stay UNVERIFIED when testing in headless Node.',
          },
          {
            term: 'Exporting PNG Cards & JSON',
            detail: 'Browser/PWA downloads use a delayed blob release for Android Chrome reliability. Capacitor APKs built via GitHub Actions bundle native Filesystem + Share plugins so Share taps open Android’s native share sheet directly (alongside an in-app Preview / Copy JSON fallback).',
          },
          {
            term: 'Updates & Signed Release APKs',
            detail: 'In Chrome/PWA, close open tabs and reopen online once so the new Service Worker activates (core assets cache eagerly in relativmap-v9.2.0-release; large WebP media and Atlas databases cache lazily in relativmap-v9.2.0-release-media). For Android APKs (v9.2.0 release, versionCode 90200, upgrading seamlessly in place over v5.1.0–v9.1.1 versionCode 50100–90101 including v9.0.1 versionCode 90001 and v8.0.0 versionCode 80000), use persistent signed release builds (app-release.apk) — never mix debug APKs and signed release APKs over the same install without exporting JSON backups first.',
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
