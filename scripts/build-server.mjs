#!/usr/bin/env node
/** Assemble le serveur bac à sable en un module ESM unique (dist/server/main.mjs). PGlite reste externe (fichiers WASM). */
import { build } from 'esbuild';

await build({
  entryPoints: ['packages/server/src/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist/server/main.mjs',
  external: ['@electric-sql/pglite'],
  banner: { js: "import { createRequire as __kosRequire } from 'node:module'; const require = __kosRequire(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
});
console.log('dist/server/main.mjs');
