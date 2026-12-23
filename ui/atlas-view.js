/**
 * Workspace 1: Atlas (Scientific Earth & Geodesy Instrument).
 * Sub-tabs:
 *  - Explorer & Layers: 3D/2D offline globe, spatial layer toggles, solar Day/Night terminator, light/GPS/height physics
 *  - Coordinates: DD <-> DMS <-> WGS84 Geocentric <-> ECEF XYZ converter, reference surface disclosure & pin intelligence
 *  - Geodesy: WGS84 ellipsoid vs sphere meridian canvas, Somigliana g(phi,h), W0 paradox WHY drawers & 4 Challenges
 *  - Distance & Orbits: 3-model A<->B comparison (WGS84 vs Haversine vs 3D ECEF chord), orbital shells & 4-place matrix
 */

import { decodeWorldCountries } from '../render/projections.js';
import { createGlobeRenderer } from '../render/globe-canvas.js';
import { createGeodesyRenderer } from '../render/geodesy-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';
import { ATLAS_SUBTABS, normalizeAtlasHandoff } from '../core/atlas-handoff.js';
import { listAtlasChallenges, evaluateAtlasChallenge } from '../core/geo/atlas-challenges.js';
import { buildGravityIntentFromAtlas } from '../core/gravity-handoff.js';
import { buildVelocityIntentFromAtlas } from '../core/velocity-handoff.js';
import { buildTransitIntentFromAtlas } from '../core/transit-handoff.js';
import { buildObservatoryIntentFromAtlas } from '../core/observatory-handoff.js';
import { buildCosmosIntentFromAtlas } from '../core/cosmos-handoff.js';
import { buildVerifyIntentFromWorkspace } from '../core/verify-handoff.js';
import { buildAtlasCardSpec } from './atlas-export.js';

