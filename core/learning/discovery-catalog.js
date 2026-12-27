/**
 * RelativMap v9.1.0 — First-Run Discovery, Categorized Guided Experiments & Result Interpreter.
 * Strictly DOM-free; all experiments map directly onto existing verified workspaces & controls.
 */

import { ACCURACY_TIERS, ACCURACY_TIER_META } from '../accuracy.js';

export const WORKSPACE_OVERVIEW_CARDS = Object.freeze([
  {
    id: 'atlas',
    title: 'Atlas',
    tagline: 'Earth, Coordinates, Geodesy, GPS & Satellites',
    description: 'Inspect spherical 3D Earth vs 2D map projections, WGS84 surface arcs vs 3D chords, day/night solar terminator, and why GPS satellites need relativity.',
    helpId: 'atlas.workspace.overview',
    featuredTutorialId: 'atlas.gps-clock',
    starterExperimentId: 'exp-gps-clock-drift',
  },
  {
    id: 'velocity',
    title: 'Velocity',
    tagline: 'Special Relativity, Light Clocks & Optical Appearance',
    description: 'Manipulate rapidity and see why fast clocks run slow, moving rulers contract, light shifts color (Doppler), and cameras photograph Terrell rotation.',
    helpId: 'velocity.workspace.overview',
    featuredTutorialId: 'velocity.lorentz-vs-terrell',
    starterExperimentId: 'exp-terrell-vs-ruler',
  },
  {
    id: 'gravity',
    title: 'Gravity',
    tagline: 'Gravitational Time Dilation, Black Holes, Muons & Lensing',
    description: 'Compare clocks from 1 mm up to neutron stars and Kerr black holes, curve passing starlight, test 1971 atomic clock flights, and watch cosmic-ray muons survive.',
    helpId: 'gravity.ladder.controls',
    featuredTutorialId: 'gravity.gravitational-dilation',
    starterExperimentId: 'exp-black-hole-tides',
  },
  {
    id: 'transit',
    title: 'Transit',
    tagline: 'Relativistic Voyages, Twin Paradox & Deep-Space Pings',
    description: 'Design 1g brachistochrone interstellar flights, explore the Twin Paradox on a Minkowski chart, and time real 2.56 s Moon laser echoes & solar Shapiro delay.',
    helpId: 'transit.voyages.lab',
    featuredTutorialId: 'transit.brachistochrone-twins',
    starterExperimentId: 'exp-continuous-accel',
  },
  {
    id: 'cosmos',
    title: 'Cosmos',
    tagline: 'FLRW Cosmic Expansion, Redshift & Observable Horizons',
    description: 'Explore an expanding 3D comoving lattice, Planck vs SH0ES parameters, turning Angular-Diameter distances, cosmic horizons, and early radiation/matter transitions.',
    helpId: 'cosmos.model.redshift',
    featuredTutorialId: 'cosmos.expansion-horizons',
    starterExperimentId: 'exp-cosmic-expansion-da',
  },
  {
    id: 'observatory',
    title: 'Observatory',
    tagline: 'Real Gaia Stars, 3D Sky Sphere, Exoplanets & Extremes',
    description: 'Orbit 26 Gaia/Hipparcos stars on a 3D ICRS sky sphere, inspect HR diagrams, measure exoplanet transit dips, resolve galaxies by 1.22λ/D, and trace multi-messenger mergers.',
    helpId: 'observatory.stars.hr',
    featuredTutorialId: 'observatory.hr-parallax',
    starterExperimentId: 'exp-exoplanet-transit',
  },
  {
    id: 'timeflow',
    title: 'TIMEFLOW',
    tagline: '3D Solar System, Free-Flight Camera, Moons & N-Body Gravity',
    description: 'Fly freely among 40 worlds, enter Jupiter & Saturn moon systems, toggle live UTC/TAI/TT/TDB synchronization, test +1PN N-body gravity, or track TLE satellites.',
    helpId: 'timeflow.viewport.nav',
    featuredTutorialId: 'timeflow.observatory-intro',
    starterExperimentId: 'exp-timeflow-laplace-moons',
  },
  {
    id: 'verify',
    title: 'Verify',
    tagline: '85 Reference Benchmarks, AST Equations & Float64 Precision',
    description: 'Audit cross-menu consistency, catch dimensional unit errors without eval, probe Float64 cancellation, verify 85 benchmarks, and export full workspace JSON backups.',
    helpId: 'verify.crossmenu.audit',
    featuredTutorialId: 'verify.precision-benchmarks',
    starterExperimentId: 'exp-verify-benchmarks',
  },
]);

export const DISCOVERY_CATEGORIES = Object.freeze([
  'Start Here',
  'Space & Time',
  'Gravity',
  'Speed & Relativity',
  'Earth & GPS',
  'Stars & Astronomy',
  'Cosmic Evolution',
  'Space Travel',
  'Scientific Verification',
  'Interesting Thought Experiments',
]);

