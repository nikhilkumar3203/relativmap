# RelativMap v9.1.1 — Stage 4 Report: Learning Experience Refinement

- **Branch:** `feat/relativmap-9.1.1-hardening`
- **Base commit (Stage 3):** `b1f7efeb12ee023957186b5b3559a904f1986240` (`b1f7efe`)
- **Protected release tag:** `v9.1.0` @ `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b` (untouched; version numbers remain `9.1.0` / `90100` until Stage 6)
- **Commit message:** `stage 4: refine learning experience`
- **Environment:** Termux Android (ARM64), Node.js `v26.13.1`
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no `adb`/Chromium/Playwright available in this environment)

---

## 1. Objective & Scope

Refine progressive scientific learning across all 8 workspaces without altering scientific equations, inflating tutorial count, adding new runtime `.js` files, or beginning Stage 5:

1. Make **Beginner**, **Balanced**, and **Advanced** learning modes genuinely, structurally, and pedagogically distinct while keeping identical facts, equations, and `accuracyClass` classifications.
2. Reorder and structure `#rm-help-sheet` for beginner-first clarity, optional collapsed math for Beginners, explicit visual/hypothetical honesty reminders, visible core equations for Balanced, and expanded technical formulation + regime limits for Advanced.
3. Enrich all **14 existing `TUTORIAL_SPECS`** with explicit `objective`, `conclusion`, and `exploreNext` metadata rendered cleanly inside `#rm-tutorial-dialog`.
4. Add a pure offline **`SCIENTIFIC_GLOSSARY`** (30 terms covering all 8 workspaces) powering Beginner Key Terms inside `#rm-help-sheet`, unified offline search (`kind: 'glossary'`, `badge: 'CONCEPT'`), and browsable depth-adapted concept cards inside the Discovery Centre with zero dead-end links.
5. Close the minor Stage 2 prose inaccuracy in `gravity.lensing.lab` step 0 (`"or Source Offset slider"` → `"or tap Align Einstein Ring / Offset Double Image"`).

---

## 2. Modified & Added Files

| File | Role / Stage 4 Changes |
| --- | --- |
| `core/learning/help-catalog.js` | Added deep-frozen `SCIENTIFIC_GLOSSARY` (30 terms) & `GLOSSARY_BY_ID`, glossary matcher `matchGlossaryTermsForEntry()`, and upgraded `resolveContextualHelp()` with distinct Beginner / Balanced / Advanced fields (`depthModeLabel`, `learningFocus`, `sectionOrder`, `visualNote`, `keyTerms`, `limitationsHeader`, `technicalNotes`, `showEquationInitially`, `showVariablesInitially`, `showAssumptionsInitially`, `showAdvancedDefault`). |
| `core/learning/help-catalog-earth-rel.js` | Fixed `gravity.lensing.lab` step 0 wording (`"or Source Offset slider"` → `"or tap Align Einstein Ring / Offset Double Image"`). |
| `core/learning/tutorial-specs.js` | Added explicit `objective`, `conclusion`, and validated `exploreNext` destination arrays to all 14 tutorials (count unchanged at 14). |
| `core/learning/help-registry.js` | Imported `SCIENTIFIC_GLOSSARY`; extended `validateHelpRegistry()` to validate glossary links and tutorial `objective`/`conclusion`/`exploreNext`; indexed glossary entries inside `searchLearningIndex()` as `kind: 'glossary'`, `badge: 'CONCEPT'`. |
| `ui/help-ui.js` | Reworked `renderHelpSheet()` to render genuinely distinct DOM layouts and section orderings per depth mode, including `.rm-help-depth-banner`, `.rm-help-visual-note`, `.rm-help-terms`, optional collapsed math `<details>` for Beginner, inline equation for Balanced, and expanded technical formulation + regime limits + glossary for Advanced. |
| `ui/tutorial-engine.js` | Managed `.rm-tut-learn-meta` inside `.rm-tut-step-card` to render `Goal` (`objective`) on step 0 and `Takeaway` (`conclusion`) + clickable `[data-tut-next-link]` buttons (`exploreNext`) on the final step without altering existing `#rm-tut-*` selectors. |
| `ui/discover-view.js` | Added `Key Concepts & Offline Glossary` directory (filtered by workspace and adapted to Beginner/Balanced plain vs Advanced technical copy), clickable related-concept chips (`[data-d-concept-q]`), optional `2D Tutorial` buttons on glossary search hits, and `act.type === 'glossary'` handling in both direct and delegated search-action handlers. |
| `css/layout.css` | Added mobile-friendly styles for `.rm-help-depth-banner`, `.rm-help-visual-note`, `.rm-help-subh`, `.rm-help-terms`, `.rm-help-term-row`, `.rm-tut-learn-meta`, `.rm-tut-goal`, `.rm-tut-takeaway`, `.rm-disc-concept-card`, and `.rm-disc-term-rel`. |
| `tests/stage108-v911-learning-experience.test.mjs` | New 4-test regression suite covering Stage 4A–4D across all 53 help entries, 14 tutorials, 30 glossary terms, and all 8 workspaces. |

