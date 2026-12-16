/**
 * Workspace 3: Gravity (Stage 1 Lightweight Preview powered by live Stage 0 core/physics/gr.js).
 * Interactive Vertical Clock Ladder, Hafele-Keating Replayer, and Flamm slice unlock in Stage 2.
 */

import { escapeHtml } from './badges.js';

export function mountGravityPreviewView(container, { engine, inspector }) {
  function render() {
    const home = engine.gazetteer.getHomeCity();
    const gps = engine.gr.gpsClockComparison();
    const jila = engine.gr.weakFieldHeightClockShift(0.001);
    const nist = engine.gr.weakFieldHeightClockShift(0.33);
    const everest = engine.gr.weakFieldHeightClockShift(8848.86 - (home?.elevation_m ?? 0));
    const eddington = engine.gr.solarLightDeflection();
    const mercury = engine.gr.mercuryPrecessionRate();

    container.innerHTML = `
      <div class="callout gr">
        <strong>Stage 1 Preview:</strong> Showing live calculations from Stage 0's <span class="mono">gr.js</span> core. The full interactive Vertical Clock Ladder, Hafele&ndash;Keating Route Replayer, Muon Column, and Flamm&rsquo;s Paraboloid slice arrive in <strong>Stage 2</strong>.
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Earth Clocks (Relative to ${escapeHtml(home?.name ?? 'Sea Level')})</h2>
        </div>
        <div class="metric-grid" id="grav-earth-grid"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Compact Objects &amp; Classic GR Tests</h2>
        </div>
        <div class="metric-grid" id="grav-compact-grid"></div>
      </div>
    `;

    const earthGrid = container.querySelector('#grav-earth-grid');
    const compactGrid = container.querySelector('#grav-compact-grid');

    function addCard(parent, label, value, sub, cls, res) {
      const box = document.createElement('div');
      box.className = 'metric-box';
      const top = document.createElement('div');
      top.className = 'metric-top';
      const lbl = document.createElement('span');
      lbl.className = 'metric-label';
      lbl.textContent = label;
      top.append(lbl, inspector.makeBadgeButton(res, label));
      const val = document.createElement('div');
      val.className = `metric-value ${cls || ''}`;
      val.textContent = value;
      const s = document.createElement('div');
      s.className = 'metric-sub';
      s.textContent = sub;
      box.append(top, val, s);
      parent.appendChild(box);
    }

    addCard(earthGrid, 'JILA 1 mm', `${jila.value.fractionalShift.toExponential(3)}`, `${jila.value.nsPerDay.toExponential(2)} ns/d`, 'gr', jila);
    addCard(earthGrid, 'NIST 33 cm', `${nist.value.fractionalShift.toExponential(3)}`, `${nist.value.nsPerYear.toFixed(3)} ns/yr`, 'gr', nist);
    addCard(earthGrid, 'Mount Everest', `+${everest.value.nsPerDay.toFixed(2)} ns/d`, `vs ${home?.name ?? 'sea level'} (${home?.elevation_m ?? 0}m)`, 'gr', everest);
    addCard(earthGrid, 'GPS Orbit (W0)', `+${gps.value.netUsPerDay.toFixed(3)} us/d`, `${(gps.value.uncorrectedDriftMPerDay / 1000).toFixed(2)} km/d drift`, 'warn', gps);

    for (const body of engine.cosmicBodies.bodies) {
      const rsRes = engine.gr.schwarzschildRadiusFromGM(body.gm_m3s2);
      const rsText = engine.units.formatDistance(rsRes.value, {
        auM: engine.constants.AU.value,
        lyM: engine.constants.ly.value,
      });
      let sub = 'Schwarzschild radius r_s';
      if (body.radius_m && body.radius_m > rsRes.value) {
        const z = engine.gr.schwarzschildRedshift(body.radius_m, rsRes.value).value;
        sub = `r_s · Surface z = ${z >= 0.01 ? z.toFixed(4) : z.toExponential(2)}`;
      }
      addCard(compactGrid, body.name, rsText, sub, body.kind === 'black-hole' ? 'warn' : 'gr', rsRes);
    }
    addCard(compactGrid, 'Solar Deflection', `${eddington.value.deflection_arcsec.toFixed(4)}"`, `Newtonian: ${eddington.value.newtonian_arcsec.toFixed(4)}"`, 'exact', eddington);
    addCard(compactGrid, 'Mercury Precess.', `${mercury.value.arcsecPerCentury.toFixed(3)}"/cy`, 'Anomalous GR advance', 'exact', mercury);
  }

  render();
  return { onShow: render, onGazetteerChange: render };
}
