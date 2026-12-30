import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadAtlasCitiesFromDisk,
  loadAtlasCountriesFromDisk,
  loadDataBundleFromDisk,
} from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createAtlasCitiesDb, createAtlasCountriesDb } from '../core/geo/atlas-gazetteer-db.js';
import {
  LABEL_LOD_TIERS,
  buildAtlasLabelCandidates,
  resolveLabelTier,
  selectAdaptiveLabels,
} from '../core/geo/adaptive-labels.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function boxesIntersect(a, b) {
  return !(a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1);
}

test('Stage 7A: Pure 3-tier Zoom-LOD label engine guarantees zero pairwise overlap & preserves forced search highlight', () => {
  assert.equal(resolveLabelTier(1.0), LABEL_LOD_TIERS.FAR);
  assert.equal(resolveLabelTier(1.64), LABEL_LOD_TIERS.FAR);
  assert.equal(resolveLabelTier(1.65), LABEL_LOD_TIERS.MEDIUM);
  assert.equal(resolveLabelTier(2.94), LABEL_LOD_TIERS.MEDIUM);
  assert.equal(resolveLabelTier(2.95), LABEL_LOD_TIERS.CLOSE);
  assert.equal(resolveLabelTier(4.5), LABEL_LOD_TIERS.CLOSE);

  const countriesDb = createAtlasCountriesDb(loadAtlasCountriesFromDisk());
  const citiesDb = createAtlasCitiesDb(loadAtlasCitiesFromDisk());
  const extraTowns = [
    { id: 'jh-test-1', name: 'Chaibasa', lat: 22.55, lon: 85.81, isDistrictHq: true, population: 69565 },
  ];

  // Far tier excludes city & extraTown labels
  const farCands = buildAtlasLabelCandidates({ countriesDb, citiesDb, extraTowns, zoom: 1.0 });
  assert.ok(farCands.some((c) => c.kind === 'country'));
  assert.equal(farCands.some((c) => c.kind === 'city'), false);
  assert.equal(farCands.some((c) => c.kind === 'district'), false);

  // Medium tier unlocks capitals & Tier-1 cities (excludes extraTowns)
  const medCands = buildAtlasLabelCandidates({ countriesDb, citiesDb, extraTowns, zoom: 2.2 });
  assert.ok(medCands.some((c) => c.kind === 'capital'));
  assert.ok(medCands.some((c) => c.kind === 'city'));
  assert.equal(medCands.some((c) => c.kind === 'district'), false);

  // Close tier unlocks extra regional/district towns
  const closeCands = buildAtlasLabelCandidates({
    countriesDb,
    citiesDb,
    extraTowns,
    zoom: 3.5,
    searchHighlight: { id: 'hl-jsr', name: 'Jamshedpur', lat: 22.8, lon: 86.18 },
  });
  assert.ok(closeCands.some((c) => c.kind === 'district'));
  assert.ok(closeCands.some((c) => c.kind === 'highlight'));

  // Place dense clustered points onto a compact 360x240 phone viewport -> zero pairwise overlap
  const dense = closeCands.slice(0, 120).map((c, idx) => ({
    ...c,
    x: 40 + ((idx * 37) % 260),
    y: 50 + ((idx * 23) % 140),
  }));
  const hud = [
    { x0: 0, y0: 0, x1: 360, y1: 48 },
    { x0: 200, y0: 184, x1: 360, y1: 240 },
  ];
  const res = selectAdaptiveLabels({ projectedCandidates: dense, width: 360, height: 240, hudReservedBoxes: hud, zoom: 3.5 });
  assert.equal(res.tier, LABEL_LOD_TIERS.CLOSE);
  assert.ok(res.placed.some((p) => p.kind === 'highlight'), 'Forced search highlight survives dense crowding');
  assert.ok(res.hiddenCount > 0, 'Colliding labels must be decluttered cleanly');

  const nonForced = res.placed.filter((p) => !p.force);
  for (let i = 0; i < nonForced.length; i += 1) {
    for (let j = i + 1; j < nonForced.length; j += 1) {
      assert.equal(boxesIntersect(nonForced[i].box, nonForced[j].box), false, `Overlap between ${nonForced[i].label} and ${nonForced[j].label}`);
    }
    for (const hb of hud) {
      assert.equal(boxesIntersect(nonForced[i].box, hb), false, `Label ${nonForced[i].label} collided with HUD zone`);
    }
  }
});

