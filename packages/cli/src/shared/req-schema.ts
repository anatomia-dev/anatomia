/**
 * Published entry surface: REQ validation.
 *
 * Re-export-only barrel — the single source of truth for requirement validation,
 * identical to what `ana req validate` runs. Everything re-exported here is pure
 * and fs-free (the import graph reaches only `req-validate` + `req-frontmatter`,
 * whose sole dependency is `yaml`). Consumers import from `anatomia-cli/req-schema`.
 *
 * The exported set is locked by tests/shared/pure-entries.test.ts — adding or
 * removing a name is a deliberate surface change.
 */

export { validateReqContent, KNOWN_REQ_KEYS } from '../utils/req-validate.js';
export {
  PRIORITY_VALUES,
  STATUS_VALUES,
  RESOLUTION_VALUES,
  canonicalizeEnumValue,
} from '../utils/req-frontmatter.js';
