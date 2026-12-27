import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import EditorMissingNotice from './EditorMissingNotice.vue'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const panels = field('repeater', {
  label: 'Panels',
  options: {
    fields: {
      picture: field('media', { label: 'Picture' }),
      office: field('relation', { label: 'Office', relation: { collection: 'offices', many: false } }),
    },
  },
})

const hero = { name: 'hero', label: 'Hero', fields: { image: field('media', { label: 'Image' }) } }
vi.mock('#kestrel-admin/composables/useBlocks', () => ({
  useBlocks: () => ({ blocks: { value: [hero] }, load: () => [hero] }),
}))

const { stored, routes, asked } = vi.hoisted(() => ({
  stored: { library: new Set<string>(), trash: new Set<string>(), offices: new Set<string>(), failing: false },
  routes: { names: ['listMedia', 'listMediaTrash'] },
  asked: [] as string[],
}))

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() =>
    boundaryCast<AdminSchema>(
      {
        locales: { all: ['en'], primary: 'en', prefixPrimary: false },
        features: [],
        mediaTrash: true,
        capabilities: Object.fromEntries(
          routes.names.map((name) => [
            name,
            { method: 'GET', path: name === 'listMedia' ? '/admin/media' : '/admin/media/trash' },
          ]),
        ),
        collections: [
          {
            name: 'offices',
            mode: 'multi',
            fields: {},
            capabilities: { readAny: { method: 'GET', path: '/admin/offices/:id' } },
          },
        ],
      },
      'json',
    ),
  ),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (route: { path: string }, options?: { query?: { ids?: string; limit?: number; offset?: number } }) => {
    asked.push(route.path)
    if (stored.failing) return Promise.reject(new ApiError(500, 'INTERNAL', 'no answer', false))
    if (route.path === '/admin/media') {
      const items = (options?.query?.ids ?? '')
        .split(',')
        .filter((id) => stored.library.has(id))
        .map((id) => ({ id, filename: `${id}.png`, contentType: 'image/png' }))
      return Promise.resolve({ items, total: items.length })
    }
    if (route.path === '/admin/media/trash') {
      const from = options?.query?.offset ?? 0
      return Promise.resolve({
        items: [...stored.trash]
          .slice(from, from + (options?.query?.limit ?? 100))
          .map((id) => ({ id, filename: `${id}.png` })),
        total: stored.trash.size,
      })
    }
    const id = route.path.split('/').at(-1) ?? ''
    return stored.offices.has(id)
      ? Promise.resolve({ id })
      : Promise.reject(new ApiError(404, 'NOT_FOUND', 'not found', false))
  },
)

interface Opened {
  fields?: Record<string, SerializedField>
  order?: string[]
  unshown?: string[]
  written?: string[]
  blocksField?: string
  replaced?: Record<string, unknown>
  namedInRefusal?: string[]
}

async function opened(
  values: Record<string, unknown>,
  {
    fields = { panels },
    order,
    unshown = [],
    written = [],
    blocksField = '',
    replaced = {},
    namedInRefusal = [],
  }: Opened = {},
) {
  const context = boundaryCast<EditorFormContext>(
    {
      fields: ref(fields),
      values,
      errors: reactive({}),
      baselineGeneration: ref(0),
      blocksField: computed(() => blocksField),
      writtenKeys: computed(() => written),
      keepsMissing: (name: string, id: string) => replaced[name] === id,
      placeSchema: () => ({ fields, blocks: [hero], ...(order ? { order } : {}) }),
    },
    'host',
  )
  const wrapper = await mountSuspended(EditorMissingNotice, {
    props: { namedInRefusal, unshown, limits: [] },
    global: { provide: { [editorFormContextKey]: context } },
  })
  await flushPromises()
  return wrapper
}

async function mounted(rows: Record<string, unknown>[]) {
  const values = reactive<Record<string, unknown>>({ panels: rows })
  return { wrapper: await opened(values), values }
}

const linksOf = (wrapper: Awaited<ReturnType<typeof opened>>) =>
  wrapper.findAll('a.ui-place-link').map((link) => link.text())
const leadOf = (wrapper: Awaited<ReturnType<typeof opened>>) => wrapper.get('.editor__limits-lead').text()

