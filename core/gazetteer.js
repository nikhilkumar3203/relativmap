/**
 * Editable geographical & orbital gazetteer store (pure, zero geolocation APIs).
 * Defaults home anchor to Jamshedpur ('in-jamshedpur') when present, fully editable.
 * Storage-adapter agnostic: accepts optional sync { get(key), set(key, value) }.
 */

import { deepFreeze } from './accuracy.js';
import { assertFinite, assertNonEmptyString, assertRange, PhysicsValidationError } from './errors.js';

const STORAGE_KEY = 'relativmap.gazetteer.v1';
const VALID_KINDS = new Set(['city', 'peak', 'orbit', 'custom']);

function validateEntry(entry) {
  if (!entry || typeof entry !== 'object') {
    throw new PhysicsValidationError('INVALID_ENTRY', 'Gazetteer entry must be an object');
  }
  assertNonEmptyString(entry.id, 'entry.id');
  assertNonEmptyString(entry.name, 'entry.name');
  if (!VALID_KINDS.has(entry.kind)) {
    throw new PhysicsValidationError(
      'INVALID_KIND',
      `entry.kind must be one of ${Array.from(VALID_KINDS).join(', ')} (received ${String(entry.kind)})`,
      { field: 'entry.kind', value: entry.kind },
    );
  }
  if (entry.kind === 'orbit') {
    if (typeof entry.orbital_radius_m !== 'number' || entry.orbital_radius_m <= 0) {
      throw new PhysicsValidationError(
        'INVALID_ORBIT',
        `Orbit entry ${entry.id} requires positive orbital_radius_m`,
        { field: 'orbital_radius_m', value: entry.orbital_radius_m },
      );
    }
    if (typeof entry.orbital_speed_ms !== 'number' || entry.orbital_speed_ms <= 0) {
      throw new PhysicsValidationError(
        'INVALID_ORBIT',
        `Orbit entry ${entry.id} requires positive orbital_speed_ms`,
        { field: 'orbital_speed_ms', value: entry.orbital_speed_ms },
      );
    }
  } else {
    assertRange(entry.lat, -90, 90, 'entry.lat', 'INVALID_LATITUDE');
    assertRange(entry.lon, -180, 180, 'entry.lon', 'INVALID_LONGITUDE');
    assertFinite(entry.elevation_m, 'entry.elevation_m');
  }

  return {
    id: entry.id.trim(),
    name: entry.name.trim(),
    region: typeof entry.region === 'string' ? entry.region.trim() : '',
    country: typeof entry.country === 'string' ? entry.country.trim() : '',
    kind: entry.kind,
    lat: entry.kind === 'orbit' ? null : entry.lat,
    lon: entry.kind === 'orbit' ? null : entry.lon,
    elevation_m: typeof entry.elevation_m === 'number' ? entry.elevation_m : 0,
    orbital_radius_m: entry.kind === 'orbit' ? entry.orbital_radius_m : null,
    orbital_speed_ms: entry.kind === 'orbit' ? entry.orbital_speed_ms : null,
    locked: Boolean(entry.locked),
    source: typeof entry.source === 'string' && entry.source.trim() ? entry.source.trim() : 'User entry',
  };
}

