import { rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { contentTypes } from '../../../playground/shared/model'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import type { SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import type { CollectionUi } from '../collections-ui'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'

type Values = Record<string, unknown>

const PASSWORD = 'correct horse battery'
const text = (): SerializedField => ({ type: 'text', required: false, unique: false })

const footer: ContentModelType<string> = {
  kind: 'single',
  fields: { name: { type: 'text', required: true }, body: 'json' },
}
const imprint: ContentModelType<string> = {
  kind: 'single',
  fields: {
    name: { type: 'text', required: true },
    status: { type: 'enum', options: ['draft', 'published'], required: true },
    body: 'json',
  },
}
const settings: ContentModelType<string> = {
  ...contentTypes.settings,
  fields: { ...contentTypes.settings.fields, body: { type: 'json' } },
}
const collectionsUi: Record<string, CollectionUi> = Object.fromEntries(
  ['footer', 'imprint', 'settings'].map((name) => [name, { label: { singular: name }, editor: 'blocks' as const }]),
)

const SINGLES = [
  { name: 'footer', get: 'getFooter', getAny: 'getAnyFooter', set: 'setFooter', values: { name: 'Harbour' } },
  {
    name: 'imprint',
    get: 'getImprint',
    getAny: 'getAnyImprint',
    set: 'setImprint',
    values: { name: 'Harbour', status: 'draft' },
  },
  {
    name: 'settings',
    get: 'getSettings',
    getAny: 'getAnySettings',
    set: 'setSettings',
    values: { title: 'Harbour', mounts: { blog: null } },
  },
]
const verbOn = (verb: string): string[] => SINGLES.map(({ name }) => `${name}.${verb}`)
const ROLES = {
  roles: { admin: ['*'], reader: verbOn('read'), writer: verbOn('write'), limited: verbOn('write') },
  fields: { limited: { footer: ['name'], imprint: ['name', 'status'], settings: ['title'] } },
  anonymous: ['media.read'],
}

describe('the read the editor loads a single collection from', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  const start = async (props: readonly string[]): Promise<void> => {
    await preset?.kestrel.stop()
    preset = undefined
    writeFileSync(
      resolve(appRoot, 'pages.body.json'),
      JSON.stringify(blockSchema([{ name: 'panel', fields: Object.fromEntries(props.map((name) => [name, text()])) }])),
    )
    preset = await bootPlaygroundPreset(appRoot, ROLES, {
      collections: { footer, imprint, settings },
      collectionsUi,
      logger: silentLogger,
    })
  }
  const running = (): BootedPreset => {
    if (preset === undefined) throw new Error('expected a booted server')
    return preset
  }
  const signIn = async (role: string): Promise<Record<string, string>> => {
    const admin = await running().login('admin', ADMIN_PASSWORD)
    if (role === 'admin') return admin
    await running().call('createUser', 'POST /users', {
      headers: admin,
      body: { username: role, password: PASSWORD, roles: [role] },
    })
    return running().login(role, PASSWORD)
  }
  const run = async (
    pipeline: string,
    headers: Record<string, string>,
    input: { query?: Values; body?: Values } = {},
  ): Promise<{ status: number; result: Values }> => {
    const { status, result } = await running().call(pipeline, pipeline, {
      headers,
      ...input,
      query: { locale: 'de', ...input.query },
    })
    return { status, result: boundaryCast<Values>(result ?? {}, 'host') }
  }
  const body = (props: Values): Values[] => [
    { id: 'b1', type: 'panel', props },
    { id: 'b2', type: 'panel', hidden: true, props },
  ]

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-single-read-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = resolve(appRoot, 'pages.body.json')
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('answers who may save, in full and in every workflow state, and nobody who may only read', async () => {
    await start(['heading'])
    const writer = await signIn('writer')
    const reader = await signIn('reader')
    for (const { get, getAny, set, values } of SINGLES) {
      const sent = { locale: 'de', ...values, body: body({ heading: 'Tides' }) }
      expect((await run(set, writer, { query: { expectedUpdatedAt: '0' }, body: sent })).status, set).toBe(200)
      const loaded = await run(getAny, writer)
      expect(loaded, getAny).toMatchObject({ status: 200, result: { ...values, body: sent.body } })
      expect(
        (
          await run(set, writer, {
            query: { expectedUpdatedAt: String(loaded.result.updatedAt) },
            body: { locale: 'de', ...values, body: loaded.result.body },
          })
        ).status,
        set,
      ).toBe(200)
      expect((await run(getAny, reader)).status, getAny).toBe(403)
      expect((await run(get, writer)).status, get).toBe(403)
    }
  }, 60_000)

  it('holds what the declaration no longer has, and leaves out the fields the role does not see', async () => {
    await start(['heading', 'note'])
    const writer = await signIn('writer')
    const stored = body({ heading: 'Tides', note: 'Gone later' })
    for (const { set, values } of SINGLES)
      expect(
        (await run(set, writer, { query: { expectedUpdatedAt: '0' }, body: { locale: 'de', ...values, body: stored } }))
          .status,
        set,
      ).toBe(200)

    await start(['heading'])
    const again = await running().login('writer', PASSWORD)
    const limited = await signIn('limited')
    for (const { getAny } of SINGLES) {
      expect((await run(getAny, again)).result.body, getAny).toEqual(stored)
      const cut = await run(getAny, limited)
      expect(cut.status, getAny).toBe(200)
      expect(cut.result, getAny).not.toHaveProperty('body')
    }
  }, 60_000)
})
