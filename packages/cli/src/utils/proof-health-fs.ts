/**
 * File-system edge of proof-health.
 *
 * Holds the only fs/path/glob consumer that used to live in the (now pure)
 * `./proof-health.js` leaf. Isolating it here lets `proof-health.ts` shed its
 * `node:fs`/`node:path`/`glob` imports so the `proof-core` published entry stays
 * serverless-safe. Nothing in the pure barrel re-exports from this module.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { globSync } from 'glob';

/**
 * Resolve finding/build-concern file fields from basenames to full paths.
 *
 * For each item where `file` is non-null and contains no `/`, finds matching
 * modules using path-boundary check (`module.endsWith('/' + file)`). If exactly
 * one match, replaces `file` with the full path. Mutates in place.
 *
 * Idempotent — files that already exist at their declared path (relative to
 * `projectRoot`) are skipped. Files that don't exist — whether bare basenames
 * or partial monorepo paths — enter the resolution chain.
 *
 * @param items - Array of objects with a `file` field (findings or build_concerns)
 * @param modules - Array of full relative paths from modules_touched
 * @param projectRoot - Project root for existence checks and glob fallback
 * @param globCache - Optional shared cache to avoid redundant globSync calls across invocations
 * @returns void (mutates items in place)
 */
export function resolveFindingPaths(
  items: Array<{ file: string | null }>,
  modules: string[],
  projectRoot: string,
  globCache: Map<string, string[]> = new Map(),
): void {
  for (const item of items) {
    if (!item.file) continue;
    if (fs.existsSync(path.join(projectRoot, item.file))) continue;

    const basename = item.file;
    const matches = modules.filter(m => m === basename || m.endsWith('/' + basename));

    if (matches.length === 1) {
      item.file = matches[0]!;
    } else {
      // Glob fallback: search the project filesystem for an unambiguous match
      let globMatches = globCache.get(basename);
      if (globMatches === undefined) {
        globMatches = globSync('**/' + basename, {
          cwd: projectRoot,
          ignore: ['**/node_modules/**', '**/.ana/**'],
        }).map(p => p.replace(/\\/g, '/'));
        globCache.set(basename, globMatches);
      }
      if (globMatches.length === 1) {
        item.file = globMatches[0]!;
      }
    }
  }
}
