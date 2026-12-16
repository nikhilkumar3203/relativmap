# RelativMap

> **Precision Spacetime Cartography & Relativity Instrument**  
> **Current milestone:** Stage 5 Release Candidate (`v1.0.0-rc1`) — Complete 5-workspace offline scientific instrument with optional lazy `50m` Earth map, Capacitor + GitHub Actions Android APK workflow, and GitHub Pages PWA deployment. See [RELEASE.md](./RELEASE.md) for phone-only deploy & APK build instructions.

RelativMap anchors Special Relativity, General Relativity, astronomy, and Earth geodesy onto real coordinates, altitudes, and published experiments. Every quantitative output carries a formal **5-tier epistemic accuracy envelope** (`ScienceResult`) separating exact models, weak-field approximations, numerical simulations, illustrative visuals, and hypothetical thought experiments.

## Planned 5-Workspace Instrument (Stages 1–5)
1. **Atlas** — Offline Earth explorer, light/fiber propagation, GPS drift rings, geoid clock deltas
2. **Velocity** — Rapidity-driven Special Relativity lab (`MEASUREMENT` vs Stage 4 `OPTICAL`/Terrell–Penrose)
3. **Gravity** — Vertical clock ladder (`1 mm → Everest → ISS → GPS`), Schwarzschild objects, lensing & orbits
4. **Transit** — Solar System light-time pings, relativistic journeys, Minkowski twin diagrams
5. **Verify** — Live experimental benchmark runner, constants inspector, saved runs

## Stage 0 Guarantees
- **Zero third-party dependencies** (`node_modules/` is not needed).
- **Zero DOM / Web / Node imports** inside `core/` (except isolated `core/data-node.js` for CLI/tests).
- **Canonical plain JSON data** (`data/*.json`) injected via `createRelativEngine(...)` for full Android WebView, PWA, and Node portability.
- **Float64 cancellation safety**: rapidity (`η`) canonical SR state, rationalized `x / (1 + sqrt(1 - x))`, and differential geopotential (`W₀`) arithmetic.
- **No forced location permissions**, no paid services, no API keys, no AI dependency.

## Run Stage 1 PWA Locally in Termux
```bash
cd relativmap
python3 -m http.server 8080 --bind 127.0.0.1
```
Open `http://127.0.0.1:8080` in Chrome on your phone (and tap **Install app** / **Add to Home screen** once hosted over HTTPS via GitHub Pages for full standalone offline use).

## Independent Verification (Termux / Linux / macOS)
Requires Node.js >= 20 (built-in `node --test`).

```bash
cd relativmap
node --test
node tools/verify-cli.mjs
```

- `node --test` runs all 6 automated test suites (`accuracy-schema`, `sr`, `gr`, `journeys-geo`, `gazetteer-bus`, `benchmarks-errors`) and must exit with status `0` and 0 failures.
- `node tools/verify-cli.mjs` prints live comparisons against published experiments, Jamshedpur baseline corridors, and the Float64 cancellation audit.

## Offline Backup & GitHub Workflow
```bash
# Single-file offline backup archive
git bundle create ../relativmap-backup.bundle --all
```
Push to GitHub (via SSH or fine-grained token stored outside the repo) to run `.github/workflows/test.yml` independently on Ubuntu CI.

## Five Accuracy Tiers
| Enum ID | Label | Meaning |
| :--- | :--- | :--- |
| `EXACT_MODEL` | `EXACT` | Closed-form analytical result inside stated idealized assumptions |
| `WEAK_FIELD_APPROX` | `WEAK-FIELD` | Perturbative formula valid only when `|Φ|/c² ≪ 1` and `v/c ≪ 1` |
| `NUMERICAL_SIM` | `NUMERICAL` | Stepped numerical integration / solver (Stages 3–4) |
| `EDUCATIONAL_VISUAL` | `ILLUSTRATIVE` | Deliberately exaggerated scale or spatial embedding |
| `HYPOTHETICAL` | `HYPOTHETICAL` | Idealized thought experiment omitting major engineering constraints |

## Primary Standards & References
- SI (1983/2019), **CODATA 2022** (`G = 6.67430(15)e-11 m³ kg⁻¹ s⁻²`)
- **WGS84** & **IAG 2015 Resolution No. 1** (`W₀ = 62,636,853.4 m²/s²`)
- **IAU 2012** (`AU`) & **IAU 2015 Resolution B3** (nominal solar constants)
- Ashby, N. (2003), *Living Reviews in Relativity* 6, 1 (GPS relativity)
- Hafele & Keating (1972), *Science* 177, 166–170
- Frisch & Smith (1963), *Am. J. Phys.* 31, 342
- Vessot et al. (1980), Gravity Probe A (1976 flight)
- Chou et al. (2010), *Science* 329, 1630; Bothwell et al. (2022), *Nature* 602, 420–424
- Event Horizon Telescope Collaboration (2019 M87*, 2022 Sgr A*)
