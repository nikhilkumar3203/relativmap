/**
 * ui/tf-hud-dock.js
 * Viewport-first HUD coordinator for TIMEFLOW Stage 2 (v5.4.0):
 *  - Swipeable 38-42% Bottom Half-Sheet with upward camera focal compensation
 *  - 4-Mode Spatial Dock (Observe / Pilot / Experiment / Journeys)
 *  - 1-Tap Contextual Object Pill + Host Proximity Reveal Badges (+N Orbiters)
 *  - Dismissible First-Time Navigation Micro-Hint & Hypothetical Guard Pill
 */

const HINT_STORAGE_KEY = 'relativmap.tfMicroHintDismissed';

function readStoredFlag(storageAdapter, key) {
  try {
    if (storageAdapter?.get) return storageAdapter.get(key) === '1';
    if (storageAdapter?.getItem) return storageAdapter.getItem(key) === '1';
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key) === '1';
  } catch {
    // Non-fatal storage access denial
  }
  return false;
}

function writeStoredFlag(storageAdapter, key, val) {
  try {
    const str = val ? '1' : '0';
    if (storageAdapter?.set) storageAdapter.set(key, str);
    else if (storageAdapter?.setItem) storageAdapter.setItem(key, str);
    else if (typeof localStorage !== 'undefined') localStorage.setItem(key, str);
  } catch {
    // Non-fatal quota / private browsing error
  }
}

export function findHostOrbiters(hostId, catalog = [], snapshot = null) {
  if (!hostId || !Array.isArray(catalog)) return [];
  const hostState = snapshot?.bodies?.[hostId];
  const hostVec = hostState?.rVec;
  const out = [];
  const seen = new Set();

  for (const body of catalog) {
    if (!body?.id || body.id === hostId) continue;
    if (body.parentId === hostId) {
      out.push(body);
      seen.add(body.id);
    }
  }

  // Include non-sun nearby companions (< 0.025 AU) from custom packs or close flybys
  if (hostId !== 'sun' && Array.isArray(hostVec) && snapshot?.bodies) {
    const maxProxSq = (0.025 * 1.495978707e11) ** 2;
    for (const body of catalog) {
      if (!body?.id || body.id === hostId || body.id === 'sun' || seen.has(body.id)) continue;
      const st = snapshot.bodies[body.id];
      if (!Array.isArray(st?.rVec)) continue;
      const dx = st.rVec[0] - hostVec[0];
      const dy = st.rVec[1] - hostVec[1];
      const dz = st.rVec[2] - hostVec[2];
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > 0 && dSq <= maxProxSq && body.parentId !== 'sun') {
        out.push(body);
        seen.add(body.id);
      }
    }
  }

  return out;
}

