import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h, nextTick, ref, useId, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataFile, DataItem } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { useCollectionData, type CollectionDataItem, type CollectionDataResult } from './useCollectionData'
import type { CollectionDataUse } from '../utils/collection-data-options'

type Member = CollectionDataItem<'team'>

const person = (name: string, role: string, bio = ''): DataItem => ({
  id: name.toLowerCase(),
  name,
  role,
  bio,
  photo: null,
  department: null,
  profile: null,
})
const PEOPLE = [
  person('Ada', 'design'),
  person('Ben', 'build', '<p>Baut <em>Brücken</em></p>'),
  person('Cem', 'design'),
  person('Dora', 'build'),
  person('Emil', 'sales'),
]

let requests: { url: string; signal: AbortSignal | undefined }[] = []
let answer: (url: string) => Promise<Response>
let sequence = 0
const mounted: { unmount: () => void }[] = []

const partOf = (url: string): number => Number(/\.(\d+)\.json$/.exec(url)?.[1] ?? 1)
const json = (body: unknown): Promise<Response> => Promise.resolve(new Response(JSON.stringify(body)))
const code = (status: number) => (): Promise<Response> => Promise.resolve(new Response('', { status }))
const ownLocale = (): string => `de-x${++sequence}`

function files(items: DataItem[], perFile = items.length, revision = 'r1') {
  return (url: string): Promise<Response> => {
    const part = partOf(url)
    const file: DataFile = {
      version: 1,
      collection: 'team',
      locale: 'de',
      total: items.length,
      files: Math.ceil(items.length / perFile),
      revision,
      items: items.slice((part - 1) * perFile, part * perFile),
    }
    return json(file)
  }
}

interface Mounted {
  list: CollectionDataResult<Member>
  unmount: () => void
}

async function mount(options: CollectionDataUse<Member> = {}): Promise<Mounted> {
  let list: CollectionDataResult<Member> | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        list = useCollectionData('team', { locale: ownLocale(), ...options })
        return () => h('div')
      },
    }),
  )
  mounted.push(wrapper)
  return { list: list!, unmount: () => wrapper.unmount() }
}

const names = (list: CollectionDataResult<Member>): string[] => list.items.value.map((member) => member.name)
const ready = (list: CollectionDataResult<Member>) => vi.waitFor(() => expect(list.status.value).toBe('ready'))
const quiet = () => new Promise((resolve) => setTimeout(resolve, 400))

async function hydrate(key: string, view: unknown, options: CollectionDataUse<Member>): Promise<Mounted> {
  const app = useNuxtApp()
  const rendered = app.payload.serverRendered
  app.payload.data[key] = view
  app.payload.serverRendered = true
  app.isHydrating = true
  try {
    return await mount(options)
  } finally {
    app.isHydrating = false
    app.payload.serverRendered = rendered
  }
}

