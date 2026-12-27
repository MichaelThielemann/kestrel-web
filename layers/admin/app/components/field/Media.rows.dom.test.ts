import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, h, provide, ref } from 'vue'
import { viewOnlyKey } from '../../composables/useViewOnly'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { mediaTypeFieldText } from '../../utils/media-type-text'
import FieldMedia from './Media.vue'

function stubMatchMedia() {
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
}
beforeEach(stubMatchMedia)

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
  const apiHandler: { items: unknown[]; held: Promise<unknown> | null } = { items: [], held: null }
  return { schema, apiHandler }
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport('useAdminApi', () => () => async (route: unknown) => {
  await apiHandler.held
  return JSON.stringify(route).includes('/media/folders')
    ? []
    : { items: apiHandler.items, total: apiHandler.items.length }
})

function item(id: string, filename: string, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType: 'image/jpeg',
    size: 1_258_291,
    path: `/media/${id}/${filename}`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 2400,
    height: 1600,
    alt: 'A description',
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: 2400, height: 1600, ratios: [] },
    ...over,
  }
}

const single: FieldDef = { type: 'media', label: 'Image', options: { multiple: false, accept: 'any' } }
const many: FieldDef = { type: 'media', label: 'Gallery', options: { multiple: true, accept: 'any' } }

afterEach(() => {
  apiHandler.items = []
  apiHandler.held = null
  schema.capabilities = {
    listMedia: { method: 'GET', path: '/media' },
    listMediaFolders: { method: 'GET', path: '/media/folders' },
    uploadMedia: { method: 'POST', path: '/media' },
  }
})

describe('field/Media empty state', () => {
  it('shows a drop zone with a library and an upload button', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
    })
    const zone = wrapper.get('[data-test="media-dropzone"]')
    expect(zone.text()).toContain(en['field.media.drop'])
    expect(zone.text()).toContain(en['field.media.library'])
    expect(zone.text()).toContain(en['field.media.upload'])
  })

  it('asks for files in the plural when the field takes several', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: many, name: 'Gallery', locale: 'en', modelValue: [] },
    })
    expect(wrapper.get('[data-test="media-dropzone"]').text()).toContain(en['field.media.dropMany'])
  })

  it('leaves out the upload button and the drop text for a caller who may not upload', async () => {
    delete schema.capabilities.uploadMedia
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
    })
    const zone = wrapper.get('[data-test="media-dropzone"]')
    expect(zone.text()).not.toContain(en['field.media.upload'])
    expect(zone.text()).not.toContain(en['field.media.drop'])
    expect(zone.text()).toContain(en['field.media.library'])
  })

  it('shows plain text, no zone, in the read-only view', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null, disabled: true },
      global: { provide: { [viewOnlyKey as symbol]: ref(true) } },
    })
    expect(wrapper.find('[data-test="media-dropzone"]').exists()).toBe(false)
    expect(wrapper.find('.field-media__read').exists()).toBe(true)
  })

  it('opens the library from its button', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await wrapper.get('[data-test="media-library-open"]').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')).toBeTruthy())
    wrapper.unmount()
  })
})

describe('field/Media chosen file', () => {
  it('shows the file name, its size and dimensions, and a replace button beside the remove button', async () => {
    apiHandler.items = [item('f1', 'hero.jpg')]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: 'f1' },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('hero.jpg'))
    expect(wrapper.get('.field-media-row__meta').text()).toBe('2400\u00a0×\u00a01600 · 1.2\u00A0MB')
    expect(wrapper.find('[data-test="media-dropzone"]').exists()).toBe(false)
    const labels = wrapper.findAll('.field-media-row__actions button').map((b) => b.attributes('aria-label'))
    expect(labels).toContain('Replace hero.jpg')
    expect(labels).toContain('Remove hero.jpg')
    expect(wrapper.find('[data-test="media-alt-warning"]').exists()).toBe(false)
  })

  it('names the type of a file that is not an image', async () => {
    apiHandler.items = [
      item('f1', 'prices.pdf', { contentType: 'application/pdf', width: null, height: null, size: 409_600, alt: null }),
    ]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'File', locale: 'en', modelValue: 'f1' },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media-row__meta').exists()).toBe(true))
    expect(wrapper.get('.field-media-row__meta').text()).toBe('PDF · 400.0\u00A0KB')
    expect(wrapper.find('[data-test="media-alt-warning"]').exists()).toBe(false)
  })

  it('warns about an image without alt text', async () => {
    apiHandler.items = [item('f1', 'hero.jpg', { alt: null })]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: 'f1' },
    })
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-alt-warning"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-alt-warning"]').text()).toBe(en['media.altMissing'])
    expect(wrapper.get('[data-test="media-alt-warning"]').classes()).toContain('ui-note-line--toned')
  })

  it('removes the file with the remove button', async () => {
    apiHandler.items = [item('f1', 'hero.jpg')]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: 'f1' },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__remove').exists()).toBe(true))
    await wrapper.get('.field-media__remove').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
  })

  it('opens the library to choose another file from the replace button', async () => {
    apiHandler.items = [item('f1', 'hero.jpg')]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: 'f1' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__replace').exists()).toBe(true))
    await wrapper.get('.field-media__replace').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')).toBeTruthy())
    wrapper.unmount()
  })

  it('keeps replace and remove in place and locks them while the field is disabled', async () => {
    apiHandler.items = [item('f1', 'hero.jpg')]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: 'f1', disabled: true },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').exists()).toBe(true))
    expect(wrapper.get('.field-media__replace').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.field-media__remove').attributes('disabled')).toBeDefined()
  })

  it('shows no replace or remove button in the read-only view', async () => {
    apiHandler.items = [item('f1', 'hero.jpg')]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: 'f1', disabled: true },
      global: { provide: { [viewOnlyKey as symbol]: ref(true) } },
    })
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').exists()).toBe(true))
    expect(wrapper.find('.field-media__replace').exists()).toBe(false)
    expect(wrapper.find('.field-media__remove').exists()).toBe(false)
  })
})

