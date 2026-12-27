# RelativMap v9.1.1 — Release Notes

- **Release:** `v9.1.1`
- **Android Version:** `versionName = 9.1.1`, `versionCode = 90101` (monotonic upgrade over `v9.1.0` / `90100`, `v9.0.1` / `90001`, `v8.0.0` / `80000`, `v7.0.0` / `70000`, `v6.6.0` / `60600`)
- **Branch:** `feat/relativmap-9.1.1-hardening` (branched cleanly from `v9.1.0` @ `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b`; `v9.1.0` tag untouched)
- **Theme:** UX, Tutorial Targeting & Scientific Explainer Hardening

---

## Summary of Hardening Stages (Stages 0–6)

### Stage 0 — Source Audit & Baseline Verification (`3bdb364`)
- Traced all three v9.1.0 usability and scientific-integrity defects directly in source (`docs/v9.1.1/STAGE_0_AUDIT.md`) and reproduced the `v9.1.0` baseline (`364/364` tests, `85/85` benchmarks).

### Stage 1 — Contextual Help Precision (`1738e4c`)
- Replaced single-trigger-per-card shadowing with dedicated `GROUP_HELP_ANCHORS` and dynamic inline triggers (`transit.saved.runs`, `timeflow.explorer.camera`, `timeflow.moons.explorer`).
- Added `auditRenderedHelpTriggers()` separating **Tier A** (Registry), **Tier B** (Control Mapping), and **Tier C** (Actual rendered `.rm-help-q` DOM triggers).
- Result: **`94` visible `.rm-help-q` triggers**, **`53/53` entries exposed**, `0` invalid, `0` duplicate, `0` orphaned, `0` shadowed multi-entry cards, `0` uncovered groups.
- Fixed `meta.tagline` → `meta.summary || meta.label` tooltip, deduplicated `sheetEl` listeners, fixed ISS `−28.5` → `−24.64 μs/d`, moved `tf-reset-target` to `timeflow.time.ephemeris`, and added mobile `.rm-help-q--inline` touch-target CSS.

### Stage 2 — Tutorial Targeting Accuracy (`d356d2a`)
- Eliminated all positional `controlIds[idx]` / `controlIds[0]` targeting in `ui/help-ui.js`.
- Declared explicit `stepTargets` on all **53** help entries (**140** steps) and explicit `id` + `targetControlId` on all **16** `DISCOVERY_EXPERIMENTS` (**33** steps): **`173` total steps audited (`162` explicit IDs, `11` explicit conceptual `null`, `0` issues)**.
- Fixed semantic mismatches (`atlas.workspace.overview`, `atlas.gps.drift`, `exp-eclipse-lensing`, `exp-stars-3d-parallax`, `exp-map-projection-distortion`, `cosmos.distances.lab.controlIds`).
- Added workspace-scoped DOM highlighting (`panel-obs` aware), wrong-workspace/missing-DOM `.rm-walk-warn` fallback, ancestor `<details>` auto-expand, per-step `subtab`, and removed silent `TUTORIAL_SPECS[0]` fallback in `ui/tutorial-engine.js`.

### Stage 3 — Scientific Result Explainer Integrity (`b1f7efe`)
- Added `EXPLAIN_PROVENANCE` (`ACTIVE_CALCULATION`, `GENERAL_CONCEPT`, `ILLUSTRATIVE_EXAMPLE`), `EXPLAIN_PROVENANCE_META`, and frozen `createExplainContext()` in `core/learning/discovery-catalog.js`.
- Added `explainRev` + live `getExplainContext()` on **all 8 views** (`atlas`, `velocity`, `gravity`, `transit`, `cosmos`, `observatory`, `timeflow`, `verify`).
- Removed every hardcoded fallback (Gravity `2.5 r_s`, Transit `4.2465 ly` Proxima default, Atlas static `+45.85 − 7.21 = +38.64`, TIMEFLOW `Date.now()`, Verify `(-12)`, stale `−28.5 μs/d` / `+45.79` prose, and fake `last*Snap || { ... }` defaults in both `build*InsightPayload()` and `onCaptureScenario()`).

### Stage 4 — Learning Experience Refinement (`0eb88b2`)
- Made **Beginner**, **Balanced**, and **Advanced** learning modes genuinely, structurally, and pedagogically distinct in `resolveContextualHelp()` & `ui/help-ui.js` while keeping identical scientific facts, equations, and `accuracyClass`.
- Enriched all **14** `TUTORIAL_SPECS` with explicit `objective`, `conclusion`, and validated `exploreNext` links rendered in `#rm-tutorial-dialog`.
- Added pure 30-term offline **`SCIENTIFIC_GLOSSARY`** powering Beginner Key Terms in `#rm-help-sheet`, unified offline search (`kind: 'glossary'`, `badge: 'CONCEPT'`), and browsable workspace-filtered Discovery cards.
- Fixed `gravity.lensing.lab` step 0 prose (`"or Source Offset slider"` → `"or tap Align Einstein Ring / Offset Double Image"`).

### Stage 5 — Cross-Workspace Integration & Mobile Hardening (`1581704`)
- Fixed a real-browser `TypeError` on the Adaptive Sheet Bar **Explain Result** button (`panelEl.dispatchEvent({ type: ... })` → direct `onExplainKey` + `new CustomEvent(...)` fallback).
- Added `WeakSet` idempotency on `attachWorkspaceRoot()` and `dispose()` cleanup across `ui/help-ui.js`, `ui/tutorial-engine.js`, and `ui/discover-view.js`.
- Upgraded `onWorkspaceActivated()` to close stale cross-workspace `#rm-help-sheet` overlays, hide foreign walkthrough bars while clearing highlights, and restore bar + exact target highlight upon returning.
- Added `workspaceHistory`, `closeTopOpenDialog()`, `navigateBack()`, `popstate`, and `visualViewport` `--rm-vvh` keyboard-height tracking in `ui/app.js`.
- Hardened mobile WebView CSS (`body:has(dialog[open])`, `overscroll-behavior: contain`, `overflow-wrap: anywhere`, wrapping Discovery search row, 1-col `max-width: 480px` grids, `max-height: 540px` landscape/keyboard rules, `max-height: 36dvh` walkthrough bar).
- Added `ignoreSearch: true` cache fallback and `503 Offline` catch in `sw.js` (`relativmap-v9.1.1-release`).

### Stage 6 — Full Regression, Release & Final Handover
- Bumped `package.json`, `index.html`, `sw.js`, `ui/manual-content.js` (`MANUAL_VERSION`), `README.md`, `RELEASE.md`, and parity tests (`stage104`, `stage109`) to `9.1.1` / `90101`.
- Preserved full historical lineage strings in `README.md` so all 122 automated test files pass (`380/380`) with zero weakened assertions.
- Produced complete `docs/v9.1.1/*` release documentation, tagged `v9.1.1`, triggered the Capacitor 6 GitHub Actions signed APK build, and packaged `RelativMap-v9.1.1-Final-Handover.zip`.

---

## Upgrade & Safety Notes
- Offline PWA clients receive `relativmap-v9.1.1-release` automatically on reload online.
- Signed Android Release APKs (`versionCode 90101`) upgrade seamlessly in place over persistently signed releases `v5.1.0–v9.1.0` (`versionCode 50100–90100`).
- Physical Realme 12x Android WebView testing remains **UNVERIFIED** in this Termux build environment; see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) for the on-device smoke-test checklist.
