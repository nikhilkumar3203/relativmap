/**
 * RelativMap v9.1.0 — Reusable Interactive 2D Visual Tutorial Engine.
 * Supports isolated Preview sandboxing (never alters active workspace state)
 * PLUS explicit reversible "Try in Live Workspace" transfer with instant Undo.
 */

import { TUTORIAL_BY_ID, TUTORIAL_SPECS } from '../core/learning/tutorial-specs.js';
import { HELP_BY_ID } from '../core/learning/help-catalog.js';
import { renderTutorialCanvas } from '../render/tutorial-canvas.js';
import { ACCURACY_TIER_META } from '../core/accuracy.js';
import { escapeHtml } from './badges.js';

export function mountTutorialEngine({
  dialogEl,
  engine,
  learningPrefs,
  onCaptureWorkspace,
  onApplyToWorkspace,
  onRestoreWorkspace,
  onOpenHelp,
  showToast,
}) {
  if (!dialogEl) {
    return {
      openTutorial: () => {},
      closeTutorial: () => {},
      undoLastTransfer: () => false,
      getActiveTutorialId: () => null,
      listTutorials: () => TUTORIAL_SPECS,
    };
  }

  let activeSpec = null;
  let stepIdx = 0;
  let params = {};
  let lastBackupSnapshot = null; // { workspace, snapshot, title }

  const titleEl = dialogEl.querySelector('#rm-tut-title');
  const tierEl = dialogEl.querySelector('#rm-tut-tier');
  const canvasEl = dialogEl.querySelector('#rm-tut-canvas');
  const readoutEl = dialogEl.querySelector('#rm-tut-readout');
  const stepTitleEl = dialogEl.querySelector('#rm-tut-step-title');
  const stepBodyEl = dialogEl.querySelector('#rm-tut-step-body');
  const stepDotsEl = dialogEl.querySelector('#rm-tut-dots');
  const stepCardEl = stepBodyEl?.parentElement || null;
  let learnMetaEl = stepCardEl?.querySelector?.('.rm-tut-learn-meta') || null;
  if (!learnMetaEl && stepCardEl && typeof document !== 'undefined') {
    learnMetaEl = document.createElement('div');
    learnMetaEl.className = 'rm-tut-learn-meta';
    stepCardEl.appendChild(learnMetaEl);
  }
  const sliderWrap = dialogEl.querySelector('#rm-tut-slider-wrap');
  const sliderLabel = dialogEl.querySelector('#rm-tut-slider-label');
  const sliderInput = dialogEl.querySelector('#rm-tut-slider');
  const sliderVal = dialogEl.querySelector('#rm-tut-slider-val');
  const toggleBtn = dialogEl.querySelector('#rm-tut-toggle-btn');
  const prevBtn = dialogEl.querySelector('#rm-tut-prev');
  const nextBtn = dialogEl.querySelector('#rm-tut-next');
  const replayBtn = dialogEl.querySelector('#rm-tut-replay');
  const tryLiveBtn = dialogEl.querySelector('#rm-tut-try-live');
  const undoBtn = dialogEl.querySelector('#rm-tut-undo-btn');
  const helpLinkBtn = dialogEl.querySelector('#rm-tut-help-btn');
  const closeBtn = dialogEl.querySelector('#rm-tut-close');

  function syncUndoVisibility() {
    if (!undoBtn) return;
    undoBtn.style.display = lastBackupSnapshot ? '' : 'none';
  }

  function renderFrame() {
    if (!activeSpec) return;
    const step = activeSpec.steps[stepIdx] || activeSpec.steps[0];
    const frame = activeSpec.computeFrame(params, stepIdx, engine);
    const tierMeta = ACCURACY_TIER_META[activeSpec.accuracyClass] || ACCURACY_TIER_META.EXACT_MODEL;

    if (titleEl) titleEl.textContent = activeSpec.title;
    if (tierEl) {
      tierEl.textContent = `${tierMeta.label} (${activeSpec.workspace.toUpperCase()})`;
      tierEl.className = `badge-btn badge-${activeSpec.accuracyClass}`;
    }

    if (canvasEl && frame) renderTutorialCanvas(canvasEl, frame);
    if (readoutEl) readoutEl.textContent = frame?.readout || '';
    if (stepTitleEl) stepTitleEl.textContent = step?.title || '';
    if (stepBodyEl) stepBodyEl.textContent = step?.text || '';

    if (learnMetaEl) {
      const isFirst = stepIdx === 0;
      const isLast = stepIdx >= activeSpec.steps.length - 1;
      const goalHtml =
        activeSpec.objective && isFirst
          ? `<div class="rm-tut-goal"><strong>Goal:</strong> ${escapeHtml(activeSpec.objective)}</div>`
          : '';
      const nextBtns =
        isLast && Array.isArray(activeSpec.exploreNext) && activeSpec.exploreNext.length
          ? `<div class="pill-row" style="margin-top:6px;">${activeSpec.exploreNext
              .map((nxt, i) => `<button type="button" class="btn btn-sm" data-tut-next-link="${i}">${escapeHtml(nxt.label)} →</button>`)
              .join('')}</div>`
          : '';
      const takeawayHtml =
        isLast && activeSpec.conclusion
          ? `<div class="rm-tut-takeaway"><strong>Takeaway:</strong> ${escapeHtml(activeSpec.conclusion)}${nextBtns}</div>`
          : '';
      learnMetaEl.innerHTML = `${goalHtml}${takeawayHtml}`;
      learnMetaEl.style.display = goalHtml || takeawayHtml ? '' : 'none';
      for (const nBtn of learnMetaEl.querySelectorAll?.('[data-tut-next-link]') || []) {
        nBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const idx = Number(nBtn.getAttribute('data-tut-next-link'));
          const nxt = activeSpec?.exploreNext?.[idx];
          if (!nxt) return;
          if (nxt.tutorialId && TUTORIAL_BY_ID[nxt.tutorialId]) {
            openTutorial(nxt.tutorialId);
          } else if (nxt.helpId && HELP_BY_ID[nxt.helpId] && typeof onOpenHelp === 'function') {
            closeTutorial();
            onOpenHelp(nxt.helpId);
          }
        });
      }
    }

    if (stepDotsEl) {
      stepDotsEl.innerHTML = activeSpec.steps
        .map(
          (_, idx) =>
            `<button type="button" class="rm-tut-dot ${idx === stepIdx ? 'active' : ''}" data-tut-step="${idx}" aria-label="Step ${idx + 1} of ${activeSpec.steps.length}">${idx + 1}</button>`,
        )
        .join('');
      for (const dot of stepDotsEl.querySelectorAll?.('[data-tut-step]') || []) {
        dot.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const idx = Number(dot.getAttribute('data-tut-step'));
          if (Number.isInteger(idx) && idx >= 0 && idx < activeSpec.steps.length) {
            stepIdx = idx;
            renderFrame();
          }
        });
      }
    }

    if (prevBtn) prevBtn.disabled = stepIdx <= 0;
    if (nextBtn) {
      const last = stepIdx >= activeSpec.steps.length - 1;
      nextBtn.textContent = last ? 'Completed ✓' : 'Next →';
    }

    if (activeSpec.sliderSpec && sliderWrap && sliderInput) {
      const ss = activeSpec.sliderSpec;
      sliderWrap.style.display = '';
      if (sliderLabel) sliderLabel.textContent = ss.label;
      sliderInput.min = String(ss.min);
      sliderInput.max = String(ss.max);
      sliderInput.step = String(ss.step);
      sliderInput.value = String(params[ss.key] ?? activeSpec.defaults[ss.key]);
      if (sliderVal) {
        const num = Number(sliderInput.value);
        sliderVal.textContent = `${Number.isInteger(ss.step) ? num.toFixed(0) : num.toFixed(2)} ${ss.unit || ''}`.trim();
      }
    } else if (sliderWrap) {
      sliderWrap.style.display = 'none';
    }

    if (activeSpec.toggleSpec && toggleBtn) {
      const ts = activeSpec.toggleSpec;
      const active = Boolean(params[ts.key]);
      toggleBtn.style.display = '';
      toggleBtn.textContent = `${ts.label}: ${active ? 'ON' : 'OFF'}`;
      toggleBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      toggleBtn.classList.toggle('active', active);
    } else if (toggleBtn) {
      toggleBtn.style.display = 'none';
    }

    syncUndoVisibility();
  }

  function openTutorial(tutorialId, initialOverride = null) {
    const spec = TUTORIAL_BY_ID[tutorialId] || null;
    if (!spec) {
      showToast?.(`Tutorial "${String(tutorialId || '')}" was not found.`);
      return null;
    }
    activeSpec = spec;
    stepIdx = 0;
    params = { ...spec.defaults, ...(initialOverride || {}) };
    renderFrame();
    if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
      dialogEl.showModal();
    }
    return spec;
  }

  function closeTutorial() {
    if (dialogEl.open && typeof dialogEl.close === 'function') dialogEl.close();
  }

  function undoLastTransfer() {
    if (!lastBackupSnapshot) return false;
    const { workspace, snapshot, title } = lastBackupSnapshot;
    const ok = typeof onRestoreWorkspace === 'function' ? onRestoreWorkspace(workspace, snapshot) : false;
    if (ok) {
      lastBackupSnapshot = null;
      syncUndoVisibility();
      showToast?.(`Restored previous ${workspace} workspace settings before "${title}".`);
    }
    return Boolean(ok);
  }

  const cleanups = [];
  const bind = (el, type, fn) => {
    if (!el) return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener?.(type, fn));
  };

  bind(sliderInput, 'input', () => {
    if (!activeSpec?.sliderSpec) return;
    params[activeSpec.sliderSpec.key] = Number(sliderInput.value);
    renderFrame();
  });

  bind(toggleBtn, 'click', () => {
    if (!activeSpec?.toggleSpec) return;
    const key = activeSpec.toggleSpec.key;
    params[key] = !Boolean(params[key]);
    renderFrame();
  });

  bind(prevBtn, 'click', () => {
    if (!activeSpec || stepIdx <= 0) return;
    stepIdx -= 1;
    renderFrame();
  });

  bind(nextBtn, 'click', () => {
    if (!activeSpec) return;
    if (stepIdx < activeSpec.steps.length - 1) {
      stepIdx += 1;
      renderFrame();
    } else {
      learningPrefs?.markTutorialCompleted?.(activeSpec.id);
      showToast?.(`Completed tutorial: ${activeSpec.title}`);
      closeTutorial();
    }
  });

  bind(stepDotsEl, 'click', (e) => {
    const btn = e.target?.closest?.('[data-tut-step]');
    if (!btn || !activeSpec) return;
    const idx = Number(btn.getAttribute('data-tut-step'));
    if (Number.isInteger(idx) && idx >= 0 && idx < activeSpec.steps.length) {
      stepIdx = idx;
      renderFrame();
    }
  });

  bind(replayBtn, 'click', () => {
    if (!activeSpec) return;
    stepIdx = 0;
    params = { ...activeSpec.defaults };
    renderFrame();
  });

  bind(tryLiveBtn, 'click', () => {
    if (!activeSpec) return;
    const payload = activeSpec.applyPayload(params, engine);
    const snap = typeof onCaptureWorkspace === 'function' ? onCaptureWorkspace(activeSpec.workspace) : null;
    if (snap) {
      lastBackupSnapshot = { workspace: activeSpec.workspace, snapshot: snap, title: activeSpec.title };
    }
    learningPrefs?.markTutorialCompleted?.(activeSpec.id);
    if (typeof onApplyToWorkspace === 'function') {
      onApplyToWorkspace(payload, activeSpec);
    }
    closeTutorial();
    showToast?.(`Applied "${activeSpec.title}" to ${activeSpec.workspace}. Reopen Tutorial or Discover to Undo anytime.`);
  });

  bind(undoBtn, 'click', () => undoLastTransfer());

  bind(helpLinkBtn, 'click', () => {
    const hid = (activeSpec?.relatedHelpIds || []).find((id) => Boolean(HELP_BY_ID[id]));
    if (hid && typeof onOpenHelp === 'function') {
      closeTutorial();
      onOpenHelp(hid);
    } else {
      showToast?.('No matching contextual help entry is linked to this tutorial.');
    }
  });

  bind(closeBtn, 'click', () => closeTutorial());
  bind(dialogEl, 'click', (e) => {
    if (e.target === dialogEl) closeTutorial();
  });

  function dispose() {
    while (cleanups.length) {
      try { cleanups.pop()(); } catch { /* ignore teardown errors */ }
    }
    activeSpec = null;
  }

  return {
    openTutorial,
    closeTutorial,
    undoLastTransfer,
    dispose,
    hasUndoSnapshot: () => Boolean(lastBackupSnapshot),
    getActiveTutorialId: () => activeSpec?.id || null,
    getCurrentFrame: () => (activeSpec ? activeSpec.computeFrame(params, stepIdx, engine) : null),
    listTutorials: () => TUTORIAL_SPECS,
  };
}
