/**
 * RelativMap v9.1.0 — Central Cross-Workspace Learning, Contextual Help,
 * Live Snapshot/Undo, Chart/Result Explaining & Discovery Experiment Wiring.
 */

import { HELP_BY_ID, CONTROL_TO_HELP_ID } from '../core/learning/help-catalog.js';
import { explainScienceResult, EXPLAIN_PROVENANCE, createExplainContext } from '../core/learning/discovery-catalog.js';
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

const GENERAL_CONCEPT_EXPLANATIONS = Object.freeze({
  atlas: {
    title: 'Atlas Earth Geodesy & Relativistic Timing (General Concept)',
    represents: 'Explores ellipsoidal Earth geometry (WGS84), 2D map projections, solar lighting, elevation clock shifts, and orbital timing offsets.',
    equation: 's_WGS84 = Vincenty geodesic,  Δf/f ≈ gΔh/c²,  Δτ/τ ≈ −v²/(2c²) + ΔΦ/c²',
    assumptions: 'General overview — no active result snapshot matches the current Atlas subtab/state.',
    accuracyTier: 'WEAK_FIELD_APPROX',
    chartAxes: ['WGS84 surface geodesic vs 3D interior chord', 'Latitude/Longitude projection grid or altitude potential'],
    chartLegend: ['Green arc = surface geodesic', 'Tissot circles = distortion comparison'],
    chartHowToRead: 'Switch to Explorer or Compare with Site A & B selected to generate an active numerical explanation.',
    nextExperimentTip: 'Select two cities in Explorer, or toggle GPS Drift / Height & Spin to inspect live results.',
  },
  velocity: {
    title: 'Special Relativity Kinematics (General Concept)',
    represents: 'Relates relative speed β = tanh η to time dilation γ = cosh η, Lorentz ruler contraction, Doppler shift, and Terrell–Penrose optical appearance.',
    equation: 'γ = cosh η,  L = L₀/γ,  s² = (cΔt)² − Δx²',
    assumptions: 'Flat Minkowski spacetime without gravity; no active result exists yet for the current subtab.',
    accuracyTier: 'EXACT_MODEL',
    chartAxes: ['Horizontal: Spatial coordinate x or speed β', 'Vertical: Time ct or Lorentz factor γ'],
    chartLegend: ['45° dashed lines = invariant light rays', 'Blue = Lab · Teal = Moving frame'],
    chartHowToRead: 'Run or adjust the active Velocity subtab controls to compute a live explanation tied to your parameters.',
    nextExperimentTip: 'Try increasing rapidity η > 1.0 or launching a Collision preset.',
  },
  gravity: {
    title: 'Gravitational Time Dilation & Curved Spacetime (General Concept)',
    represents: 'Compares clock ticking rates across gravitational potentials, black hole radii, Hafele–Keating flights, atmospheric muons, and light bending.',
    equation: 'Weak field: Δf/f ≈ ΔΦ/c² − v²/(2c²)  |  Exact static Schwarzschild: dτ/dt∞ = √(1 − r_s/r)',
    assumptions: 'General overview — open any Gravity lab calculation to replace this concept summary with live values.',
    accuracyTier: 'WEAK_FIELD_APPROX',
    chartAxes: ['Horizontal: Altitude, radial r/r_s, or impact parameter b', 'Vertical: Clock rate shift, spatial Flamm slice, or deflection angle'],
    chartLegend: ['Teal = relativistic prediction', 'Amber = threshold / photon sphere / GR reference'],
    chartHowToRead: 'No hardcoded sample values are substituted here; interact with the active subtab to compute live numbers.',
    nextExperimentTip: 'Select Clock Ladder, Spacetime, HK, Muons, Lensing, Eclipse, or Orbits to compute active physics.',
  },
  transit: {
    title: 'Relativistic Spaceflight & Twin Clocks (General Concept)',
    represents: 'Contrasts coordinate Earth travel time against onboard ship proper time under continuous acceleration, constant cruise, or light-time radio pings.',
    equation: 'τ_flip = (2c/a)·arcosh(1 + aD/(2c²))  |  Δt_Shapiro ≈ (4GM☉/c³) ln(4 r_E r_M / b²)',
    assumptions: 'General overview — no active mission or echo calculation is currently displayed on this subtab.',
    accuracyTier: 'HYPOTHETICAL',
    chartAxes: ['Horizontal: Trip progress or Minkowski x', 'Vertical: β(t), γ(t), or Earth time ct'],
    chartLegend: ['Blue = Earth frame', 'Teal = Ship proper time τ'],
    chartHowToRead: 'Switch to Voyages, Twin Lab, or Shapiro/Ping to compute a live mission explanation.',
    nextExperimentTip: 'Select a destination and drive in Voyages, or fire a live Moon echo in Shapiro/Ping.',
  },
  cosmos: {
    title: 'FLRW Expanding Universe (General Concept)',
    represents: 'Models homogeneous isotropic cosmic expansion, redshifts z, comoving/angular-diameter/luminosity distances, and observable horizons.',
    equation: 'H²/H₀² = Ω_r a⁻⁴ + Ω_m a⁻³ + Ω_k a⁻² + Ω_Λ a⁻³⁽¹⁺ʷ⁾',
    assumptions: 'General overview — compute or adjust the active FLRW model to inspect live distances and horizons.',
    accuracyTier: 'NUMERICAL_SIM',
    chartAxes: ['Horizontal: Redshift z or scale factor a', 'Vertical: FLRW distance (Gly) or density fraction Ω(a)'],
    chartLegend: ['Teal = D_A(z)', 'Blue = D_C(z)', 'Gold = D_L(z)'],
    chartHowToRead: 'Distance turnaround points depend on the active Ω_m, Ω_Λ, and w₀ parameters rather than fixed defaults.',
    nextExperimentTip: 'Switch presets or adjust z in Expansion / Distances / Compare to generate live results.',
  },
  observatory: {
    title: 'Astronomical Observatory & Catalog Analysis (General Concept)',
    represents: 'Explores real Gaia/Hipparcos stars, qualitative stellar evolution, exoplanet transits, galaxy resolution limits, compact objects, and multi-messenger events.',
    equation: 'L = 4π R² σ T_eff⁴,  ΔF/F ≈ (R_p/R_*)²,  θ_diff = 1.22 λ / D',
    assumptions: 'General overview — no active astronomical calculation matches the current subtab.',
    accuracyTier: 'EXACT_MODEL',
    chartAxes: ['HR: inverted T_eff (hot left) vs log L', 'Sky Sphere: RA/Dec ICRS coordinates'],
    chartLegend: ['Solid dots = real catalog objects', 'Dashed curves = model tracks'],
    chartHowToRead: 'Select a star, exoplanet, galaxy, compact object, or event to inspect live derived values.',
    nextExperimentTip: 'Switch to Stars, Exoplanets, Galaxies, Extremes, or Multi-Messenger to compute live diagnostics.',
  },
  timeflow: {
    title: 'TIMEFLOW 3D Ephemeris & N-Body Simulator (General Concept)',
    represents: 'Computes solar-system trajectories via UTC→TAI→TT→TDB atomic timescales, analytical ephemerides, or live symplectic N-body integration.',
    equation: 't_emit = t_sim − |r_target − r_obs|/c',
    assumptions: 'General overview — no active simulation frame snapshot is available yet.',
    accuracyTier: 'WEAK_FIELD_APPROX',
    chartAxes: ['XY Ecliptic plane = J2000 reference plane', 'Z = orbital inclination & spin axis'],
    chartLegend: ['Amber = Retarded optical light-lag', 'Cyan = True 1:1 sub-pixel reticle'],
    chartHowToRead: 'Start or refresh TIMEFLOW to inspect the active simulation epoch instead of the device wall clock.',
    nextExperimentTip: 'Jump to a historical/future date or toggle Symplectic N-Body + 1PN GR.',
  },
  verify: {
    title: 'Scientific Verification & Numerical Safety (General Concept)',
    represents: 'Audits cross-workspace consistency, IEEE-754 Float64 cancellation loss, dimensional analysis, and 85 published/analytical benchmarks.',
    equation: 'relErr = |v_computed − v_ref| / |v_ref| ≤ tolerance',
    assumptions: 'General overview — run an audit, benchmark pass, or precision sweep to view live values.',
    accuracyTier: 'EXACT_MODEL',
    chartAxes: ['Horizontal: Exponent 10^(−k) or Benchmark ID', 'Vertical: Retained digits (0..16) or log₁₀ relative error'],
    chartLegend: ['Teal = safe / PASS', 'Red = naive cancellation loss', 'Gold = tolerance bound'],
    chartHowToRead: 'Passing software checks validates mathematical fidelity inside stated assumptions, never physical device telemetry.',
    nextExperimentTip: 'Run Audit All Workspaces, Re-run Benchmarks, or sweep Exponent k in Numerical Precision.',
  },
});

