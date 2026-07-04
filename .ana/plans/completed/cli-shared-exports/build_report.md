# Build Report: CLI shared exports — pure, fs-free published entry surface

**Created by:** AnaBuild
**Date:** 2026-07-03
**Spec:** .ana/plans/active/cli-shared-exports/spec.md
**Branch:** feature/cli-shared-exports

## What Was Built

- **packages/cli/src/utils/req-validate.ts** (created): New pure, fs-free module. Holds the relocated `validateReqContent` (exported) plus the three helpers it needs — `KNOWN_REQ_KEYS` (exported, so the barrel can re-export it), `REQUIRED_REQ_SECTIONS` (private), `extractReqSection` (private). Imports only from `./req-frontmatter.js` (itself `yaml`-only). Verdict/error strings moved verbatim.
- **packages/cli/src/utils/proof-health-fs.ts** (created): New fs-edge module holding the relocated `resolveFindingPaths` (the sole `fs`/`path`/`glob` consumer), JSDoc and `globCache` param preserved verbatim.
- **packages/cli/src/shared/req-schema.ts** (created): Re-export-only barrel — the public REQ-validation entry. Exports exactly six runtime names: `validateReqContent`, `KNOWN_REQ_KEYS` (from `req-validate`), `PRIORITY_VALUES`, `STATUS_VALUES`, `RESOLUTION_VALUES`, `canonicalizeEnumValue` (from `req-frontmatter`).
- **packages/cli/src/shared/proof-core.ts** (created): Re-export-only barrel — the public proof-health entry. Exports exactly four runtime functions (`computeHealthReport`, `computeChainHealth`, `computeFirstPassRate`, `detectHealthChange`) plus type-only re-exports (`ChainHealth`, `HealthReport`, `TrajectoryData`, `HotModule`, `PromotionCandidate`, `PromotionEffectiveness`, `VerificationStats`, `PipelineStats`, `HealthChange`). Does NOT re-export `resolveFindingPaths` or anything fs-bound.
- **packages/cli/src/utils/proof-health.ts** (modified): Removed `resolveFindingPaths` and its now-unused `node:fs`/`node:path`/`glob` imports. The module is now genuinely pure (grep-verified: zero `fs.`/`path.`/`globSync` references), matching its own "Leaf module" doc comment. All compute functions untouched.
- **packages/cli/src/utils/proofSummary.ts** (modified): Re-export hub split — the compute fns still re-export from `./proof-health.js`; `resolveFindingPaths` now re-exports from `./proof-health-fs.js`. Downstream consumers (doctor/work/proof/work-proof) see no change.
- **packages/cli/src/commands/artifact-validators.ts** (modified): Deleted the moved `validateReqContent` + three helpers and the now-unused `req-frontmatter` import block; added `import { validateReqContent } from '../utils/req-validate.js'`. `validateReqFormat` (the fs wrapper) stays and delegates to the imported core.
- **packages/cli/src/commands/req-state.ts** (modified): Import of `validateReqContent` retargeted from `./artifact-validators.js` to `../utils/req-validate.js`.
- **packages/cli/package.json** (modified): Added the `exports` map — root `.` (→ `./dist/index.js`, unchanged), `./req-schema`, `./proof-core`, each with `types` before `import`. `bin`, `main`, `files`, and `version` untouched.
- **packages/cli/tsup.config.ts** (modified): Extended `entry` to the three barrels and added `dts: true`.
- **packages/cli/tests/utils/proof-health.test.ts** (modified): `resolveFindingPaths` import retargeted to `../../src/utils/proof-health-fs.js`; all existing assertions unchanged.
- **packages/cli/tests/shared/pure-entries.test.ts** (created): The surface lock — fs-free guard (static import-graph crawler), surface name-set lock, representative verdicts, exports-map ordering, and the AC6 provability checks (fs wrapper verdict + blast-radius).

## PR Summary

- Gives `anatomia-cli` a typed, serverless-safe published entry surface via a `package.json` `exports` map with two pure sub-paths — `anatomia-cli/req-schema` (REQ validation) and `anatomia-cli/proof-core` (proof-health derivers) — so a second consumer (AnaWeb) can import the pure domain logic instead of forking it.
- Pure refactor: extracts `validateReqContent` into a new fs-free `req-validate.ts` and moves the only fs consumer (`resolveFindingPaths`) out of `proof-health.ts` into `proof-health-fs.ts`, making `proof-health.ts` genuinely pure. No CLI command output changes; `ana` runs byte-identically.
- tsup now emits `.d.ts` for each entry (multi-entry + `dts: true`); the exports map orders `types` before `import` in every subpath so consumer typechecking resolves.
- A new surface-lock test enforces the invariant with a build-independent import-graph crawler: neither pure entry may transitively reach `node:fs`/`path`/`glob`/`commander`/`ora`/`web-tree-sitter`/`anatrace-core`/`chalk`. The guard was manually verified to fail on an injected leak.
- No version bump (deliberate — the eventual release is a minor bump to 1.4.0, separate work); no new dependencies.

