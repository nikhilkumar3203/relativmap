# RelativMap v9.1.1 — Stage 0: Source Audit & Baseline Verification

> **Scope & Status:** Investigation, auditing, baseline verification, and planning **only**. Zero application source files, tests, stylesheets, or version numbers were modified during Stage 0. Physical Android WebView runtime behavior (Realme 12x) is **UNVERIFIED** in this Termux/Node environment.

---

## A. REPOSITORY OVERVIEW

- **Repository path:** `/data/user/0/ai.antigem/files/home/projects/relativmap`
- **Package identity (`package.json`):** `name: "relativmap"`, `version: "9.1.0"`, `type: "module"`, `engines.node: ">=20.0.0"`, zero runtime npm dependencies.
- **Branch & baseline commit:** `feat/relativmap-9.1.1-hardening` branched directly from annotated tag `v9.1.0` (`4bd3b61e170bb2373899960b1aa0d38ebcd29d3b`).
- **Release tag history (top 10):** `v9.1.0`, `v9.0.1`, `v9.0.0`, `v8.0.0`, `v7.0.0`, `v6.6.0`, `v5.3.0`, `v5.2.2`, `v5.2.1`, `v5.2.0`.
- **Directory structure & file counts:**
  - `core/` (52 files): Pure, DOM-free physics, geodesy, time scales, handoffs, accuracy tiers, verification validator, interaction engine, and `core/learning/` (7 files, 3,326 lines).
  - `render/` (32 files): WebGL 2/1 & Canvas 2D renderers (`visual-engine.js`, `atlas-webgl.js`, `timeflow-webgl.js`, `tutorial-canvas.js`, workspace canvases).
  - `ui/` (34 files): 8 workspace view modules, `adaptive-workspace.js`, `app.js`, manual views, export helpers, and 4 learning UI modules (1,579 lines).
  - `workers/` (1 file): `workers/timeflow-worker.js`.
  - `data/` (32 files): Frozen constants, 85 benchmarks (`data/benchmarks.json`, schema `2.0.0`), gazetteer, catalogs, GeoJSON/TopoJSON, and planetary WebP textures.
  - `tools/` (3 files): `prepare-web.mjs`, `configure-android-release.mjs`, `verify-cli.mjs`.
  - `tests/` (117 `.test.mjs` files): Automated Node test runner (`node --test`).
  - `docs/`: Release reports, visual engine docs, v9.1.0 learning docs.
  - `.github/workflows/` (3 files): `build-apk.yml`, `pages.yml`, `test.yml`.
- **Android / Capacitor packaging:**
  - `capacitor.config.json`: `appId: "io.relativmap.app"`, `appName: "RelativMap"`, `webDir: "www"`, `androidScheme: "https"`, `cleartext: false`, `allowMixedContent: false`, `backgroundColor: "#080B10"`.
  - `tools/configure-android-release.mjs`: Monotonic `versionCode = MAJOR * 10000 + MINOR * 100 + PATCH` (`9.1.0 -> 90100`, target `9.1.1 -> 90101`).
  - `.github/workflows/build-apk.yml`: Installs `@capacitor/*@^6` transiently on CI runner (Node 22, Java 17), builds Debug APK unconditionally, builds & verifies signed Release APK when `ANDROID_KEYSTORE_*` secrets are present, and checks presence of learning and workspace assets inside the APK zip.
- **Offline / Service Worker:**
  - `sw.js`: `CACHE_VERSION = 'relativmap-v9.1.0-release'`, cache-first strategy with zero external network requests.
  - `PRECACHE_ASSETS`: 161 `'./...'` entries (`'./'` plus 160 local files); `prepare-web.mjs` adds `sw.js` and `data/countries-50m.json` to stage **162 files**.
- **Existing v9.1.0 Learning Architecture (4,905 lines total):**
  - Core (DOM-free): `core/learning/help-catalog.js` (148), `help-catalog-earth-rel.js` (815), `help-catalog-cosmos-ver.js` (700), `help-registry.js` (311), `tutorial-specs.js` (626), `discovery-catalog.js` (537), `learning-preferences.js` (189).
  - UI: `ui/help-ui.js` (473), `ui/tutorial-engine.js` (250), `ui/discover-view.js` (492), `ui/workspace-learning-wiring.js` (364).
  - Entry wiring: `ui/app.js:220-255` mounts `helpUI`, listens for `rm-explain-trigger` on each workspace panel element, calls `wireAllWorkspaceContextualTriggers({ containerMap: panels, helpUI })`, and mounts `discoverView`.
