/**
 * Workspace 1: Atlas (Earth & Space Explorer).
 * Features: 110m/50m offline map, WGS84 Vincenty ellipsoidal geodesy, Somigliana g(phi),
 * Earth-to-space orbital shells (ISS/GPS/GEO), multi-location comparison matrix, Tissot shield,
 * light vs fiber pulse + 10-30 ms isochrones, and GPS drift inset.
 */

import { decodeWorldCountries } from '../render/projections.js';
import { createGlobeRenderer } from '../render/globe-canvas.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';
import { escapeHtml } from './badges.js';
import { buildGravityIntentFromAtlas } from '../core/gravity-handoff.js';

export function mountAtlasView(container, { engine, countriesTopo, inspector, toast, onGazetteerChange, exportDialog }) {
  const countriesGeo = decodeWorldCountries(countriesTopo);

  container.innerHTML = `
    <div class="split-layout">
      <div>
        <ul class="guide-points">
          <li><strong>Drag</strong> the globe to rotate; use <strong>+ / &minus; / Home</strong> buttons to zoom or re-center on Origin (A).</li>
          <li><strong>Tap any pin OR tap anywhere on Earth</strong> to place Destination (B) — custom map taps let you tweak elevation or save to your Gazetteer.</li>
        </ul>
        <div class="canvas-stage globe-stage">
          <canvas id="atlas-canvas" aria-label="Interactive offline Earth globe and map"></canvas>
          <div class="canvas-overlay-tl">
            <span class="overlay-chip" id="atlas-proj-chip">ORTHOGRAPHIC</span>
            <span class="overlay-chip" id="atlas-layer-chip">LIGHT CONE</span>
          </div>
          <div class="canvas-overlay-br">
            <button type="button" class="icon-btn" id="atlas-zoom-in" aria-label="Zoom in">+</button>
            <button type="button" class="icon-btn" id="atlas-zoom-out" aria-label="Zoom out">&minus;</button>
            <button type="button" class="icon-btn" id="atlas-reset" aria-label="Reset globe view">&#8962;</button>
          </div>
        </div>
        <p class="muted-note" style="margin-top:6px;">Drag to rotate globe. Tap any pin to set destination (no location permission used).</p>
      </div>

      <div class="list-stack">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Corridor &amp; Projection</h2>
            <span id="atlas-proj-badge-slot"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Origin (A) &amp; Destination (B):</strong> pick any two ground locations to measure great-circle distance and light/clock differences.</li>
            <li><strong>Globe / Equal Earth / Mercator:</strong> switch projection to compare true curved shape vs 2D flat map distortion.</li>
            <li><strong>Tissot Shield:</strong> draws equal-sized orange circles so you can spot map stretching (not physics!).</li>
            <li><strong>50m Map:</strong> lazy-loads higher-detail offline borders (241 regions) only when you tap it.</li>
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
              <li><strong>Custom Tapped Destination:</strong> set its altitude in meters above sea level to check elevation clock shifts, or save it permanently into <em>Verify</em>.</li>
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
            <h2 class="card-title">Active Physics Layer</h2>
            <button type="button" class="btn btn-sm btn-primary" id="atlas-replay-btn">Replay Pulse</button>
          </div>
          <ul class="guide-points">
            <li><strong>Light vs Fiber:</strong> watch vacuum light (<span class="mono">c</span>) race silica fiber (<span class="mono">~0.67c</span>) — tap <em>Replay Pulse</em> to re-run.</li>
            <li><strong>GPS Drift:</strong> toggle Einstein OFF/ON and slide days to see uncorrected clock error in the top-right true-scale inset.</li>
            <li><strong>Height &amp; Spin:</strong> compares elevation clock rate (<span class="mono">g&Delta;h/c&sup2;</span>) separately from Earth spin speed at each latitude.</li>
            <li><strong>Send / Export below:</strong> jump straight to <em>Velocity</em> or <em>Gravity</em>, or export a 1080&times;1920 explainer card for this corridor.</li>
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

          <hr class="divider" style="margin-top:12px;" />
          <div class="card-header" style="margin-top:10px;">
            <h3 class="card-title" style="font-size:13px;">Earth-to-Space Orbital Reference</h3>
            <span id="atlas-orbit-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Compare your site against real orbits (ISS / GPS / GEO):</strong> plots the orbital ground-track inclination on the map and measures vertical vs horizon light lag alongside net orbital clock rate.</li>
          </ul>
          <div class="field">
            <label for="atlas-orbit-sel">Orbital Reference Shell</label>
            <select id="atlas-orbit-sel"></select>
          </div>
          <div class="metric-grid" id="atlas-orbit-metrics" style="margin-top:8px;"></div>

          <div class="btn-row" style="margin-top:10px;">
            <button type="button" class="btn btn-sr" id="atlas-send-velocity">&rarr; Open in Velocity</button>
            <button type="button" class="btn" id="atlas-send-gravity">&rarr; Compare in Gravity</button>
            <button type="button" class="btn btn-primary" id="atlas-export-card">Export 1080×1920 Card</button>
          </div>
        </div>

        <div class="card" id="atlas-matrix-card">
          <div class="card-header">
            <h2 class="card-title">Multi-Place Comparison Matrix (vs Origin A)</h2>
            <span id="atlas-matrix-badge"></span>
          </div>
          <ul class="guide-points">
            <li><strong>Compare up to 4 locations at once:</strong> contrasts WGS84 ellipsoidal distance, light-travel lag, elevation clock delta, Somigliana <span class="mono">g(&phi;)</span>, and spin speed against Origin (A).</li>
            <li><strong>Note on sea-level clocks:</strong> spin speed differences do <em>not</em> shift sea-level atomic clocks because oblate Earth shape cancels centrifugal slowdown across geoid <span class="mono">W<sub>0</sub></span>.</li>
          </ul>
          <div class="pill-row" style="margin-bottom:8px;">
            <button type="button" class="pill-btn" data-mpreset="everest-london">Everest &amp; London</button>
            <button type="button" class="pill-btn" data-mpreset="deadsea-alma">Dead Sea &amp; ALMA</button>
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
      </div>
    </div>
  `;

  const canvas = container.querySelector('#atlas-canvas');
  const originSel = container.querySelector('#atlas-origin');
  const destSel = container.querySelector('#atlas-dest');
  const projChip = container.querySelector('#atlas-proj-chip');
  const layerChip = container.querySelector('#atlas-layer-chip');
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
  const orbitSel = container.querySelector('#atlas-orbit-sel');
  const orbitBadgeEl = container.querySelector('#atlas-orbit-badge');
  const orbitMetricsEl = container.querySelector('#atlas-orbit-metrics');
  const cmpCSel = container.querySelector('#atlas-cmp-c');
  const cmpDSel = container.querySelector('#atlas-cmp-d');
  const matrixBadgeEl = container.querySelector('#atlas-matrix-badge');
  const matrixBodyEl = container.querySelector('#atlas-matrix-body');

  let projMode = 'orthographic';
  let showTissot = false;
  let use50m = false;
  let countries50mGeo = null;
  let layer = 'light';
  let gpsDays = 1;
  let gpsEinsteinOff = true;
  let droppedDest = null;
  let selectedOrbitId = 'orb-iss';
  let cmpCId = 'np-everest';
  let cmpDId = 'gb-london';

  const ORBIT_INCLINATIONS = {
    'orb-iss': 51.6,
    'orb-gps': 55.0,
    'orb-geo': 0.0,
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
      engine.bus.publish({ destId: droppedDest.id, destLabel: droppedDest.name, altB_m: droppedDest.elevation_m });
      toast(`Dropped pin at ${lat.toFixed(2)}°, ${lon.toFixed(2)}°`);
      if (layer === 'light') renderer.replayPulse();
    },
  });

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

  function addMetricCard(label, valueText, subText, valueClass, resultObj) {
    appendMetricCards(metricsEl, label, valueText, subText, valueClass, resultObj);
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
      const vinc = engine.geo.ellipsoidalDistanceVincenty(origin, t);
      const light = engine.journeys.lightTravelTime(vinc.value.distance_m);
      const gT = engine.gr.somiglianaGravity(t.lat, Math.max(-12000, Math.min(50000, t.elevation_m))).value.gamma0_ms2;
      const dh = t.elevation_m - origin.elevation_m;
      const gMean = Math.abs(dh) <= 50000 ? 0.5 * (gA + gT) : engine.constants.g0.value;
      const hDelta = engine.gr.evaluateHeightClockDelta({ altA_m: origin.elevation_m, altB_m: t.elevation_m, g_ms2: gMean });
      const rotT = engine.geo.earthRotationSpeedAtLat(t.lat).value;
      return {
        entry: t,
        vinc,
        light,
        hDelta,
        dh,
        spinDiff_ms: rotT - rotA,
        gSurface_ms2: gT,
      };
    });
  }

  function update() {
    const { originId, destId, surfaceEntries, orbitEntries } = populateSelects();
    const origin = engine.gazetteer.getById(originId);
    const dest = droppedDest && destId === droppedDest.id ? droppedDest : engine.gazetteer.getById(destId);
    if (!origin || !dest) return;

    tapCard.style.display = droppedDest && dest.id === droppedDest.id ? 'block' : 'none';

    const pathRes = engine.geo.lightPathComparison(origin, dest);
    const paths = pathRes.value;
    const vincentyRes = engine.geo.ellipsoidalDistanceVincenty(origin, dest);
    const vInfo = vincentyRes.value;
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

    // Sync shared distance quietly if changed
    const snap = engine.bus.getSnapshot();
    const nextDestLabel = droppedDest && dest.id === droppedDest.id ? droppedDest.name : null;
    if (
      snap.originId !== origin.id ||
      snap.destId !== dest.id ||
      snap.destLabel !== nextDestLabel ||
      Math.abs(snap.distance_m - paths.arcDistance_m) > 1 ||
      snap.altB_m !== dest.elevation_m
    ) {
      engine.bus.publish({
        originId: origin.id,
        destId: dest.id,
        destLabel: nextDestLabel,
        distance_m: paths.arcDistance_m,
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
      const chordResObj = engine.geo.chordDistanceThroughEarth(origin, dest);
      const vLightRes = engine.journeys.lightTravelTime(vInfo.distance_m);
      const fiberRes = engine.journeys.fiberTravelTime(vInfo.distance_m);
      addMetricCard(
        'WGS84 Geodesic',
        `${(vInfo.distance_m / 1000).toFixed(2)} km`,
        `Azimuth ${vInfo.forwardAzimuthDeg.toFixed(1)}° · ${vInfo.ellipsoidDelta_m >= 0 ? '+' : ''}${(vInfo.ellipsoidDelta_m / 1000).toFixed(2)} km vs sphere`,
        '',
        vincentyRes,
      );
      addMetricCard(
        'Vacuum Light (WGS84)',
        `${(vLightRes.value * 1000).toFixed(3)} ms`,
        `Haversine: ${(paths.arcLight_s * 1000).toFixed(3)} ms`,
        'exact',
        vLightRes,
      );
      addMetricCard(
        'Silica Fiber (~0.67c)',
        `${(fiberRes.value * 1000).toFixed(2)} ms`,
        'Excludes routers & slack',
        'sr',
        fiberRes,
      );
      addMetricCard(
        'Chord Through Earth',
        `${(paths.chordLight_s * 1000).toFixed(3)} ms`,
        `${(paths.chordDistance_m / 1000).toFixed(2)} km straight tunnel`,
        'warn',
        chordResObj,
      );
      calloutEl.innerHTML = `<div class="callout exact"><strong>WGS84 Ellipsoid vs Sphere:</strong> Earth&rsquo;s equatorial bulge adds <strong>${vInfo.ellipsoidDelta_m >= 0 ? '+' : ''}${(vInfo.ellipsoidDelta_m / 1000).toFixed(2)} km</strong> (<span class="mono">${vInfo.ellipsoidDeltaPct.toFixed(3)}%</span>) over mean-sphere Haversine on this corridor. Teal dot = light (<span class="mono">c</span>); Cyan = fiber.</div>`;
    } else if (layer === 'gps') {
      addMetricCard(
        'GR Potential Gain',
        `+${gpsRes.value.grUsPerDay.toFixed(3)} us/d`,
        'Weaker gravity at 26,560 km',
        'gr',
        gpsRes,
      );
      addMetricCard(
        'SR Velocity Loss',
        `${gpsRes.value.srUsPerDay.toFixed(3)} us/d`,
        `${gpsRes.value.orbitalSpeed_ms.toFixed(0)} m/s orbital speed`,
        'sr',
        gpsRes,
      );
      addMetricCard(
        'Net Clock Drift',
        `+${gpsRes.value.netUsPerDay.toFixed(3)} us/d`,
        `Factory offset: +${gpsRes.value.factoryCompensatedUsPerDay.toFixed(3)} us/d`,
        gpsEinsteinOff ? 'warn' : 'exact',
        gpsRes,
      );
      addMetricCard(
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
      addMetricCard(
        'Elevation Delta',
        `${dh >= 0 ? '+' : ''}${dh.toFixed(2)} m`,
        `${origin.name} (${origin.elevation_m}m) -> ${dest.name} (${dest.elevation_m}m)`,
        '',
        hShiftRes,
      );
      addMetricCard(
        'Clock Rate (B vs A)',
        `${hShiftRes.value.nsPerDay >= 0 ? '+' : ''}${hShiftRes.value.nsPerDay.toFixed(3)} ns/d`,
        `${hShiftRes.value.nsPerYear >= 0 ? '+' : ''}${hShiftRes.value.nsPerYear.toFixed(1)} ns/year`,
        'gr',
        hShiftRes,
      );
      addMetricCard(
        `Spin @ ${origin.name}`,
        `${rotARes.value.toFixed(1)} m/s`,
        `Somigliana g=${somA.value.gamma0_ms2.toFixed(4)} m/s²`,
        'sr',
        somA,
      );
      addMetricCard(
        `Spin @ ${dest.name}`,
        `${rotBRes.value.toFixed(1)} m/s`,
        `Somigliana g=${somB.value.gamma0_ms2.toFixed(4)} m/s²`,
        'sr',
        somB,
      );
      const escA = engine.gr.orbitalAndEscapeProfile(engine.constants.R_earth_eq.value + Math.max(0, origin.elevation_m));
      addMetricCard(
        `Escape Speed @ ${origin.name}`,
        `${(escA.value.escapeSpeed_ms / 1000).toFixed(2)} km/s`,
        `v_circ ${(escA.value.circularSpeed_ms / 1000).toFixed(2)} km/s · (v_esc/c)²=${escA.value.compactnessRatio.toExponential(2)}`,
        'gr',
        escA,
      );
      calloutEl.innerHTML = `<div class="callout gr"><strong>Geoid Paradox &amp; Somigliana g(&phi;):</strong> Sea-level clocks on geoid <span class="mono">W0</span> tick identically globally despite differing rotation speed, while local WGS84 gravity (<span class="mono">${somA.value.gamma0_ms2.toFixed(4)}</span> vs <span class="mono">${somB.value.gamma0_ms2.toFixed(4)} m/s²</span>) governs vertical clock sensitivity (<span class="mono">g·Δh/c²</span>).</div>`;
    }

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
      const incl = ORBIT_INCLINATIONS[activeOrbitEntry.id] ?? 0;
      globeOrbitObj = { ...activeOrbitEntry, inclinationDeg: incl };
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
        `GR ${clkRes.value.grUsPerDay >= 0 ? '+' : ''}${clkRes.value.grUsPerDay.toFixed(2)} · SR ${clkRes.value.srUsPerDay.toFixed(2)} (${activeOrbitEntry.orbital_speed_ms.toFixed(0)} m/s)`,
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
        <td class="mono">${(r.vinc.value.distance_m / 1000).toFixed(1)} km</td>
        <td class="mono" style="color:var(--color-exact);">${(r.light.value * 1000).toFixed(2)} ms</td>
        <td class="mono">${r.dh >= 0 ? '+' : ''}${r.dh.toFixed(0)} m</td>
        <td class="mono" style="color:var(--color-gr);">${r.hDelta.value.nsPerDay >= 0 ? '+' : ''}${r.hDelta.value.nsPerDay.toFixed(2)} ns/d</td>
        <td class="mono" style="color:var(--color-sr);">${r.spinDiff_ms >= 0 ? '+' : ''}${r.spinDiff_ms.toFixed(1)} m/s</td>
      </tr>`,
      )
      .join('');

    renderer.setState({
      mode: projMode,
      showTissot,
      layer,
      entries: surfaceEntries,
      homeId: engine.gazetteer.getHomeCity()?.id,
      origin,
      dest,
      arcPoints: arcRes.value,
      lightDuration_s: paths.arcLight_s,
      fiberDuration_s: paths.fiberSurface_s,
      gpsDriftRadius_m: driftRes.value.radius_m,
      gpsDriftDays: gpsDays,
      gpsEinsteinOff,
      activeOrbit: globeOrbitObj,
    });
  }

  // Event bindings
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

  orbitSel.addEventListener('change', () => {
    selectedOrbitId = orbitSel.value;
    update();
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
        wgs84Distance_m: r.vinc.value.distance_m,
        forwardAzimuthDeg: r.vinc.value.forwardAzimuthDeg,
        ellipsoidVsSphereDelta_m: r.vinc.value.ellipsoidDelta_m,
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

  container.querySelector('#atlas-send-velocity').addEventListener('click', () => {
    engine.bus.publish({ activeWorkspace: 'velocity', representationMode: 'MEASUREMENT' });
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
  container.querySelector('#atlas-export-card').addEventListener('click', async () => {
    try {
      const origin = engine.gazetteer.getById(originSel.value);
      const dest = droppedDest && destSel.value === droppedDest.id ? droppedDest : engine.gazetteer.getById(destSel.value);
      if (!origin || !dest) return;
      const paths = engine.geo.lightPathComparison(origin, dest).value;
      const gps = engine.gr.gpsClockComparison().value;
      const hShift = engine.gr.evaluateHeightClockDelta({
        altA_m: origin.elevation_m,
        altB_m: dest.elevation_m,
      }).value;
      const dh = hShift.deltaH_m;
      const rotA = engine.geo.earthRotationSpeedAtLat(origin.lat).value;

      let cardSpec;
      if (layer === 'gps') {
        const driftKm = (gps.netUsPerDay * 1e-6 * engine.constants.c.value * gpsDays) / 1000;
        cardSpec = {
          title: `GPS Needs Einstein at ${origin.name}`,
          subtitle: `Without GR+SR clock tuning, GPS range error grows by 11.56 km every day`,
          tierLabel: 'WEAK-FIELD',
          tierColor: '#F59E0B',
          rows: [
            { label: 'GR Altitude Gain', value: `+${gps.grUsPerDay.toFixed(3)} us/d`, color: '#F59E0B' },
            { label: 'SR Orbital Slowdown', value: `${gps.srUsPerDay.toFixed(3)} us/d`, color: '#38BDF8' },
            { label: 'Net Satellite Drift', value: `+${gps.netUsPerDay.toFixed(3)} us/d`, color: '#2DD4BF' },
            { label: `${gpsDays}-Day Uncorrected Error`, value: `${driftKm.toFixed(2)} km`, color: '#F43F5E' },
          ],
          footerNote: `Factory offset -4.4647e-10 cancels +38.575 us/d against the rotating WGS84/IAG W0 geoid.`,
          sourceText: 'RelativMap · Ashby (2003) · IS-GPS-200 / IAG 2015 W0',
          filename: `relativmap-gps-${origin.id}.png`,
        };
      } else if (layer === 'height') {
        cardSpec = {
          title: `Height Clock Delta: ${origin.name} ↔ ${dest.name}`,
          subtitle: `Gravitational time speedup between ${origin.elevation_m} m and ${dest.elevation_m} m`,
          tierLabel: 'WEAK-FIELD',
          tierColor: '#F59E0B',
          rows: [
            { label: 'Elevation Difference', value: `${dh >= 0 ? '+' : ''}${dh.toFixed(2)} m`, color: '#E6EDF5' },
            { label: 'Clock Rate (B vs A)', value: `${hShift.nsPerDay >= 0 ? '+' : ''}${hShift.nsPerDay.toFixed(3)} ns/d`, color: '#F59E0B' },
            { label: 'Annual Drift', value: `${hShift.nsPerYear >= 0 ? '+' : ''}${hShift.nsPerYear.toFixed(1)} ns/yr`, color: '#2DD4BF' },
            { label: `Earth Spin @ ${origin.name}`, value: `${rotA.toFixed(1)} m/s`, color: '#38BDF8' },
          ],
          footerNote: `Sea-level clocks on Earth's rotating geoid (W0) stay synchronized across latitudes.`,
          sourceText: 'RelativMap · Weak-field g*dh/c^2 · WGS84',
          filename: `relativmap-height-${origin.id}.png`,
        };
      } else {
        cardSpec = {
          title: `Light vs Earth: ${origin.name} ↔ ${dest.name}`,
          subtitle: `Surface great-circle fiber compared with vacuum light & straight-Earth chord`,
          tierLabel: 'EXACT',
          tierColor: '#2DD4BF',
          rows: [
            { label: 'Surface Great-Circle Arc', value: `${(paths.arcDistance_m / 1000).toFixed(2)} km`, color: '#E6EDF5' },
            { label: 'Vacuum Light (Surface)', value: `${(paths.arcLight_s * 1000).toFixed(3)} ms`, color: '#2DD4BF' },
            { label: 'Silica Fiber (~0.67c)', value: `${(paths.fiberSurface_s * 1000).toFixed(2)} ms`, color: '#38BDF8' },
            { label: 'Chord Through Earth', value: `${(paths.chordLight_s * 1000).toFixed(3)} ms`, color: '#F43F5E' },
          ],
          footerNote: `Chord distance = ${(paths.chordDistance_m / 1000).toFixed(2)} km. Real fiber networks add routing & routers.`,
          sourceText: 'RelativMap · Spherical Haversine & Chord Geometry',
          filename: `relativmap-atlas-${origin.id}.png`,
        };
      }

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
  });

  engine.bus.subscribe((_, patch) => {
    if ('originId' in patch || 'destId' in patch || 'destLabel' in patch) update();
  });

  update();

  return {
    onShow() {
      renderer.resize();
      update();
      if (layer === 'light') renderer.replayPulse();
    },
    onGazetteerChange() {
      update();
    },
  };
}
