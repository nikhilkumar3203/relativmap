/**
 * Contextual Floating Object Inspection Menu & Overlap Disambiguation Controller for TIMEFLOW 5.2.
 * Pure, edge-clamped, touch-friendly menu anchored near long-press/right-click/Actions trigger
 * with category-filtered primary & secondary actions and Escape/outside dismissal.
 */

import { escapeHtml } from './badges.js';

export const CATEGORY_LABELS = Object.freeze({
  star: 'Star',
  planet: 'Planet',
  moon: 'Natural Satellite',
  'dwarf-planet': 'Dwarf Planet',
  asteroid: 'Asteroid / NEA',
  comet: 'Comet / Interstellar',
  spacecraft: 'Spacecraft',
});

/**
 * Computes strictly category-appropriate primary (max 5) & secondary actions for an astronomical object.
 */
export function getContextMenuActions(
  bodyMeta,
  {
    catalog = [],
    tracking = false,
    isolateOrbit = false,
    isFavourite = false,
    hostMeta = null,
    isSameAsRef = false,
  } = {},
) {
  const meta = bodyMeta ?? { id: 'earth', name: 'Earth', kind: 'planet' };
  const kind = meta.kind ?? 'planet';
  const categoryLabel = CATEGORY_LABELS[kind] ?? 'Celestial Body';

  const primaryActions = [
    { id: 'zoom-in', label: 'Zoom In', icon: '+', tone: 'primary' },
    { id: 'zoom-out', label: 'Zoom Out', icon: '−', tone: '' },
    {
      id: 'track',
      label: tracking ? 'Tracking ✓' : 'Track Object',
      icon: '◎',
      tone: tracking ? 'sr' : '',
      pressed: Boolean(tracking),
    },
    { id: 'compare', label: 'Compare', icon: '⇄', tone: '' },
    { id: 'info', label: 'Information', icon: 'ⓘ', tone: 'exact' },
  ];

  const secondaryActions = [];

  if (meta.id) {
    secondaryActions.push({
      id: 'travel-to',
      label: 'Travel To',
      icon: '➤',
    });
  }

  if (meta.id !== 'sun') {
    secondaryActions.push({
      id: 'view-orbit',
      label: isolateOrbit ? 'Show All Orbits' : 'View Orbit',
      icon: '○',
      pressed: Boolean(isolateOrbit),
    });
  }

  const childMoons =
    kind === 'planet' || kind === 'dwarf-planet'
      ? catalog.filter((b) => b.kind === 'moon' && b.parentId === meta.id)
      : [];
  if (childMoons.length > 0) {
    secondaryActions.push({
      id: 'show-moons',
      label: `Show Moons (${childMoons.length})`,
      icon: '◐',
      moonCount: childMoons.length,
    });
  }

  if ((kind === 'moon' || kind === 'spacecraft') && meta.parentId && meta.parentId !== 'sun' && hostMeta) {
    secondaryActions.push({
      id: 'follow-parent',
      label: `Follow ${hostMeta.name}`,
      icon: '🪐',
      targetParentId: meta.parentId,
    });
  }

  if (kind === 'spacecraft') {
    secondaryActions.push({
      id: 'mission-info',
      label: 'Mission Info',
      icon: '🛰',
    });
  } else if (kind === 'asteroid' || kind === 'dwarf-planet') {
    secondaryActions.push({
      id: 'orbital-info',
      label: 'Orbital Elements',
      icon: '◇',
    });
  } else if (kind === 'comet') {
    secondaryActions.push({
      id: 'tail-view',
      label: 'Comet Tail View',
      icon: '☄',
    });
  }

  if (meta.ringOuterRadius_m > 0) {
    secondaryActions.push({
      id: 'inspect-rings',
      label: 'Ring Plane View',
      icon: '◎',
    });
  }

  secondaryActions.push({
    id: 'measure-distance',
    label: isSameAsRef ? 'Measure to Sun / Earth' : 'Measure Distance',
    icon: '↔',
  });

  secondaryActions.push({
    id: 'toggle-favourite',
    label: isFavourite ? 'Remove Favourite ★' : 'Add Favourite ☆',
    icon: isFavourite ? '★' : '☆',
    pressed: Boolean(isFavourite),
  });

  secondaryActions.push({
    id: 'share-object',
    label: 'Share Object',
    icon: '↗',
  });

  return {
    categoryLabel,
    childMoonCount: childMoons.length,
    primaryActions,
    secondaryActions,
  };
}

