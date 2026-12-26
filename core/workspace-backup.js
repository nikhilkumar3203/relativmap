/**
 * RelativMap Full Workspace Backup & Restore schema helpers (pure, DOM-free).
 * Bundles custom gazetteer entries, Home city anchor, IndexedDB saved runs,
 * Field Challenge mastery progress, and Experiment Bus context into 1 portable JSON file.
 */

import { PhysicsValidationError } from './errors.js';
import { sanitizeLearningState } from './learning/learning-preferences.js';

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
  adaptiveExperiments = {},
  busContext = {},
  learningPreferences = null,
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
      adaptiveExperiments: adaptiveExperiments && typeof adaptiveExperiments === 'object' && !Array.isArray(adaptiveExperiments) ? adaptiveExperiments : {},
      busContext: busContext && typeof busContext === 'object' && !Array.isArray(busContext) ? busContext : {},
      ...(learningPreferences ? { learningPreferences: sanitizeLearningState(learningPreferences) } : {}),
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
  if (parsed.adaptiveExperiments !== undefined && (!parsed.adaptiveExperiments || typeof parsed.adaptiveExperiments !== 'object' || Array.isArray(parsed.adaptiveExperiments))) {
    throw new PhysicsValidationError('INVALID_BACKUP_SCHEMA', 'Workspace backup adaptiveExperiments field must be an object');
  }

  const cleanProgress = {};
  if (parsed.challengeProgress && typeof parsed.challengeProgress === 'object' && !Array.isArray(parsed.challengeProgress)) {
    for (const [k, v] of Object.entries(parsed.challengeProgress)) {
      if (v) cleanProgress[String(k)] = true;
    }
  }

  const isObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
  const rawRuns = parsed.runs ?? [];
  const rawDatasets = parsed.datasets ?? [];
  const rawPacks = parsed.timeflowPacks ?? [];
  const rawBookmarks = parsed.timeflowBookmarks ?? [];

  const runs = rawRuns.filter((r) => isObj(r) && typeof r.id === 'string' && r.id.trim().length > 0);
  const datasets = rawDatasets.filter((d) => isObj(d) && typeof d.datasetId === 'string' && d.datasetId.trim().length > 0);
  const timeflowPacks = rawPacks.filter(
    (p) => isObj(p) && typeof p.packId === 'string' && p.packId.trim().length > 0 && Array.isArray(p.bodies) && p.bodies.length > 0 && p.bodies.every((b) => isObj(b) && typeof b.id === 'string' && b.id.trim().length > 0),
  );
  const timeflowBookmarks = rawBookmarks.filter(
    (b) => isObj(b) && typeof b.id === 'string' && b.id.trim().length > 0 && Number.isFinite(Number(b.jdTdb)),
  );

  const rawAdaptive = parsed.adaptiveExperiments ?? {};
  const adaptiveExperiments = {};
  let skippedAdaptive = 0;
  for (const [ws, entry] of Object.entries(rawAdaptive)) {
    if (isObj(entry) && (Array.isArray(entry.saved) || Array.isArray(entry.history))) {
      adaptiveExperiments[String(ws)] = {
        formatVersion: Number.isInteger(entry.formatVersion) ? entry.formatVersion : 1,
        workspace: String(entry.workspace ?? ws),
        activePresetId: entry.activePresetId ? String(entry.activePresetId) : null,
        saved: Array.isArray(entry.saved) ? entry.saved.filter((s) => isObj(s) && typeof s.label === 'string').slice(0, 40) : [],
        history: Array.isArray(entry.history) ? entry.history.filter((h) => isObj(h) && typeof h.label === 'string').slice(0, 30) : [],
        slotA: isObj(entry.slotA) ? entry.slotA : null,
        slotB: isObj(entry.slotB) ? entry.slotB : null,
      };
    } else {
      skippedAdaptive += 1;
    }
  }

  const skippedEntries = {
    runs: rawRuns.length - runs.length,
    datasets: rawDatasets.length - datasets.length,
    timeflowPacks: rawPacks.length - timeflowPacks.length,
    timeflowBookmarks: rawBookmarks.length - timeflowBookmarks.length,
    ...(skippedAdaptive > 0 ? { adaptiveExperiments: skippedAdaptive } : {}),
  };

  return {
    schemaVersion: String(parsed.schemaVersion ?? '1.0.0'),
    appVersion: String(parsed.appVersion ?? 'unknown'),
    homeCityId: typeof parsed.homeCityId === 'string' && parsed.homeCityId ? parsed.homeCityId : null,
    gazetteer: parsed.gazetteer,
    runs,
    datasets,
    timeflowPacks,
    timeflowBookmarks,
    timeflowFavourites: (parsed.timeflowFavourites ?? []).filter((f) => typeof f === 'string' && f.trim()),
    timeflowSession: parsed.timeflowSession && typeof parsed.timeflowSession === 'object' && !Array.isArray(parsed.timeflowSession) ? parsed.timeflowSession : null,
    verificationHistory: (parsed.verificationHistory ?? [])
      .filter((h) => h && typeof h === 'object' && !Array.isArray(h))
      .slice(0, 60),
    challengeProgress: cleanProgress,
    adaptiveExperiments,
    learningPreferences:
      parsed.learningPreferences && typeof parsed.learningPreferences === 'object' && !Array.isArray(parsed.learningPreferences)
        ? sanitizeLearningState(parsed.learningPreferences)
        : null,
    busContext:
      parsed.busContext && typeof parsed.busContext === 'object' && !Array.isArray(parsed.busContext)
        ? parsed.busContext
        : {},
    skippedEntries,
  };
}
