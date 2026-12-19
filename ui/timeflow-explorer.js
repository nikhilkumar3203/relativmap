/**
 * RelativMap TIMEFLOW 5.2 — Search, Category Filter, Favourites & Hierarchy Explorer Helper.
 * Pure client-side filtering across catalog metadata and curated profiles + compact
 * Parent <-> Moon/Spacecraft hierarchy navigator for TIMEFLOW.
 */

import { escapeHtml } from './badges.js';

export const EXPLORER_FILTERS = Object.freeze([
  { id: 'all', label: 'All Objects' },
  { id: 'fav', label: '★ Favourites' },
  { id: 'planet', label: 'Planets' },
  { id: 'moon', label: 'Moons' },
  { id: 'dwarf-planet', label: 'Dwarfs' },
  { id: 'asteroid', label: 'Asteroids' },
  { id: 'comet', label: 'Comets' },
  { id: 'spacecraft', label: 'Spacecraft' },
]);

/**
 * Filters active TIMEFLOW catalog entries by category/favourite pill AND search query.
 */
export function filterCatalogBodies(
  list,
  {
    query = '',
    filter = 'all',
    favouriteIds = new Set(),
    byIdMap = null,
    getSearchBlob = null,
  } = {},
) {
  const favSet = favouriteIds instanceof Set ? favouriteIds : new Set(favouriteIds || []);
  const map = byIdMap ?? new Map((list || []).map((b) => [b.id, b]));
  const q = String(query ?? '').trim().toLowerCase();

  return (list || []).filter((b) => {
    if (!b) return false;
    if (filter === 'fav' && !favSet.has(b.id)) return false;
    if (filter !== 'all' && filter !== 'fav' && b.kind !== filter) return false;
    if (!q) return true;

    const parentName = b.parentId ? (map.get(b.parentId)?.name ?? b.parentId) : '';
    const extraBlob = typeof getSearchBlob === 'function' ? (getSearchBlob(b.id) ?? '') : '';
    const hay = `${b.id} ${b.name} ${b.kind} ${parentName} ${extraBlob}`.toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Resolves Parent Host, Sibling Moons/Spacecraft, and Child Satellites for Relationship Navigation.
 */
export function buildHierarchySummary(bodyId, list = []) {
  const map = new Map(list.map((b) => [b.id, b]));
  const body = map.get(bodyId) ?? null;
  if (!body) {
    return { body: null, parentMeta: null, childBodies: [], siblingBodies: [] };
  }
  const parentMeta = body.parentId ? (map.get(body.parentId) ?? null) : null;
  const childBodies = list.filter((b) => b.parentId === body.id);
  const siblingBodies = body.parentId && body.parentId !== 'sun'
    ? list.filter((b) => b.parentId === body.parentId && b.id !== body.id)
    : [];
  return {
    body,
    parentMeta,
    childBodies,
    siblingBodies,
  };
}

/**
 * Renders the Search Quick-Pick Results & Hierarchy Breadcrumb inside host containers.
 */
export function renderExplorerStrip({
  resultsEl,
  hierarchyEl,
  selectedId,
  allBodies,
  filteredBodies,
  query,
  filter,
  favouriteIds,
  onPickBody,
  onFocusBody,
} = {}) {
  const favSet = favouriteIds instanceof Set ? favouriteIds : new Set(favouriteIds || []);

  if (resultsEl) {
    const showQuickChips = Boolean(String(query ?? '').trim()) || filter === 'fav';
    if (!showQuickChips) {
      resultsEl.style.display = 'none';
      resultsEl.innerHTML = '';
    } else {
      resultsEl.style.display = 'flex';
      if (filteredBodies.length === 0) {
        resultsEl.innerHTML = `<span class="muted-note">${
          filter === 'fav'
            ? 'No favourites saved yet — tap ☆ Fav or use the Context Menu to pin objects.'
            : `No objects matched "${escapeHtml(query.trim())}". Try "moon", "saturn", "67P", or "L2".`
        }</span>`;
      } else {
        const shown = filteredBodies.slice(0, 12);
        const overflow = filteredBodies.length > shown.length
          ? `<span class="overlay-chip">+${filteredBodies.length - shown.length} more</span>`
          : '';
        resultsEl.innerHTML =
          shown
            .map(
              (b) =>
                `<button type="button" class="pill-btn ${b.id === selectedId ? 'active active-sr' : ''}" data-tfexplorepick="${escapeHtml(b.id)}">${favSet.has(b.id) ? '★ ' : ''}${escapeHtml(b.name)}</button>`,
            )
            .join('') + overflow;

        for (const btn of resultsEl.querySelectorAll('[data-tfexplorepick]')) {
          btn.addEventListener('click', () => {
            const targetId = btn.dataset.tfexplorepick;
            onFocusBody ? onFocusBody(targetId) : onPickBody?.(targetId);
          });
        }
      }
    }
  }

  if (hierarchyEl) {
    const hier = buildHierarchySummary(selectedId, allBodies);
    if (!hier.body) {
      hierarchyEl.innerHTML = '';
      return;
    }
    const parts = [];
    if (hier.parentMeta) {
      parts.push(
        `<span class="tf-hier-lbl">Host:</span> <button type="button" class="pill-btn" data-tfhier-jump="${escapeHtml(hier.parentMeta.id)}">${escapeHtml(hier.parentMeta.name)} &uarr;</button>`,
      );
    } else if (hier.body.id !== 'sun') {
      parts.push('<span class="tf-hier-lbl">Orbits Sun</span>');
    } else {
      parts.push('<span class="tf-hier-lbl">Central Star</span>');
    }

    if (hier.childBodies.length > 0) {
      const cap = hier.childBodies.slice(0, 6);
      parts.push(
        `<span class="tf-hier-lbl">Satellites (${hier.childBodies.length}):</span> ${cap
          .map((c) => `<button type="button" class="pill-btn" data-tfhier-jump="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>`)
          .join('')}${hier.childBodies.length > cap.length ? `<span class="muted-note mono">+${hier.childBodies.length - cap.length}</span>` : ''}`,
      );
    } else if (hier.siblingBodies.length > 0) {
      const sibs = hier.siblingBodies.slice(0, 4);
      parts.push(
        `<span class="tf-hier-lbl">Siblings:</span> ${sibs
          .map((s) => `<button type="button" class="pill-btn" data-tfhier-jump="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`)
          .join('')}`,
      );
    }

    hierarchyEl.innerHTML = parts.join('');
    for (const hBtn of hierarchyEl.querySelectorAll('[data-tfhier-jump]')) {
      hBtn.addEventListener('click', () => {
        const nextId = hBtn.dataset.tfhierJump;
        if (nextId) onPickBody?.(nextId);
      });
    }
  }
}
