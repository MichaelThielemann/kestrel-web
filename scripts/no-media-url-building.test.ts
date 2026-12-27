import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

function sourceFiles(dirs: readonly string[]): string[] {
  return dirs.flatMap((dir) => {
    const abs = join(ROOT, dir)
    try {
      statSync(abs)
    } catch {
      return []
    }
    return walk(abs).filter(
      (file) =>
        (file.endsWith('.vue') || file.endsWith('.ts')) &&
        !file.endsWith('.test.ts') &&
        !file.includes('__lint_fixtures__') &&
        !file.includes('__fixtures__') &&
        !file.endsWith('.generated.ts'),
    )
  })
}

const LAYER_APP_AND_SERVER_DIRS = [
  'layers/core/app',
  'layers/core/server',
  'layers/admin/app',
  'layers/admin/server',
  'layers/public/app',
  'layers/public/server',
]

const ROUTE_CLASSIFIERS: ReadonlySet<string> = new Set(['layers/core/server/utils/ip-allowlist.ts'])

const MEDIA_URL_FROM_ID = /\/media\/\$\{[^}]*\}\//
const MEDIA_API_PATH = /\/api\/media/

function builtMediaUrlOffenders(relative: string, source: string): { line: string; i: number }[] {
  const patterns = ROUTE_CLASSIFIERS.has(relative) ? [MEDIA_URL_FROM_ID] : [MEDIA_URL_FROM_ID, MEDIA_API_PATH]
  return source
    .split('\n')
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => patterns.some((pattern) => pattern.test(line)))
}

describe('no layer code builds a media file URL from an id', () => {
  it('scans the app and server sources of every layer', () => {
    expect(sourceFiles(LAYER_APP_AND_SERVER_DIRS).length).toBeGreaterThan(300)
  })

  it('no scanned file contains a built media URL', () => {
    const offenders = sourceFiles(LAYER_APP_AND_SERVER_DIRS).flatMap((file) => {
      const relative = file.slice(ROOT.length)
      return builtMediaUrlOffenders(relative, readFileSync(file, 'utf-8')).map((offender) => ({
        file: relative,
        ...offender,
      }))
    })
    expect(offenders, JSON.stringify(offenders)).toEqual([])
  })
})

describe('the guard against built media URLs', () => {
  const [classifier = ''] = ROUTE_CLASSIFIERS

  it('lets a route classifier name the media route but still catches a URL built from an id there', () => {
    expect(builtMediaUrlOffenders(classifier, 'const isLibrary = pathname === "/api/media";')).toEqual([])
    expect(builtMediaUrlOffenders(classifier, 'const url = `/api/media/${id}/file`;')).toHaveLength(1)
    expect(builtMediaUrlOffenders(classifier, 'const url = `/media/${id}/file`;')).toHaveLength(1)
  })

  it('catches both patterns in any other file', () => {
    expect(
      builtMediaUrlOffenders('layers/core/server/utils/other.ts', 'const isLibrary = pathname === "/api/media";'),
    ).toHaveLength(1)
    expect(
      builtMediaUrlOffenders('layers/core/server/utils/other.ts', 'const url = `/media/${id}/file`;'),
    ).toHaveLength(1)
  })

  it('scans the classifier files it exempts', () => {
    for (const file of ROUTE_CLASSIFIERS)
      expect(sourceFiles(LAYER_APP_AND_SERVER_DIRS).map((path) => path.slice(ROOT.length))).toContain(file)
  })
})
