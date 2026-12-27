/**
 * Workspace 3: Gravity & Spacetime Lab (Stage 2 Full Implementation).
 * Sub-tabs:
 *  - Ladder:          Vertical Clock Ladder (1 mm -> GEO) + Home comparison + Geoid Paradox
 *  - Spacetime:       Compact objects (Earth -> M87*) + Flamm's paraboloid slice + scale card
 *  - Hafele-Keating:  Idealized equatorial GR/SR/Net simulator vs 1971 observed error bands
 *  - Muons:           Atmospheric survival column vs Frisch-Smith (1963)
 */

import { createSpacetimeRenderer } from '../render/spacetime-canvas.js';
import { createOpticsRenderer } from '../render/optics-canvas.js';
import { createGravityClocksRenderer } from '../render/gravity-clocks-canvas.js';
import { createMuonRenderer } from '../render/muon-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { buildGravityCardSpec } from './gravity-export.js';
import { normalizeGravityHandoff, resolveLegacyGravityPatch } from '../core/gravity-handoff.js';
import { buildObservatoryIntentFromGravity } from '../core/observatory-handoff.js';
import { buildCosmosIntentFromGravity } from '../core/cosmos-handoff.js';
import { buildAtlasIntentFromGravity } from '../core/atlas-handoff.js';
import { buildVerifyIntentFromWorkspace } from '../core/verify-handoff.js';
import { escapeHtml } from './badges.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';
import {
  VIEWPORT_MODES,
  createLayerManager,
  createExperimentStateManager,
  createParameterScheduler,
} from '../core/interaction-engine.js';

const LADDER_PRESETS = [
  { id: 'jila', label: '1 mm (JILA)', h: 0.001, orbital: false },
  { id: 'nist', label: '33 cm (NIST)', h: 0.33, orbital: false },
  { id: 'burj', label: 'Burj 828 m', h: 828, orbital: false },
  { id: 'everest', label: 'Everest', h: 8848.86, orbital: false },
  { id: 'plane', label: 'Jet 10 km', h: 10000, orbital: false },
  { id: 'iss', label: 'ISS 408 km', h: 408000, orbital: true },
  { id: 'gpa', label: 'GP-A 10,224 km', h: 10224000, orbital: false, pureGr: true },
  { id: 'gps', label: 'GPS 20,189 km', h: 20189000, orbital: true },
  { id: 'geo', label: 'GEO 35,793 km', h: 35793000, orbital: true },
];

const SCALE_COMPARISONS = {
  earth: 'Coin-sized (~8.87 mm radius) — Earth compressed smaller than a marble!',
  sun: 'Town-sized (~2.95 km radius) — fits inside a single city district.',
  'white-dwarf-ref': 'Small-hill radius (~1.77 km) — packed inside 7,000 km sphere.',
  'neutron-star-ref': 'r_s = 4.13 km inside a 10 km star (compactness ~41%!).',
  'sgr-a-star': 'r_s ~ 0.085 AU (~12.7M km) — fits inside Mercury’s orbit (~0.39 AU).',
  'm87-star': 'r_s ~ 128 AU — over 4× wider than Neptune’s orbit (~30 AU)!',
  'custom-bh': 'Custom Schwarzschild mass scaled against Solar GM (e.g. 10^8 M_sun ≈ Interstellar Gargantua scale!).',
};

function getShadowScaleReference(bodyId, rs_m, constants) {
  const AU = constants.AU.value;
  switch (bodyId) {
    case 'earth':
      return { refRatio: 0.012 / rs_m, refLabel: 'Standard coin (~12 mm half-width)' };
    case 'sun':
      return { refRatio: 5000 / rs_m, refLabel: 'City sector (5 km ring)' };
    case 'white-dwarf-ref':
      return { refRatio: 5000 / rs_m, refLabel: 'City sector (5 km vs 1.77 km r_s)' };
    case 'neutron-star-ref':
      return { refRatio: 10000 / rs_m, refLabel: '10 km NS surface (~2.42 r_s)' };
    case 'sgr-a-star':
      return { refRatio: (0.387 * AU) / rs_m, refLabel: 'Mercury orbit (~0.39 AU ~ 4.55 r_s)' };
    case 'm87-star':
      return { refRatio: (30.07 * AU) / rs_m, refLabel: 'Neptune orbit (~30.1 AU ~ 0.23 r_s)' };
    case 'custom-bh':
      return rs_m > AU * 0.05
        ? { refRatio: AU / rs_m, refLabel: `1 AU Earth orbit (${(AU / rs_m).toFixed(2)} r_s)` }
        : { refRatio: 5000 / rs_m, refLabel: `5 km city ring (${(5000 / rs_m).toFixed(2)} r_s)` };
    default:
      return { refRatio: 2.5, refLabel: '2.5 r_s reference' };
  }
}

