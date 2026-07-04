# Scope: Enforce a CHANGELOG entry at PR time — the changelog gate

**Created by:** Ana
**Date:** 2026-07-03
**Requirement:** REQ-changelog-discipline

## Intent

Make a behavior-changing PR un-mergeable without either a `[Unreleased]` CHANGELOG
addition or an explicit opt-out. Today the only mechanical check lives in
`release.yml` and fires at tag time — it verifies an entry *exists for the version
being cut*, which last-minute archaeology satisfies. The result: the 1.3.0 cut
excavated 490 commits / 25 proofs into an empty `[Unreleased]`, shipping weeks
late, and the failure recurred the *next* cycle (`requirements-contract`, a
user-facing feature, merged with `[Unreleased]` still empty).

Move entry authorship to merge time — when the knowledge of *what changed and why*
is at its peak — and enforce it mechanically rather than by convention. A convention
here is exactly the thing nobody follows: conventional-commits sits at 0.02 adoption
in this repo's history.

**Boundary (founder decision, 2026-07-03):** this is a **dogfood / repo-process**
change. It governs Anatomia's own release discipline via our CI. It is explicitly
NOT a product feature — nothing ships to customers, no template or product Build
agent changes. Teaching the pipeline Build agent to author entries is a separate,
larger product decision (see Rejected Approaches) and is out of scope.

## Complexity Assessment
- **Kind:** chore
- **Size:** small
- **Surface:** cross-surface
- **Note:** repo infrastructure in `.github/` — touches neither product surface
- **Files affected:**
  - Modified: `.github/workflows/test.yml` — add a `changelog` job (pull_request-only)
  - New: a short CONTRIBUTING/deployment-skill note documenting the convention + the `Changelog: skip` trailer
  - Possibly modified: `.ana/skills/deployment/SKILL.md` (dogfood) — record the gate as a rule
- **Blast radius:** Contained. CI-only. No product code, no templates, no agent bodies,
  no `pr.ts`. Cannot affect any customer. The only people it gates are this repo's
  contributors. Risk is a false-positive block on a legitimate refactor PR — handled
  by the opt-out trailer.
