/**
 * Published entry surface: proof-health derivers.
 *
 * Re-export-only barrel for the pure proof-health computations the Stage-1 memory
 * digest needs. Everything re-exported here is pure and fs-free (the import graph
 * reaches only `proof-health` + `types/proof`, both node-builtin-free after the
 * fs edge was split into `proof-health-fs`). Consumers import from
 * `anatomia-cli/proof-core`.
 *
 * The exported function set is locked to exactly four names by
 * tests/shared/pure-entries.test.ts; the fs-bound `resolveFindingPaths` is
 * deliberately NOT re-exported here.
 */

export {
  computeHealthReport,
  computeChainHealth,
  computeFirstPassRate,
  detectHealthChange,
} from '../utils/proof-health.js';

export type { ChainHealth } from '../utils/proof-health.js';
export type {
  HealthReport,
  TrajectoryData,
  HotModule,
  PromotionCandidate,
  PromotionEffectiveness,
  VerificationStats,
  PipelineStats,
  HealthChange,
} from '../types/proof.js';
