/**
 * RelativMap TIMEFLOW Stage 6 (v5.8.0) Discovery Radar, Curiosity Sparks,
 * 5 Physics Challenges, Interactive Transfer Planner & Cosmic Field Log (IndexedDB v4).
 */

import { escapeHtml } from './badges.js';

export const RADAR_HUB_TABS = Object.freeze([
  { id: 'radar', label: '1. Event Radar' },
  { id: 'transfers', label: '2. Transfer Planner' },
  { id: 'puzzles', label: '3. Physics Puzzles' },
  { id: 'log', label: '4. Cosmic Field Log' },
]);

export function createTimeflowDiscoveryRadarController({
  hostEl = null,
  sparkEl = null,
  engine = null,
  runsStore = null,
  inspector = null,
  toast = null,
  formatDuration = (s) => `${s.toFixed(1)} s`,
  getCatalog = () => [],
  getEpochSplit = () => ({ jdInt: 2451545, dayFrac: 0 }),
  getSnapshot = () => null,
  getSelectedId = () => 'earth',
  getScaleMode = () => 'enhanced',
  getFrameMode = () => 'inertial',
  onJumpToEvent = null,
  onPreviewTransfer = null,
  onAutoExecuteTransfer = null,
  onBridgeTorchship = null,
  onOpenBody = null,
} = {}) {
  if (!engine) return null;

  let activeTab = 'radar';
  let scanSpanDays = 60;
  let radarCategory = 'all';
  let lastScanWallMs = 0;
  let lastRadarResult = null;

  let txOriginId = 'earth';
  let txTargetId = 'mars';
  let txMode = 'lambert'; // 'hohmann' | 'lambert' | 'torchship'
  let txTofDays = 259;
  let txPrograde = true;
  let lastTransferRes = null;

  const solvedChallenges = new Set();
  const puzzleFeedback = new Map();
  let fieldLogEntries = [];
  let savedPlans = [];

  async function syncPersistentLists() {
    try {
      if (runsStore?.listFieldLogEntries) {
        fieldLogEntries = await runsStore.listFieldLogEntries();
      }
      if (runsStore?.listTimeflowScenarios) {
        savedPlans = await runsStore.listTimeflowScenarios();
      }
    } catch {
      // Safe memory fallback
    }
    render();
  }

  function refreshSpark() {
    if (!sparkEl || !engine.eventRadar) return;
    const text = engine.eventRadar.getContextSpark({
      selectedId: getSelectedId?.(),
      snapshot: getSnapshot?.(),
      frameMode: getFrameMode?.(),
      scaleMode: getScaleMode?.(),
    });
    sparkEl.innerHTML = `<span class="tf-spark-tag">WHY?</span> <span class="tf-spark-text">${escapeHtml(text)}</span>`;
  }

  function runRadarScan({ force = false } = {}) {
    if (!engine.eventRadar) return null;
    const nowMs = Date.now();
    // Strict <= 1 Hz throttle during automatic epoch jumps
    if (!force && lastRadarResult && (nowMs - lastScanWallMs) < 1000) {
      return lastRadarResult;
    }
    lastScanWallMs = nowMs;
    lastRadarResult = engine.eventRadar.scanUpcomingEvents({
      startSplitEpoch: getEpochSplit?.(),
      spanDays: scanSpanDays,
      stepDays: 0.5,
      maxEvents: 16,
    });
    render();
    return lastRadarResult;
  }

  function computeTransfer() {
    if (!engine.transfer) return null;
    const snap = getSnapshot?.();
    const ep = getEpochSplit?.();
    const ephem = (!snap?.bodies?.[txOriginId] || !snap?.bodies?.[txTargetId])
      ? engine.ephemeris.getAllStatesAtEpoch(ep, { frameOrigin: 'helio' }).value
      : snap;
    const orig = ephem.bodies?.[txOriginId];
    const targ = ephem.bodies?.[txTargetId];
    if (!orig || !targ) return null;
    if (txOriginId === txTargetId) {
      lastTransferRes = null;
      return null;
    }
    try {
      lastTransferRes = engine.transfer.planTransferBetweenBodies({
        originState: orig,
        targetState: targ,
        mode: txMode,
        tof_days: txTofDays,
        prograde: txPrograde,
      });
      return lastTransferRes;
    } catch (err) {
      toast?.(`Transfer solver: ${err.message}`);
      lastTransferRes = null;
      return null;
    }
  }

  async function saveObservationNote(title, summary, { category = 'observation', challengeId = null } = {}) {
    const ep = getEpochSplit?.();
    const jdTdb = (ep?.jdInt ?? 2451545) + (ep?.dayFrac ?? 0);
    const utcIso = engine.time.convertFromTdb(ep).utcOrUt1.iso;
    const item = {
      title,
      category,
      focusId: getSelectedId?.() || 'earth',
      epochJD: jdTdb,
      isoUtc: utcIso,
      summary,
      challengeId,
    };
    if (runsStore?.saveFieldLogEntry) {
      await runsStore.saveFieldLogEntry(item);
      fieldLogEntries = await runsStore.listFieldLogEntries();
    } else {
      fieldLogEntries = [{ id: `log-${Date.now().toString(36)}`, savedAt: new Date().toISOString(), ...item }, ...fieldLogEntries];
    }
    render();
    toast?.('Saved to Cosmic Field Log');
  }

  function render() {
    refreshSpark();
    if (!hostEl) return;

    const cat = getCatalog().filter((b) => b.kind === 'planet' || b.kind === 'dwarf-planet' || b.kind === 'asteroid' || b.kind === 'comet' || b.id === 'sun');
    const optsFor = (sel) => cat.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === sel ? ' selected' : ''}>${escapeHtml(b.name)}</option>`).join('');

    let bodyHtml = '';
    if (activeTab === 'radar') {
      const evAll = lastRadarResult?.value?.events ?? [];
      const evFiltered = radarCategory === 'all'
        ? evAll
        : evAll.filter((ev) => (radarCategory === 'eclipse' ? ev.category.startsWith('eclipse') : ev.category === radarCategory));
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Living Event Radar (Throttled &le; 1 Hz):</strong> dynamically scans live 3D Standish/ELP2000 cones for upcoming Solar/Lunar eclipses, Galilean shadow transits, planetary oppositions, and comet perihelions. Tap <em>Jump</em> to fly directly to that moment.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;align-items:center;">
          <label style="font-size:11px;">Horizon
            <select id="tf-radar-span" style="margin-left:4px;">
              <option value="14"${scanSpanDays === 14 ? ' selected' : ''}>14 days</option>
              <option value="60"${scanSpanDays === 60 ? ' selected' : ''}>60 days</option>
              <option value="180"${scanSpanDays === 180 ? ' selected' : ''}>180 days</option>
            </select>
          </label>
          <button id="tf-radar-scan-btn" class="btn btn-sm btn-primary" type="button">Scan Sky Now</button>
        </div>
        <div class="pill-row" style="margin-bottom:6px;">
          ${[
            { id: 'all', label: 'All' },
            { id: 'eclipse', label: 'Eclipses' },
            { id: 'jovian-transit', label: 'Jovian Shadows' },
            { id: 'opposition', label: 'Oppositions' },
            { id: 'perihelion', label: 'Comets' },
          ].map((f) => `<button type="button" class="pill-btn ${radarCategory === f.id ? 'active active-sr' : ''}" data-tfradcat="${f.id}">${escapeHtml(f.label)}</button>`).join('')}
        </div>
        <div class="bench-list" style="max-height:220px;overflow:auto;">
          ${evFiltered.length === 0
            ? `<div class="muted" style="font-size:11px;">Tap <em>Scan Sky Now</em> to scan ${scanSpanDays} days forward from current TIMEFLOW epoch.</div>`
            : evFiltered.map((ev) => `
              <div class="bench-row">
                <div class="bench-top">
                  <span class="bench-title">${escapeHtml(ev.title)}</span>
                  <div class="btn-row">
                    <button type="button" class="btn btn-sm btn-exact" data-tfradjump="${escapeHtml(ev.id)}">Jump (&Delta;${ev.offsetDays.toFixed(1)}d)</button>
                    <button type="button" class="btn btn-sm" data-tfradlog="${escapeHtml(ev.id)}">+ Log</button>
                  </div>
                </div>
                <div class="metric-sub">${escapeHtml(ev.spark)}</div>
              </div>
            `).join('')}
        </div>
      `;
    } else if (activeTab === 'transfers') {
      const tx = computeTransfer();
      const tv = tx?.value ?? null;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Orbital &amp; 1g Torchship Transfer Planner:</strong> compare circular <em>Hohmann</em> launch windows, exact Stumpff <em>Universal Lambert</em> trajectories (with 180&deg; collinear guard), or hypothetical <em>1g Relativistic Torchship</em> proper time dilation &tau; vs Coordinate t.</li>
        </ul>
        <div class="tf-cmp-picker-row" style="margin-bottom:6px;">
          <select id="tf-tx-origin" aria-label="Transfer Origin">${optsFor(txOriginId)}</select>
          <span class="mono" style="font-size:11px;">&rarr;</span>
          <select id="tf-tx-target" aria-label="Transfer Target">${optsFor(txTargetId)}</select>
        </div>
        <div class="pill-row" style="margin-bottom:6px;">
          ${[
            { id: 'hohmann', label: 'Hohmann Circular' },
            { id: 'lambert', label: 'Universal Lambert' },
            { id: 'torchship', label: '1g Torchship (SR)' },
          ].map((m) => `<button type="button" class="pill-btn ${txMode === m.id ? 'active active-sr' : ''}" data-tftxmode="${m.id}">${escapeHtml(m.label)}</button>`).join('')}
        </div>
        ${txMode === 'lambert' ? `
          <div class="field-grid" style="margin-bottom:6px;align-items:end;">
            <div class="field">
              <label for="tf-tx-tof">Time of Flight (TOF): <span id="tf-tx-tof-val" class="mono">${txTofDays} days</span></label>
              <input id="tf-tx-tof" type="range" min="15" max="1200" step="1" value="${txTofDays}" />
            </div>
            <div class="btn-row">
              <button id="tf-tx-prograde" class="pill-btn ${txPrograde ? 'active active-exact' : ''}" type="button">${txPrograde ? 'Prograde Transfer' : 'Retrograde Transfer'}</button>
            </div>
          </div>
        ` : ''}
        <div id="tf-tx-badge-slot" style="margin-bottom:6px;"></div>
        ${tv ? `
          <div class="metric-grid cols-3" style="margin-bottom:6px;">
            ${txMode === 'torchship' ? `
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">Distance</span></div>
                <div class="metric-value mono" style="font-size:11.5px;">${tv.distance_AU.toFixed(3)} AU</div>
                <div class="metric-sub mono">Flip @ midpoint 1g</div>
              </div>
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">Coord t / Proper &tau;</span></div>
                <div class="metric-value sr mono" style="font-size:11.5px;">${tv.coordTime_days.toFixed(2)} d / ${tv.properTime_days.toFixed(2)} d</div>
                <div class="metric-sub mono">&Delta;(t-&tau;) ${tv.timeDilationDiff_s.toExponential(2)} s</div>
              </div>
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">Peak Speed / &gamma;</span></div>
                <div class="metric-value warn mono" style="font-size:11.5px;">${(tv.peakBeta * 100).toFixed(2)}% c</div>
                <div class="metric-sub mono">&gamma; = ${tv.peakGamma.toFixed(4)}</div>
              </div>
            ` : `
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">Transfer TOF</span></div>
                <div class="metric-value exact mono" style="font-size:11.5px;">${tv.tof_days.toFixed(1)} days</div>
                <div class="metric-sub mono">e = ${(tv.eTransfer ?? tv.e ?? 0).toFixed(3)}</div>
              </div>
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">&Delta;v Total (Dep+Arr)</span></div>
                <div class="metric-value sr mono" style="font-size:11.5px;">${(tv.dvTotal_kms ?? (tv.v1Speed_ms / 1000)).toFixed(2)} km/s</div>
                <div class="metric-sub mono">${tv.dvDeparture_ms ? `Dep ${(tv.dvDeparture_ms / 1000).toFixed(2)} · Arr ${(tv.dvArrival_ms / 1000).toFixed(2)}` : 'Keplerian v1'}</div>
              </div>
              <div class="metric-box">
                <div class="metric-top"><span class="metric-label">${txMode === 'hohmann' ? 'Phase Wait' : 'Closure Residual'}</span></div>
                <div class="metric-value mono" style="font-size:11.5px;">${txMode === 'hohmann' ? `${tv.waitDays.toFixed(0)} d (${tv.requiredPhase_deg.toFixed(1)}°)` : `${(tv.closureResidual_m / 1000).toFixed(1)} km`}</div>
                <div class="metric-sub mono">${txMode === 'hohmann' ? `Now ${tv.currentPhase_deg.toFixed(1)}°` : (tv.collinearGuardApplied ? '180° guard active' : `dν ${tv.deltaNu_deg.toFixed(1)}°`)}</div>
              </div>
            `}
          </div>
          <div class="btn-row">
            <button id="tf-tx-preview-btn" class="btn btn-sm btn-primary" type="button">Preview Arc in 3D</button>
            <button id="tf-tx-exec-btn" class="btn btn-sm btn-warn" type="button">Auto-Execute &amp; Ride</button>
            ${txMode === 'torchship' ? `<button id="tf-tx-transit-btn" class="btn btn-sm btn-sr" type="button">Open in Transit &#8644;</button>` : ''}
            <button id="tf-tx-save-btn" class="btn btn-sm" type="button">Save Plan</button>
          </div>
        ` : `<div class="muted" style="font-size:11px;">Select two distinct bodies to compute orbital transfer trajectories.</div>`}
      `;
    } else if (activeTab === 'puzzles') {
      const chList = engine.eventRadar?.challenges ?? [];
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>5 Curiosity Physics Challenges:</strong> test real predictions verified against RelativMap’s GR, Kepler, Lagrange, Apophis, and Sky-Dome models. Solved answers automatically save to your Cosmic Field Log.</li>
        </ul>
        <div class="bench-list" style="max-height:240px;overflow:auto;">
          ${chList.map((ch) => {
            const solved = solvedChallenges.has(ch.id);
            const fb = puzzleFeedback.get(ch.id);
            return `
              <div class="bench-row">
                <div class="bench-top">
                  <span class="bench-title">${escapeHtml(ch.title)}</span>
                  <div class="btn-row">
                    <span class="pill-btn ${solved ? 'active active-exact' : ''}" style="font-size:10px;">${solved ? 'Solved' : escapeHtml(ch.difficulty)}</span>
                    <button type="button" class="btn btn-sm" data-tfchfocus="${escapeHtml(ch.focusBodyId)}">Inspect</button>
                  </div>
                </div>
                <div class="metric-sub" style="margin-bottom:4px;">${escapeHtml(ch.prompt)}</div>
                <div class="btn-row">
                  <input type="number" step="any" data-tfchin="${escapeHtml(ch.id)}" placeholder="${escapeHtml(ch.unit)}" style="max-width:120px;font-size:11px;" />
                  <button type="button" class="btn btn-sm btn-primary" data-tfchcheck="${escapeHtml(ch.id)}">Check</button>
                </div>
                ${fb ? `<div class="metric-sub" style="margin-top:4px;color:${fb.passed ? '#34D399' : '#FBBF24'};">${escapeHtml(fb.feedback)}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Personal Cosmic Field Log (Offline IndexedDB v4):</strong> capture discoveries, eclipse sightings, maneuver benchmarks, and solved puzzles across offline sessions and Workspace JSON backups.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;">
          <input id="tf-log-note-input" type="text" placeholder="Note about current epoch/world..." style="flex:1;min-width:140px;font-size:11px;" />
          <button id="tf-log-add-btn" class="btn btn-sm btn-primary" type="button">+ Capture Epoch Note</button>
        </div>
        <div class="bench-list" style="max-height:220px;overflow:auto;">
          ${fieldLogEntries.length === 0
            ? `<div class="muted" style="font-size:11px;">No observations logged yet. Capture a note or solve a puzzle above!</div>`
            : fieldLogEntries.map((entry) => `
              <div class="bench-row">
                <div class="bench-top">
                  <span class="bench-title">${escapeHtml(entry.title)}</span>
                  <div class="btn-row">
                    <button type="button" class="btn btn-sm btn-exact" data-tflogjump="${escapeHtml(entry.id)}">Jump</button>
                    <button type="button" class="btn btn-sm" data-tflogdel="${escapeHtml(entry.id)}">&times;</button>
                  </div>
                </div>
                <div class="metric-sub mono">${escapeHtml(entry.isoUtc || `JD ${Number(entry.epochJD).toFixed(2)}`)} &middot; ${escapeHtml(entry.summary)}</div>
              </div>
            `).join('')}
        </div>
        ${savedPlans.length > 0 ? `<div class="metric-sub mono" style="margin-top:4px;">Saved Transfer Scenarios: ${savedPlans.length}</div>` : ''}
      `;
    }

    hostEl.innerHTML = `
      <div class="tf-radar-card">
        <div class="manual-nav" role="tablist" aria-label="TIMEFLOW Discovery Radar Tabs" style="margin-bottom:8px;">
          ${RADAR_HUB_TABS.map((t) => `<button type="button" class="manual-nav-btn ${t.id === activeTab ? 'active' : ''}" data-tfradtab="${t.id}">${escapeHtml(t.label)}</button>`).join('')}
        </div>
        ${bodyHtml}
      </div>
    `;

    for (const tb of hostEl.querySelectorAll('[data-tfradtab]')) {
      tb.addEventListener('click', () => {
        activeTab = tb.dataset.tfradtab;
        render();
      });
    }

    if (activeTab === 'radar') {
      hostEl.querySelector('#tf-radar-span')?.addEventListener('change', (e) => {
        scanSpanDays = Number(e.target.value) || 60;
      });
      hostEl.querySelector('#tf-radar-scan-btn')?.addEventListener('click', () => runRadarScan({ force: true }));
      for (const pill of hostEl.querySelectorAll('[data-tfradcat]')) {
        pill.addEventListener('click', () => {
          radarCategory = pill.dataset.tfradcat;
          render();
        });
      }
      for (const btn of hostEl.querySelectorAll('[data-tfradjump]')) {
        btn.addEventListener('click', () => {
          const ev = (lastRadarResult?.value?.events ?? []).find((x) => x.id === btn.dataset.tfradjump);
          if (ev) onJumpToEvent?.(ev);
        });
      }
      for (const btn of hostEl.querySelectorAll('[data-tfradlog]')) {
        btn.addEventListener('click', () => {
          const ev = (lastRadarResult?.value?.events ?? []).find((x) => x.id === btn.dataset.tfradlog);
          if (ev) saveObservationNote(ev.title, ev.spark, { category: ev.category });
        });
      }
    } else if (activeTab === 'transfers') {
      const slot = hostEl.querySelector('#tf-tx-badge-slot');
      if (slot && lastTransferRes && inspector?.makeBadgeButton) {
        slot.appendChild(inspector.makeBadgeButton(lastTransferRes, 'Transfer Trajectory Analysis'));
      }
      hostEl.querySelector('#tf-tx-origin')?.addEventListener('change', (e) => {
        txOriginId = e.target.value;
        render();
      });
      hostEl.querySelector('#tf-tx-target')?.addEventListener('change', (e) => {
        txTargetId = e.target.value;
        render();
      });
      for (const pill of hostEl.querySelectorAll('[data-tftxmode]')) {
        pill.addEventListener('click', () => {
          txMode = pill.dataset.tftxmode;
          render();
        });
      }
      hostEl.querySelector('#tf-tx-tof')?.addEventListener('input', (e) => {
        txTofDays = Number(e.target.value) || 259;
        render();
      });
      hostEl.querySelector('#tf-tx-prograde')?.addEventListener('click', () => {
        txPrograde = !txPrograde;
        render();
      });
      hostEl.querySelector('#tf-tx-preview-btn')?.addEventListener('click', () => {
        if (lastTransferRes?.value) {
          onPreviewTransfer?.(lastTransferRes.value);
          toast?.(`Rendered ${txMode.toUpperCase()} ghost transfer (${txOriginId} → ${txTargetId})`);
        }
      });
      hostEl.querySelector('#tf-tx-exec-btn')?.addEventListener('click', () => {
        if (lastTransferRes?.value) {
          onAutoExecuteTransfer?.({
            originId: txOriginId,
            targetId: txTargetId,
            mode: txMode,
            plan: lastTransferRes.value,
          });
        }
      });
      hostEl.querySelector('#tf-tx-transit-btn')?.addEventListener('click', () => {
        if (lastTransferRes?.value) onBridgeTorchship?.(lastTransferRes.value, txOriginId, txTargetId);
      });
      hostEl.querySelector('#tf-tx-save-btn')?.addEventListener('click', async () => {
        if (!lastTransferRes?.value) return;
        const ep = getEpochSplit?.();
        const sc = {
          title: `${txOriginId} → ${txTargetId} (${txMode})`,
          mode: txMode,
          originId: txOriginId,
          targetId: txTargetId,
          epochJD: (ep?.jdInt ?? 2451545) + (ep?.dayFrac ?? 0),
          payload: { tof_days: lastTransferRes.value.tof_days ?? lastTransferRes.value.coordTime_days },
        };
        if (runsStore?.saveTimeflowScenario) {
          await runsStore.saveTimeflowScenario(sc);
          savedPlans = await runsStore.listTimeflowScenarios();
        } else {
          savedPlans = [sc, ...savedPlans];
        }
        toast?.('Transfer scenario saved offline');
        render();
      });
    } else if (activeTab === 'puzzles') {
      for (const btn of hostEl.querySelectorAll('[data-tfchfocus]')) {
        btn.addEventListener('click', () => onOpenBody?.(btn.dataset.tfchfocus));
      }
      for (const btn of hostEl.querySelectorAll('[data-tfchcheck]')) {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.tfchcheck;
          const inp = hostEl.querySelector(`[data-tfchin="${cid}"]`);
          const res = engine.eventRadar.evaluateChallengeAttempt(cid, inp?.value ?? '');
          puzzleFeedback.set(cid, res);
          if (res.passed) {
            solvedChallenges.add(cid);
            saveObservationNote(`Solved: ${res.challenge.title}`, res.feedback, { category: 'challenge', challengeId: cid });
          } else {
            render();
          }
        });
      }
    } else {
      hostEl.querySelector('#tf-log-add-btn')?.addEventListener('click', () => {
        const inp = hostEl.querySelector('#tf-log-note-input');
        const txt = (inp?.value ?? '').trim() || engine.eventRadar.getContextSpark({ selectedId: getSelectedId?.(), snapshot: getSnapshot?.(), frameMode: getFrameMode?.(), scaleMode: getScaleMode?.() });
        saveObservationNote(`Epoch Observation (${getSelectedId?.() || 'sun'})`, txt, { category: 'observation' });
      });
      for (const btn of hostEl.querySelectorAll('[data-tflogjump]')) {
        btn.addEventListener('click', () => {
          const entry = fieldLogEntries.find((x) => x.id === btn.dataset.tflogjump);
          if (entry) onJumpToEvent?.({ jdTdb: entry.epochJD, focusId: entry.focusId, title: entry.title });
        });
      }
      for (const btn of hostEl.querySelectorAll('[data-tflogdel]')) {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.tflogdel;
          if (runsStore?.removeFieldLogEntry) {
            await runsStore.removeFieldLogEntry(id);
            fieldLogEntries = await runsStore.listFieldLogEntries();
          } else {
            fieldLogEntries = fieldLogEntries.filter((x) => x.id !== id);
          }
          render();
        });
      }
    }
  }

  render();
  syncPersistentLists();

  return {
    render,
    refreshSpark,
    runRadarScan,
    setTab: (tabId) => {
      activeTab = tabId;
      render();
    },
    getState: () => ({
      activeTab,
      scanSpanDays,
      radarCount: lastRadarResult?.value?.count ?? 0,
      txMode,
      txOriginId,
      txTargetId,
      solvedCount: solvedChallenges.size,
      fieldLogCount: fieldLogEntries.length,
    }),
    destroy: () => {
      if (hostEl) hostEl.innerHTML = '';
      if (sparkEl) sparkEl.innerHTML = '';
    },
  };
}
