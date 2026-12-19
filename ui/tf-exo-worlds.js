/**
 * RelativMap TIMEFLOW Stage 8 (v6.0.0) Alien Worlds, Custom Star Builder,
 * Roche Tidal Disruption Monitor & Shareable Scenario Capsule / Storyboard Controller.
 */

import { escapeHtml } from './badges.js';
import { exportVerticalCardPng } from '../render/card-exporter.js';

export const EXO_HUB_TABS = Object.freeze([
  { id: 'systems', label: '1. Alien Systems' },
  { id: 'builder', label: '2. Star Builder' },
  { id: 'roche', label: '3. Roche & Impacts' },
  { id: 'capsule', label: '4. Share Capsules' },
]);

export function createTimeflowExoWorldsController({
  hostEl = null,
  engine = null,
  renderer = null,
  inspector = null,
  toast = null,
  getExportDialog = () => null,
  getEpochJD = () => 2451545.0,
  getSimMode = () => 'ephemeris',
  getScaleMode = () => 'enhanced',
  getFrameMode = () => 'inertial',
  getActiveSim = () => null,
  getSnapshot = () => null,
  onLoadCustomNBodySystem = null,
  onRestoreSolarSystem = null,
  onApplyCapsule = null,
} = {}) {
  if (!hostEl || !engine?.exoWorlds) return null;

  let activeTab = 'systems';
  let activeSystemRes = null;

  // Star Builder defaults
  let builderName = 'Nova Prime';
  let builderMassSolar = 0.85;
  let builderPlanets = 4;

  // Roche & Capsule state
  let latestRocheScan = { rocheEvents: [], impactFlashes: [] };
  let lastCapsuleCode = '';
  let lastImportStatus = '';

  function refreshRocheMonitor({ pushRenderer = true } = {}) {
    const sim = getActiveSim?.();
    latestRocheScan = sim ? engine.exoWorlds.scanNBodyRocheAndImpacts(sim) : { rocheEvents: [], impactFlashes: [] };
    if (pushRenderer) renderer?.setExoState?.({ activeSystem: activeSystemRes?.value ?? null, ...latestRocheScan });
    return latestRocheScan;
  }

  function launchTemplateSystem(templateId = 'trappist-1') {
    const res = engine.exoWorlds.buildExoSystem(templateId);
    activeSystemRes = res;
    onLoadCustomNBodySystem?.(res.value);
    refreshRocheMonitor({ pushRenderer: true });
    render();
    toast?.(`Loaded ${res.value.name} in Symplectic N-Body`);
    return res;
  }

  function launchStarBuilderSystem() {
    const res = engine.exoWorlds.buildCustomStarSystem({
      starName: builderName,
      mass_solar: builderMassSolar,
      planetCount: builderPlanets,
    });
    activeSystemRes = res;
    onLoadCustomNBodySystem?.(res.value);
    refreshRocheMonitor({ pushRenderer: true });
    render();
    toast?.(`Launched custom Star Builder system: ${res.value.name}`);
    return res;
  }

  function triggerRocheBreakupDemo() {
    const sim = getActiveSim?.();
    if (!sim) {
      // Load a clean inner planetary system first so we have a planet target (Earth/Mars)
      launchTemplateSystem('trappist-1');
    }
    const curSim = getActiveSim?.();
    if (!curSim) return null;
    // Pick largest non-star planet and spawn a moon at 1.55 * hostRadius (well inside 2.44*R fluid Roche limit!)
    const pIdx = curSim.meta.findIndex((m) => m.kind !== 'star' && curSim.gm[curSim.meta.indexOf(m)] > 0);
    const targetIdx = pIdx >= 0 ? pIdx : (curSim.n > 1 ? 1 : 0);
    const hostMeta = curSim.meta[targetIdx];
    const gmHost = curSim.gm[targetIdx];
    const rHost = hostMeta.radius_m || 6371000;
    const h3 = targetIdx * 3;
    const rGrazing = rHost * 1.58;
    const vOrb = Math.sqrt(gmHost / rGrazing);

    engine.nbody.addHypotheticalBody(curSim, {
      id: `roche-moon-${Date.now().toString(36)}`,
      name: `${hostMeta.name} Grazing Moonlet`,
      kind: 'moon',
      radius_m: rHost * 0.14,
      gm_m3s2: gmHost * 0.002,
      colorHex: '#FB923C',
      rVec: [curSim.pos[h3] + rGrazing, curSim.pos[h3 + 1], curSim.pos[h3 + 2]],
      vVec: [curSim.vel[h3], curSim.vel[h3 + 1] + vOrb, curSim.vel[h3 + 2]],
    });
    refreshRocheMonitor({ pushRenderer: true });
    render();
    toast?.(`Spawned moonlet inside ${hostMeta.name} Fluid Roche Limit!`);
    return latestRocheScan;
  }

  function generateCurrentCapsule() {
    const sim = getActiveSim?.();
    const bodies = sim
      ? sim.meta.map((m, i) => ({
        id: m.id,
        name: m.name,
        kind: m.kind,
        radius_m: m.radius_m,
        gm_m3s2: sim.gm[i],
        colorHex: m.colorHex,
        rVec: [sim.pos[i * 3], sim.pos[i * 3 + 1], sim.pos[i * 3 + 2]],
        vVec: [sim.vel[i * 3], sim.vel[i * 3 + 1], sim.vel[i * 3 + 2]],
      }))
      : null;

    const cap = engine.exoWorlds.exportScenarioCapsule({
      title: activeSystemRes?.value?.name || 'Solar System Epoch Snapshot',
      notes: `Scale ${getScaleMode()} · Frame ${getFrameMode()}`,
      epochJD: getEpochJD?.() ?? 2451545.0,
      simMode: getSimMode?.() ?? 'ephemeris',
      exoSystemId: activeSystemRes?.value?.templateId ?? null,
      scaleMode: getScaleMode?.() ?? 'enhanced',
      frameMode: getFrameMode?.() ?? 'inertial',
      bodies,
    });
    lastCapsuleCode = cap.shareCode;
    return cap;
  }

  async function exportStoryboardPng() {
    const snap = getSnapshot?.();
    const sys = activeSystemRes?.value;
    const roche = refreshRocheMonitor({ pushRenderer: false });
    const cardRes = await exportVerticalCardPng({
      title: sys?.name || 'RelativMap Solar System Snapshot',
      subtitle: sys?.subtitle || `Live Ephemeris / N-Body Epoch JD ${(getEpochJD?.() ?? 2451545).toFixed(2)}`,
      tierLabel: sys ? (activeSystemRes.tier || 'NUMERICAL_SIM') : 'OBSERVATIONAL',
      rows: [
        { label: 'Simulation Mode', value: String(getSimMode?.() ?? 'ephemeris').toUpperCase(), color: '#2DD4BF' },
        { label: 'Bodies Active', value: String(Object.keys(snap?.bodies ?? {}).length || 0), color: '#38BDF8' },
        { label: 'Habitable Zone', value: sys ? `${sys.hzInner_AU.toFixed(3)}–${sys.hzOuter_AU.toFixed(3)} AU` : '0.95–1.67 AU', color: '#34D399' },
        { label: 'Roche Disruptions', value: `${roche.rocheEvents.length} Active`, color: '#FB923C' },
      ],
      footerNote: 'Offline RelativMap Storyboard Export — self-consistent physics & observational ephemeris.',
      sourceText: 'RelativMap v6.0.0 Offline Observatory',
      filename: 'relativmap-storyboard-card.png',
      exporter: getExportDialog?.()?.exportFile ?? null,
    });
    toast?.(`Storyboard PNG prepared (${cardRes.method})`);
    return cardRes;
  }

  function render() {
    refreshRocheMonitor({ pushRenderer: false });
    let bodyHtml = '';

    if (activeTab === 'systems') {
      const av = activeSystemRes?.value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Alien Star Systems (Catalog-Sourced N-Body):</strong> warp TIMEFLOW into NASA Exoplanet Archive systems like <em>TRAPPIST-1</em> (7 habitable-zone-packed worlds), <em>Kepler-186</em>, a <em>Circumbinary Twin-Sun</em> binary, or a <em>Millisecond Pulsar</em>. Notice <em>Sky-Dome</em> adapts solar disk angular size automatically!</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;">
          ${engine.exoWorlds.systemTemplates.map((t) => `<button type="button" class="pill-btn ${av?.templateId === t.id ? 'active active-sr' : ''}" data-tfexotpl="${escapeHtml(t.id)}">${escapeHtml(t.name.split('(')[0].trim())}</button>`).join('')}
          ${av ? `<button id="tf-exo-restore-solar" class="btn btn-sm btn-exact" type="button">Restore Our Solar System</button>` : ''}
        </div>
        ${av ? `
          <div id="tf-exo-badge-slot" style="margin-bottom:6px;"></div>
          <div class="metric-grid cols-3">
            <div class="metric-box">
              <div class="metric-top"><span class="metric-label">Star T_eff / Mass</span></div>
              <div class="metric-value warn mono" style="font-size:11.5px;">${Math.round(av.starTeff_K)} K · ${av.starMassSolar.toFixed(3)} M☉</div>
              <div class="metric-sub mono">${av.bodies.length - 1} Orbiters</div>
            </div>
            <div class="metric-box">
              <div class="metric-top"><span class="metric-label">Habitable Zone</span></div>
              <div class="metric-value exact mono" style="font-size:11.5px;">${av.hzInner_AU.toFixed(3)}–${av.hzOuter_AU.toFixed(3)} AU</div>
              <div class="metric-sub mono">L=${av.luminositySolar.toExponential(2)} L☉</div>
            </div>
            <div class="metric-box">
              <div class="metric-top"><span class="metric-label">Integrator dt</span></div>
              <div class="metric-value sr mono" style="font-size:11.5px;">${av.defaultDt_s} s</div>
              <div class="metric-sub mono">Symplectic Yoshida4</div>
            </div>
          </div>
        ` : `<div class="muted" style="font-size:11px;">Tap any Alien Star System above to launch its planets live in TIMEFLOW.</div>`}
      `;
    } else if (activeTab === 'builder') {
      const preview = engine.exoWorlds.buildCustomStarSystem({
        starName: builderName,
        mass_solar: builderMassSolar,
        planetCount: builderPlanets,
      }).value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Hypothetical Star Builder:</strong> dial stellar mass ($0.1\text{–}5.0\,M_\odot$) and planet count to synthesize a main-sequence star ($L \propto M^\alpha$, Wien color, habitable zone) and launch its self-consistent N-body worlds immediately.</li>
        </ul>
        <div class="field-grid" style="margin-bottom:6px;">
          <div class="field">
            <label for="tf-sb-starname">Star Name</label>
            <input id="tf-sb-starname" type="text" value="${escapeHtml(builderName)}" maxlength="36" />
          </div>
          <div class="field">
            <label for="tf-sb-starmass">Stellar Mass: <span class="mono">${builderMassSolar.toFixed(2)} M☉</span></label>
            <input id="tf-sb-starmass" type="range" min="0.1" max="5.0" step="0.05" value="${builderMassSolar}" />
          </div>
          <div class="field">
            <label for="tf-sb-plcount">Planets: <span class="mono">${builderPlanets}</span></label>
            <input id="tf-sb-plcount" type="range" min="1" max="6" step="1" value="${builderPlanets}" />
          </div>
        </div>
        <div class="metric-sub mono" style="margin-bottom:6px;">Preview: ${escapeHtml(preview.spectralClass)}-type · ${Math.round(preview.starTeff_K)} K · HZ ${preview.hzInner_AU.toFixed(2)}–${preview.hzOuter_AU.toFixed(2)} AU</div>
        <button id="tf-sb-launch-sys" class="btn btn-sm btn-warn" type="button">Launch Hypothetical Star System</button>
      `;
    } else if (activeTab === 'roche') {
      const rv = latestRocheScan.rocheEvents;
      const iv = latestRocheScan.impactFlashes;
      const earthMoonRoche = engine.exoWorlds.evaluateRocheLimit().value;
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Roche-Limit Tidal Disruption &amp; Impact Flash Monitor:</strong> continuously checks whether any moon or minor body enters a primary’s Fluid Roche Limit ($d &lt; 2.44 R_M (\rho_M/\rho_m)^{1/3}$), shredding into rocky debris rings, or triggers surface impact energy flashes.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;">
          <button id="tf-roche-demo-btn" class="btn btn-sm btn-warn" type="button">Drop Moonlet Inside Roche Limit</button>
          <button id="tf-roche-scan-btn" class="btn btn-sm" type="button">Scan Active System</button>
        </div>
        <div class="metric-sub mono" style="margin-bottom:6px;">Reference Earth–Moon Roche: Fluid ${Math.round(earthMoonRoche.fluidRoche_km).toLocaleString()} km (${earthMoonRoche.fluidRoche_hostR.toFixed(2)} R⊕) · Rigid ${Math.round(earthMoonRoche.rigidRoche_km).toLocaleString()} km</div>
        ${rv.length === 0 && iv.length === 0
          ? `<div class="muted" style="font-size:11px;">All bodies currently intact outside tidal disruption zones.</div>`
          : `
            <div class="bench-list">
              ${rv.map((e) => `<div class="bench-row"><div class="bench-title" style="color:#FB923C;">${escapeHtml(e.title)}</div><div class="metric-sub">${escapeHtml(e.tidalStatus)}</div></div>`).join('')}
              ${iv.map((e) => `<div class="bench-row"><div class="bench-title" style="color:#FDA4AF;">${escapeHtml(e.title)}</div><div class="metric-sub mono">${e.relSpeed_kms.toFixed(1)} km/s · ${e.energy_J.toExponential(2)} J</div></div>`).join('')}
            </div>
          `}
      `;
    } else {
      bodyHtml = `
        <ul class="guide-points">
          <li><strong>Offline Shareable Scenario Capsules &amp; Storyboard Cards:</strong> package any N-body / Exoplanet / Relativistic state into a self-contained offline <code>RMCAP1:...</code> Share Code (zero cloud servers) or export a 1080&times;1920 Storyboard PNG card.</li>
        </ul>
        <div class="btn-row" style="margin-bottom:6px;">
          <button id="tf-cap-export-btn" class="btn btn-sm btn-primary" type="button">Generate RMCAP1 Share Code</button>
          <button id="tf-cap-png-btn" class="btn btn-sm btn-exact" type="button">Export Storyboard PNG</button>
        </div>
        <textarea id="tf-cap-text" rows="3" placeholder="Paste or copy RMCAP1:... Share Code or Capsule JSON..." style="width:100%;font-size:10px;font-family:ui-monospace,monospace;">${escapeHtml(lastCapsuleCode)}</textarea>
        <div class="btn-row" style="margin-top:6px;">
          <button id="tf-cap-import-btn" class="btn btn-sm btn-sr" type="button">Load Pasted Capsule</button>
        </div>
        ${lastImportStatus ? `<div class="metric-sub" style="margin-top:4px;color:#34D399;">${escapeHtml(lastImportStatus)}</div>` : ''}
      `;
    }

    hostEl.innerHTML = `
      <div class="tf-exo-card">
        <div class="manual-nav" role="tablist" aria-label="TIMEFLOW Alien Worlds & Share Capsules" style="margin-bottom:8px;">
          ${EXO_HUB_TABS.map((t) => `<button type="button" class="manual-nav-btn ${t.id === activeTab ? 'active' : ''}" data-tfexotab="${t.id}">${escapeHtml(t.label)}</button>`).join('')}
        </div>
        ${bodyHtml}
      </div>
    `;

    for (const tb of hostEl.querySelectorAll('[data-tfexotab]')) {
      tb.addEventListener('click', () => {
        activeTab = tb.dataset.tfexotab;
        render();
      });
    }

    if (activeTab === 'systems') {
      const slot = hostEl.querySelector('#tf-exo-badge-slot');
      if (slot && activeSystemRes && inspector?.makeBadgeButton) {
        slot.appendChild(inspector.makeBadgeButton(activeSystemRes, 'Exoplanet System Simulation'));
      }
      for (const btn of hostEl.querySelectorAll('[data-tfexotpl]')) {
        btn.addEventListener('click', () => launchTemplateSystem(btn.dataset.tfexotpl));
      }
      hostEl.querySelector('#tf-exo-restore-solar')?.addEventListener('click', () => {
        activeSystemRes = null;
        renderer?.setExoState?.(null);
        onRestoreSolarSystem?.();
        render();
      });
    } else if (activeTab === 'builder') {
      hostEl.querySelector('#tf-sb-starname')?.addEventListener('input', (e) => { builderName = e.target.value; });
      hostEl.querySelector('#tf-sb-starmass')?.addEventListener('input', (e) => {
        builderMassSolar = Number(e.target.value) || 1.0;
        render();
      });
      hostEl.querySelector('#tf-sb-plcount')?.addEventListener('input', (e) => {
        builderPlanets = Number(e.target.value) || 4;
        render();
      });
      hostEl.querySelector('#tf-sb-launch-sys')?.addEventListener('click', () => launchStarBuilderSystem());
    } else if (activeTab === 'roche') {
      hostEl.querySelector('#tf-roche-demo-btn')?.addEventListener('click', () => triggerRocheBreakupDemo());
      hostEl.querySelector('#tf-roche-scan-btn')?.addEventListener('click', () => {
        refreshRocheMonitor({ pushRenderer: true });
        render();
      });
    } else {
      hostEl.querySelector('#tf-cap-export-btn')?.addEventListener('click', () => {
        generateCurrentCapsule();
        render();
        toast?.('Generated offline RMCAP1 share code!');
      });
      hostEl.querySelector('#tf-cap-png-btn')?.addEventListener('click', () => exportStoryboardPng());
      hostEl.querySelector('#tf-cap-import-btn')?.addEventListener('click', () => {
        const txt = hostEl.querySelector('#tf-cap-text')?.value ?? '';
        try {
          const cap = engine.exoWorlds.parseScenarioCapsule(txt);
          onApplyCapsule?.(cap);
          lastImportStatus = `Loaded capsule: ${cap.title}`;
          toast?.(lastImportStatus);
          render();
        } catch (err) {
          toast?.(`Capsule error: ${err.message}`);
        }
      });
    }
  }

  render();

  return {
    render,
    refreshRocheMonitor,
    setTab: (tabId) => {
      activeTab = tabId;
      render();
    },
    launchTemplateSystem,
    launchStarBuilderSystem,
    triggerRocheBreakupDemo,
    generateCurrentCapsule,
    exportStoryboardPng,
    getState: () => ({
      activeTab,
      activeTemplateId: activeSystemRes?.value?.templateId ?? null,
      activeSystem: activeSystemRes?.value ?? null,
      rocheCount: latestRocheScan.rocheEvents.length,
      impactCount: latestRocheScan.impactFlashes.length,
      lastCapsuleCode,
    }),
    destroy: () => {
      activeSystemRes = null;
      renderer?.setExoState?.(null);
      if (hostEl) hostEl.innerHTML = '';
    },
  };
}
