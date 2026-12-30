import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { CELESTIAL_CATEGORIES } from '../core/celestial-index.js';
import { getPlanetMoonSystemData } from '../ui/moon-system-explorer.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEW_IDS = [
  'ryugu',
  'psyche',
  'hale-bopp',
  'voyager-2',
  'new-horizons',
  'parker-solar-probe',
  'juno',
  'cassini',
  'artemis-1',
];

test('Stage 2A: Expanded TIMEFLOW catalog (49 bodies) propagates cleanly with zero duplicates and complete profiles', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const bodies = engine.ephemeris.listBodies();

  assert.equal(bodies.length, 49);
  const ids = new Set();
  for (const b of bodies) {
    assert.equal(ids.has(b.id), false, `Duplicate TIMEFLOW body id: ${b.id}`);
    ids.add(b.id);
    assert.ok(engine.accuracy.isValidDataQualityTag(b.qualityTag), `Invalid qualityTag on ${b.id}`);
    assert.ok(b.sourceRef && b.sourceRef.length >= 6, `Missing sourceRef on ${b.id}`);
    assert.equal(Boolean(b.isArtificial), b.kind === 'spacecraft', `isArtificial mismatch on ${b.id}`);
    assert.equal(engine.timeflowProfiles.hasProfile(b.id), true, `Missing curated profile for ${b.id}`);
  }

  for (const newId of NEW_IDS) {
    assert.equal(ids.has(newId), true, `Missing new Stage 2 body: ${newId}`);
  }

  // Test propagation across past, J2000, contemporary & future epochs
  for (const cal of [
    { year: 1997, month: 4, day: 1, hour: 12 },
    { year: 2000, month: 1, day: 1, hour: 12 },
    { year: 2018, month: 11, day: 5, hour: 12 },
    { year: 2026, month: 6, day: 15, hour: 12 },
    { year: 2035, month: 1, day: 1, hour: 0 },
  ]) {
    const ep = engine.time.calendarToSplitJD(cal);
    const snap = engine.ephemeris.getAllStatesAtEpoch(ep).value;
    assert.equal(snap.bodyCount, 49);
    for (const [id, st] of Object.entries(snap.bodies)) {
      assert.ok(st.rVec.every(Number.isFinite), `Non-finite rVec on ${id} at ${cal.year}`);
      assert.ok(st.vVec.every(Number.isFinite), `Non-finite vVec on ${id} at ${cal.year}`);
      assert.ok(Number.isFinite(st.heliocentricDist_AU) && st.heliocentricDist_AU >= 0, `Invalid AU on ${id}`);
    }
  }

  // Planetocentric spacecraft must NOT leak into the planet Moon Explorer list
  const ep2025 = engine.time.calendarToSplitJD({ year: 2025, month: 1, day: 1, hour: 0 });
  const snap2025 = engine.ephemeris.getAllStatesAtEpoch(ep2025).value;
  assert.deepEqual(getPlanetMoonSystemData('jupiter', bodies, snap2025).moons.map((m) => m.id).sort(), ['callisto', 'europa', 'ganymede', 'io']);
  assert.deepEqual(getPlanetMoonSystemData('saturn', bodies, snap2025).moons.map((m) => m.id).sort(), ['enceladus', 'iapetus', 'rhea', 'titan']);
  assert.deepEqual(getPlanetMoonSystemData('earth', bodies, snap2025).moons.map((m) => m.id), ['moon']);
});

test('Stage 2B: New Stage 2 objects satisfy physical checkpoints & honest mission/mass disclosures', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const { ephemeris, time, timeflowProfiles } = engine;

  // Hale-Bopp 1997-04-01 perihelion ~0.891 AU, mass explicitly unmeasured (null) in profile
  const hb97 = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 1997, month: 4, day: 1, hour: 12 })).value.bodies['hale-bopp'];
  assert.ok(hb97.heliocentricDist_AU > 0.85 && hb97.heliocentricDist_AU < 0.95, `Hale-Bopp 1997 AU=${hb97.heliocentricDist_AU}`);
  const hbProf = timeflowProfiles.buildObjectProfile('hale-bopp', { snapshot: ephemeris.getAllStatesAtEpoch(time.createSplitEpoch(2459837.5)).value }).value;
  assert.equal(hbProf.physicalProperties.mass_kg, null, 'Unmeasured Hale-Bopp mass must remain null');

  // Voyager 2 crosses ~119 AU at Nov 2018 heliopause & reaches ~143 AU in mid-2026
  const v2Helio = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 2018, month: 11, day: 5, hour: 12 })).value.bodies['voyager-2'];
  assert.ok(v2Helio.heliocentricDist_AU > 114 && v2Helio.heliocentricDist_AU < 124, `Voyager 2 2018 AU=${v2Helio.heliocentricDist_AU}`);
  assert.equal(v2Helio.isArtificial, true);

  // New Horizons ~59-64 AU in 2025-2026 on unbound escape hyperbola
  const nh25 = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 2025, month: 1, day: 1, hour: 12 })).value.bodies['new-horizons'];
  assert.ok(nh25.heliocentricDist_AU > 56 && nh25.heliocentricDist_AU < 64, `New Horizons 2025 AU=${nh25.heliocentricDist_AU}`);
  assert.equal(nh25.isArtificial, true);

  // Parker Solar Probe perihelion dives to ~0.046 AU
  const pspP = timeflowProfiles.buildObjectProfile('parker-solar-probe').value;
  assert.ok(pspP.orbitalDynamics.periapsis_AU > 0.04 && pspP.orbitalDynamics.periapsis_AU < 0.05);

  // Retired Cassini & completed Artemis I stay unmistakably disclosed as historical
  const snap26 = ephemeris.getAllStatesAtEpoch(time.calendarToSplitJD({ year: 2026, month: 6, day: 15, hour: 12 })).value;
  assert.equal(snap26.bodies.cassini.isArtificial, true);
  assert.equal(snap26.bodies.juno.isArtificial, true);
  assert.equal(snap26.bodies['artemis-1'].isArtificial, true);
  assert.ok(snap26.bodies.cassini.validityNote.includes('RETIRED'));
  assert.ok(snap26.bodies['artemis-1'].validityNote.includes('COMPLETED'));
  assert.ok(timeflowProfiles.buildObjectProfile('cassini', { snapshot: snap26 }).value.structureComposition.spacecraftDetail.status.includes('Retired'));
  assert.ok(timeflowProfiles.buildObjectProfile('artemis-1', { snapshot: snap26 }).value.structureComposition.spacecraftDetail.status.includes('Completed'));

  // Ryugu & Psyche reasonable heliocentric radii
  assert.ok(snap26.bodies.ryugu.heliocentricDist_AU > 0.9 && snap26.bodies.ryugu.heliocentricDist_AU < 1.5);
  assert.ok(snap26.bodies.psyche.heliocentricDist_AU > 2.4 && snap26.bodies.psyche.heliocentricDist_AU < 3.4);
});

