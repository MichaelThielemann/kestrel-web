import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, provide, ref } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { notifyMediaChanged, notifyMediaFramed, notifyMediaRemoved } from '../../composables/useMediaChanges'
import { blockImageSizesKey } from '../../utils/media-crop'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import { boundaryCast } from '#kestrel/cast'
import FieldMedia from './Media.vue'
import { viewOnlyKey } from '../../composables/useViewOnly'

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

const { schema, apiHandler } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {
      listMedia: { method: 'GET', path: '/media' },
      listMediaFolders: { method: 'GET', path: '/media/folders' },
      uploadMedia: { method: 'POST', path: '/media' },
    },
  }
  const apiHandler = {
    fn: (_path: string, _options?: unknown): Promise<unknown> => Promise.resolve({ items: [], total: 0 }),
  }
  return { schema, apiHandler }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (path: string, options?: unknown) => apiHandler.fn(path, options))

function mediaItem(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'f1',
    filename: 'a.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: '/media/f1/a.jpg',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 1, error: 0, failed: 0 },
    focus: null,
    framing: { updatedAt: null, focus: null, crops: {}, width: null, height: null, ratios: [] },
    ...over,
  }
}

function queryIds(options: unknown): string | undefined {
  if (typeof options !== 'object' || options === null || !('query' in options)) return undefined
  const query = options.query
  if (typeof query !== 'object' || query === null || !('ids' in query)) return undefined
  return typeof query.ids === 'string' ? query.ids : undefined
}

const field: FieldDef = { type: 'media', label: 'Hero image', options: { multiple: false, accept: 'any' } }

const PickerStub = defineComponent({
  emits: ['confirm'],
  template: '<button data-test="stub-confirm" type="button" @click="$emit(\'confirm\', [\'f2\'])">confirm</button>',
})

const withFix = (cause: string, fix: string) => `${cause}${en['fix.label']}: ${fix}`
const missingFile = withFix(en['field.media.missing'], en['editor.missing.fix.file'])

