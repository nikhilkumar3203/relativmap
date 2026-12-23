# RelativMap v7.0.0 — Performance & Scientific Integrity Release Report

- **Release Version:** `v7.0.0` (Android `versionCode: 70000`)
- **Baseline:** `v6.6.0` (`main` commit `d2d1948`, tag `v6.6.0`, Android `versionCode 60600`)
- **Development Branch:** `feat/rm7-performance-integrity` → merged to `main`
- **Target Device Class:** Android WebView phone-first (8 GB RAM Realme 12x class, 360dp+ portrait & landscape), zero external network requests, zero telemetry
- **Offline Bundle Size:** `145` staged runtime files (`4431.6 KB` raw via `tools/prepare-web.mjs`)

---

## 1. Executive Summary

RelativMap v7.0.0 (**Performance & Scientific Integrity**) refines all eight existing scientific workspaces (**Atlas, Velocity, Gravity, Transit, Cosmos, Observatory, TIMEFLOW, Verify**) without adding unnecessary top-level menus. Work proceeded across seven traceable engineering commits:

| Stage | Commit | Scope | Key Improvements |
| :--- | :--- | :--- | :--- |
| **Stage 1** | `c2eca86` | Performance | WebGL2/1 uniform & attribute location caching (0 lookups/frame); per-body scratch `Float32Array(9)` rotation matrices (`TextureManager`); Canvas 2D backdrop `RadialGradient` cache; 4-slot Ephemeris Epoch LRU cache; memoized TIMEFLOW HUD/Inspector DOM sections + coalesced `rAF` draws; deferred cold-boot Verify benchmark execution (`350 ms` idle / immediate on tab open). |
| **Stage 2** | `9f4f67a` | Scientific Integrity | Verify Safe AST expanded with `h`, `h_planck`, `hbar`, `k_B`, `sigma_sb`, `wien_b_mK`, `M_sun`, `L_sun`, `T_eff_sun`, `GM_jupiter`, `R_jupiter_eq`, `GM_moon`; non-breaking unparenthesized `A / B * C` precedence reminder; 7-Workspace Live Scientific Auditor adding TIMEFLOW SGP4/ephemeris currency; Gaia `distance_err_pc` 1σ distance-modulus uncertainty propagation in `astrophysics.js` + `Observatory`; offline Clipboard Paste TLE & CCSDS OMM JSON importer + `evalSpacecraftHelioState` OMM support. |
| **Stage 3** | `844ca79` | Visualization | Collapse Verify plotter card cleanly on mobile `Equations & Laws` and `System & Data` sub-tabs; raise Canvas 2D typography floor (`>=10.5–11 px`) + explicit `[L1]`/`[L4]`/`L5` corner badges across `verify-canvas.js`, `geodesy-canvas.js`, and `cosmos-canvas.js`; surface `NASA MAP` vs `PROCEDURAL SHADED` badge in TIMEFLOW Inspector. |
| **Stage 4** | `18ce72d` | Offline Scientific Data | Expand `data/constants.json` to `51` NIST CODATA 2022 / IAU / WGS84 constants (`electron_mass_kg`, `proton_mass_kg`, `fine_structure_alpha`, `avogadro_NA`); implement long-wavelength NASA/NIMA EGM96 spherical-harmonic degree 2–4 geoid undulation estimator (`geo.estimateGeoidUndulation`, `WEAK_FIELD_APPROX`, `135` audited provenance models); expand `data/benchmarks.json` (`81 → 85` checks). |
| **Stage 5** | `ae78f76` | Reliability & Storage | Harden `ui/storage-idb.js` `runTx()` to resolve only upon `tx.oncomplete` (not premature `req.onsuccess`), handle `tx.onabort` / `QuotaExceededError` / `onblocked` / `onversionchange`; add strict per-entry backup sanitization (`core/workspace-backup.js`) with skipped-entry telemetry in `ui/verify-view.js`; add automated `webglcontextlost`/`webglcontextrestored` & domain-guard tests. |
| **Stage 6** | `05cec63` | UX & Touch Ergonomics | Raise mobile portrait hit targets (`.pill-btn`, `.subtab-btn`, `.icon-btn` `>= 42 px`; `.btn-sm`, `.manual-trigger-btn`, `.tf-ff-btn`, `<summary>` drawers `>= 40 px`), add `:focus-visible` keyboard focus outlines, verify inline `.guide-points` coverage across all 8 views while preserving `Clean` recording mode. |
| **Stage 7** | Release | Integration & Docs | Version parity (`7.0.0`, `versionCode 70000`, `relativmap-v7.0.0-release`), `ui/manual-content.js` update, `tests/stage89-v7-release.test.mjs`, full suite + `verify-cli.mjs` + CI Android Release APK signing. |

---

## 2. Observed Node.js Performance Measurements (Termux / Linux Runtime)