- **Previous release artifacts observed locally (outside repo):**
  - `../relativmap-releases/v9.1.0/RelativMap-v9.1.0-release.apk` (4.9M) and `APK_RECEIPT.txt` (`versionName: 9.1.0`, `versionCode: 90100`, APK SHA-256 `ea43979fa2abe3768b36fa0918083f8af9c8cd4a6a21ac8a5ddd8cd75f9e94e3`, V2 Signer SHA-256 `82c90e92ed1fd16bfeb131f282a8fc6e5762103c35edded64b63c7c985554b63`).
  - `../relativmap-releases/RelativMap-v9.1.0-Handover-Inspection.zip` (470K — **partial updated-files zip**, not a full reproducible source archive; Stage 6 must deliver a full reproducible source handover ZIP alongside the signed APK).

---

## B. BASELINE VERIFICATION

All checks below were independently reproduced on `feat/relativmap-9.1.1-hardening` at commit `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b` in Termux Android (ARM64), Node.js `v26.13.1`:

| Check | Exact Command | Result | Notes |
| --- | --- | --- | --- |
| JS/MJS Syntax Audit | `for f in $(find core render ui workers tools tests -name '*.js' -o -name '*.mjs' \| sort); do node --check "$f"; done && node --check sw.js` | **241 checked, 0 errors** | Clean |
| Build / Offline Bundle Staging | `node tools/prepare-web.mjs <scratch>/www-v911-s0` | **162 files (5170.8 KB raw)** | Clean (excludes `tests/`, `tools/`, `docs/`, `.github/`) |
| Offline & Purity Test | `node --test tests/pwa-assets.test.mjs` | **5/5 pass, 0 fail, 0 skipped** (991.6 ms) | All precache files exist, zero external URLs, zero geolocation, DOM-free `core/` |
| Scientific Benchmark CLI | `node tools/verify-cli.mjs` | **85/85 PASSED** | `gps-factory-offset = 38.5739 us/day` (ref `38.575`); `iss-leo-clock = -24.6429 us/day` (ref `-24.643`) |
| Full Automated Test Suite | `node --test tests/*.test.mjs` | **364 tests: 364 pass, 0 fail, 0 cancelled, 0 skipped, 0 todo** (76,629.9 ms) | 117 test files; harmless Node `ExperimentalWarning: localStorage is not available` in mock-DOM tests |
| Physical Android WebView | Not runnable in Termux/Node | **UNVERIFIED** | No `adb`/Chromium/Playwright in environment |

---

## C. CONTEXTUAL HELP INVESTIGATION (DEFECT A)

### Coverage Tiers Must Be Distinguished
1. **Registry coverage:** 53 structured `HELP_ENTRIES` validated by `validateHelpRegistry()` (`core/learning/help-registry.js:19-122`).
2. **Control-ID mapping coverage:** 480 mapped control IDs in `CONTROL_TO_HELP_ID` (registry audit only checks whether IDs appear in catalog arrays, **not** whether users can reach an independent `?` button in the UI).
3. **Actual visible UI `.rm-help-q` trigger coverage:** Controlled by `wireAllWorkspaceContextualTriggers()` (`ui/workspace-learning-wiring.js:237-290`).

### Root Cause
In `ui/workspace-learning-wiring.js:255-275`:
- Iterates `panelEl.querySelectorAll('.card')`.
- Skips any `.card` lacking a `.card-header` child (line 258).
- Scans descendant `[id]` nodes and **binds only the FIRST ID found in `CONTROL_TO_HELP_ID`, then calls `break;`** (line 264).
- Leaves controls outside `.card` with no individual `?` trigger (only the single workspace-root `?` inside `.rm-sheet-bar .rm-sheet-title` at lines 243–252).