describe('field/Media load watch', () => {
  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
  })

  it('offers the library only to a caller who may browse it', async () => {
    const browse = schema.capabilities.listMediaFolders
    const pickButton = (wrapper: { findAll: (selector: string) => Array<{ text: () => string }> }) =>
      wrapper
        .findAll('button')
        .some((button) => button.text() === en['field.media.library'] || button.text() === en['field.media.add'])
    const allowed = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: null } })
    expect(pickButton(allowed)).toBe(true)
    delete schema.capabilities.listMediaFolders
    try {
      const refused = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: null },
      })
      expect(pickButton(refused)).toBe(false)
    } finally {
      if (browse !== undefined) schema.capabilities.listMediaFolders = browse
    }
  })

  it('names the library and upload buttons by their visible text, followed by the field name', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'Image', locale: 'en', modelValue: null },
    })
    const named = (text: string) => wrapper.findAll('button').find((el) => el.text() === text)
    expect(named(en['field.media.library'])?.attributes('aria-label')).toBe(`${en['field.media.library']}, Image`)
    expect(named(en['field.media.upload'])?.attributes('aria-label')).toBe(`${en['field.media.upload']}, Image`)
  })

  it('keeps a stored unavailable id and shows a hint instead of removing it', async () => {
    apiHandler.fn = () => Promise.resolve({ items: [mediaItem({ id: 'f1', available: false })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1', disabled: true },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__item').exists()).toBe(true))

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.text()).toContain(en['field.media.storedProcessing'])
    expect(wrapper.text()).not.toContain(en['field.media.processing'])
    expect(wrapper.find('.field-media__item').exists()).toBe(true)
  })

  it('leaves an available stored id alone', async () => {
    apiHandler.fn = () => Promise.resolve({ items: [mediaItem({ id: 'f1', available: true })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__item').exists()).toBe(true))

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.text()).not.toContain(en['field.media.processing'])
    expect(wrapper.text()).not.toContain(en['field.media.storedProcessing'])
  })

  it('shows a held item without the images feature, whose answer has no variant counts, and keeps showing it after a change', async () => {
    const plain = (filename: string) =>
      Object.fromEntries(
        Object.entries(mediaItem({ filename, width: 1200, height: 800 })).filter(
          ([key]) => !['variants', 'variantCounts', 'available', 'focus', 'framing'].includes(key),
        ),
      )
    let filename = 'harbour.jpg'
    apiHandler.fn = () => Promise.resolve({ items: [plain(filename)], total: 1 })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const wrapper = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('harbour.jpg'))
      filename = 'harbour-dusk.jpg'
      await notifyMediaChanged({ restored: ['f1'] })
      await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('harbour-dusk.jpg'))
      expect(errors).not.toHaveBeenCalled()
      wrapper.unmount()
    } finally {
      errors.mockRestore()
    }
  })

  it('loads an id again on the next change of the field after its first load failed', async () => {
    const multiple: FieldDef = { type: 'media', label: 'Gallery', options: { multiple: true, accept: 'any' } }
    let failing = true
    const asked: (string | undefined)[] = []
    apiHandler.fn = (_path: string, options?: unknown) => {
      asked.push(queryIds(options))
      if (failing)
        return Promise.reject(
          new ApiError(503, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
        )
      const items = (queryIds(options) ?? '').split(',').map((id) => mediaItem({ id, filename: `${id}.jpg` }))
      return Promise.resolve({ items, total: items.length })
    }

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: multiple, name: 'gallery', locale: 'en', modelValue: ['f1'] },
    })
    await vi.waitFor(() => expect(asked).toEqual(['f1']))
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.loadFailed']))
    expect(wrapper.find('.ui-sort-row').exists()).toBe(false)

    failing = false
    await wrapper.setProps({ modelValue: ['f1', 'f2'] })
    await vi.waitFor(() =>
      expect(wrapper.findAll('.field-media__filename').map((n) => n.text())).toEqual(['f1.jpg', 'f2.jpg']),
    )
    expect(asked).toEqual(['f1', 'f1,f2'])
  })

  it('keeps the drop zone of an empty field while it is locked, out of reach', async () => {
    const form = boundaryCast<EditorFormContext>({ saving: ref(true) }, 'host')
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null, disabled: true },
      global: { provide: { [editorFormContextKey as symbol]: form } },
    })
    const zone = wrapper.get('[data-test="media-dropzone"]')
    expect(zone.attributes('inert')).toBeDefined()
    expect(wrapper.find('.field-media__empty').exists()).toBe(false)
  })

  it('loads an id again on the next media change after its first load failed', async () => {
    let failing = true
    apiHandler.fn = () =>
      failing
        ? Promise.reject(
            new ApiError(503, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
          )
        : Promise.resolve({ items: [mediaItem({ id: 'f1', filename: 'hero.jpg' })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.loadFailed']))

    failing = false
    await notifyMediaChanged({ restored: ['f1'] })
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('hero.jpg'))
    expect(wrapper.text()).not.toContain(en['field.media.loadFailed'])
  })

  it('offers to reload after the first load failed instead of showing a placeholder, and keeps the value', async () => {
    let failing = true
    apiHandler.fn = () =>
      failing
        ? Promise.reject(
            new ApiError(503, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
          )
        : Promise.resolve({ items: [mediaItem({ id: 'f1', filename: 'hero.jpg' })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toContain(en['field.media.loadFailed'])
    expect(wrapper.get('[role="alert"]').text()).toContain(en['error.idSegment'].replace('{id}', 'a1b2c3d4e5f6'))
    expect(wrapper.get('[role="alert"] .ui-alert__actions [data-test="media-reload"]').text()).toBe(en['common.retry'])
    expect(wrapper.find('.field-media__item').exists()).toBe(false)
    expect(wrapper.find('.field-media__empty').exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    failing = false
    await wrapper.get('[data-test="media-reload"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('hero.jpg'))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows the reload again when the reload fails too', async () => {
    apiHandler.fn = () =>
      Promise.reject(
        new ApiError(503, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
      )

    const wrapper = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-reload"]').exists()).toBe(true))

    await wrapper.get('[data-test="media-reload"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-reload"]').exists()).toBe(true))
    expect(wrapper.text()).toContain(en['field.media.loadFailed'])
  })

  it('names a stored id that lies in the trash and says so, keeping the id', async () => {
    schema.capabilities.listMediaTrash = { method: 'GET', path: '/media/trash' }
    apiHandler.fn = (route) =>
      Promise.resolve(
        JSON.stringify(route).includes('/media/trash')
          ? { items: [{ id: 'f1', filename: 'old-hero.jpg' }], total: 1 }
          : { items: [], total: 0 },
      )
    try {
      const wrapper = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await vi.waitFor(() => expect(wrapper.find('.field-media__trashed').exists()).toBe(true))

      expect(wrapper.find('.field-media__filename').text()).toBe('old-hero.jpg')
      expect(wrapper.find('.field-media__trashed').text()).toBe(en['field.media.trashed'])
      expect(wrapper.text()).toContain(en['field.media.trashedHint'])
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    } finally {
      delete schema.capabilities.listMediaTrash
    }
  })

  it('marks a held item as trashed once it leaves the library elsewhere, and shows it again once restored', async () => {
    schema.capabilities.listMediaTrash = { method: 'GET', path: '/media/trash' }
    let inTrash = false
    apiHandler.fn = (route) => {
      const trash = JSON.stringify(route).includes('/media/trash')
      if (trash)
        return Promise.resolve(
          inTrash ? { items: [{ id: 'f1', filename: 'hero.jpg' }], total: 1 } : { items: [], total: 0 },
        )
      return Promise.resolve(
        inTrash ? { items: [], total: 0 } : { items: [mediaItem({ id: 'f1', filename: 'hero.jpg' })], total: 1 },
      )
    }
    try {
      const wrapper = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('hero.jpg'))
      expect(wrapper.find('.field-media__trashed').exists()).toBe(false)

      inTrash = true
      await notifyMediaRemoved(['f1', 'other'])
      await vi.waitFor(() => expect(wrapper.find('.field-media__trashed').exists()).toBe(true))
      expect(wrapper.find('img').exists()).toBe(false)
      expect(wrapper.text()).toContain(en['field.media.trashedHint'])

      inTrash = false
      await notifyMediaChanged({ restored: ['f1'] })
      await vi.waitFor(() => expect(wrapper.find('.field-media__trashed').exists()).toBe(false))
      expect(wrapper.find('.field-media__filename').text()).toBe('hero.jpg')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    } finally {
      delete schema.capabilities.listMediaTrash
    }
  })
})

describe('field/Media picker folder hint', () => {
  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
  })

  it('passes no initial folder to the picker when nothing is stored yet, so it falls back to the remembered folder', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })

    expect(wrapper.findComponent(PickerStub).attributes('initial-folder')).toBeUndefined()
  })

  it("passes the stored item's folder as the initial folder once it is known", async () => {
    apiHandler.fn = () => Promise.resolve({ items: [mediaItem({ id: 'f1', folder: 'products' })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await vi.waitFor(() => expect(wrapper.findComponent(PickerStub).attributes('initial-folder')).toBe('products'))
  })
})

describe('field/Media confirm gate', () => {
  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
  })

  it('refuses a newly picked id the fresh check finds unavailable, keeping the previous value', async () => {
    apiHandler.fn = (_path: string, options?: unknown) => {
      const ids = queryIds(options)
      if (ids === 'f2') return Promise.resolve({ items: [mediaItem({ id: 'f2', available: false })], total: 1 })
      return Promise.resolve({ items: [], total: 0 })
    }

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.processing']))

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('refuses a newly picked id the fresh check no longer finds, keeping the previous value', async () => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.gone']))

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('says so and keeps the previous value when the fresh check fails', async () => {
    apiHandler.fn = () => Promise.reject(new ApiError(503, 'unavailable', 'INTERNAL', false))

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toBe(
      `${en['field.media.lookupFailed']} ${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}`,
    )
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('names the error id but no HTTP status of a failed fresh check, keeping the value that was there', async () => {
    apiHandler.fn = (_path: string, options?: unknown) =>
      queryIds(options) === 'f2'
        ? Promise.reject(
            new ApiError(503, 'unavailable', 'INTERNAL', false, undefined, undefined, undefined, {
              requestId: 'a1b2c3d4e5f6',
            }),
          )
        : Promise.resolve({ items: [mediaItem({ id: 'f1' })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').exists()).toBe(true))
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toContain(en['field.media.lookupFailed'].replace(/\.$/, ''))
    expect(wrapper.get('[role="alert"]').text()).not.toContain('HTTP 503')
    expect(wrapper.get('[role="alert"]').text()).toContain('a1b2c3d4e5f6')
    expect(wrapper.find('.field-media__filename').text()).toBe('a.jpg')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('drops the message once a later confirm succeeds', async () => {
    let failing = true
    apiHandler.fn = () =>
      failing
        ? Promise.reject(
            new ApiError(503, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
          )
        : Promise.resolve({ items: [mediaItem({ id: 'f2', available: true })], total: 1 })

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.lookupFailed'].replace(/\.$/, '')))

    failing = false
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['f2']))
    expect(wrapper.text()).not.toContain(en['field.media.lookupFailed'].replace(/\.$/, ''))
  })

  it('accepts a newly picked id the fresh check finds available', async () => {
    apiHandler.fn = (_path: string, options?: unknown) => {
      const ids = queryIds(options)
      if (ids === 'f2') return Promise.resolve({ items: [mediaItem({ id: 'f2', available: true })], total: 1 })
      return Promise.resolve({ items: [], total: 0 })
    }

    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: null },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
    })
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toBeDefined())

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['f2'])
  })
})

describe('field/Media crop entry', () => {
  const framed = (over: Partial<MediaItem> = {}) =>
    mediaItem({
      id: 'f1',
      filename: 'harbour.jpg',
      variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
      framing: {
        updatedAt: null,
        focus: null,
        crops: {},
        width: 1200,
        height: 800,
        ratios: [{ key: '1:1', sizes: ['avatar'], manual: false, fits: true, crop: null }],
      },
      ...over,
    })
  const cropLabel = en['mediaCrop.openFor'].replace('{name}', 'harbour.jpg')
  const cropButton = (wrapper: {
    find: (selector: string) => { exists: () => boolean; trigger: (event: string) => Promise<void> }
  }) => wrapper.find(`button[aria-label="${cropLabel}"]`)

  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
    delete schema.capabilities.setMediaFraming
    document.body.innerHTML = ''
  })

  it('opens the crop editor from the chosen image and keeps the answered framing', async () => {
    schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
    const saved = framed({ focus: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } })
    apiHandler.fn = (route) => {
      const text = JSON.stringify(route)
      if (text.includes('/framing')) return Promise.resolve(saved)
      return Promise.resolve({ items: [framed()], total: 1 })
    }
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(cropButton(wrapper).exists()).toBe(true))

    await cropButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.media-crop')).not.toBeNull())
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
      en['mediaCrop.title'].replace('{name}', 'harbour.jpg'),
    )
    document.body
      .querySelector('.ui-rect-select__surface')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    Array.from(document.body.querySelectorAll('[role="dialog"] button'))
      .find((b) => b.textContent?.trim() === en['common.save'])
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    await vi.waitFor(() => expect(document.body.querySelector('.media-crop')).toBeNull())
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('opens the crop editor on the ratio of the sizes of the block the field belongs to', async () => {
    schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
    apiHandler.fn = () => Promise.resolve({ items: [framed()], total: 1 })
    const selectedTile = () =>
      document.body.querySelector('[role="tab"][aria-selected="true"] .media-crop-tiles__key')?.textContent
    const InBlock = defineComponent({
      setup() {
        provide(
          blockImageSizesKey,
          computed(() => ['avatar']),
        )
        return () => h(FieldMedia, { field, name: 'hero', locale: 'en', modelValue: 'f1' })
      },
    })
    const inBlock = await mountSuspended(InBlock, { attachTo: document.body })
    await vi.waitFor(() => expect(cropButton(inBlock).exists()).toBe(true))
    await cropButton(inBlock).trigger('click')
    await vi.waitFor(() => expect(selectedTile()).toBe('1:1'))
    inBlock.unmount()
    document.body.innerHTML = ''

    const alone = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(cropButton(alone).exists()).toBe(true))
    await cropButton(alone).trigger('click')
    await vi.waitFor(() => expect(selectedTile()).toBe(en['mediaCrop.focusTile']))
    alone.unmount()
  })

  it('takes a framing saved elsewhere for the same image, so its crop editor starts from it', async () => {
    schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
    apiHandler.fn = () => Promise.resolve({ items: [framed()], total: 1 })
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(cropButton(wrapper).exists()).toBe(true))

    await notifyMediaFramed(
      framed({
        focus: { x: 0.5, y: 0.25, w: 0.25, h: 0.5 },
        framing: { ...framed().framing, focus: { x: 0.5, y: 0.25, w: 0.25, h: 0.5 } },
      }),
    )
    await notifyMediaFramed(framed({ id: 'other' }))
    await cropButton(wrapper).trigger('click')
    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLInputElement>('input[data-field="x"]')?.value).toBe('50'),
    )
    wrapper.unmount()
  })

  it('offers the crop of a held WebP once its whole-image variant has finished rendering', async () => {
    schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
    schema.features = ['images']
    const large = {
      size: 'large',
      width: 1200,
      height: 800,
      format: 'webp',
      bytes: 1,
      path: '/media/f1/variants/large.webp',
      crop: null,
    }
    const rendering = framed({
      contentType: 'image/webp',
      path: '/media/f1/harbour.webp',
      variants: [{ ...large, state: 'pending' }],
      variantCounts: { done: 0, pending: 1, error: 0, failed: 0 },
    })
    const rendered = framed({
      ...rendering,
      variants: [{ ...large, state: 'done' }],
      variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
    })
    let lookups = 0
    apiHandler.fn = () => Promise.resolve({ items: [lookups++ === 0 ? rendering : rendered], total: 1 })
    try {
      const wrapper = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('harbour.jpg'))
      expect(cropButton(wrapper).exists()).toBe(false)

      await vi.waitFor(() => expect(cropButton(wrapper).exists()).toBe(true))
      expect(lookups).toBeGreaterThan(1)
      wrapper.unmount()
    } finally {
      schema.features = []
    }
  })

  it.each([
    { contentType: 'image/jpeg', filename: 'harbour.jpg' },
    { contentType: 'image/webp', filename: 'harbour.webp' },
  ])(
    'shows a held $contentType image cut to the visitor fields and a role field, with only the framing dimensions, and offers no crop',
    async ({ contentType, filename }) => {
      schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
      schema.features = ['images']
      const {
        createdAt: _c,
        updatedAt: _u,
        available: _a,
        variantCounts: _v,
        framing: _f,
        ...kept
      } = framed({ width: 1200, height: 800, contentType, filename, path: `/media/f1/${filename}` })
      const cut = {
        ...kept,
        framing: { width: 1200, height: 800 },
        variants: [
          {
            size: 'large',
            width: 1200,
            height: 800,
            format: 'webp',
            path: '/media/f1/variants/large.webp',
            crop: null,
          },
        ],
      }
      apiHandler.fn = () => Promise.resolve({ items: [cut], total: 1 })
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const wrapper = await mountSuspended(FieldMedia, {
          props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
        })
        await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe(filename))
        expect(
          wrapper.find(`button[aria-label="${en['mediaCrop.openFor'].replace('{name}', filename)}"]`).exists(),
        ).toBe(false)
        expect(errors).not.toHaveBeenCalled()
        expect(warnings).not.toHaveBeenCalled()
        wrapper.unmount()
      } finally {
        schema.features = []
        errors.mockRestore()
        warnings.mockRestore()
      }
    },
  )

  it('offers no crop for an item in the trash, a file that is not an image, or without the capability', async () => {
    apiHandler.fn = () => Promise.resolve({ items: [framed()], total: 1 })
    const refused = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await vi.waitFor(() => expect(refused.find('.field-media__filename').text()).toBe('harbour.jpg'))
    expect(cropButton(refused).exists()).toBe(false)

    schema.capabilities.setMediaFraming = { method: 'PUT', path: '/media/:id/framing' }
    apiHandler.fn = () =>
      Promise.resolve({
        items: [
          framed({
            contentType: 'application/pdf',
            framing: { updatedAt: null, focus: null, crops: {}, width: null, height: null, ratios: [] },
          }),
        ],
        total: 1,
      })
    const pdf = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await vi.waitFor(() => expect(pdf.find('.field-media__filename').text()).toBe('harbour.jpg'))
    expect(cropButton(pdf).exists()).toBe(false)

    schema.capabilities.listMediaTrash = { method: 'GET', path: '/media/trash' }
    apiHandler.fn = (route) =>
      Promise.resolve(
        JSON.stringify(route).includes('/media/trash')
          ? { items: [{ id: 'f1', filename: 'harbour.jpg' }], total: 1 }
          : { items: [], total: 0 },
      )
    try {
      const trashed = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await vi.waitFor(() => expect(trashed.find('.field-media__trashed').exists()).toBe(true))
      expect(cropButton(trashed).exists()).toBe(false)
    } finally {
      delete schema.capabilities.listMediaTrash
    }
  })
})

