import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { CLOCK_MODES, CLOCK_SYNC_STATUS } from '../core/time/live-clock.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { MANUAL_CHAPTERS, MANUAL_VERSION } from '../ui/manual-content.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function createMemAdapter() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('Stage 5.1-1 Timescale Unix ms UTC -> TAI -> TT -> TDB chain & Astronomical CE/BCE formatting', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const { time } = engine;

  // Fixed UTC instant: 2026-12-18 16:30:00.250 UTC (verified via Date.UTC, immune to OS timezone)
  const utcMs = Date.UTC(2026, 11, 18, 16, 30, 0, 250);
  const res = time.convertFromUnixMs(utcMs);
  assert.equal(res.value.isAtomicEra, true);
  assert.equal(res.value.tai.taiMinusUtc_s, 37);
  assert.ok(Math.abs(res.value.tt.ttMinusUtcOrUt1_s - 69.184) < 1e-12);
  assert.ok(res.value.utc.iso.startsWith('2026-12-18 16:30:00.25'));
  assert.equal(res.value.utc.calendar.astronomicalYearLabel, '2026 CE');

  // Round-trip split UTC back to Unix ms within < 1 ms
  const backMs = time.splitUtcToUnixMs(res.value.utc);
  assert.ok(Math.abs(backMs - utcMs) < 1e-6);

  // Round-trip TDB -> UTC confirms same calendar instant (< 1e-6 s)
  const inv = time.convertFromTdb(res.value.tdb);
  assert.equal(inv.utcOrUt1.scaleLabel, 'UTC');
  assert.ok(inv.utcOrUt1.iso.startsWith('2026-12-18 16:30:00.25'));

  // Negative & zero astronomical year formatting
  assert.equal(time.formatAstronomicalYear(2026), '2026 CE');
  assert.equal(time.formatAstronomicalYear(0), '1 BCE (Astro 0)');
  assert.equal(time.formatAstronomicalYear(-500), '501 BCE (Astro -500)');
});

test('Stage 5.1-1 LiveClockController: LIVE 1x sync, pause/resume, suspend wakeup, backward clock anomaly & resets', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  let wallMs = Date.UTC(2026, 11, 18, 16, 30, 0, 0);
  let perfMs = 10000;

  const clock = engine.createLiveClock({
    getWallMs: () => wallMs,
    getPerfMs: () => perfMs,
  });

  // Initial session syncs strictly to wallMs at 1x LIVE
  const initRes = clock.initializeForSession(null);
  assert.equal(initRes.openedLive, true);
  assert.equal(initRes.pendingRestorePrompt, null);
  let snap = clock.getSnapshot();
  assert.equal(snap.mode, CLOCK_MODES.LIVE);
  assert.equal(snap.syncStatus, CLOCK_SYNC_STATUS.LIVE);
  assert.equal(snap.speed, 1);
  assert.equal(snap.direction, 1);
  assert.ok(snap.utcConversion.utcOrUt1.iso.startsWith('2026-12-18 16:30:00'));

  // Advance +45 seconds cleanly (monotonic perf + wall matching 1x)
  wallMs += 45000;
  perfMs += 45000;
  const tick1 = clock.tick();
  assert.equal(tick1.anomaly, null);
  assert.equal(tick1.syncStatus, CLOCK_SYNC_STATUS.LIVE);
  assert.ok(Math.abs(tick1.deltaSim_s - 45) < 1e-3);
  assert.ok(clock.getSnapshot().utcConversion.utcOrUt1.iso.startsWith('2026-12-18 16:30:45'));

  // Pausing then resuming preserves the paused instant by transitioning into PLAYBACK (no forced jump)
  clock.pause();
  assert.equal(clock.getSnapshot().syncStatus, CLOCK_SYNC_STATUS.PAUSED);
  wallMs += 60000;
  perfMs += 60000;
  const tickPaused = clock.tick();
  assert.equal(tickPaused.changed, false);
  assert.ok(clock.getSnapshot().utcConversion.utcOrUt1.iso.startsWith('2026-12-18 16:30:45'));

  clock.resume();
  assert.equal(clock.getSnapshot().mode, CLOCK_MODES.PLAYBACK);
  assert.equal(clock.getSnapshot().syncStatus, CLOCK_SYNC_STATUS.PLAYBACK);
  assert.ok(clock.getSnapshot().utcConversion.utcOrUt1.iso.startsWith('2026-12-18 16:30:45'));

  // Return to Live catches back up to actual wallMs (16:31:45)
  clock.returnToLive();
  snap = clock.getSnapshot();
  assert.equal(snap.mode, CLOCK_MODES.LIVE);
  assert.equal(snap.syncStatus, CLOCK_SYNC_STATUS.LIVE);
  assert.ok(snap.utcConversion.utcOrUt1.iso.startsWith('2026-12-18 16:31:45'));

  // Background sleep where performance.now pauses while Date.now advances 10 minutes
  clock.notifyHidden();
  wallMs += 600000;
  perfMs += 50;
  const wakeRes = clock.notifyVisible();
  assert.equal(wakeRes.resynced, true);
  assert.equal(wakeRes.jumped, true);
  assert.equal(clock.getSnapshot().syncStatus, CLOCK_SYNC_STATUS.LIVE);
  assert.ok(clock.getSnapshot().utcConversion.utcOrUt1.iso.startsWith('2026-12-18 16:41:45'));

  // Sudden backward device clock jump (-300 s) -> MUST detect OUT_OF_SYNC, refuse to report LIVE
  wallMs -= 300000;
  perfMs += 16;
  const anomalyTick = clock.tick();
  assert.equal(anomalyTick.syncStatus, CLOCK_SYNC_STATUS.OUT_OF_SYNC);
  assert.equal(anomalyTick.anomaly?.code, 'CLOCK_BACKWARD');
  assert.equal(clock.getSnapshot().paused, true);

  // Sync to Now clears anomaly and re-locks
  wallMs += 305000;
  perfMs += 1000;
  clock.syncToNow();
  assert.equal(clock.getSnapshot().syncStatus, CLOCK_SYNC_STATUS.LIVE);
  assert.equal(clock.getSnapshot().anomaly, null);

  // Explicit resetSimulation target choice: 'start-epoch' vs 'live'
  const histSplit = engine.time.calendarToSplitJD({ year: -500, month: 6, day: 21, hour: 12, minute: 0, second: 0 });
  clock.jumpToEpoch(histSplit, { setAsStartEpoch: true });
  clock.setSpeed(3600);
  clock.setDirection(-1);
  assert.equal(clock.getSnapshot().syncStatus, CLOCK_SYNC_STATUS.REVERSE);

  clock.resetSimulation({ target: 'start-epoch' });
  assert.equal(clock.getSnapshot().mode, CLOCK_MODES.PLAYBACK);
  assert.equal(clock.getSnapshot().utcConversion.utcOrUt1.calendar.year, -500);

  clock.resetSimulation({ target: 'live' });
  assert.equal(clock.getSnapshot().mode, CLOCK_MODES.LIVE);
  assert.equal(clock.getSnapshot().syncStatus, CLOCK_SYNC_STATUS.LIVE);
});

