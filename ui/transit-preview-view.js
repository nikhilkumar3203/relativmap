/**
 * Workspace 4: Transit (Stage 1 Lightweight Preview powered by Stage 0 core/physics/journeys.js).
 * Interactive Mission Board, Ping Simulator, and Minkowski Twin Diagram unlock in Stage 3.
 */

export function mountTransitPreviewView(container, { engine, inspector }) {
  function render() {
    const snap = engine.bus.getSnapshot();
    const eta = Math.max(0.05, Math.min(4, snap.rapidity || Math.atanh(0.8)));
    const beta = Math.tanh(eta);
    const twinRes = engine.journeys.twinParadoxRoundTrip(4 * engine.constants.ly.value, Math.min(0.999, beta));

    container.innerHTML = `
      <div class="callout">
        <strong>Stage 1 Preview:</strong> Live readouts from Stage 0&rsquo;s <span class="mono">journeys.js</span>. The interactive Mission Board, Solar System Ping Simulator, and Minkowski Twin Diagram arrive in <strong>Stage 3</strong>.
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Twin Paradox Snapshot (4 ly each way)</h2>
          <span id="tr-twin-badge"></span>
        </div>
        <div class="metric-grid" id="tr-twin-grid"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Solar System &amp; Interstellar Light-Time + 1g Voyages</h2>
        </div>
        <div class="list-stack" id="tr-dest-list"></div>
      </div>
    `;

    container.querySelector('#tr-twin-badge').appendChild(inspector.makeBadgeButton(twinRes, 'Twin Paradox Round Trip'));
    const twinGrid = container.querySelector('#tr-twin-grid');
    twinGrid.innerHTML = `
      <div class="metric-box">
        <span class="metric-label">Cruise Speed</span>
        <div class="metric-value sr">${engine.units.formatBetaFromRapidity(Math.atanh(Math.min(0.999, beta)))}</div>
        <div class="metric-sub">Synced from Velocity tab</div>
      </div>
      <div class="metric-box">
        <span class="metric-label">Earth vs Ship</span>
        <div class="metric-value exact">${engine.units.sToYears(twinRes.value.earthTime_s).toFixed(2)} vs ${engine.units.sToYears(twinRes.value.travelerTime_s).toFixed(2)} yr</div>
        <div class="metric-sub">Gap: ${engine.units.sToYears(twinRes.value.ageDifference_s).toFixed(2)} yr</div>
      </div>
    `;

    const listEl = container.querySelector('#tr-dest-list');
    for (const d of engine.cosmicBodies.destinations) {
      const lightRes = engine.journeys.lightTravelTime(d.distance_m);
      const brachRes = engine.journeys.brachistochroneJourney(d.distance_m);
      const row = document.createElement('div');
      row.className = 'bench-row';

      const top = document.createElement('div');
      top.className = 'bench-top';
      const title = document.createElement('span');
      title.className = 'bench-title';
      title.textContent = d.name;
      top.append(title, inspector.makeBadgeButton(brachRes, `1g Voyage to ${d.name}`));

      const detail = document.createElement('div');
      detail.className = 'muted-note mono';
      detail.textContent = `Light: ${engine.units.formatDuration(lightRes.value)}  |  1g: T=${engine.units.formatDuration(brachRes.value.coordTime_s)}, ship=${engine.units.formatDuration(brachRes.value.properTime_s)}, v_peak=${engine.units.formatBetaFromRapidity(brachRes.value.peakRapidity)}`;
      row.append(top, detail);
      listEl.appendChild(row);
    }
  }

  engine.bus.subscribe((_, patch) => {
    if ('rapidity' in patch) render();
  });

  render();
  return { onShow: render, onGazetteerChange: render };
}
