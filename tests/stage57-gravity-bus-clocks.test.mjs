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
  normalizeGravityHandoff,
  validateGravityIntent,
} from '../core/gravity-handoff.js';
import { buildGravityCardSpec } from '../ui/gravity-export.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountGravityView } from '../ui/gravity-view.js';
import { mountObservatoryView } from '../ui/observatory-view.js';
import { mountCosmosView } from '../ui/cosmos-view.js';
import { mountAtlasView } from '../ui/atlas-view.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMemStorage() {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, String(v)) };
}

test('Stage B: all 40 Timeflow catalog bodies round-trip cleanly through gravityIntent without losing physical data', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const catalog = engine.ephemeris.listBodies();
  assert.equal(catalog.length, 40);

  for (const bodyMeta of catalog) {
    const parentMeta = bodyMeta.parentId ? engine.ephemeris.getBody(bodyMeta.parentId) ?? null : null;
    const orbitalRadius_m = bodyMeta.parentId && bodyMeta.elements?.a_AU
      ? bodyMeta.elements.a_AU * engine.constants.AU.value
      : bodyMeta.parentId && bodyMeta.orbit?.a_km
        ? bodyMeta.orbit.a_km * 1000
        : null;
    const intent = buildGravityIntentFromTimeflow({ bodyMeta, parentMeta, orbitalRadius_m });
    engine.bus.publish({ gravityIntent: intent });
    const norm = normalizeGravityHandoff(engine.bus.getSnapshot().gravityIntent, engine.constants);

    assert.equal(norm.body.id, bodyMeta.id, `Lost id for ${bodyMeta.id}`);
    assert.equal(norm.body.name, bodyMeta.name, `Lost name for ${bodyMeta.id}`);
    assert.equal(norm.body.gm_m3s2, bodyMeta.gm_m3s2, `Lost gm for ${bodyMeta.id}`);
    assert.equal(norm.body.mass_kg, bodyMeta.mass_kg, `Lost mass for ${bodyMeta.id}`);
    assert.equal(norm.body.radius_m, bodyMeta.radius_m, `Lost radius for ${bodyMeta.id}`);
    assert.equal(norm.body.parentId, bodyMeta.parentId ?? null, `Lost parentId for ${bodyMeta.id}`);
    assert.ok(Number.isFinite(norm.body.rs_m) && norm.body.rs_m > 0, `Invalid r_s for ${bodyMeta.id}`);
    if (bodyMeta.category === 'spacecraft' || bodyMeta.id === 'oumuamua') {
      assert.equal(norm.body.negligibleSelfGravity, true, `Expected negligibleSelfGravity for ${bodyMeta.id}`);
    }
  }
});

test('Stage B: Experiment Bus rejects malformed gravityIntent envelopes', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.throws(() => validateGravityIntent({ seq: 0, sourceWorkspace: 'timeflow', targetSub: 'ladder' }));
  assert.throws(() => engine.bus.publish({ gravityIntent: { seq: 1, sourceWorkspace: 'bad', targetSub: 'ladder' } }));
  assert.throws(() => engine.bus.publish({ gravityIntent: { seq: 2, sourceWorkspace: 'timeflow', targetSub: 'warp' } }));
  assert.throws(() => engine.bus.publish({
    gravityIntent: { seq: 3, sourceWorkspace: 'timeflow', targetSub: 'ladder', extraKey: 1 },
  }));
  assert.throws(() => engine.bus.publish({
    gravityIntent: {
      seq: 4,
      sourceWorkspace: 'observatory',
      targetSub: 'spacetime',
      body: { id: 'x', name: 'X', spinChi: 1.2 },
    },
  }));
  assert.throws(() => engine.bus.publish({
    gravityIntent: {
      seq: 5,
      sourceWorkspace: 'timeflow',
      targetSub: 'ladder',
      body: { id: 'y', name: 'Y', gm_m3s2: -10 },
    },
  }));
  assert.throws(() => engine.bus.publish({
    gravityIntent: {
      seq: 6,
      sourceWorkspace: 'atlas',
      targetSub: 'ladder',
      altitudePair: { altA_m: NaN, altB_m: 10 },
    },
  }));
});

