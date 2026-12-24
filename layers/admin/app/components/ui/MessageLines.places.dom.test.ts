import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import MessageLines from './MessageLines.vue'

const text = { message: 'Required fields are empty: Title, Rules › Row 2 › To.', places: [{ label: 'Title', pointer: '/title' }, { label: 'Rules › Row 2 › To', pointer: '/rules/1/to' }] }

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
    const wrapper = await mountSuspended(MessageLines, { props: { text: other, linkPlaces: true, localeHref: (locale: string) => `/admin/pages/p1?locale=${locale}` } })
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
