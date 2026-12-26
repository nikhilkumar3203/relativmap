# RelativMap v9.1.0 — Interactive Control Coverage Audit

Generated directly from static DOM source scan paired with `auditControlCoverage()` inside [`core/learning/help-registry.js`](../core/learning/help-registry.js).

## 1. Registry Validation Summary

- **Help Entries (`HELP_ENTRIES`):** `53` across all `8` workspaces (`atlas`, `velocity`, `gravity`, `transit`, `cosmos`, `observatory`, `timeflow`, `verify`)
- **Visual 2D Tutorials (`TUTORIAL_SPECS`):** `14`
- **Guided Discovery Experiments (`DISCOVERY_EXPERIMENTS`):** `16` (`Beginner`, `Intermediate`, `Advanced` across `10` categories)
- **Validation Result (`validateHelpRegistry`):** `valid: true`, `errors: []`

---

## 2. Per-Workspace Interactive Control Audit

Scanned interactive element tags (`<button>`, `<input>`, `<select>`, `<textarea>`, `<canvas>`) across all 8 workspace views plus [`ui/exploration-controls.js`](../ui/exploration-controls.js) and [`ui/moon-system-explorer.js`](../ui/moon-system-explorer.js):

| Workspace | Covered Interactive Controls | Excluded Interactive Controls | Uncovered Meaningful | Stale IDs |
| :--- | :---: | :---: | :---: | :---: |
| **Atlas** (`ui/atlas-view.js`) | `67` | `1` (`atlas-banner-dismiss`) | `0` | `0` |
| **Velocity** (`ui/velocity-view.js`) | `62` | `1` (`vel-banner-dismiss`) | `0` | `0` |
| **Gravity** (`ui/gravity-view.js`) | `83` | `0` | `0` | `0` |
| **Transit** (`ui/transit-view.js`) | `42` | `1` (`tv-banner-dismiss`) | `0` | `0` |
| **Cosmos** (`ui/cosmos-view.js`) | `30` | `1` (`cos-banner-dismiss`) | `0` | `0` |
| **Observatory** (`ui/observatory-view.js`) | `58` | `7` (`obs-banner-dismiss`, 6× `obs-export-*`) | `0` | `0` |
| **TIMEFLOW** (`ui/timeflow-view.js` + modules) | `91` | `26` (modal closes, context/compare/tour buttons) | `0` | `0` |
| **Verify** (`ui/verify-view.js`) | `47` | `2` (`ver-banner-dismiss`, hidden `ver-edit-id`) | `0` | `0` |
| **Total Across All 8 Views** | **`480`** | **`7`** (out of `61` total shared/view exclusions) | **`0`** | **`0`** |

*(Note: Total unique `<button>/<input>/<select>/<textarea>/<canvas>` IDs matched inside workspace view sources = `487`, of which `480` map to contextual help entries and `7` exist in workspace sources under documented exclusions; the remaining exclusions in `COVERAGE_EXCLUSIONS` cover shared global shell controls in `index.html` and dynamic TIMEFLOW modal elements.)*

---

## 3. Mode-Aware Contextual Help Matrix

| Help Entry | Live Workspace States Resolved |
| :--- | :--- |
| `atlas.workspace.overview` | `meridianSlice` (48× WGS84 visual exaggeration) vs `earth2d` (2D Cartographic projection) vs default `3D WebGL Earth` |
| `velocity.workspace.overview` | `opticalTerrell` (`OPTICAL` camera photon-lag view) vs `measurementRuler` (`MEASUREMENT` coordinate contraction) |
| `gravity.spacetime.flamm` | `well3d` (`3D Well L5` revolved embedding) vs `scaleShadow` (`Kerr Scale-Shadow` & ZAMO) |
| `cosmos.expansion.lab` | `distances` (`D_C` / `D_A` / `D_L` curves) vs `horizons` (Particle vs Event vs Hubble Sphere) |
| `observatory.stars.hr` | `skySphere` (`3D ICRS Celestial Sphere`) vs `hrDiagram` (Tappable HR Diagram) |
| `timeflow.viewport.nav` | `freeFlight` (`6-DOF` joystick/WASD exploration) & `trueScale` (`1:1` physical reticle scale) + disabled moon-entry check |
| `verify.crossmenu.audit` | `precisionPlot` (Float64 cancellation curves) vs `benchPlot` (`Log₁₀` Benchmark Residuals) |
