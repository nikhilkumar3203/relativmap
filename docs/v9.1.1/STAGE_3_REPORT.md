# RelativMap v9.1.1 — Stage 3 Report: Scientific Result Explainer Integrity

> **Scope:** Stage 3 ONLY (`feat/relativmap-9.1.1-hardening`). Stage 4 (Learning Experience Refinement) has **not** been started. Physical Realme 12x Android WebView runtime rendering remains **UNVERIFIED** in this Termux/Node environment.

---

## 1. Root Causes Discovered

1. **Bypassed live calculation pipeline (`ui/workspace-learning-wiring.js`):**
   - `buildWorkspaceExplanation()` ignored every workspace's existing live `build*InsightPayload()` and `last*Snap` state, executing duplicated or hardcoded fallback physics calls instead:
     - **Gravity:** Hardcoded `engine.gr.schwarzschildClockRate(Math.max(1.05, 2.5), 1.0)` (`r/r_s = 2.5` forever) and stale ISS prose (`−28.5 μs/d`).
     - **Transit:** Hardcoded Proxima Centauri (`4.2465 * ly`) brachistochrone regardless of selected mission or active subtab (`twin`, `ping`, `saved`).
     - **Atlas:** Always called `engine.gr.gpsClockComparison()`, even for `light` vs `fiber`, 2D map projections (`explainKey === 'chart'`), and `height`, plus hardcoded `'0.00 μs/day residual'` and `+45.79 μs/d` prose.
     - **Velocity:** Always called `gammaFromRapidity(eta)` ignoring `lightclock`, `doppler`, `spacetime`, `collisions`, and `lastCollisionInfo`.
     - **Cosmos:** Hardcoded `z ≈ 1.6` prose and ignored custom FLRW / horizons / timeline / filament visual tier.
     - **Observatory:** Always computed `stefanBoltzmannLuminosity` for Star A, ignoring 6 of 7 subtabs and `distance_err_pc` / `qualityTag`.
     - **TIMEFLOW:** Always called `engine.time.convertFromUnixMs(Date.now())` (device wall clock) instead of the active simulation epoch.
     - **Verify:** Hardcoded `engine.verify.analyzeNumericalAccuracy('rationalized-sqrt', -12)` regardless of selected function, exponent, or subtab.
2. **Hardcoded defaults inside views themselves:**
   - `ui/atlas-view.js`: GPS insight equation & `why` hardcoded `+45.85 − 7.21 = +38.64 us/d` while displaying exact `gpsRes.value.netUsPerDay` (`+38.574 us/d`).
   - `ui/gravity-view.js`: `buildGravityInsightPayload()` fell back to `{ heightLabel: 'GPS', grUs: 0, srUs: 0, netUs: 0 }` and quoted hardcoded GPS gain in `why:` even for non-GPS altitudes; `onCaptureScenario()` had the same fake zero fallback.
   - `ui/transit-view.js`, `ui/cosmos-view.js`, `ui/observatory-view.js`: Both `build*InsightPayload()` and `onCaptureScenario()` fell back to fabricated default objects (Proxima, Planck `z=1`, Sun) when `last*Snap` was null.
   - `ui/verify-view.js`: Returned fake `0 VERIFIED · 0 APPROXIMATE · 0 FAILED` counts before any live audit ran (e.g., `deferInitialAudit: true`).
3. **No provenance distinction or stale/cross-workspace guards:**
   - `explainScienceResult()` and `openPlainExplanation()` did not distinguish **Active Calculation** vs **General Concept Explanation** vs **Illustrative Example**, had no monotonic state `revision`, and did not reject cross-workspace or stale payloads.

---

## 2. Result Pipeline & Shared Explanation-Data Contract

### New Pipeline
`User input → Active workspace & mode → Live physics engine calculation → View snapshot + monotonic explainRev → view.getExplainContext() → buildWorkspaceExplanation() (workspace + revision + provenance guards) → explainScienceResult() → inspector.openPlainExplanation()`