export function mountGravityView(container, { engine, inspector, toast, exportDialog }) {
  const isRealBrowser = typeof window !== 'undefined' && typeof window.innerWidth === 'number';
  let isDestroyed = false;

  container.innerHTML = `
    <div id="g-banner-host">
      <div id="gl-handoff-banner" class="scenario-banner" style="display:none;margin-bottom:8px;"></div>
    </div>
    <div class="subtab-row wrap-7" role="tablist" aria-label="Gravity Lab modules">
      <button type="button" class="subtab-btn active" data-gsub="ladder">Clock Ladder</button>
      <button type="button" class="subtab-btn" data-gsub="spacetime">Spacetime</button>
      <button type="button" class="subtab-btn" data-gsub="hk">Hafele-Keat.</button>
      <button type="button" class="subtab-btn" data-gsub="muons">Muons</button>
      <button type="button" class="subtab-btn" data-gsub="lensing">Lensing</button>
      <button type="button" class="subtab-btn" data-gsub="eclipse">Eclipse 1919</button>
      <button type="button" class="subtab-btn" data-gsub="orbits">Orbits &amp; NS</button>
    </div>

    <div id="g-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div id="g-stage-ladder" class="canvas-stage clock-stage pan-y-stage">
        <canvas id="clock-lab-canvas" aria-label="Side-by-side Reference and Probe gravitational clock dial simulation"></canvas>
      </div>
      <div id="g-stage-spacetime" class="canvas-stage spacetime-stage pan-y-stage" style="display:none;">
        <canvas id="spacetime-canvas" aria-label="Flamm paraboloid spatial slice and compact object radii"></canvas>
      </div>
      <div id="g-stage-hk" class="canvas-stage spacetime-stage pan-y-stage" style="display:none;">
        <canvas id="hk-canvas" aria-label="Hafele-Keating GR, SR, and Net drift chart"></canvas>
      </div>
      <div id="g-stage-muons" class="canvas-stage muon-canvas-stage pan-y-stage" style="display:none;">
        <canvas id="muon-canvas" aria-label="Deterministic cosmic-ray muon atmospheric survival cohort"></canvas>
      </div>
      <div id="g-stage-lensing" class="canvas-stage spacetime-stage" style="display:none;">
        <canvas id="lensing-canvas" aria-label="Draggable point-mass weak-field gravitational lensing grid"></canvas>
      </div>
      <div id="g-stage-eclipse" class="canvas-stage spacetime-stage pan-y-stage" style="display:none;">
        <canvas id="eclipse-canvas" aria-label="Eddington 1919 solar eclipse star shift comparison"></canvas>
      </div>
      <div id="g-stage-orbits" class="canvas-stage spacetime-stage pan-y-stage" style="display:none;">
        <canvas id="orbits-canvas" aria-label="Schwarzschild RK4 rosette orbit precession vs Newtonian ellipse"></canvas>
      </div>
    </div>

    <div id="g-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Choose a Gravity tool:</strong> Clock Ladder (Earth heights &amp; orbits), Spacetime (black holes), Hafele&ndash;Keating (1971 flights), Muons (cosmic rays), Lensing, Eclipse 1919, or Orbits &amp; Neutron Star bending.</li>
      </ul>

      <div id="g-panel-ladder" class="list-stack"></div>
      <div id="g-panel-spacetime" class="list-stack" style="display:none;">
        <div id="g-spacetime-controls" class="list-stack"></div>
      </div>
      <div id="g-panel-hk" class="list-stack" style="display:none;">
        <div id="g-hk-controls" class="list-stack"></div>
      </div>
      <div id="g-panel-muons" class="list-stack" style="display:none;"></div>
      <div id="g-panel-lensing" class="list-stack" style="display:none;">
        <div id="g-lensing-controls" class="list-stack"></div>
      </div>
      <div id="g-panel-eclipse" class="list-stack" style="display:none;">
        <div id="g-eclipse-controls" class="list-stack"></div>
      </div>
      <div id="g-panel-orbits" class="list-stack" style="display:none;">
        <div id="g-orbits-controls" class="list-stack"></div>
      </div>

      <div class="btn-row">
        <button type="button" class="btn btn-primary" id="g-export-card">Export Active Sub-Tab Card (1080×1920)</button>
      </div>
    </div>
  `;

  const bannerHost = container.querySelector('#g-banner-host');
  const subtabsRow = container.querySelector('.subtab-row.wrap-7');
  const viewportWrap = container.querySelector('#g-viewport-stage-wrap');
  const controlsStack = container.querySelector('#g-controls-stack');
  const subStages = {
    ladder: container.querySelector('#g-stage-ladder'),
    spacetime: container.querySelector('#g-stage-spacetime'),
    hk: container.querySelector('#g-stage-hk'),
    muons: container.querySelector('#g-stage-muons'),
    lensing: container.querySelector('#g-stage-lensing'),
    eclipse: container.querySelector('#g-stage-eclipse'),
    orbits: container.querySelector('#g-stage-orbits'),
  };

  const ladderEl = container.querySelector('#g-panel-ladder');
  const spacetimePanel = container.querySelector('#g-panel-spacetime');
  const spacetimeControls = container.querySelector('#g-spacetime-controls');
  const hkPanel = container.querySelector('#g-panel-hk');
  const hkControls = container.querySelector('#g-hk-controls');
  const muonsEl = container.querySelector('#g-panel-muons');
  const lensingPanel = container.querySelector('#g-panel-lensing');
  const lensingControls = container.querySelector('#g-lensing-controls');
  const eclipsePanel = container.querySelector('#g-panel-eclipse');
  const eclipseControls = container.querySelector('#g-eclipse-controls');
  const orbitsPanel = container.querySelector('#g-panel-orbits');
  const orbitsControls = container.querySelector('#g-orbits-controls');

  const flammRenderer = createSpacetimeRenderer(container.querySelector('#spacetime-canvas'), {
    onRadiusDrag(rRatio) {
      radiusSliderVal = Math.max(0, Math.min(1000, Math.round((Math.log(Math.max(1.01, Math.min(100, rRatio)) / 1.01) / Math.log(100 / 1.01)) * 1000)));
      stSlider.value = String(radiusSliderVal);
      renderSpacetime();
    },
  });
  const hkRenderer = createSpacetimeRenderer(container.querySelector('#hk-canvas'));
  let lensSrcX = 0.45;
  let lensSrcY = 0.0;
  let lensMassMult = 1.0;
  let lensAstroId = 'galaxy-macrolens';
  const ASTRO_LENSES = [
    { id: 'galaxy-macrolens', name: 'Galaxy Lens (1e12 Msun @ 1/2 Gpc)', solarMass: 1e12, dL_pc: 1e9, dS_pc: 2e9 },
    { id: 'flrw-cosmos-lens', name: 'FLRW Cosmological Lens (1e12 M☉ @ zL=0.5, zS=Bus)', solarMass: 1e12, flrw: true },
    { id: 'cluster-abell', name: 'Galaxy Cluster (1e14 Msun @ 0.8/2 Gpc)', solarMass: 1e14, dL_pc: 8e8, dS_pc: 2e9 },
    { id: 'star-microlens', name: 'Solar Star (1 Msun @ 4/8 kpc)', solarMass: 1, dL_pc: 4000, dS_pc: 8000 },
  ];
  let showEclipseGR = true;
  let showEclipseNewton = true;
  let eclipseProbeB = 1.15;
  let eclipseProbeAngle = 0.35;
  let eclipseExag = 600;
  let eclipseDragLocked = false;
  let stDragLocked = false;
  let hkProgressFrac = 1.0;
  let cachedHkLegsKey = '';
  let cachedHkLegsReport = null;
  let hkMultiLegEvalCount = 0;
  let orbitEll = 3.8;
  let orbitEcc = 0.3;
  let gwPresetId = 'gw150914';
  let gwSepOverRs = 3.0;
  let gwDistMpc = 410;
  const GW_PRESETS = [
    { id: 'gw150914', label: 'GW150914 (36+29 M☉)', m1: 36, m2: 29, defaultSepRs: 3.0, defaultDistMpc: 410 },
    { id: 'gw170817', label: 'GW170817 NS (1.46+1.27 M☉)', m1: 1.46, m2: 1.27, defaultSepRs: 3.5, defaultDistMpc: 40 },
    { id: 'hulse-taylor', label: 'Hulse-Taylor Pulsar (1.44+1.39 M☉)', m1: 1.44, m2: 1.39, defaultSepRs: 230000, defaultDistMpc: 0.0064 },
  ];
  const lensingRenderer = createOpticsRenderer(container.querySelector('#lensing-canvas'), engine.lensing, {
    onLensDrag(sx, sy) {
      lensSrcX = sx;
      lensSrcY = sy;
      renderLensing();
    },
  });
  const eclipseRenderer = createOpticsRenderer(container.querySelector('#eclipse-canvas'), engine.lensing, {
    onEclipseDrag(b, angle) {
      eclipseProbeB = b;
      eclipseProbeAngle = angle;
      geclBSlider.value = String(Math.round(eclipseProbeB * 100));
      renderEclipse();
    },
  });
  const orbitsRenderer = createOpticsRenderer(container.querySelector('#orbits-canvas'), engine.lensing);

  let activeSub = 'ladder';
  let ladderScenario = 'earth'; // 'earth' | 'body' | 'neutron-star' | 'black-hole'
  let ladderMaxH_m = 4e7; // expands dynamically for Moon / outer-moon orbital handoffs
  let clockTimeScale = 86400; // default 1 day/s for Earth/Body; switches to 1 s/s for strong-field
  let clockCompactRatio = 2.5; // r / r_s for NS / BH Clock Lab scenarios
  let activeHandoffBody = null; // normalized body from Timeflow / Observatory
  let bodyProbeAlt_m = null; // null = exact handoff surface/orbit; finite = user-swept probe height
  let atlasAltitudePair = null; // { altA_m, altB_m, labelA, labelB }
  let cosmosLensOverride = null; // { zLens, zSource, lensSolarMass, modelId } from Cosmos bridge
  let externalSpacetimeBody = null; // preserves spinChi, radius_m, exact name/source for Spacetime tab
  let spacetimeVisualMode = 'flamm'; // 'flamm' | 'shadow'
  let flammView3D = true; // Interactive 3D Flamm well vs flat 2D radial slice
  let customBhMassSolar = 1e8; // 100M solar masses (supermassive BH preset)
  let spinChi = 0; // Kerr spin parameter chi in [0, 0.998]
  let ladderHeight_m = 20189000; // start on GPS
  let ladderMode = 'orbital'; // 'static' | 'orbital'
  let selectedBodyId = 'neutron-star-ref';
  let radiusSliderVal = 280; // maps log10(r/rs) from 1.01 -> 100
  let hkDirection = 'east';
  let hkAltitude_m = 10000;
  let hkAirspeed_ms = 250;
  let hkLatitude_deg = 0;
  let hkMode = 'single'; // 'single' | 'multileg'
  let hkLegs = [
    { label: 'Transatlantic East (39°N)', altitude_m: 10000, airspeed_ms: 245, latitude_deg: 39, heading_deg: 90, duration_s: 12 * 3600 },
    { label: 'Eurasian Trunk (32°N)', altitude_m: 9500, airspeed_ms: 235, latitude_deg: 32, heading_deg: 95, duration_s: 14 * 3600 },
    { label: 'Pacific Return (36°N)', altitude_m: 10500, airspeed_ms: 250, latitude_deg: 36, heading_deg: 85, duration_s: 15 * 3600 },
  ];
  let muonHeight_m = 1917;
  let muonBeta = 0.994;
  let muonTau0_us = 2.2;
  let muonCohortSize = 100;
  let muonFrame = 'earth';
  let extVisualMode = 'orbits'; // 'orbits' | 'ns-bending' | 'gw-waveform'
  let orbitCursorFrac = -1;
  let cachedOrbitKey = '';
  let cachedGrOrb = null;
  let cachedNwOrb = null;
  let orbitEvalCount = 0;
  let nsCompactness = 0.413; // 1.4 M_sun, 10 km canonical NS
  let gwWideLogScale = false; // false: 3..300 linear (stage17 contract); true: 3..300,000 log10
  let syncingLayerFromUi = false;
  let lastLadderSnap = null;
  let explainRev = 0;
  let lastSpacetimeSnap = null;
  let lastHkSnap = null;
  let lastMuonSnap = null;
  let lastLensingSnap = null;
  let lastEclipseSnap = null;
  let lastOrbitsSnap = null;

  const layerManager = createLayerManager([
    {
      id: 'flamm-slice',
      label: 'Flamm Spatial Slice z(r)',
      description: 'Equatorial t=const Schwarzschild embedding slice — NOT a Newtonian gravity funnel.',
      dataSource: 'Flamm (1916) / Schwarzschild Metric',
      tier: 'EDUCATIONAL_VISUAL',
      exclusiveGroup: 'bh-view',
      defaultActive: true,
      opacityAdjustable: true,
      defaultOpacity: 1.0,
    },
    {
      id: 'scale-shadow',
      label: 'Scale-Shadow Ring Overlay',
      description: 'Hypothetical size comparison against b_crit = 2.598 r_s shadow disk & ZAMO swirl.',
      dataSource: 'Schwarzschild / Kerr (1963)',
      tier: 'HYPOTHETICAL',
      exclusiveGroup: 'bh-view',
      defaultActive: false,
    },
    {
      id: 'grav-field',
      label: 'Radial Gravity & Bending Vectors',
      description: 'Newtonian -GM/r² and thin-lens α(θ) vector field overlay (Flamm, Lensing, Orbits).',
      dataSource: 'Newtonian Inverse-Square / Thin-Lens Approx',
      tier: 'WEAK_FIELD_APPROX',
      defaultActive: false,
      opacityAdjustable: true,
      defaultOpacity: 0.7,
    },
    {
      id: 'lens-grid',
      label: 'Lensed Background Source Grid',
      description: 'Reference sky lattice warped via point-mass inverse thin-lens ray mapping.',
      dataSource: 'Thin-Lens Ray Map',
      tier: 'WEAK_FIELD_APPROX',
      defaultActive: true,
      opacityAdjustable: true,
      defaultOpacity: 0.36,
    },
    {
      id: 'curve-gr',
      label: 'GR Rosette & Light Bending',
      description: 'Relativistic RK4 Binet rosette orbit and 4GM/(c²b) solar limb deflection.',
      dataSource: 'RK4 Binet Geodesic / Dyson-Eddington',
      tier: 'NUMERICAL_SIM',
      defaultActive: true,
    },
    {
      id: 'curve-newton',
      label: 'Newtonian Reference Curve',
      description: 'Kepler closed ellipse and Newtonian 2GM/(c²b) deflection baseline (exactly half GR).',
      dataSource: 'Classical Kepler / Newton Gravity',
      tier: 'EXACT_MODEL',
      defaultActive: true,
    },
  ]);

  const experimentManager = createExperimentStateManager({
    workspace: 'gravity',
    presets: [
      {
        id: 'gps-orbit',
        label: 'GPS 20,189 km (+38.6 µs/d)',
        description: 'Operational GNSS clock balance: +45.8 µs/d GR minus -7.2 µs/d SR orbital speed.',
        tier: 'WEAK_FIELD_APPROX',
        params: { sub: 'ladder', ladderScenario: 'earth', h_m: 20189000, ladderMode: 'orbital' },
      },
      {
        id: 'kerr-gargantua',
        label: 'Kerr Sgr A* (χ = 0.998)',
        description: 'Near-extremal Kerr black hole showing outer horizon r_+ contraction & frame-drag spin.',
        tier: 'EXACT_MODEL',
        params: { sub: 'spacetime', bodyId: 'sgr-a-star', spinChi: 0.998, spacetimeVisualMode: 'shadow', rRatio: 2.2 },
      },
      {
        id: 'eddington-limb',
        label: 'Eddington 1919 Limb (1.05 R☉)',
        description: 'Solar limb grazing deflection comparing GR (1.67") vs Newtonian half-value (0.83").',
        tier: 'WEAK_FIELD_APPROX',
        params: { sub: 'eclipse', probeB: 1.05, exag: 600, showGR: true, showNewton: true },
      },
      {
        id: 'rosette-precession',
        label: 'Strong-Field Rosette (ℓ̃ = 3.2)',
        description: 'RK4 Binet relativistic perihelion advance diverging dramatically from closed Kepler ellipse.',
        tier: 'NUMERICAL_SIM',
        params: { sub: 'orbits', extVisualMode: 'orbits', ell: 3.2, ecc: 0.35 },
      },
    ],
  });

  function setLayerSafe(id, active) {
    syncingLayerFromUi = true;
    try {
      layerManager.setActive(id, active);
    } finally {
      syncingLayerFromUi = false;
    }
  }

  function makeMetricCard(label, value, sub, cls, res) {
    const box = document.createElement('div');
    box.className = 'metric-box';
    const top = document.createElement('div');
    top.className = 'metric-top';
    const lbl = document.createElement('span');
    lbl.className = 'metric-label';
    lbl.textContent = label;
    top.append(lbl, inspector.makeBadgeButton(res, label));
    const val = document.createElement('div');
    val.className = `metric-value ${cls || ''}`;
    val.textContent = value;
    const s = document.createElement('div');
    s.className = 'metric-sub';
    s.textContent = sub;
    box.append(top, val, s);
    return box;
  }

  // Build Gravity Clock Lab DOM shell ONCE so dragging range sliders never drops touch capture on Android
  ladderEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Gravity Clock Lab</h2>
        <span class="mono" id="gl-height-label" style="color:var(--color-gr);font-weight:700;"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Scenario:</strong> compare clocks on <em>Earth (W<sub>0</sub>)</em>, an imported <em>Active Body</em> (planet/moon/spacecraft from Timeflow), a <em>Neutron Star</em>, or a <em>Black Hole</em>.</li>
        <li><strong>Clock playback (paused by default):</strong> press <strong>Start Clocks</strong> and pick a time multiplier to watch exact accumulated <span class="mono">&Delta;&tau;</span> grow live.</li>
      </ul>
      <div class="pill-row" id="gl-scenario-pills">
        <button type="button" class="pill-btn active active-gr" data-gscen="earth">Earth (W<sub>0</sub>)</button>
        <button type="button" class="pill-btn" data-gscen="body" id="gl-scen-body">Active Body</button>
        <button type="button" class="pill-btn" data-gscen="neutron-star">Neutron Star</button>
        <button type="button" class="pill-btn" data-gscen="black-hole">Black Hole</button>
      </div>
      <div class="clock-controls">
        <button type="button" class="btn btn-sm btn-primary" id="gl-clock-toggle">&#9654; Start Clocks</button>
        <button type="button" class="btn btn-sm" id="gl-clock-reset">Reset &Delta;&tau;</button>
        <span class="muted-note">Rate:</span>
        <button type="button" class="pill-btn" data-cscale="1">1 s/s</button>
        <button type="button" class="pill-btn" data-cscale="3600">1 hr/s</button>
        <button type="button" class="pill-btn active active-sr" data-cscale="86400">1 d/s</button>
        <button type="button" class="pill-btn" data-cscale="31557600">1 yr/s</button>
        <button type="button" class="pill-btn" data-cscale="3155760000">100 yr/s</button>
      </div>
      <ul class="guide-points" style="margin-top:8px;">
        <li><strong>Altitude / Radius slider:</strong> sweeps logarithmically from <strong>1 mm</strong> (JILA) to <strong>GEO</strong> (or dynamically wider for Moon handoffs), or <strong>1.05 &ndash; 100 r<sub>s</sub></strong> in compact-object scenarios.</li>
        <li><strong>Circular Orbit vs Static Hover:</strong> orbits add SR velocity slowdown (cyan) against GR gravitational speedup (amber).</li>
      </ul>
      <div class="slider-row">
        <input id="gl-slider" type="range" min="0" max="1000" value="900" aria-label="Altitude or radius slider (log scale)" />
      </div>
      <div id="gl-earth-only-controls">
        <div class="pill-row" style="margin-top:8px;">
          <button type="button" class="pill-btn" id="gl-mode-orb">Circular Orbit (GR+SR)</button>
          <button type="button" class="pill-btn" id="gl-mode-stat">Static Hover (GR only)</button>
        </div>
        <div class="pill-row" style="margin-top:8px;" id="gl-presets"></div>
      </div>
      <div class="btn-row" id="gl-body-actions" style="display:none;margin-top:8px;">
        <button type="button" class="btn btn-sm" id="gl-open-spacetime">&rarr; Inspect in Spacetime</button>
      </div>
      <p class="muted-note" id="gl-desc" style="margin-top:8px;"></p>
      <div class="list-stack" style="margin-top:10px;">
        <div class="bar-row">
          <div class="bar-meta"><span>GR Potential Gain</span><span class="mono" id="gl-gr-txt" style="color:var(--color-gr);"></span></div>
          <div class="bar-track"><div class="bar-fill gr" id="gl-gr-bar"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-meta"><span>SR Velocity Loss</span><span class="mono" id="gl-sr-txt" style="color:var(--color-sr);"></span></div>
          <div class="bar-track"><div class="bar-fill sr" id="gl-sr-bar"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-meta"><span>Net Clock Rate</span><span class="mono" id="gl-net-txt" style="font-weight:700;"></span></div>
          <div class="bar-track"><div class="bar-fill" id="gl-net-bar"></div></div>
        </div>
      </div>
      <div class="metric-grid" id="gl-metrics" style="margin-top:10px;"></div>
      <details class="eq-details">
        <summary>Equations, Coordinate Frame &amp; Assumptions</summary>
        <div class="eq-body" id="gl-eq-body"></div>
      </details>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Sea-Level Geoid Paradox (W0)</h2>
        <span id="gl-geoid-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>How to read it:</strong> spin speed differs wildly from Equator to Pole, yet sea-level clocks tick at <strong>0.000 ns/d</strong> relative to each other because oblate GR depth cancels rotational SR slowdown.</li>
      </ul>
      <div id="gl-geoid-table"></div>
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-sm" id="gl-open-atlas">&rarr; Geoid W<sub>0</sub> &amp; Gravity in Atlas</button>
        <button type="button" class="btn btn-sm" id="gl-open-verify">&rarr; Audit in Verify</button>
      </div>
    </div>
  `;

  const clocksRenderer = createGravityClocksRenderer(container.querySelector('#clock-lab-canvas'));
  const glClockToggleBtn = ladderEl.querySelector('#gl-clock-toggle');
  const glClockResetBtn = ladderEl.querySelector('#gl-clock-reset');
  const glScenBodyBtn = ladderEl.querySelector('#gl-scen-body');
  const glHandoffBanner = container.querySelector('#gl-handoff-banner');
  const glEarthOnlyEl = ladderEl.querySelector('#gl-earth-only-controls');
  const glBodyActionsEl = ladderEl.querySelector('#gl-body-actions');
  const glEqBody = ladderEl.querySelector('#gl-eq-body');

  const glSlider = ladderEl.querySelector('#gl-slider');
  const glMinLog = -3;
  const getGlMaxLog = () => Math.log10(Math.max(4e7, ladderMaxH_m));
  const glSliderFromH = (h) => Math.max(0, Math.min(1000, Math.round(((Math.log10(Math.max(0.001, h)) - glMinLog) / (getGlMaxLog() - glMinLog)) * 1000)));
  const glHFromSlider = (v) => Math.pow(10, glMinLog + (v / 1000) * (getGlMaxLog() - glMinLog));
  const compactRatioFromSlider = (v) => 1.05 * Math.pow(100 / 1.05, v / 1000);
  const sliderFromCompactRatio = (r) => Math.max(0, Math.min(1000, Math.round((Math.log(Math.max(1.05, Math.min(100, r)) / 1.05) / Math.log(100 / 1.05)) * 1000)));

  const SCALE_LABELS = {
    1: '1 s/s',
    3600: '1 hr/s',
    86400: '1 d/s',
    31557600: '1 yr/s',
    3155760000: '100 yr/s',
  };

  function setClockRunningUi(running) {
    glClockToggleBtn.innerHTML = running ? 'Pause Clocks' : '&#9654; Start Clocks';
    glClockToggleBtn.className = `btn btn-sm ${running ? 'btn-sr' : 'btn-primary'}`;
  }

  glClockToggleBtn.addEventListener('click', () => {
    if (clocksRenderer.isRunning()) {
      clocksRenderer.stop();
      setClockRunningUi(false);
    } else {
      const started = clocksRenderer.start();
      setClockRunningUi(started);
      if (!started) toast?.('Reduced motion active: stepped forward 1 clock tick');
    }
  });
  glClockResetBtn.addEventListener('click', () => clocksRenderer.resetAccum());
  ladderEl.querySelectorAll('[data-cscale]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clockTimeScale = Number(btn.dataset.cscale);
      renderLadder();
    });
  });
  ladderEl.querySelectorAll('[data-gscen]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.gscen;
      if (next === 'body' && !activeHandoffBody) {
        toast?.('Send any planet, moon, or spacecraft from Timeflow to load Active Body');
        return;
      }
      ladderScenario = next;
      clocksRenderer.resetAccum();
      if (next === 'neutron-star' || next === 'black-hole') {
        clockTimeScale = 1;
        clockCompactRatio = next === 'neutron-star' ? 2.42 : 3.0;
        glSlider.value = String(sliderFromCompactRatio(clockCompactRatio));
      } else {
        clockTimeScale = 86400;
        glSlider.value = String(glSliderFromH(ladderHeight_m));
      }
      renderLadder();
    });
  });
  ladderEl.querySelector('#gl-open-spacetime').addEventListener('click', () => {
    if (activeHandoffBody) {
      externalSpacetimeBody = activeHandoffBody;
      selectedBodyId = 'external-handoff';
      if (activeHandoffBody.spinChi !== null) spinChi = activeHandoffBody.spinChi;
      switchSub('spacetime');
    }
  });

  const glPresetsEl = ladderEl.querySelector('#gl-presets');
  for (const p of LADDER_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.dataset.h = String(p.h);
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      ladderScenario = 'earth';
      atlasAltitudePair = null;
      ladderHeight_m = p.h;
      ladderMode = p.orbital ? 'orbital' : 'static';
      glSlider.value = String(glSliderFromH(ladderHeight_m));
      renderLadder();
    });
    glPresetsEl.appendChild(btn);
  }
  ladderEl.querySelector('#gl-open-atlas')?.addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'atlas',
      atlasIntent: buildAtlasIntentFromGravity({
        altB_m: ladderHeight_m,
        label: 'Clock Ladder Altitude',
      }),
    });
  });
  ladderEl.querySelector('#gl-open-verify')?.addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'verify',
      verifyIntent: buildVerifyIntentFromWorkspace({
        sourceWorkspace: 'gravity',
        targetSub: 'eq',
        lawId: 'gr-gps-geoid-sign',
        contextLabel: `Gravity Geoid & Potential Check (h=${(ladderHeight_m / 1000).toFixed(1)} km)`,
      }),
    });
  });
  glSlider.value = String(glSliderFromH(ladderHeight_m));
  glSlider.addEventListener('input', () => {
    if (ladderScenario === 'neutron-star' || ladderScenario === 'black-hole') {
      clockCompactRatio = compactRatioFromSlider(Number(glSlider.value));
    } else if (ladderScenario === 'body') {
      bodyProbeAlt_m = glHFromSlider(Number(glSlider.value));
      ladderHeight_m = bodyProbeAlt_m;
    } else {
      ladderHeight_m = glHFromSlider(Number(glSlider.value));
    }
    scheduler.schedule({ sub: 'ladder' });
  });
  ladderEl.querySelector('#gl-mode-orb').addEventListener('click', () => {
    ladderMode = 'orbital';
    if (ladderHeight_m < 100000) {
      toast?.('Circular orbits require altitude ≥ 100 km — showing Static Hover GR until raised');
    }
    renderLadder();
  });
  ladderEl.querySelector('#gl-mode-stat').addEventListener('click', () => { ladderMode = 'static'; renderLadder(); });
  ladderEl.querySelector('#gl-geoid-badge').appendChild(
    inspector.makeBadgeButton(engine.gr.gpsClockComparison(), 'WGS84 / IAG 2015 Geoid W0'),
  );

  function getLadderData() {
    const mu = engine.constants.GM_earth.value;
    const rMean = engine.constants.R_earth_mean.value;
    const W0 = engine.constants.W0_geoid.value;
    const dayS = engine.constants.day_s.value;
    const dOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };

    if (ladderScenario === 'neutron-star' || ladderScenario === 'black-hole') {
      const isNS = ladderScenario === 'neutron-star';
      const gm = isNS ? 1.4 * engine.constants.GM_sun.value : 10 * engine.constants.GM_sun.value;
      const rs_m = engine.gr.schwarzschildRadiusFromGM(gm).value;
      const minRatio = isNS ? Math.max(1.05, 10000 / rs_m) : 1.05;
      const rRatio = Math.max(minRatio, clockCompactRatio);
      const r_m = rRatio * rs_m;
      const clkRes = engine.gr.schwarzschildClockRate(r_m, rs_m);
      const zRes = engine.gr.schwarzschildRedshift(r_m, rs_m);
      const frac = -clkRes.value.oneMinusDtauOverDt;
      const pctSlow = (1 - clkRes.value.dtauOverDt) * 100;
      return {
        resObj: clkRes,
        grUs: frac * dayS * 1e6,
        srUs: 0,
        netUs: frac * dayS * 1e6,
        fractionalDiff: frac,
        isStrongField: true,
        effectiveOrbital: false,
        scenarioTitle: isNS ? 'Neutron Star (1.4 M☉, 10 km)' : 'Stellar Black Hole (10 M☉)',
        refLabel: 'Observer at r∞',
        refSub: 'Coordinate time t∞',
        probeLabel: isNS ? 'NS Hover Probe' : 'BH Hover Probe',
        probeSub: `${rRatio.toFixed(2)} r_s (z = ${zRes.value.toFixed(3)})`,
        altitudeFrac: 1 - Math.log(rRatio / 1.05) / Math.log(100 / 1.05),
        altitudeDisplay: `${rRatio.toFixed(2)} r_s`,
        heightLabel: `${rRatio.toFixed(2)} r_s (${engine.units.formatDistance(r_m, dOpts)})`,
        rateLabel: `dτ/dt∞ = ${clkRes.value.dtauOverDt.toFixed(4)}`,
        desc: `Static hovering clock runs ${pctSlow.toFixed(2)}% slower than t∞ (redshift z = ${zRes.value.toFixed(4)}).`,
        subtitle: `${isNS ? 'Neutron Star' : '10 M☉ BH'} static probe vs asymptotic t∞`,
        eqHtml: `<strong>Exact Schwarzschild:</strong> <span class="mono">d&tau;/dt<sub>&infin;</sub> = &radic;(1 &minus; r<sub>s</sub>/r)</span> (rationalized <span class="mono">1 &minus; d&tau;/dt<sub>&infin;</sub> = x/(1+&radic;(1&minus;x))</span>).<br /><strong>Frame:</strong> Static hovering observer vs coordinate time at infinity (<span class="mono">r<sub>s</sub> = ${engine.units.formatDistance(rs_m, dOpts)}</span>).${isNS ? ' Clamped outside 10 km NS surface (~2.42 r_s).' : ''}`,
        extraCard: {
          label: 'Gravitational Redshift z',
          value: zRes.value.toFixed(4),
          sub: `Time dilation ${clkRes.value.timeDilationFactor.toFixed(3)}x`,
          cls: 'warn',
          res: zRes,
        },
      };
    }

    if (ladderScenario === 'body' && activeHandoffBody) {
      const b = activeHandoffBody;
      const hasParentOrbit = Boolean(b.parentGm_m3s2 && (b.orbitalRadius_m || bodyProbeAlt_m !== null) && b.parentRadius_m);
      if (hasParentOrbit) {
        const effOrbR = bodyProbeAlt_m !== null
          ? b.parentRadius_m + Math.max(0.001, bodyProbeAlt_m)
          : b.orbitalRadius_m;
        const vOrb = Math.sqrt(b.parentGm_m3s2 / effOrbR);
        const refIsEarth = b.parentId === 'earth';
        const refPot = refIsEarth ? W0 : b.parentGm_m3s2 / b.parentRadius_m;
        const refLabelTxt = refIsEarth ? 'IAG 2015 rotating geoid W0' : `${b.parentName ?? b.parentId} spherical surface (GM/R)`;
        const resObj = engine.gr.orbitalClockBreakdown({
          orbitalRadius_m: effOrbR,
          orbitalSpeed_ms: vOrb,
          referencePotential_m2s2: refPot,
          mu_m3s2: b.parentGm_m3s2,
          referenceLabel: refLabelTxt,
        });
        const altAboveParent = Math.max(0, effOrbR - b.parentRadius_m);
        const selfProf = b.gm_m3s2 && b.radius_m && b.radius_m > (b.rs_m ?? 0)
          ? engine.gr.orbitalAndEscapeProfile(b.radius_m, b.gm_m3s2)
          : null;
        return {
          resObj,
          grUs: resObj.value.grUsPerDay,
          srUs: resObj.value.srUsPerDay,
          netUs: resObj.value.netUsPerDay,
          fractionalDiff: resObj.value.netFractional,
          isStrongField: false,
          effectiveOrbital: true,
          scenarioTitle: `${b.name} orbiting ${b.parentName ?? b.parentId}`,
          refLabel: refIsEarth ? 'Earth Geoid W0' : `${b.parentName ?? b.parentId} Surface`,
          refSub: refIsEarth ? 'Sea-level clock' : 'Non-rotating sphere',
          probeLabel: b.name,
          probeSub: `r = ${engine.units.formatDistance(effOrbR, dOpts)}`,
          altitudeFrac: glSliderFromH(Math.max(0.001, altAboveParent)) / 1000,
          altitudeDisplay: engine.units.formatDistance(altAboveParent, dOpts),
          heightLabel: `${engine.units.formatDistance(altAboveParent, dOpts)} above ${b.parentName ?? b.parentId}`,
          rateLabel: `${resObj.value.netUsPerDay >= 0 ? '+' : ''}${resObj.value.netUsPerDay.toFixed(2)} us/d`,
          desc: `Parent-orbit v = ${vOrb.toFixed(0)} m/s (${b.category}${bodyProbeAlt_m !== null ? ', custom altitude' : ''})${selfProf ? ` · self v_esc = ${(selfProf.value.escapeSpeed_ms / 1000).toFixed(2)} km/s` : ''}.`,
          subtitle: `${b.name} orbiting ${b.parentName ?? b.parentId} (GR+SR)`,
          eqHtml: `<strong>Weak-Field Orbital Clock:</strong> <span class="mono">(&Phi;<sub>ref</sub> &minus; GM<sub>parent</sub>/r)/c&sup2; &minus; v&sup2;/(2c&sup2;)</span>.<br /><strong>Source:</strong> ${escapeHtml(b.provenance)}. ${b.negligibleSelfGravity ? '<em>Object self-gravity r_s is sub-micrometer (negligible).</em>' : ''}`,
          extraCard: selfProf
            ? {
                label: `${b.name} Surface g / v_esc`,
                value: `${((b.gm_m3s2 / (b.radius_m * b.radius_m))).toFixed(b.gm_m3s2 / (b.radius_m * b.radius_m) < 0.01 ? 5 : 2)} m/s²`,
                sub: `v_esc ${(selfProf.value.escapeSpeed_ms / 1000).toFixed(3)} km/s`,
                cls: 'sr',
                res: selfProf,
              }
            : null,
        };
      }
      // Standalone body (planet, dwarf planet, asteroid, comet, voyager-1)
      const evalRadius_m = b.radius_m ? b.radius_m + Math.max(0, bodyProbeAlt_m ?? 0) : null;
      const selfProf = b.gm_m3s2 && evalRadius_m && evalRadius_m > (b.rs_m ?? 0)
        ? engine.gr.orbitalAndEscapeProfile(evalRadius_m, b.gm_m3s2)
        : null;
      const frac = selfProf ? -selfProf.value.fractionalStaticSlowdown : 0;
      const gSurf = b.gm_m3s2 && evalRadius_m ? b.gm_m3s2 / (evalRadius_m * evalRadius_m) : 0;
      const wrappedRes = selfProf
        ? engine.accuracy.createScienceResult({
            value: { ...selfProf.value, surfaceG_ms2: gSurf },
            unit: 'm/s',
            tier: engine.accuracy.ACCURACY_TIERS.WEAK_FIELD_APPROX,
            model: 'gr-body-weak-field-surface',
            validRange: 'Spherical non-rotating body outside r_s',
            approximationNote: 'Non-rotating spherical body approximation without J2 or geoid W0.',
            sourceRef: b.provenance,
            representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
          })
        : engine.gr.gpsClockComparison();
      return {
        resObj: wrappedRes,
        grUs: frac * dayS * 1e6,
        srUs: 0,
        netUs: frac * dayS * 1e6,
        fractionalDiff: frac,
        isStrongField: false,
        effectiveOrbital: false,
        scenarioTitle: `${b.name} (${b.category})`,
        refLabel: 'Far Observer (r∞)',
        refSub: 'Flat coordinate t∞',
        probeLabel: b.name,
        probeSub: evalRadius_m ? `r = ${engine.units.formatDistance(evalRadius_m, dOpts)}` : 'Point mass',
        altitudeFrac: bodyProbeAlt_m !== null ? glSliderFromH(Math.max(0.001, bodyProbeAlt_m)) / 1000 : 0.25,
        altitudeDisplay: bodyProbeAlt_m !== null ? `+${engine.units.formatDistance(bodyProbeAlt_m, dOpts)}` : (b.radius_m ? engine.units.formatDistance(b.radius_m, dOpts) : 'N/A'),
        heightLabel: bodyProbeAlt_m !== null
          ? `+${engine.units.formatDistance(bodyProbeAlt_m, dOpts)} above ${b.name}`
          : (b.radius_m ? `R = ${engine.units.formatDistance(b.radius_m, dOpts)}` : b.name),
        rateLabel: `${(frac * dayS * 1e6).toFixed(3)} us/d`,
        desc: selfProf
          ? `${b.name} spherical field: g = ${gSurf < 0.01 ? gSurf.toExponential(2) : gSurf.toFixed(3)} m/s², v_esc = ${(selfProf.value.escapeSpeed_ms / 1000).toFixed(3)} km/s.`
          : `${b.name}: self-gravity negligible for relativistic clock shift.`,
        subtitle: `${b.name} spherical clock vs r∞`,
        eqHtml: `<strong>Surface Potential vs Infinity:</strong> <span class="mono">d&tau;/dt<sub>&infin;</sub> = &radic;(1 &minus; 2GM/(rc&sup2;))</span> (rationalized).<br /><strong>Source:</strong> ${escapeHtml(b.provenance)}. ${b.negligibleSelfGravity ? '<em>Note: r_s &lt; 1 &mu;m — self-gravity clock shift is effectively zero.</em>' : ''}`,
        extraCard: selfProf
          ? {
              label: 'Escape Speed v_esc',
              value: `${(selfProf.value.escapeSpeed_ms / 1000).toFixed(3)} km/s`,
              sub: `g = ${gSurf < 0.01 ? gSurf.toExponential(2) : gSurf.toFixed(3)} m/s²`,
              cls: 'sr',
              res: wrappedRes,
            }
          : null,
      };
    }

    // Default Earth (W0 Geoid) scenario
    const rTarget = rMean + ladderHeight_m;
    const effectiveOrbital = ladderMode === 'orbital' && ladderHeight_m >= 100000;
    if (effectiveOrbital) {
      const vOrb = Math.sqrt(mu / rTarget);
      const resObj = engine.gr.orbitalClockBreakdown({
        orbitalRadius_m: rTarget,
        orbitalSpeed_ms: vOrb,
        referencePotential_m2s2: W0,
        mu_m3s2: mu,
        referenceLabel: 'IAG 2015 rotating geoid W0',
      });
      return {
        resObj,
        grUs: resObj.value.grUsPerDay,
        srUs: resObj.value.srUsPerDay,
        netUs: resObj.value.netUsPerDay,
        fractionalDiff: resObj.value.netFractional,
        isStrongField: false,
        effectiveOrbital: true,
        scenarioTitle: 'Earth (IAG 2015 Geoid W0)',
        refLabel: 'Geoid W0',
        refSub: 'Sea-level clock',
        probeLabel: 'Orbiting Clock',
        probeSub: `v = ${vOrb.toFixed(0)} m/s`,
        altitudeFrac: glSliderFromH(ladderHeight_m) / 1000,
        altitudeDisplay: engine.units.formatDistance(ladderHeight_m, dOpts),
        heightLabel: engine.units.formatDistance(ladderHeight_m, dOpts),
        rateLabel: `${resObj.value.netUsPerDay >= 0 ? '+' : ''}${resObj.value.netUsPerDay.toFixed(3)} us/d`,
        desc: `Circular orbit v = ${vOrb.toFixed(0)} m/s vs W0 geoid`,
        subtitle: 'Circular Orbit (GR+SR) vs sea-level geoid W0',
        eqHtml: `<strong>Weak-Field Orbit vs W<sub>0</sub>:</strong> <span class="mono">&Delta;f/f = (W<sub>0</sub> &minus; GM<sub>E</sub>/r)/c&sup2; &minus; v&sup2;/(2c&sup2;)</span>.<br /><strong>Frame:</strong> Circular non-J2 orbit vs IAG 2015 rotating sea-level geoid (<span class="mono">W<sub>0</sub></span> already includes Earth spin centrifugal term).`,
        extraCard: null,
      };
    }

    const resObj = engine.gr.evaluateHeightClockDelta({ altA_m: 0, altB_m: ladderHeight_m });
    const grUs = resObj.value.usPerDay;
    return {
      resObj,
      grUs,
      srUs: 0,
      netUs: grUs,
      fractionalDiff: resObj.value.fractionalShift,
      isStrongField: false,
      effectiveOrbital: false,
      scenarioTitle: 'Earth (IAG 2015 Geoid W0)',
      refLabel: 'Geoid W0',
      refSub: 'Sea-level clock',
      probeLabel: 'Static Probe',
      probeSub: engine.units.formatDistance(ladderHeight_m, dOpts),
      altitudeFrac: glSliderFromH(ladderHeight_m) / 1000,
      altitudeDisplay: engine.units.formatDistance(ladderHeight_m, dOpts),
      heightLabel: engine.units.formatDistance(ladderHeight_m, dOpts),
      rateLabel: Math.abs(grUs) < 0.01 ? `${(grUs * 1e3).toFixed(3)} ns/d` : `+${grUs.toFixed(3)} us/d`,
      desc: ladderMode === 'orbital'
        ? 'Altitude < 100 km: showing Static Hover GR only (raise ≥ 100 km for circular orbit).'
        : resObj.value.usedInverseSquare
          ? 'Static hovering clock potential diff vs mean Earth radius'
          : 'Static hovering clock (g0 * h / c^2) vs sea-level geoid',
      subtitle: 'Static Hover (GR only) vs sea-level geoid W0',
      eqHtml: resObj.value.usedInverseSquare
        ? `<strong>Inverse-Square Redshift:</strong> <span class="mono">&Delta;f/f = GM<sub>E</sub>(1/R<sub>E</sub> &minus; 1/(R<sub>E</sub>+h))/c&sup2;</span> (valid above 50 km).<br /><strong>Frame:</strong> Static Earth-centered coordinate height vs sea-level geoid.`
        : `<strong>Constant-g Redshift:</strong> <span class="mono">&Delta;f/f = g<sub>0</sub>h/c&sup2;</span> (valid for |h| &le; 50 km).<br /><strong>Frame:</strong> Local laboratory height vs sea-level geoid.`,
      extraCard: null,
    };
  }

  function renderLadder() {
    const home = engine.gazetteer.getHomeCity();
    const c = engine.constants.c.value;
    const data = getLadderData();
    const { resObj, grUs, srUs, netUs, desc, effectiveOrbital } = data;

    const fmtRate = (us) => {
      const abs = Math.abs(us);
      const sign = us >= 0 ? '+' : '-';
      if (abs === 0) return '0';
      if (abs < 1e-6) return `${sign}${(abs * 1e3).toExponential(2)} ns/d`;
      if (abs < 0.01) return `${sign}${(abs * 1e3).toFixed(3)} ns/d`;
      return `${sign}${abs.toFixed(3)} us/d`;
    };

    ladderEl.querySelectorAll('[data-gscen]').forEach((btn) => {
      const sc = btn.dataset.gscen;
      btn.className = `pill-btn ${ladderScenario === sc ? 'active active-gr' : ''}`;
    });
    glScenBodyBtn.textContent = activeHandoffBody ? activeHandoffBody.name : 'Active Body';
    glScenBodyBtn.disabled = !activeHandoffBody;

    ladderEl.querySelectorAll('[data-cscale]').forEach((btn) => {
      btn.className = `pill-btn ${Number(btn.dataset.cscale) === clockTimeScale ? 'active active-sr' : ''}`;
    });

    glEarthOnlyEl.style.display = ladderScenario === 'earth' ? 'block' : 'none';
    glBodyActionsEl.style.display = ladderScenario === 'body' && activeHandoffBody ? 'flex' : 'none';

    if (activeSub === 'ladder' && ladderScenario === 'earth' && atlasAltitudePair) {
      const pairRes = engine.gr.evaluateHeightClockDelta({ altA_m: atlasAltitudePair.altA_m, altB_m: atlasAltitudePair.altB_m });
      const sign = pairRes.value.nsPerDay >= 0 ? '+' : '';
      glHandoffBanner.style.display = 'block';
      glHandoffBanner.innerHTML = `<strong>Atlas Pair:</strong> ${escapeHtml(atlasAltitudePair.labelA)} (${Math.round(atlasAltitudePair.altA_m)} m) &rarr; ${escapeHtml(atlasAltitudePair.labelB)} (${Math.round(atlasAltitudePair.altB_m)} m) = <span class="mono" style="color:var(--color-exact);">${sign}${pairRes.value.nsPerDay.toFixed(3)} ns/d</span>.`;
    } else if (activeSub === 'ladder' && ladderScenario === 'body' && activeHandoffBody) {
      glHandoffBanner.style.display = 'block';
      glHandoffBanner.innerHTML = `<strong>Loaded from ${escapeHtml(activeHandoffBody.provenance)}:</strong> ${escapeHtml(activeHandoffBody.name)}${activeHandoffBody.parentName ? ` (parent: ${escapeHtml(activeHandoffBody.parentName)})` : ''}.`;
    } else {
      glHandoffBanner.style.display = 'none';
    }

    clocksRenderer.setState({
      scenarioTitle: data.scenarioTitle,
      refLabel: data.refLabel,
      refSub: data.refSub,
      probeLabel: data.probeLabel,
      probeSub: data.probeSub,
      fractionalDiff: data.fractionalDiff,
      rateLabel: data.rateLabel,
      altitudeFrac: data.altitudeFrac,
      altitudeDisplay: data.altitudeDisplay,
      timeScale: clockTimeScale,
      timeScaleLabel: SCALE_LABELS[clockTimeScale] || `${clockTimeScale} s/s`,
      isStrongField: data.isStrongField,
      frameBadge: data.isStrongField ? 'Exact Schwarzschild vs t∞' : 'Weak-field vs ref',
    });

    const barMax = Math.max(1e-9, Math.abs(grUs), Math.abs(srUs), Math.abs(netUs));
    ladderEl.querySelector('#gl-height-label').textContent = data.heightLabel;
    // Fix bug: reflect ACTUAL effective mode instead of highlighting Orbit below 100 km
    ladderEl.querySelector('#gl-mode-orb').className = `pill-btn ${effectiveOrbital ? 'active active-sr' : ''}`;
    ladderEl.querySelector('#gl-mode-stat').className = `pill-btn ${!effectiveOrbital ? 'active active-gr' : ''}`;
    ladderEl.querySelector('#gl-desc').textContent = desc;
    ladderEl.querySelector('#gl-gr-txt').textContent = fmtRate(grUs);
    ladderEl.querySelector('#gl-sr-txt').textContent = fmtRate(srUs);
    const netTxt = ladderEl.querySelector('#gl-net-txt');
    netTxt.textContent = fmtRate(netUs);
    netTxt.style.color = netUs >= 0 ? 'var(--color-exact)' : 'var(--color-warn)';
    ladderEl.querySelector('#gl-gr-bar').style.width = `${Math.min(100, (Math.abs(grUs) / barMax) * 100)}%`;
    ladderEl.querySelector('#gl-sr-bar').style.width = `${Math.min(100, (Math.abs(srUs) / barMax) * 100)}%`;
    const netBar = ladderEl.querySelector('#gl-net-bar');
    netBar.className = `bar-fill ${netUs >= 0 ? 'exact' : 'warn'}`;
    netBar.style.width = `${Math.min(100, (Math.abs(netUs) / barMax) * 100)}%`;
    glEqBody.innerHTML = data.eqHtml;

    glPresetsEl.querySelectorAll('button').forEach((btn) => {
      const ph = Number(btn.dataset.h);
      btn.className = `pill-btn ${Math.abs(ph - ladderHeight_m) / Math.max(0.001, ph) < 0.02 ? 'active active-gr' : ''}`;
    });

    const metrics = ladderEl.querySelector('#gl-metrics');
    metrics.innerHTML = '';
    metrics.appendChild(makeMetricCard('Net Offset', fmtRate(netUs), data.isStrongField ? 'vs asymptotic t∞' : 'vs reference clock', netUs >= 0 ? 'exact' : 'warn', resObj));
    if (data.extraCard) {
      metrics.appendChild(makeMetricCard(data.extraCard.label, data.extraCard.value, data.extraCard.sub, data.extraCard.cls, data.extraCard.res));
    } else {
      const driftPerDay_m = Math.abs(netUs * 1e-6 * c);
      metrics.appendChild(
        makeMetricCard('Light-Range Drift', engine.units.formatDistance(driftPerDay_m), 'Per day if uncorrected', 'gr', engine.geo.gpsDriftRadius(netUs, 1)),
      );
    }

    const geoidCities = [
      { label: 'Equator (0°)', lat: 0 },
      { label: `${home?.name ?? 'Home'} (${(home?.lat ?? 22.8).toFixed(1)}°)`, lat: home?.lat ?? 22.8 },
      { label: 'London (51.5°)', lat: 51.5072 },
      { label: 'North Pole (90°)', lat: 90 },
    ];
    const geoidTable = ladderEl.querySelector('#gl-geoid-table');
    geoidTable.innerHTML = '';
    for (const rowItem of geoidCities) {
      const vRot = engine.geo.earthRotationSpeedAtLat(rowItem.lat).value;
      const rEl = document.createElement('div');
      rEl.className = 'geoid-row';
      rEl.innerHTML = `
        <span>${escapeHtml(rowItem.label)}</span>
        <span class="mono" style="color:var(--color-sr);">${vRot.toFixed(1)} m/s</span>
        <span class="mono" style="color:var(--color-exact);text-align:right;">0.000 ns/d*</span>
      `;
      geoidTable.appendChild(rEl);
    }

    lastLadderSnap = {
      heightLabel: data.heightLabel,
      grUs,
      srUs,
      netUs,
      tier: resObj.tier,
      isStrongField: data.isStrongField,
      fractionalDiff: data.fractionalDiff,
      model: resObj.model,
    };
    if (activeSub === 'ladder') syncGravityAdaptive();
  }

  // Persistent DOM for Spacetime, HK, and Muon sliders
  spacetimeControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Compact Object &amp; Radius</h2>
        <span id="st-flamm-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Flamm Slice vs Scale-Shadow:</strong> switch views to compare curved spatial rulers against the <span class="mono">2.6 r_s</span> EHT shadow disk scaled beside real objects. Drag the teal probe handle (or use the slider below).</li>
        <li><strong>Kerr Spin (&chi;) &amp; Horizon Tides:</strong> spin a black hole up toward <span class="mono">0.998</span> (Gargantua-class) to watch outer horizon <span class="mono">r_+</span> &amp; prograde ISCO pull tightly inward; inspect 2 m tidal spaghettification stretch!</li>
      </ul>
      <div class="drag-lock-row">
        <button type="button" class="pill-btn" id="st-drag-lock" aria-pressed="false">Lock Canvas Drag</button>
        <button type="button" class="btn btn-sm" id="st-swirl-btn" style="display:none;">&#9654; Animate Swirl</button>
      </div>
      <div class="pill-row" style="margin-bottom:8px;">
        <button type="button" class="pill-btn active active-gr" id="st-mode-flamm">Flamm Spatial Slice</button>
        <button type="button" class="pill-btn active active-exact" id="st-flamm-3d-btn" title="Toggle interactive 3D revolved Flamm well vs flat 2D slice">3D Well (L5)</button>
        <button type="button" class="pill-btn" id="st-mode-shadow">Scale-Shadow Overlay</button>
      </div>
      <div class="pill-row" id="st-body-pills"></div>
      <div class="field" id="st-custom-mass-wrap" style="display:none;margin-top:10px;">
        <label for="st-custom-mass">Custom BH Mass: <span id="st-custom-mass-lbl" class="mono" style="color:var(--color-gr);">1.00e+8 M<sub>&odot;</sub></span></label>
        <input id="st-custom-mass" type="range" min="-30" max="1100" step="1" value="800" />
      </div>
      <div class="field" style="margin-top:10px;">
        <label for="st-radius-slider">Observer Radius: <span id="st-radius-label" class="mono" style="color:var(--color-exact);"></span></label>
        <input id="st-radius-slider" type="range" min="0" max="1000" value="${radiusSliderVal}" />
      </div>
      <div class="field" style="margin-top:10px;">
        <label for="st-spin-slider">Kerr Spin &chi; = a*: <span id="st-spin-label" class="mono" style="color:var(--color-sr);">0.000 (Schwarzschild)</span></label>
        <input id="st-spin-slider" type="range" min="0" max="998" step="1" value="0" />
      </div>
      <div class="pill-row" style="margin-top:6px;">
        <button type="button" class="pill-btn active active-sr" data-chi="0">Static (0)</button>
        <button type="button" class="pill-btn" data-chi="0.5">Spin 0.50</button>
        <button type="button" class="pill-btn" data-chi="0.9">High 0.90</button>
        <button type="button" class="pill-btn" data-chi="0.998">Gargantua 0.998</button>
      </div>
      <div class="metric-grid" id="st-metrics" style="margin-top:10px;"></div>
      <div class="tidal-meter">
        <div class="tidal-meter-meta">
          <span>2 m Astronaut Radial Tide vs 10 g Threshold</span>
          <span class="mono" id="st-tidal-lbl"></span>
        </div>
        <div class="tidal-meter-track">
          <div class="tidal-meter-fill" id="st-tidal-fill"></div>
          <div class="tidal-meter-thresh" style="left:47.6%;" title="10 g spaghettification cutoff"></div>
        </div>
      </div>
      <div class="callout gr" id="st-callout" style="margin-top:10px;"></div>
      <div class="btn-row" id="st-obs-wrap" style="margin-top:8px;display:none;">
        <button type="button" class="btn btn-sm" id="st-obs-btn">Inspect Object Data in Observatory &rarr;</button>
      </div>
    </div>
  `;
  const stBodyPills = spacetimeControls.querySelector('#st-body-pills');
  for (const b of engine.cosmicBodies.bodies) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.dataset.bid = b.id;
    btn.textContent = b.name.split(' (')[0];
    btn.addEventListener('click', () => { selectedBodyId = b.id; renderSpacetime(); });
    stBodyPills.appendChild(btn);
  }
  const customBhBtn = document.createElement('button');
  customBhBtn.type = 'button';
  customBhBtn.className = 'pill-btn';
  customBhBtn.dataset.bid = 'custom-bh';
  customBhBtn.textContent = 'Custom BH';
  customBhBtn.addEventListener('click', () => { selectedBodyId = 'custom-bh'; renderSpacetime(); });
  stBodyPills.appendChild(customBhBtn);

  const stSlider = spacetimeControls.querySelector('#st-radius-slider');
  const stSpinSlider = spacetimeControls.querySelector('#st-spin-slider');
  const stSpinLbl = spacetimeControls.querySelector('#st-spin-label');
  const stCustomWrap = spacetimeControls.querySelector('#st-custom-mass-wrap');
  const stCustomSlider = spacetimeControls.querySelector('#st-custom-mass');
  const stCustomLbl = spacetimeControls.querySelector('#st-custom-mass-lbl');
  const stModeFlammBtn = spacetimeControls.querySelector('#st-mode-flamm');
  const stModeShadowBtn = spacetimeControls.querySelector('#st-mode-shadow');
  const stObsWrap = spacetimeControls.querySelector('#st-obs-wrap');
  const stObsBtn = spacetimeControls.querySelector('#st-obs-btn');
  const OBS_MATCH_IDS = new Set(['sgr-a-star', 'm87-star', 'white-dwarf-ref', 'neutron-star-ref', 'custom-bh']);
  stObsBtn?.addEventListener('click', () => {
    const body = getActiveSpacetimeBody();
    const massSolar = body.id === 'custom-bh' ? customBhMassSolar : (body.gm_m3s2 / engine.constants.GM_sun.value);
    const observatoryIntent = buildObservatoryIntentFromGravity({
      bodyId: body.id,
      bodyName: body.name,
      mass_solar: massSolar,
    });
    engine.bus.publish({
      obsExtremeId: observatoryIntent.objectId,
      observatoryIntent,
      activeWorkspace: 'observatory',
    });
    toast?.(`Opened ${body.name} in Observatory Extremes`);
  });
  const stDragLockBtn = spacetimeControls.querySelector('#st-drag-lock');
  const stSwirlBtn = spacetimeControls.querySelector('#st-swirl-btn');
  const stFlamm3dBtn = spacetimeControls.querySelector('#st-flamm-3d-btn');
  const spacetimeStageEl = container.querySelector('#spacetime-canvas').parentElement;
  stDragLockBtn.addEventListener('click', () => {
    stDragLocked = !stDragLocked;
    flammRenderer.setDragLocked(stDragLocked);
    spacetimeStageEl?.classList.toggle('drag-locked', stDragLocked);
    stDragLockBtn.className = `pill-btn ${stDragLocked ? 'active active-sr' : ''}`;
    stDragLockBtn.setAttribute('aria-pressed', String(stDragLocked));
    stDragLockBtn.textContent = stDragLocked ? 'Canvas Drag Locked' : 'Lock Canvas Drag';
  });
  stSwirlBtn.addEventListener('click', () => {
    if (flammRenderer.isSwirlAnimating()) {
      flammRenderer.stopSwirlAnim();
      stSwirlBtn.innerHTML = '&#9654; Animate Swirl';
    } else {
      const started = flammRenderer.startSwirlAnim();
      stSwirlBtn.textContent = started ? 'Pause Swirl' : 'Step Swirl';
    }
  });
  stModeFlammBtn.addEventListener('click', () => {
    spacetimeVisualMode = 'flamm';
    setLayerSafe('flamm-slice', true);
    stSwirlBtn.innerHTML = '&#9654; Animate Swirl';
    renderSpacetime();
  });
  stModeShadowBtn.addEventListener('click', () => {
    spacetimeVisualMode = 'shadow';
    setLayerSafe('scale-shadow', true);
    renderSpacetime();
  });
  stFlamm3dBtn?.addEventListener('click', () => {
    flammView3D = !flammView3D;
    if (spacetimeVisualMode !== 'flamm') {
      spacetimeVisualMode = 'flamm';
      setLayerSafe('flamm-slice', true);
    }
    renderSpacetime();
  });
  stCustomSlider.addEventListener('input', () => {
    customBhMassSolar = Math.pow(10, Number(stCustomSlider.value) / 100);
    scheduler.schedule({ sub: 'spacetime' });
  });
  stSpinSlider.addEventListener('input', () => {
    spinChi = Number(stSpinSlider.value) / 1000;
    scheduler.schedule({ sub: 'spacetime' });
  });
  spacetimeControls.querySelectorAll('[data-chi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      spinChi = Number(btn.dataset.chi);
      renderSpacetime();
    });
  });
  stSlider.addEventListener('input', () => { radiusSliderVal = Number(stSlider.value); scheduler.schedule({ sub: 'spacetime' }); });

  function getActiveSpacetimeBody() {
    if (selectedBodyId === 'external-handoff' && externalSpacetimeBody?.gm_m3s2) {
      return {
        id: externalSpacetimeBody.id,
        name: externalSpacetimeBody.name,
        gm_m3s2: externalSpacetimeBody.gm_m3s2,
        radius_m: externalSpacetimeBody.radius_m ?? null,
        category: externalSpacetimeBody.category,
        provenance: externalSpacetimeBody.provenance,
      };
    }
    if (selectedBodyId === 'custom-bh') {
      return {
        id: 'custom-bh',
        name: `Custom BH (${customBhMassSolar >= 1e3 ? customBhMassSolar.toExponential(1) : customBhMassSolar.toFixed(2)} Msun)`,
        gm_m3s2: customBhMassSolar * engine.constants.GM_sun.value,
        radius_m: null,
      };
    }
    return engine.cosmicBodies.bodies.find((b) => b.id === selectedBodyId) ?? engine.cosmicBodies.bodies[0];
  }

  function renderSpacetime() {
    const body = getActiveSpacetimeBody();
    stCustomWrap.style.display = body.id === 'custom-bh' ? 'flex' : 'none';
    if (stObsWrap) stObsWrap.style.display = OBS_MATCH_IDS.has(body.id) ? 'flex' : 'none';
    stCustomLbl.textContent =
      customBhMassSolar >= 1e3
        ? `${customBhMassSolar.toExponential(2)} Msun`
        : `${customBhMassSolar.toFixed(2)} Msun`;
    const rsRes = engine.gr.schwarzschildRadiusFromGM(body.gm_m3s2);
    const rs_m = rsRes.value;
    const rRatio = 1.01 * Math.pow(100 / 1.01, radiusSliderVal / 1000);
    const r_m = rRatio * rs_m;
    const surfaceRatio = body.radius_m ? body.radius_m / rs_m : null;

    const clockRes = engine.gr.schwarzschildClockRate(r_m, rs_m);
    const propRadRes = engine.gr.schwarzschildProperRadialDistance({ rInner_m: rs_m, rOuter_m: r_m, rs_m });
    const zRes = engine.gr.schwarzschildRedshift(r_m, rs_m);
    const shadowRes = engine.gr.shadowCriticalImpactParameter(rs_m);
    const flammRes = engine.gr.flammEmbeddingZ(r_m, rs_m);
    const kerrRes = engine.gr.kerrBlackHoleProfile(body.gm_m3s2, spinChi);
    const zamoRes = engine.gr.kerrFrameDraggingAtRadius(body.gm_m3s2, spinChi, Math.max(r_m, kerrRes.value.rPlus_m));
    const tideRes = engine.gr.tidalAccelerationAtRadius(body.gm_m3s2, r_m, 2.0);
    const dOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
    const scaleRef = getShadowScaleReference(body.id, rs_m, engine.constants);

    stSpinSlider.value = String(Math.round(spinChi * 1000));
    stSpinLbl.textContent = spinChi === 0 ? '0.000 (Schwarzschild)' : `${spinChi.toFixed(3)} (Kerr Rotating)`;
    spacetimeControls.querySelectorAll('[data-chi]').forEach((btn) => {
      const cVal = Number(btn.dataset.chi);
      btn.className = `pill-btn ${Math.abs(cVal - spinChi) < 0.005 ? 'active active-sr' : ''}`;
    });

    stModeFlammBtn.className = `pill-btn ${spacetimeVisualMode === 'flamm' ? 'active active-gr' : ''}`;
    stModeShadowBtn.className = `pill-btn ${spacetimeVisualMode === 'shadow' ? 'active active-warn' : ''}`;
    if (stFlamm3dBtn) {
      stFlamm3dBtn.style.display = spacetimeVisualMode === 'flamm' ? 'inline-flex' : 'none';
      stFlamm3dBtn.className = `pill-btn ${flammView3D ? 'active active-exact' : ''}`;
      stFlamm3dBtn.textContent = flammView3D ? '3D Well (L5)' : '2D Radial Slice';
    }
    subStages.spacetime?.classList?.toggle('pan-y-stage', !(spacetimeVisualMode === 'flamm' && flammView3D));

    stSwirlBtn.style.display = spacetimeVisualMode === 'shadow' && spinChi > 0.01 ? 'inline-flex' : 'none';
    if (spacetimeVisualMode !== 'shadow' || spinChi <= 0.01) {
      flammRenderer.stopSwirlAnim();
      stSwirlBtn.innerHTML = '&#9654; Animate Swirl';
    }

    if (spacetimeVisualMode === 'shadow') {
      flammRenderer.setShadowOverlay({
        bodyId: body.id,
        bodyName: body.name,
        rRatio,
        rsLabel: engine.units.formatDistance(rs_m, dOpts),
        shadowLabel: engine.units.formatDistance(shadowRes.value, dOpts),
        refLabel: scaleRef.refLabel,
        refRatio: scaleRef.refRatio,
        surfaceRatio,
        spinChi,
        rPlusOverRs: kerrRes.value.rPlusFactor / 2,
        progradeIscoOverRs: kerrRes.value.progradeIscoFactor / 2,
        progradePhotonOverRs: kerrRes.value.progradePhotonFactor / 2,
        showFieldVectors: layerManager.isActive('grav-field'),
        fieldOpacity: layerManager.getOpacity('grav-field'),
      });
    } else {
      flammRenderer.setFlamm({
        bodyName: body.name,
        rRatio,
        dtauOverDt: clockRes.value.dtauOverDt,
        surfaceRatio,
        spinChi,
        showFieldVectors: layerManager.isActive('grav-field'),
        fieldOpacity: layerManager.getOpacity('grav-field'),
        sliceOpacity: layerManager.getOpacity('flamm-slice'),
        view3d: flammView3D,
      });
    }
    const logTide = Math.max(-9, Math.min(12, Math.log10(Math.max(1e-9, tideRes.value.accelDiff_g))));
    const tidePct = ((logTide + 9) / 21) * 100;
    const tideFill = spacetimeControls.querySelector('#st-tidal-fill');
    tideFill.style.width = `${tidePct.toFixed(1)}%`;
    tideFill.style.background = tideRes.value.accelDiff_g >= 10 ? 'var(--color-warn)' : 'var(--color-exact)';
    spacetimeControls.querySelector('#st-tidal-lbl').textContent =
      `${tideRes.value.accelDiff_g >= 1e3 || tideRes.value.accelDiff_g < 1e-3 ? tideRes.value.accelDiff_g.toExponential(2) : tideRes.value.accelDiff_g.toFixed(2)} g ${tideRes.value.accelDiff_g >= 10 ? '(> 10 g!)' : '(below 10 g)'}`;
    stBodyPills.querySelectorAll('button').forEach((btn) => {
      btn.className = `pill-btn ${btn.dataset.bid === body.id ? 'active active-gr' : ''}`;
    });
    spacetimeControls.querySelector('#st-radius-label').textContent = `${rRatio.toFixed(2)} r_s (${engine.units.formatDistance(r_m, dOpts)})`;
    const badgeSlot = spacetimeControls.querySelector('#st-flamm-badge');
    badgeSlot.innerHTML = '';
    const scaleOverlayBadge = engine.accuracy.createScienceResult({
      value: shadowRes.value,
      unit: 'm',
      tier: engine.accuracy.ACCURACY_TIERS.HYPOTHETICAL,
      model: 'gr-black-hole-scale-shadow-comparison',
      validRange: 'Scale size intuition only (no physical Earth/Sun collapse simulated)',
      approximationNote: 'Compares analytical Schwarzschild/Kerr radii against familiar objects or planetary orbits.',
      sourceRef: 'Schwarzschild (1916); Kerr (1963); EHT Collaboration',
      representation: engine.accuracy.REPRESENTATIONS.GEOMETRIC,
    });
    badgeSlot.appendChild(
      spacetimeVisualMode === 'shadow'
        ? inspector.makeBadgeButton(scaleOverlayBadge, 'Black Hole Scale-Shadow Overlay')
        : inspector.makeBadgeButton(flammRes, "Flamm's Paraboloid Embedding"),
    );
    const isSolidExternal = Boolean(body.radius_m && body.radius_m > rs_m && !SCALE_COMPARISONS[body.id]);
    const scaleNote = SCALE_COMPARISONS[body.id]
      ?? (isSolidExternal
        ? `Solid physical surface R = ${engine.units.formatDistance(body.radius_m, dOpts)} sits outside r_s = ${engine.units.formatDistance(rs_m, dOpts)} (compact star — NOT a black hole).`
        : `Imported relativistic profile${body.provenance ? ` (${body.provenance})` : ''}.`);
    const calloutEl = spacetimeControls.querySelector('#st-callout');
    calloutEl.className = `callout ${spacetimeVisualMode === 'shadow' ? 'warn' : 'gr'}`;
    calloutEl.innerHTML =
      spacetimeVisualMode === 'shadow'
        ? `<strong>Scale Comparison Only (Hypothetical):</strong> ${escapeHtml(scaleNote)}<br /><em>Shows geometric sizes side-by-side (<span class="mono">${escapeHtml(scaleRef.refLabel)}</span>)${spinChi > 0 ? ' with clockwise ZAMO frame-drag swirl arcs' : ''} — does <strong>not</strong> imply Earth or the Sun can collapse.</em>`
        : `<strong>Scale &amp; Tides:</strong> ${escapeHtml(scaleNote)}<br /><em>2 m astronaut radial tide at horizon: <strong>${tideRes.value.spaghettifiesOutsideHorizon ? 'SPAGHETTIFIES OUTSIDE r_s' : 'GENTLE AT HORIZON (crosses safely!)'}</strong> (${tideRes.value.horizonTidal_g.toExponential(2)} g).</em>`;

    const metrics = spacetimeControls.querySelector('#st-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard(
        spinChi > 0 ? 'Kerr Horizon r_+' : 'Event Horizon r_s',
        engine.units.formatDistance(spinChi > 0 ? kerrRes.value.rPlus_m : rs_m, dOpts),
        spinChi > 0 ? `Ergosphere r_s: ${engine.units.formatDistance(rs_m, dOpts)}` : `Shadow edge: ${engine.units.formatDistance(shadowRes.value, dOpts)}`,
        'warn',
        spinChi > 0 ? kerrRes : rsRes,
      ),
      makeMetricCard('Clock Rate dτ/dt∞', clockRes.value.dtauOverDt.toFixed(5), `Time slows ${clockRes.value.timeDilationFactor.toFixed(3)}x (static)`, 'exact', clockRes),
      makeMetricCard(
        'Proper Radial Δℓ (r_s→r)',
        engine.units.formatDistance(propRadRes.value.properDistance_m, dOpts),
        `Stretch ${propRadRes.value.stretchRatio.toFixed(3)}x vs coord Δr (${engine.units.formatDistance(propRadRes.value.coordDelta_m, dOpts)})`,
        'gr',
        propRadRes,
      ),
      makeMetricCard(
        'Prograde ISCO',
        engine.units.formatDistance(kerrRes.value.progradeIsco_m, dOpts),
        `Photon r_ph+: ${(kerrRes.value.progradePhotonFactor / 2).toFixed(3)} r_s`,
        'sr',
        kerrRes,
      ),
      makeMetricCard(
        'ZAMO Frame Drag ω',
        spinChi === 0 ? '0 rad/s' : `${zamoRes.value.omegaZamo_rads.toExponential(2)} rad/s`,
        spinChi === 0
          ? 'No spin -> zero drag'
          : `v_drag = ${(zamoRes.value.zamoTangentialOverC * 100).toFixed(2)}% c @ r`,
        spinChi > 0 ? 'sr' : '',
        zamoRes,
      ),
      makeMetricCard(
        '2 m Tidal Pull @ r',
        `${tideRes.value.accelDiff_g >= 1e3 || tideRes.value.accelDiff_g < 1e-3 ? tideRes.value.accelDiff_g.toExponential(2) : tideRes.value.accelDiff_g.toFixed(3)} g`,
        tideRes.value.spaghettifiesOutsideHorizon
          ? `10g cutoff @ ${tideRes.value.spaghettificationRatioToRs.toFixed(1)} r_s`
          : `At horizon: ${tideRes.value.horizonTidal_g.toExponential(1)} g (safe!)`,
        tideRes.value.spaghettifiesOutsideHorizon ? 'warn' : 'exact',
        tideRes,
      ),
    );
    lastSpacetimeSnap = {
      bodyName: body.name,
      rRatio,
      r_m,
      rs_m,
      rPlus_m: kerrRes.value.rPlus_m,
      dtauOverDt: clockRes.value.dtauOverDt,
      accelDiff_g: tideRes.value.accelDiff_g,
      omegaZamo_rads: zamoRes.value.omegaZamo_rads,
      spinChi,
      visualMode: spacetimeVisualMode,
    };
    if (activeSub === 'spacetime') syncGravityAdaptive();
  }

  hkControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Flight Parameters</h2>
        <span id="hk-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Route playback &amp; N-Pole inset:</strong> drag the scrub slider or tap <strong>Play Lap</strong> to watch your aircraft circle the latitude ring (<span class="mono">cos(&phi;)</span>) against Earth&rsquo;s spin arrow <span class="mono">&omega;<sub>E</sub></span> as GR/SR nanoseconds accumulate.</li>
        <li><strong>East vs West vs Polar:</strong> Eastward flies with Earth spin (net negative!); Westward flies against spin (+ gain); <strong>Polar</strong> cancels spin cross-term cleanly at the exact midpoint.</li>
        <li><strong>Flight Latitude (&phi;):</strong> moving off the Equator shrinks spin speed by <span class="mono">cos(&phi;)</span> and track circumference — tap <strong>1971 Mid-Lat (38&deg;N)</strong> to match real commercial airliners!</li>
      </ul>
      <div class="clock-controls" style="margin-bottom:8px;">
        <button type="button" class="btn btn-sm btn-primary" id="hk-play-btn">&#9654; Play Lap</button>
        <input id="hk-scrub" type="range" min="0" max="1000" value="1000" aria-label="Route progress scrub" style="flex:1;min-width:110px;" />
        <span class="mono" id="hk-scrub-readout" style="font-size:10.5px;color:var(--text-secondary);">100%</span>
      </div>
      <div class="pill-row">
        <button type="button" class="pill-btn" id="hk-east">Eastward (+ spin)</button>
        <button type="button" class="pill-btn" id="hk-polar">Polar Meridian (90&deg;)</button>
        <button type="button" class="pill-btn" id="hk-west">Westward (&minus; spin)</button>
        <button type="button" class="pill-btn" id="hk-1971-preset">1971 Mid-Lat (38&deg;N)</button>
      </div>
      <div class="field-grid" style="margin-top:10px;">
        <div class="field">
          <label for="hk-alt">Altitude: <span id="hk-alt-lbl" class="mono"></span></label>
          <input id="hk-alt" type="range" min="1000" max="20000" step="500" value="${hkAltitude_m}" />
        </div>
        <div class="field">
          <label for="hk-spd">Airspeed: <span id="hk-spd-lbl" class="mono"></span></label>
          <input id="hk-spd" type="range" min="150" max="600" step="10" value="${hkAirspeed_ms}" />
        </div>
      </div>
      <div class="field" style="margin-top:8px;">
        <label for="hk-lat">Route Latitude &phi;: <span id="hk-lat-lbl" class="mono">0&deg; (Equator)</span></label>
        <input id="hk-lat" type="range" min="0" max="75" step="1" value="${hkLatitude_deg}" />
      </div>
      <div class="metric-grid" id="hk-metrics" style="margin-top:10px;"></div>
      <div class="callout" style="margin-top:10px;">
        <strong>1971 Actual Flight Reference:</strong> Eastward observed <span class="mono">-59 &plusmn; 10 ns</span> (pred. <span class="mono">-40 &plusmn; 23</span>); Westward observed <span class="mono">+273 &plusmn; 7 ns</span> (pred. <span class="mono">+275 &plusmn; 21</span>). Real commercial routes flew mid-latitude paths around <span class="mono">35&deg;&ndash;45&deg; N</span>.
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Custom Multi-Leg Flight Builder</h2>
        <button type="button" class="btn btn-sm btn-primary" id="hk-mode-toggle">Use Multi-Leg Plan</button>
      </div>
      <ul class="guide-points">
        <li><strong>Build a custom route:</strong> switch between <em>Single-Lap Model</em> above and your <strong>Multi-Leg Flight Plan</strong> below to watch piecewise cumulative GR/SR shifts across real altitudes, headings (<span class="mono">90&deg;=E, 270&deg;=W, 0&deg;=Polar</span>), and latitudes.</li>
      </ul>
      <div id="hk-legs-list" class="list-stack" style="margin-bottom:10px;"></div>
      <form id="hk-add-leg-form" class="list-stack">
        <div class="field-grid">
          <div class="field">
            <label for="hk-leg-label">Leg Label</label>
            <input id="hk-leg-label" type="text" placeholder="e.g. Tokyo -> Honolulu" value="Commercial Leg" />
          </div>
          <div class="field">
            <label for="hk-leg-head">Heading (0=N, 90=E, 270=W)</label>
            <input id="hk-leg-head" type="number" step="5" value="90" />
          </div>
          <div class="field">
            <label for="hk-leg-lat">Latitude (-90..90 deg)</label>
            <input id="hk-leg-lat" type="number" min="-90" max="90" step="1" value="35" />
          </div>
          <div class="field">
            <label for="hk-leg-alt">Altitude (km)</label>
            <input id="hk-leg-alt" type="number" min="0" max="25" step="0.5" value="10" />
          </div>
          <div class="field">
            <label for="hk-leg-spd">Groundspeed (m/s)</label>
            <input id="hk-leg-spd" type="number" min="10" max="1000" step="10" value="240" />
          </div>
          <div class="field">
            <label for="hk-leg-hrs">Duration (hours)</label>
            <input id="hk-leg-hrs" type="number" min="0.5" max="48" step="0.5" value="10" />
          </div>
        </div>
        <div class="btn-row">
          <button type="submit" class="btn btn-sr">+ Add Flight Leg</button>
          <button type="button" class="btn" id="hk-preset-west-trip">Load 3-Leg Westbound</button>
        </div>
      </form>
    </div>
  `;
  const hkAlt = hkControls.querySelector('#hk-alt');
  const hkSpd = hkControls.querySelector('#hk-spd');
  const hkLat = hkControls.querySelector('#hk-lat');
  const hkScrub = hkControls.querySelector('#hk-scrub');
  const hkPlayBtn = hkControls.querySelector('#hk-play-btn');
  const hkScrubReadout = hkControls.querySelector('#hk-scrub-readout');
  const hkModeBtn = hkControls.querySelector('#hk-mode-toggle');
  const hkLegsListEl = hkControls.querySelector('#hk-legs-list');
  const hkAddLegForm = hkControls.querySelector('#hk-add-leg-form');
  hkScrub.addEventListener('input', () => {
    hkRenderer.stopHkAnim();
    hkPlayBtn.innerHTML = '&#9654; Play Lap';
    hkProgressFrac = Number(hkScrub.value) / 1000;
    renderHk();
  });
  hkPlayBtn.addEventListener('click', () => {
    if (hkRenderer.isHkAnimating()) {
      hkRenderer.stopHkAnim();
      hkPlayBtn.innerHTML = '&#9654; Play Lap';
      return;
    }
    const started = hkRenderer.startHkAnim(4500, {
      onProgress(p) {
        hkProgressFrac = p;
        hkScrub.value = String(Math.round(p * 1000));
        updateHkScrubReadout();
      },
      onDone() {
        hkPlayBtn.innerHTML = '&#9654; Play Lap';
      },
    });
    hkPlayBtn.textContent = started ? 'Pause Lap' : 'Lap Shown';
  });
  hkControls.querySelector('#hk-east').addEventListener('click', () => { hkMode = 'single'; hkDirection = 'east'; renderHk(); });
  hkControls.querySelector('#hk-polar').addEventListener('click', () => { hkMode = 'single'; hkDirection = 'polar'; renderHk(); });
  hkControls.querySelector('#hk-west').addEventListener('click', () => { hkMode = 'single'; hkDirection = 'west'; renderHk(); });
  hkControls.querySelector('#hk-1971-preset').addEventListener('click', () => {
    hkMode = 'single';
    hkLatitude_deg = 38;
    hkAltitude_m = 9500;
    hkAirspeed_ms = 230;
    hkLat.value = '38';
    hkAlt.value = '9500';
    hkSpd.value = '230';
    renderHk();
  });
  hkModeBtn.addEventListener('click', () => {
    hkMode = hkMode === 'multileg' ? 'single' : 'multileg';
    renderHk();
  });
  hkControls.querySelector('#hk-preset-west-trip').addEventListener('click', () => {
    hkLegs = [
      { label: 'Atlantic West (42°N)', altitude_m: 10500, airspeed_ms: 235, latitude_deg: 42, heading_deg: 270, duration_s: 15 * 3600 },
      { label: 'Pacific West (35°N)', altitude_m: 11000, airspeed_ms: 240, latitude_deg: 35, heading_deg: 265, duration_s: 16 * 3600 },
      { label: 'Asia -> Europe (28°N)', altitude_m: 10500, airspeed_ms: 230, latitude_deg: 28, heading_deg: 275, duration_s: 16 * 3600 },
    ];
    hkMode = 'multileg';
    renderHk();
  });
  hkAddLegForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const hrs = Math.max(0.5, Number(hkControls.querySelector('#hk-leg-hrs').value) || 5);
    hkLegs.push({
      label: (hkControls.querySelector('#hk-leg-label').value || '').trim() || `Leg ${hkLegs.length + 1}`,
      heading_deg: Number(hkControls.querySelector('#hk-leg-head').value) || 0,
      latitude_deg: Math.max(-90, Math.min(90, Number(hkControls.querySelector('#hk-leg-lat').value) || 0)),
      altitude_m: Math.max(0, (Number(hkControls.querySelector('#hk-leg-alt').value) || 0) * 1000),
      airspeed_ms: Math.max(10, Number(hkControls.querySelector('#hk-leg-spd').value) || 230),
      duration_s: hrs * 3600,
    });
    hkMode = 'multileg';
    renderHk();
  });
  hkAlt.addEventListener('input', () => { hkMode = 'single'; hkAltitude_m = Number(hkAlt.value); scheduler.schedule({ sub: 'hk' }); });
  hkSpd.addEventListener('input', () => { hkMode = 'single'; hkAirspeed_ms = Number(hkSpd.value); scheduler.schedule({ sub: 'hk' }); });
  hkLat.addEventListener('input', () => { hkMode = 'single'; hkLatitude_deg = Number(hkLat.value); scheduler.schedule({ sub: 'hk' }); });

  function computeHkResult() {
    if (hkMode === 'multileg' && hkLegs.length > 0) {
      const multi = engine.gr.hafeleKeatingMultiLeg(hkLegs);
      let grCum = 0;
      let srCum = 0;
      let tCum = 0;
      const totT = multi.value.totalDuration_s;
      const legPoints = multi.value.legs.map((lg) => {
        grCum += lg.grNs;
        srCum += lg.srNs;
        tCum += lg.duration_s;
        return { frac: tCum / totT, grCum, srCum, netCum: grCum + srCum };
      });
      return {
        res: multi,
        lapTime_s: multi.value.totalDuration_s,
        grNs: multi.value.grNs,
        srNs: multi.value.srNs,
        netNs: multi.value.netNs,
        legPoints,
        isMulti: true,
        effDir: (() => {
          const avgEast = hkLegs.reduce((s, l) => s + Math.sin((l.heading_deg * Math.PI) / 180), 0);
          return avgEast > 0.1 ? 'east' : avgEast < -0.1 ? 'west' : 'polar';
        })(),
      };
    }
    if (hkLatitude_deg > 0) {
      const rFlight = engine.constants.R_earth_eq.value + hkAltitude_m;
      const circScale = hkDirection === 'polar' ? 1 : Math.cos((hkLatitude_deg * Math.PI) / 180);
      const lapDist = Math.max(1000, 2 * Math.PI * rFlight * circScale);
      const duration_s = lapDist / hkAirspeed_ms;
      const heading_deg = hkDirection === 'east' ? 90 : hkDirection === 'west' ? 270 : 0;
      const multi = engine.gr.hafeleKeatingMultiLeg([
        {
          label: `${hkLatitude_deg}°N ${hkDirection}`,
          altitude_m: hkAltitude_m,
          airspeed_ms: hkAirspeed_ms,
          latitude_deg: hkLatitude_deg,
          heading_deg,
          duration_s,
        },
      ]);
      return {
        res: multi,
        lapTime_s: multi.value.totalDuration_s,
        grNs: multi.value.grNs,
        srNs: multi.value.srNs,
        netNs: multi.value.netNs,
        legPoints: null,
        isMulti: false,
        effDir: hkDirection,
      };
    }
    const res = engine.gr.hafeleKeatingIdealized({ altitude_m: hkAltitude_m, airspeed_ms: hkAirspeed_ms, direction: hkDirection });
    return {
      res,
      lapTime_s: res.value.lapTime_s,
      grNs: res.value.grNs,
      srNs: res.value.srNs,
      netNs: res.value.netNs,
      legPoints: null,
      isMulti: false,
      effDir: hkDirection,
    };
  }

  let lastHkSummary = { lapTime_s: 0, grNs: 0, srNs: 0, netNs: 0, legPoints: null };
  function updateHkScrubReadout() {
    const f = Math.max(0, Math.min(1, hkProgressFrac));
    let netNow = lastHkSummary.netNs * f;
    if (lastHkSummary.legPoints && lastHkSummary.legPoints.length > 0) {
      let prevF = 0;
      let prevN = 0;
      for (const p of lastHkSummary.legPoints) {
        if (f <= p.frac) {
          netNow = prevN + ((f - prevF) / Math.max(1e-9, p.frac - prevF)) * (p.netCum - prevN);
          break;
        }
        prevF = p.frac;
        prevN = p.netCum;
      }
    }
    hkScrubReadout.textContent = `${Math.round(f * 100)}% (${((lastHkSummary.lapTime_s / 3600) * f).toFixed(1)}h · ${netNow >= 0 ? '+' : ''}${netNow.toFixed(1)} ns)`;
  }

  function getCachedHkLegsReport() {
    const key = JSON.stringify(hkLegs);
    if (key !== cachedHkLegsKey || !cachedHkLegsReport) {
      hkMultiLegEvalCount += 1;
      cachedHkLegsReport = engine.gr.hafeleKeatingMultiLeg(hkLegs).value.legs;
      cachedHkLegsKey = key;
    }
    return cachedHkLegsReport;
  }

  function renderHk() {
    const { res, lapTime_s, grNs, srNs, netNs, legPoints, isMulti, effDir } = computeHkResult();
    lastHkSummary = { lapTime_s, grNs, srNs, netNs, legPoints };
    const observedNs = effDir === 'east' ? -59 : effDir === 'west' ? 273 : null;
    const observedErrNs = effDir === 'east' ? 10 : effDir === 'west' ? 7 : null;

    hkModeBtn.textContent = isMulti ? 'Multi-Leg Active (Switch Single)' : 'Use Multi-Leg Plan';
    hkModeBtn.className = `btn btn-sm ${isMulti ? 'btn-sr' : 'btn-primary'}`;

    hkLegsListEl.innerHTML = '';
    const legReport = isMulti ? res.value.legs : (cachedHkLegsReport ?? getCachedHkLegsReport());
    if (isMulti) {
      cachedHkLegsKey = JSON.stringify(hkLegs);
      cachedHkLegsReport = legReport;
    }
    legReport.forEach((lg, idx) => {
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${idx + 1}. ${escapeHtml(lg.label)}</span>
          <span class="mono" style="font-size:11px;color:${lg.netNs < 0 ? 'var(--color-warn)' : 'var(--color-exact)'};">${lg.netNs >= 0 ? '+' : ''}${lg.netNs.toFixed(1)} ns</span>
        </div>
        <div class="muted-note mono" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>${lg.latitude_deg}°N · hdg ${lg.heading_deg}° · ${(lg.altitude_m / 1000).toFixed(1)} km · ${(lg.duration_s / 3600).toFixed(1)}h</span>
        </div>
      `;
      if (hkLegs.length > 1) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-sm btn-danger';
        del.textContent = 'Remove';
        del.addEventListener('click', () => {
          hkLegs.splice(idx, 1);
          renderHk();
        });
        row.querySelector('.muted-note').appendChild(del);
      }
      hkLegsListEl.appendChild(row);
    });

    hkRenderer.setHafeleKeating({ direction: effDir, lapHours: lapTime_s / 3600, grNs, srNs, netNs, observedNs, observedErrNs, latitudeDeg: hkLatitude_deg, legPoints, progressFrac: hkProgressFrac });
    hkScrub.value = String(Math.round(hkProgressFrac * 1000));
    updateHkScrubReadout();
    hkControls.querySelector('#hk-east').className = `pill-btn ${!isMulti && hkDirection === 'east' ? 'active active-warn' : ''}`;
    hkControls.querySelector('#hk-polar').className = `pill-btn ${!isMulti && hkDirection === 'polar' ? 'active active-sr' : ''}`;
    hkControls.querySelector('#hk-west').className = `pill-btn ${!isMulti && hkDirection === 'west' ? 'active active-exact' : ''}`;
    hkControls.querySelector('#hk-1971-preset').className = `pill-btn ${!isMulti && hkLatitude_deg === 38 && hkAltitude_m === 9500 ? 'active active-gr' : ''}`;
    hkControls.querySelector('#hk-alt-lbl').textContent = `${(hkAltitude_m / 1000).toFixed(1)} km`;
    hkControls.querySelector('#hk-spd-lbl').textContent = `${hkAirspeed_ms} m/s`;
    hkControls.querySelector('#hk-lat-lbl').textContent = hkLatitude_deg === 0 ? '0° (Equator)' : `${hkLatitude_deg}°N (spin x${Math.cos((hkLatitude_deg * Math.PI) / 180).toFixed(2)})`;
    const badgeSlot = hkControls.querySelector('#hk-badge');
    badgeSlot.innerHTML = '';
    badgeSlot.appendChild(inspector.makeBadgeButton(res, isMulti || hkLatitude_deg > 0 ? 'Hafele-Keating Multi-Leg Model' : 'Hafele-Keating Idealized Model'));
    const metrics = hkControls.querySelector('#hk-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('GR Altitude Gain', `+${grNs.toFixed(1)} ns`, 'Height speedup (all legs)', 'gr', res),
      makeMetricCard('SR Velocity Term', `${srNs >= 0 ? '+' : ''}${srNs.toFixed(1)} ns`, effDir === 'east' ? 'Faster than ground' : effDir === 'polar' ? 'Minimal spin cross-term' : 'Slower than ground', 'sr', res),
      makeMetricCard(isMulti ? `${hkLegs.length}-Leg Cumulative` : hkLatitude_deg > 0 ? `Net @ ${hkLatitude_deg}°N` : 'Net Idealized Lap', `${netNs >= 0 ? '+' : ''}${netNs.toFixed(1)} ns`, `${(lapTime_s / 3600).toFixed(1)} hr duration`, netNs < 0 ? 'warn' : 'exact', res),
      makeMetricCard(
        observedNs !== null ? '1971 Observed' : 'Midpoint Check',
        observedNs !== null ? `${observedNs >= 0 ? '+' : ''}${observedNs} ± ${observedErrNs} ns` : 'Zero Sagnac Offset',
        observedNs !== null ? 'USNO cesium clocks' : 'Exact mean of East & West',
        'exact',
        res,
      ),
    );
    lastHkSnap = {
      direction: isMulti ? 'Multi-Leg' : effDir,
      grNs,
      srNs,
      netNs,
      altitude_m: hkAltitude_m,
      airspeed_ms: hkAirspeed_ms,
      latitude_deg: hkLatitude_deg,
    };
    if (activeSub === 'hk') syncGravityAdaptive();
  }

  muonsEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Cosmic-Ray Muon Survival Lab</h2>
        <span id="mu-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Deterministic cohort &amp; Drop:</strong> tap <strong>Drop Cohort</strong> to watch stratified particles descend from altitude — exact survival matches <span class="mono">exp(&minus;h/meanRange)</span> within <span class="mono">&plusmn;1/N</span>.</li>
        <li><strong>Dual reference frames:</strong> switch <em>Earth Frame</em> (<span class="mono">&gamma;&tau;<sub>0</sub></span> time dilation) vs <em>Muon Frame</em> (<span class="mono">h/&gamma;</span> length contraction) — both predict identical survivors!</li>
        <li><strong>Tune Height, Speed &amp; Proper Lifetime (&tau;<sub>0</sub>):</strong> test how shorter or longer particle lifetimes shift classical (crimson) vs relativistic (teal) arrival rates.</li>
      </ul>
      <div class="clock-controls" style="margin-top:0;margin-bottom:8px;">
        <button type="button" class="btn btn-sm btn-primary" id="mu-drop-btn">&#9654; Drop Cohort</button>
        <button type="button" class="pill-btn active active-gr" id="mu-frame-earth">Earth Frame</button>
        <button type="button" class="pill-btn" id="mu-frame-muon">Muon Frame</button>
        <button type="button" class="pill-btn active active-sr" id="mu-n-100">N=100</button>
        <button type="button" class="pill-btn" id="mu-n-500">N=500</button>
      </div>
      <div class="muon-shaft">
        <div class="muon-col">
          <span class="mono" id="mu-cls-pct" style="color:var(--color-warn);font-weight:700;"></span>
          <div class="muon-bar-wrap"><div class="muon-bar-fill" id="mu-cls-bar" style="background:var(--color-warn);"></div></div>
          <span class="muted-note">Classical (No SR)</span>
        </div>
        <div class="muon-col">
          <span class="mono" id="mu-rel-pct" style="color:var(--color-exact);font-weight:700;"></span>
          <div class="muon-bar-wrap"><div class="muon-bar-fill" id="mu-rel-bar" style="background:var(--color-exact);"></div></div>
          <span class="muted-note" id="mu-rel-lbl"></span>
        </div>
      </div>
      <div class="pill-row" style="margin-top:10px;">
        <button type="button" class="pill-btn" id="mu-mw">Mt. Washington (1,917 m)</button>
        <button type="button" class="pill-btn" id="mu-ev">Everest (8,849 m)</button>
        <button type="button" class="pill-btn" id="mu-atm">Upper Atm (15 km)</button>
      </div>
      <div class="field-grid" style="margin-top:10px;">
        <div class="field">
          <label for="mu-h">Height: <span id="mu-h-lbl" class="mono"></span></label>
          <input id="mu-h" type="range" min="500" max="15000" step="100" value="${muonHeight_m}" />
        </div>
        <div class="field">
          <label for="mu-b">Speed: <span id="mu-b-lbl" class="mono"></span></label>
          <input id="mu-b" type="range" min="500" max="999" step="1" value="${Math.round(muonBeta * 1000)}" />
        </div>
      </div>
      <div class="field" style="margin-top:8px;">
        <label for="mu-tau">Proper Lifetime &tau;<sub>0</sub>: <span id="mu-tau-lbl" class="mono">2.20 us (muon)</span></label>
        <input id="mu-tau" type="range" min="5" max="100" step="1" value="22" />
      </div>
      <div class="metric-grid" id="mu-metrics" style="margin-top:10px;"></div>
      <div class="callout exact" id="mu-callout" style="margin-top:10px;"></div>
    </div>
  `;
  const muDropBtn = muonsEl.querySelector('#mu-drop-btn');
  const muonRenderer = createMuonRenderer(container.querySelector('#muon-canvas'), {
    onDone() {
      muDropBtn.innerHTML = '&#9654; Drop Cohort';
    },
  });
  const muH = muonsEl.querySelector('#mu-h');
  const muB = muonsEl.querySelector('#mu-b');
  const muTau = muonsEl.querySelector('#mu-tau');
  muDropBtn.addEventListener('click', () => {
    if (muonRenderer.isRunning()) {
      muonRenderer.stop();
      muDropBtn.innerHTML = '&#9654; Drop Cohort';
    } else {
      const started = muonRenderer.startDrop(3400);
      muDropBtn.textContent = started ? 'Stop Drop' : 'Arrived';
    }
  });
  muonsEl.querySelector('#mu-frame-earth').addEventListener('click', () => { muonFrame = 'earth'; renderMuons(); });
  muonsEl.querySelector('#mu-frame-muon').addEventListener('click', () => { muonFrame = 'muon'; renderMuons(); });
  muonsEl.querySelector('#mu-n-100').addEventListener('click', () => { muonCohortSize = 100; renderMuons(); });
  muonsEl.querySelector('#mu-n-500').addEventListener('click', () => { muonCohortSize = 500; renderMuons(); });
  muonsEl.querySelector('#mu-mw').addEventListener('click', () => { muonHeight_m = 1917; muonBeta = 0.994; muonTau0_us = 2.2; muH.value = '1917'; muB.value = '994'; muTau.value = '22'; renderMuons(); });
  muonsEl.querySelector('#mu-ev').addEventListener('click', () => { muonHeight_m = 8848.86; muH.value = '8849'; renderMuons(); });
  muonsEl.querySelector('#mu-atm').addEventListener('click', () => { muonHeight_m = 15000; muH.value = '15000'; renderMuons(); });
  muH.addEventListener('input', () => { muonHeight_m = Number(muH.value); scheduler.schedule({ sub: 'muons' }); });
  muB.addEventListener('input', () => { muonBeta = Number(muB.value) / 1000; scheduler.schedule({ sub: 'muons' }); });
  muTau.addEventListener('input', () => { muonTau0_us = Number(muTau.value) / 10; scheduler.schedule({ sub: 'muons' }); });

  function renderMuons() {
    const tau0_s = muonTau0_us * 1e-6;
    const res = engine.sr.muonSurvival(muonHeight_m, muonBeta, tau0_s);
    const classPct = res.value.classicalSurvivalFraction * 100;
    const relPct = res.value.relativisticSurvivalFraction * 100;
    const expectedFrom563Class = 563 * res.value.classicalSurvivalFraction;
    const expectedFrom563Rel = 563 * res.value.relativisticSurvivalFraction;

    muonRenderer.setState({
      height_m: muonHeight_m,
      beta: muonBeta,
      gamma: res.value.gamma,
      tau0_us: muonTau0_us,
      classicalMeanRange_m: res.value.classicalMeanRange_m,
      relativisticMeanRange_m: res.value.relativisticMeanRange_m,
      classicalSurvival: res.value.classicalSurvivalFraction,
      relativisticSurvival: res.value.relativisticSurvivalFraction,
      cohortSize: muonCohortSize,
      frame: muonFrame,
    });
    muonsEl.querySelector('#mu-frame-earth').className = `pill-btn ${muonFrame === 'earth' ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-frame-muon').className = `pill-btn ${muonFrame === 'muon' ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-n-100').className = `pill-btn ${muonCohortSize === 100 ? 'active active-sr' : ''}`;
    muonsEl.querySelector('#mu-n-500').className = `pill-btn ${muonCohortSize === 500 ? 'active active-sr' : ''}`;

    muonsEl.querySelector('#mu-cls-pct').textContent = classPct < 0.01 ? `<0.01% (${classPct.toExponential(1)}%)` : `${classPct.toFixed(2)}%`;
    const clsBar = muonsEl.querySelector('#mu-cls-bar');
    // Honest bar scaling: do NOT inflate tiny classical survival to a fake 1% bar
    clsBar.style.height = classPct < 0.05 ? '1px' : `${Math.min(100, classPct)}%`;
    muonsEl.querySelector('#mu-rel-pct').textContent = `${relPct.toFixed(2)}%`;
    muonsEl.querySelector('#mu-rel-bar').style.height = relPct < 0.05 ? '1px' : `${Math.min(100, relPct)}%`;
    muonsEl.querySelector('#mu-rel-lbl').textContent = `Relativistic (γ=${res.value.gamma.toFixed(2)})`;
    muonsEl.querySelector('#mu-mw').className = `pill-btn ${muonHeight_m === 1917 && Math.abs(muonTau0_us - 2.2) < 0.01 ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-ev').className = `pill-btn ${Math.abs(muonHeight_m - 8848.86) < 1 ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-atm').className = `pill-btn ${muonHeight_m === 15000 ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-h-lbl').textContent = `${Math.round(muonHeight_m)} m`;
    muonsEl.querySelector('#mu-b-lbl').textContent = `${muonBeta.toFixed(3)}c`;
    muonsEl.querySelector('#mu-tau-lbl').textContent = `${muonTau0_us.toFixed(2)} us${Math.abs(muonTau0_us - 2.2) < 0.01 ? ' (muon)' : ''}`;
    muonsEl.querySelector('#mu-callout').innerHTML = `<strong>Frisch&ndash;Smith (1963):</strong> Out of <span class="mono">563/hr</span> muons at Mt. Washington, sea level measured <strong><span class="mono">412/hr</span></strong> (classical prediction ~27/hr; this simplified single-speed column predicts <span class="mono">${expectedFrom563Rel.toFixed(0)}/hr</span> vs <span class="mono">${expectedFrom563Class.toFixed(1)}/hr</span> classical).${muonFrame === 'muon' ? ` <em>Muon frame: column contracts to ${(muonHeight_m / res.value.gamma).toFixed(0)} m!</em>` : ''}`;
    const badgeSlot = muonsEl.querySelector('#mu-badge');
    badgeSlot.innerHTML = '';
    badgeSlot.appendChild(inspector.makeBadgeButton(res, 'Cosmic-Ray Muon Survival'));
    const metrics = muonsEl.querySelector('#mu-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Flight Time (Earth)', `${(res.value.coordTime_s * 1e6).toFixed(2)} us`, `Proper τ0 = ${muonTau0_us.toFixed(2)} us`, '', res),
      makeMetricCard('Mean Range (SR)', `${res.value.relativisticMeanRange_m.toFixed(1)} m`, `Classical: ${res.value.classicalMeanRange_m.toFixed(1)} m`, 'exact', res),
    );
    lastMuonSnap = {
      height_m: muonHeight_m,
      beta: muonBeta,
      gamma: res.value.gamma,
      classicalPct: classPct,
      relPct,
      frame: muonFrame,
    };
    if (activeSub === 'muons') syncGravityAdaptive();
  }

  // Stage 4: Lensing, Eclipse 1919, RK4 Orbits + Neutron Star Visibility
  lensingControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Weak-Field Point-Mass Lensing</h2>
        <span id="glens-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Drag directly on the canvas</strong> (or tap presets) to move the grey background star behind the amber lens mass.</li>
        <li><strong>Align near center (<span class="mono">u &approx; 0</span>):</strong> double blue/teal images stretch into a full Einstein Ring!</li>
        <li><strong>Astronomical Ring Scale (&theta;<sub>E</sub>):</strong> pick a physical star, galaxy, or cluster mass to compute its real angular Einstein radius in arcseconds.</li>
      </ul>
      <div class="pill-row">
        <button type="button" class="pill-btn" id="glens-ring">Align Einstein Ring (u = 0)</button>
        <button type="button" class="pill-btn" id="glens-offset">Offset Double Image</button>
      </div>
      <div class="field" style="margin-top:8px;">
        <label for="glens-mass">Lens Mass Multiplier: <span id="glens-mass-lbl" class="mono" style="color:var(--color-gr);">1.00&times; (&theta;<sub>E</sub> &prop; &radic;M)</span></label>
        <input id="glens-mass" type="range" min="25" max="400" step="5" value="100" />
      </div>
      <div class="field" style="margin-top:8px;">
        <label for="glens-astro">Physical Lens System (&theta;<sub>E</sub> Scale)</label>
        <select id="glens-astro"></select>
      </div>
      <div class="metric-grid" id="glens-metrics" style="margin-top:10px;"></div>
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-sm" id="glens-cosmos-btn">Compare FLRW in Cosmos &rarr;</button>
      </div>
      <p class="muted-note" style="margin-top:8px;">Drag anywhere on the canvas to move the background source star behind the amber lens mass.</p>
    </div>
  `;
  const glensAstroSel = lensingControls.querySelector('#glens-astro');
  const glensMassSlider = lensingControls.querySelector('#glens-mass');
  const glensMassLbl = lensingControls.querySelector('#glens-mass-lbl');
  glensAstroSel.innerHTML = ASTRO_LENSES.map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
  glensAstroSel.value = lensAstroId;
  glensMassSlider.addEventListener('input', () => {
    lensMassMult = Number(glensMassSlider.value) / 100;
    scheduler.schedule({ sub: 'lensing' });
  });
  glensAstroSel.addEventListener('change', () => {
    lensAstroId = glensAstroSel.value;
    if (lensAstroId !== 'flrw-cosmos-lens') cosmosLensOverride = null;
    renderLensing();
  });
  lensingControls.querySelector('#glens-ring').addEventListener('click', () => { lensSrcX = 0; lensSrcY = 0; renderLensing(); });
  lensingControls.querySelector('#glens-offset').addEventListener('click', () => { lensSrcX = 0.65; lensSrcY = 0.25; renderLensing(); });
  lensingControls.querySelector('#glens-cosmos-btn').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const zS = cosmosLensOverride?.zSource ?? Math.max(0.8, Number(snap.cosmoRedshift ?? 1.5));
    const zL = cosmosLensOverride?.zLens ?? Math.min(0.5, zS * 0.45);
    const cosmosIntent = buildCosmosIntentFromGravity({
      zSource: zS,
      zLens: zL,
      modelId: cosmosLensOverride?.modelId ?? snap.cosmoModelId ?? 'planck-2018',
    });
    engine.bus.publish({ activeWorkspace: 'cosmos', cosmoRedshift: zS, cosmosIntent });
  });

  function renderLensing() {
    const thetaEVis = Math.sqrt(Math.max(0.05, lensMassMult));
    const betaMag = Math.hypot(lensSrcX, lensSrcY);
    const betaNorm = betaMag / thetaEVis;
    const res = engine.lensing.pointMassImages(betaNorm, thetaEVis);
    const preset = ASTRO_LENSES.find((l) => l.id === lensAstroId) ?? ASTRO_LENSES[0];
    const snap = engine.bus.getSnapshot();
    const pc = engine.constants.pc.value;
    glensMassLbl.textContent = `${lensMassMult.toFixed(2)}× (θE ×${thetaEVis.toFixed(2)})`;
    let einsteinRes;
    let ringSub;
    if (preset.flrw) {
      const ov = cosmosLensOverride;
      const zS = ov?.zSource ? Math.max(0.1, Number(ov.zSource)) : Math.max(0.8, Number(snap.cosmoRedshift ?? 1.5));
      const rawZL = ov?.zLens !== undefined && ov?.zLens !== null ? Number(ov.zLens) : Math.min(0.5, zS * 0.45);
      const zL = Math.max(0, Math.min(zS - 0.05, rawZL));
      const cosSpec = snap.cosmoModelId === 'custom-flrw' && snap.cosmoCustomParams
        ? snap.cosmoCustomParams
        : (ov?.modelId || snap.cosmoModelId || 'planck-2018');
      einsteinRes = engine.cosmology.cosmologicalEinsteinLens(zL, zS, {
        lensSolarMass: (ov?.lensSolarMass ?? preset.solarMass) * lensMassMult,
        rawParams: cosSpec,
      });
      ringSub = `FLRW zL=${zL.toFixed(2)} -> zS=${zS.toFixed(2)} (D_LS=${einsteinRes.value.dLS_Mpc.toFixed(0)} Mpc)`;
    } else {
      einsteinRes = engine.lensing.einsteinRadiusArcsec({
        gm_m3s2: preset.solarMass * lensMassMult * engine.constants.GM_sun.value,
        dLens_m: preset.dL_pc * pc,
        dSource_m: preset.dS_pc * pc,
      });
      ringSub = preset.name.split(' (')[0];
    }
    const thArc = einsteinRes.value.thetaE_arcsec;
    const thStr = thArc < 0.01 ? `${(thArc * 1000).toFixed(3)} mas` : `${thArc.toFixed(3)}"`;
    lensingRenderer.setLensing({
      srcX: lensSrcX,
      srcY: lensSrcY,
      thetaE: thetaEVis,
      physicalLabel: thStr,
      showGrid: layerManager.isActive('lens-grid'),
      gridOpacity: layerManager.getOpacity('lens-grid'),
      showVectorField: layerManager.isActive('grav-field'),
      vectorOpacity: layerManager.getOpacity('grav-field'),
    });
    const badge = lensingControls.querySelector('#glens-badge');
    badge.innerHTML = '';
    badge.appendChild(inspector.makeBadgeButton(res, 'Point-Mass Thin-Lens Equation'));
    const metrics = lensingControls.querySelector('#glens-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Source Offset (u)', `${betaNorm.toFixed(3)} θE`, res.value.isEinsteinRing ? 'Einstein Ring!' : 'Double image regime', res.value.isEinsteinRing ? 'exact' : 'sr', res),
      makeMetricCard('Total Mag. (μ)', res.value.totalMagnification >= 999 ? '≫100×*' : `${res.value.totalMagnification.toFixed(2)}×`, 'u -> 0 amplifies background flux', 'gr', res),
      makeMetricCard('Physical Ring θE', thStr, ringSub, 'gr', einsteinRes),
      makeMetricCard('Image Split (θ±)', `+${res.value.thetaPlus.toFixed(2)} / ${res.value.thetaMinus.toFixed(2)} θE₀`, '|θ+·θ−| = θE² conserved', 'sr', res),
    );
    lastLensingSnap = {
      u: betaNorm,
      totalMag: res.value.totalMagnification,
      thetaE_arcsec: thArc,
      presetName: preset.name.split(' (')[0],
      massMult: lensMassMult,
    };
    if (activeSub === 'lensing') syncGravityAdaptive();
  }

  eclipseControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Eddington 1919 Solar Limb Test</h2>
        <span id="gecl-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Drag the amber probe star</strong> (or slide <span class="mono">b / R<sub>&odot;</sub></span>) to watch both predictions fall as <span class="mono">1/b</span> — GR stays exactly <strong>2&times; Newton</strong> everywhere outside the Sun.</li>
        <li><strong>Magnification:</strong> tap <strong>1&times; True Scale</strong> to see why raw <span class="mono">1.7512&Prime;</span> is invisible (~1/550 of <span class="mono">R<sub>&odot;</sub></span>) without plate enlargement.</li>
      </ul>
      <div class="drag-lock-row">
        <button type="button" class="pill-btn" id="gecl-drag-lock" aria-pressed="false">Lock Canvas Drag</button>
        <button type="button" class="pill-btn" id="gecl-b-limb">Grazing (1.05 R☉)</button>
        <button type="button" class="pill-btn" id="gecl-b-2">2.00 R☉</button>
      </div>
      <div class="pill-row">
        <button type="button" class="pill-btn active active-exact" id="gecl-gr">Show GR</button>
        <button type="button" class="pill-btn active active-sr" id="gecl-nw">Show Newton</button>
        <button type="button" class="pill-btn" id="gecl-exag-1">1&times; True Scale</button>
        <button type="button" class="pill-btn active active-gr" id="gecl-exag-600">600&times; View</button>
      </div>
      <div class="field-grid" style="margin-top:10px;">
        <div class="field">
          <label for="gecl-b">Probe Limb Dist b: <span id="gecl-b-lbl" class="mono">1.15 R☉</span></label>
          <input id="gecl-b" type="range" min="102" max="350" step="1" value="115" />
        </div>
        <div class="field">
          <label for="gecl-exag">Magnification: <span id="gecl-exag-lbl" class="mono">600&times;</span></label>
          <input id="gecl-exag" type="range" min="1" max="1000" step="1" value="600" />
        </div>
      </div>
      <div class="metric-grid" id="gecl-metrics" style="margin-top:10px;"></div>
      <div class="callout" style="margin-top:10px;">
        <strong>1919 Historical Context &amp; Limitations:</strong> Dyson, Eddington &amp; Davidson measured <strong>1.98 &plusmn; 0.16&Prime;</strong> (Sobral 4&Prime; astrographic) and <strong>1.61 &plusmn; 0.40&Prime;</strong> (Pr&iacute;ncipe), excluding the 13&Prime; Sobral plate affected by thermal focus drift. Modern VLBI/Gaia radio &amp; optical astrometry confirms GR to <strong>&lt;0.01%</strong>. Surrounding stars above are illustrative, not exact 1919 Hyades plate positions.
      </div>
    </div>
  `;
  const geclGrBtn = eclipseControls.querySelector('#gecl-gr');
  const geclNwBtn = eclipseControls.querySelector('#gecl-nw');
  const geclBSlider = eclipseControls.querySelector('#gecl-b');
  const geclExagSlider = eclipseControls.querySelector('#gecl-exag');
  const geclDragLockBtn = eclipseControls.querySelector('#gecl-drag-lock');
  const eclipseStageEl = container.querySelector('#eclipse-canvas').parentElement;
  geclDragLockBtn.addEventListener('click', () => {
    eclipseDragLocked = !eclipseDragLocked;
    eclipseRenderer.setDragLocked(eclipseDragLocked);
    eclipseStageEl?.classList.toggle('drag-locked', eclipseDragLocked);
    geclDragLockBtn.className = `pill-btn ${eclipseDragLocked ? 'active active-sr' : ''}`;
    geclDragLockBtn.setAttribute('aria-pressed', String(eclipseDragLocked));
    geclDragLockBtn.textContent = eclipseDragLocked ? 'Canvas Drag Locked' : 'Lock Canvas Drag';
  });
  eclipseControls.querySelector('#gecl-b-limb').addEventListener('click', () => { eclipseProbeB = 1.05; geclBSlider.value = '105'; renderEclipse(); });
  eclipseControls.querySelector('#gecl-b-2').addEventListener('click', () => { eclipseProbeB = 2.0; geclBSlider.value = '200'; renderEclipse(); });
  eclipseControls.querySelector('#gecl-exag-1').addEventListener('click', () => { eclipseExag = 1; geclExagSlider.value = '1'; renderEclipse(); });
  eclipseControls.querySelector('#gecl-exag-600').addEventListener('click', () => { eclipseExag = 600; geclExagSlider.value = '600'; renderEclipse(); });
  geclBSlider.addEventListener('input', () => { eclipseProbeB = Number(geclBSlider.value) / 100; scheduler.schedule({ sub: 'eclipse' }); });
  geclExagSlider.addEventListener('input', () => { eclipseExag = Number(geclExagSlider.value); scheduler.schedule({ sub: 'eclipse' }); });
  geclGrBtn.addEventListener('click', () => { showEclipseGR = !showEclipseGR; setLayerSafe('curve-gr', showEclipseGR); renderEclipse(); });
  geclNwBtn.addEventListener('click', () => { showEclipseNewton = !showEclipseNewton; setLayerSafe('curve-newton', showEclipseNewton); renderEclipse(); });

  function renderEclipse() {
    const rSun = engine.constants.R_sun.value;
    const defl = engine.gr.solarLightDeflection(eclipseProbeB * rSun);
    const limbDefl = engine.gr.solarLightDeflection();
    eclipseRenderer.setEclipse({
      showGR: showEclipseGR,
      showNewton: showEclipseNewton,
      exag: eclipseExag,
      probeB: eclipseProbeB,
      probeAngle: eclipseProbeAngle,
      grArcsec: defl.value.deflection_arcsec,
      newtonArcsec: defl.value.newtonian_arcsec,
    });
    geclGrBtn.className = `pill-btn ${showEclipseGR ? 'active active-exact' : ''}`;
    geclNwBtn.className = `pill-btn ${showEclipseNewton ? 'active active-sr' : ''}`;
    eclipseControls.querySelector('#gecl-exag-1').className = `pill-btn ${eclipseExag === 1 ? 'active active-warn' : ''}`;
    eclipseControls.querySelector('#gecl-exag-600').className = `pill-btn ${eclipseExag === 600 ? 'active active-gr' : ''}`;
    eclipseControls.querySelector('#gecl-b-lbl').textContent = `${eclipseProbeB.toFixed(2)} R☉`;
    eclipseControls.querySelector('#gecl-exag-lbl').textContent = eclipseExag <= 10 ? `${eclipseExag}× (near true)` : `${eclipseExag}×`;
    const badge = eclipseControls.querySelector('#gecl-badge');
    badge.innerHTML = '';
    badge.appendChild(
      inspector.makeBadgeButton(
        engine.accuracy.createScienceResult({
          value: eclipseExag,
          unit: 'x',
          tier: engine.accuracy.ACCURACY_TIERS.EDUCATIONAL_VISUAL,
          model: 'eddington-1919-plate-magnified',
          validRange: `Illustrative ${eclipseExag}x radial displacement exaggeration (true scale = 1x)`,
          approximationNote: 'True 1.7512" limb deflection is ~1/550 of the Sun radius and invisible without magnification.',
          sourceRef: 'Dyson/Eddington/Davidson (1919); IAU 2015',
          representation: engine.accuracy.REPRESENTATIONS.OPTICAL,
          exaggerationFactor: Math.max(1, eclipseExag),
        }),
        'Eddington 1919 Magnified Plate',
      ),
    );
    const metrics = eclipseControls.querySelector('#gecl-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('GR @ Probe b', `${defl.value.deflection_arcsec.toFixed(4)}"`, `Limb (1.0 R☉): ${limbDefl.value.deflection_arcsec.toFixed(4)}"`, 'exact', defl),
      makeMetricCard('Newton @ Probe b', `${defl.value.newtonian_arcsec.toFixed(4)}"`, `Limb: ${limbDefl.value.newtonian_arcsec.toFixed(4)}" (exact ½ GR)`, 'sr', defl),
    );
    lastEclipseSnap = {
      probeB: eclipseProbeB,
      exag: eclipseExag,
      grArcsec: defl.value.deflection_arcsec,
      newtonArcsec: defl.value.newtonian_arcsec,
    };
    if (activeSub === 'eclipse') syncGravityAdaptive();
  }

  orbitsControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Extreme Gravity Canvas View</h2>
      </div>
      <ul class="guide-points">
        <li><strong>Switch diagram above:</strong> inspect <em>RK4 Orbit Precession</em>, <em>Beloborodov NS Sky Bending</em>, or the <em>GW Binary Quadrupole Waveform</em> (leading-order approximation, not numerical relativity).</li>
      </ul>
      <div class="pill-row">
        <button type="button" class="pill-btn active active-gr" id="gext-mode-orbits">Orbit Precession</button>
        <button type="button" class="pill-btn" id="gext-mode-ns">NS Sky Bending</button>
        <button type="button" class="pill-btn" id="gext-mode-gw">GW Inspiral &amp; Wave</button>
      </div>
    </div>
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Schwarzschild RK4 Orbit Precession</h2>
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-primary" id="gorb-anim-btn">&#9654; Animate</button>
          <span id="gorb-badge"></span>
        </div>
      </div>
      <ul class="guide-points">
        <li><strong>Lower angular momentum (<span class="mono">&ell;&#x0303;</span>):</strong> orbits swing closer to <span class="mono">r_s</span>, creating dramatic amber rosette precession vs the dashed closed Newtonian ellipse (or plunge inside <span class="mono">r_s</span>!).</li>
        <li><strong>Energy drift (<span class="mono">|&Delta;E|</span>):</strong> near zero confirms numerical stability of the RK4 integrator. Scrub phase below without recomputing!</li>
      </ul>
      <div class="field-grid">
        <div class="field">
          <label for="gorb-ell">Ang. Momentum ℓ̃: <span id="gorb-ell-lbl" class="mono">3.8</span></label>
          <input id="gorb-ell" type="range" min="25" max="120" step="1" value="38" />
        </div>
        <div class="field">
          <label for="gorb-ecc">Eccentricity e: <span id="gorb-ecc-lbl" class="mono">0.30</span></label>
          <input id="gorb-ecc" type="range" min="5" max="60" step="1" value="30" />
        </div>
      </div>
      <div class="field" style="margin-top:8px;">
        <label for="gorb-scrub">Orbit Phase Scrub: <span id="gorb-scrub-lbl" class="mono">start</span></label>
        <input id="gorb-scrub" type="range" min="0" max="1000" step="1" value="0" />
      </div>
      <div class="metric-grid" id="gorb-metrics" style="margin-top:10px;"></div>
    </div>
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Neutron Star Sky Bending (Beloborodov 2002)</h2>
        <span id="gns-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Why &gt;50% is visible:</strong> extreme gravity bends light rays from the far side of a compact star toward your eye! Slide compactness <span class="mono">r<sub>s</sub>/R</span> or switch the canvas view to <em>NS Sky Bending</em>.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <label for="gns-compact">Compactness r<sub>s</sub>/R: <span id="gns-compact-lbl" class="mono">0.413 (1.4 M☉ NS)</span></label>
        <input id="gns-compact" type="range" min="50" max="480" step="1" value="413" />
      </div>
      <div class="pill-row" style="margin-bottom:8px;">
        <button type="button" class="pill-btn active active-exact" id="gns-preset-14">1.4 M☉, 10 km (0.413)</button>
        <button type="button" class="pill-btn" id="gns-view-btn">Show on Canvas</button>
      </div>
      <div class="metric-grid" id="gns-metrics"></div>
    </div>
    <div class="card" id="ggw-card">
      <div class="card-header">
        <h2 class="card-title">Gravitational-Wave Binary Quadrupole Lab</h2>
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-primary" id="ggw-anim-btn">&#9654; Wave</button>
          <span id="ggw-badge"></span>
        </div>
      </div>
      <ul class="guide-points">
        <li><strong>Pick a compact binary or slide separation (<span class="mono">a / r<sub>s,tot</sub></span>):</strong> shrinking orbit diameter raises orbital chirp frequency (<span class="mono">f<sub>gw</sub> = 2f<sub>orb</sub></span>), quadrupole luminosity, and strain (<span class="mono">h<sub>0</sub></span>)!</li>
        <li><strong>Wide Binary Log Scale:</strong> Hulse&ndash;Taylor (<span class="mono">230,000 r<sub>s</sub>, 6.4 kpc</span>) switches automatically to log range so values never clip.</li>
      </ul>
      <div class="pill-row" id="ggw-presets"></div>
      <div class="pill-row" style="margin-top:6px;">
        <button type="button" class="pill-btn active active-gr" id="ggw-sep-scale-close">Close (3&ndash;300 r_s)</button>
        <button type="button" class="pill-btn" id="ggw-sep-scale-wide">Wide Log (3&ndash;300k r_s)</button>
      </div>
      <div class="field-grid" style="margin-top:10px;">
        <div class="field">
          <label for="ggw-sep">Separation: <span id="ggw-sep-lbl" class="mono">3.0 r_s</span></label>
          <input id="ggw-sep" type="range" min="3" max="300" step="1" value="3" />
        </div>
        <div class="field">
          <label for="ggw-dist">Distance (log): <span id="ggw-dist-lbl" class="mono">410 Mpc</span></label>
          <input id="ggw-dist" type="range" min="0" max="1000" step="1" value="935" />
        </div>
      </div>
      <div class="metric-grid" id="ggw-metrics" style="margin-top:10px;"></div>
      <p class="muted-note" style="margin-top:8px;"><strong>Approximation Notice:</strong> Leading-order Peters&ndash;Mathews (1963) circular quadrupole waveform — <strong>NOT</strong> a full numerical-relativity merger or ringdown simulation.</p>
    </div>
  `;
  const gorbEll = orbitsControls.querySelector('#gorb-ell');
  const gorbEcc = orbitsControls.querySelector('#gorb-ecc');
  const gorbScrub = orbitsControls.querySelector('#gorb-scrub');
  const gorbAnimBtn = orbitsControls.querySelector('#gorb-anim-btn');
  const gnsCompactInput = orbitsControls.querySelector('#gns-compact');
  const ggwPresetsEl = orbitsControls.querySelector('#ggw-presets');
  const ggwSepInput = orbitsControls.querySelector('#ggw-sep');
  const ggwDistInput = orbitsControls.querySelector('#ggw-dist');
  const ggwAnimBtn = orbitsControls.querySelector('#ggw-anim-btn');

  const gwDistFromSlider = (v) => Math.pow(10, -3 + (Math.max(0, Math.min(1000, v)) / 1000) * 6); // 0.001..1000 Mpc
  const gwSliderFromDist = (d) => Math.max(0, Math.min(1000, Math.round(((Math.log10(Math.max(0.001, Math.min(1000, d))) + 3) / 6) * 1000)));
  const gwSepFromWideSlider = (v) => 3 * Math.pow(100000, Math.max(0, Math.min(1000, v)) / 1000); // 3..300000 r_s
  const gwWideSliderFromSep = (s) => Math.max(0, Math.min(1000, Math.round((Math.log10(Math.max(3, Math.min(300000, s)) / 3) / 5) * 1000)));

  function syncGwSepControlMode() {
    if (gwWideLogScale) {
      ggwSepInput.min = '0';
      ggwSepInput.max = '1000';
      ggwSepInput.value = String(gwWideSliderFromSep(gwSepOverRs));
    } else {
      ggwSepInput.min = '3';
      ggwSepInput.max = '300';
      ggwSepInput.value = String(Math.max(3, Math.min(300, Math.round(gwSepOverRs))));
    }
    orbitsControls.querySelector('#ggw-sep-scale-close').className = `pill-btn ${!gwWideLogScale ? 'active active-gr' : ''}`;
    orbitsControls.querySelector('#ggw-sep-scale-wide').className = `pill-btn ${gwWideLogScale ? 'active active-gr' : ''}`;
  }
  ggwDistInput.value = String(gwSliderFromDist(gwDistMpc));

  orbitsControls.querySelector('#gext-mode-orbits').addEventListener('click', () => { extVisualMode = 'orbits'; renderOrbits(); });
  orbitsControls.querySelector('#gext-mode-ns').addEventListener('click', () => { extVisualMode = 'ns-bending'; renderOrbits(); });
  orbitsControls.querySelector('#gext-mode-gw').addEventListener('click', () => { extVisualMode = 'gw-waveform'; renderOrbits(); });
  orbitsControls.querySelector('#gns-view-btn').addEventListener('click', () => { extVisualMode = 'ns-bending'; renderOrbits(); });
  orbitsControls.querySelector('#gns-preset-14').addEventListener('click', () => {
    const rsNS = engine.gr.schwarzschildRadiusFromGM(1.4 * engine.constants.GM_sun.value).value;
    nsCompactness = Math.round((rsNS / 10000) * 1000) / 1000;
    gnsCompactInput.value = String(Math.round(nsCompactness * 1000));
    extVisualMode = 'ns-bending';
    renderOrbits();
  });
  gnsCompactInput.addEventListener('input', () => {
    nsCompactness = Number(gnsCompactInput.value) / 1000;
    scheduler.schedule({ sub: 'orbits' });
  });
  orbitsControls.querySelector('#ggw-sep-scale-close').addEventListener('click', () => {
    gwWideLogScale = false;
    gwSepOverRs = Math.min(300, gwSepOverRs);
    syncGwSepControlMode();
    renderOrbits();
  });
  orbitsControls.querySelector('#ggw-sep-scale-wide').addEventListener('click', () => {
    gwWideLogScale = true;
    syncGwSepControlMode();
    renderOrbits();
  });

  for (const p of GW_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.dataset.gwid = p.id;
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      gwPresetId = p.id;
      gwSepOverRs = p.defaultSepRs;
      gwDistMpc = p.defaultDistMpc;
      gwWideLogScale = p.defaultSepRs > 300;
      syncGwSepControlMode();
      ggwDistInput.value = String(gwSliderFromDist(gwDistMpc));
      renderOrbits();
    });
    ggwPresetsEl.appendChild(btn);
  }
  ggwSepInput.addEventListener('input', () => {
    gwSepOverRs = gwWideLogScale ? gwSepFromWideSlider(Number(ggwSepInput.value)) : Number(ggwSepInput.value);
    scheduler.schedule({ sub: 'orbits' });
  });
  ggwDistInput.addEventListener('input', () => {
    gwDistMpc = gwDistFromSlider(Number(ggwDistInput.value));
    scheduler.schedule({ sub: 'orbits' });
  });
  gorbEll.addEventListener('input', () => { orbitEll = Number(gorbEll.value) / 10; scheduler.schedule({ sub: 'orbits' }); });
  gorbEcc.addEventListener('input', () => { orbitEcc = Number(gorbEcc.value) / 100; scheduler.schedule({ sub: 'orbits' }); });
  gorbScrub.addEventListener('input', () => {
    orbitsRenderer.stopOrbitAnim();
    gorbAnimBtn.innerHTML = '&#9654; Animate';
    orbitCursorFrac = Number(gorbScrub.value) / 1000;
    extVisualMode = 'orbits';
    renderOrbits();
  });
  gorbAnimBtn.addEventListener('click', () => {
    if (orbitsRenderer.isOrbitAnimating()) {
      orbitsRenderer.stopOrbitAnim();
      gorbAnimBtn.innerHTML = '&#9654; Animate';
    } else {
      extVisualMode = 'orbits';
      renderOrbits();
      const started = orbitsRenderer.startOrbitAnim(8000);
      gorbAnimBtn.textContent = started ? 'Pause' : 'Step';
    }
  });
  ggwAnimBtn.addEventListener('click', () => {
    if (orbitsRenderer.isGwAnimating()) {
      orbitsRenderer.stopOrbitAnim();
      ggwAnimBtn.innerHTML = '&#9654; Wave';
    } else {
      extVisualMode = 'gw-waveform';
      renderOrbits();
      const started = orbitsRenderer.startGwAnim();
      ggwAnimBtn.textContent = started ? 'Pause' : 'Step';
    }
  });

  function getCachedOrbits() {
    const key = `${orbitEll.toFixed(2)}|${orbitEcc.toFixed(3)}`;
    if (key !== cachedOrbitKey || !cachedGrOrb || !cachedNwOrb) {
      orbitEvalCount += 1;
      cachedGrOrb = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: orbitEll, eccentricity: orbitEcc, orbits: 4, dPhi: 0.015, includeGR: true });
      cachedNwOrb = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: orbitEll, eccentricity: orbitEcc, orbits: 1, dPhi: 0.02, includeGR: false });
      cachedOrbitKey = key;
    }
    return { grOrb: cachedGrOrb, nwOrb: cachedNwOrb };
  }

  function renderOrbits() {
    const { grOrb, nwOrb } = getCachedOrbits();
    const vis = engine.lensing.neutronStarSurfaceVisibility(1 / nsCompactness, 1.0);
    const gwPreset = GW_PRESETS.find((p) => p.id === gwPresetId) ?? GW_PRESETS[0];
    const gwRes = engine.gr.gravitationalWaveBinaryQuadrupole({
      m1Solar: gwPreset.m1,
      m2Solar: gwPreset.m2,
      separationOverRsTot: gwSepOverRs,
      distanceMpc: gwDistMpc,
    });
    const gwVal = gwRes.value;

    orbitsControls.querySelector('#gext-mode-orbits').className = `pill-btn ${extVisualMode === 'orbits' ? 'active active-gr' : ''}`;
    orbitsControls.querySelector('#gext-mode-ns').className = `pill-btn ${extVisualMode === 'ns-bending' ? 'active active-exact' : ''}`;
    orbitsControls.querySelector('#gext-mode-gw').className = `pill-btn ${extVisualMode === 'gw-waveform' ? 'active active-sr' : ''}`;

    if (extVisualMode !== 'gw-waveform') ggwAnimBtn.innerHTML = '&#9654; Wave';
    if (extVisualMode !== 'orbits') gorbAnimBtn.innerHTML = '&#9654; Animate';

    if (extVisualMode === 'ns-bending') {
      orbitsRenderer.setNsBending({
        compactness: vis.value.compactness,
        psiMax_deg: vis.value.psiMax_deg,
        visibleFraction: vis.value.visibleFraction,
        extraHorizonDeg: vis.value.extraHorizonDeg,
      });
    } else if (extVisualMode === 'gw-waveform') {
      orbitsRenderer.setGwWaveform({
        label: gwPreset.label.split(' (')[0],
        m1: gwPreset.m1,
        m2: gwPreset.m2,
        sepOverRs: gwSepOverRs,
        distMpc: gwDistMpc,
        gwFreq_hz: gwVal.gwFreq_hz,
        strainAmplitude: gwVal.strainAmplitude,
        vOverC: gwVal.vOverC,
        isStrongFieldRegime: gwVal.isStrongFieldRegime,
      });
    } else {
      orbitsRenderer.setOrbits({
        points: grOrb.value.points,
        newtonPoints: nwOrb.value.points,
        ellTilde: orbitEll,
        plunged: grOrb.value.plunged,
        cursorFrac: orbitCursorFrac,
        showGR: layerManager.isActive('curve-gr'),
        showNewton: layerManager.isActive('curve-newton'),
        showVectorField: layerManager.isActive('grav-field'),
        vectorOpacity: layerManager.getOpacity('grav-field'),
      });
    }

    orbitsControls.querySelector('#gorb-ell-lbl').textContent = orbitEll.toFixed(1);
    orbitsControls.querySelector('#gorb-ecc-lbl').textContent = orbitEcc.toFixed(2);
    orbitsControls.querySelector('#gorb-scrub-lbl').textContent = orbitCursorFrac < 0 ? 'start' : `${Math.round(orbitCursorFrac * 100)}%`;
    const badge = orbitsControls.querySelector('#gorb-badge');
    badge.innerHTML = '';
    badge.appendChild(inspector.makeBadgeButton(grOrb, 'Schwarzschild Binet RK4 Orbit'));
    const metrics = orbitsControls.querySelector('#gorb-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('RK4 Shift / Orbit', grOrb.value.plunged ? 'PLUNGED' : `${grOrb.value.measuredShift_deg.toFixed(2)}°`, `1PN: ${grOrb.value.weakField1PN_deg.toFixed(2)}°`, grOrb.value.plunged ? 'warn' : 'gr', grOrb),
      makeMetricCard('Energy Drift |ΔE|', grOrb.value.maxEnergyDrift.toExponential(2), 'Conserved integral check', 'exact', grOrb),
    );

    orbitsControls.querySelector('#gns-compact-lbl').textContent = `${nsCompactness.toFixed(3)}${Math.abs(nsCompactness - 0.413) < 0.005 ? ' (1.4 M☉ NS)' : ''}`;
    orbitsControls.querySelector('#gns-preset-14').className = `pill-btn ${Math.abs(nsCompactness - 0.413) < 0.005 ? 'active active-exact' : ''}`;
    const nsBadge = orbitsControls.querySelector('#gns-badge');
    nsBadge.innerHTML = '';
    nsBadge.appendChild(inspector.makeBadgeButton(vis, 'Beloborodov (2002) Neutron Star Bending'));
    const nsMetrics = orbitsControls.querySelector('#gns-metrics');
    nsMetrics.innerHTML = '';
    nsMetrics.append(
      makeMetricCard('Visible Surface', `${(vis.value.visibleFraction * 100).toFixed(1)}%`, 'Flat space = 50.0%', 'gr', vis),
      makeMetricCard('Max Polar Angle', `${vis.value.psiMax_deg.toFixed(1)}°`, `+${vis.value.extraHorizonDeg.toFixed(1)}° past equator!`, 'exact', vis),
    );

    ggwPresetsEl.querySelectorAll('button').forEach((btn) => {
      btn.className = `pill-btn ${btn.dataset.gwid === gwPreset.id ? 'active active-sr' : ''}`;
    });
    orbitsControls.querySelector('#ggw-sep-lbl').textContent = gwSepOverRs >= 1000
      ? `${Math.round(gwSepOverRs).toLocaleString('en-US')} r_s`
      : `${gwSepOverRs.toFixed(1)} r_s`;
    orbitsControls.querySelector('#ggw-dist-lbl').textContent = gwDistMpc < 1
      ? `${(gwDistMpc * 1000).toFixed(1)} kpc`
      : `${Math.round(gwDistMpc)} Mpc`;
    const gwBadge = orbitsControls.querySelector('#ggw-badge');
    gwBadge.innerHTML = '';
    gwBadge.appendChild(inspector.makeBadgeButton(gwRes, 'Binary Gravitational-Wave Quadrupole Model'));
    const gwMetrics = orbitsControls.querySelector('#ggw-metrics');
    gwMetrics.innerHTML = '';
    gwMetrics.append(
      makeMetricCard('GW Freq (2·f_orb)', gwVal.gwFreq_hz >= 1 ? `${gwVal.gwFreq_hz.toFixed(2)} Hz` : `${gwVal.gwFreq_hz.toExponential(2)} Hz`, `Chirp Mc = ${gwVal.chirpMassSolar.toFixed(2)} M☉`, 'sr', gwRes),
      makeMetricCard('Strain h₀', gwVal.strainAmplitude.toExponential(2), `L = ${gwVal.luminosity_W.toExponential(2)} W`, 'exact', gwRes),
      makeMetricCard('Orbital Speed', `${(gwVal.vOverC * 100).toFixed(2)}% c`, gwVal.isStrongFieldRegime ? 'Near-ISCO weak-field warning' : 'Weak-field circular', gwVal.isStrongFieldRegime ? 'warn' : '', gwRes),
      makeMetricCard('Merger Time τ', engine.units.formatDuration(gwVal.coalescenceTime_s), `a = ${engine.units.formatDistance(gwVal.separation_m, { auM: engine.constants.AU.value, lyM: engine.constants.ly.value })}`, 'gr', gwRes),
    );
    lastOrbitsSnap = {
      extVisualMode,
      ell: orbitEll,
      ecc: orbitEcc,
      shiftDeg: grOrb.value.measuredShift_deg,
      plunged: grOrb.value.plunged,
      maxDrift: grOrb.value.maxEnergyDrift,
      nsCompact: nsCompactness,
      nsVisiblePct: vis.value.visibleFraction * 100,
      gwPresetLabel: gwPreset.label.split(' (')[0],
      gwFreq_hz: gwVal.gwFreq_hz,
      gwStrain: gwVal.strainAmplitude,
    };
    if (activeSub === 'orbits') syncGravityAdaptive();
  }

  container.querySelector('#g-export-card').addEventListener('click', async () => {
    try {
      const spec = buildGravityCardSpec({
        activeSub,
        engine,
        SCALE_COMPARISONS,
        getActiveSpacetimeBody,
        radiusSliderVal,
        spinChi,
        spacetimeVisualMode,
        hkMode,
        hkLegs,
        hkDirection,
        hkLatitude_deg,
        hkAltitude_m,
        hkAirspeed_ms,
        computeHkResult,
        muonHeight_m,
        muonBeta,
        muonTau0_s: muonTau0_us * 1e-6,
        lensSrcX,
        lensSrcY,
        lensMassMult,
        eclipseProbeB,
        eclipseExag,
        orbitEll,
        orbitEcc,
        cachedGrOrb,
        getLadderExportData: () => {
          const { grUs, srUs, netUs, subtitle, heightLabel } = getLadderData();
          const fmt = (u) => (Math.abs(u) < 0.01 ? `${(u * 1000).toFixed(3)} ns/d` : `${u.toFixed(3)} us/d`);
          return {
            title: `Gravity Clock Lab: ${heightLabel}`,
            subtitle,
            tierLabel: ladderScenario === 'neutron-star' || ladderScenario === 'black-hole' ? 'EXACT' : 'WEAK-FIELD',
            tierColor: ladderScenario === 'neutron-star' || ladderScenario === 'black-hole' ? '#2DD4BF' : '#F59E0B',
            rows: [
              { label: 'Probe Location', value: heightLabel, color: '#E6EDF5' },
              { label: 'GR Potential Shift', value: `${grUs >= 0 ? '+' : ''}${fmt(grUs)}`, color: '#F59E0B' },
              { label: 'SR Velocity Shift', value: srUs === 0 ? '0' : fmt(srUs), color: '#38BDF8' },
              { label: 'Net Clock Rate', value: `${netUs >= 0 ? '+' : ''}${fmt(netUs)}`, color: netUs >= 0 ? '#2DD4BF' : '#F43F5E' },
            ],
            footerNote: 'Sea-level clocks on rotating W0 tick identically across Equator and North Pole.',
            sourceText: 'RelativMap · IAG 2015 W0 / Schwarzschild / JILA / NIST / GPS',
            filename: 'relativmap-clock-ladder.png',
          };
        },
      });

      const info = await exportVerticalCardPng({
        ...spec,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') {
        toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
      }
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  function pauseAllAnimations() {
    orbitsRenderer.stopOrbitAnim();
    gorbAnimBtn.innerHTML = '&#9654; Animate';
    ggwAnimBtn.innerHTML = '&#9654; Wave';
    clocksRenderer.stop();
    setClockRunningUi(false);
    flammRenderer.stopSwirlAnim();
    stSwirlBtn.innerHTML = '&#9654; Animate Swirl';
    hkRenderer.stopHkAnim();
    hkPlayBtn.innerHTML = '&#9654; Play Lap';
    muonRenderer.stop();
    muDropBtn.innerHTML = '&#9654; Drop Cohort';
  }

  function buildGravityInsightPayload() {
    if (activeSub === 'spacetime' && lastSpacetimeSnap) {
      const st = lastSpacetimeSnap;
      return {
        title: `${st.bodyName} · ${st.visualMode === 'shadow' ? 'Kerr Shadow Scale' : 'Flamm Spatial Slice'}`,
        tier: st.visualMode === 'shadow' ? 'HYPOTHETICAL' : 'EXACT_MODEL',
        equation: st.visualMode === 'shadow'
          ? 'r_+ = (GM/c²)(1 + √(1 − χ²)),  b_crit = (3√3/2) r_s'
          : 'z(r) = 2√(r_s(r − r_s)),  dτ/dt∞ = √(1 − r_s/r)',
        summary: `Observer at ${st.rRatio.toFixed(2)} r_s has local clock factor ${st.dtauOverDt.toFixed(5)} and 2 m radial tide ${st.accelDiff_g.toExponential(2)} g.`,
        assumptions: 'Static spherically symmetric Schwarzschild exterior (exact only for χ=0 Flamm slice) and equatorial Kerr r_+ / ISCO (analytical).',
        uncertainty: 'Flamm embedding is an L5 EDUCATIONAL_VISUAL spatial slice at constant t; scale-shadow ring compares geometric radii hypothetically without physical star collapse.',
        why: 'Why gravity is NOT a rubber funnel: Flamm z(r) shows purely spatial radial circumferences stretching near r_s; gravitational time slowdown comes from g_tt, not vertical drop!',
        metrics: [
          { label: 'Clock Rate dτ/dt∞', value: st.dtauOverDt.toFixed(5), unit: '' },
          { label: 'Kerr Spin χ', value: st.spinChi.toFixed(3), unit: '' },
          { label: 'Observer Radius', value: st.rRatio.toFixed(2), unit: 'r_s' },
        ],
      };
    }
    if (activeSub === 'hk' && lastHkSnap) {
      const hk = lastHkSnap;
      return {
        title: `Hafele–Keating (${hk.direction})`,
        tier: 'WEAK_FIELD_APPROX',
        equation: 'Δτ/τ ≈ ΔΦ/c² − v_inert²/(2c²),  v_inert = ω_E R cos φ + v_ground',
        summary: `Cumulative drift: GR +${hk.grNs.toFixed(1)} ns, SR ${hk.srNs.toFixed(1)} ns, Net ${hk.netNs.toFixed(1)} ns at φ=${hk.latitude_deg}°.`,
        assumptions: 'Constant altitude/airspeed around rotating oblate Earth geoid (first-order weak-field Sagnac expansion).',
        uncertainty: 'Real 1971 flights flew piecewise mid-latitude airline corridors (switch to Multi-Leg Plan for piecewise summation vs global 1971 error bands).',
        why: 'Why Eastward clocks lost time while Westward clocks gained: Earth rotates eastward, so flying East adds to rotational inertial speed (large negative SR term overcoming positive GR altitude gain).',
        metrics: [
          { label: 'GR Altitude', value: hk.grNs.toFixed(1), unit: 'ns' },
          { label: 'SR Speed', value: hk.srNs.toFixed(1), unit: 'ns' },
          { label: 'Net Predicted', value: hk.netNs.toFixed(1), unit: 'ns' },
        ],
      };
    }
    if (activeSub === 'muons' && lastMuonSnap) {
      const m = lastMuonSnap;
      return {
        title: `Cosmic-Ray Muon Arrival (${m.frame === 'muon' ? 'Muon Frame' : 'Earth Frame'})`,
        tier: 'EXACT_MODEL',
        equation: 'P_surv = exp(−h / (γβcτ₀)),  Earth: τ = γτ₀ | Muon: L = h/γ',
        summary: `At β=${m.beta.toFixed(3)}c (γ=${m.gamma.toFixed(2)}) over ${Math.round(m.height_m)} m: SR predicts ${m.relPct.toFixed(2)}% arrival vs Newton ${m.classicalPct.toExponential(1)}%.`,
        assumptions: 'Monoenergetic vertical beam ignoring geomagnetic bending and continuous ionization energy loss in air.',
        uncertainty: 'Deterministic stratified cohort matches exact exponential survival within ±1/N binning tolerance.',
        why: 'Why Earth & Muon observers agree on survivor count: Earth sees muon decay dilated by γ, whereas the muon sees atmospheric column length h contracted by 1/γ — invariant physics across frames!',
        metrics: [
          { label: 'Relativistic Survival', value: m.relPct.toFixed(2), unit: '%' },
          { label: 'Classical Survival', value: m.classicalPct.toFixed(4), unit: '%' },
          { label: 'Lorentz γ', value: m.gamma.toFixed(2), unit: '' },
        ],
      };
    }
    if (activeSub === 'lensing' && lastLensingSnap) {
      const l = lastLensingSnap;
      return {
        title: `Point-Mass Thin Lens (${l.presetName})`,
        tier: 'WEAK_FIELD_APPROX',
        equation: 'θ² − u·θ_E·θ − θ_E² = 0,  θ_E = √(4GM D_LS / (c² D_L D_S))',
        summary: `Source offset u=${l.u.toFixed(3)} θ_E gives magnification ${l.totalMag.toFixed(2)}× and physical θ_E=${l.thetaE_arcsec < 0.01 ? `${(l.thetaE_arcsec * 1000).toFixed(3)} mas` : `${l.thetaE_arcsec.toFixed(3)}"`}.`,
        assumptions: 'Thin point-mass weak-field lens (Newtonian potential small-angle Born deflection) + optional flat ΛCDM angular diameter distances.',
        uncertainty: 'Point-mass idealization omits elliptical galaxy halo shear (SIS/NFW); strong alignment u -> 0 diverges in geometric optics.',
        why: 'Why gravity makes cosmic magnifying rings: two rays passing opposite sides of the lens mass both satisfy the lens equation, merging into a full Einstein Ring when u → 0!',
        metrics: [
          { label: 'Offset u', value: l.u.toFixed(3), unit: 'θ_E' },
          { label: 'Total Mag μ', value: l.totalMag >= 999 ? '999+' : l.totalMag.toFixed(2), unit: '×' },
          { label: 'Lens Mass Mult', value: l.massMult.toFixed(2), unit: '×' },
        ],
      };
    }
    if (activeSub === 'eclipse' && lastEclipseSnap) {
      const e = lastEclipseSnap;
      return {
        title: 'Eddington 1919 Solar Limb Test',
        tier: 'WEAK_FIELD_APPROX',
        equation: 'θ_GR = 4GM_☉ / (c² b) = 1.7512″/(b/R_☉)  [exact 2× Newton]',
        summary: `At b=${e.probeB.toFixed(2)} R_☉: GR predicts ${e.grArcsec.toFixed(4)}″ vs Newtonian half-value ${e.newtonArcsec.toFixed(4)}″ (plate scaled ${e.exag}×).`,
        assumptions: 'Weak-field solar limb ray grazing (r_s,☉ / R_☉ ≈ 4.24e-6); starfield visual is an illustrative plate magnification.',
        uncertainty: 'True 1.75″ deflection is ~1/550 R_☉ (invisible at 1×); Sobral/Príncipe 1919 plates had ±0.16–0.40″ astrometric scatter.',
        why: 'Why GR predicts DOUBLE Newton: Newtonian particle optics bends only in time curvature (g_tt), whereas GR adds equal spatial radial curvature (g_rr) along the grazing photon path!',
        metrics: [
          { label: 'GR Deflection', value: e.grArcsec.toFixed(4), unit: 'arcsec' },
          { label: 'Newton Half-Value', value: e.newtonArcsec.toFixed(4), unit: 'arcsec' },
          { label: 'Impact b', value: e.probeB.toFixed(2), unit: 'R_☉' },
        ],
      };
    }
    if (activeSub === 'orbits' && lastOrbitsSnap) {
      const o = lastOrbitsSnap;
      return {
        title: o.extVisualMode === 'gw-waveform' ? `GW Inspiral (${o.gwPresetLabel})` : o.extVisualMode === 'ns-bending' ? 'Beloborodov NS Sky Bending' : 'Schwarzschild RK4 Rosette',
        tier: o.extVisualMode === 'gw-waveform' ? 'WEAK_FIELD_APPROX' : 'NUMERICAL_SIM',
        equation: o.extVisualMode === 'gw-waveform'
          ? 'h₀ = (4/D_L)(G M_c/c²)⁵ᐟ³ (π f_GW)⅔ / c²  [Peters–Mathews quadrupole]'
          : o.extVisualMode === 'ns-bending'
            ? '1 − cos α ≈ (1 − cos ψ)(1 − r_s/R)'
            : 'd²u/dφ² + u = 1/(2ℓ̃²) + 3u²,  u = r_s/(2r)',
        summary: o.extVisualMode === 'gw-waveform'
          ? `f_GW = ${o.gwFreq_hz.toExponential(2)} Hz, strain h₀ = ${o.gwStrain.toExponential(2)}.`
          : `RK4 precession: ${o.plunged ? 'PLUNGED inside r_s' : `${o.shiftDeg.toFixed(2)}°/orbit`} (|ΔE|=${o.maxDrift.toExponential(1)}); NS visible cap ${(o.nsVisiblePct).toFixed(1)}%.`,
        assumptions: 'Geodesic RK4 integrates exact equatorial Schwarzschild test particle; Beloborodov formula & quadrupole waveform are validated analytical approximations.',
        uncertainty: 'Quadrupole waveform is NOT full Numerical Relativity during late inspiral/merger ringdown near ISCO.',
        why: 'Why Mercury/rosette orbits precess forward: the +3u² GR curvature term makes effective central attraction steeper close to r_s, advancing periapsis past 360° every lap!',
        metrics: [
          { label: 'Orbit Shift', value: o.plunged ? 'PLUNGED' : o.shiftDeg.toFixed(2), unit: o.plunged ? '' : '°/orb' },
          { label: 'RK4 Drift |ΔE|', value: o.maxDrift.toExponential(2), unit: '' },
          { label: 'NS Visible Fraction', value: o.nsVisiblePct.toFixed(1), unit: '%' },
        ],
      };
    }
    if (!lastLadderSnap) return null;
    const lad = lastLadderSnap;
    return {
      title: `Gravity Clock Ladder (${lad.heightLabel})`,
      tier: lad.tier,
      equation: lad.isStrongField
        ? 'Static: dτ/dt∞ = √(1 − r_s/r),  Circular: √(1 − 1.5 r_s/r)'
        : 'Δf/f₀ ≈ ΔΦ/c² − v²/(2c²)  (WGS84 W₀ geoid ref)',
      summary: `GR shift ${lad.grUs >= 0 ? '+' : ''}${lad.grUs.toFixed(3)} µs/d, SR velocity ${lad.srUs.toFixed(3)} µs/d, Net ${lad.netUs >= 0 ? '+' : ''}${lad.netUs.toFixed(3)} µs/d.`,
      assumptions: 'WGS84 J2 geopotential W₀ baseline for Earth altitudes; exact Schwarzschild exterior for compact-object scenarios.',
      uncertainty: 'Weak-field Taylor form holds accurately across all solar-system/Earth regimes (error < 1e-18 at GPS altitude).',
      why: `For ${lad.heightLabel} (${ladderMode}), gravity shifts the clock ${lad.grUs >= 0 ? '+' : ''}${lad.grUs.toFixed(3)} µs/d and motion shifts it ${lad.srUs.toFixed(3)} µs/d, yielding net ${lad.netUs >= 0 ? '+' : ''}${lad.netUs.toFixed(3)} µs/d.`,
      metrics: [
        { label: 'GR Gain', value: lad.grUs.toFixed(3), unit: 'µs/d' },
        { label: 'SR Loss', value: lad.srUs.toFixed(3), unit: 'µs/d' },
        { label: 'Net Offset', value: lad.netUs.toFixed(3), unit: 'µs/d' },
      ],
    };
  }

  function syncGravityAdaptive() {
    if (isDestroyed) return;
    if (activeSub === 'ladder' && lastLadderSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">CLOCK LADDER · ${escapeHtml(lastLadderSnap.heightLabel)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-gr);">GR ${lastLadderSnap.grUs >= 0 ? '+' : ''}${lastLadderSnap.grUs.toFixed(2)} µs/d</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">Net ${lastLadderSnap.netUs >= 0 ? '+' : ''}${lastLadderSnap.netUs.toFixed(2)} µs/d</span>`,
      );
    } else if (activeSub === 'spacetime' && lastSpacetimeSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(lastSpacetimeSnap.bodyName)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">dτ/dt∞ = ${lastSpacetimeSnap.dtauOverDt.toFixed(4)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">χ = ${lastSpacetimeSnap.spinChi.toFixed(3)}</span>`,
      );
    } else if (activeSub === 'hk' && lastHkSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">HK ${escapeHtml(lastHkSnap.direction)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">Net ${lastHkSnap.netNs >= 0 ? '+' : ''}${lastHkSnap.netNs.toFixed(1)} ns</span>`,
      );
    } else if (activeSub === 'muons' && lastMuonSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">MUONS ${Math.round(lastMuonSnap.height_m)} m</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">SR ${lastMuonSnap.relPct.toFixed(1)}% vs ${lastMuonSnap.classicalPct.toExponential(1)}%</span>`,
      );
    } else if (activeSub === 'lensing' && lastLensingSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">LENSING u=${lastLensingSnap.u.toFixed(2)} θ_E</span>` +
        `<span class="overlay-chip" style="color:var(--color-gr);">Mag ${lastLensingSnap.totalMag >= 999 ? '≫100×' : `${lastLensingSnap.totalMag.toFixed(2)}×`}</span>`,
      );
    } else if (activeSub === 'eclipse' && lastEclipseSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">ECLIPSE b=${lastEclipseSnap.probeB.toFixed(2)} R_☉</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">GR ${lastEclipseSnap.grArcsec.toFixed(3)}″ (2× Newton)</span>`,
      );
    } else if (activeSub === 'orbits' && lastOrbitsSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${lastOrbitsSnap.extVisualMode === 'gw-waveform' ? 'GW INSPIRAL' : lastOrbitsSnap.extVisualMode === 'ns-bending' ? 'NS SKY BENDING' : 'RK4 ROSETTE'}</span>` +
        `<span class="overlay-chip" style="color:var(--color-gr);">Shift ${lastOrbitsSnap.plunged ? 'PLUNGE' : `${lastOrbitsSnap.shiftDeg.toFixed(1)}°`}</span>`,
      );
    }
    const ins = buildGravityInsightPayload();
    if (ins) {
      explainRev += 1;
      adaptive.setInsight(ins);
    }
  }

  const scheduler = createParameterScheduler({
    debounceMs: isRealBrowser ? 45 : 0,
    ...(isRealBrowser ? {} : { scheduleFrame: null, cancelFrame: null }),
    onVisualUpdate() {
      if (isDestroyed || typeof document === 'undefined') return;
      if (activeSub === 'spacetime') {
        const lbl = spacetimeControls.querySelector('#st-spin-label');
        if (lbl) lbl.textContent = spinChi === 0 ? '0.000 (Schwarzschild)' : `${spinChi.toFixed(3)} (Kerr Rotating)`;
      } else if (activeSub === 'muons') {
        muonsEl.querySelector('#mu-h-lbl').textContent = `${Math.round(muonHeight_m)} m`;
        muonsEl.querySelector('#mu-b-lbl').textContent = `${muonBeta.toFixed(3)}c`;
        muonsEl.querySelector('#mu-tau-lbl').textContent = `${muonTau0_us.toFixed(2)} us${Math.abs(muonTau0_us - 2.2) < 0.01 ? ' (muon)' : ''}`;
      } else if (activeSub === 'lensing') {
        const thetaEVis = Math.sqrt(Math.max(0.05, lensMassMult));
        glensMassLbl.textContent = `${lensMassMult.toFixed(2)}× (θE ×${thetaEVis.toFixed(2)})`;
      } else if (activeSub === 'eclipse') {
        eclipseControls.querySelector('#gecl-b-lbl').textContent = `${eclipseProbeB.toFixed(2)} R☉`;
        eclipseControls.querySelector('#gecl-exag-lbl').textContent = eclipseExag <= 10 ? `${eclipseExag}× (near true)` : `${eclipseExag}×`;
      } else if (activeSub === 'orbits') {
        orbitsControls.querySelector('#gorb-ell-lbl').textContent = orbitEll.toFixed(1);
        orbitsControls.querySelector('#gorb-ecc-lbl').textContent = orbitEcc.toFixed(2);
        orbitsControls.querySelector('#gns-compact-lbl').textContent = `${nsCompactness.toFixed(3)}`;
      }
    },
    onCompute(opts = {}) {
      if (isDestroyed || typeof document === 'undefined') return;
      const targetSub = opts.sub || activeSub;
      if (targetSub === 'ladder') renderLadder();
      else if (targetSub === 'spacetime') renderSpacetime();
      else if (targetSub === 'hk') renderHk();
      else if (targetSub === 'muons') renderMuons();
      else if (targetSub === 'lensing') renderLensing();
      else if (targetSub === 'eclipse') renderEclipse();
      else renderOrbits();
    },
  });

  const adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'gravity',
    title: 'Gravity Lab',
    challengeEngine: createWorkspaceChallengeEngine(engine, 'gravity'),
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: subtabsRow,
    bannerEl: bannerHost,
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager,
    experimentManager,
    toolbarGuideText: '<strong>Gravity Viewport Tools:</strong> Switch <em>Layers</em> (Flamm vs Shadow, <em>-GM/r²</em> vectors, GR vs Newton curves), read live <em>Insight</em> equations/WHY, capture <em>Compare A↔B</em>, or load <em>Presets</em>.',
    controlsGuideText: '<strong>Interactive Gravity Controls:</strong> Pick any module tab above and adjust parameters below while the active diagram remains pinned at the top.',
    onResetView() {
      pauseAllAnimations();
      if (activeSub === 'ladder') {
        ladderScenario = 'earth';
        ladderHeight_m = 20189000;
        ladderMode = 'orbital';
        glSlider.value = String(glSliderFromH(ladderHeight_m));
        clocksRenderer.resetAccum();
        renderLadder();
      } else if (activeSub === 'spacetime') {
        radiusSliderVal = 280;
        spinChi = 0;
        stSlider.value = String(radiusSliderVal);
        renderSpacetime();
      } else if (activeSub === 'lensing') {
        lensSrcX = 0.45;
        lensSrcY = 0;
        lensMassMult = 1.0;
        glensMassSlider.value = '100';
        renderLensing();
      } else if (activeSub === 'eclipse') {
        eclipseProbeB = 1.15;
        eclipseExag = 600;
        geclBSlider.value = '115';
        geclExagSlider.value = '600';
        renderEclipse();
      } else if (activeSub === 'orbits') {
        orbitEll = 3.8;
        orbitEcc = 0.3;
        orbitCursorFrac = -1;
        gorbEll.value = '38';
        gorbEcc.value = '30';
        renderOrbits();
      }
      toast?.('Reset active Gravity view');
    },
    onCaptureScenario() {
      if (activeSub === 'spacetime' && lastSpacetimeSnap) {
        return {
          label: `${lastSpacetimeSnap.bodyName} (${lastSpacetimeSnap.rRatio.toFixed(2)} r_s, χ=${lastSpacetimeSnap.spinChi.toFixed(2)})`,
          summary: `dτ/dt∞ = ${lastSpacetimeSnap.dtauOverDt.toFixed(5)}`,
          params: { sub: 'spacetime', bodyId: selectedBodyId, spinChi, rRatio: lastSpacetimeSnap.rRatio, spacetimeVisualMode },
          metrics: [
            { key: 'clockRate', label: 'Clock Rate dτ/dt∞', unit: '', value: lastSpacetimeSnap.dtauOverDt },
            { key: 'radiusRs', label: 'Observer Radius', unit: 'r_s', value: lastSpacetimeSnap.rRatio },
            { key: 'spinChi', label: 'Kerr Spin χ', unit: '', value: lastSpacetimeSnap.spinChi },
            { key: 'tidalG', label: '2 m Radial Tide', unit: 'g', value: lastSpacetimeSnap.accelDiff_g },
          ],
        };
      }
      if (activeSub === 'eclipse' && lastEclipseSnap) {
        return {
          label: `Eclipse b=${lastEclipseSnap.probeB.toFixed(2)} R_☉`,
          summary: `GR ${lastEclipseSnap.grArcsec.toFixed(4)}" vs Newton ${lastEclipseSnap.newtonArcsec.toFixed(4)}"`,
          params: { sub: 'eclipse', probeB: eclipseProbeB, exag: eclipseExag },
          metrics: [
            { key: 'grArcsec', label: 'GR Deflection', unit: '"', value: lastEclipseSnap.grArcsec },
            { key: 'newtonArcsec', label: 'Newton Deflection', unit: '"', value: lastEclipseSnap.newtonArcsec },
            { key: 'probeB', label: 'Probe Limb b', unit: 'R_☉', value: lastEclipseSnap.probeB },
          ],
        };
      }
      if (activeSub === 'orbits' && lastOrbitsSnap) {
        return {
          label: `Orbit ℓ̃=${orbitEll.toFixed(1)}, e=${orbitEcc.toFixed(2)}`,
          summary: `Shift ${lastOrbitsSnap.shiftDeg.toFixed(2)}°/orbit`,
          params: { sub: 'orbits', extVisualMode, ell: orbitEll, ecc: orbitEcc },
          metrics: [
            { key: 'shiftDeg', label: 'Precession Shift', unit: '°/orb', value: lastOrbitsSnap.shiftDeg },
            { key: 'gwFreq', label: 'GW Freq', unit: 'Hz', value: lastOrbitsSnap.gwFreq_hz },
            { key: 'nsVis', label: 'NS Visible Surface', unit: '%', value: lastOrbitsSnap.nsVisiblePct },
          ],
        };
      }
      if (!lastLadderSnap) return null;
      const lad = lastLadderSnap;
      return {
        label: `Clock ${lad.heightLabel} (${ladderMode})`,
        summary: `Net ${lad.netUs >= 0 ? '+' : ''}${lad.netUs.toFixed(3)} µs/d`,
        params: { sub: 'ladder', ladderScenario, h_m: ladderHeight_m, ladderMode },
        metrics: [
          { key: 'netUs', label: 'Net Offset', unit: 'µs/d', value: lad.netUs },
          { key: 'grUs', label: 'GR Potential Gain', unit: 'µs/d', value: lad.grUs },
          { key: 'srUs', label: 'SR Speed Loss', unit: 'µs/d', value: lad.srUs },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      if (p.sub === 'spacetime') {
        if (p.bodyId) selectedBodyId = p.bodyId;
        if (typeof p.spinChi === 'number') spinChi = p.spinChi;
        if (typeof p.rRatio === 'number') {
          radiusSliderVal = Math.max(0, Math.min(1000, Math.round((Math.log(Math.max(1.01, Math.min(100, p.rRatio)) / 1.01) / Math.log(100 / 1.01)) * 1000)));
          stSlider.value = String(radiusSliderVal);
        }
        if (p.spacetimeVisualMode) {
          spacetimeVisualMode = p.spacetimeVisualMode;
          setLayerSafe(spacetimeVisualMode === 'shadow' ? 'scale-shadow' : 'flamm-slice', true);
        }
        switchSub('spacetime');
      } else if (p.sub === 'eclipse') {
        if (typeof p.probeB === 'number') { eclipseProbeB = p.probeB; geclBSlider.value = String(Math.round(p.probeB * 100)); }
        if (typeof p.exag === 'number') { eclipseExag = p.exag; geclExagSlider.value = String(p.exag); }
        if (typeof p.showGR === 'boolean') { showEclipseGR = p.showGR; setLayerSafe('curve-gr', showEclipseGR); }
        if (typeof p.showNewton === 'boolean') { showEclipseNewton = p.showNewton; setLayerSafe('curve-newton', showEclipseNewton); }
        switchSub('eclipse');
      } else if (p.sub === 'orbits') {
        if (p.extVisualMode) extVisualMode = p.extVisualMode;
        if (typeof p.ell === 'number') { orbitEll = p.ell; gorbEll.value = String(Math.round(p.ell * 10)); }
        if (typeof p.ecc === 'number') { orbitEcc = p.ecc; gorbEcc.value = String(Math.round(p.ecc * 100)); }
        switchSub('orbits');
      } else {
        ladderScenario = p.ladderScenario || 'earth';
        if (typeof p.h_m === 'number') { ladderHeight_m = p.h_m; glSlider.value = String(glSliderFromH(p.h_m)); }
        if (p.ladderMode) ladderMode = p.ladderMode;
        switchSub('ladder');
      }
      toast?.(`Loaded ${item.label || 'preset'}`);
    },
    onViewportResize() {
      if (isDestroyed) return;
      if (activeSub === 'ladder') clocksRenderer.resize();
      else if (activeSub === 'spacetime') flammRenderer.resize();
      else if (activeSub === 'hk') hkRenderer.resize();
      else if (activeSub === 'muons') muonRenderer.resize();
      else if (activeSub === 'lensing') lensingRenderer.resize();
      else if (activeSub === 'eclipse') eclipseRenderer.resize();
      else orbitsRenderer.resize();
    },
  });

  const unsubscribeLayers = layerManager.subscribe(() => {
    if (syncingLayerFromUi || isDestroyed) return;
    const nextVis = layerManager.isActive('scale-shadow') ? 'shadow' : 'flamm';
    spacetimeVisualMode = nextVis;
    showEclipseGR = layerManager.isActive('curve-gr');
    showEclipseNewton = layerManager.isActive('curve-newton');
    if (activeSub === 'spacetime') renderSpacetime();
    else if (activeSub === 'lensing') renderLensing();
    else if (activeSub === 'eclipse') renderEclipse();
    else if (activeSub === 'orbits') renderOrbits();
  });

  function switchSub(name) {
    activeSub = name;
    if (name !== 'orbits') {
      orbitsRenderer.stopOrbitAnim();
      gorbAnimBtn.innerHTML = '&#9654; Animate';
      ggwAnimBtn.innerHTML = '&#9654; Wave';
    }
    if (name !== 'muons') {
      muonRenderer.stop();
      muDropBtn.innerHTML = '&#9654; Drop Cohort';
    }
    if (name !== 'ladder') {
      clocksRenderer.stop();
      setClockRunningUi(false);
    }
    if (name !== 'spacetime') {
      flammRenderer.stopSwirlAnim();
      stSwirlBtn.innerHTML = '&#9654; Animate Swirl';
    }
    if (name !== 'hk') {
      hkRenderer.stopHkAnim();
      hkPlayBtn.innerHTML = '&#9654; Play Lap';
    }
    container.querySelectorAll('[data-gsub]').forEach((b) => b.classList.toggle('active', b.dataset.gsub === name));
    for (const [k, stageEl] of Object.entries(subStages)) {
      if (stageEl) stageEl.style.display = k === name ? 'block' : 'none';
    }
    ladderEl.style.display = name === 'ladder' ? 'flex' : 'none';
    spacetimePanel.style.display = name === 'spacetime' ? 'flex' : 'none';
    hkPanel.style.display = name === 'hk' ? 'flex' : 'none';
    muonsEl.style.display = name === 'muons' ? 'flex' : 'none';
    lensingPanel.style.display = name === 'lensing' ? 'flex' : 'none';
    eclipsePanel.style.display = name === 'eclipse' ? 'flex' : 'none';
    orbitsPanel.style.display = name === 'orbits' ? 'flex' : 'none';
    if (name === 'ladder') { clocksRenderer.resize(); renderLadder(); }
    else if (name === 'spacetime') { flammRenderer.resize(); renderSpacetime(); }
    else if (name === 'hk') { hkRenderer.resize(); renderHk(); }
    else if (name === 'muons') { muonRenderer.resize(); renderMuons(); }
    else if (name === 'lensing') { lensingRenderer.resize(); renderLensing(); }
    else if (name === 'eclipse') { eclipseRenderer.resize(); renderEclipse(); }
    else { orbitsRenderer.resize(); renderOrbits(); }
  }

  container.querySelectorAll('[data-gsub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.gsub));
  });

  function applyNormalizedHandoff(handoff) {
    if (!handoff) return;
    if (handoff.altitudePair) {
      atlasAltitudePair = handoff.altitudePair;
      ladderScenario = 'earth';
      const targetAlt = Math.max(0.001, Math.abs(handoff.altitudePair.altB_m));
      ladderMaxH_m = Math.max(4e7, targetAlt * 2.0);
      ladderHeight_m = targetAlt;
      ladderMode = 'static';
      glSlider.value = String(glSliderFromH(ladderHeight_m));
      switchSub('ladder');
      return;
    }
    if (handoff.targetSub === 'lensing') {
      if (handoff.presetId) {
        lensAstroId = handoff.presetId;
        glensAstroSel.value = lensAstroId;
      }
      cosmosLensOverride = handoff.lensContext ?? null;
      switchSub('lensing');
      return;
    }
    if (handoff.body) {
      const b = handoff.body;
      activeHandoffBody = b;
      bodyProbeAlt_m = null;
      if (handoff.targetSub === 'ladder') {
        if (b.id === 'earth' && b.parentId === 'earth' && b.orbitalRadius_m) {
          const alt_m = Math.max(0.001, b.orbitalRadius_m - engine.constants.R_earth_mean.value);
          ladderScenario = 'earth';
          atlasAltitudePair = null;
          ladderMaxH_m = Math.max(4e7, alt_m * 2.0);
          ladderHeight_m = alt_m;
          ladderMode = alt_m >= 100000 ? 'orbital' : 'static';
          glSlider.value = String(glSliderFromH(ladderHeight_m));
        } else {
          ladderScenario = 'body';
          clockTimeScale = 86400;
          if (b.orbitalRadius_m && b.parentRadius_m) {
            const alt_m = Math.max(0.001, b.orbitalRadius_m - b.parentRadius_m);
            ladderMaxH_m = Math.max(4e7, alt_m * 2.0);
            ladderHeight_m = alt_m;
            glSlider.value = String(glSliderFromH(ladderHeight_m));
          } else {
            ladderMaxH_m = 4e7;
            ladderHeight_m = 0.001;
            glSlider.value = '0';
          }
        }
        clocksRenderer.resetAccum();
        switchSub('ladder');
        return;
      }
      if (handoff.targetSub === 'spacetime') {
        const presetMatch = handoff.presetId && engine.cosmicBodies.bodies.some((cb) => cb.id === handoff.presetId);
        const directCosmic = engine.cosmicBodies.bodies.some((cb) => cb.id === b.id);
        if (b.regime === 'compact-star' && b.radius_m) {
          externalSpacetimeBody = b;
          selectedBodyId = 'external-handoff';
        } else if (directCosmic) {
          selectedBodyId = b.id;
          externalSpacetimeBody = null;
        } else if (presetMatch) {
          selectedBodyId = handoff.presetId;
          externalSpacetimeBody = null;
        } else if (b.regime === 'black-hole' && b.mass_kg) {
          selectedBodyId = 'custom-bh';
          externalSpacetimeBody = null;
          customBhMassSolar = Math.max(0.5, Math.min(1e11, b.mass_kg / engine.constants.M_sun.value));
          stCustomSlider.value = String(Math.max(-30, Math.min(1100, Math.round(Math.log10(Math.max(0.5, customBhMassSolar)) * 100))));
        } else {
          externalSpacetimeBody = b;
          selectedBodyId = 'external-handoff';
        }
        spinChi = b.spinChi !== null ? b.spinChi : 0;
        switchSub('spacetime');
        return;
      }
    }
    switchSub(handoff.targetSub || activeSub);
  }

  const unsubscribeBus = engine.bus.subscribe((snap, patch) => {
    if ('gravityIntent' in patch && patch.gravityIntent) {
      applyNormalizedHandoff(normalizeGravityHandoff(patch.gravityIntent, engine.constants));
      return;
    }
    if (('cosmoRedshift' in patch || 'cosmoModelId' in patch || 'cosmoCustomParams' in patch)
        && activeSub === 'lensing' && lensAstroId === 'flrw-cosmos-lens') {
      if ('cosmoRedshift' in patch) cosmosLensOverride = null;
      renderLensing();
    }
    if ('bodyId' in patch || 'radius_m' in patch || 'mass_kg' in patch) {
      if (patch.activeWorkspace === 'gravity' || snap.activeWorkspace === 'gravity') {
        const legacy = resolveLegacyGravityPatch(patch, engine);
        if (legacy) {
          applyNormalizedHandoff(legacy);
        }
      }
    }
  });

  const onVisibilityOrPageHide = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      pauseAllAnimations();
    }
  };
  const onPageHide = () => pauseAllAnimations();
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityOrPageHide);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
  }

  switchSub('ladder');

  return {
    setSubtab: (s) => switchSub(s),
    applyLearningAction: (action = {}) => {
      if (action.subtab) switchSub(action.subtab);
      if (typeof action.presetHeight_m === 'number') {
        ladderScenario = 'earth';
        ladderHeight_m = action.presetHeight_m;
      }
      if (typeof action.orbital === 'boolean') {
        ladderMode = action.orbital ? 'orbital' : 'static';
        if (action.orbital) container.querySelector('#gl-mode-orb')?.click();
        else container.querySelector('#gl-mode-stat')?.click();
      }
      if (action.presetId) {
        const found = LADDER_PRESETS.find((p) => p.id === action.presetId);
        if (found) {
          ladderScenario = 'earth';
          ladderHeight_m = found.h;
          ladderMode = found.orbital ? 'orbital' : 'static';
        }
      }
      if (action.flammMode) {
        container.querySelector('#st-mode-flamm')?.click();
      }
      if (action.hkPreset === '1971') {
        container.querySelector('#hk-1971-preset')?.click();
      }
      switchSub(action.subtab || activeSub);
    },
    getLearningState: () => ({
      subtab: activeSub,
      spacetimeVisualMode,
      flammView3D,
      ladderMode,
      ladderHeight_m,
      spinChi,
    }),
    getExplainContext: () => {
      // Strictly bind returned snapshot to activeSub — NEVER substitute another subtab's result!
      const snapOk =
        (activeSub === 'ladder' && Boolean(lastLadderSnap)) ||
        (activeSub === 'spacetime' && Boolean(lastSpacetimeSnap)) ||
        (activeSub === 'hk' && Boolean(lastHkSnap)) ||
        (activeSub === 'muons' && Boolean(lastMuonSnap)) ||
        (activeSub === 'lensing' && Boolean(lastLensingSnap)) ||
        (activeSub === 'eclipse' && Boolean(lastEclipseSnap)) ||
        (activeSub === 'orbits' && Boolean(lastOrbitsSnap));
      if (!snapOk) return null;
      const ins = buildGravityInsightPayload();
      if (!ins) return null;
      const inputStr =
        activeSub === 'ladder'
          ? `${lastLadderSnap.heightLabel} · ${ladderMode} · h=${(ladderHeight_m / 1000).toFixed(2)} km`
          : activeSub === 'spacetime'
            ? `${lastSpacetimeSnap.bodyName} · r=${lastSpacetimeSnap.rRatio.toFixed(2)} r_s · χ=${lastSpacetimeSnap.spinChi.toFixed(3)}`
            : activeSub === 'hk'
              ? `${lastHkSnap.direction} · φ=${lastHkSnap.latitude_deg}°`
              : activeSub === 'muons'
                ? `${lastMuonSnap.frame} frame · h=${Math.round(lastMuonSnap.height_m)} m · β=${lastMuonSnap.beta.toFixed(3)}c`
                : activeSub === 'lensing'
                  ? `${lastLensingSnap.presetName} · u=${lastLensingSnap.u.toFixed(3)} θ_E · mass ×${lastLensingSnap.massMult.toFixed(2)}`
                  : activeSub === 'eclipse'
                    ? `Solar limb b=${lastEclipseSnap.probeB.toFixed(2)} R_☉ · plate ×${lastEclipseSnap.exag}`
                    : `${lastOrbitsSnap.extVisualMode}`;
      return {
        workspaceId: 'gravity',
        mode: activeSub,
        revision: explainRev,
        timestampMs: Date.now(),
        insight: ins,
        inputsUsed: inputStr,
        formattedValue: ins.summary,
        unit: activeSub === 'ladder' ? 'µs/day' : activeSub === 'hk' ? 'ns' : activeSub === 'muons' ? '%' : activeSub === 'eclipse' ? 'arcsec' : 'dimensionless / SI',
        sourceRef: 'RelativMap core/physics/gr.js (active Gravity subtab)',
        chartAxes:
          activeSub === 'ladder'
            ? ['Altitude / orbital shell vs W₀ geoid baseline', 'Differential rate µs/d (GR gain vs SR motion loss)']
            : activeSub === 'spacetime'
              ? ['Radial coordinate r / r_s', 'Clock factor dτ/dt∞ or spatial Flamm slice z(r)']
              : activeSub === 'orbits'
                ? ['Equatorial trajectory plane or GW waveform time axis', 'Effective precession / strain h₀']
                : ['Horizontal: active physical probe coordinate', 'Vertical: calculated relativistic observable'],
        chartLegend: ['Teal = relativistic prediction', 'Amber = threshold / photon ring / GR reference'],
        chartHowToRead:
          activeSub === 'ladder'
            ? 'Toggle Stationary vs Orbiting Circular; orbital speed dominates below ~3,180 km altitude (e.g. ISS ~−24.64 µs/d).'
            : 'Adjust active parameters to watch the equation, metrics, and tier classification update together.',
        nextExperimentTip:
          activeSub === 'ladder'
            ? 'Open Spacetime subtab to explore strong-field black hole clock rates near r_s.'
            : 'Compare your active Gravity result inside Observatory or Verify benchmarks.',
      };
    },
    onShow() {
      switchSub(activeSub);
    },
    onHide() {
      pauseAllAnimations();
    },
    onGazetteerChange() {
      if (activeSub === 'ladder') renderLadder();
    },
    getClocksTelemetry() {
      return clocksRenderer.getTelemetry();
    },
    stepClocks(dtRealS) {
      return clocksRenderer.step(dtRealS);
    },
    getSwirlRunning: () => flammRenderer.isSwirlAnimating(),
    getHkRunning: () => hkRenderer.isHkAnimating(),
    getHkMultiLegEvalCount: () => hkMultiLegEvalCount,
    getLensMassMult: () => lensMassMult,
    getEclipseState: () => ({ probeB: eclipseProbeB, exag: eclipseExag }),
    getMuonCounts: () => muonRenderer.getCohortCounts(1.0),
    getMuonRunning: () => muonRenderer.isRunning(),
    getOrbitEvalCount: () => orbitEvalCount,
    getExtVisualMode: () => extVisualMode,
    getGwState: () => ({ sepOverRs: gwSepOverRs, distMpc: gwDistMpc, wideLog: gwWideLogScale }),
    getGwRunning: () => orbitsRenderer.isGwAnimating(),
    destroy() {
      isDestroyed = true;
      pauseAllAnimations();
      scheduler.destroy();
      unsubscribeLayers?.();
      unsubscribeBus?.();
      adaptive.destroy();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityOrPageHide);
      }
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
      }
      clocksRenderer.destroy();
      muonRenderer.destroy();
      flammRenderer.destroy();
      hkRenderer.destroy();
      lensingRenderer.destroy();
      eclipseRenderer.destroy();
      orbitsRenderer.destroy();
    },
  };
}
