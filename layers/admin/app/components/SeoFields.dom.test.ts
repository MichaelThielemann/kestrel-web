import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import SeoFields from './SeoFields.vue'

const value = { title: 'About us', description: 'We build sites.' }

describe('SeoFields language of the edited content', () => {
  it('puts the edited locale on the meta title and description of a localized seo field', async () => {
    const wrapper = await mountSuspended(SeoFields, { props: { value, locale: 'en', localized: true } })
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    expect(wrapper.get('textarea').attributes('lang')).toBe('en')
    expect(wrapper.get('.seo-preview').attributes('lang')).toBeUndefined()
    expect(wrapper.findAll('[lang]')).toHaveLength(2)
    wrapper.unmount()
  })

  it.each([false, undefined])('leaves both inputs alone when the seo field is not localized: %s', async (localized) => {
    const wrapper = await mountSuspended(SeoFields, { props: { value, locale: 'en', ...(localized === undefined ? {} : { localized }) } })
    expect(wrapper.find('[lang]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('names a preview without any title with the same untitled word as the list and the tree', async () => {
    const wrapper = await mountSuspended(SeoFields, { props: { value: { title: '', description: '' }, locale: 'en' } })
    expect(wrapper.get('.seo-preview').text()).toContain(en['common.untitled'])
    expect(wrapper.get('.seo-preview').text()).not.toContain('(')
    expect(wrapper.find('.seo-preview__title--untitled').exists()).toBe(true)
    wrapper.unmount()
  })
})
