# RelativMap v8.0.0 — Universal Interaction Architecture

- **Release:** `v8.0.0` (`versionCode 80000`, branch `feat/rm8-stage1-framework`)
- **UI Philosophy:** Hybrid (immersive 2D/3D visualizations + instrument-grade numerical controls & equations) · Sandbox-First (no forced linear missions, zero points/streaks) · Adaptive (scroll-safe sticky viewport + expandable controls)
- **Design Constraint:** Phone-first Android WebView (360dp+ portrait & landscape, zero external runtime dependencies, zero network/cloud APIs)

---

## 1. The Core Problem Solved in v8.0

Prior versions placed stacked controls underneath or beside tall canvases, forcing mobile users into a broken scroll loop (scroll down to change an altitude/mass/velocity slider → scroll up to inspect the globe/canvas → repeat). Simultaneously, visual controls across the eight workspaces duplicated layer toggles, presets, and scenario comparisons inconsistently.

RelativMap v8.0 resolves this across **all eight workspaces** via one shared two-layer framework without sacrificing scientific rigor or native Android scroll feel.

---

## 2. Two-Layer Reusable System

### Layer A — Pure DOM-Free Core Engine (`core/interaction-engine.js`, `core/sandbox-challenges.js`)

| Exported Module / Primitive | File | Responsibility & Invariants |
| :--- | :--- | :--- |
| `VIEWPORT_MODES` | [core/interaction-engine.js](../core/interaction-engine.js) | Defines `'compact'`, `'normal'`, `'fullscreen'`, and `'unpinned'` layout modes without coupling core physics to CSS. |
| `createLayerManager` | [core/interaction-engine.js](../core/interaction-engine.js) | Declarative layer registry enforcing `exclusiveGroup`, symmetric `conflictsWith`, cascading `requires`, per-layer clamped `[0, 1]` opacity (`setOpacity`), and structured L1–L5 `getLegend()` attribution (`tier`, `badge`, `dataSource`). |
| `createParameterScheduler` | [core/interaction-engine.js](../core/interaction-engine.js) | Decouples high-frequency `onVisualUpdate` frame redraws (`requestAnimationFrame`-coalesced when available) from debounced heavy physics recomputation (`onCompute`, coalescing rapid slider bursts into one trailing compute + clean `flush()`/`cancel()`/`destroy()`). |
| `createExperimentController` | [core/interaction-engine.js](../core/interaction-engine.js) | Framework-agnostic sandbox lifecycle (`start`, `pause`, `resume`, `reset`, `stepForward`, `stepBackward`, `replay`, speed scaling). |
| `createTimelineController` | [core/interaction-engine.js](../core/interaction-engine.js) | Bounded/looping simulation timeline clock (`play`, `pause`, `seek`, `stepForward`, `stepBackward`, `setSpeed`) explicitly distinguishing simulation time/epoch from real wall-clock playback time. |
| `compareExperimentScenarios` / `compareMultipleScenarios` | [core/interaction-engine.js](../core/interaction-engine.js) | Computes structured multi-scenario diffs across numeric parameters and physical metrics with units preserved. |
| `createExperimentStateManager` | [core/interaction-engine.js](../core/interaction-engine.js) | Manages immutable factory presets, user-named saved setups (`saveUserExperiment`), `slotA` / `slotB` comparison captures (`captureComparison`), capped `Recent Experiment History` (`listHistory()`, `recordHistory()`, `clearHistory()`), versioned JSON serialization (`EXPERIMENT_FORMAT_VERSION = 1`), and optional injected `storageAdapter` persistence. |
| `createSandboxChallengeEngine` & `createWorkspaceChallengeEngine` | [core/interaction-engine.js](../core/interaction-engine.js) & [core/sandbox-challenges.js](../core/sandbox-challenges.js) | Provides `SANDBOX_CHALLENGE_SPECS` (9 optional Predict-First live inquiries spanning all 8 workspaces) that load real presets, capture user hypotheses before evaluation, compute live results against `core/` physics engines, and surface equations + WHY explanations without points, XP, or locks. |
| `serializeWorkspaceBackup` / `parseWorkspaceBackup` | [core/workspace-backup.js](../core/workspace-backup.js) | Versioned `2.0.0` workspace JSON backup bundling Gazetteer, Verification History, Field Challenges, IndexedDB runs/datasets/packs/bookmarks, TIMEFLOW favourites, and sanitized per-workspace `adaptiveExperiments`. |