*Measurements recorded in Node.js on development host; device GPU frame timings on physical Android hardware are explicitly **UNVERIFIED** (see Section 5).*

| Metric | v6.6.0 Baseline (`d2d1948`) | v7.0.0 (`feat/rm7-performance-integrity`) | Verification Method |
| :--- | :--- | :--- | :--- |
| Ephemeris 60x same-epoch calls (paused / UI re-renders) | `186.48 ms` (`3.11 ms/call`) | `36.31 ms` (`0.61 ms/call`, ~`5.1×` faster) | `core/physics/ephemeris.js` 4-slot LRU `epochSnapCache` (`node -e` microbenchmark) |
| Ephemeris 60x distinct-epoch calls (moving simulation) | `186.48 ms` | `165.02 ms` | Uncached orbital computation (`node -e` microbenchmark) |
| Cold-boot blocking Verify benchmark execution | Ran all `81` benchmarks synchronously inside `boot()` | `0` benchmarks run synchronously during `boot()` (`deferInitialAudit: true`) | Verified via `tests/stage83-perf-optimizations.test.mjs` (`benchCalls === 0` at mount; runs lazily at `350 ms` idle or immediately on `onShow()`) |
| WebGL2 per-frame `getUniformLocation` / `getAttribLocation` lookups | Lookups invoked each render pass | `0` uniform lookups, `0` attrib lookups after link time | Verified via instrumented mock GL2 in `tests/stage83-perf-optimizations.test.mjs` |
| Staged offline runtime web bundle (`tools/prepare-web.mjs`) | ~`4.4 MB` | `145` files, `4431.6 KB` raw (`4.7M` disk usage) | Verified live via `node tools/prepare-web.mjs` |

---

## 3. Scientific Integrity & Model Classification Discipline

All five epistemic tiers remain strictly enforced across `ScienceResult`:
- `EXACT_MODEL` (L1–L2) — analytical identities, SI dimensions, rapidity SR, Pogson uncertainty propagation, WGS84 Vincenty/Bowring geodesy
- `WEAK_FIELD_APPROX` (L2–L3) — SOMIGLIANA / $W_0$ geopotential clocks, linearized NASA/NIMA EGM96 degree ≤ 4 geoid undulation $N(\phi,\lambda)$ (~±15–45 m crustal residual vs EGM2008), Vallado SGP4 (`|Δt| ≤ 14 d` nominal LEO window)
- `NUMERICAL_SIM` (L4) — G7–K15 Gauss–Kronrod FLRW cosmology, Symplectic Yoshida-4 / RK4 orbits
- `EDUCATIONAL_VISUAL` (L5) — 48× WGS84 meridian cross-section, radial-log TIMEFLOW camera views, >90-day SGP4 circular schematic rings
- `HYPOTHETICAL` (L5) — constant-thrust brachistochrone drives, phantom dark energy scenarios, rogue N-body What-If packs

Unparenthesized compound denominator syntax (e.g. `G * M_sun / 2 * R_sun`) triggers an explicit explanatory `syntaxWarnings` banner inside Verify's Equation Lab without deviating from standard PEMDAS left-to-right associativity.

---

## 4. Storage, Reliability & Security Constraints Observed

- Zero external network URLs (`https?://`), zero `navigator.geolocation`, zero third-party runtime npm packages, and zero DOM/Node globals in `core/` (excluding `core/data-node.js`).
- `ui/storage-idb.js` enforces IndexedDB `tx.oncomplete` transaction settlement, `onversionchange` clean database closing, `onblocked` diagnostics, and friendly `QuotaExceededError` surfacing while retaining bare-Node memory fallback.
- `core/workspace-backup.js` validates and filters individual corrupt items per object store instead of failing an entire workspace restore when partial entries are damaged.

---

## 5. Verification Status & Explicit Physical Hardware Disclaimer

- **Node.js & Mock-DOM Automated Tests:** Executed in Node.js — **`325/325` tests across `102` files PASS (`0` failed, `0` skipped)** + **`85/85` Scientific Benchmarks PASS** (`node tools/verify-cli.mjs`) — see [RELATIVMAP_V7_TEST_MATRIX.md](./RELATIVMAP_V7_TEST_MATRIX.md).
- **Android APK Build:** Compiled & signed via GitHub Actions (`.github/workflows/build-apk.yml`) with ephemeral keystore cleanup and `apksigner` / asset zip verification.
- **Physical Android Hardware Runtime (Realme 12x, 8 GB RAM):** **UNVERIFIED** during this offline development/audit session. Actual Chromium Android WebView GPU shader performance, touch feel on 360dp portrait displays, IndexedDB disk quota behavior under Chrome/Capacitor WebView, and sideload in-place upgrade over `v6.6.0` require live on-device testing after installing the signed Release APK.
