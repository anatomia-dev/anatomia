# Spec: CLI shared exports — pure, fs-free published entry surface

**Created by:** AnaPlan
**Date:** 2026-07-03
**Scope:** .ana/plans/active/cli-shared-exports/scope.md

## Approach

Give `anatomia-cli` a typed, serverless-safe **published entry surface** for the pure domain logic AnaWeb needs — REQ validation and the pure proof-health derivers — via a `package.json` `exports` map with two sub-path entries. No CLI command changes: this is a pure refactor plus a new published surface.

The disease (per the scope): pure reusable logic has no published entry point, so a second consumer must fork it and the fork drifts. The fix removes duplication rather than mapping it — extract the pure cores into fs-free modules that both the CLI and the new export barrels import, then publish only those leaves.

**The boundary is: pure derivations at the leaf, fs at the edges, only leaves exported.** Two extractions realize it:

1. **REQ validation core.** `validateReqContent` and its three private helpers (`KNOWN_REQ_KEYS`, `REQUIRED_REQ_SECTIONS`, `extractReqSection`) currently live in the fs-bound `artifact-validators.ts`, but depend *only* on `req-frontmatter.ts` (already fs-free — imports just `yaml`). Relocate them to a new pure module `src/utils/req-validate.ts`. `artifact-validators.ts` keeps `validateReqFormat` (the fs wrapper) and imports the core back.

2. **Proof-health fs split.** `resolveFindingPaths` is the *only* fs/path/glob consumer in `proof-health.ts` (verified: the sole `fs.`/`path.`/`globSync` uses are inside it). Move it to a new `src/utils/proof-health-fs.ts`. `proof-health.ts` then drops its `node:fs`/`node:path`/`glob` imports and becomes genuinely pure — matching its own "Leaf module" doc comment. `proofSummary.ts` is a re-export hub; only its single re-export line changes, so consumers (doctor/work/proof/work-proof) keep importing from `proofSummary.js` unchanged.

Then two thin re-export barrels under `src/shared/` become the public entries, wired through tsup (multi-entry + `.d.ts`) and the `exports` map.

