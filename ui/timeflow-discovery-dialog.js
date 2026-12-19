/**
 * RelativMap TIMEFLOW 5.2 Stage 7 — Discovery Tours, Floating Tour HUD,
 * Live Pairwise Distance & Light-Time Calculator, and What-If Sandbox Controller.
 */

import { escapeHtml } from './badges.js';

export const DISCOVERY_TABS = Object.freeze([
  { id: 'tours', label: '1. Guided Tours' },
  { id: 'distance', label: '2. Distance & Light-Time' },
  { id: 'whatif', label: '3. What-If Experiments' },
]);

export function createTimeflowDiscoveryController({
  hostDocument = null,
  stageEl = null,
  inspector = null,
  formatDuration = (s) => `${s.toFixed(2)} s`,
  getCatalog = () => [],
  getTours = () => [],
  getWhatIfScenarios = () => [],
  measureDistance = null,
  onVisitTourStop = null,
  onOpenInfo = null,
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

  function renderDialog() {
    if (!isOpen) return;
    const tours = getTours();
    const scenarios = getWhatIfScenarios();
    const catalog = getCatalog();

    let bodyHtml = '';
    let distBadgeRes = null;

    if (activeTab === 'tours') {
      bodyHtml = `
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
    } else if (activeTab === 'distance') {
      const optionsFor = (sel) =>
        catalog.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === sel ? ' selected' : ''}>${escapeHtml(b.name)} [${escapeHtml(b.kind)}]</option>`).join('');
      let distData = null;
      let distErr = null;
      try {
        distBadgeRes = measureDistance?.(distIdA, distIdB);
        distData = distBadgeRes?.value ?? null;
      } catch (err) {
        distErr = err.message;
      }
      bodyHtml = `
        <div class="tf-cmp-picker-row">
          <select id="tf-dist-select-a" aria-label="Distance Origin A">${optionsFor(distIdA)}</select>
          <button id="tf-dist-swap-btn" class="btn btn-sm btn-sr" type="button">&harr; Swap</button>
          <select id="tf-dist-select-b" aria-label="Distance Target B">${optionsFor(distIdB)}</select>
        </div>
        ${
          distErr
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
              : ''
        }
      `;
    } else {
      bodyHtml = `
        <div class="callout warn" style="margin-bottom:8px;">
          <strong>Educational HYPOTHETICAL Mode:</strong> these scenarios deliberately alter planetary masses, orbital speeds, or spawn rogue perturbers inside TIMEFLOW’s Symplectic N-Body solver — never real future predictions. Use <em>Restore Real Ephemeris</em> anytime.
        </div>
        <div class="btn-row" style="margin-bottom:8px;">
          <button type="button" class="btn btn-sm btn-exact" id="tf-whatif-restore-btn">↺ Restore Real Solar System (Ephemeris)</button>
          <span class="overlay-chip">${currentSimMode === 'sandbox' ? 'SANDBOX ACTIVE' : 'Standard Ephemeris / N-Body'}</span>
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
    }

    dialogEl.innerHTML = `
      <div class="manual-header">
        <div class="manual-title-wrap">
          <h2 id="tf-discovery-title" class="manual-title">Cosmic Tours, Distance &amp; What-If Labs</h2>
          <span id="tf-disc-badge-host"></span>
        </div>
        <button id="tf-disc-close-btn" class="btn btn-sm" type="button">Close</button>
      </div>
      <div class="manual-controls tf-info-controls">
        <ul class="guide-points">
          <li><strong>Explore Guided &amp; Hypothetical Tools:</strong> launch curated multi-stop <em>Guided Tours</em>, compute exact epoch <em>Distances &amp; Light Travel Times</em> between any two targets, or run marked <em>HYPOTHETICAL</em> What-If orbital experiments in Symplectic N-Body.</li>
        </ul>
        <div class="manual-nav" id="tf-disc-tabs" role="tablist" aria-label="Discovery Labs Tabs">
          ${DISCOVERY_TABS.map((t) => `<button type="button" class="manual-nav-btn ${t.id === activeTab ? 'active' : ''}" data-tfdisctab="${t.id}">${escapeHtml(t.label)}</button>`).join('')}
        </div>
      </div>
      <div class="manual-body tf-info-body" id="tf-disc-body">
        ${bodyHtml}
      </div>
    `;

    const badgeHost = dialogEl.querySelector('#tf-disc-badge-host');
    if (badgeHost && distBadgeRes && inspector?.makeBadgeButton) {
      badgeHost.appendChild(inspector.makeBadgeButton(distBadgeRes, 'Pairwise Distance & Light-Time'));
    }

    dialogEl.querySelector('#tf-disc-close-btn')?.addEventListener('click', close);
    for (const tb of dialogEl.querySelectorAll('[data-tfdisctab]')) {
      tb.addEventListener('click', () => {
        activeTab = tb.dataset.tfdisctab;
        renderDialog();
      });
    }

    if (activeTab === 'tours') {
      for (const b of dialogEl.querySelectorAll('[data-tfstart-tour]')) {
        b.addEventListener('click', () => startTour(b.dataset.tfstartTour, { stopIndex: 0, closeDialog: true }));
      }
      for (const b of dialogEl.querySelectorAll('[data-tfstop-tour]')) {
        b.addEventListener('click', () => stopTour());
      }
      for (const b of dialogEl.querySelectorAll('[data-tftour-jump]')) {
        b.addEventListener('click', () => {
          const [tId, sIdx] = b.dataset.tftourJump.split(':');
          startTour(tId, { stopIndex: Number(sIdx) || 0, closeDialog: true });
        });
      }
    } else if (activeTab === 'distance') {
      const sA = dialogEl.querySelector('#tf-dist-select-a');
      const sB = dialogEl.querySelector('#tf-dist-select-b');
      sA?.addEventListener('change', () => {
        distIdA = sA.value;
        renderDialog();
      });
      sB?.addEventListener('change', () => {
        distIdB = sB.value;
        renderDialog();
      });
      dialogEl.querySelector('#tf-dist-swap-btn')?.addEventListener('click', () => {
        const tmp = distIdA;
        distIdA = distIdB;
        distIdB = tmp;
        renderDialog();
      });
      dialogEl.querySelector('#tf-dist-beam-btn')?.addEventListener('click', () => {
        close();
        onDrawBeam?.(distIdA, distIdB);
      });
      dialogEl.querySelector('#tf-dist-transit-btn')?.addEventListener('click', () => {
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
    } else {
      dialogEl.querySelector('#tf-whatif-restore-btn')?.addEventListener('click', () => {
        activeWhatIfId = null;
        currentSimMode = 'ephemeris';
        close();
        onRestoreReal?.();
      });
      for (const b of dialogEl.querySelectorAll('[data-tfwhatif]')) {
        b.addEventListener('click', () => {
          const sc = getWhatIfScenarios().find((x) => x.id === b.dataset.tfwhatif);
          if (!sc) return;
          activeWhatIfId = sc.id;
          currentSimMode = 'sandbox';
          close();
          onLaunchWhatIf?.(sc);
        });
      }
    }
  }

  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) close();
  });

  return {
    open({ tab = 'tours', idA = null, idB = null, simMode = 'ephemeris' } = {}) {
      if (DISCOVERY_TABS.some((t) => t.id === tab)) activeTab = tab;
      if (idA) distIdA = idA;
      if (idB) distIdB = idB;
      currentSimMode = simMode;
      isOpen = true;
      renderDialog();
      dialogEl.showModal?.();
    },
    refresh({ simMode = currentSimMode } = {}) {
      currentSimMode = simMode;
      if (isOpen) renderDialog();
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
    }),
    destroy() {
      stopTour();
      close();
      dialogEl.remove?.();
      hudEl?.remove?.();
    },
  };
}
