/**
 * Surface lock for the published pure entries (`anatomia-cli/req-schema` and
 * `anatomia-cli/proof-core`).
 *
 * Three guards, all build-independent (they read source, not dist):
 *  1. Surface lock — each barrel exports exactly its intended runtime name set,
 *     representative verdicts hold, and the fs-bound resolver stays out.
 *  2. fs-free guard — a static import-graph crawler proves neither barrel
 *     transitively reaches a node-only builtin or a CLI-only dependency. If this
 *     lights up, EXTRACT the offending leaf — do not widen the allow-set.
 *  3. exports-map ordering — the package.json `types` condition precedes `import`
 *     in every published subpath (or consumer typechecking silently breaks).
 *
 * Plus the AC6 provability checks: the fs wrapper still gives the same verdict,
 * and no code imports the moved symbols from their old homes.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { fileURLToPath } from 'node:url';

import * as reqSchema from '../../src/shared/req-schema.js';
import * as proofCore from '../../src/shared/proof-core.js';
import { validateReqFormat } from '../../src/commands/artifact-validators.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI_ROOT = path.resolve(here, '../..');
const SRC = path.join(CLI_ROOT, 'src');

// ── Static import-graph crawler ────────────────────────────────────────
// Denylist: no pure entry may transitively reach any of these as a *value*
// import. `yaml` (pure, isomorphic JS) is intentionally allowed.
const FORBIDDEN = [
  'node:fs', 'fs', 'node:path', 'path', 'glob',
  'commander', 'ora', 'web-tree-sitter', 'anatrace-core', 'chalk',
];

/**
 * Resolve a relative `.js` specifier to its `.ts` source path, if it exists.
 *
 * @param fromFile - The importing file's absolute path
 * @param spec - The import specifier (e.g. `../utils/req-validate.js`)
 * @returns The resolved absolute `.ts` path, or null when not a resolvable source
 */
function resolveRelative(fromFile: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base.replace(/\.js$/, '.ts'), base + '.ts', base];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

/**
 * Collect every bare/`node:` specifier reachable from an entry file via *value*
 * imports only. Statement-level `import type` / `export type` are erased at
 * runtime and skipped. The `[^;'"]` clause keeps a match from crossing a
 * side-effect import or statement boundary.
 *
 * @param entryFile - Absolute path of the barrel source to start from
 * @returns Sorted array of bare module specifiers reached as value imports
 */
function transitiveValueImports(entryFile: string): string[] {
  const reached = new Set<string>();
  const visited = new Set<string>();
  const stmt = /(?:^|\n)[ \t]*(?:import|export)\b(?:[ \t]+type\b)?[^;'"]*?from\s*['"]([^'"]+)['"]/g;
  // Statement-level type modifier detector (skip `import type` / `export type`).
  const typeStmt = /(?:^|\n)[ \t]*(?:import|export)[ \t]+type\b[^;'"]*?from\s*['"]([^'"]+)['"]/g;

  const walk = (file: string): void => {
    if (visited.has(file)) return;
    visited.add(file);
    const content = fs.readFileSync(file, 'utf-8');

    const typeSpecs = new Set<string>();
    let tm: RegExpExecArray | null;
    typeStmt.lastIndex = 0;
    while ((tm = typeStmt.exec(content)) !== null) {
      if (tm[1]) typeSpecs.add(tm[1]);
    }

    let m: RegExpExecArray | null;
    stmt.lastIndex = 0;
    while ((m = stmt.exec(content)) !== null) {
      const spec = m[1];
      if (!spec) continue;
      if (typeSpecs.has(spec)) continue; // type-only re-export/import — erased
      const resolved = resolveRelative(file, spec);
      if (resolved) {
        walk(resolved);
      } else if (!spec.startsWith('.')) {
        reached.add(spec);
      }
    }
  };

  walk(entryFile);
  return [...reached].sort();
}

const REQ_SCHEMA_SRC = path.join(SRC, 'shared/req-schema.ts');
const PROOF_CORE_SRC = path.join(SRC, 'shared/proof-core.ts');

// Representative content fixtures for verdict checks.
const UNKNOWN_FIELD_CONTENT = `---
req: REQ-foo
bogus: nope
---

## Problem
x
`;
const NO_FRONTMATTER_CONTENT = `# Just a document
No frontmatter block here.
`;

describe('req-schema published surface', () => {
  // @ana A004
  it('exports validateReqContent', () => {
    expect(typeof reqSchema.validateReqContent).toBe('function');
  });

  // @ana A018
  it('exports exactly the locked set of six runtime names', () => {
    const names = Object.keys(reqSchema).sort();
    expect(names).toEqual(
      [
        'KNOWN_REQ_KEYS',
        'PRIORITY_VALUES',
        'RESOLUTION_VALUES',
        'STATUS_VALUES',
        'canonicalizeEnumValue',
        'validateReqContent',
      ].sort(),
    );
    expect(names.length).toBe(6);
  });

  // @ana A005
  it('flags an unknown frontmatter field with the same message', () => {
    const verdict = reqSchema.validateReqContent(UNKNOWN_FIELD_CONTENT, 'REQ-foo');
    expect(verdict).toContain('Unknown frontmatter field');
  });

  // @ana A006
  it('flags missing frontmatter', () => {
    const verdict = reqSchema.validateReqContent(NO_FRONTMATTER_CONTENT, 'REQ-foo');
    expect(verdict).toContain('Missing frontmatter');
  });

  // @ana A007
  it('exports PRIORITY_VALUES listing the real vocabulary', () => {
    expect(reqSchema.PRIORITY_VALUES).toContain('critical');
  });

  // @ana A008
  it('is transitively fs-free (no forbidden value imports)', () => {
    const reached = transitiveValueImports(REQ_SCHEMA_SRC);
    for (const forbidden of FORBIDDEN) {
      expect(reached).not.toContain(forbidden);
    }
    // Positive sanity: the only bare dep it may reach is the pure `yaml`.
    expect(reached.every(s => s === 'yaml')).toBe(true);
  });
});

