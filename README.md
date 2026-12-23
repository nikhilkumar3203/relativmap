# RelativMap

> **Precision Spacetime Cartography & Relativity Instrument**  
> **Current milestone:** **v7.0.0** (**Performance & Scientific Integrity**, `main` / `feat/rm7-performance-integrity`, Android `versionCode 70000`, `85/85` benchmarks, `51` constants, `135` provenance models — built on the **v6.6.0** 8-Menu Architecture [`v5.3.0` TIMEFLOW, `v6.0.0-alpha.1` Gravity, `v6.1.0-alpha.1` Velocity, `v6.2.0-alpha.1` Observatory, `v6.3.0-alpha.1` Cosmos, `v6.4.0-alpha.1` Transit, `v6.5.0-alpha.1` Atlas `60500`, and `v6.6.0` Verify `60600` (`81/81` checks)]: pre-cached WebGL attribute/uniform locations & reusable `Float32Array` matrices, cached Canvas 2D space backdrops, 4-slot Ephemeris Epoch LRU cache, memoized TIMEFLOW Inspector DOM + rAF coalescing, deferred cold-boot Verify benchmark execution, expanded Verify AST SI/CODATA constants [`h, hbar, k_B, sigma_sb, m_e, m_p, alpha`], 7-Workspace Live Scientific Auditor adding TIMEFLOW SGP4/ephemeris currency, Gaia `distance_err_pc` distance-modulus propagation, offline Clipboard TLE/OMM paste importer, NASA/NIMA EGM96 degree 2–4 geoid undulation estimator, durable `tx.oncomplete` IndexedDB `QuotaExceededError` & per-entry backup sanitization, crisp ≥10.5 px Canvas epistemic badges, and ≥40–42 px mobile Android touch targets) — Zero-dependency, offline-first PWA & Capacitor 6 persistently signed Release APK. See [RELEASE.md](./RELEASE.md), [TEXTURE_ATTRIBUTION.md](./TEXTURE_ATTRIBUTION.md), and `docs/RELATIVMAP_V7_RELEASE_REPORT.md` for details.

RelativMap anchors Special Relativity, General Relativity, **FLRW cosmology**, **astrophysics**, and Earth geodesy onto real coordinates, altitudes, redshifts, and published catalogs. Every quantitative output carries a formal **5-tier epistemic accuracy envelope** (`ScienceResult`) separating exact closed-form models, weak-field approximations, numerical integrators, illustrative visualizations, and hypothetical thought experiments.