export const DISCOVERY_EXPERIMENTS = Object.freeze([
  {
    id: 'exp-gps-clock-drift',
    title: 'Why GPS Satellites Need Einstein',
    question: 'Why do GPS satellite clocks tick faster than clocks on Earth—and how far wrong would navigation drift per day?',
    category: 'Start Here',
    categories: ['Start Here', 'Earth & GPS', 'Gravity', 'Space & Time'],
    difficulty: 'Beginner',
    workspace: 'atlas',
    subtab: 'explorer',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    whatYouWillDiscover: 'GPS orbital speed slows clocks by −7.21 μs/day, while weaker gravity at 20,189 km speeds them up by +45.78 μs/day—a net +38.57 μs/day gain (~11.6 km/day range drift if uncompensated).',
    relatedHelpId: 'atlas.gps.drift',
    tutorialId: 'atlas.gps-clock',
    launchAction: {
      workspace: 'atlas',
      subtab: 'explorer',
      atlasLayerMode: 'gps',
      einsteinOn: false,
      gpsDays: 1,
    },
    guidedSteps: [
      { id: 'gps-off', targetControlId: 'atlas-einstein-off', prompt: 'Notice Einstein Corrections is currently OFF—watch how uncorrected nanoseconds accumulate into km of position drift.', expectedEffect: 'Net +38.57 μs/d drift produces ~11.6 km/day equivalent timing error.' },
      { id: 'gps-days', targetControlId: 'atlas-gps-days', prompt: 'Drag Integration Window forward across several days.', expectedEffect: 'Range error grows linearly day by day when uncalibrated.' },
      { id: 'gps-on', targetControlId: 'atlas-einstein-on', prompt: 'Tap Einstein ON (Calibrated) to match real GPS synthesizer compensation.', expectedEffect: 'Relativistic drift drops to 0.00 ns/d residual calibration.' },
    ],
  },
  {
    id: 'exp-height-clocks',
    title: 'Mountain vs Sea Level Clocks',
    question: 'What happens to a clock higher above Earth’s surface?',
    category: 'Gravity',
    categories: ['Start Here', 'Gravity', 'Earth & GPS'],
    difficulty: 'Beginner',
    workspace: 'gravity',
    subtab: 'ladder',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    whatYouWillDiscover: 'Every meter higher weakens Earth’s gravitational potential slightly—even 1 millimeter (JILA laboratory scale) creates a 1.09×10⁻¹⁹ frequency shift, and Everest gains ~+83 ns/day.',
    relatedHelpId: 'gravity.ladder.controls',
    tutorialId: 'gravity.gravitational-dilation',
    launchAction: {
      workspace: 'gravity',
      subtab: 'ladder',
      busPatch: { activeWorkspace: 'gravity', rapidity: 0 },
      presetHeight_m: 8848.86,
      orbital: false,
    },
    guidedSteps: [
      { id: 'height-slider', targetControlId: 'gl-slider', prompt: 'Drag the Altitude slider from 1 m up to 8,849 m (Everest) or 20,189 km (GPS).', expectedEffect: 'The upper Clock Tower ticks progressively faster relative to the sea-level geoid.' },
      { id: 'height-orbital', targetControlId: 'gl-mode-orb', prompt: 'Switch Stationary Tower → Orbiting (Circular) to add orbital velocity slowdown.', expectedEffect: 'Low orbits (ISS) actually tick SLOWER than ground clocks because orbital speed beats height!' },
    ],
  },
  {
    id: 'exp-terrell-vs-ruler',
    title: 'Ruler Contraction vs Terrell Camera',
    question: 'Why does a fast-moving object look rotated to a camera instead of squished?',
    category: 'Speed & Relativity',
    categories: ['Speed & Relativity', 'Space & Time', 'Interesting Thought Experiments'],
    difficulty: 'Intermediate',
    workspace: 'velocity',
    subtab: 'motion',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'Coordinate rulers at simultaneous moments always measure L = L₀/γ contraction, whereas a real camera captures photons arriving at the same instant—making the rear face appear swung toward view (Terrell–Penrose rotation).',
    relatedHelpId: 'velocity.workspace.overview',
    tutorialId: 'velocity.lorentz-vs-terrell',
    launchAction: {
      workspace: 'velocity',
      subtab: 'motion',
      busPatch: { activeWorkspace: 'velocity', rapidity: 1.25 },
      motionMode: 'OPTICAL',
    },
    guidedSteps: [
      { id: 'terrell-eta', targetControlId: 'vel-eta-slider', prompt: 'Adjust Rapidity η near 1.2–1.6 (~0.85c–0.92c) and drag the 3D cube.', expectedEffect: 'Side facets swing visible with forward Doppler blueshift vs rearward redshift.' },
      { id: 'terrell-meas', targetControlId: 'vel-mode-meas', prompt: 'Switch Optical View → Ruler-Frame (MEASUREMENT) to contrast true simultaneous length.', expectedEffect: 'Simultaneous coordinate rulers flatten strictly along direction of motion.' },
    ],
  },
  {
    id: 'exp-light-clock-symmetry',
    title: 'Can Two Clocks Both Disagree Symmetrically?',
    question: 'Can two inertial observers each see the OTHER observer’s clock run slower?',
    category: 'Speed & Relativity',
    categories: ['Start Here', 'Speed & Relativity', 'Space & Time'],
    difficulty: 'Beginner',
    workspace: 'velocity',
    subtab: 'lightclock',
    accuracyClass: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
    whatYouWillDiscover: 'Yes! Because light travels diagonally in ANY moving frame while c stays fixed, each inertial observer genuinely measures the other’s light clock bouncing slower.',
    relatedHelpId: 'velocity.lightclock.lab',
    tutorialId: 'velocity.light-clock',
    launchAction: {
      workspace: 'velocity',
      subtab: 'lightclock',
      busPatch: { activeWorkspace: 'velocity', rapidity: 1.1 },
    },
    guidedSteps: [
      { id: 'lc-play', targetControlId: 'vel-lc-play', prompt: 'Tap Play on the Dual-Frame Light Clock Lab.', expectedEffect: 'The diagonal beam traverses 2γL before finishing 1 tick.' },
      { id: 'lc-ship', targetControlId: 'vel-lc-persp-ship', prompt: 'Tap Ship watches Lab to flip whose rest frame we sit in.', expectedEffect: 'The ship clock becomes vertical (faster) and the Lab clock becomes diagonal (slower)!' },
    ],
  },
  {
    id: 'exp-continuous-accel',
    title: 'Interstellar 1g Starship Voyage',
    question: 'What happens when a spacecraft accelerates continuously at a comfortable 1g?',
    category: 'Space Travel',
    categories: ['Space Travel', 'Speed & Relativity'],
    difficulty: 'Beginner',
    workspace: 'transit',
    subtab: 'voyages',
    accuracyClass: ACCURACY_TIERS.HYPOTHETICAL,
    whatYouWillDiscover: 'At 1g flip-and-burn, a crew reaches Proxima Centauri (4.24 ly) in 3.56 ship years (~5.93 Earth years)—yet realistic rocket mass ratios climb exponentially toward millions-to-one.',
    relatedHelpId: 'transit.voyages.lab',
    tutorialId: 'transit.brachistochrone-twins',
    launchAction: {
      workspace: 'transit',
      subtab: 'voyages',
      destId: 'proxima-centauri',
      tripMode: 'brach',
    },
    guidedSteps: [
      { id: 'voy-dest', targetControlId: 'tv-dest', prompt: 'Inspect Proxima Centauri vs Sirius or Galactic Core in Destination.', expectedEffect: 'Earth coordinate time climbs linearly with distance (ly), while crew proper time τ grows logarithmically!' },
      { id: 'voy-play', targetControlId: 'tv-v-play', prompt: 'Tap Play (or switch 3D Flight Corridor) to trace proper vs coordinate progress.', expectedEffect: 'Peak β passes 0.95c midway before braking symmetrically.' },
    ],
  },
  {
    id: 'exp-twin-paradox',
    title: 'The Twin Paradox Turnaround Jump',
    question: 'If speed is symmetric, why does the traveling twin return younger than Earth?',
    category: 'Interesting Thought Experiments',
    categories: ['Interesting Thought Experiments', 'Space Travel', 'Space & Time'],
    difficulty: 'Intermediate',
    workspace: 'transit',
    subtab: 'twin',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'Accelerating at the turnaround switches inertial frames, tilting the ship’s plane of simultaneity forward across years of Earth clock ticks.',
    relatedHelpId: 'transit.twin.lab',
    tutorialId: 'transit.brachistochrone-twins',
    launchAction: {
      workspace: 'transit',
      subtab: 'twin',
      beta: 0.8,
    },
    guidedSteps: [
      { id: 'twin-play', targetControlId: 'tw-play-btn', prompt: 'Press Play in Twin Lab and watch the yellow/cyan simultaneity line cross 50% turnaround.', expectedEffect: 'The dashed "now" slice sweeps abruptly up Earth’s vertical worldline.' },
      { id: 'twin-turn', targetControlId: 'tw-turn-accel', prompt: 'Lower Turnaround g from 500g down to 1g.', expectedEffect: 'The sharp geometric kink smooths into a curved Rindler acceleration arc while total Doppler pings remain conserved.' },
    ],
  },
  {
    id: 'exp-black-hole-tides',
    title: 'What Happens Near a Black Hole?',
    question: 'Does a giant supermassive black hole pull harder at its horizon than a small stellar black hole?',
    category: 'Gravity',
    categories: ['Gravity', 'Interesting Thought Experiments', 'Space & Time'],
    difficulty: 'Intermediate',
    workspace: 'gravity',
    subtab: 'spacetime',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'Surprise: horizon tidal stretching scales as 1/M²! A 10 M☉ black hole spaghettifies astronauts far outside its horizon, whereas 6.5-billion-M☉ M87* has gentle sub-1g tides at the event horizon.',
    relatedHelpId: 'gravity.spacetime.flamm',
    tutorialId: 'gravity.flamm-lensing',
    launchAction: {
      workspace: 'gravity',
      subtab: 'spacetime',
      view3d: true,
    },
    guidedSteps: [
      { id: 'bh-radius', targetControlId: 'st-radius-slider', prompt: 'Drag Radius r/r_s slowly inward from 5.0 toward 1.05 r_s.', expectedEffect: 'Clock rate dτ/dt∞ plunges toward zero and spatial Flamm curvature steepens.' },
      { id: 'bh-spin', targetControlId: 'st-spin-slider', prompt: 'Switch to Scale-Shadow and sweep Kerr Spin χ from 0 to 0.998.', expectedEffect: 'Frame dragging shrinks prograde ISCO and shifts the photon shadow left.' },
    ],
  },
  {
    id: 'exp-eclipse-lensing',
    title: '1919 Solar Eclipse & Einstein Rings',
    question: 'How does gravity bend light rays around stars and whole galaxy clusters?',
    category: 'Gravity',
    categories: ['Gravity', 'Stars & Astronomy'],
    difficulty: 'Beginner',
    workspace: 'gravity',
    subtab: 'lensing',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    whatYouWillDiscover: 'General Relativity bends starlight at 1.751″ grazing the solar limb—double Newtonian corpuscular gravity—and produces complete Einstein Rings when sources align directly behind massive lenses.',
    relatedHelpId: 'gravity.lensing.lab',
    tutorialId: 'gravity.flamm-lensing',
    launchAction: {
      workspace: 'gravity',
      subtab: 'lensing',
    },
    guidedSteps: [
      { id: 'lens-align-ring', targetControlId: 'glens-ring', prompt: 'Tap Align Einstein Ring (u = 0) (or drag the background source dot to the center of the canvas).', expectedEffect: 'Dual lensed arcs close seamlessly into a glowing circular Einstein Ring.' },
      { id: 'lens-offset-double', targetControlId: 'glens-offset', prompt: 'Tap Offset Double Image to move the source off-axis and break symmetry.', expectedEffect: 'The ring splits into a bright primary arc and a fainter secondary image.' },
    ],
  },
  {
    id: 'exp-muon-atmospheric',
    title: 'Unstable Muons Surviving Through Our Sky',
    question: 'If atmospheric muons decay in 2.2 μs (classical range ~650 m), how do they reach sea level from 15 km?',
    category: 'Speed & Relativity',
    categories: ['Speed & Relativity', 'Gravity'],
    difficulty: 'Beginner',
    workspace: 'gravity',
    subtab: 'muons',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    whatYouWillDiscover: 'Earth observers measure time-dilated lifetime γτ₀; moving muons measure a Lorentz-contracted sky h/γ—yielding the exact same ~70%+ survival fraction.',
    relatedHelpId: 'gravity.muons.lab',
    launchAction: {
      workspace: 'gravity',
      subtab: 'muons',
    },
    guidedSteps: [
      { id: 'muon-drop', targetControlId: 'mu-drop-btn', prompt: 'Tap Drop Cohort and compare red (Classical <5%) vs teal (Relativistic) survivors.', expectedEffect: 'Relativistic time dilation preserves most of the high-β cohort all the way down.' },
      { id: 'muon-frame', targetControlId: 'mu-frame-muon', prompt: 'Switch Earth Frame → Muon Frame (Contracted Sky h/γ).', expectedEffect: 'The vertical ruler compresses dramatically while survival fraction stays identical!' },
    ],
  },
  {
    id: 'exp-cosmic-expansion-da',
    title: 'Why Farther Galaxies Can Look Larger',
    question: 'How does cosmic expansion change observed luminosity vs angular distances across billion-year light travel?',
    category: 'Cosmic Evolution',
    categories: ['Cosmic Evolution', 'Space & Time'],
    difficulty: 'Intermediate',
    workspace: 'cosmos',
    subtab: 'distances',
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    whatYouWillDiscover: 'Because early galaxies emitted light when they were much closer to us, Angular-Diameter Distance D_A(z) peaks near z ≈ 1.59 and shrinks past z > 2, while Luminosity Distance D_L grows rapidly as (1+z)² D_A!',
    relatedHelpId: 'cosmos.distances.lab',
    tutorialId: 'cosmos.expansion-horizons',
    launchAction: {
      workspace: 'cosmos',
      subtab: 'distances',
    },
    guidedSteps: [
      { id: 'cosmo-z', targetControlId: 'cos-z-slider', prompt: 'Sweep Redshift z across z = 1.6 (turnaround peak) up toward z = 5+.', expectedEffect: 'Watch the D_A curve rise to ~5.8 Gly then drop back down while D_L keeps climbing.' },
      { id: 'cosmo-ext', targetControlId: 'cos-z-ext', prompt: 'Enable Extended Mode (0..1100) to observe Ly-α UV emission redshifting into Infrared!', expectedEffect: 'The EM shift bar moves ultraviolet emission right into JWST infrared wavelengths.' },
    ],
  },
  {
    id: 'exp-exoplanet-transit',
    title: 'Detecting Exoplanets From Starlight Dips',
    question: 'How can a star’s brightness reveal an invisible orbiting planet light-years away?',
    category: 'Stars & Astronomy',
    categories: ['Start Here', 'Stars & Astronomy'],
    difficulty: 'Beginner',
    workspace: 'observatory',
    subtab: 'exoplanets',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'An Earth-like planet crossing its star dims total light by (R_p/R_*)² (~0.008% for Earth, ~1% for Hot Jupiters), while orbital inclination tilts impact parameter b until transits disappear.',
    relatedHelpId: 'observatory.exoplanets.lab',
    tutorialId: 'observatory.hr-parallax',
    launchAction: {
      workspace: 'observatory',
      subtab: 'exoplanets',
    },
    guidedSteps: [
      { id: 'exo-play', targetControlId: 'obs-exo-play-btn', prompt: 'Press Play on Exoplanets and watch the planet pass across the stellar disk.', expectedEffect: 'The lower brightness light curve dips sharply at phase = 0.' },
      { id: 'exo-incl', targetControlId: 'obs-exo-incl', prompt: 'Lower Orbit Inclination i below ~85°.', expectedEffect: 'The chord misses the stellar disk (b > 1) and the transit dip vanishes!' },
    ],
  },
  {
    id: 'exp-stars-3d-parallax',
    title: 'Real 3D Sky Sphere & Gaia Parallax Depth',
    question: 'Which familiar bright constellations are close neighbors vs distant supergiants?',
    category: 'Stars & Astronomy',
    categories: ['Stars & Astronomy'],
    difficulty: 'Beginner',
    workspace: 'observatory',
    subtab: 'stars',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'Betelgeuse and Rigel gleam bright on Earth’s night sky (~Orion) yet sit ~168–264 pc away—hundreds of times farther than Alpha Centauri (~1.3 pc)!',
    relatedHelpId: 'observatory.stars.hr',
    tutorialId: 'observatory.hr-parallax',
    launchAction: {
      workspace: 'observatory',
      subtab: 'stars',
      skyMode: true,
    },
    guidedSteps: [
      { id: 'stars-sky-mode', targetControlId: 'obs-sky-mode-pill', prompt: 'Toggle 3D ICRS Sky and drag 1 finger to rotate the celestial sphere.', expectedEffect: 'Constellations and catalog stars span true right ascension and declination in 3D.' },
      { id: 'stars-parallax-depth', targetControlId: 'obs-sky-parallax', prompt: 'Enable 3D Parallax (pc) to add radial depth compression.', expectedEffect: 'Nearby stars step radially inward while luminous distant giants remain far out.' },
    ],
  },
  {
    id: 'exp-timeflow-laplace-moons',
    title: 'Jupiter’s 4:2:1 Galilean Moon Dance',
    question: 'How do Io, Europa, and Ganymede stay locked in a gravitational rhythm around Jupiter?',
    category: 'Stars & Astronomy',
    categories: ['Start Here', 'Stars & Astronomy', 'Gravity'],
    difficulty: 'Beginner',
    workspace: 'timeflow',
    subtab: 'main',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    whatYouWillDiscover: 'Io completes 4 orbits for every 2 of Europa and 1 of Ganymede—generating periodic tidal heating that powers Io’s volcanoes and Europa’s subsurface ocean.',
    relatedHelpId: 'timeflow.moons.explorer',
    tutorialId: 'timeflow.observatory-intro',
    launchAction: {
      workspace: 'timeflow',
      bodyId: 'jupiter',
      openMoons: true,
    },
    guidedSteps: [
      { id: 'tf-select-jupiter', targetControlId: 'tf-body-select', prompt: 'Select Jupiter (or enter Jupiter System inside Moon Explorer) and accelerate time to 1 hr/s.', expectedEffect: 'Io races rapidly inside Europa, Ganymede, and Callisto’s aligned planes.' },
      { id: 'tf-open-info', targetControlId: 'tf-open-info-btn', prompt: 'Tap Info ⓘ to inspect satellite properties and gravitational heating data.', expectedEffect: 'Displays 7-section astronomical profile + cross-menu links.' },
    ],
  },
  {
    id: 'exp-map-projection-distortion',
    title: 'Why Map Projections Lie About Greenland',
    question: 'Why does a flat map projection distort shapes or sizes—and how does Tissot expose the truth?',
    category: 'Earth & GPS',
    categories: ['Earth & GPS', 'Start Here'],
    difficulty: 'Beginner',
    workspace: 'atlas',
    subtab: 'explorer',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'Mercator keeps local compass bearings right by inflating high-latitude areas as sec²(φ) (making Greenland rival Africa!), whereas Equal Earth preserves true relative area everywhere.',
    relatedHelpId: 'atlas.projections.mode',
    tutorialId: 'atlas.projection-tissot',
    launchAction: {
      workspace: 'atlas',
      subtab: 'explorer',
      projection: 'mercator',
      tissot: true,
    },
    guidedSteps: [
      { id: 'proj-tissot', targetControlId: 'atlas-tissot-btn', prompt: 'With Mercator and Tissot Shield active, compare circles near the equator vs Greenland.', expectedEffect: 'High-latitude circles blow up enormously in radius despite equal physical ground size!' },
      { id: 'proj-equal-earth', targetControlId: 'atlas-proj-equal', prompt: 'Switch projection to Equal Earth (or 3D Earth) to inspect true relative area.', expectedEffect: 'Africa towers over Greenland (~14× larger in physical km²!).' },
    ],
  },
  {
    id: 'exp-shapiro-moon-echo',
    title: 'Real-Time Moon Echo & Solar Shapiro Delay',
    question: 'Can you watch a real 2.56-second Moon radio echo and measure spacetime delay past the Sun?',
    category: 'Space Travel',
    categories: ['Space Travel', 'Gravity', 'Space & Time'],
    difficulty: 'Beginner',
    workspace: 'transit',
    subtab: 'ping',
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    whatYouWillDiscover: 'At ~384,400 km, real Moon laser/radar round-trips take ~2.56 seconds on an actual wall clock, while Mars signals grazing behind the Sun pick up ~240 μs of general-relativistic Shapiro lag.',
    relatedHelpId: 'transit.shapiro.ping',
    launchAction: {
      workspace: 'transit',
      subtab: 'ping',
      pingMode: 'moon',
    },
    guidedSteps: [
      { id: 'shapiro-ping', targetControlId: 'tp-send-ping', prompt: 'Tap Fire Radio Ping in Real-Time Moon Echo mode.', expectedEffect: 'Watches a real-time 2.564 s Earth → Moon → Earth photon pulse count live!' },
      { id: 'shapiro-mars', targetControlId: 'tp-mode-mars', prompt: 'Switch to Mars Shapiro Conjunction and drag Phase toward 180°.', expectedEffect: 'Excess curved-spacetime delay jumps past 200 μs near solar grazing.' },
    ],
  },
  {
    id: 'exp-verify-benchmarks',
    title: 'Auditing Relativistic Math & Float64 Traps',
    question: 'Can a scientific model reproduce 85 published benchmarks—and where do naive textbook formulas lose all 16 computer digits?',
    category: 'Scientific Verification',
    categories: ['Scientific Verification', 'Start Here'],
    difficulty: 'Intermediate',
    workspace: 'verify',
    subtab: 'numerical',
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    whatYouWillDiscover: 'Textbook formulas like 1 − √(1−x) suffer catastrophic Float64 subtraction loss below ~10⁻⁸, losing all 16 digits at 10⁻¹⁶ unless rewritten into cancellation-safe identities.',
    relatedHelpId: 'verify.numerical.precision',
    tutorialId: 'verify.precision-benchmarks',
    launchAction: {
      workspace: 'verify',
      subtab: 'numerical',
      plotMode: 'precision',
    },
    guidedSteps: [
      { id: 'verify-exp', targetControlId: 'ver-num-exp', prompt: 'Sweep Exponent down to −16 while watching the Float64 Precision canvas.', expectedEffect: 'Red Naive curve plunges to 0 retained digits while Teal Safe holds near 16!' },
      { id: 'verify-bench-plot', targetControlId: 'ver-plot-mode-bench', prompt: 'Tap Benchmark Residuals above the chart and tap any plotted row.', expectedEffect: 'Inspect exact relative error vs tolerance criteria—and remember software checks never certify physical hardware!' },
    ],
  },
]);

