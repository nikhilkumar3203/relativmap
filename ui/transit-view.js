/**
 * Workspace 4: Transit & Journeys (Stage 3 Full Implementation).
 * Sub-tabs:
 *  - Voyages: 1g / custom-a brachistochrone Mission Board + energy reality check + PNG card export
 *  - Twin:    Synced Minkowski (x, ct) diagram with tilting simultaneity slice & turnaround jump
 *  - Ping:    Solar System Mars conjunction Shapiro delay + Real-Time Moon ping (1.28 s 1-way / 2.56 s RT)
 *  - Saved:   IndexedDB saved experiment snapshots with load / delete / export / import
 */

import { createMinkowskiRenderer } from '../render/minkowski-canvas.js';
import { createSolarRenderer } from '../render/solar-canvas.js';
import { createVoyageRenderer } from '../render/voyage-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { buildCosmosIntentFromTransit } from '../core/cosmos-handoff.js';
import { TRANSIT_SUBTABS, normalizeTransitHandoff } from '../core/transit-handoff.js';
import { buildAtlasIntentFromTransit } from '../core/atlas-handoff.js';
import { buildVerifyIntentFromWorkspace } from '../core/verify-handoff.js';
import { nextVelocityIntentSeq } from '../core/velocity-handoff.js';
import { nextObservatoryIntentSeq } from '../core/observatory-handoff.js';
import { buildTransitVoyageCardSpec, buildTransitTwinCardSpec, buildTransitPingCardSpec } from './transit-export.js';
import { escapeHtml } from './badges.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';
import {
  VIEWPORT_MODES,
  createLayerManager,
  createExperimentStateManager,
  createParameterScheduler,
} from '../core/interaction-engine.js';

