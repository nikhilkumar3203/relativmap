/**
 * RelativMap v9.1.0 — Unified Help Registry Validation, Coverage Auditor & Deterministic Search Index.
 * Zero DOM/browser tokens; tests validate uniqueness, references, equation safety, and control coverage.
 */

import { HELP_ENTRIES, HELP_BY_ID, CONTROL_TO_HELP_ID, COVERAGE_EXCLUSIONS, SCIENTIFIC_GLOSSARY } from './help-catalog.js';
import { TUTORIAL_SPECS, TUTORIAL_BY_ID } from './tutorial-specs.js';
import { DISCOVERY_EXPERIMENTS, DISCOVERY_CATEGORIES, WORKSPACE_OVERVIEW_CARDS } from './discovery-catalog.js';
import { WORKSPACES } from '../bus.js';
import { ACCURACY_TIERS } from '../accuracy.js';

/**
 * Transparent allowlist of single toolbar shortcut buttons that duplicate a feature whose primary
 * control group already carries its own dedicated visible `.rm-help-q` trigger in the same workspace.
 * auditRenderedHelpTriggers() ONLY exempts a shortcut if its helpId is independently rendered!
 */
export const SECONDARY_SHORTCUT_CONTROLS = Object.freeze({
  'atlas-zoom-in': { helpId: 'atlas.workspace.overview', reason: 'Floating 3D globe zoom-in overlay button (primary help trigger sits directly above viewport in #atlas-vp-mode-row).' },
  'atlas-zoom-out': { helpId: 'atlas.workspace.overview', reason: 'Floating 3D globe zoom-out overlay button (primary help trigger sits directly above viewport in #atlas-vp-mode-row).' },
  'atlas-reset': { helpId: 'atlas.workspace.overview', reason: 'Floating 3D globe reset-view overlay button (primary help trigger sits directly above viewport in #atlas-vp-mode-row).' },
  'tf-ff-stage-stop': { helpId: 'timeflow.explorer.camera', reason: 'Floating HUD STOP button shown during Free Flight, duplicating #tf-exp-stop-btn inside the Exploration bar.' },
  'tf-open-tours-btn': { helpId: 'timeflow.dialogs.info', reason: 'Quickbar shortcut to Tours & Labs dialog (primary help trigger sits on Telemetry card).' },
  'tf-cam-reset-bar-btn': { helpId: 'timeflow.viewport.nav', reason: 'Time-bar shortcut duplicating 3D Stage Reset Cam (primary help trigger sits on 3D Stage card).' },
  'tf-travel-sel-btn': { helpId: 'timeflow.explorer.camera', reason: 'Telemetry shortcut triggering continuous camera travel (primary help trigger sits inside Exploration bar).' },
  'tf-focus-sel-btn': { helpId: 'timeflow.selection.focus', reason: 'Telemetry shortcut focusing selected object (primary help trigger sits on Quickbar & Scale/Filter card).' },
  'tf-card-btn': { helpId: 'timeflow.viewport.nav', reason: 'Telemetry shortcut exporting 1080x1920 snapshot card (primary help trigger sits on 3D Stage card).' },
});

const VALID_WORKSPACES = new Set(WORKSPACES);
const VALID_TIERS = new Set(Object.values(ACCURACY_TIERS));

/**
 * Validates structural consistency across help entries, tutorial specs, discovery experiments,
 * and User Manual chapters. Returns detailed errors list (empty means 100% consistent).
 */
