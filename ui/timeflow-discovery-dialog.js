/**
 * RelativMap TIMEFLOW / v9.2 Stage 10 — Discovery Tours, Floating Tour HUD,
 * Live Pairwise Distance & Light-Time Calculator, What-If Sandbox Controller,
 * Spacecraft Mission Explorer, Asteroid/Comet Explorer & Discovery Timeline.
 */

import { escapeHtml } from './badges.js';
import { renderMediaFrameHtml, attachMediaFallbacks } from './media-card.js';
import {
  DISCOVERY_TIMELINE_MILESTONES,
  buildSpacecraftMissionCards,
  filterSpacecraftMissions,
  buildSmallBodyCards,
  filterSmallBodies,
  filterTimelineMilestones,
} from '../core/physics/timeflow-missions.js';

export const DISCOVERY_TABS = Object.freeze([
  { id: 'tours', label: '1. Guided Tours' },
  { id: 'distance', label: '2. Distance & Light-Time' },
  { id: 'whatif', label: '3. What-If Experiments' },
  { id: 'missions', label: '4. Spacecraft Missions' },
  { id: 'small-bodies', label: '5. Asteroids & Comets' },
  { id: 'timeline', label: '6. Discovery Timeline' },
]);

function renderCompactThumb(id, name, category, colorHex, assetRegistry) {
  if (!assetRegistry || typeof assetRegistry.getPrimaryVisualForObject !== 'function') {
    return renderMediaFrameHtml({
      asset: null,
      fallbackSpec: {
        objectId: id,
        name,
        category,
        colorHex,
        disclosure: 'Schematic placeholder.',
      },
      showCaption: false,
      compact: true,
      fitMode: 'contain',
      alt: name,
    });
  }
  const res = assetRegistry.getPrimaryVisualForObject(id, {
    name,
    category,
    colorHex,
    reason: 'Schematic placeholder — no verified photo bundled.',
  });
  const asset = res?.isFallback ? null : res?.asset;
  const fb = res?.isFallback
    ? res
    : { objectId: id, name, category, colorHex, disclosure: 'Schematic placeholder.' };
  return renderMediaFrameHtml({
    asset,
    fallbackSpec: fb,
    showCaption: false,
    compact: true,
    fitMode: 'contain',
    alt: `${name} (${category})`,
  });
}

function fmtSmallBodyRadius(rM) {
  if (typeof rM !== 'number' || !Number.isFinite(rM)) return 'Unconstrained';
  if (rM < 1000) return `${Math.round(rM)} m`;
  return `${(rM / 1000).toLocaleString('en-US', { maximumFractionDigits: rM < 10000 ? 2 : 1 })} km`;
}

