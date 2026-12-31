/**
 * RelativMap TIMEFLOW / v9.2 Stage 9 — Interactive Cosmic Scale & Cross-Category Comparison Lab.
 * Zero external requests, offline SVG linear/log/cosmic-ladder diagrams, bundled hero media pair
 * with provenance badges & fallback schematics, physical intuition strip, live light-lag & closing
 * rate KPIs, side-by-side multi-category table, Observatory deep-space comparator, preset selector,
 * Swap A<->B, and cross-workspace bridges.
 */

import { escapeHtml } from './badges.js';
import { renderMediaFrameHtml, attachMediaFallbacks } from './media-card.js';
import { COMPARISON_PRESETS } from '../core/physics/timeflow-profiles.js';
import {
  DEEP_SPACE_PRESETS,
  buildScaleLadderComparison,
  compareStellarEntries,
  formatCosmicSpan,
} from '../core/physics/cosmic-scale-ladder.js';

const NA = '—';

const LADDER_DISPLAY_IDS = new Set([
  'iss',
  'bennu',
  'moon',
  'earth',
  'jupiter',
  'sun',
  'betelgeuse',
  'one-ly',
  'milky-way',
  'obs-universe',
]);

function fmtRatio(r) {
  if (typeof r !== 'number' || !Number.isFinite(r)) return NA;
  if (r === 1) return '1.00×';
  if (r >= 1000 || r < 1e-3) return `${r.toExponential(2)}×`;
  if (r >= 10) return `${r.toFixed(1)}×`;
  return `${r.toFixed(2)}×`;
}

function fmtCount(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return NA;
  if (n >= 1e9) return `${n.toExponential(2)}`;
  if (n >= 100) return Math.round(n).toLocaleString('en-US');
  if (n >= 10) return n.toFixed(1);
  return n.toFixed(2);
}

function fmtSigned(v, digits = 2, unit = '') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return NA;
  const sign = v >= 0 ? '+' : '';
  const body = Math.abs(v) >= 1000 ? v.toExponential(2) : v.toFixed(digits);
  return unit ? `${sign}${body} ${unit}` : `${sign}${body}`;
}

function fmtVal(v, digits = 3, unit = '') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'Not constrained';
  const abs = Math.abs(v);
  let body;
  if (abs >= 1e5 || (abs > 0 && abs < 1e-3)) body = v.toExponential(2);
  else if (abs >= 100) body = v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  else body = v.toFixed(digits);
  return unit ? `${body} ${unit}` : body;
}

function fmtLightSec(s, formatDuration) {
  if (typeof s !== 'number' || !Number.isFinite(s)) return NA;
  if (s < 1e-3) return `${(s * 1e6).toFixed(2)} µs`;
  if (s < 1) return `${(s * 1000).toFixed(2)} ms`;
  if (typeof formatDuration === 'function') return formatDuration(s);
  return `${s.toFixed(2)} s`;
}

function buildCompactMediaPairHtml(profileA, profileB, assetRegistry) {
  if (!assetRegistry || typeof assetRegistry.getPrimaryVisualForObject !== 'function') return '';
  const renderOne = (p) => {
    const oid = p.bodyId ?? p.id;
    const res = assetRegistry.getPrimaryVisualForObject(oid, {
      name: p.name,
      category: p.kind,
      colorHex: p.colorHex,
      reason: 'Schematic placeholder — no verified photo bundled.',
    });
    const asset = res?.isFallback ? null : res?.asset;
    const fb = res?.isFallback
      ? res
      : {
          objectId: oid,
          name: p.name,
          category: p.kind,
          colorHex: p.colorHex || '#38BDF8',
          disclosure: 'Schematic placeholder — no verified photo bundled.',
        };
    return renderMediaFrameHtml({
      asset,
      fallbackSpec: fb,
      showCaption: true,
      compact: true,
      fitMode: 'contain',
      alt: `${p.name} (${p.kind})`,
    });
  };
  return `<div class="tf-cmp-media-pair">${renderOne(profileA)}${renderOne(profileB)}</div>`;
}

