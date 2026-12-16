/**
 * Workspace 2: Velocity (Special Relativity & Rapidity Lab — Stage 1 MVP).
 * Explicitly strictly MEASUREMENT representation (Terrell-Penrose OPTICAL view is Stage 4).
 */

import { createVelocityRenderer } from '../render/velocity-canvas.js';
import { createTerrellRenderer } from '../render/terrell-canvas.js';

const MAX_ETA = 15; // cosh(15) ~ 1.63e6 (above Andromeda 1g peak ~14.78)

export function mountVelocityView(container, { engine, inspector }) {
  container.innerHTML = `
    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Ruler-Frame (MEASUREMENT):</strong> equal-time length measured by synchronized lab rulers (<span class="mono">L0/&gamma;</span>).</li>
          <li><strong>Camera View (OPTICAL):</strong> what a pinhole lens actually photographs (Terrell&ndash;Penrose rotation + Doppler colors).</li>
        </ul>
        <div class="pill-row" style="margin-bottom:8px;" role="group" aria-label="Velocity representation mode">
          <button type="button" class="pill-btn active active-sr" id="vel-mode-meas">Ruler-Frame (MEASUREMENT)</button>
          <button type="button" class="pill-btn" id="vel-mode-opt">Camera View (OPTICAL / Terrell–Penrose)</button>
        </div>
        <div id="vel-shape-row" class="pill-row" style="display:none;margin-bottom:8px;">
          <button type="button" class="pill-btn active active-exact" id="vel-shape-cube">Wireframe Cube</button>
          <button type="button" class="pill-btn" id="vel-shape-sphere">Wireframe Sphere</button>
        </div>
        <div class="canvas-stage velocity-stage" id="vel-meas-stage">
          <canvas id="velocity-canvas" aria-label="Ruler-frame Lorentz contraction and gamma curve"></canvas>
        </div>
        <div class="canvas-stage velocity-stage" id="vel-opt-stage" style="display:none;">
          <canvas id="terrell-canvas" aria-label="Terrell-Penrose optical appearance vs Lorentz contraction"></canvas>
        </div>
        <div class="callout" id="vel-mode-callout" style="margin-top:8px;">
          <strong>MEASUREMENT Mode:</strong> Equal-time coordinate ruler contraction (<span class="mono">L0 / gamma</span>) measured by synchronized clocks. Switch to <strong>Camera View</strong> to see what a pinhole lens actually photographs.
        </div>
      </div>

      <div class="list-stack">
        <div class="card">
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

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Relativistic Readouts</h2>
          </div>
          <ul class="guide-points">
            <li><strong>Tap any accuracy badge</strong> (<span class="mono">EXACT</span>, <span class="mono">WEAK-FIELD</span>, etc.) to inspect model limits, assumptions, and citations.</li>
            <li><strong>Preview in Transit:</strong> passes your current speed directly into the Twin Paradox comparison.</li>
          </ul>
          <div class="metric-grid" id="vel-metrics"></div>
          <div class="btn-row" style="margin-top:10px;">
            <button type="button" class="btn" id="vel-send-transit">&rarr; Preview in Transit</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#velocity-canvas');
  const terrellCanvas = container.querySelector('#terrell-canvas');
  const measStage = container.querySelector('#vel-meas-stage');
  const optStage = container.querySelector('#vel-opt-stage');
  const shapeRow = container.querySelector('#vel-shape-row');
  const modeCallout = container.querySelector('#vel-mode-callout');
  const modeMeasBtn = container.querySelector('#vel-mode-meas');
  const modeOptBtn = container.querySelector('#vel-mode-opt');
  const shapeCubeBtn = container.querySelector('#vel-shape-cube');
  const shapeSphereBtn = container.querySelector('#vel-shape-sphere');
  const slider = container.querySelector('#vel-eta-slider');
  const speedReadout = container.querySelector('#vel-speed-readout');
  const baselineSel = container.querySelector('#vel-baseline');
  const massSel = container.querySelector('#vel-mass');
  const metricsEl = container.querySelector('#vel-metrics');

  const renderer = createVelocityRenderer(canvas);
  const terrellRenderer = createTerrellRenderer(terrellCanvas, engine.terrell);
  let terrellShape = 'cube';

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
        const label = a && b ? `${a.name} -> ${b.name}` : 'Atlas Route';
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
    addMetric(
      'Mass-Energy (K/c²)',
      eq.massEquivalent_kg === 0 ? '0 kg' : `${eq.massEquivalent_kg.toExponential(3)} kg`,
      `Rest mass: ${mass_kg} kg`,
      'warn',
      engine.journeys.energyEquivalency(ke_J),
    );

    const isOptical = snap.representationMode === 'OPTICAL';
    modeMeasBtn.className = `pill-btn ${!isOptical ? 'active active-sr' : ''}`;
    modeOptBtn.className = `pill-btn ${isOptical ? 'active active-exact' : ''}`;
    measStage.style.display = isOptical ? 'none' : 'block';
    optStage.style.display = isOptical ? 'block' : 'none';
    shapeRow.style.display = isOptical ? 'flex' : 'none';
    shapeCubeBtn.className = `pill-btn ${terrellShape === 'cube' ? 'active active-exact' : ''}`;
    shapeSphereBtn.className = `pill-btn ${terrellShape === 'sphere' ? 'active active-exact' : ''}`;
    if (isOptical) {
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
  }

  modeMeasBtn.addEventListener('click', () => engine.bus.publish({ representationMode: 'MEASUREMENT' }));
  modeOptBtn.addEventListener('click', () => engine.bus.publish({ representationMode: 'OPTICAL' }));
  shapeCubeBtn.addEventListener('click', () => { terrellShape = 'cube'; update(); });
  shapeSphereBtn.addEventListener('click', () => { terrellShape = 'sphere'; update(); });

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
  container.querySelector('#vel-send-transit').addEventListener('click', () => {
    engine.bus.publish({ activeWorkspace: 'transit' });
  });

  engine.bus.subscribe((_, patch) => {
    if ('rapidity' in patch || 'distance_m' in patch || 'originId' in patch || 'destId' in patch || 'representationMode' in patch) {
      update();
    }
  });

  update();

  return {
    onShow() {
      renderer.resize();
      terrellRenderer.resize();
      update();
    },
    onGazetteerChange() {
      update();
    },
  };
}