export function createTimeflowDiscoveryController({
  hostDocument = null,
  stageEl = null,
  inspector = null,
  assetRegistry = null,
  getProfilesMap = () => ({}),
  formatDuration = (s) => `${s.toFixed(2)} s`,
  getCatalog = () => [],
  getTours = () => [],
  getWhatIfScenarios = () => [],
  measureDistance = null,
  onVisitTourStop = null,
  onOpenInfo = null,
  onFocusBody = null,
  onCompareBody = null,
  onJumpEpoch = null,
  onDrawBeam = null,
  onBridgeTransit = null,
  onLaunchWhatIf = null,
  onRestoreReal = null,
} = {}) {
  const doc = hostDocument ?? stageEl?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.body) return null;

  const prevDlg = doc.getElementById?.('tf-discovery-dialog');
  if (prevDlg) prevDlg.remove?.();

  const dialogEl = doc.createElement('dialog');
  dialogEl.id = 'tf-discovery-dialog';
  dialogEl.className = 'manual-dialog tf-discovery-dialog';
  dialogEl.setAttribute('aria-labelledby', 'tf-discovery-title');
  doc.body.appendChild(dialogEl);

  let hudEl = null;
  if (stageEl) {
    const prevHud = stageEl.querySelector?.('#tf-tour-hud');
    if (prevHud) prevHud.remove?.();
    hudEl = doc.createElement('div');
    hudEl.id = 'tf-tour-hud';
    hudEl.className = 'tf-tour-hud';
    hudEl.setAttribute('role', 'region');
    hudEl.setAttribute('aria-label', 'Guided Cosmic Tour Controls');
    hudEl.style.display = 'none';
    stageEl.appendChild(hudEl);
  }

  let isOpen = false;
  let activeTab = 'tours';
  let activeTour = null;
  let tourStopIdx = 0;
  let distIdA = 'earth';
  let distIdB = 'mars';
  let currentSimMode = 'ephemeris';
  let activeWhatIfId = null;

  // Stage 10 filter states
  let missionStatusFilter = 'all';
  let missionRegimeFilter = 'all';
  let missionQuery = '';
  let smallBodyFilter = 'all';
  let smallBodyQuery = '';
  let timelineEraFilter = 'all';

  let renderedTab = '';
  let renderedDistCatSig = '';
  let renderedWhatIfKey = '';
  let renderedExploreKey = '';

  function renderTourHud() {
    if (!hudEl) return;
    if (!activeTour) {
      hudEl.style.display = 'none';
      hudEl.innerHTML = '';
      return;
    }
    const stop = activeTour.stops[tourStopIdx] ?? activeTour.stops[0];
    const total = activeTour.stops.length;
    hudEl.style.display = 'flex';
    hudEl.innerHTML = `
      <div class="tf-tour-hud-top">
        <span class="tf-tour-badge">${escapeHtml(activeTour.title)} &middot; Stop ${tourStopIdx + 1}/${total}</span>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="tf-tour-prev" ${tourStopIdx <= 0 ? 'disabled' : ''}>&lsaquo; Prev</button>
          <button type="button" class="btn btn-sm btn-primary" id="tf-tour-next">${tourStopIdx + 1 >= total ? 'Restart' : 'Next'} &rsaquo;</button>
          <button type="button" class="btn btn-sm btn-exact" id="tf-tour-info">Info &#9432;</button>
          <button type="button" class="btn btn-sm" id="tf-tour-exit">&times;</button>
        </div>
      </div>
      <div class="tf-tour-caption">${escapeHtml(stop.caption)}</div>
    `;

    hudEl.querySelector('#tf-tour-prev')?.addEventListener('click', () => stepTour(-1));
    hudEl.querySelector('#tf-tour-next')?.addEventListener('click', () => stepTour(1));
    hudEl.querySelector('#tf-tour-info')?.addEventListener('click', () => onOpenInfo?.(stop.bodyId));
    hudEl.querySelector('#tf-tour-exit')?.addEventListener('click', () => stopTour());
  }

  function applyStop(idx, { closeDialog = false } = {}) {
    if (!activeTour || activeTour.stops.length === 0) return null;
    const total = activeTour.stops.length;
    tourStopIdx = ((idx % total) + total) % total;
    const stop = activeTour.stops[tourStopIdx];
    renderTourHud();
    onVisitTourStop?.(stop, { tour: activeTour, index: tourStopIdx, total });
    if (closeDialog) close();
    else renderDialog();
    return stop;
  }

  function startTour(tourId, { stopIndex = 0, closeDialog = true } = {}) {
    const t = getTours().find((x) => x.id === tourId) ?? getTours()[0];
    if (!t) return null;
    activeTour = t;
    return applyStop(stopIndex, { closeDialog });
  }

  function stepTour(delta = 1) {
    if (!activeTour) return null;
    return applyStop(tourStopIdx + delta, { closeDialog: false });
  }

  function stopTour() {
    activeTour = null;
    tourStopIdx = 0;
    renderTourHud();
    if (isOpen) renderDialog();
  }

  function close() {
    isOpen = false;
    dialogEl.close?.();
  }

  function ensureShell() {
    if (dialogEl.querySelector('#tf-disc-body')) return;
    dialogEl.innerHTML = `
      <div class="manual-header">
        <div class="manual-title-wrap">
          <h2 id="tf-discovery-title" class="manual-title">Cosmic Discovery, Missions &amp; Timeline</h2>
          <span id="tf-disc-badge-host"></span>
        </div>
        <button id="tf-disc-close-btn" class="btn btn-sm" type="button">Close</button>
      </div>
      <div class="manual-controls tf-info-controls">
        <ul class="guide-points">
          <li><strong>Explore Guided &amp; Historical Tools:</strong> launch curated multi-stop <em>Guided Tours</em>, compute live <em>Distances</em>, test <em>What-If</em> N-Body experiments, or inspect <em>Spacecraft Missions</em>, <em>Asteroids &amp; Comets</em>, and the <em>Discovery Timeline</em>.</li>
        </ul>
        <div class="manual-nav" id="tf-disc-tabs" role="tablist" aria-label="Discovery Labs Tabs">
          ${DISCOVERY_TABS.map((t) => `<button type="button" class="manual-nav-btn ${t.id === activeTab ? 'active' : ''}" data-tfdisctab="${t.id}">${escapeHtml(t.label)}</button>`).join('')}
        </div>
      </div>
      <div class="manual-body tf-info-body" id="tf-disc-body"></div>
    `;

    dialogEl.querySelector('#tf-disc-close-btn')?.addEventListener('click', close);
    for (const tb of dialogEl.querySelectorAll('[data-tfdisctab]')) {
      tb.addEventListener('click', () => {
        activeTab = tb.dataset.tfdisctab;
        renderDialog({ fromRefresh: false });
      });
    }
  }

  function bindCardActions(root) {
    for (const b of root.querySelectorAll('[data-tfdisc-focus]')) {
      b.addEventListener('click', () => {
        const targetId = b.dataset.tfdiscFocus;
        close();
        onFocusBody?.(targetId);
      });
    }
    for (const b of root.querySelectorAll('[data-tfdisc-info]')) {
      b.addEventListener('click', () => {
        const targetId = b.dataset.tfdiscInfo;
        close();
        onOpenInfo?.(targetId);
      });
    }
    for (const b of root.querySelectorAll('[data-tfdisc-compare]')) {
      b.addEventListener('click', () => {
        const targetId = b.dataset.tfdiscCompare;
        close();
        onCompareBody?.(targetId);
      });
    }
    for (const b of root.querySelectorAll('[data-tfdisc-epoch]')) {
      b.addEventListener('click', () => {
        const [jdStr, bodyId] = b.dataset.tfdiscEpoch.split('|');
        const jdTdb = Number(jdStr);
        close();
        onJumpEpoch?.({ jdTdb, bodyId });
      });
    }
  }

  function renderDialog({ fromRefresh = false } = {}) {
    if (!isOpen) return;
    ensureShell();

    for (const tb of dialogEl.querySelectorAll('[data-tfdisctab]')) {
      tb.className = `manual-nav-btn ${tb.dataset.tfdisctab === activeTab ? 'active' : ''}`;
    }

    const bodyEl = dialogEl.querySelector('#tf-disc-body');
    const badgeHost = dialogEl.querySelector('#tf-disc-badge-host');
    const tours = getTours();
    const scenarios = getWhatIfScenarios();
    const catalog = getCatalog();

    if (activeTab === 'tours') {
      if (fromRefresh && renderedTab === 'tours') return;
      const prevScroll = renderedTab === 'tours' ? (bodyEl.scrollTop || 0) : 0;
      if (badgeHost) badgeHost.innerHTML = '';
      bodyEl.innerHTML = `
        <div class="bench-list">
          ${tours
            .map((t) => {
              const isCur = activeTour?.id === t.id;
              return `
                <div class="bench-row">
                  <div class="bench-top">
                    <span class="bench-title">${escapeHtml(t.title)} (${t.stops.length} stops)</span>
                    <div class="btn-row">
                      ${isCur ? `<button type="button" class="btn btn-sm" data-tfstop-tour="${escapeHtml(t.id)}">Stop</button>` : ''}
                      <button type="button" class="btn btn-sm btn-primary" data-tfstart-tour="${escapeHtml(t.id)}">${isCur ? 'Resume in 3D' : 'Start Tour →'}</button>
                    </div>
                  </div>
                  <div class="metric-sub">${escapeHtml(t.subtitle)}</div>
                  <div class="pill-row" style="margin-top:6px;">
                    ${t.stops.map((s, idx) => `<button type="button" class="pill-btn ${isCur && idx === tourStopIdx ? 'active active-sr' : ''}" data-tftour-jump="${escapeHtml(t.id)}:${idx}">${idx + 1}. ${escapeHtml(s.bodyId)}</button>`).join('')}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
      for (const b of bodyEl.querySelectorAll('[data-tfstart-tour]')) {
        b.addEventListener('click', () => startTour(b.dataset.tfstartTour, { stopIndex: 0, closeDialog: true }));
      }
      for (const b of bodyEl.querySelectorAll('[data-tfstop-tour]')) {
        b.addEventListener('click', () => stopTour());
      }
      for (const b of bodyEl.querySelectorAll('[data-tftour-jump]')) {
        b.addEventListener('click', () => {
          const [tId, sIdx] = b.dataset.tftourJump.split(':');
          startTour(tId, { stopIndex: Number(sIdx) || 0, closeDialog: true });
        });
      }
      bodyEl.scrollTop = prevScroll;
      renderedTab = 'tours';
      return;
    }

    if (activeTab === 'distance') {
      const catSig = catalog.map((b) => b.id).join(',');
      const needPickers =
        renderedTab !== 'distance' ||
        renderedDistCatSig !== catSig ||
        !bodyEl.querySelector('#tf-dist-live-host');

      if (needPickers) {
        const optionsFor = (sel) =>
          catalog.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === sel ? ' selected' : ''}>${escapeHtml(b.name)} [${escapeHtml(b.kind)}]</option>`).join('');
        bodyEl.innerHTML = `
          <div class="tf-cmp-picker-row">
            <select id="tf-dist-select-a" aria-label="Distance Origin A">${optionsFor(distIdA)}</select>
            <button id="tf-dist-swap-btn" class="btn btn-sm btn-sr" type="button">&harr; Swap</button>
            <select id="tf-dist-select-b" aria-label="Distance Target B">${optionsFor(distIdB)}</select>
          </div>
          <div id="tf-dist-live-host"></div>
        `;
        const sA = bodyEl.querySelector('#tf-dist-select-a');
        const sB = bodyEl.querySelector('#tf-dist-select-b');
        sA?.addEventListener('change', () => {
          distIdA = sA.value;
          renderDialog({ fromRefresh: false });
        });
        sB?.addEventListener('change', () => {
          distIdB = sB.value;
          renderDialog({ fromRefresh: false });
        });
        bodyEl.querySelector('#tf-dist-swap-btn')?.addEventListener('click', () => {
          const tmp = distIdA;
          distIdA = distIdB;
          distIdB = tmp;
          renderDialog({ fromRefresh: false });
        });
        renderedDistCatSig = catSig;
      }

      const sA = bodyEl.querySelector('#tf-dist-select-a');
      const sB = bodyEl.querySelector('#tf-dist-select-b');
      if (sA && sA.value !== distIdA) sA.value = distIdA;
      if (sB && sB.value !== distIdB) sB.value = distIdB;

      let distBadgeRes = null;
      let distData = null;
      let distErr = null;
      try {
        distBadgeRes = measureDistance?.(distIdA, distIdB);
        distData = distBadgeRes?.value ?? null;
      } catch (err) {
        distErr = err.message;
      }

      if (badgeHost) {
        badgeHost.innerHTML = '';
        if (distBadgeRes && inspector?.makeBadgeButton) {
          badgeHost.appendChild(inspector.makeBadgeButton(distBadgeRes, 'Pairwise Distance & Light-Time'));
        }
      }

      const liveHost = bodyEl.querySelector('#tf-dist-live-host');
      const prevScroll = bodyEl.scrollTop || 0;
      if (liveHost) {
        liveHost.innerHTML = distErr
          ? `<div class="callout warn" style="margin-top:8px;">${escapeHtml(distErr)}</div>`
          : distData
            ? `
              <div class="metric-grid cols-3" style="margin-top:8px;">
                <div class="metric-box">
                  <div class="metric-top"><span class="metric-label">3D Separation</span></div>
                  <div class="metric-value exact mono" style="font-size:12px;">${distData.distance_AU < 0.01 ? `${distData.distance_km.toFixed(1)} km` : `${distData.distance_AU.toFixed(4)} AU`}</div>
                  <div class="metric-sub mono">${distData.lunarAvgMultiple.toFixed(2)} Lunar d &middot; ${distData.earthRadiiMultiple.toFixed(0)} R&oplus;</div>
                </div>
                <div class="metric-box">
                  <div class="metric-top"><span class="metric-label">1-Way / 2-Way Light Time</span></div>
                  <div class="metric-value sr mono" style="font-size:12px;">${escapeHtml(formatDuration(distData.oneWayLight_s))}</div>
                  <div class="metric-sub mono">Round-trip: ${escapeHtml(formatDuration(distData.roundTripLight_s))}</div>
                </div>
                <div class="metric-box">
                  <div class="metric-top"><span class="metric-label">Relative Speed &amp; Rate</span></div>
                  <div class="metric-value gr mono" style="font-size:12px;">${distData.relSpeed_kms.toFixed(2)} km/s</div>
                  <div class="metric-sub mono">${distData.radialRate_kms >= 0 ? '+' : ''}${distData.radialRate_kms.toFixed(2)} km/s &middot; ${escapeHtml(distData.radialStatus)}${distData.helioSepDeg !== null ? ` &middot; &ang; ${distData.helioSepDeg.toFixed(1)}°` : ''}</div>
                </div>
              </div>
              <div class="tf-info-subblock" style="margin-top:8px;">
                <div class="tf-info-subhead">Straight-Line Reference Transit Times (Kinematic d / v)</div>
                <div class="matrix-table-wrap">
                  <table class="matrix-table">
                    <thead><tr><th>Benchmark Speed</th><th>Direct Flight Time</th></tr></thead>
                    <tbody>
                      ${distData.transitBenchmarks
                        .map((b) => `<tr><td>${escapeHtml(b.label)}</td><td class="mono">${escapeHtml(b.durationFormatted)}</td></tr>`)
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </div>
              <div class="btn-row" style="margin-top:8px;">
                <button type="button" class="btn btn-sm btn-primary" id="tf-dist-beam-btn">Highlight Beam in 3D</button>
                <button type="button" class="btn btn-sm" id="tf-dist-transit-btn">&rarr; Send Distance to Transit</button>
              </div>
            `
            : '';

        liveHost.querySelector('#tf-dist-beam-btn')?.addEventListener('click', () => {
          close();
          onDrawBeam?.(distIdA, distIdB);
        });
        liveHost.querySelector('#tf-dist-transit-btn')?.addEventListener('click', () => {
          try {
            const r = measureDistance?.(distIdA, distIdB);
            if (r?.value) {
              close();
              onBridgeTransit?.(r.value);
            }
          } catch {
            // Ignore unavailable pair
          }
        });
      }
      bodyEl.scrollTop = prevScroll;
      renderedTab = 'distance';
      return;
    }

    if (activeTab === 'missions') {
      const exKey = `missions|${missionStatusFilter}|${missionRegimeFilter}|${missionQuery}|${catalog.length}`;
      if (fromRefresh && renderedTab === 'missions' && renderedExploreKey === exKey) return;
      if (badgeHost) badgeHost.innerHTML = '';

      const allCards = buildSpacecraftMissionCards(catalog, getProfilesMap());
      const activeCount = allCards.filter((c) => c.isActive).length;
      const histCount = allCards.length - activeCount;
      const filtered = filterSpacecraftMissions(allCards, {
        statusFilter: missionStatusFilter,
        regimeFilter: missionRegimeFilter,
        query: missionQuery,
      });

      const needShell = renderedTab !== 'missions' || !bodyEl.querySelector('#tf-missions-list');
      if (needShell) {
        bodyEl.innerHTML = `
          <div class="tf-mission-toolbar">
            <ul class="guide-points">
              <li><strong>Spacecraft Mission Explorer:</strong> filter active probes versus retired/completed historical references (<span class="mono">Cassini</span>, <span class="mono">Artemis I</span>) and inspect each probe’s orbital validity caution before focusing in 3D.</li>
            </ul>
            <input type="search" id="tf-missions-search" placeholder="Search agency, probe, instrument, regime…" value="${escapeHtml(missionQuery)}" aria-label="Search spacecraft missions" />
            <div class="pill-row" id="tf-missions-status-pills">
              <button type="button" class="pill-btn" data-tfms-status="all">All (${allCards.length})</button>
              <button type="button" class="pill-btn" data-tfms-status="active">Active (${activeCount})</button>
              <button type="button" class="pill-btn" data-tfms-status="historical">Retired/Done (${histCount})</button>
            </div>
            <div class="pill-row" id="tf-missions-regime-pills">
              <button type="button" class="pill-btn" data-tfms-regime="all">All Regimes</button>
              <button type="button" class="pill-btn" data-tfms-regime="leo-l2">Earth/Moon/L2</button>
              <button type="button" class="pill-btn" data-tfms-regime="heliocentric">Inner/Helio</button>
              <button type="button" class="pill-btn" data-tfms-regime="outer-planet">Outer Planets</button>
              <button type="button" class="pill-btn" data-tfms-regime="interstellar">Escape/Deep</button>
            </div>
          </div>
          <div class="tf-mission-grid" id="tf-missions-list"></div>
        `;
        const searchEl = bodyEl.querySelector('#tf-missions-search');
        searchEl?.addEventListener('input', () => {
          missionQuery = searchEl.value;
          renderDialog({ fromRefresh: false });
        });
        for (const btn of bodyEl.querySelectorAll('[data-tfms-status]')) {
          btn.addEventListener('click', () => {
            missionStatusFilter = btn.dataset.tfmsStatus;
            renderDialog({ fromRefresh: false });
          });
        }
        for (const btn of bodyEl.querySelectorAll('[data-tfms-regime]')) {
          btn.addEventListener('click', () => {
            missionRegimeFilter = btn.dataset.tfmsRegime;
            renderDialog({ fromRefresh: false });
          });
        }
      }

      for (const btn of bodyEl.querySelectorAll('[data-tfms-status]')) {
        btn.className = `pill-btn ${btn.dataset.tfmsStatus === missionStatusFilter ? 'active active-sr' : ''}`;
      }
      for (const btn of bodyEl.querySelectorAll('[data-tfms-regime]')) {
        btn.className = `pill-btn ${btn.dataset.tfmsRegime === missionRegimeFilter ? 'active active-exact' : ''}`;
      }

      const listEl = bodyEl.querySelector('#tf-missions-list');
      if (listEl) {
        listEl.innerHTML = filtered.length === 0
          ? '<p class="muted-note">No spacecraft matched those filters.</p>'
          : filtered
              .map(
                (m) => `
                <article class="tf-mission-card" data-mission-id="${escapeHtml(m.id)}">
                  <div class="tf-mission-head">
                    <div class="tf-mission-thumb">${renderCompactThumb(m.id, m.name, 'spacecraft', m.colorHex, assetRegistry)}</div>
                    <div class="tf-mission-meta">
                      <div class="tf-mission-title">${escapeHtml(m.name)}</div>
                      <div class="pill-row">
                        <span class="overlay-chip tf-info-status-chip ${escapeHtml(m.statusTone)}">${escapeHtml(m.isActive ? 'ACTIVE' : 'HISTORICAL')}</span>
                        <span class="overlay-chip">${escapeHtml(m.regimeLabel)}</span>
                      </div>
                      <div class="muted-note mono" style="font-size:10.5px;">Launch: ${escapeHtml(m.launchDate)}</div>
                      <div class="muted-note" style="font-size:10.5px;">${escapeHtml(m.agency)}</div>
                    </div>
                  </div>
                  <div class="metric-sub">${escapeHtml(m.missionObjective)}</div>
                  <div class="muted-note" style="font-size:10.5px;"><strong>Status:</strong> ${escapeHtml(m.status)} &middot; <strong>Host:</strong> ${escapeHtml(m.parentName)}</div>
                  <div class="muted-note" style="font-size:10.5px;"><strong>Instruments:</strong> ${escapeHtml(m.instrumentsSummary)}</div>
                  ${m.ephemerisCaution ? `<div class="tf-mission-caution">${escapeHtml(m.ephemerisCaution)}</div>` : ''}
                  <div class="btn-row">
                    <button type="button" class="btn btn-sm btn-primary" data-tfdisc-focus="${escapeHtml(m.id)}">Focus 3D</button>
                    <button type="button" class="btn btn-sm" data-tfdisc-info="${escapeHtml(m.id)}">Info</button>
                    <button type="button" class="btn btn-sm" data-tfdisc-compare="${escapeHtml(m.id)}">Compare</button>
                  </div>
                </article>
              `,
              )
              .join('');
        attachMediaFallbacks(listEl);
        bindCardActions(listEl);
      }

      renderedTab = 'missions';
      renderedExploreKey = exKey;
      return;
    }

    if (activeTab === 'small-bodies') {
      const exKey = `small-bodies|${smallBodyFilter}|${smallBodyQuery}|${catalog.length}`;
      if (fromRefresh && renderedTab === 'small-bodies' && renderedExploreKey === exKey) return;
      if (badgeHost) badgeHost.innerHTML = '';

      const allCards = buildSmallBodyCards(catalog, getProfilesMap());
      const astCount = allCards.filter((c) => c.kind === 'asteroid').length;
      const comCount = allCards.filter((c) => c.kind === 'comet').length;
      const filtered = filterSmallBodies(allCards, { kindFilter: smallBodyFilter, query: smallBodyQuery });

      const needShell = renderedTab !== 'small-bodies' || !bodyEl.querySelector('#tf-smallbodies-list');
      if (needShell) {
        bodyEl.innerHTML = `
          <div class="tf-mission-toolbar">
            <ul class="guide-points">
              <li><strong>Asteroids, Comets &amp; Interstellar Visitors:</strong> compare belt giants, near-Earth asteroids, periodic/long-period comets, and hyperbolic <span class="mono">1I/'Oumuamua</span>. Bodies without bundled NASA photos display an explicit schematic fallback.</li>
            </ul>
            <input type="search" id="tf-smallbodies-search" placeholder="Search asteroid, comet, discoverer, mission…" value="${escapeHtml(smallBodyQuery)}" aria-label="Search asteroids and comets" />
            <div class="pill-row">
              <button type="button" class="pill-btn" data-tfsb-filter="all">All (${allCards.length})</button>
              <button type="button" class="pill-btn" data-tfsb-filter="asteroid">Asteroids (${astCount})</button>
              <button type="button" class="pill-btn" data-tfsb-filter="comet">Comets (${comCount})</button>
              <button type="button" class="pill-btn" data-tfsb-filter="neo">NEO / PHA</button>
              <button type="button" class="pill-btn" data-tfsb-filter="interstellar">Interstellar</button>
            </div>
          </div>
          <div class="tf-mission-grid" id="tf-smallbodies-list"></div>
        `;
        const searchEl = bodyEl.querySelector('#tf-smallbodies-search');
        searchEl?.addEventListener('input', () => {
          smallBodyQuery = searchEl.value;
          renderDialog({ fromRefresh: false });
        });
        for (const btn of bodyEl.querySelectorAll('[data-tfsb-filter]')) {
          btn.addEventListener('click', () => {
            smallBodyFilter = btn.dataset.tfsbFilter;
            renderDialog({ fromRefresh: false });
          });
        }
      }

      for (const btn of bodyEl.querySelectorAll('[data-tfsb-filter]')) {
        btn.className = `pill-btn ${btn.dataset.tfsbFilter === smallBodyFilter ? 'active active-sr' : ''}`;
      }

      const listEl = bodyEl.querySelector('#tf-smallbodies-list');
      if (listEl) {
        listEl.innerHTML = filtered.length === 0
          ? '<p class="muted-note">No asteroids or comets matched those filters.</p>'
          : filtered
              .map(
                (s) => `
                <article class="tf-mission-card" data-smallbody-id="${escapeHtml(s.id)}">
                  <div class="tf-mission-head">
                    <div class="tf-mission-thumb">${renderCompactThumb(s.id, s.name, s.kind, s.colorHex, assetRegistry)}</div>
                    <div class="tf-mission-meta">
                      <div class="tf-mission-title">${escapeHtml(s.name)}</div>
                      <div class="pill-row">
                        <span class="overlay-chip ${escapeHtml(s.badgeTone)}">${escapeHtml(s.badgeLabel)}</span>
                        ${s.discoveryYear ? `<span class="overlay-chip mono">${s.discoveryYear}</span>` : ''}
                      </div>
                      <div class="muted-note mono" style="font-size:10.5px;">R: ${escapeHtml(fmtSmallBodyRadius(s.radius_m))} &middot; M: ${escapeHtml(s.mass_kg !== null ? `${s.mass_kg.toExponential(2)} kg` : 'Unconstrained')}</div>
                    </div>
                  </div>
                  <div class="metric-sub">${escapeHtml(s.discovery || s.summary)}</div>
                  ${s.missions.length > 0 ? `<div class="muted-note" style="font-size:10.5px;"><strong>Missions:</strong> ${escapeHtml(s.missions.join(' · '))}</div>` : ''}
                  <div class="btn-row">
                    <button type="button" class="btn btn-sm btn-primary" data-tfdisc-focus="${escapeHtml(s.id)}">Focus 3D</button>
                    <button type="button" class="btn btn-sm" data-tfdisc-info="${escapeHtml(s.id)}">Info</button>
                    <button type="button" class="btn btn-sm" data-tfdisc-compare="${escapeHtml(s.id)}">Compare</button>
                  </div>
                </article>
              `,
              )
              .join('');
        attachMediaFallbacks(listEl);
        bindCardActions(listEl);
      }

      renderedTab = 'small-bodies';
      renderedExploreKey = exKey;
      return;
    }

    if (activeTab === 'timeline') {
      const exKey = `timeline|${timelineEraFilter}`;
      if (fromRefresh && renderedTab === 'timeline' && renderedExploreKey === exKey) return;
      if (badgeHost) badgeHost.innerHTML = '';

      const milestones = filterTimelineMilestones(DISCOVERY_TIMELINE_MILESTONES, { era: timelineEraFilter });
      bodyEl.innerHTML = `
        <div class="tf-mission-toolbar">
          <ul class="guide-points">
            <li><strong>Discovery &amp; Exploration Timeline:</strong> trace key Solar System milestones from Halley (1705) to the 2029 Apophis flyby. Entries with a pinned epoch include a <em>Jump to Epoch</em> action that moves TIMEFLOW directly to that date.</li>
          </ul>
          <div class="pill-row">
            <button type="button" class="pill-btn ${timelineEraFilter === 'all' ? 'active active-sr' : ''}" data-tftl-era="all">All (${DISCOVERY_TIMELINE_MILESTONES.length})</button>
            <button type="button" class="pill-btn ${timelineEraFilter === 'historical' ? 'active active-sr' : ''}" data-tftl-era="historical">1705–1976</button>
            <button type="button" class="pill-btn ${timelineEraFilter === 'exploration' ? 'active active-sr' : ''}" data-tftl-era="exploration">1977–2009</button>
            <button type="button" class="pill-btn ${timelineEraFilter === 'modern' ? 'active active-sr' : ''}" data-tftl-era="modern">2010–2025</button>
            <button type="button" class="pill-btn ${timelineEraFilter === 'upcoming' ? 'active active-gr' : ''}" data-tftl-era="upcoming">2029 Flyby</button>
          </div>
        </div>
        <div class="tf-timeline-list" id="tf-timeline-list">
          ${milestones
            .map(
              (ms) => `
              <div class="tf-timeline-item" data-milestone-id="${escapeHtml(ms.id)}">
                <div class="tf-timeline-top">
                  <div class="btn-row" style="gap:5px;">
                    <span class="tf-timeline-year">${escapeHtml(ms.dateLabel)}</span>
                    <strong>${escapeHtml(ms.title)}</strong>
                  </div>
                  <span class="overlay-chip">${escapeHtml(ms.category)}</span>
                </div>
                <div class="metric-sub">${escapeHtml(ms.summary)}</div>
                <div class="btn-row">
                  ${typeof ms.jdTdb === 'number' ? `<button type="button" class="btn btn-sm btn-primary" data-tfdisc-epoch="${ms.jdTdb}|${escapeHtml(ms.bodyId)}">Jump to Epoch →</button>` : `<button type="button" class="btn btn-sm btn-primary" data-tfdisc-focus="${escapeHtml(ms.bodyId)}">Focus 3D</button>`}
                  <button type="button" class="btn btn-sm" data-tfdisc-info="${escapeHtml(ms.bodyId)}">Info</button>
                </div>
              </div>
            `,
            )
            .join('')}
        </div>
      `;
      for (const btn of bodyEl.querySelectorAll('[data-tftl-era]')) {
        btn.addEventListener('click', () => {
          timelineEraFilter = btn.dataset.tftlEra;
          renderDialog({ fromRefresh: false });
        });
      }
      bindCardActions(bodyEl);
      renderedTab = 'timeline';
      renderedExploreKey = exKey;
      return;
    }

    const wiKey = `whatif|${currentSimMode}|${activeWhatIfId ?? ''}|${scenarios.length}`;
    if (fromRefresh && renderedTab === 'whatif' && renderedWhatIfKey === wiKey) return;
    const prevScroll = renderedTab === 'whatif' ? (bodyEl.scrollTop || 0) : 0;
    if (badgeHost) badgeHost.innerHTML = '';
    bodyEl.innerHTML = `
      <div class="callout warn" style="margin-bottom:8px;">
        <strong>Educational HYPOTHETICAL Mode:</strong> these scenarios deliberately alter planetary masses, orbital speeds, or spawn rogue perturbers inside TIMEFLOW’s Symplectic N-Body solver — never real future predictions. Use <em>Restore Real Ephemeris</em> anytime.
      </div>
      <div class="btn-row" style="margin-bottom:8px;">
        <button type="button" class="btn btn-sm btn-exact" id="tf-whatif-restore-btn">↺ Restore Real Solar System (Ephemeris)</button>
        <span class="overlay-chip" id="tf-disc-whatif-badge">${currentSimMode === 'sandbox' ? 'SANDBOX ACTIVE' : 'Standard Ephemeris / N-Body'}</span>
      </div>
      <div class="bench-list">
        ${scenarios
          .map(
            (sc) => `
            <div class="bench-row">
              <div class="bench-top">
                <span class="bench-title">${escapeHtml(sc.title)}</span>
                <button type="button" class="btn btn-sm ${activeWhatIfId === sc.id && currentSimMode === 'sandbox' ? 'btn-sr' : 'btn-warn'}" data-tfwhatif="${escapeHtml(sc.id)}">${activeWhatIfId === sc.id && currentSimMode === 'sandbox' ? 'Re-Run Scenario' : 'Run What-If →'}</button>
              </div>
              <div class="metric-sub">${escapeHtml(sc.summary)}</div>
            </div>
          `,
          )
          .join('')}
      </div>
    `;
    bodyEl.querySelector('#tf-whatif-restore-btn')?.addEventListener('click', () => {
      activeWhatIfId = null;
      currentSimMode = 'ephemeris';
      close();
      onRestoreReal?.();
    });
    for (const b of bodyEl.querySelectorAll('[data-tfwhatif]')) {
      b.addEventListener('click', () => {
        const sc = getWhatIfScenarios().find((x) => x.id === b.dataset.tfwhatif);
        if (!sc) return;
        activeWhatIfId = sc.id;
        currentSimMode = 'sandbox';
        close();
        onLaunchWhatIf?.(sc);
      });
    }
    bodyEl.scrollTop = prevScroll;
    renderedTab = 'whatif';
    renderedWhatIfKey = wiKey;
  }

  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) close();
  });
  dialogEl.addEventListener('close', () => {
    isOpen = false;
  });

  return {
    open({ tab = 'tours', idA = null, idB = null, simMode = 'ephemeris' } = {}) {
      if (DISCOVERY_TABS.some((t) => t.id === tab)) activeTab = tab;
      if (idA) distIdA = idA;
      if (idB) distIdB = idB;
      currentSimMode = simMode;
      renderedTab = '';
      renderedDistCatSig = '';
      renderedWhatIfKey = '';
      renderedExploreKey = '';
      isOpen = true;
      renderDialog({ fromRefresh: false });
      dialogEl.showModal?.();
    },
    refresh({ simMode = currentSimMode } = {}) {
      currentSimMode = simMode;
      if (isOpen) renderDialog({ fromRefresh: true });
    },
    close,
    startTour,
    stepTour,
    stopTour,
    getState: () => ({
      isOpen,
      activeTab,
      activeTourId: activeTour?.id ?? null,
      tourStopIdx,
      distIdA,
      distIdB,
      activeWhatIfId,
      missionStatusFilter,
      missionRegimeFilter,
      smallBodyFilter,
      timelineEraFilter,
    }),
    destroy() {
      stopTour();
      close();
      dialogEl.remove?.();
      hudEl?.remove?.();
    },
  };
}
