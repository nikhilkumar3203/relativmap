/**
 * Workspace 2: Velocity (Special Relativity & Optical Lab — RelativMap 6.0).
 * Organized into 5 matte sub-tabs matching Gravity 6.0 conventions:
 *  - motion:     Ruler-Frame (MEASUREMENT) + Terrell-Penrose (OPTICAL), Frame Symmetry, Velocity Addition track
 *  - lightclock: Dual-frame synchronized Light Clock laboratory (zero idle rAF)
 *  - doppler:    Optical Doppler spectrum & Relativistic Aberration / Headlight Beaming
 *  - spacetime:  Minkowski Boost (x, ct), Causal Light-Cone (s^2), and Andromeda Paradox
 *  - collisions: 4-momentum live preview (Stage D adds full 1+1D elastic/inelastic collider)
 */

import { createVelocityRenderer } from '../render/velocity-canvas.js';
import { createTerrellRenderer } from '../render/terrell-canvas.js';
import { createAndromedaRenderer } from '../render/andromeda-canvas.js';
import { createBoostRenderer } from '../render/boost-canvas.js';
import { createLightClockRenderer } from '../render/light-clock-canvas.js';
import { createDopplerRenderer } from '../render/doppler-canvas.js';
import { createCollisionRenderer } from '../render/collision-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { buildVelocityCardSpec } from './velocity-export.js';
import {
  normalizeVelocityHandoff,
  resolveLegacyVelocityPatch,
} from '../core/velocity-handoff.js';
import { nextGravityIntentSeq } from '../core/gravity-handoff.js';
import { buildTransitIntentFromVelocity } from '../core/transit-handoff.js';
import { buildVerifyIntentFromWorkspace } from '../core/verify-handoff.js';
import { buildAtlasIntentFromVelocity } from '../core/atlas-handoff.js';
import { mountAdaptiveWorkspace } from './adaptive-workspace.js';
import { createWorkspaceChallengeEngine } from '../core/sandbox-challenges.js';
import {
  VIEWPORT_MODES,
  createLayerManager,
  createExperimentStateManager,
  createParameterScheduler,
} from '../core/interaction-engine.js';

const MAX_ETA = 15; // cosh(15) ~ 1.63e6