### Per-Workspace Visible Trigger Audit
| Workspace | `.card` count | Visible `.rm-help-q` | Registry Entries | Unexposed Entries | Shadowed Cards | Cards w/o `.card-header` | Controls Outside `.card` |
| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |
| `atlas` | 12 | 10 | 11 | **4** (`atlas.projections.mode`, `atlas.pin.custom`, `atlas.gps.drift`, `atlas.altitude.sliders`) | 2 (`Corridor & Projection` → shadowed `projections.mode`, `pin.custom`; `Active Physics Layer` → shadowed `gps.drift`, `altitude.sliders`, `compare.results`) | `atlas-challenges-card` | 8 |
| `velocity` | 7 | 7 | 7 | **2** (`velocity.lightclock.lab`, `velocity.collisions.lab`) | 1 (`Rapidity Control (η = artanh β)` → shadowed `velocity.addition.panel`) | — | 42 |
| `gravity` | 12 | 13 | 6 | 0 | 0 | — | 8 |
| `transit` | 7 | 5 | 4 | **1** (`transit.saved.runs`) | 0 | `Quick Spaceflight Challenges` | 3 |
| `cosmos` | 10 | 6 | 6 | **1** (`cosmos.distances.lab`) | 1 (`Cosmic Evolution Timeline Explorer` → shadowed `cosmos.model.redshift`) | `Quick Cosmology Challenges` | 2 |
| `observatory` | 13 | 11 | 7 | 0 | 0 | — | 1 |
| `timeflow` | 5 | 6 | 7 | **2** (`timeflow.explorer.camera`, `timeflow.moons.explorer`) | 4 (`3D Space Environment`, `Time Control & Synchronization Console`, `Scale Mode, Camera & Object Filter`, `Live Astronomical Object Telemetry`) | — | 5 |
| `verify` | 15 | 14 | 5 | 0 | 0 | — | 1 |

**Total unexposed help entries:** **10 of 53** (`atlas` 4, `velocity` 2, `transit` 1, `cosmos` 1, `timeflow` 2). Even where exposure is 100% (`gravity`, `observatory`, `verify`), triggers remain coarse (one `?` per card covering up to 16–23 controls).

### Additional Contextual Help UI Bugs Found
1. **Undefined tooltip (`ui/help-ui.js:90`):** Reads `meta.tagline`, whereas `LEARNING_DEPTH_META` (`core/learning/learning-preferences.js:14-24`) defines `summary` → renders `title="undefined"` on depth pills.
2. **Duplicate event listeners (`ui/help-ui.js:191-232` vs `334-380`):** Both direct element listeners in `renderHelpSheet()` and delegated listeners on `sheetEl` handle `[data-help-depth]`, `[data-open-related]`, `[data-open-tut]`, `[data-open-man]`, and `[data-start-walk]`. Direct listeners stop propagation cleanly today, but create dual maintenance risk.
3. **Disconnected Insight Explain payload (`ui/help-ui.js:422-427` vs `ui/adaptive-workspace.js:63,560-564`):** `ui/app.js` never passes `onExplainInsight` to `adaptive-workspace.js`; instead `help-ui.js:422` intercepts `[data-insight-explain]` and passes literal `explainKey = 'insight'`, which `buildWorkspaceExplanation()` ignores.

---

## D. TUTORIAL TARGETING INVESTIGATION (DEFECT B)

### Root Causes
1. **Positional indexing of `r.controlIds[idx]`** in `ui/help-ui.js:221-225` **and duplicated at `ui/help-ui.js:368-372`**:
   ```js
   const steps = (r.steps || []).map((txt, idx) => ({
     controlId: r.controlIds?.[idx] || cid,
     prompt: txt,
     expectedEffect: idx === r.steps.length - 1 ? r.observe : '',
   }));
   ```
   `entry.controlIds` is an unordered ownership list, not a step-aligned target list.
2. **Positional default walk target (`ui/help-ui.js:139`):** `walkTarget = resolved.controlIds?.[0]` ignores the clicked control or intended entry point.
3. **Silent fallback & positional help link (`ui/tutorial-engine.js:135, 229`):** Unknown `tutorialId` silently falls back to `TUTORIAL_SPECS[0]` (`atlas.gps-clock`); `helpLinkBtn` always opens `activeSpec?.relatedHelpIds?.[0]`.
4. **No visibility / container check in `highlightControl()` (`ui/help-ui.js:66-80`):** Does not expand collapsed `<details>`, switch per-step subtabs, or open drawers before adding `.rm-help-highlight` and calling `scrollIntoView()`. `startWalkthrough()` only calls `onNavigateSubtab(workspace, subtab)` once at launch (`ui/help-ui.js:314-316`).

