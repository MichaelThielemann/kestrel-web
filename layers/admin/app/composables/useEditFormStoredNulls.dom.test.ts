import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { useEditForm } from './useEditForm'

const { schema } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
    type,
    required: false,
    unique: false,
    localized: true,
    ...rest,
  })
  const status = field('choice', {
    required: true,
    options: { choices: ['draft', 'published'].map((value) => ({ value, label: value })) },
  })
  const copyPath = '/admin/halls/:id/working-copy'
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      {
        name: 'halls',
        mode: 'multi',
        translatable: true,
        routed: false,
        published: false,
        hasSlug: false,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: false },
        editor: 'fields',
        nav: true,
        placement: 'rail',
        fields: { title: field('text', { required: true }), hint: field('text'), status },
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        capabilities: {
          readAny: { method: 'GET', path: '/admin/halls/:id' },
          update: { method: 'PATCH', path: '/halls/:id' },
          workingCopy: { method: 'GET', path: copyPath },
          saveWorkingCopy: { method: 'PUT', path: copyPath },
          applyWorkingCopy: { method: 'POST', path: `${copyPath}/apply` },
          discardWorkingCopy: { method: 'DELETE', path: copyPath },
        },
      },
    ],
    features: [],
    capabilities: {},
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const drafts = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../utils/draft-store', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  browserDraftStore: () => ({
    get: (key: string) => Promise.resolve(drafts.get(key)),
    put: (key: string, entry: unknown) => {
      drafts.set(key, entry)
      return Promise.resolve()
    },
    remove: (key: string) => {
      drafts.delete(key)
      return Promise.resolve()
    },
  }),
}))
vi.mock('#kestrel-admin/composables/useAuth', async (original) => {
  const real = await original<{ useAuth: () => Record<string, unknown> }>()
  return {
    ...real,
    useAuth: () => ({ ...real.useAuth(), identity: { value: { id: 'u1' } }, authenticated: { value: true } }),
  }
})

type Fields = Record<string, unknown>

const unregisterAll: (() => void)[] = []
const serve = (path: string, handler: Parameters<typeof registerEndpoint>[1]) => {
  unregisterAll.push(registerEndpoint(path, handler))
}

const closeAll = () => unregisterAll.splice(0).forEach((unregister) => unregister())
afterEach(() => {
  closeAll()
  drafts.clear()
})

