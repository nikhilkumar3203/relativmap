# RelativMap v9.0.0 — Offline Asset & Texture Attribution Registry

RelativMap v9.0.0 operates **100% offline-first** with zero external CDNs, zero runtime image downloads, and zero third-party npm packages in the application bundle.

## 1. Offline Asset Footprint

- **Staged Runtime Bundle:** `150` files (`4825.0 KB` raw) staged by `tools/prepare-web.mjs` from `sw.js` `PRECACHE_ASSETS` + optional `data/countries-50m.json`.
- **v9 Runtime Additions:** `./render/visual-engine.js` and `./render/atlas-webgl.js` registered cleanly in `sw.js` and verified in `.github/workflows/build-apk.yml`.
- **Planetary & Earth Texture Registry:** `21` power-of-two WebP maps totaling **`745.5 KB`** (`763,410 B`) in `data/textures/*.webp`, cataloged in `data/textures/manifest.json` and `TEXTURE_ATTRIBUTION.md`.

---

## 2. WebP Planetary, Earth & Ring Map Reuse in v9.0.0

In v9.0.0, **Atlas 3.0 (`render/atlas-webgl.js`)** directly reuses three offline NASA Earth textures already bundled for **TIMEFLOW**:

| Asset File | Role in TIMEFLOW | Role in Atlas 3.0 (`earth3d`) | Source & License |
| :--- | :--- | :--- | :--- |
| `data/textures/earth.webp` | Epoch-locked rotating Earth globe | Primary surface terrain relief sphere aligned `< 0.05°` to WGS84 coordinates | NASA Visible Earth *Blue Marble Next Generation* (Public Domain) |
| `data/textures/earth-clouds.webp` | High-tier dynamic cloud deck | Time-driven semitransparent global cloud layer (`clouds` layer toggle) | NASA Visible Earth Clouds Mosaic (Public Domain) |
| `data/textures/earth-night.webp` | Night-side glowing urban lights | Shader-blended city lights inside computed solar night hemisphere (`night-lights` layer) | NASA Earth Observatory *Black Marble* (Public Domain) |

The remaining `18` WebP maps (`sun`, `mercury`, `venus`, `venus-radar`, `moon`, `mars`, `jupiter`, `saturn`, `saturn-ring`, `uranus`, `neptune`, `io`, `europa`, `ganymede`, `callisto`, `titan`, `pluto`, `ceres`) remain shared cleanly via `render/texture-manager.js` (`TEXTURE_CATALOG` & LRU GPU cache), backed by `TEXTURE_ATTRIBUTION.md` credits (NASA/JPL-Caltech, USGS Astrogeology, NASA/GSFC/ASU LRO, ESA/Rosetta, Johns Hopkins APL/SwRI, NASA/Dawn).

---

## 3. Geographic, Astrophysical & Vendor Datasets (Self-Hosted)

| Path | Role & Provenance |
| :--- | :--- |
| `data/countries-110m.json` / `data/countries-50m.json` | Offline Natural Earth `world-atlas` TopoJSON vector borders (Public Domain) |
| `vendor/d3-array.min.js`, `vendor/d3-geo.min.js`, `vendor/topojson-client.min.js` | Bundled BSD-3-Clause vector projection libraries |
| `data/constants.json` (`51`), `data/benchmarks.json` (`85`), `data/gazetteer.json` (`30+`) | CODATA 2022, IAG 2015 ($W_0$), WGS84, IAU 2012/2015 reference tables |
| `data/observatory-catalog.json` (`74` records), `data/cosmology-presets.json`, `data/cosmic-bodies.json`, `data/timeflow-catalog.json` (`40` bodies), `data/timeflow-profiles.json` (`36` profiles) | Curated Gaia DR3, Hipparcos, NASA Exoplanet Archive, NED/JWST, Planck/SH0ES, Standish/JPL SSD & CelesTrak catalogs (every item carries explicit quality tags & disclosures) |
