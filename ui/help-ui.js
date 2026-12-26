/**
 * RelativMap v9.1.0 — Universal Contextual Help Sheet, Walkthrough Highlighter & Result Explainer UI.
 * Features:
 *  - Shared Help Sheet (#rm-help-sheet) with 8 progressive sections + Depth toggle (Beginner/Balanced/Advanced)
 *  - Live mode-aware & disabled-reason resolution without resetting active workspace experiments
 *  - Non-trapping floating Walkthrough Guide Bar (#rm-walkthrough-bar) with target highlight ring
 *  - Reusable `.rm-help-q` button builder & delegated root attachment inside all 8 workspaces
 */

import { resolveContextualHelp, CONTROL_TO_HELP_ID, HELP_BY_ID } from '../core/learning/help-catalog.js';
import { LEARNING_DEPTHS, LEARNING_DEPTH_META } from '../core/learning/learning-preferences.js';
import { ACCURACY_TIER_META } from '../core/accuracy.js';
import { escapeHtml } from './badges.js';

export function makeHelpButton(helpIdOrControlId, label = 'Contextual help', extraClass = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `rm-help-q ${extraClass}`.trim();
  btn.setAttribute('data-help', String(helpIdOrControlId));
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.textContent = '?';
  return btn;
}

export function makeExplainButton(explainKey, label = 'Explain Result', extraClass = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn btn-sm rm-explain-btn ${extraClass}`.trim();
  btn.setAttribute('data-explain', String(explainKey));
  btn.textContent = `? ${label}`;
  return btn;
}

export function mountHelpUI({
  sheetEl,
  walkthroughBarEl,
  learningPrefs,
  getLiveContextForWorkspace,
  onOpenTutorial,
  onOpenManual,
  onNavigateWorkspace,
  onNavigateSubtab,
  onExplainKey,
  showToast,
}) {
  let activeHelp = null;
  let activeWalkthrough = null; // { title, workspace, subtab, steps: [{ controlId, prompt, expectedEffect }], index }
  let highlightedEl = null;

  const titleEl = sheetEl?.querySelector?.('#rm-help-title');
  const subtitleEl = sheetEl?.querySelector?.('#rm-help-subtitle');
  const badgeEl = sheetEl?.querySelector?.('#rm-help-badge');
  const ctxBannerEl = sheetEl?.querySelector?.('#rm-help-ctx-banner');
  const bodyEl = sheetEl?.querySelector?.('#rm-help-body');
  const depthBtnsWrap = sheetEl?.querySelector?.('#rm-help-depth-pills');
  const closeBtn = sheetEl?.querySelector?.('#rm-help-close');

  function clearHighlight() {
    if (highlightedEl?.classList) {
      highlightedEl.classList.remove('rm-help-highlight');
    }
    highlightedEl = null;
  }

  function highlightControl(controlId) {
    clearHighlight();
    if (!controlId || typeof document === 'undefined') return null;
    const el = document.getElementById(controlId);
    if (!el) return null;
    el.classList?.add('rm-help-highlight');
    highlightedEl = el;
    if (typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch {
        // Ignore in headless mock DOMs
      }
    }
    return el;
  }

  function renderDepthPills() {
    if (!depthBtnsWrap) return;
    const cur = learningPrefs?.getState?.().depth || LEARNING_DEPTHS.BALANCED;
    depthBtnsWrap.innerHTML = Object.values(LEARNING_DEPTHS)
      .map((d) => {
        const meta = LEARNING_DEPTH_META[d];
        const on = d === cur;
        return `<button type="button" class="pill-btn ${on ? 'active' : ''}" data-help-depth="${d}" aria-pressed="${on ? 'true' : 'false'}" title="${escapeHtml(meta.tagline)}">${escapeHtml(meta.label)}</button>`;
      })
      .join('');
  }

  function renderHelpSheet() {
    if (!sheetEl || !activeHelp) return;
    const { idOrControl, resolved } = activeHelp;
    const tierMeta = ACCURACY_TIER_META[resolved.accuracyClass] || ACCURACY_TIER_META.EXACT_MODEL;

    renderDepthPills();
    if (titleEl) titleEl.textContent = resolved.title;
    if (subtitleEl) subtitleEl.textContent = resolved.shortDescription;
    if (badgeEl) {
      badgeEl.textContent = tierMeta.label;
      badgeEl.className = `badge-btn badge-${resolved.accuracyClass || 'EXACT_MODEL'}`;
    }

    if (ctxBannerEl) {
      const notes = [];
      if (resolved.activeModeLabel) notes.push(`Active View: ${resolved.activeModeLabel}`);
      if (resolved.disabledNote) notes.push(`Status: ${resolved.disabledNote}`);
      ctxBannerEl.style.display = notes.length ? '' : 'none';
      ctxBannerEl.textContent = notes.join(' · ');
    }

    if (!bodyEl) return;
    const usesHtml = (resolved.practicalUses || []).length
      ? `<ul>${resolved.practicalUses.map((u) => `<li>${escapeHtml(u)}</li>`).join('')}</ul>`
      : '<p class="muted-note">Used to configure or inspect the live experiment above.</p>';

    const stepsHtml = `<ol>${(resolved.steps || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`;
    const varsHtml = (resolved.variables || []).length
      ? `<ul class="rm-help-vars">${resolved.variables.map((v) => `<li class="mono">${escapeHtml(v)}</li>`).join('')}</ul>`
      : '';
    const limHtml = `<ul class="rm-help-lim">${(resolved.limitations || []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;
    const assumeHtml = (resolved.assumptions || []).length
      ? `<ul>${resolved.assumptions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`
      : '';

    const relBtns = (resolved.relatedHelpIds || [])
      .filter((rid) => Boolean(HELP_BY_ID[rid]))
      .map((rid) => `<button type="button" class="pill-btn" data-open-related="${escapeHtml(rid)}">${escapeHtml(HELP_BY_ID[rid].title.split(':')[0].slice(0, 34))}</button>`)
      .join('');

    const sciOpenAttr = resolved.showAdvancedDefault ? ' open' : '';
    const tutBtnHtml = resolved.tutorialId
      ? `<button type="button" class="btn btn-sm btn-primary" data-open-tut="${escapeHtml(resolved.tutorialId)}">Show me how (2D Tutorial)</button>`
      : '';
    const walkTarget = resolved.controlIds?.[0] || (CONTROL_TO_HELP_ID[idOrControl] ? idOrControl : null);
    const walkBtnHtml = walkTarget
      ? `<button type="button" class="btn btn-sm" data-start-walk="${escapeHtml(walkTarget)}">Walk me through it</button>`
      : '';
    const manBtnHtml = resolved.manualChapterId
      ? `<button type="button" class="btn btn-sm" data-open-man="${escapeHtml(resolved.manualChapterId)}">Open in Manual</button>`
      : '';

    bodyEl.innerHTML = `
      <section class="rm-help-sec">
        <h4>1. What This Does</h4>
        <p>${escapeHtml(resolved.purpose)}</p>
      </section>
      <section class="rm-help-sec">
        <h4>2. What It Helps You Explore</h4>
        ${usesHtml}
      </section>
      <section class="rm-help-sec">
        <h4>3. How To Use It</h4>
        ${stepsHtml}
      </section>
      <section class="rm-help-sec">
        <h4>4. What To Watch</h4>
        <p>${escapeHtml(resolved.observe)}</p>
      </section>
      <section class="rm-help-sec rm-help-why">
        <h4>5. Why This Happens (${escapeHtml(LEARNING_DEPTH_META[resolved.depth]?.label || 'Balanced')})</h4>
        <p>${escapeHtml(resolved.whyText)}</p>
      </section>
      <details class="rm-help-sec rm-help-sci"${sciOpenAttr}>
        <summary>6. Scientific &amp; Mathematical Details</summary>
        <p>${escapeHtml(resolved.scientificSummary)}</p>
        ${resolved.equation ? `<div class="mono rm-help-eq">${escapeHtml(resolved.equation)}</div>` : ''}
        ${varsHtml}
      </details>
      <section class="rm-help-sec">
        <h4>7. Assumptions &amp; Limitations (${escapeHtml(tierMeta.label)})</h4>
        ${assumeHtml}
        ${limHtml}
      </section>
      <section class="rm-help-sec rm-help-actions">
        <h4>8. Interactive Learning &amp; Related Topics</h4>
        <div class="pill-row">
          ${tutBtnHtml}
          ${walkBtnHtml}
          ${manBtnHtml}
        </div>
        ${relBtns ? `<div class="pill-row" style="margin-top:8px;">${relBtns}</div>` : ''}
      </section>
    `;

    // Bind dynamic action buttons directly so .click() works in both browsers and headless mock DOM
    for (const dBtn of depthBtnsWrap?.querySelectorAll?.('[data-help-depth]') || []) {
      dBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        learningPrefs?.setDepth?.(dBtn.getAttribute('data-help-depth'));
        if (activeHelp) openHelp(activeHelp.idOrControl);
      });
    }
    for (const relBtn of bodyEl.querySelectorAll?.('[data-open-related]') || []) {
      relBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openHelp(relBtn.getAttribute('data-open-related'));
      });
    }
    bodyEl.querySelector?.('[data-open-tut]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const tid = ev.currentTarget.getAttribute('data-open-tut');
      closeHelp();
      onOpenTutorial?.(tid);
    });
    bodyEl.querySelector?.('[data-open-man]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const cid = ev.currentTarget.getAttribute('data-open-man');
      closeHelp();
      onOpenManual?.(cid, activeHelp?.resolved?.manualTerm || activeHelp?.resolved?.title);
    });
    bodyEl.querySelector?.('[data-start-walk]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const r = activeHelp?.resolved;
      if (!r) return;
      const cid = ev.currentTarget.getAttribute('data-start-walk');
      const steps = (r.steps || []).map((txt, idx) => ({
        controlId: r.controlIds?.[idx] || cid,
        prompt: txt,
        expectedEffect: idx === r.steps.length - 1 ? r.observe : '',
      }));
      startWalkthrough({
        title: r.title,
        workspace: r.workspace,
        subtab: r.subtab,
        steps,
      });
    });
  }

  function openHelp(idOrControlId, liveOverride = null) {
    const key = String(idOrControlId || '').trim();
    const prelim = HELP_BY_ID[key] || HELP_BY_ID[CONTROL_TO_HELP_ID[key]];
    if (!prelim) return null;

    const liveCtx = {
      ...(typeof getLiveContextForWorkspace === 'function' ? getLiveContextForWorkspace(prelim.workspace, key) : {}),
      ...(liveOverride || {}),
    };
    const depth = learningPrefs?.getState?.().depth || LEARNING_DEPTHS.BALANCED;
    const resolved = resolveContextualHelp(key, liveCtx, depth);
    if (!resolved) return null;

    activeHelp = { idOrControl: key, resolved };
    renderHelpSheet();
    if (sheetEl && typeof sheetEl.showModal === 'function' && !sheetEl.open) {
      sheetEl.showModal();
    }
    return resolved;
  }

  function closeHelp() {
    if (sheetEl?.open && typeof sheetEl.close === 'function') sheetEl.close();
  }

  function renderWalkthrough() {
    if (!walkthroughBarEl) return;
    if (!activeWalkthrough || !activeWalkthrough.steps.length) {
      walkthroughBarEl.style.display = 'none';
      clearHighlight();
      return;
    }
    const step = activeWalkthrough.steps[activeWalkthrough.index];
    walkthroughBarEl.style.display = '';
    walkthroughBarEl.innerHTML = `
      <div class="rm-walk-head">
        <strong>${escapeHtml(activeWalkthrough.title)}</strong>
        <span class="mono muted-note">Step ${activeWalkthrough.index + 1}/${activeWalkthrough.steps.length}</span>
        <button type="button" class="btn btn-sm" data-walk-done>Done</button>
      </div>
      <div class="rm-walk-body">${escapeHtml(step.prompt)}</div>
      ${step.expectedEffect ? `<div class="rm-walk-expect"><strong>Look for:</strong> ${escapeHtml(step.expectedEffect)}</div>` : ''}
      <div class="rm-walk-actions">
        <button type="button" class="btn btn-sm" data-walk-prev ${activeWalkthrough.index <= 0 ? 'disabled' : ''}>Prev</button>
        <button type="button" class="btn btn-sm btn-primary" data-walk-next>${activeWalkthrough.index >= activeWalkthrough.steps.length - 1 ? 'Complete ✓' : 'Next Step →'}</button>
      </div>
    `;
    walkthroughBarEl.querySelector('[data-walk-done]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      stopWalkthrough();
    });
    walkthroughBarEl.querySelector('[data-walk-prev]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeWalkthrough && activeWalkthrough.index > 0) {
        activeWalkthrough.index -= 1;
        renderWalkthrough();
      }
    });
    walkthroughBarEl.querySelector('[data-walk-next]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!activeWalkthrough) return;
      if (activeWalkthrough.index < activeWalkthrough.steps.length - 1) {
        activeWalkthrough.index += 1;
        renderWalkthrough();
      } else {
        const doneCb = activeWalkthrough.onComplete;
        stopWalkthrough();
        doneCb?.();
        showToast?.('Guided walkthrough completed!');
      }
    });
    highlightControl(step.controlId);
  }

  function startWalkthrough({ title, workspace, subtab = null, steps = [], onComplete = null }) {
    if (!steps.length) return;
    if (workspace && typeof onNavigateWorkspace === 'function') {
      onNavigateWorkspace(workspace, { preserveState: true });
    }
    if (workspace && subtab && typeof onNavigateSubtab === 'function') {
      onNavigateSubtab(workspace, subtab);
    }
    activeWalkthrough = {
      title: title || 'Interactive Walkthrough',
      workspace,
      subtab,
      steps,
      index: 0,
      onComplete,
    };
    closeHelp();
    renderWalkthrough();
  }

  function stopWalkthrough() {
    activeWalkthrough = null;
    renderWalkthrough();
  }

  sheetEl?.addEventListener('click', (e) => {
    if (e.target === sheetEl) {
      closeHelp();
      return;
    }
    const dBtn = e.target?.closest?.('[data-help-depth]');
    if (dBtn) {
      learningPrefs?.setDepth?.(dBtn.getAttribute('data-help-depth'));
      if (activeHelp) openHelp(activeHelp.idOrControl);
      return;
    }
    const relBtn = e.target?.closest?.('[data-open-related]');
    if (relBtn) {
      openHelp(relBtn.getAttribute('data-open-related'));
      return;
    }
    const tutBtn = e.target?.closest?.('[data-open-tut]');
    if (tutBtn) {
      const tid = tutBtn.getAttribute('data-open-tut');
      closeHelp();
      onOpenTutorial?.(tid);
      return;
    }
    const manBtn = e.target?.closest?.('[data-open-man]');
    if (manBtn) {
      const cid = manBtn.getAttribute('data-open-man');
      closeHelp();
      onOpenManual?.(cid, activeHelp?.resolved?.manualTerm || activeHelp?.resolved?.title);
      return;
    }
    const walkBtn = e.target?.closest?.('[data-start-walk]');
    if (walkBtn && activeHelp) {
      const r = activeHelp.resolved;
      const cid = walkBtn.getAttribute('data-start-walk');
      const steps = (r.steps || []).map((txt, idx) => ({
        controlId: r.controlIds?.[idx] || cid,
        prompt: txt,
        expectedEffect: idx === r.steps.length - 1 ? r.observe : '',
      }));
      startWalkthrough({
        title: r.title,
        workspace: r.workspace,
        subtab: r.subtab,
        steps,
      });
    }
  });

  closeBtn?.addEventListener('click', () => closeHelp());

  walkthroughBarEl?.addEventListener('click', (e) => {
    if (!activeWalkthrough) return;
    if (e.target?.closest?.('[data-walk-done]')) {
      stopWalkthrough();
      return;
    }
    if (e.target?.closest?.('[data-walk-prev]') && activeWalkthrough.index > 0) {
      activeWalkthrough.index -= 1;
      renderWalkthrough();
      return;
    }
    if (e.target?.closest?.('[data-walk-next]')) {
      if (activeWalkthrough.index < activeWalkthrough.steps.length - 1) {
        activeWalkthrough.index += 1;
        renderWalkthrough();
      } else {
        const doneCb = activeWalkthrough.onComplete;
        stopWalkthrough();
        doneCb?.();
        showToast?.('Guided walkthrough completed!');
      }
    }
  });

  /**
   * Attaches non-interfering delegated `[data-help]` and `[data-explain]` listeners onto a workspace root.
   * Crucially calls preventDefault + stopPropagation so `?` buttons inside `<summary>` headers never collapse panels!
   */
  function attachWorkspaceRoot(rootEl, workspaceId) {
    if (!rootEl) return;
    rootEl.addEventListener('click', (e) => {
      const helpBtn = e.target?.closest?.('[data-help]');
      if (helpBtn) {
        e.preventDefault();
        e.stopPropagation();
        openHelp(helpBtn.getAttribute('data-help'));
        return;
      }
      const expBtn = e.target?.closest?.('[data-explain], [data-insight-explain]');
      if (expBtn && typeof onExplainKey === 'function') {
        e.preventDefault();
        e.stopPropagation();
        onExplainKey(workspaceId, expBtn.getAttribute('data-explain') || 'insight');
      }
    });
  }

  /**
   * Injects accessible `.rm-help-q` (?) and `.rm-explain-btn` triggers cleanly onto workspace
   * section headers, control groups, and result summaries without duplicating chrome or touching inputs.
   */
  function decorateWorkspaceControls(rootEl, workspaceId, { helpAnchors = [], explainAnchors = [] } = {}) {
    if (!rootEl) return;
    for (const item of helpAnchors) {
      const host = item.selector ? rootEl.querySelector(item.selector) : item.host;
      if (!host) continue;
      if (host.querySelector?.(`[data-help="${item.helpId}"]`)) continue;
      const btn = makeHelpButton(item.helpId, item.label || 'Open contextual help');
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openHelp(item.helpId);
      });
      host.appendChild(btn);
    }
    for (const exp of explainAnchors) {
      const host = exp.selector ? rootEl.querySelector(exp.selector) : exp.host;
      if (!host) continue;
      if (host.querySelector?.(`[data-explain="${exp.explainKey}"]`)) continue;
      const btn = makeExplainButton(exp.explainKey, exp.label || 'Explain Result');
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onExplainKey?.(workspaceId, exp.explainKey);
      });
      host.appendChild(btn);
    }
  }

  return {
    openHelp,
    closeHelp,
    startWalkthrough,
    stopWalkthrough,
    attachWorkspaceRoot,
    decorateWorkspaceControls,
    getActiveHelp: () => activeHelp?.resolved || null,
    isWalkthroughActive: () => Boolean(activeWalkthrough),
  };
}