export function createTimeflowHudDock({
  shellEl,
  stageEl,
  renderer,
  storageAdapter,
  onCruise,
  onToggleTrack,
  onOpenInfo,
  onOpenActions,
  onRevealOrbiters,
  onDockModeSelect,
  onExitHypothetical,
  onOpenTargetPicker,
  onOpenScaleSheet,
} = {}) {
  const halfSheetEl = shellEl?.querySelector('#tf-half-sheet');
  const sheetHandleEl = shellEl?.querySelector('#tf-sheet-handle');
  const sheetCloseBtn = shellEl?.querySelector('#tf-sheet-close-btn');
  const sheetTabsEl = shellEl?.querySelector('#tf-sheet-tabs');
  const sheetBodyEl = shellEl?.querySelector('#tf-half-sheet-body');
  const dockEl = shellEl?.querySelector('#tf-mode-dock');

  const quickPillEl = shellEl?.querySelector('#tf-quick-pill');
  const qpNameEl = shellEl?.querySelector('#tf-qp-name');
  const qpMetaEl = shellEl?.querySelector('#tf-qp-meta');
  const qpProxBtn = shellEl?.querySelector('#tf-proximity-btn');
  const qpCruiseBtn = shellEl?.querySelector('#tf-qp-cruise');
  const qpTrackBtn = shellEl?.querySelector('#tf-qp-track');
  const qpInfoBtn = shellEl?.querySelector('#tf-qp-info');
  const qpMoreBtn = shellEl?.querySelector('#tf-qp-more');
  const qpCloseBtn = shellEl?.querySelector('#tf-qp-close');

  const microHintEl = shellEl?.querySelector('#tf-micro-hint');
  const microHintDismissBtn = shellEl?.querySelector('#tf-micro-hint-dismiss');
  const hudTargetBtn = shellEl?.querySelector('#tf-hud-target-btn');
  const hudScaleBtn = shellEl?.querySelector('#tf-hud-scale-btn');
  const hypoPillEl = shellEl?.querySelector('#tf-hypothetical-pill');

  let sheetOpen = false;
  let activeSheetTab = 'observe';
  let activeDockMode = 'observe';
  let pillVisible = false;
  let hintDismissed = readStoredFlag(storageAdapter, HINT_STORAGE_KEY);
  let lastQuickContext = { bodyMeta: null, orbiters: [], tracking: false };

  let dragStartY = null;
  let dragDeltaY = 0;

  if (microHintEl) {
    microHintEl.style.display = hintDismissed ? 'none' : '';
  }

  function resolveStageHeight() {
    const diagSize = renderer?.getViewportSize?.()?.height;
    const domH = stageEl?.clientHeight;
    const h = Number.isFinite(domH) && domH > 80 ? domH : Number.isFinite(diagSize) && diagSize > 80 ? diagSize : 520;
    return h;
  }

  function syncCameraOffset(isOpen) {
    const cam = renderer?.camera;
    if (!cam?.setState) return;
    const nextOffset = isOpen ? -Math.round(resolveStageHeight() * 0.21) : 0;
    if ((Number(cam.state?.viewportOffsetY_px) || 0) !== nextOffset) {
      cam.setState({ viewportOffsetY_px: nextOffset }, { preserveTransition: true });
      renderer?.draw?.();
    }
  }

  function applySheetTabUi() {
    if (!halfSheetEl || !sheetBodyEl) return;
    for (const btn of sheetTabsEl?.querySelectorAll('[data-tfsheettab]') ?? []) {
      const active = btn.dataset.tfsheettab === activeSheetTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const pane of sheetBodyEl.querySelectorAll('[data-tfsheetpane]')) {
      pane.style.display = pane.dataset.tfsheetpane === activeSheetTab ? '' : 'none';
    }
  }

  function applyDockUi() {
    if (!dockEl) return;
    for (const btn of dockEl.querySelectorAll('[data-tfdock]')) {
      const active = btn.dataset.tfdock === activeDockMode && sheetOpen;
      btn.classList.toggle('active', active || (btn.dataset.tfdock === activeDockMode && !sheetOpen));
      btn.setAttribute('aria-pressed', String(btn.dataset.tfdock === activeDockMode && sheetOpen));
    }
  }

  function openSheet(tabId = activeSheetTab, { dockMode = null } = {}) {
    if (tabId) activeSheetTab = tabId;
    if (dockMode) activeDockMode = dockMode;
    else if (['observe', 'pilot', 'experiment', 'journeys'].includes(tabId)) activeDockMode = tabId;
    sheetOpen = true;
    if (halfSheetEl) {
      halfSheetEl.dataset.open = 'true';
      halfSheetEl.classList.add('is-open');
      halfSheetEl.setAttribute('aria-hidden', 'false');
    }
    shellEl?.classList.add('tf-shell-sheet-open');
    applySheetTabUi();
    applyDockUi();
    syncCameraOffset(true);
  }

  function closeSheet() {
    sheetOpen = false;
    if (halfSheetEl) {
      halfSheetEl.dataset.open = 'false';
      halfSheetEl.classList.remove('is-open');
      halfSheetEl.setAttribute('aria-hidden', 'true');
    }
    shellEl?.classList.remove('tf-shell-sheet-open');
    applyDockUi();
    syncCameraOffset(false);
  }

  function renderQuickPill(ctx = lastQuickContext) {
    if (!quickPillEl) return;
    const { bodyMeta, orbiters = [], tracking = false } = ctx;
    if (!pillVisible || !bodyMeta) {
      quickPillEl.style.display = 'none';
      return;
    }
    quickPillEl.style.display = '';
    if (qpNameEl) qpNameEl.textContent = bodyMeta.name || bodyMeta.id;
    if (qpMetaEl) qpMetaEl.textContent = (bodyMeta.kind || 'body').toUpperCase();
    if (qpTrackBtn) {
      qpTrackBtn.className = `pill-btn ${tracking ? 'active active-sr' : ''}`;
      qpTrackBtn.setAttribute('aria-pressed', String(Boolean(tracking)));
      qpTrackBtn.textContent = tracking ? 'Tracking' : 'Track';
    }
    if (qpProxBtn) {
      if (orbiters.length > 0) {
        const hasCraft = orbiters.some((b) => b.isArtificial || b.kind === 'spacecraft' || b.kind === 'satellite');
        const labelWord = hasCraft && !orbiters.every((b) => b.isArtificial) ? 'Orbiters' : hasCraft ? 'Craft' : 'Moons';
        qpProxBtn.style.display = '';
        qpProxBtn.textContent = `+${orbiters.length} ${labelWord}`;
      } else {
        qpProxBtn.style.display = 'none';
      }
    }
  }

  function showQuickPill({ bodyMeta, catalog = [], snapshot = null, tracking = false } = {}) {
    if (!bodyMeta) return;
    pillVisible = true;
    const orbiters = findHostOrbiters(bodyMeta.id, catalog, snapshot);
    lastQuickContext = { bodyMeta, orbiters, tracking };
    renderQuickPill(lastQuickContext);
  }

  function hideQuickPill() {
    pillVisible = false;
    if (quickPillEl) quickPillEl.style.display = 'none';
  }

  function updateHudStatus({ bodyMeta, dateLabel = '', isHypothetical = false, tracking = false, catalog = [], snapshot = null } = {}) {
    if (hudTargetBtn && bodyMeta) {
      hudTargetBtn.textContent = dateLabel ? `${bodyMeta.name} · ${dateLabel}` : bodyMeta.name;
    }
    if (hypoPillEl) {
      hypoPillEl.style.display = isHypothetical ? '' : 'none';
    }
    if (pillVisible && bodyMeta) {
      const orbiters = findHostOrbiters(bodyMeta.id, catalog, snapshot);
      lastQuickContext = { bodyMeta, orbiters, tracking };
      renderQuickPill(lastQuickContext);
    }
  }

  function dismissMicroHint() {
    hintDismissed = true;
    writeStoredFlag(storageAdapter, HINT_STORAGE_KEY, true);
    if (microHintEl) microHintEl.style.display = 'none';
  }

  const tabBtns = Array.from(sheetTabsEl?.querySelectorAll('[data-tfsheettab]') ?? []);
  const dockBtns = Array.from(dockEl?.querySelectorAll('[data-tfdock]') ?? []);

  const tabHandlers = tabBtns.map((btn) => {
    const fn = () => openSheet(btn.dataset.tfsheettab);
    btn.addEventListener('click', fn);
    return [btn, fn];
  });

  const dockHandlers = dockBtns.map((btn) => {
    const fn = () => {
      const mode = btn.dataset.tfdock;
      if (sheetOpen && activeDockMode === mode && activeSheetTab === mode) {
        closeSheet();
        return;
      }
      activeDockMode = mode;
      onDockModeSelect?.(mode);
    };
    btn.addEventListener('click', fn);
    return [btn, fn];
  });

  const onHandlePointerDown = (e) => {
    dragStartY = Number(e?.clientY);
    dragDeltaY = 0;
  };
  const onHandlePointerMove = (e) => {
    if (dragStartY === null || !Number.isFinite(e?.clientY)) return;
    dragDeltaY = Number(e.clientY) - dragStartY;
  };
  const onHandlePointerUp = () => {
    if (dragStartY === null) return;
    if (dragDeltaY >= 44) closeSheet();
    else if (dragDeltaY <= -36) openSheet(activeSheetTab);
    dragStartY = null;
    dragDeltaY = 0;
  };

  const onHandleKeyDown = (e) => {
    if (e?.key === 'Escape' || e?.key === 'ArrowDown') closeSheet();
    else if (e?.key === 'ArrowUp' || e?.key === 'Enter' || e?.key === ' ') {
      if (sheetOpen) closeSheet();
      else openSheet(activeSheetTab);
    }
  };

  const onCloseClick = () => closeSheet();
  const onProxClick = () => onRevealOrbiters?.(lastQuickContext.bodyMeta?.id, lastQuickContext.orbiters);
  const onCruiseClick = () => onCruise?.(lastQuickContext.bodyMeta?.id);
  const onTrackClick = () => onToggleTrack?.(lastQuickContext.bodyMeta?.id);
  const onInfoClick = () => onOpenInfo?.(lastQuickContext.bodyMeta?.id);
  const onMoreClick = () => onOpenActions?.(lastQuickContext.bodyMeta?.id);
  const onQpCloseClick = () => hideQuickPill();
  const onHypoClick = () => onExitHypothetical?.();
  const onTargetBtnClick = () => onOpenTargetPicker?.();
  const onScaleBtnClick = () => onOpenScaleSheet?.();

  sheetCloseBtn?.addEventListener('click', onCloseClick);
  sheetHandleEl?.addEventListener('pointerdown', onHandlePointerDown);
  sheetHandleEl?.addEventListener('pointermove', onHandlePointerMove);
  sheetHandleEl?.addEventListener('pointerup', onHandlePointerUp);
  sheetHandleEl?.addEventListener('pointercancel', onHandlePointerUp);
  sheetHandleEl?.addEventListener('keydown', onHandleKeyDown);

  qpProxBtn?.addEventListener('click', onProxClick);
  qpCruiseBtn?.addEventListener('click', onCruiseClick);
  qpTrackBtn?.addEventListener('click', onTrackClick);
  qpInfoBtn?.addEventListener('click', onInfoClick);
  qpMoreBtn?.addEventListener('click', onMoreClick);
  qpCloseBtn?.addEventListener('click', onQpCloseClick);

  microHintDismissBtn?.addEventListener('click', dismissMicroHint);
  hypoPillEl?.addEventListener('click', onHypoClick);
  hudTargetBtn?.addEventListener('click', onTargetBtnClick);
  hudScaleBtn?.addEventListener('click', onScaleBtnClick);

  applySheetTabUi();
  applyDockUi();

  return {
    openSheet,
    closeSheet,
    showQuickPill,
    hideQuickPill,
    updateHudStatus,
    dismissMicroHint,
    syncCameraOffset: () => syncCameraOffset(sheetOpen),
    getState: () => ({
      sheetOpen,
      activeSheetTab,
      activeDockMode,
      pillVisible,
      hintDismissed,
      orbitersCount: lastQuickContext.orbiters?.length ?? 0,
      viewportOffsetY_px: Number(renderer?.camera?.state?.viewportOffsetY_px) || 0,
    }),
    destroy() {
      for (const [btn, fn] of tabHandlers) btn.removeEventListener('click', fn);
      for (const [btn, fn] of dockHandlers) btn.removeEventListener('click', fn);
      sheetCloseBtn?.removeEventListener('click', onCloseClick);
      sheetHandleEl?.removeEventListener('pointerdown', onHandlePointerDown);
      sheetHandleEl?.removeEventListener('pointermove', onHandlePointerMove);
      sheetHandleEl?.removeEventListener('pointerup', onHandlePointerUp);
      sheetHandleEl?.removeEventListener('pointercancel', onHandlePointerUp);
      sheetHandleEl?.removeEventListener('keydown', onHandleKeyDown);
      qpProxBtn?.removeEventListener('click', onProxClick);
      qpCruiseBtn?.removeEventListener('click', onCruiseClick);
      qpTrackBtn?.removeEventListener('click', onTrackClick);
      qpInfoBtn?.removeEventListener('click', onInfoClick);
      qpMoreBtn?.removeEventListener('click', onMoreClick);
      qpCloseBtn?.removeEventListener('click', onQpCloseClick);
      microHintDismissBtn?.removeEventListener('click', dismissMicroHint);
      hypoPillEl?.removeEventListener('click', onHypoClick);
      hudTargetBtn?.removeEventListener('click', onTargetBtnClick);
      hudScaleBtn?.removeEventListener('click', onScaleBtnClick);
    },
  };
}
