/**
 * Reusable 5-tier accuracy badge buttons, Model Details modal inspector,
 * and v9.1.0 Plain-Language "Explain This Result & Graph" interpreter.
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
    const levelLine = result.levelTitle
      ? `<div class="mono" style="font-size:11px;color:var(--color-exact);margin-bottom:6px;">${escapeHtml(result.levelTitle)}</div>`
      : '';
    bodyEl.innerHTML = `
      <div class="callout ${result.tier === 'HYPOTHETICAL' ? 'warn' : result.tier === 'WEAK_FIELD_APPROX' ? 'gr' : result.tier === 'EXACT_MODEL' ? 'exact' : ''}">
        ${levelLine}
        <strong>${escapeHtml(meta.label)}</strong> — ${escapeHtml(meta.description)}
      </div>
      <dl class="inspector-dl">
        <dt>Formula</dt><dd class="mono">${escapeHtml(result.formula ?? '—')}</dd>
        <dt>Variables</dt><dd>${escapeHtml(result.variables ?? '—')}</dd>
        <dt>Constants</dt><dd class="mono">${escapeHtml(result.constantsUsed ?? '—')}</dd>
        <dt>Assumptions</dt><dd>${escapeHtml(result.assumptions ?? result.approximationNote)}</dd>
        <dt>Valid Range</dt><dd>${escapeHtml(result.validRange)}</dd>
        <dt>Method</dt><dd>${escapeHtml(result.numericalMethod ?? '—')}</dd>
        <dt>Uncertainty</dt><dd>${escapeHtml(result.uncertainty ?? '—')}</dd>
        <dt>Tier / Rep</dt><dd class="mono">${escapeHtml(result.tier)} · ${escapeHtml(result.representation)} · ${escapeHtml(result.unit)}</dd>
        <dt>Model ID</dt><dd class="mono">${escapeHtml(result.model)}</dd>
        ${exagRow}
        <dt>Source</dt><dd>${escapeHtml(result.sourceRef)}</dd>
      </dl>
    `;
    dialogEl.showModal();
  }

  function openPlainExplanation(explanation) {
    if (!explanation) return;
    titleEl.textContent = `Explain: ${explanation.title}`;
    const tierCls =
      explanation.accuracyTier === 'HYPOTHETICAL'
        ? 'warn'
        : explanation.accuracyTier === 'WEAK_FIELD_APPROX'
          ? 'gr'
          : explanation.accuracyTier === 'EXACT_MODEL'
            ? 'exact'
            : '';

    const axesHtml =
      Array.isArray(explanation.chartAxes) && explanation.chartAxes.length
        ? `<div class="rm-explain-block">
            <strong>Chart Axes &amp; Curves</strong>
            <ul>${explanation.chartAxes.map((ax) => `<li>${escapeHtml(ax)}</li>`).join('')}</ul>
          </div>`
        : '';

    const legendHtml =
      Array.isArray(explanation.chartLegend) && explanation.chartLegend.length
        ? `<div class="rm-explain-block">
            <strong>Legend &amp; Visual Key</strong>
            <ul>${explanation.chartLegend.map((lg) => `<li>${escapeHtml(lg)}</li>`).join('')}</ul>
          </div>`
        : '';

    const readHtml = explanation.chartHowToRead
      ? `<div class="rm-explain-block"><strong>How to Read Changes</strong><p>${escapeHtml(explanation.chartHowToRead)}</p></div>`
      : '';

    const provCls =
      explanation.provenance === 'GENERAL_CONCEPT'
        ? 'rm-explain-prov--general'
        : explanation.provenance === 'ILLUSTRATIVE_EXAMPLE'
          ? 'rm-explain-prov--illustrative'
          : 'rm-explain-prov--active';
    const provTag = explanation.provenanceLabel
      ? `<div class="rm-explain-prov ${provCls}">
          <strong>${escapeHtml(explanation.provenanceLabel)}</strong>${explanation.mode ? ` · <span class="mono">${escapeHtml(explanation.mode)}</span>` : ''}${Number.isInteger(explanation.revision) ? ` · <span class="mono">rev ${explanation.revision}</span>` : ''}
        </div>`
      : '';
    const missingHtml = explanation.missingReason
      ? `<div class="rm-explain-block"><strong class="rm-explain-warn">Why No Active Result Is Shown</strong><p>${escapeHtml(explanation.missingReason)}</p></div>`
      : '';
    const metricsHtml =
      Array.isArray(explanation.metrics) && explanation.metrics.length
        ? `<div class="rm-explain-block"><strong>Active Values</strong><div class="pill-row" style="margin-top:4px;">${explanation.metrics.map((m) => `<span class="overlay-chip mono">${escapeHtml(m.label)}: ${escapeHtml(String(m.value))}${m.unit ? ` ${escapeHtml(m.unit)}` : ''}</span>`).join('')}</div></div>`
        : '';
    const nextTipHtml = explanation.nextExperimentTip
      ? `<div class="rm-explain-block"><strong>Explore Further</strong><p>${escapeHtml(explanation.nextExperimentTip)}</p></div>`
      : '';

    bodyEl.innerHTML = `
      ${provTag}
      <div class="callout ${tierCls}">
        <strong>${escapeHtml(explanation.accuracyLabel)}</strong> — ${escapeHtml(explanation.accuracyDescription)}
      </div>
      <div class="rm-explain-stack">
        ${missingHtml}
        <div class="rm-explain-block">
          <strong>What This Result Represents</strong>
          <p>${escapeHtml(explanation.represents)}</p>
        </div>
        <div class="rm-explain-block">
          <strong>Current Readout &amp; Unit</strong>
          <div class="mono rm-explain-val">${escapeHtml(explanation.formattedValue)} <span class="muted-note">(${escapeHtml(explanation.unit)})</span></div>
        </div>
        ${metricsHtml}
        <div class="rm-explain-block">
          <strong>Why This Magnitude / Shape Matters</strong>
          <p>${escapeHtml(explanation.magnitudeNote)}</p>
        </div>
        ${axesHtml}
        ${legendHtml}
        ${readHtml}
        ${nextTipHtml}
        <dl class="inspector-dl">
          <dt>Equation Used</dt><dd class="mono">${escapeHtml(explanation.equation)}</dd>
          <dt>Key Inputs</dt><dd>${escapeHtml(explanation.inputsUsed)}</dd>
          <dt>Assumptions</dt><dd>${escapeHtml(explanation.assumptions)}</dd>
          <dt>What This Does NOT Imply</dt><dd class="rm-explain-warn">${escapeHtml(explanation.doesNotImply)}</dd>
          <dt>Source</dt><dd>${escapeHtml(explanation.sourceRef)}</dd>
        </dl>
      </div>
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

  return { openScienceResult, openPlainExplanation, makeBadgeButton };
}

export function createToastController(el) {
  let timer = null;
  return function showToast(msg) {
    el.textContent = msg;
    el.classList.add('show');
    // Re-promote popover above any active <dialog>.showModal() top-layer backdrop when supported
    if (typeof el.showPopover === 'function') {
      try {
        el.hidePopover?.();
        el.showPopover();
      } catch {
        // Safe fallback for older WebViews or mock DOMs
      }
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      el.classList.remove('show');
      if (typeof el.hidePopover === 'function') {
        try {
          el.hidePopover();
        } catch {
          // Ignore already closed popover
        }
      }
    }, 2200);
  };
}
