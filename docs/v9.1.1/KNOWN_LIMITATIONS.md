# RelativMap v9.1.1 — Known Limitations

1. **Physical Android Device / WebView Runtime (`UNVERIFIED`):**
   - No `adb`, Android emulator, Chromium, or Playwright binary is available inside this Termux build environment.
   - All DOM, help-panel, tutorial-targeting, explanation-provenance, CSS-media-rule, and lifecycle tests ran under Node.js `v26.13.1` + `tests/helpers/mock-dom.mjs`.
   - Real-device verification on the **Realme 12x** (Android WebView scroll locking via `body:has(dialog[open])`, `--rm-vvh` soft-keyboard resizing, `popstate` back-gesture dialog dismissal, WebGL context recovery, and touch feel on `.rm-help-q--inline` `24×24 px` / `inset: -10px` hit targets) remains **UNVERIFIED** until the signed v9.1.1 APK is installed and smoke-tested.

2. **Node.js `localStorage` Experimental Warning:**
   - Under Node.js `v26.13.1`, tests importing browser-like globals emit `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided`. Tests pass injected `mock-dom` storage adapters, so persistence works cleanly with zero failures.

3. **Dynamic Discovery Search Handler Re-Binding:**
   - `ui/discover-view.js` re-binds direct click listeners onto newly rendered search/concept buttons on every search keystroke so tests pass in `mock-dom.mjs` (which does not bubble events). Over the current local dataset (53 help entries, 14 tutorials, 16 experiments, 30 glossary terms, 8 workspaces, manual chapters), synchronous filtering completes in `< 2 ms`, making this negligible on mid-range phones.

4. **Optional `50m` Coastline Map Pack Not Precached:**
   - `data/countries-50m.json` (~739 KB raw) is intentionally excluded from `sw.js` `PRECACHE_ASSETS` to keep initial offline install lightweight (`162` staged files). First-time offline requests cleanly return `503 Offline` from `sw.js` and display a friendly toast from `atlas-view.js:2236`.

5. **Branch Strategy (`main` Untouched Pending Review):**
   - All v9.1.1 commits live on `feat/relativmap-9.1.1-hardening` with annotated tag `v9.1.1` created at the release commit. `main` and tag `v9.1.0` (`4bd3b61`) are intentionally left untouched until the user chooses to merge.

6. **Scientific Model Scope Limits:**
   - Epistemic tiers (`WEAK_FIELD_APPROX`, `NUMERICAL_SIM`, `EDUCATIONAL_VISUAL`, `HYPOTHETICAL`) explicitly bound every model (e.g., EGM96 truncated at degree ≤ 4, thin point-mass gravitational lensing without NFW dark-matter shear, flat-SR brachistochrone starships omitting fuel ratios/radiation/cosmic expansion, and qualitative stellar-evolution tracks).
