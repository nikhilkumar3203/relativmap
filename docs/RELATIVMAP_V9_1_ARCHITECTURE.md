# RelativMap v9.1.0 — Interactive Learning, Contextual Help & Scientific Discovery Architecture

- **Release Target:** `v9.1.0` (Android `versionCode: 90100`)
- **Baseline:** `v9.0.1` (`840ad5f360b081cecc555692aad07e0231c570e2`, Android `versionCode 90001`)
- **Runtime Dependencies:** `0` external packages, `0` network calls, `0` CDN assets

---

## 1. Architectural Separation (`core/` vs `render/` vs `ui/`)

Every domain concern remains strictly partitioned:

1. **`core/learning/` (100% DOM-Free, Node & WebView Safe)**
   - [`core/learning/learning-preferences.js`](../core/learning/learning-preferences.js): Persists learning depth (`beginner`, `balanced`, `advanced`), first-run onboarding state (`shouldShowWelcome()`), completed experiments, and completed tutorials cleanly via injected `storageAdapter`.
   - [`core/learning/help-catalog-earth-rel.js`](../core/learning/help-catalog-earth-rel.js) & [`core/learning/help-catalog-cosmos-ver.js`](../core/learning/help-catalog-cosmos-ver.js): Source-verified contextual help definitions covering all 8 workspaces (`53` frozen entries, mode-aware `contexts` overrides, explicit assumptions/limitations, equations + variables).
   - [`core/learning/help-catalog.js`](../core/learning/help-catalog.js): Combines catalogs, maps `CONTROL_TO_HELP_ID` (`480` IDs), documents explicit `COVERAGE_EXCLUSIONS` (`61` chrome/shared IDs), and exports `resolveContextualHelp(idOrControlId, liveCtx, depth)`.
   - [`core/learning/discovery-catalog.js`](../core/learning/discovery-catalog.js): Exports `WORKSPACE_OVERVIEW_CARDS` (`8`), `DISCOVERY_CATEGORIES` (`10`), `DISCOVERY_EXPERIMENTS` (`16` across `Beginner`/`Intermediate`/`Advanced`), and `explainScienceResult(...)`.
   - [`core/learning/tutorial-specs.js`](../core/learning/tutorial-specs.js): Defines `14` interactive 2D tutorials (`TUTORIAL_SPECS`) whose `computeFrame(params, stepIdx, engine)` functions call live physics modules inside `engine.gr`, `engine.sr`, `engine.cosmology`, `engine.journeys`, `engine.lensing`, `engine.geo`, `engine.verify`, plus safe reversible `applyPayload(params, engine)`.
   - [`core/learning/help-registry.js`](../core/learning/help-registry.js): Exports `validateHelpRegistry()`, `auditControlCoverage()`, and deterministic local `searchLearningIndex()`.
   - [`core/workspace-backup.js`](../core/workspace-backup.js): Preserves sanitized `learningPreferences` across full JSON workspace backup/restore round-trips.

2. **`render/` (Hardware-Agnostic Canvas 2D Tutorial Drawing)**
   - [`render/tutorial-canvas.js`](../render/tutorial-canvas.js): Zero-`rAF` on-demand Canvas 2D renderer covering all 14 `diagramKind` models, reusing `drawFittedText` and `drawSplitHeader` from [`render/visual-engine.js`](../render/visual-engine.js) so phone canvases (`338×176` / `338×150`) never clip text.

3. **`ui/` (Non-Destructive Modal & Walkthrough Experience)**
   - [`ui/help-ui.js`](../ui/help-ui.js): Universal `#rm-help-sheet` progressive disclosure modal (`Beginner | Balanced | Advanced`), `#rm-walkthrough-bar` non-trapping floating guide bar + `.rm-help-highlight` target highlight ring, and `.rm-help-q` / `.rm-explain-btn` delegated + direct event handling.
   - [`ui/tutorial-engine.js`](../ui/tutorial-engine.js): Safe sandbox Preview inside `#rm-tutorial-dialog` paired with snapshot-backed **Try in Live Workspace** and 1-tap **Undo Last Apply**.
   - [`ui/discover-view.js`](../ui/discover-view.js): Manages first-run `#rm-welcome-dialog` (skippable & replayable) and `#rm-discover-dialog` (offline search + 10 categories + 16 guided experiments + 8 workspace cards).
   - [`ui/badges.js`](../ui/badges.js): Extends `createInspectorController` with `openPlainExplanation(...)` supporting axis & legend guides and `"What This Does NOT Imply"` honesty blocks.
   - [`ui/workspace-learning-wiring.js`](../ui/workspace-learning-wiring.js): Central non-duplicative wiring layer attaching `?` and `Explain` triggers data-driven across all 8 panels, resolving live active modes (Optical vs Ruler, 3D Well vs Shadow, Sky Sphere vs HR Diagram, Free-Flight vs Orbit, True 1:1 vs Enhanced), and capturing/restoring snapshots.
   - [`ui/manual-content.js`](../ui/manual-content.js) & [`ui/manual-view.js`](../ui/manual-view.js): Bidirectional links (`? Guide`, `2D Tutorial`, `Try Experiment`) embedded directly inside `MANUAL_CHAPTERS` chapters.

---

## 2. Experiment Preservation Guarantees

- Opening `#rm-help-sheet` or switching `Beginner / Balanced / Advanced` never mutates `engine.bus`, slider values, or running simulations.
- Previewing sliders/toggles inside `#rm-tutorial-dialog` runs exclusively inside isolated modal state until the user explicitly taps **Try in Live Workspace**, which snapshots pre-transfer state for instant reversal via **Undo Last Apply**.
- Guided walkthroughs (`#rm-walkthrough-bar`) render above `.tabbar` without backdrops or viewport overlays so controls stay directly interactive.
