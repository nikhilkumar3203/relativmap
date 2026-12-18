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
import { mountVerifyView } from '../ui/verify-view.js';
import { mountManualView } from '../ui/manual-view.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { semverToVersionCode } from '../tools/configure-android-release.mjs';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTestInspector(document, engine) {
  const dlg = document.createElement('dialog');
  const title = document.createElement('h2');
  const body = document.createElement('div');
  const closeBtn = document.createElement('button');
  return createInspectorController(dlg, title, body, closeBtn, engine.accuracy);
}

test('core physics fills previously untested SR/lensing/orbits/geo/gr paths cleanly', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const c = engine.constants.c.value;

  // 1. SR momentumFromRapidity & corrected dopplerSpectrumFromRapidity validRange (<= 20)
  const massKg = 2.5;
  const eta = 12;
  const mom = engine.sr.momentumFromRapidity(eta, massKg);
  const gVal = engine.sr.gammaFromRapidity(eta).value.gamma;
  const eTot = gVal * massKg * c * c;
  const restE = massKg * c * c;
  const invariantRelErr = Math.abs(eTot * eTot - ((mom.value * c) ** 2 + restE * restE)) / (eTot * eTot);
  assert.ok(invariantRelErr < 1e-14, `Relativistic E^2-(pc)^2 invariant error too high: ${invariantRelErr}`);
  assert.ok(engine.accuracy.isValidScienceResult(mom));

  const spec = engine.sr.dopplerSpectrumFromRapidity(20, 532);
  assert.ok(spec.validRange.includes('<= 20'));
  assert.throws(() => engine.sr.dopplerSpectrumFromRapidity(21, 532), (e) => e.code === 'RAPIDITY_OUT_OF_RANGE');

  // 2. Weak-field lensing einsteinRadiusArcsec, typed error, & inverseLensMap
  const lens = engine.lensing.einsteinRadiusArcsec({
    gm_m3s2: engine.constants.GM_sun.value,
    dLens_m: 1000 * engine.constants.pc.value,
    dSource_m: 2000 * engine.constants.pc.value,
  });
  assert.ok(lens.value.thetaE_arcsec > 0 && Number.isFinite(lens.value.thetaE_arcsec));
  assert.ok(engine.accuracy.isValidScienceResult(lens));
  assert.throws(
    () => engine.lensing.einsteinRadiusArcsec({ gm_m3s2: 1e20, dLens_m: 1e20, dSource_m: 1e20 }),
    (e) => e.name === 'PhysicsValidationError' && e.code === 'INVALID_LENS_GEOMETRY',
  );
  const unlensed = engine.lensing.inverseLensMap(1, 0, 1, 0);
  assert.ok(Math.abs(unlensed.bx) < 1e-12 && Math.abs(unlensed.by) < 1e-12);

  // 3. Constant-speed journey, spherical azimuth, GPS drift radius & RK4 horizon plunge
  const cs = engine.journeys.constantSpeedJourney(4 * engine.constants.ly.value, 0.8);
  assert.ok(Math.abs(cs.value.coordTime_s / engine.constants.julian_year_s.value - 5.0) < 1e-12);
  assert.ok(Math.abs(cs.value.properTime_s / engine.constants.julian_year_s.value - 3.0) < 1e-12);

  const azNorth = engine.geo.greatCircleAzimuth({ lat: 0, lon: 0 }, { lat: 10, lon: 0 });
  const azEast = engine.geo.greatCircleAzimuth({ lat: 0, lon: 0 }, { lat: 0, lon: 10 });
  assert.ok(Math.abs(azNorth.value - 0) < 1e-9);
  assert.ok(Math.abs(azEast.value - 90) < 1e-9);
  const drift1d = engine.geo.gpsDriftRadius(38.574, 1);
  assert.ok(drift1d.value.radius_m > 11560 && drift1d.value.radius_m < 11570);

  const plunge = engine.orbits.integrateSchwarzschildOrbit({ ellTilde: 1.6, eccentricity: 0.25, orbits: 4, dPhi: 0.01 });
  assert.equal(plunge.value.plunged, true);

  // 4. Unified evaluateHeightClockDelta & marsConjunctionState
  const hLow = engine.gr.evaluateHeightClockDelta({ altA_m: 159, altB_m: 8848.86 });
  assert.equal(hLow.value.usedInverseSquare, false);
  const hIss = engine.gr.evaluateHeightClockDelta({ altA_m: 0, altB_m: 408000 });
  assert.equal(hIss.value.usedInverseSquare, true);
  assert.ok(engine.accuracy.isValidScienceResult(hIss));

  const mConj = engine.gr.marsConjunctionState({ phaseDeg: 175 });
  assert.equal(mConj.value.passesSolarSide, true);
  assert.equal(mConj.value.blackout, false);
  assert.ok(mConj.value.shapiroRoundTrip_s > 1e-4);

  const mBlackout = engine.gr.marsConjunctionState({ phaseDeg: 179.9 });
  assert.equal(mBlackout.value.blackout, true);
  assert.equal(mBlackout.value.shapiroRoundTrip_s, null);
});

