import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import RecordNotFound from './RecordNotFound.vue'

describe('RecordNotFound', () => {
  it('names a missing entry and links back to its list', async () => {
    const wrapper = await mountSuspended(RecordNotFound, { props: { backPath: '/admin/pages', backLabel: 'Pages' } })
    expect(wrapper.get('h1').text()).toBe(en['editor.notFound'])
    const back = wrapper.get('a')
    expect(back.attributes('href')).toBe('/admin/pages')
    expect(back.text()).toBe(en['editor.notFoundBack'].replace('{list}', 'Pages'))
  })

  it('names a missing area and links back to the dashboard', async () => {
    const wrapper = await mountSuspended(RecordNotFound, { props: { backPath: '/admin', unknownCollection: true } })
    expect(wrapper.get('h1').text()).toBe(en['editor.notFoundCollectionTitle'])
    expect(wrapper.get('a').text()).toBe(en['editor.notFoundBackDashboard'])
  })

  it('says the list is not available to the account, under the list name, and links back to it', async () => {
    const wrapper = await mountSuspended(RecordNotFound, {
      props: { backPath: '/admin/pages', backLabel: 'Pages', unavailable: true },
    })
    expect(wrapper.get('h1').text()).toBe('Pages')
    expect(wrapper.text()).toContain(en['capability.unavailable'])
    expect(wrapper.get('a').attributes('href')).toBe('/admin/pages')
  })
})
