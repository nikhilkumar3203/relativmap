# RelativMap v9.1.1 — Development Journal

> Master Staged Development Controller — UX & Scientific Explainer Hardening (`feat/relativmap-9.1.1-hardening`, base `v9.1.0` @ `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b`).

---

## Stage 0 — Source Audit & Baseline Verification

- **Status:** Complete (audit & documentation only; zero app/test/config modifications)
- **Branch created:** `feat/relativmap-9.1.1-hardening` from `v9.1.0` (`4bd3b61e170bb2373899960b1aa0d38ebcd29d3b`)
- **Environment:** Termux Android (ARM64), Node.js `v26.13.1`; physical Realme 12x Android WebView runtime **UNVERIFIED**.
- **Reproduced baseline results:**
  - Syntax check: `241` JS/MJS files + `sw.js`, `0` errors
  - `prepare-web.mjs`: `162` staged files (`5170.8 KB` raw)
  - `tests/pwa-assets.test.mjs`: `5/5` passed (`991.6 ms`)
  - `tools/verify-cli.mjs`: `85/85` scientific benchmarks passed (`gps-factory-offset = 38.5739 us/day`, `iss-leo-clock = -24.6429 us/day`)
  - Full suite `node --test tests/*.test.mjs`: `364/364` passed, `0` failed, `0` cancelled, `0` skipped (`76,629.9 ms`, 117 files)
- **Key defects traced (documented in [STAGE_0_AUDIT.md](STAGE_0_AUDIT.md)):**
  - **Defect A (Contextual Help Precision):** `10/53` help entries have zero visible `.rm-help-q` triggers (`atlas` 4, `velocity` 2, `transit` 1, `cosmos` 1, `timeflow` 2) due to 1-trigger-per-`.card` `break;` in `ui/workspace-learning-wiring.js:255-275`; 3 cards lack `.card-header`; `ui/help-ui.js:90` reads undefined `meta.tagline` instead of `meta.summary`; duplicate click handlers in `ui/help-ui.js`; `[data-insight-explain]` bypasses `onExplainInsight`.
  - **Defect B (Tutorial Targeting Accuracy):** Positional `r.controlIds?.[idx]` in `ui/help-ui.js:221-225` and `368-372` causes wrong/wrapped/null highlights across 35 of 53 help entries (`cosmos.distances.lab` has `controlIds: []`); `highlightControl()` ignores hidden `<details>`/subtabs/drawers; `ui/tutorial-engine.js:135` silently falls back to `TUTORIAL_SPECS[0]`; 3 semantic mismatches in `DISCOVERY_EXPERIMENTS` including `exp-eclipse-lensing` pointing to `<button id="glens-offset">Offset Double Image</button>`.
  - **Defect C (Scientific Result Explanations):** `buildWorkspaceExplanation()` bypasses live `last*Snap` / `build*InsightPayload()` across all 8 workspaces — hardcoding Gravity `r/r_s = 2.5`, Transit Proxima Centauri brachistochrone, TIMEFLOW `Date.now()`, Verify `('rationalized-sqrt', -12)`, Atlas GPS-for-chart & static `'0.00'` residual, and Cosmos `z≈1.6` prose. Also discovered ISS net clock drift prose error (`−28.5 μs/d` in 3 files vs verified benchmark `−24.6429 μs/d`) and GPS split wording mismatch (`+38.64` vs `+38.574 us/d`).
  - **Undo snapshot gaps:** `captureWorkspaceSnapshot()` / `restoreWorkspaceSnapshot()` omits key sub-lab state parameters across multiple workspaces.
  - **Handover note for Stage 6:** `RelativMap-v9.1.0-Handover-Inspection.zip` (470K) contains only updated v9.1.0 files; v9.1.1 Stage 6 must package a complete reproducible source archive plus the signed APK.

---

## Stage 1 — Contextual Help Precision

- **Status:** Complete (awaiting Stage 2 instruction; Stage 2 **not** started)
- **Report:** [STAGE_1_REPORT.md](STAGE_1_REPORT.md)
- **Key changes:**
  - Added `auditRenderedHelpTriggers()` and `SECONDARY_SHORTCUT_CONTROLS` (9 single verified duplicate shortcut buttons) in `core/learning/help-registry.js` separating Tiers A (Registry), B (Mapping), and C (Actual rendered DOM `.rm-help-q` triggers).
  - Added `GROUP_HELP_ANCHORS` in `ui/workspace-learning-wiring.js` + dynamic inline `?` triggers in `ui/transit-view.js` (`transit.saved.runs`), `ui/exploration-controls.js` (`timeflow.explorer.camera`), and `ui/moon-system-explorer.js` (`timeflow.moons.explorer`).
  - Added compact `.rm-help-q--inline` (`inset: -10px` touch target), `.rm-help-group-head`, and `max-width: 480px` dialog styling in `css/layout.css`.
  - Fixed `meta.tagline` → `meta.summary || meta.label` tooltip and deduplicated `sheetEl` click handlers in `ui/help-ui.js`.
  - Fixed `gravity.ladder.controls` ISS prose (`−28.5` → `−24.64 μs/d`), moved `tf-reset-target` to `timeflow.time.ephemeris`, and added missing `practicalUses` to 4 entries.
  - Added `tests/stage105-v911-contextual-help.test.mjs` (4 tests, including explicit multi-control card regression test).