describe('proof-core published surface', () => {
  // @ana A009
  it('exports computeHealthReport', () => {
    expect(typeof proofCore.computeHealthReport).toBe('function');
  });

  // @ana A010
  it('exports detectHealthChange', () => {
    expect(typeof proofCore.detectHealthChange).toBe('function');
  });

  // @ana A019
  it('exports exactly the four locked function names', () => {
    const names = Object.keys(proofCore).sort();
    expect(names).toEqual(
      ['computeChainHealth', 'computeFirstPassRate', 'computeHealthReport', 'detectHealthChange'].sort(),
    );
    expect(names.length).toBe(4);
  });

  // @ana A013
  it('does not export the fs-bound resolveFindingPaths', () => {
    expect(Object.keys(proofCore)).not.toContain('resolveFindingPaths');
  });

  // @ana A011
  it('reports zero runs for an empty chain', () => {
    expect(proofCore.computeHealthReport({ entries: [] }).runs).toBe(0);
  });

  // @ana A012
  it('always carries a trajectory signal', () => {
    expect(proofCore.computeHealthReport({ entries: [] }).trajectory).toBeDefined();
  });

  // @ana A014
  it('is transitively fs-free (no forbidden value imports)', () => {
    const reached = transitiveValueImports(PROOF_CORE_SRC);
    for (const forbidden of FORBIDDEN) {
      expect(reached).not.toContain(forbidden);
    }
    // proof-core reaches only type-level deps at runtime — no bare value imports.
    expect(reached).toEqual([]);
  });
});

describe('exports map + tsup declarations', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(CLI_ROOT, 'package.json'), 'utf-8'));

  // @ana A001
  it('declares an exports map', () => {
    expect(pkg.exports).toBeDefined();
  });

  // @ana A002
  it('keeps the root export pointing at the existing entry', () => {
    expect(pkg.exports['.'].import).toBe('./dist/index.js');
  });

  // @ana A003
  it('leaves the ana bin untouched', () => {
    expect(pkg.bin.ana).toBe('./dist/index.js');
  });

  // @ana A016
  it('req-schema subpath declares a .d.ts types condition, ordered before import', () => {
    const sub = pkg.exports['./req-schema'];
    expect(sub.types).toContain('.d.ts');
    const keys = Object.keys(sub);
    expect(keys.indexOf('types')).toBeLessThan(keys.indexOf('import'));
  });

  // @ana A017
  it('proof-core subpath declares a .d.ts types condition, ordered before import', () => {
    const sub = pkg.exports['./proof-core'];
    expect(sub.types).toContain('.d.ts');
    const keys = Object.keys(sub);
    expect(keys.indexOf('types')).toBeLessThan(keys.indexOf('import'));
  });

  // @ana A015
  it('tsup config enables .d.ts emission', () => {
    const tsup = fs.readFileSync(path.join(CLI_ROOT, 'tsup.config.ts'), 'utf-8');
    expect(/\bdts\s*:\s*true\b/.test(tsup)).toBe(true);
  });
});

describe('AC6 — pure refactor provability', () => {
  // @ana A020
  it('the fs wrapper validateReqFormat still flags unknown fields identically', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ana-surface-'));
    try {
      const file = path.join(dir, 'REQ-foo.md');
      fs.writeFileSync(file, UNKNOWN_FIELD_CONTENT, 'utf-8');
      expect(validateReqFormat(file)).toContain('Unknown frontmatter field');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  // @ana A021
  it('no code imports the moved symbols from their old homes', () => {
    const offenders: string[] = [];
    const stmtRe = /(?:^|\n)[ \t]*(?:import|export)\b[^;'"]*?from\s*['"]([^'"]+)['"]/g;
    const walkDir = (dir: string): void => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          walkDir(full);
          continue;
        }
        if (!full.endsWith('.ts')) continue;
        const content = fs.readFileSync(full, 'utf-8');
        let m: RegExpExecArray | null;
        stmtRe.lastIndex = 0;
        while ((m = stmtRe.exec(content)) !== null) {
          const clause = m[0];
          const spec = m[1] ?? '';
          // resolveFindingPaths must never be pulled from the old proof-health.js home.
          if (/\bresolveFindingPaths\b/.test(clause) && /proof-health\.js$/.test(spec)) {
            offenders.push(`${full}: resolveFindingPaths from ${spec}`);
          }
          // The moved req helpers must never be pulled from artifact-validators.js.
          if (/\b(validateReqContent|KNOWN_REQ_KEYS|REQUIRED_REQ_SECTIONS|extractReqSection)\b/.test(clause)
            && /artifact-validators\.js$/.test(spec)) {
            offenders.push(`${full}: moved req helper from ${spec}`);
          }
        }
      }
    };
    walkDir(SRC);
    expect(offenders).toEqual([]);
  });
});