*Zero new runtime `.js` files were added; offline precache and `prepare-web.mjs` staging remain at `162` files.*

---

## 3. Pedagogical Distinction Across Learning Modes

| Aspect | Beginner | Balanced | Advanced |
| --- | --- | --- | --- |
| Banner focus | Plain language, numbered try-it steps, optional math | Intuition bridged to governing equations & units | Exact formulation, assumptions, regime limits |
| First sections | `purpose` → `steps` → `observe` → `why` → `terms` → `limits` | `purpose` → `uses` → `steps` → `observe` → `why` (+ eq) → `limits` | `technical` (+ eq/vars) → `limits` → `steps` → `why` → `terms` |
| Equations initially shown | **No** (tucked in collapsed `math-optional` `<details>`) | **Yes** (inline inside `why`) | **Yes** (leads section 1) |
| Key Terms copy | Plain everyday wording | Plain wording inside collapsed details | Technical wording, expanded by default |
| Visual / Hypothetical note | Explicit `.rm-help-visual-note` reminder | Explicit `.rm-help-visual-note` reminder | Explicit `.rm-help-visual-note` reminder |
| Scientific facts & `accuracyClass` | Identical | Identical | Identical |

---

## 4. Verification Results

Commands executed cleanly on `feat/relativmap-9.1.1-hardening`:

- Syntax checks (`node --check` on all 7 modified JS files + `tests/stage108-v911-learning-experience.test.mjs`): **0 errors**
- Focused suites (`stage104`, `stage105`, `stage106`, `stage107`, `stage108`, `pwa-assets`): **22/22 passed** (after updating `stage108` test fixture from `EXACT_MODEL` `gravity.spacetime.flamm` to `EDUCATIONAL_VISUAL` `velocity.lightclock.lab` and adding explicit DOM `sectionOrder` assertions)
- `node --test tests/stage108-v911-learning-experience.test.mjs`: **4/4 passed** (`2,802.6 ms`)
- `node tools/verify-cli.mjs`: **85/85 scientific benchmarks PASSED**
- `node tools/prepare-web.mjs "$TMPDIR/www-v911-s4"`: **162 files staged (`5290.9 KB raw`)**
- Full suite `node --test tests/*.test.mjs`: **378/378 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo** (`135,431.6 ms`, **121** test files)

---

## 5. Preserved Guarantees & Remaining Limitations

- **Stage 1 preserved:** Tier A `valid: true` (`53/53` entries), Tier B `480/487` + `7` excluded, Tier C `94` visible `.rm-help-q` triggers / `53/53` entries exposed.
- **Stage 2 preserved:** `validateTutorialTargets()` `ok: true` (`173` explicit steps, `0` issues).
- **Stage 3 preserved:** `stage107` source purity, contract guards, and 8-workspace live `getExplainContext()` integrity all pass.
- **Version parity held:** `package.json`, `MANUAL_VERSION`, and `sw.js` `CACHE_VERSION` remain at `9.1.0` (`90100`) until Stage 6.
- **Remaining limitation:** Physical Android WebView rendering, touch feel, and dialog scrolling on the Realme 12x remain **UNVERIFIED**; Stage 5 (Cross-Workspace Integration & Mobile Hardening) has **not** been started.
