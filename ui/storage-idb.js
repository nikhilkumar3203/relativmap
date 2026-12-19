/**
 * Lightweight offline IndexedDB store for saved RelativMap experiment snapshots.
 * Lives in ui/ (not core/) so core/ stays strictly free of browser APIs.
 * Falls back cleanly to an in-memory array when IndexedDB is unavailable.
 */

const DB_NAME = 'relativmap-runs-db';
const DB_VERSION = 4;
const STORE_NAME = 'runs';
const DATASETS_STORE = 'datasets';
const TIMEFLOW_PACKS_STORE = 'timeflow_packs';
const TIMEFLOW_BOOKMARKS_STORE = 'timeflow_bookmarks';
const TIMEFLOW_FIELD_LOG_STORE = 'timeflow_field_log';
const TIMEFLOW_SCENARIOS_STORE = 'timeflow_scenarios';

export function applyIdbSchemaUpgrade(db) {
  if (!db) return;
  if (!db.objectStoreNames.contains(STORE_NAME)) {
    db.createObjectStore(STORE_NAME, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(DATASETS_STORE)) {
    db.createObjectStore(DATASETS_STORE, { keyPath: 'datasetId' });
  }
  if (!db.objectStoreNames.contains(TIMEFLOW_PACKS_STORE)) {
    db.createObjectStore(TIMEFLOW_PACKS_STORE, { keyPath: 'packId' });
  }
  if (!db.objectStoreNames.contains(TIMEFLOW_BOOKMARKS_STORE)) {
    db.createObjectStore(TIMEFLOW_BOOKMARKS_STORE, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(TIMEFLOW_FIELD_LOG_STORE)) {
    db.createObjectStore(TIMEFLOW_FIELD_LOG_STORE, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(TIMEFLOW_SCENARIOS_STORE)) {
    db.createObjectStore(TIMEFLOW_SCENARIOS_STORE, { keyPath: 'id' });
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      applyIdbSchemaUpgrade(req.result);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function createRunsStore() {
  let db = null;
  let memory = [];
  let memoryDatasets = [];
  let memoryTimeflowPacks = [];
  let memoryTimeflowBookmarks = [];
  let memoryFieldLog = [];
  let memoryScenarios = [];
  let backend = 'memory';

  try {
    db = await openDb();
    backend = 'indexeddb';
  } catch {
    backend = 'memory';
  }

  function runTx(mode, fn, storeName = STORE_NAME) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function list() {
    if (backend === 'indexeddb') {
      const rows = await runTx('readonly', (s) => s.getAll());
      return rows.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    }
    return [...memory].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }

  async function save(record) {
    const clean = {
      id: record.id ?? `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: String(record.title ?? 'Saved Run').trim().slice(0, 80) || 'Saved Run',
      kind: String(record.kind ?? 'snapshot'),
      summary: String(record.summary ?? '').slice(0, 240),
      tier: String(record.tier ?? 'EXACT_MODEL'),
      context: record.context ?? {},
      metrics: record.metrics ?? {},
      createdAt: record.createdAt ?? new Date().toISOString(),
    };
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.put(clean));
    } else {
      memory = [clean, ...memory.filter((r) => r.id !== clean.id)];
    }
    return clean;
  }

  async function remove(id) {
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.delete(id));
    } else {
      memory = memory.filter((r) => r.id !== id);
    }
  }

  async function exportAllJson() {
    const rows = await list();
    return JSON.stringify({ schemaVersion: '1.0.0', runs: rows }, null, 2);
  }

  async function importAllJson(jsonString) {
    const parsed = JSON.parse(jsonString);
    if (!parsed || !Array.isArray(parsed.runs)) {
      throw new Error('Invalid runs JSON: expected { runs: [...] }');
    }
    let count = 0;
    for (const r of parsed.runs) {
      if (r && typeof r === 'object') {
        await save(r);
        count += 1;
      }
    }
    return count;
  }

  async function listDatasets() {
    if (backend === 'indexeddb') {
      const rows = await runTx('readonly', (s) => s.getAll(), DATASETS_STORE);
      return rows.sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
    }
    return [...memoryDatasets].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  }

  async function saveDataset(pack) {
    if (!pack || typeof pack !== 'object') throw new Error('Dataset pack must be an object');
    const records = Array.isArray(pack.records) ? pack.records : [];
    const serialized = JSON.stringify(records);
    const clean = {
      datasetId: String(pack.datasetId ?? `pack-${Date.now().toString(36)}`).trim(),
      name: String(pack.name ?? 'Custom Catalog Pack').trim().slice(0, 100),
      sourceOrg: String(pack.sourceOrg ?? 'User Imported Catalog').trim().slice(0, 120),
      releaseVersion: String(pack.releaseVersion ?? 'user-1.0').trim().slice(0, 40),
      category: String(pack.category ?? 'exoplanets'),
      recordCount: records.length,
      byteSize: serialized.length,
      records,
      savedAt: pack.savedAt ?? new Date().toISOString(),
    };
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.put(clean), DATASETS_STORE);
    } else {
      memoryDatasets = [clean, ...memoryDatasets.filter((d) => d.datasetId !== clean.datasetId)];
    }
    return clean;
  }

  async function removeDataset(datasetId) {
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.delete(datasetId), DATASETS_STORE);
    } else {
      memoryDatasets = memoryDatasets.filter((d) => d.datasetId !== datasetId);
    }
  }

  async function listTimeflowPacks() {
    if (backend === 'indexeddb') {
      const rows = await runTx('readonly', (s) => s.getAll(), TIMEFLOW_PACKS_STORE);
      return rows.sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
    }
    return [...memoryTimeflowPacks].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  }

  async function saveTimeflowPack(pack) {
    if (!pack || typeof pack !== 'object') throw new Error('Ephemeris pack must be an object');
    const bodies = Array.isArray(pack.bodies) ? pack.bodies : [];
    const clean = {
      packId: String(pack.packId ?? `tfpack-${Date.now().toString(36)}`).trim(),
      name: String(pack.name ?? 'Custom Ephemeris/TLE Pack').trim().slice(0, 100),
      sourceOrg: String(pack.sourceOrg ?? 'User Offline Import').trim().slice(0, 120),
      bodyCount: bodies.length,
      bodies,
      savedAt: pack.savedAt ?? new Date().toISOString(),
    };
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.put(clean), TIMEFLOW_PACKS_STORE);
    } else {
      memoryTimeflowPacks = [clean, ...memoryTimeflowPacks.filter((p) => p.packId !== clean.packId)];
    }
    return clean;
  }

  async function removeTimeflowPack(packId) {
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.delete(packId), TIMEFLOW_PACKS_STORE);
    } else {
      memoryTimeflowPacks = memoryTimeflowPacks.filter((p) => p.packId !== packId);
    }
  }

  async function listTimeflowBookmarks() {
    if (backend === 'indexeddb') {
      const rows = await runTx('readonly', (s) => s.getAll(), TIMEFLOW_BOOKMARKS_STORE);
      return rows.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    }
    return [...memoryTimeflowBookmarks].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }

  async function saveTimeflowBookmark(bm) {
    if (!bm || typeof bm !== 'object') throw new Error('Bookmark must be an object');
    const clean = {
      id: String(bm.id ?? `tfbm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`).trim(),
      title: String(bm.title ?? 'TIMEFLOW Bookmark').trim().slice(0, 80) || 'TIMEFLOW Bookmark',
      jdTdb: Number(bm.jdTdb ?? 2460676.5),
      dateLabel: String(bm.dateLabel ?? ''),
      bodyId: String(bm.bodyId ?? 'earth'),
      refId: String(bm.refId ?? 'sun'),
      scaleMode: String(bm.scaleMode ?? 'enhanced'),
      frameOrigin: String(bm.frameOrigin ?? 'helio'),
      simMode: String(bm.simMode ?? 'ephemeris'),
      createdAt: bm.createdAt ?? new Date().toISOString(),
    };
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.put(clean), TIMEFLOW_BOOKMARKS_STORE);
    } else {
      memoryTimeflowBookmarks = [clean, ...memoryTimeflowBookmarks.filter((x) => x.id !== clean.id)];
    }
    return clean;
  }

  async function removeTimeflowBookmark(id) {
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.delete(id), TIMEFLOW_BOOKMARKS_STORE);
    } else {
      memoryTimeflowBookmarks = memoryTimeflowBookmarks.filter((x) => x.id !== id);
    }
  }

  async function listFieldLogEntries() {
    if (backend === 'indexeddb') {
      const rows = await runTx('readonly', (s) => s.getAll(), TIMEFLOW_FIELD_LOG_STORE);
      return rows.sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
    }
    return [...memoryFieldLog].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  }

  async function saveFieldLogEntry(entry) {
    if (!entry || typeof entry !== 'object') throw new Error('Field log entry must be an object');
    const clean = {
      id: String(entry.id ?? `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`).trim(),
      title: String(entry.title ?? 'Cosmic Observation').trim().slice(0, 120),
      category: String(entry.category ?? 'observation').trim().slice(0, 40),
      focusId: String(entry.focusId ?? 'earth').trim().slice(0, 64),
      epochJD: Number.isFinite(entry.epochJD) ? entry.epochJD : 2451545.0,
      isoUtc: String(entry.isoUtc ?? '').slice(0, 40),
      summary: String(entry.summary ?? '').trim().slice(0, 400),
      challengeId: entry.challengeId ? String(entry.challengeId).slice(0, 64) : null,
      savedAt: entry.savedAt ?? new Date().toISOString(),
    };
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.put(clean), TIMEFLOW_FIELD_LOG_STORE);
    } else {
      memoryFieldLog = [clean, ...memoryFieldLog.filter((x) => x.id !== clean.id)];
    }
    return clean;
  }

  async function removeFieldLogEntry(id) {
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.delete(id), TIMEFLOW_FIELD_LOG_STORE);
    } else {
      memoryFieldLog = memoryFieldLog.filter((x) => x.id !== id);
    }
  }

  async function listTimeflowScenarios() {
    if (backend === 'indexeddb') {
      const rows = await runTx('readonly', (s) => s.getAll(), TIMEFLOW_SCENARIOS_STORE);
      return rows.sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
    }
    return [...memoryScenarios].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  }

  async function saveTimeflowScenario(scenario) {
    if (!scenario || typeof scenario !== 'object') throw new Error('Scenario must be an object');
    const clean = {
      id: String(scenario.id ?? `scen-${Date.now().toString(36)}`).trim(),
      title: String(scenario.title ?? 'Saved Orbital Plan').trim().slice(0, 120),
      mode: String(scenario.mode ?? 'lambert').slice(0, 40),
      originId: String(scenario.originId ?? 'earth').slice(0, 64),
      targetId: String(scenario.targetId ?? 'mars').slice(0, 64),
      epochJD: Number.isFinite(scenario.epochJD) ? scenario.epochJD : 2451545.0,
      payload: scenario.payload ?? {},
      savedAt: scenario.savedAt ?? new Date().toISOString(),
    };
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.put(clean), TIMEFLOW_SCENARIOS_STORE);
    } else {
      memoryScenarios = [clean, ...memoryScenarios.filter((x) => x.id !== clean.id)];
    }
    return clean;
  }

  async function removeTimeflowScenario(id) {
    if (backend === 'indexeddb') {
      await runTx('readwrite', (s) => s.delete(id), TIMEFLOW_SCENARIOS_STORE);
    } else {
      memoryScenarios = memoryScenarios.filter((x) => x.id !== id);
    }
  }

  return Object.freeze({
    dbVersion: DB_VERSION,
    backend,
    list,
    save,
    remove,
    exportAllJson,
    importAllJson,
    listDatasets,
    saveDataset,
    removeDataset,
    listTimeflowPacks,
    saveTimeflowPack,
    removeTimeflowPack,
    listTimeflowBookmarks,
    saveTimeflowBookmark,
    removeTimeflowBookmark,
    listFieldLogEntries,
    saveFieldLogEntry,
    removeFieldLogEntry,
    listTimeflowScenarios,
    saveTimeflowScenario,
    removeTimeflowScenario,
  });
}
