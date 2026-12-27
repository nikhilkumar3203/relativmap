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

export function makeHelpButton(helpIdOrControlId, label = 'Contextual help', extraClass = '', scope = 'group') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `rm-help-q ${extraClass}`.trim();
  btn.setAttribute('data-help', String(helpIdOrControlId));
  btn.setAttribute('data-help-scope', String(scope));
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

const WORKSPACE_PANEL_IDS = Object.freeze({
  atlas: 'panel-atlas',
  velocity: 'panel-velocity',
  gravity: 'panel-gravity',
  transit: 'panel-transit',
  cosmos: 'panel-cosmos',
  observatory: 'panel-obs',
  timeflow: 'panel-timeflow',
  verify: 'panel-verify',
});

/**
 * Builds explicit walkthrough steps from a Help entry's `stepTargets` specification.
 * NEVER infers targets from `entry.controlIds[idx]`, DOM order, or array position.
 */
export function buildWalkthroughStepsFromEntry(entry) {
  if (!entry || !Array.isArray(entry.steps) || !Array.isArray(entry.stepTargets)) return [];
  if (entry.stepTargets.length !== entry.steps.length) return [];
  return entry.steps.map((txt, idx) => {
    const spec = entry.stepTargets[idx] || {};
    const hasExplicit = Object.prototype.hasOwnProperty.call(spec, 'targetControlId');
    return {
      id: spec.id || `${entry.id}-step-${idx + 1}`,
      targetControlId: hasExplicit ? spec.targetControlId : undefined,
      subtab: spec.subtab || null,
      workspace: spec.workspace || entry.workspace || null,
      openDetailsId: spec.openDetailsId || null,
      fallbackMessage: spec.fallbackMessage || '',
      prompt: txt,
      expectedEffect: idx === entry.steps.length - 1 ? entry.observe : '',
    };
  });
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
  onTargetValidationIssue,
  showToast,
}) {
  let activeHelp = null;
  let activeWalkthrough = null; // { title, workspace, subtab, steps: [{ id, targetControlId, prompt, expectedEffect }], index }
  let highlightedEl = null;
  let lastHighlightStatus = { status: 'idle', targetControlId: null, warning: '' };
  const attachedRoots = new WeakSet();
  const rootCleanups = [];
  const staticCleanups = [];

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
    lastHighlightStatus = { status: 'idle', targetControlId: null, warning: '' };
  }

  function revealAncestorDetails(el) {
    let p = el?.parentElement || null;
    while (p) {
      if (String(p.tagName || '').toUpperCase() === 'DETAILS') {
        p.open = true;
      }
      p = p.parentElement || null;
    }
  }

  function highlightControl(targetControlId, stepMeta = {}) {
    clearHighlight();
    if (targetControlId === null) {
      lastHighlightStatus = { status: 'no-target', targetControlId: null, warning: '' };
      return lastHighlightStatus;
    }
    if (typeof targetControlId !== 'string' || !targetControlId.trim()) {
      const warning = 'This step has no declared target control. Follow the written instruction above.';
      lastHighlightStatus = { status: 'missing-declaration', targetControlId: null, warning };
      onTargetValidationIssue?.({ ...lastHighlightStatus, stepId: stepMeta?.id || null, workspace: stepMeta?.workspace || null });
      return lastHighlightStatus;
    }
    if (typeof document === 'undefined') {
      lastHighlightStatus = { status: 'no-dom', targetControlId, warning: '' };
      return lastHighlightStatus;
    }

    const expectedWs = stepMeta?.workspace || activeWalkthrough?.workspace || null;
    const expectedPanelId = expectedWs ? WORKSPACE_PANEL_IDS[expectedWs] || null : null;
    const expectedPanel = expectedPanelId ? document.getElementById(expectedPanelId) : null;

    if (stepMeta?.openDetailsId) {
      const det = document.getElementById(stepMeta.openDetailsId);
      if (det && String(det.tagName || '').toUpperCase() === 'DETAILS') det.open = true;
    }

    let el = expectedPanel ? expectedPanel.querySelector?.(`#${targetControlId}`) || null : document.getElementById(targetControlId);
    if (!el && expectedPanel) {
      const elsewhere = document.getElementById(targetControlId);
      if (elsewhere) {
        const warning = stepMeta?.fallbackMessage || `Target "${targetControlId}" belongs to a different workspace and was not highlighted.`;
        lastHighlightStatus = { status: 'wrong-workspace', targetControlId, expectedWorkspace: expectedWs, warning };
        onTargetValidationIssue?.({ ...lastHighlightStatus, stepId: stepMeta?.id || null });
        return lastHighlightStatus;
      }
      const warning = stepMeta?.fallbackMessage || `Control "${targetControlId}" is not currently visible in this view. Follow the instruction above or switch to the needed mode/subtab.`;
      lastHighlightStatus = { status: 'missing-dom', targetControlId, expectedWorkspace: expectedWs, warning };
      onTargetValidationIssue?.({ ...lastHighlightStatus, stepId: stepMeta?.id || null });
      return lastHighlightStatus;
    }
    if (!el) {
      const warning = stepMeta?.fallbackMessage || `Control "${targetControlId}" is unavailable right now. Follow the written instruction above.`;
      lastHighlightStatus = { status: 'missing-dom', targetControlId, expectedWorkspace: expectedWs, warning };
      onTargetValidationIssue?.({ ...lastHighlightStatus, stepId: stepMeta?.id || null });
      return lastHighlightStatus;
    }

    revealAncestorDetails(el);
    el.classList?.add('rm-help-highlight');
    highlightedEl = el;
    if (typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch {
        // Ignore in headless mock DOMs
      }
    }
    lastHighlightStatus = { status: 'highlighted', targetControlId, expectedWorkspace: expectedWs, warning: '' };
    return lastHighlightStatus;
  }

  function renderDepthPills() {
    if (!depthBtnsWrap) return;
    const cur = learningPrefs?.getState?.().depth || LEARNING_DEPTHS.BALANCED;
    depthBtnsWrap.innerHTML = Object.values(LEARNING_DEPTHS)
      .map((d) => {
        const meta = LEARNING_DEPTH_META[d];
        const on = d === cur;
        return `<button type="button" class="pill-btn ${on ? 'active' : ''}" data-help-depth="${d}" aria-pressed="${on ? 'true' : 'false'}" title="${escapeHtml(meta.summary || meta.label)}">${escapeHtml(meta.label)}</button>`;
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
    const visualNoteHtml = resolved.visualNote
      ? `<div class="rm-help-visual-note" role="note">${escapeHtml(resolved.visualNote)}</div>`
      : '';
    const depthBannerHtml = `
      <div class="rm-help-depth-banner" data-help-depth-mode="${escapeHtml(resolved.depth)}">
        <strong>${escapeHtml(resolved.depthModeLabel || LEARNING_DEPTH_META[resolved.depth]?.label || 'Balanced')}</strong>
        <span>${escapeHtml(resolved.learningFocus || '')}</span>
      </div>
    `;
    const termsHtml = (resolved.keyTerms || []).length
      ? `<dl class="rm-help-terms">${resolved.keyTerms
          .map(
            (g) => `
              <div class="rm-help-term-row">
                <dt>${escapeHtml(g.term)}</dt>
                <dd>${escapeHtml(resolved.depth === LEARNING_DEPTHS.ADVANCED ? g.technical : g.plain)}</dd>
              </div>
            `,
          )
          .join('')}</dl>`
      : '';

    const relBtns = (resolved.relatedHelpIds || [])
      .filter((rid) => Boolean(HELP_BY_ID[rid]))
      .map((rid) => `<button type="button" class="pill-btn" data-open-related="${escapeHtml(rid)}">${escapeHtml(HELP_BY_ID[rid].title.split(':')[0].slice(0, 34))}</button>`)
      .join('');

    const tutBtnHtml = resolved.tutorialId
      ? `<button type="button" class="btn btn-sm btn-primary" data-open-tut="${escapeHtml(resolved.tutorialId)}">Show me how (2D Tutorial)</button>`
      : '';
    const canWalk = Array.isArray(resolved.stepTargets) && resolved.stepTargets.length === (resolved.steps || []).length && resolved.stepTargets.length > 0;
    const walkBtnHtml = canWalk
      ? `<button type="button" class="btn btn-sm" data-start-walk="${escapeHtml(resolved.id)}">Walk me through it</button>`
      : '';
    const manBtnHtml = resolved.manualChapterId
      ? `<button type="button" class="btn btn-sm" data-open-man="${escapeHtml(resolved.manualChapterId)}">Open in Manual</button>`
      : '';

    const actionsSecHtml = `
      <section class="rm-help-sec rm-help-actions">
        <h4>Interactive Learning &amp; Related Topics</h4>
        <div class="pill-row">
          ${tutBtnHtml}
          ${walkBtnHtml}
          ${manBtnHtml}
        </div>
        ${relBtns ? `<div class="pill-row" style="margin-top:8px;">${relBtns}</div>` : ''}
      </section>
    `;

    const eqBlockHtml = resolved.equation
      ? `<div class="mono rm-help-eq">${escapeHtml(resolved.equation)}</div>${varsHtml}`
      : varsHtml;

    if (resolved.depth === LEARNING_DEPTHS.BEGINNER) {
      bodyEl.innerHTML = `
        ${depthBannerHtml}
        ${visualNoteHtml}
        <section class="rm-help-sec" data-sec="purpose">
          <h4>1. What Does It Do?</h4>
          <p>${escapeHtml(resolved.purpose)}</p>
        </section>
        <section class="rm-help-sec" data-sec="steps">
          <h4>2. How Do I Use It?</h4>
          ${stepsHtml}
        </section>
        <section class="rm-help-sec" data-sec="observe">
          <h4>3. What Should I Observe?</h4>
          <p>${escapeHtml(resolved.observe)}</p>
        </section>
        <section class="rm-help-sec rm-help-why" data-sec="why">
          <h4>4. Science Behind It (Plain Language)</h4>
          <p>${escapeHtml(resolved.whyText)}</p>
        </section>
        ${termsHtml ? `<section class="rm-help-sec" data-sec="terms"><h4>5. Key Terms Explained Simply</h4>${termsHtml}</section>` : ''}
        <section class="rm-help-sec" data-sec="limits">
          <h4>${termsHtml ? '6' : '5'}. ${escapeHtml(resolved.limitationsHeader || 'Good to Know & Limits')}</h4>
          ${limHtml}
        </section>
        <details class="rm-help-sec rm-help-sci" data-sec="math-optional">
          <summary>Optional: Want to see the math &amp; model details?</summary>
          <p>${escapeHtml(resolved.scientificSummary)}</p>
          ${eqBlockHtml}
          ${assumeHtml ? `<h5 class="rm-help-subh">Model Assumptions</h5>${assumeHtml}` : ''}
          <h5 class="rm-help-subh">What Else You Can Explore</h5>
          ${usesHtml}
        </details>
        ${actionsSecHtml}
      `;
    } else if (resolved.depth === LEARNING_DEPTHS.ADVANCED) {
      bodyEl.innerHTML = `
        ${depthBannerHtml}
        ${visualNoteHtml}
        <section class="rm-help-sec rm-help-sci" data-sec="technical">
          <h4>1. Technical Formulation &amp; Governing Model</h4>
          <p>${escapeHtml(resolved.scientificSummary)}</p>
          ${resolved.technicalNotes ? `<p class="mono muted-note" style="font-size:11px;margin:4px 0;">${escapeHtml(resolved.technicalNotes)}</p>` : ''}
          ${eqBlockHtml}
        </section>
        <section class="rm-help-sec" data-sec="limits">
          <h4>2. ${escapeHtml(resolved.limitationsHeader || 'Regime Limits & What This Model Does NOT Represent')} (${escapeHtml(tierMeta.label)})</h4>
          ${assumeHtml}
          ${limHtml}
        </section>
        <section class="rm-help-sec" data-sec="steps">
          <h4>3. Operational Controls &amp; Expected Signatures</h4>
          ${stepsHtml}
          <p style="margin-top:6px;"><strong>Observe:</strong> ${escapeHtml(resolved.observe)}</p>
          <h5 class="rm-help-subh">Applications</h5>
          ${usesHtml}
        </section>
        <section class="rm-help-sec rm-help-why" data-sec="why">
          <h4>4. Physical Interpretation</h4>
          <p>${escapeHtml(resolved.whyText)}</p>
        </section>
        ${termsHtml ? `<details class="rm-help-sec rm-help-sci" data-sec="terms" open><summary>5. Technical Glossary &amp; Definitions</summary>${termsHtml}</details>` : ''}
        ${actionsSecHtml}
      `;
    } else {
      bodyEl.innerHTML = `
        ${depthBannerHtml}
        ${visualNoteHtml}
        <section class="rm-help-sec" data-sec="purpose">
          <h4>1. What Does It Do?</h4>
          <p>${escapeHtml(resolved.purpose)}</p>
        </section>
        <section class="rm-help-sec" data-sec="uses">
          <h4>2. What Changes When I Use It</h4>
          ${usesHtml}
        </section>
        <section class="rm-help-sec" data-sec="steps">
          <h4>3. How Do I Use It?</h4>
          ${stepsHtml}
        </section>
        <section class="rm-help-sec" data-sec="observe">
          <h4>4. What Should I Observe?</h4>
          <p>${escapeHtml(resolved.observe)}</p>
        </section>
        <section class="rm-help-sec rm-help-why" data-sec="why">
          <h4>5. Science Behind It (Balanced)</h4>
          <p>${escapeHtml(resolved.whyText)}</p>
          ${eqBlockHtml}
        </section>
        <section class="rm-help-sec" data-sec="limits">
          <h4>6. ${escapeHtml(resolved.limitationsHeader || 'Assumptions & Limitations')} (${escapeHtml(tierMeta.label)})</h4>
          ${assumeHtml}
          ${limHtml}
        </section>
        <details class="rm-help-sec rm-help-sci" data-sec="details">
          <summary>7. Deeper Technical Notes &amp; Key Terms</summary>
          <p>${escapeHtml(resolved.scientificSummary)}</p>
          ${termsHtml}
        </details>
        ${actionsSecHtml}
      `;
    }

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
      const steps = buildWalkthroughStepsFromEntry(r);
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
    const stepWs = step.workspace || activeWalkthrough.workspace;
    if (stepWs && step.subtab && typeof onNavigateSubtab === 'function') {
      onNavigateSubtab(stepWs, step.subtab);
    }
    const hasExplicitTarget = Object.prototype.hasOwnProperty.call(step, 'targetControlId');
    const hlRes = highlightControl(hasExplicitTarget ? step.targetControlId : undefined, {
      id: step.id,
      workspace: stepWs,
      openDetailsId: step.openDetailsId,
      fallbackMessage: step.fallbackMessage,
    });
    walkthroughBarEl.style.display = '';
    walkthroughBarEl.innerHTML = `
      <div class="rm-walk-head">
        <strong>${escapeHtml(activeWalkthrough.title)}</strong>
        <span class="mono muted-note">Step ${activeWalkthrough.index + 1}/${activeWalkthrough.steps.length}</span>
        <button type="button" class="btn btn-sm" data-walk-done>Done</button>
      </div>
      <div class="rm-walk-body">${escapeHtml(step.prompt)}</div>
      ${hlRes.warning ? `<div class="rm-walk-warn" role="status">${escapeHtml(hlRes.warning)}</div>` : ''}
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

  const onSheetClick = (e) => {
    if (e.target === sheetEl) {
      closeHelp();
    }
  };
  const onCloseClick = () => closeHelp();
  if (sheetEl) {
    sheetEl.addEventListener('click', onSheetClick);
    staticCleanups.push(() => sheetEl.removeEventListener?.('click', onSheetClick));
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', onCloseClick);
    staticCleanups.push(() => closeBtn.removeEventListener?.('click', onCloseClick));
  }

  /**
   * Attaches non-interfering delegated `[data-help]` and `[data-explain]` listeners onto a workspace root.
   * Guarded by WeakSet so repeated initialization never stacks duplicate listeners.
   */
  function attachWorkspaceRoot(rootEl, workspaceId) {
    if (!rootEl || attachedRoots.has(rootEl)) return;
    attachedRoots.add(rootEl);
    const onRootClick = (e) => {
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
    };
    rootEl.addEventListener('click', onRootClick);
    rootCleanups.push(() => {
      rootEl.removeEventListener?.('click', onRootClick);
      attachedRoots.delete(rootEl);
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

  function onWorkspaceActivated(workspaceId) {
    // Never leave another workspace's open Help Sheet hovering over the new workspace
    if (sheetEl?.open && activeHelp?.resolved?.workspace && activeHelp.resolved.workspace !== workspaceId) {
      closeHelp();
    }
    if (activeWalkthrough && activeWalkthrough.workspace) {
      if (workspaceId !== activeWalkthrough.workspace) {
        clearHighlight();
        if (walkthroughBarEl) walkthroughBarEl.style.display = 'none';
      } else {
        // Recover walkthrough bar and exact step target highlight cleanly upon returning
        renderWalkthrough();
      }
    } else if (highlightedEl) {
      clearHighlight();
    }
  }

  function dispose() {
    clearHighlight();
    activeWalkthrough = null;
    if (walkthroughBarEl) walkthroughBarEl.style.display = 'none';
    while (staticCleanups.length) {
      try { staticCleanups.pop()(); } catch { /* ignore teardown errors */ }
    }
    while (rootCleanups.length) {
      try { rootCleanups.pop()(); } catch { /* ignore teardown errors */ }
    }
  }

  return {
    openHelp,
    closeHelp,
    startWalkthrough,
    stopWalkthrough,
    clearHighlight,
    onWorkspaceActivated,
    attachWorkspaceRoot,
    decorateWorkspaceControls,
    dispose,
    getActiveHelp: () => activeHelp?.resolved || null,
    getActiveWalkthroughWorkspace: () => activeWalkthrough?.workspace || null,
    getLastHighlightStatus: () => ({ ...lastHighlightStatus }),
    isWalkthroughActive: () => Boolean(activeWalkthrough),
  };
}
