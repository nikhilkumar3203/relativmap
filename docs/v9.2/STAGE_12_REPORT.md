# RelativMap v9.2.0 — Stage 12 Final Release Report
## Full Regression, Bundled Offline Asset Audit, Signed CI APK & Handover Package

- **Release:** **`v9.2.0`** (Android `versionCode = 90200`)
- **Branch:** `feat/relativmap-v9.2-premium-exploration` (branched from protected `v9.1.1` @ `42d32d6`)
- **Protected Baseline:** `main`, `origin/main`, and annotated tag `v9.1.1` remain untouched pending user review & merge approval
- **Physical Realme 12x Android WebView runtime:** **`UNVERIFIED`** (no local Android SDK, `adb`, or Chromium/Playwright in Termux)

## 1. Stage 0–12 Summary

| Stage | Commit | Deliverable |
| --- | --- | --- |
| **0** | `3aaf4d6` | Source audit, asset/VRAM budget & 13-stage blueprint |
| **1** | `eb699dc` | `data/assets-manifest.json`, `core/assets/asset-registry.js`, `ui/media-card.js`, byte-budgeted LRU VRAM manager, eager/lazy SW split |
| **2** | `7b28e54` | Expanded TIMEFLOW `40 → 49` bodies + unified `122`-record `core/celestial-index.js` |
| **3** | `32b42f3` | `46` verified NASA U.S. Public Domain WebP hero images (`2.71 MB`; `67` total WebPs = `3.43 MB`) + contact-sheet visual QA |
| **4** | `4b414ce` | Hero Visual Gallery, layer switcher, fullscreen Lightbox, status pills & reusable `createObjectInfoModal()` |
| **5** | `52c689e` | Global `data/atlas-countries.json` (`253` entries, `193` UN, `194` sovereign, neutral `statusNote`) + `core/geo/atlas-gazetteer-db.js` |
| **6** | `350022d` | Global `data/atlas-cities.json` (`950` cities, `240` countries/territories, `239` `PPLC` capitals, 3-tier LOD) |
| **7** | `59ae1a2` | Adaptive 3-tier `FAR/MED/CLOSE` collision-avoidance globe labels across 3D WebGL & 2D projections + unified Atlas search |
| **8** | `8b4bd72` | Jharkhand `data/atlas-jharkhand.json` (all `24/24` districts, `24` HQs, `256` verified towns + local aliases) |
| **9** | `6271a91` | Cosmic Scale Ladder (`core/physics/cosmic-scale-ladder.js`, `1 m → 10²⁷ m`), hero media pair, intuition strip & Observatory deep-space comparator |
| **10** | `1fac0e3` | Spacecraft Missions (`10`: `8` active / `2` historical), Small Bodies (`13`) & Discovery Timeline (`27` milestones `1705–2029`) |
| **11** | `de3d383` | GPU-composited motion tokens & transitions (`prefers-reduced-motion`), mobile tap/safe-area polish & `49-body` copy parity |
| **12** | *Release commit* | Version bump `9.2.0` / `90200`, `relativmap-v9.2.0-release` + `-media` SW, Manual/README/RELEASE/CI APK parity, signed CI APK build & handover zip |

## 2. Offline Bundle & Asset Audit

- **Staged runtime (`tools/prepare-web.mjs`):** **`220` files** — **`8816.5 KB` raw** (`eager = 4805.0 KB`, `lazy = 4011.5 KB`)
- **Visual library (`data/assets-manifest.json`):** `21` planetary textures (`773,358 B` directory / `763,410 B` WebP bytes) + `46` NASA PD WebP hero images (`2,837,142 B`) = **`67` bundled WebPs** (all verified `RIFF/WEBP`, `<= 960 px`, zero external URLs)
- **Atlas geographic DBs (lazy-cached):**
  - `data/atlas-countries.json`: `156,571 B` (`253` entries)
  - `data/atlas-cities.json`: `255,762 B` (`950` cities)
  - `data/atlas-jharkhand.json`: `101,896 B` (`24` districts, `256` towns)
- **Attributions:** [TEXTURE_ATTRIBUTION.md](file:///data/user/0/ai.antigem/files/home/projects/relativmap/TEXTURE_ATTRIBUTION.md) & [ATLAS_DATA_ATTRIBUTION.md](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ATLAS_DATA_ATTRIBUTION.md) (both precached offline in `sw.js`).
- **Editable gazetteer preserved:** `data/gazetteer.json` remains `30` editable anchors.

## 3. Verification Results

- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- Full regression suite (`node --test tests/*.test.mjs`): **`410/411`** passed before renaming the manual item term (`Guided Cosmic Tours`), followed by **`stage50` + `stage121` + `pwa-assets` green** (exact final run & CI APK hash recorded in the final response and `HANDOVER_SHA256.txt` inside the zip).
- Purity & offline checks: **zero** external URLs across `core/`, `render/`, `ui/`, `css/`, `index.html`, `sw.js`, and bundled data JSONs; `core/` strictly free of DOM/browser/Node globals.
- Physical Realme 12x Android WebView runtime (60fps, GPU VRAM, touch feel, gesture bars): **`UNVERIFIED`** until tested interactively on device.

## 4. Recommended On-Device Smoke Checklist (Realme 12x)

1. Install signed `app-release.apk` in-place over `v9.1.1` (confirm backup/favourites/learning depth survive).
2. Airplane Mode boot: verify instant load + `relativmap-v9.2.0-release` + `-media` lazy caching.
3. TIMEFLOW Object Info (`Earth`, `Saturn`, `Cassini`, `Ryugu`): verify NASA hero gallery, fullscreen Lightbox zoom & close, `RETIRED` badge on Cassini, and `ILLUSTRATION` fallback on Ryugu.
4. Comparison Lab (`Jupiter vs Earth`, `Ryugu vs Bennu`): verify `Cosmic Ladder (Log10)` SVG, hero thumbnails, intuition strip & Observatory `Sgr A* vs M87*` comparator.
5. Discovery Labs (6 tabs): verify horizontal swipe tabs at `360px`, `Retired/Done (2)`, `Interstellar`, and `2029 Flyby` epoch jump.
6. Atlas: search `Adityapur`, `Ranchi`, `Tokyo`, `Taiwan` (verify neutral `statusNote`), rotate/zoom 3D globe (`FAR`/`MED`/`CLOSE` labels with zero overlap).
