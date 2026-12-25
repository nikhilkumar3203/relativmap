# RelativMap v8.0.0 ("The Interactive Science Revolution") — Release Report

- **Release Version:** `v8.0.0` (Android `versionCode: 80000`)
- **Baseline:** `v7.0.0` (`main` commit `360cb4f`, tag `v7.0.0`, Android `versionCode 70000`)
- **Development Branch:** `feat/rm8-stage1-framework` → validated across Stages 0–7
- **Product Direction:** **Hybrid** (immersive 2D/3D canvas + scientific controls & equations) · **Sandbox-First** (open experimentation + optional Predict-First live inquiries, zero points/locks) · **Adaptive** (scroll-safe sticky viewport + expandable controls)
- **Offline Runtime Bundle:** `148` staged files (`4722.5 KB` raw via `tools/prepare-web.mjs`)
- **Physical Android Hardware Telemetry (Realme 12x, 8 GB RAM):** **UNVERIFIED** (Node.js/Mock-DOM suites & CI packaging validated; on-device Android WebView confirmation pending APK installation).

---

## 1. Stage-by-Stage Execution Ledger

| Stage | Commit / Target | Deliverable Summary |
| :--- | :--- | :--- |
| **Stage 0** | Audit Baseline | Inspected all 8 workspaces on `v7.0.0`, isolating mobile scroll-back interaction loops, inconsistent per-view toolbars, missing shared layer exclusion/opacity primitives, and unlinked parameter recalculation patterns. |
| **Stage 1** | `e37ae87` | Built pure DOM-free Universal Interaction Engine ([core/interaction-engine.js](../core/interaction-engine.js)) + Scroll-Safe Sticky Adaptive Viewport shell ([ui/adaptive-workspace.js](../ui/adaptive-workspace.js), [css/layout.css](../css/layout.css)) keeping `.workspace-area` `overflow-y: auto` natively scrollable while docking canvases persistently. Verified via `tests/stage90-interaction-engine.test.mjs`. |
| **Stage 2** | `1cc74ae` (`v7.2.0-alpha.1`) | Transformed **Atlas 2.0** into the reference Interactive Earth Laboratory: `EGM96 deg<=4` (`L3`) vs `Somigliana g(φ)` (`L1`) layer exclusivity, `11°` magnetic dipole & atmosphere `L5` schematic layers, clickable ISS/GPS/GEO orbital targets, UTC Solar timeline playback, linked Site A/B altitude clock sliders, Insight & Compare A↔B drawers. Verified via `tests/stage91-atlas-v8.test.mjs`. |
| **Stage 3** | `1a0d83f` (`v7.3.0-alpha.1`) | Transformed **Gravity 2.0** (7 subtabs, `-GM/r²` & thin-lens vector fields, Flamm `L5` vs Shadow exclusivity, Kerr/ZAMO/Muons/GW) and **Velocity 2.0** (5 subtabs, Ruler `MEASUREMENT` vs Terrell `OPTICAL` & Minkowski vs Andromeda exclusivity, Light Clock/Doppler/Collisions) onto sticky adaptive viewport. Verified via `tests/stage92-gravity-velocity-v8.test.mjs`. |
| **Stage 4** | `37c7200` (`v7.4.0-alpha.1`) | Transformed **Observatory 2.0** (interactive **ICRS J2000 Celestial Sphere** plotting Gaia DR3/HIP2 coordinates & great-circle Star A↔B separation), **Cosmos 2.0** (Horizon/Timeline layers + mandatory procedural `L5` Cosmic Web disclosure), and **Transit 2.0** (Track/Profile & `t`/`τ` toggles + Saved dock hiding). Verified via `tests/stage93-obs-cosmos-transit-v8.test.mjs`. |
| **Stage 5** | `dd458cc` (`v7.5.0-alpha.1`) | Completed migration across all 8 views: **TIMEFLOW 2.0** (sticky `#tf-canvas-stage`, `tfLayerManager` Helio/SSB/Retarded/Constellations, synced `Fullscreen` button, Compare/Presets) and **Verify 2.0** (new `Benchmark Residuals` `bench-error` log10 error plotter with tolerance bounds, auto-hidden dock on `eq`/`system`). Verified via `tests/stage94-timeflow-verify-v8.test.mjs`. |
| **Stage 6** | `b766546` (`v7.6.0-alpha.1`) | Added DOM-free [core/sandbox-challenges.js](../core/sandbox-challenges.js) (`9` optional Predict-First live inquiries across all 8 views), named custom setups + offline `localStorage` persistence (`relativmap.adaptive.v1.*`), capped `Recent Experiment History` one-tap Replay, **Predict** drawer UI, and `adaptiveExperiments` sync inside [core/workspace-backup.js](../core/workspace-backup.js) & Verify Restore. Verified via `tests/stage95-sandbox-gameplay-v8.test.mjs`. |
| **Stage 7** | `v8.0.0` (`80000`) | Final integration & cross-workspace bus validation (`tests/stage96-v8-release.test.mjs`), CI Android asset check completion (`.github/workflows/build-apk.yml`), full benchmark verification, User Manual/README/RELEASE parity, and official `docs/RELATIVMAP_V8_*.md` engineering reports. |

---

## 2. Observed Node.js Performance & Optimization Measurements

