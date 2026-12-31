/**
 * RelativMap v9.2 Stage 10 — Spacecraft Mission Explorer, Asteroid/Comet Explorer
 * & Solar System Discovery Timeline (pure JS, DOM-free, zero external URLs).
 * Derives mission & small-body records directly from TIMEFLOW catalog + curated profiles
 * so zero facts drift or get invented.
 */

import { deepFreeze } from '../accuracy.js';

function parseLaunchYear(launchDate) {
  const m = String(launchDate ?? '').match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
}

function classifySpacecraftRegime(body, detail) {
  const id = String(body?.id ?? '');
  const regime = String(detail?.regime ?? '').toLowerCase();
  if (id === 'voyager-1' || id === 'voyager-2' || id === 'new-horizons' || regime.includes('escape') || regime.includes('interstellar') || regime.includes('kuiper')) {
    return 'interstellar';
  }
  if (body?.parentId === 'jupiter' || body?.parentId === 'saturn' || regime.includes('jovian') || regime.includes('saturn')) {
    return 'outer-planet';
  }
  if (body?.parentId === 'earth' || body?.parentId === 'moon' || regime.includes('leo') || regime.includes('l2') || regime.includes('cislunar')) {
    return 'leo-l2';
  }
  return 'heliocentric';
}

function classifyRegimeLabel(regimeId) {
  switch (regimeId) {
    case 'leo-l2': return 'Earth / Moon / L2';
    case 'heliocentric': return 'Inner / Helio';
    case 'outer-planet': return 'Outer Planets';
    case 'interstellar': return 'Escape / Deep Space';
    default: return 'Spacecraft';
  }
}

function classifySmallBodyBadge(body, profile) {
  const id = String(body?.id ?? '');
  const cls = String(profile?.classification ?? '').toLowerCase();
  if (id === 'oumuamua' || cls.includes('interstellar')) return { group: 'interstellar', label: 'Interstellar (e > 1)', tone: 'gr' };
  if (body?.kind === 'comet') {
    const isLong = cls.includes('long-period') || id === 'neowise' || id === 'hale-bopp';
    return { group: 'comet', label: isLong ? 'Long-Period Comet' : 'Periodic Comet', tone: 'sr' };
  }
  if (cls.includes('pha') || cls.includes('neo') || cls.includes('near-earth') || id === 'apophis' || id === 'bennu' || id === 'ryugu' || id === 'eros') {
    return { group: 'neo', label: id === 'apophis' || id === 'bennu' ? 'NEO / PHA' : 'Near-Earth Asteroid', tone: 'warn' };
  }
  if (cls.includes('m-type') || id === 'psyche') return { group: 'asteroid', label: 'M-Type Main Belt', tone: 'exact' };
  return { group: 'asteroid', label: 'Main Belt Asteroid', tone: 'exact' };
}

/**
 * Curated chronological Solar System discovery & mission timeline grounded strictly in
 * RelativMap's catalog and profile baselines (zero invented dates or future predictions).
 */
