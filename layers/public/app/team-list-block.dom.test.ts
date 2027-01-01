import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TeamList from '../../../playground/app/blocks/TeamList.vue'

const DEPARTMENTS = [
  { id: 'd1', name: 'Planung', floor: 1 },
  { id: 'd2', name: 'Werft', floor: 2 },
]
const PEOPLE = Array.from({ length: 8 }, (_, index) => ({
  id: `p${index}`,
  name: `Person ${index}`,
  role: index === 7 ? 'Kranführung' : 'Zeichnen',
  bio: index === 7 ? '<p>Bedient den <strong>Hafenkran</strong> am Kai.</p>' : null,
  photo: null,
  department: index === 7 ? DEPARTMENTS[1] : DEPARTMENTS[0],
  profile: null,
}))

let answer: (url: string) => Promise<Response>
let sequence = 0

const code = (status: number) => (): Promise<Response> => Promise.resolve(new Response('', { status }))
const file = (collection: string, items: unknown[]): Promise<Response> =>
  Promise.resolve(
    new Response(
      JSON.stringify({ version: 1, collection, locale: 'de', total: items.length, files: 1, revision: 'r1', items }),
    ),
  )
const files = (url: string): Promise<Response> =>
  url.includes('/departments/') ? file('departments', DEPARTMENTS) : file('team', PEOPLE)
const team =
  (respond: (url: string) => Promise<Response>) =>
  (url: string): Promise<Response> =>
    url.includes('/departments/') ? files(url) : respond(url)

const people = (wrapper: VueWrapper) => wrapper.findAll('li').map((entry) => entry.get('h3').text())
const status = (wrapper: VueWrapper) => wrapper.get('[role="status"]').text()
const button = (wrapper: VueWrapper) => wrapper.find('button')
const quiet = () => new Promise((resolve) => setTimeout(resolve, 50))

async function rendered(route = '/team', items = PEOPLE.slice(0, 6)): Promise<VueWrapper> {
  const app = useNuxtApp()
  const { data, serverRendered } = app.payload
  const view = { items, matching: PEOPLE.length, complete: false, total: PEOPLE.length }
  const listKey = (key: string | symbol): boolean => typeof key === 'string' && key.startsWith('data:team:')
  app.payload.data = new Proxy(data, {
    get: (target, key): unknown => (listKey(key) ? view : Reflect.get(target, key)),
    getOwnPropertyDescriptor: (target, key) =>
      listKey(key)
        ? { configurable: true, enumerable: true, writable: true, value: view }
        : Reflect.getOwnPropertyDescriptor(target, key),
  })
  app.payload.serverRendered = true
  app.isHydrating = true
  try {
    return await mountSuspended(TeamList, { attachTo: document.body, route, props: { heading: 'Unser Team' } })
  } finally {
    app.isHydrating = false
    app.payload.data = data
    app.payload.serverRendered = serverRendered
  }
}

enableAutoUnmount(afterEach)

