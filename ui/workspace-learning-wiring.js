/**
 * RelativMap v9.1.0 — Central Cross-Workspace Learning, Contextual Help,
 * Live Snapshot/Undo, Chart/Result Explaining & Discovery Experiment Wiring.
 */

import { HELP_BY_ID, CONTROL_TO_HELP_ID } from '../core/learning/help-catalog.js';
import { explainScienceResult } from '../core/learning/discovery-catalog.js';
import { makeHelpButton, makeExplainButton } from './help-ui.js';

const WORKSPACE_ROOT_HELP = Object.freeze({
  atlas: 'atlas.workspace.overview',
  velocity: 'velocity.workspace.overview',
  gravity: 'gravity.ladder.controls',
  transit: 'transit.voyages.lab',
  cosmos: 'cosmos.expansion.lab',
  observatory: 'observatory.stars.hr',
  timeflow: 'timeflow.viewport.nav',
  verify: 'verify.crossmenu.audit',
});

/**
 * Resolves live subtab/mode/disabled awareness dynamically when user taps '?' inside any workspace.
 */
export function resolveLiveWorkspaceContext({ workspaceId, controlOrHelpId, views, engine }) {
  const view = views?.[workspaceId];
  const st = view?.getLearningState?.() || {};
  const busSnap = engine.bus.getSnapshot();

  if (workspaceId === 'atlas') {
    if (st.vpStageMode === 'geodesy' || st.subtab === 'geodesy') {
      return { activeContextKey: 'meridianSlice', modeLabel: 'WGS84 Meridian Slice (48× Visual Exaggeration)' };
    }
    if (st.projMode && st.projMode !== 'earth3d') {
      return { activeContextKey: 'earth2d', modeLabel: `2D Cartographic Projection (${st.projMode})` };
    }
    return { modeLabel: '3D WebGL Earth (WGS84 Geodesic Corridor)' };
  }

  if (workspaceId === 'velocity') {
    const rep = st.representationMode || busSnap.representationMode || 'MEASUREMENT';
    if (rep === 'OPTICAL') {
      return { activeContextKey: 'opticalTerrell', modeLabel: 'OPTICAL — Terrell–Penrose Pinhole Camera (β ≤ 0.985)' };
    }
    return { activeContextKey: 'measurementRuler', modeLabel: 'MEASUREMENT — Coordinate Ruler Frame (L = L₀/γ)' };
  }

  if (workspaceId === 'gravity') {
    if (st.subtab === 'spacetime') {
      if (st.spacetimeVisualMode === 'shadow') {
        return { activeContextKey: 'scaleShadow', modeLabel: 'Kerr Black Hole Scale-Shadow & ZAMO' };
      }
      if (st.flammView3D) {
        return { activeContextKey: 'well3d', modeLabel: '3D Flamm Embedding Surface (L5 Illustrative)' };
      }
    }
    return { modeLabel: `Gravity (${st.subtab || 'ladder'})` };
  }

  if (workspaceId === 'cosmos') {
    if (st.subtab === 'distances') {
      return { activeContextKey: 'distances', modeLabel: 'Cosmological Distances D_C / D_A / D_L' };
    }
    if (st.subtab === 'horizons') {
      return { activeContextKey: 'horizons', modeLabel: 'Cosmic Light Cone & Horizons' };
    }
    return { modeLabel: `Cosmos (${st.subtab || 'expansion'})` };
  }

  if (workspaceId === 'observatory') {
    if (st.starViewMode === 'sky') {
      return { activeContextKey: 'skySphere', modeLabel: '3D ICRS Celestial Sphere (RA/Dec + Parallax)' };
    }
    return { modeLabel: `Observatory (${st.subtab || 'stars'})` };
  }

  if (workspaceId === 'timeflow') {
    if (st.cameraMode === 'freeflight') {
      return { activeContextKey: 'freeFlight', modeLabel: 'Free-Flight 6-DOF Exploration Camera' };
    }
    if (st.scaleMode === 'true') {
      return { activeContextKey: 'trueScale', modeLabel: 'True 1:1 Physical Scale (Sub-Pixel Reticles)' };
    }
    if (controlOrHelpId === 'tf-moon-enter-btn' && !['earth', 'mars', 'jupiter', 'saturn', 'neptune'].includes(st.selectedId)) {
      return {
        isDisabled: true,
        disabledReason: `Selected body (${st.selectedId || 'none'}) does not host a moon system hierarchy; select Earth, Mars, Jupiter, Saturn, or Neptune first.`,
      };
    }
    return { modeLabel: `TIMEFLOW (${String(st.simMode || 'ephemeris').toUpperCase()})` };
  }

  if (workspaceId === 'verify') {
    if (st.plotMode === 'precision') {
      return { activeContextKey: 'precisionPlot', modeLabel: 'Float64 Cancellation Loss Curve' };
    }
    if (st.plotMode === 'bench-error') {
      return { activeContextKey: 'benchPlot', modeLabel: 'Benchmark Log₁₀ Residuals & Gold Tolerance' };
    }
    return { modeLabel: `Verify (${st.subtab || 'crossmenu'})` };
  }

  return { modeLabel: workspaceId.toUpperCase() };
}

