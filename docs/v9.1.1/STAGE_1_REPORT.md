# RelativMap v9.1.1 — Stage 1 Report: Contextual Help Precision

> **Scope:** Stage 1 ONLY (`feat/relativmap-9.1.1-hardening`). Stage 2 (Tutorial Targeting Accuracy) and Stage 3 (Scientific Result Explainer Integrity) were **not** started. Physical Realme 12x Android WebView runtime rendering, tap-target ergonomics, and scroll layout remain **UNVERIFIED** in this Termux/Node environment.

---

## 1. Main Defects Corrected

1. **Unexposed & shadowed contextual help entries (`10/53` unexposed, `8` shadowed multi-entry cards):**
   - `wireAllWorkspaceContextualTriggers()` previously stopped after injecting a single `.rm-help-q` per `.card` (`break;` on the first matching descendant control ID), hiding unrelated control groups inside multi-group cards and skipping panels outside `.card`.
   - Added declarative `GROUP_HELP_ANCHORS` inside `ui/workspace-learning-wiring.js` injecting compact `.rm-help-group-head` micro-headers with `.rm-help-q--inline` triggers directly above every distinct control group across **Atlas**, **Velocity**, **Cosmos**, and **TIMEFLOW** (preserving unobstructed canvas stages).
   - Added inline `[data-help]` triggers to dynamically rendered templates that mount after initial wiring:
     - Transit `Saved Experiment Runs` card (`ui/transit-view.js` → `transit.saved.runs`)
     - TIMEFLOW Free-Flight & Continuous Travel bar (`ui/exploration-controls.js` → `timeflow.explorer.camera`)
     - TIMEFLOW Planetary Moon System Explorer header (`ui/moon-system-explorer.js` → `timeflow.moons.explorer`)
2. **Missing Tier C UI trigger coverage auditor:**
   - Added `auditRenderedHelpTriggers()` and `SECONDARY_SHORTCUT_CONTROLS` in `core/learning/help-registry.js`, strictly separating **Tier A (Registry)**, **Tier B (Control-ID mapping)**, and **Tier C (Actual rendered DOM `.rm-help-q` triggers)**.
   - One generic card-level `?` button can no longer falsely satisfy unrelated control groups inside the same `.card`.
   - Detects invalid `data-help` IDs, duplicate triggers inside the same card/host, orphaned registry entries, shadowed multi-entry cards, and uncovered control groups outside `.card`.
3. **Undefined depth tooltip & duplicate Help Sheet click handlers (`ui/help-ui.js`):**
   - Fixed `meta.tagline` → `meta.summary || meta.label` on depth pills (previously rendered `title="undefined"`).
   - Removed duplicate delegated `[data-help-depth]`, `[data-open-related]`, `[data-open-tut]`, `[data-open-man]`, and `[data-start-walk]` branches inside `sheetEl` click handler while keeping single direct handlers in `renderHelpSheet()` (plus backdrop close on `sheetEl`).
4. **Help content accuracy & completeness gaps:**
   - Corrected `gravity.ladder.controls` ISS orbital clock drift prose from stale `−28.5 μs/d` to **`−24.64 μs/d`** (matching verified `iss-leo-clock` benchmark `-24.6429 us/day`).
   - Moved `tf-reset-target` (*Reset Target: Live UTC vs Simulation Starting Epoch*) from `timeflow.selection.focus` to `timeflow.time.ephemeris`.
   - Added missing `practicalUses` arrays on `transit.saved.runs`, `observatory.datapacks.lab`, `verify.benchmarks.suite`, and `verify.system.backup` so all `53/53` entries explain *what it does*, *what changes*, *how to use it*, *what to observe*, and *scientific limitations*.
5. **Compact mobile help trigger & dialog layout (`css/layout.css`):**
   - Added `.rm-help-q--inline` (`24×24 px` visual circle with `inset: -10px` expanded `44×44 px` touch hit area), `.rm-help-group-head` (single-line truncated flex header), and `@media (max-width: 480px)` dialog sizing (`width: calc(100vw - 12px); max-height: calc(100dvh - 16px);`).

---

## 2. Files Inspected & Changed

