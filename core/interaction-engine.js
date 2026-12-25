/**
 * RelativMap v8.0 Shared Adaptive Interaction Engine.
 * Strictly pure JS: zero DOM, browser, or Node globals.
 *
 * Implements the reusable core abstractions (Section 3 A-H):
 *  - VIEWPORT_MODES & epistemic L1-L5 tier tags (reusing core/accuracy.js)
 *  - createLayerManager: visual layers, mutual exclusions, prerequisites, opacity & legends
 *  - createParameterScheduler: decoupled immediate visual redraws + debounced heavy compute
 *  - createExperimentController: start/pause/resume/reset/stepForward/stepBackward/replay/speed/save
 *  - createTimelineController: time-dependent simulation playback separated from wall-clock elapsed time
 *  - compareExperimentScenarios & compareMultipleScenarios: normalized multi-scenario diffs
 *  - createExperimentStateManager: versioned compact setups, migrations & comparison slots
 *  - createSandboxChallengeEngine: predict-first scientific discovery lifecycle (zero arcade points)
 */

import { ACCURACY_TIERS, ACCURACY_TIER_META } from './accuracy.js';

export const VIEWPORT_MODES = Object.freeze({
  NORMAL: 'normal',
  COMPACT: 'compact',
  FULLSCREEN: 'fullscreen',
  UNPINNED: 'unpinned',
});

export const EXPERIMENT_FORMAT_VERSION = 1;

const VALID_TIERS = new Set(Object.values(ACCURACY_TIERS));

function normalizeTier(tier) {
  return VALID_TIERS.has(tier) ? tier : ACCURACY_TIERS.EXACT_MODEL;
}

export function getTierBadge(tier) {
  const safeTier = normalizeTier(tier);
  const meta = ACCURACY_TIER_META[safeTier];
  return `L${meta.defaultScientificLevel} ${meta.label}`;
}

function clampOpacity(val, fallback = 1) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(1, Math.max(0, Math.round(val * 100) / 100));
}

/**
 * Removes large pre-computed buffers (>256 entries) or functions when saving configs
 * so saved experiment records stay compact and fast to serialize.
 */
export function sanitizeExperimentParams(rawParams) {
  if (!rawParams || typeof rawParams !== 'object') return {};
  const clean = {};
  for (const [k, v] of Object.entries(rawParams)) {
    if (v === null || v === undefined || typeof v === 'function') continue;
    if (typeof v === 'number') {
      if (Number.isFinite(v)) clean[k] = v;
    } else if (typeof v === 'string' || typeof v === 'boolean') {
      clean[k] = v;
    } else if (Array.isArray(v)) {
      if (v.length <= 256) clean[k] = v.map((item) => (typeof item === 'object' ? sanitizeExperimentParams(item) : item));
    } else if (ArrayBuffer.isView(v)) {
      continue;
    } else if (typeof v === 'object') {
      const keys = Object.keys(v);
      if (keys.length <= 64) clean[k] = sanitizeExperimentParams(v);
    }
  }
  return clean;
}

/**
 * Manages scientific visualization layers, mutual exclusions, prerequisites,
 * opacity controls (0..1), compatibility warnings, and L1-L5 legends.
 */
