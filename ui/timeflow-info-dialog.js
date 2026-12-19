/**
 * RelativMap TIMEFLOW 5.2 — 7-Section Intelligent Object Information Centre Dialog.
 * Zero external requests, offline inline SVG interior + orbital geometry schematics,
 * category-adapted metrics, live epoch telemetry, and cross-workspace bridges.
 */

import { escapeHtml } from './badges.js';

export const INFO_SECTIONS = Object.freeze([
  { id: 'overview', label: '1. Overview' },
  { id: 'physical', label: '2. Physical' },
  { id: 'orbit', label: '3. Orbit' },
  { id: 'structure', label: '4. Structure' },
  { id: 'relativity', label: '5. Light & GR' },
  { id: 'discovery', label: '6. Missions' },
  { id: 'diagrams', label: '7. Schematics' },
]);

const UNKNOWN_TAG = 'Not firmly constrained';

function fmtNum(v, digits = 3, unit = '') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return UNKNOWN_TAG;
  const abs = Math.abs(v);
  let txt;
  if (abs >= 1e6 || (abs > 0 && abs < 1e-3)) txt = v.toExponential(Math.max(2, digits));
  else if (abs >= 100) txt = v.toLocaleString('en-US', { maximumFractionDigits: Math.min(2, digits) });
  else txt = v.toFixed(digits);
  return unit ? `${txt} ${unit}` : txt;
}

function fmtRotation(hours) {
  if (typeof hours !== 'number' || !Number.isFinite(hours)) return UNKNOWN_TAG;
  const dir = hours < 0 ? ' (Retrograde)' : '';
  const absH = Math.abs(hours);
  if (absH >= 48) return `${(absH / 24).toFixed(2)} d (${absH.toFixed(1)} h)${dir}`;
  return `${absH.toFixed(2)} h${dir}`;
}

function fmtPeriodDays(days) {
  if (typeof days !== 'number' || !Number.isFinite(days)) return UNKNOWN_TAG;
  if (days < 2) return `${(days * 24).toFixed(2)} h`;
  if (days < 400) return `${days.toFixed(2)} d`;
  return `${(days / 365.25).toFixed(2)} yr (${days.toFixed(0)} d)`;
}

/**
 * Generates deterministic two-panel offline SVG diagrams:
 *  Left  (0..154): Interior layered slice / triaxial body / comet tail / spacecraft bus + axial obliquity pole.
 *  Right (160..320): Sun/Parent-centric conic orbit (ellipse e < 1 or hyperbolic e >= 1 flyby).
 */
