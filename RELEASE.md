# RelativMap Release & Phone-Only Deployment Guide

No laptop or local Android Studio SDK is required. Every release step runs either in **Termux** or on **free GitHub Actions**.

## 1. Local Verification (Termux)
```bash
cd /data/user/0/ai.antigem/files/home/projects/relativmap
node --test
node tools/verify-cli.mjs
node tools/prepare-web.mjs www
```
`prepare-web.mjs` stages only offline runtime files (plus the optional `data/countries-50m.json` map pack) into `www/`.

## 2. Offline Backup (No Internet Required)
```bash
git bundle create ../relativmap-backup.bundle --all
```

## 3. Free HTTPS PWA Hosting (GitHub Pages)
1. Create a GitHub repository named `relativmap` (Public for free Pages hosting).
2. Add your remote using your SSH key or credential helper (never paste tokens into repo files).
3. Push `main` and tags: `git push -u origin main --tags`.
4. In GitHub **Settings → Pages**, set **Source** to **GitHub Actions**.
5. `.github/workflows/pages.yml` automatically runs `node --test`, stages `www/`, and publishes your HTTPS installable PWA.
6. Open the Pages URL in Chrome on your phone → **Add to Home screen / Install app** → works fully offline (even in Airplane Mode)!

## 4. Build an Installable Android APK (Zero Laptop SDK)
1. In GitHub **Actions → Build Android APK (Capacitor)**, tap **Run workflow** (or push a tag like `v1.4.0`).
2. The Ubuntu cloud runner temporarily installs Capacitor 6 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share` with `--no-save`, never committed to the repo), runs `node --test`, stages `www/`, runs `npx cap sync android`, sets monotonic `versionCode` / `versionName` via `tools/configure-android-release.mjs`, and builds APKs with Java 17.
3. Download **`relativmap-release-apk`** (`app-release.apk`) when signing secrets are configured, or `relativmap-debug-apk` (`app-debug.apk`) otherwise.

### Optional Persistent Signed Release APK
When you're ready for seamless in-place APK upgrades, add these 4 encrypted **GitHub Repository Secrets** (keep your `.jks`/`.keystore` backup outside the git repo, never commit keystores!):
- `ANDROID_KEYSTORE_BASE64` — base64-encoded PKCS12 keystore
- `ANDROID_KEYSTORE_PASS` — keystore password
- `ANDROID_KEY_ALIAS` — key alias
- `ANDROID_KEY_PASS` — key password

Whenever all 4 secrets are set, `build-apk.yml` automatically signs **`app-release.apk`**, checks its signature with `apksigner verify --print-certs`, wipes the temporary keystore file immediately (`if: always()`), and uploads `relativmap-release-apk` with monotonic `versionCode` (`MAJOR*10000 + MINOR*100 + PATCH`, e.g., `1.4.0` → `10400`).

## 5. Offline-Hardened Release History (`v1.2.0` → `v2.0.0`)
- **`v1.2.0` Pre-APK Hardening (`ui/export-helper.js`):** Hardens PNG card (`1080×1920`) and JSON backups across desktop Chrome, Android Chrome PWAs (delayed `URL.revokeObjectURL`), native Android Share/Filesystem plugins, and in-app Preview / Copy JSON fallback; `core/gazetteer.js` safely recovers if `localStorage` contains malformed JSON.
- **`v1.3.0` Blueprint Finale (`Stage 6`):** Adds Velocity's **Andromeda Paradox Simultaneity Sweeper** (`-10 ↔ +10 m/s`), **Tap-Anywhere Atlas Custom Pin** with editable elevation and one-tap Save to Gazetteer, Gravity's **Black Hole Scale-Shadow Overlay**, `@capacitor/filesystem` + `@capacitor/share` APK CI linking, `actions/setup-java@v5`, and synced **User Manual** documentation.
- **`v1.4.0` Motion, Custom BH & Universal Cards (`Stage 7`):** Adds `Polar` Hafele–Keating meridian track (`gr.hafeleKeatingIdealized`), Custom Black Hole mass slider (`0.5 M☉ ↔ 10¹⁰ M☉`), `▶ Animate` orbit & Twin Paradox playback, `Swap A ↔ B` corridor reversal in Atlas, universal `1080×1920` PNG Explainer Card buttons across **all 4 science workspaces**, `tools/configure-android-release.mjs` monotonic `versionCode`/`versionName` + `apksigner` CI readiness, and synced `v1.4.0` User Manual.
- **`v1.5.0` Kerr Spin, Horizon Tides & Observatory Atlas (`Stage 8`):** Adds exact analytical Kerr rotating black holes (`kerrBlackHoleProfile`, `r_+` & Bardeen–Press–Teukolsky ISCO up to `χ = 0.998`), Fermi radial tidal spaghettification (`tidalAccelerationAtRadius` across `Earth`/`10 M☉`/`Sgr A*`/`M87*`), Terrell–Penrose `City Corridor Grid` 3rd mesh, `30`-entry curated world + physics observatory gazetteer (`CERN`, `LIGO`, `JILA`, `ALMA/EHT`, `Mauna Kea`, `Greenwich`), searchable Verify city filter, and split GitHub Pages build/deploy jobs.
- **`v1.6.0` Rocket Propulsion, ZAMO Frame-Drag & Challenges (`Stage 9`):** Adds exact Ackeret Rocket Mass Ratios (`relativisticRocketRatio` across Photon/Fusion/Ion/Chemical drives), Kerr ZAMO Frame-Dragging & photon orbit rings (`kerrFrameDraggingAtRadius`), Latitude-weighted Hafele–Keating (`hafeleKeatingMultiLeg`), 1D Relativistic Velocity Addition combiner UI, and `8` Predict-First Field Challenges (`core/physics/challenges.js`).
- **`v1.7.0` Optical Doppler Spectrum, Multi-Leg Flight Builder & Formulas (`Stage 10`):** Adds EM Optical Doppler Spectrum & 90° Transverse Redshift (`dopplerSpectrumFromRapidity`), Escape-Speed to Schwarzschild Compactness Bridge (`orbitalAndEscapeProfile`), Custom Multi-Leg Hafele–Keating Flight Builder with piecewise `spacetime-canvas.js` curves, and `core/physics/formulas.js` searchable equation sheet.
- **`v1.8.0` Minkowski Causality Interval, 10–30 ms Isochrones & Clean UI (`Stage 11`):** Adds `invariantInterval1D` (Timelike/Lightlike/Spacelike classification & time-order flip threshold), `10/20/30 ms` globe light-cone isochrones, Solar Radio Lag (DSN) out to `165 AU`, and topbar `Clean` recording mode toggle.
- **`v2.0.0` Production Suite & Signed Release APK (`Stage 12`):** Adds Full Workspace Backup & Restore JSON (`core/workspace-backup.js`), Instrument Self-Diagnostics (`core/diagnostics.js`), keyboard tabbar accessibility & `prefers-reduced-motion` guard, Node 24 GitHub Actions upgrades, and persistent signed Android Release APK (`app-release.apk`).
- **`v3.0.0` RelativMap 4.0 — Cosmic Evolution & Observable Universe (`Stages 18–22`):** Introduces the 6th **Cosmos** workspace with adaptive Gauss–Kronrod G7-K15 FLRW integrator (`core/physics/cosmology.js`), Planck 2018 vs SH0ES 2022 Hubble-tension comparison, Custom FLRW Parameter Studio, Particle/Event/Hubble-sphere horizons, Interactive Cosmic Timeline, and Cross-Workspace Bridges to Velocity/Gravity/Transit/Atlas.
- **`v4.0.0` RelativMap 5.0 — The Astrophysical Observatory (`Stages Obs-1..Obs-7`):** Introduces the 7th **Observatory** workspace (`core/physics/astrophysics.js`, `74` curated catalog records, `6`-tier `DATA_QUALITY_TIERS` provenance, IndexedDB `v2` `datasets` store) across **Stars & HR**, **Evolution Sim** (`0.04–50 M☉`), **Exoplanets** (`TRAPPIST-1`, `Kepler-186`, Bond albedo $T_{\text{eq}}$ & habitability caveats), **Galaxies & Obs** (Local Group blueshift vs FLRW `D_A`/`D_L` & `1.22λ/D` diffraction), **Extremes** (BH/Pulsar/Magnetar/WD linked to `gr.js`), **Multi-Messenger** (`8`-channel events & `E = hν`), **Data Packs** (offline JSON import/export & ADQL query builder), and Android `versionCode 40000`.
- **`v5.0.0` RELATIVMAP: TIMEFLOW (`Stages TF-1..TF-7`):** Introduces the 8th **Timeflow** workspace with 36-body barycentric analytical ephemeris + Vallado SGP4, live Symplectic Yoshida-4 / Verlet / RK45 / RK4 N-body integrator (`+1PN Solar GR`) inside `workers/timeflow-worker.js`, `Hypothetical Sandbox`, 400-pt `Float64Array` ring trails, `10` Curated Events, Opposition/Conjunction Alignment Scanner, Laplace/MM/Kirkwood Resonance Explorer, `>5 Myr` Lyapunov Chaos & Solar Evolution bridge, Retarded Light-Time (`OPTICAL` vs `MEASUREMENT`), Orbital Proper Time (`dτ/dt_TCB`), IndexedDB `v3` Bookmarks/Ephemeris Packs, `56` live benchmarks, and Android `versionCode 50000`.
- **`v5.1.0` TIMEFLOW 5.1 Realism, WebGL Textures & Mobile Polish (`Stages 1..6`):** Upgrades TIMEFLOW into a live real-time engine with authoritative `LiveClockController` UTC→TAI→TT→TDB sync, Web Worker `simMirror` crash fallback, 5-tier ephemeris `validityStatus`, reversible `∫(dτ−dt)`, scoped Hybrid WebGL 2/1 renderer (`render/timeflow-webgl.js`) + Canvas 2D fallback, `2,636`-star J2000 spectral skyfield, `21` power-of-two offline WebP planetary/cloud/ring textures (`745.5 KB` total; [TEXTURE_ATTRIBUTION.md](./TEXTURE_ATTRIBUTION.md)) with procedural shader fallback and epoch-locked axial spin/obliquity/Venus SAR radar toggle, Quick Focus Bar, smooth log-distance camera glides, double-tap zoom & pinch safety, bounding-box label collision culling, `Isolate Orbit`, signed forward/reverse N-body `Predicted Arc` trajectories, dynamic `True 1:1` vs `Enhanced` scale honesty strip, collapsible mobile drawers (`Fold Panels`), Android WebView safe-area/touch-callout hardening, and signed Release APK `versionCode 50100`.
- **`v5.2.0` TIMEFLOW 5.2 Interactive 3D Cosmic Observatory (`Stages 1..8`):** Transforms TIMEFLOW into an object-centric 3D observatory: (1) Category-adapted 5-tier Zoom (`Overview` → `Extreme`), viewport aspect framing, smart `+` zoom, drag/pinch sensitivity slider, & `Track Object`; (2) Camera-independent heliocentric sunlight, clip-space Saturn/Uranus rings (`w = zCam`) + Two-Pass close-up depth split, Dual Sphere LOD, comet coma/ion/dust tails, triaxial asteroids, 3D spacecraft meshes, and honest close-up texture resolution limits; (3) `450 ms` Long-Press / Right-Click / `Actions ⋯` Floating Context Menu with Nearby Object Disambiguation & Category Actions; (4) `data/timeflow-profiles.json` (`36` objects) + `core/physics/timeflow-profiles.js` & 7-Section Object Information Centre (`ui/timeflow-info-dialog.js`) with offline SVG interior/conic schematics; (5) Cross-Category Comparison Lab (`ui/timeflow-compare-dialog.js`) with Linear vs Log10 size bars & closing rates; (6) Instant Search, `★ Favourites` filter + Backup Parity (`core/workspace-backup.js`), Parent↔Satellite Hierarchy Bar, and calibrated sub-pixel reticles; (7) `5` Guided Observatory Tours + floating canvas Tour HUD, Pairwise Distance/Light-Time Calculator, and `4` tagged `HYPOTHETICAL` N-Body What-If experiments (`core/physics/timeflow-discovery.js`); and (8) Android WebView portrait/landscape polish with signed Release APK `versionCode 50200`.
- **`v5.2.1` TIMEFLOW 5.2 Hardening & WebView Bugfix Patch:** Replaces fixed close-up depth split with stratified gap-free depth bins (fixing missing Earth/parent globes from ISS/Moon close-ups), preserves open modal `scrollTop` & native `<select>` pickers during live simulation ticks, adds `popover="manual"` Top-Layer `#toast` promotion and Esc/Back `close` event sync across TIMEFLOW dialogs, synchronizes main-thread `activeSim` and `reqId` ordering with async Web Worker `SPAWN`/`MUTATE` packets, aligns `predictTrajectories()` preset horizons with actual `NBODY_PRESETS` IDs, hot-refreshes TIMEFLOW favourites/bookmarks/packs on Verify backup restore, and hardens `SPHERE_FS`/`RING_FS`/WebGL1/tier-switching (`versionCode 50201`).

## 6. Offline Map Packs
- **Default (`110m`, 177 features):** ~106 KB raw (~39 KB gzipped), precached immediately in `sw.js`.
- **Optional (`50m`, 241 features):** ~739 KB raw (~236 KB gzipped), lazy-loaded offline only when you tap **50m Map** inside **Atlas**.
