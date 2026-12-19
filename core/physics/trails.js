/**
 * Fixed-Capacity TypedArray Orbital Ring-Buffer Trails (pure, DOM-free).
 * Eliminates GC allocations during continuous mobile 60fps simulation.
 * Stores up to `capacity` 3D ecliptic positions (meters) + TDB JD timestamps per body.
 */

import { assertPositive } from '../errors.js';

export function createTrailBuffer(capacity = 400) {
  assertPositive(capacity, 'capacity');
  const maxPts = Math.trunc(capacity);
  const channels = new Map();
  let contextMeta = { frameOrigin: 'helio', simMode: 'ephemeris', presetId: null };

  function ensureContext(nextMeta = {}) {
    const nextOrigin = nextMeta.frameOrigin ?? contextMeta.frameOrigin;
    const nextMode = nextMeta.simMode ?? contextMeta.simMode;
    const nextPreset = nextMeta.presetId !== undefined ? nextMeta.presetId : contextMeta.presetId;
    if (
      nextOrigin !== contextMeta.frameOrigin ||
      nextMode !== contextMeta.simMode ||
      nextPreset !== contextMeta.presetId
    ) {
      channels.clear();
      contextMeta = { frameOrigin: nextOrigin, simMode: nextMode, presetId: nextPreset };
      return true;
    }
    return false;
  }

  function getContext() {
    return { ...contextMeta };
  }

  function getOrCreate(id) {
    let ch = channels.get(id);
    if (!ch) {
      ch = {
        coords: new Float64Array(maxPts * 3),
        jds: new Float64Array(maxPts),
        head: 0,
        count: 0,
        lastDir: 0,
        lastJd: NaN,
        lastX: NaN,
        lastY: NaN,
        lastZ: NaN,
      };
      channels.set(id, ch);
    }
    return ch;
  }

  /**
   * When time direction flips relative to already-stored timestamps, rewind
   * samples lying strictly on the overturned side of `targetJd` so reversed traces
   * cleanly unwind without leaving double-back overlapped polylines.
   */
  function rewindChannelForTurnaround(ch, targetJd, nextDir) {
    while (ch.count > 0) {
      const newestSlot = (ch.head - 1 + maxPts) % maxPts;
      const sampleJd = ch.jds[newestSlot];
      const isStaleTurnaround = nextDir < 0 ? sampleJd > targetJd : sampleJd < targetJd;
      if (!isStaleTurnaround) break;
      ch.head = newestSlot;
      ch.count -= 1;
    }
    if (ch.count > 0) {
      const tipSlot = (ch.head - 1 + maxPts) % maxPts;
      ch.lastJd = ch.jds[tipSlot];
      ch.lastX = ch.coords[tipSlot * 3];
      ch.lastY = ch.coords[tipSlot * 3 + 1];
      ch.lastZ = ch.coords[tipSlot * 3 + 2];
    } else {
      ch.head = 0;
      ch.lastJd = NaN;
      ch.lastX = NaN;
      ch.lastY = NaN;
      ch.lastZ = NaN;
    }
  }

  function pushPoint(id, rVec_m, jdTdb, minStepSq_m2 = 0, { trimOnReverse = true } = {}) {
    const ch = getOrCreate(id);
    const x = rVec_m[0];
    const y = rVec_m[1];
    const z = rVec_m[2];

    if (ch.count > 0 && Number.isFinite(jdTdb) && Number.isFinite(ch.lastJd)) {
      const dJd = jdTdb - ch.lastJd;
      if (Math.abs(dJd) > 1e-12) {
        const nextDir = dJd > 0 ? 1 : -1;
        if (trimOnReverse && ch.lastDir !== 0 && nextDir !== ch.lastDir) {
          rewindChannelForTurnaround(ch, jdTdb, nextDir);
        }
        ch.lastDir = nextDir;
      }
    } else if (ch.count === 0) {
      ch.lastDir = 0;
    }

    if (ch.count > 0 && minStepSq_m2 > 0) {
      const dx = x - ch.lastX;
      const dy = y - ch.lastY;
      const dz = z - ch.lastZ;
      if (dx * dx + dy * dy + dz * dz < minStepSq_m2) return false;
    }

    const idx3 = ch.head * 3;
    ch.coords[idx3] = x;
    ch.coords[idx3 + 1] = y;
    ch.coords[idx3 + 2] = z;
    ch.jds[ch.head] = jdTdb;

    ch.head = (ch.head + 1) % maxPts;
    if (ch.count < maxPts) ch.count += 1;
    ch.lastJd = jdTdb;
    ch.lastX = x;
    ch.lastY = y;
    ch.lastZ = z;
    return true;
  }

  /**
   * Read ordered points oldest -> newest cleanly without heap reallocation beyond caller view.
   */
  function getOrderedPointsAU(id, auM = 149597870700) {
    const ch = channels.get(id);
    if (!ch || ch.count === 0) return [];
    const out = new Array(ch.count);
    const start = ch.count < maxPts ? 0 : ch.head;
    for (let i = 0; i < ch.count; i += 1) {
      const slot = (start + i) % maxPts;
      const idx3 = slot * 3;
      out[i] = [ch.coords[idx3] / auM, ch.coords[idx3 + 1] / auM, ch.coords[idx3 + 2] / auM];
    }
    return out;
  }

  function clear(id = null) {
    if (id !== null) {
      channels.delete(id);
      return;
    }
    channels.clear();
  }

  function stats() {
    let totalPoints = 0;
    for (const ch of channels.values()) totalPoints += ch.count;
    return {
      channelCount: channels.size,
      capacityPerBody: maxPts,
      totalPoints,
      allocatedBytes: channels.size * maxPts * 32,
    };
  }

  return Object.freeze({
    capacity: maxPts,
    pushPoint,
    getOrderedPointsAU,
    clear,
    ensureContext,
    getContext,
    stats,
  });
}