function buildCosmicLadderSvg(cmpVal, { constants = null } = {}) {
  const { profileA: pA, profileB: pB, scaleGraphicSpec: sg } = cmpVal;
  const ladder = buildScaleLadderComparison(pA, pB, { constants });
  const colorA = sg.colorA || '#38BDF8';
  const colorB = sg.colorB || '#F59E0B';
  const x0 = 18;
  const x1 = 302;
  const spanX = x1 - x0;
  const axisY = 74;
  const toX = (pos) => x0 + Math.max(0, Math.min(1, pos)) * spanX;

  const tickPowers = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27];
  const tickLabels = ['1m', '1km', '1Mm', '1Gm', '1Tm', '1Pm', '1Em', '1Zm', '1Ym', '10²⁷m'];
  const ticksSvg = tickPowers
    .map((pw, idx) => {
      const tx = toX((pw - ladder.logMin) / (ladder.logMax - ladder.logMin));
      return `<line x1="${tx.toFixed(1)}" y1="${axisY - 4}" x2="${tx.toFixed(1)}" y2="${axisY + 4}" stroke="rgba(148,163,184,0.45)" stroke-width="1" />`
        + `<text x="${tx.toFixed(1)}" y="${axisY + 14}" fill="#64748B" font-size="6.4" text-anchor="${idx === 0 ? 'start' : idx === tickPowers.length - 1 ? 'end' : 'middle'}" font-family="ui-monospace, monospace">${tickLabels[idx]}</text>`;
    })
    .join('');

  let anchorIdx = 0;
  const anchorsSvg = ladder.anchors
    .filter((a) => LADDER_DISPLAY_IDS.has(a.id))
    .map((a) => {
      const ax = toX(a.pos);
      const isUp = anchorIdx % 2 === 0;
      anchorIdx += 1;
      const ly = isUp ? axisY - 12 : axisY + 25;
      return `<path d="M${ax.toFixed(1)},${axisY - 2.6} L${(ax + 2.6).toFixed(1)},${axisY} L${ax.toFixed(1)},${axisY + 2.6} L${(ax - 2.6).toFixed(1)},${axisY} Z" fill="rgba(148,163,184,0.68)" />`
        + `<text x="${ax.toFixed(1)}" y="${ly}" fill="#94A3B8" font-size="6.1" text-anchor="middle">${escapeHtml(a.label)}</text>`;
    })
    .join('');

  const pinASvg = ladder.pinA.pos !== null
    ? (() => {
        const px = toX(ladder.pinA.pos);
        const align = px < 58 ? 'start' : px > 262 ? 'end' : 'middle';
        return `<line x1="${px.toFixed(1)}" y1="${axisY}" x2="${px.toFixed(1)}" y2="42" stroke="${escapeHtml(colorA)}" stroke-width="1.6" />`
          + `<circle cx="${px.toFixed(1)}" cy="${axisY}" r="4.2" fill="${escapeHtml(colorA)}" stroke="#E6EDF5" stroke-width="1" />`
          + `<text x="${px.toFixed(1)}" y="34" fill="${escapeHtml(colorA)}" font-size="8" font-weight="700" text-anchor="${align}">${escapeHtml(pA.name.slice(0, 12))} (${escapeHtml(ladder.pinA.formattedSpan)})</text>`;
      })()
    : '';

  const pinBSvg = ladder.pinB.pos !== null
    ? (() => {
        const px = toX(ladder.pinB.pos);
        const align = px < 58 ? 'start' : px > 262 ? 'end' : 'middle';
        return `<line x1="${px.toFixed(1)}" y1="${axisY}" x2="${px.toFixed(1)}" y2="108" stroke="${escapeHtml(colorB)}" stroke-width="1.6" />`
          + `<circle cx="${px.toFixed(1)}" cy="${axisY}" r="4.2" fill="${escapeHtml(colorB)}" stroke="#E6EDF5" stroke-width="1" />`
          + `<text x="${px.toFixed(1)}" y="119" fill="${escapeHtml(colorB)}" font-size="8" font-weight="700" text-anchor="${align}">${escapeHtml(pB.name.slice(0, 12))} (${escapeHtml(ladder.pinB.formattedSpan)})</text>`;
      })()
    : '';

  let bracketSvg = '';
  if (ladder.pinA.pos !== null && ladder.pinB.pos !== null) {
    const xA = toX(ladder.pinA.pos);
    const xB = toX(ladder.pinB.pos);
    const xMin = Math.min(xA, xB);
    const xMax = Math.max(xA, xB);
    const mid = (xMin + xMax) / 2;
    const oom = ladder.ordersOfMagnitude !== null ? ladder.ordersOfMagnitude.toFixed(2) : '0.00';
    bracketSvg = `<line x1="${xMin.toFixed(1)}" y1="46" x2="${xMax.toFixed(1)}" y2="46" stroke="#2DD4BF" stroke-width="1.1" stroke-dasharray="3,2" />`
      + `<text x="${mid.toFixed(1)}" y="21" fill="#2DD4BF" font-size="7.2" text-anchor="middle" font-family="ui-monospace, monospace">&Delta; = ${escapeHtml(oom)} orders of magnitude (10^${escapeHtml(oom)}&times;)</text>`;
  }

  return `
    <svg class="tf-info-svg" viewBox="0 0 320 144" role="img" aria-label="Cosmic logarithmic scale ladder comparing ${escapeHtml(pA.name)} and ${escapeHtml(pB.name)} across 27 orders of magnitude">
      <rect x="2" y="2" width="316" height="140" rx="8" fill="#0B1220" stroke="rgba(148,163,184,0.22)" />
      <text x="12" y="13" fill="#CBD5E1" font-size="8.2" font-weight="700">COSMIC SCALE LADDER (LOG10 · 1 m &rarr; 10²⁷ m Observable Universe)</text>
      ${bracketSvg}
      <line x1="${x0}" y1="${axisY}" x2="${x1}" y2="${axisY}" stroke="rgba(226,232,240,0.45)" stroke-width="1.6" />
      ${ticksSvg}
      ${anchorsSvg}
      ${pinASvg}
      ${pinBSvg}
      <text x="160" y="135" fill="#7A8CA3" font-size="7.1" text-anchor="middle">${escapeHtml(ladder.note)}</text>
    </svg>
  `;
}

/**
 * Generates deterministic offline SVG comparing Linear Radii (with sub-pixel disclosure),
 * Log-10 Radii + Instant Light-Time Separation vector, or Cosmic Scale Ladder (1 m -> 10^27 m).
 */
