# RelativMap v9.2 — Stage 5 Report: Global Atlas Country & Capital Database

- **Stage:** 5 — Global Atlas Country & Capital Database
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 4):** `4b414ce`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 5 global countries/capitals/territories DB & query module`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node checks only in Termux)

---

## 1. Files Created
- `data/atlas-countries.json` (`156,571 B` / `152.9 KB`, strictly URL-free) — read-only global geographic database built from **GeoNames (`CC BY 4.0`)**, **`mledoze/countries` (`ODbL`/`MIT`)**, and **Natural Earth 110m/50m (`Public Domain`)**:
  - **`253` entries:** `193` UN Member States + `1` UN non-member observer state (`Vatican City`) = **`194` sovereign countries**, **`51` dependent/overseas territories**, and **`8` special/disputed geographic entities** (`Antarctica`, `Kosovo`, `Northern Cyprus`, `Palestine`, `Siachen Glacier`, `Somaliland`, `Taiwan`, `Western Sahara`).
  - **Every `territory` & `special` record carries a concise neutral `statusNote`** — never presenting disputed political status or boundaries as universally agreed.
  - **`248`** entries with capital names; **`245`** with verified GeoNames `PPLC` `(lat, lon)` coordinates (`3` tiny/disputed territories with `< 15k` capital pop left explicitly `null`).
  - **TopoJSON Linkage:** **`177/177` (`100%`)** features matched in `data/countries-110m.json`; **`240/241` (`99.6%`)** matched in `data/countries-50m.json` (only uninhabited reef `Ashmore and Cartier Is.` shares ISO numeric `036` with Australia in Natural Earth 50m).
  - Kept `data/gazetteer.json` (`30` editable user anchors) and both TopoJSON files **completely untouched**.
- `core/geo/atlas-gazetteer-db.js` — pure DOM-free searchable wrapper (`ENTITY_TYPES`, `createAtlasCountriesDb()`, `getCounts()`, `listCountries()`, `getCountry()`, `findByTopoName()`, `searchCountries()`, `listRegions()`, `getStatusDisclosure()`).
- `ATLAS_DATA_ATTRIBUTION.md` — full licensing, dataset attribution, source URLs, and disputed-status neutrality policy.
- `tests/stage114-v92-atlas-countries.test.mjs` — 2-test suite (`Stage 5A`–`5B`).

## 2. Files Modified
- `data/assets-manifest.json` — added `"data/atlas-countries.json"` to `bundledExtras` (lazy offline bundle).
- `sw.js` — precached `./core/geo/atlas-gazetteer-db.js` and added `/data/atlas-countries.json` to `${CACHE_VERSION}-media` lazy cache routing (`CACHE_VERSION` held at `relativmap-v9.1.1-release`).
- `core/data-node.js` — exported `loadAtlasCountriesFromDisk()`.

## 3. Data Quality Audits Caught & Fixed Before Commit
1. Fixed `mledoze/countries` UN membership path (`membership.un`, not `membership.unMember`) so all **`193`** UN Member States (including India, Australia, etc.) report `unMember: true`.
2. Fixed Natural Earth 50m ISO-numeric `'036'` collision (exact normalized name match prioritized before ISO fallback) so `Australia` maps to `'Australia'` instead of `'Ashmore and Cartier Is.'`.
3. Fixed `primaryTimezone` selection to use the verified capital's IANA timezone from `cities15000.txt` (e.g., `Australia/Sydney` instead of alphabetical `Antarctica/Macquarie`).
4. Replaced GeoNames `0.0` sentinel on `UMI` (`United States Minor Outlying Islands`) `area_km2` with `null` after `stage114` caught it!

## 4. Verification Results
- `node --check` on `core/geo/atlas-gazetteer-db.js`, `core/data-node.js`, `sw.js`, `tests/stage114-v92-atlas-countries.test.mjs`: **0 errors**
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s5"`: **`214` files (`8357.6 KB raw; eager=4695.4 KB, lazy=3662.2 KB`)** (`+4.6 KB` eager, `+152.9 KB` lazy)
- Full suite `node --test tests/*.test.mjs`: **`396/397` passed, `1` failed** (`stage114` caught `UMI` `area_km2 = 0.0`).
- Follow-up after setting `UMI.area_km2 = null`: `node --test tests/stage114-v92-atlas-countries.test.mjs tests/stage110-v92-asset-architecture.test.mjs tests/pwa-assets.test.mjs` → **`12/12` passed** (`2,283.5 ms`).

## 5. Limitations & Acceptance Status
- Atlas globe UI label rendering and country search panel are **not** wired yet — global cities (`500–1,000`) arrive in **Stage 6**, and adaptive 3-tier zoom-LOD globe labels + search arrive in **Stage 7**.
- Full `397`-test suite was not re-run a second time after the 1-field `UMI.area_km2` JSON fix (`396/397` full run + `12/12` targeted re-run).
- Physical Realme 12x Android WebView runtime: **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 5 complete, committed separately, Stage 6 **not** started.
