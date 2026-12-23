import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountVelocityView } from '../ui/velocity-view.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountTransitView } from '../ui/transit-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { serializeWorkspaceBackup } from '../core/workspace-backup.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTestInspector(document, engine) {
  const dlg = document.createElement('dialog');
  const title = document.createElement('h2');
  const body = document.createElement('div');
  const closeBtn = document.createElement('button');
  dlg.append(title, body, closeBtn);
  return createInspectorController(dlg, title, body, closeBtn, engine.accuracy);
}

test('Verify UI: 5 subtabs, Equation AST, 7 Laws, Unit Guard, Numerical Lab, History Log & Backup', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeTestInspector(document, engine);
    const runsStore = await createRunsStore();
    const panel = document.createElement('section');
    document.body.appendChild(panel);

    const view = mountVerifyView(panel, {
      engine,
      inspector,
      toast,
      runsStore,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
    });

    // All 5 subtabs switch cleanly
    for (const sub of ['crossmenu', 'eq', 'numerical', 'benchmarks', 'system']) {
      const btn = panel.querySelector(`[data-vsub="${sub}"]`);
      assert.ok(btn, `Missing Verify subtab ${sub}`);
      btn.dispatchEvent({ type: 'click' });
      assert.equal(panel.querySelector(`#ver-panel-${sub}`).style.display, 'flex');
    }

    // Legacy elements stay mounted and populated (diagnostics awaits runsStore async check)
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(panel.textContent.includes('81/81 benchmarks PASSED'));
    assert.ok(panel.querySelector('#ver-diag-grid').textContent.length > 10);

    // Equation AST mismatch trap & history logging
    panel.querySelector('[data-vsub="eq"]').dispatchEvent({ type: 'click' });
    const presetSel = panel.querySelector('#ver-eq-preset');
    presetSel.value = 'mismatch';
    presetSel.dispatchEvent({ type: 'change' });
    assert.ok(panel.querySelector('#ver-eq-result').textContent.includes('FAILED'));

    // Run all 7 physical laws
    panel.querySelector('#ver-law-all-btn').dispatchEvent({ type: 'click' });
    assert.ok(panel.querySelector('#ver-law-result').textContent.includes('WGS84'));

    // Incompatible unit check logs cleanly
    panel.querySelector('#ver-unit-from').value = 'm';
    panel.querySelector('#ver-unit-to').value = 's';
    panel.querySelector('#ver-unit-run').dispatchEvent({ type: 'click' });
    assert.ok(panel.querySelector('#ver-unit-result').textContent.includes('FAILED'));

    // History records checks and persists across backup export/restore
    assert.ok(panel.querySelector('#ver-history-count').textContent !== '0 entries');
    panel.querySelector('#ver-history-clear').dispatchEvent({ type: 'click' });
    assert.equal(panel.querySelector('#ver-history-count').textContent, '0 entries');
    const bkJson = serializeWorkspaceBackup({
      appVersion: '6.6.0-alpha.1',
      homeCityId: engine.gazetteer.getHomeCity()?.id ?? null,
      gazetteerPayload: JSON.parse(engine.gazetteer.exportJson()),
      verificationHistory: [{ ts: '12:00:00', mode: 'equation-ast', status: 'VERIFIED', title: 'Saved Restore Test', detail: 'dims=[1]' }],
    });
    const bkIn = panel.querySelector('#ver-backup-file');
    bkIn.files = [{ async text() { return bkJson; } }];
    await bkIn.dispatchEvent({ type: 'change' });
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(panel.querySelector('#ver-history-list').textContent.includes('Saved Restore Test'));
    view.destroy();
  });
});

test('Verify Cross-Menu Inbound Caller Patches: All 6 workspaces route safely to Verify', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeTestInspector(document, engine);
    const runsStore = await createRunsStore();
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));

    const atlasEl = document.createElement('section');
    const velEl = document.createElement('section');
    const gravEl = document.createElement('section');
    const obsEl = document.createElement('section');
    const cosEl = document.createElement('section');
    const tvEl = document.createElement('section');
    const verEl = document.createElement('section');
    document.body.append(atlasEl, velEl, gravEl, obsEl, cosEl, tvEl, verEl);

    const atlas = mountAtlasView(atlasEl, { engine, countriesTopo: topo110, inspector, toast, onGazetteerChange() {}, exportDialog: null });
    const vel = mountVelocityView(velEl, { engine, inspector, toast, exportDialog: null });
    const grav = mountGravityView(gravEl, { engine, inspector, toast, exportDialog: null });
    const obs = mountObservatoryView(obsEl, { engine, inspector, toast, runsStore, exportDialog: null });
    const cos = mountCosmosView(cosEl, { engine, inspector, toast, exportDialog: null });
    const tv = mountTransitView(tvEl, { engine, inspector, toast, runsStore, exportDialog: null });
    const ver = mountVerifyView(verEl, {
      engine,
      inspector,
      toast,
      runsStore,
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
    });

    const callerButtons = [
      { el: atlasEl.querySelector('#atlas-send-verify'), src: 'atlas' },
      { el: velEl.querySelector('#vel-send-verify'), src: 'velocity' },
      { el: gravEl.querySelector('#gl-open-verify'), src: 'gravity' },
      { el: obsEl.querySelector('#obs-gal-verify-btn'), src: 'observatory' },
      { el: cosEl.querySelector('#cos-verify-btn'), src: 'cosmos' },
      { el: tvEl.querySelector('#tv-verify-btn'), src: 'transit' },
    ];

    for (const { el, src } of callerButtons) {
      assert.ok(el, `Missing inbound Verify button in ${src}`);
      el.dispatchEvent({ type: 'click' });
      const snap = engine.bus.getSnapshot();
      assert.equal(snap.activeWorkspace, 'verify');
      assert.equal(snap.verifyIntent?.sourceWorkspace, src);
      assert.equal(verEl.querySelector('#ver-handoff-banner').style.display, 'flex');
    }

    ver.destroy();
    tv.destroy();
    cos.destroy();
    obs.destroy();
    grav.destroy?.();
    vel.destroy?.();
    atlas.destroy();
  });
});
