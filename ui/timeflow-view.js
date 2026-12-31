/**
 * Workspace 7: RELATIVMAP: TIMEFLOW (Physics-Driven 3D Space & Time Machine).
 * Stages TF-3..TF-6:
 *  - Interactive 3D Space, Symplectic N-Body + 1PN GR, Web Worker, Ring Trails.
 *  - Events, Alignments, Resonances, Deep-Time Chaos, Causal Retarded Light-Time, Proper Time & IndexedDB v3 Packs/Bookmarks.
 */

import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { createVisualTierManager } from '../render/visual-engine.js';
import { createTextureManager, TEXTURE_CATALOG } from '../render/texture-manager.js';
import { TIMEFLOW_SCALE_MODES, ZOOM_LEVELS, computeObjectFramingInfo } from '../render/camera3d.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';
import { createTimeflowContextMenu } from './timeflow-context-menu.js';
import { createTimeflowInfoDialog } from './timeflow-info-dialog.js';
import { createTimeflowCompareDialog } from './timeflow-compare-dialog.js';
import { EXPLORER_FILTERS, filterCatalogBodies, renderExplorerStrip } from './timeflow-explorer.js';
import { createTimeflowDiscoveryController } from './timeflow-discovery-dialog.js';
import { createExplorationCamera } from '../render/exploration-camera.js';
import { createExplorationNavigation } from '../render/exploration-navigation.js';
import { createExplorationControls } from './exploration-controls.js';
import { createExplorationHud } from './exploration-hud.js';
import { createMoonSystemExplorer } from './moon-system-explorer.js';
import { buildGravityIntentFromTimeflow } from '../core/gravity-handoff.js';
import { buildVelocityIntentFromTimeflow } from '../core/velocity-handoff.js';
import { buildObservatoryIntentFromTimeflow } from '../core/observatory-handoff.js';
import { buildTransitIntentFromTimeflow } from '../core/transit-handoff.js';
import { buildAtlasIntentFromTimeflow } from '../core/atlas-handoff.js';
import {
  createLayerManager,
  createExperimentStateManager,
  VIEWPORT_MODES,
} from '../core/interaction-engine.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';

const SESSION_STORAGE_KEY = 'relativmap.timeflow.session.v1';
const GFX_STORAGE_KEY = 'relativmap.timeflow.gfx.v1';
const FAV_STORAGE_KEY = 'relativmap.timeflow.favourites.v1';

const SPEED_PILLS = [
  { id: '0x', label: '0x Pause', mult: 0 },
  { id: '1x', label: '1x Real', mult: 1 },
  { id: '60x', label: '60x', mult: 60 },
  { id: '1h', label: '1 hr/s', mult: 3600 },
  { id: '1d', label: '1 d/s', mult: 86400 },
  { id: '1wk', label: '1 wk/s', mult: 604800 },
  { id: '1mo', label: '1 mo/s', mult: 2629800 },
  { id: '1yr', label: '1 yr/s', mult: 31557600 },
  { id: '100yr', label: '100 yr/s', mult: 3155760000 },
  { id: '1myr', label: '1 Myr/s', mult: 3.15576e13 },
];

const QUICK_EPOCHS = [
  { id: 'j2000', label: 'J2000.0', jd: 2451545.0, body: 'earth', preset: 'solar-overview' },
  { id: 'conj-2020', label: '2020 Jup-Sat', jd: 2459205.263889, body: 'jupiter', ref: 'saturn', preset: 'outer-system' },
  { id: 'ecl-2024', label: '2024 Eclipse', jd: 2460409.261806, body: 'moon', ref: 'sun', preset: 'earth-moon' },
  { id: 'iss-tle', label: '2024 ISS LEO', jd: 2460402.0, body: 'iss', ref: 'earth', preset: 'focus-selected' },
  { id: 'apo-2029', label: '2029 Apophis', jd: 2462240.406944, body: 'apophis', ref: 'earth', preset: 'earth-moon' },
  { id: 'hal-1986', label: '1986 Halley', jd: 2446470.5, body: 'halley', ref: 'sun', preset: 'solar-overview' },
  { id: 'oum-2017', label: "2017 'Oumuamua", jd: 2458006.007, body: 'oumuamua', ref: 'sun', preset: 'solar-overview' },
  { id: 'voy-live', label: 'Voyager Now', liveNow: true, body: 'voyager-1', ref: 'sun', preset: 'outer-system' },
];

function createSafeStorage(adapter = null) {
  if (adapter && typeof adapter.get === 'function' && typeof adapter.set === 'function') {
    return adapter;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const k = '__relativmap_tf_probe__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return {
        get: (key) => window.localStorage.getItem(key),
        set: (key, val) => window.localStorage.setItem(key, val),
      };
    }
  } catch {
    // Private browsing or sandboxed mock context
  }
  return { get: () => null, set: () => {} };
}