### Shared Contract (`core/learning/discovery-catalog.js`)
- **`EXPLAIN_PROVENANCE`:** `ACTIVE_CALCULATION`, `GENERAL_CONCEPT`, `ILLUSTRATIVE_EXAMPLE` (with `EXPLAIN_PROVENANCE_META`).
- **`createExplainContext({...})`:** Frozen immutable contract holding `workspaceId`, `mode`, `provenance`, `revision`, `timestampMs`, `title`, `accuracyTier`, `inputsUsed`, `formattedValue`, `unit`, `equation`, `assumptions`, `limitations`, `whyText`, `metrics`, `sourceRef`, `missingReason`, `nextExperimentTip`, `chartAxes`, `chartLegend`, `chartHowToRead`.
- **Anti-fabrication invariant:** When `provenance === 'GENERAL_CONCEPT'`, `createExplainContext()` and `explainScienceResult()` strictly force `formattedValue = 'No active calculation result'`, `unit = 'N/A'`, and `metrics = []`.
- **Presentation (`ui/badges.js` + `css/layout.css`):** Renders color-coded `.rm-explain-prov` provenance banner (`mode` + `rev N`), `Why No Active Result Is Shown` for general concepts, live `Active Values` chips, and `Explore Further` next-experiment guidance while keeping all 5 accuracy tier badges (`EXACT_MODEL`, `WEAK_FIELD_APPROX`, `NUMERICAL_SIM`, `EDUCATIONAL_VISUAL`, `HYPOTHETICAL`) intact.

### Wiring Guards (`ui/workspace-learning-wiring.js`)
- **Zero duplicated physics calculations** and **zero hardcoded default examples**.
- Rejects payloads where `rawCtx.workspaceId !== workspaceId` (emits `GENERAL_CONCEPT` with explicit mismatch reason).
- Rejects stale payloads where `expectedRevision !== undefined && rawCtx.revision < expectedRevision`.
- Provides workspace-specific `GENERAL_CONCEPT_EXPLANATIONS` with honest missing reasons and zero invented numbers whenever no active result matches the current mode/subtab.

---

## 3. Workspace-by-Workspace Changes

| Workspace | File | Key Stage 3 Changes |
| --- | --- | --- |
| **Atlas** | `ui/atlas-view.js` | Replaced hardcoded `+45.85 − 7.21 = +38.64` with live `grUsPerDay`/`srUsPerDay`/`netUsPerDay` & actual residual; added `explainRev` & `lastAtlasExplain` across `light`, `gps`, `height`, `projection:<mode>`, and `compare` (**zero GPS leakage** into other modes); added `getExplainContext()`. |
| **Velocity** | `ui/velocity-view.js` | Added `explainRev` & `lastVelExplain` across `motion` (MEASUREMENT/OPTICAL), `lightclock`, `doppler`, `spacetime` (`boost` / `andromeda`), and `collisions` (returns `null` before collision runs); added `getExplainContext()`. |
| **Gravity** | `ui/gravity-view.js` | Removed fake zero GPS fallbacks in `buildGravityInsightPayload()` & `onCaptureScenario()`; replaced hardcoded GPS `why:` with live `heightLabel`/`grUs`/`srUs`/`netUs`; strictly binds `getExplainContext()` to `activeSub` across all 7 subtabs. |
| **Transit** | `ui/transit-view.js` | Removed fake Proxima fallbacks in `buildTvInsightPayload()` & `onCaptureScenario()`; updated `why:` to use live `destName`/`mode`/`coordYr`/`properYr`; `saved` subtab emits explicit `GENERAL_CONCEPT`; strictly binds `getExplainContext()` to `activeSub`. |
| **Cosmos** | `ui/cosmos-view.js` | Removed fake Planck fallbacks in `buildCosInsightPayload()` & `onCaptureScenario()`; fixed `tier` (`NUMERICAL_SIM` vs `EDUCATIONAL_VISUAL` in `filament` mode) and model-aware `D_A` turnaround wording; marks `timeline:filament` as `ILLUSTRATIVE_EXAMPLE`. |
| **Observatory** | `ui/observatory-view.js` | Removed fake Sun fallbacks in `buildObsInsightPayload()` & `onCaptureScenario()`; covers `stars`/`stars:sky`, `evolution` (`ILLUSTRATIVE_EXAMPLE` / `EDUCATIONAL_VISUAL`), `exoplanets`, `galaxies`, `extremes`, `multimessenger`; `datapacks` emits `GENERAL_CONCEPT`. |
| **TIMEFLOW** | `ui/timeflow-view.js` | Removed fake initial fallback inside `buildTfInsightPayload()`; `getExplainContext()` reflects active `lastTfAdaptiveSnap` simulation epoch (`isoLabel`, `jdTdb`, `simMode`, `scaleMode`, `energyDriftRel`, `showRetarded`) — zero `Date.now()`; marks `sandbox` as `ILLUSTRATIVE_EXAMPLE`. |
| **Verify** | `ui/verify-view.js` | Returns `null` (→ `GENERAL_CONCEPT`) before initial audit or on `eq`/`system` subtabs; `getExplainContext()` reflects live `lastNumResult.point`, `lastBenchReport`, or `lastAudit`. |

