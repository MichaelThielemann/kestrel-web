import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { contentTypes } from '../../../playground/shared/model'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import type { SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import type { CollectionUi } from '../collections-ui'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'

type Values = Record<string, unknown>

const text = (): SerializedField => ({ type: 'text', required: false, unique: false })
const STATUS = { type: 'enum' as const, options: ['draft', 'published'], required: true }
const settings: ContentModelType<string> = {
  ...contentTypes.settings,
  fields: { ...contentTypes.settings.fields, body: { type: 'json' } },
}
const landing: ContentModelType<string> = { kind: 'single', fields: { body: 'json' } }
const news: ContentModelType<string> = {
  kind: 'multi',
  fields: { title: { type: 'text', required: true }, body: 'json', status: STATUS },
}
const OPENING_NODE = { type: { const: 'note' }, id: { type: 'string' }, text: { type: 'string' } }
const ownSchema = (node: Values) => ({
  type: 'array',
  items: { type: 'object', additionalProperties: false, required: ['type'], properties: node },
})

const ROLES = {
  roles: { admin: ['*'] },
  anonymous: ['pages.read', 'blog.read', 'settings.read', 'landing.read', 'news.read', 'media.read'],
}
const BODY = [
  { id: 'b1', type: 'panel', props: { heading: 'Tides', kicker: 'Old kicker', hidden: 'old value' } },
  { id: 'b2', type: 'banner', props: { heading: 'Closed today' } },
  { id: 'b3', type: 'panel', hidden: true, props: { heading: 'Not yet' } },
]
const ALL = { panel: ['heading', 'kicker', 'hidden'], banner: ['heading'] }
const FEWER = { panel: ['heading'] }
const SHOWN = [{ id: 'b1', type: 'panel', props: { heading: 'Tides' } }]
const TRACES = /kicker|old value|banner|Closed today|Not yet/

describe('content the blocks of the site no longer declare', () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let admin: Record<string, string>

  const start = async (
    blocks: Record<string, readonly string[]>,
    node: Values = OPENING_NODE,
    { hiddenBlocks, ...options }: BootOptions & { hiddenBlocks?: true } = {},
  ): Promise<void> => {
    await preset?.kestrel.stop()
    preset = undefined
    writeFileSync(
      resolve(appRoot, 'pages.body.json'),
      JSON.stringify(
        blockSchema(
          Object.entries(blocks).map(([name, props]) => ({
            name,
            fields: Object.fromEntries(props.map((prop) => [prop, text()])),
          })),
        ),
      ),
    )
    writeFileSync(resolve(appRoot, 'schemas/news.body.json'), JSON.stringify(ownSchema(node)))
    const collectionsUi: Record<string, CollectionUi> = {
      settings: { editor: 'blocks' },
      landing: { editor: 'blocks' },
      news: { label: { singular: 'News' }, ...(hiddenBlocks === undefined ? {} : { hiddenBlocks }) },
    }
    preset = await bootPlaygroundPreset(appRoot, ROLES, {
      collections: { settings, landing, news },
      collectionsUi,
      logger: silentLogger,
      ...options,
    })
    admin = await preset.login('admin', ADMIN_PASSWORD)
  }
  const run = async (
    pipeline: string,
    headers: Record<string, string>,
    input: { query?: Values; body?: Values; params?: Record<string, string> } = {},
  ): Promise<Values> => {
    if (preset === undefined) throw new Error('expected a booted server')
    const { params, body } = input
    const answer = await preset.call(pipeline, pipeline, {
      headers,
      ...(params === undefined ? {} : { params }),
      ...(body === undefined ? {} : { body }),
      query: { locale: 'de', ...boundaryCast<Record<string, string>>(input.query ?? {}, 'json') },
    })
    expect(answer.status, `${pipeline}: ${answer.error ?? ''}`).toBe(200)
    return boundaryCast<Values>(answer.result, 'host')
  }

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-undeclared-')
    mkdirSync(resolve(appRoot, 'schemas'))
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

  it('reaches no visitor through a read the preset derives, stays whole for the editor, and shows no hidden block', async () => {
    await start(ALL, { ...OPENING_NODE, hidden: { const: true } }, { hiddenBlocks: true })
    const page = await run('createPage', admin, {
      body: { locale: 'de', slug: 'tides', title: 'Tides', status: 'published', body: BODY },
    })
    await run('setSettings', admin, {
      query: { expectedUpdatedAt: '0' },
      body: { locale: 'de', title: 'Harbour', mounts: { blog: null }, body: BODY.slice(0, 2) },
    })
    await run('setLanding', admin, { query: { expectedUpdatedAt: '0' }, body: { locale: 'de', body: BODY } })
    const notes = [
      { type: 'note', id: 'n1', text: 'Open' },
      { type: 'note', id: 'n2', text: 'Not yet', hidden: true },
    ]
    const entry = await run('createNews', admin, { body: { title: 'Opening', status: 'published', body: notes } })

    await start(FEWER)
    const id = String(page.id)
    const reads: [string, Values][] = [
      ['resolvePage', await run('resolvePage', {}, { params: { path: 'tides' } })],
      ['listPages', await run('listPages', {})],
      ['readPage', await run('readPage', {}, { params: { id } })],
      ['getSettings', await run('getSettings', {})],
      ['getLanding', await run('getLanding', {})],
    ]
    for (const [pipeline, answer] of reads) {
      const documents = Array.isArray(answer.items) ? boundaryCast<Values[]>(answer.items, 'host') : [answer]
      expect(
        documents.map(({ body }) => body),
        pipeline,
      ).toEqual([SHOWN])
      expect(JSON.stringify(answer), pipeline).not.toMatch(TRACES)
    }
    expect((await run('readNews', {}, { params: { id: String(entry.id) } })).body).toEqual(notes.slice(0, 1))
    expect(JSON.stringify(await run('listNews', {}))).not.toContain('Not yet')

    expect((await run('readAnyPage', admin, { params: { id } })).body).toEqual(BODY)
    expect((await run('getAnySettings', admin)).body).toEqual(BODY.slice(0, 2))
    expect((await run('getAnyLanding', admin)).body).toEqual(BODY)
    expect((await run('readAnyNews', admin, { params: { id: String(entry.id) } })).body).toEqual(notes)
  }, 60_000)

  it.each([
    ['without a workflow', {}, ['publish', 'unpublish']],
    [
      'with a workflow',
      { features: ['workflow'] },
      ['transition-publish', 'transition-unpublish', 'transition-finish', 'transition-reopen'],
    ],
  ] as const)(
    'stays whole in an entry through every bulk action of the site %s, which applies no working copy and brings none back in part',
    async (_name, options, changes) => {
      await start(ALL, OPENING_NODE, { ...options, workingCopy: true })
      const id = String(
        (
          await run('createPage', admin, {
            body: { locale: 'de', slug: 'tides', title: 'Tides', status: 'draft', body: BODY },
          })
        ).id,
      )
      await start(FEWER, OPENING_NODE, { ...options, workingCopy: true })
      const page = (): Promise<Values> => run('readAnyPage', admin, { params: { id } })
      const actions = [...changes, 'delete', 'restore']
      const starts = Object.fromEntries(
        actions.map((action) => [
          `startBulkPage${action
            .split('-')
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join('')}`,
          action,
        ]),
      )
      expect(
        (preset?.kestrel.describe().pipelines ?? [])
          .map(({ name }) => name)
          .filter((name) => name.startsWith('startBulkPage'))
          .sort(),
      ).toEqual(Object.keys(starts).sort())

      await run('savePageWorkingCopy', admin, {
        params: { id },
        body: { locale: 'de', slug: 'tides', title: 'In the copy', body: SHOWN },
        query: { expectedUpdatedAt: String((await page()).updatedAt) },
      })
      let job = ''
      for (const [pipeline, action] of Object.entries(starts)) {
        const selection =
          action === 'restore'
            ? { kind: 'job', job }
            : { kind: 'entries', entries: [{ id, updatedAt: (await page()).updatedAt }] }
        job = String((await run(pipeline, admin, { body: { requestKey: pipeline, selection } })).id)
        await vi.waitFor(
          async () =>
            expect(await run('readBulkJob', admin, { params: { id: job } }), action).toMatchObject({
              state: 'finished',
              failures: { items: [] },
            }),
          { timeout: 20_000, interval: 25 },
        )
        if (action === 'delete') continue
        expect((await page()).body, action).toEqual(BODY)
        expect(await run('pageWorkingCopy', admin, { params: { id } }), action).toMatchObject({
          snapshot: { title: 'In the copy', body: SHOWN },
        })
      }
    },
    60_000,
  )
})
