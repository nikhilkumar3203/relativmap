/**
 * Additive Keyboard Navigation Adapter for TIMEFLOW.
 * Safe when external keyboards or desktop browsers are attached; never hijacks
 * text inputs, <select> menus, open <dialog> elements, or standard Tab focus order.
 */

export function attachTimeflowKeyboardShortcuts({
  hostDoc,
  isActiveView = () => true,
  onTogglePlay,
  onOrbit,
  onRoll,
  onZoomFactor,
  onSpeedScale,
  onResetCamera,
  onCruiseToSelected,
  onCycleBody,
}) {
  if (!hostDoc?.addEventListener) {
    return { destroy() {} };
  }

  const isTypingOrModal = (target) => {
    const tag = String(target?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return true;
    if (target?.isContentEditable) return true;
    if (typeof hostDoc.querySelector === 'function') {
      const openDialog = hostDoc.querySelector('dialog[open]');
      if (openDialog) return true;
    }
    return false;
  };

  const onKeyDown = (e) => {
    if (!isActiveView() || e?.defaultPrevented || e?.metaKey || e?.ctrlKey || e?.altKey) return;
    if (isTypingOrModal(e.target)) return;

    const k = e.key;
    if (k === ' ' || k === 'Spacebar') {
      e.preventDefault?.();
      onTogglePlay?.();
    } else if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
      e.preventDefault?.();
      onOrbit?.(-0.08, 0);
    } else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
      e.preventDefault?.();
      onOrbit?.(0.08, 0);
    } else if (k === 'ArrowUp' || k === 'w' || k === 'W') {
      e.preventDefault?.();
      onOrbit?.(0, 0.06);
    } else if (k === 'ArrowDown' || k === 's' || k === 'S') {
      e.preventDefault?.();
      onOrbit?.(0, -0.06);
    } else if (k === 'q' || k === 'Q') {
      e.preventDefault?.();
      onRoll?.(-0.08);
    } else if (k === 'e' || k === 'E') {
      e.preventDefault?.();
      onRoll?.(0.08);
    } else if (k === '+' || k === '=') {
      e.preventDefault?.();
      onZoomFactor?.(0.84);
    } else if (k === '-' || k === '_') {
      e.preventDefault?.();
      onZoomFactor?.(1.18);
    } else if (k === '[') {
      e.preventDefault?.();
      onSpeedScale?.(0.25);
    } else if (k === ']') {
      e.preventDefault?.();
      onSpeedScale?.(4);
    } else if (k === 'r' || k === 'R') {
      e.preventDefault?.();
      onResetCamera?.();
    } else if (k === 'f' || k === 'F') {
      e.preventDefault?.();
      onCruiseToSelected?.();
    } else if (k === 'n' || k === 'N') {
      e.preventDefault?.();
      onCycleBody?.(1);
    } else if (k === 'p' || k === 'P') {
      e.preventDefault?.();
      onCycleBody?.(-1);
    }
  };

  hostDoc.addEventListener('keydown', onKeyDown);
  return {
    destroy() {
      hostDoc.removeEventListener?.('keydown', onKeyDown);
    },
  };
}
