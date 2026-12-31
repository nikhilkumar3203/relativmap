# RelativMap v9.2 — Stage 11 Report
## Cinematic Interaction, Smooth Transitions & Mobile UX Polish

- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Previous baseline:** `1fac0e3` (Stage 10 complete — `406/406` existing + `stage119` `9/9` post-fix, `85/85` benchmarks)
- **Version held at:** `9.1.1` (`CACHE_VERSION = relativmap-v9.1.1-release`, bumped only at Stage 12)
- **Physical Realme 12x Android WebView:** **UNVERIFIED** (no local Android SDK, `adb`, or Chromium/Playwright in Termux)

## 1. Summary of Changes

1. **Motion tokens — [tokens.css](file:///data/user/0/ai.antigem/files/home/projects/relativmap/css/tokens.css)**
   - Added GPU-composited timing/easing tokens (`--motion-scale: 1`, `--ease-out`, `--dur-fast: 140ms`, `--dur-med: 220ms`, `--dur-dialog: 240ms`), automatically zeroed via existing `@media (prefers-reduced-motion: reduce)`.

2. **GPU-composited transitions & mobile UX polish — [layout.css](file:///data/user/0/ai.antigem/files/home/projects/relativmap/css/layout.css)**
   - Added `@keyframes rm-fade-in` and `@keyframes rm-fade-rise` (`opacity` + `transform` only — zero layout thrash or extra `backdrop-filter` layers on scroll cards for Realme 12x 8 GB WebView headroom).
   - Wired smooth entry animations onto `dialog.manual-dialog[open]`, `dialog.manual-dialog::backdrop`, `.tf-media-lightbox[open]`, and `.tf-media-lightbox::backdrop`.
   - Added subtle transitions and `:active` press feedback on `.rm-media-img`, `.rm-media-stage[data-rm-media-zoom="1"]`, `.tf-mission-card`, and `.tf-timeline-item`.
   - Tightened mobile ergonomics: `>=44px` `.manual-header .btn` close targets, `40px` action buttons on mission/timeline cards, `36px` `.manual-nav-btn` pills with `scroll-snap-type: x proximity` and `scrollbar-width: thin`, `padding-bottom: calc(14px + env(safe-area-inset-bottom, 0px))` and `-webkit-overflow-scrolling: touch` on `.manual-body`, and `@media (max-width: 639px)` phone-safe dialog height (`min(94dvh, 880px)`).
   - Confirmed existing `focusCameraSmoothly()` already respects `prefersReducedMotion` for instant snaps vs `360 ms` eased glides.

3. **Stale `40-body` → `49-body` copy parity**
   - Updated [timeflow-view.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ui/timeflow-view.js), [help-catalog-cosmos-ver.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/core/learning/help-catalog-cosmos-ver.js), and [manual-content.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ui/manual-content.js) to reflect the expanded `49-body` Solar System catalog (keeping `MANUAL_VERSION` held at `9.1.1` until Stage 12).

4. **Tests — [stage120-v92-cinematic-mobile-ux.test.mjs](file:///data/user/0/ai.antigem/files/home/projects/relativmap/tests/stage120-v92-cinematic-mobile-ux.test.mjs)**
   - Verifies CSS motion tokens, reduced-motion overrides, GPU-composited keyframes, mobile tap targets, safe-area padding, overscroll containment, zero stale `40-body` strings, and monotonic smooth easing + instant jump snap on `createCamera3D()`.

## 2. Verification Results

- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s11"`: **`219 files (8809.6 KB raw; eager=4798.1 KB, lazy=4011.5 KB)`**
- Full regression suite (`node --test tests/*.test.mjs`): **`410/410` passed, `0` failed, `0` cancelled, `0` skipped** (`132,442.3 ms`)
- Note: initial `stage120` draft hit exact float equality `6.800000000000001 !== 6.8` (`Math.exp(Math.log(6.8))`) and `cam.isTransitioning` vs actual `cam.isAnimating()`; both fixed cleanly inside `stage120` before the passing `410/410` run.
- Physical Realme 12x Android WebView runtime: **`UNVERIFIED`**.

## 3. Next Stage

- **Stage 12** (not started; awaiting `"proceed"`): Full Regression, Performance, User Manual v9.2.0 Update, Version Bump (`9.2.0` / `versionCode = 90200`), Signed CI APK Build, GitHub Release Decision & `RelativMap-v9.2.0-Final-Handover.zip`.
