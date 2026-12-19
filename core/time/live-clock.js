/**
 * Authoritative Single-Source Live Real-Time & Playback Clock Controller (pure, DOM-free).
 *
 * Strictly separates:
 *  - LIVE REAL-TIME ('live'): continuously locked to device UTC via Unix ms -> IERS UTC/TAI/TT/TDB,
 *    detecting background suspension, device clock corrections, and backward clock jumps without
 *    accumulating animation frame drift or falsely reporting 'LIVE' when out of sync.
 *  - SIMULATION PLAYBACK ('playback'): frame-rate-independent Kahan split-JD accumulation allowing
 *    pause, reverse time, custom multipliers, timeline scrubbing, and historical/future date jumps.
 */

import { deepFreeze } from '../accuracy.js';
import { assertFinite, PhysicsValidationError } from '../errors.js';

export const CLOCK_MODES = deepFreeze({
  LIVE: 'live',
  PLAYBACK: 'playback',
});

export const CLOCK_SYNC_STATUS = deepFreeze({
  LIVE: 'LIVE',
  PLAYBACK: 'PLAYBACK',
  PAUSED: 'PAUSED',
  REVERSE: 'REVERSE',
  RESYNCING: 'RESYNCING',
  OUT_OF_SYNC: 'OUT_OF_SYNC',
});

