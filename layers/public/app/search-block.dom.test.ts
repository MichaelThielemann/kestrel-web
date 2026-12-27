import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Search from '../../../playground/app/blocks/Search.vue'
import fixture from './utils/__fixtures__/search-de.json'

let answer: () => Promise<Response>
let clock = Date.now()

const file = (body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body)))
const message = (wrapper: VueWrapper) => wrapper.get('[role="status"]').text()
const count = (wrapper: VueWrapper) =>
  wrapper.find('.block-search__count').exists() ? wrapper.get('.block-search__count').text() : ''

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
    vi.stubGlobal(
      'fetch',
      vi.fn(() => answer()),
    )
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
    await vi.waitFor(() =>
      expect(count(wrapper)).toBe('1 Treffer für „Neubau Zeppelin“ Kein Treffer enthält alle Wörter.'),
    )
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
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      Object.assign(new EventTarget(), {
        matches: coarse && query === '(pointer: coarse)',
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
      }),
    )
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
    answer = file({
      version: 1,
      locale: 'de',
      entries: [entry('/nord/hafen', 'Hafen'), entry('/sued/hafen', 'Hafen'), entry('/werft', 'Werft')],
    })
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

  it('offers to try again after a failed request, keeps the focus there when that fails, and returns it to the field once there are hits', async () => {
    answer = () => Promise.reject(new TypeError('offline'))
    const wrapper = await typed('Rathaus')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toContain('Die Suche konnte nicht geladen werden.')
    const again = wrapper.get<HTMLButtonElement>('.site-button')
    expect(again.text()).toBe('Erneut versuchen')
    again.element.focus()
    await again.trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(again.attributes('aria-disabled')).toBe('true')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(again.attributes('aria-disabled')).toBeUndefined()
    expect(document.activeElement).toBe(again.element)

    answer = file(fixture)
    await again.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('ol a').exists()).toBe(true))
    expect(document.activeElement).toBe(wrapper.get('input').element)
    expect(wrapper.find('.site-button').exists()).toBe(false)
  })

  it('moves the focus to the first new hit on "more"', async () => {
    const entries = Array.from({ length: 12 }, (_, index) => ({
      url: `/p${String(index).padStart(2, '0')}`,
      title: 'Hafen',
      headings: [],
      text: '',
    }))
    answer = file({ version: 1, locale: 'de', entries })
    const wrapper = await typed('Hafen')
    await vi.waitFor(() => expect(wrapper.findAll('ol a')).toHaveLength(10))
    const more = wrapper.findAll('button').find((button) => button.text() === 'Weitere Treffer anzeigen')!
    await more.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('ol a')).toHaveLength(12))
    expect(document.activeElement?.getAttribute('href')).toBe('/p10')
  })

  describe('with hits from several collections', () => {
    const page = (url: string, collection: string, title = 'Hafen', text = '') => ({
      url,
      title,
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
      ...Array.from({ length: 11 }, (_, index) => page(`/p${String(index).padStart(2, '0')}`, 'pages')),
      page('/blog/a', 'blog'),
      page('/blog/kran', 'blog', 'Kran', 'Werft'),
    ]
    const options = (wrapper: VueWrapper) => wrapper.findAll('fieldset label').map((label) => label.text())
    const choose = (wrapper: VueWrapper, name: string) => wrapper.get(`fieldset input[value="${name}"]`).setValue()

    beforeEach(() => {
      answer = file({ version: 1, locale: 'de', collections, entries })
    })

    it('offers the collections that have hits as one group of radio buttons with their number in the name', async () => {
      const wrapper = await typed('Hafen')
      await vi.waitFor(() => expect(options(wrapper)).toEqual(['Alle (12)', 'Seiten (11)', 'Blog (1)']))
      expect(wrapper.get('fieldset legend').text()).toBe('Ergebnisse eingrenzen')
      const radios = wrapper.findAll<HTMLInputElement>('fieldset input[type="radio"]')
      expect(new Set(radios.map((radio) => radio.element.name)).size).toBe(1)
      expect(radios.map((radio) => radio.element.checked)).toEqual([true, false, false])
      expect(wrapper.get('form').find('fieldset').exists()).toBe(false)
      expect(
        wrapper
          .findAll('.block-search__collection')
          .map((label) => label.text())
          .slice(0, 2),
      ).toEqual(['Blog', 'Seiten'])
    })

    it('filters at once, keeps the focus on the choice and says the new number', async () => {
      const wrapper = await typed('Hafen')
      await vi.waitFor(() => expect(wrapper.find('fieldset').exists()).toBe(true))
      const radio = wrapper.get<HTMLInputElement>('fieldset input[value="blog"]')
      radio.element.focus()
      await radio.setValue()
      expect(wrapper.findAll('ol a').map((link) => link.attributes('href'))).toEqual(['/blog/a'])
      expect(options(wrapper)).toEqual(['Alle (12)', 'Seiten (11)', 'Blog (1)'])
      expect(document.activeElement).toBe(radio.element)
      expect(count(wrapper)).toBe('1 Treffer für „Hafen“')
      await vi.waitFor(() => expect(message(wrapper)).toBe('1 Treffer für „Hafen“'))
    })

    it('shows no filter while all hits are of one collection', async () => {
      const wrapper = await typed('Kran')
      await vi.waitFor(() => expect(wrapper.findAll('ol li')).toHaveLength(1))
      expect(wrapper.find('fieldset').exists()).toBe(false)
    })

    it('keeps a choice that has no hits, says so and offers all of them', async () => {
      const wrapper = await typed('Hafen')
      await vi.waitFor(() => expect(wrapper.find('fieldset').exists()).toBe(true))
      await choose(wrapper, 'pages')
      await wrapper.get('input[type="search"]').setValue('Kran')
      await vi.waitFor(() => expect(count(wrapper)).toBe('Keine Treffer für „Kran“ in „Seiten“'))
      expect(options(wrapper)).toEqual(['Alle (1)', 'Seiten (0)', 'Blog (1)'])
      await choose(wrapper, '')
      expect(wrapper.findAll('ol a').map((link) => link.attributes('href'))).toEqual(['/blog/kran'])
    })

    it('comes back to the choice with the query, and starts over with an emptied field', async () => {
      const first = await typed('Hafen')
      await vi.waitFor(() => expect(first.find('fieldset').exists()).toBe(true))
      await choose(first, 'blog')
      first.unmount()
      const again = await mountSuspended(Search, { attachTo: document.body, route: '/' })
      await vi.waitFor(() => expect(count(again)).toBe('1 Treffer für „Hafen“'))
      await again.get('input[type="search"]').setValue('')
      await again.get('input[type="search"]').setValue('Hafen')
      await vi.waitFor(() => expect(count(again)).toBe('12 Treffer für „Hafen“'))
    })

    it('leaves the filter out where an editor turned it off, whatever was chosen elsewhere', async () => {
      const other = await typed('Hafen')
      await vi.waitFor(() => expect(other.find('fieldset').exists()).toBe(true))
      await choose(other, 'blog')
      other.unmount()
      const wrapper = await mountSuspended(Search, {
        attachTo: document.body,
        route: '/',
        props: { filterByCollection: false },
      })
      await vi.waitFor(() => expect(count(wrapper)).toBe('12 Treffer für „Hafen“'))
      expect(wrapper.find('fieldset').exists()).toBe(false)
    })
  })

  describe('with entries that have no page', () => {
    const team = {
      name: 'team',
      label: 'Team',
      source: {
        data: '/_data/team/de.json',
        title: { path: 'name', kind: 'text' },
        text: [{ path: 'role', kind: 'text' }],
        page: '/team',
        anchor: 'team-{id}',
        anchored: ['ada', 'ben'],
      },
    }
    const index = {
      version: 1,
      locale: 'de',
      collections: [{ name: 'pages', label: 'Seiten' }, team],
      entries: [
        { url: '/bauen', title: 'Planung', headings: [], text: 'Bauen', collection: 'pages' },
        { url: '/team', title: 'Wir', headings: [], text: '', collection: 'pages' },
      ],
    }
    const people = {
      version: 1,
      collection: 'team',
      locale: 'de',
      total: 2,
      files: 1,
      items: [
        { id: 'ada', name: 'Alex', role: 'Planung' },
        { id: 'ben', name: 'Alex', role: 'Planung' },
      ],
    }
    let data: () => Promise<Response>
    let revision = 0

    beforeEach(() => {
      data = file({ ...people, revision: `r${++revision}` })
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => (url.startsWith('/_data/') ? data() : file({ ...index, revision })())),
      )
    })

    it('links an entry to its element and shows the path without it', async () => {
      const wrapper = await typed('Alex')
      await vi.waitFor(() => expect(wrapper.findAll('ol a')).toHaveLength(2))
      expect(wrapper.findAll('ol a').map((link) => link.attributes('href'))).toEqual([
        '/team#team-ada',
        '/team#team-ben',
      ])
      expect(wrapper.findAll('.block-search__path').map((path) => path.text())).toEqual(['/team', '/team'])
      expect(wrapper.findAll('.block-search__collection').map((label) => label.text())).toEqual(['Team', 'Team'])
      expect(wrapper.find('.site-button').exists()).toBe(false)
    })

    it('names the language of a hit that stands in for a missing translation', async () => {
      data = file({
        ...people,
        revision: `r${++revision}`,
        items: [
          { id: 'ada', name: 'Alex', role: 'Planning', _lang: { role: 'en' } },
          { id: 'ben', name: 'Kim', role: 'Planung' },
        ],
      })
      const wrapper = await typed('Alex')
      await vi.waitFor(() => expect(wrapper.findAll('ol a')).toHaveLength(1))
      expect([
        wrapper.get('ol a').attributes('lang'),
        wrapper.get('.block-search__excerpt').attributes('lang'),
      ]).toEqual([undefined, 'en'])
    })

    it('says that results are missing, announces it and loads them on request, without moving the focus a visitor took elsewhere', async () => {
      data = () => Promise.resolve(new Response('', { status: 404 }))
      const wrapper = await typed('Planung')
      await vi.waitFor(() => expect(count(wrapper)).toBe('1 Treffer für „Planung“ Ein Teil der Ergebnisse fehlt.'))
      await vi.waitFor(() => expect(message(wrapper)).toBe('1 Treffer für „Planung“ Ein Teil der Ergebnisse fehlt.'))
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      const again = wrapper.get<HTMLButtonElement>('.site-button')
      expect(again.text()).toBe('Erneut versuchen')
      again.element.focus()
      await again.trigger('click')
      await vi.waitFor(() => expect(count(wrapper)).toBe('1 Treffer für „Planung“ Ein Teil der Ergebnisse fehlt.'))
      expect(document.activeElement).toBe(again.element)
      data = file({ ...people, revision: `r${++revision}` })
      await again.trigger('click')
      again.element.blur()
      await vi.waitFor(() => expect(count(wrapper)).toBe('3 Treffer für „Planung“'))
      expect(document.activeElement).toBe(document.body)
      expect(wrapper.find('.site-button').exists()).toBe(false)
    })

    it('says so beside no hits, too', async () => {
      data = () => Promise.resolve(new Response('', { status: 404 }))
      const wrapper = await typed('Alex')
      await vi.waitFor(() => expect(count(wrapper)).toBe('Keine Treffer für „Alex“ Ein Teil der Ergebnisse fehlt.'))
    })
  })

  it('leaves the excerpt out of a hit without text', async () => {
    answer = file({ version: 1, locale: 'de', entries: [{ url: '/kran', title: 'Kran', headings: [], text: '' }] })
    const wrapper = await typed('Kran')
    await vi.waitFor(() => expect(wrapper.findAll('ol li')).toHaveLength(1))
    expect(wrapper.find('.block-search__excerpt').exists()).toBe(false)
  })
})
