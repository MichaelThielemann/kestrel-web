import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'

const IMPORTS_DECLARATION = 'playground/.nuxt/types/imports.d.ts'
const AUTO_IMPORT_LINE = /^\s*const ([\w$]+): typeof import\('([^']+)'\)\.([\w$]+)\s*$/
const LAYER_APP_FILE = /^layers\/(core|admin|public)\/app\/(.+)$/

/**
 * The values the three layers contribute to Nuxt's auto-imports, read from the declaration file Nuxt generates
 * (`nuxt prepare playground`). Imports from Vue, Nuxt and modules are not part of the result.
 *
 * @returns {Map<string, { name: string, layer: 'core' | 'admin' | 'public', path: string }>}
 *   `path` is the source file relative to the repository root, without extension.
 */
export function layerAutoImports(root) {
  const declaration = resolve(root, IMPORTS_DECLARATION)
  if (!existsSync(declaration)) {
    throw new Error(`${IMPORTS_DECLARATION} is missing; run "pnpm exec nuxt prepare playground" first.`)
  }
  const entries = new Map()
  for (const line of readFileSync(declaration, 'utf8').split('\n')) {
    const match = AUTO_IMPORT_LINE.exec(line)
    if (!match || match[1] !== match[3]) continue
    const source = relative(root, resolve(dirname(declaration), match[2]))
      .split(sep)
      .join('/')
    const layer = LAYER_APP_FILE.exec(source)?.[1]
    if (layer === 'core' || layer === 'admin' || layer === 'public')
      entries.set(match[1], { name: match[1], layer, path: source })
  }
  return entries
}

/** The layer a repository-relative file belongs to, or undefined outside `layers/<layer>/app`. */
export function layerOf(file) {
  return LAYER_APP_FILE.exec(file)?.[1]
}

/**
 * The module specifier a file uses to import an auto-imported value. Layers reach core and admin through their
 * aliases and their own files relatively; `undefined` means no allowed specifier exists (public reaching admin,
 * admin reaching public).
 */
export function importSpecifier(file, entry) {
  const own = layerOf(file)
  const target = LAYER_APP_FILE.exec(entry.path)?.[2]
  if (own === undefined || target === undefined) return undefined
  if (entry.layer === 'core') return `#kestrel-core/app/${target}`
  if (entry.layer !== own) return undefined
  if (own === 'admin') return `#kestrel-admin/${target}`
  const relativePath = relative(dirname(file), entry.path).split(sep).join('/')
  return relativePath.startsWith('.') ? relativePath : `./${relativePath}`
}
