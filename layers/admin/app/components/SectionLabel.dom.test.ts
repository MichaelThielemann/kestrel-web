import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import SectionLabel from './SectionLabel.vue'

describe('SectionLabel', () => {
  it('puts the description behind a click-opened help button named after the section', async () => {
    const wrapper = await mountSuspended(SectionLabel, {
      props: { label: 'SEO', hint: 'Search engines read these fields.' },
    })
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe(en['field.helpFor'].replace('{name}', 'SEO'))
    expect(wrapper.text()).not.toContain('Search engines')
    wrapper.unmount()
  })

  it('shows no button for a section without a description', async () => {
    const wrapper = await mountSuspended(SectionLabel, { props: { label: 'SEO' } })
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.unmount()
  })
})
