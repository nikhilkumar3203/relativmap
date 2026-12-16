/**
 * Lightweight offline IndexedDB store for saved RelativMap experiment snapshots.
 * Lives in ui/ (not core/) so core/ stays strictly free of browser APIs.
 * Falls back cleanly to an in-memory array when IndexedDB is unavailable.
 */

const DB_NAME = 'relativmap-runs-db';
const DB_VERSION = 1;
const STORE_NAME = 'runs';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function createRunsStore() {
  let db = null;
  let memory = [];
  let backend = 'memory';

  try {
    db = await openDb();
    backend = 'indexeddb';
  } catch {
    backend = 'memory';
  }

  function runTx(mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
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

  return Object.freeze({
    backend,
    list,
    save,
    remove,
    exportAllJson,
    importAllJson,
  });
}
