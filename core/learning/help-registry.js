/**
 * RelativMap v9.1.0 — Unified Help Registry Validation, Coverage Auditor & Deterministic Search Index.
 * Zero DOM/browser tokens; tests validate uniqueness, references, equation safety, and control coverage.
 */

import { HELP_ENTRIES, HELP_BY_ID, CONTROL_TO_HELP_ID, COVERAGE_EXCLUSIONS } from './help-catalog.js';
import { TUTORIAL_SPECS, TUTORIAL_BY_ID } from './tutorial-specs.js';
import { DISCOVERY_EXPERIMENTS, DISCOVERY_CATEGORIES, WORKSPACE_OVERVIEW_CARDS } from './discovery-catalog.js';
import { WORKSPACES } from '../bus.js';
import { ACCURACY_TIERS } from '../accuracy.js';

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
  manualChapters = [],
} = {}) {
  const errors = [];
  const seenHelpIds = new Set();
  const seenTutorialIds = new Set();
  const seenExpIds = new Set();
  const manualIds = new Set(manualChapters.map((c) => c.id));
  const tutMap = new Map(tutorialSpecs.map((t) => [t.id, t]));
  const helpMap = new Map(helpEntries.map((h) => [h.id, h]));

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