export function mountVelocityView(container, { engine, inspector, toast, exportDialog }) {
  const isRealBrowser = typeof window !== 'undefined' && typeof window.innerWidth === 'number';

  container.innerHTML = `
    <div id="vel-scenario-banner" class="scenario-banner" style="display:none;margin-bottom:8px;">
      <strong id="vel-banner-title"></strong>
      <span id="vel-banner-body"></span>
      <button type="button" class="pill-btn vel-banner-close" id="vel-banner-dismiss" aria-label="Dismiss scenario notice">Dismiss</button>
    </div>

    <div class="subtab-row wrap-5" role="tablist" aria-label="Velocity Lab modules">
      <button type="button" class="subtab-btn active" role="tab" aria-selected="true" data-vsub="motion">Motion</button>
      <button type="button" class="subtab-btn" role="tab" aria-selected="false" data-vsub="lightclock">Light Clock</button>
      <button type="button" class="subtab-btn" role="tab" aria-selected="false" data-vsub="doppler">Doppler</button>
      <button type="button" class="subtab-btn" role="tab" aria-selected="false" data-vsub="spacetime">Spacetime</button>
      <button type="button" class="subtab-btn" role="tab" aria-selected="false" data-vsub="collisions">Collisions</button>
    </div>

    <div id="vel-viewport-stage-wrap" class="list-stack" style="gap:4px;">
      <div class="canvas-stage velocity-stage pan-y-stage" id="vel-meas-stage">
        <canvas id="velocity-canvas" aria-label="Ruler-frame Lorentz contraction and gamma curve"></canvas>
      </div>
      <div class="canvas-stage velocity-stage" id="vel-opt-stage" style="display:none;">
        <canvas id="terrell-canvas" aria-label="Terrell-Penrose optical appearance vs Lorentz contraction"></canvas>
      </div>
      <div class="canvas-stage lightclock-stage pan-y-stage" id="vel-lc-stage" style="display:none;">
        <canvas id="light-clock-canvas" aria-label="Dual-frame relativistic light clock demonstration"></canvas>
      </div>
      <div class="canvas-stage doppler-stage pan-y-stage" id="vel-doppler-stage" style="display:none;">
        <canvas id="doppler-canvas" aria-label="Continuous EM Doppler spectrum and polar headlight aberration cone"></canvas>
      </div>
      <div class="canvas-stage velocity-stage pan-y-stage" id="vel-boost-stage" style="display:none;">
        <canvas id="boost-canvas" aria-label="Interactive Minkowski Lorentz boost axes and light cone"></canvas>
      </div>
      <div class="canvas-stage velocity-stage pan-y-stage" id="vel-andromeda-stage" style="display:none;">
        <canvas id="andromeda-canvas" aria-label="Andromeda Paradox simultaneity slice across cosmic distances"></canvas>
      </div>
      <div class="canvas-stage collision-stage pan-y-stage" id="vel-col-stage" style="display:none;">
        <canvas id="collision-canvas" aria-label="1+1D relativistic two-body collision track and conservation bars"></canvas>
      </div>
    </div>

    <div id="vel-controls-stack" class="list-stack">
      <ul class="guide-points">
        <li><strong>Explore Special Relativity in 5 labs:</strong> <em>Motion</em> (contraction vs Terrell camera view), <em>Light Clock</em> (why moving clocks slow), <em>Doppler</em> (spectrum &amp; beaming), <em>Spacetime</em> (boosts &amp; Andromeda), and <em>Collisions</em> (4-momentum preview).</li>
        <li><strong>Vertical scrolling stays unlocked (<span class="mono">pan-y</span>)</strong> over all charts on Android. Tap any accuracy badge to inspect exact equations and limits.</li>
      </ul>

      <div class="list-stack">
        <!-- SUB-TAB: MOTION (Ruler-Frame + Terrell-Penrose together) -->
        <div id="v-panel-motion" class="list-stack">
          <ul class="guide-points">
            <li><strong>Two different phenomena:</strong> <em>Ruler-Frame (MEASUREMENT)</em> is equal-time coordinate length (<span class="mono">L0/&gamma;</span>) measured by synchronized rulers; <em>Camera View (OPTICAL)</em> is what a pinhole lens photographs (Terrell&ndash;Penrose rotation + light-delay color shift, NOT squashing).</li>
          </ul>
          <div class="pill-row" role="group" aria-label="Velocity representation mode">
            <button type="button" class="pill-btn active active-sr" id="vel-mode-meas">Ruler-Frame (MEASUREMENT)</button>
            <button type="button" class="pill-btn" id="vel-mode-opt">Camera View (OPTICAL / Terrell–Penrose)</button>
          </div>
          <div id="vel-frame-row" class="pill-row" role="group" aria-label="Ruler frame symmetry perspective">
            <button type="button" class="pill-btn active active-exact" id="vel-frame-lab">Lab Watches Ship</button>
            <button type="button" class="pill-btn" id="vel-frame-ship">Ship Watches Lab (Symmetry)</button>
          </div>
          <div id="vel-shape-row" class="pill-row" style="display:none;" role="group" aria-label="Terrell-Penrose test shape">
            <button type="button" class="pill-btn active active-exact" id="vel-shape-cube">Wireframe Cube</button>
            <button type="button" class="pill-btn" id="vel-shape-sphere">Wireframe Sphere</button>
            <button type="button" class="pill-btn" id="vel-shape-grid">City Corridor Grid</button>
            <button type="button" class="pill-btn" id="vel-terrell-overlay">Overlay Compare</button>
          </div>
        </div>

        <!-- SUB-TAB: LIGHT CLOCK -->
        <div id="v-panel-lightclock" class="list-stack" style="display:none;">
          <ul class="guide-points">
            <li><strong>Why moving clocks run slower:</strong> press <strong>Start Clock</strong> to bounce photons between mirrors spaced by <span class="mono">L</span>. Because light speed <span class="mono">c</span> is invariant, the diagonal path is longer by <span class="mono">&gamma;</span>, so coordinate ticks take <span class="mono">&Delta;t = &gamma;&Delta;&tau;<sub>0</sub></span>.</li>
            <li><strong>Playback is visually slowed</strong> (<span class="mono">EDUCATIONAL_VISUAL</span>) so you can watch individual bounces; numeric values are exact SI.</li>
          </ul>
          <div class="clock-controls">
            <button type="button" class="btn btn-primary" id="vel-lc-play">&#9654; Start Clock</button>
            <button type="button" class="btn" id="vel-lc-step">Step +1 Tick</button>
            <button type="button" class="btn" id="vel-lc-reset">Reset</button>
            <button type="button" class="pill-btn active active-exact" id="vel-lc-persp-lab">Lab Watches Ship</button>
            <button type="button" class="pill-btn" id="vel-lc-persp-ship">Ship Watches Lab</button>
          </div>
          <div class="pill-row" role="group" aria-label="Light clock mirror spacing">
            <button type="button" class="pill-btn active active-exact" data-lch="1">1 m Mirror</button>
            <button type="button" class="pill-btn" data-lch="100">100 m Tower</button>
            <button type="button" class="pill-btn" data-lch="299792458">1 Light-Sec</button>
          </div>
          <div class="metric-grid" id="vel-lc-metrics"></div>
        </div>

        <!-- SUB-TAB: DOPPLER & ABERRATION -->
        <div id="v-panel-doppler" class="list-stack" style="display:none;">
          <ul class="guide-points">
            <li><strong>Critical 90&deg; distinction:</strong> light emitted at <span class="mono">&theta;<sub>emit</sub>=90&deg;</span> in the <em>source</em> frame arrives bent forward and <strong>blueshifted (&gamma;)</strong>; light observed at <span class="mono">&theta;<sub>obs</sub>=90&deg;</span> in the <em>observer</em> frame is <strong>transverse-redshifted (&gamma;&lambda;<sub>0</sub>)</strong>.</li>
            <li><strong>Drag the circular angle handle</strong> on the polar arc (or tap <strong>Lock Canvas Drag</strong>) to sweep <span class="mono">0&deg;&ndash;180&deg;</span> while watching the continuous spectrum strip and <span class="mono">1/&gamma;</span> headlight cone.</li>
          </ul>
          <div class="drag-lock-row">
            <button type="button" class="pill-btn" id="vel-dop-lock">Lock Canvas Drag</button>
          </div>
        </div>

        <!-- SUB-TAB: SPACETIME (Minkowski Boost + Andromeda Paradox) -->
        <div id="v-panel-spacetime" class="list-stack" style="display:none;">
          <ul class="guide-points">
            <li><strong>Minkowski Boost (x, ct):</strong> drag <strong>Event A</strong> directly on the diagram (or toggle <strong>Lock Canvas Drag</strong>) — projection lines hit the true <em>primed</em> <span class="mono">ct&prime;</span> and <span class="mono">x&prime;</span> axes. Flip boost direction (<span class="mono">&plusmn;&beta;</span>), switch to <strong>S&prime; Upright</strong>, or pin up to 3 events!</li>
            <li><strong>Andromeda Paradox:</strong> stroll at <span class="mono">&plusmn;1.4 m/s</span> and watch your tilted &ldquo;Now&rdquo; plane jump by <strong>&plusmn;4.33 days</strong> across 2.537 Mly.</li>
          </ul>
          <div class="pill-row" role="group" aria-label="Spacetime diagram mode">
            <button type="button" class="pill-btn active active-sr" id="vel-mode-boost">Minkowski Boost (x, ct)</button>
            <button type="button" class="pill-btn" id="vel-mode-andromeda">Andromeda Paradox (Simultaneity)</button>
          </div>
          <div id="vel-boost-toolbar" class="drag-lock-row">
            <button type="button" class="pill-btn" id="vel-boost-lock">Lock Canvas Drag</button>
            <button type="button" class="pill-btn active active-exact" id="vel-boost-dir-pos">+β Right</button>
            <button type="button" class="pill-btn" id="vel-boost-dir-neg">&minus;β Left</button>
            <button type="button" class="pill-btn active active-sr" id="vel-boost-view-lab">Lab Upright</button>
            <button type="button" class="pill-btn" id="vel-boost-view-mov">S&prime; Upright</button>
            <button type="button" class="pill-btn" id="vel-boost-pin">Pin Event</button>
            <button type="button" class="pill-btn" id="vel-boost-clear">Clear Pins</button>
          </div>
          <div id="vel-pin-summary" class="vel-note-banner" style="display:none;"></div>
        </div>

        <!-- SUB-TAB: COLLISIONS (1+1D Elastic & Inelastic 2-Body Collider) -->
        <div id="v-panel-collisions" class="list-stack" style="display:none;">
          <ul class="guide-points">
            <li><strong>Watch kinetic energy become rest mass:</strong> pick <strong>Sticky Mass Creation</strong> and press <strong>Play</strong> — the merged body weighs <span class="mono">3.333 kg</span> (up from <span class="mono">2.000 kg</span>!) because trapped kinetic energy adds real invariant mass <span class="mono">&Delta;M = Q/c&sup2;</span>.</li>
            <li><strong>Switch Lab &harr; COM Frame:</strong> individual speeds change, yet total <span class="mono">E</span>, <span class="mono">p</span>, and invariant <span class="mono">M<sub>inv</sub></span> stay strictly conserved (<span class="mono">p<sub>COM</sub> = 0</span>).</li>
          </ul>
          <div class="clock-controls">
            <button type="button" class="btn btn-primary" id="vel-col-play">&#9654; Play</button>
            <button type="button" class="btn" id="vel-col-replay">Replay</button>
            <button type="button" class="btn" id="vel-col-reset">Reset</button>
            <button type="button" class="pill-btn active active-exact" id="vel-col-frame-lab">Lab Frame</button>
            <button type="button" class="pill-btn" id="vel-col-frame-com">COM Frame (p=0)</button>
          </div>
          <div class="slider-row">
            <span class="mono" style="font-size:10.5px;min-width:44px;">Timeline</span>
            <input id="vel-col-scrub" type="range" min="0" max="100" step="1" value="0" aria-label="Collision timeline scrubber" />
            <span id="vel-col-scrub-lbl" class="mono" style="font-size:10.5px;min-width:34px;text-align:right;">0%</span>
          </div>
          <div class="pill-row" role="group" aria-label="Collision elasticity mode">
            <button type="button" class="pill-btn active active-gr" id="vel-col-inelastic">Inelastic Stick (e=0)</button>
            <button type="button" class="pill-btn" id="vel-col-elastic">Elastic Bounce (e=1)</button>
          </div>
          <div class="pill-row" role="group" aria-label="Collision scenario presets">
            <button type="button" class="pill-btn" data-cpre="headon-elastic">Equal Elastic (±0.8c)</button>
            <button type="button" class="pill-btn active active-exact" data-cpre="sticky-mass">Sticky Mass (±0.8c)</button>
            <button type="button" class="pill-btn" data-cpre="fixed-target">Fixed Target (+0.9c)</button>
            <button type="button" class="pill-btn" data-cpre="asymmetric">Heavy vs Light</button>
          </div>
          <div class="field-grid">
            <div class="field">
              <label for="vel-col-ma">Mass A: <span id="vel-col-ma-lbl" class="mono">1 kg</span></label>
              <input id="vel-col-ma" type="range" min="1" max="20" step="1" value="1" />
            </div>
            <div class="field">
              <label for="vel-col-ua">Speed u_A: <span id="vel-col-ua-lbl" class="mono">+0.800c</span></label>
              <input id="vel-col-ua" type="range" min="-990" max="990" step="10" value="800" />
            </div>
            <div class="field">
              <label for="vel-col-mb">Mass B: <span id="vel-col-mb-lbl" class="mono">1 kg</span></label>
              <input id="vel-col-mb" type="range" min="1" max="20" step="1" value="1" />
            </div>
            <div class="field">
              <label for="vel-col-ub">Speed v_B: <span id="vel-col-ub-lbl" class="mono">&minus;0.800c</span></label>
              <input id="vel-col-ub" type="range" min="-990" max="990" step="10" value="-800" />
            </div>
          </div>
          <div class="metric-grid" id="vel-col-preview"></div>
        </div>

        <div class="callout" id="vel-mode-callout">
          <strong>MEASUREMENT Mode:</strong> Equal-time coordinate ruler contraction (<span class="mono">L0 / gamma</span>) measured by synchronized clocks. Switch to <strong>Camera View</strong> to see what a pinhole lens actually photographs.
        </div>
      </div>

      <!-- RIGHT / CONTROLS COLUMN -->
      <div class="list-stack">
        <div class="card" id="vel-rapidity-card">
          <div class="card-header">
            <h2 class="card-title">Rapidity Control (&eta; = artanh &beta;)</h2>
            <span id="vel-speed-readout" class="mono" style="color:var(--color-exact);font-weight:700;">0.000000c</span>
          </div>
          <ul class="guide-points">
            <li><strong>Why rapidity?</strong> One slider works smoothly from walking speed (<span class="mono">1.4 m/s</span>) up to <span class="mono">&gamma; &gt; 10<sup>6</sup></span>; use <strong>&minus; / +</strong> for fine steps.</li>
            <li><strong>Baseline &amp; Mass:</strong> pick your Atlas corridor or test stick (<span class="mono">L0</span>), plus object mass for real kinetic-energy and 4-momentum checks.</li>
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
          <div class="btn-row" style="margin-top:8px;">
            <button type="button" class="btn btn-sm" id="vel-send-gravity-muon">Drop 100 Muons in Gravity Lab &rarr;</button>
          </div>
        </div>

        <div class="card" id="vel-andromeda-card" style="display:none;">
          <div class="card-header">
            <h2 class="card-title">Walking Speed vs Andromeda (2.537 Mly)</h2>
            <span id="vel-walk-readout" class="mono" style="color:var(--color-exact);font-weight:700;">+1.4 m/s</span>
          </div>
          <ul class="guide-points">
            <li><strong>Positive (+ m/s)</strong> = walking <em>toward</em> Andromeda; <strong>Negative (&minus; m/s)</strong> = walking <em>away</em>. Huge distance <span class="mono">D</span> magnifies tiny <span class="mono">v&middot;D/c&sup2;</span> into days while &gamma; stays ~<span class="mono">1</span>!</li>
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
            <li><strong>Tap any badge</strong> to inspect assumptions and citations.</li>
            <li><strong>Preview in Transit / Export Card:</strong> send active speed to Twin Lab, or export a context-aware 1080&times;1920 PNG card.</li>
          </ul>
          <div class="metric-grid" id="vel-metrics"></div>
          <div class="btn-row" style="margin-top:10px;">
            <button type="button" class="btn" id="vel-send-transit">&rarr; Preview in Transit</button>
            <button type="button" class="btn" id="vel-send-atlas">&rarr; Earth Baseline (Atlas)</button>
            <button type="button" class="btn" id="vel-send-verify">&rarr; Audit in Verify</button>
            <button type="button" class="btn btn-primary" id="vel-export-card">Export 1080×1920 Card</button>
          </div>
        </div>

        <!-- MOTION-GROUP CARD: Velocity Addition 1D + Visual Track -->
        <div class="card" id="vel-add-card">
          <div class="card-header">
            <h2 class="card-title">Relativistic Velocity Addition (1D)</h2>
            <span id="vel-add-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Why velocities never pass c:</strong> launch probe <span class="mono">v</span> inside ship <span class="mono">u</span> — Einstein&rsquo;s <span class="mono">(u+v)/(1+uv/c&sup2;)</span> stays pinned strictly inside <span class="mono">(&minus;c, +c)</span> even when dashed Galilean <span class="mono">u+v</span> breaks the barrier!</li>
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
          <div class="vel-vadd-track" id="vel-vadd-track" aria-label="1D velocity composition bars between -c and +c">
            <div class="vel-vadd-row"><span>Ship u</span><div class="vel-vadd-rail"><div id="vel-bar-u" class="vel-vadd-bar" style="background:var(--color-sr);"></div></div><span id="vel-bar-u-val" class="mono">+0.80c</span></div>
            <div class="vel-vadd-row"><span>Probe v</span><div class="vel-vadd-rail"><div id="vel-bar-v" class="vel-vadd-bar" style="background:#94A3B8;"></div></div><span id="vel-bar-v-val" class="mono">+0.80c</span></div>
            <div class="vel-vadd-row"><span>Galilean</span><div class="vel-vadd-rail"><div id="vel-bar-g" class="vel-vadd-bar warn-dashed"></div></div><span id="vel-bar-g-val" class="mono">+1.60c</span></div>
            <div class="vel-vadd-row"><span>Einstein w</span><div class="vel-vadd-rail"><div id="vel-bar-w" class="vel-vadd-bar" style="background:var(--color-exact);"></div></div><span id="vel-bar-w-val" class="mono">+0.976c</span></div>
            <div class="vel-vadd-rail-lbl mono"><span>&minus;c</span><span>0</span><span>+c (barrier)</span></div>
          </div>
          <div class="metric-grid" id="vel-add-metrics" style="margin-top:10px;"></div>
        </div>

        <!-- DOPPLER-GROUP CARD: Optical Doppler Spectrum -->
        <div class="card" id="vel-spec-card" style="display:none;">
          <div class="card-header">
            <h2 class="card-title">Relativistic Optical Doppler Spectrum</h2>
            <span id="vel-spec-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Color shift vs active speed (&eta;):</strong> light shifts shorter when <strong>approaching</strong> (<span class="mono">e<sup>&minus;&eta;</sup></span>), longer when <strong>receding</strong> (<span class="mono">e<sup>+&eta;</sup></span>), and redshifts at <strong>observed 90&deg;</strong> (<span class="mono">&gamma;&middot;&lambda;<sub>0</sub></span>) solely from time dilation.</li>
          </ul>
          <div class="pill-row" id="vel-spec-pills">
            <button type="button" class="pill-btn active active-exact" data-nm="532">532 nm Laser</button>
            <button type="button" class="pill-btn" data-nm="589">589 nm Sodium</button>
            <button type="button" class="pill-btn" data-nm="656.3">656 nm H-&alpha;</button>
            <button type="button" class="pill-btn" data-nm="121.6">122 nm Lyman UV</button>
          </div>
          <div id="vel-spec-swatches" class="metric-grid" style="margin-top:10px;"></div>
        </div>

        <!-- SPACETIME-GROUP CARD: Causal Light-Cone & Interval -->
        <div class="card" id="vel-causal-card" style="display:none;">
          <div class="card-header">
            <h2 class="card-title">Causal Light-Cone &amp; Interval (s&sup2;)</h2>
            <span id="vel-causal-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Test whether two events can cause each other:</strong> drag Event Time Gap (<span class="mono">&Delta;t</span> ms) and Distance (<span class="mono">&Delta;x</span> km) to switch between <strong>TIMELIKE</strong> and <strong>SPACELIKE</strong> (time order flips above threshold <span class="mono">&beta;</span>).</li>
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

        <!-- DOPPLER-GROUP CARD: Aberration & Headlight Beaming -->
        <div class="card" id="vel-beam-card" style="display:none;">
          <div class="card-header">
            <h2 class="card-title">Relativistic Aberration &amp; Headlight Beaming</h2>
            <span id="vel-beam-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Why fast stars &amp; jets pile forward:</strong> drag Emission Angle (<span class="mono">&theta;<sub>emit</sub></span> in source frame; <span class="mono">0&deg;</span> ahead, <span class="mono">90&deg;</span> sideways) to inspect observed angle <span class="mono">&theta;&prime;</span>, cone <span class="mono">1/&gamma;</span>, and bolometric beaming (<span class="mono">&delta;<sup>4</sup></span>).</li>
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

  // Refs & layout handles
  const subtabsRow = container.querySelector('.subtab-row');
  const viewportWrap = container.querySelector('#vel-viewport-stage-wrap');
  const controlsStack = container.querySelector('#vel-controls-stack');
  const subtabBtns = Array.from(container.querySelectorAll('[data-vsub]'));
  const lcStage = container.querySelector('#vel-lc-stage');
  const colStage = container.querySelector('#vel-col-stage');
  const subPanels = {
    motion: container.querySelector('#v-panel-motion'),
    lightclock: container.querySelector('#v-panel-lightclock'),
    doppler: container.querySelector('#v-panel-doppler'),
    spacetime: container.querySelector('#v-panel-spacetime'),
    collisions: container.querySelector('#v-panel-collisions'),
  };
  const bannerEl = container.querySelector('#vel-scenario-banner');
  const bannerTitle = container.querySelector('#vel-banner-title');
  const bannerBody = container.querySelector('#vel-banner-body');
  const bannerDismiss = container.querySelector('#vel-banner-dismiss');

  const canvas = container.querySelector('#velocity-canvas');
  const terrellCanvas = container.querySelector('#terrell-canvas');
  const andromedaCanvas = container.querySelector('#andromeda-canvas');
  const boostCanvas = container.querySelector('#boost-canvas');
  const lcCanvas = container.querySelector('#light-clock-canvas');
  const dopplerCanvas = container.querySelector('#doppler-canvas');
  const dopplerStage = container.querySelector('#vel-doppler-stage');
  const colCanvas = container.querySelector('#collision-canvas');
  const colPlayBtn = container.querySelector('#vel-col-play');
  const colReplayBtn = container.querySelector('#vel-col-replay');
  const colResetBtn = container.querySelector('#vel-col-reset');
  const colFrameLabBtn = container.querySelector('#vel-col-frame-lab');
  const colFrameComBtn = container.querySelector('#vel-col-frame-com');
  const colScrub = container.querySelector('#vel-col-scrub');
  const colScrubLbl = container.querySelector('#vel-col-scrub-lbl');
  const colInelasticBtn = container.querySelector('#vel-col-inelastic');
  const colElasticBtn = container.querySelector('#vel-col-elastic');
  const colMaSlider = container.querySelector('#vel-col-ma');
  const colUaSlider = container.querySelector('#vel-col-ua');
  const colMbSlider = container.querySelector('#vel-col-mb');
  const colUbSlider = container.querySelector('#vel-col-ub');
  const colMaLbl = container.querySelector('#vel-col-ma-lbl');
  const colUaLbl = container.querySelector('#vel-col-ua-lbl');
  const colMbLbl = container.querySelector('#vel-col-mb-lbl');
  const colUbLbl = container.querySelector('#vel-col-ub-lbl');
  const dopLockBtn = container.querySelector('#vel-dop-lock');
  const boostToolbar = container.querySelector('#vel-boost-toolbar');
  const boostLockBtn = container.querySelector('#vel-boost-lock');
  const boostDirPosBtn = container.querySelector('#vel-boost-dir-pos');
  const boostDirNegBtn = container.querySelector('#vel-boost-dir-neg');
  const boostViewLabBtn = container.querySelector('#vel-boost-view-lab');
  const boostViewMovBtn = container.querySelector('#vel-boost-view-mov');
  const boostPinBtn = container.querySelector('#vel-boost-pin');
  const boostClearBtn = container.querySelector('#vel-boost-clear');
  const pinSummaryEl = container.querySelector('#vel-pin-summary');

  const measStage = container.querySelector('#vel-meas-stage');
  const optStage = container.querySelector('#vel-opt-stage');
  const andromedaStage = container.querySelector('#vel-andromeda-stage');
  const boostStage = container.querySelector('#vel-boost-stage');
  const rapidityCard = container.querySelector('#vel-rapidity-card');
  const andromedaCard = container.querySelector('#vel-andromeda-card');
  const addCard = container.querySelector('#vel-add-card');
  const specCard = container.querySelector('#vel-spec-card');
  const causalCard = container.querySelector('#vel-causal-card');
  const beamCard = container.querySelector('#vel-beam-card');

  const frameRow = container.querySelector('#vel-frame-row');
  const frameLabBtn = container.querySelector('#vel-frame-lab');
  const frameShipBtn = container.querySelector('#vel-frame-ship');
  const shapeRow = container.querySelector('#vel-shape-row');
  const overlayBtn = container.querySelector('#vel-terrell-overlay');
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
  const colPreviewEl = container.querySelector('#vel-col-preview');

  const lcPlayBtn = container.querySelector('#vel-lc-play');
  const lcStepBtn = container.querySelector('#vel-lc-step');
  const lcResetBtn = container.querySelector('#vel-lc-reset');
  const lcPerspLabBtn = container.querySelector('#vel-lc-persp-lab');
  const lcPerspShipBtn = container.querySelector('#vel-lc-persp-ship');
  const lcMetricsEl = container.querySelector('#vel-lc-metrics');

  const addUSlider = container.querySelector('#vel-add-u');
  const addVSlider = container.querySelector('#vel-add-v');
  const addULbl = container.querySelector('#vel-add-u-lbl');
  const addVLbl = container.querySelector('#vel-add-v-lbl');
  const addMetricsEl = container.querySelector('#vel-add-metrics');
  const addBadgeEl = container.querySelector('#vel-add-badge');
  const barU = container.querySelector('#vel-bar-u');
  const barV = container.querySelector('#vel-bar-v');
  const barG = container.querySelector('#vel-bar-g');
  const barW = container.querySelector('#vel-bar-w');
  const barUVal = container.querySelector('#vel-bar-u-val');
  const barVVal = container.querySelector('#vel-bar-v-val');
  const barGVal = container.querySelector('#vel-bar-g-val');
  const barWVal = container.querySelector('#vel-bar-w-val');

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
  const sendTransitBtn = container.querySelector('#vel-send-transit');
  const sendAtlasBtn = container.querySelector('#vel-send-atlas');
  const sendGravMuonBtn = container.querySelector('#vel-send-gravity-muon');

  // Local state
  let activeSubTab = 'motion';
  let spacetimeMode = 'boost'; // 'boost' | 'andromeda'
  let framePerspective = 'lab'; // 'lab' | 'ship'
  let terrellShape = 'cube';
  let terrellOverlay = false;
  let walkSpeed_ms = 1.4;
  let addU = 0.8;
  let addV = 0.8;
  let restWavelength_nm = 532;
  let causalDt_ms = 45.0;
  let causalDx_km = 10000;
  let beamAngleDeg = 90;
  let lcHeight_m = 1;
  let lcPerspective = 'lab-watches-ship';
  let dopDragLocked = false;
  let boostDragLocked = false;
  let boostSign = 1; // +1 or -1 (keeps bus.rapidity >= 0 for Transit compatibility)
  let boostViewFrame = 'lab'; // 'lab' | 'moving'
  let pinnedEvents = []; // max 2 extra pins (B, C) alongside active Event A
  let colMa = 1;
  let colMb = 1;
  let colUa = 0.8;
  let colUb = -0.8;
  let colElasticity = 0; // 0 = inelastic stick, 1 = elastic bounce
  let colFrame = 'lab'; // 'lab' | 'com'
  let colActivePreset = 'sticky-mass';
  let lastCollisionInfo = null;
  let lastVelExplain = null;
  let explainRev = 0;
  let lastIntentSeq = 0;
  let lastCausalInfo = null;
  let lastAndromedaDays = 0;
  let lastSgrHr = 0;
  let lastLightClockInfo = null;
  let destroyed = false;
  let syncingLayers = false;

  const layerManager = createLayerManager([
    {
      id: 'ruler-frame',
      label: 'Ruler-Frame Length (MEASUREMENT)',
      description: 'Equal-time coordinate contraction L = L0/γ measured by synchronized lab clocks.',
      dataSource: 'Lorentz Transformation (Exact SR)',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'motion-rep',
      defaultActive: true,
    },
    {
      id: 'terrell-optical',
      label: 'Camera View: Terrell–Penrose (OPTICAL)',
      description: 'Pinhole snapshot rotation & Doppler shading from differential photon flight delay.',
      dataSource: 'Terrell (1959) / Penrose (1959)',
      tier: 'EDUCATIONAL_VISUAL',
      exclusiveGroup: 'motion-rep',
      defaultActive: false,
    },
    {
      id: 'terrell-overlay',
      label: 'Ruler vs Photon Overlay Ghost',
      description: 'Superimposes equal-time contracted silhouette beside optical Terrell rotation.',
      dataSource: 'MEASUREMENT vs OPTICAL Overlay',
      tier: 'EXACT_MODEL',
      defaultActive: false,
    },
    {
      id: 'boost-diagram',
      label: 'Minkowski Boost Axes (x′, ct′)',
      description: 'Invariant 45° light cone with scissored moving frame axes & pinned events.',
      dataSource: 'Minkowski (1908) 1+1D Geometry',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'st-diag',
      defaultActive: true,
    },
    {
      id: 'andromeda-now',
      label: 'Andromeda Paradox Now-Slice',
      description: 'Observer-dependent hyperplane of simultaneity t′=0 tilted across 2.537 Mly.',
      dataSource: 'Penrose (1989) Simultaneity Tilt',
      tier: 'EXACT_MODEL',
      exclusiveGroup: 'st-diag',
      defaultActive: false,
    },
  ]);

  function setVelLayerSafe(id, active) {
    syncingLayers = true;
    try {
      layerManager.setActive(id, active);
    } finally {
      syncingLayers = false;
    }
  }

  const experimentManager = createExperimentStateManager({
    workspace: 'velocity',
    presets: [
      {
        id: 'gamma-2',
        label: 'γ = 2.0 (0.866c) Ruler vs Terrell',
        description: 'Classic 50% equal-time coordinate contraction vs optical Terrell–Penrose sphere invariance.',
        tier: 'EXACT_MODEL',
        params: { sub: 'motion', mode: 'MEASUREMENT', eta: Math.atanh(0.86602540378), terrellOverlay: true },
      },
      {
        id: 'andromeda-walk',
        label: 'Andromeda Walk (±1.4 m/s)',
        description: 'Daily walking speed creates ±4.33 days of simultaneous "present" disagreement at 2.537 Mly.',
        tier: 'EXACT_MODEL',
        params: { sub: 'spacetime', spacetimeMode: 'andromeda', walkSpeed: 1.4 },
      },
      {
        id: 'transverse-doppler',
        label: '90° Doppler @ 0.800c',
        description: 'Separate source-frame θ_emit=90° blueshift from observer-frame θ_obs=90° redshift.',
        tier: 'EXACT_MODEL',
        params: { sub: 'doppler', eta: Math.atanh(0.8), beamAngle: 90 },
      },
      {
        id: 'sticky-mass',
        label: 'Sticky Mass Creation (±0.8c)',
        description: 'Total invariant mass M_inv grows from 2.000 kg to 3.333 kg as kinetic heat locks in.',
        tier: 'EXACT_MODEL',
        params: { sub: 'collisions', ma: 1, mb: 1, ua: 0.8, ub: -0.8, elasticity: 0, frame: 'lab' },
      },
    ],
  });

  function buildVelocityInsight(eta, gamma, beta) {
    if (activeSubTab === 'spacetime' && spacetimeMode === 'andromeda') {
      return {
        title: 'Andromeda Paradox · Simultaneity Plane',
        tier: 'EXACT_MODEL',
        equation: 'Δt′ = γ(t − vx/c²) ⇒ Δt_Andromeda = −(v·D)/c²',
        summary: `Walking at ${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s tilts the present hyperplane at 2.537 Mly by ${lastAndromedaDays >= 0 ? '+' : ''}${lastAndromedaDays.toFixed(3)} days.`,
        assumptions: 'Inertial flat Minkowski spacetime; zero physical faster-than-light signaling.',
        uncertainty: 'Instantaneous "Now" tilt reflects coordinate convention, NOT causal communication (signals remain limited to 2.537 Myr).',
        why: 'Why tiny v yields days of disagreement: Lorentz time shift scales as (v/c²) × D — even human walking speed multiplied across 2.5 million light-years spans days!',
        metrics: [
          { label: 'Walk Speed', value: walkSpeed_ms.toFixed(1), unit: 'm/s' },
          { label: 'Andromeda Shift', value: lastAndromedaDays.toFixed(3), unit: 'd' },
          { label: 'Opposite Gap', value: (Math.abs(lastAndromedaDays) * 2).toFixed(3), unit: 'd' },
        ],
      };
    }
    if (activeSubTab === 'spacetime') {
      const cInfo = lastCausalInfo || { classification: 'TIMELIKE', s2_m2: 0 };
      return {
        title: 'Minkowski Boost (x′, ct′)',
        tier: 'EXACT_MODEL',
        equation: 'x′ = γ(x − βct),  ct′ = γ(ct − βx),  Δs² = (cΔt)² − Δx² (invariant)',
        summary: `At β=${beta.toFixed(4)}c, Event A is ${cInfo.classification} (${boostViewFrame === 'moving' ? 'S′ upright' : 'Lab upright'}).`,
        assumptions: '1+1D inertial flat spacetime without gravitational curvature.',
        uncertainty: 'TIMELIKE intervals keep temporal order in every inertial frame; SPACELIKE separation order can reverse for β > cΔt/Δx.',
        why: 'Why both frames agree on light speed c: ct′ and x′ scissor symmetrically toward the 45° light cone so x/t = ±c remains unchanged.',
        metrics: [
          { label: 'Lorentz γ', value: gamma.toFixed(4), unit: '' },
          { label: 'Boost Speed', value: `${boostSign >= 0 ? '+' : '−'}${beta.toFixed(4)}`, unit: 'c' },
          { label: 'Causality', value: cInfo.classification, unit: '' },
        ],
      };
    }
    if (activeSubTab === 'doppler') {
      return {
        title: 'Relativistic Doppler & Beaming',
        tier: 'EXACT_MODEL',
        equation: 'λ_obs = λ₀ · γ(1 − β cos θ_emit)  |  cos θ_obs = (cos θ_emit + β)/(1 + β cos θ_emit)',
        summary: `Emission at ${Math.round(beamAngleDeg)}° with β=${beta.toFixed(3)}c compresses emitted radiation into a ~${(1 / gamma).toFixed(3)} rad forward beam.`,
        assumptions: 'Plane-wave monochromatic emitter in flat spacetime at rest wavelength λ₀.',
        uncertainty: 'Do not confuse source-frame θ_emit=90° (photon bent forward, blueshifted by γ) with observer-frame θ_obs=90° (transverse redshifted by γλ₀).',
        why: 'Why sideways emission arrives blueshifted in θ_emit=90° vs redshifted in θ_obs=90°: aberration changes which photon angle hits a perpendicular detector!',
        metrics: [
          { label: 'Emit Angle θ', value: Math.round(beamAngleDeg), unit: '°' },
          { label: 'Rest λ₀', value: restWavelength_nm, unit: 'nm' },
          { label: 'Lorentz γ', value: gamma.toFixed(3), unit: '' },
        ],
      };
    }
    if (activeSubTab === 'collisions' && lastCollisionInfo) {
      const r = lastCollisionInfo;
      return {
        title: `1+1D Collision (${r.elasticity === 0 ? 'Inelastic' : 'Elastic'} · ${colFrame.toUpperCase()})`,
        tier: 'EXACT_MODEL',
        equation: 'E² = (pc)² + (M_inv c²)²,  M_inv = √[(∑E/c²)² − (∑p/c)²]',
        summary: `Rest sum ${r.mRestSum_kg.toFixed(2)} kg → Invariant Mass ${r.mInv_kg.toFixed(4)} kg (ΔM = +${r.deltaMass_kg.toFixed(4)} kg).`,
        assumptions: 'Isolated 1+1D point-mass 4-momentum collision conserving ∑(E, p) identically.',
        uncertainty: 'Relativistic energy/momentum residuals checked numerically (<1e-14 relative error).',
        why: 'Why sticky collisions weigh more afterward: kinetic energy is converted to internal thermal/excitation energy in the merged body, contributing ΔM = Q/c² to its invariant mass!',
        metrics: [
          { label: 'Invariant Mass', value: r.mInv_kg.toFixed(4), unit: 'kg' },
          { label: 'Mass Created ΔM', value: r.deltaMass_kg.toFixed(4), unit: 'kg' },
          { label: 'COM Speed', value: r.betaCom.toFixed(4), unit: 'c' },
        ],
      };
    }
    if (activeSubTab === 'lightclock') {
      const dt_ns = gamma * (2 * lcHeight_m / engine.constants.c.value) * 1e9;
      return {
        title: `Synchronized Light Clock (${lcHeight_m} m)`,
        tier: 'EDUCATIONAL_VISUAL',
        equation: 'Δt = γ·Δτ₀ = γ·(2L/c)',
        summary: `Frame perspective ${lcPerspective === 'ship-watches-lab' ? 'Ship→Lab' : 'Lab→Ship'} measures period ×γ = ${gamma.toFixed(4)} (${dt_ns.toFixed(2)} ns).`,
        assumptions: 'Ideal specular photon cavity; playback speed scaled visually for photon visibility.',
        uncertainty: 'Canvas motion slowed intentionally (EDUCATIONAL_VISUAL); computed periods use exact SI c.',
        why: 'Why time dilation is geometry, not mechanical drag: in the lab frame the photon travels diagonally across the moving tube at fixed c, forcing longer round-trip duration.',
        metrics: [
          { label: 'Gamma γ', value: gamma.toFixed(4), unit: '' },
          { label: 'Mirror L', value: lcHeight_m, unit: 'm' },
          { label: 'Dilation', value: `${gamma.toFixed(3)}×`, unit: '' },
        ],
      };
    }
    const isOpt = engine.bus.getSnapshot().representationMode === 'OPTICAL';
    return {
      title: isOpt ? 'Camera View (OPTICAL / Terrell–Penrose)' : 'Ruler-Frame Contraction (MEASUREMENT)',
      tier: isOpt ? 'EDUCATIONAL_VISUAL' : 'EXACT_MODEL',
      equation: isOpt ? 'θ_obs′ = arccos[(cos θ − β)/(1 − β cos θ)]  (simultaneous photon arrival)' : 'L = L₀ / γ = L₀√(1 − β²),  γ = cosh(η)',
      summary: isOpt
        ? `Pinhole snapshot at β=${beta.toFixed(4)}c rotates ${terrellShape} geometrically while keeping sphere silhouettes round.`
        : `Simultaneous ruler measurement contracts length to ${(100 / gamma).toFixed(2)}% of L₀ (${framePerspective === 'ship' ? 'Ship→Lab' : 'Lab→Ship'}).`,
      assumptions: 'Uniform inertial velocity in flat spacetime; OPTICAL mode shows pinhole photon arrival delay.',
      uncertainty: 'Do NOT confuse MEASUREMENT coordinate contraction (equal-time slice) with OPTICAL camera photography (equal photon-arrival time showing rotated side faces).',
      why: isOpt
        ? 'Why fast spheres don’t look flat on camera: light from the further rear limb must leave earlier than front-edge light to enter the lens together, revealing the hidden side like a rotation!'
        : 'Why Lorentz contraction is symmetric: Lab rulers measure the moving ship shorter, and Ship rulers equally measure Lab milestones shorter — neither undergoes physical squashing force.',
      metrics: [
        { label: 'Speed β', value: beta.toFixed(5), unit: 'c' },
        { label: 'Lorentz γ', value: gamma.toFixed(4), unit: '' },
        { label: 'Length Ratio', value: (1 / gamma).toFixed(4), unit: 'L/L₀' },
      ],
    };
  }

  function syncVelocityAdaptive(eta, gamma, beta) {
    if (destroyed) return;
    const isAndromeda = activeSubTab === 'spacetime' && spacetimeMode === 'andromeda';
    if (isAndromeda) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">ANDROMEDA · ${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">Δt = ${lastAndromedaDays >= 0 ? '+' : ''}${lastAndromedaDays.toFixed(2)} d</span>`,
      );
    } else if (activeSubTab === 'collisions' && lastCollisionInfo) {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">COLLISION (${colFrame.toUpperCase()})</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">M_inv ${lastCollisionInfo.mInv_kg.toFixed(3)} kg</span>` +
        `<span class="overlay-chip" style="color:var(--color-gr);">ΔM +${lastCollisionInfo.deltaMass_kg.toFixed(3)} kg</span>`,
      );
    } else {
      adaptive.setSummaryHtml(
        `<span class="overlay-chip">β = ${beta.toFixed(4)}c</span>` +
        `<span class="overlay-chip" style="color:var(--color-sr);">γ = ${gamma >= 1e3 ? gamma.toExponential(2) : gamma.toFixed(3)}</span>` +
        `<span class="overlay-chip" style="color:var(--color-exact);">L/L₀ = ${(1 / gamma).toFixed(3)}</span>`,
      );
    }
    const ins = buildVelocityInsight(eta, gamma, beta);
    explainRev += 1;
    const velMode = isAndromeda ? 'andromeda' : activeSubTab;
    lastVelExplain =
      activeSubTab === 'collisions' && !lastCollisionInfo
        ? null
        : {
            workspaceId: 'velocity',
            mode: velMode,
            revision: explainRev,
            timestampMs: Date.now(),
            insight: ins,
            inputsUsed: isAndromeda
              ? `Walk v=${walkSpeed_ms.toFixed(1)} m/s · D=2.537 Mly`
              : activeSubTab === 'doppler'
                ? `β=${beta.toFixed(4)}c · θ_emit=${Math.round(beamAngleDeg)}° · λ₀=${restWavelength_nm} nm`
                : activeSubTab === 'lightclock'
                  ? `β=${beta.toFixed(4)}c · L=${lcHeight_m} m · ${lcPerspective}`
                  : activeSubTab === 'collisions' && lastCollisionInfo
                    ? `Frame=${colFrame.toUpperCase()} · e=${lastCollisionInfo.elasticity}`
                    : `η=${eta.toFixed(3)} · β=${beta.toFixed(5)}c · ${engine.bus.getSnapshot().representationMode || 'MEASUREMENT'}`,
            formattedValue: ins.summary,
            unit: isAndromeda ? 'days' : activeSubTab === 'doppler' ? 'nm / rad' : activeSubTab === 'collisions' ? 'kg / c' : 'γ / c',
            sourceRef: 'RelativMap core/physics/sr.js (exact hyperbolic kinematics)',
            chartAxes: isAndromeda
              ? ['Horizontal: Spatial distance x toward Andromeda (Mly)', 'Vertical: Coordinate time ct′ simultaneous slice tilt']
              : activeSubTab === 'spacetime'
                ? ['Horizontal: Position x', 'Vertical: Time ct (invariant 45° light cones)']
                : activeSubTab === 'doppler'
                  ? ['Polar angle θ (0° forward, 180° receding)', 'Spectrum strip λ_obs vs λ₀']
                  : activeSubTab === 'collisions'
                    ? ['Horizontal: 1D collider track x', 'Bars: E, p, Σmc², M_inv conservation']
                    : ['Horizontal: Velocity β / rapidity η', 'Vertical: Lorentz factor γ or 3D Terrell optical projection'],
            chartLegend: ['45° amber dashed = invariant light rays', 'Blue = Lab rest frame · Teal = moving frame'],
            chartHowToRead: isAndromeda
              ? 'Slide walking speed through ±1.4 m/s to watch the distant "now" plane flip across days.'
              : 'Remember Ruler-Frame contraction (MEASUREMENT) and Terrell–Penrose rotation (OPTICAL) describe different protocols.',
            nextExperimentTip: activeSubTab === 'motion'
              ? 'Switch between OPTICAL and MEASUREMENT at β > 0.8c, then orbit the 3D cube.'
              : 'Try another Velocity subtab (Light Clock, Doppler, Spacetime, or Collisions) to see invariant physics.',
          };
    adaptive.setInsight(ins);
  }

  const scheduler = createParameterScheduler({
    debounceMs: isRealBrowser ? 45 : 0,
    ...(isRealBrowser ? {} : { scheduleFrame: null, cancelFrame: null }),
    onVisualUpdate() {
      if (destroyed || typeof document === 'undefined') return;
      if (activeSubTab === 'spacetime' && spacetimeMode === 'andromeda') {
        walkReadout.textContent = `${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s`;
      } else if (activeSubTab === 'collisions') {
        colMaLbl.textContent = `${colMa} kg`;
        colMbLbl.textContent = `${colMb} kg`;
        colUaLbl.textContent = `${colUa >= 0 ? '+' : ''}${colUa.toFixed(3)}c`;
        colUbLbl.textContent = `${colUb >= 0 ? '+' : ''}${colUb.toFixed(3)}c`;
      } else if (activeSubTab === 'doppler') {
        beamAngleLbl.textContent = `${Math.round(beamAngleDeg)}°`;
      } else {
        const etaNow = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
        speedReadout.textContent = formatSpeedHonest(etaNow);
      }
    },
    onCompute(opts = {}) {
      if (destroyed || typeof document === 'undefined') return;
      const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
      if (opts.only === 'add') renderVelocityAddition();
      else if (opts.only === 'causal') syncBoostDiagram(eta, renderCausality(eta));
      else if (opts.only === 'beam') { renderSpectrum(eta); renderBeaming(eta); }
      else if (opts.only === 'collision') { renderCollision(); syncVelocityAdaptive(eta, Math.cosh(eta), Math.tanh(eta)); }
      else update();
    },
  });

  const adaptive = mountAdaptiveWorkspace(container, {
    workspace: 'velocity',
    title: 'Velocity Lab',
    challengeEngine: createWorkspaceChallengeEngine(engine, 'velocity'),
    viewportEl: viewportWrap,
    controlsEl: controlsStack,
    subtabsEl: subtabsRow,
    bannerEl: container.querySelector('#vel-scenario-banner'),
    defaultMode: VIEWPORT_MODES.NORMAL,
    layerManager,
    experimentManager,
    toolbarGuideText: '<strong>Velocity Viewport Tools:</strong> Toggle <em>Layers</em> (Ruler MEASUREMENT vs Terrell OPTICAL &amp; Minkowski vs Andromeda), open live <em>Insight</em> WHY/equations, capture <em>Compare A↔B</em>, or load <em>Presets</em>.',
    controlsGuideText: '<strong>Interactive Relativity Controls:</strong> Switch sub-tabs above and sweep rapidity, frame, or angles below while the diagram stays pinned.',
    onResetView() {
      lightClockRenderer.pause();
      collisionRenderer.pause();
      boostSign = 1;
      boostViewFrame = 'lab';
      framePerspective = 'lab';
      terrellOverlay = false;
      setVelLayerSafe('ruler-frame', true);
      setVelLayerSafe('terrell-overlay', false);
      engine.bus.publish({ rapidity: 0, representationMode: 'MEASUREMENT' });
      toast?.('Reset Velocity simulator');
    },
    onCaptureScenario() {
      const snap = engine.bus.getSnapshot();
      const eta = Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0));
      const gamma = Math.cosh(eta);
      const beta = Math.tanh(eta);
      if (activeSubTab === 'collisions' && lastCollisionInfo) {
        return {
          label: `Collision (${colMa}+${colMb}kg, ${colElasticity === 0 ? 'sticky' : 'elastic'})`,
          summary: `M_inv=${lastCollisionInfo.mInv_kg.toFixed(3)} kg`,
          params: { sub: 'collisions', ma: colMa, mb: colMb, ua: colUa, ub: colUb, elasticity: colElasticity, frame: colFrame },
          metrics: [
            { key: 'mInv', label: 'Invariant Mass M_inv', unit: 'kg', value: lastCollisionInfo.mInv_kg },
            { key: 'deltaM', label: 'Mass Created ΔM', unit: 'kg', value: lastCollisionInfo.deltaMass_kg },
            { key: 'betaCom', label: 'COM Boost β_COM', unit: 'c', value: lastCollisionInfo.betaCom },
          ],
        };
      }
      if (activeSubTab === 'spacetime' && spacetimeMode === 'andromeda') {
        return {
          label: `Andromeda (${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s)`,
          summary: `${lastAndromedaDays.toFixed(2)} d slice shift`,
          params: { sub: 'spacetime', spacetimeMode: 'andromeda', walkSpeed: walkSpeed_ms },
          metrics: [
            { key: 'andrDays', label: 'Andromeda Shift', unit: 'd', value: lastAndromedaDays },
            { key: 'walkSpeed', label: 'Walk Speed', unit: 'm/s', value: walkSpeed_ms },
          ],
        };
      }
      return {
        label: `Motion β=${beta.toFixed(3)}c (γ=${gamma.toFixed(2)})`,
        summary: `L/L0 = ${(1 / gamma).toFixed(4)} · ${snap.representationMode || 'MEASUREMENT'}`,
        params: { sub: activeSubTab, eta, mode: snap.representationMode || 'MEASUREMENT' },
        metrics: [
          { key: 'beta', label: 'Speed β', unit: 'c', value: beta },
          { key: 'gamma', label: 'Lorentz γ', unit: '', value: gamma },
          { key: 'lengthRatio', label: 'Length Ratio L/L0', unit: '', value: 1 / gamma },
          { key: 'dopplerApp', label: 'Approach Doppler', unit: 'x', value: Math.exp(eta) },
        ],
      };
    },
    onApplyExperiment(item) {
      const p = item?.params || {};
      if (p.sub === 'spacetime' && p.spacetimeMode === 'andromeda') {
        spacetimeMode = 'andromeda';
        setVelLayerSafe('andromeda-now', true);
        if (typeof p.walkSpeed === 'number') walkSpeed_ms = p.walkSpeed;
        setSubTab('spacetime');
      } else if (p.sub === 'collisions') {
        colMa = p.ma ?? 1;
        colMb = p.mb ?? 1;
        colUa = p.ua ?? 0.8;
        colUb = p.ub ?? -0.8;
        colElasticity = p.elasticity ?? 0;
        colFrame = p.frame ?? 'lab';
        colActivePreset = item.id || '';
        setSubTab('collisions');
      } else if (p.sub === 'doppler') {
        if (typeof p.beamAngle === 'number') beamAngleDeg = p.beamAngle;
        if (typeof p.eta === 'number') engine.bus.publish({ rapidity: p.eta });
        setSubTab('doppler');
      } else {
        if (typeof p.terrellOverlay === 'boolean') {
          terrellOverlay = p.terrellOverlay;
          setVelLayerSafe('terrell-overlay', terrellOverlay);
        }
        const rep = p.mode === 'OPTICAL' ? 'OPTICAL' : 'MEASUREMENT';
        setVelLayerSafe(rep === 'OPTICAL' ? 'terrell-optical' : 'ruler-frame', true);
        engine.bus.publish({
          representationMode: rep,
          ...(typeof p.eta === 'number' ? { rapidity: p.eta } : {}),
        });
        setSubTab(p.sub || 'motion');
      }
      toast?.(`Loaded ${item.label || 'preset'}`);
    },
    onViewportResize() {
      if (destroyed) return;
      renderer.resize();
      terrellRenderer.resize();
      lightClockRenderer.resize();
      dopplerRenderer.resize();
      boostRenderer.resize();
      andromedaRenderer.resize();
      collisionRenderer.resize();
    },
  });

  const unsubscribeLayers = layerManager.subscribe(() => {
    if (syncingLayers || destroyed) return;
    terrellOverlay = layerManager.isActive('terrell-overlay');
    const wantOptical = layerManager.isActive('terrell-optical');
    const wantAndromeda = layerManager.isActive('andromeda-now');
    const curMode = engine.bus.getSnapshot().representationMode;
    if (activeSubTab === 'spacetime') {
      spacetimeMode = wantAndromeda ? 'andromeda' : 'boost';
      update();
    } else if (activeSubTab === 'motion') {
      const targetRep = wantOptical ? 'OPTICAL' : 'MEASUREMENT';
      if (curMode !== targetRep) {
        engine.bus.publish({ representationMode: targetRep });
      } else {
        update();
      }
    } else if (wantOptical !== (curMode === 'OPTICAL')) {
      engine.bus.publish({ representationMode: wantOptical ? 'OPTICAL' : 'MEASUREMENT' });
    }
  });

  // In-place metric slot pool keyed by container (avoids innerHTML churn on slider drag)
  const metricPools = new WeakMap();
  function patchMetrics(hostEl, specs) {
    let pool = metricPools.get(hostEl);
    if (!pool || pool.length !== specs.length) {
      hostEl.innerHTML = '';
      pool = specs.map((s) => {
        const box = document.createElement('div');
        box.className = 'metric-box';
        const top = document.createElement('div');
        top.className = 'metric-top';
        const lbl = document.createElement('span');
        lbl.className = 'metric-label';
        const badgeSlot = document.createElement('span');
        top.append(lbl, badgeSlot);
        const val = document.createElement('div');
        val.className = 'metric-value';
        const sub = document.createElement('div');
        sub.className = 'metric-sub';
        box.append(top, val, sub);
        hostEl.appendChild(box);
        return { box, lbl, badgeSlot, val, sub, lastRes: null, lastTitle: '' };
      });
      metricPools.set(hostEl, pool);
    }
    for (let i = 0; i < specs.length; i += 1) {
      const slot = pool[i];
      const spec = specs[i];
      slot.lbl.textContent = spec.label;
      slot.val.textContent = spec.valueText;
      slot.val.className = `metric-value ${spec.cls || ''}`;
      slot.sub.textContent = spec.subText || '';
      if (spec.borderHex) slot.box.style.borderLeft = `4px solid ${spec.borderHex}`;
      else slot.box.style.borderLeft = '';
      if (spec.valColor) slot.val.style.color = spec.valColor;
      else slot.val.style.color = '';
      if (spec.res) {
        slot.badgeSlot.style.display = '';
        if (slot.lastRes !== spec.res || slot.lastTitle !== spec.label) {
          slot.badgeSlot.innerHTML = '';
          slot.badgeSlot.appendChild(inspector.makeBadgeButton(spec.res, spec.label));
          slot.lastRes = spec.res;
          slot.lastTitle = spec.label;
        }
      } else {
        slot.badgeSlot.style.display = 'none';
      }
    }
  }

  function showBanner(info) {
    if (!info || (!info.contextLabel && !info.caveatNote)) {
      bannerEl.style.display = 'none';
      return;
    }
    bannerTitle.textContent = info.contextLabel ? `${info.contextLabel} — ` : '';
    bannerBody.textContent = info.caveatNote || '';
    bannerEl.style.display = 'block';
  }

  function formatSpeedHonest(eta) {
    const absEta = Math.abs(eta || 0);
    if (absEta === 0) return '0.000000c';
    const beta = Math.tanh(absEta);
    if (beta < 1e-4) {
      const mps = beta * engine.constants.c.value;
      return `${mps.toFixed(2)} m/s (β=${beta.toExponential(2)})`;
    }
    return engine.units.formatBetaFromRapidity(eta);
  }

  function formatWavelengthNm(nm) {
    if (nm >= 1e9) return `${(nm / 1e9).toExponential(2)} m`;
    if (nm >= 1e6) return `${(nm / 1e6).toFixed(2)} mm`;
    if (nm >= 10000) return `${(nm / 1000).toFixed(2)} µm`;
    if (nm < 0.01) return `${(nm * 1000).toExponential(2)} pm`;
    return `${nm >= 100 ? nm.toFixed(1) : nm.toFixed(2)} nm`;
  }

  // Renderers
  const renderer = createVelocityRenderer(canvas);
  const terrellRenderer = createTerrellRenderer(terrellCanvas, engine.terrell);
  const andromedaRenderer = createAndromedaRenderer(andromedaCanvas);
  const boostRenderer = createBoostRenderer(boostCanvas, {
    onEventDrag({ normX, normT }) {
      const maxRef = Math.max(causalDt_ms * 1e-3 * engine.constants.c.value, causalDx_km * 1000, 1e6);
      causalDx_km = Math.max(500, Math.min(40000, Math.round(((Math.abs(normX) / 1.5) * maxRef) / 1000 / 500) * 500));
      causalDt_ms = Math.max(0, Math.min(100, Math.round(((Math.max(0, normT) / 1.5) * maxRef / engine.constants.c.value) * 1000 * 2) / 2));
      const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
      syncBoostDiagram(eta, renderCausality(eta));
    },
  });
  const dopplerRenderer = createDopplerRenderer(dopplerCanvas, {
    onAngleChange(deg) {
      beamAngleDeg = deg;
      const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
      renderSpectrum(eta);
      renderBeaming(eta);
    },
  });
  const lightClockRenderer = createLightClockRenderer(lcCanvas, {
    onStop() {
      lcPlayBtn.innerHTML = '&#9654; Start Clock';
    },
  });
  const collisionRenderer = createCollisionRenderer(colCanvas, {
    onProgress(p) {
      colScrub.value = String(Math.round(p * 100));
      colScrubLbl.textContent = `${Math.round(p * 100)}%`;
    },
    onStop() {
      colPlayBtn.innerHTML = '&#9654; Play';
    },
  });

  // Non-linear slider curve gives fine control at everyday/moderate AND extreme gamma
  const sliderToEta = (s) => MAX_ETA * Math.pow(s / 1000, 2.2);
  const etaToSlider = (eta) => Math.round(1000 * Math.pow(Math.max(0, Math.min(MAX_ETA, eta)) / MAX_ETA, 1 / 2.2));

  function setBar(el, beta) {
    const clamped = Math.max(-1, Math.min(1, beta));
    const pct = Math.abs(clamped) * 50;
    if (clamped >= 0) {
      el.style.left = '50%';
      el.style.width = `${Math.max(0.5, pct)}%`;
    } else {
      el.style.left = `${50 - pct}%`;
      el.style.width = `${Math.max(0.5, pct)}%`;
    }
  }

  function renderVelocityAddition() {
    const res = engine.sr.velocityAddition1D(addU, addV);
    const { beta: combinedBeta, galileanBeta: classicalSum } = res.value;
    const rapRes = engine.sr.velocityAdditionRapidity(Math.atanh(addU), Math.atanh(addV)).value;
    addULbl.textContent = `${addU >= 0 ? '+' : ''}${addU.toFixed(3)}c`;
    addVLbl.textContent = `${addV >= 0 ? '+' : ''}${addV.toFixed(3)}c`;
    addUSlider.value = String(Math.round(addU * 1000));
    addVSlider.value = String(Math.round(addV * 1000));
    addBadgeEl.innerHTML = '';
    addBadgeEl.appendChild(inspector.makeBadgeButton(res, 'Relativistic Velocity Addition (1D)'));

    setBar(barU, addU);
    setBar(barV, addV);
    setBar(barG, classicalSum);
    setBar(barW, combinedBeta);
    barUVal.textContent = `${addU >= 0 ? '+' : ''}${addU.toFixed(2)}c`;
    barVVal.textContent = `${addV >= 0 ? '+' : ''}${addV.toFixed(2)}c`;
    barGVal.textContent = `${classicalSum >= 0 ? '+' : ''}${classicalSum.toFixed(2)}c`;
    barWVal.textContent = `${combinedBeta >= 0 ? '+' : ''}${combinedBeta.toFixed(3)}c`;
    const galExceeds = Math.abs(classicalSum) >= 1;
    barGVal.style.color = galExceeds ? 'var(--color-warn)' : 'var(--text-secondary)';

    patchMetrics(addMetricsEl, [
      {
        label: 'Relativistic Sum w',
        valueText: `${combinedBeta >= 0 ? '+' : ''}${combinedBeta.toFixed(5)}c`,
        subText: `|w| always < c (η_w = ${rapRes.etaW.toFixed(3)})`,
        cls: 'exact',
        res,
      },
      {
        label: 'Classical Galilean (u+v)',
        valueText: `${classicalSum >= 0 ? '+' : ''}${classicalSum.toFixed(3)}c`,
        subText: galExceeds ? 'Naive sum breaks causality!' : 'Agrees cleanly at low β',
        cls: galExceeds ? 'warn' : '',
        res,
      },
    ]);
  }

  function renderCausality(eta) {
    const safeBeta = Math.min(0.999999999, Math.tanh(Math.max(0, eta)));
    const res = engine.sr.invariantInterval1D({
      dt_s: causalDt_ms * 1e-3,
      dx_m: causalDx_km * 1000,
      beta: safeBeta,
    });
    const v = res.value;
    lastCausalInfo = v;
    causalDtLbl.textContent = `${causalDt_ms.toFixed(1)} ms`;
    causalDxLbl.textContent = `${Math.round(causalDx_km).toLocaleString('en-US')} km`;
    causalDtSlider.value = String(Math.round(causalDt_ms * 10));
    causalDxSlider.value = String(Math.round(causalDx_km));
    causalBadgeEl.innerHTML = '';
    causalBadgeEl.appendChild(inspector.makeBadgeButton(res, 'Minkowski Spacetime Interval'));

    const classColor = v.classification === 'TIMELIKE' ? 'exact' : v.classification === 'SPACELIKE' ? 'warn' : 'sr';
    patchMetrics(causalMetricsEl, [
      {
        label: 'Causality Class',
        valueText: v.classification,
        subText: v.classification === 'TIMELIKE'
          ? `Reachable at β >= ${v.requiredBetaToConnect.toFixed(3)}c`
          : v.classification === 'SPACELIKE'
            ? v.requiredBetaToReverseOrder > 0
              ? `Order reverses for β > ${v.requiredBetaToReverseOrder.toFixed(3)}c`
              : 'Pure spatial gap (Δt = 0)'
            : 'Connected cleanly at speed c',
        cls: classColor,
        res,
      },
      {
        label: v.classification === 'SPACELIKE' ? 'Proper Distance D0' : 'Proper Time Δτ',
        valueText: v.classification === 'SPACELIKE'
          ? `${(v.properDistance_m / 1000).toFixed(1)} km`
          : `${(v.properTime_s * 1000).toFixed(2)} ms`,
        subText: `Boosted Δt′ = ${(v.dtPrime_s * 1000).toFixed(2)} ms${v.orderReversed ? ' (REVERSED!)' : ''}`,
        cls: v.orderReversed ? 'warn' : 'sr',
        res,
      },
    ]);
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
    patchMetrics(beamMetricsEl, [
      { label: 'Observed Angle θ′', valueText: `${v.thetaObsDeg.toFixed(2)}°`, subText: `Shift: ${v.angleShiftDeg >= 0 ? '+' : ''}${v.angleShiftDeg.toFixed(2)}° vs rest`, cls: v.isBeamedForward ? 'exact' : 'gr', res },
      { label: 'Headlight Cone (1/γ)', valueText: `${v.headlightConeDeg.toFixed(2)}°`, subText: 'Half-angle of forward hemisphere', cls: 'sr', res },
      { label: 'Doppler Factor (δ)', valueText: v.dopplerFactor >= 1e4 ? `${v.dopplerFactor.toExponential(2)}×` : `${v.dopplerFactor.toFixed(4)}×`, subText: `Spectral flux δ³ = ${v.beamingSpectral >= 1e4 ? v.beamingSpectral.toExponential(2) : v.beamingSpectral.toFixed(3)}×`, cls: 'exact', res },
      { label: 'Bolometric Beam (δ⁴)', valueText: v.beamingBolometric >= 1e4 ? `${v.beamingBolometric.toExponential(2)}×` : `${v.beamingBolometric.toFixed(3)}×`, subText: 'Integrated intensity boost', cls: v.beamingBolometric >= 2 ? 'warn' : '', res },
    ]);
  }

  function renderSpectrum(eta) {
    const res = engine.sr.dopplerSpectrumFromRapidity(eta, restWavelength_nm);
    const angRes = engine.sr.dopplerAtAngle({ eta, thetaEmitDeg: beamAngleDeg, restWavelength_nm });
    const s = res.value;
    const a = angRes.value;
    container.querySelectorAll('#vel-spec-pills [data-nm]').forEach((btn) => {
      btn.className = `pill-btn ${Math.abs(Number(btn.dataset.nm) - restWavelength_nm) < 0.2 ? 'active active-exact' : ''}`;
    });
    specBadgeEl.innerHTML = '';
    specBadgeEl.appendChild(inspector.makeBadgeButton(angRes, 'Continuous-Angle Relativistic Doppler'));
    patchMetrics(specSwatchesEl, [
      { label: 'Approaching (0°)', valueText: formatWavelengthNm(s.approachingWavelength_nm), subText: s.approachingBand, borderHex: s.approachingColorHex, valColor: s.approachingColorHex },
      { label: 'Source θ_emit=90°', valueText: formatWavelengthNm(a.source90Wavelength_nm), subText: 'Blueshift λ₀/γ (aberrated!)', borderHex: '#38BDF8', valColor: '#38BDF8' },
      { label: 'Observer θ_obs=90°', valueText: formatWavelengthNm(s.transverseWavelength_nm), subText: 'Redshift γ·λ₀ (time dilation)', borderHex: s.transverseColorHex, valColor: s.transverseColorHex },
      { label: 'Receding (180°)', valueText: formatWavelengthNm(s.recedingWavelength_nm), subText: s.recedingBand, borderHex: s.recedingColorHex, valColor: s.recedingColorHex },
    ]);
    dopplerRenderer.setState({
      eta,
      beta: a.beta,
      gamma: a.gamma,
      thetaEmitDeg: beamAngleDeg,
      observedAngleDeg: a.observedAngleDeg,
      dopplerFactor: a.dopplerFactor,
      restWavelength_nm,
      restColorHex: a.restColorHex,
      observedWavelength_nm: a.observedWavelength_nm,
      observedColorHex: a.observedColorHex,
      approachingWavelength_nm: a.approachingWavelength_nm,
      recedingWavelength_nm: a.recedingWavelength_nm,
      source90Wavelength_nm: a.source90Wavelength_nm,
      obs90Wavelength_nm: a.obs90Wavelength_nm,
      headlightConeDeg: a.headlightConeDeg,
    });
  }

  function renderLightClock(eta) {
    const beta = Math.min(0.999999999, Math.tanh(Math.max(0, eta)));
    const lcRes = engine.sr.lightClockProfile({ height_m: lcHeight_m, beta });
    const lc = lcRes.value;
    lastLightClockInfo = lc;
    container.querySelectorAll('[data-lch]').forEach((btn) => {
      btn.className = `pill-btn ${Number(btn.dataset.lch) === lcHeight_m ? 'active active-exact' : ''}`;
    });
    lcPerspLabBtn.className = `pill-btn ${lcPerspective === 'lab-watches-ship' ? 'active active-exact' : ''}`;
    lcPerspShipBtn.className = `pill-btn ${lcPerspective === 'ship-watches-lab' ? 'active active-exact' : ''}`;
    lightClockRenderer.setState({
      beta,
      gamma: lc.gamma,
      eta,
      height_m: lcHeight_m,
      tau0_s: lc.tau0_s,
      coordTick_s: lc.coordTick_s,
      diagLeg_m: lc.diagLeg_m,
      mirrorShift_m: lc.mirrorShift_m,
      perspective: lcPerspective,
    });
    const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
    patchMetrics(lcMetricsEl, [
      { label: 'Proper Tick Δτ₀', valueText: engine.units.formatDuration(lc.tau0_s), subText: 'Vertical path 2L', cls: 'exact', res: lcRes },
      { label: 'Coordinate Tick Δt', valueText: engine.units.formatDuration(lc.coordTick_s), subText: `γ = ${lc.gamma >= 1e4 ? lc.gamma.toExponential(2) : lc.gamma.toFixed(4)}× slower`, cls: 'sr', res: lcRes },
      { label: 'Diagonal Half-Path', valueText: engine.units.formatDistance(lc.diagLeg_m, distOpts), subText: `Mirror shift: ${engine.units.formatDistance(lc.mirrorShift_m, distOpts)}`, cls: '', res: lcRes },
      { label: 'Pythagorean Check', valueText: `${lc.pythResidual_m.toExponential(1)} m`, subText: 'Residual of √(L²+(vΔt/2)²) − γL', cls: 'exact', res: lcRes },
    ]);
  }

  function getCurrentEventNorm() {
    const c = engine.constants.c.value;
    const cDt = causalDt_ms * 1e-3 * c;
    const dx = causalDx_km * 1000;
    const maxRef = Math.max(cDt, dx, 1e6);
    return { x: (dx / maxRef) * 1.5, ct: (cDt / maxRef) * 1.5 };
  }

  function renderPinSummary(signedEta) {
    if (pinnedEvents.length === 0 || activeSubTab !== 'spacetime' || spacetimeMode !== 'boost') {
      pinSummaryEl.style.display = 'none';
      return;
    }
    const evA = getCurrentEventNorm();
    const etaPlot = Math.max(-3.0, Math.min(3.0, signedEta));
    const lines = pinnedEvents.map((p) => {
      const dx = evA.x - p.x;
      const dt = evA.ct - p.ct;
      const s2 = dt * dt - dx * dx;
      const cls = Math.abs(s2) < 1e-4 ? 'LIGHTLIKE' : s2 > 0 ? 'TIMELIKE' : 'SPACELIKE';
      const dtPrime = Math.cosh(etaPlot) * dt - Math.sinh(etaPlot) * dx;
      const flip = dt !== 0 && dtPrime !== 0 && Math.sign(dt) !== Math.sign(dtPrime);
      return `${p.label}↔A: ${cls}${flip ? ' (order FLIPPED in S′!)' : ''}`;
    });
    pinSummaryEl.textContent = `Pinned Events (${pinnedEvents.length}/2): ${lines.join('  ·  ')}`;
    pinSummaryEl.style.display = 'block';
  }

  function syncBoostDiagram(eta, causalRes) {
    const signedEta = boostSign * Math.max(0, eta);
    const boostGrid = engine.sr.minkowskiBoostGrid(signedEta).value;
    const ev = getCurrentEventNorm();
    boostDirPosBtn.className = `pill-btn ${boostSign > 0 ? 'active active-exact' : ''}`;
    boostDirNegBtn.className = `pill-btn ${boostSign < 0 ? 'active active-gr' : ''}`;
    boostViewLabBtn.className = `pill-btn ${boostViewFrame === 'lab' ? 'active active-sr' : ''}`;
    boostViewMovBtn.className = `pill-btn ${boostViewFrame === 'moving' ? 'active active-exact' : ''}`;
    boostRenderer.setState({
      beta: Math.tanh(signedEta),
      eta,
      signedEta,
      viewFrame: boostViewFrame,
      boostGrid,
      eventNormX: ev.x,
      eventNormT: ev.ct,
      classification: causalRes?.value?.classification ?? 'TIMELIKE',
      pinnedEvents,
    });
    renderPinSummary(signedEta);
  }

  function getActiveBaseline() {
    const snap = engine.bus.getSnapshot();
    switch (baselineSel.value) {
      case 'earth-diam': return { label: 'Earth Diameter', length_m: engine.constants.R_earth_mean.value * 2 };
      case 'au': return { label: '1 AU (Sun–Earth)', length_m: engine.constants.AU.value };
      case 'km': return { label: '1 km Track', length_m: 1000 };
      case 'meter': return { label: '1 m Stick', length_m: 1 };
      default: {
        const a = engine.gazetteer.getById(snap.originId);
        const b = engine.gazetteer.getById(snap.destId);
        const bName = b?.name ?? snap.destLabel;
        const label = a && bName ? `${a.name} -> ${bName}` : 'Atlas Route';
        return { label, length_m: Math.max(1, snap.distance_m) };
      }
    }
  }

  function renderCollision() {
    const res = engine.sr.relativisticCollision1D({
      mA_kg: colMa,
      etaA: Math.atanh(colUa),
      mB_kg: colMb,
      etaB: Math.atanh(colUb),
      elasticity: colElasticity,
    });
    const r = res.value;
    lastCollisionInfo = r;
    const fData = colFrame === 'com' ? r.comFrame : r.labFrame;

    colMaSlider.value = String(colMa);
    colMbSlider.value = String(colMb);
    colUaSlider.value = String(Math.round(colUa * 1000));
    colUbSlider.value = String(Math.round(colUb * 1000));
    colMaLbl.textContent = `${colMa} kg`;
    colMbLbl.textContent = `${colMb} kg`;
    colUaLbl.textContent = `${colUa >= 0 ? '+' : ''}${colUa.toFixed(3)}c`;
    colUbLbl.textContent = `${colUb >= 0 ? '+' : ''}${colUb.toFixed(3)}c`;
    colFrameLabBtn.className = `pill-btn ${colFrame === 'lab' ? 'active active-exact' : ''}`;
    colFrameComBtn.className = `pill-btn ${colFrame === 'com' ? 'active active-sr' : ''}`;
    colInelasticBtn.className = `pill-btn ${colElasticity === 0 ? 'active active-gr' : ''}`;
    colElasticBtn.className = `pill-btn ${colElasticity === 1 ? 'active active-exact' : ''}`;
    container.querySelectorAll('[data-cpre]').forEach((btn) => {
      btn.className = `pill-btn ${btn.dataset.cpre === colActivePreset ? 'active active-exact' : ''}`;
    });

    collisionRenderer.setState({ result: r, frame: colFrame });
    patchMetrics(colPreviewEl, [
      { label: 'Invariant Mass M_inv', valueText: `${r.mInv_kg.toFixed(4)} kg`, subText: `Rest sum: ${r.mRestSum_kg.toFixed(2)} kg`, cls: 'exact', res },
      { label: 'Mass Created (ΔM = Q/c²)', valueText: r.deltaMass_kg > 1e-9 ? `+${r.deltaMass_kg.toFixed(4)} kg` : '0 kg', subText: r.elasticity === 0 ? 'Kinetic → thermal rest mass' : 'Elastic bounce preserves m', cls: r.deltaMass_kg > 1e-9 ? 'warn' : '', res },
      { label: 'COM Boost β_COM', valueText: `${r.betaCom >= 0 ? '+' : ''}${r.betaCom.toFixed(4)}c`, subText: `COM p_tot = ${(r.comFrame.before.totalMomentum_kgms).toExponential(1)}`, cls: 'sr', res },
      { label: 'Total Energy E', valueText: `${fData.before.totalEnergy_J.toExponential(3)} J`, subText: `ΔE/E=${fData.energyResidualRel.toExponential(1)} · Δp=${fData.momentumResidualRel.toExponential(1)}`, cls: 'exact', res },
    ]);
    if (activeSubTab === 'collisions') {
      const curEta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
      syncVelocityAdaptive(curEta, Math.cosh(curEta), Math.tanh(curEta));
    }
  }

  function setSubTab(name) {
    if (!subPanels[name]) return;
    if (activeSubTab === 'lightclock' && name !== 'lightclock') lightClockRenderer.pause();
    if (activeSubTab === 'collisions' && name !== 'collisions') collisionRenderer.pause();
    activeSubTab = name;
    for (const btn of subtabBtns) {
      const isAct = btn.dataset.vsub === name;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    }
    for (const [key, el] of Object.entries(subPanels)) {
      el.style.display = key === name ? 'flex' : 'none';
    }
    update();
    if (name === 'motion') {
      renderer.resize();
      terrellRenderer.resize();
    } else if (name === 'lightclock') {
      lightClockRenderer.resize();
    } else if (name === 'doppler') {
      dopplerRenderer.resize();
    } else if (name === 'spacetime') {
      boostRenderer.resize();
      andromedaRenderer.resize();
    } else if (name === 'collisions') {
      collisionRenderer.resize();
    }
  }

  function update() {
    if (destroyed) return;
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
    const eqRes = engine.journeys.energyEquivalency(ke_J);
    const eq = eqRes.value;
    const dopplerApp = Math.exp(eta);
    const dopplerRec = Math.exp(-eta);
    const momRes = engine.sr.momentumFromRapidity(eta, mass_kg);
    const totalEnergy_J = gamma * mass_kg * c * c;

    const keRes = engine.accuracy.createScienceResult({
      value: ke_J, unit: 'J', tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-kinetic-energy-rapidity', validRange: '0 <= eta <= 15 (cancellation-free)',
      approximationNote: 'Uses 2*sinh^2(eta/2)*m*c^2 so walking speed and ultra-relativistic gamma both stay accurate.',
      sourceRef: 'SI Definition (1983/2019)', representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });
    const dopRes = engine.accuracy.createScienceResult({
      value: { approaching: dopplerApp, receding: dopplerRec }, unit: 'dimensionless',
      tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL, model: 'sr-doppler-longitudinal-rapidity',
      validRange: 'Radial line of sight', approximationNote: 'Exact identity exp(+/- eta) = sqrt((1 +/- beta)/(1 -/+ beta)).',
      sourceRef: 'SI Definition (1983/2019)', representation: engine.accuracy.REPRESENTATIONS.OPTICAL,
    });
    const contractRes = engine.accuracy.createScienceResult({
      value: contracted_m, unit: 'm', tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-length-contraction-parallel', validRange: 'Parallel to velocity, flat Minkowski frame',
      approximationNote: 'Coordinate measurement only — NOT camera snapshot appearance.',
      sourceRef: 'SI Definition (1983/2019)', representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });
    const timeRes = engine.accuracy.createScienceResult({
      value: gamma * 3600, unit: 's', tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-time-dilation', validRange: 'Inertial flat spacetime',
      approximationNote: '1.00 hour of moving proper time measured as gamma hours in rest frame.',
      sourceRef: 'SI Definition (1983/2019)', representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });
    const totEnergyRes = engine.accuracy.createScienceResult({
      value: totalEnergy_J, unit: 'J', tier: engine.accuracy.ACCURACY_TIERS.EXACT_MODEL,
      model: 'sr-total-energy-rapidity', validRange: '0 <= eta <= 15, non-negative rest mass',
      approximationNote: 'Full relativistic energy E = gamma*m*c^2 satisfying E^2 = (p*c)^2 + (m*c^2)^2.',
      sourceRef: 'SI Definition (1983/2019)', representation: engine.accuracy.REPRESENTATIONS.MEASUREMENT,
    });

    const honestSpeed = formatSpeedHonest(eta);
    speedReadout.textContent = honestSpeed;
    slider.value = String(etaToSlider(eta));
    slider.setAttribute('aria-valuetext', `${honestSpeed}, gamma ${gamma.toFixed(3)}`);
    sendTransitBtn.textContent = `→ Preview β=${beta.toFixed(3)}c in Transit`;

    const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
    const restLabel = engine.units.formatDistance(baseline.length_m, distOpts);
    const contractedLabel = engine.units.formatDistance(contracted_m, distOpts);

    // Visibility per active sub-tab
    const isAndromeda = activeSubTab === 'spacetime' && spacetimeMode === 'andromeda';
    const isBoost = activeSubTab === 'spacetime' && spacetimeMode === 'boost';
    const isOptical = snap.representationMode === 'OPTICAL';
    const showMeas = activeSubTab === 'motion' && !isOptical;
    const showOpt = activeSubTab === 'motion' && isOptical;

    rapidityCard.style.display = isAndromeda ? 'none' : 'block';
    andromedaCard.style.display = isAndromeda ? 'block' : 'none';
    addCard.style.display = activeSubTab === 'motion' ? 'block' : 'none';
    specCard.style.display = activeSubTab === 'doppler' ? 'block' : 'none';
    beamCard.style.display = activeSubTab === 'doppler' ? 'block' : 'none';
    causalCard.style.display = activeSubTab === 'spacetime' ? 'block' : 'none';

    measStage.style.display = showMeas ? 'block' : 'none';
    optStage.style.display = showOpt ? 'block' : 'none';
    lcStage.style.display = activeSubTab === 'lightclock' ? 'block' : 'none';
    dopplerStage.style.display = activeSubTab === 'doppler' ? 'block' : 'none';
    colStage.style.display = activeSubTab === 'collisions' ? 'block' : 'none';
    frameRow.style.display = showMeas ? 'flex' : 'none';
    shapeRow.style.display = showOpt ? 'flex' : 'none';
    boostToolbar.style.display = isBoost ? 'flex' : 'none';
    boostStage.style.display = isBoost ? 'block' : 'none';
    andromedaStage.style.display = isAndromeda ? 'block' : 'none';

    modeMeasBtn.className = `pill-btn ${!isOptical ? 'active active-sr' : ''}`;
    modeOptBtn.className = `pill-btn ${isOptical ? 'active active-exact' : ''}`;
    frameLabBtn.className = `pill-btn ${framePerspective === 'lab' ? 'active active-exact' : ''}`;
    frameShipBtn.className = `pill-btn ${framePerspective === 'ship' ? 'active active-sr' : ''}`;
    shapeCubeBtn.className = `pill-btn ${terrellShape === 'cube' ? 'active active-exact' : ''}`;
    shapeSphereBtn.className = `pill-btn ${terrellShape === 'sphere' ? 'active active-exact' : ''}`;
    shapeGridBtn.className = `pill-btn ${terrellShape === 'grid' ? 'active active-exact' : ''}`;
    overlayBtn.className = `pill-btn ${terrellOverlay ? 'active active-sr' : ''}`;
    modeBoostBtn.className = `pill-btn ${isBoost ? 'active active-sr' : ''}`;
    modeAndrBtn.className = `pill-btn ${isAndromeda ? 'active active-exact' : ''}`;

    if (isAndromeda) {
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
      lastAndromedaDays = andrDays;
      lastSgrHr = sgrSec / 3600;

      walkReadout.textContent = `${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s`;
      walkSlider.value = String(Math.round(walkSpeed_ms * 10));
      container.querySelectorAll('[data-walkms]').forEach((btn) => {
        const w = Number(btn.dataset.walkms);
        btn.className = `pill-btn ${Math.abs(w - walkSpeed_ms) < 0.05 ? (w < 0 ? 'active active-gr' : 'active active-exact') : ''}`;
      });
      patchMetrics(metricsEl, [
        { label: 'Andromeda "Now" Shift', valueText: `${andrDays >= 0 ? '+' : ''}${andrDays.toFixed(3)} d`, subText: `${(andrDays * 24).toFixed(1)} hr vs stationary Earth`, cls: walkSpeed_ms >= 0 ? 'exact' : 'gr', res: simAndrRes },
        { label: 'Passersby Disagreement', valueText: `${oppositeGapDays.toFixed(3)} d`, subText: `Between ±${Math.abs(walkSpeed_ms).toFixed(1)} m/s walkers`, cls: 'warn', res: simAndrRes },
        { label: 'Sgr A* (26.7 kly)', valueText: Math.abs(sgrSec) >= 3600 ? `${(sgrSec / 3600).toFixed(2)} hr` : `${(sgrSec / 60).toFixed(1)} min`, subText: 'Galactic Center slice tilt', cls: 'sr', res: simSgrRes },
        { label: 'Sun (1 AU)', valueText: `${sunUs >= 0 ? '+' : ''}${sunUs.toFixed(3)} us`, subText: 'Unnoticeable locally!', cls: '', res: simSunRes },
      ]);
      andromedaRenderer.setState({ walkSpeed_ms, andromedaShift_days: andrDays, oppositeGap_days: oppositeGapDays });
      andromedaRenderer.resize();
      modeCallout.className = 'callout exact';
      modeCallout.innerHTML = `<strong>Andromeda Paradox:</strong> At just <span class="mono">±${Math.abs(walkSpeed_ms).toFixed(1)} m/s</span>, two passersby disagree on Andromeda&rsquo;s simultaneous &ldquo;present&rdquo; by <strong>${oppositeGapDays.toFixed(2)} days</strong> — though no signal can reach Andromeda faster than <span class="mono">2.537 Myr</span>.`;
    } else {
      patchMetrics(metricsEl, [
        { label: 'Lorentz Factor (γ)', valueText: gamma >= 1e4 ? gamma.toExponential(3) : gamma.toFixed(4), subText: `Rapidity η = ${eta.toFixed(4)}`, cls: 'sr', res: gammaRes },
        { label: 'Contracted Length', valueText: contractedLabel, subText: `Rest L0: ${restLabel}`, cls: 'sr', res: contractRes },
        { label: 'Time Dilation (1 hr)', valueText: engine.units.formatDuration(gamma * 3600), subText: 'Rest-frame elapsed time', cls: 'exact', res: timeRes },
        { label: 'Doppler Shift', valueText: `${dopplerApp >= 1e4 ? dopplerApp.toExponential(2) : dopplerApp.toFixed(3)}x`, subText: `Receding: ${dopplerRec < 1e-3 ? dopplerRec.toExponential(2) : dopplerRec.toFixed(3)}x`, cls: 'exact', res: dopRes },
        { label: 'Kinetic Energy', valueText: ke_J === 0 ? '0 J' : `${ke_J.toExponential(3)} J`, subText: eq.tonnesTNT >= 1e6 ? `${(eq.tonnesTNT / 1e6).toExponential(2)} Mt TNT` : `${eq.tonnesTNT.toExponential(2)} t TNT`, cls: 'gr', res: keRes },
        { label: 'Mass-Energy (K/c²)', valueText: eq.massEquivalent_kg === 0 ? '0 kg' : `${eq.massEquivalent_kg.toExponential(3)} kg`, subText: `Rest mass: ${mass_kg} kg`, cls: 'warn', res: eqRes },
        { label: 'Momentum (γmv)', valueText: momRes.value === 0 ? '0 kg·m/s' : `${momRes.value.toExponential(3)} kg·m/s`, subText: 'p = sinh(η)·m·c', cls: 'sr', res: momRes },
        { label: 'Total Energy (E)', valueText: totalEnergy_J === 0 ? '0 J' : `${totalEnergy_J.toExponential(3)} J`, subText: 'E = γ·m·c² (includes mc²)', cls: 'exact', res: totEnergyRes },
      ]);

      if (isBoost) {
        const bg = engine.sr.minkowskiBoostGrid(eta).value;
        modeCallout.className = 'callout sr';
        modeCallout.innerHTML = `<strong>Minkowski Boost (GEOMETRIC):</strong> Moving frame axes (<span class="mono">x&prime;, ct&prime;</span>) scissor symmetrically by <strong>&plusmn;${bg.axisTiltDeg.toFixed(1)}&deg;</strong> (opening angle <strong>${bg.scissorsAngleDeg.toFixed(1)}&deg;</strong>) around the invariant 45&deg; light cone. Adjust <em>Causal Light-Cone</em> sliders to move the plotted event.`;
        boostRenderer.resize();
      } else if (activeSubTab === 'lightclock') {
        modeCallout.className = 'callout exact';
        modeCallout.innerHTML = `<strong>Light Clock (MEASUREMENT):</strong> Both observers agree photons move at <span class="mono">c</span>; diagonal travel in the moving tube proves <span class="mono">&Delta;t = &gamma;&Delta;&tau;<sub>0</sub></span> without mechanical clock errors.`;
      } else if (activeSubTab === 'doppler') {
        modeCallout.className = 'callout exact';
        modeCallout.innerHTML = `<strong>Optical Doppler &amp; Beaming (OPTICAL):</strong> Keep source-frame emission <span class="mono">&theta;<sub>emit</sub>=90&deg;</span> (blueshift <span class="mono">&gamma;</span>) separate from observer-frame transverse view <span class="mono">&theta;<sub>obs</sub>=90&deg;</span> (redshift <span class="mono">&gamma;&lambda;<sub>0</sub></span>).`;
      } else if (activeSubTab === 'collisions') {
        renderCollision();
        modeCallout.className = 'callout sr';
        modeCallout.innerHTML = `<strong>1+1D Collision Lab (EXACT):</strong> Boost into <strong>COM Frame (p=0)</strong> to watch total invariant mass <span class="mono">M<sub>inv</sub></span> stay identical — and sticky inelastic heat convert directly into new rest mass (<span class="mono">&Delta;M = Q/c&sup2;</span>).`;
      } else if (isOptical) {
        const optBeta = Math.min(0.985, beta);
        const optRes = engine.terrell.projectMesh({ shape: terrellShape, beta: optBeta, mode: 'OPTICAL', cameraDist: 22 });
        const measRes = engine.terrell.projectMesh({ shape: terrellShape, beta: optBeta, mode: 'MEASUREMENT', cameraDist: 22 });
        modeCallout.className = 'callout exact';
        modeCallout.innerHTML = `<strong>OPTICAL (Terrell&ndash;Penrose):</strong> Simultaneous photon arrival rotates the ${terrellShape} by <strong>${optRes.value.terrellRotation_deg.toFixed(1)}&deg;</strong> and keeps spheres circular — distinct from equal-time Lorentz ruler contraction (${beta > 0.985 ? 'clamped at β=0.985 for legibility' : 'cyan = blueshift, amber/red = redshift'}).`;
        terrellRenderer.setState({ shape: terrellShape, beta, overlayMode: terrellOverlay, optRes, measRes });
        terrellRenderer.resize();
      } else {
        modeCallout.className = 'callout';
        modeCallout.innerHTML = `<strong>MEASUREMENT Mode (${framePerspective === 'ship' ? 'Ship Frame' : 'Lab Frame'}):</strong> Equal-time coordinate ruler contraction (<span class="mono">L0 / gamma</span>) is symmetric — neither object is physically crushed! Switch to <strong>Camera View</strong> to see Terrell&ndash;Penrose optical appearance.`;
      }
    }

    renderer.setState({
      beta, gamma, eta, baselineLabel: baseline.label, restLabel, contractedLabel, framePerspective,
    });
    renderLightClock(eta);
    renderSpectrum(eta);
    const causalRes = renderCausality(eta);
    renderBeaming(eta);
    syncBoostDiagram(eta, causalRes);
    syncVelocityAdaptive(eta, gamma, beta);
  }

  function applyVelocityIntent(intent) {
    const norm = normalizeVelocityHandoff(intent);
    if (!norm || norm.seq <= lastIntentSeq) return;
    lastIntentSeq = norm.seq;
    showBanner(norm);
    if (norm.restWavelength_nm !== null) restWavelength_nm = norm.restWavelength_nm;
    if (norm.thetaEmitDeg !== null) beamAngleDeg = norm.thetaEmitDeg;
    if (norm.subMode === 'boost' || norm.subMode === 'andromeda') spacetimeMode = norm.subMode;
    activeSubTab = norm.targetSub;
    for (const btn of subtabBtns) {
      const isAct = btn.dataset.vsub === activeSubTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    }
    for (const [key, el] of Object.entries(subPanels)) {
      el.style.display = key === activeSubTab ? 'flex' : 'none';
    }
    if (norm.absRapidity !== null || norm.subMode === 'MEASUREMENT' || norm.subMode === 'OPTICAL' || norm.distance_m !== null) {
      const patch = {};
      if (norm.absRapidity !== null) patch.rapidity = norm.absRapidity;
      if (norm.subMode === 'MEASUREMENT' || norm.subMode === 'OPTICAL') patch.representationMode = norm.subMode;
      if (norm.distance_m !== null) patch.distance_m = norm.distance_m;
      engine.bus.publish(patch);
    }
    update();
  }

  // Event listeners
  subtabBtns.forEach((btn) => btn.addEventListener('click', () => setSubTab(btn.dataset.vsub)));
  bannerDismiss.addEventListener('click', () => { bannerEl.style.display = 'none'; });

  modeMeasBtn.addEventListener('click', () => {
    activeSubTab = 'motion';
    setVelLayerSafe('ruler-frame', true);
    if (engine.bus.getSnapshot().representationMode !== 'MEASUREMENT') engine.bus.publish({ representationMode: 'MEASUREMENT' });
    setSubTab('motion');
  });
  modeOptBtn.addEventListener('click', () => {
    activeSubTab = 'motion';
    setVelLayerSafe('terrell-optical', true);
    if (engine.bus.getSnapshot().representationMode !== 'OPTICAL') engine.bus.publish({ representationMode: 'OPTICAL' });
    setSubTab('motion');
  });
  frameLabBtn.addEventListener('click', () => { framePerspective = 'lab'; update(); });
  frameShipBtn.addEventListener('click', () => { framePerspective = 'ship'; update(); });
  shapeCubeBtn.addEventListener('click', () => { terrellShape = 'cube'; update(); });
  shapeSphereBtn.addEventListener('click', () => { terrellShape = 'sphere'; update(); });
  shapeGridBtn.addEventListener('click', () => { terrellShape = 'grid'; update(); });
  overlayBtn.addEventListener('click', () => { terrellOverlay = !terrellOverlay; setVelLayerSafe('terrell-overlay', terrellOverlay); update(); });

  modeAndrBtn.addEventListener('click', () => { spacetimeMode = 'andromeda'; setVelLayerSafe('andromeda-now', true); setSubTab('spacetime'); });
  modeBoostBtn.addEventListener('click', () => { spacetimeMode = 'boost'; setVelLayerSafe('boost-diagram', true); setSubTab('spacetime'); });

  lcPlayBtn.addEventListener('click', () => {
    if (lightClockRenderer.isRunning()) {
      lightClockRenderer.pause();
    } else {
      lcPlayBtn.textContent = 'Pause Clock';
      lightClockRenderer.start();
    }
  });
  lcStepBtn.addEventListener('click', () => lightClockRenderer.stepOneTick());
  lcResetBtn.addEventListener('click', () => lightClockRenderer.reset());
  lcPerspLabBtn.addEventListener('click', () => { lcPerspective = 'lab-watches-ship'; update(); });
  lcPerspShipBtn.addEventListener('click', () => { lcPerspective = 'ship-watches-lab'; update(); });
  container.querySelectorAll('[data-lch]').forEach((btn) => {
    btn.addEventListener('click', () => { lcHeight_m = Number(btn.dataset.lch); update(); });
  });

  walkSlider.addEventListener('input', () => { walkSpeed_ms = Number(walkSlider.value) / 10; scheduler.schedule(); });
  container.querySelector('#vel-walk-minus').addEventListener('click', () => { walkSpeed_ms = Math.max(-10, Math.round((walkSpeed_ms - 0.1) * 10) / 10); update(); });
  container.querySelector('#vel-walk-plus').addEventListener('click', () => { walkSpeed_ms = Math.min(10, Math.round((walkSpeed_ms + 0.1) * 10) / 10); update(); });
  container.querySelectorAll('[data-walkms]').forEach((btn) => btn.addEventListener('click', () => { walkSpeed_ms = Number(btn.dataset.walkms); update(); }));

  function setEta(nextEta) {
    engine.bus.publish({ rapidity: Math.max(0, Math.min(MAX_ETA, nextEta)) });
  }
  slider.addEventListener('input', () => {
    const nextEta = sliderToEta(Number(slider.value));
    if (isRealBrowser) {
      engine.bus.publish({ rapidity: Math.max(0, Math.min(MAX_ETA, nextEta)) });
    } else {
      setEta(nextEta);
    }
  });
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
  addUSlider.addEventListener('input', () => { addU = Number(addUSlider.value) / 1000; scheduler.schedule({ only: 'add' }); });
  addVSlider.addEventListener('input', () => { addV = Number(addVSlider.value) / 1000; scheduler.schedule({ only: 'add' }); });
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
    scheduler.schedule({ only: 'causal' });
  });
  causalDxSlider.addEventListener('input', () => {
    causalDx_km = Number(causalDxSlider.value);
    scheduler.schedule({ only: 'causal' });
  });
  container.querySelector('#vel-causal-sync').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    causalDx_km = Math.max(500, Math.min(40000, Math.round((snap.distance_m || 12538000) / 1000 / 500) * 500));
    const eta = Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  beamAngleSlider.addEventListener('input', () => {
    beamAngleDeg = Number(beamAngleSlider.value);
    scheduler.schedule({ only: 'beam' });
  });
  container.querySelectorAll('[data-bdeg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      beamAngleDeg = Number(btn.dataset.bdeg);
      const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
      renderSpectrum(eta);
      renderBeaming(eta);
    });
  });

  dopLockBtn.addEventListener('click', () => {
    dopDragLocked = !dopDragLocked;
    dopLockBtn.className = `pill-btn ${dopDragLocked ? 'active active-exact' : ''}`;
    dopLockBtn.textContent = dopDragLocked ? 'Canvas Drag Locked' : 'Lock Canvas Drag';
    dopplerStage.classList.toggle('drag-locked', dopDragLocked);
    dopplerStage.classList.toggle('pan-y-stage', !dopDragLocked);
    dopplerRenderer.setDragLocked(dopDragLocked);
  });

  boostLockBtn.addEventListener('click', () => {
    boostDragLocked = !boostDragLocked;
    boostLockBtn.className = `pill-btn ${boostDragLocked ? 'active active-exact' : ''}`;
    boostLockBtn.textContent = boostDragLocked ? 'Canvas Drag Locked' : 'Lock Canvas Drag';
    boostStage.classList.toggle('drag-locked', boostDragLocked);
    boostStage.classList.toggle('pan-y-stage', !boostDragLocked);
    boostRenderer.setDragLocked(boostDragLocked);
  });
  boostDirPosBtn.addEventListener('click', () => {
    boostSign = 1;
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  boostDirNegBtn.addEventListener('click', () => {
    boostSign = -1;
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  boostViewLabBtn.addEventListener('click', () => {
    boostViewFrame = 'lab';
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  boostViewMovBtn.addEventListener('click', () => {
    boostViewFrame = 'moving';
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  boostPinBtn.addEventListener('click', () => {
    const ev = getCurrentEventNorm();
    const label = pinnedEvents.length === 0 ? 'B' : 'C';
    if (pinnedEvents.length >= 2) pinnedEvents = pinnedEvents.slice(1);
    pinnedEvents = [...pinnedEvents, { label, x: ev.x, ct: ev.ct, classification: lastCausalInfo?.classification ?? 'TIMELIKE' }];
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });
  boostClearBtn.addEventListener('click', () => {
    pinnedEvents = [];
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    syncBoostDiagram(eta, renderCausality(eta));
  });

  colPlayBtn.addEventListener('click', () => {
    if (collisionRenderer.isRunning()) {
      collisionRenderer.pause();
    } else {
      colPlayBtn.textContent = 'Pause';
      collisionRenderer.start();
    }
  });
  colReplayBtn.addEventListener('click', () => {
    colPlayBtn.textContent = 'Pause';
    collisionRenderer.replay();
  });
  colResetBtn.addEventListener('click', () => collisionRenderer.reset());
  colScrub.addEventListener('input', () => {
    collisionRenderer.pause();
    const p = Number(colScrub.value) / 100;
    colScrubLbl.textContent = `${Math.round(p * 100)}%`;
    collisionRenderer.setProgress(p);
  });
  colFrameLabBtn.addEventListener('click', () => { colFrame = 'lab'; renderCollision(); });
  colFrameComBtn.addEventListener('click', () => { colFrame = 'com'; renderCollision(); });
  colInelasticBtn.addEventListener('click', () => { colElasticity = 0; colActivePreset = ''; renderCollision(); });
  colElasticBtn.addEventListener('click', () => { colElasticity = 1; colActivePreset = ''; renderCollision(); });
  colMaSlider.addEventListener('input', () => { colMa = Number(colMaSlider.value); colActivePreset = ''; scheduler.schedule({ only: 'collision' }); });
  colMbSlider.addEventListener('input', () => { colMb = Number(colMbSlider.value); colActivePreset = ''; scheduler.schedule({ only: 'collision' }); });
  colUaSlider.addEventListener('input', () => { colUa = Number(colUaSlider.value) / 1000; colActivePreset = ''; scheduler.schedule({ only: 'collision' }); });
  colUbSlider.addEventListener('input', () => { colUb = Number(colUbSlider.value) / 1000; colActivePreset = ''; scheduler.schedule({ only: 'collision' }); });
  container.querySelectorAll('[data-cpre]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.cpre;
      colActivePreset = id;
      if (id === 'headon-elastic') { colMa = 1; colMb = 1; colUa = 0.8; colUb = -0.8; colElasticity = 1; }
      else if (id === 'sticky-mass') { colMa = 1; colMb = 1; colUa = 0.8; colUb = -0.8; colElasticity = 0; }
      else if (id === 'fixed-target') { colMa = 1; colMb = 1; colUa = 0.9; colUb = 0.0; colElasticity = 0; }
      else if (id === 'asymmetric') { colMa = 10; colMb = 1; colUa = 0.6; colUb = -0.9; colElasticity = 1; }
      renderCollision();
    });
  });

  sendTransitBtn.addEventListener('click', () => {
    const eta = Math.max(0, Math.min(MAX_ETA, engine.bus.getSnapshot().rapidity || 0));
    engine.bus.publish({
      rapidity: eta,
      activeWorkspace: 'transit',
      transitIntent: buildTransitIntentFromVelocity({ eta: eta > 0 ? eta : 0.5 }),
    });
  });
  sendAtlasBtn?.addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const eta = Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0));
    engine.bus.publish({
      activeWorkspace: 'atlas',
      atlasIntent: buildAtlasIntentFromVelocity({
        beta: Math.tanh(eta),
        distance_m: snap.distance_m,
      }),
    });
  });
  container.querySelector('#vel-send-verify')?.addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const eta = Math.max(0, Math.min(14, snap.rapidity || 0));
    engine.bus.publish({
      activeWorkspace: 'verify',
      verifyIntent: buildVerifyIntentFromWorkspace({
        sourceWorkspace: 'velocity',
        targetSub: 'eq',
        lawId: 'sr-four-momentum',
        contextLabel: `SR 4-Momentum & Rapidity Audit (η=${eta.toFixed(2)})`,
      }),
    });
  });
  sendGravMuonBtn.addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'gravity',
      gravityIntent: {
        seq: nextGravityIntentSeq(),
        sourceWorkspace: 'velocity',
        targetSub: 'muons',
        presetId: null,
        body: null,
        altitudePair: null,
        lensContext: null,
      },
    });
    toast?.('Opened Cosmic-Ray Muon Survival Lab in Gravity');
  });

  container.querySelector('#vel-export-card').addEventListener('click', async () => {
    try {
      const snap = engine.bus.getSnapshot();
      const cardSpec = buildVelocityCardSpec({
        activeSubTab,
        motionMode: snap.representationMode,
        spacetimeMode,
        engine,
        eta: Math.max(0, Math.min(MAX_ETA, snap.rapidity || 0)),
        baseline: getActiveBaseline(),
        mass_kg: Number(massSel.value),
        walkSpeed_ms,
        andromedaShift_days: lastAndromedaDays,
        sgrShift_hr: lastSgrHr,
        causalInfo: lastCausalInfo,
        lightClockInfo: lastLightClockInfo,
        restWavelength_nm,
        beamAngleDeg,
        frameLabel: framePerspective === 'ship' ? 'Ship Frame' : 'Lab Frame',
        boostSign,
        pinCount: pinnedEvents.length,
        collisionInfo: lastCollisionInfo,
        collisionFrame: colFrame,
      });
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

  // Pause animations when tab hidden or screen locked
  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      lightClockRenderer.pause();
      collisionRenderer.pause();
    }
  };
  const onPageHide = () => {
    lightClockRenderer.pause();
    collisionRenderer.pause();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);

  const unsubscribe = engine.bus.subscribe((snap, patch) => {
    if ('velocityIntent' in patch && patch.velocityIntent) {
      applyVelocityIntent(patch.velocityIntent);
      return;
    }
    const legacy = resolveLegacyVelocityPatch(patch, snap);
    if (legacy) {
      showBanner(legacy);
      if (legacy.targetSub) activeSubTab = legacy.targetSub;
    }
    if ('rapidity' in patch || 'distance_m' in patch || 'originId' in patch || 'destId' in patch || 'destLabel' in patch || 'representationMode' in patch) {
      update();
    }
  });

  // Apply any pre-queued velocityIntent present at mount
  const initialSnap = engine.bus.getSnapshot();
  if (initialSnap.velocityIntent) applyVelocityIntent(initialSnap.velocityIntent);
  else update();

  return {
    setSubtab: (s) => setSubTab(s),
    applyLearningAction: (action = {}) => {
      if (action.subtab) setSubTab(action.subtab);
      if (action.spacetimeMode) spacetimeMode = action.spacetimeMode;
      if (action.motionMode === 'OPTICAL') container.querySelector('#vel-mode-opt')?.click();
      else if (action.motionMode === 'MEASUREMENT') container.querySelector('#vel-mode-meas')?.click();
      if (action.collisionPreset) {
        container.querySelector(`[data-cpre="${action.collisionPreset}"]`)?.click();
      }
      update();
    },
    getLearningState: () => ({
      subtab: activeSubTab,
      spacetimeMode,
      representationMode: engine.bus.getSnapshot().representationMode || 'MEASUREMENT',
      rapidity: engine.bus.getSnapshot().rapidity || 0,
      lastCollisionInfo,
    }),
    getExplainContext: () => {
      const wantMode = activeSubTab === 'spacetime' && spacetimeMode === 'andromeda' ? 'andromeda' : activeSubTab;
      if (!lastVelExplain || lastVelExplain.mode !== wantMode) return null;
      return { ...lastVelExplain };
    },
    onShow() {
      renderer.resize();
      terrellRenderer.resize();
      andromedaRenderer.resize();
      boostRenderer.resize();
      lightClockRenderer.resize();
      dopplerRenderer.resize();
      collisionRenderer.resize();
      update();
    },
    onHide() {
      lightClockRenderer.pause();
      collisionRenderer.pause();
    },
    onGazetteerChange() {
      update();
    },
    destroy() {
      destroyed = true;
      scheduler.destroy();
      unsubscribeLayers?.();
      unsubscribe();
      adaptive.destroy();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      renderer.destroy();
      terrellRenderer.destroy();
      andromedaRenderer.destroy();
      lightClockRenderer.destroy();
      dopplerRenderer.destroy();
      collisionRenderer.destroy();
      boostRenderer.destroy?.();
    },
  };
}
