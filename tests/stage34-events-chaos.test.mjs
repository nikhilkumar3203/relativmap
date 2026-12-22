import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = createRelativEngine(loadDataBundleFromDisk());

test('Stage TF-5 Documented Events catalog and Alignment/Conjunction scanner detect historical configurations', () => {
  const allEv = engine.timeflowAnalysis.listEvents();
  assert.equal(allEv.length, 10);
  const alignments = engine.timeflowAnalysis.listEvents({ category: 'alignment' });
  assert.ok(alignments.some((e) => e.id === 'conj-2020') && alignments.some((e) => e.id === 'venus-transit-2012'));

  // 2020-12-21 Great Conjunction -> Jupiter & Saturn within ~0.10 deg geocentric separation
  const conjRes = engine.timeflowAnalysis.scanAlignments(2459205.263889);
  const closest = conjRes.value.geocentricPairings[0];
  assert.ok(['jupiter', 'saturn'].includes(closest.idA) && ['jupiter', 'saturn'].includes(closest.idB));
  assert.ok(closest.geocentricSep_deg < 0.25, `Expected ~0.1 deg Jup-Sat separation, got ${closest.geocentricSep_deg}`);
  assert.equal(closest.isCloseConjunction, true);

  // 2012-06-06 Transit of Venus -> Inferior Conjunction classification
  const transitRes = engine.timeflowAnalysis.scanAlignments(2456084.5625);
  const venusRow = transitRes.value.planetaryElongations.find((p) => p.id === 'venus');
  assert.equal(venusRow.phaseTag, 'Inferior Conjunction');
  assert.ok(venusRow.elongation_deg < 5.0);
});

test('Stage TF-5 Orbital Resonance analyzer computes 4:2:1 Galilean, 3:2 Neptune-Pluto, 5:2 & Kirkwood gaps', () => {
  const res = engine.timeflowAnalysis.analyzeResonances(2451545.0);
  assert.equal(res.value.resonances.length, 4);
  assert.ok(Math.abs(res.value.pEuOverPIo - 2.007) < 0.01);
  assert.ok(Math.abs(res.value.pGaOverPIo - 4.044) < 0.01);
  assert.ok(Math.abs(res.value.nepPluRatio - 1.505) < 0.02);
  assert.ok(Math.abs(res.value.jupSatRatio - 2.483) < 0.02);
  assert.ok(res.value.kirkwoodAU.r31 > 2.45 && res.value.kirkwoodAU.r31 < 2.55);
});

test('Stage TF-5 Secular Chaos & Solar Evolution couples astrophysics track and enforces >5 Myr uncertainty guard', () => {
  const now = engine.timeflowAnalysis.evaluateSecularChaos(0).value;
  assert.equal(now.deterministicPhasesValid, true);
  assert.equal(now.showChaosRings, false);
  assert.ok(Math.abs(now.solarLuminosity_L - 1.0) < 1e-6);

  // +15 Myr crosses Lyapunov chaos horizon -> full phase uncertainty rings & EDUCATIONAL_VISUAL tier
  const chaos15 = engine.timeflowAnalysis.evaluateSecularChaos(1.5e7);
  assert.equal(chaos15.tier, engine.accuracy.ACCURACY_TIERS.EDUCATIONAL_VISUAL);
  assert.equal(chaos15.value.deterministicPhasesValid, false);
  assert.equal(chaos15.value.showChaosRings, true);
  assert.ok(chaos15.value.phaseSpread_deg >= 350);

  // +6.5 Gyr Red Giant Branch from coupled astrophysics.stellarEvolutionTrack(1.0)
  const rgb = engine.timeflowAnalysis.evaluateSecularChaos(6.5e9).value;
  assert.ok(rgb.solarRadius_AU > 0.25 && rgb.solarLuminosity_L > 100);
  assert.ok(rgb.innerOrbitNote.includes('Mercury') && rgb.innerOrbitNote.includes('Venus'));

  // +8.0 Gyr White Dwarf cooling remnant (~0.503 M_sun from Kalirai 2008)
  const wd = engine.timeflowAnalysis.evaluateSecularChaos(8.0e9).value;
  assert.ok(Math.abs(wd.solarMass_M - 0.503) < 0.02);
});

test('Stage TF-5 UI Explorers jump events, scan conjunctions, focus resonances & trigger >5 Myr chaos rings in mock-dom', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    const view = mountTimeflowView(tfEl, { engine, inspector, toast, exportDialog: null });
    view.onShow();

    // Events explorer filter + Jump
    assert.equal(view.getActiveAnalysisTab(), 'events');
    tfEl.querySelector('[data-tfevcat="alignment"]').click();
    tfEl.querySelector('[data-tfeventjump="conj-2020"]').click();
    assert.ok(Math.abs(engine.time.splitEpochToJD(view.getAccumulator().getEpoch()) - 2459205.263889) < 1e-4);

    // Alignments scanner sees Jup-Sat 0.10 deg conjunction and links pair
    tfEl.querySelector('[data-tfanalysistab="alignments"]').click();
    assert.equal(view.getActiveAnalysisTab(), 'alignments');
    assert.ok(tfEl.querySelector('#tf-analysis-body').textContent.includes('CLOSE CONJUNCTION'));
    tfEl.querySelector('#tf-focus-pair-btn').click();
    assert.ok(['jupiter', 'saturn'].includes(engine.bus.getSnapshot().tfBodyId));

    // Resonances explorer focuses Galilean system
    tfEl.querySelector('[data-tfanalysistab="resonances"]').click();
    assert.ok(tfEl.querySelector('#tf-analysis-body').textContent.includes('Galilean Moons Laplace Lock'));
    tfEl.querySelector('[data-tfresfocus="galilean-laplace"]').click();
    assert.equal(engine.bus.getSnapshot().tfScaleMode, 'local');

    // Deep-Time Secular Chaos activates canvas phase rings & restores cleanly
    tfEl.querySelector('[data-tfanalysistab="chaos"]').click();
    tfEl.querySelector('[data-tfchaos="15000000"]').click();
    assert.equal(view.getChaosProfile()?.showChaosRings, true);
    assert.ok(tfEl.querySelector('#tf-chaos-callout').textContent.includes('phase-uncertainty rings'));

    tfEl.querySelector('[data-tfchaos="7200000000"]').click();
    assert.ok(view.getChaosProfile().solarRadius_AU > 0.4);

    tfEl.querySelector('[data-tfchaos="0"]').click();
    assert.equal(view.getChaosProfile(), null);

    view.destroy();
  });
});

test('Stage TF-5 v4.5.0+ parity: 54+ benchmarks, 32+ formulas, precache & manual sync', () => {
  const report = engine.runBenchmarks();
  assert.ok(report.total >= 54 && report.allPassed === true, `Expected >=54 passing benchmarks, got ${report.total}`);
  assert.ok(engine.formulas.list().length >= 32);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(MANUAL_VERSION, pkg.version);
  assert.ok(semverToVersionCode(pkg.version) >= 40500);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok((sw.includes(`relativmap-v${pkg.version}-release`) || sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`)) && sw.includes('./core/physics/timeflow-analysis.js'));

  const tfChapterText = JSON.stringify(MANUAL_CHAPTERS.find((c) => c.id === 'timeflow'));
  assert.ok(tfChapterText.includes('Lyapunov Chaos') && tfChapterText.includes('Laplace Lock') || tfChapterText.includes('Laplace'));
});
