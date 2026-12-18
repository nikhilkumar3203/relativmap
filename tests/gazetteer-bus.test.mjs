import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
  };
}

test('initial gazetteer has all 10 approved entries and defaults editably to Jamshedpur', () => {
  const bundle = loadDataBundleFromDisk();
  const storage = createMemoryStorage();
  const engine = createRelativEngine(bundle, { storageAdapter: storage });

  const entries = engine.gazetteer.list();
  const baseCount = bundle.gazetteerData.entries.length;
  assert.ok(baseCount >= 16);
  assert.equal(entries.length, baseCount);
  const ids = entries.map((e) => e.id);
  for (const requiredId of [
    'in-jamshedpur',
    'in-dhanbad',
    'in-bokaro',
    'in-new-delhi',
    'in-mumbai',
    'gb-london',
    'us-new-york',
    'np-everest',
    'orb-iss',
    'orb-gps',
  ]) {
    assert.ok(ids.includes(requiredId), `Missing entry ${requiredId}`);
  }
  assert.equal(engine.gazetteer.getHomeCity().id, 'in-jamshedpur');
  assert.equal(engine.gazetteer.getHomeCity().locked, false);
});

test('home city switching, custom CRUD, lock protection, and JSON round-trip persist cleanly', () => {
  const bundle = loadDataBundleFromDisk();
  const storage = createMemoryStorage();
  const engine = createRelativEngine(bundle, { storageAdapter: storage });

  engine.gazetteer.setHomeCity('in-mumbai');
  assert.equal(engine.gazetteer.getHomeCity().id, 'in-mumbai');

  // Orbital references cannot be home or deleted
  assert.throws(() => engine.gazetteer.setHomeCity('orb-gps'), (e) => e.code === 'ORBIT_CANNOT_BE_HOME');
  assert.throws(() => engine.gazetteer.deleteCustomEntry('orb-iss'), (e) => e.code === 'ENTRY_LOCKED');

  // Custom CRUD
  const startLen = engine.gazetteer.list().length;
  engine.gazetteer.addCustomEntry({
    id: 'in-ranchi',
    name: 'Ranchi',
    region: 'Jharkhand',
    country: 'India',
    lat: 23.3441,
    lon: 85.3096,
    elevation_m: 651,
  });
  assert.equal(engine.gazetteer.list().length, startLen + 1);
  engine.gazetteer.updateEntry('in-ranchi', { elevation_m: 654 });
  assert.equal(engine.gazetteer.getById('in-ranchi').elevation_m, 654);

  // Invalid coordinates rejected
  assert.throws(
    () => engine.gazetteer.addCustomEntry({ id: 'bad', name: 'Bad', lat: 95, lon: 0, elevation_m: 0 }),
    (e) => e.code === 'INVALID_LATITUDE',
  );
  assert.throws(
    () => engine.gazetteer.addCustomEntry({ id: 'bad2', name: 'Bad2', lat: 0, lon: -200, elevation_m: 0 }),
    (e) => e.code === 'INVALID_LONGITUDE',
  );

  // Re-hydrate from mock storage adapter
  const reloaded = createRelativEngine(bundle, { storageAdapter: storage });
  assert.equal(reloaded.gazetteer.getHomeCity().id, 'in-mumbai');
  assert.equal(reloaded.gazetteer.getById('in-ranchi').elevation_m, 654);

  // Delete & JSON export/import round-trip
  reloaded.gazetteer.deleteCustomEntry('in-ranchi');
  const exported = reloaded.gazetteer.exportJson();
  reloaded.gazetteer.importJson(exported);
  assert.equal(reloaded.gazetteer.list().length, bundle.gazetteerData.entries.length);
});

test('Experiment Bus interconnects workspaces and rejects invalid keys/modes', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  let seen = 0;
  let lastSnapshot = null;
  const unsubscribe = engine.bus.subscribe((snap) => {
    seen += 1;
    lastSnapshot = snap;
  });

  engine.bus.publish({ activeWorkspace: 'velocity', distance_m: 12538020, representationMode: 'OPTICAL' });
  assert.equal(seen, 1);
  assert.equal(lastSnapshot.activeWorkspace, 'velocity');
  assert.equal(lastSnapshot.distance_m, 12538020);
  assert.equal(lastSnapshot.representationMode, 'OPTICAL');

  // Unchanged publish should not spam listeners
  engine.bus.publish({ activeWorkspace: 'velocity' });
  assert.equal(seen, 1);

  assert.throws(() => engine.bus.publish({ fakeField: 123 }), (e) => e.code === 'UNKNOWN_CONTEXT_KEY');
  assert.throws(() => engine.bus.publish({ activeWorkspace: 'mars' }), (e) => e.code === 'INVALID_WORKSPACE');

  unsubscribe();
  engine.bus.publish({ activeWorkspace: 'gravity' });
  assert.equal(seen, 1);
});
