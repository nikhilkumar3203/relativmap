/**
 * Workspace 2: Velocity (Special Relativity & Optical Lab).
 * Separates coordinated MEASUREMENT frames from Terrell-Penrose OPTICAL camera views.
 */

import { createVelocityRenderer } from '../render/velocity-canvas.js';
import { createTerrellRenderer } from '../render/terrell-canvas.js';
import { createAndromedaRenderer } from '../render/andromeda-canvas.js';
import { createBoostRenderer } from '../render/boost-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';

const MAX_ETA = 15; // cosh(15) ~ 1.63e6 (above Andromeda 1g peak ~14.78)

export function mountVelocityView(container, { engine, inspector, toast, exportDialog }) {
  container.innerHTML = `
    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Ruler-Frame (MEASUREMENT):</strong> equal-time length measured by synchronized lab rulers (<span class="mono">L0/&gamma;</span>).</li>
          <li><strong>Camera View (OPTICAL):</strong> what a pinhole lens actually photographs (Terrell&ndash;Penrose rotation + Doppler colors).</li>
          <li><strong>Andromeda Paradox:</strong> stroll at <span class="mono">&plusmn;1.4 m/s</span> and watch your tilted &ldquo;Now&rdquo; plane jump by <strong>&plusmn;4.33 days</strong> at Andromeda!</li>
          <li><strong>Minkowski Boost (x, ct):</strong> watch moving observer axes (<span class="mono">x&prime;, ct&prime;</span>) scissor symmetrically toward the 45&deg; light cone around your live spacetime event.</li>
        </ul>
        <div class="pill-row" style="margin-bottom:8px;" role="group" aria-label="Velocity representation mode">
          <button type="button" class="pill-btn active active-sr" id="vel-mode-meas">Ruler-Frame (MEASUREMENT)</button>
          <button type="button" class="pill-btn" id="vel-mode-opt">Camera View (OPTICAL / Terrell–Penrose)</button>
          <button type="button" class="pill-btn" id="vel-mode-andromeda">Andromeda Paradox (Simultaneity)</button>
          <button type="button" class="pill-btn" id="vel-mode-boost">Minkowski Boost (x, ct)</button>
        </div>
        <div id="vel-shape-row" class="pill-row" style="display:none;margin-bottom:8px;">
          <button type="button" class="pill-btn active active-exact" id="vel-shape-cube">Wireframe Cube</button>
          <button type="button" class="pill-btn" id="vel-shape-sphere">Wireframe Sphere</button>
          <button type="button" class="pill-btn" id="vel-shape-grid">City Corridor Grid</button>
        </div>
        <div class="canvas-stage velocity-stage" id="vel-meas-stage">
          <canvas id="velocity-canvas" aria-label="Ruler-frame Lorentz contraction and gamma curve"></canvas>
        </div>
        <div class="canvas-stage velocity-stage" id="vel-opt-stage" style="display:none;">
          <canvas id="terrell-canvas" aria-label="Terrell-Penrose optical appearance vs Lorentz contraction"></canvas>
        </div>
        <div class="canvas-stage velocity-stage" id="vel-andromeda-stage" style="display:none;">
          <canvas id="andromeda-canvas" aria-label="Andromeda Paradox simultaneity slice across cosmic distances"></canvas>
        </div>
        <div class="canvas-stage velocity-stage" id="vel-boost-stage" style="display:none;">
          <canvas id="boost-canvas" aria-label="Interactive Minkowski Lorentz boost axes and light cone"></canvas>
        </div>
        <div class="callout" id="vel-mode-callout" style="margin-top:8px;">
          <strong>MEASUREMENT Mode:</strong> Equal-time coordinate ruler contraction (<span class="mono">L0 / gamma</span>) measured by synchronized clocks. Switch to <strong>Camera View</strong> to see what a pinhole lens actually photographs.
        </div>
      </div>

      <div class="list-stack">
        <div class="card" id="vel-rapidity-card">
          <div class="card-header">
            <h2 class="card-title">Rapidity Control (&eta; = artanh &beta;)</h2>
            <span id="vel-speed-readout" class="mono" style="color:var(--color-exact);font-weight:700;">0.000000c</span>
          </div>
          <ul class="guide-points">
            <li><strong>Why rapidity?</strong> Dragging stays smooth both at walking speed and extreme <span class="mono">0.9999c</span>; use <strong>&minus; / +</strong> for fine steps.</li>
            <li><strong>Baseline &amp; Mass:</strong> choose your Atlas route or a test length (<span class="mono">L0</span>), plus object mass to inspect real kinetic-energy cost.</li>
          </ul>
          <div class="slider-row">
            <button type="button" class="stepper-btn" id="vel-minus" aria-label="Decrease rapidity">&minus;</button>
            <input id="vel-eta-slider" type="range" min="0" max="1000" step="1" value="0" aria-label="Rapidity slider" />
            <button type="button" class="stepper-btn" id="vel-plus" aria-label="Increase rapidity">+</button>
          </div>
          <div class="pill-row" style="margin-top:8px;">
            <button type="button" class="pill-btn" data-beta="0">0c</button>
            <button type="button" class="pill-btn" data-walk="1">Walk 1.4 m/s</button>
            <button type="button" class="pill-btn" data-beta="0.1">0.1c</button>
            <button type="button" class="pill-btn" data-beta="0.5">0.5c</button>
            <button type="button" class="pill-btn" data-beta="0.86602540378">0.866c</button>
            <button type="button" class="pill-btn" data-beta="0.99">0.99c</button>
            <button type="button" class="pill-btn" data-beta="0.994">Muon 0.994c</button>
          </div>
          <div class="field-grid" style="margin-top:10px;">
            <div class="field">
              <label for="vel-baseline">Baseline Length (L0)</label>
              <select id="vel-baseline">
                <option value="atlas">Active Atlas Route</option>
                <option value="earth-diam">Earth Diameter (12,742 km)</option>
                <option value="au">1 AU (Sun–Earth)</option>
                <option value="km">1 km Test Track</option>
                <option value="meter">1 m Meter Stick</option>
              </select>
            </div>
            <div class="field">
              <label for="vel-mass">Object Mass (Energy Check)</label>
              <select id="vel-mass">
                <option value="0.1">0.1 kg (light phone)</option>
                <option value="1" selected>1 kg reference</option>
                <option value="1200">1,200 kg car</option>
                <option value="100000">100,000 kg probe</option>
              </select>
            </div>
          </div>
        </div>

        <div class="card" id="vel-andromeda-card" style="display:none;">
          <div class="card-header">
            <h2 class="card-title">Walking Speed vs Andromeda (2.537 Mly)</h2>
            <span id="vel-walk-readout" class="mono" style="color:var(--color-exact);font-weight:700;">+1.4 m/s</span>
          </div>
          <ul class="guide-points">
            <li><strong>Positive (+ m/s)</strong> = walking <em>toward</em> Andromeda; <strong>Negative (&minus; m/s)</strong> = walking <em>away</em>. Notice &gamma; stays essentially <span class="mono">1.000000</span>, yet huge distance <span class="mono">D</span> magnifies <span class="mono">v&middot;D/c&sup2;</span> into days!</li>
          </ul>
          <div class="slider-row">
            <button type="button" class="stepper-btn" id="vel-walk-minus" aria-label="Decrease walking speed">&minus;</button>
            <input id="vel-walk-slider" type="range" min="-100" max="100" step="1" value="14" aria-label="Walking speed slider (tenths of m/s)" />
            <button type="button" class="stepper-btn" id="vel-walk-plus" aria-label="Increase walking speed">+</button>
          </div>
          <div class="pill-row" style="margin-top:8px;">
            <button type="button" class="pill-btn" data-walkms="-10">Sprint Away (&minus;10 m/s)</button>
            <button type="button" class="pill-btn" data-walkms="-1.4">Walk Away (&minus;1.4 m/s)</button>
            <button type="button" class="pill-btn" data-walkms="0">Stand Still (0)</button>
            <button type="button" class="pill-btn active active-exact" data-walkms="1.4">Walk Toward (+1.4 m/s)</button>
            <button type="button" class="pill-btn" data-walkms="10">Sprint Toward (+10 m/s)</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Relativistic Readouts</h2>
          </div>
          <ul class="guide-points">
            <li><strong>Tap any accuracy badge</strong> (<span class="mono">EXACT</span>, <span class="mono">WEAK-FIELD</span>, etc.) to inspect model limits, assumptions, and citations.</li>
            <li><strong>Preview in Transit / Export Card:</strong> send speed to the Twin Paradox, or export a 1080&times;1920 PNG explainer card.</li>
          </ul>
          <div class="metric-grid" id="vel-metrics"></div>
          <div class="btn-row" style="margin-top:10px;">
            <button type="button" class="btn" id="vel-send-transit">&rarr; Preview in Transit</button>
            <button type="button" class="btn btn-primary" id="vel-export-card">Export 1080×1920 Card</button>
          </div>
        </div>

        <div class="card" id="vel-add-card">
          <div class="card-header">
            <h2 class="card-title">Relativistic Velocity Addition (1D)</h2>
            <span id="vel-add-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Why velocities never pass c:</strong> launch probe <span class="mono">v</span> inside ship <span class="mono">u</span> — Einstein&rsquo;s formula <span class="mono">(u+v)/(1+uv/c&sup2;)</span> always keeps <span class="mono">|w| &lt; c</span> even when Galilean <span class="mono">u+v</span> exceeds <span class="mono">c</span>!</li>
          </ul>
          <div class="field-grid">
            <div class="field">
              <label for="vel-add-u">Ship Boost u: <span id="vel-add-u-lbl" class="mono">+0.800c</span></label>
              <input id="vel-add-u" type="range" min="-990" max="990" step="10" value="800" />
            </div>
            <div class="field">
              <label for="vel-add-v">Probe Launch v: <span id="vel-add-v-lbl" class="mono">+0.800c</span></label>
              <input id="vel-add-v" type="range" min="-990" max="990" step="10" value="800" />
            </div>
          </div>
          <div class="pill-row" style="margin-top:8px;">
            <button type="button" class="pill-btn" id="vel-add-sync">Set u = Active β</button>
            <button type="button" class="pill-btn" data-uv="0.8,0.8">0.8c + 0.8c</button>
            <button type="button" class="pill-btn" data-uv="0.9,-0.9">0.9c &minus; 0.9c</button>
          </div>
          <div class="metric-grid" id="vel-add-metrics" style="margin-top:10px;"></div>
        </div>

        <div class="card" id="vel-spec-card">
          <div class="card-header">
            <h2 class="card-title">Relativistic Optical Doppler Spectrum</h2>
            <span id="vel-spec-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Color shift vs active speed (&eta;):</strong> light shifts to shorter wavelengths when <strong>approaching</strong> (<span class="mono">e<sup>&minus;&eta;</sup></span>), longer when <strong>receding</strong> (<span class="mono">e<sup>+&eta;</sup></span>), and still redshifts at <strong>90&deg; transverse</strong> (<span class="mono">&gamma;&middot;&lambda;<sub>0</sub></span>) solely from time dilation!</li>
          </ul>
          <div class="pill-row" id="vel-spec-pills">
            <button type="button" class="pill-btn active active-exact" data-nm="532">532 nm Laser</button>
            <button type="button" class="pill-btn" data-nm="589">589 nm Sodium</button>
            <button type="button" class="pill-btn" data-nm="656.3">656 nm H-&alpha;</button>
            <button type="button" class="pill-btn" data-nm="121.6">122 nm Lyman UV</button>
          </div>
          <div id="vel-spec-swatches" class="metric-grid" style="margin-top:10px;"></div>
        </div>

        <div class="card" id="vel-causal-card">
          <div class="card-header">
            <h2 class="card-title">Causal Light-Cone &amp; Interval (s&sup2;)</h2>
            <span id="vel-causal-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Test whether two events can cause each other:</strong> drag Event Time Gap (<span class="mono">&Delta;t</span> ms) and Distance (<span class="mono">&Delta;x</span> km) to switch between <strong>TIMELIKE</strong> (causal link possible) and <strong>SPACELIKE</strong> (time order flips above threshold <span class="mono">&beta;</span>!).</li>
          </ul>
          <div class="field-grid">
            <div class="field">
              <label for="vel-causal-dt">Time Gap &Delta;t: <span id="vel-causal-dt-lbl" class="mono">45.0 ms</span></label>
              <input id="vel-causal-dt" type="range" min="0" max="1000" step="5" value="450" />
            </div>
            <div class="field">
              <label for="vel-causal-dx">Separation &Delta;x: <span id="vel-causal-dx-lbl" class="mono">10,000 km</span></label>
              <input id="vel-causal-dx" type="range" min="500" max="40000" step="500" value="10000" />
            </div>
          </div>
          <div class="pill-row" style="margin-top:8px;">
            <button type="button" class="pill-btn" id="vel-causal-sync">Match Active Atlas Corridor</button>
          </div>
          <div class="metric-grid" id="vel-causal-metrics" style="margin-top:10px;"></div>
        </div>

        <div class="card" id="vel-beam-card">
          <div class="card-header">
            <h2 class="card-title">Relativistic Aberration &amp; Headlight Beaming</h2>
            <span id="vel-beam-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Why fast stars &amp; jets pile forward:</strong> drag Emission Angle (<span class="mono">&theta;</span> in the source rest frame; <span class="mono">0&deg;</span> = straight ahead, <span class="mono">90&deg;</span> = sideways) while adjusting speed <span class="mono">&eta;</span> to inspect apparent angle <span class="mono">&theta;&prime;</span> and bolometric beaming (<span class="mono">&delta;<sup>4</sup></span>).</li>
          </ul>
          <div class="field">
            <label for="vel-beam-angle">Source Emission Angle &theta;: <span id="vel-beam-angle-lbl" class="mono">90°</span></label>
            <input id="vel-beam-angle" type="range" min="0" max="180" step="1" value="90" />
          </div>
          <div class="pill-row" style="margin-top:8px;">
            <button type="button" class="pill-btn" data-bdeg="0">0° Ahead</button>
            <button type="button" class="pill-btn" data-bdeg="45">45°</button>
            <button type="button" class="pill-btn active active-exact" data-bdeg="90">90° Sideways</button>
            <button type="button" class="pill-btn" data-bdeg="135">135°</button>
            <button type="button" class="pill-btn" data-bdeg="180">180° Behind</button>
          </div>
          <div class="metric-grid" id="vel-beam-metrics" style="margin-top:10px;"></div>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#velocity-canvas');
  const terrellCanvas = container.querySelector('#terrell-canvas');
  const andromedaCanvas = container.querySelector('#andromeda-canvas');
  const boostCanvas = container.querySelector('#boost-canvas');
  const measStage = container.querySelector('#vel-meas-stage');
  const optStage = container.querySelector('#vel-opt-stage');
  const andromedaStage = container.querySelector('#vel-andromeda-stage');
  const boostStage = container.querySelector('#vel-boost-stage');
  const rapidityCard = container.querySelector('#vel-rapidity-card');
  const andromedaCard = container.querySelector('#vel-andromeda-card');
  const shapeRow = container.querySelector('#vel-shape-row');
  const modeCallout = container.querySelector('#vel-mode-callout');
  const modeMeasBtn = container.querySelector('#vel-mode-meas');
  const modeOptBtn = container.querySelector('#vel-mode-opt');
  const modeAndrBtn = container.querySelector('#vel-mode-andromeda');
  const modeBoostBtn = container.querySelector('#vel-mode-boost');
  const shapeCubeBtn = container.querySelector('#vel-shape-cube');
  const shapeSphereBtn = container.querySelector('#vel-shape-sphere');
  const shapeGridBtn = container.querySelector('#vel-shape-grid');
  const slider = container.querySelector('#vel-eta-slider');
  const speedReadout = container.querySelector('#vel-speed-readout');
  const walkSlider = container.querySelector('#vel-walk-slider');
  const walkReadout = container.querySelector('#vel-walk-readout');
  const baselineSel = container.querySelector('#vel-baseline');
  const massSel = container.querySelector('#vel-mass');
  const metricsEl = container.querySelector('#vel-metrics');
  const addUSlider = container.querySelector('#vel-add-u');
  const addVSlider = container.querySelector('#vel-add-v');
  const addULbl = container.querySelector('#vel-add-u-lbl');
  const addVLbl = container.querySelector('#vel-add-v-lbl');
  const addMetricsEl = container.querySelector('#vel-add-metrics');
  const addBadgeEl = container.querySelector('#vel-add-badge');
  const specBadgeEl = container.querySelector('#vel-spec-badge');
  const specSwatchesEl = container.querySelector('#vel-spec-swatches');
  const causalDtSlider = container.querySelector('#vel-causal-dt');
  const causalDxSlider = container.querySelector('#vel-causal-dx');
  const causalDtLbl = container.querySelector('#vel-causal-dt-lbl');
  const causalDxLbl = container.querySelector('#vel-causal-dx-lbl');
  const causalBadgeEl = container.querySelector('#vel-causal-badge');
  const causalMetricsEl = container.querySelector('#vel-causal-metrics');
  const beamAngleSlider = container.querySelector('#vel-beam-angle');
  const beamAngleLbl = container.querySelector('#vel-beam-angle-lbl');
  const beamBadgeEl = container.querySelector('#vel-beam-badge');
  const beamMetricsEl = container.querySelector('#vel-beam-metrics');
  let addU = 0.8;
  let addV = 0.8;
  let restWavelength_nm = 532;
  let causalDt_ms = 45.0;
  let causalDx_km = 10000;
  let beamAngleDeg = 90;

  function renderCausality(eta) {
    const safeBeta = Math.min(0.999999999, Math.tanh(Math.max(0, eta)));
    const res = engine.sr.invariantInterval1D({
      dt_s: causalDt_ms * 1e-3,
      dx_m: causalDx_km * 1000,
      beta: safeBeta,
    });
    const v = res.value;
    causalDtLbl.textContent = `${causalDt_ms.toFixed(1)} ms`;
    causalDxLbl.textContent = `${Math.round(causalDx_km).toLocaleString('en-US')} km`;
    causalDtSlider.value = String(Math.round(causalDt_ms * 10));
    causalDxSlider.value = String(Math.round(causalDx_km));
    causalBadgeEl.innerHTML = '';
    causalBadgeEl.appendChild(inspector.makeBadgeButton(res, 'Minkowski Spacetime Interval'));
    causalMetricsEl.innerHTML = '';

    const mkCausal = (label, valueText, subText, cls) => {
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
      val.textContent = valueText;
      const sub = document.createElement('div');
      sub.className = 'metric-sub';
      sub.textContent = subText;
      box.append(top, val, sub);
      return box;
    };

    const classColor = v.classification === 'TIMELIKE' ? 'exact' : v.classification === 'SPACELIKE' ? 'warn' : 'sr';
    causalMetricsEl.append(
      mkCausal(
        'Causality Class',
        v.classification,
        v.classification === 'TIMELIKE'
          ? `Reachable at β >= ${v.requiredBetaToConnect.toFixed(3)}c`
          : v.classification === 'SPACELIKE'
            ? v.requiredBetaToReverseOrder > 0
              ? `Order reverses for β > ${v.requiredBetaToReverseOrder.toFixed(3)}c`
              : 'Pure spatial gap (Δt = 0)'
            : 'Connected cleanly at speed c',
        classColor,
      ),
      mkCausal(
        v.classification === 'SPACELIKE' ? 'Proper Distance D0' : 'Proper Time Δτ',
        v.classification === 'SPACELIKE'
          ? `${(v.properDistance_m / 1000).toFixed(1)} km`
          : `${(v.properTime_s * 1000).toFixed(2)} ms`,
        `Boosted Δt′ = ${(v.dtPrime_s * 1000).toFixed(2)} ms${v.orderReversed ? ' (REVERSED!)' : ''}`,
        v.orderReversed ? 'warn' : 'sr',
      ),
    );
    return res;
  }

  function renderBeaming(eta) {
    const safeBeta = Math.min(0.999999999, Math.tanh(Math.max(0, eta)));
    const res = engine.sr.aberrationAndBeaming(beamAngleDeg, safeBeta);
    const v = res.value;
    beamAngleLbl.textContent = `${Math.round(beamAngleDeg)}°`;
    beamAngleSlider.value = String(Math.round(beamAngleDeg));
    container.querySelectorAll('[data-bdeg]').forEach((btn) => {
      btn.className = `pill-btn ${Number(btn.dataset.bdeg) === Math.round(beamAngleDeg) ? 'active active-exact' : ''}`;
    });
    beamBadgeEl.innerHTML = '';
    beamBadgeEl.appendChild(inspector.makeBadgeButton(res, 'Relativistic Aberration & Headlight Beaming'));
    beamMetricsEl.innerHTML = '';
    const mkBeam = (label, valueText, subText, cls) => {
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
      val.textContent = valueText;
      const sub = document.createElement('div');
      sub.className = 'metric-sub';
      sub.textContent = subText;
      box.append(top, val, sub);
      return box;
    };
    beamMetricsEl.append(
      mkBeam('Observed Angle θ′', `${v.thetaObsDeg.toFixed(2)}°`, `Shift: ${v.angleShiftDeg >= 0 ? '+' : ''}${v.angleShiftDeg.toFixed(2)}° vs rest`, v.isBeamedForward ? 'exact' : 'gr'),
      mkBeam('Headlight Cone (1/γ)', `${v.headlightConeDeg.toFixed(2)}°`, 'Half-angle of forward hemisphere', 'sr'),
      mkBeam('Doppler Factor (δ)', v.dopplerFactor >= 1e4 ? `${v.dopplerFactor.toExponential(2)}×` : `${v.dopplerFactor.toFixed(4)}×`, `Spectral flux δ³ = ${v.beamingSpectral >= 1e4 ? v.beamingSpectral.toExponential(2) : v.beamingSpectral.toFixed(3)}×`, 'exact'),
      mkBeam('Bolometric Beam (δ⁴)', v.beamingBolometric >= 1e4 ? `${v.beamingBolometric.toExponential(2)}×` : `${v.beamingBolometric.toFixed(3)}×`, 'Integrated intensity boost', v.beamingBolometric >= 2 ? 'warn' : ''),
    );
  }

  function syncBoostDiagram(eta, causalRes) {
    const boostGrid = engine.sr.minkowskiBoostGrid(eta).value;
    const c = engine.constants.c.value;
    const cDt = causalDt_ms * 1e-3 * c;
    const dx = causalDx_km * 1000;
    const maxRef = Math.max(cDt, dx, 1e6);
    boostRenderer.setState({
      beta: Math.tanh(eta),
      eta,
      boostGrid,
      eventNormX: (dx / maxRef) * 1.5,
      eventNormT: (cDt / maxRef) * 1.5,
      classification: causalRes?.value?.classification ?? 'TIMELIKE',
    });
  }

  function formatWavelengthNm(nm) {
    if (nm >= 1e9) return `${(nm / 1e9).toExponential(2)} m`;
    if (nm >= 1e6) return `${(nm / 1e6).toFixed(2)} mm`;
    if (nm >= 10000) return `${(nm / 1000).toFixed(2)} µm`;
    if (nm < 0.01) return `${(nm * 1000).toExponential(2)} pm`;
    return `${nm >= 100 ? nm.toFixed(1) : nm.toFixed(2)} nm`;
  }

  function renderSpectrum(eta) {
    const res = engine.sr.dopplerSpectrumFromRapidity(eta, restWavelength_nm);
    const s = res.value;
    container.querySelectorAll('#vel-spec-pills [data-nm]').forEach((btn) => {
      btn.className = `pill-btn ${Math.abs(Number(btn.dataset.nm) - restWavelength_nm) < 0.2 ? 'active active-exact' : ''}`;
    });
    specBadgeEl.innerHTML = '';
    specBadgeEl.appendChild(inspector.makeBadgeButton(res, 'Optical Doppler Spectrum Shift'));
    specSwatchesEl.innerHTML = '';

    const tiles = [
      { title: 'Approaching (0°)', nm: s.approachingWavelength_nm, band: s.approachingBand, hex: s.approachingColorHex },
      { title: 'Rest Emitter', nm: s.restWavelength_nm, band: s.restBand, hex: s.restColorHex },
      { title: 'Transverse (90°)', nm: s.transverseWavelength_nm, band: s.transverseBand, hex: s.transverseColorHex },
      { title: 'Receding (180°)', nm: s.recedingWavelength_nm, band: s.recedingBand, hex: s.recedingColorHex },
    ];
    for (const t of tiles) {
      const box = document.createElement('div');
      box.className = 'metric-box';
      box.style.borderLeft = `4px solid ${t.hex}`;
      box.innerHTML = `
        <div class="metric-top"><span class="metric-label">${t.title}</span></div>
        <div class="metric-value mono" style="color:${t.hex};">${formatWavelengthNm(t.nm)}</div>
        <div class="metric-sub">${t.band}</div>
      `;
      specSwatchesEl.appendChild(box);
    }
  }

  function renderVelocityAddition() {
    const res = engine.sr.velocityAddition1D(addU, addV);
    const { beta: combinedBeta, galileanBeta: classicalSum } = res.value;
    addULbl.textContent = `${addU >= 0 ? '+' : ''}${addU.toFixed(3)}c`;
    addVLbl.textContent = `${addV >= 0 ? '+' : ''}${addV.toFixed(3)}c`;
    addUSlider.value = String(Math.round(addU * 1000));
    addVSlider.value = String(Math.round(addV * 1000));
    addBadgeEl.innerHTML = '';
    addBadgeEl.appendChild(inspector.makeBadgeButton(res, 'Relativistic Velocity Addition (1D)'));
    addMetricsEl.innerHTML = '';
    const galExceeds = Math.abs(classicalSum) >= 1;
    const mk = (label, valueText, subText, cls) => {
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
      val.textContent = valueText;
      const sub = document.createElement('div');
      sub.className = 'metric-sub';
      sub.textContent = subText;
      box.append(top, val, sub);
      return box;
    };
    addMetricsEl.append(
      mk('Relativistic Sum w', `${combinedBeta >= 0 ? '+' : ''}${combinedBeta.toFixed(5)}c`, `|w| always < c (η_w = ${Math.atanh(combinedBeta).toFixed(3)})`, 'exact'),
      mk('Classical Galilean (u+v)', `${classicalSum >= 0 ? '+' : ''}${classicalSum.toFixed(3)}c`, galExceeds ? 'Naive sum breaks causality!' : 'Agrees cleanly at low β', galExceeds ? 'warn' : ''),
    );
  }

  const renderer = createVelocityRenderer(canvas);
  const terrellRenderer = createTerrellRenderer(terrellCanvas, engine.terrell);
  const andromedaRenderer = createAndromedaRenderer(andromedaCanvas);
  const boostRenderer = createBoostRenderer(boostCanvas);
  let terrellShape = 'cube';
  let andromedaActive = false;
  let boostActive = false;
  let walkSpeed_ms = 1.4;

  // Non-linear slider curve gives fine control at everyday/moderate AND extreme gamma
  const sliderToEta = (s) => MAX_ETA * Math.pow(s / 1000, 2.2);
  const etaToSlider = (eta) => Math.round(1000 * Math.pow(Math.max(0, Math.min(MAX_ETA, eta)) / MAX_ETA, 1 / 2.2));

  function getActiveBaseline() {
    const snap = engine.bus.getSnapshot();
    switch (baselineSel.value) {
      case 'earth-diam':
        return { label: 'Earth Diameter', length_m: engine.constants.R_earth_mean.value * 2 };
      case 'au':
        return { label: '1 AU (Sun–Earth)', length_m: engine.constants.AU.value };
      case 'km':
        return { label: '1 km Track', length_m: 1000 };
      case 'meter':
        return { label: '1 m Stick', length_m: 1 };
      default: {
        const a = engine.gazetteer.getById(snap.originId);
        const b = engine.gazetteer.getById(snap.destId);
        const bName = b?.name ?? snap.destLabel;
        const label = a && bName ? `${a.name} -> ${bName}` : 'Atlas Route';
        return { label, length_m: Math.max(1, snap.distance_m) };
      }
    }
  }

  function addMetric(label, valueText, subText, cls, res) {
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
    val.textContent = valueText;
    const sub = document.createElement('div');
    sub.className = 'metric-sub';
    sub.textContent = subText;
    box.append(top, val, sub);
    metricsEl.appendChild(box);
  }

  function update() {
    const snap = engine.bus.getSnapshot();
    const eta = Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0));
    const mass_kg = Number(massSel.value);
    const baseline = getActiveBaseline();

    const betaRes = engine.sr.betaFromRapidity(eta);
    const gammaRes = engine.sr.gammaFromRapidity(eta);
    const { beta } = betaRes.value;
    const { gamma, gammaMinusOne } = gammaRes.value;

    const c = engine.constants.c.value;
    const contracted_m = baseline.length_m / gamma;
    const ke_J = gammaMinusOne * mass_kg * c * c;
    const keRes = engine.accuracy.createScienceResult({
      value: ke_J,
      unit: 'J',
      tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-kinetic-energy-rapidity',
      validRange: '0 <= eta <= 15 (cancellation-free)',
      approximationNote: 'Uses 2*sinh^2(eta/2)*m*c^2 so walking speed and ultra-relativistic gamma both stay accurate.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });
    const eq = engine.journeys.energyEquivalency(ke_J).value;
    const dopplerApp = Math.exp(eta);
    const dopplerRec = Math.exp(-eta);
    const dopRes = engine.accuracy.createScienceResult({
      value: { approaching: dopplerApp, receding: dopplerRec },
      unit: 'dimensionless',
      tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-doppler-longitudinal-rapidity',
      validRange: 'Radial line of sight',
      approximationNote: 'Exact identity exp(+/- eta) = sqrt((1 +/- beta)/(1 -/+ beta)).',
      sourceRef: 'SI Definition (1983/2019)',
      representation: engine.accuracy.REPRESENTATIONS.OPTICAL,
    });

    const contractRes = engine.accuracy.createScienceResult({
      value: contracted_m,
      unit: 'm',
      tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-length-contraction-parallel',
      validRange: 'Parallel to velocity, flat Minkowski frame',
      approximationNote: 'Coordinate measurement only — NOT camera snapshot appearance.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });

    const timeRes = engine.accuracy.createScienceResult({
      value: gamma * 3600,
      unit: 's',
      tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-time-dilation',
      validRange: 'Inertial flat spacetime',
      approximationNote: '1.00 hour of moving proper time measured as gamma hours in rest frame.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });

    const formattedBeta = engine.units.formatBetaFromRapidity(eta);
    speedReadout.textContent = formattedBeta;
    slider.value = String(etaToSlider(eta));
    slider.setAttribute('aria-valuetext', `${formattedBeta}, gamma ${gamma.toFixed(3)}`);

    const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
    const restLabel = engine.units.formatDistance(baseline.length_m, distOpts);
    const contractedLabel = engine.units.formatDistance(contracted_m, distOpts);

    metricsEl.innerHTML = '';
    addMetric(
      'Lorentz Factor (γ)',
      gamma >= 1e4 ? gamma.toExponential(3) : gamma.toFixed(4),
      `Rapidity η = ${eta.toFixed(4)}`,
      'sr',
      gammaRes,
    );
    addMetric(
      'Contracted Length',
      contractedLabel,
      `Rest L0: ${restLabel}`,
      'sr',
      contractRes,
    );
    addMetric(
      'Time Dilation (1 hr)',
      engine.units.formatDuration(gamma * 3600),
      'Rest-frame elapsed time',
      'exact',
      timeRes,
    );
    addMetric(
      'Doppler Shift',
      `${dopplerApp >= 1e4 ? dopplerApp.toExponential(2) : dopplerApp.toFixed(3)}x`,
      `Receding: ${dopplerRec < 1e-3 ? dopplerRec.toExponential(2) : dopplerRec.toFixed(3)}x`,
      'exact',
      dopRes,
    );
    addMetric(
      'Kinetic Energy',
      ke_J === 0 ? '0 J' : `${ke_J.toExponential(3)} J`,
      eq.tonnesTNT >= 1e6
        ? `${(eq.tonnesTNT / 1e6).toExponential(2)} Mt TNT`
        : `${eq.tonnesTNT.toExponential(2)} t TNT`,
      'gr',
      keRes,
    );
    const momRes = engine.sr.momentumFromRapidity(eta, mass_kg);
    const momVal = momRes.value;
    const totalEnergy_J = gamma * mass_kg * c * c;
    const totEnergyRes = engine.accuracy.createScienceResult({
      value: totalEnergy_J,
      unit: 'J',
      tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-total-energy-rapidity',
      validRange: '0 <= eta <= 15, non-negative rest mass',
      approximationNote: 'Full relativistic energy E = gamma*m*c^2 satisfying E^2 = (p*c)^2 + (m*c^2)^2.',
      sourceRef: 'SI Definition (1983/2019)',
      representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });
    addMetric(
      'Mass-Energy (K/c²)',
      eq.massEquivalent_kg === 0 ? '0 kg' : `${eq.massEquivalent_kg.toExponential(3)} kg`,
      `Rest mass: ${mass_kg} kg`,
      'warn',
      engine.journeys.energyEquivalency(ke_J),
    );
    addMetric(
      'Momentum (γmv)',
      momVal === 0 ? '0 kg·m/s' : `${momVal.toExponential(3)} kg·m/s`,
      'p = sinh(η)·m·c',
      'sr',
      momRes,
    );
    addMetric(
      'Total Energy (E)',
      totalEnergy_J === 0 ? '0 J' : `${totalEnergy_J.toExponential(3)} J`,
      'E = γ·m·c² (includes mc²)',
      'exact',
      totEnergyRes,
    );

    const isOptical = !andromedaActive && !boostActive && snap.representationMode === 'OPTICAL';
    const isMeas = !andromedaActive && !boostActive && !isOptical;
    modeMeasBtn.className = `pill-btn ${isMeas ? 'active active-sr' : ''}`;
    modeOptBtn.className = `pill-btn ${isOptical ? 'active active-exact' : ''}`;
    modeAndrBtn.className = `pill-btn ${andromedaActive ? 'active active-exact' : ''}`;
    modeBoostBtn.className = `pill-btn ${boostActive ? 'active active-sr' : ''}`;

    measStage.style.display = isMeas ? 'block' : 'none';
    optStage.style.display = isOptical ? 'block' : 'none';
    andromedaStage.style.display = andromedaActive ? 'block' : 'none';
    boostStage.style.display = boostActive ? 'block' : 'none';
    shapeRow.style.display = isOptical ? 'flex' : 'none';
    rapidityCard.style.display = andromedaActive ? 'none' : 'block';
    andromedaCard.style.display = andromedaActive ? 'block' : 'none';
    shapeCubeBtn.className = `pill-btn ${terrellShape === 'cube' ? 'active active-exact' : ''}`;
    shapeSphereBtn.className = `pill-btn ${terrellShape === 'sphere' ? 'active active-exact' : ''}`;
    shapeGridBtn.className = `pill-btn ${terrellShape === 'grid' ? 'active active-exact' : ''}`;

    if (andromedaActive) {
      const dayS = engine.constants.day_s.value;
      const lyM = engine.constants.ly.value;
      const dAndromeda = engine.cosmicBodies.destinations.find((d) => d.id === 'andromeda')?.distance_m ?? 2.537e6 * lyM;
      const dSgr = engine.cosmicBodies.destinations.find((d) => d.id === 'sgr-a-star')?.distance_m ?? 26673 * lyM;
      const dSun = engine.constants.AU.value;
      const walkBeta = walkSpeed_ms / c;
      const simAndrRes = engine.sr.simultaneityShift(dAndromeda, walkBeta);
      const simSgrRes = engine.sr.simultaneityShift(dSgr, walkBeta);
      const simSunRes = engine.sr.simultaneityShift(dSun, walkBeta);
      const andrDays = -simAndrRes.value / dayS;
      const oppositeGapDays = Math.abs(andrDays) * 2;
      const sgrSec = -simSgrRes.value;
      const sunUs = -simSunRes.value * 1e6;

      walkReadout.textContent = `${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s`;
      walkSlider.value = String(Math.round(walkSpeed_ms * 10));
      container.querySelectorAll('[data-walkms]').forEach((btn) => {
        const w = Number(btn.dataset.walkms);
        btn.className = `pill-btn ${Math.abs(w - walkSpeed_ms) < 0.05 ? (w < 0 ? 'active active-gr' : 'active active-exact') : ''}`;
      });

      metricsEl.innerHTML = '';
      addMetric(
        'Andromeda "Now" Shift',
        `${andrDays >= 0 ? '+' : ''}${andrDays.toFixed(3)} d`,
        `${(andrDays * 24).toFixed(1)} hr vs stationary Earth`,
        walkSpeed_ms >= 0 ? 'exact' : 'gr',
        simAndrRes,
      );
      addMetric(
        'Passersby Disagreement',
        `${oppositeGapDays.toFixed(3)} d`,
        `Between ±${Math.abs(walkSpeed_ms).toFixed(1)} m/s walkers`,
        'warn',
        simAndrRes,
      );
      addMetric(
        'Sgr A* (26.7 kly)',
        Math.abs(sgrSec) >= 3600 ? `${(sgrSec / 3600).toFixed(2)} hr` : `${(sgrSec / 60).toFixed(1)} min`,
        'Galactic Center slice tilt',
        'sr',
        simSgrRes,
      );
      addMetric(
        'Sun (1 AU)',
        `${sunUs >= 0 ? '+' : ''}${sunUs.toFixed(3)} us`,
        'Unnoticeable locally!',
        '',
        simSunRes,
      );

      andromedaRenderer.setState({
        walkSpeed_ms,
        andromedaShift_days: andrDays,
        oppositeGap_days: oppositeGapDays,
      });
      andromedaRenderer.resize();

      modeCallout.className = 'callout exact';
      modeCallout.innerHTML = `<strong>Andromeda Paradox:</strong> At just <span class="mono">±${Math.abs(walkSpeed_ms).toFixed(1)} m/s</span>, two passersby disagree on Andromeda&rsquo;s simultaneous &ldquo;present&rdquo; by <strong>${oppositeGapDays.toFixed(2)} days</strong> — though no signal can reach Andromeda faster than <span class="mono">2.537 Myr</span>.`;
    } else if (boostActive) {
      const bg = engine.sr.minkowskiBoostGrid(eta).value;
      modeCallout.className = 'callout sr';
      modeCallout.innerHTML = `<strong>Minkowski Boost (GEOMETRIC):</strong> Moving frame axes (<span class="mono">x&prime;, ct&prime;</span>) scissor symmetrically by <strong>&plusmn;${bg.axisTiltDeg.toFixed(1)}&deg;</strong> (opening angle <strong>${bg.scissorsAngleDeg.toFixed(1)}&deg;</strong>) around the invariant 45&deg; light cone. Adjust <em>Causal Light-Cone</em> sliders below to move the plotted event.`;
      boostRenderer.resize();
    } else if (isOptical) {
      const optRes = engine.terrell.projectMesh({ shape: terrellShape, beta: Math.min(0.985, beta), mode: 'OPTICAL', cameraDist: 22 });
      modeCallout.className = 'callout exact';
      modeCallout.innerHTML = `<strong>OPTICAL (Terrell&ndash;Penrose):</strong> Simultaneous light arrival rotates the ${terrellShape} by <strong>${optRes.value.terrellRotation_deg.toFixed(1)}&deg;</strong> and keeps spheres circular (cyan = blueshift, amber/crimson = redshift).`;
      terrellRenderer.setState({ shape: terrellShape, beta });
      terrellRenderer.resize();
    } else {
      modeCallout.className = 'callout';
      modeCallout.innerHTML = `<strong>MEASUREMENT Mode:</strong> Equal-time coordinate ruler contraction (<span class="mono">L0 / gamma</span>) measured by synchronized clocks. Switch to <strong>Camera View</strong> to see what a pinhole lens actually photographs.`;
    }

    renderer.setState({
      beta,
      gamma,
      eta,
      baselineLabel: baseline.label,
      restLabel,
      contractedLabel,
    });
    renderSpectrum(eta);
    const causalRes = renderCausality(eta);
    renderBeaming(eta);
    syncBoostDiagram(eta, causalRes);
  }

  modeMeasBtn.addEventListener('click', () => {
    andromedaActive = false;
    boostActive = false;
    if (engine.bus.getSnapshot().representationMode !== 'MEASUREMENT') {
      engine.bus.publish({ representationMode: 'MEASUREMENT' });
    } else {
      update();
    }
  });
  modeOptBtn.addEventListener('click', () => {
    andromedaActive = false;
    boostActive = false;
    if (engine.bus.getSnapshot().representationMode !== 'OPTICAL') {
      engine.bus.publish({ representationMode: 'OPTICAL' });
    } else {
      update();
    }
  });
  modeAndrBtn.addEventListener('click', () => {
    andromedaActive = true;
    boostActive = false;
    update();
  });
  modeBoostBtn.addEventListener('click', () => {
    andromedaActive = false;
    boostActive = true;
    update();
  });
  walkSlider.addEventListener('input', () => {
    walkSpeed_ms = Number(walkSlider.value) / 10;
    update();
  });
  container.querySelector('#vel-walk-minus').addEventListener('click', () => {
    walkSpeed_ms = Math.max(-10, Math.round((walkSpeed_ms - 0.1) * 10) / 10);
    update();
  });
  container.querySelector('#vel-walk-plus').addEventListener('click', () => {
    walkSpeed_ms = Math.min(10, Math.round((walkSpeed_ms + 0.1) * 10) / 10);
    update();
  });
  container.querySelectorAll('[data-walkms]').forEach((btn) => {
    btn.addEventListener('click', () => {
      walkSpeed_ms = Number(btn.dataset.walkms);
      update();
    });
  });
  shapeCubeBtn.addEventListener('click', () => { terrellShape = 'cube'; update(); });
  shapeSphereBtn.addEventListener('click', () => { terrellShape = 'sphere'; update(); });
  shapeGridBtn.addEventListener('click', () => { terrellShape = 'grid'; update(); });

  function setEta(nextEta) {
    engine.bus.publish({ rapidity: Math.max(0, Math.min(MAX_ETA, nextEta)) });
  }

  slider.addEventListener('input', () => setEta(sliderToEta(Number(slider.value))));
  container.querySelector('#vel-minus').addEventListener('click', () => {
    const cur = engine.bus.getSnapshot().rapidity;
    setEta(cur > 0.2 ? cur - 0.05 : cur - 0.01);
  });
  container.querySelector('#vel-plus').addEventListener('click', () => {
    const cur = engine.bus.getSnapshot().rapidity;
    setEta(cur >= 0.2 ? cur + 0.05 : cur + 0.01);
  });

  container.querySelectorAll('[data-beta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const b = Number(btn.dataset.beta);
      setEta(b === 0 ? 0 : Math.atanh(b));
    });
  });

  container.querySelector('[data-walk]').addEventListener('click', () => {
    setEta(Math.atanh(1.4 / engine.constants.c.value));
  });

  baselineSel.addEventListener('change', update);
  massSel.addEventListener('change', update);
  addUSlider.addEventListener('input', () => { addU = Number(addUSlider.value) / 1000; renderVelocityAddition(); });
  addVSlider.addEventListener('input', () => { addV = Number(addVSlider.value) / 1000; renderVelocityAddition(); });
  container.querySelector('#vel-add-sync').addEventListener('click', () => {
    const curBeta = engine.sr.betaFromRapidity(engine.bus.getSnapshot().rapidity || 0).value.beta;
    addU = Math.min(0.99, Math.round(curBeta * 1000) / 1000);
    renderVelocityAddition();
  });
  container.querySelectorAll('[data-uv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [u, v] = btn.dataset.uv.split(',').map(Number);
      addU = u;
      addV = v;
      renderVelocityAddition();
    });
  });
  renderVelocityAddition();
  container.querySelectorAll('#vel-spec-pills [data-nm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      restWavelength_nm = Number(btn.dataset.nm);
      renderSpectrum(Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0)));
    });
  });
  causalDtSlider.addEventListener('input', () => {
    causalDt_ms = Number(causalDtSlider.value) / 10;
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  causalDxSlider.addEventListener('input', () => {
    causalDx_km = Number(causalDxSlider.value);
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  container.querySelector('#vel-causal-sync').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    causalDx_km = Math.max(500, Math.min(40000, Math.round((snap.distance_m || 12538000) / 1000 / 500) * 500));
    const eta = Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  beamAngleSlider.addEventListener('input', () => {
    beamAngleDeg = Number(beamAngleSlider.value);
    renderBeaming(Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0)));
  });
  container.querySelectorAll('[data-bdeg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      beamAngleDeg = Number(btn.dataset.bdeg);
      renderBeaming(Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0)));
    });
  });
  container.querySelector('#vel-send-transit').addEventListener('click', () => {
    engine.bus.publish({ activeWorkspace: 'transit' });
  });
  container.querySelector('#vel-export-card').addEventListener('click', async () => {
    try {
      const snap = engine.bus.getSnapshot();
      let cardSpec;
      if (andromedaActive) {
        const c = engine.constants.c.value;
        const dayS = engine.constants.day_s.value;
        const lyM = engine.constants.ly.value;
        const dAndr = engine.cosmicBodies.destinations.find((d) => d.id === 'andromeda')?.distance_m ?? 2.537e6 * lyM;
        const dSgr = engine.cosmicBodies.destinations.find((d) => d.id === 'sgr-a-star')?.distance_m ?? 26673 * lyM;
        const andrDays = -engine.sr.simultaneityShift(dAndr, walkSpeed_ms / c).value / dayS;
        const sgrHr = -engine.sr.simultaneityShift(dSgr, walkSpeed_ms / c).value / 3600;
        cardSpec = {
          title: 'The Andromeda Paradox',
          subtitle: `Strolling at ${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s tilts simultaneous "now" across 2.537 Mly`,
          tierLabel: 'EXACT',
          tierColor: '#2DD4BF',
          rows: [
            { label: 'Walking Velocity', value: `${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s`, color: '#E6EDF5' },
            { label: 'Andromeda "Now" Shift', value: `${andrDays >= 0 ? '+' : ''}${andrDays.toFixed(3)} days`, color: '#2DD4BF' },
            { label: 'Opposite Passersby Conflict', value: `${(Math.abs(andrDays) * 2).toFixed(3)} days`, color: '#F43F5E' },
            { label: 'Sgr A* (26.7 kly) Shift', value: `${sgrHr >= 0 ? '+' : ''}${sgrHr.toFixed(2)} hr`, color: '#38BDF8' },
          ],
          footerNote: `Flat Minkowski slice t = (v/c^2)*D. No causal signal travels faster than light (2.537 Myr).`,
          sourceText: 'RelativMap · Penrose (1989) / Flat SR Lorentz Boost',
          filename: 'relativmap-andromeda-paradox.png',
        };
      } else {
        const eta = Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0));
        const gamma = engine.sr.gammaFromRapidity(eta).value.gamma;
        const beta = engine.sr.betaFromRapidity(eta).value.beta;
        const baseline = getActiveBaseline();
        const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
        const keJ = engine.sr.gammaFromRapidity(eta).value.gammaMinusOne * Number(massSel.value) * engine.constants.c.value ** 2;
        const isOpt = snap.representationMode === 'OPTICAL';
        cardSpec = {
          title: isOpt ? 'Terrell–Penrose Camera View' : 'Special Relativity Lab',
          subtitle: `${baseline.label} at ${engine.units.formatBetaFromRapidity(eta)}`,
          tierLabel: 'EXACT',
          tierColor: '#2DD4BF',
          rows: [
            { label: 'Lorentz Factor (gamma)', value: gamma >= 1e4 ? gamma.toExponential(3) : gamma.toFixed(4), color: '#38BDF8' },
            { label: 'Contracted Length (L)', value: engine.units.formatDistance(baseline.length_m / gamma, distOpts), color: '#2DD4BF' },
            { label: '1 hr Proper Time -> Rest', value: engine.units.formatDuration(gamma * 3600), color: '#E6EDF5' },
            { label: `Kinetic Energy (${massSel.value} kg)`, value: keJ === 0 ? '0 J' : `${keJ.toExponential(2)} J`, color: '#F59E0B' },
          ],
          footerNote: isOpt
            ? `OPTICAL camera rotation = ${(Math.asin(Math.min(0.985, beta)) * (180 / Math.PI)).toFixed(1)} deg; spheres stay circular.`
            : 'Coordinate ruler contraction L0/gamma vs rest frame (cancellation-free rapidity math).',
          sourceText: 'RelativMap · Terrell (1959) / Penrose (1959) / SI 2019',
          filename: 'relativmap-velocity.png',
        };
      }
      const info = await exportVerticalCardPng({
        ...cardSpec,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') {
        toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
      }
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  engine.bus.subscribe((_, patch) => {
    if ('activeWorkspace' in patch && patch.activeWorkspace === 'velocity' && 'representationMode' in patch) {
      andromedaActive = false;
      boostActive = false;
    }
    if ('rapidity' in patch || 'distance_m' in patch || 'originId' in patch || 'destId' in patch || 'destLabel' in patch || 'representationMode' in patch) {
      update();
    }
  });

  update();

  return {
    onShow() {
      renderer.resize();
      terrellRenderer.resize();
      andromedaRenderer.resize();
      boostRenderer.resize();
      update();
    },
    onGazetteerChange() {
      update();
    },
  };
}
