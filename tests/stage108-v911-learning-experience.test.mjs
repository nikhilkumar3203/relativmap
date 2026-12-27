import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  HELP_ENTRIES,
  HELP_BY_ID,
  SCIENTIFIC_GLOSSARY,
  GLOSSARY_BY_ID,
  resolveContextualHelp,
} from '../core/learning/help-catalog.js';
import { TUTORIAL_SPECS, TUTORIAL_BY_ID } from '../core/learning/tutorial-specs.js';
import {
  createLearningPreferencesManager,
  LEARNING_DEPTHS,
} from '../core/learning/learning-preferences.js';
import {
  validateHelpRegistry,
  searchLearningIndex,
} from '../core/learning/help-registry.js';
import { WORKSPACES } from '../core/bus.js';
import { MANUAL_CHAPTERS } from '../ui/manual-content.js';
import { mountHelpUI } from '../ui/help-ui.js';
import { mountTutorialEngine } from '../ui/tutorial-engine.js';
import { mountDiscoverAndWelcome } from '../ui/discover-view.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 4A: Beginner, Balanced & Advanced learning modes are genuinely distinct and scientifically consistent across all 53 entries', () => {
  const reg = validateHelpRegistry({ manualChapters: MANUAL_CHAPTERS });
  assert.equal(reg.valid, true, `Registry validation errors: ${reg.errors.join('; ')}`);
  assert.equal(reg.counts.glossaryTerms, 30);

  const uniquePurposes = new Set(HELP_ENTRIES.map((e) => e.purpose));
  assert.equal(uniquePurposes.size, HELP_ENTRIES.length, 'Each help entry must have a distinct, specific purpose');

  const coveredWorkspaces = new Set();
  for (const entry of HELP_ENTRIES) {
    coveredWorkspaces.add(entry.workspace);
    const beg = resolveContextualHelp(entry.id, {}, LEARNING_DEPTHS.BEGINNER);
    const bal = resolveContextualHelp(entry.id, {}, LEARNING_DEPTHS.BALANCED);
    const adv = resolveContextualHelp(entry.id, {}, LEARNING_DEPTHS.ADVANCED);

    assert.notEqual(beg.whyText, bal.whyText, `${entry.id}: Beginner vs Balanced whyText must differ`);
    assert.notEqual(bal.whyText, adv.whyText, `${entry.id}: Balanced vs Advanced whyText must differ`);
    assert.notEqual(beg.whyText, adv.whyText, `${entry.id}: Beginner vs Advanced whyText must differ`);

    assert.notEqual(beg.depthModeLabel, bal.depthModeLabel);
    assert.notEqual(bal.depthModeLabel, adv.depthModeLabel);
    assert.notEqual(beg.learningFocus, bal.learningFocus);
    assert.notEqual(bal.learningFocus, adv.learningFocus);
    assert.notDeepEqual(beg.sectionOrder, bal.sectionOrder);
    assert.notDeepEqual(bal.sectionOrder, adv.sectionOrder);

    // Pedagogical visibility gates
    assert.equal(beg.showEquationInitially, false, `${entry.id}: Beginner must keep equations optional`);
    assert.equal(beg.showAdvancedDefault, false);
    assert.equal(bal.showEquationInitially, Boolean(entry.equation));
    assert.equal(bal.showAdvancedDefault, false);
    assert.equal(adv.showEquationInitially, true);
    assert.equal(adv.showAdvancedDefault, true);
    assert.equal(adv.showScienceExpandedByDefault, true);
    assert.ok(adv.technicalNotes.includes(beg.accuracyClass), `${entry.id}: Advanced technicalNotes must state accuracy tier`);

    // Scientific facts & validity class MUST stay identical across all 3 depths
    assert.equal(beg.accuracyClass, bal.accuracyClass);
    assert.equal(bal.accuracyClass, adv.accuracyClass);
    assert.equal(beg.equation, bal.equation);
    assert.equal(bal.equation, adv.equation);
    assert.deepEqual(beg.variables, adv.variables);
    assert.deepEqual(beg.assumptions, adv.assumptions);
    assert.deepEqual(beg.limitations, adv.limitations);
    assert.equal(beg.scientificSummary, adv.scientificSummary);

    // Visual/hypothetical honesty reminders
    if (entry.accuracyClass === 'EDUCATIONAL_VISUAL' || entry.accuracyClass === 'HYPOTHETICAL') {
      assert.ok(beg.visualNote.length > 20, `${entry.id}: must expose visual/hypothetical reminder`);
      assert.ok(beg.whyText.includes(beg.visualNote));
    }
  }

  for (const ws of WORKSPACES) {
    assert.ok(coveredWorkspaces.has(ws), `Workspace ${ws} missing help entries`);
  }

  // Stage 2 follow-up prose accuracy fix: gravity.lensing.lab step 0
  assert.doesNotMatch(HELP_BY_ID['gravity.lensing.lab'].steps[0], /Source Offset slider/i);
  assert.match(HELP_BY_ID['gravity.lensing.lab'].steps[0], /Align Einstein Ring/i);
});

