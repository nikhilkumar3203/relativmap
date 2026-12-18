/**
 * Workspace 7: RELATIVMAP: TIMEFLOW (Physics-Driven 3D Space & Time Machine).
 * Stage TF-3:
 *  - Interactive Canvas 2D Float64-shifted 3D Solar System & Spacecraft environment.
 *  - Frame-rate-independent Kahan split-JD clock accumulator (Pause/Play/Rev/Slow/Fast/Custom/Date/JD Jump).
 *  - 5 explicit scale modes (Physical 1:1, Enhanced, Log Radial, Local Focus, Schematic) + camera presets.
 *  - Category filters, real-time Object Inspector, SGP4 TLE epoch-age alerts & cross-workspace bridges.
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

export function mountTimeflowView(container, { engine, inspector, toast, exportDialog }) {
  const { time, ephemeris, constants, accuracy } = engine;
  const bodies = ephemeris.listBodies();

  let selectedId = engine.bus.getSnapshot().tfBodyId || 'earth';
  let referenceId = engine.bus.getSnapshot().tfReferenceId || 'sun';
  let scaleMode = engine.bus.getSnapshot().tfScaleMode || 'enhanced';
  let frameOrigin = engine.bus.getSnapshot().tfFrameOrigin || 'helio';
  let activeFilter = 'all';
  let showOrbits = true;
  let showLabels = true;
  let showRefBeam = true;
  let isFullscreen = false;
  let scrubAnchorJD = engine.bus.getSnapshot().tfEpochJD || 2460676.5;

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
      <li><strong>TIMEFLOW 3D Time Machine:</strong> drag to orbit the solar system in 3D, pinch with two fingers to zoom &amp; pan, and tap any planet, moon, comet, or spacecraft to inspect live ephemeris &amp; light-delay vectors.</li>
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
          <button id="tf-tog-labels" class="pill-btn active" type="button">Labels</button>
          <button id="tf-tog-beam" class="pill-btn active" type="button">Light Beam</button>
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
        </div>
      </div>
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

  const renderer = createTimeflowRenderer(canvasEl, engine, {
    onSelectBody(id) {
      selectedId = id;
      renderer.setOptions({ select: id });
      engine.bus.publish({ tfBodyId: id });
      populateSelectors();
      renderSnapshot(false);
    },
  });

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
      { id: 'all', label: 'All (36)' },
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
  }

  function populateSelectors() {
    const filtered = activeFilter === 'all'
      ? bodies
      : bodies.filter((b) => b.kind === activeFilter || b.id === selectedId);
    countLblEl.textContent = String(filtered.length);
    bodySelectEl.innerHTML = filtered
      .map((b) => `<option value="${b.id}" ${b.id === selectedId ? 'selected' : ''}>${escapeHtml(b.name)} (${escapeHtml(b.kind)})</option>`)
      .join('');
    refSelectEl.innerHTML = bodies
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
    container.querySelector('#tf-tog-labels').className = `pill-btn ${showLabels ? 'active' : ''}`;
    container.querySelector('#tf-tog-beam').className = `pill-btn ${showRefBeam ? 'active' : ''}`;
  }

  function renderSnapshot(publishBus = false) {
    const stAcc = accumulator.getState();
    const tdbSplit = stAcc.epoch;
    const conv = time.convertFromTdb(tdbSplit);
    const ephemRes = ephemeris.getAllStatesAtEpoch(tdbSplit, { frameOrigin });
    const relRes = ephemeris.evaluateRelativeGeometry(selectedId, referenceId, tdbSplit, { observerId: 'earth', frameOrigin });

    renderer.camera.setState({ scaleMode });
    renderer.setOptions({
      orbits: showOrbits,
      labels: showLabels,
      refBeam: showRefBeam,
      filter: activeFilter,
      select: selectedId,
      ref: referenceId,
    });
    renderer.setSnapshot(ephemRes.value);

    const parsedRegime = time.parseSpeedExpression(stAcc.speed).value;
    const activeScaleMeta = TIMEFLOW_SCALE_MODES.find((m) => m.id === scaleMode);

    scaleLabelEl.textContent = `${activeScaleMeta.label.toUpperCase()} · ${activeScaleMeta.summary}`;
    overlayEpochEl.textContent = `${conv.utcOrUt1.scaleLabel} ${conv.utcOrUt1.iso.slice(0, 16)}`;
    overlaySpeedEl.textContent = formatSpeedTag(stAcc.speed, stAcc.direction, !isPlaying);

    const jdTdb = conv.tdb.jd;
    const yrDelta = (jdTdb - 2451545.0) / 365.25;
    regimePillEl.textContent =
      parsedRegime.regime === 'lyapunov-chaos-envelope'
        ? 'Chaos Limit (>5 Myr)'
        : Math.abs(yrDelta) > 3000
          ? 'Extrapolated Span'
          : 'Ephemeris Valid';
    framePillEl.textContent = frameOrigin === 'ssb' ? `SSB (${ephemRes.value.ssbSunOffset_rSun.toFixed(2)} R☉ wob)` : 'HEJ2000 Helio';

    badgeHost.innerHTML = '';
    badgeHost.appendChild(inspector.makeBadgeButton(ephemRes, `TIMEFLOW Ephemeris (${selectedId})`));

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

    const selMeta = ephemeris.getBody(selectedId);
    const selState = ephemRes.value.bodies[selectedId];
    const relVal = relRes.value;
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
          : `Alt ${selState.altitude_km?.toFixed(1) ?? '—'} km`;

    const speedSub = selState.relSpeed_kms !== undefined
      ? `Parent-rel ${selState.relSpeed_kms.toFixed(3)} km/s · β=${beta.toExponential(2)}`
      : `β = ${beta.toExponential(3)} · (γ−1)=${gammaMinus1.toExponential(2)}`;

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
        <div class="metric-top"><span class="metric-label">Dist to ${escapeHtml(ephemeris.getBody(referenceId)?.name ?? referenceId)}</span></div>
        <div class="metric-value gr mono" style="font-size:13px;">${relVal.distance_AU < 0.01 ? `${relVal.distance_km.toFixed(0)} km` : `${relVal.distance_AU.toFixed(4)} AU`}</div>
        <div class="metric-sub mono">1-way light: ${engine.units.formatDuration(relVal.oneWayLightTime_s)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Orbital Geometry</span></div>
        <div class="metric-value mono" style="font-size:12px;">R ${(selMeta.radius_m / 1000).toFixed(0)} km</div>
        <div class="metric-sub mono">${escapeHtml(elText)}</div>
      </div>
    `;

    const isWarn = Boolean(selState.outOfFitSpan || selMeta.perturbationWarning || scaleMode === 'schematic' || scaleMode === 'log');
    caveatBoxEl.className = `callout ${isWarn ? 'warn' : 'exact'}`;
    caveatBoxEl.innerHTML = `<strong>Model &amp; Uncertainty Note:</strong> ${escapeHtml(selState.validityNote || selMeta.perturbationWarning || activeScaleMeta.summary)}`;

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
    if (lastFrameMs > 0) {
      const dtWall = (nowMs - lastFrameMs) / 1000;
      accumulator.step(dtWall);
    }
    lastFrameMs = nowMs;

    // Update canvas every frame, throttle heavy DOM string rebuilds ~15 Hz on mobile
    const ep = accumulator.getEpoch();
    const ephemRes = ephemeris.getAllStatesAtEpoch(ep, { frameOrigin });
    renderer.setSnapshot(ephemRes.value);
    overlayEpochEl.textContent = `JD ${time.splitEpochToJD(ep).toFixed(3)}`;

    if (nowMs - lastUiRefreshMs >= 90) {
      lastUiRefreshMs = nowMs;
      renderSnapshot(false);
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
    renderSnapshot(true);
    toast('Reset simulation epoch to 2025-01-01 00:00');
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
      renderSnapshot(true);
    } catch (err) {
      toast(err.message);
    }
  });

  scrubSliderEl.addEventListener('input', () => {
    const offsetDays = Number(scrubSliderEl.value);
    scrubLblEl.textContent = `${offsetDays >= 0 ? '+' : ''}${(offsetDays / 365.25).toFixed(2)} yr`;
    accumulator.setEpoch(time.createSplitEpoch(scrubAnchorJD + offsetDays));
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
      populateSelectors();
      renderSnapshot(true);
      toast(`Jumped to ${ev.label}`);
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
    engine.bus.publish({ tfFrameOrigin: frameOrigin });
    renderSnapshot(false);
  });

  container.querySelector('#tf-origin-ssb').addEventListener('click', () => {
    frameOrigin = 'ssb';
    engine.bus.publish({ tfFrameOrigin: frameOrigin });
    renderSnapshot(false);
  });

  container.querySelector('#tf-tog-orbits').addEventListener('click', () => { showOrbits = !showOrbits; renderSnapshot(false); });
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
    const rel = ephemeris.evaluateRelativeGeometry(selectedId, referenceId, tdbSplit, { frameOrigin }).value;
    const selName = ephemeris.getBody(selectedId)?.name ?? selectedId;
    const refName = ephemeris.getBody(referenceId)?.name ?? referenceId;
    engine.bus.publish({
      distance_m: Math.max(1000, rel.distance_m),
      destLabel: `${selName} ↔ ${refName}`,
      activeWorkspace: 'transit',
    });
    toast(`Loaded ${rel.distance_AU.toFixed(3)} AU light path into Transit`);
  });

  container.querySelector('#tf-gravity-btn').addEventListener('click', () => {
    const sel = ephemeris.getBody(selectedId);
    const parentBody = sel?.parentId ? ephemeris.getBody(sel.parentId) : null;
    const st = ephemeris.getAllStatesAtEpoch(accumulator.getEpoch(), { frameOrigin }).value.bodies[selectedId];
    if (selectedId === 'earth' || sel?.parentId === 'sun') {
      engine.bus.publish({ bodyId: 'sun', activeWorkspace: 'gravity' });
    } else if (parentBody?.id === 'earth' && st?.rRel_m) {
      engine.bus.publish({ bodyId: 'earth', radius_m: Math.hypot(...st.rRel_m), activeWorkspace: 'gravity' });
    } else {
      engine.bus.publish({ activeWorkspace: 'gravity' });
    }
    toast(`Linked ${sel?.name ?? selectedId} orbital environment in Gravity`);
  });

  container.querySelector('#tf-card-btn').addEventListener('click', async () => {
    const ep = accumulator.getEpoch();
    const conv = time.convertFromTdb(ep);
    const all = ephemeris.getAllStatesAtEpoch(ep, { frameOrigin }).value;
    const rel = ephemeris.evaluateRelativeGeometry(selectedId, referenceId, ep, { frameOrigin }).value;
    const selMeta = ephemeris.getBody(selectedId);
    const selState = all.bodies[selectedId];
    try {
      const blob = await exportVerticalCardPng({
        title: `TIMEFLOW: ${selMeta.name}`,
        subtitle: `${conv.utcOrUt1.scaleLabel} ${conv.utcOrUt1.iso.slice(0, 16)} · ${scaleMode.toUpperCase()}`,
        badgeLabel: scaleMode === 'physical' ? 'EXACT' : 'WEAK-FIELD',
        badgeHex: scaleMode === 'physical' ? '#2DD4BF' : '#F59E0B',
        accentHex: selMeta.colorHex || '#38BDF8',
        metrics: [
          { label: 'Helio Distance', value: `${selState.heliocentricDist_AU.toFixed(4)} AU` },
          { label: 'Orbital Speed', value: `${selState.speed_kms.toFixed(2)} km/s` },
          { label: `Dist to ${referenceId}`, value: rel.distance_AU < 0.01 ? `${rel.distance_km.toFixed(0)} km` : `${rel.distance_AU.toFixed(4)} AU` },
          { label: '1-Way Light Lag', value: engine.units.formatDuration(rel.oneWayLightTime_s) },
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
    getAccumulator: () => accumulator,
    getRenderer: () => renderer,
    destroy() {
      isVisible = false;
      stopLoop();
      hostDoc?.removeEventListener?.('visibilitychange', onVisibility);
      renderer.destroy();
    },
  };
}