### Inspected
- `core/learning/help-catalog.js`, `core/learning/help-catalog-earth-rel.js`, `core/learning/help-catalog-cosmos-ver.js`, `core/learning/help-registry.js`
- `ui/help-ui.js`, `ui/workspace-learning-wiring.js`, `ui/atlas-view.js`, `ui/velocity-view.js`, `ui/cosmos-view.js`, `ui/transit-view.js`, `ui/timeflow-view.js`, `ui/exploration-controls.js`, `ui/moon-system-explorer.js`
- `css/layout.css`, `tests/helpers/mock-dom.mjs`, `tests/stage104-v91-learning-discovery.test.mjs`

### Changed / Created
- `css/layout.css` — inline trigger, group-header, and narrow-screen dialog rules.
- `core/learning/help-catalog-earth-rel.js` — ISS `−24.64 μs/d` factual fix; `practicalUses` on `transit.saved.runs`.
- `core/learning/help-catalog-cosmos-ver.js` — moved `tf-reset-target` to `timeflow.time.ephemeris`; `practicalUses` on `observatory.datapacks.lab`, `verify.benchmarks.suite`, `verify.system.backup`.
- `core/learning/help-registry.js` — added `SECONDARY_SHORTCUT_CONTROLS` and `auditRenderedHelpTriggers()`.
- `ui/help-ui.js` — added `scope` (`data-help-scope`) parameter, fixed `meta.summary` tooltip, removed duplicate `sheetEl` click branches.
- `ui/workspace-learning-wiring.js` — tagged root trigger `workspace`, added `GROUP_HELP_ANCHORS` + `makeGroupHeadRow()` + `insertGroupAnchor()`, prevented double header injection.
- `ui/transit-view.js` — dynamic `.rm-help-q[data-help="transit.saved.runs"]` in `renderSaved()`.
- `ui/exploration-controls.js` — compact `.rm-help-group-head` + `.rm-help-q--inline[data-help="timeflow.explorer.camera"]` in `#tf-exp-bar`.
- `ui/moon-system-explorer.js` — `.rm-help-q--inline[data-help="timeflow.moons.explorer"]` in header `.btn-row`.
- `tests/stage105-v911-contextual-help.test.mjs` — new Stage 1 regression & 3-tier audit suite (4 tests).
- `docs/v9.1.1/STAGE_1_REPORT.md` & `docs/v9.1.1/DEVELOPMENT_JOURNAL.md`.

---

## 3. Separate 3-Tier Coverage Report (Before vs After)

### A. Registry Coverage (Tier A — `validateHelpRegistry`)
- **Valid:** `true` (`0` errors)
- **Help entries:** `53` (`53/53` now include `shortDescription`, `purpose`, `practicalUses`, `steps`, `observe`, `whySimple`, `limitations`)
- **Tutorials:** `14` · **Discovery experiments:** `16` · **Catalog exclusions:** `61`

### B. Control-ID Mapping Coverage (Tier B — `auditControlCoverage`)
- **Total interactive DOM control IDs scanned:** `487`
- **Mapped in `CONTROL_TO_HELP_ID`:** `480` (`atlas: 67`, `velocity: 62`, `gravity: 83`, `transit: 42`, `cosmos: 30`, `observatory: 58`, `timeflow: 91`, `verify: 47`)
- **Intentionally excluded workspace controls:** `7`
- **Uncovered:** `0` · **Stale IDs:** `0` · **Duplicate mappings:** `0`
- *Honest note:* `cosmos.distances.lab` still has `controlIds: []` in `help-catalog-cosmos-ver.js` because `#cos-dist-range-pills` and `#cos-line-pills` buttons use `data-drange`/`data-cnm` attributes without button `id`s. It IS visibly exposed in the UI (both `Cosmological Distance Calculator` and `Cosmological vs. Doppler vs. Gravity Redshift` card headers) and individual button IDs/stepTargets will be reconciled in Stage 2.

