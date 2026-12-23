import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  TRANSIT_SUBTABS,
  buildTransitIntentFromCosmos,
  buildTransitIntentFromObservatory,
  buildTransitIntentFromTimeflow,
  buildTransitIntentFromVelocity,
  normalizeTransitHandoff,
  transitIntentsEqual,
  validateTransitIntent,
} from '../core/transit-handoff.js';
import { createMinkowskiRenderer } from '../render/minkowski-canvas.js';
import { createSolarRenderer } from '../render/solar-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { buildTransitPingCardSpec, buildTransitTwinCardSpec, buildTransitVoyageCardSpec } from '../ui/transit-export.js';
import { mountTransitView } from '../ui/transit-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 500, h = 300) {
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    setTransform() {},
    clearRect() {},
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    fillText() {},
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
    getContext: () => ctx,
  };
}

test('transit-handoff validates keys, ranges, equality, and all 4 builders cleanly', () => {
  assert.equal(TRANSIT_SUBTABS.length, 4);
  const vel = buildTransitIntentFromVelocity({ eta: Math.atanh(0.6), beta: 0.6, seq: 1 });
  validateTransitIntent(vel);
  assert.equal(vel.targetSub, 'twin');
  assert.ok(transitIntentsEqual(vel, { ...vel }));
  assert.equal(transitIntentsEqual(vel, { ...vel, seq: 2 }), false);

  const obs = buildTransitIntentFromObservatory({ destLabel: 'Proxima', distance_m: 4e16, seq: 2 });
  assert.equal(obs.targetSub, 'voyages');
  const tfMars = buildTransitIntentFromTimeflow({ marsPhaseDeg: 176.5, distance_m: 3e11, destLabel: 'Mars', seq: 3 });
  assert.equal(tfMars.targetSub, 'ping');
  assert.equal(tfMars.destLabel, null);
  const tfXfer = buildTransitIntentFromTimeflow({ destLabel: 'Earth ↔ Mars', distance_m: 2e11, seq: 4 });
  assert.equal(tfXfer.targetSub, 'voyages');
  const cos = buildTransitIntentFromCosmos({ z: 1.0, dEventHorizon_Gly: 16.69, seq: 5 });
  assert.equal(normalizeTransitHandoff(cos).sourceWorkspace, 'cosmos');

  assert.throws(() => validateTransitIntent({ seq: 1, sourceWorkspace: 'velocity', targetSub: 'twin', extra: 1 }));
  assert.throws(() => validateTransitIntent({ seq: 1, sourceWorkspace: 'velocity', targetSub: 'twin', distance_m: -5 }));
  assert.throws(() => validateTransitIntent({ seq: 1, sourceWorkspace: 'timeflow', targetSub: 'ping', marsPhaseDeg: 220 }));
});

test('minkowski-canvas & solar-canvas run in bare Node (DPR guard) and expose destroy()', () => {
  const m = createMinkowskiRenderer(makeStubCanvas());
  m.resize();
  m.setState({ oneWayLy: 4, beta: 0.8, progress: 0.5 });
  m.destroy();

  const s = createSolarRenderer(makeStubCanvas());
  s.resize();
  s.setState({ mode: 'mars', phaseDeg: 179, blackout: false });
  s.triggerPing(100);
  s.stopPing();
  s.destroy();
});

test('transit-export builds valid 1080x1920 card specs across Voyages, Twin, and Ping modes', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const dest = engine.cosmicBodies.destinations[6];
  const br = engine.journeys.brachistochroneJourney(dest.distance_m, engine.constants.g0.value);
  const eq = engine.journeys.energyEquivalency(br.value.peakKineticEnergyPerKg_J);
  const light = engine.journeys.lightTravelTime(dest.distance_m);
  const vSpec = buildTransitVoyageCardSpec({
    voyage: {
      mode: 'brach',
      dest,
      primaryRes: br,
      coordTime_s: br.value.coordTime_s,
      properTime_s: br.value.properTime_s,
      peakRapidity: br.value.peakRapidity,
      eq,
      light,
    },
    accelG: 1.0,
    engine,
  });
  assert.equal(vSpec.rows.length, 4);
  assert.ok(vSpec.filename.endsWith('.png'));

  const tSpec = buildTransitTwinCardSpec({ twinDistLy: 4, beta: 0.8, earthYr: 10, shipYr: 6, jumpYr: 6.4, gamma: 1.6667 });
  assert.equal(tSpec.rows.length, 4);

  for (const pingMode of ['moon', 'mars', 'ladder']) {
    const pSpec = buildTransitPingCardSpec({ pingMode, marsPhaseDeg: 178, target: dest, engine });
    assert.equal(pSpec.rows.length, 4);
  }
});