export function validateHelpRegistry({
  helpEntries = HELP_ENTRIES,
  tutorialSpecs = TUTORIAL_SPECS,
  experiments = DISCOVERY_EXPERIMENTS,
  glossary = SCIENTIFIC_GLOSSARY,
  manualChapters = [],
} = {}) {
  const errors = [];
  const seenHelpIds = new Set();
  const seenTutorialIds = new Set();
  const seenExpIds = new Set();
  const seenGlossaryIds = new Set();
  const manualIds = new Set(manualChapters.map((c) => c.id));
  const tutMap = new Map(tutorialSpecs.map((t) => [t.id, t]));
  const helpMap = new Map(helpEntries.map((h) => [h.id, h]));
  const glossaryMap = new Map((glossary || []).map((g) => [g.id, g]));

  for (const h of helpEntries) {
    if (!h.id) errors.push('Help entry missing id');
    if (seenHelpIds.has(h.id)) errors.push(`Duplicate help id: ${h.id}`);
    seenHelpIds.add(h.id);

    if (!VALID_WORKSPACES.has(h.workspace)) errors.push(`Invalid workspace "${h.workspace}" on help ${h.id}`);
    if (!h.title || !h.shortDescription || !h.purpose || !Array.isArray(h.steps) || h.steps.length === 0) {
      errors.push(`Help entry ${h.id} missing required title/shortDescription/purpose/steps`);
    }
    if (!h.whySimple || !Array.isArray(h.limitations) || h.limitations.length === 0) {
      errors.push(`Help entry ${h.id} missing plain whySimple or explicit limitations`);
    }
    if (h.accuracyClass && !VALID_TIERS.has(h.accuracyClass)) {
      errors.push(`Help entry ${h.id} has invalid accuracyClass ${h.accuracyClass}`);
    }
    if (h.equation && (!Array.isArray(h.variables) || h.variables.length === 0)) {
      errors.push(`Help entry ${h.id} supplies an equation without explaining its variables`);
    }
    if (h.tutorialId && !tutMap.has(h.tutorialId)) {
      errors.push(`Help entry ${h.id} references missing tutorialId: ${h.tutorialId}`);
    }
    if (!Array.isArray(h.stepTargets) || h.stepTargets.length !== h.steps.length) {
      errors.push(`Help entry ${h.id} must declare explicit stepTargets matching steps.length (${h.steps.length})`);
    } else {
      const seenStepIds = new Set();
      for (const st of h.stepTargets) {
        if (!st || typeof st.id !== 'string' || !st.id.trim()) {
          errors.push(`Help entry ${h.id} has stepTarget missing id`);
        } else if (seenStepIds.has(st.id)) {
          errors.push(`Help entry ${h.id} has duplicate stepTarget id: ${st.id}`);
        } else {
          seenStepIds.add(st.id);
        }
        const hasKey = st && Object.prototype.hasOwnProperty.call(st, 'targetControlId');
        const validTarget = st && (st.targetControlId === null || (typeof st.targetControlId === 'string' && st.targetControlId.trim().length > 0));
        if (!hasKey || !validTarget) {
          errors.push(`Help entry ${h.id} stepTarget "${st?.id || '?'}" must explicitly declare targetControlId (string or null)`);
        }
      }
    }
    if (manualIds.size > 0 && h.manualChapterId && !manualIds.has(h.manualChapterId)) {
      errors.push(`Help entry ${h.id} references unknown manualChapterId: ${h.manualChapterId}`);
    }
    for (const rel of h.relatedHelpIds || []) {
      if (!helpMap.has(rel)) errors.push(`Help entry ${h.id} references missing relatedHelpId: ${rel}`);
    }
  }

  for (const t of tutorialSpecs) {
    if (seenTutorialIds.has(t.id)) errors.push(`Duplicate tutorial id: ${t.id}`);
    seenTutorialIds.add(t.id);
    if (!VALID_WORKSPACES.has(t.workspace)) errors.push(`Invalid workspace on tutorial ${t.id}`);
    if (!VALID_TIERS.has(t.accuracyClass)) errors.push(`Invalid accuracyClass on tutorial ${t.id}`);
    if (!Array.isArray(t.steps) || t.steps.length < 3) errors.push(`Tutorial ${t.id} needs >= 3 steps`);
    if (typeof t.objective !== 'string' || !t.objective.trim()) {
      errors.push(`Tutorial ${t.id} missing Stage 4 objective`);
    }
    if (typeof t.conclusion !== 'string' || !t.conclusion.trim()) {
      errors.push(`Tutorial ${t.id} missing Stage 4 conclusion`);
    }
    if (!Array.isArray(t.exploreNext) || t.exploreNext.length === 0) {
      errors.push(`Tutorial ${t.id} missing Stage 4 exploreNext links`);
    } else {
      for (const nxt of t.exploreNext) {
        if (!nxt?.label) errors.push(`Tutorial ${t.id} exploreNext item missing label`);
        if (nxt?.tutorialId && !tutMap.has(nxt.tutorialId)) {
          errors.push(`Tutorial ${t.id} exploreNext references missing tutorialId: ${nxt.tutorialId}`);
        }
        if (nxt?.helpId && !helpMap.has(nxt.helpId)) {
          errors.push(`Tutorial ${t.id} exploreNext references missing helpId: ${nxt.helpId}`);
        }
        if (!nxt?.tutorialId && !nxt?.helpId && (!nxt?.workspace || !VALID_WORKSPACES.has(nxt.workspace))) {
          errors.push(`Tutorial ${t.id} exploreNext item "${nxt?.label || '?'}" lacks a valid destination`);
        }
      }
    }
    if (typeof t.computeFrame !== 'function' || typeof t.applyPayload !== 'function') {
      errors.push(`Tutorial ${t.id} missing computeFrame or applyPayload`);
    }
    for (const rh of t.relatedHelpIds || []) {
      if (!helpMap.has(rh)) errors.push(`Tutorial ${t.id} references missing helpId: ${rh}`);
    }
  }

  for (const exp of experiments) {
    if (seenExpIds.has(exp.id)) errors.push(`Duplicate experiment id: ${exp.id}`);
    seenExpIds.add(exp.id);
    if (!VALID_WORKSPACES.has(exp.workspace)) errors.push(`Invalid workspace on experiment ${exp.id}`);
    if (!VALID_TIERS.has(exp.accuracyClass)) errors.push(`Invalid accuracyClass on experiment ${exp.id}`);
    if (!DISCOVERY_CATEGORIES.includes(exp.category)) errors.push(`Invalid primary category "${exp.category}" on ${exp.id}`);
    if (!['Beginner', 'Intermediate', 'Advanced'].includes(exp.difficulty)) {
      errors.push(`Invalid difficulty "${exp.difficulty}" on ${exp.id}`);
    }
    if (exp.relatedHelpId && !helpMap.has(exp.relatedHelpId)) {
      errors.push(`Experiment ${exp.id} references missing relatedHelpId: ${exp.relatedHelpId}`);
    }
    if (exp.tutorialId && !tutMap.has(exp.tutorialId)) {
      errors.push(`Experiment ${exp.id} references missing tutorialId: ${exp.tutorialId}`);
    }
    for (const gs of exp.guidedSteps || []) {
      const hasKey = gs && Object.prototype.hasOwnProperty.call(gs, 'targetControlId');
      const validTarget = gs && (gs.targetControlId === null || (typeof gs.targetControlId === 'string' && gs.targetControlId.trim().length > 0));
      if (!gs?.id || !hasKey || !validTarget) {
        errors.push(`Experiment ${exp.id} guidedStep must explicitly declare id and targetControlId (string or null)`);
      }
    }
  }

  for (const w of WORKSPACE_OVERVIEW_CARDS) {
    if (!w.helpId || !helpMap.has(w.helpId)) {
      errors.push(`Workspace card ${w.id} references missing helpId: ${w.helpId}`);
    }
    if (!w.featuredTutorialId || !tutMap.has(w.featuredTutorialId)) {
      errors.push(`Workspace card ${w.id} references missing featuredTutorialId: ${w.featuredTutorialId}`);
    }
    if (!w.starterExperimentId || !seenExpIds.has(w.starterExperimentId)) {
      errors.push(`Workspace card ${w.id} references missing starterExperimentId: ${w.starterExperimentId}`);
    }
  }

  for (const g of glossary || []) {
    if (!g.id || seenGlossaryIds.has(g.id)) errors.push(`Duplicate or missing glossary id: ${g.id}`);
    seenGlossaryIds.add(g.id);
    if (!g.term || !g.plain || !g.technical) errors.push(`Glossary ${g.id} missing term/plain/technical`);
    if (!VALID_WORKSPACES.has(g.workspace)) errors.push(`Invalid workspace "${g.workspace}" on glossary ${g.id}`);
    if (!VALID_TIERS.has(g.accuracyClass)) errors.push(`Invalid accuracyClass "${g.accuracyClass}" on glossary ${g.id}`);
    if (!g.helpId || !helpMap.has(g.helpId)) errors.push(`Glossary ${g.id} references missing helpId: ${g.helpId}`);
    if (g.tutorialId && !tutMap.has(g.tutorialId)) errors.push(`Glossary ${g.id} references missing tutorialId: ${g.tutorialId}`);
    for (const rel of g.relatedTerms || []) {
      if (!glossaryMap.has(rel)) errors.push(`Glossary ${g.id} references missing relatedTerm: ${rel}`);
    }
  }

  for (const ch of manualChapters || []) {
    if (ch.helpId && !helpMap.has(ch.helpId)) errors.push(`Manual chapter ${ch.id} references missing helpId: ${ch.helpId}`);
    if (ch.tutorialId && !tutMap.has(ch.tutorialId)) errors.push(`Manual chapter ${ch.id} references missing tutorialId: ${ch.tutorialId}`);
    if (ch.experimentId && !seenExpIds.has(ch.experimentId)) errors.push(`Manual chapter ${ch.id} references missing experimentId: ${ch.experimentId}`);
  }

  return {
    valid: errors.length === 0,
    errors,
    counts: {
      helpEntries: helpEntries.length,
      tutorials: tutorialSpecs.length,
      experiments: experiments.length,
      glossaryTerms: (glossary || []).length,
      mappedControlIds: Object.keys(CONTROL_TO_HELP_ID).length,
      exclusions: COVERAGE_EXCLUSIONS.length,
    },
  };
}

