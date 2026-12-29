// Build: esbuild for main (ESM) + preload (CJS), Vite for renderer.
import { build } from 'esbuild';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';
import { rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
rmSync(path.join(root, 'dist'), { recursive: true, force: true });
mkdirSync(path.join(root, 'dist'), { recursive: true });
const common = { bundle: true, platform: 'node', target: 'node24', sourcemap: 'linked', logLevel: 'warning', absWorkingDir: root };
await build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.mjs', format: 'esm', external: ['electron', '@anthropic-ai/claude-agent-sdk-*'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
await build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.cjs', format: 'cjs', external: ['electron'] });
await viteBuild({ root: path.join(root, 'src/renderer'), base: './', plugins: [react()], logLevel: 'warn',
  build: { outDir: path.join(root, 'dist/renderer'), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 2000 } });
console.log('build ok');
