# RelativMap v9.2 — Stage 0: Source Audit & Architecture Blueprint

- **Stage:** 0 — Source Audit & v9.2 Architecture (*docs & branch setup only; zero code/asset/test edits*)
- **Branch:** `feat/relativmap-v9.2-premium-exploration` (created cleanly from `v9.1.1` @ `42d32d69db71c3dacec0adc1faa7ff0661d07f8c`)
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6`; `v9.1.0` untouched at `4bd3b61`
- **Target Release:** `RelativMap v9.2.0` (`versionCode = 90200`)
- **Approved Design Decisions:** **Hybrid** (immersive 3D + scientific instrument) · **Bundled** (100% offline after install, disciplined WebP budget) · **Adaptive** (zoom-, rotation-, density-, selection-, and search-aware Atlas labels)
- **Target Hardware:** Realme 12x (`8 GB` physical RAM, Android 16, mid-range GPU)

---

## 1. Exact Baseline Footprint (Measured at `42d32d6`)

| Path | Size | Contents / Role |
| --- | --- | --- |
| `core/` | `1.2M` | Pure DOM-free physics, geodesy, cosmology, astrophysics, ephemeris, verification, learning registries |
| `ui/` | `1.6M` | 8 workspace views, adaptive viewport, help/tutorials/discover, TIMEFLOW dialogs (`info`, `compare`, `discovery`), Manual |
| `data/` | `1.9M` | Offline JSON catalogs (`constants`, `gazetteer`, `benchmarks`, `timeflow-catalog`, `timeflow-profiles`, `observatory-catalog`, `countries-110m`, `countries-50m`) + `textures/` |
| `data/textures/` | `804K` | `21` power-of-two WebP textures (`763,410 B` / `745.5 KB`) + `manifest.json` (`9.8K`) |
| `tests/` | `1.3M` | `122` test files (`380` automated tests; verified green at `42d32d6` locally & CI) |
| `render/` | `724K` | Shared `visual-engine.js`, `timeflow-webgl.js` (`1,496` lines), `timeflow-canvas.js`, `atlas-webgl.js` (`1,071` lines), `globe-canvas.js` (`842` lines), `texture-manager.js` (`537` lines) |
| `css/` / `vendor/` / `icons/` / `tools/` / `workers/` | `80K` / `72K` / `20K` / `16K` / `12K` | Tokens/layout, vendored `d3-geo` + `topojson-client`, PWA icons, build scripts, `timeflow-worker.js` |
| **Total repo / v9.1.1 signed APK** | `27M` / **`5,115,671 B` (`4.9 MiB`)** | GitHub Actions Run `52085673312` (`relativmap-v9.1.1-release`) |

### Verified Baseline Test Status (at `42d32d6`, unchanged since Stage 6)
- `380/380` automated tests (`122` files), `85/85` scientific benchmarks (`tools/verify-cli.mjs`), `249/249` syntax checks, `162` staged offline files (`5296.7 KB raw`).
- Note: Not re-executed inside Stage 0 because zero source, asset, or test files changed. Physical Realme 12x Android WebView runtime remains **UNVERIFIED**.

---

## 2. Files Inspected & Reusable Systems Identified

| System | Inspected Files | Already Implemented (REUSE) | Actual Gap for v9.2 |
| --- | --- | --- | --- |
| **3D Visual & WebGL Engine** | `render/visual-engine.js`, `render/timeflow-webgl.js` (`1,496L`), `render/timeflow-canvas.js` | WebGL 2/1 + Canvas 2D fallback, unified tap/pinch/orbit camera, sphere & ring mesh builders, `contextlost`/`restored` recovery, priority-sorted AABB label culling in TIMEFLOW. | **No second 3D engine needed.** Extend cleanly with asset-manifest resolution tiers and reusable dialog preview hook where justified. |
| **Texture Manager** | `render/texture-manager.js` (`537L`), `data/textures/manifest.json`, `TEXTURE_ATTRIBUTION.md` | LRU eviction (`0`/`14`/`24` entries), `gl.deleteTexture()`, `onContextRestored()`, WebP codec probe, `evaluateTextureResolution()` oversampling honesty, epoch-locked spin matrices. | (1) `TEXTURE_CATALOG` is hardcoded in JS instead of manifest-driven; (2) no **byte-based VRAM cap** (count-only eviction could hold `14 × 2K` maps ≈ `150 MB` VRAM); (3) no `thumbnail`/`gallery`/`mediaKind` registry for object hero images. |
| **TIMEFLOW Catalogue & Profiles** | `data/timeflow-catalog.json` (`34K`, `40` bodies, `10` events), `data/timeflow-profiles.json` (`63K`, `40` profiles), `core/physics/timeflow-profiles.js` (`629L`) | `1` star (`sun`), `8` planets, `12` moons, `5` dwarf planets, `6` asteroids, `4` comets/interstellar, `4` spacecraft (`iss, hubble, jwst, voyager-1`). Full 7-section profile computation + `COMPARISON_PRESETS`. | (1) **`23/40` existing bodies lack dedicated `.webp` imagery** (`phobos, deimos, enceladus, rhea, iapetus, triton, eris, haumea, makemake, vesta, pallas, hygiea, eros, bennu, apophis, halley, comet-67p, neowise, oumuamua, iss, hubble, jwst, voyager-1`); (2) missing curated objects (`Ryugu`, `Psyche`, `Hale-Bopp`, `Voyager 2`, `Cassini`, `Juno`, `New Horizons`, `Parker Solar Probe`, `Artemis` mission); (3) distant stars (`sirius-a`, `proxima-centauri`, `betelgeuse`, etc.) **already exist in `data/observatory-catalog.json` (`26` stars)** — must be **cross-linked via a unified shared object index**, NOT placed into TIMEFLOW's AU orbital engine! |
| **Object Info & Compare Dialogs** | `ui/timeflow-info-dialog.js` (`531L`), `ui/timeflow-compare-dialog.js` (`383L`) | 7-section tabs (`Overview`, `Physical`, `Orbit`, `Structure`, `Light & GR`, `Missions`, `Schematics`), deterministic SVG interior/conic diagrams, linear/log10 scale comparison bars. | Missing bundled hero WebP photography + caption/media-provenance badges (`REAL PHOTO`, `DATA MAP`, `MODEL`, `ILLUSTRATION`), interactive mini-3D preview option, richer exploration timeline, and gravity/relativistic-clock comparison extensions. |
| **Atlas Geodesy & Globe** | `render/atlas-webgl.js` (`1,071L`), `render/globe-canvas.js` (`842L`), `ui/atlas-view.js`, `data/countries-110m.json` (`105.2K`, `177` features), `data/countries-50m.json` (`738.7K`, `241` features), `data/gazetteer.json` (`11K`, `30` anchors), `core/gazetteer.js` (`233L`) | Both TopoJSONs have `0` missing `properties.name`; `atlas-webgl.js` already has basic `tryPlaceLabel()` AABB anti-overlap for satellites + Origin/Dest/Home pins. | (1) Zero country metadata (ISO, capital, flag, pop, area, centroid, UTC zone, sovereign/territory/disputed classification); (2) **country names are never drawn on the globe/map**; (3) only **10 Indian / 3 Jharkhand** entries exist in `gazetteer.json`; (4) no read-only `500–1,000` city database; (5) no **3-tier zoom-LOD label engine** or Atlas search box; (6) `countries-50m.json` is excluded from `sw.js` precache (only copied by `prepare-web.mjs`). |
| **Offline Staging & SW** | `tools/prepare-web.mjs` (`48L`), `sw.js`, `tests/pwa-assets.test.mjs` | Deterministic staging from `PRECACHE_ASSETS` + `EXTRA_ASSETS` (`sw.js`, `data/countries-50m.json`); strict zero-external-URL and pure-`core/` tests. | `sw.js` `caches.addAll(PRECACHE_ASSETS)` is **all-or-nothing**. Large v9.2 imagery (`~10–25 MB`) **must** live in a separate `BUNDLED_MEDIA_ASSETS` list staged by `prepare-web.mjs` into `www/` (and Android APK `assets/public/`) while `sw.js` caches them **lazily on first view** instead of choking initial PWA install. |

---

## 3. Target v9.2 Architecture Decisions

1. **Single Shared Celestial Object Index (`core/celestial-index.js` — planned Stage 2):**
   - Pure DOM-free façade unifying TIMEFLOW's solar-system records (`timeflow-catalog.json` + `timeflow-profiles.json`) and Observatory's deep-space records (`observatory-catalog.json`: `26` stars incl. `sirius-a`, `proxima-centauri`, `betelgeuse`, `19` exoplanets, `13` galaxies, `11` extremes, `5` events) so **zero duplicate conflicting specs** of Saturn, Sun, or stars can exist.
2. **Single Read-Only Geographic Reference Layer (planned Stages 5–6 & 8):**
   - Keep `data/gazetteer.json` **strictly untouched** for user-editable/locked anchor pins (`localStorage`, Verify CRUD table, existing tests).
   - Add dedicated read-only static JSON datasets unified through a single pure query/search module (`core/geo/atlas-database.js`):
     - `data/atlas-countries.json` (`200+` sovereign/territory/disputed-aware entries keyed to Natural Earth names)
     - `data/atlas-cities.json` (`500–1,000` ranked global cities with `tier`, `population`, `countryCode`)
     - `data/atlas-jharkhand.json` (all `24` districts + `100+` verified settlements/towns) + optional open-license simplified `data/jharkhand-districts.json` TopoJSON if verified cleanly.
3. **Deliberate Bundled Asset & VRAM Budget (`data/assets-manifest.json` — planned Stage 1):**
   - **Core eager precache (`sw.js` `PRECACHE_ASSETS`):** code + CSS + compact JSON catalogs (`atlas-*.json` ~0.5–1 MB) + `countries-110m.json` (`105 KB`) + base planetary maps — target **`< 8 MB`** for fast PWA boot.
   - **Bundled-in-APK lazy media (`prepare-web.mjs` `BUNDLED_MEDIA_ASSETS` → `www/` → APK `assets/public/`):** hero WebP photos (`800–1024 px`, `80–280 KB`), thumbnails (`240–320 px`, `12–35 KB`), extended small-body/moon textures (`512–1024 px`), plus `countries-50m.json` (`739 KB`). Target total v9.2.0 APK: **`~20–45 MB`** (rich, zero internet required after install, safe for GitHub Actions & Realme 12x).
   - **GPU VRAM ceiling:** byte-tracked LRU eviction in `texture-manager.js` (`0 MB` Performance 2D · `<= 48 MB` Balanced · `<= 96 MB` High), mipmapped power-of-two textures only; dialog hero `<img>` elements use `loading="lazy"` + `decoding="async"` (`0 MB` idle GPU VRAM).
4. **Media Provenance Taxonomy (Never Blur Real Photos vs Illustrations):**
   - Every bundled image records `{ kind: 'REAL_PHOTO' | 'SCIENTIFIC_MOSAIC' | 'FALSE_COLOR_DATA' | 'SIMULATION_RENDER' | 'ILLUSTRATION', license, organization, sourceUrl, attribution, verified }`.
   - Note: `tests/pwa-assets.test.mjs:63` forbids `http(s)://` in ALL `css/`, `ui/`, `render/`, `core/`, `index.html`, `sw.js` files — **all source URLs live exclusively in `data/*.json` and `*.md`**.