### Representative Verified Positional Step Mismatches (35 of 53 entries audited exhibit mismatch, wraparound, or `null`)
- `atlas.projections.mode`: Step 1 (Mercator/Equal Earth pills) → `atlas-tissot-btn`; Step 2 (Tissot) → `atlas-50m-btn`; Step 3 (50m Map) → wraps back to `atlas-tissot-btn`.
- `atlas.gps.drift`: Step 2 (Integration Window days) → `atlas-einstein-on`; Step 3 (Einstein ON) → `atlas-gps-days` (**swapped**).
- `atlas.layers.overlays`: Step 1 (Solar Terminator/UTC) → `atlas-lyr-bound`; Step 2 (Isochrones) → `atlas-lyr-ref`.
- `atlas.simulation.focus`: Both steps highlight `atlas-replay-btn`.
- `atlas.coords.inputs`: Step 2 (Reference Surface) → `atlas-coord-lon`; Step 3 (Apply as Site A) → `atlas-coord-elev`.
- `atlas.compare.results`: Step 2 (Orbital Shell / C/D) → `atlas-orbit-timeflow`; Step 3 (Cross-Workspace bridge) → `atlas-cmp-c`.
- `velocity.workspace.overview`: Step 1 (Increase η) → `velocity-canvas`; Step 2 (mode toggles) → `terrell-canvas`; Step 3 (orbit 3D cube) → `vel-mode-meas`.
- `velocity.rapidity.controls`: Step 2 (Rest Mass/Baseline) → `vel-minus`; Step 3 (Walking Speed) → `vel-plus`.
- `velocity.lightclock.lab`: Step 3 (Lab vs Ship perspective) → `vel-lc-step`.
- `velocity.spacetime.minkowski`: Step 2 (±β / Δx Δt) → `andromeda-canvas`; Step 3 (Andromeda Slicer) → `vel-mode-boost`.
- `gravity.ladder.controls`: Step 2 (Stationary vs Orbiting) → `gl-slider`; Step 3 (Run/Pause Clocks) → `gl-mode-stat`.
- `gravity.spacetime.flamm`: Step 2 (Radius r/r_s) → `st-custom-mass`; Step 3 (3D Well / Scale-Shadow) → `st-radius-slider`.
- `gravity.hk.lab`: Step 2 (Play) → `hk-east`; Step 3 (Multi-Leg) → `hk-west`.
- `gravity.muons.lab`: Step 2 (Frame / Drop) → `mu-h`; Step 3 (Compare survival) → `mu-atm`.
- `transit.voyages.lab`: Step 1 (Destination & Drive) → `voyage-canvas`; Step 2 (Flip-and-Burn/Accel) → `tv-dest`; Step 3 (Play/Step/Scrub) → `tv-trip-mode`.
- `transit.twin.lab`: Step 2 (Play/scrub) → `tw-beta`; Step 3 (Turnaround g) → `tw-beta-in`.
- `transit.shapiro.ping`: Step 2 (Phase Angle) → `tp-mode-mars`; Step 3 (Fire Radio Ping) → `tp-mode-moon`.
- `transit.saved.runs`: Step 1 (Voyages Save Run) → `ts-export`.
- `cosmos.model.redshift`: Step 3 (Extended Mode) → `cos-z-zero-pill`.
- `cosmos.distances.lab`: **`controlIds: []`** → all 3 steps highlight `null`.
- `cosmos.horizons.lab`: Step 2 (Light-Cone Epoch/Trace Photon) → `cos-hor-toggle-eh`.
- `cosmos.timeline.lab`: Step 2 (Layers above canvas) → `cos-tl-prev`.
- `observatory.stars.hr`: Step 1 (Filter/Star A & B) → `obs-canvas`; Step 2 (3D ICRS Sky) → `obs-star-search`; Step 3 (ZAMS Tracks) → `obs-star-a`.
- `observatory.exoplanets.lab`: Step 2 (Inclination/Impact/Albedo) → `obs-exo-search`; Step 3 (Play) → `obs-exo-method`.
- `observatory.extremes.lab`: Step 3 (Open in Gravity) → `obs-ext-accretion`.
- `observatory.multimessenger.lab`: Step 2 (8 messenger tiles) → `obs-mm-wave-input`; Step 3 (Wavelength) → `obs-mm-qbadge`.
- `timeflow.viewport.nav`: Step 2 (Tap planets/moons) → `tf-gl-canvas`; Step 3 (Drag/Pinch Sensitivity/Tier) → `tf-gfx-tier`.
- `timeflow.explorer.camera`: Step 2 (joystick/Step Pad) → `tf-travel-sel-btn`; Step 3 (Auto Speed) → `tf-exp-autoscale-btn`.
- `timeflow.time.ephemeris`: Step 2 (date jump) → `tf-rev-btn`; Step 3 (Bookmark Epoch) → `tf-slower-btn`.
- `timeflow.nbody.sandbox`: Step 3 (Spawn Rogue/Paste TLE) → `tf-nbody-1pn`.
- `timeflow.dialogs.info`: Step 2 (Distance/Light-Time) → `tf-open-compare-btn`; Step 3 (bridges) → `tf-open-distance-btn`.
- `verify.crossmenu.audit`: Step 1 (Audit All Workspaces Now) → `ver-canvas`; Step 3 (Benchmark Residuals row) → `ver-plot-mode-precision`.
- `verify.eq.lab`: Step 2 (Check Equation & Dimensions) → `ver-eq-lhs`; Step 3 (Physical Law Checks) → `ver-eq-rhs`.
- `verify.numerical.precision`: Step 3 (L1–L5 Audit & History Log) → `ver-history-export`.
- `verify.system.backup`: Step 2 (Export Full Backup) → `ver-name`; Step 3 (Restore Full Backup) → `ver-country`.

