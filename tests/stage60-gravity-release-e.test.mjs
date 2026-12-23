import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  buildGravityIntentFromTimeflow,
  buildGravityIntentFromObservatory,
  buildGravityIntentFromCosmos,
  buildGravityIntentFromAtlas,
} from '../core/gravity-handoff.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage E: v6.0.0-alpha.1+ version, manual, SW precache completeness & APK CI parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 60000);
  assert.equal(MANUAL_VERSION, pkg.version);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`), `index.html must show v${pkg.version}`);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const [baseVer, preVer] = pkg.version.split('-');
  const expectedCache = `relativmap-v${baseVer}-${(preVer || 'release').replace(/\./g, '-')}`;
  assert.equal(sw.includes(`const CACHE_VERSION = '${expectedCache}';`), true);

  // Every runtime JS module under core/, render/, ui/, workers/ (except data-node.js) must be precached
  const missing = [];
  for (const dir of ['core', 'render', 'ui', 'workers']) {
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const rel = path.posix.join(d, ent.name);
        if (ent.isDirectory()) walk(rel);
        else if (ent.name.endsWith('.js') && ent.name !== 'data-node.js') {
          if (!sw.includes(`'./${rel}'`)) missing.push(rel);
        }
      }
    };
    walk(dir);
  }
  assert.deepEqual(missing, [], `Unprecached runtime modules in sw.js: ${missing.join(', ')}`);

  const apkYml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  for (const rel of [
    'core/gravity-handoff.js',
    'render/gravity-clocks-canvas.js',
    'render/muon-canvas.js',
    'ui/gravity-export.js',
  ]) {
    assert.ok(apkYml.includes(`assets/public/${rel}`), `build-apk.yml missing ${rel}`);
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must remain strictly offline`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must not use geolocation`);
  }

  const gravChapter = MANUAL_CHAPTERS.find((c) => c.id === 'gravity');
  const gravText = JSON.stringify(gravChapter);
  for (const term of [
    'Gravity Clock Lab',
    'Lock Canvas Drag',
    'N-Pole Latitude Inset',
    'Deterministic Cohort',
    'Lens Mass Multiplier',
    'Sobral',
    'Wide Log Sliders',
  ]) {
    assert.ok(gravText.includes(term), `Manual Gravity chapter missing Stage E term: ${term}`);
  }
});

test('Stage E: full 40 Timeflow + 11 Observatory + Cosmos + Atlas round-trip into mounted Gravity with zero idle loops', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const gEl = document.createElement('section');
    document.body.appendChild(gEl);
    const gView = mountGravityView(gEl, { engine, inspector, toast, exportDialog: null });

    try {
      // Every single Timeflow body mounts without throwing
      for (const bodyMeta of engine.ephemeris.listBodies()) {
        const parentMeta = bodyMeta.parentId ? engine.ephemeris.getBody(bodyMeta.parentId) ?? null : null;
        const orbR = bodyMeta.parentId && bodyMeta.elements?.a_AU
          ? bodyMeta.elements.a_AU * engine.constants.AU.value
          : bodyMeta.parentId && bodyMeta.orbit?.a_km
            ? bodyMeta.orbit.a_km * 1000
            : null;
        engine.bus.publish({
          gravityIntent: buildGravityIntentFromTimeflow({ bodyMeta, parentMeta, orbitalRadius_m: orbR }),
        });
      }

      // Every single Observatory extreme mounts without throwing
      for (const ext of engine.observatoryCatalog.extremes) {
        engine.bus.publish({
          gravityIntent: buildGravityIntentFromObservatory(ext, engine.constants),
        });
      }

      // Cosmos & Atlas round-trips
      engine.bus.publish({
        gravityIntent: buildGravityIntentFromCosmos({ zLens: 0.4, zSource: 1.8, lensSolarMass: 5e12, modelId: 'planck-2018' }),
      });
      assert.equal(gEl.querySelector('#g-panel-lensing').style.display, 'flex');

      engine.bus.publish({
        gravityIntent: buildGravityIntentFromAtlas({ altA_m: 159, altB_m: 8848.86, labelA: 'Jamshedpur', labelB: 'Everest' }),
      });
      assert.equal(gEl.querySelector('#g-panel-ladder').style.display, 'flex');

      // Visit every sub-tab & verify zero idle animation running anywhere
      for (const tab of ['ladder', 'spacetime', 'hk', 'muons', 'lensing', 'eclipse', 'orbits']) {
        gEl.querySelector(`[data-gsub="${tab}"]`).click();
      }
      gView.onHide();
      assert.equal(gView.getClocksTelemetry().running, false);
      assert.equal(gView.getSwirlRunning(), false);
      assert.equal(gView.getHkRunning(), false);
      assert.equal(gView.getMuonRunning(), false);
      assert.equal(gView.getGwRunning(), false);
    } finally {
      gView.destroy();
    }
  });
});
