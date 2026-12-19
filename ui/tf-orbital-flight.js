/**
 * RelativMap TIMEFLOW Stage 6 (v5.8.0) Physical Orbital Flight & Spacecraft Burn Controller.
 * Manages:
 *  - Massless test spacecraft launch into Symplectic/RK45 N-Body engine
 *  - Mandatory Physical (True 1:1) / Local scale enforcement (never fires GM/r^2 burns in distorted Enhanced/Schematic scale)
 *  - Reverse-time replay lock preventing non-reversible burns when scrubbing backward
 *  - 6 Auto-aligned orbital burn directions (Prograde, Retrograde, Radial In/Out, Normal/Anti-Normal)
 *  - Live osculating Apoapsis (AP), Periapsis (PE), and Closest Approach (CA) 3D overlay markers
 */

import { escapeHtml } from './badges.js';

export const BURN_LOCK_MODES = Object.freeze([
  { id: 'prograde', label: 'Prograde (+v)', hint: 'Raise opposite side of orbit (apoapsis)' },
  { id: 'retrograde', label: 'Retrograde (-v)', hint: 'Lower opposite side / slow for capture' },
  { id: 'radial-in', label: 'Radial In', hint: 'Rotate orbital apsides inward' },
  { id: 'radial-out', label: 'Radial Out', hint: 'Rotate orbital apsides outward' },
  { id: 'normal', label: 'Normal (+h)', hint: 'Tilt orbital inclination northward' },
  { id: 'anti-normal', label: 'Anti-Normal (-h)', hint: 'Tilt orbital inclination southward' },
]);

