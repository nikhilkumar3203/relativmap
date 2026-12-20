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
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';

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
  container.innerHTML = `
    <ul class="guide-points">
      <li><strong>Choose a Gravity tool:</strong> Clock Ladder (Earth heights &amp; orbits), Spacetime (black holes), Hafele&ndash;Keating (1971 flights), Muons (cosmic rays), Lensing, Eclipse 1919, or Orbits &amp; Neutron Star bending.</li>
    </ul>
    <div class="subtab-row wrap-7" role="tablist" aria-label="Gravity Lab modules">
      <button type="button" class="subtab-btn active" data-gsub="ladder">Clock Ladder</button>
      <button type="button" class="subtab-btn" data-gsub="spacetime">Spacetime</button>
      <button type="button" class="subtab-btn" data-gsub="hk">Hafele-Keat.</button>
      <button type="button" class="subtab-btn" data-gsub="muons">Muons</button>
      <button type="button" class="subtab-btn" data-gsub="lensing">Lensing</button>
      <button type="button" class="subtab-btn" data-gsub="eclipse">Eclipse 1919</button>
      <button type="button" class="subtab-btn" data-gsub="orbits">Orbits &amp; NS</button>
    </div>

    <div id="g-panel-ladder" class="list-stack"></div>
    <div id="g-panel-spacetime" class="list-stack" style="display:none;">
      <div class="canvas-stage spacetime-stage">
        <canvas id="spacetime-canvas" aria-label="Flamm paraboloid spatial slice and compact object radii"></canvas>
      </div>
      <div id="g-spacetime-controls" class="list-stack"></div>
    </div>
    <div id="g-panel-hk" class="list-stack" style="display:none;">
      <div class="canvas-stage spacetime-stage">
        <canvas id="hk-canvas" aria-label="Hafele-Keating GR, SR, and Net drift chart"></canvas>
      </div>
      <div id="g-hk-controls" class="list-stack"></div>
    </div>
    <div id="g-panel-muons" class="list-stack" style="display:none;"></div>
    <div id="g-panel-lensing" class="list-stack" style="display:none;">
      <div class="canvas-stage spacetime-stage">
        <canvas id="lensing-canvas" aria-label="Draggable point-mass weak-field gravitational lensing grid"></canvas>
      </div>
      <div id="g-lensing-controls" class="list-stack"></div>
    </div>
    <div id="g-panel-eclipse" class="list-stack" style="display:none;">
      <div class="canvas-stage spacetime-stage">
        <canvas id="eclipse-canvas" aria-label="Eddington 1919 solar eclipse star shift comparison"></canvas>
      </div>
      <div id="g-eclipse-controls" class="list-stack"></div>
    </div>
    <div id="g-panel-orbits" class="list-stack" style="display:none;">
      <div class="canvas-stage spacetime-stage">
        <canvas id="orbits-canvas" aria-label="Schwarzschild RK4 rosette orbit precession vs Newtonian ellipse"></canvas>
      </div>
      <div id="g-orbits-controls" class="list-stack"></div>
    </div>

    <div class="btn-row">
      <button type="button" class="btn btn-primary" id="g-export-card">Export Active Sub-Tab Card (1080×1920)</button>
    </div>
  `;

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

  const flammRenderer = createSpacetimeRenderer(container.querySelector('#spacetime-canvas'));
  const hkRenderer = createSpacetimeRenderer(container.querySelector('#hk-canvas'));
  let lensSrcX = 0.45;
  let lensSrcY = 0.0;
  let lensAstroId = 'galaxy-macrolens';
  const ASTRO_LENSES = [
    { id: 'galaxy-macrolens', name: 'Galaxy Lens (1e12 Msun @ 1/2 Gpc)', solarMass: 1e12, dL_pc: 1e9, dS_pc: 2e9 },
    { id: 'flrw-cosmos-lens', name: 'FLRW Cosmological Lens (1e12 M☉ @ zL=0.5, zS=Bus)', solarMass: 1e12, flrw: true },
    { id: 'cluster-abell', name: 'Galaxy Cluster (1e14 Msun @ 0.8/2 Gpc)', solarMass: 1e14, dL_pc: 8e8, dS_pc: 2e9 },
    { id: 'star-microlens', name: 'Solar Star (1 Msun @ 4/8 kpc)', solarMass: 1, dL_pc: 4000, dS_pc: 8000 },
  ];
  let showEclipseGR = true;
  let showEclipseNewton = true;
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
  const eclipseRenderer = createOpticsRenderer(container.querySelector('#eclipse-canvas'), engine.lensing);
  const orbitsRenderer = createOpticsRenderer(container.querySelector('#orbits-canvas'), engine.lensing);

  let activeSub = 'ladder';
  let spacetimeVisualMode = 'flamm'; // 'flamm' | 'shadow'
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

  // Build Ladder DOM shell ONCE so dragging range sliders never drops touch capture on Android
  ladderEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Vertical Clock Ladder</h2>
        <span class="mono" id="gl-height-label" style="color:var(--color-gr);font-weight:700;"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Altitude slider / presets:</strong> sweep logarithmically from <strong>1 mm</strong> (JILA atomic clock) to <strong>GEO orbit</strong> (35,793 km).</li>
        <li><strong>Circular Orbit vs Static Hover:</strong> orbits add SR velocity slowdown (cyan) against GR gravitational speedup (amber).</li>
      </ul>
      <div class="slider-row">
        <input id="gl-slider" type="range" min="0" max="1000" value="900" aria-label="Altitude slider (log scale)" />
      </div>
      <div class="pill-row" style="margin-top:8px;">
        <button type="button" class="pill-btn" id="gl-mode-orb">Circular Orbit (GR+SR)</button>
        <button type="button" class="pill-btn" id="gl-mode-stat">Static Hover (GR only)</button>
      </div>
      <div class="pill-row" style="margin-top:8px;" id="gl-presets"></div>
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
    </div>
  `;

  const glSlider = ladderEl.querySelector('#gl-slider');
  const glMinLog = -3;
  const glMaxLog = Math.log10(4e7);
  const glSliderFromH = (h) => Math.round(((Math.log10(Math.max(0.001, h)) - glMinLog) / (glMaxLog - glMinLog)) * 1000);
  const glHFromSlider = (v) => Math.pow(10, glMinLog + (v / 1000) * (glMaxLog - glMinLog));

  const glPresetsEl = ladderEl.querySelector('#gl-presets');
  for (const p of LADDER_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.dataset.h = String(p.h);
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      ladderHeight_m = p.h;
      ladderMode = p.orbital ? 'orbital' : 'static';
      glSlider.value = String(glSliderFromH(ladderHeight_m));
      renderLadder();
    });
    glPresetsEl.appendChild(btn);
  }
  glSlider.value = String(glSliderFromH(ladderHeight_m));
  glSlider.addEventListener('input', () => {
    ladderHeight_m = glHFromSlider(Number(glSlider.value));
    renderLadder();
  });
  ladderEl.querySelector('#gl-mode-orb').addEventListener('click', () => { ladderMode = 'orbital'; renderLadder(); });
  ladderEl.querySelector('#gl-mode-stat').addEventListener('click', () => { ladderMode = 'static'; renderLadder(); });
  ladderEl.querySelector('#gl-geoid-badge').appendChild(
    inspector.makeBadgeButton(engine.gr.gpsClockComparison(), 'WGS84 / IAG 2015 Geoid W0'),
  );

  function getLadderData() {
    const mu = engine.constants.GM_earth.value;
    const rMean = engine.constants.R_earth_mean.value;
    const W0 = engine.constants.W0_geoid.value;
    const rTarget = rMean + ladderHeight_m;
    if (ladderMode === 'orbital' && ladderHeight_m >= 100000) {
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
        desc: `Circular orbit v = ${vOrb.toFixed(0)} m/s vs W0 geoid`,
        subtitle: 'Circular Orbit (GR+SR) vs sea-level geoid W0',
      };
    }
    const resObj = engine.gr.evaluateHeightClockDelta({ altA_m: 0, altB_m: ladderHeight_m });
    const grUs = resObj.value.usPerDay;
    return {
      resObj,
      grUs,
      srUs: 0,
      netUs: grUs,
      desc: resObj.value.usedInverseSquare
        ? 'Static hovering clock potential diff vs mean Earth radius'
        : 'Static hovering clock (g0 * h / c^2) vs sea-level geoid',
      subtitle: 'Static Hover (GR only) vs sea-level geoid W0',
    };
  }

  function renderLadder() {
    const home = engine.gazetteer.getHomeCity();
    const c = engine.constants.c.value;
    const { resObj, grUs, srUs, netUs, desc } = getLadderData();

    const fmtRate = (us) => {
      const abs = Math.abs(us);
      const sign = us >= 0 ? '+' : '-';
      if (abs === 0) return '0';
      if (abs < 1e-6) return `${sign}${(abs * 1e3).toExponential(2)} ns/d`;
      if (abs < 0.01) return `${sign}${(abs * 1e3).toFixed(3)} ns/d`;
      return `${sign}${abs.toFixed(3)} us/d`;
    };

    const barMax = Math.max(1e-9, Math.abs(grUs), Math.abs(srUs), Math.abs(netUs));
    ladderEl.querySelector('#gl-height-label').textContent = engine.units.formatDistance(ladderHeight_m);
    ladderEl.querySelector('#gl-mode-orb').className = `pill-btn ${ladderMode === 'orbital' ? 'active active-sr' : ''}`;
    ladderEl.querySelector('#gl-mode-stat').className = `pill-btn ${ladderMode === 'static' ? 'active active-gr' : ''}`;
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

    glPresetsEl.querySelectorAll('button').forEach((btn) => {
      const ph = Number(btn.dataset.h);
      btn.className = `pill-btn ${Math.abs(ph - ladderHeight_m) / Math.max(0.001, ph) < 0.02 ? 'active active-gr' : ''}`;
    });

    const metrics = ladderEl.querySelector('#gl-metrics');
    metrics.innerHTML = '';
    metrics.appendChild(makeMetricCard('Net Offset', fmtRate(netUs), 'vs sea-level geoid', netUs >= 0 ? 'exact' : 'warn', resObj));
    const driftPerDay_m = Math.abs(netUs * 1e-6 * c);
    metrics.appendChild(
      makeMetricCard('Light-Range Drift', engine.units.formatDistance(driftPerDay_m), 'Per day if uncorrected', 'gr', engine.geo.gpsDriftRadius(netUs, 1)),
    );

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
  }

  // Persistent DOM for Spacetime, HK, and Muon sliders
  spacetimeControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Compact Object &amp; Radius</h2>
        <span id="st-flamm-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Flamm Slice vs Scale-Shadow:</strong> switch views to compare curved spatial rulers against the <span class="mono">2.6 r_s</span> EHT shadow disk scaled beside real objects.</li>
        <li><strong>Kerr Spin (&chi;) &amp; Horizon Tides:</strong> spin a black hole up toward <span class="mono">0.998</span> (Gargantua-class) to watch outer horizon <span class="mono">r_+</span> &amp; prograde ISCO pull tightly inward; inspect 2 m tidal spaghettification stretch!</li>
      </ul>
      <div class="pill-row" style="margin-bottom:8px;">
        <button type="button" class="pill-btn active active-gr" id="st-mode-flamm">Flamm Spatial Slice</button>
        <button type="button" class="pill-btn" id="st-mode-shadow">Scale-Shadow Overlay</button>
      </div>
      <div class="pill-row" id="st-body-pills"></div>
      <div class="field" id="st-custom-mass-wrap" style="display:none;margin-top:10px;">
        <label for="st-custom-mass">Custom BH Mass: <span id="st-custom-mass-lbl" class="mono" style="color:var(--color-gr);">1.00e+8 M<sub>&odot;</sub></span></label>
        <input id="st-custom-mass" type="range" min="-30" max="1000" step="1" value="800" />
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
      <div class="callout gr" id="st-callout" style="margin-top:10px;"></div>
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
  stModeFlammBtn.addEventListener('click', () => { spacetimeVisualMode = 'flamm'; renderSpacetime(); });
  stModeShadowBtn.addEventListener('click', () => { spacetimeVisualMode = 'shadow'; renderSpacetime(); });
  stCustomSlider.addEventListener('input', () => {
    customBhMassSolar = Math.pow(10, Number(stCustomSlider.value) / 100);
    renderSpacetime();
  });
  stSpinSlider.addEventListener('input', () => {
    spinChi = Number(stSpinSlider.value) / 1000;
    renderSpacetime();
  });
  spacetimeControls.querySelectorAll('[data-chi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      spinChi = Number(btn.dataset.chi);
      renderSpacetime();
    });
  });
  stSlider.addEventListener('input', () => { radiusSliderVal = Number(stSlider.value); renderSpacetime(); });

  function getActiveSpacetimeBody() {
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

    if (spacetimeVisualMode === 'shadow') {
      flammRenderer.setShadowOverlay({
        bodyId: body.id,
        bodyName: body.name,
        rRatio,
        rsLabel: engine.units.formatDistance(rs_m, dOpts),
        shadowLabel: engine.units.formatDistance(shadowRes.value, dOpts),
        refLabel: scaleRef.refLabel,
        refRatio: scaleRef.refRatio,
        spinChi,
        rPlusOverRs: kerrRes.value.rPlusFactor / 2,
        progradeIscoOverRs: kerrRes.value.progradeIscoFactor / 2,
        progradePhotonOverRs: kerrRes.value.progradePhotonFactor / 2,
      });
    } else {
      flammRenderer.setFlamm({ bodyName: body.name, rRatio, dtauOverDt: clockRes.value.dtauOverDt, surfaceRatio });
    }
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
    const calloutEl = spacetimeControls.querySelector('#st-callout');
    calloutEl.className = `callout ${spacetimeVisualMode === 'shadow' ? 'warn' : 'gr'}`;
    calloutEl.innerHTML =
      spacetimeVisualMode === 'shadow'
        ? `<strong>Scale Comparison Only (Hypothetical):</strong> ${escapeHtml(SCALE_COMPARISONS[body.id] ?? '')}<br /><em>Shows geometric sizes side-by-side (<span class="mono">${escapeHtml(scaleRef.refLabel)}</span>)${spinChi > 0 ? ' with clockwise ZAMO frame-drag swirl arcs' : ''} — does <strong>not</strong> imply Earth or the Sun can collapse.</em>`
        : `<strong>Scale &amp; Tides:</strong> ${escapeHtml(SCALE_COMPARISONS[body.id] ?? '')}<br /><em>2 m astronaut radial tide at horizon: <strong>${tideRes.value.spaghettifiesOutsideHorizon ? 'SPAGHETTIFIES OUTSIDE r_s' : 'GENTLE AT HORIZON (crosses safely!)'}</strong> (${tideRes.value.horizonTidal_g.toExponential(2)} g).</em>`;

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
  }

  hkControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Flight Parameters</h2>
        <span id="hk-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>East vs West vs Polar:</strong> Eastward flies with Earth spin (net negative!); Westward flies against spin (+ gain); <strong>Polar</strong> cancels spin cross-term cleanly at the exact midpoint.</li>
        <li><strong>Flight Latitude (&phi;):</strong> moving off the Equator shrinks spin speed by <span class="mono">cos(&phi;)</span> and track circumference — tap <strong>1971 Mid-Lat (38&deg;N)</strong> to match real commercial airliners!</li>
      </ul>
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
  const hkModeBtn = hkControls.querySelector('#hk-mode-toggle');
  const hkLegsListEl = hkControls.querySelector('#hk-legs-list');
  const hkAddLegForm = hkControls.querySelector('#hk-add-leg-form');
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
  hkAlt.addEventListener('input', () => { hkMode = 'single'; hkAltitude_m = Number(hkAlt.value); renderHk(); });
  hkSpd.addEventListener('input', () => { hkMode = 'single'; hkAirspeed_ms = Number(hkSpd.value); renderHk(); });
  hkLat.addEventListener('input', () => { hkMode = 'single'; hkLatitude_deg = Number(hkLat.value); renderHk(); });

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
    };
  }

  function renderHk() {
    const { res, lapTime_s, grNs, srNs, netNs, legPoints } = computeHkResult();
    const isMulti = hkMode === 'multileg' && hkLegs.length > 0;
    const avgEast = isMulti && hkLegs.reduce((s, l) => s + Math.sin((l.heading_deg * Math.PI) / 180), 0);
    const effDir = isMulti ? (avgEast > 0.1 ? 'east' : avgEast < -0.1 ? 'west' : 'polar') : hkDirection;
    const observedNs = effDir === 'east' ? -59 : effDir === 'west' ? 273 : null;
    const observedErrNs = effDir === 'east' ? 10 : effDir === 'west' ? 7 : null;

    hkModeBtn.textContent = isMulti ? 'Multi-Leg Active (Switch Single)' : 'Use Multi-Leg Plan';
    hkModeBtn.className = `btn btn-sm ${isMulti ? 'btn-sr' : 'btn-primary'}`;

    hkLegsListEl.innerHTML = '';
    const legReport = engine.gr.hafeleKeatingMultiLeg(hkLegs).value.legs;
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

    hkRenderer.setHafeleKeating({ direction: effDir, lapHours: lapTime_s / 3600, grNs, srNs, netNs, observedNs, observedErrNs, latitudeDeg: hkLatitude_deg, legPoints });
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
  }

  muonsEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Atmospheric Muon Survival Column</h2>
        <span id="mu-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Pick a peak or slide Height &amp; Speed:</strong> compare how few muons survive without SR (crimson bar) vs dilated lifetime (teal bar).</li>
      </ul>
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
      <div class="metric-grid" id="mu-metrics" style="margin-top:10px;"></div>
      <div class="callout exact" id="mu-callout" style="margin-top:10px;"></div>
    </div>
  `;
  const muH = muonsEl.querySelector('#mu-h');
  const muB = muonsEl.querySelector('#mu-b');
  muonsEl.querySelector('#mu-mw').addEventListener('click', () => { muonHeight_m = 1917; muonBeta = 0.994; muH.value = '1917'; muB.value = '994'; renderMuons(); });
  muonsEl.querySelector('#mu-ev').addEventListener('click', () => { muonHeight_m = 8848.86; muH.value = '8849'; renderMuons(); });
  muonsEl.querySelector('#mu-atm').addEventListener('click', () => { muonHeight_m = 15000; muH.value = '15000'; renderMuons(); });
  muH.addEventListener('input', () => { muonHeight_m = Number(muH.value); renderMuons(); });
  muB.addEventListener('input', () => { muonBeta = Number(muB.value) / 1000; renderMuons(); });

  function renderMuons() {
    const res = engine.sr.muonSurvival(muonHeight_m, muonBeta);
    const classPct = res.value.classicalSurvivalFraction * 100;
    const relPct = res.value.relativisticSurvivalFraction * 100;
    const expectedFrom563Class = 563 * res.value.classicalSurvivalFraction;
    const expectedFrom563Rel = 563 * res.value.relativisticSurvivalFraction;

    muonsEl.querySelector('#mu-cls-pct').textContent = classPct < 0.01 ? `${classPct.toExponential(1)}%` : `${classPct.toFixed(2)}%`;
    muonsEl.querySelector('#mu-cls-bar').style.height = `${Math.max(1, classPct)}%`;
    muonsEl.querySelector('#mu-rel-pct').textContent = `${relPct.toFixed(2)}%`;
    muonsEl.querySelector('#mu-rel-bar').style.height = `${Math.max(1, relPct)}%`;
    muonsEl.querySelector('#mu-rel-lbl').textContent = `Relativistic (γ=${res.value.gamma.toFixed(2)})`;
    muonsEl.querySelector('#mu-mw').className = `pill-btn ${muonHeight_m === 1917 ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-ev').className = `pill-btn ${Math.abs(muonHeight_m - 8848.86) < 1 ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-atm').className = `pill-btn ${muonHeight_m === 15000 ? 'active active-gr' : ''}`;
    muonsEl.querySelector('#mu-h-lbl').textContent = `${Math.round(muonHeight_m)} m`;
    muonsEl.querySelector('#mu-b-lbl').textContent = `${muonBeta.toFixed(3)}c`;
    muonsEl.querySelector('#mu-callout').innerHTML = `<strong>Frisch&ndash;Smith (1963):</strong> Out of <span class="mono">563/hr</span> muons at Mt. Washington, sea level measured <strong><span class="mono">412/hr</span></strong> (classical prediction ~27/hr; this simplified single-speed column predicts <span class="mono">${expectedFrom563Rel.toFixed(0)}/hr</span> vs <span class="mono">${expectedFrom563Class.toFixed(1)}/hr</span> classical).`;
    const badgeSlot = muonsEl.querySelector('#mu-badge');
    badgeSlot.innerHTML = '';
    badgeSlot.appendChild(inspector.makeBadgeButton(res, 'Cosmic-Ray Muon Survival'));
    const metrics = muonsEl.querySelector('#mu-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Flight Time (Earth)', `${(res.value.coordTime_s * 1e6).toFixed(2)} us`, 'Proper τ0 = 2.20 us', '', res),
      makeMetricCard('Mean Range (SR)', `${res.value.relativisticMeanRange_m.toFixed(1)} m`, `Classical: ${res.value.classicalMeanRange_m.toFixed(1)} m`, 'exact', res),
    );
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
  glensAstroSel.innerHTML = ASTRO_LENSES.map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
  glensAstroSel.value = lensAstroId;
  glensAstroSel.addEventListener('change', () => { lensAstroId = glensAstroSel.value; renderLensing(); });
  lensingControls.querySelector('#glens-ring').addEventListener('click', () => { lensSrcX = 0; lensSrcY = 0; renderLensing(); });
  lensingControls.querySelector('#glens-offset').addEventListener('click', () => { lensSrcX = 0.65; lensSrcY = 0.25; renderLensing(); });
  lensingControls.querySelector('#glens-cosmos-btn').addEventListener('click', () => {
    engine.bus.publish({ activeWorkspace: 'cosmos' });
  });

  function renderLensing() {
    const betaNorm = Math.hypot(lensSrcX, lensSrcY);
    const res = engine.lensing.pointMassImages(betaNorm, 1.0);
    const preset = ASTRO_LENSES.find((l) => l.id === lensAstroId) ?? ASTRO_LENSES[0];
    const snap = engine.bus.getSnapshot();
    const pc = engine.constants.pc.value;
    let einsteinRes;
    let ringSub;
    if (preset.flrw) {
      const zS = Math.max(0.8, Number(snap.cosmoRedshift ?? 1.5));
      const zL = Math.min(0.5, zS * 0.45);
      const cosSpec = snap.cosmoModelId === 'custom-flrw' && snap.cosmoCustomParams
        ? snap.cosmoCustomParams
        : (snap.cosmoModelId || 'planck-2018');
      einsteinRes = engine.cosmology.cosmologicalEinsteinLens(zL, zS, {
        lensSolarMass: preset.solarMass,
        rawParams: cosSpec,
      });
      ringSub = `FLRW zL=${zL.toFixed(2)} -> zS=${zS.toFixed(2)} (D_LS=${einsteinRes.value.dLS_Mpc.toFixed(0)} Mpc)`;
    } else {
      einsteinRes = engine.lensing.einsteinRadiusArcsec({
        gm_m3s2: preset.solarMass * engine.constants.GM_sun.value,
        dLens_m: preset.dL_pc * pc,
        dSource_m: preset.dS_pc * pc,
      });
      ringSub = preset.name.split(' (')[0];
    }
    const thArc = einsteinRes.value.thetaE_arcsec;
    lensingRenderer.setLensing({ srcX: lensSrcX, srcY: lensSrcY, thetaE: 1.0 });
    const badge = lensingControls.querySelector('#glens-badge');
    badge.innerHTML = '';
    badge.appendChild(inspector.makeBadgeButton(res, 'Point-Mass Thin-Lens Equation'));
    const metrics = lensingControls.querySelector('#glens-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Source Offset (u)', `${betaNorm.toFixed(3)} θE`, res.value.isEinsteinRing ? 'Einstein Ring!' : 'Double image regime', res.value.isEinsteinRing ? 'exact' : 'sr', res),
      makeMetricCard('Total Mag. (μ)', res.value.totalMagnification >= 999 ? '≫100×*' : `${res.value.totalMagnification.toFixed(2)}×`, 'u -> 0 amplifies background flux', 'gr', res),
      makeMetricCard('Physical Ring θE', thArc < 0.01 ? `${(thArc * 1000).toFixed(3)} mas` : `${thArc.toFixed(3)}"`, ringSub, 'gr', einsteinRes),
      makeMetricCard('Image Split (θ±)', `+${res.value.thetaPlus.toFixed(2)} / ${res.value.thetaMinus.toFixed(2)} θE`, '|θ+·θ−| = θE² conserved', 'sr', res),
    );
  }

  eclipseControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Eddington 1919 Solar Limb Test</h2>
        <span id="gecl-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Toggle GR / Newton:</strong> compare Einstein&rsquo;s outward star shift (<span class="mono">1.7512&Prime;</span>) against half-size Newtonian deflection (<span class="mono">0.8756&Prime;</span>). Arrows are magnified <strong>600&times;</strong> so they&rsquo;re visible.</li>
      </ul>
      <div class="pill-row">
        <button type="button" class="pill-btn active active-exact" id="gecl-gr">Show GR (1.7512")</button>
        <button type="button" class="pill-btn active active-sr" id="gecl-nw">Show Newton (0.8756")</button>
      </div>
      <div class="metric-grid" id="gecl-metrics" style="margin-top:10px;"></div>
    </div>
  `;
  const geclGrBtn = eclipseControls.querySelector('#gecl-gr');
  const geclNwBtn = eclipseControls.querySelector('#gecl-nw');
  geclGrBtn.addEventListener('click', () => { showEclipseGR = !showEclipseGR; renderEclipse(); });
  geclNwBtn.addEventListener('click', () => { showEclipseNewton = !showEclipseNewton; renderEclipse(); });

  function renderEclipse() {
    const defl = engine.gr.solarLightDeflection();
    eclipseRenderer.setEclipse({ showGR: showEclipseGR, showNewton: showEclipseNewton, exag: 600 });
    geclGrBtn.className = `pill-btn ${showEclipseGR ? 'active active-exact' : ''}`;
    geclNwBtn.className = `pill-btn ${showEclipseNewton ? 'active active-sr' : ''}`;
    const badge = eclipseControls.querySelector('#gecl-badge');
    badge.innerHTML = '';
    badge.appendChild(
      inspector.makeBadgeButton(
        engine.accuracy.createScienceResult({
          value: 600,
          unit: 'x',
          tier: engine.accuracy.ACCURACY_TIERS.EDUCATIONAL_VISUAL,
          model: 'eddington-1919-plate-magnified',
          validRange: 'Illustrative 600x radial displacement exaggeration',
          approximationNote: 'True 1.7512" deflection is ~1/550 of the Sun radius and invisible without magnification.',
          sourceRef: 'Dyson/Eddington/Davidson (1919); IAU 2015',
          representation: engine.accuracy.REPRESENTATIONS.OPTICAL,
          exaggerationFactor: 600,
        }),
        'Eddington 1919 Magnified Plate',
      ),
    );
    const metrics = eclipseControls.querySelector('#gecl-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('GR Deflection', `${defl.value.deflection_arcsec.toFixed(4)}"`, '4GM / (c^2 R_sun)', 'exact', defl),
      makeMetricCard('Newtonian Half', `${defl.value.newtonian_arcsec.toFixed(4)}"`, '2GM / (c^2 R_sun)', 'sr', defl),
    );
  }

  orbitsControls.innerHTML = `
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
        <li><strong>Energy drift (<span class="mono">|&Delta;E|</span>):</strong> near zero confirms numerical stability of the RK4 integrator.</li>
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
      <div class="metric-grid" id="gorb-metrics" style="margin-top:10px;"></div>
    </div>
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Neutron Star Sky Bending (Beloborodov 2002)</h2>
        <span id="gns-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Why &gt;50% is visible:</strong> extreme gravity bends light rays from the far side of a 1.4 M<sub>&odot;</sub>, 10 km star toward your eye!</li>
      </ul>
      <div class="metric-grid" id="gns-metrics"></div>
    </div>
    <div class="card" id="ggw-card">
      <div class="card-header">
        <h2 class="card-title">Gravitational-Wave Binary Quadrupole Lab</h2>
        <span id="ggw-badge"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Pick a compact binary or slide separation (<span class="mono">a / r<sub>s,tot</sub></span>):</strong> shrinking orbit diameter raises orbital chirp frequency (<span class="mono">f<sub>gw</sub> = 2f<sub>orb</sub></span>), quadrupole luminosity, and strain (<span class="mono">h<sub>0</sub></span>) toward merger!</li>
      </ul>
      <div class="pill-row" id="ggw-presets"></div>
      <div class="field-grid" style="margin-top:10px;">
        <div class="field">
          <label for="ggw-sep">Separation: <span id="ggw-sep-lbl" class="mono">3.0 r_s</span></label>
          <input id="ggw-sep" type="range" min="3" max="300" step="1" value="3" />
        </div>
        <div class="field">
          <label for="ggw-dist">Distance: <span id="ggw-dist-lbl" class="mono">410 Mpc</span></label>
          <input id="ggw-dist" type="range" min="1" max="1000" step="1" value="410" />
        </div>
      </div>
      <div class="metric-grid" id="ggw-metrics" style="margin-top:10px;"></div>
    </div>
  `;
  const gorbEll = orbitsControls.querySelector('#gorb-ell');
  const gorbEcc = orbitsControls.querySelector('#gorb-ecc');
  const gorbAnimBtn = orbitsControls.querySelector('#gorb-anim-btn');
  const ggwPresetsEl = orbitsControls.querySelector('#ggw-presets');
  const ggwSepInput = orbitsControls.querySelector('#ggw-sep');
  const ggwDistInput = orbitsControls.querySelector('#ggw-dist');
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
      ggwSepInput.value = String(Math.min(300, Math.round(gwSepOverRs)));
      ggwDistInput.value = String(Math.max(1, Math.min(1000, Math.round(gwDistMpc))));
      renderOrbits();
    });
    ggwPresetsEl.appendChild(btn);
  }
  ggwSepInput.addEventListener('input', () => {
    gwSepOverRs = Number(ggwSepInput.value);
    renderOrbits();
  });
  ggwDistInput.addEventListener('input', () => {
    gwDistMpc = Number(ggwDistInput.value);
    renderOrbits();
  });
  gorbEll.addEventListener('input', () => { orbitEll = Number(gorbEll.value) / 10; renderOrbits(); });
  gorbEcc.addEventListener('input', () => { orbitEcc = Number(gorbEcc.value) / 100; renderOrbits(); });
  gorbAnimBtn.addEventListener('click', () => {
    if (orbitsRenderer.isOrbitAnimating()) {
      orbitsRenderer.stopOrbitAnim();
      gorbAnimBtn.innerHTML = '&#9654; Animate';
    } else {
      const started = orbitsRenderer.startOrbitAnim(8000);
      gorbAnimBtn.textContent = started ? 'Pause' : 'Step';
    }
  });

  function renderOrbits() {
    const grOrb = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: orbitEll, eccentricity: orbitEcc, orbits: 4, dPhi: 0.015, includeGR: true });
    const nwOrb = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: orbitEll, eccentricity: orbitEcc, orbits: 1, dPhi: 0.02, includeGR: false });
    orbitsRenderer.setOrbits({ points: grOrb.value.points, newtonPoints: nwOrb.value.points, ellTilde: orbitEll, plunged: grOrb.value.plunged });
    orbitsControls.querySelector('#gorb-ell-lbl').textContent = orbitEll.toFixed(1);
    orbitsControls.querySelector('#gorb-ecc-lbl').textContent = orbitEcc.toFixed(2);
    const badge = orbitsControls.querySelector('#gorb-badge');
    badge.innerHTML = '';
    badge.appendChild(inspector.makeBadgeButton(grOrb, 'Schwarzschild Binet RK4 Orbit'));
    const metrics = orbitsControls.querySelector('#gorb-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('RK4 Shift / Orbit', grOrb.value.plunged ? 'PLUNGED' : `${grOrb.value.measuredShift_deg.toFixed(2)}°`, `1PN: ${grOrb.value.weakField1PN_deg.toFixed(2)}°`, grOrb.value.plunged ? 'warn' : 'gr', grOrb),
      makeMetricCard('Energy Drift |ΔE|', grOrb.value.maxEnergyDrift.toExponential(2), 'Conserved integral check', 'exact', grOrb),
    );

    const rsNS = engine.gr.schwarzschildRadiusFromGM(1.4 * engine.constants.GM_sun.value).value;
    const vis = engine.lensing.neutronStarSurfaceVisibility(10000, rsNS);
    const nsBadge = orbitsControls.querySelector('#gns-badge');
    nsBadge.innerHTML = '';
    nsBadge.appendChild(inspector.makeBadgeButton(vis, 'Beloborodov (2002) Neutron Star Bending'));
    const nsMetrics = orbitsControls.querySelector('#gns-metrics');
    nsMetrics.innerHTML = '';
    nsMetrics.append(
      makeMetricCard('Visible Surface', `${(vis.value.visibleFraction * 100).toFixed(1)}%`, 'Flat space = 50.0%', 'gr', vis),
      makeMetricCard('Max Polar Angle', `${vis.value.psiMax_deg.toFixed(1)}°`, `+${vis.value.extraHorizonDeg.toFixed(1)}° past equator!`, 'exact', vis),
    );

    const gwPreset = GW_PRESETS.find((p) => p.id === gwPresetId) ?? GW_PRESETS[0];
    const gwRes = engine.gr.gravitationalWaveBinaryQuadrupole({
      m1Solar: gwPreset.m1,
      m2Solar: gwPreset.m2,
      separationOverRsTot: gwSepOverRs,
      distanceMpc: gwDistMpc,
    });
    const gwVal = gwRes.value;
    ggwPresetsEl.querySelectorAll('button').forEach((btn) => {
      btn.className = `pill-btn ${btn.dataset.gwid === gwPreset.id ? 'active active-sr' : ''}`;
    });
    orbitsControls.querySelector('#ggw-sep-lbl').textContent = gwSepOverRs >= 1000 ? `${gwSepOverRs.toLocaleString('en-US')} r_s` : `${gwSepOverRs.toFixed(1)} r_s`;
    orbitsControls.querySelector('#ggw-dist-lbl').textContent = gwDistMpc < 1 ? `${(gwDistMpc * 1000).toFixed(1)} kpc` : `${Math.round(gwDistMpc)} Mpc`;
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
  }

  container.querySelector('#g-export-card').addEventListener('click', async () => {
    try {
      const dOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
      let spec;
      if (activeSub === 'spacetime') {
        const b = getActiveSpacetimeBody();
        const rs_m = engine.gr.schwarzschildRadiusFromGM(b.gm_m3s2).value;
        const rRatio = 1.01 * Math.pow(100 / 1.01, radiusSliderVal / 1000);
        const clk = engine.gr.schwarzschildClockRate(rRatio * rs_m, rs_m).value;
        const kerr = engine.gr.kerrBlackHoleProfile(b.gm_m3s2, spinChi).value;
        const tide = engine.gr.tidalAccelerationAtRadius(b.gm_m3s2, rs_m, 2.0).value;
        spec = {
          title: b.name,
          subtitle: `${spinChi > 0 ? `Kerr spin chi=${spinChi.toFixed(3)}` : 'Static Schwarzschild'} at ${rRatio.toFixed(2)} r_s`,
          tierLabel: spacetimeVisualMode === 'shadow' ? 'HYPOTHETICAL' : 'EXACT',
          tierColor: spacetimeVisualMode === 'shadow' ? '#F43F5E' : '#2DD4BF',
          rows: [
            { label: spinChi > 0 ? 'Kerr Outer Horizon r_+' : 'Event Horizon (r_s)', value: engine.units.formatDistance(kerr.rPlus_m, dOpts), color: '#F43F5E' },
            { label: 'Prograde ISCO', value: engine.units.formatDistance(kerr.progradeIsco_m, dOpts), color: '#38BDF8' },
            { label: 'Clock Rate d_tau / dt_inf', value: clk.dtauOverDt.toFixed(5), color: '#2DD4BF' },
            { label: '2 m Horizon Tidal Pull', value: `${tide.horizonTidal_g.toExponential(2)} g`, color: '#F59E0B' },
          ],
          footerNote: SCALE_COMPARISONS[b.id] ?? '',
          sourceText: 'RelativMap · Schwarzschild / Kerr (1963) / Bardeen et al. (1972)',
          filename: `relativmap-${b.id}.png`,
        };
      } else if (activeSub === 'hk') {
        const { lapTime_s, grNs, srNs, netNs } = computeHkResult();
        spec = {
          title: `Hafele–Keating (${hkDirection.toUpperCase()})`,
          subtitle: `${hkLatitude_deg > 0 ? `${hkLatitude_deg}°N track` : 'Equatorial lap'} at ${(hkAltitude_m / 1000).toFixed(1)} km & ${hkAirspeed_ms} m/s (${(lapTime_s / 3600).toFixed(1)} hr)`,
          tierLabel: 'WEAK-FIELD',
          tierColor: '#F59E0B',
          rows: [
            { label: 'GR Altitude Gain', value: `+${grNs.toFixed(1)} ns`, color: '#F59E0B' },
            { label: 'SR Velocity Shift', value: `${srNs >= 0 ? '+' : ''}${srNs.toFixed(1)} ns`, color: '#38BDF8' },
            { label: hkLatitude_deg > 0 ? `Net @ ${hkLatitude_deg}°N` : 'Net Idealized Offset', value: `${netNs >= 0 ? '+' : ''}${netNs.toFixed(1)} ns`, color: netNs < 0 ? '#F43F5E' : '#2DD4BF' },
            { label: '1971 Observed Band', value: hkDirection === 'east' ? '-59 ± 10 ns' : hkDirection === 'west' ? '+273 ± 7 ns' : 'No Sagnac bias', color: '#E6EDF5' },
          ],
          footerNote: 'Eastward loses to Earth spin; Westward & Polar gain against ground clocks.',
          sourceText: 'RelativMap · Hafele & Keating (1972)',
          filename: `relativmap-hk-${hkDirection}.png`,
        };
      } else if (activeSub === 'muons') {
        const res = engine.sr.muonSurvival(muonHeight_m, muonBeta).value;
        spec = {
          title: 'Cosmic-Ray Muons Prove Relativity',
          subtitle: `${Math.round(muonHeight_m)} m atmospheric drop at ${muonBeta.toFixed(3)}c (gamma = ${res.gamma.toFixed(2)})`,
          tierLabel: 'EXACT',
          tierColor: '#2DD4BF',
          rows: [
            { label: 'Classical Survival (No SR)', value: `${(res.classicalSurvivalFraction * 100).toFixed(2)}%`, color: '#F43F5E' },
            { label: 'Relativistic Survival', value: `${(res.relativisticSurvivalFraction * 100).toFixed(2)}%`, color: '#2DD4BF' },
            { label: 'Classical Mean Range', value: `${res.classicalMeanRange_m.toFixed(1)} m`, color: '#9FB0C4' },
            { label: 'Relativistic Mean Range', value: `${res.relativisticMeanRange_m.toFixed(1)} m`, color: '#38BDF8' },
          ],
          footerNote: 'Frisch & Smith (1963): 563/hr on Mt. Washington -> 412/hr at sea level (~27 expected classically).',
          sourceText: 'RelativMap · Frisch & Smith (1963)',
          filename: 'relativmap-muons.png',
        };
      } else if (activeSub === 'lensing') {
        const u = Math.hypot(lensSrcX, lensSrcY);
        const res = engine.lensing.pointMassImages(u, 1.0).value;
        spec = {
          title: 'Gravitational Lensing & Einstein Rings',
          subtitle: `Point-mass thin lens at normalized source offset u = ${u.toFixed(3)} theta_E`,
          tierLabel: 'WEAK-FIELD',
          tierColor: '#F59E0B',
          rows: [
            { label: 'Source Alignment (u)', value: `${u.toFixed(3)} theta_E`, color: '#38BDF8' },
            { label: 'Primary Image (theta+)', value: `${res.thetaPlus.toFixed(3)} theta_E`, color: '#2DD4BF' },
            { label: 'Secondary Image (theta-)', value: `${res.thetaMinus.toFixed(3)} theta_E`, color: '#F59E0B' },
            { label: 'Total Magnification', value: res.totalMagnification >= 999 ? '>>100x*' : `${res.totalMagnification.toFixed(2)}x`, color: '#E6EDF5' },
          ],
          footerNote: 'Aligning background source behind the mass (u -> 0) stretches images into a symmetric Einstein Ring.',
          sourceText: 'RelativMap · Weak-Field Thin-Lens Equation',
          filename: 'relativmap-lensing.png',
        };
      } else if (activeSub === 'eclipse') {
        const defl = engine.gr.solarLightDeflection().value;
        spec = {
          title: 'Eddington 1919 Solar Eclipse Test',
          subtitle: 'Einstein GR star deflection is double Newton’s weak-field prediction',
          tierLabel: 'WEAK-FIELD',
          tierColor: '#F59E0B',
          rows: [
            { label: 'GR Solar Limb Deflection', value: `${defl.deflection_arcsec.toFixed(4)}"`, color: '#2DD4BF' },
            { label: 'Newtonian Half Prediction', value: `${defl.newtonian_arcsec.toFixed(4)}"`, color: '#38BDF8' },
            { label: 'Ratio (GR / Newton)', value: '2.000x', color: '#F59E0B' },
            { label: 'Formula @ Limb', value: '4GM / (c^2 * R_sun)', color: '#E6EDF5' },
          ],
          footerNote: 'On-screen arrows are magnified 600x purely for visibility (~1/550 of Sun radius in reality).',
          sourceText: 'RelativMap · Dyson/Eddington/Davidson (1919) / IAU 2015',
          filename: 'relativmap-eclipse-1919.png',
        };
      } else if (activeSub === 'orbits') {
        const grOrb = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: orbitEll, eccentricity: orbitEcc, orbits: 4, dPhi: 0.015, includeGR: true }).value;
        const rsNS = engine.gr.schwarzschildRadiusFromGM(1.4 * engine.constants.GM_sun.value).value;
        const vis = engine.lensing.neutronStarSurfaceVisibility(10000, rsNS).value;
        spec = {
          title: 'Strong-Field Orbits & Sky Bending',
          subtitle: `Schwarzschild RK4 geodesic (l_tilde = ${orbitEll.toFixed(1)}, e = ${orbitEcc.toFixed(2)})`,
          tierLabel: 'NUMERICAL',
          tierColor: '#38BDF8',
          rows: [
            { label: 'RK4 Precession / Orbit', value: grOrb.plunged ? 'PLUNGED' : `${grOrb.measuredShift_deg.toFixed(2)} deg`, color: '#F59E0B' },
            { label: 'Integrator |Delta E|', value: grOrb.maxEnergyDrift.toExponential(2), color: '#2DD4BF' },
            { label: '1.4 M_sun NS Visibility', value: `${(vis.visibleFraction * 100).toFixed(1)}% (vs 50%)`, color: '#38BDF8' },
            { label: 'NS Max Viewing Angle', value: `${vis.psiMax_deg.toFixed(1)} deg`, color: '#E6EDF5' },
          ],
          footerNote: 'General relativity closes Mercury by +42.98"/century and lets you see past a neutron star horizon.',
          sourceText: 'RelativMap · Binet RK4 Geodesic / Beloborodov (2002)',
          filename: 'relativmap-orbits-ns.png',
        };
      } else {
        const { grUs, srUs, netUs, subtitle } = getLadderData();
        const fmt = (u) => (Math.abs(u) < 0.01 ? `${(u * 1000).toFixed(3)} ns/d` : `${u.toFixed(3)} us/d`);
        spec = {
          title: `Gravity Clock Ladder: ${engine.units.formatDistance(ladderHeight_m)}`,
          subtitle,
          tierLabel: 'WEAK-FIELD',
          tierColor: '#F59E0B',
          rows: [
            { label: 'Altitude Above Surface', value: engine.units.formatDistance(ladderHeight_m), color: '#E6EDF5' },
            { label: 'GR Potential Gain', value: `+${fmt(grUs)}`, color: '#F59E0B' },
            { label: 'SR Velocity Shift', value: srUs === 0 ? '0' : fmt(srUs), color: '#38BDF8' },
            { label: 'Net Clock Rate', value: `${netUs >= 0 ? '+' : ''}${fmt(netUs)}`, color: netUs >= 0 ? '#2DD4BF' : '#F43F5E' },
          ],
          footerNote: 'Sea-level clocks on rotating W0 tick identically across Equator and North Pole.',
          sourceText: 'RelativMap · IAG 2015 W0 / JILA / NIST / GPS',
          filename: 'relativmap-clock-ladder.png',
        };
      }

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

  function switchSub(name) {
    activeSub = name;
    if (name !== 'orbits') {
      orbitsRenderer.stopOrbitAnim();
      gorbAnimBtn.innerHTML = '&#9654; Animate';
    }
    container.querySelectorAll('[data-gsub]').forEach((b) => b.classList.toggle('active', b.dataset.gsub === name));
    ladderEl.style.display = name === 'ladder' ? 'flex' : 'none';
    spacetimePanel.style.display = name === 'spacetime' ? 'flex' : 'none';
    hkPanel.style.display = name === 'hk' ? 'flex' : 'none';
    muonsEl.style.display = name === 'muons' ? 'flex' : 'none';
    lensingPanel.style.display = name === 'lensing' ? 'flex' : 'none';
    eclipsePanel.style.display = name === 'eclipse' ? 'flex' : 'none';
    orbitsPanel.style.display = name === 'orbits' ? 'flex' : 'none';
    if (name === 'ladder') renderLadder();
    else if (name === 'spacetime') { flammRenderer.resize(); renderSpacetime(); }
    else if (name === 'hk') { hkRenderer.resize(); renderHk(); }
    else if (name === 'muons') renderMuons();
    else if (name === 'lensing') { lensingRenderer.resize(); renderLensing(); }
    else if (name === 'eclipse') { eclipseRenderer.resize(); renderEclipse(); }
    else { orbitsRenderer.resize(); renderOrbits(); }
  }

  container.querySelectorAll('[data-gsub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.gsub));
  });

  engine.bus.subscribe((snap, patch) => {
    if (patch.activeWorkspace !== 'gravity') return;
    if ('bodyId' in patch && patch.bodyId === 'earth' && Number.isFinite(patch.radius_m)) {
      const alt_m = Math.max(0.001, patch.radius_m - engine.constants.R_earth_mean.value);
      ladderHeight_m = alt_m;
      ladderMode = alt_m >= 100000 ? 'orbital' : 'static';
      glSlider.value = String(Math.max(0, Math.min(1000, glSliderFromH(ladderHeight_m))));
      switchSub('ladder');
      return;
    }
    if ('bodyId' in patch && patch.bodyId) {
      const matched = patch.bodyId === 'custom-bh' || engine.cosmicBodies.bodies.some((b) => b.id === patch.bodyId);
      if (matched) {
        selectedBodyId = patch.bodyId;
        if (selectedBodyId === 'custom-bh' && Number.isFinite(patch.mass_kg) && patch.mass_kg > 0) {
          customBhMassSolar = Math.max(3, Math.min(1e11, patch.mass_kg / engine.constants.M_sun.value));
          stCustomSlider.value = String(Math.round(Math.log10(Math.max(1, customBhMassSolar)) * 100));
        }
        switchSub('spacetime');
      }
    }
  });

  renderLadder();

  return {
    onShow() {
      switchSub(activeSub);
    },
    onHide() {
      orbitsRenderer.stopOrbitAnim();
      gorbAnimBtn.innerHTML = '&#9654; Animate';
    },
    onGazetteerChange() {
      if (activeSub === 'ladder') renderLadder();
    },
  };
}
