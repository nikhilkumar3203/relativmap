import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { serializeWorkspaceBackup, parseWorkspaceBackup } from '../core/workspace-backup.js';
import { createTimeflowRenderer } from '../render/timeflow-canvas.js';
import { filterCatalogBodies, buildHierarchySummary, EXPLORER_FILTERS } from '../ui/timeflow-explorer.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeCountingCanvas(width = 360, height = 500) {
  let arcs = 0;
  let moves = 0;
  const grad = () => ({ addColorStop() {} });
  const ctx = {
    canvas: null,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    globalAlpha: 1,
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    setTransform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() { moves += 1; },
    lineTo() {},
    arc() { arcs += 1; },
    ellipse() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText: (txt) => ({ width: String(txt ?? '').length * 6.4 }),
    fillText() {},
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
  const canvas = {
    width,
    height,
    style: {},
    parentElement: {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height, right: width, bottom: height }),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height, right: width, bottom: height }),
    getContext: () => ctx,
    setPointerCapture() {},
    addEventListener() {},
    removeEventListener() {},
  };
  ctx.canvas = canvas;
  return { canvas, stats: () => ({ arcs, moves }) };
}

test('Stage 5.2-6 pure explorer & backup: search, favourites filter, hierarchy tree & workspace backup parity', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const catalog = engine.ephemeris.listBodies();

  assert.equal(EXPLORER_FILTERS.length, 8, 'Includes All, Favourites, and 6 object categories');

  // Search by parent planet name returns Saturn AND Titan + Enceladus
  const saturnCluster = filterCatalogBodies(catalog, { query: 'saturn' });
  assert.ok(saturnCluster.some((b) => b.id === 'saturn'));
  assert.ok(saturnCluster.some((b) => b.id === 'titan'));
  assert.ok(saturnCluster.some((b) => b.id === 'enceladus'));

  // Search using curated profile mission text finds 67P when searching Rosetta
  const rosettaHits = filterCatalogBodies(catalog, {
    query: 'rosetta',
    getSearchBlob: (id) => {
      const p = engine.timeflowProfiles.buildObjectProfile(id).value;
      return `${p.overview.classification} ${p.discoveryExploration.explorationMissions.join(' ')}`;
    },
  });
  assert.equal(rosettaHits.length, 1);
  assert.equal(rosettaHits[0].id, 'comet-67p');

  // Favourites filter returns strictly starred entries
  const favHits = filterCatalogBodies(catalog, {
    filter: 'fav',
    favouriteIds: new Set(['halley', 'iss']),
  });
  assert.deepEqual(favHits.map((b) => b.id), ['halley', 'iss']);

  // Hierarchy helper maps Jupiter -> 4 Galilean moons + Juno orbiter, and Europa -> Host Jupiter + 4 siblings
  const jupHier = buildHierarchySummary('jupiter', catalog);
  assert.equal(jupHier.parentMeta.id, 'sun');
  assert.deepEqual(jupHier.childBodies.map((c) => c.id), ['io', 'europa', 'ganymede', 'callisto', 'juno']);

  const euHier = buildHierarchySummary('europa', catalog);
  assert.equal(euHier.parentMeta.id, 'jupiter');
  assert.deepEqual(euHier.siblingBodies.map((s) => s.id), ['io', 'ganymede', 'callisto', 'juno']);

  // Backup round-trip preserves timeflowFavourites AND accepts legacy backups without field
  const rawBackup = serializeWorkspaceBackup({
    appVersion: '5.1.6',
    homeCityId: 'in-jamshedpur',
    gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
    timeflowFavourites: ['saturn', 'titan', 'jwst'],
  });
  const parsed = parseWorkspaceBackup(rawBackup);
  assert.deepEqual(parsed.timeflowFavourites, ['saturn', 'titan', 'jwst']);

  const legacyParsed = parseWorkspaceBackup(
    JSON.stringify({ schemaVersion: '1.0.0', gazetteer: { customEntries: [], overrides: {} } }),
  );
  assert.deepEqual(legacyParsed.timeflowFavourites, []);
});

