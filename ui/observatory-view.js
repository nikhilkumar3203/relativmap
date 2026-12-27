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
import { createExoDetectionRenderer } from '../render/exo-detection-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';
import { buildGravityIntentFromObservatory } from '../core/gravity-handoff.js';
import { buildVelocityIntentFromObservatory } from '../core/velocity-handoff.js';
import {
  OBSERVATORY_SUBTABS,
  getInternalCrossLinks,
  normalizeObservatoryHandoff,
} from '../core/observatory-handoff.js';
import { buildCosmosIntentFromObservatory } from '../core/cosmos-handoff.js';
import { buildTransitIntentFromObservatory } from '../core/transit-handoff.js';
import { buildAtlasIntentFromObservatory } from '../core/atlas-handoff.js';
import { buildVerifyIntentFromWorkspace } from '../core/verify-handoff.js';
import { buildObservatoryCardSpec } from './observatory-export.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';
import {
  VIEWPORT_MODES,
  createLayerManager,
  createExperimentStateManager,
  createParameterScheduler,
} from '../core/interaction-engine.js';

export function mountObservatoryView(container, { engine, inspector, toast, runsStore, exportDialog }) {
  const isRealBrowser = typeof window !== 'undefined' && typeof window.innerWidth === 'number';
  let isDestroyed = false;

  const stars = engine.astrophysics.stars;
  const exoplanets = engine.astrophysics.exoplanets;
  const galaxies = engine.astrophysics.galaxies;
  const extremes = engine.astrophysics.extremes;
  const mmEvents = engine.astrophysics.events;
  const bundledDatasets = engine.astrophysics.datasets;

  container.innerHTML = `
    <div id="obs-handoff-banner" class="scenario-banner" style="display:none;margin-bottom:8px;">
      <div>
        <strong id="obs-banner-title"></strong>
        <div id="obs-banner-body" style="font-size:11.5px;margin-top:2px;"></div>
      </div>
      <button type="button" class="btn btn-sm obs-banner-close" id="obs-banner-dismiss">Dismiss</button>
    </div>
    <div class="subtab-row wrap-5" role="tablist" aria-label="Observatory modules">
      <button type="button" class="subtab-btn active" data-osub="stars">Stars &amp; HR</button>
      <button type="button" class="subtab-btn" data-osub="evolution">Evolution Sim</button>
      <button type="button" class="subtab-btn" data-osub="exoplanets">Exoplanets</button>
      <button type="button" class="subtab-btn" data-osub="galaxies">Galaxies &amp; Obs</button>
      <button type="button" class="subtab-btn" data-osub="extremes">Extremes</button>
      <button type="button" class="subtab-btn" data-osub="multimessenger">Multi-Messenger</button>
      <button type="button" class="subtab-btn" data-osub="datapacks">Data Packs</button>
    </div>

    <div id="obs-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div class="canvas-stage spacetime-stage pan-y-stage">
        <canvas id="obs-canvas" aria-label="Interactive Hertzsprung-Russell diagram, Celestial Sphere, and observatory charts"></canvas>
      </div>
    </div>

    <div id="obs-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Choose an Observatory lab:</strong> explore <em>Stars &amp; HR / Sky Map</em>, <em>Evolution Sim</em>, <em>Exoplanets</em>, <em>Galaxies &amp; Obs</em>, <em>Extremes</em>, <em>Multi-Messenger</em>, or offline <em>Data Packs</em>.</li>
        <li><strong>Hertzsprung&ndash;Russell vs Celestial Sphere:</strong> open <strong>Layers</strong> above to toggle <em>HR Diagram</em> (<span class="mono">T_eff vs L</span>) against the <em>ICRS J2000 Celestial Sphere</em> (<span class="mono">RA/Dec</span>) and tap any dot on the pinned viewport!</li>
      </ul>
      <div class="callout" id="obs-visual-callout" style="margin-top:0;"></div>

      <div class="list-stack">
        <div id="obs-panel-stars" class="list-stack">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Stellar Observatory &amp; Comparison</h2>
              <button type="button" id="obs-star-qbadge" class="badge-btn" title="Inspect catalog provenance &amp; uncertainties"></button>
            </div>
            <ul class="guide-points">
              <li><strong>Filter, Search &amp; Tap HR:</strong> filter by luminosity class, search by name/spectral class/catalog ID, or tap dots directly on the HR diagram above (switch <em>Tap: Star A / B</em> below).</li>
              <li><strong>Provenance check:</strong> parallax distances and V magnitudes come from Gaia DR3 / Hipparcos catalogs; tap the quality badge above for citations &amp; model limits.</li>
            </ul>
            <div class="pill-row" id="obs-star-filters" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-sfilt="all">All Stars</button>
              <button type="button" class="pill-btn" data-sfilt="ms">Main Seq.</button>
              <button type="button" class="pill-btn" data-sfilt="giant">Giants</button>
              <button type="button" class="pill-btn" data-sfilt="supergiant">Supergiants</button>
              <button type="button" class="pill-btn" data-sfilt="wd">White Dwarfs</button>
            </div>
            <div class="field-grid" style="margin-bottom:8px;">
              <div class="field">
                <label for="obs-star-search">Search Star (Name, Spectral, ID)</label>
                <input id="obs-star-search" type="text" placeholder="e.g. Sirius, M5, Betelgeuse..." autocomplete="off" />
              </div>
              <div class="field">
                <label>Canvas HR Tap Target</label>
                <div class="pill-row" id="obs-hr-tap-mode">
                  <button type="button" class="pill-btn active active-exact" data-hrtap="a">Tap: Star A</button>
                  <button type="button" class="pill-btn" data-hrtap="b">Tap: Star B</button>
                </div>
              </div>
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
              <button type="button" class="pill-btn" id="obs-sky-mode-pill" title="Toggle between 2D HR Diagram and orbitable 3D ICRS Celestial Sphere">3D Sky Sphere</button>
              <label class="toggle-chip" id="obs-sky-parallax-wrap" style="display:none;align-items:center;gap:5px;font-size:11.5px;" title="Separate catalog stars logarithmically by Gaia/HIP2 distance (Sun at origin)">
                <input id="obs-sky-parallax" type="checkbox" />
                <span>3D Parallax (pc)</span>
              </label>
              <button type="button" class="btn btn-sm" id="obs-sky-reset" style="display:none;">Reset Sky 3D</button>
              <span id="obs-star-badge"></span>
            </div>
            <div class="metric-grid" id="obs-star-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="obs-star-note" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-primary" id="obs-export-star">Export 1080&times;1920 Star Card</button>
              <button type="button" class="btn" id="obs-star-transit-btn">Visit Star in Transit &rarr;</button>
              <button type="button" class="btn" id="obs-star-evolve-btn">Evolve Star Mass &rarr;</button>
            </div>
            <div class="obs-xlink-row" id="obs-star-xlinks"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Star A vs. Star B Physical Comparison</h2>
              <span id="obs-cmp-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Why hot or massive stars burn out fast:</strong> Main-Sequence luminosity rises steeply (<span class="mono">L &propto; M<sup>3.5</sup></span>) so a 10 M<sub>&#9737;</sub> star burns hydrogen thousands of times faster than the Sun (<span class="mono">t<sub>MS</sub> &propto; M/L</span>).</li>
              <li><strong>Log-Scaled Radius Bars:</strong> visually compares <span class="mono">Sun (1 R<sub>&#9737;</sub>)</span>, Star A, and Star B across 5 orders of magnitude (white dwarf to red supergiant).</li>
            </ul>
            <div class="metric-grid" id="obs-star-cmp-metrics"></div>
            <div class="obs-radius-bars" id="obs-star-radius-bar"></div>
          </div>

          <details class="eq-details" id="obs-challenges-card">
            <summary>Quick Observatory Discovery Challenges (Predict-First &middot; 4 Offline Prompts)</summary>
            <div class="eq-body">
              <ul class="guide-points" style="margin-bottom:8px;">
                <li><strong>Predict before checking:</strong> pick an answer to verify live against RelativMap&rsquo;s catalog, uniform-disc transit math, diffraction limit, and <span class="mono">gr.js</span> horizon tides.</li>
              </ul>
              <div class="list-stack" id="obs-challenges-list"></div>
            </div>
          </details>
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
            <ul class="guide-points" style="margin-top:10px;">
              <li><strong>Lifecycle Playback (Qualitative):</strong> press <em>Play</em> to animate along both the <span class="mono">Log R</span> curve and the inset HR diagram + log-scaled star globe, or drag the scrub slider / tap canvas nodes. Auto-pauses when hidden or reduced-motion is enabled.</li>
            </ul>
            <div class="obs-scrub-row clock-controls">
              <button type="button" class="btn btn-sm btn-primary" id="obs-evo-play-btn">&#9654; Play</button>
              <button type="button" class="btn btn-sm" id="obs-evo-step-btn">Step &rarr;</button>
              <button type="button" class="btn btn-sm" id="obs-evo-reset-btn">Reset</button>
              <input id="obs-evo-scrub" type="range" min="0" max="400" step="1" value="100" aria-label="Scrub evolution lifecycle stage" />
            </div>
            <div class="metric-grid" id="obs-evo-metrics" style="margin-top:10px;"></div>
            <div class="callout warn" id="obs-evo-callout" style="margin-top:10px;"></div>
            <div class="callout" id="obs-evo-analog" style="margin-top:8px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-primary" id="obs-export-evo">Export 1080&times;1920 Evolution Card</button>
            </div>
          </div>
        </div>

        <div id="obs-panel-exoplanets" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Exoplanet Explorer &amp; System Orbits</h2>
              <button type="button" id="obs-exo-qbadge" class="badge-btn" title="Inspect catalog provenance &amp; uncertainties"></button>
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
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-primary" id="obs-exo-transit-btn">Plot System Voyage in Transit &rarr;</button>
              <button type="button" class="btn" id="obs-export-exo">Export 1080&times;1920 Exoplanet Card</button>
            </div>
            <div class="obs-xlink-row" id="obs-exo-xlinks"></div>
            <ul class="guide-points" style="margin-top:10px;">
              <li><strong>Orbit Playback (Kepler Rates):</strong> press <em>Play</em> to watch sibling planets advance at relative rates (<span class="mono">1/P</span>) and tap any orbiting planet dot above to focus it. Auto-pauses when hidden or reduced-motion is enabled.</li>
            </ul>
            <div class="obs-scrub-row clock-controls" id="obs-exo-orbit-bar">
              <button type="button" class="btn btn-sm btn-primary" id="obs-exo-play-btn">&#9654; Play Orbits</button>
              <button type="button" class="btn btn-sm" id="obs-exo-reset-btn">Reset</button>
              <button type="button" class="pill-btn active active-exact" data-exospd="1">1&times;</button>
              <button type="button" class="pill-btn" data-exospd="5">5&times;</button>
              <button type="button" class="pill-btn" data-exospd="20">20&times;</button>
            </div>
          </div>

          <div class="card" id="obs-exo-detect-card">
            <div class="card-header">
              <h2 class="card-title">Interactive Exoplanet Detection Lab</h2>
              <span id="obs-exo-detect-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Switch Transit vs. Radial Velocity:</strong> <em>Transit</em> computes exact uniform-disc overlap (<span class="mono">&Delta;F/F = (R<sub>p</sub>/R<sub>*</sub>)<sup>2</sup></span>, no fake limb darkening); <em>RV Wobble</em> plots Keplerian Doppler reflex (<span class="mono">K &prop; M<sub>p</sub> sin i</span>).</li>
              <li><strong>Honest Unmeasured States:</strong> RV-only worlds lack radii (Transit shows N/A); transit-only worlds without mass show RV N/A; pulsar timing planets omit optical main-sequence transits.</li>
            </ul>
            <div class="pill-row" id="obs-exo-detect-modes" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-detmode="transit">Transit Light-Curve (&Delta;F/F)</button>
              <button type="button" class="pill-btn" data-detmode="rv">Radial Velocity Wobble (K)</button>
            </div>
            <div id="obs-exo-transit-controls">
              <div class="field">
                <label for="obs-exo-impact">Impact Parameter b (units of R<sub>*</sub>): <span id="obs-exo-impact-lbl" class="mono">0.00</span></label>
                <input id="obs-exo-impact" type="range" min="0" max="125" step="5" value="0" />
              </div>
            </div>
            <div id="obs-exo-rv-controls" style="display:none;">
              <div class="field">
                <label for="obs-exo-incl">Orbital Inclination i: <span id="obs-exo-incl-lbl" class="mono">90&deg; (edge-on)</span></label>
                <input id="obs-exo-incl" type="range" min="0" max="90" step="1" value="90" />
              </div>
              <div class="pill-row" id="obs-exo-incl-pills" style="margin-top:6px;">
                <button type="button" class="pill-btn active active-exact" data-incl="90">90&deg; Edge-on</button>
                <button type="button" class="pill-btn" data-incl="60">60&deg;</button>
                <button type="button" class="pill-btn" data-incl="30">30&deg;</button>
                <button type="button" class="pill-btn" data-incl="0">0&deg; Face-on</button>
              </div>
            </div>
            <div class="obs-scrub-row">
              <span class="muted-note" style="font-size:11px;">Phase:</span>
              <input id="obs-exo-det-phase" type="range" min="-50" max="50" step="1" value="0" aria-label="Scrub transit or RV phase" />
              <span id="obs-exo-det-phase-lbl" class="mono" style="font-size:11px;">0.00</span>
            </div>
            <div class="canvas-stage exo-detect-stage pan-y-stage" style="margin-top:8px;">
              <canvas id="obs-exo-detect-canvas" aria-label="Interactive exoplanet transit light curve and radial velocity wobble chart"></canvas>
            </div>
            <div class="metric-grid" id="obs-exo-detect-metrics" style="margin-top:10px;"></div>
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
              <button type="button" id="obs-gal-qbadge" class="badge-btn" title="Inspect catalog provenance &amp; uncertainties"></button>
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
              <button type="button" class="btn" id="obs-gal-velocity-btn">Doppler Contrast in Velocity &rarr;</button>
              <button type="button" class="btn" id="obs-gal-atlas-btn">Observing Site in Atlas &rarr;</button>
              <button type="button" class="btn" id="obs-gal-verify-btn">Audit in Verify &rarr;</button>
              <button type="button" class="btn" id="obs-export-gal">Export 1080&times;1920 Galaxy Card</button>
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
            <div class="field" style="margin-bottom:8px;">
              <label for="obs-obs-ap-slider">Continuous Aperture Diameter D: <span id="obs-obs-ap-lbl" class="mono">2.40 m</span></label>
              <input id="obs-obs-ap-slider" type="range" min="0" max="1000" step="5" value="277" />
            </div>
            <div class="pill-row" style="margin-bottom:8px;">
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">
                <input id="obs-obs-etherington" type="checkbox" checked />
                <span>Apply Etherington D<sub>L</sub> = (1+z)<sup>2</sup> D<sub>A</sub> duality</span>
              </label>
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

        <div id="obs-panel-extremes" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Extreme Cosmic Objects Laboratory</h2>
              <button type="button" id="obs-ext-qbadge" class="badge-btn" title="Inspect catalog provenance &amp; uncertainties"></button>
            </div>
            <ul class="guide-points">
              <li><strong>Black Holes &amp; Compact Remnants:</strong> inspect Stellar BHs (<span class="mono">Cygnus X-1</span>, <span class="mono">GW150914</span>), IMBH, SMBHs (<span class="mono">Sgr A*</span>, <span class="mono">M87*</span>, <span class="mono">TON 618</span>), Pulsars, Magnetars (<span class="mono">SGR 1806-20</span>), and White Dwarfs (<span class="mono">Sirius B</span>).</li>
              <li><strong>Shared General Relativity Engine:</strong> Schwarzschild <span class="mono">r<sub>s</sub></span>, Kerr spin (<span class="mono">r<sub>+</sub></span>, prograde ISCO), horizon tidal forces (<span class="mono">2 m</span> human span), and compact-star surface redshift <span class="mono">z<sub>grav</sub></span> all compute directly from <span class="mono">gr.js</span>.</li>
            </ul>
            <div class="pill-row" id="obs-ext-filters" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-efilt="all">All Objects</button>
              <button type="button" class="pill-btn" data-efilt="stellar-bh">Stellar BH</button>
              <button type="button" class="pill-btn" data-efilt="imbh">IMBH</button>
              <button type="button" class="pill-btn" data-efilt="smbh">SMBH</button>
              <button type="button" class="pill-btn" data-efilt="pulsar">Pulsars</button>
              <button type="button" class="pill-btn" data-efilt="magnetar">Magnetars</button>
              <button type="button" class="pill-btn" data-efilt="white-dwarf">White Dwarfs</button>
            </div>
            <div class="field-grid">
              <div class="field">
                <label for="obs-ext-sel">Extreme Object</label>
                <select id="obs-ext-sel"></select>
              </div>
              <div class="field" id="obs-ext-spin-wrap">
                <label for="obs-ext-spin">Kerr Probe Spin &chi; (Black Holes): <span id="obs-ext-spin-lbl" class="mono">0.000</span></label>
                <input id="obs-ext-spin" type="range" min="0" max="998" step="10" value="0" />
              </div>
            </div>
            <div class="pill-row" style="margin-top:8px;">
              <span id="obs-ext-badge"></span>
              <label class="toggle-chip" id="obs-ext-acc-wrap" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">
                <input id="obs-ext-accretion" type="checkbox" />
                <span>Illustrative Accretion Glow (NOT GRMHD)</span>
              </label>
            </div>
            <div class="metric-grid" id="obs-ext-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="obs-ext-note" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-primary" id="obs-ext-gravity-btn">Open BH / Compact Scale in Gravity &rarr;</button>
              <button type="button" class="btn" id="obs-export-ext">Export 1080&times;1920 Compact Card</button>
            </div>
            <div class="obs-xlink-row" id="obs-ext-xlinks"></div>
          </div>
        </div>

        <div id="obs-panel-multimessenger" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Multi-Messenger Event Matrix</h2>
              <button type="button" id="obs-mm-qbadge" class="badge-btn" title="Inspect catalog provenance &amp; uncertainties"></button>
            </div>
            <ul class="guide-points">
              <li><strong>Explore 5 Landmark Events:</strong> inspect Gravitational Waves, Neutrinos, and 6 EM bands (<span class="mono">Gamma</span> to <span class="mono">Radio</span>) for <span class="mono">GW170817</span>, <span class="mono">SN 1987A</span>, <span class="mono">TXS 0506+056</span>, <span class="mono">GW150914</span>, and <span class="mono">Crab</span>.</li>
              <li><strong>Explicit Non-Detections:</strong> tap any channel tile to see whether silence came from pre-LIGO history (<span class="mono">SN 1987A</span>), off-axis jets, or pure vacuum black-hole mergers (<span class="mono">GW150914</span>).</li>
            </ul>
            <div class="field">
              <label for="obs-mm-event">Multi-Messenger Event</label>
              <select id="obs-mm-event"></select>
            </div>
            <div class="pill-row" id="obs-mm-channels" style="margin-top:10px;"></div>
            <div class="callout" id="obs-mm-channel-detail" style="margin-top:10px;"></div>
            <div class="callout sr" id="obs-mm-summary" style="margin-top:8px;"></div>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-primary" id="obs-export-mm">Export 1080&times;1920 Event Card</button>
            </div>
            <div class="obs-xlink-row" id="obs-mm-xlinks"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Photon Messenger Energy Lab (<span class="mono">E = h&nu; = hc/&lambda;</span>)</h2>
              <span id="obs-mm-photon-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Exact SI Vacuum Conversion:</strong> choose a canonical astronomy messenger band or enter any wavelength in meters to inspect exact frequency (<span class="mono">Hz</span>), photon energy (<span class="mono">eV</span> &amp; <span class="mono">J</span>), and band classification.</li>
            </ul>
            <div class="pill-row" id="obs-mm-wave-pills" style="margin-bottom:8px;">
              <button type="button" class="pill-btn" data-wave="0.21106">21 cm HI Radio</button>
              <button type="button" class="pill-btn" data-wave="0.0013">1.3 mm EHT</button>
              <button type="button" class="pill-btn active active-exact" data-wave="6.5628e-7">H-&alpha; 656.3 nm</button>
              <button type="button" class="pill-btn" data-wave="1.2157e-7">Lyman-&alpha; UV</button>
              <button type="button" class="pill-btn" data-wave="2.48e-10">5 keV X-Ray</button>
              <button type="button" class="pill-btn" data-wave="1.24e-12">1 MeV Gamma</button>
              <button type="button" class="pill-btn" data-wave="1.127e-21">1.1 PeV LHAASO</button>
            </div>
            <div class="field">
              <label for="obs-mm-wave-input">Wavelength &lambda; (meters)</label>
              <input id="obs-mm-wave-input" type="text" value="6.5628e-7" />
            </div>
            <div class="metric-grid" id="obs-mm-photon-metrics" style="margin-top:10px;"></div>
          </div>
        </div>

        <div id="obs-panel-datapacks" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Bundled Scientific Catalog Attribution</h2>
              <span class="badge-btn" style="pointer-events:none;border-color:#2DD4BF;color:#2DD4BF;">OFFLINE SEED</span>
            </div>
            <ul class="guide-points">
              <li><strong>Zero Network Dependencies:</strong> all 74 curated stars, exoplanets, galaxies, compact extremes, and multi-messenger records ship inside the offline app bundle with explicit catalog releases and licenses.</li>
            </ul>
            <div class="list-stack" id="obs-dp-manifests"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Custom Local Data Packs &amp; ADQL Query Builder</h2>
            </div>
            <ul class="guide-points">
              <li><strong>Import JSON Packs Offline:</strong> load custom star/exoplanet JSON packs (e.g. exported TAP/ADQL table JSON) directly into your device&rsquo;s IndexedDB <span class="mono">datasets</span> store, or add the built-in solar-neighborhood demo pack.</li>
              <li><strong>Include in Backups:</strong> imported packs are automatically bundled inside <em>Verify &rarr; Full Workspace Backup</em>.</li>
            </ul>
            <div class="btn-row" style="margin-bottom:10px;">
              <button type="button" class="btn btn-primary" id="obs-dp-import-btn">Import Catalog JSON</button>
              <button type="button" class="btn" id="obs-dp-demo-btn">Add Sample Mini-Pack</button>
              <input id="obs-dp-file" type="file" accept=".json,application/json" style="display:none;" />
            </div>
            <div class="list-stack" id="obs-dp-user-list"></div>
            <div class="field" style="margin-top:12px;">
              <label for="obs-dp-query-sel">Copy-Ready Offline ADQL / TAP Query Template</label>
              <select id="obs-dp-query-sel">
                <option value="exoplanets">NASA Exoplanet Archive (pscomppars — Top 25 Confirmed)</option>
                <option value="gaia">Gaia DR3 (gaiadr3.gaia_source — Nearby Bright Stars &lt; 10 pc)</option>
              </select>
            </div>
            <pre id="obs-dp-query-out" class="mono" style="margin-top:8px;padding:10px;border-radius:8px;background:rgba(8,16,28,0.85);border:1px solid rgba(148,163,184,0.2);font-size:11px;white-space:pre-wrap;overflow-x:auto;"></pre>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm" id="obs-dp-copy-query">Copy ADQL Query</button>
            </div>
            <details class="eq-details" id="obs-dp-schema-preview" style="margin-top:10px;">
              <summary>Offline JSON Pack Schema Preview</summary>
              <div class="eq-body">
                <pre class="mono" style="font-size:10.5px;white-space:pre-wrap;margin:0;">{
  "datasetId": "my-custom-pack",
  "name": "Local Star or Exoplanet Pack",
  "sourceOrg": "Author / Catalog Release",
  "releaseVersion": "1.0",
  "category": "stars | exoplanets | galaxies",
  "records": [{ "name": "Barnard Star", "dist_pc": 1.828 }]
}</pre>
              </div>
            </details>
          </div>
        </div>
      </div>
    </div>
  `;

  const subtabsRow = container.querySelector('.subtab-row.wrap-5');
  const viewportWrap = container.querySelector('#obs-viewport-stage-wrap');
  const controlsStack = container.querySelector('#obs-controls-stack');
  const canvas = container.querySelector('#obs-canvas');
  const renderer = createObservatoryRenderer(canvas);
  const exoDetectCanvas = container.querySelector('#obs-exo-detect-canvas');
  const exoDetectRenderer = exoDetectCanvas ? createExoDetectionRenderer(exoDetectCanvas) : null;
  const exoPlayBtn = container.querySelector('#obs-exo-play-btn');
  const exoImpactSlider = container.querySelector('#obs-exo-impact');
  const exoImpactLbl = container.querySelector('#obs-exo-impact-lbl');
  const exoInclSlider = container.querySelector('#obs-exo-incl');
  const exoInclLbl = container.querySelector('#obs-exo-incl-lbl');
  const exoDetPhaseSlider = container.querySelector('#obs-exo-det-phase');
  const exoDetPhaseLbl = container.querySelector('#obs-exo-det-phase-lbl');
  const exoTransitControls = container.querySelector('#obs-exo-transit-controls');
  const exoRvControls = container.querySelector('#obs-exo-rv-controls');
  const starsPanel = container.querySelector('#obs-panel-stars');
  const evoPanel = container.querySelector('#obs-panel-evolution');
  const exoPanel = container.querySelector('#obs-panel-exoplanets');
  const galPanel = container.querySelector('#obs-panel-galaxies');
  const extPanel = container.querySelector('#obs-panel-extremes');
  const mmPanel = container.querySelector('#obs-panel-multimessenger');
  const dpPanel = container.querySelector('#obs-panel-datapacks');
  const starASel = container.querySelector('#obs-star-a');
  const starBSel = container.querySelector('#obs-star-b');
  const starSearchInput = container.querySelector('#obs-star-search');
  const tracksChk = container.querySelector('#obs-hr-tracks');
  const handoffBanner = container.querySelector('#obs-handoff-banner');
  const bannerTitle = container.querySelector('#obs-banner-title');
  const bannerBody = container.querySelector('#obs-banner-body');
  const evoMassSlider = container.querySelector('#obs-evo-mass');
  const evoMassLbl = container.querySelector('#obs-evo-mass-lbl');
  const evoStagePills = container.querySelector('#obs-evo-stage-pills');
  const evoPlayBtn = container.querySelector('#obs-evo-play-btn');
  const evoScrub = container.querySelector('#obs-evo-scrub');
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
  const obsApSlider = container.querySelector('#obs-obs-ap-slider');
  const obsApLbl = container.querySelector('#obs-obs-ap-lbl');
  const obsEthChk = container.querySelector('#obs-obs-etherington');
  const extAccWrap = container.querySelector('#obs-ext-acc-wrap');
  const extAccChk = container.querySelector('#obs-ext-accretion');
  const extSel = container.querySelector('#obs-ext-sel');
  const extSpinSlider = container.querySelector('#obs-ext-spin');
  const extSpinLbl = container.querySelector('#obs-ext-spin-lbl');
  const extSpinWrap = container.querySelector('#obs-ext-spin-wrap');
  const mmEventSel = container.querySelector('#obs-mm-event');
  const mmWaveInput = container.querySelector('#obs-mm-wave-input');
  const dpQuerySel = container.querySelector('#obs-dp-query-sel');
  const dpQueryOut = container.querySelector('#obs-dp-query-out');
  const dpFileInput = container.querySelector('#obs-dp-file');
  const visualCallout = container.querySelector('#obs-visual-callout');

  let activeSub = 'stars'; // 'stars' | 'evolution' | 'exoplanets' | 'galaxies' | 'extremes' | 'multimessenger' | 'datapacks'
  let starFilter = 'all';
  let starQuery = '';
  let hrTapTarget = 'a';
  let showTracks = true;
  let starViewMode = 'hr'; // 'hr' | 'sky'
  let skyParallaxDepth = false;
  let syncingObsLayers = false;
  let lastObsStarSnap = null;
  let explainRev = 0;
  let lastObsEvoSnap = null;
  let lastObsExoSnap = null;
  let lastObsGalSnap = null;
  let lastObsExtSnap = null;
  let lastObsMmSnap = null;

  const obsLayerManager = createLayerManager([
    {
      id: 'hr-diagram',
      label: 'Hertzsprung–Russell Diagram',
      description: 'Plot catalog stars by effective temperature T_eff (cool right) vs luminosity L_☉.',
      dataSource: 'ESA Gaia DR3 / HIP2 / IAU',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'stars-canvas',
      defaultActive: true,
    },
    {
      id: 'celestial-sphere',
      label: 'ICRS J2000 Celestial Sphere',
      description: 'All-sky RA/Dec projection of Gaia/HIP2 catalog stars + angular separation A↔B.',
      dataSource: 'ICRS J2000 RA/Dec Coordinates',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'stars-canvas',
      defaultActive: false,
    },
    {
      id: 'hr-tracks',
      label: 'Theoretical ZAMS & Post-MS Tracks',
      description: 'Dashed qualitative stellar models drawn separately from measured catalog points.',
      dataSource: 'Qualitative Stellar Theory Schematic',
      tier: 'EDUCATIONAL_VISUAL',
      defaultActive: true,
    },
    {
      id: 'sky-grid',
      label: 'Celestial Grid & Ecliptic Plane',
      description: 'RA/Dec meridian parallels and tilted 23.4° ecliptic schematic on sky sphere.',
      dataSource: 'IAU Equator & Ecliptic Geometry',
      tier: 'EXACT_MODEL',
      defaultActive: true,
      opacityAdjustable: true,
      defaultOpacity: 0.25,
    },
    {
      id: 'accretion-glow',
      label: 'Accretion Disk Glow (Extremes L5)',
      description: 'Illustrative luminous disk overlay on black hole extreme objects.',
      dataSource: 'Educational Accretion Visual',
      tier: 'EDUCATIONAL_VISUAL',
      defaultActive: false,
    },
  ]);

  function setObsLayerSafe(id, active) {
    syncingObsLayers = true;
    try {
      obsLayerManager.setActive(id, active);
    } finally {
      syncingObsLayers = false;
    }
  }

  const obsExperimentManager = createExperimentStateManager({
    workspace: 'observatory',
    presets: [
      {
        id: 'betelgeuse-rigel',
        label: 'Betelgeuse vs Rigel (Sky + HR)',
        description: 'Compare cool red supergiant vs hot blue supergiant + their Orion angular separation.',
        tier: 'EXACT_MODEL',
        params: { sub: 'stars', starA: 'betelgeuse', starB: 'rigel', starViewMode: 'sky' },
      },
      {
        id: 'massive-star-sn',
        label: '20 M☉ Supergiant Collapse',
        description: 'Track rapid O-star helium burning to supernova & compact remnant qualitatively.',
        tier: 'EDUCATIONAL_VISUAL',
        params: { sub: 'evolution', massSolar: 20, stageIdx: 3 },
      },
      {
        id: 'trappist1-transit',
        label: 'TRAPPIST-1e Transit & Insolation',
        description: 'Inspect deep ~4,900 ppm red-dwarf transit dip and non-habitability flux caveats.',
        tier: 'WEAK_FIELD_APPROX',
        params: { sub: 'exoplanets', planetId: 'trappist-1-e', detMode: 'transit' },
      },
      {
        id: 'm87-eht-kerr',
        label: 'M87* EHT Shadow (Spin χ = 0.90)',
        description: '6.5 billion solar-mass Kerr black hole Horizon r_+ and prograde ISCO vs 2 m tides.',
        tier: 'EXACT_MODEL',
        params: { sub: 'extremes', extremeId: 'm87-star-ext', spinChi: 0.9, accretion: true },
      },
    ],
  });
  let evoMassSolar = 1.0;
  let evoStageIdx = 1;
  let evoProgress = 1.0;
  let evoRafId = null;
  let evoLastTs = 0;
  let evoPlaying = false;
  let exoSizeFilter = 'all';
  let exoMethodFilter = 'all';
  let exoQuery = '';
  let exoCompareId = 'kepler-186-f';
  let exoBondAlbedo = 0.3;
  let exoPlaying = false;
  let exoRafId = null;
  let exoLastTs = 0;
  let exoTimeDays = 0;
  let exoSpeedMult = 1;
  let exoDetectMode = 'transit'; // 'transit' | 'rv'
  let exoImpactParam = 0;
  let exoInclDeg = 90;
  let exoDetectPhase = 0; // transit: [-0.5..0.5]; rv: [0..1]
  let galFilter = 'all';
  let galCompareId = 'andromeda-m31';
  let obsAperture_m = 2.4;
  let obsApertureLabel = 'HST 2.4 m';
  let obsWavelength_nm = 550;
  let obsUseEtherington = true;
  let extFilter = 'all';
  let extSpinOverride = null;
  let extShowAccretion = false;
  let mmChannelKey = 'gw';
  const AP_MIN = 0.007;
  const AP_MAX = 10000000;
  const sliderToAp = (s) => AP_MIN * Math.pow(AP_MAX / AP_MIN, s / 1000);
  const apToSlider = (d) => Math.round((1000 * Math.log(Math.max(AP_MIN, Math.min(AP_MAX, d)) / AP_MIN)) / Math.log(AP_MAX / AP_MIN));
  const formatApLabel = (d) => {
    if (d >= 1000) return `${(d / 1000).toFixed(0)} km`;
    if (d >= 1) return `${d.toFixed(d >= 10 ? 1 : 2)} m`;
    return `${(d * 1000).toFixed(1)} mm`;
  };
  let mmWavelength_m = 6.5628e-7;
  let cachedUserPacks = [];
  let dpLoadedOnce = false;
  let lastIntentSeq = 0;
  let activeQBadgeInspector = {
    stars: null,
    exoplanets: null,
    galaxies: null,
    extremes: null,
    multimessenger: null,
  };
  let pointerDownPt = null;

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

  function openCatalogProvenance(kind, record, fallbackRes) {
    if (!record) return;
    const dqMeta = engine.accuracy.DATA_QUALITY_META[record.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    inspector.openScienceResult(`${record.name || record.id} (${dqMeta.label})`, {
      tier: fallbackRes?.tier ?? 'EXACT_MODEL',
      representation: fallbackRes?.representation ?? 'MEASUREMENT',
      unit: fallbackRes?.unit ?? 'catalog',
      model: `${kind}:${record.id}`,
      levelTitle: `${dqMeta.label} · ${record.catalogId || record.discoveryMethod || record.category || kind}`,
      formula: fallbackRes?.formula ?? 'Direct catalog entry / derived astrophysics diagnostics',
      variables: fallbackRes?.variables ?? 'See record telemetry in panel',
      constantsUsed: fallbackRes?.constantsUsed ?? 'IAU 2015 / CODATA 2022',
      assumptions: `${record.note || record.summary || ''} ${fallbackRes?.assumptions || ''}`.trim(),
      validRange: fallbackRes?.validRange ?? 'Catalog entry epoch & reported uncertainties',
      numericalMethod: dqMeta.description,
      uncertainty: record.distance_err_pc
        ? `Distance ±${record.distance_err_pc} pc; ${record.ageType || 'see source paper'}`
        : record.massUncertainty_solar
          ? `Mass ±${record.massUncertainty_solar} M☉`
          : 'See primary catalog reference for per-field errors',
      sourceRef: record.sourceRef || 'data/observatory-catalog.json',
      approximationNote: record.note || record.summary || dqMeta.description,
    });
  }

  function renderCrossLinks(slotEl, links) {
    if (!slotEl) return;
    slotEl.innerHTML = '';
    links.forEach((lk) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      btn.dataset.xlink = lk.id;
      btn.textContent = lk.label;
      btn.addEventListener('click', () => {
        if (lk.targetSub === 'stars') {
          starFilter = 'all';
          starQuery = '';
          if (starSearchInput) starSearchInput.value = '';
          container.querySelectorAll('#obs-star-filters [data-sfilt]').forEach((b) => {
            b.className = `pill-btn ${b.dataset.sfilt === 'all' ? 'active active-exact' : ''}`;
          });
          engine.bus.publish({ obsStarId: lk.objectId });
        } else if (lk.targetSub === 'exoplanets') {
          exoSizeFilter = 'all';
          exoMethodFilter = 'all';
          exoQuery = '';
          if (exoSearchInput) exoSearchInput.value = '';
          if (exoMethodSel) exoMethodSel.value = 'all';
          engine.bus.publish({ obsPlanetId: lk.objectId });
        } else if (lk.targetSub === 'extremes') {
          extFilter = 'all';
          extSpinOverride = null;
          container.querySelectorAll('#obs-ext-filters [data-efilt]').forEach((b) => {
            b.className = `pill-btn ${b.dataset.efilt === 'all' ? 'active active-exact' : ''}`;
          });
          engine.bus.publish({ obsExtremeId: lk.objectId });
        } else if (lk.targetSub === 'multimessenger') {
          engine.bus.publish({ obsEventId: lk.objectId });
        }
        switchSub(lk.targetSub);
      });
      slotEl.appendChild(btn);
    });
  }

  function filteredStars() {
    const q = starQuery.trim().toLowerCase();
    return stars.filter((s) => {
      if (starFilter === 'ms' && !(s.luminosityClass.includes('Main Sequence') || s.luminosityClass.includes('Subgiant'))) return false;
      if (starFilter === 'giant' && !(s.luminosityClass.includes('Giant') && !s.luminosityClass.includes('Supergiant'))) return false;
      if (starFilter === 'supergiant' && !s.luminosityClass.includes('Supergiant')) return false;
      if (starFilter === 'wd' && !s.luminosityClass.includes('White Dwarf')) return false;
      if (q) {
        const hay = `${s.name} ${s.spectralClass} ${s.catalogId} ${s.luminosityClass}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function populateStarDropdowns(starAId, starBId) {
    const raw = filteredStars();
    const list = raw.length > 0 ? raw : stars;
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
    const dmA = engine.astrophysics.magnitudeDistanceModulus({
      distance_pc: starA.distance_pc,
      distance_err_pc: starA.distance_err_pc ?? null,
      absMag: starA.absMag_V,
    });

    const sbB = engine.astrophysics.stefanBoltzmannLuminosity({ radius_solar: starB.radius_solar, teff_K: starB.teff_K });
    const grB = engine.astrophysics.stellarSurfaceGravityAndDensity({ mass_solar: starB.mass_solar, radius_solar: starB.radius_solar });
    const lifeA = starA.mass_solar >= 0.08 ? engine.astrophysics.mainSequenceLifetimeEstimate({ mass_solar: starA.mass_solar, luminosity_solar: starA.luminosity_solar }) : null;

    const dqMeta = engine.accuracy.DATA_QUALITY_META[starA.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadgeEl = container.querySelector('#obs-star-qbadge');
    qBadgeEl.textContent = dqMeta.label;
    qBadgeEl.style.borderColor = dqMeta.colorHex;
    qBadgeEl.style.color = dqMeta.colorHex;
    activeQBadgeInspector.stars = () => openCatalogProvenance('star', starA, sbA);

    const sbRatio = starA.luminosity_solar > 0 ? sbA.value.luminosity_solar / starA.luminosity_solar : 1;
    const hasLumGap = Math.abs(Math.log10(Math.max(1e-6, sbRatio))) > 0.25;
    const lumNote = hasLumGap
      ? `<br /><strong style="color:var(--color-warn);">Catalog vs. Stefan–Boltzmann Note:</strong> Pure blackbody <span class="mono">4πR²σT⁴</span> gives <span class="mono">${fmtSciSolar(sbA.value.luminosity_solar, 'L☉')}</span> vs. catalog <span class="mono">${fmtSciSolar(starA.luminosity_solar, 'L☉')}</span> (ratio <span class="mono">${sbRatio.toFixed(2)}×</span>) — preserved verbatim from cited source; non-blackbody UV/line-blanketing or radius-epoch mismatch can cause this offset.`
      : '';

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
      makeMetricCard(
        'Distance & Brightness',
        starA.id === 'sun' ? '1.000 AU (Sun)' : `${starA.distance_pc.toFixed(2)} pc (${distLy.toFixed(2)} ly)`,
        `V=${starA.appMag_V} · M_V=${starA.absMag_V} (d-mod=${dmA.value.appMag.toFixed(2)}${dmA.value.distanceModulusErr ? ` ± ${dmA.value.distanceModulusErr.toFixed(2)}` : ''})`,
        'exact',
        dmA,
      ),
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
    container.querySelector('#obs-star-note').innerHTML = `<strong>[${escapeHtml(dqMeta.label)}]</strong> ${escapeHtml(starA.name)} (<span class="mono">${escapeHtml(starA.catalogId)}${errStr}</span>): ${escapeHtml(starA.note)}${lumNote}<br /><span class="muted-note">Ref: ${escapeHtml(starA.sourceRef)}</span>`;
    renderCrossLinks(
      container.querySelector('#obs-star-xlinks'),
      getInternalCrossLinks({ kind: 'star', id: starA.id, exoplanets }),
    );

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
    const rBarEl = container.querySelector('#obs-star-radius-bar');
    if (rBarEl) {
      const rPct = (rSol) => Math.max(4, Math.min(100, ((Math.log10(Math.max(0.005, rSol)) + 2.3) / 5.5) * 100));
      rBarEl.innerHTML = [
        { label: 'Sun (Ref)', r: 1.0, col: '#94A3B8' },
        { label: `A: ${starA.name.split(' (')[0]}`, r: starA.radius_solar, col: '#2DD4BF' },
        { label: `B: ${starB.name.split(' (')[0]}`, r: starB.radius_solar, col: '#F59E0B' },
      ]
        .map(
          (row) => `<div class="obs-rbar-row"><span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(row.label)}</span><div class="obs-rbar-track"><div class="obs-rbar-fill" style="width:${rPct(row.r).toFixed(1)}%;background:${row.col};"></div></div><span class="mono">${fmtSciSolar(row.r, 'R☉')}</span></div>`,
        )
        .join('');
    }

    if (activeSub === 'stars') {
      const obsStage = container.querySelector('#obs-viewport-stage-wrap .canvas-stage');
      obsStage?.classList?.toggle('pan-y-stage', starViewMode !== 'sky');
      const skyPillBtn = container.querySelector('#obs-sky-mode-pill');
      const skyParallaxWrap = container.querySelector('#obs-sky-parallax-wrap');
      const skyResetBtn = container.querySelector('#obs-sky-reset');
      if (skyPillBtn) skyPillBtn.className = `pill-btn ${starViewMode === 'sky' ? 'active active-exact' : ''}`;
      if (skyParallaxWrap) skyParallaxWrap.style.display = starViewMode === 'sky' ? 'inline-flex' : 'none';
      if (skyResetBtn) skyResetBtn.style.display = starViewMode === 'sky' ? 'inline-flex' : 'none';
      const hasSkyA = Number.isFinite(starA.ra_deg) && Number.isFinite(starA.dec_deg);
      const hasSkyB = Number.isFinite(starB.ra_deg) && Number.isFinite(starB.dec_deg);
      let sepNote = '';
      if (hasSkyA && hasSkyB) {
        const d1 = (starA.dec_deg * Math.PI) / 180;
        const d2 = (starB.dec_deg * Math.PI) / 180;
        const da = ((starA.ra_deg - starB.ra_deg) * Math.PI) / 180;
        const angSep = (Math.acos(Math.max(-1, Math.min(1, Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(da)))) * 180) / Math.PI;
        sepNote = ` Angular sep ${angSep.toFixed(2)}°.`;
      }
      visualCallout.className = 'callout exact';
      visualCallout.innerHTML = starViewMode === 'sky'
        ? `<strong>Celestial Sphere (ICRS J2000):</strong> <strong>${escapeHtml(starA.name)}</strong> (${hasSkyA ? `RA ${(starA.ra_deg / 15).toFixed(2)}h, Dec ${starA.dec_deg.toFixed(1)}°` : 'Solar System'}) vs. <strong>${escapeHtml(starB.name)}</strong>.${escapeHtml(sepNote)} Drag to orbit 3D sphere or pinch-zoom.`
        : `<strong>HR Diagram Selection:</strong> <strong>${escapeHtml(starA.name)}</strong> (${escapeHtml(starA.spectralClass)}, <span class="mono">${starA.teff_K} K</span>) vs. <strong>${escapeHtml(starB.name)}</strong> (${escapeHtml(starB.spectralClass)}, <span class="mono">${starB.teff_K} K</span>).`;
      renderer.setState({
        mode: starViewMode === 'sky' ? 'sky' : 'hr',
        stars,
        starAId: starA.id,
        starBId: starB.id,
        showTracks,
        showSkyGrid: obsLayerManager.isActive('sky-grid'),
        showEcliptic: obsLayerManager.isActive('sky-grid'),
        showParallaxDepth: skyParallaxDepth,
        gridOpacity: obsLayerManager.getOpacity('sky-grid'),
      });
    }
    lastObsStarSnap = {
      starAName: starA.name,
      starBName: starB.name,
      massSolarA: starA.mass_solar,
      radiusSolarA: starA.radius_solar,
      lumSbA: sbA.value.luminosity_solar,
      lumCatA: starA.luminosity_solar,
      distPcA: starA.distance_pc,
      distErrPcA: starA.distance_err_pc ?? 0,
      teffA: starA.teff_K,
      logGA: grA.value.logG_cgs,
      teffB: starB.teff_K,
      lumSbB: sbB.value.luminosity_solar,
      dModA: dmA.value.distanceModulus,
    };
    if (activeSub === 'stars') syncObsAdaptive();
  }

  function prefersReducedMotion() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function stopEvoPlayback() {
    evoPlaying = false;
    if (evoRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(evoRafId);
    }
    evoRafId = null;
    evoLastTs = 0;
    if (evoPlayBtn) evoPlayBtn.innerHTML = '&#9654; Play';
  }

  function startEvoPlayback() {
    const track = engine.astrophysics.stellarEvolutionTrack(evoMassSolar).value;
    const maxP = Math.max(0, track.stages.length - 1);
    if (prefersReducedMotion()) {
      evoStageIdx = Math.min(maxP, evoStageIdx + 1);
      evoProgress = evoStageIdx;
      updateEvolution();
      toast?.('Reduced motion active: stepped to next stage.');
      return;
    }
    if (evoProgress >= maxP - 0.01) {
      evoProgress = 0;
      evoStageIdx = 0;
    }
    evoPlaying = true;
    if (evoPlayBtn) evoPlayBtn.textContent = '⏸ Pause';
    evoLastTs = 0;
    const tick = (ts) => {
      if (!evoPlaying || activeSub !== 'evolution') {
        stopEvoPlayback();
        return;
      }
      if (!evoLastTs) evoLastTs = ts;
      const dt = Math.min(0.1, Math.max(0, (ts - evoLastTs) / 1000));
      evoLastTs = ts;
      evoProgress += dt * 0.55;
      if (evoProgress >= maxP) {
        evoProgress = maxP;
        evoStageIdx = maxP;
        stopEvoPlayback();
        updateEvolution();
        return;
      }
      const nextIdx = Math.round(evoProgress);
      if (nextIdx !== evoStageIdx) {
        evoStageIdx = nextIdx;
        updateEvolution();
      } else {
        if (evoScrub) evoScrub.value = String(Math.round(evoProgress * 100));
        renderer.setState({ evoProgress, evoStageIdx });
      }
      evoRafId = requestAnimationFrame(tick);
    };
    evoRafId = requestAnimationFrame(tick);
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
    const maxStage = Math.max(0, track.stages.length - 1);
    if (evoStageIdx > maxStage) evoStageIdx = maxStage;
    evoProgress = Math.max(0, Math.min(maxStage, evoPlaying ? evoProgress : evoStageIdx));
    if (evoScrub) {
      evoScrub.max = String(maxStage * 100);
      evoScrub.value = String(Math.round(evoProgress * 100));
    }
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
        stopEvoPlayback();
        evoStageIdx = idx;
        evoProgress = idx;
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

    const nearestCatalog = stars.reduce((best, s) =>
      Math.abs(Math.log(Math.max(0.03, s.mass_solar) / evoMassSolar)) <
      Math.abs(Math.log(Math.max(0.03, best.mass_solar) / evoMassSolar))
        ? s
        : best,
    stars[0]);
    const analogEl = container.querySelector('#obs-evo-analog');
    if (analogEl && nearestCatalog) {
      analogEl.innerHTML = `<strong>Nearest Catalog Star by Mass:</strong> <strong>${escapeHtml(nearestCatalog.name)}</strong> (${nearestCatalog.mass_solar} M<sub>&#9737;</sub>, ${escapeHtml(nearestCatalog.spectralClass)}, ${nearestCatalog.teff_K} K).`;
    }

    if (activeSub === 'evolution') {
      visualCallout.className = 'callout warn';
      visualCallout.innerHTML = `<strong>Evolutionary Trajectory:</strong> Step ${evoStageIdx + 1}/${track.stages.length} (<strong>${escapeHtml(stage.phase)}</strong>) along a simplified qualitative pathway (not a Henyey 1D stellar evolution solver).`;
      renderer.setState({
        mode: 'evolution',
        stars,
        evoTrack: track,
        evoStageIdx,
        evoProgress,
      });
    }
    lastObsEvoSnap = {
      massSolar: track.initialMass_solar,
      phase: stage.phase,
      remnant: track.remnant,
      ageLabel: stage.ageLabel || '—',
      rSolar: stage.rSolar,
      logR: Number.isFinite(stage.logR_solar) ? stage.logR_solar : Math.log10(Math.max(1e-4, stage.rSolar || 1)),
    };
    if (activeSub === 'evolution') syncObsAdaptive();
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

  function stopExoPlayback() {
    exoPlaying = false;
    if (exoRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(exoRafId);
    }
    exoRafId = null;
    exoLastTs = 0;
    if (exoPlayBtn) exoPlayBtn.innerHTML = '&#9654; Play Orbits';
  }

  function startExoPlayback() {
    if (prefersReducedMotion()) {
      exoTimeDays += 1.0;
      exoDetectPhase = exoDetectMode === 'rv' ? (exoDetectPhase + 0.15) % 1 : ((exoDetectPhase + 0.65) % 1) - 0.5;
      updateExoplanets();
      toast?.('Reduced motion active: stepped orbits forward.');
      return;
    }
    exoPlaying = true;
    if (exoPlayBtn) exoPlayBtn.textContent = '⏸ Pause Orbits';
    exoLastTs = 0;
    const tick = (ts) => {
      if (!exoPlaying || activeSub !== 'exoplanets') {
        stopExoPlayback();
        return;
      }
      if (!exoLastTs) exoLastTs = ts;
      const dt = Math.min(0.1, Math.max(0, (ts - exoLastTs) / 1000));
      exoLastTs = ts;
      const pA = engine.astrophysics.getExoplanet(engine.bus.getSnapshot().obsPlanetId) ?? exoplanets[0];
      const basePeriod = Math.max(0.5, Number(pA?.period_days) || 6);
      // One active-planet orbit takes ~8 s at 1x speed
      const dPhase = dt * 0.125 * exoSpeedMult;
      exoTimeDays += dPhase * basePeriod;
      if (exoDetectMode === 'rv') {
        exoDetectPhase = (exoDetectPhase + dPhase) % 1;
        if (exoDetPhaseSlider) exoDetPhaseSlider.value = String(Math.round((exoDetectPhase - 0.5) * 100));
      } else {
        exoDetectPhase = ((exoDetectPhase + 0.5 + dPhase) % 1) - 0.5;
        if (exoDetPhaseSlider) exoDetPhaseSlider.value = String(Math.round(exoDetectPhase * 100));
      }
      if (exoDetPhaseLbl) exoDetPhaseLbl.textContent = exoDetectPhase.toFixed(2);
      renderer.setState({ exoTimeDays });
      exoDetectRenderer?.setState({ phase: exoDetectPhase });
      exoRafId = requestAnimationFrame(tick);
    };
    exoRafId = requestAnimationFrame(tick);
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
    const isPulsarA = pA.insolation_earth === null || pA.discoveryMethod === 'Pulsar Timing';
    const isPulsarB = pB.insolation_earth === null || pB.discoveryMethod === 'Pulsar Timing';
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
      isPulsarHost: isPulsarA,
    });
    const kepB = engine.astrophysics.keplerianExoplanetMetrics({
      starMass_solar: pB.hostMass_solar,
      starRadius_solar: pB.hostRadius_solar,
      starTeff_K: pB.hostTeff_K,
      semiMajorAxis_au: pB.semiMajorAxis_au,
      planetRadius_rearth: pB.planetRadius_rearth,
      planetMass_mearth: pB.planetMass_mearth,
      bondAlbedo: exoBondAlbedo,
      isPulsarHost: isPulsarB,
    });

    const dqMeta = engine.accuracy.DATA_QUALITY_META[pA.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadge = container.querySelector('#obs-exo-qbadge');
    qBadge.textContent = `${dqMeta.label} (${list.length}/${exoplanets.length})`;
    qBadge.style.borderColor = dqMeta.colorHex;
    qBadge.style.color = dqMeta.colorHex;
    activeQBadgeInspector.exoplanets = () => openCatalogProvenance('exoplanet', pA, kepA);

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
      makeMetricCard('Insolation & Equil. T_eq', isPulsarA ? 'N/A — Pulsar wind' : `${kepA.value.insolation_earth.toFixed(2)} S⊕`, isPulsarA ? 'N/A — Non-blackbody pulsar host' : `T_eq(A=${exoBondAlbedo.toFixed(2)}) = ${Math.round(kepA.value.teq_K)} K`, isPulsarA ? 'warn' : 'gr', kepA),
      makeMetricCard('Discovery & Distance', `${pA.discoveryMethod} (${pA.discoveryYear})`, `CONFIRMED · ${pA.distance_pc.toFixed(1)} pc (${distLy.toFixed(1)} ly) · ${pA.hostName}`, 'exact', kepA),
      makeMetricCard('Transit Depth & Gravity', kepA.value.transitDepth_ppm !== null ? `${Math.round(kepA.value.transitDepth_ppm).toLocaleString('en-US')} ppm` : 'N/A (Non-transiting)', kepA.value.planetGravity_earth !== null ? `Surface g ≈ ${kepA.value.planetGravity_earth.toFixed(2)} g⊕` : 'Surface gravity unconstrained', '', kepA),
    );

    const caveatHtml = isPulsarA
      ? '<strong>Non-Blackbody Pulsar Host:</strong> Main-sequence stellar flux and equilibrium blackbody temperature <span class="mono">T_eq</span> do NOT apply to millisecond pulsar hosts.'
      : `<strong>Important Scientific Caveat — NOT a Habitability Label:</strong> ${escapeHtml(kepA.value.habitabilityCaveat)}`;
    container.querySelector('#obs-exo-habitability-callout').innerHTML = `${caveatHtml}<br /><strong>${escapeHtml(pA.name)}:</strong> ${escapeHtml(pA.note)}<br /><span class="muted-note">Ref: ${escapeHtml(pA.sourceRef)}</span>`;
    renderCrossLinks(
      container.querySelector('#obs-exo-xlinks'),
      getInternalCrossLinks({ kind: 'exoplanet', id: pA.id, exoplanets }),
    );

    const cmpMetrics = container.querySelector('#obs-exo-cmp-metrics');
    cmpMetrics.innerHTML = '';
    const insRatioTxt = isPulsarA || isPulsarB ? 'N/A — Pulsar' : `${(kepA.value.insolation_earth / kepB.value.insolation_earth).toFixed(2)}×`;
    const insRatioSub = isPulsarA || isPulsarB ? 'ΔT_eq = N/A (non-blackbody host)' : `ΔT_eq = ${Math.round(kepA.value.teq_K - kepB.value.teq_K)} K`;
    cmpMetrics.append(
      makeMetricCard('Period Ratio (A / B)', `${(pA.period_days / pB.period_days).toFixed(2)}×`, `A=${pA.period_days.toFixed(2)} d vs B=${pB.period_days.toFixed(2)} d`, 'exact', kepA),
      makeMetricCard('Insolation Ratio (A / B)', insRatioTxt, insRatioSub, isPulsarA || isPulsarB ? 'warn' : 'gr', kepA),
      makeMetricCard('Semi-Major Axis (A vs B)', `${pA.semiMajorAxis_au.toFixed(3)} vs ${pB.semiMajorAxis_au.toFixed(3)} AU`, `Speed: ${kepA.value.orbitalSpeed_km_s.toFixed(1)} vs ${kepB.value.orbitalSpeed_km_s.toFixed(1)} km/s`, 'sr', kepA),
    );

    // Interactive Detection Lab (Transit Dip + RV Wobble)
    const transitRes = engine.astrophysics.transitLightCurveSamples({
      starRadius_solar: pA.hostRadius_solar,
      planetRadius_rearth: isPulsarA ? null : pA.planetRadius_rearth,
      impactParam: exoImpactParam,
    });
    const rvRes = engine.astrophysics.radialVelocitySemiAmplitude({
      starMass_solar: pA.hostMass_solar,
      planetMass_mearth: pA.planetMass_mearth,
      period_days: pA.period_days,
      eccentricity: Math.min(0.95, pA.eccentricity || 0),
      inclination_deg: exoInclDeg,
    });
    if (exoTransitControls) exoTransitControls.style.display = exoDetectMode === 'transit' ? 'block' : 'none';
    if (exoRvControls) exoRvControls.style.display = exoDetectMode === 'rv' ? 'block' : 'none';
    if (exoImpactLbl) exoImpactLbl.textContent = exoImpactParam.toFixed(2);
    if (exoInclLbl) exoInclLbl.textContent = exoInclDeg === 0 ? '0° (face-on)' : exoInclDeg === 90 ? '90° (edge-on)' : `${exoInclDeg}°`;
    if (exoDetPhaseLbl) exoDetPhaseLbl.textContent = exoDetectPhase.toFixed(2);

    const detBadgeSlot = container.querySelector('#obs-exo-detect-badge');
    const detMetricsEl = container.querySelector('#obs-exo-detect-metrics');
    if (detBadgeSlot) {
      detBadgeSlot.innerHTML = '';
      detBadgeSlot.appendChild(
        inspector.makeBadgeButton(exoDetectMode === 'rv' ? rvRes : transitRes, `${pA.name} ${exoDetectMode === 'rv' ? 'RV Wobble' : 'Transit Curve'}`),
      );
    }
    if (detMetricsEl) {
      detMetricsEl.innerHTML = '';
      if (exoDetectMode === 'rv') {
        detMetricsEl.append(
          makeMetricCard(
            'RV Semi-Amplitude K',
            rvRes.value.available ? `${rvRes.value.semiAmplitude_ms.toFixed(3)} m/s` : 'N/A — Unmeasured',
            rvRes.value.available
              ? `${pA.massType === 'm_sin_i_min' ? 'Assumes catalog M sin i · ' : ''}i=${exoInclDeg}° · e=${pA.eccentricity || 0}`
              : rvRes.value.reason,
            rvRes.value.available ? 'sr' : 'warn',
            rvRes,
          ),
          makeMetricCard(
            'Peak-to-Peak Span (2K)',
            rvRes.value.available ? `${(rvRes.value.semiAmplitude_ms * 2).toFixed(3)} m/s` : 'N/A',
            exoInclDeg === 0 ? 'Face-on → zero Doppler shift' : `Period P=${pA.period_days.toFixed(2)} d`,
            'exact',
            rvRes,
          ),
        );
      } else {
        detMetricsEl.append(
          makeMetricCard(
            'Transit Depth (ΔF/F)',
            isPulsarA ? 'N/A — Pulsar' : transitRes.value.available ? `${Math.round(transitRes.value.transitDepth_ppm).toLocaleString('en-US')} ppm` : 'N/A — RV-only',
            isPulsarA
              ? 'No optical main-sequence transit'
              : transitRes.value.available
                ? (transitRes.value.isTransiting ? (transitRes.value.isGrazing ? 'Grazing chord' : 'Full flat-bottom transit') : 'Misses disc (b ≥ 1+p)')
                : transitRes.value.reason,
            transitRes.value.available && !isPulsarA ? 'exact' : 'warn',
            transitRes,
          ),
          makeMetricCard(
            'Radius Ratio (R_p / R_*)',
            isPulsarA || !transitRes.value.available ? 'N/A' : transitRes.value.radiusRatio.toFixed(4),
            'Uniform-disc model (no limb darkening)',
            'gr',
            transitRes,
          ),
        );
      }
    }

    if (activeSub === 'exoplanets') {
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>System Architecture (${escapeHtml(pA.hostName)}):</strong> Showing ${sysPlanets.length} curated planet(s) around <span class="mono">${pA.hostTeff_K} K</span> host (<span class="mono">${pA.hostMass_solar} M☉</span>).`;
      renderer.setState({
        mode: 'exoplanets',
        stars,
        exoSystemPlanets: sysPlanets,
        activePlanetId: pA.id,
        exoTimeDays,
      });
      exoDetectRenderer?.resize();
      exoDetectRenderer?.setState({
        mode: exoDetectMode,
        planetName: pA.name,
        hostTeff_K: pA.hostTeff_K,
        isPulsar: isPulsarA,
        phase: exoDetectPhase,
        transitData: transitRes.value,
        rvData: rvRes.value,
      });
    }
    lastObsExoSnap = {
      planetName: pA.name,
      hostName: pA.hostName,
      periodDays: pA.period_days,
      distPc: pA.distance_pc,
      teqK: isPulsarA ? null : (kepA.value.teq_K ?? null),
      isPulsar: isPulsarA,
      depthPpm: isPulsarA || !transitRes.value.available ? 0 : transitRes.value.transitDepth_ppm,
      rvSemiMs: rvRes.value.available && Number.isFinite(rvRes.value.semiAmplitude_ms) ? rvRes.value.semiAmplitude_ms : null,
    };
    if (activeSub === 'exoplanets') syncObsAdaptive();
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
    activeQBadgeInspector.galaxies = () => openCatalogProvenance('galaxy', gA, obsRes);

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
    const moonRatio = obsRes.value.angularArcsec / 1860;
    const moonTxt = moonRatio >= 0.01 ? `${moonRatio.toFixed(2)}× Full Moon (31′)` : `${(moonRatio * 100).toFixed(3)}% of Full Moon (31′)`;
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
      makeMetricCard('Physical vs. Angular Size', `${gA.diameter_kpc.toFixed(1)} kpc`, `${angText} · ${moonTxt} · ${magText}`, 'exact', obsRes),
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
    const naiveMagShift = dmA.isCosmological ? 5 * Math.log10(dualityRatio) : 0;
    const fluxTxt = gA.appMag_V !== null
      ? `V ≈ ${(obsUseEtherington ? obsRes.value.appMag : obsRes.value.appMag - naiveMagShift).toFixed(2)} mag`
      : `Nominal M=-21 demo: m ≈ ${(obsUseEtherington ? obsRes.value.appMag : obsRes.value.appMag - naiveMagShift).toFixed(1)} (V unmeasured)`;

    if (obsApSlider) obsApSlider.value = String(apToSlider(obsAperture_m));
    if (obsApLbl) obsApLbl.textContent = formatApLabel(obsAperture_m);

    const obsMetrics = container.querySelector('#obs-obs-metrics');
    obsMetrics.innerHTML = '';
    obsMetrics.append(
      makeMetricCard('Diffraction Limit (1.22λ/D)', formatAngleDisplay(obsRes.value.diffractionLimit_arcsec), `${obsApertureLabel} at ${obsWavelength_nm} nm (vacuum)`, 'exact', obsRes),
      makeMetricCard('Target Angular Diameter θ', formatAngleDisplay(obsRes.value.angularArcsec), obsRes.value.isResolvedByAperture ? 'DIFFRACTION RESOLVED (θ ≥ 1.22λ/D)' : 'UNRESOLVED POINT SOURCE', obsRes.value.isResolvedByAperture ? 'exact' : 'sr', obsRes),
      makeMetricCard(
        'Distance Duality (D_L / D_A)',
        obsUseEtherington ? `${dualityRatio.toFixed(2)}×` : '1.00× (Naive Off)',
        dmA.isCosmological
          ? (obsUseEtherington ? `Etherington (1+z)² at z=${gA.redshift}` : `Off by ${naiveMagShift.toFixed(1)} mag! Toggle ON for exact GR`)
          : 'Local Euclidean (D_L ≈ D_A)',
        obsUseEtherington ? 'gr' : 'warn',
        obsRes,
      ),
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
    lastObsGalSnap = {
      galName: gA.name,
      redshift: gA.redshift,
      angArcsec: obsRes.value.angularArcsec,
      diffArcsec: obsRes.value.diffractionLimit_arcsec,
      resolved: obsRes.value.isResolved,
      dAPc: obsRes.value.dA_pc,
      apertureLabel: obsApertureLabel,
    };
    if (activeSub === 'galaxies') syncObsAdaptive();
  }

  function updateExtremes() {
    const snap = engine.bus.getSnapshot();
    const filtered = extremes.filter((e) => (extFilter === 'all' ? true : e.category === extFilter));
    const list = filtered.length > 0 ? filtered : extremes;

    extSel.innerHTML = '';
    list.forEach((e) => {
      const opt = document.createElement('option');
      opt.value = e.id;
      opt.textContent = `${e.name} (${e.mass_solar >= 1e4 ? e.mass_solar.toExponential(1) : e.mass_solar} M☉)`;
      extSel.appendChild(opt);
    });
    const selId = list.some((e) => e.id === snap.obsExtremeId) ? snap.obsExtremeId : list[0].id;
    extSel.value = selId;

    const ext = engine.astrophysics.getExtreme(selId) ?? extremes[0];
    const dqMeta = engine.accuracy.DATA_QUALITY_META[ext.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadge = container.querySelector('#obs-ext-qbadge');
    qBadge.textContent = `${dqMeta.label} (${list.length}/${extremes.length})`;
    qBadge.style.borderColor = dqMeta.colorHex;
    qBadge.style.color = dqMeta.colorHex;
    let extBadgeRes = null;

    const extMetrics = container.querySelector('#obs-ext-metrics');
    const extBadgeSlot = container.querySelector('#obs-ext-badge');
    extMetrics.innerHTML = '';
    extBadgeSlot.innerHTML = '';

    const gm = ext.mass_solar * engine.constants.GM_sun.value;
    const isBlackHole = ext.radius_km === null;
    extSpinWrap.style.display = isBlackHole ? 'flex' : 'none';
    if (extAccWrap) extAccWrap.style.display = isBlackHole ? 'inline-flex' : 'none';

    let canvasData;
    if (isBlackHole) {
      const spinChi = extSpinOverride !== null ? extSpinOverride : (ext.spinChi ?? 0);
      extSpinSlider.value = String(Math.round(spinChi * 1000));
      extSpinLbl.textContent = `${spinChi.toFixed(3)}${ext.spinChi === null && extSpinOverride === null ? ' (test χ=0)' : ''}`;

      const kerrRes = engine.gr.kerrBlackHoleProfile(gm, spinChi);
      extBadgeRes = kerrRes;
      const rs_m = kerrRes.value.rs_m;
      const tideRes = engine.gr.tidalAccelerationAtRadius(gm, rs_m, 2.0);
      extBadgeSlot.appendChild(inspector.makeBadgeButton(kerrRes, `${ext.name} Kerr GR`));

      const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
      const distText = ext.distance_kpc >= 1000 ? `${(ext.distance_kpc / 1000).toFixed(1)} Mpc` : `${ext.distance_kpc.toFixed(3)} kpc`;
      const shadowUas = ext.distance_kpc > 0
        ? (((Math.sqrt(27) * rs_m) / (ext.distance_kpc * 1000 * engine.constants.pc.value)) * engine.constants.arcsec_per_rad.value) * 1e6
        : null;

      extMetrics.append(
        makeMetricCard('Mass & Uncertainty', `${ext.mass_solar >= 1e4 ? ext.mass_solar.toExponential(2) : ext.mass_solar} M☉`, `± ${ext.massUncertainty_solar >= 1e4 ? ext.massUncertainty_solar.toExponential(1) : ext.massUncertainty_solar} M☉ · ${distText}`, 'exact', kerrRes),
        makeMetricCard('Schwarzschild / Kerr r_+', engine.units.formatDistance(kerrRes.value.rPlus_m, distOpts), `r_s=${engine.units.formatDistance(rs_m, distOpts)} · χ=${spinChi.toFixed(3)}`, 'gr', kerrRes),
        makeMetricCard('Prograde ISCO & Photon Ring', engine.units.formatDistance(kerrRes.value.progradeIsco_m, distOpts), `r_ph+=${engine.units.formatDistance(kerrRes.value.progradePhoton_m, distOpts)}${shadowUas !== null && shadowUas > 0.01 ? ` · θ_sh≈${shadowUas.toFixed(1)} μas` : ''}`, 'gr', kerrRes),
        makeMetricCard('Horizon Tidal Stress (2 m span)', `${tideRes.value.horizonTidal_g.toExponential(2)} g`, tideRes.value.spaghettifiesOutsideHorizon ? 'SPAGHETTIFIES (>10g) OUTSIDE HORIZON!' : 'GENTLE AT HORIZON (<10g; survivable crossing!)', tideRes.value.spaghettifiesOutsideHorizon ? 'warn' : 'exact', tideRes),
      );

      canvasData = {
        isBlackHole: true,
        rs_m,
        rPlus_m: kerrRes.value.rPlus_m,
        photon_m: kerrRes.value.progradePhoton_m,
        isco_m: kerrRes.value.progradeIsco_m,
        spinChi,
        horizonTidal_g: tideRes.value.horizonTidal_g,
        spaghettifiesOutsideHorizon: tideRes.value.spaghettifiesOutsideHorizon,
      };
    } else {
      const compRes = engine.astrophysics.degenerateCompactProfile({
        kind: ext.category,
        mass_solar: ext.mass_solar,
        radius_km: ext.radius_km,
        period_ms: ext.period_ms,
        bField_T: ext.bField_T,
      });
      const v = compRes.value;
      extBadgeRes = compRes;
      extBadgeSlot.appendChild(inspector.makeBadgeButton(compRes, `${ext.name} Compact Profile`));

      const spinSub = v.equatorialSpeed_overC !== null
        ? `P=${ext.period_ms} ms (${v.spinFreq_hz.toFixed(1)} Hz) · v_eq=${(v.equatorialSpeed_overC * 100).toFixed(2)}% c`
        : `M / M_Ch = ${v.chandrasekharFraction.toFixed(2)}× (1.44 M☉ limit)`;
      const magTitle = ext.bField_T ? `${ext.bField_T.toExponential(1)} T` : 'Weak / Unmodeled';
      const magSub = v.magPressure_Pa ? `u_B = ${v.magPressure_Pa.toExponential(2)} Pa` : `g_surf = ${v.surfaceG_ms2.toExponential(2)} m/s²`;

      extMetrics.append(
        makeMetricCard('Radius & Compactness', `R = ${ext.radius_km} km`, `r_s = ${v.rs_km.toFixed(2)} km · r_s/R = ${v.compactness.toFixed(4)}`, 'gr', compRes),
        makeMetricCard('Surface Redshift & Density', `z = ${v.gravRedshiftZ.toFixed(4)}`, `ρ̄ = ${v.meanDensity_g_cm3.toExponential(2)} g/cm³`, 'exact', compRes),
        makeMetricCard('Rotation / Chandrasekhar', `${ext.mass_solar} ± ${ext.massUncertainty_solar} M☉`, spinSub, 'sr', compRes),
        makeMetricCard('Magnetic Field & Gravity', magTitle, magSub, ext.bField_T && ext.bField_T > 1e9 ? 'warn' : 'gr', compRes),
      );

      canvasData = {
        isBlackHole: false,
        rs_km: v.rs_km,
        compactness: v.compactness,
        gravRedshiftZ: v.gravRedshiftZ,
        equatorialSpeed_overC: v.equatorialSpeed_overC,
      };
    }

    activeQBadgeInspector.extremes = () => openCatalogProvenance('extreme', ext, extBadgeRes);
    container.querySelector('#obs-ext-note').innerHTML = `<strong>${escapeHtml(ext.name)}:</strong> ${escapeHtml(ext.note)}<br /><span class="muted-note">Ref: ${escapeHtml(ext.sourceRef)}</span>`;
    renderCrossLinks(
      container.querySelector('#obs-ext-xlinks'),
      getInternalCrossLinks({ kind: 'extreme', id: ext.id, exoplanets }),
    );

    if (activeSub === 'extremes') {
      const wdObj = engine.astrophysics.getExtreme('sirius-b-wd');
      const nsObj = engine.astrophysics.getExtreme('crab-pulsar');
      const wdProf = wdObj ? engine.astrophysics.degenerateCompactProfile({ kind: wdObj.category, mass_solar: wdObj.mass_solar, radius_km: wdObj.radius_km }).value : null;
      const nsProf = nsObj ? engine.astrophysics.degenerateCompactProfile({ kind: nsObj.category, mass_solar: nsObj.mass_solar, radius_km: nsObj.radius_km }).value : null;
      const extScaleRefs = [
        { label: 'Sirius B', compactness: wdProf?.compactness ?? 0.0005, color: '#E2E8F0' },
        { label: 'Crab Pulsar', compactness: nsProf?.compactness ?? 0.41, color: '#38BDF8' },
        { label: 'Sgr A*', compactness: 1.0, color: '#EF4444' },
      ];
      visualCallout.className = 'callout gr';
      visualCallout.innerHTML = `<strong>Extreme Gravity (${escapeHtml(ext.name)}):</strong> ${isBlackHole ? `Kerr horizon <span class="mono">r_+</span>, photon orbit <span class="mono">r_ph+</span>, and prograde <span class="mono">ISCO</span> computed directly via <span class="mono">gr.kerrBlackHoleProfile</span>.` : `Compact remnant surface redshift <span class="mono">z = ${canvasData.gravRedshiftZ.toFixed(4)}</span> and compactness <span class="mono">r_s/R = ${canvasData.compactness.toFixed(4)}</span> via <span class="mono">gr.js</span>.`}`;
      renderer.setState({
        mode: 'extremes',
        extremeObj: ext,
        extremeData: canvasData,
        extShowAccretion,
        extScaleRefs,
      });
    }
    lastObsExtSnap = {
      extName: ext.name,
      category: ext.category,
      massSolar: ext.mass_solar,
      isBH: isBlackHole,
      spinChi: canvasData.spinChi ?? 0,
      rPlusKm: canvasData.rPlus_m ? canvasData.rPlus_m / 1000 : 0,
      compactness: canvasData.compactness ?? 1,
      horizonTidalG: canvasData.horizonTidal_g ?? 0,
    };
    if (activeSub === 'extremes') syncObsAdaptive();
  }

  function updateMultiMessenger() {
    const snap = engine.bus.getSnapshot();
    mmEventSel.innerHTML = '';
    mmEvents.forEach((ev) => {
      const opt = document.createElement('option');
      opt.value = ev.id;
      opt.textContent = ev.name;
      mmEventSel.appendChild(opt);
    });
    const evId = mmEvents.some((ev) => ev.id === snap.obsEventId) ? snap.obsEventId : mmEvents[0].id;
    mmEventSel.value = evId;
    const ev = engine.astrophysics.getEvent(evId) ?? mmEvents[0];

    const dqMeta = engine.accuracy.DATA_QUALITY_META[ev.qualityTag] ?? engine.accuracy.DATA_QUALITY_META.CATALOG_REPORTED;
    const qBadge = container.querySelector('#obs-mm-qbadge');
    qBadge.textContent = dqMeta.label;
    qBadge.style.borderColor = dqMeta.colorHex;
    qBadge.style.color = dqMeta.colorHex;
    activeQBadgeInspector.multimessenger = () => openCatalogProvenance('event', ev, null);

    const channelOrder = [
      ['gw', 'GW'],
      ['neutrino', 'Neutrino'],
      ['gamma', 'Gamma'],
      ['xray', 'X-Ray'],
      ['uv', 'UV'],
      ['optical', 'Optical'],
      ['infrared', 'Infrared'],
      ['radio', 'Radio'],
    ];
    const chBox = container.querySelector('#obs-mm-channels');
    chBox.innerHTML = '';
    channelOrder.forEach(([key, label]) => {
      const ch = ev.channels?.[key] ?? { observed: false, reason: 'Not recorded' };
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.mmch = key;
      btn.className = key === mmChannelKey ? `pill-btn active ${ch.observed ? 'active-exact' : 'active-warn'}` : 'pill-btn';
      btn.textContent = `${ch.observed ? '✓' : '✕'} ${label}`;
      btn.addEventListener('click', () => {
        mmChannelKey = key;
        updateMultiMessenger();
      });
      chBox.appendChild(btn);
    });

    const activeCh = ev.channels?.[mmChannelKey] ?? { observed: false, reason: 'Not recorded' };
    const chLabel = channelOrder.find(([k]) => k === mmChannelKey)?.[1] ?? mmChannelKey;
    const chDetail = container.querySelector('#obs-mm-channel-detail');
    if (activeCh.observed) {
      chDetail.className = 'callout';
      chDetail.innerHTML = `<strong>${escapeHtml(chLabel)} — DETECTED (${escapeHtml(activeCh.delayText || '')}):</strong> Instrument: <span class="mono">${escapeHtml(activeCh.instrument || 'Multiple')}</span>. ${escapeHtml(activeCh.summary || '')}`;
    } else {
      chDetail.className = 'callout warn';
      chDetail.innerHTML = `<strong>${escapeHtml(chLabel)} — NOT DETECTED:</strong> ${escapeHtml(activeCh.reason || 'No detection reported.')}`;
    }
    container.querySelector('#obs-mm-summary').innerHTML = `<strong>${escapeHtml(ev.name)}</strong> (${escapeHtml(ev.epoch)} · ${escapeHtml(ev.hostGalaxy)})<br />${escapeHtml(ev.summary)}<br /><span class="muted-note">Ref: ${escapeHtml(ev.sourceRef)}</span>`;
    renderCrossLinks(
      container.querySelector('#obs-mm-xlinks'),
      getInternalCrossLinks({ kind: 'event', id: ev.id, exoplanets }),
    );

    // Photon Messenger Energy Lab
    let photonRes = null;
    try {
      const wVal = Number(mmWavelength_m);
      if (Number.isFinite(wVal) && wVal > 0) {
        photonRes = engine.astrophysics.photonMessengerEnergy({ wavelength_m: wVal });
      }
    } catch {
      photonRes = null;
    }
    const phBadge = container.querySelector('#obs-mm-photon-badge');
    const phMetrics = container.querySelector('#obs-mm-photon-metrics');
    phBadge.innerHTML = '';
    phMetrics.innerHTML = '';
    if (photonRes) {
      const pv = photonRes.value;
      phBadge.appendChild(inspector.makeBadgeButton(photonRes, 'Messenger Photon Energy'));
      phMetrics.append(
        makeMetricCard('Photon Energy (eV)', `${pv.energy_eV.toExponential(4)} eV`, `${pv.energy_J.toExponential(4)} J`, 'exact', photonRes),
        makeMetricCard('Frequency ν & Band', `${pv.frequency_hz.toExponential(4)} Hz`, `${pv.channel} · λ = ${pv.wavelength_m.toExponential(3)} m`, 'sr', photonRes),
      );
    }

    if (activeSub === 'multimessenger') {
      visualCallout.className = 'callout';
      visualCallout.innerHTML = `<strong>Multi-Messenger Breakdown (${escapeHtml(ev.name.split('(')[0].trim())}):</strong> ${channelOrder.filter(([k]) => ev.channels?.[k]?.observed).length}/8 channels detected. Non-detections are shown explicitly alongside arrival delays.`;
      renderer.setState({
        mode: 'multimessenger',
        mmEvent: ev,
        mmChannelKey,
        mmPhoton: photonRes ? photonRes.value : null,
      });
    }
    lastObsMmSnap = {
      evName: ev.name,
      detectedChannels: channelOrder.filter(([k]) => ev.channels?.[k]?.observed).length,
      energyEv: photonRes ? photonRes.value.energy_eV : 0,
      wavelengthM: mmWavelength_m,
    };
    if (activeSub === 'multimessenger') syncObsAdaptive();
  }

  const manifestRecordCounts = {
    'relativmap-stars-core': stars.length,
    'relativmap-exoplanets-core': exoplanets.length,
    'relativmap-galaxies-core': galaxies.length,
    'relativmap-extremes-events-core': extremes.length + mmEvents.length,
  };

  async function updateDataPacks({ forceReload = false } = {}) {
    const manifestEl = container.querySelector('#obs-dp-manifests');
    manifestEl.innerHTML = bundledDatasets.map((ds) => {
      const count = Number.isFinite(ds.recordCount) ? ds.recordCount : (manifestRecordCounts[ds.id] ?? 0);
      const lic = ds.license || 'Public Scientific Catalog (cite attribution)';
      const epoch = ds.epoch || ds.retrievalDate || ds.releaseVersion;
      const notes = ds.notes || ds.limitations || '';
      const attr = ds.attribution ? `<br /><span class="muted-note">Attribution: ${escapeHtml(ds.attribution)}</span>` : '';
      return `
      <div class="callout" style="margin:0;">
        <strong>${escapeHtml(ds.name)}</strong> (<span class="mono">${escapeHtml(ds.releaseVersion)}</span> · ${count} records)<br />
        <span class="muted-note">Source: ${escapeHtml(ds.sourceOrg)} · License: ${escapeHtml(lic)} · Updated: ${escapeHtml(epoch)}</span><br />
        ${escapeHtml(notes)}${attr}
      </div>
    `;
    }).join('');

    const qKind = dpQuerySel.value;
    dpQueryOut.textContent = qKind === 'gaia'
      ? `SELECT TOP 25 source_id, ra, dec, parallax, phot_g_mean_mag, bp_rp, teff_gspphot\nFROM gaiadr3.gaia_source\nWHERE parallax > 100 AND phot_g_mean_mag < 12\nORDER BY parallax DESC`
      : `SELECT TOP 25 pl_name, hostname, discoverymethod, disc_year, pl_orbper, pl_rade, pl_bmasse, pl_orbsmax, st_teff, sy_dist\nFROM pscomppars\nWHERE sy_dist IS NOT NULL\nORDER BY sy_dist ASC`;

    const userListEl = container.querySelector('#obs-dp-user-list');
    if (forceReload || !dpLoadedOnce) {
      cachedUserPacks = runsStore?.listDatasets ? await runsStore.listDatasets() : [];
      dpLoadedOnce = true;
    }
    const packs = cachedUserPacks;
    const doc = container.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    if (packs.length === 0) {
      userListEl.innerHTML = '<div class="callout warn">No custom IndexedDB catalog packs imported yet. Tap <strong>Add Sample Mini-Pack</strong> or <strong>Import Catalog JSON</strong> to test local dataset expansion.</div>';
    } else {
      userListEl.innerHTML = '';
      packs.forEach((p) => {
        const card = doc.createElement('div');
        card.className = 'callout';
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(p.name)}</strong> (<span class="mono">${p.recordCount} records · ${(p.byteSize / 1024).toFixed(1)} KB</span>)<br />
              <span class="muted-note">${escapeHtml(p.sourceOrg)} · ${escapeHtml(p.releaseVersion)} · category: ${escapeHtml(p.category)}</span>
            </div>
            <div class="btn-row">
              <button type="button" class="btn btn-sm" data-dp-export="${escapeHtml(p.datasetId)}">Export</button>
              <button type="button" class="btn btn-sm" data-dp-del="${escapeHtml(p.datasetId)}">Delete</button>
            </div>
          </div>
        `;
        card.querySelector('[data-dp-export]').addEventListener('click', async () => {
          const json = JSON.stringify(p, null, 2);
          if (exportDialog) {
            await exportDialog.exportFile({
              blob: new Blob([json], { type: 'application/json' }),
              filename: `${p.datasetId}.json`,
              mimeType: 'application/json',
              title: p.name,
              textContent: json,
              preferPreview: true,
            });
          } else {
            toast?.(`Prepared pack JSON (${p.recordCount} records)`);
          }
        });
        card.querySelector('[data-dp-del]').addEventListener('click', async () => {
          await runsStore.removeDataset(p.datasetId);
          toast?.(`Removed dataset pack "${p.name}"`);
          await updateDataPacks({ forceReload: true });
        });
        userListEl.appendChild(card);
      });
    }

    const userRecordsCount = packs.reduce((acc, p) => acc + (p.recordCount || 0), 0);
    if (activeSub === 'datapacks') {
      visualCallout.className = 'callout';
      visualCallout.innerHTML = `<strong>Offline Catalog &amp; IndexedDB Packs:</strong> ${bundledDatasets.length} bundled manifests (${stars.length + exoplanets.length + galaxies.length + extremes.length + mmEvents.length} records) + ${packs.length} user pack(s) (${userRecordsCount} records).`;
      renderer.setState({
        mode: 'datapacks',
        dpSummary: {
          starsCount: stars.length,
          exoplanetsCount: exoplanets.length,
          galaxiesCount: galaxies.length,
          extremesCount: extremes.length,
          eventsCount: mmEvents.length,
          userPacksCount: packs.length,
          userRecordsCount,
        },
      });
    }
  }

  function update({ forceDataPacks = false } = {}) {
    if (activeSub === 'evolution') updateEvolution();
    else if (activeSub === 'exoplanets') updateExoplanets();
    else if (activeSub === 'galaxies') updateGalaxies();
    else if (activeSub === 'extremes') updateExtremes();
    else if (activeSub === 'multimessenger') updateMultiMessenger();
    else if (activeSub === 'datapacks') updateDataPacks({ forceReload: forceDataPacks });
    else updateStars();
  }

  function buildObsInsightPayload() {
    if (activeSub === 'evolution' && lastObsEvoSnap) {
      const e = lastObsEvoSnap;
      return {
        title: `Stellar Evolution (${e.massSolar.toFixed(2)} M☉ · ${e.phase})`,
        tier: 'EDUCATIONAL_VISUAL',
        equation: 't_MS ≈ 10 Gyr · (M/M_☉)/(L/L_☉)  [qualitative mass branching]',
        summary: `Initial mass ${e.massSolar.toFixed(2)} M☉ at stage ${e.phase} (${e.ageLabel}) → end remnant: ${e.remnant}.`,
        assumptions: 'Qualitative zero-age scaling + canonical remnant mass boundaries (WD / NS / BH).',
        uncertainty: 'EDUCATIONAL_VISUAL: Not a 1D Henyey stellar-structure ODE solver; real metallicity, binarity & mass-loss winds shift boundaries.',
        why: 'Why massive stars die in millions of years while red dwarfs live trillions: luminosity grows steeply (~M^3.5), burning through nuclear fuel thousands of times faster!',
        metrics: [
          { label: 'Initial Mass', value: e.massSolar.toFixed(2), unit: 'M☉' },
          { label: 'Stage Span', value: e.ageLabel, unit: '' },
          { label: 'Log10 Radius', value: Number.isFinite(e.logR) ? e.logR.toFixed(2) : '—', unit: 'R☉' },
        ],
      };
    }
    if (activeSub === 'exoplanets' && lastObsExoSnap) {
      const x = lastObsExoSnap;
      const rvText = Number.isFinite(x.rvSemiMs) ? `${x.rvSemiMs.toFixed(2)} m/s` : 'N/A';
      return {
        title: `${x.planetName} (${x.hostName})`,
        tier: 'WEAK_FIELD_APPROX',
        equation: 'ΔF/F ≈ (R_p/R_*)²,  K = (28.43 m/s)(P/1yr)^(-1/3)(M_p sin i/M_J)(M_*/M_☉)^(-2/3)',
        summary: x.isPulsar
          ? `${x.planetName} orbits a non-blackbody pulsar (equilibrium flux T_eq suppressed).`
          : `Transit dip ${Math.round(x.depthPpm)} ppm, RV semi-amplitude ${rvText}, Bond-albedo T_eq = ${Math.round(x.teqK || 0)} K.`,
        assumptions: 'Uniform-disc transit (zero limb darkening); edge-on or inclination-scaled RV & blackbody Bond albedo A.',
        uncertainty: 'Zero atmospheric greenhouse, tidal locking, XUV stellar wind flare stripping, or magnetic shielding modeled — T_eq NEVER predicts habitability.',
        why: 'Why M-dwarf planets produce huge transits despite tiny radii: fractional dimming scales as (R_p/R_*)², so an Earth-sized world blocks ~50× more light on a 0.12 R_☉ dwarf than on the Sun!',
        metrics: [
          { label: 'Period P', value: x.periodDays.toFixed(2), unit: 'd' },
          { label: 'Transit Depth', value: Math.round(x.depthPpm), unit: 'ppm' },
          { label: 'RV Wobble K', value: Number.isFinite(x.rvSemiMs) ? x.rvSemiMs.toFixed(2) : 'N/A', unit: Number.isFinite(x.rvSemiMs) ? 'm/s' : '' },
        ],
      };
    }
    if (activeSub === 'galaxies' && lastObsGalSnap) {
      const g = lastObsGalSnap;
      return {
        title: `${g.galName} (${g.apertureLabel})`,
        tier: 'WEAK_FIELD_APPROX',
        equation: 'θ_diff = 1.22 λ / D_aperture,  θ_target = L / D_A(z),  I_obs ∝ (1+z)^(-4)',
        summary: `Angular span ${g.angArcsec.toFixed(3)}" vs ${g.apertureLabel} diffraction limit ${g.diffArcsec.toFixed(3)}" (${g.resolved ? 'RESOLVED' : 'UNRESOLVED'}).`,
        assumptions: 'Diffraction-limited circular aperture (ignoring Earth atmospheric seeing r0) + Etherington surface-brightness dimming.',
        uncertainty: 'High-z angular diameter distance D_A(z) depends on the active Cosmos FLRW cosmological parameter set.',
        why: 'Why high-z galaxies look faint even at large angular size: cosmic expansion stretches photon energy, slows arrival rate, and dilutes Etherington bolometric brightness by (1+z)⁴!',
        metrics: [
          { label: 'Redshift z', value: g.redshift.toFixed(4), unit: '' },
          { label: 'Angular Size', value: g.angArcsec.toFixed(3), unit: '"' },
          { label: 'Diff Limit', value: g.diffArcsec.toFixed(3), unit: '"' },
        ],
      };
    }
    if (activeSub === 'extremes' && lastObsExtSnap) {
      const ex = lastObsExtSnap;
      return {
        title: `${ex.extName}`,
        tier: 'EXACT_MODEL',
        equation: ex.isBH ? 'r_+ = (GM/c²)(1 + √(1−χ²)),  Δa_tide ≈ 2GM·Δr / r³' : 'r_s/R = 2GM/(c²R),  z_grav = (1 − r_s/R)^(-1/2) − 1',
        summary: ex.isBH
          ? `Spin χ=${ex.spinChi.toFixed(3)}, outer horizon r_+=${ex.rPlusKm.toFixed(1)} km, 2 m horizon tide ${ex.horizonTidalG.toExponential(2)} g.`
          : `Compactness r_s/R=${ex.compactness.toFixed(4)} (${ex.category}).`,
        assumptions: 'Vacuum exterior Kerr/Schwarzschild geometry; neutron-star radii depend on nuclear EOS uncertainty (~10–13 km).',
        uncertainty: 'Accretion glow toggle is strictly an L5 EDUCATIONAL_VISUAL context ring (not ray-traced GRMHD).',
        why: 'Why supermassive black holes have gentle horizons while stellar BHs rip astronauts outside r_s: horizon tidal gradient scales as 1/M², dropping trillions of times for SMBHs!',
        metrics: [
          { label: 'Mass', value: ex.massSolar.toExponential(2), unit: 'M☉' },
          { label: 'Spin χ', value: ex.spinChi.toFixed(3), unit: '' },
          { label: 'Horizon Tide', value: ex.horizonTidalG.toExponential(2), unit: 'g' },
        ],
      };
    }
    if (activeSub === 'multimessenger' && lastObsMmSnap) {
      const mm = lastObsMmSnap;
      return {
        title: `Multi-Messenger (${mm.evName.split('(')[0].trim()})`,
        tier: 'EXACT_MODEL',
        equation: 'E = h·ν = h·c / λ  (exact Planck–Einstein photon relation)',
        summary: `${mm.detectedChannels}/8 messenger channels observed; probe photon energy E = ${mm.energyEv.toExponential(3)} eV.`,
        assumptions: 'Catalog detection records from LVK/IceCube/Fermi/CHIME + CODATA 2022 h & c.',
        uncertainty: 'Non-detections are separated explicitly from missing sky coverage or off-axis relativistic jet orientation.',
        why: 'Why GW170817 arrived 1.74 s before its gamma-ray burst: gravitational waves travel unobstructed through dense kilonova ejecta while gamma photons wait for the relativistic jet breakout!',
        metrics: [
          { label: 'Channels', value: `${mm.detectedChannels}/8`, unit: '' },
          { label: 'Probe E', value: mm.energyEv.toExponential(2), unit: 'eV' },
          { label: 'λ', value: mm.wavelengthM.toExponential(2), unit: 'm' },
        ],
      };
    }
    if (activeSub === 'datapacks') return null;
    if (!lastObsStarSnap) return null;
    const st = lastObsStarSnap;
    return {
      title: `${st.starAName} vs ${st.starBName} (${starViewMode === 'sky' ? 'Celestial Sphere' : 'HR Diagram'})`,
      tier: 'EXACT_MODEL',
      equation: 'L_SB = 4π R² σ T_eff⁴,  m − M = 5 log10(d_pc) − 5,  log g = log10(GM/R²)',
      summary: `M=${st.massSolarA.toFixed(2)} M☉, T=${st.teffA} K, SB L=${st.lumSbA.toExponential(2)} L☉, d=${st.distPcA.toFixed(2)}${st.distErrPcA ? ` ± ${st.distErrPcA}` : ''} pc.`,
      assumptions: 'Catalog parallaxes/magnitudes from Gaia DR3 / HIP2 ICRS J2000; L_SB treats photosphere as an ideal grey blackbody.',
      uncertainty: 'Dashed ZAMS/post-MS curves are qualitative L5 tracks; non-blackbody UV blanketing or radius/epoch mismatch separates L_SB from catalog L on giants & white dwarfs.',
      why: 'Why white dwarfs like Sirius B sit far below the main sequence at 25,200 K: despite scorching surface temperature, Earth-like radius leaves surface area 10,000× smaller than the Sun!',
      metrics: [
        { label: 'Temp T_eff', value: st.teffA, unit: 'K' },
        { label: 'SB Lum L', value: st.lumSbA.toExponential(2), unit: 'L☉' },
        { label: 'Distance d', value: st.distPcA.toFixed(2), unit: 'pc' },
      ],
    };
  }

  function syncObsAdaptive() {
    if (isDestroyed) return;
    if (activeSub === 'stars' && lastObsStarSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${starViewMode === 'sky' ? 'SKY SPHERE' : 'HR'} · ${escapeHtml(lastObsStarSnap.starAName.split(' (')[0])}</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">${lastObsStarSnap.teffA} K</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">${fmtSciSolar(lastObsStarSnap.lumSbA, 'L☉')}</span>`,
      );
    } else if (activeSub === 'exoplanets' && lastObsExoSnap) {
      const kChip = Number.isFinite(lastObsExoSnap.rvSemiMs) ? `K=${lastObsExoSnap.rvSemiMs.toFixed(1)} m/s` : 'K=N/A';
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(lastObsExoSnap.planetName)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">${Math.round(lastObsExoSnap.depthPpm)} ppm</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">${kChip}</span>`,
      );
    } else if (activeSub === 'galaxies' && lastObsGalSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(lastObsGalSnap.galName.split(' (')[0])}</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">z=${lastObsGalSnap.redshift.toFixed(3)}</span>`,
      );
    } else if (activeSub === 'extremes' && lastObsExtSnap) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">${escapeHtml(lastObsExtSnap.extName.split(' (')[0])}</span>` +
        `<span class="overlay-chip" style="color:var(--color-gr);">χ=${lastObsExtSnap.spinChi.toFixed(3)}</span>`,
      );
    } else if (activeSub === 'datapacks') {
      adaptive.setSummaryHtml('<span class="overlay-chip">OFFLINE CATALOG PACKS &amp; IDB</span>');
    }
    const ins = buildObsInsightPayload();
    if (ins) {
      explainRev += 1;
      adaptive.setInsight(ins);
    }
  }

  const obsScheduler = createParameterScheduler({
    debounceMs: isRealBrowser ? 45 : 0,
    ...(isRealBrowser ? {} : { scheduleFrame: null, cancelFrame: null }),
    onVisualUpdate() {
      if (isDestroyed || typeof document === 'undefined') return;
      if (activeSub === 'evolution') evoMassLbl.textContent = `${evoMassSolar.toFixed(2)} M☉`;
      else if (activeSub === 'exoplanets') exoAlbedoLbl.textContent = `A = ${exoBondAlbedo.toFixed(2)}`;
      else if (activeSub === 'galaxies') obsApLbl.textContent = obsApertureLabel;
      else if (activeSub === 'extremes') extSpinLbl.textContent = `${(extSpinOverride ?? 0).toFixed(3)}`;
    },
    onCompute(opts = {}) {
      if (isDestroyed || typeof document === 'undefined') return;
      const target = opts.sub || activeSub;
      if (target === 'stars') updateStars();
      else if (target === 'evolution') updateEvolution();
      else if (target === 'exoplanets') updateExoplanets();
      else if (target === 'galaxies') updateGalaxies();
      else if (target === 'extremes') updateExtremes();
      else if (target === 'multimessenger') updateMultiMessenger();
    },
  });

  const adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'observatory',
    title: 'Observatory',
    challengeEngine: createWorkspaceChallengeEngine(engine, 'observatory'),
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: subtabsRow,
    bannerEl: container.querySelector('#obs-handoff-banner'),
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager: obsLayerManager,
    experimentManager: obsExperimentManager,
    toolbarGuideText: '<strong>Observatory Viewport Tools:</strong> Switch <em>Layers</em> (<em>HR Diagram</em> vs <em>ICRS Celestial Sphere</em>, ZAMS tracks, Accretion L5), read <em>Insight</em> WHY/equations, capture <em>Compare A↔B</em>, or load <em>Presets</em>.',
    controlsGuideText: '<strong>Astronomical Exploration Controls:</strong> Filter real Gaia DR3 / NASA Exoplanet / NED / LVK records below while the sky/HR/system chart remains pinned.',
    onResetView() {
      stopEvoPlayback();
      stopExoPlayback();
      starFilter = 'all';
      starQuery = '';
      if (starSearchInput) starSearchInput.value = '';
      showTracks = true;
      starViewMode = 'hr';
      setObsLayerSafe('hr-diagram', true);
      setObsLayerSafe('hr-tracks', true);
      tracksChk.checked = true;
      extSpinOverride = null;
      obsAperture_m = 2.4;
      obsApertureLabel = 'HST 2.4 m';
      engine.bus.publish({ obsStarId: 'sun', obsCompareStarId: 'sirius-a' });
      switchSub('stars');
      toast?.('Reset Observatory to Sun vs Sirius A HR');
    },
    onCaptureScenario() {
      if (activeSub === 'exoplanets' && lastObsExoSnap) {
        return {
          label: `${lastObsExoSnap.planetName}`,
          summary: `P=${lastObsExoSnap.periodDays.toFixed(1)} d · ${Math.round(lastObsExoSnap.depthPpm)} ppm`,
          params: { sub: 'exoplanets', planetId: engine.bus.getSnapshot().obsPlanetId },
          metrics: [
            { key: 'period', label: 'Orbital Period', unit: 'd', value: lastObsExoSnap.periodDays },
            { key: 'depthPpm', label: 'Transit Depth', unit: 'ppm', value: lastObsExoSnap.depthPpm },
            { key: 'rvMs', label: 'RV Wobble K', unit: 'm/s', value: lastObsExoSnap.rvSemiMs },
            { key: 'distPc', label: 'Distance', unit: 'pc', value: lastObsExoSnap.distPc },
          ],
        };
      }
      if (activeSub === 'extremes' && lastObsExtSnap) {
        return {
          label: `${lastObsExtSnap.extName.split(' (')[0]}`,
          summary: `M=${lastObsExtSnap.massSolar.toExponential(1)} M☉ · χ=${lastObsExtSnap.spinChi.toFixed(2)}`,
          params: { sub: 'extremes', extremeId: engine.bus.getSnapshot().obsExtremeId, spinChi: extSpinOverride },
          metrics: [
            { key: 'massSolar', label: 'Mass', unit: 'M☉', value: lastObsExtSnap.massSolar },
            { key: 'spinChi', label: 'Spin χ', unit: '', value: lastObsExtSnap.spinChi },
            { key: 'tidalG', label: 'Horizon Tide', unit: 'g', value: lastObsExtSnap.horizonTidalG },
          ],
        };
      }
      if (!lastObsStarSnap) return null;
      const s = lastObsStarSnap;
      return {
        label: `${s.starAName.split(' (')[0]}`,
        summary: `${s.teffA} K · ${fmtSciSolar(s.lumSbA, 'L☉')}`,
        params: { sub: 'stars', starA: engine.bus.getSnapshot().obsStarId, starViewMode },
        metrics: [
          { key: 'massSolar', label: 'Mass', unit: 'M☉', value: s.massSolarA },
          { key: 'radiusSolar', label: 'Radius', unit: 'R☉', value: s.radiusSolarA },
          { key: 'lumSolar', label: 'Luminosity', unit: 'L☉', value: s.lumSbA },
          { key: 'teffK', label: 'Temp T_eff', unit: 'K', value: s.teffA },
          { key: 'distPc', label: 'Distance', unit: 'pc', value: s.distPcA },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      if (p.sub === 'stars') {
        if (p.starViewMode) {
          starViewMode = p.starViewMode;
          setObsLayerSafe(starViewMode === 'sky' ? 'celestial-sphere' : 'hr-diagram', true);
        }
        engine.bus.publish({
          ...(p.starA ? { obsStarId: p.starA } : {}),
          ...(p.starB ? { obsCompareStarId: p.starB } : {}),
        });
        switchSub('stars');
      } else if (p.sub === 'evolution') {
        stopEvoPlayback();
        evoMassSolar = p.massSolar ?? 20;
        evoStageIdx = p.stageIdx ?? 3;
        evoProgress = evoStageIdx;
        switchSub('evolution');
      } else if (p.sub === 'exoplanets') {
        if (p.detMode) exoDetectMode = p.detMode;
        engine.bus.publish({ ...(p.planetId ? { obsPlanetId: p.planetId } : {}) });
        switchSub('exoplanets');
      } else if (p.sub === 'extremes') {
        extFilter = 'all';
        extSpinOverride = p.spinChi ?? null;
        if (typeof p.accretion === 'boolean') {
          extShowAccretion = p.accretion;
          extAccChk.checked = p.accretion;
          setObsLayerSafe('accretion-glow', p.accretion);
        }
        engine.bus.publish({ ...(p.extremeId ? { obsExtremeId: p.extremeId } : {}) });
        switchSub('extremes');
      }
      toast?.(`Loaded ${item.label || 'preset'}`);
    },
    onViewportResize() {
      if (isDestroyed) return;
      renderer.resize();
      exoDetectRenderer?.resize();
    },
  });

  const unsubObsLayers = obsLayerManager.subscribe(() => {
    if (syncingObsLayers || isDestroyed) return;
    starViewMode = obsLayerManager.isActive('celestial-sphere') ? 'sky' : 'hr';
    showTracks = obsLayerManager.isActive('hr-tracks');
    if (tracksChk) tracksChk.checked = showTracks;
    extShowAccretion = obsLayerManager.isActive('accretion-glow');
    if (extAccChk) extAccChk.checked = extShowAccretion;
    update();
  });

  function switchSub(sub) {
    if (!OBSERVATORY_SUBTABS.includes(sub)) return;
    if (sub !== 'evolution') stopEvoPlayback();
    if (sub !== 'exoplanets') stopExoPlayback();
    activeSub = sub;
    container.querySelectorAll('[data-osub]').forEach((b) => b.classList.toggle('active', b.dataset.osub === sub));
    starsPanel.style.display = sub === 'stars' ? 'flex' : 'none';
    evoPanel.style.display = sub === 'evolution' ? 'flex' : 'none';
    exoPanel.style.display = sub === 'exoplanets' ? 'flex' : 'none';
    galPanel.style.display = sub === 'galaxies' ? 'flex' : 'none';
    extPanel.style.display = sub === 'extremes' ? 'flex' : 'none';
    mmPanel.style.display = sub === 'multimessenger' ? 'flex' : 'none';
    dpPanel.style.display = sub === 'datapacks' ? 'flex' : 'none';
    const obsStage = container.querySelector('#obs-viewport-stage-wrap .canvas-stage');
    obsStage?.classList?.toggle('pan-y-stage', !(sub === 'stars' && starViewMode === 'sky'));
    renderer.resize();
    update({ forceDataPacks: sub === 'datapacks' });
    if (sub === 'datapacks') syncObsAdaptive();
  }

  function showHandoffBanner(norm) {
    if (!handoffBanner || !norm) return;
    bannerTitle.textContent = norm.contextLabel || `From ${norm.sourceWorkspace}`;
    bannerBody.textContent = norm.caveatNote || '';
    handoffBanner.style.display = 'flex';
  }

  function applyObservatoryIntent(rawIntent) {
    let norm;
    try {
      norm = normalizeObservatoryHandoff(rawIntent);
    } catch {
      return;
    }
    if (!norm || norm.seq === lastIntentSeq) return;
    lastIntentSeq = norm.seq;
    showHandoffBanner(norm);
    const patch = {};
    if (norm.targetSub === 'stars' && norm.objectId && stars.some((s) => s.id === norm.objectId)) {
      starFilter = 'all';
      starQuery = '';
      if (starSearchInput) starSearchInput.value = '';
      container.querySelectorAll('#obs-star-filters [data-sfilt]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.sfilt === 'all' ? 'active active-exact' : ''}`;
      });
      patch.obsStarId = norm.objectId;
      if (norm.compareId && stars.some((s) => s.id === norm.compareId)) patch.obsCompareStarId = norm.compareId;
    } else if (norm.targetSub === 'exoplanets' && norm.objectId && exoplanets.some((p) => p.id === norm.objectId)) {
      exoSizeFilter = 'all';
      exoMethodFilter = 'all';
      exoQuery = '';
      if (exoSearchInput) exoSearchInput.value = '';
      if (exoMethodSel) exoMethodSel.value = 'all';
      patch.obsPlanetId = norm.objectId;
    } else if (norm.targetSub === 'galaxies' && norm.objectId && galaxies.some((g) => g.id === norm.objectId)) {
      galFilter = 'all';
      container.querySelectorAll('#obs-gal-filters [data-gfilt]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.gfilt === 'all' ? 'active active-exact' : ''}`;
      });
      patch.obsGalaxyId = norm.objectId;
    } else if (norm.targetSub === 'extremes' && norm.objectId && extremes.some((e) => e.id === norm.objectId)) {
      extFilter = 'all';
      extSpinOverride = null;
      container.querySelectorAll('#obs-ext-filters [data-efilt]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.efilt === 'all' ? 'active active-exact' : ''}`;
      });
      patch.obsExtremeId = norm.objectId;
    } else if (norm.targetSub === 'multimessenger' && norm.objectId && mmEvents.some((ev) => ev.id === norm.objectId)) {
      patch.obsEventId = norm.objectId;
    } else if (norm.targetSub === 'evolution' && Number.isFinite(norm.evoMassSolar)) {
      stopEvoPlayback();
      evoMassSolar = norm.evoMassSolar;
      evoStageIdx = 1;
      evoProgress = 1.0;
    }
    if (Object.keys(patch).length > 0) engine.bus.publish(patch);
    switchSub(norm.targetSub);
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
    setObsLayerSafe('hr-tracks', showTracks);
    update();
  });
  container.querySelector('#obs-sky-mode-pill')?.addEventListener('click', () => {
    starViewMode = starViewMode === 'sky' ? 'hr' : 'sky';
    setObsLayerSafe(starViewMode === 'sky' ? 'celestial-sphere' : 'hr-diagram', true);
    update();
  });
  container.querySelector('#obs-sky-parallax')?.addEventListener('change', (e) => {
    skyParallaxDepth = Boolean(e.target.checked);
    update();
  });
  container.querySelector('#obs-sky-reset')?.addEventListener('click', () => {
    renderer.resetSkyCamera?.();
  });

  container.querySelector('#obs-banner-dismiss')?.addEventListener('click', () => {
    if (handoffBanner) handoffBanner.style.display = 'none';
  });
  container.querySelector('#obs-star-qbadge')?.addEventListener('click', () => activeQBadgeInspector.stars?.());
  container.querySelector('#obs-exo-qbadge')?.addEventListener('click', () => activeQBadgeInspector.exoplanets?.());
  container.querySelector('#obs-gal-qbadge')?.addEventListener('click', () => activeQBadgeInspector.galaxies?.());
  container.querySelector('#obs-ext-qbadge')?.addEventListener('click', () => activeQBadgeInspector.extremes?.());
  container.querySelector('#obs-mm-qbadge')?.addEventListener('click', () => activeQBadgeInspector.multimessenger?.());

  starSearchInput?.addEventListener('input', () => {
    starQuery = starSearchInput.value;
    obsScheduler.schedule({ sub: 'stars' });
  });
  container.querySelectorAll('#obs-hr-tap-mode [data-hrtap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      hrTapTarget = btn.dataset.hrtap === 'b' ? 'b' : 'a';
      container.querySelectorAll('#obs-hr-tap-mode [data-hrtap]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.hrtap === hrTapTarget ? 'active active-exact' : ''}`;
      });
    });
  });

  // Tap-to-select on canvas with <=10 px vertical scroll slop guard
  const onCanvasPointerDown = (e) => {
    pointerDownPt = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onCanvasPointerUp = (e) => {
    if (!pointerDownPt || (pointerDownPt.id !== undefined && e.pointerId !== pointerDownPt.id)) {
      pointerDownPt = null;
      return;
    }
    const dx = e.clientX - pointerDownPt.x;
    const dy = e.clientY - pointerDownPt.y;
    pointerDownPt = null;
    if (Math.hypot(dx, dy) > 10) return;
    const rect = canvas.getBoundingClientRect();
    const hit = renderer.getHitTarget(e.clientX - rect.left, e.clientY - rect.top, 24);
    if (!hit) return;
    if (hit.kind === 'star') {
      if (hrTapTarget === 'b') engine.bus.publish({ obsCompareStarId: hit.id });
      else engine.bus.publish({ obsStarId: hit.id });
      toast?.(`Selected ${engine.astrophysics.getStar(hit.id)?.name || hit.id} as Star ${hrTapTarget.toUpperCase()}`);
    } else if (hit.kind === 'evoStage') {
      stopEvoPlayback();
      evoStageIdx = Number(hit.id);
      evoProgress = evoStageIdx;
      updateEvolution();
    } else if (hit.kind === 'planet') {
      engine.bus.publish({ obsPlanetId: hit.id });
      toast?.(`Selected ${engine.astrophysics.getExoplanet(hit.id)?.name || hit.id}`);
    } else if (hit.kind === 'galaxy') {
      engine.bus.publish({ obsGalaxyId: hit.id });
      toast?.(`Selected ${engine.astrophysics.getGalaxy(hit.id)?.name || hit.id}`);
    } else if (hit.kind === 'mmChannel') {
      mmChannelKey = hit.id;
      updateMultiMessenger();
    }
  };
  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  canvas.addEventListener('pointerup', onCanvasPointerUp);

  container.querySelector('#obs-star-evolve-btn')?.addEventListener('click', () => {
    const s = engine.astrophysics.getStar(engine.bus.getSnapshot().obsStarId) ?? stars[0];
    stopEvoPlayback();
    evoMassSolar = Math.max(MIN_M, Math.min(MAX_M, s.mass_solar));
    evoStageIdx = 1;
    evoProgress = 1.0;
    switchSub('evolution');
    toast?.(`Loaded ${s.name} mass (${evoMassSolar.toFixed(2)} M☉) into Evolution Sim`);
  });

  evoPlayBtn?.addEventListener('click', () => {
    if (evoPlaying) stopEvoPlayback();
    else startEvoPlayback();
  });
  container.querySelector('#obs-evo-step-btn')?.addEventListener('click', () => {
    stopEvoPlayback();
    const track = engine.astrophysics.stellarEvolutionTrack(evoMassSolar).value;
    evoStageIdx = (evoStageIdx + 1) % track.stages.length;
    evoProgress = evoStageIdx;
    updateEvolution();
  });
  container.querySelector('#obs-evo-reset-btn')?.addEventListener('click', () => {
    stopEvoPlayback();
    evoStageIdx = 0;
    evoProgress = 0;
    updateEvolution();
  });
  evoScrub?.addEventListener('input', () => {
    stopEvoPlayback();
    const frac = Number(evoScrub.value) / 100;
    evoProgress = frac;
    evoStageIdx = Math.round(frac);
    obsScheduler.schedule({ sub: 'evolution' });
  });

  evoMassSlider.addEventListener('input', () => {
    stopEvoPlayback();
    evoMassSolar = sliderToMass(Number(evoMassSlider.value));
    evoStageIdx = 1;
    evoProgress = 1.0;
    obsScheduler.schedule({ sub: 'evolution' });
  });

  container.querySelectorAll('#obs-evo-mass-pills [data-emass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopEvoPlayback();
      evoMassSolar = Number(btn.dataset.emass);
      evoStageIdx = 1;
      evoProgress = 1.0;
      updateEvolution();
    });
  });

  container.querySelector('#obs-star-transit-btn').addEventListener('click', () => {
    const s = engine.astrophysics.getStar(engine.bus.getSnapshot().obsStarId) ?? stars[0];
    if (s.distance_pc <= 0) {
      toast?.('Select an extra-solar star (e.g., Proxima Centauri or Sirius A) for interstellar Transit.');
      return;
    }
    const distM = s.distance_pc * engine.constants.pc.value;
    engine.bus.publish({
      activeWorkspace: 'transit',
      destLabel: `${s.name} (Observatory)`,
      distance_m: distM,
      transitIntent: buildTransitIntentFromObservatory({
        destLabel: `${s.name} (Observatory)`,
        distance_m: distM,
        kind: 'star',
      }),
    });
  });

  container.querySelector('#obs-exo-transit-btn').addEventListener('click', () => {
    const p = engine.astrophysics.getExoplanet(engine.bus.getSnapshot().obsPlanetId) ?? exoplanets[0];
    const distM = p.distance_pc * engine.constants.pc.value;
    engine.bus.publish({
      activeWorkspace: 'transit',
      destLabel: `${p.name} (${p.distance_pc} pc)`,
      distance_m: distM,
      transitIntent: buildTransitIntentFromObservatory({
        destLabel: `${p.name} (${p.distance_pc} pc)`,
        distance_m: distM,
        kind: 'exoplanet',
      }),
    });
  });

  container.querySelector('#obs-export-exo')?.addEventListener('click', async () => {
    try {
      const p = engine.astrophysics.getExoplanet(engine.bus.getSnapshot().obsPlanetId) ?? exoplanets[0];
      const spec = buildObservatoryCardSpec({ activeSub: 'exoplanets', engine, planet: p, bondAlbedo: exoBondAlbedo });
      const info = await exportVerticalCardPng({
        ...spec,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  exoPlayBtn?.addEventListener('click', () => {
    if (exoPlaying) stopExoPlayback();
    else startExoPlayback();
  });
  container.querySelector('#obs-exo-reset-btn')?.addEventListener('click', () => {
    stopExoPlayback();
    exoTimeDays = 0;
    exoDetectPhase = exoDetectMode === 'rv' ? 0 : 0;
    if (exoDetPhaseSlider) exoDetPhaseSlider.value = exoDetectMode === 'rv' ? '-50' : '0';
    updateExoplanets();
  });
  container.querySelectorAll('#obs-exo-orbit-bar [data-exospd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exoSpeedMult = Number(btn.dataset.exospd) || 1;
      container.querySelectorAll('#obs-exo-orbit-bar [data-exospd]').forEach((b) => {
        b.className = `pill-btn ${b === btn ? 'active active-exact' : ''}`;
      });
    });
  });
  container.querySelectorAll('#obs-exo-detect-modes [data-detmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exoDetectMode = btn.dataset.detmode === 'rv' ? 'rv' : 'transit';
      exoDetectPhase = exoDetectMode === 'rv' ? 0 : 0;
      if (exoDetPhaseSlider) exoDetPhaseSlider.value = exoDetectMode === 'rv' ? '-50' : '0';
      container.querySelectorAll('#obs-exo-detect-modes [data-detmode]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.detmode === exoDetectMode ? 'active active-exact' : ''}`;
      });
      updateExoplanets();
    });
  });
  exoImpactSlider?.addEventListener('input', () => {
    exoImpactParam = Number(exoImpactSlider.value) / 100;
    obsScheduler.schedule({ sub: 'exoplanets' });
  });
  exoInclSlider?.addEventListener('input', () => {
    exoInclDeg = Number(exoInclSlider.value);
    container.querySelectorAll('#obs-exo-incl-pills [data-incl]').forEach((b) => {
      b.className = `pill-btn ${Number(b.dataset.incl) === exoInclDeg ? 'active active-exact' : ''}`;
    });
    obsScheduler.schedule({ sub: 'exoplanets' });
  });
  container.querySelectorAll('#obs-exo-incl-pills [data-incl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exoInclDeg = Number(btn.dataset.incl);
      if (exoInclSlider) exoInclSlider.value = String(exoInclDeg);
      container.querySelectorAll('#obs-exo-incl-pills [data-incl]').forEach((b) => {
        b.className = `pill-btn ${b === btn ? 'active active-exact' : ''}`;
      });
      updateExoplanets();
    });
  });
  exoDetPhaseSlider?.addEventListener('input', () => {
    stopExoPlayback();
    const raw = Number(exoDetPhaseSlider.value) / 100;
    exoDetectPhase = exoDetectMode === 'rv' ? raw + 0.5 : raw;
    if (exoDetPhaseLbl) exoDetPhaseLbl.textContent = exoDetectPhase.toFixed(2);
    exoDetectRenderer?.setState({ phase: exoDetectPhase });
  });

  container.querySelector('#obs-export-star').addEventListener('click', async () => {
    try {
      const snap = engine.bus.getSnapshot();
      const s = engine.astrophysics.getStar(snap.obsStarId) ?? stars[0];
      const spec = buildObservatoryCardSpec({ activeSub: 'stars', engine, star: s });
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
    obsScheduler.schedule({ sub: 'exoplanets' });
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
    const snap = engine.bus.getSnapshot();
    const cosmosIntent = buildCosmosIntentFromObservatory({
      galaxy: gA,
      modelId: snap.cosmoModelId || 'planck-2018',
    });
    engine.bus.publish({
      activeWorkspace: 'cosmos',
      cosmoRedshift: gA.redshift,
      cosmosIntent,
    });
  });

  container.querySelector('#obs-gal-velocity-btn').addEventListener('click', () => {
    const gA = engine.astrophysics.getGalaxy(engine.bus.getSnapshot().obsGalaxyId) ?? galaxies[0];
    if (!gA) return;
    const velocityIntent = buildVelocityIntentFromObservatory({ galaxy: gA, c_ms: engine.constants.c.value });
    engine.bus.publish({
      rapidity: Math.abs(velocityIntent.rapidity ?? 0),
      velocityIntent,
      activeWorkspace: 'velocity',
    });
    toast?.(`Opened ${gA.name} Doppler contrast in Velocity`);
  });

  container.querySelector('#obs-gal-atlas-btn')?.addEventListener('click', () => {
    const gA = engine.astrophysics.getGalaxy(engine.bus.getSnapshot().obsGalaxyId) ?? galaxies[0];
    engine.bus.publish({
      activeWorkspace: 'atlas',
      atlasIntent: buildAtlasIntentFromObservatory({
        siteId: obsAperture_m >= 12 ? 'obs-alma-chajnantor' : 'obs-mauna-kea',
        objectName: gA?.name || 'Galaxy Target',
      }),
    });
  });
  container.querySelector('#obs-gal-verify-btn')?.addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    engine.bus.publish({
      activeWorkspace: 'verify',
      verifyIntent: buildVerifyIntentFromWorkspace({
        sourceWorkspace: 'observatory',
        targetSub: 'crossmenu',
        contextLabel: `Observatory Catalog Physics Audit (${snap.obsStarId || 'sun'})`,
      }),
    });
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

  container.querySelector('#obs-export-evo')?.addEventListener('click', async () => {
    try {
      const track = engine.astrophysics.stellarEvolutionTrack(evoMassSolar).value;
      const spec = buildObservatoryCardSpec({ activeSub: 'evolution', engine, evoTrack: track, evoStageIdx });
      const info = await exportVerticalCardPng({ ...spec, exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null });
      if (info.method === 'download') toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  container.querySelector('#obs-export-gal')?.addEventListener('click', async () => {
    try {
      const snap = engine.bus.getSnapshot();
      const gA = engine.astrophysics.getGalaxy(snap.obsGalaxyId) ?? galaxies[0];
      const cosmoModelId = snap.cosmoModelId || 'planck-2018';
      const kpcToM = 1000 * engine.constants.pc.value;
      const obsRes = engine.astrophysics.observationAppearance({
        physicalDiameter_m: gA.diameter_kpc * kpcToM,
        absMag: -21,
        distance_pc: (gA.distance_Mpc ?? 1) * 1e6,
        redshift: gA.redshift > 0.005 ? gA.redshift : null,
        cosmoModel: cosmoModelId,
        aperture_m: obsAperture_m,
        obsWavelength_nm,
      }).value;
      const spec = buildObservatoryCardSpec({ activeSub: 'galaxies', engine, galaxy: gA, cosmoModelId, obsAppearance: obsRes, obsApertureLabel });
      const info = await exportVerticalCardPng({ ...spec, exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null });
      if (info.method === 'download') toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  container.querySelector('#obs-export-ext')?.addEventListener('click', async () => {
    try {
      const ext = engine.astrophysics.getExtreme(engine.bus.getSnapshot().obsExtremeId) ?? extremes[0];
      const gm = ext.mass_solar * engine.constants.GM_sun.value;
      let extremeData = null;
      if (ext.radius_km === null) {
        const spinChi = extSpinOverride !== null ? extSpinOverride : (ext.spinChi ?? 0);
        const kerr = engine.gr.kerrBlackHoleProfile(gm, spinChi).value;
        const tide = engine.gr.tidalAccelerationAtRadius(gm, kerr.rs_m, 2.0).value;
        extremeData = { rPlus_m: kerr.rPlus_m, spinChi, horizonTidal_g: tide.horizonTidal_g, spaghettifiesOutsideHorizon: tide.spaghettifiesOutsideHorizon };
      } else {
        const comp = engine.astrophysics.degenerateCompactProfile({ kind: ext.category, mass_solar: ext.mass_solar, radius_km: ext.radius_km, period_ms: ext.period_ms, bField_T: ext.bField_T }).value;
        extremeData = { compactness: comp.compactness, gravRedshiftZ: comp.gravRedshiftZ };
      }
      const spec = buildObservatoryCardSpec({ activeSub: 'extremes', engine, extreme: ext, extremeData });
      const info = await exportVerticalCardPng({ ...spec, exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null });
      if (info.method === 'download') toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  container.querySelector('#obs-export-mm')?.addEventListener('click', async () => {
    try {
      const ev = engine.astrophysics.getEvent(engine.bus.getSnapshot().obsEventId) ?? mmEvents[0];
      const ph = engine.astrophysics.photonMessengerEnergy({ wavelength_m: mmWavelength_m }).value;
      const spec = buildObservatoryCardSpec({ activeSub: 'multimessenger', engine, mmEvent: ev, mmPhoton: ph });
      const info = await exportVerticalCardPng({ ...spec, exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null });
      if (info.method === 'download') toast?.(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
    } catch (err) {
      toast?.(`Export failed: ${err.message}`);
    }
  });

  obsApSlider?.addEventListener('input', () => {
    obsAperture_m = sliderToAp(Number(obsApSlider.value));
    obsApertureLabel = formatApLabel(obsAperture_m);
    container.querySelectorAll('#obs-obs-ap-pills [data-ap]').forEach((b) => {
      b.className = 'pill-btn';
    });
    obsScheduler.schedule({ sub: 'galaxies' });
  });

  obsEthChk?.addEventListener('change', () => {
    obsUseEtherington = obsEthChk.checked;
    updateGalaxies();
  });

  extAccChk?.addEventListener('change', () => {
    extShowAccretion = extAccChk.checked;
    setObsLayerSafe('accretion-glow', extShowAccretion);
    updateExtremes();
  });

  // Live-verified Predict-First Observatory Discovery Challenges (no hardcoded drift!)
  function renderDiscoveryChallenges() {
    const slot = container.querySelector('#obs-challenges-list');
    if (!slot) return;
    const siriusB = engine.astrophysics.getStar('sirius-b');
    const betel = engine.astrophysics.getStar('betelgeuse');
    const trapE = engine.astrophysics.getExoplanet('trappist-1-e');
    const trapDip = trapE ? Math.round(engine.astrophysics.transitLightCurveSamples({ starRadius_solar: trapE.hostRadius_solar, planetRadius_rearth: trapE.planetRadius_rearth }).value.transitDepth_ppm) : 4900;
    const earthDip = Math.round(engine.astrophysics.transitLightCurveSamples({ starRadius_solar: 1, planetRadius_rearth: 1 }).value.transitDepth_ppm);
    const hstDiffMas = (1.22 * 550e-9 / 2.4) * engine.constants.arcsec_per_rad.value * 1000;
    const sgrTide = engine.gr.tidalAccelerationAtRadius(4.3e6 * engine.constants.GM_sun.value, engine.gr.schwarzschildRadiusFromGM(4.3e6 * engine.constants.GM_sun.value).value, 2.0).value.horizonTidal_g;
    const cygTide = engine.gr.tidalAccelerationAtRadius(21.2 * engine.constants.GM_sun.value, engine.gr.schwarzschildRadiusFromGM(21.2 * engine.constants.GM_sun.value).value, 2.0).value.horizonTidal_g;

    const prompts = [
      {
        id: 'ch-wd-dim',
        q: 'Which star is hotter than Betelgeuse yet >100,000× dimmer?',
        options: ['Sirius B', 'Rigel', 'Vega'],
        answerIdx: 0,
        proof: `Sirius B has T=${siriusB?.teff_K} K vs Betelgeuse ${betel?.teff_K} K, yet L=${siriusB?.luminosity_solar} L☉ vs ${betel?.luminosity_solar?.toLocaleString('en-US')} L☉ because a white dwarf is Earth-sized.`,
      },
      {
        id: 'ch-transit-dip',
        q: 'Which causes a deeper relative transit dip (ΔF/F): TRAPPIST-1e or Earth around the Sun?',
        options: ['TRAPPIST-1e', 'Earth–Sun', 'Same dip'],
        answerIdx: 0,
        proof: `TRAPPIST-1e dims its tiny M-dwarf by ${trapDip.toLocaleString('en-US')} ppm vs Earth–Sun ${earthDip} ppm (~${Math.round(trapDip / Math.max(1, earthDip))}× deeper!).`,
      },
      {
        id: 'ch-hst-m87',
        q: 'Can HST (2.4 m at 550 nm) resolve M87*’s ~42 μas shadow?',
        options: ['Yes, easily', 'No — too blurry', 'Only at 2 μm'],
        answerIdx: 1,
        proof: `HST diffraction limit is ${hstDiffMas.toFixed(0)} mas (${Math.round(hstDiffMas * 1000).toLocaleString('en-US')} μas) — over 1,000× wider than M87*; Earth-baseline EHT VLBI is required.`,
      },
      {
        id: 'ch-gentle-bh',
        q: 'Which black hole has a gentle (<10 g) 2 m tidal pull at its event horizon?',
        options: ['Cygnus X-1', 'Sagittarius A*', 'Both spaghettify'],
        answerIdx: 1,
        proof: `Sgr A* horizon tide = ${sgrTide.toExponential(1)} g (survivable crossing!) vs Cygnus X-1 = ${cygTide.toExponential(1)} g (spaghettifies outside r_s).`,
      },
    ];

    slot.innerHTML = '';
    prompts.forEach((p) => {
      const box = document.createElement('div');
      box.className = 'callout';
      box.style.margin = '0';
      const title = document.createElement('div');
      title.innerHTML = `<strong>${escapeHtml(p.q)}</strong>`;
      const row = document.createElement('div');
      row.className = 'pill-row';
      row.style.marginTop = '6px';
      const out = document.createElement('div');
      out.className = 'muted-note';
      out.style.marginTop = '6px';
      out.style.display = 'none';
      p.options.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn';
        btn.dataset.chopt = `${p.id}-${i}`;
        btn.textContent = opt;
        btn.addEventListener('click', () => {
          const ok = i === p.answerIdx;
          out.style.display = 'block';
          out.innerHTML = `<strong style="color:${ok ? 'var(--color-exact)' : 'var(--color-warn)'};">${ok ? '✓ Correct:' : '✕ Not quite:'}</strong> ${escapeHtml(p.proof)}`;
        });
        row.appendChild(btn);
      });
      box.append(title, row, out);
      slot.appendChild(box);
    });
  }
  renderDiscoveryChallenges();

  obsWaveSel.addEventListener('change', () => {
    obsWavelength_nm = Number(obsWaveSel.value);
    updateGalaxies();
  });

  container.querySelectorAll('#obs-ext-filters [data-efilt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      extFilter = btn.dataset.efilt;
      container.querySelectorAll('#obs-ext-filters [data-efilt]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.efilt === extFilter ? 'active active-exact' : ''}`;
      });
      updateExtremes();
    });
  });

  extSel.addEventListener('change', () => {
    extSpinOverride = null;
    engine.bus.publish({ obsExtremeId: extSel.value });
  });

  extSpinSlider.addEventListener('input', () => {
    extSpinOverride = Number(extSpinSlider.value) / 1000;
    obsScheduler.schedule({ sub: 'extremes' });
  });

  container.querySelector('#obs-ext-gravity-btn').addEventListener('click', () => {
    const ext = engine.astrophysics.getExtreme(engine.bus.getSnapshot().obsExtremeId) ?? extremes[0];
    let targetBodyId = 'custom-bh';
    if (ext.id === 'sgr-a-star-ext') targetBodyId = 'sgr-a-star';
    else if (ext.id === 'm87-star-ext') targetBodyId = 'm87-star';
    else if (ext.category === 'pulsar' || ext.category === 'magnetar') {
      const nsMatch = engine.cosmicBodies.bodies.find((b) => b.id.includes('neutron'));
      if (nsMatch) targetBodyId = nsMatch.id;
    }
    const extPayload = extSpinOverride !== null ? { ...ext, spinChi: extSpinOverride } : ext;
    const gravityIntent = buildGravityIntentFromObservatory(extPayload, engine.constants);
    engine.bus.publish({
      activeWorkspace: 'gravity',
      bodyId: targetBodyId,
      mass_kg: ext.mass_solar * engine.constants.M_sun.value,
      gravityIntent,
    });
  });

  mmEventSel.addEventListener('change', () => {
    engine.bus.publish({ obsEventId: mmEventSel.value });
  });

  container.querySelectorAll('#obs-mm-wave-pills [data-wave]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mmWavelength_m = Number(btn.dataset.wave);
      mmWaveInput.value = String(btn.dataset.wave);
      container.querySelectorAll('#obs-mm-wave-pills [data-wave]').forEach((b) => {
        b.className = `pill-btn ${b === btn ? 'active active-exact' : ''}`;
      });
      updateMultiMessenger();
    });
  });

  mmWaveInput.addEventListener('input', () => {
    const parsed = Number(mmWaveInput.value.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      mmWavelength_m = parsed;
      obsScheduler.schedule({ sub: 'multimessenger' });
    }
  });

  dpQuerySel.addEventListener('change', () => updateDataPacks());

  container.querySelector('#obs-dp-copy-query').addEventListener('click', async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(dpQueryOut.textContent);
        toast?.('Copied ADQL query to clipboard');
      } else {
        toast?.('Select and copy ADQL query text manually');
      }
    } catch {
      toast?.('Select and copy ADQL query text manually');
    }
  });

  container.querySelector('#obs-dp-demo-btn').addEventListener('click', async () => {
    if (!runsStore?.saveDataset) return;
    const saved = await runsStore.saveDataset({
      datasetId: 'sample-gaia-local-mini',
      name: 'Gaia DR3 Solar-Neighborhood Demo Pack',
      sourceOrg: 'ESA Gaia DPAC (Offline Demo)',
      releaseVersion: 'DR3-demo-1.0',
      category: 'stars',
      records: [
        { name: 'Barnard Star', parallax_mas: 546.9759, teff_K: 3134, dist_pc: 1.8282 },
        { name: 'Wolf 359', parallax_mas: 415.1794, teff_K: 2800, dist_pc: 2.4086 },
        { name: 'Lalande 21185', parallax_mas: 392.7529, teff_K: 3547, dist_pc: 2.5461 },
      ],
    });
    toast?.(`Saved "${saved.name}" (${saved.recordCount} records)`);
    await updateDataPacks({ forceReload: true });
  });

  container.querySelector('#obs-dp-import-btn').addEventListener('click', () => dpFileInput.click());

  dpFileInput.addEventListener('change', async () => {
    const f = dpFileInput.files?.[0];
    if (!f || !runsStore?.saveDataset) return;
    try {
      const parsed = JSON.parse(await f.text());
      const records = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.records) ? parsed.records : null;
      if (!records) throw new Error('Expected JSON array or { name, records: [...] }');
      const saved = await runsStore.saveDataset({
        datasetId: parsed?.datasetId ?? `user-${f.name.replace(/[^a-z0-9_-]/gi, '-').toLowerCase()}`,
        name: parsed?.name ?? f.name,
        sourceOrg: parsed?.sourceOrg ?? 'Local JSON Import',
        releaseVersion: parsed?.releaseVersion ?? 'user-import',
        category: parsed?.category ?? 'exoplanets',
        records,
      });
      toast?.(`Imported "${saved.name}" (${saved.recordCount} records)`);
      await updateDataPacks({ forceReload: true });
    } catch (err) {
      toast?.(`Dataset import failed: ${err.message}`);
    } finally {
      dpFileInput.value = '';
    }
  });

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      stopEvoPlayback();
      stopExoPlayback();
    }
  };
  const onPageHide = () => {
    stopEvoPlayback();
    stopExoPlayback();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);

  const unsubBus = engine.bus.subscribe((snap, patch) => {
    if ('observatoryIntent' in patch && snap.observatoryIntent) {
      applyObservatoryIntent(snap.observatoryIntent);
      return;
    }
    if ('obsStarId' in patch && patch.activeWorkspace === 'observatory') {
      if (snap.obsStarId && Array.from(starASel.options ?? starASel.children ?? []).some((o) => o.value === snap.obsStarId)) {
        starASel.value = snap.obsStarId;
      }
      if (activeSub !== 'stars') {
        switchSub('stars');
        return;
      }
    }
    if ('obsStarId' in patch || 'obsCompareStarId' in patch || 'obsPlanetId' in patch || 'obsGalaxyId' in patch || 'obsExtremeId' in patch || 'obsEventId' in patch || 'cosmoModelId' in patch) {
      update();
    }
  });

  const bootSnap = engine.bus.getSnapshot();
  if (bootSnap.observatoryIntent) {
    applyObservatoryIntent(bootSnap.observatoryIntent);
  } else {
    update();
  }

  return {
    setSubtab: (s) => switchSub(s),
    applyLearningAction: (action = {}) => {
      if (action.subtab) switchSub(action.subtab);
      if (action.skyMode !== undefined) {
        const want = action.skyMode ? 'sky' : 'hr';
        if (starViewMode !== want) container.querySelector('#obs-sky-mode-pill')?.click();
      }
    },
    getLearningState: () => ({
      subtab: activeSub,
      starViewMode,
      starId: engine.bus.getSnapshot().obsStarId,
      planetId: engine.bus.getSnapshot().obsPlanetId,
    }),
    getExplainContext: () => {
      if (activeSub === 'datapacks') {
        return {
          workspaceId: 'observatory',
          mode: 'datapacks',
          provenance: 'GENERAL_CONCEPT',
          revision: explainRev,
          timestampMs: Date.now(),
          missingReason: 'Data Packs manages offline catalog attribution, ADQL templates, and local JSON imports rather than computing an active astrophysical model.',
          insight: null,
        };
      }
      const snapOk =
        (activeSub === 'stars' && Boolean(lastObsStarSnap)) ||
        (activeSub === 'evolution' && Boolean(lastObsEvoSnap)) ||
        (activeSub === 'exoplanets' && Boolean(lastObsExoSnap)) ||
        (activeSub === 'galaxies' && Boolean(lastObsGalSnap)) ||
        (activeSub === 'extremes' && Boolean(lastObsExtSnap)) ||
        (activeSub === 'multimessenger' && Boolean(lastObsMmSnap));
      if (!snapOk) return null;
      const ins = buildObsInsightPayload();
      if (!ins) return null;
      return {
        workspaceId: 'observatory',
        mode: activeSub === 'stars' && starViewMode === 'sky' ? 'stars:sky' : activeSub,
        provenance: activeSub === 'evolution' ? 'ILLUSTRATIVE_EXAMPLE' : 'ACTIVE_CALCULATION',
        revision: explainRev,
        timestampMs: Date.now(),
        insight: ins,
        inputsUsed: ins.title,
        formattedValue: ins.summary,
        unit: activeSub === 'stars' ? 'K / L☉ / pc' : activeSub === 'exoplanets' ? 'ppm / m/s / K' : activeSub === 'multimessenger' ? 'eV / m' : 'SI / Solar',
        sourceRef: 'RelativMap data/observatory-catalog.json & core/physics/astrophysics.js',
        chartAxes:
          activeSub === 'stars' && starViewMode === 'sky'
            ? ['Longitude: Right Ascension (0h..24h)', 'Latitude: Declination (−90°..+90°)']
            : activeSub === 'stars'
              ? ['Horizontal (INVERTED): Hot blue T_eff (LEFT) to cool red M (RIGHT)', 'Vertical: Log₁₀ Luminosity L / L☉']
              : ['Horizontal: active astronomical coordinate/phase', 'Vertical: calculated physical observable'],
        chartLegend: activeSub === 'stars'
          ? ['Main Sequence diagonal = core H-burning stars', 'Upper-right = giants · Lower-left = white dwarfs']
          : ['Teal = computed active model curve/point', 'Gold = observational threshold / uncertainty marker'],
        chartHowToRead: activeSub === 'stars'
          ? 'Caution: HR axes run HOT-LEFT to COOL-RIGHT. Toggle 3D ICRS Sky to inspect true sky coordinates.'
          : 'Adjust selectors and sliders above to inspect how real catalog parameters and physics models respond.',
        nextExperimentTip: activeSub === 'extremes'
          ? 'Tap Open in Gravity to compute full Schwarzschild/Kerr curvature for this compact object.'
          : 'Compare two objects side-by-side or explore Data Packs for archive provenance.',
      };
    },
    onShow() {
      renderer.resize();
      exoDetectRenderer?.resize();
      update();
    },
    onHide() {
      stopEvoPlayback();
      stopExoPlayback();
    },
    destroy() {
      isDestroyed = true;
      stopEvoPlayback();
      stopExoPlayback();
      obsScheduler.destroy();
      unsubObsLayers?.();
      unsubBus();
      adaptive.destroy();
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      renderer.destroy();
      exoDetectRenderer?.destroy();
    },
  };
}
