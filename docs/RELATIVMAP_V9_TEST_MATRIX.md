# RelativMap v9.0.0 — Verification & Test Matrix

- **Version:** `v9.0.1` (`versionCode 90001`, bugfix patch over `v9.0.0` `90000`)
- **Service Worker Cache:** `relativmap-v9.0.1-release`
- **Verification Discipline:** Results are strictly separated into **(1) Automated Node.js & Mock-DOM Verification**, **(2) Static/CI Android Packaging & Signing Verification**, and **(3) Physical Android Hardware WebView Verification (`UNVERIFIED` offline until installed on Realme 12x)**.

---

## 1. Automated Verification Matrix

| Suite / Command | Scope Covered | Status | Notes |
| :--- | :--- | :--- | :--- |
| `node --test tests/*.test.mjs` | Full regression suite across Stages 1–96 plus v9.0 Stages 1–7 (`stage97`–`stage103`) | **PASS (`361/361` across `116` files)** | Zero external dependencies, zero skipped tests |
| `node tools/verify-cli.mjs` | All `85/85` published & analytical benchmarks, `26` Jamshedpur corridors, Float64 cancellation audit | **PASS (`85/85`)** | Audited cleanly on Node.js `v26.13.1` |
| `node tools/prepare-web.mjs` | Offline PWA & Capacitor `www/` web bundle staging | **PASS (`150` files, `4825.0 KB` raw)** | Excludes `tests/`, `docs/`, `.git`, keystores, and `core/data-node.js` |
| `tests/stage97-visual-engine.test.mjs` | Universal Visual Engine (`pickUnitSphereRay`, `createOrbitCameraController`, `createUnifiedPointerController` pinch/tap arbitration, `createVisualSceneHost` WebGL2/1 + context recovery + Canvas 2D fallback, `createVisualTierManager`) | **PASS (`3/3`)** | Verifies WebGL & fallback resource cleanup |
| `tests/stage98-atlas-3d-earth.test.mjs` | Atlas 3.0 Spherical WebGL Earth (`render/atlas-webgl.js`), exact `pickUnitSphereRay` alignment, pinch zoom, context recovery, tier cycling (`earth3d` ↔ `equalEarth` ↔ WGS84 geodesy) | **PASS (`2/2`)** | Keeps `atmosphere` `defaultActive: false` compatibility |
| `tests/stage99-gravity-velocity-v9.test.mjs` | Velocity 3.0 (`terrell-canvas.js` 3D cube orbit/pinch/facet preservation & `β ≤ 0.985` clamp) & Gravity 3.0 (`spacetime-canvas.js` revolved 3D Flamm well, `3D Well (L5)` ↔ `2D Radial Slice`) | **PASS (`2/2`)** | Preserves `Stage 58` & `Stage 61` behavior |
| `tests/stage100-obs-cosmos-transit-v9.test.mjs` | Observatory 3.0 (transparent 3D ICRS Celestial Sphere + constellations + parallax depth preserving all `≥15` star targets), Cosmos 3.0 (3D Comoving Lattice isolated from 2D `D(z)`/Horizons), Transit 3.0 (decoupled 3D Flight Corridor + direct track scrub) | **PASS (`3/3`)** | Zero regression on Stage 93/65/69/73 suites |
| `tests/stage101-timeflow-verify-v9.test.mjs` | Verify 3.0 (on-canvas Float64 probe readout + clickable `bench-error` residual bar inspection) & TIMEFLOW 3.0 (calibrated quadrant reticle + `(q / Q)` apsis markers + `tf-apsis-markers` layer + `VisualTierManager`) | **PASS (`2/2`)** | Strictly preserves Float64 precision & 2D analytical plots |
| `tests/stage102-direct-manip-storytelling-v9.test.mjs` | Unobstructed adaptive viewports (zero `.rm-story-overlay` & zero `Annot` toggle across all 8 views, safe no-op `setStory`/`clearStory` API compat, `Insight` drawer preservation) & User Manual `v9.0.1` keyword parity | **PASS (`2/2`)** | Verified across all 8 adaptive workspaces |
| `tests/stage103-v9-release.test.mjs` | Release parity (`9.0.1`, `90001`, `relativmap-v9.0.1-release`), `sw.js` complete precache, CI APK workflow asset checks, offline purity, 8-view lifecycle + `.canvas-overlay-bl` + null-`opts` `focusOn` + 3D Orbit `.pan-y-stage` regressions | **PASS (`4/4`)** | Final release gate before merge/tag |

