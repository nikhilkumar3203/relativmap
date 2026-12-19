/**
 * Dedicated ES Module Web Worker for RELATIVMAP: TIMEFLOW N-Body Symplectic Integration.
 * Holds the authoritative Worker N-body state when active, receives complete physical constants
 * + split-JD epoch, tracks generation IDs to ignore stale responses, and echoes `simMirror`
 * so mid-run Worker failures can fall back cleanly without state loss.
 */

import { createNBodyModule } from '../core/physics/nbody.js';

export function attachTimeflowWorker(host) {
  let nbody = null;
  let sim = null;
  let generation = 0;

  function emitSnapshot(reqId, gen, frameOrigin, stepInfo) {
    const snap = nbody.getSnapshot(sim, { frameOrigin });
    const simMirror = nbody.exportStateMirror(sim);
    const payload = {
      type: 'SNAPSHOT',
      reqId,
      generation: gen,
      snap,
      simMirror,
      stepInfo,
    };
    // Transfer copies of Float64Array buffers directly when host supports Worker transferables
    try {
      const transfers = [
        simMirror.gm.buffer,
        simMirror.pos.buffer,
        simMirror.vel.buffer,
        simMirror.properDiff_s.buffer,
      ];
      host.postMessage(payload, transfers);
    } catch {
      host.postMessage(payload);
    }
  }

  function onMessage(event) {
    const msg = event?.data ?? event ?? {};
    const reqId = msg.reqId ?? 0;
    try {
      if (msg.type === 'INIT') {
        nbody = createNBodyModule(msg.constants ?? {});
        generation = msg.generation ?? generation + 1;
        sim = msg.simMirror
          ? nbody.importStateMirror(msg.simMirror)
          : nbody.createSimulation({
              bodies: msg.bodies,
              jdTdb: msg.splitEpoch ?? msg.jdTdb,
              integrator: msg.integrator ?? 'yoshida4',
              dt_s: msg.dt_s ?? 43200,
              include1PN: Boolean(msg.include1PN),
              isHypothetical: Boolean(msg.isHypothetical),
              centerBarycenter: msg.centerBarycenter ?? true,
              centralIndex: 0,
            });
        sim.presetId = msg.presetId ?? sim.presetId ?? null;
        sim.presetName = msg.presetName ?? sim.presetName ?? null;
        emitSnapshot(reqId, generation, msg.frameOrigin ?? 'helio', {
          substepsUsed: 0,
          requestedDeltaSim_s: 0,
          actualAdvanced_s: 0,
          achievedRatio: 1,
          throttled: false,
        });
        return;
      }

      if (!nbody || !sim) return;
      if (msg.generation !== undefined && msg.generation !== generation) {
        return; // Ignore stale command from previous reset / preset generation
      }

      if (msg.type === 'STEP') {
        const stepInfo = nbody.stepSimulation(sim, msg.deltaSim_s ?? 0, { maxSubsteps: msg.maxSubsteps ?? 240 });
        emitSnapshot(reqId, generation, msg.frameOrigin ?? 'helio', stepInfo);
        return;
      }

      if (msg.type === 'CONFIG') {
        if (msg.integrator) sim.integrator = msg.integrator;
        if (typeof msg.dt_s === 'number' && msg.dt_s > 0) sim.dt_s = msg.dt_s;
        if (typeof msg.include1PN === 'boolean') sim.include1PN = msg.include1PN;
        if (typeof msg.isHypothetical === 'boolean') sim.isHypothetical = msg.isHypothetical;
        emitSnapshot(reqId, generation, msg.frameOrigin ?? 'helio', {
          substepsUsed: 0,
          requestedDeltaSim_s: 0,
          actualAdvanced_s: 0,
          achievedRatio: 1,
          throttled: false,
        });
        return;
      }

      if (msg.type === 'MUTATE') {
        nbody.mutateBodyState(sim, msg.bodyId, { massMult: msg.massMult ?? null, speedMult: msg.speedMult ?? null });
        emitSnapshot(reqId, generation, msg.frameOrigin ?? 'helio', {
          substepsUsed: 0,
          requestedDeltaSim_s: 0,
          actualAdvanced_s: 0,
          achievedRatio: 1,
          throttled: false,
        });
        return;
      }

      if (msg.type === 'SPAWN') {
        nbody.addHypotheticalBody(sim, msg.body);
        emitSnapshot(reqId, generation, msg.frameOrigin ?? 'helio', {
          substepsUsed: 0,
          requestedDeltaSim_s: 0,
          actualAdvanced_s: 0,
          achievedRatio: 1,
          throttled: false,
        });
      }
    } catch (err) {
      host.postMessage({
        type: 'ERROR',
        reqId,
        generation,
        message: err?.message ?? 'Worker N-body error',
      });
    }
  }

  host.addEventListener('message', onMessage);
  return { onMessage };
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  attachTimeflowWorker(self);
}