test('Stage B: Clock Lab, in-place bus updates, Moon/Earth/Observatory/Cosmos/Atlas bridges & card-export fixes', async () => {
  const bundle = loadDataBundleFromDisk();
  const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
  const engine = createRelativEngine(bundle, { storageAdapter: makeMemStorage() });

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const gEl = document.createElement('section');
    const oEl = document.createElement('section');
    const cEl = document.createElement('section');
    const aEl = document.createElement('section');
    const tfEl = document.createElement('section');
    document.body.append(gEl, oEl, cEl, aEl, tfEl);

    const gView = mountGravityView(gEl, { engine, inspector, toast, exportDialog: null });
    mountObservatoryView(oEl, { engine, inspector, toast, exportDialog: null });
    mountCosmosView(cEl, { engine, inspector, toast, exportDialog: null });
    mountAtlasView(aEl, { engine, countriesTopo: topo110, inspector, toast, onGazetteerChange() {}, exportDialog: null });
    const tfView = mountTimeflowView(tfEl, { engine, inspector, toast, storageAdapter: makeMemStorage() });

    try {
      // Zero idle animation on boot
      assert.equal(gView.getClocksTelemetry().running, false);

      // Clock Lab accumulates exact deltaTau on step() for Earth GPS
      const t0 = gView.stepClocks(1); // default 86400 s/s, clamped to 0.25 s => 21,600 s simulated
      const gpsRate = engine.gr.gpsClockComparison().value.netFractional;
      assert.ok(Math.abs(t0.deltaTauS - 21600 * gpsRate) < 1e-12, `Expected exact GPS deltaTau, got ${t0.deltaTauS}`);

      // Fix verified bug: <100 km with Orbital clicked must highlight Static Hover, not Orbital
      gEl.querySelector('#gl-mode-orb').click();
      gEl.querySelector('[data-h="8848.86"]').click();
      gEl.querySelector('#gl-mode-orb').click();
      assert.ok(gEl.querySelector('#gl-mode-stat').className.includes('active'), 'Static pill must be active below 100 km');
      assert.ok(!gEl.querySelector('#gl-mode-orb').className.includes('active'), 'Orbital pill must not stay highlighted below 100 km');

      // Switch to Neutron Star scenario & verify exact negative Schwarzschild deltaTau
      gEl.querySelector('[data-gscen="neutron-star"]').click();
      const nsTel = gView.stepClocks(0.25);
      assert.ok(nsTel.deltaTauS < -0.04 && nsTel.deltaTauS > -0.08, `Expected exact NS lag, got ${nsTel.deltaTauS}`);

      // In-place update (NO activeWorkspace in patch!) loads Io orbiting Jupiter cleanly
      const ioMeta = engine.ephemeris.getBody('io');
      const jupMeta = engine.ephemeris.getBody('jupiter');
      engine.bus.publish({
        gravityIntent: buildGravityIntentFromTimeflow({
          bodyMeta: ioMeta,
          parentMeta: jupMeta,
          orbitalRadius_m: 421700000,
        }),
      });
      assert.equal(gEl.querySelector('#g-panel-ladder').style.display, 'flex');
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Io'));
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Jupiter'));

      // Dragging #gl-slider inside Active Body mode updates probe altitude dynamically
      const beforeRate = gEl.querySelector('#gl-net-txt').textContent;
      const glSlider = gEl.querySelector('#gl-slider');
      glSlider.value = '950';
      glSlider.dispatchEvent({ type: 'input' });
      const afterRate = gEl.querySelector('#gl-net-txt').textContent;
      assert.notEqual(beforeRate, afterRate, 'Slider inside Active Body mode must update probe clock rate');

      // Timeflow UI button tests: Moon (no 40,000 km clamp!), Earth (NOT misread as orbiting Earth at 1 AU!), Titan
      tfView.onShow();
      const tfSel = tfEl.querySelector('#tf-body-select');
      tfSel.value = 'moon';
      tfSel.dispatchEvent({ type: 'change', target: tfSel });
      tfEl.querySelector('#tf-gravity-btn').click();
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Moon'));
      assert.ok(Number(glSlider.value) < 995, `Moon orbital altitude must fit inside extended slider, got ${glSlider.value}`);

      tfSel.value = 'earth';
      tfSel.dispatchEvent({ type: 'change', target: tfSel });
      tfEl.querySelector('#tf-gravity-btn').click();
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Earth'));
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Sun'), 'Heliocentric Earth must keep Sun parent, not Earth at 1 AU');

      tfSel.value = 'titan';
      tfSel.dispatchEvent({ type: 'change', target: tfSel });
      tfEl.querySelector('#tf-gravity-btn').click();
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Titan'));
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Saturn'));

      // Observatory UI button tests: Cygnus X-1 preserves spin 0.99; Sirius B stays solid WD; TON 618 unclipped at 4e10 Msun
      oEl.querySelector('[data-osub="extremes"]').click();
      oEl.querySelector('#obs-ext-filters [data-efilt="stellar-bh"]').click();
      const extSel = oEl.querySelector('#obs-ext-sel');
      extSel.value = 'cygnus-x1';
      extSel.dispatchEvent({ type: 'change' });
      oEl.querySelector('#obs-ext-gravity-btn').click();
      assert.equal(gEl.querySelector('#g-panel-spacetime').style.display, 'flex');
      assert.ok(gEl.querySelector('#st-spin-label').textContent.includes('0.990'), 'Cygnus X-1 spin 0.990 must survive handoff');

      // User spin override on Observatory must carry over
      const obsSpin = oEl.querySelector('#obs-ext-spin');
      obsSpin.value = '750';
      obsSpin.dispatchEvent({ type: 'input' });
      oEl.querySelector('#obs-ext-gravity-btn').click();
      assert.ok(gEl.querySelector('#st-spin-label').textContent.includes('0.750'), 'Observatory spin override must survive handoff');

      // TON 618 (4e10 Msun) must NOT clip to 1e10 Msun
      const ton618 = engine.astrophysics.getExtreme('ton-618');
      engine.bus.publish({ gravityIntent: buildGravityIntentFromObservatory(ton618, engine.constants) });
      assert.ok(gEl.querySelector('#st-custom-mass-lbl').textContent.includes('4.00e+10'), `Expected 4.00e+10 Msun, got ${gEl.querySelector('#st-custom-mass-lbl').textContent}`);

      // Sirius B white dwarf stays solid compact star (NOT black hole)
      const siriusB = engine.astrophysics.getExtreme('sirius-b-wd');
      engine.bus.publish({ gravityIntent: buildGravityIntentFromObservatory(siriusB, engine.constants) });
      assert.ok(gEl.querySelector('#st-callout').textContent.includes('NOT a black hole'));

      // Cosmos -> Gravity opens Lensing tab with FLRW lensContext preserved
      cEl.querySelector('[data-csub="compare"]').click();
      const gravBridgeBtn = Array.from(cEl.querySelectorAll('#cos-bridge-list button')).find((b) => b.textContent.includes('Lensing'));
      assert.ok(gravBridgeBtn, 'Cosmos Lensing bridge button must exist');
      gravBridgeBtn.click();
      assert.equal(gEl.querySelector('#g-panel-lensing').style.display, 'flex');
      assert.equal(gEl.querySelector('#glens-astro').value, 'flrw-cosmos-lens');
      assert.ok(gEl.querySelector('#glens-metrics').textContent.includes('FLRW zL='));

      // Direct Cosmos lensContext override works
      engine.bus.publish({
        gravityIntent: buildGravityIntentFromCosmos({ zLens: 0.35, zSource: 2.2, lensSolarMass: 2e12, modelId: 'planck-2018' }),
      });
      assert.ok(gEl.querySelector('#glens-metrics').textContent.includes('zL=0.35'));
      assert.ok(gEl.querySelector('#glens-metrics').textContent.includes('zS=2.20'));

      // Atlas -> Gravity sends exact elevation pair banner
      aEl.querySelector('#atlas-send-gravity').click();
      assert.equal(gEl.querySelector('#g-panel-ladder').style.display, 'flex');
      assert.ok(gEl.querySelector('#gl-handoff-banner').textContent.includes('Atlas Pair:'));

      // Export card builder fixes: Kerr r_+ label and HK multi-leg filename
      const kerrSpec = buildGravityCardSpec({
        activeSub: 'spacetime',
        engine,
        SCALE_COMPARISONS: {},
        getActiveSpacetimeBody: () => ({ id: 'custom-bh', name: 'Test BH', gm_m3s2: 10 * engine.constants.GM_sun.value, radius_m: null }),
        radiusSliderVal: 200,
        spinChi: 0.9,
        spacetimeVisualMode: 'flamm',
        getLadderExportData: () => ({}),
      });
      assert.ok(kerrSpec.rows[0].label.includes('r_+'), 'Kerr export card must display r_+');

      const hkSpec = buildGravityCardSpec({
        activeSub: 'hk',
        engine,
        hkMode: 'multileg',
        hkLegs: [{ label: 'L1', altitude_m: 10000, airspeed_ms: 250, latitude_deg: 35, heading_deg: 90, duration_s: 36000 }],
        hkDirection: 'east',
        hkLatitude_deg: 35,
        hkAltitude_m: 10000,
        hkAirspeed_ms: 250,
        computeHkResult: () => ({ lapTime_s: 36000, grNs: 50, srNs: -70, netNs: -20, isMulti: true, effDir: 'east' }),
        getLadderExportData: () => ({}),
      });
      assert.ok(hkSpec.title.includes('MULTI-LEG'));
      assert.equal(hkSpec.filename, 'relativmap-hk-multileg.png');

      // Explicit destroy cleans up cleanly
      gView.destroy();
    } finally {
      tfView?.destroy?.();
    }
  });
});

test('Stage B: sw.js precaches all new Gravity modules and Gravity templates preserve legacy IDs', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const asset of [
    "'./core/gravity-handoff.js'",
    "'./render/gravity-clocks-canvas.js'",
    "'./ui/gravity-export.js'",
  ]) {
    assert.ok(sw.includes(asset), `sw.js missing ${asset}`);
  }
  const grav = fs.readFileSync(path.join(ROOT, 'ui/gravity-view.js'), 'utf8');
  for (const id of ['hk-polar', 'st-custom-mass', 'gorb-anim-btn', 'st-spin-slider', 'hk-1971-preset', 'hk-add-leg-form']) {
    assert.ok(grav.includes(id), `ui/gravity-view.js missing legacy ID ${id}`);
  }
  // Version bumped to >= 6.0.0-alpha.1 (60000+) starting at Gravity Stage E
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(semverToVersionCode(pkg.version) >= 60000);
});