/**
 * Audits actual workspace DOM / controller control IDs against Help Registry mappings and documented exclusions.
 * Returns uncovered meaningful controls, stale catalog control IDs, duplicate control mappings, and missing tutorials.
 */
export function auditControlCoverage(actualControlIdsByWorkspace = {}) {
  const exclusionMap = new Map(COVERAGE_EXCLUSIONS.map((e) => [e.id, e]));
  const duplicateMappings = [];
  const controlSeenInCatalog = new Map();

  for (const entry of HELP_ENTRIES) {
    for (const cid of entry.controlIds || []) {
      if (controlSeenInCatalog.has(cid)) {
        duplicateMappings.push({ controlId: cid, entries: [controlSeenInCatalog.get(cid), entry.id] });
      }
      controlSeenInCatalog.set(cid, entry.id);
    }
  }

  const allActualControls = new Set();
  const covered = [];
  const excluded = [];
  const uncoveredMeaningful = [];

  for (const [ws, list] of Object.entries(actualControlIdsByWorkspace)) {
    for (const cid of list || []) {
      allActualControls.add(cid);
      if (CONTROL_TO_HELP_ID[cid]) {
        covered.push({ workspace: ws, controlId: cid, helpId: CONTROL_TO_HELP_ID[cid] });
      } else if (exclusionMap.has(cid)) {
        excluded.push({ workspace: ws, controlId: cid, reason: exclusionMap.get(cid).reason });
      } else {
        uncoveredMeaningful.push({ workspace: ws, controlId: cid });
      }
    }
  }

  const staleControlIds = [];
  if (allActualControls.size > 0) {
    for (const [cid, helpId] of Object.entries(CONTROL_TO_HELP_ID)) {
      if (!allActualControls.has(cid)) {
        staleControlIds.push({ controlId: cid, helpId });
      }
    }
  }

  const missingTutorials = [];
  for (const entry of HELP_ENTRIES) {
    if (entry.tutorialId && !TUTORIAL_BY_ID[entry.tutorialId]) {
      missingTutorials.push({ helpId: entry.id, tutorialId: entry.tutorialId });
    }
  }

  return {
    totalActualControls: allActualControls.size,
    coveredCount: covered.length,
    excludedCount: excluded.length,
    uncoveredMeaningful,
    staleControlIds,
    duplicateMappings,
    missingTutorials,
    coveredByWorkspace: covered.reduce((acc, item) => {
      acc[item.workspace] = (acc[item.workspace] || 0) + 1;
      return acc;
    }, {}),
  };
}