/**
 * Generates plain-language result & active chart axis explanations ("Explain This Result / Chart").
 */
export function buildWorkspaceExplanation({ workspaceId, explainKey, views, engine }) {
  const busSnap = engine.bus.getSnapshot();
  const view = views?.[workspaceId];
  const st = view?.getLearningState?.() || {};

  if (workspaceId === 'atlas') {
    const gps = engine.gr.gpsClockComparison();
    if (explainKey === 'chart' && st.projMode && st.projMode !== 'earth3d') {
      return explainScienceResult('Atlas Map Projection & Geodesic Corridor', gps, {
        displayValue: `${st.projMode.toUpperCase()} projection · Tissot ${st.showTissot ? 'ON' : 'OFF'}`,
        unit: 'cartographic degrees / km',
        represents: 'A flat 2D projection of Earth geometry overlaid with WGS84 geodesics.',
        chartAxes: [
          'Longitude λ: −180° W to +180° E horizontal span.',
          'Latitude φ: Equator (0°) to polar circles (±66.56°) vertical span.',
        ],
        chartLegend: [
          'Green arc = true WGS84 geodesic corridor along Earth ellipsoid surface.',
          'Tissot circles = uniform-area reference circles revealing Mercator sec²(φ) stretching.',
        ],
        chartHowToRead: 'Notice how Mercator keeps angles right but inflates polar circles drastically; geodesics still follow exact shortest Earth curvature regardless of flat projection.',
      });
    }
    return explainScienceResult('Atlas GPS Relativistic Offset & Geodesic Summary', gps, {
      displayValue: st.gpsEinsteinOff === false
        ? '0.00 μs/day residual (Factory Offset −4.4647e-10 active)'
        : `+${gps.value.netUsPerDay.toFixed(2)} μs/day (+${(gps.value.uncorrectedDriftMPerDay / 1000).toFixed(2)} km/day drift)`,
      represents: 'Net difference between GPS satellite clock speed in orbit and ground atomic clocks on Earth’s W₀ geoid.',
      chartAxes: ['Green orbital ring = GPS 20,189 km orbit altitude shell', 'Pulse waves = c vs optical fiber propagation speed'],
      chartLegend: ['Amber = GR altitude speedup (+45.79 μs/d)', 'Blue = SR orbital motion slowdown (−7.21 μs/d)'],
      chartHowToRead: 'Switch Einstein OFF vs ON to verify how removing the factory synthesizer detuning builds up ~11.56 km of ranging drift per day.',
    });
  }

  if (workspaceId === 'velocity') {
    const eta = busSnap.rapidity || 0;
    const gRes = engine.sr.gammaFromRapidity(eta);
    return explainScienceResult('Special Relativity Kinematics & Diagram', gRes, {
      displayValue: `γ = ${gRes.value.gamma.toFixed(4)} · β = ${Math.tanh(eta).toFixed(5)}c`,
      represents: st.representationMode === 'OPTICAL'
        ? 'Pinhole-camera Terrell–Penrose visual projection accounting for photon arrival lag.'
        : 'Equal-time Lorentz coordinate measurement in the chosen inertial observer frame.',
      chartAxes: ['Horizontal: Spatial coordinate x (or rapidity η / velocity β curve)', 'Vertical: Lorentz dilation γ (switches to log scale above γ=50) or time ct'],
      chartLegend: ['45° amber dashed lines = invariant speed of light rays', 'Blue vs Teal = Rest Lab Frame vs Boosted Moving Frame'],
      chartHowToRead: 'Look at γ climbing nonlinearly near c; remember Ruler flattening and Camera rotation describe DIFFERENT measurement protocols.',
    });
  }

  if (workspaceId === 'gravity') {
    const h = st.ladderHeight_m ?? 20189000;
    const sc = engine.gr.schwarzschildClockRate(Math.max(1.05, 2.5), 1.0);
    return explainScienceResult('Gravity & Spacetime Clock Dilation', sc, {
      displayValue: st.subtab === 'ladder'
        ? `Target altitude ${(h / 1000).toFixed(2)} km (${st.ladderMode || 'orbital'})`
        : `Spin χ=${Number(st.spinChi || 0).toFixed(3)} · Subtab=${st.subtab || 'spacetime'}`,
      represents: 'Differential clock ticking rate caused by gravitational potential curvature plus circular orbital speed.',
      chartAxes: ['Horizontal: Altitude/Radial coordinate (r/r_s or height)', 'Vertical: Relative clock tick rate or Flamm spatial slice z(r)'],
      chartLegend: ['Teal curve = physical spatial slice / surviving relativistic cohort', 'Gold threshold = Photon sphere / ISCO / 1919 1.75″ GR deflection'],
      chartHowToRead: 'In Clock Ladder, circular speed wins below ~3,180 km (ISS loses −28.5 μs/d) while altitude wins above (GPS gains +38.57 μs/d).',
    });
  }

  if (workspaceId === 'transit') {
    const v = st.lastVoyageSnap;
    const br = engine.journeys.brachistochroneJourney(4.2465 * engine.constants.ly.value, (st.accelG || 1) * engine.constants.g0.value);
    return explainScienceResult('Relativistic Spaceflight Trajectory & Twin Clocks', br, {
      displayValue: v ? `Earth ${v.coordYr.toFixed(2)} yr vs Ship ${v.properYr.toFixed(2)} yr (peak ${v.peakBeta.toFixed(4)}c)` : undefined,
      represents: 'Coordinate Earth duration vs elapsed crew proper time during constant proper-acceleration flip-and-burn.',
      chartAxes: ['Horizontal: Trip distance D (or Minkowski space x)', 'Vertical: Relativistic velocity β(t), Lorentz γ(t), or Minkowski time ct'],
      chartLegend: ['Blue bars/lines = Earth inertial observer', 'Teal bars/lines = Ship crew onboard proper time τ'],
      chartHowToRead: 'Higher acceleration reaches larger peak γ near midpoint so ship clocks fall steadily behind Earth clocks.',
    });
  }

  if (workspaceId === 'cosmos') {
    const z = Number(busSnap.cosmoRedshift ?? 1.6);
    const d = engine.cosmology.cosmologicalDistances(z, busSnap.cosmoModelId || 'planck-2018');
    return explainScienceResult(`FLRW Cosmology (${busSnap.cosmoModelId || 'Planck 2018'}) at z=${z.toFixed(2)}`, d, {
      displayValue: `D_A=${d.value.angularDiameterDistance_Gly.toFixed(2)} Gly · D_C=${d.value.comovingDistance_Gly.toFixed(2)} Gly · D_L=${d.value.luminosityDistance_Gly.toFixed(2)} Gly`,
      represents: 'Integral cosmological distance measures and horizon boundaries under homogeneous expanding space.',
      chartAxes: ['Horizontal: Cosmological redshift z (linear or log 0..1100)', 'Vertical: Distance in Gigalightyears (Gly) or energy density fraction Ω(a)'],
      chartLegend: ['Teal = Angular Diameter D_A(z) (peaks near z≈1.6!)', 'Blue = Comoving D_C(z)', 'Gold = Luminosity Distance D_L(z)'],
      chartHowToRead: 'Notice D_A shrinks past z ≈ 1.6 because ancient galaxies were closer when emitting their light!',
    });
  }

  if (workspaceId === 'observatory') {
    const star = engine.astrophysics.getStar(busSnap.obsStarId || 'sun') || engine.astrophysics.stars[0];
    const lum = engine.astrophysics.stefanBoltzmannLuminosity(star.radius_solar * engine.constants.R_sun.value, star.teff_K);
    return explainScienceResult(`${star.name} & Observatory Diagram`, lum, {
      displayValue: `${star.spectralClass || 'Star'} · T_eff=${star.teff_K} K · d=${star.distance_pc} pc`,
      represents: st.starViewMode === 'sky'
        ? 'Real ICRS J2000 right ascension & declination positions of catalog stars and galaxies.'
        : 'Hertzsprung–Russell Stellar Luminosity vs Surface Temperature diagram.',
      chartAxes: st.starViewMode === 'sky'
        ? ['Longitude: Right Ascension (0h..24h)', 'Latitude: Declination (−90°..+90°)']
        : ['Horizontal (INVERTED!): Hot blue T_eff (LEFT) to cool red M stars (RIGHT)', 'Vertical: Log₁₀ Luminosity L / L☉'],
      chartLegend: ['Diagonal band = Main Sequence hydrogen-burning stars', 'Upper-right = Luminous red giants & supergiants', 'Lower-left = Compact faint white dwarfs'],
      chartHowToRead: 'Caution: HR axes run HOT-LEFT to COOL-RIGHT opposite standard charts! Toggle Celestial Sphere in Layers to see real sky constellations.',
    });
  }

  if (workspaceId === 'timeflow') {
    const b = engine.ephemeris.getBody(st.selectedId || 'earth') || { name: 'Earth', type: 'planet' };
    const tdb = engine.time.convertFromUnixMs(Date.now());
    return explainScienceResult(`TIMEFLOW 3D State: ${b.name}`, tdb, {
      displayValue: `${b.name} (${String(st.simMode || 'ephemeris').toUpperCase()}) · Scale=${String(st.scaleMode || 'enhanced').toUpperCase()}`,
      represents: '3D solar-system state solving atomic timescale UTC→TAI→TT→TDB + orbital mechanics.',
      chartAxes: ['XY Ecliptic plane = J2000 heliocentric (or SSB barycenter) orbital plane', 'Vertical Z = orbital inclination & tilted planetary spin axis'],
      chartLegend: ['Amber outer shell/ring = Retarded OPTICAL position lagged by R/c photon delay', 'Cyan reticle = Sub-pixel target locator in True 1:1 Scale mode'],
      chartHowToRead: 'Remember Free-Flight moves your viewing camera freely (>c allowed visually!), whereas Transit simulates physical onboard rocket clocks.',
    });
  }

  // Verify
  const an = engine.verify.analyzeNumericalAccuracy('rationalized-sqrt', -12);
  return explainScienceResult('Verification Audit & Float64 Precision Diagnostics', an, {
    displayValue: `Retained Digits: Naive=${an.value.point.naiveDigitsRetained.toFixed(1)}/16 vs Safe=${an.value.point.safeDigitsRetained.toFixed(1)}/16`,
    represents: 'Numerical precision, dimensional consistency, and published reference tolerance audit.',
    chartAxes: ['Horizontal: Exponent x = 10^(−k) or Benchmark ID', 'Vertical: Retained IEEE-754 decimal digits (0..16) or Log₁₀ Relative Error'],
    chartLegend: ['Teal = Cancellation-safe rationalized math / PASS bar', 'Red = Catastrophic naive Float64 subtraction loss', 'Gold tick = Maximum allowed relative tolerance'],
    chartHowToRead: 'For benchmarks to pass, every error bar must sit LEFT of its gold tolerance marker—and hardware Android WebView behavior stays UNVERIFIED offline.',
  });
}

