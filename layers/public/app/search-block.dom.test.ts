import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Search from '../../../playground/app/blocks/Search.vue'
import fixture from './utils/__fixtures__/search-de.json'

let answer: () => Promise<Response>
let clock = Date.now()

const file = (body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body)))
const message = (wrapper: VueWrapper) => wrapper.get('[role="status"]').text()
const count = (wrapper: VueWrapper) => wrapper.find('.block-search__count').exists() ? wrapper.get('.block-search__count').text() : ''

async function typed(query: string): Promise<VueWrapper> {
  const wrapper = await mountSuspended(Search, { attachTo: document.body, route: '/' })
  await wrapper.get('input').setValue(query)
  return wrapper
}

enableAutoUnmount(afterEach)

async function forgetQuery(): Promise<void> {
  const wrapper = await mountSuspended(Search, { route: '/' })
  await wrapper.get('input').setValue('')
  wrapper.unmount()
}

describe('the search block', () => {
  beforeEach(async () => {
    await forgetQuery()
    clearNuxtState()
    clearNuxtData()
    clock += 60 * 60_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)
    answer = file(fixture)
    vi.stubGlobal('fetch', vi.fn(() => answer()))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('labels a search field that has no name, so no form submit can carry the term', async () => {
    const wrapper = await typed('')
    const input = wrapper.get('input')
    expect(input.attributes('type')).toBe('search')
    expect(input.attributes('name')).toBeUndefined()
    expect(wrapper.get('form').attributes('role')).toBe('search')
    expect(wrapper.get(`label[for="${input.attributes('id')}"]`).text()).toBe('Website durchsuchen')
    expect(message(wrapper)).toBe('')
    expect(wrapper.find('ol').exists()).toBe(false)
  })

  it('lists the hits as links with the found words marked, and shows their number together with them', async () => {
    const wrapper = await typed('Bürgerbüro')
    await vi.waitFor(() => expect(wrapper.find('ol a').exists()).toBe(true))
    expect(count(wrapper)).toBe('3 Treffer für „Bürgerbüro“')
    expect(message(wrapper)).toBe('')
    expect(wrapper.get('ol').attributes('role')).toBe('list')
    expect(wrapper.get('ol a').attributes('href')).toBe('/buergerbuero')
    expect(wrapper.findAll('ol mark').map((mark) => mark.text())).toContain('Bürgerbüro')
    await vi.waitFor(() => expect(message(wrapper)).toBe('3 Treffer für „Bürgerbüro“'))
  })

  it('announces half a second after the last key, and never pairs a new query with an old number', async () => {
    const wrapper = await typed('Bürgerbüro')
    await vi.waitFor(() => expect(message(wrapper)).not.toBe(''))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await wrapper.get('input').setValue('Neubau')
    expect(count(wrapper)).toBe('3 Treffer für „Bürgerbüro“')
    await vi.advanceTimersByTimeAsync(200)
    expect(count(wrapper)).toBe('1 Treffer für „Neubau“')
    await vi.advanceTimersByTimeAsync(400)
    expect(message(wrapper)).toBe('3 Treffer für „Bürgerbüro“')
    await vi.advanceTimersByTimeAsync(200)
    expect(message(wrapper)).toBe('1 Treffer für „Neubau“')
  })

  it('searches while a keyboard is still composing the word', async () => {
    const wrapper = await typed('')
    const input = wrapper.get('input')
    await input.trigger('compositionstart')
    input.element.value = 'Neubau'
    await input.trigger('input')
    await vi.waitFor(() => expect(count(wrapper)).toBe('1 Treffer für „Neubau“'))
  })

  it('takes over what was typed before the page came alive', async () => {
    const early = document.createElement('input')
    early.value = 'Neubau'
    const byId = document.getElementById.bind(document)
    vi.spyOn(document, 'getElementById').mockImplementation((id) => (id.startsWith('site-search-') ? early : byId(id)))
    const wrapper = await mountSuspended(Search, { attachTo: document.body, route: '/' })
    await vi.waitFor(() => expect(count(wrapper)).toBe('1 Treffer für „Neubau“'))
    expect(wrapper.get('input').element.value).toBe('Neubau')
  })

  it('sets up where the DOM element classes do not exist, as on the server', async () => {
    vi.stubGlobal('HTMLInputElement', undefined)
    const wrapper = await mountSuspended(Search, { attachTo: document.body, route: '/' })
    expect(wrapper.find('input').exists()).toBe(true)
  })

  it('says that not every word was found', async () => {
    const wrapper = await typed('Neubau Zeppelin')
    await vi.waitFor(() => expect(count(wrapper)).toBe('1 Treffer für „Neubau Zeppelin“ Keine Seite enthält alle Wörter.'))
  })

  it('shortens a very long query in its messages', async () => {
    const wrapper = await typed('Zeppelin '.repeat(30))
    await vi.waitFor(() => expect(count(wrapper)).toContain('…“'))
    expect(count(wrapper).length).toBeLessThan(90)
  })

  it('asks for more than one character only after a pause or on Enter', async () => {
    const hint = 'Bitte mindestens zwei Buchstaben oder Ziffern eingeben.'
    const wrapper = await typed('')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const input = wrapper.get('input')
    await input.setValue('a')
    await vi.advanceTimersByTimeAsync(400)
    expect(count(wrapper)).toBe('')
    await vi.advanceTimersByTimeAsync(100)
    expect([count(wrapper), message(wrapper)]).toEqual([hint, hint])
    await input.setValue('?')
    expect([count(wrapper), message(wrapper)]).toEqual(['', ''])
    await wrapper.get('form').trigger('submit')
    expect([count(wrapper), message(wrapper)]).toEqual([hint, hint])
    await input.setValue('')
    await vi.advanceTimersByTimeAsync(600)
    expect([count(wrapper), message(wrapper)]).toEqual(['', ''])
  })

  it('shows no hint while the first letters of a search are typed', async () => {
    const wrapper = await typed('')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await wrapper.get('input').setValue('N')
    await vi.advanceTimersByTimeAsync(200)
    await wrapper.get('input').setValue('Ne')
    await vi.advanceTimersByTimeAsync(100)
    expect(count(wrapper)).not.toContain('Bitte')
  })

  it('searches at once on submit and leaves the field only on a touch device', async () => {
    let coarse = false
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => Object.assign(new EventTarget(), { matches: coarse && query === '(pointer: coarse)', media: query, onchange: null, addListener: () => {}, removeListener: () => {} }))
    const wrapper = await typed('')
    const input = wrapper.get('input')
    input.element.focus()
    await input.setValue('Neubau')
    await wrapper.get('form').trigger('submit')
    expect(document.activeElement).toBe(input.element)
    coarse = true
    await wrapper.get('form').trigger('submit')
    expect(document.activeElement).not.toBe(input.element)
  })

  it('shows the path of hits that have the same title', async () => {
    const entry = (url: string, title: string) => ({ url, title, headings: [], text: 'Hafen' })
    answer = file({ version: 1, locale: 'de', entries: [entry('/nord/hafen', 'Hafen'), entry('/sued/hafen', 'Hafen'), entry('/werft', 'Werft')] })
    const wrapper = await typed('Hafen')
    await vi.waitFor(() => expect(wrapper.findAll('ol li')).toHaveLength(3))
    expect(wrapper.findAll('.block-search__path').map((path) => path.text())).toEqual(['/nord/hafen', '/sued/hafen'])
  })

  it('shows markup from the file as text', async () => {
    const wrapper = await typed('Anhänge')
    await vi.waitFor(() => expect(wrapper.find('ol a').exists()).toBe(true))
    expect(wrapper.get('ol p').text()).toContain('<script>')
    expect(wrapper.find('ol script').exists()).toBe(false)
  })

  it('says when nothing matches and when the site has no index', async () => {
    const none = await typed('Zeppelin')
    await vi.waitFor(() => expect(count(none)).toBe('Keine Treffer für „Zeppelin“'))
    none.unmount()
    await forgetQuery()
    clearNuxtState()
    clock += 60 * 60_000
    answer = () => Promise.resolve(new Response('', { status: 404 }))
    const missing = await typed('Zeppelin')
    await vi.waitFor(() => expect(message(missing)).toBe('Die Suche ist derzeit nicht verfügbar.'))
  })

  it('offers to try again after a failed request and returns the focus to the field', async () => {
    answer = () => Promise.reject(new TypeError('offline'))
    const wrapper = await typed('Rathaus')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toContain('Die Suche konnte nicht geladen werden.')
    answer = file(fixture)
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(document.activeElement).toBe(wrapper.get('input').element)
    await vi.waitFor(() => expect(wrapper.find('ol a').exists()).toBe(true))
  })

  it('moves the focus to the first new hit on "more"', async () => {
    const entries = Array.from({ length: 12 }, (_, index) => ({ url: `/p${String(index).padStart(2, '0')}`, title: 'Hafen', headings: [], text: '' }))
    answer = file({ version: 1, locale: 'de', entries })
    const wrapper = await typed('Hafen')
    await vi.waitFor(() => expect(wrapper.findAll('ol a')).toHaveLength(10))
    const more = wrapper.findAll('button').find((button) => button.text() === 'Weitere Treffer anzeigen')!
    await more.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('ol a')).toHaveLength(12))
    expect(document.activeElement?.getAttribute('href')).toBe('/p10')
  })
})