test('Transit Stage B UI: transitIntent banner, Mars single-switch fix, full Saved restore, outbound links & destroy()', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const runsStore = await createRunsStore();

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const inspector = createInspectorController(
      document.createElement('dialog'),
      document.createElement('h2'),
      document.createElement('div'),
      document.createElement('button'),
      engine.accuracy,
    );
    const el = document.createElement('section');
    document.body.appendChild(el);
    const handle = mountTransitView(el, { engine, inspector, toast, runsStore, exportDialog: null });

    // 1. Raw Mars Shapiro + destLabel routes directly to ping without creating spurious obs-bridge option
    engine.bus.publish({
      tfMarsPhaseDeg: 176.2,
      destLabel: 'Mars Shapiro (176.2° ellip.)',
      distance_m: 3.4e11,
      activeWorkspace: 'transit',
    });
    assert.equal(el.querySelector('#t-panel-ping').style.display, 'flex');
    assert.equal(el.querySelector('#tv-dest').querySelector('option[value="obs-bridge"]'), null);

    // 2. Typed transitIntent banner & dismiss
    engine.bus.publish({
      transitIntent: buildTransitIntentFromObservatory({
        destLabel: 'Sirius A (Observatory)',
        distance_m: 2.64 * engine.constants.pc.value,
        seq: 99,
      }),
    });
    assert.equal(el.querySelector('#t-panel-voyages').style.display, 'flex');
    assert.equal(el.querySelector('#tv-handoff-banner').style.display, 'flex');
    assert.equal(el.querySelector('#tv-dest').value, 'obs-bridge');
    el.querySelector('#tv-banner-dismiss').click();
    assert.equal(el.querySelector('#tv-handoff-banner').style.display, 'none');

    // 3. Full Saved Runs restore (mode, maxCruiseBeta, driveId, customBridgeDest)
    el.querySelector('#tv-trip-mode').value = 'three-phase';
    el.querySelector('#tv-trip-mode').dispatchEvent({ type: 'change' });
    el.querySelector('#tv-vmax').value = '750';
    el.querySelector('#tv-vmax').dispatchEvent({ type: 'input' });
    el.querySelector('#tv-drive').value = 'fusion';
    el.querySelector('#tv-drive').dispatchEvent({ type: 'change' });
    el.querySelector('#tv-save-btn').click();
    await new Promise((r) => setTimeout(r, 20));

    // Mutate state away before loading
    el.querySelector('#tv-dest').value = 'moon';
    el.querySelector('#tv-dest').dispatchEvent({ type: 'change' });
    el.querySelector('#tv-trip-mode').value = 'brach';
    el.querySelector('#tv-trip-mode').dispatchEvent({ type: 'change' });
    el.querySelector('#tv-drive').value = 'photon';
    el.querySelector('#tv-drive').dispatchEvent({ type: 'change' });

    el.querySelector('[data-tsub="saved"]').click();
    await new Promise((r) => setTimeout(r, 20));
    el.querySelector('[data-load]').click();
    assert.equal(el.querySelector('#tv-dest').value, 'obs-bridge');
    assert.equal(el.querySelector('#tv-trip-mode').value, 'three-phase');
    assert.equal(el.querySelector('#tv-vmax').value, '750');
    assert.equal(el.querySelector('#tv-drive').value, 'fusion');

    // 4. Outbound Velocity & Observatory links
    el.querySelector('#tv-dest').value = 'proxima-centauri';
    el.querySelector('#tv-dest').dispatchEvent({ type: 'change' });
    assert.equal(el.querySelector('#tv-obs-btn').style.display, 'inline-flex');
    el.querySelector('#tv-obs-btn').click();
    assert.equal(engine.bus.getSnapshot().activeWorkspace, 'observatory');
    assert.equal(engine.bus.getSnapshot().observatoryIntent?.sourceWorkspace, 'transit');

    el.querySelector('#tv-velocity-btn').click();
    assert.equal(engine.bus.getSnapshot().activeWorkspace, 'velocity');
    assert.equal(engine.bus.getSnapshot().velocityIntent?.sourceWorkspace, 'transit');

    // 5. Clean teardown stops bus listener
    handle.onHide();
    handle.destroy();
    engine.bus.publish({ activeWorkspace: 'transit', rapidity: 1.5 });
  });
});
