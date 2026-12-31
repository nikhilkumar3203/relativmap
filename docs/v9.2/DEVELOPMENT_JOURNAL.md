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

## Stage 1 — Premium Visual System & Asset Architecture

- **Status:** Complete
- **Report:** [STAGE_1_REPORT.md](STAGE_1_REPORT.md)
- **Key changes:**
  - Created `data/assets-manifest.json` indexing all `21` verified WebP textures (`763,410 B`), VRAM budgets (`0`/`48 MiB`/`96 MiB`), `corePrecacheTargetBytes` (`8 MiB`), `bundledMediaTargetBytes` (`45 MiB`), and `bundledExtras`.
  - Created pure `core/assets/asset-registry.js` (`MEDIA_KINDS`, `validateAssetManifest()`, `selectBestAssetVariant()`, `estimateTextureVramBytes()`, `createMediaFallbackSpec()`, `createAssetRegistry()`).
  - Created reusable `ui/media-card.js` with provenance badges, lazy decoding, and honest `onerror` `ILLUSTRATION` SVG fallback.
  - Upgraded `render/texture-manager.js` with byte-budgeted LRU VRAM eviction, `registerCatalogEntries()`, `disposeUnused()`, and `vramBudgetBytes` / `vramUtilization` status metrics.
  - Split `tools/prepare-web.mjs` & `sw.js` into eager core precache vs lazy `${CACHE_VERSION}-media` bundled media (`CACHE_VERSION` held at `9.1.1` until Stage 12).
  - Exported `loadAssetsManifestFromDisk()` in `core/data-node.js`; added matte media tokens/styles in `css/tokens.css` & `css/layout.css`; added `tests/stage110-v92-asset-architecture.test.mjs` (`5` tests).
- **Verified results:**
  - `stage110`: **`5/5 pass`** (`1,953.4 ms`)
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`165 files (5332.4 KB raw; eager=4593.7 KB, lazy=738.7 KB)`**
  - `node --test tests/*.test.mjs`: **`385/385 pass, 0 fail, 0 cancelled, 0 skipped`** (`99,107.0 ms`, `123` files)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `eb699dc` — `feat(v9.2): Stage 1 asset manifest, VRAM budget LRU, lazy SW split & media frame`

---

## Stage 2 — TIMEFLOW Celestial Object Library