/**
 * Deterministic offline search index covering Workspaces, Controls & Contextual Help,
 * Tutorials, Discovery Experiments, Equations, and User Manual chapters.
 */
export function searchLearningIndex(rawQuery, { workspaceFilter = 'all', manualChapters = [] } = {}) {
  const q = String(rawQuery || '').trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
  const results = [];

  const scoreText = (haystack, title = '') => {
    const h = String(haystack || '').toLowerCase();
    const t = String(title || '').toLowerCase();
    if (!terms.length) return 1;
    let score = 0;
    for (const tok of terms) {
      if (!h.includes(tok)) return 0;
      score += t.includes(tok) ? 10 : 3;
      if (t.startsWith(tok)) score += 6;
    }
    if (t.includes(q)) score += 12;
    return score;
  };

  for (const ws of WORKSPACE_OVERVIEW_CARDS) {
    if (workspaceFilter !== 'all' && ws.id !== workspaceFilter) continue;
    const sc = scoreText(`${ws.id} ${ws.title} ${ws.tagline} ${ws.description}`, ws.title);
    if (sc > 0) {
      results.push({
        kind: 'workspace',
        id: `ws:${ws.id}`,
        workspace: ws.id,
        title: `${ws.title} — ${ws.tagline}`,
        subtitle: ws.description,
        badge: 'WORKSPACE',
        score: sc + 2,
        action: { type: 'navigate', workspace: ws.id },
      });
    }
  }

  for (const exp of DISCOVERY_EXPERIMENTS) {
    if (workspaceFilter !== 'all' && exp.workspace !== workspaceFilter) continue;
    const blob = `${exp.title} ${exp.question} ${exp.whatYouWillDiscover} ${exp.categories.join(' ')} ${exp.workspace} ${exp.difficulty}`;
    const sc = scoreText(blob, exp.title);
    if (sc > 0) {
      results.push({
        kind: 'experiment',
        id: exp.id,
        workspace: exp.workspace,
        title: exp.title,
        subtitle: exp.question,
        badge: exp.difficulty.toUpperCase(),
        score: sc + 4,
        action: { type: 'experiment', experimentId: exp.id },
      });
    }
  }

  for (const tut of TUTORIAL_SPECS) {
    if (workspaceFilter !== 'all' && tut.workspace !== workspaceFilter) continue;
    const blob = `${tut.title} ${tut.workspace} ${tut.steps.map((s) => `${s.title} ${s.text}`).join(' ')}`;
    const sc = scoreText(blob, tut.title);
    if (sc > 0) {
      results.push({
        kind: 'tutorial',
        id: tut.id,
        workspace: tut.workspace,
        title: `${tut.title} (2D Tutorial)`,
        subtitle: tut.steps[0]?.text || '',
        badge: 'TUTORIAL',
        score: sc + 3,
        action: { type: 'tutorial', tutorialId: tut.id },
      });
    }
  }

  for (const g of SCIENTIFIC_GLOSSARY) {
    if (workspaceFilter !== 'all' && g.workspace !== workspaceFilter) continue;
    const blob = `${g.term} ${(g.aliases || []).join(' ')} ${g.plain} ${g.technical} ${g.workspace}`;
    const sc = scoreText(blob, g.term);
    if (sc > 0) {
      results.push({
        kind: 'glossary',
        id: `gloss:${g.id}`,
        workspace: g.workspace,
        title: `${g.term}`,
        subtitle: g.plain,
        badge: 'CONCEPT',
        score: sc + 3,
        action: {
          type: 'glossary',
          glossaryId: g.id,
          helpId: g.helpId,
          tutorialId: g.tutorialId || null,
          workspace: g.workspace,
        },
      });
    }
  }

  for (const h of HELP_ENTRIES) {
    if (workspaceFilter !== 'all' && h.workspace !== workspaceFilter) continue;
    const blob = `${h.title} ${h.shortDescription} ${h.purpose} ${h.whySimple} ${h.equation || ''} ${(h.variables || []).join(' ')} ${(h.controlIds || []).join(' ')} ${h.workspace}`;
    const sc = scoreText(blob, h.title);
    if (sc > 0) {
      results.push({
        kind: 'help',
        id: h.id,
        workspace: h.workspace,
        subtab: h.subtab,
        title: h.title,
        subtitle: h.shortDescription,
        badge: h.accuracyClass || 'GUIDE',
        score: sc + 1,
        action: { type: 'help', helpId: h.id, workspace: h.workspace, subtab: h.subtab, controlId: h.controlIds?.[0] || null },
      });
    }
  }

  for (const ch of manualChapters) {
    const chWs = WORKSPACES.includes(ch.id) ? ch.id : 'shared';
    if (workspaceFilter !== 'all' && chWs !== workspaceFilter) continue;
    for (const sec of ch.sections || []) {
      for (const item of sec.items || []) {
        const blob = `${ch.title} ${sec.heading} ${item.term} ${item.detail}`;
        const sc = scoreText(blob, item.term);
        if (sc > 0) {
          results.push({
            kind: 'manual',
            id: `man:${ch.id}:${item.term}`,
            workspace: chWs,
            title: `${item.term} (Manual: ${ch.label})`,
            subtitle: item.detail.slice(0, 140),
            badge: 'MANUAL',
            score: sc,
            action: { type: 'manual', chapterId: ch.id, term: item.term },
          });
        }
      }
    }
  }

  results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return terms.length === 0 ? results.slice(0, 24) : results.slice(0, 40);
}

