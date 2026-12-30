/**
 * Node-only JSON data loader for automated tests and Termux CLI scripts.
 * Never imported by browser/PWA modules or core/engine.js.
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

export function loadAssetsManifestFromDisk(dataDir = DEFAULT_DATA_DIR) {
  return readJson(join(dataDir, 'assets-manifest.json'));
}

export function loadAtlasCountriesFromDisk(dataDir = DEFAULT_DATA_DIR) {
  return readJson(join(dataDir, 'atlas-countries.json'));
}

export function loadAtlasCitiesFromDisk(dataDir = DEFAULT_DATA_DIR) {
  return readJson(join(dataDir, 'atlas-cities.json'));
}

export function loadAtlasJharkhandFromDisk(dataDir = DEFAULT_DATA_DIR) {
  return readJson(join(dataDir, 'atlas-jharkhand.json'));
}

export function loadDataBundleFromDisk(dataDir = DEFAULT_DATA_DIR) {
  return {
    constantsData: readJson(join(dataDir, 'constants.json')),
    gazetteerData: readJson(join(dataDir, 'gazetteer.json')),
    benchmarksData: readJson(join(dataDir, 'benchmarks.json')),
    cosmicBodiesData: readJson(join(dataDir, 'cosmic-bodies.json')),
    cosmologyPresetsData: readJson(join(dataDir, 'cosmology-presets.json')),
    observatoryCatalogData: readJson(join(dataDir, 'observatory-catalog.json')),
    timeflowCatalogData: readJson(join(dataDir, 'timeflow-catalog.json')),
    timeflowProfilesData: readJson(join(dataDir, 'timeflow-profiles.json')),
    assetsManifestData: readJson(join(dataDir, 'assets-manifest.json')),
  };
}
