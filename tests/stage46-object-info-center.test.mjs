import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { buildObjectSchematicSvg, INFO_SECTIONS } from '../ui/timeflow-info-dialog.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5.2-4 pure profiles: all 40 catalog objects valid, zero external URLs & physical accuracy checkpoints', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const catalog = engine.ephemeris.listBodies();

  assert.equal(catalog.length, 40);
  const rawProfText = readFileSync(join(ROOT_DIR, 'data', 'timeflow-profiles.json'), 'utf8');
  assert.ok(!/https?:\/\//i.test(rawProfText), 'Curated profile JSON must stay strictly offline with zero external URLs');

  const split = engine.time.createSplitEpoch(2451545.0);
  const snap = engine.ephemeris.getAllStatesAtEpoch(split, { frameOrigin: 'helio' }).value;

  for (const body of catalog) {
    assert.equal(engine.timeflowProfiles.hasProfile(body.id), true, `Missing curated profile for ${body.id}`);
    const res = engine.timeflowProfiles.buildObjectProfile(body.id, {
      snapshot: snap,
      refId: 'earth',
      tdbSplit: split,
      simMode: 'ephemeris',
    });
    assert.equal(engine.accuracy.isValidScienceResult(res), true, `${body.id} profile must return valid frozen ScienceResult`);
    assert.ok(res.value.overview.summary.length > 20);
    assert.ok(res.value.structureComposition.interiorLayers.length >= 1);
    assert.ok(res.value.discoveryExploration.sources.length >= 1);
  }

  // Earth physical checkpoints: g ~ 9.82 m/s^2, v_esc ~ 11.186 km/s, r_s ~ 8.87 mm, S(1 AU) ~ 1361 W/m^2
  const earthP = engine.timeflowProfiles.buildObjectProfile('earth', { snapshot: snap, refId: 'sun', tdbSplit: split }).value;
  assert.ok(Math.abs(earthP.physicalProperties.surfaceGravity_ms2 - 9.82) < 0.05);
  assert.ok(Math.abs(earthP.physicalProperties.escapeVelocity_kms - 11.186) < 0.02);
  assert.ok(Math.abs(earthP.physicalProperties.schwarzschildRadius_m - 0.00887) < 0.0002);
  assert.ok(Math.abs(earthP.timeRelativity.solarIrradiance_Wm2 - 1361) < 60);
  assert.ok(earthP.overview.childBodies.some((c) => c.id === 'moon'));

  // Halley highly eccentric bound orbit q ~ 0.586 AU, Q ~ 35.08 AU
  const halleyP = engine.timeflowProfiles.buildObjectProfile('halley', { snapshot: snap, refId: 'earth', tdbSplit: split }).value;
  assert.equal(halleyP.orbitalDynamics.isHyperbolic, false);
  assert.ok(Math.abs(halleyP.orbitalDynamics.periapsis_AU - 0.586) < 0.01);
  assert.ok(Math.abs(halleyP.orbitalDynamics.apoapsis_AU - 35.08) < 0.05);

  // 'Oumuamua hyperbolic e > 1, apoapsis = null, v_inf ~ 26.33 km/s, unmeasured mass explicitly null
  const oumP = engine.timeflowProfiles.buildObjectProfile('oumuamua', { snapshot: snap, refId: 'earth', tdbSplit: split }).value;
  assert.equal(oumP.orbitalDynamics.isHyperbolic, true);
  assert.equal(oumP.orbitalDynamics.apoapsis_AU, null);
  assert.ok(Math.abs(oumP.orbitalDynamics.hyperbolicVinf_kms - 26.33) < 0.15);
  assert.equal(oumP.physicalProperties.mass_kg, null, 'Unknown mass on interstellar object must stay explicitly null');

  // ISS SGP4 parsed inclination ~51.64 deg & spacecraft detail
  const issP = engine.timeflowProfiles.buildObjectProfile('iss', { snapshot: snap, refId: 'earth', tdbSplit: split }).value;
  assert.equal(issP.isArtificial, true);
  assert.ok(Math.abs(issP.orbitalDynamics.inclination_deg - 51.64) < 0.05);
  assert.ok(issP.structureComposition.spacecraftDetail?.agency.includes('NASA'));
  assert.ok(issP.discoveryExploration.ephemerisCaution.includes('TLE'));

  // Sandbox mode flags HYPOTHETICAL_MODEL cleanly
  const sbRes = engine.timeflowProfiles.buildObjectProfile('earth', { snapshot: { ...snap, isHypothetical: true }, simMode: 'sandbox' });
  assert.equal(sbRes.value.qualityTag, 'HYPOTHETICAL_MODEL');

  // Category SVG generators produce clean offline vectors
  for (const id of ['sun', 'saturn', 'bennu', 'halley', 'iss', 'oumuamua']) {
    const p = engine.timeflowProfiles.buildObjectProfile(id, { snapshot: snap, tdbSplit: split }).value;
    const svg = buildObjectSchematicSvg(p.diagramSpec, p.name);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${id} schematic SVG must render cleanly`);
  }
});

test('Stage 5.2-4 UI integration: 7-section Object Info Centre, Context Menu triggers, SVG diagrams & v5.1.4 parity', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;

    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();

      // Open directly from Telemetry header "Object Info" button
      const openBtn = tfEl.querySelector('#tf-open-info-btn');
      assert.ok(openBtn, '#tf-open-info-btn must be present inside Telemetry header');
      openBtn.click();

      assert.equal(view.getInfoDialogState().isOpen, true);
      const dlg = document.getElementById('tf-info-dialog');
      assert.ok(dlg, '#tf-info-dialog mounted in document');
      assert.equal(dlg.querySelectorAll('[data-tfinfotab]').length, INFO_SECTIONS.length, 'All 7 sections accessible');
      assert.ok(dlg.querySelector('.tf-info-controls .guide-points'), 'Dialog includes inline guide-points');

      // Jump from Jupiter Overview directly to Moon Io pill inside hierarchy
      tfEl.querySelector('#tf-body-select').value = 'jupiter';
      tfEl.querySelector('#tf-body-select').dispatchEvent({ type: 'change' });
      view.openObjectInfo('jupiter', 'overview');
      const ioJump = dlg.querySelector('[data-tfinfo-jump="io"]');
      assert.ok(ioJump, 'Jupiter Overview lists child moon Io');
      ioJump.click();
      assert.equal(view.getInfoDialogState().activeBodyId, 'io');
      assert.equal(tfEl.querySelector('#tf-body-select').value, 'io');

      // Verify all 7 tabs switch cleanly on Io & show parent Host / Resonance / Schematics SVG
      for (const sec of INFO_SECTIONS) {
        dlg.querySelector(`[data-tfinfotab="${sec.id}"]`).click();
        assert.equal(view.getInfoDialogState().activeTab, sec.id);
      }
      assert.ok(dlg.querySelector('.tf-info-svg'), 'Tab 7 renders offline SVG schematic');

      // Favourite button & Track button inside Info Centre update live view state
      dlg.querySelector('#tf-info-fav-btn').click();
      assert.ok(view.getFavourites().includes('io'), 'Info Centre Favourite toggles view favourite list');
      dlg.querySelector('#tf-info-track-btn').click();
      assert.equal(view.isTrackingObject(), true, 'Info Centre Track toggles tracking');

      // Launching from Context Menu -> Mission Info on ISS opens Structure/Mission tab cleanly
      view.closeObjectInfo();
      view.openObjectMenu({
        bodyId: 'iss',
        candidates: [{ id: 'iss', name: 'ISS (ZARYA)' }],
        x: 160,
        y: 160,
        stageWidth: 360,
        stageHeight: 480,
        expandMore: true,
      });
      tfEl.querySelector('#tf-context-menu [data-tfctx-action="mission-info"]').click();
      assert.equal(view.getInfoDialogState().isOpen, true);
      assert.equal(view.getInfoDialogState().activeBodyId, 'iss');
      assert.equal(view.getInfoDialogState().activeTab, 'structure');
      assert.ok(dlg.querySelector('#tf-info-body').textContent.includes('NASA / Roscosmos'));

      // Assert v5.1.4 & sw.js precache parity
      const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
      const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
      assert.ok(maj * 10000 + min * 100 + pat >= 50104, `Expected >= 5.1.4, got ${pkg.version}`);
      const swTxt = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
      assert.ok(swTxt.includes('./data/timeflow-profiles.json'));
      assert.ok(swTxt.includes('./core/physics/timeflow-profiles.js'));
      assert.ok(swTxt.includes('./ui/timeflow-info-dialog.js'));
      assert.ok(swTxt.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'index.html'), 'utf8').includes(`v${pkg.version}`));
      assert.ok(readFileSync(join(ROOT_DIR, 'ui', 'manual-content.js'), 'utf8').includes(`MANUAL_VERSION = '${pkg.version}'`));
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