test('UI mountVelocityView avoids duplicate listener leaks and displays Momentum & Total Energy', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const panel = document.createElement('section');
    document.body.appendChild(panel);
    const toast = createToastController(document.createElement('div'));
    const inspector = makeTestInspector(document, engine);

    const view = mountVelocityView(panel, { engine, inspector, toast, exportDialog: null });
    assert.ok(panel.textContent.includes('Momentum (γmv)'));
    assert.ok(panel.textContent.includes('Total Energy (E)'));

    const specBtn = panel.querySelector('#vel-spec-pills [data-nm]');
    const causalDt = panel.querySelector('#vel-causal-dt');
    const causalDx = panel.querySelector('#vel-causal-dx');
    const causalSync = panel.querySelector('#vel-causal-sync');

    assert.equal(specBtn.getListenerCount('click'), 1);
    assert.equal(causalDt.getListenerCount('input'), 1);
    assert.equal(causalDx.getListenerCount('input'), 1);
    assert.equal(causalSync.getListenerCount('click'), 1);

    // Rapidly click Velocity Addition sync and presets multiple times
    const addSync = panel.querySelector('#vel-add-sync');
    const presets = panel.querySelectorAll('[data-uv]');
    for (let i = 0; i < 4; i += 1) {
      addSync.click();
      for (const p of presets) p.click();
    }

    assert.equal(specBtn.getListenerCount('click'), 1, 'Spectrum pill leaked duplicate click listeners');
    assert.equal(causalDt.getListenerCount('input'), 1, 'Causal dt slider leaked duplicate listeners');
    assert.equal(causalDx.getListenerCount('input'), 1, 'Causal dx slider leaked duplicate listeners');
    assert.equal(causalSync.getListenerCount('click'), 1, 'Causal sync button leaked duplicate listeners');

    // Toggle Optical & Andromeda modes cleanly
    panel.querySelector('#vel-mode-opt').click();
    assert.equal(engine.bus.getSnapshot().representationMode, 'OPTICAL');
    panel.querySelector('#vel-mode-andromeda').click();
    view.onShow();
  });
});

test('UI mountVerifyView reports accurate Capacitor APK vs Native Share capability labels', async () => {
  // 1) Plugin-less Capacitor APK WebView
  await withMockDom(
    { rootDir: ROOT, windowProps: { Capacitor: { isNativePlatform: () => true, Plugins: {} } } },
    async ({ document }) => {
      const engine = createRelativEngine(loadDataBundleFromDisk());
      const panel = document.createElement('section');
      document.body.appendChild(panel);
      const runsStore = await createRunsStore();
      mountVerifyView(panel, {
        engine,
        inspector: makeTestInspector(document, engine),
        toast: createToastController(document.createElement('div')),
        runsStore,
        onGazetteerChange() {},
        onRunsChange() {},
        onOpenManual() {},
        exportDialog: null,
      });
      await new Promise((r) => setTimeout(r, 10));
      const diagText = panel.querySelector('#ver-diag-grid').textContent;
      assert.ok(diagText.includes('Capacitor APK (Fallback)'), `Unexpected diagnostics text: ${diagText}`);
      assert.equal(diagText.includes('Browser Blob'), false);
    },
  );

  // 2) Full Capacitor Filesystem + Share plugins
  await withMockDom(
    {
      rootDir: ROOT,
      windowProps: {
        Capacitor: {
          isNativePlatform: () => true,
          Plugins: { Filesystem: { writeFile: async () => ({}) }, Share: { share: async () => ({}) } },
        },
      },
    },
    async ({ document }) => {
      const engine = createRelativEngine(loadDataBundleFromDisk());
      const panel = document.createElement('section');
      document.body.appendChild(panel);
      const runsStore = await createRunsStore();
      mountVerifyView(panel, {
        engine,
        inspector: makeTestInspector(document, engine),
        toast: createToastController(document.createElement('div')),
        runsStore,
        onGazetteerChange() {},
        onRunsChange() {},
        onOpenManual() {},
        exportDialog: null,
      });
      await new Promise((r) => setTimeout(r, 10));
      const diagText = panel.querySelector('#ver-diag-grid').textContent;
      assert.ok(diagText.includes('Capacitor Native Share'), `Unexpected diagnostics text: ${diagText}`);
    },
  );
});

