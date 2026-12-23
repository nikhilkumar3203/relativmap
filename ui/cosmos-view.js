/**
 * Workspace 5: Cosmos (Cosmic Evolution, Expansion & Observable Universe).
 * Stage 19 Foundation:
 *  - Expansion & Grid: FLRW scale factor a(t), Hubble H(z), animated comoving grid,
 *    recession rate v_rec = H*D_p vs local SR speed, and CMB T(z).
 *  - Distances & Redshift: Adaptive G7-K15 distance suite (D_C, D_M, D_A, D_L, t_L, c*t_L, t(z)),
 *    D(z) plotter highlighting D_A turnaround peak, and Cosmological vs Doppler vs Gravitational contrast.
 */

import { createCosmosRenderer } from '../render/cosmos-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';
import { buildGravityIntentFromCosmos } from '../core/gravity-handoff.js';
import { buildVelocityIntentFromCosmos } from '../core/velocity-handoff.js';
import { buildObservatoryIntentFromCosmos } from '../core/observatory-handoff.js';
import { COSMOS_SUBTABS, normalizeCosmosHandoff } from '../core/cosmos-handoff.js';
import { buildCosmosCardSpec } from './cosmos-export.js';

const Z_SLIDER_MAX = 20;

export function mountCosmosView(container, { engine, inspector, toast, exportDialog }) {
  const presets = engine.cosmology.presets;
  const targets = engine.cosmology.referenceObjects;
  const milestones = engine.cosmology.milestones;

  container.innerHTML = `
    <ul class="guide-points">
      <li><strong>Choose a Cosmos tool:</strong> <em>Expansion</em> (comoving grid), <em>Distances</em> (6 FLRW measures &amp; redshift contrast), <em>Horizons</em> (Particle vs Event vs Hubble sphere), <em>Timeline</em> (cosmic epochs), or <em>Compare &amp; Bridges</em> (custom FLRW + Velocity/Gravity/Transit links).</li>
    </ul>
    <div id="cos-handoff-banner" class="scenario-banner" style="display:none;margin-bottom:8px;">
      <div>
        <strong id="cos-banner-title"></strong>
        <div id="cos-banner-body" style="font-size:11.5px;margin-top:2px;"></div>
      </div>
      <button type="button" class="btn btn-sm cos-banner-close" id="cos-banner-dismiss">Dismiss</button>
    </div>
    <div class="subtab-row wrap-5" role="tablist" aria-label="Cosmos Lab modules">
      <button type="button" class="subtab-btn active" data-csub="expansion">Expansion</button>
      <button type="button" class="subtab-btn" data-csub="distances">Distances</button>
      <button type="button" class="subtab-btn" data-csub="horizons">Horizons</button>
      <button type="button" class="subtab-btn" data-csub="timeline">Timeline</button>
      <button type="button" class="subtab-btn" data-csub="compare">Compare</button>
    </div>

    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Expansion View:</strong> press <em>&#9654; Animate</em> or scrub progress to watch comoving grid cells stretch from <span class="mono">a<sub>emit</sub></span> to <span class="mono">1</span> as a photon crosses — proving why <span class="mono">D<sub>now</sub> &gt; c&middot;t<sub>lookback</sub></span>.</li>
        </ul>
        <div class="canvas-stage spacetime-stage pan-y-stage">
          <canvas id="cosmos-canvas" aria-label="Interactive FLRW comoving expansion grid and cosmological distance curves"></canvas>
        </div>
        <div class="callout" id="cos-visual-callout" style="margin-top:8px;"></div>
      </div>

      <div class="list-stack">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Cosmology Model &amp; Epoch Redshift (z)</h2>
            <span id="cos-main-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Parameter Model:</strong> compare <em>Planck 2018</em> (<span class="mono">H<sub>0</sub>=67.36</span>) against <em>SH0ES 2022</em> (<span class="mono">73.04</span>) Hubble tension or exact analytical limits (<em>Einstein–de Sitter</em>, <em>Milne</em>, <em>de Sitter</em>).</li>
            <li><strong>Target Redshift (z):</strong> drag the slider (<span class="mono">0&ndash;20</span>) or tap an astronomical milestone pill (up to <span class="mono">CMB z=1089.92</span>).</li>
          </ul>
          <div class="field-grid">
            <div class="field">
              <label for="cos-preset">Cosmological Parameter Set</label>
              <select id="cos-preset"></select>
            </div>
            <div class="field">
              <label for="cos-z-slider">Redshift z: <span id="cos-z-lbl" class="mono" style="color:var(--color-exact);">1.000</span></label>
              <input id="cos-z-slider" type="range" min="0" max="1000" step="1" value="301" />
            </div>
          </div>
          <div class="pill-row" style="margin-top:6px;">
            <button type="button" class="pill-btn" id="cos-z-zero-pill">z = 0 (Today)</button>
            <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;">
              <input id="cos-z-ext" type="checkbox" />
              <span>Extended z slider (0&ndash;1100 CMB)</span>
            </label>
          </div>
          <div class="pill-row" id="cos-target-pills" style="margin-top:8px;"></div>
        </div>

        <div id="cos-panel-expansion" class="list-stack">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Comoving Expansion Playback</h2>
              <div class="btn-row">
                <button type="button" class="btn btn-sm btn-primary" id="cos-play-btn">&#9654; Animate</button>
                <span id="cos-grid-badge"></span>
              </div>
            </div>
            <ul class="guide-points">
              <li><strong>Scrub cosmic expansion:</strong> move between photon emission (<span class="mono">0%</span>, <span class="mono">a = 1/(1+z)</span>) and today (<span class="mono">100%</span>, <span class="mono">a = 1</span>). Galaxies ride the grid with zero local motion while proper spacing stretches.</li>
            </ul>
            <div class="field">
              <label for="cos-prog">Photon Flight Progress: <span id="cos-prog-lbl" class="mono">100% (Today)</span></label>
              <input id="cos-prog" type="range" min="0" max="100" step="1" value="100" />
            </div>
            <div class="metric-grid" id="cos-exp-metrics" style="margin-top:10px;"></div>
            <ul class="guide-points" style="margin-top:10px;">
              <li><strong>Energy Budget at z:</strong> share of critical density (<span class="mono">&Omega;<sub>r</sub></span> radiation, <span class="mono">&Omega;<sub>m</sub></span> matter, <span class="mono">&Omega;<sub>&Lambda;</sub></span> dark energy, <span class="mono">&Omega;<sub>k</sub></span> curvature). Not an explosion into pre-existing space; the observable universe is NOT the entire universe.</li>
            </ul>
            <div class="cos-omega-bar" id="cos-exp-omega-bar" aria-label="Energy density fractions at active redshift"></div>
            <div class="muted-note mono" id="cos-exp-omega-lbl" style="font-size:10.5px;margin-top:4px;"></div>
          </div>
        </div>

        <div id="cos-panel-distances" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Cosmological Distance Calculator</h2>
              <span id="cos-dist-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Why 4 distances differ at high z:</strong> <em>Angular-Diameter (<span class="mono">D<sub>A</sub></span>)</em> peaks near <span class="mono">z &approx; 1.6</span> because ancient galaxies emitted light when they were much closer to us, while <em>Luminosity (<span class="mono">D<sub>L</sub></span>)</em> grows as <span class="mono">(1+z)&sup2; D<sub>A</sub></span>.</li>
            </ul>
            <div class="metric-grid" id="cos-dist-metrics"></div>
          </div>

          <div class="card" id="cos-redshift-card">
            <div class="card-header">
              <h2 class="card-title">Cosmological vs. Doppler vs. Gravity Redshift</h2>
              <span id="cos-red-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Same spectral shift (<span class="mono">1+z</span>), three distinct mechanisms:</strong> pick an emission line below to see photon wavelength stretching and compare what an equivalent flat-SR Doppler speed (<span class="mono">&beta;<sub>naive</sub></span>) or static Schwarzschild radius (<span class="mono">r/r<sub>s</sub></span>) would be.</li>
            </ul>
            <div class="pill-row" id="cos-line-pills">
              <button type="button" class="pill-btn active active-exact" data-cnm="121.6">121.6 nm Ly-&alpha;</button>
              <button type="button" class="pill-btn" data-cnm="486.1">486.1 nm H-&beta;</button>
              <button type="button" class="pill-btn" data-cnm="532">532 nm Ref</button>
              <button type="button" class="pill-btn" data-cnm="656.3">656.3 nm H-&alpha;</button>
            </div>
            <div class="metric-grid" id="cos-red-metrics" style="margin-top:10px;"></div>
          </div>
        </div>

        <div id="cos-panel-horizons" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Observable Boundaries &amp; Light Cone (at z)</h2>
              <span id="cos-hor-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Three distinct boundaries (never interchangeable):</strong> <em>Particle Horizon</em> = furthest past causal signal; <em>Event Horizon</em> = future signals that can still reach us (infinite if expansion never accelerates); <em>Hubble Sphere</em> (<span class="mono">v<sub>rec</sub>=c</span>) is NOT a horizon!</li>
            </ul>
            <div class="metric-grid" id="cos-hor-metrics"></div>
            <div class="callout" id="cos-hor-callout" style="margin-top:10px;"></div>
          </div>
        </div>

        <div id="cos-panel-timeline" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Cosmic Evolution Timeline Explorer</h2>
              <span id="cos-tl-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Slide across cosmic epochs:</strong> inspect computed age, scale factor <span class="mono">a</span>, redshift <span class="mono">z</span>, and CMB temperature <span class="mono">T(z)</span> alongside explicit observational vs. theoretical model tags.</li>
            </ul>
            <div class="field">
              <label for="cos-tl-slider">Epoch Milestone: <span id="cos-tl-name" class="mono" style="color:var(--color-exact);"></span></label>
              <input id="cos-tl-slider" type="range" min="0" max="${Math.max(0, milestones.length - 1)}" step="1" value="${Math.max(0, milestones.findIndex((m) => m.id === 'recombination'))}" />
            </div>
            <div class="pill-row" id="cos-tl-pills" style="margin-top:8px;"></div>
            <div class="metric-grid" id="cos-tl-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="cos-tl-callout" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-sr" id="cos-tl-jump">Inspect Epoch z in Lab</button>
            </div>
          </div>
        </div>

        <div id="cos-panel-compare" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Custom FLRW Parameters &amp; Model B Comparison</h2>
              <span id="cos-cmp-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Constrained vs. Independent Parameters:</strong> toggle <em>Enforce Flatness</em> to automatically lock <span class="mono">&Omega;<sub>&Lambda;</sub> = 1 &minus; &Omega;<sub>m</sub> &minus; &Omega;<sub>r</sub></span> (<span class="mono">&Omega;<sub>k</sub> = 0</span>), or uncheck it to unlock arbitrary spatial curvature (<span class="mono">&Omega;<sub>k</sub></span>) and test open/closed universes.</li>
              <li><strong>Physical consistency check:</strong> combinations with <span class="mono">H&sup2; &le; 0</span> along the light trajectory (bounce/turnaround) halt safely with an explicit notice rather than producing fake distances.</li>
            </ul>
            <div class="field-grid">
              <div class="field">
                <label for="cos-cust-h0">Hubble H<sub>0</sub>: <span id="cos-cust-h0-lbl" class="mono">67.4</span> km/s/Mpc</label>
                <input id="cos-cust-h0" type="range" min="40" max="100" step="0.2" value="67.4" />
              </div>
              <div class="field">
                <label for="cos-cust-om">Matter &Omega;<sub>m</sub>: <span id="cos-cust-om-lbl" class="mono">0.315</span></label>
                <input id="cos-cust-om" type="range" min="0" max="150" step="1" value="32" />
              </div>
              <div class="field">
                <label for="cos-cust-ol">Dark Energy &Omega;<sub>&Lambda;</sub>: <span id="cos-cust-ol-lbl" class="mono">0.685</span></label>
                <input id="cos-cust-ol" type="range" min="-50" max="150" step="1" value="68" />
              </div>
              <div class="field">
                <label for="cos-cust-w0">DE Equation w<sub>0</sub>: <span id="cos-cust-w0-lbl" class="mono">-1.00</span></label>
                <input id="cos-cust-w0" type="range" min="-180" max="-34" step="2" value="-100" />
              </div>
            </div>
            <div class="pill-row" style="margin-top:8px;">
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">
                <input id="cos-cust-flat" type="checkbox" checked />
                <span>Enforce Flatness (&Omega;<sub>k</sub> = 0)</span>
              </label>
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">
                <input id="cos-cust-rad" type="checkbox" checked />
                <span>Include CMB+&nu; Radiation</span>
              </label>
              <button type="button" class="btn btn-sm" id="cos-cust-reset">Reset to Planck 2018</button>
            </div>
            <div class="field" style="margin-top:10px;">
              <label for="cos-cmp-preset">Reference Model B (Overlay Curve)</label>
              <select id="cos-cmp-preset"></select>
            </div>
            <div class="metric-grid" id="cos-cmp-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="cos-cmp-callout" style="margin-top:10px;"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Cross-Workspace Physics Bridges</h2>
              <span class="badge-btn badge-EXACT_MODEL">INTEGRATED</span>
            </div>
            <ul class="guide-points">
              <li><strong>Jump without losing scientific boundaries:</strong> send the active redshift&rsquo;s naive SR velocity to <em>Velocity</em>, test Hogg (1999) FLRW lensing distances in <em>Gravity</em>, contrast Andromeda <span class="mono">1g</span> trips in <em>Transit</em>, or compare Earth scale in <em>Atlas</em>.</li>
            </ul>
            <div class="list-stack" id="cos-bridge-list"></div>
          </div>
        </div>

        <div class="btn-row">
          <button type="button" class="btn btn-primary" id="cos-export-card">Export 1080&times;1920 Card</button>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#cosmos-canvas');
  const renderer = createCosmosRenderer(canvas, engine.cosmology);

  const presetSel = container.querySelector('#cos-preset');
  const zSlider = container.querySelector('#cos-z-slider');
  const zLbl = container.querySelector('#cos-z-lbl');
  const zExtChk = container.querySelector('#cos-z-ext');
  const handoffBanner = container.querySelector('#cos-handoff-banner');
  const bannerTitle = container.querySelector('#cos-banner-title');
  const bannerBody = container.querySelector('#cos-banner-body');
  const targetPillsEl = container.querySelector('#cos-target-pills');
  const progSlider = container.querySelector('#cos-prog');
  const progLbl = container.querySelector('#cos-prog-lbl');
  const playBtn = container.querySelector('#cos-play-btn');
  const expPanel = container.querySelector('#cos-panel-expansion');
  const distPanel = container.querySelector('#cos-panel-distances');
  const horPanel = container.querySelector('#cos-panel-horizons');
  const tlPanel = container.querySelector('#cos-panel-timeline');
  const cmpPanel = container.querySelector('#cos-panel-compare');
  const tlSlider = container.querySelector('#cos-tl-slider');
  const tlNameEl = container.querySelector('#cos-tl-name');
  const tlPillsEl = container.querySelector('#cos-tl-pills');
  const tlJumpBtn = container.querySelector('#cos-tl-jump');
  const cmpPresetSel = container.querySelector('#cos-cmp-preset');
  const custH0 = container.querySelector('#cos-cust-h0');
  const custOm = container.querySelector('#cos-cust-om');
  const custOl = container.querySelector('#cos-cust-ol');
  const custW0 = container.querySelector('#cos-cust-w0');
  const custFlat = container.querySelector('#cos-cust-flat');
  const custRad = container.querySelector('#cos-cust-rad');
  const visualCallout = container.querySelector('#cos-visual-callout');

  let activeSub = 'expansion'; // 'expansion' | 'distances' | 'horizons' | 'timeline' | 'compare'
  let simProgress = 1.0;
  let restWavelength_nm = 121.6;
  let animating = false;
  let milestoneIdx = Math.max(0, milestones.findIndex((m) => m.id === 'recombination'));
  let compareModelBId = 'shoes-2022';
  let extendedZ = false;
  let lastIntentSeq = 0;
  let cachedCoreKey = '';
  let cachedCore = null;
  let cachedCurveKey = '';
  let cachedCurves = null;
  let cachedHistKey = '';
  let cachedHorHist = null;
  let cachedTlHist = null;
  let cachedTlKey = '';
  let cachedMsList = null;
  let cachedCmpKey = '';
  let cachedCmp = null;
  let cachedTrajKey = '';
  let cachedTraj = null;
  let cachedBridgeKey = '';
  let coreEvals = 0;
  let animFrames = 0;

  const getZMax = () => (extendedZ ? 1100 : Z_SLIDER_MAX);
  const sliderToZ = (s) => getZMax() * Math.pow(s / 1000, extendedZ ? 3.5 : 2.5);
  const zToSlider = (z) => Math.round(1000 * Math.pow(Math.max(0, Math.min(getZMax(), z)) / getZMax(), 1 / (extendedZ ? 3.5 : 2.5)));

  presetSel.innerHTML = `${presets
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
    .join('')}<option value="custom-flrw">Custom FLRW Lab (User Tuned)</option>`;

  cmpPresetSel.innerHTML = presets
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
    .join('');
  cmpPresetSel.value = compareModelBId;

  for (const t of targets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.dataset.tz = String(t.redshift);
    btn.textContent = `${t.name.split(' (')[0]} (${t.redshift >= 100 ? Math.round(t.redshift) : t.redshift})`;
    btn.addEventListener('click', () => {
      engine.bus.publish({ cosmoRedshift: t.redshift });
    });
    targetPillsEl.appendChild(btn);
  }

  for (let idx = 0; idx < milestones.length; idx += 1) {
    const m = milestones[idx];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.dataset.midx = String(idx);
    btn.textContent = m.name.split(' (')[0];
    btn.addEventListener('click', () => {
      milestoneIdx = idx;
      update();
    });
    tlPillsEl.appendChild(btn);
  }

  function makeMetricCard(label, valueText, subText, cls, res) {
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
  }

  function fmtLenGly(gly) {
    if (gly < 0.001) return `${(gly * 1e6).toFixed(2)} kly`;
    if (gly < 0.01) return `${(gly * 1e3).toFixed(2)} Mly`;
    return `${gly.toFixed(3)} Gly`;
  }

  function fmtAge(gyr) {
    if (gyr === null || gyr === undefined) return 'Unbounded';
    if (gyr < 1e-6) return engine.units.formatDuration(gyr * engine.constants.Gyr_s.value);
    if (gyr < 1e-3) return `${(gyr * 1e6).toFixed(1)} kyr`;
    if (gyr < 0.5) return `${(gyr * 1e3).toFixed(1)} Myr`;
    return `${gyr.toFixed(3)} Gyr`;
  }

  function buildCurveSamples(p, zTarget) {
    const zMaxCurve = zTarget > 6 && zTarget <= 25 ? Math.ceil(zTarget + 1) : 6;
    const key = `${p.modelId}|${p.H0_km_s_Mpc}|${p.omegaM}|${p.omegaLambda}|${p.w0}|${p.includeRadiation}|${p.enforceFlatness}|${zMaxCurve}`;
    if (key === cachedCurveKey && cachedCurves) return cachedCurves;
    const steps = 48;
    const pts = [];
    for (let i = 0; i <= steps; i += 1) {
      const z = (zMaxCurve * i) / steps;
      const d = engine.cosmology.cosmologicalDistances(z, p).value;
      pts.push({
        z,
        dl_Gly: d.luminosityDistance_Gly,
        dc_Gly: d.comovingDistance_Gly,
        lt_Gly: d.lightTravelDistance_Gly,
        da_Gly: d.angularDiameterDistance_Gly,
      });
    }
    cachedCurveKey = key;
    cachedCurves = { curves: pts, zMaxCurve };
    return cachedCurves;
  }

  function prefersReducedMotion() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function stopGridAnim() {
    renderer.stopAnim();
    animating = false;
    playBtn.innerHTML = '&#9654; Animate';
  }

  function renderOmegaBar(hub) {
    const barEl = container.querySelector('#cos-exp-omega-bar');
    const lblEl = container.querySelector('#cos-exp-omega-lbl');
    if (!barEl || !lblEl) return;
    const wR = Math.max(0, hub.omegaR_z) * 100;
    const wM = Math.max(0, hub.omegaM_z) * 100;
    const wL = Math.max(0, hub.omegaLambda_z) * 100;
    const wK = Math.max(0, Math.abs(hub.omegaK_z)) * 100;
    barEl.innerHTML = `
      <span class="cos-omega-seg" style="width:${wR.toFixed(2)}%;background:#EC4899;" title="Radiation"></span>
      <span class="cos-omega-seg" style="width:${wM.toFixed(2)}%;background:#38BDF8;" title="Matter"></span>
      <span class="cos-omega-seg" style="width:${wL.toFixed(2)}%;background:#2DD4BF;" title="Dark Energy"></span>
      <span class="cos-omega-seg" style="width:${wK.toFixed(2)}%;background:#F59E0B;" title="Curvature"></span>
    `;
    lblEl.textContent = `Ω_r=${(hub.omegaR_z * 100).toFixed(2)}% · Ω_m=${(hub.omegaM_z * 100).toFixed(1)}% · Ω_Λ=${(hub.omegaLambda_z * 100).toFixed(1)}% · Ω_k=${(hub.omegaK_z * 100).toFixed(1)}%`;
  }

  function resolveActiveSpec(snap) {
    if (snap.cosmoModelId === 'custom-flrw' && snap.cosmoCustomParams) {
      return {
        id: 'custom-flrw',
        name: 'Custom FLRW Lab',
        sourceRef: 'User Custom FLRW Parameters',
        ...snap.cosmoCustomParams,
      };
    }
    return engine.cosmology.getPreset(snap.cosmoModelId || 'planck-2018') ?? presets[0];
  }

  function syncCustomSlidersFromParams(p) {
    custH0.value = String(p.H0_km_s_Mpc.toFixed(1));
    custOm.value = String(Math.round(p.omegaM * 100));
    custOl.value = String(Math.round(p.omegaLambda * 100));
    custW0.value = String(Math.round(p.w0 * 100));
    custFlat.checked = Boolean(p.enforceFlatness);
    custRad.checked = Boolean(p.includeRadiation);
    custOl.disabled = Boolean(p.enforceFlatness);

    container.querySelector('#cos-cust-h0-lbl').textContent = p.H0_km_s_Mpc.toFixed(1);
    container.querySelector('#cos-cust-om-lbl').textContent = p.omegaM.toFixed(3);
    container.querySelector('#cos-cust-ol-lbl').textContent = p.omegaLambda.toFixed(3);
    container.querySelector('#cos-cust-w0-lbl').textContent = p.w0.toFixed(2);
  }

  function renderBridgeCards(rawSpecA, presetObjA, z, distResA, horResA, redResA) {
    const bridgesEl = container.querySelector('#cos-bridge-list');
    if (!bridgesEl) return;
    bridgesEl.innerHTML = '';
    if (!distResA || !horResA || !redResA) return;
    const distA = distResA.value;
    const horA = horResA.value;
    const redA = redResA.value;
    const snap = engine.bus.getSnapshot();
    const zSourceLens = Math.max(0.8, Math.min(10, z || 1.5));
    const zLens = Math.min(0.5, zSourceLens * 0.45);
    const lensBridge = engine.cosmology.cosmologicalEinsteinLens(zLens, zSourceLens, {
      lensSolarMass: 1e12,
      rawParams: rawSpecA,
    });
    const andrDist_m = engine.cosmicBodies.destinations.find((d) => d.id === 'andromeda')?.distance_m ?? 2.537e6 * engine.constants.ly.value;
    const andr1g = engine.journeys.brachistochroneJourney(andrDist_m, engine.constants.g0.value).value;
    const atlasKm = (snap.distance_m || 12661540) / 1000;
    const ratioOrders = Math.log10((distA.comovingDistance_Mpc * engine.constants.Mpc.value) / Math.max(1, snap.distance_m || 12661540));

    const bridgeSpecs = [
      {
        title: 'Velocity Bridge · Doppler Mechanism Contrast',
        summary: `Cosmological stretch 1+z=${redA.stretchFactor.toFixed(3)} matches naive Minkowski speed β_naive = ${redA.naiveDopplerBeta.toFixed(5)}c (γ=${redA.naiveDopplerGamma.toFixed(2)}) — test this speed in SR while remembering cosmic redshift is cumulative metric expansion.`,
        btnLabel: `Test β=${redA.naiveDopplerBeta.toFixed(3)}c in Velocity →`,
        onClick: () => engine.bus.publish({
          activeWorkspace: 'velocity',
          rapidity: Math.atanh(Math.min(0.999999, redA.naiveDopplerBeta)),
          velocityIntent: buildVelocityIntentFromCosmos({
            z,
            naiveBeta: redA.naiveDopplerBeta,
            modelId: snap.cosmoModelId || 'planck-2018',
          }),
        }),
      },
      {
        title: 'Gravity Bridge · Hogg (1999) FLRW Lensing',
        summary: `A 10¹² M☉ galaxy at z=${zLens.toFixed(2)} lensing a z=${zSourceLens.toFixed(2)} source yields D_LS = ${lensBridge.value.dLS_Mpc.toFixed(1)} Mpc (vs naive D_S−D_L = ${(lensBridge.value.dSource_Mpc - lensBridge.value.dLens_Mpc).toFixed(1)} Mpc) and Einstein ring θ_E = ${lensBridge.value.thetaE_arcsec.toFixed(3)}".`,
        btnLabel: 'Open Lensing Lab in Gravity →',
        onClick: () => engine.bus.publish({
          activeWorkspace: 'gravity',
          gravityIntent: buildGravityIntentFromCosmos({
            zLens,
            zSource: zSourceLens,
            lensSolarMass: 1e12,
            modelId: snap.cosmoModelId || 'planck-2018',
          }),
        }),
      },
      {
        title: 'Transit Bridge · 1g Ships vs. Event Horizon',
        summary: `A 1g ship reaches Andromeda (2.54 Mly) in ${engine.units.sToYears(andr1g.properTime_s).toFixed(1)} yr ship time, yet z=${zLabels(z)} is ${fmtLenGly(distA.comovingDistance_Gly)} away (${horA.hasFiniteEventHorizon ? `Event Horizon limit ${fmtLenGly(engine.cosmology.cosmicAgeAndHorizons(0, presetObjA).value.properEventHorizon_Gly)}` : 'Unbounded horizon'}).`,
        btnLabel: 'Open 1g Voyages in Transit →',
        onClick: () => engine.bus.publish({ activeWorkspace: 'transit' }),
      },
      {
        title: 'Atlas Bridge · Earth Corridor vs. Cosmic Scale',
        summary: `Your active Atlas geodesic (${atlasKm.toFixed(0)} km, ${((snap.distance_m || 12661540) / engine.constants.c.value * 1000).toFixed(1)} light-ms) spans 10^${ratioOrders.toFixed(1)}× smaller scale than Proper Distance D_C(z=${zLabels(z)}) = ${fmtLenGly(distA.comovingDistance_Gly)}.`,
        btnLabel: 'Return to Atlas Globe →',
        onClick: () => engine.bus.publish({ activeWorkspace: 'atlas' }),
      },
      {
        title: 'Observatory Bridge · Nearest Catalog Galaxy',
        summary: `Compare z=${zLabels(z)} against the closest curated galaxy in the Observatory catalog using your active ${snap.cosmoModelId || 'planck-2018'} cosmology.`,
        btnLabel: 'Inspect Nearest Galaxy in Observatory →',
        onClick: () => {
          const observatoryIntent = buildObservatoryIntentFromCosmos({
            z,
            modelId: snap.cosmoModelId || 'planck-2018',
            galaxies: engine.astrophysics?.galaxies ?? [],
          });
          engine.bus.publish({
            obsGalaxyId: observatoryIntent.objectId,
            observatoryIntent,
            activeWorkspace: 'observatory',
          });
        },
      },
    ];

    for (const b of bridgeSpecs) {
      const card = document.createElement('div');
      card.className = 'bench-row';
      card.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(b.title)}</span>
        </div>
        <div class="muted-note">${escapeHtml(b.summary)}</div>
        <div class="btn-row" style="margin-top:6px;">
          <button type="button" class="btn btn-sm btn-sr"></button>
        </div>
      `;
      const btn = card.querySelector('button');
      btn.textContent = b.btnLabel;
      btn.addEventListener('click', b.onClick);
      bridgesEl.appendChild(card);
    }
  }

  function renderCompareAndBridges(rawSpecA, z, hubResA, distResA, horResA, redResA) {
    const modelBSpec = engine.cosmology.getPreset(compareModelBId) ?? presets[1] ?? presets[0];
    const cmpRes = engine.cosmology.compareCosmologies(rawSpecA, modelBSpec, {
      z,
      zMaxCurve: z > 6 && z <= 25 ? Math.ceil(z + 1) : 6,
      curveSteps: 28,
    });
    const cmp = cmpRes.value;
    const cmpBadge = container.querySelector('#cos-cmp-badge');
    cmpBadge.innerHTML = '';
    cmpBadge.appendChild(inspector.makeBadgeButton(cmpRes, 'Dual FLRW Model Comparison'));

    const cmpMetrics = container.querySelector('#cos-cmp-metrics');
    cmpMetrics.innerHTML = '';
    const cmpCallout = container.querySelector('#cos-cmp-callout');

    if (!cmp.modelA.valid) {
      cmpCallout.className = 'callout warn';
      cmpCallout.innerHTML = `<strong>Unphysical Expansion Trajectory Halted:</strong> ${escapeHtml(cmp.modelA.errorMessage)} Adjust <span class="mono">&Omega;<sub>m</sub></span> / <span class="mono">&Omega;<sub>&Lambda;</sub></span> or enable <em>Enforce Flatness</em>.`;
    } else if (!cmp.modelB.valid) {
      cmpCallout.className = 'callout warn';
      cmpCallout.innerHTML = `<strong>Reference Model B Invalid at z=${zLabels(z)}:</strong> ${escapeHtml(cmp.modelB.errorMessage)}`;
    } else {
      const a = cmp.modelA;
      const b = cmp.modelB;
      const d = cmp.deltas;
      cmpMetrics.append(
        makeMetricCard(
          'Cosmic Age t0 (A vs B)',
          `${fmtAge(a.hor.presentAge_Gyr)} vs ${fmtAge(b.hor.presentAge_Gyr)}`,
          d.presentAgeDiff_Gyr !== null ? `Δt0 = ${d.presentAgeDiff_Gyr >= 0 ? '+' : ''}${d.presentAgeDiff_Gyr.toFixed(3)} Gyr` : 'No Big Bang singularity in one model',
          'exact',
          cmpRes,
        ),
        makeMetricCard(
          `Proper D_C(z=${zLabels(z)})`,
          `${fmtLenGly(a.dist.comovingDistance_Gly)} vs ${fmtLenGly(b.dist.comovingDistance_Gly)}`,
          `ΔD_C = ${d.dcDiff_Gly >= 0 ? '+' : ''}${d.dcDiff_Gly.toFixed(3)} Gly`,
          'sr',
          cmpRes,
        ),
        makeMetricCard(
          'Curvature Geometry (A)',
          `${a.params.geometry.toUpperCase()} (Ωk=${a.params.omegaK.toFixed(4)})`,
          `Ωm=${a.params.omegaM.toFixed(2)} · ΩΛ=${a.params.omegaLambda.toFixed(2)} · w0=${a.params.w0.toFixed(2)}`,
          Math.abs(a.params.omegaK) < 1e-4 ? 'exact' : 'gr',
          cmpRes,
        ),
        makeMetricCard(
          'Hubble Split (H0)',
          `${a.params.H0_km_s_Mpc.toFixed(1)} vs ${b.params.H0_km_s_Mpc.toFixed(1)}`,
          `ΔH0 = ${d.h0Diff_km_s_Mpc >= 0 ? '+' : ''}${d.h0Diff_km_s_Mpc.toFixed(1)} km/s/Mpc (${d.h0PctDiff >= 0 ? '+' : ''}${d.h0PctDiff.toFixed(1)}%)`,
          'warn',
          cmpRes,
        ),
      );
      cmpCallout.className = 'callout exact';
      cmpCallout.innerHTML = `<strong>Model Delta Summary:</strong> Shifting cosmology from <strong>${escapeHtml(b.params.modelName)}</strong> to <strong>${escapeHtml(a.params.modelName)}</strong> changes today&rsquo;s distance at <span class="mono">z=${zLabels(z)}</span> by <strong>${d.dcDiff_Gly >= 0 ? '+' : ''}${d.dcDiff_Gly.toFixed(3)} Gly</strong> and luminosity distance <span class="mono">D<sub>L</sub></span> by <strong>${d.dlDiff_Gly >= 0 ? '+' : ''}${d.dlDiff_Gly.toFixed(3)} Gly</strong>.`;
    }
    if (cmp.modelA.valid && distResA && horResA && redResA) {
      renderBridgeCards(rawSpecA, cmp.modelA.params, z, distResA, horResA, redResA);
    } else {
      renderBridgeCards(rawSpecA, null, z, null, null, null);
    }
    return cmp;
  }

  function update() {
    const snap = engine.bus.getSnapshot();
    const rawSpec = resolveActiveSpec(snap);
    const z = Math.max(0, Number(snap.cosmoRedshift ?? 1.0));

    let presetObj;
    let modelError = null;
    try {
      presetObj = engine.cosmology.normalizeCosmologyParams(rawSpec);
      syncCustomSlidersFromParams(presetObj);
    } catch (err) {
      modelError = err;
      presetObj = presets[0];
    }

    presetSel.value = snap.cosmoModelId === 'custom-flrw' ? 'custom-flrw' : presetObj.id;
    cmpPresetSel.value = compareModelBId;
    zLbl.textContent = z >= 100 ? z.toFixed(2) : z >= 10 ? z.toFixed(2) : z.toFixed(3);
    zSlider.value = String(zToSlider(z));

    targetPillsEl.querySelectorAll('button').forEach((btn) => {
      const tz = Number(btn.dataset.tz);
      btn.className = `pill-btn ${Math.abs(tz - z) / Math.max(0.01, tz) < 0.01 ? 'active active-exact' : ''}`;
    });

    const coreKey = `${presetObj.modelId}|${presetObj.H0_km_s_Mpc}|${presetObj.omegaM}|${presetObj.omegaLambda}|${presetObj.w0}|${presetObj.includeRadiation}|${presetObj.enforceFlatness}|${z.toFixed(6)}|${restWavelength_nm}`;
    let hubRes;
    let distRes;
    let horRes;
    let redRes;
    if (!modelError) {
      if (coreKey === cachedCoreKey && cachedCore) {
        ({ hubRes, distRes, horRes, redRes } = cachedCore);
      } else {
        try {
          hubRes = engine.cosmology.hubbleAtRedshift(z, presetObj);
          distRes = engine.cosmology.cosmologicalDistances(z, presetObj);
          horRes = engine.cosmology.cosmicAgeAndHorizons(z, presetObj);
          redRes = engine.cosmology.redshiftComparisons(z, { restWavelength_nm, rawParams: presetObj });
          cachedCoreKey = coreKey;
          cachedCore = { hubRes, distRes, horRes, redRes };
          coreEvals += 1;
        } catch (err) {
          modelError = err;
          cachedCoreKey = '';
          cachedCore = null;
        }
      }
    }

    if (modelError) {
      const cmp = renderCompareAndBridges(rawSpec, z, null, null, null, null);
      if (activeSub === 'compare') {
        visualCallout.className = 'callout warn';
        visualCallout.innerHTML = `<strong>Invalid FLRW Domain:</strong> ${escapeHtml(modelError.message)}`;
        renderer.setState({ mode: 'compare', params: presetObj, zTarget: z, comparison: cmp });
      } else {
        visualCallout.className = 'callout warn';
        visualCallout.innerHTML = `<strong>Custom FLRW Parameter Domain Halted:</strong> ${escapeHtml(modelError.message)} Switch to <em>Compare</em> to adjust parameters or reset to Planck 2018.`;
      }
      return;
    }

    const hub = hubRes.value;
    const dist = distRes.value;
    const hor = horRes.value;
    const red = redRes.value;

    const mainBadge = container.querySelector('#cos-main-badge');
    mainBadge.innerHTML = '';
    mainBadge.appendChild(inspector.makeBadgeButton(hubRes, `Friedmann Model: ${presetObj.name}`));
    progLbl.textContent = `${Math.round(simProgress * 100)}% (${simProgress >= 0.99 ? 'Today a=1' : `a=${(hub.a + (1 - hub.a) * simProgress).toFixed(3)}`})`;
    progSlider.value = String(Math.round(simProgress * 100));

    const pKey = `${presetObj.modelId}|${presetObj.H0_km_s_Mpc}|${presetObj.omegaM}|${presetObj.omegaLambda}|${presetObj.w0}|${presetObj.includeRadiation}|${presetObj.enforceFlatness}`;

    // Keep lightweight bridge buttons in sync on coreKey change (NOT on rAF frames!)
    if (activeSub !== 'compare' && coreKey !== cachedBridgeKey) {
      renderBridgeCards(rawSpec, presetObj, z, distRes, horRes, redRes);
      cachedBridgeKey = coreKey;
    }

    // Active-subtab-only computation & rendering (eliminates ~70 G7-K15 calls/frame!)
    if (activeSub === 'expansion') {
      const gridVisualBadge = engine.accuracy.createScienceResult({
        value: dist.comovingDistance_Gly,
        unit: 'Gly',
        tier: engine.accuracy.ACCURACY_TIERS.EDUCATIONAL_VISUAL,
        model: 'cosmo-comoving-grid-visual',
        validRange: `0 <= z <= 1200 visual scale factor progression (${presetObj.name})`,
        approximationNote: '2D comoving lattice visually scales cosmic Gly onto screen pixels; photon tracks FLRW null geodesic chi(t).',
        sourceRef: presetObj.sourceRef,
        representation: engine.accuracy.REPRESENTATIONS.GEOMETRIC,
        exaggerationFactor: 1,
      });
      const gridBadgeEl = container.querySelector('#cos-grid-badge');
      gridBadgeEl.innerHTML = '';
      gridBadgeEl.appendChild(inspector.makeBadgeButton(gridVisualBadge, 'Comoving Expansion Grid Metaphor'));
      const expMetrics = container.querySelector('#cos-exp-metrics');
      expMetrics.innerHTML = '';
      expMetrics.append(
        makeMetricCard('Hubble Rate H(z)', `${hub.H_km_s_Mpc.toFixed(1)} km/s/Mpc`, `E(z)=${hub.E.toFixed(3)} · H0=${hub.params.H0_km_s_Mpc}`, 'sr', hubRes),
        makeMetricCard('Scale Factor a', `${hub.a.toFixed(5)}`, `1+z = ${(1 + z).toFixed(3)}x stretch`, 'exact', hubRes),
        makeMetricCard('Recession v_rec (Now)', `${dist.recessionVelocityNow_overC.toFixed(3)} c`, dist.recessionVelocityNow_overC > 1 ? 'v_rec = H0·Dc > c (space expands, not local motion!)' : 'Below Hubble radius c/H0', dist.recessionVelocityNow_overC > 1 ? 'warn' : 'exact', distRes),
        makeMetricCard('Proper Now vs c·t_L', fmtLenGly(dist.comovingDistance_Gly), `Light travel c·t_L = ${fmtLenGly(dist.lightTravelDistance_Gly)}`, 'exact', distRes),
        makeMetricCard('CMB Temp T(z)', hub.Tcmb_K >= 1000 ? `${Math.round(hub.Tcmb_K).toLocaleString('en-US')} K` : `${hub.Tcmb_K.toFixed(2)} K`, `Deceleration q(z) = ${hub.decelerationQ.toFixed(3)}`, hub.isAccelerating ? 'exact' : 'gr', hubRes),
        makeMetricCard('Age at Emission t(z)', fmtAge(dist.ageAtZ_Gyr), `Today t0 = ${fmtAge(dist.presentAge_Gyr)}`, 'gr', distRes),
      );
      renderOmegaBar(hub);
      if (coreKey !== cachedTrajKey || !cachedTraj) {
        cachedTrajKey = coreKey;
        cachedTraj = engine.cosmology.photonFlightTrajectory(z, presetObj, 48);
      }
      visualCallout.className = dist.recessionVelocityNow_overC > 1 ? 'callout warn' : 'callout exact';
      visualCallout.innerHTML = `<strong>Cosmological Recession vs. Local SR:</strong> Hubble velocity <span class="mono">v<sub>rec</sub> = H<sub>0</sub>&middot;D<sub>C</sub> = ${dist.recessionVelocityNow_overC.toFixed(3)}c</span> reflects cumulative expansion between comoving coordinates — galaxies never break <span class="mono">c</span> locally!`;
      renderer.setState({ mode: 'grid', params: presetObj, zTarget: z, progress: simProgress, photonTraj: cachedTraj });
    } else if (activeSub === 'distances') {
      const distBadgeEl = container.querySelector('#cos-dist-badge');
      distBadgeEl.innerHTML = '';
      distBadgeEl.appendChild(inspector.makeBadgeButton(distRes, `FLRW Distances (${presetObj.name})`));
      const redBadgeEl = container.querySelector('#cos-red-badge');
      redBadgeEl.innerHTML = '';
      redBadgeEl.appendChild(inspector.makeBadgeButton(redRes, 'Cosmological vs Doppler vs Gravity Redshift'));
      const distMetrics = container.querySelector('#cos-dist-metrics');
      distMetrics.innerHTML = '';
      distMetrics.append(
        makeMetricCard('Comoving / Proper Now (D_C)', `${dist.comovingDistance_Mpc.toFixed(1)} Mpc`, fmtLenGly(dist.comovingDistance_Gly), 'exact', distRes),
        makeMetricCard('Angular-Diameter (D_A)', `${dist.angularDiameterDistance_Mpc.toFixed(1)} Mpc`, `Proper @ emit: ${(dist.properDistanceAtEmission_Mpc).toFixed(1)} Mpc`, 'sr', distRes),
        makeMetricCard('Luminosity Distance (D_L)', `${dist.luminosityDistance_Mpc.toFixed(1)} Mpc`, `Distance mod μ = ${dist.distanceModulus !== null ? dist.distanceModulus.toFixed(2) : '—'} mag`, 'gr', distRes),
        makeMetricCard('Lookback Time t_L', `${dist.lookbackTime_Gyr.toFixed(4)} Gyr`, `Light-travel dist: ${fmtLenGly(dist.lightTravelDistance_Gly)}`, '', distRes),
        makeMetricCard('Transverse Comoving (D_M)', `${dist.transverseComoving_Mpc.toFixed(1)} Mpc`, `Geometry: ${hub.params.geometry} (Ωk=${hub.params.omegaK.toFixed(4)})`, 'sr', distRes),
        makeMetricCard('Etherington D_L/((1+z)²D_A)', dist.etheringtonRatio.toFixed(6), 'Exact reciprocity invariant = 1', 'exact', distRes),
      );
      container.querySelectorAll('#cos-line-pills [data-cnm]').forEach((btn) => {
        btn.className = `pill-btn ${Math.abs(Number(btn.dataset.cnm) - restWavelength_nm) < 0.2 ? 'active active-exact' : ''}`;
      });
      const redMetrics = container.querySelector('#cos-red-metrics');
      redMetrics.innerHTML = '';
      redMetrics.append(
        makeMetricCard('Observed λ_obs', red.observedWavelength_nm >= 1e6 ? `${(red.observedWavelength_nm / 1e6).toFixed(2)} mm` : red.observedWavelength_nm >= 2000 ? `${(red.observedWavelength_nm / 1000).toFixed(3)} µm` : `${red.observedWavelength_nm.toFixed(1)} nm`, `Stretch (1+z) = ${red.stretchFactor.toFixed(3)}x`, 'exact', redRes),
        makeMetricCard('Photon Energy E/E0', `${(red.photonEnergyRatio * 100).toFixed(3)}%`, 'Energy lost to spacetime expansion', 'gr', redRes),
        makeMetricCard('Naive SR Doppler β', `${red.naiveDopplerBeta.toFixed(5)} c`, `If misattributed to velocity (γ=${red.naiveDopplerGamma.toFixed(2)})`, 'sr', redRes),
        makeMetricCard('Equiv. Gravity r/r_s', red.equivalentGravityROverRs !== null ? `${red.equivalentGravityROverRs.toFixed(4)} r_s` : '∞ (flat)', 'Static well depth for same 1+z', 'warn', redRes),
      );
      const { curves, zMaxCurve } = buildCurveSamples(presetObj, z);
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>Distance Divergence (${escapeHtml(presetObj.name)}):</strong> At <span class="mono">z = ${zLabels(z)}</span>, present proper separation is <strong>${fmtLenGly(dist.comovingDistance_Gly)}</strong> while light only crossed <strong>${fmtLenGly(dist.lightTravelDistance_Gly)}</strong> in lookback time.`;
      renderer.setState({ mode: 'distances', params: presetObj, zTarget: z, curves, zMaxCurve });
    } else if (activeSub === 'horizons') {
      const horBadgeEl = container.querySelector('#cos-hor-badge');
      horBadgeEl.innerHTML = '';
      horBadgeEl.appendChild(inspector.makeBadgeButton(horRes, `FLRW Horizons at z=${zLabels(z)}`));
      const horMetrics = container.querySelector('#cos-hor-metrics');
      horMetrics.innerHTML = '';
      horMetrics.append(
        makeMetricCard('Particle Horizon D_ph', hor.hasFiniteParticleHorizon ? fmtLenGly(hor.properParticleHorizon_Gly) : 'Unbounded (∞)', hor.hasFiniteParticleHorizon ? `Comoving: ${fmtLenGly(hor.comovingParticleHorizon_Gly)}` : 'No particle horizon in empty/de Sitter model', hor.hasFiniteParticleHorizon ? 'exact' : 'warn', horRes),
        makeMetricCard('Event Horizon D_eh', hor.hasFiniteEventHorizon ? fmtLenGly(hor.properEventHorizon_Gly) : 'Unbounded (∞)', hor.hasFiniteEventHorizon ? `Comoving: ${fmtLenGly(hor.comovingEventHorizon_Gly)}` : 'All galaxies eventually visible (no Λ acceleration)', hor.hasFiniteEventHorizon ? 'warn' : 'sr', horRes),
        makeMetricCard('Hubble Sphere R_H', fmtLenGly(hor.hubbleRadius_Gly), 'v_rec = c threshold (NOT a horizon)', 'gr', horRes),
        makeMetricCard('Past Light Cone R_lc', fmtLenGly(dist.angularDiameterDistance_Gly), `Proper emit dist at t=${fmtAge(hor.ageAtZ_Gyr)}`, 'sr', distRes),
      );
      container.querySelector('#cos-hor-callout').innerHTML = hor.hasFiniteEventHorizon
        ? `<strong>Cosmological Event Horizon Active:</strong> Signals emitted today beyond comoving <strong>${fmtLenGly(engine.cosmology.cosmicAgeAndHorizons(0, presetObj).value.comovingEventHorizon_Gly)}</strong> (now <span class="mono">z ≈ 1.8</span> in Planck ΛCDM) can never reach Earth, even though high-<span class="mono">z</span> past light outside <span class="mono">R<sub>H</sub></span> did reach us! <em>(Observable universe ≠ entire universe.)</em>`
        : `<strong>Unbounded Event Horizon:</strong> Without sustained accelerated expansion (<span class="mono">w &lt; −1/3</span>), light from arbitrarily distant galaxies can eventually reach us given infinite future time.`;
      if (pKey !== cachedHistKey || !cachedHorHist) {
        cachedHistKey = pKey;
        cachedHorHist = engine.cosmology.sampleExpansionHistory({ aMin: 0.04, aMax: 1.4, steps: 34, rawParams: presetObj }).value.points;
      }
      visualCallout.className = 'callout gr';
      visualCallout.innerHTML = `<strong>Past Light-Cone Teardrop (${escapeHtml(presetObj.name)}):</strong> Light cone <span class="mono">D<sub>lc</sub>(t)</span> turns around precisely where it crosses the Hubble Sphere <span class="mono">R<sub>H</sub>(t)</span>, while the Particle Horizon encloses all light emitted since <span class="mono">t=0</span>.`;
      renderer.setState({ mode: 'horizons', params: presetObj, zTarget: z, history: cachedHorHist, presentAge_Gyr: hor.presentAge_Gyr });
    } else if (activeSub === 'timeline') {
      if (pKey !== cachedTlKey || !cachedTlHist || !cachedMsList) {
        cachedTlKey = pKey;
        cachedTlHist = engine.cosmology.sampleExpansionHistory({ aMin: 0.04, aMax: 2.0, steps: 34, rawParams: presetObj }).value.points;
        cachedMsList = milestones.map((m) => ({
          hubRes: engine.cosmology.hubbleAtRedshift(m.redshift, presetObj),
          horRes: engine.cosmology.cosmicAgeAndHorizons(m.redshift, presetObj),
        }));
      }
      const ms = milestones[milestoneIdx] ?? milestones[0];
      const msPair = cachedMsList[milestoneIdx] ?? cachedMsList[0];
      if (ms && msPair) {
        tlSlider.value = String(milestoneIdx);
        tlNameEl.textContent = ms.name;
        tlPillsEl.querySelectorAll('button').forEach((b) => {
          b.className = `pill-btn ${Number(b.dataset.midx) === milestoneIdx ? 'active active-gr' : ''}`;
        });
        const msH = msPair.hubRes.value;
        const msHor = msPair.horRes.value;
        const tlBadgeEl = container.querySelector('#cos-tl-badge');
        tlBadgeEl.innerHTML = '';
        tlBadgeEl.appendChild(inspector.makeBadgeButton(msPair.horRes, ms.name));
        const tlMetrics = container.querySelector('#cos-tl-metrics');
        tlMetrics.innerHTML = '';
        tlMetrics.append(
          makeMetricCard('Cosmic Age t', fmtAge(msHor.ageAtZ_Gyr), `Redshift z = ${ms.redshift >= 1000 ? ms.redshift.toExponential(2) : ms.redshift}`, 'exact', msPair.horRes),
          makeMetricCard('Scale Factor a', msH.a < 1e-3 ? msH.a.toExponential(2) : msH.a.toFixed(4), `Classification: ${ms.classification}`, 'sr', msPair.hubRes),
          makeMetricCard('CMB Temp T(z)', msH.Tcmb_K >= 1000 ? `${msH.Tcmb_K.toExponential(2)} K` : `${msH.Tcmb_K.toFixed(2)} K`, `H = ${msH.H_km_s_Mpc >= 1e5 ? msH.H_km_s_Mpc.toExponential(2) : msH.H_km_s_Mpc.toFixed(1)} km/s/Mpc`, 'gr', msPair.hubRes),
          makeMetricCard('Hubble Sphere R_H', msHor.hubbleRadius_Gly < 0.001 ? `${(msHor.hubbleRadius_Gly * 1e6).toExponential(2)} kly` : fmtLenGly(msHor.hubbleRadius_Gly), msHor.hasFiniteParticleHorizon ? `D_ph = ${msHor.properParticleHorizon_Gly < 0.001 ? `${(msHor.properParticleHorizon_Gly * 1e6).toExponential(2)} kly` : fmtLenGly(msHor.properParticleHorizon_Gly)}` : 'D_ph unbounded', '', msPair.horRes),
        );
        container.querySelector('#cos-tl-callout').innerHTML = `<strong>[${escapeHtml(ms.classification.toUpperCase())}]</strong> ${escapeHtml(ms.summary)}<br /><span class="muted-note">Ref: ${escapeHtml(ms.sourceRef)}</span>`;
        tlJumpBtn.disabled = ms.redshift < 0;
        visualCallout.className = 'callout exact';
        visualCallout.innerHTML = `<strong>Expansion Trajectory <span class="mono">a(t)</span>:</strong> Gravity brakes expansion early on (<span class="mono">q &gt; 0</span>) until <span class="mono">&Lambda;</span> drives cosmic acceleration (<span class="mono">q &lt; 0</span>) at late epochs.`;
        renderer.setState({
          mode: 'timeline',
          params: presetObj,
          zTarget: z,
          history: cachedTlHist,
          presentAge_Gyr: hor.presentAge_Gyr,
          milestone: { age_Gyr: msHor.ageAtZ_Gyr, a: 1 / (1 + ms.redshift), shortLabel: ms.name.split(' (')[0] },
        });
      }
    } else if (activeSub === 'compare') {
      const cKey = `${coreKey}|${compareModelBId}`;
      if (cKey !== cachedCmpKey || !cachedCmp) {
        cachedCmp = renderCompareAndBridges(rawSpec, z, hubRes, distRes, horRes, redRes);
        cachedCmpKey = cKey;
      }
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>Dual-Model FLRW Overlay:</strong> Teal curve shows active <strong>${escapeHtml(presetObj.modelName)}</strong> (<span class="mono">H<sub>0</sub>=${presetObj.H0_km_s_Mpc.toFixed(1)}</span>) against dashed amber <strong>${escapeHtml(cachedCmp?.modelB?.params?.modelName ?? 'Reference')}</strong>.`;
      renderer.setState({ mode: 'compare', params: presetObj, zTarget: z, comparison: cachedCmp });
    }
  }

  function zLabels(z) {
    return z >= 100 ? z.toFixed(1) : z.toFixed(2);
  }

  function switchSub(sub) {
    if (!COSMOS_SUBTABS.includes(sub)) return;
    activeSub = sub;
    if (sub !== 'expansion' && animating) stopGridAnim();
    container.querySelectorAll('[data-csub]').forEach((b) => b.classList.toggle('active', b.dataset.csub === sub));
    expPanel.style.display = sub === 'expansion' ? 'flex' : 'none';
    distPanel.style.display = sub === 'distances' ? 'flex' : 'none';
    horPanel.style.display = sub === 'horizons' ? 'flex' : 'none';
    tlPanel.style.display = sub === 'timeline' ? 'flex' : 'none';
    cmpPanel.style.display = sub === 'compare' ? 'flex' : 'none';
    update();
  }

  function showHandoffBanner(norm) {
    if (!handoffBanner || !norm) return;
    bannerTitle.textContent = norm.contextLabel || `From ${norm.sourceWorkspace}`;
    bannerBody.textContent = norm.caveatNote || '';
    handoffBanner.style.display = 'flex';
  }

  function applyCosmosIntent(rawIntent) {
    let norm;
    try {
      norm = normalizeCosmosHandoff(rawIntent);
    } catch {
      return;
    }
    if (!norm || norm.seq === lastIntentSeq) return;
    lastIntentSeq = norm.seq;
    showHandoffBanner(norm);
    const patch = {};
    if (norm.modelId && engine.cosmology.getPreset(norm.modelId)) {
      patch.cosmoModelId = norm.modelId;
      patch.cosmoCustomParams = null;
    }
    if (Number.isFinite(norm.redshift)) patch.cosmoRedshift = Math.max(0, norm.redshift);
    if (Object.keys(patch).length > 0) engine.bus.publish(patch);
    switchSub(norm.targetSub);
  }

  container.querySelector('#cos-banner-dismiss')?.addEventListener('click', () => {
    if (handoffBanner) handoffBanner.style.display = 'none';
  });
  container.querySelector('#cos-z-zero-pill')?.addEventListener('click', () => {
    engine.bus.publish({ cosmoRedshift: 0 });
  });
  zExtChk?.addEventListener('change', () => {
    extendedZ = zExtChk.checked;
    zSlider.value = String(zToSlider(Math.max(0, Number(engine.bus.getSnapshot().cosmoRedshift ?? 1.0))));
  });

  container.querySelectorAll('[data-csub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.csub));
  });

  presetSel.addEventListener('change', () => {
    if (presetSel.value === 'custom-flrw') {
      publishCustomParams();
    } else {
      engine.bus.publish({ cosmoModelId: presetSel.value, cosmoCustomParams: null });
    }
  });

  function publishCustomParams() {
    engine.bus.publish({
      cosmoModelId: 'custom-flrw',
      cosmoCustomParams: {
        H0_km_s_Mpc: Number(custH0.value),
        omegaM: Number(custOm.value) / 100,
        omegaLambda: Number(custOl.value) / 100,
        w0: Number(custW0.value) / 100,
        enforceFlatness: custFlat.checked,
        includeRadiation: custRad.checked,
      },
    });
  }

  [custH0, custOm, custOl, custW0].forEach((inp) => inp.addEventListener('input', publishCustomParams));
  [custFlat, custRad].forEach((inp) => inp.addEventListener('change', publishCustomParams));
  container.querySelector('#cos-cust-reset').addEventListener('click', () => {
    engine.bus.publish({ cosmoModelId: 'planck-2018', cosmoCustomParams: null });
  });
  cmpPresetSel.addEventListener('change', () => {
    compareModelBId = cmpPresetSel.value;
    update();
  });

  zSlider.addEventListener('input', () => {
    engine.bus.publish({ cosmoRedshift: sliderToZ(Number(zSlider.value)) });
  });

  function setProgressFast(p) {
    simProgress = Math.max(0, Math.min(1, p));
    progSlider.value = String(Math.round(simProgress * 100));
    const aEmit = cachedCore?.hubRes?.value?.a ?? 0.5;
    progLbl.textContent = `${Math.round(simProgress * 100)}% (${simProgress >= 0.99 ? 'Today a=1' : `a=${(aEmit + (1 - aEmit) * simProgress).toFixed(3)}`})`;
    renderer.setState({ progress: simProgress, photonTraj: cachedTraj });
  }

  progSlider.addEventListener('input', () => {
    stopGridAnim();
    setProgressFast(Number(progSlider.value) / 100);
  });

  playBtn.addEventListener('click', () => {
    if (animating) {
      stopGridAnim();
      return;
    }
    if (prefersReducedMotion()) {
      setProgressFast(simProgress >= 0.99 ? 0 : 1.0);
      toast?.('Reduced motion active: jumped to endpoint.');
      return;
    }
    animating = true;
    playBtn.textContent = 'Pause';
    const ok = renderer.startAnim(
      (p) => {
        animFrames += 1;
        setProgressFast(p);
      },
      () => {
        stopGridAnim();
        setProgressFast(1.0);
      },
      5500,
    );
    if (!ok) {
      stopGridAnim();
      setProgressFast(1.0);
    }
  });

  container.querySelectorAll('#cos-line-pills [data-cnm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      restWavelength_nm = Number(btn.dataset.cnm);
      update();
    });
  });

  tlSlider.addEventListener('input', () => {
    milestoneIdx = Number(tlSlider.value);
    update();
  });

  tlJumpBtn.addEventListener('click', () => {
    const ms = milestones[milestoneIdx];
    if (ms && ms.redshift >= 0) {
      engine.bus.publish({ cosmoRedshift: ms.redshift });
      switchSub('horizons');
    }
  });

  container.querySelector('#cos-export-card').addEventListener('click', async () => {
    try {
      const snap = engine.bus.getSnapshot();
      const presetObj = engine.cosmology.normalizeCosmologyParams(resolveActiveSpec(snap));
      const z = Math.max(0, Number(snap.cosmoRedshift ?? 1.0));
      const d = engine.cosmology.cosmologicalDistances(z, presetObj).value;
      const h = engine.cosmology.hubbleAtRedshift(z, presetObj).value;
      const hor = engine.cosmology.cosmicAgeAndHorizons(z, presetObj).value;
      const ms = milestones[milestoneIdx] ?? milestones[0];
      const spec = buildCosmosCardSpec({
        activeSub,
        presetObj,
        z,
        hub: h,
        dist: d,
        hor,
        milestone: ms,
        msHub: activeSub === 'timeline' && ms ? engine.cosmology.hubbleAtRedshift(ms.redshift, presetObj).value : null,
        msHor: activeSub === 'timeline' && ms ? engine.cosmology.cosmicAgeAndHorizons(ms.redshift, presetObj).value : null,
        cmp: activeSub === 'compare' ? cachedCmp : null,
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

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) stopGridAnim();
  };
  const onPageHide = () => stopGridAnim();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);

  const unsubBus = engine.bus.subscribe((snap, patch) => {
    if ('cosmosIntent' in patch && snap.cosmosIntent) {
      applyCosmosIntent(snap.cosmosIntent);
      return;
    }
    if ('cosmoModelId' in patch || 'cosmoRedshift' in patch || 'cosmoCustomParams' in patch) {
      update();
    }
  });

  const bootSnap = engine.bus.getSnapshot();
  if (bootSnap.cosmosIntent) applyCosmosIntent(bootSnap.cosmosIntent);
  else update();

  return {
    onShow() {
      renderer.resize();
      update();
    },
    onHide() {
      stopGridAnim();
    },
    destroy() {
      stopGridAnim();
      unsubBus();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      renderer.destroy();
    },
    getEvalStats() {
      return { coreEvals, animFrames };
    },
  };
}
