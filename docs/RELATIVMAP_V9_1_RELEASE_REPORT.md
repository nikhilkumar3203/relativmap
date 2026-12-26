# RelativMap v9.1.0 — Interactive Learning, Contextual Help & Scientific Discovery Release Report

- **Release Version:** `v9.1.0`
- **Android `versionCode`:** `90100` (monotonically upgrades in place over `v9.0.1` `90001`, `v9.0.0` `90000`, `v8.0.0` `80000`, etc.)
- **Baseline:** `v9.0.1` (`840ad5f360b081cecc555692aad07e0231c570e2`)
- **Service Worker Cache:** `relativmap-v9.1.0-release` (`162` precached offline runtime files, `5170.8 KB` raw)
- **Physical Android WebView Hardware Telemetry (Realme 12x):** **UNVERIFIED** (all Node.js logic, Canvas bounds, Mock-DOM lifecycle, offline purity, and CI APK build/signing steps verified; on-device Android touch/GPU verification requires live APK install).

---

## 1. Delivered Capabilities

1. **Universal Mode-Aware Contextual Help (`?` + `#rm-help-sheet`)**:
   - `53` source-verified help entries covering `480` interactive controls across all 8 workspaces (`0` uncovered meaningful controls, `0` stale IDs).
   - Progressive depth switcher (`Beginner`, `Balanced`, `Advanced`) persisting locally via `createLearningPreferencesManager` without resetting active experiments.
   - Live mode detection (`Meridian Slice` vs `2D Map`, `OPTICAL Terrell` vs `Ruler`, `3D Well (L5)` vs `Scale-Shadow`, `ICRS Sky Sphere` vs `HR`, `Free-Flight` vs `Orbit`, `True 1:1`, `Benchmark Residuals`) and non-blocking step highlights (`#rm-walkthrough-bar`).

2. **Interactive 2D Visual Tutorial Engine (`14` Tutorials)**:
   - Native offline Canvas 2D renderer ([`render/tutorial-canvas.js`](../render/tutorial-canvas.js)) bound live to `core/physics/*` modules.
   - Strict isolation between Preview sandboxing and explicit reversible **Try in Live Workspace** transfers with 1-tap **Undo Last Apply**.

3. **First-Run Welcome & Discovery Centre (`#rm-welcome-dialog`, `#rm-discover-dialog`)**:
   - Skippable/replayable welcome experience launching cleanly into the `GPS Clocks` starter experiment or free exploration.
   - `10` Discovery categories, `16` guided experiments (`Beginner` / `Intermediate` / `Advanced`), `8` Workspace Overview cards, and instant deterministic local search across all modules and manual chapters.

4. **Plain-Language Result & Chart Interpreter (`? Explain Result`) paired with Bidirectional Offline Manual (`MANUAL_VERSION = '9.1.0'`)**:
   - Summarizes numerical values, units, chart axes/colors, magnitude significance, and `"What This Does NOT Imply"` without hiding model assumptions or `L1–L5` accuracy classifications.
   - Preserves `learningPreferences` inside `core/workspace-backup.js` JSON export/restore.

---

## 2. Verification Summary

- `node tools/verify-cli.mjs`: **`85/85` scientific benchmarks passed** (`0` failures).
- `node tools/prepare-web.mjs`: **`162` runtime files (`5170.8 KB` raw)** staged with zero external URLs or CDN links.
- `node --test tests/*.test.mjs`: **`364/364` tests passed across `117` test files (`0` failures, `0` skipped)** (including [`tests/stage104-v91-learning-discovery.test.mjs`](../tests/stage104-v91-learning-discovery.test.mjs) verification prior to final git tag).
