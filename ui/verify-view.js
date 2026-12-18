/**
 * Workspace 5: Verify (Benchmarks, 5-Tier Legend, Editable Home City/Gazetteer, Constants).
 */

import { escapeHtml } from './badges.js';

export function mountVerifyView(container, { engine, inspector, toast, onGazetteerChange, onOpenManual, exportDialog }) {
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
        <h2 class="card-title">Scientific Constants &amp; Provenance</h2>
      </div>
      <ul class="guide-points">
        <li>All physical constants below are read-only (deeply frozen at runtime) and sourced from SI, CODATA 2022, WGS84, IAG 2015, and IAU 2015.</li>
      </ul>
      <div id="ver-constants-list"></div>
    </div>
  `;

  const summaryEl = container.querySelector('#ver-summary');
  const benchList = container.querySelector('#ver-bench-list');
  const cityList = container.querySelector('#ver-city-list');
  const cityCount = container.querySelector('#ver-city-count');
  const cityFilter = container.querySelector('#ver-city-filter');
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
      row.innerHTML = `
        <div class="bench-top">
          <span class="bench-title">${escapeHtml(r.title)}</span>
          <span class="status-tag ${r.passed ? 'pass' : 'fail'}">${r.passed ? 'PASS' : 'FAIL'}</span>
        </div>
        <div class="mono" style="font-size:11.5px;color:var(--text-secondary);">
          computed: <strong style="color:var(--text-primary);">${escapeHtml(compStr)}</strong> ${escapeHtml(r.unit)}
          &nbsp;|&nbsp; ref: ${escapeHtml(refStr)}
          &nbsp;|&nbsp; <span class="badge-btn badge-${r.tier}" style="pointer-events:none;">${escapeHtml(tierMeta.label)}</span>
        </div>
        <div class="muted-note" style="font-size:11px;">${escapeHtml(r.note)} (${escapeHtml(r.sourceRef)})</div>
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

  // 5-tier legend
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

  // Constants inspector
  const constEl = container.querySelector('#ver-constants-list');
  for (const [key, item] of Object.entries(engine.constants)) {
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

  void inspector;
  renderBenchmarks();
  renderCities();

  return {
    onShow() {
      renderBenchmarks();
      renderCities();
    },
  };
}
