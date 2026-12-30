/**
 * RelativMap Offline PWA & Capacitor WebView Bootstrapper.
 * Loads plain JSON offline assets via fetch() and injects them into core/engine.js.
 * Zero CDN dependencies, zero geolocation calls, zero AI integration.
 */

import { createRelativEngine } from '../core/engine.js';
import { createInspectorController, createToastController } from './badges.js';
import { mountAtlasView } from './atlas-view.js';
import { mountVelocityView } from './velocity-view.js';
import { mountGravityView } from './gravity-view.js';
import { mountTransitView } from './transit-view.js';
import { createRunsStore } from './storage-idb.js';
import { mountCosmosView } from './cosmos-view.js';
import { mountObservatoryView } from './observatory-view.js';
import { mountTimeflowView } from './timeflow-view.js';
import { mountVerifyView } from './verify-view.js';
import { mountManualView } from './manual-view.js';
import { createExportDialogController } from './export-helper.js';
import { createLearningPreferencesManager } from '../core/learning/learning-preferences.js';
import { MANUAL_CHAPTERS } from './manual-content.js';
import { mountTutorialEngine } from './tutorial-engine.js';
import { mountHelpUI } from './help-ui.js';
import { mountDiscoverAndWelcome } from './discover-view.js';
import {
  resolveLiveWorkspaceContext,
  buildWorkspaceExplanation,
  wireAllWorkspaceContextualTriggers,
  captureWorkspaceSnapshot,
  applyWorkspaceLearningPayload,
  restoreWorkspaceSnapshot,
} from './workspace-learning-wiring.js';

function createSafeLocalStorageAdapter() {
  try {
    const probe = '__relativmap_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return {
      get: (k) => window.localStorage.getItem(k),
      set: (k, v) => window.localStorage.setItem(k, v),
    };
  } catch {
    return null;
  }
}

async function fetchJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
  return res.json();
}

async function registerServiceWorker(offlineDot) {
  const updateNetStatus = () => {
    const online = navigator.onLine;
    offlineDot.classList.toggle('offline', !online);
    offlineDot.title = online ? 'Online (cached offline-ready)' : 'Offline mode active';
  };
  window.addEventListener('online', updateNetStatus);
  window.addEventListener('offline', updateNetStatus);
  updateNetStatus();

  const cap = window.Capacitor;
  const isCapacitorNative = Boolean(
    cap && (typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : cap.isNative === true),
  );
  if (
    !isCapacitorNative &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ) {
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch {
      // Non-fatal in private browsing or restricted WebViews
    }
  }
}

