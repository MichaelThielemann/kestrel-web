import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { RecordRef } from '../utils/referrer-label'
import { shareReferrerReads, useReferrerLabels } from './useReferrerLabels'

const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }

function pagesCollection(readAny: boolean): AdminSchema['collections'][number] {
  return {
    name: 'pages',
    mode: 'multi',
    translatable: true,
    routed: true,
    published: true,
    hasSlug: true,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: { title: titleField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    capabilities: readAny ? { readAny: { method: 'GET', path: '/admin/pages/:id' } } : {},
  }
}

const { schema, apiHandler } = vi.hoisted(() => {
  const schema: { value: AdminSchema } = {
    value: {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [],
      features: [],
      capabilities: {},
    },
  }
  const apiHandler = {
    fn: (_path: string, _locale?: string, _background?: boolean, _signal?: AbortSignal): Promise<unknown> =>
      Promise.reject(new Error('not stubbed')),
  }
  return { schema, apiHandler }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema.value),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () =>
    () =>
    (route: { path: string }, options?: { query?: { locale?: string }; background?: boolean; signal?: AbortSignal }) =>
      apiHandler.fn(route.path, options?.query?.locale, options?.background, options?.signal),
)

async function mountProbe(refs: RecordRef[], background?: () => boolean) {
  let api: ReturnType<typeof useReferrerLabels> | undefined
  const list = ref(refs)
  const Probe = defineComponent({
    setup() {
      api = useReferrerLabels(list, background)
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe)
  if (!api) throw new Error('expected useReferrerLabels to run during setup')
  return { wrapper, api, list }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useReferrerLabels', () => {
  it('falls back to the collection name without logging when the caller has no readAny capability', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(false)] }
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { api } = await mountProbe([{ type: 'pages', fields: ['body'], id: 'p1' }])
    await vi.waitFor(() => expect(api.labelOf({ type: 'pages', fields: ['body'], id: 'p1' })).toBe('Pages'))
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('falls back to the collection name and logs when the lookup itself fails', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    apiHandler.fn = () => Promise.reject(new Error('network down'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { api } = await mountProbe([{ type: 'pages', fields: ['body'], id: 'p1' }])
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalled())
    expect(api.labelOf({ type: 'pages', fields: ['body'], id: 'p1' })).toBe('Pages')
    expect(errorSpy.mock.calls[0]?.[1]).toBeInstanceOf(Error)
  })

  it('shows the record title once the lookup succeeds', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    apiHandler.fn = () => Promise.resolve({ title: 'About us' })
    const { api } = await mountProbe([{ type: 'pages', fields: ['body'], id: 'p1' }])
    await vi.waitFor(() => expect(api.labelOf({ type: 'pages', fields: ['body'], id: 'p1' })).toBe('About us'))
  })

  it('names a loaded record as collection and title, or collection and untitled', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    apiHandler.fn = () => Promise.resolve({ title: 'About us' })
    const { api } = await mountProbe([{ type: 'pages', fields: ['body'], id: 'p1' }])
    await vi.waitFor(() =>
      expect(api.displayOf({ type: 'pages', fields: ['body'], id: 'p1' })).toBe('Pages · About us'),
    )

    apiHandler.fn = () => Promise.resolve({ title: '' })
    const { api: other } = await mountProbe([{ type: 'pages', fields: ['body'], id: 'p2' }])
    await vi.waitFor(() =>
      expect(other.displayOf({ type: 'pages', fields: ['body'], id: 'p2' })).toBe('Pages · Untitled'),
    )
  })

  it('reads the title in the language a record names, and keeps the languages of one record apart', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    apiHandler.fn = (_path, locale) => Promise.resolve({ title: `Harbour ${locale ?? 'main'}` })
    const record = { type: 'pages', fields: [], id: 'p1' }
    const { api } = await mountProbe([record, { ...record, locale: 'en' }, { ...record, locale: 'fr' }])
    await vi.waitFor(() =>
      expect([record, { ...record, locale: 'en' }, { ...record, locale: 'fr' }].map(api.labelOf)).toEqual([
        'Harbour main',
        'Harbour en',
        'Harbour fr',
      ]),
    )
  })

  it.each([
    [403, 'cannot', false],
    [404, 'cannot', false],
    [500, 'can', true],
  ] as const)('takes a record the server answers with %i as one that %s be opened', async (status, _, open) => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    apiHandler.fn = () => Promise.reject(new ApiError(status, 'x', 'X'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const record = { type: 'pages', fields: [], id: 'p1' }
    const { api } = await mountProbe([record])
    await vi.waitFor(() => expect(api.canOpen(record)).toBe(open))
    expect(api.docOf(record)).toBeNull()
    expect(errorSpy).toHaveBeenCalledTimes(open ? 1 : 0)
  })

  it('takes a record the account may not read, or of a collection it is not served, as one that cannot be opened', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(false)] }
    const { api } = await mountProbe([
      { type: 'pages', fields: [], id: 'p1' },
      { type: 'shop', fields: [], id: 's1' },
    ])
    await vi.waitFor(() => expect(api.canOpen({ type: 'pages', fields: [], id: 'p1' })).toBe(false))
    expect(api.canOpen({ type: 'shop', fields: [], id: 's1' })).toBe(false)
  })

  const pagesOf = (count: number): RecordRef[] =>
    Array.from({ length: count }, (_, n) => ({ type: 'pages', fields: [], id: `p${n}` }))

  function heldApi() {
    const asked: { path: string; answer: () => void; signal: AbortSignal | undefined }[] = []
    apiHandler.fn = (path, _locale, _background, signal) =>
      new Promise((resolve, reject) => {
        asked.push({ path, signal, answer: () => resolve({ title: `Title of ${path}` }) })
        signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    return asked
  }

  it('asks for a record once while its answer is on the way, however often the list changes', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const asked = heldApi()
    const { list } = await mountProbe(pagesOf(2))
    list.value = pagesOf(3)
    await flushPromises()
    list.value = pagesOf(2)
    await flushPromises()
    expect(asked.map((read) => read.path)).toEqual(['/admin/pages/p0', '/admin/pages/p1', '/admin/pages/p2'])
  })

  it('has at most six reads on the way, takes the next one as each is answered, and asks for no more once its component is gone', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const asked = heldApi()
    const { wrapper, api } = await mountProbe(pagesOf(20))
    expect(asked).toHaveLength(6)
    asked[0]?.answer()
    asked[1]?.answer()
    await flushPromises()
    expect(asked).toHaveLength(8)
    expect(api.labelOf({ type: 'pages', fields: [], id: 'p1' })).toBe('Title of /admin/pages/p1')

    wrapper.unmount()
    for (const read of asked) read.answer()
    await flushPromises()
    expect(asked).toHaveLength(8)
  })

  it('shares the six reads among the lists below a component that says so, and passes over those of a list that is gone', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const asked = heldApi()
    const labelsOf = (prefix: string) =>
      defineComponent({
        setup: () => {
          useReferrerLabels(ref(pagesOf(5).map((record) => ({ ...record, id: `${prefix}${record.id}` }))))
          return () => h('i')
        },
      })
    const [First, Second, Third] = [labelsOf('a-'), labelsOf('b-'), labelsOf('c-')]
    const second = ref(true)
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          shareReferrerReads()
          return () => [h(First), second.value ? h(Second) : null, h(Third)]
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    expect(asked).toHaveLength(6)
    second.value = false
    await flushPromises()
    for (const read of asked.slice(0, 6)) read.answer()
    await flushPromises()
    expect(asked.slice(6).map((read) => read.path)).toEqual(pagesOf(5).map((record) => `/admin/pages/c-${record.id}`))
  })

  it('shares them also with the lists below a component further down that says so too', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const asked = heldApi()
    const labelsOf = (prefix: string) =>
      defineComponent({
        setup: () => {
          useReferrerLabels(ref(pagesOf(5).map((record) => ({ ...record, id: `${prefix}${record.id}` }))))
          return () => h('i')
        },
      })
    const [First, Second] = [labelsOf('a-'), labelsOf('b-')]
    const Inner = defineComponent({
      setup() {
        shareReferrerReads()
        return () => h(Second)
      },
    })
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          shareReferrerReads()
          return () => [h(First), h(Inner)]
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    expect(asked).toHaveLength(6)
  })

  it('takes a read without an answer after eight seconds as a failed one, ends it and goes on with the next record', async () => {
    vi.useFakeTimers()
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const asked = heldApi()
    const [record] = pagesOf(1)
    if (record === undefined) throw new Error('expected a record')
    const { wrapper, api } = await mountProbe(pagesOf(8))
    await vi.advanceTimersByTimeAsync(7_999)
    expect([asked.length, api.isLoading(record), errorSpy.mock.calls.length]).toEqual([6, true, 0])
    await vi.advanceTimersByTimeAsync(1)
    expect([asked.length, api.isLoading(record), api.canOpen(record), api.labelOf(record)]).toEqual([
      8,
      false,
      true,
      'Pages',
    ])
    expect(asked.map((read) => read.signal?.aborted)).toEqual([true, true, true, true, true, true, false, false])
    expect(errorSpy).toHaveBeenCalledTimes(6)

    wrapper.unmount()
    await flushPromises()
    expect(asked.map((read) => read.signal?.aborted)).not.toContain(false)
    expect(vi.getTimerCount()).toBe(0)
    expect(errorSpy).toHaveBeenCalledTimes(6)
  })

  it('goes on with the next record after a read that failed', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const asked: string[] = []
    apiHandler.fn = (path) => {
      asked.push(path)
      return Promise.reject(new Error('network down'))
    }
    await mountProbe(pagesOf(8))
    await flushPromises()
    expect(asked).toHaveLength(8)
  })

  it('marks a read as one no person asked for where the caller says so', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const asked: unknown[] = []
    apiHandler.fn = (path, _locale, background) => {
      asked.push([path, background === true])
      return Promise.resolve({ title: 'x' })
    }
    const inBackground = ref(false)
    const { list } = await mountProbe(pagesOf(1), () => inBackground.value)
    inBackground.value = true
    list.value = pagesOf(2)
    await flushPromises()
    expect(asked).toEqual([
      ['/admin/pages/p0', false],
      ['/admin/pages/p1', true],
    ])
  })

  it('says of a record that it is loading until the answer is there, and only then that it can be opened', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(true)] }
    const asked = heldApi()
    const [record] = pagesOf(1)
    if (record === undefined) throw new Error('expected a record')
    const { api } = await mountProbe([record])
    expect([api.isLoading(record), api.canOpen(record)]).toEqual([true, false])
    asked[0]?.answer()
    await flushPromises()
    expect([api.isLoading(record), api.canOpen(record)]).toEqual([false, true])
  })

  it('never says of a record the account may not read that it is loading', async () => {
    schema.value = { ...schema.value, collections: [pagesCollection(false)] }
    const { api } = await mountProbe(pagesOf(1))
    expect(api.isLoading({ type: 'pages', fields: [], id: 'p0' })).toBe(false)
  })
})
