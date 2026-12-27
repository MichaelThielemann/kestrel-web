import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import FieldMedia from './Media.vue'

beforeEach(() => {
  const base: MediaQueryList = {
    matches: false,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  window.matchMedia = (media: string) => ({ ...base, media })
})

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

function mediaItem(id: string): MediaItem {
  return {
    id,
    filename: `${id}.jpg`,
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: `/media/${id}/${id}.jpg`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: 'x',
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

function idsOf(options: unknown): string[] {
  if (typeof options !== 'object' || options === null || !('query' in options)) return []
  const query = options.query
  return typeof query === 'object' && query !== null && 'ids' in query && typeof query.ids === 'string'
    ? query.ids.split(',').filter(Boolean)
    : []
}

const gallery = (max?: number): FieldDef => ({
  type: 'media',
  label: 'Gallery',
  options: { multiple: true, accept: 'any', ...(max === undefined ? {} : { max }) },
})

const PickerStub = defineComponent({
  props: { open: { type: Boolean, default: false } },
  emits: ['confirm'],
  template:
    "<button data-test=\"stub-confirm\" type=\"button\" @click=\"$emit('confirm', ['f1', 'f2', 'f3'])\">confirm</button>",
})

describe('field/Media file limit', () => {
  beforeEach(() => {
    apiHandler.fn = (_path, options) => Promise.resolve({ items: idsOf(options).map(mediaItem), total: 0 })
  })
  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
    document.body.innerHTML = ''
  })

  const mount = (max: number | undefined, modelValue: string[], gap?: string) =>
    mountSuspended(FieldMedia, {
      props: { field: gallery(max), name: 'Gallery', locale: 'en', modelValue, gap },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
      attachTo: document.body,
    })
  const addButton = (wrapper: Awaited<ReturnType<typeof mount>>) => wrapper.get('.field-media__pick')

  it('counts the files against the limit and leaves the add button open below it', async () => {
    const wrapper = await mount(3, ['f1', 'f2'])
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(2))
    expect(wrapper.text()).toContain(interpolate(en['field.media.count_of_other'], { n: 2, max: 3 }))
    expect(addButton(wrapper).attributes('aria-disabled')).toBeUndefined()
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    wrapper.unmount()
  })

  it('frames the add button of a list with too few files like the field it stands for', async () => {
    const wrapper = await mount(3, ['f1'], 'Too few files.')
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(1))
    expect(addButton(wrapper).classes()).toContain('is-warning')
    await wrapper.setProps({ gap: undefined })
    expect(addButton(wrapper).classes()).not.toContain('is-warning')
    wrapper.unmount()
  })

  it('blocks the add button at the limit and gives the reason through aria-describedby, keeping the button focusable', async () => {
    const wrapper = await mount(2, ['f1', 'f2'])
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(2))
    const button = addButton(wrapper)
    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('disabled')).toBeUndefined()
    const reason = wrapper.get('.ui-field > .ui-note-line')
    expect(wrapper.find('.ui-field__warning, .ui-field__counter--warning').exists()).toBe(false)
    expect(reason.text()).toBe(interpolate(en['field.media.limit_reached_other'], { count: 2 }))
    expect(button.attributes('aria-describedby')?.split(' ')).toContain(reason.attributes('id'))
    await button.trigger('click')
    expect(wrapper.findComponent(PickerStub).props('open')).toBe(false)
    wrapper.unmount()
  })

  it('names a list above the limit, keeps its files and still lets the editor remove one', async () => {
    const wrapper = await mount(2, ['f1', 'f2', 'f3'], 'Three are too many.')
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(3))
    expect(wrapper.get('.ui-field__warning').text()).toBe('Three are too many.')
    expect(wrapper.get('.ui-field__counter').classes()).toContain('ui-field__counter--warning')
    expect(addButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.get('li[data-key="f3"] [data-sort="remove"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f1', 'f2']])
    wrapper.unmount()
  })

  it('keeps as many picked files as fit and says how many were free', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery(2), name: 'Gallery', locale: 'en', modelValue: ['f1'] },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(1))
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="media-upload-kept"]').text()).toBe(
        interpolate(en['field.media.pickCapped_one'], { count: 1, max: 2 }),
      ),
    )
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f1', 'f2']])
    wrapper.unmount()
  })

  it('adds nothing and says so when the field is already full', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery(2), name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2'] },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(2))
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="media-upload-kept"]').text()).toBe(
        interpolate(en['field.media.pickFull'], { max: 2 }),
      ),
    )
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f1', 'f2']])
    wrapper.unmount()
  })

  it('counts an empty field against its limit', async () => {
    const wrapper = await mount(2, [])
    expect(wrapper.text()).toContain(interpolate(en['field.media.count_of_other'], { n: 0, max: 2 }))
    wrapper.unmount()
  })

  it('accepts a pick that keeps a list above the limit from growing', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery(2), name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2', 'f3'] },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(3))
    await wrapper.get('[data-test="stub-confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toBeDefined())
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['f1', 'f2', 'f3']])
    wrapper.unmount()
  })

  it('shows no limit text without a limit or in a view-only field', async () => {
    const plain = await mount(undefined, ['f1', 'f2'])
    await vi.waitFor(() => expect(plain.findAll('.field-media__filename')).toHaveLength(2))
    expect(plain.text()).toContain(interpolate(en['field.media.count_other'], { n: 2 }))
    expect(plain.find('.ui-field__warning').exists()).toBe(false)
    plain.unmount()
  })
})

describe('field/Media stored file of another type', () => {
  afterEach(() => {
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
    document.body.innerHTML = ''
  })

  it('warns that a stored file is not of a type its field accepts, naming both', async () => {
    apiHandler.fn = (_path, options) =>
      Promise.resolve({
        items: idsOf(options).map((id) => ({
          ...mediaItem(id),
          filename: `${id}.pdf`,
          contentType: 'application/pdf',
        })),
        total: 0,
      })
    const wrapper = await mountSuspended(FieldMedia, {
      props: {
        field: { type: 'media', label: 'Cover', options: { accept: 'image' } } satisfies FieldDef,
        name: 'Cover',
        fieldKey: 'cover',
        locale: 'en',
        modelValue: 'f1',
      },
      attachTo: document.body,
    })
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain(
        interpolate(en['field.media.typeNotAccepted'], { types: 'images', type: 'PDF' }),
      ),
    )
  })
})