### C. Actual Rendered UI Trigger Coverage (Tier C — `auditRenderedHelpTriggers`)
| Workspace | Triggers Before | Exposed Entries Before | Shadowed Cards Before | Triggers After | Exposed Entries After | Orphaned | Shadowed Cards | Uncovered Groups |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `atlas` | 10 | 7 / 11 | 2 | **16** | **11 / 11** | 0 | 0 | 0 |
| `velocity` | 7 | 5 / 7 | 1 | **13** | **7 / 7** | 0 | 0 | 0 |
| `gravity` | 13 | 6 / 6 | 0 | **13** | **6 / 6** | 0 | 0 | 0 |
| `transit` | 5 | 3 / 4 | 0 | **6** | **4 / 4** | 0 | 0 | 0 |
| `cosmos` | 6 | 5 / 6 | 1 | **9** | **6 / 6** | 0 | 0 | 0 |
| `observatory` | 11 | 7 / 7 | 0 | **11** | **7 / 7** | 0 | 0 | 0 |
| `timeflow` | 6 | 5 / 7 | 4 | **12** | **7 / 7** | 0 | 0 | 0 |
| `verify` | 14 | 5 / 5 | 0 | **14** | **5 / 5** | 0 | 0 | 0 |
| **Total** | **72** | **43 / 53** | **8** | **94** | **53 / 53** | **0** | **0** | **0** |

- **Invalid trigger IDs:** `0` · **Duplicate group triggers:** `0` · **`ok`:** `true`

---

## 4. Meaningful Control Groups Added & Intentional Exclusions

### Added Independent Group Anchors (`GROUP_HELP_ANCHORS` + Dynamic Templates)
- **Atlas:** `#atlas-vp-mode-row` (`atlas.workspace.overview`), Map Projection & Tissot pills (`atlas.projections.mode`), Custom Tapped Pin (`atlas.pin.custom`), GPS Relativistic Clock Drift (`atlas.gps.drift`), Altitude Clock Comparison (`atlas.altitude.sliders`), Cross-Workspace Bridges & Export (`atlas.compare.results`).
- **Velocity:** `#v-panel-motion` (`velocity.workspace.overview`), Cross-Lab Handoff beside `#vel-send-gravity-muon` (`velocity.addition.panel`), `#v-panel-lightclock` (`velocity.lightclock.lab`), `#v-panel-doppler` (`velocity.doppler.lab`), `#v-panel-spacetime` (`velocity.spacetime.minkowski`), `#v-panel-collisions` (`velocity.collisions.lab`).
- **Transit:** Dynamic `Saved Experiment Runs` header (`transit.saved.runs`).
- **Cosmos:** `Cosmological Distance Calculator` header & `#cos-redshift-card` header (`cosmos.distances.lab`), Model Audit & Verify Bridge beside `#cos-verify-btn` (`cosmos.model.redshift`).
- **TIMEFLOW:** `#tf-stage-quickbar` micro-header (`timeflow.selection.focus`), `#tf-session-banner` (`timeflow.nbody.sandbox`), `#tf-gfx-controls` (`timeflow.viewport.nav`), `#tf-nbody-card` (`timeflow.nbody.sandbox`), `#tf-exp-bar` (`timeflow.explorer.camera`), Moon Explorer header (`timeflow.moons.explorer`).
- **Gravity, Observatory, Verify:** Every meaningful card group already had a unique dedicated header trigger (0 unexposed, 0 shadowed multi-entry cards).

### Intentional Exclusions & Documented Secondary Shortcuts
- **61 existing `COVERAGE_EXCLUSIONS`** (`core/learning/help-catalog.js:36-98`): modal/dialog close chrome buttons, banner dismiss buttons, export/copy utilities, and bottom navigation tabs (unchanged).
- **9 `SECONDARY_SHORTCUT_CONTROLS`** (`core/learning/help-registry.js`): strictly single duplicate shortcut buttons whose primary feature ALREADY carries its own dedicated visible `.rm-help-q` trigger in the same workspace (verified programmatically — removing the primary trigger causes the auditor to reject the exemption!):
  - `atlas-zoom-in`, `atlas-zoom-out`, `atlas-reset` (floating 3D globe overlay buttons; primary `atlas.workspace.overview` sits unobstructed in `#atlas-vp-mode-row`).
  - `tf-ff-stage-stop` (floating Free-Flight HUD stop button duplicating `#tf-exp-stop-btn`).
  - `tf-open-tours-btn`, `tf-cam-reset-bar-btn`, `tf-travel-sel-btn`, `tf-focus-sel-btn`, `tf-card-btn` (single quickbar/time-bar/telemetry shortcuts duplicating primary cards).
