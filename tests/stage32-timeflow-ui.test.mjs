import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { WORKSPACES } from '../core/bus.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { createCamera3D } from '../render/camera3d.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage TF-3 Camera3D: Float64 origin subtraction preserves LEO precision at 1 AU and scale modes map cleanly', () => {
  const cam = createCamera3D({ scaleMode: 'local', focusId: 'earth', distance: 0.0003 });
  const earthAU = [1.0, 0.0, 0.0];
  const issAU = [1.0 + 6791000 / 149597870700, 1200000 / 149597870700, 0];
  const rel = cam.mapBodyScenePos(issAU, earthAU);
  const absRelErrM = Math.abs(rel[0] * 149597870700 - 6791000);
  assert.ok(absRelErrM < 0.02, `Float64 origin subtraction lost precision: ${absRelErrM} m`);

  const proj = cam.projectPoint(rel, 600, 360);
  assert.equal(proj.visible, true);
  assert.ok(Number.isFinite(proj.x) && Number.isFinite(proj.y));

  cam.setState({ scaleMode: 'log', focusId: 'sun' });
  const pNeptune = cam.mapBodyScenePos([30, 0, 0], [0, 0, 0]);
  const pMars = cam.mapBodyScenePos([1.524, 0, 0], [0, 0, 0]);
  assert.ok(pNeptune[0] < 12 && pNeptune[0] > pMars[0], 'Log radial mode compresses outer orbits monotonically');

  cam.applyPreset('earth-moon');
  assert.equal(cam.state.focusId, 'earth');
  assert.equal(cam.state.scaleMode, 'local');
});

test('Stage TF-3 Workspace UI mounts cleanly in mock-dom: time controls, 5 scale modes, SSB, caveats & bridges', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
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

    // Every control card includes inline guide-points
    assert.ok(tfEl.querySelectorAll('.guide-points').length >= 4);

    // Toggle through all 5 Scale Modes and confirm disclosure text updates
    for (const mode of ['physical', 'log', 'local', 'schematic', 'enhanced']) {
      tfEl.querySelector(`[data-tfscale="${mode}"]`).click();
      assert.equal(engine.bus.getSnapshot().tfScaleMode, mode);
    }

    // SSB toggle exposes solar barycentric wobble
    tfEl.querySelector('#tf-origin-ssb').click();
    assert.ok(tfEl.querySelector('#tf-frame-pill').textContent.includes('SSB'));

    // Date jump to 2020-12-21 Great Conjunction & custom speed expression
    tfEl.querySelector('#tf-date-jump').value = '2020-12-21 18:20';
    tfEl.querySelector('#tf-apply-date').click();
    assert.ok(tfEl.querySelector('#tf-clock-grid').textContent.includes('2020-12-21'));

    tfEl.querySelector('#tf-custom-speed').value = '10 Myr/s';
    tfEl.querySelector('#tf-apply-speed').click();
    assert.ok(tfEl.querySelector('#tf-regime-pill').textContent.includes('Chaos Limit'));

    // Pause cleanly & test Reverse + Timeline scrubber
    tfEl.querySelector('[data-tfspeed="0"]').click();
    tfEl.querySelector('#tf-rev-btn').click();
    assert.equal(view.getAccumulator().getState().direction, -1);

    // Jump to Apophis event preset -> loads Apophis caveat warning + local focus
    tfEl.querySelector('[data-tfevent="apo-2029"]').click();
    assert.equal(engine.bus.getSnapshot().tfBodyId, 'apophis');
    assert.ok(tfEl.querySelector('#tf-caveat-box').textContent.includes('2029'));

    // Category filter isolates Spacecraft (8 built-in craft)
    tfEl.querySelector('[data-tffilter="spacecraft"]').click();
    assert.equal(tfEl.querySelector('#tf-count-lbl').textContent, '9'); // 8 craft + active apophis kept selectable

    // Projected screen bodies populated cleanly by Canvas 2D 3D renderer
    assert.ok(view.getRenderer().getProjectedBodies().length >= 2);

    // Fullscreen toggle updates aria-pressed
    tfEl.querySelector('#tf-fullscreen-btn').click();
    assert.equal(tfEl.querySelector('#tf-fullscreen-btn').getAttribute('aria-pressed'), 'true');

    // Cross-workspace Transit bridge populates distance & destLabel
    tfEl.querySelector('#tf-transit-btn').click();
    const snapAfterTransit = engine.bus.getSnapshot();
    assert.equal(snapAfterTransit.activeWorkspace, 'transit');
    assert.ok(snapAfterTransit.distance_m > 0 && snapAfterTransit.destLabel.includes('Apophis'));

    view.destroy();
  });
});

test('Stage TF-3 v4.3.0+ parity: 8+ workspaces, responsive tabbar, precache, manual chapter & clean web assets', () => {
  assert.ok(WORKSPACES.includes('timeflow') && WORKSPACES.length >= 8);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 40300);
  assert.equal(MANUAL_VERSION, pkg.version);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="tab-timeflow"') && html.includes('id="panel-timeflow"'));

  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');
  assert.ok(css.includes('repeat(8,') && css.includes('overflow-x: auto'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const rel of ['./render/camera3d.js', './render/timeflow-canvas.js', './ui/timeflow-view.js']) {
    assert.ok(sw.includes(`'${rel}'`), `sw.js missing ${rel}`);
  }

  assert.ok(MANUAL_CHAPTERS.some((c) => c.id === 'timeflow'));
  assert.ok(JSON.stringify(MANUAL_CHAPTERS).includes('8 bottom tabs'));
});