describe('the team list block', () => {
  beforeEach(() => {
    clearNuxtData()
    useRuntimeConfig().app.baseURL = `/site-${++sequence}/`
    answer = files
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => answer(url)),
    )
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    useRuntimeConfig().app.baseURL = '/'
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('names its search by the heading', async () => {
    const wrapper = await rendered()
    const heading = wrapper.get('h2')
    expect(heading.attributes('id')).toBeTruthy()
    expect(wrapper.get('form').attributes('aria-labelledby')).toBe(heading.attributes('id'))
  })

  it('offers no search and no filter while nobody is published', async () => {
    answer = team(() => file('team', []))
    const none = await mountSuspended(TeamList, { route: '/team', props: { heading: 'Unser Team' } })
    await vi.waitFor(() => expect(status(none)).toBe('Hier ist noch niemand eingetragen.'))
    expect(none.find('form').exists()).toBe(false)
  })

  it('keeps its search beside a choice that matches nobody and once it is emptied', async () => {
    const wrapper = await rendered()
    await wrapper.get('input').setValue('Nachtfalter')
    await vi.waitFor(() => expect(status(wrapper)).toBe('Keine Person passt zu dieser Auswahl.'))
    const field = wrapper.get('input').element
    await wrapper.get('input').setValue('')
    expect(wrapper.get('input').element).toBe(field)
    await vi.waitFor(() => expect(people(wrapper)).toHaveLength(6))
    expect(wrapper.get('input').element).toBe(field)
  })

  it('keeps its number out of the index of the site search', async () => {
    const wrapper = await rendered()
    expect(wrapper.get('[role="status"]').attributes('data-kestrel-search')).toBe('off')
  })

  it('shows the people the page carries although the site serves no file, and offers to try again once more are asked for', async () => {
    answer = team(code(404))
    const wrapper = await rendered()
    await quiet()
    expect([people(wrapper).length, status(wrapper), button(wrapper).text()]).toEqual([
      6,
      '8 Personen',
      'Weitere anzeigen',
    ])
    await button(wrapper).trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toBe('Die Liste konnte nicht vollständig geladen werden.')
    expect([people(wrapper).length, status(wrapper)]).toEqual([6, ''])
    expect(wrapper.findAll('button').map((found) => found.text())).toEqual(['Erneut versuchen'])
  })

  it('says beside the button that it loads and that it failed, and keeps the focus there', async () => {
    let settle: (response: Response) => void = () => {}
    answer = team(code(503))
    const wrapper = await rendered()
    await quiet()
    answer = team(
      () =>
        new Promise((resolve) => {
          settle = resolve
        }),
    )
    const more = button(wrapper)
    more.element.focus()
    await more.trigger('click')
    expect([more.text(), more.attributes('aria-disabled')]).toEqual(['Wird geladen …', 'true'])
    settle(new Response('', { status: 503 }))
    await vi.waitFor(() => expect(more.text()).toBe('Erneut versuchen'))
    expect(document.activeElement).toBe(more.element)
    const alert = wrapper.get('[role="alert"]').element
    expect(wrapper.get('ul').element.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(alert.nextElementSibling).toBe(more.element)
  })

  it('moves the focus to the first new person after more were shown and after another try', async () => {
    const wrapper = await rendered()
    button(wrapper).element.focus()
    await button(wrapper).trigger('click')
    await vi.waitFor(() => expect(people(wrapper)).toHaveLength(8))
    await vi.waitFor(() => expect(document.activeElement?.querySelector('h3')?.textContent).toBe('Person 6'))
    expect(button(wrapper).exists()).toBe(false)
    wrapper.unmount()

    useRuntimeConfig().app.baseURL = `/site-${++sequence}/`
    answer = team(code(503))
    const second = await rendered()
    button(second).element.focus()
    await button(second).trigger('click')
    await vi.waitFor(() => expect(button(second).text()).toBe('Erneut versuchen'))
    answer = files
    await button(second).trigger('click')
    await vi.waitFor(() => expect(people(second)).toHaveLength(8))
    await vi.waitFor(() => expect(document.activeElement?.querySelector('h3')?.textContent).toBe('Person 6'))
  })

  it('leaves the focus where the visitor moved it while more people loaded', async () => {
    let settle: () => void = () => {}
    answer = team(
      (url) =>
        new Promise((resolve) => {
          settle = () => void files(url).then(resolve)
        }),
    )
    const wrapper = await rendered()
    button(wrapper).element.focus()
    await button(wrapper).trigger('click')
    wrapper.get('input').element.focus()
    settle()
    await vi.waitFor(() => expect(people(wrapper)).toHaveLength(8))
    await quiet()
    expect(document.activeElement).toBe(wrapper.get('input').element)
  })

  it('shows nobody as an answer to a search or a department it could not load, and goes back to the field to try again', async () => {
    answer = team(code(503))
    const wrapper = await rendered()
    await wrapper.get('input').setValue('Kran')
    await vi.waitFor(() => expect(button(wrapper).text()).toBe('Erneut versuchen'))
    expect(people(wrapper)).toEqual([])
    expect(wrapper.get('[role="alert"]').text()).toBe('Die Liste konnte nicht geladen werden.')
    await wrapper.get('input').setValue('')
    await vi.waitFor(() => expect(people(wrapper)).toHaveLength(6))
    await wrapper.get('select').setValue('d2')
    await vi.waitFor(() => expect(button(wrapper).exists() && button(wrapper).text()).toBe('Erneut versuchen'))
    expect(people(wrapper)).toEqual([])
    answer = files
    button(wrapper).element.focus()
    await button(wrapper).trigger('click')
    expect(document.activeElement).toBe(wrapper.get('input').element)
    await vi.waitFor(() => expect(people(wrapper)).toEqual(['Person 7']))
  })

  it('marks what a search found in the text of a person, too', async () => {
    const wrapper = await rendered()
    await wrapper.get('input').setValue('Hafenkran')
    await vi.waitFor(() => expect(people(wrapper)).toEqual(['Person 7']))
    await vi.waitFor(() => expect(wrapper.find('li strong mark').exists()).toBe(true))
    expect(wrapper.get('li strong').html()).toBe('<strong><mark>Hafenkran</mark></strong>')
  })

  it('leads a link to a person it does not show yet, also when the same link is followed again behind another choice', async () => {
    const wrapper = await rendered('/team#team-p7')
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('team-p7'))
    await wrapper.get('select').setValue('d1')
    await vi.waitFor(() => expect(wrapper.find('#team-p7').exists()).toBe(false))
    wrapper.get('select').element.focus()
    await useRouter().push('/team#team-p7')
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('team-p7'))
    expect(wrapper.get('select').element.value).toBe('')
  })

  it('names the elements once although the page has two lists', async () => {
    const first = await rendered()
    const second = await rendered()
    expect(first.findAll('li').map((entry) => entry.attributes('id'))).toContain('team-p0')
    expect(second.findAll('li').map((entry) => entry.attributes('id'))).toEqual(
      Array.from({ length: 6 }, () => undefined),
    )
  })

  it('names the language of a text that stands in for a missing translation', async () => {
    const wrapper = await rendered('/team', [{ ...PEOPLE[7]!, ...{ _lang: { role: 'de', bio: 'de' } } }])
    expect(wrapper.findAll('li [lang="de"]').map((text) => text.text())).toEqual([
      'Kranführung',
      'Bedient den Hafenkran am Kai.',
    ])
  })
})