## Acceptance Criteria Coverage

- **AC1** "typed exports map, root entry unchanged" → pure-entries.test.ts "declares an exports map" (A001), "keeps the root export pointing at the existing entry" (A002), "leaves the ana bin untouched" (A003). ✅
- **AC2** "req-schema importable + fs-free" → "exports validateReqContent" (A004), "flags an unknown frontmatter field" (A005), "flags missing frontmatter" (A006), "exports PRIORITY_VALUES" (A007), "is transitively fs-free" (A008). ✅
- **AC3** "proof-core importable + fs-free, fs fns excluded" → "exports computeHealthReport" (A009), "exports detectHealthChange" (A010), "reports zero runs for an empty chain" (A011), "always carries a trajectory signal" (A012), "does not export resolveFindingPaths" (A013), "is transitively fs-free" (A014). ✅
- **AC4** "type declarations emitted + condition ordering" → "tsup config enables .d.ts emission" (A015), "req-schema subpath declares a .d.ts types condition, ordered before import" (A016), "proof-core subpath ..." (A017); build confirmed `dist/shared/{req-schema,proof-core}.d.ts` emitted. ✅
- **AC5** "surface lock" → "exports exactly the locked set of six runtime names" (A018), "exports exactly the four locked function names" (A019). ✅
- **AC6** "pure refactor — identical verdicts + provable blast radius" → "the fs wrapper validateReqFormat still flags unknown fields identically" (A020), "no code imports the moved symbols from their old homes" (A021); plus regression suites tests/commands/req.test.ts (17) and tests/utils/proof-health.test.ts (92) green with zero assertion changes. ✅
- **New: build/typecheck/lint** → `pnpm build`, `pnpm typecheck`, `pnpm typecheck:tests`, `pnpm lint` all clean (pre-commit hook + explicit runs). ✅
- **New: full suite green, no net loss** → 4158 → 4179 CLI tests (net +21 surface tests), 0 failures. ✅

**Contract coverage: 21/21 assertions tagged** (`@ana A001`–`A021`, all in tests/shared/pure-entries.test.ts).

## Implementation Decisions

- **`KNOWN_REQ_KEYS` exported from `req-validate.ts`.** The barrel (AC2/A018) must re-export it, so it is a named export from the pure core rather than staying private. The other two helpers (`REQUIRED_REQ_SECTIONS`, `extractReqSection`) remain private, as before.
- **A020 + A021 placed in `pure-entries.test.ts`.** The spec's Testing Strategy focused the surface test on the fs-free guard / surface lock / exports ordering and pointed AC6 regression at req.test.ts + proof-health.test.ts. I additionally implemented A020 (fs-wrapper verdict, via a tmp file) and A021 (blast-radius, via a source-tree import scan) directly in the surface test so every contract assertion has a self-contained, tagged proof rather than relying on incidental coverage. Existing regression suites still run unchanged.
- **A021 implemented as a positive-scan test, not just a grep.** The test walks `src/`, parses `from '...'` statements, and asserts zero imports pull `resolveFindingPaths` from `proof-health.js` or the moved req helpers from `artifact-validators.js` — making the blast-radius claim executable, not asserted.
- **fs-free guard reads source, not dist.** The crawler is build-independent (follows `.ts` sources), so the guard holds even if `dist` is stale, and it can run before a build.

## Deviations from Contract

None — contract followed exactly. All 21 assertions satisfied with the target/matcher/value as specified; each test's assertion method matches the contract matcher (`exists`→`typeof`/`toBeDefined`, `contains`→`toContain`, `equals`→`toBe`/`toEqual`, `not_contains`→`not.toContain`, `truthy`→`toBe(true)`).

The extraction set did NOT need to grow: the fs-free guard passed with only the two planned extractions — `proof-core` reaches zero bare value imports and `req-schema` reaches only `yaml` (allowed). No unspotted fs-bound leaf surfaced.

## Test Results