test('Stage 5.2-6 canvas sub-pixel reticle, favourites filter & UI explorer integration (v5.1.6 parity)', async () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const { canvas, stats } = makeCountingCanvas(360, 500);
  const renderer = createTimeflowRenderer(canvas, engine);
  try {
    const split = engine.time.createSplitEpoch(2451545.0);
    const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;
    renderer.resize();
    renderer.camera.applyPreset('solar-overview');
    renderer.setOptions({ select: 'earth', filter: 'fav', favourites: ['halley', 'saturn'] });
    renderer.setSnapshot(snap);
    const visIds = renderer.getProjectedBodies().map((p) => p.body.id);
    assert.ok(visIds.includes('saturn') && visIds.includes('halley'), 'Favourites filter renders starred bodies');
    assert.ok(!visIds.includes('venus'), 'Non-starred non-selected planets hidden under fav filter');
    assert.ok(stats().moves > 0 && stats().arcs > 0, 'Sub-pixel reticle/star arcs rendered');
  } finally {
    renderer.destroy();
  }

  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();

      // Inline guide points exist directly above #tf-search-row
      const searchRow = tfEl.querySelector('#tf-search-row');
      assert.ok(searchRow, '#tf-search-row exists');
      const sibs = searchRow.parentElement.children;
      const sIdx = sibs.indexOf(searchRow);
      assert.ok(sIdx > 0 && sibs[sIdx - 1].classList.contains('guide-points'), 'Guide points directly precede #tf-search-row');

      // Typing "rosetta" finds 67P and shows quick-pick chip; tapping focuses comet-67p cleanly
      const searchInput = tfEl.querySelector('#tf-search-input');
      searchInput.value = 'rosetta';
      searchInput.dispatchEvent({ type: 'input' });
      assert.equal(tfEl.querySelector('#tf-count-lbl').textContent, '1');
      const chip67p = tfEl.querySelector('[data-tfexplorepick="comet-67p"]');
      assert.ok(chip67p, 'Search result pill for 67P rendered');
      chip67p.click();
      assert.equal(view.getCameraState().focusId, 'comet-67p', 'Tapping search chip focuses object in 3D');

      // Clear search -> restore 49 objects & test Favourite button + fav filter
      tfEl.querySelector('#tf-search-clear').click();
      assert.equal(tfEl.querySelector('#tf-count-lbl').textContent, '49');
      tfEl.querySelector('#tf-fav-cur-btn').click();
      assert.ok(view.getFavourites().includes('comet-67p'));
      assert.ok(tfEl.querySelector('[data-tffilter="fav"]').textContent.includes('(1)'));

      // Relationship Hierarchy Strip: select Jupiter -> jump to Europa -> jump back to Jupiter
      const bodySel = tfEl.querySelector('#tf-body-select');
      bodySel.value = 'jupiter';
      bodySel.dispatchEvent({ type: 'change' });
      tfEl.querySelector('#tf-hierarchy-bar [data-tfhier-jump="europa"]').click();
      assert.equal(bodySel.value, 'europa', 'Hierarchy strip switches to moon Europa');
      tfEl.querySelector('#tf-hierarchy-bar [data-tfhier-jump="jupiter"]').click();
      assert.equal(bodySel.value, 'jupiter', 'Hierarchy strip jumps back up to parent Jupiter');

      // Assert v5.1.6 + sw.js parity
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      assert.ok(maj * 10000 + min * 100 + pat >= 50106, `Expected >= 5.1.6, got ${pkg.version}`);
      const swTxt = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
      assert.ok(swTxt.includes('./ui/timeflow-explorer.js'));
      assert.ok(swTxt.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'index.html'), 'utf8').includes(`v${pkg.version}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