/**
 * Helper to check class token membership on both real DOM and lightweight mock-DOM nodes.
 */
function hasClassToken(el, token) {
  const cls = String(el?.className || '');
  return cls.split(/\s+/).includes(token);
}

function findEnclosingCard(node, stopRoot) {
  let p = node?.parentElement || null;
  while (p && p !== stopRoot) {
    if (hasClassToken(p, 'card')) return p;
    p = p.parentElement || null;
  }
  return null;
}

function findEnclosingGroupRoot(node, stopRoot) {
  let p = node?.parentElement || null;
  while (p && p !== stopRoot) {
    if (hasClassToken(p, 'card') || p.id) return p;
    p = p.parentElement || null;
  }
  return stopRoot;
}

/**
 * Tier C — Actual Rendered UI Trigger Coverage Audit.
 * Strictly separates visible `.rm-help-q[data-help]` DOM triggers from registry/mapping metadata.
 * A single generic card-level `?` trigger NEVER satisfies unrelated control groups inside that card.
 */
export function auditRenderedHelpTriggers(
  panelMap = {},
  {
    helpEntries = HELP_ENTRIES,
    controlToHelpId = CONTROL_TO_HELP_ID,
    secondaryShortcuts = SECONDARY_SHORTCUT_CONTROLS,
  } = {},
) {
  const helpMap = new Map(helpEntries.map((h) => [h.id, h]));
  const invalidTriggerIds = [];
  const duplicateTriggers = [];
  const orphanedRegistryEntries = [];
  const shadowedMultiEntryCards = [];
  const uncoveredControlGroups = [];
  const byWorkspace = {};

  for (const [wsId, panelEl] of Object.entries(panelMap || {})) {
    if (!panelEl) continue;
    const wsEntries = helpEntries.filter((e) => e.workspace === wsId);
    const triggers = Array.from(panelEl.querySelectorAll?.('[data-help]') || []);
    const exposedHelpIds = new Set();
    const groupTriggerCountsByCard = new Map();
    const groupTriggerCountsByHost = new Map();

    for (const btn of triggers) {
      const targetKey = String(btn.getAttribute?.('data-help') || '').trim();
      const resolvedId = helpMap.has(targetKey) ? targetKey : controlToHelpId[targetKey] || null;
      if (!resolvedId) {
        invalidTriggerIds.push({ workspace: wsId, dataHelp: targetKey });
        continue;
      }
      exposedHelpIds.add(resolvedId);

      const scope = String(btn.getAttribute?.('data-help-scope') || 'group');
      if (scope !== 'workspace') {
        const card = findEnclosingCard(btn, panelEl);
        if (card) {
          const cardMap = groupTriggerCountsByCard.get(card) || new Map();
          cardMap.set(resolvedId, (cardMap.get(resolvedId) || 0) + 1);
          groupTriggerCountsByCard.set(card, cardMap);
        } else {
          const host = btn.parentElement || panelEl;
          const hostMap = groupTriggerCountsByHost.get(host) || new Map();
          hostMap.set(resolvedId, (hostMap.get(resolvedId) || 0) + 1);
          groupTriggerCountsByHost.set(host, hostMap);
        }
      }
    }

    for (const [card, counts] of groupTriggerCountsByCard.entries()) {
      const cardTitle = String(card.querySelector?.('.card-header')?.textContent || card.id || 'unnamed-card')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
      for (const [hid, count] of counts.entries()) {
        if (count > 1) {
          duplicateTriggers.push({ workspace: wsId, scope: 'card', container: cardTitle, helpId: hid, count });
        }
      }
    }
    for (const [host, counts] of groupTriggerCountsByHost.entries()) {
      for (const [hid, count] of counts.entries()) {
        if (count > 1) {
          duplicateTriggers.push({ workspace: wsId, scope: 'host', container: host?.id || 'root', helpId: hid, count });
        }
      }
    }

    // Track orphaned registry entries (zero visible trigger anywhere in workspace panel)
    const wsOrphaned = [];
    for (const entry of wsEntries) {
      if (!exposedHelpIds.has(entry.id)) {
        wsOrphaned.push(entry.id);
        orphanedRegistryEntries.push({ workspace: wsId, helpId: entry.id });
      }
    }

    // Inspect every `.card`: unrelated control groups inside one card MUST each have their own trigger
    const cards = Array.from(panelEl.querySelectorAll?.('.card') || []);
    const wsShadowedCards = [];
    const wsUncoveredControls = [];

    for (const card of cards) {
      const primaryGroupsInCard = new Map();
      for (const node of card.querySelectorAll?.('[id]') || []) {
        const hid = controlToHelpId[node.id];
        if (!hid) continue;
        const shortcut = secondaryShortcuts[node.id];
        if (shortcut && shortcut.helpId === hid && exposedHelpIds.has(hid)) {
          continue;
        }
        if (!primaryGroupsInCard.has(hid)) primaryGroupsInCard.set(hid, []);
        primaryGroupsInCard.get(hid).push(node.id);
      }

      const cardTriggerIds = new Set();
      for (const btn of card.querySelectorAll?.('[data-help]') || []) {
        const raw = String(btn.getAttribute?.('data-help') || '').trim();
        const hid = helpMap.has(raw) ? raw : controlToHelpId[raw] || null;
        if (hid) cardTriggerIds.add(hid);
      }

      const missingInCard = [];
      for (const [hid, ids] of primaryGroupsInCard.entries()) {
        if (!cardTriggerIds.has(hid)) {
          missingInCard.push({ helpId: hid, controlIds: ids });
          wsUncoveredControls.push({ scope: 'card', helpId: hid, controlIds: ids });
          uncoveredControlGroups.push({ workspace: wsId, scope: 'card', helpId: hid, controlIds: ids });
        }
      }

      if (primaryGroupsInCard.size > 1 && missingInCard.length > 0) {
        const cardTitle = String(card.querySelector?.('.card-header')?.textContent || card.id || 'unnamed-card')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60);
        const rec = {
          workspace: wsId,
          card: cardTitle,
          presentTriggerIds: [...cardTriggerIds],
          missingHelpIds: missingInCard.map((m) => m.helpId),
        };
        wsShadowedCards.push(rec);
        shadowedMultiEntryCards.push(rec);
      }
    }

    // Inspect controls outside `.card`: require a trigger inside enclosing group/subtab or workspace panel matching its exact helpId
    const outsideByGroup = new Map();
    for (const node of panelEl.querySelectorAll?.('[id]') || []) {
      const hid = controlToHelpId[node.id];
      if (!hid) continue;
      if (findEnclosingCard(node, panelEl)) continue;
      const shortcut = secondaryShortcuts[node.id];
      if (shortcut && shortcut.helpId === hid && exposedHelpIds.has(hid)) continue;
      const groupRoot = findEnclosingGroupRoot(node, panelEl);
      const key = `${groupRoot?.id || 'root'}::${hid}`;
      if (!outsideByGroup.has(key)) outsideByGroup.set(key, { groupRoot, hid, ids: [] });
      outsideByGroup.get(key).ids.push(node.id);
    }

    for (const { groupRoot, hid, ids } of outsideByGroup.values()) {
      const groupTriggerIds = new Set();
      for (const btn of groupRoot.querySelectorAll?.('[data-help]') || []) {
        const raw = String(btn.getAttribute?.('data-help') || '').trim();
        const resolved = helpMap.has(raw) ? raw : controlToHelpId[raw] || null;
        if (resolved) groupTriggerIds.add(resolved);
      }
      // Sibling sub-toolbars (e.g. #vel-frame-row, #vel-shape-row, #vel-boost-toolbar) inside a subtab panel
      // inherit ONLY a dedicated `.rm-help-group-head` trigger whose exact helpId matches and sits directly in the parent container.
      const parentPanel = groupRoot?.parentElement;
      if (parentPanel && parentPanel !== panelEl) {
        for (const btn of parentPanel.querySelectorAll?.('.rm-help-group-head [data-help]') || []) {
          const headParent = btn.parentElement?.parentElement;
          if (headParent !== parentPanel) continue;
          const raw = String(btn.getAttribute?.('data-help') || '').trim();
          const resolved = helpMap.has(raw) ? raw : controlToHelpId[raw] || null;
          if (resolved) groupTriggerIds.add(resolved);
        }
      }
      // Viewport canvases outside cards may share the workspace-root trigger ONLY when their exact helpId is exposed on the workspace panel
      const onlyCanvases = ids.every((cid) => cid.endsWith('-canvas'));
      const covered = groupTriggerIds.has(hid) || (onlyCanvases && exposedHelpIds.has(hid));
      if (!covered) {
        wsUncoveredControls.push({ scope: 'outside-card', group: groupRoot?.id || 'root', helpId: hid, controlIds: ids });
        uncoveredControlGroups.push({ workspace: wsId, scope: 'outside-card', group: groupRoot?.id || 'root', helpId: hid, controlIds: ids });
      }
    }

    byWorkspace[wsId] = {
      renderedTriggerCount: triggers.length,
      uniqueHelpIdsExposed: exposedHelpIds.size,
      totalEntries: wsEntries.length,
      orphaned: wsOrphaned,
      shadowedCards: wsShadowedCards,
      uncoveredControls: wsUncoveredControls,
    };
  }

  return {
    ok:
      invalidTriggerIds.length === 0 &&
      duplicateTriggers.length === 0 &&
      orphanedRegistryEntries.length === 0 &&
      shadowedMultiEntryCards.length === 0 &&
      uncoveredControlGroups.length === 0,
    invalidTriggerIds,
    duplicateTriggers,
    orphanedRegistryEntries,
    shadowedMultiEntryCards,
    uncoveredControlGroups,
    byWorkspace,
  };
}

