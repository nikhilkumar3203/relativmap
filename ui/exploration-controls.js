/**
 * Mobile Virtual Joystick, Camera-Mode Strip & Non-Conflicting Desktop Keyboard Controls
 * for RelativMap TIMEFLOW 5.3 Free-Flight Exploration.
 *
 * Keeps mobile controls compact, pointer-captured (zero leak to canvas tap picking),
 * and cleanly outside text inputs/modals. Uses targeted .textContent updates only.
 */

import { CAMERA_MODES, formatVisualCameraSpeed } from '../render/exploration-camera.js';

function isEditableOrModalTarget(target, hostDoc) {
  if (!target) return false;
  const tag = String(target.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
    return true;
  }
  // Respect open native dialogs and TIMEFLOW context menu so Escape/arrows stay scoped
  const openDialog = hostDoc?.querySelector?.('dialog[open]');
  if (openDialog) return true;
  const openMenu = hostDoc?.querySelector?.('.tf-context-menu');
  if (openMenu && openMenu.style?.display !== 'none') return true;
  return false;
}

export function createExplorationControls({
  stageEl,
  panelHostEl,
  explorationCamera,
  isVisibleFn = () => true,
  onModeRequest = null,
  onInputActive = null,
  onStopMovement = null,
  onResetCamera = null,
  onStepMove = null,
  onReturnView = null,
  onContextOpen = null,
  onTravelTo = null,
  onTravelSpeedChange = null,
} = {}) {
  const hostDoc = (stageEl ?? panelHostEl)?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  const cleanupFns = [];

  // 1. Mount compact translucent Free-Flight overlay controls INSIDE #tf-canvas-stage
  let overlayRoot = null;
  let joyZoneEl = null;
  let joyKnobEl = null;
  let vertPadEl = null;
  let stageModeChipEl = null;
  let joyPointerId = null;
  let joyCenter = { x: 0, y: 0, r: 32 };

  if (stageEl && hostDoc) {
    overlayRoot = hostDoc.createElement('div');
    overlayRoot.className = 'tf-ff-overlay';
    overlayRoot.id = 'tf-ff-overlay';
    overlayRoot.style.display = 'none';
    overlayRoot.setAttribute('aria-label', 'Free-flight touch controls');
    overlayRoot.innerHTML = `
      <div class="tf-joy-zone" id="tf-joy-zone" role="application" aria-label="Virtual movement joystick (drag to move forward, back, left, right)">
        <div class="tf-joy-ring">
          <div class="tf-joy-knob" id="tf-joy-knob"></div>
        </div>
        <span class="tf-joy-lbl">MOVE</span>
      </div>
      <div class="tf-ff-vert-pad" id="tf-ff-vert-pad" aria-label="Vertical and brake controls">
        <button type="button" class="tf-ff-btn" data-ffthrust="up" aria-label="Move upward">&#9650; Up</button>
        <button type="button" class="tf-ff-btn tf-ff-stop" id="tf-ff-stage-stop" aria-label="Stop camera movement">&#9632; Stop</button>
        <button type="button" class="tf-ff-btn" data-ffthrust="down" aria-label="Move downward">&#9660; Dn</button>
      </div>
    `;
    stageEl.appendChild(overlayRoot);
    joyZoneEl = overlayRoot.querySelector('#tf-joy-zone');
    joyKnobEl = overlayRoot.querySelector('#tf-joy-knob');
    vertPadEl = overlayRoot.querySelector('#tf-ff-vert-pad');

    stageModeChipEl = stageEl.querySelector?.('#tf-overlay-mode') ?? null;
  }

  // 2. Mount compact Exploration Control bar inside panelHostEl (below quickbar/zoom tiers)
  let modeBtns = [];
  let speedSliderEl = null;
  let speedValEl = null;
  let levelChipEl = null;
  let autoScaleBtn = null;
  let precisionRowEl = null;
  let precisionToggleBtn = null;
  let returnPrevBtn = null;
  let travelDestEl = null;
  let travelGoBtn = null;
  let travelSpeedSliderEl = null;
  let travelSpeedLblEl = null;

  if (panelHostEl) {
    panelHostEl.innerHTML = `
      <ul class="guide-points" style="margin-top:6px;">
        <li><strong>Exploration Modes &amp; Free Flight:</strong> choose <em>Orbit</em> (rotate around target), <em>Follow</em> (stay locked as time advances), <em>Focus</em> (frame target), or <em>Free Flight</em> (independent 3D exploration — <strong>planets keep moving while the camera stays put</strong>). Visual camera speed is a navigation aid, <strong>not</strong> spacecraft flight physics.</li>
        <li><strong>Touch &amp; Desktop Controls:</strong> in <em>Free Flight</em>, drag the bottom-left <strong>MOVE</strong> joystick, use <strong>Up/Dn</strong>, and drag open sky to look around (tap picks objects). Desktop: <span class="mono">WASD</span> move, <span class="mono">E/Q</span> up/down, <span class="mono">Arrows</span> look, <span class="mono">Shift</span> boost, <span class="mono">Space</span> stop, <span class="mono">X</span> toggle Free Flight.</li>
      </ul>
      <div class="tf-exp-bar" id="tf-exp-bar">
        <div class="rm-help-group-head">
          <span>Exploration Modes, Free-Flight &amp; Travel</span>
          <button type="button" class="rm-help-q rm-help-q--inline" data-help="timeflow.explorer.camera" data-help-scope="group" aria-label="Help: Free-Flight Camera & Continuous Travel" title="Help: Free-Flight Camera & Continuous Travel">?</button>
        </div>
        <div class="pill-row" id="tf-cam-mode-pills" role="group" aria-label="Camera mode selector">
          ${CAMERA_MODES.map((m) => `<button type="button" class="pill-btn" data-tfcammode="${m.id}" title="${m.summary}">${m.label}</button>`).join('')}
        </div>
        <div class="tf-exp-meta-row">
          <span id="tf-exp-level-chip" class="overlay-chip">Solar System</span>
          <span id="tf-exp-speed-val" class="overlay-chip mono">Vis Cam: 0 km/s</span>
          <button type="button" id="tf-exp-autoscale-btn" class="pill-btn active" aria-pressed="true" title="Automatically adapt camera speed to nearby planet/moon scale">Auto Speed</button>
          <button type="button" id="tf-exp-stop-btn" class="btn btn-sm">Stop</button>
          <button type="button" id="tf-exp-precision-btn" class="btn btn-sm" aria-pressed="false">Step Pad</button>
          <button type="button" id="tf-exp-return-btn" class="btn btn-sm" disabled>Return Prev</button>
          <button type="button" id="tf-exp-target-btn" class="btn btn-sm">Target Menu</button>
        </div>
        <div class="field tf-exp-speed-field">
          <label for="tf-exp-speed-slider">Navigation Speed Multiplier (Visual Camera Only): <span id="tf-exp-mult-lbl" class="mono" style="color:var(--color-exact);">1.00&times;</span></label>
          <input id="tf-exp-speed-slider" type="range" min="-1.3" max="1.7" step="0.05" value="0" aria-label="Visual camera speed multiplier (logarithmic)" />
        </div>
        <div class="tf-exp-precision-pad" id="tf-exp-precision-pad" style="display:none;" aria-label="Precision camera step buttons">
          <button type="button" class="btn btn-sm" data-ffnudge="forward">&uarr; Fwd</button>
          <button type="button" class="btn btn-sm" data-ffnudge="back">&darr; Back</button>
          <button type="button" class="btn btn-sm" data-ffnudge="left">&larr; Left</button>
          <button type="button" class="btn btn-sm" data-ffnudge="right">Right &rarr;</button>
          <button type="button" class="btn btn-sm" data-ffnudge="up">&#9650; Up</button>
          <button type="button" class="btn btn-sm" data-ffnudge="down">&#9660; Down</button>
          <button type="button" class="btn btn-sm" id="tf-exp-reset-btn">Reset Cam</button>
        </div>
        <div class="tf-exp-travel-row" id="tf-exp-travel-row">
          <select id="tf-nav-dest-select" aria-label="Select destination for continuous camera travel"></select>
          <button type="button" class="btn btn-sm btn-exact" id="tf-nav-go-btn">Travel &#9656;</button>
          <label class="tf-nav-speed-lbl" for="tf-nav-speed-slider">Cruise <span id="tf-nav-speed-mult" class="mono">1.0&times;</span></label>
          <input id="tf-nav-speed-slider" type="range" min="0.2" max="5.0" step="0.1" value="1.0" aria-label="Continuous travel speed multiplier" />
        </div>
      </div>
    `;

    modeBtns = Array.from(panelHostEl.querySelectorAll('[data-tfcammode]'));
    speedSliderEl = panelHostEl.querySelector('#tf-exp-speed-slider');
    speedValEl = panelHostEl.querySelector('#tf-exp-speed-val');
    levelChipEl = panelHostEl.querySelector('#tf-exp-level-chip');
    autoScaleBtn = panelHostEl.querySelector('#tf-exp-autoscale-btn');
    precisionRowEl = panelHostEl.querySelector('#tf-exp-precision-pad');
    precisionToggleBtn = panelHostEl.querySelector('#tf-exp-precision-btn');
    returnPrevBtn = panelHostEl.querySelector('#tf-exp-return-btn');
    travelDestEl = panelHostEl.querySelector('#tf-nav-dest-select');
    travelGoBtn = panelHostEl.querySelector('#tf-nav-go-btn');
    travelSpeedSliderEl = panelHostEl.querySelector('#tf-nav-speed-slider');
    travelSpeedLblEl = panelHostEl.querySelector('#tf-nav-speed-mult');

    for (const btn of modeBtns) {
      const onClick = () => {
        const nextMode = btn.dataset.tfcammode;
        onModeRequest?.(nextMode);
      };
      btn.addEventListener('click', onClick);
      cleanupFns.push(() => btn.removeEventListener('click', onClick));
    }

    const multLblEl = panelHostEl.querySelector('#tf-exp-mult-lbl');
    if (speedSliderEl) {
      const onInput = () => {
        const exp = Number(speedSliderEl.value) || 0;
        const mult = Math.pow(10, exp);
        explorationCamera.setSpeedMultiplier(mult);
        if (multLblEl) multLblEl.textContent = `${mult.toFixed(mult >= 10 ? 1 : 2)}×`;
        syncUI();
      };
      speedSliderEl.addEventListener('input', onInput);
      cleanupFns.push(() => speedSliderEl.removeEventListener('input', onInput));
    }

    if (autoScaleBtn) {
      const onClick = () => {
        const next = !explorationCamera.getState().autoScaleSpeed;
        explorationCamera.setAutoScaleSpeed(next);
        syncUI();
      };
      autoScaleBtn.addEventListener('click', onClick);
      cleanupFns.push(() => autoScaleBtn.removeEventListener('click', onClick));
    }

    const stopBtn = panelHostEl.querySelector('#tf-exp-stop-btn');
    if (stopBtn) {
      const onClick = () => {
        explorationCamera.stopMovement();
        resetKnobVisual();
        onStopMovement?.();
        syncUI();
      };
      stopBtn.addEventListener('click', onClick);
      cleanupFns.push(() => stopBtn.removeEventListener('click', onClick));
    }

    if (precisionToggleBtn && precisionRowEl) {
      const onClick = () => {
        const open = precisionRowEl.style.display === 'none';
        precisionRowEl.style.display = open ? 'flex' : 'none';
        precisionToggleBtn.setAttribute('aria-pressed', String(open));
      };
      precisionToggleBtn.addEventListener('click', onClick);
      cleanupFns.push(() => precisionToggleBtn.removeEventListener('click', onClick));
    }

    if (returnPrevBtn) {
      const onClick = () => onReturnView?.();
      returnPrevBtn.addEventListener('click', onClick);
      cleanupFns.push(() => returnPrevBtn.removeEventListener('click', onClick));
    }

    const targetBtn = panelHostEl.querySelector('#tf-exp-target-btn');
    if (targetBtn) {
      const onClick = () => onContextOpen?.();
      targetBtn.addEventListener('click', onClick);
      cleanupFns.push(() => targetBtn.removeEventListener('click', onClick));
    }

    for (const btn of panelHostEl.querySelectorAll('[data-ffnudge]')) {
      const onClick = () => {
        const dir = btn.dataset.ffnudge;
        if (explorationCamera.getMode() !== 'free-flight') {
          onModeRequest?.('free-flight');
        }
        onStepMove?.(dir);
        syncUI();
      };
      btn.addEventListener('click', onClick);
      cleanupFns.push(() => btn.removeEventListener('click', onClick));
    }

    const resetBtn = panelHostEl.querySelector('#tf-exp-reset-btn');
    if (resetBtn) {
      const onClick = () => onResetCamera?.();
      resetBtn.addEventListener('click', onClick);
      cleanupFns.push(() => resetBtn.removeEventListener('click', onClick));
    }

    if (travelGoBtn) {
      const onClick = () => {
        const destId = travelDestEl?.value;
        if (destId) onTravelTo?.(destId);
      };
      travelGoBtn.addEventListener('click', onClick);
      cleanupFns.push(() => travelGoBtn.removeEventListener('click', onClick));
    }

    if (travelSpeedSliderEl) {
      const onInput = () => {
        const v = Math.max(0.1, Math.min(10, Number(travelSpeedSliderEl.value) || 1.0));
        if (travelSpeedLblEl) travelSpeedLblEl.textContent = `${v.toFixed(1)}×`;
        onTravelSpeedChange?.(v);
      };
      travelSpeedSliderEl.addEventListener('input', onInput);
      cleanupFns.push(() => travelSpeedSliderEl.removeEventListener('input', onInput));
    }
  }

  let lastDestSig = '';
  function setDestinations(bodies = [], selectedId = 'earth') {
    if (!travelDestEl) return;
    const sig = bodies.map((b) => b.id).join(',');
    if (sig !== lastDestSig) {
      lastDestSig = sig;
      const curVal = travelDestEl.value;
      travelDestEl.innerHTML = bodies
        .map((b) => `<option value="${b.id}">${b.name}</option>`)
        .join('');
      if (curVal && bodies.some((b) => b.id === curVal)) {
        travelDestEl.value = curVal;
      } else if (selectedId && bodies.some((b) => b.id === selectedId)) {
        travelDestEl.value = selectedId;
      }
    } else if (selectedId && !travelDestEl.value && bodies.some((b) => b.id === selectedId)) {
      travelDestEl.value = selectedId;
    }
  }

  function setDestinationValue(id) {
    if (travelDestEl && id) travelDestEl.value = id;
  }

  function resetKnobVisual() {
    if (joyKnobEl?.style) {
      joyKnobEl.style.transform = 'translate(-50%, -50%)';
    }
  }

  // 3. Virtual Joystick pointer-captured handlers (isolated from stage tap/orbit picking)
  if (joyZoneEl) {
    const updateJoy = (clientX, clientY) => {
      const dx = clientX - joyCenter.x;
      const dy = clientY - joyCenter.y;
      const maxR = Math.max(20, joyCenter.r);
      const dist = Math.hypot(dx, dy);
      const clampedR = Math.min(maxR, dist);
      const nx = dist > 1e-4 ? (dx / dist) * (clampedR / maxR) : 0;
      const ny = dist > 1e-4 ? (-dy / dist) * (clampedR / maxR) : 0; // screen up -> +forward
      const dead = 0.08;
      const effX = Math.abs(nx) < dead ? 0 : nx;
      const effY = Math.abs(ny) < dead ? 0 : ny;
      explorationCamera.setJoystickInput(effX, effY);
      if (joyKnobEl?.style) {
        const ox = (nx * maxR * 0.72).toFixed(1);
        const oy = (-ny * maxR * 0.72).toFixed(1);
        joyKnobEl.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
      }
      onInputActive?.();
    };

    const onJoyDown = (e) => {
      e.stopPropagation?.();
      e.preventDefault?.();
      if (joyPointerId !== null) return;
      joyPointerId = e.pointerId ?? 0;
      joyZoneEl.setPointerCapture?.(e.pointerId);
      const rect = joyZoneEl.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 88, height: 88 };
      joyCenter = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
        r: Math.min(rect.width, rect.height) * 0.42,
      };
      updateJoy(e.clientX, e.clientY);
    };
    const onJoyMove = (e) => {
      if (joyPointerId === null || (e.pointerId !== undefined && e.pointerId !== joyPointerId)) return;
      e.stopPropagation?.();
      e.preventDefault?.();
      updateJoy(e.clientX, e.clientY);
    };
    const onJoyEnd = (e) => {
      if (joyPointerId === null || (e.pointerId !== undefined && e.pointerId !== joyPointerId)) return;
      e.stopPropagation?.();
      joyPointerId = null;
      explorationCamera.setJoystickInput(0, 0);
      resetKnobVisual();
    };
    joyZoneEl.addEventListener('pointerdown', onJoyDown);
    joyZoneEl.addEventListener('pointermove', onJoyMove);
    joyZoneEl.addEventListener('pointerup', onJoyEnd);
    joyZoneEl.addEventListener('pointercancel', onJoyEnd);
    cleanupFns.push(() => {
      joyZoneEl.removeEventListener('pointerdown', onJoyDown);
      joyZoneEl.removeEventListener('pointermove', onJoyMove);
      joyZoneEl.removeEventListener('pointerup', onJoyEnd);
      joyZoneEl.removeEventListener('pointercancel', onJoyEnd);
    });
  }

  // Vertical hold buttons & instant stage stop button
  if (vertPadEl) {
    const stageStop = vertPadEl.querySelector('#tf-ff-stage-stop');
    if (stageStop) {
      const onDown = (e) => {
        e.stopPropagation?.();
        explorationCamera.stopMovement();
        resetKnobVisual();
        onStopMovement?.();
        syncUI();
      };
      stageStop.addEventListener('click', onDown);
      cleanupFns.push(() => stageStop.removeEventListener('click', onDown));
    }
    for (const btn of vertPadEl.querySelectorAll('[data-ffthrust]')) {
      const dir = btn.dataset.ffthrust;
      const start = (e) => {
        e.stopPropagation?.();
        e.preventDefault?.();
        btn.setPointerCapture?.(e.pointerId);
        explorationCamera.setButtonThrust(dir, true);
        onInputActive?.();
      };
      const end = (e) => {
        e.stopPropagation?.();
        explorationCamera.setButtonThrust(dir, false);
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
      btn.addEventListener('pointerleave', end);
      cleanupFns.push(() => {
        btn.removeEventListener('pointerdown', start);
        btn.removeEventListener('pointerup', end);
        btn.removeEventListener('pointercancel', end);
        btn.removeEventListener('pointerleave', end);
      });
    }
  }

  // 4. Non-conflicting desktop keyboard mapping (WASD + Q/E + R/F + Arrows + Shift + Space + X)
  const KEY_TO_MOVE = {
    KeyW: 'forward',
    KeyS: 'back',
    KeyA: 'left',
    KeyD: 'right',
    KeyE: 'up',
    KeyR: 'up',
    KeyQ: 'down',
    KeyF: 'down',
  };
  const KEY_TO_LOOK = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
  };

  const onKeyDown = (e) => {
    if (!isVisibleFn()) return;
    if (isEditableOrModalTarget(e.target, hostDoc)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const code = e.code || '';
    if (code === 'KeyX') {
      const next = explorationCamera.getMode() === 'free-flight' ? 'follow' : 'free-flight';
      onModeRequest?.(next);
      return;
    }

    if (explorationCamera.getMode() !== 'free-flight') return;

    if (code === 'Space') {
      e.preventDefault?.();
      explorationCamera.stopMovement();
      resetKnobVisual();
      onStopMovement?.();
      syncUI();
      return;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      explorationCamera.setKeyInput('boost', true);
      return;
    }
    if (code in KEY_TO_MOVE) {
      e.preventDefault?.();
      explorationCamera.setKeyInput(KEY_TO_MOVE[code], true);
      onInputActive?.();
    } else if (code in KEY_TO_LOOK) {
      e.preventDefault?.();
      explorationCamera.setLookKey(KEY_TO_LOOK[code], true);
      onInputActive?.();
    }
  };

  const onKeyUp = (e) => {
    const code = e.code || '';
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      explorationCamera.setKeyInput('boost', false);
    } else if (code in KEY_TO_MOVE) {
      explorationCamera.setKeyInput(KEY_TO_MOVE[code], false);
    } else if (code in KEY_TO_LOOK) {
      explorationCamera.setLookKey(KEY_TO_LOOK[code], false);
    }
  };

  const onBlur = () => {
    explorationCamera.clearInputOnly();
    joyPointerId = null;
    resetKnobVisual();
  };

  const winTarget = hostDoc?.defaultView ?? (typeof window !== 'undefined' ? window : null);
  winTarget?.addEventListener?.('keydown', onKeyDown);
  winTarget?.addEventListener?.('keyup', onKeyUp);
  winTarget?.addEventListener?.('blur', onBlur);
  cleanupFns.push(() => {
    winTarget?.removeEventListener?.('keydown', onKeyDown);
    winTarget?.removeEventListener?.('keyup', onKeyUp);
    winTarget?.removeEventListener?.('blur', onBlur);
  });

  function syncUI() {
    const st = explorationCamera.getState();
    const isFree = st.mode === 'free-flight';
    if (overlayRoot?.style) {
      overlayRoot.style.display = isFree ? 'flex' : 'none';
    }
    if (stageModeChipEl) {
      const m = CAMERA_MODES.find((x) => x.id === st.mode);
      stageModeChipEl.textContent = `CAM: ${m?.shortLabel ?? st.mode.toUpperCase()}`;
      stageModeChipEl.className = `overlay-chip ${isFree ? 'exact' : st.mode === 'follow' ? 'live' : 'sr'}`;
    }
    for (const btn of modeBtns) {
      const active = btn.dataset.tfcammode === st.mode;
      btn.className = `pill-btn ${active ? (btn.dataset.tfcammode === 'free-flight' ? 'active active-exact' : 'active active-sr') : ''}`;
      btn.setAttribute('aria-pressed', String(active));
    }
    if (levelChipEl) {
      levelChipEl.textContent = st.navLevel?.label ?? 'Solar System';
    }
    if (speedValEl) {
      const activeSpd = isFree ? (st.effectiveSpeedAU_s > 0 ? st.effectiveSpeedAU_s : st.configuredSpeedAU_s) : 0;
      speedValEl.textContent = isFree
        ? `Vis Cam: ${formatVisualCameraSpeed(activeSpd)}${st.effectiveSpeedAU_s > 0 ? ' (moving)' : ' max'}`
        : 'Vis Cam: Locked';
    }
    if (autoScaleBtn) {
      autoScaleBtn.className = `pill-btn ${st.autoScaleSpeed ? 'active' : ''}`;
      autoScaleBtn.setAttribute('aria-pressed', String(st.autoScaleSpeed));
    }
    if (returnPrevBtn) {
      returnPrevBtn.disabled = !st.hasSavedView;
    }
  }

  syncUI();

  return {
    syncUI,
    setDestinations,
    setDestinationValue,
    clearInputs: onBlur,
    destroy() {
      onBlur();
      for (const fn of cleanupFns) fn();
      overlayRoot?.remove?.();
    },
  };
}
