/**
 * Workspace 3: Gravity & Spacetime Lab (Stage 2 Full Implementation).
 * Sub-tabs:
 *  - Ladder:          Vertical Clock Ladder (1 mm -> GEO) + Home comparison + Geoid Paradox
 *  - Spacetime:       Compact objects (Earth -> M87*) + Flamm's paraboloid slice + scale card
 *  - Hafele-Keating:  Idealized equatorial GR/SR/Net simulator vs 1971 observed error bands
 *  - Muons:           Atmospheric survival column vs Frisch-Smith (1963)
 */

import { createSpacetimeRenderer } from '../render/spacetime-canvas.js';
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
  earth: 'Coin-sized (~8.9 mm marble) — Earth compressed into a pea!',
  sun: 'Town-sized (~2.95 km radius) — fits inside a single city district.',
  'white-dwarf-ref': 'Small-hill radius (~1.77 km) — packed inside 7,000 km sphere.',
  'neutron-star-ref': 'r_s = 4.13 km inside a 10 km star (compactness ~41%!).',
  'sgr-a-star': 'r_s ~ 0.085 AU (~12.7M km) — fits inside Mercury’s orbit (~0.39 AU).',
  'm87-star': 'r_s ~ 128 AU — over 4× wider than Neptune’s orbit (~30 AU)!',
};

