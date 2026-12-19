import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRelativEngine } from '../core/engine.js';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { STAR_REL_VS, STAR_REL_FS, BH_LENS_VS, BH_LENS_FS } from '../render/shaders/blackhole-lens.js';
import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataBundle = loadDataBundleFromDisk();

function makeEngine(initialWallMs = Date.UTC(2025, 0, 1, 0, 0, 0)) {
  return createRelativEngine(dataBundle, { initialWallMs });
}

test('Stage 7.1 Photon Ride (1c): Sun->Earth 8m19s & grazing Solar Shapiro GR delay/bending', () => {
  const engine = makeEngine();
  const auM = engine.constants.AU.value;
  const rSun = engine.constants.R_sun.value;

  // Sun -> Earth 1.000 AU: t = 1 AU / c = 499.00478 s
  const resSE = engine.relativitySim.evaluatePhotonPulse({
    originPos_m: [0, 0, 0],
    targetPos_m: [auM, 0, 0],
    elapsed_s: 249.50239,
    includeShapiro: true,
  });
  assert.equal(resSE.tier, 'EXACT_MODEL');
  assert.ok(Math.abs(resSE.value.vacuumTime_s - 499.00478) < 0.05);
  assert.ok(Math.abs(resSE.value.progress - 0.5) < 1e-4);
  assert.ok(Math.abs(resSE.value.pulsePos_m[0] - 0.5 * auM) < 1e6);

  // Superior-conjunction grazing photon ray passing at 4*R_sun past Sun triggers positive Shapiro GR lag & limb bending
  const resGrazing = engine.relativitySim.evaluatePhotonPulse({
    originPos_m: [auM, 4 * rSun, 0],
    targetPos_m: [-1.524 * auM, 4 * rSun, 0],
    elapsed_s: 600,
    includeShapiro: true,
  });
  assert.equal(resGrazing.tier, 'WEAK_FIELD_APPROX');
  assert.equal(resGrazing.value.passesSunSide, true);
  assert.equal(resGrazing.value.occultedBySun, false);
  assert.ok(resGrazing.value.shapiroExcess_us > 80, `Expected grazing Shapiro > 80 us, got ${resGrazing.value.shapiroExcess_us}`);
  assert.ok(Math.abs(resGrazing.value.limbDeflection_arcsec - 1.75 / 4) < 0.05);
});

test('Stage 7.2 Black Hole Lab: 1 Msun Replace-Sun preserves GM orbits + Kerr ISCO/Photon/Tidal accuracy', () => {
  const engine = makeEngine();
  const auM = engine.constants.AU.value;

  const bhSun = engine.relativitySim.evaluateBlackHoleLab({ presetId: 'sun-1msun' });
  assert.equal(bhSun.tier, 'EXACT_MODEL');
  assert.equal(bhSun.value.replaceSun, true);
  assert.equal(bhSun.value.earthOrbitInvariant, true);
  assert.ok(Math.abs(bhSun.value.rs_km - 2.95325) < 0.01);
  assert.ok(Math.abs(bhSun.value.photonSphere_m - 1.5 * bhSun.value.rs_m) < 1e-3);
  assert.ok(Math.abs(bhSun.value.isco_m - 3.0 * bhSun.value.rs_m) < 1e-3);

  // High-spin Kerr Cygnus X-1 pulls prograde ISCO tightly below Schwarzschild 6 rg -> ~1.94 rg
  const bhCyg = engine.relativitySim.evaluateBlackHoleLab({ presetId: 'cygnus-x1' });
  assert.ok(bhCyg.value.isco_m < 2.2 * (0.5 * bhCyg.value.rs_m), 'High Kerr prograde ISCO must shrink inward');

  // Verify N-Body Earth orbit at 1 AU stays identical to within numerical precision (GM unchanged!)
  const sim = engine.nbody.createSimulationFromPreset('inner-solar-1pn', 2460400.5);
  const e0 = engine.nbody.getSnapshot(sim).value.bodies.earth.heliocentricDist_AU;
  for (let d = 0; d < 10; d += 1) engine.nbody.stepSimulation(sim, 86400);
  const e10 = engine.nbody.getSnapshot(sim).value.bodies.earth.heliocentricDist_AU;
  assert.ok(Math.abs(e10 - e0) < 0.01 && Math.abs(e0 - 1.0) < 0.03);
  assert.ok(bhSun.value.probeRadius_m === auM);
});

test('Stage 7.3 Relativistic 0-0.995c Cockpit: unit-preserving aberration & bow Doppler blueshift vs stern redshift', () => {
  const engine = makeEngine();

  // At beta = 0.90c: gamma = 1/sqrt(1 - 0.81) ~ 2.294, perp 90 deg star compresses forward to acos(0.90) ~ 25.84 deg!
  const fl = engine.relativitySim.evaluateRelativisticFlight({
    beta: 0.9,
    headingUnit: [0, 1, 0],
    targetDirUnit: [1, 0, 0],
  });
  assert.equal(fl.tier, 'EXACT_MODEL');
  assert.ok(Math.abs(fl.value.gamma - 2.294157) < 1e-4);
  assert.ok(Math.abs(fl.value.perpStarApparentDeg - 25.842) < 0.1, `Expected 25.84 deg, got ${fl.value.perpStarApparentDeg}`);
  assert.ok(fl.value.dopplerBow > 4.0 && fl.value.dopplerStern < 0.3);

  // Arbitrary unit vectors remain strictly normalized |v| === 1 after high-beta aberration (0.995c)
  const testDir = [0.42, -0.71, 0.56];
  const ab = engine.relativitySim.aberrateDirection(testDir, [0, 1, 0], 0.995);
  const mag = Math.hypot(...ab.aberratedDir);
  assert.ok(Math.abs(mag - 1.0) < 1e-12);
});

