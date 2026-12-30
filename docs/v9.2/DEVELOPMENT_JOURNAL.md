# RelativMap v9.2 — Development Journal

> Master Development Controller — 13-Stage Plan (`Stages 0–12`), branch `feat/relativmap-v9.2-premium-exploration`, base `v9.1.1` @ `42d32d69db71c3dacec0adc1faa7ff0661d07f8c`.
> Target release: `v9.2.0` (`versionCode = 90200`). Stop after every stage for explicit user approval.

---

## Stage 0 — Source Audit & v9.2 Architecture

- **Status:** Complete (docs & branch creation only; zero source, asset, or test modifications)
- **Branch:** `feat/relativmap-v9.2-premium-exploration` (branched cleanly from `v9.1.1` @ `42d32d6`)
- **Report:** [STAGE_0_AUDIT.md](STAGE_0_AUDIT.md)
- **Key findings:**
  - Verified exact v9.1.1 footprint (`27M` repo, `1.9M` `data/`, `745.5 KB` / `21` WebP textures, `4.9 MiB` signed APK).
  - Identified reusable foundations (`visual-engine.js`, `timeflow-webgl.js`, `atlas-webgl.js`, `globe-canvas.js`, `texture-manager.js`, `timeflow-profiles.js`, `timeflow-info-dialog.js`, `timeflow-compare-dialog.js`, `countries-110m/50m.json`).
  - Documented exact gaps: `23/40` TIMEFLOW bodies lack dedicated `.webp` textures; no byte-based VRAM cap or manifest-driven loader in `texture-manager.js`; no hero photography in `timeflow-info-dialog.js`; distant stars already live in `observatory-catalog.json` (`26` stars); Atlas lacks country metadata, country globe labels, `500–1,000` read-only cities, search bar, 3-tier zoom-LOD, and Jharkhand `24`-district expansion.
  - Designed clean separation keeping `data/gazetteer.json` (`30` editable anchors) intact and splitting `sw.js` eager precache (`< 8 MB`) from `prepare-web.mjs` bundled-in-APK lazy media (`~20–45 MB` target APK).
  - Locked test invariants (`pwa-assets.test.mjs` zero `http(s)://` in app code, pure `core/`, `countries-110m` = `177`, `countries-50m` = `241`, `stage104`–`stage109`, `85/85` benchmarks).
- **Tests:** Verified at baseline `42d32d6` (`380/380` local & CI, `85/85` benchmarks); not re-run in Stage 0 because zero runtime/test files changed. Realme 12x Android WebView runtime: **UNVERIFIED**.

---

## Upcoming Stages (Not Started)

- **Stage 1:** Premium Visual System & Asset Architecture *(awaiting `"proceed"`)*
- **Stage 2:** TIMEFLOW Celestial Object Library
- **Stage 3:** Bundled Celestial Imagery & Textures
- **Stage 4:** Premium Reusable Object Information Windows
- **Stage 5:** Global Atlas Country & Capital Database
- **Stage 6:** Global Atlas Cities Database
- **Stage 7:** Adaptive 3-Tier Zoom-LOD Cartography & Globe Labels
- **Stage 8:** Jharkhand Geographical Expansion
- **Stage 9:** Cosmic Scale Comparison & Scientific Comparison Lab
- **Stage 10:** Spacecraft Mission Explorer, Asteroid/Comet Explorer & Discovery Timeline
- **Stage 11:** Cinematic Interaction, Smooth Transitions & Mobile UX Polish
- **Stage 12:** Full Regression, Performance, Signed CI APK Build & v9.2.0 Release Handover