export function mountTransitView(container, { engine, inspector, toast, runsStore, exportDialog }) {
  const isRealBrowser = typeof window !== 'undefined' && typeof window.innerWidth === 'number';
  let isDestroyed = false;

  container.innerHTML = `
    <div id="tv-handoff-banner" class="scenario-banner" style="display:none;margin-bottom:8px;">
      <div>
        <strong id="tv-banner-title"></strong>
        <div id="tv-banner-body" style="font-size:11.5px;margin-top:2px;"></div>
      </div>
      <button type="button" class="btn btn-sm tv-banner-close" id="tv-banner-dismiss">Dismiss</button>
    </div>
    <div class="subtab-row" role="tablist" aria-label="Transit Lab modules">
      <button type="button" class="subtab-btn active" data-tsub="voyages">Voyages</button>
      <button type="button" class="subtab-btn" data-tsub="twin">Twin Lab</button>
      <button type="button" class="subtab-btn" data-tsub="ping">Shapiro/Ping</button>
      <button type="button" class="subtab-btn" data-tsub="saved">Saved</button>
    </div>

    <div id="tv-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div id="tv-stage-voyages" class="canvas-stage voyage-stage pan-y-stage">
        <canvas id="voyage-canvas" aria-label="Dual-frame relativistic journey track and velocity curve"></canvas>
      </div>
      <div id="tv-stage-twin" class="canvas-stage spacetime-stage pan-y-stage" style="display:none;">
        <canvas id="minkowski-canvas" aria-label="Twin paradox Minkowski spacetime diagram"></canvas>
      </div>
      <div id="tv-stage-ping" class="canvas-stage spacetime-stage pan-y-stage" style="display:none;">
        <canvas id="solar-canvas" aria-label="Earth-Sun-Mars conjunction and Moon ping diagram"></canvas>
      </div>
    </div>

    <div id="tv-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Choose a Transit tool:</strong> Voyages (constant-<em>g</em> star trips + PNG card export), Twin Lab (Minkowski spacetime), Shapiro/Ping (solar delay &amp; Moon echo), or Saved runs (offline storage).</li>
        <li><strong>Adaptive Sandbox Viewport:</strong> switch visual <em>Layers</em> (Dual-Frame Track vs &beta;/&gamma; Profile, Earth t vs Ship &tau; axis), inspect Rindler/Ackeret equations in <em>Insight</em>, compare two drives/trips in <em>Compare A&harr;B</em>, or load <em>Presets</em>.</li>
      </ul>

      <div id="t-panel-voyages" class="list-stack"></div>
      <div id="t-panel-twin" class="list-stack" style="display:none;">
        <div id="t-twin-controls" class="list-stack"></div>
      </div>
      <div id="t-panel-ping" class="list-stack" style="display:none;">
        <div id="t-ping-controls" class="list-stack"></div>
      </div>
      <div id="t-panel-saved" class="list-stack" style="display:none;"></div>
    </div>
  `;

  const subtabsRow = container.querySelector('.subtab-row');
  const viewportWrap = container.querySelector('#tv-viewport-stage-wrap');
  const controlsStack = container.querySelector('#tv-controls-stack');
  const stageVoyages = container.querySelector('#tv-stage-voyages');
  const stageTwin = container.querySelector('#tv-stage-twin');
  const stagePing = container.querySelector('#tv-stage-ping');

  const handoffBanner = container.querySelector('#tv-handoff-banner');
  const bannerTitle = container.querySelector('#tv-banner-title');
  const bannerBody = container.querySelector('#tv-banner-body');
  let lastIntentSeq = 0;

  const voyagesEl = container.querySelector('#t-panel-voyages');
  const twinPanel = container.querySelector('#t-panel-twin');
  const twinControls = container.querySelector('#t-twin-controls');
  const pingPanel = container.querySelector('#t-panel-ping');
  const pingControls = container.querySelector('#t-ping-controls');
  const savedEl = container.querySelector('#t-panel-saved');

  const minkowskiRenderer = createMinkowskiRenderer(container.querySelector('#minkowski-canvas'));
  const solarRenderer = createSolarRenderer(container.querySelector('#solar-canvas'));

  let activeSub = 'voyages';
  let selectedDestId = 'proxima-centauri';
  let customBridgeDest = null;
  let selectedTripMode = 'brach';
  let accelG = 1.0;
  let maxCruiseBeta = 0.5;
  let customCruiseBeta = 0.9;
  let selectedDriveId = 'photon';
  let twinDistLy = 4.0;
  let twinBetaIn = 0.8;
  let twinSymmetric = true;
  let twinTurnMode = 'instant'; // 'instant' | 'rindler'
  let twinTurnAccelG = 10.0;
  let cachedTwinKey = '';
  let cachedTwinRes = null;
  let twinEvals = 0;
  let twinPointer = null;
  let voyageViewMode = 'track'; // 'track' | 'profile'
  let voyageAxis = 'coord'; // 'coord' | 'proper'
  let voyageProgress = 0;
  let voyageAnimating = false;
  let cachedTrajKey = '';
  let cachedTraj = null;
  let trajEvals = 0;

  const DRIVES = [
    { id: 'photon', name: 'Ideal Photon / Antimatter (1.00c)', factorC: 1.0 },
    { id: 'fusion', name: 'Ideal Fusion (0.10c)', factorC: 0.1 },
    { id: 'ion', name: 'Ion Thruster (50 km/s)', speed_ms: 50000 },
    { id: 'chem', name: 'Chemical Rocket (4.5 km/s)', speed_ms: 4500 },
  ];

  function getDriveSpeedMs(drive) {
    return drive.factorC ? drive.factorC * engine.constants.c.value : drive.speed_ms;
  }

  function formatMassRatioValue(val) {
    if (val.massRatio !== null && val.massRatio < 1e4) {
      return `${val.massRatio.toFixed(2)} : 1`;
    }
    if (val.massRatio !== null) {
      return `${val.massRatio.toExponential(2)} : 1`;
    }
    return `10^${val.log10MassRatio >= 1000 ? Math.round(val.log10MassRatio).toLocaleString('en-US') : val.log10MassRatio.toFixed(1)} : 1`;
  }
  let twinBeta = 0.8;
  let twinProgress = 0.45;
  let pingMode = 'mars'; // 'mars' | 'moon' | 'ladder'
  let marsPhaseDeg = 175.0;
  let ladderTargetId = 'voyager-scale';
  let syncingTvLayers = false;
  let lastVoyageSnap = null;
  let explainRev = 0;
  let lastTwinSnap = null;
  let lastPingSnap = null;

  const tvLayerManager = createLayerManager([
    {
      id: 'voyage-track',
      label: 'Dual-Frame Journey Track (D vs D/γ)',
      description: 'Side-by-side Earth fixed span vs Lorentz-contracted ship perspective.',
      dataSource: 'Flat SR Rindler Kinematics (HYPOTHETICAL)',
      tier: 'EDUCATIONAL_VISUAL',
      exclusiveGroup: 'tv-voyage-viz',
      defaultActive: true,
    },
    {
      id: 'voyage-profile',
      label: 'Velocity β(t) & Lorentz γ(t) Profile',
      description: 'Time-series curve of asymptotic hyperbolic approach below c.',
      dataSource: 'Rindler & Coast Integration',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'tv-voyage-viz',
      defaultActive: false,
    },
    {
      id: 'voyage-corridor',
      label: '3D Flight Corridor (L5 Camera ≠ Propulsion)',
      description: 'Orbitable 3D perspective corridor with contracted rings and aberration star streaks.',
      dataSource: '3D Visual Projection of Flat SR State',
      tier: 'EDUCATIONAL_VISUAL',
      exclusiveGroup: 'tv-voyage-viz',
      defaultActive: false,
    },
    {
      id: 'axis-coord',
      label: 'Earth Coordinate Clock Axis (t)',
      description: 'Sample 64 journey points evenly across rest-frame coordinate time.',
      dataSource: 'Earth Frame Coordinate Grid',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'tv-axis',
      defaultActive: true,
    },
    {
      id: 'axis-proper',
      label: 'Ship Cabin Clock Axis (τ)',
      description: 'Sample 64 journey points evenly across traveler proper time.',
      dataSource: 'Ship Cabin Proper-Time Parameterization',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'tv-axis',
      defaultActive: false,
    },
    {
      id: 'twin-rindler',
      label: 'Finite Rindler Turnaround (Twin Lab)',
      description: 'Curved constant-g braking & re-acceleration vs Instant Kink frame switch.',
      dataSource: 'Smooth Rindler Horizon Turn',
      tier: 'EXACT_MODEL',
      defaultActive: false,
    },
  ]);

  function setTvLayerSafe(id, active) {
    syncingTvLayers = true;
    try {
      tvLayerManager.setActive(id, active);
    } finally {
      syncingTvLayers = false;
    }
  }

  const tvExperimentManager = createExperimentStateManager({
    workspace: 'transit',
    presets: [
      {
        id: 'proxima-1g',
        label: '1g Flip-and-Burn → Proxima (4.24 ly)',
        description: 'Constant 1g artificial gravity flips halfway: ~3.56 yr ship vs ~5.93 yr Earth.',
        tier: 'HYPOTHETICAL',
        params: { sub: 'voyages', destId: 'proxima-centauri', tripMode: 'brach', accelG: 1.0, driveId: 'photon' },
      },
      {
        id: 'proxima-90c',
        label: '0.90c Inertial Cruise → Proxima',
        description: 'Fixed 0.90c ship-contracted path (~2.05 yr cabin clock vs ~4.71 yr Earth clock).',
        tier: 'HYPOTHETICAL',
        params: { sub: 'voyages', destId: 'proxima-centauri', tripMode: 'cruise-custom', cruiseBeta: 0.9, driveId: 'photon' },
      },
      {
        id: 'twin-rindler-asymmetric',
        label: 'Asymmetric Rindler Twin (0.80 / 0.60c)',
        description: '10g curved turnaround with distinct outbound/inbound speeds & conserved pings.',
        tier: 'EXACT_MODEL',
        params: { sub: 'twin', distLy: 4.0, betaOut: 0.8, betaIn: 0.6, symmetric: false, turnMode: 'rindler', turnAccelG: 10 },
      },
      {
        id: 'mars-shapiro-conj',
        label: 'Mars 179° Sun-Grazing Shapiro Test',
        description: 'Radio signal skims solar limb adding ~220+ µs GR gravitational time delay.',
        tier: 'WEAK_FIELD_APPROX',
        params: { sub: 'ping', pingMode: 'mars', marsPhaseDeg: 179.0 },
      },
    ],
  });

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

  // --- Sub-tab 1: Voyages (persistent slider DOM + live dual-frame trajectory canvas) ---
  voyagesEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Live Journey Visualizer &amp; Relativistic Profile</h2>
        <div class="btn-row">
          <span class="badge-btn badge-HYPOTHETICAL" style="pointer-events:none;">L5 FLAT SR</span>
        </div>
      </div>
      <ul class="guide-points">
        <li><strong>Dual-Frame Track vs. Velocity Curve:</strong> compare Earth&rsquo;s fixed distance <span class="mono">D</span> against the ship&rsquo;s Lorentz-contracted span <span class="mono">D/&gamma;</span>, or switch to <em>v(t) / &gamma;(t)</em> to see constant proper acceleration bend asymptotically below <span class="mono">1.0c</span>.</li>
        <li><strong>Playback honesty:</strong> screen animation is <em>time-compressed</em> for readability — clocks <span class="mono">t</span> and <span class="mono">&tau;</span> display exact analytical Rindler / SR values at every frame.</li>
      </ul>
      <div class="pill-row" id="tv-viz-pills" style="margin-bottom:6px;">
        <button type="button" class="pill-btn active active-exact" data-tviz="track">Dual-Frame Track</button>
        <button type="button" class="pill-btn" data-tviz="corridor">3D Flight Corridor</button>
        <button type="button" class="pill-btn" data-tviz="profile">&beta; &amp; &gamma; Profile</button>
        <button type="button" class="pill-btn active active-sr" data-tvaxis="coord">Earth t</button>
        <button type="button" class="pill-btn" data-tvaxis="proper">Ship &tau;</button>
        <button type="button" class="btn btn-sm" id="tv-corridor-reset" style="display:none;">Reset 3D</button>
      </div>
      <div class="tv-clock-pair">
        <div class="tv-clock-box">
          <div class="tv-clock-lbl">Earth Frame Clock (t)</div>
          <div class="tv-clock-val mono" id="tv-clock-earth" style="color:#38BDF8;">0.0 s</div>
        </div>
        <div class="tv-clock-box">
          <div class="tv-clock-lbl">Ship Cabin Clock (&tau;)</div>
          <div class="tv-clock-val mono" id="tv-clock-ship" style="color:#2DD4BF;">0.0 s</div>
        </div>
      </div>
      <div class="tv-mode-tag mono" id="tv-sim-tag">Phase: ACCEL · β = 0.000c · γ = 1.000 · Time-compressed playback</div>
      <div class="btn-row" style="margin-top:8px;align-items:center;">
        <button type="button" class="btn btn-sm" id="tv-v-prev">&lsaquo;</button>
        <button type="button" class="btn btn-sm btn-primary" id="tv-v-play">&#9654; Play</button>
        <button type="button" class="btn btn-sm" id="tv-v-next">&rsaquo;</button>
        <button type="button" class="btn btn-sm" id="tv-v-reset">&#8634;</button>
        <input id="tv-v-prog" type="range" min="0" max="1000" step="5" value="0" style="flex:1 1 110px;" aria-label="Scrub journey progress" />
        <span id="tv-v-prog-lbl" class="mono" style="font-size:11px;min-width:36px;text-align:right;">0%</span>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Relativistic Mission Board</h2>
        <span id="tv-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Hypothetical quick scenarios:</strong> compare <span class="mono">0.50c / 0.90c / 0.99c</span> cruise vs. <span class="mono">1g</span> flip-and-burn (kept explicitly separate from observed catalog distances).</li>
        <li><strong>Pick a destination, trip profile &amp; acceleration:</strong> switch between <em>Flip-and-Burn Brachistochrone</em>, <em>3-Phase Accel &rarr; Coast &rarr; Brake</em> (with custom speed cap <span class="mono">v<sub>max</sub></span>), or steady <em>Constant Cruise Speed</em> (including custom <span class="mono">0.05c&ndash;0.999c</span>).</li>
        <li><strong>Save / Export / Share:</strong> save snapshots to offline IndexedDB, download a 1080&times;1920 PNG poster card, or tap <em>Share / Preview</em> for reliable saving inside Android APKs.</li>
      </ul>
      <div class="pill-row" id="tv-hypo-pills" style="margin-bottom:8px;">
        <button type="button" class="pill-btn" data-hypo="prox-50">0.50c &rarr; Proxima</button>
        <button type="button" class="pill-btn" data-hypo="prox-90">0.90c &rarr; Proxima</button>
        <button type="button" class="pill-btn" data-hypo="prox-99">0.99c &rarr; Proxima</button>
        <button type="button" class="pill-btn" data-hypo="prox-1g">1g Flip &rarr; Proxima</button>
        <button type="button" class="pill-btn" data-hypo="andr-1g">1g &rarr; Andromeda</button>
      </div>
      <div class="field-grid">
        <div class="field">
          <label for="tv-dest">Destination</label>
          <select id="tv-dest"></select>
        </div>
        <div class="field">
          <label for="tv-trip-mode">Trajectory Profile</label>
          <select id="tv-trip-mode">
            <option value="brach">Flip-and-Burn (Accel/Brake)</option>
            <option value="three-phase">3-Phase (Accel &rarr; Coast &rarr; Brake)</option>
            <option value="cruise-custom">Custom Constant Cruise (0.05c&ndash;0.999c)</option>
            <option value="cruise-50">Constant Cruise (0.50c)</option>
            <option value="cruise-80">Constant Cruise (0.80c)</option>
            <option value="cruise-95">Constant Cruise (0.95c)</option>
          </select>
        </div>
      </div>
      <div class="field-grid" style="margin-top:8px;">
        <div class="field">
          <label for="tv-accel">Proper Accel: <span id="tv-accel-lbl" class="mono">1.00 g</span></label>
          <input id="tv-accel" type="range" min="1" max="1000" step="1" value="100" />
          <div class="pill-row" id="tv-accel-pills" style="margin-top:4px;">
            <button type="button" class="pill-btn" data-ag="0.1">0.1g</button>
            <button type="button" class="pill-btn" data-ag="1">1g</button>
            <button type="button" class="pill-btn" data-ag="2">2g</button>
            <button type="button" class="pill-btn" data-ag="5">5g</button>
            <button type="button" class="pill-btn" data-ag="10">10g</button>
          </div>
        </div>
        <div class="field">
          <label for="tv-drive">Propulsion Exhaust (Ackeret Ratio M<sub>0</sub>/M<sub>f</sub>)</label>
          <select id="tv-drive"></select>
        </div>
      </div>
      <div id="tv-cruise-wrap" class="field" style="display:none;margin-top:8px;">
        <label for="tv-cruise-beta">Custom Cruise Speed (&beta;): <span id="tv-cruise-lbl" class="mono">0.900c</span></label>
        <input id="tv-cruise-beta" type="range" min="50" max="999" step="1" value="900" />
        <div class="pill-row" id="tv-cruise-pills" style="margin-top:4px;">
          <button type="button" class="pill-btn" data-cb="0.5">0.50c</button>
          <button type="button" class="pill-btn" data-cb="0.9">0.90c</button>
          <button type="button" class="pill-btn" data-cb="0.99">0.99c</button>
        </div>
      </div>
      <div id="tv-vmax-wrap" class="field" style="display:none;margin-top:8px;">
        <label for="tv-vmax">Cruise Speed Cap (v<sub>max</sub>): <span id="tv-vmax-lbl" class="mono">0.500c</span></label>
        <input id="tv-vmax" type="range" min="50" max="995" step="5" value="500" />
      </div>
      <div class="metric-grid" id="tv-metrics" style="margin-top:10px;"></div>
      <div id="tv-expansion-warn" class="callout warn" style="display:none;margin-top:8px;"></div>
      <div id="tv-phases-card" style="display:none;margin-top:10px;">
        <ul class="guide-points">
          <li><strong>3-Phase Timeline:</strong> shows distance, Earth time, and ship proper time for Accel, Coast, and Brake legs (short trips automatically switch to pure flip-and-burn if <span class="mono">v<sub>max</sub></span> cannot be reached).</li>
        </ul>
        <div class="list-stack" id="tv-phases-list"></div>
      </div>
      <div class="callout warn" id="tv-callout" style="margin-top:10px;"></div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-primary" id="tv-save-btn">Save Snapshot</button>
        <button type="button" class="btn btn-sr" id="tv-export-card">Export 1080×1920 Card</button>
        <button type="button" class="btn" id="tv-share-card">Share / Preview</button>
        <button type="button" class="btn" id="tv-velocity-btn">Peak &beta; in Velocity &rarr;</button>
        <button type="button" class="btn" id="tv-obs-btn" style="display:none;">Target in Observatory &rarr;</button>
        <button type="button" class="btn" id="tv-cosmos-btn">Cosmos Horizons &rarr;</button>
        <button type="button" class="btn" id="tv-atlas-btn">Earth Baseline (Atlas) &rarr;</button>
        <button type="button" class="btn" id="tv-verify-btn">Audit in Verify &rarr;</button>
      </div>
    </div>
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Propulsion Exhaust Comparison (M<sub>0</sub>/M<sub>f</sub>)</h2>
      </div>
      <ul class="guide-points">
        <li><strong>Same 2-stage flip-and-burn trip across 4 engines:</strong> notice how slow exhaust speeds (<span class="mono">4.5 km/s</span> chemical) explode exponentially via <span class="mono">exp(&Delta;&eta;/&beta;<sub>e</sub>)</span>!</li>
      </ul>
      <div class="list-stack" id="tv-propulsion-list"></div>
    </div>
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">All Cosmic Destinations</h2>
      </div>
      <div class="list-stack" id="tv-all-list"></div>
    </div>
    <details class="card eq-details">
      <summary>Quick Spaceflight Challenges (Predict-First &middot; 4 Live-Verified Prompts)</summary>
      <ul class="guide-points" style="margin-top:8px;">
        <li><strong>Predict before checking:</strong> pick an answer first — each explanation is verified live from <span class="mono">journeys.js</span> and <span class="mono">gr.js</span>.</li>
      </ul>
      <div class="list-stack" id="tv-challenges-list" style="margin-top:8px;"></div>
    </details>
  `;

  const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
  const voyageRenderer = createVoyageRenderer(container.querySelector('#voyage-canvas'), {
    formatDuration: (s) => engine.units.formatDuration(s),
    formatDistance: (m, opts) => engine.units.formatDistance(m, opts),
    distOpts,
    onScrub: (frac) => {
      stopVoyageAnim();
      updateVoyageFrameFast(frac);
    },
  });
  const tvVPlayBtn = voyagesEl.querySelector('#tv-v-play');
  const tvVProg = voyagesEl.querySelector('#tv-v-prog');
  const tvVProgLbl = voyagesEl.querySelector('#tv-v-prog-lbl');
  const tvClockEarth = voyagesEl.querySelector('#tv-clock-earth');
  const tvClockShip = voyagesEl.querySelector('#tv-clock-ship');
  const tvSimTag = voyagesEl.querySelector('#tv-sim-tag');
  const tvCruiseWrap = voyagesEl.querySelector('#tv-cruise-wrap');
  const tvCruiseInput = voyagesEl.querySelector('#tv-cruise-beta');
  const tvCruiseLbl = voyagesEl.querySelector('#tv-cruise-lbl');
  const tvExpWarn = voyagesEl.querySelector('#tv-expansion-warn');

  const tvDestSel = voyagesEl.querySelector('#tv-dest');
  const tvTripSel = voyagesEl.querySelector('#tv-trip-mode');
  const tvAccelInput = voyagesEl.querySelector('#tv-accel');
  const tvVmaxWrap = voyagesEl.querySelector('#tv-vmax-wrap');
  const tvVmaxInput = voyagesEl.querySelector('#tv-vmax');
  const tvVmaxLbl = voyagesEl.querySelector('#tv-vmax-lbl');
  const tvPhasesCard = voyagesEl.querySelector('#tv-phases-card');
  const tvPhasesList = voyagesEl.querySelector('#tv-phases-list');
  const tvDriveSel = voyagesEl.querySelector('#tv-drive');
  tvDestSel.innerHTML = engine.cosmicBodies.destinations
    .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`)
    .join('');
  tvDestSel.value = selectedDestId;
  tvTripSel.value = selectedTripMode;
  tvDriveSel.innerHTML = DRIVES.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join('');
  tvDriveSel.value = selectedDriveId;

  function isReducedMotionNow() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function stopVoyageAnim() {
    voyageRenderer.stopAnim();
    voyageAnimating = false;
    if (tvVPlayBtn) tvVPlayBtn.innerHTML = '&#9654; Play';
  }

  function updateVoyageFrameFast(frac) {
    voyageProgress = Math.max(0, Math.min(1, frac));
    if (tvVProg) tvVProg.value = String(Math.round(voyageProgress * 1000));
    if (tvVProgLbl) tvVProgLbl.textContent = `${Math.round(voyageProgress * 100)}%`;
    const cur = voyageRenderer.interpolateSample(cachedTraj, voyageProgress);
    if (cur) {
      if (tvClockEarth) tvClockEarth.textContent = engine.units.formatDuration(cur.t_s);
      if (tvClockShip) tvClockShip.textContent = engine.units.formatDuration(cur.tau_s);
      if (tvSimTag) {
        const bTxt = cur.oneMinusBeta < 1e-4 ? `(1 − ${cur.oneMinusBeta.toExponential(2)})c` : `${cur.beta.toFixed(4)}c`;
        const gTxt = cur.gamma >= 1e4 ? cur.gamma.toExponential(2) : cur.gamma.toFixed(3);
        tvSimTag.textContent = `Phase: ${cur.phase.toUpperCase()} · β = ${bTxt} · γ = ${gTxt} · Time-compressed playback`;
      }
    }
    voyageRenderer.setState({ viewMode: voyageViewMode, trajectory: cachedTraj, progress: voyageProgress });
  }

  function ensureTrajectory(v) {
    const accel_ms2 = accelG * engine.constants.g0.value;
    const key = `${v.dest.id}|${v.dest.distance_m}|${v.mode}|${accel_ms2.toFixed(5)}|${v.cruiseBeta ?? ''}|${maxCruiseBeta}|${voyageAxis}`;
    if (key === cachedTrajKey && cachedTraj) return cachedTraj;
    cachedTrajKey = key;
    trajEvals += 1;
    cachedTraj = engine.journeys.sampleJourneyTrajectory({
      mode: v.mode,
      distance_m: v.dest.distance_m,
      accel_ms2,
      beta: v.cruiseBeta ?? 0.5,
      maxBeta: maxCruiseBeta,
      steps: 64,
      axis: voyageAxis,
    }).value;
    return cachedTraj;
  }

  tvDestSel.addEventListener('change', () => { selectedDestId = tvDestSel.value; renderVoyages(); });
  tvTripSel.addEventListener('change', () => { selectedTripMode = tvTripSel.value; renderVoyages(); });
  tvAccelInput.addEventListener('input', () => { accelG = Math.max(0.01, Number(tvAccelInput.value) / 100); tvScheduler.schedule({ sub: 'voyages' }); });
  tvCruiseInput?.addEventListener('input', () => { customCruiseBeta = Number(tvCruiseInput.value) / 1000; tvScheduler.schedule({ sub: 'voyages' }); });
  tvVmaxInput.addEventListener('input', () => { maxCruiseBeta = Number(tvVmaxInput.value) / 1000; tvScheduler.schedule({ sub: 'voyages' }); });
  tvDriveSel.addEventListener('change', () => { selectedDriveId = tvDriveSel.value; renderVoyages(); });

  voyagesEl.querySelectorAll('#tv-accel-pills [data-ag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      accelG = Number(btn.dataset.ag);
      tvAccelInput.value = String(Math.round(accelG * 100));
      renderVoyages();
    });
  });
  voyagesEl.querySelectorAll('#tv-cruise-pills [data-cb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      customCruiseBeta = Number(btn.dataset.cb);
      tvCruiseInput.value = String(Math.round(customCruiseBeta * 1000));
      selectedTripMode = 'cruise-custom';
      tvTripSel.value = 'cruise-custom';
      renderVoyages();
    });
  });
  voyagesEl.querySelectorAll('#tv-hypo-pills [data-hypo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const h = btn.dataset.hypo;
      stopVoyageAnim();
      voyageProgress = 0;
      if (h === 'prox-50') { selectedDestId = 'proxima-centauri'; selectedTripMode = 'cruise-custom'; customCruiseBeta = 0.5; }
      else if (h === 'prox-90') { selectedDestId = 'proxima-centauri'; selectedTripMode = 'cruise-custom'; customCruiseBeta = 0.9; }
      else if (h === 'prox-99') { selectedDestId = 'proxima-centauri'; selectedTripMode = 'cruise-custom'; customCruiseBeta = 0.99; }
      else if (h === 'prox-1g') { selectedDestId = 'proxima-centauri'; selectedTripMode = 'brach'; accelG = 1.0; }
      else if (h === 'andr-1g') { selectedDestId = 'andromeda'; selectedTripMode = 'brach'; accelG = 1.0; }
      tvDestSel.value = selectedDestId;
      tvTripSel.value = selectedTripMode;
      tvAccelInput.value = String(Math.round(accelG * 100));
      tvCruiseInput.value = String(Math.round(customCruiseBeta * 1000));
      renderVoyages();
    });
  });
  voyagesEl.querySelectorAll('#tv-viz-pills [data-tviz]').forEach((btn) => {
    btn.addEventListener('click', () => {
      voyageViewMode = btn.dataset.tviz;
      const layerId = voyageViewMode === 'profile'
        ? 'voyage-profile'
        : voyageViewMode === 'corridor'
          ? 'voyage-corridor'
          : 'voyage-track';
      setTvLayerSafe(layerId, true);
      voyagesEl.querySelectorAll('#tv-viz-pills [data-tviz]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.tviz === voyageViewMode ? 'active active-exact' : ''}`;
      });
      const resetBtn = voyagesEl.querySelector('#tv-corridor-reset');
      if (resetBtn) resetBtn.style.display = voyageViewMode === 'corridor' ? 'inline-flex' : 'none';
      stageVoyages?.classList?.toggle('pan-y-stage', voyageViewMode !== 'corridor');
      updateVoyageFrameFast(voyageProgress);
    });
  });
  voyagesEl.querySelector('#tv-corridor-reset')?.addEventListener('click', () => {
    voyageRenderer.resetCorridorCamera?.();
  });
  voyagesEl.querySelectorAll('#tv-viz-pills [data-tvaxis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      voyageAxis = btn.dataset.tvaxis;
      setTvLayerSafe(voyageAxis === 'proper' ? 'axis-proper' : 'axis-coord', true);
      voyagesEl.querySelectorAll('#tv-viz-pills [data-tvaxis]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.tvaxis === voyageAxis ? 'active active-sr' : ''}`;
      });
      renderVoyages();
    });
  });
  tvVProg?.addEventListener('input', () => {
    stopVoyageAnim();
    updateVoyageFrameFast(Number(tvVProg.value) / 1000);
  });
  voyagesEl.querySelector('#tv-v-prev')?.addEventListener('click', () => { stopVoyageAnim(); updateVoyageFrameFast(voyageProgress - 0.1); });
  voyagesEl.querySelector('#tv-v-next')?.addEventListener('click', () => { stopVoyageAnim(); updateVoyageFrameFast(voyageProgress + 0.1); });
  voyagesEl.querySelector('#tv-v-reset')?.addEventListener('click', () => { stopVoyageAnim(); updateVoyageFrameFast(0); });
  tvVPlayBtn?.addEventListener('click', () => {
    if (voyageAnimating) {
      stopVoyageAnim();
      return;
    }
    if (isReducedMotionNow()) {
      updateVoyageFrameFast(voyageProgress >= 0.99 ? 0 : 1);
      toast?.('Reduced motion active: jumped to endpoint.');
      return;
    }
    voyageAnimating = true;
    tvVPlayBtn.textContent = 'Pause';
    const base = voyageProgress >= 0.99 ? 0 : voyageProgress;
    const ok = voyageRenderer.startAnim(
      (p) => updateVoyageFrameFast(base + p * (1 - base)),
      () => {
        stopVoyageAnim();
        updateVoyageFrameFast(1);
      },
      6000,
    );
    if (!ok) {
      stopVoyageAnim();
      updateVoyageFrameFast(1);
    }
  });

  function getSelectedVoyageData() {
    const dest = selectedDestId === 'obs-bridge' && customBridgeDest
      ? customBridgeDest
      : engine.cosmicBodies.destinations.find((d) => d.id === selectedDestId) ?? engine.cosmicBodies.destinations[0];
    const light = engine.journeys.lightTravelTime(dest.distance_m);
    const drive = DRIVES.find((d) => d.id === selectedDriveId) ?? DRIVES[0];
    const c = engine.constants.c.value;
    if (selectedTripMode.startsWith('cruise-')) {
      const cruiseBeta = selectedTripMode === 'cruise-custom'
        ? Math.max(0.05, Math.min(0.999, customCruiseBeta))
        : Number(selectedTripMode.split('-')[1]) / 100;
      const cruise = engine.journeys.constantSpeedJourney(dest.distance_m, cruiseBeta);
      const peakKePerKg = (cruise.value.gamma - 1) * c * c;
      const eq = engine.journeys.energyEquivalency(peakKePerKg);
      const rocket = engine.journeys.relativisticRocketRatio(cruise.value.rapidity, getDriveSpeedMs(drive));
      return {
        mode: 'cruise',
        cruiseBeta,
        dest,
        primaryRes: cruise,
        coordTime_s: cruise.value.coordTime_s,
        properTime_s: cruise.value.properTime_s,
        peakRapidity: cruise.value.rapidity,
        peakGamma: cruise.value.gamma,
        contractedDistance_m: cruise.value.contractedDistance_m,
        deltaEta: cruise.value.rapidity,
        peakKineticEnergyPerKg_J: peakKePerKg,
        light,
        eq,
        drive,
        rocket,
      };
    }
    const accel_ms2 = accelG * engine.constants.g0.value;
    if (selectedTripMode === 'three-phase') {
      const tp = engine.journeys.threePhaseJourney({
        distance_m: dest.distance_m,
        accel_ms2,
        maxBeta: maxCruiseBeta,
      });
      const eq = engine.journeys.energyEquivalency(tp.value.peakKineticEnergyPerKg_J);
      const rocket = engine.journeys.relativisticRocketRatio(tp.value.totalDeltaEta, getDriveSpeedMs(drive));
      return {
        mode: 'three-phase',
        cruiseBeta: tp.value.maxBetaCap,
        dest,
        primaryRes: tp,
        coordTime_s: tp.value.coordTime_s,
        properTime_s: tp.value.properTime_s,
        peakRapidity: tp.value.peakRapidity,
        peakGamma: tp.value.peakGamma,
        contractedDistance_m: null,
        deltaEta: tp.value.totalDeltaEta,
        peakKineticEnergyPerKg_J: tp.value.peakKineticEnergyPerKg_J,
        light,
        eq,
        drive,
        rocket,
        threePhase: tp.value,
      };
    }
    const brach = engine.journeys.brachistochroneJourney(dest.distance_m, accel_ms2);
    const eq = engine.journeys.energyEquivalency(brach.value.peakKineticEnergyPerKg_J);
    const rocket = engine.journeys.relativisticRocketRatio(2 * brach.value.peakRapidity, getDriveSpeedMs(drive));
    return {
      mode: 'brach',
      cruiseBeta: null,
      dest,
      primaryRes: brach,
      coordTime_s: brach.value.coordTime_s,
      properTime_s: brach.value.properTime_s,
      peakRapidity: brach.value.peakRapidity,
      peakGamma: brach.value.peakGamma,
      contractedDistance_m: null,
      deltaEta: 2 * brach.value.peakRapidity,
      peakKineticEnergyPerKg_J: brach.value.peakKineticEnergyPerKg_J,
      light,
      eq,
      drive,
      rocket,
    };
  }

  voyagesEl.querySelector('#tv-save-btn').addEventListener('click', async () => {
    const v = getSelectedVoyageData();
    await runsStore.save({
      title: v.mode === 'cruise' ? `${v.cruiseBeta.toFixed(2)}c Cruise → ${v.dest.name}` : `${accelG.toFixed(1)}g → ${v.dest.name}`,
      kind: 'voyage',
      tier: v.primaryRes.tier,
      summary: `Earth=${engine.units.formatDuration(v.coordTime_s)}, Ship=${engine.units.formatDuration(v.properTime_s)}, Light=${engine.units.formatDuration(v.light.value)}`,
      context: {
        ...engine.bus.getSnapshot(),
        destId: v.dest.id,
        customBridgeDest: selectedDestId === 'obs-bridge' && customBridgeDest ? { ...customBridgeDest } : null,
      },
      metrics: {
        accelG,
        mode: selectedTripMode,
        maxCruiseBeta,
        customCruiseBeta,
        driveId: selectedDriveId,
        peakGamma: v.peakGamma,
        coordTime_s: v.coordTime_s,
        properTime_s: v.properTime_s,
      },
    });
    toast('Saved run to offline store');
    if (activeSub === 'saved') renderSaved();
  });

  async function buildAndExportCard({ preferPreview = false } = {}) {
    try {
      const v = getSelectedVoyageData();
      const spec = buildTransitVoyageCardSpec({ voyage: v, accelG, engine });
      const info = await exportVerticalCardPng({
        ...spec,
        exporter: exportDialog
          ? (opts) => exportDialog.exportFile({ ...opts, preferPreview })
          : null,
      });
      if (info.method === 'download') {
        toast(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
      } else if (info.method === 'capacitor-share' || info.method === 'web-share') {
        toast('Opened share sheet for PNG card');
      } else if (info.method === 'preview') {
        toast('Preview ready — Share, Download, or long-press');
      }
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    }
  }

  function resolveObsBridgeTarget(destId) {
    if (destId === 'proxima-centauri') return { targetSub: 'stars', objectId: 'proxima-centauri', label: 'Proxima Centauri' };
    if (destId === 'vega') return { targetSub: 'stars', objectId: 'vega', label: 'Vega' };
    if (destId === 'sgr-a-star') return { targetSub: 'extremes', objectId: 'sgr-a-star-ext', label: 'Sagittarius A*' };
    if (destId === 'andromeda') return { targetSub: 'galaxies', objectId: 'andromeda-m31', label: 'Andromeda M31' };
    if (destId === 'sun') return { targetSub: 'stars', objectId: 'sun', label: 'Sun' };
    return null;
  }

  const tvObsBtn = voyagesEl.querySelector('#tv-obs-btn');
  voyagesEl.querySelector('#tv-export-card').addEventListener('click', () => buildAndExportCard());
  voyagesEl.querySelector('#tv-share-card').addEventListener('click', () => buildAndExportCard({ preferPreview: true }));
  voyagesEl.querySelector('#tv-velocity-btn').addEventListener('click', () => {
    const v = getSelectedVoyageData();
    const eta = Math.max(0.01, Math.min(15, v.peakRapidity || 0.1));
    const beta = Math.tanh(eta);
    engine.bus.publish({
      rapidity: eta,
      activeWorkspace: 'velocity',
      velocityIntent: {
        seq: nextVelocityIntentSeq(),
        sourceWorkspace: 'transit',
        targetSub: 'motion',
        subMode: 'MEASUREMENT',
        rapidity: eta,
        contextLabel: `From Transit: ${v.dest.name} Peak β = ${beta.toFixed(4)}c`,
        caveatNote: 'Inspecting peak instantaneous SR speed from a flat-SR voyage profile; ignores launch/braking acceleration phases.',
        provenance: 'Transit Voyage Board',
      },
    });
  });
  tvObsBtn?.addEventListener('click', () => {
    const v = getSelectedVoyageData();
    const match = resolveObsBridgeTarget(v.dest.id);
    if (!match) return;
    const patch = {
      activeWorkspace: 'observatory',
      observatoryIntent: {
        seq: nextObservatoryIntentSeq(),
        sourceWorkspace: 'transit',
        targetSub: match.targetSub,
        objectId: match.objectId,
        contextLabel: `From Transit: Inspect ${match.label}`,
        caveatNote: 'Observatory displays catalog/astrophysical parameters; Transit voyages assume flat SR without gravity wells or expansion.',
        provenance: 'Transit Voyage Board',
      },
    };
    if (match.targetSub === 'stars') patch.obsStarId = match.objectId;
    if (match.targetSub === 'galaxies') patch.obsGalaxyId = match.objectId;
    if (match.targetSub === 'extremes') patch.obsExtremeId = match.objectId;
    engine.bus.publish(patch);
  });
  voyagesEl.querySelector('#tv-cosmos-btn').addEventListener('click', () => {
    const v = getSelectedVoyageData();
    const cosmosIntent = buildCosmosIntentFromTransit({ destLabel: v?.dest?.name || 'Interstellar Target' });
    engine.bus.publish({ activeWorkspace: 'cosmos', cosmosIntent });
  });
  voyagesEl.querySelector('#tv-atlas-btn')?.addEventListener('click', () => {
    const v = getSelectedVoyageData();
    engine.bus.publish({
      activeWorkspace: 'atlas',
      atlasIntent: buildAtlasIntentFromTransit({
        pingMode: 'moon',
        destLabel: v?.dest?.name || 'Transit Target',
      }),
    });
  });
  voyagesEl.querySelector('#tv-verify-btn')?.addEventListener('click', () => {
    const v = getSelectedVoyageData();
    engine.bus.publish({
      activeWorkspace: 'verify',
      verifyIntent: buildVerifyIntentFromWorkspace({
        sourceWorkspace: 'transit',
        targetSub: 'numerical',
        fnId: 'acosh-one-plus',
        contextLabel: `Transit acosh(1+x) Numerical Stability Audit (${v?.dest?.name || 'Target'})`,
      }),
    });
  });

  function renderVoyages() {
    const v = getSelectedVoyageData();
    const { dest, primaryRes, light, eq, drive, rocket } = v;
    const accel_ms2 = accelG * engine.constants.g0.value;
    tvAccelInput.disabled = v.mode === 'cruise';
    if (tvCruiseWrap) tvCruiseWrap.style.display = selectedTripMode === 'cruise-custom' ? 'block' : 'none';
    if (tvCruiseLbl) tvCruiseLbl.textContent = `${customCruiseBeta.toFixed(3)}c`;
    tvVmaxWrap.style.display = v.mode === 'three-phase' ? 'block' : 'none';
    tvVmaxLbl.textContent = `${maxCruiseBeta.toFixed(3)}c`;
    tvPhasesCard.style.display = v.mode === 'three-phase' ? 'block' : 'none';
    const corrResetBtn = voyagesEl.querySelector('#tv-corridor-reset');
    if (corrResetBtn) corrResetBtn.style.display = voyageViewMode === 'corridor' ? 'inline-flex' : 'none';
    ensureTrajectory(v);
    voyageRenderer.setState({ destName: dest.name });
    updateVoyageFrameFast(voyageProgress);
    if (tvExpWarn) {
      if (dest.distance_m >= 9.4607304725808e21) {
        tvExpWarn.style.display = 'block';
        tvExpWarn.innerHTML = '<strong>FLAT SR LIMIT (≥ 1 Mly):</strong> Intergalactic distances omit Hubble expansion (<span class="mono">H<sub>0</sub></span>), CMB blueshift lethality, and dust drag. Open <em>Cosmos Horizons</em> to compare cosmic expansion.';
      } else {
        tvExpWarn.style.display = 'none';
      }
    }

    voyagesEl.querySelector('#tv-accel-lbl').textContent = v.mode === 'cruise' ? 'Coast (0 g)' : `${accelG.toFixed(2)} g`;
    if (tvObsBtn) tvObsBtn.style.display = resolveObsBridgeTarget(dest.id) ? 'inline-flex' : 'none';
    const badgeSlot = voyagesEl.querySelector('#tv-badge');
    badgeSlot.innerHTML = '';
    const modeLabel = v.mode === 'cruise' ? `${v.cruiseBeta.toFixed(2)}c Cruise` : v.mode === 'three-phase' ? `3-Phase (≤${maxCruiseBeta.toFixed(2)}c)` : 'Brachistochrone';
    badgeSlot.appendChild(inspector.makeBadgeButton(primaryRes, `${modeLabel} to ${dest.name}`));

    const metrics = voyagesEl.querySelector('#tv-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Earth Time', engine.units.formatDuration(v.coordTime_s), `Light only: ${engine.units.formatDuration(light.value)}`, '', primaryRes),
      makeMetricCard(
        'Ship Time (τ)',
        engine.units.formatDuration(v.properTime_s),
        v.mode === 'cruise'
          ? `L_ship: ${engine.units.formatDistance(v.contractedDistance_m, { auM: engine.constants.AU.value, lyM: engine.constants.ly.value })}`
          : v.mode === 'three-phase'
            ? (v.threePhase.reachedMaxBeta ? 'Accel → Coast → Brake' : 'Short hop: flip-and-burn!')
            : 'Constant flip-and-burn',
        'exact',
        primaryRes,
      ),
      makeMetricCard(v.mode === 'cruise' ? 'Cruise Speed' : 'Peak Speed', engine.units.formatBetaFromRapidity(v.peakRapidity), `γ = ${v.peakGamma >= 1e4 ? v.peakGamma.toExponential(2) : v.peakGamma.toFixed(3)}`, 'sr', primaryRes),
      makeMetricCard('Mass Ratio M0/Mf', formatMassRatioValue(rocket.value), v.mode === 'cruise' ? `1-way boost · ${drive.name}` : drive.name, rocket.value.log10MassRatio > 3 ? 'warn' : 'sr', rocket),
      makeMetricCard('Energy / kg', `${v.peakKineticEnergyPerKg_J.toExponential(2)} J`, `${eq.value.tonnesTNT >= 1e6 ? `${(eq.value.tonnesTNT / 1e6).toExponential(2)} Mt` : `${eq.value.tonnesTNT.toExponential(2)} t`} TNT/kg`, 'warn', eq),
    );
    if (v.mode === 'three-phase' && v.threePhase) {
      const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
      const phases = [
        { name: '1. Accelerate', leg: v.threePhase.phaseAccel },
        { name: '2. Coast', leg: v.threePhase.phaseCoast },
        { name: '3. Decelerate', leg: v.threePhase.phaseDecel },
      ];
      tvPhasesList.innerHTML = phases
        .map(
          (p) => `
          <div class="bench-row">
            <div class="bench-top">
              <span class="bench-title">${p.name}</span>
              <span class="mono" style="font-size:11px;color:var(--color-exact);">${escapeHtml(engine.units.formatDistance(p.leg.distance_m, distOpts))}</span>
            </div>
            <div class="muted-note mono">Earth: ${escapeHtml(engine.units.formatDuration(p.leg.coordTime_s))} · Ship τ: ${escapeHtml(engine.units.formatDuration(p.leg.properTime_s))}</div>
          </div>`,
        )
        .join('');
    }
    voyagesEl.querySelector('#tv-callout').innerHTML = `<strong>Propulsion &amp; Energy Reality:</strong> ${v.mode === 'cruise' ? `1-way inertial cruise boost takes <span class="mono">Δη = ${v.deltaEta.toFixed(2)}</span> (omits braking burn)` : v.mode === 'three-phase' ? `3-phase profile takes <span class="mono">Δη = ${v.deltaEta.toFixed(2)}</span>${v.threePhase.reachedMaxBeta ? ` (coasts at ${maxCruiseBeta.toFixed(3)}c)` : ' (distance too short to hit speed cap)'}` : `Ideal flip-and-burn takes <span class="mono">Δη = ${v.deltaEta.toFixed(2)}</span>`}; with <span class="mono">${escapeHtml(drive.name)}</span>, fuel-to-payload ratio hits <span class="mono">${escapeHtml(formatMassRatioValue(rocket.value))}</span>.`;

    const propListEl = voyagesEl.querySelector('#tv-propulsion-list');
    propListEl.innerHTML = '';
    for (const d of DRIVES) {
      const rRes = engine.journeys.relativisticRocketRatio(v.deltaEta, getDriveSpeedMs(d));
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.style.cursor = 'pointer';
      row.addEventListener('click', () => {
        selectedDriveId = d.id;
        tvDriveSel.value = d.id;
        renderVoyages();
      });
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(d.name)}</span>
          <span class="mono" style="font-size:11px;color:${d.id === selectedDriveId ? 'var(--color-sr)' : rRes.value.log10MassRatio > 4 ? 'var(--color-warn)' : 'var(--color-exact)'};">${escapeHtml(formatMassRatioValue(rRes.value))}</span>
        </div>
        <div class="muted-note mono">Exhaust: ${(rRes.value.betaExhaust * 100).toExponential(2)}% c · Propellant fraction: ${(rRes.value.propellantFraction * 100).toFixed(rRes.value.propellantFraction > 0.999 ? 4 : 1)}%</div>
      `;
      propListEl.appendChild(row);
    }

    const listEl = voyagesEl.querySelector('#tv-all-list');
    listEl.innerHTML = '';
    for (const d of engine.cosmicBodies.destinations) {
      const dRes =
        v.mode === 'cruise'
          ? engine.journeys.constantSpeedJourney(d.distance_m, v.cruiseBeta)
          : v.mode === 'three-phase'
            ? engine.journeys.threePhaseJourney({ distance_m: d.distance_m, accel_ms2, maxBeta: maxCruiseBeta })
            : engine.journeys.brachistochroneJourney(d.distance_m, accel_ms2);
      const lRes = engine.journeys.lightTravelTime(d.distance_m);
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.style.cursor = 'pointer';
      row.addEventListener('click', () => {
        selectedDestId = d.id;
        tvDestSel.value = d.id;
        renderVoyages();
      });
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(d.name)}</span>
          <span class="mono" style="font-size:11px;color:var(--color-exact);">Ship: ${escapeHtml(engine.units.formatDuration(dRes.value.properTime_s))}</span>
        </div>
        <div class="muted-note mono">Earth: ${escapeHtml(engine.units.formatDuration(dRes.value.coordTime_s))} · Light: ${escapeHtml(engine.units.formatDuration(lRes.value))}</div>
      `;
      listEl.appendChild(row);
    }
    lastVoyageSnap = {
      destName: dest.name,
      mode: v.mode,
      accelG,
      coordYr: engine.units.sToYears(v.coordTime_s),
      properYr: engine.units.sToYears(v.properTime_s),
      peakBeta: Math.tanh(v.peakRapidity),
      peakGamma: v.peakGamma,
      log10MassRatio: rocket.value.log10MassRatio,
      massRatioTxt: formatMassRatioValue(rocket.value),
      driveName: drive.name,
    };
    if (activeSub === 'voyages') syncTvAdaptive();
  }

  // --- Sub-tab 2: Twin Lab (persistent slider DOM) ---
  twinControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Twin Paradox Controls</h2>
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-primary" id="tw-play-btn">&#9654; Animate Trip</button>
          <span id="tw-badge"></span>
        </div>
      </div>
      <ul class="guide-points">
        <li><strong>Scrub Trip Progress or tap Animate Trip:</strong> watch the dashed amber line (<em>Earth &ldquo;Now&rdquo; slice</em>) jump or swing forward as the traveler switches inertial frames! Tap or drag horizontally on the canvas (<span class="mono">&le;10 px</span> scroll slop).</li>
        <li><strong>Frame switch vs. finite acceleration:</strong> toggle <em>Instant Kink</em> (isolated frame switch, matching three-twin triplets!) vs. <em>Finite Rindler Turn</em> (continuous <span class="mono">a<sub>turn</sub></span> hyperbolic bend) and unlock asymmetric outbound/inbound speeds.</li>
        <li><strong>45&deg; teal dashed rays:</strong> annual Earth radio pings received by the traveler &mdash; slow outbound, fast inbound, summing identically to Earth&rsquo;s total calendar years!</li>
      </ul>
      <div class="pill-row" id="tw-turn-pills" style="margin-bottom:8px;">
        <button type="button" class="pill-btn active active-exact" data-tturn="instant">Instant Kink</button>
        <button type="button" class="pill-btn" data-tturn="rindler">Finite Rindler Turn</button>
        <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;">
          <input id="tw-sym-chk" type="checkbox" checked />
          <span>Symmetric &beta;<sub>in</sub> = &beta;<sub>out</sub></span>
        </label>
      </div>
      <div class="field-grid">
        <div class="field">
          <label for="tw-dist">One-Way Star: <span id="tw-dist-lbl" class="mono">4.0 ly</span></label>
          <input id="tw-dist" type="range" min="1" max="20" step="0.5" value="4" />
        </div>
        <div class="field">
          <label for="tw-beta">Outbound &beta;<sub>out</sub>: <span id="tw-beta-lbl" class="mono">0.800c</span></label>
          <input id="tw-beta" type="range" min="100" max="990" step="5" value="800" />
        </div>
      </div>
      <div class="field-grid" style="margin-top:8px;">
        <div class="field" id="tw-beta-in-wrap" style="display:none;">
          <label for="tw-beta-in">Inbound &beta;<sub>in</sub>: <span id="tw-beta-in-lbl" class="mono">0.800c</span></label>
          <input id="tw-beta-in" type="range" min="100" max="990" step="5" value="800" />
        </div>
        <div class="field" id="tw-turn-accel-wrap" style="display:none;">
          <label for="tw-turn-accel">Turnaround Accel: <span id="tw-turn-accel-lbl" class="mono">10.0 g</span></label>
          <input id="tw-turn-accel" type="range" min="5" max="500" step="5" value="100" />
        </div>
      </div>
      <div class="field" style="margin-top:8px;">
        <label for="tw-prog">Trip Progress (scrub across turnaround!): <span id="tw-prog-lbl" class="mono">45%</span></label>
        <input id="tw-prog" type="range" min="0" max="100" step="1" value="45" />
      </div>
      <div class="tv-clock-pair" id="tw-live-tally"></div>
      <div id="tw-clamp-note" class="callout warn" style="display:none;margin-top:8px;"></div>
      <div class="metric-grid" id="tw-metrics" style="margin-top:10px;"></div>
      <div class="callout gr" id="tw-callout" style="margin-top:10px;"></div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-sr" id="tw-export-card">Export 1080×1920 Card</button>
      </div>
    </div>
  `;
  const twDist = twinControls.querySelector('#tw-dist');
  const twBeta = twinControls.querySelector('#tw-beta');
  const twBetaInWrap = twinControls.querySelector('#tw-beta-in-wrap');
  const twBetaIn = twinControls.querySelector('#tw-beta-in');
  const twSymChk = twinControls.querySelector('#tw-sym-chk');
  const twTurnAccelWrap = twinControls.querySelector('#tw-turn-accel-wrap');
  const twTurnAccel = twinControls.querySelector('#tw-turn-accel');
  const twProg = twinControls.querySelector('#tw-prog');
  const twPlayBtn = twinControls.querySelector('#tw-play-btn');
  const twLiveTally = twinControls.querySelector('#tw-live-tally');
  const twClampNote = twinControls.querySelector('#tw-clamp-note');
  const minkCanvas = container.querySelector('#minkowski-canvas');
  let twinRafId = null;
  let twinAnimating = false;
  let twinAnimStartMs = 0;
  let twinAnimBaseProg = 0;

  function stopTwinAnim() {
    if (twinRafId !== null) {
      cancelAnimationFrame(twinRafId);
      twinRafId = null;
    }
    twinAnimating = false;
    twPlayBtn.innerHTML = '&#9654; Animate Trip';
  }

  function startTwinAnim() {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      twinProgress = twinProgress < 0.5 ? 0.55 : 0.95;
      twProg.value = String(Math.round(twinProgress * 100));
      renderTwin();
      return;
    }
    stopTwinAnim();
    twinAnimating = true;
    twinAnimStartMs = performance.now();
    twinAnimBaseProg = twinProgress >= 0.99 ? 0 : twinProgress;
    twPlayBtn.textContent = 'Pause';
    const loopMs = 6500;
    const tick = (now) => {
      if (!twinAnimating || activeSub !== 'twin') {
        stopTwinAnim();
        return;
      }
      const next = twinAnimBaseProg + (now - twinAnimStartMs) / loopMs;
      twinProgress = next >= 1 ? 1 : next;
      twProg.value = String(Math.round(twinProgress * 100));
      renderTwin();
      if (twinProgress >= 1) {
        stopTwinAnim();
        return;
      }
      twinRafId = requestAnimationFrame(tick);
    };
    twinRafId = requestAnimationFrame(tick);
  }

  function ensureTwinProfile() {
    const effIn = twinSymmetric ? twinBeta : twinBetaIn;
    const key = `${twinDistLy}|${twinBeta}|${effIn}|${twinTurnMode}|${twinTurnAccelG}`;
    if (key === cachedTwinKey && cachedTwinRes) return cachedTwinRes;
    cachedTwinKey = key;
    twinEvals += 1;
    cachedTwinRes = engine.journeys.twinParadoxProfile({
      oneWayDistance_m: twinDistLy * engine.constants.ly.value,
      betaOut: twinBeta,
      betaIn: effIn,
      turnMode: twinTurnMode,
      turnAccelG: twinTurnAccelG,
      steps: 64,
    });
    return cachedTwinRes;
  }

  function updateTwinFast(progFrac) {
    twinProgress = Math.max(0, Math.min(1, progFrac));
    twProg.value = String(Math.round(twinProgress * 100));
    twinControls.querySelector('#tw-prog-lbl').textContent = `${Math.round(twinProgress * 100)}%`;
    const profRes = ensureTwinProfile();
    const prof = profRes.value;
    minkowskiRenderer.setState({ oneWayLy: twinDistLy, beta: prof.betaOut, progress: twinProgress, profile: prof });
    const cur = minkowskiRenderer.interpolateProfile(prof, twinProgress);
    if (cur && twLiveTally) {
      const shipYrCur = engine.units.sToYears(cur.tau_s);
      const earthYrCur = engine.units.sToYears(cur.t_s);
      const earthNowCur = engine.units.sToYears(cur.tEarthNow_s);
      twLiveTally.innerHTML = `
        <div class="tv-clock-box">
          <div class="tv-clock-lbl">Running Ship &tau; vs Earth t</div>
          <div class="tv-clock-val mono" style="color:#2DD4BF;">&tau;=${shipYrCur.toFixed(2)} yr &middot; t=${earthYrCur.toFixed(2)} yr</div>
          <div class="muted-note mono" style="font-size:10px;">Earth &ldquo;Now&rdquo; slice: ${earthNowCur.toFixed(2)} yr</div>
        </div>
        <div class="tv-clock-box">
          <div class="tv-clock-lbl">Earth Annual Pings Received</div>
          <div class="tv-clock-val mono" style="color:#38BDF8;">${cur.earthPingsRec.toFixed(2)} / ${prof.totalPings.toFixed(2)}</div>
          <div class="muted-note mono" style="font-size:10px;">Out=${prof.outboundPings.toFixed(2)} + In=${prof.inboundPings.toFixed(2)}</div>
        </div>
      `;
    }
  }

  twPlayBtn.addEventListener('click', () => {
    if (twinAnimating) stopTwinAnim();
    else startTwinAnim();
  });
  twinControls.querySelectorAll('#tw-turn-pills [data-tturn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      twinTurnMode = btn.dataset.tturn;
      setTvLayerSafe('twin-rindler', twinTurnMode === 'rindler');
      renderTwin();
    });
  });
  twSymChk?.addEventListener('change', () => {
    twinSymmetric = twSymChk.checked;
    if (twinSymmetric) {
      twinBetaIn = twinBeta;
      if (twBetaIn) twBetaIn.value = String(Math.round(twinBetaIn * 1000));
    }
    renderTwin();
  });
  twDist.addEventListener('input', () => { twinDistLy = Number(twDist.value); tvScheduler.schedule({ sub: 'twin' }); });
  twBeta.addEventListener('input', () => {
    twinBeta = Number(twBeta.value) / 1000;
    if (twinSymmetric) twinBetaIn = twinBeta;
    tvScheduler.schedule({ sub: 'twin' });
  });
  twBetaIn?.addEventListener('input', () => {
    twinSymmetric = false;
    if (twSymChk) twSymChk.checked = false;
    twinBetaIn = Number(twBetaIn.value) / 1000;
    tvScheduler.schedule({ sub: 'twin' });
  });
  twTurnAccel?.addEventListener('input', () => {
    twinTurnAccelG = Number(twTurnAccel.value) / 10;
    tvScheduler.schedule({ sub: 'twin' });
  });
  twProg.addEventListener('input', () => {
    stopTwinAnim();
    updateTwinFast(Number(twProg.value) / 100);
  });

  // Tap/horizontal-scrub on Minkowski canvas with <= 10 px vertical scroll slop guard
  const TW_SLOP_PX = 10;
  const onMinkPointerDown = (e) => {
    twinPointer = { x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false, cancelled: false };
  };
  const onMinkPointerMove = (e) => {
    if (!twinPointer || twinPointer.cancelled) return;
    if (twinPointer.id !== undefined && e.pointerId !== twinPointer.id) return;
    const dx = e.clientX - twinPointer.x;
    const dy = e.clientY - twinPointer.y;
    if (!twinPointer.dragging) {
      if (Math.hypot(dx, dy) <= TW_SLOP_PX) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        twinPointer.cancelled = true;
        return;
      }
      twinPointer.dragging = true;
      stopTwinAnim();
    }
    const rect = minkCanvas.getBoundingClientRect();
    const prog = minkowskiRenderer.mapPointerToProgress(e.clientX - rect.left, e.clientY - rect.top, { axis: 'dragX', requireInside: false });
    if (prog !== null) updateTwinFast(prog);
  };
  const onMinkPointerUp = (e) => {
    const ps = twinPointer;
    twinPointer = null;
    if (!ps || ps.cancelled) return;
    if (ps.id !== undefined && e.pointerId !== ps.id) return;
    const dx = e.clientX - ps.x;
    const dy = e.clientY - ps.y;
    if (!ps.dragging && Math.hypot(dx, dy) <= TW_SLOP_PX) {
      const rect = minkCanvas.getBoundingClientRect();
      const prog = minkowskiRenderer.mapPointerToProgress(e.clientX - rect.left, e.clientY - rect.top, { axis: 'tap', requireInside: true });
      if (prog !== null) {
        stopTwinAnim();
        updateTwinFast(prog);
      }
    }
  };
  const onMinkPointerCancel = () => {
    twinPointer = null;
  };
  minkCanvas?.addEventListener('pointerdown', onMinkPointerDown);
  minkCanvas?.addEventListener('pointermove', onMinkPointerMove);
  minkCanvas?.addEventListener('pointerup', onMinkPointerUp);
  minkCanvas?.addEventListener('pointercancel', onMinkPointerCancel);

  twinControls.querySelector('#tw-export-card').addEventListener('click', async () => {
    try {
      const res = ensureTwinProfile().value;
      const spec = buildTransitTwinCardSpec({
        twinDistLy,
        beta: res.betaOut,
        betaIn: res.betaIn,
        earthYr: engine.units.sToYears(res.earthTime_s),
        shipYr: engine.units.sToYears(res.travelerTime_s),
        jumpYr: engine.units.sToYears(res.nowSliceJump_s),
        gamma: res.gammaOut,
      });
      const info = await exportVerticalCardPng({
        ...spec,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') toast(`Exported ${info.width}×${info.height} PNG`);
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    }
  });

  function renderTwin() {
    const res = ensureTwinProfile();
    const prof = res.value;
    const earthYr = engine.units.sToYears(prof.earthTime_s);
    const shipYr = engine.units.sToYears(prof.travelerTime_s);
    const jumpYr = engine.units.sToYears(prof.nowSliceJump_s);
    const dopRec = Math.sqrt((1 - prof.betaOut) / (1 + prof.betaOut));
    const dopApp = Math.sqrt((1 + prof.betaIn) / (1 - prof.betaIn));

    twinControls.querySelectorAll('#tw-turn-pills [data-tturn]').forEach((b) => {
      b.className = `pill-btn ${b.dataset.tturn === twinTurnMode ? 'active active-exact' : ''}`;
    });
    if (twBetaInWrap) twBetaInWrap.style.display = twinSymmetric ? 'none' : 'block';
    if (twTurnAccelWrap) twTurnAccelWrap.style.display = twinTurnMode === 'rindler' ? 'block' : 'none';
    if (twClampNote) {
      if (prof.clampedToBrach) {
        twClampNote.style.display = 'block';
        twClampNote.innerHTML = `<strong>Braking Distance Clamped:</strong> At <span class="mono">${twinTurnAccelG.toFixed(1)} g</span>, braking distance exceeds <span class="mono">${twinDistLy.toFixed(1)} ly</span> &mdash; speed capped to pure Rindler peak <span class="mono">${prof.betaOut.toFixed(3)}c</span>.`;
      } else {
        twClampNote.style.display = 'none';
      }
    }

    updateTwinFast(twinProgress);
    twinControls.querySelector('#tw-dist-lbl').textContent = `${twinDistLy.toFixed(1)} ly`;
    twinControls.querySelector('#tw-beta-lbl').textContent = `${twinBeta.toFixed(3)}c`;
    const betaInLbl = twinControls.querySelector('#tw-beta-in-lbl');
    if (betaInLbl) betaInLbl.textContent = `${prof.betaIn.toFixed(3)}c`;
    const turnAccLbl = twinControls.querySelector('#tw-turn-accel-lbl');
    if (turnAccLbl) turnAccLbl.textContent = `${twinTurnAccelG.toFixed(1)} g`;

    const badgeSlot = twinControls.querySelector('#tw-badge');
    badgeSlot.innerHTML = '';
    badgeSlot.appendChild(inspector.makeBadgeButton(res, prof.turnMode === 'rindler' ? 'Finite-Accel Rindler Twin' : 'Twin Paradox Round Trip'));

    const metrics = twinControls.querySelector('#tw-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Earth Total', `${earthYr.toFixed(3)} yr`, `γ_out=${prof.gammaOut.toFixed(3)} · γ_in=${prof.gammaIn.toFixed(3)}`, '', res),
      makeMetricCard('Ship Total (τ)', `${shipYr.toFixed(3)} yr`, `Age gap: ${(earthYr - shipYr).toFixed(3)} yr`, 'exact', res),
      makeMetricCard('Now-Slice Jump', `+${jumpYr.toFixed(2)} yr`, prof.turnMode === 'rindler' ? `Smooth ${prof.turnAccelG}g bend` : 'At turnaround ((β_out+β_in)D)', 'gr', res),
      makeMetricCard('Earth Ping Rate', `${twinProgress <= 0.5 ? dopRec.toFixed(3) : dopApp.toFixed(3)}x`, twinProgress <= 0.5 ? 'Outbound redshift' : 'Inbound blueshift', 'sr', engine.sr.relativisticDoppler(twinProgress <= 0.5 ? -prof.betaOut : prof.betaIn)),
    );
    twinControls.querySelector('#tw-callout').innerHTML = prof.turnMode === 'rindler'
      ? `<strong>Smooth Rindler Turnaround:</strong> Finite acceleration (<span class="mono">${twinTurnAccelG.toFixed(1)} g</span>) curves the turnaround cleanly; Earth pings sum identically to <strong>${earthYr.toFixed(2)} yr</strong> and the age deficit persists even in the high-<span class="mono">g</span> Triplets frame-switch limit.`
      : `<strong>No Paradox:</strong> Switching inertial frames at <span class="mono">x = ${twinDistLy.toFixed(1)} ly</span> rotates Earth&rsquo;s simultaneity slice by <strong>+${jumpYr.toFixed(2)} yr</strong> (not acceleration alone — Triplets passing a baton match this exact proper-time gap).`;
    lastTwinSnap = {
      distLy: twinDistLy,
      betaOut: prof.betaOut,
      betaIn: prof.betaIn,
      earthYr,
      shipYr,
      ageDiffYr: earthYr - shipYr,
      turnMode: prof.turnMode,
      jumpYr,
    };
    if (activeSub === 'twin') syncTvAdaptive();
  }

  // --- Sub-tab 3: Shapiro Mars Conjunction & Moon Ping ---
  pingControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Light-Time Ping &amp; Shapiro Delay</h2>
        <span id="tp-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Mars Conjunction:</strong> drag angle toward <strong>175&deg;&ndash;179.5&deg;</strong> to pass the signal near the Sun for extra GR Shapiro delay (or blackout behind the Sun).</li>
        <li><strong>Moon / Solar Radio Lag:</strong> send a genuine <strong>2.56 s</strong> Moon echo or inspect command-to-reply wait times from Mars out to Voyager-scale distances (<span class="mono">165 AU</span>).</li>
      </ul>
      <div class="pill-row">
        <button type="button" class="pill-btn active active-exact" id="tp-mode-mars">Mars Conjunction (Shapiro)</button>
        <button type="button" class="pill-btn" id="tp-mode-moon">Moon Real-Time Ping (2.56 s)</button>
        <button type="button" class="pill-btn" id="tp-mode-ladder">Solar Radio Lag (DSN)</button>
        <button type="button" class="btn btn-sm btn-primary" id="tp-send-ping">Send Ping</button>
      </div>
      <div class="field" id="tp-phase-wrap" style="margin-top:10px;">
        <label for="tp-phase">Earth–Sun–Mars Angle: <span id="tp-phase-lbl" class="mono">175.0°</span></label>
        <input id="tp-phase" type="range" min="0" max="1795" step="5" value="1750" />
      </div>
      <div class="field" id="tp-ladder-wrap" style="display:none;margin-top:10px;">
        <label for="tp-ladder-target">Spacecraft / Planet Target (&ldquo;Wait for the Ping&rdquo;)</label>
        <select id="tp-ladder-target"></select>
      </div>
      <div class="metric-grid" id="tp-metrics" style="margin-top:10px;"></div>
      <div class="callout" id="tp-callout" style="margin-top:10px;"></div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-sr" id="tp-export-card">Export 1080×1920 Card</button>
      </div>
    </div>
  `;
  const tpPhase = pingControls.querySelector('#tp-phase');
  const tpPhaseWrap = pingControls.querySelector('#tp-phase-wrap');
  const tpLadderWrap = pingControls.querySelector('#tp-ladder-wrap');
  const tpLadderSel = pingControls.querySelector('#tp-ladder-target');
  const AU_M = engine.constants.AU.value;
  const RADIO_TARGETS = [
    ...engine.cosmicBodies.destinations.slice(0, 6),
    { id: 'voyager-scale', name: 'Voyager 1 DSN Scale (~165 AU)', distance_m: 165 * AU_M, source: 'NASA DSN Deep-Space Nominal Scale' },
  ];
  tpLadderSel.innerHTML = RADIO_TARGETS.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
  tpLadderSel.value = ladderTargetId;
  tpLadderSel.addEventListener('change', () => { ladderTargetId = tpLadderSel.value; renderPing(); });

  pingControls.querySelector('#tp-mode-mars').addEventListener('click', () => { pingMode = 'mars'; renderPing(); });
  pingControls.querySelector('#tp-mode-moon').addEventListener('click', () => { pingMode = 'moon'; renderPing(); });
  pingControls.querySelector('#tp-mode-ladder').addEventListener('click', () => { pingMode = 'ladder'; renderPing(); });
  tpPhase.addEventListener('input', () => { marsPhaseDeg = Number(tpPhase.value) / 10; tvScheduler.schedule({ sub: 'ping' }); });
  pingControls.querySelector('#tp-send-ping').addEventListener('click', () => {
    if (pingMode === 'moon') {
      toast('Real-time light ping sent (2.56 s round trip)...');
      solarRenderer.triggerPing(2564, () => toast('Moon echo received! (2.564 s real time)'));
    } else if (pingMode === 'ladder') {
      const target = RADIO_TARGETS.find((t) => t.id === ladderTargetId) ?? RADIO_TARGETS[0];
      const rt = engine.journeys.lightTravelTime(target.distance_m).value * 2;
      toast(`Sending DSN ping (${engine.units.formatDuration(rt)} real round trip)...`);
      solarRenderer.triggerPing(target.id === 'moon' ? 2564 : 2200, () => toast(`${target.name.split(' (')[0]} echo returned!`));
    } else {
      toast('Sending slowed Mars radar pulse...');
      solarRenderer.triggerPing(1800, () => toast('Mars echo returned!'));
    }
  });
  pingControls.querySelector('#tp-export-card').addEventListener('click', async () => {
    try {
      const target = RADIO_TARGETS.find((t) => t.id === ladderTargetId) ?? RADIO_TARGETS[0];
      const spec = buildTransitPingCardSpec({ pingMode, marsPhaseDeg, target, engine });
      const info = await exportVerticalCardPng({
        ...spec,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') toast(`Exported ${info.width}×${info.height} PNG`);
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    }
  });

  function renderPing() {
    pingControls.querySelector('#tp-mode-mars').className = `pill-btn ${pingMode === 'mars' ? 'active active-exact' : ''}`;
    pingControls.querySelector('#tp-mode-moon').className = `pill-btn ${pingMode === 'moon' ? 'active active-exact' : ''}`;
    pingControls.querySelector('#tp-mode-ladder').className = `pill-btn ${pingMode === 'ladder' ? 'active active-sr' : ''}`;
    tpPhaseWrap.style.display = pingMode === 'mars' ? 'flex' : 'none';
    tpLadderWrap.style.display = pingMode === 'ladder' ? 'flex' : 'none';

    const badgeSlot = pingControls.querySelector('#tp-badge');
    badgeSlot.innerHTML = '';
    const metrics = pingControls.querySelector('#tp-metrics');
    metrics.innerHTML = '';

    if (pingMode === 'ladder') {
      const target = RADIO_TARGETS.find((t) => t.id === ladderTargetId) ?? RADIO_TARGETS[0];
      const lt = engine.journeys.lightTravelTime(target.distance_m);
      const oneWayStr = engine.units.formatDuration(lt.value);
      const rtStr = engine.units.formatDuration(lt.value * 2);
      const distStr = engine.units.formatDistance(target.distance_m, { auM: AU_M, lyM: engine.constants.ly.value });
      solarRenderer.setState({
        mode: 'ladder',
        targetName: target.name,
        targetDistLabel: distStr,
        roundTripLabel: `${rtStr} Round-Trip Echo`,
        blackout: false,
      });
      badgeSlot.appendChild(inspector.makeBadgeButton(lt, `Radio Lag to ${target.name}`));
      metrics.append(
        makeMetricCard('Target Distance', distStr, target.source, '', lt),
        makeMetricCard('1-Way Command Lag', oneWayStr, 'Signal arrives at c', 'exact', lt),
        makeMetricCard('Round-Trip Wait', rtStr, target.id === 'moon' ? 'Live 1:1 timing' : 'Autonomous onboard AI/nav needed!', 'sr', lt),
      );
      pingControls.querySelector('#tp-callout').innerHTML = `<strong>Causality &amp; Mission Control:</strong> Sending a question to <span class="mono">${escapeHtml(target.name)}</span> and waiting for telemetry takes <strong>${escapeHtml(rtStr)}</strong> — zero workaround exists at any energy budget.`;
      lastPingSnap = { pingMode: 'ladder', label: target.name, lightRt_s: lt.value * 2, shapiroUs: 0 };
      if (activeSub === 'ping') syncTvAdaptive();
      return;
    }

    if (pingMode === 'moon') {
      const moonDist = 384400000;
      const lt = engine.journeys.lightTravelTime(moonDist);
      solarRenderer.setState({ mode: 'moon', blackout: false });
      badgeSlot.appendChild(inspector.makeBadgeButton(lt, 'Earth-Moon Light Travel Time'));
      metrics.append(
        makeMetricCard('One-Way Light', `${lt.value.toFixed(3)} s`, '384,400 km mean distance', 'exact', lt),
        makeMetricCard('Round-Trip Ping', `${(lt.value * 2).toFixed(3)} s`, 'Press Send Ping to feel real lag!', 'sr', lt),
      );
      pingControls.querySelector('#tp-callout').innerHTML = `<strong>1:1 Real Time:</strong> Clicking <em>Send Ping</em> animates the actual <strong>2.56-second</strong> radio delay Apollo astronauts lived with.`;
      lastPingSnap = { pingMode: 'moon', label: 'Moon Real-Time', lightRt_s: lt.value * 2, shapiroUs: 0 };
      if (activeSub === 'ping') syncTvAdaptive();
      return;
    }

    const marsRes = engine.gr.marsConjunctionState({ phaseDeg: marsPhaseDeg });
    const mars = marsRes.value;
    const lightRes = engine.journeys.lightTravelTime(mars.dist_m);

    solarRenderer.setState({ mode: 'mars', phaseDeg: marsPhaseDeg, blackout: mars.blackout });
    pingControls.querySelector('#tp-phase-lbl').textContent = `${marsPhaseDeg.toFixed(1)}°`;

    let shapiroText = 'N/A (same side)';
    let shapiroSub = 'Sun is not between Earth & Mars';
    let shapiroRes = lightRes;
    if (mars.shapiroRoundTrip_s !== null) {
      shapiroRes = marsRes;
      shapiroText = `+${(mars.shapiroRoundTrip_s * 1e6).toFixed(1)} us`;
      shapiroSub = `Round-trip delay (b = ${mars.bOverRsun.toFixed(2)} R_sun)`;
    } else if (mars.blackout) {
      shapiroText = 'BLACKOUT';
      shapiroSub = `Ray hits Sun (b = ${mars.bOverRsun.toFixed(2)} R_sun)`;
    }

    badgeSlot.appendChild(inspector.makeBadgeButton(shapiroRes, 'Shapiro Solar Conjunction Delay'));
    metrics.append(
      makeMetricCard('Earth–Mars Dist', `${mars.dist_AU.toFixed(3)} AU`, `b = ${mars.bOverRsun.toFixed(2)} R_sun`, '', lightRes),
      makeMetricCard('1-Way Light Time', `${(mars.lightOneWay_s / 60).toFixed(2)} min`, `RT: ${(mars.lightRoundTrip_s / 60).toFixed(2)} min`, 'exact', lightRes),
      makeMetricCard('Shapiro GR Delay', shapiroText, shapiroSub, mars.blackout ? 'warn' : mars.passesSolarSide ? 'gr' : '', shapiroRes),
    );
    pingControls.querySelector('#tp-callout').innerHTML = mars.blackout
      ? `<strong>Solar Conjunction Blackout:</strong> Radio signal intersects the solar limb — real Mars rovers pause commands during blackout!`
      : `<strong>Simplified Circular Plane:</strong> Drag toward <span class="mono">179°</span> to watch gravity near the Sun add <strong>~215–240 µs</strong> of extra round-trip travel time (measured by Viking &amp; Cassini).`;
    lastPingSnap = {
      pingMode: 'mars',
      label: `Mars ${marsPhaseDeg.toFixed(1)}°`,
      lightRt_s: mars.lightRoundTrip_s,
      shapiroUs: mars.shapiroRoundTrip_s ? mars.shapiroRoundTrip_s * 1e6 : 0,
      distAu: mars.dist_AU,
    };
    if (activeSub === 'ping') syncTvAdaptive();
  }

  // --- Sub-tab 4: Saved Runs (IndexedDB) ---
  async function renderSaved() {
    if (isDestroyed) return;
    const rows = runsStore && typeof runsStore.list === 'function' ? await runsStore.list() : [];
    if (isDestroyed) return;
    savedEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Saved Experiment Runs (${rows.length})</h2>
          <div class="btn-row">
            <span class="mono muted-note">Store: ${escapeHtml(runsStore?.backend || 'unavailable')}</span>
            <button type="button" class="rm-help-q" data-help="transit.saved.runs" data-help-scope="group" aria-label="Help: Offline Saved Mission Snapshots" title="Help: Offline Saved Mission Snapshots">?</button>
          </div>
        </div>
        <ul class="guide-points">
          <li><strong>Offline storage:</strong> runs save locally in IndexedDB inside your browser/APK (no cloud account). Tap <strong>Load</strong> to restore a mission in <em>Voyages</em>, or back up via <em>Export</em> / <em>Copy JSON</em> / <em>Import</em>.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:10px;">
          <button type="button" class="btn btn-sm" id="ts-export">Export Runs JSON</button>
          <button type="button" class="btn btn-sm" id="ts-copy-json">Preview / Copy JSON</button>
          <button type="button" class="btn btn-sm" id="ts-import">Import Runs JSON</button>
        </div>
        <input id="ts-import-file" type="file" accept="application/json,.json" style="display:none;" />
        <div class="list-stack" id="ts-list"></div>
      </div>
    `;
    const listEl = savedEl.querySelector('#ts-list');
    if (rows.length === 0) {
      listEl.innerHTML = `<p class="muted-note">No saved runs yet. Save a mission snapshot from the <strong>Voyages</strong> tab!</p>`;
    } else {
      for (const r of rows) {
        const card = document.createElement('div');
        card.className = 'bench-row';
        card.innerHTML = `
          <div class="bench-top">
            <span class="bench-title">${escapeHtml(r.title)}</span>
            <span class="badge-btn badge-${escapeHtml(r.tier)}" style="pointer-events:none;">${escapeHtml(engine.accuracy.ACCURACY_TIER_META[r.tier]?.label ?? r.tier)}</span>
          </div>
          <div class="muted-note mono">${escapeHtml(r.summary)}</div>
          <div class="btn-row" style="margin-top:6px;">
            <button type="button" class="btn btn-sm btn-sr" data-load="${escapeHtml(r.id)}">Load</button>
            <button type="button" class="btn btn-sm btn-danger" data-del="${escapeHtml(r.id)}">Delete</button>
          </div>
        `;
        card.querySelector('[data-load]').addEventListener('click', () => {
          if (r.context?.destId === 'obs-bridge' && r.context?.customBridgeDest?.distance_m > 0) {
            customBridgeDest = { ...r.context.customBridgeDest };
            let opt = tvDestSel.querySelector('option[value="obs-bridge"]');
            if (!opt) {
              opt = document.createElement('option');
              opt.value = 'obs-bridge';
              tvDestSel.appendChild(opt);
            }
            opt.textContent = `★ ${customBridgeDest.name}`;
            selectedDestId = 'obs-bridge';
            tvDestSel.value = 'obs-bridge';
          } else if (r.context?.destId && engine.cosmicBodies.destinations.some((d) => d.id === r.context.destId)) {
            selectedDestId = r.context.destId;
            tvDestSel.value = selectedDestId;
          }
          if (typeof r.metrics?.accelG === 'number') {
            accelG = Math.max(0.01, Math.min(10, r.metrics.accelG));
            tvAccelInput.value = String(Math.round(accelG * 100));
          }
          if (typeof r.metrics?.customCruiseBeta === 'number' && Number.isFinite(r.metrics.customCruiseBeta)) {
            customCruiseBeta = Math.max(0.05, Math.min(0.999, r.metrics.customCruiseBeta));
            if (tvCruiseInput) tvCruiseInput.value = String(Math.round(customCruiseBeta * 1000));
          }
          if (typeof r.metrics?.mode === 'string') {
            const validModes = ['brach', 'three-phase', 'cruise-custom', 'cruise-50', 'cruise-80', 'cruise-95'];
            if (validModes.includes(r.metrics.mode)) {
              selectedTripMode = r.metrics.mode;
              tvTripSel.value = selectedTripMode;
            }
          }
          if (typeof r.metrics?.maxCruiseBeta === 'number' && Number.isFinite(r.metrics.maxCruiseBeta)) {
            maxCruiseBeta = Math.max(0.05, Math.min(0.995, r.metrics.maxCruiseBeta));
            tvVmaxInput.value = String(Math.round(maxCruiseBeta * 1000));
          }
          if (typeof r.metrics?.driveId === 'string' && DRIVES.some((d) => d.id === r.metrics.driveId)) {
            selectedDriveId = r.metrics.driveId;
            tvDriveSel.value = selectedDriveId;
          }
          switchSub('voyages');
          toast(`Loaded "${r.title}"`);
        });
        card.querySelector('[data-del]').addEventListener('click', async () => {
          await runsStore.remove(r.id);
          toast('Deleted saved run');
          renderSaved();
        });
        listEl.appendChild(card);
      }
    }

    async function handleRunsExport(preferPreview = false) {
      const json = await runsStore.exportAllJson();
      const blob = new Blob([json], { type: 'application/json' });
      if (exportDialog) {
        const res = await exportDialog.exportFile({
          blob,
          filename: 'relativmap-saved-runs.json',
          mimeType: 'application/json',
          title: 'Saved Experiment Runs JSON',
          textContent: json,
          preferPreview,
        });
        if (res.method === 'download') toast('Exported saved runs JSON');
        else if (res.method === 'capacitor-share' || res.method === 'web-share') toast('Opened share sheet for runs JSON');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'relativmap-saved-runs.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast('Exported saved runs JSON');
    }
    savedEl.querySelector('#ts-export').addEventListener('click', () => handleRunsExport(false));
    savedEl.querySelector('#ts-copy-json').addEventListener('click', () => handleRunsExport(true));
    const impFile = savedEl.querySelector('#ts-import-file');
    savedEl.querySelector('#ts-import').addEventListener('click', () => impFile.click());
    impFile.addEventListener('change', async () => {
      const f = impFile.files?.[0];
      if (!f) return;
      try {
        const count = await runsStore.importAllJson(await f.text());
        toast(`Imported ${count} run(s)`);
        renderSaved();
      } catch (err) {
        toast(`Import failed: ${err.message}`);
      } finally {
        impFile.value = '';
      }
    });
  }

  function buildTvInsightPayload() {
    if (activeSub === 'twin' && lastTwinSnap) {
      const tw = lastTwinSnap;
      return {
        title: `Twin Paradox (${tw.turnMode === 'rindler' ? 'Smooth Rindler Turn' : 'Instant Frame Switch'})`,
        tier: 'EXACT_MODEL',
        equation: 'τ_trip = D(1/(β_out γ_out) + 1/(β_in γ_in)),  Δt_slice = (β_out + β_in) D / c',
        summary: `${tw.distLy.toFixed(1)} ly one-way at ${tw.betaOut.toFixed(2)}/${tw.betaIn.toFixed(2)}c: Earth ages ${tw.earthYr.toFixed(3)} yr vs Traveler ${tw.shipYr.toFixed(3)} yr.`,
        assumptions: 'Flat Minkowski spacetime ignoring stellar gravity wells.',
        uncertainty: 'Finite-Rindler turnaround clamps speed safely to pure brachistochrone limit when turning radius exceeds 2·D.',
        why: 'Why the traveling twin returns younger even though velocity looks mutual: changing inertial frames at turnaround rotates the plane of simultaneity forward across Earth by +(β_out+β_in)D!',
        metrics: [
          { label: 'Earth Total', value: tw.earthYr.toFixed(3), unit: 'yr' },
          { label: 'Ship Proper τ', value: tw.shipYr.toFixed(3), unit: 'yr' },
          { label: 'Now-Slice Jump', value: tw.jumpYr.toFixed(2), unit: 'yr' },
        ],
      };
    }
    if (activeSub === 'ping' && lastPingSnap) {
      const pg = lastPingSnap;
      return {
        title: `Light-Time Ping (${pg.label})`,
        tier: 'WEAK_FIELD_APPROX',
        equation: 'Δt_Shapiro ≈ (4GM_☉/c³) · ln(4 r_E r_M / b²)  [weak-field PPN γ = 1]',
        summary: pg.pingMode === 'mars'
          ? `Round-trip vacuum signal ${engine.units.formatDuration(pg.lightRt_s)} + Solar GR Shapiro delay ${pg.shapiroUs.toFixed(1)} µs.`
          : `Finite vacuum speed c enforces ${engine.units.formatDuration(pg.lightRt_s)} round-trip lag with zero shortcut.`,
        assumptions: 'Coplanar circular planetary orbits; solar limb blackout triggers for impact parameter b ≤ R_☉.',
        uncertainty: 'Circular orbit approx omits ~10% Mars orbital eccentricity (compare against elliptical Timeflow handoff).',
        why: 'Why Mars signals slow near solar conjunction: photons grazing the Sun travel deeper through curved static gravitational potential, stretching coordinate travel time beyond Euclid’s path!',
        metrics: [
          { label: 'Round-Trip Light', value: engine.units.formatDuration(pg.lightRt_s), unit: '' },
          { label: 'Shapiro GR Delay', value: pg.shapiroUs.toFixed(1), unit: 'µs' },
          { label: 'Earth–Target', value: (pg.distAu || 0).toFixed(3), unit: 'AU' },
        ],
      };
    }
    if (activeSub === 'saved') return null;
    if (!lastVoyageSnap) return null;
    const v = lastVoyageSnap;
    return {
      title: `Relativistic Voyage → ${v.destName}`,
      tier: 'HYPOTHETICAL',
      equation: 'τ_flip = (2c/a)·arcosh(1 + aD/(2c²)),  M₀/M_f = exp(Δη / β_exhaust)  [Ackeret]',
      summary: `Earth time ${v.coordYr.toFixed(2)} yr vs Ship τ=${v.properYr.toFixed(2)} yr (peak ${v.peakBeta.toFixed(4)}c, γ=${v.peakGamma.toFixed(2)}), mass ratio ${v.massRatioTxt}.`,
      assumptions: 'Flat Minkowski SR (valid below ~1 Mly; omits FLRW expansion & interstellar dust plasma shielding); ideal lossless reaction drive.',
      uncertainty: 'Time-compressed playback does NOT depict physical speed on screen — clocks read exact analytical Rindler integrations.',
      why: `For ${v.destName} (${v.mode}), accelerating continuously builds rapidity Δη so Ship τ (${v.properYr.toFixed(2)} yr) trails Earth (${v.coordYr.toFixed(2)} yr) while fuel ratio grows exponentially as exp(Δη/β_e).`,
      metrics: [
        { label: 'Earth Time', value: v.coordYr.toFixed(2), unit: 'yr' },
        { label: 'Ship Cabin τ', value: v.properYr.toFixed(2), unit: 'yr' },
        { label: 'Peak γ', value: v.peakGamma.toFixed(2), unit: '' },
      ],
    };
  }

  function syncTvAdaptive() {
    if (isDestroyed) return;
    if (activeSub === 'voyages' && lastVoyageSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(lastVoyageSnap.destName.split(' (')[0])}</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">Earth ${lastVoyageSnap.coordYr.toFixed(2)} yr</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">Ship ${lastVoyageSnap.properYr.toFixed(2)} yr</span>`,
      );
    } else if (activeSub === 'twin' && lastTwinSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">TWIN ${lastTwinSnap.distLy.toFixed(1)} ly</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">ΔAge ${(lastTwinSnap.ageDiffYr).toFixed(2)} yr</span>`,
      );
    } else if (activeSub === 'ping' && lastPingSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(lastPingSnap.label)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-gr);">Shapiro +${lastPingSnap.shapiroUs.toFixed(1)} µs</span>`,
      );
    } else if (activeSub === 'saved') {
      adaptive.setSummaryHtml('<span class="overlay-chip">OFFLINE SAVED RUNS</span>');
    }
    const ins = buildTvInsightPayload();
    if (ins) {
      explainRev += 1;
      adaptive.setInsight(ins);
    }
  }

  const tvScheduler = createParameterScheduler({
    debounceMs: isRealBrowser ? 45 : 0,
    ...(isRealBrowser ? {} : { scheduleFrame: null, cancelFrame: null }),
    onVisualUpdate() {
      if (isDestroyed || typeof document === 'undefined') return;
      if (activeSub === 'twin') {
        twinControls.querySelector('#tw-dist-lbl').textContent = `${twinDistLy.toFixed(1)} ly`;
        twinControls.querySelector('#tw-beta-lbl').textContent = `${twinBeta.toFixed(3)}c`;
      } else if (activeSub === 'ping') {
        pingControls.querySelector('#tp-phase-lbl').textContent = `${marsPhaseDeg.toFixed(1)}°`;
      } else if (activeSub === 'voyages') {
        voyagesEl.querySelector('#tv-accel-lbl').textContent = `${accelG.toFixed(2)} g`;
      }
    },
    onCompute(opts = {}) {
      if (isDestroyed || typeof document === 'undefined') return;
      const target = opts.sub || activeSub;
      if (target === 'twin') renderTwin();
      else if (target === 'ping') renderPing();
      else renderVoyages();
    },
  });

  const adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'transit',
    title: 'Transit',
    challengeEngine: createWorkspaceChallengeEngine(engine, 'transit'),
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: subtabsRow,
    bannerEl: container.querySelector('#tv-handoff-banner'),
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager: tvLayerManager,
    experimentManager: tvExperimentManager,
    toolbarGuideText: '<strong>Transit Viewport Tools:</strong> Switch <em>Layers</em> (<em>Dual-Frame Track</em> vs <em>β & γ Profile</em>, Earth <em>t</em> vs Ship <em>τ</em>, Rindler curve), inspect Ackeret/Shapiro <em>Insight</em>, compare trips in <em>Compare A↔B</em>, or load <em>Presets</em>.',
    controlsGuideText: '<strong>Spaceflight Experiment Controls:</strong> Tune acceleration, drive exhaust, twin turnaround, or solar conjunction below while the diagram stays pinned.',
    onResetView() {
      stopVoyageAnim();
      stopTwinAnim();
      solarRenderer.stopPing();
      voyageProgress = 0;
      accelG = 1.0;
      selectedTripMode = 'brach';
      selectedDestId = 'proxima-centauri';
      tvDestSel.value = selectedDestId;
      tvTripSel.value = selectedTripMode;
      tvAccelInput.value = '100';
      switchSub('voyages');
      toast?.('Reset Transit to 1g Proxima Flip-and-Burn');
    },
    onCaptureScenario() {
      if (activeSub === 'twin' && lastTwinSnap) {
        return {
          label: `Twin ${lastTwinSnap.distLy.toFixed(1)} ly (${lastTwinSnap.betaOut.toFixed(2)}/${lastTwinSnap.betaIn.toFixed(2)}c)`,
          summary: `Earth ${lastTwinSnap.earthYr.toFixed(2)} yr vs Ship ${lastTwinSnap.shipYr.toFixed(2)} yr`,
          params: { sub: 'twin', distLy: twinDistLy, betaOut: lastTwinSnap.betaOut, betaIn: lastTwinSnap.betaIn, turnMode: twinTurnMode },
          metrics: [
            { key: 'earthYr', label: 'Earth Time', unit: 'yr', value: lastTwinSnap.earthYr },
            { key: 'shipYr', label: 'Ship Time τ', unit: 'yr', value: lastTwinSnap.shipYr },
            { key: 'ageDiffYr', label: 'Age Difference', unit: 'yr', value: lastTwinSnap.ageDiffYr },
          ],
        };
      }
      if (!lastVoyageSnap) return null;
      const v = lastVoyageSnap;
      return {
        label: `${v.destName.split(' (')[0]} (${v.mode}, ${accelG.toFixed(1)}g)`,
        summary: `Earth ${v.coordYr.toFixed(2)} yr · Ship ${v.properYr.toFixed(2)} yr`,
        params: { sub: 'voyages', destId: selectedDestId, tripMode: selectedTripMode, accelG, driveId: selectedDriveId },
        metrics: [
          { key: 'coordYr', label: 'Earth Time', unit: 'yr', value: v.coordYr },
          { key: 'properYr', label: 'Ship Cabin τ', unit: 'yr', value: v.properYr },
          { key: 'peakGamma', label: 'Peak Lorentz γ', unit: '', value: v.peakGamma },
          { key: 'logMassRatio', label: 'log10(M0/Mf)', unit: '', value: v.log10MassRatio },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      if (p.sub === 'twin') {
        twinDistLy = p.distLy ?? 4.0;
        twinBeta = p.betaOut ?? 0.8;
        twinBetaIn = p.betaIn ?? 0.6;
        twinSymmetric = p.symmetric ?? false;
        twinTurnMode = p.turnMode ?? 'rindler';
        twinTurnAccelG = p.turnAccelG ?? 10;
        twDist.value = String(twinDistLy);
        twBeta.value = String(Math.round(twinBeta * 1000));
        if (twBetaIn) twBetaIn.value = String(Math.round(twinBetaIn * 1000));
        if (twSymChk) twSymChk.checked = twinSymmetric;
        if (twTurnAccel) twTurnAccel.value = String(Math.round(twinTurnAccelG * 10));
        setTvLayerSafe('twin-rindler', twinTurnMode === 'rindler');
        switchSub('twin');
      } else if (p.sub === 'ping') {
        pingMode = p.pingMode ?? 'mars';
        if (typeof p.marsPhaseDeg === 'number') {
          marsPhaseDeg = p.marsPhaseDeg;
          tpPhase.value = String(Math.round(marsPhaseDeg * 10));
        }
        switchSub('ping');
      } else {
        if (p.destId) { selectedDestId = p.destId; tvDestSel.value = p.destId; }
        if (p.tripMode) { selectedTripMode = p.tripMode; tvTripSel.value = p.tripMode; }
        if (typeof p.accelG === 'number') { accelG = p.accelG; tvAccelInput.value = String(Math.round(accelG * 100)); }
        if (typeof p.cruiseBeta === 'number') { customCruiseBeta = p.cruiseBeta; if (tvCruiseInput) tvCruiseInput.value = String(Math.round(p.cruiseBeta * 1000)); }
        if (p.driveId) { selectedDriveId = p.driveId; tvDriveSel.value = p.driveId; }
        switchSub('voyages');
      }
      toast?.(`Loaded ${item.label || 'preset'}`);
    },
    onViewportResize() {
      if (isDestroyed) return;
      if (activeSub === 'voyages') voyageRenderer.resize();
      else if (activeSub === 'twin') minkowskiRenderer.resize();
      else if (activeSub === 'ping') solarRenderer.resize();
    },
  });

  const unsubTvLayers = tvLayerManager.subscribe(() => {
    if (syncingTvLayers || isDestroyed) return;
    voyageViewMode = tvLayerManager.isActive('voyage-profile')
      ? 'profile'
      : tvLayerManager.isActive('voyage-corridor')
        ? 'corridor'
        : 'track';
    voyageAxis = tvLayerManager.isActive('axis-proper') ? 'proper' : 'coord';
    twinTurnMode = tvLayerManager.isActive('twin-rindler') ? 'rindler' : 'instant';
    voyagesEl.querySelectorAll('#tv-viz-pills [data-tviz]').forEach((b) => {
      b.className = `pill-btn ${b.dataset.tviz === voyageViewMode ? 'active active-exact' : ''}`;
    });
    const resetBtn = voyagesEl.querySelector('#tv-corridor-reset');
    if (resetBtn) resetBtn.style.display = voyageViewMode === 'corridor' ? 'inline-flex' : 'none';
    stageVoyages?.classList?.toggle('pan-y-stage', voyageViewMode !== 'corridor');
    voyagesEl.querySelectorAll('#tv-viz-pills [data-tvaxis]').forEach((b) => {
      b.className = `pill-btn ${b.dataset.tvaxis === voyageAxis ? 'active active-sr' : ''}`;
    });
    if (activeSub === 'voyages') renderVoyages();
    else if (activeSub === 'twin') renderTwin();
  });

  function switchSub(name) {
    if (!TRANSIT_SUBTABS.includes(name)) return;
    activeSub = name;
    if (name !== 'voyages') stopVoyageAnim();
    if (name !== 'twin') stopTwinAnim();
    if (name !== 'ping') solarRenderer.stopPing();
    container.querySelectorAll('[data-tsub]').forEach((b) => b.classList.toggle('active', b.dataset.tsub === name));
    if (stageVoyages) stageVoyages.style.display = name === 'voyages' ? 'block' : 'none';
    if (stageTwin) stageTwin.style.display = name === 'twin' ? 'block' : 'none';
    if (stagePing) stagePing.style.display = name === 'ping' ? 'block' : 'none';
    adaptive.setDockVisible(name !== 'saved');
    voyagesEl.style.display = name === 'voyages' ? 'flex' : 'none';
    twinPanel.style.display = name === 'twin' ? 'flex' : 'none';
    pingPanel.style.display = name === 'ping' ? 'flex' : 'none';
    savedEl.style.display = name === 'saved' ? 'flex' : 'none';
    if (name === 'voyages') {
      stageVoyages?.classList?.toggle('pan-y-stage', voyageViewMode !== 'corridor');
      voyageRenderer.resize();
      renderVoyages();
    }
    else if (name === 'twin') { minkowskiRenderer.resize(); renderTwin(); }
    else if (name === 'ping') { solarRenderer.resize(); renderPing(); }
    else { syncTvAdaptive(); renderSaved(); }
  }

  function showHandoffBanner(norm) {
    if (!handoffBanner || !norm) return;
    bannerTitle.textContent = norm.contextLabel || `From ${norm.sourceWorkspace}`;
    bannerBody.textContent = norm.caveatNote || '';
    handoffBanner.style.display = 'flex';
  }

  function setCustomBridgeDest(label, distance_m, sourceNote) {
    const isCosmicScale = distance_m >= 1e15;
    customBridgeDest = {
      id: 'obs-bridge',
      name: label,
      distance_m,
      source: sourceNote || (isCosmicScale ? 'Observatory catalog' : 'TIMEFLOW Ephemeris'),
      category: isCosmicScale ? 'observatory' : 'timeflow',
      note: isCosmicScale
        ? 'Direct interstellar transfer distance bridged from RelativMap Observatory catalog.'
        : 'Direct Solar System or cislunar light path bridged from RelativMap TIMEFLOW.',
    };
    let opt = tvDestSel.querySelector('option[value="obs-bridge"]');
    if (!opt) {
      opt = document.createElement('option');
      opt.value = 'obs-bridge';
      tvDestSel.appendChild(opt);
    }
    opt.textContent = `★ ${label}`;
    selectedDestId = 'obs-bridge';
    tvDestSel.value = 'obs-bridge';
  }

  function applyTransitIntent(rawIntent) {
    let norm;
    try {
      norm = normalizeTransitHandoff(rawIntent);
    } catch {
      return;
    }
    if (!norm || norm.seq === lastIntentSeq) return;
    lastIntentSeq = norm.seq;
    showHandoffBanner(norm);
    if (norm.targetSub === 'ping' && Number.isFinite(norm.marsPhaseDeg)) {
      pingMode = 'mars';
      marsPhaseDeg = norm.marsPhaseDeg;
      tpPhase.value = String(Math.round(marsPhaseDeg * 10));
      switchSub('ping');
      return;
    }
    if (norm.targetSub === 'twin' && Number.isFinite(norm.rapidity)) {
      const incomingBeta = Math.tanh(Math.min(15, Math.abs(norm.rapidity)));
      twinBeta = Math.max(0.1, Math.min(0.99, incomingBeta));
      twBeta.value = String(Math.round(twinBeta * 1000));
      switchSub('twin');
      return;
    }
    if (norm.destLabel && Number.isFinite(norm.distance_m) && norm.distance_m > 0) {
      setCustomBridgeDest(norm.destLabel, norm.distance_m, norm.provenance);
    }
    if (norm.pingMode) pingMode = norm.pingMode;
    switchSub(norm.targetSub);
  }

  container.querySelector('#tv-banner-dismiss')?.addEventListener('click', () => {
    if (handoffBanner) handoffBanner.style.display = 'none';
  });

  container.querySelectorAll('[data-tsub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.tsub));
  });

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      stopVoyageAnim();
      stopTwinAnim();
      solarRenderer.stopPing();
    }
  };
  const onPageHide = () => {
    stopVoyageAnim();
    stopTwinAnim();
    solarRenderer.stopPing();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);

  const unsubBus = engine.bus.subscribe((snap, patch) => {
    if ('transitIntent' in patch && snap.transitIntent) {
      applyTransitIntent(snap.transitIntent);
      return;
    }
    // Check Mars Shapiro BEFORE destLabel to eliminate double switchSub & spurious obs-bridge pollution!
    if ('tfMarsPhaseDeg' in patch && Number.isFinite(snap.tfMarsPhaseDeg)) {
      pingMode = 'mars';
      marsPhaseDeg = snap.tfMarsPhaseDeg;
      tpPhase.value = String(Math.round(marsPhaseDeg * 10));
      switchSub('ping');
      return;
    }
    const bridgedPath =
      'destLabel' in patch &&
      'distance_m' in patch &&
      (patch.activeWorkspace === 'transit' || snap.distance_m >= 1e12);
    if ((bridgedPath || (('destLabel' in patch || 'distance_m' in patch) && snap.distance_m >= 1e12)) && snap.destLabel && Number.isFinite(snap.distance_m) && snap.distance_m > 0) {
      setCustomBridgeDest(snap.destLabel, snap.distance_m, null);
      switchSub('voyages');
    }
    if (patch.activeWorkspace === 'transit' && 'rapidity' in patch && Number.isFinite(snap.rapidity) && snap.rapidity > 0) {
      const incomingBeta = Math.tanh(Math.min(15, Math.abs(snap.rapidity)));
      twinBeta = Math.max(0.1, Math.min(0.99, incomingBeta));
      twBeta.value = String(Math.round(twinBeta * 1000));
      switchSub('twin');
    }
  });

  function renderTransitChallenges() {
    const slot = voyagesEl.querySelector('#tv-challenges-list');
    if (!slot) return;
    const proxM = engine.cosmicBodies.destinations.find((d) => d.id === 'proxima-centauri').distance_m;
    const brProx = engine.journeys.brachistochroneJourney(proxM, engine.constants.g0.value).value;
    const rkChem = engine.journeys.relativisticRocketRatio(2 * brProx.peakRapidity, 4500).value;
    const twin4 = engine.journeys.twinParadoxRoundTrip(4 * engine.constants.ly.value, 0.8).value;
    const marsConj = engine.gr.marsConjunctionState({ phaseDeg: 179 }).value;

    const prompts = [
      {
        id: 'tv-ch-prox',
        q: 'On a 1 g Flip-and-Burn voyage to Proxima Centauri (4.2465 ly), how do Ship τ and Earth t compare?',
        options: ['Ship τ = 5.87 yr, Earth = 3.54 yr', `Ship τ = ${engine.units.sToYears(brProx.properTime_s).toFixed(2)} yr, Earth = ${engine.units.sToYears(brProx.coordTime_s).toFixed(2)} yr`, 'Both age equally'],
        answerIdx: 1,
        proof: `Ship cabin experiences τ=${engine.units.sToYears(brProx.properTime_s).toFixed(2)} yr vs Earth t=${engine.units.sToYears(brProx.coordTime_s).toFixed(2)} yr (peak β=${brProx.peakBeta.toFixed(3)}c, γ=${brProx.peakGamma.toFixed(2)}).`,
      },
      {
        id: 'tv-ch-chem',
        q: 'Can a chemical rocket (exhaust 4.5 km/s) fuel a 1 g relativistic flip-and-burn to Proxima Centauri?',
        options: ['Yes, with ~100:1 staging', `No — M0/Mf ≈ 10^${Math.round(rkChem.log10MassRatio).toLocaleString('en-US')}`, 'Only in empty space'],
        answerIdx: 1,
        proof: `By Ackeret's SR rocket equation exp(Δη/β_e), chemical exhaust requires mass ratio 10^${Math.round(rkChem.log10MassRatio).toLocaleString('en-US')}:1 — exceeding atoms in the observable universe.`,
      },
      {
        id: 'tv-ch-twin',
        q: 'In the Twin Paradox (4 ly at 0.80c), what explains the 4.0-year age gap?',
        options: ['Switching inertial frames rotates simultaneity (+2βD)', 'Time only slows near stars', 'Optical Doppler is symmetric'],
        answerIdx: 0,
        proof: `Earth sees ${engine.units.sToYears(twin4.earthTime_s).toFixed(1)} yr vs Ship τ=${engine.units.sToYears(twin4.travelerTime_s).toFixed(1)} yr: changing frames at turnaround jumps "Earth Now" by +6.40 yr (exact Minkowski worldline gap).`,
      },
      {
        id: 'tv-ch-mars',
        q: 'Near 179° Mars superior conjunction, how much extra GR Shapiro delay does the Sun add to the round-trip ping?',
        options: ['~2 seconds', `~${(marsConj.shapiroRoundTrip_s * 1e6).toFixed(0)} µs`, 'Zero delay in vacuum'],
        answerIdx: 1,
        proof: `Solar gravity stretches optical path near impact parameter b=${marsConj.bOverRsun.toFixed(2)} R☉ by +${(marsConj.shapiroRoundTrip_s * 1e6).toFixed(1)} µs atop the ${(marsConj.lightRoundTrip_s / 60).toFixed(1)} min vacuum echo.`,
      },
    ];

    slot.innerHTML = '';
    prompts.forEach((p) => {
      const box = document.createElement('div');
      box.className = 'callout';
      box.style.margin = '0';
      const title = document.createElement('div');
      title.innerHTML = `<strong>${escapeHtml(p.q)}</strong>`;
      const row = document.createElement('div');
      row.className = 'pill-row';
      row.style.marginTop = '6px';
      const out = document.createElement('div');
      out.className = 'muted-note';
      out.style.marginTop = '6px';
      out.style.display = 'none';
      p.options.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn';
        btn.dataset.tvch = `${p.id}-${i}`;
        btn.textContent = opt;
        btn.addEventListener('click', () => {
          const ok = i === p.answerIdx;
          out.style.display = 'block';
          out.innerHTML = `<strong style="color:${ok ? 'var(--color-exact)' : 'var(--color-warn)'};">${ok ? '✓ Correct:' : '✕ Not quite:'}</strong> ${escapeHtml(p.proof)}`;
        });
        row.appendChild(btn);
      });
      box.append(title, row, out);
      slot.appendChild(box);
    });
  }
  renderTransitChallenges();

  const bootSnap = engine.bus.getSnapshot();
  if (bootSnap.transitIntent) applyTransitIntent(bootSnap.transitIntent);
  else switchSub('voyages');

  return {
    setSubtab: (s) => switchSub(s),
    applyLearningAction: (action = {}) => {
      if (action.subtab) switchSub(action.subtab);
      if (typeof action.accelG === 'number') {
        accelG = Math.max(0.01, action.accelG);
        const inp = container.querySelector('#tv-accel');
        if (inp) {
          inp.value = String(Math.round(accelG * 100));
          inp.dispatchEvent(new Event('input'));
        }
      }
      if (action.pingMode === 'moon') container.querySelector('#tp-mode-moon')?.click();
      else if (action.pingMode === 'mars') container.querySelector('#tp-mode-mars')?.click();
    },
    getLearningState: () => ({
      subtab: activeSub,
      selectedDestId,
      selectedTripMode,
      accelG,
      lastVoyageSnap,
      lastTwinSnap,
      lastPingSnap,
    }),
    getExplainContext: () => {
      if (activeSub === 'saved') {
        return {
          workspaceId: 'transit',
          mode: 'saved',
          provenance: 'GENERAL_CONCEPT',
          revision: explainRev,
          timestampMs: Date.now(),
          missingReason: 'Saved tab stores offline mission snapshots rather than executing a live trajectory calculation.',
          insight: null,
        };
      }
      const snapOk =
        (activeSub === 'voyages' && Boolean(lastVoyageSnap)) ||
        (activeSub === 'twin' && Boolean(lastTwinSnap)) ||
        (activeSub === 'ping' && Boolean(lastPingSnap));
      if (!snapOk) return null;
      const ins = buildTvInsightPayload();
      if (!ins) return null;
      return {
        workspaceId: 'transit',
        mode: activeSub,
        revision: explainRev,
        timestampMs: Date.now(),
        insight: ins,
        inputsUsed:
          activeSub === 'voyages'
            ? `Destination=${lastVoyageSnap.destName} · Mode=${lastVoyageSnap.mode} · Accel=${accelG.toFixed(2)}g`
            : activeSub === 'twin'
              ? `D=${lastTwinSnap.distLy.toFixed(2)} ly · β=${lastTwinSnap.betaOut.toFixed(2)}/${lastTwinSnap.betaIn.toFixed(2)}c · ${lastTwinSnap.turnMode}`
              : `Mode=${lastPingSnap.pingMode} · ${lastPingSnap.label}`,
        formattedValue: ins.summary,
        unit: activeSub === 'ping' ? 's / µs' : 'yr',
        sourceRef: 'RelativMap core/physics/journeys.js (active Transit mission)',
        chartAxes:
          activeSub === 'twin'
            ? ['Horizontal: Spatial distance x (ly)', 'Vertical: Earth coordinate time ct (yr)']
            : activeSub === 'ping'
              ? ['Solar-system orbital geometry & signal ray path', 'Elapsed round-trip light time + Shapiro µs lag']
              : ['Horizontal: Trip distance / progress fraction', 'Vertical: Relativistic β(t), γ(t), and proper vs Earth clocks'],
        chartLegend: ['Blue = Earth inertial observer', 'Teal = Ship crew proper time τ'],
        chartHowToRead:
          activeSub === 'voyages'
            ? 'Change Destination, Trip Mode, or Acceleration g to update Earth time, Ship proper time, and fuel ratio together.'
            : activeSub === 'twin'
              ? 'Scrub past 50% turnaround to watch the tilted plane of simultaneity sweep across Earth’s worldline.'
              : 'Sweep Mars orbital phase toward 180° (Superior Conjunction) to peak solar Shapiro delay.',
        nextExperimentTip: 'Save your mission in Voyages and compare another drive or acceleration profile in Saved.',
      };
    },
    onShow() {
      switchSub(activeSub);
    },
    onHide() {
      stopVoyageAnim();
      stopTwinAnim();
      solarRenderer.stopPing();
    },
    destroy() {
      isDestroyed = true;
      stopVoyageAnim();
      stopTwinAnim();
      solarRenderer.stopPing();
      tvScheduler.destroy();
      unsubTvLayers?.();
      unsubBus();
      adaptive.destroy();
      minkCanvas?.removeEventListener('pointerdown', onMinkPointerDown);
      minkCanvas?.removeEventListener('pointermove', onMinkPointerMove);
      minkCanvas?.removeEventListener('pointerup', onMinkPointerUp);
      minkCanvas?.removeEventListener('pointercancel', onMinkPointerCancel);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      voyageRenderer.destroy();
      minkowskiRenderer.destroy();
      solarRenderer.destroy();
    },
    getEvalStats() {
      return { trajEvals, twinEvals };
    },
    onGazetteerChange() {},
  };
}
