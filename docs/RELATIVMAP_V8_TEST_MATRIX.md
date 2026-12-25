# RelativMap v8.0.0 — Verification & Test Matrix

- **Version:** `v8.0.0` (`versionCode 80000`)
- **Service Worker Cache:** `relativmap-v8.0.0-release`
- **Verification Discipline:** Results are strictly separated into **(1) Automated Node.js & Mock-DOM Verification**, **(2) Static/CI Android Packaging & Signing Verification**, and **(3) Physical Android Hardware WebView Verification (`UNVERIFIED` until interactively tested on Realme 12x)**.

---

## 1. Automated Verification Matrix

| Suite / Command | Scope Covered | Status | Notes |
| :--- | :--- | :--- | :--- |
| `node --test tests/*.test.mjs` | Full regression suite across legacy Stages 1–89 plus Stages 90–96 (v8.0 Stages 1–7) | **PASS (`344/344` across `109` files)** | Zero external dependencies, zero skipped tests |
| `node tools/verify-cli.mjs` | All `85/85` published & analytical benchmarks, `26` Jamshedpur corridors, Float64 cancellation audit | **PASS (`85/85`)** | Verified cleanly on Node.js with zero third-party packages |
| `node tools/prepare-web.mjs` | Offline PWA & Capacitor `www/` web bundle staging | **PASS (`148` files, `4722.5 KB` raw)** | Excludes `tests/`, `docs/`, `.git`, keystores, and `core/data-node.js` |
| `tests/stage90-interaction-engine.test.mjs` | Core Interaction Engine (`createLayerManager`, `createParameterScheduler`, `createExperimentController`, `createTimelineController`, `compareExperimentScenarios`, `createExperimentStateManager`, `createSandboxChallengeEngine`), sticky CSS scroll-safety & Mock-DOM mount | **PASS (`5/5`)** | Confirms non-locking `.workspace-area` overflow & sticky bounds |
| `tests/stage91-atlas-v8.test.mjs` | Atlas 2.0: sticky viewport, EGM96/Somigliana mutual exclusion, 11° dipole schematic `L5`, clickable satellites, UTC timeline & linked altitude lab | **PASS (`1/1`)** | Mock-DOM interactive events & telemetry validation |
| `tests/stage92-gravity-velocity-v8.test.mjs` | Gravity 2.0 (7 subtabs, Flamm `L5` vs Scale-Shadow, `-GM/r²` vectors, Compare, Insight) & Velocity 2.0 (5 subtabs, Ruler `MEASUREMENT` vs Terrell `OPTICAL`, Andromeda & Collisions) | **PASS (`2/2`)** | Full teardown & zero sticky lock verified |
| `tests/stage93-obs-cosmos-transit-v8.test.mjs` | Observatory 2.0 (HR ↔ ICRS J2000 Celestial Sphere, Gaia errors), Cosmos 2.0 (Horizons, `L5` procedural Cosmic Web disclosure), Transit 2.0 (Voyages/Twin/Ping + Saved dock hide) | **PASS (`3/3`)** | Mock Canvas 2D draw checks + cleanup |
| `tests/stage94-timeflow-verify-v8.test.mjs` | TIMEFLOW 2.0 (sticky `#tf-canvas-stage`, `tfLayerManager`, synced `Fullscreen`, Compare/Presets) & Verify 2.0 (`bench-error` residual chart, auto-hide on `eq`/`system`, Compare/Presets) | **PASS (`2/2`)** | Exercises WebGL/2D fallback & Verify residual plotter |
| `tests/stage95-sandbox-gameplay-v8.test.mjs` | Stage 6 pure `historyList` & persistence, Backup v2 `adaptiveExperiments`, all 9 live Predict-First inquiries across 8 workspaces, named setup persistence across remount | **PASS (`3/3`)** | Verifies all 8 views expose enabled `Predict` drawer |
| `tests/stage96-v8-release.test.mjs` | Stage 7 release parity (`8.0.0`, `80000`, `relativmap-v8.0.0-release`), `sw.js` complete precache, strict offline/DOM audit, cross-workspace typed bus handoffs, 8-view mount/hide/restore/destroy lifecycle & `docs/` parity | **PASS (`3/3`)** | Validates end-to-end integration before release tag |

---

