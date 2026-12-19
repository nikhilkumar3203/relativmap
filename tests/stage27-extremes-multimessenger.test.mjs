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

test('Observatory Extremes sub-tab connects BH/NS/Magnetar profiles cleanly to gr.js & bridges to Gravity', async () => {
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

    // Switch to Extremes sub-tab -> default Sgr A* (gentle horizon tidal acceleration)
    obsEl.querySelector('[data-osub="extremes"]').dispatchEvent({ type: 'click' });
    assert.equal(obsEl.querySelector('#obs-panel-extremes').style.display, 'flex');
    assert.ok(obsEl.querySelector('#obs-ext-metrics').textContent.includes('GENTLE AT HORIZON'));

    // Bridge to Gravity maps Sgr A* cleanly
    obsEl.querySelector('#obs-ext-gravity-btn').dispatchEvent({ type: 'click' });
    assert.equal(engine.bus.getSnapshot().activeWorkspace, 'gravity');
    assert.equal(engine.bus.getSnapshot().bodyId, 'sgr-a-star');

    // Switch filter to Stellar BH -> Cygnus X-1 spaghettifies outside horizon
    obsEl.querySelector('#obs-ext-filters [data-efilt="stellar-bh"]').dispatchEvent({ type: 'click' });
    const extSel = obsEl.querySelector('#obs-ext-sel');
    extSel.value = 'cygnus-x1';
    extSel.dispatchEvent({ type: 'change' });
    assert.ok(obsEl.querySelector('#obs-ext-metrics').textContent.includes('SPAGHETTIFIES'));

    // Filter to Pulsars -> Crab Pulsar hides spin slider and displays surface redshift z & density
    obsEl.querySelector('#obs-ext-filters [data-efilt="pulsar"]').dispatchEvent({ type: 'click' });
    extSel.value = 'crab-pulsar';
    extSel.dispatchEvent({ type: 'change' });
    assert.equal(obsEl.querySelector('#obs-ext-spin-wrap').style.display, 'none');
    assert.ok(obsEl.querySelector('#obs-ext-metrics').textContent.includes('g/cm'));
  });
});

test('Observatory Multi-Messenger sub-tab displays explicit non-detections & exact photon messenger converter', async () => {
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

    obsEl.querySelector('[data-osub="multimessenger"]').dispatchEvent({ type: 'click' });
    assert.equal(obsEl.querySelector('#obs-panel-multimessenger').style.display, 'flex');

    // 8 channels present on GW170817; clicking Neutrino explains explicit non-detection
    const chButtons = obsEl.querySelectorAll('#obs-mm-channels button');
    assert.equal(chButtons.length, 8);
    obsEl.querySelector('#obs-mm-channels [data-mmch="neutrino"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-mm-channel-detail').textContent.includes('NOT DETECTED'));
    assert.ok(obsEl.querySelector('#obs-mm-channel-detail').textContent.includes('off-axis'));

    // Select SN 1987A and inspect GW channel -> pre-LIGO explanation
    const evSel = obsEl.querySelector('#obs-mm-event');
    evSel.value = 'sn1987a';
    evSel.dispatchEvent({ type: 'change' });
    obsEl.querySelector('#obs-mm-channels [data-mmch="gw"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-mm-channel-detail').textContent.includes('1987'));

    // Photon converter preset updates energy/band dynamically (X-Ray 5 keV)
    obsEl.querySelector('#obs-mm-wave-pills [data-wave="2.48e-10"]').dispatchEvent({ type: 'click' });
    assert.ok(obsEl.querySelector('#obs-mm-photon-metrics').textContent.includes('X-ray'));
  });
});

test('Stage Obs-5 (v3.5.0) version, precache, manual, and README parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 30500);
  assert.equal(pkg.version, MANUAL_VERSION);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const manualText = JSON.stringify(MANUAL_CHAPTERS);
  assert.ok(manualText.includes('Extreme Cosmic Objects & Multi-Messenger Astronomy'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/v[3-9]\./.test(readme) && readme.includes('Multi-Messenger'));
});
