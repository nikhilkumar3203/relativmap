# RelativMap v9.1.1 — Stage 2 Report: Tutorial Targeting Accuracy

> **Scope:** Stage 2 ONLY (`feat/relativmap-9.1.1-hardening`). Stage 3 (Scientific Result Explainer Integrity) has **not** been started. Physical Realme 12x Android WebView runtime rendering and `scrollIntoView` ergonomics remain **UNVERIFIED** in this Termux/Node environment.

---

## 1. Problems Discovered & Root Causes

1. **Positional array-index targeting (`ui/help-ui.js:223` and duplicated `walkTarget` `controlIds?.[0]`):**
   - Walkthrough step `idx` was paired blindly with `entry.controlIds?.[idx] || cid`, causing widespread mismatches, swaps, wraparounds, and `null` targets across **35 of 53** help entries (e.g., **Atlas overview** step 2 *"Tap any location or orbiting satellite dot"* highlighted `#atlas-vp-view-globe` instead of `#atlas-canvas`).
2. **Unmapped interactive buttons & `cosmos.distances.lab` empty `controlIds`:**
   - `atlas-proj-*` projection pills, `atlas-layer-*` physics layer pills, and `cos-drange-*` / `cos-line-*` pills lacked element `id`s, leaving `cosmos.distances.lab` with `controlIds: []` and forcing prose walkthroughs to fall back to `null` or unrelated buttons.
3. **3 semantic mismatches in `DISCOVERY_EXPERIMENTS` (`core/learning/discovery-catalog.js`):**
   - `exp-eclipse-lensing` told users *"Move Source Offset to 0.00"* while highlighting `<button id="glens-offset">Offset Double Image</button>` (`lensSrcX = 0.65; lensSrcY = 0.25`) instead of `#glens-ring` (`lensSrcX = 0; lensSrcY = 0`).
   - `exp-stars-3d-parallax` crammed 3D sky orbiting and 3D Parallax depth into 1 step pointing only to `#obs-sky-mode-pill`.
   - `exp-map-projection-distortion` said *"Switch projection to Equal Earth or 3D Earth"* while pointing to `#atlas-vp-view-globe` instead of `#atlas-proj-equal`.
4. **Silent fallback & unvalidated help links (`ui/tutorial-engine.js`):**
   - `openTutorial(unknownId)` silently fell back to `TUTORIAL_SPECS[0]` (`atlas.gps-clock`).
   - `helpLinkBtn` blindly read `relatedHelpIds?.[0]` without verifying membership in `HELP_BY_ID`.
   - `HELP_BY_ID` was not imported in `ui/tutorial-engine.js` (fixed alongside the validated lookup).
5. **No hidden-container reveal, workspace-boundary check, or stale-highlight cleanup:**
   - `highlightControl()` did not scope lookups to the active workspace panel (remembering Observatory uses `#panel-obs`), could highlight an element from another workspace, did not open collapsed ancestor `<details>`, ignored per-step `subtab`, and never cleared stale highlights on workspace switches.
   - `walkthroughBarEl` also carried duplicate delegated click handlers mirroring `renderWalkthrough()`'s direct listeners.
6. **Stale ISS prose in `core/learning/tutorial-specs.js:293`:**
   - `gravity.gravitational-dilation` cited `−28.5 μs/d` instead of benchmarked `−24.64 μs/d` (`iss-leo-clock = -24.6429 us/day`).

---

## 2. New Explicit Target-Mapping Architecture

- **Every help entry step (`53` entries, `140` steps)** now carries an explicit parallel `stepTargets` entry of exact schema:
  - Interactive: `{ id: '<step-id>', targetControlId: '<dom-id>', subtab?: '<override>', workspace?: '<override>', openDetailsId?: '<details-id>', fallbackMessage?: '<msg>' }`
  - Conceptual / observational / display-only: `{ id: '<step-id>', targetControlId: null }`
