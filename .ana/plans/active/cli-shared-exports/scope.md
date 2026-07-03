# Scope: CLI shared exports — a published, fs-free entry surface for pure domain logic

**Created by:** Ana
**Date:** 2026-07-03

## Intent

AnaWeb (the hosted product, separate private repo) needs to import anatomia-cli's REQ validator and proof-health derivers as a **single source of truth** instead of forking them. The fork already exists and is already drifting: anaweb has `validateRequirement(filename, content)` while the CLI's real function is `validateReqContent(content, stem)`. Per decision D20 (`MINTED_ROADMAPS/anatomia/18-anaweb-reframed.md`), the fix is to expose the pure logic from the CLI so:
- **D13 parity is guaranteed by construction** — AnaWeb's requirement validation cannot diverge from `ana req validate`, because it *is* `ana req validate` (the same imported function).
- **AnaWeb's Stage-1 memory digest can reuse the CLI's own proof-health computations** rather than re-deriving (and mis-deriving) them.

This work item unblocks AnaWeb Stage 1.

## Complexity Assessment

- **Kind:** feature
- **Size:** medium
- **Surface:** cli
- **Files affected:** `packages/cli/package.json` (add `exports` map), a tsup config for multi-entry output (none exists today), a new pure/fs-free barrel module (or two), likely a relocation of `validateReqContent` + its pure deps into an fs-free module, and a new export-surface test. Possibly minor import-path updates at existing call sites of any relocated function.
- **Blast radius:** the **published package surface** changes (a minor version bump at release). `artifact-validators.ts` co-changes with `proof.ts`, `work.ts`, `types/proof.ts` (22 work items historically) and is imported by `plan.ts` — a relocation must update those import edges. No runtime behavior change to any CLI command.
- **Estimated effort:** ~0.5–1.5 days of Build once designed; the design (the pure/fs boundary) is the real work.
- **Multi-phase:** no

## Approach

Give anatomia-cli a **public, typed, serverless-safe entry surface** for the pure domain logic a second consumer needs — starting with REQ validation and the pure proof-health derivers — without changing any CLI behavior.

The disease is not "the `exports` field is null." It's that **pure, reusable logic has no published entry point, so any second consumer must fork it** (and the fork drifts). The team already believes in this fix at the module level — `validateReqContent` was deliberately extracted as a content-based core so `req list` and off-branch git-ls-tree reads reuse one implementation. This scope generalizes that same move to an *external* consumer.