test('Stage 2C: Unified pure core/celestial-index.js merges Sun without duplicates & links TIMEFLOW + Observatory', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const idx = engine.celestialIndex;
  assert.ok(idx, 'engine.celestialIndex must be wired');

  const counts = idx.getCounts();
  assert.equal(counts.timeflowBodies, 49);
  assert.equal(counts.observatoryStars, 26);
  assert.deepEqual(counts.mergedIds, ['sun']);
  // 49 TF bodies + (26 - 1) non-Sun stars + 19 exoplanets + 13 galaxies + 11 extremes + 5 events = 122
  assert.equal(counts.totalCanonical, 122);
  assert.equal(idx.listOrbitalBodies().length, 49);

  // Every category valid & zero duplicate IDs
  const seen = new Set();
  for (const rec of idx.listAll()) {
    assert.ok(CELESTIAL_CATEGORIES.includes(rec.category), `Unknown category ${rec.category}`);
    assert.equal(seen.has(rec.id), false, `Duplicate canonical ID ${rec.id}`);
    seen.add(rec.id);
  }

  // Sun merged across both workspaces with Observatory astrophysics intact
  const sun = idx.getObject('sun');
  assert.deepEqual([...sun.workspaces].sort(), ['observatory', 'timeflow']);
  assert.equal(sun.isOrbitalSimulationBody, true);
  assert.equal(sun.astrophysics.spectralClass, 'G2V');
  assert.ok(idx.getCrossLinks('sun').related.some((r) => r.id === 'parker-solar-probe'));

  // Distant stars remain in Observatory (NOT injected into TIMEFLOW AU orbital simulation)
  for (const starId of ['sirius-a', 'proxima-centauri', 'betelgeuse']) {
    const rec = idx.getObject(starId);
    assert.ok(rec, `Missing star ${starId} in unified index`);
    assert.equal(rec.primaryWorkspace, 'observatory');
    assert.equal(rec.isOrbitalSimulationBody, false);
    assert.equal(engine.ephemeris.getBody(starId), null, `${starId} must stay out of AU ephemeris`);
  }

  // Bidirectional mission links & search accuracy
  assert.ok(idx.getCrossLinks('saturn').related.some((r) => r.id === 'cassini'));
  assert.ok(idx.getCrossLinks('pluto').related.some((r) => r.id === 'new-horizons'));
  assert.ok(idx.search('hayabusa2').some((r) => r.id === 'ryugu'));
  assert.ok(idx.search('betelgeuse').some((r) => r.id === 'betelgeuse'));
  assert.equal(idx.search('betelgeuse', { includeNonOrbital: false }).length, 0);

  // Asset Registry visual lookup returns bundled media for Saturn/Cassini (NASA PD ILLUSTRATION) and honest fallback for Ryugu
  assert.equal(idx.getVisualSpec('saturn').isFallback, false);
  assert.equal(idx.getVisualSpec('ryugu').isFallback, true);
  assert.equal(idx.getVisualSpec('ryugu').badgeLabel, 'ILLUSTRATION');
  const cassiniVis = idx.getVisualSpec('cassini');
  assert.equal(cassiniVis.isFallback, false);
  assert.equal(cassiniVis.asset.mediaKind, 'ILLUSTRATION');
});

test('Stage 2D: Offline purity, zero external URLs & sw.js precache parity', () => {
  const idxSrc = fs.readFileSync(path.join(ROOT, 'core/celestial-index.js'), 'utf8');
  assert.equal(/https?:\/\//i.test(idxSrc), false);
  assert.equal(/\b(window|document|navigator|localStorage|indexedDB|fetch\(|node:)\b/.test(idxSrc), false);

  const profTxt = fs.readFileSync(path.join(ROOT, 'data/timeflow-profiles.json'), 'utf8');
  assert.equal(/https?:\/\//i.test(profTxt), false);

  const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(swTxt.includes("'./core/celestial-index.js'"), 'sw.js must precache core/celestial-index.js');

  const appTxt = fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8');
  assert.ok(appTxt.includes('./data/assets-manifest.json'), 'ui/app.js must load assets-manifest.json');
});
