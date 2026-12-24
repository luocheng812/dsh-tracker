/**
 * dsh-tracker — DSH bundle entry. The real Host implementation is compiled from src/host/index.ts
 * to dist/host/index.js by `pnpm run build`; this stable shim keeps the package `exports["."]` path
 * independent of the source layout (same convention as dsh-jean-pet).
 */
export { name, inject, apply, Config } from './dist/host/index.js'
