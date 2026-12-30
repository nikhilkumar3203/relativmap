/**
 * RelativMap v9.2 — Reusable Premium Media Frame Component.
 * Renders bundled local WebP imagery with lazy decoding, explicit media-provenance badges
 * (REAL PHOTO / DATA MOSAIC / FALSE COLOR / SIM RENDER / ILLUSTRATION), attribution line,
 * and automatic honest fallback SVG when media is missing or fails to decode.
 * Zero external URLs.
 */

import { MEDIA_KIND_META, createMediaFallbackSpec } from '../core/assets/asset-registry.js';
import { escapeHtml } from './badges.js';

function buildFallbackSvgHtml(spec) {
  const accent = spec.colorHex || '#38BDF8';
  const cat = String(spec.category || 'object').toUpperCase().slice(0, 18);
  const title = String(spec.name || 'Object').slice(0, 28);
  return `
    <div class="rm-media-fallback" role="img" aria-label="Illustrative placeholder for ${escapeHtml(title)}">
      <svg viewBox="0 0 320 156" width="320" height="156" aria-hidden="true">
        <defs>
          <radialGradient id="rm-fb-g-${escapeHtml(spec.objectId.replace(/[^a-z0-9]/gi, ''))}" cx="50%" cy="46%" r="42%">
            <stop offset="0%" stop-color="${escapeHtml(accent)}" stop-opacity="0.48" />
            <stop offset="70%" stop-color="${escapeHtml(accent)}" stop-opacity="0.12" />
            <stop offset="100%" stop-color="#080B10" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="320" height="156" fill="#090E17" />
        <ellipse cx="160" cy="74" rx="116" ry="30" fill="none" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4,4" />
        <circle cx="160" cy="74" r="46" fill="url(#rm-fb-g-${escapeHtml(spec.objectId.replace(/[^a-z0-9]/gi, ''))})" />
        <circle cx="160" cy="74" r="24" fill="none" stroke="${escapeHtml(accent)}" stroke-opacity="0.72" stroke-width="1.6" />
        <circle cx="160" cy="74" r="10" fill="${escapeHtml(accent)}" fill-opacity="0.32" />
        <text x="160" y="128" fill="#E6EDF5" font-size="11" font-weight="700" text-anchor="middle">${escapeHtml(title)}</text>
        <text x="160" y="143" fill="#7A8CA3" font-size="8.5" font-family="ui-monospace, monospace" text-anchor="middle">${escapeHtml(cat)} &middot; SCHEMATIC PLACEHOLDER</text>
      </svg>
    </div>
  `;
}

/**
 * Generates HTML string for a provenance-tagged media frame.
 * Safe for both browser DOM and MockDOM. Call `attachMediaFallbacks(rootEl)` after mounting
 * so broken/missing WebP files gracefully fall back to the honest ILLUSTRATION schematic.
 */
export function renderMediaFrameHtml({
  asset = null,
  fallbackSpec = null,
  showCaption = true,
  compact = false,
  fitMode = 'cover',
  zoomable = false,
  alt = '',
} = {}) {
  const fb = fallbackSpec || createMediaFallbackSpec({
    objectId: asset?.objectId || asset?.id || 'object',
    name: alt || asset?.label || 'Celestial Object',
    category: asset?.role || 'object',
  });

  if (!asset || !asset.path) {
    const meta = MEDIA_KIND_META.ILLUSTRATION;
    return `
      <figure class="rm-media-frame ${compact ? 'rm-media-frame--compact' : ''}" data-media-kind="ILLUSTRATION" data-media-fallback="1">
        <div class="rm-media-stage">
          <span class="rm-media-badge rm-media-badge--visual">${escapeHtml(meta.label)}</span>
          ${buildFallbackSvgHtml(fb)}
        </div>
        ${showCaption ? `<figcaption class="rm-media-caption">${escapeHtml(fb.disclosure)}</figcaption>` : ''}
      </figure>
    `;
  }

  const meta = MEDIA_KIND_META[asset.mediaKind] || MEDIA_KIND_META.SCIENTIFIC_MOSAIC;
  const relPath = String(asset.path).replace(/^\.\//, '');
  const safeSrc = `./${relPath}`;
  const captionParts = [];
  if (asset.label) captionParts.push(asset.label);
  if (asset.attribution) captionParts.push(asset.attribution);
  if (asset.license) captionParts.push(`[${asset.license}]`);
  const captionText = captionParts.join(' · ') || meta.disclosure;
  const fitClass = fitMode === 'contain' ? 'rm-media-img--contain' : '';
  const zoomAttrs = zoomable ? ' data-rm-media-zoom="1" title="Tap to inspect fullscreen"' : '';

  return `
    <figure class="rm-media-frame ${compact ? 'rm-media-frame--compact' : ''}" data-media-kind="${escapeHtml(meta.id)}" data-media-id="${escapeHtml(asset.id || '')}" data-fallback-name="${escapeHtml(fb.name)}" data-fallback-color="${escapeHtml(fb.colorHex)}" data-fallback-cat="${escapeHtml(fb.category)}">
      <div class="rm-media-stage"${zoomAttrs}>
        <span class="rm-media-badge rm-media-badge--${escapeHtml(meta.tone)}">${escapeHtml(meta.label)}</span>
        <img class="rm-media-img ${fitClass}" src="${escapeHtml(safeSrc)}" alt="${escapeHtml(alt || asset.label || fb.name)}" loading="lazy" decoding="async" />
      </div>
      ${showCaption ? `<figcaption class="rm-media-caption">${escapeHtml(captionText)}</figcaption>` : ''}
    </figure>
  `;
}

/**
 * Wires non-destructive error handlers onto rendered `.rm-media-img` elements so any missing
 * or corrupt image cleanly degrades into an honest ILLUSTRATION schematic placeholder.
 */
export function attachMediaFallbacks(rootEl) {
  if (!rootEl?.querySelectorAll) return;
  for (const img of rootEl.querySelectorAll('.rm-media-img')) {
    img.addEventListener?.('error', () => {
      const fig = img.closest?.('.rm-media-frame') || img.parentElement?.parentElement;
      const stage = img.parentElement;
      if (!stage) return;
      const spec = createMediaFallbackSpec({
        objectId: fig?.getAttribute?.('data-media-id') || 'missing',
        name: fig?.getAttribute?.('data-fallback-name') || img.getAttribute?.('alt') || 'Object',
        category: fig?.getAttribute?.('data-fallback-cat') || 'object',
        colorHex: fig?.getAttribute?.('data-fallback-color') || '#38BDF8',
        reason: 'Bundled image unavailable or failed to decode — displaying schematic placeholder.',
      });
      if (fig?.setAttribute) {
        fig.setAttribute('data-media-kind', 'ILLUSTRATION');
        fig.setAttribute('data-media-fallback', '1');
      }
      stage.innerHTML = `<span class="rm-media-badge rm-media-badge--visual">${escapeHtml(MEDIA_KIND_META.ILLUSTRATION.label)}</span>${buildFallbackSvgHtml(spec)}`;
      const cap = fig?.querySelector?.('.rm-media-caption');
      if (cap) cap.textContent = spec.disclosure;
    }, { once: true });
  }
}