export const EXPLAIN_PROVENANCE = Object.freeze({
  ACTIVE_CALCULATION: 'ACTIVE_CALCULATION',
  GENERAL_CONCEPT: 'GENERAL_CONCEPT',
  ILLUSTRATIVE_EXAMPLE: 'ILLUSTRATIVE_EXAMPLE',
});

export const EXPLAIN_PROVENANCE_META = Object.freeze({
  ACTIVE_CALCULATION: Object.freeze({
    id: 'ACTIVE_CALCULATION',
    label: 'Active Calculation',
    description: 'Derived directly from the active workspace parameters and latest computed engine result.',
  }),
  GENERAL_CONCEPT: Object.freeze({
    id: 'GENERAL_CONCEPT',
    label: 'General Concept Explanation',
    description: 'No active computed result matches the current view/mode yet; explains the concept without inventing numerical values.',
  }),
  ILLUSTRATIVE_EXAMPLE: Object.freeze({
    id: 'ILLUSTRATIVE_EXAMPLE',
    label: 'Illustrative Example (Not Active Result)',
    description: 'Visual or schematic reference model rather than a direct physical measurement of active user inputs.',
  }),
});

/**
 * Shared immutable explanation-data contract produced by workspace views and consumed by
 * buildWorkspaceExplanation(). Enforces explicit provenance and prevents fabricated outputs.
 */