*All timings measured in Node.js `v26.13.1` on the Termux/Android host after Stage 6 completion; live Chromium WebView GPU FPS and thermal behavior on physical Realme 12x hardware remain **UNVERIFIED**.*

| Benchmark / Metric | Measured Result | Interpretation / Architectural Source |
| :--- | :--- | :--- |
| Cold Engine Initialization (`createRelativEngine`) | `96.53 ms` | Loads `51` constants, `36` formulas, `85` benchmarks, `135` provenance entries & catalogs synchronously in pure JS |
| Ephemeris 60× Same-Epoch vs 60× Distinct-Epoch Queries | `81.79 ms` vs `304.00 ms` (**`3.72×`** speedup) | Preserved `core/physics/ephemeris.js` 4-slot LRU `epochSnapCache` avoiding recomputation on paused frames & UI updates |
| Parameter Scheduler (`createParameterScheduler`) 100-event Burst | `100` visual redraws → **`1`** debounced heavy compute (`18.23 ms`) | Decouples responsive canvas pointer/slider redraws from heavy model recalculation (`debounceMs = 25 ms`) |
| Layer Manager (`createLayerManager`) 1,000 Conflict Toggles | `14.26 ms` (~`0.014 ms/toggle`) | Enforces `exclusiveGroup`, `conflictsWith`, and cascading `requires` checks in sub-millisecond time |
| All 9 Live Predict-First Challenges (`createWorkspaceChallengeEngine`) | `9/9` evaluated in `73.24 ms` (`8.14 ms` mean) | Evaluates real `gr.js`, `sr.js`, `geodesics.js`, `cosmology.js`, `astrophysics.js`, `ephemeris.js`, and `verify/` models |
| Full Backup Schema Roundtrip (`parseWorkspaceBackup`, 100 iterations) | `14.44 ms` (~`0.14 ms/roundtrip`) | Schema v2.0.0 validation including `adaptiveExperiments` per-entry sanitization |
| Scientific Reference Suite (`node tools/verify-cli.mjs`) | **`85/85` PASS** in `693.41 ms` | Full mathematical benchmark audit across all physics & geodesy domains |
| Staged Runtime Asset Bundle (`node tools/prepare-web.mjs`) | **`148` files, `4722.5 KB` raw** | Zero third-party npm packages, zero external network assets |

---

## 3. Scientific Integrity & Epistemic Classification Discipline

All five epistemic model classifications (`ScienceResult`) and Layers 1–5 disclosures remain strictly preserved and surfaced interactively in every adaptive `Layers` legend and `Insight` drawer:
- `EXACT_MODEL` (L1–L2): Analytical kinematics (rapidity `sr.js`), differential geodesy (`WGS84` Vincenty/Bowring), exact Schwarzschild/Kerr horizons & `W_0` clock offsets, CODATA 2022 Safe AST laws.
- `WEAK_FIELD_APPROX` (L2–L3): Solar PPN light bending (`4GM/(c²b)`), `EGM96 deg<=4` geoid undulation `N(φ, λ)` (`WEAK_FIELD_APPROX`), Vallado SGP4 within nominal `|Δt| ≤ 14 d` window.
- `NUMERICAL_SIM` (L4): Adaptive G7–K15 FLRW cosmology quadrature (`cosmology.js`), RK4 Schwarzschild orbits, Symplectic Yoshida-4 / `+1PN` N-Body (`nbody.js`).
- `EDUCATIONAL_VISUAL` (L5): Terrell–Penrose pinhole views, Flamm embedding cross-section, `48×` oblate Earth cross-section, `11°` magnetic dipole schematic, procedural Cosmos Cosmic Web filament overlay, `>90 d` circular SGP4 schematic rings.
- `HYPOTHETICAL` (L5): Constant-thrust relativistic drive presets, Phantom `w₀ < −1` dark energy, synthetic N-Body rogue spawners.

---

## 4. Verification Summary, Known Limitations & Hardware Disclaimer

- **Automated Regression Suite (`node --test tests/*.test.mjs`):** **`344/344` PASS across `109` test files** (`0` failed, `0` skipped — see [RELATIVMAP_V8_TEST_MATRIX.md](./RELATIVMAP_V8_TEST_MATRIX.md)).
- **Scientific Reference Benchmarks (`node tools/verify-cli.mjs`):** **`85/85` PASS** (`26` Jamshedpur corridors + Float64 cancellation audit).
- **Known Limitations:**
  - Physical Android WebView touch feel, GPU frame pacing on TIMEFLOW WebGL2/1, Android APK in-place upgrade over previous installs, and Capacitor native Filesystem/Share dialogs on **Realme 12x** remain **UNVERIFIED** during this offline Linux/Termux & Mock-DOM build cycle.
  - Procedural educational layers (`EDUCATIONAL_VISUAL` / `L5`) intentionally use synthetic geometry (e.g., schematic cosmic filaments, dipole field lines, procedural terrain/shader fallbacks where NASA maps omit bodies) and remain explicitly watermarked so they are never mistaken for empirical Gaia/DESI/SDSS/EGM2008 survey measurements.
  - Exported `relativmap.adaptive.v1.*` sandbox saves and history live in `localStorage` (alongside IndexedDB runs/datasets/packs) and should be exported via **Verify → System & Data → Full Backup JSON** before uninstalling or switching keystore signatures.
