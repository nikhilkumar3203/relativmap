/**
 * RelativMap v8.0 Adaptive Persistent Viewport & Controls Sheet Framework.
 *
 * Scroll-Safe Mobile-First Design:
 *  - `.workspace-area` ALWAYS keeps native vertical touch scrolling (`overflow-y: auto`),
 *    NEVER trapped by `overflow: hidden` on `.workspace-panel` or `.rm-adaptive-shell`.
 *  - In `normal` / `compact` modes, `.rm-viewport-dock` uses CSS `position: sticky` inside
 *    `.workspace-area` with a bounded stage height and single-row horizontally scrollable toolbar,
 *    leaving generous scrollable room for `.rm-controls-sheet`.
 *  - In `unpinned` mode, `.rm-viewport-dock` reverts to `position: static` for classic scrolling.
 *  - Every toolbar group, drawer, and controls section includes inline `.guide-points`
 *    (which hide cleanly in `Clean` mode) and >= 40px accessible touch targets.
 */

import { escapeHtml } from './badges.js';
import { VIEWPORT_MODES, getTierBadge, compareExperimentScenarios } from '../core/interaction-engine.js';

function moveChildSafely(targetParent, child) {
  if (!targetParent || !child) return;
  if (child.parentElement && typeof child.parentElement.removeChild === 'function') {
    child.parentElement.removeChild(child);
  }
  targetParent.appendChild(child);
}

function formatComparisonMetric(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return String(val ?? '—');
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 1e5 || (abs > 0 && abs < 1e-3)) return val.toExponential(3);
  if (abs >= 100) return val.toFixed(2);
  if (abs >= 1) return val.toFixed(3);
  return val.toPrecision(4);
}