export function createLayerManager(layerDefs = [], initialActiveIds = null) {
  const byId = new Map();
  const order = [];
  const active = new Set();
  const opacities = new Map();
  const listeners = new Set();

  for (const raw of layerDefs) {
    if (!raw || !raw.id) continue;
    const defaultOpacity = clampOpacity(raw.defaultOpacity, 1);
    const layer = Object.freeze({
      id: String(raw.id),
      label: String(raw.label ?? raw.id),
      description: String(raw.description ?? ''),
      dataSource: String(raw.dataSource ?? 'Model output'),
      tier: normalizeTier(raw.tier),
      badge: getTierBadge(raw.tier),
      exclusiveGroup: raw.exclusiveGroup ? String(raw.exclusiveGroup) : null,
      conflictsWith: Object.freeze(Array.isArray(raw.conflictsWith) ? raw.conflictsWith.map(String) : []),
      requires: Object.freeze(Array.isArray(raw.requires) ? raw.requires.map(String) : []),
      defaultActive: Boolean(raw.defaultActive),
      opacityAdjustable: Boolean(raw.opacityAdjustable),
      defaultOpacity,
    });
    byId.set(layer.id, layer);
    order.push(layer.id);
    opacities.set(layer.id, clampOpacity(raw.opacity, defaultOpacity));
  }

  function resolveInitial() {
    active.clear();
    if (Array.isArray(initialActiveIds)) {
      for (const id of initialActiveIds) {
        if (byId.has(id)) applyActivation(id, true, false);
      }
    } else {
      for (const id of order) {
        if (byId.get(id).defaultActive) applyActivation(id, true, false);
      }
    }
  }

  function checkCompatibility(candidateId) {
    const target = byId.get(candidateId);
    if (!target) {
      return { compatible: false, conflicts: [], missingRequirements: [], warnings: [`Unknown layer: ${candidateId}`] };
    }
    const conflicts = [];
    for (const activeId of active) {
      if (activeId === candidateId) continue;
      const other = byId.get(activeId);
      if (
        (target.exclusiveGroup && other.exclusiveGroup === target.exclusiveGroup) ||
        target.conflictsWith.includes(activeId) ||
        other.conflictsWith.includes(candidateId)
      ) {
        conflicts.push(activeId);
      }
    }
    const missingRequirements = target.requires.filter((req) => byId.has(req) && !active.has(req));
    const warnings = [];
    if (conflicts.length) {
      const names = conflicts.map((cid) => byId.get(cid)?.label ?? cid).join(', ');
      warnings.push(`Enabling "${target.label}" disables incompatible layer(s): ${names}.`);
    }
    if (missingRequirements.length) {
      const reqNames = missingRequirements.map((rid) => byId.get(rid)?.label ?? rid).join(', ');
      warnings.push(`Automatically enables required layer(s): ${reqNames}.`);
    }
    return {
      compatible: conflicts.length === 0,
      conflicts,
      missingRequirements,
      warnings,
    };
  }

  function applyActivation(id, enabled, shouldEmit = true) {
    const layer = byId.get(id);
    if (!layer) return { changed: false, deactivated: [], activatedRequires: [], warnings: [] };

    const deactivated = [];
    const activatedRequires = [];
    const warnings = [];

    if (enabled) {
      const compat = checkCompatibility(id);
      warnings.push(...compat.warnings);
      for (const reqId of compat.missingRequirements) {
        if (!active.has(reqId)) {
          const reqRes = applyActivation(reqId, true, false);
          activatedRequires.push(reqId, ...reqRes.activatedRequires);
        }
      }
      for (const confId of compat.conflicts) {
        if (active.delete(confId)) deactivated.push(confId);
      }
      const added = !active.has(id);
      active.add(id);
      const changed = added || deactivated.length > 0 || activatedRequires.length > 0;
      if (changed && shouldEmit) emit();
      return { changed, deactivated, activatedRequires, warnings };
    }

    if (!active.delete(id)) {
      return { changed: false, deactivated: [], activatedRequires: [], warnings: [] };
    }
    deactivated.push(id);

    // Disable dependents whose requirement is no longer active
    let cascade = true;
    while (cascade) {
      cascade = false;
      for (const otherId of Array.from(active)) {
        const other = byId.get(otherId);
        if (other && other.requires.some((req) => !active.has(req))) {
          active.delete(otherId);
          deactivated.push(otherId);
          warnings.push(`Disabled "${other.label}" because required layer "${layer.label}" was turned off.`);
          cascade = true;
        }
      }
    }

    if (shouldEmit) emit();
    return { changed: true, deactivated, activatedRequires, warnings };
  }

  function list() {
    return order.map((id) => {
      const l = byId.get(id);
      return { ...l, active: active.has(id), opacity: opacities.get(id) ?? 1 };
    });
  }

  function get(id) {
    const l = byId.get(id);
    if (!l) return null;
    return { ...l, active: active.has(id), opacity: opacities.get(id) ?? 1 };
  }

  function isActive(id) {
    return active.has(id);
  }

  function getActiveIds() {
    return order.filter((id) => active.has(id));
  }

  function setActive(id, enabled) {
    return applyActivation(id, Boolean(enabled), true);
  }

  function toggle(id) {
    return applyActivation(id, !active.has(id), true);
  }

  function getOpacity(id) {
    return opacities.get(id) ?? 1;
  }

  function setOpacity(id, alpha) {
    const layer = byId.get(id);
    if (!layer || !layer.opacityAdjustable) return false;
    const next = clampOpacity(alpha, layer.defaultOpacity);
    if (opacities.get(id) === next) return false;
    opacities.set(id, next);
    emit();
    return true;
  }

  function getLegend() {
    return list().map((item) => ({
      id: item.id,
      label: item.label,
      tier: item.tier,
      badge: item.badge,
      dataSource: item.dataSource,
      description: item.description,
      active: item.active,
      opacityAdjustable: item.opacityAdjustable,
      opacity: item.opacity,
    }));
  }

  function serialize() {
    const opacityById = {};
    for (const id of order) {
      const layer = byId.get(id);
      if (layer.opacityAdjustable) opacityById[id] = opacities.get(id) ?? 1;
    }
    return {
      activeIds: getActiveIds(),
      opacityById,
    };
  }

  function restore(snapshot) {
    active.clear();
    const ids = Array.isArray(snapshot) ? snapshot : Array.isArray(snapshot?.activeIds) ? snapshot.activeIds : null;
    if (ids) {
      for (const id of ids) {
        if (byId.has(id)) applyActivation(id, true, false);
      }
    } else {
      resolveInitial();
    }
    if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && snapshot.opacityById) {
      for (const [id, alpha] of Object.entries(snapshot.opacityById)) {
        if (byId.has(id) && byId.get(id).opacityAdjustable) {
          opacities.set(id, clampOpacity(alpha, byId.get(id).defaultOpacity));
        }
      }
    }
    emit();
    return serialize();
  }

  function emit() {
    const snapshot = serialize();
    for (const fn of listeners) {
      fn(snapshot, list());
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  resolveInitial();

  return {
    list,
    get,
    isActive,
    getActiveIds,
    setActive,
    toggle,
    getOpacity,
    setOpacity,
    checkCompatibility,
    getLegend,
    serialize,
    restore,
    subscribe,
  };
}

/**
 * Decouples immediate lightweight visual updates (e.g., canvas cursor/preview redraws)
 * from debounced heavy physics recalculations so slider scrubbing stays responsive.
 */
export function createParameterScheduler(options = {}) {
  const {
    onVisualUpdate = null,
    onCompute = null,
    debounceMs = 60,
    scheduleTimeout = (fn, ms) => setTimeout(fn, ms),
    cancelTimeout = (id) => clearTimeout(id),
    scheduleFrame = (typeof requestAnimationFrame === 'function' ? (fn) => requestAnimationFrame(fn) : null),
    cancelFrame = (typeof cancelAnimationFrame === 'function' ? (id) => cancelAnimationFrame(id) : null),
  } = options;

  let latestParams = null;
  let timerId = null;
  let frameId = null;
  let visualCount = 0;
  let computeCount = 0;
  let destroyed = false;

  function runVisual(params) {
    if (destroyed || typeof onVisualUpdate !== 'function') return;
    visualCount += 1;
    onVisualUpdate(params);
  }

  function runCompute(params) {
    if (destroyed || typeof onCompute !== 'function') return;
    computeCount += 1;
    onCompute(params);
  }

  function cancelPendingCompute() {
    if (timerId !== null) {
      cancelTimeout(timerId);
      timerId = null;
    }
  }

  function cancelPendingVisual() {
    if (frameId !== null && typeof cancelFrame === 'function') {
      cancelFrame(frameId);
      frameId = null;
    }
  }

  function schedule(params, opts = {}) {
    if (destroyed) return;
    latestParams = params;
    const immediate = Boolean(opts.immediate);

    if (typeof onVisualUpdate === 'function') {
      if (immediate || typeof scheduleFrame !== 'function' || debounceMs <= 0) {
        cancelPendingVisual();
        runVisual(latestParams);
      } else if (frameId === null) {
        frameId = scheduleFrame(() => {
          frameId = null;
          runVisual(latestParams);
        });
      }
    }

    if (typeof onCompute === 'function') {
      cancelPendingCompute();
      if (immediate || debounceMs <= 0) {
        runCompute(latestParams);
      } else {
        timerId = scheduleTimeout(() => {
          timerId = null;
          runCompute(latestParams);
        }, debounceMs);
      }
    }
  }

  function flush() {
    if (destroyed || latestParams === null) return;
    if (frameId !== null) {
      cancelPendingVisual();
      runVisual(latestParams);
    }
    if (timerId !== null) {
      cancelPendingCompute();
      runCompute(latestParams);
    }
  }

  function cancel() {
    cancelPendingVisual();
    cancelPendingCompute();
  }

  function destroy() {
    cancel();
    destroyed = true;
    latestParams = null;
  }

  function getStats() {
    return {
      visualCount,
      computeCount,
      pending: timerId !== null || frameId !== null,
      destroyed,
    };
  }

  return {
    schedule,
    flush,
    cancel,
    destroy,
    getStats,
  };
}

/**
 * Stateful Experiment Controller (Section 3.D).
 * Separates simulation time (`simTime`) from real wall-clock playback (`realElapsedMs`).
 */
export function createExperimentController(options = {}) {
  const {
    initialTime = 0,
    minTime = 0,
    maxTime = null,
    stepSize = 1,
    initialSpeed = 1,
    minSpeed = 0.1,
    maxSpeed = 100,
    canStepBackward = true,
    onSave = null,
  } = options;

  const listeners = new Set();
  let status = 'idle'; // 'idle' | 'running' | 'paused' | 'completed'
  let simTime = Number.isFinite(initialTime) ? initialTime : 0;
  let realElapsedMs = 0;
  let speed = clampSpeed(initialSpeed);

  function clampSpeed(rate) {
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return 1;
    return Math.min(maxSpeed, Math.max(minSpeed, rate));
  }

  function clampTime(t) {
    if (!Number.isFinite(t)) return minTime;
    let out = Math.max(minTime, t);
    if (typeof maxTime === 'number' && Number.isFinite(maxTime)) {
      out = Math.min(maxTime, out);
    }
    return out;
  }

  function getState() {
    return {
      status,
      simTime,
      realElapsedMs,
      speed,
      stepSize,
      minTime,
      maxTime,
      canStepBackward,
    };
  }

  function emit() {
    const snap = getState();
    for (const fn of listeners) fn(snap);
  }

  function start() {
    if (status === 'completed') simTime = clampTime(initialTime);
    status = 'running';
    emit();
    return getState();
  }

  function pause() {
    if (status === 'running') {
      status = 'paused';
      emit();
    }
    return getState();
  }

  function resume() {
    if (status === 'paused' || status === 'idle') {
      status = 'running';
      emit();
    }
    return getState();
  }

  function reset() {
    status = 'idle';
    simTime = clampTime(initialTime);
    realElapsedMs = 0;
    emit();
    return getState();
  }

  function stepForward(steps = 1) {
    const n = Number.isFinite(steps) && steps > 0 ? steps : 1;
    status = 'paused';
    simTime = clampTime(simTime + n * stepSize);
    if (typeof maxTime === 'number' && Number.isFinite(maxTime) && simTime >= maxTime) {
      status = 'completed';
    }
    emit();
    return getState();
  }

  function stepBackward(steps = 1) {
    if (!canStepBackward) return getState();
    const n = Number.isFinite(steps) && steps > 0 ? steps : 1;
    status = 'paused';
    simTime = clampTime(simTime - n * stepSize);
    emit();
    return getState();
  }

  function replay() {
    simTime = clampTime(initialTime);
    realElapsedMs = 0;
    status = 'running';
    emit();
    return getState();
  }

  function setSpeed(nextRate) {
    const clamped = clampSpeed(nextRate);
    if (clamped !== speed) {
      speed = clamped;
      emit();
    }
    return getState();
  }

  function advanceRealTime(dtMs) {
    if (status !== 'running' || typeof dtMs !== 'number' || !Number.isFinite(dtMs) || dtMs <= 0) {
      return getState();
    }
    realElapsedMs += dtMs;
    const nextTime = clampTime(simTime + (dtMs / 1000) * speed * stepSize);
    simTime = nextTime;
    if (typeof maxTime === 'number' && Number.isFinite(maxTime) && simTime >= maxTime) {
      status = 'completed';
    }
    emit();
    return getState();
  }

  function saveScenario(meta = {}) {
    const snapshot = {
      formatVersion: EXPERIMENT_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      controller: getState(),
      meta: sanitizeExperimentParams(meta),
    };
    if (typeof onSave === 'function') onSave(snapshot);
    return snapshot;
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    start,
    pause,
    resume,
    reset,
    stepForward,
    stepBackward,
    replay,
    setSpeed,
    advanceRealTime,
    saveScenario,
    getState,
    subscribe,
  };
}

/**
 * Stateful timeline scrubber controller (Section 3.G).
 */
export function createTimelineController(options = {}) {
  const {
    min = 0,
    max = 1,
    step = 0.01,
    initial = min,
    loop = true,
    unit = '',
    formatLabel = null,
  } = options;

  const span = Math.max(1e-9, max - min);
  const listeners = new Set();
  let value = Math.min(max, Math.max(min, Number.isFinite(initial) ? initial : min));
  let playing = false;
  let realElapsedMs = 0;

  function clamp(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return min;
    return Math.min(max, Math.max(min, v));
  }

  function format(v) {
    if (typeof formatLabel === 'function') return String(formatLabel(v));
    const txt = step >= 1 ? String(Math.round(v)) : v.toFixed(2);
    return unit ? `${txt} ${unit}` : txt;
  }

  function getState() {
    return {
      min,
      max,
      step,
      value,
      simTime: value,
      realElapsedMs,
      progress: (value - min) / span,
      playing,
      loop,
      unit,
      label: format(value),
    };
  }

  function emit() {
    const snap = getState();
    for (const fn of listeners) fn(snap);
  }

  function seek(next) {
    const clamped = clamp(next);
    if (clamped !== value) {
      value = clamped;
      emit();
    }
    return getState();
  }

  function play() {
    if (!playing) {
      playing = true;
      emit();
    }
    return getState();
  }

  function pause() {
    if (playing) {
      playing = false;
      emit();
    }
    return getState();
  }

  function togglePlay() {
    return playing ? pause() : play();
  }

  function stepForward(count = 1) {
    playing = false;
    let next = value + count * step;
    if (next > max) next = loop ? min + ((next - max) % span) : max;
    value = clamp(next);
    emit();
    return getState();
  }

  function stepBackward(count = 1) {
    playing = false;
    let next = value - count * step;
    if (next < min) next = loop ? max - ((min - next) % span) : min;
    value = clamp(next);
    emit();
    return getState();
  }

  function reset() {
    playing = false;
    realElapsedMs = 0;
    value = clamp(initial);
    emit();
    return getState();
  }

  function tick(dtSec = 0.016, speed = 1) {
    if (!playing || typeof dtSec !== 'number' || !Number.isFinite(dtSec) || dtSec <= 0) {
      return getState();
    }
    realElapsedMs += dtSec * 1000;
    let next = value + dtSec * speed * step;
    if (next >= max) {
      if (loop) {
        next = min + ((next - min) % span);
      } else {
        next = max;
        playing = false;
      }
    }
    value = clamp(next);
    emit();
    return getState();
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    play,
    pause,
    togglePlay,
    seek,
    stepForward,
    stepBackward,
    reset,
    tick,
    getState,
    subscribe,
  };
}

function normalizeMetricEntry(raw) {
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return {
      value: typeof raw.value === 'number' && Number.isFinite(raw.value) ? raw.value : null,
      unit: String(raw.unit ?? ''),
      label: raw.label ? String(raw.label) : null,
    };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { value: raw, unit: '', label: null };
  }
  return { value: null, unit: '', label: null };
}

