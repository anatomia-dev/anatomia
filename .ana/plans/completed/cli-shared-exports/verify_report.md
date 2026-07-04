# Verify Report: CLI shared exports — pure, fs-free published entry surface

**Result:** PASS
**Created by:** AnaVerify
**Date:** 2026-07-03
**Spec:** .ana/plans/active/cli-shared-exports/spec.md
**Branch:** feature/cli-shared-exports

## Pre-Check Results

```
=== CONTRACT COMPLIANCE ===
  Contract: /Users/rsmith/Projects/anatomia_project/anatomia/.ana/worktrees/cli-shared-exports/.ana/plans/active/cli-shared-exports/contract.yaml
  Seal: INTACT (hash sha256:5b3de27d69e0d9877474cae2246ff743021c848623da3c8985da24257ce8e5a5)
```

Seal status: **INTACT** — contract unmodified since sealing.

**Independent verify test run (sealed):**
`<!-- ana:capture stage=verify slug=cli-shared-exports counts=4179p/0f/2s verdict=pass sha256=08380a88a7c6fa00ce3af15420faaabfa17e7103f30525b3656aa0f6e889ba99 -->`

- **Tests:** 4179 passed, 0 failed, 2 skipped.
- **Build:** `(cd packages/cli && pnpm run build)` — success. Emitted `dist/shared/req-schema.js` + `.d.ts` and `dist/shared/proof-core.js` + `.d.ts`.
- **Typecheck:** `tsc --noEmit` pass. **Typecheck:tests:** `tsc --noEmit -p tsconfig.test.json` pass.
- **Lint:** `eslint src/ tests/` clean.

## Contract Compliance

| ID   | Says                                                              | Status       | Evidence |
|------|-------------------------------------------------------------------|--------------|----------|
| A001 | Package publishes a map of what can be imported                   | ✅ SATISFIED | `package.json:9-22` declares `exports`; test `pure-entries.test.ts:220` asserts defined |
| A002 | Main entry still points at the same program                       | ✅ SATISFIED | `package.json:12` `exports['.'].import === "./dist/index.js"`; test line 226 |
| A003 | The `ana` bin is untouched                                        | ✅ SATISFIED | `package.json:6` `bin.ana === "./dist/index.js"`; test line 231 |
| A004 | Outside app can import the requirement validator                  | ✅ SATISFIED | `req-schema.ts:13` re-exports `validateReqContent`; test line 122 asserts `typeof === 'function'` |
| A005 | Validator rejects unknown field with same message                 | ✅ SATISFIED | `req-validate.ts:107` returns `Unknown frontmatter field...`; test line 143 asserts `toContain` |
| A006 | Validator rejects missing frontmatter                             | ✅ SATISFIED | `req-validate.ts:101` returns `Missing frontmatter...`; test line 149 |
| A007 | Priority vocabulary importable and lists real values              | ✅ SATISFIED | `req-schema.ts:15` re-exports `PRIORITY_VALUES`; test line 155 asserts `toContain('critical')` |
| A008 | req-schema entry is transitively fs-free                          | ✅ SATISFIED | Source crawl reaches only `yaml`; **dist crawl** (`dist/shared/req-schema.js` → `chunk-75JJINDS.js`) reaches only `yaml`, no forbidden. Verified independently. Test line 160 |
| A009 | Outside app can import `computeHealthReport`                      | ✅ SATISFIED | `proof-core.ts:16`; test line 172 asserts `typeof === 'function'` |
| A010 | Cross-run change detector `detectHealthChange` importable         | ✅ SATISFIED | `proof-core.ts:19`; test line 177 |
| A011 | Health report handles empty history (zero runs)                   | ✅ SATISFIED | test line 196 asserts `computeHealthReport({entries:[]}).runs === 0` (real behavior, passes in suite) |
| A012 | Health report always carries a trajectory signal                  | ✅ SATISFIED | test line 201 asserts `.trajectory` defined (contract matcher = `exists`; contract-aligned) |
| A013 | fs-bound `resolveFindingPaths` kept out of pure entry             | ✅ SATISFIED | `proof-core.ts` does not re-export it; test line 191; independent grep confirms absent from `Object.keys` |
| A014 | proof-core entry is transitively fs-free                          | ✅ SATISFIED | **Requirement met, independently verified:** `proof-health.ts` has zero value imports (only `import type`); **dist crawl** of `dist/shared/proof-core.js` → `chunk-3KDD5BKO.js` reaches NO forbidden specifiers. Test line 206 passes but is inert — see Finding 1 |
| A015 | tsup config enables `.d.ts` emission                             | ✅ SATISFIED | `tsup.config.ts:9` `dts: true`; build emitted all three `.d.ts`; test line 251 |
| A016 | req-schema subpath declares a `.d.ts` types condition             | ✅ SATISFIED | `package.json:15` `types: "./dist/shared/req-schema.d.ts"`; test line 235 also asserts ordering |
| A017 | proof-core subpath declares a `.d.ts` types condition             | ✅ SATISFIED | `package.json:19` `types: "./dist/shared/proof-core.d.ts"`; test line 243 also asserts ordering |
| A018 | req-schema exposes exactly 6 names                                | ✅ SATISFIED | `Object.keys(reqSchema)` = 6 (KNOWN_REQ_KEYS, PRIORITY_VALUES, RESOLUTION_VALUES, STATUS_VALUES, canonicalizeEnumValue, validateReqContent); test line 127 |
| A019 | proof-core exposes exactly 4 functions                            | ✅ SATISFIED | `Object.keys(proofCore)` = 4 (types erased at runtime); test line 182 |
| A020 | fs wrapper `validateReqFormat` flags unknown fields identically   | ✅ SATISFIED | `artifact-validators.ts:299` calls `validateReqContent(content, basename)`; test line 259 writes temp file, asserts `Unknown frontmatter field` |
| A021 | No stray importers of moved symbols outside hub / wrapper / homes | ✅ SATISFIED | test line 271 walks `src/`, asserts none; independent grep confirms 0 offenders |