- **Every discovery experiment guided step (`16` experiments, `33` steps)** now declares explicit `id` and `targetControlId` (`string` or `null`).
- **Zero positional inference:** `buildWalkthroughStepsFromEntry(entry)` (`ui/help-ui.js`) reads `entry.stepTargets[idx]` strictly — `controlIds[idx]` and `controlIds[0]` are never consulted.
- **Explicit target validation (`validateTutorialTargets()` in `core/learning/help-registry.js`):** Checks presence of explicit `targetControlId` key, length parity with `steps`, duplicate step IDs, DOM existence across actual scanned workspace controls, and same-workspace ownership (`wrongWorkspaceTargets`). Also enforced structurally inside `validateHelpRegistry()`.
- **Safe runtime highlight resolution (`highlightControl()` in `ui/help-ui.js`):**
  - Clears previous highlight before every step.
  - Handles explicit `targetControlId: null` cleanly (no highlight, no warning).
  - Never guesses an unrelated control on missing declaration, missing DOM element, or wrong workspace — displays `.rm-walk-warn` fallback guidance inside `#rm-walkthrough-bar` and invokes `onTargetValidationIssue`.
  - Expands collapsed ancestor `<details>` safely without touching physics state, honors per-step `subtab`, and clears stale highlights automatically via `helpUI.onWorkspaceActivated(name)` from `ui/app.js`.
- **Safe mobile scrolling (`css/layout.css`):** Added `scroll-margin-top: 72px; scroll-margin-bottom: 168px;` to `.rm-help-highlight` plus `.rm-walk-warn` styling.

---

## 3. Files Inspected & Changed

### Inspected
- `core/learning/help-catalog-earth-rel.js`, `core/learning/help-catalog-cosmos-ver.js`, `core/learning/discovery-catalog.js`, `core/learning/tutorial-specs.js`, `core/learning/help-registry.js`
- `ui/help-ui.js`, `ui/tutorial-engine.js`, `ui/discover-view.js`, `ui/app.js`, `ui/atlas-view.js`, `ui/cosmos-view.js`, `ui/gravity-view.js`, `css/layout.css`

### Changed / Created
- `ui/atlas-view.js` — added explicit `id`s on projection (`atlas-proj-earth3d/ortho/equal/mercator`) and physics-layer (`atlas-layer-light/gps/height`) pills.
- `ui/cosmos-view.js` — added explicit `id`s on distance range (`cos-drange-auto/20/log1100`) and spectral line (`cos-line-lya/hb/ref/ha`) pills.
- `core/learning/help-catalog-earth-rel.js` — explicit `stepTargets` on all 28 entries + mapped new Atlas pill IDs in `controlIds`.
- `core/learning/help-catalog-cosmos-ver.js` — explicit `stepTargets` on all 25 entries + populated `cosmos.distances.lab.controlIds` (7 IDs).
- `core/learning/discovery-catalog.js` — explicit `id` + `targetControlId` on all 16 experiments; fixed `exp-eclipse-lensing`, `exp-stars-3d-parallax`, and `exp-map-projection-distortion`.
- `core/learning/tutorial-specs.js` — fixed stale ISS prose (`−28.5` → `−24.64 μs/d`).
- `core/learning/help-registry.js` — added `validateTutorialTargets()` and enforced explicit `stepTargets` / `guidedSteps` inside `validateHelpRegistry()`.
- `ui/help-ui.js` — exported `buildWalkthroughStepsFromEntry()`, removed all `controlIds[idx]` / `controlIds[0]` positional inference, added workspace-scoped & safe `highlightControl()`, ancestor `<details>` reveal, per-step `subtab`, `onWorkspaceActivated()` stale-highlight cleanup, and deduplicated `walkthroughBarEl` listeners.
- `ui/tutorial-engine.js` — imported `HELP_BY_ID`, removed silent `TUTORIAL_SPECS[0]` fallback, validated `relatedHelpIds`.
- `ui/app.js` — wired `helpUI?.onWorkspaceActivated?.(name)` inside `activateWorkspace()`.
- `css/layout.css` — added `.rm-walk-warn` and `scroll-margin-top`/`scroll-margin-bottom` on `.rm-help-highlight`.
- `tests/stage106-v911-tutorial-targets.test.mjs` — new Stage 2 regression & validation suite (3 tests).
- `docs/v9.1.1/STAGE_2_REPORT.md` & `docs/v9.1.1/DEVELOPMENT_JOURNAL.md`.

---

## 4. Target Audit Summary & Workspace Coverage

