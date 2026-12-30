# RelativMap v9.2 — Stage 6 Report: Global Atlas Cities Database

- **Stage:** 6 — Global Atlas Cities Database
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 5):** `52c689e`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 6 global 950-city GeoNames DB with 3-tier LOD & query helpers`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node checks only in Termux)

---

## 1. Files Created
- `data/atlas-cities.json` (`255,762 B` / `249.8 KB`, strictly URL-free) — curated read-only global cities reference built from **GeoNames `cities15000.txt` (`CC BY 4.0`)**:
  - **`950` verified cities** across **`240` countries/territories**, including **`239` political capitals (`PPLC`)**.
  - **`945/950`** carry verified GeoNames DEM elevations (`5` coastal/unrated `-9999` sentinels left honestly `null`).
  - **3-Tier Zoom-LOD classification** ready directly for Stage 7: Tier 1 (`170` megacities `>= 3M` & major capitals `>= 1.5M`), Tier 2 (`530` remaining national capitals & `>= 1M` hubs), Tier 3 (`250` regional cities).
  - **Continental balance:** `Asia 509`, `Americas 147`, `Europe 123`, `Africa 119`, `Oceania 50`, `Antarctic 2` (includes key Indian/Jharkhand metros such as `Ranchi`, `Jamshedpur`, `Dhanbad`, `Deoghar`, `New Delhi`, `Mumbai`, `Kolkata`, `Patna`, etc.).
  - Kept editable `data/gazetteer.json` (`30` user anchors) completely untouched.
- `tests/stage115-v92-atlas-cities.test.mjs` — 2-test suite (`Stage 6A`–`6B`) verifying counts, zero duplicates, valid country refs/lat/lon/pop/tier/elevation/timezone, search ranking, country grouping, nearest-city haversine, pure `core/`, URL-free JSON, `sw.js` lazy cache routing, and `prepare-web.mjs` offline staging.

## 2. Files Modified
- `core/geo/atlas-gazetteer-db.js` — added pure `createAtlasCitiesDb()` with `getCounts()`, `listCities({ countryIsoA2, maxTier, capitalsOnly })`, `getCity()`, `listByCountry()`, `searchCities()`, and haversine `getNearestCity(lat, lon)`.
- `data/assets-manifest.json` — added `"data/atlas-cities.json"` to `bundledExtras` (lazy offline bundle).
- `sw.js` — added `/data/atlas-cities.json` to `${CACHE_VERSION}-media` lazy cache bucket (`CACHE_VERSION` held at `relativmap-v9.1.1-release`).
- `core/data-node.js` — exported `loadAtlasCitiesFromDisk()`.
- `ATLAS_DATA_ATTRIBUTION.md` — appended Stage 6 GeoNames `cities15000` (`CC BY 4.0`) attribution and city-proper population note.

## 3. Verification Results
- `node --check` on `core/geo/atlas-gazetteer-db.js`, `core/data-node.js`, `sw.js`, `tests/stage115-v92-atlas-cities.test.mjs`: **0 errors**
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s6"`: **`215` files (`8611.4 KB raw; eager=4699.4 KB, lazy=3912.0 KB`)** (`+4.0 KB` eager, `+249.8 KB` lazy)
- Full suite `node --test tests/*.test.mjs`: **`399/399` passed, `0` failed, `0` cancelled, `0` skipped** (`179,904.5 ms`)

## 4. Limitations & Acceptance Status
- Atlas globe label rendering, zoom-LOD decluttering, and unified country/city search UI are scheduled for **Stage 7**; full Jharkhand `24`-district + `100+`-town expansion is scheduled for **Stage 8**.
- GeoNames city populations reflect **city-proper** administrative boundaries rather than metro-area agglomerations (noted honestly in `ATLAS_DATA_ATTRIBUTION.md`).
- Physical Realme 12x Android WebView runtime: **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 6 complete, committed separately, Stage 7 **not** started.