async function open(locale: string): Promise<ReturnType<typeof useEditForm>> {
  let form: ReturnType<typeof useEditForm> | null = null
  const Host = defineComponent({
    async setup() {
      form = useEditForm({ collection: 'halls', id: 'h1', locale })
      await form.ready
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Host)
  unregisterAll.push(() => wrapper.unmount())
  if (!form) throw new Error('form did not mount')
  return form
}

function hall(page: Fields, copy: Fields | null, next: { page: Fields; base?: Fields } | null = null) {
  let row: Fields = {
    id: 'h1',
    title: 'Hall',
    status: 'published',
    createdAt: 0,
    updatedAt: 1,
    _translations: { de: true, en: true },
    ...page,
  }
  let saved =
    copy === null
      ? null
      : {
          collection: 'halls',
          documentId: 'h1',
          locale: 'en',
          snapshot: { title: 'Hall', ...copy },
          updatedAt: 30,
          baseUpdatedAt: 1,
          baseRevisionId: null,
          mine: true,
        }
  const sent: { to: string; body: Fields }[] = []
  serve('/api/admin/halls/h1', { method: 'GET', handler: () => row })
  serve('/api/halls/h1', {
    method: 'PATCH',
    handler: async (event) => {
      const body = await readBody<Fields>(event)
      sent.push({ to: 'page', body })
      row = { ...row, ...body, updatedAt: Number(row.updatedAt) + 1 }
      return row
    },
  })
  serve('/api/admin/halls/h1/working-copy', { method: 'GET', handler: () => saved })
  serve('/api/admin/halls/h1/working-copy', {
    method: 'PUT',
    handler: async (event) => {
      const { locale: _locale, ...body } = await readBody<Fields>(event)
      sent.push({ to: 'copy', body })
      if (saved) saved = { ...saved, snapshot: { ...saved.snapshot, ...body }, updatedAt: saved.updatedAt + 1 }
      return saved
    },
  })
  serve('/api/admin/halls/h1/working-copy/apply', {
    method: 'POST',
    handler: (event) => {
      row = { ...row, ...next?.page, updatedAt: 60 }
      setResponseStatus(event, 409)
      return {
        error: 'stale',
        code: 'CONFLICT',
        retryable: false,
        details: {
          reason: 'stale',
          pageChanged: true,
          updatedAt: 60,
          query: getQuery(event).locale,
          ...(next?.base ? { base: { title: 'Hall', ...next.base } } : {}),
        },
      }
    },
  })
  return sent
}

describe('a working copy applied onto a page that changed meanwhile', () => {
  it.each([
    { was: 'By the river', copy: null, now: 'By the river', sends: null },
    { was: 'By the river', copy: null, now: '', sends: null },
    { was: 'By the river', copy: '', now: null, sends: '' },
    { was: '', copy: null, now: '', sends: null },
    { was: null, copy: '', now: null, sends: '' },
    { was: '', copy: '', now: null, sends: null },
    { was: null, copy: null, now: '', sends: '' },
  ])(
    'sends $sends for a text that was $was, is $copy in the copy and $now on the page',
    async ({ was, copy, now, sends }) => {
      const sent = hall(
        { hint: was },
        { hint: copy },
        { page: { hint: now, title: 'Harbour hall' }, base: { hint: was } },
      )
      const form = await open('en')
      expect(await form.applyWorkingCopy()).toBe(false)
      expect(sent).toEqual([{ to: 'copy', body: { title: 'Harbour hall', hint: sends } }])
    },
  )

  it.each([
    [null, ''],
    ['', null],
  ])('sends the text of the copy, %j over %j, where the state the copy began from is unknown', async (copy, now) => {
    const sent = hall({ hint: now }, { hint: copy }, { page: { hint: now } })
    const form = await open('en')
    await form.applyWorkingCopy()
    expect(sent).toEqual([{ to: 'copy', body: { title: 'Hall', hint: copy } }])
  })

  it.each([
    [null, ''],
    ['', null],
  ])(
    'sends the text of the copy, %j over %j, when the page went offline and the copy is saved in the entry',
    async (copy, now) => {
      const sent = hall({ hint: now }, { hint: copy }, { page: { hint: now, status: 'draft' }, base: { hint: now } })
      const form = await open('en')
      await form.applyWorkingCopy()
      expect(sent).toEqual([])
      expect((await form.resolveOverlap([])).ok).toBe(true)
      expect(sent).toEqual([{ to: 'page', body: { locale: 'en', hint: copy } }])
    },
  )
})

describe('a text that is null in one version and empty in the other', () => {
  it.each([
    [null, ''],
    ['', null],
  ])('is a difference between a working copy, %j, and the draft beside it, %j', async (copy, now) => {
    const sent = hall({ hint: now, status: 'draft' }, { hint: copy })
    const form = await open('en')
    expect(form.dirty.value).toBe(false)
    await form.copyLoad.load()
    expect(form.dirty.value).toBe(true)
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toEqual([{ to: 'page', body: { locale: 'en', hint: copy } }])
    expect(form.dirty.value).toBe(false)
  })

  it.each([
    [null, ''],
    ['', null],
  ])('is saved when a version with %j is loaded over %j, and forgotten once typed over', async (version, now) => {
    const sent = hall({ hint: now, status: 'draft' }, null)
    const form = await open('en')
    form.loadSnapshot({ title: 'Hall', hint: version })
    expect(form.dirty.value).toBe(true)
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toEqual([{ to: 'page', body: { locale: 'en', hint: version } }])

    form.loadSnapshot({ title: 'Hall', hint: now })
    form.setField('hint', 'By')
    form.setField('hint', '')
    expect(form.dirty.value).toBe(false)
  })

  it.each([
    [null, 'By the river'],
    [null, ''],
    ['', null],
  ])('is kept in the draft of the browser: a version with %j loaded over %j', async (version, now) => {
    hall({ hint: now, status: 'draft' }, null)
    const left = await open('en')
    left.loadSnapshot({ title: 'Hall', hint: version })
    closeAll()
    await vi.waitFor(() => expect(drafts.size).toBe(1))

    const sent = hall({ hint: now, status: 'draft' }, null)
    const form = await open('en')
    expect(form.draftOffer.value?.changes).toEqual({ hint: '' })
    form.restoreDraft()
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toEqual([{ to: 'page', body: { locale: 'en', hint: version } }])
  })

  it('stays with the text that is set aside when the person takes what another one stored', async () => {
    const page = { hint: 'By the river', status: 'draft' }
    let stored: Fields = {
      id: 'h1',
      title: 'Hall',
      createdAt: 0,
      updatedAt: 1,
      _translations: { de: true, en: true },
      ...page,
    }
    serve('/api/admin/halls/h1', { method: 'GET', handler: () => stored })
    serve('/api/admin/halls/h1/working-copy', { method: 'GET', handler: () => null })
    serve('/api/halls/h1', {
      method: 'PATCH',
      handler: (event) => {
        setResponseStatus(event, 409)
        return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: 9 } }
      },
    })
    const form = await open('en')
    form.loadSnapshot({ title: 'Hall', hint: null })
    stored = { ...stored, hint: 'By the sea', updatedAt: 9 }
    expect((await form.submit()).ok).toBe(false)
    expect(form.conflict.value?.kind).toBe('overlap')
    form.takeStored()
    expect(form.draftOffer.value).toMatchObject({ changes: { hint: '' }, nulls: ['hint'] })
  })

  it('is no change in the default language, which stores both alike', async () => {
    hall({ hint: null, status: 'draft' }, null)
    const form = await open('de')
    form.loadSnapshot({ title: 'Hall', hint: '' })
    expect(form.dirty.value).toBe(false)
  })
})