/**
 * Stage 2 — Explicit Tutorial & Walkthrough Target Validator.
 * Verifies every help entry stepTarget and discovery experiment guidedStep declares either
 * an explicit existing same-workspace `targetControlId` or explicit `targetControlId: null`.
 * Never infers targets from array indices, DOM order, or card-level fallbacks.
 */
export function validateTutorialTargets({
  helpEntries = HELP_ENTRIES,
  experiments = DISCOVERY_EXPERIMENTS,
  controlIdsByWorkspace = null,
} = {}) {
  const missingStepTargets = [];
  const lengthMismatches = [];
  const duplicateStepIds = [];
  const invalidTargetIds = [];
  const wrongWorkspaceTargets = [];
  const byWorkspace = {};

  const ownerByControlId = new Map();
  if (controlIdsByWorkspace && typeof controlIdsByWorkspace === 'object') {
    for (const [ws, ids] of Object.entries(controlIdsByWorkspace)) {
      for (const cid of ids || []) {
        if (!ownerByControlId.has(cid)) ownerByControlId.set(cid, new Set());
        ownerByControlId.get(cid).add(ws);
      }
    }
  }

  let helpStepsTotal = 0;
  let helpExplicitTargetSteps = 0;
  let helpNoTargetSteps = 0;
  let experimentStepsTotal = 0;
  let experimentExplicitTargetSteps = 0;
  let experimentNoTargetSteps = 0;

  const ensureWs = (ws) => {
    if (!byWorkspace[ws]) {
      byWorkspace[ws] = { totalSteps: 0, explicitTargets: 0, noTargetSteps: 0, issues: 0 };
    }
    return byWorkspace[ws];
  };

  const checkTarget = ({ source, id, stepId, expectedWs, step }) => {
    const wsStat = ensureWs(expectedWs);
    wsStat.totalSteps += 1;
    const hasKey = step && Object.prototype.hasOwnProperty.call(step, 'targetControlId');
    if (!hasKey) {
      missingStepTargets.push({ source, id, stepId, reason: 'Missing explicit targetControlId key' });
      wsStat.issues += 1;
      return false;
    }
    const tid = step.targetControlId;
    if (tid === null) {
      wsStat.noTargetSteps += 1;
      return 'no-target';
    }
    if (typeof tid !== 'string' || !tid.trim()) {
      missingStepTargets.push({ source, id, stepId, reason: `Invalid targetControlId value: ${String(tid)}` });
      wsStat.issues += 1;
      return false;
    }
    wsStat.explicitTargets += 1;
    if (ownerByControlId.size > 0) {
      const owners = ownerByControlId.get(tid);
      if (!owners || owners.size === 0) {
        invalidTargetIds.push({ source, id, stepId, workspace: expectedWs, targetControlId: tid });
        wsStat.issues += 1;
        return false;
      }
      if (!owners.has(expectedWs)) {
        wrongWorkspaceTargets.push({
          source,
          id,
          stepId,
          expectedWorkspace: expectedWs,
          actualWorkspaces: [...owners].sort(),
          targetControlId: tid,
        });
        wsStat.issues += 1;
        return false;
      }
    }
    return 'explicit';
  };

  for (const entry of helpEntries || []) {
    const stepsLen = Array.isArray(entry.steps) ? entry.steps.length : 0;
    const targets = Array.isArray(entry.stepTargets) ? entry.stepTargets : null;
    if (!targets || targets.length !== stepsLen) {
      lengthMismatches.push({
        source: 'help',
        id: entry.id,
        expected: stepsLen,
        actual: targets ? targets.length : 0,
      });
      ensureWs(entry.workspace).issues += 1;
      continue;
    }
    const seen = new Set();
    for (const st of targets) {
      helpStepsTotal += 1;
      if (!st?.id || typeof st.id !== 'string') {
        missingStepTargets.push({ source: 'help', id: entry.id, stepId: null, reason: 'Missing stepTarget id' });
        ensureWs(entry.workspace).issues += 1;
        continue;
      }
      if (seen.has(st.id)) {
        duplicateStepIds.push({ source: 'help', id: entry.id, stepId: st.id });
        ensureWs(entry.workspace).issues += 1;
      }
      seen.add(st.id);
      const outcome = checkTarget({
        source: 'help',
        id: entry.id,
        stepId: st.id,
        expectedWs: st.workspace || entry.workspace,
        step: st,
      });
      if (outcome === 'explicit') helpExplicitTargetSteps += 1;
      else if (outcome === 'no-target') helpNoTargetSteps += 1;
    }
  }

  for (const exp of experiments || []) {
    const seen = new Set();
    for (const gs of exp.guidedSteps || []) {
      experimentStepsTotal += 1;
      if (!gs?.id || typeof gs.id !== 'string') {
        missingStepTargets.push({ source: 'experiment', id: exp.id, stepId: null, reason: 'Missing guidedStep id' });
        ensureWs(exp.workspace).issues += 1;
        continue;
      }
      if (seen.has(gs.id)) {
        duplicateStepIds.push({ source: 'experiment', id: exp.id, stepId: gs.id });
        ensureWs(exp.workspace).issues += 1;
      }
      seen.add(gs.id);
      const outcome = checkTarget({
        source: 'experiment',
        id: exp.id,
        stepId: gs.id,
        expectedWs: gs.workspace || exp.workspace,
        step: gs,
      });
      if (outcome === 'explicit') experimentExplicitTargetSteps += 1;
      else if (outcome === 'no-target') experimentNoTargetSteps += 1;
    }
  }

  return {
    ok:
      missingStepTargets.length === 0 &&
      lengthMismatches.length === 0 &&
      duplicateStepIds.length === 0 &&
      invalidTargetIds.length === 0 &&
      wrongWorkspaceTargets.length === 0,
    counts: {
      helpStepsTotal,
      helpExplicitTargetSteps,
      helpNoTargetSteps,
      experimentStepsTotal,
      experimentExplicitTargetSteps,
      experimentNoTargetSteps,
      totalStepsAudited: helpStepsTotal + experimentStepsTotal,
      totalExplicitTargets: helpExplicitTargetSteps + experimentExplicitTargetSteps,
      totalNoTargetSteps: helpNoTargetSteps + experimentNoTargetSteps,
    },
    missingStepTargets,
    lengthMismatches,
    duplicateStepIds,
    invalidTargetIds,
    wrongWorkspaceTargets,
    byWorkspace,
  };
}
