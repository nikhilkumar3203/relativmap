/**
 * Workspace 5: Cosmos (Cosmic Evolution, Expansion & Observable Universe).
 * Stage 19 Foundation:
 *  - Expansion & Grid: FLRW scale factor a(t), Hubble H(z), animated comoving grid,
 *    recession rate v_rec = H*D_p vs local SR speed, and CMB T(z).
 *  - Distances & Redshift: Adaptive G7-K15 distance suite (D_C, D_M, D_A, D_L, t_L, c*t_L, t(z)),
 *    D(z) plotter highlighting D_A turnaround peak, and Cosmological vs Doppler vs Gravitational contrast.
 */

import { createCosmosRenderer, drawOmegaHistoryChart } from '../render/cosmos-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';
import { buildGravityIntentFromCosmos } from '../core/gravity-handoff.js';
import { buildVelocityIntentFromCosmos } from '../core/velocity-handoff.js';
import { buildObservatoryIntentFromCosmos } from '../core/observatory-handoff.js';
import { buildTransitIntentFromCosmos } from '../core/transit-handoff.js';
import { buildAtlasIntentFromCosmos } from '../core/atlas-handoff.js';
import { buildVerifyIntentFromWorkspace } from '../core/verify-handoff.js';
import { COSMOS_SUBTABS, normalizeCosmosHandoff } from '../core/cosmos-handoff.js';
import { buildCosmosCardSpec } from './cosmos-export.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';
import {
  VIEWPORT_MODES,
  createLayerManager,
  createExperimentStateManager,
  createParameterScheduler,
} from '../core/interaction-engine.js';

const Z_SLIDER_MAX = 20;