## Eight Workspaces + Searchable Offline Manual
1. **Atlas** — Offline `110m`/`50m` Earth & Space explorer (`Orthographic`, `Equal Earth`, `Mercator`), WGS84 Vincenty ellipsoidal geodesy & azimuth vs Haversine delta, Somigliana normal gravity $g(\phi)$, Earth-to-space orbital shells (`ISS` / `GPS` / `GEO`) with ground-track overlay, 2–4 Location Comparison Matrix + JSON export, Tissot shield, tap-anywhere custom pins, light vs. fiber pulses with `10/20/30 ms` isochrone rings, and GPS drift inset.
2. **Velocity** — Rapidity-driven Special Relativity lab contrasting Ruler-Frame (`MEASUREMENT`), Terrell–Penrose pinhole camera (`OPTICAL`), Andromeda Paradox slicer, interactive **Minkowski Boost (`x, ct`)** diagram with invariant hyperbolas & synced light-cone event, **Relativistic Aberration & Headlight Beaming** (`δ³`/`δ⁴`), 1D velocity addition, optical Doppler spectrum, relativistic momentum (`sinh(eta)*m*c`) & energy, and invariant interval ($s^2$) lab.
3. **Gravity** — Seven interactive modules: Vertical Clock Ladder (`1 mm -> GEO`) + Sea-Level Geoid $W_0$ table, Flamm Slice / Black Hole Scale-Shadow / Kerr spin ($\chi \le 0.998$) & ZAMO frame dragging / radial tides / exact **Schwarzschild Proper Radial Distance ($\Delta\ell$)**, single-lap & Multi-Leg Hafele–Keating flight planner, atmospheric muons, draggable weak-field lensing, Eddington 1919 plate, and RK4 Schwarzschild orbits + Beloborodov neutron-star bending + **Gravitational-Wave Binary Quadrupole Lab** (`GW150914`, `GW170817`, `Hulse–Taylor`).
4. **Transit** — Cosmic Mission Board (`10` targets + `4` Ackeret exhaust drives) with Flip-and-Burn brachistochrone, **3-Phase Accel → Coast (`v_max`) → Brake** leg-by-leg timelines (auto triangle fallback), and Constant Cruise modes; animated Twin Lab Minkowski diagram; Mars Shapiro conjunction + real-time `2.56 s` Moon echo + DSN Radio Lag (`165 AU`); and IndexedDB snapshot manager.
5. **Cosmos** — FLRW Cosmic Evolution, Expansion & Horizons Lab comparing **Planck 2018** vs **SH0ES 2022** Hubble tension alongside analytical baselines (`EdS`, `Radiation`, `Milne`, `de Sitter`) and a **Custom FLRW Parameter Studio** (`H0`, `Ωm`, `ΩΛ`, `w0`, flatness & radiation toggles with turnaround guards), animated expanding Comoving Grid (`D_now > c·t_lookback`), Distance-vs-$z$ curves highlighting the $D_A$ turnaround peak near $z \approx 1.6$, Past Light-Cone Teardrop separating Particle Horizon ($D_{\text{ph}}$), Event Horizon ($D_{\text{eh}}$), and Hubble Sphere ($R_H$), interactive Cosmic Timeline Explorer, and direct **Cross-Workspace Bridges** to Velocity, Gravity (Hogg 1999 FLRW lensing), Transit, and Atlas.
6. **Observatory** — Real-catalog Stellar Observatory (`26` Gaia DR3 / Hipparcos / IAU benchmark stars), interactive **Hertzsprung–Russell Diagram** separating catalog measurements from dashed theoretical ZAMS/post-MS tracks, side-by-side multi-star physical ratios, **Stellar Evolution Simulator** (`0.04–50 M☉`), **Exoplanet Explorer** (`19` NASA Exoplanet Archive worlds including `TRAPPIST-1` & `Kepler-186` with search, method/size/period filters, system orbit canvas, Bond albedo $T_{\text{eq}}$, and strict non-habitability caveats), **Galaxies & Observation Simulator** (`13` galaxies/quasars from Milky Way and blueshifted `M31` to `GN-z11` / `JADES-GS-z14-0` with $D_A$ vs. $D_L$ separation, `1.22λ/D` aperture diffraction simulator, and direct **Cosmos FLRW Bridge**), **Extreme Cosmic Objects** (`11` Stellar/IMBH/SMBH, Pulsars, Magnetars & White Dwarfs linked directly to `gr.js`), **Multi-Messenger Astronomy** (`5` landmark 8-channel events including explicit non-detections + exact $E=h\nu=hc/\lambda$ photon messenger converter), and **Data Packs** (offline catalog provenance, IndexedDB `v2` JSON importer/exporter, copy-ready ADQL/TAP templates, and Transit/Gravity/Cosmos cross-links).
7. **Timeflow** — Physics-driven interactive 3D space & cosmic time machine (`render/camera3d.js` + `render/exploration-camera.js` + `render/exploration-navigation.js` + `render/starfield.js` + `render/texture-manager.js` + `render/timeflow-webgl.js` + `render/timeflow-canvas.js` + `core/physics/nbody.js` + `core/physics/timeflow-analysis.js` + `workers/timeflow-worker.js`, zero external deps; offline WebP maps + procedural GLSL fallback, **Free-Flight 6-DOF Camera + Mobile Virtual Joystick + Desktop WASD/Arrows**, **Continuous Dynamic Interplanetary Travel & Navigation HUD**, **Planetary Moon System Explorer** covering Earth/Mars/Jupiter/Saturn/Neptune, Quick Focus Bar + Smooth Camera Glides + Double-Tap Close-Up, Label Collision Culling, Isolate Orbit, Signed N-Body Predicted Arcs, and Collapsible Phone Drawers) spanning **3 simulation modes** (40-body analytical **Ephemeris** with 12 moons, live **Symplectic N-Body** + `+1PN Solar GR`, and **Hypothetical Sandbox** with rogue planet spawner), 400-pt `Float64Array` ring trails, 5 scale modes with dynamic honesty explainer, **10 Curated Events**, **Opposition/Conjunction Alignment Scanner**, **4:2:1 / 3:2 / 5:2 Orbital Resonance Explorer**, **`>5 Myr` Lyapunov Chaos Phase Rings**, **Causal Retarded Light-Time (`OPTICAL` vs `MEASUREMENT`)**, **Orbital Proper Time (`d\tau/dt_{\text{TCB}}`)**, **IndexedDB `v3` Bookmarks & Custom Ephemeris Packs**, and elliptical Mars Shapiro bridge into **Transit**.
8. **Verify** — 5-subtab Scientific Validation Instrument (`Cross-Menu Audit`, `Equations & Laws`, `Numerical & Models`, `Benchmarks`, `System & Data`): simultaneous **7-Workspace Live Consistency Audit** across Gravity, Velocity, Observatory, Cosmos, Transit, Atlas & TIMEFLOW with `VERIFIED / APPROXIMATE / WARNING / FAILED / UNVERIFIED` taxonomy & WHY drawers; zero-`eval` **Safe AST Equation & 5-Axis `[L, M, T, A, K]` SI Dimensional Verifier** (`c, G, h, hbar, k_B, sigma_sb, m_e, m_p, alpha`, precedence reminder notes), **SI & Astronomy Unit Converter**, and **7 Independent Physical Law Checks**; **IEEE-754 Float64 Cancellation Plotter** (`1−√(1−x)`, `cosh(x)−1`, `acosh(1+x)`), `core/provenance.js` L1–L5 Model Audit (explicitly marking physical Android hardware WebView `UNVERIFIED` offline), interactive Canvas 2D precision/status chart (`render/verify-canvas.js`), 4-mode `1080×1920` PNG export (`ui/verify-export.js`), Offline Persistent **Verification History Log** (up to 40 checks), live runner for **`85`** benchmarks with origin tags & bias diagnostics, `8` Predict-First Field Challenges, editable `30+` place/observatory gazetteer, `36` searchable formulas, `51` frozen CODATA 2022 / IAU / WGS84 constants, Level 1–5 legends, resilient Full Workspace JSON Backup/Restore with per-entry sanitization, and Self-Diagnostics.
9. **`? Manual` & `Clean` Mode** — Offline searchable 11-chapter manual synced to active UI controls + one-tap `Clean` toggle for distraction-free visuals.

