import { computed } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import SeoFields from './SeoFields.vue'

const { schema, apiHandler } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [
      {
        name: 'settings',
        mode: 'single',
        translatable: true,
        routed: false,
        published: false,
        hasSlug: false,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: false },
        editor: 'fields',
        nav: false,
        placement: 'rail',
        fields: {},
        capabilities: { get: { method: 'GET', path: '/settings' } },
      },
    ],
    features: [],
    capabilities: {},
  }
  const apiHandler = { fn: (): Promise<unknown> => Promise.resolve({}) }
  return { schema, apiHandler }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => () => apiHandler.fn())

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

async function mountFields(value: { title?: string; description?: string } = {}) {
  return mountSuspended(SeoFields, { props: { value, locale: 'de', pageTitle: 'About' } })
}

describe('SeoFields preview of the site description', () => {
  it('keeps the description line empty and reserves its height while the site description loads', async () => {
    apiHandler.fn = () => new Promise(() => {})
    const wrapper = await mountFields()
    const desc = wrapper.get('.seo-preview__desc')
    expect(desc.text()).toBe('')
    expect(desc.classes()).toContain('seo-preview__desc--pending')
    expect(wrapper.get('.seo-preview').attributes('aria-busy')).toBe('true')
    wrapper.unmount()
  })

  it('shows the site description once it has loaded', async () => {
    apiHandler.fn = () => Promise.resolve({ description: 'About the site' })
    const wrapper = await mountFields()
    await settle()
    expect(wrapper.get('.seo-preview__desc').text()).toBe('About the site')
    expect(wrapper.get('.seo-preview__desc').classes()).not.toContain('seo-preview__desc--pending')
    wrapper.unmount()
  })

  it('claims no meta description only after the site description loaded empty', async () => {
    apiHandler.fn = () => Promise.resolve({ description: null })
    const wrapper = await mountFields()
    await settle()
    expect(wrapper.get('.seo-preview__desc').text()).toContain('No meta description')
    expect(wrapper.find('.seo-preview__note').exists()).toBe(false)
    wrapper.unmount()
  })

  it('explains nothing in the empty description field when there is no site description', async () => {
    apiHandler.fn = () => Promise.resolve({ description: null })
    const wrapper = await mountFields()
    await settle()
    expect(wrapper.get('textarea').attributes('placeholder')).toBeUndefined()
    expect(wrapper.get('.seo-preview__desc').classes()).toContain('seo-preview__desc--none')
    wrapper.unmount()
  })

  it('shows the site description as the placeholder of the empty description field', async () => {
    apiHandler.fn = () => Promise.resolve({ description: 'About the site' })
    const wrapper = await mountFields()
    await settle()
    expect(wrapper.get('textarea').attributes('placeholder')).toBe('About the site')
    wrapper.unmount()
  })

  it('shows a neutral note instead of the no-description text after a failed load', async () => {
    apiHandler.fn = () => Promise.reject(new Error('offline'))
    const wrapper = await mountFields()
    await settle()
    const note = wrapper.get('.seo-preview__note')
    expect(note.text()).toBe('The website description could not be loaded; the preview is incomplete.')
    expect(note.attributes('role')).toBe('status')
    expect(wrapper.text()).not.toContain('No meta description')
    wrapper.unmount()
  })

  it('shows the own description of the page whatever the site description does', async () => {
    apiHandler.fn = () => Promise.reject(new Error('offline'))
    const wrapper = await mountFields({ description: 'Own text' })
    await settle()
    expect(wrapper.get('.seo-preview__desc').text()).toBe('Own text')
    expect(wrapper.find('.seo-preview__note').exists()).toBe(false)
    wrapper.unmount()
  })
})