export function buildComparisonScaleSvg(cmpVal, scaleMode = 'linear', extra = {}) {
  if (scaleMode === 'ladder') {
    return buildCosmicLadderSvg(cmpVal, extra);
  }
  const { profileA: pA, profileB: pB, scaleGraphicSpec: sg, liveGeometry: lg, ratiosAtoB: r } = cmpVal;
  const colorA = sg.colorA || '#38BDF8';
  const colorB = sg.colorB || '#F59E0B';
  const maxR = 40;

  if (scaleMode === 'log') {
    const barW = 210;
    const wA = Math.max(8, Math.round(sg.logFracA * barW));
    const wB = Math.max(8, Math.round(sg.logFracB * barW));
    const lagLabel = lg.separation_AU !== null ? `d = ${lg.separation_AU < 0.01 ? `${lg.separation_km.toFixed(0)} km` : `${lg.separation_AU.toFixed(4)} AU`} · ${lg.radialStatus}` : 'Live separation';
    return `
      <svg class="tf-info-svg" viewBox="0 0 320 120" role="img" aria-label="Logarithmic radius comparison between ${escapeHtml(pA.name)} and ${escapeHtml(pB.name)}">
        <rect x="2" y="2" width="316" height="116" rx="8" fill="#0B1220" stroke="rgba(148,163,184,0.22)" />
        <text x="12" y="17" fill="#CBD5E1" font-size="9" font-weight="700">LOG10 RADIUS COMPARISON (spans spacecraft to stellar scales)</text>
        <text x="12" y="38" fill="#E2E8F0" font-size="9.5">${escapeHtml(pA.name.slice(0, 14))}</text>
        <rect x="96" y="28" width="${wA}" height="14" rx="4" fill="${escapeHtml(colorA)}" fill-opacity="0.85" />
        <text x="12" y="64" fill="#E2E8F0" font-size="9.5">${escapeHtml(pB.name.slice(0, 14))}</text>
        <rect x="96" y="54" width="${wB}" height="14" rx="4" fill="${escapeHtml(colorB)}" fill-opacity="0.85" />
        <line x1="28" y1="88" x2="292" y2="88" stroke="#2DD4BF" stroke-width="1.4" stroke-dasharray="4,3" />
        <circle cx="28" cy="88" r="5" fill="${escapeHtml(colorA)}" />
        <circle cx="292" cy="88" r="5" fill="${escapeHtml(colorB)}" />
        <text x="160" y="106" fill="#94A3B8" font-size="8.5" text-anchor="middle">${escapeHtml(lagLabel)}</text>
      </svg>
    `;
  }

  // Linear disk comparison
  const rPxA = sg.linearFracA * maxR;
  const rPxB = sg.linearFracB * maxR;
  const subA = rPxA < 0.7;
  const subB = rPxB < 0.7;
  const note = sg.extremeRatio
    ? `Linear R ratio = ${fmtRatio(r.radius)} (smaller body sits sub-pixel; switch to Log Bars or Cosmic Ladder)`
    : `True Linear Radius Ratio A / B = ${fmtRatio(r.radius)}`;

  return `
    <svg class="tf-info-svg" viewBox="0 0 320 120" role="img" aria-label="Linear disk size comparison between ${escapeHtml(pA.name)} and ${escapeHtml(pB.name)}">
      <rect x="2" y="2" width="316" height="116" rx="8" fill="#0B1220" stroke="rgba(148,163,184,0.22)" />
      <text x="12" y="17" fill="#CBD5E1" font-size="9" font-weight="700">TRUE LINEAR RADIUS SCALE (1:1 relative diameters)</text>
      <circle cx="88" cy="60" r="${Math.max(1.2, rPxA).toFixed(2)}" fill="${escapeHtml(colorA)}" fill-opacity="${subA ? '0.95' : '0.88'}" stroke="#E2E8F0" stroke-width="${subA ? '0.8' : '1'}" />
      ${subA ? '<circle cx="88" cy="60" r="8" fill="none" stroke="#2DD4BF" stroke-dasharray="2,2" stroke-width="0.9" />' : ''}
      <text x="88" y="106" fill="#E2E8F0" font-size="9" text-anchor="middle">${escapeHtml(pA.name.slice(0, 16))}${subA ? ' (<0.7 px)' : ''}</text>
      <circle cx="232" cy="60" r="${Math.max(1.2, rPxB).toFixed(2)}" fill="${escapeHtml(colorB)}" fill-opacity="${subB ? '0.95' : '0.88'}" stroke="#E2E8F0" stroke-width="${subB ? '0.8' : '1'}" />
      ${subB ? '<circle cx="232" cy="60" r="8" fill="none" stroke="#F59E0B" stroke-dasharray="2,2" stroke-width="0.9" />' : ''}
      <text x="232" y="106" fill="#E2E8F0" font-size="9" text-anchor="middle">${escapeHtml(pB.name.slice(0, 16))}${subB ? ' (<0.7 px)' : ''}</text>
      <text x="160" y="115" fill="#94A3B8" font-size="8" text-anchor="middle">${escapeHtml(note)}</text>
    </svg>
  `;
}

