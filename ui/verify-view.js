/**
 * Workspace 8: Verify (Cross-Menu Scientific Auditor, Safe AST & SI Dimensions Lab,
 * Physical Law Checks, Float64 Numerical Accuracy Lab, Model Provenance, History,
 * Published Benchmarks, Field Challenges, Gazetteer, Backup & Diagnostics).
 */

import { escapeHtml } from './badges.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { detectExportCapabilities } from './export-helper.js';
import { VERIFY_SUBTABS, normalizeVerifyHandoff } from '../core/verify-handoff.js';
import { createVerifyRenderer } from '../render/verify-canvas.js';
import { buildVerifyCardSpec } from './verify-export.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';
import {
  createLayerManager,
  createExperimentStateManager,
  createParameterScheduler,
  VIEWPORT_MODES,
} from '../core/interaction-engine.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';

const VER_HISTORY_KEY = 'relativmap.verify.history.v1';

const EQ_PRESETS = Object.freeze({
  kinetic: {
    title: 'Kinetic Energy SI Check',
    lhs: '0.5 * m * v^2',
    rhs: 'E',
    vars: '{"m":{"value":2,"unit":"kg"},"v":{"value":3,"unit":"m/s"},"E":{"value":9,"unit":"J"}}',
  },
  mismatch: {
    title: 'Dimensional Mismatch Catch',
    lhs: '10 m + 5 s',
    rhs: '15 m',
    vars: '{}',
  },
  schwarzschild: {
    title: 'Schwarzschild Radius r_s = 2GM/c²',
    lhs: '2 * G * M / c^2',
    rhs: 'r_s',
    vars: '{"M":{"value":1,"unit":"Msun"},"r_s":{"value":2953.25008,"unit":"m"}}',
  },
  visviva: {
    title: 'Orbital Vis-Viva Circular Balance',
    lhs: '0.5 * v^2 - GM_earth / r',
    rhs: '-GM_earth / (2 * r)',
    vars: '{"r":{"value":6778137,"unit":"m"},"v":{"value":7668.613,"unit":"m/s"}}',
  },
  planck: {
    title: 'Planck Thermal Energy h·ν = k_B·T',
    lhs: 'h * nu',
    rhs: 'k_B * T',
    vars: '{"nu":{"value":1.20268965579e14,"unit":"Hz"},"T":{"value":5772,"unit":"K"}}',
  },
  stefan: {
    title: 'Photon Energy E = h·c / λ (500 nm)',
    lhs: 'h * c / lambda',
    rhs: 'E',
    vars: '{"lambda":{"value":5e-7,"unit":"m"},"E":{"value":3.9728917143e-19,"unit":"J"}}',
  },
  lorentz: {
    title: 'Lorentz Factor γ = 1/sqrt(1-β²)',
    lhs: '1 / sqrt(1 - beta^2)',
    rhs: 'gamma',
    vars: '{"beta":{"value":0.6,"unit":"1"},"gamma":{"value":1.25,"unit":"1"}}',
  },
});

