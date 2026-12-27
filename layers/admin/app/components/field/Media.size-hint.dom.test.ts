import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, provide } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { blockImageSizesKey } from '../../utils/media-crop'
import { singlePictureSizesKey } from '../../utils/picture-size'
import { viewOnlyKey } from '../../composables/useViewOnly'
import FieldMedia from './Media.vue'

const { schema, apiHandler, measured } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {
      listMedia: { method: 'GET', path: '/media' },
      listMediaFolders: { method: 'GET', path: '/media/folders' },
    },
  }
  const apiHandler = {
    fn: (_path: string, _options?: unknown): Promise<unknown> => Promise.resolve({ items: [], total: 0 }),
  }
  const measured: { size: { width: number; height: number } | null } = { size: null }
  return { schema, apiHandler, measured }
})

vi.mock('#kestrel/image-sizes', () => ({
  imageSizes: [
    { name: 'hero', width: 1920, height: 840, fit: 'cover' },
    { name: 'column', width: 1200, fit: 'inside' },
    { name: 'box', width: 800, height: 800, fit: 'inside' },
    { name: 'square', width: 400, height: 400, fit: 'cover' },
    { name: 'wide', width: 1600, height: 1200, fit: 'inside' },
  ],
}))
vi.mock('../../utils/media-src', async (actual) => ({
  ...(await actual<typeof import('../../utils/media-src')>()),
  loadImageSize: () => Promise.resolve(measured.size),
}))
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport('useAdminApi', () => () => (path: string, options?: unknown) => apiHandler.fn(path, options))

function item(id: string, width: number | null, height: number | null, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    filename: `${id}.jpg`,
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: `/media/${id}.jpg`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: 'A picture',
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { updatedAt: null, focus: null, crops: {}, width, height, ratios: [] },
    ...over,
  }
}

const serve = (...items: MediaItem[]) => {
  apiHandler.fn = () => Promise.resolve({ items, total: items.length })
}

const media = (options: Record<string, unknown>): FieldDef => ({
  type: 'media',
  label: 'Picture',
  options: { multiple: false, accept: 'image', ...options },
})
const hero = media({ imageSizes: ['hero'] })

async function mountField(
  field: FieldDef,
  value: string | string[],
  around: { single?: string[] | null; block?: boolean; viewOnly?: boolean } = {},
) {
  const Host = defineComponent({
    setup() {
      if (around.block)
        provide(
          blockImageSizesKey,
          computed(() => around.single ?? []),
        )
      if (around.single !== undefined)
        provide(
          singlePictureSizesKey,
          computed(() => around.single ?? null),
        )
      if (around.viewOnly)
        provide(
          viewOnlyKey,
          computed(() => true),
        )
      return () => h(FieldMedia, { field, name: 'picture', locale: 'en', modelValue: value })
    },
  })
  const wrapper = await mountSuspended(Host)
  await vi.waitFor(() => expect(wrapper.text()).toContain('.jpg'))
  await flushPromises()
  return wrapper
}

const sentence = (width: number, height: number) => `It is ${width}\u00a0×\u00a0${height} pixels`