export function mountTimeflowView(
  container,
  { engine, inspector, toast, runsStore = null, exportDialog = null, storageAdapter = null, clockOptions = null } = {},
) {
  const { time, ephemeris, nbody, trails, timeflowAnalysis, constants, accuracy, CLOCK_MODES, CLOCK_SYNC_STATUS } = engine;
  const auM = constants.AU.value;
  const safeStorage = createSafeStorage(storageAdapter);

  const readSavedSession = () => {
    try {
      const raw = safeStorage.get(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  const readGfxPrefs = () => {
    try {
      const raw = safeStorage.get(GFX_STORAGE_KEY);
      if (!raw) return { tier: GRAPHICS_TIERS.BALANCED, constellations: false, venusRadar: false, camSensitivity: 1.0 };
      const parsed = JSON.parse(raw);
      return {
        tier: Object.values(GRAPHICS_TIERS).includes(parsed?.tier) ? parsed.tier : GRAPHICS_TIERS.BALANCED,
        constellations: Boolean(parsed?.constellations),
        venusRadar: Boolean(parsed?.venusRadar),
        camSensitivity: Number.isFinite(parsed?.camSensitivity) ? Math.max(0.4, Math.min(2.2, parsed.camSensitivity)) : 1.0,
      };
    } catch {
      return { tier: GRAPHICS_TIERS.BALANCED, constellations: false, venusRadar: false, camSensitivity: 1.0 };
    }
  };
  const gfxPrefs = readGfxPrefs();
  const visualTierMgr = createVisualTierManager({ initialTier: gfxPrefs.tier });
  let gfxTier = visualTierMgr.get();
  let showConstellations = gfxPrefs.constellations;
  let venusRadar = gfxPrefs.venusRadar;
  let camSensitivity = gfxPrefs.camSensitivity;
  const persistGfxPrefs = () => {
    try {
      safeStorage.set(GFX_STORAGE_KEY, JSON.stringify({ tier: gfxTier, constellations: showConstellations, venusRadar, camSensitivity }));
    } catch {
      // Non-fatal quota error
    }
  };

  const readFavourites = () => {
    try {
      const raw = safeStorage.get(FAV_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  const favouriteIds = new Set(readFavourites());
  const persistFavourites = () => {
    try {
      safeStorage.set(FAV_STORAGE_KEY, JSON.stringify(Array.from(favouriteIds)));
    } catch {
      // Non-fatal quota error
    }
  };

  let simMode = 'ephemeris'; // 'ephemeris' | 'nbody' | 'sandbox'
  let nbodyPresetId = 'inner-solar-1pn';
  let integrator = 'yoshida4';
  let include1PN = true;
  let activeSim = null; // sync state when worker inactive or snapshot initialized
  let latestNBodyRes = null;
  let rogueCounter = 0;
  let activeAnalysisTab = 'events'; // 'events' | 'alignments' | 'resonances' | 'chaos' | 'relativity'
  let eventCategoryFilter = 'all';
  let chaosYearOffset = 0;
  let latestChaosProfile = null;
  let showRetarded = false;
  let latestRetardedOverlay = null;
  let savedBookmarks = [];
  let savedPacks = [];
  let lastStaticAnalysisKey = '';

  let selectedId = engine.bus.getSnapshot().tfBodyId || 'earth';
  let referenceId = engine.bus.getSnapshot().tfReferenceId || 'sun';
  let scaleMode = engine.bus.getSnapshot().tfScaleMode || 'enhanced';
  let frameOrigin = engine.bus.getSnapshot().tfFrameOrigin || 'helio';
  let activeFilter = 'all';
  let searchQuery = '';
  let showOrbits = true;
  let showTrails = true;
  let showLabels = true;
  let showRefBeam = true;
  let showApsisMarkers = true;
  let isolateOrbit = false;
  let showPredictedArc = true;
  let followSelected = false;
  let compactUi = false;
  let isFullscreen = false;
  let hasOpenedInSession = false;
  let latestPredictedPaths = null;
  let latestSnapshotValue = null;
  let predictedStepTick = 0;
  let camRafId = null;
  let expRafId = null;
  let lastExpPerfMs = null;
  let explorationCamera = null;
  let explorationNavigation = null;
  let explorationControls = null;
  let explorationHud = null;
  let moonExplorer = null;
  const drawerStates = { controls: true, telemetry: true, analysis: true };

  const trailBuffer = trails.createTrailBuffer(400);
  let worker = null;
  let workerReady = false;
  let workerBusy = false;
  let workerReqId = 0;
  let minExpectedWorkerReqId = 0;
  let simGeneration = 0;
  const searchBlobCache = new Map();
  let lastStepStats = { substepsUsed: 0, requestedDeltaSim_s: 0, actualAdvanced_s: 0, achievedRatio: 1, throttled: false };
  let lastWorkerStepThrottled = false;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const clock = engine.createLiveClock({ ...(clockOptions ?? {}) });
  const accumulator = clock.getAccumulator();
  const initialSessionInfo = clock.initializeForSession(readSavedSession());
  let pendingRestoreSession = initialSessionInfo.pendingRestorePrompt;
  let scrubAnchorJD = clock.getSnapshot().jdTdb;
  let rafId = null;
  let isVisible = false;
  let lastUiRefreshMs = 0;
  let lastLiveDrawPerfMs = -Infinity;
  const loopStats = { liveTargetFps: 30, liveThrottledFrames: 0, renderedFrames: 0 };
  let isDestroyed = false;
  let tfLayerManager = null;
  let unsubTfLayers = null;
  let adaptive = null;
  let syncingTfLayers = false;
  let lastTfAdaptiveSnap = null;
  let explainRev = 0;
  let lastTfSummaryKey = '';
  let lastTfInsightKey = '';

  function formatIsoStamp(isoStr, { includeSeconds = true, dateOnly = false } = {}) {
    const s = String(isoStr ?? '').replace('T', ' ').replace(/\.\d+Z?$/, '').replace(/Z$/, '');
    if (dateOnly) return s.replace(/\s+\d{2}:\d{2}(:\d{2})?$/, '');
    if (includeSeconds) return s;
    return s.replace(/:\d{2}$/, '');
  }

  function syncDateJumpInput(conv = null) {
    if (!dateJumpInputEl) return;
    const targetConv = conv ?? clock.getSnapshot().utcConversion;
    dateJumpInputEl.value = formatIsoStamp(targetConv.utcOrUt1.iso, { includeSeconds: false });
  }

  function persistSessionSnapshot(overrideMode = null) {
    // Never overwrite a preserved playback session before the user confirms Restore or Stay Live
    if (pendingRestoreSession && !overrideMode) return;
    const snap = clock.getSnapshot();
    const targetMode = overrideMode ?? snap.mode;
    const shouldSaveState = targetMode === CLOCK_MODES.PLAYBACK || snap.paused || simMode !== 'ephemeris';
    const payload = shouldSaveState
      ? {
          schemaVersion: '1.0.0',
          mode: CLOCK_MODES.PLAYBACK,
          jdInt: snap.tdbSplit.jdInt,
          dayFrac: snap.tdbSplit.dayFrac,
          jdTdb: snap.jdTdb,
          speed: snap.speed,
          direction: snap.direction,
          paused: snap.paused,
          dateLabel: `${snap.utcConversion.utcOrUt1.scaleLabel} ${formatIsoStamp(snap.utcConversion.utcOrUt1.iso, { includeSeconds: false })}`,
          simMode,
          nbodyPresetId,
          bodyId: selectedId,
          refId: referenceId,
          scaleMode,
          frameOrigin,
          savedAtWallMs: Date.now(),
        }
      : { schemaVersion: '1.0.0', mode: CLOCK_MODES.LIVE, savedAtWallMs: Date.now() };
    try {
      safeStorage.set(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Non-fatal quota error
    }
  }

  container.innerHTML = `
    <div class="subtab-row wrap-5" id="tf-mode-row" role="tablist" aria-label="TIMEFLOW Simulation Modes">
      <button type="button" class="subtab-btn active" data-tfmode="ephemeris">Ephemeris / Kepler</button>
      <button type="button" class="subtab-btn" data-tfmode="nbody">Symplectic N-Body</button>
      <button type="button" class="subtab-btn" data-tfmode="sandbox">Experimental Sandbox</button>
    </div>

    <div id="tf-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div class="canvas-stage globe-stage" id="tf-canvas-stage" style="height:clamp(310px, 46dvh, 520px);">
        <canvas id="tf-gl-canvas" class="tf-layer-gl" aria-hidden="true"></canvas>
        <canvas id="tf-canvas" class="tf-layer-hud" aria-label="Interactive 3D TIMEFLOW astronomical simulator"></canvas>
        <div class="canvas-overlay-tl">
          <span id="tf-overlay-epoch" class="overlay-chip">UTC Synced</span>
          <span id="tf-overlay-speed" class="overlay-chip live">LIVE · 1x</span>
          <span id="tf-renderer-pill" class="overlay-chip">CANVAS2D</span>
          <span id="tf-overlay-mode" class="overlay-chip sr">CAM: ORBIT</span>
          <span id="tf-overlay-track" class="overlay-chip live" style="display:none;">TRACKING</span>
        </div>
      </div>
    </div>

    <div id="tf-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Select Simulation Mode:</strong> <em>Ephemeris</em> (49-body analytical Standish/ELP2000/JPL SSD/SGP4 positions), <em>Symplectic N-Body</em> (live mutual gravity + 1PN GR precession), or <em>Hypothetical Sandbox</em> (edit masses, velocities &amp; spawn rogue perturbers).</li>
      </ul>

      <div class="card" id="tf-stage-card" style="padding:10px;">
        <div class="card-header" style="margin-bottom:6px;">
          <div>
            <h2 class="card-title">3D Space Environment</h2>
            <div id="tf-scale-label" class="muted-note mono" style="font-size:10.5px;">ENHANCED · Distances 1:1 AU · Planet disks scaled for legibility</div>
          </div>
          <div class="btn-row">
            <button id="tf-zoom-in" class="btn btn-sm" type="button" aria-label="Zoom in 3D view">+</button>
            <button id="tf-zoom-out" class="btn btn-sm" type="button" aria-label="Zoom out 3D view">&minus;</button>
            <button id="tf-reset-cam-btn" class="btn btn-sm" type="button" aria-label="Reset 3D camera overview">Reset Cam</button>
            <button id="tf-fullscreen-btn" class="btn btn-sm" type="button" aria-pressed="false">Fullscreen</button>
            <button id="tf-compact-ui-btn" class="btn btn-sm" type="button" aria-pressed="false">Fold Panels</button>
            <span id="tf-main-badge"></span>
          </div>
        </div>

        <ul class="guide-points" style="margin-top:8px;">
          <li><strong>Quick Focus, Zoom, Track &amp; Object Actions:</strong> tap any object pill or double-tap any 3D body for an adaptive Close-Up; <strong>long-press (450 ms)</strong>, right-click any 3D object, or tap <em>Actions &#8943;</em> to disambiguate overlapping objects and open category-filtered inspection tools; toggle <em>Track Object</em> to stay centered across playback and date jumps.</li>
      </ul>
      <div class="tf-quickbar" id="tf-stage-quickbar">
        <button type="button" class="pill-btn" data-tffocusbar="solar-overview">Overview</button>
        <button type="button" class="pill-btn" data-tffocusbar="sun">Sun</button>
        <button type="button" class="pill-btn" data-tffocusbar="earth">Earth</button>
        <button type="button" class="pill-btn" data-tffocusbar="moon">Moon</button>
        <button type="button" class="pill-btn" data-tffocusbar="mars">Mars</button>
        <button type="button" class="pill-btn" data-tffocusbar="jupiter">Jupiter</button>
        <button type="button" class="pill-btn" data-tffocusbar="saturn">Saturn</button>
        <button type="button" class="pill-btn" data-tffocusbar="iss">ISS</button>
        <button type="button" class="pill-btn active-sr" id="tf-closeup-btn">Close-Up</button>
        <button type="button" class="pill-btn" id="tf-tog-follow" aria-pressed="false">Track Object</button>
        <button type="button" class="pill-btn" id="tf-freeflight-btn" aria-pressed="false">Free Flight</button>
        <button type="button" class="pill-btn" id="tf-context-btn" aria-haspopup="dialog" aria-expanded="false">Actions &#8943;</button>
        <button type="button" class="pill-btn active-exact" id="tf-open-tours-btn">Tours &amp; Labs &#10022;</button>
      </div>
      <ul class="guide-points" style="margin-top:6px;">
        <li><strong>Category-Adapted Zoom Tiers:</strong> step smoothly from <em>Overview</em> through <em>Regional</em>, <em>Approach</em>, <em>Close-Up</em>, and <em>Extreme</em> — auto-framed to viewport aspect and full ring/comet/spacecraft bounds.</li>
      </ul>
      <div class="pill-row" id="tf-zoom-levels" style="margin-top:4px;"></div>
      <div id="tf-scale-explainer" class="tf-scale-explainer">
        <strong>Scale Mode (Enhanced):</strong> 1:1 AU orbital distances with magnified planetary disks so globes remain legible; switch to <em>True 1:1</em> for zero radius inflation (sub-pixel reticles).
      </div>
      <div id="tf-exploration-panel"></div>
      <div id="tf-moon-explorer-panel" class="tf-moon-panel"></div>
    </div>

    <div id="tf-session-banner" class="tf-session-banner" style="display:none;" role="region" aria-label="Saved Session Restoration">
      <ul class="guide-points" style="margin-bottom:4px;">
        <li><strong>Saved Session Preserved:</strong> choose <em>Restore Saved</em> to resume your previous historical/custom run without losing your epoch, or <em>Stay Live Now</em> to keep today&rsquo;s real-time sky.</li>
      </ul>
      <div class="bench-top">
        <span id="tf-session-summary" class="bench-title">Saved historical simulation found</span>
        <div class="btn-row">
          <button id="tf-restore-session-btn" class="btn btn-sm btn-primary" type="button">Restore Saved</button>
          <button id="tf-dismiss-restore-btn" class="btn btn-sm" type="button">Stay Live Now</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Time Control &amp; Synchronization Console</h2>
        <div class="btn-row">
          <span id="tf-sync-pill" class="overlay-chip live">LIVE · 1x SYNCED</span>
          <span id="tf-regime-pill" class="overlay-chip">Real-Time</span>
        </div>
      </div>
      <ul class="guide-points">
        <li><strong>Live Real-Time vs. Simulation Playback:</strong> opens synced to your device&rsquo;s real UTC clock at <span class="mono">1&times;</span> converted through <span class="mono">UTC &rarr; TAI &rarr; TT &rarr; TDB</span>. Changing speed, reversing, or jumping dates transitions cleanly into independent <em>Playback</em>.</li>
        <li><strong>Sync, Return &amp; Reset Controls:</strong> tap <em>Sync to Now</em> or <em>Return to Live</em> anytime to lock back to current UTC, pick a <em>Reset Sim</em> target epoch (Live Now vs. Sim Start), or use <em>Reset Cam</em> without disturbing time.</li>
      </ul>

      <div id="tf-sync-anomaly-box" class="callout warn" style="display:none;margin-bottom:8px;"></div>

      <div class="metric-grid cols-3" id="tf-clock-grid" style="margin-bottom:10px;"></div>

      <div class="btn-row" style="margin-bottom:8px;">
        <button id="tf-sync-now-btn" class="btn btn-sm btn-exact" type="button">&#9679; Sync to Now</button>
        <button id="tf-return-live-btn" class="btn btn-sm btn-primary" type="button" style="display:none;">&#8635; Return to Live</button>
        <button id="tf-play-btn" class="btn btn-sm btn-primary" type="button">&#10074;&#10074; Pause</button>
        <button id="tf-rev-btn" class="btn btn-sm" type="button" aria-pressed="false">&#9664; Rev</button>
        <button id="tf-slower-btn" class="btn btn-sm" type="button">&laquo; Slower</button>
        <button id="tf-faster-btn" class="btn btn-sm" type="button">Faster &raquo;</button>
      </div>

      <ul class="guide-points">
        <li><strong>Deliberate Simulation &amp; Camera Reset:</strong> choose whether <em>Reset Sim</em> returns to real-world UTC (<em>Live 1&times;</em>) or your current simulation&rsquo;s starting anchor; <em>Reset Cam</em> leaves simulation time running untouched.</li>
      </ul>
      <div class="tf-reset-row">
        <select id="tf-reset-target" aria-label="Select Reset Simulation Target Epoch">
          <option value="live" selected>Reset Target: Current Real-World UTC (Live 1x)</option>
          <option value="start">Reset Target: Simulation Starting Epoch</option>
        </select>
        <button id="tf-reset-btn" class="btn btn-sm" type="button">&#8634; Reset Sim</button>
        <button id="tf-cam-reset-bar-btn" class="btn btn-sm" type="button">&#8982; Reset Cam</button>
      </div>

      <div class="field" style="margin-bottom:8px;">
        <label for="tf-scrub">Timeline Scrubber (&plusmn;50 yr around anchor): <span id="tf-scrub-lbl" class="mono" style="color:var(--color-exact);">+0.00 yr</span></label>
        <input id="tf-scrub" type="range" min="-18262" max="18262" step="0.5" value="0" />
      </div>

      <div class="pill-row" id="tf-speed-pills" style="margin-bottom:8px;"></div>

      <div class="field-grid">
        <div class="field">
          <label for="tf-custom-speed">Custom Multiplier (e.g. 50000x, 2 d/s, 5 yr/s, 1 Myr/s)</label>
          <div class="btn-row" style="flex-wrap:nowrap;">
            <input id="tf-custom-speed" type="text" value="1x" aria-label="Custom simulation speed" />
            <button id="tf-apply-speed" class="btn btn-sm btn-sr" type="button">Apply</button>
          </div>
        </div>
        <div class="field">
          <label for="tf-date-jump">Jump to Date (YYYY-MM-DD HH:MM, Astro Years ok) or JD</label>
          <div class="btn-row" style="flex-wrap:nowrap;">
            <input id="tf-date-jump" type="text" value="" aria-label="Jump to UTC/TT date or Julian Date" />
            <button id="tf-apply-date" class="btn btn-sm btn-exact" type="button">Go</button>
          </div>
        </div>
      </div>

      <div class="pill-row" id="tf-event-pills" style="margin-top:8px;"></div>
    </div>

    <div class="split-layout">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Scale Mode, Camera &amp; Object Filter</h2>
          <div class="btn-row">
            <span id="tf-frame-pill" class="overlay-chip">HEJ2000 Helio</span>
            <button type="button" class="btn btn-sm tf-drawer-toggle" data-tfdrawer="controls" aria-expanded="true">Collapse</button>
          </div>
        </div>
        <div id="tf-drawer-controls" class="tf-drawer-body">
        <ul class="guide-points">
          <li><strong>5 Scale Modes:</strong> switch between <em>True 1:1</em> (calibrated sub-pixel reticles proving true emptiness), <em>Enhanced</em>, <em>Log Radial</em>, <em>Local Focus</em> (km-scale moons/ISS), and <em>Schematic</em> (non-metric phase rings).</li>
          <li><strong>Frame, Viewpoints &amp; Path Focus:</strong> toggle <em>Solar System Barycenter (SSB)</em>, use <em>Isolate Orbit</em> to declutter overlapping ellipses down to the active body, or toggle <em>Predicted Arc</em> to preview future N-body/Sandbox trajectories.</li>
        </ul>

        <div class="pill-row" id="tf-scale-pills" style="margin-bottom:8px;"></div>
        <div class="pill-row" id="tf-cam-pills" style="margin-bottom:8px;"></div>

        <div class="btn-row" style="margin-bottom:8px;">
          <button id="tf-origin-helio" class="pill-btn active" type="button">Heliocentric</button>
          <button id="tf-origin-ssb" class="pill-btn" type="button">Solar Barycenter (SSB)</button>
          <button id="tf-tog-orbits" class="pill-btn active" type="button">Orbits</button>
          <button id="tf-tog-trails" class="pill-btn active" type="button">Ring Trails</button>
          <button id="tf-clear-trails" class="btn btn-sm" type="button">Clear Trails</button>
          <button id="tf-tog-isolate" class="pill-btn" type="button">Isolate Orbit</button>
          <button id="tf-tog-predict" class="pill-btn active" type="button">Predicted Arc</button>
          <button id="tf-tog-labels" class="pill-btn active" type="button">Labels</button>
          <button id="tf-tog-beam" class="pill-btn active" type="button">Light Beam</button>
        </div>

        <ul class="guide-points" style="margin-top:4px;">
          <li><strong>Graphics Tier, Planetary Maps &amp; Deep-Sky Field:</strong> switch between <em>Performance (2D)</em> (zero GPU textures), <em>Balanced (WebGL2/1)</em> (2,636 spectral stars &amp; lazy-cached offline WebP globes with procedural fallback), and <em>High Quality</em> (full cloud/night/ring layers). <em>Constellations</em> draws J2000 asterisms; <em>Venus Radar Surface</em> swaps Venus&rsquo;s opaque cloud deck for false-color Magellan SAR terrain.</li>
        </ul>
        <div class="tf-reset-row" id="tf-gfx-controls">
          <select id="tf-gfx-tier" aria-label="Select 3D Graphics Quality Tier">
            <option value="performance">Performance (Canvas 2D)</option>
            <option value="balanced" selected>Balanced (WebGL2/1)</option>
            <option value="high">High Quality (Rich 3D)</option>
          </select>
          <button id="tf-tog-constellations" class="pill-btn" type="button">Constellations</button>
          <button id="tf-tog-venus-radar" class="pill-btn" type="button">Venus Radar Surface</button>
          <span id="tf-renderer-status" class="overlay-chip">CANVAS2D · 2,636 stars</span>
        </div>

        <div class="field" style="margin-top:8px;">
          <label for="tf-cam-sens">Camera Drag / Pinch Sensitivity: <span id="tf-cam-sens-val" class="mono" style="color:var(--color-sr);">${camSensitivity.toFixed(2)}&times;</span></label>
          <input id="tf-cam-sens" type="range" min="0.4" max="2.2" step="0.1" value="${camSensitivity.toFixed(1)}" />
        </div>

        <div id="tf-nbody-card" style="display:none;margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);">
          <ul class="guide-points">
            <li><strong>Gravitational N-Body &amp; Sandbox:</strong> integrates mutual Newtonian forces on typed arrays (Web Worker when available). Toggle <em>1PN Solar GR</em> to watch Mercury precess dynamically, inspect energy drift (<span class="mono">&Delta;E/E<sub>0</sub></span>), or inject rogue planets in Sandbox mode.</li>
          </ul>
          <div class="field-grid">
            <div class="field">
              <label for="tf-nbody-preset">N-Body System Preset</label>
              <select id="tf-nbody-preset"></select>
            </div>
            <div class="field">
              <label for="tf-nbody-integrator">Integrator Method</label>
              <select id="tf-nbody-integrator">
                <option value="yoshida4" selected>Yoshida 4th Symplectic (Default)</option>
                <option value="verlet">Velocity Verlet 2nd Symplectic</option>
                <option value="rk45">Dormand-Prince RK45 Adaptive</option>
                <option value="rk4">Classical RK4 (Drift Contrast)</option>
              </select>
            </div>
          </div>
          <div class="btn-row" style="margin-top:8px;">
            <button id="tf-nbody-1pn" class="pill-btn active active-sr" type="button">+ 1PN Solar GR</button>
            <button id="tf-nbody-reset" class="btn btn-sm btn-exact" type="button">Reset N-Body</button>
          </div>
          <div class="metric-grid" id="tf-nbody-metrics" style="margin-top:8px;"></div>

          <div id="tf-sandbox-tools" style="display:none;margin-top:8px;padding-top:8px;border-top:1px dashed var(--color-warn);">
            <ul class="guide-points">
              <li><strong>Hypothetical Mutator:</strong> scale the selected body&rsquo;s mass (<span class="mono">0.1&times;&ndash;50&times;</span>) or orbital velocity (<span class="mono">0.5&times;&ndash;1.5&times;</span>), or spawn a rogue brown dwarf perturber. Marked strictly <span class="mono">HYPOTHETICAL</span>.</li>
            </ul>
            <div class="btn-row">
              <button id="tf-sb-mass-up" class="btn btn-sm btn-warn" type="button">Mass &times;5</button>
              <button id="tf-sb-mass-down" class="btn btn-sm" type="button">Mass &times;0.2</button>
              <button id="tf-sb-vel-up" class="btn btn-sm btn-sr" type="button">Speed &times;1.2</button>
              <button id="tf-sb-vel-down" class="btn btn-sm" type="button">Speed &times;0.8</button>
              <button id="tf-sb-spawn" class="btn btn-sm btn-primary" type="button">+ Spawn Rogue Planet</button>
            </div>
          </div>
        </div>

        <ul class="guide-points" style="margin-top:8px;">
          <li><strong>Search, Filter, Favourites &amp; Hierarchy:</strong> search across all 40 Solar System bodies, moons, comets, missions (e.g. <em>Saturn</em>, <em>Phobos</em>, <em>67P</em>, <em>L2</em>), star favourites (<span class="mono">☆ Fav</span>), or tap the Parent &harr; Moon breadcrumb below to jump across satellite families.</li>
        </ul>
        <div class="tf-search-row" id="tf-search-row">
          <input id="tf-search-input" type="search" placeholder="Search object, host, or mission..." aria-label="Search Solar System objects" autocomplete="off" />
          <button id="tf-search-clear" class="btn btn-sm" type="button" style="display:none;">Clear</button>
          <button id="tf-fav-cur-btn" class="btn btn-sm" type="button" aria-pressed="false">&#9734; Fav</button>
        </div>

        <div class="pill-row" id="tf-filter-pills" style="margin-bottom:6px;"></div>
        <div class="pill-row" id="tf-search-results" style="display:none;margin-bottom:8px;"></div>
        <div class="tf-hierarchy-bar" id="tf-hierarchy-bar" aria-label="Parent and Satellite Hierarchy Navigation"></div>

        <div class="field-grid">
          <div class="field">
            <label for="tf-body-select">Inspect Object (<span id="tf-count-lbl" class="mono">40</span>)</label>
            <select id="tf-body-select"></select>
          </div>
          <div class="field">
            <label for="tf-ref-select">Reference Target (Distance &amp; Light Lag)</label>
            <select id="tf-ref-select"></select>
          </div>
        </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Live Astronomical Object Telemetry</h2>
          <div class="btn-row">
            <button id="tf-open-info-btn" class="btn btn-sm btn-exact" type="button">Object Info &#9432;</button>
            <button id="tf-open-compare-btn" class="btn btn-sm" type="button">Compare &#8644;</button>
            <button id="tf-open-distance-btn" class="btn btn-sm" type="button">Distance &harr;</button>
            <button id="tf-travel-sel-btn" class="btn btn-sm btn-exact" type="button">Travel &#9656;</button>
            <button id="tf-focus-sel-btn" class="btn btn-sm btn-sr" type="button">Focus 3D</button>
            <button id="tf-card-btn" class="btn btn-sm btn-primary" type="button">1080&times;1920 Card</button>
            <button type="button" class="btn btn-sm tf-drawer-toggle" data-tfdrawer="telemetry" aria-expanded="true">Collapse</button>
          </div>
        </div>
        <div id="tf-drawer-telemetry" class="tf-drawer-body">
        <ul class="guide-points">
          <li><strong>Dynamic Properties:</strong> updates live position, speed, parent-relative velocity (for moons/LEO craft), separation &amp; 1-way light lag to your chosen reference target, osculating conic parameters, and TLE/perturbation validity warnings.</li>
        </ul>

        <div id="tf-inspector-head" class="bench-row" style="margin-bottom:8px;"></div>
        <div class="metric-grid" id="tf-inspector-grid"></div>
        <div id="tf-caveat-box" class="callout" style="margin-top:8px;"></div>

        <div class="btn-row" style="margin-top:10px;">
          <button id="tf-transit-btn" class="btn btn-sm" type="button">&rarr; Light Lag in Transit</button>
          <button id="tf-gravity-btn" class="btn btn-sm" type="button">&rarr; Speed / Orbit in Gravity</button>
          <button id="tf-velocity-btn" class="btn btn-sm" type="button">&rarr; Speed in Velocity</button>
          <button id="tf-obs-btn" class="btn btn-sm" type="button">&rarr; Sun / Star in Observatory</button>
          <button id="tf-atlas-btn" class="btn btn-sm" type="button">&rarr; Day/Night Terminator in Atlas</button>
        </div>
        </div>
      </div>
    </div>

    <div class="card" id="tf-analysis-card" style="margin-top:12px;">
      <div class="card-header">
        <h2 class="card-title">Events, Alignments, Resonances, Chaos &amp; Relativistic Clocks</h2>
        <div class="btn-row">
          <span id="tf-analysis-badge"></span>
          <button type="button" class="btn btn-sm tf-drawer-toggle" data-tfdrawer="analysis" aria-expanded="true">Collapse</button>
        </div>
      </div>
      <div id="tf-drawer-analysis" class="tf-drawer-body">
      <ul class="guide-points">
        <li><strong>Scientific Time Explorers:</strong> jump to documented events, scan planetary oppositions &amp; conjunctions, inspect <strong>4:2:1 / 3:2 / 5:2</strong> resonances, cross the <strong>5 Myr</strong> Lyapunov chaos horizon, toggle retarded <strong>OPTICAL</strong> emission rings (<span class="mono">t_emit = t_sim &minus; r/c</span>), or save offline bookmarks &amp; ephemeris packs.</li>
      </ul>
      <div class="subtab-row wrap-5" id="tf-analysis-tabs" role="tablist" aria-label="TIMEFLOW Analysis Explorers" style="margin-bottom:10px;">
        <button type="button" class="subtab-btn active" data-tfanalysistab="events">Events (10)</button>
        <button type="button" class="subtab-btn" data-tfanalysistab="alignments">Alignments</button>
        <button type="button" class="subtab-btn" data-tfanalysistab="resonances">Resonances</button>
        <button type="button" class="subtab-btn" data-tfanalysistab="chaos">Secular Chaos (&gt;5 Myr)</button>
        <button type="button" class="subtab-btn" data-tfanalysistab="relativity">Light-Time &amp; Packs</button>
      </div>
      <input id="tf-pack-file" type="file" accept=".json,application/json" style="display:none;" aria-label="Import Ephemeris JSON Pack" />
      <div id="tf-analysis-body"></div>
      </div>
    </div>
    </div>
  `;

  const glCanvasEl = container.querySelector('#tf-gl-canvas');
  const canvasEl = container.querySelector('#tf-canvas');
  const stageEl = container.querySelector('#tf-canvas-stage');
  const badgeHost = container.querySelector('#tf-main-badge');
  const scaleLabelEl = container.querySelector('#tf-scale-label');
  const overlayEpochEl = container.querySelector('#tf-overlay-epoch');
  const overlaySpeedEl = container.querySelector('#tf-overlay-speed');
  const rendererPillEl = container.querySelector('#tf-renderer-pill');
  const overlayTrackEl = container.querySelector('#tf-overlay-track');
  const scaleExplainerEl = container.querySelector('#tf-scale-explainer');
  const compactUiBtn = container.querySelector('#tf-compact-ui-btn');
  const togFollowBtn = container.querySelector('#tf-tog-follow');
  const freeFlightBtn = container.querySelector('#tf-freeflight-btn');
  const explorationPanelEl = container.querySelector('#tf-exploration-panel');
  const moonExplorerPanelEl = container.querySelector('#tf-moon-explorer-panel');
  const contextBtnEl = container.querySelector('#tf-context-btn');
  const zoomLevelsEl = container.querySelector('#tf-zoom-levels');
  const camSensSliderEl = container.querySelector('#tf-cam-sens');
  const camSensValEl = container.querySelector('#tf-cam-sens-val');
  const togIsolateBtn = container.querySelector('#tf-tog-isolate');
  const togPredictBtn = container.querySelector('#tf-tog-predict');
  const gfxTierEl = container.querySelector('#tf-gfx-tier');
  const togConstellationsBtn = container.querySelector('#tf-tog-constellations');
  const togVenusRadarBtn = container.querySelector('#tf-tog-venus-radar');
  const rendererStatusEl = container.querySelector('#tf-renderer-status');
  const sessionBannerEl = container.querySelector('#tf-session-banner');
  const sessionSummaryEl = container.querySelector('#tf-session-summary');
  const syncPillEl = container.querySelector('#tf-sync-pill');
  const syncAnomalyEl = container.querySelector('#tf-sync-anomaly-box');
  const regimePillEl = container.querySelector('#tf-regime-pill');
  const framePillEl = container.querySelector('#tf-frame-pill');
  const clockGridEl = container.querySelector('#tf-clock-grid');
  const scrubSliderEl = container.querySelector('#tf-scrub');
  const scrubLblEl = container.querySelector('#tf-scrub-lbl');
  const speedPillsEl = container.querySelector('#tf-speed-pills');
  const customSpeedInputEl = container.querySelector('#tf-custom-speed');
  const dateJumpInputEl = container.querySelector('#tf-date-jump');
  const resetTargetEl = container.querySelector('#tf-reset-target');
  const returnLiveBtn = container.querySelector('#tf-return-live-btn');
  const eventPillsEl = container.querySelector('#tf-event-pills');
  const scalePillsEl = container.querySelector('#tf-scale-pills');
  const camPillsEl = container.querySelector('#tf-cam-pills');
  const searchInputEl = container.querySelector('#tf-search-input');
  const searchClearEl = container.querySelector('#tf-search-clear');
  const favCurBtnEl = container.querySelector('#tf-fav-cur-btn');
  const filterPillsEl = container.querySelector('#tf-filter-pills');
  const searchResultsEl = container.querySelector('#tf-search-results');
  const hierarchyBarEl = container.querySelector('#tf-hierarchy-bar');
  const bodySelectEl = container.querySelector('#tf-body-select');
  const refSelectEl = container.querySelector('#tf-ref-select');
  const countLblEl = container.querySelector('#tf-count-lbl');
  const inspectorHeadEl = container.querySelector('#tf-inspector-head');
  const inspectorGridEl = container.querySelector('#tf-inspector-grid');
  const caveatBoxEl = container.querySelector('#tf-caveat-box');
  const modeRowEl = container.querySelector('#tf-mode-row');
  const nbodyCardEl = container.querySelector('#tf-nbody-card');
  const nbodyPresetEl = container.querySelector('#tf-nbody-preset');
  const nbodyIntegratorEl = container.querySelector('#tf-nbody-integrator');
  const nbody1pnBtn = container.querySelector('#tf-nbody-1pn');
  const nbodyResetBtn = container.querySelector('#tf-nbody-reset');
  const nbodyMetricsEl = container.querySelector('#tf-nbody-metrics');
  const sandboxToolsEl = container.querySelector('#tf-sandbox-tools');
  const togTrailsBtn = container.querySelector('#tf-tog-trails');
  const clearTrailsBtn = container.querySelector('#tf-clear-trails');
  const analysisTabsEl = container.querySelector('#tf-analysis-tabs');
  const analysisBadgeEl = container.querySelector('#tf-analysis-badge');
  const analysisBodyEl = container.querySelector('#tf-analysis-body');
  const packFileInputEl = container.querySelector('#tf-pack-file');

  function updateRendererBadges(status) {
    if (!status) return;
    const apiTag = status.contextLost
      ? '2D FALLBACK (GL LOST)'
      : status.api === 'webgl2'
        ? 'WEBGL2'
        : status.api === 'webgl1'
          ? 'WEBGL1'
          : 'CANVAS2D';
    const pillClass = status.contextLost ? 'warn' : status.api === 'canvas2d' ? 'sr' : 'live';
    if (rendererPillEl) {
      rendererPillEl.textContent = apiTag;
      rendererPillEl.className = `overlay-chip ${pillClass}`;
    }
    if (rendererStatusEl) {
      const tSt = status.textureStatus;
      let texSummary = '';
      if (status.api !== 'canvas2d' && tSt) {
        const mb = (tSt.estimatedVramBytes / (1024 * 1024)).toFixed(1);
        texSummary = tSt.fallbackCount > 0
          ? ` · ${tSt.readyCount} maps (${tSt.fallbackCount} procedural fallback)`
          : ` · ${tSt.readyCount} maps (${mb} MB)`;
      } else if (status.api === 'canvas2d') {
        texSummary = ' · Procedural 2D';
      }
      rendererStatusEl.textContent = `${apiTag} · ${status.starCount?.toLocaleString?.() ?? status.starCount} stars${texSummary}`;
      rendererStatusEl.className = `overlay-chip ${tSt?.fallbackCount > 0 ? 'warn' : pillClass}`;
    }
  }

  function cancelCameraGlideLoop() {
    if (camRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(camRafId);
    }
    camRafId = null;
  }

  function ensureCameraGlideLoop() {
    if (prefersReducedMotion || typeof requestAnimationFrame !== 'function') {
      while (renderer.camera.isAnimating()) renderer.camera.stepTransition(Infinity);
      renderer.draw();
      return;
    }
    if (camRafId !== null) return;
    const stepGlide = (nowMs) => {
      const active = renderer.camera.stepTransition(nowMs);
      const clockActive = rafId !== null && !clock.getSnapshot().paused && isVisible;
      if (!clockActive || !active) renderer.draw();
      if (active && renderer.camera.isAnimating() && isVisible) {
        camRafId = requestAnimationFrame(stepGlide);
      } else {
        camRafId = null;
      }
    };
    camRafId = requestAnimationFrame(stepGlide);
  }

  function computeFocusFramingOpts(focusId = selectedId, snapshotObj = null) {
    const snap = snapshotObj ?? latestNBodyRes?.value ?? latestSnapshotValue;
    const meta = getBodyMetaSafe(focusId, snap);
    const vp = renderer?.getViewportSize?.() ?? {
      width: stageEl?.clientWidth || 360,
      height: stageEl?.clientHeight || 520,
    };
    let maxMoonOrbit_AU = null;
    if (focusId === 'earth') maxMoonOrbit_AU = 384400000 / auM;
    for (const b of ephemeris.listBodies()) {
      if (b.parentId === focusId && Number.isFinite(b.elements?.a_km)) {
        const orbitAU = (b.elements.a_km * 1000) / auM;
        if (!maxMoonOrbit_AU || orbitAU > maxMoonOrbit_AU) maxMoonOrbit_AU = orbitAU;
      }
    }
    let sunDir = null;
    const sunSt = snap?.bodies?.sun;
    const bodySt = snap?.bodies?.[focusId];
    if (focusId !== 'sun' && sunSt?.rVec && bodySt?.rVec) {
      const lx = sunSt.rVec[0] - bodySt.rVec[0];
      const ly = sunSt.rVec[1] - bodySt.rVec[1];
      const lz = sunSt.rVec[2] - bodySt.rVec[2];
      const len = Math.hypot(lx, ly, lz);
      if (len > 1e-6) sunDir = [lx / len, ly / len, lz / len];
    }
    return {
      focusId,
      bodyMeta: meta,
      radius_m: meta?.radius_m,
      ringOuterRadius_m: meta?.ringOuterRadius_m,
      kind: meta?.kind,
      viewportWidth: vp.width || 360,
      viewportHeight: vp.height || 520,
      maxMoonOrbit_AU,
      sunDir,
    };
  }

  function focusCameraSmoothly(presetId, { focusId = selectedId, instant = false, zoomLevel = null } = {}) {
    cancelExplorationLoop();
    explorationCamera?.stopMovement();
    const opts = computeFocusFramingOpts(focusId);
    if (instant || prefersReducedMotion) {
      if (zoomLevel) renderer.camera.applyZoomLevel(zoomLevel, opts);
      else renderer.camera.applyPreset(presetId, opts);
      explorationCamera?.setMode(followSelected ? 'follow' : 'orbit', { snapshot: latestNBodyRes?.value ?? latestSnapshotValue, targetId: focusId, preservePose: false });
      scaleMode = renderer.camera.state.scaleMode;
      engine.bus.publish({ tfScaleMode: scaleMode });
      renderSnapshot(false);
      return;
    }
    if (zoomLevel) renderer.camera.flyToZoomLevel(zoomLevel, { ...opts, durationMs: 360 });
    else renderer.camera.flyToPreset(presetId, { ...opts, durationMs: 360 });
    explorationCamera?.setMode('focus', { snapshot: latestNBodyRes?.value ?? latestSnapshotValue, targetId: focusId, preservePose: false });
    scaleMode = renderer.camera.state.scaleMode;
    engine.bus.publish({ tfScaleMode: scaleMode });
    ensureCameraGlideLoop();
    renderSnapshot(false);
  }

  function zoomInToSelected() {
    const opts = computeFocusFramingOpts(selectedId);
    if (selectedId === 'sun') {
      if (renderer.camera.state.focusId !== 'sun' || renderer.camera.state.distance > 2.5) {
        followSelected = true;
        focusCameraSmoothly('zoom-regional', { focusId: 'sun', zoomLevel: 'regional' });
      } else {
        renderer.camera.zoomByFactor(0.72);
        renderSnapshot(false);
      }
      return;
    }
    const framing = computeObjectFramingInfo(opts.bodyMeta, {
      viewportWidth: opts.viewportWidth,
      viewportHeight: opts.viewportHeight,
      fov_deg: renderer.camera.state.fov_deg,
      scaleMode: renderer.camera.state.scaleMode,
      maxMoonOrbit_AU: opts.maxMoonOrbit_AU,
    });
    const stCam = renderer.camera.state;
    const isFarFromSelected =
      stCam.focusId !== selectedId ||
      stCam.scaleMode !== 'local' ||
      stCam.distance > framing.distances.approach * 1.45;
    if (isFarFromSelected) {
      followSelected = true;
      focusCameraSmoothly('closeup-selected', { focusId: selectedId, zoomLevel: 'closeup' });
      toast(`Zooming to ${opts.bodyMeta?.name ?? selectedId}`);
    } else {
      renderer.camera.setLimits({ minDistance: framing.minDistAU, maxDistance: framing.maxDistAU });
      renderer.camera.zoomByFactor(0.72);
      renderSnapshot(false);
    }
  }

  function recomputePredictedArcs() {
    if (simMode === 'ephemeris' || !showPredictedArc || !activeSim) {
      latestPredictedPaths = null;
      return null;
    }
    const dir = accumulator.getState().direction < 0 ? -1 : 1;
    let baseHor = 1.2 * 365.25 * 86400;
    if (nbodyPresetId === 'galilean-resonance' || nbodyPresetId === 'earth-moon' || nbodyPresetId === 'galilean-124') baseHor = 28 * 86400;
    else if (nbodyPresetId === 'giant-planets-5-2' || nbodyPresetId === 'jupiter-saturn-52' || nbodyPresetId === 'trojans-l4l5') baseHor = 12 * 365.25 * 86400;
    const res = nbody.predictTrajectories(activeSim, {
      horizon_s: dir * baseHor,
      samples: 40,
      frameOrigin,
    });
    latestPredictedPaths = res?.paths ?? null;
    return latestPredictedPaths;
  }

  let textureRedrawQueued = false;
  let contextMenu = null;

  function selectBodyId(id, { render = true } = {}) {
    if (!id) return;
    selectedId = id;
    if (followSelected) {
      if (explorationCamera?.getMode() === 'free-flight') {
        explorationCamera.setMode('follow', {
          snapshot: latestNBodyRes?.value ?? latestSnapshotValue,
          targetId: id,
          targetMeta: getBodyMetaSafe(id, latestNBodyRes?.value ?? latestSnapshotValue),
        });
      }
      const opts = computeFocusFramingOpts(id);
      const framing = computeObjectFramingInfo(opts.bodyMeta, {
        viewportWidth: opts.viewportWidth,
        viewportHeight: opts.viewportHeight,
        fov_deg: renderer.camera.state.fov_deg,
        scaleMode,
        maxMoonOrbit_AU: opts.maxMoonOrbit_AU,
      });
      const camPatch = { focusId: id, minDistance: framing.minDistAU, maxDistance: framing.maxDistAU };
      if (scaleMode === 'local' && framing?.distances) {
        const curDist = renderer.camera.state.distance;
        if (curDist < framing.minDistAU * 1.05 || curDist > framing.distances.regional * 3.5) {
          camPatch.distance = framing.distances.approach;
        }
      }
      renderer.camera.setState(camPatch, { preserveTransition: true });
    }
    renderer.setOptions({ select: id });
    moonExplorer?.syncWithSelected?.(id);
    engine.bus.publish({ tfBodyId: id });
    populateSelectors();
    if (render) renderSnapshot(false);
  }

  const renderer = createTimeflowHybridRenderer(
    { glCanvas: glCanvasEl, overlayCanvas: canvasEl },
    engine,
    {
      initialTier: gfxTier,
      constellations: showConstellations,
      onRendererStatus: updateRendererBadges,
      onSelectBody(id) {
        contextMenu?.close({ restoreFocus: false });
        selectBodyId(id, { render: true });
      },
      onDoubleTapBody(id) {
        contextMenu?.close({ restoreFocus: false });
        selectedId = id;
        followSelected = true;
        focusCameraSmoothly('closeup-selected', { focusId: id, zoomLevel: 'closeup' });
        engine.bus.publish({ tfBodyId: id });
        populateSelectors();
        renderSnapshot(false);
        toast(`Close-up & Track: ${getBodyMetaSafe(id, latestNBodyRes?.value).name}`);
      },
      onLongPressBody(payload) {
        if (!payload?.bodyId) return;
        selectBodyId(payload.bodyId, { render: true });
        contextMenu?.open({
          bodyId: payload.bodyId,
          candidates: payload.candidates,
          x: payload.x,
          y: payload.y,
          stageWidth: payload.width,
          stageHeight: payload.height,
          trigger: payload.triggerType,
        });
        if (contextBtnEl) contextBtnEl.setAttribute('aria-expanded', String(Boolean(contextMenu?.isOpen())));
      },
      onCanvasGestureStart() {
        contextMenu?.close({ restoreFocus: false });
      },
      onFreeFlightPinchThrust(ratio) {
        explorationCamera?.applyPinchThrust(ratio, { snapshot: latestNBodyRes?.value ?? latestSnapshotValue });
        explorationControls?.syncUI();
      },
    },
  );
  renderer.camera.setSensitivity(camSensitivity);

  function cancelExplorationLoop() {
    if (expRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(expRafId);
    }
    expRafId = null;
    lastExpPerfMs = null;
  }

  function stepExplorationFrame(dt_s, { skipDraw = false } = {}) {
    if (!explorationCamera) return false;
    const snap = latestNBodyRes?.value ?? latestSnapshotValue;
    let moved = false;
    if (explorationNavigation?.getState().isTraveling) {
      const tId = explorationNavigation.getState().targetId;
      const tMeta = getBodyMetaSafe(tId, snap);
      const vp = renderer.getViewportSize?.() ?? { width: 360, height: 520 };
      moved = explorationNavigation.step(dt_s, {
        snapshot: snap,
        targetMeta: tMeta,
        viewportWidth: vp.width || 360,
        viewportHeight: vp.height || 520,
      }) || moved;
    } else {
      moved = explorationCamera.stepMove(dt_s, { snapshot: snap });
    }
    if (moved && !skipDraw) {
      renderer.draw();
    }
    explorationControls?.syncUI();
    explorationHud?.update(explorationNavigation?.getState(), { hasSavedView: explorationCamera.getState().hasSavedView });
    return moved;
  }

  function ensureExplorationLoop() {
    if (expRafId !== null || !isVisible || typeof requestAnimationFrame !== 'function') return;
    lastExpPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const loopExp = (nowMs) => {
      const traveling = Boolean(explorationNavigation?.getState().isTraveling);
      if (!isVisible || (!explorationCamera?.isActive() && !traveling)) {
        expRafId = null;
        lastExpPerfMs = null;
        explorationControls?.syncUI();
        explorationHud?.update(explorationNavigation?.getState(), { hasSavedView: explorationCamera.getState().hasSavedView });
        return;
      }
      const perfNow = typeof nowMs === 'number' && Number.isFinite(nowMs)
        ? nowMs
        : (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const dt_s = Math.max(0.001, (perfNow - (lastExpPerfMs ?? perfNow)) / 1000);
      lastExpPerfMs = perfNow;
      const clockActive = rafId !== null && !clock.getSnapshot().paused && isVisible;
      stepExplorationFrame(dt_s, { skipDraw: clockActive });
      expRafId = requestAnimationFrame(loopExp);
    };
    expRafId = requestAnimationFrame(loopExp);
  }

  function travelToBody(targetId) {
    if (!explorationNavigation || !targetId) return false;
    const ep = accumulator.getEpoch();
    const snap = latestNBodyRes?.value ?? latestSnapshotValue ?? evaluateActiveGeometry(ep).mainRes.value;
    if (!snap?.bodies?.[targetId]) {
      toast(`Destination "${targetId}" is not active in the current simulation mode.`);
      return false;
    }
    const targetMeta = getBodyMetaSafe(targetId, snap);
    const vp = renderer.getViewportSize?.() ?? { width: 360, height: 520 };
    const isAlreadyTraveling = explorationNavigation.getState().isTraveling || explorationNavigation.getState().status === 'paused';
    const started = isAlreadyTraveling
      ? explorationNavigation.retarget(targetId, {
          snapshot: snap,
          targetMeta,
          viewportWidth: vp.width || 360,
          viewportHeight: vp.height || 520,
        })
      : explorationNavigation.startTravel(targetId, {
          snapshot: snap,
          targetMeta,
          viewportWidth: vp.width || 360,
          viewportHeight: vp.height || 520,
          selectedIdForSave: selectedId,
        });
    if (started) {
      selectedId = targetId;
      followSelected = false;
      explorationControls?.setDestinationValue?.(targetId);
      engine.bus.publish({ tfBodyId: targetId });
      populateSelectors();
      ensureExplorationLoop();
      renderSnapshot(false);
      toast(`Traveling continuously to ${targetMeta.name} (visual camera)`);
    }
    return started;
  }

  function setExplorationMode(nextMode, { targetId = selectedId } = {}) {
    if (!explorationCamera) return;
    if (nextMode !== 'free-flight' && explorationNavigation?.getState().isTraveling) {
      explorationNavigation.cancelTravel();
    }
    const snap = latestNBodyRes?.value ?? latestSnapshotValue;
    const targetMeta = getBodyMetaSafe(targetId, snap);
    if (nextMode === 'free-flight') {
      explorationCamera.saveCurrentView({ snapshot: snap, selectedId });
      followSelected = false;
      explorationCamera.setMode('free-flight', { snapshot: snap, targetId, targetMeta });
      renderer.draw();
      explorationControls?.syncUI();
      explorationHud?.update(explorationNavigation?.getState(), { hasSavedView: explorationCamera.getState().hasSavedView });
      updateButtonStates();
      toast('Free Flight active — drag sky to look, use MOVE joystick or WASD');
      return;
    }
    if (nextMode === 'focus') {
      followSelected = true;
      explorationCamera.setMode('focus', { snapshot: snap, targetId, targetMeta });
      focusCameraSmoothly('closeup-selected', { focusId: targetId, zoomLevel: 'closeup' });
      explorationControls?.syncUI();
      explorationHud?.update(explorationNavigation?.getState(), { hasSavedView: explorationCamera.getState().hasSavedView });
      return;
    }
    followSelected = nextMode === 'follow';
    explorationCamera.setMode(nextMode, { snapshot: snap, targetId, targetMeta });
    cancelExplorationLoop();
    renderer.draw();
    explorationControls?.syncUI();
    explorationHud?.update(explorationNavigation?.getState(), { hasSavedView: explorationCamera.getState().hasSavedView });
    updateButtonStates();
  }

  explorationCamera = createExplorationCamera({
    camera: renderer.camera,
    auM,
    onModeChange: (nextMode) => {
      if (nextMode === 'follow') followSelected = true;
      else if (nextMode === 'orbit' || nextMode === 'free-flight') followSelected = false;
    },
  });

  explorationNavigation = createExplorationNavigation({
    camera: renderer.camera,
    explorationCamera,
    auM,
    onStateChange: (navSt) => {
      explorationHud?.update(navSt, { hasSavedView: explorationCamera.getState().hasSavedView });
    },
    onArrive: ({ targetName }) => {
      toast(`Arrived near ${targetName} — switch to Orbit/Follow or keep flying`);
    },
  });

  explorationHud = createExplorationHud({
    stageEl,
    onPauseResume: () => {
      const st = explorationNavigation.getState();
      if (st.status === 'traveling') {
        explorationNavigation.pauseTravel();
        cancelExplorationLoop();
      } else if (st.status === 'paused') {
        explorationNavigation.resumeTravel();
        ensureExplorationLoop();
      }
    },
    onCancel: () => {
      explorationNavigation.cancelTravel();
      cancelExplorationLoop();
      renderer.draw();
      toast('Travel cancelled — holding current Free Flight position');
    },
    onReturnPrev: () => {
      explorationNavigation.clearStatus();
      if (explorationCamera.restoreSavedView()) {
        followSelected = explorationCamera.getMode() === 'follow';
        scaleMode = renderer.camera.state.scaleMode;
        engine.bus.publish({ tfScaleMode: scaleMode });
        renderSnapshot(false);
        toast('Returned to previous camera view');
      }
    },
    onOrbitArrived: () => {
      const tId = explorationNavigation.getState().targetId ?? selectedId;
      explorationNavigation.clearStatus();
      setExplorationMode('orbit', { targetId: tId });
    },
    onFollowArrived: () => {
      const tId = explorationNavigation.getState().targetId ?? selectedId;
      explorationNavigation.clearStatus();
      setExplorationMode('follow', { targetId: tId });
    },
    onKeepFlying: () => {
      explorationNavigation.clearStatus();
      setExplorationMode('free-flight');
    },
    onDismiss: () => {
      explorationNavigation.clearStatus();
    },
  });

  explorationControls = createExplorationControls({
    stageEl,
    panelHostEl: explorationPanelEl,
    explorationCamera,
    isVisibleFn: () => isVisible,
    onModeRequest: (m) => setExplorationMode(m),
    onInputActive: () => {
      if (explorationNavigation?.getState().isTraveling) explorationNavigation.cancelTravel();
      ensureExplorationLoop();
    },
    onStopMovement: () => {
      explorationNavigation?.cancelTravel();
      cancelExplorationLoop();
      renderer.draw();
    },
    onResetCamera: () => resetCameraOnly(),
    onStepMove: (dir) => {
      explorationNavigation?.cancelTravel();
      explorationCamera.nudgeStep(dir, 0.25, { snapshot: latestNBodyRes?.value ?? latestSnapshotValue });
      renderer.draw();
    },
    onReturnView: () => {
      explorationNavigation?.clearStatus();
      if (explorationCamera.restoreSavedView()) {
        followSelected = explorationCamera.getMode() === 'follow';
        scaleMode = renderer.camera.state.scaleMode;
        engine.bus.publish({ tfScaleMode: scaleMode });
        renderSnapshot(false);
        toast('Returned to previous camera view');
      }
    },
    onContextOpen: () => openContextMenuForSelected(),
    onTravelTo: (destId) => travelToBody(destId),
    onTravelSpeedChange: (mult) => explorationNavigation.setTravelSpeedMult(mult),
  });

  moonExplorer = createMoonSystemExplorer({
    hostEl: moonExplorerPanelEl,
    getCatalog: () => ephemeris.listBodies(),
    getSnapshot: () => latestNBodyRes?.value ?? latestSnapshotValue,
    getSelectedId: () => selectedId,
    getProfileSummary: (id) => engine.timeflowProfiles?.getRawProfile?.(id)?.summary ?? '',
    onEnterPlanetSystem: (planetId) => {
      selectedId = planetId;
      followSelected = true;
      showOrbits = true;
      focusCameraSmoothly('zoom-regional', { focusId: planetId, zoomLevel: 'regional' });
      engine.bus.publish({ tfBodyId: planetId });
      populateSelectors();
      renderSnapshot(false);
      toast(`Entered ${getBodyMetaSafe(planetId).name} moon system`);
    },
    onSelectMoon: (moonId) => {
      selectBodyId(moonId, { render: true });
    },
    onTravelMoon: (moonId) => {
      travelToBody(moonId);
    },
    onTrackMoon: (moonId) => {
      selectedId = moonId;
      followSelected = true;
      setExplorationMode('follow', { targetId: moonId });
      focusCameraSmoothly('closeup-selected', { focusId: moonId, zoomLevel: 'closeup' });
      engine.bus.publish({ tfBodyId: moonId });
      populateSelectors();
      renderSnapshot(false);
    },
    onToggleOrbit: (moonId) => {
      selectedId = moonId;
      isolateOrbit = true;
      showOrbits = true;
      selectBodyId(moonId, { render: true });
      toast(`Isolated orbit path for ${getBodyMetaSafe(moonId).name}`);
    },
    onCompareMoon: (moonId, planetId) => {
      openObjectComparisonLab(moonId, planetId || pickDefaultComparePartner(moonId));
    },
    onOpenInfo: (moonId) => {
      selectBodyId(moonId, { render: false });
      openContextMenuSummaryModal(moonId, 'overview');
    },
    onReturnParent: (parentId) => {
      selectedId = parentId;
      followSelected = true;
      focusCameraSmoothly('zoom-regional', { focusId: parentId, zoomLevel: 'regional' });
      engine.bus.publish({ tfBodyId: parentId });
      populateSelectors();
      renderSnapshot(false);
      toast(`Returned to ${getBodyMetaSafe(parentId).name} system`);
    },
  });

  function buildInfoCenterProfile(bodyId, mainResOverride = null) {
    const ep = accumulator.getEpoch();
    const { mainRes } = mainResOverride ? { mainRes: mainResOverride } : evaluateActiveGeometry(ep);
    const snap = mainRes.value;
    const meta = getBodyMetaSafe(bodyId, snap);
    const projSel = renderer.getProjectedBodies?.()?.find((p) => p.body.id === bodyId);
    const resCheck = textureManager.evaluateTextureResolution?.(bodyId, (projSel?.drawR ?? 0) * 2, venusRadar);
    const textureNote = resCheck && resCheck.status !== 'native'
      ? { exceedsNative: true, message: resCheck.note }
      : resCheck
        ? { exceedsNative: false, message: resCheck.note }
        : null;

    if (engine.timeflowProfiles?.buildObjectProfile) {
      const profileRes = engine.timeflowProfiles.buildObjectProfile(bodyId, {
        snapshot: snap,
        refId: referenceId,
        tdbSplit: ep,
        simMode,
        customMeta: ephemeris.getBody(bodyId) ? null : meta,
      });
      return { profileRes, textureNote };
    }
    return { profileRes: null, textureNote };
  }

  let infoDialog = null;
  let compareDialog = null;
  let discoveryCtrl = null;

  function pickDefaultComparePartner(idA) {
    if (referenceId && referenceId !== idA && getBodyMetaSafe(referenceId)) return referenceId;
    if (idA === 'earth') return 'mars';
    if (idA === 'sun') return 'jupiter';
    if (idA === 'saturn') return 'titan';
    if (idA === 'jupiter') return 'saturn';
    if (idA === 'halley') return 'oumuamua';
    if (idA === 'iss') return 'bennu';
    return 'earth';
  }

  function buildComparisonResult(idA, idB, mainResOverride = null) {
    const ep = accumulator.getEpoch();
    const { mainRes } = mainResOverride ? { mainRes: mainResOverride } : evaluateActiveGeometry(ep);
    const snap = mainRes.value;
    const metaA = getBodyMetaSafe(idA, snap);
    const metaB = getBodyMetaSafe(idB, snap);
    if (!engine.timeflowProfiles?.compareObjectProfiles) return null;
    return engine.timeflowProfiles.compareObjectProfiles(idA, idB, {
      snapshot: snap,
      tdbSplit: ep,
      simMode,
      customMetaA: ephemeris.getBody(idA) ? null : metaA,
      customMetaB: ephemeris.getBody(idB) ? null : metaB,
    });
  }

  function openObjectComparisonLab(idA = selectedId, idB = null) {
    const partnerB = idB ?? pickDefaultComparePartner(idA);
    const cmpRes = buildComparisonResult(idA, partnerB);
    if (cmpRes && compareDialog) {
      compareDialog.open(cmpRes);
    }
  }

  function openContextMenuSummaryModal(bodyId, tabHint = 'overview') {
    const { profileRes, textureNote } = buildInfoCenterProfile(bodyId);
    const tabMap = { overview: 'overview', mission: 'structure', orbital: 'orbit' };
    const targetTab = tabMap[tabHint] ?? tabHint;
    if (profileRes && infoDialog) {
      const meta = getBodyMetaSafe(bodyId, latestNBodyRes?.value ?? latestSnapshotValue);
      infoDialog.open(profileRes, {
        tab: targetTab,
        uiState: {
          tracking: followSelected && selectedId === bodyId,
          isFavourite: favouriteIds.has(bodyId),
          hasParent: Boolean(meta.parentId && meta.parentId !== 'sun'),
          textureNote,
        },
      });
      return;
    }
    inspector.openScienceResult(`${bodyId} — Overview`, profileRes);
  }

  function handleContextAction(actId, bodyId, bodyMeta) {
    if (bodyId && bodyId !== selectedId) selectBodyId(bodyId, { render: false });
    const snap = latestNBodyRes?.value ?? latestSnapshotValue;
    const meta = bodyMeta ?? getBodyMetaSafe(bodyId, snap);

    if (actId === 'travel-to') {
      travelToBody(bodyId);
      return { keepOpen: false };
    }
    if (actId === 'zoom-in') {
      zoomInToSelected();
      return { keepOpen: false };
    }
    if (actId === 'zoom-out') {
      renderer.camera.zoomByFactor(1.65);
      renderer.draw();
      updateButtonStates();
      return { keepOpen: false };
    }
    if (actId === 'track') {
      followSelected = !followSelected;
      if (followSelected && !renderer.camera.isAnimating()) {
        const opts = computeFocusFramingOpts(bodyId);
        const fr = computeObjectFramingInfo(opts.bodyMeta, { scaleMode, fov_deg: renderer.camera.state.fov_deg, maxMoonOrbit_AU: opts.maxMoonOrbit_AU });
        renderer.camera.setState({ focusId: bodyId, minDistance: fr.minDistAU }, { preserveTransition: true });
      }
      renderSnapshot(false);
      toast(followSelected ? `Tracking active: ${meta.name}` : 'Object tracking released');
      return { keepOpen: true };
    }
    if (actId === 'view-orbit') {
      isolateOrbit = !(isolateOrbit && selectedId === bodyId);
      if (isolateOrbit) showOrbits = true;
      renderSnapshot(false);
      toast(isolateOrbit ? `Isolated orbit path around ${meta.name}` : 'Showing all catalog orbits');
      return { keepOpen: true };
    }
    if (actId === 'show-moons') {
      activeFilter = 'moon';
      showOrbits = true;
      followSelected = true;
      moonExplorer?.setActivePlanet?.(bodyId, { open: true });
      focusCameraSmoothly('zoom-regional', { focusId: bodyId, zoomLevel: 'regional' });
      populateSelectors();
      renderSnapshot(false);
      toast(`Showing moons orbiting ${meta.name}`);
      return { keepOpen: false };
    }
    if (actId === 'follow-parent' && meta?.parentId && meta.parentId !== 'sun') {
      const parentMeta = getBodyMetaSafe(meta.parentId, snap);
      selectedId = meta.parentId;
      followSelected = true;
      focusCameraSmoothly('zoom-regional', { focusId: meta.parentId, zoomLevel: 'regional' });
      engine.bus.publish({ tfBodyId: meta.parentId });
      populateSelectors();
      renderSnapshot(false);
      toast(`Following parent ${parentMeta.name}`);
      return { keepOpen: false };
    }
    if (actId === 'inspect-rings') {
      followSelected = true;
      focusCameraSmoothly(bodyId === 'saturn' ? 'saturn-rings' : 'closeup-selected', { focusId: bodyId, zoomLevel: 'closeup' });
      toast(`Ring Plane View: ${meta.name}`);
      return { keepOpen: false };
    }
    if (actId === 'tail-view') {
      followSelected = true;
      focusCameraSmoothly('zoom-approach', { focusId: bodyId, zoomLevel: 'approach' });
      toast(`Comet Tail View: ${meta.name}`);
      return { keepOpen: false };
    }
    if (actId === 'info' || actId === 'mission-info' || actId === 'orbital-info') {
      applyDrawerUi('telemetry', true);
      const tabHint = actId === 'mission-info' ? 'mission' : actId === 'orbital-info' ? 'orbital' : 'overview';
      openContextMenuSummaryModal(bodyId, tabHint);
      return { keepOpen: false };
    }
    if (actId === 'compare') {
      applyDrawerUi('telemetry', true);
      openObjectComparisonLab(bodyId, pickDefaultComparePartner(bodyId));
      return { keepOpen: false };
    }
    if (actId === 'measure-distance') {
      if (referenceId === bodyId) {
        referenceId = bodyId === 'sun' ? 'earth' : 'sun';
        engine.bus.publish({ tfReferenceId: referenceId });
        populateSelectors();
      }
      showRefBeam = true;
      applyDrawerUi('telemetry', true);
      renderSnapshot(false);
      discoveryCtrl?.open({ tab: 'distance', idA: bodyId, idB: referenceId, simMode });
      return { keepOpen: false };
    }
    if (actId === 'toggle-favourite') {
      if (favouriteIds.has(bodyId)) favouriteIds.delete(bodyId);
      else favouriteIds.add(bodyId);
      persistFavourites();
      populateSelectors();
      renderSnapshot(false);
      toast(favouriteIds.has(bodyId) ? `Saved ${meta.name} to Favourites ★` : `Removed ${meta.name} from Favourites`);
      return { keepOpen: true };
    }
    if (actId === 'share-object') {
      container.querySelector('#tf-card-btn')?.click();
      return { keepOpen: false };
    }
    return { keepOpen: false };
  }

  contextMenu = createTimeflowContextMenu({
    stageEl,
    hostDocument: container.ownerDocument ?? (typeof document !== 'undefined' ? document : null),
    getCatalog: () => ephemeris.listBodies(),
    getBodyMeta: (id) => getBodyMetaSafe(id, latestNBodyRes?.value ?? latestSnapshotValue),
    getStateForBody: (id) => ({
      tracking: followSelected && selectedId === id,
      isolateOrbit: isolateOrbit && selectedId === id,
      isFavourite: favouriteIds.has(id),
      isSameAsRef: referenceId === id,
    }),
    onSelectCandidate: (candId) => {
      selectBodyId(candId, { render: true });
    },
    onAction: handleContextAction,
    onClose: ({ restoreFocus } = {}) => {
      if (contextBtnEl) contextBtnEl.setAttribute('aria-expanded', 'false');
      if (restoreFocus) (contextBtnEl ?? canvasEl)?.focus?.();
    },
  });

  function openContextMenuForSelected({ expandMore = false } = {}) {
    if (!contextMenu) return false;
    const projected = renderer.getProjectedBodies?.() ?? [];
    const vp = renderer.getViewportSize?.() ?? { width: stageEl?.clientWidth || 360, height: stageEl?.clientHeight || 420 };
    const w = vp.width || 360;
    const h = vp.height || 420;
    const selProj = projected.find((p) => p.body?.id === selectedId && p.proj?.visible);
    const onScreen = Boolean(selProj && selProj.proj.x >= 0 && selProj.proj.x <= w && selProj.proj.y >= 0 && selProj.proj.y <= h);
    const ax = onScreen ? Math.max(16, Math.min(w - 16, selProj.proj.x)) : w * 0.5;
    const ay = onScreen ? Math.max(16, Math.min(h - 16, selProj.proj.y)) : h * 0.45;
    const rect = canvasEl?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const nearby = onScreen ? (renderer.getHitCandidatesAt?.(rect.left + ax, rect.top + ay, { radiusPx: 46, maxCandidates: 6 }) ?? []) : [];
    const candidates = nearby.some((c) => c.id === selectedId)
      ? nearby
      : [{ id: selectedId, name: getBodyMetaSafe(selectedId, latestNBodyRes?.value ?? latestSnapshotValue).name }, ...nearby].slice(0, 6);
    const opened = contextMenu.open({
      bodyId: selectedId,
      candidates,
      x: ax,
      y: ay,
      stageWidth: w,
      stageHeight: h,
      trigger: 'button',
      expandMore,
    });
    if (contextBtnEl) contextBtnEl.setAttribute('aria-expanded', String(Boolean(opened)));
    return opened;
  }

  infoDialog = createTimeflowInfoDialog({
    hostDocument: container.ownerDocument ?? (typeof document !== 'undefined' ? document : null),
    inspector,
    assetRegistry: engine.assetRegistry ?? null,
    celestialIndex: engine.celestialIndex ?? null,
    formatDuration: (s) => engine.units.formatDuration(s),
    onAction: (actId, bId) => {
      const meta = getBodyMetaSafe(bId, latestNBodyRes?.value ?? latestSnapshotValue);
      handleContextAction(actId, bId, meta);
      if (actId === 'zoom-in' || actId === 'follow-parent' || actId === 'compare') {
        infoDialog?.close();
      } else if (infoDialog?.isOpen()) {
        const { profileRes, textureNote } = buildInfoCenterProfile(selectedId);
        if (profileRes) {
          infoDialog.update(profileRes, {
            tracking: followSelected && bId === selectedId,
            isFavourite: favouriteIds.has(selectedId),
            textureNote,
          });
        }
      }
    },
    onJumpToBody: (nextId) => {
      if (!ephemeris.getBody(nextId)) return;
      selectBodyId(nextId, { render: true });
      openContextMenuSummaryModal(nextId, infoDialog?.getActiveTab() ?? 'overview');
    },
    onBridge: (targetWs) => {
      if (targetWs === 'transit') container.querySelector('#tf-transit-btn')?.click();
      else if (targetWs === 'gravity') container.querySelector('#tf-gravity-btn')?.click();
      else if (targetWs === 'observatory') engine.bus.publish({ activeWorkspace: 'observatory' });
    },
  });

  compareDialog = createTimeflowCompareDialog({
    hostDocument: container.ownerDocument ?? (typeof document !== 'undefined' ? document : null),
    inspector,
    assetRegistry: engine.assetRegistry ?? null,
    celestialIndex: engine.celestialIndex ?? null,
    constants,
    formatDuration: (s) => engine.units.formatDuration(s),
    getCatalog: () => {
      const snap = latestNBodyRes?.value ?? latestSnapshotValue;
      const list = [...ephemeris.listBodies()];
      if (snap?.bodies) {
        const seen = new Set(list.map((b) => b.id));
        for (const id of Object.keys(snap.bodies)) {
          if (!seen.has(id)) list.push(getBodyMetaSafe(id, snap));
        }
      }
      return list;
    },
    onPairChange: (nextA, nextB) => {
      const cmpRes = buildComparisonResult(nextA, nextB);
      if (cmpRes) compareDialog.update(cmpRes);
    },
    onLinkPair3D: (nextA, nextB) => {
      selectedId = nextA;
      referenceId = nextB;
      showRefBeam = true;
      followSelected = false;
      focusCameraSmoothly('solar-overview', { focusId: 'sun', zoomLevel: 'overview' });
      engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId });
      populateSelectors();
      renderSnapshot(false);
      toast(`Linked ${getBodyMetaSafe(nextA).name} ↔ ${getBodyMetaSafe(nextB).name} in 3D`);
    },
    onOpenInfo: (targetId) => {
      selectBodyId(targetId, { render: true });
      openContextMenuSummaryModal(targetId, 'overview');
    },
    onBridgeTransit: (cmpVal) => {
      if (!cmpVal?.liveGeometry?.separation_AU) return;
      const distM = Math.max(1000, cmpVal.liveGeometry.separation_AU * auM);
      const label = `${cmpVal.profileA.name} ↔ ${cmpVal.profileB.name}`;
      engine.bus.publish({
        distance_m: distM,
        destLabel: label,
        activeWorkspace: 'transit',
        transitIntent: buildTransitIntentFromTimeflow({ destLabel: label, distance_m: distM }),
      });
      toast(`Loaded ${cmpVal.profileA.name} ↔ ${cmpVal.profileB.name} into Transit`);
    },
  });

  function runWhatIfScenario(sc) {
    if (!sc) return;
    stopLoop();
    pendingRestoreSession = null;
    nbodyPresetId = sc.presetId || 'inner-solar-1pn';
    simMode = 'sandbox';
    // Build initial activeSim without starting Worker yet so Worker INIT receives the already-mutated simMirror
    initNBodySystem(nbodyPresetId, { applyHints: false, syncWorker: false });
    if (sc.targetId && activeSim) selectedId = sc.targetId;
    if (sc.mutation?.spawnRogue) {
      rogueCounter += 1;
      const rDist = 1.65 * auM;
      const vCirc = Math.sqrt(constants.GM_sun.value / rDist) * 0.92;
      const rogue = {
        id: `rogue-${rogueCounter}`,
        name: `Rogue Brown Dwarf #${rogueCounter}`,
        kind: 'planet',
        radius_m: 7.2e7,
        gm_m3s2: 15 * (constants.GM_jupiter?.value ?? 1.266865e17),
        colorHex: '#F43F5E',
        rVec: [rDist * Math.cos(1.1), rDist * Math.sin(1.1), 0.12 * rDist],
        vVec: [-vCirc * Math.sin(1.1), vCirc * Math.cos(1.1), -1200],
      };
      nbody.addHypotheticalBody(activeSim, rogue);
      selectedId = rogue.id;
    } else if (activeSim && (sc.mutation?.massMult || sc.mutation?.speedMult)) {
      nbody.mutateBodyState(activeSim, selectedId, {
        massMult: sc.mutation.massMult ?? null,
        speedMult: sc.mutation.speedMult ?? null,
      });
    }
    if (activeSim) {
      activeSim.isHypothetical = true;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      showPredictedArc = true;
      recomputePredictedArcs();
      startOrSyncWorker();
    }
    followSelected = false;
    focusCameraSmoothly('solar-overview', { focusId: 'sun', zoomLevel: 'overview' });
    clock.setSpeed(sc.recommendedSpeed || 2629800, { autoPlay: true });
    if (isVisible) startLoop();
    populateSelectors();
    renderSnapshot(true);
    toast(sc.warning);
  }

  discoveryCtrl = createTimeflowDiscoveryController({
    hostDocument: container.ownerDocument ?? (typeof document !== 'undefined' ? document : null),
    stageEl,
    inspector,
    assetRegistry: engine.assetRegistry ?? null,
    getProfilesMap: () => engine.timeflowProfiles?.getProfilesMap?.() ?? {},
    formatDuration: (s) => engine.units.formatDuration(s),
    getCatalog: () => {
      const snap = latestNBodyRes?.value ?? latestSnapshotValue;
      const list = [...ephemeris.listBodies()];
      if (snap?.bodies) {
        const seen = new Set(list.map((b) => b.id));
        for (const id of Object.keys(snap.bodies)) {
          if (!seen.has(id)) list.push(getBodyMetaSafe(id, snap));
        }
      }
      return list;
    },
    getTours: () => engine.timeflowDiscovery?.listTours?.() ?? [],
    getWhatIfScenarios: () => engine.timeflowDiscovery?.listWhatIfScenarios?.() ?? [],
    measureDistance: (idA, idB) => {
      const ep = accumulator.getEpoch();
      const { mainRes } = evaluateActiveGeometry(ep);
      return engine.timeflowDiscovery?.measurePairwiseDistance({ idA, idB, snapshot: mainRes.value, simMode }) ?? null;
    },
    onVisitTourStop: (stop) => {
      if (!stop) return;
      if (stop.jdTdb) {
        stopLoop();
        pendingRestoreSession = null;
        trailBuffer.clear();
        clock.jumpToEpoch(stop.jdTdb, { setAsStartEpoch: false, keepPlayState: false });
        scrubAnchorJD = stop.jdTdb;
        syncDateJumpInput();
      }
      if (simMode !== 'ephemeris') switchSimMode('ephemeris');
      selectedId = stop.bodyId;
      if (stop.refId) referenceId = stop.refId;
      followSelected = true;
      if (stop.camPreset) {
        focusCameraSmoothly(stop.camPreset, { focusId: stop.bodyId, zoomLevel: stop.zoomLevel || 'closeup' });
      } else {
        focusCameraSmoothly(`zoom-${stop.zoomLevel || 'closeup'}`, { focusId: stop.bodyId, zoomLevel: stop.zoomLevel || 'closeup' });
      }
      engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
      populateSelectors();
      renderSnapshot(false);
    },
    onOpenInfo: (targetId) => openContextMenuSummaryModal(targetId, 'overview'),
    onDrawBeam: (nextA, nextB) => {
      selectedId = nextA;
      referenceId = nextB;
      showRefBeam = true;
      followSelected = false;
      focusCameraSmoothly('solar-overview', { focusId: 'sun', zoomLevel: 'overview' });
      engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId });
      populateSelectors();
      renderSnapshot(false);
    },
    onBridgeTransit: (distData) => {
      const distM = Math.max(1000, distData.distance_m);
      const label = `${distData.nameA} ↔ ${distData.nameB}`;
      engine.bus.publish({
        distance_m: distM,
        destLabel: label,
        activeWorkspace: 'transit',
        transitIntent: buildTransitIntentFromTimeflow({ destLabel: label, distance_m: distM }),
      });
      toast(`Loaded ${distData.nameA} ↔ ${distData.nameB} (${distData.distance_AU.toFixed(3)} AU) into Transit`);
    },
    onLaunchWhatIf: runWhatIfScenario,
    onFocusBody: (targetId) => {
      if (!ephemeris.getBody(targetId)) return;
      selectBodyId(targetId, { render: true });
      focusCameraSmoothly('zoom-closeup', { focusId: targetId, zoomLevel: 'closeup' });
      toast(`Focused ${getBodyMetaSafe(targetId).name}`);
    },
    onCompareBody: (targetId) => {
      if (!ephemeris.getBody(targetId)) return;
      openObjectComparisonLab(targetId);
    },
    onJumpEpoch: ({ jdTdb, bodyId }) => {
      if (typeof jdTdb === 'number' && Number.isFinite(jdTdb)) {
        stopLoop();
        pendingRestoreSession = null;
        trailBuffer.clear();
        clock.jumpToEpoch(jdTdb, { setAsStartEpoch: false, keepPlayState: false });
        scrubAnchorJD = jdTdb;
        syncDateJumpInput();
      }
      if (simMode !== 'ephemeris') switchSimMode('ephemeris');
      if (bodyId && ephemeris.getBody(bodyId)) {
        selectedId = bodyId;
        followSelected = true;
        focusCameraSmoothly('zoom-approach', { focusId: bodyId, zoomLevel: 'approach' });
        engine.bus.publish({ tfBodyId: selectedId });
        populateSelectors();
      }
      renderSnapshot(false);
    },
    onRestoreReal: () => {
      switchSimMode('ephemeris');
      clock.setSpeed(1, { autoPlay: true });
      syncToNow({ resetNBody: true, reason: 'restore-from-whatif' });
      toast(`Restored real ${ephemeris.listBodies().length}-body Solar System Ephemeris`);
    },
  });
  const textureManager = createTextureManager({
    initialTier: gfxTier,
    onStatusChange: () => {
      updateRendererBadges(renderer.getDiagnostics());
      if (isVisible && !textureRedrawQueued && typeof queueMicrotask === 'function') {
        textureRedrawQueued = true;
        queueMicrotask(() => {
          textureRedrawQueued = false;
          renderer.draw();
        });
      }
    },
  });
  textureManager.setVenusRadar(venusRadar);
  renderer.setTextureProvider(textureManager);
  renderer.setTrailBuffer(trailBuffer);
  if (gfxTierEl) gfxTierEl.value = gfxTier;
  updateRendererBadges(renderer.getDiagnostics());

  function getBodyMetaSafe(id, snapVal = null) {
    const cat = ephemeris.getBody(id);
    if (cat) return cat;
    const dyn = snapVal?.bodies?.[id];
    if (dyn) {
      return {
        id: dyn.id ?? id,
        name: dyn.name ?? id,
        kind: dyn.kind ?? 'planet',
        radius_m: dyn.radius_m ?? 69911000,
        gm_m3s2: dyn.gm_m3s2 ?? 0,
        colorHex: dyn.colorHex ?? '#F43F5E',
        isArtificial: Boolean(dyn.isArtificial),
        parentId: dyn.parentId ?? 'sun',
        propagator: dyn.propagator ?? integrator,
        sourceRef: dyn.sourceRef ?? 'Hypothetical Sandbox',
        qualityTag: 'HYPOTHETICAL_MODEL',
      };
    }
    return {
      id,
      name: id,
      kind: 'planet',
      radius_m: 6.371e6,
      gm_m3s2: 0,
      colorHex: '#38BDF8',
      isArtificial: false,
      parentId: 'sun',
      propagator: integrator,
      sourceRef: 'Simulation',
      qualityTag: 'NUMERICAL_SIM',
    };
  }

  function recordTrailsFromSnapshot(snapVal) {
    if (!showTrails || !snapVal?.bodies) return;
    trailBuffer.ensureContext({
      frameOrigin,
      simMode,
      presetId: simMode === 'ephemeris' ? null : nbodyPresetId,
    });
    const minStepSq = scaleMode === 'local' ? 1e12 : 4e18;
    const epochNum = snapVal.splitEpoch ? snapVal.splitEpoch.jdInt + snapVal.splitEpoch.dayFrac : (snapVal.jdTdb ?? 0);
    for (const [id, st] of Object.entries(snapVal.bodies)) {
      if (st?.rVec) trailBuffer.pushPoint(id, st.rVec, epochNum, minStepSq);
    }
  }

  function stopWorker({ invalidateGeneration = false } = {}) {
    if (invalidateGeneration) simGeneration += 1;
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Ignore mock worker errors
      }
    }
    worker = null;
    workerReady = false;
    workerBusy = false;
  }

  function startOrSyncWorker() {
    if (typeof Worker !== 'function' || !activeSim) {
      workerReady = false;
      return;
    }
    try {
      if (!worker) {
        worker = new Worker('./workers/timeflow-worker.js', { type: 'module' });
        worker.onmessage = (event) => {
          const msg = event.data ?? {};
          if (msg.generation !== undefined && msg.generation !== simGeneration) {
            return; // Drop stale packet from prior reset/mode generation
          }
          if (typeof msg.reqId === 'number' && msg.reqId < minExpectedWorkerReqId) {
            return; // Drop superseded in-flight step packet from before an explicit mutation/spawn
          }
          if (msg.type === 'SNAPSHOT' && msg.snap?.value) {
            workerBusy = false;
            workerReady = true;
            latestNBodyRes = msg.snap;
            if (msg.simMirror) {
              activeSim = nbody.importStateMirror(msg.simMirror);
              activeSim.presetId = nbodyPresetId;
            }
            lastStepStats = msg.stepInfo ?? lastStepStats;
            lastWorkerStepThrottled = Boolean(msg.stepInfo?.throttled);
            const splitSrc = msg.snap.value.splitEpoch ?? msg.snap.value.jdTdb;
            if (clock.getSnapshot().mode === CLOCK_MODES.PLAYBACK) {
              clock.syncEpochRaw(splitSrc);
            }
            const curClk = clock.getSnapshot();
            textureManager.setEpoch({ jdTdb: curClk.jdTdb, splitEpoch: curClk.tdbSplit, snapshot: msg.snap.value });
            if (msg.stepInfo?.actualAdvanced_s === 0 || (++predictedStepTick % 12 === 0)) {
              recomputePredictedArcs();
              renderer.setPredictedPaths(latestPredictedPaths);
            }
            recordTrailsFromSnapshot(msg.snap.value);
            renderer.setSnapshot(msg.snap.value);
            const wConv = clock.getSnapshot().utcConversion;
            const wYrTag = wConv.utcOrUt1.calendar.year < 1 ? `${wConv.utcOrUt1.calendar.astronomicalYearLabel} ` : '';
            overlayEpochEl.textContent = `${wConv.utcOrUt1.scaleLabel} ${wYrTag}${formatIsoStamp(wConv.utcOrUt1.iso, { includeSeconds: true })}`;
            const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (nowMs - lastUiRefreshMs >= 90 || clock.getSnapshot().paused) {
              lastUiRefreshMs = nowMs;
              populateSelectors();
              renderSnapshot(false);
            }
          } else if (msg.type === 'ERROR') {
            workerBusy = false;
            workerReady = false;
            toast(`N-Body Worker fallback: ${msg.message || 'using synchronized main thread'}`);
          }
        };
        worker.onerror = () => {
          // Keeps the last mirrored activeSim seamlessly instead of resetting to stale INIT
          stopWorker();
        };
      }
      simGeneration += 1;
      const initReqId = ++workerReqId;
      minExpectedWorkerReqId = initReqId;
      const mirror = nbody.exportStateMirror(activeSim);
      worker.postMessage({
        type: 'INIT',
        reqId: initReqId,
        generation: simGeneration,
        constants: {
          G: { value: constants.G.value },
          c: { value: constants.c.value },
          AU: { value: constants.AU.value },
          day_s: { value: constants.day_s.value },
          R_sun: { value: constants.R_sun?.value ?? 695700000 },
        },
        simMirror: mirror,
        splitEpoch: mirror.splitEpoch,
        jdTdb: mirror.jdTdb,
        integrator: activeSim.integrator,
        dt_s: activeSim.dt_s,
        include1PN: activeSim.include1PN,
        isHypothetical: activeSim.isHypothetical,
        presetId: activeSim.presetId,
        presetName: activeSim.presetName,
        frameOrigin,
      });
      workerReady = true;
    } catch {
      stopWorker();
    }
  }

  function initNBodySystem(presetId = nbodyPresetId, { applyHints = false, syncWorker = true } = {}) {
    nbodyPresetId = presetId;
    const presetMeta = nbody.presets.find((p) => p.id === presetId) ?? nbody.presets[0];
    const splitEp = clock.getSnapshot().tdbSplit;
    if (applyHints && typeof presetMeta.default1PN === 'boolean') {
      include1PN = presetMeta.default1PN;
    }
    activeSim = nbody.createSimulationFromPreset(presetId, splitEp, {
      integrator,
      include1PN,
      isHypothetical: simMode === 'sandbox' || Boolean(presetMeta.hypothetical),
    });
    trailBuffer.clear();
    trailBuffer.ensureContext({ frameOrigin, simMode, presetId: nbodyPresetId });
    lastStepStats = { substepsUsed: 0, requestedDeltaSim_s: 0, actualAdvanced_s: 0, achievedRatio: 1, throttled: false };
    lastWorkerStepThrottled = false;
    latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
    recordTrailsFromSnapshot(latestNBodyRes.value);

    const activeIds = Object.keys(latestNBodyRes.value.bodies);
    if (!latestNBodyRes.value.bodies[selectedId]) {
      selectedId = presetMeta.focusId && latestNBodyRes.value.bodies[presetMeta.focusId]
        ? presetMeta.focusId
        : (activeIds.find((id) => id !== 'sun') ?? activeIds[0] ?? 'earth');
    }
    if (!latestNBodyRes.value.bodies[referenceId]) {
      referenceId = latestNBodyRes.value.bodies.sun ? 'sun' : (activeIds[0] ?? 'sun');
    }
    if (applyHints && presetMeta.viewPresetHint) {
      if (presetMeta.viewPresetHint === 'solar-overview' || presetMeta.viewPresetHint === 'outer-system') {
        followSelected = false;
      } else {
        followSelected = true;
      }
      renderer.camera.applyPreset(presetMeta.viewPresetHint, { focusId: selectedId });
      scaleMode = renderer.camera.state.scaleMode;
    }
    nbodyPresetEl.value = nbodyPresetId;
    nbodyIntegratorEl.value = integrator;
    recomputePredictedArcs();
    if (syncWorker) startOrSyncWorker();
    populateSelectors();
  }

  function stepNBody(deltaSim_s) {
    if (!activeSim) initNBodySystem(nbodyPresetId);
    if (worker && workerReady) {
      worker.postMessage({ type: 'STEP', reqId: ++workerReqId, generation: simGeneration, deltaSim_s, maxSubsteps: 240, frameOrigin });
      return lastStepStats;
    }
    const stepInfo = nbody.stepSimulation(activeSim, deltaSim_s, { maxSubsteps: 240 });
    lastStepStats = stepInfo;
    lastWorkerStepThrottled = Boolean(stepInfo?.throttled);
    latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
    clock.syncEpochRaw(latestNBodyRes.value.splitEpoch ?? latestNBodyRes.value.jdTdb);
    recomputePredictedArcs();
    recordTrailsFromSnapshot(latestNBodyRes.value);
    renderSnapshot(false);
    return stepInfo;
  }

  function switchSimMode(nextMode) {
    if (!['ephemeris', 'nbody', 'sandbox'].includes(nextMode)) return;
    const prevMode = simMode;
    simMode = nextMode;
    if (simMode === 'ephemeris') {
      stopWorker({ invalidateGeneration: true });
      latestPredictedPaths = null;
      trailBuffer.clear();
      trailBuffer.ensureContext({ frameOrigin, simMode: 'ephemeris', presetId: null });
      if (!ephemeris.getBody(selectedId)) selectedId = 'earth';
      if (!ephemeris.getBody(referenceId)) referenceId = 'sun';
      populateSelectors();
      renderSnapshot(true);
      return;
    }
    const needFreshInit =
      !activeSim ||
      prevMode === 'ephemeris' ||
      (prevMode === 'sandbox' && nextMode === 'nbody');
    if (needFreshInit) {
      initNBodySystem(nbodyPresetId, { applyHints: prevMode === 'ephemeris' && !followSelected });
    } else if (simMode === 'sandbox' && activeSim) {
      trailBuffer.ensureContext({ frameOrigin, simMode: 'sandbox', presetId: nbodyPresetId });
      activeSim.isHypothetical = true;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      if (worker && workerReady) {
        worker.postMessage({ type: 'CONFIG', reqId: ++workerReqId, generation: simGeneration, isHypothetical: true, frameOrigin });
      }
    }
    renderSnapshot(true);
  }

  function formatSpeedTag(accSt, syncStatus) {
    if (syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC) return 'OUT OF SYNC';
    if (syncStatus === CLOCK_SYNC_STATUS.RESYNCING) return 'RESYNCING...';
    const absM = Math.abs(accSt.speed);
    let core;
    if (absM === 0) core = '0x';
    else if (absM < 3600) core = `${absM >= 10 ? absM.toFixed(0) : absM}x`;
    else if (Math.abs(absM - 3600) < 1) core = '1 hr/s';
    else if (Math.abs(absM - 86400) < 10) core = '1 day/s';
    else if (Math.abs(absM - 604800) < 100) core = '1 wk/s';
    else if (Math.abs(absM - 2629800) < 1000) core = '1 mo/s';
    else if (absM < 3.15576e9) core = `${(absM / 31557600).toFixed(2)} yr/s`;
    else if (absM < 3.15576e13) core = `${(absM / 31557600).toExponential(1)} yr/s`;
    else core = `${(absM / 3.15576e13).toFixed(2)} Myr/s`;
    if (accSt.paused || absM === 0) return `PAUSED · ${core}`;
    if (syncStatus === CLOCK_SYNC_STATUS.LIVE) return `LIVE · ${core}`;
    return `${accSt.direction < 0 ? 'REV' : 'PLAYBACK'} · ${core}`;
  }

  function populateStaticControls() {
    speedPillsEl.innerHTML = SPEED_PILLS.map(
      (p) => `<button type="button" class="pill-btn" data-tfspeed="${p.mult}">${escapeHtml(p.label)}</button>`,
    ).join('');

    eventPillsEl.innerHTML = QUICK_EPOCHS.map(
      (ev) => `<button type="button" class="pill-btn" data-tfevent="${ev.id}">${escapeHtml(ev.label)}</button>`,
    ).join('');

    scalePillsEl.innerHTML = TIMEFLOW_SCALE_MODES.map(
      (m) => `<button type="button" class="pill-btn" data-tfscale="${m.id}" title="${escapeHtml(m.summary)}">${escapeHtml(m.label)}</button>`,
    ).join('');

    const camPresets = [
      { id: 'solar-overview', label: 'Solar Overview' },
      { id: 'top-down', label: 'Top-Down Ecliptic' },
      { id: 'edge-on', label: 'Edge-On Inclination' },
      { id: 'outer-system', label: 'Outer Solar System' },
      { id: 'earth-moon', label: 'Earth-Moon' },
      { id: 'jovian-system', label: 'Jovian Moons' },
      { id: 'saturn-rings', label: 'Saturn Rings' },
    ];
    camPillsEl.innerHTML = camPresets.map(
      (c) => `<button type="button" class="pill-btn" data-tfcam="${c.id}">${escapeHtml(c.label)}</button>`,
    ).join('');

    if (zoomLevelsEl) {
      zoomLevelsEl.innerHTML = ZOOM_LEVELS.map(
        (z) => `<button type="button" class="pill-btn" data-tfzoom="${z.id}">${escapeHtml(z.label)}</button>`,
      ).join('');
    }

    filterPillsEl.innerHTML = EXPLORER_FILTERS.map(
      (f) => `<button type="button" class="pill-btn" data-tffilter="${f.id}">${escapeHtml(f.label)}</button>`,
    ).join('');

    nbodyPresetEl.innerHTML = nbody.presets.map(
      (p) => `<option value="${p.id}" ${p.id === nbodyPresetId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`,
    ).join('');
  }

  function populateSelectors() {
    const activeList = simMode === 'ephemeris' || !latestNBodyRes?.value?.bodies
      ? ephemeris.listBodies()
      : Object.values(latestNBodyRes.value.bodies).map((st) => getBodyMetaSafe(st.id, latestNBodyRes.value));

    const byIdMap = new Map(activeList.map((b) => [b.id, b]));
    const matched = filterCatalogBodies(activeList, {
      query: searchQuery,
      filter: activeFilter,
      favouriteIds,
      byIdMap,
      getSearchBlob: (id) => {
        if (searchBlobCache.has(id)) return searchBlobCache.get(id);
        if (!engine.timeflowProfiles?.hasProfile?.(id)) return '';
        const pr = engine.timeflowProfiles.buildObjectProfile(id, { simMode }).value;
        const blob = `${pr.overview.classification} ${pr.overview.summary} ${pr.discoveryExploration.explorationMissions.join(' ')}`;
        searchBlobCache.set(id, blob);
        return blob;
      },
    });
    const dropdownList = matched.some((b) => b.id === selectedId)
      ? matched
      : [...matched, ...(byIdMap.get(selectedId) ? [byIdMap.get(selectedId)] : [])];

    const countVal = searchQuery.trim() || activeFilter === 'fav' ? matched.length : dropdownList.length;
    countLblEl.textContent = String(countVal);
    bodySelectEl.innerHTML = dropdownList
      .map((b) => `<option value="${b.id}" ${b.id === selectedId ? 'selected' : ''}>${favouriteIds.has(b.id) ? '★ ' : ''}${escapeHtml(b.name)} (${escapeHtml(b.kind)})</option>`)
      .join('');
    refSelectEl.innerHTML = activeList
      .map((b) => `<option value="${b.id}" ${b.id === referenceId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
      .join('');

    renderExplorerStrip({
      resultsEl: searchResultsEl,
      hierarchyEl: hierarchyBarEl,
      selectedId,
      allBodies: activeList,
      filteredBodies: matched,
      query: searchQuery,
      filter: activeFilter,
      favouriteIds,
      onPickBody: (nextId) => {
        selectBodyId(nextId, { render: true });
      },
      onFocusBody: (nextId) => {
        selectedId = nextId;
        followSelected = true;
        focusCameraSmoothly('closeup-selected', { focusId: nextId, zoomLevel: 'closeup' });
        engine.bus.publish({ tfBodyId: nextId });
        populateSelectors();
        renderSnapshot(false);
      },
    });
  }

  function updateButtonStates(statusSummary = null) {
    const st = accumulator.getState();
    const clockSnap = statusSummary ?? clock.getSnapshot();
    const playing = !st.paused && st.speed > 0;
    const isLive = clockSnap.mode === CLOCK_MODES.LIVE && clockSnap.syncStatus === CLOCK_SYNC_STATUS.LIVE && !st.paused;

    const playBtn = container.querySelector('#tf-play-btn');
    const revBtn = container.querySelector('#tf-rev-btn');
    playBtn.textContent = playing ? '❚❚ Pause' : '▶ Play';
    revBtn.className = `btn btn-sm ${st.direction < 0 ? 'btn-sr' : ''}`;
    revBtn.setAttribute('aria-pressed', String(st.direction < 0));

    returnLiveBtn.style.display = isLive ? 'none' : '';
    sessionBannerEl.style.display = pendingRestoreSession ? '' : 'none';
    if (pendingRestoreSession) {
      sessionSummaryEl.textContent = `Saved run: ${pendingRestoreSession.dateLabel || `JD ${Number(pendingRestoreSession.jdTdb).toFixed(2)}`} · ${pendingRestoreSession.bodyId || 'earth'} (${pendingRestoreSession.simMode || 'ephemeris'})`;
    }

    for (const btn of modeRowEl.querySelectorAll('[data-tfmode]')) {
      btn.className = `subtab-btn ${btn.dataset.tfmode === simMode ? 'active' : ''}`;
    }
    nbodyCardEl.style.display = simMode === 'ephemeris' ? 'none' : '';
    sandboxToolsEl.style.display = simMode === 'sandbox' ? '' : 'none';
    nbody1pnBtn.className = `pill-btn ${include1PN ? 'active active-sr' : ''}`;
    nbodyIntegratorEl.value = integrator;

    for (const btn of speedPillsEl.querySelectorAll('[data-tfspeed]')) {
      const m = Number(btn.dataset.tfspeed);
      const active = m === 0 ? !playing || st.speed === 0 : playing && Math.abs(st.speed - m) < 1e-6;
      btn.className = `pill-btn ${active ? 'active active-sr' : ''}`;
    }
    for (const btn of scalePillsEl.querySelectorAll('[data-tfscale]')) {
      btn.className = `pill-btn ${btn.dataset.tfscale === scaleMode ? 'active' : ''}`;
    }
    for (const btn of filterPillsEl.querySelectorAll('[data-tffilter]')) {
      btn.className = `pill-btn ${btn.dataset.tffilter === activeFilter ? 'active' : ''}`;
      if (btn.dataset.tffilter === 'fav') {
        btn.textContent = `★ Favourites (${favouriteIds.size})`;
      }
    }
    if (favCurBtnEl) {
      const isFav = favouriteIds.has(selectedId);
      favCurBtnEl.className = `btn btn-sm ${isFav ? 'btn-sr' : ''}`;
      favCurBtnEl.setAttribute('aria-pressed', String(isFav));
      favCurBtnEl.textContent = isFav ? '★ Favourited' : '☆ Fav';
    }
    if (searchClearEl) {
      searchClearEl.style.display = searchQuery.trim() ? '' : 'none';
    }
    container.querySelector('#tf-origin-helio').className = `pill-btn ${frameOrigin === 'helio' ? 'active' : ''}`;
    container.querySelector('#tf-origin-ssb').className = `pill-btn ${frameOrigin === 'ssb' ? 'active active-sr' : ''}`;
    container.querySelector('#tf-tog-orbits').className = `pill-btn ${showOrbits ? 'active' : ''}`;
    togTrailsBtn.className = `pill-btn ${showTrails ? 'active' : ''}`;
    if (togIsolateBtn) togIsolateBtn.className = `pill-btn ${isolateOrbit ? 'active active-sr' : ''}`;
    if (togPredictBtn) togPredictBtn.className = `pill-btn ${showPredictedArc ? 'active active-sr' : ''}`;
    if (togFollowBtn) {
      togFollowBtn.className = `pill-btn ${followSelected ? 'active active-sr' : ''}`;
      togFollowBtn.setAttribute('aria-pressed', String(followSelected));
      togFollowBtn.textContent = followSelected ? 'Tracking ✓' : 'Track Object';
    }
    if (freeFlightBtn) {
      const isFree = explorationCamera?.getMode() === 'free-flight';
      freeFlightBtn.className = `pill-btn ${isFree ? 'active active-exact' : ''}`;
      freeFlightBtn.setAttribute('aria-pressed', String(isFree));
      freeFlightBtn.textContent = isFree ? 'Free Flight ✓' : 'Free Flight';
    }
    const catalogList = ephemeris.listBodies();
    const activeBodyKeys = latestNBodyRes?.value?.bodies && simMode !== 'ephemeris'
      ? catalogList.filter((b) => latestNBodyRes.value.bodies[b.id])
      : catalogList;
    explorationControls?.setDestinations?.(activeBodyKeys, selectedId);
    explorationControls?.syncUI();
    moonExplorer?.render?.({ force: false });
    if (overlayTrackEl) {
      overlayTrackEl.style.display = followSelected ? '' : 'none';
      if (followSelected) {
        const trackMeta = getBodyMetaSafe(selectedId, latestNBodyRes?.value ?? latestSnapshotValue);
        overlayTrackEl.textContent = `TRACKING · ${trackMeta.name.toUpperCase()}`;
      }
    }
    contextMenu?.refresh?.();
    if (zoomLevelsEl) {
      const curZoom = renderer.camera.state.zoomLevel;
      for (const btn of zoomLevelsEl.querySelectorAll('[data-tfzoom]')) {
        btn.className = `pill-btn ${btn.dataset.tfzoom === curZoom ? 'active active-sr' : ''}`;
      }
    }
    for (const btn of container.querySelectorAll('[data-tffocusbar]')) {
      const f = btn.dataset.tffocusbar;
      const active = f === 'solar-overview'
        ? renderer.camera.state.viewPreset === 'solar-overview' && renderer.camera.state.focusId === 'sun'
        : renderer.camera.state.focusId === f;
      btn.className = `pill-btn ${active ? 'active' : ''}`;
    }
    container.querySelector('#tf-tog-labels').className = `pill-btn ${showLabels ? 'active' : ''}`;
    container.querySelector('#tf-tog-beam').className = `pill-btn ${showRefBeam ? 'active' : ''}`;
    if (togConstellationsBtn) {
      togConstellationsBtn.className = `pill-btn ${showConstellations ? 'active active-sr' : ''}`;
    }
    if (togVenusRadarBtn) {
      togVenusRadarBtn.className = `pill-btn ${venusRadar ? 'active active-warn' : ''}`;
    }
    if (gfxTierEl) gfxTierEl.value = gfxTier;
    for (const btn of analysisTabsEl.querySelectorAll('[data-tfanalysistab]')) {
      btn.className = `subtab-btn ${btn.dataset.tfanalysistab === activeAnalysisTab ? 'active' : ''}`;
    }
  }

  function applyChaosOffset(yearsFromJ2000) {
    chaosYearOffset = Math.max(-4.5e9, Math.min(1.0e10, Number(yearsFromJ2000) || 0));
    if (chaosYearOffset === 0) {
      latestChaosProfile = null;
      renderer.setChaosProfile(null);
    } else {
      const res = timeflowAnalysis.evaluateSecularChaos(chaosYearOffset);
      latestChaosProfile = res.value;
      renderer.setChaosProfile(latestChaosProfile);
    }
    renderSnapshot(false);
  }

  function syncToNow({ resetNBody = true, reason = 'sync-to-now' } = {}) {
    pendingRestoreSession = null;
    chaosYearOffset = 0;
    latestChaosProfile = null;
    renderer.setChaosProfile(null);
    const res = clock.syncToNow({ reason });
    const snap = clock.getSnapshot();
    scrubAnchorJD = snap.jdTdb;
    scrubSliderEl.value = '0';
    scrubLblEl.textContent = '+0.00 yr';
    customSpeedInputEl.value = '1x';
    syncDateJumpInput(snap.utcConversion);
    if (res.jumped) trailBuffer.clear();
    if (simMode !== 'ephemeris' && resetNBody) {
      initNBodySystem(nbodyPresetId, { applyHints: false });
    }
    persistSessionSnapshot(CLOCK_MODES.LIVE);
    renderSnapshot(true);
    if (isVisible) startLoop();
    return snap;
  }

  function returnToLive() {
    return syncToNow({ resetNBody: true, reason: 'return-to-live' });
  }

  function resetCameraOnly() {
    cancelExplorationLoop();
    explorationNavigation?.clearStatus();
    explorationCamera?.stopMovement();
    followSelected = false;
    explorationCamera?.setMode('orbit', { snapshot: latestNBodyRes?.value ?? latestSnapshotValue, preservePose: false });
    renderer.camera.applyPreset('solar-overview');
    scaleMode = renderer.camera.state.scaleMode;
    engine.bus.publish({ tfScaleMode: scaleMode });
    renderSnapshot(false);
    toast('Camera restored to Solar Overview (clock unchanged)');
  }

  function resetSimulation({ target = null } = {}) {
    const chosenTarget = target ?? resetTargetEl?.value ?? 'live';
    pendingRestoreSession = null;
    simMode = 'ephemeris';
    stopWorker();
    trailBuffer.clear();
    chaosYearOffset = 0;
    latestChaosProfile = null;
    renderer.setChaosProfile(null);
    showRetarded = false;
    selectedId = 'earth';
    referenceId = 'sun';
    frameOrigin = 'helio';
    activeFilter = 'all';
    followSelected = false;
    renderer.camera.applyPreset('solar-overview');
    scaleMode = renderer.camera.state.scaleMode;

    const resetRes = clock.resetSimulation({ target: chosenTarget === 'start' ? 'start-epoch' : 'live' });
    const snap = clock.getSnapshot();
    scrubAnchorJD = snap.jdTdb;
    scrubSliderEl.value = '0';
    scrubLblEl.textContent = '+0.00 yr';
    customSpeedInputEl.value = '1x';
    syncDateJumpInput(snap.utcConversion);

    populateSelectors();
    engine.bus.publish({
      tfBodyId: selectedId,
      tfReferenceId: referenceId,
      tfScaleMode: scaleMode,
      tfFrameOrigin: frameOrigin,
    });
    persistSessionSnapshot(snap.mode);
    renderSnapshot(true);
    if (isVisible && !snap.paused) startLoop();
    return resetRes;
  }

  function restoreSavedSession() {
    if (!pendingRestoreSession) return null;
    const saved = pendingRestoreSession;
    pendingRestoreSession = null;
    clock.restoreSession(saved);
    selectedId = saved.bodyId || selectedId;
    referenceId = saved.refId || referenceId;
    frameOrigin = saved.frameOrigin === 'ssb' ? 'ssb' : 'helio';
    scaleMode = saved.scaleMode || scaleMode;
    followSelected = scaleMode === 'local';
    renderer.camera.setState({ scaleMode });
    if (saved.simMode && saved.simMode !== simMode) {
      if (saved.nbodyPresetId) nbodyPresetId = saved.nbodyPresetId;
      switchSimMode(saved.simMode);
    }
    const snap = clock.getSnapshot();
    scrubAnchorJD = snap.jdTdb;
    scrubSliderEl.value = '0';
    scrubLblEl.textContent = '+0.00 yr';
    customSpeedInputEl.value = `${snap.speed}x`;
    syncDateJumpInput(snap.utcConversion);
    populateSelectors();
    renderSnapshot(true);
    if (isVisible && !snap.paused) startLoop();
    toast(`Restored saved simulation (${formatIsoStamp(snap.utcConversion.utcOrUt1.iso, { includeSeconds: false })})`);
    return snap;
  }

  function dismissSavedSession() {
    pendingRestoreSession = null;
    persistSessionSnapshot(CLOCK_MODES.LIVE);
    renderSnapshot(false);
    toast('Discarded old snapshot; synchronized to LIVE real time');
  }

  function jumpToCatalogEvent(ev) {
    if (!ev) return;
    stopLoop();
    pendingRestoreSession = null;
    chaosYearOffset = 0;
    latestChaosProfile = null;
    renderer.setChaosProfile(null);
    trailBuffer.clear();
    clock.jumpToEpoch(ev.jdTdb, { setAsStartEpoch: true, keepPlayState: false });
    scrubAnchorJD = ev.jdTdb;
    scrubSliderEl.value = '0';
    scrubLblEl.textContent = '+0.00 yr';
    if (ev.bodyId) selectedId = ev.bodyId;
    if (ev.refId) referenceId = ev.refId;
    if (ev.camPreset) {
      followSelected = ev.camPreset !== 'solar-overview' && ev.camPreset !== 'outer-system';
      renderer.camera.applyPreset(ev.camPreset, { focusId: selectedId });
    }
    scaleMode = renderer.camera.state.scaleMode;
    syncDateJumpInput();
    engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
    if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
    persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
    populateSelectors();
    renderSnapshot(true);
    toast(`Jumped to ${ev.title}`);
  }

  function renderAnalysisPanel(tdbSplit, yrDelta) {
    const effectiveChaosY = chaosYearOffset !== 0 ? chaosYearOffset : (Math.abs(yrDelta) > 3000 ? yrDelta : 0);
    if (effectiveChaosY !== 0 && chaosYearOffset === 0) {
      latestChaosProfile = timeflowAnalysis.evaluateSecularChaos(effectiveChaosY).value;
    } else if (chaosYearOffset === 0) {
      latestChaosProfile = null;
    }
    renderer.setChaosProfile(latestChaosProfile);

    if (activeAnalysisTab === 'events') {
      const staticKey = `events:${eventCategoryFilter}`;
      if (lastStaticAnalysisKey === staticKey) return;
      lastStaticAnalysisKey = staticKey;
      const categories = [
        { id: 'all', label: 'All (10)' },
        { id: 'alignment', label: 'Alignments' },
        { id: 'flyby', label: 'Close Flybys' },
        { id: 'comet', label: 'Comets' },
        { id: 'impact', label: 'Impacts' },
        { id: 'interstellar', label: 'Interstellar' },
        { id: 'reference', label: 'Reference' },
      ];
      const evList = timeflowAnalysis.listEvents({ category: eventCategoryFilter });
      analysisBadgeEl.innerHTML = `<span class="overlay-chip exact">${evList.length} Documented</span>`;
      analysisBodyEl.innerHTML = `
        <div class="pill-row" id="tf-evcat-row" style="margin-bottom:8px;">
          ${categories.map((c) => `<button type="button" class="pill-btn ${c.id === eventCategoryFilter ? 'active' : ''}" data-tfevcat="${c.id}">${escapeHtml(c.label)}</button>`).join('')}
        </div>
        <div class="bench-list">
          ${evList.map((ev) => `
            <div class="bench-row">
              <div class="bench-top">
                <span class="bench-title">${escapeHtml(ev.title)}</span>
                <div class="btn-row">
                  <span class="overlay-chip">${escapeHtml(ev.dateLabel)}</span>
                  <button type="button" class="btn btn-sm btn-primary" data-tfeventjump="${escapeHtml(ev.id)}">Jump &rarr;</button>
                </div>
              </div>
              <div class="metric-sub">${escapeHtml(ev.summary)} <span class="mono">(${escapeHtml(ev.sourceRef)})</span></div>
            </div>
          `).join('')}
        </div>
      `;
      for (const btn of analysisBodyEl.querySelectorAll('[data-tfevcat]')) {
        btn.addEventListener('click', () => {
          eventCategoryFilter = btn.dataset.tfevcat;
          renderAnalysisPanel(tdbSplit, yrDelta);
        });
      }
      for (const btn of analysisBodyEl.querySelectorAll('[data-tfeventjump]')) {
        btn.addEventListener('click', () => {
          const ev = timeflowAnalysis.listEvents().find((x) => x.id === btn.dataset.tfeventjump);
          jumpToCatalogEvent(ev);
        });
      }
      return;
    }

    if (activeAnalysisTab === 'alignments') {
      lastStaticAnalysisKey = '';
      const scanRes = timeflowAnalysis.scanAlignments(tdbSplit);
      const scan = scanRes.value;
      analysisBadgeEl.innerHTML = '';
      analysisBadgeEl.appendChild(inspector.makeBadgeButton(scanRes, 'Planetary Alignment Scanner'));
      const closest = scan.geocentricPairings[0];
      const oppText = scan.oppositions.length ? scan.oppositions.map((o) => `${o.name} (${o.elongation_deg.toFixed(1)}°)`).join(', ') : 'None (>165°)';
      const conjText = scan.solarConjunctions.length ? scan.solarConjunctions.map((c) => `${c.name} (${c.kind}, ${c.elongation_deg.toFixed(1)}°)`).join(', ') : 'None (<15°)';
      analysisBodyEl.innerHTML = `
        <div class="metric-grid" style="margin-bottom:8px;">
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Oppositions (~180°)</span></div>
            <div class="metric-value exact mono" style="font-size:12px;">${escapeHtml(oppText)}</div>
            <div class="metric-sub mono">Earth Hel. λ = ${scan.earthHelioLon_deg.toFixed(1)}°</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Solar Conjunctions (&lt;15°)</span></div>
            <div class="metric-value sr mono" style="font-size:12px;">${escapeHtml(conjText)}</div>
            <div class="metric-sub mono">Quadratures (~90°): ${scan.quadratures.length}</div>
          </div>
        </div>
        ${closest ? `
          <div class="callout ${closest.isCloseConjunction ? 'exact' : ''}" style="margin-bottom:8px;">
            <strong>Closest Apparent Sky Pair:</strong> ${escapeHtml(closest.nameA)} &ndash; ${escapeHtml(closest.nameB)} = <span class="mono">${closest.geocentricSep_deg.toFixed(3)}°</span>
            ${closest.isCloseConjunction ? ' <strong>(CLOSE CONJUNCTION &lt; 5°!)</strong>' : ''}
            <button id="tf-focus-pair-btn" type="button" class="btn btn-sm btn-sr" style="margin-left:8px;">Link Pair + Beam</button>
          </div>
        ` : ''}
        <div class="bench-list">
          ${scan.planetaryElongations.map((p) => `
            <div class="bench-row">
              <div class="bench-top">
                <span class="bench-title">${escapeHtml(p.name)} &middot; <span class="mono">${p.elongation_deg.toFixed(1)}°</span> solar elong.</span>
                <span class="overlay-chip">${escapeHtml(p.phaseTag)}</span>
              </div>
              <div class="metric-sub mono">Earth Dist ${p.geocentricDist_AU.toFixed(3)} AU &middot; Hel. r ${p.heliocentricDist_AU.toFixed(3)} AU &middot; λ_hel ${p.heliocentricLon_deg.toFixed(1)}°</div>
            </div>
          `).join('')}
        </div>
      `;
      const pairBtn = analysisBodyEl.querySelector('#tf-focus-pair-btn');
      if (pairBtn && closest) {
        pairBtn.addEventListener('click', () => {
          selectedId = closest.idA;
          referenceId = closest.idB;
          showRefBeam = true;
          engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
          populateSelectors();
          renderSnapshot(true);
          toast(`Linked ${closest.nameA} ↔ ${closest.nameB} (${closest.geocentricSep_deg.toFixed(2)}°)`);
        });
      }
      return;
    }

    if (activeAnalysisTab === 'resonances') {
      lastStaticAnalysisKey = '';
      const resObj = timeflowAnalysis.analyzeResonances(tdbSplit);
      const val = resObj.value;
      analysisBadgeEl.innerHTML = '';
      analysisBadgeEl.appendChild(inspector.makeBadgeButton(resObj, 'Orbital Resonance Analyzer'));
      analysisBodyEl.innerHTML = `
        <div class="bench-list">
          ${val.resonances.map((r) => `
            <div class="bench-row">
              <div class="bench-top">
                <span class="bench-title">${escapeHtml(r.title)}</span>
                <button type="button" class="btn btn-sm btn-primary" data-tfresfocus="${escapeHtml(r.id)}">Focus System</button>
              </div>
              <div class="metric-sub mono">${escapeHtml(r.ratioText)} &middot; Phase ${r.livePhase_deg.toFixed(1)}°</div>
              <div class="metric-sub">${escapeHtml(r.phaseLabel)} &mdash; ${escapeHtml(r.physicalNote)}</div>
            </div>
          `).join('')}
        </div>
      `;
      for (const btn of analysisBodyEl.querySelectorAll('[data-tfresfocus]')) {
        btn.addEventListener('click', () => {
          const item = val.resonances.find((x) => x.id === btn.dataset.tfresfocus);
          if (!item) return;
          selectedId = item.focusId;
          if (item.camPreset) {
            followSelected = item.camPreset !== 'solar-overview' && item.camPreset !== 'outer-system';
            renderer.camera.applyPreset(item.camPreset, { focusId: selectedId });
            scaleMode = renderer.camera.state.scaleMode;
          }
          engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
          populateSelectors();
          renderSnapshot(true);
          toast(`Focused ${item.title}`);
        });
      }
      return;
    }

    if (activeAnalysisTab === 'chaos') {
      const chaosKey = `chaos:${effectiveChaosY}`;
      if (lastStaticAnalysisKey === chaosKey) return;
      lastStaticAnalysisKey = chaosKey;
      const chaosRes = timeflowAnalysis.evaluateSecularChaos(effectiveChaosY);
      const ch = chaosRes.value;
      latestChaosProfile = ch.showChaosRings ? ch : null;
      renderer.setChaosProfile(latestChaosProfile);
      analysisBadgeEl.innerHTML = '';
      analysisBadgeEl.appendChild(inspector.makeBadgeButton(chaosRes, 'Secular Chaos & Solar Evolution'));
      const chaosPresets = [
        { y: 0, label: 'Present Sun' },
        { y: 1e5, label: '+100 kyr' },
        { y: 5e6, label: '+5 Myr (Lyapunov)' },
        { y: 1.5e7, label: '+15 Myr (360° Ring)' },
        { y: 1.1e9, label: '+1.1 Gyr Warm Sun' },
        { y: 5.4e9, label: '+5.4 Gyr Red Giant' },
        { y: 7.2e9, label: '+7.2 Gyr Tip-RGB' },
        { y: 8.0e9, label: '+8.0 Gyr C-O Dwarf' },
      ];
      analysisBodyEl.innerHTML = `
        <div class="pill-row" style="margin-bottom:8px;">
          ${chaosPresets.map((p) => `<button type="button" class="pill-btn ${Math.abs(effectiveChaosY - p.y) < 1 ? 'active active-sr' : ''}" data-tfchaos="${p.y}">${escapeHtml(p.label)}</button>`).join('')}
        </div>
        <div class="metric-grid" style="margin-bottom:8px;">
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Dynamical Phase Regime</span></div>
            <div class="metric-value ${ch.deterministicPhasesValid ? 'exact' : 'warn'} mono" style="font-size:12px;">${escapeHtml(ch.regimeId)}</div>
            <div class="metric-sub mono">Δθ spread ${ch.phaseSpread_deg.toFixed(1)}° &middot; e-folds ${ch.efolds.toFixed(2)}</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Sun (${escapeHtml(ch.solarPhase)})</span></div>
            <div class="metric-value gr mono" style="font-size:12px;">L = ${ch.solarLuminosity_L.toExponential(2)} L☉</div>
            <div class="metric-sub mono">Age ${ch.solarAge_Gyr.toFixed(2)} Gyr &middot; R = ${ch.solarRadius_R.toFixed(1)} R☉ (${ch.solarRadius_AU.toFixed(3)} AU) &middot; M = ${ch.solarMass_M.toFixed(2)} M☉</div>
          </div>
        </div>
        <div id="tf-chaos-callout" class="callout ${ch.showChaosRings ? 'warn' : 'exact'}">
          <strong>Secular Chaos &amp; Habitability Guard:</strong> ${ch.deterministicPhasesValid ? 'Inside deterministic planetary ephemeris horizon.' : 'Past Lyapunov horizon (~5 Myr): planetary dots dissolve into phase-uncertainty rings.'} ${escapeHtml(ch.innerOrbitNote)}
        </div>
      `;
      for (const btn of analysisBodyEl.querySelectorAll('[data-tfchaos]')) {
        btn.addEventListener('click', () => applyChaosOffset(Number(btn.dataset.tfchaos)));
      }
      return;
    }

    // activeAnalysisTab === 'relativity' (Causal Retarded Light-Time, Orbital Proper Time, IndexedDB v3 Bookmarks & Ephemeris Packs)
    lastStaticAnalysisKey = '';
    const obsId = referenceId !== selectedId ? referenceId : (selectedId === 'earth' ? 'sun' : 'earth');
    const customSnapArg = simMode === 'ephemeris' ? null : (latestNBodyRes?.value ?? null);
    const retRes = timeflowAnalysis.evaluateRetardedState(selectedId, obsId, tdbSplit, { customSnap: customSnapArg });
    const retVal = retRes.value;
    const propRes = timeflowAnalysis.evaluateOrbitalProperTime(selectedId, tdbSplit, { customSnap: customSnapArg });
    const propVal = propRes.value;
    const marsShap = timeflowAnalysis.evaluateEllipticalMarsShapiro(tdbSplit).value;

    analysisBadgeEl.innerHTML = '';
    analysisBadgeEl.appendChild(inspector.makeBadgeButton(retRes, 'Causal Retarded Light-Time & Proper Time'));
    analysisBodyEl.innerHTML = `
      <div class="btn-row" style="margin-bottom:8px;">
        <button id="tf-tog-retarded" type="button" class="pill-btn ${showRetarded ? 'active active-sr' : ''}">Show Optical Retarded Ring (t_emit)</button>
        <button id="tf-mars-shapiro-btn" type="button" class="btn btn-sm btn-exact">&rarr; Elliptical Mars Shapiro in Transit</button>
      </div>
      <div class="metric-grid" style="margin-bottom:8px;">
        <div class="metric-box">
          <div class="metric-top"><span class="metric-label">Causal Photon Emit (${escapeHtml(selectedId)} &larr; ${escapeHtml(obsId)})</span></div>
          <div class="metric-value sr mono" style="font-size:12px;">&minus;${engine.units.formatDuration(retVal.oneWayLightTime_s)}</div>
          <div class="metric-sub mono">Lead ${retVal.aberrationLead_km.toFixed(0)} km (${retVal.apparentAngularShift_arcsec.toFixed(2)}&Prime; optical shift) &middot; res ${retVal.convergenceResidual_s.toExponential(1)} s</div>
        </div>
        <div class="metric-box">
          <div class="metric-top"><span class="metric-label">Orbital Clock d&tau;/dt_TCB</span></div>
          <div class="metric-value gr mono" style="font-size:12px;">${propVal.orbitalRateVsTcb_usDay.toFixed(1)} &mu;s/d</div>
          <div class="metric-sub mono">vs Earth Geoid: ${propVal.diffOrbitalVsEarth_usDay >= 0 ? '+' : ''}${propVal.diffOrbitalVsEarth_usDay.toFixed(1)} &mu;s/d (Mars&ndash;Earth ${marsShap.phaseDeg.toFixed(1)}&deg;)${simMode !== 'ephemeris' && customSnapArg?.bodies?.[selectedId]?.properTimeDiff_s !== undefined ? ` &middot; &int;(d&tau;&minus;dt)=${(customSnapArg.bodies[selectedId].properTimeDiff_s * 1000).toFixed(4)} ms` : ''}</div>
        </div>
      </div>

      <div style="padding-top:8px;border-top:1px solid var(--border-subtle);margin-top:8px;">
        <ul class="guide-points">
          <li><strong>Timeline Bookmarks (IndexedDB v3):</strong> save any epoch, observer target, frame &amp; mode offline (excluded from JSON only when cleared) and jump back cleanly anytime.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:8px;flex-wrap:nowrap;">
          <input id="tf-bm-title" type="text" value="${escapeHtml(getBodyMetaSafe(selectedId).name)} @ JD ${retVal.jdObs.toFixed(1)}" aria-label="Bookmark title" />
          <button id="tf-save-bm-btn" type="button" class="btn btn-sm btn-primary">Save Bookmark</button>
        </div>
        <div id="tf-bm-list" class="bench-list" style="margin-bottom:10px;">
          ${savedBookmarks.length ? savedBookmarks.map((bm) => `
            <div class="bench-row">
              <div class="bench-top">
                <span class="bench-title">${escapeHtml(bm.title)}</span>
                <div class="btn-row">
                  <button type="button" class="btn btn-sm btn-sr" data-tfbmjump="${escapeHtml(bm.id)}">Load</button>
                  <button type="button" class="btn btn-sm" data-tfbmdel="${escapeHtml(bm.id)}">Del</button>
                </div>
              </div>
              <div class="metric-sub mono">JD ${Number(bm.jdTdb).toFixed(3)} &middot; ${escapeHtml(bm.bodyId)} &harr; ${escapeHtml(bm.refId)} &middot; ${escapeHtml(bm.simMode)}</div>
            </div>
          `).join('') : '<div class="muted-note">No saved timeline bookmarks yet.</div>'}
        </div>

        <ul class="guide-points">
          <li><strong>Custom Offline Ephemeris / TLE Packs:</strong> import JSON conic or TLE body packs locally into IndexedDB <span class="mono">v3</span> (zero internet requests), or load the built-in <span class="mono">2024 YR4-Ref</span> test NEA pack.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:8px;">
          <button id="tf-load-sample-pack" type="button" class="btn btn-sm btn-sr">+ Load Sample NEA Pack</button>
          <button id="tf-import-pack-btn" type="button" class="btn btn-sm">Import JSON Pack</button>
        </div>
        <ul class="guide-points">
          <li><strong>Offline Quick TLE / OMM Paste:</strong> paste a 2-line NORAD TLE (optional title line above) or CelesTrak CCSDS OMM JSON from clipboard to track fresh LEO orbits locally without internet access.</li>
        </ul>
        <div class="field" style="margin-bottom:8px;">
          <textarea id="tf-tle-paste" rows="3" placeholder="Paste 2-line TLE (1 ... / 2 ...) or CelesTrak OMM JSON" aria-label="Paste TLE or OMM JSON offline" style="font-size:11px;font-family:monospace;"></textarea>
          <div class="btn-row" style="margin-top:4px;">
            <button id="tf-tle-paste-btn" type="button" class="btn btn-sm btn-primary">Import TLE / OMM</button>
          </div>
        </div>
        <div id="tf-pack-list" class="bench-list">
          ${savedPacks.length ? savedPacks.map((pk) => `
            <div class="bench-row">
              <div class="bench-top">
                <span class="bench-title">${escapeHtml(pk.name)}</span>
                <button type="button" class="btn btn-sm" data-tfpackdel="${escapeHtml(pk.packId)}">Remove</button>
              </div>
              <div class="metric-sub mono">${pk.bodyCount} bodies &middot; ${escapeHtml(pk.sourceOrg)}</div>
            </div>
          `).join('') : '<div class="muted-note">No custom ephemeris packs loaded (36 built-in bodies active).</div>'}
        </div>
      </div>
    `;

    analysisBodyEl.querySelector('#tf-tog-retarded').addEventListener('click', () => {
      showRetarded = !showRetarded;
      if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState();
      renderSnapshot(false);
    });
    analysisBodyEl.querySelector('#tf-mars-shapiro-btn').addEventListener('click', () => {
      const m = timeflowAnalysis.evaluateEllipticalMarsShapiro(accumulator.getEpoch()).value;
      const phaseDeg = Math.max(0, Math.min(180, m.phaseDeg));
      engine.bus.publish({
        tfMarsPhaseDeg: phaseDeg,
        distance_m: m.dist_m,
        destLabel: `Mars Shapiro (${m.phaseDeg.toFixed(1)}° ellip.)`,
        activeWorkspace: 'transit',
        transitIntent: buildTransitIntentFromTimeflow({ marsPhaseDeg: phaseDeg }),
      });
      toast(`Sent 3D Earth–Mars phase (${m.phaseDeg.toFixed(1)}°, ${m.dist_AU.toFixed(3)} AU) to Transit Shapiro lab`);
    });
    analysisBodyEl.querySelector('#tf-save-bm-btn').addEventListener('click', async () => {
      const titleInput = analysisBodyEl.querySelector('#tf-bm-title');
      await saveCurrentBookmark(titleInput?.value);
    });
    for (const btn of analysisBodyEl.querySelectorAll('[data-tfbmjump]')) {
      btn.addEventListener('click', () => {
        const bm = savedBookmarks.find((x) => x.id === btn.dataset.tfbmjump);
        if (!bm) return;
        stopLoop();
        pendingRestoreSession = null;
        trailBuffer.clear();
        clock.jumpToEpoch(bm.jdTdb, { setAsStartEpoch: true, keepPlayState: false });
        scrubAnchorJD = bm.jdTdb;
        scrubSliderEl.value = '0';
        scrubLblEl.textContent = '+0.00 yr';
        selectedId = bm.bodyId || selectedId;
        referenceId = bm.refId || referenceId;
        scaleMode = bm.scaleMode || scaleMode;
        followSelected = scaleMode === 'local';
        frameOrigin = bm.frameOrigin || frameOrigin;
        if (bm.simMode && bm.simMode !== simMode) switchSimMode(bm.simMode);
        syncDateJumpInput();
        persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
        populateSelectors();
        renderSnapshot(true);
        toast(`Loaded bookmark: ${bm.title}`);
      });
    }
    for (const btn of analysisBodyEl.querySelectorAll('[data-tfbmdel]')) {
      btn.addEventListener('click', async () => {
        const delId = btn.dataset.tfbmdel;
        await runsStore?.removeTimeflowBookmark?.(delId);
        savedBookmarks = savedBookmarks.filter((x) => x.id !== delId);
        renderSnapshot(false);
      });
    }
    analysisBodyEl.querySelector('#tf-load-sample-pack').addEventListener('click', async () => {
      await importEphemerisPackObject({
        packId: 'sample-2024-yr4-pack',
        name: 'NEA Sample Pack (2024 YR4-Ref)',
        sourceOrg: 'Offline JPL Small-Body Reference Format',
        bodies: [
          {
            id: 'nea-2024yr4-ref',
            name: '2024 YR4 (Ref Conic)',
            kind: 'asteroid',
            parentId: 'sun',
            gm_m3s2: 1.0e5,
            mass_kg: 1.5e8,
            radius_m: 30,
            colorHex: '#FB7185',
            propagator: 'kepler-osculating',
            perturbationWarning: 'Sample imported offline Kepler NEA pack stored in IndexedDB v3; sensitive to planetary flyby perturbations.',
            elements: {
              epochJD: 2460676.5,
              a_AU: 2.515,
              e: 0.662,
              i_deg: 3.41,
              Omega_deg: 271.4,
              omega_deg: 134.3,
              M0_deg: 12.5,
            },
            qualityTag: 'MODEL_DEPENDENT',
            sourceRef: 'Offline Ephemeris Pack Sample',
          },
        ],
      });
    });
    analysisBodyEl.querySelector('#tf-import-pack-btn').addEventListener('click', () => packFileInputEl.click());
    analysisBodyEl.querySelector('#tf-tle-paste-btn').addEventListener('click', async () => {
      const raw = String(analysisBodyEl.querySelector('#tf-tle-paste')?.value || '').trim();
      if (!raw) {
        toast('Paste a 2-line TLE or CCSDS OMM JSON object first');
        return;
      }
      try {
        let customBody = null;
        if (raw.startsWith('{') || raw.startsWith('[')) {
          const parsedJson = JSON.parse(raw);
          const ommObj = Array.isArray(parsedJson) ? parsedJson[0] : parsedJson;
          const rec = engine.sgp4.parseOmm(ommObj);
          const nRevDay = Number(ommObj.MEAN_MOTION);
          const periodDays = Number.isFinite(nRevDay) && nRevDay > 0 ? 1 / nRevDay : null;
          const cleanName = String(ommObj.OBJECT_NAME || `NORAD ${rec.noradId}`).trim();
          const slug = String(ommObj.NORAD_CAT_ID || cleanName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'omm';
          customBody = {
            id: `tle-${slug}`,
            name: cleanName,
            kind: 'spacecraft',
            parentId: 'earth',
            gm_m3s2: 0,
            mass_kg: 1000,
            radius_m: 15,
            colorHex: '#38BDF8',
            propagator: 'sgp4-leo',
            maxValidDays: 14,
            omm: ommObj,
            elements: {
              epochJD: rec.epochJD,
              period_days: periodDays,
              e: rec.ecco,
              i_deg: Number(ommObj.INCLINATION),
            },
            qualityTag: 'MEASURED_EMPIRICAL',
            sourceRef: `Offline Pasted CCSDS OMM (NORAD ${rec.noradId})`,
          };
        } else {
          const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          const idx1 = lines.findIndex((s) => s.startsWith('1 ') && s.length >= 69);
          const line1 = idx1 >= 0 ? lines[idx1] : null;
          const line2 = idx1 >= 0 ? lines[idx1 + 1] : null;
          if (!line1 || !line2 || !line2.startsWith('2 ')) {
            throw new Error('Expected valid 69+ char TLE Line 1 ("1 ...") and Line 2 ("2 ...")');
          }
          const rec = engine.sgp4.parseTle(line1, line2, { strictChecksum: true });
          const titleLine = idx1 > 0 && !lines[idx1 - 1].startsWith('1 ') && !lines[idx1 - 1].startsWith('2 ')
            ? lines[idx1 - 1].replace(/^0\s+/, '').trim()
            : `NORAD #${rec.noradId}`;
          const slug = String(rec.noradId || titleLine).toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'tle';
          customBody = {
            id: `tle-${slug}`,
            name: titleLine,
            kind: 'spacecraft',
            parentId: 'earth',
            gm_m3s2: 0,
            mass_kg: 1000,
            radius_m: 15,
            colorHex: '#38BDF8',
            propagator: 'sgp4-leo',
            maxValidDays: 14,
            tle: { noradId: rec.noradId, epochJD: rec.epochJD, line1, line2 },
            qualityTag: 'MEASURED_EMPIRICAL',
            sourceRef: `Offline Pasted NORAD TLE #${rec.noradId}`,
          };
        }
        await importEphemerisPackObject({
          packId: `pasted-${customBody.id}`,
          name: `${customBody.name} (Offline SGP4)`,
          sourceOrg: customBody.sourceRef,
          bodies: [customBody],
        });
      } catch (err) {
        toast(`TLE/OMM import failed: ${err.message}`);
      }
    });
    for (const btn of analysisBodyEl.querySelectorAll('[data-tfpackdel]')) {
      btn.addEventListener('click', async () => {
        const pkId = btn.dataset.tfpackdel;
        const removed = savedPacks.find((x) => x.packId === pkId);
        await runsStore?.removeTimeflowPack?.(pkId);
        savedPacks = savedPacks.filter((x) => x.packId !== pkId);
        const remainingIds = new Set();
        for (const pk of savedPacks) {
          for (const b of pk.bodies ?? []) remainingIds.add(b.id);
        }
        const deletedIds = new Set();
        for (const b of removed?.bodies ?? []) {
          if (!remainingIds.has(b.id)) {
            ephemeris.unregisterCustomBody?.(b.id);
            deletedIds.add(b.id);
          }
        }
        if (deletedIds.has(selectedId)) selectedId = 'earth';
        if (deletedIds.has(referenceId)) referenceId = 'sun';
        if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId, { applyHints: false });
        populateSelectors();
        engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId });
        renderSnapshot(true);
        toast(`Removed pack: ${removed?.name ?? pkId}`);
      });
    }
  }

  function evaluateActiveGeometry(tdbSplit) {
    if (simMode === 'ephemeris') {
      const ephemRes = ephemeris.getAllStatesAtEpoch(tdbSplit, { frameOrigin });
      const relRes = ephemeris.evaluateRelativeGeometry(selectedId, referenceId, tdbSplit, { observerId: 'earth', frameOrigin });
      return { mainRes: ephemRes, relVal: relRes.value };
    }
    if (!activeSim) initNBodySystem(nbodyPresetId);
    const snapRes = latestNBodyRes ?? nbody.getSnapshot(activeSim, { frameOrigin });
    const val = snapRes.value;
    const s = val.bodies[selectedId] ?? Object.values(val.bodies)[0];
    const r = val.bodies[referenceId] ?? val.bodies.sun ?? Object.values(val.bodies)[0];
    const dx = s.rVec[0] - r.rVec[0];
    const dy = s.rVec[1] - r.rVec[1];
    const dz = s.rVec[2] - r.rVec[2];
    const distM = Math.hypot(dx, dy, dz);
    return {
      mainRes: snapRes,
      relVal: {
        distance_m: distM,
        distance_km: distM / 1000,
        distance_AU: distM / auM,
        oneWayLightTime_s: distM / constants.c.value,
      },
    };
  }

  let lastScaleExplainKey = null;
  let lastAnomalyKey = null;
  let lastBadgeKey = null;
  let lastNBodyHtml = null;
  let lastClockHtml = null;
  let lastInspectorHeadKey = null;
  let lastInspectorGridHtml = null;
  let lastCaveatHtml = null;

  function renderSnapshot(publishBus = false) {
    const statusSummary = clock.getStatusSummary();
    const stAcc = accumulator.getState();
    const tdbSplit = statusSummary.tdbSplit;
    const conv = statusSummary.utcConversion;
    const { mainRes, relVal } = evaluateActiveGeometry(tdbSplit);

    if (!mainRes.value.bodies[selectedId]) {
      selectedId = Object.keys(mainRes.value.bodies).find((k) => k !== 'sun') ?? Object.keys(mainRes.value.bodies)[0];
      populateSelectors();
    }
    if (!mainRes.value.bodies[referenceId]) {
      referenceId = mainRes.value.bodies.sun ? 'sun' : Object.keys(mainRes.value.bodies)[0];
      populateSelectors();
    }

    if (showRetarded) {
      const obsId = referenceId !== selectedId ? referenceId : (selectedId === 'earth' ? 'sun' : 'earth');
      try {
        latestRetardedOverlay = timeflowAnalysis.evaluateRetardedState(selectedId, obsId, tdbSplit, {
          customSnap: simMode === 'ephemeris' ? null : mainRes.value,
        }).value;
      } catch {
        latestRetardedOverlay = null;
      }
    } else {
      latestRetardedOverlay = null;
    }

    latestSnapshotValue = mainRes.value;
    textureManager.setEpoch({ jdTdb: conv.tdb.jd, splitEpoch: tdbSplit, snapshot: mainRes.value });
    if (followSelected && explorationCamera?.getMode() !== 'free-flight' && !renderer.camera.isAnimating()) {
      const metaF = getBodyMetaSafe(selectedId, mainRes.value);
      const fr = computeObjectFramingInfo(metaF, { scaleMode, fov_deg: renderer.camera.state.fov_deg });
      renderer.camera.setState({ focusId: selectedId, minDistance: fr.minDistAU }, { preserveTransition: true });
    }
    if (explorationCamera?.getMode() === 'free-flight') {
      explorationCamera.updateNearestReference(mainRes.value);
    }
    if (simMode !== 'ephemeris' && showPredictedArc && !latestPredictedPaths) {
      recomputePredictedArcs();
    }
    renderer.camera.setState({ scaleMode }, { preserveTransition: true });
    renderer.setOptions({
      orbits: showOrbits,
      trails: showTrails,
      labels: showLabels,
      refBeam: showRefBeam,
      isolateOrbit,
      predicted: showPredictedArc,
      predictedPaths: latestPredictedPaths,
      constellations: showConstellations,
      apsisMarkers: showApsisMarkers,
      filter: activeFilter,
      favourites: Array.from(favouriteIds),
      select: selectedId,
      ref: referenceId,
      simMode,
      isHypothetical: Boolean(mainRes.value.isHypothetical),
      retardedOverlay: latestRetardedOverlay,
    });
    renderer.setSnapshot(mainRes.value);
    updateRendererBadges(renderer.getDiagnostics());

    const parsedRegime = time.parseSpeedExpression(stAcc.speed).value;
    const activeScaleMeta = TIMEFLOW_SCALE_MODES.find((m) => m.id === scaleMode);

    const selStateCur = mainRes.value.bodies[selectedId];
    const jdTdb = conv.tdb.jd;
    const yrDelta = (jdTdb - 2451545.0) / 365.25;
    const calYearNum = conv.utcOrUt1.calendar.year;
    const outOfStandishWindow = simMode === 'ephemeris' && (calYearNum < -2999 || calYearNum > 3000 || Boolean(selStateCur?.outOfFitSpan));
    const modelLimitExceeded = Boolean(
      outOfStandishWindow ||
        parsedRegime.regime === 'lyapunov-chaos-envelope',
    );
    const fullStatus = clock.getStatusSummary({
      outOfFitSpan: outOfStandishWindow,
      chaosLimitExceeded: parsedRegime.regime === 'lyapunov-chaos-envelope',
    });

    scaleLabelEl.textContent = `${activeScaleMeta.label.toUpperCase()} · ${activeScaleMeta.summary}`;
    if (scaleExplainerEl && lastScaleExplainKey !== scaleMode) {
      lastScaleExplainKey = scaleMode;
      const explainMap = {
        enhanced: '<strong>Scale Honesty (Enhanced):</strong> 1:1 AU orbital geometry with magnified planetary disks so planets stay tappable across solar distances; switch to <em>True 1:1</em> for true physical emptiness.',
        physical: '<strong>Scale Honesty (True 1:1 Physical):</strong> zero disk inflation — bodies shrink to exact physical angular radii (&lt;2 px at solar overview) framed only by calibrated crosshair reticles.',
        log: '<strong>Scale Honesty (Log Radial):</strong> true 3D ecliptic directions preserved while compressing AU radii smoothly via r′ = 2.4·ln(1 + 2.2·r).',
        local: '<strong>Scale Honesty (Local Focus):</strong> origin shifted in Float64 onto the focused body for sub-kilometer lunar/LEO/Saturn ring exploration.',
        schematic: '<strong>Scale Honesty (Schematic):</strong> non-metric concentric orbital shells preserving angular phases and inclinations for layout clarity.',
      };
      scaleExplainerEl.innerHTML = explainMap[scaleMode] ?? scaleExplainerEl.innerHTML;
    }
    const overlayYearTag = conv.utcOrUt1.calendar.year < 1 ? `${conv.utcOrUt1.calendar.astronomicalYearLabel} ` : '';
    overlayEpochEl.textContent = `${conv.utcOrUt1.scaleLabel} ${overlayYearTag}${formatIsoStamp(conv.utcOrUt1.iso, { includeSeconds: true })}`;
    const throttleNote = simMode !== 'ephemeris' && lastStepStats?.throttled
      ? ` · CAPPED (${Math.round((lastStepStats.achievedRatio ?? 1) * 100)}%)`
      : '';
    overlaySpeedEl.textContent = `${formatSpeedTag(stAcc, fullStatus.syncStatus)}${throttleNote}`;
    overlaySpeedEl.className = `overlay-chip ${
      fullStatus.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC || (simMode !== 'ephemeris' && lastStepStats?.throttled)
        ? 'warn'
        : fullStatus.syncStatus === CLOCK_SYNC_STATUS.LIVE
          ? 'live'
          : fullStatus.syncStatus === CLOCK_SYNC_STATUS.REVERSE
            ? 'sr'
            : ''
    }`;

    syncPillEl.textContent = fullStatus.label;
    syncPillEl.className = `overlay-chip ${
      fullStatus.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC || modelLimitExceeded
        ? 'warn'
        : fullStatus.syncStatus === CLOCK_SYNC_STATUS.LIVE
          ? 'live'
          : fullStatus.syncStatus === CLOCK_SYNC_STATUS.REVERSE || fullStatus.syncStatus === CLOCK_SYNC_STATUS.PLAYBACK
            ? 'sr'
            : ''
    }`;

    const nextAnomalyKey = fullStatus.anomaly ? `${fullStatus.anomaly.code}:${fullStatus.anomaly.detail}` : '';
    if (nextAnomalyKey !== lastAnomalyKey) {
      lastAnomalyKey = nextAnomalyKey;
      if (fullStatus.anomaly) {
        syncAnomalyEl.style.display = '';
        syncAnomalyEl.innerHTML = `
          <div class="bench-top">
            <span><strong>Clock Synchronization Alert (${escapeHtml(fullStatus.anomaly.code)}):</strong> ${escapeHtml(fullStatus.anomaly.detail)}</span>
            <button id="tf-anomaly-resync-btn" type="button" class="btn btn-sm btn-primary">Resync Now</button>
          </div>
        `;
        syncAnomalyEl.querySelector('#tf-anomaly-resync-btn')?.addEventListener('click', () => {
          syncToNow({ resetNBody: true, reason: 'anomaly-resync' });
          toast('Re-synchronized to current device UTC clock');
        });
      } else {
        syncAnomalyEl.style.display = 'none';
        syncAnomalyEl.innerHTML = '';
      }
    }

    const validityTextMap = {
      validated: 'Validated Range',
      approximate: 'Approximate Span',
      extrapolated: 'Extrapolated Span',
      educational: 'Educational Visual',
      unavailable: 'Prediction Unavailable',
    };
    const selValStatus = selStateCur?.validityStatus;
    regimePillEl.textContent =
      simMode === 'sandbox'
        ? 'Hypothetical Sandbox'
        : simMode === 'nbody'
          ? lastStepStats?.throttled
            ? `N-Body (${integrator.toUpperCase()} · ${Math.round((lastStepStats.achievedRatio ?? 1) * 100)}% speed)`
            : `N-Body (${integrator.toUpperCase()})`
          : parsedRegime.regime === 'lyapunov-chaos-envelope'
            ? 'Chaos Limit (>5 Myr)'
            : selValStatus && validityTextMap[selValStatus]
              ? validityTextMap[selValStatus]
              : outOfStandishWindow
                ? 'Extrapolated Span'
                : 'Validated Range';
    framePillEl.textContent = frameOrigin === 'ssb' ? `SSB (${mainRes.value.ssbSunOffset_rSun.toFixed(2)} R☉ wob)` : 'HEJ2000 Helio';

    const nextBadgeKey = `${simMode}:${selectedId}:${nbodyPresetId}:${integrator}`;
    if (nextBadgeKey !== lastBadgeKey) {
      lastBadgeKey = nextBadgeKey;
      badgeHost.innerHTML = '';
      const badgeTitle = simMode === 'ephemeris' ? `TIMEFLOW Ephemeris (${selectedId})` : `TIMEFLOW ${simMode.toUpperCase()} (${nbodyPresetId})`;
      badgeHost.appendChild(inspector.makeBadgeButton(mainRes, badgeTitle));
    }

    if (simMode !== 'ephemeris') {
      const nVal = mainRes.value;
      const elapsedYr = (nVal.elapsedSim_s / 31557600).toFixed(3);
      const achPct = Math.round((lastStepStats?.achievedRatio ?? 1) * 100);
      const achRate = stAcc.speed * (lastStepStats?.achievedRatio ?? 1);
      const selProperDiff_ms = ((selStateCur?.properTimeDiff_s ?? 0) * 1000).toFixed(4);
      const throttleLine = lastWorkerStepThrottled
        ? `Capped at ${achPct}% (Req ${formatSpeedTag(stAcc, CLOCK_SYNC_STATUS.PLAYBACK).replace(/^[^·]+·\s*/, '')} -> Ach ${achRate.toExponential(1)}x)`
        : `Steps ${nVal.stepCount} · Δt=${elapsedYr} yr · ∫(dτ−dt)=${selProperDiff_ms} ms`;
      const nbHtml = `
        <div class="metric-box">
          <div class="metric-top"><span class="metric-label">Energy Drift ΔE/E₀</span></div>
          <div class="metric-value ${nVal.energyDriftRel < 1e-6 ? 'exact' : 'sr'} mono" style="font-size:12px;">${nVal.energyDriftRel.toExponential(2)}</div>
          <div class="metric-sub mono">Max ${nVal.maxEnergyDriftRel.toExponential(1)} · ${nVal.include1PN ? '+1PN GR' : 'Newtonian'}</div>
        </div>
        <div class="metric-box">
          <div class="metric-top"><span class="metric-label">Ang. Mom ΔL/L₀ &amp; ∫dτ</span></div>
          <div class="metric-value ${lastWorkerStepThrottled ? 'warn' : 'gr'} mono" style="font-size:12px;">${nVal.angularMomDriftRel.toExponential(2)}</div>
          <div class="metric-sub mono">${escapeHtml(throttleLine)}</div>
        </div>
      `;
      if (nbHtml !== lastNBodyHtml) {
        lastNBodyHtml = nbHtml;
        nbodyMetricsEl.innerHTML = nbHtml;
      }
    } else if (lastNBodyHtml !== '') {
      lastNBodyHtml = '';
      nbodyMetricsEl.innerHTML = '';
    }

    const driftSec = (fullStatus.clockDrift_ms || 0) / 1000;
    const syncDesc = fullStatus.mode === CLOCK_MODES.LIVE
      ? fullStatus.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC
        ? 'Desynchronized'
        : 'Device UTC Locked'
      : 'Playback Mode';
    const nextClockHtml = `
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Civil (${escapeHtml(conv.utcOrUt1.scaleLabel)})</span></div>
        <div class="metric-value mono" style="font-size:13px;">${escapeHtml(conv.utcOrUt1.iso)}</div>
        <div class="metric-sub mono">${escapeHtml(conv.utcOrUt1.calendar.astronomicalYearLabel)} · ΔT ≈ ${conv.utcOrUt1.deltaT_s.toFixed(2)} s · MJD ${time.splitEpochToMJD(tdbSplit).toFixed(3)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Dynamical TDB / JD</span></div>
        <div class="metric-value exact mono" style="font-size:13px;">JD ${jdTdb.toFixed(5)}</div>
        <div class="metric-sub mono">T = ${conv.tdb.julianCenturiesJ2000.toFixed(6)} cy · TDB−TT ${conv.tt.tdbMinusTt_s >= 0 ? '+' : ''}${(conv.tt.tdbMinusTt_s * 1000).toFixed(3)} ms</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Sync Telemetry</span></div>
        <div class="metric-value ${fullStatus.syncStatus === CLOCK_SYNC_STATUS.LIVE ? 'exact' : fullStatus.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC ? 'warn' : 'sr'} mono" style="font-size:13px;">${escapeHtml(syncDesc)}</div>
        <div class="metric-sub mono">${escapeHtml(formatSpeedTag(stAcc, fullStatus.syncStatus))} · Drift ${driftSec >= 0 ? '+' : ''}${driftSec.toFixed(2)} s</div>
      </div>
    `;
    if (nextClockHtml !== lastClockHtml) {
      lastClockHtml = nextClockHtml;
      clockGridEl.innerHTML = nextClockHtml;
    }

    const selMeta = getBodyMetaSafe(selectedId, mainRes.value);
    const selState = mainRes.value.bodies[selectedId];
    const dqMeta = accuracy.DATA_QUALITY_META[selMeta.qualityTag] ?? accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const beta = selState.speed_ms / constants.c.value;
    const gammaMinus1 = (beta * beta) / (Math.sqrt(Math.max(1e-18, 1 - beta * beta)) * (1 + Math.sqrt(Math.max(1e-18, 1 - beta * beta))));

    const headTexKey = selectedId === 'venus' && venusRadar ? 'venus-radar' : selectedId;
    const headTexInfo = TEXTURE_CATALOG[headTexKey];
    const headTexCheck = textureManager.evaluateTextureResolution?.(selectedId, 0, venusRadar);
    const surfChip = headTexCheck?.status === 'fallback'
      ? '<span class="overlay-chip warn" id="tf-surface-badge">PROCEDURAL FALLBACK</span>'
      : headTexInfo
        ? `<span class="overlay-chip live" id="tf-surface-badge">NASA MAP (${headTexInfo.width}px)</span>`
        : '<span class="overlay-chip" id="tf-surface-badge">PROCEDURAL SHADED</span>';

    const nextHeadKey = `${selectedId}:${simMode}:${selState.validityStatus ?? ''}:${dqMeta.label}:${selMeta.propagator}:${headTexCheck?.status ?? ''}:${venusRadar}`;
    if (nextHeadKey !== lastInspectorHeadKey) {
      lastInspectorHeadKey = nextHeadKey;
      const selValBadge = selState.validityStatus
        ? `<span class="overlay-chip ${selState.validityStatus === 'validated' ? 'live' : selState.validityStatus === 'approximate' ? 'sr' : 'warn'}">${escapeHtml(selState.validityStatus.toUpperCase())}</span>`
        : '';
      inspectorHeadEl.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(selMeta.name)}</span>
          <div class="btn-row">
            ${selValBadge}
            ${surfChip}
            <span class="overlay-chip" style="border-color:${dqMeta.colorHex};color:${dqMeta.colorHex};">${escapeHtml(dqMeta.label)} · ${escapeHtml(selMeta.kind)}</span>
          </div>
        </div>
        <div class="metric-sub">Propagator: <span class="mono">${escapeHtml(selMeta.propagator)}</span>${selMeta.isArtificial ? ' · <strong>Artificial Spacecraft</strong>' : ''} · ${escapeHtml(selMeta.sourceRef)}</div>
      `;
    }

    const elText = selState.elements
      ? `a=${Number(selState.elements.a_AU).toFixed(3)} AU · e=${Number(selState.elements.e).toFixed(4)} · i=${Number(selState.elements.i_deg).toFixed(2)}°`
      : selMeta.kind === 'star'
        ? `Spectral G2V · Radius ${(selMeta.radius_m / 1000).toFixed(0)} km`
        : selState.geocentricDist_km
          ? `Geocentric ${(selState.geocentricDist_km).toFixed(0)} km · λ=${selState.geocentricLon_deg.toFixed(1)}°`
          : selState.altitude_km !== undefined
            ? `Alt ${selState.altitude_km.toFixed(1)} km`
            : `N-Body ${mainRes.value.bodyCount ?? '-'} bodies · d=${relVal.distance_AU.toFixed(3)} AU`;

    const speedSub = selState.relSpeed_kms !== undefined
      ? `Parent-rel ${selState.relSpeed_kms.toFixed(3)} km/s · β=${beta.toExponential(2)}`
      : `β = ${beta.toExponential(3)} · (γ−1)=${gammaMinus1.toExponential(2)}`;

    const refMeta = getBodyMetaSafe(referenceId, mainRes.value);
    const nextInspectorGridHtml = `
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Heliocentric r</span></div>
        <div class="metric-value mono" style="font-size:13px;">${selState.heliocentricDist_AU.toFixed(4)} AU</div>
        <div class="metric-sub mono">${(selState.heliocentricDist_m / 1e6).toExponential(3)} Mm</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Speed v</span></div>
        <div class="metric-value sr mono" style="font-size:13px;">${selState.speed_kms.toFixed(3)} km/s</div>
        <div class="metric-sub mono">${speedSub}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Dist to ${escapeHtml(refMeta.name)}</span></div>
        <div class="metric-value gr mono" style="font-size:13px;">${relVal.distance_AU < 0.01 ? `${relVal.distance_km.toFixed(0)} km` : `${relVal.distance_AU.toFixed(4)} AU`}</div>
        <div class="metric-sub mono">1-way light: ${engine.units.formatDuration(relVal.oneWayLightTime_s)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Orbital Geometry</span></div>
        <div class="metric-value mono" style="font-size:12px;">R ${(selMeta.radius_m / 1000).toFixed(0)} km</div>
        <div class="metric-sub mono">${escapeHtml(elText)}</div>
      </div>
    `;
    if (nextInspectorGridHtml !== lastInspectorGridHtml) {
      lastInspectorGridHtml = nextInspectorGridHtml;
      inspectorGridEl.innerHTML = nextInspectorGridHtml;
    }

    const isWarn = Boolean(selState.outOfFitSpan || selMeta.perturbationWarning || simMode === 'sandbox' || scaleMode === 'schematic' || scaleMode === 'log');
    caveatBoxEl.className = `callout ${isWarn ? 'warn' : 'exact'}`;
    const texMetaKey = selectedId === 'venus' && venusRadar ? 'venus-radar' : selectedId;
    const texInfo = TEXTURE_CATALOG[texMetaKey];
    const projSel = renderer.getProjectedBodies?.()?.find((p) => p.body.id === selectedId);
    const resCheck = textureManager.evaluateTextureResolution?.(selectedId, (projSel?.drawR ?? 0) * 2, venusRadar);
    const resLimitHtml = resCheck && resCheck.status !== 'native'
      ? `<br/><strong>Close-Up Detail Disclosure:</strong> ${escapeHtml(resCheck.note)}`
      : '';
    const texProvHtml = texInfo
      ? `<br/><strong>Surface Map Provenance:</strong> ${escapeHtml(texInfo.note)} (${escapeHtml(texInfo.attribution)}, ${escapeHtml(texInfo.license)}).${resLimitHtml}`
      : resLimitHtml;
    const nextCaveatHtml = `<strong>Model &amp; Uncertainty Note:</strong> ${escapeHtml(selState.validityNote || selMeta.perturbationWarning || activeScaleMeta.summary)}${texProvHtml}`;
    if (nextCaveatHtml !== lastCaveatHtml) {
      lastCaveatHtml = nextCaveatHtml;
      caveatBoxEl.innerHTML = nextCaveatHtml;
    }

    if (infoDialog?.isOpen()) {
      const activeInfoId = infoDialog.getActiveBodyId() ?? selectedId;
      const { profileRes, textureNote } = buildInfoCenterProfile(activeInfoId, mainRes);
      if (profileRes) {
        infoDialog.update(profileRes, {
          tracking: followSelected && selectedId === activeInfoId,
          isFavourite: favouriteIds.has(activeInfoId),
          textureNote,
        });
      }
    }
    if (compareDialog?.isOpen()) {
      const { idA, idB } = compareDialog.getPair();
      const cmpRes = buildComparisonResult(idA, idB, mainRes);
      if (cmpRes) compareDialog.update(cmpRes);
    }
    discoveryCtrl?.refresh({ simMode });

    renderAnalysisPanel(tdbSplit, yrDelta);

    if (publishBus) {
      engine.bus.publish({
        tfEpochJD: jdTdb,
        tfSplitEpoch: { jdInt: tdbSplit.jdInt, dayFrac: tdbSplit.dayFrac },
        tfClockMode: fullStatus.mode,
        tfSyncStatus: fullStatus.syncStatus,
        tfSpeed: stAcc.speed,
      });
    }
    updateButtonStates(fullStatus);
    if (typeof syncTfAdaptive === 'function') {
      syncTfAdaptive({ mainRes, selMeta, selState, relVal, fullStatus, jdTdb, isoLabel: conv.utcOrUt1.iso });
    }
  }

  function stopLoop() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function tickNow(explicitWallMs = null, explicitPerfMs = null) {
    const tickRes = clock.tick(explicitWallMs, explicitPerfMs);
    if (tickRes.anomaly) {
      stopLoop();
      renderSnapshot(true);
      return tickRes;
    }
    if (!tickRes.changed && simMode === 'ephemeris') {
      return tickRes;
    }

    const snapClock = clock.getSnapshot();
    const conv = snapClock.utcConversion;
    const calYearTag = conv.utcOrUt1.calendar.year < 1 ? `${conv.utcOrUt1.calendar.astronomicalYearLabel} ` : '';

    if (tickRes.jumped) {
      trailBuffer.clear();
      if (simMode !== 'ephemeris') {
        initNBodySystem(nbodyPresetId, { applyHints: false });
      }
    }

    if (simMode === 'ephemeris') {
      const ephemRes = ephemeris.getAllStatesAtEpoch(snapClock.tdbSplit, { frameOrigin });
      textureManager.setEpoch({ jdTdb: conv.tdb.jd, splitEpoch: snapClock.tdbSplit, snapshot: ephemRes.value });
      recordTrailsFromSnapshot(ephemRes.value);
      renderer.setSnapshot(ephemRes.value);
      overlayEpochEl.textContent = `${conv.utcOrUt1.scaleLabel} ${calYearTag}${formatIsoStamp(conv.utcOrUt1.iso, { includeSeconds: true })}`;
      const nowPerf = explicitPerfMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const uiCadenceMs = prefersReducedMotion ? 1000 : snapClock.mode === CLOCK_MODES.LIVE ? 250 : 90;
      if (nowPerf - lastUiRefreshMs >= uiCadenceMs) {
        lastUiRefreshMs = nowPerf;
        renderSnapshot(snapClock.mode === CLOCK_MODES.LIVE);
      }
    } else if (tickRes.deltaSim_s !== 0) {
      if (worker && workerReady) {
        if (!workerBusy) {
          workerBusy = true;
          worker.postMessage({ type: 'STEP', reqId: ++workerReqId, generation: simGeneration, deltaSim_s: tickRes.deltaSim_s, maxSubsteps: 240, frameOrigin });
        }
      } else {
        if (!activeSim) initNBodySystem(nbodyPresetId);
        const stepInfo = nbody.stepSimulation(activeSim, tickRes.deltaSim_s, { maxSubsteps: 240 });
        lastStepStats = stepInfo;
        lastWorkerStepThrottled = Boolean(stepInfo?.throttled);
        latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
        if (snapClock.mode === CLOCK_MODES.PLAYBACK) {
          clock.syncEpochRaw(latestNBodyRes.value.splitEpoch ?? latestNBodyRes.value.jdTdb);
        }
        const nbStNow = clock.getSnapshot();
        textureManager.setEpoch({ jdTdb: nbStNow.jdTdb, splitEpoch: nbStNow.tdbSplit, snapshot: latestNBodyRes.value });
        recordTrailsFromSnapshot(latestNBodyRes.value);
        renderer.setSnapshot(latestNBodyRes.value);
        const nbConv = clock.getSnapshot().utcConversion;
        const nbYr = nbConv.utcOrUt1.calendar.year < 1 ? `${nbConv.utcOrUt1.calendar.astronomicalYearLabel} ` : '';
        overlayEpochEl.textContent = `${nbConv.utcOrUt1.scaleLabel} ${nbYr}${formatIsoStamp(nbConv.utcOrUt1.iso, { includeSeconds: true })}`;
        const nowPerf = explicitPerfMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (nowPerf - lastUiRefreshMs >= (prefersReducedMotion ? 1000 : 90)) {
          lastUiRefreshMs = nowPerf;
          renderSnapshot(false);
        }
      }
    }
    return tickRes;
  }

  function tick(nowMs) {
    const snap = clock.getSnapshot();
    if (snap.paused || !isVisible || snap.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC) {
      rafId = null;
      return;
    }
    const perfNow = typeof nowMs === 'number' && Number.isFinite(nowMs)
      ? nowMs
      : (typeof performance !== 'undefined' ? performance.now() : Date.now());

    // Battery-friendly adaptive 30fps cap in steady LIVE 1x mode (~33 ms); full 60fps in fast playback
    const isLiveSteady = snap.mode === CLOCK_MODES.LIVE && Math.abs(snap.speed - 1) < 1e-6;
    const minFrameMs = prefersReducedMotion ? 1000 : isLiveSteady ? 1000 / 30 : 0;
    if (minFrameMs > 0 && perfNow - lastLiveDrawPerfMs < minFrameMs - 1) {
      loopStats.liveThrottledFrames += 1;
      rafId = requestAnimationFrame(tick);
      return;
    }
    lastLiveDrawPerfMs = perfNow;
    loopStats.renderedFrames += 1;

    tickNow(null, perfNow);
    const nextSnap = clock.getSnapshot();
    if (!nextSnap.paused && isVisible && nextSnap.syncStatus !== CLOCK_SYNC_STATUS.OUT_OF_SYNC) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  }

  function startLoop() {
    stopLoop();
    const snap = clock.getSnapshot();
    if (snap.paused || !isVisible || snap.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC || typeof requestAnimationFrame !== 'function') {
      return;
    }
    rafId = requestAnimationFrame(tick);
  }

  populateStaticControls();
  populateSelectors();
  syncDateJumpInput();

  // Sync, Reset & Playback Event Bindings
  container.querySelector('#tf-sync-now-btn').addEventListener('click', () => {
    syncToNow({ resetNBody: true, reason: 'sync-to-now-btn' });
    toast('Synchronized atomically to live UTC (1x Real-Time)');
  });

  returnLiveBtn.addEventListener('click', () => {
    returnToLive();
    toast('Returned to live UTC synchronization (1x)');
  });

  container.querySelector('#tf-restore-session-btn').addEventListener('click', restoreSavedSession);
  container.querySelector('#tf-dismiss-restore-btn').addEventListener('click', dismissSavedSession);

  container.querySelector('#tf-reset-cam-btn').addEventListener('click', resetCameraOnly);
  container.querySelector('#tf-cam-reset-bar-btn').addEventListener('click', resetCameraOnly);

  container.querySelector('#tf-play-btn').addEventListener('click', () => {
    const st = accumulator.getState();
    if (st.paused) {
      const wasZeroSpeed = st.speed === 0;
      clock.resume();
      if (wasZeroSpeed) customSpeedInputEl.value = '1x';
      pendingRestoreSession = null;
      persistSessionSnapshot();
      renderSnapshot(true);
      startLoop();
    } else {
      clock.pause();
      stopLoop();
      persistSessionSnapshot();
      renderSnapshot(true);
    }
  });

  container.querySelector('#tf-rev-btn').addEventListener('click', () => {
    const nextDir = accumulator.getState().direction < 0 ? 1 : -1;
    pendingRestoreSession = null;
    clock.setDirection(nextDir);
    if (simMode !== 'ephemeris') recomputePredictedArcs();
    persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
    renderSnapshot(true);
    toast(nextDir < 0 ? 'Simulation running backward in time' : 'Simulation running forward in time');
  });

  container.querySelector('#tf-slower-btn').addEventListener('click', () => {
    const cur = accumulator.getState().speed || 1;
    const next = Math.max(0.01, cur / 4);
    pendingRestoreSession = null;
    clock.setSpeed(next, { autoPlay: !accumulator.getState().paused });
    customSpeedInputEl.value = `${next}x`;
    persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
    renderSnapshot(true);
  });

  container.querySelector('#tf-faster-btn').addEventListener('click', () => {
    const cur = accumulator.getState().speed || 1;
    const next = Math.min(3.15576e15, cur * 4);
    pendingRestoreSession = null;
    clock.setSpeed(next, { autoPlay: !accumulator.getState().paused });
    customSpeedInputEl.value = `${next.toExponential(2)}x`;
    persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
    renderSnapshot(true);
  });

  container.querySelector('#tf-reset-btn').addEventListener('click', () => {
    const chosen = resetTargetEl?.value ?? 'live';
    resetSimulation({ target: chosen });
    toast(chosen === 'start' ? 'Reset simulation to starting epoch' : 'Reset simulation to live real-world time (1x)');
  });

  for (const btn of modeRowEl.querySelectorAll('[data-tfmode]')) {
    btn.addEventListener('click', () => {
      switchSimMode(btn.dataset.tfmode);
      toast(`TIMEFLOW mode: ${btn.textContent}`);
    });
  }

  nbodyPresetEl.addEventListener('change', () => {
    initNBodySystem(nbodyPresetEl.value, { applyHints: true });
    renderSnapshot(true);
    toast(`Loaded N-Body preset: ${nbodyPresetEl.value}`);
  });

  nbodyIntegratorEl.addEventListener('change', () => {
    integrator = nbodyIntegratorEl.value;
    if (worker && workerReady) {
      worker.postMessage({ type: 'CONFIG', reqId: ++workerReqId, generation: simGeneration, integrator, include1PN, frameOrigin });
    } else if (activeSim) {
      activeSim.integrator = integrator;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      recomputePredictedArcs();
    }
    renderSnapshot(false);
  });

  nbody1pnBtn.addEventListener('click', () => {
    include1PN = !include1PN;
    if (worker && workerReady) {
      worker.postMessage({ type: 'CONFIG', reqId: ++workerReqId, generation: simGeneration, include1PN, frameOrigin });
    } else if (activeSim) {
      activeSim.include1PN = include1PN;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      recomputePredictedArcs();
    }
    renderSnapshot(false);
    toast(include1PN ? '1PN Solar GR precession enabled' : 'Pure Newtonian N-body forces');
  });

  nbodyResetBtn.addEventListener('click', () => {
    initNBodySystem(nbodyPresetId, { applyHints: false });
    renderSnapshot(true);
    toast('Reset N-Body initial state & trails');
  });

  const applySandboxMutation = (label, { massMult = null, speedMult = null } = {}) => {
    if (!activeSim) initNBodySystem(nbodyPresetId);
    try {
      trailBuffer.clear();
      // Keep main-thread activeSim synchronized immediately so UI, predictions & selection never lag Worker packets
      nbody.mutateBodyState(activeSim, selectedId, { massMult, speedMult });
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      recomputePredictedArcs();
      if (worker && workerReady) {
        const mutReqId = ++workerReqId;
        minExpectedWorkerReqId = mutReqId;
        worker.postMessage({ type: 'MUTATE', reqId: mutReqId, generation: simGeneration, bodyId: selectedId, massMult, speedMult, frameOrigin });
      }
      renderSnapshot(true);
      toast(`Sandbox (${selectedId}): ${label}`);
    } catch (err) {
      toast(err.message);
    }
  };

  container.querySelector('#tf-sb-mass-up').addEventListener('click', () => applySandboxMutation('Mass ×5', { massMult: 5 }));
  container.querySelector('#tf-sb-mass-down').addEventListener('click', () => applySandboxMutation('Mass ×0.2', { massMult: 0.2 }));
  container.querySelector('#tf-sb-vel-up').addEventListener('click', () => applySandboxMutation('Speed ×1.2', { speedMult: 1.2 }));
  container.querySelector('#tf-sb-vel-down').addEventListener('click', () => applySandboxMutation('Speed ×0.8', { speedMult: 0.8 }));

  container.querySelector('#tf-sb-spawn').addEventListener('click', () => {
    if (!activeSim) initNBodySystem(nbodyPresetId);
    try {
      rogueCounter += 1;
      const angle = (rogueCounter * 1.1) % (Math.PI * 2);
      const rDist = 1.65 * auM;
      const vCirc = Math.sqrt(constants.GM_sun.value / rDist) * 0.92;
      const rogueBody = {
        id: `rogue-${rogueCounter}`,
        name: `Rogue Brown Dwarf #${rogueCounter}`,
        kind: 'planet',
        radius_m: 7.2e7,
        gm_m3s2: 15 * (constants.GM_jupiter?.value ?? 1.266865e17),
        colorHex: '#F43F5E',
        rVec: [rDist * Math.cos(angle), rDist * Math.sin(angle), 0.12 * rDist],
        vVec: [-vCirc * Math.sin(angle), vCirc * Math.cos(angle), -1200],
      };
      trailBuffer.clear();
      nbody.addHypotheticalBody(activeSim, rogueBody);
      selectedId = rogueBody.id;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      recomputePredictedArcs();
      if (worker && workerReady) {
        const spawnReqId = ++workerReqId;
        minExpectedWorkerReqId = spawnReqId;
        worker.postMessage({ type: 'SPAWN', reqId: spawnReqId, generation: simGeneration, body: rogueBody, frameOrigin });
      }
      populateSelectors();
      renderSnapshot(true);
      toast(`Spawned ${rogueBody.name} (15 M_Jup) at 1.65 AU`);
    } catch (err) {
      toast(err.message);
    }
  });

  for (const btn of speedPillsEl.querySelectorAll('[data-tfspeed]')) {
    btn.addEventListener('click', () => {
      const m = Number(btn.dataset.tfspeed);
      pendingRestoreSession = null;
      clock.setSpeed(m, { autoPlay: m > 0 });
      if (m === 0) {
        stopLoop();
      } else {
        customSpeedInputEl.value = m === 1 ? '1x' : btn.textContent.trim();
        startLoop();
      }
      persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
      renderSnapshot(true);
    });
  }

  container.querySelector('#tf-apply-speed').addEventListener('click', () => {
    try {
      const parsed = time.parseSpeedExpression(customSpeedInputEl.value).value;
      pendingRestoreSession = null;
      clock.setDirection(parsed.multiplier < 0 ? -1 : 1);
      clock.setSpeed(Math.abs(parsed.multiplier), { autoPlay: Math.abs(parsed.multiplier) > 0 });
      if (simMode !== 'ephemeris') recomputePredictedArcs();
      if (Math.abs(parsed.multiplier) > 0) startLoop();
      else stopLoop();
      persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
      renderSnapshot(true);
      if (parsed.regime === 'lyapunov-chaos-envelope') {
        toast('Notice: >5 Myr rate exceeds Solar System Lyapunov chaos horizon');
      }
    } catch (err) {
      toast(err.message);
    }
  });

  container.querySelector('#tf-apply-date').addEventListener('click', () => {
    const raw = dateJumpInputEl.value.trim();
    try {
      let targetSplit;
      if (/^[+-]?\d+(\.\d+)?$/.test(raw) && Number(raw) > 100000) {
        targetSplit = time.createSplitEpoch(Number(raw));
      } else {
        const m = raw.match(/^([+-]?\d{1,10})-(\d{1,2})-(\d{1,2})(?:[\sT](\d{1,2}):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?)?$/);
        if (!m) throw new Error('Enter YYYY-MM-DD HH:MM or JD > 100000');
        targetSplit = time.calendarToSplitJD({
          year: Number(m[1]),
          month: Number(m[2]),
          day: Number(m[3]),
          hour: m[4] ? Number(m[4]) : 12,
          minute: m[5] ? Number(m[5]) : 0,
          second: m[6] ? Number(m[6]) : 0,
        });
      }
      stopLoop();
      pendingRestoreSession = null;
      trailBuffer.clear();
      clock.jumpToEpoch(targetSplit, { setAsStartEpoch: true, keepPlayState: false });
      scrubAnchorJD = time.splitEpochToJD(targetSplit);
      scrubSliderEl.value = '0';
      scrubLblEl.textContent = '+0.00 yr';
      syncDateJumpInput();
      if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
      persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
      renderSnapshot(true);
    } catch (err) {
      toast(err.message);
    }
  });

  scrubSliderEl.addEventListener('input', () => {
    const offsetDays = Number(scrubSliderEl.value);
    scrubLblEl.textContent = `${offsetDays >= 0 ? '+' : ''}${(offsetDays / 365.25).toFixed(2)} yr`;
    pendingRestoreSession = null;
    const baseSplit = time.createSplitEpoch(scrubAnchorJD);
    const targetSplit = time.advanceSplitEpoch(baseSplit, offsetDays * 86400);
    if (Math.abs(time.compareSplitEpochs(targetSplit, clock.getSnapshot().tdbSplit)) > 2) {
      trailBuffer.clear();
    }
    clock.jumpToEpoch(targetSplit, { setAsStartEpoch: false, keepPlayState: false });
    syncDateJumpInput();
    if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
    persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
    renderSnapshot(true);
  });

  for (const btn of eventPillsEl.querySelectorAll('[data-tfevent]')) {
    btn.addEventListener('click', () => {
      const ev = QUICK_EPOCHS.find((x) => x.id === btn.dataset.tfevent);
      if (!ev) return;
      if (ev.liveNow) {
        if (ev.body) selectedId = ev.body;
        if (ev.ref) referenceId = ev.ref;
        if (ev.preset === 'solar-overview' || ev.preset === 'outer-system') followSelected = false;
        else if (ev.body && ev.preset) followSelected = true;
        if (ev.preset) renderer.camera.applyPreset(ev.preset, { focusId: selectedId });
        scaleMode = renderer.camera.state.scaleMode;
        syncToNow({ resetNBody: true, reason: 'quick-live-target' });
        populateSelectors();
        renderSnapshot(true);
        toast(`Viewing ${ev.label} at live real-time epoch`);
        return;
      }
      stopLoop();
      pendingRestoreSession = null;
      trailBuffer.clear();
      clock.jumpToEpoch(ev.jd, { setAsStartEpoch: true, keepPlayState: false });
      scrubAnchorJD = ev.jd;
      scrubSliderEl.value = '0';
      scrubLblEl.textContent = '+0.00 yr';
      if (ev.body) selectedId = ev.body;
      if (ev.ref) referenceId = ev.ref;
      if (ev.preset === 'solar-overview' || ev.preset === 'outer-system') followSelected = false;
      else if (ev.body && ev.preset) followSelected = true;
      if (ev.preset) renderer.camera.applyPreset(ev.preset, { focusId: selectedId });
      scaleMode = renderer.camera.state.scaleMode;
      syncDateJumpInput();
      engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
      if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
      persistSessionSnapshot(CLOCK_MODES.PLAYBACK);
      populateSelectors();
      renderSnapshot(true);
      toast(`Jumped to ${ev.label}`);
    });
  }

  for (const btn of analysisTabsEl.querySelectorAll('[data-tfanalysistab]')) {
    btn.addEventListener('click', () => {
      activeAnalysisTab = btn.dataset.tfanalysistab;
      renderSnapshot(false);
    });
  }

  for (const btn of scalePillsEl.querySelectorAll('[data-tfscale]')) {
    btn.addEventListener('click', () => {
      const prevScaleMode = scaleMode;
      const prevDistance = renderer.camera.state.distance;
      scaleMode = btn.dataset.tfscale;
      renderer.camera.setState({ scaleMode }, { preserveTransition: explorationCamera?.getMode() === 'free-flight' });
      if (explorationCamera?.getMode() === 'free-flight') {
        explorationCamera.handleScaleModeChange(prevScaleMode, scaleMode, { snapshot: latestNBodyRes?.value ?? latestSnapshotValue });
      } else if (scaleMode === 'local') {
        followSelected = true;
        renderer.camera.applyPreset('focus-selected', computeFocusFramingOpts(selectedId));
      } else if (scaleMode === 'log') {
        followSelected = false;
        renderer.camera.setState({ focusId: 'sun', distance: 14 });
      } else if (scaleMode === 'schematic') {
        followSelected = false;
        renderer.camera.setState({ focusId: 'sun', distance: 18 });
      } else if (prevDistance < 0.1 || prevDistance > 12) {
        followSelected = false;
        renderer.camera.applyPreset('solar-overview');
      }
      engine.bus.publish({ tfScaleMode: scaleMode });
      renderSnapshot(false);
    });
  }

  for (const btn of camPillsEl.querySelectorAll('[data-tfcam]')) {
    btn.addEventListener('click', () => {
      const camId = btn.dataset.tfcam;
      const presetTargetBody =
        camId === 'saturn-rings'
          ? 'saturn'
          : camId === 'earth-moon'
            ? 'earth'
            : camId === 'jovian-system'
              ? 'jupiter'
              : null;
      if (camId === 'solar-overview' || camId === 'outer-system') {
        followSelected = false;
      } else if (presetTargetBody) {
        selectedId = presetTargetBody;
        followSelected = true;
        engine.bus.publish({ tfBodyId: selectedId });
        populateSelectors();
      }
      focusCameraSmoothly(camId, { focusId: selectedId });
    });
  }

  if (zoomLevelsEl) {
    for (const btn of zoomLevelsEl.querySelectorAll('[data-tfzoom]')) {
      btn.addEventListener('click', () => {
        const zId = btn.dataset.tfzoom;
        if (zId === 'overview') {
          followSelected = false;
          focusCameraSmoothly('solar-overview', { focusId: 'sun', zoomLevel: 'overview' });
        } else {
          followSelected = true;
          focusCameraSmoothly(`zoom-${zId}`, { focusId: selectedId, zoomLevel: zId });
        }
      });
    }
  }

  for (const btn of container.querySelectorAll('[data-tffocusbar]')) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tffocusbar;
      if (target === 'solar-overview') {
        followSelected = false;
        focusCameraSmoothly('solar-overview', { focusId: 'sun' });
        toast('Solar Overview camera');
        return;
      }
      selectedId = target;
      followSelected = true;
      focusCameraSmoothly('closeup-selected', { focusId: target });
      engine.bus.publish({ tfBodyId: target });
      populateSelectors();
      renderSnapshot(false);
    });
  }

  container.querySelector('#tf-closeup-btn')?.addEventListener('click', () => {
    followSelected = true;
    focusCameraSmoothly('closeup-selected', { focusId: selectedId });
    toast(`Close-up: ${getBodyMetaSafe(selectedId, latestNBodyRes?.value).name}`);
  });

  togFollowBtn?.addEventListener('click', () => {
    followSelected = !followSelected;
    if (followSelected) {
      setExplorationMode('follow');
    } else if (explorationCamera?.getMode() === 'follow') {
      setExplorationMode('orbit');
    }
    renderSnapshot(false);
    toast(followSelected ? `Tracking active: ${getBodyMetaSafe(selectedId, latestNBodyRes?.value ?? latestSnapshotValue).name}` : 'Object tracking released');
  });

  freeFlightBtn?.addEventListener('click', () => {
    const nextMode = explorationCamera?.getMode() === 'free-flight' ? 'follow' : 'free-flight';
    setExplorationMode(nextMode);
  });

  contextBtnEl?.addEventListener('click', () => {
    if (contextMenu?.isOpen()) {
      contextMenu.close({ restoreFocus: false });
      return;
    }
    openContextMenuForSelected();
  });

  const applyDrawerUi = (key, open) => {
    drawerStates[key] = Boolean(open);
    const bodyEl = container.querySelector(`#tf-drawer-${key}`);
    const toggleBtn = container.querySelector(`[data-tfdrawer="${key}"]`);
    if (bodyEl) bodyEl.style.display = drawerStates[key] ? '' : 'none';
    if (toggleBtn) {
      toggleBtn.textContent = drawerStates[key] ? 'Collapse' : 'Expand';
      toggleBtn.setAttribute('aria-expanded', String(drawerStates[key]));
    }
  };

  for (const btn of container.querySelectorAll('[data-tfdrawer]')) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.tfdrawer;
      applyDrawerUi(key, !drawerStates[key]);
    });
  }

  compactUiBtn?.addEventListener('click', () => {
    compactUi = !compactUi;
    for (const k of ['controls', 'telemetry', 'analysis']) {
      applyDrawerUi(k, !compactUi);
    }
    compactUiBtn.setAttribute('aria-pressed', String(compactUi));
    compactUiBtn.textContent = compactUi ? 'Expand All' : 'Fold Panels';
  });

  for (const btn of filterPillsEl.querySelectorAll('[data-tffilter]')) {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.tffilter;
      populateSelectors();
      renderSnapshot(false);
    });
  }

  searchInputEl?.addEventListener('input', () => {
    searchQuery = String(searchInputEl.value ?? '');
    populateSelectors();
    updateButtonStates();
  });

  searchClearEl?.addEventListener('click', () => {
    searchQuery = '';
    if (searchInputEl) searchInputEl.value = '';
    populateSelectors();
    updateButtonStates();
  });

  favCurBtnEl?.addEventListener('click', () => {
    const meta = getBodyMetaSafe(selectedId, latestNBodyRes?.value ?? latestSnapshotValue);
    if (favouriteIds.has(selectedId)) favouriteIds.delete(selectedId);
    else favouriteIds.add(selectedId);
    persistFavourites();
    populateSelectors();
    renderSnapshot(false);
    toast(favouriteIds.has(selectedId) ? `Saved ${meta.name} to Favourites ★` : `Removed ${meta.name} from Favourites`);
  });

  bodySelectEl.addEventListener('change', () => {
    selectBodyId(bodySelectEl.value, { render: true });
    if (contextMenu?.isOpen()) contextMenu.setBodyId(selectedId);
  });

  refSelectEl.addEventListener('change', () => {
    referenceId = refSelectEl.value;
    engine.bus.publish({ tfReferenceId: referenceId });
    renderSnapshot(false);
  });

  const setFrameOrigin = (nextOrigin) => {
    if (frameOrigin === nextOrigin) return;
    frameOrigin = nextOrigin;
    trailBuffer.clear();
    trailBuffer.ensureContext({ frameOrigin, simMode, presetId: simMode === 'ephemeris' ? null : nbodyPresetId });
    if (simMode !== 'ephemeris') {
      if (worker && workerReady) {
        worker.postMessage({ type: 'CONFIG', reqId: ++workerReqId, generation: simGeneration, frameOrigin });
      } else if (activeSim) {
        latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
        recomputePredictedArcs();
      }
    }
    engine.bus.publish({ tfFrameOrigin: frameOrigin });
    if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState();
    renderSnapshot(false);
  };

  container.querySelector('#tf-origin-helio').addEventListener('click', () => setFrameOrigin('helio'));
  container.querySelector('#tf-origin-ssb').addEventListener('click', () => setFrameOrigin('ssb'));

  container.querySelector('#tf-tog-orbits').addEventListener('click', () => { showOrbits = !showOrbits; if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState(); renderSnapshot(false); });
  togTrailsBtn.addEventListener('click', () => { showTrails = !showTrails; if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState(); renderSnapshot(false); });
  clearTrailsBtn.addEventListener('click', () => { trailBuffer.clear(); renderer.draw(); toast('Cleared trail buffers'); });
  togIsolateBtn?.addEventListener('click', () => {
    isolateOrbit = !isolateOrbit;
    if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState();
    renderSnapshot(false);
    toast(isolateOrbit ? 'Isolated orbit path around active body' : 'Showing all catalog orbits');
  });
  togPredictBtn?.addEventListener('click', () => {
    showPredictedArc = !showPredictedArc;
    recomputePredictedArcs();
    renderSnapshot(false);
  });
  container.querySelector('#tf-tog-labels').addEventListener('click', () => { showLabels = !showLabels; if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState(); renderSnapshot(false); });
  container.querySelector('#tf-tog-beam').addEventListener('click', () => { showRefBeam = !showRefBeam; if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState(); renderSnapshot(false); });
  togConstellationsBtn?.addEventListener('click', () => {
    showConstellations = !showConstellations;
    persistGfxPrefs();
    if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState();
    renderSnapshot(false);
  });
  togVenusRadarBtn?.addEventListener('click', () => {
    venusRadar = !venusRadar;
    textureManager.setVenusRadar(venusRadar);
    persistGfxPrefs();
    renderSnapshot(false);
  });
  gfxTierEl?.addEventListener('change', () => {
    visualTierMgr.set(gfxTierEl.value);
    gfxTier = visualTierMgr.get();
    renderer.setTier(gfxTier);
    persistGfxPrefs();
    updateRendererBadges(renderer.getDiagnostics());
    renderSnapshot(false);
  });

  camSensSliderEl?.addEventListener('input', () => {
    camSensitivity = Math.max(0.4, Math.min(2.2, Number(camSensSliderEl.value) || 1.0));
    renderer.camera.setSensitivity(camSensitivity);
    if (camSensValEl) camSensValEl.textContent = `${camSensitivity.toFixed(2)}×`;
    persistGfxPrefs();
  });

  container.querySelector('#tf-zoom-in').addEventListener('click', () => zoomInToSelected());
  container.querySelector('#tf-zoom-out').addEventListener('click', () => {
    renderer.camera.zoomByFactor(1.42);
    renderer.draw();
    updateButtonStates();
  });

  container.querySelector('#tf-open-info-btn')?.addEventListener('click', () => {
    openContextMenuSummaryModal(selectedId, 'overview');
  });

  container.querySelector('#tf-open-compare-btn')?.addEventListener('click', () => {
    openObjectComparisonLab(selectedId, referenceId !== selectedId ? referenceId : pickDefaultComparePartner(selectedId));
  });

  container.querySelector('#tf-open-distance-btn')?.addEventListener('click', () => {
    const targetRef = selectedId === referenceId ? (selectedId === 'sun' ? 'earth' : 'sun') : referenceId;
    discoveryCtrl?.open({ tab: 'distance', idA: selectedId, idB: targetRef, simMode });
  });

  container.querySelector('#tf-open-tours-btn')?.addEventListener('click', () => {
    discoveryCtrl?.open({ tab: 'tours', idA: selectedId, idB: referenceId, simMode });
  });

  container.querySelector('#tf-travel-sel-btn')?.addEventListener('click', () => {
    travelToBody(selectedId);
  });

  container.querySelector('#tf-focus-sel-btn').addEventListener('click', () => {
    followSelected = true;
    focusCameraSmoothly('focus-selected', { focusId: selectedId });
  });

  container.querySelector('#tf-fullscreen-btn').addEventListener('click', () => {
    const nextFull = !isFullscreen;
    if (adaptive) {
      adaptive.setMode(nextFull ? VIEWPORT_MODES.FULLSCREEN : VIEWPORT_MODES.NORMAL);
    } else {
      isFullscreen = nextFull;
      const btn = container.querySelector('#tf-fullscreen-btn');
      btn.setAttribute('aria-pressed', String(isFullscreen));
      btn.textContent = isFullscreen ? 'Exit Full' : 'Fullscreen';
      stageEl.style.height = isFullscreen ? 'clamp(420px, 72dvh, 760px)' : 'clamp(310px, 46dvh, 520px)';
      renderer.resize();
    }
  });

  container.querySelector('#tf-transit-btn').addEventListener('click', () => {
    const tdbSplit = accumulator.getEpoch();
    const targetRef = selectedId === referenceId ? (selectedId === 'sun' ? 'earth' : 'sun') : referenceId;
    const { mainRes, relVal: baseRel } = evaluateActiveGeometry(tdbSplit);
    let relVal = baseRel;
    if (targetRef !== referenceId) {
      if (simMode === 'ephemeris') {
        relVal = ephemeris.evaluateRelativeGeometry(selectedId, targetRef, tdbSplit, { observerId: 'earth', frameOrigin }).value;
      } else {
        const s = mainRes.value.bodies[selectedId];
        const r = mainRes.value.bodies[targetRef];
        const distM = s && r ? Math.hypot(s.rVec[0] - r.rVec[0], s.rVec[1] - r.rVec[1], s.rVec[2] - r.rVec[2]) : baseRel.distance_m;
        relVal = { distance_m: distM, distance_AU: distM / auM };
      }
    }
    const selName = getBodyMetaSafe(selectedId, latestNBodyRes?.value).name;
    const refName = getBodyMetaSafe(targetRef, latestNBodyRes?.value).name;
    const distM = Math.max(1000, relVal.distance_m);
    const label = `${selName} ↔ ${refName}`;
    engine.bus.publish({
      distance_m: distM,
      destLabel: label,
      activeWorkspace: 'transit',
      transitIntent: buildTransitIntentFromTimeflow({ destLabel: label, distance_m: distM }),
    });
    toast(`Loaded ${relVal.distance_AU.toFixed(3)} AU light path into Transit`);
  });

  container.querySelector('#tf-gravity-btn').addEventListener('click', () => {
    const ep = accumulator.getEpoch();
    const { mainRes } = evaluateActiveGeometry(ep);
    const sel = getBodyMetaSafe(selectedId, mainRes.value);
    const parentBody = sel?.parentId ? getBodyMetaSafe(sel.parentId, mainRes.value) : null;
    const st = mainRes.value.bodies[selectedId];
    const orbR = parentBody && st?.rRel_m ? Math.hypot(...st.rRel_m) : null;
    const gravityIntent = buildGravityIntentFromTimeflow({
      bodyMeta: sel ?? { id: selectedId, name: selectedId },
      parentMeta: parentBody,
      orbitalRadius_m: orbR,
    });
    const legacyPatch = selectedId === 'sun'
      ? { bodyId: 'sun' }
      : parentBody?.id === 'earth' && orbR !== null
        ? { bodyId: 'earth', radius_m: orbR }
        : { bodyId: selectedId };
    engine.bus.publish({
      ...legacyPatch,
      gravityIntent,
      activeWorkspace: 'gravity',
    });
    toast(`Linked ${sel?.name ?? selectedId} in Gravity${parentBody ? ` (parent: ${parentBody.name})` : ''}`);
  });

  container.querySelector('#tf-velocity-btn').addEventListener('click', () => {
    const ep = accumulator.getEpoch();
    const { mainRes } = evaluateActiveGeometry(ep);
    const sel = getBodyMetaSafe(selectedId, mainRes.value);
    const st = mainRes.value.bodies[selectedId];
    const rawSpeed = Number.isFinite(st?.speed_ms) && st.speed_ms >= 0 ? st.speed_ms : 0;
    const velocityIntent = buildVelocityIntentFromTimeflow({
      bodyMeta: sel ?? { id: selectedId, name: selectedId },
      speed_ms: rawSpeed,
      c_ms: constants.c.value,
      targetSub: 'motion',
    });
    engine.bus.publish({
      rapidity: Math.abs(velocityIntent.rapidity ?? 0),
      velocityIntent,
      activeWorkspace: 'velocity',
    });
    toast(`Loaded ${sel?.name ?? selectedId} (${(rawSpeed / 1000).toFixed(2)} km/s) into Velocity`);
  });

  container.querySelector('#tf-obs-btn').addEventListener('click', () => {
    const ep = accumulator.getEpoch();
    const { mainRes } = evaluateActiveGeometry(ep);
    const sel = getBodyMetaSafe(selectedId, mainRes.value);
    const observatoryIntent = buildObservatoryIntentFromTimeflow({
      bodyMeta: sel ?? { id: selectedId, name: selectedId },
    });
    engine.bus.publish({
      obsStarId: observatoryIntent.objectId || 'sun',
      observatoryIntent,
      activeWorkspace: 'observatory',
    });
    toast(observatoryIntent.contextLabel || 'Opened Solar evolution & properties in Observatory');
  });

  container.querySelector('#tf-atlas-btn')?.addEventListener('click', () => {
    const ep = accumulator.getEpoch();
    const conv = time.convertFromTdb(ep);
    const utcMs = time.splitUtcToUnixMs(conv.utcOrUt1);
    const sel = getBodyMetaSafe(selectedId, latestNBodyRes?.value);
    const atlasIntent = buildAtlasIntentFromTimeflow({
      bodyId: selectedId,
      bodyName: sel?.name ?? selectedId,
      utcUnixMs: Number.isFinite(utcMs) ? utcMs : null,
    });
    engine.bus.publish({ atlasIntent, activeWorkspace: 'atlas' });
    toast(atlasIntent.contextLabel || 'Opened synced Earth solar terminator in Atlas');
  });

  async function saveCurrentBookmark(titleStr) {
    await initialLoadPromise;
    const ep = accumulator.getEpoch();
    const jdTdb = time.splitEpochToJD(ep);
    const conv = time.convertFromTdb(ep);
    const rec = {
      title: String(titleStr || `${getBodyMetaSafe(selectedId).name} @ ${formatIsoStamp(conv.utcOrUt1.iso, { dateOnly: true })}`),
      jdTdb,
      dateLabel: formatIsoStamp(conv.utcOrUt1.iso, { includeSeconds: false }),
      bodyId: selectedId,
      refId: referenceId,
      scaleMode,
      frameOrigin,
      simMode,
    };
    const saved = runsStore?.saveTimeflowBookmark
      ? await runsStore.saveTimeflowBookmark(rec)
      : { id: `tfbm-${Date.now().toString(36)}`, ...rec, createdAt: new Date().toISOString() };
    savedBookmarks = [saved, ...savedBookmarks.filter((x) => x.id !== saved.id)];
    renderSnapshot(false);
    toast(`Saved TIMEFLOW bookmark "${saved.title}"`);
    return saved;
  }

  async function importEphemerisPackObject(packObj) {
    await initialLoadPromise;
    if (!packObj || !Array.isArray(packObj.bodies) || packObj.bodies.length === 0) {
      throw new Error('Ephemeris pack must contain a non-empty bodies array');
    }
    for (const bodyDef of packObj.bodies) {
      ephemeris.registerCustomBody(bodyDef);
    }
    const saved = runsStore?.saveTimeflowPack
      ? await runsStore.saveTimeflowPack(packObj)
      : { packId: packObj.packId || `tfpack-${Date.now().toString(36)}`, name: packObj.name || 'Imported Pack', sourceOrg: packObj.sourceOrg || 'User JSON', bodyCount: packObj.bodies.length, bodies: packObj.bodies };
    savedPacks = [saved, ...savedPacks.filter((x) => x.packId !== saved.packId)];
    selectedId = packObj.bodies[0].id;
    populateSelectors();
    renderSnapshot(true);
    toast(`Loaded ${packObj.bodies.length} body(s) from "${saved.name}"`);
    return saved;
  }

  packFileInputEl.addEventListener('change', async () => {
    const file = packFileInputEl.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      await importEphemerisPackObject(parsed);
    } catch (err) {
      toast(`Pack import failed: ${err.message}`);
    } finally {
      packFileInputEl.value = '';
    }
  });

  const initialLoadPromise = runsStore?.listTimeflowBookmarks
    ? Promise.all([
        runsStore.listTimeflowBookmarks().catch(() => []),
        runsStore.listTimeflowPacks ? runsStore.listTimeflowPacks().catch(() => []) : Promise.resolve([]),
      ]).then(([bms, packs]) => {
        const bmMap = new Map([...bms, ...savedBookmarks].map((x) => [x.id, x]));
        savedBookmarks = Array.from(bmMap.values());
        const pkMap = new Map([...packs, ...savedPacks].map((x) => [x.packId, x]));
        savedPacks = Array.from(pkMap.values());
        for (const p of savedPacks) {
          for (const bodyDef of p.bodies ?? []) {
            if (bodyDef?.id) ephemeris.registerCustomBody(bodyDef);
          }
        }
        populateSelectors();
        if (activeAnalysisTab === 'relativity') renderSnapshot(false);
      })
    : Promise.resolve();

  container.querySelector('#tf-card-btn').addEventListener('click', async () => {
    const ep = accumulator.getEpoch();
    const conv = time.convertFromTdb(ep);
    const { mainRes, relVal } = evaluateActiveGeometry(ep);
    const selMeta = getBodyMetaSafe(selectedId, mainRes.value);
    const selState = mainRes.value.bodies[selectedId];
    try {
      const blob = await exportVerticalCardPng({
        title: `TIMEFLOW: ${selMeta.name}`,
        subtitle: `${conv.utcOrUt1.scaleLabel} ${formatIsoStamp(conv.utcOrUt1.iso, { includeSeconds: false })} · ${simMode.toUpperCase()} · ${scaleMode.toUpperCase()}`,
        badgeLabel: simMode === 'sandbox' ? 'HYPOTHETICAL' : simMode === 'nbody' ? 'N-BODY' : scaleMode === 'physical' ? 'EXACT' : 'WEAK-FIELD',
        badgeHex: simMode === 'sandbox' ? '#FB7185' : scaleMode === 'physical' ? '#2DD4BF' : '#F59E0B',
        accentHex: selMeta.colorHex || '#38BDF8',
        metrics: [
          { label: 'Helio Distance', value: `${selState.heliocentricDist_AU.toFixed(4)} AU` },
          { label: 'Orbital Speed', value: `${selState.speed_kms.toFixed(2)} km/s` },
          { label: `Dist to ${referenceId}`, value: relVal.distance_AU < 0.01 ? `${relVal.distance_km.toFixed(0)} km` : `${relVal.distance_AU.toFixed(4)} AU` },
          { label: '1-Way Light Lag', value: engine.units.formatDuration(relVal.oneWayLightTime_s) },
          { label: 'Reference Frame', value: `${frameOrigin.toUpperCase()} J2000` },
          { label: 'Propagator', value: selMeta.propagator },
        ],
        sourceCanvas: renderer.getExportCanvas?.() ?? canvasEl,
        footerNote: `${selMeta.name} (${selMeta.sourceRef}) · JD ${conv.tdb.jd.toFixed(2)}`,
      });
      await exportDialog?.exportFile({
        blob,
        filename: `relativmap-timeflow-${selectedId}.png`,
        mimeType: 'image/png',
        title: `RelativMap TIMEFLOW — ${selMeta.name}`,
        preferPreview: false,
      });
    } catch (err) {
      toast(`Card export failed: ${err.message}`);
    }
  });

  const viewportWrap = container.querySelector('#tf-viewport-stage-wrap');
  const controlsStack = container.querySelector('#tf-controls-stack');

  tfLayerManager = createLayerManager([
    {
      id: 'origin-helio',
      label: 'Heliocentric J2000',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Origin centered on Sun center in Ecliptic/Equatorial J2000.',
      exclusiveGroup: 'tf-origin',
      defaultActive: frameOrigin === 'helio',
    },
    {
      id: 'origin-ssb',
      label: 'Solar Barycenter (SSB)',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Origin at Solar System Barycenter showing Jupiter-driven solar reflex wobble.',
      exclusiveGroup: 'tf-origin',
      defaultActive: frameOrigin === 'ssb',
    },
    {
      id: 'tf-orbits',
      label: 'Orbit Paths',
      tier: 'EXACT_MODEL',
      level: 2,
      description: 'Osculating & Keplerian orbital ellipses.',
      defaultActive: showOrbits,
    },
    {
      id: 'tf-trails',
      label: '3D Ring Trails',
      tier: 'NUMERICAL_SIM',
      level: 4,
      description: 'Dynamic position history wake behind moving bodies.',
      defaultActive: showTrails,
    },
    {
      id: 'tf-labels',
      label: 'Body Labels',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Object identifiers and telemetry callouts.',
      defaultActive: showLabels,
    },
    {
      id: 'tf-beam',
      label: 'Light-Time Ref Beam',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Euclidean chord & 1-way c·Δt line between selected body and reference.',
      defaultActive: showRefBeam,
    },
    {
      id: 'tf-retarded',
      label: 'Retarded Optical Ring (t−r/c)',
      tier: 'EDUCATIONAL_VISUAL',
      level: 5,
      description: 'Causal OPTICAL past-light-cone emission shell distinct from instantaneous t_sim geometry.',
      defaultActive: showRetarded,
    },
    {
      id: 'tf-constellations',
      label: 'J2000 Constellations',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'IAU/J2000 starfield asterisms overlay.',
      defaultActive: showConstellations,
    },
    {
      id: 'tf-isolate',
      label: 'Isolate Selected Orbit',
      tier: 'EDUCATIONAL_VISUAL',
      level: 5,
      description: 'Declutters view to active object orbit only.',
      defaultActive: isolateOrbit,
    },
    {
      id: 'tf-apsis-markers',
      label: 'Apsis Markers (q/Q) & Reticle',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Draws calibrated quadrant reticle and perihelion/aphelion diamonds on eccentric orbits.',
      defaultActive: showApsisMarkers,
    },
  ]);

  function syncTfLayerManagerFromState() {
    if (!tfLayerManager || syncingTfLayers) return;
    syncingTfLayers = true;
    try {
      tfLayerManager.setActive(frameOrigin === 'ssb' ? 'origin-ssb' : 'origin-helio', true);
      tfLayerManager.setActive('tf-orbits', showOrbits);
      tfLayerManager.setActive('tf-trails', showTrails);
      tfLayerManager.setActive('tf-labels', showLabels);
      tfLayerManager.setActive('tf-beam', showRefBeam);
      tfLayerManager.setActive('tf-retarded', showRetarded);
      tfLayerManager.setActive('tf-constellations', showConstellations);
      tfLayerManager.setActive('tf-isolate', isolateOrbit);
      tfLayerManager.setActive('tf-apsis-markers', showApsisMarkers);
    } finally {
      syncingTfLayers = false;
    }
  }

  const tfExperimentManager = createExperimentStateManager({
    presets: [
      {
        id: 'j2020-conjunction',
        label: '2020 Jupiter–Saturn Conjunction',
        description: 'Jump to Dec 21, 2020 (JD 2459205.26) in outer-system framing at 0.1° separation.',
        params: { mode: 'ephemeris', jd: 2459205.263889, body: 'jupiter', ref: 'saturn', preset: 'outer-system', pause: true },
      },
      {
        id: 'mercury-1pn-precession',
        label: 'Mercury 1PN GR N-Body',
        description: 'Run Yoshida 4th symplectic integrator + 1PN general relativity on inner Solar System.',
        params: { mode: 'nbody', nbodyPreset: 'inner-solar-1pn', body: 'mercury', ref: 'sun', include1PN: true, speed: 31557600 },
      },
      {
        id: 'earth-moon-retarded',
        label: 'Earth–Moon Optical Retarded',
        description: 'Frame Earth–Moon local system and enable OPTICAL t_emit = t_sim − r/c light-time shell.',
        params: { mode: 'ephemeris', body: 'moon', ref: 'earth', preset: 'earth-moon', zoomLevel: 'approach', retarded: true },
      },
      {
        id: 'apophis-2029-flyby',
        label: '2029 Apophis Close Approach',
        description: 'Jump to April 13, 2029 flyby inside geostationary distance (~38,000 km).',
        params: { mode: 'ephemeris', jd: 2462240.406944, body: 'apophis', ref: 'earth', preset: 'earth-moon', pause: true },
      },
    ],
  });

  function buildTfInsightPayload() {
    const s = lastTfAdaptiveSnap;
    if (!s) return null;
    const tier = s.simMode === 'sandbox'
      ? 'HYPOTHETICAL'
      : s.simMode === 'nbody'
        ? 'NUMERICAL_SIM'
        : s.showRetarded || s.scaleMode === 'schematic'
          ? 'EDUCATIONAL_VISUAL'
          : 'EXACT_MODEL';
    const eqStr = s.simMode === 'ephemeris'
      ? 'Δt_1way = |r_obj − r_ref| / c,  t_emit = t_sim − r/c'
      : 'd²r/dt² = −Σ G M_j (r−r_j)/|r−r_j|³ + Δa_1PN (Yoshida4)';
    const whyText = s.showRetarded
      ? 'Why the Retarded Optical ring lags behind instantaneous positions: light travels at finite speed c, so you always see distant planets where they WERE one light-travel time ago!'
      : s.simMode === 'nbody'
        ? 'Why Yoshida 4th Symplectic preserves orbits better than RK4: symplectic integrators conserve a nearby shadow Hamiltonian so semi-major axes oscillate instead of spiraling monotonically!'
        : s.simMode === 'sandbox'
          ? 'Why Sandbox runs carry HYPOTHETICAL bounds: changing G·M or spawning brown dwarfs immediately destabilizes real secular resonances into chaotic scattering!'
          : 'Why SSB differs from Heliocentric: Jupiter pulls the Sun ~1.07 solar radii around the Solar System Barycenter, adding observable reflex wobble!';
    return {
      title: `${s.bodyName} vs ${s.refName} (${s.simMode.toUpperCase()})`,
      tier,
      equation: eqStr,
      summary: `${s.isoLabel} · r=${s.helioDist_AU.toFixed(4)} AU, v=${s.speed_kms.toFixed(2)} km/s, 1-way c-lag=${engine.units.formatDuration(s.lightLag_s)}.`,
      assumptions: `Frame: ${s.frameOrigin.toUpperCase()} J2000 · Scale: ${s.scaleMode.toUpperCase()}${s.showRetarded ? ' · OPTICAL light-cone overlay active' : ''}.`,
      uncertainty: s.simMode === 'ephemeris'
        ? (s.outOfStandishWindow ? 'Epoch outside 3000 BCE–3000 CE primary Standish fit span (EXTRAPOLATED).' : 'Analytical ephem fits within documented JPL/Meeus intervals; spacecraft TLEs age outside reference epoch.')
        : `N-Body ΔE/E₀=${Number(s.energyDriftRel || 0).toExponential(2)} (${s.bodyCount} bodies); chaotic drift accelerates past 5 Myr.`,
      why: whyText,
      metrics: [
        { label: 'Helio Dist', value: s.helioDist_AU.toFixed(4), unit: 'AU' },
        { label: 'Orb Speed', value: s.speed_kms.toFixed(2), unit: 'km/s' },
        { label: 'Light Lag', value: engine.units.formatDuration(s.lightLag_s), unit: '' },
      ],
    };
  }

  function syncTfAdaptive({ mainRes, selMeta, selState, relVal, fullStatus, jdTdb, isoLabel }) {
    if (isDestroyed || !adaptive || !selState) return;
    const val = mainRes.value;
    const refMeta = getBodyMetaSafe(referenceId, val);
    lastTfAdaptiveSnap = {
      selectedId,
      bodyName: selMeta.name,
      refId: referenceId,
      refName: refMeta.name,
      simMode,
      scaleMode,
      frameOrigin,
      helioDist_AU: selState.heliocentricDist_AU,
      speed_kms: selState.speed_kms,
      targetDist_m: relVal.distance_m,
      targetDist_AU: relVal.distance_AU,
      lightLag_s: relVal.oneWayLightTime_s,
      outOfStandishWindow: fullStatus.outOfFitSpan,
      showRetarded,
      energyDriftRel: val.energyDriftRel ?? 0,
      bodyCount: val.bodyCount ?? ephemeris.listBodies().length,
      jdTdb,
      isoLabel: formatIsoStamp(isoLabel, { includeSeconds: false }),
    };

    const sumKey = `${selectedId}:${referenceId}:${simMode}:${scaleMode}:${selState.heliocentricDist_AU.toFixed(3)}:${selState.speed_kms.toFixed(1)}:${relVal.oneWayLightTime_s.toFixed(1)}`;
    if (sumKey !== lastTfSummaryKey) {
      lastTfSummaryKey = sumKey;
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(selMeta.name.split(' (')[0])}</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">r=${selState.heliocentricDist_AU.toFixed(3)} AU · ${selState.speed_kms.toFixed(1)} km/s</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">c·Δt ${engine.units.formatDuration(relVal.oneWayLightTime_s)}</span>`,
      );
    }

    const insKey = `${selectedId}:${referenceId}:${simMode}:${scaleMode}:${frameOrigin}:${showRetarded}:${fullStatus.outOfFitSpan}:${Math.round(jdTdb * 10)}`;
    if (insKey !== lastTfInsightKey) {
      lastTfInsightKey = insKey;
      const ins = buildTfInsightPayload();
      if (ins) {
        explainRev += 1;
        adaptive.setInsight(ins);
      }
    }
  }

  adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'timeflow',
    title: 'TIMEFLOW',
    challengeEngine: createWorkspaceChallengeEngine(engine, 'timeflow'),
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: modeRowEl,
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager: tfLayerManager,
    experimentManager: tfExperimentManager,
    toolbarGuideText: '<strong>TIMEFLOW Observatory Tools:</strong> Toggle <em>Layers</em> (<em>Helio vs SSB</em> barycenter, orbits, trails, retarded <em>OPTICAL t−r/c</em>, constellations), inspect <em>Insight</em> dynamics/WHY, capture <em>Compare A↔B</em> bodies/epochs, or launch 4 <em>Presets</em>.',
    controlsGuideText: '<strong>Mission &amp; Clock Controls:</strong> Scroll Focus pills, UTC/TDB Time Console, Scale Modes &amp; N-Body controls below while keeping the 3D Solar System pinned.',
    onViewportResize: () => renderer.resize(),
    onModeChange(nextMode) {
      isFullscreen = nextMode === VIEWPORT_MODES.FULLSCREEN;
      const fsBtn = container.querySelector('#tf-fullscreen-btn');
      if (fsBtn) {
        fsBtn.setAttribute('aria-pressed', String(isFullscreen));
        fsBtn.textContent = isFullscreen ? 'Exit Full' : 'Fullscreen';
      }
      stageEl.style.height = isFullscreen ? 'clamp(420px, 72dvh, 760px)' : 'clamp(310px, 46dvh, 520px)';
      renderer.resize();
    },
    onResetView: () => resetCameraOnly(),
    onCaptureScenario() {
      const s = lastTfAdaptiveSnap;
      if (!s) return null;
      return {
        label: `${s.bodyName} (${s.simMode}, ${s.frameOrigin.toUpperCase()})`,
        summary: `r=${s.helioDist_AU.toFixed(3)} AU · ${s.speed_kms.toFixed(1)} km/s`,
        params: { mode: s.simMode, body: s.selectedId, ref: s.refId, jd: s.jdTdb, frameOrigin: s.frameOrigin },
        metrics: [
          { key: 'helioAU', label: 'Helio Distance', unit: 'AU', value: s.helioDist_AU },
          { key: 'speedKms', label: 'Orbital Speed', unit: 'km/s', value: s.speed_kms },
          { key: 'targetAU', label: 'Target Distance', unit: 'AU', value: s.targetDist_AU },
          { key: 'lightLagS', label: '1-Way Light Lag', unit: 's', value: s.lightLag_s },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      stopLoop();
      pendingRestoreSession = null;
      if (p.mode === 'nbody') {
        nbodyPresetId = p.nbodyPreset || 'inner-solar-1pn';
        include1PN = p.include1PN !== false;
        simMode = 'nbody';
        initNBodySystem(nbodyPresetId, { applyHints: false });
      } else {
        if (simMode !== 'ephemeris') switchSimMode('ephemeris');
        if (Number.isFinite(p.jd)) {
          clock.jumpToEpoch(p.jd, { setAsStartEpoch: false, keepPlayState: true });
          scrubAnchorJD = p.jd;
          syncDateJumpInput();
        }
      }
      if (p.body) selectedId = p.body;
      if (p.ref) referenceId = p.ref;
      if (p.frameOrigin) setFrameOrigin(p.frameOrigin);
      showRetarded = Boolean(p.retarded);
      syncTfLayerManagerFromState();
      if (p.pause) clock.pause();
      else if (Number.isFinite(p.speed)) clock.setSpeed(p.speed, { autoPlay: true });
      followSelected = p.zoomLevel ? true : false;
      focusCameraSmoothly(p.preset || 'solar-overview', {
        focusId: p.zoomLevel ? selectedId : 'sun',
        zoomLevel: p.zoomLevel || null,
        instant: true,
      });
      populateSelectors();
      renderSnapshot(true);
      if (isVisible && !clock.getSnapshot().paused) startLoop();
    },
  });

  unsubTfLayers = tfLayerManager.subscribe(() => {
    if (syncingTfLayers || isDestroyed) return;
    const targetOrigin = tfLayerManager.isActive('origin-ssb') ? 'ssb' : 'helio';
    if (targetOrigin !== frameOrigin) {
      syncingTfLayers = true;
      try {
        setFrameOrigin(targetOrigin);
      } finally {
        syncingTfLayers = false;
      }
    }
    showOrbits = tfLayerManager.isActive('tf-orbits');
    showTrails = tfLayerManager.isActive('tf-trails');
    showLabels = tfLayerManager.isActive('tf-labels');
    showRefBeam = tfLayerManager.isActive('tf-beam');
    showRetarded = tfLayerManager.isActive('tf-retarded');
    const nextConst = tfLayerManager.isActive('tf-constellations');
    if (nextConst !== showConstellations) {
      showConstellations = nextConst;
      persistGfxPrefs();
    }
    isolateOrbit = tfLayerManager.isActive('tf-isolate');
    showApsisMarkers = tfLayerManager.isActive('tf-apsis-markers');
    renderSnapshot(false);
  });

  renderSnapshot(false);

  const hostDoc = container.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  const onVisibility = () => {
    if (hostDoc && hostDoc.visibilityState === 'hidden') {
      clock.notifyHidden();
      stopLoop();
      persistSessionSnapshot();
    } else if (isVisible) {
      const res = clock.notifyVisible();
      if (res.jumped) {
        trailBuffer.clear();
        if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId, { applyHints: false });
      }
      renderSnapshot(true);
      if (!clock.getSnapshot().paused) startLoop();
    }
  };
  hostDoc?.addEventListener?.('visibilitychange', onVisibility);

  return {
    onShow() {
      isVisible = true;
      renderer.resize();
      if (!hasOpenedInSession) {
        hasOpenedInSession = true;
        const st = clock.getSnapshot();
        if (st.mode === CLOCK_MODES.LIVE && !st.paused && !pendingRestoreSession) {
          clock.syncToNow({ reason: 'first-open-tab' });
          scrubAnchorJD = clock.getSnapshot().jdTdb;
          syncDateJumpInput();
        }
      } else {
        const res = clock.notifyVisible();
        if (res.jumped) {
          trailBuffer.clear();
          if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId, { applyHints: false });
        }
      }
      renderSnapshot(true);
      if (!clock.getSnapshot().paused) startLoop();
    },
    onHide() {
      isVisible = false;
      clock.notifyHidden();
      stopLoop();
      cancelCameraGlideLoop();
      cancelExplorationLoop();
      explorationControls?.clearInputs();
      persistSessionSnapshot();
    },
    tickNow,
    syncToNow,
    returnToLive,
    resetSimulation,
    resetCamera: resetCameraOnly,
    getClockController: () => clock,
    getClockSnapshot: () => clock.getSnapshot(),
    getSyncStatus: () => clock.getSnapshot().syncStatus,
    getPendingRestoreSession: () => pendingRestoreSession,
    restoreSavedSession,
    dismissSavedSession,
    getSimMode: () => simMode,
    setSimMode: switchSimMode,
    stepNBody,
    getNBodyState: () => latestNBodyRes?.value ?? null,
    getLastStepStats: () => lastStepStats,
    getWorkerState: () => ({ workerReady, workerBusy, simGeneration, activeSim }),
    getTrailStats: () => trailBuffer.stats(),
    getActiveAnalysisTab: () => activeAnalysisTab,
    setChaosYearOffset: applyChaosOffset,
    getChaosProfile: () => latestChaosProfile,
    getRetardedOverlay: () => latestRetardedOverlay,
    setRetardedVisible: (val) => {
      showRetarded = Boolean(val);
      if (typeof syncTfLayerManagerFromState === 'function') syncTfLayerManagerFromState();
      renderSnapshot(false);
    },
    getBookmarks: () => savedBookmarks,
    getEphemerisPacks: () => savedPacks,
    saveCurrentBookmark,
    importEphemerisPackObject,
    getAccumulator: () => accumulator,
    getRenderer: () => renderer,
    getTextureManager: () => textureManager,
    getRendererDiagnostics: () => renderer.getDiagnostics(),
    getLoopStats: () => ({ ...loopStats }),
    getCameraState: () => ({ ...renderer.camera.state }),
    zoomInToSelected,
    focusZoomLevel: (levelId, { focusId = selectedId, instant = false } = {}) => {
      if (levelId === 'overview') {
        followSelected = false;
        focusCameraSmoothly('solar-overview', { focusId: 'sun', instant, zoomLevel: 'overview' });
      } else {
        followSelected = true;
        focusCameraSmoothly(`zoom-${levelId}`, { focusId, instant, zoomLevel: levelId });
      }
    },
    setCameraSensitivity: (val) => {
      camSensitivity = Math.max(0.4, Math.min(2.2, Number(val) || 1.0));
      renderer.camera.setSensitivity(camSensitivity);
      if (camSensSliderEl) camSensSliderEl.value = camSensitivity.toFixed(1);
      if (camSensValEl) camSensValEl.textContent = `${camSensitivity.toFixed(2)}×`;
      persistGfxPrefs();
    },
    isTrackingObject: () => followSelected,
    getFavourites: () => Array.from(favouriteIds),
    async refreshExternalData() {
      favouriteIds.clear();
      for (const id of readFavourites()) favouriteIds.add(id);
      if (runsStore?.listTimeflowBookmarks) {
        const bms = await runsStore.listTimeflowBookmarks().catch(() => []);
        const bmMap = new Map([...bms, ...savedBookmarks].map((x) => [x.id, x]));
        savedBookmarks = Array.from(bmMap.values());
      }
      if (runsStore?.listTimeflowPacks) {
        const packs = await runsStore.listTimeflowPacks().catch(() => []);
        const pkMap = new Map([...packs, ...savedPacks].map((x) => [x.packId, x]));
        savedPacks = Array.from(pkMap.values());
        for (const p of savedPacks) {
          for (const bodyDef of p.bodies ?? []) {
            if (bodyDef?.id) ephemeris.registerCustomBody(bodyDef);
          }
        }
      }
      populateSelectors();
      renderSnapshot(false);
    },
    toggleFavourite: (id = selectedId) => {
      if (!id) return false;
      if (favouriteIds.has(id)) favouriteIds.delete(id);
      else favouriteIds.add(id);
      persistFavourites();
      populateSelectors();
      renderSnapshot(false);
      return favouriteIds.has(id);
    },
    setSearchQuery: (q) => {
      searchQuery = String(q ?? '');
      if (searchInputEl) searchInputEl.value = searchQuery;
      populateSelectors();
      updateButtonStates();
    },
    getSearchQuery: () => searchQuery,
    openObjectMenu: (opts) => (opts ? contextMenu?.open(opts) : openContextMenuForSelected()),
    closeObjectMenu: () => contextMenu?.close({ restoreFocus: false }),
    getContextMenuState: () => ({
      isOpen: Boolean(contextMenu?.isOpen()),
      activeBodyId: contextMenu?.getActiveBodyId() ?? null,
      candidates: contextMenu?.getCandidates() ?? [],
    }),
    openObjectInfo: (id = selectedId, tab = 'overview') => openContextMenuSummaryModal(id, tab),
    closeObjectInfo: () => infoDialog?.close(),
    getInfoDialogState: () => ({
      isOpen: Boolean(infoDialog?.isOpen()),
      activeBodyId: infoDialog?.getActiveBodyId() ?? null,
      activeTab: infoDialog?.getActiveTab() ?? 'overview',
    }),
    openObjectComparison: (idA = selectedId, idB = null) => openObjectComparisonLab(idA, idB),
    closeObjectComparison: () => compareDialog?.close(),
    getCompareDialogState: () => ({
      isOpen: Boolean(compareDialog?.isOpen()),
      ...(compareDialog?.getPair?.() ?? { idA: null, idB: null }),
      graphicScale: compareDialog?.getGraphicScale?.() ?? 'linear',
    }),
    openDiscoveryLabs: (opts) => discoveryCtrl?.open({ idA: selectedId, idB: referenceId, simMode, ...(opts || {}) }),
    startGuidedTour: (tourId, opts) => discoveryCtrl?.startTour(tourId, opts),
    stepGuidedTour: (delta = 1) => discoveryCtrl?.stepTour(delta),
    stopGuidedTour: () => discoveryCtrl?.stopTour(),
    runWhatIfScenario: (id) => runWhatIfScenario(engine.timeflowDiscovery?.getWhatIfScenario(id)),
    getDiscoveryState: () => discoveryCtrl?.getState?.() ?? null,
    getPredictedPaths: () => latestPredictedPaths,
    getDrawerStates: () => ({ ...drawerStates }),
    getCameraMode: () => explorationCamera?.getMode() ?? 'orbit',
    setCameraMode: (m, opts) => setExplorationMode(m, opts),
    getExplorationCamera: () => explorationCamera,
    getExplorationNavigation: () => explorationNavigation,
    getMoonExplorer: () => moonExplorer,
    getExplorationState: () => explorationCamera?.getState() ?? null,
    getNavigationState: () => explorationNavigation?.getState() ?? null,
    travelToBody,
    stepExploration: (dt_s) => stepExplorationFrame(dt_s),
    getVisualTierManager: () => visualTierMgr,
    applyLearningAction: (action = {}) => {
      if (action.bodyId) selectBodyId(action.bodyId, { render: true });
      if (typeof action.tfSpeed === 'number') {
        clock.setSpeed(action.tfSpeed, { autoPlay: action.tfSpeed > 0 });
        renderSnapshot(false);
      }
      if (action.tfScaleMode) {
        container.querySelector(`[data-tfscale="${action.tfScaleMode}"]`)?.click();
      }
      if (action.simMode) {
        container.querySelector(`[data-tfmode="${action.simMode}"]`)?.click();
      }
      if (action.openMoons) {
        container.querySelector('#tf-moon-enter-btn')?.click();
      }
    },
    getLearningState: () => ({
      subtab: 'main',
      simMode,
      scaleMode,
      selectedId,
      referenceId,
      cameraMode: explorationCamera?.getMode?.() ?? 'orbit',
    }),
    getExplainContext: () => {
      const s = lastTfAdaptiveSnap;
      if (!s) return null;
      const ins = buildTfInsightPayload();
      if (!ins) return null;
      return {
        workspaceId: 'timeflow',
        mode: `${s.simMode}:${s.scaleMode}`,
        provenance: s.simMode === 'sandbox' ? 'ILLUSTRATIVE_EXAMPLE' : 'ACTIVE_CALCULATION',
        revision: explainRev,
        timestampMs: Date.now(),
        insight: ins,
        inputsUsed: `Epoch=${s.isoLabel} (JD TDB ${s.jdTdb.toFixed(4)}) · Target=${s.bodyName} · Ref=${s.refName} · Frame=${s.frameOrigin.toUpperCase()}`,
        formattedValue: ins.summary,
        unit: 'AU / km/s / s',
        sourceRef: s.simMode === 'ephemeris'
          ? 'RelativMap core/physics/ephemeris.js + core/time/timescale.js (active simulation epoch)'
          : 'RelativMap Symplectic N-Body Worker (active integrator state)',
        chartAxes: ['XY Ecliptic plane = J2000 heliocentric / SSB orbital plane', 'Vertical Z = orbital inclination & tilted spin axis'],
        chartLegend: [
          'Amber ring = Retarded OPTICAL position lagged by R/c photon travel time',
          'Cyan reticle = Sub-pixel locator in True 1:1 Physical Scale mode',
        ],
        chartHowToRead: 'Free-Flight moves your viewing camera independently (>c allowed visually), whereas Transit simulates physical onboard rocket clocks.',
        nextExperimentTip: 'Jump epochs, toggle SSB barycenter vs Heliocentric, or switch to Symplectic N-Body + 1PN GR.',
      };
    },
    destroy() {
      isDestroyed = true;
      isVisible = false;
      stopLoop();
      cancelCameraGlideLoop();
      cancelExplorationLoop();
      unsubTfLayers?.();
      visualTierMgr.destroy();
      adaptive?.destroy?.();
      explorationHud?.destroy();
      explorationControls?.destroy();
      moonExplorer?.destroy();
      contextMenu?.destroy();
      infoDialog?.destroy();
      compareDialog?.destroy();
      discoveryCtrl?.destroy();
      stopWorker();
      hostDoc?.removeEventListener?.('visibilitychange', onVisibility);
      renderer.destroy();
    },
  };
}