/**
 * Pure numeric Comparison Engine (Section 3.F) for two scenarios.
 */
export function compareExperimentScenarios(scenarioA = {}, scenarioB = {}) {
  const metricsA = scenarioA?.metrics ?? {};
  const metricsB = scenarioB?.metrics ?? {};
  const paramsA = scenarioA?.params ?? {};
  const paramsB = scenarioB?.params ?? {};

  const metricKeys = Array.from(new Set([...Object.keys(metricsA), ...Object.keys(metricsB)]));
  const metrics = metricKeys.map((key) => {
    const aObj = normalizeMetricEntry(metricsA[key]);
    const bObj = normalizeMetricEntry(metricsB[key]);
    const a = aObj.value;
    const b = bObj.value;
    const delta = a !== null && b !== null ? b - a : null;
    const absDelta = delta !== null ? Math.abs(delta) : null;
    const ratio = a !== null && b !== null && Math.abs(a) > 1e-300 ? b / a : null;
    const percentShift = a !== null && b !== null && Math.abs(a) > 1e-15 ? ((b - a) / Math.abs(a)) * 100 : null;
    return {
      key,
      label: bObj.label ?? aObj.label ?? key,
      unit: bObj.unit || aObj.unit || '',
      a,
      b,
      delta,
      absDelta,
      ratio,
      percentShift,
    };
  });

  const paramKeys = Array.from(new Set([...Object.keys(paramsA), ...Object.keys(paramsB)]));
  const paramDiffs = paramKeys.map((key) => {
    const va = paramsA[key];
    const vb = paramsB[key];
    const changed = va !== vb;
    const numericDelta =
      typeof va === 'number' && Number.isFinite(va) && typeof vb === 'number' && Number.isFinite(vb) ? vb - va : null;
    return { key, a: va, b: vb, changed, numericDelta };
  });

  return {
    labelA: String(scenarioA?.label ?? 'Scenario A'),
    labelB: String(scenarioB?.label ?? 'Scenario B'),
    metrics,
    paramDiffs,
    series: [
      ...(Array.isArray(scenarioA?.series) ? [{ label: String(scenarioA?.label ?? 'A'), points: scenarioA.series }] : []),
      ...(Array.isArray(scenarioB?.series) ? [{ label: String(scenarioB?.label ?? 'B'), points: scenarioB.series }] : []),
    ],
  };
}

