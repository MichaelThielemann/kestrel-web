import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import ReferrerList from './ReferrerList.vue'

const collection = (name: string, mode: 'multi' | 'single'): AdminSchema['collections'][number] => ({
  name,
  mode,
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: mode === 'single' ? 'system' : 'rail',
  fields: {},
  capabilities: {},
})

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [collection('news', 'multi'), collection('settings', 'single')],
  features: [],
  capabilities: {},
}

describe('ReferrerList', () => {
  afterEach(() => useSchema().clear())

  it('links a source to its document, a singleton to its editor and an unknown type to the default path', async () => {
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema })
    await useSchema().load()

    const wrapper = await mountSuspended(ReferrerList, {
      props: {
        refs: [
          { type: 'news', fields: ['body'], id: 'n1' },
          { type: 'settings', fields: ['home'], id: 'singleton' },
          { type: 'legacy', fields: ['body'], id: 'x1' },
        ],
      },
    })
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href')).sort()

    expect(hrefs).toEqual(['/admin/legacy/x1', '/admin/news/n1', '/admin/settings'])
    wrapper.unmount()
  })

  it('names the settings by every field that holds the reference, the mount and the navigation alike', async () => {
    const withNavigation: AdminSchema = { ...schema, collections: [{ ...collection('settings', 'single'), fields: { navigation: { type: 'json', required: false, unique: false, label: 'Navigation' } } }] }
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => withNavigation })
    await useSchema().load()
    const wrapper = await mountSuspended(ReferrerList, { props: { refs: [{ type: 'settings', fields: ['mounts.blog', 'navigation'], id: 'singleton' }] } })
    expect(wrapper.text()).toContain(`${en['field.mounts.label']}, Navigation`)
    wrapper.unmount()
  })

  describe('locales', () => {
    const localized: AdminSchema = { ...schema, locales: { all: ['en', 'de', 'fr'], primary: 'en', prefixPrimary: false } }
    const refs = [
      { type: 'news', fields: ['body'], id: 'n1', locales: ['de'] },
      { type: 'news', fields: ['teaser'], id: 'n1', locales: ['en'] },
      { type: 'news', fields: ['body'], id: 'n2', locales: ['de', 'fr'] },
      { type: 'news', fields: ['cover'], id: 'n3', locales: [] },
      { type: 'settings', fields: ['home'], id: 'singleton', locales: ['fr'] },
      { type: 'news', fields: ['body'], id: 'n4', locales: ['it'] },
    ]

    async function chips(route?: string) {
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => localized })
      await useSchema().load()
      const wrapper = await mountSuspended(ReferrerList, { props: { refs }, ...(route ? { route } : {}) })
      const found = wrapper.findAll('a').map((a) => ({ href: a.attributes('href'), detail: a.find('.ui-reference-list__detail').exists() ? a.get('.ui-reference-list__detail').text().replace(`${en['refs.locales']} `, '') : null }))
      wrapper.unmount()
      return found.sort((a, b) => (a.href ?? '').localeCompare(b.href ?? ''))
    }

    it('shows the merged locales of each document after its title and opens the primary locale where it is listed', async () => {
      expect(await chips()).toEqual([
        { href: '/admin/news/n1?locale=en', detail: 'DE, EN' },
        { href: '/admin/news/n2?locale=de', detail: 'DE, FR' },
        { href: '/admin/news/n3', detail: null },
        { href: '/admin/news/n4', detail: 'IT' },
        { href: '/admin/settings?locale=fr', detail: 'FR' },
      ])
    })

    it('names the languages for screen readers with a hidden prefix', async () => {
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => localized })
      await useSchema().load()
      const wrapper = await mountSuspended(ReferrerList, { props: { refs: refs.slice(0, 1) } })
      expect(wrapper.get('a').text()).toContain(`${en['refs.locales']} DE`)
      expect(wrapper.get('.ui-reference-list__sr').text()).toBe(en['refs.locales'])
      wrapper.unmount()
    })

    it('opens the content locale of the current page when the document uses the target there', async () => {
      expect((await chips('/?locale=fr')).map((c) => c.href)).toEqual([
        '/admin/news/n1?locale=de',
        '/admin/news/n2?locale=fr',
        '/admin/news/n3',
        '/admin/news/n4',
        '/admin/settings?locale=fr',
      ])
    })
  })
})