### `DISCOVERY_EXPERIMENTS` `guidedSteps` Audit (16 experiments)
All 16 experiments reference existing DOM IDs (`missing: []`), but **3 semantic mismatches** exist:
1. `exp-eclipse-lensing` (`core/learning/discovery-catalog.js:283`): Prompt says *"Move Source Offset to 0.00"*, yet highlights `glens-offset`, which is `<button id="glens-offset">Offset Double Image</button>` (`ui/gravity-view.js:1817,1849`) that sets `lensSrcX = 0.65; lensSrcY = 0.25`.
2. `exp-stars-3d-parallax` (`discovery-catalog.js:370`): Compound instruction covering both celestial-sphere rotation and 3D Parallax toggle points solely to `obs-sky-mode-pill`.
3. `exp-map-projection-distortion` (`discovery-catalog.js:417`): Prompt says *"Switch projection to Equal Earth or 3D Earth (WebGL)"*, highlighting only `atlas-vp-view-globe`.

---

## E. SCIENTIFIC EXPLANATION INVESTIGATION (DEFECT C)

### Current Pipeline Trace
`User input → Active workspace view → Live calculation & internal last*Snap / adaptive insight payload → [BYPASSED] → buildWorkspaceExplanation() (ui/workspace-learning-wiring.js:108-231) → explainScienceResult() (core/learning/discovery-catalog.js:471-537) → Display inside #rm-help-sheet`

Instead of consuming the active view's live `ScienceResult` / `last*Snap` / `insightPayload`, `buildWorkspaceExplanation()` executes independent fallback or hardcoded physics calls for **every workspace**:

