/**
 * ui/tf-sandbox-tools.js
 * Stage 3 (v5.5.0) Tactile Slingshot Sandbox, Sculptor Sliders & Apophis 2029 Deflection Lab.
 * Extracts sandbox DOM/gesture orchestration cleanly out of ui/timeflow-view.js.
 */

const AU_M = 1.495978707e11;

export function sceneToWorldHelioAU(scenePos, focusPosAU = [0, 0, 0], scaleMode = 'enhanced') {
  if (!Array.isArray(scenePos)) return null;
  if (scaleMode === 'log') {
    // Invert rLog = 2.4 * ln(1 + 2.2 * r) around mapped focus origin
    const fx = focusPosAU[0], fy = focusPosAU[1], fz = focusPosAU[2];
    const fr = Math.hypot(fx, fy, fz);
    const frLog = fr > 0 ? 2.4 * Math.log(1 + 2.2 * fr) : 0;
    const fScaled = fr > 0
      ? [fx * (frLog / fr), fy * (frLog / fr), fz * (frLog / fr)]
      : [0, 0, 0];
    const wxLog = fScaled[0] + scenePos[0];
    const wyLog = fScaled[1] + scenePos[1];
    const wzLog = fScaled[2] + scenePos[2];
    const rLog = Math.hypot(wxLog, wyLog, wzLog);
    if (rLog <= 1e-12) return [0, 0, 0];
    const rTrue = Math.max(0, (Math.exp(rLog / 2.4) - 1) / 2.2);
    const s = rTrue / rLog;
    return [wxLog * s, wyLog * s, wzLog * s];
  }
  return [
    (focusPosAU[0] ?? 0) + scenePos[0],
    (focusPosAU[1] ?? 0) + scenePos[1],
    (focusPosAU[2] ?? 0) + scenePos[2],
  ];
}

