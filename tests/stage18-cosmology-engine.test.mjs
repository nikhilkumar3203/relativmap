import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function compositeSimpson(fn, a, b, panels = 2000) {
  const n = panels % 2 === 0 ? panels : panels + 1;
  const h = (b - a) / n;
  let sum = fn(a) + fn(b);
  for (let i = 1; i < n; i += 1) {
    sum += (i % 2 === 0 ? 2 : 4) * fn(a + i * h);
  }
  return (h / 3) * sum;
}

test('Adaptive G7-K15 quadrature agrees with dense Simpson refinement to < 1e-11 relative', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const { adaptiveGaussKronrod } = engine.cosmology._math;

  const gk = adaptiveGaussKronrod((x) => 1 / Math.sqrt(0.3153 * Math.pow(1 + x, 3) + 0.6847), 0, 5);
  const simp = compositeSimpson((x) => 1 / Math.sqrt(0.3153 * Math.pow(1 + x, 3) + 0.6847), 0, 5, 4000);
  const relErr = Math.abs(gk.value - simp) / simp;
  assert.ok(relErr < 1e-11, `Expected relErr < 1e-11, got ${relErr}`);
  assert.ok(gk.estimatedAbsError < 1e-11);
});

test('Exact analytical FLRW models match closed-form ages, distances, and horizons', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.cosmology;

  // 1. Einstein-de Sitter (Omega_m = 1, flat)
  const eds = c.getPreset('einstein-de-sitter');
  const eds0 = c.cosmicAgeAndHorizons(0, eds).value;
  const edsZ3 = c.cosmologicalDistances(3.0, eds).value;
  assert.ok(Math.abs(eds0.presentAge_Gyr - (2 / 3) * eds0.params.tH_Gyr) < 1e-12);
  assert.ok(Math.abs(eds0.properParticleHorizon_Gly - 3 * eds0.presentAge_Gyr) < 1e-10);
  assert.equal(eds0.hasFiniteEventHorizon, false);
  assert.equal(eds0.properEventHorizon_Mpc, null);
  const dcExactEds = 2 * eds0.params.dH_Mpc * (1 - 1 / Math.sqrt(4));
  assert.ok(Math.abs(edsZ3.comovingDistance_Mpc - dcExactEds) < 1e-8);

  // 2. Radiation-only (Omega_r = 1, flat)
  const rad = c.getPreset('radiation-only');
  const rad0 = c.cosmicAgeAndHorizons(0, rad).value;
  assert.ok(Math.abs(rad0.presentAge_Gyr - 0.5 * rad0.params.tH_Gyr) < 1e-12);
  assert.ok(Math.abs(rad0.properParticleHorizon_Gly - rad0.hubbleRadius_Gly) < 1e-10);

  // 3. Empty Milne (Omega_k = 1, open)
  const milne = c.getPreset('milne-open');
  const milne0 = c.cosmicAgeAndHorizons(0, milne).value;
  const milne2 = c.cosmologicalDistances(2.0, milne).value;
  assert.ok(Math.abs(milne0.presentAge_Gyr - milne0.params.tH_Gyr) < 1e-12);
  assert.equal(milne0.hasFiniteParticleHorizon, false);
  assert.equal(milne0.hasFiniteEventHorizon, false);
  assert.ok(Math.abs(milne2.transverseComoving_Mpc - milne0.params.dH_Mpc * Math.sinh(Math.log(3))) < 1e-8);

  // 4. Flat de Sitter (Omega_Lambda = 1)
  const ds = c.getPreset('de-sitter');
  const ds0 = c.cosmicAgeAndHorizons(0, ds).value;
  const ds4 = c.cosmologicalDistances(4.0, ds).value;
  assert.equal(ds0.ageAtZ_Gyr, null);
  assert.equal(ds0.hasFiniteParticleHorizon, false);
  assert.equal(ds0.hasFiniteEventHorizon, true);
  assert.ok(Math.abs(ds0.properEventHorizon_Gly - ds0.hubbleRadius_Gly) < 1e-10);
  assert.ok(Math.abs(ds4.comovingDistance_Mpc - 4.0 * ds0.params.dH_Mpc) < 1e-6);
});