| Workspace | Lines in `workspace-learning-wiring.js` | Defect / Hardcoded Call | Live State Available but Ignored |
| --- | --- | --- | --- |
| **Atlas** | `113–140` | Always calls `engine.gr.gpsClockComparison()`, even for `explainKey === 'chart'` (feeds GPS `ScienceResult` into Map Projection explanation!), `light` vs `fiber`, `height`, `coords`, `geodesy`, and `compare`. Hardcodes `'0.00 μs/day residual'` when `gpsEinsteinOff === false` instead of computed residual. | `lastCompareSnap`, live `insightPayload` (`ui/atlas-view.js:1692-1735`), `projMode`, `layer`, `gpsDays`. |
| **Velocity** | `142–154` | Always calls `engine.sr.gammaFromRapidity(busSnap.rapidity || 0)`. | `spacetimeMode`, `activeSubTab` (`lightclock`, `doppler`, `spacetime`, `collisions`), `lastCollisionInfo` (already returned by `getLearningState()`!). |
| **Gravity** | `156–168` | **Hardcodes `engine.gr.schwarzschildClockRate(Math.max(1.05, 2.5), 1.0)`** (`r/r_s = 2.5` forever!). | All 7 live snapshots (`lastLadderSnap`, `lastSpacetimeSnap`, `lastHkSnap`, `lastMuonSnap`, `lastLensingSnap`, `lastEclipseSnap`, `lastOrbitsSnap`) and `buildGravityInsightPayload()`. |
| **Transit** | `170–180` | **Hardcodes Proxima Centauri** `4.2465 * engine.constants.ly.value` in `engine.journeys.brachistochroneJourney(...)`, even when displaying another destination's `displayValue`! | `selectedDestId`, `selectedTripMode`, `lastTwinSnap`, `lastPingSnap` (already on `getLearningState()`!), `buildTvInsightPayload()`. |
| **Cosmos** | `182–192` | Uses `busSnap.cosmoRedshift` & `busSnap.cosmoModelId` only; hardcodes `"peaks near z≈1.6"` regardless of cosmological model (e.g. EdS vs de Sitter). | `cosmoCustomParams`, `horizons`, `timeline`, `compare` subtabs, `lastCosSnap`, `buildCosInsightPayload()`. |
| **Observatory** | `194–208` | Always computes `stefanBoltzmannLuminosity` for `busSnap.obsStarId || 'sun'`; ignores `star.distance_err_pc`, `qualityTag`, and SB vs catalog luminosity divergence. | `evolution`, `exoplanets`, `galaxies`, `extremes`, `multimessenger`, `datapacks` subtabs, Star B, all 6 `lastObs*Snap` + `buildObsInsightPayload()`. |
| **TIMEFLOW** | `210–220` | Always calls `engine.time.convertFromUnixMs(Date.now())` (live wall clock!). | Active simulation epoch (paused/historical/future), N-Body energy drift, retarded optical lag, reference body, `lastTfAdaptiveSnap`, `buildTfInsightPayload()`. |
| **Verify** | `223–230` | **Hardcodes `engine.verify.analyzeNumericalAccuracy('rationalized-sqrt', -12)`** regardless of selected function, exponent, or active subtab. | `ver-num-fn`, `ver-num-exp`, `activeSub`, `plotMode`, `buildVerInsightPayload()`. |

### Numerical Prose Discrepancies Observed
1. **ISS orbital clock drift prose vs benchmark:**
   - Verified benchmark (`core/benchmarks.js:21-29`, `data/benchmarks.json:18-29`, `verify-cli.mjs`): **`iss-leo-clock = -24.6429 μs/day`** (ref `-24.643 μs/day`; note: SR `-28.26 μs/d` + GR `+3.62 μs/d`).
   - Incorrect prose claiming ISS net loss is **`−28.5 μs/d`**: `ui/workspace-learning-wiring.js:166`, `core/learning/help-catalog-earth-rel.js:522`, and `core/learning/tutorial-specs.js:293`.
2. **GPS GR/net split prose minor inconsistency:**
   - `data/benchmarks.json:9,14` & `verify-cli.mjs`: `computed = 38.5739 us/day` (`ref = 38.575`), noting Ashby (2003) nominal rounded split `+45.85 − 7.21 = +38.64 us/day`.
   - `ui/atlas-view.js:1697,1705` cites `+45.85 − 7.21 = +38.64 us/d` inside the same insight payload displaying `gpsRes.value.netUsPerDay` (`+38.574 us/d`).
   - `ui/workspace-learning-wiring.js:137` cites `+45.79 μs/d`; `core/learning/discovery-catalog.js:107` cites `+45.78 μs/day`.

### Snapshot / Undo State Gaps (`ui/workspace-learning-wiring.js:296-364`)
`captureWorkspaceSnapshot()` / `restoreWorkspaceSnapshot()` omits key view parameters: `altA_m`, `altB_m`, `cosmoCustomParams`, `obs*` selections beyond `starId`/`planetId`, `tfEpochJD` / `tfSplitEpoch` / `tfSpeed` / `tfFrameOrigin`, `selectedDestId`, `selectedTripMode`, `spinChi`, `muon*`, `hk*`, `ver-num-fn`, and `ver-num-exp`.

---

## F. WORKSPACE AUDIT (ALL 8 WORKSPACES)