describe('EditorMissingNotice', () => {
  beforeEach(() => {
    stored.library = new Set(['here'])
    stored.trash = new Set(['trashed'])
    stored.offices = new Set(['open'])
    stored.failing = false
    routes.names = ['listMedia', 'listMediaTrash']
    asked.length = 0
  })

  it('names each place whose file or entry does not exist, says what a save does and leads there', async () => {
    const { wrapper } = await mounted([
      { picture: 'here', office: 'open' },
      { picture: 'gone', office: 'closed' },
    ])
    expect(wrapper.findAll('a.ui-place-link').map((link) => link.text())).toEqual([
      'Panels › Row 2 › Picture',
      'Panels › Row 2 › Office',
    ])
    expect(leadOf(wrapper)).toBe(
      interpolate(en['editor.missing.lead_other'], { count: 2, target: en['editor.missing.target.any'] }),
    )
    expect(wrapper.get('.fix-line').text()).toContain(en['editor.missing.fix.any'])
    await wrapper.findAll('a.ui-place-link')[1]?.trigger('click')
    expect(wrapper.emitted('jump')).toMatchObject([[{ pointer: '/panels/1/office' }]])
    wrapper.unmount()
  })

  it('lists one place per line', async () => {
    const { wrapper } = await mounted([{ picture: 'gone' }, { picture: 'gone' }])
    expect(linksOf(wrapper)).toHaveLength(2)
    expect(wrapper.get('.ui-place-list').classes()).not.toContain('ui-place-list--names')
    wrapper.unmount()
  })

  it('names the places in the order of the form, blocks last, however the fields are declared', async () => {
    const wrapper = await opened(
      reactive({
        body: [{ id: 'h1', type: 'hero', props: { image: 'gone' } }],
        photo: 'gone',
        office: 'closed',
        panels: [{ office: 'closed' }],
      }),
      {
        fields: {
          body: field('blocks', { label: 'Body' }),
          photo: field('media', { label: 'Photo' }),
          office: field('relation', { label: 'Office', relation: { collection: 'offices', many: false } }),
          panels,
        },
        order: ['panels', 'office', 'photo'],
        blocksField: 'body',
      },
    )
    expect(linksOf(wrapper)).toEqual(['Panels › Row 1 › Office', 'Office', 'Photo', 'Hero (position 1) › Image'])
    wrapper.unmount()
  })

  it('goes once the place holds another file, and says so', async () => {
    const { wrapper, values } = await mounted([{ picture: 'gone' }])
    expect(leadOf(wrapper)).toBe(
      interpolate(en['editor.missing.lead_one'], { count: 1, target: en['editor.missing.target.file'] }),
    )
    expect(wrapper.get('.fix-line').text()).toContain(en['editor.missing.fix.file'])
    values.panels = [{ picture: 'here' }]
    await flushPromises()
    expect(wrapper.find('.editor__limits-alert').exists()).toBe(false)
    expect(wrapper.text()).toBe(en['editor.missing.cleared'])
    wrapper.unmount()
  })

  it('says nothing about a file in the trash, nor where the lookup fails or the account may not list files or the trash', async () => {
    const trashed = await mounted([{ picture: 'trashed' }])
    expect(trashed.wrapper.text()).toBe('')
    trashed.wrapper.unmount()

    vi.spyOn(console, 'error').mockImplementation(() => {})
    stored.failing = true
    const failed = await mounted([{ picture: 'gone', office: 'closed' }])
    expect(failed.wrapper.text()).toBe('')
    failed.wrapper.unmount()

    stored.failing = false
    for (const names of [[], ['listMedia']]) {
      routes.names = names
      asked.length = 0
      const barred = await mounted([{ picture: 'trashed' }])
      expect(barred.wrapper.text()).toBe('')
      expect(asked).toEqual([])
      barred.wrapper.unmount()
    }
  })

  it('names them in the fields of the document and in blocks too, and leads to the file in a list', async () => {
    const fields = {
      gallery: field('media', { label: 'Gallery', options: { multiple: true } }),
      office: field('relation', { label: 'Office', single: true, relation: { collection: 'offices', many: false } }),
      body: field('blocks'),
    }
    const wrapper = await opened(
      {
        gallery: ['here', 'gone', 'gone too'],
        office: 'closed',
        body: [{ id: 'b1', type: 'hero', props: { image: 'gone' } }],
      },
      { fields, blocksField: 'body', written: ['gallery', 'body'] },
    )
    expect(linksOf(wrapper)).toEqual(['Gallery', 'Office', 'Hero (position 1) › Image'])
    expect(leadOf(wrapper)).toBe(
      interpolate(en['editor.missing.lead_other'], { count: 3, target: en['editor.missing.target.any'] }),
    )
    for (const link of wrapper.findAll('a.ui-place-link')) await link.trigger('click')
    expect(wrapper.emitted('jump')).toMatchObject([
      [{ pointer: '/gallery/1' }],
      [{ pointer: '/office' }],
      [{ pointer: '/body/0/props/image' }],
    ])
    wrapper.unmount()
  })

  it('leaves a reference the form does not show to the notice that empties it, and leads to the others', async () => {
    const office = (label: string) =>
      field('relation', { label, single: true, relation: { collection: 'offices', many: false } })
    const wrapper = await opened(
      { office: 'closed', contact: 'closed too' },
      {
        fields: { office: office('Office'), contact: office('Contact') },
        unshown: ['contact'],
        written: ['office', 'contact'],
      },
    )
    expect(linksOf(wrapper)).toEqual(['Office'])
    expect(leadOf(wrapper)).toBe(
      interpolate(en['editor.missing.refused_one'], { count: 1, target: en['editor.missing.target.entry'] }),
    )
    expect(wrapper.get('.editor__unshown').text()).toContain(`Contact: ${en['field.relation.missing']}`)
    expect(wrapper.get('.editor__unshown button').text()).toBe(
      interpolate(en['editor.unshown.empty'], { field: 'Contact' }),
    )
    wrapper.unmount()
  })

  it('says that the save is refused, and only where, once it carries a field of the document that points at a missing entry', async () => {
    const office = field('relation', {
      label: 'Office',
      single: true,
      relation: { collection: 'offices', many: false },
    })
    const wrapper = await opened(
      { office: 'closed', panels: [{ picture: 'gone' }] },
      { fields: { office, panels }, written: ['office', 'panels'] },
    )
    expect(linksOf(wrapper)).toEqual(['Office'])
    expect(leadOf(wrapper)).toBe(
      interpolate(en['editor.missing.refused_one'], { count: 1, target: en['editor.missing.target.entry'] }),
    )
    expect(wrapper.get('.fix-line').text()).toContain(en['editor.missing.fix.entry'])
    wrapper.unmount()
  })

  it('says that the reference stays where the entry on the server holds it already, whatever else the save carries', async () => {
    const office = field('relation', {
      label: 'Office',
      single: true,
      relation: { collection: 'offices', many: false },
    })
    const wrapper = await opened(
      { office: 'closed' },
      { fields: { office }, written: ['office'], replaced: { office: 'closed' } },
    )
    expect(leadOf(wrapper)).toBe(
      interpolate(en['editor.missing.lead_one'], { count: 1, target: en['editor.missing.target.entry'] }),
    )
    wrapper.unmount()
  })

  it('leaves the places to the refusal of a save that names them, and does not call them settled', async () => {
    const office = field('relation', {
      label: 'Office',
      single: true,
      relation: { collection: 'offices', many: false },
    })
    const values = { office: 'closed', panels: [{ picture: 'gone' }] }
    const beside = await opened(values, {
      fields: { office, panels },
      written: ['office'],
      namedInRefusal: ['/office'],
    })
    expect(linksOf(beside)).toEqual(['Panels › Row 1 › Picture'])
    expect(leadOf(beside)).toBe(
      interpolate(en['editor.missing.lead_one'], { count: 1, target: en['editor.missing.target.file'] }),
    )
    beside.unmount()

    const alone = await opened({ office: 'closed' }, { fields: { office }, written: ['office'], namedInRefusal: [] })
    expect(linksOf(alone)).toEqual(['Office'])
    await alone.setProps({ namedInRefusal: ['/office'] })
    expect(alone.text()).toBe('')
    alone.unmount()
  })

  it('keeps a missing file whose field has the name of one the refusal names, and one that leads to the same place', async () => {
    const hidden = (label: string) => field('media', { label, condition: { field: 'kind', is: 'image' } })
    const fields = {
      kind: field('text', { label: 'Kind' }),
      cover: hidden('Picture'),
      teaser: hidden('Picture'),
      logo: hidden('Logo'),
    }
    const wrapper = await opened(
      { kind: 'text', cover: 'gone', teaser: 'gone', logo: 'gone' },
      { fields, namedInRefusal: ['/cover'] },
    )
    expect(linksOf(wrapper)).toEqual(['Picture (hidden, depends on Kind)', 'Logo (hidden, depends on Kind)'])
    wrapper.unmount()
  })

  it('names a field a condition hides and leads to the field of its row that decides on it', async () => {
    const shown = field('repeater', {
      label: 'Panels',
      options: {
        fields: {
          kind: field('text', { label: 'Kind' }),
          picture: field('media', { label: 'Picture', condition: { field: 'kind', is: 'image' } }),
        },
      },
    })
    const wrapper = await opened(
      { panels: [{ kind: 'image' }, { kind: 'text', picture: 'gone' }] },
      { fields: { panels: shown } },
    )
    expect(linksOf(wrapper)).toEqual(['Panels › Row 2 › Picture (hidden, depends on Kind)'])
    expect(wrapper.get('.fix-line').text()).toContain(interpolate(en['editor.places.fix.hidden'], { fields: '“Kind”' }))
    await wrapper.get('a.ui-place-link').trigger('click')
    expect(wrapper.emitted('jump')).toMatchObject([[{ pointer: '/panels/1/kind' }]])
    wrapper.unmount()
  })

  it('says nothing about a file that may lie in the part of a long trash that is not read', async () => {
    const filled = (count: number) => new Set(Array.from({ length: count }, (_, index) => `trashed-${index}`))
    stored.trash = filled(1001)
    const long = await mounted([{ picture: 'trashed-1000' }, { picture: 'gone' }])
    expect(long.wrapper.text()).toBe('')
    long.wrapper.unmount()

    stored.trash = filled(1000)
    const read = await mounted([{ picture: 'trashed-999' }, { picture: 'gone' }])
    expect(linksOf(read.wrapper)).toEqual(['Panels › Row 2 › Picture'])
    read.wrapper.unmount()
  })
})