test('Stage 5.1-1 UI Mount: auto Live UTC init, atomic date-to-ephemeris lock, Reset Cam isolation & cold-start session restore', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    let wallMs = Date.UTC(2026, 11, 18, 17, 0, 0, 0);
    let perfMs = 5000;
    const storageAdapter = createMemAdapter();
    const engine = createRelativEngine(loadDataBundleFromDisk(), {
      initialWallMs: wallMs,
      storageAdapter,
    });
    const toast = createToastController(document.createElement('div'));
    const dlg = document.createElement('dialog');
    const title = document.createElement('h2');
    const body = document.createElement('div');
    const closeBtn = document.createElement('button');
    const inspector = createInspectorController(dlg, title, body, closeBtn, engine.accuracy);

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    const view = mountTimeflowView(tfEl, {
      engine,
      inspector,
      toast,
      exportDialog: null,
      storageAdapter,
      clockOptions: { getWallMs: () => wallMs, getPerfMs: () => perfMs },
    });
    view.onShow();

    // Must open LIVE at 2026-12-18 17:00 UTC (never hardcoded Reset 2025)
    assert.ok(!tfEl.textContent.includes('Reset 2025'), 'Hardcoded Reset 2025 button must be removed');
    assert.equal(view.getSyncStatus(), CLOCK_SYNC_STATUS.LIVE);
    assert.ok(tfEl.querySelector('#tf-sync-pill').textContent.includes('LIVE'));
    assert.ok(tfEl.querySelector('#tf-clock-grid').textContent.includes('2026-12-18 17:00:00'));

    // Atomic consistency check: UI epoch === Engine Bus split epoch === evaluated Earth position at same TDB
    const snap1 = view.getClockSnapshot();
    assert.equal(engine.bus.getSnapshot().tfSplitEpoch.jdInt, snap1.tdbSplit.jdInt);
    const ephemEarth1 = engine.ephemeris.getAllStatesAtEpoch(snap1.tdbSplit).value.bodies.earth.rVec;

    // Advance +86400s via suspend wakeup and verify Earth moved ~1 day (~2.57 million km) AND UI matches
    view.onHide();
    wallMs += 86400000;
    perfMs += 100;
    view.onShow();
    const snap2 = view.getClockSnapshot();
    const ephemEarth2 = engine.ephemeris.getAllStatesAtEpoch(snap2.tdbSplit).value.bodies.earth.rVec;
    const displacement_m = Math.hypot(
      ephemEarth2[0] - ephemEarth1[0],
      ephemEarth2[1] - ephemEarth1[1],
      ephemEarth2[2] - ephemEarth1[2],
    );
    assert.ok(displacement_m > 2.4e9 && displacement_m < 2.7e9, `Expected ~1 day Earth displacement, got ${displacement_m}`);
    assert.ok(tfEl.querySelector('#tf-clock-grid').textContent.includes('2026-12-19 17:00:00'));

    // Historical negative year jump (-0500-06-21 12:00 -> 501 BCE) transitions cleanly to PLAYBACK
    tfEl.querySelector('#tf-date-jump').value = '-0500-06-21 12:00';
    tfEl.querySelector('#tf-apply-date').click();
    assert.equal(view.getClockSnapshot().mode, CLOCK_MODES.PLAYBACK);
    assert.ok(tfEl.querySelector('#tf-clock-grid').textContent.includes('501 BCE'));
    assert.notEqual(tfEl.querySelector('#tf-return-live-btn').style.display, 'none');

    // Reset Camera must NOT modify simulation clock!
    const splitBeforeCamReset = view.getClockSnapshot().tdbSplit;
    view.getRenderer().camera.setState({ yaw_rad: 1.5, distance: 25 });
    tfEl.querySelector('#tf-reset-cam-btn').click();
    assert.equal(view.getClockSnapshot().tdbSplit.jdInt, splitBeforeCamReset.jdInt);
    assert.equal(view.getClockSnapshot().tdbSplit.dayFrac, splitBeforeCamReset.dayFrac);
    assert.ok(Math.abs(view.getRenderer().camera.state.yaw_rad - -0.75) < 1e-6);

    // Same-session onHide() -> onShow() in PLAYBACK must preserve exact historical epoch
    view.onHide();
    wallMs += 3600000;
    view.onShow();
    assert.equal(view.getClockSnapshot().tdbSplit.jdInt, splitBeforeCamReset.jdInt);

    // Simulate cold app restart (new mountTimeflowView reading the saved storageAdapter):
    // Opens LIVE today without overwriting the saved -0500 playback session, and shows Restore banner!
    view.destroy();
    const tfEl2 = document.createElement('section');
    document.body.appendChild(tfEl2);
    const view2 = mountTimeflowView(tfEl2, {
      engine: createRelativEngine(loadDataBundleFromDisk(), { initialWallMs: wallMs, storageAdapter }),
      inspector,
      toast,
      exportDialog: null,
      storageAdapter,
      clockOptions: { getWallMs: () => wallMs, getPerfMs: () => perfMs },
    });
    view2.onShow();

    assert.equal(view2.getSyncStatus(), CLOCK_SYNC_STATUS.LIVE);
    assert.ok(tfEl2.querySelector('#tf-clock-grid').textContent.includes('2026-12-19'));
    assert.notEqual(tfEl2.querySelector('#tf-session-banner').style.display, 'none');
    assert.ok(view2.getPendingRestoreSession() !== null);

    // Clicking Restore Saved brings back the exact -0500 run cleanly!
    tfEl2.querySelector('#tf-restore-session-btn').click();
    assert.equal(view2.getClockSnapshot().utcConversion.utcOrUt1.calendar.year, -500);
    assert.equal(tfEl2.querySelector('#tf-session-banner').style.display, 'none');

    // Clicking Return to Live restores synchronized real time
    tfEl2.querySelector('#tf-return-live-btn').click();
    assert.equal(view2.getSyncStatus(), CLOCK_SYNC_STATUS.LIVE);
    assert.ok(tfEl2.querySelector('#tf-clock-grid').textContent.includes('2026-12-19'));

    view2.destroy();
  });
});

test('Stage 5.1-1 version, manual guide-points, and sw.js precache parity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('-')[0].split('.').map(Number);
  assert.ok(maj * 10000 + min * 100 + pat >= 50001, `Expected >= 5.0.1, got ${pkg.version}`);
  assert.equal(MANUAL_VERSION, pkg.version);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./core/time/live-clock.js'"));
  assert.ok(sw.includes(`relativmap-v${pkg.version.split('-')[0]}-${(pkg.version.split('-')[1] || 'release').replace(/\./g, '-')}`));

  const tfChapter = MANUAL_CHAPTERS.find((c) => c.id === 'timeflow');
  const text = JSON.stringify(tfChapter);
  assert.ok(text.includes('Sync to Now') && text.includes('Return to Live') && text.includes('Reset Cam'));
});
