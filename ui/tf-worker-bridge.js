/**
 * Extracted Web Worker IPC & Synchronous Fallback Bridge for TIMEFLOW N-Body/Sandbox.
 * First Strangler-Fig extraction from ui/timeflow-view.js (~160 lines isolated cleanly).
 * Preserves monotonic reqId & simGeneration race fencing and measures Worker step timings.
 */

export function createTimeflowWorkerBridge({
  nbody,
  constants,
  onSnapshot,
  onFallbackToast,
  getFrameOrigin,
}) {
  let worker = null;
  let workerReady = false;
  let workerBusy = false;
  let workerReqId = 0;
  let minExpectedWorkerReqId = 0;
  let simGeneration = 0;
  let lastStepSentPerfMs = null;
  let lastStepRoundTripMs = 0;

  function stop({ invalidateGeneration = false } = {}) {
    if (invalidateGeneration) simGeneration += 1;
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Ignore mock worker errors
      }
    }
    worker = null;
    workerReady = false;
    workerBusy = false;
    lastStepSentPerfMs = null;
  }

  function startOrSync(activeSim) {
    if (typeof Worker !== 'function' || !activeSim) {
      workerReady = false;
      return;
    }
    try {
      if (!worker) {
        worker = new Worker('./workers/timeflow-worker.js', { type: 'module' });
        worker.onmessage = (event) => {
          const msg = event.data ?? {};
          if (msg.generation !== undefined && msg.generation !== simGeneration) {
            return;
          }
          if (typeof msg.reqId === 'number' && msg.reqId < minExpectedWorkerReqId) {
            return;
          }
          if (msg.type === 'SNAPSHOT' && msg.snap?.value) {
            if (lastStepSentPerfMs !== null) {
              const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
              lastStepRoundTripMs = Math.max(0, nowPerf - lastStepSentPerfMs);
              lastStepSentPerfMs = null;
            }
            workerBusy = false;
            workerReady = true;
            onSnapshot?.({
              snap: msg.snap,
              simMirror: msg.simMirror ?? null,
              stepInfo: msg.stepInfo ?? null,
              stepDurationMs: lastStepRoundTripMs,
            });
          } else if (msg.type === 'ERROR') {
            workerBusy = false;
            workerReady = false;
            lastStepSentPerfMs = null;
            onFallbackToast?.(`N-Body Worker fallback: ${msg.message || 'using synchronized main thread'}`);
          }
        };
        worker.onerror = () => {
          stop();
        };
      }
      simGeneration += 1;
      const initReqId = ++workerReqId;
      minExpectedWorkerReqId = initReqId;
      const mirror = nbody.exportStateMirror(activeSim);
      worker.postMessage({
        type: 'INIT',
        reqId: initReqId,
        generation: simGeneration,
        constants: {
          G: { value: constants.G.value },
          c: { value: constants.c.value },
          AU: { value: constants.AU.value },
          day_s: { value: constants.day_s.value },
          R_sun: { value: constants.R_sun?.value ?? 695700000 },
        },
        simMirror: mirror,
        splitEpoch: mirror.splitEpoch,
        jdTdb: mirror.jdTdb,
        integrator: activeSim.integrator,
        dt_s: activeSim.dt_s,
        include1PN: activeSim.include1PN,
        isHypothetical: activeSim.isHypothetical,
        presetId: activeSim.presetId,
        presetName: activeSim.presetName,
        frameOrigin: getFrameOrigin(),
      });
      workerReady = true;
    } catch {
      stop();
    }
  }

  function postStep(deltaSim_s, { maxSubsteps = 240 } = {}) {
    if (!worker || !workerReady) return false;
    workerBusy = true;
    lastStepSentPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    worker.postMessage({
      type: 'STEP',
      reqId: ++workerReqId,
      generation: simGeneration,
      deltaSim_s,
      maxSubsteps,
      frameOrigin: getFrameOrigin(),
    });
    return true;
  }

  function postConfig(payload = {}) {
    if (!worker || !workerReady) return false;
    worker.postMessage({
      type: 'CONFIG',
      reqId: ++workerReqId,
      generation: simGeneration,
      frameOrigin: getFrameOrigin(),
      ...payload,
    });
    return true;
  }

  function postMutate(payload = {}) {
    if (!worker || !workerReady) return false;
    const reqId = ++workerReqId;
    minExpectedWorkerReqId = reqId;
    worker.postMessage({
      type: 'MUTATE',
      reqId,
      generation: simGeneration,
      frameOrigin: getFrameOrigin(),
      ...payload,
    });
    return true;
  }

  function postSpawn(payload = {}) {
    if (!worker || !workerReady) return false;
    const reqId = ++workerReqId;
    minExpectedWorkerReqId = reqId;
    worker.postMessage({
      type: 'SPAWN',
      reqId,
      generation: simGeneration,
      frameOrigin: getFrameOrigin(),
      ...payload,
    });
    return true;
  }

  function postLaunchCraft(payload = {}) {
    if (!worker || !workerReady) return false;
    const reqId = ++workerReqId;
    minExpectedWorkerReqId = reqId;
    worker.postMessage({
      type: 'LAUNCH_CRAFT',
      reqId,
      generation: simGeneration,
      frameOrigin: getFrameOrigin(),
      ...payload,
    });
    return true;
  }

  function postRemoveCraft(craftId) {
    if (!worker || !workerReady) return false;
    const reqId = ++workerReqId;
    minExpectedWorkerReqId = reqId;
    worker.postMessage({
      type: 'REMOVE_CRAFT',
      reqId,
      generation: simGeneration,
      frameOrigin: getFrameOrigin(),
      craftId,
    });
    return true;
  }

  function postApplyBurn(payload = {}) {
    if (!worker || !workerReady) return false;
    const reqId = ++workerReqId;
    minExpectedWorkerReqId = reqId;
    worker.postMessage({
      type: 'APPLY_BURN',
      reqId,
      generation: simGeneration,
      frameOrigin: getFrameOrigin(),
      ...payload,
    });
    return true;
  }

  return {
    stop,
    startOrSync,
    postStep,
    postConfig,
    postMutate,
    postSpawn,
    postLaunchCraft,
    postRemoveCraft,
    postApplyBurn,
    getState: (activeSim = null) => ({
      workerReady,
      workerBusy,
      simGeneration,
      lastStepRoundTripMs,
      activeSim,
    }),
  };
}
