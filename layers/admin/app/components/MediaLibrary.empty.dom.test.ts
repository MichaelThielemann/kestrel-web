import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMediaFolders: { method: 'GET', path: '/media/folders' },
    listMedia: { method: 'GET', path: '/media' },
    uploadMedia: { method: 'POST', path: '/media' },
    createMediaFolder: { method: 'POST', path: '/media/folders' },
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const unregisterAll: (() => void)[] = []

beforeEach(async () => {
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [] }))
  unregisterAll.push(registerEndpoint('/api/media', { method: 'GET', handler: () => ({ items: [], total: 0 }) }))
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

describe('MediaLibrary with nothing in it', () => {
  it('shows the illustrated empty page with the upload and folder actions once the library is known to be empty', async () => {
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-empty"]').exists()).toBe(true))

    const empty = wrapper.get('[data-test="media-empty"]')
    expect(empty.text()).toContain(en['media.empty.title'])
    expect(empty.find('.ui-empty__art').attributes('aria-hidden')).toBe('true')
    expect(empty.get('[data-test="media-empty-upload"]').text()).toBe(en['mediaToolbar.upload'])
    expect(empty.get('[data-test="media-empty-new-folder"]').text()).toBe(en['mediaToolbar.newFolder'])
    expect(wrapper.find('.media-library__empty').exists()).toBe(false)
  })

  it('keeps the primary upload in the title bar, as the lists do, and drops the count line', async () => {
    const wrapper = await mountSuspended(MediaLibrary, { props: { title: 'Media' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-empty"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-upload"]').classes()).toContain('ui-button--primary')
    expect(wrapper.get('[data-test="media-empty-upload"]').classes()).toContain('ui-button--secondary')
    expect(wrapper.get('[data-test="media-count"]').text()).toBe('')
  })

  it('says with an icon that a folder is empty and, like the lists of entries, that a search has no match', async () => {
    const wrapper = await mountSuspended(MediaLibrary, { props: { pick: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.media-library__empty').exists()).toBe(true))
    expect(wrapper.find('[data-test="media-empty"]').exists()).toBe(false)
    expect(wrapper.get('.media-library__empty').text()).toBe(en['media.folderEmpty'])
    expect(wrapper.find('.media-library__empty .ui-empty__icon').exists()).toBe(true)

    await wrapper.get('input[type="search"]').setValue(' nothing ')
    await vi.waitFor(() =>
      expect(wrapper.get('.media-library__empty .ui-empty__desc').text()).toBe(
        en['media.searchEmpty'].replace('{query}', 'nothing'),
      ),
    )
    expect(wrapper.get('.media-library__empty .ui-empty__title').text()).toBe(en['media.noMatch.title'])
    expect(wrapper.find('.media-library__empty .ui-empty__icon').exists()).toBe(true)
  })

  it('names the chosen type when a folder holds no file of it, with and without a search, and resets the filter', async () => {
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-empty"]').exists()).toBe(true))
    const type = (label: string) =>
      wrapper.findAll('.media-toolbar__filter .ui-btngroup__item').find((item) => item.text() === label)

    await type(en['mediaToolbar.filterVideos'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.get('.media-library__empty').text()).toContain(en['media.typeEmpty.video']))
    expect(wrapper.get('.media-library__empty').classes()).toContain('ui-empty')

    await wrapper.get('input[type="search"]').setValue('nothing')
    await vi.waitFor(() =>
      expect(wrapper.get('.media-library__empty').text()).toContain(
        en['media.typeSearchEmpty.video'].replace('{query}', 'nothing'),
      ),
    )
    expect(wrapper.get('.media-library__empty .ui-empty__title').text()).toBe(en['media.noMatch.title'])

    await wrapper.get('[data-test="media-filter-reset"]').trigger('click')

    await vi.waitFor(() =>
      expect(wrapper.get('.media-library__empty .ui-empty__desc').text()).toBe(
        en['media.searchEmpty'].replace('{query}', 'nothing'),
      ),
    )
    expect(type(en['mediaToolbar.filterAll'])?.attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[data-test="media-filter-reset"]').exists()).toBe(false)
  })

  it('puts the message of an empty type filter above the folders', async () => {
    unregisterAll.push(
      registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [{ folder: 'brand', count: 0 }] }),
    )
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(true))
    const video = wrapper
      .findAll('.media-toolbar__filter .ui-btngroup__item')
      .find((item) => item.text() === en['mediaToolbar.filterVideos'])

    await video?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.ui-empty.media-library__empty').exists()).toBe(true))

    const html = wrapper.get('.media-library__items').html()
    expect(html.indexOf('media-library__empty')).toBeLessThan(html.indexOf('data-test="folder-brand"'))
  })

  it('shows the loading line of the UI kit while the listing is on its way', async () => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async () => {
          await gate
          return { items: [], total: 0 }
        },
      }),
    )
    const wrapper = await mountSuspended(MediaLibrary, { props: { pick: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(wrapper.find('.media-library__items .ui-loading-text').exists()).toBe(true))
    expect(wrapper.get('.media-library__items .ui-loading-text').text()).toBe(en['media.loading'])
    release()
  })
})
