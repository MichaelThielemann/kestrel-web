import { createHash } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isBinaryResult } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import type { ContentModelType } from '#kestrel/pipelines'
import type { SerializedBlock, SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootOptions, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

type ContentFieldDefinition = ContentModelType<string>['fields'][string]

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField =>
  boundaryCast<SerializedField>({ type, required: true, unique: false, ...extra }, 'ast')

const BLOCKS: SerializedBlock[] = [
  {
    name: 'teaser',
    fields: {
      heading: field('text'),
      period: field('dateRange', { required: false }),
      rows: field('repeater', { required: false, options: { fields: { label: field('text') } } }),
    },
  },
  { name: 'section', fields: {}, slots: ['main'] },
]

const LAX: SerializedBlock[] = [
  {
    name: 'teaser',
    fields: {
      heading: field('text', { required: false }),
      period: field('dateRange', { required: false }),
      rows: field('repeater', { required: false, options: { fields: { label: field('text', { required: false }) } } }),
    },
  },
  { name: 'section', fields: {}, slots: ['main'] },
]

const teaser = (heading: unknown, label: unknown = 'row'): Record<string, unknown> => ({
  id: 't',
  type: 'teaser',
  props: { heading, rows: [{ label }] },
})
const complete = [{ id: 's', type: 'section', props: {}, slots: { main: [teaser('Head')] } }]
const gapped = [{ id: 's', type: 'section', props: {}, slots: { main: [teaser('')] } }]
const storedGap = [{ id: 's', type: 'section', props: {}, slots: { main: [teaser(null)] } }]
const GAP = '/body/0/slots/main/0/props/heading'

interface Answer {
  status: number
  error?: string | undefined
  result: Record<string, unknown>
  details: Record<string, unknown>
}

describe('content with an empty required place', () => {
  let appRoot = ''
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-required-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = resolve(appRoot, 'pages.body.json')
  })

  afterEach(async () => {
    await stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  async function stop(): Promise<void> {
    await preset?.kestrel.stop()
    preset = undefined
  }

  async function start(options: BootOptions = {}, blocks: SerializedBlock[] = BLOCKS): Promise<void> {
    await stop()
    writeFileSync(resolve(appRoot, 'pages.body.json'), JSON.stringify(blockSchema(blocks)))
    preset = await bootPlaygroundPreset(appRoot, { roles: { admin: ['*'] }, anonymous: ['media.read'] }, options)
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }

  async function run(
    pipeline: string,
    input: { params?: Record<string, string>; query?: Record<string, unknown>; body?: Record<string, unknown> } = {},
  ): Promise<Answer> {
    const answer = await preset!.call(pipeline, pipeline, {
      headers,
      ...input,
      query: { locale: 'de', ...input.query },
    })
    return {
      status: answer.status,
      error: answer.error,
      result: boundaryCast<Record<string, unknown>>(answer.result ?? {}, 'host'),
      details: boundaryCast<Record<string, unknown>>(('details' in answer ? answer.details : undefined) ?? {}, 'host'),
    }
  }

  const read = async (id: string): Promise<Record<string, unknown>> =>
    (await run('readAnyPage', { params: { id } })).result
  const version = async (id: string): Promise<string> => String((await read(id)).updatedAt)

  async function create(body: unknown, status = 'draft', slug = 'page'): Promise<Answer> {
    return run('createPage', { body: { locale: 'de', slug, title: 'Page', status, body } })
  }

  async function created(body: unknown, status = 'draft', slug = 'page'): Promise<string> {
    const answer = await create(body, status, slug)
    expect(answer.status, answer.error).toBe(200)
    return String(answer.result.id)
  }

  async function update(id: string, body: Record<string, unknown>): Promise<Answer> {
    return run('updatePage', {
      params: { id },
      query: { expectedUpdatedAt: await version(id) },
      body: { locale: 'de', ...body },
    })
  }

  function expectIncomplete(answer: Answer, status = 400): void {
    expect(answer.status, answer.error).toBe(status)
    expect(JSON.stringify(answer.details)).toContain(GAP)
  }

  describe('a content migration', () => {
    const emptied = (status: string): BootOptions => ({
      migrations: {
        migrations: [{ id: 'm1', collection: 'pages', up: () => ({ title: '' }) }],
        mode: status === 'off' ? 'off' : 'apply',
      },
    })

    it('may leave a draft with a gap', async () => {
      await start(emptied('off'))
      const id = await created(complete)
      await start(emptied('apply'))
      expect((await read(id)).title).toBeNull()
    }, 60_000)

    it('may not leave a live page with one', async () => {
      await start(emptied('off'))
      await created(complete, 'published')
      await expect(start(emptied('apply'))).rejects.toThrow('it leaves required places of a live document empty: title')
    }, 60_000)
  })

  describe('in a draft', () => {
    it.each([
      ['an empty text', { heading: '', rows: [] }],
      ['a null', { heading: null, rows: [{ label: null }] }],
      ['a missing member', {}],
      ['a date range with one end', { heading: 'x', period: { from: 1, to: null } }],
    ])(
      'is saved with %s',
      async (_name, props) => {
        await start()
        const answer = await create([{ id: 't', type: 'teaser', props }])
        expect(answer.status, answer.error).toBe(200)
      },
      60_000,
    )

    it('still refuses a value of the wrong type', async () => {
      await start()
      expect((await create([{ id: 't', type: 'teaser', props: { heading: 7 } }])).status).toBe(400)
    }, 60_000)
  })

  it('refuses to create a live page without a workflow', async () => {
    await start()
    expectIncomplete(await create(gapped, 'published'))
    expect((await run('listPages', { query: {} })).result.total).toBe(0)
  }, 60_000)

  it('refuses to save a live page, which stays as it was', async () => {
    await start()
    const id = await created(complete, 'published')
    expectIncomplete(await update(id, { body: gapped }))
    expect((await read(id)).body).toEqual(complete)
  }, 60_000)

  it('refuses to publish a draft by its status alone, as the list does for a selection', async () => {
    await start()
    const id = await created(gapped)
    expectIncomplete(await update(id, { status: 'published' }))
    expect((await read(id)).status).toBe('draft')
  }, 60_000)

  it('skips a hidden block and the blocks inside it', async () => {
    await start()
    const hidden = [
      { id: 's', type: 'section', hidden: true, props: {}, slots: { main: [teaser('', null)] } },
      { ...teaser(''), hidden: true },
    ]
    expect((await create(hidden, 'published')).status).toBe(200)
  }, 60_000)

  it('refuses to set settings with an empty required field', async () => {
    await start()
    const current = (await run('getSettings')).result.updatedAt ?? 0
    const answer = await run('setSettings', {
      query: { expectedUpdatedAt: String(current) },
      body: { locale: 'de', title: '', mounts: { blog: null } },
    })
    expect(answer.status, answer.error).toBe(400)
    expect(JSON.stringify(answer.details)).toContain('/title')
  }, 60_000)

  it('sets complete redirect rules', async () => {
    await start()
    const current = (await run('getRedirects')).result.updatedAt ?? 0
    const answer = await run('setRedirects', {
      query: { expectedUpdatedAt: String(current) },
      body: { rules: [{ from: '/a', to: '/b' }] },
    })
    expect(answer.status, answer.error).toBe(200)
    const steps = JSON.stringify(
      preset!.kestrel.describe().pipelines.find((pipeline) => pipeline.name === 'setRedirects')?.steps,
    )
    expect(steps).toContain('content.complete:redirects')
  }, 60_000)

  it('refuses to publish through a transition', async () => {
    await start({ features: ['workflow'] })
    const id = await created(gapped)
    const answer = await run('transitionPagePublish', {
      params: { id },
      query: { expectedUpdatedAt: await version(id) },
      body: {},
    })
    expectIncomplete(answer, 409)
    expect((await read(id)).status).toBe('draft')
  }, 60_000)

  it('plans a publish, and reports it as missed when it is due', async () => {
    await start({ features: ['workflow'] })
    const id = await created(gapped)
    const planned = await run('scheduleTransitionPagePublish', { params: { id }, body: { at: Date.now() + 60_000 } })
    expect(planned.status, planned.error).toBe(200)
    const persistence = preset!.kestrel.contracts.find(PERSISTENCE)
    if (persistence === undefined) throw new Error('expected persistence@2')
    await persistence.updateMany('workflow_schedules', { documentId: id }, { at: Date.now() - 1000 })
    const emitted = await preset!.kestrel.run('emitDueTransitions', { trigger: { kind: 'cron', name: '* * * * *' } })
    expect(emitted.status, emitted.error).toBe(200)
    let messages = ''
    for (let attempt = 0; attempt < 50 && !messages.includes('workflow.missed'); attempt++) {
      await new Promise((done) => setTimeout(done, 100))
      messages = JSON.stringify((await run('inboxMessages')).result)
    }
    expect(messages).toContain('incomplete')
    expect((await read(id)).status).toBe('draft')
  }, 60_000)

  it('keeps a working copy with an empty required place and refuses to apply it', async () => {
    await start({ workingCopy: true })
    const id = await created(complete, 'published')
    const saved = await run('savePageWorkingCopy', {
      params: { id },
      query: { expectedUpdatedAt: await version(id) },
      body: { locale: 'de', slug: 'page', title: 'Page', body: gapped },
    })
    expect(saved.status, saved.error).toBe(200)
    const copy = (await run('pageWorkingCopy', { params: { id } })).result
    const applied = await run('applyPageWorkingCopy', {
      params: { id },
      query: { expectedUpdatedAt: String(copy.updatedAt) },
    })
    expectIncomplete(applied)
    expect((await read(id)).body).toEqual(complete)
    expect((await run('pageWorkingCopy', { params: { id } })).result.snapshot).toMatchObject({ body: gapped })
  }, 60_000)

  it('refuses to restore a revision onto a live page, and says that the revision stays', async () => {
    await start({}, LAX)
    const id = await created(gapped, 'published')
    await start()
    await new Promise((done) => setTimeout(done, 5))
    expect((await update(id, { body: complete })).status).toBe(200)
    const listed = boundaryCast<{ id: string; createdAt: number }[]>(
      (await run('pageRevisions', { params: { id } })).result.items,
      'host',
    )
    const first = [...listed].sort((a, b) => a.createdAt - b.createdAt)[0]!.id
    const restored = await run('restorePageRevision', {
      params: { id, revisionId: first },
      query: { expectedUpdatedAt: await version(id) },
      body: {},
    })
    if (restored.status === 200) throw new Error(`restored: ${JSON.stringify(restored.result)}`)
    expectIncomplete(restored)
    expect(restored.error).toContain(first)
    expect((await read(id)).body).toEqual(complete)
  }, 60_000)

  it('takes a stored live page with a gap back from the trash offline and names the gaps', async () => {
    await start({}, LAX)
    const id = await created(gapped, 'published')
    await start()
    expect((await run('deletePage', { params: { id } })).status).toBe(200)
    const items = boundaryCast<{ id: string; documentId: string }[]>((await run('listPagesTrash')).result.items, 'host')
    const entry = items.find((item) => item.documentId === id)!.id
    const restored = await run('restorePageFromTrash', { params: { entry }, query: { confirmed: 'true' }, body: {} })
    expect(restored.status, restored.error).toBe(200)
    expect(JSON.stringify(restored.result._incomplete)).toContain(GAP)
    expect((await read(id)).status).toBe('draft')
  }, 60_000)

  it.each([
    ['in & live', 'a+b'],
    ['100%25', 'not yet'],
  ])(
    'judges a model whose states are named %j and %j',
    async (live, draft) => {
      await start({
        pageFields: { status: { type: 'enum', options: [draft, live], required: true, localized: true } },
        pagesWorkflow: { live, draft },
      })
      expectIncomplete(await create(gapped, live))
      const answer = await create(complete, live)
      expect(answer.status, answer.error).toBe(200)
    },
    60_000,
  )

  const SHARED_STATUS: BootOptions = {
    pageFields: { status: { type: 'enum', options: ['draft', 'finished', 'published'], required: true } },
  }

  async function translated(body: unknown, english: unknown): Promise<string> {
    const id = await created(body, 'published')
    const answer = await run('updatePage', {
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: await version(id) },
      body: { locale: 'en', slug: 'page-en', title: 'Page', body: english, status: 'published' },
    })
    expect(answer.status, answer.error).toBe(200)
    return id
  }

  async function restoredTranslation(options: BootOptions): Promise<{ id: string; answer: Answer }> {
    await start(options, LAX)
    const id = await translated(complete, gapped)
    await start(options)
    expect(
      (
        await run('deletePageTranslation', {
          params: { id },
          query: { locale: 'en', expectedUpdatedAt: await version(id) },
        })
      ).status,
    ).toBe(200)
    const items = boundaryCast<{ id: string; documentId: string }[]>((await run('listPagesTrash')).result.items, 'host')
    const entry = items.find((item) => item.documentId === id)!.id
    const answer = await run('restorePageTranslationFromTrash', {
      params: { entry },
      query: { confirmed: 'true', expectedUpdatedAt: await version(id) },
      body: {},
    })
    expect(answer.status, answer.error).toBe(200)
    expect(JSON.stringify(answer.result._incomplete)).toContain(GAP)
    return { id, answer }
  }

  const inEnglish = async (id: string): Promise<Record<string, unknown>> =>
    (await run('readAnyPage', { params: { id }, query: { locale: 'en' } })).result

  it('brings a translation with a gap back from the trash unpublished, where each language has its state', async () => {
    const { id } = await restoredTranslation({})
    expect((await inEnglish(id)).status).toBe('draft')
    expect((await read(id)).status).toBe('published')
  }, 60_000)

  it('brings a translation with a gap back published, where the languages share the state', async () => {
    const { id } = await restoredTranslation(SHARED_STATUS)
    expect((await inEnglish(id)).status).toBe('published')
  }, 60_000)

  const trashed = async (id: string, kind: string): Promise<string> => {
    const items = boundaryCast<{ id: string; kind: string; documentId: string; translations?: { id: string }[] }[]>(
      (await run('listPagesTrash')).result.items,
      'host',
    )
    const entry = items.find((item) => item.documentId === id)
    return String(kind === 'document' ? entry?.id : (entry?.translations?.[0]?.id ?? entry?.id))
  }

  it('takes a live page whose languages share address and state back offline, and lets it go live again with its translation', async () => {
    await start({ pageFields: { ...SHARED_STATUS.pageFields, slug: { type: 'slug', required: true } } })
    const id = await created(complete)
    const english = await run('updatePage', {
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: await version(id) },
      body: { locale: 'en', title: 'Page in English', body: complete },
    })
    expect(english.status, english.error).toBe(200)
    expect((await update(id, { status: 'published' })).status).toBe(200)
    expect((await run('deletePage', { params: { id } })).status).toBe(200)
    const [document, translation] = [await trashed(id, 'document'), await trashed(id, 'translation')]

    const question = await run('restorePageFromTrash', { params: { entry: document }, body: {} })
    expect(question).toMatchObject({
      status: 409,
      details: { reason: 'confirm', written: 'draft', gaps: [{ locale: 'en', paths: ['/title'] }] },
    })
    const restored = await run('restorePageFromTrash', {
      params: { entry: document },
      query: { confirmed: 'true' },
      body: {},
    })
    expect(restored.status, restored.error).toBe(200)
    expect(restored.result).toMatchObject({
      status: 'draft',
      _incomplete: { gaps: [{ locale: 'en', paths: ['/title'] }] },
    })
    const back = await run('restorePageTranslationFromTrash', {
      params: { entry: translation },
      query: { expectedUpdatedAt: await version(id) },
      body: {},
    })
    expect(back.status, back.error).toBe(200)
    const published = await update(id, { status: 'published' })
    expect(published.status, published.error).toBe(200)
    expect(await inEnglish(id)).toMatchObject({ title: 'Page in English', status: 'published' })
  }, 60_000)

  it('brings such a page back live where its route needs no translated fields', async () => {
    await start({
      pageFields: { ...SHARED_STATUS.pageFields, slug: { type: 'slug', required: true } },
      translatedFieldsOptional: true,
    })
    const id = await created(complete)
    const english = await run('updatePage', {
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: await version(id) },
      body: { locale: 'en', title: 'Page in English', body: complete },
    })
    expect(english.status, english.error).toBe(200)
    expect((await update(id, { status: 'published' })).status).toBe(200)
    expect((await run('deletePage', { params: { id } })).status).toBe(200)
    const document = await trashed(id, 'document')

    const question = await run('restorePageFromTrash', { params: { entry: document }, body: {} })
    expect(question).toMatchObject({ status: 409, details: { reason: 'confirm' } })
    expect(question.details.written).toBeUndefined()
    const restored = await run('restorePageFromTrash', {
      params: { entry: document },
      query: { confirmed: 'true' },
      body: {},
    })
    expect(restored.status, restored.error).toBe(200)
    expect(restored.result).toMatchObject({ status: 'published' })
    const visitor = await run('resolvePage', { params: { path: 'page' } })
    expect(visitor.status, visitor.error).toBe(200)
  }, 60_000)

  it('refuses an unfinished translation for a live page whose languages share the state, and takes it back once the page is offline', async () => {
    await start(SHARED_STATUS)
    const id = await created(complete)
    const english = await run('updatePage', {
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: await version(id) },
      body: { locale: 'en', slug: 'page-en' },
    })
    expect(english.status, english.error).toBe(200)
    expect((await run('deletePage', { params: { id } })).status).toBe(200)
    const [document, entry] = [await trashed(id, 'document'), await trashed(id, 'translation')]
    expect((await run('restorePageFromTrash', { params: { entry: document }, body: {} })).status).toBe(200)
    expect((await update(id, { status: 'published' })).status).toBe(200)
    const restore = async (): Promise<Answer> =>
      run('restorePageTranslationFromTrash', {
        params: { entry },
        query: { confirmed: 'true', expectedUpdatedAt: await version(id) },
        body: {},
      })

    expect(await restore()).toMatchObject({
      status: 400,
      details: { fields: [{ field: 'slug', reason: 'translationIncomplete', locale: 'en' }] },
    })
    expect((await update(id, { status: 'draft' })).status).toBe(200)
    const back = await restore()
    expect(back.status, back.error).toBe(200)
    expect((await inEnglish(id)).slug).toBe('page-en')
  }, 60_000)

  it('refuses to empty a shared field that another language shows live', async () => {
    const options: BootOptions = { pageFields: { layout: { type: 'text', required: true } } }
    await start(options)
    const made = await run('createPage', {
      body: { locale: 'de', slug: 'page', title: 'Page', status: 'draft', layout: 'wide', body: [] },
    })
    const id = String(made.result.id)
    const published = await run('updatePage', {
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: await version(id) },
      body: { locale: 'en', slug: 'page-en', title: 'Page', status: 'published', body: [] },
    })
    expect(published.status, published.error).toBe(200)
    const emptied = await update(id, { layout: '' })
    expect(emptied.status, emptied.error).toBe(400)
    expect(JSON.stringify(emptied.details)).toContain('/layout')
    expect((await read(id)).layout).toBe('wide')
  }, 60_000)

  it.each([
    ['text', { type: 'text' }, 'a'],
    ['number', { type: 'number' }, 1],
    ['date', { type: 'date' }, 1_000],
    ['choice', { type: 'enum', options: ['a', 'b'] }, 'a'],
    ['boolean', { type: 'boolean' }, true],
    ['reference', { type: 'ref', to: 'departments' }, 'department'],
    ['media', { type: 'ref', to: 'media' }, 'media'],
    ['rich text', { type: 'richtext' }, '<p>a</p>'],
    ['JSON', { type: 'json' }, { a: 1 }],
    ['color', { type: 'color' }, '#000000'],
    ['date range', { type: 'dateRange' }, { from: 1, to: 2 }],
  ])(
    'saves a draft whose emptied %s field is sent as null, and does not put it live',
    async (_name, declared, filled) => {
      await start({
        pageFields: { probe: boundaryCast<ContentFieldDefinition>({ ...declared, required: true }, 'ast') },
      })
      const stored = filled === 'department' ? await departmentId() : filled === 'media' ? await mediaId() : filled
      const made = await run('createPage', {
        body: { locale: 'de', slug: 'page', title: 'Page', status: 'draft', body: [], probe: stored },
      })
      expect(made.status, made.error).toBe(200)
      const id = String(made.result.id)
      const emptied = await update(id, { title: 'Kept', probe: null })
      expect(emptied.status, emptied.error).toBe(200)
      expect(await read(id)).toMatchObject({ title: 'Kept', probe: null })
      const published = await update(id, { status: 'published' })
      expect(published.status, published.error).toBe(400)
      expect(JSON.stringify(published.details)).toContain('/probe')
    },
    60_000,
  )

  async function departmentId(): Promise<string> {
    const made = await run('createDepartments', { body: { locale: 'de', name: 'Sales' } })
    expect(made.status, made.error).toBe(200)
    return String(made.result.id)
  }

  async function mediaId(): Promise<string> {
    const data = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    )
    const made = await preset!.kestrel.run('uploadMedia', {
      trigger: { kind: 'http', name: 'uploadMedia' },
      headers,
      files: [{ field: 'file', filename: 'a.png', contentType: 'image/png', data }],
    })
    expect(made.status, made.error).toBe(200)
    return String(boundaryCast<{ id: string }>(made.result, 'host').id)
  }

  it('refuses redirect rules with a gap', async () => {
    await start()
    const current = (await run('getRedirects')).result.updatedAt ?? 0
    const answer = await run('setRedirects', {
      query: { expectedUpdatedAt: String(current) },
      body: { rules: [{ from: '', to: '/b' }] },
    })
    expect(answer.status, answer.error).toBe(400)
    expect((await run('getRedirects')).result.rules ?? []).toEqual([])
  }, 60_000)

  it('refuses to approve a page in review that has a gap', async () => {
    const options: BootOptions = {
      features: ['workflow'],
      workflow: { pages: 'review' },
      pageFields: {
        status: { type: 'enum', options: ['draft', 'review', 'published'], required: true, localized: true },
      },
    }
    await start(options, LAX)
    const id = await created(gapped)
    const submitted = await run('transitionPageSubmit', {
      params: { id },
      query: { expectedUpdatedAt: await version(id) },
      body: {},
    })
    expect(submitted.status, submitted.error).toBe(200)
    await start(options)
    const user = await run('createUser', {
      body: { username: 'second', password: 'second-reviewer-1', roles: ['admin'] },
    })
    expect(user.status, user.error).toBe(200)
    headers = await preset!.login('second', 'second-reviewer-1')
    const approved = await run('transitionPageApprove', {
      params: { id },
      query: { expectedUpdatedAt: await version(id) },
      body: {},
    })
    expectIncomplete(approved, 409)
    expect((await read(id)).status).toBe('review')
  }, 60_000)

  describe('stored before required places were judged', () => {
    async function stored(options: BootOptions = {}): Promise<string> {
      await start(options, LAX)
      const id = await created(gapped, 'published')
      await start(options)
      return id
    }

    it('refuses to save the live page unchanged', async () => {
      const id = await stored()
      expectIncomplete(await update(id, { title: 'New' }))
    }, 60_000)

    it('saves the unchanged body as a working copy', async () => {
      const id = await stored({ workingCopy: true })
      const saved = await run('savePageWorkingCopy', {
        params: { id },
        query: { expectedUpdatedAt: await version(id) },
        body: { locale: 'de', slug: 'page', title: 'New', body: gapped },
      })
      expect(saved.status, saved.error).toBe(200)
    }, 60_000)

    it('takes the page offline', async () => {
      const id = await stored()
      const answer = await update(id, { status: 'draft' })
      expect(answer.status, answer.error).toBe(200)
    }, 60_000)

    it('removes a translation and deletes the page', async () => {
      const id = await stored()
      expect(
        (
          await run('updatePage', {
            params: { id },
            query: { locale: 'en', expectedUpdatedAt: await version(id) },
            body: { locale: 'en', slug: 'page-en', title: 'Page', status: 'draft', body: [] },
          })
        ).status,
      ).toBe(200)
      const removed = await run('deletePageTranslation', {
        params: { id },
        query: { locale: 'en', expectedUpdatedAt: await version(id) },
      })
      expect(removed.status, removed.error).toBe(200)
      expect((await run('deletePage', { params: { id } })).status).toBe(200)
    }, 60_000)
  })

  describe('in an import', () => {
    async function job(pipeline: string, input: Parameters<typeof run>[1] = {}): Promise<Record<string, unknown>> {
      const answer = await run(pipeline, input)
      expect(answer.status, answer.error).toBe(200)
      return answer.result
    }

    async function until(pipeline: string, id: string, phases: readonly string[]): Promise<Record<string, unknown>> {
      const deadline = Date.now() + 30_000
      for (;;) {
        await preset!.kestrel.run('advanceTransfers', { trigger: { kind: 'cron', name: 'advanceTransfers' } })
        const current = await job(pipeline, { params: { id } })
        if (phases.includes(String(current.phase)) || Date.now() > deadline) return current
        await new Promise((done) => setTimeout(done, 50))
      }
    }

    async function exportPages(): Promise<Uint8Array> {
      const id = String((await job('startTransferExport', { body: { content: ['pages'], locales: ['de'] } })).id)
      const exported = await until('readTransferExport', id, ['finished', 'failed'])
      expect(exported.phase).toBe('finished')
      const part = await preset!.kestrel.run('downloadTransferExport', {
        trigger: { kind: 'http', name: 'downloadTransferExport' },
        headers,
        params: { id },
        payload: { part: 0 },
        query: { part: '0' },
      })
      if (!isBinaryResult(part.result))
        throw new Error(`expected the export part, got ${part.status} ${part.error ?? ''}`)
      return part.result.data
    }

    async function importFile(
      file: Uint8Array,
      conflictMode: 'skip' | 'overwrite',
    ): Promise<{ summary: string; report: string }> {
      const id = String(
        (
          await job('createTransferUpload', {
            body: { size: file.length, sha256: createHash('sha256').update(file).digest('hex') },
          })
        ).id,
      )
      const sent = await preset!.kestrel.run('uploadTransferPart', {
        trigger: { kind: 'http', name: 'uploadTransferPart' },
        headers,
        params: { id },
        payload: { part: '0' },
        body: { part: '0' },
        files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: file }],
      })
      expect(sent.status, sent.error).toBe(200)
      await job('stageTransfer', { params: { id } })
      await job('checkTransferJob', { params: { id }, body: { mode: 'migration' } })
      const checked = await until('readTransferJob', id, ['checked', 'failed'])
      expect(checked.phase).toBe('checked')
      await job('confirmTransferJob', { params: { id }, body: { conflictMode } })
      const finished = await until('readTransferJob', id, ['finished', 'failed'])
      expect(finished.phase).toBe('finished')
      return {
        summary: JSON.stringify(finished),
        report: JSON.stringify(await job('readTransferReport', { params: { id } })),
      }
    }

    const transfer: BootOptions = { features: ['eventsQueue', 'transfer'] }

    it('keeps a stored live page when the file would overwrite it with a gap, and writes a new one offline', async () => {
      await start(transfer, LAX)
      const id = await created(gapped, 'published')
      const file = await exportPages()
      expect((await update(id, { body: complete })).status).toBe(200)
      await start(transfer)

      const over = await importFile(file, 'overwrite')
      expect(over.report).toContain('incomplete')
      expect((await read(id)).body).toEqual(complete)

      expect((await run('deletePage', { params: { id } })).status).toBe(200)
      const fresh = await importFile(file, 'skip')
      expect(fresh.report).toContain('incomplete')
      expect(await read(id)).toMatchObject({ status: 'draft', body: storedGap })
    }, 120_000)
  })
})
