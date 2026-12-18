import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Planck 2018 Particle & Event horizons pass benchmark suite (33/33)', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const report = engine.runBenchmarks();
  assert.equal(report.total, 33);
  assert.equal(report.passedCount, 33);
  assert.equal(report.allPassed, true);

  const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
  assert.equal(byId['cosmo-planck18-particle-horizon'].passed, true);
  assert.equal(byId['cosmo-planck18-event-horizon'].passed, true);
});

test('Cosmos 4 sub-tabs mount in mock DOM covering Horizons Light Cone & Evolution Timeline', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const cosEl = document.createElement('section');
    document.body.appendChild(cosEl);
    mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });

    // 1. Switch to Horizons & Cone tab (verify z=0 present horizons first)
    engine.bus.publish({ cosmoRedshift: 0 });
    cosEl.querySelector('[data-csub="horizons"]').dispatchEvent({ type: 'click' });
    assert.equal(cosEl.querySelector('#cos-panel-horizons').style.display, 'flex');
    const horTxt = cosEl.querySelector('#cos-hor-metrics').textContent;
    assert.ok(horTxt.includes('Particle Horizon D_ph'));
    assert.ok(horTxt.includes('Event Horizon D_eh'));
    assert.ok(horTxt.includes('Hubble Sphere R_H'));
    assert.ok(horTxt.includes('16.692 Gly') || horTxt.includes('16.'));

    // Switching to Einstein-de Sitter marks Event Horizon Unbounded cleanly
    const presetSel = cosEl.querySelector('#cos-preset');
    presetSel.value = 'einstein-de-sitter';
    presetSel.dispatchEvent({ type: 'change' });
    assert.ok(cosEl.querySelector('#cos-hor-metrics').textContent.includes('Unbounded (∞)'));

    // Switch back to Planck 2018
    presetSel.value = 'planck-2018';
    presetSel.dispatchEvent({ type: 'change' });

    // 2. Switch to Timeline tab & scrub through BBN, CMB, Future
    cosEl.querySelector('[data-csub="timeline"]').dispatchEvent({ type: 'click' });
    assert.equal(cosEl.querySelector('#cos-panel-timeline').style.display, 'flex');
    assert.ok(cosEl.querySelector('#cos-tl-name').textContent.includes('Recombination'));
    assert.ok(cosEl.querySelector('#cos-tl-callout').textContent.includes('OBSERVATIONAL'));

    const tlSlider = cosEl.querySelector('#cos-tl-slider');
    // BBN (index 0)
    tlSlider.value = '0';
    tlSlider.dispatchEvent({ type: 'input' });
    assert.ok(cosEl.querySelector('#cos-tl-name').textContent.includes('Big Bang Nucleosynthesis'));
    assert.equal(cosEl.querySelector('#cos-tl-jump').disabled, false);

    // Future asymptote (last index) disables jump-to-z >= 0 button cleanly
    tlSlider.value = String(engine.cosmology.milestones.length - 1);
    tlSlider.dispatchEvent({ type: 'input' });
    assert.ok(cosEl.querySelector('#cos-tl-name').textContent.includes('Future'));
    assert.equal(cosEl.querySelector('#cos-tl-jump').disabled, true);
  });
});

test('Stage 20 (v2.8.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(pkg.version, '2.8.0');
  assert.ok(semverToVersionCode(pkg.version) >= 20800);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.8\.0-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  for (const term of ['Observable Horizons & Light Cone', 'Cosmic Evolution Timeline', '33 Checks']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 20 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.8.0') && readme.includes('33') && readme.includes('29'));
});
