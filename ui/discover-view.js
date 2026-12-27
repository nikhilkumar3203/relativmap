/**
 * RelativMap v9.1.0 — First-Run Onboarding Welcome Flow & Discovery / Action Finder Centre.
 * Manages #rm-welcome-dialog and #rm-discover-dialog safely offline, honoring saved
 * learning preferences without forcing linear progression or blocking users who want free exploration.
 */

import {
  WORKSPACE_OVERVIEW_CARDS,
  DISCOVERY_CATEGORIES,
  DISCOVERY_EXPERIMENTS,
} from '../core/learning/discovery-catalog.js';
import { searchLearningIndex } from '../core/learning/help-registry.js';
import { SCIENTIFIC_GLOSSARY, GLOSSARY_BY_ID } from '../core/learning/help-catalog.js';
import { LEARNING_DEPTHS, LEARNING_DEPTH_META } from '../core/learning/learning-preferences.js';
import { ACCURACY_TIER_META } from '../core/accuracy.js';
import { escapeHtml } from './badges.js';

export function mountDiscoverAndWelcome({
  welcomeDialogEl,
  discoverDialogEl,
  discoverOpenBtn,
  learningPrefs,
  manualChapters,
  tutorialController,
  helpUI,
  onLaunchExperiment,
  onNavigateWorkspace,
  onOpenManual,
  showToast,
}) {
  let activeCategory = 'All';
  let activeDifficulty = 'All';
  let activeWorkspaceFilter = 'all';
  let searchQuery = '';

  const welcomeDepthRow = welcomeDialogEl?.querySelector?.('#rm-welcome-depth-pills');
  const welcomeWorkspacesGrid = welcomeDialogEl?.querySelector?.('#rm-welcome-ws-grid');
  const welcomeStartGpsBtn = welcomeDialogEl?.querySelector?.('#rm-welcome-start-gps');
  const welcomeSkipBtn = welcomeDialogEl?.querySelector?.('#rm-welcome-skip');
  const welcomeCloseBtn = welcomeDialogEl?.querySelector?.('#rm-welcome-close');

  const discoverCloseBtn = discoverDialogEl?.querySelector?.('#rm-disc-close');
  const discoverSearchInput = discoverDialogEl?.querySelector?.('#rm-disc-search');
  const discoverSearchClear = discoverDialogEl?.querySelector?.('#rm-disc-search-clear');
  const discoverWsSelect = discoverDialogEl?.querySelector?.('#rm-disc-ws-filter');
  const discoverDepthRow = discoverDialogEl?.querySelector?.('#rm-disc-depth-pills');
  const discoverCatRow = discoverDialogEl?.querySelector?.('#rm-disc-cat-pills');
  const discoverDiffRow = discoverDialogEl?.querySelector?.('#rm-disc-diff-pills');
  const discoverResultsEl = discoverDialogEl?.querySelector?.('#rm-disc-results');
  const discoverStatsEl = discoverDialogEl?.querySelector?.('#rm-disc-stats');
  const discoverReplayBtn = discoverDialogEl?.querySelector?.('#rm-disc-replay-welcome');
  const discoverUndoBtn = discoverDialogEl?.querySelector?.('#rm-disc-undo-btn');

  function renderDepthRow(targetEl, attrName) {
    if (!targetEl) return;
    const cur = learningPrefs?.getState?.().depth || LEARNING_DEPTHS.BALANCED;
    targetEl.innerHTML = Object.values(LEARNING_DEPTHS)
      .map((d) => {
        const meta = LEARNING_DEPTH_META[d];
        const on = d === cur;
        return `<button type="button" class="pill-btn ${on ? 'active' : ''}" ${attrName}="${d}" aria-pressed="${on ? 'true' : 'false'}">${escapeHtml(meta.label)}</button>`;
      })
      .join('');
  }

  function renderWelcome() {
    if (!welcomeDialogEl) return;
    renderDepthRow(welcomeDepthRow, 'data-w-depth');
    if (welcomeWorkspacesGrid) {
      welcomeWorkspacesGrid.innerHTML = WORKSPACE_OVERVIEW_CARDS.map(
        (w) => `
          <button type="button" class="rm-ws-tile" data-w-nav="${escapeHtml(w.id)}">
            <strong>${escapeHtml(w.title)}</strong>
            <span>${escapeHtml(w.tagline)}</span>
          </button>
        `,
      ).join('');
      for (const tile of welcomeWorkspacesGrid.querySelectorAll?.('[data-w-nav]') || []) {
        tile.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const ws = tile.getAttribute('data-w-nav');
          closeWelcome(true);
          onNavigateWorkspace?.(ws);
        });
      }
    }
    for (const dBtn of welcomeDepthRow?.querySelectorAll?.('[data-w-depth]') || []) {
      dBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        learningPrefs?.setDepth?.(dBtn.getAttribute('data-w-depth'));
        renderWelcome();
      });
    }
  }

  function renderDiscover() {
    if (!discoverDialogEl) return;
    const state = learningPrefs?.getState?.() || { completedExperiments: [], completedTutorials: [], depth: LEARNING_DEPTHS.BALANCED };
    renderDepthRow(discoverDepthRow, 'data-d-depth');

    if (discoverStatsEl) {
      discoverStatsEl.textContent = `Completed: ${state.completedExperiments.length}/${DISCOVERY_EXPERIMENTS.length} experiments · ${state.completedTutorials.length} tutorials · ${SCIENTIFIC_GLOSSARY.length} concepts · Depth: ${LEARNING_DEPTH_META[state.depth]?.label || 'Balanced'}`;
    }
    if (discoverUndoBtn) {
      discoverUndoBtn.style.display = tutorialController?.hasUndoSnapshot?.() ? '' : 'none';
    }

    if (discoverCatRow) {
      const cats = ['All', ...DISCOVERY_CATEGORIES];
      discoverCatRow.innerHTML = cats
        .map(
          (cat) =>
            `<button type="button" class="pill-btn ${activeCategory === cat ? 'active' : ''}" data-d-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`,
        )
        .join('');
    }

    if (discoverDiffRow) {
      discoverDiffRow.innerHTML = ['All', 'Beginner', 'Intermediate', 'Advanced']
        .map(
          (df) =>
            `<button type="button" class="pill-btn ${activeDifficulty === df ? 'active' : ''}" data-d-diff="${escapeHtml(df)}">${escapeHtml(df)}</button>`,
        )
        .join('');
    }

    if (!discoverResultsEl) return;

    // 1. Live unified offline Search results when searchQuery is non-empty
    if (searchQuery.trim().length > 0) {
      const hits = searchLearningIndex(searchQuery, {
        workspaceFilter: activeWorkspaceFilter,
        manualChapters,
      });
      if (!hits.length) {
        discoverResultsEl.innerHTML = `<div class="callout">No matching experiments, controls, equations, or manual chapters for "${escapeHtml(searchQuery)}". Try searching <em>GPS</em>, <em>Terrell</em>, <em>redshift</em>, <em>Flamm</em>, or <em>moons</em>.</div>`;
        return;
      }
      discoverResultsEl.innerHTML = `
        <div class="rm-disc-section-title">Unified Offline Search (${hits.length} results)</div>
        <div class="rm-disc-search-list">
          ${hits
            .map(
              (h) => `
                <article class="rm-disc-card rm-search-hit">
                  <div class="rm-disc-card-top">
                    <span class="badge-btn">${escapeHtml(h.badge)}</span>
                    <span class="mono muted-note">${escapeHtml(String(h.workspace).toUpperCase())}</span>
                  </div>
                  <strong>${escapeHtml(h.title)}</strong>
                  <p>${escapeHtml(h.subtitle)}</p>
                  <div class="pill-row">
                    <button type="button" class="btn btn-sm btn-primary" data-search-act='${escapeHtml(JSON.stringify(h.action))}'>Open →</button>
                    ${h.action?.tutorialId && h.kind === 'glossary' ? `<button type="button" class="btn btn-sm" data-exp-tut="${escapeHtml(h.action.tutorialId)}">2D Tutorial</button>` : ''}
                  </div>
                </article>
              `,
            )
            .join('')}
        </div>
      `;
      bindDynamicDiscoverHandlers();
      return;
    }

    // 2. Filtered Experiments + Workspace Overview Directory
    const exps = DISCOVERY_EXPERIMENTS.filter((exp) => {
      if (activeWorkspaceFilter !== 'all' && exp.workspace !== activeWorkspaceFilter) return false;
      if (activeCategory !== 'All' && exp.category !== activeCategory && !(exp.categories || []).includes(activeCategory)) return false;
      if (activeDifficulty !== 'All' && exp.difficulty !== activeDifficulty) return false;
      return true;
    });

    const expHtml = exps.length
      ? exps
          .map((exp) => {
            const done = state.completedExperiments.includes(exp.id);
            const tierMeta = ACCURACY_TIER_META[exp.accuracyClass] || ACCURACY_TIER_META.EXACT_MODEL;
            return `
              <article class="rm-disc-card ${done ? 'completed' : ''}">
                <div class="rm-disc-card-top">
                  <span class="badge-btn badge-${escapeHtml(exp.accuracyClass)}">${escapeHtml(tierMeta.label)}</span>
                  <span class="pill-btn active" style="pointer-events:none;font-size:10px;padding:2px 7px;">${escapeHtml(exp.difficulty)}</span>
                  <span class="mono muted-note">${escapeHtml(exp.workspace.toUpperCase())}${done ? ' ✓ Done' : ''}</span>
                </div>
                <strong>${escapeHtml(exp.title)}</strong>
                <p class="rm-disc-q">${escapeHtml(exp.question)}</p>
                <p class="muted-note" style="font-size:12px;">${escapeHtml(exp.whatYouWillDiscover)}</p>
                <div class="pill-row">
                  <button type="button" class="btn btn-sm btn-primary" data-start-exp="${escapeHtml(exp.id)}">Start Experiment →</button>
                  ${exp.tutorialId ? `<button type="button" class="btn btn-sm" data-exp-tut="${escapeHtml(exp.tutorialId)}">2D Tutorial</button>` : ''}
                  ${exp.relatedHelpId ? `<button type="button" class="btn btn-sm" data-exp-help="${escapeHtml(exp.relatedHelpId)}">? Guide</button>` : ''}
                </div>
              </article>
            `;
          })
          .join('')
      : `<div class="callout">No experiments match Category "${escapeHtml(activeCategory)}" + Difficulty "${escapeHtml(activeDifficulty)}".</div>`;

    const wsCardsHtml = WORKSPACE_OVERVIEW_CARDS.map(
      (w) => `
        <article class="rm-disc-card rm-disc-ws">
          <div class="rm-disc-card-top">
            <span class="mono" style="color:var(--color-exact);">${escapeHtml(w.title.toUpperCase())}</span>
          </div>
          <strong>${escapeHtml(w.tagline)}</strong>
          <p class="muted-note" style="font-size:12px;">${escapeHtml(w.description)}</p>
          <div class="pill-row">
            <button type="button" class="btn btn-sm btn-primary" data-d-nav="${escapeHtml(w.id)}">Explore Workspace</button>
            <button type="button" class="btn btn-sm" data-d-help="${escapeHtml(w.helpId)}">? Intro</button>
          </div>
        </article>
      `,
    ).join('');

    const concepts = SCIENTIFIC_GLOSSARY.filter(
      (g) => activeWorkspaceFilter === 'all' || g.workspace === activeWorkspaceFilter,
    );
    const conceptsHtml = concepts.length
      ? concepts
          .map((g) => {
            const tierMeta = ACCURACY_TIER_META[g.accuracyClass] || ACCURACY_TIER_META.EXACT_MODEL;
            const copy = state.depth === LEARNING_DEPTHS.ADVANCED ? g.technical : g.plain;
            const relChips = (g.relatedTerms || [])
              .filter((rid) => Boolean(GLOSSARY_BY_ID[rid]))
              .slice(0, 3)
              .map(
                (rid) =>
                  `<button type="button" class="pill-btn rm-disc-term-rel" data-d-concept-q="${escapeHtml(GLOSSARY_BY_ID[rid].term.split('(')[0].trim())}">${escapeHtml(GLOSSARY_BY_ID[rid].term.split('(')[0].trim())}</button>`,
              )
              .join('');
            return `
              <article class="rm-disc-card rm-disc-concept-card">
                <div class="rm-disc-card-top">
                  <span class="badge-btn badge-${escapeHtml(g.accuracyClass)}">${escapeHtml(tierMeta.label)}</span>
                  <span class="mono muted-note">${escapeHtml(g.workspace.toUpperCase())}</span>
                </div>
                <strong>${escapeHtml(g.term)}</strong>
                <p class="muted-note" style="font-size:12px;">${escapeHtml(copy)}</p>
                <div class="pill-row">
                  <button type="button" class="btn btn-sm" data-exp-help="${escapeHtml(g.helpId)}">? Guide</button>
                  ${g.tutorialId ? `<button type="button" class="btn btn-sm" data-exp-tut="${escapeHtml(g.tutorialId)}">2D Tutorial</button>` : ''}
                </div>
                ${relChips ? `<div class="pill-row" style="margin-top:4px;">${relChips}</div>` : ''}
              </article>
            `;
          })
          .join('')
      : '<div class="callout">No glossary concepts match this workspace filter.</div>';

    discoverResultsEl.innerHTML = `
      <div class="rm-disc-section-title">Guided Experiments (${exps.length})</div>
      <div class="rm-disc-grid">${expHtml}</div>
      <div class="rm-disc-section-title" style="margin-top:14px;">Key Concepts &amp; Offline Glossary (${concepts.length})</div>
      <div class="rm-disc-grid">${conceptsHtml}</div>
      <div class="rm-disc-section-title" style="margin-top:14px;">All 8 Scientific Workspaces</div>
      <div class="rm-disc-grid">${wsCardsHtml}</div>
    `;
    bindDynamicDiscoverHandlers();
  }

  function bindDynamicDiscoverHandlers() {
    for (const btn of discoverDepthRow?.querySelectorAll?.('[data-d-depth]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        learningPrefs?.setDepth?.(btn.getAttribute('data-d-depth'));
        renderDiscover();
      });
    }
    for (const btn of discoverCatRow?.querySelectorAll?.('[data-d-cat]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        activeCategory = btn.getAttribute('data-d-cat') || 'All';
        learningPrefs?.setLastDiscoverCategory?.(activeCategory);
        renderDiscover();
      });
    }
    for (const btn of discoverDiffRow?.querySelectorAll?.('[data-d-diff]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        activeDifficulty = btn.getAttribute('data-d-diff') || 'All';
        renderDiscover();
      });
    }
    for (const btn of discoverResultsEl?.querySelectorAll?.('[data-start-exp]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        startExperimentById(btn.getAttribute('data-start-exp'));
      });
    }
    for (const btn of discoverResultsEl?.querySelectorAll?.('[data-exp-tut]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeDiscover();
        tutorialController?.openTutorial?.(btn.getAttribute('data-exp-tut'));
      });
    }
    for (const btn of discoverResultsEl?.querySelectorAll?.('[data-exp-help],[data-d-help]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeDiscover();
        helpUI?.openHelp?.(btn.getAttribute('data-exp-help') || btn.getAttribute('data-d-help'));
      });
    }
    for (const btn of discoverResultsEl?.querySelectorAll?.('[data-d-nav]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeDiscover();
        onNavigateWorkspace?.(btn.getAttribute('data-d-nav'));
      });
    }
    for (const btn of discoverResultsEl?.querySelectorAll?.('[data-d-concept-q]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        searchQuery = btn.getAttribute('data-d-concept-q') || '';
        if (discoverSearchInput) discoverSearchInput.value = searchQuery;
        renderDiscover();
      });
    }
    for (const btn of discoverResultsEl?.querySelectorAll?.('[data-search-act]') || []) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        try {
          const act = JSON.parse(btn.getAttribute('data-search-act'));
          if (act.type === 'experiment') startExperimentById(act.experimentId);
          else if (act.type === 'tutorial') {
            closeDiscover();
            tutorialController?.openTutorial?.(act.tutorialId);
          } else if (act.type === 'help' || act.type === 'glossary') {
            closeDiscover();
            if (act.workspace) onNavigateWorkspace?.(act.workspace, { preserveState: true });
            helpUI?.openHelp?.(act.helpId || act.controlId);
          } else if (act.type === 'manual') {
            closeDiscover();
            onOpenManual?.(act.chapterId, act.term);
          } else if (act.type === 'navigate') {
            closeDiscover();
            onNavigateWorkspace?.(act.workspace);
          }
        } catch {
          showToast?.('Could not trigger selected search action.');
        }
      });
    }
  }

  function startExperimentById(expId) {
    const exp = DISCOVERY_EXPERIMENTS.find((e) => e.id === expId);
    if (!exp) return false;
    closeDiscover();
    closeWelcome(true);
    onLaunchExperiment?.(exp);
    if (exp.guidedSteps?.length) {
      helpUI?.startWalkthrough?.({
        title: exp.title,
        workspace: exp.workspace,
        subtab: exp.subtab,
        steps: exp.guidedSteps,
        onComplete: () => learningPrefs?.markExperimentCompleted?.(exp.id),
      });
    } else {
      learningPrefs?.markExperimentCompleted?.(exp.id);
    }
    return true;
  }

  function openWelcome() {
    if (!welcomeDialogEl) return;
    renderWelcome();
    if (typeof welcomeDialogEl.showModal === 'function' && !welcomeDialogEl.open) {
      welcomeDialogEl.showModal();
    }
  }

  function closeWelcome(markCompleted = true) {
    if (markCompleted) learningPrefs?.markOnboarding?.({ completed: true, skipped: false });
    if (welcomeDialogEl?.open && typeof welcomeDialogEl.close === 'function') welcomeDialogEl.close();
  }

  function openDiscover(opts = {}) {
    if (!discoverDialogEl) return;
    if (typeof opts.query === 'string') {
      searchQuery = opts.query;
      if (discoverSearchInput) discoverSearchInput.value = searchQuery;
    }
    if (opts.category) activeCategory = opts.category;
    renderDiscover();
    if (typeof discoverDialogEl.showModal === 'function' && !discoverDialogEl.open) {
      discoverDialogEl.showModal();
    }
  }

  function closeDiscover() {
    if (discoverDialogEl?.open && typeof discoverDialogEl.close === 'function') discoverDialogEl.close();
  }

  const cleanups = [];
  const bind = (el, type, fn) => {
    if (!el) return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener?.(type, fn));
  };

  // Event wiring: Welcome
  bind(welcomeDialogEl, 'click', (e) => {
    if (e.target === welcomeDialogEl) {
      learningPrefs?.markOnboarding?.({ skipped: true });
      closeWelcome(false);
      return;
    }
    const dBtn = e.target?.closest?.('[data-w-depth]');
    if (dBtn) {
      learningPrefs?.setDepth?.(dBtn.getAttribute('data-w-depth'));
      renderWelcome();
      return;
    }
    const navBtn = e.target?.closest?.('[data-w-nav]');
    if (navBtn) {
      const ws = navBtn.getAttribute('data-w-nav');
      closeWelcome(true);
      onNavigateWorkspace?.(ws);
    }
  });
  bind(welcomeStartGpsBtn, 'click', () => startExperimentById('exp-gps-clock-drift'));
  bind(welcomeSkipBtn, 'click', () => {
    learningPrefs?.markOnboarding?.({ skipped: true });
    closeWelcome(false);
  });
  bind(welcomeCloseBtn, 'click', () => {
    learningPrefs?.markOnboarding?.({ skipped: true });
    closeWelcome(false);
  });

  // Event wiring: Discover
  bind(discoverOpenBtn, 'click', () => openDiscover());
  bind(discoverCloseBtn, 'click', () => closeDiscover());
  bind(discoverSearchInput, 'input', () => {
    searchQuery = discoverSearchInput.value || '';
    renderDiscover();
  });
  bind(discoverSearchClear, 'click', () => {
    searchQuery = '';
    if (discoverSearchInput) discoverSearchInput.value = '';
    renderDiscover();
  });
  bind(discoverWsSelect, 'change', () => {
    activeWorkspaceFilter = discoverWsSelect.value || 'all';
    renderDiscover();
  });
  bind(discoverReplayBtn, 'click', () => {
    closeDiscover();
    openWelcome();
  });
  bind(discoverUndoBtn, 'click', () => {
    if (tutorialController?.undoLastTransfer?.()) {
      renderDiscover();
    }
  });

  bind(discoverDialogEl, 'click', (e) => {
    if (e.target === discoverDialogEl) {
      closeDiscover();
      return;
    }
    const dBtn = e.target?.closest?.('[data-d-depth]');
    if (dBtn) {
      learningPrefs?.setDepth?.(dBtn.getAttribute('data-d-depth'));
      renderDiscover();
      return;
    }
    const catBtn = e.target?.closest?.('[data-d-cat]');
    if (catBtn) {
      activeCategory = catBtn.getAttribute('data-d-cat') || 'All';
      learningPrefs?.setLastDiscoverCategory?.(activeCategory);
      renderDiscover();
      return;
    }
    const diffBtn = e.target?.closest?.('[data-d-diff]');
    if (diffBtn) {
      activeDifficulty = diffBtn.getAttribute('data-d-diff') || 'All';
      renderDiscover();
      return;
    }
    const expBtn = e.target?.closest?.('[data-start-exp]');
    if (expBtn) {
      startExperimentById(expBtn.getAttribute('data-start-exp'));
      return;
    }
    const tutBtn = e.target?.closest?.('[data-exp-tut]');
    if (tutBtn) {
      closeDiscover();
      tutorialController?.openTutorial?.(tutBtn.getAttribute('data-exp-tut'));
      return;
    }
    const helpBtn = e.target?.closest?.('[data-exp-help],[data-d-help]');
    if (helpBtn) {
      closeDiscover();
      helpUI?.openHelp?.(helpBtn.getAttribute('data-exp-help') || helpBtn.getAttribute('data-d-help'));
      return;
    }
    const navBtn = e.target?.closest?.('[data-d-nav]');
    if (navBtn) {
      closeDiscover();
      onNavigateWorkspace?.(navBtn.getAttribute('data-d-nav'));
      return;
    }
    const conceptBtn = e.target?.closest?.('[data-d-concept-q]');
    if (conceptBtn) {
      searchQuery = conceptBtn.getAttribute('data-d-concept-q') || '';
      if (discoverSearchInput) discoverSearchInput.value = searchQuery;
      renderDiscover();
      return;
    }
    const actBtn = e.target?.closest?.('[data-search-act]');
    if (actBtn) {
      try {
        const act = JSON.parse(actBtn.getAttribute('data-search-act'));
        if (act.type === 'experiment') startExperimentById(act.experimentId);
        else if (act.type === 'tutorial') {
          closeDiscover();
          tutorialController?.openTutorial?.(act.tutorialId);
        } else if (act.type === 'help' || act.type === 'glossary') {
          closeDiscover();
          if (act.workspace) onNavigateWorkspace?.(act.workspace, { preserveState: true });
          helpUI?.openHelp?.(act.helpId || act.controlId);
        } else if (act.type === 'manual') {
          closeDiscover();
          onOpenManual?.(act.chapterId, act.term);
        } else if (act.type === 'navigate') {
          closeDiscover();
          onNavigateWorkspace?.(act.workspace);
        }
      } catch {
        showToast?.('Could not trigger selected search action.');
      }
    }
  });

  function dispose() {
    while (cleanups.length) {
      try { cleanups.pop()(); } catch { /* ignore teardown errors */ }
    }
  }

  return {
    openWelcome,
    closeWelcome,
    openDiscover,
    closeDiscover,
    startExperimentById,
    dispose,
    maybeShowFirstRunWelcome() {
      if (learningPrefs?.shouldShowWelcome?.()) {
        openWelcome();
        return true;
      }
      return false;
    },
  };
}
