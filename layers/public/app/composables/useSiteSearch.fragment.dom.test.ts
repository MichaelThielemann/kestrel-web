import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from '../utils/__fixtures__/search-de.json'
import { useSiteSearch, type SiteSearchOptions } from './useSiteSearch'

type Search = ReturnType<typeof useSiteSearch>

const requests: string[] = []
const mounted: { unmount: () => void }[] = []

async function mount(route: string, options: SiteSearchOptions = { fragment: 'suche' }) {
  let search: Search | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        search = useSiteSearch({ debounceMs: 0, locale: 'de', ...options })
        return () => h('div')
      },
    }),
    { route },
  )
  mounted.push(wrapper)
  return { wrapper, search: search! }
}

const address = (): string => `${window.location.pathname}${window.location.hash}`
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

describe('useSiteSearch with the term in the address fragment', () => {
  beforeEach(async () => {
    requests.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        requests.push(url)
        return Promise.resolve(new Response(JSON.stringify(fixture)))
      }),
    )
    const reset = await mount('/', {})
    reset.search.clear()
    reset.wrapper.unmount()
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('searches the term of a link, and sends it nowhere', async () => {
    const { search } = await mount('/suche#suche=Anfahrt')
    await vi.waitFor(() => expect(search.total.value).toBe(1))
    expect(search.query.value).toBe('Anfahrt')
    expect(requests).toEqual(['/_search/de.json'])
  })

  it('writes the term without a history entry and removes it with an empty field', async () => {
    const { search } = await mount('/suche')
    const length = window.history.length
    search.query.value = 'Rest müll'
    await vi.waitFor(() => expect(address()).toBe('/suche#suche=Rest%20m%C3%BCll'), { timeout: 2000 })
    expect(window.history.state).toMatchObject({ current: '/suche#suche=Rest%20m%C3%BCll' })
    search.clear()
    await vi.waitFor(() => expect(address()).toBe('/suche'))
    expect(window.history.state).toMatchObject({ current: '/suche' })
    expect(window.history.length).toBe(length)
  })

  it('writes after the debounce, not with every keystroke', async () => {
    const { search } = await mount('/suche', { fragment: 'suche', debounceMs: 10_000 })
    search.query.value = 'Anf'
    await settled()
    expect(address()).toBe('/suche')
  })

  it('follows a fragment that changes, and keeps the search over an anchor link', async () => {
    const { search } = await mount('/suche#suche=Anfahrt')
    await useRouter().push('/suche#suche=Neubau')
    await vi.waitFor(() => expect(search.query.value).toBe('Neubau'))
    await useRouter().push('/suche#kontakt')
    await settled()
    expect([search.query.value, address()]).toEqual(['Neubau', '/suche#kontakt'])
    search.query.value = 'Neubaut'
    await vi.waitFor(() => expect(address()).toBe('/suche#kontakt&suche=Neubaut'))
  })

  it('empties the field on the way back to the address without a term', async () => {
    const { search } = await mount('/suche')
    await useRouter().push('/suche#suche=Anfahrt')
    await vi.waitFor(() => expect(search.query.value).toBe('Anfahrt'))
    await useRouter().push('/suche')
    await vi.waitFor(() => expect(search.query.value).toBe(''))
    expect(address()).toBe('/suche')
  })

  it('follows a link to the address the router believes it is on', async () => {
    const { search } = await mount('/suche#suche=Anfahrt')
    search.query.value = 'Neubau'
    await vi.waitFor(() => expect(address()).toBe('/suche#suche=Neubau'))
    await useRouter().push('/suche#suche=Anfahrt')
    await vi.waitFor(() => expect(search.query.value).toBe('Anfahrt'))
    expect(address()).toBe('/suche#suche=Anfahrt')
    expect(window.history.state).toMatchObject({ current: '/suche#suche=Anfahrt' })
  })

  it('empties the field on a plain link to the same page after typing', async () => {
    const { search } = await mount('/suche')
    search.query.value = 'Neubau'
    await vi.waitFor(() => expect(address()).toBe('/suche#suche=Neubau'))
    await useRouter().push('/suche')
    await vi.waitFor(() => expect(search.query.value).toBe(''))
    expect(address()).toBe('/suche')
  })

  it('keeps the search on a repeated anchor link', async () => {
    const { search } = await mount('/suche#kontakt')
    search.query.value = 'Neubau'
    await vi.waitFor(() => expect(address()).toBe('/suche#kontakt&suche=Neubau'))
    await useRouter().push('/suche#kontakt')
    await settled()
    expect([search.query.value, address()]).toEqual(['Neubau', '/suche#kontakt'])
  })

  it('takes a repeated link over what was typed within the debounce', async () => {
    const { search } = await mount('/suche#suche=Anfahrt', { fragment: 'suche', debounceMs: 30 })
    search.query.value = 'Neubau'
    await nextTick()
    await useRouter().push('/suche#suche=Anfahrt')
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect([search.query.value, address()]).toEqual(['Anfahrt', '/suche#suche=Anfahrt'])
  })

  it('does not write the term onto the address of the page it is left for', async () => {
    const { search } = await mount('/suche', { fragment: 'suche', debounceMs: 30 })
    search.query.value = 'Neubau'
    await nextTick()
    await useRouter().push('/woanders')
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(address()).toBe('/woanders')
  })

  it('writes nothing after its last user is gone', async () => {
    const { wrapper, search } = await mount('/suche', { fragment: 'suche', debounceMs: 30 })
    search.query.value = 'Neubau'
    await nextTick()
    wrapper.unmount()
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(address()).toBe('/suche')
  })

  it('keeps an anchor at the start and starts no search', async () => {
    const { search } = await mount('/suche#kontakt')
    await settled()
    expect([search.query.value, search.status.value, address()]).toEqual(['', 'idle', '/suche#kontakt'])
    expect(requests).toEqual([])
  })

  it('takes a malformed fragment as it stands', async () => {
    const { search } = await mount('/suche#suche=100%')
    await settled()
    expect(search.query.value).toBe('100%')
  })

  it('neither reads nor writes the address without the option', async () => {
    const { search } = await mount('/suche#suche=Anfahrt', {})
    await settled()
    expect(search.query.value).toBe('')
    search.query.value = 'Neubau'
    await settled()
    expect(address()).toBe('/suche#suche=Anfahrt')
  })
})
