/**
 * Workspace 5: Verify (Benchmarks, 5-Tier Legend, Editable Home City/Gazetteer, Constants).
 */

import { escapeHtml } from './badges.js';
import { buildDiagnosticsReport } from '../core/diagnostics.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { detectExportCapabilities } from './export-helper.js';

export function mountVerifyView(container, { engine, inspector, toast, runsStore = null, storageAdapter = null, onGazetteerChange, onRunsChange = null, onOpenManual, exportDialog }) {
  const readFavRaw = () =>
    storageAdapter?.get?.('relativmap.timeflow.favourites.v1') ??
    (typeof localStorage !== 'undefined' ? localStorage.getItem('relativmap.timeflow.favourites.v1') : null);
  const writeFavRaw = (val) => {
    if (storageAdapter?.set) storageAdapter.set('relativmap.timeflow.favourites.v1', val);
    else if (typeof localStorage !== 'undefined') localStorage.setItem('relativmap.timeflow.favourites.v1', val);
  };
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Published Experiment Benchmarks</h2>
        <button type="button" class="btn btn-sm btn-primary" id="ver-rerun-btn">Re-run Live</button>
      </div>
      <ul class="guide-points">
        <li><strong>What this verifies:</strong> executes the exact same <span class="mono">core/</span> physics engine live in your browser against published experiments (GPS, ISS, JILA, NIST, GP-A, Eddington, Mercury, muons, Hafele&ndash;Keating).</li>
        <li><strong>Re-run Live:</strong> recalculates every test from scratch; green <em>PASS</em> means computed output agrees within the stated tolerance.</li>
      </ul>
      <div id="ver-summary" class="callout exact" style="margin-bottom:10px;"></div>
      <div id="ver-bench-list" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Predict-First Field Challenges</h2>
        <span class="mono muted-note" id="ver-challenge-score">0/8 Mastered</span>
      </div>
      <ul class="guide-points">
        <li><strong>Predict before calculating:</strong> pick your physics intuition first, then verify it live against RelativMap&rsquo;s exact engine formulas. Progress stays saved offline.</li>
      </ul>
      <div class="pill-row" id="ver-challenge-tabs" style="margin-bottom:8px;"></div>
      <div id="ver-challenge-stage" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Editable Home City &amp; Gazetteer</h2>
        <span class="mono muted-note" id="ver-city-count"></span>
      </div>
      <ul class="guide-points">
        <li><strong>Set Home:</strong> changes the default reference city across Atlas &amp; Gravity (no location permission ever requested).</li>
        <li><strong>Filter / Edit / Del:</strong> filter by city, country, or observatory name; <em>(Ref)</em> items are protected physics/orbital baselines.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-city-filter" type="text" placeholder="Filter cities or observatories (e.g. LIGO, CERN, India)..." aria-label="Filter gazetteer locations" autocomplete="off" />
      </div>
      <div id="ver-city-list" class="list-stack" style="margin-bottom:10px;"></div>
      <hr class="divider" />
      <form id="ver-add-form" class="list-stack" style="margin-top:8px;">
        <div class="card-title" id="ver-form-title">Add Custom Location</div>
        <ul class="guide-points">
          <li><strong>Coordinates:</strong> enter decimal degrees (use negative numbers for <strong>South</strong> latitude or <strong>West</strong> longitude) and elevation in meters above sea level.</li>
          <li><strong>Export / Preview / Import JSON:</strong> back up your custom city list locally, copy it inside Android APKs, or move it to another device.</li>
        </ul>
        <input type="hidden" id="ver-edit-id" value="" />
        <div class="field-grid">
          <div class="field">
            <label for="ver-name">Name</label>
            <input id="ver-name" type="text" required placeholder="e.g. Ranchi" />
          </div>
          <div class="field">
            <label for="ver-country">Country / Region</label>
            <input id="ver-country" type="text" placeholder="e.g. India" />
          </div>
          <div class="field">
            <label for="ver-lat">Latitude (-90..90)</label>
            <input id="ver-lat" type="number" step="any" min="-90" max="90" required placeholder="23.3441" />
          </div>
          <div class="field">
            <label for="ver-lon">Longitude (-180..180)</label>
            <input id="ver-lon" type="number" step="any" min="-180" max="180" required placeholder="85.3096" />
          </div>
        </div>
        <div class="field">
          <label for="ver-elev">Elevation (meters above sea level)</label>
          <input id="ver-elev" type="number" step="any" required placeholder="651" />
        </div>
        <div class="btn-row">
          <button type="submit" class="btn btn-sr" id="ver-save-btn">Save Location</button>
          <button type="button" class="btn" id="ver-cancel-edit" style="display:none;">Cancel</button>
          <button type="button" class="btn" id="ver-export-btn">Export JSON</button>
          <button type="button" class="btn" id="ver-copy-json-btn">Preview / Copy JSON</button>
          <button type="button" class="btn" id="ver-import-btn">Import JSON</button>
        </div>
        <input id="ver-import-file" type="file" accept="application/json,.json" style="display:none;" />
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Five Accuracy Tiers</h2>
        <button type="button" class="btn btn-sm btn-sr" id="ver-open-manual">Open Manual</button>
      </div>
      <ul class="guide-points">
        <li>Every calculation card displays one of these badges — tap any badge anywhere in the app to inspect its exact model assumptions.</li>
      </ul>
      <div id="ver-tier-legend" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Equation &amp; Numerical Reference Sheet</h2>
        <span class="mono muted-note" id="ver-formula-count"></span>
      </div>
      <ul class="guide-points">
        <li>Inspect every exact equation, variable definition, and numerical stability guard used inside RelativMap&rsquo;s offline physics engine.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-formula-filter" type="text" placeholder="Search equations (e.g. Kerr, Doppler, Ackeret, W0, Terrell)..." aria-label="Filter formula reference" autocomplete="off" />
      </div>
      <div id="ver-formula-list" class="list-stack"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Scientific Constants &amp; Provenance</h2>
      </div>
      <ul class="guide-points">
        <li>All physical constants below are read-only (deeply frozen at runtime) and sourced from SI, CODATA 2022, WGS84, IAG 2015, and IAU 2015.</li>
      </ul>
      <div class="field" style="margin-bottom:8px;">
        <input id="ver-const-filter" type="text" placeholder="Filter constants (e.g. W0, CODATA, WGS84, GM_sun)..." aria-label="Filter scientific constants" autocomplete="off" />
      </div>
      <div id="ver-constants-list"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Full Workspace Backup &amp; Self-Diagnostics</h2>
        <button type="button" class="btn btn-sm btn-primary" id="ver-diag-rerun">Audit Health</button>
      </div>
      <ul class="guide-points">
        <li><strong>Full Backup JSON:</strong> packages your Home city, custom places, Saved Voyages, Field Challenge progress, and Experiment Bus state into 1 file so upgrading or switching devices preserves everything.</li>
        <li><strong>Self-Diagnostics:</strong> live runtime audit of frozen constants, Float64 cancellation safety, local storage backends, and offline cache readiness.</li>
      </ul>
      <div id="ver-diag-grid" class="metric-grid" style="margin-bottom:10px;"></div>
      <div class="btn-row">
        <button type="button" class="btn btn-sr" id="ver-backup-export">Export Full Backup</button>
        <button type="button" class="btn" id="ver-backup-preview">Preview / Copy Backup</button>
        <button type="button" class="btn" id="ver-backup-import">Restore Full Backup</button>
      </div>
      <input id="ver-backup-file" type="file" accept="application/json,.json" style="display:none;" />
    </div>
  `;

  const summaryEl = container.querySelector('#ver-summary');
  const benchList = container.querySelector('#ver-bench-list');
  const challengeScoreEl = container.querySelector('#ver-challenge-score');
  const challengeTabsEl = container.querySelector('#ver-challenge-tabs');
  const challengeStageEl = container.querySelector('#ver-challenge-stage');
  const cityList = container.querySelector('#ver-city-list');
  const cityCount = container.querySelector('#ver-city-count');
  const cityFilter = container.querySelector('#ver-city-filter');
  const formulaFilter = container.querySelector('#ver-formula-filter');
  const formulaCount = container.querySelector('#ver-formula-count');
  const formulaList = container.querySelector('#ver-formula-list');
  const constFilter = container.querySelector('#ver-const-filter');
  const form = container.querySelector('#ver-add-form');
  const formTitle = container.querySelector('#ver-form-title');
  const editIdInput = container.querySelector('#ver-edit-id');
  const nameInput = container.querySelector('#ver-name');
  const countryInput = container.querySelector('#ver-country');
  const latInput = container.querySelector('#ver-lat');
  const lonInput = container.querySelector('#ver-lon');
  const elevInput = container.querySelector('#ver-elev');
  const cancelEditBtn = container.querySelector('#ver-cancel-edit');
  const importFile = container.querySelector('#ver-import-file');

  function renderBenchmarks() {
    const report = engine.runBenchmarks();
    summaryEl.className = `callout ${report.allPassed ? 'exact' : 'warn'}`;
    summaryEl.innerHTML = report.allPassed
      ? `<strong>${report.passedCount}/${report.total} benchmarks PASSED</strong> — live browser execution of pure <span class="mono">core/</span> engine matches published references.`
      : `<strong>${report.passedCount}/${report.total} benchmarks passed</strong> — inspect failing items below.`;

    benchList.innerHTML = '';
    for (const r of report.results) {
      const row = document.createElement('div');
      row.className = 'bench-row';
      const compStr = Math.abs(r.computed) < 1e-4 && r.computed !== 0 ? r.computed.toExponential(4) : r.computed.toFixed(4);
      const refStr = Math.abs(r.publishedValue) < 1e-4 && r.publishedValue !== 0 ? r.publishedValue.toExponential(4) : String(r.publishedValue);
      const tierMeta = engine.accuracy.ACCURACY_TIER_META[r.tier];
      const originChip = r.benchmarkOrigin ? `<span class="muted-note mono">[${escapeHtml(r.benchmarkOrigin)}]</span>` : '';
      const diagHtml = r.diagnosis
        ? `<div class="muted-note" style="font-size:11px;margin-top:2px;color:${r.passed ? 'var(--color-gr)' : 'var(--color-warn)'};"><strong>Note:</strong> ${escapeHtml(r.diagnosis)}</div>`
        : '';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(r.title)} ${originChip}</span>
          <span class="status-tag ${r.passed ? 'pass' : 'fail'}">${r.passed ? 'PASS' : 'FAIL'}</span>
        </div>
        <div class="mono" style="font-size:11.5px;color:var(--text-secondary);">
          computed: <strong style="color:var(--text-primary);">${escapeHtml(compStr)}</strong> ${escapeHtml(r.unit)}
          &nbsp;|&nbsp; ref: ${escapeHtml(refStr)}
          &nbsp;|&nbsp; L${escapeHtml(r.scientificLevel ?? '?')}
          &nbsp;|&nbsp; <span class="badge-btn badge-${r.tier}" style="pointer-events:none;">${escapeHtml(tierMeta.label)}</span>
        </div>
        <div class="muted-note" style="font-size:11px;">${escapeHtml(r.note)} (${escapeHtml(r.sourceRef)})</div>
        ${diagHtml}
      `;
      benchList.appendChild(row);
    }
  }

  function renderCities() {
    const allEntries = engine.gazetteer.list();
    const homeId = engine.gazetteer.getHomeCity()?.id;
    const q = (cityFilter?.value || '').trim().toLowerCase();
    const entries = q
      ? allEntries.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.country.toLowerCase().includes(q) ||
            e.region.toLowerCase().includes(q),
        )
      : allEntries;
    cityCount.textContent = q ? `${entries.length}/${allEntries.length} matching` : `${allEntries.length} entries`;
    cityList.innerHTML = '';

    for (const entry of entries) {
      const isHome = entry.id === homeId;
      const row = document.createElement('div');
      row.className = 'city-row';

      const info = document.createElement('div');
      info.className = 'city-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'city-name';
      nameEl.textContent = `${entry.name}${isHome ? ' ★ Home' : ''}${entry.locked ? ' (Ref)' : ''}`;
      const coords = document.createElement('div');
      coords.className = 'city-coords';
      coords.textContent =
        entry.kind === 'orbit'
          ? `Orbit r=${(entry.orbital_radius_m / 1000).toFixed(0)} km, v=${entry.orbital_speed_ms.toFixed(0)} m/s`
          : `${entry.lat.toFixed(4)}°, ${entry.lon.toFixed(4)}° · ${entry.elevation_m} m · ${entry.country}`;
      info.append(nameEl, coords);

      const actions = document.createElement('div');
      actions.className = 'city-actions';

      if (entry.kind !== 'orbit' && !isHome) {
        const homeBtn = document.createElement('button');
        homeBtn.type = 'button';
        homeBtn.className = 'btn btn-sm btn-primary';
        homeBtn.textContent = 'Set Home';
        homeBtn.addEventListener('click', () => {
          engine.gazetteer.setHomeCity(entry.id);
          engine.bus.publish({ originId: entry.id, altA_m: entry.elevation_m });
          toast(`Home city set to ${entry.name}`);
          renderCities();
          onGazetteerChange();
        });
        actions.appendChild(homeBtn);
      }

      if (!entry.locked) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          editIdInput.value = entry.id;
          formTitle.textContent = `Edit ${entry.name}`;
          nameInput.value = entry.name;
          countryInput.value = entry.country;
          latInput.value = String(entry.lat);
          lonInput.value = String(entry.lon);
          elevInput.value = String(entry.elevation_m);
          cancelEditBtn.style.display = 'inline-flex';
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        actions.appendChild(editBtn);

        if (entries.filter((e) => e.kind !== 'orbit').length > 2) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-sm btn-danger';
          delBtn.textContent = 'Del';
          delBtn.addEventListener('click', () => {
            try {
              engine.gazetteer.deleteCustomEntry(entry.id);
              toast(`Removed ${entry.name}`);
              renderCities();
              onGazetteerChange();
            } catch (err) {
              toast(err.message);
            }
          });
          actions.appendChild(delBtn);
        }
      }

      row.append(info, actions);
      cityList.appendChild(row);
    }
  }

  function resetForm() {
    editIdInput.value = '';
    formTitle.textContent = 'Add Custom Location';
    form.reset();
    cancelEditBtn.style.display = 'none';
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: nameInput.value.trim(),
        country: countryInput.value.trim() || 'Custom',
        lat: Number(latInput.value),
        lon: Number(lonInput.value),
        elevation_m: Number(elevInput.value),
      };
      if (editIdInput.value) {
        engine.gazetteer.updateEntry(editIdInput.value, payload);
        toast(`Updated ${payload.name}`);
      } else {
        const slug = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place';
        engine.gazetteer.addCustomEntry({
          id: `custom-${slug}-${Date.now().toString(36).slice(-4)}`,
          kind: 'custom',
          ...payload,
        });
        toast(`Added ${payload.name}`);
      }
      resetForm();
      renderCities();
      onGazetteerChange();
    } catch (err) {
      toast(err.message);
    }
  });

  cancelEditBtn.addEventListener('click', resetForm);

  container.querySelector('#ver-rerun-btn').addEventListener('click', () => {
    renderBenchmarks();
    toast('Benchmarks re-verified live');
  });

  cityFilter.addEventListener('input', renderCities);

  container.querySelector('#ver-open-manual').addEventListener('click', () => {
    onOpenManual?.('tiers');
  });

  async function handleGazetteerExport(preferPreview = false) {
    const json = engine.gazetteer.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    if (exportDialog) {
      const res = await exportDialog.exportFile({
        blob,
        filename: 'relativmap-gazetteer.json',
        mimeType: 'application/json',
        title: 'RelativMap Gazetteer JSON',
        textContent: json,
        preferPreview,
      });
      if (res.method === 'download') toast('Exported gazetteer JSON');
      else if (res.method === 'capacitor-share' || res.method === 'web-share') toast('Opened share sheet for gazetteer JSON');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'relativmap-gazetteer.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast('Exported gazetteer JSON');
  }

  container.querySelector('#ver-export-btn').addEventListener('click', () => handleGazetteerExport(false));
  container.querySelector('#ver-copy-json-btn').addEventListener('click', () => handleGazetteerExport(true));

  container.querySelector('#ver-import-btn').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      engine.gazetteer.importJson(text);
      renderCities();
      onGazetteerChange();
      toast('Imported gazetteer JSON');
    } catch (err) {
      toast(`Import failed: ${err.message}`);
    } finally {
      importFile.value = '';
    }
  });

  // 5-tier legend + Formal Level 1..5 Scientific Classification
  const legendEl = container.querySelector('#ver-tier-legend');
  for (const id of Object.keys(engine.accuracy.ACCURACY_TIERS)) {
    const meta = engine.accuracy.ACCURACY_TIER_META[id];
    const row = document.createElement('div');
    row.className = 'bench-row';
    row.innerHTML = `
      <div class="bench-top">
        <span class="badge-btn badge-${id}" style="pointer-events:none;">${escapeHtml(meta.label)}</span>
        <span class="mono muted-note">${escapeHtml(id)}</span>
      </div>
      <div class="muted-note">${escapeHtml(meta.description)}</div>
    `;
    legendEl.appendChild(row);
  }
  if (engine.accuracy.SCIENTIFIC_LEVELS) {
    const lvlHdr = document.createElement('div');
    lvlHdr.className = 'callout exact';
    lvlHdr.style.marginTop = '8px';
    lvlHdr.innerHTML = '<strong>Formal Scientific Classification (Levels 1–5):</strong> Every badge inspector lists the calculation level, formula, constants, assumptions, numerical method, and uncertainty.';
    legendEl.appendChild(lvlHdr);
    for (const lvl of Object.values(engine.accuracy.SCIENTIFIC_LEVELS)) {
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title mono">${escapeHtml(lvl.title)}</span>
        </div>
        <div class="muted-note">${escapeHtml(lvl.description)}</div>
      `;
      legendEl.appendChild(row);
    }
  }

  // Constants inspector (with live offline search)
  const constEl = container.querySelector('#ver-constants-list');
  function renderConstants() {
    const q = (constFilter?.value || '').trim().toLowerCase();
    const entries = Object.entries(engine.constants).filter(([key, item]) => {
      if (!q) return true;
      return (
        key.toLowerCase().includes(q) ||
        String(item.source || '').toLowerCase().includes(q) ||
        String(item.unit || '').toLowerCase().includes(q)
      );
    });
    constEl.innerHTML = '';
    for (const [key, item] of entries) {
      const row = document.createElement('div');
      row.className = 'const-row';
      row.innerHTML = `
        <div>
          <div class="mono" style="font-weight:700;">${escapeHtml(key)}</div>
          <div class="muted-note" style="font-size:10.5px;">${escapeHtml(item.source)} (${escapeHtml(item.status)})</div>
        </div>
        <div class="mono" style="text-align:right;color:var(--text-secondary);">
          ${escapeHtml(item.value)} ${escapeHtml(item.unit)}
        </div>
      `;
      constEl.appendChild(row);
    }
  }
  constFilter?.addEventListener('input', renderConstants);

  // Predict-First Field Challenges
  const CHALLENGE_STORE_KEY = 'relativmap.challenge_progress.v1';
  const allChallenges = engine.challenges.list();
  let activeChallengeId = allChallenges[0]?.id ?? '';
  let solvedMap = {};
  let lastAttempt = null;
  try {
    const rawSaved = window.localStorage?.getItem(CHALLENGE_STORE_KEY);
    if (rawSaved) {
      const parsed = JSON.parse(rawSaved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        solvedMap = parsed;
      }
    }
  } catch {
    solvedMap = {};
  }

  function saveChallengeProgress() {
    try {
      window.localStorage?.setItem(CHALLENGE_STORE_KEY, JSON.stringify(solvedMap));
    } catch {
      // Non-fatal in private/read-only contexts
    }
  }

  function renderChallenges() {
    const masteredCount = allChallenges.filter((c) => solvedMap[c.id]).length;
    challengeScoreEl.textContent = `${masteredCount}/${allChallenges.length} Mastered`;

    challengeTabsEl.innerHTML = '';
    for (let i = 0; i < allChallenges.length; i += 1) {
      const c = allChallenges[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      const solved = Boolean(solvedMap[c.id]);
      btn.className = `pill-btn ${c.id === activeChallengeId ? 'active active-sr' : solved ? 'active-exact' : ''}`;
      btn.textContent = `${i + 1}. ${c.category}${solved ? ' ✓' : ''}`;
      btn.addEventListener('click', () => {
        activeChallengeId = c.id;
        lastAttempt = null;
        renderChallenges();
      });
      challengeTabsEl.appendChild(btn);
    }

    const active = allChallenges.find((c) => c.id === activeChallengeId) ?? allChallenges[0];
    if (!active) return;

    challengeStageEl.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'bench-row';
    head.innerHTML = `
      <div class="bench-top">
        <span class="bench-title">${escapeHtml(active.title)}</span>
        <span class="mono muted-note">${escapeHtml(active.category)}</span>
      </div>
      <div style="font-size:12.5px;color:var(--text-primary);margin-top:4px;line-height:1.45;">${escapeHtml(active.prompt)}</div>
    `;
    challengeStageEl.appendChild(head);

    const choicesWrap = document.createElement('div');
    choicesWrap.className = 'list-stack';
    for (const ch of active.choices) {
      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      const isSelected = lastAttempt && lastAttempt.value.challengeId === active.id && lastAttempt.value.selectedChoiceId === ch.id;
      const isCorrectChoice = lastAttempt && lastAttempt.value.challengeId === active.id && lastAttempt.value.correctId === ch.id;
      cBtn.className = 'btn';
      cBtn.style.justifyContent = 'flex-start';
      cBtn.style.textAlign = 'left';
      if (isSelected) {
        cBtn.style.borderColor = lastAttempt.value.correct ? 'var(--color-exact)' : 'var(--color-warn)';
      } else if (isCorrectChoice) {
        cBtn.style.borderColor = 'var(--color-exact)';
      }
      cBtn.textContent = ch.label;
      cBtn.addEventListener('click', () => {
        lastAttempt = engine.challenges.evaluateAttempt(active.id, ch.id);
        if (lastAttempt.value.correct) {
          solvedMap[active.id] = true;
          saveChallengeProgress();
        }
        renderChallenges();
      });
      choicesWrap.appendChild(cBtn);
    }
    challengeStageEl.appendChild(choicesWrap);

    if (lastAttempt && lastAttempt.value.challengeId === active.id) {
      const v = lastAttempt.value;
      const feedback = document.createElement('div');
      feedback.className = `callout ${v.correct ? 'exact' : 'warn'}`;
      const badgeWrap = document.createElement('div');
      badgeWrap.style.marginTop = '8px';
      badgeWrap.style.display = 'flex';
      badgeWrap.style.gap = '8px';
      badgeWrap.style.flexWrap = 'wrap';
      badgeWrap.style.alignItems = 'center';
      badgeWrap.appendChild(inspector.makeBadgeButton(lastAttempt, active.title));

      const nextIdx = (allChallenges.findIndex((c) => c.id === active.id) + 1) % allChallenges.length;
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-sm btn-primary';
      nextBtn.textContent = 'Next Challenge →';
      nextBtn.addEventListener('click', () => {
        activeChallengeId = allChallenges[nextIdx].id;
        lastAttempt = null;
        renderChallenges();
      });
      badgeWrap.appendChild(nextBtn);

      feedback.innerHTML = `
        <strong>${v.correct ? 'VERIFIED CORRECT' : 'NOT QUITE — CHECK ENGINE PROOF'}:</strong>
        <div class="mono" style="margin-top:4px;font-size:11.5px;">${escapeHtml(v.computedSummary)}</div>
        <div style="margin-top:6px;line-height:1.45;">${escapeHtml(v.explanation)}</div>
      `;
      feedback.appendChild(badgeWrap);
      challengeStageEl.appendChild(feedback);
    }
  }

  function renderFormulas() {
    const items = engine.formulas.search(formulaFilter?.value || '');
    const total = engine.formulas.list().length;
    formulaCount.textContent = formulaFilter?.value?.trim() ? `${items.length}/${total}` : `${total} equations`;
    formulaList.innerHTML = '';
    for (const f of items) {
      const tierMeta = engine.accuracy.ACCURACY_TIER_META[f.tier];
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(f.name)}</span>
          <span class="badge-btn badge-${f.tier}" style="pointer-events:none;">${escapeHtml(tierMeta.label)}</span>
        </div>
        <div class="mono" style="font-size:11.5px;color:var(--color-exact);margin-top:4px;word-break:break-word;">${escapeHtml(f.equation)}</div>
        <div class="muted-note" style="font-size:11px;margin-top:3px;"><strong>Vars:</strong> ${escapeHtml(f.variables)}</div>
        <div class="muted-note" style="font-size:11px;"><strong>Note:</strong> ${escapeHtml(f.caveat)}</div>
      `;
      formulaList.appendChild(row);
    }
  }
  formulaFilter?.addEventListener('input', renderFormulas);

  // Full Workspace Backup & Self-Diagnostics (v2.0.0)
  const diagGrid = container.querySelector('#ver-diag-grid');
  const backupFileInput = container.querySelector('#ver-backup-file');

  async function renderDiagnostics() {
    const hasLocalStorage = typeof window !== 'undefined' && Boolean(window.localStorage);
    const hasServiceWorker = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    const caps = detectExportCapabilities();

    let runsCount = 0;
    let datasetsCount = 0;
    try {
      if (runsStore) {
        const [runs, datasets] = await Promise.all([
          runsStore.list(),
          runsStore.listDatasets ? runsStore.listDatasets() : Promise.resolve([]),
        ]);
        runsCount = runs.length;
        datasetsCount = datasets.length;
      }
    } catch {
      runsCount = 0;
      datasetsCount = 0;
    }
    let has50mCached = false;
    try {
      if (typeof caches !== 'undefined') {
        has50mCached = Boolean(await caches.match('./data/countries-50m.json'));
      }
    } catch {
      has50mCached = false;
    }
    const exportCapabilityLabel = caps.hasCapacitorShareFs
      ? 'Capacitor Native Share'
      : caps.isCapacitorNative
        ? 'Capacitor APK (Fallback)'
        : caps.hasWebShareFiles
          ? 'PWA Web Share'
          : caps.hasWebShare
            ? 'PWA Share (Text)'
            : 'Browser Blob';
    const report = buildDiagnosticsReport(engine, {
      storageBackend: runsStore?.backend ?? 'memory',
      hasLocalStorage,
      hasServiceWorker,
      has50mCached,
      exportCapabilityLabel,
    });

    const diagItems = [
      {
        label: 'Engine & Benchmarks',
        val: report.benchmarks.allPassed ? `${report.benchmarks.passed}/${report.benchmarks.total} PASS` : `${report.benchmarks.passed}/${report.benchmarks.total} WARN`,
        sub: report.constantsFrozen ? 'Constants frozen OK' : 'Constants mutable!',
        cls: report.benchmarks.allPassed && report.constantsFrozen ? 'exact' : 'warn',
      },
      {
        label: 'Float64 & G7-K15 Guard',
        val: report.float64Safety.passed ? 'SAFE' : 'CHECK',
        sub: `Avoids ${(report.float64Safety.naiveEarthRelativeError * 1e6).toFixed(1)} ppm loss · FLRW G7-K15 ${report.float64Safety.cosmologyQuadOk ? 'OK' : 'WARN'}`,
        cls: report.float64Safety.passed ? 'exact' : 'warn',
      },
      {
        label: 'Offline Catalog & Storage',
        val: `${runsCount} Runs · ${datasetsCount} Packs`,
        sub: `${report.runtime.storageBackend} · ${report.catalog.gazetteerCount} places · ${report.catalog.cosmoPresetsCount} cosmo · ${report.catalog.obsStarsCount}★/${report.catalog.obsExoplanetsCount}🪐 · ${report.catalog.timeflowBodiesCount} TF bodies`,
        cls: 'sr',
      },
      {
        label: 'Runtime & Maps',
        val: report.runtime.exportCapabilityLabel,
        sub: `SW: ${report.runtime.hasServiceWorker ? 'ready' : 'off'} · 50m: ${report.runtime.has50mCached ? 'cached' : '110m core'}`,
        cls: report.runtime.hasServiceWorker ? 'exact' : '',
      },
    ];
    const doc = container.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    diagGrid.innerHTML = '';
    for (const d of diagItems) {
      const box = doc.createElement('div');
      box.className = 'metric-box';
      box.innerHTML = `
        <div class="metric-top"><span class="metric-label">${escapeHtml(d.label)}</span></div>
        <div class="metric-value ${d.cls}">${escapeHtml(d.val)}</div>
        <div class="metric-sub">${escapeHtml(d.sub)}</div>
      `;
      diagGrid.appendChild(box);
    }
  }

  container.querySelector('#ver-diag-rerun').addEventListener('click', async () => {
    await renderDiagnostics();
    toast('Diagnostics audit refreshed');
  });

  async function handleWorkspaceBackupExport(preferPreview = false) {
    try {
      const runs = runsStore ? await runsStore.list() : [];
      const datasets = runsStore?.listDatasets ? await runsStore.listDatasets() : [];
      const timeflowPacks = runsStore?.listTimeflowPacks ? await runsStore.listTimeflowPacks() : [];
      const timeflowBookmarks = runsStore?.listTimeflowBookmarks ? await runsStore.listTimeflowBookmarks() : [];
      const timeflowFieldLog = runsStore?.listFieldLogEntries ? await runsStore.listFieldLogEntries() : [];
      const timeflowScenarios = runsStore?.listTimeflowScenarios ? await runsStore.listTimeflowScenarios() : [];
      let timeflowFavourites = [];
      try {
        const rawFav = readFavRaw();
        if (rawFav) {
          const parsedFav = JSON.parse(rawFav);
          if (Array.isArray(parsedFav)) timeflowFavourites = parsedFav.filter((x) => typeof x === 'string');
        }
      } catch {
        // Safe skip when localStorage unavailable
      }
      const verBadge = document.getElementById('manual-version')?.textContent?.replace(/^v/, '') || '5.0.1';
      const json = serializeWorkspaceBackup({
        appVersion: verBadge,
        homeCityId: engine.gazetteer.getHomeCity()?.id ?? null,
        gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
        runs,
        datasets,
        timeflowPacks,
        timeflowBookmarks,
        timeflowFavourites,
        timeflowFieldLog,
        timeflowScenarios,
        challengeProgress: solvedMap,
        busContext: engine.bus.getSnapshot(),
      });
      const blob = new Blob([json], { type: 'application/json' });
      if (exportDialog) {
        const res = await exportDialog.exportFile({
          blob,
          filename: 'relativmap-workspace-backup-v2.json',
          mimeType: 'application/json',
          title: 'RelativMap Full Workspace Backup',
          textContent: json,
          preferPreview,
        });
        if (res.method === 'download') toast('Exported Full Workspace Backup JSON');
        else if (res.method === 'capacitor-share' || res.method === 'web-share') toast('Opened share sheet for Full Backup');
        return;
      }
      toast('Full Workspace Backup prepared');
    } catch (err) {
      toast(`Backup failed: ${err.message}`);
    }
  }

  container.querySelector('#ver-backup-export').addEventListener('click', () => handleWorkspaceBackupExport(false));
  container.querySelector('#ver-backup-preview').addEventListener('click', () => handleWorkspaceBackupExport(true));
  container.querySelector('#ver-backup-import').addEventListener('click', () => backupFileInput.click());

  backupFileInput.addEventListener('change', async () => {
    const file = backupFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = parseWorkspaceBackup(text);
      engine.gazetteer.importJson(JSON.stringify(backup.gazetteer));
      if (backup.homeCityId && engine.gazetteer.getById(backup.homeCityId)) {
        engine.gazetteer.setHomeCity(backup.homeCityId);
      }
      if (runsStore && backup.runs.length > 0) {
        for (const r of backup.runs) {
          await runsStore.save(r);
        }
      }
      if (runsStore?.saveDataset && backup.datasets?.length > 0) {
        for (const d of backup.datasets) {
          await runsStore.saveDataset(d);
        }
      }
      if (runsStore?.saveTimeflowPack && backup.timeflowPacks?.length > 0) {
        for (const p of backup.timeflowPacks) {
          await runsStore.saveTimeflowPack(p);
          for (const bodyDef of p.bodies ?? []) {
            if (bodyDef?.id) engine.ephemeris?.registerCustomBody(bodyDef);
          }
        }
      }
      if (runsStore?.saveTimeflowBookmark && backup.timeflowBookmarks?.length > 0) {
        for (const bm of backup.timeflowBookmarks) {
          await runsStore.saveTimeflowBookmark(bm);
        }
      }
      if (runsStore?.saveFieldLogEntry && backup.timeflowFieldLog?.length > 0) {
        for (const entry of backup.timeflowFieldLog) {
          await runsStore.saveFieldLogEntry(entry);
        }
      }
      if (runsStore?.saveTimeflowScenario && backup.timeflowScenarios?.length > 0) {
        for (const sc of backup.timeflowScenarios) {
          await runsStore.saveTimeflowScenario(sc);
        }
      }
      if (backup.timeflowFavourites?.length > 0) {
        try {
          const prevRaw = readFavRaw();
          const prevArr = prevRaw ? JSON.parse(prevRaw) : [];
          const mergedFav = Array.from(new Set([...(Array.isArray(prevArr) ? prevArr : []), ...backup.timeflowFavourites]));
          writeFavRaw(JSON.stringify(mergedFav));
        } catch {
          // Ignore storage unavailability
        }
      }
      if (Object.keys(backup.challengeProgress).length > 0) {
        solvedMap = { ...solvedMap, ...backup.challengeProgress };
        saveChallengeProgress();
      }
      if (backup.busContext && Object.keys(backup.busContext).length > 0) {
        const safePatch = {};
        for (const k of ['originId', 'destId', 'destLabel', 'distance_m', 'altA_m', 'altB_m', 'rapidity', 'mass_kg', 'bodyId', 'radius_m', 'referenceClock', 'representationMode', 'cosmoModelId', 'cosmoRedshift', 'cosmoCustomParams', 'obsStarId', 'obsCompareStarId', 'obsPlanetId', 'obsGalaxyId', 'obsExtremeId', 'obsEventId', 'tfBodyId', 'tfReferenceId', 'tfScaleMode', 'tfFrameOrigin', 'tfEpochJD', 'tfSplitEpoch', 'tfSpeed', 'tfClockMode', 'tfSyncStatus', 'tfMarsPhaseDeg']) {
          if (k in backup.busContext) safePatch[k] = backup.busContext[k];
        }
        try {
          engine.bus.publish(safePatch);
        } catch {
          // Ignore incompatible partial bus context from older exports
        }
      }
      renderChallenges();
      renderCities();
      onGazetteerChange();
      onRunsChange?.();
      await renderDiagnostics();
      toast(`Restored backup (${backup.runs.length} runs, ${backup.datasets?.length ?? 0} packs, home: ${engine.gazetteer.getHomeCity()?.name ?? 'default'})`);
    } catch (err) {
      toast(`Restore failed: ${err.message}`);
    } finally {
      backupFileInput.value = '';
    }
  });

  renderBenchmarks();
  renderChallenges();
  renderCities();
  renderFormulas();
  renderConstants();
  renderDiagnostics();

  return {
    onShow() {
      renderBenchmarks();
      renderChallenges();
      renderCities();
      renderFormulas();
      renderConstants();
      renderDiagnostics();
    },
  };
}