function buildGeneralConceptFallback(workspaceId, mode = '', missingReason = '', revision = null) {
  const base = GENERAL_CONCEPT_EXPLANATIONS[workspaceId] || GENERAL_CONCEPT_EXPLANATIONS.verify;
  const ctx = createExplainContext({
    workspaceId,
    mode,
    provenance: EXPLAIN_PROVENANCE.GENERAL_CONCEPT,
    revision: Number.isInteger(revision) ? revision : 0,
    title: base.title,
    accuracyTier: base.accuracyTier,
    inputsUsed: 'None — general concept summary only (no active calculation substituted).',
    equation: base.equation,
    assumptions: base.assumptions,
    limitations: 'Does NOT report numerical outputs for an active user experiment; interact with the workspace to compute live values.',
    missingReason: missingReason || 'No active calculation result is currently available for this workspace mode/subtab.',
    nextExperimentTip: base.nextExperimentTip,
    chartAxes: base.chartAxes,
    chartLegend: base.chartLegend,
    chartHowToRead: base.chartHowToRead,
  });
  return explainScienceResult(ctx.title, {
    tier: ctx.accuracyTier,
    description: base.represents,
    assumptions: ctx.assumptions,
    sourceRef: ctx.sourceRef,
  }, {
    workspaceId: ctx.workspaceId,
    mode: ctx.mode,
    provenance: ctx.provenance,
    revision: ctx.revision,
    timestampMs: ctx.timestampMs,
    inputsUsed: ctx.inputsUsed,
    equation: ctx.equation,
    missingReason: ctx.missingReason,
    nextExperimentTip: ctx.nextExperimentTip,
    chartAxes: ctx.chartAxes,
    chartLegend: ctx.chartLegend,
    chartHowToRead: ctx.chartHowToRead,
    doesNotImply: ctx.limitations,
  });
}