1. **Atlas (`ui/atlas-view.js`):** Exposes `subtab`, `vpStageMode`, `projMode`, `showTissot`, `layer`, `gpsDays`, `gpsEinsteinOff`, `compareSnap: lastCompareSnap`. Builds live `insightPayload` inline (`lines 1692-1735`). Gaps: 4 unexposed help entries, 2 shadowed cards, `atlas-challenges-card` lacks `.card-header`, 8 controls outside `.card`, GPS/projection mismatch in `buildWorkspaceExplanation`, GPS `+38.64` vs `+38.574` prose mix.
2. **Velocity (`ui/velocity-view.js`):** Exposes `subtab`, `spacetimeMode`, `representationMode`, `rapidity`, `lastCollisionInfo`. Calls `buildVelocityInsight(eta, gamma, beta)` (`lines 663, 789`). Gaps: 2 unexposed help entries (`lightclock`, `collisions`), 1 shadowed card (`addition`), 42 controls outside `.card`, positional walkthrough mismatches, explainer ignores active subtab & `lastCollisionInfo`.
3. **Gravity (`ui/gravity-view.js`):** Tracks 7 live snapshots (`lastLadderSnap`, `lastSpacetimeSnap`, `lastHkSnap`, `lastMuonSnap`, `lastLensingSnap`, `lastEclipseSnap`, `lastOrbitsSnap`) and `buildGravityInsightPayload()` (`line 2443`). Exposes only 6 config fields in `getLearningState()`. Gaps: `buildWorkspaceExplanation` hardcodes `r/r_s = 2.5`; ISS `−28.5` vs `−24.6429` prose error; `exp-eclipse-lensing` points to preset button `glens-offset`; walkthrough mismatches across all 6 entries.
4. **Transit (`ui/transit-view.js`):** Tracks `lastVoyageSnap`, `lastTwinSnap`, `lastPingSnap` and `buildTvInsightPayload()` (`line 1587`), exposes all 3 snaps in `getLearningState()`. Gaps: 1 unexposed help entry (`saved.runs`), `Quick Spaceflight Challenges` lacks `.card-header`, `buildWorkspaceExplanation` hardcodes Proxima Centauri brachistochrone, ignores `lastTwinSnap`/`lastPingSnap`.
5. **Cosmos (`ui/cosmos-view.js`):** Tracks `lastCosSnap` and `buildCosInsightPayload()` (`line 1522`). `getLearningState()` exposes only `subtab`, `cosmoModelId`, `cosmoRedshift`. Gaps: 1 unexposed help entry (`distances.lab`, also `controlIds: []`), 1 shadowed card (`timeline` vs `redshift`), `Quick Cosmology Challenges` lacks `.card-header`, explainer hardcodes `z≈1.6` prose and ignores custom FLRW / horizons / timeline / compare.
6. **Observatory (`ui/observatory-view.js`):** Tracks 6 snapshots (`lastObsStarSnap`, `lastObsEvoSnap`, `lastObsExoSnap`, `lastObsGalSnap`, `lastObsExtSnap`, `lastObsMmSnap`) and `buildObsInsightPayload()` (`line 2019`). Star catalog (`engine.astrophysics.stars[0]`) includes `distance_err_pc`, `qualityTag`, `luminosity_solar`, `sourceRef`. Gaps: `getLearningState()` only exposes `subtab`, `starViewMode`, `starId`, `planetId`; explainer ignores 6 of 7 subtabs and catalog uncertainty; `exp-stars-3d-parallax` single button targets compound step.
7. **TIMEFLOW (`ui/timeflow-view.js`):** Tracks `lastTfAdaptiveSnap` and `buildTfInsightPayload()` (`line 4233`). `getLearningState()` exposes `simMode`, `scaleMode`, `selectedId`, `referenceId`, `cameraMode`. Gaps: 2 unexposed help entries (`explorer.camera`, `moons.explorer`), 4 of 5 cards shadowed, explainer always queries live `Date.now()` instead of active simulation epoch/mode.
8. **Verify (`ui/verify-view.js`):** Builds `buildVerInsightPayload()` (`line 1810`), exposes only `subtab` and `plotMode` in `getLearningState()`. Gaps: explainer hardcodes `('rationalized-sqrt', -12)`, ignoring user's selected function/exponent and non-numerical subtabs; walkthrough mismatches on 4 of 5 entries.

---

## G. STAGE IMPLEMENTATION STRATEGY (STAGES 1–6)

Minimal, additive changes preserving existing architecture and passing tests:

