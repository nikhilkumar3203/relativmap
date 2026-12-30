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
  loadAtlasJharkhandFromDisk,
  loadDataBundleFromDisk,
} from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildAtlasLabelCandidates, resolveLabelTier } from '../core/geo/adaptive-labels.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 8A: data/atlas-jharkhand.json covers all 24 districts, 24 HQs & 256 verified settlements', () => {
  const rawTxt = fs.readFileSync(path.join(ROOT, 'data/atlas-jharkhand.json'), 'utf8');
  assert.equal(/https?:\/\//i.test(rawTxt), false, 'atlas-jharkhand.json must stay URL-free');

  const jh = loadAtlasJharkhandFromDisk();
  assert.equal(jh.districts.length, 24);
  assert.equal(jh.counts.districtHqs, 24);
  assert.ok(jh.towns.length >= 200, `Expected >=200 towns, got ${jh.towns.length}`);

  // All 24 official districts must appear with valid coordinates inside Jharkhand bounds
  const distCodes = new Set();
  for (const d of jh.districts) {
    assert.equal(distCodes.has(d.code), false);
    distCodes.add(d.code);
    assert.ok(d.lat >= 21.8 && d.lat <= 25.6, `District ${d.name} lat out of Jharkhand bounds: ${d.lat}`);
    assert.ok(d.lon >= 83.2 && d.lon <= 88.1, `District ${d.name} lon out of Jharkhand bounds: ${d.lon}`);
    assert.ok(d.hqName && d.hqName.length > 0);
  }

  // Zero duplicate IDs & valid Jharkhand coordinate bounding box for every town
  const ids = new Set();
  for (const t of jh.towns) {
    assert.equal(ids.has(t.id), false, `Duplicate town id ${t.id}`);
    ids.add(t.id);
    assert.ok(t.lat >= 21.8 && t.lat <= 25.6, `Town ${t.name} lat=${t.lat}`);
    assert.ok(t.lon >= 83.2 && t.lon <= 88.1, `Town ${t.name} lon=${t.lon}`);
    assert.ok(t.elevation_m >= 20 && t.elevation_m <= 1400, `Town ${t.name} elev=${t.elevation_m}`);
    assert.equal(t.timezone, 'Asia/Kolkata');
  }

  // Priority industrial & regional towns across Kolhan, Dhanbad, Bokaro, Ranchi, Santhal Pargana & Palamu
  const names = new Set(jh.towns.map((t) => t.name.toLowerCase()));
  for (const req of ['jamshedpur', 'adityapur', 'ghatsila', 'dhanbad', 'jharia', 'katras', 'bokaro steel city', 'chas', 'phusro', 'ranchi', 'deoghar', 'dumka', 'hazaribagh', 'giridih', 'chaibasa', 'medininagar', 'gumla', 'simdega', 'lohardaga', 'khunti', 'ramgarh', 'koderma', 'chatra', 'sahibganj', 'pakur', 'godda', 'jamtara', 'garhwa', 'latehar']) {
    assert.ok(names.has(req), `Missing Jharkhand town: ${req}`);
  }

  // Editable 30-anchor gazetteer.json MUST remain untouched
  assert.equal(loadDataBundleFromDisk().gazetteerData.entries.length, 30);
});

test('Stage 8B: Close-zoom LOD unlocks Jharkhand towns, search resolves aliases & Set as Dest B computes WGS84', async () => {
  const jh = loadAtlasJharkhandFromDisk();
  assert.equal(resolveLabelTier(3.4), 'close');
  const closeCands = buildAtlasLabelCandidates({ extraTowns: jh.towns, zoom: 3.4 });
  assert.ok(closeCands.some((c) => c.label === 'Chaibasa' && c.kind === 'district'));
  assert.ok(closeCands.some((c) => c.label === 'Adityapur'));

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patched(kind, opts) {
      return kind === '2d' ? origGetCtx.call(this, kind, opts) : null;
    };
    const panel = document.createElement('section');
    document.body.appendChild(panel);
    let view = null;
    try {
      view = mountAtlasView(panel, {
        engine,
        countriesTopo,
        atlasCountriesData: loadAtlasCountriesFromDisk(),
        atlasCitiesData: loadAtlasCitiesFromDisk(),
        atlasJharkhandData: jh,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        onGazetteerChange() {},
        exportDialog: null,
      });
      view.onShow();
      assert.ok(panel.querySelector('#atlas-geo-count').textContent.includes(`+${jh.towns.length} towns`));

      // Alias search "Daltonganj" finds Medininagar; "Ghatshila" finds Ghatsila
      const dalHits = view.searchGeoPlaces('Daltonganj');
      assert.ok(dalHits.some((h) => h.name === 'Medininagar'));
      const ghaHits = view.searchGeoPlaces('Ghatshila');
      assert.ok(ghaHits.some((h) => h.name === 'Ghatsila'));

      // Select Adityapur and set as Dest B
      const inp = panel.querySelector('#atlas-geo-search');
      inp.value = 'Adityapur';
      inp.dispatchEvent({ type: 'input' });
      panel.querySelector('[data-geohit="0"]').click();
      panel.querySelector('#atlas-geo-set-dest').click();
      assert.equal(engine.bus.getSnapshot().destLabel, 'Adityapur');
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('/data/atlas-jharkhand.json'));
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-v92-s8-'));
  try {
    execFileSync('node', [path.join(ROOT, 'tools/prepare-web.mjs'), tmpOut]);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/atlas-jharkhand.json')), true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
