import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createRunsStore } from '../ui/storage-idb.js';

const engine = createRelativEngine(loadDataBundleFromDisk());

test('Twin paradox turnaround simultaneity jump satisfies 2*beta*D identity', () => {
  const D = 4; // ly
  const b = 0.8;
  const res = engine.journeys.twinParadoxRoundTrip(D * engine.constants.ly.value, b).value;
  const earthYr = engine.units.sToYears(res.earthTime_s);
  const tTurn = D / b;
  const tOut = tTurn - b * D;
  const tIn = tTurn + b * D;
  const jump = tIn - tOut;
  assert.ok(Math.abs(jump - 2 * b * D) < 1e-12);
  assert.ok(Math.abs(tOut + jump + tOut - earthYr) < 1e-12);
});

test('Mars superior conjunction Shapiro delay matches ~215 us round-trip at 179 deg', () => {
  const AU = engine.constants.AU.value;
  const rSun = engine.constants.R_sun.value;
  const rE = AU;
  const rM = 1.524 * AU;
  const phi = (179 * Math.PI) / 180;
  const dx = rM * Math.cos(phi) - rE;
  const dy = rM * Math.sin(phi);
  const dist = Math.hypot(dx, dy);
  const b = Math.abs(rE * (rM * Math.sin(phi))) / dist;
  assert.ok(Math.abs(b / rSun - 2.27) < 0.05);
  const rtUs = engine.gr.shapiroDelay(rE, rM, b).value.roundTrip_s * 1e6;
  assert.ok(Math.abs(rtUs - 215.0) < 2.0, `Expected ~215 us, got ${rtUs}`);
});

test('Saved runs store falls back cleanly in Node (no IndexedDB) with full CRUD & JSON round-trip', async () => {
  const store = await createRunsStore();
  assert.equal(store.backend, 'memory');
  const saved = await store.save({
    title: '1g → Proxima',
    kind: 'voyage',
    tier: 'HYPOTHETICAL',
    summary: 'Earth=5.87 yr, Ship=3.54 yr',
    metrics: { accelG: 1 },
  });
  let rows = await store.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '1g → Proxima');

  const json = await store.exportAllJson();
  await store.remove(saved.id);
  assert.equal((await store.list()).length, 0);
  const importedCount = await store.importAllJson(json);
  assert.equal(importedCount, 1);
  assert.equal((await store.list()).length, 1);
});
