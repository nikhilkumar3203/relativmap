# RelativMap v9.1.1 — Stage 5 Report: Cross-Workspace Integration & Mobile Hardening

- **Branch:** `feat/relativmap-9.1.1-hardening`
- **Base commit (Stage 4):** `0eb88b2` (`stage 4: refine learning experience`)
- **Protected release tag:** `v9.1.0` @ `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b` (untouched; version numbers remain `9.1.0` / `90100` until Stage 6)
- **Commit message:** `stage 5: harden workspace integration and mobile UX`
- **Environment:** Termux Android (ARM64), Node.js `v26.13.1`
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no `adb`/Chromium/Playwright available in this environment)

---

## 1. Integration Issues Discovered & Root Causes

| Issue | Root Cause | Fix Applied |
| --- | --- | --- |
| **Real-browser crash on Adaptive Sheet Bar `Explain Result` button** | `ui/workspace-learning-wiring.js:457` called `panelEl.dispatchEvent({ type: 'rm-explain-trigger', ... })` with a plain object, which throws `TypeError` in real Android WebView / Chrome `EventTarget.dispatchEvent()`. | Added direct `onExplainKey` parameter wired from `ui/app.js`, plus real `new CustomEvent('rm-explain-trigger', { detail: ... })` fallback when `onExplainKey` is omitted. |
| **Duplicate root click listeners on repeated initialization** | `helpUI.attachWorkspaceRoot()` attached a fresh `'click'` listener unconditionally on every call. | Guarded attachment with `WeakSet` (`attachedRoots`) and tracked root cleanups in `dispose()`. |
| **No teardown API on shared learning UI modules** | `mountHelpUI()`, `mountTutorialEngine()`, and `mountDiscoverAndWelcome()` lacked `dispose()` handlers for static listeners. | Added tracked `cleanups` and exported `dispose()` on all three modules. |
| **Stale cross-workspace `#rm-help-sheet` & lost/floating walkthrough state** | `helpUI.onWorkspaceActivated()` cleared highlights when leaving a walkthrough's workspace, but left a foreign open `#rm-help-sheet` hovering, left `#rm-walkthrough-bar` visible over unrelated workspaces, and did not restore the highlight upon returning. | Updated `onWorkspaceActivated()` to close `#rm-help-sheet` when switching to a different workspace, hide `#rm-walkthrough-bar` & clear highlights while away, and re-render + re-highlight the exact step target when returning. |
| **Missing back-navigation stack & dialog-first `popstate` handling** | `ui/app.js` had no workspace navigation stack or `popstate` listener for Android Back behavior. | Added `workspaceHistory` (capped at 24), `closeTopOpenDialog()`, `navigateBack()`, and `popstate` handling in `ui/app.js`. |
| **Mobile WebView scroll chaining, narrow search crowding & keyboard clipping** | `.rm-learning-dialog` lacked `overscroll-behavior: contain` and `--rm-vvh` keyboard sizing; `.rm-disc-controls .manual-search-row` did not wrap on 360px screens; `.rm-disc-grid`/`.rm-ws-grid` lacked 1-col mobile rule; `.rm-walkthrough-bar` had no `max-height`; `body:has(dialog[open])` scroll lock was absent. | Hardened `css/layout.css` and wired `visualViewport` `--rm-vvh` tracking on `resize` / `orientationchange` in `ui/app.js`. |
| **SW offline query-string cache misses & unhandled offline rejection** | `sw.js` only checked exact `caches.match(request)` and let uncached offline fetches (e.g., optional on-demand `countries-50m.json`) reject unhandled inside SW. | Added `ignoreSearch: true` fallback and `503 Offline` catch response in `sw.js` (keeping `CACHE_VERSION` at `relativmap-v9.1.0-release` until Stage 6). |

---

## 2. Files Changed

