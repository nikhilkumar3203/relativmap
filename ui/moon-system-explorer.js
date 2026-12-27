/**
 * Interactive Planetary Moon System Explorer for RelativMap TIMEFLOW 5.3.
 *
 * Uses authoritative catalog metadata (data/timeflow-catalog.json), live
 * positions from the single TIMEFLOW snapshot, and curated profile descriptions
 * (data/timeflow-profiles.json). Never fabricates missing moon orbital elements
 * and transparently flags simplified mean elements / procedural textures.
 */

import { escapeHtml } from './badges.js';
import { buildHierarchySummary } from './timeflow-explorer.js';

export const PRIORITY_MOON_SYSTEMS = Object.freeze(['earth', 'mars', 'jupiter', 'saturn', 'neptune']);

const TEXTURED_MOON_IDS = new Set(['moon', 'io', 'europa', 'ganymede', 'callisto', 'titan']);

function fmtKm(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1000) return `${Math.round(n).toLocaleString('en-US')} km`;
  return `${n.toFixed(1)} km`;
}

function fmtPeriod(days) {
  const d = Number(days);
  if (!Number.isFinite(d) || d <= 0) return '—';
  if (d < 1.0) return `${(d * 24).toFixed(2)} hr (${d.toFixed(3)} d)`;
  return `${d.toFixed(3)} d`;
}

export function getPlanetMoonSystemData(planetId, catalog = [], snapshot = null, getProfileSummary = null) {
  const list = Array.isArray(catalog) ? catalog : [];
  const planet = list.find((b) => b.id === planetId) ?? null;
  if (!planet) {
    return { planet: null, moons: [], hasData: false };
  }
  const moons = list
    .filter((b) => b.kind === 'moon' && b.parentId === planet.id)
    .map((m) => {
      const st = snapshot?.bodies?.[m.id] ?? null;
      const liveDistKm = Array.isArray(st?.rRel_m)
        ? Math.hypot(st.rRel_m[0], st.rRel_m[1], st.rRel_m[2]) / 1000
        : (Number.isFinite(st?.geocentricDist_km) ? st.geocentricDist_km : null);
      const aKm = Number.isFinite(m.elements?.a_km)
        ? m.elements.a_km
        : (m.id === 'moon' ? 384400 : null);
      const periodDays = Number.isFinite(m.elements?.period_days)
        ? m.elements.period_days
        : (m.id === 'moon' ? 27.321661 : null);
      const relRadiusPct = planet.radius_m > 0 && m.radius_m > 0
        ? (m.radius_m / planet.radius_m) * 100
        : null;
      const summary = typeof getProfileSummary === 'function' ? (getProfileSummary(m.id) ?? '') : '';
      return {
        id: m.id,
        name: m.name,
        parentId: m.parentId,
        colorHex: m.colorHex ?? '#CBD5E1',
        radius_km: m.radius_m ? m.radius_m / 1000 : null,
        relRadiusPct,
        a_km: aKm,
        liveDist_km: liveDistKm,
        eccentricity: Number.isFinite(m.elements?.e) ? m.elements.e : null,
        inclination_deg: Number.isFinite(m.elements?.i_deg) ? m.elements.i_deg : null,
        period_days: periodDays,
        propagator: m.propagator,
        resonanceLabel: m.resonanceLabel ?? null,
        hasPhotoTexture: TEXTURED_MOON_IDS.has(m.id),
        description: summary || m.perturbationWarning || m.sourceRef || 'Catalog natural satellite.',
        orbitNote: m.propagator === 'lunar-elp-truncated'
          ? 'Meeus / ELP2000-82 truncated principal series'
          : 'Mean Laplace-plane ellipse (JPL SSD) — illustrative orientation',
      };
    })
    .sort((a, b) => (a.a_km ?? 1e12) - (b.a_km ?? 1e12));

  return {
    planet,
    moons,
    hasData: moons.length > 0,
  };
}