describe('field/Media several files', () => {
  it('counts the files in the label row, warns per row about a missing alt text, and adds with a plus button', async () => {
    apiHandler.items = [item('f1', 'a.jpg'), item('f2', 'b.jpg', { alt: null })]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: many, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2'] },
    })
    await vi.waitFor(() => expect(wrapper.findAll('.ui-sort-row').length).toBe(2))
    expect(wrapper.get('.ui-field__counter').text()).toBe('2 files')
    const warned = wrapper.findAll('.ui-sort-row').filter((row) => row.find('.ui-sort-row__warning').exists())
    expect(warned.map((row) => row.text())).toEqual([expect.stringContaining('b.jpg')])
    expect(warned[0]?.get('.ui-sort-row__warning').text()).toBe(en['media.altMissing'])
    expect(warned[0]?.find('.ui-sort-row__note').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-dropzone"]').exists()).toBe(false)
    const add = wrapper.findAll('button').find((b) => b.text() === en['field.media.add'])
    expect(add?.attributes('aria-label')).toBe(`${en['field.media.add']}, Gallery`)
  })

  it('counts a single file in the singular', async () => {
    apiHandler.items = [item('f1', 'a.jpg')]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: many, name: 'Gallery', locale: 'en', modelValue: ['f1'] },
    })
    await vi.waitFor(() => expect(wrapper.get('.ui-field__counter').text()).toBe('1 file'))
  })
})

describe('field/Media and the alt text of a file', () => {
  it('states that the library holds no alt text, also while the block has an alt text of its own', async () => {
    apiHandler.items = [item('f1', 'hero.jpg', { alt: null })]
    const Host = {
      setup: () => () => h(FieldMedia, { field: single, name: 'Image', locale: 'en', modelValue: 'f1' }),
    }
    const wrapper = await mountSuspended(Host)
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-alt-warning"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-alt-warning"]').text()).toBe(en['media.altMissing'])
  })
})

describe('field/Media rows of a gallery', () => {
  it('opens the focus area from the picture of a row and leaves a file without one its plain picture', async () => {
    schema.capabilities.setMediaFraming = { method: 'PATCH', path: '/media/:id/framing' }
    apiHandler.items = [
      item('f1', 'hero.jpg'),
      item('f2', 'prices.pdf', { contentType: 'application/pdf', width: null, height: null }),
    ]
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: many, name: 'Gallery', locale: 'en', modelValue: ['f1', 'f2'] },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(2))
    const [image, file] = wrapper.findAll('.ui-sort-row')
    const crop = image!.get('.ui-sort-row__lead button')
    expect(crop.attributes('aria-label')).toBe(en['mediaCrop.openFor'].replace('{name}', 'hero.jpg'))
    expect(crop.find('.field-media__row-thumb').exists()).toBe(true)
    expect(
      image!
        .findAll('button')
        .map((button) => button.attributes('aria-label'))
        .filter((label) => label === crop.attributes('aria-label')),
    ).toHaveLength(1)
    expect(file!.find('.ui-sort-row__lead button').exists()).toBe(false)
    expect(file!.find('.ui-sort-row__lead .field-media__row-thumb').exists()).toBe(true)
    await crop.trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('hero.jpg'))
    wrapper.unmount()
  })
})