/**
 * Compares 2 or more scenarios relative to scenario[0] as reference baseline.
 */
export function compareMultipleScenarios(scenarios = []) {
  const list = Array.isArray(scenarios) ? scenarios.filter(Boolean) : [];
  if (list.length === 0) return { labels: [], rows: [], baselineLabel: null };
  const base = list[0];
  const labels = list.map((s, i) => String(s.label ?? `Scenario ${i + 1}`));
  const metricKeys = Array.from(new Set(list.flatMap((s) => Object.keys(s.metrics ?? {}))));
  const rows = metricKeys.map((key) => {
    const baseNorm = normalizeMetricEntry(base.metrics?.[key]);
    const values = list.map((s, idx) => {
      const cur = normalizeMetricEntry(s.metrics?.[key]);
      const deltaFromBase = cur.value !== null && baseNorm.value !== null ? cur.value - baseNorm.value : null;
      return {
        label: labels[idx],
        value: cur.value,
        unit: cur.unit || baseNorm.unit,
        deltaFromBase,
      };
    });
    return {
      key,
      label: baseNorm.label ?? key,
      unit: baseNorm.unit,
      values,
    };
  });
  return {
    baselineLabel: labels[0],
    labels,
    rows,
  };
}

/**
 * Versioned Experiment State Manager (Section 3.H) with backward-compatible loading,
 * presets, saved experiments, and comparison slots (A vs B).
 */