describe('field/Media, a picture that is too small', () => {
  afterEach(() => {
    measured.size = null
    apiHandler.fn = () => Promise.resolve({ items: [], total: 0 })
  })

  it('says at the field what the picture has, what the block shows and the size that ends the hint, without changing the value', async () => {
    serve(item('small', 800, 600))
    const wrapper = await mountField(hero, 'small', { block: true })
    const warning = wrapper.find('.ui-field__warning')
    expect(warning.text()).toContain(sentence(800, 600))
    expect(warning.text()).toContain('the block shows it up to 1920\u00a0×\u00a0840 pixels')
    expect(warning.text()).toContain(`${en['fix.label']}: Choose a picture of at least 1920\u00a0×\u00a0840 pixels.`)
    expect(wrapper.findComponent(FieldMedia).emitted('update:modelValue')).toBeUndefined()
  })

  it('names the width alone where no size declares a height, and the site outside a block', async () => {
    serve(item('small', 800, 600))
    const wrapper = await mountField(media({ imageSizes: ['column'] }), 'small')
    expect(wrapper.find('.ui-field__warning').text()).toContain(
      'It is 800 pixels wide, the site shows it up to 1200 pixels wide.',
    )
  })

  it.each([
    [600, 1200],
    [2400, 600],
  ])('says nothing for %i x %i in a box the picture is fitted into, which scales it down', async (width, height) => {
    serve(item('fitted', width, height))
    const wrapper = await mountField(media({ imageSizes: ['box'] }), 'fitted')
    expect(wrapper.text()).not.toContain('resolution')
  })

  it('names for a fitted size the pixels the picture is shown at in its own ratio', async () => {
    serve(item('slim', 300, 600))
    const wrapper = await mountField(media({ imageSizes: ['box'] }), 'slim')
    const warning = wrapper.find('.ui-field__warning').text()
    expect(warning).toContain('the site shows it up to 400\u00a0×\u00a0800 pixels')
    expect(warning).toContain('Choose a picture of at least 400\u00a0×\u00a0800 pixels.')
  })

  it('names in the fix a size that satisfies every box, also one the named size alone would fall short of', async () => {
    serve(item('strip', 1700, 390))
    const wrapper = await mountField(media({ imageSizes: ['square', 'wide'] }), 'strip')
    const warning = wrapper.find('.ui-field__warning').text()
    expect(warning).toContain('the site shows it up to 400\u00a0×\u00a0400 pixels')
    expect(warning).toContain('Choose a picture of at least 1200\u00a0×\u00a01200 pixels.')
  })

  it('takes the sizes of a block with a single picture field where the field has none of its own', async () => {
    serve(item('small', 800, 600))
    const wrapper = await mountField(media({}), 'small', { block: true, single: ['hero'] })
    expect(wrapper.find('.ui-field__warning').text()).toContain(sentence(800, 600))
  })

  it.each([
    ['a picture that is large enough', hero, item('big', 1920, 840), {}],
    [
      'a field without sizes in a block with several picture fields',
      media({}),
      item('small', 800, 600),
      { block: true, single: null },
    ],
    ['a field with the hint off', media({ imageSizes: ['hero'], sizeHint: false }), item('small', 800, 600), {}],
    ['an SVG', hero, item('drawing', 100, 100, { contentType: 'image/svg+xml' }), {}],
    ['a picture of unknown size', hero, item('unknown', null, null, { contentType: 'image/webp' }), {}],
    ['a viewer who may not change it', hero, item('small', 800, 600), { viewOnly: true }],
  ])('says nothing for %s', async (_case, field, stored, around) => {
    serve(stored)
    const wrapper = await mountField(field, stored.id, around)
    expect(wrapper.text()).not.toContain('resolution')
  })

  it('judges a portrait phone photo by the size it is shown in, right after an upload and after a reload', async () => {
    const upright = media({ imageSizes: ['column'] })
    measured.size = { width: 900, height: 1600 }
    serve(item('photo', null, null, { width: 1600, height: 900 }))
    const fresh = await mountField(upright, 'photo')
    expect(fresh.find('.ui-field__warning').text()).toContain('It is 900 pixels wide')

    measured.size = null
    serve(item('photo', 900, 1600, { width: 1600, height: 900 }))
    const reloaded = await mountField(upright, 'photo')
    expect(reloaded.find('.ui-field__warning').text()).toContain('It is 900 pixels wide')
  })

  it('reads an item again that an upload answered without its framing, so the hint does not wait for a reload', async () => {
    const { framing, variants, variantCounts, ...answer } = item('fresh', null, null)
    let asked = 0
    apiHandler.fn = () => {
      asked++
      return Promise.resolve({ items: [asked === 1 ? answer : item('fresh', 800, 600)], total: 1 })
    }
    schema.features = ['images']
    try {
      const wrapper = await mountField(hero, 'fresh')
      await vi.waitFor(() => expect(wrapper.find('.ui-field__warning').text()).toContain(sentence(800, 600)))
      expect(asked).toBe(2)
    } finally {
      schema.features = []
    }
  })

  it('marks in a list only the small picture, at its row, with no box at the field', async () => {
    serve(item('a', 1920, 840), item('small', 800, 600), item('c', 2000, 900))
    const wrapper = await mountField(media({ multiple: true, imageSizes: ['hero'] }), ['a', 'small', 'c'])
    const rows = wrapper.findAll('.ui-sort-row')
    expect(rows.map((row) => row.find('.ui-sort-row__warning').exists())).toEqual([false, true, false])
    expect(rows[1]!.find('.ui-sort-row__warning').text()).toContain(sentence(800, 600))
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.find('.ui-sort-row.is-warning').exists()).toBe(false)
  })
})