export function createLiveClockController({
  time,
  getWallMs = () => Date.now(),
  getPerfMs = null,
  maxLiveDrift_ms = 2500,
  backwardTolerance_ms = -250,
  onStateChange = null,
  onAnomaly = null,
} = {}) {
  if (!time || typeof time.convertFromUnixMs !== 'function' || typeof time.createClockAccumulator !== 'function') {
    throw new PhysicsValidationError('MISSING_DEPENDENCY', 'createLiveClockController requires timescale module');
  }

  const readWallMs = () => {
    try {
      return Number(getWallMs());
    } catch {
      return NaN;
    }
  };

  const readPerfMs = () => {
    if (typeof getPerfMs === 'function') {
      try {
        return Number(getPerfMs());
      } catch {
        return NaN;
      }
    }
    if (typeof globalThis.performance?.now === 'function') {
      return globalThis.performance.now();
    }
    return readWallMs();
  };

  const accumulator = time.createClockAccumulator({
    initialTdb: time.createSplitEpoch(2451545.0),
    speedMultiplier: 1,
    direction: 1,
  });

  let mode = CLOCK_MODES.LIVE;
  let syncStatus = CLOCK_SYNC_STATUS.LIVE;
  let simStartTdbSplit = null;
  let anchorWallMs = null;
  let anchorPerfMs = null;
  let lastWallMs = null;
  let lastPerfMs = null;
  let lastSyncWallMs = null;
  let clockDrift_ms = 0;
  let anomaly = null;
  let wasSuspended = false;
  let hiddenAtWallMs = null;
  let anchorReason = 'init';

  function derivePlaybackStatus() {
    const acc = accumulator.getState();
    if (acc.paused || acc.speed === 0) return CLOCK_SYNC_STATUS.PAUSED;
    return acc.direction < 0 ? CLOCK_SYNC_STATUS.REVERSE : CLOCK_SYNC_STATUS.PLAYBACK;
  }

  function emitState(extra = {}) {
    if (typeof onStateChange === 'function') {
      onStateChange({ ...getSnapshot(), ...extra });
    }
  }

  function setOutOfSync(code, detail, delta_ms = 0, drift_ms = 0) {
    accumulator.setPaused(true);
    syncStatus = CLOCK_SYNC_STATUS.OUT_OF_SYNC;
    clockDrift_ms = drift_ms;
    anomaly = { code, detail, delta_ms, drift_ms, detectedAtWallMs: lastWallMs };
    if (typeof onAnomaly === 'function') onAnomaly(anomaly);
    emitState();
    return anomaly;
  }

  function syncToNow({ reason = 'manual', setAsSimStart = true } = {}) {
    const wallMs = readWallMs();
    const perfMs = readPerfMs();

    if (!Number.isFinite(wallMs)) {
      const err = setOutOfSync(
        'SYSTEM_CLOCK_UNAVAILABLE',
        'System UTC clock returned a non-finite value; cannot establish LIVE sync.',
      );
      return { synced: false, anomaly: err, tdbSplit: accumulator.getEpoch(), unixMs: NaN, jumped: false, syncStatus };
    }

    if (syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC || reason === 'resume' || reason === 'return-to-live') {
      syncStatus = CLOCK_SYNC_STATUS.RESYNCING;
      emitState();
    }

    const prevEpoch = accumulator.getEpoch();
    const conv = time.convertFromUnixMs(wallMs);
    const nextTdb = conv.value.tdb;
    const jumped = !simStartTdbSplit || Math.abs(time.compareSplitEpochs(nextTdb, prevEpoch) * 86400) > 1.5;

    mode = CLOCK_MODES.LIVE;
    accumulator.setSpeed(1);
    accumulator.setDirection(1);
    accumulator.setPaused(false);
    accumulator.setEpoch(nextTdb);

    if (setAsSimStart || !simStartTdbSplit) {
      simStartTdbSplit = nextTdb;
    }

    anchorWallMs = wallMs;
    anchorPerfMs = Number.isFinite(perfMs) ? perfMs : null;
    lastWallMs = wallMs;
    lastPerfMs = Number.isFinite(perfMs) ? perfMs : null;
    lastSyncWallMs = wallMs;
    clockDrift_ms = 0;
    anomaly = null;
    wasSuspended = false;
    hiddenAtWallMs = null;
    anchorReason = reason;
    syncStatus = CLOCK_SYNC_STATUS.LIVE;

    emitState();
    return {
      synced: true,
      tdbSplit: nextTdb,
      unixMs: wallMs,
      jumped,
      syncStatus,
      utcConversion: conv,
    };
  }

  function returnToLive() {
    return syncToNow({ reason: 'return-to-live', setAsSimStart: false });
  }

  function initializeForSession(savedSession = null) {
    const syncRes = syncToNow({ reason: 'session-open', setAsSimStart: true });
    const hasPendingPlayback =
      Boolean(savedSession) &&
      typeof savedSession === 'object' &&
      savedSession.mode === CLOCK_MODES.PLAYBACK &&
      Number.isFinite(savedSession.jdInt ?? savedSession.jdTdb);

    return {
      openedLive: syncRes.synced,
      syncResult: syncRes,
      pendingRestorePrompt: hasPendingPlayback ? savedSession : null,
    };
  }

  function restoreSession(savedSession) {
    if (!savedSession || typeof savedSession !== 'object') {
      throw new PhysicsValidationError('INVALID_SESSION', 'Saved TIMEFLOW session object is required');
    }
    const split =
      Number.isFinite(savedSession.jdInt) && Number.isFinite(savedSession.dayFrac)
        ? time.createSplitEpoch({ jdInt: savedSession.jdInt, dayFrac: savedSession.dayFrac })
        : time.createSplitEpoch(savedSession.jdTdb);

    const nextSpeed = Number.isFinite(savedSession.speed) ? Math.abs(savedSession.speed) : 86400;
    const nextDir = savedSession.direction < 0 ? -1 : 1;
    const shouldPause = savedSession.paused !== undefined ? Boolean(savedSession.paused) : true;

    mode = CLOCK_MODES.PLAYBACK;
    simStartTdbSplit = split;
    accumulator.setEpoch(split);
    accumulator.setSpeed(nextSpeed);
    accumulator.setDirection(nextDir);
    accumulator.setPaused(shouldPause);
    lastWallMs = readWallMs();
    lastPerfMs = readPerfMs();
    clockDrift_ms = 0;
    anomaly = null;
    wasSuspended = false;
    anchorReason = 'session-restore';
    syncStatus = derivePlaybackStatus();
    emitState();
    return getSnapshot();
  }

  function tick(explicitWallMs = null, explicitPerfMs = null) {
    const curWallMs = explicitWallMs !== null && explicitWallMs !== undefined ? Number(explicitWallMs) : readWallMs();
    const curPerfMs = explicitPerfMs !== null && explicitPerfMs !== undefined ? Number(explicitPerfMs) : readPerfMs();
    const prevPerfMs = lastPerfMs;
    const prevWallMs = lastWallMs;
    lastPerfMs = Number.isFinite(curPerfMs) ? curPerfMs : lastPerfMs;

    const st = accumulator.getState();
    if (st.paused) {
      if (Number.isFinite(curWallMs)) lastWallMs = curWallMs;
      return {
        tdbSplit: st.epoch,
        changed: false,
        jumped: false,
        deltaSim_s: 0,
        anomaly,
        syncStatus,
      };
    }

    if (mode === CLOCK_MODES.LIVE) {
      if (!Number.isFinite(curWallMs)) {
        const err = setOutOfSync(
          'SYSTEM_CLOCK_UNAVAILABLE',
          'Device UTC clock became unavailable during LIVE sync.',
        );
        return { tdbSplit: st.epoch, changed: false, jumped: false, deltaSim_s: 0, anomaly: err, syncStatus };
      }

      const deltaFromLastWall_ms = prevWallMs !== null ? curWallMs - prevWallMs : 0;
      const elapsedWall_ms = anchorWallMs !== null ? curWallMs - anchorWallMs : 0;
      const elapsedPerf_ms =
        anchorPerfMs !== null && Number.isFinite(curPerfMs) ? curPerfMs - anchorPerfMs : null;
      const drift_ms = elapsedPerf_ms !== null ? elapsedWall_ms - elapsedPerf_ms : 0;

      // Detect backward clock step cleanly and refuse to report LIVE until resynced
      if (deltaFromLastWall_ms < backwardTolerance_ms || drift_ms < -maxLiveDrift_ms) {
        lastWallMs = curWallMs;
        const err = setOutOfSync(
          'CLOCK_BACKWARD',
          `Device system clock moved backward (${(deltaFromLastWall_ms / 1000).toFixed(1)} s); LIVE sync paused.`,
          deltaFromLastWall_ms,
          drift_ms,
        );
        return { tdbSplit: st.epoch, changed: false, jumped: false, deltaSim_s: 0, anomaly: err, syncStatus };
      }

      // Detect sudden un-suspended device clock step forward (> threshold relative to monotonic perf timer)
      if (!wasSuspended && elapsedPerf_ms !== null && drift_ms > maxLiveDrift_ms) {
        lastWallMs = curWallMs;
        const err = setOutOfSync(
          'SYSTEM_CLOCK_SHIFTED',
          `Device system clock jumped +${(drift_ms / 1000).toFixed(1)} s relative to monotonic timer; tap Sync to Now to reconcile.`,
          deltaFromLastWall_ms,
          drift_ms,
        );
        return { tdbSplit: st.epoch, changed: false, jumped: false, deltaSim_s: 0, anomaly: err, syncStatus };
      }

      // If waking cleanly from OS suspend with forward wall step, transition smoothly through RESYNCING -> LIVE
      if (wasSuspended) {
        const resyncRes = syncToNow({ reason: 'resume', setAsSimStart: false });
        return {
          tdbSplit: resyncRes.tdbSplit,
          changed: true,
          jumped: resyncRes.jumped,
          deltaSim_s: time.compareSplitEpochs(resyncRes.tdbSplit, st.epoch) * 86400,
          anomaly: null,
          syncStatus: resyncRes.syncStatus,
        };
      }

      // Continuous wall-clock lock (zero accumulated RAF error even across lag spikes)
      const conv = time.convertFromUnixMs(curWallMs);
      const nextTdb = conv.value.tdb;
      const deltaSim_s = time.compareSplitEpochs(nextTdb, st.epoch) * 86400;
      accumulator.setEpoch(nextTdb);
      lastWallMs = curWallMs;
      clockDrift_ms = drift_ms;
      syncStatus = CLOCK_SYNC_STATUS.LIVE;
      return {
        tdbSplit: nextTdb,
        changed: Math.abs(deltaSim_s) > 0,
        jumped: Math.abs(deltaSim_s) > 2.0,
        deltaSim_s,
        anomaly: null,
        syncStatus,
      };
    }

    // PLAYBACK mode: frame-rate-independent Kahan split-JD step
    const dtPerf_s =
      prevPerfMs !== null && Number.isFinite(curPerfMs) ? Math.max(0, (curPerfMs - prevPerfMs) / 1000) : 0;
    if (Number.isFinite(curWallMs)) lastWallMs = curWallMs;
    const before = st.epoch;
    const after = dtPerf_s > 0 ? accumulator.step(dtPerf_s) : before;
    const deltaSim_s = time.compareSplitEpochs(after, before) * 86400;
    syncStatus = derivePlaybackStatus();
    return {
      tdbSplit: after,
      changed: dtPerf_s > 0 && st.speed > 0,
      jumped: false,
      deltaSim_s,
      anomaly: null,
      syncStatus,
    };
  }

  function notifyHidden() {
    wasSuspended = true;
    hiddenAtWallMs = readWallMs();
  }

  function notifyVisible() {
    const curWall = readWallMs();
    const curPerf = readPerfMs();
    const elapsedAway_s =
      hiddenAtWallMs !== null && Number.isFinite(curWall) ? (curWall - hiddenAtWallMs) / 1000 : 0;

    if (mode === CLOCK_MODES.LIVE && !accumulator.getState().paused) {
      if (!Number.isFinite(curWall) || elapsedAway_s < -0.25) {
        wasSuspended = false;
        setOutOfSync(
          'CLOCK_BACKWARD',
          'Device UTC clock stepped backward while app was backgrounded; tap Sync to Now.',
          elapsedAway_s * 1000,
          0,
        );
        return { resynced: false, anomaly, elapsedAway_s };
      }
      const res = syncToNow({ reason: 'resume', setAsSimStart: false });
      return { resynced: res.synced, jumped: elapsedAway_s > 2.0, elapsedAway_s, tdbSplit: res.tdbSplit };
    }

    wasSuspended = false;
    lastWallMs = Number.isFinite(curWall) ? curWall : lastWallMs;
    lastPerfMs = Number.isFinite(curPerf) ? curPerf : lastPerfMs;
    return { resynced: false, jumped: false, elapsedAway_s };
  }

  function pause() {
    accumulator.setPaused(true);
    syncStatus = CLOCK_SYNC_STATUS.PAUSED;
    emitState();
    return getSnapshot();
  }

  function resume() {
    const st = accumulator.getState();
    if (st.speed === 0) accumulator.setSpeed(1);
    // Resuming from a paused snapshot always enters PLAYBACK at that frozen epoch so the user's paused instant is never wiped!
    if (mode === CLOCK_MODES.LIVE && st.paused) {
      mode = CLOCK_MODES.PLAYBACK;
    }
    accumulator.setPaused(false);
    lastPerfMs = readPerfMs();
    lastWallMs = readWallMs();
    syncStatus = derivePlaybackStatus();
    emitState();
    return getSnapshot();
  }

  function setSpeed(nextSpeed, { autoPlay = true } = {}) {
    assertFinite(nextSpeed, 'nextSpeed');
    const absSpeed = Math.abs(nextSpeed);
    if (absSpeed === 0) {
      accumulator.setSpeed(0);
      accumulator.setPaused(true);
      mode = CLOCK_MODES.PLAYBACK;
      syncStatus = CLOCK_SYNC_STATUS.PAUSED;
      emitState();
      return getSnapshot();
    }
    mode = CLOCK_MODES.PLAYBACK;
    accumulator.setSpeed(absSpeed);
    if (autoPlay) accumulator.setPaused(false);
    lastPerfMs = readPerfMs();
    lastWallMs = readWallMs();
    anomaly = null;
    syncStatus = derivePlaybackStatus();
    emitState();
    return getSnapshot();
  }

  function setDirection(nextDir) {
    const dir = nextDir >= 0 ? 1 : -1;
    mode = CLOCK_MODES.PLAYBACK;
    accumulator.setDirection(dir);
    lastPerfMs = readPerfMs();
    anomaly = null;
    syncStatus = derivePlaybackStatus();
    emitState();
    return getSnapshot();
  }

  function jumpToEpoch(splitOrJd, { setAsStartEpoch = false, keepPlayState = false } = {}) {
    const split = time.createSplitEpoch(splitOrJd);
    mode = CLOCK_MODES.PLAYBACK;
    accumulator.setEpoch(split);
    if (!keepPlayState) accumulator.setPaused(true);
    if (setAsStartEpoch || !simStartTdbSplit) simStartTdbSplit = split;
    lastPerfMs = readPerfMs();
    lastWallMs = readWallMs();
    anomaly = null;
    syncStatus = derivePlaybackStatus();
    emitState();
    return getSnapshot();
  }

  function resetSimulation({ target = 'live' } = {}) {
    if (target === 'start-epoch' && simStartTdbSplit) {
      mode = CLOCK_MODES.PLAYBACK;
      accumulator.setEpoch(simStartTdbSplit);
      accumulator.setSpeed(1);
      accumulator.setDirection(1);
      accumulator.setPaused(false);
      lastPerfMs = readPerfMs();
      lastWallMs = readWallMs();
      anomaly = null;
      syncStatus = CLOCK_SYNC_STATUS.PLAYBACK;
      emitState();
      return { resetTarget: 'start-epoch', snapshot: getSnapshot() };
    }
    const syncRes = syncToNow({ reason: 'reset-live', setAsSimStart: true });
    return { resetTarget: 'live', syncResult: syncRes, snapshot: getSnapshot() };
  }

  function setSimStartEpoch(splitOrJd) {
    simStartTdbSplit = time.createSplitEpoch(splitOrJd);
    return simStartTdbSplit;
  }

  /**
   * Synchronize accumulator split epoch directly from an external N-body / Worker
   * snapshot without altering current mode or discarding pause/start metadata.
   */
  function syncEpochRaw(splitOrJd) {
    const split = time.createSplitEpoch(splitOrJd);
    accumulator.setEpoch(split);
    syncStatus = mode === CLOCK_MODES.LIVE && !accumulator.getState().paused
      ? CLOCK_SYNC_STATUS.LIVE
      : derivePlaybackStatus();
    return split;
  }

  function getSnapshot() {
    const acc = accumulator.getState();
    const conv = time.convertFromTdb(acc.epoch);
    return {
      mode,
      syncStatus,
      paused: acc.paused,
      speed: acc.speed,
      direction: acc.direction,
      tdbSplit: acc.epoch,
      jdTdb: conv.tdb.jd,
      simStartTdbSplit,
      utcConversion: conv,
      clockDrift_ms,
      lastSyncWallMs,
      anchorReason,
      anomaly,
    };
  }

  return Object.freeze({
    CLOCK_MODES,
    CLOCK_SYNC_STATUS,
    syncToNow,
    returnToLive,
    initializeForSession,
    restoreSession,
    tick,
    notifyHidden,
    notifyVisible,
    pause,
    resume,
    setSpeed,
    setDirection,
    jumpToEpoch,
    resetSimulation,
    setSimStartEpoch,
    syncEpochRaw,
    getAccumulator: () => accumulator,
    getSnapshot,
    getStatusSummary({ outOfFitSpan = false, chaosLimitExceeded = false } = {}) {
      const snap = getSnapshot();
      const limitActive = Boolean(outOfFitSpan || chaosLimitExceeded);
      let label = snap.syncStatus;
      if (snap.syncStatus === CLOCK_SYNC_STATUS.LIVE) label = 'LIVE · 1× SYNCED';
      else if (snap.syncStatus === CLOCK_SYNC_STATUS.OUT_OF_SYNC) label = 'OUT OF SYNC';
      else if (snap.syncStatus === CLOCK_SYNC_STATUS.RESYNCING) label = 'RESYNCING...';
      else if (snap.syncStatus === CLOCK_SYNC_STATUS.REVERSE) label = 'REVERSE PLAYBACK';
      else if (snap.syncStatus === CLOCK_SYNC_STATUS.PLAYBACK) label = 'PLAYBACK';
      else if (snap.syncStatus === CLOCK_SYNC_STATUS.PAUSED) label = 'PAUSED';
      return {
        ...snap,
        modelLimitExceeded: limitActive,
        label: limitActive ? `${label} · MODEL LIMIT EXCEEDED` : label,
      };
    },
  });
}