/**
 * Declarative per-group contextual help anchors for multi-group cards and subtab panels
 * outside `.card`, ensuring every unrelated control group receives its own nearby `?` trigger.
 */
const GROUP_HELP_ANCHORS = Object.freeze({
  atlas: [
    { selector: '#atlas-vp-mode-row', helpId: 'atlas.workspace.overview', label: '3D / 2D Globe View & Tier', position: 'header' },
    { selector: '#atlas-tissot-btn', helpId: 'atlas.projections.mode', label: 'Map Projection & Tissot', position: 'parent-before' },
    { selector: '#atlas-tap-card', helpId: 'atlas.pin.custom', label: 'Custom Tapped Pin', position: 'prepend' },
    { selector: '#atlas-gps-controls', helpId: 'atlas.gps.drift', label: 'GPS Relativistic Clock Drift', position: 'prepend' },
    { selector: '#atlas-height-controls', helpId: 'atlas.altitude.sliders', label: 'Altitude Clock Comparison', position: 'prepend' },
    { selector: '#atlas-send-velocity', helpId: 'atlas.compare.results', label: 'Cross-Workspace Bridges & Export', position: 'parent-before' },
  ],
  velocity: [
    { selector: '#v-panel-motion', helpId: 'velocity.workspace.overview', label: 'Motion: Ruler vs Terrell Camera', position: 'prepend' },
    { selector: '#vel-send-gravity-muon', helpId: 'velocity.addition.panel', label: 'Cross-Lab Handoff', position: 'parent-before' },
    { selector: '#v-panel-lightclock', helpId: 'velocity.lightclock.lab', label: 'Dual-Frame Light Clock Controls', position: 'prepend' },
    { selector: '#v-panel-doppler', helpId: 'velocity.doppler.lab', label: 'Doppler & Aberration Controls', position: 'prepend' },
    { selector: '#v-panel-spacetime', helpId: 'velocity.spacetime.minkowski', label: 'Spacetime Boost & Andromeda', position: 'prepend' },
    { selector: '#v-panel-collisions', helpId: 'velocity.collisions.lab', label: 'Relativistic Collision Controls', position: 'prepend' },
  ],
  cosmos: [
    { selector: '#cos-panel-distances .card .card-header', helpId: 'cosmos.distances.lab', label: 'Cosmological Distances D(z)', position: 'header' },
    { selector: '#cos-redshift-card .card-header', helpId: 'cosmos.distances.lab', label: 'Redshift & Spectral Shift', position: 'header' },
    { selector: '#cos-verify-btn', helpId: 'cosmos.model.redshift', label: 'Model Audit & Verify Bridge', position: 'parent-before' },
  ],
  timeflow: [
    { selector: '#tf-stage-quickbar', helpId: 'timeflow.selection.focus', label: 'Quick Focus, Track & Object Actions', position: 'before' },
    { selector: '#tf-session-banner', helpId: 'timeflow.nbody.sandbox', label: 'Saved Simulation Session', position: 'prepend' },
    { selector: '#tf-gfx-controls', helpId: 'timeflow.viewport.nav', label: 'Graphics Tier & Camera Sensitivity', position: 'before' },
    { selector: '#tf-nbody-card', helpId: 'timeflow.nbody.sandbox', label: 'Symplectic N-Body & Rogue Sandbox', position: 'prepend' },
  ],
});

