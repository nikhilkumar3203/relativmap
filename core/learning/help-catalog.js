/**
 * RelativMap v9.1.0 — Unified Contextual Help Catalog & Mode-Aware Context Resolver.
 * Combines Workspaces 1–4 and 5–8 catalogs + explicit coverage exclusions + live context resolution.
 * Pure DOM-free module.
 */

import { HELP_ENTRIES_EARTH_REL } from './help-catalog-earth-rel.js';
import { HELP_ENTRIES_COSMOS_VER } from './help-catalog-cosmos-ver.js';
import { LEARNING_DEPTHS } from './learning-preferences.js';
import { deepFreeze } from '../accuracy.js';

export const HELP_ENTRIES = deepFreeze([
  ...HELP_ENTRIES_EARTH_REL,
  ...HELP_ENTRIES_COSMOS_VER,
]);

export const HELP_BY_ID = Object.freeze(
  Object.fromEntries(HELP_ENTRIES.map((e) => [e.id, e])),
);

export const CONTROL_TO_HELP_ID = Object.freeze(
  HELP_ENTRIES.reduce((acc, entry) => {
    for (const cid of entry.controlIds || []) {
      acc[cid] = entry.id;
    }
    return acc;
  }, {}),
);

/**
 * Transparently documented exclusions for the Stage 10.3 Control Coverage Audit:
 * Only generic modal chrome buttons, trivial dismiss buttons, duplicate subtab pills already
 * documented by their view/subtab help entry, and visual stepper pairs covered by parent sliders
 * are excluded (never hiding meaningful scientific inputs or toggles).
 */