---

## 2. CI / GitHub Actions Workflow Matrix

| Workflow | Trigger | Verified Pipeline Steps | Status |
| :--- | :--- | :--- | :--- |
| `.github/workflows/test.yml` | Push / PR to `main` | `node --test` + `node tools/verify-cli.mjs` on Node 22 | Verified via CI run after push |
| `.github/workflows/pages.yml` | Push to `main` | `node --test` + `tools/prepare-web.mjs www` + GitHub Pages deploy (`150` files) | Verified via CI run after push |
| `.github/workflows/build-apk.yml` | Tag `v9.0.1` / `workflow_dispatch` | `node --test`, `verify-cli.mjs`, `prepare-web.mjs www`, Capacitor 6 Android sync, `configure-android-release.mjs` (`9.0.1` / `90001`), Debug & Signed Release APK checks (verifying `render/visual-engine.js`, `render/atlas-webgl.js`), `apksigner verify --print-certs`, `sha256sum` | Verified once CI artifact downloads & signature check complete |

---

## 3. Physical Android Hardware Test Checklist (**UNVERIFIED — Realme 12x**)

Headless Termux host verification lacks physical Android Chromium WebView GPU compositing, display touch controllers, and thermal throttlers; **live FPS, touch feel, and WebGL shader performance on Realme 12x remain UNVERIFIED until tested interactively on device**:

1. **In-Place Upgrade & Airplane Mode Launch:** Install signed `RelativMap-v9.0.1-release.apk` (`versionCode 90001`) over `v8.0.0` (`80000`) or `v9.0.0` (`90000`), confirm cold start opens directly onto Atlas 3.0 Spherical WebGL Earth (`earth.webp`) with offline yellow/teal status dot.
2. **Atlas 3.0 True 3D Earth Gestures:** Drag 1-finger to orbit globe, pinch 2-fingers to zoom cleanly without triggering accidental destination taps, tap Earth & elevated ISS/GPS/GEO satellites to test ray picking, verify `.canvas-overlay-bl` coordinate readout appears clearly at bottom-left, toggle **Clouds / Night Lights / 11° Magnetic Dipole / Atmosphere**, and cycle **Equal Earth / Mercator** without focus crashes.
3. **Scroll-Safe Unobstructed Viewport:** Scroll controls below sticky dock across portrait & landscape without rubber-banding lock; verify no floating `.rm-story-overlay` popup blocks any canvas; drag vertically on active 3D Orbit views (Terrell 3D, Flamm 3D Well, ICRS Sky Sphere, Cosmos Expansion, Transit 3D Corridor) to confirm 360° pitch works without hijacking page scroll.
4. **Velocity 3.0 & Gravity 3.0:** Rotate & pinch-zoom 3D Terrell–Penrose cube and 3D Flamm curvature well (`3D Well (L5)` ↔ `2D Radial Slice`); verify clear static/embedding disclosures remain readable.
5. **Observatory 3.0, Cosmos 3.0 & Transit 3.0:** Orbit 3D ICRS Celestial Sphere and toggle `3D Parallax (pc)`; orbit 3D Comoving Lattice and verify 2D `D(z)` chart scrub still releases vertical page scroll cleanly; toggle Transit `3D Flight Corridor` & scrub Dual-Frame Track by touching the canvas.
6. **TIMEFLOW 3.0 & Verify 3.0:** Verify focus reticles + perihelion/aphelion `(q / Q)` markers on eccentric Mercury/Halley orbits + unified graphics tier persistence; tap residual rows on Verify's `Benchmark Residuals` 2D chart and export full JSON backup.
