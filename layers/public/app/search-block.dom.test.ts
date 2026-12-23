import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Search from '../../../playground/app/blocks/Search.vue'
import fixture from './utils/__fixtures__/search-de.json'

let answer: () => Promise<Response>
let clock = Date.now()

const file = (body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body)))
const message = (wrapper: VueWrapper) => wrapper.get('[role="status"]').text()

async function typed(query: string): Promise<VueWrapper> {
  const wrapper = await mountSuspended(Search, { attachTo: document.body, route: '/' })
  await wrapper.get('input').setValue(query)
  return wrapper
}

enableAutoUnmount(afterEach)

describe('the search block', () => {
  beforeEach(() => {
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

  it('lists the hits as links with the found words marked, and says their number half a second after the last key', async () => {
    const wrapper = await typed('')
    await wrapper.get('input').trigger('focus')
    await new Promise((resolve) => setTimeout(resolve, 100))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await wrapper.get('input').setValue('Bürgerbüro')
    await vi.advanceTimersByTimeAsync(600)
    expect(message(wrapper)).toBe('')
    await vi.advanceTimersByTimeAsync(100)
    expect(message(wrapper)).toBe('3 Treffer für „Bürgerbüro“')
    vi.useRealTimers()
    expect(wrapper.get('ol a').attributes('href')).toBe('/buergerbuero')
    expect(wrapper.findAll('ol mark').map((mark) => mark.text())).toContain('Bürgerbüro')
  })

  it('shows markup from the file as text', async () => {
    const wrapper = await typed('Anhänge')
    await vi.waitFor(() => expect(wrapper.find('ol a').exists()).toBe(true))
    expect(wrapper.get('ol p').text()).toContain('<script>')
    expect(wrapper.find('ol script').exists()).toBe(false)
  })

  it('says when nothing matches and when the site has no index', async () => {
    const none = await typed('Zeppelin')
    await vi.waitFor(() => expect(message(none)).toBe('Keine Treffer für „Zeppelin“'))
    none.unmount()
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
