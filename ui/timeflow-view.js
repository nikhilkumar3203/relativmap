/**
 * Workspace 7: RELATIVMAP: TIMEFLOW (Physics-Driven 3D Space & Time Machine).
 * Stages TF-3..TF-6:
 *  - Interactive 3D Space, Symplectic N-Body + 1PN GR, Web Worker, Ring Trails.
 *  - Events, Alignments, Resonances, Deep-Time Chaos, Causal Retarded Light-Time, Proper Time & IndexedDB v3 Packs/Bookmarks.
 */

import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { TIMEFLOW_SCALE_MODES } from '../render/camera3d.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';

const SPEED_PILLS = [
  { id: '0x', label: '0x', mult: 0 },
  { id: '1x', label: '1x', mult: 1 },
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
  { id: 'now-ref', label: '2025-01-01', jd: 2460676.5, body: 'voyager-1', preset: 'solar-overview' },
  { id: 'conj-2020', label: '2020 Jup-Sat', jd: 2459205.263889, body: 'jupiter', ref: 'saturn', preset: 'outer-system' },
  { id: 'ecl-2024', label: '2024 Eclipse', jd: 2460409.261806, body: 'moon', ref: 'sun', preset: 'earth-moon' },
  { id: 'iss-tle', label: '2024 ISS LEO', jd: 2460402.0, body: 'iss', ref: 'earth', preset: 'focus-selected' },
  { id: 'apo-2029', label: '2029 Apophis', jd: 2462240.406944, body: 'apophis', ref: 'earth', preset: 'earth-moon' },
  { id: 'hal-1986', label: '1986 Halley', jd: 2446470.5, body: 'halley', ref: 'sun', preset: 'solar-overview' },
  { id: 'oum-2017', label: "2017 'Oumuamua", jd: 2458006.007, body: 'oumuamua', ref: 'sun', preset: 'solar-overview' },
];