export function createMoonSystemExplorer({
  hostEl,
  getCatalog = () => [],
  getSnapshot = () => null,
  getSelectedId = () => 'earth',
  getProfileSummary = null,
  onEnterPlanetSystem = null,
  onSelectMoon = null,
  onTravelMoon = null,
  onTrackMoon = null,
  onToggleOrbit = null,
  onCompareMoon = null,
  onOpenInfo = null,
  onReturnParent = null,
} = {}) {
  if (!hostEl) {
    return { render() {}, setActivePlanet() {}, getActivePlanetId: () => 'earth', destroy() {} };
  }

  let activePlanetId = 'earth';
  let isOpen = false;
  let lastRenderSig = '';

  function resolveHostPlanetId(bodyId, catalog) {
    const hier = buildHierarchySummary(bodyId, catalog);
    if (!hier.body) return activePlanetId;
    if (hier.body.kind === 'moon' && hier.parentMeta?.kind === 'planet') return hier.parentMeta.id;
    if (hier.body.kind === 'planet') return hier.body.id;
    return activePlanetId;
  }

  function render({ force = false } = {}) {
    const catalog = getCatalog();
    const selId = getSelectedId();
    const snapshot = getSnapshot();
    const availablePlanetIds = catalog
      .filter((b) => b.kind === 'planet')
      .map((b) => b.id);
    const orderedSystems = [
      ...PRIORITY_MOON_SYSTEMS.filter((id) => availablePlanetIds.includes(id)),
      ...availablePlanetIds.filter((id) => !PRIORITY_MOON_SYSTEMS.includes(id)),
    ];

    const data = getPlanetMoonSystemData(activePlanetId, catalog, snapshot, getProfileSummary);
    const selHier = buildHierarchySummary(selId, catalog);
    const showReturnParent = Boolean(selHier.body?.kind === 'moon' && selHier.parentMeta);

    const moonDistSig = data.moons.map((m) => `${m.id}:${m.liveDist_km ? Math.round(m.liveDist_km) : 'x'}`).join('|');
    const sig = `${isOpen}|${activePlanetId}|${selId}|${showReturnParent}|${moonDistSig}`;
    if (!force && sig === lastRenderSig) return;
    lastRenderSig = sig;

    const systemChipsHtml = orderedSystems
      .map((pid) => {
        const pMeta = catalog.find((b) => b.id === pid);
        const count = catalog.filter((b) => b.kind === 'moon' && b.parentId === pid).length;
        if (count === 0 && !PRIORITY_MOON_SYSTEMS.includes(pid) && pid !== activePlanetId) return '';
        const isAct = pid === activePlanetId;
        return `<button type="button" class="pill-btn ${isAct ? 'active active-exact' : ''}" data-moonsys="${escapeHtml(pid)}">${escapeHtml(pMeta?.name ?? pid)} (${count})</button>`;
      })
      .filter(Boolean)
      .join('');

    const cardsHtml = !data.hasData
      ? `<div class="callout warn" style="margin-top:6px;"><strong>No Bundled Moons:</strong> No natural satellites are included in the current offline catalog for ${escapeHtml(data.planet?.name ?? activePlanetId)}. Missing orbital data is never fabricated.</div>`
      : `<div class="tf-moon-grid">${data.moons
          .map((m) => {
            const isSel = m.id === selId;
            const liveTxt = m.liveDist_km !== null ? fmtKm(m.liveDist_km) : fmtKm(m.a_km);
            const relTxt = m.relRadiusPct !== null ? `${m.relRadiusPct.toFixed(m.relRadiusPct < 1 ? 2 : 1)}% of ${escapeHtml(data.planet.name)}` : '—';
            const eccTxt = m.eccentricity !== null ? m.eccentricity.toFixed(4) : '—';
            const incTxt = m.inclination_deg !== null ? `${m.inclination_deg.toFixed(2)}°` : '—';
            const texTag = m.hasPhotoTexture ? 'WebP Map' : 'Procedural';
            return `
              <div class="tf-moon-card ${isSel ? 'selected' : ''}" data-mooncard="${escapeHtml(m.id)}">
                <div class="tf-moon-card-head">
                  <div class="tf-moon-title-row">
                    <span class="tf-moon-swatch" style="background:${escapeHtml(m.colorHex)};"></span>
                    <strong>${escapeHtml(m.name)}</strong>
                    <span class="overlay-chip">${texTag}</span>
                  </div>
                  <span class="mono muted-note">${escapeHtml(fmtKm(m.radius_km))} R (${relTxt})</span>
                </div>
                <div class="tf-moon-stats mono">
                  <span>a: ${escapeHtml(fmtKm(m.a_km))}</span>
                  <span>Live: ${escapeHtml(liveTxt)}</span>
                  <span>P: ${escapeHtml(fmtPeriod(m.period_days))}</span>
                  <span>e: ${eccTxt} · i: ${incTxt}</span>
                </div>
                ${m.resonanceLabel ? `<div class="tf-moon-res">${escapeHtml(m.resonanceLabel)}</div>` : ''}
                <p class="tf-moon-desc">${escapeHtml(m.description)}</p>
                <div class="tf-moon-caveat">${escapeHtml(m.orbitNote)}</div>
                <div class="btn-row tf-moon-actions">
                  <button type="button" class="btn btn-sm ${isSel ? 'btn-primary' : ''}" data-moonact="select" data-moonid="${escapeHtml(m.id)}">Select</button>
                  <button type="button" class="btn btn-sm btn-exact" data-moonact="travel" data-moonid="${escapeHtml(m.id)}">Travel &#9656;</button>
                  <button type="button" class="btn btn-sm" data-moonact="track" data-moonid="${escapeHtml(m.id)}">Track</button>
                  <button type="button" class="btn btn-sm" data-moonact="orbit" data-moonid="${escapeHtml(m.id)}">Orbit</button>
                  <button type="button" class="btn btn-sm" data-moonact="compare" data-moonid="${escapeHtml(m.id)}">Compare</button>
                  <button type="button" class="btn btn-sm" data-moonact="info" data-moonid="${escapeHtml(m.id)}">Info &#9432;</button>
                </div>
              </div>
            `;
          })
          .join('')}</div>`;

    hostEl.innerHTML = `
      <div class="card-header" style="margin-bottom:6px;">
        <div>
          <h3 class="card-title" style="font-size:13.5px;">Planetary Moon System Explorer</h3>
          <div class="muted-note" style="font-size:10.5px;">Earth, Mars, Jupiter, Saturn &amp; Neptune bundled moons (JPL SSD mean elements &amp; ELP2000)</div>
        </div>
        <div class="btn-row">
          ${showReturnParent ? `<button type="button" class="btn btn-sm btn-sr" id="tf-moon-return-parent">&uarr; Return to ${escapeHtml(selHier.parentMeta.name)}</button>` : ''}
          <button type="button" class="btn btn-sm btn-exact" id="tf-moon-enter-btn">Enter ${escapeHtml(data.planet?.name ?? 'System')}</button>
          <button type="button" class="btn btn-sm" id="tf-moon-toggle-btn" aria-expanded="${String(isOpen)}">${isOpen ? 'Hide Moons' : 'Browse Moons'}</button>
          <button type="button" class="rm-help-q rm-help-q--inline" data-help="timeflow.moons.explorer" data-help-scope="group" aria-label="Help: Planetary Moon System Explorer" title="Help: Planetary Moon System Explorer">?</button>
        </div>
      </div>
      <ul class="guide-points">
        <li><strong>Moon-System Exploration:</strong> pick a planet below and tap <em>Enter [Planet]</em> to switch smoothly into its local moon system. Use <em>Travel &#9656;</em> on any moon card to fly continuously between moons, <em>Orbit</em> to isolate its inclined path, or <em>Procedural</em> notes where photo maps are not bundled.</li>
      </ul>
      <div class="pill-row" id="tf-moon-sys-pills" style="margin-bottom:6px;">${systemChipsHtml}</div>
      <div id="tf-moon-body" style="display:${isOpen ? 'block' : 'none'};">${cardsHtml}</div>
    `;

    hostEl.querySelector('#tf-moon-toggle-btn')?.addEventListener('click', () => {
      isOpen = !isOpen;
      render({ force: true });
    });

    hostEl.querySelector('#tf-moon-enter-btn')?.addEventListener('click', () => {
      isOpen = true;
      onEnterPlanetSystem?.(activePlanetId);
      render({ force: true });
    });

    hostEl.querySelector('#tf-moon-return-parent')?.addEventListener('click', () => {
      if (selHier.parentMeta) {
        activePlanetId = selHier.parentMeta.id;
        onReturnParent?.(selHier.parentMeta.id);
        render({ force: true });
      }
    });

    for (const btn of hostEl.querySelectorAll('[data-moonsys]')) {
      btn.addEventListener('click', () => {
        activePlanetId = btn.dataset.moonsys;
        isOpen = true;
        render({ force: true });
      });
    }

    for (const btn of hostEl.querySelectorAll('[data-moonact]')) {
      btn.addEventListener('click', () => {
        const act = btn.dataset.moonact;
        const mId = btn.dataset.moonid;
        if (!mId) return;
        if (act === 'select') onSelectMoon?.(mId);
        else if (act === 'travel') onTravelMoon?.(mId);
        else if (act === 'track') onTrackMoon?.(mId);
        else if (act === 'orbit') onToggleOrbit?.(mId);
        else if (act === 'compare') onCompareMoon?.(mId, activePlanetId);
        else if (act === 'info') onOpenInfo?.(mId);
      });
    }
  }

  return {
    render,
    setActivePlanet(planetId, { open = false } = {}) {
      if (planetId) activePlanetId = planetId;
      if (open) isOpen = true;
      render({ force: true });
    },
    syncWithSelected(bodyId) {
      const next = resolveHostPlanetId(bodyId, getCatalog());
      if (next !== activePlanetId) {
        activePlanetId = next;
        render({ force: true });
      } else if (isOpen) {
        render({ force: false });
      }
    },
    setOpen(open) {
      isOpen = Boolean(open);
      render({ force: true });
    },
    getActivePlanetId: () => activePlanetId,
    isOpen: () => isOpen,
    destroy() {
      hostEl.innerHTML = '';
    },
  };
}
