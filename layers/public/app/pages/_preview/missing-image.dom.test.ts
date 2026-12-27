import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { ref } from 'vue'
import PreviewPage from './[key].vue'
import SitePage from '../[...slug].vue'
import Image from '../../components/Image.vue'
import { MISSING_IMAGE_PLACEHOLDER } from '../../utils/missing-image'
import { previewStorageKey } from '#kestrel-core/app/utils/preview-channel'

const body = [{ id: 'a', type: 'image', props: { image: 'gone', alt: '', caption: 'A caption' } }]

describe('an image the media library no longer has', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    sessionStorage.clear()
    clearNuxtData()
  })

  function serve(): void {
    unregisterAll.push(
      registerEndpoint('/api/media/gone', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 404
          return { error: 'not found', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) }),
    )
  }

  async function preview(extra: { readOnly?: boolean }) {
    serve()
    const document = { id: 'b1', slug: 'hallo', title: 'Hallo', body, seo: null, layout: null }
    sessionStorage.setItem(previewStorageKey('b1'), JSON.stringify({ document, locale: 'en', ...extra }))
    const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1' })
    await vi.waitFor(() => expect(wrapper.find('figcaption').exists()).toBe(true))
    return wrapper
  }

  it('leaves a placeholder that says so in the preview of a stored version, keeping the declared size of the image', async () => {
    const wrapper = await preview({ readOnly: true })
    await vi.waitFor(() => expect(wrapper.find('.kestrel-missing-image').exists()).toBe(true))
    expect(wrapper.find('.kestrel-missing-image').text()).toBe('This image is no longer available.')
    expect(wrapper.find('figcaption').text()).toBe('A caption')
  })

  it('takes the declared box of a size that crops to one', async () => {
    serve()
    const wrapper = await mountSuspended(Image, {
      props: { media: 'gone', size: 'teaser' },
      global: { provide: { [MISSING_IMAGE_PLACEHOLDER as symbol]: ref(true) } },
    })
    await vi.waitFor(() => expect(wrapper.find('.kestrel-missing-image').exists()).toBe(true))
    expect(wrapper.find('.kestrel-missing-image').attributes('style')).toContain('480 / 320')
  })

  it('keeps the ratio of the declared size when the caller sets a width as an attribute', async () => {
    serve()
    const warn = vi.spyOn(console, 'warn')
    onTestFinished(() => warn.mockRestore())
    const wrapper = await mountSuspended(Image, {
      props: { media: 'gone', size: 'teaser' },
      attrs: { width: '100' },
      global: { provide: { [MISSING_IMAGE_PLACEHOLDER as symbol]: ref(true) } },
    })
    await vi.waitFor(() => expect(wrapper.find('.kestrel-missing-image').exists()).toBe(true))
    const style = wrapper.find('.kestrel-missing-image').attributes('style') ?? ''
    expect(style).toContain('--kestrel-missing-width: 100px')
    expect(style).toContain('100 / 66.66')
    expect(wrapper.find('.kestrel-missing-image').attributes('width')).toBeUndefined()
    expect(warn.mock.calls.flat().join(' ')).not.toContain('Invalid prop')
  })

  it('takes the box of the art directed size its media query selects', async () => {
    serve()
    const wrapper = await mountSuspended(Image, {
      props: { media: 'gone', size: 'avatar', art: [{ media: '(min-width: 48rem)', size: 'teaser' }] },
      global: { provide: { [MISSING_IMAGE_PLACEHOLDER as symbol]: ref(true) } },
    })
    await vi.waitFor(() => expect(wrapper.find('.kestrel-missing-image').exists()).toBe(true))
    const key = wrapper.find('.kestrel-missing-image').attributes('data-kestrel-art') ?? ''
    expect(key).not.toBe('')
    await vi.waitFor(() => {
      const css = [...document.head.querySelectorAll('style')].map((style) => style.textContent ?? '').join('')
      expect(css).toContain(
        `@media (min-width: 48rem){.kestrel-missing-image:where([data-kestrel-art="${key}"]){aspect-ratio:480 / 320}}`,
      )
      expect(css).not.toContain(`[data-kestrel-art="${key}"]){display:block`)
    })
  })

  it('leaves no placeholder in the preview of the editor canvas and tab', async () => {
    const wrapper = await preview({})
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(wrapper.find('.kestrel-missing-image').exists()).toBe(false)
  })

  it('leaves no placeholder on the published page', async () => {
    serve()
    unregisterAll.push(
      registerEndpoint('/api/site/about', {
        method: 'GET',
        handler: () => ({
          id: 'p1',
          slug: 'about',
          title: 'About',
          status: 'published',
          body,
          _locale: 'de',
          _translations: { de: true },
        }),
      }),
    )
    const wrapper = await mountSuspended(SitePage, { route: '/about' })
    await vi.waitFor(() => expect(wrapper.find('figcaption').exists()).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(wrapper.find('.kestrel-missing-image').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('no longer available')
    expect(wrapper.html()).not.toContain('nicht mehr vorhanden')
  })
})
