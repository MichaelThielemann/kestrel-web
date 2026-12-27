import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import MediaViewer from './MediaViewer.vue'
import { collectLeaveItems } from '../utils/account-state'

function stubMatchMedia(matches: boolean) {
  const base: MediaQueryList = {
    matches,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  window.matchMedia = (media: string) => ({ ...base, media })
}

beforeEach(() => stubMatchMedia(false))

const { schema, api } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { setMediaFraming: { method: 'PUT', path: '/media/:id/framing' } },
  }
  const api = { answer: (_route: { method: string; path: string }): Promise<unknown> => Promise.resolve([]) }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { method: string; path: string }) => api.answer(route))

function photo(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'm1',
    filename: 'harbour.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: '/media/m1/harbour.jpg',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 1200,
    height: 800,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: {
      updatedAt: null,
      focus: null,
      crops: {},
      width: 1200,
      height: 800,
      ratios: [{ key: '1:1', sizes: ['avatar'], manual: false, fits: true, crop: null }],
    },
    ...over,
  }
}

const cropButton = () =>
  Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === en['mediaCrop.open'])

describe('MediaViewer crop entry', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
  })

  it('opens the crop editor over the viewer for an image the role may write', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })

    expect(cropButton()).toBeTruthy()
    cropButton()?.click()
    await nextTick()
    await vi.waitFor(() => expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(2))
    expect(document.body.textContent).toContain(en['mediaCrop.title'].replace('{name}', 'harbour.jpg'))
    wrapper.unmount()
  })

  it('names an unsaved crop before the page is left', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    cropButton()?.click()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-rect-select__surface')).not.toBeNull())
    document.body
      .querySelector('.ui-rect-select__surface')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()

    await expect(collectLeaveItems()).resolves.toContainEqual({
      kind: 'lost',
      what: en['mediaCrop.title'].replace('{name}', 'harbour.jpg'),
    })
    wrapper.unmount()
  })

  it('hands a saved framing on and keeps the viewer open', async () => {
    const saved = photo({ focus: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } })
    api.answer = (route) => Promise.resolve(route.method === 'PUT' ? saved : [])
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })

    cropButton()?.click()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-rect-select__surface')).not.toBeNull())
    document.body
      .querySelector('.ui-rect-select__surface')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    const cropDialog = document.body.querySelector('.media-crop')?.closest('[role="dialog"]')
    Array.from(cropDialog?.querySelectorAll('button') ?? [])
      .find((b) => b.textContent?.trim() === en['common.save'])
      ?.click()

    await vi.waitFor(() => expect(wrapper.emitted('framed')).toEqual([[saved]]))
    expect(wrapper.emitted('update:open')).toBeUndefined()
    wrapper.unmount()
  })

  it('loads the new picture, in itself and in the crop editor, when the file changed elsewhere', async () => {
    const replaced = photo({ updatedAt: 2, size: 2 })
    api.answer = (route) => Promise.resolve(route.method === 'GET' && route.path === '/media/m1' ? replaced : [])
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    const preview = () => document.body.querySelector('.media-viewer__preview img')?.getAttribute('src')
    expect(preview()).toBe('/media/m1/harbour.jpg?v=1')

    await wrapper.setProps({ file: replaced })
    expect(preview()).toBe('/media/m1/harbour.jpg?v=2')
    cropButton()?.click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-rect-select__image')?.getAttribute('src')).toBe(
        '/media/m1/harbour.jpg?v=2',
      ),
    )
    wrapper.unmount()
  })

  it('offers no crop for a file that is not an image', async () => {
    const pdf = photo({
      contentType: 'application/pdf',
      filename: 'a.pdf',
      framing: { updatedAt: null, focus: null, crops: {}, width: null, height: null, ratios: [] },
    })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: pdf, canSave: true, canDelete: false },
      attachTo: document.body,
    })

    expect(cropButton()).toBeUndefined()
    wrapper.unmount()
  })

  it('offers no crop to a role that may not write media and still previews only the image', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: false, canDelete: false },
      attachTo: document.body,
    })

    expect(cropButton()).toBeUndefined()
    const preview = document.body.querySelector('.media-viewer__preview')
    expect(preview?.querySelector('img')).not.toBeNull()
    expect(preview?.querySelector('.media-viewer__ext')).toBeNull()
    wrapper.unmount()
  })

  it('previews a file that is not an image by its extension, with the crop button absent', async () => {
    const pdf = photo({
      contentType: 'application/pdf',
      filename: 'a.pdf',
      path: '/media/m1/a.pdf',
      framing: { updatedAt: null, focus: null, crops: {}, width: null, height: null, ratios: [] },
    })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: pdf, canSave: true, canDelete: false },
      attachTo: document.body,
    })

    const preview = document.body.querySelector('.media-viewer__preview')
    expect(preview?.querySelector('img')).toBeNull()
    expect(preview?.querySelector('a.media-viewer__ext')?.textContent).toBe('PDF')
    wrapper.unmount()
  })

  it('offers the crop for a WebP stored on its side only once a whole-image variant is finished', async () => {
    const turned = photo({
      contentType: 'image/webp',
      filename: 'tower.webp',
      path: '/media/m1/tower.webp',
      width: 800,
      height: 400,
      variants: [
        {
          size: 'large',
          width: 400,
          height: 800,
          format: 'webp',
          bytes: 1,
          state: 'pending',
          path: '/media/m1/variants/large.webp',
          crop: null,
        },
      ],
      framing: { updatedAt: null, focus: null, crops: {}, width: 400, height: 800, ratios: [] },
    })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: turned, canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(cropButton()).toBeUndefined()

    await wrapper.setProps({
      file: {
        ...turned,
        variants: [
          {
            size: 'large',
            width: 400,
            height: 800,
            format: 'webp',
            bytes: 1,
            state: 'done',
            path: '/media/m1/variants/large.webp?v=2',
            crop: null,
          },
        ],
      },
    })
    await nextTick()
    expect(cropButton()).toBeTruthy()
    wrapper.unmount()
  })

  it('offers the crop for a WebP whose dimensions survive its orientation only once a whole-image variant is finished', async () => {
    const flipped = photo({
      contentType: 'image/webp',
      filename: 'pier.webp',
      path: '/media/m1/pier.webp',
      width: 800,
      height: 400,
      variants: [
        {
          size: 'large',
          width: 800,
          height: 400,
          format: 'webp',
          bytes: 1,
          state: 'pending',
          path: '/media/m1/variants/large.webp',
          crop: null,
        },
      ],
      framing: { updatedAt: null, focus: null, crops: {}, width: 800, height: 400, ratios: [] },
    })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: flipped, canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(cropButton()).toBeUndefined()

    await wrapper.setProps({
      file: {
        ...flipped,
        variants: [
          {
            size: 'large',
            width: 800,
            height: 400,
            format: 'webp',
            bytes: 1,
            state: 'done',
            path: '/media/m1/variants/large.webp?v=2',
            crop: null,
          },
        ],
      },
    })
    await nextTick()
    expect(cropButton()).toBeTruthy()
    wrapper.unmount()
  })

  it.each([
    { contentType: 'image/jpeg', filename: 'harbour.jpg' },
    { contentType: 'image/webp', filename: 'harbour.webp' },
  ])(
    'previews a $contentType image cut to the visitor fields and a role field, with only the framing dimensions, and offers no crop',
    async ({ contentType, filename }) => {
      const {
        framing: _f,
        variantCounts: _v,
        available: _a,
        createdAt: _c,
        updatedAt: _u,
        ...rest
      } = photo({ contentType, filename, path: `/media/m1/${filename}` })
      const kept = {
        ...rest,
        framing: { width: 1200, height: 800 },
        variants: [
          {
            size: 'large',
            width: 1200,
            height: 800,
            format: 'webp',
            path: '/media/m1/variants/large.webp',
            crop: null,
          },
        ],
      }
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const wrapper = await mountSuspended(MediaViewer, {
          // @ts-expect-error a role's media field grant answers the item without the members it cuts
          props: { open: true, file: kept, canSave: true, canDelete: false },
          attachTo: document.body,
        })

        expect(document.body.querySelector('.media-viewer__preview img')).not.toBeNull()
        expect(cropButton()).toBeUndefined()
        expect(errors).not.toHaveBeenCalled()
        expect(warnings).not.toHaveBeenCalled()
        wrapper.unmount()
      } finally {
        errors.mockRestore()
        warnings.mockRestore()
      }
    },
  )

  it('offers no crop without the framing capability', async () => {
    delete schema.capabilities.setMediaFraming
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })

    expect(cropButton()).toBeUndefined()
    wrapper.unmount()
  })
})
