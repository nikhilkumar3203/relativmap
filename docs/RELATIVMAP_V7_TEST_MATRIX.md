# RelativMap v7.0.0 — Verification & Test Matrix

- **Version:** `v7.0.0` (`versionCode 70000`)
- **Service Worker Cache:** `relativmap-v7.0.0-release`
- **Physical Android Hardware / WebView Runtime:** **UNVERIFIED** (Node/Mock-DOM & CI APK build verified; physical device checklist provided below)

---

## 1. Automated Verification Matrix

| Suite / Command | Scope Covered | Status | Notes |
| :--- | :--- | :--- | :--- |
| `node --test tests/*.test.mjs` | Full offline unit, physics, accuracy, UI mock-DOM, PWA, Capacitor release config & v7 regression suite | **PASS (`325/325` across `102` files)** | Zero network calls, zero skips; `tests/stage83`..`tests/stage89` added for v7.0.0 Stages 1–7 |
| `node tools/verify-cli.mjs` | All `85/85` published & analytical benchmarks, `26` Jamshedpur corridors, Float64 safety audit | **PASS (`85/85`)** | Verified after Stage 4 benchmark expansion; re-verified after Stage 7 |
| `node tools/prepare-web.mjs` | Clean offline PWA / Capacitor `www/` bundle staging | **PASS (`145` files, `4431.6 KB` raw)** | Excludes tests, `.git`, keystores, and `core/data-node.js` |
| `tests/stage83-perf-optimizations.test.mjs` | Ephemeris LRU epoch cache, per-body WebGL scratch `Float32Array`, 0 per-frame uniform/attrib lookups, deferred Verify audit | **PASS** | Uses instrumented mock WebGL2 & mock-DOM |
| `tests/stage84-scientific-integrity.test.mjs` | Verify SI constants (`h`, `hbar`, `k_B`, `sigma_sb`), compound denominator warning, Gaia `distance_err_pc` modulus, 7-menu audit incl. TIMEFLOW, offline OMM/TLE paste | **PASS** | Exercises `astrophysics`, `validator`, `ephemeris`, `timeflow-view` |
| `tests/stage85-viz-refinement.test.mjs` | Verify plotter collapse on `eq`/`system`, `[L1]`/`[L4]`/`L5` canvas badges, TIMEFLOW Inspector `NASA MAP` vs `PROCEDURAL` badge | **PASS** | Captures Canvas 2D text draw calls |
| `tests/stage86-offline-data.test.mjs` | `51` CODATA 2022 constants (`m_e`, `m_p`, `alpha`, `avogadro_NA`), `85/85` benchmarks, `135+` provenance models, EGM96 deg≤4 geoid model & Atlas UI | **PASS** | Verified Indian Ocean low (`-63.3 m`), New Guinea high (`+66.7 m`), Iceland (`+37.5 m`) |
| `tests/stage87-reliability-idb-backup.test.mjs` | IndexedDB `tx.oncomplete` commit barrier, `QuotaExceededError`, `onversionchange`, corrupt backup per-entry skip recovery, `webglcontextlost`/`restored`, domain bounds | **PASS** | Uses async fake `indexedDB` transaction queue + mock GL2 events |
| `tests/stage88-ux-accessibility.test.mjs` | `>=40–42 px` CSS button/drawer targets, `:focus-visible`, `prefers-reduced-motion`, `Clean` mode preservation, `.guide-points` across all 8 views | **PASS** | Inspects `css/layout.css` & `ui/*-view.js` |
| `tests/stage89-v7-release.test.mjs` | End-to-end `7.0.0` / `versionCode 70000` / `sw.js` complete precache / `.github/workflows/build-apk.yml` / Manual / `README.md` / `RELEASE.md` / `docs/` parity | **PASS** | Confirms zero unprecached runtime JS modules |

---

## 2. CI / GitHub Actions Matrix (`v7.0.0`)

| Workflow | Trigger | Expected Checks | Verification State |
| :--- | :--- | :--- | :--- |
| `.github/workflows/test.yml` | Push to `main` | Full `node --test` + `node tools/verify-cli.mjs` on Node 24 | Verified post-push on GitHub Actions |
| `.github/workflows/pages.yml` | Push to `main` | Stages clean `www/` and deploys offline HTTPS PWA | Verified post-push on GitHub Actions |
| `.github/workflows/build-apk.yml` | Tag `v7.0.0` | `node --test`, `verify-cli.mjs`, `prepare-web.mjs`, Capacitor 6 `cap sync android`, Debug APK build, asset zip check, signed Release APK build (`apksigner verify` + `sha256sum`) | Verified via CI artifact download & checksum check |

---

## 3. Physical Android Device Smoke Checklist (**UNVERIFIED — On-Device Interactive Confirmation Needed**)

Install `RelativMap-v7.0.0-release.apk` over existing `v6.6.0` on Realme 12x (8 GB RAM, Android WebView) in Airplane Mode to verify:
1. In-place upgrade succeeds cleanly without signature conflict (`versionCode 60600 -> 70000`) and preserves existing IndexedDB runs/bookmarks/gazetteer.
2. Cold app startup reaches interactive Atlas globe quickly with Verify benchmark execution deferred seamlessly until idle (`350 ms`) or tab selection.
3. Airplane Mode offline boot renders all 8 workspaces cleanly with green offline dot (`sw.js` `relativmap-v7.0.0-release`).
4. TIMEFLOW WebGL 3D renders sunlit Earth/Saturn rings smoothly in portrait & landscape, Inspector displays `NASA MAP` / `PROCEDURAL SHADED` badge, and paused Free-Flight drag/joystick feels fluid.
5. TIMEFLOW → `Light-Time & Packs`: pasting a fresh 2-line NORAD TLE or CCSDS OMM JSON from clipboard imports cleanly offline and tracks `FRESH` LEO altitude.
6. Verify → `Equations & Laws`: Plotter hides cleanly above forms on phone portrait; testing `h * nu = k_B * T` or `h_planck / (m_e * c)` passes; testing `7-Workspace Live Scientific Auditor` shows all 7 menus including TIMEFLOW.
7. Atlas → `Geodesy`: Displays `EGM96 Geoid N (deg≤4)` alongside Somigliana `g(φ,h)` and geodesic canvas `L5` markers.
8. Verify → `System & Data`: Exporting and restoring Workspace JSON backup succeeds cleanly; enlarged `40–42 px` pills, sub-tabs, and `WHY` accordions respond reliably to thumb taps.
