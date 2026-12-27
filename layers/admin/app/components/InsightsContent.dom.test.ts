import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { en } from '#kestrel-admin/i18n/en'
import InsightsContent from './InsightsContent.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    brokenReferences: { method: 'GET', path: '/admin/references/broken' },
    brokenLinks: { method: 'GET', path: '/admin/links/broken' },
  },
}
const broken = (id: string) => ({
  fromType: 'pages',
  fromId: id,
  field: 'body',
  locale: null,
  toTarget: 'pages',
  toId: 'x',
  via: 'field',
  broken: true,
  checkedAt: 1,
})

describe('InsightsContent', () => {
  let answer: () => unknown = () => []
  const unregisterAll: (() => void)[] = []

  beforeEach(async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }),
      registerEndpoint('/api/admin/references/broken', { method: 'GET', handler: () => answer() }),
      registerEndpoint('/api/admin/links/broken', {
        method: 'GET',
        handler: () => [
          { url: 'https://example.org', ok: false },
          { url: 'https://example.com', ok: true },
        ],
      }),
    )
    await useSchema().load()
  })
  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('counts the broken places and leads to the report that lists them, and names nobody', async () => {
    answer = () => [broken('p1'), broken('p2')]
    const wrapper = await mountSuspended(InsightsContent)
    await vi.waitFor(() => expect(wrapper.get('.ui-stat__value').text()).toBe('3'))
    expect(wrapper.get('.ui-stat__label').text()).toBe(en['refs.title'])
    expect(wrapper.get('a').attributes('href')).toBe('/admin/system?tab=references')
    expect(wrapper.text()).not.toContain('p1')
    wrapper.unmount()
  })

  it('claims no number when the report could not be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    answer = () => {
      throw new Error('down')
    }
    const wrapper = await mountSuspended(InsightsContent)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['refs.loadError']))
    expect(wrapper.get('.ui-stat__value').text()).not.toMatch(/\d/)
    wrapper.unmount()
  })
})