function makeGroupHeadRow(helpId, label, helpUI) {
  const row = document.createElement('div');
  row.className = 'rm-help-group-head';
  const span = document.createElement('span');
  span.textContent = label;
  const btn = makeHelpButton(helpId, `Help: ${HELP_BY_ID[helpId]?.title || label}`, 'rm-help-q--inline', 'group');
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    helpUI.openHelp(helpId);
  });
  row.appendChild(span);
  row.appendChild(btn);
  return row;
}

function insertGroupAnchor(panelEl, spec, helpUI) {
  const target = panelEl.querySelector?.(spec.selector);
  if (!target) return false;
  if (spec.position === 'header') {
    if (target.querySelector?.(`[data-help="${spec.helpId}"]`)) return false;
    const btn = makeHelpButton(spec.helpId, `Help: ${HELP_BY_ID[spec.helpId]?.title || spec.label}`, '', 'group');
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      helpUI.openHelp(spec.helpId);
    });
    target.appendChild(btn);
    return true;
  }
  const container = spec.position === 'prepend' ? target : spec.position === 'parent-before' ? target.parentElement?.parentElement : target.parentElement;
  const refNode = spec.position === 'prepend' ? target.firstChild : spec.position === 'parent-before' ? target.parentElement : target;
  if (!container) return false;
  if (container.querySelector?.(`.rm-help-group-head [data-help="${spec.helpId}"]`)) return false;
  const row = makeGroupHeadRow(spec.helpId, spec.label, helpUI);
  if (refNode && typeof container.insertBefore === 'function') {
    container.insertBefore(row, refNode);
  } else {
    container.appendChild(row);
  }
  return true;
}