export function buildObjectSchematicSvg(spec, name = 'Object') {
  const s = spec ?? {};
  const kind = s.diagramKind ?? 'planet-terrestrial';
  const tilt = Number.isFinite(s.axialTilt_deg) ? s.axialTilt_deg : 0;
  const layers = Array.isArray(s.interiorLayers) ? s.interiorLayers : [];
  const accent = s.colorHex ?? '#38BDF8';

  const cx = 76;
  const cy = 66;
  const maxR = 38;

  let bodySvg = '';
  if (kind === 'spacecraft') {
    bodySvg = `
      <rect x="${cx - 46}" y="${cy - 8}" width="26" height="16" rx="2" fill="#F59E0B" stroke="#FDE68A" stroke-width="1" />
      <rect x="${cx + 20}" y="${cy - 8}" width="26" height="16" rx="2" fill="#F59E0B" stroke="#FDE68A" stroke-width="1" />
      <line x1="${cx - 20}" y1="${cy}" x2="${cx + 20}" y2="${cy}" stroke="#94A3B8" stroke-width="2" />
      <rect x="${cx - 12}" y="${cy - 12}" width="24" height="24" rx="4" fill="#CBD5E1" stroke="#38BDF8" stroke-width="1.3" />
      <ellipse cx="${cx}" cy="${cy - 22}" rx="12" ry="5" fill="none" stroke="#FDE047" stroke-width="1.5" />
      <text x="${cx}" y="118" fill="#94A3B8" font-size="8.5" text-anchor="middle">Spacecraft Bus + Solar Wings + HGA</text>
    `;
  } else if (kind === 'comet') {
    bodySvg = `
      <polygon points="${cx},${cy - 8} ${cx + 58},${cy - 22} ${cx + 58},${cy - 4}" fill="rgba(56,189,248,0.45)" />
      <polygon points="${cx},${cy + 2} ${cx + 52},${cy + 8} ${cx + 46},${cy + 26}" fill="rgba(251,191,36,0.45)" />
      <circle cx="${cx - 8}" cy="${cy}" r="18" fill="rgba(103,232,249,0.22)" stroke="#38BDF8" stroke-width="0.9" stroke-dasharray="2,2" />
      <ellipse cx="${cx - 8}" cy="${cy}" rx="8" ry="5" fill="#94A3B8" stroke="#E2E8F0" stroke-width="1" />
      <text x="${cx}" y="118" fill="#94A3B8" font-size="8.5" text-anchor="middle">Nucleus + Coma + Ion &amp; Dust Tails</text>
    `;
  } else if (kind === 'dwarf-asteroid' && s.triaxialAxes_km) {
    const [a, b] = s.triaxialAxes_km;
    const rx = maxR * 0.92;
    const ry = Math.max(14, rx * Math.min(1, (b || a) / Math.max(0.01, a)));
    const rad = ((tilt > 90 ? tilt - 180 : tilt) * Math.PI) / 180;
    const px = cx + Math.sin(rad) * (ry + 12);
    const py = cy - Math.cos(rad) * (ry + 12);
    bodySvg = `
      <ellipse cx="${cx}" cy="${cy}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${escapeHtml(accent)}" fill-opacity="0.35" stroke="${escapeHtml(accent)}" stroke-width="1.5" />
      ${layers.slice(0, 2).map((l, idx) => `<ellipse cx="${cx}" cy="${cy}" rx="${(rx * (l[2] ?? (idx ? 0.55 : 0.85))).toFixed(1)}" ry="${(ry * (l[2] ?? (idx ? 0.55 : 0.85))).toFixed(1)}" fill="${escapeHtml(l[1] ?? accent)}" fill-opacity="0.65" />`).join('')}
      <line x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#2DD4BF" stroke-width="1.2" stroke-dasharray="2,2" />
      <text x="${cx}" y="118" fill="#94A3B8" font-size="8.5" text-anchor="middle">Triaxial Axes + Obliquity ${tilt.toFixed(1)} deg</text>
    `;
  } else {
    const sorted = [...layers].sort((a, b) => (b[2] ?? 1) - (a[2] ?? 1));
    const ringsSvg = s.hasRings
      ? `<ellipse cx="${cx}" cy="${cy}" rx="${(maxR * 1.48).toFixed(1)}" ry="${(maxR * 0.34).toFixed(1)}" fill="none" stroke="#EAD6B8" stroke-width="4" stroke-opacity="0.58" />`
      : '';
    const rad = ((tilt > 90 ? tilt - 180 : tilt) * Math.PI) / 180;
    const poleX1 = cx + Math.sin(rad) * (maxR + 10);
    const poleY1 = cy - Math.cos(rad) * (maxR + 10);
    const poleX2 = cx - Math.sin(rad) * (maxR + 10);
    const poleY2 = cy + Math.cos(rad) * (maxR + 10);
    bodySvg = `
      ${ringsSvg}
      ${sorted
        .map((l) => {
          const r = Math.max(4, maxR * Math.min(1, Math.max(0.12, Number(l[2]) || 1)));
          return `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="${escapeHtml(l[1] ?? accent)}" stroke="rgba(15,23,42,0.75)" stroke-width="1" />`;
        })
        .join('')}
      <line x1="${poleX2.toFixed(1)}" y1="${poleY2.toFixed(1)}" x2="${poleX1.toFixed(1)}" y2="${poleY1.toFixed(1)}" stroke="#2DD4BF" stroke-width="1.2" stroke-dasharray="3,2" />
      <text x="${cx}" y="118" fill="#94A3B8" font-size="8.5" text-anchor="middle">Interior Cross-Section &middot; Tilt ${tilt.toFixed(1)} deg</text>
    `;
  }

  // Right panel: Conic Trajectory Diagram
  const ox = 240;
  const oy = 66;
  const e = Math.max(0, Math.min(0.92, Number(s.eccentricity) || 0));
  let orbitSvg;
  if (s.isHyperbolic) {
    orbitSvg = `
      <circle cx="${ox - 10}" cy="${oy}" r="5" fill="#FDE047" />
      <path d="M ${ox + 48},${oy - 44} Q ${ox - 34},${oy} ${ox + 48},${oy + 44}" fill="none" stroke="${escapeHtml(accent)}" stroke-width="1.8" />
      <circle cx="${ox + 12}" cy="${oy - 18}" r="3.8" fill="${escapeHtml(accent)}" />
      <text x="${ox}" y="118" fill="#94A3B8" font-size="8.5" text-anchor="middle">Unbound Hyperbola (e &gt; 1)</text>
    `;
  } else {
    const aPx = 48;
    const bPx = Math.max(12, aPx * Math.sqrt(Math.max(0.06, 1 - e * e)));
    const fOff = aPx * e;
    const focusX = ox - fOff;
    orbitSvg = `
      <ellipse cx="${ox}" cy="${oy}" rx="${aPx.toFixed(1)}" ry="${bPx.toFixed(1)}" fill="none" stroke="${escapeHtml(accent)}" stroke-width="1.6" stroke-dasharray="${e > 0.5 ? '3,2' : 'none'}" />
      <circle cx="${focusX.toFixed(1)}" cy="${oy}" r="5" fill="#FDE047" />
      <circle cx="${(ox + aPx).toFixed(1)}" cy="${oy}" r="3.8" fill="${escapeHtml(accent)}" />
      <text x="${ox}" y="118" fill="#94A3B8" font-size="8.5" text-anchor="middle">Conic Orbit e=${(Number(s.eccentricity) || 0).toFixed(3)} &middot; i=${(Number(s.inclination_deg) || 0).toFixed(1)} deg</text>
    `;
  }

  return `
    <svg class="tf-info-svg" viewBox="0 0 320 128" role="img" aria-label="Scientific schematic of ${escapeHtml(name)} interior structure and orbit">
      <rect x="2" y="2" width="152" height="124" rx="8" fill="#0B1220" stroke="rgba(148,163,184,0.22)" />
      <rect x="164" y="2" width="154" height="124" rx="8" fill="#0B1220" stroke="rgba(148,163,184,0.22)" />
      <text x="10" y="15" fill="#CBD5E1" font-size="9" font-weight="700">STRUCTURE / GEOMETRY</text>
      <text x="172" y="15" fill="#CBD5E1" font-size="9" font-weight="700">ORBITAL CONIC</text>
      ${bodySvg}
      ${orbitSvg}
    </svg>
  `;
}