describe('useCollectionData', () => {
  beforeEach(() => {
    requests = []
    answer = files(PEOPLE)
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const signal = init?.signal ?? undefined
        requests.push({ url, signal })
        return Promise.race([
          answer(url),
          new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
        ])
      }),
    )
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lists the entries of the data file of the language', async () => {
    const locale = ownLocale()
    const { list } = await mount({ locale })
    await ready(list)
    expect(names(list)).toEqual(['Ada', 'Ben', 'Cem', 'Dora', 'Emil'])
    expect([list.total.value, list.item.value?.name, list.error.value]).toEqual([5, 'Ada', null])
    expect(requests.map(({ url }) => url)).toEqual([`/_data/team/${locale}.json`])
  })

  it('is loading while the file is on its way', async () => {
    answer = () => new Promise<Response>(() => {})
    const { list } = await mount()
    expect([list.status.value, names(list)]).toEqual(['loading', []])
  })

  it('says that a collection is empty, and that a site serves no data file', async () => {
    answer = files([], 1)
    const empty = await mount()
    await ready(empty.list)
    expect([names(empty.list), empty.list.total.value, empty.list.item.value]).toEqual([[], 0, null])
    answer = code(404)
    const missing = await mount()
    await vi.waitFor(() => expect(missing.list.status.value).toBe('unavailable'))
    answer = () => json({ version: 2, items: [] })
    const later = await mount()
    await vi.waitFor(() => expect(later.list.status.value).toBe('unavailable'))
  })

  it('names a failed request, and loads on refresh()', async () => {
    answer = code(503)
    const { list } = await mount()
    await vi.waitFor(() => expect(list.status.value).toBe('error'))
    expect(list.error.value?.message).toContain('HTTP 503')
    answer = files(PEOPLE)
    void list.refresh()
    await ready(list)
    expect(names(list)).toHaveLength(5)
  })

  it('forgets a failed request once entries were loaded another way', async () => {
    answer = code(503)
    const { list } = await mount({ limit: 2, search: ['name'] })
    await vi.waitFor(() => expect(list.status.value).toBe('error'))
    answer = files(PEOPLE)
    void list.showMore()
    await ready(list)
    expect([names(list).length, list.error.value]).toEqual([4, null])
    list.query.value = 'Ada'
    await vi.waitFor(() => expect(names(list)).toEqual(['Ada']))
    expect(list.status.value).toBe('ready')
  })

  it('reads the files again on refresh() although nothing failed, and keeps the list meanwhile', async () => {
    const { list } = await mount({ limit: 2 })
    await ready(list)
    void list.showMore()
    await ready(list)
    answer = files(PEOPLE.slice(1), PEOPLE.length, 'r2')
    void list.refresh()
    expect([list.status.value, names(list)]).toEqual(['loading', ['Ada', 'Ben', 'Cem', 'Dora']])
    await ready(list)
    expect([names(list), list.total.value]).toEqual([['Ben', 'Cem', 'Dora', 'Emil'], 4])
    expect(requests).toHaveLength(2)
  })

  it('says that refresh() failed, keeps the list, and does not take the held file for a new one', async () => {
    for (const fail of [code(503), () => Promise.reject(new TypeError('offline'))]) {
      answer = files(PEOPLE)
      const { list } = await mount()
      await ready(list)
      answer = fail
      void list.refresh()
      await vi.waitFor(() => expect(list.status.value).toBe('error'))
      expect([names(list).length, list.total.value]).toEqual([5, 5])
      expect(list.error.value?.message).toMatch(/HTTP 503|offline/)
      answer = files(PEOPLE.slice(1), PEOPLE.length, 'r2')
      void list.refresh()
      await ready(list)
      expect([names(list).length, list.error.value]).toEqual([4, null])
    }
  })

  it('names the reason when a part of a split collection cannot be read again', async () => {
    answer = files(PEOPLE, 2)
    const { list } = await mount()
    await ready(list)
    const next = files(PEOPLE, 2, 'r2')
    answer = (url) => (partOf(url) === 2 ? code(503)() : next(url))
    void list.refresh()
    await vi.waitFor(() => expect(list.status.value).toBe('error'))
    expect([names(list).length, list.error.value?.message]).toEqual([5, expect.stringContaining('HTTP 503')])
  })

  it('keeps a held file without a word when asking for it again in the background fails', async () => {
    const locale = ownLocale()
    const first = await mount({ locale })
    await ready(first.list)
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 6 * 60_000)
    answer = code(503)
    const second = await mount({ locale, filter: () => true })
    await vi.waitFor(() => expect(names(second.list)).toHaveLength(5))
    expect([second.list.status.value, second.list.error.value, requests.length]).toEqual(['ready', null, 2])
  })

  it('lists only what the query finds while refresh() follows a change', async () => {
    const { list } = await mount({ search: ['name'] })
    await ready(list)
    list.query.value = 'Ada'
    await vi.waitFor(() => expect(names(list)).toEqual(['Ada']))
    const seen: string[][] = []
    const stop = watch(list.items, () => seen.push(names(list)))
    answer = files([person('Adam', 'sales'), ...PEOPLE], PEOPLE.length + 1, 'r2')
    void list.refresh()
    await vi.waitFor(() => expect(names(list)).toHaveLength(2))
    stop()
    expect(seen).toEqual([['Ada', 'Adam']])
  })

  it('shows a number of entries at a time and loads a split collection part by part', async () => {
    answer = files(PEOPLE, 2)
    const { list } = await mount({ limit: 2 })
    await ready(list)
    expect([names(list), list.total.value]).toEqual([['Ada', 'Ben'], 5])
    expect(requests.map(({ url }) => partOf(url))).toEqual([1])
    void list.showMore()
    await vi.waitFor(() => expect(names(list)).toEqual(['Ada', 'Ben', 'Cem', 'Dora']))
    expect(requests.map(({ url }) => partOf(url))).toEqual([1, 2])
    void list.showMore()
    await vi.waitFor(() => expect(names(list)).toHaveLength(5))
    void list.showMore()
    await ready(list)
    expect(names(list)).toHaveLength(5)
  })

  it('keeps what is listed when more could not be loaded', async () => {
    answer = files(PEOPLE, 2)
    const { list } = await mount({ limit: 2 })
    await ready(list)
    answer = code(503)
    void list.showMore()
    await vi.waitFor(() => expect(list.status.value).toBe('error'))
    expect(names(list)).toEqual(['Ada', 'Ben'])
    answer = files(PEOPLE, 2)
    void list.refresh()
    await vi.waitFor(() => expect(names(list)).toEqual(['Ada', 'Ben', 'Cem', 'Dora']))
    expect(list.status.value).toBe('ready')
  })

  it('follows a ref its filter reads, starting at the first entries again', async () => {
    answer = files(PEOPLE, 2)
    const role = ref('')
    const { list } = await mount({ limit: 1, filter: (member) => !role.value || member.role === role.value })
    await ready(list)
    await vi.waitFor(() => expect(list.total.value).toBe(5))
    void list.showMore()
    expect(names(list)).toEqual(['Ada', 'Ben'])
    role.value = 'build'
    await vi.waitFor(() => expect(names(list)).toEqual(['Ben']))
    expect(list.total.value).toBe(2)
    role.value = 'none'
    await vi.waitFor(() => expect(list.total.value).toBe(0))
    expect(list.status.value).toBe('ready')
  })

  it('holds no data of a filtered list after it is removed', async () => {
    const app = useNuxtApp()
    const locale = ownLocale()
    const keys = () =>
      [app.payload.data, app._asyncData, app.payload._errors].map(
        (store) => Object.keys(store).filter((key) => key.startsWith(`data:team:${locale}:`)).length,
      )

    for (let visit = 0; visit < 3; visit += 1) {
      const { list, unmount } = await mount({ locale, filter: () => true })
      await ready(list)
      expect(keys()).toEqual([1, 1, 1])
      unmount()
      await vi.waitFor(() => expect(keys()).toEqual([0, 0, 0]))
    }
  })

  it('reads a filtered list from the files, not from what the static cache holds for it', async () => {
    const app = useNuxtApp()
    const locale = ownLocale()
    let list: CollectionDataResult<Member> | undefined
    let key = ''
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          key = `data:team:${locale}:::${useId().replace(/\d+$/, (last) => String(Number(last) + 1))}`
          const items = [person('Zoe', 'design')]
          app.static.data[key] = { items, matching: 1, complete: false, total: 1 }
          list = useCollectionData('team', { locale, filter: (member) => member.role === 'build' })
          return () => h('div')
        },
      }),
    )
    mounted.push(wrapper)

    await vi.waitFor(() => expect(names(list!)).toEqual(['Ben', 'Dora']))
    expect(Object.keys(app.payload.data)).toContain(key)
    Reflect.deleteProperty(app.static.data, key)
  })

  it('orders by a field, by a ref to one and by a function', async () => {
    const order = ref<'name' | '-name'>('-name')
    const byRef = await mount({ sort: order, limit: 2 })
    await ready(byRef.list)
    expect(names(byRef.list)).toEqual(['Emil', 'Dora'])
    order.value = 'name'
    await vi.waitFor(() => expect(names(byRef.list)).toEqual(['Ada', 'Ben']))
    const byFunction = await mount({ sort: (a, b) => a.role!.localeCompare(b.role!) || b.name.localeCompare(a.name) })
    await ready(byFunction.list)
    expect(names(byFunction.list)).toEqual(['Dora', 'Ben', 'Cem', 'Ada', 'Emil'])
  })

  it('goes back to the order of the files when a ref to the order is emptied', async () => {
    const order = ref<'name' | '-name' | undefined>('-name')
    for (const limit of [undefined, 2]) {
      order.value = '-name'
      const { list } = await mount({ sort: order, ...(limit === undefined ? {} : { limit }) })
      await ready(list)
      expect(names(list)[0]).toBe('Emil')
      order.value = undefined
      await vi.waitFor(() => expect(names(list).slice(0, 2)).toEqual(['Ada', 'Ben']))
      expect(list.status.value).toBe('ready')
    }
  })

  it('orders all entries after some more of them were loaded', async () => {
    answer = files(PEOPLE, 2)
    const order = ref<'-name' | undefined>()
    const { list } = await mount({ sort: order, limit: 2 })
    await ready(list)
    void list.showMore()
    await vi.waitFor(() => expect(names(list)).toHaveLength(4))
    order.value = '-name'
    await vi.waitFor(() => expect(names(list)).toEqual(['Emil', 'Dora']))
  })

  describe('reveal()', () => {
    it('shows the list up to an entry and loads only the parts before it', async () => {
      answer = files(PEOPLE, 1)
      const { list } = await mount({ limit: 1 })
      await ready(list)
      expect(await list.reveal('cem')).toBe(true)
      expect([names(list), list.status.value]).toEqual([['Ada', 'Ben', 'Cem'], 'ready'])
      expect(requests.map(({ url }) => partOf(url))).toEqual([1, 2, 3])
      expect(await list.reveal('ada')).toBe(true)
      expect(names(list)).toHaveLength(3)
    })

    it('finds the entry in another order and behind a filter', async () => {
      answer = files(PEOPLE, 2)
      const { list } = await mount({ limit: 1, sort: '-name', filter: (member) => member.role !== 'design' })
      expect(await list.reveal('ben')).toBe(true)
      expect(names(list)).toEqual(['Emil', 'Dora', 'Ben'])
      expect(await list.reveal('ada')).toBe(false)
      expect(names(list)).toHaveLength(3)
    })

    it('says that an entry is not there, also when the files cannot be loaded', async () => {
      answer = files(PEOPLE, 2)
      const { list } = await mount({ limit: 1 })
      expect(await list.reveal('nobody')).toBe(false)
      expect(names(list)).toEqual(['Ada'])
      answer = code(503)
      const failing = await mount({ limit: 1 })
      expect(await failing.list.reveal('cem')).toBe(false)
      expect(failing.list.status.value).toBe('error')
      answer = code(404)
      const missing = await mount({ limit: 1 })
      expect(await missing.list.reveal('cem')).toBe(false)
    })

    it('needs no request for an entry the page carries', async () => {
      const locale = ownLocale()
      const { list } = await hydrate(
        `data:team:${locale}:2:`,
        { items: PEOPLE.slice(0, 2), matching: 5, complete: false, total: 5 },
        { locale, limit: 2 },
      )
      expect(await list.reveal('ben')).toBe(true)
      expect(requests).toEqual([])
      expect(await list.reveal('dora')).toBe(true)
      expect(names(list)).toEqual(['Ada', 'Ben', 'Cem', 'Dora'])
    })
  })

  it('looks a query up in the named texts, best match first, and marks what it found', async () => {
    const { list } = await mount({ search: ['name', 'bio'], limit: 10 })
    await ready(list)
    list.query.value = 'B'
    await quiet()
    expect(names(list)).toHaveLength(5)
    list.query.value = 'Brück'
    await vi.waitFor(() => expect(names(list)).toEqual(['Ben']))
    expect(list.total.value).toBe(1)
    expect(list.marked(list.items.value[0]!, 'bio')).toEqual([
      { text: 'Baut ', match: false },
      { text: 'Brücken', match: true },
    ])
    expect(list.marked(list.items.value[0]!, 'name')).toEqual([{ text: 'Ben', match: false }])
    list.query.value = ''
    await vi.waitFor(() => expect(names(list)).toHaveLength(5))
  })

  it('keeps the order of the list among equally good matches', async () => {
    answer = files([person('Zoe', 'build', 'Hafen'), person('Ada', 'build', 'Hafen')])
    const { list } = await mount({ search: ['bio'] })
    await ready(list)
    list.query.value = 'Hafen'
    await vi.waitFor(() => expect(list.marked(list.items.value[0]!, 'bio')).toEqual([{ text: 'Hafen', match: true }]))
    expect(names(list)).toEqual(['Zoe', 'Ada'])
  })

  it('marks what a query found inside the rich text of an entry', async () => {
    const { list } = await mount({ search: ['bio'] })
    await ready(list)
    const ben = (): Member => list.items.value.find((member) => member.name === 'Ben')!
    expect(list.markedHtml(ben(), 'bio')).toBe('<p>Baut <em>Brücken</em></p>')
    list.query.value = 'Brücke'
    await vi.waitFor(() => expect(names(list)).toEqual(['Ben']))
    expect(list.markedHtml(ben(), 'bio')).toBe('<p>Baut <em><mark>Brücken</mark></em></p>')
  })

  describe('with an anchor', () => {
    const anchored = (list: CollectionDataResult<Member>) => list.items.value.map((member) => list.anchorOf(member))

    it('names the elements of the first list of a page, and of the next one once the first is gone', async () => {
      const first = await mount({ anchor: 'team-{id}', limit: 2 })
      const second = await mount({ anchor: 'team-{id}', limit: 2 })
      const other = await mount({ limit: 2 })
      for (const { list } of [first, second, other]) await ready(list)
      expect([first, second, other].map(({ list }) => anchored(list))).toEqual([
        ['team-ada', 'team-ben'],
        [undefined, undefined],
        [undefined, undefined],
      ])
      first.unmount()
      expect(anchored(second.list)).toEqual(['team-ada', 'team-ben'])
    })

    it('shows the entry an address names, and clears a query and a filter that leave it out, but not for an entry that is not there', async () => {
      const role = ref('build')
      const { list } = await mount({
        anchor: 'team-{id}',
        limit: 1,
        search: ['name'],
        filter: (member) => !role.value || member.role === role.value,
        clearFilter: () => {
          role.value = ''
        },
      })
      await ready(list)
      await vi.waitFor(() => expect(list.total.value).toBe(2))
      await useRouter().push('/#team-dora')
      await vi.waitFor(() => expect(names(list)).toEqual(['Ben', 'Dora']))
      await useRouter().push('/#team-nobody')
      await useRouter().push('/#other')
      await quiet()
      expect(role.value).toBe('build')
      await useRouter().push('/#team-cem')
      await vi.waitFor(() => expect(names(list)).toEqual(['Ada', 'Ben', 'Cem']))
      role.value = 'build'
      list.query.value = 'Ben'
      await vi.waitFor(() => expect(names(list)).toEqual(['Ben']))
      await useRouter().push('/#team-cem')
      await vi.waitFor(() => expect(names(list)).toEqual(['Ada', 'Ben', 'Cem']))
      expect([role.value, list.query.value]).toEqual(['', ''])
    })
  })

  it('searches only what the filter leaves', async () => {
    const role = ref('design')
    const { list } = await mount({ search: ['name'], filter: (member) => member.role === role.value })
    await ready(list)
    list.query.value = 'Ben'
    await vi.waitFor(() => expect(list.total.value).toBe(0))
    role.value = 'build'
    await vi.waitFor(() => expect(names(list)).toEqual(['Ben']))
  })

  it('loads the entries of the new language when the language changes', async () => {
    const locale = ref(ownLocale())
    const { list } = await mount({ locale })
    await ready(list)
    answer = files([person('Fay', 'design')])
    locale.value = ownLocale()
    await vi.waitFor(() => expect(names(list)).toEqual(['Fay']))
    expect(requests.at(-1)?.url).toBe(`/_data/team/${locale.value}.json`)
  })

  it('shares a request, and ends it when the last user unmounts', async () => {
    answer = () => new Promise<Response>(() => {})
    const locale = ownLocale()
    const first = await mount({ locale, limit: 1 })
    const second = await mount({ locale, limit: 2 })
    expect(requests).toHaveLength(1)
    first.unmount()
    expect(requests[0]!.signal?.aborted).toBe(false)
    second.unmount()
    expect(requests[0]!.signal?.aborted).toBe(true)
  })

  describe('on a page the server rendered', () => {
    const view = (items: DataItem[], total = PEOPLE.length) => ({
      items,
      matching: total,
      complete: items.length === total,
      total,
    })

    it('lists what the page carries without a request, until more is asked for', async () => {
      const locale = ownLocale()
      const { list } = await hydrate(`data:team:${locale}:2:`, view(PEOPLE.slice(0, 2)), { locale, limit: 2 })
      expect([list.status.value, names(list), list.total.value]).toEqual(['ready', ['Ada', 'Ben'], 5])
      await quiet()
      expect(requests).toEqual([])
      void list.showMore()
      await vi.waitFor(() => expect(names(list)).toEqual(['Ada', 'Ben', 'Cem', 'Dora']))
      expect(requests).toHaveLength(1)
    })

    it('reads the file for another order than the one the page carries', async () => {
      const locale = ownLocale()
      const order = ref<'-name' | undefined>('-name')
      const { list } = await hydrate(
        `data:team:${locale}::-name`,
        { items: [...PEOPLE].reverse(), matching: 5, complete: false, total: 5 },
        { locale, sort: order },
      )
      expect([list.status.value, names(list)[0]]).toEqual(['ready', 'Emil'])
      await quiet()
      expect(requests).toEqual([])
      order.value = undefined
      await vi.waitFor(() => expect(names(list)[0]).toBe('Ada'))
      expect(requests).toHaveLength(1)
    })

    it('searches and orders a list the page carries whole without a request', async () => {
      const locale = ownLocale()
      const { list } = await hydrate(`data:team:${locale}::`, view(PEOPLE), { locale, search: ['name'] })
      list.query.value = 'Emil'
      await vi.waitFor(() => expect(names(list)).toEqual(['Emil']))
      expect(requests).toEqual([])
    })

    it('says nothing when the file it wants in the background is not there, and says so once more is asked for', async () => {
      const locale = ownLocale()
      answer = code(404)
      const { list } = await hydrate(`data:team:${locale}:2:`, view(PEOPLE.slice(0, 2)), {
        locale,
        limit: 2,
        search: ['name'],
      })
      list.query.value = 'x'
      await quiet()
      expect([list.status.value, names(list)]).toEqual(['ready', ['Ada', 'Ben']])
      await list.showMore()
      expect([list.status.value, names(list), list.total.value]).toEqual(['unavailable', ['Ada', 'Ben'], 5])
      answer = files(PEOPLE)
      await list.refresh()
      expect([list.status.value, names(list)]).toEqual(['ready', ['Ada', 'Ben', 'Cem', 'Dora']])
    })

    it('lists nobody for a query whose entries could not be loaded, and the entries of before without it', async () => {
      for (const respond of [code(503), code(404)]) {
        const locale = ownLocale()
        answer = respond
        const { list } = await hydrate(`data:team:${locale}:2:`, view(PEOPLE.slice(0, 2)), {
          locale,
          limit: 2,
          search: ['name'],
        })
        list.query.value = 'Ada'
        await vi.waitFor(() => expect(['error', 'unavailable']).toContain(list.status.value))
        expect([names(list), list.total.value]).toEqual([[], 0])
        list.query.value = ''
        await vi.waitFor(() => expect([names(list), list.total.value]).toEqual([['Ada', 'Ben'], 5]))
      }
    })

    it('loads the file for a search in a list the page carries in part', async () => {
      const locale = ownLocale()
      const { list } = await hydrate(`data:team:${locale}:2:`, view(PEOPLE.slice(0, 2)), {
        locale,
        limit: 2,
        search: ['name'],
      })
      list.query.value = 'Emil'
      await nextTick()
      expect(names(list)).toEqual(['Ada', 'Ben'])
      await vi.waitFor(() => expect(names(list)).toEqual(['Emil']))
      expect(requests).toHaveLength(1)
    })
  })
})
