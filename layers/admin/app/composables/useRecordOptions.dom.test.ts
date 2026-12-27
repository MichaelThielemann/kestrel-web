import { defineComponent, ref } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { useSchema } from './useSchema'
import type { FieldOption } from '../utils/field-component'
import { useRecordOptions } from './useRecordOptions'
import { useAdminLang } from '#kestrel-admin/composables/useAdminLang'
import { useAdminApi } from './useAdminApi'
import { clearRecordLists } from '../utils/record-lists'

interface UnwrappedRecordOptions {
  options: FieldOption[]
  selected: FieldOption[]
  loading: boolean
  error: boolean
  onSearch: (term: string) => void
}

const choices = [
  { value: 'draft', label: { en: 'Draft', de: 'Entwurf' } },
  { value: 'finished', label: { en: 'Finished', de: 'Fertig' } },
  { value: 'published', label: { en: 'Published', de: 'Veröffentlicht' } },
]

function collection(name: string, withWorkflow: boolean, readable = false): AdminCollection {
  return boundaryCast<AdminCollection>(
    {
      name,
      mode: 'multi',
      translatable: true,
      routed: true,
      published: true,
      hasSlug: true,
      seo: false,
      status: withWorkflow,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      fields: withWorkflow
        ? {
            title: { type: 'text', required: false, unique: false },
            status: { type: 'choice', required: false, unique: false, options: { choices } },
          }
        : { title: { type: 'text', required: false, unique: false } },
      ...(withWorkflow ? { workflow: { field: 'status', live: 'published', draft: 'draft', done: 'finished' } } : {}),
      capabilities: {
        listAll: { method: 'GET', path: `/admin/${name}` },
        ...(readable ? { readAny: { method: 'GET', path: `/admin/${name}/:id` } } : {}),
      },
    },
    'json',
  )
}

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [
    collection('pages', true),
    collection('tags', false),
    collection('news', false, true),
    { ...collection('people', false), fields: { fullName: { type: 'text', required: false, unique: false } } },
  ],
  features: [],
  capabilities: {},
}

type Row = { id: string; title?: string | null; status?: string | null }

const pagesDe: Row[] = [
  { id: 'home', title: 'Startseite', status: 'published' },
  { id: 'news', title: 'News', status: 'published' },
  { id: 'about', title: 'Über uns', status: 'draft' },
  { id: 'imprint', title: 'Impressum', status: 'finished' },
  { id: 'jobs', title: 'Stellen', status: null },
]
const pagesEn: Row[] = [
  { id: 'home', title: 'Home', status: 'draft' },
  { id: 'about', title: null, status: null },
  { id: 'imprint', title: 'Imprint', status: 'published' },
]
const tags: Row[] = [
  { id: 'a', title: 'Alpha' },
  { id: 'b', title: 'Beta' },
]