---

## 4. Files Inspected & Modified

- **Modified (11):** `core/learning/discovery-catalog.js`, `ui/badges.js`, `css/layout.css`, `ui/workspace-learning-wiring.js`, `ui/atlas-view.js`, `ui/velocity-view.js`, `ui/gravity-view.js`, `ui/transit-view.js`, `ui/cosmos-view.js`, `ui/observatory-view.js`, `ui/timeflow-view.js`, `ui/verify-view.js` *(12 modified files incl. `docs/v9.1.1/DEVELOPMENT_JOURNAL.md` once updated — exact git list in Section 6).*
- **Created (2):** `tests/stage107-v911-explainer-integrity.test.mjs`, `docs/v9.1.1/STAGE_3_REPORT.md`.

---

## 5. Verification Results & Scientific Integrity

- **New test file:** `tests/stage107-v911-explainer-integrity.test.mjs` (**3/3 pass**):
  1. **Source purity guard:** Verified zero occurrences of hardcoded Gravity `2.5`, Transit `4.2465`, TIMEFLOW `Date.now()`, Verify `('rationalized-sqrt', -12)`, Atlas `+38.64`, wiring `−28.5` / `+45.79`, and fake `last*Snap || { ... }` fallbacks across `gravity`/`transit`/`cosmos`/`observatory`. *(This guard caught and led to fixing 4 extra fake fallbacks inside `onCaptureScenario()`!)*
  2. **Contract guards:** Verified `createExplainContext()` immutability & anti-fabrication on `GENERAL_CONCEPT`, missing-result fallback, cross-workspace rejection (`transit` payload rejected for `atlas`), and stale revision rejection (`rev 4 < expectedRevision 10`).
  3. **End-to-end 8-workspace live integrity:** Verified parameter changes, mode switching, revision increments, and UI provenance badge rendering (`.rm-explain-prov--active` / `.rm-explain-prov--general` + `Why No Active Result Is Shown`) across **all 8 workspaces** (`Atlas` light → `equalEarth` → `gps` OFF → `gps` ON; `Velocity` η=0.5 → 2.0 → `doppler`; `Gravity` Everest → `spacetime`; `Transit` non-Proxima destination → `saved`; `Cosmos` z=0.5 → 3.0; `Observatory` `stars` → `evolution` → `datapacks`; `TIMEFLOW` `JD TDB` epoch; `Verify` deferred `GENERAL_CONCEPT` → `precision` `exp=-16`).
- **Syntax checks (`node --check` on all 12 modified/added JS/MJS files):** `0` errors.
- **Targeted suite (`pwa-assets`, `stage104`, `stage105`, `stage106`, `stage107`):** **`18/18 pass, 0 fail`** (`8,507.7 ms`).
- **Scientific benchmarks (`node tools/verify-cli.mjs`):** **`85/85 PASSED`** (`gps-factory-offset = 38.5739 us/day`, `iss-leo-clock = -24.6429 us/day`).
- **Offline staging (`node tools/prepare-web.mjs <scratch>/www-v911-s3`):** **`162 files (5244.4 KB raw)`**.
- **Full automated suite (`node --test tests/*.test.mjs`):** **`374/374 pass, 0 fail, 0 cancelled, 0 skipped`** (`99,658.8 ms`, 120 test files).

---

## 6. Remaining Limitations & Deferred Items
- **On-demand non-insight subtabs:** Atlas `coords`/`geodesy`, Verify `eq`/`system`, Transit `saved`, and Observatory `datapacks` honestly report `GENERAL_CONCEPT` explaining why no active result snapshot exists yet; Stage 4 can refine learning polish & Undo snapshot completeness.
- **Manual/UI sync:** `ui/manual-content.js` and final `9.1.1` / `90101` release bump + full handover ZIP remain queued for Stages 4–6.
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no physical device / `adb` / Chromium automation in Termux).