test('Stage 4B: Help Sheet DOM renders beginner-first layout, optional math, visual notes, key terms, and expanded Advanced technicals', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/);
    document.body.innerHTML = bodyMatch[1];

    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
    const learningPrefs = createLearningPreferencesManager(memStore);
    const helpUI = mountHelpUI({
      sheetEl: document.getElementById('rm-help-sheet'),
      walkthroughBarEl: document.getElementById('rm-walkthrough-bar'),
      learningPrefs,
      getLiveContextForWorkspace: () => ({}),
      onOpenTutorial() {},
      onOpenManual() {},
      onNavigateWorkspace() {},
      onNavigateSubtab() {},
      onExplainKey() {},
      showToast() {},
    });

    const body = document.getElementById('rm-help-body');

    // Beginner on EDUCATIONAL_VISUAL entry (velocity.lightclock.lab)
    learningPrefs.setDepth(LEARNING_DEPTHS.BEGINNER);
    helpUI.openHelp('velocity.lightclock.lab');
    assert.ok(body.querySelector('.rm-help-depth-banner[data-help-depth-mode="beginner"]'));
    assert.ok(body.querySelector('.rm-help-visual-note'), 'Beginner must show visual-model reminder on Light Clock');
    assert.ok(body.querySelector('[data-sec="purpose"]'));
    assert.ok(body.querySelector('[data-sec="steps"]'));
    assert.ok(body.querySelector('[data-sec="observe"]'));
    assert.ok(body.querySelector('[data-sec="terms"] .rm-help-term-row'), 'Beginner must surface plain Key Terms');
    const mathOpt = body.querySelector('details[data-sec="math-optional"]');
    assert.ok(mathOpt, 'Beginner must tuck math into optional collapsed <details>');
    assert.equal(Boolean(mathOpt.hasAttribute('open')), false);
    // Verify Beginner-first ordering via rendered section headers
    const begHtml = body.querySelectorAll('[data-sec]').map((el) => el.getAttribute('data-sec'));
    assert.deepEqual(begHtml, ['purpose', 'steps', 'observe', 'why', 'terms', 'limits', 'math-optional']);

    // Balanced on HYPOTHETICAL entry (transit.voyages.lab)
    learningPrefs.setDepth(LEARNING_DEPTHS.BALANCED);
    helpUI.openHelp('transit.voyages.lab');
    assert.ok(body.querySelector('.rm-help-depth-banner[data-help-depth-mode="balanced"]'));
    assert.ok(body.querySelector('[data-sec="why"] .rm-help-eq'), 'Balanced must show core equation inline');
    assert.ok(body.querySelector('.rm-help-visual-note'), 'Balanced must show hypothetical scenario note');
    const balDet = body.querySelector('details[data-sec="details"]');
    assert.ok(balDet && !balDet.hasAttribute('open'));
    const balOrder = body.querySelectorAll('[data-sec]').map((el) => el.getAttribute('data-sec'));
    assert.deepEqual(balOrder, ['purpose', 'uses', 'steps', 'observe', 'why', 'limits', 'details']);

    // Advanced on EXACT_MODEL entry (atlas.gps.drift)
    learningPrefs.setDepth(LEARNING_DEPTHS.ADVANCED);
    helpUI.openHelp('atlas.gps.drift');
    assert.ok(body.querySelector('.rm-help-depth-banner[data-help-depth-mode="advanced"]'));
    assert.ok(body.querySelector('[data-sec="technical"] .rm-help-eq'), 'Advanced must lead with technical formulation & equation');
    assert.match(body.querySelector('[data-sec="limits"]').textContent, /Does NOT Represent/i);
    const advTerms = body.querySelector('details[data-sec="terms"]');
    assert.ok(advTerms && advTerms.hasAttribute('open'), 'Advanced must expand Technical Glossary by default');
    assert.ok(advTerms.textContent.includes('4.4647'), 'Advanced glossary must expose technical GPS calibration detail');
    const advOrder = body.querySelectorAll('[data-sec]').map((el) => el.getAttribute('data-sec'));
    assert.deepEqual(advOrder, ['technical', 'limits', 'steps', 'why', 'terms']);
    helpUI.closeHelp();
  });
});

