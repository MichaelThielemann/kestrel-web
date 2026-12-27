import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isOk } from '@michaelthielemann/kestrel'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import { contentTypes } from '../../../playground/shared/model'
import { reportScopesOf } from './utils/report-scope'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD = 'correct horse battery'
const COLLECTIONS = Object.keys(contentTypes)

function fromTypes(result: unknown): string[] {
  if (!Array.isArray(result)) throw new Error(`expected a list of rows, got ${JSON.stringify(result)}`)
  const types = result.map((row: unknown): unknown =>
    typeof row === 'object' && row !== null ? Reflect.get(row, 'fromType') : undefined,
  )
  return types.filter((type): type is string => typeof type === 'string').sort()
}

describe('which reports drop rows for the caller', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-report-scope-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it("flags both reports for a role without manage on a single collection, and the references report hides that collection's row", async () => {
    preset = await bootPlaygroundPreset(appRoot, {
      roles: {
        admin: ['*'],
        reporter: ['pages.manage', 'blog.manage', 'redirects.manage'],
        everything: COLLECTIONS.map((name) => `${name}.manage`),
      },
      anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
    })
    const { call, kestrel } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    for (const [username, role] of [
      ['reporter-one', 'reporter'],
      ['everything-one', 'everything'],
    ] as const) {
      expect(
        (
          await call('createUser', 'POST /users', {
            headers: admin,
            body: { username, password: PASSWORD, roles: [role] },
          })
        ).status,
      ).toBe(200)
    }
    const reporter = await preset.login('reporter-one', PASSWORD)
    const everything = await preset.login('everything-one', PASSWORD)
    const persistence = kestrel.contracts.find(PERSISTENCE)
    if (persistence === undefined) throw new Error('expected persistence@2 in the booted instance')
    for (const fromType of ['pages', 'settings']) {
      const row = {
        fromType,
        fromId: `${fromType}-1`,
        field: fromType === 'settings' ? 'navigation' : 'body',
        locale: '',
        toTarget: 'pages',
        toId: 'missing',
        via: 'ref',
        broken: true,
        checkedAt: 1,
      }
      expect(isOk(await persistence.createOne('references_index', row))).toBe(true)
    }

    const pipelines = new Set(kestrel.describe().pipelines.map((pipeline) => pipeline.name))
    const scope = (headers: Record<string, string>) =>
      reportScopesOf(pipelines, (name) => call(name, 'GET /admin/schema', { headers }))

    expect(await scope(reporter)).toEqual({ links: true, references: true })
    expect(await scope(everything)).toBeUndefined()
    expect(await scope(admin)).toBeUndefined()
    expect(
      fromTypes((await call('brokenReferences', 'GET /admin/references/broken', { headers: reporter })).result),
    ).toEqual(['pages'])
    expect(
      fromTypes((await call('brokenReferences', 'GET /admin/references/broken', { headers: everything })).result),
    ).toEqual(['pages', 'settings'])
  }, 60_000)
})

describe('reportScopesOf', () => {
  const all = new Set(['brokenLinks', 'brokenReferences', 'linksReportScope', 'referencesReportScope'])
  const answering =
    (result: unknown, status = 200) =>
    () =>
      Promise.resolve({ status, result })

  it('leaves out a report that hides nothing', async () => {
    expect(await reportScopesOf(all, answering({ filtered: false }))).toBeUndefined()
    expect(await reportScopesOf(all, answering({ filtered: true }))).toEqual({ links: true, references: true })
  })

  it('counts a failed or unreadable answer as filtered', async () => {
    for (const run of [
      answering({ filtered: false }, 503),
      answering({}),
      answering(undefined),
      () => Promise.reject(new Error('boom')),
    ]) {
      expect(await reportScopesOf(all, run)).toEqual({ links: true, references: true })
    }
  })

  it('counts a report whose scope pipeline is not composed as filtered, and says nothing of a report that is off', async () => {
    expect(await reportScopesOf(new Set(['brokenLinks']), answering({ filtered: false }))).toEqual({ links: true })
    expect(await reportScopesOf(new Set(), answering({ filtered: true }))).toBeUndefined()
  })
})