export function createExperimentStateManager(options = {}) {
  const {
    workspace = 'default',
    presets = [],
    migrations = {},
    storageAdapter = null,
    storageKey = null,
    maxHistory = 20,
  } = options;
  const listeners = new Set();

  const presetList = presets.map((p, i) =>
    Object.freeze({
      id: String(p.id ?? `preset-${i + 1}`),
      label: String(p.label ?? `Preset ${i + 1}`),
      description: String(p.description ?? ''),
      tier: normalizeTier(p.tier),
      params: Object.freeze(sanitizeExperimentParams(p.params ?? {})),
    }),
  );

  let savedList = [];
  let historyList = [];
  let slotA = null;
  let slotB = null;
  let activePresetId = null;
  const historyCap = Math.max(1, Math.min(50, Math.round(Number(maxHistory) || 20)));

  function loadConfig(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const version = Number.isInteger(raw.formatVersion) ? raw.formatVersion : 0;
    let payload = raw;
    if (version < EXPERIMENT_FORMAT_VERSION) {
      if (typeof migrations[version] === 'function') {
        payload = migrations[version](raw);
      } else {
        payload = {
          formatVersion: EXPERIMENT_FORMAT_VERSION,
          workspace: String(raw.workspace ?? workspace),
          label: String(raw.label ?? raw.name ?? 'Migrated Setup'),
          params: raw.params ?? raw.state ?? {},
        };
      }
    }
    return {
      formatVersion: EXPERIMENT_FORMAT_VERSION,
      id: String(payload.id ?? `cfg-${Date.now()}`),
      workspace: String(payload.workspace ?? workspace),
      label: String(payload.label ?? 'Setup'),
      params: sanitizeExperimentParams(payload.params),
      summary: payload.summary ? String(payload.summary) : '',
      savedAt: payload.savedAt ?? new Date().toISOString(),
    };
  }

  function listPresets() {
    return presetList.slice();
  }

  function getPreset(id) {
    return presetList.find((p) => p.id === id) ?? null;
  }

  function pushHistory(action, label, params = {}, summary = '') {
    const entry = {
      id: `hist-${Date.now().toString(36)}-${historyList.length + 1}`,
      action: String(action || 'run').slice(0, 16),
      workspace,
      label: String(label || 'Experiment').slice(0, 80),
      params: sanitizeExperimentParams(params),
      summary: String(summary || '').slice(0, 140),
      recordedAt: new Date().toISOString(),
    };
    historyList = [entry, ...historyList].slice(0, historyCap);
    return entry;
  }

  function applyPreset(id) {
    const p = getPreset(id);
    if (!p) return null;
    activePresetId = p.id;
    pushHistory('preset', p.label, p.params, p.description);
    emit();
    return { ...p, params: { ...p.params } };
  }

  function saveUserExperiment(label, params, meta = {}) {
    const cleanLabel = String(label || 'Saved Setup').trim().slice(0, 80) || 'Saved Setup';
    const id = meta.id ? String(meta.id) : `exp-${Date.now()}-${savedList.length + 1}`;
    const cleanParams = sanitizeExperimentParams(params);
    const cleanSummary = String(meta.summary ?? '').slice(0, 140);
    const record = {
      formatVersion: EXPERIMENT_FORMAT_VERSION,
      id,
      workspace,
      label: cleanLabel,
      params: cleanParams,
      summary: cleanSummary,
      savedAt: meta.savedAt ?? new Date().toISOString(),
    };
    const idx = savedList.findIndex((item) => item.id === id);
    if (idx >= 0) savedList[idx] = record;
    else savedList.unshift(record);
    pushHistory('save', cleanLabel, cleanParams, cleanSummary);
    emit();
    return record;
  }

  function listSaved() {
    return savedList.map((s) => ({ ...s, params: { ...s.params } }));
  }

  function removeSaved(id) {
    const prevLen = savedList.length;
    savedList = savedList.filter((s) => s.id !== id);
    if (savedList.length !== prevLen) emit();
    return savedList.length !== prevLen;
  }

  function listHistory() {
    return historyList.map((h) => ({ ...h, params: { ...h.params } }));
  }

  function recordHistory(action, label, params = {}, summary = '') {
    const entry = pushHistory(action, label, params, summary);
    emit();
    return entry;
  }

  function clearHistory() {
    if (historyList.length === 0) return;
    historyList = [];
    emit();
  }

  function captureComparison(slot, label, data = {}) {
    const cleanSlot = slot === 'B' ? 'B' : 'A';
    const cleanParams = sanitizeExperimentParams(data.params);
    const record = {
      slot: cleanSlot,
      label: String(label || `Scenario ${cleanSlot}`),
      params: cleanParams,
      metrics: data.metrics && typeof data.metrics === 'object' ? { ...data.metrics } : {},
      series: Array.isArray(data.series) ? data.series.slice(0, 128) : undefined,
      capturedAt: new Date().toISOString(),
    };
    if (cleanSlot === 'A') slotA = record;
    else slotB = record;
    pushHistory('compare', `Compare ${cleanSlot}: ${record.label}`, cleanParams, data.summary || '');
    emit();
    return record;
  }

  function clearComparison() {
    slotA = null;
    slotB = null;
    emit();
  }

  function getComparison() {
    return {
      slotA,
      slotB,
      diff: slotA && slotB ? compareExperimentScenarios(slotA, slotB) : null,
    };
  }

  function serializeState() {
    return {
      formatVersion: EXPERIMENT_FORMAT_VERSION,
      workspace,
      activePresetId,
      saved: listSaved(),
      history: listHistory(),
      slotA,
      slotB,
    };
  }

  function restoreState(raw) {
    if (!raw || typeof raw !== 'object') return serializeState();
    activePresetId = raw.activePresetId ? String(raw.activePresetId) : null;
    savedList = Array.isArray(raw.saved) ? raw.saved.map((item) => loadConfig(item)).filter(Boolean) : [];
    historyList = Array.isArray(raw.history)
      ? raw.history
          .filter((h) => h && typeof h === 'object' && typeof h.label === 'string')
          .slice(0, historyCap)
          .map((h, i) => ({
            id: String(h.id ?? `hist-${i + 1}`),
            action: String(h.action ?? 'run').slice(0, 16),
            workspace: String(h.workspace ?? workspace),
            label: String(h.label).slice(0, 80),
            params: sanitizeExperimentParams(h.params ?? {}),
            summary: String(h.summary ?? '').slice(0, 140),
            recordedAt: h.recordedAt ?? new Date().toISOString(),
          }))
      : [];
    slotA = raw.slotA ?? null;
    slotB = raw.slotB ?? null;
    emit();
    return serializeState();
  }

  function persistToStorage(snap) {
    if (!storageAdapter || !storageKey || typeof storageAdapter.set !== 'function') return;
    try {
      storageAdapter.set(storageKey, JSON.stringify(snap));
    } catch {
      // Ignore quota / read-only storage errors
    }
  }

  function emit() {
    const snap = serializeState();
    persistToStorage(snap);
    for (const fn of listeners) fn(snap);
  }

  if (storageAdapter && storageKey && typeof storageAdapter.get === 'function') {
    try {
      const raw = storageAdapter.get(storageKey);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object') {
          activePresetId = parsed.activePresetId ? String(parsed.activePresetId) : null;
          savedList = Array.isArray(parsed.saved) ? parsed.saved.map((item) => loadConfig(item)).filter(Boolean) : [];
          if (Array.isArray(parsed.history)) {
            historyList = parsed.history
              .filter((h) => h && typeof h === 'object' && typeof h.label === 'string')
              .slice(0, historyCap)
              .map((h, i) => ({
                id: String(h.id ?? `hist-${i + 1}`),
                action: String(h.action ?? 'run').slice(0, 16),
                workspace: String(h.workspace ?? workspace),
                label: String(h.label).slice(0, 80),
                params: sanitizeExperimentParams(h.params ?? {}),
                summary: String(h.summary ?? '').slice(0, 140),
                recordedAt: h.recordedAt ?? new Date().toISOString(),
              }));
          }
          slotA = parsed.slotA ?? null;
          slotB = parsed.slotB ?? null;
        }
      }
    } catch {
      // Ignore corrupt stored state cleanly
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    workspace,
    listPresets,
    getPreset,
    applyPreset,
    saveUserExperiment,
    listSaved,
    removeSaved,
    listHistory,
    recordHistory,
    clearHistory,
    captureComparison,
    clearComparison,
    getComparison,
    loadConfig,
    serializeState,
    restoreState,
    subscribe,
  };
}

