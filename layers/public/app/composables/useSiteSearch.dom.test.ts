import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from '../utils/__fixtures__/search-de.json'
import { useSiteSearch, type SiteSearchOptions } from './useSiteSearch'

type Search = ReturnType<typeof useSiteSearch>

const requests: { url: string; signal: AbortSignal | undefined }[] = []
let answer: () => Promise<Response>
let sequence = 0
const mounted: { unmount: () => void }[] = []

const file = (body: unknown = fixture): Promise<Response> => Promise.resolve(new Response(JSON.stringify(body)))
const status = (code: number) => (): Promise<Response> => Promise.resolve(new Response('', { status: code }))
const ownLocale = () => `de-x${++sequence}`

async function mount(options: SiteSearchOptions = {}) {
  let search: Search | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        search = useSiteSearch({ debounceMs: 0, ...options })
        return () => h('div')
      },
    }),
  )
  mounted.push(wrapper)
  return { wrapper, search: search! }
}

async function searched(search: Search, query: string) {
  search.query.value = query
  await vi.waitFor(() => expect(['ready', 'unavailable', 'error']).toContain(search.status.value))
}

describe('useSiteSearch', () => {
  beforeEach(async () => {
    const reset = await mount({ locale: 'de-reset' })
    reset.search.clear()
    reset.wrapper.unmount()
    clearNuxtState()
    requests.length = 0
    answer = () => file()
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const signal = init?.signal ?? undefined
        requests.push({ url, signal })
        return Promise.race([
          answer(),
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

  it('fetches nothing until a query or warm() asks for the file of the locale', async () => {
    const locale = ownLocale()
    const { search } = await mount({ locale })
    expect(search.status.value).toBe('idle')
    search.query.value = 'B'
    await nextTick()
    expect(requests).toEqual([])
    search.warm()
    search.warm()
    expect(requests.map((request) => request.url)).toEqual([`/_search/${locale}.json`])
    expect(search.status.value).toBe('idle')
  })

  it('answers with hits, and never sends the term anywhere', async () => {
    const locale = ownLocale()
    const { search } = await mount({ locale })
    await searched(search, 'Baugenemigung')
    expect(search.status.value).toBe('ready')
    expect(search.total.value).toBe(1)
    expect(search.hits.value.map((hit) => hit.url)).toEqual(['/bauen/baugenehmigung'])
    expect(requests.map((request) => request.url)).toEqual([`/_search/${locale}.json`])
  })

  it('goes back to idle when the query is cleared', async () => {
    const { search } = await mount({ locale: ownLocale() })
    await searched(search, 'Anfahrt')
    search.clear()
    await vi.waitFor(() => expect(search.status.value).toBe('idle'))
    expect(search.query.value).toBe('')
    expect(search.hits.value).toEqual([])
    expect(search.total.value).toBe(0)
  })

  it('shows a page of hits at a time', async () => {
    const entries = Array.from({ length: 5 }, (_, index) => ({
      url: `/p${index}`,
      title: 'Hafen',
      headings: [],
      text: '',
    }))
    answer = () => file({ version: 1, locale: 'de', entries })
    const { search } = await mount({ locale: ownLocale(), limit: 2 })
    await searched(search, 'Hafen')
    expect([search.hits.value.length, search.total.value]).toEqual([2, 5])
    search.showMore()
    expect(search.hits.value.map((hit) => hit.url)).toEqual(['/p0', '/p1', '/p2', '/p3'])
    search.query.value = 'Hafe'
    await vi.waitFor(() => expect(search.hits.value.length).toBe(2))
  })

  describe('with collections', () => {
    const page = (url: string, collection: string, text = '') => ({
      url,
      title: 'Hafen',
      headings: [],
      text,
      collection,
    })
    const collections = [
      { name: 'pages', label: 'Seiten' },
      { name: 'blog', label: 'Blog' },
      { name: 'events', label: 'Termine' },
    ]
    const entries = [
      page('/a', 'pages'),
      page('/b', 'blog', 'Kran'),
      page('/c', 'pages'),
      page('/d', 'blog'),
      page('/e', 'pages'),
    ]
    const names = (search: Search) =>
      search.collections.value.map(({ name, label, count }) => `${name} ${label} ${count}`)

    beforeEach(() => {
      answer = () => file({ version: 1, locale: 'de', collections, entries })
    })

    it('counts the hits of each one and names it on the hit', async () => {
      const { search } = await mount({ locale: ownLocale() })
      expect(search.collections.value).toEqual([])
      await searched(search, 'Hafen')
      expect(names(search)).toEqual(['pages Seiten 3', 'blog Blog 2', 'events Termine 0'])
      expect([search.total.value, search.totalOfAll.value]).toEqual([5, 5])
      expect(search.hits.value.map((hit) => [hit.key, hit.collection])).toEqual([
        ['/a', collections[0]],
        ['/b', collections[1]],
        ['/c', collections[0]],
        ['/d', collections[1]],
        ['/e', collections[0]],
      ])
    })

    it('narrows the hits to the chosen one at once, from the first page of hits, and keeps every count', async () => {
      const { search } = await mount({ locale: ownLocale(), limit: 1 })
      await searched(search, 'Hafen')
      search.showMore()
      expect(search.hits.value).toHaveLength(2)
      search.collection.value = 'blog'
      await nextTick()
      expect(search.hits.value.map((hit) => hit.url)).toEqual(['/b'])
      expect([search.total.value, search.totalOfAll.value]).toEqual([2, 5])
      expect(names(search)).toEqual(['pages Seiten 3', 'blog Blog 2', 'events Termine 0'])
      search.collection.value = null
      await nextTick()
      expect(search.total.value).toBe(5)
      expect(requests).toHaveLength(1)
    })

    it('keeps the choice for the next query, also when it finds nothing there', async () => {
      const { search } = await mount({ locale: ownLocale(), collection: 'pages' })
      await searched(search, 'Hafen')
      expect(search.total.value).toBe(3)
      search.query.value = 'Kran'
      await vi.waitFor(() => expect(search.searched.value).toBe('Kran'))
      expect([search.status.value, search.total.value, search.totalOfAll.value]).toEqual(['ready', 0, 1])
      expect(names(search)).toEqual(['pages Seiten 0', 'blog Blog 1', 'events Termine 0'])
    })

    it('follows a ref of the caller, and leaves the other searches of the page alone', async () => {
      const choice = ref<string | null>(null)
      const locale = ownLocale()
      const { search } = await mount({ locale, collection: choice })
      const other = await mount({ locale })
      await searched(search, 'Hafen')
      await vi.waitFor(() => expect(other.search.status.value).toBe('ready'))
      choice.value = 'blog'
      await nextTick()
      expect([search.total.value, other.search.total.value]).toEqual([2, 5])
    })

    it('forgets the counts with the query', async () => {
      const { search } = await mount({ locale: ownLocale() })
      await searched(search, 'Hafen')
      search.clear()
      await vi.waitFor(() => expect(search.status.value).toBe('idle'))
      expect([search.collections.value, search.totalOfAll.value]).toEqual([[], 0])
    })
  })

  describe('with entries that have no page', () => {
    const team = (locale: string) => ({
      name: 'team',
      label: 'Team',
      source: {
        data: `/_data/team/${locale}.json`,
        title: { path: 'name', kind: 'text' },
        text: [{ path: 'role', kind: 'text' }],
        page: '/team',
        anchor: 'team-{id}',
        anchored: ['ada', 'ben', 'cem'],
      },
    })
    const index = (locale: string) => ({
      version: 1,
      locale,
      collections: [{ name: 'pages', label: 'Seiten' }, team(locale)],
      entries: [
        { url: '/team', title: 'Wir', headings: [], text: 'Ada Planung Ben Hochbau', collection: 'pages' },
        { url: '/bauen', title: 'Planung', headings: [], text: '', collection: 'pages' },
      ],
    })
    const PEOPLE = [
      { id: 'ada', name: 'Ada', role: 'Planung' },
      { id: 'ben', name: 'Ben', role: 'Hochbau' },
      { id: 'cem', name: 'Cem', role: 'Planung' },
    ]
    let people: () => Promise<Response>
    let clock = Date.now()

    const part = (items: unknown[], revision = 'r1', files = 1) =>
      file({ version: 1, collection: 'team', locale: 'de', total: items.length, files, revision, items })
    const paths = (): string[] => requests.map(({ url }) => url)
    const keys = (search: Search): string[] => search.hits.value.map((hit) => hit.key).sort()

    beforeEach(() => {
      clock += 60 * 60_000
      vi.spyOn(Date, 'now').mockImplementation(() => clock)
      people = () => part(PEOPLE)
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init?: RequestInit) => {
          const signal = init?.signal ?? undefined
          requests.push({ url, signal })
          const response = url.startsWith('/_data/') ? people() : file(index(/([^/]+)\.json$/.exec(url)?.[1] ?? ''))
          return Promise.race([
            response,
            new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
          ])
        }),
      )
    })

    it('loads the data files with the first search and lists the entries beside the pages', async () => {
      const locale = ownLocale()
      const { search } = await mount({ locale })
      expect(requests).toEqual([])
      await searched(search, 'Planung')
      expect(paths()).toEqual([`/_search/${locale}.json`, `/_data/team/${locale}.json`])
      expect(keys(search)).toEqual(['/bauen', 'team/ada', 'team/cem'])
      expect(search.hits.value.find((hit) => hit.key === 'team/ada')).toMatchObject({
        url: '/team#team-ada',
        collection: { name: 'team', label: 'Team' },
        title: [{ text: 'Ada', match: false }],
        excerpt: [{ text: 'Planung', match: true }],
      })
      expect(search.collections.value).toEqual([
        { name: 'pages', label: 'Seiten', count: 2 },
        { name: 'team', label: 'Team', count: 2 },
      ])
      expect([search.total.value, search.totalOfAll.value, search.incomplete.value]).toEqual([3, 3, false])
    })

    it('leaves a page that repeats an entry out of all hits only, not out of a search in the pages', async () => {
      const { search } = await mount({ locale: ownLocale(), collection: 'pages' })
      await searched(search, 'Hochbau')
      expect([keys(search), search.total.value, search.totalOfAll.value]).toEqual([['/team'], 1, 1])
      expect(search.collections.value.map(({ count }) => count)).toEqual([1, 1])
      search.collection.value = null
      expect([keys(search), search.total.value]).toEqual([['team/ben'], 1])
    })

    it('keeps the entries it holds when a data file fails later, and when the one that was missing fails again', async () => {
      const { search } = await mount({ locale: ownLocale() })
      await searched(search, 'Planung')
      people = status(503)
      clock += 6 * 60_000
      search.query.value = 'Planun'
      await vi.waitFor(() => expect(requests).toHaveLength(4))
      await searched(search, 'Planu')
      expect([keys(search), search.incomplete.value]).toEqual([['/bauen', 'team/ada', 'team/cem'], false])

      const second = await mount({ locale: ownLocale() })
      await vi.waitFor(() => expect(second.search.incomplete.value).toBe(true))
      second.search.retry()
      await vi.waitFor(() => expect(second.search.status.value).toBe('ready'))
      expect([keys(second.search), second.search.incomplete.value]).toEqual([['/bauen', '/team'], true])
    })

    it('reads every part of a split collection', async () => {
      people = () => {
        const second = requests.at(-1)?.url.endsWith('.2.json')
        return file({
          version: 1,
          collection: 'team',
          locale: 'de',
          total: 3,
          files: 2,
          revision: 'r1',
          items: second ? PEOPLE.slice(2) : PEOPLE.slice(0, 2),
        })
      }
      const { search } = await mount({ locale: ownLocale() })
      await searched(search, 'Cem')
      expect(keys(search)).toEqual(['team/cem'])
    })

    it('answers from what it has when a data file is missing, says so, and reads it again on retry()', async () => {
      for (const respond of [status(503), status(404), () => Promise.reject(new TypeError('offline'))]) {
        people = respond
        const { search, wrapper } = await mount({ locale: ownLocale() })
        await searched(search, 'Planung')
        expect([search.status.value, search.incomplete.value, keys(search)]).toEqual([
          'ready',
          true,
          ['/bauen', '/team'],
        ])
        people = () => part(PEOPLE)
        search.retry()
        expect(search.status.value).toBe('loading')
        await vi.waitFor(() => expect(search.incomplete.value || search.status.value !== 'ready').toBe(false))
        expect(keys(search)).toEqual(['/bauen', 'team/ada', 'team/cem'])
        wrapper.unmount()
        clock += 60 * 60_000
      }
    })

    it('follows a data file that changed while the index did not', async () => {
      const { search } = await mount({ locale: ownLocale() })
      await searched(search, 'Planung')
      people = () => part(PEOPLE.slice(1), 'r2')
      clock += 6 * 60_000
      search.query.value = 'Planun'
      await vi.waitFor(() => expect(keys(search)).toEqual(['/bauen', 'team/cem']))
    })

    it('keeps the entries it holds when a part of a split collection cannot be read later', async () => {
      const split = (revision: string, second: () => Promise<Response>) => (): Promise<Response> =>
        requests.at(-1)?.url.endsWith('.2.json') ? second() : part(PEOPLE.slice(0, 2), revision, 2)
      people = split('r1', () => part(PEOPLE.slice(2), 'r1', 2))
      const { search } = await mount({ locale: ownLocale() })
      await searched(search, 'Planung')
      people = split('r2', status(503))
      clock += 6 * 60_000
      search.query.value = 'Planun'
      await vi.waitFor(() => expect(requests.length).toBeGreaterThan(6))
      await searched(search, 'Planu')
      expect([keys(search), search.incomplete.value]).toEqual([['/bauen', 'team/ada', 'team/cem'], false])
    })

    it('ends the requests for the data files when the last search is gone, and loads them for the next one', async () => {
      const locale = ownLocale()
      people = () => new Promise<Response>(() => {})
      const first = await mount({ locale })
      first.search.query.value = 'Planung'
      await vi.waitFor(() => expect(requests).toHaveLength(2))
      first.wrapper.unmount()
      expect(requests[1]?.signal?.aborted).toBe(true)
      people = () => part(PEOPLE)
      const second = await mount({ locale })
      await vi.waitFor(() => expect(second.search.status.value).toBe('ready'))
      expect([second.search.incomplete.value, second.search.total.value]).toEqual([false, 3])
    })
  })

  it('names no collection for a file that lists none', async () => {
    const { search } = await mount({ locale: ownLocale() })
    await searched(search, 'Anfahrt')
    expect(search.collections.value).toEqual([])
    expect(search.hits.value.map((hit) => hit.collection)).toEqual([null])
  })

  it('reports a missing file and another version as unavailable', async () => {
    for (const respond of [status(404), () => file({ version: 2, entries: [] })]) {
      answer = respond
      const { search } = await mount({ locale: ownLocale() })
      await searched(search, 'Anfahrt')
      expect(search.status.value).toBe('unavailable')
      expect(search.hits.value).toEqual([])
    }
  })

  it('reports a failed request as an error and fetches again only on retry()', async () => {
    answer = () => Promise.reject(new TypeError('offline'))
    const { search } = await mount({ locale: ownLocale() })
    await searched(search, 'Anfahrt')
    expect(search.status.value).toBe('error')
    search.query.value = 'Anfahr'
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(requests).toHaveLength(1)
    answer = () => file()
    search.retry()
    await vi.waitFor(() => expect(search.status.value).toBe('ready'))
    expect(search.total.value).toBe(1)
  })

  it('treats a server error like a failed request', async () => {
    answer = status(503)
    const { search } = await mount({ locale: ownLocale() })
    await searched(search, 'Anfahrt')
    expect(search.status.value).toBe('error')
  })

  it('is loading while the first file is on its way', async () => {
    answer = () => new Promise<Response>(() => {})
    const { search } = await mount({ locale: ownLocale() })
    search.query.value = 'Anfahrt'
    await vi.waitFor(() => expect(search.status.value).toBe('loading'))
  })

  it('shares one request and ends it when the last user unmounts', async () => {
    answer = () => new Promise<Response>(() => {})
    const locale = ownLocale()
    const first = await mount({ locale })
    const second = await mount({ locale })
    first.search.warm()
    second.search.warm()
    expect(requests).toHaveLength(1)
    first.wrapper.unmount()
    expect(requests[0]!.signal?.aborted).toBe(false)
    second.wrapper.unmount()
    expect(requests[0]!.signal?.aborted).toBe(true)
  })

  it('asks for the file again after five minutes, and keeps it when that request fails', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const { search } = await mount({ locale: ownLocale() })
    await searched(search, 'Anfahrt')
    now.mockReturnValue(1_000_000 + 4 * 60_000)
    search.query.value = 'Neubau'
    await vi.waitFor(() => expect(search.hits.value[0]?.url).toBe('/bauen/baugenehmigung'))
    expect(requests).toHaveLength(1)
    now.mockReturnValue(1_000_000 + 6 * 60_000)
    answer = () => Promise.reject(new TypeError('offline'))
    search.query.value = 'Restmülltonne'
    await vi.waitFor(() => expect(search.hits.value[0]?.url).toBe('/umwelt/muellabfuhr'))
    expect(requests).toHaveLength(2)
    expect(search.status.value).toBe('ready')
  })

  it('searches the file of the new locale when the locale changes', async () => {
    const locale = ref(ownLocale())
    const { search } = await mount({ locale })
    await searched(search, 'Anfahrt')
    answer = () => file({ version: 1, locale: 'en', entries: [] })
    locale.value = ownLocale()
    await vi.waitFor(() => expect(search.total.value).toBe(0))
    expect(requests.at(-1)?.url).toBe(`/_search/${locale.value}.json`)
  })

  it('names the query its hits belong to, and says when not every word was found', async () => {
    const { search } = await mount({ locale: ownLocale(), debounceMs: 10_000 })
    search.query.value = 'Neubau Zeppelin'
    search.submit()
    await vi.waitFor(() => expect(search.status.value).toBe('ready'))
    expect([search.searched.value, search.partial.value]).toEqual(['Neubau Zeppelin', true])
    search.query.value = 'Neubau'
    await nextTick()
    expect(search.searched.value).toBe('Neubau Zeppelin')
    search.submit()
    expect([search.searched.value, search.partial.value]).toEqual(['Neubau', false])
  })

  it('says when a query is too short or holds no letter or digit', async () => {
    const { search } = await mount({ locale: ownLocale() })
    for (const [query, tooShort] of [
      ['', false],
      ['  ', false],
      ['a', true],
      ['?!', true],
      ['ab', false],
    ] as const) {
      search.query.value = query
      expect(search.tooShort.value, query).toBe(tooShort)
    }
  })

  it('shows as many hits as before when a new user takes up the same query', async () => {
    const entries = Array.from({ length: 5 }, (_, index) => ({
      url: `/p${index}`,
      title: 'Hafen',
      headings: [],
      text: '',
    }))
    answer = () => file({ version: 1, locale: 'de', entries })
    const locale = ownLocale()
    const first = await mount({ locale, limit: 2 })
    await searched(first.search, 'Hafen')
    first.search.showMore()
    first.wrapper.unmount()
    const second = await mount({ locale, limit: 2 })
    expect(second.search.hits.value).toHaveLength(4)
    second.search.query.value = 'Hafe'
    await vi.waitFor(() => expect(second.search.searched.value).toBe('Hafe'))
    expect(second.search.hits.value).toHaveLength(2)
  })

  it('builds the index on warm(), before anything is typed', async () => {
    const normalize = vi.fn((token: string) => token.toLowerCase())
    const { search } = await mount({ locale: ownLocale(), normalize })
    search.warm()
    await vi.waitFor(() => expect(normalize).toHaveBeenCalled())
    expect(search.status.value).toBe('idle')
  })

  it('stays idle when the query is cleared while the index is being built', async () => {
    const entries = Array.from({ length: 600 }, (_, index) => ({
      url: `/p${index}`,
      title: 'Hafen',
      headings: [],
      text: '',
    }))
    answer = () => file({ version: 1, locale: 'de', entries })
    const { search } = await mount({ locale: ownLocale() })
    search.query.value = 'Hafen'
    await vi.waitFor(() => expect(search.status.value).toBe('loading'))
    await new Promise((resolve) => setTimeout(resolve, 1))
    search.clear()
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect([search.status.value, search.total.value]).toEqual(['idle', 0])
  })

  it('drops the index of a custom normalisation with its last user', async () => {
    const normalize = vi.fn((token: string) => token.toLowerCase())
    const locale = ownLocale()
    const first = await mount({ locale, normalize })
    await searched(first.search, 'Anfahrt')
    first.wrapper.unmount()
    normalize.mockClear()
    const second = await mount({ locale, normalize })
    await vi.waitFor(() => expect(second.search.status.value).toBe('ready'))
    expect(normalize.mock.calls.map(([token]) => token)).toContain('Restmülltonne')
  })

  it('does not let an index built from a replaced file overwrite the newer one', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(9_000_000)
    const pages = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ url: `/p${index}`, title: 'Hafen', headings: [], text: '' }))
    answer = () => file({ version: 1, locale: 'de', entries: pages(600) })
    const normalize = (token: string) => token.toLowerCase()
    const locale = ownLocale()
    const first = await mount({ locale, normalize })
    await searched(first.search, 'Hafen')
    first.wrapper.unmount()
    now.mockReturnValue(9_000_000 + 6 * 60_000)
    answer = () => file({ version: 1, locale: 'de', entries: pages(1) })
    const second = await mount({ locale, normalize })
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect([second.search.status.value, second.search.total.value]).toEqual(['ready', 1])
  })

  it('keeps the index of the built-in normalisation for the next user', async () => {
    const locale = ownLocale()
    const first = await mount({ locale })
    await searched(first.search, 'Anfahrt')
    first.wrapper.unmount()
    const second = await mount({ locale })
    expect([second.search.status.value, second.search.total.value]).toEqual(['ready', 1])
  })

  it('answers from the loaded index while a revalidation hangs, and ends that request after a while', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(5_000_000)
    const { search } = await mount({ locale: ownLocale() })
    await searched(search, 'Anfahrt')
    now.mockReturnValue(5_000_000 + 6 * 60_000)
    answer = () => new Promise<Response>(() => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    search.query.value = 'Neubau'
    await vi.advanceTimersByTimeAsync(1)
    expect(search.hits.value[0]?.url).toBe('/bauen/baugenehmigung')
    expect(requests).toHaveLength(2)
    expect(requests[1]!.signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(requests[1]!.signal?.aborted).toBe(true)
    expect(search.status.value).toBe('ready')
    vi.useRealTimers()
  })

  it('reports an error when the first request hangs', async () => {
    answer = () => new Promise<Response>(() => {})
    const { search } = await mount({ locale: ownLocale() })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    search.query.value = 'Anfahrt'
    await vi.advanceTimersByTimeAsync(31_000)
    expect(search.status.value).toBe('error')
    vi.useRealTimers()
  })

  it('takes as long as a download needs while it makes progress', async () => {
    let body!: ReadableStreamDefaultController<Uint8Array>
    answer = () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start: (controller) => {
              body = controller
            },
          }),
        ),
      )
    const { search } = await mount({ locale: ownLocale() })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    search.query.value = 'Anfahrt'
    await vi.advanceTimersByTimeAsync(1)
    const bytes = new TextEncoder().encode(JSON.stringify(fixture))
    const size = Math.ceil(bytes.length / 4)
    for (let at = 0; at < bytes.length; at += size) {
      await vi.advanceTimersByTimeAsync(20_000)
      body.enqueue(bytes.slice(at, at + size))
    }
    body.close()
    vi.useRealTimers()
    await vi.waitFor(() => expect(search.status.value).toBe('ready'))
    expect(search.total.value).toBe(1)
    expect(requests[0]!.signal?.aborted).toBe(false)
  })

  it('ends a download that stops making progress', async () => {
    answer = () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const signal = requests.at(-1)!.signal!
              signal.addEventListener('abort', () => controller.error(signal.reason))
              controller.enqueue(new TextEncoder().encode('{'))
            },
          }),
        ),
      )
    const { search } = await mount({ locale: ownLocale() })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    search.query.value = 'Anfahrt'
    await vi.advanceTimersByTimeAsync(31_000)
    expect(requests[0]!.signal?.aborted).toBe(true)
    expect(search.status.value).toBe('error')
    vi.useRealTimers()
  })

  it('takes a normalisation of the consumer', async () => {
    const { search } = await mount({
      locale: ownLocale(),
      normalize: (token) => token.toLowerCase().replace(/^anfahrt$/, 'weg'),
      fuzzy: false,
      infix: false,
    })
    await searched(search, 'Weg')
    expect(search.hits.value.map((hit) => hit.url)).toEqual(['/buergerbuero'])
  })
})