export function createExplainContext({
  workspaceId = '',
  mode = '',
  provenance = EXPLAIN_PROVENANCE.ACTIVE_CALCULATION,
  revision = 0,
  timestampMs = Date.now(),
  title = '',
  accuracyTier = ACCURACY_TIERS.EXACT_MODEL,
  inputsUsed = '',
  formattedValue = '',
  unit = '',
  equation = '',
  assumptions = '',
  limitations = '',
  whyText = '',
  metrics = [],
  sourceRef = 'RelativMap Core Reference',
  missingReason = '',
  nextExperimentTip = '',
  chartAxes = null,
  chartLegend = null,
  chartHowToRead = '',
} = {}) {
  const safeProv = EXPLAIN_PROVENANCE[provenance] ? provenance : EXPLAIN_PROVENANCE.GENERAL_CONCEPT;
  const safeTier = Object.values(ACCURACY_TIERS).includes(accuracyTier) ? accuracyTier : ACCURACY_TIERS.EXACT_MODEL;
  return Object.freeze({
    workspaceId: String(workspaceId || ''),
    mode: String(mode || ''),
    provenance: safeProv,
    revision: Number.isInteger(revision) && revision >= 0 ? revision : 0,
    timestampMs: Number.isFinite(timestampMs) ? timestampMs : Date.now(),
    title: String(title || ''),
    accuracyTier: safeTier,
    inputsUsed: String(inputsUsed || ''),
    formattedValue: safeProv === EXPLAIN_PROVENANCE.GENERAL_CONCEPT ? 'No active calculation result' : String(formattedValue || ''),
    unit: safeProv === EXPLAIN_PROVENANCE.GENERAL_CONCEPT ? 'N/A' : String(unit || ''),
    equation: String(equation || ''),
    assumptions: String(assumptions || ''),
    limitations: String(limitations || ''),
    whyText: String(whyText || ''),
    metrics: safeProv === EXPLAIN_PROVENANCE.GENERAL_CONCEPT ? Object.freeze([]) : Object.freeze((Array.isArray(metrics) ? metrics : []).map((m) => Object.freeze({ ...m }))),
    sourceRef: String(sourceRef || 'RelativMap Core Reference'),
    missingReason: String(missingReason || ''),
    nextExperimentTip: String(nextExperimentTip || ''),
    chartAxes: Array.isArray(chartAxes) ? Object.freeze([...chartAxes]) : null,
    chartLegend: Array.isArray(chartLegend) ? Object.freeze([...chartLegend]) : null,
    chartHowToRead: String(chartHowToRead || ''),
  });
}