/**
 * Predict-first Sandbox Challenge lifecycle engine (Section 6).
 * Focuses purely on hypothesis -> manipulation -> live verification -> explanation
 * without arcade points, streaks, or progression locks.
 */
export function createSandboxChallengeEngine(challenges = []) {
  const listData = challenges.map((c, i) =>
    Object.freeze({
      id: String(c.id ?? `challenge-${i + 1}`),
      title: String(c.title ?? `Challenge ${i + 1}`),
      workspace: String(c.workspace ?? 'atlas'),
      prompt: String(c.prompt ?? ''),
      hypotheses: Object.freeze(Array.isArray(c.hypotheses) ? c.hypotheses.map((h) => ({ ...h })) : []),
      tier: normalizeTier(c.tier),
      badge: getTierBadge(c.tier),
      evaluator: typeof c.evaluate === 'function' ? c.evaluate : null,
    }),
  );

  const listeners = new Set();
  let selectedId = listData[0]?.id ?? null;
  let predictionId = null;
  let evaluation = null;

  function list() {
    return listData.map(({ evaluator, ...pub }) => pub);
  }

  function getSelected() {
    const found = listData.find((c) => c.id === selectedId);
    if (!found) return null;
    const { evaluator, ...pub } = found;
    return pub;
  }

  function select(id) {
    if (!listData.some((c) => c.id === id)) return getSelected();
    selectedId = id;
    predictionId = null;
    evaluation = null;
    emit();
    return getSelected();
  }

  function submitPrediction(hypId) {
    const cur = getSelected();
    if (!cur) return null;
    predictionId = hypId === null || hypId === undefined ? null : String(hypId);
    evaluation = null;
    emit();
    return predictionId;
  }

  function evaluate(actualResult = {}) {
    const raw = listData.find((c) => c.id === selectedId);
    if (!raw) return null;
    if (raw.evaluator) {
      const res = raw.evaluator(predictionId, actualResult);
      evaluation = {
        challengeId: raw.id,
        predictionId,
        matched: Boolean(res?.matched),
        summary: String(res?.summary ?? ''),
        explanation: String(res?.explanation ?? ''),
        equation: res?.equation ? String(res.equation) : '',
        tier: normalizeTier(res?.tier ?? raw.tier),
        badge: getTierBadge(res?.tier ?? raw.tier),
        actual: res?.actual ?? actualResult,
      };
    } else {
      evaluation = {
        challengeId: raw.id,
        predictionId,
        matched: false,
        summary: 'Observation recorded.',
        explanation: 'Compare your prediction against the live scientific model readout.',
        tier: raw.tier,
        badge: raw.badge,
        actual: actualResult,
      };
    }
    emit();
    return evaluation;
  }

  function reset() {
    predictionId = null;
    evaluation = null;
    emit();
  }

  function getState() {
    return {
      selectedId,
      predictionId,
      evaluation,
    };
  }

  function emit() {
    const snap = getState();
    for (const fn of listeners) fn(snap);
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    list,
    getSelected,
    select,
    submitPrediction,
    evaluate,
    reset,
    getState,
    subscribe,
  };
}
