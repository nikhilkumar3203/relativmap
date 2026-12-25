# RelativMap v9.0.0 ("Immersive Scientific Worlds") — Release Report

- **Current Release Version:** `v9.0.1` (`versionCode: 90001`, full-audit UX/canvas bugfix patch atop `v9.0.0` `90000`)
- **Baseline:** `v8.0.0` (`main` commit `d6ca5d9`, tag `v8.0.0`, Android `versionCode 80000`)
- **Development Branch:** `feat/rm9-immersive-worlds` → Stages 0–7 incremental implementation & QA
- **Architecture Pillars:** **Hybrid** (focused scientific 3D/2D canvas worlds + precision instrumentation) · **Sandbox-First** (direct touch/drag manipulation + optional live challenges) · **Adaptive** (reuses v8 sticky viewport + unified pointer/GL engine)
- **Offline Runtime Bundle:** `150` staged files (`4825.0 KB` raw via `tools/prepare-web.mjs`)
- **Physical Android Hardware Telemetry (Realme 12x, 8 GB RAM):** **UNVERIFIED** (Node.js/Mock-DOM & CI APK packaging validated; live WebView FPS, touch feel & GPU thermals pending device install)

---

## 1. Stage-by-Stage Execution Ledger

| Stage | Target / Scope | Deliverable Summary |
| :--- | :--- | :--- |
| **Stage 0** | Baseline & Visual Audit | Verified `v8.0.0` baseline (`d6ca5d9`), confirmed all 21 offline WebP textures (`745.5 KB`), mapped 3D targets vs strictly analytical 2D plots across all 8 workspaces, and created `feat/rm9-immersive-worlds`. |
| **Stage 1** (`3ea9bdd`) | Universal Visual Engine | Created [render/visual-engine.js](../render/visual-engine.js) (`GRAPHICS_TIERS`, `createVisualTierManager`, `createVisualSceneHost` WebGL2/1 + context recovery + Canvas 2D fallback, `buildSphereMesh`, `computeOrbitBasis`, `projectPoint3D`, `pickUnitSphereRay`, `createOrbitCameraController`, `createUnifiedPointerController`, `createVisualAnnotationOverlay`) and shared CSS styles ([css/layout.css](../css/layout.css)). Verified via `tests/stage97-visual-engine.test.mjs`. |
| **Stage 2** (`6957e59`) | **Atlas 3.0** (True 3D Earth) | Created [render/atlas-webgl.js](../render/atlas-webgl.js) & updated [ui/atlas-view.js](../ui/atlas-view.js), [render/globe-canvas.js](../render/globe-canvas.js), [render/texture-manager.js](../render/texture-manager.js): Spherical WebGL Earth default (`earth3d`) reusing offline `earth.webp`, UTC `earth-clouds.webp`, `earth-night.webp`, solar terminator + Rayleigh limb shader, `<0.05°` exact `pickUnitSphereRay`, `11°` 3D dipole loops (`L5`), clickable elevated 3D ISS/GPS/GEO satellites, `#atlas-tier-btn` tier switcher & seamless 2D projection/fallback delegation. Verified via `tests/stage98-atlas-3d-earth.test.mjs`. |
| **Stage 3** (`469c2c4`) | **Gravity 3.0 & Velocity 3.0** | Upgraded [render/terrell-canvas.js](../render/terrell-canvas.js) with 1-finger 3D orbit, pinch zoom, tap reset & translucent Doppler cube facets (keeping `β ≤ 0.985` clamp distinct from Ruler Contraction); added orbitable 3D Flamm's paraboloid curvature well (`3D Well (L5)` ↔ `2D Radial Slice`, Horizon/Photon/Shadow/ISCO rings, `-GM/r²` 3D vectors & explicit `t=const` non-funnel disclosure) in [render/spacetime-canvas.js](../render/spacetime-canvas.js) + [ui/gravity-view.js](../ui/gravity-view.js). Verified via `tests/stage99-gravity-velocity-v9.test.mjs`. |
| **Stage 4** (`829594a`) | **Observatory 3.0, Cosmos 3.0 & Transit 3.0** | Upgraded [render/observatory-canvas.js](../render/observatory-canvas.js) + [ui/observatory-view.js](../ui/observatory-view.js) to orbitable transparent **3D ICRS Celestial Sphere** with constellation asterisms, great-circle `A↔B` arc & optional **3D Parallax (pc)** while keeping all `≥15` star targets clickable; upgraded [render/cosmos-canvas.js](../render/cosmos-canvas.js) `drawExpandingGrid` into an isolated **3D Comoving Lattice** preserving `D(z)`/Horizons 2D charts & procedural `L5` badges; added orbitable **3D Flight Corridor** (`VISUAL CAMERA ≠ SPACECRAFT PROPULSION`) & direct Track/Profile scrubbing in [render/voyage-canvas.js](../render/voyage-canvas.js) + [ui/transit-view.js](../ui/transit-view.js). Verified via `tests/stage100-obs-cosmos-transit-v9.test.mjs`. |
| **Stage 5** (`f3148d3`) | **TIMEFLOW 3.0 & Verify 3.0** | Unified TIMEFLOW tier preferences cleanly through `createVisualTierManager` ([ui/timeflow-view.js](../ui/timeflow-view.js)) and added calibrated quadrant focus reticles + Kepler `(q / Q)` Perihelion/Apoapsis orbit markers ([render/timeflow-canvas.js](../render/timeflow-canvas.js)); kept Verify strictly analytical 2D while adding an interactive on-canvas Float64 probe readout pill and clickable `Benchmark Residuals` row inspector ([render/verify-canvas.js](../render/verify-canvas.js), [ui/verify-view.js](../ui/verify-view.js)). Verified via `tests/stage101-timeflow-verify-v9.test.mjs`. |
| **Stage 6** (`8c887ad`) | Direct Manipulation & Manual | Wired `createVisualAnnotationOverlay` + toolbar `Annot` toggle cleanly into [ui/adaptive-workspace.js](../ui/adaptive-workspace.js) (auto-mirroring live causal updates across all 8 views and hiding automatically in `Clean` mode), and updated [ui/manual-content.js](../ui/manual-content.js) across all 8 workspace chapters + Quick Start + Offline guides. Verified via `tests/stage102-direct-manip-storytelling-v9.test.mjs`. |
| **Stage 7** | `v9.0.0` QA, Docs & Release APK | Synchronized `9.0.0` (`versionCode 90000`, `relativmap-v9.0.0-release`), `.github/workflows/build-apk.yml` asset assertions, `docs/RELATIVMAP_V9_*.md` deliverables, full test suite (`361/361` across `116` files) & `verify-cli.mjs` (`85/85`), plus signed Capacitor Release APK build & verification. |
| **`v9.0.1`** | Full-Audit Viewport & Canvas Bugfix Patch | Removed floating `.rm-story-overlay` & `Annot` chrome blocking viewports (`ui/adaptive-workspace.js`, `css/layout.css`), fixed `globe2d.focusOn(lon, lat, null)` crash in 2D projections (`render/globe-canvas.js`, `render/atlas-webgl.js`), restored `.canvas-overlay-bl` coordinate readout CSS, added `fitCanvasText` / `drawFittedText` / `drawSplitHeader` eliminating canvas text clipping & overlap at `338x150` & `338x195` across all 20 2D renderers, added Atlas pin anti-overlap culling, bounded TIMEFLOW `(q/Q)` apsis/HUD markers, and removed `.pan-y-stage` vertical drag blocking on active 3D Orbit views. |