## 2. CI / GitHub Actions Workflow Matrix

| Workflow | Trigger | Verified Pipeline Steps | Verification State |
| :--- | :--- | :--- | :--- |
| `.github/workflows/test.yml` | Push / PR to `main` | `node --test` + `node tools/verify-cli.mjs` on Node 22 | Configured for automated post-push CI |
| `.github/workflows/pages.yml` | Push to `main` | `node --test` + `node tools/prepare-web.mjs www` + GitHub Pages artifact deploy | Stages 148 offline runtime files with `.nojekyll` |
| `.github/workflows/build-apk.yml` | Tag `v8.0.0` / `workflow_dispatch` | `node --test`, `verify-cli.mjs`, `prepare-web.mjs www`, ephemeral Capacitor 6 install & `cap sync android`, `configure-android-release.mjs` (`8.0.0` / `80000`), Debug & Signed Release APK asset checks (including `core/sandbox-challenges.js`, `core/interaction-engine.js`, `ui/adaptive-workspace.js`), `apksigner verify --print-certs`, `sha256sum` | Verifiable locally only after CI run completion & APK download |

---

## 3. Physical Android Hardware Test Checklist (**UNVERIFIED — Realme 12x**)

Actual Chromium Android WebView touch physics, portrait/landscape `position: sticky` compositing, GPU shader thermals, and in-place sideloading on **Realme 12x (8 GB physical RAM)** are **UNVERIFIED** in Node/Mock-DOM. After installing signed `app-release.apk` (`versionCode 80000`) over `v7.0.0`/`v7.6.0-alpha.1` (preferably after exporting a JSON backup first):

1. **In-Place Upgrade & Airplane Mode Boot:** Confirm `versionCode 80000` installs over existing Release APKs without keystore conflict (`C=IN, O=Nikhil Kumar, CN=RelativMap`), launches directly into Atlas 2.0 interactive globe with zero blank frames, and opens all 8 workspaces in Airplane Mode (`Offline` amber indicator, `sw.js` `relativmap-v8.0.0-release`).
2. **Scroll-Safe Sticky Viewport:** In portrait across **Atlas, Velocity, Gravity, Observatory, Cosmos, Transit, TIMEFLOW**, scroll sliders down inside `.rm-controls-sheet` — confirm `.rm-viewport-dock` remains pinned without blocking vertical scroll or horizontal toolbar scrolling. Rotate to landscape (`max-height <= 540px`) and confirm dock unpins smoothly cleanly for scrolling.
3. **Atlas 2.0 Direct Earth Lab:** Tap globe to move site pin; switch **Layers** between `EGM96 deg<=4 (L3)` and `Somigliana g(φ) (L1)` and adjust `11°` magnetic dipole / atmosphere opacity sliders; scrub **Time** UTC slider & linked A/B altitude sliders.
4. **Gravity & Velocity 2.0:** Confirm mutual exclusion (`Flamm L5` vs `Shadow`; `Ruler MEASUREMENT` vs `Terrell OPTICAL`), inspect `Insight` WHY drawers & `Compare A↔B` diffs, and confirm touch drag inside gravitational lensing / Minkowski / Light Clock stages does not fight page scrolling.
5. **Observatory & Cosmos 2.0:** Toggle Observatory `HR Diagram ↔ ICRS J2000 Celestial Sphere`, tap Stars A & B to inspect great-circle angular separation; toggle Cosmos `L5` Procedural Cosmic Web overlay and confirm visible procedural non-survey notice.
6. **Transit, TIMEFLOW & Verify 2.0:** Toggle Transit `Dual-Frame Track ↔ β/γ Profile`; verify dock auto-hides cleanly on Transit `Saved Runs` and Verify `Equations & Laws` / `System & Data`; toggle TIMEFLOW `Fullscreen` / `Layers` / `Free-Flight` joystick + `Benchmark Residuals` chart in Verify.
7. **Stage 6 Persistence, History Replay & Predict Drawer:** Name and save a custom setup in `Presets`, restart the app to verify `localStorage` persistence, tap a `Recent Experiment History` item to replay it, test at least 2 `Predict` live hypothesis inquiries (e.g., Gravity Black Hole Tides & TIMEFLOW 1PN Precession), and round-trip via **Verify → System & Data → Full Workspace Backup Export & Import**.
