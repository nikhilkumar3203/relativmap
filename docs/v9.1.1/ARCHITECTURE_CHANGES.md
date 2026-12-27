# RelativMap v9.1.1 — Architecture Changes (vs v9.1.0)

No new runtime `.js` files were added in v9.1.1 — offline staging remains **`162` files** and zero external runtime dependencies were introduced. All hardening evolved cleanly inside the existing modular architecture:

| Layer / File | Architectural Change | Stage |
| --- | --- | --- |
| `core/learning/help-catalog.js` | Added deep-frozen `SCIENTIFIC_GLOSSARY` (30 terms), `GLOSSARY_BY_ID`, `matchGlossaryTermsForEntry()`, and upgraded `resolveContextualHelp()` with structurally distinct Beginner / Balanced / Advanced pedagogical payloads, `sectionOrder`, `visualNote`, `limitationsHeader`, and `technicalNotes`. | 4 |
| `core/learning/help-catalog-earth-rel.js` & `help-catalog-cosmos-ver.js` | Added explicit `stepTargets` on all 53 entries (140 steps); moved `tf-reset-target` to `timeflow.time.ephemeris`; added `practicalUses` on 4 entries; corrected ISS `−28.5` → `−24.64 μs/d` and `gravity.lensing.lab` step 0 button wording. | 1, 2, 4 |
| `core/learning/discovery-catalog.js` | Added `EXPLAIN_PROVENANCE`, `EXPLAIN_PROVENANCE_META`, immutable `createExplainContext()`, extended `explainScienceResult()`; added explicit `id` + `targetControlId` on all 16 experiments (33 steps) and fixed 3 semantic mismatches. | 2, 3 |
| `core/learning/tutorial-specs.js` | Enriched all 14 `TUTORIAL_SPECS` with `objective`, `conclusion`, and validated `exploreNext`; fixed stale ISS `−28.5` → `−24.64 μs/d`. | 2, 4 |
| `core/learning/help-registry.js` | Added `SECONDARY_SHORTCUT_CONTROLS`, `auditRenderedHelpTriggers()` (Tier C), `validateTutorialTargets()`, glossary & tutorial metadata checks in `validateHelpRegistry()`, and `kind: 'glossary'` (`badge: 'CONCEPT'`) indexing in `searchLearningIndex()`. | 1, 2, 4 |
| `ui/workspace-learning-wiring.js` | Added `GROUP_HELP_ANCHORS`; rewrote `buildWorkspaceExplanation()` strictly around live `view.getExplainContext()` with cross-workspace & stale-revision rejection and honest `GENERAL_CONCEPT` fallbacks; added direct `onExplainKey` option + real `CustomEvent` dispatch fix. | 1, 3, 5 |
| `ui/help-ui.js` | Removed positional `controlIds[idx]` targeting; added `buildWalkthroughStepsFromEntry()`, workspace-scoped `highlightControl()`, ancestor `<details>` auto-expand, `.rm-walk-warn`, depth-specific `renderHelpSheet()` DOM layouts, `WeakSet` idempotency, stale cross-workspace sheet closure, walkthrough pause/resume in `onWorkspaceActivated()`, and `dispose()`. | 1, 2, 4, 5 |
| `ui/tutorial-engine.js` | Removed silent `TUTORIAL_SPECS[0]` fallback; validated `relatedHelpIds` against `HELP_BY_ID`; rendered `Goal`/`Takeaway`/`Explore Next` in `.rm-tut-learn-meta`; added `dispose()`. | 2, 4, 5 |
| `ui/discover-view.js` | Added workspace-filtered, depth-adapted `Key Concepts & Offline Glossary` cards, related-concept jump chips, `act.type === 'glossary'` routing, and `dispose()`. | 4, 5 |
| `ui/badges.js` | Rendered `.rm-explain-prov` provenance pills, `Why No Active Result Is Shown`, `Active Values` chips, and `Explore Further` guidance inside Result Explainer modal. | 3 |
| `ui/app.js` | Wired `helpUI.onWorkspaceActivated()`, direct `onExplainKey: triggerExplain`, `workspaceHistory` + `closeTopOpenDialog()` + `navigateBack()` + `popstate`, and `visualViewport` / `resize` / `orientationchange` `--rm-vvh` sync. | 2, 5 |
| `ui/*-view.js`, `ui/exploration-controls.js`, `ui/moon-system-explorer.js` | Added `explainRev` + `getExplainContext()` on all 8 views, removed fake `last*Snap || { ... }` fallbacks, added dynamic inline `?` triggers (`transit.saved.runs`, `timeflow.explorer.camera`, `timeflow.moons.explorer`), and added explicit pill button IDs (`atlas-proj-*`, `atlas-layer-*`, `cos-drange-*`, `cos-line-*`). | 1, 2, 3 |
| `css/layout.css` | Added `.rm-help-q--inline`, `.rm-help-group-head`, `.rm-walk-warn`, highlight `scroll-margin`, `.rm-explain-prov*`, Stage 4 learning styles, and Stage 5 mobile WebView hardening (`body:has(dialog[open])`, `overscroll-behavior: contain`, `--rm-vvh`, wrapping search row, `max-width: 480px` 1-col grids, `max-height: 540px` landscape/keyboard rules, `max-height: 36dvh` walkthrough bar). | 1–5 |
| `sw.js` | Added `ignoreSearch: true` cache lookup fallback + `503 Offline` catch; bumped `CACHE_VERSION` to `relativmap-v9.1.1-release`. | 5, 6 |
| `package.json`, `index.html`, `ui/manual-content.js`, `README.md`, `RELEASE.md` | Synced version `9.1.1` (`versionCode 90101`), `MANUAL_VERSION = '9.1.1'`, and preserved historical lineage. | 6 |

## New Regression Test Suites (v9.1.1)
- `tests/stage105-v911-contextual-help.test.mjs` (4 tests)
- `tests/stage106-v911-tutorial-targets.test.mjs` (3 tests)
- `tests/stage107-v911-explainer-integrity.test.mjs` (3 tests)
- `tests/stage108-v911-learning-experience.test.mjs` (4 tests)
- `tests/stage109-v911-integration-mobile.test.mjs` (2 tests)