export function createGazetteerStore(gazetteerData, storageAdapter = null) {
  let state = null;

  function loadInitialState() {
    if (storageAdapter) {
      try {
        const saved = storageAdapter.get(STORAGE_KEY);
        if (saved) {
          const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
          if (parsed && Array.isArray(parsed.entries) && parsed.entries.length > 0) {
            return {
              schemaVersion: parsed.schemaVersion ?? '1.0.0',
              homeCityId: parsed.homeCityId,
              entries: parsed.entries.map(validateEntry),
            };
          }
        }
      } catch {
        // Ignore corrupted or incompatible local storage and fall back to built-in gazetteer
      }
    }
    const entries = (gazetteerData.entries ?? []).map(validateEntry);
    const defaultHome = gazetteerData.defaultHomeCityId ?? entries.find((e) => e.kind !== 'orbit')?.id ?? null;
    return {
      schemaVersion: gazetteerData.schemaVersion ?? '1.0.0',
      homeCityId: defaultHome,
      entries,
    };
  }

  function persist() {
    if (storageAdapter) {
      storageAdapter.set(STORAGE_KEY, JSON.stringify(state));
    }
  }

  state = loadInitialState();

  function ensureValidHome() {
    if (state.homeCityId && state.entries.some((e) => e.id === state.homeCityId && e.kind !== 'orbit')) {
      return;
    }
    state.homeCityId = state.entries.find((e) => e.kind !== 'orbit')?.id ?? null;
  }
  ensureValidHome();

  function list() {
    return deepFreeze(state.entries.map((e) => ({ ...e })));
  }

  function getById(id) {
    const found = state.entries.find((e) => e.id === id);
    return found ? deepFreeze({ ...found }) : null;
  }

  function getHomeCity() {
    return state.homeCityId ? getById(state.homeCityId) : null;
  }

  function setHomeCity(id) {
    const target = state.entries.find((e) => e.id === id);
    if (!target) {
      throw new PhysicsValidationError('ENTRY_NOT_FOUND', `No gazetteer entry with id "${id}"`, { field: 'id', value: id });
    }
    if (target.kind === 'orbit') {
      throw new PhysicsValidationError(
        'ORBIT_CANNOT_BE_HOME',
        `Orbital reference "${id}" cannot be set as a surface home city`,
        { field: 'id', value: id },
      );
    }
    state = { ...state, homeCityId: id };
    persist();
    return getHomeCity();
  }

  function addCustomEntry(rawEntry) {
    const entry = validateEntry({
      ...rawEntry,
      kind: rawEntry.kind ?? 'custom',
      locked: false,
    });
    if (state.entries.some((e) => e.id === entry.id)) {
      throw new PhysicsValidationError('DUPLICATE_ID', `Gazetteer entry "${entry.id}" already exists`, {
        field: 'id',
        value: entry.id,
      });
    }
    state = { ...state, entries: [...state.entries, entry] };
    persist();
    return deepFreeze({ ...entry });
  }

  function updateEntry(id, patch) {
    const idx = state.entries.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw new PhysicsValidationError('ENTRY_NOT_FOUND', `No gazetteer entry with id "${id}"`, { field: 'id', value: id });
    }
    const existing = state.entries[idx];
    if (existing.locked) {
      throw new PhysicsValidationError('ENTRY_LOCKED', `Reference entry "${id}" is locked; clone it to customize`, {
        field: 'id',
        value: id,
      });
    }
    const updated = validateEntry({ ...existing, ...patch, id: existing.id, locked: false });
    const nextEntries = [...state.entries];
    nextEntries[idx] = updated;
    state = { ...state, entries: nextEntries };
    ensureValidHome();
    persist();
    return deepFreeze({ ...updated });
  }

  function deleteCustomEntry(id) {
    const target = state.entries.find((e) => e.id === id);
    if (!target) {
      throw new PhysicsValidationError('ENTRY_NOT_FOUND', `No gazetteer entry with id "${id}"`, { field: 'id', value: id });
    }
    if (target.locked) {
      throw new PhysicsValidationError('ENTRY_LOCKED', `Reference entry "${id}" is locked and cannot be deleted`, {
        field: 'id',
        value: id,
      });
    }
    state = { ...state, entries: state.entries.filter((e) => e.id !== id) };
    ensureValidHome();
    persist();
    return true;
  }

  function exportJson() {
    return JSON.stringify(state, null, 2);
  }

  function importJson(jsonString) {
    const parsed = JSON.parse(jsonString);
    if (!parsed || !Array.isArray(parsed.entries) || parsed.entries.length === 0) {
      throw new PhysicsValidationError('INVALID_IMPORT', 'Imported gazetteer JSON must contain a non-empty entries array');
    }
    const validatedEntries = parsed.entries.map(validateEntry);
    const seen = new Set();
    for (const entry of validatedEntries) {
      if (seen.has(entry.id)) {
        throw new PhysicsValidationError('DUPLICATE_ID', `Duplicate id "${entry.id}" in imported gazetteer`);
      }
      seen.add(entry.id);
    }
    state = {
      schemaVersion: parsed.schemaVersion ?? '1.0.0',
      homeCityId: parsed.homeCityId ?? null,
      entries: validatedEntries,
    };
    ensureValidHome();
    persist();
    return list();
  }

  return Object.freeze({
    STORAGE_KEY,
    list,
    getById,
    getHomeCity,
    setHomeCity,
    addCustomEntry,
    updateEntry,
    deleteCustomEntry,
    exportJson,
    importJson,
  });
}
