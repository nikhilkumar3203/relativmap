# RelativMap v9.1.1 — Final Test & Verification Report

- **Release:** `v9.1.1` (`versionName = 9.1.1`, `versionCode = 90101`)
- **Branch:** `feat/relativmap-9.1.1-hardening`
- **Base tag:** `v9.1.0` @ `4bd3b61e170bb2373899960b1aa0d38ebcd29d3b` (untouched)
- **Environment:** Termux Android (ARM64), Node.js `v26.13.1` (zero external npm packages; `node:test` + `tests/helpers/mock-dom.mjs`)
- **Physical Android WebView (Realme 12x):** **UNVERIFIED** (no `adb`/emulator/Chromium/Playwright in this Termux environment)

---

## 1. Test Inventory & Exact Execution Results

| Check / Command | Total | Passed | Failed | Skipped / Blocked | Notes |
| --- | --- | --- | --- | --- | --- |
| `node --check` across all `.js`/`.mjs` files (incl. `sw.js`) | `249` | `249` | `0` | `0` | `0` syntax errors |
| `node --test tests/stage103..stage109` (targeted v9–v9.1.1) | `22` | `22` | `0` | `0` | `30,549.5 ms` |
| `node --test tests/*.test.mjs` (full regression suite, `122` files) | `380` | `380` | `0` | `0` | `184,055.4 ms`, `0` cancelled, `0` todo |
| `node tools/verify-cli.mjs` (scientific benchmarks) | `85` | `85` | `0` | `0` | Incl. `gps-factory-offset = 38.5739 us/day`, `iss-leo-clock = -24.6429 us/day`, Float64 safety audit |
| `node tools/prepare-web.mjs "$TMPDIR/www-v911-final"` | `162` | `162` | `0` | `0` | `5296.7 KB` raw staged offline web bundle |
| Android Emulator | `—` | `—` | `—` | **NOT TESTED** | Unavailable in Termux |
| Physical Realme 12x Android WebView | `—` | `—` | `—` | **UNVERIFIED** | No `adb`/Chromium/Playwright available |

*Note on Stage 6 regression runs:* An initial run after editing `README.md` reported `362/380` because our `README.md` summary edit dropped historical lineage tokens (`v6.x.0-alpha.x`, `81/81`, etc.) asserted by legacy parity tests, and a subsequent run reported `379/380` because `ui/manual-content.js` dropped literal substring `90001`. Both lineage strings were restored (zero tests deleted or assertions weakened), resulting in the clean **`380/380`** pass recorded above.

*Comparison against historical v9.1.0 baseline:* Historical v9.1.0 reported `364/364` across `117` files; v9.1.1 adds `5` regression suites (`stage105`–`stage109`, `+16` tests) for **`380/380` across `122` files** (`+16` net verified tests).

---

## 2. Three Critical Hardening Fixes — Direct Measured Evidence

### A. Contextual Help Precision (3 Separate Measurements)
1. **Tier A — Registry Coverage (`validateHelpRegistry({ manualChapters: MANUAL_CHAPTERS })`):**
   - `valid: true`, `errors: []`
   - `helpEntries: 53`, `tutorials: 14`, `experiments: 16`, `glossaryTerms: 30`, `mappedControlIds: 494`, `exclusions: 61`
2. **Tier B — Control Mapping Coverage (`auditControlCoverage()`):**
   - `totalActualControls: 501`, `coveredCount: 494`, `excludedCount: 7`, `uncovered: 0`, `stale: 0`, `duplicate: 0`
   - Per workspace: Atlas `74`, Velocity `62`, Gravity `83`, Transit `42`, Cosmos `37`, Observatory `58`, TIMEFLOW `91`, Verify `47`
