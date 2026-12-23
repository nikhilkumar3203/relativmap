/**
 * RelativMap Full Workspace Backup & Restore schema helpers (pure, DOM-free).
 * Bundles custom gazetteer entries, Home city anchor, IndexedDB saved runs,
 * Field Challenge mastery progress, and Experiment Bus context into 1 portable JSON file.
 */

import { PhysicsValidationError } from './errors.js';

export const BACKUP_SCHEMA_VERSION = '2.0.0';

export function serializeWorkspaceBackup({
  appVersion = '2.0.0',
  homeCityId = null,
  gazetteerPayload = null,
  runs = [],
  datasets = [],
  timeflowPacks = [],
  timeflowBookmarks = [],
  timeflowFavourites = [],
  timeflowSession = null,
  verificationHistory = [],
  challengeProgress = {},
  busContext = {},
  exportedAt = new Date().toISOString(),
} = {}) {
  const gaz =
    typeof gazetteerPayload === 'string'
      ? JSON.parse(gazetteerPayload)
      : gazetteerPayload && typeof gazetteerPayload === 'object'
        ? gazetteerPayload
        : { customEntries: [], overrides: {} };

  const cleanProgress = {};
  if (challengeProgress && typeof challengeProgress === 'object' && !Array.isArray(challengeProgress)) {
    for (const [k, v] of Object.entries(challengeProgress)) {
      if (v) cleanProgress[String(k)] = true;
    }
  }

  return JSON.stringify(
    {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      appVersion: String(appVersion),
      exportedAt: String(exportedAt),
      homeCityId: homeCityId ? String(homeCityId) : null,
      gazetteer: gaz,
      runs: Array.isArray(runs) ? runs : [],
      datasets: Array.isArray(datasets) ? datasets : [],
      timeflowPacks: Array.isArray(timeflowPacks) ? timeflowPacks : [],
      timeflowBookmarks: Array.isArray(timeflowBookmarks) ? timeflowBookmarks : [],
      timeflowFavourites: Array.isArray(timeflowFavourites) ? timeflowFavourites.filter((x) => typeof x === 'string') : [],
      timeflowSession: timeflowSession && typeof timeflowSession === 'object' && !Array.isArray(timeflowSession) ? timeflowSession : null,
      verificationHistory: Array.isArray(verificationHistory)
        ? verificationHistory.filter((h) => h && typeof h === 'object' && !Array.isArray(h)).slice(0, 60)
        : [],
      challengeProgress: cleanProgress,
      busContext: busContext && typeof busContext === 'object' && !Array.isArray(busContext) ? busContext : {},
    },
    null,
    2,
  );
}

export function parseWorkspaceBackup(jsonString) {
  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new PhysicsValidationError('INVALID_BACKUP_JSON', 'Workspace backup is not valid JSON');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup root must be a JSON object');
  }
  if (!parsed.gazetteer || typeof parsed.gazetteer !== 'object') {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup missing gazetteer payload');
  }
  if (parsed.runs !== undefined && !Array.isArray(parsed.runs)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup runs field must be an array');
  }
  if (parsed.datasets !== undefined && !Array.isArray(parsed.datasets)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup datasets field must be an array');
  }
  if (parsed.timeflowPacks !== undefined && !Array.isArray(parsed.timeflowPacks)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup timeflowPacks field must be an array');
  }
  if (parsed.timeflowBookmarks !== undefined && !Array.isArray(parsed.timeflowBookmarks)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup timeflowBookmarks field must be an array');
  }
  if (parsed.timeflowFavourites !== undefined && !Array.isArray(parsed.timeflowFavourites)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup timeflowFavourites field must be an array');
  }
  if (parsed.verificationHistory !== undefined && !Array.isArray(parsed.verificationHistory)) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup verificationHistory field must be an array');
  }

  const cleanProgress = {};
  if (parsed.challengeProgress && typeof parsed.challengeProgress === 'object' && !Array.isArray(parsed.challengeProgress)) {
    for (const [k, v] of Object.entries(parsed.challengeProgress)) {
      if (v) cleanProgress[String(k)] = true;
    }
  }

  return {
    schemaVersion: String(parsed.schemaVersion ?? '1.0.0'),
    appVersion: String(parsed.appVersion ?? 'unknown'),
    homeCityId: typeof parsed.homeCityId === 'string' && parsed.homeCityId ? parsed.homeCityId : null,
    gazetteer: parsed.gazetteer,
    runs: (parsed.runs ?? []).filter((r) => r && typeof r === 'object' && !Array.isArray(r)),
    datasets: (parsed.datasets ?? []).filter((d) => d && typeof d === 'object' && !Array.isArray(d)),
    timeflowPacks: (parsed.timeflowPacks ?? []).filter((p) => p && typeof p === 'object' && !Array.isArray(p)),
    timeflowBookmarks: (parsed.timeflowBookmarks ?? []).filter((b) => b && typeof b === 'object' && !Array.isArray(b)),
    timeflowFavourites: (parsed.timeflowFavourites ?? []).filter((f) => typeof f === 'string' && f.trim()),
    timeflowSession: parsed.timeflowSession && typeof parsed.timeflowSession === 'object' && !Array.isArray(parsed.timeflowSession) ? parsed.timeflowSession : null,
    verificationHistory: (parsed.verificationHistory ?? [])
      .filter((h) => h && typeof h === 'object' && !Array.isArray(h))
      .slice(0, 60),
    challengeProgress: cleanProgress,
    busContext:
      parsed.busContext && typeof parsed.busContext === 'object' && !Array.isArray(parsed.busContext)
        ? parsed.busContext
        : {},
  };
}
