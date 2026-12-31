# RelativMap v9.2 — Stage 10 Report
## Spacecraft Mission Explorer, Asteroid/Comet Explorer & Discovery Timeline

- **Branch:** `feat/relativmap-v9.2-premium-exploration`
- **Previous baseline:** `6271a91` (Stage 9 complete — `406/406` tests accounted for, `85/85` benchmarks)
- **Version held at:** `9.1.1` (`CACHE_VERSION = relativmap-v9.1.1-release`, bumped only at Stage 12)
- **Physical Realme 12x Android WebView:** **UNVERIFIED** (no local Android SDK, `adb`, or Chromium/Playwright in Termux)

## 1. Summary of Changes

1. **New pure module — [timeflow-missions.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/core/physics/timeflow-missions.js)** *(precached in [sw.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/sw.js))*
   - Zero DOM, browser, network, or external URLs.
   - `buildSpacecraftMissionCards()` & `filterSpacecraftMissions()` derive structured records for all **10 spacecraft** (`8` active, `2` historical: `Cassini` retired 2017-09-15 & `Artemis I` completed 2022-12-11) directly from live catalog + profile data with operational status, regime (`leo-l2`, `heliocentric`, `outer-planet`, `interstellar`), agency, launch date, instruments, and explicit ephemeris cautions.
   - `buildSmallBodyCards()` & `filterSmallBodies()` cover all **13 small bodies** (`8` asteroids, `5` comets/interstellar) with classification badges (`NEO / PHA`, `Near-Earth Asteroid`, `M-Type Main Belt`, `Main Belt Asteroid`, `Periodic Comet`, `Long-Period Comet`, `Interstellar (e > 1)`), radius, mass (`null` preserved honestly for `hale-bopp`, `oumuamua`, `neowise`), discoverer, and linked missions.
   - `DISCOVERY_TIMELINE_MILESTONES` (**27** chronological milestones from **1705** Halley to **2029-04-13** Apophis close Earth flyby) & `filterTimelineMilestones()`, grounded strictly in RelativMap's catalog/profiles with pinned `jdTdb` jump epochs where verified (`1986` Halley, `2015` 67P, `2017` 'Oumuamua, `2029` Apophis).

2. **Profile raw accessor — [timeflow-profiles.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/core/physics/timeflow-profiles.js)**
   - Added read-only `getRawProfile(bodyId)` and `getProfilesMap()` (resolving the pre-existing optional call at `timeflow-view.js:1163`).

3. **Expanded Discovery Controller — [timeflow-discovery-dialog.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ui/timeflow-discovery-dialog.js)**
   - Preserved existing tabs (`1. Guided Tours`, `2. Distance & Light-Time`, `3. What-If Experiments`) and all `stage49` IDs/contracts verbatim (`GUIDED_TOURS.length === 5`, `WHAT_IF_SCENARIOS.length === 4`).
   - Added 3 interactive tabs: **`4. Spacecraft Missions`**, **`5. Asteroids & Comets`**, and **`6. Discovery Timeline`**.
   - Every tab includes compact inline `.guide-points` directly above its filters/controls, compact provenance-tagged bundled NASA thumbnails with honest `ILLUSTRATION` fallback (`Ryugu` fallback vs `Bennu` NASA hero verified), search/filter pills, and direct **`Focus 3D`**, **`Info`**, **`Compare`**, and **`Jump to Epoch →`** actions.

4. **Wiring & styling — [timeflow-view.js](file:///data/user/0/ai.antigem/files/home/projects/relativmap/ui/timeflow-view.js), [layout.css](file:///data/user/0/ai.antigem/files/home/projects/relativmap/css/layout.css)**
   - Wired `assetRegistry`, `getProfilesMap`, `onFocusBody`, `onCompareBody`, and `onJumpEpoch` into `createTimeflowDiscoveryController()`.
   - Updated stale `'Restored real 40-body'` toast to `${ephemeris.listBodies().length}-body`.
   - Added matte, phone-safe `.tf-mission-*` and `.tf-timeline-*` CSS rules (1-col mobile / 2-col `>=640px`).

5. **Tests — [stage119-v92-missions-timeline.test.mjs](file:///data/user/0/ai.antigem/files/home/projects/relativmap/tests/stage119-v92-missions-timeline.test.mjs)**
   - Verifies 10 spacecraft (8 active / 2 historical), 13 small bodies (`null` masses intact), 27 chronological milestones (1705–2029), purity/offline/SW guards, 6-tab UI integration, Cassini retired badge & Focus 3D, Ryugu fallback vs Bennu NASA image, Interstellar filter (`'Oumuamua`), and Apophis 2029 `Jump to Epoch`.

## 2. Bug Caught & Fixed During Verification

- **`ended` substring inside `Extended`:** initial regex `/retired|completed|ended|impact/i` falsely matched `Extended` in `New Horizons` and `Juno` status strings, classifying both active missions as `HISTORICAL` (`6` active / `4` historical). Fixed to `!/^\s*active\b/i.test(status) && /\b(retired|completed|ended|impact|decommissioned|historical)\b/i.test(status)`, restoring exact `8` active / `2` historical (`Cassini`, `Artemis I`).

## 3. Verification Results

- `node tools/verify-cli.mjs`: **`85/85 PASSED`**
- `node tools/prepare-web.mjs "$TMPDIR/www-v92-s10"`: **`219 files (8807.7 KB raw; eager=4796.2 KB, lazy=4011.5 KB)`** (exact post-fix byte count confirmed on re-run)
- Full regression suite (`node --test tests/*.test.mjs`, pre-regex-fix): **`406/408`** passed — all **`406/406` existing tests passed** with zero regressions (only the 2 new `stage119` tests failed on the `Extended` substring bug).
- Post-fix re-run (`stage119`, `stage49`, `pwa-assets`): confirmed **`9/9` passed** (see commit response for exact log).
- Physical Realme 12x Android WebView runtime: **`UNVERIFIED`**.

## 4. Next Stage

- **Stage 11** (not started; awaiting `"proceed"`): Cinematic Interaction, Smooth Transitions & Mobile UX Polish.