export const DISCOVERY_TIMELINE_MILESTONES = deepFreeze([
  { id: 'ms-1705-halley', year: 1705, dateLabel: '1705', era: 'historical', category: 'comet', bodyId: 'halley', title: '1P/Halley periodicity proved', summary: 'Edmond Halley demonstrated the 1531, 1607, and 1682 comets were the same returning body.' },
  { id: 'ms-1802-pallas', year: 1802, dateLabel: '1802', era: 'historical', category: 'asteroid', bodyId: 'pallas', title: '(2) Pallas discovered', summary: 'Second asteroid ever discovered, found by Heinrich Wilhelm Olbers.' },
  { id: 'ms-1807-vesta', year: 1807, dateLabel: '1807', era: 'historical', category: 'asteroid', bodyId: 'vesta', title: '(4) Vesta discovered', summary: 'Olbers discovered Vesta, later mapped up close by NASA Dawn.' },
  { id: 'ms-1849-hygiea', year: 1849, dateLabel: '1849', era: 'historical', category: 'asteroid', bodyId: 'hygiea', title: '(10) Hygiea discovered', summary: 'Annibale de Gasparis found one of the largest main-belt bodies.' },
  { id: 'ms-1852-psyche', year: 1852, dateLabel: '1852', era: 'historical', category: 'asteroid', bodyId: 'psyche', title: '(16) Psyche discovered', summary: 'Metal-rich M-type asteroid discovered by Annibale de Gasparis.' },
  { id: 'ms-1898-eros', year: 1898, dateLabel: '1898', era: 'historical', category: 'asteroid', bodyId: 'eros', title: '(433) Eros — first known NEA', summary: 'First asteroid recognized crossing inside Mars’s orbit (discovered by Witt & Charlois).' },
  { id: 'ms-1969-67p', year: 1969, dateLabel: '1969', era: 'historical', category: 'comet', bodyId: 'comet-67p', title: '67P/Churyumov–Gerasimenko discovered', summary: 'Jupiter-family comet spotted by Churyumov & Gerasimenko; target of ESA Rosetta.' },
  { id: 'ms-1977-voy2', year: 1977, dateLabel: '1977-08-20', era: 'exploration', category: 'spacecraft', bodyId: 'voyager-2', title: 'Voyager 2 Grand Tour launch', summary: 'Launched on Titan IIIE to visit Jupiter, Saturn, Uranus, and Neptune.' },
  { id: 'ms-1977-voy1', year: 1977, dateLabel: '1977-09-05', era: 'exploration', category: 'spacecraft', bodyId: 'voyager-1', title: 'Voyager 1 interstellar launch', summary: 'Launched on Titan IIIE for Jupiter/Saturn flybys and ongoing interstellar science.' },
  { id: 'ms-1986-halley', year: 1986, dateLabel: '1986-02-09', era: 'exploration', category: 'comet', bodyId: 'halley', jdTdb: 2446470.95, title: '1P/Halley retrograde perihelion', summary: '1986 inner-system pass visited by Giotto and Vega spacecraft armada.' },
  { id: 'ms-1990-hubble', year: 1990, dateLabel: '1990-04-24', era: 'exploration', category: 'spacecraft', bodyId: 'hubble', title: 'Hubble Space Telescope deployed', summary: 'STS-31 placed the 2.4 m UV/optical/NIR observatory into ~535 km LEO.' },
  { id: 'ms-1995-halebopp', year: 1995, dateLabel: '1995-07-23', era: 'exploration', category: 'comet', bodyId: 'hale-bopp', title: 'C/1995 O1 (Hale-Bopp) discovered', summary: 'Large ~60 km nucleus comet independently spotted by Alan Hale and Thomas Bopp.' },
  { id: 'ms-1997-cassini', year: 1997, dateLabel: '1997-10-15', era: 'exploration', category: 'spacecraft', bodyId: 'cassini', title: 'Cassini–Huygens launched to Saturn', summary: 'Flagship orbiter/lander mission to Saturn, Titan, and Enceladus (retired 2017).' },
  { id: 'ms-1998-iss', year: 1998, dateLabel: '1998-11-20', era: 'exploration', category: 'spacecraft', bodyId: 'iss', title: 'ISS (Zarya) assembly begins', summary: 'First International Space Station module launched into ~415 km inclined LEO.' },
  { id: 'ms-1999-ryugu', year: 1999, dateLabel: '1999-05-10', era: 'exploration', category: 'asteroid', bodyId: 'ryugu', title: '(162173) Ryugu discovered', summary: 'Carbonaceous NEA discovered by LINEAR; later sampled by JAXA Hayabusa2.' },
  { id: 'ms-1999-bennu', year: 1999, dateLabel: '1999-09-11', era: 'exploration', category: 'asteroid', bodyId: 'bennu', title: '(101955) Bennu discovered', summary: 'Potentially hazardous rubble-pile asteroid discovered by LINEAR; sampled by OSIRIS-REx.' },
  { id: 'ms-2004-apophis', year: 2004, dateLabel: '2004', era: 'exploration', category: 'asteroid', bodyId: 'apophis', title: '(99942) Apophis discovered', summary: 'Near-Earth asteroid detected at Kitt Peak and closely tracked for its 2029 flyby.' },
  { id: 'ms-2006-nh', year: 2006, dateLabel: '2006-01-19', era: 'exploration', category: 'spacecraft', bodyId: 'new-horizons', title: 'New Horizons launched', summary: 'Fast Atlas V escape mission to Pluto–Charon (2015) and Arrokoth (2019).' },
  { id: 'ms-2011-juno', year: 2011, dateLabel: '2011-08-05', era: 'modern', category: 'spacecraft', bodyId: 'juno', title: 'Juno launched to Jupiter', summary: 'Solar-powered polar orbiter studying Jupiter’s interior and magnetosphere.' },
  { id: 'ms-2015-67p', year: 2015, dateLabel: '2015-08-13', era: 'modern', category: 'comet', bodyId: 'comet-67p', jdTdb: 2457247.5, title: '67P perihelion with ESA Rosetta', summary: 'Active bilobed comet jets observed up close near perihelion.' },
  { id: 'ms-2017-cassini-end', year: 2017, dateLabel: '2017-09-15', era: 'modern', category: 'spacecraft', bodyId: 'cassini', title: 'Cassini Grand Finale impact', summary: 'Mission retired safely into Saturn’s atmosphere to protect Titan and Enceladus.' },
  { id: 'ms-2017-oumuamua', year: 2017, dateLabel: '2017-10-19', era: 'modern', category: 'comet', bodyId: 'oumuamua', jdTdb: 2458006.007, title: "1I/'Oumuamua discovered", summary: 'First confirmed interstellar visitor passing perihelion on a hyperbolic trajectory (e ≈ 1.201).' },
  { id: 'ms-2018-parker', year: 2018, dateLabel: '2018-08-12', era: 'modern', category: 'spacecraft', bodyId: 'parker-solar-probe', title: 'Parker Solar Probe launched', summary: 'Resonant Venus-gravity-assist mission diving deep inside the solar corona.' },
  { id: 'ms-2020-neowise', year: 2020, dateLabel: '2020-03-27', era: 'modern', category: 'comet', bodyId: 'neowise', title: 'C/2020 F3 (NEOWISE) discovered', summary: 'Naked-eye long-period comet spotted by NASA’s NEOWISE infrared telescope.' },
  { id: 'ms-2021-jwst', year: 2021, dateLabel: '2021-12-25', era: 'modern', category: 'spacecraft', bodyId: 'jwst', title: 'JWST launched to Sun–Earth L2', summary: '6.5 m gold-mirror infrared space observatory deployed near L2 Halo.' },
  { id: 'ms-2022-artemis1', year: 2022, dateLabel: '2022-11-16', era: 'modern', category: 'spacecraft', bodyId: 'artemis-1', title: 'Artemis I · Orion lunar DRO test', summary: 'Uncrewed SLS Block 1 / Orion flight around the Moon (completed 2022-12-11).' },
  { id: 'ms-2029-apophis', year: 2029, dateLabel: '2029-04-13', era: 'upcoming', category: 'asteroid', bodyId: 'apophis', jdTdb: 2462240.406944, title: '(99942) Apophis close Earth flyby', summary: 'Passes ~31,600 km above Earth’s surface — inside the geostationary satellite ring.' },
]);