- **Total steps audited:** **`173`** (`140` help walkthrough steps across `53` entries + `33` guided experiment steps across `16` experiments)
- **Explicit `targetControlId` steps:** **`162`** (`129` help + `33` experiment)
- **Explicit no-target conceptual/observational steps (`targetControlId: null`):** **`11`** (`11` help + `0` experiment)
- **Previously mismatched / wrapped / null / unmapped targets resolved:** **35** positional help-entry mismatches (incl. `atlas.workspace.overview`, `atlas.gps.drift` swap, `cosmos.distances.lab` empty `controlIds`) + **3** `DISCOVERY_EXPERIMENTS` semantic mismatches = **38 entries/experiments corrected**
- **Current validation errors:** `0` missing `targetControlId`, `0` length mismatches, `0` duplicate step IDs, `0` invalid IDs, `0` wrong-workspace targets (`ok: true`)

| Workspace | Total Steps | Explicit Targets | Explicit No-Target (`null`) | Validation Issues |
| --- | ---: | ---: | ---: | ---: |
| `atlas` | 33 | 31 | 2 | 0 |
| `velocity` | 22 | 20 | 2 | 0 |
| `gravity` | 24 | 23 | 1 | 0 |
| `transit` | 17 | 17 | 0 | 0 |
| `cosmos` | 17 | 15 | 2 | 0 |
| `observatory` | 22 | 21 | 1 | 0 |
| `timeflow` | 22 | 21 | 1 | 0 |
| `verify` | 16 | 14 | 2 | 0 |
| **Total** | **173** | **162** | **11** | **0** |

---

## 5. Verification Results

- **Syntax check (`node --check` on all 11 modified/added JS/MJS files):** `0` errors.
- **New test file:** `tests/stage106-v911-tutorial-targets.test.mjs`:
  1. Validator audit over all 173 steps across 8 workspaces, semantic experiment fixes, `cosmos.distances.lab` 7 IDs, and ISS `−24.64 μs/d` parity in `tutorial-specs.js`.
  2. Fault-detection test confirming missing `targetControlId`, invalid ID, wrong-workspace target, and duplicate step ID are all caught cleanly.
  3. Live DOM regression covering: **Atlas overview mismatch** (`atlas-canvas` → `atlas-canvas` → `atlas-vp-view-globe`), unknown `tutorialId` returns `null`, workspace navigation clears stale highlight, explicit `null` conceptual step clears highlight with zero warning, missing/invalid/wrong-workspace runtime guards never highlight wrong controls, collapsed `<details>` auto-expands safely, spot-checks across all 8 workspaces, and all 16 `DISCOVERY_EXPERIMENTS` run end-to-end with zero validation issues.
- **Targeted suite (`pwa-assets`, `stage104`, `stage105`, `stage106`):** **`15/15 pass, 0 fail`** (`11,505.1 ms`).
- **Scientific benchmarks (`node tools/verify-cli.mjs`):** **`85/85 PASSED`** (`gps-factory-offset = 38.5739 us/day`, `iss-leo-clock = -24.6429 us/day`).
- **Offline staging (`node tools/prepare-web.mjs <scratch>/www-v911-s2`):** **`162 files (5212.4 KB raw)`**.
- **Full automated suite (`node --test tests/*.test.mjs`):** **`371/371 pass, 0 fail, 0 cancelled, 0 skipped`** (`115,668.8 ms`, 119 test files).

---

## 6. Remaining Limitations & Deferred Items
- **Mode-conditional targets:** `vel-walk-slider` (`velocity.rapidity.controls` step 3, visible in Andromeda sub-mode of `spacetime`), `tf-moon-return-parent` (`timeflow.moons.explorer` step 3, visible inside a moon system), and `tf-sb-spawn` (`timeflow.nbody.sandbox` step 3, visible in Sandbox mode) exist in DOM source but may be hidden/unrendered depending on active sub-mode; `highlightControl()` handles those safely via `.rm-walk-warn` fallback guidance rather than highlighting a wrong control or crashing.
- **Minor wording polish:** `gravity.lensing.lab` step 1 text mentions *"(or Source Offset slider)"* whereas Lensing uses canvas drag + preset buttons (`#glens-ring`, `#glens-offset`); target correctly points to `#lensing-canvas`.
- **Queued for Stage 3 (NOT started):** Scientific result explainer integrity (`buildWorkspaceExplanation()` hardcoded fallbacks across all 8 workspaces, stale `−28.5 μs/d` in `ui/workspace-learning-wiring.js:166`, and GPS `+38.64` vs `+38.574` prose consistency).
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no physical device / `adb` / Chromium automation in Termux; check `.rm-help-highlight` `scroll-margin-bottom` clearance behind `#rm-walkthrough-bar` on device in Stage 6).
