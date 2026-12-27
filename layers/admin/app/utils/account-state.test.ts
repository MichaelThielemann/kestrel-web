import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { INDEPENDENT, RESET } from './__fixtures__/account-state-list'
import { sharedStateIn } from './__fixtures__/shared-state-scan'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__fixtures__') return []
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(ts|vue)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [path] : []
  })
}

describe('shared state and a change of account', () => {
  it('has every shared state either reset or marked as independent of the account', () => {
    const found = sharedStateIn(
      sources(ROOT).map((path) => ({ file: relative(ROOT, path), text: readFileSync(path, 'utf8') })),
    )
    expect(found).toEqual([...RESET, ...Object.keys(INDEPENDENT)].sort())
  })

  it.each([
    ['a shallow reactive map', 'const a = shallowReactive(new Map<string, number>())', 'x.ts:a'],
    ['a list of callbacks', 'const a: (() => void)[] = []', 'x.ts:a'],
    ['a key behind nested generics', "const a = useState<Map<string, () => void>>('x')", 'x'],
    ['a module array', 'const a: string[] = []', 'x.ts:a'],
    ['a module object', 'const a: Record<string, string> = {}', 'x.ts:a'],
    ['a holder object', 'const a = { b: null }', 'x.ts:a'],
    ['a default export', 'export default ref()', 'x.ts:default'],
    ['a factory result', 'const a = createThing()', 'x.ts:a'],
    ['a template key', 'const a = useState(`k-${id}`)', '`k-${id}`'],
    ['a camel-case key', 'const a = useState(stateKey, () => 0)', 'stateKey'],
    ['browser storage', 'localStorage.setItem(KEY, value)', 'x.ts:localStorage(KEY)'],
    ['session storage', 'window.sessionStorage.setItem(`p.${id}`, value)', 'x.ts:sessionStorage(`p.${id}`)'],
  ])('sees %s', (_, text, id) => {
    expect(sharedStateIn([{ file: 'x.ts', text }])).toContain(id)
  })
})