test('Stage 4C: All 14 interactive tutorials provide objective, conclusion, and working exploreNext navigation', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/);
    document.body.innerHTML = bodyMatch[1];

    const engine = createRelativEngine(loadDataBundleFromDisk());
    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
    const learningPrefs = createLearningPreferencesManager(memStore);
    const openedHelps = [];

    const tutCtrl = mountTutorialEngine({
      dialogEl: document.getElementById('rm-tutorial-dialog'),
      engine,
      learningPrefs,
      onCaptureWorkspace: () => null,
      onApplyToWorkspace() {},
      onRestoreWorkspace: () => false,
      onOpenHelp: (hid) => openedHelps.push(hid),
      showToast() {},
    });

    assert.equal(TUTORIAL_SPECS.length, 14);
    for (const spec of TUTORIAL_SPECS) {
      assert.ok(spec.objective && spec.objective.length > 20, `${spec.id} missing objective`);
      assert.ok(spec.conclusion && spec.conclusion.length > 20, `${spec.id} missing conclusion`);
      assert.ok(Array.isArray(spec.exploreNext) && spec.exploreNext.length >= 1, `${spec.id} missing exploreNext`);

      tutCtrl.openTutorial(spec.id);
      const goalEl = document.querySelector('#rm-tutorial-dialog .rm-tut-goal');
      assert.ok(goalEl && goalEl.textContent.includes(spec.objective), `${spec.id}: step 0 must show Goal`);
      assert.equal(document.querySelector('#rm-tutorial-dialog .rm-tut-takeaway'), null, `${spec.id}: step 0 should not spoil final takeaway`);

      const lastDot = document.querySelector(`#rm-tut-dots [data-tut-step="${spec.steps.length - 1}"]`);
      lastDot.click();
      const takeEl = document.querySelector('#rm-tutorial-dialog .rm-tut-takeaway');
      assert.ok(takeEl && takeEl.textContent.includes(spec.conclusion), `${spec.id}: final step must show Takeaway`);
    }

    // Clicking exploreNext with tutorialId transitions cleanly; helpId invokes onOpenHelp
    tutCtrl.openTutorial('atlas.gps-clock');
    document.querySelector('#rm-tut-dots [data-tut-step="3"]').click();
    const nextLinks = document.querySelectorAll('#rm-tutorial-dialog [data-tut-next-link]');
    assert.equal(nextLinks.length, 2);
    // Index 1 is tutorialId: gravity.gravitational-dilation
    nextLinks[1].click();
    assert.equal(tutCtrl.getActiveTutorialId(), 'gravity.gravitational-dilation');
    // Index 0 on gravity.gravitational-dilation is helpId: gravity.ladder.controls
    document.querySelector('#rm-tut-dots [data-tut-step="2"]').click();
    document.querySelectorAll('#rm-tutorial-dialog [data-tut-next-link]')[0].click();
    assert.equal(openedHelps[0], 'gravity.ladder.controls');
    assert.ok(TUTORIAL_BY_ID['gravity.gravitational-dilation']);
  });
});

