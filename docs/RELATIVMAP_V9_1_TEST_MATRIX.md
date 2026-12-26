# RelativMap v9.1.0 — Automated QA, Physics Verification & Device Matrix

## 1. Host Environment & Observed Execution Scope

- **Host Platform:** Node.js `v26.13.1` on Termux (ARM64 Android userland) using headless `mock-dom.mjs` and Canvas 2D bounds instrumentation.
- **Physical Device Android WebView Telemetry (`Realme 12x`, 8 GB RAM):** **UNVERIFIED** inside this CLI session (interactive APK tap/scroll/WebGL shader cadence remains for live device confirmation using Checklist §4 below).

---

## 2. Automated Verification Ledger (Authoritative Runs)

| Suite / Tool | Command | Result | Scope Notes |
| :--- | :--- | :--- | :--- |
| **Scientific Benchmarks CLI** | `node tools/verify-cli.mjs` | **`85/85` PASSED** | Covers SR, GR, Geodesy + EGM96, FLRW Cosmology, Astrophysics, TIMEFLOW Ephemeris/SGP4/N-Body & Verify AST/Float64 (`26` Jamshedpur corridors) |
| **Web Runtime Staging** | `node tools/prepare-web.mjs <dir>` | **`162` files (`5170.8 KB`)** | Clean zero-dependency bundle excluding tests, docs, `node_modules/`, and Node-only loaders |
| **Learning Registry & Coverage** | `auditControlCoverage` & `validateHelpRegistry` | **`480/487` covered, `0` uncovered meaningful, `0` stale, `0` dupes** | `53` help entries, `14` 2D tutorials, `16` guided experiments, `7` documented view exclusions + `54` global chrome/modal exclusions |
| **Tutorial Canvas Bounds** | `tests/stage104-v91-learning-discovery.test.mjs` | **`0` text clips (`338×176` & `338×150`)** | Verified all `14` `renderTutorialCanvas` diagrams across all steps |
| **Full Automated Test Suite** | `node --test tests/*.test.mjs` | **`364/364` PASS** (`117` files, `0` fail, `0` skipped) | Covers unit, physics, WebGL/Canvas 2D, performance, backup/IDB, PWA/asset purity, & `v9.1.0` learning UX |

---

## 3. GitHub Actions CI & Signed Android APK Verification

- `.github/workflows/test.yml`: executes `node --test` and `node tools/verify-cli.mjs`.
- `.github/workflows/pages.yml`: builds staged `www/` and deploys offline PWA.
- `.github/workflows/build-apk.yml`: validates Debug & Signed Release APKs (`versionCode 90100`), confirms `@capacitor/filesystem` + `@capacitor/share`, and asserts presence of all v9.1.0 modules under `assets/public/`.

---

## 4. Physical Android Device Smoke Checklist (Realme 12x / APK Install — UNVERIFIED Offline)

1. Fresh or first-run launch opens **Welcome to RelativMap** cleanly and persists **Explore Freely / Skip** across restarts.
2. Top bar (`RelativMap`, context pill, **Discover**, **Clean**, **Manual**, offline dot) fits comfortably at ~360 px width without horizontal page overflow.
3. Tapping `?` in Atlas (`GPS`), Velocity (`Terrell` vs `Ruler`), Gravity (`Flamm 3D` vs `Shadow`), Transit, Cosmos, Observatory (`Sky Sphere` vs `HR`), TIMEFLOW, and Verify opens the Help Sheet without altering slider/simulation states.
4. Switching Depth (`Beginner / Balanced / Advanced`) updates Help Sheet explanations immediately.
5. Launching any of the `14` **2D Visual Tutorials**, adjusting Preview slider/toggle, tapping **Try in Live Workspace**, then tapping **Undo Last Apply** behaves smoothly without WebGL glitch or stall.
6. Guided Experiment walkthrough bar (`#rm-walkthrough-bar`) highlights targets cleanly above the bottom tabbar while keeping scrolling and gestures smooth.
