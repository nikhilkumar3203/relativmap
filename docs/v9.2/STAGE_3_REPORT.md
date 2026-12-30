# RelativMap v9.2 — Stage 3 Report: Bundled Celestial Imagery & Textures

- **Stage:** 3 — Bundled Celestial Imagery & Textures
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 2):** `7b28e54`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 3 bundle 46 verified NASA PD WebP hero images with visual QA`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node/MockDOM + Termux visual contact-sheet checks only)

---

## 1. Visual Sourcing & Quality Assurance Process
- Queried the official **NASA Images API (`images-api.nasa.gov`)** for U.S. Public Domain planetary, lunar, small-body, spacecraft, and deep-space imagery (zero API keys, zero non-PD scraping, zero AI-generated imagery mislabeled as photos).
- Encoded all images locally via Python `Pillow 13.0.0` (`max_side <= 960 px`, Lanczos resize, `WebP q=78, method=6`), verifying valid `RIFF`/`WEBP` signatures and exact disk byte counts.
- **Visual QA caught and replaced 6 suboptimal candidates** using contact sheets:
  - `jupiter`: upgraded from Great Red Spot crop (`PIA21775`) to full-globe Hubble portrait (`PIA22946`).
  - `mars`: trimmed excess pure-black vertical letterbox margins on `PIA04591` (`540×810 → 540×541`).
  - `neowise`: replaced infrared discovery dot frame (`PIA23792`) with visible-light comet tail + ISS streak (`NHQ202007180001`).
  - `voyager-1`: replaced distance-scale diagram (`PIA17046`) with historical JPL Golden Record preparation photo (`PIA21741`).
  - `jwst`: replaced uncoated carbon-composite backing shots (`e000495`, `e000440`) with the full gleaming gold 18-segment primary mirror (`GSFC_20171208_Archive_e000368`).
  - `bennu`: replaced orbit-diagram graphic (`PIA24101`) with real OSIRIS-REx northern-hemisphere boulder/regolith mosaic (`2019-02-25_regolith_image_compilation`).

## 2. Assets Added & Modified
- **Created `data/media/*.webp` (`46` files, `2,837,142 B` / `2.71 MB` exact, `2.9M` on disk):**
  - Covers **`43/49` TIMEFLOW bodies**: `1` star (`sun`), `8/8` planets, `12/12` moons, `3/5` dwarf planets (`pluto`, `ceres`, `eris`), `4/8` asteroids (`vesta`, `eros`, `bennu`, `psyche`), `5/5` comets (`halley`, `comet-67p`, `neowise`, `hale-bopp`, `oumuamua`), and `10/10` spacecraft (`iss`, `hubble`, `jwst`, `voyager-1`, `voyager-2`, `cassini`, `juno`, `new-horizons`, `parker-solar-probe`, `artemis-1`).
  - Plus **`3` Observatory landmarks**: `andromeda-m31`, `milky-way`, `crab-nebula-pulsar`.
  - **Honest `mediaKind` breakdown:** `23` `REAL_PHOTO`, `12` `SCIENTIFIC_MOSAIC`, `6` `FALSE_COLOR_DATA` (`sun`, `venus`, `titan`, `pluto`, `andromeda-m31`, `milky-way`), `5` `ILLUSTRATION` (official NASA/ESO artist concepts/diagram: `oumuamua`, `voyager-2`, `cassini`, `psyche`, `eris`).
  - **Intentionally un-imaged (`6` bodies kept on honest `ILLUSTRATION` SVG fallback):** `ryugu`, `haumea`, `makemake`, `pallas`, `hygiea`, `apophis`.
- **Preserved `data/textures/*.webp` & `data/textures/manifest.json` untouched** (`21` equirectangular POT textures, `763,410 B`) so `stage40-planetary-textures.test.mjs` remains 100% green.
- **Modified `data/assets-manifest.json`** — populated all `46` entries in `mediaAssets` with `cachePolicy: "lazy"`, exact `bytes`/`width`/`height`, `nasaId`, `license: "U.S. Public Domain"`, `attribution`, and zero `http(s)://` URLs.
- **Modified `TEXTURE_ATTRIBUTION.md`** — appended complete Stage 3 attribution table with every `nasaId`, `https://images.nasa.gov/details/<nasaId>`, agency credit, original size, processed WebP size, and `mediaKind`.

## 3. Tests Created & Updated
- **Created `tests/stage112-v92-bundled-media.test.mjs`** (`3` tests: `Stage 3A` orphan-free RIFF/WEBP + manifest byte parity + URL-free manifest + `TEXTURE_ATTRIBUTION.md` coverage; `Stage 3B` honest `ILLUSTRATION`/`FALSE_COLOR_DATA`/fallback classifications + `43/49` TIMEFLOW hero coverage; `Stage 3C` `prepare-web.mjs` offline bundling with compact eager precache).
- **Updated `tests/stage110-v92-asset-architecture.test.mjs`** (`mediaCount: 0 → 46`, lazy paths check, `bennu` fallback check → `haumea`, `earth.webp` → `earth-hero.webp` hero priority).
- **Updated `tests/stage111-v92-celestial-library.test.mjs`** (`cassini` now returns bundled NASA `ILLUSTRATION` with `isFallback: false`, `ryugu` remains fallback).

## 4. Verification Results
- `node --check` on `stage110`, `stage111`, `stage112`: **0 errors**
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s3"`: **`212` files (`8182.8 KB raw; eager=4673.4 KB, lazy=3509.3 KB`)** (`+41.3 KB` eager delta vs Stage 2; `46` lazy hero WebPs + `countries-50m.json`)
- Full suite `node --test tests/*.test.mjs`: **`391/392` passed, `1` failed** (`tests/stage110-v92-asset-architecture.test.mjs:178` expected pre-Stage-3 `earth.webp`, actual `earth-hero.webp`).
- Follow-up after updating `stage110:178`: `node --test tests/stage110-v92-asset-architecture.test.mjs` → **`5/5` passed (`2,709.0 ms`)**.

## 5. Performance Implications, Limitations & Acceptance Status
- **Performance:** Total visual bundle across **67 WebP assets** (`21` surface maps + `46` hero images) is **`3.43 MB`** (`3,600,552 B`), well under the `45 MiB` budget, leaving plenty of headroom for Stages 5–8 Atlas databases. All `46` hero images use `cachePolicy: "lazy"` so initial PWA install stays compact (`4.56 MiB` raw eager).
- **Known limitations:**
  - `6` TIMEFLOW bodies (`ryugu`, `haumea`, `makemake`, `pallas`, `hygiea`, `apophis`) still use honest `ILLUSTRATION` SVG fallbacks because no clean NASA PD direct photograph was bundled in Stage 3 (e.g., JAXA/ESO non-NASA licenses or unresolved point sources).
  - Hero images are not yet displayed inside `ui/timeflow-info-dialog.js` — wiring the premium hero gallery, lightbox, and Explore Further links is **Stage 4**.
  - Full `392`-test suite was **not** re-run a second time after the 1-line `stage110:178` update (`391/392` full run + `5/5` targeted `stage110` re-run).
  - Physical Realme 12x Android WebView rendering/decoding telemetry remains **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 3 complete, committed separately, Stage 4 **not** started.
