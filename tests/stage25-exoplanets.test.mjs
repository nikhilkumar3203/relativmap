import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Observatory Exoplanets sub-tab mounts search, filters, system pills, albedo T_eq, and non-habitability caveat', async () => {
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

    // Switch to Exoplanets sub-tab
    obsEl.querySelector('[data-osub="exoplanets"]').dispatchEvent({ type: 'click' });
    assert.equal(obsEl.querySelector('#obs-panel-exoplanets').style.display, 'flex');

    // Default TRAPPIST-1 e shows all 7 sibling TRAPPIST-1 pills + non-habitability caveat
    assert.equal(obsEl.querySelectorAll('#obs-exo-sys-pills button').length, 7);
    assert.ok(obsEl.querySelector('#obs-exo-habitability-callout').textContent.includes('NOT a Habitability Label'));
    assert.ok(obsEl.querySelector('#obs-exo-cmp-metrics').textContent.includes('Period Ratio'));

    // Search for "51 Peg" narrows dropdown to 51 Pegasi b and marks radius as Unmeasured (RV)
    const searchInp = obsEl.querySelector('#obs-exo-search');
    searchInp.value = '51 Peg';
    searchInp.dispatchEvent({ type: 'input' });
    assert.ok(obsEl.querySelector('#obs-exo-metrics').textContent.includes('Unmeasured (RV)'));
    assert.ok(obsEl.querySelector('#obs-exo-metrics').textContent.includes('min M sin i'));

    // Clear search, test Bond Albedo slider lowers equilibrium temperature
    searchInp.value = '';
    searchInp.dispatchEvent({ type: 'input' });
    const albedoInp = obsEl.querySelector('#obs-exo-albedo');
    albedoInp.value = '0';
    albedoInp.dispatchEvent({ type: 'input' });
    const tLowAlbedo = obsEl.querySelector('#obs-exo-metrics').textContent;
    albedoInp.value = '75';
    albedoInp.dispatchEvent({ type: 'input' });
    const tHighAlbedo = obsEl.querySelector('#obs-exo-metrics').textContent;
    assert.notEqual(tLowAlbedo, tHighAlbedo);
  });
});

test('Stage Obs-3 (v3.3.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 30300);
  assert.equal(pkg.version, MANUAL_VERSION);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Exoplanet Exploration Laboratory') && manualText.includes('Bond Albedo'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/v[3-9]\./.test(readme) && readme.includes('Exoplanet'));
});
