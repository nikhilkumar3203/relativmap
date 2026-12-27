/**
 * RelativMap v9.1.0 — Scientifically Connected 2D Interactive Visual Tutorial Specifications.
 * Every tutorial binds live parameters directly to `engine` physics modules (`gr`, `sr`, `terrell`,
 * `cosmology`, `astrophysics`, `journeys`, `geodesics`, `verify`) and exposes safe `applyPayload`
 * definitions for optional "Try in Live Workspace" transfer. Zero DOM/browser globals.
 */

import { ACCURACY_TIERS } from '../accuracy.js';

export const TUTORIAL_SPECS = Object.freeze([
  // 1. ATLAS: GPS Relativistic Clocks
  {
    id: 'atlas.gps-clock',
    workspace: 'atlas',
    title: 'How GPS Needs Both Special & General Relativity',
    objective: 'See why GPS atomic clocks require both Special Relativity (speed slowdown) and General Relativity (altitude speedup) to avoid drifting kilometers each day.',
    conclusion: 'Gravity (+45.78 μs/d) outweighs orbital speed (−7.21 μs/d), leaving +38.57 μs/d (~11.6 km/d range drift) unless engineers apply the −4.4647×10⁻¹⁰ factory calibration.',
    exploreNext: [
      { label: 'Explore GPS Drift in Atlas', helpId: 'atlas.gps.drift' },
      { label: 'Climb the Gravity Ladder (2D)', tutorialId: 'gravity.gravitational-dilation' },
    ],
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    diagramKind: 'gps-clock',
    relatedHelpIds: ['atlas.gps.drift', 'gravity.ladder.controls'],
    defaults: { days: 1, einsteinOn: false },
    sliderSpec: { key: 'days', label: 'Accumulation Days', min: 1, max: 14, step: 1, unit: 'd' },
    toggleSpec: { key: 'einsteinOn', label: 'Apply Einstein Calibration' },
    steps: [
      { title: '1. Fast Motion Slows Clocks (SR)', text: 'GPS satellites orbit at ~3.87 km/s. Special Relativity slows onboard atomic clocks by −7.21 μs/day.' },
      { title: '2. High Altitude Speeds Clocks (GR)', text: 'At ~20,189 km above Earth’s surface, weaker gravity speeds GPS clocks up by +45.78 μs/day.' },
      { title: '3. Net Gain Without Correction', text: 'Gravity wins! Uncompensated GPS clocks run +38.57 μs/day fast—causing ~11.6 km/day navigation drift (move the slider!).' },
      { title: '4. Factory Synthesizer Fix', text: 'Toggle "Apply Einstein Calibration" ON: engineers detune the satellite oscillator before launch by −4.4647×10⁻¹⁰ to zero drift!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const gps = engine.gr.gpsClockComparison().value;
      const days = Math.max(1, Number(params.days ?? 1));
      const einsteinOn = Boolean(params.einsteinOn);
      const rawUs = gps.netUsPerDay * days;
      const residualUs = einsteinOn ? (gps.netUsPerDay - gps.factoryCompensatedUsPerDay) * days : rawUs;
      const drift_m = einsteinOn
        ? engine.geo.gpsDriftRadius(gps.netUsPerDay - gps.factoryCompensatedUsPerDay, days).value.radius_m
        : engine.geo.gpsDriftRadius(gps.netUsPerDay, days).value.radius_m;
      return {
        kind: 'gps-clock',
        stepIdx,
        days,
        einsteinOn,
        srUsPerDay: gps.srUsPerDay,
        grUsPerDay: gps.grUsPerDay,
        netUsPerDay: gps.netUsPerDay,
        totalUs: residualUs,
        driftKm: drift_m / 1000,
        tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
        readout: `SR: ${gps.srUsPerDay.toFixed(2)} | GR: +${gps.grUsPerDay.toFixed(2)} | Net ${days}d: ${residualUs.toFixed(2)} μs (${(drift_m / 1000).toFixed(2)} km)`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'atlas',
        subtab: 'explorer',
        atlasLayerMode: 'gps',
        einsteinOn: Boolean(params.einsteinOn),
        gpsDays: Number(params.days ?? 1),
      };
    },
  },

  // 2. ATLAS: Map Projections & Tissot
  {
    id: 'atlas.projection-tissot',
    workspace: 'atlas',
    title: 'Map Projection Distortion & Tissot’s Indicatrix',
    objective: 'Compare how flattening a sphere forces trade-offs between true compass angles (Mercator) and true surface areas (Equal Earth).',
    conclusion: 'No flat map can keep angles, areas, and distances accurate everywhere at once: Mercator inflates area as sec²(φ) (4× at 60°!), while Equal Earth preserves 1.00× area by shearing shapes.',
    exploreNext: [
      { label: 'Test Projections in Atlas', helpId: 'atlas.projections.mode' },
      { label: 'How GPS Needs Relativity (2D)', tutorialId: 'atlas.gps-clock' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'projection-tissot',
    relatedHelpIds: ['atlas.projections.mode', 'atlas.geodesy.lab'],
    defaults: { latDeg: 60, equalAreaMode: false },
    sliderSpec: { key: 'latDeg', label: 'Sample Latitude φ', min: 0, max: 78, step: 2, unit: '°' },
    toggleSpec: { key: 'equalAreaMode', label: 'Switch Equal Earth (Area-True)' },
    steps: [
      { title: '1. Curved Earth, Flat Paper', text: 'You cannot flatten a curved sphere onto a sheet of paper without stretching lengths, areas, or angles.' },
      { title: '2. Mercator Area Inflation', text: 'Mercator keeps bearings true everywhere—but inflates circular areas by sec²(φ). Drag Latitude above 60°!' },
      { title: '3. Equal Earth Area Preservation', text: 'Toggle Equal Earth ON: circles keep constant area anywhere from Equator to Poles, shearing cleanly into ellipses.' },
    ],
    computeFrame(params, stepIdx) {
      const latDeg = Math.max(0, Math.min(78, Number(params.latDeg ?? 60)));
      const equalArea = Boolean(params.equalAreaMode);
      const rad = (latDeg * Math.PI) / 180;
      const mercatorK = 1 / Math.max(0.15, Math.cos(rad));
      const mercatorAreaScale = mercatorK * mercatorK;
      return {
        kind: 'projection-tissot',
        stepIdx,
        latDeg,
        equalArea,
        mercatorK,
        mercatorAreaScale,
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: equalArea
          ? `Equal Earth @ ${latDeg}°: Area scale = 1.00× (area preserved; angular shear at high lat)`
          : `Mercator @ ${latDeg}°: k = ${mercatorK.toFixed(2)}× · Area = ${mercatorAreaScale.toFixed(2)}× real!`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'atlas',
        subtab: 'explorer',
        projection: params.equalAreaMode ? 'equalEarth' : 'mercator',
        tissot: true,
      };
    },
  },

  // 3. VELOCITY: Measured Contraction vs Terrell Optical
  {
    id: 'velocity.lorentz-vs-terrell',
    workspace: 'velocity',
    title: 'Measured Length Contraction vs Terrell Camera Rotation',
    objective: 'Distinguish what synchronized lab rulers measure (Lorentz contraction) from what a camera actually photographs (Terrell–Penrose rotation).',
    conclusion: 'Lorentz contraction (L = L₀/γ) and Terrell–Penrose rotation (arcsin β) are different effects: photon arrival lag lets trailing edges appear beside the front, making fast cubes look rotated rather than purely flattened.',
    exploreNext: [
      { label: 'Open Motion & Terrell Controls', helpId: 'velocity.workspace.overview' },
      { label: 'Derive Time Dilation Geometrically (2D)', tutorialId: 'velocity.light-clock' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'lorentz-terrell',
    relatedHelpIds: ['velocity.workspace.overview', 'velocity.rapidity.controls'],
    defaults: { beta: 0.85, opticalMode: true },
    sliderSpec: { key: 'beta', label: 'Speed β (v/c)', min: 0.05, max: 0.98, step: 0.02, unit: 'c' },
    toggleSpec: { key: 'opticalMode', label: 'Compare Optical Photon Lag' },
    steps: [
      { title: '1. Simultaneous Ruler Measurement', text: 'If synchronized lab clocks tag front and rear simultaneously, a cube contracts to L = L₀/γ along travel direction.' },
      { title: '2. Why Light Lag Changes the Photo', text: 'Photons from the FAR rear edge must travel longer to reach a camera—so the photo captures the rear side from an EARLIER moment!' },
      { title: '3. Optical Rotation Effect', text: 'With Photon Lag ON, light from the trailing side fills in beside the contracted front face—making the cube look rotated by arcsin(β)!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const beta = Math.max(0.05, Math.min(0.98, Number(params.beta ?? 0.85)));
      const eta = engine.sr.rapidityFromBeta(beta).value;
      const gamma = engine.sr.gammaFromRapidity(eta).value.gamma;
      const contractRatio = 1 / gamma;
      const terrellRotDeg = (Math.asin(beta) * 180) / Math.PI;
      return {
        kind: 'lorentz-terrell',
        stepIdx,
        beta,
        eta,
        gamma,
        contractRatio,
        terrellRotDeg,
        opticalMode: Boolean(params.opticalMode),
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: `β=${beta.toFixed(2)}c · γ=${gamma.toFixed(2)} · Ruler L/L₀=${(contractRatio * 100).toFixed(1)}% · Terrell rot=${terrellRotDeg.toFixed(1)}°`,
      };
    },
    applyPayload(params, engine) {
      const eta = engine.sr.rapidityFromBeta(Math.min(0.98, Number(params.beta ?? 0.85))).value;
      return {
        workspace: 'velocity',
        subtab: 'motion',
        busPatch: { activeWorkspace: 'velocity', rapidity: eta },
        motionMode: params.opticalMode ? 'OPTICAL' : 'MEASUREMENT',
      };
    },
  },

  // 4. VELOCITY: Light Clock & Pythagoras
  {
    id: 'velocity.light-clock',
    workspace: 'velocity',
    title: 'How a Light Clock Derives Time Dilation Geometrically',
    objective: 'Build an intuitive picture of Special Relativity time dilation using nothing more than a bouncing photon and the Pythagorean theorem.',
    conclusion: 'Because light travels at c for everyone, a sideways-moving light beam takes a diagonal path γ× longer—so each moving clock tick stretches to Δt = γΔτ₀ symmetrically for both observers.',
    exploreNext: [
      { label: 'Open Light Clock Lab', helpId: 'velocity.lightclock.lab' },
      { label: 'Read Minkowski Diagrams (2D)', tutorialId: 'velocity.minkowski-boost' },
    ],
    accuracyClass: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
    diagramKind: 'light-clock',
    relatedHelpIds: ['velocity.lightclock.lab'],
    defaults: { beta: 0.75, shipWatchesLab: false },
    sliderSpec: { key: 'beta', label: 'Relative Speed β', min: 0.05, max: 0.96, step: 0.02, unit: 'c' },
    toggleSpec: { key: 'shipWatchesLab', label: 'Switch to Ship Watching Lab' },
    steps: [
      { title: '1. Vertical Rest Bounce', text: 'In a clock’s own frame, light travels straight up & down between mirrors separated by L (period Δτ₀ = 2L/c).' },
      { title: '2. Diagonal Moving Path', text: 'When the clock moves sideways at v, the photon traces a slanted hypotenuse cΔt/2 alongside horizontal drift vΔt/2.' },
      { title: '3. Fixed Light Speed Forces Slowdown', text: 'By Pythagoras, Δt = Δτ₀ / √(1 − β²) = γΔτ₀. Flip Frame Perspective—the effect is completely mutual!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const beta = Math.max(0.05, Math.min(0.96, Number(params.beta ?? 0.75)));
      const prof = engine.sr.lightClockProfile({ height_m: 1.0, beta }).value;
      return {
        kind: 'light-clock',
        stepIdx,
        beta,
        gamma: prof.gamma,
        pathRatio: prof.diagLeg_m / Math.max(0.01, prof.height_m),
        shipWatchesLab: Boolean(params.shipWatchesLab),
        tier: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
        readout: `β=${beta.toFixed(2)}c · Diagonal path = ${prof.gamma.toFixed(3)}× longer → 1 moving tick takes ${prof.gamma.toFixed(3)} rest ticks`,
      };
    },
    applyPayload(params, engine) {
      const eta = engine.sr.rapidityFromBeta(Math.min(0.96, Number(params.beta ?? 0.75))).value;
      return {
        workspace: 'velocity',
        subtab: 'lightclock',
        busPatch: { activeWorkspace: 'velocity', rapidity: eta },
      };
    },
  },

  // 5. VELOCITY: Minkowski Diagrams & Simultaneity
  {
    id: 'velocity.minkowski-boost',
    workspace: 'velocity',
    title: 'Reading a Minkowski Spacetime Diagram & 45° Light Cone',
    objective: 'Learn to read moving time (ct′) and simultaneity (x′) axes while keeping the 45° speed-of-light cone invariant across frames.',
    conclusion: 'Boosting by rapidity η scissors both ct′ and x′ symmetrically toward the ±45° light cone, preserving the invariant spacetime interval s² and separating causal (timelike) events from elsewhere (spacelike).',
    exploreNext: [
      { label: 'Explore Minkowski Lab', helpId: 'velocity.spacetime.minkowski' },
      { label: 'Brachistochrone & Twins (2D)', tutorialId: 'transit.brachistochrone-twins' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'minkowski-boost',
    relatedHelpIds: ['velocity.spacetime.minkowski', 'transit.twin.lab'],
    defaults: { eta: 0.7, showCone: true },
    sliderSpec: { key: 'eta', label: 'Boost Rapidity η', min: -1.4, max: 1.4, step: 0.05, unit: '' },
    toggleSpec: { key: 'showCone', label: 'Highlight 45° Invariant Light Cone' },
    steps: [
      { title: '1. Orthogonal Rest Frame (x, ct)', text: 'Vertical ct is time at rest; horizontal x is simultaneous space at t = 0.' },
      { title: '2. 45° Null Light Cone', text: 'Light rays travel Δx = ±cΔt along ±45° lines—defining the strict boundary between cause-and-effect (Timelike) and elsewhere (Spacelike).' },
      { title: '3. Lorentz Scissoring of (x′, ct′)', text: 'Slide Boost η: moving time axis ct′ tilts toward the cone, AND moving space axis x′ tilts symmetrically by the same angle so c stays 45°!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const eta = Math.max(-1.4, Math.min(1.4, Number(params.eta ?? 0.7)));
      const boost = engine.sr.minkowskiBoostGrid(eta).value;
      return {
        kind: 'minkowski-boost',
        stepIdx,
        eta,
        beta: boost.beta,
        gamma: boost.gamma,
        axisTiltDeg: boost.axisTiltDeg,
        tPrimeUnit: boost.tPrimeUnit,
        xPrimeUnit: boost.xPrimeUnit,
        showCone: Boolean(params.showCone),
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: `η=${eta.toFixed(2)} (β=${boost.beta >= 0 ? '+' : ''}${boost.beta.toFixed(3)}c) · Both ct′ & x′ tilt ${boost.axisTiltDeg.toFixed(1)}° toward 45° cone`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'velocity',
        subtab: 'spacetime',
        busPatch: { activeWorkspace: 'velocity', rapidity: Math.abs(Number(params.eta ?? 0.7)) },
      };
    },
  },

  // 6. VELOCITY: Doppler & Headlight Beaming
  {
    id: 'velocity.doppler-beaming',
    workspace: 'velocity',
    title: 'Relativistic Doppler Shift & 90° Angle Subtlety',
    objective: 'Understand relativistic frequency shifts, headlight beaming, and why emission angle θ_emit = 90° gives a blueshift while observed θ_obs = 90° gives a redshift.',
    conclusion: 'Aberration bends sideways-emitted photons forward into the observer’s frame: θ_emit = 90° shifts blue by δ = γ, whereas observing perpendicularly (θ_obs = 90°) isolates pure time-dilation redshift δ = 1/γ.',
    exploreNext: [
      { label: 'Open Doppler & Beaming Lab', helpId: 'velocity.doppler.lab' },
      { label: 'Measured vs Terrell Rotation (2D)', tutorialId: 'velocity.lorentz-vs-terrell' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'doppler-beaming',
    relatedHelpIds: ['velocity.doppler.lab'],
    defaults: { thetaEmitDeg: 90, highSpeed: true },
    sliderSpec: { key: 'thetaEmitDeg', label: 'Emission Angle θ_emit', min: 0, max: 180, step: 5, unit: '°' },
    toggleSpec: { key: 'highSpeed', label: 'Use Ultra-Relativistic β = 0.85c' },
    steps: [
      { title: '1. Wavelength Squeezing & Stretching', text: 'Approaching light (θ_emit = 0°) blueshifts by exp(+η); receding light (180°) redshifts by exp(−η).' },
      { title: '2. Why θ_emit = 90° Differs From θ_obs = 90°', text: 'Notice at θ_emit = 90°, aberration bends the photon forward toward you—producing a δ = γ BLUESHIFT! Only at θ_obs = 90° do you isolate pure time-dilation REDSHIFT (δ = 1/γ).' },
      { title: '3. Forward Headlight Beaming', text: 'Isotropic photons bunch sharply forward into a narrow cone as γ grows, boosting observed jet brightness enormously.' },
    ],
    computeFrame(params, stepIdx, engine) {
      const eta = params.highSpeed ? 1.256 : 0.42;
      const thetaEmitDeg = Math.max(0, Math.min(180, Number(params.thetaEmitDeg ?? 90)));
      const d = engine.sr.dopplerAtAngle({ eta, thetaEmitDeg, restWavelength_nm: 532 }).value;
      return {
        kind: 'doppler-beaming',
        stepIdx,
        eta,
        beta: d.beta,
        gamma: d.gamma,
        thetaEmitDeg,
        observedAngleDeg: d.observedAngleDeg,
        dopplerFactor: d.dopplerFactor,
        observedWavelength_nm: d.observedWavelength_nm,
        observedColorHex: d.observedColorHex || '#2DD4BF',
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: `θ_emit=${thetaEmitDeg}° → θ_obs=${d.observedAngleDeg.toFixed(1)}° · δ=${d.dopplerFactor.toFixed(3)} · λ_obs=${d.observedWavelength_nm.toFixed(1)} nm`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'velocity',
        subtab: 'doppler',
        busPatch: { activeWorkspace: 'velocity', rapidity: params.highSpeed ? 1.256 : 0.42 },
      };
    },
  },

  // 7. GRAVITY: Gravitational Time Dilation Ladder
  {
    id: 'gravity.gravitational-dilation',
    workspace: 'gravity',
    title: 'Gravitational Potential & Clock Rate Height Curve',
    objective: 'Trace how clock rates climb smoothly from Earth’s surface to geosynchronous orbit—and see when orbital speed flips the net sign.',
    conclusion: 'Higher static clocks tick faster in weaker gravity, while fast low-Earth orbiters like the ISS (~7.66 km/s) slow down enough by SR that their net offset stays negative (−24.64 μs/d).',
    exploreNext: [
      { label: 'Open Gravity Ladder', helpId: 'gravity.ladder.controls' },
      { label: 'Flamm Slice vs Lensing (2D)', tutorialId: 'gravity.flamm-lensing' },
    ],
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    diagramKind: 'gravity-dilation',
    relatedHelpIds: ['gravity.ladder.controls', 'atlas.altitude.sliders'],
    defaults: { logAltM: 4, includeOrbitalSR: false },
    sliderSpec: { key: 'logAltM', label: 'Height Scale log₁₀(h m)', min: 0, max: 7.6, step: 0.2, unit: 'log m' },
    toggleSpec: { key: 'includeOrbitalSR', label: 'Include Circular Orbit Speed (SR)' },
    steps: [
      { title: '1. Gravity Slows Time Deeper Inside Wells', text: 'Clocks closer to massive bodies tick measurably slower than clocks higher up in shallower potential.' },
      { title: '2. Climb From 1 m to Space', text: 'Slide log₁₀(h) upward: 1 m → Everest (~10 km) → ISS (~408 km) → GPS (~20,189 km) → GEO (~35,793 km).' },
      { title: '3. Orbiting Motion Crossover', text: 'Toggle Circular Orbit Speed ON: low-Earth orbits spin so fast (~7.66 km/s) that SR slows ISS clocks (−24.64 μs/d) despite altitude!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const alt_m = Math.pow(10, Number(params.logAltM ?? 4));
      const rE = engine.constants.R_earth_mean.value;
      const muE = engine.constants.GM_earth.value;
      const r = rE + alt_m;
      const v = params.includeOrbitalSR ? Math.sqrt(muE / r) : 0;
      const br = engine.gr.orbitalClockBreakdown({
        orbitalRadius_m: r,
        orbitalSpeed_ms: Math.max(1e-9, v),
        referencePotential_m2s2: engine.constants.W0_geoid.value,
        mu_m3s2: muE,
      }).value;
      const srApplied = params.includeOrbitalSR ? br.srUsPerDay : 0;
      const netApplied = br.grUsPerDay + srApplied;
      return {
        kind: 'gravity-dilation',
        stepIdx,
        alt_m,
        includeOrbitalSR: Boolean(params.includeOrbitalSR),
        grUsPerDay: br.grUsPerDay,
        srUsPerDay: srApplied,
        netUsPerDay: netApplied,
        tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
        readout: `h=${alt_m >= 1000 ? `${(alt_m / 1000).toFixed(1)} km` : `${alt_m.toFixed(1)} m`} · GR=${br.grUsPerDay.toFixed(3)} · SR=${srApplied.toFixed(3)} → Net=${netApplied.toFixed(3)} μs/d`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'gravity',
        subtab: 'ladder',
        presetHeight_m: Math.pow(10, Number(params.logAltM ?? 4)),
        orbital: Boolean(params.includeOrbitalSR),
      };
    },
  },

  // 8. GRAVITY: Flamm Embedding & Gravitational Lensing
  {
    id: 'gravity.flamm-lensing',
    workspace: 'gravity',
    title: 'Flamm Spatial Slice vs Light Bending (Not a Rubber Funnel!)',
    objective: 'Separate the popular rubber-sheet myth from what Flamm’s paraboloid actually depicts, and see how mass bends passing starlight into arcs or rings.',
    conclusion: 'Flamm’s curve z(r) = 2√(r_s(r − r_s)) shows stretched radial distance at a single frozen instant (not falling gravity); real spacetime curvature slows clocks near r_s and bends light into Einstein rings.',
    exploreNext: [
      { label: 'Explore Lensing & 1919 Eclipse', helpId: 'gravity.lensing.lab' },
      { label: 'Proper Radial Distance (2D)', tutorialId: 'gravity.proper-distance' },
    ],
    accuracyClass: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
    diagramKind: 'flamm-lensing',
    relatedHelpIds: ['gravity.spacetime.flamm', 'gravity.lensing.lab'],
    defaults: { rRatio: 2.5, lensingMode: false },
    sliderSpec: { key: 'rRatio', label: 'Radial Distance (r / r_s)', min: 1.08, max: 8.0, step: 0.1, unit: 'r_s' },
    toggleSpec: { key: 'lensingMode', label: 'Switch to Strong Lensing Ring View' },
    steps: [
      { title: '1. Why Flamm Is NOT a Gravity Funnel', text: 'Gravity is NOT marbles rolling down a steep hole. Flamm z(r)=2√(r_s(r−r_s)) simply draws stretched radial tape-measure distance at ONE frozen instant (t = const)!' },
      { title: '2. Approaching the Horizon r_s', text: 'Slide r / r_s close to 1.08: local clock rate √(1 − r_s/r) dives toward zero while radial space stretches steeper.' },
      { title: '3. How Starlight Curves Past Mass', text: 'Toggle Strong Lensing View ON: spatial + temporal curvature bends background starlight into symmetric arcs or an Einstein Ring.' },
    ],
    computeFrame(params, stepIdx, engine) {
      const rRatio = Math.max(1.08, Math.min(8.0, Number(params.rRatio ?? 2.5)));
      const dtau = Math.sqrt(Math.max(0, 1 - 1 / rRatio));
      const zNorm = 2 * Math.sqrt(Math.max(0, rRatio - 1));
      const bend = engine.lensing.pointMassImages((rRatio - 2.0) * 0.25, 1.0).value;
      return {
        kind: 'flamm-lensing',
        stepIdx,
        rRatio,
        dtau,
        zNorm,
        lensingMode: Boolean(params.lensingMode),
        thetaPlus: bend.thetaPlus,
        thetaMinus: bend.thetaMinus,
        tier: ACCURACY_TIERS.EDUCATIONAL_VISUAL,
        readout: params.lensingMode
          ? `Lensing imgs θ₊=${bend.thetaPlus.toFixed(2)} θ_E, θ₋=${bend.thetaMinus.toFixed(2)} θ_E`
          : `At r=${rRatio.toFixed(2)} r_s: Flamm z=${zNorm.toFixed(2)} r_s (t=const slice) · clock rate dτ/dt∞=${dtau.toFixed(4)}`,
      };
    },
    applyPayload(params) {
      return params.lensingMode
        ? { workspace: 'gravity', subtab: 'lensing' }
        : { workspace: 'gravity', subtab: 'spacetime', rRatio: Number(params.rRatio ?? 2.5) };
    },
  },

  // 9. GRAVITY: Proper vs Coordinate Radial Distance
  {
    id: 'gravity.proper-distance',
    workspace: 'gravity',
    title: 'Schwarzschild Proper Radial Distance Δℓ > Δr',
    objective: 'Discover why the radial coordinate r around a black hole acts like a circumference label rather than true ruler distance between shells.',
    conclusion: 'Integrating tape-measure length Δℓ = ∫ dr/√(1 − r_s/r) always exceeds the coordinate gap Δr, and the stretch grows steeply as the inner shell approaches the event horizon r_s.',
    exploreNext: [
      { label: 'Open Spacetime Geometry Lab', helpId: 'gravity.spacetime.flamm' },
      { label: 'Flamm Slice vs Lensing (2D)', tutorialId: 'gravity.flamm-lensing' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'proper-distance',
    relatedHelpIds: ['gravity.spacetime.flamm'],
    defaults: { rInnerRatio: 1.25, customSolar: false },
    sliderSpec: { key: 'rInnerRatio', label: 'Inner Radius (r_in / r_s)', min: 1.02, max: 5.0, step: 0.05, unit: 'r_s' },
    toggleSpec: { key: 'customSolar', label: 'Normalize in Solar Black Hole km' },
    steps: [
      { title: '1. Coordinates Are Only Labels', text: 'Outside a black hole, radial label r tells you circumference (C = 2πr)—it is NOT actual physical distance between two concentric shells!' },
      { title: '2. Laying Physical Rulers End-to-End', text: 'Physical tape-measure distance Δℓ = ∫ dr / √(1 − r_s/r) exceeds (r_out − r_in) because radial space is stretched near r_s.' },
      { title: '3. Compare Inner vs Outer Stretch', text: 'Slide Inner Radius closer to 1.02 r_s: proper radial tape distance jumps dramatically past Δr!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const rs_m = params.customSolar ? 2953.25 : 1.0;
      const rIn = Math.max(1.02, Number(params.rInnerRatio ?? 1.25)) * rs_m;
      const rOut = 6.0 * rs_m;
      const res = engine.gr.schwarzschildProperRadialDistance({ rInner_m: rIn, rOuter_m: rOut, rs_m }).value;
      return {
        kind: 'proper-distance',
        stepIdx,
        rInnerRatio: rIn / rs_m,
        coordDelta: res.coordDelta_m / rs_m,
        properDelta: res.properDistance_m / rs_m,
        stretchRatio: res.stretchRatio,
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: `Label Δr=${(res.coordDelta_m / rs_m).toFixed(2)} r_s vs True Ruler Δℓ=${(res.properDistance_m / rs_m).toFixed(2)} r_s (${res.stretchRatio.toFixed(3)}× stretched!)`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'gravity',
        subtab: 'spacetime',
        rRatio: Number(params.rInnerRatio ?? 1.25),
      };
    },
  },

  // 10. TRANSIT: Brachistochrone vs Twin Paradox
  {
    id: 'transit.brachistochrone-twins',
    workspace: 'transit',
    title: 'Continuous 1g Flip-and-Burn & Twin Worldline Turnaround',
    objective: 'Compare Earth coordinate time and onboard crew proper time on a hypothetical continuous-acceleration voyage to Proxima Centauri.',
    conclusion: 'Reaching high speed halfway shrinks crew elapsed time τ relative to Earth, and turning around breaks frame symmetry so the traveler’s simultaneity plane jumps across years of Earth’s clock.',
    exploreNext: [
      { label: 'Design a Transit Mission', helpId: 'transit.voyages.lab' },
      { label: 'Inspect Twin Paradox Diagram', helpId: 'transit.twin.lab' },
    ],
    accuracyClass: ACCURACY_TIERS.HYPOTHETICAL,
    diagramKind: 'transit-twins',
    relatedHelpIds: ['transit.voyages.lab', 'transit.twin.lab'],
    defaults: { accelG: 1.0, showTwinDiagram: false },
    sliderSpec: { key: 'accelG', label: 'Constant Acceleration (g)', min: 0.2, max: 3.0, step: 0.1, unit: 'g' },
    toggleSpec: { key: 'showTwinDiagram', label: 'Show Minkowski Twin Simultaneity Jump' },
    steps: [
      { title: '1. Accelerate Halfway, Flip & Brake', text: 'Unlike chemical impulses that coast slowly, 1g brachistochrone rockets fire smoothly up to half distance, flip 180°, and decelerate to arrive gently.' },
      { title: '2. Ship Proper Time vs Earth Time', text: 'Higher acceleration reaches relativistic γ quickly near midpoint—shrinking onboard crew travel years dramatically on Proxima voyages!' },
      { title: '3. Twin Simultaneity Resolution', text: 'Toggle Twin Minkowski View ON to see how reversing frames causes the traveler’s "now" line to sweep across Earth’s extra years.' },
    ],
    computeFrame(params, stepIdx, engine) {
      const accelG = Math.max(0.2, Math.min(3.0, Number(params.accelG ?? 1.0)));
      const dProx = 4.2465 * engine.constants.ly.value;
      const br = engine.journeys.brachistochroneJourney(dProx, accelG * engine.constants.g0.value).value;
      const yr = 365.25 * 86400;
      return {
        kind: 'transit-twins',
        stepIdx,
        accelG,
        earthYrs: br.coordTime_s / yr,
        shipYrs: br.properTime_s / yr,
        peakBeta: br.peakBeta,
        peakGamma: br.peakGamma,
        showTwinDiagram: Boolean(params.showTwinDiagram),
        tier: ACCURACY_TIERS.HYPOTHETICAL,
        readout: `Proxima @ ${accelG.toFixed(1)}g: Earth=${(br.coordTime_s / yr).toFixed(2)} yr · Ship τ=${(br.properTime_s / yr).toFixed(2)} yr · peak β=${br.peakBeta.toFixed(4)}c`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'transit',
        subtab: params.showTwinDiagram ? 'twin' : 'voyages',
        accelG: Number(params.accelG ?? 1.0),
      };
    },
  },

  // 11. COSMOS: Expansion, Redshift & Horizons
  {
    id: 'cosmos.expansion-horizons',
    workspace: 'cosmos',
    title: 'Expanding FLRW Space, Redshift z & D_A Turnaround',
    objective: 'See how expanding space stretches photon wavelengths by (1 + z) and makes angular-diameter distance D_A(z) counterintuitively peak and turn downward.',
    conclusion: 'Under Planck 2018 ΛCDM, D_A(z) turns around near z ≈ 1.6 because ancient galaxies emitted light when they were physically closer—and crossing the Hubble sphere does not automatically block light from reaching us.',
    exploreNext: [
      { label: 'Explore Distances Lab in Cosmos', helpId: 'cosmos.distances.lab' },
      { label: 'Inspect Cosmic Horizons', helpId: 'cosmos.horizons.lab' },
    ],
    accuracyClass: ACCURACY_TIERS.NUMERICAL_SIM,
    diagramKind: 'cosmos-expansion',
    relatedHelpIds: ['cosmos.model.redshift', 'cosmos.distances.lab', 'cosmos.horizons.lab'],
    defaults: { z: 1.6, showDistancesCurve: true },
    sliderSpec: { key: 'z', label: 'Redshift z', min: 0.1, max: 6.0, step: 0.1, unit: '' },
    toggleSpec: { key: 'showDistancesCurve', label: 'Plot D_A(z) Turnaround vs D_L(z)' },
    steps: [
      { title: '1. Space Stretches Waves (1+z)', text: 'As the universe expands from scale factor a = 1/(1+z) to a = 1 today, photon wavelengths stretch by exact ratio (1+z).' },
      { title: '2. Why Angular-Diameter D_A Turns Around', text: 'Slide Redshift z past 1.6: galaxies beyond z ≈ 1.6 emitted their light when they were physically CLOSER to Earth—so D_A(z) peaks and shrinks!' },
      { title: '3. Horizons vs Hubble Sphere', text: 'Exceeding Hubble speed v_rec = H·D > c does NOT trap light forever inside the Particle Horizon if H(t) drops over time.' },
    ],
    computeFrame(params, stepIdx, engine) {
      const z = Math.max(0.1, Math.min(6.0, Number(params.z ?? 1.6)));
      const d = engine.cosmology.cosmologicalDistances(z, 'planck-2018').value;
      return {
        kind: 'cosmos-expansion',
        stepIdx,
        z,
        a: 1 / (1 + z),
        dc_Gly: d.comovingDistance_Gly,
        da_Gly: d.angularDiameterDistance_Gly,
        dl_Gly: d.luminosityDistance_Gly,
        showDistancesCurve: Boolean(params.showDistancesCurve),
        tier: ACCURACY_TIERS.NUMERICAL_SIM,
        readout: `Planck 2018 @ z=${z.toFixed(1)} (a=${(1 / (1 + z)).toFixed(3)}): D_A=${d.angularDiameterDistance_Gly.toFixed(2)} Gly · D_C=${d.comovingDistance_Gly.toFixed(2)} Gly · D_L=${d.luminosityDistance_Gly.toFixed(2)} Gly`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'cosmos',
        subtab: params.showDistancesCurve ? 'distances' : 'expansion',
        busPatch: { activeWorkspace: 'cosmos', cosmoRedshift: Number(params.z ?? 1.6) },
      };
    },
  },

  // 12. OBSERVATORY: HR Diagram, Parallax & Exoplanet Transit Dip
  {
    id: 'observatory.hr-parallax',
    workspace: 'observatory',
    title: 'Reading HR Diagrams, Stellar Parallax & Exoplanet Transit Dips',
    objective: 'Learn the inverted temperature axis of HR diagrams, how Earth’s orbit sets stellar parallax distances, and how planet size drives transit brightness dips.',
    conclusion: 'Hot O/B stars sit on the left of the HR diagram while parallax gives d_pc = 1/p; when a planet crosses in front of its star, the blocked flux grows with the area ratio (R_p/R_*)².',
    exploreNext: [
      { label: 'Open Observatory HR Sky', helpId: 'observatory.stars.hr' },
      { label: 'Explore Exoplanet Lab', helpId: 'observatory.exoplanets.lab' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'obs-hr-transit',
    relatedHelpIds: ['observatory.stars.hr', 'observatory.exoplanets.lab'],
    defaults: { planetRatioPct: 10, transitMode: true },
    sliderSpec: { key: 'planetRatioPct', label: 'Planet / Star Radius (%)', min: 1, max: 20, step: 1, unit: '%' },
    toggleSpec: { key: 'transitMode', label: 'Toggle Transit Dip (off = HR Diagram)' },
    steps: [
      { title: '1. Hot Left, Cool Right on HR', text: 'Unlike ordinary plots, HR diagrams run Hot blue O/B stars on the LEFT and cool red stars on the RIGHT, sorting Giants vs Dwarfs.' },
      { title: '2. Parallax d = 1 / p (parsecs)', text: 'As Earth orbits the Sun, nearby stars shift against distant backgrounds by parallax angle p (arcsec) → d_pc = 1 / p.' },
      { title: '3. Measuring Invisible Planets', text: 'With Transit Dip ON, drag Planet/Star Radius %: brightness drop scales cleanly as (R_p / R_*)²!' },
    ],
    computeFrame(params, stepIdx) {
      const rpPct = Math.max(1, Math.min(20, Number(params.planetRatioPct ?? 10)));
      const rpOverRs = rpPct / 100;
      const depthPct = rpOverRs * rpOverRs * 100;
      return {
        kind: 'obs-hr-transit',
        stepIdx,
        rpPct,
        depthPct,
        transitMode: Boolean(params.transitMode),
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: params.transitMode
          ? `R_p/R_* = ${rpPct}% → Starlight transit dip ΔF = ${depthPct.toFixed(3)}%`
          : `HR Luminosity: L = 4π R² σ_SB T_eff⁴ (O/B hot left → M cool right)`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'observatory',
        subtab: params.transitMode ? 'exoplanets' : 'stars',
      };
    },
  },

  // 13. TIMEFLOW: Interactive 7-Step Exploration Intro
  {
    id: 'timeflow.observatory-intro',
    workspace: 'timeflow',
    title: 'TIMEFLOW Observatory Basics: Navigate, Focus, Time & Orbits',
    objective: 'Master orbiting or free-flying through 3D space, selecting and following bodies, synchronizing UTC→TDB time, exploring moon systems, and comparing worlds.',
    conclusion: 'Use Enhanced spheres to spot distant worlds quickly, switch to True 1:1 scale with reticles for honest proportions, and open Info ⓘ or Symplectic N-Body + 1PN mode whenever you want deeper physics.',
    exploreNext: [
      { label: 'Explore Moon Systems', helpId: 'timeflow.moons.explorer' },
      { label: 'Try Symplectic N-Body + 1PN', helpId: 'timeflow.nbody.sandbox' },
    ],
    accuracyClass: ACCURACY_TIERS.WEAK_FIELD_APPROX,
    diagramKind: 'timeflow-intro',
    relatedHelpIds: ['timeflow.viewport.nav', 'timeflow.explorer.camera', 'timeflow.selection.focus', 'timeflow.time.ephemeris', 'timeflow.moons.explorer', 'timeflow.dialogs.info'],
    defaults: { speedPow: 4, trueScale: false },
    sliderSpec: { key: 'speedPow', label: 'Time Acceleration 10^k', min: 0, max: 7, step: 1, unit: 'pow' },
    toggleSpec: { key: 'trueScale', label: 'Preview Honest 1:1 Scale Contrast' },
    steps: [
      { title: '1. Orbit or Free-Fly Camera', text: 'Drag 1-finger to orbit; pinch 2 fingers to zoom. Switch Free-Flight ON whenever you want continuous joystick/WASD travel across space.' },
      { title: '2. Select Any Celestial Body', text: 'Tap planets, moons, asteroids, comets, or spacecraft directly on the sky—or use Search / Select dropdowns below.' },
      { title: '3. Focus, Close-Up & Follow', text: 'Double-tap a body (or tap Focus / Close-Up) to frame it smoothly; enable Follow so the camera rides along with the orbiting world.' },
      { title: '4. Adjust Time Flow & Live UTC', text: 'Play forward or reverse from real-time 1× (live UTC→TAI→TT→TDB synchronization) up to decades/sec—or jump to historical dates!' },
      { title: '5. Explore Orbits, Retarded Light & Moons', text: 'Toggle Retarded Optical positions to see AU photon delay, turn Isolate Orbit ON, or enter Jupiter/Saturn moon hierarchies.' },
      { title: '6. Inspect Full Scientific Info ⓘ', text: 'Long-press any object (or tap Info ⓘ) for interior structure diagrams, orbital conic geometry, and real data provenance.' },
      { title: '7. Compare Worlds & Run What-If Physics', text: 'Open Compare to contrast scale bars side by side, or switch Simulation Mode to Symplectic N-Body + 1PN GR!' },
    ],
    computeFrame(params, stepIdx) {
      const pow = Math.max(0, Math.min(7, Number(params.speedPow ?? 4)));
      const speedMult = Math.pow(10, pow);
      const trueScale = Boolean(params.trueScale);
      return {
        kind: 'timeflow-intro',
        stepIdx,
        speedMult,
        trueScale,
        tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
        readout: `Step ${stepIdx + 1}/7 · Sim speed: ${speedMult.toLocaleString('en-US')}× · Scale: ${trueScale ? 'True 1:1 (reticles essential!)' : 'Enhanced spheres'}`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'timeflow',
        tfSpeed: Math.pow(10, Number(params.speedPow ?? 4)),
        tfScaleMode: params.trueScale ? 'true' : 'enhanced',
      };
    },
  },

  // 14. VERIFY: Benchmarks, Residuals & Float64 Precision
  {
    id: 'verify.precision-benchmarks',
    workspace: 'verify',
    title: 'Reading Benchmark Residuals & Spotlighting Float64 Cancellation',
    objective: 'Recognize how subtracting nearly equal Float64 numbers wipes out precision below 10⁻⁸—and how to read benchmark residual markers honestly.',
    conclusion: 'Rewriting 1 − √(1 − x) into x / (1 + √(1 − x)) preserves ~16 digits across all scales, while passing software benchmarks must always stay clearly separated from unverified hardware tests.',
    exploreNext: [
      { label: 'Open Numerical Precision Lab', helpId: 'verify.numerical.precision' },
      { label: 'Audit 85 Benchmarks', helpId: 'verify.benchmarks.suite' },
    ],
    accuracyClass: ACCURACY_TIERS.EXACT_MODEL,
    diagramKind: 'verify-precision',
    relatedHelpIds: ['verify.crossmenu.audit', 'verify.numerical.precision', 'verify.benchmarks.suite'],
    defaults: { expNeg: 12, showResidualsMode: false },
    sliderSpec: { key: 'expNeg', label: 'Tiny Input x = 10^(−k)', min: 2, max: 16, step: 1, unit: '−k' },
    toggleSpec: { key: 'showResidualsMode', label: 'Preview Log₁₀ Benchmark Residual Interpretation' },
    steps: [
      { title: '1. Why Naive Computer Arithmetic Breaks', text: 'Float64 stores ~16 decimal digits. Computing 1 − √(1 − x) directly subtracts two nearly equal numbers—erasing accuracy below x ~ 10⁻⁸!' },
      { title: '2. Rationalized Identities Save All 16 Digits', text: 'Drag Exponent k toward 16: naive 1 − √(1−x) collapses to ZERO retained digits while safe x / (1 + √(1−x)) holds ~16 digits!' },
      { title: '3. Reading Benchmark Residual Plots', text: 'Toggle Residual Preview: every benchmark bar must sit left of its gold tolerance marker—AND passing software tests never substitutes for unverified device hardware!' },
    ],
    computeFrame(params, stepIdx, engine) {
      const exp = -Math.max(2, Math.min(16, Number(params.expNeg ?? 12)));
      const an = engine.verify.analyzeNumericalAccuracy('rationalized-sqrt', exp).value;
      const pt = an.point;
      return {
        kind: 'verify-precision',
        stepIdx,
        exp,
        naiveDigits: pt.naiveDigitsRetained,
        safeDigits: pt.safeDigitsRetained,
        lostDigits: pt.naiveLostDigits,
        showResidualsMode: Boolean(params.showResidualsMode),
        tier: ACCURACY_TIERS.EXACT_MODEL,
        readout: `x = 10^${exp}: Naive keeps ${pt.naiveDigitsRetained.toFixed(1)}/16 dig (lost ${pt.naiveLostDigits.toFixed(1)}!) · Safe keeps ${pt.safeDigitsRetained.toFixed(1)}/16`,
      };
    },
    applyPayload(params) {
      return {
        workspace: 'verify',
        subtab: params.showResidualsMode ? 'benchmarks' : 'numerical',
        plotMode: params.showResidualsMode ? 'bench' : 'precision',
        numExp: -Math.max(2, Math.min(16, Number(params.expNeg ?? 12))),
      };
    },
  },
]);

export const TUTORIAL_BY_ID = Object.freeze(
  Object.fromEntries(TUTORIAL_SPECS.map((t) => [t.id, t])),
);