export function mountGravityView(container, { engine, inspector }) {
  container.innerHTML = `
    <div class="subtab-row" role="tablist" aria-label="Gravity Lab modules">
      <button type="button" class="subtab-btn active" data-gsub="ladder">Clock Ladder</button>
      <button type="button" class="subtab-btn" data-gsub="spacetime">Spacetime</button>
      <button type="button" class="subtab-btn" data-gsub="hk">Hafele-Keat.</button>
      <button type="button" class="subtab-btn" data-gsub="muons">Muons</button>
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
  `;

  const ladderEl = container.querySelector('#g-panel-ladder');
  const spacetimePanel = container.querySelector('#g-panel-spacetime');
  const spacetimeControls = container.querySelector('#g-spacetime-controls');
  const hkPanel = container.querySelector('#g-panel-hk');
  const hkControls = container.querySelector('#g-hk-controls');
  const muonsEl = container.querySelector('#g-panel-muons');

  const flammRenderer = createSpacetimeRenderer(container.querySelector('#spacetime-canvas'));
  const hkRenderer = createSpacetimeRenderer(container.querySelector('#hk-canvas'));

  let activeSub = 'ladder';
  let ladderHeight_m = 20189000; // start on GPS
  let ladderMode = 'orbital'; // 'static' | 'orbital'
  let selectedBodyId = 'neutron-star-ref';
  let radiusSliderVal = 280; // maps log10(r/rs) from 1.01 -> 100
  let hkDirection = 'east';
  let hkAltitude_m = 10000;
  let hkAirspeed_ms = 250;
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
      <p class="muted-note" style="margin-bottom:8px;">
        On the rotating sea-level geoid (<span class="mono">W0 = 62,636,853.4 m&sup2;/s&sup2;</span>), equatorial spin slowdown cancels oblate GR potential depth &mdash; so all sea-level clocks tick at the <strong>same rate</strong>.
      </p>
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

  function renderLadder() {
    const home = engine.gazetteer.getHomeCity();
    const mu = engine.constants.GM_earth.value;
    const rMean = engine.constants.R_earth_mean.value;
    const W0 = engine.constants.W0_geoid.value;
    const c = engine.constants.c.value;
    const dayS = engine.constants.day_s.value;
    const rTarget = rMean + ladderHeight_m;
    let resObj;
    let grUs = 0;
    let srUs = 0;
    let netUs = 0;
    let desc = '';

    if (ladderMode === 'orbital' && ladderHeight_m >= 100000) {
      const vOrb = Math.sqrt(mu / rTarget);
      resObj = engine.gr.orbitalClockBreakdown({
        orbitalRadius_m: rTarget,
        orbitalSpeed_ms: vOrb,
        referencePotential_m2s2: W0,
        mu_m3s2: mu,
        referenceLabel: 'IAG 2015 rotating geoid W0',
      });
      grUs = resObj.value.grUsPerDay;
      srUs = resObj.value.srUsPerDay;
      netUs = resObj.value.netUsPerDay;
      desc = `Circular orbit v = ${vOrb.toFixed(0)} m/s vs W0 geoid`;
    } else if (ladderHeight_m <= 50000) {
      resObj = engine.gr.weakFieldHeightClockShift(ladderHeight_m);
      grUs = resObj.value.nsPerDay / 1000;
      srUs = 0;
      netUs = grUs;
      desc = 'Static hovering clock (g0 * h / c^2) vs sea-level geoid';
    } else {
      resObj = engine.gr.gravitationalPotentialDiff(rMean, rTarget, mu);
      grUs = resObj.value.fractionalShift * dayS * 1e6;
      srUs = 0;
      netUs = grUs;
      desc = 'Static hovering clock potential diff vs mean Earth radius';
    }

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
      <div class="pill-row" id="st-body-pills"></div>
      <div class="field" style="margin-top:10px;">
        <label for="st-radius-slider">Observer Radius: <span id="st-radius-label" class="mono" style="color:var(--color-exact);"></span></label>
        <input id="st-radius-slider" type="range" min="0" max="1000" value="${radiusSliderVal}" />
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
  const stSlider = spacetimeControls.querySelector('#st-radius-slider');
  stSlider.addEventListener('input', () => { radiusSliderVal = Number(stSlider.value); renderSpacetime(); });

  function renderSpacetime() {
    const body = engine.cosmicBodies.bodies.find((b) => b.id === selectedBodyId) ?? engine.cosmicBodies.bodies[0];
    const rsRes = engine.gr.schwarzschildRadiusFromGM(body.gm_m3s2);
    const rs_m = rsRes.value;
    const rRatio = 1.01 * Math.pow(100 / 1.01, radiusSliderVal / 1000);
    const r_m = rRatio * rs_m;
    const surfaceRatio = body.radius_m ? body.radius_m / rs_m : null;

    const clockRes = engine.gr.schwarzschildClockRate(r_m, rs_m);
    const zRes = engine.gr.schwarzschildRedshift(r_m, rs_m);
    const shadowRes = engine.gr.shadowCriticalImpactParameter(rs_m);
    const flammRes = engine.gr.flammEmbeddingZ(r_m, rs_m);
    const dOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };

    flammRenderer.setFlamm({ bodyName: body.name, rRatio, dtauOverDt: clockRes.value.dtauOverDt, surfaceRatio });
    stBodyPills.querySelectorAll('button').forEach((btn) => {
      btn.className = `pill-btn ${btn.dataset.bid === body.id ? 'active active-gr' : ''}`;
    });
    spacetimeControls.querySelector('#st-radius-label').textContent = `${rRatio.toFixed(2)} r_s (${engine.units.formatDistance(r_m, dOpts)})`;
    const badgeSlot = spacetimeControls.querySelector('#st-flamm-badge');
    badgeSlot.innerHTML = '';
    badgeSlot.appendChild(inspector.makeBadgeButton(flammRes, "Flamm's Paraboloid Embedding"));
    spacetimeControls.querySelector('#st-callout').innerHTML = `<strong>Scale Intuition:</strong> ${escapeHtml(SCALE_COMPARISONS[body.id] ?? '')}<br /><em>Flamm&rsquo;s paraboloid visualizes stretched radial rulers (<span class="mono">ds_r = dr/&radic;(1&minus;r_s/r)</span>), <strong>not</strong> a physical funnel pulling masses downward.</em>`;

    const metrics = spacetimeControls.querySelector('#st-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('Event Horizon r_s', engine.units.formatDistance(rs_m, dOpts), `Shadow edge: ${engine.units.formatDistance(shadowRes.value, dOpts)}`, 'warn', rsRes),
      makeMetricCard('Clock Rate dτ/dt∞', clockRes.value.dtauOverDt.toFixed(5), `Time slows ${clockRes.value.timeDilationFactor.toFixed(3)}x`, 'exact', clockRes),
      makeMetricCard('Grav. Redshift z', zRes.value >= 1e-3 ? zRes.value.toFixed(4) : zRes.value.toExponential(3), 'Static emission -> infinity', 'gr', zRes),
      makeMetricCard('Photon / ISCO', engine.units.formatDistance(1.5 * rs_m, dOpts), `ISCO: ${engine.units.formatDistance(3 * rs_m, dOpts)}`, 'sr', engine.gr.photonSphereRadius(rs_m)),
    );
  }

  hkControls.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Flight Parameters</h2>
        <span id="hk-badge"></span>
      </div>
      <div class="pill-row">
        <button type="button" class="pill-btn" id="hk-east">Eastward (with Earth spin)</button>
        <button type="button" class="pill-btn" id="hk-west">Westward (against spin)</button>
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
      <div class="metric-grid" id="hk-metrics" style="margin-top:10px;"></div>
      <div class="callout" style="margin-top:10px;">
        <strong>1971 Actual Flight Reference:</strong> Eastward observed <span class="mono">-59 &plusmn; 10 ns</span> (pred. <span class="mono">-40 &plusmn; 23</span>); Westward observed <span class="mono">+273 &plusmn; 7 ns</span> (pred. <span class="mono">+275 &plusmn; 21</span>). Real commercial routes varied latitude and altitude, so our single equatorial lap checks sign and order of magnitude only.
      </div>
    </div>
  `;
  const hkAlt = hkControls.querySelector('#hk-alt');
  const hkSpd = hkControls.querySelector('#hk-spd');
  hkControls.querySelector('#hk-east').addEventListener('click', () => { hkDirection = 'east'; renderHk(); });
  hkControls.querySelector('#hk-west').addEventListener('click', () => { hkDirection = 'west'; renderHk(); });
  hkAlt.addEventListener('input', () => { hkAltitude_m = Number(hkAlt.value); renderHk(); });
  hkSpd.addEventListener('input', () => { hkAirspeed_ms = Number(hkSpd.value); renderHk(); });

  function renderHk() {
    const res = engine.gr.hafeleKeatingIdealized({ altitude_m: hkAltitude_m, airspeed_ms: hkAirspeed_ms, direction: hkDirection });
    const observedNs = hkDirection === 'east' ? -59 : 273;
    const observedErrNs = hkDirection === 'east' ? 10 : 7;

    hkRenderer.setHafeleKeating({ direction: hkDirection, lapHours: res.value.lapTime_s / 3600, grNs: res.value.grNs, srNs: res.value.srNs, netNs: res.value.netNs, observedNs, observedErrNs });
    hkControls.querySelector('#hk-east').className = `pill-btn ${hkDirection === 'east' ? 'active active-warn' : ''}`;
    hkControls.querySelector('#hk-west').className = `pill-btn ${hkDirection === 'west' ? 'active active-exact' : ''}`;
    hkControls.querySelector('#hk-alt-lbl').textContent = `${(hkAltitude_m / 1000).toFixed(1)} km`;
    hkControls.querySelector('#hk-spd-lbl').textContent = `${hkAirspeed_ms} m/s`;
    const badgeSlot = hkControls.querySelector('#hk-badge');
    badgeSlot.innerHTML = '';
    badgeSlot.appendChild(inspector.makeBadgeButton(res, 'Hafele-Keating Idealized Equatorial Model'));
    const metrics = hkControls.querySelector('#hk-metrics');
    metrics.innerHTML = '';
    metrics.append(
      makeMetricCard('GR Altitude Gain', `+${res.value.grNs.toFixed(1)} ns`, 'Both directions gain', 'gr', res),
      makeMetricCard('SR Velocity Term', `${res.value.srNs >= 0 ? '+' : ''}${res.value.srNs.toFixed(1)} ns`, hkDirection === 'east' ? 'Faster than ground' : 'Slower than ground', 'sr', res),
      makeMetricCard('Net Idealized Lap', `${res.value.netNs >= 0 ? '+' : ''}${res.value.netNs.toFixed(1)} ns`, `${(res.value.lapTime_s / 3600).toFixed(1)} hr duration`, res.value.netNs < 0 ? 'warn' : 'exact', res),
      makeMetricCard('1971 Observed', `${observedNs >= 0 ? '+' : ''}${observedNs} ± ${observedErrNs} ns`, 'USNO cesium clocks', 'exact', res),
    );
  }

  muonsEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Atmospheric Muon Survival Column</h2>
        <span id="mu-badge"></span>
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

  function switchSub(name) {
    activeSub = name;
    container.querySelectorAll('[data-gsub]').forEach((b) => b.classList.toggle('active', b.dataset.gsub === name));
    ladderEl.style.display = name === 'ladder' ? 'flex' : 'none';
    spacetimePanel.style.display = name === 'spacetime' ? 'flex' : 'none';
    hkPanel.style.display = name === 'hk' ? 'flex' : 'none';
    muonsEl.style.display = name === 'muons' ? 'flex' : 'none';
    if (name === 'ladder') renderLadder();
    else if (name === 'spacetime') { flammRenderer.resize(); renderSpacetime(); }
    else if (name === 'hk') { hkRenderer.resize(); renderHk(); }
    else renderMuons();
  }

  container.querySelectorAll('[data-gsub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.gsub));
  });

  renderLadder();

  return {
    onShow() {
      switchSub(activeSub);
    },
    onGazetteerChange() {
      if (activeSub === 'ladder') renderLadder();
    },
  };
}
