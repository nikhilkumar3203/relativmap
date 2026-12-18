import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { WORKSPACES } from '../core/bus.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Experiment Bus includes cosmos workspace and validates cosmoModelId & cosmoRedshift', () => {
  assert.ok(WORKSPACES.includes('cosmos'));
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const snap = engine.bus.getSnapshot();
  assert.equal(snap.cosmoModelId, 'planck-2018');
  assert.equal(snap.cosmoRedshift, 1.0);

  engine.bus.publish({ activeWorkspace: 'cosmos', cosmoModelId: 'shoes-2022', cosmoRedshift: 10.6 });
  const next = engine.bus.getSnapshot();
  assert.equal(next.activeWorkspace, 'cosmos');
  assert.equal(next.cosmoModelId, 'shoes-2022');
  assert.equal(next.cosmoRedshift, 10.6);

  assert.throws(() => engine.bus.publish({ cosmoRedshift: -1.0 }), (e) => e.code === 'OUT_OF_RANGE');
  assert.throws(() => engine.bus.publish({ cosmoModelId: '  ' }), (e) => e.code === 'INVALID_VALUE');
});

test('Cosmos 6th workspace mounts cleanly in mock DOM across Expansion & Distances/Redshift sub-tabs', async () => {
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

    // 1. Default Expansion & Grid tab renders Hubble, Scale Factor, and Recession metrics
    assert.ok(cosEl.textContent.includes('Hubble Rate H(z)'));
    assert.ok(cosEl.textContent.includes('Recession v_rec (Now)'));
    assert.ok(cosEl.textContent.includes('Proper Now vs c·t_L'));

    // 2. Preset selector switches Planck 2018 -> SH0ES 2022 (updates t0 from 13.795 to 12.723 Gyr)
    const presetSel = cosEl.querySelector('#cos-preset');
    presetSel.value = 'shoes-2022';
    presetSel.dispatchEvent({ type: 'change' });
    assert.ok(cosEl.textContent.includes('12.723 Gyr'), `Expected SH0ES t0 12.723 Gyr, got:\n${cosEl.textContent}`);

    // 3. Target pill jumps to CMB z=1089.92
    const cmbBtn = cosEl.querySelector('[data-tz="1089.92"]');
    cmbBtn.dispatchEvent({ type: 'click' });
    assert.ok(cosEl.querySelector('#cos-z-lbl').textContent.includes('1089.92'));

    // 4. Switch to Distances & Redshift sub-tab
    const distSubBtn = cosEl.querySelector('[data-csub="distances"]');
    distSubBtn.dispatchEvent({ type: 'click' });
    assert.equal(cosEl.querySelector('#cos-panel-distances').style.display, 'flex');
    assert.ok(cosEl.textContent.includes('Angular-Diameter (D_A)'));
    assert.ok(cosEl.textContent.includes('Luminosity Distance (D_L)'));
    assert.ok(cosEl.textContent.includes('Etherington'));

    // 5. Emission line switcher updates Cosmological vs Doppler vs Gravity comparator
    cosEl.querySelector('[data-tz="1"]').dispatchEvent({ type: 'click' });
    const haBtn = cosEl.querySelector('[data-cnm="656.3"]');
    haBtn.dispatchEvent({ type: 'click' });
    assert.ok(cosEl.querySelector('#cos-red-metrics').textContent.includes('1312.6 nm'));
  });
});

test('Stage 19 (v2.7.0) index tabbar, CSS grid, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.equal(pkg.version, '2.7.0');
  assert.ok(semverToVersionCode(pkg.version) >= 20700);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));
  assert.ok(html.includes('id="tab-cosmos"') && html.includes('id="panel-cosmos"'));

  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(css.includes('repeat(6,'), 'Expected 6-column tabbar CSS grid');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./render/cosmos-canvas.js'") && sw.includes("'./ui/cosmos-view.js'"));
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v2\.7\.0-[a-z0-9-]+';/);

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(MANUAL_CHAPTERS.some((c) => c.id === 'cosmos'));
  for (const term of ['Comoving', 'Etherington', 'Planck 2018 vs SH0ES 2022']) {
    assert.ok(manualText.includes(term), `Manual missing Stage 19 term: ${term}`);
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('v2.7.0') && readme.includes('Cosmos'));
});
