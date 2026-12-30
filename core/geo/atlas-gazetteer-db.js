/**
 * RelativMap v9.2 — Pure Offline Global Atlas Database Query Module.
 * Read-only reference layer separate from the user-editable 30-anchor data/gazetteer.json.
 * Strictly DOM-free, zero browser/Node globals, zero external URLs.
 */

import { deepFreeze } from '../accuracy.js';

export const ENTITY_TYPES = Object.freeze({
  COUNTRY: 'country',
  TERRITORY: 'territory',
  SPECIAL: 'special',
});

function normText(v) {
  return String(v ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Wraps data/atlas-countries.json into an immutable, fast searchable lookup API.
 */
export function createAtlasCountriesDb(countriesData = {}) {
  const rawList = Array.isArray(countriesData?.countries) ? countriesData.countries : [];
  const countries = deepFreeze(rawList);
  const byId = new Map();
  const byA2 = new Map();
  const byTopo = new Map();
  const regionSet = new Set();
  const searchRows = [];

  for (const c of countries) {
    if (!c?.id) continue;
    byId.set(String(c.id).toUpperCase(), c);
    if (c.isoA2) byA2.set(String(c.isoA2).toUpperCase(), c);
    if (c.topoName110m) byTopo.set(normText(c.topoName110m), c);
    if (c.topoName50m) byTopo.set(normText(c.topoName50m), c);
    byTopo.set(normText(c.name), c);
    if (c.region) regionSet.add(c.region);
    searchRows.push({
      rec: c,
      nameNorm: normText(c.name),
      offNorm: normText(c.officialName),
      capNorm: normText(c.capital?.name),
      hay: [
        c.id,
        c.isoA2 ?? '',
        c.isoA3 ?? '',
        c.name,
        c.officialName ?? '',
        c.capital?.name ?? '',
        c.region ?? '',
        c.subregion ?? '',
        c.topoName110m ?? '',
        c.topoName50m ?? '',
      ].map(normText).join(' '),
    });
  }

  const regions = Object.freeze([...regionSet].sort());
  const counts = deepFreeze({
    total: countries.length,
    countries: countries.filter((c) => c.entityType === ENTITY_TYPES.COUNTRY).length,
    unMembers: countries.filter((c) => c.unMember === true).length,
    territories: countries.filter((c) => c.entityType === ENTITY_TYPES.TERRITORY).length,
    special: countries.filter((c) => c.entityType === ENTITY_TYPES.SPECIAL).length,
    withCapital: countries.filter((c) => Boolean(c.capital?.name)).length,
    withCapitalCoords: countries.filter((c) => typeof c.capital?.lat === 'number' && typeof c.capital?.lon === 'number').length,
    matched110m: new Set(countries.map((c) => c.topoName110m).filter(Boolean)).size,
    matched50m: new Set(countries.map((c) => c.topoName50m).filter(Boolean)).size,
  });

  function listCountries({ entityType = 'all', region = 'all', unOnly = false } = {}) {
    return countries.filter((c) => {
      if (entityType !== 'all' && c.entityType !== entityType) return false;
      if (region !== 'all' && c.region !== region) return false;
      if (unOnly && c.unMember !== true) return false;
      return true;
    });
  }

  function getCountry(idOrIso) {
    const key = String(idOrIso ?? '').trim().toUpperCase();
    if (!key) return null;
    return byId.get(key) ?? byA2.get(key) ?? null;
  }

  function findByTopoName(topoName) {
    const key = normText(topoName);
    if (!key) return null;
    return byTopo.get(key) ?? null;
  }

  function searchCountries(query = '', { entityType = 'all', region = 'all', limit = 50 } = {}) {
    const q = normText(query);
    if (!q) return listCountries({ entityType, region }).slice(0, limit);
    const hits = [];
    for (const row of searchRows) {
      const c = row.rec;
      if (entityType !== 'all' && c.entityType !== entityType) continue;
      if (region !== 'all' && c.region !== region) continue;
      if (!row.hay.includes(q)) continue;
      let rank = 3;
      if (c.id.toLowerCase() === q || (c.isoA2 && c.isoA2.toLowerCase() === q) || row.nameNorm === q || row.capNorm === q) rank = 0;
      else if (row.nameNorm.startsWith(q) || row.capNorm.startsWith(q)) rank = 1;
      else if (row.offNorm.startsWith(q)) rank = 2;
      hits.push({ rank, rec: c });
    }
    hits.sort((a, b) => a.rank - b.rank || (b.rec.population ?? 0) - (a.rec.population ?? 0) || a.rec.name.localeCompare(b.rec.name));
    return hits.slice(0, limit).map((h) => h.rec);
  }

  return Object.freeze({
    getCounts: () => counts,
    getStatusDisclosure: () => String(countriesData?.statusDisclosure ?? ''),
    listRegions: () => regions,
    listCountries,
    getCountry,
    findByTopoName,
    searchCountries,
  });
}
