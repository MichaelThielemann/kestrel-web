import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import MessageLines from './MessageLines.vue'
import PlaceList from './PlaceList.vue'

const text = {
  message: 'Required fields are empty: Title, Rules › Row 2 › To.',
  places: [
    { label: 'Title', pointer: '/title' },
    { label: 'Rules › Row 2 › To', pointer: '/rules/1/to' },
  ],
}

describe('message lines with places', () => {
  it('leads to each place from its name in the sentence', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text, linkPlaces: true } })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe(text.message)
    const buttons = wrapper.findAll('a.ui-message-lines__place')
    expect(buttons.map((button) => button.text())).toEqual(['Title', 'Rules › Row 2 › To'])

    await buttons[1]!.trigger('click')
    expect(wrapper.emitted('place')).toEqual([['/rules/1/to']])
  })

  it('names the places as text where there is nothing to lead to', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text } })

    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.text()).toBe(text.message)
  })
})

describe('a place that lies in another language', () => {
  const other = { message: 'Required field is empty: Title (EN).', places: [{ label: 'Title (EN)', locale: 'en' }] }

  it('is a link that opens that language in a new tab and says so', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: other, linkPlaces: true, localeHref: (locale: string) => `/admin/pages/p1?locale=${locale}` },
    })
    const link = wrapper.get('a.ui-place-link')
    expect(link.attributes()).toMatchObject({ href: '/admin/pages/p1?locale=en', target: '_blank', rel: 'noopener' })
    expect(link.text()).toContain('Title (EN)')
    expect(link.text()).toContain(en['a11y.opensNewTab'])
  })

  it('is plain text where no address is known', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: other, linkPlaces: true } })
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.text()).toContain('Title (EN)')
  })
})

describe('message lines that each begin with a place', () => {
  const listed = {
    message: '3 rows have invalid fields:',
    lines: [
      'Rules › Row 2: Not allowed.',
      'Rules › Row 20: Not allowed.',
      'Rules › Row 3 (hidden): No value.',
      'and 2 more',
    ],
    places: [
      { label: 'Rules › Row 2', pointer: '/rules/1' },
      { label: 'Rules › Row 20', pointer: '/rules/19' },
    ],
  }

  it('is a list whose entries lead to their places', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: listed, linkPlaces: true } })

    expect(wrapper.findAll('ul > li').map((line) => line.text())).toEqual(listed.lines)
    const links = wrapper.findAll('li a.ui-place-link')
    expect(links.map((link) => link.text())).toEqual(['Rules › Row 2', 'Rules › Row 20'])
    for (const link of links) await link.trigger('click')
    expect(wrapper.emitted('place')).toEqual([['/rules/1'], ['/rules/19']])
  })

  it('is plain text where there is nothing to lead to', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: listed } })

    expect(wrapper.find('a, ul').exists()).toBe(false)
    expect(wrapper.findAll('.ui-message-lines__line').map((line) => line.text())).toEqual(listed.lines)
  })

  it('leads to a place of another language on its own page', async () => {
    const text = {
      message: 'Required fields are empty:',
      lines: ['Title', 'Title (EN)'],
      places: [
        { label: 'Title', pointer: '/title' },
        { label: 'Title (EN)', locale: 'en' },
      ],
    }
    const wrapper = await mountSuspended(MessageLines, {
      props: { text, linkPlaces: true, localeHref: (locale: string) => `/admin/pages/p1?locale=${locale}` },
    })

    expect(wrapper.get('.ui-message-lines__message').find('a').exists()).toBe(false)
    expect(wrapper.findAll('li a.ui-place-link').map((link) => link.attributes('href'))).toEqual([
      '#',
      '/admin/pages/p1?locale=en',
    ])
  })
})

describe('a list of places', () => {
  const names = (places: { name?: string; leads?: boolean; text?: string }[]) =>
    mountSuspended(PlaceList, { props: { places } })

  it('stands side by side where it only names places, and one below the other where a line says what is wrong', async () => {
    const side = await names([{ name: 'Title', leads: true }, { name: 'Slug' }, { text: 'and 2 more' }])
    const below = await names([{ name: 'Title', leads: true, text: ': Too long.' }, { name: 'Slug' }])

    expect(side.classes()).toContain('ui-place-list--names')
    expect(below.classes()).not.toContain('ui-place-list--names')
  })
})