function buildIntuitionStripHtml(ladder, formatDuration) {
  const oomTxt = ladder.ordersOfMagnitude !== null ? `${ladder.ordersOfMagnitude.toFixed(2)} dex` : NA;
  const volMain = ladder.volumeFitCount !== null ? `~${fmtCount(ladder.volumeFitCount)}×` : NA;
  const volSub = ladder.volumeFitCount !== null
    ? (ladder.bothNaturalBodies
        ? `${ladder.smallerName}s fit in ${ladder.largerName}`
        : 'Eq. sphere radius ratio (spacecraft)')
    : 'Radius unmeasured';

  const wtMain = ladder.weightOnB_kg !== null
    ? `${ladder.weightOnB_kg >= 100 ? ladder.weightOnB_kg.toFixed(1) : ladder.weightOnB_kg.toFixed(2)} kg`
    : NA;
  const wtSub = ladder.weightOnA_kg !== null
    ? `100 kg Earth → A: ${ladder.weightOnA_kg.toFixed(ladder.weightOnA_kg >= 100 ? 1 : 2)} kg`
    : 'A gravity not constrained';

  const crossA = fmtLightSec(ladder.lightCrossA_s, formatDuration);
  const crossB = fmtLightSec(ladder.lightCrossB_s, formatDuration);
  const rsNote = ladder.schwarzschildA_m !== null
    ? `r_s(A): ${formatCosmicSpan(ladder.schwarzschildA_m)}`
    : 'Mass unmeasured';

  return `
    <div class="tf-cmp-intuition-grid" id="tf-cmp-intuition">
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Scale Gap (Log10)</span></div>
        <div class="metric-value sr mono" style="font-size:12px;">${escapeHtml(oomTxt)}</div>
        <div class="metric-sub mono">${escapeHtml(ladder.pinA.formattedSpan)} vs ${escapeHtml(ladder.pinB.formattedSpan)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Volume Fit (R³)</span></div>
        <div class="metric-value exact mono" style="font-size:12px;">${escapeHtml(volMain)}</div>
        <div class="metric-sub">${escapeHtml(volSub)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">100 kg Weight on B</span></div>
        <div class="metric-value gr mono" style="font-size:12px;">${escapeHtml(wtMain)}</div>
        <div class="metric-sub mono">${escapeHtml(wtSub)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-top"><span class="metric-label">Light-Cross (2R/c)</span></div>
        <div class="metric-value mono" style="font-size:11px;">A: ${escapeHtml(crossA)} · B: ${escapeHtml(crossB)}</div>
        <div class="metric-sub mono">${escapeHtml(rsNote)}</div>
      </div>
    </div>
  `;
}

function buildDeepSpaceSectionHtml({ celestialIndex, constants, deepIdA, deepIdB, deepOpen, formatDuration }) {
  if (!celestialIndex || typeof celestialIndex.listAll !== 'function') return '';
  const candidates = celestialIndex
    .listAll()
    .filter((r) => ['star', 'galaxy', 'extreme', 'planet'].includes(r.category))
    .slice(0, 80);
  if (candidates.length < 2) return '';

  const opts = (selId) =>
    candidates
      .map(
        (r) =>
          `<option value="${escapeHtml(r.id)}"${r.id === selId ? ' selected' : ''}>${escapeHtml(r.name)} [${escapeHtml(r.category)}]</option>`,
      )
      .join('');

  const deepRes = compareStellarEntries(deepIdA, deepIdB, { celestialIndex, constants });
  const dv = deepRes?.value ?? null;
  const presets = DEEP_SPACE_PRESETS.map(
    (p) =>
      `<button type="button" class="pill-btn ${p.idA === deepIdA && p.idB === deepIdB ? 'active active-sr' : ''}" data-tfcmp-deep-preset="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`,
  ).join('');

  const tableHtml = dv
    ? `
      <div class="muted-note" style="font-size:11px;">${escapeHtml(dv.disclosure)}</div>
      <div class="matrix-table-wrap">
        <table class="matrix-table">
          <thead>
            <tr>
              <th>Catalog Property</th>
              <th>${escapeHtml(dv.a.name)}</th>
              <th>Ratio A/B</th>
              <th>${escapeHtml(dv.b.name)}</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Category / Class</strong></td><td>${escapeHtml(dv.a.classification)}</td><td class="mono">—</td><td>${escapeHtml(dv.b.classification)}</td></tr>
            <tr><td><strong>Char. Span / Radius</strong></td><td class="mono">${escapeHtml(dv.a.formattedSpan)} <span class="muted-note">(${escapeHtml(dv.a.spanLabel)})</span></td><td class="mono" style="color:var(--color-sr);">${escapeHtml(fmtRatio(dv.ratiosAtoB.radius))}</td><td class="mono">${escapeHtml(dv.b.formattedSpan)} <span class="muted-note">(${escapeHtml(dv.b.spanLabel)})</span></td></tr>
            <tr><td><strong>Mass (M&#9737;)</strong></td><td class="mono">${escapeHtml(dv.a.mass_solar !== null ? fmtVal(dv.a.mass_solar, 3, 'M☉') : 'Not constrained')}</td><td class="mono" style="color:var(--color-sr);">${escapeHtml(fmtRatio(dv.ratiosAtoB.mass))}</td><td class="mono">${escapeHtml(dv.b.mass_solar !== null ? fmtVal(dv.b.mass_solar, 3, 'M☉') : 'Not constrained')}</td></tr>
            <tr><td><strong>Luminosity (L&#9737;)</strong></td><td class="mono">${escapeHtml(dv.a.luminosity_solar !== null ? fmtVal(dv.a.luminosity_solar, 3, 'L☉') : '—')}</td><td class="mono" style="color:var(--color-sr);">${escapeHtml(fmtRatio(dv.ratiosAtoB.luminosity))}</td><td class="mono">${escapeHtml(dv.b.luminosity_solar !== null ? fmtVal(dv.b.luminosity_solar, 3, 'L☉') : '—')}</td></tr>
            <tr><td><strong>Effective Temp (K)</strong></td><td class="mono">${escapeHtml(dv.a.teff_K !== null ? `${Math.round(dv.a.teff_K)} K` : '—')}</td><td class="mono" style="color:var(--color-sr);">${escapeHtml(fmtRatio(dv.ratiosAtoB.teff))}</td><td class="mono">${escapeHtml(dv.b.teff_K !== null ? `${Math.round(dv.b.teff_K)} K` : '—')}</td></tr>
            <tr><td><strong>Light-Cross (2R/c)</strong></td><td class="mono">${escapeHtml(fmtLightSec(dv.a.lightCross_s, formatDuration))}</td><td class="mono" style="color:var(--color-sr);">${escapeHtml(dv.ordersOfMagnitude !== null ? `10^${dv.ordersOfMagnitude.toFixed(2)}` : '—')}</td><td class="mono">${escapeHtml(fmtLightSec(dv.b.lightCross_s, formatDuration))}</td></tr>
            <tr><td><strong>Quality Tag</strong></td><td class="mono">${escapeHtml(dv.a.qualityTag)}</td><td class="mono">—</td><td class="mono">${escapeHtml(dv.b.qualityTag)}</td></tr>
          </tbody>
        </table>
      </div>
    `
    : '<p class="muted-note">Select two Observatory catalog entries to compare stellar or galactic scales.</p>';

  return `
    <details class="tf-cmp-deep-card" id="tf-cmp-deep-details"${deepOpen ? ' open' : ''}>
      <summary class="tf-cmp-deep-summary">
        <span>Deep-Space &amp; Stellar Scale Comparator (Observatory)</span>
        <span class="badge-chip">${escapeHtml(dv?.ordersOfMagnitude !== null && dv?.ordersOfMagnitude !== undefined ? `Δ ${dv.ordersOfMagnitude.toFixed(1)} dex` : 'Catalog')}</span>
      </summary>
      <div class="tf-cmp-deep-body">
        <ul class="guide-points">
          <li><strong>Stars, Galaxies &amp; Black Holes:</strong> compare Observatory entries across radii, masses, and luminosities; black hole sizes show the non-spinning Schwarzschild horizon (<span class="mono">r_s = 2GM/c²</span>) because photospheres do not apply.</li>
        </ul>
        <div class="tf-cmp-deep-pickers">
          <select id="tf-cmp-deep-a" aria-label="Deep-Space Object A">${opts(deepIdA)}</select>
          <select id="tf-cmp-deep-b" aria-label="Deep-Space Object B">${opts(deepIdB)}</select>
        </div>
        <div class="pill-row">${presets}</div>
        ${tableHtml}
      </div>
    </details>
  `;
}