The elegant version removes duplication rather than adding a mapping: extract the pure logic into fs-free modules that both the CLI and the new export barrel import, then publish those barrels via `exports`. The constraint that makes this real work — not a one-line package edit — is that some target logic is entangled with `fs` (`proofSummary.ts`, `resolveFindingPaths`, and `artifact-validators.ts`'s fs-bound siblings). A pure entry must not transitively drag `fs`/`path`/tree-sitter/commander into a consumer's serverless build. So the boundary is: **pure derivations at the leaf, fs at the edges, and only the leaves are exported.**

Consumer-side wiring (AnaWeb importing the package) is **out of scope** — it's AnaWeb Stage-1/Stage-2 work in the other repo. This scope only makes the surface importable and publishable.

## Acceptance Criteria

- **AC1:** anatomia-cli ships a typed `exports` map with the existing root entry (`.` → `bin`/`main`, unchanged behavior) plus at least one **pure sub-path entry** for REQ validation. The CLI still builds and all existing tests pass; `ana` still runs identically.
- **AC2:** `validateReqContent` plus the vocabulary it needs (`PRIORITY_VALUES`, `STATUS_VALUES`, `RESOLUTION_VALUES`, `canonicalizeEnumValue`, `KNOWN_REQ_KEYS`, and the verdict/error strings) are importable from the published package by an external **ESM + TypeScript** consumer, and that entry is **fs-free** (no transitive `fs`/`path`/tree-sitter/commander/ora).
- **AC3:** the pure proof-health derivers AnaWeb's memory digest actually needs (the chain-derived health/recurrence/trajectory computations — e.g. `computeChainHealth`/`computeHealthReport`/`computeFirstPassRate`, final set decided in Plan) are importable from a pure entry and are fs-free. The fs-coupled functions (`resolveFindingPaths`, `generateProofSummary`, anything using `readFileSync`/`existsSync`) are **not** in that entry.
- **AC4:** tsup emits each entry with a `.d.ts`; a smoke import (or typecheck fixture) proves types resolve for a consumer under `moduleResolution: bundler`/`node16`.
- **AC5:** a test **locks the surface**: it fails if a pure entry begins transitively importing a node-only builtin (fs-leak guard), and it asserts the exported function set + representative verdicts so the surface cannot silently drift.
- **AC6:** the extraction is a pure refactor — no CLI command changes output; relocated functions produce identical verdicts (existing `req`/`proof` tests green, plus the CLI imports the relocated pure core).

## Edge Cases & Risks

- **The fs-leak is the central risk.** If `validateReqContent` (in `artifact-validators.ts`, which imports fs-bound `validators.ts`/`verdict.ts`/`contract.ts`) is exported in place, importing it may drag `fs` into a serverless bundle. Mitigation: relocate the pure core to a dedicated fs-free module; verify the transitive graph.
- **An `exports` map is a gate** — it blocks undeclared deep imports (`anatomia-cli/dist/whatever`). Safe here (a bin-only package with no existing library consumers), but note it: this is a deliberate narrowing of the surface.
- **ESM/types condition ordering footgun** — `types` must precede `import` in each subpath; wrong ordering silently breaks consumer typechecking.
- **Publishing surface change** → a minor bump (e.g. 1.4.0) at release. The release itself is separate work; this scope only prepares the surface. `files: ["dist"]` already publishes new dist entries.
- **`proofSummary.ts` is a repeatedly-flagged oversized growth-hotspot** (1285 lines, past comfort threshold). Do **not** add to it — extract outward.

## Rejected Approaches

- **A separate shared package** (`@anatomia/req-schema` / `@anatomia/proof-core`) depended on by both the CLI and AnaWeb. Cleaner long-term (no heavy-dep drag, independent versioning) and the eventual "right" shape — but heavier now (new package, publish pipeline, monorepo wiring) for a single first consumer. **Deferred, not rejected:** the pure-core extraction this scope performs makes that future split a trivial lift. Recommend sub-path exports now (minimal as makes logical sense).
- **AnaWeb keeps its fork + a CI fixture-parity test** that shells out to the real `ana req validate`. This keeps *two* implementations alive — the drift we're eliminating — so it's not a substitute for import-one-source. (A fixture-parity test on AnaWeb's side is fine as belt-and-suspenders, but it's AnaWeb's concern, not this scope's.)
- **Vendor/copy (status quo).** Rejected — it *is* the drift.

## Open Questions

- **Exact proof-health surface:** which derivers does AnaWeb's Stage-1 digest actually consume? Scope to that minimal set, not a broad dump — add later if needed.
- **Entry granularity:** one pure barrel (`anatomia-cli/shared`) vs two (`/req-schema`, `/proof-core`). Two = clearer separation; one = simpler. Plan's call.

## Exploration Findings

### Patterns Discovered
- `validateReqContent(content, stem)` already exists as a pure content-core (`artifact-validators.ts:373`), extracted so off-branch consumers (`req list`, git ls-tree mode) reuse one implementation — the exact pattern this scope extends to an external consumer (confirmed via `ana proof context`).
- The pure/fs boundary is explicit in `proof-health.ts`: `computeHealthReport`/`computeChainHealth`/`computeFirstPassRate`/`detectHealthChange` operate on parsed-chain objects (pure); `resolveFindingPaths` (`:863`) uses `fs.existsSync` (impure).
- `proofSummary.ts` is largely fs-coupled and already flagged as an oversized growth-hotspot — avoid, don't extend.

### Constraints Discovered
- [TYPE-VERIFIED] `validateReqContent(content: string, stem: string): string | null` (`artifact-validators.ts:373`) — pure; depends only on `req-frontmatter.ts` pure exports (`parseRequirement`, `canonicalizeEnumValue`, `*_VALUES`, `KNOWN_REQ_KEYS`).
- [OBSERVED] Build is tsup single-entry (`pnpm typecheck && rm -rf dist && tsup && cp -r templates dist/`); no `tsup.config` file exists — multi-entry output needs one.
- [OBSERVED] `package.json`: `exports: null`, `main`+`bin` → `./dist/index.js`, `files: ["dist"]` (new dist entries auto-publish), `type: module`.
- [OBSERVED] `artifact-validators.ts` imports fs-bound siblings (`validators.ts`, `verdict.ts`, `contract.ts` per proof context) — exporting it as-is risks dragging `fs`; the pure core likely needs relocation.

### Test Infrastructure
- Vitest. Existing: `tests/commands/req.test.ts` (validateReqContent behavior), `tests/commands/proof.test.ts`, `tests/engine/analyzers/proof-history.test.ts`. New: an export-surface test (fs-free guard + surface lock).

## For AnaPlan

### Structural Analog
**None in-repo** — zero packages here have an `exports` map; this is the first. Closest references: the existing tsup/`bin`/`main` single-entry build, and the already-extracted pure core `validateReqContent` (the pattern to generalize). Design the `exports` map fresh; don't expect a local template.

### Relevant Code Paths
- `packages/cli/src/commands/artifact-validators.ts` — `validateReqContent` / `validateReqFormat`.
- `packages/cli/src/utils/req-frontmatter.ts` — `parseRequirement`, `canonicalizeEnumValue`, `PRIORITY_VALUES`/`STATUS_VALUES`/`RESOLUTION_VALUES`, `KNOWN_REQ_KEYS`.
- `packages/cli/src/utils/proof-health.ts` — pure derivers (+ one fs function to keep out).
- `packages/cli/package.json`, the tsup build.

### Patterns to Follow
- The `validateReqContent` pure-core extraction — keep `fs` at the edges, pure derivations at the leaf, export only leaves.

### Known Gotchas
- `exports`-map `types`/`import` condition ordering.
- The pure barrel must not transitively import `fs`/node builtins.
- Don't grow `proofSummary.ts`.
- The `exports` map gates deep imports (acceptable — no library consumers exist yet).

### Things to Investigate
- The transitive import graph of the chosen exports — the fs-leak risk; relocate the pure core if it drags fs-bound siblings.
- The minimal proof-health surface AnaWeb's Stage-1 digest consumes.
- One pure barrel vs two.