export function mountAtlasView(container, { engine, countriesTopo, inspector, toast, onGazetteerChange, exportDialog }) {
  const countriesGeo = decodeWorldCountries(countriesTopo);

  container.innerHTML = `
    <ul class="guide-points">
      <li><strong>Atlas Spatial Instrument:</strong> explore <em>Explorer &amp; Layers</em> (globe, solar terminator, light/GPS/height), <em>Coordinates</em> (DD/DMS/ECEF), <em>Geodesy &amp; Gravity</em> (WGS84 ellipsoid &amp; WHY drawers), or <em>Distance &amp; Orbits</em> (3D chord &amp; 4-place matrix).</li>
    </ul>
    <div id="atlas-handoff-banner" class="scenario-banner" style="display:none;margin-bottom:8px;">
      <div>
        <strong id="atlas-banner-title"></strong>
        <div id="atlas-banner-body" style="font-size:11.5px;margin-top:2px;"></div>
      </div>
      <button type="button" class="btn btn-sm atlas-banner-close" id="atlas-banner-dismiss">Dismiss</button>
    </div>
    <div class="subtab-row" role="tablist" aria-label="Atlas Instrument modules">
      <button type="button" class="subtab-btn active" data-asub="explorer">Explorer</button>
      <button type="button" class="subtab-btn" data-asub="coords">Coordinates</button>
      <button type="button" class="subtab-btn" data-asub="geodesy">Geodesy</button>
      <button type="button" class="subtab-btn" data-asub="compare">Distance &amp; Orbits</button>
    </div>

    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Drag</strong> the globe to rotate; use <strong>+ / &minus; / Home</strong> or scroll wheel to zoom or glide back to Origin (A).</li>
          <li><strong>Tap any pin OR tap anywhere on Earth</strong> to place Destination (B) — zero location permission is ever used.</li>
        </ul>
        <div class="canvas-stage globe-stage">
          <canvas id="atlas-canvas" aria-label="Interactive offline Earth globe and map"></canvas>
          <div class="canvas-overlay-tl">
            <span class="overlay-chip" id="atlas-proj-chip">ORTHOGRAPHIC</span>
            <span class="overlay-chip" id="atlas-layer-chip">LIGHT VS FIBER</span>
            <span class="overlay-chip" id="atlas-solar-chip">SOLAR UTC</span>
          </div>
          <div class="canvas-overlay-bl">
            <span class="overlay-chip" id="atlas-coord-chip">Tap map for WGS84 (φ, λ)</span>
          </div>
          <div class="canvas-overlay-br">
            <button type="button" class="icon-btn" id="atlas-zoom-in" aria-label="Zoom in">+</button>
            <button type="button" class="icon-btn" id="atlas-zoom-out" aria-label="Zoom out">&minus;</button>
            <button type="button" class="icon-btn" id="atlas-reset" aria-label="Reset globe view">&#8962;</button>
          </div>
        </div>
        <p class="muted-note" style="margin-top:6px;">Visual globe uses spherical d3-geo projection for interaction; all distances, chords &amp; gravity metrics compute rigorously on the WGS84 ellipsoid.</p>
      </div>

      <div class="list-stack">
        <!-- SUBTAB 1: EXPLORER & SPATIAL LAYERS -->
        <div id="atlas-panel-explorer" class="list-stack">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Corridor &amp; Projection</h2>
              <span id="atlas-proj-badge-slot"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Origin (A) &amp; Destination (B):</strong> pick any two sites to compute WGS84 geodesics, light/clock deltas, and 3D chords.</li>
              <li><strong>Globe / Equal Earth / Mercator:</strong> compare a 3D orthographic view, equal-area map, and conformal navigation projection.</li>
              <li><strong>Tissot Shield &amp; 50m Map:</strong> orange circles isolate projection stretching (<em>L5 Illustrative</em>); 50m lazy-loads higher-detail borders offline.</li>
            </ul>
            <div class="field-grid">
              <div class="field">
                <label for="atlas-origin">Origin (A)</label>
                <select id="atlas-origin"></select>
              </div>
              <div class="field">
                <label for="atlas-dest">Destination (B)</label>
                <select id="atlas-dest"></select>
              </div>
            </div>
            <div class="pill-row" style="margin-top:10px;" role="group" aria-label="Map projection">
              <button type="button" class="pill-btn active" data-proj="orthographic">Globe</button>
              <button type="button" class="pill-btn" data-proj="equalEarth">Equal Earth</button>
              <button type="button" class="pill-btn" data-proj="mercator">Mercator</button>
              <button type="button" class="pill-btn" id="atlas-tissot-btn">Tissot Shield</button>
              <button type="button" class="pill-btn" id="atlas-50m-btn" title="Lazy-load optional 50m detailed borders (739 KB raw)">50m Map</button>
              <button type="button" class="pill-btn" id="atlas-swap-btn" title="Swap Origin (A) and Destination (B)">Swap A&harr;B</button>
            </div>
            <div id="atlas-tap-card" style="display:none; margin-top:10px;">
              <hr class="divider" />
              <ul class="guide-points" style="margin-top:8px;">
                <li><strong>Custom Tapped Destination:</strong> set its altitude in meters above sea level to check elevation clock shifts, or save permanently to Gazetteer.</li>
              </ul>
              <div class="field-grid">
                <div class="field">
                  <label for="atlas-tap-name">Pin Label</label>
                  <input id="atlas-tap-name" type="text" placeholder="Dropped Pin" />
                </div>
                <div class="field">
                  <label for="atlas-tap-elev">Elevation (m, sea level)</label>
                  <input id="atlas-tap-elev" type="number" step="any" min="-11000" max="100000" value="0" />
                </div>
              </div>
              <div class="btn-row" style="margin-top:8px;">
                <button type="button" class="btn btn-sm btn-primary" id="atlas-tap-save">Save to Gazetteer</button>
                <button type="button" class="btn btn-sm" id="atlas-tap-clear">Clear Custom Pin</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Spatial &amp; Astronomical Layers</h2>
              <span id="atlas-solar-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Toggle Physical vs Geometric Overlays:</strong> borders come from Natural Earth 110m/50m datasets; Tropics/Polar Circles &amp; Day/Night Terminator come from Earth&rsquo;s obliquity and J2000 ephemeris + IAU ERA; Tissot circles are L5 Illustrative only.</li>
              <li><strong>UTC Terminator Control:</strong> step UTC hour around the globe to inspect sunlit vs night hemisphere without guessing timezone DST rules.</li>
            </ul>
            <div class="atlas-layer-grid">
              <label class="atlas-layer-chip">
                <span><input id="atlas-lyr-bound" type="checkbox" checked /> Political Borders</span>
                <span class="atlas-layer-tag">DATASET</span>
              </label>
              <label class="atlas-layer-chip">
                <span><input id="atlas-lyr-ref" type="checkbox" checked /> Equator/Tropics/Poles</span>
                <span class="atlas-layer-tag">GEOM</span>
              </label>
              <label class="atlas-layer-chip">
                <span><input id="atlas-lyr-grid" type="checkbox" checked /> 10&deg; Graticule</span>
                <span class="atlas-layer-tag">GRID</span>
              </label>
              <label class="atlas-layer-chip">
                <span><input id="atlas-lyr-sun" type="checkbox" checked /> Day/Night Terminator</span>
                <span class="atlas-layer-tag">EPHEM</span>
              </label>
              <label class="atlas-layer-chip">
                <span><input id="atlas-lyr-iso" type="checkbox" checked /> 10/20/30ms Cones</span>
                <span class="atlas-layer-tag">LIGHT</span>
              </label>
            </div>
            <div class="field-grid" style="margin-top:8px;align-items:end;">
              <div class="field">
                <label for="atlas-utc-slider">Solar UTC Clock: <span id="atlas-utc-lbl" class="mono">12:00 UTC</span></label>
                <input id="atlas-utc-slider" type="range" min="0" max="1439" step="15" value="720" />
              </div>
              <div class="btn-row">
                <button type="button" class="btn btn-sm" id="atlas-utc-now">Sync Live UTC</button>
              </div>
            </div>
            <div id="atlas-solar-summary" class="muted-note" style="margin-top:6px;"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Active Physics Layer</h2>
              <button type="button" class="btn btn-sm btn-primary" id="atlas-replay-btn">Replay Pulse</button>
            </div>
            <ul class="guide-points">
              <li><strong>Light vs Fiber:</strong> compares WGS84 vacuum light (<span class="mono">c</span>), silica fiber (<span class="mono">~0.67c</span>), spherical Haversine, and 3D chord.</li>
              <li><strong>GPS Drift:</strong> toggle Einstein OFF/ON and slide days to inspect uncorrected ranging error in the top-right true-scale inset.</li>
              <li><strong>Height &amp; Spin:</strong> compares gravitational altitude clock shift (<span class="mono">g&Delta;h/c&sup2;</span>) separately from latitude rotation speed.</li>
            </ul>
            <div class="pill-row" role="group" aria-label="Physics layer">
              <button type="button" class="pill-btn active-exact active" data-layer="light">Light vs Fiber</button>
              <button type="button" class="pill-btn" data-layer="gps">GPS Drift</button>
              <button type="button" class="pill-btn" data-layer="height">Height &amp; Spin</button>
            </div>
            <div id="atlas-gps-controls" style="display:none; margin-top:10px;">
              <div class="pill-row" style="margin-bottom:8px;">
                <button type="button" class="pill-btn active active-warn" id="atlas-einstein-off">Einstein OFF (Uncorrected)</button>
                <button type="button" class="pill-btn" id="atlas-einstein-on">Einstein ON (Calibrated)</button>
              </div>
              <div class="field">
                <label for="atlas-gps-days">Accumulation: <span id="atlas-gps-days-label" class="mono">1 day</span></label>
                <input id="atlas-gps-days" type="range" min="1" max="30" step="1" value="1" />
              </div>
            </div>
            <div class="metric-grid" id="atlas-metrics" style="margin-top:10px;"></div>
            <div id="atlas-callout" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:10px;">
              <button type="button" class="btn btn-sr" id="atlas-send-velocity">&rarr; Open in Velocity</button>
              <button type="button" class="btn" id="atlas-send-gravity">&rarr; Compare in Gravity</button>
              <button type="button" class="btn" id="atlas-send-transit">&rarr; Transit</button>
              <button type="button" class="btn" id="atlas-send-obs">&rarr; Observatory</button>
              <button type="button" class="btn" id="atlas-send-cosmos">&rarr; Cosmos</button>
              <button type="button" class="btn" id="atlas-send-timeflow">&rarr; Timeflow</button>
              <button type="button" class="btn" id="atlas-send-verify">&rarr; Verify Audit</button>
              <button type="button" class="btn btn-primary" id="atlas-export-card">Export 1080×1920 Card</button>
            </div>
          </div>
        </div>

        <!-- SUBTAB 2: COORDINATE INSTRUMENT & PIN INTELLIGENCE -->
        <div id="atlas-panel-coords" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Geographic Coordinate Instrument (WGS84 &harr; ECEF)</h2>
              <span id="atlas-coord-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Manual Entry (Decimal Degrees or DMS):</strong> switch format below to edit Destination (B) coordinates offline with zero GPS permission, apply to globe, or save permanently to your Gazetteer.</li>
              <li><strong>Geodetic (&phi;) vs Geocentric (&psi;):</strong> plumb-line vertical on an oblate Earth diverges from Earth&rsquo;s center vector by up to <span class="mono">11.545&prime;</span> (~21 km) near 45&deg; latitude.</li>
              <li><strong>Height Surface Disclosure:</strong> selects whether elevation is treated as WGS84 ellipsoidal <span class="mono">h</span> or approximate Mean Sea Level <span class="mono">H</span> (long-wavelength EGM96 deg&le;4 undulation <span class="mono">N</span> shown in Geodesy Lab; full EGM2008 grid omitted offline).</li>
            </ul>
            <div class="pill-row" style="margin-bottom:8px;">
              <button type="button" class="pill-btn active active-exact" data-coordfmt="dd">Decimal Degrees (&deg;)</button>
              <button type="button" class="pill-btn" data-coordfmt="dms">DMS (&deg; &prime; &Prime;)</button>
              <select id="atlas-coord-ref" style="min-width:190px;">
                <option value="msl-approx">Ref: Orthometric MSL (≈ h, EGM N omitted)</option>
                <option value="ellipsoidal">Ref: WGS84 Ellipsoidal Height h</option>
              </select>
            </div>
            <div id="atlas-dd-wrap" class="field-grid">
              <div class="field">
                <label for="atlas-coord-lat">Latitude &phi; (&minus;90..90&deg;)</label>
                <input id="atlas-coord-lat" type="number" step="0.0001" min="-90" max="90" value="40.7128" />
              </div>
              <div class="field">
                <label for="atlas-coord-lon">Longitude &lambda; (&minus;180..180&deg;)</label>
                <input id="atlas-coord-lon" type="number" step="0.0001" min="-180" max="180" value="-74.006" />
              </div>
              <div class="field">
                <label for="atlas-coord-elev">Altitude (m)</label>
                <input id="atlas-coord-elev" type="number" step="any" min="-11000" max="100000" value="10" />
              </div>
            </div>
            <div id="atlas-dms-wrap" style="display:none;" class="list-stack">
              <div class="field">
                <label>Latitude DMS (Deg / Min / Sec / N-S)</label>
                <div class="atlas-dms-grid">
                  <input id="atlas-dms-lat-d" type="number" min="0" max="90" step="1" value="40" aria-label="Lat deg" />
                  <input id="atlas-dms-lat-m" type="number" min="0" max="59" step="1" value="42" aria-label="Lat min" />
                  <input id="atlas-dms-lat-s" type="number" min="0" max="59.999" step="0.01" value="46.08" aria-label="Lat sec" />
                  <select id="atlas-dms-lat-h" aria-label="Lat hemisphere"><option value="N">N</option><option value="S">S</option></select>
                </div>
              </div>
              <div class="field">
                <label>Longitude DMS (Deg / Min / Sec / E-W)</label>
                <div class="atlas-dms-grid">
                  <input id="atlas-dms-lon-d" type="number" min="0" max="180" step="1" value="74" aria-label="Lon deg" />
                  <input id="atlas-dms-lon-m" type="number" min="0" max="59" step="1" value="0" aria-label="Lon min" />
                  <input id="atlas-dms-lon-s" type="number" min="0" max="59.999" step="0.01" value="21.6" aria-label="Lon sec" />
                  <select id="atlas-dms-lon-h" aria-label="Lon hemisphere"><option value="W">W</option><option value="E">E</option></select>
                </div>
              </div>
            </div>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm btn-primary" id="atlas-coord-apply">Plot on Globe (Dest B)</button>
              <button type="button" class="btn btn-sm" id="atlas-coord-copy-a">Copy from Origin (A)</button>
              <button type="button" class="btn btn-sm" id="atlas-coord-save">Save Pin to Gazetteer</button>
              <button type="button" class="btn btn-sm" id="atlas-coord-export">Export Coordinate Card</button>
            </div>
            <div class="metric-grid" id="atlas-coord-metrics" style="margin-top:10px;"></div>
            <div class="callout" id="atlas-coord-callout" style="margin-top:8px;"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Location &amp; Pin Scientific Intelligence (A &amp; B)</h2>
            </div>
            <ul class="guide-points">
              <li><strong>Structured Site Profiles:</strong> inspects local gravity, rotational spin, orbital zenith delay, and provenance source for Origin (A) and active Destination (B), plus observatory/gravity shortcuts.</li>
            </ul>
            <div id="atlas-pin-intel" class="list-stack"></div>
          </div>
        </div>

        <!-- SUBTAB 3: EARTH GEOMETRY, GEODESY & CHALLENGES -->
        <div id="atlas-panel-geodesy" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Earth Ellipsoid Geometry &amp; Gravity Lab</h2>
              <span id="atlas-geodesy-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>48&times; Flattening Exaggeration (L5 Illustrative):</strong> real WGS84 flattening (<span class="mono">f = 1/298.257</span>) is too subtle to see by eye; this cross-section magnifies the equatorial bulge so Geodetic Normal (&phi;) vs Geocentric Radius (&psi;) diverge visibly.</li>
              <li><strong>Tap or slide Latitude &amp; Altitude:</strong> explore how gravity <span class="mono">g(&phi;, h)</span> and vertical clock sensitivity shift from Equator (<span class="mono">9.780 m/s&sup2;</span>) to Pole (<span class="mono">9.832 m/s&sup2;</span>).</li>
            </ul>
            <div class="canvas-stage geodesy-stage pan-y-stage">
              <canvas id="atlas-geodesy-canvas" aria-label="Exaggerated WGS84 ellipsoid vs mean sphere cross-section"></canvas>
            </div>
            <div class="field-grid" style="margin-top:10px;">
              <div class="field">
                <label for="atlas-geo-lat">Probe Latitude &phi;: <span id="atlas-geo-lat-lbl" class="mono">45.0°</span></label>
                <input id="atlas-geo-lat" type="range" min="-90" max="90" step="0.5" value="45" />
              </div>
              <div class="field">
                <label for="atlas-geo-alt">Probe Altitude h: <span id="atlas-geo-alt-lbl" class="mono">0 m</span></label>
                <input id="atlas-geo-alt" type="range" min="-11000" max="50000" step="50" value="0" />
              </div>
            </div>
            <div class="pill-row" style="margin-top:6px;">
              <button type="button" class="pill-btn" data-geopreset="eq">Equator (0&deg;)</button>
              <button type="button" class="pill-btn" data-geopreset="origin">Origin (A)</button>
              <button type="button" class="pill-btn" data-geopreset="45">45&deg; Max &phi;&minus;&psi;</button>
              <button type="button" class="pill-btn" data-geopreset="pole">North Pole (90&deg;)</button>
              <button type="button" class="pill-btn" data-geopreset="everest">Everest (8,849 m)</button>
            </div>
            <div class="metric-grid" id="atlas-geodesy-metrics" style="margin-top:10px;"></div>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm btn-primary" id="atlas-geo-export">Export Geodesy Card</button>
              <button type="button" class="btn btn-sm" id="atlas-geo-gravity">&rarr; Test Altitude in Gravity</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Geodesy &amp; Relativity WHY Drawers</h2>
            </div>
            <ul class="guide-points">
              <li><strong>Tap any drawer</strong> to inspect why reference surfaces, geodesics, and geoid clocks behave counter-intuitively.</li>
            </ul>
            <div class="list-stack">
              <details class="eq-details">
                <summary>WHY: Geodetic (&phi;) vs Geocentric (&psi;) Latitude (&le; 11.545&prime;)</summary>
                <div class="eq-body">On an oblate spheroid, plumb-line gravity points perpendicular to the local tangent plane rather than straight to Earth&rsquo;s center: <span class="mono">tan(&psi;) = (1 &minus; e&sup2;)&thinsp;tan(&phi;)</span> at <span class="mono">h = 0</span>. Near 45&deg;, vertical deviates by ~11.55 arcminutes (~21.4 km along the surface)!</div>
              </details>
              <details class="eq-details">
                <summary>WHY: Ellipsoidal Geodesic vs Great-Circle Sphere (Haversine)</summary>
                <div class="eq-body">Earth&rsquo;s equatorial semi-major axis (<span class="mono">6,378.137 km</span>) is <span class="mono">21.385 km</span> wider than its polar radius (<span class="mono">6,356.752 km</span>). Treating Earth as a single <span class="mono">6,371 km</span> sphere introduces up to <span class="mono">0.3–0.5%</span> distance error (~15–50 km on global routes).</div>
              </details>
              <details class="eq-details">
                <summary>WHY: Equator &amp; Pole Sea-Level Clocks Tick Identically (Geoid W<sub>0</sub>)</summary>
                <div class="eq-body">An equatorial clock moves at <span class="mono">465.1 m/s</span> (SR time dilation), yet Earth&rsquo;s centrifugal bulge lifts the Equator <span class="mono">21.4 km</span> shallower in the gravity well (GR speed-up). By definition of equipotential <span class="mono">W<sub>0</sub> = 62,636,853.4 m&sup2;/s&sup2;</span>, those two effects cancel everywhere at mean sea level!</div>
              </details>
              <details class="eq-details">
                <summary>WHY: Orthometric Mean Sea Level (H) &ne; Ellipsoidal Height (h)</summary>
                <div class="eq-body">GPS natively solves <span class="mono">h</span> above the smooth mathematical WGS84 ellipsoid, whereas topographic elevations measure <span class="mono">H</span> above the gravity-sculpted ocean geoid (<span class="mono">h = H + N</span>). Geoid undulation <span class="mono">N</span> swings from <span class="mono">&minus;106 m</span> south of India to <span class="mono">+85 m</span> near Iceland.</div>
              </details>
            </div>
          </div>

          <details class="card eq-details" id="atlas-challenges-card">
            <summary>Quick Geodesy &amp; Spatial Challenges (Predict-First &middot; 4 Live Checks)</summary>
            <div class="eq-body">
              <ul class="guide-points" style="margin-bottom:8px;">
                <li><strong>Predict first:</strong> tap an answer to test intuition against WGS84 &amp; Somigliana math computed live by <span class="mono">core/geo/</span>.</li>
              </ul>
              <div class="list-stack" id="atlas-challenges-list"></div>
            </div>
          </details>
        </div>

        <!-- SUBTAB 4: 3D COMPARISON, ORBITAL SHELLS & MULTI-PLACE MATRIX -->
        <div id="atlas-panel-compare" class="list-stack" style="display:none;">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">3D Distance, Bearing &amp; Assumption Comparator (A &harr; B)</h2>
              <span id="atlas-compare-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Three distinct geometries:</strong> contrasts <em>WGS84 Ellipsoid Surface</em> (&lt;1 mm model), <em>Mean-Sphere Haversine</em>, and exact <em>3D ECEF Euclidean Chord</em> passing straight through Earth&rsquo;s interior, plus forward vs reverse azimuths.</li>
            </ul>
            <div class="metric-grid" id="atlas-compare-3d"></div>
            <div class="callout" id="atlas-compare-assumptions" style="margin-top:8px;"></div>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm btn-primary" id="atlas-cmp-export">Export 3D Compare Card</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Earth-to-Space Orbital Reference</h2>
              <span id="atlas-orbit-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Compare your site against real orbits (ISS / GPS / GEO):</strong> draws the ground track &amp; satellite horizon visibility cone on Earth and computes zenith/limb lag, Kepler period, and net orbital clock drift.</li>
            </ul>
            <div class="field">
              <label for="atlas-orbit-sel">Orbital Reference Shell</label>
              <select id="atlas-orbit-sel"></select>
            </div>
            <div class="metric-grid" id="atlas-orbit-metrics" style="margin-top:8px;"></div>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm" id="atlas-orbit-timeflow">&rarr; Track Earth / ISS in Timeflow</button>
            </div>
          </div>

          <div class="card" id="atlas-matrix-card">
            <div class="card-header">
              <h2 class="card-title">Multi-Place Comparison Matrix (vs Origin A)</h2>
              <span id="atlas-matrix-badge"></span>
            </div>
            <ul class="guide-points">
              <li><strong>Compare up to 4 locations at once:</strong> contrasts WGS84 ellipsoidal distance, 3D ECEF chord, light-travel lag, &Delta;h, clock delta, and spin speed vs Origin (A).</li>
            </ul>
            <div class="pill-row" style="margin-bottom:8px;">
              <button type="button" class="pill-btn" data-mpreset="everest-london">Everest &amp; London</button>
              <button type="button" class="pill-btn" data-mpreset="deadsea-alma">Dead Sea &amp; ALMA</button>
              <button type="button" class="pill-btn" data-mpreset="cern-ligo">CERN &amp; LIGO</button>
            </div>
            <div class="field-grid" style="margin-bottom:10px;">
              <div class="field">
                <label for="atlas-cmp-c">Comparison Slot C</label>
                <select id="atlas-cmp-c"></select>
              </div>
              <div class="field">
                <label for="atlas-cmp-d">Comparison Slot D</label>
                <select id="atlas-cmp-d"></select>
              </div>
            </div>
            <div class="matrix-table-wrap">
              <table class="matrix-table" aria-label="Multi-location physics comparison">
                <thead>
                  <tr>
                    <th>Location vs A</th>
                    <th>WGS84 Dist</th>
                    <th>3D Chord</th>
                    <th>Light 1-Way</th>
                    <th>Δh (m)</th>
                    <th>Clock Δt</th>
                    <th>Spin Δv</th>
                  </tr>
                </thead>
                <tbody id="atlas-matrix-body"></tbody>
              </table>
            </div>
            <div class="btn-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm" id="atlas-matrix-export">Export Matrix JSON</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Terrestrial-to-Cosmic Scale Bridge</h2>
            </div>
            <ul class="guide-points">
              <li><strong>Anchor Earth inside spacetime:</strong> see how many orders of magnitude separate your WGS84 ground corridor from Moon echoes, AU ephemerides, and extragalactic horizons.</li>
            </ul>
            <div id="atlas-scale-links" class="list-stack"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  const handoffBanner = container.querySelector('#atlas-handoff-banner');
  const bannerTitle = container.querySelector('#atlas-banner-title');
  const bannerBody = container.querySelector('#atlas-banner-body');
  const subtabPanels = {
    explorer: container.querySelector('#atlas-panel-explorer'),
    coords: container.querySelector('#atlas-panel-coords'),
    geodesy: container.querySelector('#atlas-panel-geodesy'),
    compare: container.querySelector('#atlas-panel-compare'),
  };

  const canvas = container.querySelector('#atlas-canvas');
  const geodesyCanvas = container.querySelector('#atlas-geodesy-canvas');
  const originSel = container.querySelector('#atlas-origin');
  const destSel = container.querySelector('#atlas-dest');
  const projChip = container.querySelector('#atlas-proj-chip');
  const layerChip = container.querySelector('#atlas-layer-chip');
  const solarChip = container.querySelector('#atlas-solar-chip');
  const coordChip = container.querySelector('#atlas-coord-chip');
  const tissotBtn = container.querySelector('#atlas-tissot-btn');
  const map50mBtn = container.querySelector('#atlas-50m-btn');
  const replayBtn = container.querySelector('#atlas-replay-btn');
  const gpsControls = container.querySelector('#atlas-gps-controls');
  const gpsDaysInput = container.querySelector('#atlas-gps-days');
  const gpsDaysLabel = container.querySelector('#atlas-gps-days-label');
  const einsteinOffBtn = container.querySelector('#atlas-einstein-off');
  const einsteinOnBtn = container.querySelector('#atlas-einstein-on');
  const metricsEl = container.querySelector('#atlas-metrics');
  const calloutEl = container.querySelector('#atlas-callout');
  const projBadgeSlot = container.querySelector('#atlas-proj-badge-slot');
  const tapCard = container.querySelector('#atlas-tap-card');
  const tapNameInput = container.querySelector('#atlas-tap-name');
  const tapElevInput = container.querySelector('#atlas-tap-elev');
  const tapSaveBtn = container.querySelector('#atlas-tap-save');
  const tapClearBtn = container.querySelector('#atlas-tap-clear');

  const lyrBound = container.querySelector('#atlas-lyr-bound');
  const lyrRef = container.querySelector('#atlas-lyr-ref');
  const lyrGrid = container.querySelector('#atlas-lyr-grid');
  const lyrSun = container.querySelector('#atlas-lyr-sun');
  const lyrIso = container.querySelector('#atlas-lyr-iso');
  const utcSlider = container.querySelector('#atlas-utc-slider');
  const utcLbl = container.querySelector('#atlas-utc-lbl');
  const solarBadgeEl = container.querySelector('#atlas-solar-badge');
  const solarSummaryEl = container.querySelector('#atlas-solar-summary');

  const ddWrap = container.querySelector('#atlas-dd-wrap');
  const dmsWrap = container.querySelector('#atlas-dms-wrap');
  const coordRefSel = container.querySelector('#atlas-coord-ref');
  const coordLatIn = container.querySelector('#atlas-coord-lat');
  const coordLonIn = container.querySelector('#atlas-coord-lon');
  const coordElevIn = container.querySelector('#atlas-coord-elev');
  const dmsLatD = container.querySelector('#atlas-dms-lat-d');
  const dmsLatM = container.querySelector('#atlas-dms-lat-m');
  const dmsLatS = container.querySelector('#atlas-dms-lat-s');
  const dmsLatH = container.querySelector('#atlas-dms-lat-h');
  const dmsLonD = container.querySelector('#atlas-dms-lon-d');
  const dmsLonM = container.querySelector('#atlas-dms-lon-m');
  const dmsLonS = container.querySelector('#atlas-dms-lon-s');
  const dmsLonH = container.querySelector('#atlas-dms-lon-h');
  const coordBadgeEl = container.querySelector('#atlas-coord-badge');
  const coordMetricsEl = container.querySelector('#atlas-coord-metrics');
  const coordCalloutEl = container.querySelector('#atlas-coord-callout');
  const pinIntelEl = container.querySelector('#atlas-pin-intel');

  const geoLatInput = container.querySelector('#atlas-geo-lat');
  const geoAltInput = container.querySelector('#atlas-geo-alt');
  const geoLatLbl = container.querySelector('#atlas-geo-lat-lbl');
  const geoAltLbl = container.querySelector('#atlas-geo-alt-lbl');
  const geodesyBadgeEl = container.querySelector('#atlas-geodesy-badge');
  const geodesyMetricsEl = container.querySelector('#atlas-geodesy-metrics');
  const challengesListEl = container.querySelector('#atlas-challenges-list');

  const compareBadgeEl = container.querySelector('#atlas-compare-badge');
  const compare3dEl = container.querySelector('#atlas-compare-3d');
  const compareAssumptionsEl = container.querySelector('#atlas-compare-assumptions');
  const orbitSel = container.querySelector('#atlas-orbit-sel');
  const orbitBadgeEl = container.querySelector('#atlas-orbit-badge');
  const orbitMetricsEl = container.querySelector('#atlas-orbit-metrics');
  const cmpCSel = container.querySelector('#atlas-cmp-c');
  const cmpDSel = container.querySelector('#atlas-cmp-d');
  const matrixBadgeEl = container.querySelector('#atlas-matrix-badge');
  const matrixBodyEl = container.querySelector('#atlas-matrix-body');
  const scaleLinksEl = container.querySelector('#atlas-scale-links');

  let activeSub = 'explorer';
  let lastIntentSeq = 0;
  let projMode = 'orthographic';
  let showTissot = false;
  let use50m = false;
  let countries50mGeo = null;
  let showBoundaries = true;
  let showGrid = true;
  let showRefLines = true;
  let showTerminator = true;
  let showIsochrones = true;
  let layer = 'light';
  let gpsDays = 1;
  let gpsEinsteinOff = true;
  let droppedDest = null;
  let selectedOrbitId = 'orb-iss';
  let cmpCId = 'np-everest';
  let cmpDId = 'gb-london';

  let coordFormat = 'dd'; // 'dd' | 'dms'
  let coordSurfaceRef = 'msl-approx';
  let probeLat = 45;
  let probeAlt_m = 0;

  // Deterministic fixed UTC baseline unless Sync Live UTC or Timeflow handoff sets live clock
  const nowUtc = new Date();
  let utcBaseDate = {
    year: nowUtc.getUTCFullYear(),
    month: nowUtc.getUTCMonth() + 1,
    day: nowUtc.getUTCDate(),
  };
  let utcMinutes = nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes();
  utcSlider.value = String(utcMinutes);

  let cachedSolarKey = '';
  let cachedSolarRes = null;
  let cachedCosmoKey = '';
  let cachedCosmoGly = null;
  let isUpdating = false;
  const challengeChoices = {};

  const ORBIT_META = {
    'orb-iss': { inclinationDeg: 51.6, shortTag: 'ISS' },
    'orb-gps': { inclinationDeg: 55.0, shortTag: 'GPS' },
    'orb-geo': { inclinationDeg: 0.0, shortTag: 'GEO' },
  };

  const renderer = createGlobeRenderer(canvas, countriesGeo, {
    onSelectEntry(entry) {
      const snap = engine.bus.getSnapshot();
      if (entry.id === snap.originId) {
        toast(`${entry.name} is already Origin (A)`);
        return;
      }
      if (entry.id !== 'custom-tap-pin') droppedDest = null;
      engine.bus.publish({ destId: entry.id, destLabel: null, altB_m: entry.elevation_m });
      coordChip.textContent = `${entry.name}: ${entry.lat.toFixed(4)}°, ${entry.lon.toFixed(4)}°`;
      toast(`Destination set to ${entry.name}`);
      if (layer === 'light') renderer.replayPulse();
    },
    onTapCoordinates({ lat, lon }) {
      const label = `Pin (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;
      droppedDest = {
        id: 'custom-tap-pin',
        name: label,
        region: 'Map Tap',
        country: 'Custom',
        kind: 'custom',
        lat,
        lon,
        elevation_m: Number.isFinite(Number(tapElevInput.value)) ? Number(tapElevInput.value) : 0,
      };
      tapNameInput.value = label;
      tapElevInput.value = String(droppedDest.elevation_m);
      coordChip.textContent = `Pin: ${lat.toFixed(4)}°, ${lon.toFixed(4)}°`;
      engine.bus.publish({ destId: droppedDest.id, destLabel: droppedDest.name, altB_m: droppedDest.elevation_m });
      toast(`Dropped pin at ${lat.toFixed(2)}°, ${lon.toFixed(2)}°`);
      if (layer === 'light') renderer.replayPulse();
    },
    onHoverCoordinates(coords) {
      if (coords) {
        coordChip.textContent = `${coords.lat.toFixed(2)}°, ${coords.lon.toFixed(2)}°`;
      }
    },
  });

  const geodesyRenderer = createGeodesyRenderer(geodesyCanvas, {
    onSelectLat(nextLat) {
      probeLat = Math.max(-90, Math.min(90, nextLat));
      geoLatInput.value = String(probeLat);
      updateGeodesySection();
    },
  });

  function setSubTab(sub) {
    activeSub = ATLAS_SUBTABS.includes(sub) ? sub : 'explorer';
    container.querySelectorAll('[data-asub]').forEach((b) => {
      const on = b.dataset.asub === activeSub;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    for (const [k, el] of Object.entries(subtabPanels)) {
      if (el) el.style.display = k === activeSub ? 'flex' : 'none';
    }
    if (activeSub === 'geodesy') {
      geodesyRenderer.resize();
      updateGeodesySection();
    }
    renderer.resize();
  }

  function showHandoffBanner(norm) {
    if (!handoffBanner || !norm) return;
    bannerTitle.textContent = norm.contextLabel || `Linked from ${norm.sourceWorkspace}`;
    bannerBody.textContent = norm.caveatNote || norm.provenance || '';
    handoffBanner.style.display = 'flex';
  }

  function getUtcObject() {
    const hr = Math.floor(utcMinutes / 60) % 24;
    const min = Math.floor(utcMinutes % 60);
    return {
      year: utcBaseDate.year,
      month: utcBaseDate.month,
      day: utcBaseDate.day,
      hour: hr,
      minute: min,
      second: 0,
    };
  }

  function getSubsolarCached(origin) {
    const u = getUtcObject();
    const key = `${u.year}-${u.month}-${u.day}-${u.hour}-${u.minute}|${origin?.lat?.toFixed(2) ?? ''}|${origin?.lon?.toFixed(2) ?? ''}`;
    if (cachedSolarKey === key && cachedSolarRes) return cachedSolarRes;
    cachedSolarKey = key;
    cachedSolarRes = engine.geo.solarSubsolarPoint({
      utcEpoch: u,
      siteLat: origin?.lat ?? null,
      siteLon: origin?.lon ?? null,
    });
    return cachedSolarRes;
  }

  function populateSelects() {
    const surfaceEntries = engine.gazetteer.list().filter((e) => e.kind !== 'orbit');
    const snap = engine.bus.getSnapshot();
    const home = engine.gazetteer.getHomeCity();

    let originId = surfaceEntries.some((e) => e.id === snap.originId) ? snap.originId : home?.id;
    let destId;
    if (droppedDest && snap.destId === droppedDest.id) {
      destId = droppedDest.id;
    } else {
      destId = surfaceEntries.some((e) => e.id === snap.destId && e.id !== originId)
        ? snap.destId
        : surfaceEntries.find((e) => e.id !== originId)?.id;
    }

    const baseOptions = surfaceEntries
      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.country)})</option>`)
      .join('');
    originSel.innerHTML = baseOptions;
    destSel.innerHTML = droppedDest
      ? `${baseOptions}<option value="${escapeHtml(droppedDest.id)}">${escapeHtml(droppedDest.name)} (Tapped Pin)</option>`
      : baseOptions;
    if (originId) originSel.value = originId;
    if (destId) destSel.value = destId;

    const orbitEntries = engine.gazetteer.list().filter((e) => e.kind === 'orbit');
    orbitSel.innerHTML = `<option value="none">None (Surface Paths Only)</option>${orbitEntries
      .map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.name)} (${Math.round(o.elevation_m / 1000)} km)</option>`)
      .join('')}`;
    if (selectedOrbitId !== 'none' && !orbitEntries.some((o) => o.id === selectedOrbitId)) {
      selectedOrbitId = 'none';
    }
    orbitSel.value = selectedOrbitId;

    if (!surfaceEntries.some((e) => e.id === cmpCId)) {
      cmpCId = surfaceEntries.find((e) => e.id !== originId && e.id !== destId)?.id ?? surfaceEntries[0]?.id ?? '';
    }
    if (!surfaceEntries.some((e) => e.id === cmpDId)) {
      cmpDId = surfaceEntries.find((e) => e.id !== originId && e.id !== cmpCId)?.id ?? surfaceEntries[0]?.id ?? '';
    }
    cmpCSel.innerHTML = baseOptions;
    cmpDSel.innerHTML = baseOptions;
    if (cmpCId) cmpCSel.value = cmpCId;
    if (cmpDId) cmpDSel.value = cmpDId;

    return { originId, destId, surfaceEntries, orbitEntries };
  }

  function appendMetricCards(targetEl, label, valueText, subText, valueClass, resultObj) {
    const box = document.createElement('div');
    box.className = 'metric-box';
    const top = document.createElement('div');
    top.className = 'metric-top';
    const lbl = document.createElement('span');
    lbl.className = 'metric-label';
    lbl.textContent = label;
    top.appendChild(lbl);
    if (resultObj) top.appendChild(inspector.makeBadgeButton(resultObj, label));
    const val = document.createElement('div');
    val.className = `metric-value ${valueClass || ''}`;
    val.textContent = valueText;
    const sub = document.createElement('div');
    sub.className = 'metric-sub';
    sub.textContent = subText;
    box.append(top, val, sub);
    targetEl.appendChild(box);
  }

  function syncCoordInputsFromSite(site) {
    if (!site) return;
    coordLatIn.value = String(site.lat.toFixed(4));
    coordLonIn.value = String(site.lon.toFixed(4));
    coordElevIn.value = String(site.elevation_m ?? 0);
    const latD = engine.geo.decimalToDms(site.lat, true);
    const lonD = engine.geo.decimalToDms(site.lon, false);
    dmsLatD.value = String(latD.deg);
    dmsLatM.value = String(latD.min);
    dmsLatS.value = latD.sec.toFixed(2);
    dmsLatH.value = latD.hemi;
    dmsLonD.value = String(lonD.deg);
    dmsLonM.value = String(lonD.min);
    dmsLonS.value = lonD.sec.toFixed(2);
    dmsLonH.value = lonD.hemi;
  }

  function buildPinIntelCard(tag, site) {
    const ecef = engine.geo.geodeticToGeocentricAndEcef({
      lat: site.lat,
      lon: site.lon,
      height_m: site.elevation_m ?? 0,
      surfaceRef: coordSurfaceRef,
    }).value;
    const som = engine.gr.somiglianaGravity(site.lat, Math.max(-12000, Math.min(50000, site.elevation_m ?? 0))).value;
    const issLink = engine.geo.orbitalLinkGeometry(site.elevation_m ?? 0, 6779000).value;
    const box = document.createElement('div');
    box.className = 'atlas-site-box';
    box.innerHTML = `
      <div class="bench-top">
        <span class="bench-title">${escapeHtml(tag)}: ${escapeHtml(site.name)} (${escapeHtml(site.country || 'Custom')})</span>
        <span class="overlay-chip">${escapeHtml((site.kind || 'site').toUpperCase())}</span>
      </div>
      <div class="muted-note mono" style="margin-top:4px;">
        φ ${ecef.latDms.formatted} · λ ${ecef.lonDms.formatted} · h=${(site.elevation_m ?? 0).toFixed(0)} m
      </div>
      <div class="muted-note mono" style="margin-top:2px;">
        g(φ,h)=${som.localG_ms2.toFixed(4)} m/s² · spin=${ecef.oblateSpinSpeed_ms.toFixed(1)} m/s · ISS zenith ${(issLink.zenithLight_s * 1000).toFixed(2)} ms
      </div>
      <div class="muted-note" style="margin-top:3px;">Source: ${escapeHtml(site.source || 'User map pin')}</div>
      <div class="btn-row" style="margin-top:6px;">
        <button type="button" class="btn btn-sm" data-pinobs="${escapeHtml(site.id)}">&rarr; Observatory Sky Anchor</button>
        <button type="button" class="btn btn-sm" data-pingrav="${escapeHtml(site.id)}">&rarr; Gravity Altitude Check</button>
      </div>
    `;
    box.querySelector('[data-pinobs]').addEventListener('click', () => {
      engine.bus.publish({
        activeWorkspace: 'observatory',
        observatoryIntent: buildObservatoryIntentFromAtlas({
          siteName: site.name,
          latDeg: site.lat,
          lonDeg: site.lon,
          elevation_m: site.elevation_m ?? 0,
        }),
      });
    });
    box.querySelector('[data-pingrav]').addEventListener('click', () => {
      engine.bus.publish({
        activeWorkspace: 'gravity',
        gravityIntent: buildGravityIntentFromAtlas({
          altA_m: 0,
          altB_m: site.elevation_m ?? 0,
          labelA: 'Geoid W0',
          labelB: site.name,
        }),
      });
    });
    return box;
  }

  function updateCoordinatesSection(origin, dest) {
    const profileRes = engine.geo.geodeticToGeocentricAndEcef({
      lat: dest.lat,
      lon: dest.lon,
      height_m: dest.elevation_m ?? 0,
      surfaceRef: coordSurfaceRef,
    });
    const p = profileRes.value;
    coordBadgeEl.innerHTML = '';
    coordBadgeEl.appendChild(inspector.makeBadgeButton(profileRes, `WGS84 Coordinates: ${dest.name}`));

    coordMetricsEl.innerHTML = '';
    appendMetricCards(
      coordMetricsEl,
      'Geodetic (φ, λ)',
      `${p.latDeg.toFixed(4)}°, ${p.lonDeg.toFixed(4)}°`,
      `${p.latDms.formatted} · 0.0001° ≈ 11.1 m`,
      'exact',
      profileRes,
    );
    appendMetricCards(
      coordMetricsEl,
      'Geocentric ψ (Sphere)',
      `${p.geocentricLatDeg.toFixed(4)}°`,
      `φ − ψ = ${p.geodeticMinusGeocentricArcmin >= 0 ? '+' : ''}${p.geodeticMinusGeocentricArcmin.toFixed(3)}′ (${(p.geodeticMinusGeocentricDeg * 111.195).toFixed(2)} km)`,
      'sr',
      profileRes,
    );
    appendMetricCards(
      coordMetricsEl,
      '3D ECEF (X, Y, Z)',
      `r=${(p.geocentricRadius_m / 1000).toFixed(2)} km`,
      `(${(p.x_m / 1000).toFixed(1)}, ${(p.y_m / 1000).toFixed(1)}, ${(p.z_m / 1000).toFixed(1)}) km`,
      '',
      profileRes,
    );
    appendMetricCards(
      coordMetricsEl,
      'Curvature Radii',
      `ν=${(p.primeVerticalRadius_m / 1000).toFixed(2)} km`,
      `ρ=${(p.meridionalRadius_m / 1000).toFixed(2)} km · Oblate v=${p.oblateSpinSpeed_ms.toFixed(1)} m/s`,
      'gr',
      profileRes,
    );
    coordCalloutEl.className = 'callout';
    coordCalloutEl.innerHTML = `<strong>Reference Surface (${escapeHtml(coordSurfaceRef)}):</strong> ${escapeHtml(p.heightCaveat)}`;

    pinIntelEl.innerHTML = '';
    pinIntelEl.append(buildPinIntelCard('Origin (A)', origin), buildPinIntelCard('Destination (B)', dest));
  }

  function updateGeodesySection() {
    geoLatLbl.textContent = `${probeLat.toFixed(1)}°`;
    geoAltLbl.textContent = `${probeAlt_m.toFixed(0)} m`;

    const clampedAlt = Math.max(-12000, Math.min(50000, probeAlt_m));
    const ecefRes = engine.geo.geodeticToGeocentricAndEcef({ lat: probeLat, lon: 0, height_m: clampedAlt });
    const somRes = engine.gr.somiglianaGravity(probeLat, clampedAlt);
    const e = ecefRes.value;
    const s = somRes.value;

    geodesyBadgeEl.innerHTML = '';
    geodesyBadgeEl.appendChild(inspector.makeBadgeButton(somRes, 'WGS84 Geodesy & Somigliana g(φ,h)'));

    geodesyMetricsEl.innerHTML = '';
    appendMetricCards(
      geodesyMetricsEl,
      'Somigliana g(φ, h)',
      `${s.localG_ms2.toFixed(5)} m/s²`,
      `Sea-level γ0=${s.gamma0_ms2.toFixed(5)} m/s² · Slope +${s.clockSensitivityPer100m_nsDay.toFixed(4)} ns/d/100m`,
      'gr',
      somRes,
    );
    appendMetricCards(
      geodesyMetricsEl,
      'Plumb Offset (φ − ψ)',
      `${e.geodeticMinusGeocentricArcmin.toFixed(3)}′`,
      `Geocentric ψ=${e.geocentricLatDeg.toFixed(4)}° · r=${(e.geocentricRadius_m / 1000).toFixed(2)} km`,
      'exact',
      ecefRes,
    );
    appendMetricCards(
      geodesyMetricsEl,
      'Oblate Spin & Centrifugal',
      `${e.oblateSpinSpeed_ms.toFixed(2)} m/s`,
      `a_cent=${(e.centrifugalAccel_ms2 * 1000).toFixed(2)} mm/s² (cancels on W0 geoid)`,
      'sr',
      ecefRes,
    );
    appendMetricCards(
      geodesyMetricsEl,
      'WGS84 Reference Ellipsoid',
      `1/f = ${e.wgs84InvFlattening}`,
      `a=${(e.wgs84SemiMajor_m / 1000).toFixed(3)} km · b=${(e.wgs84SemiMinor_m / 1000).toFixed(3)} km (a−b=21.385 km)`,
      '',
      ecefRes,
    );
    if (engine.geo.estimateGeoidUndulation) {
      const nRes = engine.geo.estimateGeoidUndulation({ lat: probeLat, lon: 0 });
      appendMetricCards(
        geodesyMetricsEl,
        'EGM96 Geoid N (deg≤4)',
        `${nRes.value.undulation_m >= 0 ? '+' : ''}${nRes.value.undulation_m.toFixed(1)} m`,
        `Lon 0° long-wavelength estimate (n≤4 vs full 2190-deg EGM2008)`,
        'gr',
        nRes,
      );
    }

    geodesyRenderer.setState({
      latDeg: probeLat,
      geocentricLatDeg: e.geocentricLatDeg,
      offsetArcmin: e.geodeticMinusGeocentricArcmin,
      gamma0_ms2: s.gamma0_ms2,
      spin_ms: e.oblateSpinSpeed_ms,
      height_m: clampedAlt,
    });
  }

  function renderChallenges() {
    if (!challengesListEl) return;
    challengesListEl.innerHTML = '';
    for (const ch of listAtlasChallenges()) {
      const box = document.createElement('div');
      box.className = 'bench-row';
      const chosen = challengeChoices[ch.id] ?? null;
      const evalRes = chosen ? evaluateAtlasChallenge(engine, ch.id, chosen) : null;
      box.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(ch.title)}</span>
          ${evalRes ? `<span class="overlay-chip" style="color:${evalRes.value.correct ? 'var(--color-exact)' : 'var(--color-warn)'};">${evalRes.value.correct ? 'PASS' : 'REVIEW'}</span>` : ''}
        </div>
        <div class="muted-note" style="margin:4px 0 6px;">${escapeHtml(ch.prompt)}</div>
        <div class="pill-row"></div>
        ${evalRes ? `<div class="callout ${evalRes.value.correct ? 'exact' : 'warn'}" style="margin-top:6px;"><strong>${escapeHtml(evalRes.value.computedSummary)}</strong><br/>${escapeHtml(evalRes.value.explanation)}</div>` : ''}
      `;
      const row = box.querySelector('.pill-row');
      for (const opt of ch.choices) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `pill-btn ${chosen === opt.id ? (opt.id === ch.correctId ? 'active active-exact' : 'active active-warn') : ''}`;
        b.textContent = opt.label;
        b.addEventListener('click', () => {
          challengeChoices[ch.id] = opt.id;
          renderChallenges();
        });
        row.appendChild(b);
      }
      challengesListEl.appendChild(box);
    }
  }

  function buildComparisonRows(origin, dest, surfaceEntries) {
    const targets = [dest];
    for (const id of [cmpCId, cmpDId]) {
      const candidate = surfaceEntries.find((e) => e.id === id);
      if (candidate && !targets.some((t) => t.id === candidate.id)) {
        targets.push(candidate);
      }
    }
    const rotA = engine.geo.earthRotationSpeedAtLat(origin.lat).value;
    const gA = engine.gr.somiglianaGravity(origin.lat, Math.max(-12000, Math.min(50000, origin.elevation_m))).value.gamma0_ms2;
    return targets.map((t) => {
      const cmp = engine.geo.compareLocations3D(origin, t, { surfaceRef: coordSurfaceRef });
      const light = engine.journeys.lightTravelTime(cmp.value.surfaceGeodesic_m);
      const gT = engine.gr.somiglianaGravity(t.lat, Math.max(-12000, Math.min(50000, t.elevation_m))).value.gamma0_ms2;
      const dh = t.elevation_m - origin.elevation_m;
      const gMean = Math.abs(dh) <= 50000 ? 0.5 * (gA + gT) : engine.constants.g0.value;
      const hDelta = engine.gr.evaluateHeightClockDelta({ altA_m: origin.elevation_m, altB_m: t.elevation_m, g_ms2: gMean });
      const rotT = engine.geo.earthRotationSpeedAtLat(t.lat).value;
      return {
        entry: t,
        cmp,
        light,
        hDelta,
        dh,
        spinDiff_ms: rotT - rotA,
        gSurface_ms2: gT,
      };
    });
  }

  function updateScaleLinks(origin, cmpVal) {
    const surfM = Math.max(1000, cmpVal.surfaceGeodesic_m);
    const moonM = 384400000;
    const auM = engine.constants.AU.value;
    const c = engine.constants.c.value;
    const snap = engine.bus.getSnapshot();
    const z = Number(snap.cosmoRedshift ?? 1);
    const mId = snap.cosmoModelId || 'planck-2018';
    const cKey = `${mId}|${z.toFixed(4)}`;
    if (cachedCosmoKey !== cKey || cachedCosmoGly === null) {
      cachedCosmoKey = cKey;
      const presetObj = engine.cosmology.getPreset?.(mId) ?? {};
      cachedCosmoGly = engine.cosmology.cosmologicalDistances(z, presetObj).value.comovingDistance_Gly;
    }
    const cosmoM = cachedCosmoGly * 1e9 * engine.constants.ly.value;
    scaleLinksEl.innerHTML = `
      <div class="bench-row">
        <div class="bench-top"><span class="bench-title">Earth Route (${escapeHtml(origin.name)}) &rarr; Moon &rarr; AU &rarr; Cosmos (z=${z.toFixed(2)})</span></div>
        <div class="muted-note mono" style="margin-top:4px;">
          Route: ${(surfM / 1000).toFixed(1)} km (${(surfM / c * 1000).toFixed(2)} ms) · Moon: ${(moonM / surfM).toFixed(1)}&times; further (2.56 s RT) · 1 AU: ${(auM / surfM).toExponential(2)}&times; · D_C(z=${z.toFixed(1)}): ${cachedCosmoGly.toFixed(2)} Gly (${(cosmoM / surfM).toExponential(2)}&times;)
        </div>
        <div class="btn-row" style="margin-top:6px;">
          <button type="button" class="btn btn-sm" id="atlas-scale-transit">&rarr; Deep Space Transit</button>
          <button type="button" class="btn btn-sm" id="atlas-scale-cosmos">&rarr; Cosmos Distances</button>
        </div>
      </div>
    `;
    scaleLinksEl.querySelector('#atlas-scale-transit').addEventListener('click', () => {
      engine.bus.publish({
        activeWorkspace: 'transit',
        transitIntent: buildTransitIntentFromAtlas({
          originName: origin.name,
          destName: 'Moon / Interplanetary',
          distance_m: surfM,
          pingMode: 'moon',
        }),
      });
    });
    scaleLinksEl.querySelector('#atlas-scale-cosmos').addEventListener('click', () => {
      engine.bus.publish({
        activeWorkspace: 'cosmos',
        cosmosIntent: buildCosmosIntentFromAtlas({ siteName: origin.name, distance_m: surfM }),
      });
    });
  }

  function update() {
    if (isUpdating) return;
    isUpdating = true;
    try {
      updateInner();
    } finally {
      isUpdating = false;
    }
  }

  function updateInner() {
    const { originId, destId, surfaceEntries, orbitEntries } = populateSelects();
    const origin = engine.gazetteer.getById(originId);
    const dest = droppedDest && destId === droppedDest.id ? droppedDest : engine.gazetteer.getById(destId);
    if (!origin || !dest) return;

    tapCard.style.display = droppedDest && dest.id === droppedDest.id ? 'block' : 'none';

    const cmpRes = engine.geo.compareLocations3D(origin, dest, { surfaceRef: coordSurfaceRef });
    const cmpVal = cmpRes.value;
    const vincentyRes = engine.geo.ellipsoidalDistanceVincenty(origin, dest);
    const vInfo = vincentyRes.value;
    const paths = engine.geo.lightPathComparison(origin, dest).value;
    const arcRes = engine.geo.interpolateGreatCircle(origin, dest, 48);
    const gpsRes = engine.gr.gpsClockComparison();
    const driftRes = engine.geo.gpsDriftRadius(gpsRes.value.netUsPerDay, gpsDays);
    const somA = engine.gr.somiglianaGravity(origin.lat, Math.max(-12000, Math.min(50000, origin.elevation_m)));
    const somB = engine.gr.somiglianaGravity(dest.lat, Math.max(-12000, Math.min(50000, dest.elevation_m)));
    const rawDh = dest.elevation_m - origin.elevation_m;
    const hShiftRes = engine.gr.evaluateHeightClockDelta({
      altA_m: origin.elevation_m,
      altB_m: dest.elevation_m,
      g_ms2: Math.abs(rawDh) <= 50000 ? 0.5 * (somA.value.gamma0_ms2 + somB.value.gamma0_ms2) : engine.constants.g0.value,
    });
    const dh = hShiftRes.value.deltaH_m;
    const rotARes = engine.geo.earthRotationSpeedAtLat(origin.lat);
    const rotBRes = engine.geo.earthRotationSpeedAtLat(dest.lat);

    const solarRes = getSubsolarCached(origin);
    const sol = solarRes.value;
    utcLbl.textContent = `${sol.utcIso.slice(11, 16)} UTC (${sol.utcIso.slice(0, 10)})`;
    solarChip.textContent = showTerminator
      ? `SOLAR δ=${sol.solarDeclinationDeg >= 0 ? '+' : ''}${sol.solarDeclinationDeg.toFixed(1)}° · ${sol.siteIsDay ? 'DAY' : 'NIGHT'} @ A`
      : 'SOLAR OFF';
    solarBadgeEl.innerHTML = '';
    solarBadgeEl.appendChild(inspector.makeBadgeButton(solarRes, 'Solar Terminator & Subsolar Point'));
    solarSummaryEl.innerHTML = `Subsolar point: <span class="mono">${sol.subsolarLatDeg.toFixed(2)}°, ${sol.subsolarLonDeg.toFixed(2)}°</span> &middot; At ${escapeHtml(origin.name)}: solar elevation <span class="mono">${sol.siteSolarElevDeg.toFixed(1)}°</span> (${sol.siteIsDay ? 'Daylight' : 'Night hemisphere'}). Geometric point-Sun terminator (omits ~0.83° atmospheric twilight).`;

    // Publish exact WGS84 geodesic distance cleanly to shared Experiment Bus
    const snap = engine.bus.getSnapshot();
    const nextDestLabel = droppedDest && dest.id === droppedDest.id ? droppedDest.name : null;
    if (
      snap.originId !== origin.id ||
      snap.destId !== dest.id ||
      snap.destLabel !== nextDestLabel ||
      Math.abs(snap.distance_m - cmpVal.surfaceGeodesic_m) > 1 ||
      snap.altB_m !== dest.elevation_m
    ) {
      engine.bus.publish({
        originId: origin.id,
        destId: dest.id,
        destLabel: nextDestLabel,
        distance_m: cmpVal.surfaceGeodesic_m,
        altA_m: origin.elevation_m,
        altB_m: dest.elevation_m,
      });
    }

    // Projection misconception badge
    projBadgeSlot.innerHTML = '';
    if (showTissot) {
      projBadgeSlot.appendChild(
        inspector.makeBadgeButton(
          engine.accuracy.createScienceResult({
            value: 5,
            unit: 'deg',
            tier: engine.accuracy.ACCURACY_TIERS.EDUCATIONAL_VISUAL,
            model: 'tissot-indicatrix-5deg',
            validRange: 'Global equal-radius spherical circles projected onto 2D',
            approximationNote: 'Reveals pure cartographic distortion (e.g. Mercator polar blow-up) so it is never confused with relativity.',
            sourceRef: 'd3-geo spherical circle projection',
            representation: engine.accuracy.REPRESENTATIONS.GEOMETRIC,
            exaggerationFactor: 1,
          }),
          'Tissot Projection Shield',
        ),
      );
    }

    projChip.textContent =
      projMode === 'orthographic' ? 'ORTHOGRAPHIC' : projMode === 'equalEarth' ? 'EQUAL EARTH' : 'MERCATOR';
    layerChip.textContent = layer === 'light' ? 'LIGHT VS FIBER' : layer === 'gps' ? 'GPS DRIFT' : 'HEIGHT & SPIN';
    replayBtn.style.display = layer === 'light' ? 'inline-flex' : 'none';
    gpsControls.style.display = layer === 'gps' ? 'block' : 'none';
    gpsDaysLabel.textContent = gpsDays === 1 ? '1 day' : `${gpsDays} days`;

    metricsEl.innerHTML = '';
    calloutEl.innerHTML = '';

    if (layer === 'light') {
      const vLightRes = engine.journeys.lightTravelTime(vInfo.distance_m);
      const fiberRes = engine.journeys.fiberTravelTime(vInfo.distance_m);
      appendMetricCards(
        metricsEl,
        'WGS84 Geodesic',
        `${(vInfo.distance_m / 1000).toFixed(2)} km`,
        `Azimuth ${vInfo.forwardAzimuthDeg.toFixed(1)}° · ${vInfo.ellipsoidDelta_m >= 0 ? '+' : ''}${(vInfo.ellipsoidDelta_m / 1000).toFixed(2)} km vs sphere`,
        '',
        vincentyRes,
      );
      appendMetricCards(
        metricsEl,
        'Vacuum Light (WGS84)',
        `${(vLightRes.value * 1000).toFixed(3)} ms`,
        `Haversine: ${(paths.arcLight_s * 1000).toFixed(3)} ms`,
        'exact',
        vLightRes,
      );
      appendMetricCards(
        metricsEl,
        'Silica Fiber (~0.67c)',
        `${(fiberRes.value * 1000).toFixed(2)} ms`,
        'Excludes routers & slack',
        'sr',
        fiberRes,
      );
      appendMetricCards(
        metricsEl,
        '3D ECEF Chord',
        `${(cmpVal.euclidean3DLight_s * 1000).toFixed(3)} ms`,
        `${(cmpVal.euclidean3D_m / 1000).toFixed(2)} km straight interior tunnel`,
        'warn',
        cmpRes,
      );
      calloutEl.innerHTML = `<div class="callout exact"><strong>WGS84 Ellipsoid vs Sphere &amp; 3D Chord:</strong> Earth&rsquo;s oblate bulge shifts surface distance by <strong>${vInfo.ellipsoidDelta_m >= 0 ? '+' : ''}${(vInfo.ellipsoidDelta_m / 1000).toFixed(2)} km</strong> (<span class="mono">${vInfo.ellipsoidDeltaPct.toFixed(3)}%</span>) vs mean sphere, while the straight 3D ECEF chord cuts <strong>${(cmpVal.surfaceMinus3D_m / 1000).toFixed(1)} km</strong> through Earth&rsquo;s interior. Teal dot = light (<span class="mono">c</span>); Cyan = fiber.</div>`;
    } else if (layer === 'gps') {
      appendMetricCards(metricsEl, 'GR Potential Gain', `+${gpsRes.value.grUsPerDay.toFixed(3)} us/d`, 'Weaker gravity at 26,560 km', 'gr', gpsRes);
      appendMetricCards(metricsEl, 'SR Velocity Loss', `${gpsRes.value.srUsPerDay.toFixed(3)} us/d`, `${gpsRes.value.orbitalSpeed_ms.toFixed(0)} m/s orbital speed`, 'sr', gpsRes);
      appendMetricCards(
        metricsEl,
        'Net Clock Drift',
        `+${gpsRes.value.netUsPerDay.toFixed(3)} us/d`,
        `Factory offset: +${gpsRes.value.factoryCompensatedUsPerDay.toFixed(3)} us/d`,
        gpsEinsteinOff ? 'warn' : 'exact',
        gpsRes,
      );
      appendMetricCards(
        metricsEl,
        `${gpsDays}d Range Error`,
        gpsEinsteinOff ? `${(driftRes.value.radius_m / 1000).toFixed(2)} km` : 'Compensated',
        gpsEinsteinOff ? 'c * dt single-range error' : 'Atomic clocks pre-tuned',
        gpsEinsteinOff ? 'warn' : 'exact',
        driftRes,
      );
      calloutEl.innerHTML = `<div class="callout ${gpsEinsteinOff ? 'warn' : 'exact'}">${
        gpsEinsteinOff
          ? `<strong>Einstein OFF:</strong> Without the <span class="mono">10.22999999543 MHz</span> factory tuning, clock error adds <strong>11.56 km/day</strong>. See the true-scale local inset top-right on the map.`
          : `<strong>Einstein ON:</strong> Factory frequency offset cancels <span class="mono">+38.575 us/d</span> against the rotating geoid <span class="mono">W0</span>. (*Residual real-world accuracy also depends on atmosphere & satellite geometry.)`
      }</div>`;
    } else {
      appendMetricCards(metricsEl, 'Elevation Delta', `${dh >= 0 ? '+' : ''}${dh.toFixed(2)} m`, `${origin.name} (${origin.elevation_m}m) -> ${dest.name} (${dest.elevation_m}m)`, '', hShiftRes);
      appendMetricCards(metricsEl, 'Clock Rate (B vs A)', `${hShiftRes.value.nsPerDay >= 0 ? '+' : ''}${hShiftRes.value.nsPerDay.toFixed(3)} ns/d`, `${hShiftRes.value.nsPerYear >= 0 ? '+' : ''}${hShiftRes.value.nsPerYear.toFixed(1)} ns/year`, 'gr', hShiftRes);
      appendMetricCards(metricsEl, `Spin @ ${origin.name}`, `${rotARes.value.toFixed(1)} m/s`, `Somigliana g=${somA.value.gamma0_ms2.toFixed(4)} m/s²`, 'sr', somA);
      appendMetricCards(metricsEl, `Spin @ ${dest.name}`, `${rotBRes.value.toFixed(1)} m/s`, `Somigliana g=${somB.value.gamma0_ms2.toFixed(4)} m/s²`, 'sr', somB);
      const escA = engine.gr.orbitalAndEscapeProfile(engine.constants.R_earth_eq.value + Math.max(0, origin.elevation_m));
      appendMetricCards(metricsEl, `Escape Speed @ ${origin.name}`, `${(escA.value.escapeSpeed_ms / 1000).toFixed(2)} km/s`, `v_circ ${(escA.value.circularSpeed_ms / 1000).toFixed(2)} km/s · (v_esc/c)²=${escA.value.compactnessRatio.toExponential(2)}`, 'gr', escA);
      calloutEl.innerHTML = `<div class="callout gr"><strong>Geoid Paradox &amp; Somigliana g(&phi;):</strong> Sea-level clocks on geoid <span class="mono">W0</span> tick identically globally despite differing rotation speed, while local WGS84 gravity (<span class="mono">${somA.value.gamma0_ms2.toFixed(4)}</span> vs <span class="mono">${somB.value.gamma0_ms2.toFixed(4)} m/s²</span>) governs vertical clock sensitivity (<span class="mono">g·Δh/c²</span>).</div>`;
    }

    // Update Subtab 2 (Coordinates & Pin Intelligence)
    syncCoordInputsFromSite(dest);
    updateCoordinatesSection(origin, dest);

    // Update Subtab 3 (Geodesy & Gravity + Challenges)
    updateGeodesySection();
    renderChallenges();

    // Update Subtab 4: 3D Compare
    compareBadgeEl.innerHTML = '';
    compareBadgeEl.appendChild(inspector.makeBadgeButton(cmpRes, `3D Comparison: ${origin.name} <-> ${dest.name}`));
    compare3dEl.innerHTML = '';
    appendMetricCards(
      compare3dEl,
      'WGS84 Surface Geodesic',
      `${(cmpVal.surfaceGeodesic_m / 1000).toFixed(2)} km`,
      `Sphere: ${(cmpVal.sphericalHaversine_m / 1000).toFixed(2)} km (${cmpVal.ellipsoidDelta_m >= 0 ? '+' : ''}${(cmpVal.ellipsoidDelta_m / 1000).toFixed(2)} km)`,
      'exact',
      cmpRes,
    );
    appendMetricCards(
      compare3dEl,
      'Exact 3D ECEF Chord',
      `${(cmpVal.euclidean3D_m / 1000).toFixed(2)} km`,
      `Saves ${(cmpVal.surfaceMinus3D_m / 1000).toFixed(1)} km · Max depth ${(cmpVal.midpointDepthBelowEllipsoid_m / 1000).toFixed(0)} km`,
      'sr',
      cmpRes,
    );
    appendMetricCards(
      compare3dEl,
      'Coordinate & Elevation Δ',
      `Δφ ${cmpVal.deltaLatDeg >= 0 ? '+' : ''}${cmpVal.deltaLatDeg.toFixed(2)}° · Δλ ${cmpVal.deltaLonDeg >= 0 ? '+' : ''}${cmpVal.deltaLonDeg.toFixed(2)}°`,
      `Δh = ${cmpVal.deltaHeight_m >= 0 ? '+' : ''}${cmpVal.deltaHeight_m.toFixed(0)} m · Center θ = ${cmpVal.geocentricAngleDeg.toFixed(2)}°`,
      '',
      cmpRes,
    );
    appendMetricCards(
      compare3dEl,
      'Forward ↔ Reverse Bearing',
      `${cmpVal.forwardAzimuthDeg.toFixed(1)}° → ${cmpVal.reverseAzimuthDeg.toFixed(1)}°`,
      `3D chord light: ${(cmpVal.euclidean3DLight_s * 1000).toFixed(3)} ms vs surf ${(cmpVal.geodesicLight_s * 1000).toFixed(3)} ms`,
      'gr',
      cmpRes,
    );
    compareAssumptionsEl.className = 'callout';
    compareAssumptionsEl.innerHTML = `<strong>Assumptions:</strong> ${cmpVal.usedSphericalFallback ? 'Antipodal fallback to spherical Haversine (~0.5% accuracy); 3D ECEF chord remains exact.' : 'WGS84 surface geodesic solved via Vincenty (1e-12 rad, <1 mm ellipsoid math excluding relief).'} Reverse bearing differs from Forward &plusmn; 180° due to meridian convergence on curved Earth.`;

    // Earth-to-Space Orbital Shell Telemetry
    const activeOrbitEntry = orbitEntries.find((o) => o.id === selectedOrbitId) ?? null;
    orbitBadgeEl.innerHTML = '';
    orbitMetricsEl.innerHTML = '';
    let globeOrbitObj = null;
    if (activeOrbitEntry) {
      const linkRes = engine.geo.orbitalLinkGeometry(origin.elevation_m, activeOrbitEntry.orbital_radius_m);
      const clkRes = engine.gr.orbitalClockBreakdown({
        orbitalRadius_m: activeOrbitEntry.orbital_radius_m,
        orbitalSpeed_ms: activeOrbitEntry.orbital_speed_ms,
        referencePotential_m2s2: engine.constants.W0_geoid.value,
        mu_m3s2: engine.constants.GM_earth.value,
        referenceLabel: 'IAG 2015 rotating geoid W0',
      });
      const orbPeriodMin = (2 * Math.PI * Math.sqrt(activeOrbitEntry.orbital_radius_m ** 3 / engine.constants.GM_earth.value)) / 60;
      const meta = ORBIT_META[activeOrbitEntry.id] ?? { inclinationDeg: 0, shortTag: 'SAT' };
      globeOrbitObj = {
        ...activeOrbitEntry,
        inclinationDeg: meta.inclinationDeg,
        shortTag: meta.shortTag,
        horizonAngleDeg: linkRes.value.maxHorizonAngleDeg,
        phaseLonDeg: origin.lon,
      };
      orbitBadgeEl.appendChild(inspector.makeBadgeButton(clkRes, `${activeOrbitEntry.name} vs ${origin.name}`));
      appendMetricCards(
        orbitMetricsEl,
        'Zenith Light Lag',
        `${(linkRes.value.zenithLight_s * 1000).toFixed(2)} ms`,
        `Overhead: ${(linkRes.value.zenithRange_m / 1000).toFixed(0)} km (Horizon ${(linkRes.value.limbLight_s * 1000).toFixed(2)} ms)`,
        'exact',
        linkRes,
      );
      appendMetricCards(
        orbitMetricsEl,
        'Orbit Clock vs W0',
        `${clkRes.value.netUsPerDay >= 0 ? '+' : ''}${clkRes.value.netUsPerDay.toFixed(3)} us/d`,
        `GR ${clkRes.value.grUsPerDay >= 0 ? '+' : ''}${clkRes.value.grUsPerDay.toFixed(2)} · SR ${clkRes.value.srUsPerDay.toFixed(2)} · Period ${orbPeriodMin.toFixed(1)} min`,
        clkRes.value.netUsPerDay >= 0 ? 'gr' : 'sr',
        clkRes,
      );
    }

    // Multi-Place Comparison Matrix
    const matrixRows = buildComparisonRows(origin, dest, surfaceEntries);
    matrixBadgeEl.innerHTML = '';
    matrixBadgeEl.appendChild(inspector.makeBadgeButton(vincentyRes, 'WGS84 Multi-Place Comparison'));
    matrixBodyEl.innerHTML = matrixRows
      .map(
        (r) => `
      <tr>
        <td><strong>${escapeHtml(r.entry.name)}</strong></td>
        <td class="mono">${(r.cmp.value.surfaceGeodesic_m / 1000).toFixed(1)} km</td>
        <td class="mono">${(r.cmp.value.euclidean3D_m / 1000).toFixed(1)} km</td>
        <td class="mono" style="color:var(--color-exact);">${(r.light.value * 1000).toFixed(2)} ms</td>
        <td class="mono">${r.dh >= 0 ? '+' : ''}${r.dh.toFixed(0)} m</td>
        <td class="mono" style="color:var(--color-gr);">${r.hDelta.value.nsPerDay >= 0 ? '+' : ''}${r.hDelta.value.nsPerDay.toFixed(2)} ns/d</td>
        <td class="mono" style="color:var(--color-sr);">${r.spinDiff_ms >= 0 ? '+' : ''}${r.spinDiff_ms.toFixed(1)} m/s</td>
      </tr>`,
      )
      .join('');

    updateScaleLinks(origin, cmpVal);

    renderer.setState({
      mode: projMode,
      showBoundaries,
      showGrid,
      showRefLines,
      showTerminator,
      showIsochrones,
      showTissot,
      subsolar: { lat: sol.subsolarLatDeg, lon: sol.subsolarLonDeg },
      layer,
      entries: surfaceEntries,
      homeId: engine.gazetteer.getHomeCity()?.id,
      origin,
      dest,
      arcPoints: arcRes.value,
      lightDuration_s: vInfo.distance_m / engine.constants.c.value,
      fiberDuration_s: vInfo.distance_m / (engine.constants.fiber_speed_fraction.value * engine.constants.c.value),
      gpsDriftRadius_m: driftRes.value.radius_m,
      gpsDriftDays: gpsDays,
      gpsEinsteinOff,
      activeOrbit: globeOrbitObj,
    });
  }

  async function handleCardExport() {
    try {
      const origin = engine.gazetteer.getById(originSel.value);
      const dest = droppedDest && destSel.value === droppedDest.id ? droppedDest : engine.gazetteer.getById(destSel.value);
      if (!origin || !dest) return;
      const vincenty = engine.geo.ellipsoidalDistanceVincenty(origin, dest).value;
      const cmp3D = engine.geo.compareLocations3D(origin, dest, { surfaceRef: coordSurfaceRef }).value;
      const gps = engine.gr.gpsClockComparison().value;
      const hShift = engine.gr.evaluateHeightClockDelta({ altA_m: origin.elevation_m, altB_m: dest.elevation_m }).value;
      const rotA = engine.geo.earthRotationSpeedAtLat(origin.lat).value;
      const coordProfile = engine.geo.geodeticToGeocentricAndEcef({
        lat: dest.lat,
        lon: dest.lon,
        height_m: dest.elevation_m ?? 0,
        surfaceRef: coordSurfaceRef,
      }).value;
      const clampedAlt = Math.max(-12000, Math.min(50000, probeAlt_m));
      const pGeo = engine.geo.geodeticToGeocentricAndEcef({ lat: probeLat, lon: 0, height_m: clampedAlt }).value;
      const sGeo = engine.gr.somiglianaGravity(probeLat, clampedAlt).value;
      const activeOrbit = selectedOrbitId !== 'none' ? engine.gazetteer.getById(selectedOrbitId) : null;

      const cardSpec = buildAtlasCardSpec({
        activeSub,
        layer,
        origin,
        dest,
        vincenty,
        cmp3D,
        gps,
        gpsDays,
        hShift,
        rotA,
        coordProfile,
        geodesyState: {
          latDeg: probeLat,
          localG_ms2: sGeo.localG_ms2,
          clockSensitivityPer100m_nsDay: sGeo.clockSensitivityPer100m_nsDay,
          offsetArcmin: pGeo.geodeticMinusGeocentricArcmin,
        },
        activeOrbit,
        c_ms: engine.constants.c.value,
      });

      const info = await exportVerticalCardPng({
        ...cardSpec,
        exporter: exportDialog ? (opts) => exportDialog.exportFile(opts) : null,
      });
      if (info.method === 'download') {
        toast(`Exported ${info.width}×${info.height} PNG (${Math.round(info.bytes / 1024)} KB)`);
      }
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    }
  }

  function applyCoordinatesFromForm({ save = false } = {}) {
    try {
      let lat;
      let lon;
      if (coordFormat === 'dms') {
        lat = engine.geo.dmsToDecimal({
          deg: Number(dmsLatD.value),
          min: Number(dmsLatM.value),
          sec: Number(dmsLatS.value),
          hemi: dmsLatH.value,
        }, true);
        lon = engine.geo.dmsToDecimal({
          deg: Number(dmsLonD.value),
          min: Number(dmsLonM.value),
          sec: Number(dmsLonS.value),
          hemi: dmsLonH.value,
        }, false);
      } else {
        lat = Number(coordLatIn.value);
        lon = Number(coordLonIn.value);
      }
      const elev = Number(coordElevIn.value);
      const check = engine.geo.geodeticToGeocentricAndEcef({
        lat,
        lon,
        height_m: elev,
        surfaceRef: coordSurfaceRef,
      }).value;
      const label = `Coord (${check.latDeg.toFixed(2)}°, ${check.lonDeg.toFixed(2)}°)`;

      if (save) {
        const id = `custom-coord-${Date.now().toString(36).slice(-5)}`;
        const saved = engine.gazetteer.addCustomEntry({
          id,
          name: label,
          region: 'Coordinate Instrument',
          country: 'Custom',
          kind: 'custom',
          lat: check.latDeg,
          lon: check.lonDeg,
          elevation_m: check.height_m,
          source: `Manual WGS84 (${coordSurfaceRef})`,
        });
        droppedDest = null;
        engine.bus.publish({ destId: saved.id, destLabel: null, altB_m: saved.elevation_m });
        onGazetteerChange?.();
        renderer.focusOn(saved.lon, saved.lat);
        toast(`Saved "${saved.name}" to Gazetteer`);
        return;
      }

      droppedDest = {
        id: 'custom-tap-pin',
        name: label,
        region: 'Coordinate Instrument',
        country: 'Custom',
        kind: 'custom',
        lat: check.latDeg,
        lon: check.lonDeg,
        elevation_m: check.height_m,
        source: `Manual WGS84 (${coordSurfaceRef})`,
      };
      tapNameInput.value = label;
      tapElevInput.value = String(check.height_m);
      engine.bus.publish({ destId: droppedDest.id, destLabel: droppedDest.name, altB_m: droppedDest.elevation_m });
      renderer.focusOn(droppedDest.lon, droppedDest.lat);
      toast(`Plotted ${check.latDeg.toFixed(4)}°, ${check.lonDeg.toFixed(4)}°`);
    } catch (err) {
      toast(err.message);
    }
  }

  function applyNormalizedHandoff(rawIntent) {
    const norm = normalizeAtlasHandoff(rawIntent);
    if (!norm || norm.seq <= lastIntentSeq) return;
    lastIntentSeq = norm.seq;

    if (norm.projMode) projMode = norm.projMode;
    if (norm.layer && ['light', 'gps', 'height'].includes(norm.layer)) {
      layer = norm.layer;
      container.querySelectorAll('[data-layer]').forEach((b) => {
        b.classList.remove('active', 'active-exact', 'active-gr', 'active-warn');
        if (b.dataset.layer === layer) {
          b.classList.add('active', layer === 'light' ? 'active-exact' : layer === 'gps' ? 'active-warn' : 'active-gr');
        }
      });
    }
    if (norm.showTerminator !== null) {
      showTerminator = norm.showTerminator;
      lyrSun.checked = showTerminator;
    }
    if (norm.utcUnixMs !== null) {
      const d = new Date(norm.utcUnixMs);
      utcBaseDate = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
      utcMinutes = d.getUTCHours() * 60 + d.getUTCMinutes();
      utcSlider.value = String(utcMinutes);
    }
    if (norm.orbitId) {
      selectedOrbitId = norm.orbitId;
    }
    if (norm.probeLat !== null) {
      probeLat = norm.probeLat;
      geoLatInput.value = String(probeLat);
    }
    if (norm.probeAlt_m !== null) {
      probeAlt_m = Math.max(-11000, Math.min(50000, norm.probeAlt_m));
      geoAltInput.value = String(probeAlt_m);
    }
    if (norm.siteId && engine.gazetteer.getById(norm.siteId)) {
      const s = engine.gazetteer.getById(norm.siteId);
      if (s && s.kind !== 'orbit') {
        const snap = engine.bus.getSnapshot();
        if (snap.originId !== s.id) {
          droppedDest = null;
          engine.bus.publish({ destId: s.id, destLabel: null, altB_m: s.elevation_m });
        }
        renderer.focusOn(s.lon, s.lat);
      }
    } else if (norm.lat !== null && norm.lon !== null) {
      const h = norm.elevation_m ?? 0;
      const lbl = `Pin (${norm.lat.toFixed(2)}°, ${norm.lon.toFixed(2)}°)`;
      droppedDest = {
        id: 'custom-tap-pin',
        name: lbl,
        region: 'Handoff Pin',
        country: 'Custom',
        kind: 'custom',
        lat: norm.lat,
        lon: norm.lon,
        elevation_m: h,
      };
      tapNameInput.value = lbl;
      tapElevInput.value = String(h);
      engine.bus.publish({ destId: droppedDest.id, destLabel: lbl, altB_m: h });
      renderer.focusOn(norm.lon, norm.lat);
    }
    setSubTab(norm.targetSub || 'explorer');
    showHandoffBanner(norm);
    update();
  }

  // Event bindings
  container.querySelectorAll('[data-asub]').forEach((btn) => {
    btn.addEventListener('click', () => setSubTab(btn.dataset.asub));
  });
  container.querySelector('#atlas-banner-dismiss').addEventListener('click', () => {
    handoffBanner.style.display = 'none';
  });

  originSel.addEventListener('change', () => {
    const e = engine.gazetteer.getById(originSel.value);
    if (!e) return;
    engine.bus.publish({ originId: e.id, altA_m: e.elevation_m });
    renderer.focusOn(e.lon, e.lat);
    if (layer === 'light') renderer.replayPulse();
  });

  destSel.addEventListener('change', () => {
    if (droppedDest && destSel.value === droppedDest.id) {
      engine.bus.publish({ destId: droppedDest.id, destLabel: droppedDest.name, altB_m: droppedDest.elevation_m });
      return;
    }
    const e = engine.gazetteer.getById(destSel.value);
    if (!e) return;
    droppedDest = null;
    engine.bus.publish({ destId: e.id, destLabel: null, altB_m: e.elevation_m });
    if (layer === 'light') renderer.replayPulse();
  });

  tapElevInput.addEventListener('input', () => {
    if (!droppedDest) return;
    const val = Number(tapElevInput.value);
    if (!Number.isFinite(val)) return;
    droppedDest.elevation_m = val;
    update();
  });

  tapNameInput.addEventListener('input', () => {
    if (!droppedDest) return;
    droppedDest.name = tapNameInput.value.trim() || `Pin (${droppedDest.lat.toFixed(2)}°, ${droppedDest.lon.toFixed(2)}°)`;
  });

  tapSaveBtn.addEventListener('click', () => {
    if (!droppedDest) return;
    try {
      const name = tapNameInput.value.trim() || droppedDest.name;
      const elev = Number(tapElevInput.value);
      const id = `custom-tap-${Date.now().toString(36).slice(-5)}`;
      const saved = engine.gazetteer.addCustomEntry({
        id,
        name,
        region: 'Map Tap',
        country: 'Custom',
        kind: 'custom',
        lat: droppedDest.lat,
        lon: droppedDest.lon,
        elevation_m: Number.isFinite(elev) ? elev : 0,
      });
      droppedDest = null;
      engine.bus.publish({ destId: saved.id, destLabel: null, altB_m: saved.elevation_m });
      onGazetteerChange?.();
      toast(`Saved "${saved.name}" to Gazetteer`);
    } catch (err) {
      toast(err.message);
    }
  });

  tapClearBtn.addEventListener('click', () => {
    droppedDest = null;
    const fallback = engine.gazetteer.list().find((e) => e.kind !== 'orbit' && e.id !== originSel.value);
    if (fallback) {
      engine.bus.publish({ destId: fallback.id, destLabel: null, altB_m: fallback.elevation_m });
    }
    update();
  });

  container.querySelectorAll('[data-proj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      projMode = btn.dataset.proj;
      container.querySelectorAll('[data-proj]').forEach((b) => b.classList.toggle('active', b === btn));
      update();
    });
  });

  lyrBound.addEventListener('change', () => { showBoundaries = lyrBound.checked; update(); });
  lyrRef.addEventListener('change', () => { showRefLines = lyrRef.checked; update(); });
  lyrGrid.addEventListener('change', () => { showGrid = lyrGrid.checked; update(); });
  lyrSun.addEventListener('change', () => { showTerminator = lyrSun.checked; update(); });
  lyrIso.addEventListener('change', () => { showIsochrones = lyrIso.checked; update(); });

  utcSlider.addEventListener('input', () => {
    utcMinutes = Number(utcSlider.value);
    showTerminator = true;
    lyrSun.checked = true;
    update();
  });
  container.querySelector('#atlas-utc-now').addEventListener('click', () => {
    const n = new Date();
    utcBaseDate = { year: n.getUTCFullYear(), month: n.getUTCMonth() + 1, day: n.getUTCDate() };
    utcMinutes = n.getUTCHours() * 60 + n.getUTCMinutes();
    utcSlider.value = String(utcMinutes);
    showTerminator = true;
    lyrSun.checked = true;
    update();
    toast('Solar terminator synced to live UTC clock');
  });

  tissotBtn.addEventListener('click', () => {
    showTissot = !showTissot;
    tissotBtn.classList.toggle('active', showTissot);
    tissotBtn.classList.toggle('active-gr', showTissot);
    tissotBtn.setAttribute('aria-pressed', String(showTissot));
    update();
  });

  map50mBtn.addEventListener('click', async () => {
    if (!use50m) {
      if (!countries50mGeo) {
        map50mBtn.textContent = 'Loading...';
        map50mBtn.disabled = true;
        try {
          const resp = await fetch('./data/countries-50m.json');
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const topo50 = await resp.json();
          countries50mGeo = decodeWorldCountries(topo50);
        } catch (err) {
          toast(`50m map unavailable: ${err.message}`);
          map50mBtn.textContent = '50m Map';
          map50mBtn.disabled = false;
          return;
        }
        map50mBtn.disabled = false;
      }
      use50m = true;
      renderer.setCountriesGeoJson(countries50mGeo);
      map50mBtn.textContent = '50m Active';
      map50mBtn.classList.add('active', 'active-exact');
      map50mBtn.setAttribute('aria-pressed', 'true');
      toast('Switched to 50m map (241 regions)');
    } else {
      use50m = false;
      renderer.setCountriesGeoJson(countriesGeo);
      map50mBtn.textContent = '50m Map';
      map50mBtn.classList.remove('active', 'active-exact');
      map50mBtn.setAttribute('aria-pressed', 'false');
      toast('Switched back to fast 110m map');
    }
  });

  container.querySelectorAll('[data-layer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      layer = btn.dataset.layer;
      container.querySelectorAll('[data-layer]').forEach((b) => {
        b.classList.remove('active', 'active-exact', 'active-gr', 'active-warn');
      });
      btn.classList.add('active', layer === 'light' ? 'active-exact' : layer === 'gps' ? 'active-warn' : 'active-gr');
      update();
      if (layer === 'light') renderer.replayPulse();
      else renderer.stopPulse();
    });
  });

  replayBtn.addEventListener('click', () => renderer.replayPulse());

  gpsDaysInput.addEventListener('input', () => {
    gpsDays = Number(gpsDaysInput.value);
    update();
  });
  einsteinOffBtn.addEventListener('click', () => {
    gpsEinsteinOff = true;
    einsteinOffBtn.classList.add('active', 'active-warn');
    einsteinOnBtn.classList.remove('active', 'active-exact');
    update();
  });
  einsteinOnBtn.addEventListener('click', () => {
    gpsEinsteinOff = false;
    einsteinOnBtn.classList.add('active', 'active-exact');
    einsteinOffBtn.classList.remove('active', 'active-warn');
    update();
  });

  // Coordinate instrument bindings
  container.querySelectorAll('[data-coordfmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      coordFormat = btn.dataset.coordfmt;
      container.querySelectorAll('[data-coordfmt]').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.classList.toggle('active-exact', b === btn);
      });
      ddWrap.style.display = coordFormat === 'dd' ? 'grid' : 'none';
      dmsWrap.style.display = coordFormat === 'dms' ? 'flex' : 'none';
    });
  });
  coordRefSel.addEventListener('change', () => {
    coordSurfaceRef = coordRefSel.value;
    update();
  });
  container.querySelector('#atlas-coord-apply').addEventListener('click', () => applyCoordinatesFromForm({ save: false }));
  container.querySelector('#atlas-coord-save').addEventListener('click', () => applyCoordinatesFromForm({ save: true }));
  container.querySelector('#atlas-coord-copy-a').addEventListener('click', () => {
    const a = engine.gazetteer.getById(originSel.value);
    if (a) syncCoordInputsFromSite(a);
    toast('Copied Origin (A) coordinates into converter');
  });
  container.querySelector('#atlas-coord-export').addEventListener('click', handleCardExport);

  // Geodesy lab bindings
  geoLatInput.addEventListener('input', () => {
    probeLat = Number(geoLatInput.value);
    updateGeodesySection();
  });
  geoAltInput.addEventListener('input', () => {
    probeAlt_m = Number(geoAltInput.value);
    updateGeodesySection();
  });
  container.querySelectorAll('[data-geopreset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.geopreset;
      if (p === 'eq') { probeLat = 0; probeAlt_m = 0; }
      else if (p === 'pole') { probeLat = 90; probeAlt_m = 0; }
      else if (p === '45') { probeLat = 45; probeAlt_m = 0; }
      else if (p === 'everest') { probeLat = 27.9883; probeAlt_m = 8848.86; }
      else if (p === 'origin') {
        const a = engine.gazetteer.getById(originSel.value);
        if (a) { probeLat = a.lat; probeAlt_m = Math.max(-11000, Math.min(50000, a.elevation_m)); }
      }
      geoLatInput.value = String(probeLat);
      geoAltInput.value = String(probeAlt_m);
      updateGeodesySection();
    });
  });
  container.querySelector('#atlas-geo-export').addEventListener('click', handleCardExport);
  container.querySelector('#atlas-geo-gravity').addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'gravity',
      gravityIntent: buildGravityIntentFromAtlas({
        altA_m: 0,
        altB_m: probeAlt_m,
        labelA: 'Geoid W0',
        labelB: `Probe φ=${probeLat.toFixed(1)}°`,
      }),
    });
  });

  // Compare & Orbital bindings
  container.querySelector('#atlas-cmp-export').addEventListener('click', handleCardExport);
  orbitSel.addEventListener('change', () => {
    selectedOrbitId = orbitSel.value;
    update();
  });
  container.querySelector('#atlas-orbit-timeflow').addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'timeflow',
      tfBodyId: selectedOrbitId === 'orb-iss' ? 'iss' : 'earth',
    });
  });
  cmpCSel.addEventListener('change', () => {
    cmpCId = cmpCSel.value;
    update();
  });
  cmpDSel.addEventListener('change', () => {
    cmpDId = cmpDSel.value;
    update();
  });
  container.querySelectorAll('[data-mpreset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.mpreset === 'deadsea-alma') {
        cmpCId = 'jo-dead-sea';
        cmpDId = 'obs-alma-chajnantor';
      } else if (btn.dataset.mpreset === 'cern-ligo') {
        cmpCId = 'obs-cern-geneva';
        cmpDId = 'obs-ligo-hanford';
      } else {
        cmpCId = 'np-everest';
        cmpDId = 'gb-london';
      }
      update();
    });
  });
  container.querySelector('#atlas-matrix-export').addEventListener('click', async () => {
    try {
      const { originId, destId, surfaceEntries } = populateSelects();
      const origin = engine.gazetteer.getById(originId);
      const dest = droppedDest && destId === droppedDest.id ? droppedDest : engine.gazetteer.getById(destId);
      if (!origin || !dest) return;
      const rows = buildComparisonRows(origin, dest, surfaceEntries).map((r) => ({
        name: r.entry.name,
        lat: r.entry.lat,
        lon: r.entry.lon,
        elevation_m: r.entry.elevation_m,
        wgs84Distance_m: r.cmp.value.surfaceGeodesic_m,
        euclidean3D_m: r.cmp.value.euclidean3D_m,
        forwardAzimuthDeg: r.cmp.value.forwardAzimuthDeg,
        ellipsoidVsSphereDelta_m: r.cmp.value.ellipsoidDelta_m,
        vacuumLight_s: r.light.value,
        deltaH_m: r.dh,
        somiglianaG_ms2: r.gSurface_ms2,
        clockRateVsOrigin_nsDay: r.hDelta.value.nsPerDay,
        spinDiff_ms: r.spinDiff_ms,
      }));
      const json = JSON.stringify({ anchor: { name: origin.name, lat: origin.lat, lon: origin.lon, elevation_m: origin.elevation_m }, comparisons: rows }, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      if (exportDialog) {
        const res = await exportDialog.exportFile({
          blob,
          filename: `relativmap-matrix-${origin.id}.json`,
          mimeType: 'application/json',
          title: `Atlas Matrix (${origin.name})`,
          textContent: json,
        });
        if (res.method === 'download') toast('Exported Multi-Place Matrix JSON');
        else if (res.method === 'capacitor-share' || res.method === 'web-share') toast('Opened share sheet for Matrix JSON');
      } else {
        toast('Matrix JSON prepared');
      }
    } catch (err) {
      toast(`Matrix export failed: ${err.message}`);
    }
  });

  container.querySelector('#atlas-zoom-in').addEventListener('click', () => renderer.zoomBy(1.35));
  container.querySelector('#atlas-zoom-out').addEventListener('click', () => renderer.zoomBy(1 / 1.35));
  container.querySelector('#atlas-reset').addEventListener('click', () => renderer.resetView());

  // Cross-workspace outbound bridges
  container.querySelector('#atlas-send-velocity').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const a = engine.gazetteer.getById(snap.originId);
    const b = engine.gazetteer.getById(snap.destId);
    engine.bus.publish({
      activeWorkspace: 'velocity',
      representationMode: 'MEASUREMENT',
      velocityIntent: buildVelocityIntentFromAtlas({
        distance_m: snap.distance_m,
        label: `Atlas: ${a?.name ?? 'A'} ↔ ${b?.name ?? snap.destLabel ?? 'B'}`,
      }),
    });
  });
  container.querySelector('#atlas-send-gravity').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const a = engine.gazetteer.getById(snap.originId);
    const b = engine.gazetteer.getById(snap.destId);
    engine.bus.publish({
      activeWorkspace: 'gravity',
      gravityIntent: buildGravityIntentFromAtlas({
        altA_m: snap.altA_m ?? a?.elevation_m ?? 0,
        altB_m: snap.altB_m ?? b?.elevation_m ?? 0,
        labelA: a?.name ?? 'Origin A',
        labelB: b?.name ?? snap.destLabel ?? 'Destination B',
      }),
    });
  });
  container.querySelector('#atlas-send-transit').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const a = engine.gazetteer.getById(snap.originId);
    const b = engine.gazetteer.getById(snap.destId);
    engine.bus.publish({
      activeWorkspace: 'transit',
      transitIntent: buildTransitIntentFromAtlas({
        originName: a?.name ?? 'Origin A',
        destName: b?.name ?? snap.destLabel ?? 'Destination B',
        distance_m: snap.distance_m,
        pingMode: 'moon',
      }),
    });
  });
  container.querySelector('#atlas-send-obs').addEventListener('click', () => {
    const a = engine.gazetteer.getById(originSel.value);
    engine.bus.publish({
      activeWorkspace: 'observatory',
      observatoryIntent: buildObservatoryIntentFromAtlas({
        siteName: a?.name ?? 'Site',
        latDeg: a?.lat ?? 0,
        lonDeg: a?.lon ?? 0,
        elevation_m: a?.elevation_m ?? 0,
      }),
    });
  });
  container.querySelector('#atlas-send-cosmos').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    const a = engine.gazetteer.getById(snap.originId);
    engine.bus.publish({
      activeWorkspace: 'cosmos',
      cosmosIntent: buildCosmosIntentFromAtlas({
        siteName: a?.name ?? 'Origin A',
        distance_m: snap.distance_m,
      }),
    });
  });
  container.querySelector('#atlas-send-timeflow').addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'timeflow',
      tfBodyId: selectedOrbitId === 'orb-iss' ? 'iss' : 'earth',
    });
  });
  container.querySelector('#atlas-send-verify').addEventListener('click', () => {
    engine.bus.publish({
      activeWorkspace: 'verify',
      verifyIntent: buildVerifyIntentFromWorkspace({
        sourceWorkspace: 'atlas',
        targetSub: 'eq',
        lawId: 'geo-wgs84-inverse',
        contextLabel: 'WGS84 Ellipsoid & Bowring ECEF Audit',
      }),
    });
  });

  container.querySelector('#atlas-swap-btn').addEventListener('click', () => {
    const snap = engine.bus.getSnapshot();
    if (droppedDest && snap.destId === droppedDest.id) {
      toast('Save Custom Pin to Gazetteer before setting it as Origin (A)');
      return;
    }
    const a = engine.gazetteer.getById(snap.originId);
    const b = engine.gazetteer.getById(snap.destId);
    if (!a || !b || a.id === b.id) return;
    engine.bus.publish({ originId: b.id, destId: a.id, destLabel: null, altA_m: b.elevation_m, altB_m: a.elevation_m });
    renderer.focusOn(b.lon, b.lat);
    if (layer === 'light') renderer.replayPulse();
    toast(`Swapped: ${b.name} ↔ ${a.name}`);
  });
  container.querySelector('#atlas-export-card').addEventListener('click', handleCardExport);

  const unsubBus = engine.bus.subscribe((snap, patch) => {
    if ('atlasIntent' in patch && snap.atlasIntent) {
      applyNormalizedHandoff(snap.atlasIntent);
      return;
    }
    if ('originId' in patch || 'destId' in patch || 'destLabel' in patch) {
      update();
    }
  });

  const onVisibilityOrHide = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      renderer.stopPulse();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityOrHide);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onVisibilityOrHide);
  }

  update();
  const bootSnap = engine.bus.getSnapshot();
  if (bootSnap.atlasIntent) {
    applyNormalizedHandoff(bootSnap.atlasIntent);
  }

  return {
    onShow() {
      renderer.resize();
      if (activeSub === 'geodesy') geodesyRenderer.resize();
      update();
      if (layer === 'light' && activeSub === 'explorer') renderer.replayPulse();
    },
    onHide() {
      renderer.stopPulse();
    },
    onGazetteerChange() {
      update();
    },
    destroy() {
      unsubBus?.();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityOrHide);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', onVisibilityOrHide);
      }
      renderer.destroy();
      geodesyRenderer.destroy();
    },
  };
}
