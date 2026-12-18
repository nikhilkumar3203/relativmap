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

const Z_SLIDER_MAX = 20;

export function mountCosmosView(container, { engine, inspector, toast, exportDialog }) {
  const presets = engine.cosmology.presets;
  const targets = engine.cosmology.referenceObjects;
  const milestones = engine.cosmology.milestones;

  container.innerHTML = `
    <ul class="guide-points">
      <li><strong>Choose a Cosmos tool:</strong> <em>Expansion</em> (comoving grid), <em>Distances</em> (6 FLRW measures &amp; redshift contrast), <em>Horizons</em> (Particle vs Event vs Hubble sphere), or <em>Timeline</em> (cosmic epochs from BBN to future).</li>
    </ul>
    <div class="subtab-row" role="tablist" aria-label="Cosmos Lab modules">
      <button type="button" class="subtab-btn active" data-csub="expansion">Expansion</button>
      <button type="button" class="subtab-btn" data-csub="distances">Distances</button>
      <button type="button" class="subtab-btn" data-csub="horizons">Horizons</button>
      <button type="button" class="subtab-btn" data-csub="timeline">Timeline</button>
    </div>

    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Expansion View:</strong> press <em>&#9654; Animate</em> or scrub progress to watch comoving grid cells stretch from <span class="mono">a<sub>emit</sub></span> to <span class="mono">1</span> as a photon crosses — proving why <span class="mono">D<sub>now</sub> &gt; c&middot;t<sub>lookback</sub></span>.</li>
        </ul>
        <div class="canvas-stage spacetime-stage">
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
  const targetPillsEl = container.querySelector('#cos-target-pills');
  const progSlider = container.querySelector('#cos-prog');
  const progLbl = container.querySelector('#cos-prog-lbl');
  const playBtn = container.querySelector('#cos-play-btn');
  const expPanel = container.querySelector('#cos-panel-expansion');
  const distPanel = container.querySelector('#cos-panel-distances');
  const horPanel = container.querySelector('#cos-panel-horizons');
  const tlPanel = container.querySelector('#cos-panel-timeline');
  const tlSlider = container.querySelector('#cos-tl-slider');
  const tlNameEl = container.querySelector('#cos-tl-name');
  const tlPillsEl = container.querySelector('#cos-tl-pills');
  const tlJumpBtn = container.querySelector('#cos-tl-jump');
  const visualCallout = container.querySelector('#cos-visual-callout');

  let activeSub = 'expansion'; // 'expansion' | 'distances' | 'horizons' | 'timeline'
  let simProgress = 1.0;
  let restWavelength_nm = 121.6;
  let animating = false;
  let milestoneIdx = Math.max(0, milestones.findIndex((m) => m.id === 'recombination'));

  const sliderToZ = (s) => Z_SLIDER_MAX * Math.pow(s / 1000, 2.5);
  const zToSlider = (z) => Math.round(1000 * Math.pow(Math.max(0, Math.min(Z_SLIDER_MAX, z)) / Z_SLIDER_MAX, 1 / 2.5));

  presetSel.innerHTML = presets
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
    .join('');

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
    return { curves: pts, zMaxCurve };
  }

  function update() {
    const snap = engine.bus.getSnapshot();
    const modelId = snap.cosmoModelId || 'planck-2018';
    const presetObj = engine.cosmology.getPreset(modelId) ?? presets[0];
    const z = Math.max(0, Number(snap.cosmoRedshift ?? 1.0));

    presetSel.value = presetObj.id;
    zLbl.textContent = z >= 100 ? z.toFixed(2) : z >= 10 ? z.toFixed(2) : z.toFixed(3);
    zSlider.value = String(zToSlider(z));

    targetPillsEl.querySelectorAll('button').forEach((btn) => {
      const tz = Number(btn.dataset.tz);
      btn.className = `pill-btn ${Math.abs(tz - z) / Math.max(0.01, tz) < 0.01 ? 'active active-exact' : ''}`;
    });

    const hubRes = engine.cosmology.hubbleAtRedshift(z, presetObj);
    const distRes = engine.cosmology.cosmologicalDistances(z, presetObj);
    const horRes = engine.cosmology.cosmicAgeAndHorizons(z, presetObj);
    const redRes = engine.cosmology.redshiftComparisons(z, { restWavelength_nm, rawParams: presetObj });
    const hub = hubRes.value;
    const dist = distRes.value;
    const hor = horRes.value;
    const red = redRes.value;

    const mainBadge = container.querySelector('#cos-main-badge');
    mainBadge.innerHTML = '';
    mainBadge.appendChild(inspector.makeBadgeButton(hubRes, `Friedmann Model: ${presetObj.name}`));

    // Visual badge for comoving grid metaphor
    const gridVisualBadge = engine.accuracy.createScienceResult({
      value: dist.comovingDistance_Gly,
      unit: 'Gly',
      tier: engine.accuracy.ACCURACY_TIERS.EDUCATIONAL_VISUAL,
      model: 'cosmo-comoving-grid-visual',
      validRange: `0 <= z <= 1200 visual scale factor progression (${presetObj.name})`,
      approximationNote: '2D comoving lattice visually scales cosmic Gly onto screen pixels; quantitative distances come from FLRW numerical quadrature.',
      sourceRef: presetObj.sourceRef,
      representation: engine.accuracy.REPRESENTATIONS.GEOMETRIC,
      exaggerationFactor: 1,
    });
    const gridBadgeEl = container.querySelector('#cos-grid-badge');
    gridBadgeEl.innerHTML = '';
    gridBadgeEl.appendChild(inspector.makeBadgeButton(gridVisualBadge, 'Comoving Expansion Grid Metaphor'));

    const distBadgeEl = container.querySelector('#cos-dist-badge');
    distBadgeEl.innerHTML = '';
    distBadgeEl.appendChild(inspector.makeBadgeButton(distRes, `FLRW Distances (${presetObj.name})`));

    const redBadgeEl = container.querySelector('#cos-red-badge');
    redBadgeEl.innerHTML = '';
    redBadgeEl.appendChild(inspector.makeBadgeButton(redRes, 'Cosmological vs Doppler vs Gravity Redshift'));

    progLbl.textContent = `${Math.round(simProgress * 100)}% (${simProgress >= 0.99 ? 'Today a=1' : `a=${(hub.a + (1 - hub.a) * simProgress).toFixed(3)}`})`;
    progSlider.value = String(Math.round(simProgress * 100));

    // Sub-tab 1 metrics: Expansion & Grid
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

    // Sub-tab 2 metrics: Distances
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

    // Sub-tab 2 metrics: Redshift comparator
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

    // Sub-tab 3: Horizons & Cone
    const horBadgeEl = container.querySelector('#cos-hor-badge');
    horBadgeEl.innerHTML = '';
    horBadgeEl.appendChild(inspector.makeBadgeButton(horRes, `FLRW Horizons at z=${zLabels(z)}`));
    const horMetrics = container.querySelector('#cos-hor-metrics');
    horMetrics.innerHTML = '';
    horMetrics.append(
      makeMetricCard(
        'Particle Horizon D_ph',
        hor.hasFiniteParticleHorizon ? fmtLenGly(hor.properParticleHorizon_Gly) : 'Unbounded (∞)',
        hor.hasFiniteParticleHorizon ? `Comoving: ${fmtLenGly(hor.comovingParticleHorizon_Gly)}` : 'No particle horizon in empty/de Sitter model',
        hor.hasFiniteParticleHorizon ? 'exact' : 'warn',
        horRes,
      ),
      makeMetricCard(
        'Event Horizon D_eh',
        hor.hasFiniteEventHorizon ? fmtLenGly(hor.properEventHorizon_Gly) : 'Unbounded (∞)',
        hor.hasFiniteEventHorizon ? `Comoving: ${fmtLenGly(hor.comovingEventHorizon_Gly)}` : 'All galaxies eventually visible (no Λ acceleration)',
        hor.hasFiniteEventHorizon ? 'warn' : 'sr',
        horRes,
      ),
      makeMetricCard('Hubble Sphere R_H', fmtLenGly(hor.hubbleRadius_Gly), 'v_rec = c threshold (NOT a horizon)', 'gr', horRes),
      makeMetricCard('Past Light Cone R_lc', fmtLenGly(dist.angularDiameterDistance_Gly), `Proper emit dist at t=${fmtAge(hor.ageAtZ_Gyr)}`, 'sr', distRes),
    );
    container.querySelector('#cos-hor-callout').innerHTML = hor.hasFiniteEventHorizon
      ? `<strong>Cosmological Event Horizon Active:</strong> Signals emitted today beyond comoving <strong>${fmtLenGly(engine.cosmology.cosmicAgeAndHorizons(0, presetObj).value.comovingEventHorizon_Gly)}</strong> (now <span class="mono">z ≈ 1.8</span> in Planck ΛCDM) can never reach Earth, even though high-<span class="mono">z</span> past light outside <span class="mono">R<sub>H</sub></span> did reach us!`
      : `<strong>Unbounded Event Horizon:</strong> Without sustained accelerated expansion (<span class="mono">w &lt; −1/3</span>), light from arbitrarily distant galaxies can eventually reach us given infinite future time.`;

    // Sub-tab 4: Timeline
    const ms = milestones[milestoneIdx] ?? milestones[0];
    if (ms) {
      tlSlider.value = String(milestoneIdx);
      tlNameEl.textContent = ms.name;
      tlPillsEl.querySelectorAll('button').forEach((b) => {
        b.className = `pill-btn ${Number(b.dataset.midx) === milestoneIdx ? 'active active-gr' : ''}`;
      });
      const msHubRes = engine.cosmology.hubbleAtRedshift(ms.redshift, presetObj);
      const msHorRes = engine.cosmology.cosmicAgeAndHorizons(ms.redshift, presetObj);
      const msH = msHubRes.value;
      const msHor = msHorRes.value;
      const tlBadgeEl = container.querySelector('#cos-tl-badge');
      tlBadgeEl.innerHTML = '';
      tlBadgeEl.appendChild(inspector.makeBadgeButton(msHorRes, ms.name));
      const tlMetrics = container.querySelector('#cos-tl-metrics');
      tlMetrics.innerHTML = '';
      tlMetrics.append(
        makeMetricCard('Cosmic Age t', fmtAge(msHor.ageAtZ_Gyr), `Redshift z = ${ms.redshift >= 1000 ? ms.redshift.toExponential(2) : ms.redshift}`, 'exact', msHorRes),
        makeMetricCard('Scale Factor a', msH.a < 1e-3 ? msH.a.toExponential(2) : msH.a.toFixed(4), `Classification: ${ms.classification}`, 'sr', msHubRes),
        makeMetricCard('CMB Temp T(z)', msH.Tcmb_K >= 1000 ? `${msH.Tcmb_K.toExponential(2)} K` : `${msH.Tcmb_K.toFixed(2)} K`, `H = ${msH.H_km_s_Mpc >= 1e5 ? msH.H_km_s_Mpc.toExponential(2) : msH.H_km_s_Mpc.toFixed(1)} km/s/Mpc`, 'gr', msHubRes),
        makeMetricCard('Hubble Sphere R_H', msHor.hubbleRadius_Gly < 0.001 ? `${(msHor.hubbleRadius_Gly * 1e6).toExponential(2)} kly` : fmtLenGly(msHor.hubbleRadius_Gly), msHor.hasFiniteParticleHorizon ? `D_ph = ${msHor.properParticleHorizon_Gly < 0.001 ? `${(msHor.properParticleHorizon_Gly * 1e6).toExponential(2)} kly` : fmtLenGly(msHor.properParticleHorizon_Gly)}` : 'D_ph unbounded', '', msHorRes),
      );
      container.querySelector('#cos-tl-callout').innerHTML = `<strong>[${escapeHtml(ms.classification.toUpperCase())}]</strong> ${escapeHtml(ms.summary)}<br /><span class="muted-note">Ref: ${escapeHtml(ms.sourceRef)}</span>`;
      tlJumpBtn.disabled = ms.redshift < 0;
    }

    if (activeSub === 'distances') {
      const { curves, zMaxCurve } = buildCurveSamples(presetObj, z);
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>Distance Divergence (${escapeHtml(presetObj.name)}):</strong> At <span class="mono">z = ${zLabels(z)}</span>, present proper separation is <strong>${fmtLenGly(dist.comovingDistance_Gly)}</strong> while light only crossed <strong>${fmtLenGly(dist.lightTravelDistance_Gly)}</strong> in lookback time.`;
      renderer.setState({ mode: 'distances', params: presetObj, zTarget: z, curves, zMaxCurve });
    } else if (activeSub === 'horizons') {
      const histRes = engine.cosmology.sampleExpansionHistory({ aMin: 0.04, aMax: 1.4, steps: 34, rawParams: presetObj });
      visualCallout.className = 'callout gr';
      visualCallout.innerHTML = `<strong>Past Light-Cone Teardrop (${escapeHtml(presetObj.name)}):</strong> Light cone <span class="mono">D<sub>lc</sub>(t)</span> turns around precisely where it crosses the Hubble Sphere <span class="mono">R<sub>H</sub>(t)</span>, while the Particle Horizon encloses all light emitted since <span class="mono">t=0</span>.`;
      renderer.setState({
        mode: 'horizons',
        params: presetObj,
        zTarget: z,
        history: histRes.value.points,
        presentAge_Gyr: hor.presentAge_Gyr,
      });
    } else if (activeSub === 'timeline') {
      const histRes = engine.cosmology.sampleExpansionHistory({ aMin: 0.04, aMax: 2.0, steps: 34, rawParams: presetObj });
      const activeMs = milestones[milestoneIdx] ?? milestones[0];
      const msAge = activeMs ? engine.cosmology.cosmicAgeAndHorizons(activeMs.redshift, presetObj).value.ageAtZ_Gyr : 0;
      const msA = activeMs ? 1 / (1 + activeMs.redshift) : 1;
      visualCallout.className = 'callout exact';
      visualCallout.innerHTML = `<strong>Expansion Trajectory <span class="mono">a(t)</span>:</strong> Gravity brakes expansion early on (<span class="mono">q &gt; 0</span>) until <span class="mono">&Lambda;</span> drives cosmic acceleration (<span class="mono">q &lt; 0</span>) at late epochs.`;
      renderer.setState({
        mode: 'timeline',
        params: presetObj,
        zTarget: z,
        history: histRes.value.points,
        presentAge_Gyr: hor.presentAge_Gyr,
        milestone: activeMs ? { age_Gyr: msAge, a: msA, shortLabel: activeMs.name.split(' (')[0] } : null,
      });
    } else {
      visualCallout.className = dist.recessionVelocityNow_overC > 1 ? 'callout warn' : 'callout exact';
      visualCallout.innerHTML = `<strong>Cosmological Recession vs. Local SR:</strong> Hubble velocity <span class="mono">v<sub>rec</sub> = H<sub>0</sub>&middot;D<sub>C</sub> = ${dist.recessionVelocityNow_overC.toFixed(3)}c</span> reflects cumulative expansion between comoving coordinates — galaxies never break <span class="mono">c</span> locally!`;
      renderer.setState({ mode: 'grid', params: presetObj, zTarget: z, progress: simProgress });
    }
  }

  function zLabels(z) {
    return z >= 100 ? z.toFixed(1) : z.toFixed(2);
  }

  function switchSub(sub) {
    activeSub = sub;
    if (sub !== 'expansion' && animating) {
      renderer.stopAnim();
      animating = false;
      playBtn.innerHTML = '&#9654; Animate';
    }
    container.querySelectorAll('[data-csub]').forEach((b) => b.classList.toggle('active', b.dataset.csub === sub));
    expPanel.style.display = sub === 'expansion' ? 'flex' : 'none';
    distPanel.style.display = sub === 'distances' ? 'flex' : 'none';
    horPanel.style.display = sub === 'horizons' ? 'flex' : 'none';
    tlPanel.style.display = sub === 'timeline' ? 'flex' : 'none';
    update();
  }

  container.querySelectorAll('[data-csub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.csub));
  });

  presetSel.addEventListener('change', () => {
    engine.bus.publish({ cosmoModelId: presetSel.value });
  });

  zSlider.addEventListener('input', () => {
    engine.bus.publish({ cosmoRedshift: sliderToZ(Number(zSlider.value)) });
  });

  progSlider.addEventListener('input', () => {
    renderer.stopAnim();
    animating = false;
    playBtn.innerHTML = '&#9654; Animate';
    simProgress = Number(progSlider.value) / 100;
    update();
  });

  playBtn.addEventListener('click', () => {
    if (animating) {
      renderer.stopAnim();
      animating = false;
      playBtn.innerHTML = '&#9654; Animate';
      return;
    }
    animating = true;
    playBtn.textContent = 'Pause';
    const ok = renderer.startAnim(
      (p) => {
        simProgress = p;
        update();
      },
      () => {
        animating = false;
        playBtn.innerHTML = '&#9654; Animate';
        simProgress = 1.0;
        update();
      },
      5500,
    );
    if (!ok) {
      animating = false;
      playBtn.innerHTML = '&#9654; Animate';
      simProgress = 1.0;
      update();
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
      const presetObj = engine.cosmology.getPreset(snap.cosmoModelId) ?? presets[0];
      const z = Math.max(0, Number(snap.cosmoRedshift ?? 1.0));
      const d = engine.cosmology.cosmologicalDistances(z, presetObj).value;
      const h = engine.cosmology.hubbleAtRedshift(z, presetObj).value;
      const info = await exportVerticalCardPng({
        title: `Expanding Universe (z = ${zLabels(z)})`,
        subtitle: `${presetObj.name} · H0 = ${h.params.H0_km_s_Mpc} km/s/Mpc`,
        tierLabel: 'NUMERICAL',
        tierColor: '#38BDF8',
        rows: [
          { label: 'Proper Distance Today', value: fmtLenGly(d.comovingDistance_Gly), color: '#2DD4BF' },
          { label: 'Lookback / Light Time', value: `${d.lookbackTime_Gyr.toFixed(3)} Gyr`, color: '#E6EDF5' },
          { label: 'Luminosity Distance D_L', value: `${d.luminosityDistance_Mpc.toFixed(0)} Mpc`, color: '#F59E0B' },
          { label: 'Recession Rate v_rec', value: `${d.recessionVelocityNow_overC.toFixed(3)} c`, color: d.recessionVelocityNow_overC > 1 ? '#F43F5E' : '#38BDF8' },
        ],
        footerNote: `Scale factor a=${h.a.toFixed(4)} (${(1 + z).toFixed(2)}x wavelength stretch). D_now exceeds c*t_L because space expands during photon transit.`,
        sourceText: `RelativMap · ${presetObj.sourceRef}`,
        filename: `relativmap-cosmos-z${z.toFixed(2)}.png`,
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
    if ('cosmoModelId' in patch || 'cosmoRedshift' in patch) {
      update();
    }
  });

  update();

  return {
    onShow() {
      renderer.resize();
      update();
    },
    onHide() {
      renderer.stopAnim();
      animating = false;
      playBtn.innerHTML = '&#9654; Animate';
    },
  };
}