describe('useRecordOptions status hints', () => {
  const unregister: (() => void)[] = []
  let enDelay = 0

  afterEach(() => {
    enDelay = 0
    unregister.splice(0).forEach((fn) => fn())
    useSchema().clear()
    clearRecordLists()
  })

  async function setup(collectionName: string, locale = 'de', ids: string[] = [], adminLang = 'en') {
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: async (event) => {
          const en = getQuery(event).locale === 'en'
          if (en && enDelay) await new Promise((resolve) => setTimeout(resolve, enDelay))
          return { items: en ? pagesEn : pagesDe, total: 0 }
        },
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/tags', { method: 'GET', handler: () => ({ items: tags, total: tags.length }) }),
    )
    await useSchema().load()
    const coll = ref(collectionName)
    const loc = ref(locale)
    const idList = ref(ids)
    const lang = ref(adminLang)
    const host = await mountSuspended(
      defineComponent({
        setup() {
          useAdminLang().value = lang.value
          return useRecordOptions(coll, idList, loc)
        },
        render: () => null,
      }),
    )
    const api = boundaryCast<UnwrappedRecordOptions>(host.vm, 'host')
    return { host, api, loc, idList }
  }

  const hints = (options: FieldOption[]) => Object.fromEntries(options.map((o) => [o.value, o.hint]))

  it('marks every status that is not live with its status name', async () => {
    const { host, api } = await setup('pages')
    await expect.poll(() => api.options.length).toBe(5)
    expect(hints(api.options)).toEqual({
      home: undefined,
      news: undefined,
      about: 'Draft',
      imprint: 'Finished',
      jobs: 'Draft',
    })
    host.unmount()
  })

  it('names the status in the admin language', async () => {
    const { host, api } = await setup('pages', 'de', [], 'de')
    await expect.poll(() => api.options.length).toBe(5)
    expect(hints(api.options).about).toBe('Entwurf')
    expect(hints(api.options).imprint).toBe('Fertig')
    host.unmount()
  })

  it('never marks records of a collection without a workflow', async () => {
    const { host, api } = await setup('tags')
    await expect.poll(() => api.options.length).toBe(2)
    expect(api.options.every((o) => !('hint' in o) || o.hint === undefined)).toBe(true)
    host.unmount()
  })

  it('names the records of a collection without a title by the field its editor shows, and never by their id', async () => {
    unregister.push(
      registerEndpoint('/api/admin/people', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'p1', fullName: 'Ada' },
            { id: 'p2', fullName: null },
          ],
          total: 2,
        }),
      }),
    )
    const { host, api } = await setup('people')
    await expect.poll(() => api.options.length).toBe(2)
    expect(api.options.map((o) => o.label)).toEqual(['Ada', 'Untitled'])
    host.unmount()
  })

  it('takes the status from the record of the requested content locale', async () => {
    const { host, api, loc } = await setup('pages', 'en')
    await expect.poll(() => api.options.length).toBe(3)
    expect(hints(api.options)).toEqual({ home: 'Draft', about: 'Draft', imprint: undefined })
    loc.value = 'de'
    await expect.poll(() => api.options.length).toBe(5)
    expect(hints(api.options).home).toBeUndefined()
    host.unmount()
  })

  it('ignores a slow response for a content locale that is no longer current', async () => {
    const { host, api, loc } = await setup('pages')
    await expect.poll(() => api.options.length).toBe(5)
    enDelay = 300
    loc.value = 'en'
    await new Promise((resolve) => setTimeout(resolve, 10))
    loc.value = 'de'
    await expect.poll(() => api.options.length).toBe(5)
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(api.options.length).toBe(5)
    expect(hints(api.options)).toEqual({
      home: undefined,
      news: undefined,
      about: 'Draft',
      imprint: 'Finished',
      jobs: 'Draft',
    })
    host.unmount()
  })

  it('carries the hint on the selected record', async () => {
    const { host, api } = await setup('pages', 'de', ['about', 'news'])
    await expect.poll(() => api.selected.find((s) => s.value === 'about')?.hint).toBe('Draft')
    expect(api.selected.find((s) => s.value === 'news')?.hint).toBeUndefined()
    host.unmount()
  })

  it('searches the label only, not the hint', async () => {
    const { host, api } = await setup('pages')
    await expect.poll(() => api.options.length).toBe(5)
    api.onSearch('draft')
    expect(api.options).toEqual([])
    api.onSearch('über')
    expect(api.options.map((o) => o.value)).toEqual(['about'])
    host.unmount()
  })
})

type Doc = { id: string; title: string | null }