export function createTimeflowSandboxController({
  toolsContainerEl,
  apophisContainerEl,
  placementPillEl,
  gwellBtnEl,
  engine,
  renderer,
  toast,
  getSimMode,
  getNBodyPresetId,
  getActiveSim,
  getSelectedId,
  getLatestSnapshot,
  onMutateBody,
  onSpawnCustomBody,
  onLoadApophisPreset,
  onJumpEarlyApophis,
  onToggleGravityWell,
  onPreviewChange,
} = {}) {
  const nbody = engine?.nbody;
  const templates = nbody?.spawnTemplates ?? [];
  let activeTemplateId = templates[2]?.id ?? 'earth-like';
  let placementActive = false;
  let dragStartWorldAU = null;
  let dragStartClient = null;
  let lastPreview = null;
  let cumulativeDeltaV_cms = 0;

  const tplRowEl = toolsContainerEl?.querySelector('#tf-sb-templates');
  const placeBtnEl = toolsContainerEl?.querySelector('#tf-sb-place-btn');
  const massSliderEl = toolsContainerEl?.querySelector('#tf-sb-mass-slider');
  const massValEl = toolsContainerEl?.querySelector('#tf-sb-mass-val');
  const velSliderEl = toolsContainerEl?.querySelector('#tf-sb-vel-slider');
  const velValEl = toolsContainerEl?.querySelector('#tf-sb-vel-val');
  const sculptApplyBtn = toolsContainerEl?.querySelector('#tf-sb-sculpt-apply');
  const sculptResetBtn = toolsContainerEl?.querySelector('#tf-sb-sculpt-reset');

  const placementLabelEl = placementPillEl?.querySelector('#tf-placement-label');
  const placementCancelEl = placementPillEl?.querySelector('#tf-placement-cancel');

  const apoStartBtn = apophisContainerEl?.querySelector('#tf-apo-start-btn');
  const apoEarlyBtn = apophisContainerEl?.querySelector('#tf-apo-early-btn');
  const apoMetricsEl = apophisContainerEl?.querySelector('#tf-apo-metrics');

  function getActiveTemplate() {
    return templates.find((t) => t.id === activeTemplateId) ?? templates[0] ?? {
      id: 'brown-dwarf',
      label: 'Brown Dwarf',
      kind: 'planet',
      radius_m: 7.2e7,
      gm_m3s2: 1.900298e18,
      colorHex: '#F43F5E',
    };
  }

  function renderTemplates() {
    if (!tplRowEl) return;
    tplRowEl.innerHTML = templates.map((t) => `
      <button type="button" class="pill-btn ${t.id === activeTemplateId ? 'active active-sr' : ''}" data-sbmpl="${t.id}">
        ${t.label}
      </button>
    `).join('');
  }

  function syncPlacementUi() {
    const tpl = getActiveTemplate();
    if (placeBtnEl) {
      placeBtnEl.className = `btn btn-sm ${placementActive ? 'btn-warn' : 'btn-primary'}`;
      placeBtnEl.setAttribute('aria-pressed', String(placementActive));
      placeBtnEl.textContent = placementActive ? 'Cancel Placement' : `Place ${tpl.label} (Slingshot)`;
    }
    if (placementPillEl) {
      placementPillEl.style.display = placementActive ? '' : 'none';
    }
    if (placementLabelEl && placementActive) {
      placementLabelEl.textContent = `Touch & drag orbital plane to fling ${tpl.label}`;
    }
  }

  function clearPreview() {
    lastPreview = null;
    renderer?.setOptions?.({ slingshotPreview: null });
    onPreviewChange?.(null);
  }

  function startPlacement() {
    if (templates.length === 0) return;
    placementActive = true;
    clearPreview();
    syncPlacementUi();
    toast?.(`Placement Mode active: drag across 3D sky to launch ${getActiveTemplate().label}`);
  }

  function cancelPlacement() {
    if (!placementActive && !lastPreview) return;
    placementActive = false;
    dragStartWorldAU = null;
    dragStartClient = null;
    clearPreview();
    syncPlacementUi();
  }

  function computeVelocityAndConic(anchorAU, dragEndWorldAU, camState) {
    const rCenter = Math.max(0.05, Math.hypot(anchorAU[0], anchorAU[1], anchorAU[2]));
    const gmSun = engine?.constants?.GM_sun?.value ?? 1.3271244e20;
    const vCirc = Math.sqrt(gmSun / (rCenter * AU_M));

    // If user barely dragged, initialize prograde nearly-circular tangent orbital speed
    const dx = (dragEndWorldAU?.[0] ?? anchorAU[0]) - anchorAU[0];
    const dy = (dragEndWorldAU?.[1] ?? anchorAU[1]) - anchorAU[1];
    const dragAU = Math.hypot(dx, dy);

    let vx, vy, vz = 0;
    if (dragAU < Math.max(0.03, (camState?.distance ?? 4) * 0.015)) {
      const tx = -anchorAU[1] / rCenter;
      const ty = anchorAU[0] / rCenter;
      vx = tx * vCirc;
      vy = ty * vCirc;
    } else {
      // Slingshot: pull vector from anchor to drag point scales velocity proportionally to circular speed
      const scaleK = Math.max(0.35, 1.45 / Math.max(0.25, Math.min(8, rCenter * 0.45)));
      const rawSpeed = Math.min(1.6e5, Math.max(1500, vCirc * (dragAU * scaleK)));
      vx = (dx / dragAU) * rawSpeed;
      vy = (dy / dragAU) * rawSpeed;
    }

    const velArrowLenAU = Math.max(0.15, Math.min(3.5, Math.hypot(vx, vy) / Math.max(1e4, vCirc) * 0.55));
    const vMag = Math.hypot(vx, vy, vz) || 1;
    const velEndAU = [
      anchorAU[0] + (vx / vMag) * velArrowLenAU,
      anchorAU[1] + (vy / vMag) * velArrowLenAU,
      anchorAU[2] + (vz / vMag) * velArrowLenAU,
    ];
    const tpl = getActiveTemplate();
    const conic = nbody.computeSlingshotConicPreview({
      gmCentral_m3s2: gmSun,
      centralPos_AU: [0, 0, 0],
      pos_AU: anchorAU,
      vel_ms: [vx, vy, vz],
      bodyRadiusSum_m: (engine?.constants?.R_sun?.value ?? 6.96e8) + tpl.radius_m,
      samples: 44,
    });

    return { vVec: [vx, vy, vz], velEndAU, conic, tpl };
  }

  function unprojectClientPoint(px, py, width, height, camera, rig) {
    const cam = camera ?? renderer?.camera;
    if (!cam?.unprojectScreenToPlane) return null;
    const snap = getLatestSnapshot?.();
    const focusId = cam.state.focusId || 'sun';
    const focusPosAU = rig?.getEffectiveAnchorAU?.(snap) ?? [0, 0, 0];
    const hit = cam.unprojectScreenToPlane(px, py, width, height, 0);
    if (!hit?.valid || !hit.scenePos) return null;
    return sceneToWorldHelioAU(hit.scenePos, focusPosAU, cam.state.scaleMode);
  }

  renderer?.setInteractiveTool?.({
    isActive: () => placementActive,
    onStart({ px, py, width, height, camera, rig }) {
      const worldAU = unprojectClientPoint(px, py, width, height, camera, rig);
      if (!worldAU) return;
      dragStartWorldAU = worldAU;
      dragStartClient = { px, py };
      const previewData = computeVelocityAndConic(worldAU, worldAU, camera?.state);
      lastPreview = { anchorAU: worldAU, ...previewData, colorHex: previewData.tpl.colorHex };
      renderer?.setOptions?.({ slingshotPreview: lastPreview });
      onPreviewChange?.(lastPreview);
    },
    onMove({ px, py, width, height, camera, rig }) {
      if (!dragStartWorldAU) return;
      const worldEndAU = unprojectClientPoint(px, py, width, height, camera, rig) ?? dragStartWorldAU;
      const previewData = computeVelocityAndConic(dragStartWorldAU, worldEndAU, camera?.state);
      lastPreview = { anchorAU: dragStartWorldAU, ...previewData, colorHex: previewData.tpl.colorHex };
      renderer?.setOptions?.({ slingshotPreview: lastPreview });
      onPreviewChange?.(lastPreview);
    },
    onEnd({ px, py, width, height, camera, rig, canceled }) {
      const anchor = dragStartWorldAU;
      dragStartWorldAU = null;
      dragStartClient = null;
      if (canceled || !anchor) {
        cancelPlacement();
        return;
      }
      const worldEndAU = unprojectClientPoint(px, py, width, height, camera, rig) ?? anchor;
      const { vVec, tpl, conic } = computeVelocityAndConic(anchor, worldEndAU, camera?.state);
      placementActive = false;
      clearPreview();
      syncPlacementUi();
      onSpawnCustomBody?.({
        template: tpl,
        rVec: [anchor[0] * AU_M, anchor[1] * AU_M, (anchor[2] ?? 0) * AU_M],
        vVec,
        conic,
      });
    },
  });

  function refreshApophisMetrics() {
    if (!apoMetricsEl || !nbody?.predictCloseApproach) return;
    const presetId = getNBodyPresetId?.();
    const sim = getActiveSim?.();
    if (presetId !== 'apophis-2029' || !sim) {
      apoMetricsEl.innerHTML = '';
      return;
    }

    // Compare unperturbed baseline vs current mutated Apophis over remaining approach window
    const apIdx = sim.meta.findIndex((m) => m.id === 'apophis');
    if (apIdx < 0) {
      apoMetricsEl.innerHTML = '';
      return;
    }
    const baseSim = nbody.createSimulationFromPreset('apophis-2029', sim.splitEpoch ?? sim.jdTdb, {
      integrator: sim.integrator,
      include1PN: sim.include1PN,
    });
    const horDays = Math.max(8, Math.min(420, Math.round(2462244.5 - sim.jdTdb)));
    const baseApp = nbody.predictCloseApproach(baseSim, 'earth', 'apophis', { horizon_s: horDays * 86400, samples: 240 });
    const curApp = nbody.predictCloseApproach(sim, 'earth', 'apophis', { horizon_s: horDays * 86400, samples: 240 });
    if (!baseApp || !curApp) return;

    const deltaKm = curApp.minDist_km - baseApp.minDist_km;
    const signStr = deltaKm >= 0 ? '+' : '';
    apoMetricsEl.innerHTML = `
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Predicted Closest Approach</span></div>
        <div class="metric-value exact mono" style="font-size:12px;">${curApp.minDist_km.toFixed(1)} km</div>
        <div class="metric-sub mono">Unperturbed: ${baseApp.minDist_km.toFixed(1)} km · v_rel ${(curApp.relativeSpeed_ms / 1000).toFixed(2)} km/s</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Deflection Miss-Distance Δ</span></div>
        <div class="metric-value ${Math.abs(deltaKm) > 0.1 ? 'warn' : 'sr'} mono" style="font-size:12px;">${signStr}${deltaKm.toFixed(2)} km</div>
        <div class="metric-sub mono">Applied Δv = ${cumulativeDeltaV_cms >= 0 ? '+' : ''}${cumulativeDeltaV_cms.toFixed(0)} cm/s (${horDays}d window)</div>
      </div>
    `;
  }

  function applyNudge(dv_ms) {
    cumulativeDeltaV_cms += dv_ms * 100;
    onMutateBody?.(`${dv_ms >= 0 ? '+' : ''}${Math.abs(dv_ms) < 0.1 ? `${(dv_ms * 100).toFixed(0)} cm/s` : `${dv_ms} m/s`} Prograde`, {
      bodyId: 'apophis',
      deltaVPrograde_ms: dv_ms,
    });
    refreshApophisMetrics();
  }

  // Direct handler bindings keep mock-dom & browser behavior 100% consistent
  let tplBtns = [];
  function rebindTemplateButtons() {
    for (const [b, fn] of tplBtns) b.removeEventListener('click', fn);
    tplBtns = Array.from(tplRowEl?.querySelectorAll('[data-sbmpl]') ?? []).map((b) => {
      const fn = () => {
        activeTemplateId = b.dataset.sbmpl;
        renderTemplates();
        rebindTemplateButtons();
        syncPlacementUi();
      };
      b.addEventListener('click', fn);
      return [b, fn];
    });
  }

  const onPlaceToggle = () => (placementActive ? cancelPlacement() : startPlacement());
  const onMassSliderInput = () => {
    if (massValEl && massSliderEl) massValEl.textContent = `${Number(massSliderEl.value).toFixed(2)}×`;
  };
  const onVelSliderInput = () => {
    if (velValEl && velSliderEl) velValEl.textContent = `${Number(velSliderEl.value).toFixed(2)}×`;
  };
  const onSculptApply = () => {
    const m = Number(massSliderEl?.value ?? 1);
    const v = Number(velSliderEl?.value ?? 1);
    onMutateBody?.(`Sculpt M×${m.toFixed(2)} v×${v.toFixed(2)}`, { massMult: m, speedMult: v });
  };
  const onSculptReset = () => {
    if (massSliderEl) massSliderEl.value = '1.0';
    if (velSliderEl) velSliderEl.value = '1.0';
    onMassSliderInput();
    onVelSliderInput();
  };

  const onGwellClick = () => onToggleGravityWell?.();
  const onApoStart = () => {
    cumulativeDeltaV_cms = 0;
    onLoadApophisPreset?.(false);
    refreshApophisMetrics();
  };
  const onApoEarly = () => {
    cumulativeDeltaV_cms = 0;
    onJumpEarlyApophis?.();
    refreshApophisMetrics();
  };

  const dvButtons = [
    ['#tf-apo-dv-m1', () => applyNudge(-1.0)],
    ['#tf-apo-dv-mcm', () => applyNudge(-0.01)],
    ['#tf-apo-dv-pcm', () => applyNudge(0.01)],
    ['#tf-apo-dv-p1', () => applyNudge(1.0)],
  ];
  const boundDv = [];
  for (const [sel, fn] of dvButtons) {
    const el = apophisContainerEl?.querySelector(sel);
    if (el) {
      el.addEventListener('click', fn);
      boundDv.push([el, fn]);
    }
  }

  renderTemplates();
  rebindTemplateButtons();
  syncPlacementUi();

  placeBtnEl?.addEventListener('click', onPlaceToggle);
  placementCancelEl?.addEventListener('click', cancelPlacement);
  massSliderEl?.addEventListener('input', onMassSliderInput);
  velSliderEl?.addEventListener('input', onVelSliderInput);
  sculptApplyBtn?.addEventListener('click', onSculptApply);
  sculptResetBtn?.addEventListener('click', onSculptReset);
  gwellBtnEl?.addEventListener('click', onGwellClick);
  apoStartBtn?.addEventListener('click', onApoStart);
  apoEarlyBtn?.addEventListener('click', onApoEarly);

  return {
    isPlacementActive: () => placementActive,
    startPlacement,
    cancelPlacement,
    getActiveTemplate,
    resetDeltaV: () => { cumulativeDeltaV_cms = 0; },
    refreshApophisMetrics,
    getState: () => ({
      placementActive,
      activeTemplateId,
      cumulativeDeltaV_cms,
      hasPreview: Boolean(lastPreview),
    }),
    destroy() {
      cancelPlacement();
      for (const [b, fn] of tplBtns) b.removeEventListener('click', fn);
      for (const [el, fn] of boundDv) el.removeEventListener('click', fn);
      placeBtnEl?.removeEventListener('click', onPlaceToggle);
      placementCancelEl?.removeEventListener('click', cancelPlacement);
      massSliderEl?.removeEventListener('input', onMassSliderInput);
      velSliderEl?.removeEventListener('input', onVelSliderInput);
      sculptApplyBtn?.removeEventListener('click', onSculptApply);
      sculptResetBtn?.removeEventListener('click', onSculptReset);
      gwellBtnEl?.removeEventListener('click', onGwellClick);
      apoStartBtn?.removeEventListener('click', onApoStart);
      apoEarlyBtn?.removeEventListener('click', onApoEarly);
    },
  };
}