- **Verified results:**
  - Tier A: `valid: true`, `53/53` entries complete
  - Tier B: `480/487` mapped + `7` excluded (`0` uncovered/stale/duplicate)
  - Tier C: **`94` visible `.rm-help-q` triggers**, **`53/53` unique entries exposed** (up from `72` triggers / `43/53` entries / `8` shadowed cards), `0` invalid, `0` duplicate, `0` orphaned, `0` shadowed, `0` uncovered groups
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`162 files (5187.6 KB raw)`**
  - `node --test tests/*.test.mjs`: **`368/368 passed, 0 failed, 0 skipped`** (`108,988.7 ms`, 118 files)
  - Physical Android WebView (Realme 12x): **UNVERIFIED**
- **Commit:** `stage 1: improve contextual help discoverability`

---

## Stage 2 — Tutorial Targeting Accuracy

- **Status:** Complete (awaiting Stage 3 instruction; Stage 3 **not** started)
- **Report:** [STAGE_2_REPORT.md](STAGE_2_REPORT.md)
- **Key changes:**
  - Eliminated all positional `controlIds[idx]` and `controlIds[0]` targeting from `ui/help-ui.js`; added `buildWalkthroughStepsFromEntry()`.
  - Added explicit `stepTargets` to all `53` help entries (`140` steps) in `help-catalog-earth-rel.js` & `help-catalog-cosmos-ver.js` and explicit `id` + `targetControlId` to all `16` discovery experiments (`33` steps) in `discovery-catalog.js`.
  - Fixed semantic mismatches: `atlas.workspace.overview`, `atlas.gps.drift`, `exp-eclipse-lensing` (`glens-ring` → `glens-offset`), `exp-stars-3d-parallax` (split 2 steps), `exp-map-projection-distortion` (`atlas-proj-equal`), and populated `cosmos.distances.lab.controlIds` (7 IDs).
  - Added explicit button `id`s on Atlas projection/layer pills (`ui/atlas-view.js`) and Cosmos distance/line pills (`ui/cosmos-view.js`).
  - Added `validateTutorialTargets()` in `core/learning/help-registry.js` and structural enforcement inside `validateHelpRegistry()`.
  - Upgraded `highlightControl()` with workspace scoping (`panel-obs` aware), wrong-workspace/missing-DOM `.rm-walk-warn` fallback, ancestor `<details>` auto-expand, per-step `subtab`, and `onWorkspaceActivated()` stale-highlight cleanup wired in `ui/app.js`; deduplicated `walkthroughBarEl` listeners.
  - Fixed `ui/tutorial-engine.js` (`HELP_BY_ID` import, removed silent `TUTORIAL_SPECS[0]` fallback, validated `relatedHelpIds`) and `core/learning/tutorial-specs.js:293` (`−28.5` → `−24.64 μs/d`).
  - Added `.rm-walk-warn` and `scroll-margin-top`/`scroll-margin-bottom` on `.rm-help-highlight` in `css/layout.css`.
  - Added `tests/stage106-v911-tutorial-targets.test.mjs` (3 tests incl. Atlas overview mismatch regression).
- **Verified results:**
  - `validateTutorialTargets()`: **`ok: true`**, `173` steps audited (`162` explicit targets, `11` explicit `null` conceptual steps, `0` issues)
  - `stage104`, `stage105`, `stage106`, `pwa-assets`: **`15/15 pass`** (`11,505.1 ms`)
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`162 files (5212.4 KB raw)`**
  - `node --test tests/*.test.mjs`: **`371/371 pass, 0 fail, 0 cancelled, 0 skipped`** (`115,668.8 ms`, 119 files)
  - Physical Android WebView (Realme 12x): **UNVERIFIED**
- **Commit:** `stage 2: implement explicit tutorial targets`

---

## Stage 3 — Scientific Result Explainer Integrity