1. **Stage 1 — Contextual Help Precision:** Add explicit multi-trigger/sub-section help anchor support (keeping backward compatibility with existing `.rm-help-q` triggers), expose all 10 currently shadowed/unexposed entries (`atlas` 4, `velocity` 2, `transit` 1, `cosmos` 1, `timeflow` 2), add headers/anchors for `atlas-challenges-card` and Transit/Cosmos challenge cards, fix `meta.tagline` → `meta.summary` (`ui/help-ui.js:90`), remove duplicate event listeners in `ui/help-ui.js`, and add a DOM-level test asserting **53/53** help entries have reachable visible triggers.
2. **Stage 2 — Tutorial Targeting Accuracy:** Add explicit `stepTargets` (structured `{ controlId, subtab?, openDetails?, drawer? }[]` or parallel step objects) to all 53 help entries, eliminate positional `r.controlIds?.[idx]` in `ui/help-ui.js` (single shared helper), make `highlightControl()` switch subtabs / open collapsed `<details>` / drawers and gracefully warn when absent, remove silent `TUTORIAL_SPECS[0]` fallback (`ui/tutorial-engine.js:135`), and fix the 3 semantic `DISCOVERY_EXPERIMENTS` mismatches (`exp-eclipse-lensing` slider/control, `exp-stars-3d-parallax`, `exp-map-projection-distortion`).
3. **Stage 3 — Scientific Result Explainer Integrity:** Extend each view's `getLearningState()` (or add `getExplainPayload()` reusing each view's existing `build*InsightPayload()` + live `last*Snap`), route `adaptive-workspace.js`'s `[data-insight-explain]` through `onExplainInsight`, eliminate all hardcoded fallbacks in `buildWorkspaceExplanation()` (Gravity `2.5`, Transit Proxima, TIMEFLOW `Date.now()`, Verify `('rationalized-sqrt', -12)`, Atlas GPS-for-chart & residual `'0.00'`, Cosmos `z≈1.6` prose), and correct the ISS `−28.5` → `−24.64 μs/d` prose discrepancy plus GPS split wording consistency.
4. **Stage 4 — Learning Experience Refinement:** Complete `captureWorkspaceSnapshot()` / `restoreWorkspaceSnapshot()` across all 8 views for lossless Undo, verify beginner/balanced/advanced depth rendering, and update User Manual chapters (`ui/manual-content.js`) in parity with learning updates.
5. **Stage 5 — Cross-Workspace Integration & Mobile Hardening:** Verify cross-menu handoffs, viewport scroll-safety, compact `?` trigger sizing/spacing (no overlap on mobile widths, no layout breakage on `<summary>`), and run full regression + offline PWA staging checks.
6. **Stage 6 — Full Regression, Release & Handover:** Bump `package.json` to `9.1.1` (`versionCode = 90101`), bump `sw.js` `CACHE_VERSION`, update `docs/v9.1.1/` release report + test matrix + manual, run full syntax/tests/verify-cli/prepare-web, tag/push CI to produce signed Release APK, and package a **complete reproducible source handover ZIP** alongside the signed APK and receipt.

---

## H. RISKS AND DEPENDENCIES

- **Mock-DOM test compatibility:** Several existing tests (`tests/v9_*.test.mjs`) simulate DOM elements and `.click()` directly; removing duplicate listeners in `ui/help-ui.js` must preserve single-event dispatch in both browsers and mock DOMs.
- **Visual clutter on mobile:** Adding per-control `?` triggers indiscriminately could crowd compact mobile cards (especially `velocity` with 42 controls outside `.card`). Target **every distinct help entry and control group** cleanly with compact touch-friendly icons rather than spamming every single radio/button.
- **Zero external dependencies & offline purity:** Any new helper or test must keep `core/` DOM-free and `sw.js` precache in 100% parity (enforced by `tests/pwa-assets.test.mjs`).
- **Android WebView unverified:** Automated Node + mock-DOM tests cannot verify GPU rendering, scroll physics, touch tap targets, or `scrollIntoView` behavior inside the physical Realme 12x Android WebView. Always report hardware behavior honestly as `UNVERIFIED` until manually tested.

---

## I. GIT BASELINE

- **Current branch:** `feat/relativmap-9.1.1-hardening`
- **Base commit:** `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b` (identical to tag `v9.1.0`)
- **Pre-Stage-0 working tree:** Clean (`main...origin/main`)
- **Stage 0 changes:** Only `docs/v9.1.1/STAGE_0_AUDIT.md` and `docs/v9.1.1/DEVELOPMENT_JOURNAL.md` (zero source/test/config modifications).
- **Protected refs:** `main` and tag `v9.1.0` untouched.