3. **Tier C — Actual Rendered Visible `.rm-help-q` Trigger Coverage (`auditRenderedHelpTriggers()` with `transit.saved` mounted):**
   - `ok: true`, **`94` visible `.rm-help-q` triggers**, **`53/53` unique entries exposed**
   - `invalid: 0`, `duplicate: 0`, `orphaned: 0`, `shadowedMultiEntryCards: 0`, `uncoveredControlGroups: 0`
   - Per workspace: Atlas `16` (`11/11`), Velocity `13` (`7/7`), Gravity `13` (`6/6`), Transit `6` (`4/4`), Cosmos `9` (`6/6`), Observatory `11` (`7/7`), TIMEFLOW `12` (`7/7`), Verify `14` (`5/5`)

### B. Tutorial Targeting Accuracy (`validateTutorialTargets()`)
- `ok: true`, `0` missing declarations, `0` length mismatches, `0` duplicate step IDs, `0` invalid IDs, `0` wrong-workspace targets
- **`173` total steps audited:** `162` explicit `targetControlId` strings + `11` explicit conceptual `null` steps
  - Help walkthroughs: `140` steps (`129` explicit / `11` `null`)
  - Discovery experiments: `33` steps (`33` explicit / `0` `null`)
- Per workspace: Atlas `33` (`31/2`), Velocity `22` (`20/2`), Gravity `24` (`23/1`), Transit `17` (`17/0`), Cosmos `17` (`15/2`), Observatory `22` (`21/1`), TIMEFLOW `22` (`21/1`), Verify `16` (`14/2`)
- Verified Atlas overview mismatch fix, wrong-workspace/missing-DOM `.rm-walk-warn` fallback, `<details>` auto-expand, and walkthrough pause/restore across navigation (`stage106`, `stage109`).

### C. Scientific Result Explainer Integrity (`stage107`, `stage109`)
- Zero hardcoded Gravity (`2.5 r_s`), Transit (`4.2465 ly`), TIMEFLOW (`Date.now()`), Verify (`-12`), Atlas (`+38.64` / `0.00`), or ISS (`−28.5 μs/d`) fallbacks anywhere in wiring/views.
- All 8 views expose `explainRev` + `getExplainContext()` returning immutable `createExplainContext()` payloads tagged with `EXPLAIN_PROVENANCE` (`ACTIVE_CALCULATION`, `GENERAL_CONCEPT`, `ILLUSTRATIVE_EXAMPLE`).
- Cross-workspace payloads and stale revisions (`expectedRevision > revision`) are strictly rejected and replaced with clearly labeled `GENERAL_CONCEPT` summaries.

---

## 3. Eight-Workspace Verification Matrix

> Note on statuses: Automated Node/MockDOM/static checks use `PASS`. Mobile **physical WebView/touch** behavior is explicitly **`NOT TESTED`** (no device/emulator in Termux).

| Workspace | Core Calc | Help (Tier C) | Tutorial Targets | Learning Levels | Explainer Integrity | Classifications | Nav & State | Offline | Mobile Physical WebView |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Atlas** | PASS | PASS (`16` / `11/11`) | PASS (`33`: `31/2`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **Velocity** | PASS | PASS (`13` / `7/7`) | PASS (`22`: `20/2`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **Gravity** | PASS | PASS (`13` / `6/6`) | PASS (`24`: `23/1`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **Transit** | PASS | PASS (`6` / `4/4`) | PASS (`17`: `17/0`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **Cosmos** | PASS | PASS (`9` / `6/6`) | PASS (`17`: `15/2`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **Observatory** | PASS | PASS (`11` / `7/7`) | PASS (`22`: `21/1`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **TIMEFLOW** | PASS | PASS (`12` / `7/7`) | PASS (`22`: `21/1`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |
| **Verify** | PASS | PASS (`14` / `5/5`) | PASS (`16`: `14/2`) | PASS | PASS | PASS | PASS | PASS | NOT TESTED |

*Automated mobile CSS/layout media rules (`max-width: 480px`, `max-height: 540px`, `--rm-vvh`, `overscroll-behavior: contain`, `body:has(dialog[open])`, `max-height: 36dvh`) passed statically via `stage105`, `stage106`, and `stage109`.*