test('Stage 4D: Discovery Centre offline glossary search, depth-adapted concept cards, workspace filtering & zero dead-end links', async () => {
  // Pure search index checks across all 8 domains
  for (const [query, expectedGlossaryId] of [
    ['wgs84', 'wgs84-ellipsoid'],
    ['terrell', 'terrell-penrose'],
    ['shapiro', 'shapiro-delay'],
    ['etherington', 'da-dl-duality'],
    ['parallax', 'stellar-parallax'],
    ['tdb', 'tdb-time-standards'],
    ['cancellation', 'ieee754-cancellation'],
  ]) {
    const hits = searchLearningIndex(query, { manualChapters: MANUAL_CHAPTERS });
    const gHit = hits.find((h) => h.kind === 'glossary' && h.action?.glossaryId === expectedGlossaryId);
    assert.ok(gHit, `Expected glossary hit "${expectedGlossaryId}" for query "${query}"`);
    assert.equal(gHit.badge, 'CONCEPT');
    assert.ok(HELP_BY_ID[gHit.action.helpId], `Glossary hit "${expectedGlossaryId}" helpId must exist`);
  }

  for (const g of SCIENTIFIC_GLOSSARY) {
    assert.ok(HELP_BY_ID[g.helpId], `Dead helpId ${g.helpId} on glossary ${g.id}`);
    if (g.tutorialId) assert.ok(TUTORIAL_BY_ID[g.tutorialId], `Dead tutorialId ${g.tutorialId} on glossary ${g.id}`);
    for (const rel of g.relatedTerms || []) {
      assert.ok(GLOSSARY_BY_ID[rel], `Dead relatedTerm ${rel} on glossary ${g.id}`);
    }
  }

  await withMockDom({ rootDir: ROOT }, async ({ document, localStorage }) => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<!-- Self-hosted/);
    document.body.innerHTML = bodyMatch[1];

    const memStore = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
    const learningPrefs = createLearningPreferencesManager(memStore);
    const openedHelps = [];
    const navs = [];

    const discoverView = mountDiscoverAndWelcome({
      welcomeDialogEl: document.getElementById('rm-welcome-dialog'),
      discoverDialogEl: document.getElementById('rm-discover-dialog'),
      discoverOpenBtn: document.getElementById('discover-open-btn'),
      learningPrefs,
      manualChapters: MANUAL_CHAPTERS,
      tutorialController: { hasUndoSnapshot: () => false, openTutorial() {} },
      helpUI: { openHelp: (id) => openedHelps.push(id), startWalkthrough() {} },
      onLaunchExperiment() {},
      onNavigateWorkspace: (ws) => navs.push(ws),
      onOpenManual() {},
      showToast() {},
    });

    // Beginner vs Advanced glossary concept copy inside Discovery Centre
    learningPrefs.setDepth(LEARNING_DEPTHS.BEGINNER);
    discoverView.openDiscover();
    const begCards = document.querySelectorAll('#rm-disc-results .rm-disc-concept-card');
    assert.equal(begCards.length, SCIENTIFIC_GLOSSARY.length);
    assert.ok(begCards.some((c) => c.textContent.includes('bumpy gravity surface')));

    learningPrefs.setDepth(LEARNING_DEPTHS.ADVANCED);
    discoverView.openDiscover();
    const advCards = document.querySelectorAll('#rm-disc-results .rm-disc-concept-card');
    assert.ok(advCards.some((c) => c.textContent.includes('W₀ = 6.26368534')));

    // Workspace filter narrows concept cards cleanly
    const wsSel = document.getElementById('rm-disc-ws-filter');
    wsSel.value = 'verify';
    wsSel.dispatchEvent({ type: 'change' });
    const verCards = document.querySelectorAll('#rm-disc-results .rm-disc-concept-card');
    assert.equal(verCards.length, 1);
    assert.match(verCards[0].textContent, /IEEE-754 Cancellation/);

    // Clicking glossary search action navigates & opens linked help entry
    wsSel.value = 'all';
    wsSel.dispatchEvent({ type: 'change' });
    discoverView.openDiscover({ query: 'shapiro' });
    const openBtn = document.querySelectorAll('#rm-disc-results [data-search-act]').find((b) =>
      String(b.getAttribute('data-search-act')).includes('"type":"glossary"'),
    );
    assert.ok(openBtn, 'Expected clickable glossary search hit button');
    openBtn.click();
    assert.equal(navs.at(-1), 'transit');
    assert.equal(openedHelps.at(-1), 'transit.shapiro.ping');
  });
});