### Layer B — Scroll-Safe Adaptive Viewport Shell (`ui/adaptive-workspace.js`, `css/layout.css`)

`mountAdaptiveWorkspace(hostEl, options)` wraps each workspace's subtabs, primary canvas stage, and parameter controls inside a consistent, responsive shell:

1. **Non-Locking Native Scroll Rule:** `.workspace-area` retains `overflow-y: auto` at all times; `.workspace-panel.rm-has-adaptive` and `.rm-adaptive-shell` avoid `overflow: hidden`, preventing the classic iOS/Android `position: sticky` scroll-trap bug.
2. **Sticky Bounded Viewport Dock (`.rm-viewport-dock`):**
   - `compact` (`clamp(140px, 20dvh, 190px)`), `normal` (`clamp(170px, 26dvh, 230px)`), `fullscreen` (`clamp(290px, 56dvh, 560px)`), and `unpinned` (`position: static`) modes.
   - Short-screen landscape breakpoint (`@media (max-height: 540px)`) automatically unpins `.rm-viewport-dock` to `position: static` so tiny landscape WebViews keep scrolling cleanly.
   - Single-row horizontally scrollable `.rm-viewport-toolbar` containing >= 40 px touch targets (`Layers`, `Insight`, `Compare`, `Presets`, optional `Predict`, `Reset`, and mode switches).
3. **Contextual On-Demand Drawers (`.rm-drawer-host`):**
   - **Layers:** Live toggles, opacity sliders, mutual-exclusion notices, and explicit L1–L5 data/procedural legends.
   - **Insight:** Active subtab physics model, epistemic tier badge, formula, assumptions, uncertainty envelope, and physical `WHY` note.
   - **Compare A↔B:** One-tap Snapshot A / Snapshot B capture and side-by-side parameter/output diff table.
   - **Presets:** Built-in scenario presets, custom-named local sandbox saves (`relativmap.adaptive.v1.<workspace>`), and capped one-tap `Recent Experiment History` replay.
   - **Predict:** Optional workspace hypothesis inquiry drawer (`Load Setup in Sandbox`, `Test Live Prediction`, live equation & WHY readout).
4. **Collapsible Controls Sheet (`.rm-controls-sheet`):**
   - Houses existing subtab panels and rich controls below the sticky canvas, preserving inline `.guide-points` explanations and `Clean` mode hiding.

---

## 3. Typed Cross-Workspace Shared Experiment Bus

Cross-workspace state synchronization runs exclusively through validated patches in [core/bus.js](../core/bus.js) and per-workspace handoff validators:
- [core/atlas-handoff.js](../core/atlas-handoff.js) (`atlasIntent`)
- [core/gravity-handoff.js](../core/gravity-handoff.js) (`gravityIntent`)
- [core/velocity-handoff.js](../core/velocity-handoff.js) (`velocityIntent`)
- [core/observatory-handoff.js](../core/observatory-handoff.js) (`observatoryIntent`)
- [core/cosmos-handoff.js](../core/cosmos-handoff.js) (`cosmosIntent`)
- [core/transit-handoff.js](../core/transit-handoff.js) (`transitIntent`)
- [core/verify-handoff.js](../core/verify-handoff.js) (`verifyIntent`)

Strict contracts prevent silent unit drift or physically invalid transfers (for example, FLRW cosmological distances vs flat-SR transit bounds remain explicitly typed and regime-gated). Live cross-workspace numerical coherence is audited programmatically via `engine.verify.auditAllWorkspaces(engine)` across all 7 quantitative workspaces plus TIMEFLOW.

---

## 4. Eight-Workspace Integration Map