All 21 assertions SATISFIED. Every mechanical requirement is confirmed; A014's guarding test passes but does not actually protect the invariant (Finding 1) — the requirement itself is independently verified met via the dist-bundle crawl.

## Independent Findings

**What I ran:** build (success), sealed verify test run (4179p/0f/2s), typecheck, typecheck:tests, lint (all clean). I then crawled both the **source** import graph and the **built `dist` bundle** graph for forbidden specifiers, and reproduced the test's own fs-free crawler in isolation.

**Prediction results (Step 3 → resolved):**
1. *AC4 ordering rests on the test, not the contract* — **Confirmed.** A016/A017's contract matcher is only `contains .d.ts`; the actual "types-before-import" invariant is enforced by the test (`pure-entries.test.ts:239,247`), which is stronger than the sealed contract. Folded into Finding 2.
2. *fs-free guard has gaps* — **Confirmed and worse than predicted.** The `proof-core` guard is fully inert (Finding 1). This was the highest-value discovery.
3. *Surface counts ambiguous* — **Not found.** The test counts `Object.keys` (runtime names, types erased) → 6 and 4, exactly right.
4. *Verbatim move left a dangling reference* — **Not found.** Verdict strings relocated intact; `validateReqFormat` is a clean thin wrapper; no leftover imports of moved symbols (independent grep + A021 test agree).
5. *Production risk: dist bundle could leak fs even if source is pure* — **Disconfirmed (checked directly).** tsup code-split correctly: `dist/shared/proof-core.js` → `chunk-3KDD5BKO.js` reaches zero forbidden specifiers; `dist/shared/req-schema.js` → `chunk-75JJINDS.js` reaches only `yaml`. The real consumer surface is genuinely serverless-safe.

