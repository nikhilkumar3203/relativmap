# RelativMap v9.0.0 — Universal Visual Engine Architecture

- **Module:** [render/visual-engine.js](../render/visual-engine.js) (shared with [css/layout.css](../css/layout.css), [ui/adaptive-workspace.js](../ui/adaptive-workspace.js))
- **Target Runtime:** Zero-dependency browser WebGL 2 / WebGL 1 + Canvas 2D fallback (`offline-first`, Capacitor Android WebView & PWA)
- **Physical Device GPU FPS Telemetry (Realme 12x, 8 GB RAM):** **UNVERIFIED** (Node.js/Mock-DOM suites verified; physical WebView frame timings pending APK install)

---

## 1. Core Building Blocks (`render/visual-engine.js`)

| Symbol / API | Responsibility | Scientific / UX Design Invariant |
| :--- | :--- | :--- |
| `GRAPHICS_TIERS` & `TIER_PROFILES` | Canonical `performance` (2D Canvas), `balanced` (WebGL 1x–1.5x DPR), `high` (WebGL up to 2x DPR) | Shares quality semantics cleanly between Atlas 3D Earth and TIMEFLOW 3D Space |
| `createVisualTierManager` | Cross-workspace graphics tier persistence & subscriber notification | Synchronized with TIMEFLOW (`VisualTierManager`) & Atlas `#atlas-tier-btn` tier cycler |
| `createVisualSceneHost` | WebGL 2 / WebGL 1 context lifecycle, `webglcontextlost` / `webglcontextrestored` recovery, Canvas 2D fallback, GL buffer/program tracking & `rAF` draw coalescing | Prevents GPU leaks on workspace navigation & survives Android WebView context eviction |
| `compileProgram` | Shader compilation & link validation shared cleanly with [render/timeflow-webgl.js](../render/timeflow-webgl.js) | Single helper; throws explicit compile/link diagnostics instead of failing silently |
| `buildSphereMesh` | Parametric equirectangular UV sphere mesh (`UNPACK_FLIP_Y_WEBGL = false`, North `+Z`) | Shared UV convention across TIMEFLOW globes and Atlas 3D Earth (`2,109` verts @ `36x56`) |
| `computeOrbitBasis` & `projectPoint3D` | Right-handed Z-up spherical camera basis & perspective screen projection | Zero external matrix library dependencies |
| `pickUnitSphereRay` | Exact ray–unit-sphere intersection (`< 0.05°` lon/lat roundtrip agreement on Atlas Earth) | Maps screen taps accurately back to WGS84 `(lat, lon)` for site pins & satellites |
| `createOrbitCameraController` | Smooth damped orbit / zoom / pan / `focusOn` / `setPreset` / `reset` controller (`prefersReducedMotion` snap support) | Isolates visual camera navigation completely from relativistic motion physics |
| `createUnifiedPointerController` | Single-finger drag (`dragSlopPx = 4`), tap arbitration (`tapSlopPx = 10`), two-finger pinch/pan & wheel zoom | Cancels phantom taps cleanly whenever a second finger enters a pinch gesture |
| `fitCanvasText` / `drawFittedText` / `drawSplitHeader` | Canvas 2D typography truncation/scaling & split-header helpers (added in `v9.0.1`) | Eliminates multi-label collisions and edge clipping on compact `338x150` / `338x195` phone canvases |
| `createVisualAnnotationOverlay` | Legacy optional overlay helper (removed from `ui/adaptive-workspace.js` viewport chrome in `v9.0.1`) | Unmounted by default so floating annotation cards never block interactive canvases |

---

## 2. 3D vs. 2D Workspace Allocation Discipline

RelativMap v9 applies 3D rendering only where spatial structure genuinely illuminates the science, keeping analytical 2D plots strictly 2D:

| Workspace | True / Revolved / Projected 3D Mode | Strictly Preserved 2D Analytical Modes |
| :--- | :--- | :--- |
| **Atlas 3.0** | `earth3d` default WebGL globe (`render/atlas-webgl.js`) with `earth.webp`, UTC `earth-clouds.webp`, `earth-night.webp`, solar terminator, Rayleigh limb, `11°` magnetic dipole loops (`L5`), clickable elevated ISS/GPS/GEO satellites & WGS84 geodesic pulse | `Equal Earth`, `Mercator`, `Orthographic` 2D globe (`render/globe-canvas.js`), WGS84 Meridian Ellipsoid Slice (`render/geodesy-canvas.js`) |
| **Velocity 3.0** | Orbitable & pinch-zoomable **3D Terrell–Penrose Cube** (`render/terrell-canvas.js`) with depth-sorted Doppler facets (`β ≤ 0.985` clamp disclosure) | `Ruler-Frame (MEASUREMENT)`, `Light Clock`, `Doppler Polar/EM Spectrum`, `Minkowski Spacetime / Andromeda`, `1+1D Collisions` |
| **Gravity 3.0** | Orbitable **3D Flamm's Paraboloid Well** (`3D Well (L5)` in `render/spacetime-canvas.js`, horizon/photon/shadow/ISCO rings, `-GM/r²` vectors, explicit `t=const` non-funnel disclosure) | `2D Radial Flamm Slice`, `Scale-Shadow`, `Clock Towers`, `Hafele–Keating`, `Muon Survival`, `Lensing / Eclipse 1919`, `RK4 / NS / GW` |
| **Observatory 3.0** | Transparent **3D ICRS J2000 Celestial Sphere** (`render/observatory-canvas.js`) with constellation asterisms, great-circle `A↔B` arc & toggleable **3D Gaia/HIP2 Log Parallax** depth | `HR Diagram`, `Evolution Sim`, `Exoplanets & Light Curves`, `Galaxies / 1.22λ/D`, `Compact Extremes`, `Multi-Messenger`, `Data Packs` |
| **Cosmos 3.0** | Orbitable **3D Comoving Expansion Lattice** (`drawExpandingGrid` in `render/cosmos-canvas.js`, isolated from 2D `D(z)` / Horizons scroll & scrub) | `Distances D(z)`, `Horizons Light-Cone`, `Timeline Ω(a)`, `13-Galaxy Wedge`, `L5` Procedural Filament Schematic, `Compare` |
| **Transit 3.0** | Orbitable **3D Spacecraft Flight Corridor** (`drawCorridor3D` in `render/voyage-canvas.js`, contracted rings + aberration streaks, **`VISUAL CAMERA ≠ SPACECRAFT PROPULSION`**) | `Dual-Frame Track (D vs D/γ)` with direct canvas scrubbing, `β & γ Profile`, `Minkowski Twin Lab`, `Mars Shapiro / Moon Echo` |
| **TIMEFLOW 3.0** | Float64 camera-relative Hybrid WebGL 2/1 + 2D HUD (`render/timeflow-webgl.js` + `render/timeflow-canvas.js`) + calibrated quadrant focus reticles & Kepler `(q / Q)` apsis markers + `VisualTierManager` parity | All tabular telemetry, `Discovery / Tours / Distance / What-If` labs, `Info Centre`, `Compare Dialog` |
| **Verify 3.0** | None (intentionally zero fake 3D) | Strictly analytical 2D `Audit Bars`, `Float64 Precision` with on-canvas probe pill, and clickable `Benchmark Residuals` row inspector |