test('Atlas, Gravity (all 7 tabs), Transit Save, and Manual DOM lifecycle mount cleanly', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const toast = createToastController(document.createElement('div'));
    const inspector = makeTestInspector(document, engine);
    const runsStore = await createRunsStore();
    const topo110 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));

    // Atlas mount & layer switching + swap + handoff
    const atlasEl = document.createElement('section');
    document.body.appendChild(atlasEl);
    const atlas = mountAtlasView(atlasEl, {
      engine,
      countriesTopo: topo110,
      inspector,
      toast,
      onGazetteerChange() {},
      exportDialog: null,
    });
    atlasEl.querySelector('#atlas-tissot-btn').click();
    atlasEl.querySelector('[data-layer="gps"]').click();
    atlasEl.querySelector('[data-layer="height"]').click();
    atlasEl.querySelector('#atlas-swap-btn').click();
    assert.equal(engine.bus.getSnapshot().originId, 'us-new-york');
    atlasEl.querySelector('#atlas-send-velocity').click();
    assert.equal(engine.bus.getSnapshot().activeWorkspace, 'velocity');
    atlas.onShow();

    // Gravity mount & cycle all 7 sub-tabs
    const gravityEl = document.createElement('section');
    document.body.appendChild(gravityEl);
    const gravity = mountGravityView(gravityEl, { engine, inspector, toast, exportDialog: null });
    for (const sub of ['spacetime', 'hk', 'muons', 'lensing', 'eclipse', 'orbits', 'ladder']) {
      gravityEl.querySelector(`[data-gsub="${sub}"]`).click();
    }
    gravity.onHide();

    // Transit mount & cycle 4 tabs + Save Snapshot
    const transitEl = document.createElement('section');
    document.body.appendChild(transitEl);
    const transit = mountTransitView(transitEl, { engine, inspector, toast, runsStore, exportDialog: null });
    transitEl.querySelector('#tv-save-btn').click();
    await new Promise((r) => setTimeout(r, 10));
    const savedRuns = await runsStore.list();
    assert.equal(savedRuns.length, 1);
    for (const sub of ['twin', 'ping', 'saved', 'voyages']) {
      transitEl.querySelector(`[data-tsub="${sub}"]`).click();
    }
    transit.onHide();

    // Manual modal search & workspace jump
    const triggerBtn = document.createElement('button');
    const dialogEl = document.createElement('dialog');
    dialogEl.innerHTML = `
      <button id="manual-close-btn"></button>
      <input id="manual-search" />
      <button id="manual-search-clear"></button>
      <div id="manual-nav"></div>
      <div id="manual-match-count"></div>
      <div id="manual-body"></div>
    `;
    document.body.appendChild(dialogEl);
    let jumpedTo = null;
    const manual = mountManualView({
      triggerBtn,
      dialogEl,
      engine,
      onNavigateWorkspace: (w) => { jumpedTo = w; },
    });
    manual.open('gravity');
    assert.equal(dialogEl.open, true);
    const searchInput = dialogEl.querySelector('#manual-search');
    searchInput.value = 'Momentum';
    searchInput.dispatchEvent({ type: 'input' });
    assert.ok(dialogEl.querySelector('#manual-body').textContent.includes('Momentum'));
    assert.equal(jumpedTo, null);
  });
});

test('Stage 13 (v2.1.0) CI plugin wiring, native SW skip, README & version parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);
  assert.ok(semverToVersionCode(pkg.version) >= 20100);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`>v${pkg.version}<`));

  const appSrc = fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('!isCapacitorNative'), 'app.js must skip sw.js registration inside Capacitor APK');

  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  assert.equal(yml.includes('npm install --no-save'), false, 'build-apk.yml must register plugins in runner package.json for cap sync');
  assert.ok(yml.includes('assets/capacitor.plugins.json'));
  assert.ok(yml.includes('@capacitor/filesystem') && yml.includes('@capacitor/share'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`v${pkg.version}`), 'README.md must stay in sync with current version');
  assert.ok(JSON.stringify(MANUAL_CHAPTERS).includes('inverse-square potential'));
});
