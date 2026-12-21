import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { MANUAL_VERSION, MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

const STAGE_53_FILES = [
  'render/exploration-camera.js',
  'render/exploration-navigation.js',
  'ui/exploration-controls.js',
  'ui/exploration-hud.js',
  'ui/moon-system-explorer.js',
];

function makeFixedMemStorage() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)) };
}

test('Stage 5.3-4 release parity: v5.3.0, versionCode 50300, SW precache, manual, offline safety & APK CI', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '5.3.0');
  assert.equal(semverToVersionCode(pkg.version), 50300);
  assert.equal(MANUAL_VERSION, '5.3.0');

  const sw = readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`relativmap-v${pkg.version}-release`));
  const apkYml = readFileSync(join(ROOT_DIR, '.github', 'workflows', 'build-apk.yml'), 'utf8');

  for (const rel of STAGE_53_FILES) {
    const abs = join(ROOT_DIR, rel);
    assert.equal(existsSync(abs), true, `Missing ${rel}`);
    assert.ok(sw.includes(`./${rel}`), `sw.js missing ./${rel}`);
    assert.ok(apkYml.includes(`assets/public/${rel}`), `build-apk.yml missing ${rel}`);
    const content = readFileSync(abs, 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `${rel} must remain strictly offline`);
    assert.ok(!content.includes('navigator.geolocation'), `${rel} must not use geolocation`);
  }

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  assert.ok(tfChapter.sections.some((s) => s.items.some((i) => i.term.includes('Free-Flight Camera'))));
  assert.ok(tfChapter.sections.some((s) => s.items.some((i) => i.term.includes('Continuous Interplanetary Travel'))));
  assert.ok(tfChapter.sections.some((s) => s.items.some((i) => i.term.includes('Planetary Moon System Explorer'))));
});

test('Stage 5.3-4 full integration: pause/advance epoch, scale switch, modal dialogs & search during exploration', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document: doc }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);
    const root = new MockElement('div');
    doc.body.appendChild(root);
    const toast = createToastController(new MockElement('div'));
    const view = mountTimeflowView(root, { engine, inspector: { makeBadgeButton: () => new MockElement('button'), openScienceResult() {} }, toast, storageAdapter: makeFixedMemStorage() });
    view.onShow();

    // Start travel to Jupiter while simulation advances
    view.travelToBody('jupiter');
    assert.equal(view.getNavigationState().isTraveling, true);
    const startDist = view.getNavigationState().distanceAU;
    view.tickNow(Date.now() + 2000, 100);
    view.stepExploration(0.05);
    assert.ok(view.getNavigationState().distanceAU < startDist, 'Travel closes distance while simulation runs');

    // Open & close Object Info dialog cleanly mid-exploration
    root.querySelector('#tf-open-info-btn').click();
    assert.equal(view.getInfoDialogState().isOpen, true);
    view.closeObjectInfo();
    assert.equal(view.getInfoDialogState().isOpen, false);

    // Switch scale mode mid-travel (enhanced -> log -> enhanced) without throwing or losing target
    root.querySelector('[data-tfscale="log"]').click();
    assert.equal(view.getNavigationState().targetId, 'jupiter');
    assert.equal(view.getNavigationState().isVisualScale, true);
    root.querySelector('[data-tfscale="enhanced"]').click();
    assert.equal(view.getNavigationState().targetId, 'jupiter');

    // Search still works for new JPL SSD moons (e.g. Phobos)
    view.setSearchQuery('phobos');
    assert.ok(root.querySelector('[data-tfexplorepick="phobos"]'), 'Search finds newly added Phobos');

    // Reset camera restores overview & clears navigation cleanly
    view.resetCamera();
    assert.equal(view.getCameraMode(), 'orbit');
    assert.equal(view.getNavigationState().status, 'idle');

    // Existing ephemeris baseline unaffected
    const ep = engine.time.createSplitEpoch(2451545.0);
    const snap = engine.ephemeris.getAllStatesAtEpoch(ep).value;
    assert.equal(snap.bodyCount, 40);
    assert.ok(Math.abs(snap.bodies.earth.heliocentricDist_AU - 0.9833) < 0.01, 'Earth J2000 perihelion distance intact');

    view.destroy();
  });
});