- **Status:** Complete (awaiting Stage 4 instruction; Stage 4 **not** started)
- **Report:** [STAGE_3_REPORT.md](STAGE_3_REPORT.md)
- **Key changes:**
  - Added `EXPLAIN_PROVENANCE`, `EXPLAIN_PROVENANCE_META`, and immutable `createExplainContext()` in `core/learning/discovery-catalog.js`, extending `explainScienceResult()` with provenance, revision, metrics, missingReason, and nextExperimentTip.
  - Added `.rm-explain-prov` provenance banner, `Why No Active Result Is Shown`, `Active Values` chips, and `Explore Further` section in `ui/badges.js` & `css/layout.css`.
  - Replaced all hardcoded/duplicated physics calls inside `buildWorkspaceExplanation()` (`ui/workspace-learning-wiring.js`) with live `view.getExplainContext()` consumption + strict cross-workspace rejection, stale-revision rejection, and honest `GENERAL_CONCEPT` fallbacks.
  - Removed all fake default `last*Snap || { ... }` fallbacks from both `build*InsightPayload()` and `onCaptureScenario()` across `gravity`, `transit`, `cosmos`, and `observatory`; fixed Atlas hardcoded `+45.85 − 7.21 = +38.64` GPS split equation to use live computed values + residual; fixed Gravity hardcoded GPS `why:` text and Cosmos `D_A` turnaround wording; removed TIMEFLOW `Date.now()` fallback and Verify `(-12)` hardcoding; eliminated stale `−28.5 μs/d` and `+45.79` prose from wiring.
  - Added `explainRev` + `getExplainContext()` across all 8 views (`atlas`, `velocity`, `gravity`, `transit`, `cosmos`, `observatory`, `timeflow`, `verify`).
  - Added `tests/stage107-v911-explainer-integrity.test.mjs` (3 tests: source purity, contract guards, end-to-end 8-workspace live integrity).
- **Verified results:**
  - `stage104`, `stage105`, `stage106`, `stage107`, `pwa-assets`: **`18/18 pass`** (`8,507.7 ms`)
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`162 files (5244.4 KB raw)`**
  - `node --test tests/*.test.mjs`: **`374/374 pass, 0 fail, 0 cancelled, 0 skipped`** (`99,658.8 ms`, 120 files)
  - Physical Android WebView (Realme 12x): **UNVERIFIED**
- **Commit:** `stage 3: correct live result explanation provenance`

---

## Stage 4 — Learning Experience Refinement

- **Status:** Complete (awaiting Stage 5 instruction; Stage 5 **not** started)
- **Report:** [STAGE_4_REPORT.md](STAGE_4_REPORT.md)
- **Key changes:**
  - Added pure `SCIENTIFIC_GLOSSARY` (30 terms covering all 8 workspaces) + `GLOSSARY_BY_ID` + `matchGlossaryTermsForEntry()` in `core/learning/help-catalog.js`, and upgraded `resolveContextualHelp()` so **Beginner**, **Balanced**, and **Advanced** return genuinely distinct framing, section ordering, visibility gates, visual/hypothetical honesty notes, and matched `keyTerms` while keeping identical scientific facts and `accuracyClass`.
  - Fixed `gravity.lensing.lab` step 0 prose in `core/learning/help-catalog-earth-rel.js` (`"or Source Offset slider"` → `"or tap Align Einstein Ring / Offset Double Image"`).
  - Enriched all **14 `TUTORIAL_SPECS`** in `core/learning/tutorial-specs.js` with `objective`, `conclusion`, and validated `exploreNext` links; rendered `Goal` (step 0) and `Takeaway` + clickable next links (final step) inside `ui/tutorial-engine.js`.
  - Updated `core/learning/help-registry.js` to validate glossary & tutorial metadata and index glossary concepts in `searchLearningIndex()` (`kind: 'glossary'`, `badge: 'CONCEPT'`).
  - Updated `ui/help-ui.js` to render genuinely distinct depth layouts (Beginner puts practical steps/plain science/key terms first with optional collapsed math `<details>`; Balanced shows inline equation; Advanced leads with technical formulation + regime limits + expanded technical glossary).
  - Updated `ui/discover-view.js` with browsable depth-adapted `Key Concepts & Offline Glossary`, related-concept jump chips, optional tutorial shortcuts on glossary hits, and `act.type === 'glossary'` handling.
  - Added compact mobile CSS in `css/layout.css` and added `tests/stage108-v911-learning-experience.test.mjs` (4 tests).
- **Verified results:**
  - `stage104`–`stage108` + `pwa-assets`: **`22/22 pass`** (after aligning Stage 4B fixture to `EDUCATIONAL_VISUAL` `velocity.lightclock.lab` + explicit `sectionOrder` checks)
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`162 files (5290.9 KB raw)`**
  - `node --test tests/*.test.mjs`: **`378/378 pass, 0 fail, 0 cancelled, 0 skipped`** (`135,431.6 ms`, 121 files)
  - Physical Android WebView (Realme 12x): **UNVERIFIED**
