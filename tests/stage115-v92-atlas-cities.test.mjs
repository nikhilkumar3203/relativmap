import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  loadAtlasCitiesFromDisk,
  loadAtlasCountriesFromDisk,
  loadDataBundleFromDisk,
} from '../core/data-node.js';
import { createAtlasCitiesDb, createAtlasCountriesDb } from '../core/geo/atlas-gazetteer-db.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 6A: data/atlas-cities.json validates 950 GeoNames cities, zero duplicates, valid bounds & editable gazetteer parity', () => {
  const rawTxt = fs.readFileSync(path.join(ROOT, 'data/atlas-cities.json'), 'utf8');
  assert.equal(/https?:\/\//i.test(rawTxt), false, 'atlas-cities.json must stay URL-free');

  const countriesDb = createAtlasCountriesDb(loadAtlasCountriesFromDisk());
  const citiesDb = createAtlasCitiesDb(loadAtlasCitiesFromDisk());
  const c = citiesDb.getCounts();

  assert.equal(c.total, 950);
  assert.ok(c.capitals >= 235, `Expected >=235 capitals, got ${c.capitals}`);
  assert.ok(c.countriesCovered >= 235);
  assert.equal(c.byTier[1] + c.byTier[2] + c.byTier[3], 950);

  const ids = new Set();
  for (const city of citiesDb.listCities()) {
    assert.equal(ids.has(city.id), false, `Duplicate city id ${city.id}`);
    ids.add(city.id);
    assert.ok(countriesDb.getCountry(city.countryIsoA2), `Unknown country ${city.countryIsoA2} on ${city.name}`);
    assert.ok(city.lat >= -90 && city.lat <= 90, `Bad lat on ${city.name}`);
    assert.ok(city.lon >= -180 && city.lon <= 180, `Bad lon on ${city.name}`);
    assert.ok(city.population > 0, `Bad pop on ${city.name}`);
    assert.ok([1, 2, 3].includes(city.tier), `Bad tier on ${city.name}`);
    if (city.elevation_m !== null) {
      assert.ok(city.elevation_m >= -500 && city.elevation_m <= 9000, `Bad elev on ${city.name}`);
    }
    assert.ok(city.timezone && city.timezone.includes('/'), `Bad tz on ${city.name}`);
  }

  // Editable 30-anchor gazetteer.json MUST remain untouched
  assert.equal(loadDataBundleFromDisk().gazetteerData.entries.length, 30);
});

test('Stage 6B: Global city search, country grouping, nearest-city lookup & offline bundling', () => {
  const citiesDb = createAtlasCitiesDb(loadAtlasCitiesFromDisk());

  assert.equal(citiesDb.searchCities('Jamshedpur')[0].name, 'Jamshedpur');
  assert.equal(citiesDb.searchCities('Ranchi')[0].name, 'Ranchi');
  assert.equal(citiesDb.searchCities('Tokyo')[0].countryIsoA2, 'JP');
  assert.equal(citiesDb.searchCities('London')[0].countryIsoA2, 'GB');
  assert.equal(citiesDb.searchCities('New Delhi')[0].isCapital, true);

  assert.ok(citiesDb.listByCountry('IN').length >= 15);
  assert.ok(citiesDb.listCities({ maxTier: 1 }).length >= 150 && citiesDb.listCities({ maxTier: 1 }).length <= 200);
  assert.ok(citiesDb.listCities({ capitalsOnly: true }).length >= 235);

  const nearJsr = citiesDb.getNearestCity(22.80, 86.20);
  assert.equal(nearJsr.city.name, 'Jamshedpur');
  assert.ok(nearJsr.distance_km < 5);

  const dbSrc = fs.readFileSync(path.join(ROOT, 'core/geo/atlas-gazetteer-db.js'), 'utf8');
  assert.equal(/https?:\/\//i.test(dbSrc), false);
  assert.equal(/\b(window|document|navigator|localStorage|indexedDB|fetch\(|node:)\b/.test(dbSrc), false);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('/data/atlas-cities.json'));

  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-v92-s6-'));
  try {
    execFileSync('node', [path.join(ROOT, 'tools/prepare-web.mjs'), tmpOut]);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/atlas-cities.json')), true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