describe('useRecordOptions paging and label backfill', () => {
  const unregister: (() => void)[] = []
  let requests: Record<string, unknown>[] = []
  let reads: string[] = []

  afterEach(() => {
    requests = []
    reads = []
    unregister.splice(0).forEach((fn) => fn())
    useSchema().clear()
    clearRecordLists()
  })

  const news = (count: number): Doc[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `n${String(count - i).padStart(3, '0')}`,
      title: `News ${count - i}`,
    }))

  async function setup(options: {
    lists: Record<string, Doc[]>
    pageSize?: number
    readable?: Record<string, Record<string, Doc>>
    failList?: boolean
    failRead?: string[]
    listDelay?: number
    locale?: string
    ids?: string[]
  }) {
    const pageSize = options.pageSize ?? 50
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/news', {
        method: 'GET',
        handler: async (event) => {
          const query = getQuery(event)
          requests.push(query)
          if (options.listDelay) await new Promise((resolve) => setTimeout(resolve, options.listDelay))
          if (options.failList) throw createError({ statusCode: 500 })
          const all = options.lists[String(query.locale)] ?? []
          const offset = Number(query.offset ?? 0)
          return { items: all.slice(offset, offset + pageSize), total: all.length }
        },
      }),
    )
    for (const [id, byLocale] of Object.entries(options.readable ?? {})) {
      unregister.push(
        registerEndpoint(`/api/admin/news/${id}`, {
          method: 'GET',
          handler: (event) => {
            reads.push(`${id}:${String(getQuery(event).locale)}`)
            const doc = byLocale[String(getQuery(event).locale)]
            if (!doc) throw createError({ statusCode: 404 })
            return doc
          },
        }),
      )
    }
    for (const id of options.failRead ?? []) {
      unregister.push(
        registerEndpoint(`/api/admin/news/${id}`, {
          method: 'GET',
          handler: () => {
            reads.push(`${id}:failed`)
            throw createError({ statusCode: 503 })
          },
        }),
      )
    }
    await useSchema().load()
    const coll = ref('news')
    const loc = ref(options.locale ?? 'de')
    const idList = ref(options.ids ?? [])
    const host = await mountSuspended(
      defineComponent({
        setup() {
          useAdminLang().value = 'en'
          return useRecordOptions(coll, idList, loc)
        },
        render: () => null,
      }),
    )
    return { host, api: boundaryCast<UnwrappedRecordOptions>(host.vm, 'host'), idList, loc }
  }

  it('asks for the most recently changed records first', async () => {
    const { host, api } = await setup({ lists: { de: news(3) } })
    await expect.poll(() => api.options.length).toBe(3)
    expect(requests.every((q) => q.sort === '-updatedAt')).toBe(true)
    host.unmount()
  })

  it('shows the title of a chosen record that is not in the list', async () => {
    const { host, api } = await setup({
      lists: { de: news(3) },
      readable: { old: { de: { id: 'old', title: 'Old story' } } },
      ids: ['old'],
    })
    await expect.poll(() => api.selected[0]?.label).toBe('Old story')
    expect(reads).toEqual(['old:de'])
    host.unmount()
  })

  it('reads a record without a title of its own in the primary locale as well', async () => {
    const { host, api } = await setup({
      lists: { de: news(3), en: news(3) },
      readable: { old: { en: { id: 'old', title: null }, de: { id: 'old', title: 'Alte Meldung' } } },
      ids: ['old'],
      locale: 'en',
    })
    await expect.poll(() => api.selected[0]?.label).toBe('Alte Meldung (DE)')
    host.unmount()
  })

  it('names a chosen record that cannot be read as not found instead of showing its id', async () => {
    const { host, api } = await setup({ lists: { de: news(3) }, readable: {}, ids: ['gone'] })
    await expect.poll(() => api.selected[0]?.label).toBe('Entry not found')
    expect(api.selected).toEqual([{ value: 'gone', label: 'Entry not found', placeholder: true, missing: true }])
    host.unmount()
  })

  it('says a chosen record is not loaded, not that it is gone, when the read fails for another reason than not found', async () => {
    const { host, api } = await setup({ lists: { de: news(3) }, failRead: ['old'], ids: ['old', 'gone'] })
    await expect.poll(() => api.selected[1]?.label).toBe('Entry not found')
    expect(api.selected[0]).toEqual({ value: 'old', label: 'Not loaded', placeholder: true })
    expect(api.selected[1]?.placeholder).toBe(true)
    host.unmount()
  })

  it('reads chosen records only after the first page of the list arrived, and not the ones on that page', async () => {
    const { host, api } = await setup({
      lists: { de: news(120) },
      pageSize: 50,
      readable: { old: { de: { id: 'old', title: 'Old story' } }, n120: { de: { id: 'n120', title: 'News 120' } } },
      ids: ['n120', 'old'],
      listDelay: 300,
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(requests).toHaveLength(1)
    expect(reads).toEqual([])
    await expect.poll(() => reads).toEqual(['old:de'])
    await expect.poll(() => api.loading).toBe(false)
    expect(reads).toEqual(['old:de'])
    expect(api.selected.map((o) => o.label)).toEqual(['News 120', 'Old story'])
    host.unmount()
  })

  it('shows a neutral loading label, not the id, until the chosen record is read', async () => {
    const { host, api } = await setup({
      lists: { de: news(3) },
      readable: { old: { de: { id: 'old', title: 'Old story' } } },
      ids: ['old'],
      listDelay: 400,
    })
    expect(api.selected[0]?.label).toBe('Loading…')
    expect(api.selected[0]?.placeholder).toBe(true)
    await expect.poll(() => api.selected[0]?.label).toBe('Old story')
    expect(api.selected[0]?.placeholder).toBeUndefined()
    host.unmount()
  })

  it('reads only the chosen records that the list does not contain, and again when the choice changes', async () => {
    const { host, api, idList } = await setup({
      lists: { de: news(3) },
      readable: {
        old: { de: { id: 'old', title: 'Old story' } },
        older: { de: { id: 'older', title: 'Older story' } },
      },
      ids: ['n001', 'old'],
    })
    await expect.poll(() => api.selected[1]?.label).toBe('Old story')
    expect(reads).toEqual(['old:de'])
    idList.value = ['n001', 'old', 'older']
    await expect.poll(() => api.selected[2]?.label).toBe('Older story')
    expect(reads).toEqual(['old:de', 'older:de'])
    host.unmount()
  })

  it('offers every record of a long collection and finds them by search', async () => {
    const { host, api } = await setup({ lists: { de: news(250) } })
    await expect.poll(() => api.options.length).toBe(250)
    expect(api.options[0]?.value).toBe('n250')
    api.onSearch('news 1')
    expect(api.options.map((o) => o.value)).toContain('n001')
    api.onSearch('news 250')
    expect(api.options.map((o) => o.value)).toEqual(['n250'])
    host.unmount()
  })

  it('sends no limit and follows the pages of the server', async () => {
    const { host, api } = await setup({ lists: { de: news(120) }, pageSize: 50 })
    await expect.poll(() => api.options.length).toBe(120)
    expect(requests.map((q) => q.offset)).toEqual(['0', '49', '98'])
    expect(requests.every((q) => !('limit' in q))).toBe(true)
    host.unmount()
  })

  it('stops after the cap of listed records', async () => {
    const { host, api } = await setup({ lists: { de: news(2300) }, pageSize: 500 })
    await expect.poll(() => api.options.length).toBe(2000)
    await expect.poll(() => api.loading).toBe(false)
    expect(requests).toHaveLength(5)
    host.unmount()
  })

  it('reports a failed list instead of an empty one', async () => {
    const { host, api } = await setup({ lists: {}, failList: true })
    await expect.poll(() => api.error).toBe(true)
    expect(api.options).toEqual([])
    expect(api.loading).toBe(false)
    host.unmount()
  })

  it('has no error after a successful list', async () => {
    const { host, api } = await setup({ lists: { de: news(2) } })
    await expect.poll(() => api.options.length).toBe(2)
    expect(api.error).toBe(false)
    host.unmount()
  })
})