describe('field/Media origin label', () => {
  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
  })

  it.each(['ai', 'mixed', 'unknown'] as const)(
    'keeps the %s origin off the tile so the remove button stays clear',
    async (origin) => {
      apiHandler.fn = () => Promise.resolve({ items: [mediaItem({ provenance: { origin } })], total: 1 })

      const wrapper = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await vi.waitFor(() => expect(wrapper.find('.field-media__filename').exists()).toBe(true))

      expect(wrapper.find('.field-media__ai').exists()).toBe(false)
      expect(wrapper.text()).not.toContain(en[`media.provenance.${origin}`])
      expect(wrapper.find('.field-media__remove').exists()).toBe(true)
    },
  )
})

describe('field/Media order of a multiple field', () => {
  const gallery: FieldDef = { type: 'media', label: 'Gallery', options: { multiple: true, accept: 'any' } }
  const byIds = (options: unknown) => {
    const items = (queryIds(options) ?? '')
      .split(',')
      .filter(Boolean)
      .map((id) => mediaItem({ id, filename: `${id}.jpg`, available: true }))
    return Promise.resolve({ items, total: items.length })
  }
  const names = (wrapper: { findAll: (selector: string) => { text: () => string }[] }) =>
    wrapper.findAll('.field-media__filename').map((n) => n.text())

  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
    document.body.innerHTML = ''
  })

  it('moves a file with the arrow buttons and stores the ids in the new order', async () => {
    apiHandler.fn = (_path, options) => byIds(options)
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2', 'f3'] },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(names(wrapper)).toEqual(['f1.jpg', 'f2.jpg', 'f3.jpg']))
    await wrapper.get('li[data-key="f3"] [data-sort="up"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f1', 'f3', 'f2']])
    wrapper.unmount()
  })

  it('moves a file by pointer drag', async () => {
    apiHandler.fn = (_path, options) => byIds(options)
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2', 'f3'] },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(names(wrapper)).toHaveLength(3))
    const rows = wrapper.findAll('li.ui-sort-row')
    rows.forEach((row, i) => {
      row.element.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: i * 40, width: 200, height: 38 })
    })
    const grip = rows[0]!.get('[data-sort="grip"]')
    await grip.trigger('pointerdown', { pointerId: 1, clientY: 10 })
    await grip.trigger('pointermove', { pointerId: 1, clientY: 70 })
    await grip.trigger('pointerup', { pointerId: 1, clientY: 70 })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f2', 'f1', 'f3']])
    wrapper.unmount()
  })

  it('moves on the ids of the model while a file could not be loaded, so hidden entries keep their place', async () => {
    let failing = false
    apiHandler.fn = (_path, options) =>
      failing
        ? Promise.reject(
            new ApiError(503, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
          )
        : byIds(options)
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2'] },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(names(wrapper)).toEqual(['f1.jpg', 'f2.jpg']))
    failing = true
    await wrapper.setProps({ modelValue: ['f1', 'f9', 'f2'] })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.loadFailed']))
    expect(names(wrapper)).toEqual(['f1.jpg', 'f2.jpg'])
    await wrapper.get('li[data-key="f2"] [data-sort="up"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f2', 'f1', 'f9']])
    wrapper.unmount()
  })

  it('names a file that cannot be found with the same words wherever it moves, and marks its row', async () => {
    apiHandler.fn = (_path, options) => {
      const items = (queryIds(options) ?? '')
        .split(',')
        .filter((id) => id && id !== 'f9')
        .map((id) => mediaItem({ id, filename: `${id}.jpg`, available: true }))
      return Promise.resolve({ items, total: items.length })
    }
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f9', 'f2'] },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(names(wrapper)).toEqual(['f1.jpg', en['field.media.notFound'], 'f2.jpg']))
    const row = wrapper.get('li[data-key="f9"]')
    expect(row.get('.ui-sort-row__warning').text().replace('\n', '')).toBe(missingFile)
    expect(wrapper.get('.ui-field__warning').text()).toBe(
      withFix(interpolate(en['field.media.missingInList_one'], { n: 1 }), en['field.media.missingInList.fix_one']),
    )
    expect(wrapper.find('.ui-field__counter--warning').exists()).toBe(false)
    expect(row.get('[data-sort="down"]').attributes('aria-label')).toBe(
      interpolate(en['sortList.down'], { label: en['field.media.notFound'] }),
    )
    await row.get('[data-sort="down"]').trigger('click')
    expect(wrapper.get('[role="status"]').text()).toBe(
      interpolate(en['sortList.moved'], { label: en['field.media.notFound'], pos: 3, total: 3 }),
    )
    wrapper.unmount()
  })

  it('says that the file of a single field does not exist any more, with the way out, unless it lies in the trash or in a part of it that is not read', async () => {
    schema.capabilities.listMediaTrash = { method: 'GET', path: '/media/trash' }
    let trash = { items: [] as { id: string; filename: string }[], total: 0 }
    apiHandler.fn = (route) =>
      Promise.resolve(JSON.stringify(route).includes('/media/trash') ? trash : { items: [], total: 0 })
    const warningOf = async () => {
      const wrapper = await mountSuspended(FieldMedia, {
        props: { field, name: 'hero', locale: 'en', modelValue: 'f1' },
      })
      await flushPromises()
      const warning = wrapper.find('.ui-field__warning')
      const text = warning.exists() ? warning.text() : ''
      wrapper.unmount()
      return text
    }
    try {
      expect(await warningOf()).toBe(missingFile)
      trash = { items: [{ id: 'f1', filename: 'hero.jpg' }], total: 1 }
      expect(await warningOf()).toBe('')
      trash = { items: [], total: 5000 }
      expect(await warningOf()).toBe('')
    } finally {
      Reflect.deleteProperty(schema.capabilities, 'listMediaTrash')
    }
  })

  it('names the buttons of a file that cannot be found after the file, not after the state', async () => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
    const wrapper = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await flushPromises()
    expect(wrapper.get('.field-media__filename').text()).toBe(en['field.media.notFound'])
    expect(wrapper.get('.field-media__replace').attributes('aria-label')).toBe('Replace file')
    expect(wrapper.get('.field-media__remove').attributes('aria-label')).toBe('Remove file')
    wrapper.unmount()
  })

  it('marks every file of a list whose type the field does not accept with the cause', async () => {
    apiHandler.fn = (_path, options) => {
      const items = (queryIds(options) ?? '')
        .split(',')
        .filter(Boolean)
        .map((id) =>
          mediaItem({
            id,
            filename: id,
            alt: 'x',
            available: true,
            contentType: id.startsWith('p') ? 'application/pdf' : 'image/jpeg',
          }),
        )
      return Promise.resolve({ items, total: items.length })
    }
    const images: FieldDef = { type: 'media', label: 'Gallery', options: { multiple: true, accept: 'image' } }
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: images, name: 'Gallery', locale: 'en', modelValue: ['p1', 'i1', 'p2'] },
    })
    await vi.waitFor(() => expect(wrapper.findAll('.ui-sort-row__warning')).toHaveLength(2))
    const cause = interpolate(en['field.media.typeNotAccepted'], { types: 'images', type: 'PDF' })
    expect(wrapper.get('li[data-key="p1"] .ui-sort-row__warning').text()).toContain(cause)
    expect(wrapper.get('li[data-key="p2"] .ui-sort-row__warning').text()).toContain(cause)
    expect(wrapper.get('.ui-field__warning').text()).toBe(withFix(cause, en['field.media.typeNotAccepted.fix']))
    wrapper.unmount()
  })

  it('keeps the set order when the picker confirms again, adding new files at the end', async () => {
    apiHandler.fn = (_path, options) => byIds(options)
    const Picker = defineComponent({
      emits: ['confirm'],
      template:
        "<button data-test=\"stub-confirm\" type=\"button\" @click=\"$emit('confirm', ['f1', 'f4', 'f3'])\">confirm</button>",
    })
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f3', 'f2', 'f1'] },
      global: { stubs: { KestrelMediaPicker: Picker } },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(names(wrapper)).toHaveLength(3))
    await wrapper.get('.field-media__pick').trigger('click')
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toBeDefined())
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f3', 'f1', 'f4']])
    wrapper.unmount()
  })

  it('keeps sorting and adding in place and locks them while the field is disabled', async () => {
    apiHandler.fn = (_path, options) => byIds(options)
    const locked = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2'], disabled: true },
    })
    await vi.waitFor(() => expect(names(locked)).toEqual(['f1.jpg', 'f2.jpg']))
    for (const control of ['[data-sort="grip"]', '[data-sort="up"]', '[data-sort="remove"]', '.field-media__pick']) {
      expect(locked.get(control).attributes('disabled')).toBeDefined()
    }
    locked.unmount()
  })

  it('shows no sorting in the read-only view or for a single file field', async () => {
    apiHandler.fn = (_path, options) => byIds(options)
    const disabled = await mountSuspended(FieldMedia, {
      props: { field: gallery, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2'], disabled: true },
      global: { provide: { [viewOnlyKey as symbol]: ref(true) } },
    })
    await vi.waitFor(() => expect(names(disabled)).toEqual(['f1.jpg', 'f2.jpg']))
    expect(disabled.find('[data-sort="grip"]').exists()).toBe(false)
    expect(disabled.find('[data-sort="up"]').exists()).toBe(false)
    for (const crop of disabled.findAll('.field-media__row-crop')) expect(crop.attributes('disabled')).toBeDefined()
    const single = await mountSuspended(FieldMedia, { props: { field, name: 'hero', locale: 'en', modelValue: 'f1' } })
    await vi.waitFor(() => expect(names(single)).toEqual(['f1.jpg']))
    expect(single.find('[data-sort="grip"]').exists()).toBe(false)
    disabled.unmount()
    single.unmount()
  })
})
