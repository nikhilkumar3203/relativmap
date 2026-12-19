import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRelativEngine } from '../core/engine.js';
import { loadDataBundleFromDisk } from '../core/data-node.js';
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

test('Stage 8.1 Alien Star Systems: TRAPPIST-1 (7 worlds) & Circumbinary Twin Suns run stably in N-Body', () => {
  const engine = makeEngine();

  // TRAPPIST-1 pulled straight from observatory catalog (star + 7 planets b..h = 8 bodies)
  const trap = engine.exoWorlds.buildExoSystem('trappist-1');
  assert.equal(trap.value.bodies.length, 8);
  assert.ok(Math.abs(trap.value.starMassSolar - 0.0898) < 1e-4);
  assert.ok(trap.value.hzInner_AU < 0.05 && trap.value.hzOuter_AU < 0.1);

  const simTrap = engine.nbody.createSimulation({
    bodies: trap.value.bodies,
    integrator: 'yoshida4',
    dt_s: trap.value.defaultDt_s,
    centerBarycenter: true,
  });
  for (let i = 0; i < 48; i += 1) {
    engine.nbody.stepSimulation(simTrap, 3600);
  }
  const snapTrap = engine.nbody.getSnapshot(simTrap).value;
  assert.ok(snapTrap.energyDriftRel < 1e-6, `Expected < 1e-6 drift, got ${snapTrap.energyDriftRel}`);

  // Circumbinary Twin Suns
  const bin = engine.exoWorlds.buildExoSystem('circumbinary-twin');
  assert.equal(bin.tier, 'HYPOTHETICAL');
  assert.ok(bin.value.bodies.some((b) => b.id === 'companion-star'));
  const simBin = engine.nbody.createSimulation({
    bodies: bin.value.bodies,
    integrator: 'yoshida4',
    dt_s: bin.value.defaultDt_s,
    isHypothetical: true,
  });
  for (let d = 0; d < 20; d += 1) engine.nbody.stepSimulation(simBin, 86400);
  assert.ok(engine.nbody.getSnapshot(simBin).value.energyDriftRel < 1e-5);
});

test('Stage 8.2 Custom Star Builder (0.08-5.0 Msun): self-consistent luminosity, Teff & HZ planets', () => {
  const engine = makeEngine();
  const res = engine.exoWorlds.buildCustomStarSystem({
    starName: 'Vega-Test',
    mass_solar: 2.0,
    planetCount: 5,
  });
  assert.equal(res.tier, 'HYPOTHETICAL');
  assert.equal(res.value.bodies.length, 6);
  assert.ok(res.value.luminositySolar > 10);
  assert.ok(res.value.hzInner_AU > 3.0);
  const sim = engine.nbody.createSimulation({ bodies: res.value.bodies, dt_s: res.value.defaultDt_s, isHypothetical: true });
  assert.equal(sim.n, 6);
});

test('Stage 8.3 Roche-Limit Tidal Disruption Rings & Surface Impact Flashes', () => {
  const engine = makeEngine();

  // Reference Earth-Moon Fluid Roche ~ 18,380 km (~2.89 R_earth)
  const rRef = engine.exoWorlds.evaluateRocheLimit().value;
  assert.ok(Math.abs(rRef.fluidRoche_hostR - 2.89) < 0.1, `Expected ~2.89 R_earth, got ${rRef.fluidRoche_hostR}`);

  // Place a moonlet well inside Earth's fluid Roche limit (1.6 * R_earth)
  const rE = engine.constants.R_earth_mean.value;
  const gmE = engine.constants.GM_earth.value;
  const simRoche = engine.nbody.createSimulation({
    bodies: [
      { id: 'sun', name: 'Sun', kind: 'star', radius_m: engine.constants.R_sun.value, gm_m3s2: engine.constants.GM_sun.value, rVec: [0, 0, 0], vVec: [0, 0, 0] },
      { id: 'earth', name: 'Earth', kind: 'planet', radius_m: rE, gm_m3s2: gmE, rVec: [engine.constants.AU.value, 0, 0], vVec: [0, 29780, 0] },
      { id: 'moonlet', name: 'Grazing Moonlet', kind: 'moon', radius_m: 1.5e6, gm_m3s2: 4.5e12, rVec: [engine.constants.AU.value + 1.6 * rE, 0, 0], vVec: [0, 29780 + 6200, 0] },
    ],
    dt_s: 300,
    isHypothetical: true,
    centerBarycenter: false,
  });

  const scan = engine.exoWorlds.scanNBodyRocheAndImpacts(simRoche);
  assert.equal(scan.rocheEvents.length, 1);
  assert.ok(scan.rocheEvents[0].title.includes('Roche Limit'));
  assert.ok(scan.rocheEvents[0].ringOuter_m > rE * 2.0);

  // Move moonlet to surface grazing contact -> emits impactFlash with kinetic energy
  const pIdx = 2 * 3;
  simRoche.pos[pIdx] = simRoche.pos[3] + rE * 0.9;
  const scanImp = engine.exoWorlds.scanNBodyRocheAndImpacts(simRoche);
  assert.equal(scanImp.impactFlashes.length, 1);
  assert.ok(scanImp.impactFlashes[0].energy_J > 1e20);
});