export function mountCosmosView(container, { engine, inspector, toast, exportDialog }) {
  const isRealBrowser = typeof window !== 'undefined' && typeof window.innerWidth === 'number';
  let isDestroyed = false;

  const presets = engine.cosmology.presets;
  const targets = engine.cosmology.referenceObjects;
  const milestones = engine.cosmology.milestones;

  container.innerHTML = `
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

    <div id="cos-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div class="canvas-stage spacetime-stage">
        <canvas id="cosmos-canvas" aria-label="Interactive FLRW comoving expansion grid and cosmological distance curves"></canvas>
      </div>
    </div>

    <div id="cos-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Choose a Cosmos tool:</strong> <em>Expansion</em> (comoving grid), <em>Distances</em> (6 FLRW measures &amp; redshift contrast), <em>Horizons</em> (Particle vs Event vs Hubble sphere), <em>Timeline</em> (cosmic epochs), or <em>Compare &amp; Bridges</em>.</li>
        <li><strong>Expansion &amp; Timeline Layers:</strong> tap <strong>Layers</strong> above the canvas to toggle Horizon boundaries or switch Timeline between <em>Scale Factor a(t)</em>, <em>Real 13-Galaxy Wedge</em>, and the explicitly procedural <em>Cosmic Web (L5)</em>!</li>
      </ul>
      <div class="callout" id="cos-visual-callout" style="margin-top:0;"></div>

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
                <button type="button" class="btn btn-sm" id="cos-grid-reset">Reset 3D</button>
                <span id="cos-grid-badge"></span>
              </div>
            </div>
            <ul class="guide-points">
              <li><strong>Scrub &amp; orbit 3D cosmic expansion:</strong> move between photon emission (<span class="mono">0%</span>, <span class="mono">a = 1/(1+z)</span>) and today (<span class="mono">100%</span>, <span class="mono">a = 1</span>). Drag directly on the 3D cube to orbit or pinch-zoom; galaxies ride the lattice with zero local motion while proper spacing stretches.</li>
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
              <li><strong>Interactive D(z) plot:</strong> tap or drag horizontally on the chart to scrub redshift <span class="mono">z</span> directly (vertical swipes still scroll the page).</li>
            </ul>
            <div class="pill-row" id="cos-dist-range-pills" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" id="cos-drange-auto" data-drange="auto">Auto (0&ndash;6)</button>
              <button type="button" class="pill-btn" id="cos-drange-20" data-drange="20">0&ndash;20</button>
              <button type="button" class="pill-btn" id="cos-drange-log1100" data-drange="log1100">0&ndash;1100 (log)</button>
            </div>
            <div class="metric-grid" id="cos-dist-metrics"></div>
          </div>

          <div class="card" id="cos-redshift-card">
            <div class="card-header">
              <h2 class="card-title">Cosmological vs. Doppler vs. Gravity Redshift</h2>
              <span id="cos-red-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Same spectral shift (<span class="mono">1+z</span>), three distinct mechanisms:</strong> pick an emission line below to see photon wavelength stretching and compare what an equivalent flat-SR Doppler speed (<span class="mono">&beta;<sub>naive</sub></span>) or static Schwarzschild radius (<span class="mono">r/r<sub>s</sub></span>) would be.</li>
              <li><strong>EM Wavelength Strip:</strong> tracks rest <span class="mono">&lambda;<sub>0</sub></span> &rarr; observed <span class="mono">&lambda;<sub>obs</sub></span> band across UV, Visible, IR, and Microwave/Radio &mdash; caused by FLRW metric expansion, NOT SR motion.</li>
            </ul>
            <div class="pill-row" id="cos-line-pills">
              <button type="button" class="pill-btn active active-exact" id="cos-line-lya" data-cnm="121.6">121.6 nm Ly-&alpha;</button>
              <button type="button" class="pill-btn" id="cos-line-hb" data-cnm="486.1">486.1 nm H-&beta;</button>
              <button type="button" class="pill-btn" id="cos-line-ref" data-cnm="532">532 nm Ref</button>
              <button type="button" class="pill-btn" id="cos-line-ha" data-cnm="656.3">656.3 nm H-&alpha;</button>
            </div>
            <div class="cos-em-strip" id="cos-em-strip" aria-label="Electromagnetic wavelength cosmological redshift strip"></div>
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
              <li><strong>Interactive light cone:</strong> toggle each boundary independently below, drag the epoch slider (or tap/drag the chart horizontally) across <span class="mono">a = 0.04&ndash;1.40</span>, or press <em>&#9654; Trace Photon</em> to watch superluminal light cross <span class="mono">R<sub>H</sub></span>.</li>
            </ul>
            <div class="pill-row" style="margin-bottom:8px;">
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;">
                <input id="cos-hor-toggle-ph" type="checkbox" checked />
                <span>Particle Horizon</span>
              </label>
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;">
                <input id="cos-hor-toggle-eh" type="checkbox" checked />
                <span>Event Horizon</span>
              </label>
              <label class="toggle-chip" style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;">
                <input id="cos-hor-toggle-rh" type="checkbox" checked />
                <span>Hubble Sphere</span>
              </label>
            </div>
            <div class="field" style="margin-bottom:8px;">
              <label for="cos-hor-epoch-slider">Light-Cone Epoch: <span id="cos-hor-epoch-lbl" class="mono" style="color:var(--color-exact);">a=0.500 &middot; z=1.00</span></label>
              <div class="btn-row" style="align-items:center;">
                <input id="cos-hor-epoch-slider" type="range" min="40" max="1400" step="10" value="500" style="flex:1 1 130px;" />
                <button type="button" class="btn btn-sm btn-primary" id="cos-hor-play-btn">&#9654; Trace Photon</button>
              </div>
            </div>
            <div class="metric-grid" id="cos-hor-metrics"></div>
            <div id="cos-hor-dcompare"></div>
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
              <li><strong>Slide or play across cosmic epochs:</strong> inspect computed age, scale factor <span class="mono">a</span>, redshift <span class="mono">z</span>, and CMB temperature <span class="mono">T(z)</span> alongside explicit observational vs. theoretical model tags.</li>
            </ul>
            <div class="btn-row" style="margin-bottom:8px;">
              <button type="button" class="btn btn-sm" id="cos-tl-prev">&lsaquo; Step</button>
              <button type="button" class="btn btn-sm btn-primary" id="cos-tl-play">&#9654; Play</button>
              <button type="button" class="btn btn-sm" id="cos-tl-next">Step &rsaquo;</button>
              <button type="button" class="btn btn-sm" id="cos-tl-reset">&#8634; Reset</button>
            </div>
            <div class="field">
              <label for="cos-tl-slider">Epoch Milestone: <span id="cos-tl-name" class="mono" style="color:var(--color-exact);"></span></label>
              <input id="cos-tl-slider" type="range" min="0" max="${Math.max(0, milestones.length - 1)}" step="1" value="${Math.max(0, milestones.findIndex((m) => m.id === 'recombination'))}" />
            </div>
            <div class="pill-row" id="cos-tl-pills" style="margin-top:8px;"></div>
            <ul class="guide-points" style="margin-top:10px;">
              <li><strong>Cosmic Energy Budget &Omega;(a):</strong> tracks how radiation (<span class="mono">&Omega;<sub>r</sub></span>), matter (<span class="mono">&Omega;<sub>m</sub></span>), dark energy (<span class="mono">&Omega;<sub>&Lambda;</sub></span>), and curvature (<span class="mono">&Omega;<sub>k</sub></span>) trade dominance across <span class="mono">a = 10<sup>&minus;4</sup>&ndash;2.5</span>.</li>
            </ul>
            <div class="canvas-stage cos-omega-stage">
              <canvas id="cos-omega-canvas" aria-label="Stacked cosmic energy density evolution across scale factor"></canvas>
            </div>
            <div class="muted-note mono" id="cos-tl-transitions" style="font-size:10.5px;margin-top:4px;"></div>
            <div class="metric-grid" id="cos-tl-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="cos-tl-callout" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-sr" id="cos-tl-jump">Inspect Epoch z in Lab</button>
              <button type="button" class="btn" id="cos-verify-btn">Audit Cosmology in Verify &rarr;</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Cosmic Structure Scope</h2>
            </div>
            <ul class="guide-points">
              <li><strong>No fake survey catalogs:</strong> switch between the <span class="mono">a(t)</span> expansion plot, the <strong>Real 13-Galaxy Redshift Wedge</strong> (curated <em>Observatory</em> catalog only), or an explicitly watermarked <strong>L5 procedural filament schematic</strong> (NOT SDSS/DESI data).</li>
            </ul>
            <div class="pill-row" id="cos-tl-view-pills">
              <button type="button" class="pill-btn active active-exact" data-tlview="scale">a(t) Curve</button>
              <button type="button" class="pill-btn" data-tlview="wedge">Real 13-Galaxy Wedge</button>
              <button type="button" class="pill-btn" data-tlview="filament">Filament Schematic (L5)</button>
            </div>
            <div class="cos-web-note" id="cos-web-note"></div>
          </div>
        </div>

        <div id="cos-panel-compare" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Custom FLRW Parameters &amp; Model B Comparison</h2>
              <span id="cos-cmp-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Quick comparisons:</strong> tap a preset pair below to contrast classic cosmologies (Hubble tension, matter-only, curvature, or phantom dark energy), or drag sliders directly.</li>
              <li><strong>Constrained vs. Independent Parameters:</strong> toggle <em>Enforce Flatness</em> to automatically lock <span class="mono">&Omega;<sub>&Lambda;</sub> = 1 &minus; &Omega;<sub>m</sub> &minus; &Omega;<sub>r</sub></span> (<span class="mono">&Omega;<sub>k</sub> = 0</span>), or uncheck it to unlock arbitrary spatial curvature (<span class="mono">&Omega;<sub>k</sub></span>) and test open/closed universes.</li>
              <li><strong>Physical consistency check:</strong> combinations with <span class="mono">H&sup2; &le; 0</span> along the light trajectory (bounce/turnaround) halt safely with an explicit notice rather than producing fake distances.</li>
            </ul>
            <div class="pill-row" id="cos-cmp-quick-pills" style="margin-bottom:8px;">
              <button type="button" class="pill-btn" data-cquick="planck-shoes">Planck vs SH0ES</button>
              <button type="button" class="pill-btn" data-cquick="planck-eds">Planck vs EdS</button>
              <button type="button" class="pill-btn" data-cquick="open-closed">Open vs Closed</button>
              <button type="button" class="pill-btn" data-cquick="phantom">Phantom w = &minus;1.3</button>
            </div>
            <div class="pill-row" id="cos-cmp-metric-pills" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-cmetric="dc">D_C(z)</button>
              <button type="button" class="pill-btn" data-cmetric="da">D_A(z)</button>
              <button type="button" class="pill-btn" data-cmetric="dl">D_L(z)</button>
              <button type="button" class="pill-btn" data-cmetric="hz">H(z)</button>
              <button type="button" class="pill-btn" data-cmetric="at">a(t)</button>
            </div>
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
            <div id="cos-cmp-rip-note" class="cos-rip-note" style="display:none;"></div>
            <div class="metric-grid" id="cos-cmp-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="cos-cmp-callout" style="margin-top:10px;"></div>
            <details class="eq-details" id="cos-friedmann-eq" style="margin-top:10px;">
              <summary>Live Friedmann Equation (Model A substituted at active z)</summary>
              <div class="mono" id="cos-friedmann-body" style="font-size:11px;line-height:1.5;margin-top:6px;"></div>
            </details>
          </div>

          <details class="card eq-details">
            <summary>Quick Cosmology Challenges (Predict-First &middot; 4 Live-Verified Prompts)</summary>
            <ul class="guide-points" style="margin-top:8px;">
              <li><strong>Test your intuition:</strong> pick an answer first — each proof is computed live from <span class="mono">cosmology.js</span> with zero hardcoded drift.</li>
            </ul>
            <div class="list-stack" id="cos-challenges-list" style="margin-top:8px;"></div>
          </details>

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

  const subtabsRow = container.querySelector('.subtab-row.wrap-5');
  const viewportWrap = container.querySelector('#cos-viewport-stage-wrap');
  const controlsStack = container.querySelector('#cos-controls-stack');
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
  const horTogglePh = container.querySelector('#cos-hor-toggle-ph');
  const horToggleEh = container.querySelector('#cos-hor-toggle-eh');
  const horToggleRh = container.querySelector('#cos-hor-toggle-rh');
  const horEpochSlider = container.querySelector('#cos-hor-epoch-slider');
  const horEpochLbl = container.querySelector('#cos-hor-epoch-lbl');
  const horPlayBtn = container.querySelector('#cos-hor-play-btn');
  const horDCompareEl = container.querySelector('#cos-hor-dcompare');
  const emStripEl = container.querySelector('#cos-em-strip');
  const omegaCanvas = container.querySelector('#cos-omega-canvas');
  const tlPlayBtn = container.querySelector('#cos-tl-play');
  const tlTransitionsEl = container.querySelector('#cos-tl-transitions');
  const webNoteEl = container.querySelector('#cos-web-note');
  const cmpRipNoteEl = container.querySelector('#cos-cmp-rip-note');
  const friedmannBodyEl = container.querySelector('#cos-friedmann-body');

  let activeSub = 'expansion'; // 'expansion' | 'distances' | 'horizons' | 'timeline' | 'compare'
  let simProgress = 1.0;
  let restWavelength_nm = 121.6;
  let animating = false;
  let horAnimating = false;
  let tlPlaying = false;
  let tlTimer = null;
  let tlViewMode = 'scale'; // 'scale' | 'wedge' | 'filament'
  let cmpMetric = 'dc'; // 'dc' | 'da' | 'dl' | 'hz' | 'at'
  let distRangeMode = 'auto'; // 'auto' | '20' | 'log1100'
  let horizonLayers = { ph: true, eh: true, rh: true };
  let horScrubA = null;
  let internalBusPublish = false;
  let pointerState = null;
  let milestoneIdx = Math.max(0, milestones.findIndex((m) => m.id === 'recombination'));
  let compareModelBId = 'shoes-2022';
  let extendedZ = false;
  let lastIntentSeq = 0;
  let cachedCoreKey = '';
  let cachedCore = null;
  let cachedCurveKey = '';
  let cachedCurves = null;
  let cachedTransKey = '';
  let cachedTransitions = null;
  let cachedDensKey = '';
  let cachedDensityPts = null;
  let cachedWedgeKey = '';
  let cachedWedgeGalaxies = null;
  let cachedCmpHistKey = '';
  let cachedCmpHistA = null;
  let cachedCmpHistB = null;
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
  let syncingCosLayers = false;
  let lastCosSnap = null;
  let explainRev = 0;

  const cosLayerManager = createLayerManager([
    {
      id: 'hor-ph',
      label: 'Particle Horizon (D_ph)',
      description: 'Furthest region whose Big Bang light has reached us at cosmic epoch a.',
      dataSource: 'FLRW Null Integral c∫dt/a(t)',
      tier: 'EXACT_MODEL',
      defaultActive: true,
    },
    {
      id: 'hor-eh',
      label: 'Cosmic Event Horizon (D_eh)',
      description: 'Boundary beyond which photons emitted now never reach us under Λ acceleration.',
      dataSource: 'FLRW Future Integral c∫_t^∞ dt/a',
      tier: 'EXACT_MODEL',
      defaultActive: true,
    },
    {
      id: 'hor-rh',
      label: 'Hubble Sphere (R_H = c/H)',
      description: 'Proper distance where recessional flow hits v_rec = c (NOT a physical horizon!).',
      dataSource: 'H(a) Friedmann Solution',
      tier: 'EXACT_MODEL',
      defaultActive: true,
    },
    {
      id: 'tl-scale',
      label: 'Scale Factor Trajectory a(t)',
      description: 'Cosmic expansion factor vs time showing matter deceleration & Λ acceleration.',
      dataSource: 'FLRW Scale History Solver',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'cos-tl-view',
      defaultActive: true,
    },
    {
      id: 'tl-wedge',
      label: 'Real 13-Galaxy Redshift Wedge',
      description: 'Polar RA vs log(1+D_C) plotting exclusively curated NED/JADES catalog targets.',
      dataSource: 'Observatory NED/JWST Catalog',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'cos-tl-view',
      defaultActive: false,
    },
    {
      id: 'tl-filament',
      label: 'Procedural Cosmic Web (L5 — NOT Survey!)',
      description: 'Seeded procedural filament illustration showing scale stretch; NEVER survey data.',
      dataSource: 'Seeded Procedural Schematic (L5)',
      tier: 'EDUCATIONAL_VISUAL',
      exclusiveGroup: 'cos-tl-view',
      defaultActive: false,
    },
  ]);

  function setCosLayerSafe(id, active) {
    syncingCosLayers = true;
    try {
      cosLayerManager.setActive(id, active);
    } finally {
      syncingCosLayers = false;
    }
  }

  const cosExperimentManager = createExperimentStateManager({
    workspace: 'cosmos',
    presets: [
      {
        id: 'hubble-tension',
        label: 'Planck 2018 vs SH0ES (z = 1.0)',
        description: 'Direct comparison of early-CMB (67.4) vs local-ladder (73.0 km/s/Mpc) Hubble tension.',
        tier: 'EXACT_MODEL',
        params: { sub: 'compare', modelId: 'planck-2018', compareB: 'shoes-2022', z: 1.0 },
      },
      {
        id: 'da-turnaround',
        label: 'Angular Diameter Peak (z = 1.60)',
        description: 'Inspect why distant galaxies appear larger again beyond the D_A maximum near z ≈ 1.6.',
        tier: 'EXACT_MODEL',
        params: { sub: 'distances', modelId: 'planck-2018', z: 1.6 },
      },
      {
        id: 'recombination-cmb',
        label: 'CMB Recombination (z = 1089.9)',
        description: 'Examine radiation-to-matter dawn at T = 3,000 K and ~380 kyr cosmic age.',
        tier: 'EXACT_MODEL',
        params: { sub: 'timeline', modelId: 'planck-2018', z: 1089.92, tlViewMode: 'scale', milestoneId: 'recombination' },
      },
      {
        id: 'future-event-horizon',
        label: 'Accelerating Horizons (a = 0.04..1.4)',
        description: 'Trace Particle Horizon, Hubble Sphere & Asymptotic Λ Event Horizon across epochs.',
        tier: 'EXACT_MODEL',
        params: { sub: 'horizons', modelId: 'planck-2018', z: 1.5 },
      },
    ],
  });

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
    const isLog = distRangeMode === 'log1100';
    const zMaxCurve = isLog
      ? 1100
      : distRangeMode === '20'
        ? 20
        : (zTarget > 6 && zTarget <= 25 ? Math.ceil(zTarget + 1) : 6);
    const key = `${p.modelId}|${p.H0_km_s_Mpc}|${p.omegaM}|${p.omegaLambda}|${p.w0}|${p.includeRadiation}|${p.enforceFlatness}|${distRangeMode}|${zMaxCurve}`;
    if (key === cachedCurveKey && cachedCurves) return cachedCurves;
    const steps = isLog ? 56 : 48;
    const pts = [];
    for (let i = 0; i <= steps; i += 1) {
      const z = isLog ? Math.pow(1 + zMaxCurve, i / steps) - 1 : (zMaxCurve * i) / steps;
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

  function fmtWavelengthShort(nm) {
    if (nm >= 1e9) return `${(nm / 1e9).toExponential(2)} m`;
    if (nm >= 1e6) return `${(nm / 1e6).toFixed(2)} mm`;
    if (nm >= 2000) return `${(nm / 1000).toFixed(2)} µm`;
    return `${nm.toFixed(1)} nm`;
  }

  function renderEmStrip(red) {
    if (!emStripEl || !red) return;
    const restMeta = engine.sr.classifyEmBandAndHex(red.restWavelength_nm);
    const obsMeta = engine.sr.classifyEmBandAndHex(red.observedWavelength_nm);
    const logMin = Math.log10(50);
    const logMax = Math.log10(1e7);
    const posPct = (nm) => {
      const u = (Math.log10(Math.max(50, Math.min(1e7, nm))) - logMin) / (logMax - logMin);
      return Math.max(2, Math.min(98, u * 100));
    };
    const restPos = posPct(red.restWavelength_nm);
    const obsPos = posPct(red.observedWavelength_nm);
    emStripEl.innerHTML = `
      <div class="cos-em-rail">
        <div class="cos-em-marker is-rest" style="left:${restPos.toFixed(2)}%;background:${restMeta.colorHex};" title="Rest wavelength">
          <span class="cos-em-marker-lbl mono" style="color:${restMeta.colorHex};">Rest ${escapeHtml(fmtWavelengthShort(red.restWavelength_nm))}</span>
        </div>
        <div class="cos-em-marker is-obs" style="left:${obsPos.toFixed(2)}%;background:${obsMeta.colorHex};" title="Observed wavelength">
          <span class="cos-em-marker-lbl mono" style="color:${obsMeta.colorHex};">Obs ${escapeHtml(fmtWavelengthShort(red.observedWavelength_nm))}</span>
        </div>
      </div>
      <div class="cos-em-ticks mono">
        <span>50 nm UV</span>
        <span>400–750 nm Vis</span>
        <span>10 µm IR</span>
        <span>10 mm Radio</span>
      </div>
      <div class="cos-em-summary">
        <span><strong>${escapeHtml(restMeta.band)}</strong> &rarr; <strong style="color:${obsMeta.colorHex};">${escapeHtml(obsMeta.band)}</strong></span>
        <span class="mono">Stretch &times;${red.stretchFactor.toFixed(3)} &middot; E/E<sub>0</sub>=${(red.photonEnergyRatio * 100).toFixed(2)}%</span>
        <span class="muted-note" style="font-size:10px;">FLRW metric stretch (not SR Doppler)</span>
      </div>
    `;
  }

  function interpolateHorHist(pts, aVal) {
    if (!Array.isArray(pts) || pts.length === 0) return null;
    const valid = pts.filter((pt) => Number.isFinite(pt.age_Gyr));
    if (valid.length === 0) return null;
    if (valid.length === 1) return valid[0];
    const clamped = Math.max(valid[0].a, Math.min(valid[valid.length - 1].a, aVal));
    let i = 0;
    while (i < valid.length - 2 && valid[i + 1].a < clamped) i += 1;
    const p0 = valid[i];
    const p1 = valid[i + 1];
    const t = p1.a > p0.a ? (clamped - p0.a) / (p1.a - p0.a) : 0;
    const lerp = (u, v) => (Number.isFinite(u) && Number.isFinite(v) ? u + (v - u) * t : null);
    const a = clamped;
    const z = 1 / a - 1;
    const age_Gyr = lerp(p0.age_Gyr, p1.age_Gyr);
    const hubbleRadius_Gly = lerp(p0.hubbleRadius_Gly, p1.hubbleRadius_Gly);
    const dEmit_Gly = a <= 1.0001 ? lerp(p0.lightConeProper_Gly, p1.lightConeProper_Gly) : null;
    const dNow_Gly = dEmit_Gly !== null ? dEmit_Gly / Math.max(1e-6, a) : null;
    return {
      a,
      z,
      age_Gyr,
      hubbleRadius_Gly,
      properParticleHorizon_Gly: lerp(p0.properParticleHorizon_Gly, p1.properParticleHorizon_Gly),
      properEventHorizon_Gly: lerp(p0.properEventHorizon_Gly, p1.properEventHorizon_Gly),
      dEmit_Gly,
      dNow_Gly,
      isSuperluminal: a <= 1.0001 && Number.isFinite(dEmit_Gly) && Number.isFinite(hubbleRadius_Gly) && dEmit_Gly > hubbleRadius_Gly,
    };
  }

  function renderHorCompare(pt, horFallback, distFallback, zFallback) {
    if (!horDCompareEl) return;
    if (pt && pt.a > 1.001) {
      const rhStr = Number.isFinite(pt.hubbleRadius_Gly) ? fmtLenGly(pt.hubbleRadius_Gly) : '—';
      const ehStr = Number.isFinite(pt.properEventHorizon_Gly) ? fmtLenGly(pt.properEventHorizon_Gly) : 'Unbounded (∞)';
      horDCompareEl.innerHTML = `
        <div class="cos-dcompare-grid">
          <div class="cos-dcompare-box">
            <div class="cos-dcompare-title">Future Epoch (a=${pt.a.toFixed(2)})</div>
            <div class="cos-dcompare-val mono" style="color:#CBD5E1;">t = ${fmtAge(pt.age_Gyr)}</div>
            <div class="cos-dcompare-sub">Beyond today&rsquo;s past light cone (a &gt; 1)</div>
          </div>
          <div class="cos-dcompare-box">
            <div class="cos-dcompare-title">Future Boundaries</div>
            <div class="cos-dcompare-val mono" style="color:#F59E0B;">R_H = ${escapeHtml(rhStr)}</div>
            <div class="cos-dcompare-sub">Event Horizon: ${escapeHtml(ehStr)}</div>
          </div>
        </div>
      `;
      return;
    }
    const a = pt ? pt.a : 1 / (1 + zFallback);
    const z = pt ? Math.max(0, pt.z) : zFallback;
    const dEmit = pt && Number.isFinite(pt.dEmit_Gly)
      ? pt.dEmit_Gly
      : (distFallback ? distFallback.comovingDistance_Gly / (1 + zFallback) : 0);
    const dNow = pt && Number.isFinite(pt.dNow_Gly)
      ? pt.dNow_Gly
      : (distFallback ? distFallback.comovingDistance_Gly : 0);
    const rh = pt && Number.isFinite(pt.hubbleRadius_Gly)
      ? pt.hubbleRadius_Gly
      : (horFallback ? horFallback.hubbleRadius_Gly : 0);
    const vEmitOverC = rh > 0 ? dEmit / rh : 0;
    const superluminal = vEmitOverC > 1;
    horDCompareEl.innerHTML = `
      <div class="cos-dcompare-grid">
        <div class="cos-dcompare-box">
          <div class="cos-dcompare-title">At Emission (D_emit &middot; a=${a.toFixed(3)})</div>
          <div class="cos-dcompare-val mono" style="color:${superluminal ? '#F43F5E' : '#38BDF8'};">${escapeHtml(fmtLenGly(dEmit))}</div>
          <div class="cos-dcompare-sub">${superluminal ? `v_rec=${vEmitOverC.toFixed(2)}c &gt; c (outside R_H=${escapeHtml(fmtLenGly(rh))} — still reaches us!)` : `Inside Hubble Sphere R_H=${escapeHtml(fmtLenGly(rh))}`}</div>
        </div>
        <div class="cos-dcompare-box">
          <div class="cos-dcompare-title">Today (D_now = D_C &middot; z=${z.toFixed(2)})</div>
          <div class="cos-dcompare-val mono" style="color:#2DD4BF;">${escapeHtml(fmtLenGly(dNow))}</div>
          <div class="cos-dcompare-sub">Space stretched ${(1 / Math.max(1e-6, a)).toFixed(2)}&times; during photon flight</div>
        </div>
      </div>
    `;
  }

  function prefersReducedMotion() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function stopTlPlayback() {
    if (tlTimer !== null) {
      clearTimeout(tlTimer);
      tlTimer = null;
    }
    tlPlaying = false;
    if (tlPlayBtn) tlPlayBtn.innerHTML = '&#9654; Play';
  }

  function stopGridAnim() {
    renderer.stopAnim();
    stopTlPlayback();
    animating = false;
    horAnimating = false;
    playBtn.innerHTML = '&#9654; Animate';
    if (horPlayBtn) horPlayBtn.innerHTML = '&#9654; Trace Photon';
  }

  function buildWedgeGalaxies(presetObj) {
    const gals = Array.isArray(engine.astrophysics?.galaxies) ? engine.astrophysics.galaxies : [];
    const MpcToGly = engine.constants.Mpc.value / (engine.constants.ly.value * 1e9);
    return gals.map((g) => {
      let distGly = 0;
      if (Number.isFinite(g.distance_Mpc)) {
        distGly = Math.max(0, g.distance_Mpc * MpcToGly);
      } else if (Number.isFinite(g.redshift) && g.redshift > 0) {
        try {
          distGly = engine.cosmology.cosmologicalDistances(g.redshift, presetObj).value.comovingDistance_Gly;
        } catch {
          distGly = 0;
        }
      }
      return {
        id: g.id,
        name: g.name,
        shortName: g.name.split(' (')[0],
        ra_deg: g.ra_deg,
        dec_deg: g.dec_deg,
        redshift: g.redshift,
        distGly,
      };
    });
  }

  function renderFriedmannEq(hub, presetObj, z) {
    if (!friedmannBodyEl || !hub || !presetObj) return;
    const o = 1 + z;
    const rTerm = presetObj.omegaR * Math.pow(o, 4);
    const mTerm = presetObj.omegaM * Math.pow(o, 3);
    const kTerm = presetObj.omegaK * o * o;
    const lTerm = presetObj.omegaLambda * Math.pow(o, 3 * (1 + presetObj.w0));
    friedmannBodyEl.innerHTML = [
      `H²(z)/H₀² = Ω_r(1+z)⁴ + Ω_m(1+z)³ + Ω_k(1+z)² + Ω_Λ(1+z)^(3(1+w₀))`,
      `At z=${zLabels(z)} (1+z=${o.toFixed(3)}, w₀=${presetObj.w0.toFixed(2)}):`,
      `  = ${rTerm.toExponential(2)} (rad) + ${mTerm.toFixed(3)} (mat) + ${kTerm.toFixed(3)} (curv) + ${lTerm.toFixed(3)} (DE)`,
      `  = ${(hub.E * hub.E).toFixed(4)}  →  E(z)=${hub.E.toFixed(4)}, H(z)=${hub.H_km_s_Mpc.toFixed(2)} km/s/Mpc, q(z)=${hub.decelerationQ.toFixed(3)}`,
    ].join('<br />');
  }

  function renderRipNote(presetObj, transitions) {
    if (!cmpRipNoteEl) return;
    if (presetObj && presetObj.w0 < -1 && presetObj.omegaLambda > 0 && Number.isFinite(transitions?.phantomRipTime_Gyr)) {
      cmpRipNoteEl.style.display = 'block';
      cmpRipNoteEl.innerHTML = `<strong>Phantom Big Rip Diagnostic (w₀ = ${presetObj.w0.toFixed(2)} &lt; −1):</strong> Analytical Λ-dominated asymptote predicts scale factor divergence in <strong>t_rip ≈ ${transitions.phantomRipTime_Gyr.toFixed(2)} Gyr</strong> from today. Violates the Null Energy Condition (hypothetical extrapolation, not a divergent numerical integral).`;
    } else {
      cmpRipNoteEl.style.display = 'none';
      cmpRipNoteEl.innerHTML = '';
    }
  }

  function renderCosmologyChallenges() {
    const slot = container.querySelector('#cos-challenges-list');
    if (!slot) return;
    const trP = engine.cosmology.findTransitionRedshifts('planck-2018').value;
    const cmpPS = engine.cosmology.compareCosmologies('planck-2018', 'shoes-2022', { z: 1.0 }).value;
    const edsHor = engine.cosmology.cosmicAgeAndHorizons(0, 'einstein-de-sitter').value;
    const pHor = engine.cosmology.cosmicAgeAndHorizons(0, 'planck-2018').value;
    const ageDiff = cmpPS.deltas?.presentAgeDiff_Gyr ?? 0;

    const prompts = [
      {
        id: 'cos-ch-da',
        q: 'In flat Planck 2018 ΛCDM, around what redshift does Angular-Diameter Distance D_A(z) peak?',
        options: ['z ≈ 0.63', 'z ≈ 1.59', 'z ≈ 10.6'],
        answerIdx: 1,
        proof: `D_A(z) peaks at z=${trP.zTurn.toFixed(3)} (${trP.dAMaxGly.toFixed(3)} Gly) because earlier galaxies emitted light when proper distance was smaller.`,
      },
      {
        id: 'cos-ch-acc',
        q: 'When did cosmic expansion switch from decelerating to accelerating (q = 0) in Planck 2018?',
        options: ['z ≈ 0.30', 'z ≈ 0.63', 'z ≈ 3.40'],
        answerIdx: 1,
        proof: `Deceleration flips sign at z_acc=${trP.zAcc.toFixed(3)} (earlier than matter–Λ equality z_eq=${trP.zEqML.toFixed(3)}, since dark energy carries negative pressure).`,
      },
      {
        id: 'cos-ch-eh',
        q: 'Which cosmology has an unbounded (infinite) future Event Horizon?',
        options: ['Planck 2018 ΛCDM', 'Einstein–de Sitter (Ω_Λ=0)', 'Flat de Sitter'],
        answerIdx: 1,
        proof: `EdS has finiteEventHorizon=${edsHor.hasFiniteEventHorizon} (Unbounded ∞) because without sustained acceleration (w < −1/3), light from any distance eventually arrives. Planck 2018 D_eh=${pHor.properEventHorizon_Gly.toFixed(2)} Gly.`,
      },
      {
        id: 'cos-ch-h0',
        q: 'How much older is the Universe under Planck 2018 (H₀=67.36) than SH0ES 2022 (H₀=73.04)?',
        options: ['~0.2 Gyr older', `~${ageDiff.toFixed(2)} Gyr older`, 'Same age'],
        answerIdx: 1,
        proof: `Higher local H₀ shrinks cosmic age: Planck t₀=${cmpPS.modelA.hor.presentAge_Gyr.toFixed(3)} Gyr vs SH0ES t₀=${cmpPS.modelB.hor.presentAge_Gyr.toFixed(3)} Gyr (Δt₀=+${ageDiff.toFixed(3)} Gyr).`,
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
        btn.dataset.cosch = `${p.id}-${i}`;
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

  function renderTimelineOmega(presetObj, activeA) {
    const pKey = `${presetObj.modelId}|${presetObj.H0_km_s_Mpc}|${presetObj.omegaM}|${presetObj.omegaLambda}|${presetObj.w0}|${presetObj.includeRadiation}|${presetObj.enforceFlatness}`;
    if (pKey !== cachedTransKey || !cachedTransitions) {
      cachedTransKey = pKey;
      cachedTransitions = engine.cosmology.findTransitionRedshifts(presetObj).value;
    }
    if (pKey !== cachedDensKey || !cachedDensityPts) {
      cachedDensKey = pKey;
      cachedDensityPts = engine.cosmology.densityHistory(presetObj, { aMin: 1e-4, aMax: 2.5, steps: 48 }).value.points;
    }
    drawOmegaHistoryChart(omegaCanvas, {
      points: cachedDensityPts,
      transitions: cachedTransitions,
      activeA,
    });
    if (tlTransitionsEl) {
      const tr = cachedTransitions;
      const parts = [
        tr.zEqMR !== null ? `z_eq(m-r)≈${Math.round(tr.zEqMR)}` : 'z_eq(m-r): none',
        tr.zAcc !== null ? `z_acc≈${tr.zAcc.toFixed(3)}` : 'z_acc: none',
        tr.zEqML !== null ? `z_eq(m-Λ)≈${tr.zEqML.toFixed(3)}` : 'z_eq(m-Λ): none',
        tr.zTurn !== null ? `D_A peak z≈${tr.zTurn.toFixed(2)}` : 'D_A peak: —',
      ];
      tlTransitionsEl.textContent = parts.join(' · ');
    }
  }

  function renderTimelineView() {
    container.querySelectorAll('#cos-tl-view-pills [data-tlview]').forEach((b) => {
      b.className = `pill-btn ${b.dataset.tlview === tlViewMode ? 'active active-exact' : ''}`;
    });
    if (webNoteEl) {
      if (tlViewMode === 'wedge') {
        webNoteEl.textContent = `Showing ${cachedWedgeGalaxies?.length ?? 13} real galaxies from data/observatory-catalog.json (zero fabricated galaxies; Local Group blueshifts M31/M33 highlighted in blue).`;
      } else if (tlViewMode === 'filament') {
        webNoteEl.textContent = 'L5 EDUCATIONAL_VISUAL — Procedural schematic (NOT SDSS/DESI). Deterministic seeded nodes illustrate gravitational expansion only.';
      } else {
        webNoteEl.textContent = 'Showing cosmic scale-factor trajectory a(t) derived from the active FLRW model.';
      }
    }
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
        onClick: () => engine.bus.publish({
          activeWorkspace: 'transit',
          transitIntent: buildTransitIntentFromCosmos({
            z,
            modelId: snap.cosmoModelId || 'planck-2018',
            dEventHorizon_Gly: horA.hasFiniteEventHorizon ? engine.cosmology.cosmicAgeAndHorizons(0, presetObjA).value.properEventHorizon_Gly : null,
          }),
        }),
      },
      {
        title: 'Atlas Bridge · Earth Corridor vs. Cosmic Scale',
        summary: `Your active Atlas geodesic (${atlasKm.toFixed(0)} km, ${((snap.distance_m || 12661540) / engine.constants.c.value * 1000).toFixed(1)} light-ms) spans 10^${ratioOrders.toFixed(1)}× smaller scale than Proper Distance D_C(z=${zLabels(z)}) = ${fmtLenGly(distA.comovingDistance_Gly)}.`,
        btnLabel: 'Return to Atlas Globe →',
        onClick: () => engine.bus.publish({
          activeWorkspace: 'atlas',
          atlasIntent: buildAtlasIntentFromCosmos({
            z,
            modelId: snap.cosmoModelId || 'planck-2018',
          }),
        }),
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
      {
        title: 'Verify Bridge · FLRW Etherington Reciprocity & Audited Models',
        summary: `Verify G7-K15 quadrature reciprocity D_L = (1+z)² D_A and Formal Model Provenance for z=${zLabels(z)} in ${snap.cosmoModelId || 'planck-2018'}.`,
        btnLabel: 'Audit Cosmology in Verify →',
        onClick: () => engine.bus.publish({
          activeWorkspace: 'verify',
          verifyIntent: buildVerifyIntentFromWorkspace({
            sourceWorkspace: 'cosmos',
            targetSub: 'crossmenu',
            contextLabel: `FLRW Etherington Reciprocity Audit (z=${zLabels(z)})`,
          }),
        }),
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
      container.querySelectorAll('#cos-dist-range-pills [data-drange]').forEach((btn) => {
        btn.className = `pill-btn ${btn.dataset.drange === distRangeMode ? 'active active-exact' : ''}`;
      });
      renderEmStrip(red);
      if (pKey !== cachedTransKey || !cachedTransitions) {
        cachedTransKey = pKey;
        cachedTransitions = engine.cosmology.findTransitionRedshifts(presetObj).value;
      }
      const { curves, zMaxCurve } = buildCurveSamples(presetObj, z);
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>Distance Divergence (${escapeHtml(presetObj.name)}):</strong> At <span class="mono">z = ${zLabels(z)}</span>, present proper separation is <strong>${fmtLenGly(dist.comovingDistance_Gly)}</strong> while light only crossed <strong>${fmtLenGly(dist.lightTravelDistance_Gly)}</strong> in lookback time.`;
      renderer.setState({
        mode: 'distances',
        params: presetObj,
        zTarget: z,
        curves,
        zMaxCurve,
        distRangeMode,
        transitions: cachedTransitions,
        activeDist: dist,
      });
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
      if (pKey !== cachedHistKey || !cachedHorHist) {
        cachedHistKey = pKey;
        cachedHorHist = engine.cosmology.sampleExpansionHistory({ aMin: 0.04, aMax: 1.4, steps: 34, rawParams: presetObj }).value.points;
      }
      const activeA = horScrubA !== null ? horScrubA : Math.max(0.04, Math.min(1.0, hub.a));
      const activePt = horScrubA !== null
        ? interpolateHorHist(cachedHorHist, activeA)
        : (Number.isFinite(hor.ageAtZ_Gyr)
          ? {
            a: hub.a,
            z,
            age_Gyr: hor.ageAtZ_Gyr,
            dEmit_Gly: z === 0 ? 0 : dist.comovingDistance_Gly / (1 + z),
            dNow_Gly: dist.comovingDistance_Gly,
            hubbleRadius_Gly: hor.hubbleRadius_Gly,
            properParticleHorizon_Gly: hor.properParticleHorizon_Gly,
            properEventHorizon_Gly: hor.properEventHorizon_Gly,
            isSuperluminal: z > 0 && (dist.comovingDistance_Gly / (1 + z)) > hor.hubbleRadius_Gly,
          }
          : null);
      if (horEpochSlider) horEpochSlider.value = String(Math.round(activeA * 1000));
      if (horEpochLbl) {
        horEpochLbl.textContent = activeA > 1.001
          ? `a=${activeA.toFixed(3)} · Future`
          : `a=${activeA.toFixed(3)} · z=${Math.max(0, 1 / activeA - 1).toFixed(2)}`;
      }
      renderHorCompare(activePt, hor, dist, z);
      container.querySelector('#cos-hor-callout').innerHTML = hor.hasFiniteEventHorizon
        ? `<strong>Cosmological Event Horizon Active:</strong> Signals emitted today beyond comoving <strong>${fmtLenGly(engine.cosmology.cosmicAgeAndHorizons(0, presetObj).value.comovingEventHorizon_Gly)}</strong> (now <span class="mono">z ≈ 1.8</span> in Planck ΛCDM) can never reach Earth, even though high-<span class="mono">z</span> past light outside <span class="mono">R<sub>H</sub></span> did reach us! <em>(Observable universe ≠ entire universe.)</em>`
        : `<strong>Unbounded Event Horizon:</strong> Without sustained accelerated expansion (<span class="mono">w &lt; −1/3</span>), light from arbitrarily distant galaxies can eventually reach us given infinite future time.`;
      visualCallout.className = 'callout gr';
      visualCallout.innerHTML = `<strong>Past Light-Cone Teardrop (${escapeHtml(presetObj.name)}):</strong> Light cone <span class="mono">D<sub>lc</sub>(t)</span> turns around precisely where it crosses the Hubble Sphere <span class="mono">R<sub>H</sub>(t)</span>, while the Particle Horizon encloses all light emitted since <span class="mono">t=0</span>.`;
      renderer.setState({
        mode: 'horizons',
        params: presetObj,
        zTarget: z,
        history: cachedHorHist,
        presentAge_Gyr: hor.presentAge_Gyr,
        horizonLayers: { ...horizonLayers },
        horScrubA: activeA,
        horActivePt: activePt,
        hasFiniteParticleHorizon: hor.hasFiniteParticleHorizon,
        hasFiniteEventHorizon: hor.hasFiniteEventHorizon,
      });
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
        renderTimelineOmega(presetObj, msH.a);
        if (tlViewMode === 'wedge' && (pKey !== cachedWedgeKey || !cachedWedgeGalaxies)) {
          cachedWedgeKey = pKey;
          cachedWedgeGalaxies = buildWedgeGalaxies(presetObj);
        }
        renderTimelineView();
        visualCallout.className = tlViewMode === 'filament' ? 'callout warn' : 'callout exact';
        visualCallout.innerHTML = tlViewMode === 'wedge'
          ? `<strong>Real 13-Galaxy Redshift Wedge:</strong> Plots exclusively the curated <em>Observatory</em> galaxy catalog (<span class="mono">RA</span> vs <span class="mono">log(1+D_C)</span>; zero fabricated survey dots).`
          : tlViewMode === 'filament'
            ? `<strong>L5 EDUCATIONAL_VISUAL — Procedural schematic (NOT SDSS/DESI):</strong> Deterministic seeded nodes expand with <span class="mono">a(t)</span> for intuition only.`
            : `<strong>Expansion Trajectory <span class="mono">a(t)</span>:</strong> Gravity brakes expansion early on (<span class="mono">q &gt; 0</span>) until <span class="mono">&Lambda;</span> drives cosmic acceleration (<span class="mono">q &lt; 0</span>) at late epochs.`;
        renderer.setState({
          mode: tlViewMode === 'wedge' ? 'wedge' : tlViewMode === 'filament' ? 'filament' : 'timeline',
          params: presetObj,
          zTarget: z,
          history: cachedTlHist,
          presentAge_Gyr: hor.presentAge_Gyr,
          wedgeGalaxies: tlViewMode === 'wedge' ? (cachedWedgeGalaxies ?? []) : [],
          milestone: { age_Gyr: msHor.ageAtZ_Gyr, a: 1 / (1 + ms.redshift), shortLabel: ms.name.split(' (')[0] },
        });
      }
    } else if (activeSub === 'compare') {
      const cKey = `${coreKey}|${compareModelBId}`;
      if (cKey !== cachedCmpKey || !cachedCmp) {
        cachedCmp = renderCompareAndBridges(rawSpec, z, hubRes, distRes, horRes, redRes);
        cachedCmpKey = cKey;
      }
      if (pKey !== cachedTransKey || !cachedTransitions) {
        cachedTransKey = pKey;
        cachedTransitions = engine.cosmology.findTransitionRedshifts(presetObj).value;
      }
      renderRipNote(presetObj, cachedTransitions);
      renderFriedmannEq(hub, presetObj, z);
      container.querySelectorAll('#cos-cmp-metric-pills [data-cmetric]').forEach((b) => {
        b.className = `pill-btn ${b.dataset.cmetric === cmpMetric ? 'active active-exact' : ''}`;
      });
      if (cmpMetric === 'at' && cKey !== cachedCmpHistKey) {
        cachedCmpHistKey = cKey;
        try {
          cachedCmpHistA = engine.cosmology.sampleExpansionHistory({ aMin: 0.05, aMax: 2.0, steps: 28, rawParams: presetObj }).value.points;
        } catch {
          cachedCmpHistA = [];
        }
        try {
          const modelBSpec = engine.cosmology.getPreset(compareModelBId) ?? presets[1] ?? presets[0];
          cachedCmpHistB = engine.cosmology.sampleExpansionHistory({ aMin: 0.05, aMax: 2.0, steps: 28, rawParams: modelBSpec }).value.points;
        } catch {
          cachedCmpHistB = [];
        }
      }
      visualCallout.className = 'callout sr';
      visualCallout.innerHTML = `<strong>Dual-Model FLRW Overlay (${escapeHtml(cmpMetric.toUpperCase())}):</strong> Teal curve shows active <strong>${escapeHtml(presetObj.modelName)}</strong> (<span class="mono">H<sub>0</sub>=${presetObj.H0_km_s_Mpc.toFixed(1)}</span>) against dashed amber <strong>${escapeHtml(cachedCmp?.modelB?.params?.modelName ?? 'Reference')}</strong>.`;
      renderer.setState({
        mode: 'compare',
        params: presetObj,
        zTarget: z,
        comparison: cachedCmp,
        cmpMetric,
        cmpHistA: cmpMetric === 'at' ? (cachedCmpHistA ?? []) : [],
        cmpHistB: cmpMetric === 'at' ? (cachedCmpHistB ?? []) : [],
      });
    }
    lastCosSnap = {
      modelName: presetObj.modelName,
      H0: presetObj.H0_km_s_Mpc,
      omegaM: presetObj.omegaM,
      omegaLambda: presetObj.omegaLambda,
      w0: presetObj.w0,
      z,
      a: hub.a,
      H_z: hub.H_km_s_Mpc,
      dC_Gly: dist.comovingDistance_Gly,
      dA_Gly: dist.angularDiameterDistance_Gly,
      dL_Gly: dist.luminosityDistance_Gly,
      tLookback_Gyr: dist.lookbackTime_Gyr,
      dPh_Gly: hor.properParticleHorizon_Gly,
      rH_Gly: hor.hubbleRadius_Gly,
      tAge_Gyr: hor.ageAtZ_Gyr,
    };
    syncCosAdaptive();
  }

  function zLabels(z) {
    return z >= 100 ? z.toFixed(1) : z.toFixed(2);
  }

  function buildCosInsightPayload() {
    if (!lastCosSnap) return null;
    const c = lastCosSnap;
    const isFil = activeSub === 'timeline' && tlViewMode === 'filament';
    return {
      title: `${c.modelName} · ${activeSub.charAt(0).toUpperCase() + activeSub.slice(1)} (z=${c.z >= 100 ? c.z.toFixed(1) : c.z.toFixed(3)})`,
      tier: isFil ? 'EDUCATIONAL_VISUAL' : 'NUMERICAL_SIM',
      equation: 'H²/H₀² = Ω_r a⁻⁴ + Ω_m a⁻³ + Ω_k a⁻² + Ω_Λ a⁻³⁽¹⁺ʷ⁾,  D_C = c ∫₀^z dz′/H(z′)',
      summary: `Scale factor a=${c.a < 1e-3 ? c.a.toExponential(2) : c.a.toFixed(4)}, H(z)=${c.H_z.toFixed(1)} km/s/Mpc, comoving D_C=${c.dC_Gly.toFixed(2)} Gly vs light travel c·t_L=${c.tLookback_Gyr.toFixed(2)} Gly.`,
      assumptions: isFil
        ? 'L5 EDUCATIONAL_VISUAL seeded filament illustration expanding with a(t) — explicitly NOT SDSS/DESI galaxy survey observations.'
        : 'Homogeneous & isotropic flat/curved FLRW background metric integrated via Gauss–Kronrod G7-K15 quadrature.',
      uncertainty: 'Early-universe Planck 2018 (H₀=67.36) and late-time SH0ES (H₀=73.04) differ by ~8% (Hubble tension). Custom w₀<-1 triggers finite future Big-Rip time.',
      why: activeSub === 'distances'
        ? 'Why D_A stops growing and turns back down at high z (near z ≈ 1.6 in ΛCDM, shifting with active model parameters): photons from ancient galaxies left when the universe was much smaller (D_emit = D_C/(1+z)).'
        : activeSub === 'horizons'
          ? 'Why galaxies outside the Hubble sphere (v_rec > c) stay observable: Hubble radius R_H grows over time so photons initially swept back by expansion later enter R_H!'
          : 'Why D_now exceeds c·t_lookback without breaking SR: space between galaxy and photon keeps stretching AFTER emission while the light travels to our telescope.',
      metrics: [
        { label: 'Comoving D_C', value: c.dC_Gly.toFixed(2), unit: 'Gly' },
        { label: 'Lookback t_L', value: c.tLookback_Gyr.toFixed(2), unit: 'Gyr' },
        { label: 'Angular D_A', value: c.dA_Gly.toFixed(2), unit: 'Gly' },
      ],
    };
  }

  function syncCosAdaptive() {
    if (isDestroyed || !lastCosSnap) return;
    const c = lastCosSnap;
    adaptive.setSummaryHtml(
      `<span class="overlay-chip">${escapeHtml(c.modelName.split(' (')[0])}</span>` +
      `<span class="overlay-chip" style="color:var(--color-exact);">z=${c.z >= 100 ? c.z.toFixed(1) : c.z.toFixed(2)} · a=${c.a < 1e-3 ? c.a.toExponential(1) : c.a.toFixed(3)}</span>` +
      `<span class="overlay-chip" style="color:var(--color-sr);">D_C=${c.dC_Gly.toFixed(1)} Gly</span>`,
    );
    const ins = buildCosInsightPayload();
    if (ins) {
      explainRev += 1;
      adaptive.setInsight(ins);
    }
  }

  const cosScheduler = createParameterScheduler({
    debounceMs: isRealBrowser ? 45 : 0,
    ...(isRealBrowser ? {} : { scheduleFrame: null, cancelFrame: null }),
    onVisualUpdate() {
      if (isDestroyed || typeof document === 'undefined') return;
      const z = Math.max(0, Number(engine.bus.getSnapshot().cosmoRedshift ?? 1.0));
      zLbl.textContent = z >= 100 ? z.toFixed(2) : z >= 10 ? z.toFixed(2) : z.toFixed(3);
    },
    onCompute() {
      if (isDestroyed || typeof document === 'undefined') return;
      update();
    },
  });

  const adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'cosmos',
    title: 'Cosmos',
    challengeEngine: createWorkspaceChallengeEngine(engine, 'cosmos'),
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: subtabsRow,
    bannerEl: container.querySelector('#cos-handoff-banner'),
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager: cosLayerManager,
    experimentManager: cosExperimentManager,
    toolbarGuideText: '<strong>Cosmos Viewport Tools:</strong> Toggle <em>Layers</em> (Horizons <em>D_ph/D_eh/R_H</em>, <em>Real Galaxy Wedge</em> vs explicitly procedural <em>Cosmic Web L5</em>), read live <em>Insight</em> Friedmann equations/WHY, capture <em>Compare A↔B</em>, or load <em>Presets</em>.',
    controlsGuideText: '<strong>Cosmological Parameter Controls:</strong> Adjust redshift, parameter sets, or custom Ω densities below while Expansion/Distances/Horizons stays pinned.',
    onResetView() {
      stopGridAnim();
      horScrubA = null;
      simProgress = 1.0;
      tlViewMode = 'scale';
      setCosLayerSafe('tl-scale', true);
      horizonLayers = { ph: true, eh: true, rh: true };
      setCosLayerSafe('hor-ph', true);
      setCosLayerSafe('hor-eh', true);
      setCosLayerSafe('hor-rh', true);
      if (horTogglePh) horTogglePh.checked = true;
      if (horToggleEh) horToggleEh.checked = true;
      if (horToggleRh) horToggleRh.checked = true;
      engine.bus.publish({ cosmoModelId: 'planck-2018', cosmoCustomParams: null, cosmoRedshift: 1.0 });
      toast?.('Reset Cosmos to Planck 2018 (z=1.0)');
    },
    onCaptureScenario() {
      if (!lastCosSnap) return null;
      const c = lastCosSnap;
      return {
        label: `${c.modelName.split(' (')[0]} (z=${c.z.toFixed(2)})`,
        summary: `D_C=${c.dC_Gly.toFixed(2)} Gly · t_L=${c.tLookback_Gyr.toFixed(2)} Gyr`,
        params: { sub: activeSub, z: c.z, modelId: engine.bus.getSnapshot().cosmoModelId },
        metrics: [
          { key: 'H0', label: 'H₀', unit: 'km/s/Mpc', value: c.H0 },
          { key: 'dC', label: 'Comoving D_C', unit: 'Gly', value: c.dC_Gly },
          { key: 'dA', label: 'Angular D_A', unit: 'Gly', value: c.dA_Gly },
          { key: 'dL', label: 'Luminosity D_L', unit: 'Gly', value: c.dL_Gly },
          { key: 'tL', label: 'Lookback t_L', unit: 'Gyr', value: c.tLookback_Gyr },
          { key: 'rH', label: 'Hubble R_H', unit: 'Gly', value: c.rH_Gly },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      if (p.compareB) compareModelBId = p.compareB;
      if (p.tlViewMode) {
        tlViewMode = p.tlViewMode;
        setCosLayerSafe(`tl-${tlViewMode}`, true);
      }
      if (p.milestoneId) {
        const idx = milestones.findIndex((m) => m.id === p.milestoneId);
        if (idx >= 0) milestoneIdx = idx;
      }
      if (p.z > Z_SLIDER_MAX && zExtChk) {
        extendedZ = true;
        zExtChk.checked = true;
      }
      engine.bus.publish({
        ...(p.modelId ? { cosmoModelId: p.modelId, cosmoCustomParams: null } : {}),
        ...(typeof p.z === 'number' ? { cosmoRedshift: p.z } : {}),
      });
      switchSub(p.sub || 'expansion');
      toast?.(`Loaded ${item.label || 'preset'}`);
    },
    onViewportResize() {
      if (isDestroyed) return;
      renderer.resize();
    },
  });

  const unsubCosLayers = cosLayerManager.subscribe(() => {
    if (syncingCosLayers || isDestroyed) return;
    horizonLayers = {
      ph: cosLayerManager.isActive('hor-ph'),
      eh: cosLayerManager.isActive('hor-eh'),
      rh: cosLayerManager.isActive('hor-rh'),
    };
    if (horTogglePh) horTogglePh.checked = horizonLayers.ph;
    if (horToggleEh) horToggleEh.checked = horizonLayers.eh;
    if (horToggleRh) horToggleRh.checked = horizonLayers.rh;
    tlViewMode = cosLayerManager.isActive('tl-filament') ? 'filament' : cosLayerManager.isActive('tl-wedge') ? 'wedge' : 'scale';
    update();
  });

  function switchSub(sub) {
    if (!COSMOS_SUBTABS.includes(sub)) return;
    activeSub = sub;
    if ((sub !== 'expansion' && animating) || (sub !== 'horizons' && horAnimating) || (sub !== 'timeline' && tlPlaying)) stopGridAnim();
    container.querySelectorAll('[data-csub]').forEach((b) => b.classList.toggle('active', b.dataset.csub === sub));
    expPanel.style.display = sub === 'expansion' ? 'flex' : 'none';
    distPanel.style.display = sub === 'distances' ? 'flex' : 'none';
    horPanel.style.display = sub === 'horizons' ? 'flex' : 'none';
    tlPanel.style.display = sub === 'timeline' ? 'flex' : 'none';
    cmpPanel.style.display = sub === 'compare' ? 'flex' : 'none';
    const cosStage = container.querySelector('#cos-viewport-stage-wrap .canvas-stage');
    cosStage?.classList?.toggle('pan-y-stage', sub !== 'expansion');
    renderer.resize();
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
  container.querySelector('#cos-grid-reset')?.addEventListener('click', () => {
    renderer.resetGridCamera?.();
  });
  cmpPresetSel.addEventListener('change', () => {
    compareModelBId = cmpPresetSel.value;
    update();
  });

  zSlider.addEventListener('input', () => {
    const targetZ = sliderToZ(Number(zSlider.value));
    if (isRealBrowser) {
      cosScheduler.schedule({ z: targetZ });
      engine.bus.publish({ cosmoRedshift: targetZ });
    } else {
      engine.bus.publish({ cosmoRedshift: targetZ });
    }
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

  container.querySelectorAll('#cos-dist-range-pills [data-drange]').forEach((btn) => {
    btn.addEventListener('click', () => {
      distRangeMode = btn.dataset.drange;
      update();
    });
  });

  const syncHorizonLayers = () => {
    horizonLayers = {
      ph: Boolean(horTogglePh?.checked),
      eh: Boolean(horToggleEh?.checked),
      rh: Boolean(horToggleRh?.checked),
    };
    setCosLayerSafe('hor-ph', horizonLayers.ph);
    setCosLayerSafe('hor-eh', horizonLayers.eh);
    setCosLayerSafe('hor-rh', horizonLayers.rh);
    renderer.setState({ horizonLayers: { ...horizonLayers } });
  };
  [horTogglePh, horToggleEh, horToggleRh].forEach((chk) => {
    chk?.addEventListener('change', syncHorizonLayers);
  });

  function setHorEpochFast(aVal) {
    const a = Math.max(0.04, Math.min(1.4, aVal));
    horScrubA = a;
    if (horEpochSlider) horEpochSlider.value = String(Math.round(a * 1000));
    if (horEpochLbl) {
      horEpochLbl.textContent = a > 1.001
        ? `a=${a.toFixed(3)} · Future`
        : `a=${a.toFixed(3)} · z=${Math.max(0, 1 / a - 1).toFixed(2)}`;
    }
    const activePt = interpolateHorHist(cachedHorHist, a);
    renderHorCompare(activePt, cachedCore?.horRes?.value ?? null, cachedCore?.distRes?.value ?? null, Math.max(0, Number(engine.bus.getSnapshot().cosmoRedshift ?? 1.0)));
    renderer.setState({
      horScrubA: a,
      horActivePt: activePt,
      horizonLayers: { ...horizonLayers },
    });
  }

  function publishRedshiftInternal(zVal) {
    internalBusPublish = true;
    try {
      engine.bus.publish({ cosmoRedshift: Math.max(0, zVal) });
    } finally {
      internalBusPublish = false;
    }
  }

  horEpochSlider?.addEventListener('input', () => {
    if (horAnimating) stopGridAnim();
    setHorEpochFast(Number(horEpochSlider.value) / 1000);
  });
  horEpochSlider?.addEventListener('change', () => {
    const a = Number(horEpochSlider.value) / 1000;
    if (a <= 1.0) publishRedshiftInternal(1 / a - 1);
  });

  horPlayBtn?.addEventListener('click', () => {
    if (horAnimating) {
      stopGridAnim();
      return;
    }
    if (prefersReducedMotion()) {
      setHorEpochFast(horScrubA !== null && horScrubA >= 0.99 ? 0.08 : 1.0);
      toast?.('Reduced motion active: jumped to endpoint.');
      return;
    }
    horAnimating = true;
    horPlayBtn.textContent = 'Pause';
    const ok = renderer.startAnim(
      (p) => {
        animFrames += 1;
        setHorEpochFast(0.05 + p * 0.95);
      },
      () => {
        stopGridAnim();
        setHorEpochFast(1.0);
      },
      5500,
    );
    if (!ok) {
      stopGridAnim();
      setHorEpochFast(1.0);
    }
  });

  // Direct tap/horizontal-scrub on D(z) & Horizons canvas with <= 10 px vertical scroll slop guard
  const TAP_SLOP_PX = 10;
  const onCanvasPointerDown = (e) => {
    if (activeSub !== 'distances' && activeSub !== 'horizons') return;
    pointerState = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      dragging: false,
      cancelled: false,
    };
  };
  const onCanvasPointerMove = (e) => {
    if (!pointerState || pointerState.cancelled) return;
    if (pointerState.id !== undefined && e.pointerId !== pointerState.id) return;
    const dx = e.clientX - pointerState.x;
    const dy = e.clientY - pointerState.y;
    if (!pointerState.dragging) {
      if (Math.hypot(dx, dy) <= TAP_SLOP_PX) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        pointerState.cancelled = true;
        return;
      }
      pointerState.dragging = true;
      if (activeSub === 'horizons' && horAnimating) stopGridAnim();
    }
    const rect = canvas.getBoundingClientRect();
    const hit = renderer.mapPointerToTarget(e.clientX - rect.left, e.clientY - rect.top, { axis: 'dragX', requireInside: false });
    if (!hit) return;
    if (hit.mode === 'distances') {
      engine.bus.publish({ cosmoRedshift: hit.z });
    } else if (hit.mode === 'horizons') {
      setHorEpochFast(hit.a);
    }
  };
  const onCanvasPointerUp = (e) => {
    const ps = pointerState;
    pointerState = null;
    if (!ps || ps.cancelled) return;
    if (ps.id !== undefined && e.pointerId !== ps.id) return;
    const dx = e.clientX - ps.x;
    const dy = e.clientY - ps.y;
    if (!ps.dragging && Math.hypot(dx, dy) <= TAP_SLOP_PX) {
      const rect = canvas.getBoundingClientRect();
      const hit = renderer.mapPointerToTarget(e.clientX - rect.left, e.clientY - rect.top, { axis: 'tap', requireInside: true });
      if (!hit) return;
      if (hit.mode === 'distances') {
        engine.bus.publish({ cosmoRedshift: hit.z });
      } else if (hit.mode === 'horizons') {
        if (horAnimating) stopGridAnim();
        setHorEpochFast(hit.a);
        if (hit.a <= 1.0) publishRedshiftInternal(1 / hit.a - 1);
      }
    } else if (ps.dragging && activeSub === 'horizons' && horScrubA !== null && horScrubA <= 1.0) {
      publishRedshiftInternal(1 / horScrubA - 1);
    }
  };
  const onCanvasPointerCancel = () => {
    pointerState = null;
  };
  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  canvas.addEventListener('pointermove', onCanvasPointerMove);
  canvas.addEventListener('pointerup', onCanvasPointerUp);
  canvas.addEventListener('pointercancel', onCanvasPointerCancel);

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
  container.querySelector('#cos-verify-btn')?.addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const z = Number(snap.cosmoRedshift ?? 1);
    engine.bus.publish({
      activeWorkspace: 'verify',
      verifyIntent: buildVerifyIntentFromWorkspace({
        sourceWorkspace: 'cosmos',
        targetSub: 'crossmenu',
        contextLabel: `Cosmos FLRW Etherington Reciprocity Audit (z=${z.toFixed(2)})`,
      }),
    });
  });

  function advanceTlTick() {
    if (!tlPlaying) return;
    if (milestoneIdx >= milestones.length - 1) {
      stopTlPlayback();
      return;
    }
    milestoneIdx += 1;
    update();
    tlTimer = setTimeout(advanceTlTick, 1200);
  }

  container.querySelector('#cos-tl-prev')?.addEventListener('click', () => {
    stopTlPlayback();
    milestoneIdx = Math.max(0, milestoneIdx - 1);
    update();
  });
  container.querySelector('#cos-tl-next')?.addEventListener('click', () => {
    stopTlPlayback();
    milestoneIdx = Math.min(milestones.length - 1, milestoneIdx + 1);
    update();
  });
  container.querySelector('#cos-tl-reset')?.addEventListener('click', () => {
    stopTlPlayback();
    milestoneIdx = 0;
    update();
  });
  tlPlayBtn?.addEventListener('click', () => {
    if (tlPlaying) {
      stopTlPlayback();
      return;
    }
    if (prefersReducedMotion()) {
      milestoneIdx = milestones.length - 1;
      update();
      toast?.('Reduced motion active: jumped to final epoch.');
      return;
    }
    if (milestoneIdx >= milestones.length - 1) milestoneIdx = 0;
    tlPlaying = true;
    tlPlayBtn.textContent = 'Pause';
    update();
    tlTimer = setTimeout(advanceTlTick, 1200);
  });

  container.querySelectorAll('#cos-tl-view-pills [data-tlview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tlViewMode = btn.dataset.tlview;
      setCosLayerSafe(tlViewMode === 'filament' ? 'tl-filament' : tlViewMode === 'wedge' ? 'tl-wedge' : 'tl-scale', true);
      update();
    });
  });

  container.querySelectorAll('#cos-cmp-metric-pills [data-cmetric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cmpMetric = btn.dataset.cmetric;
      update();
    });
  });

  container.querySelectorAll('#cos-cmp-quick-pills [data-cquick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.cquick;
      if (q === 'planck-shoes') {
        compareModelBId = 'shoes-2022';
        engine.bus.publish({ cosmoModelId: 'planck-2018', cosmoCustomParams: null });
      } else if (q === 'planck-eds') {
        compareModelBId = 'einstein-de-sitter';
        engine.bus.publish({ cosmoModelId: 'planck-2018', cosmoCustomParams: null });
      } else if (q === 'open-closed') {
        compareModelBId = 'closed-matter';
        engine.bus.publish({ cosmoModelId: 'open-matter', cosmoCustomParams: null });
      } else if (q === 'phantom') {
        compareModelBId = 'planck-2018';
        engine.bus.publish({
          cosmoModelId: 'custom-flrw',
          cosmoCustomParams: {
            H0_km_s_Mpc: 67.36,
            omegaM: 0.3153,
            omegaLambda: 0.6847,
            w0: -1.3,
            enforceFlatness: true,
            includeRadiation: true,
          },
        });
      }
      update();
    });
  });

  renderCosmologyChallenges();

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
      horScrubA = null;
      applyCosmosIntent(snap.cosmosIntent);
      return;
    }
    if ('cosmoModelId' in patch || 'cosmoRedshift' in patch || 'cosmoCustomParams' in patch) {
      if (!internalBusPublish) horScrubA = null;
      update();
    }
  });

  const bootSnap = engine.bus.getSnapshot();
  if (bootSnap.cosmosIntent) applyCosmosIntent(bootSnap.cosmosIntent);
  else update();

  return {
    setSubtab: (s) => switchSub(s),
    applyLearningAction: (action = {}) => {
      if (action.subtab) switchSub(action.subtab);
      if (action.zExt !== undefined) {
        const cb = container.querySelector('#cos-z-ext');
        if (cb && cb.checked !== Boolean(action.zExt)) cb.click();
      }
      if (action.presetId) {
        const sel = container.querySelector('#cos-preset');
        if (sel) {
          sel.value = action.presetId;
          sel.dispatchEvent(new Event('change'));
        }
      }
    },
    getLearningState: () => ({
      subtab: activeSub,
      cosmoModelId: engine.bus.getSnapshot().cosmoModelId,
      cosmoRedshift: engine.bus.getSnapshot().cosmoRedshift,
    }),
    getExplainContext: () => {
      if (!lastCosSnap) return null;
      const ins = buildCosInsightPayload();
      if (!ins) return null;
      const c = lastCosSnap;
      return {
        workspaceId: 'cosmos',
        mode: activeSub === 'timeline' && tlViewMode === 'filament' ? 'timeline:filament' : activeSub,
        provenance: activeSub === 'timeline' && tlViewMode === 'filament' ? 'ILLUSTRATIVE_EXAMPLE' : 'ACTIVE_CALCULATION',
        revision: explainRev,
        timestampMs: Date.now(),
        insight: ins,
        inputsUsed: `Model=${c.modelName} · H₀=${c.H0.toFixed(2)} km/s/Mpc · z=${c.z >= 100 ? c.z.toFixed(1) : c.z.toFixed(3)}`,
        formattedValue: `D_A=${c.dA_Gly.toFixed(2)} Gly · D_C=${c.dC_Gly.toFixed(2)} Gly · D_L=${c.dL_Gly.toFixed(2)} Gly`,
        unit: 'Gly / Gyr / km/s/Mpc',
        sourceRef: 'RelativMap core/physics/cosmology.js (active FLRW quadrature)',
        chartAxes:
          activeSub === 'timeline'
            ? ['Horizontal: Scale factor a (or cosmic epoch)', 'Vertical: Energy fractions Ω(a) or real 13-galaxy wedge']
            : ['Horizontal: Redshift z (linear or log 0..1100)', 'Vertical: FLRW distance (Gly) or horizon radius'],
        chartLegend: ['Teal = Angular-Diameter D_A(z)', 'Blue = Comoving D_C(z)', 'Gold = Luminosity D_L(z)'],
        chartHowToRead: 'Change cosmological preset, custom FLRW sliders, or redshift z to watch all distance measures and horizons update live.',
        nextExperimentTip: 'Compare Planck 2018 vs Einstein–de Sitter in Compare tab to see how dark energy shifts cosmic age and D_A.',
      };
    },
    onShow() {
      renderer.resize();
      update();
    },
    onHide() {
      stopGridAnim();
    },
    destroy() {
      isDestroyed = true;
      stopGridAnim();
      cosScheduler.destroy();
      unsubCosLayers?.();
      unsubBus();
      adaptive.destroy();
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointermove', onCanvasPointerMove);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      canvas.removeEventListener('pointercancel', onCanvasPointerCancel);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      renderer.destroy();
    },
    getEvalStats() {
      return { coreEvals, animFrames };
    },
  };
}
