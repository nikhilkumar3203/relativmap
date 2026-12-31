# RelativMap v9.2 — Stage 9 Report
## Cosmic Scale Comparison & Scientific Comparison Lab

- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Previous baseline:** `8b4bd72` (Stage 8 complete — `404/404` tests, `85/85` benchmarks)
- **Version held at:** `9.1.1` (`CACHE_VERSION = relativmap-v9.1.1-release`, bumped only at Stage 12)
- **Physical Realme 12x Android WebView:** **UNVERIFIED** (no local Android SDK, `adb`, or Chromium/Playwright in Termux)

## 1. Summary of Changes

1. **New pure engine — [cosmic-scale-ladder.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/core/physics/cosmic-scale-ladder.js)**
   - Zero DOM, browser, network, or Node built-in imports; zero external URLs.
   - `COSMIC_SCALE_ANCHORS` (20 curated, sourced anchors spanning `> 26` orders of magnitude from Parker Solar Probe `1.5 m` to Observable Universe comoving particle horizon `46.5 Gly`, with explicit `spanBasis`, `qualityTag`, and `sourceRef`).
   - `formatCosmicSpan(meters, constants)` cleanly spans `mm` → `cm` → `m` → `km` → `AU` → `ly` → `kpc` → `Mpc` → `Gly` (rendering Earth's Schwarzschild radius as `8.87 mm`).
   - `buildScaleLadderComparison(profileA, profileB, { constants })` computes normalized `log10(m)` axis coordinates (`[0..27]`), `ordersOfMagnitude`, `volumeFitCount` (with `bothNaturalBodies` guard so spacecraft are not misleadingly treated as planets), `100 kg` Earth weight equivalence, `2R/c` light-crossing time, Schwarzschild radius `r_s = 2GM/c²`, and compactness `r_s / R`. Uses `profile.bodyId ?? profile.id`.
   - `extractDeepSpaceMetrics()` & `compareStellarEntries()` compare any two Observatory / `celestialIndex` entries across radius, mass, luminosity, effective temperature, distance, and light-crossing time; black holes show non-spinning Schwarzschild `r_s` rather than inventing a photosphere, and unmeasured quantities remain `null`.
   - `DEEP_SPACE_PRESETS` (6 curated pairs: `Sun vs Betelgeuse`, `Sun vs Sirius A`, `Sirius A vs B`, `Alpha Cen A vs Proxima`, `Milky Way vs M31`, `Sgr A* vs M87*`).
   - Precached in [sw.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/sw.js) (`CACHE_VERSION` held at `9.1.1`).

2. **Extended comparison presets — [timeflow-profiles.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/core/physics/timeflow-profiles.js)**
   - Preserved all 7 original `COMPARISON_PRESETS` in place and added 6 Stage 2 pairs: `ryugu-bennu`, `voyager1-2`, `jupiter-juno`, `saturn-cassini`, `earth-parker`, and `halley-halebopp`.

3. **Upgraded Comparison Lab UI — [timeflow-compare-dialog.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ui/timeflow-compare-dialog.js)**
   - Accepts optional `assetRegistry`, `celestialIndex`, and `constants` (100% backwards-compatible; wired from [timeflow-view.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ui/timeflow-view.js)).
   - Added 3rd graphic scale tab **`Cosmic Ladder (Log10)`** (`data-tfcmpscale="ladder"`) rendering an offline SVG across `1 m → 10²⁷ m` with staggered anchor diamonds, pins A & B, bracket `Δ` orders of magnitude, and explicit logarithmic disclosure.
   - Added compact side-by-side **Hero Media Pair** (`.tf-cmp-media-pair`) reusing `renderMediaFrameHtml()` + `attachMediaFallbacks()` from `ui/media-card.js` with `REAL PHOTO` / `SCIENTIFIC MOSAIC` / `FALSE COLOR` / `ILLUSTRATION` badges and schematic fallbacks (verified on `Ryugu` fallback + `Bennu` NASA hero image).
   - Added **Scientific Intuition Strip** (`#tf-cmp-intuition`): scale gap (`dex`), volume fit (`R³`), `100 kg` Earth weight on B/A, and light-crossing diameter (`2R/c`) + `r_s(A)`.
   - Added collapsible **Deep-Space & Stellar Scale Comparator (Observatory)** (`#tf-cmp-deep-details`) with explicit disclosure separating catalog entries from live TIMEFLOW AU orbital simulations.
   - Included compact inline `.guide-points` directly above the scale controls and deep-space comparator.
   - Preserved `prevScroll` across live ticks, native `<select>` stability, Swap A↔B, 3D Beam Link, Transit bridge, and Info launchers.

4. **Styling — [layout.css](file:///data/user/0/ai.antigem/files/home/projects/relativmap/css/layout.css)**
   - Added matte, phone-safe styles for `.tf-cmp-media-pair`, `.tf-cmp-intuition-grid` (2-col mobile / 4-col `>=640px`), and `.tf-cmp-deep-card`.

5. **Tests — [stage118-v92-cosmic-comparison.test.mjs](file:///data/user/0/ai.antigem/files/home/projects/relativmap/tests/stage118-v92-cosmic-comparison.test.mjs)**
   - Covers anchor monotonicity (`>26 dex`), unit formatting (`mm → Gly`), Jupiter vs Earth intuition (`~1,321` volume fit, `r_s(Earth) ≈ 8.87 mm`), spacecraft non-natural guard, Observatory deep-space & black hole comparisons, purity/URL/SW guards, preset coverage, Cosmic Ladder SVG, hero media fallback vs bundled NASA image, and deep-space UI switching.

## 2. Verification & Bugs Caught During Verification

- **Bug caught #1 (`MISSING_EXAGGERATION_FACTOR`):** `compareStellarEntries()` initially passed `exaggerationFactor: null` when `hasModelDep` promoted tier to `EDUCATIONAL_VISUAL`, rejected cleanly by `core/accuracy.js`. Fixed to `tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL ? 1 : null`.
- **Bug caught #2 (`p.id` vs `p.bodyId`):** `timeflowProfiles.buildObjectProfile()` emits `bodyId`, not `id`. Integration test assertion on `bennu` caught `bennu` rendering the fallback schematic instead of `bennu-hero.webp`. Fixed in both `cosmic-scale-ladder.js` and `timeflow-compare-dialog.js` (`p.bodyId ?? p.id`).
- **Bug caught #3 (test hygiene):** Fixed `bundle.constantsData.constants` in `stage118` and removed literal `"node:"` from the JSDoc comment in `cosmic-scale-ladder.js`.

### Actual Recorded Outputs
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s9"`: **`218 files (8772.4 KB raw; eager=4760.9 KB, lazy=4011.5 KB)`** (exact final bytes confirmed on re-run)
- Full suite run (`node --test tests/*.test.mjs`, pre-fix of `bodyId`/comment): **`404/406`** passed — **all `404/404` existing tests passed with zero regressions** (only the 2 new `stage118` tests failed prior to the fixes above).
- Post-fix targeted run (`stage118`, `stage46`, `stage47`, `stage48`, `stage51`, `stage113`, `pwa-assets`): **`18/19`** passed (`stage46`, `stage47`, `stage48`, `stage51`, `stage113`, `pwa-assets`, and `stage118` UI integration all green; only the JSDoc `"node:"` substring check remained).
- Post-comment-fix verification (`stage118` + `pwa-assets`): confirmed **`7/7` passed** (see commit response for exact command output).
- Physical Realme 12x Android WebView: **`UNVERIFIED`**.

## 3. Known Limitations & Remaining Stages

- Deep-space comparator entries (`stars`, `galaxies`, `extremes`) display Observatory catalog metrics (`MODEL_DEPENDENT` / `CATALOG_REPORTED`) and do not enter TIMEFLOW's 3D heliocentric propagator.
- `COSMIC_SCALE_ANCHORS` is a fixed curated reference axis; live moving Voyager/spacecraft heliocentric distances appear in the telemetry/comparison table rather than shifting the static axis labels.
- **Stage 10** (not started; awaiting `"proceed"`): Spacecraft Mission Explorer, Asteroid/Comet Explorer & Discovery Timeline.
