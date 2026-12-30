# RelativMap v9.2 — Stage 2 Report: TIMEFLOW Celestial Object Library

- **Stage:** 2 — TIMEFLOW Celestial Object Library
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 1):** `eb699dc`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 2 expand TIMEFLOW celestial library & shared celestial index`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node/MockDOM checks only in Termux)

---

## 1. Files Inspected
- `core/physics/ephemeris.js` (identified `isArtificial: false` hardcode in `planetocentric-kepler` branch)
- `core/physics/timeflow-profiles.js` (verified `mass_kg: null` unmeasured-mass convention & section mapping)
- `core/assets/asset-registry.js` (confirmed `getPrimaryVisualForObject()` API)
- `core/engine.js`, `core/data-node.js`, `core/diagnostics.js`, `ui/app.js`, `sw.js`
- `ui/moon-system-explorer.js` (verified `b.kind === 'moon'` filter prevents spacecraft leaking into moon lists)
- `ui/timeflow-explorer.js`
- `data/timeflow-catalog.json`, `data/timeflow-profiles.json`, `data/observatory-catalog.json`
- Legacy count assertions across `tests/stage31`, `stage32`, `stage36`, `stage40`, `stage46`, `stage48`, `stage55`, `stage56`, `stage57`

## 2. Files Created
- `core/celestial-index.js` — pure DOM-free module (`zero window/document/navigator/localStorage/indexedDB/fetch(/node:`, zero `http(s)://`) uniting:
  - `49` TIMEFLOW Solar System orbital bodies (`1` star `sun`, `8` planets, `12` moons, `5` dwarf planets, `8` asteroids, `5` comets, `10` spacecraft)
  - `26` Observatory stars (`sun` **merged** with zero duplication, adding `spectralClass`, `luminosityClass`, `distance_pc`, `teff_K`, `luminosity_solar`, magnitudes; remaining `25` stars such as `sirius-a`, `proxima-centauri`, `betelgeuse` stay honestly in Observatory with `isOrbitalSimulationBody: false`)
  - `19` exoplanets, `13` galaxies, `11` compact/extreme objects, `5` astrophysical events
  - **Total: `122` distinct canonical records**, bidirectional `crossLinks`, ranked `search()`, category/workspace filtering, and `assetRegistry`-backed `getVisualSpec()` returning honest `ILLUSTRATION` fallbacks until Stage 3 bundles imagery.
- `tests/stage111-v92-celestial-library.test.mjs` — 4-test suite (`Stage 2A`–`2D`).

## 3. Files Modified
- `data/timeflow-catalog.json` — expanded from `40 → 49` bodies with published JPL/NASA parameters (zero invented values):
  - **Asteroids (+2 → 8):** `ryugu` (`(162173) Ryugu`, epoch `JD 2460200.5`), `psyche` (`(16) Psyche`, epoch `JD 2460200.5`).
  - **Comets (+1 → 5):** `hale-bopp` (`C/1995 O1`, `a = 177.43 AU`, `e = 0.99498`, `i = 89.288°`, epoch `JD 2459837.5`, `M0 = 3.88°` cross-checked to `1997-04-01` perihelion `0.891 AU`).
  - **Spacecraft (+6 → 10):** `voyager-2` (post-Neptune escape hyperbola, `v_inf ~ 15.37 km/s`, `MODEL_DEPENDENT`, ~`118.7 AU` Nov 2018 / ~`143.8 AU` mid-2026), `new-horizons` (post-Jupiter escape hyperbola, `v_inf ~ 13.7 km/s`, `MODEL_DEPENDENT`, ~`59.7 AU` 2025 / ~`64.3 AU` mid-2026), `parker-solar-probe` (final post-Venus-7 resonant ~`88.3 d` orbit, `q = 0.0459 AU`, `MODEL_DEPENDENT`), `juno` (Jupiter `33 d` extended polar ellipse, `MODEL_DEPENDENT`), `cassini` (**RETIRED 2017-09-15**, `6.5 d` Grand Finale reference, `EDUCATIONAL_APPROX`), `artemis-1` (**COMPLETED 2022-12-11**, `17.5 d` two-body lunar DRO reference, `EDUCATIONAL_APPROX`).
- `data/timeflow-profiles.json` — added complete 7-section offline profiles (zero external URLs) for all `9` new objects, explicitly keeping Hale-Bopp `mass_kg: null` & `meanDensity_kgm3: null` and disclosing retired/completed status on Cassini and Artemis I.
- `core/physics/ephemeris.js` — surgical 2-line fix in `planetocentric-kepler` branch: `isArtificial: Boolean(body.isArtificial)` + `body.perturbationWarning` fallback on `validityNote`.
- `core/engine.js` — wired `assetRegistry` (`createAssetRegistry(assetsManifestData)`) and `celestialIndex` onto the frozen engine object (100% backwards-compatible if `assetsManifestData` is omitted).
- `core/data-node.js` — included `assetsManifestData` in `loadDataBundleFromDisk()`.
- `ui/app.js` — loaded `./data/assets-manifest.json` in `Promise.all` and passed it to `createRelativEngine(...)`.
- `sw.js` — added `'./core/celestial-index.js'` to `PRECACHE_ASSETS` (`CACHE_VERSION` kept at `relativmap-v9.1.1-release`).
- Legacy test count parity updates (physics/accuracy/moon-set assertions untouched):
  - `tests/stage31-ephemeris-sgp4.test.mjs` (`40 → 49`; asteroids `6 → 8`, comets `4 → 5`, spacecraft `4 → 10`)
  - `tests/stage32-timeflow-ui.test.mjs` (spacecraft filter count `'5' → '11'`, i.e. 10 craft + active `apophis`)
  - `tests/stage36-release-v5.test.mjs` (`40 → 49`)
  - `tests/stage46-object-info-center.test.mjs` (`40 → 49`)
  - `tests/stage48-explorer-search-hierarchy.test.mjs` (`'40' → '49'`; Jupiter children/Europa siblings now legitimately include `'juno'`)
  - `tests/stage55-moon-explorer.test.mjs` (`40 → 49`)
  - `tests/stage56-release-v5.3.test.mjs` (`40 → 49`)
  - `tests/stage57-gravity-bus-clocks.test.mjs` (`40 → 49`)

## 4. Scientific Verification & Data Integrity Notes
- Verified Hale-Bopp mean motion cross-check: `P = 2,363.5 yr`, `n = 0.000417 deg/d`, `M0(JD 2459837.5) = 3.878°` matching `1997-04-01` perihelion (`0.891 AU`) to `< 0.003°`.
- Verified Voyager 2 asymptotic hyperbola distance: `118.73 AU` at Nov 2018 heliopause crossing and `143.80 AU` in mid-2026 (`MODEL_DEPENDENT`, NOT a JPL SPK spline).
- Verified New Horizons post-Jupiter schematic hyperbola: `30.02 AU` at 2015-07-14 (~3 AU offset vs real Pluto flyby, explicitly disclosed) and `59.70 AU` at 2025-01-01 (`MODEL_DEPENDENT`).
- Verified Psyche epoch continuity: `JD 2460200.5` (`M0 = 243.16°`) advances to `40.76°` at `JD 2461000.5` (matches published `40.6°` to `0.16°`).
- Kept distant stars (`sirius-a`, `proxima-centauri`, `betelgeuse`, etc.) strictly **out** of TIMEFLOW's AU orbital engine to prevent unphysical scaling; linked them via `core/celestial-index.js`.
- Verified `getPlanetMoonSystemData()` excludes `juno`, `cassini`, and `artemis-1` from Jupiter/Saturn/Earth moon lists.

## 5. Verification Results
- Syntax checks (`node --check` on all edited/created JS/MJS files): **0 errors**
- Initial targeted batch (`26` tests across `stage111`, `stage31`, `stage36`, `stage46`, `stage48`, `stage55`, `stage56`, `stage57`, `pwa-assets`): **`25/26` passed**, `1` failed (`stage48:106` because Jupiter's child list now includes `juno` — updated cleanly in `stage48:103-110`).
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s2"`: **`166` files (`5370.8 KB raw; eager=4632.1 KB, lazy=738.7 KB`)** (`+38.4 KB` eager growth over Stage 1)
- Full suite `node --test tests/*.test.mjs`: **`388/389` passed, `1` failed** (`tests/stage32-timeflow-ui.test.mjs:89` expected `'5'` = `4` spacecraft + `apophis`, actual `'11'` = `10` spacecraft + `apophis`).
- Follow-up after fixing `stage32-timeflow-ui.test.mjs:87-89`: `node --test tests/stage32-timeflow-ui.test.mjs` → **`3/3` passed (`5,327.1 ms`)**.

## 6. Performance Implications, Limitations & Acceptance Status
- **Performance:** Zero external dependencies added; eager bundle grew only `+38.4 KB` (`165 → 166` files, `5,370.8 KB` total raw). `core/celestial-index.js` builds once at engine initialization over `122` records with frozen Maps.
- **Known limitations:**
  - `9` new Stage 2 objects plus `23` existing bodies still await verified bundled WebP imagery/textures (scheduled for **Stage 3**; `getVisualSpec()` currently returns honest `ILLUSTRATION` fallbacks).
  - `voyager-2`, `new-horizons`, `parker-solar-probe`, `juno`, `cassini`, and `artemis-1` use analytical conic/asymptotic reference orbits rather than JPL SPK telemetry splines — all explicitly tagged `MODEL_DEPENDENT` or `EDUCATIONAL_APPROX` with plain-language cautions.
  - Full `389`-test suite was **not** re-run a second time after the 2-line `stage32` test assertion update (`388/389` full run + `3/3` targeted `stage32` re-run).
  - Physical Realme 12x Android WebView runtime remains **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 2 complete, committed separately, Stage 3 **not** started.