export const COVERAGE_EXCLUSIONS = deepFreeze([
  { id: 'atlas-banner-dismiss', workspace: 'atlas', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'vel-banner-dismiss', workspace: 'velocity', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'cos-banner-dismiss', workspace: 'cosmos', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'tv-banner-dismiss', workspace: 'transit', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'obs-banner-dismiss', workspace: 'observatory', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'ver-banner-dismiss', workspace: 'verify', reason: 'Modal/handoff banner dismiss chrome button' },
  { id: 'tf-cmp-close-btn', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Compare dialog' },
  { id: 'tf-ctx-close', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Context menu' },
  { id: 'tf-ctx-more-toggle', workspace: 'timeflow', reason: 'Expand/collapse secondary actions toggle in Context menu' },
  { id: 'tf-disc-close-btn', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Discovery dialog' },
  { id: 'tf-info-close-btn', workspace: 'timeflow', reason: 'Dialog close chrome button inside Timeflow Info Centre' },
  { id: 'tf-cmp-info-a', workspace: 'timeflow', reason: 'Shortcut to Info Centre (covered by tf-open-info-btn)' },
  { id: 'tf-cmp-info-b', workspace: 'timeflow', reason: 'Shortcut to Info Centre (covered by tf-open-info-btn)' },
  { id: 'tf-cmp-select-a', workspace: 'timeflow', reason: 'Object picker inside Compare dialog (covered by timeflow.dialogs.info)' },
  { id: 'tf-cmp-select-b', workspace: 'timeflow', reason: 'Object picker inside Compare dialog (covered by timeflow.dialogs.info)' },
  { id: 'tf-cmp-swap-btn', workspace: 'timeflow', reason: 'Swap picker order inside Compare dialog' },
  { id: 'tf-cmp-link-btn', workspace: 'timeflow', reason: 'Sync comparison selection to active viewport' },
  { id: 'tf-cmp-transit-btn', workspace: 'timeflow', reason: 'Bridge compare pair directly into Transit (covered by timeflow.dialogs.info)' },
  { id: 'tf-dist-select-a', workspace: 'timeflow', reason: 'Distance calculator picker A (covered by timeflow.dialogs.info)' },
  { id: 'tf-dist-select-b', workspace: 'timeflow', reason: 'Distance calculator picker B (covered by timeflow.dialogs.info)' },
  { id: 'tf-dist-swap-btn', workspace: 'timeflow', reason: 'Swap distance calculator targets' },
  { id: 'tf-dist-beam-btn', workspace: 'timeflow', reason: 'Preview light beam between distance targets (covered by tf-tog-beam)' },
  { id: 'tf-dist-transit-btn', workspace: 'timeflow', reason: 'Bridge distance targets to Transit' },
  { id: 'tf-tour-exit', workspace: 'timeflow', reason: 'Tour overlay exit chrome button' },
  { id: 'tf-tour-info', workspace: 'timeflow', reason: 'Open Info Centre for active tour stop' },
  { id: 'tf-tour-next', workspace: 'timeflow', reason: 'Advance active Timeflow tour step' },
  { id: 'tf-tour-prev', workspace: 'timeflow', reason: 'Previous active Timeflow tour step' },
  { id: 'tf-whatif-restore-btn', workspace: 'timeflow', reason: 'Restore Solar System after What-If N-body perturbation' },
  { id: 'tf-info-bridge-gravity', workspace: 'timeflow', reason: 'Info Centre cross-link to Gravity (covered by timeflow.dialogs.info)' },
  { id: 'tf-info-bridge-transit', workspace: 'timeflow', reason: 'Info Centre cross-link to Transit (covered by timeflow.dialogs.info)' },
  { id: 'tf-info-compare-btn', workspace: 'timeflow', reason: 'Info Centre compare action' },
  { id: 'tf-info-fav-btn', workspace: 'timeflow', reason: 'Toggle favourite star in Info Centre' },
  { id: 'tf-info-parent-btn', workspace: 'timeflow', reason: 'Jump to host parent body from Info Centre' },
  { id: 'tf-info-track-btn', workspace: 'timeflow', reason: 'Track body from Info Centre' },
  { id: 'tf-info-zoom-btn', workspace: 'timeflow', reason: 'Zoom close-up from Info Centre' },
  { id: 'obs-export-evo', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-exo', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-ext', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-gal', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-mm', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'obs-export-star', workspace: 'observatory', reason: '1080x1920 PNG card export action' },
  { id: 'tf-edit-dismiss', workspace: 'timeflow', reason: 'Dismiss chrome button' },
  { id: 'ver-edit-id', workspace: 'verify', reason: 'Hidden input element tracking edited Gazetteer row ID' },
  { id: 'clean-mode-btn', workspace: 'shared', reason: 'Global topbar clean recording toggle' },
  { id: 'manual-open-btn', workspace: 'shared', reason: 'Global topbar Manual modal trigger' },
  { id: 'manual-close-btn', workspace: 'shared', reason: 'Manual modal close button' },
  { id: 'manual-search', workspace: 'shared', reason: 'Manual text search input' },
  { id: 'manual-search-clear', workspace: 'shared', reason: 'Manual search clear chrome button' },
  { id: 'inspector-close', workspace: 'shared', reason: 'Model Details modal close chrome button' },
  { id: 'export-close-btn', workspace: 'shared', reason: 'Export Preview close chrome button' },
  { id: 'export-copy-btn', workspace: 'shared', reason: 'Export JSON copy utility' },
  { id: 'export-download-btn', workspace: 'shared', reason: 'Export file download utility' },
  { id: 'export-share-btn', workspace: 'shared', reason: 'Export Web Share / Capacitor utility' },
  { id: 'tab-atlas', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-velocity', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-gravity', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-transit', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-cosmos', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-obs', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-timeflow', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
  { id: 'tab-verify', workspace: 'shared', reason: 'Primary workspace bottom navigation tab' },
]);

/**
 * Resolves a help entry by helpId OR controlId, overlaying active mode/disabled context
 * and shaping educational density according to learning depth preference.
 */
export function resolveContextualHelp(idOrControlId, liveCtx = {}, depth = LEARNING_DEPTHS.BALANCED) {
  const key = String(idOrControlId || '').trim();
  const base = HELP_BY_ID[key] || HELP_BY_ID[CONTROL_TO_HELP_ID[key]] || null;
  if (!base) return null;

  let merged = { ...base };
  let activeModeLabel = liveCtx?.modeLabel || '';
  if (base.contexts && typeof liveCtx?.activeContextKey === 'string' && base.contexts[liveCtx.activeContextKey]) {
    const ov = base.contexts[liveCtx.activeContextKey];
    merged = {
      ...merged,
      ...ov,
      limitations: ov.limitations || merged.limitations,
    };
    activeModeLabel = ov.modeLabel || activeModeLabel;
  }

  let disabledNote = '';
  if (liveCtx?.disabledReason) {
    disabledNote = String(liveCtx.disabledReason);
  } else if (liveCtx?.isDisabled) {
    disabledNote = 'This control is currently unavailable under the active mode or selection.';
  }

  const effectiveDepth = Object.values(LEARNING_DEPTHS).includes(depth) ? depth : LEARNING_DEPTHS.BALANCED;
  const whyText =
    effectiveDepth === LEARNING_DEPTHS.BEGINNER
      ? merged.whySimple
      : effectiveDepth === LEARNING_DEPTHS.ADVANCED
        ? `${merged.whySimple} ${merged.scientificSummary || ''}`.trim()
        : `${merged.whySimple}${merged.scientificSummary ? ` — ${merged.scientificSummary}` : ''}`;

  return {
    ...merged,
    depth: effectiveDepth,
    requestedDepth: effectiveDepth,
    activeModeLabel,
    disabledNote,
    liveParameterSummary: liveCtx?.liveParameterSummary || '',
    whyText,
    whyDisplayed: whyText,
    showAdvancedDefault: effectiveDepth === LEARNING_DEPTHS.ADVANCED,
    showScienceExpandedByDefault: effectiveDepth === LEARNING_DEPTHS.ADVANCED,
  };
}