function kvRow(label, val, mono = true) {
  return `<div class="metric-box"><div class="metric-top"><span class="metric-label">${escapeHtml(label)}</span></div><div class="metric-value ${mono ? 'mono' : ''}" style="font-size:12px;">${escapeHtml(val)}</div></div>`;
}

export function createTimeflowInfoDialog({
  hostDocument = null,
  inspector = null,
  formatDuration = (s) => `${s.toFixed(2)} s`,
  onAction = null,
  onJumpToBody = null,
  onBridge = null,
} = {}) {
  const doc = hostDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.body) return null;

  let existing = doc.getElementById?.('tf-info-dialog');
  if (existing) existing.remove?.();

  const dialogEl = doc.createElement('dialog');
  dialogEl.id = 'tf-info-dialog';
  dialogEl.className = 'manual-dialog tf-info-dialog';
  dialogEl.setAttribute('aria-labelledby', 'tf-info-title');
  doc.body.appendChild(dialogEl);

  let isOpen = false;
  let activeTab = 'overview';
  let currentProfileRes = null;
  let currentUiState = {};
  let renderedBodyId = null;
  let renderedSimMode = null;
  let renderedNoteMsg = '';

  function close() {
    isOpen = false;
    dialogEl.close?.();
  }

  function renderSectionBody(p, uiSt) {
    const ov = p.overview;
    const ph = p.physicalProperties;
    const ob = p.orbitalDynamics;
    const st = p.structureComposition;
    const rl = p.timeRelativity;
    const ds = p.discoveryExploration;

    if (activeTab === 'overview') {
      const parentHtml = ov.hostId
        ? `<button type="button" class="pill-btn" data-tfinfo-jump="${escapeHtml(ov.hostId)}">Host: ${escapeHtml(ov.hostName ?? ov.hostId)} &rarr;</button>`
        : '<span class="overlay-chip">Primary Heliocentric Body</span>';
      const moonsHtml =
        ov.childBodies.length > 0
          ? `<div class="tf-info-subblock"><div class="tf-info-subhead">Catalogued Orbiting Satellites (${ov.childBodies.length}${ov.confirmedMoonsTotal > ov.childBodies.length ? ` of ${ov.confirmedMoonsTotal} confirmed` : ''})</div><div class="pill-row">${ov.childBodies.map((c) => `<button type="button" class="pill-btn" data-tfinfo-jump="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>`).join('')}</div></div>`
          : '';
      return `
        <div class="callout exact">
          <strong>${escapeHtml(ov.classification)}</strong> &mdash; ${escapeHtml(ov.summary)}
        </div>
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">Hierarchy &amp; Classification</div>
          <div class="btn-row" style="margin-top:4px;">
            ${parentHtml}
            ${ov.spectralClass ? `<span class="overlay-chip sr">${escapeHtml(ov.spectralClass)}</span>` : ''}
            <span class="overlay-chip">${escapeHtml(p.qualityTag)}</span>
          </div>
        </div>
        ${moonsHtml}
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">Scientific Highlight</div>
          <p class="tf-info-copy">${escapeHtml(ov.scientificHighlight)}</p>
        </div>
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">3D Visual &amp; Color Cue</div>
          <p class="tf-info-copy">${escapeHtml(ov.visualCue)}</p>
        </div>
      `;
    }

    if (activeTab === 'physical') {
      const tempText = ph.temperatureK
        ? `${ph.temperatureK.mean ?? '?'} K (range ${ph.temperatureK.min ?? '?'}–${ph.temperatureK.max ?? '?'} K)${ph.temperatureK.note ? ` · ${ph.temperatureK.note}` : ''}`
        : UNKNOWN_TAG;
      return `
        <div class="metric-grid cols-3">
          ${kvRow('Mean Radius', `${fmtNum(ph.radius_km, 2, 'km')}${ph.radius_earth !== null ? ` (${ph.radius_earth.toFixed(2)} R⊕)` : ''}`)}
          ${kvRow('Mass', ph.mass_kg !== null ? `${ph.mass_kg.toExponential(3)} kg${ph.mass_earth !== null ? ` (${ph.mass_earth < 0.01 ? ph.mass_earth.toExponential(2) : ph.mass_earth.toFixed(3)} M⊕)` : ''}` : UNKNOWN_TAG)}
          ${kvRow('Mean Density', fmtNum(ph.meanDensity_kgm3 !== null ? ph.meanDensity_kgm3 / 1000 : null, 3, 'g/cm³'))}
          ${kvRow('Surface Gravity', ph.surfaceGravity_ms2 !== null ? `${ph.surfaceGravity_ms2.toFixed(2)} m/s² (${ph.surfaceGravity_g.toFixed(2)} g)` : UNKNOWN_TAG)}
          ${kvRow('Escape Speed (Surface)', fmtNum(ph.escapeVelocity_kms, 3, 'km/s'))}
          ${kvRow('Rotation Period', fmtRotation(ph.rotationPeriod_hr))}
          ${kvRow('Axial Obliquity', fmtNum(ph.axialTilt_deg, 2, 'deg'))}
          ${kvRow('Albedo (Bond/Geom)', fmtNum(ph.albedo, 3))}
          ${kvRow('Schwarzschild r_s', ph.schwarzschildRadius_m !== null ? (ph.schwarzschildRadius_m >= 1 ? `${ph.schwarzschildRadius_m.toFixed(4)} m` : `${(ph.schwarzschildRadius_m * 1000).toFixed(4)} mm`) : UNKNOWN_TAG)}
        </div>
        ${ph.triaxialAxes_km ? `<div class="callout" style="margin-top:8px;"><strong>Triaxial Shape:</strong> ${ph.triaxialAxes_km.map((v) => `${v} km`).join(' × ')}</div>` : ''}
        ${ph.stellarData ? `<div class="callout" style="margin-top:8px;"><strong>Stellar Parameters:</strong> Spectral ${escapeHtml(ph.stellarData.spectralType)} · L = ${ph.stellarData.luminosity_W.toExponential(3)} W · Age ≈ ${ph.stellarData.age_Gyr} Gyr</div>` : ''}
        <div class="callout" style="margin-top:8px;"><strong>Temperature Profile:</strong> ${escapeHtml(tempText)}</div>
      `;
    }

    if (activeTab === 'orbit') {
      return `
        <div class="metric-grid cols-3">
          ${kvRow('Primary / Origin', ob.parentName, false)}
          ${kvRow('Propagator', ob.propagator)}
          ${kvRow('Semi-Major Axis a', ob.semiMajor_AU !== null ? (Math.abs(ob.semiMajor_AU) < 0.01 ? `${fmtNum(ob.semiMajor_km, 1, 'km')}` : `${ob.semiMajor_AU.toFixed(4)} AU`) : UNKNOWN_TAG)}
          ${kvRow('Eccentricity e', fmtNum(ob.eccentricity, 5))}
          ${kvRow('Inclination i', fmtNum(ob.inclination_deg, 3, 'deg'))}
          ${kvRow('Orbital Period', ob.isHyperbolic ? 'Unbound (Hyperbolic)' : fmtPeriodDays(ob.orbitalPeriod_days))}
          ${kvRow('Periapsis q', ob.periapsis_AU !== null ? (ob.periapsis_AU < 0.01 ? `${(ob.periapsis_AU * 149597870.7).toFixed(0)} km` : `${ob.periapsis_AU.toFixed(4)} AU`) : UNKNOWN_TAG)}
          ${kvRow(ob.isHyperbolic ? 'Excess Speed v∞' : 'Apoapsis Q', ob.isHyperbolic ? fmtNum(ob.hyperbolicVinf_kms, 3, 'km/s') : (ob.apoapsis_AU !== null ? (ob.apoapsis_AU < 0.01 ? `${(ob.apoapsis_AU * 149597870.7).toFixed(0)} km` : `${ob.apoapsis_AU.toFixed(4)} AU`) : UNKNOWN_TAG))}
          ${kvRow('Live Helio Distance', fmtNum(ob.helioDist_AU, 4, 'AU'))}
          ${kvRow('Live Speed (v)', fmtNum(ob.speed_kms, 3, 'km/s'))}
          ${kvRow('Local Circular / Escape', ob.liveCircularSpeed_kms !== null ? `${ob.liveCircularSpeed_kms.toFixed(2)} / ${ob.liveEscapeSpeed_kms.toFixed(2)} km/s` : UNKNOWN_TAG)}
          ${kvRow('Specific Energy ε', fmtNum(ob.liveSpecificEnergy_MJkg, 2, 'MJ/kg'))}
        </div>
        ${ob.relDist_km !== null ? `<div class="callout exact" style="margin-top:8px;"><strong>Host-Relative Live State:</strong> Distance ${ob.relDist_km.toFixed(1)} km · Speed ${fmtNum(ob.relSpeed_kms, 3, 'km/s')}</div>` : ''}
        ${ob.tidalLocking ? `<div class="callout" style="margin-top:8px;"><strong>Spin-Orbit Lock:</strong> ${escapeHtml(ob.tidalLocking)}</div>` : ''}
        ${ob.resonanceRole ? `<div class="callout sr" style="margin-top:8px;"><strong>Resonance Coupling:</strong> ${escapeHtml(ob.resonanceRole)}</div>` : ''}
        ${ob.hazardOrFamily ? `<div class="callout warn" style="margin-top:8px;"><strong>Dynamical Group / Risk Note:</strong> ${escapeHtml(ob.hazardOrFamily)}</div>` : ''}
      `;
    }

    if (activeTab === 'structure') {
      const layerRows = st.interiorLayers
        .map(
          (l) => `<div class="tf-info-layer-row"><span class="tf-ctx-dot" style="background:${escapeHtml(l[1] ?? '#38BDF8')};"></span><span>${escapeHtml(l[0])}</span><span class="mono muted-note">${l[2] ? `${Math.round(l[2] * 100)}% R` : ''}</span></div>`,
        )
        .join('');
      const atmRows =
        st.atmosphere.length > 0
          ? st.atmosphere.map((g) => `<span class="overlay-chip">${escapeHtml(g.gas)}${g.sharePct > 0 ? `: ${g.sharePct}%` : ''}</span>`).join('')
          : '<span class="muted-note">No significant atmosphere bound.</span>';
      const craftHtml = st.spacecraftDetail
        ? `
          <div class="metric-grid" style="margin-top:8px;">
            ${kvRow('Agency', st.spacecraftDetail.agency, false)}
            ${kvRow('Launch Date', st.spacecraftDetail.launchDate)}
            ${kvRow('Mission Status', st.spacecraftDetail.status, false)}
            ${kvRow('Regime', st.spacecraftDetail.regime, false)}
          </div>
          <div class="callout" style="margin-top:8px;"><strong>Objective:</strong> ${escapeHtml(st.spacecraftDetail.missionObjective)}</div>
          <div class="callout" style="margin-top:8px;"><strong>Instruments &amp; Power:</strong> ${escapeHtml(st.spacecraftDetail.instrumentsSummary)} · ${escapeHtml(st.spacecraftDetail.propulsionOrPower)}</div>
        `
        : '';
      const cometHtml = st.cometDetail
        ? `<div class="callout sr" style="margin-top:8px;"><strong>Comet Activity:</strong> ${escapeHtml(st.cometDetail.tailActivity)}</div>`
        : '';
      return `
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">Interior &amp; Shell Architecture</div>
          <div class="tf-info-layers">${layerRows}</div>
        </div>
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">Atmosphere / Surface Environment</div>
          <div class="pill-row">${atmRows}</div>
        </div>
        ${st.ringSystem ? `<div class="callout" style="margin-top:8px;"><strong>Ring Architecture:</strong> ${escapeHtml(st.ringSystem)}</div>` : ''}
        ${cometHtml}
        ${craftHtml}
      `;
    }

    if (activeTab === 'relativity') {
      return `
        <div class="metric-grid cols-3">
          ${kvRow(`Separation to ${rl.refName}`, rl.distToRef_AU !== null ? (rl.distToRef_AU < 0.01 ? `${rl.distToRef_km.toFixed(0)} km` : `${rl.distToRef_AU.toFixed(4)} AU`) : UNKNOWN_TAG)}
          ${kvRow(`1-Way Light Lag (${rl.refName})`, rl.oneWayLightRef_s !== null ? formatDuration(rl.oneWayLightRef_s) : UNKNOWN_TAG)}
          ${kvRow('1-Way Light Lag (Earth)', rl.oneWayLightEarth_s !== null ? formatDuration(rl.oneWayLightEarth_s) : UNKNOWN_TAG)}
          ${kvRow('1-Way Sunlight Time', rl.oneWayLightSun_s !== null ? formatDuration(rl.oneWayLightSun_s) : 'Central Source')}
          ${kvRow('Solar Flux S(r)', fmtNum(rl.solarIrradiance_Wm2, 1, 'W/m²'))}
          ${kvRow('Apparent Sun Diameter', fmtNum(rl.sunAngularDiam_arcmin, 2, 'arcmin'))}
          ${kvRow('Orbital Clock Offset', rl.orbitalClockOffset_usPerDay !== null ? `${rl.orbitalClockOffset_usPerDay.toFixed(2)} us/day` : UNKNOWN_TAG)}
          ${kvRow('Surface Phi/c²', ph.surfacePotentialRatio !== null ? ph.surfacePotentialRatio.toExponential(3) : UNKNOWN_TAG)}
        </div>
        <div class="callout sr" style="margin-top:8px;">
          <strong>Optical Retarded Lag vs. Measurement Epoch:</strong> Live telemetry coordinates give the equal-time <span class="mono">MEASUREMENT</span> state at <span class="mono">${escapeHtml(p.epochLabel ?? 'current epoch')}</span>, while photons arriving from ${escapeHtml(p.name)} left ${rl.oneWayLightEarth_s !== null ? formatDuration(rl.oneWayLightEarth_s) : '—'} earlier (<span class="mono">OPTICAL</span>).
        </div>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn btn-sm" id="tf-info-bridge-transit">&rarr; Send Light Lag to Transit</button>
          <button type="button" class="btn btn-sm" id="tf-info-bridge-gravity">&rarr; Open Field in Gravity</button>
        </div>
      `;
    }

    if (activeTab === 'discovery') {
      return `
        <div class="callout" style="margin-bottom:8px;">
          <strong>Discovery History:</strong> ${escapeHtml(ds.discovery)}
        </div>
        ${ds.explorationMissions.length > 0 ? `<div class="tf-info-subblock"><div class="tf-info-subhead">Key Telescopes &amp; Space Missions</div><div class="pill-row">${ds.explorationMissions.map((m) => `<span class="overlay-chip sr">${escapeHtml(m)}</span>`).join('')}</div></div>` : ''}
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">Ephemeris Validity &amp; Data Limitations</div>
          <div class="callout ${ds.validityWarning ? 'warn' : 'exact'}">
            <strong>Status: ${escapeHtml(ds.validityStatus ?? p.qualityTag)}</strong>${ds.ephemerisCaution ? ` &mdash; ${escapeHtml(ds.ephemerisCaution)}` : ''}
          </div>
          <p class="muted-note" style="margin-top:4px;">${escapeHtml(ds.unknownFieldsNotice)}</p>
        </div>
        <div class="tf-info-subblock">
          <div class="tf-info-subhead">Authoritative Sources</div>
          <div class="pill-row">${ds.sources.map((src) => `<span class="overlay-chip">${escapeHtml(src)}</span>`).join('')}</div>
        </div>
      `;
    }

    // Section 7: Schematics + Close-up Resolution Disclosure
    const resNote = uiSt.textureNote ? `<div class="callout ${uiSt.textureNote.exceedsNative ? 'warn' : ''}" style="margin-top:8px;">${escapeHtml(uiSt.textureNote.message)}</div>` : '';
    return `
      ${buildObjectSchematicSvg(p.diagramSpec, p.name)}
      ${resNote}
      <div class="muted-note" style="margin-top:6px;">Schematics render strictly offline in inline vector geometry computed from catalog interior shells, axial tilt, and conic eccentricity (never external raster graphics).</div>
    `;
  }

  function bindBodyListeners() {
    for (const jBtn of dialogEl.querySelectorAll('[data-tfinfo-jump]')) {
      jBtn.addEventListener('click', () => {
        const nextId = jBtn.dataset.tfinfoJump;
        if (nextId) onJumpToBody?.(nextId);
      });
    }

    dialogEl.querySelector('#tf-info-bridge-transit')?.addEventListener('click', () => {
      close();
      onBridge?.('transit', currentProfileRes?.value);
    });
    dialogEl.querySelector('#tf-info-bridge-gravity')?.addEventListener('click', () => {
      close();
      onBridge?.('gravity', currentProfileRes?.value);
    });
  }

  function render({ liveTickOnly = false } = {}) {
    if (!isOpen || !currentProfileRes) return;
    const p = currentProfileRes.value;
    const uiSt = currentUiState;
    const noteMsg = uiSt.textureNote?.message ?? '';
    const existingBodyEl = dialogEl.querySelector('#tf-info-body');

    if (existingBodyEl && renderedBodyId === p.bodyId) {
      const trackBtn = dialogEl.querySelector('#tf-info-track-btn');
      if (trackBtn) {
        trackBtn.className = `btn btn-sm ${uiSt.tracking ? 'btn-sr' : ''}`;
        trackBtn.setAttribute('aria-pressed', String(Boolean(uiSt.tracking)));
        trackBtn.textContent = uiSt.tracking ? 'Tracking ✓' : 'Track Object';
      }
      const favBtn = dialogEl.querySelector('#tf-info-fav-btn');
      if (favBtn) {
        favBtn.className = `btn btn-sm ${uiSt.isFavourite ? 'btn-sr' : ''}`;
        favBtn.setAttribute('aria-pressed', String(Boolean(uiSt.isFavourite)));
        favBtn.textContent = uiSt.isFavourite ? 'Favourite ★' : 'Favourite ☆';
      }
      for (const tb of dialogEl.querySelectorAll('[data-tfinfotab]')) {
        tb.className = `manual-nav-btn ${tb.dataset.tfinfotab === activeTab ? 'active' : ''}`;
      }
      const badgeHost = dialogEl.querySelector('#tf-info-badge-host');
      if (badgeHost && inspector?.makeBadgeButton) {
        badgeHost.innerHTML = '';
        badgeHost.appendChild(inspector.makeBadgeButton(currentProfileRes, `${p.name} — Profile Provenance`));
      }

      const isDynamicTab = activeTab === 'orbit' || activeTab === 'relativity';
      const noteChanged = activeTab === 'diagrams' && noteMsg !== renderedNoteMsg;
      if (liveTickOnly && !isDynamicTab && !noteChanged && renderedSimMode === p.simMode) {
        return;
      }

      const prevScroll = liveTickOnly ? (existingBodyEl.scrollTop || 0) : 0;
      existingBodyEl.innerHTML = renderSectionBody(p, uiSt);
      bindBodyListeners();
      existingBodyEl.scrollTop = prevScroll;
      renderedSimMode = p.simMode;
      renderedNoteMsg = noteMsg;
      return;
    }

    const parentBtnHtml = p.overview.hostId && p.overview.hostId !== 'sun'
      ? `<button type="button" class="btn btn-sm" id="tf-info-parent-btn">Orbit ${escapeHtml(p.overview.hostName ?? p.overview.hostId)}</button>`
      : '';

    dialogEl.innerHTML = `
      <div class="manual-header">
        <div class="manual-title-wrap">
          <span class="tf-ctx-dot" style="background:${escapeHtml(p.colorHex)};"></span>
          <h2 id="tf-info-title" class="manual-title">${escapeHtml(p.name)}</h2>
          <span class="overlay-chip">${escapeHtml(p.kind)}</span>
          <span id="tf-info-badge-host"></span>
        </div>
        <button id="tf-info-close-btn" class="btn btn-sm" type="button">Close</button>
      </div>
      <div class="manual-controls tf-info-controls">
        <ul class="guide-points">
          <li><strong>7-Section Scientific Info Centre:</strong> switch tabs below to explore live epoch orbit/relativity telemetry vs curated NASA/JPL/ESA physical baselines (<em>"Not firmly constrained"</em> indicates genuinely unmeasured quantities); use quick buttons right here to Zoom, Track, Compare, or Favourite.</li>
        </ul>
        <div class="btn-row" id="tf-info-actions" style="margin-bottom:6px;">
          <button type="button" class="btn btn-sm btn-primary" id="tf-info-zoom-btn">Zoom Close-Up</button>
          <button type="button" class="btn btn-sm ${uiSt.tracking ? 'btn-sr' : ''}" id="tf-info-track-btn" aria-pressed="${String(Boolean(uiSt.tracking))}">${uiSt.tracking ? 'Tracking ✓' : 'Track Object'}</button>
          <button type="button" class="btn btn-sm" id="tf-info-compare-btn">Compare</button>
          <button type="button" class="btn btn-sm ${uiSt.isFavourite ? 'btn-sr' : ''}" id="tf-info-fav-btn" aria-pressed="${String(Boolean(uiSt.isFavourite))}">${uiSt.isFavourite ? 'Favourite ★' : 'Favourite ☆'}</button>
          ${parentBtnHtml}
        </div>
        <div class="manual-nav" id="tf-info-tabs" role="tablist" aria-label="Object Information Sections">
          ${INFO_SECTIONS.map((s) => `<button type="button" class="manual-nav-btn ${s.id === activeTab ? 'active' : ''}" data-tfinfotab="${s.id}">${escapeHtml(s.label)}</button>`).join('')}
        </div>
      </div>
      <div class="manual-body tf-info-body" id="tf-info-body">
        ${renderSectionBody(p, uiSt)}
      </div>
    `;

    const badgeHost = dialogEl.querySelector('#tf-info-badge-host');
    if (badgeHost && inspector?.makeBadgeButton) {
      badgeHost.appendChild(inspector.makeBadgeButton(currentProfileRes, `${p.name} — Profile Provenance`));
    }

    dialogEl.querySelector('#tf-info-close-btn')?.addEventListener('click', close);
    for (const tb of dialogEl.querySelectorAll('[data-tfinfotab]')) {
      tb.addEventListener('click', () => {
        activeTab = tb.dataset.tfinfotab;
        render({ liveTickOnly: false });
      });
    }

    const bindAction = (sel, actId) => {
      dialogEl.querySelector(sel)?.addEventListener('click', () => {
        onAction?.(actId, currentProfileRes?.value?.bodyId, currentProfileRes?.value);
      });
    };
    bindAction('#tf-info-zoom-btn', 'zoom-in');
    bindAction('#tf-info-track-btn', 'track');
    bindAction('#tf-info-compare-btn', 'compare');
    bindAction('#tf-info-fav-btn', 'toggle-favourite');
    bindAction('#tf-info-parent-btn', 'follow-parent');

    bindBodyListeners();
    renderedBodyId = p.bodyId;
    renderedSimMode = p.simMode;
    renderedNoteMsg = noteMsg;
  }

  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) close();
  });
  dialogEl.addEventListener('close', () => {
    isOpen = false;
  });

  return {
    open(profileResult, { tab = 'overview', uiState = {} } = {}) {
      if (!profileResult?.value) return;
      currentProfileRes = profileResult;
      currentUiState = uiState ?? {};
      renderedBodyId = null;
      if (INFO_SECTIONS.some((s) => s.id === tab)) activeTab = tab;
      isOpen = true;
      render({ liveTickOnly: false });
      dialogEl.showModal?.();
    },
    update(profileResult, uiState = {}) {
      if (!isOpen || !profileResult?.value) return;
      currentProfileRes = profileResult;
      currentUiState = uiState ?? {};
      render({ liveTickOnly: true });
    },
    setTab(tab) {
      if (!INFO_SECTIONS.some((s) => s.id === tab)) return;
      activeTab = tab;
      render({ liveTickOnly: false });
    },
    close,
    isOpen: () => isOpen,
    getActiveTab: () => activeTab,
    getActiveBodyId: () => (isOpen ? currentProfileRes?.value?.bodyId ?? null : null),
    getElement: () => dialogEl,
    destroy() {
      close();
      dialogEl.remove?.();
    },
  };
}