- **Challenge `<details>` cards** (`atlas-challenges-card`, Transit/Cosmos Predict-First Challenges): contain zero mapped scientific parameter controls; their `<summary>` headings describe the prompts directly.

---

## 5. Verification Results

- **New test file:** `tests/stage105-v911-contextual-help.test.mjs` (**4/4 pass**, `7,435.9 ms`):
  1. Tier A & B structure completeness, ISS `-24.64` parity, `tf-reset-target` mapping, zero uncovered/stale/duplicate IDs.
  2. Multi-control card regression test proving a single generic `atlas.corridor.sites` trigger fails coverage for unrelated `atlas.projections.mode` and `atlas.pin.custom` controls in the same card, and passes only once each group gets its own trigger.
  3. Fault-detection test verifying invalid `data-help` IDs, duplicate triggers, and non-exempted orphaned shortcuts.
  4. Full 8-workspace DOM audit + faithful W3C bubbling click verification on all `94` rendered `.rm-help-q` triggers (including dynamic Transit Saved, TIMEFLOW Exploration bar, and Moon Explorer), depth-pill `meta.summary` tooltip fix, single-listener firing guard, and compact mobile CSS rules.
- **Note discovered during test writing:** `tests/helpers/mock-dom.mjs`'s `dispatchEvent()` does not bubble up `parentElement` and has a no-op `stopPropagation()`. Rather than altering shared `mock-dom.mjs` for 364 existing tests, `stage105` verifies real delegation with a faithful local `bubbleClick()` helper.
- **Syntax checks:** `node --check` passed on all 9 modified/added JS/MJS files.
- **Targeted regression run:** `pwa-assets`, `stage103`, `stage104`, `stage91`–`stage94`, `stage105` — **23/23 pass** (after fixing `bubbleClick()` in `stage105`).
- **Scientific benchmarks (`node tools/verify-cli.mjs`):** **85/85 PASSED** (`gps-factory-offset = 38.5739 us/day`, `iss-leo-clock = -24.6429 us/day`).
- **Offline staging (`node tools/prepare-web.mjs <scratch>/www-v911-s1`):** **162 files (5187.6 KB raw)** (zero new runtime files added; `sw.js` precache parity intact).
- **Full automated suite (`node --test tests/*.test.mjs`):** **368/368 passed, 0 failed, 0 cancelled, 0 skipped** (`108,988.7 ms`, 118 test files).

---

## 6. Remaining Limitations (Out of Stage 1 Scope)
- **Stage 2 (Tutorial Targeting Accuracy):** Positional `r.controlIds?.[idx]` walkthrough targeting in `ui/help-ui.js`, `TUTORIAL_SPECS[0]` fallback in `ui/tutorial-engine.js`, 3 semantic `DISCOVERY_EXPERIMENTS` mismatches (`glens-offset`, `obs-sky-mode-pill`, `atlas-vp-view-globe`), `cosmos.distances.lab` empty `controlIds`, and `tutorial-specs.js:293` stale `−28.5 μs/d` prose remain queued for Stage 2.
- **Stage 3 (Scientific Result Explainer Integrity):** Hardcoded fallbacks in `buildWorkspaceExplanation()` across all 8 workspaces (including `workspace-learning-wiring.js:166` `−28.5 μs/d` prose and GPS split wording) remain queued for Stage 3.
- **Stage 4 (Learning Experience Refinement):** Incomplete Undo snapshot fields and `ui/manual-content.js` parity check remain queued for Stage 4/6.
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no physical device / `adb` / Chromium automation in Termux). Visual wrap/spacing of the new `.rm-help-group-head` micro-headers and `24×24` inline `?` buttons at 360–412 px widths should be spot-checked on device during Stage 6 QA.