/**
 * Automatically injects contextual `?` help triggers onto workspace section cards and viewports
 * using DATA-DRIVEN lookup against CONTROL_TO_HELP_ID plus explicit GROUP_HELP_ANCHORS.
 */
export function wireAllWorkspaceContextualTriggers({ containerMap, adaptiveMap, helpUI }) {
  for (const [wsId, panelEl] of Object.entries(containerMap)) {
    if (!panelEl) continue;
    helpUI.attachWorkspaceRoot(panelEl, wsId);

    // 1. Add workspace overview `?` right inside Adaptive Controls Sheet bar (without touching canvas stage!)
    const sheetBarTitle = panelEl.querySelector?.('.rm-sheet-bar .rm-sheet-title');
    if (sheetBarTitle && WORKSPACE_ROOT_HELP[wsId] && !sheetBarTitle.querySelector?.('.rm-help-q')) {
      const btn = makeHelpButton(WORKSPACE_ROOT_HELP[wsId], `Help for ${wsId} workspace`, '', 'workspace');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        helpUI.openHelp(WORKSPACE_ROOT_HELP[wsId]);
      });
      sheetBarTitle.appendChild(btn);
    }

    // 2. Apply explicit per-group anchors FIRST so multi-group cards & outside-card panels expose exact triggers
    for (const spec of GROUP_HELP_ANCHORS[wsId] || []) {
      insertGroupAnchor(panelEl, spec, helpUI);
    }

    // 3. Scan every .card and add its dominant header `?` only if no header trigger already exists
    const cards = panelEl.querySelectorAll?.('.card') || [];
    for (const card of cards) {
      const header = card.querySelector?.('.card-header');
      if (!header || header.querySelector?.('.rm-help-q') || header.querySelector?.('[data-help]')) continue;
      const childrenWithId = card.querySelectorAll?.('[id]') || [];
      let matchedHelpId = null;
      for (const node of childrenWithId) {
        if (CONTROL_TO_HELP_ID[node.id]) {
          matchedHelpId = CONTROL_TO_HELP_ID[node.id];
          break;
        }
      }
      if (!matchedHelpId) continue;
      const btn = makeHelpButton(matchedHelpId, `Help: ${HELP_BY_ID[matchedHelpId]?.title || matchedHelpId}`, '', 'group');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        helpUI.openHelp(matchedHelpId);
      });
      header.appendChild(btn);
    }

    // 4. Inject an "Explain" button into Adaptive Sheet Bar cleanly
    const sheetBar = panelEl.querySelector?.('.rm-sheet-bar');
    if (sheetBar && !sheetBar.querySelector?.('.rm-explain-btn')) {
      const expBtn = makeExplainButton('summary', 'Explain Result');
      expBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        // Will bubble or trigger directly via attached onExplainKey in app.js
        panelEl.dispatchEvent({ type: 'rm-explain-trigger', detail: { wsId, explainKey: 'summary' } });
      });
      sheetBar.appendChild(expBtn);
    }
  }
}