test('Stage 7.4 Deep-Time Solar Habitable Zone: couples to astrophysics.stellarEvolutionTrack(1.0)', () => {
  const engine = makeEngine();

  const present = engine.relativitySim.evaluateSolarHabitableZone({ age_Gyr: 4.57 });
  assert.equal(present.value.earthInsideHz, true);
  assert.ok(Math.abs(present.value.luminosity_solar - 1.0) < 0.01);
  assert.ok(Math.abs(present.value.hzInner_AU - 0.95) < 0.02);

  const early = engine.relativitySim.evaluateSolarHabitableZone({ age_Gyr: 0.5 });
  assert.ok(early.value.luminosity_solar < 0.78);

  const rgb = engine.relativitySim.evaluateSolarHabitableZone({ age_Gyr: 11.95 });
  assert.ok(rgb.value.luminosity_solar > 500 && rgb.value.hzInner_AU > 20);
  assert.notEqual(rgb.value.earthInsideHz, true);
});

test('Stage 7.5 GLSL ES 1.00 Relativistic Shaders & Offline Assets Sanity', () => {
  for (const [name, src] of [['STAR_REL_VS', STAR_REL_VS], ['STAR_REL_FS', STAR_REL_FS], ['BH_LENS_VS', BH_LENS_VS], ['BH_LENS_FS', BH_LENS_FS]]) {
    assert.ok(typeof src === 'string' && src.length > 80, `${name} must exist`);
    assert.ok(!src.includes('#version 300'), `${name} must stay GLSL ES 1.00 compatible`);
  }
  assert.ok(STAR_REL_VS.includes('uRelBeta') && STAR_REL_VS.includes('uRelGamma') && STAR_REL_VS.includes('uRelHeading'));
  assert.ok(BH_LENS_FS.includes('uSpin') && BH_LENS_FS.includes('uTimeSec'));
});

test('Stage 7.6 UI Integration, Inline Help Points, WebGL Uniform Hooks & v5.9.0 Parity', async () => {
  const engine = makeEngine();
  const store = await createRunsStore();

  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const ctrl = mountTimeflowView(container, {
      engine,
      inspector: { makeBadgeButton: () => document.createElement('button') },
      runsStore: store,
      toast: () => {},
    });
    ctrl.onShow();

    const relCtrl = ctrl.getRelativityLabController();
    assert.ok(relCtrl, 'Relativity Lab controller must mount');
    assert.ok(container.querySelectorAll('#tf-relativity-lab-host .guide-points').length >= 1);

    // 1. Photon pulse launch + progression
    relCtrl.launchPhotonPreset('earth-moon');
    assert.equal(relCtrl.getState().photonActive, true);
    relCtrl.step(0.6, 1);
    assert.ok(relCtrl.getState().photonElapsed_s > 0.5);

    // 2. Replace Sun with 1 Msun Black Hole + Launch Deep-Well Probe
    relCtrl.setTab('blackhole');
    assert.ok(container.querySelectorAll('#tf-relativity-lab-host .guide-points').length >= 1);
    relCtrl.toggleReplaceSunBlackHole(true);
    assert.equal(relCtrl.getState().bhActive, true);
    const probe = relCtrl.launchIscoProbe();
    assert.ok(probe && probe.id === 'craft-bh-probe');

    // 3. Relativistic Cockpit 0.90c
    relCtrl.setTab('cockpit');
    assert.ok(container.querySelectorAll('#tf-relativity-lab-host .guide-points').length >= 1);
    relCtrl.setCockpitBeta(0.9);
    assert.ok(relCtrl.getState().flightResult.gamma > 2.2);

    // 4. Deep-Time Solar HZ 11.95 Gyr
    relCtrl.setTab('habzone');
    assert.ok(container.querySelectorAll('#tf-relativity-lab-host .guide-points').length >= 1);
    relCtrl.setHabitableZoneAge(11.95, true);
    assert.ok(relCtrl.getState().hzResult.hzInner_AU > 20);

    ctrl.destroy();
  });

  // Version / Offline SW / Manual / README / RELEASE Parity Checks
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const html = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  const readme = readFileSync(join(ROOT_DIR, 'README.md'), 'utf8');
  const rel = readFileSync(join(ROOT_DIR, 'RELEASE.md'), 'utf8');

  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 50900);
  assert.ok(html.includes(`v${pkg.version}`));
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`));
  assert.ok(sw.includes('./core/physics/relativity-sim.js'));
  assert.ok(sw.includes('./render/shaders/blackhole-lens.js'));
  assert.ok(sw.includes('./ui/tf-relativity-lab.js'));
  assert.ok(readme.includes(`v${pkg.version}`) && readme.includes(String(semverToVersionCode(pkg.version))));
  assert.ok(rel.includes('v5.9.0') && rel.includes('50900'));
  const tfChap = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const tfItems = (tfChap?.sections ?? []).flatMap((s) => s.items ?? []);
  assert.ok(tfItems.some((it) => it.term.includes('Playable Relativity Lab') && it.detail.includes('Black Hole')));
});
