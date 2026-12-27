import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import PageFields from './PageFields.vue'

const fields: Record<string, FieldDef> = {}

function mountPage(localized: boolean) {
  return mountSuspended(PageFields, {
    props: {
      fields,
      seoLocalized: localized,
      values: { title: 'About us', seo: { title: 'About', description: 'Sites' } },
      errors: {},
      locale: 'en',
      seo: true,
    },
  })
}

describe('PageFields language of the edited content', () => {
  it('puts the edited locale on the meta title and description when the seo field is localized', async () => {
    const wrapper = await mountPage(true)
    expect(wrapper.get('.seo-fields__title input').attributes('lang')).toBe('en')
    expect(wrapper.get('.seo-fields__desc textarea').attributes('lang')).toBe('en')
    wrapper.unmount()
  })

  it('leaves them alone when the seo field is not localized', async () => {
    const wrapper = await mountPage(false)
    expect(wrapper.find('.seo-fields [lang]').exists()).toBe(false)
    wrapper.unmount()
  })
})