export function createTimeflowOrbitalFlightController({
  hostEl = null,
  engine = null,
  renderer = null,
  toast = null,
  getCatalog = () => [],
  getSelectedId = () => 'earth',
  getReferenceId = () => 'sun',
  getScaleMode = () => 'enhanced',
  setScaleMode = null,
  getSimMode = () => 'ephemeris',
  ensureNBodyMode = null,
  getActiveSim = () => null,
  getWorkerBridge = () => null,
  getClockState = () => ({ direction: 1, paused: false }),
  onSelectCraft = null,
  onSyncSnapshot = null,
  onAfterBurn = null,
} = {}) {
  if (!hostEl || !engine) return null;

  let activeCraftId = 'craft-1';
  let burnLock = 'prograde';
  let burnDv_ms = 500;
  let caTargetId = 'mars';
  let lastCraftMarkers = null;

  function ensurePhysicalOrLocalScale({ quiet = false } = {}) {
    const cur = getScaleMode?.() ?? 'enhanced';
    if (cur === 'physical' || cur === 'local') return cur;
    const next = 'local';
    setScaleMode?.(next, { quiet: true });
    if (!quiet) {
      toast?.('Physical Orbital Flight switched scale to Local (1:1 ratios) so GM/r² gravity matches flight.');
    }
    return next;
  }

  function hasActiveCraft() {
    const sim = getActiveSim?.();
    return Boolean(sim && (sim.tpMeta ?? []).some((m) => m.id === activeCraftId));
  }

  function getActiveCraftMeta() {
    const sim = getActiveSim?.();
    return (sim?.tpMeta ?? []).find((m) => m.id === activeCraftId) ?? null;
  }

  function computeLaunchStateForSelected() {
    const sim = getActiveSim?.();
    if (!sim) return null;
    const snap = engine.nbody.getSnapshot(sim, { frameOrigin: 'helio' }).value;
    const selId = getSelectedId?.() || 'earth';
    const b = snap.bodies[selId] ?? snap.bodies.earth ?? snap.bodies.sun;
    if (!b) return null;

    if (b.id === 'sun') {
      const auM = engine.constants.AU.value;
      const muSun = engine.constants.GM_sun.value;
      const r0 = 1.0 * auM;
      const v0 = Math.sqrt(muSun / r0);
      return {
        id: activeCraftId,
        name: 'RelativProbe-1',
        parentId: 'sun',
        rVec: [r0, 0, 0],
        vVec: [0, v0, 0],
        colorHex: '#22D3EE',
        burnLock,
      };
    }

    // Spawn cleanly in high circular orbit outside selected planet/moon well (~4.5 * radius_m)
    const muHost = b.gm_m3s2 > 0 ? b.gm_m3s2 : 3.986004418e14;
    const rOrbit = Math.max((b.radius_m || 6371000) * 4.5, 2.2e7);
    const vCirc = Math.sqrt(muHost / rOrbit);
    return {
      id: activeCraftId,
      name: `Orbiter-${b.name}`,
      parentId: b.id,
      rVec: [b.rVec[0] + rOrbit, b.rVec[1], b.rVec[2]],
      vVec: [b.vVec[0], b.vVec[1] + vCirc, b.vVec[2]],
      colorHex: '#22D3EE',
      burnLock,
    };
  }

  function launchCraft(customCraft = null) {
    const simMode = getSimMode?.() ?? 'ephemeris';
    if (simMode === 'ephemeris') {
      ensureNBodyMode?.();
    }
    ensurePhysicalOrLocalScale({ quiet: false });
    const sim = getActiveSim?.();
    if (!sim) {
      toast?.('Switch to Symplectic N-Body first to launch a physical spacecraft.');
      return null;
    }

    const spec = customCraft ?? computeLaunchStateForSelected();
    if (!spec) return null;
    activeCraftId = spec.id || 'craft-1';

    const bridge = getWorkerBridge?.();
    const meta = engine.nbody.launchTestCraft(sim, spec);
    if (bridge?.getState?.().workerReady) {
      bridge.postLaunchCraft({ craft: spec, replaceExistingId: activeCraftId });
    }
    updateMarkers();
    onSelectCraft?.(activeCraftId, true);
    onSyncSnapshot?.(true);
    toast?.(`Launched ${meta.name} into live N-Body integration.`);
    render();
    return meta;
  }

  function applyBurn(mode = burnLock, dv_ms = burnDv_ms) {
    const clk = getClockState?.() ?? { direction: 1 };
    if ((clk.direction ?? 1) < 0) {
      toast?.('Cannot fire thruster burn while scrubbing backward in reverse time.');
      return null;
    }
    const sim = getActiveSim?.();
    if (!sim || !hasActiveCraft()) {
      toast?.('Launch an orbiting spacecraft first before firing maneuvers.');
      return null;
    }
    ensurePhysicalOrLocalScale({ quiet: true });
    burnLock = mode;
    const burnSpec = {
      mode,
      dv_ms: Number(dv_ms) || 0,
      centralBodyId: 'auto',
    };
    const res = engine.nbody.applyCraftBurn(sim, activeCraftId, burnSpec);
    const bridge = getWorkerBridge?.();
    if (bridge?.getState?.().workerReady) {
      bridge.postApplyBurn({ craftId: activeCraftId, burn: burnSpec });
    }
    updateMarkers();
    onSyncSnapshot?.(true);
    onAfterBurn?.(res);
    toast?.(`Burn ${mode}: +${(res.appliedMag_ms / 1000).toFixed(3)} km/s around ${res.dominantBodyId}`);
    render();
    return res;
  }

  function removeCraft() {
    const sim = getActiveSim?.();
    if (sim) engine.nbody.removeTestCraft(sim, activeCraftId);
    const bridge = getWorkerBridge?.();
    if (bridge?.getState?.().workerReady) bridge.postRemoveCraft(activeCraftId);
    lastCraftMarkers = null;
    renderer?.setCraftMarkers?.(null);
    onSyncSnapshot?.(true);
    toast?.('Removed test spacecraft.');
    render();
  }

  function updateMarkers() {
    const sim = getActiveSim?.();
    if (!sim || !hasActiveCraft()) {
      lastCraftMarkers = null;
      renderer?.setCraftMarkers?.(null);
      return null;
    }
    const markers = engine.nbody.computeCraftConicMarkers(sim, activeCraftId, {
      targetBodyId: caTargetId || getReferenceId?.() || null,
      samples: 64,
    });
    lastCraftMarkers = markers;
    renderer?.setCraftMarkers?.(markers);
    return markers;
  }

  function render() {
    const active = hasActiveCraft();
    const meta = getActiveCraftMeta();
    const clk = getClockState?.() ?? { direction: 1, paused: false };
    const isReverse = (clk.direction ?? 1) < 0;
    const markers = updateMarkers();
    const cat = getCatalog().filter((b) => b.kind === 'planet' || b.kind === 'moon' || b.kind === 'asteroid');
    const targetOpts = cat.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === caTargetId ? ' selected' : ''}>${escapeHtml(b.name)}</option>`).join('');

    hostEl.innerHTML = `
      <div class="tf-orbital-card">
        <div class="tf-drawer-subhead" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>Orbital Flight &amp; Burn Controls (Massless Craft)</span>
          <span class="mono" style="font-size:10px;color:${active ? '#22D3EE' : '#94A3B8'};">${active ? escapeHtml(meta?.name || activeCraftId) : 'Standby'}</span>
        </div>
        <ul class="guide-points">
          <li><strong>True-Gravity Orbital Flight:</strong> launch a massless test spacecraft around your selected body (automatically enforces <em>Local</em> or <em>Physical 1:1</em> scale so gravity is realistic), lock 1 of 6 orbital burn axes, and watch <strong>PE / AP / Closest Approach</strong> markers bend in real time.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;">
          <button id="tf-orb-launch-btn" class="btn btn-sm btn-primary" type="button">${active ? 'Relaunch Near Selected' : 'Launch Spacecraft Here'}</button>
          ${active ? `<button id="tf-orb-focus-btn" class="btn btn-sm btn-exact" type="button">Track Craft</button>` : ''}
          ${active ? `<button id="tf-orb-remove-btn" class="btn btn-sm" type="button">Remove Craft</button>` : ''}
        </div>
        ${isReverse ? `<div class="callout warn" style="margin-bottom:6px;padding:6px 8px;font-size:11px;">Reverse-time scrub active: thrusters locked to preserve reversible trajectories.</div>` : ''}
        ${active ? `
          <ul class="guide-points">
            <li><strong>Orbital Maneuver Lock &amp; &Delta;v Thruster:</strong> choose <em>Prograde</em> to raise Apoapsis, <em>Retrograde</em> to lower Periapsis/capture, <em>Normal</em> to tilt inclination, then tap <em>Fire Burn</em>.</li>
          </ul>
          <div class="pill-row" style="margin-bottom:6px;">
            ${BURN_LOCK_MODES.map((m) => `<button type="button" class="pill-btn ${m.id === burnLock ? 'active active-sr' : ''}" data-tforblock="${m.id}" title="${escapeHtml(m.hint)}">${escapeHtml(m.label)}</button>`).join('')}
          </div>
          <div class="field-grid" style="align-items:end;">
            <div class="field">
              <label for="tf-orb-dv-slider">Burn Impulse &Delta;v: <span id="tf-orb-dv-val" class="mono">${burnDv_ms} m/s</span></label>
              <input id="tf-orb-dv-slider" type="range" min="10" max="5000" step="10" value="${burnDv_ms}" />
            </div>
            <div class="field">
              <label for="tf-orb-ca-target">Closest Approach Target</label>
              <select id="tf-orb-ca-target">${targetOpts}</select>
            </div>
          </div>
          <div class="btn-row" style="margin-top:6px;">
            <button id="tf-orb-fire-btn" class="btn btn-sm btn-warn" type="button" ${isReverse ? 'disabled' : ''}>Fire ${burnDv_ms} m/s Burn (${escapeHtml(burnLock)})</button>
          </div>
          ${markers ? `
            <div class="metric-grid cols-3" style="margin-top:6px;">
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">Dominant &middot; Ecc e</span></div>
                <div class="metric-value exact mono" style="font-size:11.5px;">${escapeHtml(markers.dominantBodyName)} &middot; ${markers.e.toFixed(3)}</div>
                <div class="metric-sub mono">${markers.isBound ? 'Bound Ellipse' : 'Escape Hyperbola'}</div>
              </div>
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">PE / AP</span></div>
                <div class="metric-value sr mono" style="font-size:11.5px;">${markers.periapsis_AU < 0.02 ? `${Math.round(markers.periapsis_m / 1000).toLocaleString()} km` : `${markers.periapsis_AU.toFixed(3)} AU`}</div>
                <div class="metric-sub mono">${markers.apoapsis_m !== null ? (markers.apoapsis_AU < 0.02 ? `AP ${Math.round(markers.apoapsis_m / 1000).toLocaleString()} km` : `AP ${markers.apoapsis_AU.toFixed(3)} AU`) : 'Unbound'}</div>
              </div>
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">Total &Delta;v / CA</span></div>
                <div class="metric-value mono" style="font-size:11.5px;">${((meta?.totalDvUsed_ms ?? 0) / 1000).toFixed(2)} km/s</div>
                <div class="metric-sub mono">${markers.closestApproach ? `CA ${(markers.closestApproach.minDist_AU < 0.05 ? `${Math.round(markers.closestApproach.minDist_km).toLocaleString()} km` : `${markers.closestApproach.minDist_AU.toFixed(3)} AU`)}` : '--'}</div>
              </div>
            </div>
          ` : ''}
        ` : ''}
      </div>
    `;

    hostEl.querySelector('#tf-orb-launch-btn')?.addEventListener('click', () => launchCraft(null));
    hostEl.querySelector('#tf-orb-focus-btn')?.addEventListener('click', () => onSelectCraft?.(activeCraftId, true));
    hostEl.querySelector('#tf-orb-remove-btn')?.addEventListener('click', () => removeCraft());

    for (const pill of hostEl.querySelectorAll('[data-tforblock]')) {
      pill.addEventListener('click', () => {
        burnLock = pill.dataset.tforblock;
        render();
      });
    }

    const dvSlider = hostEl.querySelector('#tf-orb-dv-slider');
    const dvVal = hostEl.querySelector('#tf-orb-dv-val');
    const fireBtn = hostEl.querySelector('#tf-orb-fire-btn');
    if (fireBtn) fireBtn.disabled = isReverse;
    dvSlider?.addEventListener('input', () => {
      burnDv_ms = Number(dvSlider.value) || 500;
      if (dvVal) dvVal.textContent = `${burnDv_ms} m/s`;
      if (fireBtn) fireBtn.textContent = `Fire ${burnDv_ms} m/s Burn (${burnLock})`;
    });

    const caSel = hostEl.querySelector('#tf-orb-ca-target');
    caSel?.addEventListener('change', () => {
      caTargetId = caSel.value;
      render();
    });

    fireBtn?.addEventListener('click', () => applyBurn(burnLock, burnDv_ms));
  }

  render();

  return {
    render,
    refresh: () => render(),
    launchCraft,
    applyBurn,
    removeCraft,
    updateMarkers,
    getState: () => ({
      activeCraftId,
      hasActiveCraft: hasActiveCraft(),
      burnLock,
      burnDv_ms,
      caTargetId,
      markers: lastCraftMarkers,
    }),
    destroy: () => {
      lastCraftMarkers = null;
      renderer?.setCraftMarkers?.(null);
      hostEl.innerHTML = '';
    },
  };
}
