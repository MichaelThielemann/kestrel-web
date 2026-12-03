import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const AUTO_IMPORTED = [
  'layers/admin/app/composables',
  'layers/admin/app/utils',
  'layers/core/app/composables',
  'layers/core/app/utils',
  'layers/core/server/utils',
  'layers/public/app/composables',
  'layers/public/app/utils',
  'layers/public/server/utils',
]
const SCANNED = ['layers', 'playground', 'packages']
const SKIPPED_DIRS = new Set(['node_modules', '.nuxt', '.output', '.data', 'dist'])
const TEST_OR_FIXTURE = /(\.test\.ts$|[\\/]__fixtures__[\\/]|[\\/]__lint_fixtures__[\\/]|[\\/]e2e[\\/])/
const EXPORT = /^export\s+(?:async\s+)?(?:function\*?|const|let|class|enum|type|interface)\s+([A-Za-z_$][\w$]*)/gm

function files(dir: string, accept: (file: string) => boolean): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(entry)) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...files(full, accept))
    else if (/\.(ts|vue|mjs)$/.test(entry) && accept(full)) out.push(full)
  }
  return out
}

const sources = SCANNED.flatMap((dir) => files(join(ROOT, dir), (file) => !TEST_OR_FIXTURE.test(file)))
  .map((file) => ({ file: relative(ROOT, file), text: readFileSync(file, 'utf8') }))

function wordPattern(name: string, flags = ''): RegExp {
  return new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`, flags)
}

function tsdocBefore(text: string, index: number): string {
  return /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/.exec(text.slice(0, index))?.[0] ?? ''
}

function unreferencedExports(): string[] {
  const out: string[] = []
  for (const dir of AUTO_IMPORTED) {
    for (const file of files(join(ROOT, dir), (path) => path.endsWith('.ts') && !TEST_OR_FIXTURE.test(path))) {
      const rel = relative(ROOT, file)
      const own = readFileSync(file, 'utf8')
      for (const match of own.matchAll(EXPORT)) {
        const name = match[1]!
        if (/@public\b/.test(tsdocBefore(own, match.index))) continue
        const usedInFile = (own.match(wordPattern(name, 'g')) ?? []).length > 1
        const word = wordPattern(name)
        if (!usedInFile && !sources.some((source) => source.file !== rel && word.test(source.text))) out.push(`${rel}: ${name}`)
      }
    }
  }
  return out
}

const UNREFERENCED = [
  'layers/admin/app/utils/api-failure.ts: withRunId',
  'layers/admin/app/composables/useMediaLibrary.ts: SortField',
  'layers/admin/app/composables/useMediaUpload.ts: UploadStatus',
  'layers/admin/app/composables/useT.ts: AdminLang',
  'layers/admin/app/composables/useToolbarPanel.ts: useToolbarPanel',
  'layers/admin/app/utils/admin-client.ts: installAdminClient',
  'layers/admin/app/utils/admin-style-guard.ts: isProtectedStyle',
  'layers/admin/app/utils/kestrel/filter-ops.ts: DEFAULT_OP',
  'layers/admin/app/utils/kestrel/filter-ops.ts: isFilterOp',
  'layers/admin/app/utils/kestrel/filter-ops.ts: opAllowed',
  'layers/admin/app/utils/kestrel/filter-ops.ts: FILTER_RE',
  'layers/admin/app/utils/kestrel/filter-ops.ts: fieldFilterKind',
  'layers/admin/app/utils/kestrel/filter-ops.ts: META_FILTER_KIND',
  'layers/admin/app/utils/kestrel/list-limits.ts: MAX_BULK_IDS',
  'layers/admin/app/utils/validation-text.ts: validationKeys',
  'layers/core/app/utils/richtext-links.ts: collectRichtextRefs',
  'layers/public/app/utils/site-title.ts: TitlePosition',
]

describe('auto-imported exports', () => {
  it('are named by a source file, in their own file beyond the declaration, or are listed', () => {
    expect(unreferencedExports().filter((entry) => !UNREFERENCED.includes(entry))).toEqual([])
  })

  it('lists only exports that are still unreferenced', () => {
    const unreferenced = unreferencedExports()
    expect(UNREFERENCED.filter((entry) => !unreferenced.includes(entry))).toEqual([])
  })
})