test('Stage 7B: Mounted Atlas view integrates country/city search, neutral statusNote, label toggle & Set as Dest B', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const countriesTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
    const atlasCountriesData = loadAtlasCountriesFromDisk();
    const atlasCitiesData = loadAtlasCitiesFromDisk();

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
        atlasCountriesData,
        atlasCitiesData,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        onGazetteerChange() {},
        exportDialog: null,
      });
      view.onShow();

      // Sticky viewport dock stays completely free of .guide-points (stage91 invariant)
      assert.equal(panel.querySelectorAll('#atlas-vp-wrap .guide-points').length, 0);
      assert.ok(panel.querySelector('#atlas-geo-search-card .guide-points'), 'Search card includes inline guide points');
      assert.ok(panel.querySelector('#atlas-geo-count').textContent.includes('253 ctr'));
      assert.ok(panel.querySelector('#atlas-geo-count').textContent.includes('950 cities'));

      // Search disputed entity "Taiwan" -> neutral statusNote displayed
      const inp = panel.querySelector('#atlas-geo-search');
      inp.value = 'Taiwan';
      inp.dispatchEvent({ type: 'input' });
      const twBtn = panel.querySelector('[data-geohit="0"]');
      assert.ok(twBtn && twBtn.textContent.includes('Taiwan'));
      twBtn.click();
      assert.ok(panel.querySelector('#atlas-geo-detail').textContent.toLowerCase().includes('disputed'));
      assert.equal(view.getAdaptiveLabelState().searchHighlight.name, 'Taiwan');

      // Search "Tokyo" -> Set as Dest B updates Experiment Bus & WGS84 calculations
      inp.value = 'Tokyo';
      inp.dispatchEvent({ type: 'input' });
      const hits = panel.querySelectorAll('[data-geohit]');
      const tokyoBtn = hits.find((el) => el.textContent.includes('Tokyo') && el.textContent.includes('JP'));
      assert.ok(tokyoBtn);
      tokyoBtn.click();
      panel.querySelector('#atlas-geo-set-dest').click();
      assert.ok(engine.bus.getSnapshot().destLabel.includes('Tokyo'));

      // Toggle Adaptive Labels OFF/ON
      const tog = panel.querySelector('#atlas-labels-tog');
      assert.equal(view.getAdaptiveLabelState().showAdaptiveLabels, true);
      tog.click();
      assert.equal(view.getAdaptiveLabelState().showAdaptiveLabels, false);
      assert.equal(tog.getAttribute('aria-pressed'), 'false');
      tog.click();
      assert.equal(view.getAdaptiveLabelState().showAdaptiveLabels, true);

      // Clear resets search highlight
      panel.querySelector('#atlas-geo-clear').click();
      assert.equal(view.getAdaptiveLabelState().searchHighlight, null);
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});

test('Stage 7C: Offline purity & sw.js precache parity', () => {
  for (const rel of ['core/geo/adaptive-labels.js', 'render/atlas-webgl.js', 'render/globe-canvas.js', 'ui/atlas-view.js']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/https?:\/\//i.test(txt), false, `Found external URL in ${rel}`);
  }
  const coreSrc = fs.readFileSync(path.join(ROOT, 'core/geo/adaptive-labels.js'), 'utf8');
  assert.equal(/\b(window|document|navigator|localStorage|indexedDB|fetch\(|node:)\b/.test(coreSrc), false);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./core/geo/adaptive-labels.js'"));
});
