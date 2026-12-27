import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { en } from './en'

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url))
const SCANNED = ['layers', 'playground']
const SKIPPED_DIRS = new Set(['node_modules', '.nuxt', '.output', '.data', 'dist'])
const SOURCE = /\.(ts|vue|mjs)$/
const CATALOG_FILES = /[\\/]admin[\\/]app[\\/]i18n[\\/](de|en)\.ts$/
const TEST_FILE = /(\.test\.ts|[\\/]__fixtures__[\\/]|[\\/]e2e[\\/])/
const KEY_SHAPE = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_-]+)+$/

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(entry)) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if (SOURCE.test(entry) && !CATALOG_FILES.test(full) && !TEST_FILE.test(full)) out.push(full)
  }
  return out
}

const sources = SCANNED.flatMap((dir) => sourceFiles(join(ROOT, dir))).map((file) => ({
  file,
  text: readFileSync(file, 'utf8'),
}))

const T_CALL = /(?:^|[^\w.])(?:\$t|t|deps\.t|ctx\.t|[\w]+\.t)\(\s*(['"])([^'"\n]+)\1/g

function calledKeys(): Array<{ file: string; key: string }> {
  const found: Array<{ file: string; key: string }> = []
  for (const { file, text } of sources) {
    for (const match of text.matchAll(T_CALL)) found.push({ file, key: match[2]! })
    for (const match of text.matchAll(/\btranslate\(\s*[\w.$]+\s*,\s*(['"])([^'"\n]+)\1/g))
      found.push({ file, key: match[2]! })
  }
  return found.filter(({ key }) => KEY_SHAPE.test(key))
}

const QUOTED = /(['"`])([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_-]+)+)\1/g
const TEMPLATE = /`([^`\n]*\$\{[^`\n]*)`/g

function literals(): { exact: Set<string>; templates: RegExp[] } {
  const exact = new Set<string>()
  const templates: RegExp[] = []
  for (const { text } of sources) {
    for (const match of text.matchAll(QUOTED)) exact.add(match[2]!)
    for (const match of text.matchAll(TEMPLATE)) {
      const pattern = match[1]!
        .split(/\$\{[^}]*\}/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('[A-Za-z0-9._-]+')
      if (/^[a-z][A-Za-z0-9]*\\\./.test(pattern)) templates.push(new RegExp(`^${pattern}$`))
    }
  }
  return { exact, templates }
}

const SUFFIXED = /(One|Plural|_zero|_one|_two|_few|_many|_other)$/

function referenced(key: string, exact: Set<string>, templates: RegExp[]): boolean {
  if (exact.has(key) || templates.some((template) => template.test(key))) return true
  const base = key.replace(SUFFIXED, '')
  return base !== key && referenced(base, exact, templates)
}

describe('admin catalogue usage', () => {
  it('has a catalogue entry for every literal key passed to t()', () => {
    const missing = calledKeys()
      .filter(({ key }) => !(key in en))
      .map(({ file, key }) => `${file.slice(ROOT.length)}: ${key}`)
    expect(missing).toEqual([])
  })

  it('finds a literal key in the sources it scans', () => {
    expect(calledKeys().length).toBeGreaterThan(500)
  })

  it('has a reference in the sources for every catalogue key', () => {
    const { exact, templates } = literals()
    const unreferenced = Object.keys(en).filter((key) => !referenced(key, exact, templates))
    expect(unreferenced).toEqual([])
  })
})