---

## 2. Measured Host Benchmarks (Node.js `v26.13.1`, Non-WebView)

*Measured cleanly on Termux Node.js host prior to Stage 7 tagging; Android WebView GPU shader FPS and thermal throttling on Realme 12x remain **UNVERIFIED**.*

| Benchmark / Probe | Measured Value | Notes |
| :--- | :--- | :--- |
| Cold Engine Startup (`createRelativEngine`) | `132.1 ms` | Loads `51` CODATA constants, `85` benchmarks, `36` formulas, `135+` provenance records & all JSON catalogs |
| `buildSphereMesh(36, 56)` (`2,109` vertices) | `5.75 ms` | Reusable Float32 sphere geometry shared by TIMEFLOW & Atlas 3D Earth |
| `createStarfieldCatalog()` (`2,636` stars) | `36.14 ms` | J2000 ICRS-to-Ecliptic spectral catalog & Milky Way band generation |
| `10,000×` Orbit Basis + Projection + `pickUnitSphereRay` | `42.43 ms` | `~0.0042 ms` per ray-pick / projection frame |
| Ephemeris 60× Same-Epoch vs Distinct-Epoch Queries | `68.12 ms` vs `280.91 ms` (**`4.12×`** faster) | Preserved `core/physics/ephemeris.js` 4-slot LRU cache |
| Scientific Reference Suite (`node tools/verify-cli.mjs`) | **`85/85` PASS** in `763.89 ms` | Zero failed or skipped benchmarks |
| Offline Staged Bundle (`tools/prepare-web.mjs`) | **`150` files (`4825.0 KB` raw)** | Complete zero-dependency bundle |

---

## 3. Scientific Integrity & Known Scope Limits

- **No Pseudoscience / No Fake 3D:** Visual camera speeds and playback compression never drive physical trajectories (`VISUAL CAMERA ≠ SPACECRAFT PROPULSION`, `VISUAL PLAYBACK ≠ PHYSICAL SPEED`). Elliptical `t=const` curvature slices (`3D Well (L5)`), procedural cosmic web filaments (`L5`), and dipole field schematics remain explicitly labeled and never presented as dynamical gravity wells or cosmological surveys. Verify remains strictly 2D analytical plots.
- **On-Device WebView Runtime (`Realme 12x`):** Interactive Chromium/Android WebView rendering FPS, GPU context recovery on real hardware, and finger pinch ergonomics are **UNVERIFIED** in this environment (`chromium`/`playwright`/`adb` absent on host) and covered by the checklist in [RELATIVMAP_V9_TEST_MATRIX.md](./RELATIVMAP_V9_TEST_MATRIX.md).
