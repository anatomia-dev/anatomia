import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/shared/req-schema.ts', 'src/shared/proof-core.ts'],
  format: ['esm'],
  target: 'node22',
  shims: true,
  clean: true,
  dts: true,
});
