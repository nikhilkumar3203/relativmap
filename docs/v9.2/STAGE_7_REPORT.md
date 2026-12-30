# RelativMap v9.2 — Stage 7 Report: Adaptive 3-Tier Zoom-LOD Cartography & Globe Labels

- **Stage:** 7 — Adaptive 3-Tier Zoom-LOD Cartography & Globe Labels
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 6):** `350022d`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 7 adaptive 3-tier zoom-LOD globe labels & unified place search`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node/MockDOM checks only in Termux)

---

## 1. Files Created
- `core/geo/adaptive-labels.js` — pure DOM-free module (`zero window/document/navigator/localStorage/indexedDB/fetch(/node:`, zero `http(s)://`) shared identically by 3D WebGL Earth and all 2D projections:
  - `resolveLabelTier(zoom)`: **`far`** (`< 1.65`: countries/major territories + forced pins/search), **`medium`** (`1.65..2.94`: countries + capitals + Tier-1 megacities), **`close`** (`>= 2.95`: countries + capitals + Tier-1/2/3 cities + Stage 8 regional/district towns).
  - `buildAtlasLabelCandidates()`: priority-scores sovereign countries (area/pop), territories, capitals, cities, regional/Jharkhand `extraTowns`, and forced `searchHighlight`.
  - `selectAdaptiveLabels()`: deterministic 4-slot greedy bounding-box collision avoidance against already placed labels and reserved HUD zones (`top`, `bottom-right` zoom controls, `bottom-left` coord readout), dropping lower-priority overlapping labels cleanly while preserving forced search hits.
- `tests/stage116-v92-adaptive-labels.test.mjs` — 3-test suite (`Stage 7A`–`7C`).

## 2. Files Modified
- `render/atlas-webgl.js` — added optional `atlasCountriesDb`, `atlasCitiesDb`, `atlasExtraTowns`, `showAdaptiveLabels`, `searchHighlight` state; renders crisp matte front-hemisphere country/capital/city labels + pulsing amber `searchHighlight` ring via `selectAdaptiveLabels()`, plus compact `LOD: FAR/MED/CLOSE` readout inside footer.
- `render/globe-canvas.js` — mirrored the exact same adaptive 3-tier decluttered label engine across 2D `orthographic`, `equalEarth`, and `mercator` projections.
- `ui/atlas-view.js` — added lazy-loaded (optional props for tests) **Global Countries & Cities Explorer** card inside `#atlas-panel-explorer` (zero `.guide-points` inside `#atlas-vp-wrap`, preserving `stage91:49`):
  - Inline `.guide-points` above `#atlas-geo-search`, `#atlas-geo-clear`, and `#atlas-labels-tog` (`Labels: ON/OFF`).
  - Live ranked results across `253` countries/territories & `950` cities (plus `extraTowns` ready for Stage 8).
  - Clicking a result smoothly flies the globe to `(lat, lon)`, highlights it persistently via `searchHighlight`, and shows capital/pop/area/elevation/timezone + neutral `statusNote` (for territories & disputed entities) + one-tap **`Set as Dest B`** (`#atlas-geo-set-dest`) feeding live WGS84 geodesics & clock shifts.
  - Exported `setAtlasGeoData()`, `searchGeoPlaces()`, and `getAdaptiveLabelState()` on view API.
- `core/learning/help-catalog-earth-rel.js` — bound `atlas-geo-search`, `atlas-geo-clear`, `atlas-labels-tog`, and `atlas-geo-set-dest` to existing `atlas.corridor.sites` help entry (preserving `53` total help entries and `100%` control coverage in `stage104`/`stage105`).
- `sw.js` — added `'./core/geo/adaptive-labels.js'` to `PRECACHE_ASSETS` (`CACHE_VERSION` held at `relativmap-v9.1.1-release`).

## 3. Verification Results
- Initial targeted run caught `stage104`/`stage105` requiring the 4 new Atlas control IDs to map to contextual help (fixed in `help-catalog-earth-rel.js:57`) and an unnecessary `topojson-client.min.js` dynamic import in `stage116:95` (removed).
- `node --check` on all edited/created JS/MJS files: **0 errors**
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s7"`: **`216` files (`8636.9 KB raw; eager=4724.9 KB, lazy=3912.0 KB`)** (`+25.5 KB` eager delta vs Stage 6)
- Full suite `node --test tests/*.test.mjs`: **`402/402` passed, `0` failed, `0` cancelled, `0` skipped** (`267,541.1 ms`, incl. `stage91`, `stage98`, `stage104`, `stage105`, `stage116`, and `pwa-assets`)

## 4. Performance Implications, Limitations & Acceptance Status
- **Performance:** `core/geo/adaptive-labels.js` caps rendered labels by viewport width (`18/28/38` on phones `< 460 px`, `30/48/68` on tablets/desktops) and culls rear-hemisphere & near-limb points before sorting, keeping Canvas 2D overlay draws lean at zero idle FPS.
- **Known limitations:**
  - Jharkhand `24`-district & `100+`-town dataset (`atlasExtraTowns`) arrives next in **Stage 8**.
  - Physical Realme 12x Android WebView touch-pinch zoom responsiveness, label legibility, and Mali-G57 frame time remain **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 7 complete, committed separately, Stage 8 **not** started.