- **Estimated effort:** ~half a day (within the requirement's "a day" appetite)
- **Multi-phase:** no

## Approach

Add a **mechanical PR-time backstop** that mirrors the two checks this repo already
trusts: the grep-gate in `release.yml` and the path skip-block in the husky
pre-commit hook. Same shape — a bash gate that inspects the diff and exits non-zero.

Strategy, not implementation:
- **CI is the enforcement, not an agent instruction.** Per "verified over trusted,"
  the gate lives in the engine of our CI where it can't be ignored — not in a prompt
  that requests good behavior. Whoever drives the PR (human or pipeline agent) writes
  the entry to turn CI green; the backstop is indifferent to who.
- **Behavior signal = `packages/cli/src/**` changed.** Tests are cleanly separated
  (`packages/cli/tests/`, zero `.test.ts` under `src/`), so a `src/**` diff is a
  clean "behavior changed" signal. Docs-only (`*.md`), test-only (`tests/**`), and
  website-only (`website/**`) changes are naturally excluded and must never be gated.
- **Requirement satisfied = a `[Unreleased]` addition.** The gate passes when the PR
  diff adds a line under the `## [Unreleased]` heading of `CHANGELOG.md` (a diff, not
  merely the section existing — the section always exists).
- **Opt-out = a `Changelog: skip` commit trailer** (checkable from `git log base..head`).
  Chosen over a PR label because it (a) needs no change to `ana pr create`, which
  today cannot attach labels; (b) is the only opt-out that also covers direct commits;
  (c) is visible in git history. A pure refactor or a revert legitimately uses it.
- **PR-only.** The job gates `pull_request` events. Blocking on `push: main` is
  pointless — the merge already happened. Direct-commit coverage rests on the trailer
  convention + the CI backstop on the eventual PR; no new local hook (founder decision).

## Acceptance Criteria
- AC1: A PR whose diff includes a non-test file under `packages/cli/src/**` and no
  `[Unreleased]` CHANGELOG addition **fails** the new CI check.
- AC2: The same PR **passes** when it adds a line under `## [Unreleased]` in `CHANGELOG.md`.
- AC3: The same PR **passes** when any commit in the PR carries a `Changelog: skip`
  trailer (or agreed equivalent), with no CHANGELOG change.
- AC4: A PR touching only `*.md`, only `packages/cli/tests/**`, or only `website/**`
  does **not** trigger the check (passes without a CHANGELOG entry).
- AC5: The check runs on `pull_request` events only; it does not block `push: main`.
- AC6: The convention and the opt-out trailer are documented where contributors will
  find them (CONTRIBUTING and/or the deployment skill).

## Edge Cases & Risks
- **Refactor / revert with no user-visible change** → false-positive block. Intended;
  the `Changelog: skip` trailer is the release valve. Document this as the trailer's
  primary use.
- **Premature / speculative entries.** Git history shows real thrash here
  (`e537ee73 remove premature [Unreleased] entry`, `9c787fa2 restore [Unreleased] note`).
  The gate only requires *an addition at PR time*; the team retains full freedom to
  edit or remove entries before the cut. The gate must not lock entries.
- **Detecting a `[Unreleased]` *addition* vs the section merely existing.** Naive
  `grep '[Unreleased]'` on the file always passes. The check must inspect the PR diff
  (added lines within the Unreleased block), not the file's static content. This is
  the one non-trivial bit of the implementation — Plan should design it deliberately.
- **Shallow checkout.** Diffing base..head needs full history; `test.yml` already sets
  `fetch-depth: 0`, so this is available — Plan should confirm the new job inherits it.
- **`push: main` fast-path.** `test.yml` runs on both `push` and `pull_request`; the
  new job must be guarded (`if: github.event_name == 'pull_request'`) so it doesn't
  fire post-merge.
- **Trailer scope.** A trailer on *any* commit in the range opts the whole PR out.
  Acceptable (matches how contributors think), but Plan should state it explicitly.

## Rejected Approaches
- **Changesets** (REQ lead). Heavy monorepo tooling that brings automated versioning —
  which the requirement explicitly excludes ("Not automated versioning or automated
  releases"). Net-new dependency for a problem a 20-line CI gate solves.
- **Agent-instruction-only** (REQ lead). Teaching the Build agent to author entries,
  with no CI gate. This is a prompt, not enforcement — it repeats the conventional-commits
  failure mode. Kept only as an optional *convenience* layer, and even that is deferred
  (below) because it can't be done durably without a product-shipping template edit.
- **Push changelog-authoring into the product Build agent / templates.** Deferred as a
  separate product decision. The dogfood Build agent (`.claude/agents/ana-build.md`) is
  overwritten from `templates/` on re-init, so durable teaching means editing the
  product template — which imposes a Keep-a-Changelog convention on every customer,
  many of whom keep no CHANGELOG. Violates "every product change must work for all
  customers." Not this requirement.
- **PR label opt-out** (REQ lead). Rejected in favor of the commit trailer: labels
  require a `pr.ts` change (no `--label` today), don't cover direct commits, and aren't
  visible in git history.
- **New pre-push hook for direct commits** (founder decision). Deferred. The trailer +
  CI backstop cover the realistic paths; a hook is `--no-verify`-skippable and adds a
  surface for marginal benefit given the repo's PR-based workflow.

## Open Questions
- Exact opt-out syntax: `Changelog: skip` trailer only, or also honor `[skip changelog]`
  in the PR title? (Leaning trailer-only for a single, git-visible mechanism.)
- Should the gate also accept a CHANGELOG edit *outside* `[Unreleased]` (e.g. fixing a
  past entry) as satisfying it, or strictly require an `[Unreleased]` addition?
  (Leaning strict — the point is accumulating *unreleased* notes.)

## Exploration Findings

### Patterns Discovered
- `.github/workflows/release.yml` (lines ~49–58): "Verify CHANGELOG has entry for this
  version" — the existing grep-gate. Structural template for a bash CI gate that exits
  non-zero. Note: this is tag-time and stays as-is; the new gate is its per-PR sibling.
- `.github/workflows/test.yml`: runs on `push: [main]` and `pull_request: [main]`, both
  with `paths-ignore: ['.ana/**', '.claude/**']`; `fetch-depth: 0` on checkout. Has a
  separate `website` job (confirms website is independent of the CLI CHANGELOG).
- `.husky/pre-commit` skip-block: `STAGED_FILES | grep -v '^\.ana/' | grep -v '^\.claude/'
  | grep -v '^website/'` → the precise "is this behavior code" detection logic, already
  written and trusted in this repo. The CI gate's path filter is the same idea.

### Constraints Discovered
- [OBSERVED] `CHANGELOG.md` header scopes to "anatomia-cli" only — website changes never
  belong in it. Confirms the website-exclusion AC.
- [TYPE-VERIFIED] `packages/cli/src/commands/pr.ts:354` — `createPr` calls `gh pr create`
  with no `--label`. Any label-based opt-out would require changing this. (Reason the
  scope chose a trailer.)
- [OBSERVED] 0 `.test.ts` files under `packages/cli/src` — tests live in
  `packages/cli/tests/`. Makes `packages/cli/src/**` a clean behavior signal.

### Test Infrastructure
- CI itself is the artifact under change; the "test" is a workflow that must behave
  correctly across four PR shapes (behavior-no-entry, behavior-with-entry, opt-out,
  excluded-paths-only). Plan should decide how to validate a workflow change —
  likely a documented manual matrix on a throwaway branch, since CI logic isn't
  unit-testable in vitest. Note the repo's "test count must not decrease" constraint:
  this change adds no product code, so no vitest coverage regression is expected.

## For AnaPlan

### Structural Analog
`.github/workflows/release.yml` — the "Verify CHANGELOG has entry for this version"
step. Same shape as the new gate: a bash step that inspects CHANGELOG state and exits
non-zero on failure. The new gate differs in trigger (pull_request vs tag) and in
subject (a diff-addition under `[Unreleased]` vs an entry for the cut version).

### Functional Analog
`.husky/pre-commit` skip-block — same *domain* (decide whether a changeset is
behavior code worth gating) in a different *shape* (local git hook, per-commit). Reuse
its path-exclusion logic conceptually for the CI path filter.

### Relevant Code Paths
- `.github/workflows/test.yml` — where the new `changelog` job goes.
- `.github/workflows/release.yml` — the tag-time check to mirror (and leave intact).
- `CHANGELOG.md` — target file; note the `## [Unreleased]` heading is the anchor.
- `packages/cli/src/commands/pr.ts` — confirms no label support (informs opt-out choice).

### Patterns to Follow
- Mirror `release.yml`'s bash-gate idiom for the check body.
- Use GitHub's job-level `if: github.event_name == 'pull_request'` guard rather than a
  separate workflow file — keeps the check beside the existing CI.
- Diff against the PR base with the already-configured `fetch-depth: 0`.

### Known Gotchas
- A static `grep [Unreleased] CHANGELOG.md` is a false pass — the section always exists.
  The gate must detect an *added line within* the Unreleased block from the PR diff.
- Don't let the gate fire on `push: main` — guard the job.
- `paths-ignore` at the workflow level already drops `.ana/**` / `.claude/**`; the new
  job's own path logic only needs to distinguish `packages/cli/src/**` (non-test) from
  docs/test/website.

### Things to Investigate
- The cleanest mechanism to assert "a line was added under `## [Unreleased]`" in a diff
  (e.g. `git diff base..head -- CHANGELOG.md` parsed for added lines above the next
  `## [` heading) — a design-judgment call, not a lookup.
- Whether to express the whole gate inline in `test.yml` or as a small committed script
  in the repo that CI invokes (readability/testability tradeoff).
