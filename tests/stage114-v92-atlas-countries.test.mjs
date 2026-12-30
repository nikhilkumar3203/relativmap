import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { loadAtlasCountriesFromDisk, loadDataBundleFromDisk } from '../core/data-node.js';
import { createAtlasCountriesDb, ENTITY_TYPES } from '../core/geo/atlas-gazetteer-db.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5A: data/atlas-countries.json has 253 verified records, 193 UN members, neutral statusNotes & zero duplicates', () => {
  const rawTxt = fs.readFileSync(path.join(ROOT, 'data/atlas-countries.json'), 'utf8');
  assert.equal(/https?:\/\//i.test(rawTxt), false, 'atlas-countries.json must stay URL-free');

  const data = loadAtlasCountriesFromDisk();
  const db = createAtlasCountriesDb(data);
  const c = db.getCounts();

  assert.equal(c.total, 253);
  assert.equal(c.unMembers, 193);
  assert.equal(c.countries, 194);
  assert.equal(c.territories, 51);
  assert.equal(c.special, 8);
  assert.equal(c.matched110m, 177);
  assert.equal(c.matched50m, 240);
  assert.ok(db.getStatusDisclosure().length > 20);

  const ids = new Set();
  for (const r of db.listCountries()) {
    assert.equal(ids.has(r.id), false, `Duplicate country id ${r.id}`);
    ids.add(r.id);
    assert.ok(Object.values(ENTITY_TYPES).includes(r.entityType), `Invalid entityType on ${r.id}`);
    if (r.entityType !== ENTITY_TYPES.COUNTRY) {
      assert.ok(r.statusNote && r.statusNote.length > 10, `Missing neutral statusNote on ${r.id}`);
    }
    if (r.capital && r.capital.lat !== null) {
      assert.ok(r.capital.lat >= -90 && r.capital.lat <= 90, `Bad capital lat on ${r.id}`);
      assert.ok(r.capital.lon >= -180 && r.capital.lon <= 180, `Bad capital lon on ${r.id}`);
    }
    if (r.centroid) {
      assert.ok(r.centroid.lat >= -90 && r.centroid.lat <= 90, `Bad centroid lat on ${r.id}`);
      assert.ok(r.centroid.lon >= -180 && r.centroid.lon <= 180, `Bad centroid lon on ${r.id}`);
    }
    if (r.area_km2 !== null) assert.ok(r.area_km2 > 0, `Invalid area on ${r.id}`);
    if (r.population !== null) assert.ok(r.population >= 0, `Invalid population on ${r.id}`);
  }

  // Spot checks: India, Australia, Antarctica, Taiwan
  const ind = db.getCountry('IN');
  assert.equal(ind.name, 'India');
  assert.equal(ind.unMember, true);
  assert.equal(ind.capital.name, 'New Delhi');
  assert.equal(ind.primaryTimezone, 'Asia/Kolkata');

  const aus = db.getCountry('AUS');
  assert.equal(aus.unMember, true);
  assert.equal(aus.topoName50m, 'Australia');
  assert.equal(aus.capital.name, 'Canberra');

  const aq = db.getCountry('AQ');
  assert.equal(aq.entityType, 'special');
  assert.equal(aq.capital, null);

  const tw = db.getCountry('TW');
  assert.equal(tw.entityType, 'special');
  assert.ok(tw.statusNote.toLowerCase().includes('disputed'));

  // Editable 30-anchor gazetteer.json MUST remain untouched
  const bundle = loadDataBundleFromDisk();
  assert.equal(bundle.gazetteerData.entries.length, 30);
});

test('Stage 5B: Full TopoJSON 110m (177/177) & 50m (240/241) linkage, search & offline purity', () => {
  const db = createAtlasCountriesDb(loadAtlasCountriesFromDisk());
  const t110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8')).objects.countries.geometries;
  const t50 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-50m.json'), 'utf8')).objects.countries.geometries;

  const miss110 = t110.filter((g) => !db.findByTopoName(g.properties.name));
  assert.equal(miss110.length, 0, `Unmatched 110m features: ${miss110.map((g) => g.properties.name).join(', ')}`);
  const miss50 = t50.filter((g) => !db.findByTopoName(g.properties.name));
  assert.deepEqual(miss50.map((g) => g.properties.name), ['Ashmore and Cartier Is.']);

  assert.equal(db.searchCountries('New Delhi')[0].id, 'IND');
  assert.equal(db.searchCountries('Tokyo')[0].id, 'JPN');
  assert.equal(db.findByTopoName('United States of America').id, 'USA');
  assert.equal(db.listCountries({ unOnly: true }).length, 193);
  assert.ok(db.listRegions().includes('Asia') && db.listRegions().includes('Europe'));

  const dbSrc = fs.readFileSync(path.join(ROOT, 'core/geo/atlas-gazetteer-db.js'), 'utf8');
  assert.equal(/https?:\/\//i.test(dbSrc), false);
  assert.equal(/\b(window|document|navigator|localStorage|indexedDB|fetch\(|node:)\b/.test(dbSrc), false);

  const attr = fs.readFileSync(path.join(ROOT, 'ATLAS_DATA_ATTRIBUTION.md'), 'utf8');
  assert.ok(attr.includes('geonames.org') && attr.includes('mledoze/countries') && attr.includes('naturalearthdata.com'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./core/geo/atlas-gazetteer-db.js'"));
  assert.ok(sw.includes('/data/atlas-countries.json'));

  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-v92-s5-'));
  try {
    execFileSync('node', [path.join(ROOT, 'tools/prepare-web.mjs'), tmpOut]);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/atlas-countries.json')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'core/geo/atlas-gazetteer-db.js')), true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