/**
 * Clamps floating context menu strictly inside the canvas stage viewport so narrow portrait
 * and landscape mobile displays never clip buttons off-screen.
 */
export function computeClampedMenuPosition({
  anchorX,
  anchorY,
  stageWidth,
  stageHeight,
  menuWidth = 238,
  menuHeight = 250,
  margin = 8,
} = {}) {
  const safeW = Math.max(180, Number(stageWidth) || 340);
  const safeH = Math.max(180, Number(stageHeight) || 360);
  const w = Math.min(menuWidth, safeW - margin * 2);
  const h = Math.min(menuHeight, safeH - margin * 2);

  let left = (Number.isFinite(anchorX) ? anchorX : safeW * 0.5) + 10;
  let top = (Number.isFinite(anchorY) ? anchorY : safeH * 0.45) + 10;

  if (left + w > safeW - margin) {
    left = (Number.isFinite(anchorX) ? anchorX : safeW * 0.5) - w - 10;
  }
  if (top + h > safeH - margin) {
    top = (Number.isFinite(anchorY) ? anchorY : safeH * 0.45) - h - 10;
  }

  left = Math.max(margin, Math.min(safeW - w - margin, left));
  top = Math.max(margin, Math.min(safeH - h - margin, top));

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxWidth: Math.round(w),
    maxHeight: Math.round(Math.max(110, safeH - top - margin)),
  };
}

/**
 * Mounts and manages the DOM floating context menu inside `#tf-canvas-stage`.
 */