async function boot() {
  const loadingScreen = document.getElementById('loading-screen');
  const contextPill = document.getElementById('context-pill');
  const offlineDot = document.getElementById('offline-dot');
  const toast = createToastController(document.getElementById('toast'));

  try {
    const [constantsData, gazetteerData, benchmarksData, cosmicBodiesData, cosmologyPresetsData, observatoryCatalogData, timeflowCatalogData, timeflowProfilesData, assetsManifestData, countriesTopo] = await Promise.all([
      fetchJson('./data/constants.json'),
      fetchJson('./data/gazetteer.json'),
      fetchJson('./data/benchmarks.json'),
      fetchJson('./data/cosmic-bodies.json'),
      fetchJson('./data/cosmology-presets.json'),
      fetchJson('./data/observatory-catalog.json'),
      fetchJson('./data/timeflow-catalog.json'),
      fetchJson('./data/timeflow-profiles.json'),
      fetchJson('./data/assets-manifest.json'),
      fetchJson('./data/countries-110m.json'),
    ]);

    const storageAdapter = createSafeLocalStorageAdapter();
    const learningPrefs = createLearningPreferencesManager(storageAdapter);
    const engine = createRelativEngine(
      { constantsData, gazetteerData, benchmarksData, cosmicBodiesData, cosmologyPresetsData, observatoryCatalogData, timeflowCatalogData, timeflowProfilesData, assetsManifestData },
      { storageAdapter },
    );

    const inspector = createInspectorController(
      document.getElementById('inspector-dialog'),
      document.getElementById('inspector-title'),
      document.getElementById('inspector-body'),
      document.getElementById('inspector-close'),
      engine.accuracy,
    );

    const views = {};
    const notifyGazetteerChange = () => {
      views.atlas?.onGazetteerChange?.();
      views.velocity?.onGazetteerChange?.();
      views.gravity?.onGazetteerChange?.();
      views.transit?.onGazetteerChange?.();
      updateContextPill(engine.bus.getSnapshot());
    };

    let helpUI = null;
    let tutorialController = null;
    let discoverView = null;

    const manual = mountManualView({
      triggerBtn: document.getElementById('manual-open-btn'),
      dialogEl: document.getElementById('manual-dialog'),
      engine,
      onNavigateWorkspace(name) {
        engine.bus.publish({ activeWorkspace: name });
      },
      onOpenHelp(helpId) {
        helpUI?.openHelp(helpId);
      },
      onOpenTutorial(tutId) {
        tutorialController?.openTutorial(tutId);
      },
      onStartExperiment(expId) {
        discoverView?.startExperimentById(expId);
      },
    });

    const exportDialog = createExportDialogController(document.getElementById('export-dialog'), { toast });

    const runsStore = await createRunsStore();
    views.atlas = mountAtlasView(document.getElementById('panel-atlas'), {
      engine,
      countriesTopo,
      inspector,
      toast,
      onGazetteerChange: notifyGazetteerChange,
      exportDialog,
    });
    views.velocity = mountVelocityView(document.getElementById('panel-velocity'), { engine, inspector, toast, exportDialog });
    views.gravity = mountGravityView(document.getElementById('panel-gravity'), { engine, inspector, toast, exportDialog });
    views.transit = mountTransitView(document.getElementById('panel-transit'), { engine, inspector, toast, runsStore, exportDialog });
    views.cosmos = mountCosmosView(document.getElementById('panel-cosmos'), { engine, inspector, toast, exportDialog });
    views.observatory = mountObservatoryView(document.getElementById('panel-obs'), { engine, inspector, toast, runsStore, exportDialog });
    views.timeflow = mountTimeflowView(document.getElementById('panel-timeflow'), {
      engine,
      inspector,
      toast,
      runsStore,
      exportDialog,
      storageAdapter,
    });
    views.verify = mountVerifyView(document.getElementById('panel-verify'), {
      engine,
      inspector,
      toast,
      runsStore,
      storageAdapter,
      learningPrefs,
      onGazetteerChange: notifyGazetteerChange,
      onRunsChange: () => {
        views.transit?.onShow?.();
        views.timeflow?.refreshExternalData?.();
      },
      onOpenManual: (chapterId) => manual.open(chapterId || 'all'),
      exportDialog,
      deferInitialAudit: true,
    });

    const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
    const panels = {
      atlas: document.getElementById('panel-atlas'),
      velocity: document.getElementById('panel-velocity'),
      gravity: document.getElementById('panel-gravity'),
      transit: document.getElementById('panel-transit'),
      cosmos: document.getElementById('panel-cosmos'),
      observatory: document.getElementById('panel-obs'),
      timeflow: document.getElementById('panel-timeflow'),
      verify: document.getElementById('panel-verify'),
    };

    tutorialController = mountTutorialEngine({
      dialogEl: document.getElementById('rm-tutorial-dialog'),
      engine,
      learningPrefs,
      onCaptureWorkspace: (wsId) => captureWorkspaceSnapshot({ workspaceId: wsId, views, engine }),
      onApplyToWorkspace: (payload) => applyWorkspaceLearningPayload({ payload, views, engine }),
      onRestoreWorkspace: (wsId, snap) => restoreWorkspaceSnapshot({ workspaceId: wsId, snapshot: snap, views, engine }),
      onOpenHelp: (helpId) => helpUI?.openHelp(helpId),
      showToast: toast,
    });

    const triggerExplain = (wsId, explainKey = 'summary') => {
      const exp = buildWorkspaceExplanation({ workspaceId: wsId, explainKey, views, engine });
      inspector.openPlainExplanation(exp);
    };

    helpUI = mountHelpUI({
      sheetEl: document.getElementById('rm-help-sheet'),
      walkthroughBarEl: document.getElementById('rm-walkthrough-bar'),
      learningPrefs,
      getLiveContextForWorkspace: (wsId, key) => resolveLiveWorkspaceContext({ workspaceId: wsId, controlOrHelpId: key, views, engine }),
      onOpenTutorial: (tid) => tutorialController.openTutorial(tid),
      onOpenManual: (chapterId) => manual.open(chapterId || 'all'),
      onNavigateWorkspace: (wsId) => {
        engine.bus.publish({ activeWorkspace: wsId });
      },
      onNavigateSubtab: (wsId, subtab) => {
        views[wsId]?.setSubtab?.(subtab);
      },
      onExplainKey: (wsId, explainKey) => triggerExplain(wsId, explainKey),
      showToast: toast,
    });

    for (const [wsId, panelEl] of Object.entries(panels)) {
      panelEl?.addEventListener('rm-explain-trigger', (ev) => {
        triggerExplain(ev?.detail?.wsId || wsId, ev?.detail?.explainKey || 'summary');
      });
    }

    wireAllWorkspaceContextualTriggers({
      containerMap: panels,
      helpUI,
      onExplainKey: triggerExplain,
    });

    discoverView = mountDiscoverAndWelcome({
      welcomeDialogEl: document.getElementById('rm-welcome-dialog'),
      discoverDialogEl: document.getElementById('rm-discover-dialog'),
      discoverOpenBtn: document.getElementById('discover-open-btn'),
      learningPrefs,
      manualChapters: MANUAL_CHAPTERS,
      tutorialController,
      helpUI,
      onLaunchExperiment: (exp) => applyWorkspaceLearningPayload({ payload: { workspace: exp.workspace, subtab: exp.subtab, ...(exp.launchAction || {}) }, views, engine }),
      onNavigateWorkspace: (wsId) => engine.bus.publish({ activeWorkspace: wsId }),
      onOpenManual: (chId) => manual.open(chId || 'all'),
      showToast: toast,
    });

    function updateContextPill(snap) {
      const a = engine.gazetteer.getById(snap.originId);
      const b = engine.gazetteer.getById(snap.destId);
      const destName = b?.name ?? snap.destLabel;
      if (snap.activeWorkspace === 'velocity') {
        contextPill.textContent = engine.units.formatBetaFromRapidity(snap.rapidity || 0);
      } else if (snap.activeWorkspace === 'cosmos') {
        const z = Number(snap.cosmoRedshift ?? 1);
        contextPill.textContent = `z=${z >= 100 ? z.toFixed(0) : z.toFixed(2)} · a=${(1 / (1 + z)).toFixed(3)}`;
      } else if (snap.activeWorkspace === 'observatory') {
        const st = engine.astrophysics?.getStar(snap.obsStarId);
        contextPill.textContent = st ? `${st.name} (${st.spectralClass})` : 'Observatory';
      } else if (snap.activeWorkspace === 'timeflow') {
        const body = engine.ephemeris?.getBody(snap.tfBodyId);
        const ep = snap.tfSplitEpoch ?? engine.time?.createSplitEpoch(snap.tfEpochJD);
        const conv = ep ? engine.time?.convertFromTdb(ep) : null;
        const cal = conv?.utcOrUt1?.calendar;
        const dateTag = cal
          ? cal.year < 1
            ? cal.astronomicalYearLabel
            : conv.utcOrUt1.iso.slice(0, 10)
          : 'Synced';
        const syncTag = snap.tfSyncStatus === 'LIVE' ? 'LIVE · ' : snap.tfSyncStatus ? `${snap.tfSyncStatus} · ` : '';
        contextPill.textContent = `${syncTag}${body?.name ?? snap.tfBodyId ?? 'Earth'} · ${dateTag}`;
      } else if (a && destName) {
        contextPill.textContent = `${a.name} ↔ ${destName}`;
      } else {
        contextPill.textContent = engine.gazetteer.getHomeCity()?.name ?? 'Ready';
      }
    }

    const workspaceHistory = [];
    let isPoppingHistory = false;

    function closeTopOpenDialog() {
      const dialogIds = [
        'rm-tutorial-dialog',
        'rm-help-sheet',
        'rm-discover-dialog',
        'rm-welcome-dialog',
        'inspector-dialog',
        'manual-dialog',
        'export-dialog',
      ];
      for (const did of dialogIds) {
        const dlg = document.getElementById(did);
        if (dlg?.open && typeof dlg.close === 'function') {
          dlg.close();
          return true;
        }
      }
      return false;
    }

    function navigateBack() {
      if (closeTopOpenDialog()) return true;
      if (workspaceHistory.length > 1) {
        workspaceHistory.pop();
        const prev = workspaceHistory[workspaceHistory.length - 1];
        isPoppingHistory = true;
        try {
          engine.bus.publish({ activeWorkspace: prev });
        } finally {
          isPoppingHistory = false;
        }
        return true;
      }
      return false;
    }

    function activateWorkspace(name) {
      if (!isPoppingHistory && workspaceHistory[workspaceHistory.length - 1] !== name) {
        workspaceHistory.push(name);
        if (workspaceHistory.length > 24) workspaceHistory.shift();
      }
      for (const [key, view] of Object.entries(views)) {
        if (key !== name) view?.onHide?.();
      }
      helpUI?.onWorkspaceActivated?.(name);
      for (const btn of tabButtons) {
        const isActive = btn.dataset.workspace === name;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      }
      for (const [key, panel] of Object.entries(panels)) {
        panel.classList.toggle('active', key === name);
      }
      const wsArea = document.getElementById('workspace-area');
      if (wsArea) wsArea.scrollTop = 0;
      views[name]?.onShow?.();
    }

    const syncViewportVars = () => {
      try {
        const h = window.visualViewport?.height || window.innerHeight;
        if (h > 0 && document.documentElement?.style) {
          document.documentElement.style.setProperty('--rm-vvh', `${Math.round(h)}px`);
        }
      } catch {
        // Non-fatal in minimal WebViews
      }
    };
    window.addEventListener('resize', syncViewportVars, { passive: true });
    window.addEventListener('orientationchange', syncViewportVars, { passive: true });
    window.visualViewport?.addEventListener?.('resize', syncViewportVars, { passive: true });
    window.addEventListener('popstate', () => {
      navigateBack();
    });
    syncViewportVars();

    for (let idx = 0; idx < tabButtons.length; idx += 1) {
      const btn = tabButtons[idx];
      btn.addEventListener('click', () => {
        engine.bus.publish({ activeWorkspace: btn.dataset.workspace });
      });
      btn.addEventListener('keydown', (e) => {
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabButtons.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          const target = tabButtons[nextIdx];
          target.focus();
          engine.bus.publish({ activeWorkspace: target.dataset.workspace });
        }
      });
    }

    engine.bus.subscribe((snap, patch) => {
      updateContextPill(snap);
      if ('activeWorkspace' in patch) {
        activateWorkspace(snap.activeWorkspace);
      }
    });

    const cleanBtn = document.getElementById('clean-mode-btn');
    if (cleanBtn) {
      cleanBtn.addEventListener('click', () => {
        const nextClean = !document.body.classList.contains('clean-ui');
        document.body.classList.toggle('clean-ui', nextClean);
        cleanBtn.classList.toggle('active', nextClean);
        cleanBtn.setAttribute('aria-pressed', String(nextClean));
        toast(nextClean ? 'Clean Recording UI enabled (guides hidden)' : 'Inline guide points restored');
      });
    }

    loadingScreen.remove();
    updateContextPill(engine.bus.getSnapshot());
    activateWorkspace('atlas');
    discoverView.maybeShowFirstRunWelcome();
    registerServiceWorker(offlineDot);
  } catch (err) {
    loadingScreen.textContent = `Startup error: ${err.message}`;
  }
}

boot();