- **Status:** Complete
- **Report:** [STAGE_2_REPORT.md](STAGE_2_REPORT.md)
- **Key changes:**
  - Expanded `data/timeflow-catalog.json` from `40 → 49` Solar System bodies (`+2` asteroids: `ryugu`, `psyche`; `+1` comet: `hale-bopp`; `+6` spacecraft: `voyager-2`, `new-horizons`, `parker-solar-probe`, `juno`, `cassini` [retired 2017-09-15], `artemis-1` [completed 2022-12-11]) with matching 7-section offline profiles in `data/timeflow-profiles.json`.
  - Fixed `core/physics/ephemeris.js` `planetocentric-kepler` branch to preserve `Boolean(body.isArtificial)` and `body.perturbationWarning` caveats.
  - Created pure `core/celestial-index.js` uniting `49` TIMEFLOW bodies + `26` Observatory stars (merging `sun` with zero duplication) + `19` exoplanets + `13` galaxies + `11` extremes + `5` events = **`122` distinct canonical records** with bidirectional `crossLinks`, ranked `search()`, and `assetRegistry` visual lookup.
  - Wired `assetRegistry` and `celestialIndex` into `core/engine.js`, loaded `assets-manifest.json` in `core/data-node.js` & `ui/app.js`, and precached `./core/celestial-index.js` in `sw.js` (`CACHE_VERSION` held at `9.1.1`).
  - Added `tests/stage111-v92-celestial-library.test.mjs` (`4` tests) and updated legacy `40`-body count expectations in `stage31`, `stage32`, `stage36`, `stage46`, `stage48` (plus Jupiter child `juno`), `stage55`, `stage56`, and `stage57`.
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`166 files (5370.8 KB raw; eager=4632.1 KB, lazy=738.7 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`388/389` passed, `1` failed** (`stage32:89` spacecraft filter count `'5'` vs `'11'`), followed by targeted `stage32` re-run **`3/3` passed**.
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `7b28e54` — `feat(v9.2): Stage 2 expand TIMEFLOW celestial library & shared celestial index`

---

## Stage 3 — Bundled Celestial Imagery & Textures

- **Status:** Complete
- **Report:** [STAGE_3_REPORT.md](STAGE_3_REPORT.md)
- **Key changes:**
  - Downloaded, visually QA'd on contact sheets (catching & replacing 6 suboptimal candidates: `jupiter`, `mars`, `neowise`, `voyager-1`, `jwst`, `bennu`), and encoded **`46` verified U.S. Public Domain NASA/ESA/JPL/JHUAPL/SwRI/STScI/GSFC WebP hero images** into `data/media/*.webp` (`2,837,142 B` / `2.71 MB` exact; `2.9M` on disk).
  - Covers **`43/49` TIMEFLOW bodies** + **`3` Observatory landmarks** (`andromeda-m31`, `milky-way`, `crab-nebula-pulsar`); `23` `REAL_PHOTO`, `12` `SCIENTIFIC_MOSAIC`, `6` `FALSE_COLOR_DATA`, `5` `ILLUSTRATION`. Kept `6` bodies (`ryugu`, `haumea`, `makemake`, `pallas`, `hygiea`, `apophis`) on honest `ILLUSTRATION` SVG fallbacks.
  - Preserved all `21` existing `data/textures/*.webp` surface maps (`763,410 B`) untouched; total visual library = `67` WebP assets (`3.43 MB`).
  - Indexed all `46` lazy assets in `data/assets-manifest.json` (URL-free) and documented full NASA IDs & source URLs in `TEXTURE_ATTRIBUTION.md`.
  - Added `tests/stage112-v92-bundled-media.test.mjs` (`3` tests) and updated `stage110` & `stage111` pre-Stage-3 assertions cleanly.
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`212 files (8182.8 KB raw; eager=4673.4 KB, lazy=3509.3 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`391/392` passed, `1` failed** (`stage110:178` expected `earth.webp`, actual `earth-hero.webp`), followed by targeted `stage110` re-run **`5/5` passed**.
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `32b42f3` — `feat(v9.2): Stage 3 bundle 46 verified NASA PD WebP hero images with visual QA`

---

## Stage 4 — Premium Reusable Object Information Windows

- **Status:** Complete
- **Report:** [STAGE_4_REPORT.md](STAGE_4_REPORT.md)
- **Key changes:**
  - Upgraded `ui/timeflow-info-dialog.js` with `assetRegistry`-backed hero gallery & surface/ring layer switcher (`Hero Image`, `Global Surface Map`, `Magellan Radar Map`, `Cloud Deck`, `Night Lights`, `Ring Optical Profile`), tap-to-zoom fullscreen `#tf-media-lightbox`, `"3D view not to scale"` chip, color-coded spacecraft Mission Status pills (`Retired`/`Completed` amber `warn` vs `Active` teal `exact`), `celestialIndex`-driven Related Objects cross-links, and Explore Further experiment launchers (`Gravity`, `Transit`, `Compare A/B`, `Observatory`) with inline `.guide-points`.
  - Exported reusable `createObjectInfoModal()` for Observatory/other workspaces (`andromeda-m31`, `milky-way`, `crab-nebula-pulsar`, `sirius-a`, etc.).
  - Extended `ui/media-card.js` with optional `fitMode: 'contain'` and `zoomable`, wired `assetRegistry`/`celestialIndex` + `'observatory'` bridge in `ui/timeflow-view.js`, and added matte gallery/lightbox styles in `css/layout.css`.
  - Added `tests/stage113-v92-object-info-window.test.mjs` (`3` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`212 files (8200.2 KB raw; eager=4690.8 KB, lazy=3509.3 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`395/395` passed, `0` failed, `0` cancelled, `0` skipped** (`157,007.7 ms`)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `4b414ce` — `feat(v9.2): Stage 4 premium object info window, hero gallery, lightbox & cross-links`

---

## Stage 5 — Global Atlas Country & Capital Database

- **Status:** Complete
- **Report:** [STAGE_5_REPORT.md](STAGE_5_REPORT.md)
- **Key changes:**
  - Built `data/atlas-countries.json` (`152.9 KB`, URL-free) from GeoNames (`CC BY 4.0`) + `mledoze/countries` (`ODbL`/`MIT`) + Natural Earth (`Public Domain`): **`253`** entries (`193` UN members, `194` sovereign countries, `51` territories, `8` special/disputed entities with neutral `statusNote`, `248` capitals / `245` verified `PPLC` coords, `177/177` 110m & `240/241` 50m TopoJSON parity). Kept `data/gazetteer.json` (`30` anchors) untouched.
  - Created pure `core/geo/atlas-gazetteer-db.js` query/search module, `ATLAS_DATA_ATTRIBUTION.md`, and `tests/stage114-v92-atlas-countries.test.mjs` (`2` tests).
  - Registered `data/atlas-countries.json` in `data/assets-manifest.json` `bundledExtras`, routed lazily in `sw.js`, precached `./core/geo/atlas-gazetteer-db.js`, and exported `loadAtlasCountriesFromDisk()` in `core/data-node.js`.
  - Audited & fixed `membership.un` path, Natural Earth `'036'` collision (`Australia`), capital IANA `primaryTimezone`, and `UMI.area_km2` `0.0 → null` sentinel.
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`214 files (8357.6 KB raw; eager=4695.4 KB, lazy=3662.2 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`396/397` passed, `1` failed** (`stage114` caught `UMI.area_km2 = 0.0`), followed by targeted `stage114` + `stage110` + `pwa-assets` re-run **`12/12` passed**.
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `52c689e` — `feat(v9.2): Stage 5 global countries/capitals/territories DB & query module`

---

## Stage 6 — Global Atlas Cities Database

- **Status:** Complete
- **Report:** [STAGE_6_REPORT.md](STAGE_6_REPORT.md)
- **Key changes:**
  - Built `data/atlas-cities.json` (`249.8 KB`, URL-free) from GeoNames `cities15000.txt` (`CC BY 4.0`): **`950` verified cities** across **`240` countries/territories**, **`239` political capitals (`PPLC`)**, **`945/950`** DEM elevations (`5` unrated sentinels left `null`), and 3-tier LOD (`T1=170`, `T2=530`, `T3=250`). Kept editable `data/gazetteer.json` (`30` anchors) untouched.
  - Extended pure `core/geo/atlas-gazetteer-db.js` with `createAtlasCitiesDb()` (search, country grouping, tier/capital filters, haversine `getNearestCity()`).
  - Registered `data/atlas-cities.json` lazily in `data/assets-manifest.json` & `sw.js` (`CACHE_VERSION` held at `9.1.1`), exported `loadAtlasCitiesFromDisk()`, updated `ATLAS_DATA_ATTRIBUTION.md`, and added `tests/stage115-v92-atlas-cities.test.mjs` (`2` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`215 files (8611.4 KB raw; eager=4699.4 KB, lazy=3912.0 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`399/399` passed, `0` failed, `0` cancelled, `0` skipped** (`179,904.5 ms`)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `feat(v9.2): Stage 6 global 950-city GeoNames DB with 3-tier LOD & query helpers`

---

## Stage 7 — Adaptive 3-Tier Zoom-LOD Cartography & Globe Labels

- **Status:** Complete
- **Report:** [STAGE_7_REPORT.md](STAGE_7_REPORT.md)
- **Key changes:**
  - Created pure `core/geo/adaptive-labels.js` (`resolveLabelTier`, `buildAtlasLabelCandidates`, `selectAdaptiveLabels`) with deterministic 4-slot bounding-box anti-overlap decluttering against placed labels & HUD reserve zones.
  - Wired identical 3-tier `FAR`/`MED`/`CLOSE` labels + amber `searchHighlight` + `LOD:` footer indicator into both `render/atlas-webgl.js` (3D Earth) and `render/globe-canvas.js` (2D projections).
  - Added lazy-loaded **Global Countries & Cities Explorer** card (`#atlas-geo-search`, `#atlas-labels-tog`, neutral `statusNote` readout, `Set as Dest B`) inside `#atlas-panel-explorer` in `ui/atlas-view.js` with inline `.guide-points` (keeping `#atlas-vp-wrap` lean per `stage91`).
  - Mapped the 4 new control IDs in `core/learning/help-catalog-earth-rel.js` (`53/53` help coverage intact) and precached `./core/geo/adaptive-labels.js` in `sw.js` (`CACHE_VERSION` held at `9.1.1`).
  - Added `tests/stage116-v92-adaptive-labels.test.mjs` (`3` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`216 files (8636.9 KB raw; eager=4724.9 KB, lazy=3912.0 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`402/402` passed, `0` failed, `0` cancelled, `0` skipped** (`267,541.1 ms`)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `feat(v9.2): Stage 7 adaptive 3-tier zoom-LOD globe labels & unified place search`

---

## Stage 8 — Jharkhand Geographical Expansion

- **Status:** Complete (awaiting `"proceed"` for Stage 9; Stage 9 **not** started)
- **Report:** [STAGE_8_REPORT.md](STAGE_8_REPORT.md)
- **Key changes:**
  - Built `data/atlas-jharkhand.json` (`99.5 KB`, URL-free) from official GeoNames `IN.txt` (`admin1 = 38 Jharkhand`) + `admin2Codes.txt` (`CC BY 4.0`): **all `24/24` districts** across `5` divisions, **`24/24` District HQs**, and **`256` verified towns** (`240` with population, `256/256` with DEM elevation) covering Kolhan/Jamshedpur, Dhanbad, Bokaro, Ranchi, Santhal Pargana, Palamu & all remaining districts. Kept editable `data/gazetteer.json` (`30` anchors) untouched.
  - Corrected GeoNames `Bhetia` display label → `Adityapur` (`altName: "Bhetia"`) and linked aliases (`Medininagar`/`Daltonganj`, `Ghatsila`/`Ghatshila`, `Mushabani`/`Musabani`, `Koderma`/`Kodarma`, `Seraikela`/`Saraikela`, `Jhumri Telaiya`/`Jhumri Tilaiya`).
  - Wired lazy loading & alias search into `ui/atlas-view.js` (`extraTownsList` unlocks at `Close` zoom `>= 2.95`), registered lazily in `data/assets-manifest.json` & `sw.js` (`CACHE_VERSION` held at `9.1.1`), exported `loadAtlasJharkhandFromDisk()`, updated `ATLAS_DATA_ATTRIBUTION.md`, and added `tests/stage117-v92-atlas-jharkhand.test.mjs` (`2` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`217 files (8737.0 KB raw; eager=4725.4 KB, lazy=4011.5 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`404/404` passed, `0` failed, `0` cancelled, `0` skipped** (`85,834.4 ms`)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `feat(v9.2): Stage 8 expand Jharkhand with all 24 districts & 256 verified towns`

---

## Stage 9 — Cosmic Scale Comparison & Scientific Comparison Lab

- **Status:** Complete (awaiting `"proceed"` for Stage 10; Stage 10 **not** started)
- **Report:** [STAGE_9_REPORT.md](STAGE_9_REPORT.md)
- **Key changes:**
  - Created pure `core/physics/cosmic-scale-ladder.js` (`20` sourced anchors spanning `>26` orders of magnitude from `1.5 m` Parker to `46.5 Gly` Observable Universe, `formatCosmicSpan` `mm→Gly`, `buildScaleLadderComparison` with volume fit / `100 kg` weight / `2R/c` light-cross / Schwarzschild `r_s`, and `compareStellarEntries` for Observatory stars/galaxies/black holes). Precached in `sw.js` (`CACHE_VERSION` held at `9.1.1`).
  - Added 6 Stage 2 pairs to `COMPARISON_PRESETS` in `core/physics/timeflow-profiles.js` (`ryugu-bennu`, `voyager1-2`, `jupiter-juno`, `saturn-cassini`, `earth-parker`, `halley-halebopp`).
  - Upgraded `ui/timeflow-compare-dialog.js` (wired from `ui/timeflow-view.js`) with **`Cosmic Ladder (Log10)`** SVG tab, compact **Hero Media Pair** (bundled NASA WebP + honest `ILLUSTRATION` fallback), **Scientific Intuition Strip**, collapsible **Deep-Space & Stellar Scale Comparator (Observatory)**, and inline `.guide-points`. Added responsive styles in `css/layout.css`.
  - Fixed 2 real runtime issues caught by tests: `EDUCATIONAL_VISUAL` `exaggerationFactor` tier check in `compareStellarEntries()` and `profile.bodyId ?? profile.id` lookup (fixing hero image resolution inside Comparison Lab).
  - Added `tests/stage118-v92-cosmic-comparison.test.mjs` (`2` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`218 files (8772.4 KB raw; eager=4760.9 KB, lazy=4011.5 KB)`**
  - Existing regression suite: **`404/404` passed** in full run; post-fix affected suites (`stage46`/`47`/`48`/`51`/`113`/`pwa-assets`) + `stage118`: all passed
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `feat(v9.2): Stage 9 cosmic scale ladder & upgraded object comparison lab`

---

## Stage 10 — Spacecraft Mission Explorer, Asteroid/Comet Explorer & Discovery Timeline

- **Status:** Complete (awaiting `"proceed"` for Stage 11; Stage 11 **not** started)
- **Report:** [STAGE_10_REPORT.md](STAGE_10_REPORT.md)
- **Key changes:**
  - Created pure `core/physics/timeflow-missions.js` (`10` spacecraft: `8` active / `2` historical `Cassini` & `Artemis I`; `13` small bodies: `8` asteroids + `5` comets with `null` masses preserved; `27` chronological milestones `1705 → 2029` with pinned `jdTdb` jump epochs). Precached in `sw.js` (`CACHE_VERSION` held at `9.1.1`).
  - Added `getRawProfile` / `getProfilesMap` getters to `core/physics/timeflow-profiles.js`.
  - Extended `ui/timeflow-discovery-dialog.js` from `3` to `6` tabs (`4. Spacecraft Missions`, `5. Asteroids & Comets`, `6. Discovery Timeline`), preserving existing `tours`/`distance`/`whatif` contracts (`stage49`), adding inline `.guide-points`, bundled NASA thumbnails + `ILLUSTRATION` fallbacks, status/regime/class/era filters, search, `Focus 3D`, `Info`, `Compare`, and `Jump to Epoch →`.
  - Wired `assetRegistry`, `getProfilesMap`, `onFocusBody`, `onCompareBody`, `onJumpEpoch` into `ui/timeflow-view.js` (plus updated stale `40-body` toast to dynamic count). Added `.tf-mission-*` and `.tf-timeline-*` styles in `css/layout.css`.
  - Bug caught by `stage119`: regex `/ended/i` falsely matched `Extended` in `New Horizons` and `Juno`; tightened to word-boundary + `!Active` guard (`8` active / `2` historical).
  - Added `tests/stage119-v92-missions-timeline.test.mjs` (`2` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`219 files (8807.7 KB raw; eager=4796.2 KB, lazy=4011.5 KB)`**
  - Existing regression suite: **`406/406` passed** in full run; post-fix `stage119`+`stage49`+`pwa-assets`: **`9/9` passed**
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `feat(v9.2): Stage 10 spacecraft mission, small-body explorer & discovery timeline`

---

## Stage 11 — Cinematic Interaction, Smooth Transitions & Mobile UX Polish

- **Status:** Complete (awaiting `"proceed"` for Stage 12; Stage 12 **not** started)
- **Report:** [STAGE_11_REPORT.md](STAGE_11_REPORT.md)
- **Key changes:**
  - Added GPU-composited motion tokens (`--motion-scale`, `--ease-out`, `--dur-fast`, `--dur-med`, `--dur-dialog`) in `css/tokens.css`, respecting `@media (prefers-reduced-motion: reduce)`.
  - Added `@keyframes rm-fade-in` / `rm-fade-rise` dialog & lightbox transitions, `:active` press feedback on zoomable hero media & cards, `>=44px` `.manual-header .btn` targets, `36px` scroll-snap `.manual-nav-btn` pills, safe-area bottom padding & `-webkit-overflow-scrolling: touch` inside `.manual-body`, and `@media (max-width: 639px)` phone-safe dialog height in `css/layout.css` (zero new `backdrop-filter` layers on scroll cards).
  - Updated remaining stale `40-body` → `49-body` copy in `ui/timeflow-view.js`, `core/learning/help-catalog-cosmos-ver.js`, and `ui/manual-content.js` (`MANUAL_VERSION` held at `9.1.1` until Stage 12).
  - Added `tests/stage120-v92-cinematic-mobile-ux.test.mjs` (`2` tests).
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`219 files (8809.6 KB raw; eager=4798.1 KB, lazy=4011.5 KB)`**
  - Full suite `node --test tests/*.test.mjs`: **`410/410` passed, `0` failed, `0` cancelled, `0` skipped** (`132,442.3 ms`)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
- **Commit:** `feat(v9.2): Stage 11 GPU-composited transitions, mobile UX polish & 49-body copy`

---

## Stage 12 — Full Regression, Performance, Release Parity, Signed CI APK & Handover

- **Status:** Complete (`v9.2.0` / `versionCode 90200` on `feat/relativmap-v9.2-premium-exploration`; `main` & `v9.1.1` protected)
- **Report:** [STAGE_12_REPORT.md](STAGE_12_REPORT.md)
- **Key changes:**
  - Bumped `package.json` (`9.2.0`), `index.html` (`v9.2.0`), `sw.js` (`relativmap-v9.2.0-release` + `./ATLAS_DATA_ATTRIBUTION.md`), and `ui/manual-content.js` (`MANUAL_VERSION = '9.2.0'` with full v9.2.0 coverage across Start, Atlas, TIMEFLOW, and Offline/Updates, preserving all historical lineage terms).
  - Updated `.github/workflows/build-apk.yml` to verify 15 new v9.2 offline assets inside both Debug and Signed Release APKs.
  - Updated `README.md` & `RELEASE.md` for `v9.2.0` (`versionCode 90200`).
  - Updated legacy version-pin tests (`stage104`, `stage109`, `stage110`) to `9.2.0` / `90200` and added `tests/stage121-v92-release-parity.test.mjs`.
- **Verified results:**
  - `node tools/verify-cli.mjs`: **`85/85 PASSED`**
  - `node tools/prepare-web.mjs`: **`220 files (8816.5 KB raw; eager=4805.0 KB, lazy=4011.5 KB)`**
  - Test suite: **`410/411`** pre-term-fix + post-fix `stage50`/`stage121`/`pwa-assets` green (final counts & signed CI APK SHA-256 recorded in release handover)
  - Physical Realme 12x Android WebView: **UNVERIFIED**
