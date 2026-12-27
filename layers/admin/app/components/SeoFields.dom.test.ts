import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { computed } from 'vue'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import SectionLabel from './SectionLabel.vue'
import SeoFields from './SeoFields.vue'

const value = { title: 'About us', description: 'We build sites.' }

const schema: { search?: boolean; locales: { all: string[]; primary: string; prefixPrimary: boolean } } = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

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
    const wrapper = await mountSuspended(SeoFields, {
      props: { value, locale: 'en', ...(localized === undefined ? {} : { localized }) },
    })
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
  it('shows no address for an entry that has none', async () => {
    const wrapper = await mountSuspended(SeoFields, { props: { value, locale: 'en', unaddressed: true } })
    expect(wrapper.find('.seo-preview__url').exists()).toBe(false)
    wrapper.unmount()
  })
  it('shows a title written as rich text without its tags, in the preview and as the placeholder', async () => {
    const wrapper = await mountSuspended(SeoFields, {
      props: { value: { title: '', description: '' }, pageTitle: '<h1>Our story</h1><p>so far</p>', locale: 'en' },
    })
    expect(wrapper.get('.seo-preview__title').text()).toBe('Our story so far')
    expect(wrapper.get('input').attributes('placeholder')).toBe('Our story so far')
    wrapper.unmount()
  })
})

describe('SeoFields noindex while the site has a search', () => {
  it.each([
    [true, 'seo.noindexLabelSearch', 'seo.sectionHintSearch'],
    [false, 'seo.noindexLabel', 'seo.sectionHint'],
  ] as const)('says what noindex takes the page out of, with search %s', async (search, label, hint) => {
    schema.search = search
    const wrapper = await mountSuspended(SeoFields, { props: { value, locale: 'en' } })
    expect(wrapper.text()).toContain(en[label])
    expect(wrapper.findComponent(SectionLabel).props('hint')).toBe(en[hint])
    wrapper.unmount()
  })
})
