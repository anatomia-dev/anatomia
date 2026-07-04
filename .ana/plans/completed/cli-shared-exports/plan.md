# Plan: cli-shared-exports

**Branch:** feature/cli-shared-exports

## Phases

- Extract the pure req-validation and proof-health cores into fs-free modules and publish them as two typed sub-path entries (`anatomia-cli/req-schema`, `anatomia-cli/proof-core`) via a `package.json` exports map — a pure refactor, no CLI behavior change.
  - Spec: spec.md