export function mountTimeflowView(container, { engine, inspector, toast, runsStore = null, exportDialog = null }) {
  const { time, ephemeris, nbody, trails, timeflowAnalysis, constants, accuracy } = engine;
  const auM = constants.AU.value;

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
  let showOrbits = true;
  let showTrails = true;
  let showLabels = true;
  let showRefBeam = true;
  let isFullscreen = false;
  let scrubAnchorJD = engine.bus.getSnapshot().tfEpochJD || 2460676.5;

  const trailBuffer = trails.createTrailBuffer(400);
  let worker = null;
  let workerReady = false;
  let workerBusy = false;
  let workerReqId = 0;
  let lastWorkerStepThrottled = false;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const accumulator = time.createClockAccumulator({
    initialTdb: time.createSplitEpoch(scrubAnchorJD),
    speedMultiplier: engine.bus.getSnapshot().tfSpeed ?? 86400,
    direction: 1,
  });
  let isPlaying = false;
  let rafId = null;
  let lastFrameMs = 0;
  let isVisible = false;
  let lastUiRefreshMs = 0;

  container.innerHTML = `
    <ul class="guide-points">
      <li><strong>Select Simulation Mode:</strong> <em>Ephemeris</em> (36-body analytical Standish/ELP2000/SGP4 positions), <em>Symplectic N-Body</em> (live mutual gravity + 1PN GR precession), or <em>Hypothetical Sandbox</em> (edit masses, velocities &amp; spawn rogue perturbers).</li>
    </ul>

    <div class="subtab-row wrap-5" id="tf-mode-row" role="tablist" aria-label="TIMEFLOW Simulation Modes">
      <button type="button" class="subtab-btn active" data-tfmode="ephemeris">Ephemeris / Kepler</button>
      <button type="button" class="subtab-btn" data-tfmode="nbody">Symplectic N-Body</button>
      <button type="button" class="subtab-btn" data-tfmode="sandbox">Experimental Sandbox</button>
    </div>

    <div class="card" id="tf-stage-card" style="padding:10px;">
      <div class="card-header" style="margin-bottom:6px;">
        <div>
          <h2 class="card-title">3D Space Environment</h2>
          <div id="tf-scale-label" class="muted-note mono" style="font-size:10.5px;">ENHANCED · Distances 1:1 AU · Planet disks scaled for legibility</div>
        </div>
        <div class="btn-row">
          <button id="tf-zoom-in" class="btn btn-sm" type="button" aria-label="Zoom in 3D view">+</button>
          <button id="tf-zoom-out" class="btn btn-sm" type="button" aria-label="Zoom out 3D view">&minus;</button>
          <button id="tf-fullscreen-btn" class="btn btn-sm" type="button" aria-pressed="false">Fullscreen</button>
          <span id="tf-main-badge"></span>
        </div>
      </div>

      <div class="canvas-stage globe-stage" id="tf-canvas-stage" style="height:clamp(310px, 46dvh, 520px);">
        <canvas id="tf-canvas" aria-label="Interactive 3D TIMEFLOW astronomical simulator"></canvas>
        <div class="canvas-overlay-tl">
          <span id="tf-overlay-epoch" class="overlay-chip">TDB 2025-01-01</span>
          <span id="tf-overlay-speed" class="overlay-chip">PAUSED · 1 d/s</span>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Time Control Console</h2>
        <span id="tf-regime-pill" class="overlay-chip">Orbital Ephemeris</span>
      </div>
      <ul class="guide-points">
        <li><strong>Control Simulation Time:</strong> Play, Pause, Reverse, pick preset speeds (<span class="mono">1x</span> real-time up to <span class="mono">1 Myr/s</span>), enter custom rates (like <span class="mono">2.5 yr/s</span>), or jump directly to historical &amp; astronomical events.</li>
        <li><strong>Honest Limits:</strong> fast time controls change simulation rate — dynamical reliability depends separately on ephemeris span (<span class="mono">3000 BCE&ndash;3000 CE</span>) and planetary chaos limits (<span class="mono">~5 Myr</span>).</li>
      </ul>

      <div class="metric-grid" id="tf-clock-grid" style="margin-bottom:10px;"></div>

      <div class="btn-row" style="margin-bottom:8px;">
        <button id="tf-slower-btn" class="btn btn-sm" type="button">&laquo; Slower</button>
        <button id="tf-rev-btn" class="btn btn-sm" type="button" aria-pressed="false">&#9664; Rev</button>
        <button id="tf-play-btn" class="btn btn-sm btn-primary" type="button">&#9654; Play</button>
        <button id="tf-faster-btn" class="btn btn-sm" type="button">Faster &raquo;</button>
        <button id="tf-reset-btn" class="btn btn-sm" type="button">Reset 2025</button>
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
            <input id="tf-custom-speed" type="text" value="1 d/s" aria-label="Custom simulation speed" />
            <button id="tf-apply-speed" class="btn btn-sm btn-sr" type="button">Apply</button>
          </div>
        </div>
        <div class="field">
          <label for="tf-date-jump">Jump to Date (YYYY-MM-DD HH:MM) or JD</label>
          <div class="btn-row" style="flex-wrap:nowrap;">
            <input id="tf-date-jump" type="text" value="2025-01-01 00:00" aria-label="Jump to UTC/TT date or Julian Date" />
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
          <span id="tf-frame-pill" class="overlay-chip">HEJ2000 Helio</span>
        </div>
        <ul class="guide-points">
          <li><strong>5 Scale Modes:</strong> switch between <em>True 1:1</em> (calibrated sub-pixel reticles proving true emptiness), <em>Enhanced</em>, <em>Log Radial</em>, <em>Local Focus</em> (km-scale moons/ISS), and <em>Schematic</em> (non-metric phase rings).</li>
          <li><strong>Frame &amp; Viewpoints:</strong> toggle <em>Solar System Barycenter (SSB)</em> to observe the Sun wobble ~1.6 R<sub>&#9737;</sub> around giant-planet torques, or jump straight to Earth&ndash;Moon, Jupiter&ndash;Galilean moons, or Saturn's tilted rings.</li>
        </ul>

        <div class="pill-row" id="tf-scale-pills" style="margin-bottom:8px;"></div>
        <div class="pill-row" id="tf-cam-pills" style="margin-bottom:8px;"></div>

        <div class="btn-row" style="margin-bottom:8px;">
          <button id="tf-origin-helio" class="pill-btn active" type="button">Heliocentric</button>
          <button id="tf-origin-ssb" class="pill-btn" type="button">Solar Barycenter (SSB)</button>
          <button id="tf-tog-orbits" class="pill-btn active" type="button">Orbits</button>
          <button id="tf-tog-trails" class="pill-btn active" type="button">Ring Trails</button>
          <button id="tf-clear-trails" class="btn btn-sm" type="button">Clear Trails</button>
          <button id="tf-tog-labels" class="pill-btn active" type="button">Labels</button>
          <button id="tf-tog-beam" class="pill-btn active" type="button">Light Beam</button>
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

        <div class="pill-row" id="tf-filter-pills" style="margin-bottom:8px;"></div>

        <div class="field-grid">
          <div class="field">
            <label for="tf-body-select">Inspect Object (<span id="tf-count-lbl" class="mono">36</span>)</label>
            <select id="tf-body-select"></select>
          </div>
          <div class="field">
            <label for="tf-ref-select">Reference Target (Distance &amp; Light Lag)</label>
            <select id="tf-ref-select"></select>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Live Astronomical Object Telemetry</h2>
          <div class="btn-row">
            <button id="tf-focus-sel-btn" class="btn btn-sm btn-sr" type="button">Focus 3D</button>
            <button id="tf-card-btn" class="btn btn-sm btn-primary" type="button">1080&times;1920 Card</button>
          </div>
        </div>
        <ul class="guide-points">
          <li><strong>Dynamic Properties:</strong> updates live position, speed, parent-relative velocity (for moons/LEO craft), separation &amp; 1-way light lag to your chosen reference target, osculating conic parameters, and TLE/perturbation validity warnings.</li>
        </ul>

        <div id="tf-inspector-head" class="bench-row" style="margin-bottom:8px;"></div>
        <div class="metric-grid" id="tf-inspector-grid"></div>
        <div id="tf-caveat-box" class="callout" style="margin-top:8px;"></div>

        <div class="btn-row" style="margin-top:10px;">
          <button id="tf-transit-btn" class="btn btn-sm" type="button">&rarr; Light Lag in Transit</button>
          <button id="tf-gravity-btn" class="btn btn-sm" type="button">&rarr; Speed / Orbit in Gravity</button>
          <button id="tf-obs-btn" class="btn btn-sm" type="button">&rarr; Sun / Star in Observatory</button>
        </div>
      </div>
    </div>

    <div class="card" id="tf-analysis-card" style="margin-top:12px;">
      <div class="card-header">
        <h2 class="card-title">Events, Alignments, Resonances, Chaos &amp; Relativistic Clocks</h2>
        <span id="tf-analysis-badge"></span>
      </div>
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
  `;

  const canvasEl = container.querySelector('#tf-canvas');
  const stageEl = container.querySelector('#tf-canvas-stage');
  const badgeHost = container.querySelector('#tf-main-badge');
  const scaleLabelEl = container.querySelector('#tf-scale-label');
  const overlayEpochEl = container.querySelector('#tf-overlay-epoch');
  const overlaySpeedEl = container.querySelector('#tf-overlay-speed');
  const regimePillEl = container.querySelector('#tf-regime-pill');
  const framePillEl = container.querySelector('#tf-frame-pill');
  const clockGridEl = container.querySelector('#tf-clock-grid');
  const scrubSliderEl = container.querySelector('#tf-scrub');
  const scrubLblEl = container.querySelector('#tf-scrub-lbl');
  const speedPillsEl = container.querySelector('#tf-speed-pills');
  const customSpeedInputEl = container.querySelector('#tf-custom-speed');
  const dateJumpInputEl = container.querySelector('#tf-date-jump');
  const eventPillsEl = container.querySelector('#tf-event-pills');
  const scalePillsEl = container.querySelector('#tf-scale-pills');
  const camPillsEl = container.querySelector('#tf-cam-pills');
  const filterPillsEl = container.querySelector('#tf-filter-pills');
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

  const renderer = createTimeflowRenderer(canvasEl, engine, {
    onSelectBody(id) {
      selectedId = id;
      renderer.setOptions({ select: id });
      engine.bus.publish({ tfBodyId: id });
      populateSelectors();
      renderSnapshot(false);
    },
  });
  renderer.setTrailBuffer(trailBuffer);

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
    const minStepSq = scaleMode === 'local' ? 1e12 : 4e18;
    for (const [id, st] of Object.entries(snapVal.bodies)) {
      if (st?.rVec) trailBuffer.pushPoint(id, st.rVec, snapVal.jdTdb ?? 0, minStepSq);
    }
  }

  function stopWorker() {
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
          if (msg.type === 'SNAPSHOT' && msg.snap?.value) {
            workerBusy = false;
            workerReady = true;
            latestNBodyRes = msg.snap;
            lastWorkerStepThrottled = Boolean(msg.stepInfo?.throttled);
            accumulator.setEpoch(msg.snap.value.jdTdb);
            recordTrailsFromSnapshot(msg.snap.value);
            renderer.setSnapshot(msg.snap.value);
            overlayEpochEl.textContent = `JD ${msg.snap.value.jdTdb.toFixed(3)}`;
            const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (nowMs - lastUiRefreshMs >= 90 || !isPlaying) {
              lastUiRefreshMs = nowMs;
              renderSnapshot(false);
            }
          } else if (msg.type === 'ERROR') {
            workerBusy = false;
            workerReady = false;
          }
        };
        worker.onerror = () => {
          stopWorker();
        };
      }
      const workerBodies = activeSim.meta.map((m, idx) => {
        const i3 = idx * 3;
        return {
          ...m,
          rVec: [activeSim.pos[i3], activeSim.pos[i3 + 1], activeSim.pos[i3 + 2]],
          vVec: [activeSim.vel[i3], activeSim.vel[i3 + 1], activeSim.vel[i3 + 2]],
        };
      });
      worker.postMessage({
        type: 'INIT',
        reqId: ++workerReqId,
        constants: { AU: constants.AU.value, c: constants.c.value, R_sun: constants.R_sun?.value },
        bodies: workerBodies,
        jdTdb: activeSim.jdTdb,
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

  function initNBodySystem(presetId = nbodyPresetId, { applyHints = false } = {}) {
    nbodyPresetId = presetId;
    const presetMeta = nbody.presets.find((p) => p.id === presetId) ?? nbody.presets[0];
    const jdTdb = time.splitEpochToJD(accumulator.getEpoch());
    if (applyHints && typeof presetMeta.default1PN === 'boolean') {
      include1PN = presetMeta.default1PN;
    }
    activeSim = nbody.createSimulationFromPreset(presetId, jdTdb, {
      integrator,
      include1PN,
      isHypothetical: simMode === 'sandbox' || Boolean(presetMeta.hypothetical),
    });
    trailBuffer.clear();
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
      renderer.camera.applyPreset(presetMeta.viewPresetHint, { focusId: selectedId });
      scaleMode = renderer.camera.state.scaleMode;
    }
    nbodyPresetEl.value = nbodyPresetId;
    nbodyIntegratorEl.value = integrator;
    startOrSyncWorker();
    populateSelectors();
  }

  function stepNBody(deltaSim_s) {
    if (!activeSim) initNBodySystem(nbodyPresetId);
    const stepInfo = nbody.stepSimulation(activeSim, deltaSim_s, { maxSubsteps: 240 });
    lastWorkerStepThrottled = Boolean(stepInfo?.throttled);
    latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
    accumulator.setEpoch(latestNBodyRes.value.jdTdb);
    recordTrailsFromSnapshot(latestNBodyRes.value);
    if (worker && workerReady) {
      worker.postMessage({ type: 'STEP', reqId: ++workerReqId, deltaSim_s, maxSubsteps: 240, frameOrigin });
    }
    renderSnapshot(false);
    return stepInfo;
  }

  function switchSimMode(nextMode) {
    if (!['ephemeris', 'nbody', 'sandbox'].includes(nextMode)) return;
    const prevMode = simMode;
    simMode = nextMode;
    if (simMode === 'ephemeris') {
      stopWorker();
      trailBuffer.clear();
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
      initNBodySystem(nbodyPresetId, { applyHints: prevMode === 'ephemeris' });
    } else if (simMode === 'sandbox' && activeSim) {
      activeSim.isHypothetical = true;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      startOrSyncWorker();
    }
    renderSnapshot(true);
  }

  function formatSpeedTag(mult, dir, paused) {
    const absM = Math.abs(mult);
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
    return `${paused ? 'PAUSED' : dir < 0 ? 'REV' : 'LIVE'} · ${core}`;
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

    const filters = [
      { id: 'all', label: 'All Objects' },
      { id: 'planet', label: 'Planets' },
      { id: 'moon', label: 'Moons' },
      { id: 'dwarf-planet', label: 'Dwarfs' },
      { id: 'asteroid', label: 'Asteroids' },
      { id: 'comet', label: 'Comets' },
      { id: 'spacecraft', label: 'Spacecraft' },
    ];
    filterPillsEl.innerHTML = filters.map(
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

    const filtered = activeFilter === 'all'
      ? activeList
      : activeList.filter((b) => b.kind === activeFilter || b.id === selectedId);
    countLblEl.textContent = String(filtered.length);
    bodySelectEl.innerHTML = filtered
      .map((b) => `<option value="${b.id}" ${b.id === selectedId ? 'selected' : ''}>${escapeHtml(b.name)} (${escapeHtml(b.kind)})</option>`)
      .join('');
    refSelectEl.innerHTML = activeList
      .map((b) => `<option value="${b.id}" ${b.id === referenceId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
      .join('');
  }

  function updateButtonStates() {
    const st = accumulator.getState();
    const playBtn = container.querySelector('#tf-play-btn');
    const revBtn = container.querySelector('#tf-rev-btn');
    playBtn.textContent = isPlaying ? '❚❚ Pause' : '▶ Play';
    revBtn.className = `btn btn-sm ${st.direction < 0 ? 'btn-sr' : ''}`;
    revBtn.setAttribute('aria-pressed', String(st.direction < 0));

    for (const btn of modeRowEl.querySelectorAll('[data-tfmode]')) {
      btn.className = `subtab-btn ${btn.dataset.tfmode === simMode ? 'active' : ''}`;
    }
    nbodyCardEl.style.display = simMode === 'ephemeris' ? 'none' : '';
    sandboxToolsEl.style.display = simMode === 'sandbox' ? '' : 'none';
    nbody1pnBtn.className = `pill-btn ${include1PN ? 'active active-sr' : ''}`;
    nbodyIntegratorEl.value = integrator;

    for (const btn of speedPillsEl.querySelectorAll('[data-tfspeed]')) {
      const m = Number(btn.dataset.tfspeed);
      const active = m === 0 ? !isPlaying || st.speed === 0 : isPlaying && Math.abs(st.speed - m) < 1e-6;
      btn.className = `pill-btn ${active ? 'active active-sr' : ''}`;
    }
    for (const btn of scalePillsEl.querySelectorAll('[data-tfscale]')) {
      btn.className = `pill-btn ${btn.dataset.tfscale === scaleMode ? 'active' : ''}`;
    }
    for (const btn of filterPillsEl.querySelectorAll('[data-tffilter]')) {
      btn.className = `pill-btn ${btn.dataset.tffilter === activeFilter ? 'active' : ''}`;
    }
    container.querySelector('#tf-origin-helio').className = `pill-btn ${frameOrigin === 'helio' ? 'active' : ''}`;
    container.querySelector('#tf-origin-ssb').className = `pill-btn ${frameOrigin === 'ssb' ? 'active active-sr' : ''}`;
    container.querySelector('#tf-tog-orbits').className = `pill-btn ${showOrbits ? 'active' : ''}`;
    togTrailsBtn.className = `pill-btn ${showTrails ? 'active' : ''}`;
    container.querySelector('#tf-tog-labels').className = `pill-btn ${showLabels ? 'active' : ''}`;
    container.querySelector('#tf-tog-beam').className = `pill-btn ${showRefBeam ? 'active' : ''}`;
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

  function jumpToCatalogEvent(ev) {
    if (!ev) return;
    isPlaying = false;
    accumulator.setPaused(true);
    stopLoop();
    chaosYearOffset = 0;
    latestChaosProfile = null;
    renderer.setChaosProfile(null);
    scrubAnchorJD = ev.jdTdb;
    scrubSliderEl.value = '0';
    scrubLblEl.textContent = '+0.00 yr';
    accumulator.setEpoch(ev.jdTdb);
    if (ev.bodyId) selectedId = ev.bodyId;
    if (ev.refId) referenceId = ev.refId;
    if (ev.camPreset) renderer.camera.applyPreset(ev.camPreset, { focusId: selectedId });
    scaleMode = renderer.camera.state.scaleMode;
    engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
    if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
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
        { y: 0, label: 'Present 2025' },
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
          <div class="metric-sub mono">vs Earth Geoid: ${propVal.diffOrbitalVsEarth_usDay >= 0 ? '+' : ''}${propVal.diffOrbitalVsEarth_usDay.toFixed(1)} &mu;s/d (Mars&ndash;Earth ${marsShap.phaseDeg.toFixed(1)}&deg;)</div>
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
      renderSnapshot(false);
    });
    analysisBodyEl.querySelector('#tf-mars-shapiro-btn').addEventListener('click', () => {
      const m = timeflowAnalysis.evaluateEllipticalMarsShapiro(accumulator.getEpoch()).value;
      engine.bus.publish({
        tfMarsPhaseDeg: Math.max(0, Math.min(180, m.phaseDeg)),
        distance_m: m.dist_m,
        destLabel: `Mars Shapiro (${m.phaseDeg.toFixed(1)}° ellip.)`,
        activeWorkspace: 'transit',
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
        accumulator.setEpoch(bm.jdTdb);
        selectedId = bm.bodyId || selectedId;
        referenceId = bm.refId || referenceId;
        scaleMode = bm.scaleMode || scaleMode;
        frameOrigin = bm.frameOrigin || frameOrigin;
        if (bm.simMode && bm.simMode !== simMode) switchSimMode(bm.simMode);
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
    for (const btn of analysisBodyEl.querySelectorAll('[data-tfpackdel]')) {
      btn.addEventListener('click', async () => {
        const pkId = btn.dataset.tfpackdel;
        await runsStore?.removeTimeflowPack?.(pkId);
        savedPacks = savedPacks.filter((x) => x.packId !== pkId);
        renderSnapshot(false);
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

  function renderSnapshot(publishBus = false) {
    const stAcc = accumulator.getState();
    const tdbSplit = stAcc.epoch;
    const conv = time.convertFromTdb(tdbSplit);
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

    renderer.camera.setState({ scaleMode });
    renderer.setOptions({
      orbits: showOrbits,
      trails: showTrails,
      labels: showLabels,
      refBeam: showRefBeam,
      filter: activeFilter,
      select: selectedId,
      ref: referenceId,
      retardedOverlay: latestRetardedOverlay,
    });
    renderer.setSnapshot(mainRes.value);

    const parsedRegime = time.parseSpeedExpression(stAcc.speed).value;
    const activeScaleMeta = TIMEFLOW_SCALE_MODES.find((m) => m.id === scaleMode);

    scaleLabelEl.textContent = `${activeScaleMeta.label.toUpperCase()} · ${activeScaleMeta.summary}`;
    overlayEpochEl.textContent = `${conv.utcOrUt1.scaleLabel} ${conv.utcOrUt1.iso.slice(0, 16)}`;
    overlaySpeedEl.textContent = formatSpeedTag(stAcc.speed, stAcc.direction, !isPlaying);

    const jdTdb = conv.tdb.jd;
    const yrDelta = (jdTdb - 2451545.0) / 365.25;
    regimePillEl.textContent =
      simMode === 'sandbox'
        ? 'Hypothetical Sandbox'
        : simMode === 'nbody'
          ? `N-Body (${integrator.toUpperCase()})`
          : parsedRegime.regime === 'lyapunov-chaos-envelope'
            ? 'Chaos Limit (>5 Myr)'
            : Math.abs(yrDelta) > 3000
              ? 'Extrapolated Span'
              : 'Ephemeris Valid';
    framePillEl.textContent = frameOrigin === 'ssb' ? `SSB (${mainRes.value.ssbSunOffset_rSun.toFixed(2)} R☉ wob)` : 'HEJ2000 Helio';

    badgeHost.innerHTML = '';
    const badgeTitle = simMode === 'ephemeris' ? `TIMEFLOW Ephemeris (${selectedId})` : `TIMEFLOW ${simMode.toUpperCase()} (${nbodyPresetId})`;
    badgeHost.appendChild(inspector.makeBadgeButton(mainRes, badgeTitle));

    if (simMode !== 'ephemeris') {
      const nVal = mainRes.value;
      const elapsedYr = (nVal.elapsedSim_s / 31557600).toFixed(3);
      nbodyMetricsEl.innerHTML = `
        <div class="metric-box">
          <div class="metric-top"><span class="metric-label">Energy Drift ΔE/E₀</span></div>
          <div class="metric-value ${nVal.energyDriftRel < 1e-6 ? 'exact' : 'sr'} mono" style="font-size:12px;">${nVal.energyDriftRel.toExponential(2)}</div>
          <div class="metric-sub mono">Max ${nVal.maxEnergyDriftRel.toExponential(1)} · ${nVal.include1PN ? '+1PN GR' : 'Newtonian'}</div>
        </div>
        <div class="metric-box">
          <div class="metric-top"><span class="metric-label">Ang. Mom ΔL/L₀</span></div>
          <div class="metric-value gr mono" style="font-size:12px;">${nVal.angularMomDriftRel.toExponential(2)}</div>
          <div class="metric-sub mono">Steps ${nVal.stepCount} · Δt=${elapsedYr} yr${lastWorkerStepThrottled ? ' · capped' : ''}</div>
        </div>
      `;
    } else {
      nbodyMetricsEl.innerHTML = '';
    }

    clockGridEl.innerHTML = `
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Civil (${escapeHtml(conv.utcOrUt1.scaleLabel)})</span></div>
        <div class="metric-value mono" style="font-size:13px;">${escapeHtml(conv.utcOrUt1.iso)}</div>
        <div class="metric-sub mono">ΔT ≈ ${conv.utcOrUt1.deltaT_s.toFixed(2)} s · MJD ${time.splitEpochToMJD(tdbSplit).toFixed(3)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Dynamical TDB / JD</span></div>
        <div class="metric-value exact mono" style="font-size:13px;">JD ${jdTdb.toFixed(4)}</div>
        <div class="metric-sub mono">T = ${conv.tdb.julianCenturiesJ2000.toFixed(5)} cy · TDB−TT ${conv.tt.tdbMinusTt_s >= 0 ? '+' : ''}${(conv.tt.tdbMinusTt_s * 1000).toFixed(3)} ms</div>
      </div>
    `;

    const selMeta = getBodyMetaSafe(selectedId, mainRes.value);
    const selState = mainRes.value.bodies[selectedId];
    const dqMeta = accuracy.DATA_QUALITY_META[selMeta.qualityTag] ?? accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const beta = selState.speed_ms / constants.c.value;
    const gammaMinus1 = (beta * beta) / (Math.sqrt(Math.max(1e-18, 1 - beta * beta)) * (1 + Math.sqrt(Math.max(1e-18, 1 - beta * beta))));

    inspectorHeadEl.innerHTML = `
      <div class="bench-top">
        <span class="bench-title">${escapeHtml(selMeta.name)}</span>
        <span class="overlay-chip" style="border-color:${dqMeta.colorHex};color:${dqMeta.colorHex};">${escapeHtml(dqMeta.label)} · ${escapeHtml(selMeta.kind)}</span>
      </div>
      <div class="metric-sub">Propagator: <span class="mono">${escapeHtml(selMeta.propagator)}</span>${selMeta.isArtificial ? ' · <strong>Artificial Spacecraft</strong>' : ''} · ${escapeHtml(selMeta.sourceRef)}</div>
    `;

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
    inspectorGridEl.innerHTML = `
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

    const isWarn = Boolean(selState.outOfFitSpan || selMeta.perturbationWarning || simMode === 'sandbox' || scaleMode === 'schematic' || scaleMode === 'log');
    caveatBoxEl.className = `callout ${isWarn ? 'warn' : 'exact'}`;
    caveatBoxEl.innerHTML = `<strong>Model &amp; Uncertainty Note:</strong> ${escapeHtml(selState.validityNote || selMeta.perturbationWarning || activeScaleMeta.summary)}`;

    renderAnalysisPanel(tdbSplit, yrDelta);

    if (publishBus) {
      engine.bus.publish({ tfEpochJD: jdTdb });
    }
    updateButtonStates();
  }

  function stopLoop() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
    lastFrameMs = 0;
  }

  function tick(nowMs) {
    if (!isPlaying || !isVisible) {
      rafId = null;
      return;
    }
    const dtWall = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 0;
    lastFrameMs = nowMs;

    if (simMode === 'ephemeris') {
      if (dtWall > 0) accumulator.step(dtWall);
      const ep = accumulator.getEpoch();
      const ephemRes = ephemeris.getAllStatesAtEpoch(ep, { frameOrigin });
      recordTrailsFromSnapshot(ephemRes.value);
      renderer.setSnapshot(ephemRes.value);
      overlayEpochEl.textContent = `JD ${time.splitEpochToJD(ep).toFixed(3)}`;
      if (nowMs - lastUiRefreshMs >= 90) {
        lastUiRefreshMs = nowMs;
        renderSnapshot(false);
      }
    } else if (dtWall > 0) {
      const accSt = accumulator.getState();
      const deltaSim_s = accSt.direction * accSt.speed * dtWall;
      if (deltaSim_s !== 0) {
        if (worker && workerReady) {
          if (!workerBusy) {
            workerBusy = true;
            worker.postMessage({ type: 'STEP', reqId: ++workerReqId, deltaSim_s, maxSubsteps: 240, frameOrigin });
          }
        } else {
          if (!activeSim) initNBodySystem(nbodyPresetId);
          const stepInfo = nbody.stepSimulation(activeSim, deltaSim_s, { maxSubsteps: 240 });
          lastWorkerStepThrottled = Boolean(stepInfo?.throttled);
          latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
          accumulator.setEpoch(latestNBodyRes.value.jdTdb);
          recordTrailsFromSnapshot(latestNBodyRes.value);
          renderer.setSnapshot(latestNBodyRes.value);
          overlayEpochEl.textContent = `JD ${latestNBodyRes.value.jdTdb.toFixed(3)}`;
          if (nowMs - lastUiRefreshMs >= 90) {
            lastUiRefreshMs = nowMs;
            renderSnapshot(false);
          }
        }
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    stopLoop();
    if (!isPlaying || !isVisible || prefersReducedMotion || typeof requestAnimationFrame !== 'function') {
      return;
    }
    lastFrameMs = 0;
    rafId = requestAnimationFrame(tick);
  }

  populateStaticControls();
  populateSelectors();

  // Event bindings
  container.querySelector('#tf-play-btn').addEventListener('click', () => {
    const st = accumulator.getState();
    if (!isPlaying && st.speed === 0) accumulator.setSpeed(86400);
    isPlaying = !isPlaying;
    accumulator.setPaused(!isPlaying);
    updateButtonStates();
    if (isPlaying) startLoop();
    else {
      stopLoop();
      renderSnapshot(true);
    }
  });

  container.querySelector('#tf-rev-btn').addEventListener('click', () => {
    const nextDir = accumulator.getState().direction < 0 ? 1 : -1;
    accumulator.setDirection(nextDir);
    renderSnapshot(false);
    toast(nextDir < 0 ? 'Simulation running backward in time' : 'Simulation running forward in time');
  });

  container.querySelector('#tf-slower-btn').addEventListener('click', () => {
    const cur = accumulator.getState().speed || 1;
    const next = Math.max(0.01, cur / 4);
    accumulator.setSpeed(next);
    customSpeedInputEl.value = `${next}x`;
    renderSnapshot(false);
  });

  container.querySelector('#tf-faster-btn').addEventListener('click', () => {
    const cur = accumulator.getState().speed || 1;
    const next = Math.min(3.15576e15, cur * 4);
    accumulator.setSpeed(next);
    customSpeedInputEl.value = `${next.toExponential(2)}x`;
    renderSnapshot(false);
  });

  container.querySelector('#tf-reset-btn').addEventListener('click', () => {
    scrubAnchorJD = 2460676.5;
    accumulator.setEpoch(scrubAnchorJD);
    accumulator.setDirection(1);
    accumulator.setSpeed(86400);
    scrubSliderEl.value = '0';
    scrubLblEl.textContent = '+0.00 yr';
    if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
    renderSnapshot(true);
    toast('Reset simulation epoch to 2025-01-01 00:00');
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
    if (activeSim) {
      activeSim.integrator = integrator;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      if (worker && workerReady) {
        worker.postMessage({ type: 'CONFIG', reqId: ++workerReqId, integrator, include1PN, frameOrigin });
      }
    }
    renderSnapshot(false);
  });

  nbody1pnBtn.addEventListener('click', () => {
    include1PN = !include1PN;
    if (activeSim) {
      activeSim.include1PN = include1PN;
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      if (worker && workerReady) {
        worker.postMessage({ type: 'CONFIG', reqId: ++workerReqId, include1PN, frameOrigin });
      }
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
      nbody.mutateBodyState(activeSim, selectedId, { massMult, speedMult });
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      if (worker && workerReady) {
        worker.postMessage({ type: 'MUTATE', reqId: ++workerReqId, bodyId: selectedId, massMult, speedMult, frameOrigin });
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
      nbody.addHypotheticalBody(activeSim, rogueBody);
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
      selectedId = rogueBody.id;
      if (worker && workerReady) {
        worker.postMessage({ type: 'SPAWN', reqId: ++workerReqId, body: rogueBody, frameOrigin });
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
      if (m === 0) {
        isPlaying = false;
        accumulator.setPaused(true);
        stopLoop();
      } else {
        accumulator.setSpeed(m);
        accumulator.setPaused(false);
        isPlaying = true;
        startLoop();
      }
      engine.bus.publish({ tfSpeed: m });
      renderSnapshot(false);
    });
  }

  container.querySelector('#tf-apply-speed').addEventListener('click', () => {
    try {
      const parsed = time.parseSpeedExpression(customSpeedInputEl.value).value;
      if (parsed.multiplier < 0) accumulator.setDirection(-1);
      else accumulator.setDirection(1);
      accumulator.setSpeed(Math.abs(parsed.multiplier));
      isPlaying = Math.abs(parsed.multiplier) > 0;
      accumulator.setPaused(!isPlaying);
      if (isPlaying) startLoop();
      else stopLoop();
      engine.bus.publish({ tfSpeed: Math.abs(parsed.multiplier) });
      renderSnapshot(false);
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
        const m = raw.match(/^([+-]?\d{1,5})-(\d{1,2})-(\d{1,2})(?:[\sT](\d{1,2}):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?)?$/);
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
      scrubAnchorJD = time.splitEpochToJD(targetSplit);
      scrubSliderEl.value = '0';
      scrubLblEl.textContent = '+0.00 yr';
      accumulator.setEpoch(targetSplit);
      if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
      renderSnapshot(true);
    } catch (err) {
      toast(err.message);
    }
  });

  scrubSliderEl.addEventListener('input', () => {
    const offsetDays = Number(scrubSliderEl.value);
    scrubLblEl.textContent = `${offsetDays >= 0 ? '+' : ''}${(offsetDays / 365.25).toFixed(2)} yr`;
    accumulator.setEpoch(time.createSplitEpoch(scrubAnchorJD + offsetDays));
    if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
    renderSnapshot(false);
  });

  for (const btn of eventPillsEl.querySelectorAll('[data-tfevent]')) {
    btn.addEventListener('click', () => {
      const ev = QUICK_EPOCHS.find((x) => x.id === btn.dataset.tfevent);
      if (!ev) return;
      isPlaying = false;
      accumulator.setPaused(true);
      stopLoop();
      scrubAnchorJD = ev.jd;
      scrubSliderEl.value = '0';
      scrubLblEl.textContent = '+0.00 yr';
      accumulator.setEpoch(ev.jd);
      if (ev.body) selectedId = ev.body;
      if (ev.ref) referenceId = ev.ref;
      if (ev.preset) renderer.camera.applyPreset(ev.preset, { focusId: selectedId });
      scaleMode = renderer.camera.state.scaleMode;
      engine.bus.publish({ tfBodyId: selectedId, tfReferenceId: referenceId, tfScaleMode: scaleMode });
      if (simMode !== 'ephemeris') initNBodySystem(nbodyPresetId);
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
      scaleMode = btn.dataset.tfscale;
      renderer.camera.setState({ scaleMode });
      if (scaleMode === 'local') renderer.camera.applyPreset('focus-selected', { focusId: selectedId });
      else if (scaleMode === 'log') renderer.camera.setState({ distance: 14 });
      else if (scaleMode === 'schematic') renderer.camera.setState({ distance: 18 });
      else if (renderer.camera.state.distance < 0.1 || renderer.camera.state.distance > 12) renderer.camera.applyPreset('solar-overview');
      engine.bus.publish({ tfScaleMode: scaleMode });
      renderSnapshot(false);
    });
  }

  for (const btn of camPillsEl.querySelectorAll('[data-tfcam]')) {
    btn.addEventListener('click', () => {
      renderer.camera.applyPreset(btn.dataset.tfcam, { focusId: selectedId });
      scaleMode = renderer.camera.state.scaleMode;
      engine.bus.publish({ tfScaleMode: scaleMode });
      renderSnapshot(false);
    });
  }

  for (const btn of filterPillsEl.querySelectorAll('[data-tffilter]')) {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.tffilter;
      populateSelectors();
      renderSnapshot(false);
    });
  }

  bodySelectEl.addEventListener('change', () => {
    selectedId = bodySelectEl.value;
    engine.bus.publish({ tfBodyId: selectedId });
    renderSnapshot(false);
  });

  refSelectEl.addEventListener('change', () => {
    referenceId = refSelectEl.value;
    engine.bus.publish({ tfReferenceId: referenceId });
    renderSnapshot(false);
  });

  container.querySelector('#tf-origin-helio').addEventListener('click', () => {
    frameOrigin = 'helio';
    if (simMode !== 'ephemeris' && activeSim) {
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
    }
    engine.bus.publish({ tfFrameOrigin: frameOrigin });
    renderSnapshot(false);
  });

  container.querySelector('#tf-origin-ssb').addEventListener('click', () => {
    frameOrigin = 'ssb';
    if (simMode !== 'ephemeris' && activeSim) {
      latestNBodyRes = nbody.getSnapshot(activeSim, { frameOrigin });
    }
    engine.bus.publish({ tfFrameOrigin: frameOrigin });
    renderSnapshot(false);
  });

  container.querySelector('#tf-tog-orbits').addEventListener('click', () => { showOrbits = !showOrbits; renderSnapshot(false); });
  togTrailsBtn.addEventListener('click', () => { showTrails = !showTrails; renderSnapshot(false); });
  clearTrailsBtn.addEventListener('click', () => { trailBuffer.clear(); renderer.draw(); toast('Cleared trail buffers'); });
  container.querySelector('#tf-tog-labels').addEventListener('click', () => { showLabels = !showLabels; renderSnapshot(false); });
  container.querySelector('#tf-tog-beam').addEventListener('click', () => { showRefBeam = !showRefBeam; renderSnapshot(false); });

  container.querySelector('#tf-zoom-in').addEventListener('click', () => { renderer.camera.zoomByFactor(0.75); renderer.draw(); });
  container.querySelector('#tf-zoom-out').addEventListener('click', () => { renderer.camera.zoomByFactor(1.33); renderer.draw(); });

  container.querySelector('#tf-focus-sel-btn').addEventListener('click', () => {
    renderer.camera.applyPreset('focus-selected', { focusId: selectedId });
    scaleMode = renderer.camera.state.scaleMode;
    engine.bus.publish({ tfScaleMode: scaleMode });
    renderSnapshot(false);
  });

  container.querySelector('#tf-fullscreen-btn').addEventListener('click', () => {
    isFullscreen = !isFullscreen;
    const btn = container.querySelector('#tf-fullscreen-btn');
    btn.setAttribute('aria-pressed', String(isFullscreen));
    btn.textContent = isFullscreen ? 'Exit Full' : 'Fullscreen';
    stageEl.style.height = isFullscreen ? 'clamp(420px, 72dvh, 760px)' : 'clamp(310px, 46dvh, 520px)';
    renderer.resize();
  });

  container.querySelector('#tf-transit-btn').addEventListener('click', () => {
    const tdbSplit = accumulator.getEpoch();
    const { relVal } = evaluateActiveGeometry(tdbSplit);
    const selName = getBodyMetaSafe(selectedId, latestNBodyRes?.value).name;
    const refName = getBodyMetaSafe(referenceId, latestNBodyRes?.value).name;
    engine.bus.publish({
      distance_m: Math.max(1000, relVal.distance_m),
      destLabel: `${selName} ↔ ${refName}`,
      activeWorkspace: 'transit',
    });
    toast(`Loaded ${relVal.distance_AU.toFixed(3)} AU light path into Transit`);
  });

  container.querySelector('#tf-gravity-btn').addEventListener('click', () => {
    const ep = accumulator.getEpoch();
    const { mainRes } = evaluateActiveGeometry(ep);
    const sel = getBodyMetaSafe(selectedId, mainRes.value);
    const parentBody = sel?.parentId ? getBodyMetaSafe(sel.parentId, mainRes.value) : null;
    const st = mainRes.value.bodies[selectedId];
    if (selectedId === 'earth' || sel?.parentId === 'sun') {
      engine.bus.publish({ bodyId: 'sun', activeWorkspace: 'gravity' });
    } else if (parentBody?.id === 'earth' && st?.rRel_m) {
      engine.bus.publish({ bodyId: 'earth', radius_m: Math.hypot(...st.rRel_m), activeWorkspace: 'gravity' });
    } else {
      engine.bus.publish({ activeWorkspace: 'gravity' });
    }
    toast(`Linked ${sel?.name ?? selectedId} orbital environment in Gravity`);
  });

  container.querySelector('#tf-obs-btn').addEventListener('click', () => {
    engine.bus.publish({ obsStarId: 'sun', activeWorkspace: 'observatory' });
    toast('Opened Solar evolution & properties in Observatory');
  });

  async function saveCurrentBookmark(titleStr) {
    await initialLoadPromise;
    const ep = accumulator.getEpoch();
    const jdTdb = time.splitEpochToJD(ep);
    const conv = time.convertFromTdb(ep);
    const rec = {
      title: String(titleStr || `${getBodyMetaSafe(selectedId).name} @ ${conv.utcOrUt1.iso.slice(0, 10)}`),
      jdTdb,
      dateLabel: conv.utcOrUt1.iso.slice(0, 16),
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
        subtitle: `${conv.utcOrUt1.scaleLabel} ${conv.utcOrUt1.iso.slice(0, 16)} · ${simMode.toUpperCase()} · ${scaleMode.toUpperCase()}`,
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
        sourceCanvas: canvasEl,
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

  renderSnapshot(false);

  const hostDoc = container.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  const onVisibility = () => {
    if (hostDoc && hostDoc.visibilityState === 'hidden') {
      stopLoop();
    } else if (isVisible && isPlaying) {
      startLoop();
    }
  };
  hostDoc?.addEventListener?.('visibilitychange', onVisibility);

  return {
    onShow() {
      isVisible = true;
      renderer.resize();
      renderSnapshot(false);
      if (isPlaying) startLoop();
    },
    onHide() {
      isVisible = false;
      stopLoop();
    },
    getSimMode: () => simMode,
    setSimMode: switchSimMode,
    stepNBody,
    getNBodyState: () => latestNBodyRes?.value ?? null,
    getTrailStats: () => trailBuffer.stats(),
    getActiveAnalysisTab: () => activeAnalysisTab,
    setChaosYearOffset: applyChaosOffset,
    getChaosProfile: () => latestChaosProfile,
    getRetardedOverlay: () => latestRetardedOverlay,
    setRetardedVisible: (val) => { showRetarded = Boolean(val); renderSnapshot(false); },
    getBookmarks: () => savedBookmarks,
    getEphemerisPacks: () => savedPacks,
    saveCurrentBookmark,
    importEphemerisPackObject,
    getAccumulator: () => accumulator,
    getRenderer: () => renderer,
    destroy() {
      isVisible = false;
      stopLoop();
      stopWorker();
      hostDoc?.removeEventListener?.('visibilitychange', onVisibility);
      renderer.destroy();
    },
  };
}