**Second sweep (beyond predictions):**
- *Root `.` types condition:* `exports['.'].types` → `dist/index.d.ts`, which builds as a 20-byte shebang-only stub (`#!/usr/bin/env node`) with no type exports. Harmless (the root is a bin, not a typed import target) but the types condition is cosmetic. Finding 3.
- *`proof-health.ts` genuinely purified:* grep for `node:fs`/`node:path`/`globSync`/`fs.`/`path.` returns NONE; its sole import is `import type` from `types/proof.js`. The "Leaf module" doc comment is now accurate. Matches spec intent.
- *`proofSummary.ts` hub shape preserved:* re-exports compute fns from `./proof-health.js` and `resolveFindingPaths` from `./proof-health-fs.js` (lines 29/32); downstream consumers (doctor/work/proof/work-proof) see zero change. Confirmed no growth in the flagged oversized file.
- *No over-building / YAGNI:* the two barrels are pure re-export leaves with no logic; `proof-health-fs.ts` holds exactly `resolveFindingPaths` verbatim. No unused exports, no dead branches, no gold-plating. Extraction set did not grow (spec's strict-guard escape hatch was not needed).
- *Proof-chain findings:* the touched files' active findings (`decompose-proof-summary-C2` proof-health size; `proofSummary` growth-hotspots) are unaffected — this work slightly *reduces* `proof-health.ts` and adds nothing to `proofSummary.ts`. No active finding is resolved or worsened.

## AC Walkthrough

- **AC1** — ✅ PASS. `exports` map present with root `.` (→ `./dist/index.js`, unchanged) + two pure sub-paths; `bin.ana`/`main` unchanged; build green; full suite green; `ana` entry byte-identical. (`package.json:9-22`)
- **AC2** — ✅ PASS. `validateReqContent` + `PRIORITY_VALUES`/`STATUS_VALUES`/`RESOLUTION_VALUES`/`canonicalizeEnumValue`/`KNOWN_REQ_KEYS` importable from `anatomia-cli/req-schema`; entry fs-free at both source and dist-bundle level (only `yaml` reachable). Verdict strings preserved verbatim.
- **AC3** — ✅ PASS. The quartet importable from `anatomia-cli/proof-core`; entry fs-free (dist crawl clean; `proof-health.ts` value-import-free); `resolveFindingPaths`/fs functions excluded. *Guarded weakly — see Finding 1, but the requirement itself is verified met.*
- **AC4** — ✅ PASS. `dts: true`; each entry emits a `.d.ts`; `types` condition present and ordered before `import` in both subpaths; `typecheck:tests` (which typechecks the surface test's typed use of the exports) passes.
- **AC5** — ✅ PASS. Surface locked to exactly 6 / 4 runtime names; `resolveFindingPaths` asserted absent; representative verdicts asserted; empty-chain `runs === 0` + trajectory present.
- **AC6** — ✅ PASS. `validateReqFormat` yields identical verdict; existing `req` + `proof-health` suites green with only the one import-path change.
- **AC6 (blast-radius, mechanical)** — ✅ PASS. Independent grep + the A021 test both confirm zero importers of the moved symbols from their old homes.
- **New (build/typecheck/lint)** — ✅ PASS. `pnpm build`, `typecheck`, `typecheck:tests`, `lint` all clean.
- **New (suite green, no net loss)** — ⚠️ PARTIAL. Suite is green (4179 passed, 0 failed) and the new `pure-entries.test.ts` adds ~17 cases. I cannot compare to the exact pre-build baseline count without the build report (which I do not read by design), so "no net loss" is verified as "zero failures + new file present + all relocated suites green," not as a numeric delta. No regression observed.

## Blockers

None. What I searched:
- **Unused exports in new files:** both barrels are re-export-only and are imported by the surface test + gated by the exports map; `req-validate.ts`/`proof-health-fs.ts` exports are consumed by the wrapper/hub. None orphaned.
- **Unhandled error paths:** `validateReqContent` wraps `parseRequirement` in try/catch and returns a specific message; moved verbatim, exercised by existing `req` tests.
- **External-state assumptions:** the pure entries assume none (that is the whole point); the fs edge (`resolveFindingPaths`) retained its `projectRoot`/`globCache` params and existence checks.
- **Missing edge cases from spec:** empty chain, unknown-key, missing-frontmatter, archived-resolution verdicts all covered by tests; fs-freeness verified at the dist level.
- **fs leak into serverless bundle** (the spec's central risk): checked directly against the built bundle — clean.

Nothing qualifies as a blocker: every AC passes, all 21 assertions are SATISFIED, and the one test-quality weakness (Finding 1) does not make any current requirement unmet — I independently confirmed the fs-free invariant holds today.

## Findings

- **Test — proof-core fs-free guard is inert:** `packages/cli/tests/shared/pure-entries.test.ts:66` — the static crawler skips a `from '<spec>'` value import whenever that *same specifier string* also appears in an `export type ... from '<spec>'` line. The `proof-core` barrel re-exports both a value (`export { computeHealthReport, ... } from '../utils/proof-health.js'`) and a type (`export type { ChainHealth } from '../utils/proof-health.js'`) from the identical specifier, so the type-skip drops the value walk. Reproduced in isolation: the crawler walks **only `shared/proof-core.ts`** and returns `[]` — it never opens `proof-health.ts`. I proved the failure mode with a mirrored mini-graph: a leaf that imports `node:fs` as a value is reported clean when a same-specifier value+type re-export sits above it. The guard passes today only because `proof-health.ts` is *coincidentally* value-import-free (verified independently), not because it checked. This defeats the spec's stated non-negotiable invariant ("if the guard lights up, extract the leaf") for one of the two entries: a future edit re-introducing `node:fs` into `proof-health.ts` would ship undetected. Fix: key the type-skip on the import *clause* (value vs type binding), not the specifier string — or crawl value and type imports separately per statement. Note the same latent trap would silently weaken the `req-schema` guard if it ever adds an `export type ... from '../utils/req-validate.js'` (same specifier as its value re-export).
- **Upstream — Contract A016/A017 matcher weaker than AC4's real invariant:** the sealed assertions only require the `types` condition to *contain* `.d.ts` (coverage map flags AC4 as "weak matcher only — exists"). AC4's actual footgun is *ordering* (`types` must precede `import`), which the builder correctly enforces in the test (`pure-entries.test.ts:239,247`) — but the contract itself does not encode it. If the surface were ever regenerated from the contract without this test, mis-ordered conditions would pass the seal. Consider an ordering-aware matcher on the next seal.
- **Code — Root `.` types condition points at a stub:** `packages/cli/package.json:11` sets `exports['.'].types` → `./dist/index.d.ts`, which tsup builds as a 20-byte shebang-only file (`#!/usr/bin/env node`) with no type exports. Harmless — the root is a bin, not a typed import target — but the `types` condition is cosmetic and could mislead a consumer into expecting root types. Acknowledge or drop it.

## Deployer Handoff

- **Release is a MINOR bump (1.4.0), not a patch** — this adds a published package surface (`anatomia-cli/req-schema`, `anatomia-cli/proof-core`). `version` was correctly left at 1.3.0; whoever cuts the release must bump it. `files: ["dist"]` already publishes the new dist entries — no `files` change needed.
- **The `exports` map now gates deep imports** — `anatomia-cli/dist/whatever` deep imports are blocked by design. No library consumers exist yet, so this is safe, but it is a deliberate surface narrowing.
- **The pure entries are genuinely serverless-safe** — verified at the built-bundle level, not just source. AnaWeb can import `validateReqContent` and the proof-health quartet without dragging `node:fs`/`path`/`glob`/`commander`/`ora`/tree-sitter/`chalk`.
- **Before merge, weigh Finding 1** — it does not block this ship (fs-freeness holds today), but the `proof-core` regression guard is currently decorative. Worth a fast follow so the invariant is actually enforced.

## Verdict

**Shippable:** YES

All 21 contract assertions SATISFIED, all six acceptance criteria PASS (one PARTIAL only on the un-verifiable numeric baseline-delta, with zero failures observed), build/typecheck/typecheck:tests/lint clean, 4179 tests green. The refactor is genuinely pure: verdict strings moved verbatim, `proof-health.ts` is now truly fs-free, the hub shape is preserved, and — verified against the actual built bundle — the published entries do not drag Node's file system into a consumer. I would stake my name on this shipping. The one caveat I am handing forward, in writing: the `proof-core` fs-free guard does not actually guard (Finding 1) — the safety it asserts is real today but unprotected against tomorrow's edit. That is a test-quality debt, not a shipping blocker.
