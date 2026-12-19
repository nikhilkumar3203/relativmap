import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { WORKSPACES } from '../core/bus.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Experiment Bus includes observatory workspace and validates Observatory context keys', () => {
  assert.ok(WORKSPACES.includes('observatory'));
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const snap = engine.bus.getSnapshot();
  assert.equal(snap.obsStarId, 'sun');
  assert.equal(snap.obsCompareStarId, 'sirius-a');

  engine.bus.publish({ activeWorkspace: 'observatory', obsStarId: 'betelgeuse' });
  assert.equal(engine.bus.getSnapshot().activeWorkspace, 'observatory');
  assert.equal(engine.bus.getSnapshot().obsStarId, 'betelgeuse');

  assert.throws(() => engine.bus.publish({ obsStarId: '' }), (e) => e.code === 'INVALID_VALUE');
});

test('Observatory 7th workspace mounts Stellar Observatory, HR filters, comparison, and Evolution Simulator in mock DOM', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const obsEl = document.createElement('section');
    document.body.appendChild(obsEl);
    mountObservatoryView(obsEl, { engine, inspector, toast, exportDialog: null });

    // 1. Default Stars & HR panel displays Sun vs Sirius A telemetry + comparison
    assert.ok(obsEl.querySelector('#obs-star-metrics').textContent.includes('1.000 M☉'));
    assert.ok(obsEl.querySelector('#obs-star-cmp-metrics').textContent.includes('Mass Ratio'));
    assert.ok(obsEl.querySelector('#obs-star-qbadge').textContent.includes('CATALOG'));

    // 2. Filter to White Dwarfs selects Sirius B automatically or makes Sirius B selectable
    obsEl.querySelector('[data-sfilt="wd"]').dispatchEvent({ type: 'click' });
    const starAOpts = obsEl.querySelector('#obs-star-a').innerHTML;
    assert.ok(starAOpts.includes('Sirius B'));
    assert.ok(!starAOpts.includes('Betelgeuse'));

    // 3. Reset filter to All Stars and select Betelgeuse -> displays MODEL EST. quality & radius
    obsEl.querySelector('[data-sfilt="all"]').dispatchEvent({ type: 'click' });
    const starASel = obsEl.querySelector('#obs-star-a');
    starASel.value = 'betelgeuse';
    starASel.dispatchEvent({ type: 'change' });
    assert.ok(obsEl.querySelector('#obs-star-qbadge').textContent.includes('MODEL'));
    assert.ok(obsEl.querySelector('#obs-star-metrics').textContent.includes('764'));

    // 4. Theoretical tracks toggle works cleanly
    const tracksChk = obsEl.querySelector('#obs-hr-tracks');
    tracksChk.checked = false;
    tracksChk.dispatchEvent({ type: 'change' });

    // 5. Switch to Evolution Simulator and verify mass branching (0.05 BD vs 35 BH)
    obsEl.querySelector('[data-osub="evolution"]').dispatchEvent({ type: 'click' });
    assert.equal(obsEl.querySelector('#obs-panel-evolution').style.display, 'flex');
    assert.ok(obsEl.querySelector('#obs-evo-callout').textContent.includes('L5 EDUCATIONAL'));

    obsEl.querySelector('[data-emass="0.05"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-evo-metrics').textContent.includes('Brown Dwarf'));

    obsEl.querySelector('[data-emass="35.0"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-evo-metrics').textContent.includes('Stellar-Mass Black Hole'));
  });
});

test('Stage Obs-2 (v3.2.0) 7-tab layout, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 30200);
  assert.equal(pkg.version, MANUAL_VERSION);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="tab-obs"') && html.includes('id="panel-obs"'));
  assert.ok(html.includes(`>v${pkg.version}<`));

  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(/repeat\([78],/.test(css), 'Expected 7+ column tabbar CSS grid');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./ui/observatory-view.js'") && sw.includes("'./render/observatory-canvas.js'"));
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  assert.ok(MANUAL_CHAPTERS.some((c) => c.id === 'observatory'));
  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Hertzsprung') && manualText.includes('Brown Dwarfs'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/v[3-9]\./.test(readme) && readme.includes('Observatory') && /(Seven|Eight) Workspaces/.test(readme));
});