export function createTimeflowCompareDialog({
  hostDocument = null,
  inspector = null,
  assetRegistry = null,
  celestialIndex = null,
  constants = null,
  formatDuration = (s) => `${s.toFixed(2)} s`,
  getCatalog = () => [],
  onPairChange = null,
  onLinkPair3D = null,
  onOpenInfo = null,
  onBridgeTransit = null,
} = {}) {
  const doc = hostDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.body) return null;

  const existing = doc.getElementById?.('tf-compare-dialog');
  if (existing) existing.remove?.();

  const dialogEl = doc.createElement('dialog');
  dialogEl.id = 'tf-compare-dialog';
  dialogEl.className = 'manual-dialog tf-compare-dialog';
  dialogEl.setAttribute('aria-labelledby', 'tf-compare-title');
  doc.body.appendChild(dialogEl);

  let isOpen = false;
  let idA = 'earth';
  let idB = 'mars';
  let graphicScale = 'linear'; // 'linear' | 'log' | 'ladder'
  let deepIdA = 'sun';
  let deepIdB = 'betelgeuse';
  let deepOpen = false;
  let latestCmpRes = null;
  let renderedCatalogSig = '';
  let renderedStaticKey = '';

  function close() {
    isOpen = false;
    dialogEl.close?.();
  }

  function render() {
    if (!isOpen || !latestCmpRes?.value) return;
    const c = latestCmpRes.value;
    const pA = c.profileA;
    const pB = c.profileB;
    const phA = pA.physicalProperties;
    const phB = pB.physicalProperties;
    const obA = pA.orbitalDynamics;
    const obB = pB.orbitalDynamics;
    const rlA = pA.timeRelativity;
    const rlB = pB.timeRelativity;
    const r = c.ratiosAtoB;
    const d = c.deltasAminusB;
    const lg = c.liveGeometry;

    const catalog = getCatalog();
    const catSig = catalog.map((b) => b.id).join(',');
    const optionsFor = (selId) =>
      catalog
        .map(
          (b) =>
            `<option value="${escapeHtml(b.id)}"${b.id === selId ? ' selected' : ''}>${escapeHtml(b.name)} [${escapeHtml(b.kind)}]</option>`,
        )
        .join('');

    const presetHtml = COMPARISON_PRESETS.map(
      (pr) =>
        `<button type="button" class="pill-btn ${pr.idA === idA && pr.idB === idB ? 'active active-sr' : ''}" data-tfcmp-preset="${escapeHtml(pr.id)}">${escapeHtml(pr.label)}</button>`,
    ).join('');

    // Build fixed header & <select> controls only when unmounted or catalog changed so native pickers never close on ticks
    if (!dialogEl.querySelector('#tf-cmp-body') || renderedCatalogSig !== catSig) {
      dialogEl.innerHTML = `
        <div class="manual-header">
          <div class="manual-title-wrap">
            <h2 id="tf-compare-title" class="manual-title">Object Comparison Lab</h2>
            <span class="overlay-chip sr" id="tf-cmp-pair-chip">${escapeHtml(pA.name)} &harr; ${escapeHtml(pB.name)}</span>
            <span id="tf-cmp-badge-host"></span>
          </div>
          <button id="tf-cmp-close-btn" class="btn btn-sm" type="button">Close</button>
        </div>
        <div class="manual-controls tf-info-controls">
          <ul class="guide-points">
            <li><strong>Cross-Category Object Comparison:</strong> pair any two Solar System planets, moons, dwarfs, asteroids, comets, or spacecraft; tap <em>Swap</em> to invert <span class="mono">A / B</span> ratios, or choose <em>Cosmic Ladder</em> to see both bodies placed from <span class="mono">1 m</span> to the observable universe.</li>
          </ul>
          <div class="tf-cmp-picker-row">
            <select id="tf-cmp-select-a" aria-label="Comparison Object A">${optionsFor(idA)}</select>
            <button id="tf-cmp-swap-btn" class="btn btn-sm btn-sr" type="button" aria-label="Swap Comparison Objects">&harr; Swap</button>
            <select id="tf-cmp-select-b" aria-label="Comparison Object B">${optionsFor(idB)}</select>
          </div>
          <div class="pill-row" id="tf-cmp-presets" style="margin-top:6px;">
            ${presetHtml}
          </div>
        </div>
        <div class="manual-body tf-info-body" id="tf-cmp-body"></div>
      `;

      dialogEl.querySelector('#tf-cmp-close-btn')?.addEventListener('click', close);

      const selAEl = dialogEl.querySelector('#tf-cmp-select-a');
      const selBEl = dialogEl.querySelector('#tf-cmp-select-b');
      selAEl?.addEventListener('change', () => {
        idA = selAEl.value;
        onPairChange?.(idA, idB);
      });
      selBEl?.addEventListener('change', () => {
        idB = selBEl.value;
        onPairChange?.(idA, idB);
      });

      dialogEl.querySelector('#tf-cmp-swap-btn')?.addEventListener('click', () => {
        const tmp = idA;
        idA = idB;
        idB = tmp;
        onPairChange?.(idA, idB);
      });

      for (const pBtn of dialogEl.querySelectorAll('[data-tfcmp-preset]')) {
        pBtn.addEventListener('click', () => {
          const pr = COMPARISON_PRESETS.find((x) => x.id === pBtn.dataset.tfcmpPreset);
          if (!pr) return;
          idA = pr.idA;
          idB = pr.idB;
          onPairChange?.(idA, idB);
        });
      }
      renderedCatalogSig = catSig;
    }

    const pairChipEl = dialogEl.querySelector('#tf-cmp-pair-chip');
    if (pairChipEl) pairChipEl.textContent = `${pA.name} ↔ ${pB.name}`;
    const selAEl = dialogEl.querySelector('#tf-cmp-select-a');
    const selBEl = dialogEl.querySelector('#tf-cmp-select-b');
    if (selAEl && selAEl.value !== idA) selAEl.value = idA;
    if (selBEl && selBEl.value !== idB) selBEl.value = idB;
    for (const pBtn of dialogEl.querySelectorAll('[data-tfcmp-preset]')) {
      const pr = COMPARISON_PRESETS.find((x) => x.id === pBtn.dataset.tfcmpPreset);
      const isActive = Boolean(pr && pr.idA === idA && pr.idB === idB);
      pBtn.className = `pill-btn ${isActive ? 'active active-sr' : ''}`;
    }

    const badgeHost = dialogEl.querySelector('#tf-cmp-badge-host');
    if (badgeHost && inspector?.makeBadgeButton) {
      badgeHost.innerHTML = '';
      badgeHost.appendChild(inspector.makeBadgeButton(latestCmpRes, `${pA.name} vs ${pB.name} Comparison`));
    }

    const ladder = buildScaleLadderComparison(pA, pB, { constants });
    const rows = [
      ['Category', pA.kind, '—', pB.kind],
      ['Mean Radius', fmtVal(phA.radius_km, 2, 'km'), fmtRatio(r.radius), fmtVal(phB.radius_km, 2, 'km')],
      ['Surface Area Ratio', '1 : —', fmtRatio(r.surfaceArea), phA.radius_km && phB.radius_km ? 'R² scaled' : NA],
      ['Volume Ratio', '1 : —', fmtRatio(r.volume), phA.radius_km && phB.radius_km ? 'R³ scaled' : NA],
      ['Mass', phA.mass_kg !== null ? `${phA.mass_kg.toExponential(3)} kg` : 'Not constrained', fmtRatio(r.mass), phB.mass_kg !== null ? `${phB.mass_kg.toExponential(3)} kg` : 'Not constrained'],
      ['Mean Density', fmtVal(phA.meanDensity_kgm3 !== null ? phA.meanDensity_kgm3 / 1000 : null, 3, 'g/cm³'), fmtRatio(r.density), fmtVal(phB.meanDensity_kgm3 !== null ? phB.meanDensity_kgm3 / 1000 : null, 3, 'g/cm³')],
      ['Surface Gravity', fmtVal(phA.surfaceGravity_ms2, 2, 'm/s²'), fmtRatio(r.surfaceGravity), fmtVal(phB.surfaceGravity_ms2, 2, 'm/s²')],
      ['Escape Speed', fmtVal(phA.escapeVelocity_kms, 3, 'km/s'), fmtRatio(r.escapeSpeed), fmtVal(phB.escapeVelocity_kms, 3, 'km/s')],
      ['Axial Tilt', fmtVal(phA.axialTilt_deg, 2, '°'), fmtSigned(d.axialTilt_deg, 2, '°'), fmtVal(phB.axialTilt_deg, 2, '°')],
      ['Semi-Major Axis a', fmtVal(obA.semiMajor_AU, 4, 'AU'), fmtRatio(r.semiMajorAxis), fmtVal(obB.semiMajor_AU, 4, 'AU')],
      ['Eccentricity e', fmtVal(obA.eccentricity, 4), fmtSigned(d.eccentricity, 4), fmtVal(obB.eccentricity, 4)],
      ['Inclination i', fmtVal(obA.inclination_deg, 2, '°'), fmtSigned(d.inclination_deg, 2, '°'), fmtVal(obB.inclination_deg, 2, '°')],
      ['Live Helio Distance', fmtVal(obA.helioDist_AU, 4, 'AU'), fmtRatio(r.helioDistance), fmtVal(obB.helioDist_AU, 4, 'AU')],
      ['Live Speed v', fmtVal(obA.speed_kms, 2, 'km/s'), `${fmtRatio(r.orbitalSpeed)} (${fmtSigned(d.orbitalSpeed_kms, 2, 'km/s')})`, fmtVal(obB.speed_kms, 2, 'km/s')],
      ['Solar Flux S(r)', fmtVal(rlA.solarIrradiance_Wm2, 1, 'W/m²'), fmtRatio(r.solarIrradiance), fmtVal(rlB.solarIrradiance_Wm2, 1, 'W/m²')],
      ['Orbital Clock Rate', rlA.orbitalClockOffset_usPerDay !== null ? `${rlA.orbitalClockOffset_usPerDay.toFixed(2)} us/d` : 'Solar Anchor', fmtSigned(d.clockOffset_usPerDay, 2, 'us/d'), rlB.orbitalClockOffset_usPerDay !== null ? `${rlB.orbitalClockOffset_usPerDay.toFixed(2)} us/d` : 'Solar Anchor'],
      ['Host / Primary', obA.parentName, '—', obB.parentName],
    ];

    const bodyEl = dialogEl.querySelector('#tf-cmp-body');
    const staticKey = `${idA}|${idB}|${graphicScale}|${deepIdA}|${deepIdB}|${deepOpen ? 1 : 0}`;
    const prevScroll = staticKey === renderedStaticKey ? (bodyEl?.scrollTop || 0) : 0;

    if (bodyEl) {
      const mediaPairHtml = buildCompactMediaPairHtml(pA, pB, assetRegistry);
      const deepSectionHtml = buildDeepSpaceSectionHtml({
        celestialIndex,
        constants,
        deepIdA,
        deepIdB,
        deepOpen,
        formatDuration,
      });

      bodyEl.innerHTML = `
        ${mediaPairHtml}
        <ul class="guide-points">
          <li><strong>Scale Modes:</strong> <em>Linear 1:1</em> keeps true diameter ratios (sub-pixel bodies stay flagged); <em>Log10 Size Bars</em> compares extreme sizes side-by-side; <em>Cosmic Ladder</em> places both on a 27-order axis from <span class="mono">1 m</span> to the observable universe.</li>
        </ul>
        <div class="btn-row" style="justify-content:space-between;align-items:center;">
          <div class="btn-row">
            <button type="button" class="pill-btn ${graphicScale === 'linear' ? 'active' : ''}" data-tfcmpscale="linear">Linear 1:1 Radii</button>
            <button type="button" class="pill-btn ${graphicScale === 'log' ? 'active active-sr' : ''}" data-tfcmpscale="log">Log10 Size Bars</button>
            <button type="button" class="pill-btn ${graphicScale === 'ladder' ? 'active active-gr' : ''}" data-tfcmpscale="ladder">Cosmic Ladder (Log10)</button>
          </div>
          <span class="muted-note mono">${escapeHtml(c.epochLabel ?? '')}</span>
        </div>
        ${buildComparisonScaleSvg(c, graphicScale, { constants })}
        ${buildIntuitionStripHtml(ladder, formatDuration)}
        <div class="metric-grid cols-3">
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Live 3D Separation</span></div>
            <div class="metric-value exact mono" style="font-size:12px;">${lg.separation_AU !== null ? (lg.separation_AU < 0.01 ? `${lg.separation_km.toFixed(0)} km` : `${lg.separation_AU.toFixed(4)} AU`) : NA}</div>
            <div class="metric-sub mono">${lg.separation_km !== null ? `${lg.separation_km.toExponential(2)} km` : ''}</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">1-Way / 2-Way Light Lag</span></div>
            <div class="metric-value sr mono" style="font-size:12px;">${lg.oneWayLight_s !== null ? formatDuration(lg.oneWayLight_s) : NA}</div>
            <div class="metric-sub mono">Ping: ${lg.roundTripLight_s !== null ? formatDuration(lg.roundTripLight_s) : NA}</div>
          </div>
          <div class="metric-box">
            <div class="metric-top"><span class="metric-label">Relative Speed &amp; Closing</span></div>
            <div class="metric-value gr mono" style="font-size:12px;">${lg.relSpeedVector_kms !== null ? `${lg.relSpeedVector_kms.toFixed(2)} km/s` : NA}</div>
            <div class="metric-sub mono">${lg.radialRate_kms !== null ? `${lg.radialRate_kms >= 0 ? '+' : ''}${lg.radialRate_kms.toFixed(2)} km/s · ${escapeHtml(lg.radialStatus)}` : escapeHtml(lg.radialStatus)}</div>
          </div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-primary" id="tf-cmp-link-btn">Link A &harr; B Beam in 3D</button>
          <button type="button" class="btn btn-sm" id="tf-cmp-transit-btn">&rarr; Send Lag to Transit</button>
          <button type="button" class="btn btn-sm" id="tf-cmp-info-a">${escapeHtml(pA.name)} Info</button>
          <button type="button" class="btn btn-sm" id="tf-cmp-info-b">${escapeHtml(pB.name)} Info</button>
        </div>
        <div class="matrix-table-wrap">
          <table class="matrix-table">
            <thead>
              <tr>
                <th>Property</th>
                <th>${escapeHtml(pA.name)}</th>
                <th>Ratio (A/B) / &Delta;</th>
                <th>${escapeHtml(pB.name)}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  ([lbl, valA, ratioTxt, valB]) =>
                    `<tr><td><strong>${escapeHtml(lbl)}</strong></td><td class="mono">${escapeHtml(valA)}</td><td class="mono" style="color:var(--color-sr);">${escapeHtml(ratioTxt)}</td><td class="mono">${escapeHtml(valB)}</td></tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
        ${deepSectionHtml}
      `;

      attachMediaFallbacks(bodyEl);

      for (const sBtn of bodyEl.querySelectorAll('[data-tfcmpscale]')) {
        sBtn.addEventListener('click', () => {
          graphicScale = sBtn.dataset.tfcmpscale;
          render();
        });
      }

      const deepDet = bodyEl.querySelector('#tf-cmp-deep-details');
      deepDet?.addEventListener('toggle', () => {
        deepOpen = Boolean(deepDet.open);
      });
      const deepAEl = bodyEl.querySelector('#tf-cmp-deep-a');
      const deepBEl = bodyEl.querySelector('#tf-cmp-deep-b');
      deepAEl?.addEventListener('change', () => {
        deepIdA = deepAEl.value;
        deepOpen = true;
        render();
      });
      deepBEl?.addEventListener('change', () => {
        deepIdB = deepBEl.value;
        deepOpen = true;
        render();
      });
      for (const dpBtn of bodyEl.querySelectorAll('[data-tfcmp-deep-preset]')) {
        dpBtn.addEventListener('click', () => {
          const pr = DEEP_SPACE_PRESETS.find((x) => x.id === dpBtn.dataset.tfcmpDeepPreset);
          if (!pr) return;
          deepIdA = pr.idA;
          deepIdB = pr.idB;
          deepOpen = true;
          render();
        });
      }

      bodyEl.querySelector('#tf-cmp-link-btn')?.addEventListener('click', () => {
        close();
        onLinkPair3D?.(idA, idB);
      });
      bodyEl.querySelector('#tf-cmp-transit-btn')?.addEventListener('click', () => {
        close();
        onBridgeTransit?.(latestCmpRes.value);
      });
      bodyEl.querySelector('#tf-cmp-info-a')?.addEventListener('click', () => {
        close();
        onOpenInfo?.(idA);
      });
      bodyEl.querySelector('#tf-cmp-info-b')?.addEventListener('click', () => {
        close();
        onOpenInfo?.(idB);
      });
      bodyEl.scrollTop = prevScroll;
      renderedStaticKey = staticKey;
    }
  }

  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) close();
  });
  dialogEl.addEventListener('close', () => {
    isOpen = false;
  });

  return {
    open(cmpResult) {
      if (!cmpResult?.value) return;
      idA = cmpResult.value.idA;
      idB = cmpResult.value.idB;
      latestCmpRes = cmpResult;
      renderedCatalogSig = '';
      renderedStaticKey = '';
      isOpen = true;
      render();
      dialogEl.showModal?.();
    },
    update(cmpResult) {
      if (!isOpen || !cmpResult?.value) return;
      idA = cmpResult.value.idA;
      idB = cmpResult.value.idB;
      latestCmpRes = cmpResult;
      render();
    },
    setGraphicScale(mode) {
      if (mode === 'linear' || mode === 'log' || mode === 'ladder') {
        graphicScale = mode;
        render();
      }
    },
    close,
    isOpen: () => isOpen,
    getPair: () => ({ idA, idB }),
    getGraphicScale: () => graphicScale,
    getDeepPair: () => ({ idA: deepIdA, idB: deepIdB }),
    getElement: () => dialogEl,
    destroy() {
      close();
      dialogEl.remove?.();
    },
  };
}
