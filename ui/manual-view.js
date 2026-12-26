/**
 * RelativMap User Manual Modal Controller.
 * Provides searchable chapters, live accuracy tier legend, representation guide,
 * misconception table, and one-tap Jump-to-Workspace links.
 */

import {
  MANUAL_CHAPTERS,
  MANUAL_MISCONCEPTIONS,
  MANUAL_REPRESENTATIONS,
  MANUAL_VERSION,
} from './manual-content.js';
import { escapeHtml } from './badges.js';

export function mountManualView({ triggerBtn, dialogEl, engine, onNavigateWorkspace, onOpenHelp, onOpenTutorial, onStartExperiment } = {}) {
  const versionEl = dialogEl.querySelector('#manual-version');
  const closeBtn = dialogEl.querySelector('#manual-close-btn');
  const searchInput = dialogEl.querySelector('#manual-search');
  const clearSearchBtn = dialogEl.querySelector('#manual-search-clear');
  const matchCountEl = dialogEl.querySelector('#manual-match-count');
  const navEl = dialogEl.querySelector('#manual-nav');
  const bodyEl = dialogEl.querySelector('#manual-body');

  if (versionEl) versionEl.textContent = `v${MANUAL_VERSION}`;

  let activeChapterId = 'all';
  let query = '';
  let lastFocused = null;

  const navOptions = [
    { id: 'all', label: 'All' },
    ...MANUAL_CHAPTERS.map((ch) => ({ id: ch.id, label: ch.label })),
  ];

  function matchesQuery(text, q) {
    if (!q) return true;
    return String(text).toLowerCase().includes(q);
  }

  function filterChapter(ch, q) {
    if (!q) return ch;

    const chapterMatchesMeta =
      matchesQuery(ch.title, q) ||
      matchesQuery(ch.label, q) ||
      ch.guidePoints.some((pt) => matchesQuery(pt, q));

    const filteredSections = [];
    for (const sec of ch.sections) {
      if (chapterMatchesMeta || matchesQuery(sec.heading, q)) {
        filteredSections.push(sec);
      } else {
        const items = sec.items.filter((it) => matchesQuery(it.term, q) || matchesQuery(it.detail, q));
        if (items.length > 0) {
          filteredSections.push({ ...sec, items });
        }
      }
    }

    let tierMatch = false;
    if (ch.showLiveTiers) {
      tierMatch =
        chapterMatchesMeta ||
        Object.values(engine.accuracy.ACCURACY_TIER_META).some(
          (m) => matchesQuery(m.id, q) || matchesQuery(m.label, q) || matchesQuery(m.description, q),
        ) ||
        MANUAL_REPRESENTATIONS.some((r) => matchesQuery(r.id, q) || matchesQuery(r.summary, q)) ||
        MANUAL_MISCONCEPTIONS.some((m) => matchesQuery(m.myth, q) || matchesQuery(m.reality, q));
    }

    if (filteredSections.length === 0 && !tierMatch) return null;
    return { ...ch, sections: filteredSections };
  }

  function renderNav() {
    navEl.innerHTML = '';
    for (const opt of navOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pill-btn manual-nav-btn${activeChapterId === opt.id ? ' active active-exact' : ''}`;
      btn.setAttribute('aria-pressed', String(activeChapterId === opt.id));
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        activeChapterId = opt.id;
        render();
        bodyEl.scrollTop = 0;
      });
      navEl.appendChild(btn);
    }
  }

  function renderTiersBlock() {
    const tiers = Object.keys(engine.accuracy.ACCURACY_TIERS)
      .map((id) => {
        const meta = engine.accuracy.ACCURACY_TIER_META[id];
        return `
          <div class="bench-row">
            <div class="bench-top">
              <span class="badge-btn badge-${escapeHtml(id)}" style="pointer-events:none;">${escapeHtml(meta.label)}</span>
              <span class="mono muted-note">${escapeHtml(id)}</span>
            </div>
            <div class="muted-note">${escapeHtml(meta.description)}</div>
          </div>
        `;
      })
      .join('');

    const reps = MANUAL_REPRESENTATIONS.map(
      (r) => `
        <div class="manual-item">
          <div class="manual-item-term mono" style="color:var(--color-${escapeHtml(r.colorClass)});">${escapeHtml(r.id)}</div>
          <div class="muted-note">${escapeHtml(r.summary)}</div>
        </div>
      `,
    ).join('');

    const myths = MANUAL_MISCONCEPTIONS.map(
      (m) => `
        <div class="manual-myth-row">
          <div class="manual-myth-bad">Myth: ${escapeHtml(m.myth)}</div>
          <div class="manual-myth-good">Fact: ${escapeHtml(m.reality)}</div>
        </div>
      `,
    ).join('');

    return `
      <div class="manual-section">
        <h4 class="manual-section-title">Five Accuracy Tiers</h4>
        <div class="list-stack">${tiers}</div>
      </div>
      <div class="manual-section">
        <h4 class="manual-section-title">Four Representation Modes</h4>
        <div class="list-stack">${reps}</div>
      </div>
      <div class="manual-section">
        <h4 class="manual-section-title">Common Misconceptions</h4>
        <div class="list-stack">${myths}</div>
      </div>
    `;
  }

  function renderChapterCard(ch) {
    const card = document.createElement('article');
    card.className = 'card manual-chapter';
    card.id = `manual-ch-${ch.id}`;

    const guideHtml = ch.guidePoints
      .map((pt) => `<li>${escapeHtml(pt)}</li>`)
      .join('');

    const sectionsHtml = ch.sections
      .map((sec) => {
        const itemsHtml = sec.items
          .map(
            (it) => `
              <div class="manual-item">
                <div class="manual-item-term">${escapeHtml(it.term)}</div>
                <div class="muted-note">${escapeHtml(it.detail)}</div>
              </div>
            `,
          )
          .join('');
        return `
          <div class="manual-section">
            <h4 class="manual-section-title">${escapeHtml(sec.heading)}</h4>
            <div class="list-stack">${itemsHtml}</div>
          </div>
        `;
      })
      .join('');

    const helpLinkHtml = ch.helpId
      ? `<button type="button" class="btn btn-sm manual-help-btn" data-help-id="${escapeHtml(ch.helpId)}">? Guide</button>`
      : '';
    const tutLinkHtml = ch.tutorialId
      ? `<button type="button" class="btn btn-sm manual-tut-btn" data-tut-id="${escapeHtml(ch.tutorialId)}">2D Tutorial</button>`
      : '';
    const expLinkHtml = ch.experimentId
      ? `<button type="button" class="btn btn-sm btn-exact manual-exp-btn" data-exp-id="${escapeHtml(ch.experimentId)}">Try Experiment</button>`
      : '';

    card.innerHTML = `
      <div class="card-header">
        <h3 class="manual-chapter-title">${escapeHtml(ch.title)}</h3>
        <div class="pill-row">
          ${helpLinkHtml}
          ${tutLinkHtml}
          ${expLinkHtml}
          ${
            ch.workspace
              ? `<button type="button" class="btn btn-sm btn-primary manual-jump-btn" data-jump="${escapeHtml(ch.workspace)}">Open ${escapeHtml(ch.label)} &rarr;</button>`
              : ''
          }
        </div>
      </div>
      <ul class="guide-points">${guideHtml}</ul>
      ${sectionsHtml}
      ${ch.showLiveTiers ? renderTiersBlock() : ''}
    `;

    card.querySelector('.manual-jump-btn')?.addEventListener('click', (e) => {
      const ws = e.currentTarget.dataset.jump;
      close();
      onNavigateWorkspace?.(ws);
    });
    card.querySelector('.manual-help-btn')?.addEventListener('click', (e) => {
      const hid = e.currentTarget.dataset.helpId;
      close();
      onOpenHelp?.(hid);
    });
    card.querySelector('.manual-tut-btn')?.addEventListener('click', (e) => {
      const tid = e.currentTarget.dataset.tutId;
      close();
      onOpenTutorial?.(tid);
    });
    card.querySelector('.manual-exp-btn')?.addEventListener('click', (e) => {
      const eid = e.currentTarget.dataset.expId;
      close();
      onStartExperiment?.(eid);
    });

    return card;
  }

  function render() {
    renderNav();
    const q = query.trim().toLowerCase();
    clearSearchBtn.style.display = q ? 'inline-flex' : 'none';

    const pool = activeChapterId === 'all'
      ? MANUAL_CHAPTERS
      : MANUAL_CHAPTERS.filter((ch) => ch.id === activeChapterId);

    const visible = pool.map((ch) => filterChapter(ch, q)).filter(Boolean);

    if (q) {
      matchCountEl.textContent =
        visible.length === 0
          ? `No topics matching "${query.trim()}".`
          : `Showing ${visible.length} chapter${visible.length === 1 ? '' : 's'} matching "${query.trim()}".`;
    } else if (activeChapterId === 'all') {
      matchCountEl.textContent = `Showing all ${MANUAL_CHAPTERS.length} chapters.`;
    } else {
      const idx = MANUAL_CHAPTERS.findIndex((ch) => ch.id === activeChapterId);
      matchCountEl.textContent = `Chapter ${idx + 1} of ${MANUAL_CHAPTERS.length}.`;
    }

    bodyEl.innerHTML = '';
    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'callout warn';
      empty.innerHTML = 'No manual entries matched your search. Try shorter terms like <strong>GPS</strong>, <strong>Terrell</strong>, <strong>muon</strong>, <strong>50m</strong>, or <strong>Home</strong>.';
      bodyEl.appendChild(empty);
      return;
    }

    for (const ch of visible) {
      bodyEl.appendChild(renderChapterCard(ch));
    }

    // Add Previous / Next chapter navigation when viewing a single chapter without search
    if (!q && activeChapterId !== 'all') {
      const idx = MANUAL_CHAPTERS.findIndex((ch) => ch.id === activeChapterId);
      const prev = idx > 0 ? MANUAL_CHAPTERS[idx - 1] : null;
      const next = idx < MANUAL_CHAPTERS.length - 1 ? MANUAL_CHAPTERS[idx + 1] : null;

      const footer = document.createElement('div');
      footer.className = 'manual-footer-nav';
      if (prev) {
        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'btn btn-sm';
        prevBtn.textContent = `← ${prev.label}`;
        prevBtn.addEventListener('click', () => {
          activeChapterId = prev.id;
          render();
          bodyEl.scrollTop = 0;
        });
        footer.appendChild(prevBtn);
      } else {
        footer.appendChild(document.createElement('span'));
      }
      if (next) {
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'btn btn-sm btn-sr';
        nextBtn.textContent = `${next.label} →`;
        nextBtn.addEventListener('click', () => {
          activeChapterId = next.id;
          render();
          bodyEl.scrollTop = 0;
        });
        footer.appendChild(nextBtn);
      }
      bodyEl.appendChild(footer);
    }
  }

  function open(chapterId = 'all') {
    lastFocused = document.activeElement;
    activeChapterId = MANUAL_CHAPTERS.some((ch) => ch.id === chapterId) ? chapterId : 'all';
    if (chapterId !== 'all') {
      query = '';
      searchInput.value = '';
    }
    render();
    bodyEl.scrollTop = 0;
    if (!dialogEl.open) {
      dialogEl.showModal();
    }
  }

  function close() {
    if (dialogEl.open) {
      dialogEl.close();
    }
  }

  triggerBtn.addEventListener('click', () => open('all'));
  closeBtn.addEventListener('click', close);
  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) close();
  });
  dialogEl.addEventListener('close', () => {
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
  });

  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    if (query.trim()) activeChapterId = 'all';
    render();
  });
  clearSearchBtn.addEventListener('click', () => {
    query = '';
    searchInput.value = '';
    searchInput.focus();
    render();
  });

  return { open, close };
}
