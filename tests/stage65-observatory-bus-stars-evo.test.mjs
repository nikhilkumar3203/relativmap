import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  OBSERVATORY_SUBTABS,
  buildObservatoryIntentFromCosmos,
  buildObservatoryIntentFromGravity,
  buildObservatoryIntentFromTimeflow,
  getInternalCrossLinks,
  normalizeObservatoryHandoff,
  observatoryIntentsEqual,
  validateObservatoryIntent,
} from '../core/observatory-handoff.js';
import { createObservatoryRenderer } from '../render/observatory-canvas.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { buildObservatoryCardSpec } from '../ui/observatory-export.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStubCanvas(w = 600, h = 360) {
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    setTransform() {},
    clearRect() {},
    fillRect() {},
    rect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    stroke() {},
    fill() {},
    fillText() {},
    setLineDash() {},
  };
  return {
    width: w,
    height: h,
    parentElement: { getBoundingClientRect: () => ({ width: w, height: h }) },
    getContext: () => ctx,
  };
}

test('observatory-handoff validates keys, ranges, equality, builders, and internal cross-links', () => {
  assert.equal(OBSERVATORY_SUBTABS.length, 7);
  const tf = buildObservatoryIntentFromTimeflow({ bodyMeta: { id: 'mars', name: 'Mars' }, seq: 1 });
  validateObservatoryIntent(tf);
  assert.equal(tf.targetSub, 'stars');
  assert.equal(tf.objectId, 'sun');
  assert.ok(tf.contextLabel.includes('Mars'));
  assert.ok(observatoryIntentsEqual(tf, { ...tf }));
  assert.equal(observatoryIntentsEqual(tf, { ...tf, seq: 2 }), false);

  const gr = buildObservatoryIntentFromGravity({ bodyId: 'custom-bh', bodyName: 'Custom 1e10', mass_solar: 1e10, seq: 2 });
  assert.equal(normalizeObservatoryHandoff(gr).objectId, 'ton-618');

  const eng = createRelativEngine(loadDataBundleFromDisk());
  const cs = buildObservatoryIntentFromCosmos({ z: 10.4, modelId: 'planck-2018', galaxies: eng.astrophysics.galaxies, seq: 3 });
  assert.equal(cs.targetSub, 'galaxies');
  assert.equal(cs.objectId, 'gn-z11');

  assert.throws(() => validateObservatoryIntent({ seq: 1, sourceWorkspace: 'gravity', targetSub: 'stars', bogus: 1 }));
  assert.throws(() => validateObservatoryIntent({ seq: 1, sourceWorkspace: 'gravity', targetSub: 'evolution', evoMassSolar: 500 }));

  const links = getInternalCrossLinks({ kind: 'star', id: 'sirius-b', exoplanets: eng.astrophysics.exoplanets });
  assert.equal(links[0].objectId, 'sirius-b-wd');
  const exoLinks = getInternalCrossLinks({ kind: 'exoplanet', id: 'trappist-1-e', exoplanets: eng.astrophysics.exoplanets });
  assert.equal(exoLinks[0].objectId, 'trappist-1');
  const mmLinks = getInternalCrossLinks({ kind: 'event', id: 'gw150914' });
  assert.equal(mmLinks[0].objectId, 'gw150914-remnant');
});

test('observatory-canvas runs in bare Node (DPR guard), exposes HR/Evo hit targets, and destroy()', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const renderer = createObservatoryRenderer(makeStubCanvas(640, 380));
  renderer.resize();
  renderer.setState({ mode: 'hr', stars: eng.astrophysics.stars, starAId: 'sun', starBId: 'sirius-a', showTracks: true });
  const hits = renderer.getHitTargets();
  assert.ok(hits.length >= 20, `Expected HR star hit targets, got ${hits.length}`);
  const sunHit = hits.find((h) => h.id === 'sun');
  assert.ok(sunHit);
  assert.equal(renderer.getHitTarget(sunHit.x + 2, sunHit.y - 2, 24)?.id, 'sun');

  const track = eng.astrophysics.stellarEvolutionTrack(1.0).value;
  renderer.setState({ mode: 'evolution', evoTrack: track, evoStageIdx: 1, evoProgress: 1.5 });
  assert.ok(renderer.getHitTargets().some((h) => h.kind === 'evoStage' && h.id === '2'));
  renderer.destroy();
  assert.equal(renderer.getHitTargets().length, 0);
});

test('observatory-export builds context-aware card specs across all 6 science sub-tabs', () => {
  const eng = createRelativEngine(loadDataBundleFromDisk());
  const evoTrack = eng.astrophysics.stellarEvolutionTrack(12.0).value;
  const kerr = eng.gr.kerrBlackHoleProfile(eng.constants.GM_sun.value * 4.3e6, 0.9).value;
  const subs = [
    { activeSub: 'stars', star: eng.astrophysics.getStar('vega') },
    { activeSub: 'evolution', evoTrack, evoStageIdx: 2 },
    { activeSub: 'exoplanets', planet: eng.astrophysics.getExoplanet('psr-b1257-c') },
    { activeSub: 'galaxies', galaxy: eng.astrophysics.getGalaxy('gn-z11') },
    { activeSub: 'extremes', extreme: eng.astrophysics.getExtreme('sgr-a-star-ext'), extremeData: { spinChi: 0.9, rPlus_m: kerr.rPlus_m, horizonTidal_g: 1e-4, spaghettifiesOutsideHorizon: false } },
    { activeSub: 'multimessenger', mmEvent: eng.astrophysics.getEvent('gw170817') },
  ];
  for (const args of subs) {
    const spec = buildObservatoryCardSpec({ ...args, engine: eng });
    assert.ok(spec.title && spec.filename.endsWith('.png') && spec.rows.length === 4);
  }
  const psrSpec = buildObservatoryCardSpec({ activeSub: 'exoplanets', engine: eng, planet: eng.astrophysics.getExoplanet('psr-b1257-c') });
  assert.ok(psrSpec.rows.some((r) => r.value.includes('N/A — Pulsar')));
});

