/**
 * RelativMap v9.1.0 — DOM-free Learning Preferences & Onboarding Progress Store.
 * Zero DOM/browser globals; persistence uses injected storageAdapter cleanly.
 */

export const LEARNING_STORAGE_KEY = 'relativmap.learning.v1';

export const LEARNING_DEPTHS = Object.freeze({
  BEGINNER: 'beginner',
  BALANCED: 'balanced',
  ADVANCED: 'advanced',
});

export const LEARNING_DEPTH_META = Object.freeze({
  beginner: Object.freeze({
    id: 'beginner',
    label: 'Beginner',
    summary: 'Plain language, minimal jargon, intuitive everyday analogies, and numbered try-it steps.',
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced',
    summary: 'Clear overview paired with key physical principles, units, and core formulas.',
  }),
  advanced: Object.freeze({
    id: 'advanced',
    label: 'Advanced',
    summary: 'Full equations, variable definitions, model assumptions, numerical methods, and regime limits.',
  }),
});

export function sanitizeLearningState(raw) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const depth = Object.values(LEARNING_DEPTHS).includes(obj.depth) ? obj.depth : LEARNING_DEPTHS.BALANCED;
  const cleanList = (arr) =>
    Array.isArray(arr)
      ? Array.from(new Set(arr.map((x) => String(x || '').trim()).filter(Boolean))).slice(0, 128)
      : [];
  return {
    schemaVersion: '1.0.0',
    depth,
    onboardingCompleted: Boolean(obj.onboardingCompleted),
    onboardingSkipped: Boolean(obj.onboardingSkipped),
    completedExperiments: cleanList(obj.completedExperiments),
    completedTutorials: cleanList(obj.completedTutorials),
    lastVisitedDiscoverCategory: typeof obj.lastVisitedDiscoverCategory === 'string' ? obj.lastVisitedDiscoverCategory : 'Start Here',
  };
}

/**
 * Creates a pure offline learning-state manager persisted via an optional storageAdapter ({ get, set }).
 */
export function createLearningPreferencesManager(storageAdapter = null, storageKey = LEARNING_STORAGE_KEY) {
  let state = sanitizeLearningState(null);
  const listeners = new Set();

  function load() {
    if (!storageAdapter || typeof storageAdapter.get !== 'function') return state;
    try {
      const raw = storageAdapter.get(storageKey);
      if (raw) {
        state = sanitizeLearningState(typeof raw === 'string' ? JSON.parse(raw) : raw);
      }
    } catch {
      state = sanitizeLearningState(null);
    }
    return getState();
  }

  function save() {
    if (!storageAdapter || typeof storageAdapter.set !== 'function') return false;
    try {
      storageAdapter.set(storageKey, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function notify() {
    const snap = getState();
    for (const fn of listeners) {
      try {
        fn(snap);
      } catch {
        // Isolate subscriber failures cleanly
      }
    }
  }

  function getState() {
    return {
      ...state,
      completedExperiments: [...state.completedExperiments],
      completedTutorials: [...state.completedTutorials],
    };
  }

  function setDepth(depth) {
    if (!Object.values(LEARNING_DEPTHS).includes(depth)) return getState();
    if (state.depth === depth) return getState();
    state = { ...state, depth };
    save();
    notify();
    return getState();
  }

  function markOnboarding({ completed = false, skipped = false } = {}) {
    state = {
      ...state,
      onboardingCompleted: completed ? true : state.onboardingCompleted,
      onboardingSkipped: skipped ? true : state.onboardingSkipped,
    };
    save();
    notify();
    return getState();
  }

  function resetOnboarding() {
    state = { ...state, onboardingCompleted: false, onboardingSkipped: false };
    save();
    notify();
    return getState();
  }

  function markExperimentCompleted(expId) {
    const id = String(expId || '').trim();
    if (!id) return getState();
    if (!state.completedExperiments.includes(id)) {
      state = {
        ...state,
        completedExperiments: [...state.completedExperiments, id].slice(-128),
      };
      save();
      notify();
    }
    return getState();
  }

  function markTutorialCompleted(tutId) {
    const id = String(tutId || '').trim();
    if (!id) return getState();
    if (!state.completedTutorials.includes(id)) {
      state = {
        ...state,
        completedTutorials: [...state.completedTutorials, id].slice(-128),
      };
      save();
      notify();
    }
    return getState();
  }

  function setLastDiscoverCategory(cat) {
    state = { ...state, lastVisitedDiscoverCategory: String(cat || 'Start Here') };
    save();
    return getState();
  }

  function importSnapshot(rawObj) {
    state = sanitizeLearningState(rawObj);
    save();
    notify();
    return getState();
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  load();

  return {
    getState,
    load,
    shouldShowWelcome: () => !state.onboardingCompleted && !state.onboardingSkipped,
    setDepth,
    markOnboarding,
    resetOnboarding,
    markExperimentCompleted,
    markTutorialCompleted,
    setLastDiscoverCategory,
    importSnapshot,
    exportSnapshot: () => getState(),
    subscribe,
  };
}
