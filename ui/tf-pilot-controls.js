/**
 * ui/tf-pilot-controls.js
 * Stage 5 (v5.7.0) Modular Controller for:
 *   - Reference Frames (Inertial, Surface Sky-Dome, Guided Pilot, E-M Co-Rotating, S-E L2 Co-Rotating, Chase Cam)
 *   - "Stand on This World" Surface Sky-Dome with Atlas Home City tie-in & 46->4 deg Telescope Zoom
 *   - Fly-By-Wire Guided Pilot HUD, Right-Edge Logarithmic Throttle Pill & Smart Autopilot
 * Zero external requests, zero geolocation APIs.
 */

import { computeDualBodyFraming } from '../render/camera3d.js';
import { computeAutoMaxSpeedAU_s } from '../render/flight-controller.js';
import { computeSurfaceEnuFrame, computeSkyBodyAltAz } from '../render/reference-frames.js';

const GAS_AND_STAR_EXCLUDED = new Set(['sun', 'jupiter', 'saturn', 'uranus', 'neptune']);

export function createTimeflowPilotController({
  pilotHostEl,
  throttleWrapEl,
  surfacePromptEl,
  engine,
  renderer,
  toast,
  getSelectedId,
  getReferenceId,
  getScaleMode,
  setScaleMode,
  getLatestSnapshot,
  getClockState,
  onCapClockForPilot,
  onRequestCruiseLoop,
  onFrameModeChanged,
  onToggleTrack,
  onCruiseSelected,
} = {}) {
  if (!pilotHostEl) {
    return { refresh() {}, step() {}, destroy() {} };
  }

  const ephemeris = engine?.ephemeris;
  const solidBodies = (ephemeris?.listBodies?.() ?? []).filter(
    (b) => !b.isArtificial && !GAS_AND_STAR_EXCLUDED.has(b.id),
  );

  pilotHostEl.innerHTML = `
    <ul class="guide-points">
      <li><strong>Spatial Reference Frame &amp; Dual-Body Framing:</strong> switch cleanly between <em>Inertial</em> orbit inspect, <em>Surface Sky-Dome</em> (stand on any solid world looking up at a <strong>True 1:1</strong> sky), <em>Guided Pilot</em> free-flight, <em>Co-Rotating</em> synodic frames (revealing JWST&rsquo;s L2 halo &amp; E&ndash;M tides), <em>Velocity Chase</em>, or <em>Frame Both</em> to enclose Target &amp; Reference together.</li>
    </ul>
    <div class="btn-row" id="tf-frame-row" role="group" aria-label="Reference Frame Selector" style="margin-bottom:8px;">
      <button type="button" class="pill-btn active" data-tfframe="inertial">Inertial</button>
      <button type="button" class="pill-btn" data-tfframe="sky-dome">Sky-Dome</button>
      <button type="button" class="pill-btn" data-tfframe="pilot">Guided Pilot</button>
      <button type="button" class="pill-btn" data-tfframe="corotating-em">E&ndash;M Co-Rot</button>
      <button type="button" class="pill-btn" data-tfframe="corotating-se">S&ndash;E L2 Co-Rot</button>
      <button type="button" class="pill-btn" data-tfframe="chase">Velocity Chase</button>
    </div>

    <div class="btn-row" style="margin-bottom:8px;">
      <button id="tf-pl-cruise-btn" class="btn btn-sm btn-exact" type="button">Cruise Selected</button>
      <button id="tf-pl-track-btn" class="btn btn-sm" type="button" aria-pressed="false">Track Object</button>
      <button id="tf-pl-dual-btn" class="btn btn-sm btn-sr" type="button">Frame Both (A &harr; B)</button>
      <button id="tf-pl-scale-enh" class="pill-btn" type="button">Enhanced</button>
      <button id="tf-pl-scale-loc" class="pill-btn" type="button">Local km</button>
      <button id="tf-pl-scale-phys" class="pill-btn" type="button">True 1:1</button>
    </div>

    <div id="tf-skydome-card" class="tf-pilot-subcard">
      <ul class="guide-points">
        <li><strong>&ldquo;Stand on This World&rdquo; Sky-Dome Controls:</strong> pick any solid planet/moon or jump straight to your <em>Atlas Home City</em> (e.g., Jamshedpur), dial Lat/Lon, drag the canvas to look around the horizon, and pinch or slide <em>Binocular Zoom</em> (<span class="mono">46&deg;&rarr;4&deg;</span>). Ground silhouettes are tagged <strong>REPRESENTATIVE HORIZON</strong> while planetary sky positions &amp; angular sizes stay physically real.</li>
      </ul>
      <div class="field-grid">
        <div class="field">
          <label for="tf-sky-body">Surface World</label>
          <select id="tf-sky-body">
            ${solidBodies.map((b) => `<option value="${b.id}">${b.name}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="tf-sky-fov">Binocular Zoom: <span id="tf-sky-fov-val" class="mono">46&deg;</span></label>
          <input id="tf-sky-fov" type="range" min="4" max="70" step="1" value="46" />
        </div>
        <div class="field">
          <label for="tf-sky-lat">Latitude: <span id="tf-sky-lat-val" class="mono">22.8&deg;</span></label>
          <input id="tf-sky-lat" type="range" min="-89" max="89" step="0.5" value="22.8" />
        </div>
        <div class="field">
          <label for="tf-sky-lon">Longitude: <span id="tf-sky-lon-val" class="mono">86.2&deg;</span></label>
          <input id="tf-sky-lon" type="range" min="-180" max="180" step="0.5" value="86.2" />
        </div>
      </div>
      <div class="btn-row" style="margin-top:6px;">
        <button id="tf-sky-home-btn" class="btn btn-sm btn-exact" type="button">Stand at Home City (Atlas)</button>
        <button id="tf-sky-enter-btn" class="btn btn-sm btn-primary" type="button">Enter Surface Sky-Dome</button>
      </div>
      <div id="tf-sky-readout" class="metric-sub mono" style="margin-top:6px;">Select Sky-Dome or Stand at Home City to view live Sun Alt/Az.</div>
    </div>

    <div id="tf-flight-card" class="tf-pilot-subcard">
      <ul class="guide-points">
        <li><strong>Guided Pilot Fly-By-Wire Deck:</strong> drag on canvas to steer heading, slide the right-edge throttle pill to thrust across 10 orders of scale automatically, and use <em>Lock Orbit</em>, <em>Cruise To Target</em>, <em>Brake</em>, or <em>Snap Home</em> anytime.</li>
      </ul>
      <div class="btn-row" style="margin-bottom:6px;">
        <button id="tf-flt-engage-btn" class="btn btn-sm btn-primary" type="button">Engage Guided Pilot</button>
        <button id="tf-flt-view-btn" class="pill-btn active" type="button">1st-Person Cockpit</button>
        <button id="tf-flt-level-btn" class="pill-btn active" type="button">Auto-Level ✓</button>
        <button id="tf-flt-lockframe-btn" class="pill-btn active" type="button">Local Frame Lock ✓</button>
      </div>
      <div class="btn-row">
        <button id="tf-flt-orbit-btn" class="btn btn-sm btn-exact" type="button">Lock Orbit</button>
        <button id="tf-flt-cruise-btn" class="btn btn-sm btn-sr" type="button">Cruise To Target</button>
        <button id="tf-flt-brake-btn" class="btn btn-sm" type="button">Brake / Hover</button>
        <button id="tf-flt-home-btn" class="btn btn-sm" type="button">Snap Home</button>
      </div>
      <div id="tf-flt-telemetry" class="metric-sub mono" style="margin-top:6px;">Guided Pilot standing by.</div>
    </div>
  `;

  const skyBodySel = pilotHostEl.querySelector('#tf-sky-body');
  const skyLatInput = pilotHostEl.querySelector('#tf-sky-lat');
  const skyLatValEl = pilotHostEl.querySelector('#tf-sky-lat-val');
  const skyLonInput = pilotHostEl.querySelector('#tf-sky-lon');
  const skyLonValEl = pilotHostEl.querySelector('#tf-sky-lon-val');
  const skyFovInput = pilotHostEl.querySelector('#tf-sky-fov');
  const skyFovValEl = pilotHostEl.querySelector('#tf-sky-fov-val');
  const skyReadoutEl = pilotHostEl.querySelector('#tf-sky-readout');

  const fltEngageBtn = pilotHostEl.querySelector('#tf-flt-engage-btn');
  const fltViewBtn = pilotHostEl.querySelector('#tf-flt-view-btn');
  const fltLevelBtn = pilotHostEl.querySelector('#tf-flt-level-btn');
  const fltLockFrameBtn = pilotHostEl.querySelector('#tf-flt-lockframe-btn');
  const fltTelemEl = pilotHostEl.querySelector('#tf-flt-telemetry');

  const throttleInputEl = throttleWrapEl?.querySelector('#tf-pilot-throttle');
  const throttleVmaxEl = throttleWrapEl?.querySelector('#tf-pilot-vmax');
  const throttleBrakeBtn = throttleWrapEl?.querySelector('#tf-pilot-brake');

  const rig = renderer?.rig;
  const fc = rig?.flightController;

  function activateFrameMode(mode, { skySitePatch = null } = {}) {
    if (!rig) return;
    const snap = getLatestSnapshot?.();
    const catalog = ephemeris?.listBodies?.() ?? [];
    const selId = getSelectedId?.();

    if (mode === 'pilot') {
      const clk = getClockState?.();
      if (clk && clk.speed > 3600) {
        onCapClockForPilot?.(3600);
        toast?.('Clock cruise-capped to <=1 hr/s for Local Frame Guided Pilot');
      }
    }

    const next = rig.setFrameMode(mode, {
      snapshot: snap,
      catalog,
      skySitePatch,
      selectedId: selId,
    });
    if (next === 'sky-dome') {
      setScaleMode?.('physical', { quiet: true });
      toast?.(`Surface Sky-Dome on ${rig.skySite.siteName || rig.skySite.bodyId} (True 1:1 angular sky)`);
    } else if (next === 'pilot') {
      setScaleMode?.(renderer.camera.state.scaleMode, { quiet: true });
      toast?.('Engaged Fly-By-Wire Guided Pilot');
      onRequestCruiseLoop?.();
    } else if (next === 'corotating-em') {
      setScaleMode?.('local', { quiet: true });
      toast?.('Earth–Moon Synodic Co-Rotating Frame active');
    } else if (next === 'corotating-se') {
      setScaleMode?.('local', { quiet: true });
      toast?.('Sun–Earth L1/L2 Synodic Co-Rotating Frame active');
    } else if (next === 'chase') {
      setScaleMode?.('local', { quiet: true });
      toast?.(`Velocity Chase Cam locked onto ${selId}`);
    } else {
      setScaleMode?.(renderer.camera.state.scaleMode, { quiet: true });
    }
    onFrameModeChanged?.(next);
    renderer.draw?.();
    refresh();
  }

  for (const btn of pilotHostEl.querySelectorAll('[data-tfframe]')) {
    btn.addEventListener('click', () => activateFrameMode(btn.dataset.tfframe));
  }

  pilotHostEl.querySelector('#tf-pl-cruise-btn')?.addEventListener('click', () => {
    if (rig?.getFrameMode?.() === 'sky-dome') activateFrameMode('inertial');
    onCruiseSelected?.();
  });
  pilotHostEl.querySelector('#tf-pl-track-btn')?.addEventListener('click', () => onToggleTrack?.());
  pilotHostEl.querySelector('#tf-pl-dual-btn')?.addEventListener('click', () => {
    const snap = getLatestSnapshot?.();
    const idA = getSelectedId?.();
    const idB = getReferenceId?.();
    if (!snap?.bodies || !idA || !idB || idA === idB) {
      toast?.('Select two distinct objects (Inspect + Reference) for Dual-Body Framing');
      return;
    }
    const catalog = ephemeris?.listBodies?.() ?? [];
    const metaA = catalog.find((b) => b.id === idA);
    const metaB = catalog.find((b) => b.id === idB);
    const framing = computeDualBodyFraming(metaA, snap.bodies[idA], metaB, snap.bodies[idB], {
      fov_deg: renderer.camera.state.fov_deg,
      auM: engine.constants.AU.value,
    });
    if (!framing) return;
    activateFrameMode('inertial');
    renderer.camera.setState({
      scaleMode: 'local',
      focusId: idA,
      distance: framing.distanceAU,
      yaw_rad: framing.yaw_rad,
      pitch_rad: framing.pitch_rad,
      panRight: 0,
      panUp: 0,
    });
    rig.setDualMidpointOverride(framing.midpointAU);
    setScaleMode?.('local', { quiet: true });
    renderer.draw?.();
    toast?.(`Framed ${metaA?.name ?? idA} ↔ ${metaB?.name ?? idB} dynamically`);
  });

  pilotHostEl.querySelector('#tf-pl-scale-enh')?.addEventListener('click', () => {
    if (rig?.getFrameMode?.() === 'sky-dome') activateFrameMode('inertial');
    setScaleMode?.('enhanced');
  });
  pilotHostEl.querySelector('#tf-pl-scale-loc')?.addEventListener('click', () => {
    if (rig?.getFrameMode?.() === 'sky-dome') activateFrameMode('inertial');
    setScaleMode?.('local');
  });
  pilotHostEl.querySelector('#tf-pl-scale-phys')?.addEventListener('click', () => {
    setScaleMode?.('physical');
  });

  // Sky-Dome site & coordinates controls
  skyBodySel?.addEventListener('change', () => {
    const id = skyBodySel.value;
    const bMeta = ephemeris?.getBody?.(id);
    rig?.setSkySite({ bodyId: id, siteName: bMeta?.name || id, lat_deg: 0, lon_deg: 0 });
    if (skyLatInput) skyLatInput.value = '0';
    if (skyLonInput) skyLonInput.value = '0';
    activateFrameMode('sky-dome', { skySitePatch: { bodyId: id, siteName: bMeta?.name || id, lat_deg: 0, lon_deg: 0 } });
  });

  const syncLatLon = () => {
    const lat = Number(skyLatInput?.value ?? 0);
    const lon = Number(skyLonInput?.value ?? 0);
    if (skyLatValEl) skyLatValEl.textContent = `${lat.toFixed(1)}°`;
    if (skyLonValEl) skyLonValEl.textContent = `${lon.toFixed(1)}°`;
    rig?.setSkySite({ lat_deg: lat, lon_deg: lon });
    renderer.draw?.();
    refresh();
  };
  skyLatInput?.addEventListener('input', syncLatLon);
  skyLonInput?.addEventListener('input', syncLatLon);

  skyFovInput?.addEventListener('input', () => {
    const fov = Number(skyFovInput.value || 46);
    if (skyFovValEl) skyFovValEl.textContent = `${fov}°`;
    renderer.camera.setFovDeg?.(fov);
    renderer.draw?.();
    refresh();
  });

  pilotHostEl.querySelector('#tf-sky-home-btn')?.addEventListener('click', () => {
    const home = engine?.gazetteer?.getHomeCity?.();
    const lat = Number.isFinite(home?.lat) ? home.lat : 22.8;
    const lon = Number.isFinite(home?.lon) ? home.lon : 86.18;
    const siteName = home?.name ? `${home.name} (Earth)` : 'Jamshedpur (Earth)';
    if (skyBodySel) skyBodySel.value = 'earth';
    if (skyLatInput) skyLatInput.value = String(lat);
    if (skyLonInput) skyLonInput.value = String(lon);
    activateFrameMode('sky-dome', {
      skySitePatch: { bodyId: 'earth', lat_deg: lat, lon_deg: lon, siteName },
    });
  });

  pilotHostEl.querySelector('#tf-sky-enter-btn')?.addEventListener('click', () => {
    activateFrameMode('sky-dome', {
      skySitePatch: {
        bodyId: skyBodySel?.value || rig?.skySite?.bodyId || 'earth',
        lat_deg: Number(skyLatInput?.value ?? rig?.skySite?.lat_deg ?? 22.8),
        lon_deg: Number(skyLonInput?.value ?? rig?.skySite?.lon_deg ?? 86.18),
      },
    });
  });

  // Flight controller buttons & throttle slider
  fltEngageBtn?.addEventListener('click', () => {
    if (rig?.getFrameMode?.() === 'pilot') activateFrameMode('inertial');
    else activateFrameMode('pilot');
  });
  fltViewBtn?.addEventListener('click', () => {
    if (!fc) return;
    fc.setOptions({ cockpitMode: fc.state.cockpitMode === 'first-person' ? 'third-person' : 'first-person' });
    if (rig.getFrameMode() !== 'pilot') activateFrameMode('pilot');
    renderer.draw?.();
    refresh();
  });
  fltLevelBtn?.addEventListener('click', () => {
    if (!fc) return;
    fc.setOptions({ autoLevel: !fc.state.autoLevel });
    refresh();
  });
  fltLockFrameBtn?.addEventListener('click', () => {
    if (!fc) return;
    fc.setOptions({ localFrameLock: !fc.state.localFrameLock });
    refresh();
  });
  pilotHostEl.querySelector('#tf-flt-orbit-btn')?.addEventListener('click', () => {
    if (!fc) return;
    if (rig.getFrameMode() !== 'pilot') activateFrameMode('pilot');
    fc.lockOrbit(getSelectedId?.());
    onRequestCruiseLoop?.();
    refresh();
    toast?.('Autopilot locked onto circular orbit');
  });
  pilotHostEl.querySelector('#tf-flt-cruise-btn')?.addEventListener('click', () => {
    if (!fc) return;
    if (rig.getFrameMode() !== 'pilot') activateFrameMode('pilot');
    const tid = getSelectedId?.() || 'saturn';
    fc.cruiseToTarget(tid);
    onRequestCruiseLoop?.();
    refresh();
    toast?.(`Pilot autopilot cruising to ${tid}`);
  });
  const handleBrake = () => {
    fc?.brakeHover();
    if (throttleInputEl) throttleInputEl.value = '0';
    renderer.draw?.();
    refresh();
  };
  pilotHostEl.querySelector('#tf-flt-brake-btn')?.addEventListener('click', handleBrake);
  throttleBrakeBtn?.addEventListener('click', handleBrake);

  pilotHostEl.querySelector('#tf-flt-home-btn')?.addEventListener('click', () => {
    if (!fc) return;
    if (rig.getFrameMode() !== 'pilot') activateFrameMode('pilot');
    fc.snapHome(getLatestSnapshot?.());
    if (throttleInputEl) throttleInputEl.value = '0';
    renderer.draw?.();
    refresh();
    toast?.('Snapped Pilot safely near Earth');
  });

  throttleInputEl?.addEventListener('input', () => {
    if (!fc) return;
    if (rig.getFrameMode() !== 'pilot') activateFrameMode('pilot');
    fc.setThrottle(Number(throttleInputEl.value || 0));
    onRequestCruiseLoop?.();
    refresh();
  });

  surfacePromptEl?.querySelector('#tf-pilot-enter-sky-btn')?.addEventListener('click', () => {
    const bId = fc?.state?.nearSurfacePromptBodyId;
    if (!bId) return;
    const bMeta = ephemeris?.getBody?.(bId);
    activateFrameMode('sky-dome', {
      skySitePatch: { bodyId: bId, siteName: bMeta?.name || bId, lat_deg: 0, lon_deg: 0 },
    });
  });

  function refresh() {
    if (!rig) return;
    const curFrame = rig.getFrameMode();
    for (const btn of pilotHostEl.querySelectorAll('[data-tfframe]')) {
      btn.className = `pill-btn ${btn.dataset.tfframe === curFrame ? 'active active-exact' : ''}`;
    }

    if (skyBodySel && skyBodySel.value !== rig.skySite.bodyId && solidBodies.some((b) => b.id === rig.skySite.bodyId)) {
      skyBodySel.value = rig.skySite.bodyId;
    }
    if (skyLatValEl) skyLatValEl.textContent = `${rig.skySite.lat_deg.toFixed(1)}°`;
    if (skyLonValEl) skyLonValEl.textContent = `${rig.skySite.lon_deg.toFixed(1)}°`;
    const fov = Math.round(renderer?.camera?.state?.fov_deg || 46);
    if (skyFovInput && Math.abs(Number(skyFovInput.value) - fov) >= 1) skyFovInput.value = String(fov);
    if (skyFovValEl) skyFovValEl.textContent = `${fov}°`;

    const sceneProj = renderer?.getSceneProjection?.();
    const fCtx = sceneProj?.frameCtx;
    if (skyReadoutEl) {
      let s = fCtx?.frameMode === 'sky-dome' ? fCtx.skySunAltAz : null;
      let t = fCtx?.frameMode === 'sky-dome' ? fCtx.skyTargetAltAz : null;
      if (curFrame === 'sky-dome' && !s) {
        const snap = getLatestSnapshot?.();
        const catalog = ephemeris?.listBodies?.() ?? [];
        const bMeta = catalog.find((b) => b.id === rig.skySite.bodyId);
        const bSt = snap?.bodies?.[rig.skySite.bodyId];
        const sunMeta = catalog.find((b) => b.id === 'sun');
        if (bMeta && bSt?.rVec && snap?.bodies?.sun) {
          const enu = computeSurfaceEnuFrame({
            body: bMeta,
            bodyState: bSt,
            parentState: bMeta.parentId ? snap.bodies[bMeta.parentId] : null,
            lat_deg: rig.skySite.lat_deg,
            lon_deg: rig.skySite.lon_deg,
            jdTdb: snap.jdTdb ?? 2451545.0,
            splitEpoch: snap.tdbSplit ?? null,
            frames: engine?.frames,
            auM: engine?.constants?.AU?.value,
          });
          s = computeSkyBodyAltAz(enu, snap.bodies.sun, sunMeta);
          const selId = getSelectedId?.();
          if (selId && selId !== bMeta.id && snap.bodies[selId]) {
            t = computeSkyBodyAltAz(enu, snap.bodies[selId], catalog.find((b) => b.id === selId));
          }
        }
      }
      if (curFrame === 'sky-dome' && s) {
        skyReadoutEl.textContent = `${rig.skySite.siteName || rig.skySite.bodyId} · Sun Alt ${s.altitude_deg.toFixed(1)}° Az ${s.azimuth_deg.toFixed(1)}°`
          + (t ? ` · Target Alt ${t.altitude_deg.toFixed(1)}°` : '');
      } else {
        skyReadoutEl.textContent = 'Ready: Stand on Earth, Moon, Mars, Io, Titan or Ceres in True 1:1 angular sky.';
      }
    }

    if (fltEngageBtn) {
      fltEngageBtn.textContent = curFrame === 'pilot' ? 'Exit Pilot to Orbit' : 'Engage Guided Pilot';
    }
    if (fltViewBtn && fc) {
      fltViewBtn.textContent = fc.state.cockpitMode === 'third-person' ? '3rd-Person Probe' : '1st-Person Cockpit';
    }
    if (fltLevelBtn && fc) {
      fltLevelBtn.textContent = fc.state.autoLevel ? 'Auto-Level ✓' : 'Free Roll (Q/E)';
      fltLevelBtn.className = `pill-btn ${fc.state.autoLevel ? 'active' : 'active-warn'}`;
    }
    if (fltLockFrameBtn && fc) {
      fltLockFrameBtn.textContent = fc.state.localFrameLock ? 'Local Frame Lock ✓' : 'Helio Uncoupled';
      fltLockFrameBtn.className = `pill-btn ${fc.state.localFrameLock ? 'active' : ''}`;
    }

    if (fc && fltTelemEl) {
      const te = fc.getTelemetry(getSelectedId?.(), getLatestSnapshot?.());
      const vMax = computeAutoMaxSpeedAU_s(te.nearestSurfaceDist_AU);
      const vMaxTxt = vMax > 0.01 ? `${vMax.toFixed(2)} AU/s` : `${Math.round((vMax * 149597870.7))} km/s`;
      if (throttleVmaxEl) throttleVmaxEl.textContent = `Max ${vMaxTxt}`;
      fltTelemEl.textContent = curFrame === 'pilot'
        ? `${te.autopilotKind ? `[AUTO:${te.autopilotKind.toUpperCase()}] ` : ''}Speed ${te.speed_kms.toFixed(1)} km/s · Max ${vMaxTxt} · Near ${te.nearestBodyName}`
        : `Ready (ScaleMode: ${getScaleMode?.() || 'enhanced'})`;
    }

    if (throttleWrapEl) {
      throttleWrapEl.style.display = curFrame === 'pilot' ? 'flex' : 'none';
    }
    if (surfacePromptEl) {
      const nearId = curFrame === 'pilot' ? fc?.state?.nearSurfacePromptBodyId : null;
      surfacePromptEl.style.display = nearId ? 'inline-flex' : 'none';
      const lbl = surfacePromptEl.querySelector('#tf-pilot-enter-sky-btn');
      if (lbl && nearId) lbl.textContent = `Land / Sky-Dome (${nearId})`;
    }
  }

  function step(dt_s = 1 / 60) {
    if (!rig || rig.getFrameMode() !== 'pilot' || !fc?.state?.active) return false;
    const snap = getLatestSnapshot?.();
    const catalog = ephemeris?.listBodies?.() ?? [];
    fc.step(dt_s, { catalog, snapshot: snap });
    refresh();
    return Boolean(
      fc.state.active
      && (Math.abs(fc.state.throttle) > 0.01 || Math.hypot(...fc.state.vel_AU_s) > 1e-11 || fc.state.autopilot),
    );
  }

  return {
    refresh,
    step,
    activateFrameMode,
    destroy() {},
  };
}