export function createTimeflowContextMenu({
  stageEl,
  hostDocument = null,
  getCatalog = () => [],
  getBodyMeta = () => null,
  getStateForBody = () => ({}),
  onSelectCandidate = null,
  onAction = null,
  onClose = null,
} = {}) {
  const doc = hostDocument ?? stageEl?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!stageEl || !doc) return null;
  const docEvents = typeof doc.addEventListener === 'function' ? doc : doc.body;

  const menuEl = doc.createElement('div');
  menuEl.id = 'tf-context-menu';
  menuEl.className = 'tf-context-menu';
  menuEl.setAttribute('role', 'dialog');
  menuEl.setAttribute('aria-label', 'Object Inspection Context Menu');
  menuEl.setAttribute('tabindex', '-1');
  menuEl.style.display = 'none';
  stageEl.appendChild(menuEl);

  let isOpen = false;
  let moreExpanded = false;
  let activeBodyId = null;
  let candidateList = [];
  let lastAnchor = { x: 120, y: 120, stageWidth: 360, stageHeight: 360 };
  let triggerSource = 'longpress';
  let lastRenderSig = '';

  const onDocPointerDown = (e) => {
    if (!isOpen) return;
    if (menuEl.contains?.(e.target)) return;
    if (e.target?.closest?.('#tf-context-btn')) return;
    close({ restoreFocus: false });
  };

  const onDocKeyDown = (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault?.();
      close({ restoreFocus: true });
    }
  };

  docEvents?.addEventListener?.('pointerdown', onDocPointerDown);
  docEvents?.addEventListener?.('keydown', onDocKeyDown);
  menuEl.addEventListener('keydown', onDocKeyDown);

  function close({ restoreFocus = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    moreExpanded = false;
    lastRenderSig = '';
    menuEl.style.display = 'none';
    menuEl.innerHTML = '';
    onClose?.({ restoreFocus });
  }

  function applyPosition() {
    const rect = stageEl.getBoundingClientRect?.() ?? {};
    const sw = stageEl.clientWidth || lastAnchor.stageWidth || rect.width || 360;
    const sh = stageEl.clientHeight || lastAnchor.stageHeight || rect.height || 360;
    const estH = moreExpanded ? 310 : candidateList.length > 1 ? 265 : 225;
    const pos = computeClampedMenuPosition({
      anchorX: lastAnchor.x,
      anchorY: lastAnchor.y,
      stageWidth: sw,
      stageHeight: sh,
      menuWidth: 244,
      menuHeight: estH,
      margin: 8,
    });
    menuEl.style.left = `${pos.left}px`;
    menuEl.style.top = `${pos.top}px`;
    menuEl.style.maxWidth = `${pos.maxWidth}px`;
    menuEl.style.maxHeight = `${pos.maxHeight}px`;
  }

  function render({ force = false } = {}) {
    if (!isOpen || !activeBodyId) return;
    const bodyMeta = getBodyMeta(activeBodyId);
    if (!bodyMeta) {
      close();
      return;
    }
    const catalog = getCatalog() || [];
    const hostMeta = bodyMeta.parentId && bodyMeta.parentId !== 'sun' ? getBodyMeta(bodyMeta.parentId) : null;
    const st = getStateForBody(activeBodyId, bodyMeta) || {};
    const renderSig = JSON.stringify([
      activeBodyId,
      moreExpanded,
      candidateList.map((c) => c.id),
      Boolean(st.tracking),
      Boolean(st.isolateOrbit),
      Boolean(st.isFavourite),
      Boolean(st.isSameAsRef),
      lastAnchor.x,
      lastAnchor.y,
      lastAnchor.stageWidth,
      lastAnchor.stageHeight,
    ]);
    if (!force && renderSig === lastRenderSig) return;
    lastRenderSig = renderSig;
    const prevScroll = menuEl.scrollTop || 0;
    const spec = getContextMenuActions(bodyMeta, {
      catalog,
      tracking: st.tracking,
      isolateOrbit: st.isolateOrbit,
      isFavourite: st.isFavourite,
      hostMeta,
      isSameAsRef: st.isSameAsRef,
    });

    const disambigHtml =
      candidateList.length > 1
        ? `
          <div class="tf-ctx-disambig" id="tf-ctx-disambig">
            <div class="tf-ctx-subhead">Nearby Objects (${candidateList.length})</div>
            <div class="tf-ctx-cand-row">
              ${candidateList
                .map(
                  (c) =>
                    `<button type="button" class="pill-btn ${c.id === activeBodyId ? 'active active-sr' : ''}" data-tfctx-candidate="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>`,
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    const parentTag = hostMeta ? ` · Orbits ${hostMeta.name}` : '';

    menuEl.innerHTML = `
      <div class="tf-ctx-header">
        <div class="tf-ctx-title-wrap">
          <span class="tf-ctx-dot" style="background:${escapeHtml(bodyMeta.colorHex || '#38BDF8')};"></span>
          <div>
            <div class="tf-ctx-title" id="tf-ctx-title">${escapeHtml(bodyMeta.name)}</div>
            <div class="tf-ctx-meta">${escapeHtml(spec.categoryLabel)}${escapeHtml(parentTag)}</div>
          </div>
        </div>
        <button type="button" class="btn btn-sm tf-ctx-close" id="tf-ctx-close" aria-label="Close object menu">&times;</button>
      </div>
      ${disambigHtml}
      <ul class="guide-points tf-ctx-guide">
        <li><strong>Object Menu:</strong> switch overlapping objects above, pick a core view action, or open <em>More</em> for category-specific tools.</li>
      </ul>
      <div class="tf-ctx-primary" id="tf-ctx-primary">
        ${spec.primaryActions
          .map(
            (a) =>
              `<button type="button" class="btn btn-sm ${a.tone === 'primary' ? 'btn-primary' : a.tone === 'sr' ? 'btn-sr' : a.tone === 'exact' ? 'btn-exact' : ''}" data-tfctx-action="${escapeHtml(a.id)}"${a.pressed !== undefined ? ` aria-pressed="${String(Boolean(a.pressed))}"` : ''}>${escapeHtml(a.icon)} ${escapeHtml(a.label)}</button>`,
          )
          .join('')}
      </div>
      <div class="tf-ctx-more-row">
        <button type="button" class="pill-btn tf-ctx-more-toggle ${moreExpanded ? 'active' : ''}" id="tf-ctx-more-toggle" aria-expanded="${String(moreExpanded)}">${moreExpanded ? 'Less &#9652;' : 'More &#9662;'} (${spec.secondaryActions.length})</button>
      </div>
      <div class="tf-ctx-secondary" id="tf-ctx-secondary" style="display:${moreExpanded ? 'flex' : 'none'};">
        ${spec.secondaryActions
          .map(
            (a) =>
              `<button type="button" class="btn btn-sm ${a.pressed ? 'btn-sr' : ''}" data-tfctx-action="${escapeHtml(a.id)}"${a.pressed !== undefined ? ` aria-pressed="${String(Boolean(a.pressed))}"` : ''}>${escapeHtml(a.icon)} ${escapeHtml(a.label)}</button>`,
          )
          .join('')}
      </div>
    `;

    applyPosition();

    // Direct button listeners ensure uniform behavior in both native browsers and mock-dom tests
    menuEl.querySelector('#tf-ctx-close')?.addEventListener('click', () => close({ restoreFocus: true }));

    menuEl.querySelector('#tf-ctx-more-toggle')?.addEventListener('click', () => {
      moreExpanded = !moreExpanded;
      render();
    });

    for (const candBtn of menuEl.querySelectorAll('[data-tfctx-candidate]')) {
      candBtn.addEventListener('click', () => {
        const nextId = candBtn.dataset.tfctxCandidate;
        if (!nextId || nextId === activeBodyId) return;
        activeBodyId = nextId;
        onSelectCandidate?.(nextId, { candidateList, triggerSource });
        render();
      });
    }

    for (const actBtn of menuEl.querySelectorAll('[data-tfctx-action]')) {
      actBtn.addEventListener('click', () => {
        const actId = actBtn.dataset.tfctxAction;
        if (!actId) return;
        const result = onAction?.(actId, activeBodyId, bodyMeta);
        if (result?.keepOpen) {
          render({ force: true });
        } else {
          close({ restoreFocus: false });
        }
      });
    }
    menuEl.scrollTop = prevScroll;
  }

  function open({
    bodyId,
    candidates = [],
    x = 120,
    y = 120,
    stageWidth = null,
    stageHeight = null,
    trigger = 'longpress',
    expandMore = false,
  } = {}) {
    if (!bodyId && (!candidates || candidates.length === 0)) return false;
    activeBodyId = bodyId ?? candidates[0].id;
    const seen = new Set();
    const normalized = [];
    for (const c of candidates) {
      const id = c?.id ?? c;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const m = getBodyMeta(id);
      normalized.push({ id, name: c?.name ?? m?.name ?? id });
    }
    if (!seen.has(activeBodyId)) {
      const m = getBodyMeta(activeBodyId);
      normalized.unshift({ id: activeBodyId, name: m?.name ?? activeBodyId });
    }
    candidateList = normalized;
    lastAnchor = {
      x: Number.isFinite(x) ? x : 120,
      y: Number.isFinite(y) ? y : 120,
      stageWidth: stageWidth || stageEl.clientWidth || 360,
      stageHeight: stageHeight || stageEl.clientHeight || 360,
    };
    triggerSource = trigger;
    moreExpanded = Boolean(expandMore);
    isOpen = true;
    lastRenderSig = '';
    menuEl.style.display = 'flex';
    render({ force: true });
    menuEl.focus?.();
    return true;
  }

  function refresh() {
    if (isOpen) render();
  }

  function setBodyId(nextId) {
    if (!isOpen || !nextId) return;
    activeBodyId = nextId;
    if (!candidateList.some((c) => c.id === nextId)) {
      const m = getBodyMeta(nextId);
      candidateList = [{ id: nextId, name: m?.name ?? nextId }, ...candidateList].slice(0, 6);
    }
    render();
  }

  function destroy() {
    docEvents?.removeEventListener?.('pointerdown', onDocPointerDown);
    docEvents?.removeEventListener?.('keydown', onDocKeyDown);
    menuEl.removeEventListener?.('keydown', onDocKeyDown);
    close();
    menuEl.remove?.();
  }

  return {
    open,
    close,
    refresh,
    setBodyId,
    destroy,
    isOpen: () => isOpen,
    getActiveBodyId: () => (isOpen ? activeBodyId : null),
    getCandidates: () => [...candidateList],
    getElement: () => menuEl,
  };
}