- **Commit:** `stage 4: refine learning experience`

---

## Stage 5 — Cross-Workspace Integration & Mobile Hardening

- **Status:** Complete (awaiting Stage 6 instruction; Stage 6 **not** started)
- **Report:** [STAGE_5_REPORT.md](STAGE_5_REPORT.md)
- **Key changes:**
  - Fixed real-browser `dispatchEvent({ type: 'rm-explain-trigger', ... })` `TypeError` in `ui/workspace-learning-wiring.js` by adding direct `onExplainKey` wiring from `ui/app.js` plus a `new CustomEvent(...)` fallback.
  - Added `WeakSet` idempotency guard on `attachWorkspaceRoot()` and `dispose()` cleanup across `ui/help-ui.js`, `ui/tutorial-engine.js`, and `ui/discover-view.js`.
  - Upgraded `helpUI.onWorkspaceActivated()` to close stale cross-workspace `#rm-help-sheet` overlays, hide foreign walkthrough bars while clearing highlights, and restore bar + exact step highlight upon returning.
  - Added `workspaceHistory`, `closeTopOpenDialog()`, `navigateBack()`, `popstate`, and `visualViewport` / `resize` / `orientationchange` `--rm-vvh` tracking in `ui/app.js`.
  - Hardened mobile CSS in `css/layout.css` (`body:has(dialog[open])` scroll lock, `overscroll-behavior: contain`, `overflow-wrap: anywhere`, `--rm-vvh` dialog sizing, wrapping search row, 1-col `max-width: 480px` grids, `max-height: 540px` landscape/keyboard rules, `max-height: 36dvh` walkthrough bar).
  - Hardened `sw.js` with `ignoreSearch: true` cache fallback and `503 Offline` catch (`CACHE_VERSION` kept at `9.1.0`).
  - Added `tests/stage109-v911-integration-mobile.test.mjs` (`Stage 5A`, `Stage 5B`).
- **Verified results:**
  - `stage109` + `pwa-assets`: **`7/7 pass`** (`9,075.8 ms`)
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`162 files (5296.2 KB raw)`**
  - `node --test tests/*.test.mjs`: **`380/380 pass, 0 fail, 0 cancelled, 0 skipped`** (`151,361.3 ms`, 122 files)
  - Physical Android WebView (Realme 12x): **UNVERIFIED**
- **Commit:** `stage 5: harden workspace integration and mobile UX`

---

## Stage 6 — Full Regression, Release (`9.1.1` / `90101`) & Final Handover

- **Status:** Complete (Final Stage — stop after Stage 6)
- **Reports:** [RELEASE_NOTES.md](RELEASE_NOTES.md), [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md), [SCIENTIFIC_VERIFICATION.md](SCIENTIFIC_VERIFICATION.md), [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), [ARCHITECTURE_CHANGES.md](ARCHITECTURE_CHANGES.md)
- **Version bumped:** `9.1.1` / Android `versionCode = 90101` (`package.json`, `index.html`, `sw.js` `relativmap-v9.1.1-release`, `ui/manual-content.js` `MANUAL_VERSION = '9.1.1'`, `README.md`, `RELEASE.md`, `stage104`, `stage109`).
- **Regression notes:** Caught and restored historical lineage strings in `README.md` (`362/380` → `379/380`) and `ui/manual-content.js` (`90001` → `380/380`) with zero weakened assertions or deleted tests.
- **Final verified totals:**
  - Syntax check: **`249/249` files, `0` errors**
  - Tier A (`validateHelpRegistry`): **`valid: true`** (`53` help entries, `14` tutorials, `16` experiments, `30` glossary terms, `494` mapped controls, `61` exclusions)
  - Tier B (`auditControlCoverage`): **`494/501` covered + `7` excluded** (`0` uncovered/stale/duplicate)
  - Tier C (`auditRenderedHelpTriggers`, with `transit.saved` mounted): **`ok: true`, `94` visible `.rm-help-q` triggers, `53/53` entries exposed** (`0` invalid/dup/orphaned/shadowed/uncovered)
  - Tutorial targets (`validateTutorialTargets`): **`ok: true`, `173` steps (`162` explicit / `11` `null`, `0` issues)**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`162 files (5296.7 KB raw)`**
  - `node --test tests/*.test.mjs`: **`380/380 pass, 0 fail, 0 cancelled, 0 skipped, 0 todo`** (`184,055.4 ms`, `122` files)
  - Physical Android WebView (Realme 12x): **UNVERIFIED**
- **Release tag & CI APK build:** Recorded in final handover report and `GIT_AND_CI_INFO.txt` inside `RelativMap-v9.1.1-Final-Handover.zip`.
