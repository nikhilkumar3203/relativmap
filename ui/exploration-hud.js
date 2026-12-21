/**
 * Compact Non-Obstructing Navigation HUD for RelativMap TIMEFLOW 5.3.
 * Pre-mounts DOM nodes once and updates strictly via .textContent / style width
 * so continuous travel produces zero .innerHTML DOM churn on mobile WebViews.
 */

import { formatVisualCameraSpeed } from '../render/exploration-camera.js';

function formatEtaSeconds(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (!Number.isFinite(s) || s < 0.1) return '0.0 s';
  if (s >= 60) return `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
  return `${s.toFixed(1)} s`;
}

export function createExplorationHud({
  stageEl,
  onPauseResume = null,
  onCancel = null,
  onReturnPrev = null,
  onOrbitArrived = null,
  onFollowArrived = null,
  onKeepFlying = null,
  onDismiss = null,
} = {}) {
  const hostDoc = stageEl?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!stageEl || !hostDoc) {
    return { update() {}, destroy() {} };
  }

  const root = hostDoc.createElement('div');
  root.id = 'tf-nav-hud';
  root.className = 'tf-nav-hud';
  root.style.display = 'none';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Interplanetary Navigation Status');
  root.innerHTML = `
    <div class="tf-nav-hud-top">
      <div class="tf-nav-title-wrap">
        <span class="tf-nav-status-dot" id="tf-nav-dot"></span>
        <span class="tf-nav-dest" id="tf-nav-dest">Destination</span>
        <span class="overlay-chip" id="tf-nav-level">Solar System</span>
      </div>
      <span class="overlay-chip mono" id="tf-nav-pct">0%</span>
    </div>
    <div class="tf-nav-progress-track"><div class="tf-nav-progress-fill" id="tf-nav-progress-fill"></div></div>
    <div class="tf-nav-metrics mono">
      <span id="tf-nav-dist">Dist: —</span>
      <span id="tf-nav-bearing">Hdg: —</span>
      <span id="tf-nav-speed">Vis Cam: —</span>
      <span id="tf-nav-eta">ETA (viz est.): —</span>
    </div>
    <div class="tf-nav-note" id="tf-nav-note">Visual camera navigation estimate — not spacecraft flight time.</div>
    <div class="tf-nav-actions">
      <button type="button" class="btn btn-sm" id="tf-nav-pause-btn">Pause</button>
      <button type="button" class="btn btn-sm" id="tf-nav-cancel-btn">Cancel</button>
      <button type="button" class="btn btn-sm" id="tf-nav-prev-btn">Prev View</button>
      <button type="button" class="btn btn-sm btn-sr" id="tf-nav-orbit-btn" style="display:none;">Orbit</button>
      <button type="button" class="btn btn-sm btn-exact" id="tf-nav-follow-btn" style="display:none;">Follow</button>
      <button type="button" class="btn btn-sm" id="tf-nav-fly-btn" style="display:none;">Keep Flying</button>
      <button type="button" class="btn btn-sm" id="tf-nav-dismiss-btn" style="display:none;">Hide</button>
    </div>
  `;
  stageEl.appendChild(root);

  const dotEl = root.querySelector('#tf-nav-dot');
  const destEl = root.querySelector('#tf-nav-dest');
  const levelEl = root.querySelector('#tf-nav-level');
  const pctEl = root.querySelector('#tf-nav-pct');
  const fillEl = root.querySelector('#tf-nav-progress-fill');
  const distEl = root.querySelector('#tf-nav-dist');
  const bearingEl = root.querySelector('#tf-nav-bearing');
  const speedEl = root.querySelector('#tf-nav-speed');
  const etaEl = root.querySelector('#tf-nav-eta');
  const noteEl = root.querySelector('#tf-nav-note');

  const pauseBtn = root.querySelector('#tf-nav-pause-btn');
  const cancelBtn = root.querySelector('#tf-nav-cancel-btn');
  const prevBtn = root.querySelector('#tf-nav-prev-btn');
  const orbitBtn = root.querySelector('#tf-nav-orbit-btn');
  const followBtn = root.querySelector('#tf-nav-follow-btn');
  const flyBtn = root.querySelector('#tf-nav-fly-btn');
  const dismissBtn = root.querySelector('#tf-nav-dismiss-btn');

  const bind = (el, fn) => {
    if (!el || !fn) return;
    el.addEventListener('click', (e) => {
      e?.stopPropagation?.();
      fn();
    });
  };
  bind(pauseBtn, onPauseResume);
  bind(cancelBtn, onCancel);
  bind(prevBtn, onReturnPrev);
  bind(orbitBtn, onOrbitArrived);
  bind(followBtn, onFollowArrived);
  bind(flyBtn, onKeepFlying);
  bind(dismissBtn, onDismiss);

  function update(navState, { hasSavedView = false } = {}) {
    if (!navState || navState.status === 'idle' || navState.status === 'cancelled') {
      root.style.display = 'none';
      return;
    }
    root.style.display = 'flex';
    const isMoving = navState.status === 'traveling';
    const isPaused = navState.status === 'paused';
    const isArrived = navState.status === 'arrived';

    dotEl.className = `tf-nav-status-dot ${isArrived ? 'arrived' : isPaused ? 'paused' : 'moving'}`;
    destEl.textContent = isArrived
      ? `Arrived: ${navState.targetName}`
      : isPaused
        ? `Paused → ${navState.targetName}`
        : `Traveling → ${navState.targetName}`;
    levelEl.textContent = navState.navLevel?.label ?? 'Solar System';
    const pct = Math.round(navState.progressPct || 0);
    pctEl.textContent = `${pct}%`;
    fillEl.style.width = `${Math.max(0, Math.min(100, navState.progressPct || 0)).toFixed(1)}%`;

    distEl.textContent = `Physical: ${navState.distanceLabel}`;
    bearingEl.textContent = `Az ${Math.round(navState.bearingDeg)}° · El ${navState.elevationDeg >= 0 ? '+' : ''}${Math.round(navState.elevationDeg)}°`;
    speedEl.textContent = `Vis Cam: ${formatVisualCameraSpeed(navState.speedAU_s)}`;
    etaEl.textContent = isArrived ? 'Arrived at stand-off' : isPaused ? 'ETA: Paused' : `ETA (viz): ${formatEtaSeconds(navState.eta_s)}`;

    const scaleCaveat = navState.isVisualScale
      ? `Scale mode (${navState.scaleMode}) exaggerates size/spacing; distance shown is true AU/km.`
      : 'True 1:1 physical distance.';
    noteEl.textContent = `${scaleCaveat} Navigation ETA is a visual camera estimate, not spacecraft flight time.`;

    pauseBtn.style.display = isMoving || isPaused ? '' : 'none';
    pauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
    cancelBtn.style.display = isMoving || isPaused ? '' : 'none';
    prevBtn.style.display = hasSavedView ? '' : 'none';
    orbitBtn.style.display = isArrived ? '' : 'none';
    followBtn.style.display = isArrived ? '' : 'none';
    flyBtn.style.display = isArrived ? '' : 'none';
    dismissBtn.style.display = isArrived ? '' : 'none';
  }

  return {
    update,
    destroy() {
      root.remove?.();
    },
  };
}
