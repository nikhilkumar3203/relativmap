/**
 * Reusable 5-tier accuracy badge buttons and modal inspector.
 */

export function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function createInspectorController(dialogEl, titleEl, bodyEl, closeBtn, accuracyApi) {
  closeBtn.addEventListener('click', () => dialogEl.close());
  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) dialogEl.close();
  });

  function openScienceResult(title, result) {
    const meta = accuracyApi.ACCURACY_TIER_META[result.tier];
    titleEl.textContent = title;
    const exagRow =
      typeof result.exaggerationFactor === 'number'
        ? `<dt>Scale Factor</dt><dd class="mono">${escapeHtml(result.exaggerationFactor)}x</dd>`
        : '';
    bodyEl.innerHTML = `
      <div class="callout ${result.tier === 'HYPOTHETICAL' ? 'warn' : result.tier === 'WEAK_FIELD_APPROX' ? 'gr' : result.tier === 'EXACT_MODEL' ? 'exact' : ''}">
        <strong>${escapeHtml(meta.label)}</strong> — ${escapeHtml(meta.description)}
      </div>
      <dl class="inspector-dl">
        <dt>Tier ID</dt><dd class="mono">${escapeHtml(result.tier)}</dd>
        <dt>Representation</dt><dd class="mono">${escapeHtml(result.representation)}</dd>
        <dt>Model</dt><dd class="mono">${escapeHtml(result.model)}</dd>
        <dt>Unit</dt><dd class="mono">${escapeHtml(result.unit)}</dd>
        ${exagRow}
        <dt>Valid Range</dt><dd>${escapeHtml(result.validRange)}</dd>
        <dt>Approximations</dt><dd>${escapeHtml(result.approximationNote)}</dd>
        <dt>Source</dt><dd>${escapeHtml(result.sourceRef)}</dd>
      </dl>
    `;
    dialogEl.showModal();
  }

  function makeBadgeButton(result, title) {
    const meta = accuracyApi.ACCURACY_TIER_META[result.tier];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `badge-btn badge-${result.tier}`;
    btn.title = `Inspect model assumptions (${meta.label})`;
    btn.textContent = meta.label;
    btn.addEventListener('click', () => openScienceResult(title, result));
    return btn;
  }

  return { openScienceResult, makeBadgeButton };
}

export function createToastController(el) {
  let timer = null;
  return function showToast(msg) {
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove('show'), 2200);
  };
}
