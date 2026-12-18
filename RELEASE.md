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

## 5. Offline-Hardened History (`v1.2.0` → `v1.4.0`)
- **`v1.2.0` Pre-APK Hardening (`ui/export-helper.js`):** Hardens PNG card (`1080×1920`) and JSON backups across desktop Chrome, Android Chrome PWAs (delayed `URL.revokeObjectURL`), native Android Share/Filesystem plugins, and in-app Preview / Copy JSON fallback; `core/gazetteer.js` safely recovers if `localStorage` contains malformed JSON.
- **`v1.3.0` Blueprint Finale (`Stage 6`):** Adds Velocity's **Andromeda Paradox Simultaneity Sweeper** (`-10 ↔ +10 m/s`), **Tap-Anywhere Atlas Custom Pin** with editable elevation and one-tap Save to Gazetteer, Gravity's **Black Hole Scale-Shadow Overlay**, `@capacitor/filesystem` + `@capacitor/share` APK CI linking, `actions/setup-java@v5`, and synced **User Manual** documentation.
- **`v1.4.0` Motion, Custom BH & Universal Cards (`Stage 7`):** Adds `Polar` Hafele–Keating meridian track (`gr.hafeleKeatingIdealized`), Custom Black Hole mass slider (`0.5 M☉ ↔ 10¹⁰ M☉`), `▶ Animate` orbit & Twin Paradox playback, `Swap A ↔ B` corridor reversal in Atlas, universal `1080×1920` PNG Explainer Card buttons across **all 4 science workspaces**, `tools/configure-android-release.mjs` monotonic `versionCode`/`versionName` + `apksigner` CI readiness, and synced `v1.4.0` User Manual.
- **`v1.5.0` Kerr Spin, Horizon Tides & Observatory Atlas (`Stage 8`):** Adds exact analytical Kerr rotating black holes (`kerrBlackHoleProfile`, `r_+` & Bardeen–Press–Teukolsky ISCO up to `χ = 0.998`), Fermi radial tidal spaghettification (`tidalAccelerationAtRadius` across `Earth`/`10 M☉`/`Sgr A*`/`M87*`), Terrell–Penrose `City Corridor Grid` 3rd mesh, `30`-entry curated world + physics observatory gazetteer (`CERN`, `LIGO`, `JILA`, `ALMA/EHT`, `Mauna Kea`, `Greenwich`), searchable Verify city filter, and synced `v1.5.0` User Manual.

## 6. Offline Map Packs
- **Default (`110m`, 177 features):** ~106 KB raw (~39 KB gzipped), precached immediately in `sw.js`.
- **Optional (`50m`, 241 features):** ~739 KB raw (~236 KB gzipped), lazy-loaded offline only when you tap **50m Map** inside **Atlas**.
