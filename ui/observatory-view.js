/**
 * Workspace 6: Observatory (Astrophysics, Real Catalogs & Observations).
 * Stage Obs-2 Foundation:
 *  - Stars & HR Diagram: 26 Gaia/HIP2/IAU stars, interactive HR diagram distinguishing
 *    catalog measurements vs theoretical ZAMS/post-MS tracks, Stefan-Boltzmann L,
 *    surface gravity log g, distance modulus m-M, age caveats, and star comparison.
 *  - Evolution Sim: Mass-dependent qualitative lifecycle branching (0.04..50 M_sun)
 *    with explicit L5 EDUCATIONAL_VISUAL labels.
 */

import { createObservatoryRenderer } from '../render/observatory-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';

export function mountObservatoryView(container, { engine, inspector, toast, exportDialog }) {
  const stars = engine.astrophysics.stars;
  const exoplanets = engine.astrophysics.exoplanets;
  const galaxies = engine.astrophysics.galaxies;

  container.innerHTML = `
    <ul class="guide-points">
      <li><strong>Choose an Observatory lab:</strong> <em>Stars &amp; HR</em> (real catalog stars &amp; HR diagram), <em>Evolution Sim</em> (mass-dependent lifecycles), <em>Exoplanets</em> (NASA Exoplanet Archive systems), or <em>Galaxies &amp; Obs</em> (galaxies, FLRW distances &amp; telescope diffraction simulator).</li>
    </ul>
    <div class="subtab-row wrap-5" role="tablist" aria-label="Observatory modules">
      <button type="button" class="subtab-btn active" data-osub="stars">Stars &amp; HR</button>
      <button type="button" class="subtab-btn" data-osub="evolution">Evolution Sim</button>
      <button type="button" class="subtab-btn" data-osub="exoplanets">Exoplanets</button>
      <button type="button" class="subtab-btn" data-osub="galaxies">Galaxies &amp; Obs</button>
    </div>

    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Hertzsprung&ndash;Russell Axes:</strong> hotter stars sit on the <strong>left</strong> (O/B blue) and cooler stars on the <strong>right</strong> (K/M red); brighter stars sit near the <strong>top</strong>. Dashed tracks show theoretical models separately from solid observed/catalog points.</li>
        </ul>
        <div class="canvas-stage spacetime-stage">
          <canvas id="obs-canvas" aria-label="Interactive Hertzsprung-Russell diagram and stellar evolution trajectory"></canvas>
        </div>
        <div class="callout" id="obs-visual-callout" style="margin-top:8px;"></div>
      </div>

      <div class="list-stack">
        <div id="obs-panel-stars" class="list-stack">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Stellar Observatory &amp; Comparison</h2>
              <span id="obs-star-qbadge" class="badge-btn" style="pointer-events:none;"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Filter &amp; Select Stars:</strong> filter by luminosity class, inspect Star A telemetry + Stefan&ndash;Boltzmann luminosity, and pick Star B to compare ratios side by side.</li>
              <li><strong>Provenance check:</strong> parallax distances and V magnitudes come from Gaia DR3 / Hipparcos catalogs, whereas ages and supergiant radii rely on stellar-evolution models.</li>
            </ul>
            <div class="pill-row" id="obs-star-filters" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-sfilt="all">All Stars</button>
              <button type="button" class="pill-btn" data-sfilt="ms">Main Seq.</button>
              <button type="button" class="pill-btn" data-sfilt="giant">Giants</button>
              <button type="button" class="pill-btn" data-sfilt="supergiant">Supergiants</button>
              <button type="button" class="pill-btn" data-sfilt="wd">White Dwarfs</button>
            </div>
            <div class="field-grid">
              <div class="field">
                <label for="obs-star-a">Primary Star (A)</label>
                <select id="obs-star-a"></select>
              </div>
              <div class="field">
                <label for="obs-star-b">Compare Star (B)</label>
                <select id="obs-star-b"></select>
              </div>
            </div>
            <div class="pill-row" style="margin-top:8px;">
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">
                <input id="obs-hr-tracks" type="checkbox" checked />
                <span>Overlay Theoretical ZAMS &amp; 1 M<sub>&#9737;</sub> Track</span>
              </label>
              <span id="obs-star-badge"></span>
            </div>
            <div class="metric-grid" id="obs-star-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="obs-star-note" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-primary" id="obs-export-star">Export 1080&times;1920 Star Card</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Star A vs. Star B Physical Comparison</h2>
              <span id="obs-cmp-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Why hot or massive stars burn out fast:</strong> Main-Sequence luminosity rises steeply (<span class="mono">L &propto; M<sup>3.5</sup></span>) so a 10 M<sub>&#9737;</sub> star burns hydrogen thousands of times faster than the Sun (<span class="mono">t<sub>MS</sub> &propto; M/L</span>).</li>
            </ul>
            <div class="metric-grid" id="obs-star-cmp-metrics"></div>
          </div>
        </div>

        <div id="obs-panel-evolution" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Stellar Evolution Pathway Simulator</h2>
              <span id="obs-evo-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Choose Initial Mass (<span class="mono">0.04&ndash;50 M<sub>&#9737;</sub></span>):</strong> stars below <span class="mono">0.08 M<sub>&#9737;</sub></span> become Brown Dwarfs; Sun-like stars form Planetary Nebulae + White Dwarfs; stars above <span class="mono">8&ndash;20 M<sub>&#9737;</sub></span> trigger Core-Collapse Supernovae into Neutron Stars or Black Holes.</li>
              <li><strong>Simplified Educational Model:</strong> ignores binary mass transfer and winds; real supernova/BH boundaries are non-monotonic.</li>
            </ul>
            <div class="field">
              <label for="obs-evo-mass">Initial Stellar Mass: <span id="obs-evo-mass-lbl" class="mono" style="color:var(--color-exact);">1.00 M<sub>&#9737;</sub></span></label>
              <input id="obs-evo-mass" type="range" min="0" max="1000" step="5" value="447" />
            </div>
            <div class="pill-row" id="obs-evo-mass-pills" style="margin-top:8px;">
              <button type="button" class="pill-btn" data-emass="0.05">0.05 M☉ (BD)</button>
              <button type="button" class="pill-btn" data-emass="0.2">0.20 M☉ (RD)</button>
              <button type="button" class="pill-btn active active-exact" data-emass="1.0">1.0 M☉ (Sun)</button>
              <button type="button" class="pill-btn" data-emass="5.0">5.0 M☉ (AGB)</button>
              <button type="button" class="pill-btn" data-emass="12.0">12 M☉ (SN→NS)</button>
              <button type="button" class="pill-btn" data-emass="35.0">35 M☉ (→BH)</button>
            </div>
            <div class="pill-row" id="obs-evo-stage-pills" style="margin-top:8px;"></div>
            <div class="metric-grid" id="obs-evo-metrics" style="margin-top:10px;"></div>
            <div class="callout warn" id="obs-evo-callout" style="margin-top:10px;"></div>
          </div>
        </div>

        <div id="obs-panel-exoplanets" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Exoplanet Explorer &amp; System Orbits</h2>
              <span id="obs-exo-qbadge" class="badge-btn" style="pointer-events:none;"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Search &amp; Filter:</strong> filter by planet radius, orbital period, discovery method, or search by planet/host star name (e.g., <span class="mono">TRAPPIST-1</span>, <span class="mono">Kepler-186</span>, <span class="mono">51 Peg</span>).</li>
              <li><strong>Measured vs. Unmeasured:</strong> radial-velocity worlds only constrain <span class="mono">M sin i</span> (minimum mass, no radius); transit worlds without RV/TTV lack measured mass.</li>
            </ul>
            <div class="field-grid">
              <div class="field">
                <label for="obs-exo-search">Search Planet or Host Star</label>
                <input id="obs-exo-search" type="text" placeholder="e.g. TRAPPIST, Kepler, Proxima..." autocomplete="off" />
              </div>
              <div class="field">
                <label for="obs-exo-method">Discovery Method</label>
                <select id="obs-exo-method">
                  <option value="all">All Methods</option>
                  <option value="Transit">Transit</option>
                  <option value="Radial Velocity">Radial Velocity</option>
                  <option value="Pulsar Timing">Pulsar Timing</option>
                </select>
              </div>
            </div>
            <div class="pill-row" id="obs-exo-size-pills" style="margin-top:8px;">
              <button type="button" class="pill-btn active active-exact" data-esize="all">All Sizes</button>
              <button type="button" class="pill-btn" data-esize="earth">Rocky (&le;1.5 R&#8853;)</button>
              <button type="button" class="pill-btn" data-esize="super">Super-Earth/Mini-Nep</button>
              <button type="button" class="pill-btn" data-esize="giant">Giant (&gt;4 R&#8853; / &gt;50 M&#8853;)</button>
              <button type="button" class="pill-btn" data-esize="short">Hot (&lt;10 d Period)</button>
            </div>
            <div class="field-grid" style="margin-top:8px;">
              <div class="field">
                <label for="obs-exo-a">Selected Planet (A)</label>
                <select id="obs-exo-a"></select>
              </div>
              <div class="field">
                <label for="obs-exo-b">Compare Planet (B)</label>
                <select id="obs-exo-b"></select>
              </div>
            </div>
            <div class="pill-row" id="obs-exo-sys-pills" style="margin-top:8px;"></div>
            <div class="field" style="margin-top:8px;">
              <label for="obs-exo-albedo">Assumed Bond Albedo A<sub>B</sub>: <span id="obs-exo-albedo-lbl" class="mono">0.30</span></label>
              <input id="obs-exo-albedo" type="range" min="0" max="85" step="5" value="30" />
            </div>
            <span id="obs-exo-badge" style="display:inline-block;margin-top:6px;"></span>
            <div class="metric-grid" id="obs-exo-metrics" style="margin-top:10px;"></div>
            <div class="callout warn" id="obs-exo-habitability-callout" style="margin-top:10px;"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Planet A vs. Planet B Comparison</h2>
            </div>
            <ul class="guide-points">
              <li><strong>Compare two exoplanets side by side:</strong> contrast orbital periods, distances from their hosts, equilibrium temperatures, and stellar irradiation (<span class="mono">S / S<sub>&#8853;</sub></span>).</li>
            </ul>
            <div class="metric-grid" id="obs-exo-cmp-metrics"></div>
          </div>
        </div>

        <div id="obs-panel-galaxies" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Galaxy Exploration Laboratory</h2>
              <span id="obs-gal-qbadge" class="badge-btn" style="pointer-events:none;"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Explore Galaxies &amp; Quasars:</strong> filter by Hubble morphology (Spiral, Elliptical, Lenticular, Irregular, Dwarf, Quasar), inspect coordinates (<span class="mono">RA/Dec</span>), and contrast physical diameter (<span class="mono">kpc</span>) vs. angular size.</li>
              <li><strong>Redshift &amp; Distance Duality:</strong> Local Group galaxies like Andromeda (<span class="mono">z = &minus;0.0010</span>) are blueshifted by gravity, whereas distant galaxies (<span class="mono">z &gt; 0.005</span>) require Cosmos FLRW integration distinguishing Angular-Diameter (<span class="mono">D<sub>A</sub></span>) from Luminosity Distance (<span class="mono">D<sub>L</sub></span>).</li>
            </ul>
            <div class="pill-row" id="obs-gal-filters" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-gfilt="all">All Galaxies</button>
              <button type="button" class="pill-btn" data-gfilt="spiral">Spiral</button>
              <button type="button" class="pill-btn" data-gfilt="elliptical">Elliptical</button>
              <button type="button" class="pill-btn" data-gfilt="lenticular">Lenticular</button>
              <button type="button" class="pill-btn" data-gfilt="irregular">Irregular</button>
              <button type="button" class="pill-btn" data-gfilt="dwarf">Dwarf</button>
              <button type="button" class="pill-btn" data-gfilt="quasar">Quasar / High-z</button>
            </div>
            <div class="field-grid">
              <div class="field">
                <label for="obs-gal-a">Selected Galaxy (A)</label>
                <select id="obs-gal-a"></select>
              </div>
              <div class="field">
                <label for="obs-gal-b">Compare Galaxy (B)</label>
                <select id="obs-gal-b"></select>
              </div>
            </div>
            <div class="metric-grid" id="obs-gal-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="obs-gal-note" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-primary" id="obs-gal-cosmos-btn">Inspect Redshift in Cosmos &rarr;</button>
            </div>
            <ul class="guide-points" style="margin-top:12px;">
              <li><strong>Galaxy A vs. Galaxy B Comparison:</strong> compare intrinsic diameter, luminosity distance, and apparent sky span.</li>
            </ul>
            <div class="metric-grid" id="obs-gal-cmp-metrics"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Observation Simulator (Aperture &amp; Wavelength)</h2>
              <span id="obs-obs-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Choose Telescope Aperture &amp; Wavelength:</strong> computes theoretical vacuum diffraction resolution (<span class="mono">1.22&lambda;/D</span>) against target angular diameter (<span class="mono">&theta; = D / D<sub>A</sub></span>) and flux (<span class="mono">D<sub>L</sub></span>).</li>
              <li><strong>Optical caveat:</strong> atmospheric seeing blurs un-corrected ground telescopes to <span class="mono">~0.5&ndash;1.5&Prime;</span>; schematic bars above are NOT actual telescope images.</li>
            </ul>
            <div class="pill-row" id="obs-obs-ap-pills" style="margin-bottom:8px;">
              <button type="button" class="pill-btn" data-ap="0.007" data-aplabel="Naked Eye 7 mm">Eye (7 mm)</button>
              <button type="button" class="pill-btn" data-ap="0.08" data-aplabel="80 mm Refractor">80 mm</button>
              <button type="button" class="pill-btn active active-exact" data-ap="2.4" data-aplabel="HST 2.4 m">HST (2.4 m)</button>
              <button type="button" class="pill-btn" data-ap="6.5" data-aplabel="JWST 6.5 m">JWST (6.5 m)</button>
              <button type="button" class="pill-btn" data-ap="39" data-aplabel="ELT 39 m">ELT (39 m)</button>
              <button type="button" class="pill-btn" data-ap="10000000" data-aplabel="EHT Earth Baseline">EHT (10,000 km)</button>
            </div>
            <div class="field">
              <label for="obs-obs-wave">Observation Band / Wavelength</label>
              <select id="obs-obs-wave">
                <option value="550">Optical V-band (550 nm)</option>
                <option value="250">Ultraviolet (250 nm)</option>
                <option value="2000">Near-IR JWST NIRCam (2,000 nm / 2.0 &mu;m)</option>
                <option value="100000">Far-Infrared (100,000 nm / 100 &mu;m)</option>
                <option value="1300000">Sub-mm / EHT VLBI (1,300,000 nm / 1.3 mm)</option>
              </select>
            </div>
            <div class="metric-grid" id="obs-obs-metrics" style="margin-top:10px;"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#obs-canvas');
  const renderer = createObservatoryRenderer(canvas);
  const starsPanel = container.querySelector('#obs-panel-stars');
  const evoPanel = container.querySelector('#obs-panel-evolution');
  const exoPanel = container.querySelector('#obs-panel-exoplanets');
  const galPanel = container.querySelector('#obs-panel-galaxies');
  const starASel = container.querySelector('#obs-star-a');
  const starBSel = container.querySelector('#obs-star-b');
  const tracksChk = container.querySelector('#obs-hr-tracks');
  const evoMassSlider = container.querySelector('#obs-evo-mass');
  const evoMassLbl = container.querySelector('#obs-evo-mass-lbl');
  const evoStagePills = container.querySelector('#obs-evo-stage-pills');
  const exoSearchInput = container.querySelector('#obs-exo-search');
  const exoMethodSel = container.querySelector('#obs-exo-method');
  const exoASel = container.querySelector('#obs-exo-a');
  const exoBSel = container.querySelector('#obs-exo-b');
  const exoSysPills = container.querySelector('#obs-exo-sys-pills');
  const exoAlbedoSlider = container.querySelector('#obs-exo-albedo');
  const exoAlbedoLbl = container.querySelector('#obs-exo-albedo-lbl');
  const galASel = container.querySelector('#obs-gal-a');
  const galBSel = container.querySelector('#obs-gal-b');
  const obsWaveSel = container.querySelector('#obs-obs-wave');
  const visualCallout = container.querySelector('#obs-visual-callout');

  let activeSub = 'stars'; // 'stars' | 'evolution' | 'exoplanets' | 'galaxies'
  let starFilter = 'all';
  let showTracks = true;
  let evoMassSolar = 1.0;
  let evoStageIdx = 1;
  let exoSizeFilter = 'all';
  let exoMethodFilter = 'all';
  let exoQuery = '';
  let exoCompareId = 'kepler-186-f';
  let exoBondAlbedo = 0.3;
  let galFilter = 'all';
  let galCompareId = 'andromeda-m31';
  let obsAperture_m = 2.4;
  let obsApertureLabel = 'HST 2.4 m';
  let obsWavelength_nm = 550;

  // Map 0..1000 logarithmically between 0.04 M_sun and 50 M_sun
  const MIN_M = 0.04;
  const MAX_M = 50.0;
  const sliderToMass = (s) => MIN_M * Math.pow(MAX_M / MIN_M, s / 1000);
  const massToSlider = (m) => Math.round((1000 * Math.log(Math.max(MIN_M, Math.min(MAX_M, m)) / MIN_M)) / Math.log(MAX_M / MIN_M));

  function makeMetricCard(label, valueText, subText, cls, res) {
    const box = document.createElement('div');
    box.className = 'metric-box';
    const top = document.createElement('div');
    top.className = 'metric-top';
    const lbl = document.createElement('span');
    lbl.className = 'metric-label';
    lbl.textContent = label;
    top.append(lbl, res ? inspector.makeBadgeButton(res, label) : document.createElement('span'));
    const val = document.createElement('div');
    val.className = `metric-value ${cls || ''}`;
    val.textContent = valueText;
    const sub = document.createElement('div');
    sub.className = 'metric-sub';
    sub.textContent = subText;
    box.append(top, val, sub);
    return box;
  }

  function filteredStars() {
    if (starFilter === 'ms') return stars.filter((s) => s.luminosityClass.includes('Main Sequence') || s.luminosityClass.includes('Subgiant'));
    if (starFilter === 'giant') return stars.filter((s) => s.luminosityClass.includes('Giant') && !s.luminosityClass.includes('Supergiant'));
    if (starFilter === 'supergiant') return stars.filter((s) => s.luminosityClass.includes('Supergiant'));
    if (starFilter === 'wd') return stars.filter((s) => s.luminosityClass.includes('White Dwarf'));
    return stars;
  }

  function populateStarDropdowns(starAId, starBId) {
    const list = filteredStars();
    const optsHtml = list.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.spectralClass)})</option>`).join('');
    const allHtml = stars.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.spectralClass)})</option>`).join('');
    starASel.innerHTML = optsHtml;
    starBSel.innerHTML = allHtml;
    if (list.some((s) => s.id === starAId)) {
      starASel.value = starAId;
    } else if (list[0]) {
      starASel.value = list[0].id;
      engine.bus.publish({ obsStarId: list[0].id });
    }
    starBSel.value = stars.some((s) => s.id === starBId) ? starBId : stars[1]?.id || stars[0].id;
  }

  function fmtSciSolar(val, unit = '') {
    if (val >= 1e4 || val < 1e-3) return `${val.toExponential(2)}${unit ? ` ${unit}` : ''}`;
    return `${val.toFixed(val >= 100 ? 1 : 3)}${unit ? ` ${unit}` : ''}`;
  }

  function updateStars() {
    const snap = engine.bus.getSnapshot();
    populateStarDropdowns(snap.obsStarId || 'sun', snap.obsCompareStarId || 'sirius-a');
    const starA = engine.astrophysics.getStar(starASel.value) ?? stars[0];
    const starB = engine.astrophysics.getStar(starBSel.value) ?? stars[1] ?? stars[0];

    const sbA = engine.astrophysics.stefanBoltzmannLuminosity({ radius_solar: starA.radius_solar, teff_K: starA.teff_K });
    const grA = engine.astrophysics.stellarSurfaceGravityAndDensity({ mass_solar: starA.mass_solar, radius_solar: starA.radius_solar });
    const dmA = engine.astrophysics.magnitudeDistanceModulus({ distance_pc: starA.distance_pc, absMag: starA.absMag_V });

    const sbB = engine.astrophysics.stefanBoltzmannLuminosity({ radius_solar: starB.radius_solar, teff_K: starB.teff_K });
    const grB = engine.astrophysics.stellarSurfaceGravityAndDensity({ mass_solar: starB.mass_solar, radius_solar: starB.radius_solar });
    const lifeA = starA.mass_solar >= 0.08 ? engine.astrophysics.mainSequenceLifetimeEstimate({ mass_solar: starA.mass_solar, luminosity_solar: starA.luminosity_solar }) : null;

    const dqMeta = engine.accuracy.DATA_QUALITY_META[starA.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadgeEl = container.querySelector('#obs-star-qbadge');
    qBadgeEl.textContent = dqMeta.label;
    qBadgeEl.style.borderColor = dqMeta.colorHex;
    qBadgeEl.style.color = dqMeta.colorHex;

    const starBadgeSlot = container.querySelector('#obs-star-badge');
    starBadgeSlot.innerHTML = '';
    starBadgeSlot.appendChild(inspector.makeBadgeButton(sbA, `${starA.name} Stefan-Boltzmann & Structure`));

    const distLy = (starA.distance_pc * engine.constants.pc.value) / engine.constants.ly.value;
    const metricsEl = container.querySelector('#obs-star-metrics');
    metricsEl.innerHTML = '';
    metricsEl.append(
      makeMetricCard('Mass & Radius', `${starA.mass_solar.toFixed(3)} M☉`, `R = ${fmtSciSolar(starA.radius_solar, 'R☉')} · ${starA.spectralClass}`, 'exact', grA),
      makeMetricCard('Luminosity (SB vs Cat.)', `${fmtSciSolar(sbA.value.luminosity_solar, 'L☉')}`, `Catalog: ${fmtSciSolar(starA.luminosity_solar, 'L☉')} · T=${starA.teff_K} K`, 'sr', sbA),
      makeMetricCard('Gravity log g & ρ', `${grA.value.logG_cgs.toFixed(3)} dex`, `${grA.value.g_overEarth >= 100 ? grA.value.g_overEarth.toExponential(1) : grA.value.g_overEarth.toFixed(2)} g⊕ · ρ=${fmtSciSolar(grA.value.meanDensity_g_cm3, 'g/cm³')}`, 'gr', grA),
      makeMetricCard('Distance & Brightness', starA.id === 'sun' ? '1.000 AU (Sun)' : `${starA.distance_pc.toFixed(2)} pc (${distLy.toFixed(2)} ly)`, `V=${starA.appMag_V} · M_V=${starA.absMag_V} (d-mod=${dmA.value.appMag.toFixed(2)})`, 'exact', dmA),
      makeMetricCard('Wien Peak & Color', `${Math.round(sbA.value.wienPeak_nm)} nm`, `${starA.luminosityClass} · Escape ${grA.value.escapeSpeed_km_s.toFixed(0)} km/s`, 'sr', sbA),
      makeMetricCard(
        'Age (Model Est.)',
        starA.age_Gyr !== null ? `~${starA.age_Gyr < 0.1 ? `${(starA.age_Gyr * 1000).toFixed(1)} Myr` : `${starA.age_Gyr.toFixed(2)} Gyr`}` : 'Unconstrained',
        lifeA ? `Fuel t_MS scale: ${lifeA.value.lifetime_Gyr >= 100 ? `${lifeA.value.lifetime_Gyr.toFixed(0)} Gyr` : `${lifeA.value.lifetime_Gyr.toFixed(2)} Gyr`} (${starA.ageType})` : starA.ageType,
        starA.age_Gyr !== null ? 'gr' : 'warn',
        lifeA ?? sbA,
      ),
    );

    const errStr = starA.distance_err_pc ? ` ± ${starA.distance_err_pc} pc` : '';
    container.querySelector('#obs-star-note').innerHTML = `<strong>[${escapeHtml(dqMeta.label)}]</strong> ${escapeHtml(starA.name)} (<span class="mono">${escapeHtml(starA.catalogId)}${errStr}</span>): ${escapeHtml(starA.note)}<br /><span class="muted-note">Ref: ${escapeHtml(starA.sourceRef)}</span>`;

    // Comparison Star A vs B
    const cmpBadge = container.querySelector('#obs-cmp-badge');
    cmpBadge.innerHTML = '';
    cmpBadge.appendChild(inspector.makeBadgeButton(grB, `${starB.name} Reference`));
    const cmpMetrics = container.querySelector('#obs-star-cmp-metrics');
    cmpMetrics.innerHTML = '';
    cmpMetrics.append(
      makeMetricCard('Mass Ratio (A / B)', `${(starA.mass_solar / starB.mass_solar).toFixed(3)}×`, `${starA.name} vs ${starB.name}`, 'exact', grA),
      makeMetricCard('Radius Ratio (A / B)', `${fmtSciSolar(starA.radius_solar / starB.radius_solar)}×`, `A=${starA.radius_solar} R☉ · B=${starB.radius_solar} R☉`, 'sr', sbA),
      makeMetricCard('Luminosity Ratio', `${fmtSciSolar(sbA.value.luminosity_solar / sbB.value.luminosity_solar)}×`, `ΔT = ${starA.teff_K - starB.teff_K >= 0 ? '+' : ''}${starA.teff_K - starB.teff_K} K`, 'gr', sbA),
      makeMetricCard('Surface Gravity Ratio', `${fmtSciSolar(grA.value.g_ms2 / grB.value.g_ms2)}×`, `Δlog g = ${(grA.value.logG_cgs - grB.value.logG_cgs).toFixed(2)} dex`, '', grA),
    );

    if (activeSub === 'stars') {
      visualCallout.className = 'callout exact';
      visualCallout.innerHTML = `<strong>HR Diagram Selection:</strong> <strong>${escapeHtml(starA.name)}</strong> (${escapeHtml(starA.spectralClass)}, <span class="mono">${starA.teff_K} K</span>) vs. <strong>${escapeHtml(starB.name)}</strong> (${escapeHtml(starB.spectralClass)}, <span class="mono">${starB.teff_K} K</span>).`;
      renderer.setState({
        mode: 'hr',
        stars,
        starAId: starA.id,
        starBId: starB.id,
        showTracks,
      });
    }
  }

  function updateEvolution() {
    evoMassLbl.textContent = `${evoMassSolar < 1 ? evoMassSolar.toFixed(2) : evoMassSolar.toFixed(1)} M☉`;
    evoMassSlider.value = String(massToSlider(evoMassSolar));

    container.querySelectorAll('#obs-evo-mass-pills [data-emass]').forEach((b) => {
      const m = Number(b.dataset.emass);
      b.className = `pill-btn ${Math.abs(m - evoMassSolar) / Math.max(0.05, m) < 0.04 ? 'active active-exact' : ''}`;
    });

    const trackRes = engine.astrophysics.stellarEvolutionTrack(evoMassSolar);
    const track = trackRes.value;
    if (evoStageIdx >= track.stages.length) evoStageIdx = track.stages.length - 1;
    const stage = track.stages[evoStageIdx] ?? track.stages[0];

    const evoBadge = container.querySelector('#obs-evo-badge');
    evoBadge.innerHTML = '';
    evoBadge.appendChild(inspector.makeBadgeButton(trackRes, 'Stellar Evolution Pathway (Educational Model)'));

    evoStagePills.innerHTML = '';
    track.stages.forEach((st, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pill-btn ${idx === evoStageIdx ? 'active active-sr' : ''}`;
      btn.textContent = `${idx + 1}. ${st.phase.split(' (')[0]}`;
      btn.addEventListener('click', () => {
        evoStageIdx = idx;
        updateEvolution();
      });
      evoStagePills.appendChild(btn);
    });

    const evoMetrics = container.querySelector('#obs-evo-metrics');
    evoMetrics.innerHTML = '';
    evoMetrics.append(
      makeMetricCard('Active Lifecycle Stage', stage.phase, `Duration scale: ${stage.ageLabel}`, 'sr', trackRes),
      makeMetricCard('Approx. Radius & Temp', `${fmtSciSolar(stage.rSolar, 'R☉')}`, `T_eff ≈ ${Math.round(stage.teff_K).toLocaleString('en-US')} K`, 'gr', trackRes),
      makeMetricCard('Luminosity Scale', `${fmtSciSolar(stage.lSolar, 'L☉')}`, `Regime: ${track.regimeId}`, 'exact', trackRes),
      makeMetricCard('Final End Remnant', track.remnant.split(' (')[0], `Est. remnant mass ~${track.remnantMassSolar.toFixed(2)} M☉`, 'warn', trackRes),
    );
    container.querySelector('#obs-evo-callout').innerHTML = `<strong>[L5 EDUCATIONAL SIMULATION]</strong> Single isolated solar-metallicity pathway for <strong>${evoMassSolar.toFixed(2)} M<sub>&#9737;</sub></strong> &rarr; <strong>${escapeHtml(track.remnant)}</strong>. Real stars lose mass via metallicity-dependent winds and binary interactions.`;

    if (activeSub === 'evolution') {
      visualCallout.className = 'callout warn';
      visualCallout.innerHTML = `<strong>Evolutionary Trajectory:</strong> Step ${evoStageIdx + 1}/${track.stages.length} (<strong>${escapeHtml(stage.phase)}</strong>) along a simplified qualitative pathway (not a Henyey 1D stellar evolution solver).`;
      renderer.setState({
        mode: 'evolution',
        stars,
        evoTrack: track,
        evoStageIdx,
      });
    }
  }

  function filteredExoplanets() {
    const q = exoQuery.trim().toLowerCase();
    return exoplanets.filter((p) => {
      if (exoMethodFilter !== 'all' && p.discoveryMethod !== exoMethodFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.hostName.toLowerCase().includes(q)) return false;
      if (exoSizeFilter === 'earth' && (p.planetRadius_rearth === null || p.planetRadius_rearth > 1.5)) return false;
      if (exoSizeFilter === 'super' && (p.planetRadius_rearth === null || p.planetRadius_rearth <= 1.5 || p.planetRadius_rearth > 4)) return false;
      if (exoSizeFilter === 'giant' && !((p.planetRadius_rearth !== null && p.planetRadius_rearth > 4) || (p.planetMass_mearth !== null && p.planetMass_mearth > 50))) return false;
      if (exoSizeFilter === 'short' && p.period_days >= 10) return false;
      return true;
    });
  }

  function updateExoplanets() {
    const snap = engine.bus.getSnapshot();
    const list = filteredExoplanets();
    const activeList = list.length ? list : exoplanets;
    const allHtml = exoplanets.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.discoveryMethod)})</option>`).join('');
    exoASel.innerHTML = activeList.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${p.period_days.toFixed(1)} d)</option>`).join('');
    exoBSel.innerHTML = allHtml;

    let selId = snap.obsPlanetId || 'trappist-1-e';
    if (!activeList.some((p) => p.id === selId)) {
      selId = activeList[0].id;
      engine.bus.publish({ obsPlanetId: selId });
    }
    exoASel.value = selId;
    exoBSel.value = exoplanets.some((p) => p.id === exoCompareId) ? exoCompareId : exoplanets[0].id;

    const pA = engine.astrophysics.getExoplanet(selId) ?? exoplanets[0];
    const pB = engine.astrophysics.getExoplanet(exoBSel.value) ?? exoplanets[0];
    exoAlbedoLbl.textContent = exoBondAlbedo.toFixed(2);
    exoAlbedoSlider.value = String(Math.round(exoBondAlbedo * 100));

    const kepA = engine.astrophysics.keplerianExoplanetMetrics({
      starMass_solar: pA.hostMass_solar,
      starRadius_solar: pA.hostRadius_solar,
      starTeff_K: pA.hostTeff_K,
      semiMajorAxis_au: pA.semiMajorAxis_au,
      planetRadius_rearth: pA.planetRadius_rearth,
      planetMass_mearth: pA.planetMass_mearth,
      bondAlbedo: exoBondAlbedo,
    });
    const kepB = engine.astrophysics.keplerianExoplanetMetrics({
      starMass_solar: pB.hostMass_solar,
      starRadius_solar: pB.hostRadius_solar,
      starTeff_K: pB.hostTeff_K,
      semiMajorAxis_au: pB.semiMajorAxis_au,
      planetRadius_rearth: pB.planetRadius_rearth,
      planetMass_mearth: pB.planetMass_mearth,
      bondAlbedo: exoBondAlbedo,
    });

    const dqMeta = engine.accuracy.DATA_QUALITY_META[pA.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadge = container.querySelector('#obs-exo-qbadge');
    qBadge.textContent = `${dqMeta.label} (${list.length}/${exoplanets.length})`;
    qBadge.style.borderColor = dqMeta.colorHex;
    qBadge.style.color = dqMeta.colorHex;

    const exoBadge = container.querySelector('#obs-exo-badge');
    exoBadge.innerHTML = '';
    exoBadge.appendChild(inspector.makeBadgeButton(kepA, `${pA.name} Keplerian & T_eq`));

    // Sibling system pills
    const sysPlanets = exoplanets.filter((p) => p.hostName === pA.hostName);
    exoSysPills.innerHTML = '';
    sysPlanets.forEach((sp) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pill-btn ${sp.id === pA.id ? 'active active-exact' : ''}`;
      btn.textContent = sp.name.replace(pA.hostName, '').trim() || sp.name;
      btn.addEventListener('click', () => engine.bus.publish({ obsPlanetId: sp.id }));
      exoSysPills.appendChild(btn);
    });

    const distLy = (pA.distance_pc * engine.constants.pc.value) / engine.constants.ly.value;
    const radiusTxt = pA.planetRadius_rearth !== null ? `${pA.planetRadius_rearth.toFixed(3)} R⊕` : 'Unmeasured (RV)';
    const massTxt = pA.planetMass_mearth !== null
      ? `${pA.planetMass_mearth.toFixed(2)} M⊕${pA.massType === 'm_sin_i_min' ? ' (min M sin i)' : ''}`
      : 'Unmeasured';

    const exoMetrics = container.querySelector('#obs-exo-metrics');
    exoMetrics.innerHTML = '';
    exoMetrics.append(
      makeMetricCard('Radius & Mass', radiusTxt, massTxt, pA.planetRadius_rearth !== null ? 'exact' : 'sr', kepA),
      makeMetricCard('Orbital Period & Axis', `${pA.period_days.toFixed(3)} d`, `a = ${pA.semiMajorAxis_au.toFixed(4)} AU · e=${pA.eccentricity} · v=${kepA.value.orbitalSpeed_km_s.toFixed(1)} km/s`, 'sr', kepA),
      makeMetricCard('Insolation & Equil. T_eq', pA.insolation_earth !== null ? `${kepA.value.insolation_earth.toFixed(2)} S⊕` : 'Pulsar wind (N/A)', `T_eq(A=${exoBondAlbedo.toFixed(2)}) = ${Math.round(kepA.value.teq_K)} K`, 'gr', kepA),
      makeMetricCard('Discovery & Distance', `${pA.discoveryMethod} (${pA.discoveryYear})`, `${pA.distance_pc.toFixed(1)} pc (${distLy.toFixed(1)} ly) · ${pA.hostName}`, 'exact', kepA),
      makeMetricCard('Transit Depth & Gravity', kepA.value.transitDepth_ppm !== null ? `${Math.round(kepA.value.transitDepth_ppm).toLocaleString('en-US')} ppm` : 'N/A (Non-transiting)', kepA.value.planetGravity_earth !== null ? `Surface g ≈ ${kepA.value.planetGravity_earth.toFixed(2)} g⊕` : 'Surface gravity unconstrained', '', kepA),
    );

    container.querySelector('#obs-exo-habitability-callout').innerHTML = `<strong>Important Scientific Caveat — NOT a Habitability Label:</strong> ${escapeHtml(kepA.value.habitabilityCaveat)}<br /><strong>${escapeHtml(pA.name)}:</strong> ${escapeHtml(pA.note)}<br /><span class="muted-note">Ref: ${escapeHtml(pA.sourceRef)}</span>`;

    const cmpMetrics = container.querySelector('#obs-exo-cmp-metrics');
    cmpMetrics.innerHTML = '';
    cmpMetrics.append(
      makeMetricCard('Period Ratio (A / B)', `${(pA.period_days / pB.period_days).toFixed(2)}×`, `A=${pA.period_days.toFixed(2)} d vs B=${pB.period_days.toFixed(2)} d`, 'exact', kepA),
      makeMetricCard('Insolation Ratio (A / B)', `${(kepA.value.insolation_earth / kepB.value.insolation_earth).toFixed(2)}×`, `ΔT_eq = ${Math.round(kepA.value.teq_K - kepB.value.teq_K)} K`, 'gr', kepA),
      makeMetricCard('Semi-Major Axis (A vs B)', `${pA.semiMajorAxis_au.toFixed(3)} vs ${pB.semiMajorAxis_au.toFixed(3)} AU`, `Speed: ${kepA.value.orbitalSpeed_km_s.toFixed(1)} vs ${kepB.value.orbitalSpeed_km_s.toFixed(1)} km/s`, 'sr', kepA),
    );

    if (activeSub === 'exoplanets') {
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>System Architecture (${escapeHtml(pA.hostName)}):</strong> Showing ${sysPlanets.length} curated planet(s) around <span class="mono">${pA.hostTeff_K} K</span> host (<span class="mono">${pA.hostMass_solar} M☉</span>).`;
      renderer.setState({
        mode: 'exoplanets',
        stars,
        exoSystemPlanets: sysPlanets,
        activePlanetId: pA.id,
      });
    }
  }

  function formatAngleDisplay(arcsec) {
    if (!Number.isFinite(arcsec) || arcsec <= 0) return '—';
    if (arcsec >= 3600) return `${(arcsec / 3600).toFixed(2)}°`;
    if (arcsec >= 60) return `${(arcsec / 60).toFixed(2)}′`;
    if (arcsec >= 0.1) return `${arcsec.toFixed(3)}″`;
    return `${(arcsec * 1000).toFixed(2)} mas`;
  }

  function galaxyMetricsForCosmo(g, cosmoModelId) {
    if (g.redshift > 0.005) {
      const cd = engine.cosmology.cosmologicalDistances(g.redshift, cosmoModelId).value;
      return {
        dA_Mpc: cd.angularDiameterDistance_Mpc,
        dL_Mpc: cd.luminosityDistance_Mpc,
        dC_Mpc: cd.comovingDistance_Mpc,
        lookback_Gyr: cd.lookbackTime_Gyr,
        isCosmological: true,
      };
    }
    const dMpc = g.distance_Mpc ?? 0.008178;
    return {
      dA_Mpc: dMpc,
      dL_Mpc: dMpc,
      dC_Mpc: dMpc,
      lookback_Gyr: (dMpc * 3.261563777) / 1000,
      isCosmological: false,
    };
  }

  function updateGalaxies() {
    const snap = engine.bus.getSnapshot();
    const cosmoModelId = snap.cosmoModelId || 'planck-2018';
    const filtered = galaxies.filter((g) => (galFilter === 'all' ? true : g.kind === galFilter));
    const list = filtered.length > 0 ? filtered : galaxies;

    galASel.innerHTML = '';
    list.forEach((g) => {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = `${g.name} (${g.kind}, z=${g.redshift})`;
      galASel.appendChild(opt);
    });
    const selId = list.some((g) => g.id === snap.obsGalaxyId) ? snap.obsGalaxyId : list[0].id;
    galASel.value = selId;

    galBSel.innerHTML = '';
    galaxies.forEach((g) => {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = `${g.name} (${g.kind})`;
      galBSel.appendChild(opt);
    });
    galBSel.value = engine.astrophysics.getGalaxy(galCompareId) ? galCompareId : galaxies[0].id;

    const gA = engine.astrophysics.getGalaxy(selId) ?? galaxies[0];
    const gB = engine.astrophysics.getGalaxy(galBSel.value) ?? galaxies[0];
    const dmA = galaxyMetricsForCosmo(gA, cosmoModelId);
    const dmB = galaxyMetricsForCosmo(gB, cosmoModelId);

    const kpcToM = 1000 * engine.constants.pc.value;
    const estAbsMagA = gA.appMag_V !== null && dmA.dL_Mpc > 0
      ? gA.appMag_V - 5 * Math.log10((dmA.dL_Mpc * 1e6) / 10)
      : -21.0;

    const obsRes = engine.astrophysics.observationAppearance({
      physicalDiameter_m: gA.diameter_kpc * kpcToM,
      absMag: estAbsMagA,
      distance_pc: (gA.distance_Mpc ?? 1) * 1e6,
      redshift: gA.redshift > 0.005 ? gA.redshift : null,
      cosmoModel: cosmoModelId,
      aperture_m: obsAperture_m,
      obsWavelength_nm,
    });

    const dqMeta = engine.accuracy.DATA_QUALITY_META[gA.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadge = container.querySelector('#obs-gal-qbadge');
    qBadge.textContent = `${dqMeta.label} (${list.length}/${galaxies.length})`;
    qBadge.style.borderColor = dqMeta.colorHex;
    qBadge.style.color = dqMeta.colorHex;

    const zLabel = gA.redshift < 0
      ? `z = ${gA.redshift} (Local Blueshift)`
      : gA.redshift === 0
        ? 'z = 0 (Local Frame)'
        : `z = ${gA.redshift}`;
    const zSub = gA.redshift < 0
      ? `v_rad ≈ ${(gA.redshift * 299792.458).toFixed(0)} km/s approach (NOT Hubble flow)`
      : dmA.isCosmological
        ? `Cosmological expansion · Lookback ${dmA.lookback_Gyr.toFixed(2)} Gyr`
        : 'Local Euclidean / TRGB / Cepheid scale';

    const distText = dmA.dL_Mpc < 1
      ? `${(dmA.dL_Mpc * 1000).toFixed(1)} kpc`
      : `${dmA.dL_Mpc.toFixed(1)} Mpc`;
    const distSub = dmA.isCosmological
      ? `D_A=${dmA.dA_Mpc.toFixed(1)} Mpc · D_C=${dmA.dC_Mpc.toFixed(1)} Mpc`
      : `Lookback ~${(dmA.lookback_Gyr * 1000).toFixed(2)} Myr`;

    const angText = gA.angularSize_arcmin !== null
      ? `${gA.angularSize_arcmin}′ catalog (${formatAngleDisplay(obsRes.value.angularArcsec)} D/D_A)`
      : 'Internal sky (4π)';
    const magText = gA.appMag_V !== null
      ? `V = ${gA.appMag_V.toFixed(2)} mag`
      : gA.redshift > 6
        ? 'Unmeasured optical V (Lyman-α absorbed / NIR-only)'
        : 'Integrated V unmeasured (inside host)';

    const galMetrics = container.querySelector('#obs-gal-metrics');
    galMetrics.innerHTML = '';
    galMetrics.append(
      makeMetricCard('Morphology & Coords', gA.morphology, `${gA.catalogId} · RA ${gA.ra_deg.toFixed(2)}°, Dec ${gA.dec_deg.toFixed(2)}°`, 'exact', obsRes),
      makeMetricCard('Redshift Regime', zLabel, zSub, gA.redshift > 0.005 ? 'cosmos' : 'sr', obsRes),
      makeMetricCard('Distance Scales (D_L / D_A)', distText, distSub, 'gr', obsRes),
      makeMetricCard('Physical vs. Angular Size', `${gA.diameter_kpc.toFixed(1)} kpc`, `${angText} · ${magText}`, 'exact', obsRes),
    );

    const cosmosBtn = container.querySelector('#obs-gal-cosmos-btn');
    if (gA.redshift > 0) {
      cosmosBtn.textContent = `Inspect Redshift z=${gA.redshift} in Cosmos →`;
      cosmosBtn.disabled = false;
    } else {
      cosmosBtn.textContent = 'Cosmos FLRW Bridge (Select z > 0 galaxy)';
      cosmosBtn.disabled = false;
    }

    container.querySelector('#obs-gal-note').innerHTML = `<strong>${escapeHtml(gA.name)}:</strong> ${escapeHtml(gA.note)}<br /><span class="muted-note">Ref: ${escapeHtml(gA.sourceRef)}</span>`;

    const galCmp = container.querySelector('#obs-gal-cmp-metrics');
    galCmp.innerHTML = '';
    const angA = obsRes.value.angularArcsec;
    const angB = ((gB.diameter_kpc * kpcToM) / (dmB.dA_Mpc * 1e6 * engine.constants.pc.value)) * engine.constants.arcsec_per_rad.value;
    galCmp.append(
      makeMetricCard('Diameter Ratio (A / B)', `${(gA.diameter_kpc / gB.diameter_kpc).toFixed(2)}×`, `A=${gA.diameter_kpc} kpc vs B=${gB.diameter_kpc} kpc`, 'exact', obsRes),
      makeMetricCard('Luminosity Distance (A / B)', `${(dmA.dL_Mpc / dmB.dL_Mpc).toExponential(2)}×`, `A=${dmA.dL_Mpc.toFixed(2)} vs B=${dmB.dL_Mpc.toFixed(2)} Mpc`, 'gr', obsRes),
      makeMetricCard('Angular Span Ratio (A / B)', `${(angA / angB).toExponential(2)}×`, `A=${formatAngleDisplay(angA)} vs B=${formatAngleDisplay(angB)}`, 'sr', obsRes),
    );

    // Observation Simulator panel
    const obsBadge = container.querySelector('#obs-obs-badge');
    obsBadge.innerHTML = '';
    obsBadge.appendChild(inspector.makeBadgeButton(obsRes, `${gA.name} Observation`));

    const dualityRatio = obsRes.value.dL_pc / obsRes.value.dA_pc;
    const fluxTxt = gA.appMag_V !== null
      ? `V ≈ ${obsRes.value.appMag.toFixed(2)} mag`
      : `Nominal M=-21 demo: m ≈ ${obsRes.value.appMag.toFixed(1)} (V unmeasured)`;

    const obsMetrics = container.querySelector('#obs-obs-metrics');
    obsMetrics.innerHTML = '';
    obsMetrics.append(
      makeMetricCard('Diffraction Limit (1.22λ/D)', formatAngleDisplay(obsRes.value.diffractionLimit_arcsec), `${obsApertureLabel} at ${obsWavelength_nm} nm (vacuum)`, 'exact', obsRes),
      makeMetricCard('Target Angular Diameter θ', formatAngleDisplay(obsRes.value.angularArcsec), obsRes.value.isResolvedByAperture ? 'DIFFRACTION RESOLVED (θ ≥ 1.22λ/D)' : 'UNRESOLVED POINT SOURCE', obsRes.value.isResolvedByAperture ? 'exact' : 'sr', obsRes),
      makeMetricCard('Distance Duality (D_L / D_A)', `${dualityRatio.toFixed(2)}×`, dmA.isCosmological ? `Etherington (1+z)² at z=${gA.redshift}` : 'Local Euclidean (D_L ≈ D_A)', 'gr', obsRes),
      makeMetricCard('Apparent Flux Model', fluxTxt, `D_A=${obsRes.value.dA_pc >= 1e6 ? (obsRes.value.dA_pc / 1e6).toFixed(2) + ' Mpc' : Math.round(obsRes.value.dA_pc / 1000) + ' kpc'} · omits seeing & K-corr`, 'cosmos', obsRes),
    );

    if (activeSub === 'galaxies') {
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>Galaxies &amp; Observation (${escapeHtml(gA.name)}):</strong> Using <span class="mono">${obsApertureLabel}</span> at <span class="mono">${obsWavelength_nm} nm</span>, target spans <span class="mono">${formatAngleDisplay(obsRes.value.angularArcsec)}</span> vs diffraction limit <span class="mono">${formatAngleDisplay(obsRes.value.diffractionLimit_arcsec)}</span>.`;
      const galaxyPoints = galaxies.map((g) => ({
        ...g,
        plotDL_Mpc: galaxyMetricsForCosmo(g, cosmoModelId).dL_Mpc,
      }));
      renderer.setState({
        mode: 'galaxies',
        galaxyPoints,
        galaxyAId: gA.id,
        galaxyBId: gB.id,
        obsAppearance: obsRes.value,
        obsApertureLabel,
        obsAperture_m,
        obsWavelength_nm,
      });
    }
  }

  function update() {
    updateStars();
    updateEvolution();
    updateExoplanets();
    updateGalaxies();
  }

  function switchSub(sub) {
    activeSub = sub;
    container.querySelectorAll('[data-osub]').forEach((b) => b.classList.toggle('active', b.dataset.osub === sub));
    starsPanel.style.display = sub === 'stars' ? 'flex' : 'none';
    evoPanel.style.display = sub === 'evolution' ? 'flex' : 'none';
    exoPanel.style.display = sub === 'exoplanets' ? 'flex' : 'none';
    galPanel.style.display = sub === 'galaxies' ? 'flex' : 'none';
    update();
  }

  container.querySelectorAll('[data-osub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSub(btn.dataset.osub));
  });

  container.querySelectorAll('#obs-star-filters [data-sfilt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      starFilter = btn.dataset.sfilt;
      container.querySelectorAll('#obs-star-filters [data-sfilt]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.sfilt === starFilter ? 'active active-exact' : ''}`;
      });
      update();
    });
  });

  starASel.addEventListener('change', () => {
    engine.bus.publish({ obsStarId: starASel.value });
  });
  starBSel.addEventListener('change', () => {
    engine.bus.publish({ obsCompareStarId: starBSel.value });
  });
  tracksChk.addEventListener('change', () => {
    showTracks = tracksChk.checked;
    update();
  });

  evoMassSlider.addEventListener('input', () => {
    evoMassSolar = sliderToMass(Number(evoMassSlider.value));
    evoStageIdx = 1;
    updateEvolution();
  });

  container.querySelectorAll('#obs-evo-mass-pills [data-emass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      evoMassSolar = Number(btn.dataset.emass);
      evoStageIdx = 1;
      updateEvolution();
    });
  });

  container.querySelector('#obs-export-star').addEventListener('click', async () => {
    try {
      const snap = engine.bus.getSnapshot();
      const s = engine.astrophysics.getStar(snap.obsStarId) ?? stars[0];
      const sb = engine.astrophysics.stefanBoltzmannLuminosity({ radius_solar: s.radius_solar, teff_K: s.teff_K }).value;
      const gr = engine.astrophysics.stellarSurfaceGravityAndDensity({ mass_solar: s.mass_solar, radius_solar: s.radius_solar }).value;
      const info = await exportVerticalCardPng({
        title: `${s.name} (${s.spectralClass})`,
        subtitle: `${s.luminosityClass} · ${s.catalogId}`,
        tierLabel: 'CATALOG',
        tierColor: '#38BDF8',
        rows: [
          { label: 'Mass / Radius', value: `${s.mass_solar} M☉ · ${s.radius_solar} R☉`, color: '#2DD4BF' },
          { label: 'Surface Temp / Wien Peak', value: `${s.teff_K} K · ${Math.round(sb.wienPeak_nm)} nm`, color: '#E6EDF5' },
          { label: 'Luminosity (Stefan-Boltzmann)', value: `${fmtSciSolar(sb.luminosity_solar, 'L☉')}`, color: '#F59E0B' },
          { label: 'Gravity log g / Density', value: `${gr.logG_cgs.toFixed(2)} dex · ${fmtSciSolar(gr.meanDensity_g_cm3, 'g/cm³')}`, color: '#38BDF8' },
        ],
        footerNote: s.note,
        sourceText: `RelativMap Observatory · ${s.sourceRef}`,
        filename: `relativmap-star-${s.id}.png`,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') {
        toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
      }
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  container.querySelectorAll('#obs-exo-size-pills [data-esize]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exoSizeFilter = btn.dataset.esize;
      container.querySelectorAll('#obs-exo-size-pills [data-esize]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.esize === exoSizeFilter ? 'active active-exact' : ''}`;
      });
      updateExoplanets();
    });
  });

  exoSearchInput.addEventListener('input', () => {
    exoQuery = exoSearchInput.value;
    updateExoplanets();
  });
  exoMethodSel.addEventListener('change', () => {
    exoMethodFilter = exoMethodSel.value;
    updateExoplanets();
  });
  exoASel.addEventListener('change', () => {
    engine.bus.publish({ obsPlanetId: exoASel.value });
  });
  exoBSel.addEventListener('change', () => {
    exoCompareId = exoBSel.value;
    updateExoplanets();
  });
  exoAlbedoSlider.addEventListener('input', () => {
    exoBondAlbedo = Number(exoAlbedoSlider.value) / 100;
    updateExoplanets();
  });

  container.querySelectorAll('#obs-gal-filters [data-gfilt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      galFilter = btn.dataset.gfilt;
      container.querySelectorAll('#obs-gal-filters [data-gfilt]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.gfilt === galFilter ? 'active active-exact' : ''}`;
      });
      updateGalaxies();
    });
  });

  galASel.addEventListener('change', () => {
    engine.bus.publish({ obsGalaxyId: galASel.value });
  });
  galBSel.addEventListener('change', () => {
    galCompareId = galBSel.value;
    updateGalaxies();
  });

  container.querySelector('#obs-gal-cosmos-btn').addEventListener('click', () => {
    const gA = engine.astrophysics.getGalaxy(engine.bus.getSnapshot().obsGalaxyId) ?? galaxies[0];
    if (!(gA.redshift > 0)) {
      toast?.(`${gA.name} (z=${gA.redshift}) is inside the Local Group (not Hubble expansion). Select M87, 3C 273, or GN-z11 to inspect FLRW expansion.`);
      return;
    }
    engine.bus.publish({ activeWorkspace: 'cosmos', cosmoRedshift: gA.redshift });
  });

  container.querySelectorAll('#obs-obs-ap-pills [data-ap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      obsAperture_m = Number(btn.dataset.ap);
      obsApertureLabel = btn.dataset.aplabel || `${obsAperture_m} m`;
      container.querySelectorAll('#obs-obs-ap-pills [data-ap]').forEach((b) => {
        b.className = `pill-btn ${b === btn ? 'active active-exact' : ''}`;
      });
      updateGalaxies();
    });
  });

  obsWaveSel.addEventListener('change', () => {
    obsWavelength_nm = Number(obsWaveSel.value);
    updateGalaxies();
  });

  engine.bus.subscribe((_, patch) => {
    if ('obsStarId' in patch || 'obsCompareStarId' in patch || 'obsPlanetId' in patch || 'obsGalaxyId' in patch || 'cosmoModelId' in patch) {
      update();
    }
  });

  update();

  return {
    onShow() {
      renderer.resize();
      update();
    },
    onHide() {},
  };
}