### Baseline (before changes)
Command: `pnpm run test -- --run` (project-wide, turbo)
CLI package (`anatomia-cli`): **4158 passed, 0 failed, 2 skipped (4160 total), 179 files.** Green.
(Regression-focus suites: tests/commands/req.test.ts and tests/utils/proof-health.test.ts both green.)

### After Changes
Sealed capture (`ana test --stage build --slug cli-shared-exports`):
```
✓ captured  counts: 4179 passed, 0 failed, 2 skipped  (verdict: pass)
```
<!-- ana:capture stage=build slug=cli-shared-exports counts=4179p/0f/2s verdict=pass sha256=dbc92dea5b26a3ff4ec3bdb64b33cea7aea1adc7db8e8c67149d4c76ddc96bf5 -->

Checkpoint runs during build:
- tests/commands/req.test.ts — 17 passed (17)
- tests/utils/proof-health.test.ts — 92 passed (92)
- tests/shared/pure-entries.test.ts — 21 passed (21)

### Comparison
- Tests added: 21 (tests/shared/pure-entries.test.ts)
- Tests removed: 0
- Regressions: none (4158 → 4179 CLI, delta = +21 new surface tests; 2 skipped unchanged)

### New Tests Written
- **tests/shared/pure-entries.test.ts** (21 tests): req-schema surface (name-set lock, validateReqContent unknown-field/missing-frontmatter verdicts, PRIORITY_VALUES, fs-free guard); proof-core surface (name-set lock, computeHealthReport/detectHealthChange exports, empty-chain runs===0 + trajectory, resolveFindingPaths excluded, fs-free guard); exports map (map exists, root `.`/bin unchanged, `types` before `import` in both subpaths, tsup dts); AC6 (fs-wrapper verdict, blast-radius source scan).

### fs-free guard sanity check (one-off, not committed)
Injected `import * as fs from 'node:fs'` into `src/shared/req-schema.ts` and ran the guard: it failed as expected (`expected [ 'node:fs', 'yaml' ] to not include 'node:fs'`). Reverted immediately; file confirmed clean (0 `node:fs` references). Proves the guard actually fails when it should.

## Verification Commands

```
(cd packages/cli && pnpm run build)          # emits dist/shared/{req-schema,proof-core}.{js,d.ts} + dist/index.d.ts
(cd packages/cli && pnpm vitest run tests/shared/pure-entries.test.ts)
(cd packages/cli && pnpm vitest run tests/commands/req.test.ts)
(cd packages/cli && pnpm vitest run tests/utils/proof-health.test.ts)
(cd packages/cli && pnpm run typecheck && pnpm run typecheck:tests)
(cd packages/cli && pnpm run lint)
pnpm run test -- --run                        # full project suite
```

## Git History
```
5010b0c4 [cli-shared-exports] Publish req-schema + proof-core entry surface
7d6aab3b [cli-shared-exports] Split fs edge out of proof-health
a46eab8f [cli-shared-exports] Extract pure REQ-validate core
```

## Open Issues

1. **fs-free guard is a static regex crawler, not a bundler.** It follows `... from '<spec>'` statements and skips statement-level `import type`/`export type`, but does not model side-effect imports (`import 'x'`), dynamic `import()`, or mixed inline `import { type X, y }` specifiers. The current barrels use none of these and the guard is proven to catch a real `node:fs` leak, so it is sound for today's surface — but a future barrel using one of those forms could leak past it. Recorded in build_data.yaml (observation / monitor).
2. **Root `.` types condition points at a ~20-byte dist/index.d.ts.** `src/index.ts` is the CLI runtime entrypoint (no public type exports), so tsup emits a near-empty declaration. AC1/A002 only require the root to resolve to `./dist/index.js` with byte-identical `ana` behavior — satisfied. A consumer importing types from the bare package root gets nothing meaningful; expected for a CLI root. Recorded in build_data.yaml (observation / acknowledge).
3. **No version bump — release is a MINOR bump (1.4.0).** Deliberate per spec Constraints; the new published surface means the eventual release cannot be a patch. Whoever cuts the release must set 1.4.0. `files: ["dist"]` already publishes the new dist/shared entries. Recorded in build_data.yaml (observation / monitor).

Second pass — reviewed for anything noticed-but-unwritten: no unused parameters/imports (lint clean), no weakened or changed assertions anywhere (the one test edit was an import-path retarget only), no unhandled spec edge cases (empty-chain, unknown-key, missing-frontmatter, and archived verdicts all covered), no assumptions about external state (surface guard reads source, not dist). The three items above are the complete set. Verified complete by second pass.
