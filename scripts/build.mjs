#!/usr/bin/env node
// Build the Host (ESM for Node) and Client (browser bundle for the DSH module loader) from TypeScript.
// dist/ is generated and git-ignored; `--check` fails when dist/ is missing or out of date.
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
const outputs = [
  {
    name: 'host',
    entry: path.join(root, 'src/host/index.ts'),
    outfile: path.join(root, 'dist/host/index.js'),
    options: {
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node22',
      external: ['node:*', '@deepseek-ai/schemastery'],
      sourcemap: false,
      logLevel: 'warning'
    }
  },
  {
    name: 'client',
    entry: path.join(root, 'src/client/index.ts'),
    outfile: path.join(root, 'dist/client/index.js'),
    options: {
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'es2020',
      external: ['react'],
      sourcemap: false,
      logLevel: 'warning'
    }
  }
]

let failed = false
for (const out of outputs) {
  const result = await build({ ...out.options, entryPoints: [out.entry], outfile: out.outfile, write: false })
  const text = result.outputFiles?.[0]?.text ?? ''
  if (!text) {
    console.error(out.name + ': empty build output')
    failed = true
    continue
  }
  const current = fs.existsSync(out.outfile) ? fs.readFileSync(out.outfile, 'utf8') : null
  if (check) {
    if (current !== text) {
      console.error(out.name + ' bundle is out of date: ' + path.relative(root, out.outfile) + ' (run pnpm run build)')
      failed = true
    } else {
      console.log(out.name + ' bundle up to date:', Buffer.byteLength(text, 'utf8'), 'bytes')
    }
  } else {
    fs.mkdirSync(path.dirname(out.outfile), { recursive: true })
    fs.writeFileSync(out.outfile, text, 'utf8')
    console.log('built', out.name, '→', path.relative(root, out.outfile), ':', Buffer.byteLength(text, 'utf8'), 'bytes')
  }
}
if (failed) process.exit(1)