/**
 * Builds structured spacecraft mission cards from live catalog + profile data.
 */
export function buildSpacecraftMissionCards(catalogBodies = [], profilesMap = {}) {
  const bodiesById = new Map((catalogBodies || []).map((b) => [b.id, b]));
  const cards = (catalogBodies || [])
    .filter((b) => b?.kind === 'spacecraft')
    .map((b) => {
      const prof = profilesMap?.[b.id] ?? {};
      const d = prof.spacecraftDetail ?? {};
      const status = String(d.status ?? 'Status unreported');
      const isHistorical = !/^\s*active\b/i.test(status) && /\b(retired|completed|ended|impact|decommissioned|historical)\b/i.test(status);
      const regimeId = classifySpacecraftRegime(b, d);
      const launchDate = String(d.launchDate ?? '—');
      const launchYear = parseLaunchYear(launchDate);
      const parentName = b.parentId ? (bodiesById.get(b.parentId)?.name ?? b.parentId) : 'Sun';
      return {
        id: b.id,
        name: b.name,
        colorHex: b.colorHex ?? '#38BDF8',
        parentId: b.parentId ?? 'sun',
        parentName,
        agency: String(d.agency ?? '—'),
        launchDate,
        launchYear,
        status,
        isActive: !isHistorical,
        statusTone: isHistorical ? 'warn' : 'exact',
        regimeId,
        regimeLabel: classifyRegimeLabel(regimeId),
        regime: String(d.regime ?? '—'),
        missionObjective: String(d.missionObjective ?? prof.summary ?? ''),
        instrumentsSummary: String(d.instrumentsSummary ?? '—'),
        propulsionOrPower: String(d.propulsionOrPower ?? '—'),
        ephemerisCaution: String(d.ephemerisCaution ?? b.validityNote ?? ''),
        propagator: String(b.propagator ?? '—'),
        qualityTag: String(b.qualityTag ?? 'CATALOG_REPORTED'),
        sourceRef: String(b.sourceRef ?? ''),
        searchBlob: `${b.id} ${b.name} ${d.agency ?? ''} ${status} ${d.regime ?? ''} ${d.missionObjective ?? ''} ${d.instrumentsSummary ?? ''} ${parentName}`.toLowerCase(),
      };
    });

  return deepFreeze(
    cards.sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return (a.launchYear ?? 9999) - (b.launchYear ?? 9999);
    }),
  );
}