---

## 4. Protected Invariants & Regression Risks

| Invariant / Test | Constraint |
| --- | --- |
| `tests/pwa-assets.test.mjs` | Zero `http(s)://` in app JS/CSS/HTML; zero geolocation; `core/` free of DOM/browser/`fetch`/`node:` globals; `countries-110m.json` = `177` features. |
| `tests/stage5-release.test.mjs` | `countries-50m.json` = `241` regions, staged into `www/`. |
| `tests/stage104`–`stage109` | Preserve `53` help entries, `14` tutorials, `30` glossary terms, `EXPLAIN_PROVENANCE`, and add `helpId` mappings / explicit exclusions for **every** new interactive control added in v9.2. |
| `tools/verify-cli.mjs` | Preserve **`85/85`** reference benchmarks and all `L1–L5` epistemic classifications. |
| Legacy `README.md` / `manual-content.js` lineage | Keep historical version tokens (`v6.x.0-alpha.x`, `81/81`, `90001`, etc.) intact during Stage 12 bump. |

---

## 5. Approved 13-Stage Implementation Plan (Stages 0–12)

- **Stage 0 (This stage):** Source Audit & v9.2 Architecture (`docs/v9.2/*`, branch created)
- **Stage 1:** Premium Visual System & Asset Architecture (`data/assets-manifest.json`, VRAM byte-budget LRU, `prepare-web.mjs` lazy bundled list, `sw.js` eager/lazy split, fallback card/media primitives)
- **Stage 2:** TIMEFLOW Celestial Object Library (`40 → 50–60` objects + `core/celestial-index.js` uniting Solar System + Observatory stars)
- **Stage 3:** Bundled Celestial Imagery & Textures (verified PD / CC BY WebP textures, hero photos & thumbnails for missing `23` bodies + new objects; honest fallbacks where unverified; can split into 3A/3B if batch is large)
- **Stage 4:** Premium Reusable Object Information Windows (hero WebP gallery, provenance badges, optional 3D preview, mission timeline, related experiments)
- **Stage 5:** Global Atlas Country & Capital Database (`200+` records in `data/atlas-countries.json` + country inspect panel & flags)
- **Stage 6:** Global Atlas Cities Database (`500–1,000` ranked cities in `data/atlas-cities.json` + unified offline search, keeping `gazetteer.json` intact)
- **Stage 7:** Adaptive 3-Tier Zoom-LOD Cartography & Globe Labels (countries → capitals/metros → towns, collision & rotation culling, selection/search protection across 3D WebGL + 2D projections)
- **Stage 8:** Jharkhand Geographical Expansion (all `24` districts, `100+` verified towns/settlements + verified open-license district boundaries if available)
- **Stage 9:** Cosmic Scale Comparison & Scientific Comparison Lab (Earth→Jupiter→Sun→stars + gravity/orbit/relativistic clock comparisons from shared records)
- **Stage 10:** Spacecraft Mission Explorer, Asteroid/Comet Explorer & Discovery Timeline (explicit ephemeris vs `EDUCATIONAL_VISUAL` mission paths + Observatory links)
- **Stage 11:** Cinematic Interaction, Smooth Transitions & Mobile UX Polish (camera damping, responsive panels, reduced-motion safety, VRAM/GC profiling)
- **Stage 12:** Full Regression, Asset/License Audit, Release (`9.2.0` / `90200`), Signed CI APK Build, SHA-256 & `RelativMap-v9.2.0-Final-Handover.zip`

---

## 6. Open Technical Questions / Risk Mitigations for Upcoming Stages
1. **Verified asset acquisition (Stage 3):** Real NASA/JPL/ESA/USGS WebP images must be fetched & individually license-checked (with zero fake/unverified photos) and compressed cleanly before bundling. Any object without a verified PD/CC-BY image uses an honest schematic placeholder tagged `ILLUSTRATION`.
2. **Jharkhand district polygons (Stage 8):** Need an open-license simplified GeoJSON/TopoJSON (e.g., DataMeet / OSM-derived, attributed explicitly); if unavailable or license-unclear, defer polygons honestly rather than inventing borders.
3. **Android APK hardware telemetry:** Remains **UNVERIFIED** in Termux until tested on the Realme 12x (`8 GB` RAM, Android 16).

*Stage 0 complete — zero runtime files modified. Waiting for `"proceed"` to begin Stage 1.*