## Architecture Guarantees
- **Zero external runtime dependencies** (`node_modules/` and internet access are never required to run or test the app).
- **Pure `core/` separation**: `core/` stays strictly free of DOM, browser, and Node globals (except `core/data-node.js` for CLI/tests).
- **Float64 cancellation safety**: canonical rapidity ($\eta$) kinematics, rationalized $x / (1 + \sqrt{1 - x})$, differential geopotential ($W_0$), and logarithmic Ackeret rocket ratios (`log10MassRatio`).
- **Privacy by construction**: zero `navigator.geolocation`, zero cloud AI APIs, zero analytics, and zero external requests.

## Run Locally (Termux / Linux / macOS)
```bash
cd relativmap
node tools/prepare-web.mjs www
python3 -m http.server 8080 --directory www --bind 127.0.0.1
```
Open `http://127.0.0.1:8080` in Chrome (or install from HTTPS GitHub Pages as a standalone offline PWA).

## Independent Verification
Requires Node.js `>= 20` (uses built-in `node --test`, zero third-party packages):

```bash
cd relativmap
node --test tests/*.test.mjs
node tools/verify-cli.mjs
```

- `node --test tests/*.test.mjs` runs all `325` test cases across `102` test files covering unit, physics, performance, accuracy, reliability, UX, PWA, APK-tool, and UI/DOM integration checks.
- `node tools/verify-cli.mjs` audits all `85` benchmarks across SR, GR, Strong-Field Kerr/NS/GW, FLRW Cosmology, Astrophysics, TIMEFLOW Ephemeris/SGP4/N-Body/Chaos/Relativity, WGS84 & EGM96 deg≤4 Geodesy, and Verify AST/CODATA/Numerical/Law checks, plus `26` Jamshedpur corridors and Float64 precision safeguards.

## Offline Backup & GitHub CI Workflows
```bash
git bundle create ../relativmap-backup.bundle --all
```
- `.github/workflows/test.yml`: runs `node --test` and `node tools/verify-cli.mjs` on push/PR.
- `.github/workflows/pages.yml`: builds clean `www/` and deploys GitHub Pages PWA.
- `.github/workflows/build-apk.yml`: registers Capacitor 6 plugins cleanly in an ephemeral runner build, verifies `capacitor.plugins.json`, and builds Debug + signed Release APKs.

## Primary Standards & References
- SI (1983/2019), **CODATA 2022** ($G = 6.67430(15)\times 10^{-11}\text{ m}^3\text{ kg}^{-1}\text{ s}^{-2}$)
- **WGS84** & **IAG 2015 Resolution No. 1** ($W_0 = 62,636,853.4\text{ m}^2/\text{s}^2$)
- **IAU 2012** (`AU`) & **IAU 2015 Resolution B3** (nominal solar constants)
- Ashby (2003), *Living Reviews in Relativity* 6, 1; Hafele & Keating (1972), *Science* 177, 166; Frisch & Smith (1963), *Am. J. Phys.* 31, 342
- Vessot et al. (1980), *PRL* 45, 2081; Chou et al. (2010), *Science* 329, 1630; Bothwell et al. (2022), *Nature* 602, 420
- Terrell (1959), *Phys. Rev.* 116, 1041; Penrose (1959); Kerr (1963); Bardeen, Press & Teukolsky (1972), *ApJ* 178, 347; Beloborodov (2002), *ApJ* 566, L85; EHT Collaboration (2019, 2022)
