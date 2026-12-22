import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5.2-7 pure discovery engine: tours, What-If specs & Float64 pairwise distance calculations', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const catalogIds = new Set(engine.ephemeris.listBodies().map((b) => b.id));

  const tours = engine.timeflowDiscovery.listTours();
  assert.equal(tours.length, 5, 'Should expose 5 guided observatory tours');
  for (const t of tours) {
    assert.ok(t.stops.length >= 3, `${t.id} tour has >= 3 stops`);
    for (const s of t.stops) {
      assert.ok(catalogIds.has(s.bodyId), `Tour ${t.id} stop ${s.bodyId} must exist in catalog`);
    }
  }

  const scenarios = engine.timeflowDiscovery.listWhatIfScenarios();
  assert.equal(scenarios.length, 4, 'Should expose 4 educational What-If scenarios');
  const presetIds = new Set(engine.nbody.presets.map((p) => p.id));
  for (const sc of scenarios) {
    assert.ok(presetIds.has(sc.presetId), `Scenario ${sc.id} preset ${sc.presetId} must exist`);
  }

  // Distance calculation checkpoints at J2000.0
  const split = engine.time.createSplitEpoch(2451545.0);
  const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

  const earthMoon = engine.timeflowDiscovery.measurePairwiseDistance({ idA: 'earth', idB: 'moon', snapshot: snap });
  assert.equal(engine.accuracy.isValidScienceResult(earthMoon), true);
  assert.ok(earthMoon.value.distance_km > 350000 && earthMoon.value.distance_km < 410000);
  assert.ok(earthMoon.value.oneWayLight_s > 1.15 && earthMoon.value.oneWayLight_s < 1.40);
  assert.equal(earthMoon.value.transitBenchmarks.length, 5);

  const earthJupiter = engine.timeflowDiscovery.measurePairwiseDistance({ idA: 'earth', idB: 'jupiter', snapshot: snap });
  assert.equal(engine.accuracy.isValidScienceResult(earthJupiter), true);
  assert.ok(earthJupiter.value.distance_AU > 4.0 && earthJupiter.value.helioSepDeg !== null);
  assert.ok(Math.abs(earthJupiter.value.roundTripLight_s - 2 * earthJupiter.value.oneWayLight_s) < 1e-9);

  // Zero-distance edge case & missing-body error guard
  const same = engine.timeflowDiscovery.measurePairwiseDistance({ idA: 'earth', idB: 'earth', snapshot: snap });
  assert.equal(same.value.distance_km, 0);
  assert.throws(() => engine.timeflowDiscovery.measurePairwiseDistance({ idA: 'earth', idB: 'nonexistent', snapshot: snap }));
});

test('Stage 5.2-7 UI integration: Guided Tours HUD, Distance Lab, Context Menu Measure Distance, What-If Sandbox & v5.1.7 parity', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);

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

      // Open Discovery Labs via #tf-open-tours-btn -> verify inline guide points above #tf-disc-tabs
      const toursBtn = tfEl.querySelector('#tf-open-tours-btn');
      assert.ok(toursBtn, '#tf-open-tours-btn present in quick bar');
      toursBtn.click();
      assert.equal(view.getDiscoveryState().isOpen, true);

      const dlg = document.getElementById('tf-discovery-dialog');
      assert.ok(dlg, '#tf-discovery-dialog mounted');
      assert.ok(dlg.querySelector('.tf-info-controls .guide-points'), 'Discovery dialog includes inline guide-points');

      // Launch "Spacecraft Frontier" tour -> closes dialog & mounts floating HUD over canvas stage
      dlg.querySelector('[data-tfstart-tour="spacecraft-frontier"]').click();
      assert.equal(view.getDiscoveryState().isOpen, false);
      assert.equal(view.getDiscoveryState().activeTourId, 'spacecraft-frontier');
      assert.equal(view.getCameraState().focusId, 'iss');

      const hud = tfEl.querySelector('#tf-tour-hud');
      assert.ok(hud && hud.style.display === 'flex', '#tf-tour-hud visible on stage');
      hud.querySelector('#tf-tour-next').click();
      assert.equal(view.getDiscoveryState().tourStopIdx, 1);
      assert.equal(view.getCameraState().focusId, 'hubble', 'Tour Next focuses stop #2 Hubble');

      // Tour HUD Info button opens 7-section Info Centre directly for active stop
      hud.querySelector('#tf-tour-info').click();
      assert.equal(view.getInfoDialogState().isOpen, true);
      assert.equal(view.getInfoDialogState().activeBodyId, 'hubble');
      view.closeObjectInfo();

      // Exit tour hides HUD
      hud.querySelector('#tf-tour-exit').click();
      assert.equal(view.getDiscoveryState().activeTourId, null);
      assert.equal(hud.style.display, 'none');

      // Open Distance & Light-Time tab from Context Menu -> Measure Distance
      view.openObjectMenu({
        bodyId: 'jupiter',
        candidates: [{ id: 'jupiter', name: 'Jupiter' }],
        x: 150,
        y: 160,
        stageWidth: 360,
        stageHeight: 480,
        expandMore: true,
      });
      tfEl.querySelector('#tf-context-menu [data-tfctx-action="measure-distance"]').click();
      assert.equal(view.getDiscoveryState().isOpen, true);
      assert.equal(view.getDiscoveryState().activeTab, 'distance');
      dlg.querySelector('#tf-dist-swap-btn').click();
      assert.equal(view.getDiscoveryState().distIdB, 'jupiter');

      // Send distance to Transit via Discovery Calculator bridge
      dlg.querySelector('#tf-dist-transit-btn').click();
      assert.equal(view.getDiscoveryState().isOpen, false);
      assert.equal(engine.bus.getSnapshot().activeWorkspace, 'transit');

      // Launch Educational What-If Scenario ("sun-2x-mass") -> enters Sandbox mode, then Restore Real Ephemeris
      view.openDiscoveryLabs({ tab: 'whatif' });
      dlg.querySelector('[data-tfwhatif="sun-2x-mass"]').click();
      assert.equal(view.getSimMode(), 'sandbox', 'What-If enters Sandbox mode');
      assert.equal(view.getNBodyState().isHypothetical, true, 'Sandbox marked strictly HYPOTHETICAL');

      view.openDiscoveryLabs({ tab: 'whatif' });
      dlg.querySelector('#tf-whatif-restore-btn').click();
      assert.equal(view.getSimMode(), 'ephemeris', 'Restore Real button returns cleanly to Ephemeris');

      // Assert v5.1.7 + sw.js precache parity
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      assert.ok(maj * 10000 + min * 100 + pat >= 50107, `Expected >= 5.1.7, got ${pkg.version}`);
      const swTxt = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
      assert.ok(swTxt.includes('./core/physics/timeflow-discovery.js'));
      assert.ok(swTxt.includes('./ui/timeflow-discovery-dialog.js'));
      assert.ok(swTxt.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'index.html'), 'utf8').includes(`v${pkg.version}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
