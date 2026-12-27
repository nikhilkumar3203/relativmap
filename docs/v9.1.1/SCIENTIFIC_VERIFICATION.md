# RelativMap v9.1.1 — Scientific Verification Report

- **Release:** `v9.1.1` (`versionCode 90101`)
- **Benchmark Runner:** `node tools/verify-cli.mjs`
- **Physical Experimental / Hardware Device Validation:** **UNVERIFIED** (no physical-device telemetry or lab apparatus connected)

---

## 1. Epistemic Classification System (Preserved Unchanged)

Every quantitative output, tutorial, glossary entry, and explanation preserves the 5-tier RelativMap epistemic taxonomy:

| Tier | Classification | Meaning |
| --- | --- | --- |
| L1 | `EXACT_MODEL` | Closed-form analytical law inside stated assumptions (e.g., Lorentz factor $\gamma = \cosh \eta$, Schwarzschild proper radial integral $\Delta\ell$, WGS84 Somigliana/Vincenty, transit depth $(R_p/R_*)^2$). |
| L2/L3 | `WEAK_FIELD_APPROX` | Weak-field GR / geopotential expansion (e.g., GPS $\Delta f/f \approx \Delta\Phi/c^2 - v^2/2c^2$, ISS LEO offset, Eddington deflection, Shapiro delay, EGM96 deg≤4). |
| L4 | `NUMERICAL_SIM` | Adaptive Gauss–Kronrod G7-K15 FLRW cosmology, RK4 strong-field orbits, Symplectic N-body + 1PN GR integration. |
| L5 | `EDUCATIONAL_VISUAL` | Stylized geometry/diagrams (e.g., Flamm spatial embedding slice, light-clock visual bounce, procedural cosmic web toggle, Free-Flight camera). Explicitly flagged with `.rm-help-visual-note` in contextual help. |
| L5 | `HYPOTHETICAL` | Valid relativistic math applied to engineering beyond current hardware (e.g., continuous 1g brachistochrone starship journeys). Explicitly flagged with `.rm-help-visual-note`. |

---

## 2. Hardened Scientific Accuracy Fixes in v9.1.1

| Area | Pre-v9.1.1 Defect | v9.1.1 Verified Correction | Verification Method |
| --- | --- | --- | --- |
| **ISS LEO clock prose** | 3 files quoted `−28.5 μs/d` | Aligned to **`−24.64 μs/d`** matching `iss-leo-clock` benchmark (`-24.6429 us/day`, ref `-24.643`) | Automated numerical benchmark + source-purity regex (`stage105`, `stage106`, `stage107`) |
| **Atlas GPS split equation** | Hardcoded `+45.85 − 7.21 = +38.64` and static `0.00` residual | Replaced with live computed `grUsPerDay`, `srUsPerDay`, `netUsPerDay`, and residual matching `gps-factory-offset` (`38.5739 us/day`, ref `38.575`) | Automated numerical benchmark + live DOM test (`stage107`) |
| **Gravity explainer fallback** | Could display hardcoded `schwarzschildClockRate(2.5, 1.0)` or GPS `why:` | Replaced with live `view.getExplainContext()` + `GENERAL_CONCEPT` fallback when inactive; removed fake `last*Snap || { ... }` fallbacks | Source-purity test + live DOM test (`stage107`) |
| **Transit explainer fallback** | Constructed default `4.2465 ly` Proxima brachistochrone | Reads active mission snapshot directly; falls back honestly to `GENERAL_CONCEPT` when no mission calculation exists | Source-purity test + live DOM test (`stage107`) |
| **Cosmos `D_A` turnaround prose** | Implied fixed `z ≈ 1.6` regardless of active FLRW model | Ties turnaround explanation to active `Ω_m`, `Ω_Λ`, `w₀` parameters (`Planck 2018` peak near `z ≈ 1.59–1.6`) | Static inspection + live DOM test (`stage107`) |
| **TIMEFLOW & Verify fallbacks** | Substituted `Date.now()` / hardcoded `('rationalized-sqrt', -12)` | Reads active simulation epoch & active Verify precision exponent strictly; rejects stale revisions & cross-workspace payloads | Contract guards + live DOM test (`stage107`, `stage109`) |
| **Gravity Lensing control wording** | Step 0 cited nonexistent `"Source Offset slider"` | Updated to `"Align Einstein Ring / Offset Double Image"` matching actual DOM buttons | Static inspection + `stage108` regression |
| **Terrell–Penrose vs Lorentz** | Pedagogical clarity check across learning levels & tutorials | Explicitly distinguishes simultaneous ruler contraction ($L = L_0/\gamma$) from optical photon-lag rotation ($\arcsin\beta$) across `SCIENTIFIC_GLOSSARY`, `velocity.lorentz-vs-terrell`, and `help-ui` | Static inspection + `stage108` |

---

## 3. Evidence Classification (Honest Scope)

| Verification Layer | Status | Evidence |
| --- | --- | --- |
| **Automated numerical verification** | **VERIFIED** | `node tools/verify-cli.mjs`: **85/85 benchmarks PASSED** (SR, GR, Strong-Field Kerr/NS/GW, FLRW Cosmology, Astrophysics, TIMEFLOW Ephemeris/SGP4/N-Body/Chaos, WGS84 & EGM96 deg≤4 Geodesy, Verify AST/CODATA/Numerical/Laws). Float64 checks confirm `1 - sqrt(1 - x)` naive error `4.322e-8` eliminated by rationalized form, JILA 1 mm shift `1.0911e-19`, Earth `r_s = 8.8701 mm`, Andromeda 1g peak `τ = 28.632 yr`. |
| **Analytical & dimensional cross-checks** | **VERIFIED** | Existing Verify Safe AST unit validator & 7 independent physical law checks pass inside `node --test`. |
| **Static code inspection** | **VERIFIED** | Zero plain-object `dispatchEvent({ ... })`, zero hardcoded fallback literals in `ui/workspace-learning-wiring.js` / views, zero remote URLs across app code, `core/` DOM-free. |
| **Physical / experimental validation** | **NOT PERFORMED (Reference Comparison Only)** | Benchmarks compare numerical outputs against published reference values (`Ashby 2003`, `Hafele–Keating 1972`, `Bothwell 2022`, `Planck 2018`, `EHT`, `NASA Exoplanet Archive`, etc.); passing software benchmarks does **not** constitute independent physical lab measurement or universal validation outside each model's documented regime limits. |
| **Android hardware / WebView runtime** | **UNVERIFIED** | Realme 12x WebView rendering, WebGL shaders, touch ergonomics, and thermal behavior were not run on physical hardware in this Termux session. |

> Passing 85/85 benchmarks verifies mathematical fidelity **within each model's stated assumptions and tolerance bounds**, not universal physical validity across untested regimes (e.g., strong-field non-vacuum spacetimes, beyond-EGM96-degree-4 geoid anomalies, or current rocket propulsion engineering).
