// Bundle the Neon Function: dist/index.mjs, zipped to dist/function.zip (what the deploy API takes).
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import { build } from 'esbuild'

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minify: true,
  outfile: 'dist/index.mjs',
  banner: {
    js: "import{createRequire as ___cr}from'module';import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';const require=___cr(import.meta.url);const __filename=___f(import.meta.url);const __dirname=___d(__filename);",
  },
})
execFileSync('zip', ['-j', '-q', '-9', 'dist/function.zip', 'dist/index.mjs'])
const kb = (f) => (statSync(f).size / 1024).toFixed(1)
console.log(`dist/index.mjs ${kb('dist/index.mjs')} KiB, dist/function.zip ${kb('dist/function.zip')} KiB`)