test('Observatory Stage B fixes manifests, psr-b1257-c guard, sirius-b disclosure, active-subtab IDB caching, search, qbadges & lifecycle', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  let listCalls = 0;
  const runsStore = {
    async listDatasets() {
      listCalls += 1;
      return [];
    },
  };

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const inspector = createInspectorController(
      dlg,
      document.createElement('h2'),
      document.createElement('div'),
      document.createElement('button'),
      engine.accuracy,
    );
    const el = document.createElement('section');
    document.body.appendChild(el);
    const handle = mountObservatoryView(el, { engine, inspector, toast, runsStore, exportDialog: null });

    // 1. Active-subtab render: listDatasets MUST NOT run when mounting/switching unrelated tabs
    assert.equal(listCalls, 0);
    el.querySelector('[data-osub="evolution"]').click();
    el.querySelector('[data-osub="exoplanets"]').click();
    assert.equal(listCalls, 0);

    // 2. psr-b1257-c non-blackbody pulsar guard (no fake blackbody T_eq ratio!)
    const exoSel = el.querySelector('#obs-exo-a');
    exoSel.value = 'psr-b1257-c';
    exoSel.dispatchEvent({ type: 'change' });
    assert.ok(el.querySelector('#obs-exo-metrics').textContent.includes('N/A — Pulsar'));
    assert.ok(el.querySelector('#obs-exo-cmp-metrics').textContent.includes('N/A — Pulsar'));

    // 3. Internal cross-link: TRAPPIST-1e -> host star on HR
    exoSel.value = 'trappist-1-e';
    exoSel.dispatchEvent({ type: 'change' });
    el.querySelector('#obs-exo-xlinks button').click();
    assert.equal(engine.bus.getSnapshot().obsStarId, 'trappist-1');
    assert.equal(el.querySelector('#obs-panel-stars').style.display, 'flex');

    // 4. Star search + Sirius B SB discrepancy note + clickable quality badge
    const search = el.querySelector('#obs-star-search');
    search.value = 'Sirius B';
    search.dispatchEvent({ type: 'input' });
    assert.equal(el.querySelector('#obs-star-a').value, 'sirius-b');
    assert.ok(el.querySelector('#obs-star-note').textContent.includes('Stefan–Boltzmann Note'));
    el.querySelector('#obs-star-qbadge').click();
    assert.equal(dlg.open, true);
    dlg.close();

    // 5. Internal cross-link: Sirius B (star) -> Sirius B (extreme) -> GW150914 MM round-trip
    el.querySelector('[data-xlink="xlink-star-ext-sirius-b"]').click();
    assert.equal(engine.bus.getSnapshot().obsExtremeId, 'sirius-b-wd');
    assert.equal(el.querySelector('#obs-panel-extremes').style.display, 'flex');

    // 6. Data Packs renders real counts & attribution (NO "undefined")
    el.querySelector('[data-osub="datapacks"]').click();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(listCalls, 1);
    const manifestsText = el.querySelector('#obs-dp-manifests').textContent;
    assert.ok(!manifestsText.includes('undefined'), `Found undefined in manifests: ${manifestsText}`);
    assert.ok(manifestsText.includes('26 records') && manifestsText.includes('19 records') && manifestsText.includes('16 records'));

    // 7. Evolution Step/Reset + clean teardown
    el.querySelector('[data-osub="evolution"]').click();
    el.querySelector('#obs-evo-step-btn').click();
    assert.ok(el.querySelector('#obs-evo-scrub').value === '200');
    el.querySelector('#obs-evo-reset-btn').click();
    assert.ok(el.querySelector('#obs-evo-scrub').value === '0');

    // 8. Incoming observatoryIntent renders banner & routes cleanly
    engine.bus.publish({
      observatoryIntent: buildObservatoryIntentFromGravity({ bodyId: 'm87-star', bodyName: 'M87*', seq: 99 }),
    });
    assert.equal(el.querySelector('#obs-panel-extremes').style.display, 'flex');
    assert.equal(engine.bus.getSnapshot().obsExtremeId, 'm87-star-ext');
    assert.equal(el.querySelector('#obs-handoff-banner').style.display, 'flex');
    el.querySelector('#obs-banner-dismiss').click();
    assert.equal(el.querySelector('#obs-handoff-banner').style.display, 'none');

    // 9. Lifecycle cleanup: after destroy(), bus events no longer throw or mutate
    handle.onHide();
    handle.destroy();
    engine.bus.publish({ obsStarId: 'vega' });
  });
});