| File | Changes |
| --- | --- |
| `ui/workspace-learning-wiring.js` | Direct `onExplainKey` option + real `CustomEvent` fallback for `rm-explain-trigger`. |
| `ui/help-ui.js` | `WeakSet` idempotent `attachWorkspaceRoot()`, cross-workspace help closure, walkthrough pause/resume & target recovery in `onWorkspaceActivated()`, `getActiveWalkthroughWorkspace()`, and `dispose()`. |
| `ui/tutorial-engine.js` | Tracked static listeners with `dispose()`. |
| `ui/discover-view.js` | Tracked static listeners with `dispose()`. |
| `ui/app.js` | Wired `onExplainKey: triggerExplain`, `workspaceHistory` + `closeTopOpenDialog()` + `navigateBack()` + `popstate`, and `visualViewport` / `resize` / `orientationchange` `--rm-vvh` sync. |
| `css/layout.css` | Background scroll lock (`body:has(dialog[open])`), `overscroll-behavior: contain`, `overflow-wrap: anywhere`, `--rm-vvh` dialog sizing, wrapping Discovery search row, `@media (max-width: 480px)` 1-col grids, `@media (max-height: 540px)` short-screen/keyboard rules, and `max-height: 36dvh` on `.rm-walkthrough-bar`. |
| `sw.js` | `ignoreSearch: true` cache fallback + `503 Offline` fetch catch (`CACHE_VERSION` held at `9.1.0`). |
| `tests/stage109-v911-integration-mobile.test.mjs` | New 2-test integration, lifecycle, CSS, SW, and offline purity suite (`Stage 5A`, `Stage 5B`). |

---

## 3. Cross-Workspace, Offline & Performance Findings

- **All 8 workspaces (`atlas`, `velocity`, `gravity`, `transit`, `cosmos`, `observatory`, `timeflow`, `verify`):** Verified end-to-end with repeated `wireAllWorkspaceContextualTriggers()` idempotency (zero duplicate `.rm-help-q` / `.rm-explain-btn` triggers), cross-workspace help closure, walkthrough pause/resume (`atlas-einstein-off` restored cleanly after navigating away to Transit and back), live `explainRev` refresh & stale-revision rejection (`expectedRevision + 5` → `GENERAL_CONCEPT`), learning-depth persistence across reload, and offline Discovery → workspace navigation (`tdb` → TIMEFLOW).
- **Offline verification:** `precached: 160`, `disk: 159` — only `core/data-node.js` (Node-only CLI/test loader) and `data/countries-50m.json` (optional on-demand high-res map, gracefully handled by `atlas-view.js:2236` + SW `503` catch) sit outside `sw.js` precache. Zero external runtime URLs across app code (`pwa-assets` 5/5 passed). All 53 help entries, 14 tutorials, and 30 glossary terms operate purely offline.
- **Performance & listener hygiene:** Prevented duplicate root `'click'` listeners via `WeakSet`, added `dispose()` cleanup to all 3 learning UI controllers, and verified zero plain-object `dispatchEvent({ ... })` calls remain anywhere in `ui/`, `render/`, `core/`, or `workers/`. Dynamic search handlers in `ui/discover-view.js` were intentionally left bound per render for synchronous `mock-dom.mjs` compatibility (search executes in `< 2 ms`).

---

## 4. Verification Results

- Syntax checks (`node --check` on all 6 modified JS files + `tests/stage109-v911-integration-mobile.test.mjs`): **0 errors**
- `tests/stage109-v911-integration-mobile.test.mjs` + `tests/pwa-assets.test.mjs`: **7/7 passed** (`9,075.8 ms`; initial run caught `.rm-explain-btn` selector matching the drawer button vs `.rm-sheet-bar .rm-explain-btn` and `v.onHide?.()` vs `v.destroy?.()` in test teardown — both fixed cleanly)
- `node tools/verify-cli.mjs`: **85/85 scientific benchmarks PASSED**
- `node tools/prepare-web.mjs "$TMPDIR/www-v911-s5"`: **162 files staged (`5296.2 KB raw`)**
- Full suite `node --test tests/*.test.mjs`: **380/380 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo** (`151,361.3 ms`, **122** test files)

---

## 5. Verification Status Distinction & Remaining Limitations

- **Automated Node / MockDOM / static CSS & SW checks:** Verified (`380/380` pass, `85/85` benchmarks).
- **Android Emulator:** Not available / **NOT RUN**.
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no `adb`/Chromium/Playwright in this Termux environment). Real-device soft-keyboard height behavior, `body:has(dialog[open])` scroll locking, and Android Back gesture `popstate` integration should be smoke-tested on the Realme 12x after Stage 6 APK build.
- **Stage 6 (Release `9.1.1` / `90101` & Handover):** **NOT STARTED**.
