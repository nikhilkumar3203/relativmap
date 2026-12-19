/**
 * RelativMap TIMEFLOW Stage 7 (v5.9.0) Playable Relativity, Photon Rides, Black Hole Lab & Deep-Time HZ Controller.
 */

import { escapeHtml } from './badges.js';

export const RELATIVITY_LAB_TABS = Object.freeze([
  { id: 'photon', label: '1. 1c Photon Ride' },
  { id: 'blackhole', label: '2. Black Hole Lab' },
  { id: 'cockpit', label: '3. 0.99c Cockpit' },
  { id: 'habzone', label: '4. Solar HZ Track' },
]);

export function createTimeflowRelativityLabController({
  hostEl = null,
  engine = null,
  renderer = null,
  inspector = null,
  toast = null,
  formatDuration = (s) => `${s.toFixed(2)} s`,
  getCatalog = () => [],
  getSnapshot = () => null,
  getSimMode = () => 'ephemeris',
  ensureNBodyMode = null,
  getActiveSim = () => null,
  onLaunchOrbitalCraft = null,
  onSetSpeedAndPlay = null,
  onSyncSnapshot = null,
  onFocusBody = null,
} = {}) {
  if (!hostEl || !engine?.relativitySim) return null;

  let activeTab = 'photon';

  // Photon Ride state
  let photonOriginId = 'sun';
  let photonTargetId = 'earth';
  let photonIncludeShapiro = true;
  let photonActive = false;
  let photonPlaying = false;
  let photonElapsed_s = 0;
  let lastPhotonRes = null;

  // Black Hole Lab state
  let bhActive = false;
  let bhPresetId = 'sun-1msun';
  let bhSpinChi = 0.0;
  let bhCustomMassSolar = null;
  let lastBhRes = null;

  // Relativistic 0.99c Cockpit state
  let flightBeta = 0.0;
  let lastFlightRes = null;

  // Deep-Time Habitable Zone state
  let hzVisible = false;
  let solarAge_Gyr = 4.57;
  let lastHzRes = null;

  function buildRendererState() {
    const camForward = renderer?.camera?.getBasis?.()?.forward ?? [0, 1, 0];
    if (flightBeta > 0.0001) {
      lastFlightRes = engine.relativitySim.evaluateRelativisticFlight({
        beta: flightBeta,
        headingUnit: camForward,
      });
    } else {
      lastFlightRes = null;
    }

    if (hzVisible) {
      lastHzRes = engine.relativitySim.evaluateSolarHabitableZone({ age_Gyr: solarAge_Gyr });
    } else {
      lastHzRes = null;
    }

    if (bhActive) {
      lastBhRes = engine.relativitySim.evaluateBlackHoleLab({
        presetId: bhPresetId,
        mass_solar: bhCustomMassSolar,
        spinChi: bhSpinChi,
      });
    } else {
      lastBhRes = null;
    }

    const snap = getSnapshot?.();
    if (photonActive && snap?.bodies?.[photonOriginId]?.rVec && snap?.bodies?.[photonTargetId]?.rVec && photonOriginId !== photonTargetId) {
      lastPhotonRes = engine.relativitySim.evaluatePhotonPulse({
        originPos_m: snap.bodies[photonOriginId].rVec,
        targetPos_m: snap.bodies[photonTargetId].rVec,
        elapsed_s: photonElapsed_s,
        includeShapiro: photonIncludeShapiro,
        originName: snap.bodies[photonOriginId].name ?? photonOriginId,
        targetName: snap.bodies[photonTargetId].name ?? photonTargetId,
      });
    } else if (!photonActive) {
      lastPhotonRes = null;
    }

    return {
      beta: flightBeta,
      gamma: lastFlightRes?.value?.gamma ?? 1,
      headingUnit: lastFlightRes?.value?.headingUnit ?? camForward,
      blackHole: bhActive && lastBhRes?.value ? { active: true, ...lastBhRes.value } : null,
      photonPulse: photonActive && lastPhotonRes?.value ? lastPhotonRes.value : null,
      habitableZone: hzVisible && lastHzRes?.value ? lastHzRes.value : null,
    };
  }

  function pushToRenderer({ redraw = true } = {}) {
    const state = buildRendererState();
    renderer?.setRelativityState?.(state);
    if (redraw) renderer?.draw?.();
    return state;
  }

  function launchPhotonPreset(presetId = 'sun-earth') {
    const p = engine.relativitySim.photonPresets.find((x) => x.id === presetId) ?? engine.relativitySim.photonPresets[0];
    photonOriginId = p.originId;
    photonTargetId = p.targetId;
    photonActive = true;
    photonPlaying = true;
    photonElapsed_s = 0;
    onSetSpeedAndPlay?.(p.suggestedSpeed, true);
    onFocusBody?.(photonOriginId);
    pushToRenderer();
    render();
    toast?.(`1c Photon pulse launched: ${p.label}`);
  }

  function toggleReplaceSunBlackHole(forceState = null) {
    bhActive = forceState !== null ? Boolean(forceState) : !bhActive;
    if (bhActive) {
      bhPresetId = 'sun-1msun';
      bhCustomMassSolar = 1.0;
      bhSpinChi = 0.0;
      onFocusBody?.('sun');
      toast?.('Sun replaced with 1 M☉ Black Hole (r_s ≈ 2.95 km) — planetary orbits stay unchanged!');
    } else {
      toast?.('Restored G2V Solar visual state.');
    }
    pushToRenderer();
    render();
  }

  function launchIscoProbe() {
    if (getSimMode?.() === 'ephemeris') ensureNBodyMode?.();
    const sim = getActiveSim?.();
    if (!sim || !onLaunchOrbitalCraft) return null;
    bhActive = true;
    const bh = engine.relativitySim.evaluateBlackHoleLab({
      presetId: bhPresetId,
      mass_solar: bhCustomMassSolar,
      spinChi: bhSpinChi,
    }).value;
    // Launch a probe cleanly near innermost observable solar-scaled relativistic flyby (e.g. 0.025 AU around 1 Msun or ~3.5 r_s visual)
    const auM = engine.constants.AU.value;
    const rSpawn = bh.mass_solar > 1e5 ? Math.max(bh.isco_m * 1.15, 0.05 * auM) : 0.12 * auM;
    const vCirc = Math.sqrt((sim.gm[sim.centralIndex ?? 0] || engine.constants.GM_sun.value) / rSpawn);
    const res = onLaunchOrbitalCraft({
      id: 'craft-bh-probe',
      name: 'ISCO-RelativProbe',
      rVec: [rSpawn, 0, 0],
      vVec: [0, vCirc, 0],
      colorHex: '#FB923C',
    });
    pushToRenderer();
    render();
    toast?.('Launched massless Relativity Probe into deep solar well.');
    return res;
  }

  function setCockpitBeta(betaVal) {
    flightBeta = Math.max(0, Math.min(0.995, Number(betaVal) || 0));
    pushToRenderer();
    render();
  }

  function setHabitableZoneAge(ageGyr, visible = true) {
    solarAge_Gyr = Math.max(0.05, Math.min(12.15, Number(ageGyr) || 4.57));
    hzVisible = Boolean(visible);
    pushToRenderer();
    render();
  }

  function step(deltaReal_s = 0.016, simSpeedMult = 1) {
    if (!photonActive || !photonPlaying) return false;
    const dtSim = Math.max(0.001, Math.min(1e4, Math.abs(deltaReal_s) * Math.max(1, Math.min(600, Math.abs(simSpeedMult) || 1))));
    photonElapsed_s += dtSim;
    const st = pushToRenderer({ redraw: false });
    if (st.photonPulse?.arrived) {
      photonPlaying = false;
      render();
      toast?.(`Photon reached ${st.photonPulse.targetName} in ${formatDuration(st.photonPulse.vacuumTime_s)}`);
    } else if (activeTab === 'photon') {
      const progEl = hostEl.querySelector('#tf-rel-photon-readout');
      if (progEl && st.photonPulse) {
        progEl.textContent = `${(st.photonPulse.progress * 100).toFixed(1)}% · ${st.photonPulse.traveled_AU.toFixed(4)} AU · ${formatDuration(st.photonPulse.elapsed_s)}`;
      }
    }
    return true;
  }

  function render() {
    const state = buildRendererState();
    renderer?.setRelativityState?.(state);

    const cat = getCatalog().filter((b) => b.id === 'sun' || b.kind === 'planet' || b.kind === 'moon' || b.kind === 'dwarf-planet');
    const optsFor = (sel) => cat.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === sel ? ' selected' : ''}>${escapeHtml(b.name)}</option>`).join('');

    let bodyHtml = '';
    if (activeTab === 'photon') {
      const pp = lastPhotonRes?.value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Follow a Photon (1c Null Ray):</strong> watch an actual $c = 299,792\text{ km/s}$ light pulse cross real interplanetary gaps in TIMEFLOW, exposing light-lag &amp; grazing solar <em>Shapiro GR delay</em>.</li>
        </ul>
        <div class="pill-row" style="margin-bottom:6px;">
          ${engine.relativitySim.photonPresets.map((p) => `<button type="button" class="pill-btn ${photonActive && photonOriginId === p.originId && photonTargetId === p.targetId ? 'active active-sr' : ''}" data-tfphpre="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`).join('')}
        </div>
        <div class="tf-cmp-picker-row" style="margin-bottom:6px;">
          <select id="tf-ph-origin" aria-label="Photon Origin">${optsFor(photonOriginId)}</select>
          <span class="mono" style="font-size:11px;">&rarr;</span>
          <select id="tf-ph-target" aria-label="Photon Target">${optsFor(photonTargetId)}</select>
        </div>
        <div class="btn-row" style="margin-bottom:6px;align-items:center;">
          <button id="tf-ph-shapiro" class="pill-btn ${photonIncludeShapiro ? 'active active-exact' : ''}" type="button">+ Solar Shapiro GR</button>
          <button id="tf-ph-launch" class="btn btn-sm btn-primary" type="button">${photonActive ? 'Relaunch 1c Pulse' : 'Launch 1c Photon'}</button>
          ${photonActive ? `<button id="tf-ph-stop" class="btn btn-sm" type="button">Clear Ray</button>` : ''}
        </div>
        ${pp ? `
          <div class="field" style="margin-bottom:6px;">
            <label for="tf-ph-scrub">Photon Scrub: <span id="tf-rel-photon-readout" class="mono">${(pp.progress * 100).toFixed(1)}% · ${pp.traveled_AU.toFixed(4)} AU · ${escapeHtml(formatDuration(pp.elapsed_s))}</span></label>
            <input id="tf-ph-scrub" type="range" min="0" max="100" step="0.5" value="${(pp.progress * 100).toFixed(1)}" />
          </div>
          <div class="metric-grid cols-3">
            <div class="metric-box">
              <div class="metric-top"><span class="metric-label">1c Light Time</span></div>
              <div class="metric-value exact mono" style="font-size:11.5px;">${escapeHtml(formatDuration(pp.vacuumTime_s))}</div>
              <div class="metric-sub mono">${pp.distance_AU.toFixed(4)} AU</div>
            </div>
            <div class="metric-box">
              <div class="metric-top"><span class="metric-label">Shapiro GR Lag</span></div>
              <div class="metric-value sr mono" style="font-size:11.5px;">${pp.occultedBySun ? 'Occulted' : `+${pp.shapiroExcess_us.toFixed(2)} µs`}</div>
              <div class="metric-sub mono">${pp.passesSunSide ? `b=${pp.impactParameter_rSun.toFixed(1)} R☉` : 'Direct sky'}</div>
            </div>
            <div class="metric-box">
              <div class="metric-top"><span class="metric-label">Solar Limb Bend</span></div>
              <div class="metric-value mono" style="font-size:11.5px;">${pp.limbDeflection_arcsec.toFixed(3)}&Prime;</div>
              <div class="metric-sub mono">${pp.arrived ? 'Arrived' : 'In Flight'}</div>
            </div>
          </div>
        ` : ''}
      `;
    } else if (activeTab === 'blackhole') {
      const bv = lastBhRes?.value ?? engine.relativitySim.evaluateBlackHoleLab({ presetId: bhPresetId, mass_solar: bhCustomMassSolar, spinChi: bhSpinChi }).value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Black Hole Lab &amp; Einstein Lensing:</strong> swap the Sun cleanly to a $1\,M_\odot$ Black Hole (proving $GM/r^2$ keeps planets in unchanged orbits!) or dial Kerr spin $a_*$ up to $0.998$ to shrink the photon sphere &amp; ISCO.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;">
          <button id="tf-bh-sunswap" class="btn btn-sm ${bhActive ? 'btn-warn' : 'btn-primary'}" type="button">${bhActive ? 'Restore Normal Sun' : 'Replace Sun with 1 M☉ Black Hole'}</button>
          <button id="tf-bh-probe" class="btn btn-sm btn-exact" type="button">Launch Deep-Well Probe</button>
        </div>
        <div class="pill-row" style="margin-bottom:6px;">
          ${engine.relativitySim.blackHolePresets.map((p) => `<button type="button" class="pill-btn ${p.id === bhPresetId ? 'active active-sr' : ''}" data-tfbhpre="${escapeHtml(p.id)}">${escapeHtml(p.id)}</button>`).join('')}
        </div>
        <div class="field-grid" style="margin-bottom:6px;">
          <div class="field">
            <label for="tf-bh-spin">Kerr Spin a*: <span class="mono">${bhSpinChi.toFixed(3)}</span></label>
            <input id="tf-bh-spin" type="range" min="0" max="0.998" step="0.01" value="${bhSpinChi}" />
          </div>
        </div>
        <div id="tf-bh-badge-slot" style="margin-bottom:6px;"></div>
        <div class="metric-grid cols-3">
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Horizon r_s / r_+</span></div>
            <div class="metric-value warn mono" style="font-size:11.5px;">${bv.rs_km < 1e4 ? `${bv.rs_km.toFixed(2)} km` : `${bv.rs_AU.toFixed(3)} AU`}</div>
            <div class="metric-sub mono">r_+ ${(bv.rPlus_m / 1000).toExponential(2)} km</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Photon / ISCO</span></div>
            <div class="metric-value sr mono" style="font-size:11.5px;">${(bv.photonSphere_m / 1000).toExponential(2)} km</div>
            <div class="metric-sub mono">ISCO ${(bv.isco_m / bv.rs_m * 2).toFixed(2)} r_g</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Clock &amp; Tidal</span></div>
            <div class="metric-value exact mono" style="font-size:11.5px;">d&tau;/dt ${(bv.dtauOverDtInf).toFixed(6)}</div>
            <div class="metric-sub mono">${bv.tidalAccel2m_g.toExponential(1)} g / 2m</div>
          </div>
        </div>
      `;
    } else if (activeTab === 'cockpit') {
      const fv = lastFlightRes?.value ?? engine.relativitySim.evaluateRelativisticFlight({ beta: flightBeta }).value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>0&ndash;0.995c Relativistic Cockpit:</strong> push ship speed toward $c$ to trigger real GPU Lorentz <em>stellar aberration</em> (forward searchlight compression) and relativistic <em>Doppler blueshift/redshift</em> across all sky stars.</li>
        </ul>
        <div class="pill-row" style="margin-bottom:6px;">
          ${[0, 0.25, 0.6, 0.9, 0.99].map((b) => `<button type="button" class="pill-btn ${Math.abs(flightBeta - b) < 0.01 ? 'active active-sr' : ''}" data-tfrelbeta="${b}">${b === 0 ? 'Rest (0c)' : `${b}c`}</button>`).join('')}
        </div>
        <div class="field" style="margin-bottom:6px;">
          <label for="tf-rel-beta">Ship Velocity &beta; = v/c: <span class="mono">${flightBeta.toFixed(3)}c (&gamma;=${fv.gamma.toFixed(2)})</span></label>
          <input id="tf-rel-beta" type="range" min="0" max="0.995" step="0.005" value="${flightBeta}" />
        </div>
        <div id="tf-fl-badge-slot" style="margin-bottom:6px;"></div>
        <div class="metric-grid cols-3">
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Lorentz &gamma; / Clock</span></div>
            <div class="metric-value sr mono" style="font-size:11.5px;">&gamma; = ${fv.gamma.toFixed(3)}</div>
            <div class="metric-sub mono">d&tau;/dt = ${(fv.clockRateRatio * 100).toFixed(1)}%</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Searchlight 90&deg; &rarr;</span></div>
            <div class="metric-value exact mono" style="font-size:11.5px;">${fv.perpStarApparentDeg.toFixed(1)}&deg;</div>
            <div class="metric-sub mono">Bow star compression</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Doppler Bow / Stern</span></div>
            <div class="metric-value warn mono" style="font-size:11.5px;">${fv.dopplerBow.toFixed(2)}&times; / ${fv.dopplerStern.toFixed(2)}&times;</div>
            <div class="metric-sub mono">Blueshift vs Redshift</div>
          </div>
        </div>
      `;
    } else {
      const hv = lastHzRes?.value ?? engine.relativitySim.evaluateSolarHabitableZone({ age_Gyr: solarAge_Gyr }).value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Deep-Time Solar Habitable Zone Track:</strong> scrub solar evolution across $0\text{–}12.1\text{ Gyr}$ coupled to <code>astrophysics.stellarEvolutionTrack(1.0)</code> and watch the emerald conservative Habitable Zone expand outward across orbits.</li>
        </ul>
        <div class="pill-row" style="margin-bottom:6px;">
          ${[
            { a: 0.5, l: 'Early 0.5 Gyr' },
            { a: 4.57, l: 'Present 4.57 Gyr' },
            { a: 10.5, l: 'Subgiant 10.5 Gyr' },
            { a: 11.95, l: 'Red Giant 11.95 Gyr' },
          ].map((m) => `<button type="button" class="pill-btn ${Math.abs(solarAge_Gyr - m.a) < 0.2 ? 'active active-exact' : ''}" data-tfhzage="${m.a}">${escapeHtml(m.l)}</button>`).join('')}
        </div>
        <div class="field-grid" style="margin-bottom:6px;align-items:end;">
          <div class="field">
            <label for="tf-hz-age">Solar Age: <span class="mono">${solarAge_Gyr.toFixed(2)} Gyr</span></label>
            <input id="tf-hz-age" type="range" min="0.05" max="12.15" step="0.05" value="${solarAge_Gyr}" />
          </div>
          <div class="btn-row">
            <button id="tf-hz-toggle" class="pill-btn ${hzVisible ? 'active active-exact' : ''}" type="button">${hzVisible ? 'HZ Ring ON' : 'Show HZ Ring'}</button>
          </div>
        </div>
        <div class="metric-grid cols-3">
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Solar Luminosity</span></div>
            <div class="metric-value warn mono" style="font-size:11.5px;">${hv.luminosity_solar < 10 ? hv.luminosity_solar.toFixed(2) : Math.round(hv.luminosity_solar).toLocaleString()} L☉</div>
            <div class="metric-sub mono">${escapeHtml(hv.phaseLabel)}</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Habitable Zone</span></div>
            <div class="metric-value exact mono" style="font-size:11.5px;">${hv.hzInner_AU.toFixed(2)}–${hv.hzOuter_AU.toFixed(2)} AU</div>
            <div class="metric-sub mono">R☉=${hv.radius_solar.toFixed(2)} R☉</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Earth Status</span></div>
            <div class="metric-value sr mono" style="font-size:11px;">${escapeHtml(hv.earthStatus)}</div>
            <div class="metric-sub mono">T_eq ${Math.round(hv.teqEarth_K)} K</div>
          </div>
        </div>
      `;
    }

    hostEl.innerHTML = `
      <div class="tf-rel-card">
        <div class="manual-nav" role="tablist" aria-label="TIMEFLOW Playable Relativity Lab" style="margin-bottom:8px;">
          ${RELATIVITY_LAB_TABS.map((t) => `<button type="button" class="manual-nav-btn ${t.id === activeTab ? 'active' : ''}" data-tfreltab="${t.id}">${escapeHtml(t.label)}</button>`).join('')}
        </div>
        ${bodyHtml}
      </div>
    `;

    for (const tb of hostEl.querySelectorAll('[data-tfreltab]')) {
      tb.addEventListener('click', () => {
        activeTab = tb.dataset.tfreltab;
        render();
      });
    }

    if (activeTab === 'photon') {
      for (const b of hostEl.querySelectorAll('[data-tfphpre]')) {
        b.addEventListener('click', () => launchPhotonPreset(b.dataset.tfphpre));
      }
      hostEl.querySelector('#tf-ph-origin')?.addEventListener('change', (e) => {
        photonOriginId = e.target.value;
        photonElapsed_s = 0;
        if (photonActive) pushToRenderer();
        render();
      });
      hostEl.querySelector('#tf-ph-target')?.addEventListener('change', (e) => {
        photonTargetId = e.target.value;
        photonElapsed_s = 0;
        if (photonActive) pushToRenderer();
        render();
      });
      hostEl.querySelector('#tf-ph-shapiro')?.addEventListener('click', () => {
        photonIncludeShapiro = !photonIncludeShapiro;
        pushToRenderer();
        render();
      });
      hostEl.querySelector('#tf-ph-launch')?.addEventListener('click', () => {
        photonActive = true;
        photonPlaying = true;
        photonElapsed_s = 0;
        onSetSpeedAndPlay?.(10, true);
        pushToRenderer();
        render();
      });
      hostEl.querySelector('#tf-ph-stop')?.addEventListener('click', () => {
        photonActive = false;
        photonPlaying = false;
        photonElapsed_s = 0;
        pushToRenderer();
        render();
      });
      hostEl.querySelector('#tf-ph-scrub')?.addEventListener('input', (e) => {
        const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100;
        photonPlaying = false;
        const vacT = lastPhotonRes?.value?.vacuumTime_s || 499;
        photonElapsed_s = vacT * pct;
        pushToRenderer();
        render();
      });
    } else if (activeTab === 'blackhole') {
      const slot = hostEl.querySelector('#tf-bh-badge-slot');
      if (slot && lastBhRes && inspector?.makeBadgeButton) {
        slot.appendChild(inspector.makeBadgeButton(lastBhRes, 'Kerr / Schwarzschild Black Hole Lab'));
      }
      hostEl.querySelector('#tf-bh-sunswap')?.addEventListener('click', () => toggleReplaceSunBlackHole());
      hostEl.querySelector('#tf-bh-probe')?.addEventListener('click', () => launchIscoProbe());
      for (const b of hostEl.querySelectorAll('[data-tfbhpre]')) {
        b.addEventListener('click', () => {
          bhPresetId = b.dataset.tfbhpre;
          const p = engine.relativitySim.blackHolePresets.find((x) => x.id === bhPresetId);
          if (p) {
            bhCustomMassSolar = p.mass_solar;
            bhSpinChi = p.spinChi;
          }
          bhActive = true;
          pushToRenderer();
          render();
        });
      }
      hostEl.querySelector('#tf-bh-spin')?.addEventListener('input', (e) => {
        bhSpinChi = Number(e.target.value) || 0;
        bhActive = true;
        pushToRenderer();
        render();
      });
    } else if (activeTab === 'cockpit') {
      const slot = hostEl.querySelector('#tf-fl-badge-slot');
      if (slot && lastFlightRes && inspector?.makeBadgeButton) {
        slot.appendChild(inspector.makeBadgeButton(lastFlightRes, 'Relativistic Cockpit Kinematics'));
      }
      for (const b of hostEl.querySelectorAll('[data-tfrelbeta]')) {
        b.addEventListener('click', () => setCockpitBeta(Number(b.dataset.tfrelbeta)));
      }
      hostEl.querySelector('#tf-rel-beta')?.addEventListener('input', (e) => setCockpitBeta(Number(e.target.value)));
    } else {
      for (const b of hostEl.querySelectorAll('[data-tfhzage]')) {
        b.addEventListener('click', () => setHabitableZoneAge(Number(b.dataset.tfhzage), true));
      }
      hostEl.querySelector('#tf-hz-age')?.addEventListener('input', (e) => setHabitableZoneAge(Number(e.target.value), true));
      hostEl.querySelector('#tf-hz-toggle')?.addEventListener('click', () => {
        hzVisible = !hzVisible;
        pushToRenderer();
        render();
      });
    }
  }

  render();

  return {
    render,
    refresh: () => pushToRenderer({ redraw: false }),
    step,
    setTab: (tabId) => {
      activeTab = tabId;
      render();
    },
    launchPhotonPreset,
    toggleReplaceSunBlackHole,
    launchIscoProbe,
    setCockpitBeta,
    setHabitableZoneAge,
    getState: () => ({
      activeTab,
      photonActive,
      photonPlaying,
      photonElapsed_s,
      bhActive,
      bhPresetId,
      bhSpinChi,
      flightBeta,
      hzVisible,
      solarAge_Gyr,
      photonResult: lastPhotonRes?.value ?? null,
      blackHoleResult: lastBhRes?.value ?? null,
      flightResult: lastFlightRes?.value ?? null,
      hzResult: lastHzRes?.value ?? null,
    }),
    destroy: () => {
      photonActive = false;
      bhActive = false;
      flightBeta = 0;
      hzVisible = false;
      renderer?.setRelativityState?.(null);
      if (hostEl) hostEl.innerHTML = '';
    },
  };
}