| Workspace | View Module | Sticky Viewport & Adapted Interactive Highlights |
| :--- | :--- | :--- |
| **Atlas 2.0** | [ui/atlas-view.js](../ui/atlas-view.js) | `EGM96 deg<=4` (`L3`) vs `Somigliana g(φ)` (`L1`) exclusive field layers, clickable ISS/GPS/GEO satellites, `11°` magnetic dipole & atmosphere `L5` schematic, UTC Solar timeline playback, linked Site A/B altitude sliders (`1d`/`1y`/`100y` clock drift), 4 presets, Predict inquiry (`atlas-everest-clock`). |
| **Velocity 2.0** | [ui/velocity-view.js](../ui/velocity-view.js) | Ruler `MEASUREMENT` vs Terrell–Penrose `OPTICAL` (`L5`) & Minkowski vs Andromeda exclusive visual layers, Light Clock / Doppler (`θ_emit=90°` vs `θ_obs=90°`) / Collision labs, Compare A↔B, 4 presets, Predict inquiry (`vel-terrell-vs-lorentz`). |
| **Gravity 2.0** | [ui/gravity-view.js](../ui/gravity-view.js) | All 7 subtabs wired onto sticky dock: Clock Ladder, Flamm `L5` vs Scale-Shadow exclusion, Kerr spin/ZAMO drag, `-GM/r²` & thin-lens vector fields, Muon survival lab, GW binary dual-scale separation, 4 presets, Predict inquiries (`grav-bending`, `grav-bh-tide`). |
| **Observatory 2.0** | [ui/observatory-view.js](../ui/observatory-view.js) | Toggleable HR Diagram ↔ interactive **ICRS J2000 Celestial Sphere** plotting Gaia DR3/HIP2 `(ra_deg, dec_deg)` + 23.4° ecliptic + great-circle Star A↔B separation (`render/observatory-canvas.js`), Exoplanet transit/RV plotter, Gaia 1σ distance-modulus error propagation, 4 presets, Predict inquiry (`obs-mdwarf-transit`). |
| **Cosmos 2.0** | [ui/cosmos-view.js](../ui/cosmos-view.js) | Expansion / `D(z)` with `D_A` turnaround peak pin (`z ≈ 1.59`) / Past Light-Cone Horizons / Cosmic Timeline / Model Compare with mutually exclusive Horizon/Timeline layers and mandatory `L5` procedural Cosmic Web disclaimer (`L5` never presented as SDSS/DESI survey data), 4 presets, Predict inquiry (`cosmos-da-turnaround`). |
| **Transit 2.0** | [ui/transit-view.js](../ui/transit-view.js) | Sticky Voyages / Twin Lab / Shapiro Ping plotters (auto-hides dock on `Saved Runs`), `Dual-Frame Track` vs `β & γ Profile`, `Earth t` vs `Ship τ` axis switching, flat-SR Andromeda boundary disclosure, 4 presets, Predict inquiry (`transit-twin-proxima`). |
| **TIMEFLOW 2.0** | [ui/timeflow-view.js](../ui/timeflow-view.js) | Hardware-accelerated WebGL2/1 + Canvas 2D 3D spacetime viewport (`render/timeflow-webgl.js`), Free-Flight 6-DOF joystick/keyboard, Continuous Interplanetary Navigation HUD, Moon System Explorer (40 bodies), `tfLayerManager` (Helio/SSB/Orbits/Trails/Beam/`OPTICAL` Retarded/Constellations), synced `Fullscreen` button, 4 astronomical presets, Predict inquiry (`tf-1pn-precession`). |
| **Verify 2.0** | [ui/verify-view.js](../ui/verify-view.js) | Audit Bars / Float64 Cancellation Precision / **`Benchmark Residuals` (`bench-error`)** plotter modes with tolerance bounds (auto-hides sticky dock on `Equations & Laws` and `System & Data` forms), 7-Workspace Live Consistency Auditor, Safe AST verifier (`51` CODATA constants), Full Workspace Backup sync (`adaptiveExperiments`), 4 presets, Predict inquiry (`ver-cancellation-trap`). |
