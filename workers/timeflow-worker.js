/**
 * Dedicated ES Module Web Worker for RELATIVMAP: TIMEFLOW N-Body Symplectic Integration.
 * Runs physics loops off the UI main thread on Android / PWA devices.
 */

import { createNBodyModule } from '../core/physics/nbody.js';

let nbody = null;
let sim = null;

self.addEventListener('message', (event) => {
  const msg = event.data ?? {};
  try {
    if (msg.type === 'INIT') {
      nbody = createNBodyModule(msg.constants ?? {});
      sim = nbody.createSimulation({
        bodies: msg.bodies,
        jdTdb: msg.jdTdb,
        integrator: msg.integrator ?? 'yoshida4',
        dt_s: msg.dt_s ?? 43200,
        include1PN: Boolean(msg.include1PN),
        isHypothetical: Boolean(msg.isHypothetical),
        centralIndex: 0,
      });
      sim.presetId = msg.presetId ?? null;
      sim.presetName = msg.presetName ?? null;
      const snap = nbody.getSnapshot(sim, { frameOrigin: msg.frameOrigin ?? 'helio' });
      self.postMessage({ type: 'SNAPSHOT', reqId: msg.reqId ?? 0, snap, stepInfo: { substepsUsed: 0, throttled: false } });
      return;
    }

    if (!nbody || !sim) return;

    if (msg.type === 'STEP') {
      const stepInfo = nbody.stepSimulation(sim, msg.deltaSim_s ?? 0, { maxSubsteps: msg.maxSubsteps ?? 240 });
      const snap = nbody.getSnapshot(sim, { frameOrigin: msg.frameOrigin ?? 'helio' });
      self.postMessage({ type: 'SNAPSHOT', reqId: msg.reqId ?? 0, snap, stepInfo });
      return;
    }

    if (msg.type === 'CONFIG') {
      if (msg.integrator) sim.integrator = msg.integrator;
      if (typeof msg.dt_s === 'number' && msg.dt_s > 0) sim.dt_s = msg.dt_s;
      if (typeof msg.include1PN === 'boolean') sim.include1PN = msg.include1PN;
      const snap = nbody.getSnapshot(sim, { frameOrigin: msg.frameOrigin ?? 'helio' });
      self.postMessage({ type: 'SNAPSHOT', reqId: msg.reqId ?? 0, snap, stepInfo: { substepsUsed: 0, throttled: false } });
      return;
    }

    if (msg.type === 'MUTATE') {
      nbody.mutateBodyState(sim, msg.bodyId, { massMult: msg.massMult ?? null, speedMult: msg.speedMult ?? null });
      const snap = nbody.getSnapshot(sim, { frameOrigin: msg.frameOrigin ?? 'helio' });
      self.postMessage({ type: 'SNAPSHOT', reqId: msg.reqId ?? 0, snap, stepInfo: { substepsUsed: 0, throttled: false } });
      return;
    }

    if (msg.type === 'SPAWN') {
      nbody.addHypotheticalBody(sim, msg.body);
      const snap = nbody.getSnapshot(sim, { frameOrigin: msg.frameOrigin ?? 'helio' });
      self.postMessage({ type: 'SNAPSHOT', reqId: msg.reqId ?? 0, snap, stepInfo: { substepsUsed: 0, throttled: false } });
    }
  } catch (err) {
    self.postMessage({ type: 'ERROR', reqId: msg.reqId ?? 0, message: err?.message ?? 'Worker N-body error' });
  }
});