/**
 * Captures and restores lightweight reversible state snapshots per workspace
 * so Tutorial "Try in Live Workspace" offers a clean 1-tap Undo without losing user work.
 */
export function captureWorkspaceSnapshot({ workspaceId, views, engine }) {
  const busSnap = engine.bus.getSnapshot();
  const v = views?.[workspaceId];
  const st = v?.getLearningState?.() || {};
  return {
    workspaceId,
    busPatch: {
      activeWorkspace: busSnap.activeWorkspace,
      originId: busSnap.originId,
      destId: busSnap.destId,
      rapidity: busSnap.rapidity,
      representationMode: busSnap.representationMode,
      cosmoModelId: busSnap.cosmoModelId,
      cosmoRedshift: busSnap.cosmoRedshift,
      tfBodyId: busSnap.tfBodyId,
      tfScaleMode: busSnap.tfScaleMode,
    },
    viewState: st,
  };
}

export function applyWorkspaceLearningPayload({ payload, views, engine }) {
  if (!payload || !payload.workspace) return false;
  const ws = payload.workspace;
  const v = views?.[ws];
  engine.bus.publish({
    ...(payload.busPatch || {}),
    activeWorkspace: ws,
  });
  if (v?.setSubtab && payload.subtab) {
    v.setSubtab(payload.subtab);
  }
  if (v?.applyLearningAction) {
    v.applyLearningAction(payload);
  }
  return true;
}

export function restoreWorkspaceSnapshot({ workspaceId, snapshot, views, engine }) {
  if (!snapshot) return false;
  if (snapshot.busPatch) {
    engine.bus.publish(snapshot.busPatch);
  }
  const v = views?.[workspaceId];
  const vs = snapshot.viewState || {};
  if (v?.setSubtab && vs.subtab) {
    v.setSubtab(vs.subtab);
  }
  if (v?.applyLearningAction) {
    v.applyLearningAction({
      subtab: vs.subtab,
      projection: vs.projMode,
      tissot: vs.showTissot,
      atlasLayerMode: vs.layer,
      einsteinOn: vs.gpsEinsteinOff !== undefined ? !vs.gpsEinsteinOff : undefined,
      gpsDays: vs.gpsDays,
      motionMode: vs.representationMode,
      spacetimeMode: vs.spacetimeMode,
      presetHeight_m: vs.ladderHeight_m,
      orbital: vs.ladderMode ? vs.ladderMode === 'orbital' : undefined,
      accelG: vs.accelG,
      bodyId: vs.selectedId,
      tfScaleMode: vs.scaleMode,
      simMode: vs.simMode,
      plotMode: vs.plotMode,
    });
  }
  return true;
}