export function mountVerifyView(container, { engine, inspector, toast, runsStore = null, storageAdapter = null, learningPrefs = null, onGazetteerChange, onRunsChange = null, onOpenManual, exportDialog, deferInitialAudit = false }) {
  const readStorage = (k) => storageAdapter?.get?.(k) ?? (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null);
  const writeStorage = (k, val) => {
    if (storageAdapter?.set) storageAdapter.set(k, val);
    else if (typeof localStorage !== 'undefined') localStorage.setItem(k, val);
  };
  const readFavRaw = () => readStorage('relativmap.timeflow.favourites.v1');
  const writeFavRaw = (val) => writeStorage('relativmap.timeflow.favourites.v1', val);

  const STATUS_META = engine.verify?.VERIFICATION_STATUS_META ?? {
    VERIFIED: { label: 'VERIFIED', colorHex: '#2DD4BF' },
    APPROXIMATE: { label: 'APPROXIMATE', colorHex: '#38BDF8' },
    WARNING: { label: 'WARNING', colorHex: '#FBBF24' },
    FAILED: { label: 'FAILED', colorHex: '#F87171' },
    UNVERIFIED: { label: 'UNVERIFIED', colorHex: '#94A3B8' },
  };
  const UNITS_LIST = engine.verifyUnits?.listSupportedUnits?.() ?? [];
  const LAWS_LIST = engine.verify?.PHYSICAL_LAWS ?? [];
  const isRealBrowser = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function';
  container.innerHTML = `
    <div id="ver-handoff-banner" class="scenario-banner" style="display:none;margin-bottom:8px;">
      <div>
        <strong id="ver-banner-title"></strong>
        <div id="ver-banner-body" style="font-size:11.5px;margin-top:2px;"></div>
      </div>
      <button type="button" class="btn btn-sm" id="ver-banner-dismiss">Dismiss</button>
    </div>

    <div class="subtab-row wrap-5" role="tablist" aria-label="Verify scientific modules">
      <button type="button" class="subtab-btn active" data-vsub="crossmenu">Cross-Menu Audit</button>
      <button type="button" class="subtab-btn" data-vsub="eq">Equations &amp; Laws</button>
      <button type="button" class="subtab-btn" data-vsub="numerical">Numerical &amp; Models</button>
      <button type="button" class="subtab-btn" data-vsub="benchmarks">Benchmarks</button>
      <button type="button" class="subtab-btn" data-vsub="system">System &amp; Data</button>
    </div>

    <div id="ver-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div class="canvas-stage ver-stage">
        <canvas id="ver-canvas" aria-label="Interactive verification and Float64 precision chart"></canvas>
      </div>
    </div>

    <div id="ver-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Scientific Verification Workspace:</strong> audit all 7 live workspaces simultaneously, validate equations &amp; SI units, inspect Float64 cancellation precision &amp; benchmark error residuals, run published benchmarks, and manage offline backups. Mathematical consistency checks do <em>not</em> substitute for empirical experiments.</li>
      </ul>

      <div class="card" id="ver-plotter-card" style="margin-bottom:10px;">
        <div class="card-header">
          <h2 class="card-title">Verification &amp; Residual Plotter</h2>
          <div class="btn-row">
            <button type="button" class="btn btn-sm" id="ver-plot-mode-status">Audit Bars</button>
            <button type="button" class="btn btn-sm" id="ver-plot-mode-precision">Float64 Precision</button>
            <button type="button" class="btn btn-sm" id="ver-plot-mode-bench">Benchmark Residuals</button>
            <button type="button" class="btn btn-sm btn-primary" id="ver-export-card">Export PNG Card</button>
          </div>
        </div>
        <ul class="guide-points">
          <li>Switch between <strong>Audit Bars</strong> (live 7-workspace + benchmark tallies), <strong>Float64 Precision</strong> (drag/tap <span class="mono">10⁻²..10⁻¹⁶</span> to probe subtraction cancellation), and <strong>Benchmark Residuals</strong> (tap any residual bar row to inspect computed vs reference error against tolerance bounds).</li>
        </ul>
        <div id="ver-plot-inspect" class="callout exact mono" style="display:none;margin-top:8px;font-size:11.5px;"></div>
      </div>

    <!-- SUBTAB 1: CROSS-MENU SCIENTIFIC AUDITOR -->
    <div id="ver-panel-crossmenu" class="list-stack" style="display:flex;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">7-Workspace Live Scientific Auditor</h2>
          <button type="button" class="btn btn-sm btn-primary" id="ver-audit-rerun">Re-Run 7-Menu Audit</button>
        </div>
        <ul class="guide-points">
          <li><strong>Real-Time Cross-Check:</strong> runs independent identity, conservation, reciprocity, WGS84 round-trip, and SGP4/ephemeris checks directly against your active state in Gravity, Velocity, Observatory, Cosmos, Transit, Atlas &amp; TIMEFLOW.</li>
          <li><strong>Inspect &amp; Jump:</strong> expand <em>Why &amp; Assumptions</em> on any workspace card or jump straight back into that menu.</li>
        </ul>
        <div id="ver-audit-summary" class="pill-row" style="margin-bottom:10px;"></div>
        <div id="ver-audit-list" class="list-stack"></div>
      </div>
    </div>

    <!-- SUBTAB 2: EQUATION AST, PHYSICAL LAWS & SI UNIT CONVERTER -->
    <div id="ver-panel-eq" class="list-stack" style="display:none;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Equation &amp; 5-Axis SI Dimensional Verifier</h2>
          <button type="button" class="btn btn-sm btn-primary" id="ver-eq-run">Verify Equation</button>
        </div>
        <ul class="guide-points">
          <li><strong>Safe AST Evaluator (zero eval):</strong> tracks full SI dimensions <span class="mono">[L, M, T, A, K]</span> alongside IEEE-754 values. Try combining incompatible units like <span class="mono">10 m + 5 s</span> to see dimension-mismatch traps caught immediately.</li>
          <li>Supported functions: <span class="mono">sqrt, abs, sin, cos, tan, exp, ln, log10, sinh, cosh, tanh, asinh, acosh, atanh</span> and SI constants (<span class="mono">c, G, g0, h, hbar, k_B, sigma_sb, GM_earth, GM_sun, M_sun, L_sun, AU, ly, pc, W0_geoid, pi</span>).</li>
        </ul>
        <div class="field-grid">
          <div class="field">
            <label for="ver-eq-preset">Preset Equation Check</label>
            <select id="ver-eq-preset">
              <option value="kinetic">Kinetic Energy: 0.5*m*v^2 = E</option>
              <option value="mismatch">Incompatible Units: 10 m + 5 s = 15 m</option>
              <option value="schwarzschild">Schwarzschild Radius: 2*G*M/c^2 = r_s</option>
              <option value="visviva">Vis-Viva Balance: 0.5*v^2 - GM_earth/r = -GM_earth/(2*r)</option>
              <option value="lorentz">Lorentz Gamma: 1/sqrt(1-beta^2) = gamma</option>
              <option value="planck">Planck Quantum: h*nu = k_B*T</option>
              <option value="stefan">Photon Energy: h*c/lambda = E</option>
            </select>
          </div>
          <div class="field">
            <label for="ver-eq-lhs">LHS Expression</label>
            <input id="ver-eq-lhs" type="text" value="0.5 * m * v^2" />
          </div>
          <div class="field">
            <label for="ver-eq-rhs">RHS Expression (optional)</label>
            <input id="ver-eq-rhs" type="text" value="E" />
          </div>
        </div>
        <div class="field" style="margin-top:6px;">
          <label for="ver-eq-vars">Variables JSON (<span class="mono">{"sym":{"value":number,"unit":"SI"}}</span>)</label>
          <input id="ver-eq-vars" type="text" value='{"m":{"value":2,"unit":"kg"},"v":{"value":3,"unit":"m/s"},"E":{"value":9,"unit":"J"}}' />
        </div>
        <div id="ver-eq-result" class="ver-audit-card" style="margin-top:8px;"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Physical Law &amp; Conservation Verifier (7 Laws)</h2>
          <div class="btn-row">
            <button type="button" class="btn btn-sm btn-primary" id="ver-law-run">Check Law</button>
            <button type="button" class="btn btn-sm" id="ver-law-all-btn">Run All 7 Laws</button>
          </div>
        </div>
        <ul class="guide-points">
          <li><strong>Independent Conservation &amp; Metric Checks:</strong> tests invariance (<span class="mono">s²</span>, <span class="mono">E²−p²c²</span>), subluminal rapidity addition, <span class="mono">(v_esc/c)² = r_s/r</span>, GPS geoid sign, Kepler vis-viva energy, and WGS84 Bowring ECEF round-trip.</li>
        </ul>
        <div class="field-grid">
          <div class="field">
            <label for="ver-law-select">Physical Law</label>
            <select id="ver-law-select">
              ${LAWS_LIST.map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.title)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="ver-law-beta">Boost β (or lat scale)</label>
            <input id="ver-law-beta" type="number" step="0.05" min="-0.99" max="0.99" value="0.8" />
          </div>
          <div class="field">
            <label for="ver-law-eta">Rapidity η</label>
            <input id="ver-law-eta" type="number" step="0.5" min="0" max="14" value="4.0" />
          </div>
          <div class="field">
            <label for="ver-law-alt">Altitude (km)</label>
            <input id="ver-law-alt" type="number" step="100" min="100" value="20189" />
          </div>
        </div>
        <div id="ver-law-result" class="ver-audit-card" style="margin-top:8px;"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">SI &amp; Astronomy Unit Converter / Dimension Guard</h2>
          <button type="button" class="btn btn-sm btn-primary" id="ver-unit-run">Convert Units</button>
        </div>
        <ul class="guide-points">
          <li><strong>Dimensional Enforcement:</strong> converts across SI and relativistic/astronomy units (<span class="mono">AU, ly, pc, Mpc, Gly, Msun, eV, tTNT, c, g0, arcsec</span>) and catches mismatched dimensions explicitly.</li>
        </ul>
        <div class="field-grid">
          <div class="field">
            <label for="ver-unit-val">Value</label>
            <input id="ver-unit-val" type="number" step="any" value="1" />
          </div>
          <div class="field">
            <label for="ver-unit-from">From Unit</label>
            <select id="ver-unit-from">
              ${UNITS_LIST.map((u) => `<option value="${escapeHtml(u.symbol)}" ${u.symbol === 'AU' ? 'selected' : ''}>${escapeHtml(u.symbol)} — ${escapeHtml(u.label)} ${escapeHtml(u.dimensions)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="ver-unit-to">To Unit</label>
            <select id="ver-unit-to">
              ${UNITS_LIST.map((u) => `<option value="${escapeHtml(u.symbol)}" ${u.symbol === 'km' ? 'selected' : ''}>${escapeHtml(u.symbol)} — ${escapeHtml(u.label)} ${escapeHtml(u.dimensions)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="ver-unit-result" class="ver-audit-card" style="margin-top:8px;"></div>
      </div>
    </div>

    <!-- SUBTAB 3: NUMERICAL ACCURACY LAB & MODEL CLASSIFICATION AUDIT -->
    <div id="ver-panel-numerical" class="list-stack" style="display:none;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">IEEE-754 Float64 Cancellation &amp; Sensitivity Lab</h2>
        </div>
        <ul class="guide-points">
          <li><strong>Precision ≠ Physical Proof:</strong> demonstrates catastrophic IEEE-754 subtraction cancellation near <span class="mono">x → 0</span> and why RelativMap reformulates <span class="mono">1−√(1−x)</span>, <span class="mono">cosh(x)−1</span>, and <span class="mono">acosh(1+x)</span> cleanly in rapidity/half-angle forms.</li>
          <li><strong>Slide Probe or Drag Plot:</strong> scrub the exponent slider (or tap the plotter above) to measure lost decimal digits live.</li>
        </ul>
        <div class="field-grid">
          <div class="field">
            <label for="ver-num-fn">Reformulation Case</label>
            <select id="ver-num-fn">
              <option value="rationalized-sqrt">1 − √(1 − x) vs x / (1 + √(1 − x))</option>
              <option value="cosh-minus-1">cosh(x) − 1 vs 2 sinh²(x / 2)</option>
              <option value="acosh-one-plus">acosh(1 + x) vs 2 asinh(√(x / 2))</option>
            </select>
          </div>
          <div class="field">
            <label for="ver-num-exp">Probe Magnitude: <span id="ver-num-exp-label" class="mono">x = 10^-12</span></label>
            <input id="ver-num-exp" type="range" min="-16" max="-2" step="1" value="-12" />
          </div>
        </div>
        <div id="ver-num-readout" class="list-stack" style="margin-top:8px;"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Epistemic Model Classification Audit (L1–L5)</h2>
        </div>
        <ul class="guide-points">
          <li>Audits every registered entry in <span class="mono">core/provenance.js</span> across RelativMap&rsquo;s 5 formal tiers without duplicating model definitions. Runtime Android hardware WebView status stays explicitly flagged until measured on device.</li>
        </ul>
        <div id="ver-model-audit" class="list-stack"></div>
      </div>
    </div>

    <!-- SUBTAB 4: BENCHMARKS & FIELD CHALLENGES -->
    <div id="ver-panel-benchmarks" class="list-stack" style="display:none;">
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Published Experiment Benchmarks</h2>
        <button type="button" class="btn btn-sm btn-primary" id="ver-rerun-btn">Re-run Live</button>
      </div>
      <ul class="guide-points">
        <li><strong>What this verifies:</strong> executes the exact same <span class="mono">core/</span> physics engine live in your browser against published experiments (GPS, ISS, JILA, NIST, GP-A, Eddington, Mercury, muons, Hafele&ndash;Keating, plus independent Verify invariants).</li>
        <li><strong>Filter &amp; Re-run Live:</strong> filter by title/status or recalculate every test from scratch; green <em>PASS</em> means computed output agrees within the stated tolerance.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-bench-filter" type="text" placeholder="Filter benchmarks (e.g. GPS, Bowring, Etherington, PASS)..." aria-label="Filter benchmarks" autocomplete="off" />
      </div>
      <div id="ver-summary" class="callout exact" style="margin-bottom:10px;"></div>
      <div id="ver-bench-list" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Predict-First Field Challenges</h2>
        <span class="mono muted-note" id="ver-challenge-score">0/8 Mastered</span>
      </div>
      <ul class="guide-points">
        <li><strong>Predict before calculating:</strong> pick your physics intuition first, then verify it live against RelativMap&rsquo;s exact engine formulas. Progress stays saved offline.</li>
      </ul>
      <div class="pill-row" id="ver-challenge-tabs" style="margin-bottom:8px;"></div>
      <div id="ver-challenge-stage" class="list-stack"></div>
    </div>
    </div>

    <!-- SUBTAB 5: SYSTEM, HISTORY LOG, GAZETTEER, TIERS, FORMULAS, CONSTANTS & BACKUP -->
    <div id="ver-panel-system" class="list-stack" style="display:none;">
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Verification History Log (Offline Persistent)</h2>
        <div class="btn-row">
          <span class="mono muted-note" id="ver-history-count">0 entries</span>
          <button type="button" class="btn btn-sm" id="ver-history-export">Export Log JSON</button>
          <button type="button" class="btn btn-sm" id="ver-history-clear">Clear Log</button>
        </div>
      </div>
      <ul class="guide-points">
        <li>Records every equation AST check, unit conversion, physical law run, and cross-menu audit cleanly offline (capped at 40 entries and included inside Full Workspace Backups).</li>
      </ul>
      <div id="ver-history-list" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Editable Home City &amp; Gazetteer</h2>
        <span class="mono muted-note" id="ver-city-count"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Set Home:</strong> changes the default reference city across Atlas &amp; Gravity (no location permission ever requested).</li>
        <li><strong>Filter / Edit / Del:</strong> filter by city, country, or observatory name; <em>(Ref)</em> items are protected physics/orbital baselines.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-city-filter" type="text" placeholder="Filter cities or observatories (e.g. LIGO, CERN, India)..." aria-label="Filter gazetteer locations" autocomplete="off" />
      </div>
      <div id="ver-city-list" class="list-stack" style="margin-bottom:10px;"></div>
      <hr class="divider" />
      <form id="ver-add-form" class="list-stack" style="margin-top:8px;">
        <div class="card-title" id="ver-form-title">Add Custom Location</div>
        <ul class="guide-points">
          <li><strong>Coordinates:</strong> enter decimal degrees (use negative numbers for <strong>South</strong> latitude or <strong>West</strong> longitude) and elevation in meters above sea level.</li>
          <li><strong>Export / Preview / Import JSON:</strong> back up your custom city list locally, copy it inside Android APKs, or move it to another device.</li>
        </ul>
        <input type="hidden" id="ver-edit-id" value="" />
        <div class="field-grid">
          <div class="field">
            <label for="ver-name">Name</label>
            <input id="ver-name" type="text" required placeholder="e.g. Ranchi" />
          </div>
          <div class="field">
            <label for="ver-country">Country / Region</label>
            <input id="ver-country" type="text" placeholder="e.g. India" />
          </div>
          <div class="field">
            <label for="ver-lat">Latitude (-90..90)</label>
            <input id="ver-lat" type="number" step="any" min="-90" max="90" required placeholder="23.3441" />
          </div>
          <div class="field">
            <label for="ver-lon">Longitude (-180..180)</label>
            <input id="ver-lon" type="number" step="any" min="-180" max="180" required placeholder="85.3096" />
          </div>
        </div>
        <div class="field">
          <label for="ver-elev">Elevation (meters above sea level)</label>
          <input id="ver-elev" type="number" step="any" required placeholder="651" />
        </div>
        <div class="btn-row">
          <button type="submit" class="btn btn-sr" id="ver-save-btn">Save Location</button>
          <button type="button" class="btn" id="ver-cancel-edit" style="display:none;">Cancel</button>
          <button type="button" class="btn" id="ver-export-btn">Export JSON</button>
          <button type="button" class="btn" id="ver-copy-json-btn">Preview / Copy JSON</button>
          <button type="button" class="btn" id="ver-import-btn">Import JSON</button>
        </div>
        <input id="ver-import-file" type="file" accept="application/json,.json" style="display:none;" />
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Five Accuracy Tiers</h2>
        <button type="button" class="btn btn-sm btn-sr" id="ver-open-manual">Open Manual</button>
      </div>
      <ul class="guide-points">
        <li>Every calculation card displays one of these badges — tap any badge anywhere in the app to inspect its exact model assumptions.</li>
      </ul>
      <div id="ver-tier-legend" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Equation &amp; Numerical Reference Sheet</h2>
        <span class="mono muted-note" id="ver-formula-count"></span>
      </div>
      <ul class="guide-points">
        <li>Inspect every exact equation, variable definition, and numerical stability guard used inside RelativMap&rsquo;s offline physics engine.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-formula-filter" type="text" placeholder="Search equations (e.g. Kerr, Doppler, Ackeret, W0, Terrell)..." aria-label="Filter formula reference" autocomplete="off" />
      </div>
      <div id="ver-formula-list" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Scientific Constants &amp; Provenance</h2>
      </div>
      <ul class="guide-points">
        <li>All physical constants below are read-only (deeply frozen at runtime) and sourced from SI, CODATA 2022, WGS84, IAG 2015, and IAU 2015.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-const-filter" type="text" placeholder="Filter constants (e.g. W0, CODATA, WGS84, GM_sun)..." aria-label="Filter scientific constants" autocomplete="off" />
      </div>
      <div id="ver-constants-list"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Full Workspace Backup &amp; Self-Diagnostics</h2>
        <button type="button" class="btn btn-sm btn-primary" id="ver-diag-rerun">Audit Health</button>
      </div>
      <ul class="guide-points">
        <li><strong>Full Backup JSON:</strong> packages your Home city, custom places, Saved Voyages, Field Challenge progress, and Experiment Bus state into 1 file so upgrading or switching devices preserves everything.</li>
        <li><strong>Self-Diagnostics:</strong> live runtime audit of frozen constants, Float64 cancellation safety, local storage backends, and offline cache readiness.</li>
      </ul>
      <div id="ver-diag-grid" class="metric-grid" style="margin-bottom:10px;"></div>
      <div class="btn-row">
        <button type="button" class="btn btn-sr" id="ver-backup-export">Export Full Backup</button>
        <button type="button" class="btn" id="ver-backup-preview">Preview / Copy Backup</button>
        <button type="button" class="btn" id="ver-backup-import">Restore Full Backup</button>
      </div>
      <input id="ver-backup-file" type="file" accept="application/json,.json" style="display:none;" />
    </div>
    </div>
    </div>
  `;

  let isDestroyed = false;
  let adaptive = null;
  let syncingVerLayers = false;
  let activeSub = 'crossmenu';
  let plotMode = 'status';
  let activeExp = -12;
  let lastAudit = null;
  let lastEqResult = null;
  let lastLawResult = null;
  let lastNumResult = null;
  let explainRev = 0;
  let lastModelAudit = null;
  let lastBenchReport = null;
  let verificationHistory = [];
  try {
    const rawH = readStorage(VER_HISTORY_KEY);
    if (rawH) {
      const parsedH = JSON.parse(rawH);
      if (Array.isArray(parsedH)) verificationHistory = parsedH.slice(0, 40);
    }
  } catch {
    verificationHistory = [];
  }

  function persistHistory() {
    try {
      writeStorage(VER_HISTORY_KEY, JSON.stringify(verificationHistory.slice(0, 40)));
    } catch {
      // Safe skip
    }
  }

  function appendHistoryEntry({ mode = 'check', status = 'VERIFIED', title = 'Check', detail = '' }) {
    verificationHistory = [
      {
        ts: new Date().toISOString().slice(11, 19),
        mode,
        status,
        title: String(title).slice(0, 64),
        detail: String(detail).slice(0, 120),
      },
      ...verificationHistory,
    ].slice(0, 40);
    persistHistory();
    renderHistory();
  }

  const subtabBtns = Array.from(container.querySelectorAll('[data-vsub]'));
  const subPanels = {
    crossmenu: container.querySelector('#ver-panel-crossmenu'),
    eq: container.querySelector('#ver-panel-eq'),
    numerical: container.querySelector('#ver-panel-numerical'),
    benchmarks: container.querySelector('#ver-panel-benchmarks'),
    system: container.querySelector('#ver-panel-system'),
  };
  const handoffBanner = container.querySelector('#ver-handoff-banner');
  const bannerTitle = container.querySelector('#ver-banner-title');
  const bannerBody = container.querySelector('#ver-banner-body');
  const viewportWrap = container.querySelector('#ver-viewport-stage-wrap');
  const controlsStack = container.querySelector('#ver-controls-stack');
  const subtabsRow = container.querySelector('.subtab-row');
  const canvasEl = container.querySelector('#ver-canvas');

  const verLayerManager = createLayerManager([
    {
      id: 'plot-status',
      label: 'Audit Summary Bars',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Live 7-workspace audit tally & benchmark pass counter.',
      exclusiveGroup: 'ver-plot',
      defaultActive: true,
    },
    {
      id: 'plot-precision',
      label: 'Float64 Cancellation Curve',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Mantissa digits retained across x = 10^-2 .. 10^-16.',
      exclusiveGroup: 'ver-plot',
      defaultActive: false,
    },
    {
      id: 'plot-bench',
      label: 'Benchmark Residual Chart',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Log10 model-vs-reference relative error & tolerance bounds.',
      exclusiveGroup: 'ver-plot',
      defaultActive: false,
    },
    {
      id: 'bench-tolerance',
      label: 'Tolerance Bound Markers',
      tier: 'EXACT_MODEL',
      level: 1,
      description: 'Gold threshold ticks showing accepted reference tolerance.',
      defaultActive: true,
    },
  ]);

  function setVerPlotLayer(modeId) {
    syncingVerLayers = true;
    try {
      const targetLayer = modeId === 'precision' ? 'plot-precision' : modeId === 'bench-error' ? 'plot-bench' : 'plot-status';
      verLayerManager.setActive(targetLayer, true);
    } finally {
      syncingVerLayers = false;
    }
  }

  function updatePlotModeButtons() {
    const btnS = container.querySelector('#ver-plot-mode-status');
    const btnP = container.querySelector('#ver-plot-mode-precision');
    const btnB = container.querySelector('#ver-plot-mode-bench');
    if (btnS) btnS.classList.toggle('active', plotMode === 'status');
    if (btnP) btnP.classList.toggle('active', plotMode === 'precision');
    if (btnB) btnB.classList.toggle('active', plotMode === 'bench-error');
  }

  const verExperimentManager = createExperimentStateManager({
    presets: [
      {
        id: 'gps-w0-bench',
        label: 'GPS Geoid Residual (L2)',
        description: 'Inspect GPS IAG-2015 +38.574 µs/d vs IS-GPS-200 offset on the Benchmark Residual plotter.',
        params: { sub: 'benchmarks', plotMode: 'bench-error', benchFilter: 'GPS' },
      },
      {
        id: 'cancel-sqrt-1e12',
        label: 'Cancel 1−√(1−x) @ 10⁻¹²',
        description: 'Reveal naive IEEE-754 mantissa collapse vs rationalized identity at x = 10^-12.',
        params: { sub: 'numerical', plotMode: 'precision', fnId: 'rationalized-sqrt', exp: -12 },
      },
      {
        id: 'cancel-acosh-1e12',
        label: 'Rapidity acosh(1+x) @ 10⁻¹²',
        description: 'Compare naive log(1+x+...) vs half-angle 2 asinh(√(x/2)) at low excess gamma.',
        params: { sub: 'numerical', plotMode: 'precision', fnId: 'acosh-one-plus', exp: -12 },
      },
      {
        id: 'schwarzschild-ast',
        label: 'AST Schwarzschild r_s Check',
        description: 'Validate 2GM/c² = 2953.25 m SI dimensions alongside physical horizon conservation.',
        params: { sub: 'eq', eqPreset: 'schwarzschild', lawId: 'schwarzschild-horizon' },
      },
    ],
  });
  let canvasRenderer = null;
  const plotInspectEl = container.querySelector('#ver-plot-inspect');
  try {
    canvasRenderer = createVerifyRenderer(canvasEl, {
      onSelectExp(exp) {
        activeExp = exp;
        const expSlider = container.querySelector('#ver-num-exp');
        if (expSlider) expSlider.value = String(exp);
        renderNumericalLab();
      },
      onInspectBench(row) {
        if (!plotInspectEl || !row) return;
        plotInspectEl.style.display = 'block';
        plotInspectEl.textContent = `${row.passed ? 'PASS' : 'FAIL'} · ${row.title || row.id} · relErr=${Number(row.relError).toExponential(2)} · tol=${row.toleranceDesc || 'n/a'}`;
      },
    });
  } catch {
    canvasRenderer = null;
  }

  function syncCanvas() {
    updatePlotModeButtons();
    if (plotInspectEl && plotMode !== 'bench-error') {
      plotInspectEl.style.display = 'none';
    }
    if (!canvasRenderer) return;
    canvasRenderer.resize();
    canvasRenderer.setState({
      mode: plotMode,
      fnId: lastNumResult?.fnId || 'rationalized-sqrt',
      testX: lastNumResult?.testX || 10 ** activeExp,
      formula: lastNumResult?.point?.formula || '',
      sweep: lastNumResult?.sweep || [],
      point: lastNumResult?.point || null,
      summaryCounts: lastAudit?.summaryCounts || {},
      benchmarkStats: {
        passed: lastBenchReport?.passedCount ?? 0,
        total: lastBenchReport?.total ?? 0,
      },
      benchmarkResults: lastBenchReport?.results ?? [],
      showToleranceBounds: verLayerManager.isActive('bench-tolerance'),
      audits: lastAudit?.audits || [],
    });
  }

  function setSubTab(subId) {
    activeSub = VERIFY_SUBTABS.includes(subId) ? subId : 'crossmenu';
    for (const btn of subtabBtns) {
      btn.classList.toggle('active', btn.dataset.vsub === activeSub);
    }
    for (const [k, el] of Object.entries(subPanels)) {
      if (el) el.style.display = k === activeSub ? 'flex' : 'none';
    }
    const plotterCard = container.querySelector('#ver-plotter-card');
    const showPlotter = activeSub !== 'eq' && activeSub !== 'system';
    if (plotterCard) {
      plotterCard.style.display = showPlotter ? '' : 'none';
    }
    adaptive?.setDockVisible?.(showPlotter);
    if (activeSub === 'numerical') plotMode = 'precision';
    else if (activeSub === 'benchmarks') plotMode = 'bench-error';
    else if (activeSub === 'crossmenu') plotMode = 'status';
    setVerPlotLayer(plotMode);
    if (showPlotter) syncCanvas();
    if (typeof syncVerAdaptive === 'function') syncVerAdaptive();
  }

  for (const btn of subtabBtns) {
    btn.addEventListener('click', () => setSubTab(btn.dataset.vsub));
  }

  container.querySelector('#ver-banner-dismiss').addEventListener('click', () => {
    handoffBanner.style.display = 'none';
  });
  container.querySelector('#ver-plot-mode-status').addEventListener('click', () => {
    plotMode = 'status';
    setVerPlotLayer(plotMode);
    syncCanvas();
    syncVerAdaptive?.();
  });
  container.querySelector('#ver-plot-mode-precision').addEventListener('click', () => {
    plotMode = 'precision';
    setVerPlotLayer(plotMode);
    syncCanvas();
    syncVerAdaptive?.();
  });
  container.querySelector('#ver-plot-mode-bench').addEventListener('click', () => {
    plotMode = 'bench-error';
    setVerPlotLayer(plotMode);
    if (!lastBenchReport) renderBenchmarks();
    syncCanvas();
    syncVerAdaptive?.();
  });
  container.querySelector('#ver-export-card').addEventListener('click', async () => {
    try {
      const spec = buildVerifyCardSpec({
        activeSub,
        auditResult: lastAudit,
        lastEqResult,
        lastLawResult,
        numericalResult: lastNumResult,
        modelAuditResult: lastModelAudit,
        benchmarkResults: lastBenchReport?.results ?? [],
        historyCount: verificationHistory.length,
      });
      await exportVerticalCardPng(spec, { exportDialog, toast });
    } catch (err) {
      toast(`Card export unavailable: ${err.message}`);
    }
  });

  function statusBadgeHtml(st) {
    const label = STATUS_META[st]?.label ?? st ?? 'UNVERIFIED';
    return `<span class="ver-status-pill ver-status-${escapeHtml(label)}">${escapeHtml(label)}</span>`;
  }

  function renderWhyDrawer(why) {
    if (!why) return '';
    return `
      <details class="ver-why-drawer">
        <summary>Why &amp; Assumptions</summary>
        <div class="ver-why-grid">
          <div><strong>Tested:</strong> ${escapeHtml(why.tested || '')}</div>
          <div><strong>Equation:</strong> <span class="mono">${escapeHtml(why.equation || '')}</span></div>
          <div><strong>Reasoning:</strong> ${escapeHtml(why.validityReason || '')}</div>
          <div><strong>Assumptions:</strong> ${escapeHtml(why.assumptions || '')}</div>
          <div><strong>Limitations:</strong> ${escapeHtml(why.limitations || '')}</div>
          <div><strong>How to improve:</strong> ${escapeHtml(why.improvement || '')}</div>
        </div>
      </details>
    `;
  }

  function renderCrossMenuAudit(logEntry = false) {
    if (!engine.verify?.auditAllWorkspaces) return;
    const res = engine.verify.auditAllWorkspaces(engine);
    lastAudit = res.value;
    const sumEl = container.querySelector('#ver-audit-summary');
    const listEl = container.querySelector('#ver-audit-list');
    const sc = lastAudit.summaryCounts;
    sumEl.innerHTML = ['VERIFIED', 'APPROXIMATE', 'WARNING', 'FAILED', 'UNVERIFIED']
      .map((st) => `${statusBadgeHtml(st)} <span class="mono muted-note" style="margin-right:8px;">${sc[st] || 0}</span>`)
      .join('');

    listEl.innerHTML = lastAudit.audits
      .map(
        (a) => `
      <div class="ver-audit-card">
        <div class="card-header" style="margin-bottom:2px;">
          <strong>${escapeHtml(a.title)}</strong>
          <div class="btn-row">
            ${statusBadgeHtml(a.status)}
            <button type="button" class="btn btn-sm ver-jump-ws" data-ws="${escapeHtml(a.workspace)}">Open in ${escapeHtml(a.workspace[0].toUpperCase() + a.workspace.slice(1))} &rarr;</button>
          </div>
        </div>
        <div class="mono" style="font-size:12px;color:var(--text-primary);">${escapeHtml(a.metric)}</div>
        <div class="muted-note" style="font-size:11px;">Tier: ${escapeHtml(engine.accuracy.ACCURACY_TIER_META[a.tier]?.label ?? a.tier)}</div>
        ${renderWhyDrawer(a.why)}
      </div>
    `,
      )
      .join('');

    for (const jumpBtn of listEl.querySelectorAll('.ver-jump-ws')) {
      jumpBtn.addEventListener('click', () => {
        const ws = jumpBtn.dataset.ws;
        if (ws) engine.bus.publish({ activeWorkspace: ws });
      });
    }
    if (logEntry) {
      appendHistoryEntry({
        mode: 'cross-menu',
        status: lastAudit.overallStatus,
        title: '7-Menu Live Audit',
        detail: `V:${sc.VERIFIED} A:${sc.APPROXIMATE} W:${sc.WARNING} F:${sc.FAILED}`,
      });
    }
    syncCanvas();
  }

  function runEquationLab(logEntry = true) {
    if (!engine.verify?.verifyEquationExpression) return;
    const lhsExpr = container.querySelector('#ver-eq-lhs')?.value ?? '';
    const rhsExpr = container.querySelector('#ver-eq-rhs')?.value ?? '';
    const rawVars = container.querySelector('#ver-eq-vars')?.value ?? '{}';
    const outEl = container.querySelector('#ver-eq-result');
    let parsedVars = {};
    try {
      parsedVars = rawVars.trim() ? JSON.parse(rawVars) : {};
    } catch {
      outEl.innerHTML = `${statusBadgeHtml('FAILED')} <div class="muted-note">Invalid Variables JSON syntax — verify braces and quotes.</div>`;
      return;
    }
    const res = engine.verify.verifyEquationExpression({
      title: 'Equation & SI Dimensional Check',
      lhsExpr,
      rhsExpr,
      variables: parsedVars,
    });
    lastEqResult = res.value;
    const v = lastEqResult;
    outEl.innerHTML = `
      <div class="card-header" style="margin-bottom:2px;">
        <strong>${escapeHtml(v.title)}</strong>
        ${statusBadgeHtml(v.status)}
      </div>
      <div class="mono" style="font-size:12px;">
        LHS: <strong>${v.lhsValue !== null ? escapeHtml(v.lhsValue.toPrecision(6)) : 'ERR'}</strong> ${escapeHtml(v.lhsDimensions || '')}
        ${v.rhsValue !== null ? `&nbsp;|&nbsp; RHS: <strong>${escapeHtml(v.rhsValue.toPrecision(6))}</strong> ${escapeHtml(v.rhsDimensions || '')}` : ''}
      </div>
      <div class="muted-note" style="font-size:11.5px;">${escapeHtml(v.errorMsg || `Dimensions match cleanly; relError = ${v.relError !== null ? v.relError.toExponential(2) : '0'}`)}</div>
      ${Array.isArray(v.syntaxWarnings) && v.syntaxWarnings.length ? `<div class="callout warn" style="margin-top:4px;font-size:11px;"><strong>Precedence Reminder:</strong> ${escapeHtml(v.syntaxWarnings[0])}</div>` : ''}
      ${renderWhyDrawer(v.why)}
    `;
    if (logEntry) {
      appendHistoryEntry({
        mode: 'equation-ast',
        status: v.status,
        title: rhsExpr ? `${lhsExpr} = ${rhsExpr}` : lhsExpr,
        detail: v.errorMsg || `dims=${v.lhsDimensions}`,
      });
    }
  }

  function runLawLab(logEntry = true, runAll = false) {
    if (!engine.verify?.runPhysicalLawCheck) return;
    const lawId = container.querySelector('#ver-law-select')?.value || 'sr-interval-invariance';
    const beta = Number(container.querySelector('#ver-law-beta')?.value ?? 0.8);
    const eta = Number(container.querySelector('#ver-law-eta')?.value ?? 4.0);
    const alt_km = Number(container.querySelector('#ver-law-alt')?.value ?? 20189);
    const outEl = container.querySelector('#ver-law-result');
    const targets = runAll ? LAWS_LIST.map((l) => l.id) : [lawId];
    const results = targets.map((id) => engine.verify.runPhysicalLawCheck(id, { beta, eta, alt_km }).value);
    lastLawResult = results[0];
    outEl.innerHTML = results
      .map(
        (r) => `
      <div style="border-bottom:1px solid var(--border-subtle);padding-bottom:6px;margin-bottom:6px;">
        <div class="card-header" style="margin-bottom:2px;">
          <strong>${escapeHtml(r.title)}</strong>
          ${statusBadgeHtml(r.status)}
        </div>
        <div class="mono" style="font-size:11.5px;">
          LHS=${escapeHtml(Number(r.lhs).toExponential(6))} &nbsp;|&nbsp; RHS=${escapeHtml(Number(r.rhs).toExponential(6))} &nbsp;|&nbsp; rel=${escapeHtml(r.relError.toExponential(2))}
        </div>
        ${renderWhyDrawer(r.why)}
      </div>
    `,
      )
      .join('');
    if (logEntry) {
      const anyFail = results.some((r) => r.status === 'FAILED');
      appendHistoryEntry({
        mode: runAll ? 'all-laws' : 'law-check',
        status: anyFail ? 'FAILED' : results[0].status,
        title: runAll ? `All ${results.length} Physical Laws` : results[0].title,
        detail: runAll ? `${results.filter((r) => r.passed).length}/${results.length} passed` : `relErr=${results[0].relError.toExponential(2)}`,
      });
    }
  }

  function runUnitConverter(logEntry = true) {
    if (!engine.verifyUnits?.convertUnit) return;
    const val = Number(container.querySelector('#ver-unit-val')?.value ?? 1);
    const fromUnit = container.querySelector('#ver-unit-from')?.value || 'AU';
    const toUnit = container.querySelector('#ver-unit-to')?.value || 'km';
    const outEl = container.querySelector('#ver-unit-result');
    try {
      const res = engine.verifyUnits.convertUnit({ value: val, fromUnit, toUnit }).value;
      outEl.innerHTML = `
        <div class="card-header" style="margin-bottom:2px;">
          <strong>${escapeHtml(String(res.input))} ${escapeHtml(res.fromUnit)} = ${escapeHtml(res.converted.toPrecision(7))} ${escapeHtml(res.toUnit)}</strong>
          ${statusBadgeHtml('VERIFIED')}
        </div>
        <div class="mono muted-note" style="font-size:11.5px;">SI Value: ${escapeHtml(res.siValue.toExponential(6))} · Dimensions: ${escapeHtml(res.dimensions)} · Factor: ${escapeHtml(res.factor.toExponential(6))}</div>
      `;
      if (logEntry) {
        appendHistoryEntry({
          mode: 'unit-convert',
          status: 'VERIFIED',
          title: `${val} ${fromUnit} → ${toUnit}`,
          detail: `${res.converted.toPrecision(6)} ${toUnit} (${res.dimensions})`,
        });
      }
    } catch (err) {
      outEl.innerHTML = `
        <div class="card-header" style="margin-bottom:2px;">
          <strong>Unit Error (${escapeHtml(fromUnit)} → ${escapeHtml(toUnit)})</strong>
          ${statusBadgeHtml('FAILED')}
        </div>
        <div class="muted-note" style="font-size:11.5px;color:#F87171;">${escapeHtml(err.message)}</div>
      `;
      if (logEntry) {
        appendHistoryEntry({
          mode: 'unit-convert',
          status: 'FAILED',
          title: `${val} ${fromUnit} → ${toUnit}`,
          detail: err.message,
        });
      }
    }
  }

  function renderNumericalLab() {
    if (!engine.verify?.analyzeNumericalAccuracy) return;
    const fnId = container.querySelector('#ver-num-fn')?.value || 'rationalized-sqrt';
    const expVal = Number(container.querySelector('#ver-num-exp')?.value ?? activeExp);
    activeExp = expVal;
    const expLabel = container.querySelector('#ver-num-exp-label');
    if (expLabel) expLabel.textContent = `x = 10^${expVal}`;
    const testX = Math.pow(10, expVal);
    const res = engine.verify.analyzeNumericalAccuracy({ fnId, testX });
    lastNumResult = res.value;
    const pt = lastNumResult.point;
    const outEl = container.querySelector('#ver-num-readout');
    outEl.innerHTML = `
      <div class="ver-audit-card">
        <div class="card-header" style="margin-bottom:2px;">
          <strong>${escapeHtml(pt.formula)}</strong>
          ${statusBadgeHtml(lastNumResult.status)}
        </div>
        <div class="mono" style="font-size:11.5px;">
          Naive Float64: <strong style="color:#F87171;">${escapeHtml(pt.naive.toExponential(8))}</strong> (${escapeHtml(pt.naiveDigitsRetained.toFixed(1))} digits)
          &nbsp;|&nbsp;
          Safe Reformulation: <strong style="color:#2DD4BF;">${escapeHtml(pt.safe.toExponential(8))}</strong> (${escapeHtml(pt.safeDigitsRetained.toFixed(1))} digits)
        </div>
        <div class="muted-note" style="font-size:11.5px;">
          Lost digits due to subtraction cancellation: <strong>${escapeHtml(pt.naiveLostDigits.toFixed(2))}</strong> digits ·
          Naive relErr = ${escapeHtml(pt.naiveRelError.toExponential(2))} (${escapeHtml(pt.naivePctError.toExponential(2))}%) ·
          Sensitivity df/dx = ${escapeHtml(pt.sensitivity.toExponential(2))}
        </div>
        ${renderWhyDrawer(lastNumResult.why)}
      </div>
    `;
    renderModelAudit();
    syncCanvas();
    if (typeof syncVerAdaptive === 'function') syncVerAdaptive();
  }

  function renderModelAudit() {
    if (!engine.verify?.auditModelClassification) return;
    const ma = engine.verify.auditModelClassification().value;
    lastModelAudit = ma;
    const el = container.querySelector('#ver-model-audit');
    const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
    el.innerHTML = `
      <div class="ver-audit-card">
        <div class="card-header" style="margin-bottom:2px;">
          <strong>${escapeHtml(String(ma.totalProvenanceModels))} Registered Physics Models Audited</strong>
          ${statusBadgeHtml(ma.status)}
        </div>
        <div class="mono" style="font-size:11.5px;">
          L1:${ma.countsByLevel[1]} · L2:${ma.countsByLevel[2]} · L3:${ma.countsByLevel[3]} · L4:${ma.countsByLevel[4]} · L5:${ma.countsByLevel[5]} · Anomalies:${ma.anomalies.length}
        </div>
        <div class="muted-note" style="font-size:11px;">
          ${escapeHtml(String(ma.tierCount))} Formal Accuracy Tiers verified (EXACT_MODEL, WEAK_FIELD_APPROX, NUMERICAL_SIM, EDUCATIONAL_VISUAL, HYPOTHETICAL)
        </div>
        <div style="margin-top:4px;font-size:11.5px;">
          ${statusBadgeHtml('UNVERIFIED')} <span class="muted-note">Physical Android Hardware WebView telemetry: <strong>UNVERIFIED</strong> in offline audit (${isNative ? 'running in Capacitor shell, verify FPS/touch interactively' : 'not running on physical Android device'}).</span>
        </div>
      </div>
    `;
  }

  function renderHistory() {
    const countEl = container.querySelector('#ver-history-count');
    const listEl = container.querySelector('#ver-history-list');
    if (countEl) countEl.textContent = `${verificationHistory.length} entries`;
    if (!listEl) return;
    if (verificationHistory.length === 0) {
      listEl.innerHTML = '<div class="muted-note">No checks logged yet. Run an Equation, Law, Unit, or 7-Menu Audit check.</div>';
      return;
    }
    listEl.innerHTML = verificationHistory
      .map(
        (h) => `
      <div class="bench-row">
        <div class="bench-top">
          <span class="bench-title mono">[${escapeHtml(h.ts)}] ${escapeHtml(h.title)}</span>
          ${statusBadgeHtml(h.status)}
        </div>
        <div class="muted-note" style="font-size:11px;">${escapeHtml(h.mode)} · ${escapeHtml(h.detail)}</div>
      </div>
    `,
      )
      .join('');
  }

  container.querySelector('#ver-audit-rerun').addEventListener('click', () => {
    renderCrossMenuAudit(true);
    toast('Re-ran live scientific audit across all 7 workspaces');
  });
  container.querySelector('#ver-eq-preset').addEventListener('change', (e) => {
    const p = EQ_PRESETS[e.target.value];
    if (!p) return;
    container.querySelector('#ver-eq-lhs').value = p.lhs;
    container.querySelector('#ver-eq-rhs').value = p.rhs;
    container.querySelector('#ver-eq-vars').value = p.vars;
    runEquationLab(true);
  });
  container.querySelector('#ver-eq-run').addEventListener('click', () => runEquationLab(true));
  container.querySelector('#ver-law-run').addEventListener('click', () => runLawLab(true, false));
  container.querySelector('#ver-law-all-btn').addEventListener('click', () => runLawLab(true, true));
  container.querySelector('#ver-unit-run').addEventListener('click', () => runUnitConverter(true));
  container.querySelector('#ver-num-fn').addEventListener('change', renderNumericalLab);
  container.querySelector('#ver-num-exp').addEventListener('input', () => {
    activeExp = Number(container.querySelector('#ver-num-exp')?.value ?? activeExp);
    verScheduler.schedule({ sub: 'numerical' });
  });
  container.querySelector('#ver-bench-filter').addEventListener('input', () => {
    renderBenchmarks();
    syncVerAdaptive?.();
  });
  container.querySelector('#ver-history-clear').addEventListener('click', () => {
    verificationHistory = [];
    persistHistory();
    renderHistory();
    toast('Cleared verification history');
  });
  container.querySelector('#ver-history-export').addEventListener('click', async () => {
    const json = JSON.stringify({ schemaVersion: '1.0.0', exportedAt: new Date().toISOString(), entries: verificationHistory }, null, 2);
    if (exportDialog) {
      await exportDialog.exportFile({
        blob: new Blob([json], { type: 'application/json' }),
        filename: 'relativmap-verify-history.json',
        mimeType: 'application/json',
        title: 'Verification History Log',
        textContent: json,
        preferPreview: true,
      });
    } else {
      toast(`Prepared verification history JSON (${verificationHistory.length} entries)`);
    }
  });

  function applyHandoffIntent(rawIntent) {
    const intent = normalizeVerifyHandoff(rawIntent);
    if (!intent) return;
    bannerTitle.textContent = `Inbound Audit from ${(intent.sourceWorkspace || 'Workspace').toUpperCase()}`;
    bannerBody.textContent = [intent.contextLabel, intent.caveatNote, intent.provenance].filter(Boolean).join(' · ');
    handoffBanner.style.display = 'flex';
    if (intent.targetSub) setSubTab(intent.targetSub);
    if (intent.lhsExpr) container.querySelector('#ver-eq-lhs').value = intent.lhsExpr;
    if (intent.rhsExpr) container.querySelector('#ver-eq-rhs').value = intent.rhsExpr;
    if (intent.variables) container.querySelector('#ver-eq-vars').value = JSON.stringify(intent.variables);
    if (intent.lawId) {
      const sel = container.querySelector('#ver-law-select');
      if (sel) sel.value = intent.lawId;
      runLawLab(true, false);
    }
    if (intent.fnId) {
      const fnSel = container.querySelector('#ver-num-fn');
      if (fnSel) fnSel.value = intent.fnId;
      renderNumericalLab();
    }
    renderCrossMenuAudit(false);
  }

  const unsubBus = engine.bus.subscribe((snap, patch) => {
    if ('verifyIntent' in patch && patch.verifyIntent) {
      applyHandoffIntent(patch.verifyIntent);
    }
  });

  const summaryEl = container.querySelector('#ver-summary');
  const benchList = container.querySelector('#ver-bench-list');
  const challengeScoreEl = container.querySelector('#ver-challenge-score');
  const challengeTabsEl = container.querySelector('#ver-challenge-tabs');
  const challengeStageEl = container.querySelector('#ver-challenge-stage');
  const cityList = container.querySelector('#ver-city-list');
  const cityCount = container.querySelector('#ver-city-count');
  const cityFilter = container.querySelector('#ver-city-filter');
  const formulaFilter = container.querySelector('#ver-formula-filter');
  const formulaCount = container.querySelector('#ver-formula-count');
  const formulaList = container.querySelector('#ver-formula-list');
  const constFilter = container.querySelector('#ver-const-filter');
  const form = container.querySelector('#ver-add-form');
  const formTitle = container.querySelector('#ver-form-title');
  const editIdInput = container.querySelector('#ver-edit-id');
  const nameInput = container.querySelector('#ver-name');
  const countryInput = container.querySelector('#ver-country');
  const latInput = container.querySelector('#ver-lat');
  const lonInput = container.querySelector('#ver-lon');
  const elevInput = container.querySelector('#ver-elev');
  const cancelEditBtn = container.querySelector('#ver-cancel-edit');
  const importFile = container.querySelector('#ver-import-file');

  function renderBenchmarks() {
    const report = engine.runBenchmarks();
    lastBenchReport = report;
    const filterQ = String(container.querySelector('#ver-bench-filter')?.value || '').trim().toLowerCase();
    summaryEl.className = `callout ${report.allPassed ? 'exact' : 'warn'}`;
    summaryEl.innerHTML = report.allPassed
      ? `<strong>${report.passedCount}/${report.total} benchmarks PASSED</strong> — live browser execution of pure <span class="mono">core/</span> engine matches published references.`
      : `<strong>${report.passedCount}/${report.total} benchmarks passed</strong> — inspect failing items below.`;

    const filteredResults = filterQ
      ? report.results.filter((r) => `${r.title} ${r.note} ${r.sourceRef} ${r.passed ? 'pass' : 'fail'}`.toLowerCase().includes(filterQ))
      : report.results;

    benchList.innerHTML = '';
    for (const r of filteredResults) {
      const row = document.createElement('div');
      row.className = 'bench-row';
      const compStr = Math.abs(r.computed) < 1e-4 && r.computed !== 0 ? r.computed.toExponential(4) : r.computed.toFixed(4);
      const refStr = Math.abs(r.publishedValue) < 1e-4 && r.publishedValue !== 0 ? r.publishedValue.toExponential(4) : String(r.publishedValue);
      const tierMeta = engine.accuracy.ACCURACY_TIER_META[r.tier];
      const originChip = r.benchmarkOrigin ? `<span class="muted-note mono">[${escapeHtml(r.benchmarkOrigin)}]</span>` : '';
      const diagHtml = r.diagnosis
        ? `<div class="muted-note" style="font-size:11px;margin-top:2px;color:${r.passed ? 'var(--color-gr)' : 'var(--color-warn)'};"><strong>Note:</strong> ${escapeHtml(r.diagnosis)}</div>`
        : '';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(r.title)} ${originChip}</span>
          <span class="status-tag ${r.passed ? 'pass' : 'fail'}">${r.passed ? 'PASS' : 'FAIL'}</span>
        </div>
        <div class="mono" style="font-size:11.5px;color:var(--text-secondary);">
          computed: <strong style="color:var(--text-primary);">${escapeHtml(compStr)}</strong> ${escapeHtml(r.unit)}
          &nbsp;|&nbsp; ref: ${escapeHtml(refStr)}
          &nbsp;|&nbsp; relErr=${escapeHtml(Number(r.relError).toExponential(2))}
          &nbsp;|&nbsp; L${escapeHtml(r.scientificLevel ?? '?')}
          &nbsp;|&nbsp; <span class="badge-btn badge-${r.tier}" style="pointer-events:none;">${escapeHtml(tierMeta.label)}</span>
        </div>
        <div class="muted-note" style="font-size:11px;">${escapeHtml(r.note)} (${escapeHtml(r.sourceRef)}) · Bound: ${escapeHtml(r.toleranceDesc || 'n/a')}</div>
        ${diagHtml}
      `;
      benchList.appendChild(row);
    }
    if (typeof syncVerAdaptive === 'function') syncVerAdaptive();
  }

  function renderCities() {
    const allEntries = engine.gazetteer.list();
    const homeId = engine.gazetteer.getHomeCity()?.id;
    const q = (cityFilter?.value || '').trim().toLowerCase();
    const entries = q
      ? allEntries.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.country.toLowerCase().includes(q) ||
            e.region.toLowerCase().includes(q),
        )
      : allEntries;
    cityCount.textContent = q ? `${entries.length}/${allEntries.length} matching` : `${allEntries.length} entries`;
    cityList.innerHTML = '';

    for (const entry of entries) {
      const isHome = entry.id === homeId;
      const row = document.createElement('div');
      row.className = 'city-row';

      const info = document.createElement('div');
      info.className = 'city-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'city-name';
      nameEl.textContent = `${entry.name}${isHome ? ' ★ Home' : ''}${entry.locked ? ' (Ref)' : ''}`;
      const coords = document.createElement('div');
      coords.className = 'city-coords';
      coords.textContent =
        entry.kind === 'orbit'
          ? `Orbit r=${(entry.orbital_radius_m / 1000).toFixed(0)} km, v=${entry.orbital_speed_ms.toFixed(0)} m/s`
          : `${entry.lat.toFixed(4)}°, ${entry.lon.toFixed(4)}° · ${entry.elevation_m} m · ${entry.country}`;
      info.append(nameEl, coords);

      const actions = document.createElement('div');
      actions.className = 'city-actions';

      if (entry.kind !== 'orbit' && !isHome) {
        const homeBtn = document.createElement('button');
        homeBtn.type = 'button';
        homeBtn.className = 'btn btn-sm btn-primary';
        homeBtn.textContent = 'Set Home';
        homeBtn.addEventListener('click', () => {
          engine.gazetteer.setHomeCity(entry.id);
          engine.bus.publish({ originId: entry.id, altA_m: entry.elevation_m });
          toast(`Home city set to ${entry.name}`);
          renderCities();
          onGazetteerChange();
        });
        actions.appendChild(homeBtn);
      }

      if (!entry.locked) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          editIdInput.value = entry.id;
          formTitle.textContent = `Edit ${entry.name}`;
          nameInput.value = entry.name;
          countryInput.value = entry.country;
          latInput.value = String(entry.lat);
          lonInput.value = String(entry.lon);
          elevInput.value = String(entry.elevation_m);
          cancelEditBtn.style.display = 'inline-flex';
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        actions.appendChild(editBtn);

        if (entries.filter((e) => e.kind !== 'orbit').length > 2) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-sm btn-danger';
          delBtn.textContent = 'Del';
          delBtn.addEventListener('click', () => {
            try {
              engine.gazetteer.deleteCustomEntry(entry.id);
              toast(`Removed ${entry.name}`);
              renderCities();
              onGazetteerChange();
            } catch (err) {
              toast(err.message);
            }
          });
          actions.appendChild(delBtn);
        }
      }

      row.append(info, actions);
      cityList.appendChild(row);
    }
  }

  function resetForm() {
    editIdInput.value = '';
    formTitle.textContent = 'Add Custom Location';
    form.reset();
    cancelEditBtn.style.display = 'none';
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: nameInput.value.trim(),
        country: countryInput.value.trim() || 'Custom',
        lat: Number(latInput.value),
        lon: Number(lonInput.value),
        elevation_m: Number(elevInput.value),
      };
      if (editIdInput.value) {
        engine.gazetteer.updateEntry(editIdInput.value, payload);
        toast(`Updated ${payload.name}`);
      } else {
        const slug = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place';
        engine.gazetteer.addCustomEntry({
          id: `custom-${slug}-${Date.now().toString(36).slice(-4)}`,
          kind: 'custom',
          ...payload,
        });
        toast(`Added ${payload.name}`);
      }
      resetForm();
      renderCities();
      onGazetteerChange();
    } catch (err) {
      toast(err.message);
    }
  });

  cancelEditBtn.addEventListener('click', resetForm);

  container.querySelector('#ver-rerun-btn').addEventListener('click', () => {
    renderBenchmarks();
    toast('Benchmarks re-verified live');
  });

  cityFilter.addEventListener('input', renderCities);

  container.querySelector('#ver-open-manual').addEventListener('click', () => {
    onOpenManual?.('tiers');
  });

  async function handleGazetteerExport(preferPreview = false) {
    const json = engine.gazetteer.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    if (exportDialog) {
      const res = await exportDialog.exportFile({
        blob,
        filename: 'relativmap-gazetteer.json',
        mimeType: 'application/json',
        title: 'RelativMap Gazetteer JSON',
        textContent: json,
        preferPreview,
      });
      if (res.method === 'download') toast('Exported gazetteer JSON');
      else if (res.method === 'capacitor-share' || res.method === 'web-share') toast('Opened share sheet for gazetteer JSON');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'relativmap-gazetteer.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast('Exported gazetteer JSON');
  }

  container.querySelector('#ver-export-btn').addEventListener('click', () => handleGazetteerExport(false));
  container.querySelector('#ver-copy-json-btn').addEventListener('click', () => handleGazetteerExport(true));

  container.querySelector('#ver-import-btn').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      engine.gazetteer.importJson(text);
      renderCities();
      onGazetteerChange();
      toast('Imported gazetteer JSON');
    } catch (err) {
      toast(`Import failed: ${err.message}`);
    } finally {
      importFile.value = '';
    }
  });

  // 5-tier legend + Formal Level 1..5 Scientific Classification
  const legendEl = container.querySelector('#ver-tier-legend');
  for (const id of Object.keys(engine.accuracy.ACCURACY_TIERS)) {
    const meta = engine.accuracy.ACCURACY_TIER_META[id];
    const row = document.createElement('div');
    row.className = 'bench-row';
    row.innerHTML = `
      <div class="bench-top">
        <span class="badge-btn badge-${id}" style="pointer-events:none;">${escapeHtml(meta.label)}</span>
        <span class="mono muted-note">${escapeHtml(id)}</span>
      </div>
      <div class="muted-note">${escapeHtml(meta.description)}</div>
    `;
    legendEl.appendChild(row);
  }
  if (engine.accuracy.SCIENTIFIC_LEVELS) {
    const lvlHdr = document.createElement('div');
    lvlHdr.className = 'callout exact';
    lvlHdr.style.marginTop = '8px';
    lvlHdr.innerHTML = '<strong>Formal Scientific Classification (Levels 1–5):</strong> Every badge inspector lists the calculation level, formula, constants, assumptions, numerical method, and uncertainty.';
    legendEl.appendChild(lvlHdr);
    for (const lvl of Object.values(engine.accuracy.SCIENTIFIC_LEVELS)) {
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title mono">${escapeHtml(lvl.title)}</span>
        </div>
        <div class="muted-note">${escapeHtml(lvl.description)}</div>
      `;
      legendEl.appendChild(row);
    }
  }

  // Constants inspector (with live offline search)
  const constEl = container.querySelector('#ver-constants-list');
  function renderConstants() {
    const q = (constFilter?.value || '').trim().toLowerCase();
    const entries = Object.entries(engine.constants).filter(([key, item]) => {
      if (!q) return true;
      return (
        key.toLowerCase().includes(q) ||
        String(item.source || '').toLowerCase().includes(q) ||
        String(item.unit || '').toLowerCase().includes(q)
      );
    });
    constEl.innerHTML = '';
    for (const [key, item] of entries) {
      const row = document.createElement('div');
      row.className = 'const-row';
      row.innerHTML = `
        <div>
          <div class="mono" style="font-weight:700;">${escapeHtml(key)}</div>
          <div class="muted-note" style="font-size:10.5px;">${escapeHtml(item.source)} (${escapeHtml(item.status)})</div>
        </div>
        <div class="mono" style="text-align:right;color:var(--text-secondary);">
          ${escapeHtml(item.value)} ${escapeHtml(item.unit)}
        </div>
      `;
      constEl.appendChild(row);
    }
  }
  constFilter?.addEventListener('input', renderConstants);

  // Predict-First Field Challenges
  const CHALLENGE_STORE_KEY = 'relativmap.challenge_progress.v1';
  const allChallenges = engine.challenges.list();
  let activeChallengeId = allChallenges[0]?.id ?? '';
  let solvedMap = {};
  let lastAttempt = null;
  try {
    const rawSaved = window.localStorage?.getItem(CHALLENGE_STORE_KEY);
    if (rawSaved) {
      const parsed = JSON.parse(rawSaved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        solvedMap = parsed;
      }
    }
  } catch {
    solvedMap = {};
  }

  function saveChallengeProgress() {
    try {
      window.localStorage?.setItem(CHALLENGE_STORE_KEY, JSON.stringify(solvedMap));
    } catch {
      // Non-fatal in private/read-only contexts
    }
  }

  function renderChallenges() {
    const masteredCount = allChallenges.filter((c) => solvedMap[c.id]).length;
    challengeScoreEl.textContent = `${masteredCount}/${allChallenges.length} Mastered`;

    challengeTabsEl.innerHTML = '';
    for (let i = 0; i < allChallenges.length; i += 1) {
      const c = allChallenges[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      const solved = Boolean(solvedMap[c.id]);
      btn.className = `pill-btn ${c.id === activeChallengeId ? 'active active-sr' : solved ? 'active-exact' : ''}`;
      btn.textContent = `${i + 1}. ${c.category}${solved ? ' ✓' : ''}`;
      btn.addEventListener('click', () => {
        activeChallengeId = c.id;
        lastAttempt = null;
        renderChallenges();
      });
      challengeTabsEl.appendChild(btn);
    }

    const active = allChallenges.find((c) => c.id === activeChallengeId) ?? allChallenges[0];
    if (!active) return;

    challengeStageEl.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'bench-row';
    head.innerHTML = `
      <div class="bench-top">
        <span class="bench-title">${escapeHtml(active.title)}</span>
        <span class="mono muted-note">${escapeHtml(active.category)}</span>
      </div>
      <div style="font-size:12.5px;color:var(--text-primary);margin-top:4px;line-height:1.45;">${escapeHtml(active.prompt)}</div>
    `;
    challengeStageEl.appendChild(head);

    const choicesWrap = document.createElement('div');
    choicesWrap.className = 'list-stack';
    for (const ch of active.choices) {
      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      const isSelected = lastAttempt && lastAttempt.value.challengeId === active.id && lastAttempt.value.selectedChoiceId === ch.id;
      const isCorrectChoice = lastAttempt && lastAttempt.value.challengeId === active.id && lastAttempt.value.correctId === ch.id;
      cBtn.className = 'btn';
      cBtn.style.justifyContent = 'flex-start';
      cBtn.style.textAlign = 'left';
      if (isSelected) {
        cBtn.style.borderColor = lastAttempt.value.correct ? 'var(--color-exact)' : 'var(--color-warn)';
      } else if (isCorrectChoice) {
        cBtn.style.borderColor = 'var(--color-exact)';
      }
      cBtn.textContent = ch.label;
      cBtn.addEventListener('click', () => {
        lastAttempt = engine.challenges.evaluateAttempt(active.id, ch.id);
        if (lastAttempt.value.correct) {
          solvedMap[active.id] = true;
          saveChallengeProgress();
        }
        renderChallenges();
      });
      choicesWrap.appendChild(cBtn);
    }
    challengeStageEl.appendChild(choicesWrap);

    if (lastAttempt && lastAttempt.value.challengeId === active.id) {
      const v = lastAttempt.value;
      const feedback = document.createElement('div');
      feedback.className = `callout ${v.correct ? 'exact' : 'warn'}`;
      const badgeWrap = document.createElement('div');
      badgeWrap.style.marginTop = '8px';
      badgeWrap.style.display = 'flex';
      badgeWrap.style.gap = '8px';
      badgeWrap.style.flexWrap = 'wrap';
      badgeWrap.style.alignItems = 'center';
      badgeWrap.appendChild(inspector.makeBadgeButton(lastAttempt, active.title));

      const nextIdx = (allChallenges.findIndex((c) => c.id === active.id) + 1) % allChallenges.length;
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-sm btn-primary';
      nextBtn.textContent = 'Next Challenge →';
      nextBtn.addEventListener('click', () => {
        activeChallengeId = allChallenges[nextIdx].id;
        lastAttempt = null;
        renderChallenges();
      });
      badgeWrap.appendChild(nextBtn);

      feedback.innerHTML = `
        <strong>${v.correct ? 'VERIFIED CORRECT' : 'NOT QUITE — CHECK ENGINE PROOF'}:</strong>
        <div class="mono" style="margin-top:4px;font-size:11.5px;">${escapeHtml(v.computedSummary)}</div>
        <div style="margin-top:6px;line-height:1.45;">${escapeHtml(v.explanation)}</div>
      `;
      feedback.appendChild(badgeWrap);
      challengeStageEl.appendChild(feedback);
    }
  }

  function renderFormulas() {
    const items = engine.formulas.search(formulaFilter?.value || '');
    const total = engine.formulas.list().length;
    formulaCount.textContent = formulaFilter?.value?.trim() ? `${items.length}/${total}` : `${total} equations`;
    formulaList.innerHTML = '';
    for (const f of items) {
      const tierMeta = engine.accuracy.ACCURACY_TIER_META[f.tier];
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(f.name)}</span>
          <span class="badge-btn badge-${f.tier}" style="pointer-events:none;">${escapeHtml(tierMeta.label)}</span>
        </div>
        <div class="mono" style="font-size:11.5px;color:var(--color-exact);margin-top:4px;word-break:break-word;">${escapeHtml(f.equation)}</div>
        <div class="muted-note" style="font-size:11px;margin-top:3px;"><strong>Vars:</strong> ${escapeHtml(f.variables)}</div>
        <div class="muted-note" style="font-size:11px;"><strong>Note:</strong> ${escapeHtml(f.caveat)}</div>
      `;
      formulaList.appendChild(row);
    }
  }
  formulaFilter?.addEventListener('input', renderFormulas);

  // Full Workspace Backup & Self-Diagnostics (v2.0.0)
  const diagGrid = container.querySelector('#ver-diag-grid');
  const backupFileInput = container.querySelector('#ver-backup-file');

  async function renderDiagnostics() {
    const hasLocalStorage = typeof window !== 'undefined' && Boolean(window.localStorage);
    const hasServiceWorker = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    const caps = detectExportCapabilities();

    let runsCount = 0;
    let datasetsCount = 0;
    try {
      if (runsStore) {
        const [runs, datasets] = await Promise.all([
          runsStore.list(),
          runsStore.listDatasets ? runsStore.listDatasets() : Promise.resolve([]),
        ]);
        runsCount = runs.length;
        datasetsCount = datasets.length;
      }
    } catch {
      runsCount = 0;
      datasetsCount = 0;
    }
    let has50mCached = false;
    try {
      if (typeof caches !== 'undefined') {
        has50mCached = Boolean(await caches.match('./data/countries-50m.json'));
      }
    } catch {
      has50mCached = false;
    }
    const exportCapabilityLabel = caps.hasCapacitorShareFs
      ? 'Capacitor Native Share'
      : caps.isCapacitorNative
        ? 'Capacitor APK (Fallback)'
        : caps.hasWebShareFiles
          ? 'PWA Web Share'
          : caps.hasWebShare
            ? 'PWA Share (Text)'
            : 'Browser Blob';
    const report = buildDiagnosticsReport(engine, {
      storageBackend: runsStore?.backend ?? 'memory',
      hasLocalStorage,
      hasServiceWorker,
      has50mCached,
      exportCapabilityLabel,
    });

    const diagItems = [
      {
        label: 'Engine & Benchmarks',
        val: report.benchmarks.allPassed ? `${report.benchmarks.passed}/${report.benchmarks.total} PASS` : `${report.benchmarks.passed}/${report.benchmarks.total} WARN`,
        sub: report.constantsFrozen ? 'Constants frozen OK' : 'Constants mutable!',
        cls: report.benchmarks.allPassed && report.constantsFrozen ? 'exact' : 'warn',
      },
      {
        label: 'Float64 & G7-K15 Guard',
        val: report.float64Safety.passed ? 'SAFE' : 'CHECK',
        sub: `Avoids ${(report.float64Safety.naiveEarthRelativeError * 1e6).toFixed(1)} ppm loss · FLRW G7-K15 ${report.float64Safety.cosmologyQuadOk ? 'OK' : 'WARN'}`,
        cls: report.float64Safety.passed ? 'exact' : 'warn',
      },
      {
        label: 'Offline Catalog & Storage',
        val: `${runsCount} Runs · ${datasetsCount} Packs`,
        sub: `${report.runtime.storageBackend} · ${report.catalog.gazetteerCount} places · ${report.catalog.cosmoPresetsCount} cosmo · ${report.catalog.obsStarsCount}★/${report.catalog.obsExoplanetsCount}🪐 · ${report.catalog.timeflowBodiesCount} TF bodies`,
        cls: 'sr',
      },
      {
        label: 'Runtime & Maps',
        val: report.runtime.exportCapabilityLabel,
        sub: `SW: ${report.runtime.hasServiceWorker ? 'ready' : 'off'} · 50m: ${report.runtime.has50mCached ? 'cached' : '110m core'}`,
        cls: report.runtime.hasServiceWorker ? 'exact' : '',
      },
    ];
    const doc = container.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    diagGrid.innerHTML = '';
    for (const d of diagItems) {
      const box = doc.createElement('div');
      box.className = 'metric-box';
      box.innerHTML = `
        <div class="metric-top"><span class="metric-label">${escapeHtml(d.label)}</span></div>
        <div class="metric-value ${d.cls}">${escapeHtml(d.val)}</div>
        <div class="metric-sub">${escapeHtml(d.sub)}</div>
      `;
      diagGrid.appendChild(box);
    }
  }

  container.querySelector('#ver-diag-rerun').addEventListener('click', async () => {
    await renderDiagnostics();
    toast('Diagnostics audit refreshed');
  });

  async function handleWorkspaceBackupExport(preferPreview = false) {
    try {
      const runs = runsStore ? await runsStore.list() : [];
      const datasets = runsStore?.listDatasets ? await runsStore.listDatasets() : [];
      const timeflowPacks = runsStore?.listTimeflowPacks ? await runsStore.listTimeflowPacks() : [];
      const timeflowBookmarks = runsStore?.listTimeflowBookmarks ? await runsStore.listTimeflowBookmarks() : [];
      let timeflowFavourites = [];
      try {
        const rawFav = readFavRaw();
        if (rawFav) {
          const parsedFav = JSON.parse(rawFav);
          if (Array.isArray(parsedFav)) timeflowFavourites = parsedFav.filter((x) => typeof x === 'string');
        }
      } catch {
        // Safe skip when localStorage unavailable
      }
      const verBadge = document.getElementById('manual-version')?.textContent?.replace(/^v/, '') || '9.0.1';
      const adaptiveExperiments = {};
      for (const ws of ['atlas', 'gravity', 'velocity', 'observatory', 'cosmos', 'transit', 'timeflow', 'verify']) {
        try {
          const rawExp = readStorage(`relativmap.adaptive.v1.${ws}`);
          if (rawExp) {
            const parsedExp = JSON.parse(rawExp);
            if (parsedExp && typeof parsedExp === 'object') adaptiveExperiments[ws] = parsedExp;
          }
        } catch {
          // Safe skip per workspace
        }
      }
      const json = serializeWorkspaceBackup({
        appVersion: verBadge,
        homeCityId: engine.gazetteer.getHomeCity()?.id ?? null,
        gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
        runs,
        datasets,
        timeflowPacks,
        timeflowBookmarks,
        timeflowFavourites,
        verificationHistory,
        challengeProgress: solvedMap,
        adaptiveExperiments,
        learningPreferences: learningPrefs?.exportSnapshot?.() ?? null,
        busContext: engine.bus.getSnapshot(),
      });
      const blob = new Blob([json], { type: 'application/json' });
      if (exportDialog) {
        const res = await exportDialog.exportFile({
          blob,
          filename: 'relativmap-workspace-backup-v2.json',
          mimeType: 'application/json',
          title: 'RelativMap Full Workspace Backup',
          textContent: json,
          preferPreview,
        });
        if (res.method === 'download') toast('Exported Full Workspace Backup JSON');
        else if (res.method === 'capacitor-share' || res.method === 'web-share') toast('Opened share sheet for Full Backup');
        return;
      }
      toast('Full Workspace Backup prepared');
    } catch (err) {
      toast(`Backup failed: ${err.message}`);
    }
  }

  container.querySelector('#ver-backup-export').addEventListener('click', () => handleWorkspaceBackupExport(false));
  container.querySelector('#ver-backup-preview').addEventListener('click', () => handleWorkspaceBackupExport(true));
  container.querySelector('#ver-backup-import').addEventListener('click', () => backupFileInput.click());

  backupFileInput.addEventListener('change', async () => {
    const file = backupFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = parseWorkspaceBackup(text);
      engine.gazetteer.importJson(JSON.stringify(backup.gazetteer));
      if (backup.homeCityId && engine.gazetteer.getById(backup.homeCityId)) {
        engine.gazetteer.setHomeCity(backup.homeCityId);
      }
      let restoredRuns = 0;
      let restoredDatasets = 0;
      let restoredPacks = 0;
      let failedItems = Object.values(backup.skippedEntries || {}).reduce((acc, n) => acc + (n || 0), 0);
      if (runsStore && backup.runs.length > 0) {
        for (const r of backup.runs) {
          try {
            await runsStore.save(r);
            restoredRuns += 1;
          } catch {
            failedItems += 1;
          }
        }
      }
      if (runsStore?.saveDataset && backup.datasets?.length > 0) {
        for (const d of backup.datasets) {
          try {
            await runsStore.saveDataset(d);
            restoredDatasets += 1;
          } catch {
            failedItems += 1;
          }
        }
      }
      if (runsStore?.saveTimeflowPack && backup.timeflowPacks?.length > 0) {
        for (const p of backup.timeflowPacks) {
          try {
            await runsStore.saveTimeflowPack(p);
            for (const bodyDef of p.bodies ?? []) {
              if (bodyDef?.id) engine.ephemeris?.registerCustomBody(bodyDef);
            }
            restoredPacks += 1;
          } catch {
            failedItems += 1;
          }
        }
      }
      if (runsStore?.saveTimeflowBookmark && backup.timeflowBookmarks?.length > 0) {
        for (const bm of backup.timeflowBookmarks) {
          try {
            await runsStore.saveTimeflowBookmark(bm);
          } catch {
            failedItems += 1;
          }
        }
      }
      if (backup.timeflowFavourites?.length > 0) {
        try {
          const prevRaw = readFavRaw();
          const prevArr = prevRaw ? JSON.parse(prevRaw) : [];
          const mergedFav = Array.from(new Set([...(Array.isArray(prevArr) ? prevArr : []), ...backup.timeflowFavourites]));
          writeFavRaw(JSON.stringify(mergedFav));
        } catch {
          // Ignore storage unavailability
        }
      }
      if (backup.verificationHistory?.length > 0) {
        verificationHistory = [...backup.verificationHistory, ...verificationHistory].slice(0, 40);
        persistHistory();
        renderHistory();
      }
      if (Object.keys(backup.challengeProgress).length > 0) {
        solvedMap = { ...solvedMap, ...backup.challengeProgress };
        saveChallengeProgress();
      }
      if (backup.adaptiveExperiments && typeof backup.adaptiveExperiments === 'object') {
        for (const [ws, entry] of Object.entries(backup.adaptiveExperiments)) {
          try {
            writeStorage(`relativmap.adaptive.v1.${ws}`, JSON.stringify(entry));
          } catch {
            failedItems += 1;
          }
        }
        try {
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('relativmap-backup-restored'));
          }
        } catch {
          // Safe skip in mock DOM without CustomEvent
        }
      }
      if (backup.learningPreferences && learningPrefs?.importSnapshot) {
        learningPrefs.importSnapshot(backup.learningPreferences);
      }
      if (backup.busContext && Object.keys(backup.busContext).length > 0) {
        const safePatch = {};
        for (const k of ['originId', 'destId', 'destLabel', 'distance_m', 'altA_m', 'altB_m', 'rapidity', 'mass_kg', 'bodyId', 'radius_m', 'referenceClock', 'representationMode', 'cosmoModelId', 'cosmoRedshift', 'cosmoCustomParams', 'obsStarId', 'obsCompareStarId', 'obsPlanetId', 'obsGalaxyId', 'obsExtremeId', 'obsEventId', 'tfBodyId', 'tfReferenceId', 'tfScaleMode', 'tfFrameOrigin', 'tfEpochJD', 'tfSplitEpoch', 'tfSpeed', 'tfClockMode', 'tfSyncStatus', 'tfMarsPhaseDeg']) {
          if (k in backup.busContext) safePatch[k] = backup.busContext[k];
        }
        try {
          engine.bus.publish(safePatch);
        } catch {
          // Ignore incompatible partial bus context from older exports
        }
      }
      renderChallenges();
      renderCities();
      onGazetteerChange();
      onRunsChange?.();
      await renderDiagnostics();
      toast(`Restored backup (${restoredRuns} runs, ${restoredDatasets + restoredPacks} packs${failedItems > 0 ? `, ${failedItems} skipped` : ''}, home: ${engine.gazetteer.getHomeCity()?.name ?? 'default'})`);
    } catch (err) {
      toast(`Restore failed: ${err.message}`);
    } finally {
      backupFileInput.value = '';
    }
  });

  function buildVerInsightPayload() {
    if (plotMode === 'precision' && lastNumResult?.point) {
      const pt = lastNumResult.point;
      return {
        title: `Float64 Precision (${pt.formula})`,
        tier: 'EXACT_MODEL',
        equation: `x = 10^${activeExp},  digits ≈ -log10(|Δf / f_safe|)`,
        summary: `Naive Float64 retains ${pt.naiveDigitsRetained.toFixed(1)} digits vs Safe ${pt.safeDigitsRetained.toFixed(1)} digits (${pt.naiveLostDigits.toFixed(1)} digits lost).`,
        assumptions: 'IEEE-754 binary64 (53-bit significand ≈ 15.95 decimal digits); compares direct subtraction against identity-preserving form.',
        uncertainty: `Condition sensitivity |df/dx| = ${pt.sensitivity.toExponential(2)}. Floating-point precision measures rounding error, NEVER physical experiment validity.`,
        why: 'Why 1−√(1−x) loses half or all digits as x→0: subtracting two nearly equal numbers cancels their identical leading binary bits, exposing low-order noise!',
        metrics: [
          { label: 'Probe x', value: `10^${activeExp}`, unit: '' },
          { label: 'Digits Lost', value: pt.naiveLostDigits.toFixed(2), unit: 'dig' },
          { label: 'Naive RelErr', value: pt.naiveRelError.toExponential(2), unit: '' },
        ],
      };
    }
    if (activeSub === 'benchmarks' || plotMode === 'bench-error') {
      if (!lastBenchReport) return null;
      const rows = lastBenchReport.results ?? [];
      const worst = rows.reduce((acc, r) => ((r.relError ?? 0) > (acc?.relError ?? -1) ? r : acc), null);
      return {
        title: `Published Benchmarks (${lastBenchReport?.passedCount ?? 0}/${lastBenchReport?.total ?? 0} PASS)`,
        tier: 'EXACT_MODEL',
        equation: 'relErr = |v_computed − v_ref| / |v_ref|  ≤  stated tolerance bounds',
        summary: worst
          ? `Largest nonzero residual: "${worst.title}" (relErr=${Number(worst.relError).toExponential(2)}, bound: ${worst.toleranceDesc}).`
          : 'All benchmarks verified against published constants and analytical limits.',
        assumptions: 'Benchmarks compare pure core/ evaluators against published constants, IS-GPS-200 offsets, VLBI/Hipparcos bounds & analytical limits.',
        uncertainty: 'Finite weak-field/FLRW tolerances reflect deliberate approximation ceilings (e.g. post-Newtonian O(1/c⁴) truncation), not broken code.',
        why: 'Why residuals differ across L1 vs L2/L3 models: exact closed-form SR identities hit ~10⁻¹⁵ IEEE-754 floor, whereas weak-field potentials stop at higher-order corrections!',
        metrics: [
          { label: 'Passed', value: `${lastBenchReport?.passedCount ?? 0}/${lastBenchReport?.total ?? 0}`, unit: '' },
          { label: 'Worst RelErr', value: worst ? Number(worst.relError).toExponential(2) : '0', unit: '' },
          { label: 'Android WebView', value: 'UNVERIFIED', unit: '' },
        ],
      };
    }
    if (activeSub === 'eq' || activeSub === 'system') return null;
    if (!lastAudit?.summaryCounts) return null;
    const sc = lastAudit.summaryCounts;
    return {
      title: '7-Workspace Live Scientific Auditor',
      tier: 'EXACT_MODEL',
      equation: 'E²−p²c²=(mc²)²,  tanh(η₁+η₂),  D_L=(1+z)²D_A,  WGS84 Bowring ↔ ECEF',
      summary: `${sc.VERIFIED || 0} VERIFIED · ${sc.APPROXIMATE || 0} APPROXIMATE · ${sc.WARNING || 0} WARNING · ${sc.FAILED || 0} FAILED.`,
      assumptions: 'Audits live bus state across Gravity, Velocity, Observatory, Cosmos, Transit, Atlas & TIMEFLOW (plus SAFE AST [L,M,T,A,K] & SGP4 currency).',
      uncertainty: 'Consistency verification proves internal mathematical identities & unit agreement — physical hardware APK WebView telemetry stays explicitly UNVERIFIED offline.',
      why: 'Why a menu reads APPROXIMATE or WARNING even when math passes: models carrying L2/L3 weak-field/SGP4/dipole truncations surface their regime limits rather than hiding behind generic VERIFIED badges!',
      metrics: [
        { label: 'Verified', value: sc.VERIFIED || 0, unit: '' },
        { label: 'Approx', value: sc.APPROXIMATE || 0, unit: '' },
        { label: 'Failed', value: sc.FAILED || 0, unit: '' },
      ],
    };
  }

  function syncVerAdaptive() {
    if (isDestroyed || !adaptive) return;
    if (activeSub === 'numerical' && lastNumResult?.point) {
      const pt = lastNumResult.point;
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">x = 10^${activeExp}</span>` +
        `<span class="overlay-chip" style="color:var(--color-warn);">Lost ${pt.naiveLostDigits.toFixed(1)} dig</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">Safe ${pt.safeDigitsRetained.toFixed(1)} dig</span>`,
      );
    } else if (lastBenchReport) {
      const sc = lastAudit?.summaryCounts ?? {};
      adaptive.setSummaryHtml(
        `<span class="overlay-chip" style="color:var(--color-exact);">Bench: ${lastBenchReport.passedCount}/${lastBenchReport.total} PASS</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">7-Menu: ${sc.VERIFIED || 0}V / ${sc.APPROXIMATE || 0}A</span>` +
        `<span class="overlay-chip">Plot: ${plotMode.toUpperCase()}</span>`,
      );
    }
    const ins = buildVerInsightPayload();
    if (ins) {
      explainRev += 1;
      adaptive.setInsight(ins);
    }
  }

  const verScheduler = createParameterScheduler({
    debounceMs: isRealBrowser ? 45 : 0,
    ...(isRealBrowser ? {} : { scheduleFrame: null, cancelFrame: null }),
    onVisualUpdate() {
      if (isDestroyed) return;
      const lbl = container.querySelector('#ver-num-exp-label');
      if (lbl) lbl.textContent = `x = 10^${activeExp}`;
    },
    onCompute() {
      if (isDestroyed) return;
      renderNumericalLab();
    },
  });

  adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'verify',
    title: 'Verify',
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: subtabsRow,
    bannerEl: handoffBanner,
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager: verLayerManager,
    experimentManager: verExperimentManager,
    challengeEngine: createWorkspaceChallengeEngine(engine, 'verify'),
    toolbarGuideText: '<strong>Verify Plotter Tools:</strong> Switch <em>Layers</em> (<em>Audit Bars</em>, <em>Float64 Cancellation</em>, <em>Benchmark Residuals</em>, tolerance markers), inspect <em>Insight</em> error/assumptions WHY, compare scenarios in <em>Compare A↔B</em>, or load 4 <em>Presets</em>.',
    controlsGuideText: '<strong>Investigation Console:</strong> Run cross-menu audits, AST equations, cancellation sensitivity, and reference benchmarks while keeping error plots visible above.',
    onViewportResize: () => canvasRenderer?.resize?.(),
    onResetView() {
      activeExp = -12;
      const expEl = container.querySelector('#ver-num-exp');
      if (expEl) expEl.value = '-12';
      plotMode = activeSub === 'numerical' ? 'precision' : activeSub === 'benchmarks' ? 'bench-error' : 'status';
      setVerPlotLayer(plotMode);
      const bFilter = container.querySelector('#ver-bench-filter');
      if (bFilter) bFilter.value = '';
      renderBenchmarks();
      renderNumericalLab();
      syncCanvas();
      syncVerAdaptive();
      toast('Reset Verify plots to baseline');
    },
    onCaptureScenario() {
      if (activeSub === 'numerical' && lastNumResult?.point) {
        const pt = lastNumResult.point;
        return {
          label: `${container.querySelector('#ver-num-fn')?.value || 'sqrt'} @ 10^${activeExp}`,
          summary: `Lost ${pt.naiveLostDigits.toFixed(1)} dig`,
          params: { sub: 'numerical', fnId: container.querySelector('#ver-num-fn')?.value || 'rationalized-sqrt', exp: activeExp },
          metrics: [
            { key: 'naiveDigits', label: 'Naive Digits', unit: 'dig', value: pt.naiveDigitsRetained },
            { key: 'safeDigits', label: 'Safe Digits', unit: 'dig', value: pt.safeDigitsRetained },
            { key: 'lostDigits', label: 'Digits Lost', unit: 'dig', value: pt.naiveLostDigits },
            { key: 'naiveRelErr', label: 'Naive RelErr', unit: '', value: pt.naiveRelError },
          ],
        };
      }
      const rows = lastBenchReport?.results ?? [];
      const worstErr = rows.reduce((m, r) => Math.max(m, r.relError || 0), 0);
      const sc = lastAudit?.summaryCounts ?? {};
      return {
        label: `Verify ${activeSub.toUpperCase()} (${lastBenchReport?.passedCount ?? 0}/${lastBenchReport?.total ?? 0})`,
        summary: `Worst relErr ${worstErr.toExponential(1)}`,
        params: { sub: activeSub, plotMode },
        metrics: [
          { key: 'benchPass', label: 'Benchmarks Passed', unit: '', value: lastBenchReport?.passedCount ?? 0 },
          { key: 'worstErr', label: 'Worst RelErr', unit: '', value: worstErr },
          { key: 'verifiedMenus', label: 'Audits Verified', unit: '', value: sc.VERIFIED || 0 },
          { key: 'approxMenus', label: 'Audits Approx', unit: '', value: sc.APPROXIMATE || 0 },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      if (p.sub === 'benchmarks') {
        const bFilter = container.querySelector('#ver-bench-filter');
        if (bFilter) bFilter.value = p.benchFilter || '';
        setSubTab('benchmarks');
        if (p.plotMode) {
          plotMode = p.plotMode;
          setVerPlotLayer(plotMode);
        }
        renderBenchmarks();
        syncCanvas();
      } else if (p.sub === 'numerical') {
        const fnSel = container.querySelector('#ver-num-fn');
        const expEl = container.querySelector('#ver-num-exp');
        if (fnSel && p.fnId) fnSel.value = p.fnId;
        if (expEl && Number.isFinite(p.exp)) {
          activeExp = p.exp;
          expEl.value = String(p.exp);
        }
        setSubTab('numerical');
        renderNumericalLab();
      } else if (p.sub === 'eq') {
        if (p.eqPreset && EQ_PRESETS[p.eqPreset]) {
          const ep = EQ_PRESETS[p.eqPreset];
          const pSel = container.querySelector('#ver-eq-preset');
          if (pSel) pSel.value = p.eqPreset;
          container.querySelector('#ver-eq-lhs').value = ep.lhs;
          container.querySelector('#ver-eq-rhs').value = ep.rhs;
          container.querySelector('#ver-eq-vars').value = ep.vars;
          runEquationLab(false);
        }
        if (p.lawId) {
          const lSel = container.querySelector('#ver-law-select');
          if (lSel) lSel.value = p.lawId;
          runLawLab(false, false);
        }
        setSubTab('eq');
      } else if (p.sub) {
        setSubTab(p.sub);
      }
      syncVerAdaptive();
    },
  });

  const unsubVerLayers = verLayerManager.subscribe(() => {
    if (syncingVerLayers || isDestroyed) return;
    if (verLayerManager.isActive('plot-bench')) {
      plotMode = 'bench-error';
      if (!lastBenchReport) renderBenchmarks();
    } else if (verLayerManager.isActive('plot-precision')) {
      plotMode = 'precision';
    } else {
      plotMode = 'status';
    }
    syncCanvas();
    syncVerAdaptive();
  });

  setSubTab(activeSub);

  let heavyInitialized = false;
  let idleBootTimer = null;

  function ensureHeavyInitialized() {
    if (heavyInitialized) return;
    heavyInitialized = true;
    if (idleBootTimer !== null) {
      clearTimeout(idleBootTimer);
      idleBootTimer = null;
    }
    renderBenchmarks();
    renderDiagnostics();
    renderCrossMenuAudit(false);
    runEquationLab(false);
    runLawLab(false, false);
    runUnitConverter(false);
    renderNumericalLab();
    if (engine.bus.getSnapshot().verifyIntent) {
      applyHandoffIntent(engine.bus.getSnapshot().verifyIntent);
    }
    syncCanvas();
    syncVerAdaptive();
  }

  renderChallenges();
  renderCities();
  renderFormulas();
  renderConstants();
  renderHistory();

  if (!deferInitialAudit || engine.bus.getSnapshot().verifyIntent) {
    ensureHeavyInitialized();
  } else {
    summaryEl.className = 'callout exact';
    summaryEl.textContent = 'Ready — 85 published benchmarks run automatically on first visit or tap Re-run Live.';
    idleBootTimer = setTimeout(() => {
      idleBootTimer = null;
      ensureHeavyInitialized();
    }, 350);
  }

  return {
    setSubtab: (s) => setSubTab(s),
    applyLearningAction: (action = {}) => {
      if (action.subtab) setSubTab(action.subtab);
      if (action.plotMode === 'precision') container.querySelector('#ver-plot-mode-precision')?.click();
      else if (action.plotMode === 'bench' || action.plotMode === 'bench-error') container.querySelector('#ver-plot-mode-bench')?.click();
      else if (action.plotMode === 'status') container.querySelector('#ver-plot-mode-status')?.click();
      if (typeof action.numExp === 'number') {
        const inp = container.querySelector('#ver-num-exp');
        if (inp) {
          inp.value = String(action.numExp);
          inp.dispatchEvent(new Event('input'));
        }
      }
    },
    getLearningState: () => ({
      subtab: activeSub,
      plotMode,
    }),
    getExplainContext: () => {
      const ins = buildVerInsightPayload();
      if (!ins) {
        return {
          workspaceId: 'verify',
          mode: activeSub,
          provenance: 'GENERAL_CONCEPT',
          revision: explainRev,
          timestampMs: Date.now(),
          missingReason:
            activeSub === 'eq' || activeSub === 'system'
              ? 'This subtab runs on-demand checks or backup/Gazetteer tools; open Cross-Menu Audit, Benchmarks, or Numerical Precision for live diagnostics.'
              : 'Run the live verification audit or switch to Numerical Precision to generate an active diagnostic result.',
          insight: null,
        };
      }
      return {
        workspaceId: 'verify',
        mode: plotMode === 'precision' && lastNumResult?.point ? 'precision' : activeSub === 'benchmarks' || plotMode === 'bench-error' ? 'benchmarks' : 'crossmenu',
        revision: explainRev,
        timestampMs: Date.now(),
        insight: ins,
        inputsUsed:
          plotMode === 'precision' && lastNumResult?.point
            ? `Identity=${lastNumResult.point.formula} · x=10^${activeExp}`
            : activeSub === 'benchmarks' || plotMode === 'bench-error'
              ? `Benchmark filter=${lastBenchReport?.total ?? 0} checks`
              : 'Live 7-workspace bus snapshot audit',
        formattedValue: ins.summary,
        unit: plotMode === 'precision' ? 'digits retained' : activeSub === 'benchmarks' ? 'relErr vs tol' : 'status counts',
        sourceRef: 'RelativMap core/benchmarks.js & core/verify/',
        chartAxes: ['Horizontal: Exponent x = 10^(−k) or Benchmark ID', 'Vertical: Retained IEEE-754 decimal digits (0..16) or Log₁₀ Relative Error'],
        chartLegend: ['Teal = Cancellation-safe math / PASS bar', 'Red = Catastrophic Float64 loss', 'Gold tick = Allowed tolerance'],
        chartHowToRead: 'All benchmark error bars must lie left of their gold tolerance marker; Android WebView runtime stays UNVERIFIED offline.',
        nextExperimentTip: 'Switch between Audit Bars, Float64 Precision, and Benchmark Residuals to inspect each diagnostic layer.',
      };
    },
    onShow() {
      ensureHeavyInitialized();
      renderBenchmarks();
      renderChallenges();
      renderCities();
      renderFormulas();
      renderConstants();
      renderDiagnostics();
      renderCrossMenuAudit(false);
      renderNumericalLab();
      renderHistory();
      const pending = engine.bus.getSnapshot().verifyIntent;
      if (pending) applyHandoffIntent(pending);
      syncCanvas();
      syncVerAdaptive();
    },
    onHide() {},
    destroy() {
      isDestroyed = true;
      verScheduler.cancel();
      if (idleBootTimer !== null) {
        clearTimeout(idleBootTimer);
        idleBootTimer = null;
      }
      unsubBus?.();
      unsubVerLayers?.();
      adaptive?.destroy?.();
      canvasRenderer?.destroy?.();
    },
  };
}