**Decisions locked with the developer (they own AnaWeb's Stage-1 digest spec):**
- **proof-core surface = minimal quartet:** `computeHealthReport`, `computeChainHealth`, `computeFirstPassRate`, `detectHealthChange`. `computeHealthReport` already bundles trajectory + hot_modules (recurrence) + promotions in one `HealthReport`; `detectHealthChange` is added because the digest's anti-shrug property ("X is *now* a hot module", "trend worsened *since* the prior run") is a cross-snapshot delta that only `detectHealthChange` computes — `computeHealthReport`'s trajectory carries only the absolute/within-snapshot direction. Export-narrow, widen-on-demand: adding to an exports map later is additive; removing is breaking.
- **Two entries, not one barrel:** isolates the import graphs (importing the validator pulls only `req-frontmatter`'s deps; importing proof-core pulls only `proof-health`'s), directly serving the central fs-leak risk. Also pre-shapes the deferred `@anatomia/req-schema` + `@anatomia/proof-core` package split.

**Extraction set may grow — the guard stays strict (non-negotiable).** This plan assumes the two extractions fully purify the barrels. If the fs-free guard (see Testing) lights up because `computeHealthReport`/`detectHealthChange` transitively pull a different fs-bound helper not spotted here, the answer is to **extract that leaf too** — never weaken the denylist. Flag the growth in the build report; the guard remaining strict is the invariant, not the extraction count.

Consumer-side wiring (AnaWeb importing the package) is out of scope.

## Output Mockups

This work changes no CLI command output. The user-visible artifact is the published package surface. An external ESM + TypeScript consumer (AnaWeb) imports:

```ts
// REQ validation — single source of truth, identical to `ana req validate`
import {
  validateReqContent,
  PRIORITY_VALUES,
  STATUS_VALUES,
  RESOLUTION_VALUES,
  canonicalizeEnumValue,
  KNOWN_REQ_KEYS,
} from 'anatomia-cli/req-schema';

const verdict = validateReqContent(fileContent, 'REQ-foo'); // string | null

// Proof-health derivers for the Stage-1 memory digest
import {
  computeHealthReport,
  computeChainHealth,
  computeFirstPassRate,
  detectHealthChange,
  type HealthReport,
  type HealthChange,
} from 'anatomia-cli/proof-core';

const report: HealthReport = computeHealthReport(chain);
```

Neither import may transitively pull `node:fs`/`node:path`/`glob`/`commander`/`ora`/`web-tree-sitter`/`anatrace-core`/`chalk` into a serverless bundle. Deep imports (`anatomia-cli/dist/whatever`) are gated by the exports map — intentional narrowing.

## File Changes

Verified current state of every path below (via reads + grep this session).

### src/utils/req-validate.ts (create)
**What changes:** New pure module. Holds the relocated `validateReqContent` (exported) plus the three helpers it needs — `KNOWN_REQ_KEYS`, `REQUIRED_REQ_SECTIONS`, `extractReqSection` (private). Imports `parseRequirement`, `canonicalizeEnumValue`, `PRIORITY_VALUES`, `STATUS_VALUES`, `RESOLUTION_VALUES` from `./req-frontmatter.js`.
**Pattern to follow:** Move the code verbatim from `artifact-validators.ts` (lines ~298–465). Do not alter any verdict string — the returned messages are the contract.
**Why:** `validateReqContent` cannot be exported from `artifact-validators.ts` without dragging `fs`/`path` into a consumer bundle. This is the leaf.

### src/utils/proof-health-fs.ts (create)
**What changes:** New module holding the relocated `resolveFindingPaths` (the sole fs consumer). Imports `node:fs`, `node:path`, `glob`, and whatever finding/type it references.
**Pattern to follow:** Move `resolveFindingPaths` (proof-health.ts ~lines 845–893) verbatim, keeping its JSDoc and the `globCache` param.
**Why:** Isolates the only impure function so `proof-health.ts` can shed its node-builtin imports.

### src/shared/req-schema.ts (create)
**What changes:** Re-export-only barrel. Re-exports `validateReqContent` (from `../utils/req-validate.js`) and `PRIORITY_VALUES`, `STATUS_VALUES`, `RESOLUTION_VALUES`, `canonicalizeEnumValue`, `KNOWN_REQ_KEYS` (from their pure homes). No logic.
**Pattern to follow:** Named re-exports only (`export { ... } from '...';`). Use `export type { ... }` for any type-only names.
**Why:** The public entry point for REQ validation — the exact set AC2 enumerates.

### src/shared/proof-core.ts (create)
**What changes:** Re-export-only barrel. Re-exports the quartet `computeHealthReport`, `computeChainHealth`, `computeFirstPassRate`, `detectHealthChange` from `../utils/proof-health.js`, plus `export type` for `HealthReport`, `TrajectoryData`, `HotModule`, `PromotionCandidate`, `PromotionEffectiveness`, `VerificationStats`, `PipelineStats`, `HealthChange` (from `../types/proof.js`) and `ChainHealth` (from `../utils/proof-health.js`).
**Pattern to follow:** Named re-exports + `export type` re-exports.
**Why:** The public entry point for the Stage-1 digest's proof-health derivers. Must NOT re-export `resolveFindingPaths` or anything fs-bound.

### src/utils/proof-health.ts (modify)
**What changes:** Remove `resolveFindingPaths` and the now-unused `import * as fs from 'node:fs'`, `import * as path from 'node:path'`, `import { globSync } from 'glob'`. Keep every compute function.
**Pattern to follow:** After removal, the top of the file should import only the `type`-level names from `../types/proof.js`. Confirm no remaining `fs.`/`path.`/`globSync` references.
**Why:** Makes the module genuinely pure so `proof-core` cannot leak fs.

### src/utils/proofSummary.ts (modify)
**What changes:** The re-export line (~line 29) currently pulls `resolveFindingPaths` from `./proof-health.js`. Split it: keep the compute fns re-exported from `./proof-health.js`, re-export `resolveFindingPaths` from `./proof-health-fs.js`. Also update the direct `import { computeChainHealth } from './proof-health.js'` (~line 14) only if needed (it stays — computeChainHealth remains in proof-health.ts).
**Pattern to follow:** Preserve the existing re-export hub shape so downstream consumers see no change.
**Why:** Keeps zero-churn for `doctor.ts`, `work.ts`, `proof.ts`, `work-proof.ts`, which import these through the hub.

### src/commands/artifact-validators.ts (modify)
**What changes:** Delete `validateReqContent`, `KNOWN_REQ_KEYS`, `REQUIRED_REQ_SECTIONS`, `extractReqSection`. Delete the now-unused `req-frontmatter` import block (lines ~14–20 — every name it imports is used only inside `validateReqContent`, verified). Add `import { validateReqContent } from '../utils/req-validate.js'`. `validateReqFormat` stays and calls the imported core.
**Pattern to follow:** `validateReqFormat` is unchanged except its dependency now comes via import.
**Why:** The fs wrapper stays at the command layer; the pure core moves to the leaf.

### src/commands/req-state.ts (modify)
**What changes:** Update the import (~line 13) of `validateReqContent` from `./artifact-validators.js` to `../utils/req-validate.js`.
**Why:** Import directly from the new home rather than through the fs-bound module.

### packages/cli/package.json (modify)
**What changes:** Add an `exports` map (root `.` unchanged behavior + two sub-paths). Leave `bin`, `main`, `files` untouched. **Do not bump `version`** — the release is separate work (see Constraints).
**Pattern to follow:** See Build Brief for the exact map. `types` MUST precede `import` in every subpath.
**Why:** Publishes the surface; the root entry keeps `ana` running identically.

### packages/cli/tsup.config.ts (modify)
**What changes:** Extend `entry` from `['src/index.ts']` to `['src/index.ts', 'src/shared/req-schema.ts', 'src/shared/proof-core.ts']`. Add `dts: true` so each entry emits a `.d.ts`.
**Why:** Multi-entry output + type declarations for consumers (AC4). Scope said no tsup config exists — it does; extend it.

### tests/utils/proof-health.test.ts (modify)
**What changes:** Update the `resolveFindingPaths` import (line ~12) to come from `../../src/utils/proof-health-fs.js`. All existing assertions stay.
**Why:** Follows the relocation; proves the move is behavior-preserving (AC6).

### tests/shared/pure-entries.test.ts (create)
**What changes:** The new surface test — fs-free guard + surface lock + exports-map ordering. See Testing Strategy.
**Why:** Locks the surface so it cannot silently drift or leak fs (AC5).

## Acceptance Criteria

Copied from scope (AC1–AC6), plus implementation-specific criteria:

- [ ] **AC1:** `anatomia-cli` ships a typed `exports` map — root `.` (→ `./dist/index.js`, unchanged) plus a pure sub-path for REQ validation. CLI still builds; all existing tests pass; `ana` runs identically; `bin.ana` unchanged.
- [ ] **AC2:** `validateReqContent` + `PRIORITY_VALUES`, `STATUS_VALUES`, `RESOLUTION_VALUES`, `canonicalizeEnumValue`, `KNOWN_REQ_KEYS` (and the verdict/error strings `validateReqContent` returns) are importable from `anatomia-cli/req-schema` by an ESM + TS consumer, and that entry is fs-free (no transitive `fs`/`path`/tree-sitter/commander/ora).
- [ ] **AC3:** `computeHealthReport`, `computeChainHealth`, `computeFirstPassRate`, `detectHealthChange` are importable from `anatomia-cli/proof-core` and that entry is fs-free. `resolveFindingPaths`/`generateProofSummary`/anything using `readFileSync`/`existsSync` is NOT in that entry.
- [ ] **AC4:** tsup emits a `.d.ts` for each entry; types resolve for a consumer (the surface test uses the exports typed, covered by `typecheck:tests`; the exports-map `types` condition precedes `import` in every subpath).
- [ ] **AC5:** a test locks the surface — fails if a pure entry transitively imports a node-only builtin (fs-leak guard), and asserts the exported function/const set + representative `validateReqContent` verdicts.
- [ ] **AC6:** pure refactor — no CLI command output changes; relocated functions produce identical verdicts (existing `req` + `proof-health` tests green; the CLI imports the relocated cores).
- [ ] **AC6 (blast-radius, mechanical):** grep confirms no direct importers of `resolveFindingPaths` or `validateReqContent`/the moved req helpers remain outside the re-export hub (`proofSummary.ts`) / the fs wrapper (`artifact-validators.ts`) / their new home modules. Makes AC6 provable, not asserted.
- [ ] New: `pnpm build` succeeds; `pnpm typecheck` and `pnpm typecheck:tests` pass; `pnpm lint` clean.
- [ ] New: full test suite green with no net loss (existing count preserved; new surface test added).

## Testing Strategy

- **Surface lock (`tests/shared/pure-entries.test.ts`):** import both barrels; assert `req-schema` exports exactly the expected six names and `proof-core` exports exactly the expected four function names (locks against silent drift); assert `proof-core` does NOT export `resolveFindingPaths`. Assert representative `validateReqContent` verdicts: unknown field → contains `Unknown frontmatter field`; missing frontmatter → contains `Missing frontmatter`; and `computeHealthReport({ entries: [] }).runs === 0` with a `trajectory` present.
- **fs-free guard (same file):** a build-independent static import-graph crawler. Start from each barrel's source; recursively follow *relative value* imports (resolve `.js`→`.ts`), skipping `import type`/`export type` lines (erased at runtime). Collect every bare/`node:` specifier reached as a value import. Assert the reachable set contains NONE of: `node:fs`, `fs`, `node:path`, `path`, `glob`, `commander`, `ora`, `web-tree-sitter`, `anatrace-core`, `chalk`. `yaml` is allowed (pure JS, isomorphic). **If this lights up, extract the offending leaf — do not add it to the allow-set.**
- **Exports-map ordering (same file):** parse `package.json`; for each of `./req-schema` and `./proof-core`, assert `types` key exists, points at a `.d.ts`, and precedes `import` in property order.
- **Regression (existing):** `tests/utils/proof-health.test.ts` (with updated import) and `tests/commands/req.test.ts` must stay green — proves the relocations are behavior-preserving.
- **Edge cases:** empty chain (`runs === 0`); archived-without-resolution verdict unchanged; unknown-key verdict unchanged; the guard must catch a deliberately-injected `import * as fs from 'node:fs'` into a barrel (sanity-check the guard actually fails when it should — a one-off manual check, not a committed test).

## Dependencies

None. All target code exists and is read this session. No new npm packages (tsup `dts` is built-in; `web-tree-sitter`/`glob` already present).

## Constraints

- **No `version` bump in this work item.** The published surface change means the eventual release is a **minor** bump (1.4.0), not a patch — note for whoever cuts the release. `files: ["dist"]` already publishes new dist entries; no `files` change needed.
- **Backward compatibility:** root `.` entry, `bin`, and `main` must resolve to `./dist/index.js` exactly as today. `ana` behavior is byte-identical.
- **The exports map gates deep imports** — a deliberate narrowing. Acceptable: no library consumers exist yet.
- **Do not grow `proofSummary.ts`** (flagged oversized growth-hotspot) — extract outward, as done here.
- **No verdict-string edits.** `validateReqContent`'s returned messages are the surface contract; relocate verbatim.

## Gotchas

- **`.js` extensions on all relative imports** (ESM runtime requirement) — new modules and barrels included. Omitting them compiles but crashes at runtime.
- **`import type` for type-only names** — the barrels re-export types with `export type`, and the fs-free crawler must skip `import type`/`export type` lines or it will false-positive on type-only imports of bare modules.
- **exports-map condition ordering** — `types` before `import` in every subpath, or consumer typechecking silently breaks.
- **After removing fs imports from `proof-health.ts`**, run lint — an unused `node:fs`/`glob` import left behind fails the build; a *missing* one that's still referenced fails typecheck. Grep for `fs.`/`path.`/`globSync` in the file after the move.
- **`artifact-validators.ts` req-frontmatter import block** becomes fully unused after the move (verified — every imported name is used only inside `validateReqContent`). Remove it, or lint flags unused imports.
- **The extraction set may grow.** If the fs-free guard reveals `computeHealthReport`/`detectHealthChange` transitively pull an unspotted fs-bound helper, extract that leaf too and note it in the build report. Never relax the denylist.

## Build Brief

### Rules That Apply
- All relative imports end in `.js`; built-ins use the `node:` prefix. tsup emits ESM — missing `.js` crashes at runtime.
- `import type` / `export type` for type-only names, separate from value imports.
- Named exports only — no default exports.
- Explicit return types on all exported functions; exported functions need `@param`/`@returns` JSDoc (eslint enforces — pre-commit rejects missing tags). The relocated functions already carry JSDoc; preserve it.
- Engine/util files carry zero CLI deps (no chalk/ora/commander) — the pure cores and barrels must stay clean.
- Move code **verbatim** — do not "improve" verdict strings or logic during relocation. This is a pure refactor; identical output is the whole point.

### Co-change partners (blast-radius awareness — from `ana proof context`)
- `artifact-validators.ts` changes together with `proof.ts`, `work.ts`, `types/proof.ts` (top 3 of 22 work items) and is imported by `plan.ts`. It imports `types/contract.ts`, `utils/validators.ts`, `utils/verdict.ts` — those stay put; only the req-validation core leaves. Don't touch `plan.ts` (it uses the *other* validators).
- `proof-health.ts` is imported only by `proofSummary.ts` (the hub) and imports only `types/proof.js`. That's why the fs split is low-blast — but verify no NEW direct importer of the moved symbols slipped in (the blast-radius AC).

### Pattern Extracts

Relocate verbatim — `src/commands/artifact-validators.ts:298–320` (the helpers that move with `validateReqContent`):
```ts
const KNOWN_REQ_KEYS = new Set([
  'req', 'title', 'priority', 'status', 'created', 'source', 'appetite', 'claimed_by', 'resolution',
]);

const REQUIRED_REQ_SECTIONS: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: 'Problem', aliases: ['Problem', 'Disease'] },
  { canonical: 'Evidence', aliases: ['Evidence', 'Why This Matters'] },
  { canonical: 'Done Looks Like', aliases: ['Done Looks Like', 'What to Build'] },
];

function extractReqSection(body: string, names: string[]): string | null { /* ...verbatim... */ }
```

`req-frontmatter.ts` public names the barrel/core rely on (all pure, `yaml`-only):
```ts
export const PRIORITY_VALUES = ['critical', 'high', 'medium', 'low', 'unset'] as const;
export const STATUS_VALUES = ['open', 'claimed', 'archived'] as const;
export const RESOLUTION_VALUES = ['completed', 'rejected'] as const;
export function canonicalizeEnumValue(value: unknown): string { /* ... */ }
export function parseRequirement(content: string): ParsedRequirement { /* ... */ }
```

Exact `exports` map to add to `packages/cli/package.json` (order matters — `types` first):
```json
"exports": {
  ".": {
    "types": "./dist/index.d.ts",
    "import": "./dist/index.js"
  },
  "./req-schema": {
    "types": "./dist/shared/req-schema.d.ts",
    "import": "./dist/shared/req-schema.js"
  },
  "./proof-core": {
    "types": "./dist/shared/proof-core.d.ts",
    "import": "./dist/shared/proof-core.js"
  }
},
```

tsup.config.ts target:
```ts
export default defineConfig({
  entry: ['src/index.ts', 'src/shared/req-schema.ts', 'src/shared/proof-core.ts'],
  format: ['esm'],
  target: 'node22',
  shims: true,
  clean: true,
  dts: true,
});
```

Valid-req fixture pattern to reuse in the surface test (`tests/commands/req.test.ts:26–63`) — `reqFile(frontmatter, body?)` + `VALID_FM`. Reuse this shape to build content for `validateReqContent` verdicts.

### Proof Context
- `src/commands/artifact-validators.ts` — active findings are about *other* validators (`validatePlanFormat` bullet detection; the `**ACn**` bold regex) — **not** the req path being moved. A prior build concern documents that `validateReqContent(content, stem)` was deliberately extracted as the content core so `req list` reuses one implementation — this work continues that trajectory to an external consumer. No finding blocks the move.
- `src/utils/proof-health.ts` — one active finding (`decompose-proof-summary-C2`): the file is 893 lines, above comfort threshold. Splitting `resolveFindingPaths` out reduces it slightly; do not otherwise grow it.
- No active proof findings touch `req-frontmatter.ts`, `proofSummary.ts`'s re-export hub line, or the new files.

### Checkpoint Commands
Surface = `cli`. Use the cli-surface test command for focused checkpoints, `commands.test` for the final baseline.
- After the req-validate extraction: `(cd packages/cli && pnpm vitest run tests/commands/req.test.ts)` — Expected: all existing req tests green.
- After the proof-health split: `(cd packages/cli && pnpm vitest run tests/utils/proof-health.test.ts)` — Expected: all existing proof-health tests green (with updated import).
- After barrels + exports + tsup: `(cd packages/cli && pnpm run build)` — Expected: build succeeds; `dist/shared/req-schema.js` + `.d.ts` and `dist/shared/proof-core.js` + `.d.ts` emitted.
- After all changes: `pnpm run test -- --run` — Expected: prior count + new surface-test cases, all green.
- Types: `(cd packages/cli && pnpm run typecheck && pnpm run typecheck:tests)`. Lint: `(cd packages/cli && pnpm run lint)`.

### Build Baseline
Run `commands.test` (`pnpm run test -- --run`) and record exact counts before starting. Regression focus: `tests/commands/req.test.ts` and `tests/utils/proof-health.test.ts` are the two suites exercising the relocated code — they must stay green with zero assertion changes (only the one import path update in proof-health.test.ts). The new `tests/shared/pure-entries.test.ts` adds cases; net test count must not drop.
