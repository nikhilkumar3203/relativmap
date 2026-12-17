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
1. In GitHub **Actions → Build Android APK (Capacitor)**, tap **Run workflow** (or push a tag like `v1.3.0`).
2. The Ubuntu cloud runner temporarily installs Capacitor 6 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share` with `--no-save`, never committed to the repo), runs `node --test`, stages `www/`, runs `npx cap sync android`, and compiles **`app-debug.apk`** with Java 17.
3. Download the **`relativmap-debug-apk`** artifact from the workflow run right onto your phone and install it.

### Optional Signed Release APK
If you want a signed release APK (for long-term updates or distribution), add these 4 **GitHub Repository Secrets** (never commit `.jks`/`.keystore` files!):
- `ANDROID_KEYSTORE_BASE64` — base64-encoded keystore file
- `ANDROID_KEYSTORE_PASS` — keystore password
- `ANDROID_KEY_ALIAS` — key alias
- `ANDROID_KEY_PASS` — key password

When all 4 secrets are present, `build-apk.yml` automatically builds, signs, and uploads `relativmap-release-apk` too (deleting the temporary decoded keystore immediately after Gradle finishes).

## 5. Offline-Hardened History (`v1.2.0` → `v1.3.0`)
- **`v1.2.0` Pre-APK Hardening (`ui/export-helper.js`):** Hardens PNG card (`1080×1920`) and JSON backups across desktop Chrome, Android Chrome PWAs (delayed `URL.revokeObjectURL`), native Android Share/Filesystem plugins, and in-app Preview / Copy JSON fallback; `core/gazetteer.js` safely recovers if `localStorage` contains malformed JSON.
- **`v1.3.0` Blueprint Finale (`Stage 6`):** Adds Velocity's **Andromeda Paradox Simultaneity Sweeper** (`-10 ↔ +10 m/s`), **Tap-Anywhere Atlas Custom Pin** with editable elevation and one-tap Save to Gazetteer, Gravity's **Black Hole Scale-Shadow Overlay**, `@capacitor/filesystem` + `@capacitor/share` APK CI linking, `actions/setup-java@v5`, and synced **User Manual** documentation.

## 6. Offline Map Packs
- **Default (`110m`, 177 features):** ~106 KB raw (~39 KB gzipped), precached immediately in `sw.js`.
- **Optional (`50m`, 241 features):** ~739 KB raw (~236 KB gzipped), lazy-loaded offline only when you tap **50m Map** inside **Atlas**.