/**
 * Filters spacecraft mission cards by operational status, orbital regime, and free-text query.
 */
export function filterSpacecraftMissions(cards = [], { statusFilter = 'all', regimeFilter = 'all', query = '' } = {}) {
  const q = String(query ?? '').trim().toLowerCase();
  return (cards || []).filter((c) => {
    if (statusFilter === 'active' && !c.isActive) return false;
    if (statusFilter === 'historical' && c.isActive) return false;
    if (regimeFilter !== 'all' && c.regimeId !== regimeFilter) return false;
    if (q && !c.searchBlob.includes(q)) return false;
    return true;
  });
}

/**
 * Builds structured asteroid & comet cards from live catalog + profile data.
 */
export function buildSmallBodyCards(catalogBodies = [], profilesMap = {}) {
  const cards = (catalogBodies || [])
    .filter((b) => b?.kind === 'asteroid' || b?.kind === 'comet')
    .map((b) => {
      const prof = profilesMap?.[b.id] ?? {};
      const badge = classifySmallBodyBadge(b, prof);
      const discText = String(prof.discovery ?? '');
      const yearMatch = discText.match(/\b(17|18|19|20)\d{2}\b/);
      const massKg = typeof prof.mass_kg === 'number' && Number.isFinite(prof.mass_kg) ? prof.mass_kg : null;
      const radiusM = typeof b.radius_m === 'number' && Number.isFinite(b.radius_m) ? b.radius_m : null;
      const missions = Array.isArray(prof.explorationMissions) ? prof.explorationMissions : [];
      return {
        id: b.id,
        name: b.name,
        kind: b.kind,
        colorHex: b.colorHex ?? '#94A3B8',
        group: badge.group,
        badgeLabel: badge.label,
        badgeTone: badge.tone,
        radius_m: radiusM,
        mass_kg: massKg,
        discoveryYear: yearMatch ? Number(yearMatch[0]) : null,
        discovery: discText,
        summary: String(prof.summary ?? ''),
        missions,
        propagator: String(b.propagator ?? '—'),
        qualityTag: String(b.qualityTag ?? 'CATALOG_REPORTED'),
        validityNote: String(b.validityNote ?? ''),
        searchBlob: `${b.id} ${b.name} ${b.kind} ${badge.label} ${discText} ${prof.summary ?? ''} ${missions.join(' ')}`.toLowerCase(),
      };
    });

  return deepFreeze(
    cards.sort((a, b) => (a.discoveryYear ?? 9999) - (b.discoveryYear ?? 9999)),
  );
}

/**
 * Filters asteroid & comet cards by category/class pill and free-text query.
 */
export function filterSmallBodies(cards = [], { kindFilter = 'all', query = '' } = {}) {
  const q = String(query ?? '').trim().toLowerCase();
  return (cards || []).filter((c) => {
    if (kindFilter === 'asteroid' && c.kind !== 'asteroid') return false;
    if (kindFilter === 'comet' && c.kind !== 'comet') return false;
    if (kindFilter === 'neo' && c.group !== 'neo') return false;
    if (kindFilter === 'interstellar' && c.group !== 'interstellar') return false;
    if (q && !c.searchBlob.includes(q)) return false;
    return true;
  });
}

/**
 * Filters chronological Solar System discovery & mission milestones by era.
 */
export function filterTimelineMilestones(milestones = DISCOVERY_TIMELINE_MILESTONES, { era = 'all' } = {}) {
  if (!era || era === 'all') return milestones;
  return (milestones || []).filter((m) => m.era === era);
}