test('Planck 2018 vs SH0ES, Etherington duality, and curved/lensing triangle relations hold', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.cosmology;

  const p18 = c.getPreset('planck-2018');
  const sh22 = c.getPreset('shoes-2022');
  const h18 = c.cosmicAgeAndHorizons(0, p18).value;
  const h22 = c.cosmicAgeAndHorizons(0, sh22).value;

  // Horizons strictly distinct in Planck 2018: R_H (~14.5 Gly) < D_eh (~16.7 Gly) < D_ph (~46.1 Gly)
  assert.ok(h18.hubbleRadius_Gly < h18.properEventHorizon_Gly);
  assert.ok(h18.properEventHorizon_Gly < h18.properParticleHorizon_Gly);
  assert.ok(h18.presentAge_Gyr > 13.75 && h18.presentAge_Gyr < 13.85);
  assert.ok(h22.presentAge_Gyr < h18.presentAge_Gyr); // higher H0 yields younger age

  // Zero redshift boundary
  const d0 = c.cosmologicalDistances(0, p18).value;
  assert.equal(d0.comovingDistance_Mpc, 0);
  assert.equal(d0.luminosityDistance_Mpc, 0);
  assert.equal(d0.lookbackTime_Gyr, 0);
  assert.equal(d0.distanceModulus, null);

  // Etherington reciprocity across flat, open, and closed cosmologies
  for (const presetId of ['planck-2018', 'open-matter', 'closed-matter']) {
    const d = c.cosmologicalDistances(2.5, c.getPreset(presetId)).value;
    assert.ok(Math.abs(d.etheringtonRatio - 1) < 1e-11, `${presetId} Etherington=${d.etheringtonRatio}`);
  }

  // Flat FLRW lensing D_A(zL, zS) equals (D_M(zS) - D_M(zL))/(1 + zS), distinct from Euclidean D_A(zS) - D_A(zL)
  const lensD = c.angularDiameterDistanceBetween(0.5, 2.0, p18).value;
  const ds5 = c.cosmologicalDistances(0.5, p18).value;
  const ds20 = c.cosmologicalDistances(2.0, p18).value;
  assert.ok(Math.abs(lensD.dLS_Mpc - (ds20.transverseComoving_Mpc - ds5.transverseComoving_Mpc) / 3.0) < 1e-9);
  assert.notEqual(Math.round(lensD.dLS_Mpc), Math.round(ds20.angularDiameterDistance_Mpc - ds5.angularDiameterDistance_Mpc));
});

test('Redshift comparisons, expansion history sampler, and invalid-model guards behave accurately', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.cosmology;

  const cmp = c.redshiftComparisons(3.0, { restWavelength_nm: 500, rawParams: c.getPreset('planck-2018') }).value;
  assert.equal(cmp.observedWavelength_nm, 2000);
  assert.equal(cmp.photonEnergyRatio, 0.25);
  assert.ok(cmp.naiveDopplerBeta < 1 && cmp.naiveDopplerBeta > 0.88); // 15/17 = 0.88235
  assert.ok(Math.abs(cmp.equivalentGravityROverRs - 16 / 15) < 1e-12);

  const hist = c.sampleExpansionHistory({ aMin: 0.1, aMax: 2.0, steps: 10, rawParams: c.getPreset('planck-2018') }).value;
  assert.equal(hist.points.length, 11);
  assert.ok(hist.points[10].age_Gyr > hist.points[0].age_Gyr);

  // Quintessence (w = -0.8) finite event horizon test
  const qRes = c.cosmicAgeAndHorizons(0, { H0_km_s_Mpc: 67.36, omegaM: 0.3, omegaLambda: 0.7, w0: -0.8 }).value;
  assert.equal(qRes.hasFiniteEventHorizon, true);
  assert.ok(qRes.properEventHorizon_Gly > qRes.hubbleRadius_Gly);

  // Guards against unphysical redshifts, missing sources, negative densities/H0, and closed bounces
  assert.throws(() => c.cosmologicalDistances(-1.0));
  assert.throws(() => c.cosmologicalDistances(-1.5));
  assert.throws(() => c.angularDiameterDistanceBetween(1.5, 1.0));
  assert.throws(() => c.getPreset('nonexistent') || c.normalizeCosmologyParams('nonexistent'));
  assert.throws(() => c.normalizeCosmologyParams({ omegaM: -0.2 }));
  assert.throws(() => c.normalizeCosmologyParams({ H0_km_s_Mpc: 0 }));
  assert.throws(() => c.hubbleAtRedshift(2.0, { omegaM: 0.1, omegaLambda: 2.0, w0: -1.0, includeRadiation: false }));
});

test('Stage 18 (v2.6.0) benchmarks (31/31), precache, constants, manual, and README parity', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.equal(Object.keys(engine.constants).length, 34);
  assert.ok(engine.cosmology.presets.length >= 8);
  assert.ok(engine.cosmology.milestones.length >= 10);

  const report = engine.runBenchmarks();
  assert.equal(report.total, 31);
  assert.equal(report.passedCount, 31);
  assert.equal(report.allPassed, true);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(pkg.version, '2.6.0');
  assert.ok(semverToVersionCode(pkg.version) >= 20600);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./data/cosmology-presets.json'"));
  assert.ok(sw.includes("'./core/physics/cosmology.js'"));
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.6\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['31 Checks', 'FLRW Cosmology']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 18 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.6.0') && readme.includes('31') && readme.includes('34'));
});
