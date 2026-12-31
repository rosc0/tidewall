import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
await build({
  entryPoints: ['src/ui/main.tsx'], bundle: true, minify: true, outfile: 'dist/app.js',
  jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
});
cpSync('src/ui/index.html', 'dist/index.html');
cpSync('src/ui/styles.css', 'dist/styles.css');