/**
 * Generates plain-language human interpretation ("Explain This Result") from any ScienceResult,
 * live workspace explain context, or general concept fallback—without fabricating model regimes.
 */
export function explainScienceResult(title, resultOrMeta = {}, extra = {}) {
  const provenance = EXPLAIN_PROVENANCE[extra.provenance] ? extra.provenance : EXPLAIN_PROVENANCE.ACTIVE_CALCULATION;
  const provMeta = EXPLAIN_PROVENANCE_META[provenance];
  const tierId = resultOrMeta?.tier || resultOrMeta?.accuracyClass || extra.accuracyTier || ACCURACY_TIERS.EXACT_MODEL;
  const tierMeta = ACCURACY_TIER_META[tierId] || ACCURACY_TIER_META.EXACT_MODEL;
  const rawVal = resultOrMeta?.value;

  let formattedValue = extra.displayValue || '';
  if (provenance === EXPLAIN_PROVENANCE.GENERAL_CONCEPT) {
    formattedValue = 'No active calculation result';
  } else if (!formattedValue && rawVal !== undefined && rawVal !== null) {
    if (typeof rawVal === 'number') {
      formattedValue = `${Number.isFinite(rawVal) ? (Math.abs(rawVal) > 1e5 || (Math.abs(rawVal) > 0 && Math.abs(rawVal) < 1e-3) ? rawVal.toExponential(4) : rawVal.toFixed(4)) : String(rawVal)} ${resultOrMeta.unit || ''}`.trim();
    } else if (typeof rawVal === 'object') {
      if (extra.summaryText) {
        formattedValue = extra.summaryText;
      } else {
        const pairs = Object.entries(rawVal)
          .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
          .slice(0, 5)
          .map(([k, v]) => {
            const label = k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim();
            const fmt = Math.abs(v) > 1e5 || (Math.abs(v) > 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : v.toFixed(4);
            return `${label}: ${fmt}`;
          });
        formattedValue = pairs.length ? pairs.join(' · ') : 'Structured numerical output (see readout)';
      }
    } else {
      formattedValue = String(rawVal);
    }
  }

  let magnitudeNote = extra.magnitudeNote || '';
  if (!magnitudeNote) {
    if (tierId === ACCURACY_TIERS.EDUCATIONAL_VISUAL) {
      magnitudeNote = 'Visual scales or animation speeds here are scaled for comprehension rather than 1:1 physical proportions; check numeric metrics alongside.';
    } else if (tierId === ACCURACY_TIERS.HYPOTHETICAL) {
      magnitudeNote = 'Represents a mathematically consistent thought-experiment regime; major practical engineering/astrophysical barriers are deliberately omitted.';
    } else if (tierId === ACCURACY_TIERS.WEAK_FIELD_APPROX) {
      magnitudeNote = 'Small fractional deviations (often parts per billion to microseconds/day) become crucial once accumulated across atomic clocks or astronomical baselines.';
    } else if (tierId === ACCURACY_TIERS.NUMERICAL_SIM) {
      magnitudeNote = 'Computed numerically via adaptive quadrature or symplectic stepping—accurate within stated integration tolerance over valid parameter ranges.';
    } else {
      magnitudeNote = 'Closed-form analytical value strictly following the stated physical idealization and frozen constants.';
    }
  }

  return {
    title: String(title || extra.title || resultOrMeta?.model || 'Scientific Result'),
    workspaceId: String(extra.workspaceId || ''),
    mode: String(extra.mode || ''),
    provenance,
    provenanceLabel: provMeta.label,
    provenanceDescription: provMeta.description,
    revision: Number.isInteger(extra.revision) ? extra.revision : null,
    timestampMs: Number.isFinite(extra.timestampMs) ? extra.timestampMs : null,
    missingReason: String(extra.missingReason || ''),
    nextExperimentTip: String(extra.nextExperimentTip || ''),
    metrics: Array.isArray(extra.metrics) ? extra.metrics : [],
    represents: extra.represents || resultOrMeta?.description || `Computed output from ${resultOrMeta?.model || 'RelativMap physics engine'}.`,
    formattedValue: formattedValue || (provenance === EXPLAIN_PROVENANCE.GENERAL_CONCEPT ? 'No active calculation result' : 'See active readout'),
    unit: provenance === EXPLAIN_PROVENANCE.GENERAL_CONCEPT ? 'N/A' : (extra.unit || resultOrMeta?.unit || 'dimensionless'),
    inputsUsed: extra.inputsUsed || resultOrMeta?.variables || 'Current active workspace parameters and sliders.',
    equation: extra.equation || resultOrMeta?.formula || 'Exact closed-form or numerical relation inside RelativMap core.',
    variables: extra.variables || resultOrMeta?.variables || '',
    magnitudeNote,
    assumptions: extra.assumptions || resultOrMeta?.assumptions || resultOrMeta?.approximationNote || 'Standard model assumptions apply.',
    accuracyTier: tierId,
    accuracyLabel: tierMeta.label,
    accuracyDescription: tierMeta.description,
    doesNotImply:
      extra.doesNotImply ||
      (tierId === ACCURACY_TIERS.EDUCATIONAL_VISUAL || tierId === ACCURACY_TIERS.HYPOTHETICAL
        ? 'Does NOT represent direct laboratory measurement or an observationally validated sky survey.'
        : 'Passing a formula check or matching a benchmark inside ideal assumptions does NOT cover outside-regime physics (e.g. atmospheric drag, quantum gravity, or physical device telemetry).'),
    chartAxes: Array.isArray(extra.chartAxes) ? extra.chartAxes : null,
    chartLegend: Array.isArray(extra.chartLegend) ? extra.chartLegend : null,
    chartHowToRead: extra.chartHowToRead || '',
    sourceRef: resultOrMeta?.sourceRef || extra.sourceRef || 'RelativMap Core Reference',
  };
}
