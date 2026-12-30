# RelativMap v9.2 — Stage 4 Report: Premium Reusable Object Information Windows

- **Stage:** 4 — Premium Reusable Object Information Windows
- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Base commit (Stage 3):** `32b42f3`
- **Protected Refs:** `main` and tag `v9.1.1` untouched at `42d32d6` (`package.json`, `index.html`, `MANUAL_VERSION`, `sw.js` `CACHE_VERSION` held at `9.1.1` until Stage 12)
- **Commit message:** `feat(v9.2): Stage 4 premium object info window, hero gallery, lightbox & cross-links`
- **Physical Device Verification (Realme 12x Android WebView):** **UNVERIFIED** (Node/MockDOM checks only in Termux)

---

## 1. Files Created
- `tests/stage113-v92-object-info-window.test.mjs` — 3-test suite (`Stage 4A`–`4C`) verifying hero gallery, surface/ring layer switcher, scale disclosure, retired/completed status pills, cross-link jumps, fullscreen lightbox open/close & parent-close cleanup, `createObjectInfoModal()` for Observatory deep-space entries, and zero external URLs.

## 2. Files Modified
- `ui/media-card.js` — added optional `fitMode` (`'cover'` | `'contain'`) and `zoomable` (`data-rm-media-zoom="1"`) parameters without altering default behavior or DOM hierarchy.
- `ui/timeflow-info-dialog.js` — upgraded the 7-section TIMEFLOW Object Info Centre into a premium Observatory-grade window and exported reusable `createObjectInfoModal()`:
  - **Hero Visual Gallery + Surface-Map Layer Switcher** on Overview tab backed by `engine.assetRegistry` (`Hero Image`, `Global Surface Map`, `Magellan Radar Map`, `Cloud Deck`, `Night Lights`, `Ring Optical Profile`), with compact inline `.guide-points`.
  - **Fullscreen Lightbox (`#tf-media-lightbox`)** opened by tapping the image or `Inspect Fullscreen` button: `object-fit: contain`, provenance badge, NASA ID/license/dimensions/KB readout, `>= 44 px` close button, backdrop dismissal, and automatic cleanup when parent dialog closes.
  - **Scientific Honesty Indicators:** explicit `"3D view not to scale"` chip, color-coded spacecraft Mission Status pills (amber `warn` for `Retired` / `Completed` missions such as Cassini & Artemis I; teal `exact` for `Active`), and honest `ILLUSTRATION` SVG fallback for un-imaged bodies (`ryugu`, `haumea`, `makemake`, `pallas`, `hygiea`, `apophis`) with zero broken `<img>` tags.
  - **Related Objects & Spacecraft Cross-Links** driven live by `engine.celestialIndex.getCrossLinks(bodyId)` (e.g., Saturn → Cassini, Sun → Parker Solar Probe + Observatory, Pluto → New Horizons).
  - **Explore Further Launchers** with compact `.guide-points` connecting directly to `Gravity Lab`, `Transit Journey`, `Compare A/B`, and `Observatory Star View` (when cross-linked).
  - **Reusable `createObjectInfoModal()`** exported for Observatory and other workspaces to inspect any entry in `core/celestial-index.js` (`andromeda-m31`, `milky-way`, `crab-nebula-pulsar`, `sirius-a`, etc.).
- `ui/timeflow-view.js` — passed `assetRegistry` and `celestialIndex` into `createTimeflowInfoDialog()` and handled `'observatory'` inside `onBridge`.
- `css/layout.css` — added matte Observatory styles for `.rm-media-img--contain`, `.tf-info-gallery`, `.tf-info-status-chip`, `.tf-info-explore-*`, and responsive `#tf-media-lightbox`.

## 3. Verification Results
- `node --check` on `ui/media-card.js`, `ui/timeflow-info-dialog.js`, `ui/timeflow-view.js`, `tests/stage113-v92-object-info-window.test.mjs`: **0 errors**
- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s4"`: **`212` files (`8200.2 KB raw; eager=4690.8 KB, lazy=3509.3 KB`)** (`+17.4 KB` eager delta vs Stage 3)
- Full suite `node --test tests/*.test.mjs`: **`395/395` passed, `0` failed, `0` cancelled, `0` skipped** (`157,007.7 ms`, zero regressions across all `126` test files including `stage46`, `stage104`–`stage109`, `stage110`–`stage113`, and `pwa-assets`)

## 4. Performance Implications, Limitations & Acceptance Status
- **Performance:** Zero new files in `sw.js` precache (reuses `ui/timeflow-info-dialog.js` and `ui/media-card.js`); eager payload grew only `+17.4 KB`. Images decode lazily (`loading="lazy" decoding="async"`), preventing frame drops when opening dialogs on mobile.
- **Known limitations:**
  - `createObjectInfoModal()` is implemented, exported, and verified on Observatory entries in tests, but Observatory's UI button wiring (`ui/observatory-view.js`) is deferred so Observatory's existing contextual help-control suite remains untouched in Stage 4.
  - Physical Realme 12x Android WebView `<dialog>` backdrop, pinch-zoom feel, and `object-fit: contain` rendering remain **UNVERIFIED**.
- **Acceptance criteria:** **PASS** — Stage 4 complete, committed separately, Stage 5 **not** started.