/**
 * Generates plain-language explanations strictly from the active workspace's live
 * `getExplainContext()` contract — ZERO hardcoded calculations, ZERO stale/cross-workspace reuse.
 */
export function buildWorkspaceExplanation({ workspaceId, explainKey, views, engine, expectedRevision } = {}) {
  const view = views?.[workspaceId];
  const rawCtx = view?.getExplainContext?.() || null;

  if (!rawCtx) {
    return buildGeneralConceptFallback(workspaceId, view?.getLearningState?.()?.subtab || '', 'No active calculation snapshot exists for the current workspace view or subtab.');
  }

  // Reject cross-workspace mismatches strictly
  if (rawCtx.workspaceId && rawCtx.workspaceId !== workspaceId) {
    return buildGeneralConceptFallback(
      workspaceId,
      '',
      `Rejected mismatched result payload belonging to "${rawCtx.workspaceId}" instead of "${workspaceId}".`,
    );
  }

  // Reject stale revisions strictly when caller passes expectedRevision
  if (Number.isInteger(expectedRevision) && Number.isInteger(rawCtx.revision) && rawCtx.revision < expectedRevision) {
    return buildGeneralConceptFallback(
      workspaceId,
      rawCtx.mode || '',
      `Active state advanced to revision ${expectedRevision}; stale snapshot (rev ${rawCtx.revision}) was rejected.`,
      rawCtx.revision,
    );
  }

  if (rawCtx.provenance === EXPLAIN_PROVENANCE.GENERAL_CONCEPT || !rawCtx.insight) {
    return buildGeneralConceptFallback(workspaceId, rawCtx.mode || '', rawCtx.missingReason || '', rawCtx.revision);
  }

  const ins = rawCtx.insight;
  const prov = EXPLAIN_PROVENANCE[rawCtx.provenance] ? rawCtx.provenance : EXPLAIN_PROVENANCE.ACTIVE_CALCULATION;
  const contract = createExplainContext({
    workspaceId: rawCtx.workspaceId || workspaceId,
    mode: rawCtx.mode || '',
    provenance: prov,
    revision: rawCtx.revision,
    timestampMs: rawCtx.timestampMs,
    title: ins.title || `${workspaceId.toUpperCase()} Live Explanation`,
    accuracyTier: ins.tier || 'EXACT_MODEL',
    inputsUsed: rawCtx.inputsUsed || 'Current active workspace parameters.',
    formattedValue: rawCtx.formattedValue || ins.summary || '',
    unit: rawCtx.unit || 'SI / dimensionless',
    equation: ins.equation || '',
    assumptions: ins.assumptions || 'Standard active model assumptions apply.',
    limitations: ins.uncertainty || '',
    whyText: ins.why || '',
    metrics: ins.metrics || [],
    sourceRef: rawCtx.sourceRef || 'RelativMap Core Reference',
    nextExperimentTip: rawCtx.nextExperimentTip || '',
    chartAxes: rawCtx.chartAxes || [],
    chartLegend: rawCtx.chartLegend || [],
    chartHowToRead: rawCtx.chartHowToRead || '',
  });

  return explainScienceResult(contract.title, {
    tier: contract.accuracyTier,
    description: ins.summary || contract.whyText,
    assumptions: contract.assumptions,
    sourceRef: contract.sourceRef,
  }, {
    workspaceId: contract.workspaceId,
    mode: contract.mode,
    provenance: contract.provenance,
    revision: contract.revision,
    timestampMs: contract.timestampMs,
    displayValue: contract.formattedValue,
    unit: contract.unit,
    inputsUsed: contract.inputsUsed,
    equation: contract.equation,
    magnitudeNote: contract.whyText,
    metrics: contract.metrics,
    nextExperimentTip: contract.nextExperimentTip,
    doesNotImply: contract.limitations || undefined,
    chartAxes: contract.chartAxes,
    chartLegend: contract.chartLegend,
    chartHowToRead: contract.chartHowToRead,
    sourceRef: contract.sourceRef,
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
export function wireAllWorkspaceContextualTriggers({ containerMap, adaptiveMap, helpUI, onExplainKey }) {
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
        if (typeof onExplainKey === 'function') {
          onExplainKey(wsId, 'summary');
        } else if (typeof CustomEvent === 'function') {
          panelEl.dispatchEvent(new CustomEvent('rm-explain-trigger', { detail: { wsId, explainKey: 'summary' } }));
        } else {
          panelEl.dispatchEvent({ type: 'rm-explain-trigger', detail: { wsId, explainKey: 'summary' } });
        }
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
