import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bodyOf, topLevelKey } from './pnpmWorkspace'
import { WORKSPACE_ENTRIES } from './workspaceEntries'
import { rangeFloor, WORKSPACE_DOCS } from './workspaceEntriesRule'

function repoFile(path: string): string {
  return readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
}

function overrides(source: string): Array<[string, string]> {
  const key = topLevelKey(source, 'overrides')
  if (key === undefined) return []
  return bodyOf(source, key).keys.map((entry) => [entry.key, entry.inline])
}

function ignoredGhsas(source: string): string[] {
  const audit = topLevelKey(source, 'auditConfig')
  const ignore =
    audit === undefined ? undefined : bodyOf(source, audit).keys.find((entry) => entry.key === 'ignoreGhsas')
  return ignore === undefined ? [] : bodyOf(source, ignore).items
}

const NOT_CARRIED = ['@michaelthielemann/', '@nuxt/eslint-config>']
const expectedOverrides = WORKSPACE_ENTRIES.overrides.map((override): [string, string] => [
  override.selector,
  override.range,
])
const expectedGhsas = WORKSPACE_ENTRIES.auditExceptions.map((exception) => exception.ghsa)

describe('the pnpm-workspace.yaml entries kestrel upgrade carries into a project', () => {
  it("are this repository's third-party overrides outside its lint tooling and its audit exceptions", () => {
    const root = repoFile('pnpm-workspace.yaml')
    expect(overrides(root).filter(([selector]) => !NOT_CARRIED.some((prefix) => selector.startsWith(prefix)))).toEqual(
      expectedOverrides,
    )
    expect(ignoredGhsas(root)).toEqual(expectedGhsas)
  })

  it('are the entries create-kestrel writes into a new project', () => {
    const template = repoFile('packages/create-kestrel/template/pnpm-workspace.yaml')
    expect(overrides(template)).toEqual(expectedOverrides)
    expect(ignoredGhsas(template)).toEqual(expectedGhsas)
  })

  it('carry the review dates the create-kestrel README and the consuming guide state', () => {
    const readme = repoFile('packages/create-kestrel/README.md').replace(/\s+/g, ' ')
    const guide = repoFile('docs/consuming-kestrel-web.md').replace(/\s+/g, ' ')
    for (const exception of WORKSPACE_ENTRIES.auditExceptions) {
      for (const text of [readme, guide]) {
        expect(text).toContain(exception.ghsa)
        expect(text).toContain(`no later than ${exception.reviewBy}`)
      }
    }
  })

  it('assume the nuxt release create-kestrel writes', () => {
    const versions: unknown = JSON.parse(repoFile('packages/create-kestrel/versions.json'))
    const nuxt =
      typeof versions === 'object' && versions !== null && 'nuxt' in versions && typeof versions.nuxt === 'string'
        ? versions.nuxt
        : ''
    expect(rangeFloor(nuxt)).toBe(WORKSPACE_ENTRIES.nuxtFloor)
  })

  it('link to a heading of the consuming guide', () => {
    const anchor = WORKSPACE_DOCS.split('#')[1]
    const slugs = repoFile('docs/consuming-kestrel-web.md')
      .split('\n')
      .filter((line) => /^#{1,6} /.test(line))
      .map((line) =>
        line
          .replace(/^#+ /, '')
          .trim()
          .toLowerCase()
          .replace(/[^\w\- ]/g, '')
          .replace(/ /g, '-'),
      )
    expect(slugs).toContain(anchor)
  })
})
