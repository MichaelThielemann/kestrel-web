import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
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

const readable: AdminSchema = {
  ...schema,
  collections: [
    { ...collection('news', 'multi'), capabilities: { readAny: { method: 'GET', path: '/admin/news/:id' } } },
    collection('settings', 'single'),
  ],
}

describe('ReferrerList', () => {
  beforeEach(() => {
    for (const id of ['n1', 'n2', 'n3', 'n4'])
      registerEndpoint(`/api/admin/news/${id}`, { method: 'GET', handler: () => ({ id }) })
  })
  afterEach(() => useSchema().clear())

  it('links a source to its document and a singleton to its editor', async () => {
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => readable })
    await useSchema().load()

    const wrapper = await mountSuspended(ReferrerList, {
      props: {
        refs: [
          { type: 'news', fields: ['body'], id: 'n1' },
          { type: 'settings', fields: ['home'], id: 'singleton' },
        ],
      },
    })
    const hrefs = wrapper
      .findAll('a')
      .map((a) => a.attributes('href'))
      .sort()

    expect(hrefs).toEqual(['/admin/news/n1', '/admin/settings'])
    wrapper.unmount()
  })

  it.each([
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
  ])('names an entry the server answers with %i without a link', async (status, code) => {
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => readable })
    registerEndpoint('/api/admin/news/held', {
      method: 'GET',
      handler: (event) => {
        setResponseStatus(event, status)
        return { error: 'no', code, retryable: false }
      },
    })
    await useSchema().load()
    const wrapper = await mountSuspended(ReferrerList, { props: { refs: [{ type: 'news', fields: [], id: 'held' }] } })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(wrapper.find('a').exists()).toBe(false))
    expect(wrapper.get('.ui-reference-list__chip').text()).toBe('News')
  })

  it('keeps the entries it names in place while it reads the names of the rest', async () => {
    const titled = readable.collections.map((entry) => ({
      ...entry,
      fields: { title: { type: 'text', required: true, unique: false } },
    }))
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => ({ ...readable, collections: titled }) })
    await useSchema().load()
    const ids = Array.from({ length: 24 }, (_, i) => `m${String(i + 1).padStart(2, '0')}`)
    const endpoints = ids.map((id, i) =>
      registerEndpoint(`/api/admin/news/${id}`, {
        method: 'GET',
        handler: () => (i < 20 ? { id, title: `Entry ${id}` } : new Promise(() => {})),
      }),
    )
    const wrapper = await mountSuspended(ReferrerList, {
      props: { limit: 5, refs: ids.map((id) => ({ type: 'news', fields: [], id })) },
    })
    onTestFinished(() => {
      wrapper.unmount()
      for (const unregister of endpoints) unregister()
    })
    const first = () =>
      wrapper
        .findAll('a')
        .slice(0, 5)
        .map((link) => link.text())
    await vi.waitFor(() => expect(first().every((text) => text.includes('Entry'))).toBe(true))
    const before = first()

    const details = wrapper.get('details')
    boundaryCast<HTMLDetailsElement>(details.element, 'host').open = true
    await details.trigger('toggle')
    await vi.waitFor(() => expect(wrapper.findAll('a')).toHaveLength(24))
    expect(first()).toEqual(before)
  })

  it('names an entry of a collection the account may not read without a link', async () => {
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema })
    await useSchema().load()
    const wrapper = await mountSuspended(ReferrerList, {
      props: {
        refs: [
          { type: 'news', fields: [], id: 'n1' },
          { type: 'legacy', fields: [], id: 'x1' },
        ],
      },
    })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.findAll('.ui-reference-list__chip').map((chip) => [chip.element.tagName, chip.text()])).toEqual([
      ['SPAN', 'Legacy'],
      ['SPAN', 'News'],
    ])
  })

  it('names the settings by every field that holds the reference, the mount and the navigation alike', async () => {
    const withNavigation: AdminSchema = {
      ...schema,
      collections: [
        {
          ...collection('settings', 'single'),
          fields: { navigation: { type: 'json', required: false, unique: false, label: 'Navigation' } },
        },
      ],
    }
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => withNavigation })
    await useSchema().load()
    const wrapper = await mountSuspended(ReferrerList, {
      props: { refs: [{ type: 'settings', fields: ['mounts.blog', 'navigation'], id: 'singleton' }] },
    })
    expect(wrapper.text()).toContain(`${en['field.mounts.label']}, Navigation`)
    wrapper.unmount()
  })

  describe('locales', () => {
    const localized: AdminSchema = {
      ...readable,
      locales: { all: ['en', 'de', 'fr'], primary: 'en', prefixPrimary: false },
    }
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
      const found = wrapper.findAll('a').map((a) => ({
        href: a.attributes('href'),
        detail: a.find('.ui-reference-list__detail').exists()
          ? a.get('.ui-reference-list__detail').text().replace(`${en['refs.locales']} `, '')
          : null,
      }))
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