test('Stage 8.4 Offline Shareable Scenario Capsules (RMCAP1 & JSON): strict round-trip & malformed rejection', () => {
  const engine = makeEngine();
  const cap = engine.exoWorlds.exportScenarioCapsule({
    title: 'TRAPPIST-1e Sky Test ∞',
    notes: 'Shared from Jamshedpur Android',
    epochJD: 2460676.5,
    simMode: 'nbody',
    exoSystemId: 'trappist-1',
    scaleMode: 'local',
    frameMode: 'sky-dome',
    beta: 0.45,
    bodies: [
      { id: 'sun', name: 'TRAPPIST-1', kind: 'star', radius_m: 8e7, gm_m3s2: 1.19e19, rVec: [0, 0, 0], vVec: [0, 0, 0] },
      { id: 'trappist-1-e', name: 'TRAPPIST-1 e', kind: 'planet', radius_m: 5.8e6, gm_m3s2: 2.75e14, rVec: [4.3e9, 0, 0], vVec: [0, 42000, 0] },
    ],
  });
  assert.ok(cap.shareCode.startsWith('RMCAP1:'));

  const parsedCode = engine.exoWorlds.parseScenarioCapsule(cap.shareCode);
  assert.equal(parsedCode.title, 'TRAPPIST-1e Sky Test ∞');
  assert.equal(parsedCode.bodies.length, 2);
  assert.equal(parsedCode.beta, 0.45);

  const parsedJson = engine.exoWorlds.parseScenarioCapsule(cap.json);
  assert.equal(parsedJson.scaleMode, 'local');

  assert.throws(() => engine.exoWorlds.parseScenarioCapsule('RMCAP1:!!!invalid!!!'), { code: 'INVALID_CAPSULE_CODE' });
  assert.throws(() => engine.exoWorlds.parseScenarioCapsule('{"schemaVersion":"bad"}'), { code: 'UNSUPPORTED_CAPSULE_VERSION' });
});

test('Stage 8.5 UI Integration: Exo Worlds, Star Builder, Roche Demo, Share Capsules & v6.0.0 Parity', async () => {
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

    const exoCtrl = ctrl.getExoWorldsController();
    assert.ok(exoCtrl, 'Exo Worlds controller must mount');
    assert.ok(container.querySelectorAll('#tf-exo-worlds-host .guide-points').length >= 1);

    // 1. Launch TRAPPIST-1 into live N-Body
    const trap = exoCtrl.launchTemplateSystem('trappist-1');
    assert.equal(trap.value.bodies.length, 8);
    assert.equal(exoCtrl.getState().activeTemplateId, 'trappist-1');
    assert.ok(ctrl.getNBodyState().bodies['trappist-1-e']);

    // 2. Switch through tabs ensuring inline .guide-points + Roche demo + Share Capsule
    exoCtrl.setTab('builder');
    assert.ok(container.querySelectorAll('#tf-exo-worlds-host .guide-points').length >= 1);
    const cust = exoCtrl.launchStarBuilderSystem();
    assert.equal(cust.value.templateId, 'star-builder');

    exoCtrl.setTab('roche');
    assert.ok(container.querySelectorAll('#tf-exo-worlds-host .guide-points').length >= 1);
    const rocheScan = exoCtrl.triggerRocheBreakupDemo();
    assert.ok(rocheScan.rocheEvents.length >= 1, 'Grazing moonlet must trigger Roche event');

    exoCtrl.setTab('capsule');
    assert.ok(container.querySelectorAll('#tf-exo-worlds-host .guide-points').length >= 1);
    const cap = exoCtrl.generateCurrentCapsule();
    assert.ok(cap.shareCode.startsWith('RMCAP1:'));

    ctrl.destroy();
  });

  // Version / Offline SW / Manual / README / RELEASE Parity Checks
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const html = readFileSync(join(ROOT_DIR, 'index.html'), 'utf8');
  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  const readme = readFileSync(join(ROOT_DIR, 'README.md'), 'utf8');
  const rel = readFileSync(join(ROOT_DIR, 'RELEASE.md'), 'utf8');

  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 60000);
  assert.ok(html.includes(`v${pkg.version}`));
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`));
  assert.ok(sw.includes('./core/physics/exo-worlds.js'));
  assert.ok(sw.includes('./ui/tf-exo-worlds.js'));
  assert.ok(readme.includes(`v${pkg.version}`) && readme.includes(String(semverToVersionCode(pkg.version))));
  assert.ok(rel.includes('v6.0.0') && rel.includes('60000'));
  const tfChap = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const tfItems = (tfChap?.sections ?? []).flatMap((s) => s.items ?? []);
  assert.ok(tfItems.some((it) => it.term.includes('Alien Star Systems') && it.detail.includes('TRAPPIST-1')));
});
