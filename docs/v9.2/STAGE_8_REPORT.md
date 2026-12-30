# RelativMap v9.2 — Stage 8 Report: Jharkhand Geographical Expansion

- **Stage:** 8 — Jharkhand Geographical Expansion
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 7):** `59ae1a2`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 8 expand Jharkhand with all 24 districts & 256 verified towns`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node/MockDOM checks only in Termux)

---

## 1. Files Created
- `data/atlas-jharkhand.json` (`101,896 B` / `99.5 KB`, strictly URL-free) — built directly from official **GeoNames `IN.txt` (`admin1 = 38 Jharkhand`)** and **`admin2Codes.txt` (`CC BY 4.0`)**:
  - **All `24/24` official districts** across all `5` divisions (`Kolhan: 3`, `North Chotanagpur: 7`, `South Chotanagpur: 5`, `Santhal Pargana: 6`, `Palamu: 3`).
  - **All `24/24` District Headquarters** flagged `isDistrictHq: true` (including `Ranchi`, `Jamshedpur`, `Dhanbad`, `Bokaro Steel City`, `Chaibasa`, `Seraikela`, `Medininagar`, `Hazaribagh`, `Giridih`, `Deoghar`, `Dumka`, `Jamtara`, `Godda`, `Sahibganj`, `Pakur`, `Ramgarh`, `Chatra`, `Koderma`, `Garhwa`, `Latehar`, `Gumla`, `Simdega`, `Lohardaga`, `Khunti`).
  - **`256` verified towns & settlements** (`240` with GeoNames population; **`256/256`** with DEM elevation), covering East Singhbhum/Kolhan (`Jamshedpur`, `Adityapur`, `Mango`, `Bagbera`, `Jugsalai`, `Ghatsila`, `Mushabani`, `Jadugora`, `Chakulia`), Dhanbad (`Dhanbad`, `Jharia`, `Katras`, `Chirkunda`, `Pathardih`, `Maithon`, `Nirsa`), Bokaro (`Bokaro Steel City`, `Phusro`, `Chas`, `Gumia`, `Chandrapura`, `Bermo`), Ranchi, Santhal Pargana, Palamu, and all remaining districts.
  - **Canonical regional alias handling:** corrected GeoNames' village-label filing of `Bhetia` → **`Adityapur`** (`altName: "Bhetia"`) and linked `Medininagar`/`Daltonganj`, `Ghatsila`/`Ghatshila`, `Mushabani`/`Musabani`, `Koderma`/`Kodarma`, `Seraikela`/`Saraikela`, and `Jhumri Telaiya`/`Jhumri Tilaiya`.
  - Kept editable `data/gazetteer.json` (`30` anchors) **completely untouched**.
- `tests/stage117-v92-atlas-jharkhand.test.mjs` — 2-test suite (`Stage 8A`–`8B`) verifying `24` districts, `24` HQs, `>= 200` towns inside Jharkhand lat/lon/elevation bounds, alias search (`Daltonganj → Medininagar`, `Ghatshila → Ghatsila`), `Close`-zoom LOD inclusion, `Adityapur` → `Set as Dest B` live WGS84 wiring, URL-free JSON, and offline `prepare-web.mjs` staging.

## 2. Files Modified
- `ui/atlas-view.js` — accepts optional `atlasJharkhandData`, lazy-loads `./data/atlas-jharkhand.json` alongside countries/cities in browser/WebView, feeds all `256` towns directly into `extraTownsList` (unlocked automatically at `Close` zoom `>= 2.95`), and searches `altName` & `division`. Reused existing control IDs so `stage104`/`stage105` `53/53` contextual help coverage stays green automatically.
- `data/assets-manifest.json` — added `"data/atlas-jharkhand.json"` to `bundledExtras` (lazy offline bundle).
- `sw.js` — routed `/data/atlas-jharkhand.json` into `${CACHE_VERSION}-media` lazy cache bucket (`CACHE_VERSION` held at `relativmap-v9.1.1-release`).
- `core/data-node.js` — exported `loadAtlasJharkhandFromDisk()`.
- `ATLAS_DATA_ATTRIBUTION.md` — appended Stage 8 GeoNames `IN.zip` (`CC BY 4.0`) attribution & alias note.

## 3. Verification Results
- `node --check` on `ui/atlas-view.js`, `core/data-node.js`, `sw.js`, `tests/stage117-v92-atlas-jharkhand.test.mjs`: **0 errors**
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s8"`: **`217` files (`8737.0 KB raw; eager=4725.4 KB, lazy=4011.5 KB`)** (`+0.5 KB` eager, `+99.5 KB` lazy)
- Full suite `node --test tests/*.test.mjs`: **`404/404` passed, `0` failed, `0` cancelled, `0` skipped** (`85,834.4 ms`)

## 4. Limitations & Acceptance Status
- Uses GeoNames point coordinates for Jharkhand districts & towns; open-license sub-state district polygon boundaries are **not** bundled (no invented borders).
- Physical Realme 12x Android WebView zoom-in legibility over Jharkhand's Jamshedpur–Dhanbad–Ranchi–Bokaro corridor remains **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 8 complete, committed separately, Stage 9 **not** started.