export function mountAdaptiveWorkspace(hostEl, options = {}) {
  const {
    workspace = 'atlas',
    title = 'Workspace',
    viewportEl = null,
    controlsEl = null,
    subtabsEl = null,
    bannerEl = null,
    defaultMode = VIEWPORT_MODES.NORMAL,
    layerManager = null,
    experimentManager = null,
    timelineController = null,
    toolbarGuideText = '<strong>Viewport Tools:</strong> Toggle <em>Layers</em> (with opacity), live <em>Insight</em> equations/WHY, <em>Compare A↔B</em>, <em>Presets</em>, or switch <em>Compact</em> / <em>Normal</em> / <em>Full</em> / <em>Scroll</em>.',
    controlsGuideText = '<strong>Controls Sheet:</strong> Scroll parameters below while the canvas above stays pinned; tap <em>Collapse</em> to inspect the viewport full-width.',
    enableLayers = Boolean(layerManager),
    enableInsight = true,
    enableCompare = true,
    enablePresets = true,
    onResetView = null,
    onCaptureScenario = null,
    onSaveExperiment = null,
    onApplyExperiment = null,
    onViewportResize = null,
    onModeChange = null,
  } = options;

  let mode = Object.values(VIEWPORT_MODES).includes(defaultMode) ? defaultMode : VIEWPORT_MODES.NORMAL;
  let sheetCollapsed = false;
  let activeDrawer = null; // null | 'layers' | 'insight' | 'compare' | 'presets'
  let latestInsight = {
    title: `${title} Insight`,
    tier: 'EXACT_MODEL',
    badgeLabel: getTierBadge('EXACT_MODEL'),
    equation: 'Adjust any control or canvas target to inspect live equations and physical meaning.',
    summary: '',
    assumptions: '',
    uncertainty: '',
    why: '',
    graphHtml: '',
    metrics: [],
  };

  const shell = document.createElement('div');
  shell.className = `rm-adaptive-shell rm-mode-${mode}`;
  shell.setAttribute('data-workspace', workspace);

  const subtabHost = document.createElement('div');
  subtabHost.className = 'rm-adaptive-subtabs';

  const topGuide = document.createElement('ul');
  topGuide.className = 'guide-points rm-top-guide';
  topGuide.innerHTML = `<li>${toolbarGuideText}</li>`;

  const dock = document.createElement('section');
  dock.className = 'rm-viewport-dock';
  dock.setAttribute('aria-label', `${title} persistent visualization viewport`);

  dock.innerHTML = `
    <div class="rm-viewport-summary" style="display:none;"></div>
    <div class="rm-viewport-frame">
      <div class="rm-viewport-stage-slot"></div>
      <div class="rm-viewport-toolbar" role="toolbar" aria-label="${escapeHtml(title)} viewport controls">
        <button type="button" class="btn btn-sm rm-tb-btn" data-tb="layers" ${enableLayers ? '' : 'style="display:none"'}>Layers</button>
        <button type="button" class="btn btn-sm rm-tb-btn" data-tb="insight" ${enableInsight ? '' : 'style="display:none"'}>Insight</button>
        <button type="button" class="btn btn-sm rm-tb-btn" data-tb="compare" ${enableCompare ? '' : 'style="display:none"'}>Compare</button>
        <button type="button" class="btn btn-sm rm-tb-btn" data-tb="presets" ${enablePresets ? '' : 'style="display:none"'}>Presets</button>
        <button type="button" class="btn btn-sm rm-tb-btn" data-tb="reset" ${typeof onResetView === 'function' ? '' : 'style="display:none"'}>Reset</button>
        <span class="rm-tb-divider" aria-hidden="true"></span>
        <button type="button" class="btn btn-sm rm-tb-mode" data-vmode="compact" title="Compact viewport height">Compact</button>
        <button type="button" class="btn btn-sm rm-tb-mode" data-vmode="normal" title="Balanced pinned viewport">Normal</button>
        <button type="button" class="btn btn-sm rm-tb-mode" data-vmode="fullscreen" title="Expand visualization">Full</button>
        <button type="button" class="btn btn-sm rm-tb-mode" data-vmode="unpinned" title="Unpin viewport for regular scrolling">Scroll</button>
      </div>
    </div>
    <div class="rm-timeline-bar" style="display:${timelineController ? '' : 'none'}">
      <button type="button" class="btn btn-sm rm-tl-play">Play</button>
      <button type="button" class="btn btn-sm rm-tl-prev" aria-label="Step backward">&lt;</button>
      <input type="range" class="rm-tl-range" min="0" max="1" step="0.01" value="0" aria-label="Simulation timeline scrubber">
      <button type="button" class="btn btn-sm rm-tl-next" aria-label="Step forward">&gt;</button>
      <span class="mono rm-tl-readout" title="Simulation time">Sim: 0.00</span>
      <button type="button" class="btn btn-sm rm-tl-reset">Reset</button>
    </div>
    <div class="rm-drawer-host" style="display:none">
      <div class="rm-drawer-panel rm-layer-popover" data-drawer="layers" style="display:none"></div>
      <div class="rm-drawer-panel rm-insight-drawer" data-drawer="insight" style="display:none"></div>
      <div class="rm-drawer-panel rm-compare-drawer" data-drawer="compare" style="display:none"></div>
      <div class="rm-drawer-panel rm-presets-drawer" data-drawer="presets" style="display:none"></div>
    </div>
  `;

  const sheet = document.createElement('section');
  sheet.className = 'rm-controls-sheet';
  sheet.setAttribute('aria-label', `${title} scientific controls`);
  sheet.innerHTML = `
    <div class="rm-sheet-bar">
      <span class="rm-sheet-title">${escapeHtml(title)} Controls</span>
      <button type="button" class="btn btn-sm rm-sheet-toggle" aria-expanded="true">Collapse</button>
    </div>
    <ul class="guide-points rm-sheet-guide">
      <li>${controlsGuideText}</li>
    </ul>
    <div class="rm-controls-body"></div>
  `;

  if (bannerEl) moveChildSafely(shell, bannerEl);
  if (subtabsEl && typeof subtabsEl === 'object') {
    moveChildSafely(subtabHost, subtabsEl);
    shell.appendChild(subtabHost);
  }
  shell.appendChild(topGuide);
  shell.appendChild(dock);
  shell.appendChild(sheet);

  const summaryBar = dock.querySelector('.rm-viewport-summary');
  const stageSlot = dock.querySelector('.rm-viewport-stage-slot');
  const controlsBody = sheet.querySelector('.rm-controls-body');
  if (viewportEl) moveChildSafely(stageSlot, viewportEl);
  if (controlsEl) moveChildSafely(controlsBody, controlsEl);

  if (hostEl) {
    hostEl.classList?.add('rm-has-adaptive');
    hostEl.appendChild(shell);
  }

  const drawerHost = dock.querySelector('.rm-drawer-host');
  if (drawerHost) drawerHost.style.display = 'none';
  const layerDrawer = dock.querySelector('[data-drawer="layers"]');
  const insightDrawer = dock.querySelector('[data-drawer="insight"]');
  const compareDrawer = dock.querySelector('[data-drawer="compare"]');
  const presetsDrawer = dock.querySelector('[data-drawer="presets"]');
  const sheetToggleBtn = sheet.querySelector('.rm-sheet-toggle');
  const timelineBar = dock.querySelector('.rm-timeline-bar');
  const tlPlayBtn = dock.querySelector('.rm-tl-play');
  const tlPrevBtn = dock.querySelector('.rm-tl-prev');
  const tlNextBtn = dock.querySelector('.rm-tl-next');
  const tlRange = dock.querySelector('.rm-tl-range');
  const tlReadout = dock.querySelector('.rm-tl-readout');
  const tlResetBtn = dock.querySelector('.rm-tl-reset');

  const cleanups = [];

  function listen(el, type, fn) {
    if (!el || typeof el.addEventListener !== 'function') return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener?.(type, fn));
  }

  function syncModeClasses() {
    for (const m of Object.values(VIEWPORT_MODES)) {
      shell.classList.remove(`rm-mode-${m}`);
    }
    shell.classList.add(`rm-mode-${mode}`);
    if (hostEl?.classList) {
      hostEl.classList.toggle('rm-unpinned', mode === VIEWPORT_MODES.UNPINNED);
    }
    for (const btn of dock.querySelectorAll('.rm-tb-mode')) {
      const m = btn.getAttribute('data-vmode');
      const isAct = m === mode;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }
  }

  function setMode(nextMode) {
    if (!Object.values(VIEWPORT_MODES).includes(nextMode)) return mode;
    mode = nextMode;
    syncModeClasses();
    if (typeof onModeChange === 'function') onModeChange(mode);
    if (typeof onViewportResize === 'function') onViewportResize(mode);
    return mode;
  }

  function toggleControls(forceState = null) {
    sheetCollapsed = typeof forceState === 'boolean' ? forceState : !sheetCollapsed;
    sheet.classList.toggle('rm-collapsed', sheetCollapsed);
    controlsBody.style.display = sheetCollapsed ? 'none' : '';
    const sheetGuide = sheet.querySelector('.rm-sheet-guide');
    if (sheetGuide) sheetGuide.style.display = sheetCollapsed ? 'none' : '';
    if (sheetToggleBtn) {
      sheetToggleBtn.textContent = sheetCollapsed ? 'Expand' : 'Collapse';
      sheetToggleBtn.setAttribute('aria-expanded', sheetCollapsed ? 'false' : 'true');
    }
    if (typeof onViewportResize === 'function') onViewportResize(mode);
    return sheetCollapsed;
  }

  let lastLayerWarnings = [];

  function renderLayersDrawer() {
    if (!layerDrawer || !layerManager) return;
    const layers = layerManager.list();
    const rowsHtml = layers
      .map((l) => {
        const opacityCtrl = l.opacityAdjustable
          ? `<div class="rm-layer-opacity-row" data-opacity-wrap="${escapeHtml(l.id)}">
               <label class="rm-layer-opacity-lbl" for="rm-op-${escapeHtml(workspace)}-${escapeHtml(l.id)}">Opacity <span class="mono">${Math.round(l.opacity * 100)}%</span></label>
               <input id="rm-op-${escapeHtml(workspace)}-${escapeHtml(l.id)}" type="range" class="rm-layer-opacity-range" data-layer-opacity="${escapeHtml(l.id)}" min="0.1" max="1" step="0.05" value="${escapeHtml(String(l.opacity))}" ${l.active ? '' : 'disabled'}>
             </div>`
          : '';
        return `
          <div class="rm-layer-item">
            <button type="button" class="rm-layer-row ${l.active ? 'active' : ''}" data-layer-toggle="${escapeHtml(l.id)}" aria-pressed="${l.active ? 'true' : 'false'}">
              <div class="rm-layer-main">
                <span>${l.active ? '&#9745;' : '&#9744;'} ${escapeHtml(l.label)}</span>
                <span class="rm-layer-meta">${escapeHtml(l.badge)}</span>
              </div>
              <div class="rm-layer-desc">${escapeHtml(l.description || l.dataSource)}</div>
              <div class="rm-layer-src mono">Source: ${escapeHtml(l.dataSource)}</div>
            </button>
            ${opacityCtrl}
          </div>
        `;
      })
      .join('');
    const warnHtml = lastLayerWarnings.length
      ? `<div class="rm-layer-warn">${lastLayerWarnings.map((w) => escapeHtml(w)).join('<br>')}</div>`
      : '';
    layerDrawer.innerHTML = `
      <div class="rm-drawer-head">
        <strong>Visualization Layers &amp; Epistemic Legends</strong>
        <button type="button" class="btn btn-sm" data-drawer-close>Close</button>
      </div>
      <div class="rm-layer-list">${rowsHtml}</div>
      ${warnHtml}
    `;
  }

  function renderInsightDrawer() {
    if (!insightDrawer) return;
    const metricsHtml = Array.isArray(latestInsight.metrics) && latestInsight.metrics.length
      ? `<div class="rm-insight-metrics">${latestInsight.metrics
          .map(
            (m) => `
          <div class="rm-insight-metric">
            <span class="muted-note">${escapeHtml(m.label)}</span>
            <strong class="mono">${escapeHtml(String(m.value))}${m.unit ? ` ${escapeHtml(m.unit)}` : ''}</strong>
          </div>`,
          )
          .join('')}</div>`
      : '';

    const detailsBlocks = [];
    if (latestInsight.assumptions) {
      detailsBlocks.push(`<div><strong>Assumptions:</strong> ${escapeHtml(latestInsight.assumptions)}</div>`);
    }
    if (latestInsight.uncertainty) {
      detailsBlocks.push(`<div><strong>Uncertainty:</strong> ${escapeHtml(latestInsight.uncertainty)}</div>`);
    }
    if (latestInsight.why) {
      detailsBlocks.push(`<div><strong>WHY:</strong> ${escapeHtml(latestInsight.why)}</div>`);
    }

    insightDrawer.innerHTML = `
      <div class="rm-drawer-head">
        <strong>${escapeHtml(latestInsight.title || `${title} Insight`)}</strong>
        <span class="rm-layer-meta">${escapeHtml(latestInsight.badgeLabel || getTierBadge(latestInsight.tier))}</span>
        <button type="button" class="btn btn-sm" data-drawer-close>Close</button>
      </div>
      <div class="mono rm-insight-eq">${escapeHtml(latestInsight.equation || '')}</div>
      ${latestInsight.summary ? `<p class="rm-insight-summary">${escapeHtml(latestInsight.summary)}</p>` : ''}
      ${metricsHtml}
      ${latestInsight.graphHtml ? `<div class="rm-insight-graph">${latestInsight.graphHtml}</div>` : ''}
      ${detailsBlocks.length ? `<div class="rm-insight-details">${detailsBlocks.join('')}</div>` : ''}
    `;
  }

  function renderCompareDrawer() {
    if (!compareDrawer) return;
    const state = experimentManager?.getComparison() ?? { slotA: null, slotB: null, diff: null };
    const diff = state.slotA && state.slotB ? state.diff ?? compareExperimentScenarios(state.slotA, state.slotB) : null;
    const rowsHtml = diff
      ? diff.metrics
          .map((m) => {
            const pct = m.percentShift !== null ? `${m.percentShift >= 0 ? '+' : ''}${m.percentShift.toFixed(2)}%` : '—';
            const deltaTxt = m.delta !== null ? `${m.delta >= 0 ? '+' : ''}${formatComparisonMetric(m.delta)}` : '—';
            const barWidth =
              m.a !== null && m.b !== null && Math.max(Math.abs(m.a), Math.abs(m.b)) > 0
                ? Math.min(100, Math.round((Math.abs(m.delta ?? 0) / Math.max(Math.abs(m.a), Math.abs(m.b))) * 100))
                : 0;
            return `
              <div class="rm-compare-row">
                <div class="rm-compare-label">${escapeHtml(m.label)} ${m.unit ? `(${escapeHtml(m.unit)})` : ''}</div>
                <div class="rm-compare-vals mono">
                  <span>A: ${escapeHtml(formatComparisonMetric(m.a))}</span> ·
                  <span>B: ${escapeHtml(formatComparisonMetric(m.b))}</span> ·
                  <span>Δ: ${escapeHtml(deltaTxt)} (${escapeHtml(pct)})</span>
                </div>
                <div class="rm-compare-bar-track"><div class="rm-compare-bar-fill" style="width:${barWidth}%"></div></div>
              </div>
            `;
          })
          .join('')
      : '<p class="muted-note">Capture <strong>Set A</strong> (baseline), change parameters or objects, then tap <strong>Set B</strong> to compare signed deltas.</p>';

    compareDrawer.innerHTML = `
      <div class="rm-drawer-head">
        <strong>Scenario Comparison (A ↔ B)</strong>
        <button type="button" class="btn btn-sm" data-drawer-close>Close</button>
      </div>
      <div class="rm-compare-actions">
        <button type="button" class="btn btn-sm" data-compare-capture="A">Set A</button>
        <button type="button" class="btn btn-sm" data-compare-capture="B">Set B</button>
        <button type="button" class="btn btn-sm" data-compare-clear>Clear</button>
      </div>
      <div class="rm-compare-badges mono">
        <span class="overlay-chip">A: ${escapeHtml(state.slotA?.label ?? 'empty')}</span>
        <span class="overlay-chip">B: ${escapeHtml(state.slotB?.label ?? 'empty')}</span>
      </div>
      <div class="rm-compare-grid">${rowsHtml}</div>
    `;
  }

  function renderPresetsDrawer() {
    if (!presetsDrawer) return;
    const presets = experimentManager?.listPresets() ?? [];
    const saved = experimentManager?.listSaved() ?? [];
    const presetHtml = presets.length
      ? presets
          .map(
            (p) => `<button type="button" class="btn btn-sm rm-preset-btn" data-preset-id="${escapeHtml(p.id)}" title="${escapeHtml(p.description)}">${escapeHtml(p.label)}</button>`,
          )
          .join('')
      : '<span class="muted-note">No built-in presets registered for this workspace yet.</span>';

    const savedHtml = saved.length
      ? saved
          .map(
            (s) => `
          <div class="rm-saved-item">
            <button type="button" class="btn btn-sm rm-saved-load" data-saved-id="${escapeHtml(s.id)}">${escapeHtml(s.label)}</button>
            <button type="button" class="btn btn-sm" data-saved-del="${escapeHtml(s.id)}" aria-label="Remove saved setup">&times;</button>
          </div>`,
          )
          .join('')
      : '<span class="muted-note">No saved setups yet.</span>';

    presetsDrawer.innerHTML = `
      <div class="rm-drawer-head">
        <strong>Experiment Presets &amp; Saved Setups</strong>
        <button type="button" class="btn btn-sm" data-drawer-close>Close</button>
      </div>
      <div class="rm-preset-chips">${presetHtml}</div>
      <div class="rm-drawer-head" style="margin-top:8px;">
        <strong>Saved Here</strong>
        <button type="button" class="btn btn-sm btn-primary" data-save-current>Save Current</button>
      </div>
      <div class="rm-saved-list">${savedHtml}</div>
    `;
  }

  function renderTimelineBar() {
    if (!timelineBar || !timelineController) return;
    const st = timelineController.getState();
    if (tlRange) {
      tlRange.min = String(st.min);
      tlRange.max = String(st.max);
      tlRange.step = String(st.step);
      tlRange.value = String(st.value);
    }
    if (tlPlayBtn) tlPlayBtn.textContent = st.playing ? 'Pause' : 'Play';
    if (tlReadout) tlReadout.textContent = `Sim: ${st.label}`;
  }

  function openDrawer(name) {
    activeDrawer = activeDrawer === name ? null : name;
    for (const panel of dock.querySelectorAll('.rm-drawer-panel')) {
      const pName = panel.getAttribute('data-drawer');
      panel.style.display = pName === activeDrawer ? '' : 'none';
    }
    if (drawerHost) drawerHost.style.display = activeDrawer ? '' : 'none';
    for (const btn of dock.querySelectorAll('.rm-tb-btn[data-tb]')) {
      const tb = btn.getAttribute('data-tb');
      const isAct = tb === activeDrawer;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }
    if (activeDrawer === 'layers') renderLayersDrawer();
    else if (activeDrawer === 'insight') renderInsightDrawer();
    else if (activeDrawer === 'compare') renderCompareDrawer();
    else if (activeDrawer === 'presets') renderPresetsDrawer();
    return activeDrawer;
  }

  function closeDrawer() {
    if (activeDrawer !== null) {
      activeDrawer = null;
      for (const panel of dock.querySelectorAll('.rm-drawer-panel')) {
        panel.style.display = 'none';
      }
      if (drawerHost) drawerHost.style.display = 'none';
      for (const btn of dock.querySelectorAll('.rm-tb-btn[data-tb]')) {
        btn.classList.remove('active');
        btn.setAttribute('aria-pressed', 'false');
      }
    }
  }

  listen(dock, 'click', (e) => {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;

    const tbBtn = target.closest('.rm-tb-btn[data-tb]');
    if (tbBtn) {
      const action = tbBtn.getAttribute('data-tb');
      if (action === 'reset') {
        if (typeof onResetView === 'function') onResetView();
      } else {
        openDrawer(action);
      }
      return;
    }

    const modeBtn = target.closest('.rm-tb-mode[data-vmode]');
    if (modeBtn) {
      setMode(modeBtn.getAttribute('data-vmode'));
      return;
    }

    if (target.closest('[data-drawer-close]')) {
      closeDrawer();
      return;
    }

    const layerBtn = target.closest('[data-layer-toggle]');
    if (layerBtn && layerManager) {
      const res = layerManager.toggle(layerBtn.getAttribute('data-layer-toggle'));
      lastLayerWarnings = res.warnings ?? [];
      renderLayersDrawer();
      return;
    }

    const capBtn = target.closest('[data-compare-capture]');
    if (capBtn && experimentManager) {
      const slot = capBtn.getAttribute('data-compare-capture');
      const captured = typeof onCaptureScenario === 'function' ? onCaptureScenario(slot) : null;
      if (captured) experimentManager.captureComparison(slot, captured.label, captured);
      renderCompareDrawer();
      return;
    }

    if (target.closest('[data-compare-clear]') && experimentManager) {
      experimentManager.clearComparison();
      renderCompareDrawer();
      return;
    }

    const presetBtn = target.closest('[data-preset-id]');
    if (presetBtn && experimentManager) {
      const p = experimentManager.applyPreset(presetBtn.getAttribute('data-preset-id'));
      if (p && typeof onApplyExperiment === 'function') onApplyExperiment(p);
      renderPresetsDrawer();
      return;
    }

    const loadBtn = target.closest('[data-saved-id]');
    if (loadBtn && experimentManager) {
      const id = loadBtn.getAttribute('data-saved-id');
      const item = experimentManager.listSaved().find((s) => s.id === id);
      if (item && typeof onApplyExperiment === 'function') onApplyExperiment(item);
      return;
    }

    const delBtn = target.closest('[data-saved-del]');
    if (delBtn && experimentManager) {
      experimentManager.removeSaved(delBtn.getAttribute('data-saved-del'));
      renderPresetsDrawer();
      return;
    }

    if (target.closest('[data-save-current]') && experimentManager) {
      const payload = typeof onCaptureScenario === 'function' ? onCaptureScenario('save') : null;
      const saved = experimentManager.saveUserExperiment(
        payload?.label ?? `${title} Setup`,
        payload?.params ?? {},
        { summary: payload?.summary ?? '' },
      );
      if (typeof onSaveExperiment === 'function') onSaveExperiment(saved);
      renderPresetsDrawer();
    }
  });

  listen(dock, 'input', (e) => {
    const target = e.target;
    if (!target || typeof target.closest !== 'function' || !layerManager) return;
    const slider = target.closest('[data-layer-opacity]');
    if (!slider) return;
    const id = slider.getAttribute('data-layer-opacity');
    const val = Number(slider.value);
    layerManager.setOpacity(id, val);
    const wrap = slider.closest('[data-opacity-wrap]');
    const pctSpan = wrap?.querySelector('.rm-layer-opacity-lbl span');
    if (pctSpan) pctSpan.textContent = `${Math.round(layerManager.getOpacity(id) * 100)}%`;
  });

  listen(sheetToggleBtn, 'click', () => toggleControls());

  if (timelineController) {
    listen(tlPlayBtn, 'click', () => {
      timelineController.togglePlay();
      renderTimelineBar();
    });
    listen(tlPrevBtn, 'click', () => {
      timelineController.stepBackward(1);
      renderTimelineBar();
    });
    listen(tlNextBtn, 'click', () => {
      timelineController.stepForward(1);
      renderTimelineBar();
    });
    listen(tlResetBtn, 'click', () => {
      timelineController.reset();
      renderTimelineBar();
    });
    listen(tlRange, 'input', () => {
      timelineController.seek(Number(tlRange.value));
      renderTimelineBar();
    });
    const unsubTl = timelineController.subscribe(() => renderTimelineBar());
    cleanups.push(unsubTl);
    renderTimelineBar();
  }

  if (layerManager) {
    const unsubLayers = layerManager.subscribe(() => {
      if (activeDrawer === 'layers') renderLayersDrawer();
    });
    cleanups.push(unsubLayers);
  }

  syncModeClasses();

  return {
    shell,
    dock,
    sheet,
    stageSlot,
    controlsBody,
    setMode,
    getMode: () => mode,
    toggleControls,
    isControlsCollapsed: () => sheetCollapsed,
    openDrawer,
    closeDrawer,
    setSummaryHtml(html) {
      if (!summaryBar) return;
      if (!html) {
        summaryBar.style.display = 'none';
        summaryBar.innerHTML = '';
      } else {
        summaryBar.style.display = '';
        summaryBar.innerHTML = html;
      }
    },
    setDockVisible(visible) {
      dock.style.display = visible ? '' : 'none';
    },
    setBanner(titleTxt, bodyTxt) {
      if (!bannerEl) return;
      bannerEl.style.display = titleTxt ? '' : 'none';
      const t = bannerEl.querySelector?.('strong');
      const b = bannerEl.querySelector?.('div > div');
      if (t) t.textContent = titleTxt || '';
      if (b) b.textContent = bodyTxt || '';
    },
    setInsight(insightObj = {}) {
      const nextTier = insightObj.tier || latestInsight.tier || 'EXACT_MODEL';
      latestInsight = {
        ...latestInsight,
        ...insightObj,
        tier: nextTier,
        badgeLabel: insightObj.badgeLabel || getTierBadge(nextTier),
      };
      if (activeDrawer === 'insight') renderInsightDrawer();
    },
    refreshLayers: renderLayersDrawer,
    refreshCompare: renderCompareDrawer,
    refreshPresets: renderPresetsDrawer,
    refreshTimeline: renderTimelineBar,
    update(opts = {}) {
      if (opts.insight) this.setInsight(opts.insight);
      if (opts.summaryHtml !== undefined) this.setSummaryHtml(opts.summaryHtml);
      if (activeDrawer === 'layers') renderLayersDrawer();
      if (activeDrawer === 'compare') renderCompareDrawer();
      if (activeDrawer === 'presets') renderPresetsDrawer();
      if (timelineController) renderTimelineBar();
    },
    destroy() {
      for (const fn of cleanups) {
        try {
          fn();
        } catch {
          // ignore cleanup failures
        }
      }
      cleanups.length = 0;
      if (hostEl?.classList) {
        hostEl.classList.remove('rm-has-adaptive', 'rm-unpinned');
      }
    },
  };
}