describe('field/Media shown to a reader who may not write', () => {
  async function readOnly(modelValue: string | string[], field: FieldDef) {
    const Host = {
      setup() {
        provide(viewOnlyKey, ref(true))
        return () => h(FieldMedia, { field, name: 'Image', locale: 'en', modelValue, disabled: true })
      },
    }
    return mountSuspended(Host)
  }

  it('shows the file of a single field without a button, disabled or not', async () => {
    schema.capabilities.setMediaFraming = { method: 'PATCH', path: '/media/:id/framing' }
    apiHandler.items = [item('f1', 'hero.jpg')]
    const wrapper = await readOnly('f1', single)
    await vi.waitFor(() => expect(wrapper.find('.field-media__filename').text()).toBe('hero.jpg'))
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('shows the files of a list without crop, remove or add button, disabled or not', async () => {
    schema.capabilities.setMediaFraming = { method: 'PATCH', path: '/media/:id/framing' }
    apiHandler.items = [item('f1', 'hero.jpg'), item('f2', 'door.jpg')]
    const wrapper = await readOnly(['f1', 'f2'], many)
    await vi.waitFor(() => expect(wrapper.findAll('.field-media__filename')).toHaveLength(2))
    expect(wrapper.find('.field-media__row-crop').exists()).toBe(false)
    expect(wrapper.find('.field-media__pick').exists()).toBe(false)
    expect(wrapper.findAll('button:disabled')).toHaveLength(0)
  })
})

describe('field/Media marks', () => {
  const t = (key: string, params?: Record<string, unknown>) =>
    interpolate((en as Record<string, string>)[key] ?? key, params)
  const images = (multiple: boolean): FieldDef => ({
    type: 'media',
    label: 'Pictures',
    options: { multiple, accept: 'image' },
  })
  const wrongType = mediaTypeFieldText(t, ['image/*'], 'application/pdf')
  const plan = item('m2', 'plan.pdf', { contentType: 'application/pdf', width: null, height: null })
  const mounted = (field: FieldDef, modelValue: string | string[], error?: string) =>
    mountSuspended(FieldMedia, { props: { field, name: 'Pictures', locale: 'en', modelValue, error } })
  type Mounted = Awaited<ReturnType<typeof mounted>>
  const marksOf = (wrapper: Mounted, selector: string) =>
    wrapper
      .findAll(selector)
      .map((row) => row.classes().filter((name) => name === 'is-invalid' || name === 'is-warning'))

  it('marks the file a single field holds with the error of the field, and with its warning before a save', async () => {
    apiHandler.items = [plan]
    const wrapper = await mounted(images(false), 'm2')
    await vi.waitFor(() => expect(marksOf(wrapper, '.field-media__item')).toEqual([['is-warning']]))
    await wrapper.setProps({ error: 'This field is required.' })
    expect(marksOf(wrapper, '.field-media__item')).toEqual([['is-invalid']])
    await wrapper.setProps({
      field: { ...images(false), options: { multiple: false, accept: 'any' } },
      error: undefined,
    })
    expect(marksOf(wrapper, '.field-media__item')).toEqual([[]])
  })

  it('marks the refused file of a list and neither the other files nor the add button', async () => {
    apiHandler.items = [item('m1', 'one.jpg'), plan]
    const wrapper = await mounted(images(true), ['m1', 'm2'])
    await vi.waitFor(() => expect(marksOf(wrapper, 'li')).toEqual([[], ['is-warning']]))
    await wrapper.setProps({ error: wrongType })
    expect(marksOf(wrapper, 'li')).toEqual([[], ['is-invalid']])
    expect(wrapper.get('.field-media__pick').attributes('aria-invalid')).toBeUndefined()
    expect(wrapper.find('.ui-sort-list--marked').exists()).toBe(false)
  })

  it('marks the add button for an error that is not about one file, and the list where there is no such button', async () => {
    apiHandler.items = [item('m1', 'one.jpg'), plan]
    const wrapper = await mounted(images(true), ['m1', 'm2'], 'At least 3 are needed.')
    await vi.waitFor(() => expect(marksOf(wrapper, 'li')).toEqual([[], ['is-warning']]))
    expect(wrapper.get('.field-media__pick').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('.ui-sort-list--marked').exists()).toBe(false)
    wrapper.unmount()

    delete schema.capabilities.listMediaFolders
    const without = await mounted(images(true), ['m1'], 'At least 3 are needed.')
    expect(without.find('.field-media__pick').exists()).toBe(false)
    expect(without.find('.ui-sort-list--marked').exists()).toBe(true)
  })
})

describe('field/Media before the files are answered', () => {
  it.each<[string, FieldDef, string | string[]]>([
    ['a single file', single, 'one'],
    ['a list of files', many, ['one']],
  ])('calls %s loading and not missing', async (_name, field, modelValue) => {
    let answer = (): void => {}
    apiHandler.held = new Promise<void>((resolve) => {
      answer = resolve
    })
    apiHandler.items = [item('one', 'harbour.jpg')]
    const wrapper = await mountSuspended(FieldMedia, { props: { field, name: 'Image', locale: 'en', modelValue } })
    expect(wrapper.text()).toContain(en['common.loading'])
    expect(wrapper.text()).not.toContain(en['field.media.notFound'])
    expect(wrapper.get('.field-media').attributes('aria-busy')).toBe('true')
    answer()
    await vi.waitFor(() => expect(wrapper.text()).toContain('harbour.jpg'))
    expect(wrapper.text()).not.toContain(en['common.loading'])
  })

  it('says a file is missing once the answer does not hold it', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: many, name: 'Image', locale: 'en', modelValue: ['gone'] },
    })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.notFound']))
    expect(wrapper.text()).not.toContain(en['common.loading'])
  })
})
