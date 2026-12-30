# RelativMap v9.2 — Stage 1 Report: Premium Visual System & Asset Architecture

- **Stage:** 1 — Premium Visual System & Asset Architecture
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 0):** `3aaf4d6`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 1 asset manifest, VRAM budget LRU, lazy SW split & media frame`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node/MockDOM checks only in Termux)

---

## 1. Files Inspected
- `data/textures/manifest.json` (all 21 verified WebP assets)
- `render/texture-manager.js`
- `tools/prepare-web.mjs`
- `sw.js`
- `core/data-node.js`
- `css/tokens.css`, `css/layout.css`
- `tests/stage40-planetary-textures.test.mjs`, `tests/pwa-assets.test.mjs`

## 2. Files Created
- `data/assets-manifest.json` — unified offline manifest indexing all **21** existing WebP textures (`763,410 B`), VRAM budgets (`0` / `48 MiB` / `96 MiB`), `corePrecacheTargetBytes` (`8 MiB`), `bundledMediaTargetBytes` (`45 MiB`), `bundledExtras` (`data/countries-50m.json`), and empty `mediaAssets` ready for Stage 3.
- `core/assets/asset-registry.js` — pure DOM-free module exporting `ASSET_TIERS`, `MEDIA_KINDS`, `MEDIA_KIND_META`, `VRAM_BUDGET_BYTES`, `estimateTextureVramBytes()`, `selectBestAssetVariant()`, `createMediaFallbackSpec()`, `validateAssetManifest()`, and `createAssetRegistry()`.
- `ui/media-card.js` — reusable provenance-tagged media frame (`REAL PHOTO` / `DATA MOSAIC` / `FALSE COLOR` / `SIM RENDER` / `ILLUSTRATION`) with lazy decoding (`loading="lazy" decoding="async"`) and graceful `onerror` fallback SVG.
- `tests/stage110-v92-asset-architecture.test.mjs` — 5-test suite (`Stage 1A`–`1E`).

## 3. Files Modified
- `render/texture-manager.js` — added byte-based VRAM budget eviction (`evictOldestIfNeeded` protecting active `id`), `registerCatalogEntries()` dynamic extension (preserving frozen 21-entry `TEXTURE_CATALOG`), `disposeUnused(gl, keepIds)`, and `vramBudgetBytes` / `vramUtilization` inside `getStatus()`.
- `tools/prepare-web.mjs` — reads `data/assets-manifest.json` lazy media + `bundledExtras` alongside `sw.js` `PRECACHE_ASSETS`, staging 100% of bundled assets into `www/` (and APK `assets/public/`) with explicit `eager=` / `lazy=` byte reporting.
- `sw.js` — precaches `data/assets-manifest.json`, `core/assets/asset-registry.js`, and `ui/media-card.js`; routes `/data/media/`, `/data/textures/`, and `/data/countries-50m.json` misses into a dedicated `${CACHE_VERSION}-media` lazy cache bucket while keeping `activate` cleanup aligned (`CACHE_VERSION` held at `relativmap-v9.1.1-release`).
- `core/data-node.js` — exported `loadAssetsManifestFromDisk()` helper without modifying `loadDataBundleFromDisk()`.
- `css/tokens.css` — added Observatory matte media & elevation tokens (`--bg-glass`, `--border-media`, `--shadow-elev-1/2`, `--color-photo/mosaic/model`).
- `css/layout.css` — added compact mobile-safe `.rm-media-*` frame, badge, fallback SVG, and caption styles.

## 4. Architectural Changes & Features Implemented
- Established a single manifest-driven offline asset pipeline separating **compact eager PWA precache** (`4593.7 KB`) from **lazy bundled-in-APK media** (`738.7 KB` currently, ready to absorb Stage 3 hero WebPs & textures without choking `caches.addAll()`).
- Enforced honest media provenance (`REAL_PHOTO` vs `SCIENTIFIC_MOSAIC` vs `FALSE_COLOR_DATA` vs `SIMULATION_RENDER` vs `ILLUSTRATION`) with automatic schematic SVG fallback on missing/corrupt files.
- Upgraded WebGL texture management from count-only LRU to **byte-budgeted LRU + explicit `disposeUnused()`**, protecting mid-range Realme 12x GPU memory (`8 GB` RAM, Mali-G57 MC2).

## 5. Verification Results
- Syntax checks (`node --check` on all 7 modified/created JS/MJS files): **0 errors**
- `tests/stage110-v92-asset-architecture.test.mjs`: **`5/5` passed** (`1,953.4 ms`; initial run caught test arithmetic `10.67 MiB` vs `11–12 MiB` assertion for mipmapped `2048×1024`, fixed cleanly)
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s1"`: **`165` files (`5332.4 KB raw; eager=4593.7 KB, lazy=738.7 KB`)**
- Full suite `node --test tests/*.test.mjs`: **`385/385` passed, `0` failed, `0` cancelled, `0` skipped, `0` todo** (`99,107.0 ms`, **`123`** test files)

## 6. Performance Implications, Limitations & Acceptance Status
- **Performance:** Added zero runtime dependencies; eager boot bundle grew by only `+35.7 KB` (`162 → 165` files). VRAM eviction caps active GPU memory (`0` / `48 MiB` / `96 MiB`).
- **Known limitations:** No new NASA/ESA imagery bundled yet (scheduled for **Stage 3**); existing `21` textures remain in `eager` precache for full parity with v9.1.1 offline startup; physical Realme 12x WebView GPU/VRAM telemetry remains **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 1 complete, committed separately, Stage 2 **not** started.
