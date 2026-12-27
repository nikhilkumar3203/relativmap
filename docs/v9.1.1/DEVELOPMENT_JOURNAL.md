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

## Upcoming Stages (Not Started)

- **Stage 2:** Tutorial Targeting Accuracy (awaiting instruction)
- **Stage 3:** Scientific Result Explainer Integrity
- **Stage 4:** Learning Experience Refinement
- **Stage 5:** Cross-Workspace Integration & Mobile Hardening
- **Stage 6:** Full Regression, Release (`9.1.1` / `90101`) & Handover