describe('useRecordOptions shared lists', () => {
  const unregister: (() => void)[] = []
  let requests: Record<string, unknown>[] = []
  let rows: Record<string, Row[]> = {}

  afterEach(() => {
    requests = []
    unregister.splice(0).forEach((fn) => fn())
    useSchema().clear()
    clearRecordLists()
    vi.restoreAllMocks()
  })

  async function setup() {
    rows = {
      de: [
        { id: 'home', title: 'Startseite', status: 'published' },
        { id: 'about', title: 'Über uns', status: 'draft' },
      ],
      en: [
        { id: 'home', title: 'Home', status: 'published' },
        { id: 'about', title: null, status: null },
      ],
    }
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: async (event) => {
          const query = getQuery(event)
          requests.push(query)
          await new Promise((resolve) => setTimeout(resolve, 50))
          const items = (rows[String(query.locale)] ?? []).map((row) => ({
            ...row,
            body: [{ type: 'text', props: { text: 'x'.repeat(2000) } }],
          }))
          return { items, total: items.length }
        },
      }),
    )
    unregister.push(registerEndpoint('/api/admin/pages', { method: 'POST', handler: () => ({ ok: true }) }))
    await useSchema().load()
  }

  async function field(locale: string, ids: string[] = []) {
    const host = await mountSuspended(
      defineComponent({
        setup() {
          useAdminLang().value = 'en'
          return useRecordOptions(ref('pages'), ref(ids), ref(locale))
        },
        render: () => null,
      }),
    )
    return { host, api: boundaryCast<UnwrappedRecordOptions>(host.vm, 'host') }
  }

  async function write() {
    const host = await mountSuspended(defineComponent({ setup: () => ({ api: useAdminApi() }), render: () => null }))
    await boundaryCast<{ api: ReturnType<typeof useAdminApi> }>(host.vm, 'host').api(
      { method: 'POST', path: '/admin/pages' },
      { body: {} },
    )
    host.unmount()
  }

  it('loads the list of a collection once per locale for eight fields', async () => {
    await setup()
    const fields = []
    for (let i = 0; i < 8; i += 1) fields.push(await field(i % 2 === 0 ? 'de' : 'en'))
    for (const { api } of fields) await expect.poll(() => api.loading).toBe(false)
    expect(requests.map((q) => q.locale).sort()).toEqual(['de', 'en'])
    expect(fields[0]?.api.options.map((o) => [o.value, o.label, o.hint])).toEqual([
      ['home', 'Startseite', undefined],
      ['about', 'Über uns', 'Draft'],
    ])
    expect(fields[1]?.api.options.map((o) => [o.value, o.label])).toEqual([
      ['home', 'Home'],
      ['about', 'Über uns (DE)'],
    ])
    fields.forEach(({ host }) => host.unmount())
  })

  it('shows a created, renamed or deleted record in a field opened after the change', async () => {
    await setup()
    const before = await field('de')
    await expect.poll(() => before.api.options.length).toBe(2)
    rows.de = [
      { id: 'home', title: 'Willkommen', status: 'published' },
      { id: 'team', title: 'Team', status: 'draft' },
    ]
    await write()
    const after = await field('de', ['about'])
    await expect.poll(() => after.api.options.map((o) => o.label)).toEqual(['Willkommen', 'Team'])
    expect(requests).toHaveLength(2)
    before.host.unmount()
    after.host.unmount()
  })

  it('loads the list again once it is older than half a minute', async () => {
    await setup()
    const first = await field('de')
    await expect.poll(() => first.api.loading).toBe(false)
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31_000)
    const second = await field('de')
    await expect.poll(() => second.api.loading).toBe(false)
    expect(requests).toHaveLength(2)
    first.host.unmount()
    second.host.unmount()
  })
})
