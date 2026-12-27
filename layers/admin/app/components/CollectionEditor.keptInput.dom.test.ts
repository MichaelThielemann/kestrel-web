import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import CollectionEditor from './CollectionEditor.vue'

const { schema, panel } = vi.hoisted(() => {
  const rowFields: Record<string, SerializedField> = {
    note: { type: 'text', required: false, unique: false, localized: false, label: 'Note' },
    timed: { type: 'boolean', required: false, unique: false, localized: false, label: 'Timed' },
    at: {
      type: 'time',
      required: false,
      unique: false,
      localized: false,
      label: 'At',
      condition: { field: 'timed', op: { ne: false } },
    },
  }
  const slots: SerializedField = {
    type: 'repeater',
    required: false,
    unique: false,
    localized: false,
    label: 'Slots',
    options: { fields: rowFields },
  }
  const panel: SerializedBlock = {
    name: 'panel',
    label: 'Panel',
    fields: {
      withTime: { type: 'boolean', required: false, unique: false, localized: false, label: 'With time' },
      opens: {
        type: 'time',
        required: false,
        unique: false,
        localized: false,
        label: 'Opens',
        condition: { field: 'withTime', op: { ne: false } },
      },
      slots: { ...slots, condition: { field: 'withTime', op: { ne: false } } },
    },
  }
  const shared = {
    mode: 'single',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    nav: true,
    placement: 'rail',
  } as const
  const flat: AdminSchema['collections'][number] = {
    ...shared,
    name: 'keptFlat',
    blocks: { enabled: false },
    editor: 'fields',
    fields: { slots },
    fieldLayout: [{ kind: 'row', fields: ['slots'], tracks: [1] }],
    editorOwned: [],
    capabilities: { get: { method: 'GET', path: '/keptFlat' }, set: { method: 'PUT', path: '/keptFlat' } },
  }
  const paged: AdminSchema['collections'][number] = {
    ...shared,
    name: 'keptBlocks',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: { body: { type: 'json', required: false, unique: false, localized: false, label: 'Body' } },
    fieldLayout: [],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: '/keptBlocks' },
      getAny: { method: 'GET', path: '/admin/keptBlocks' },
      set: { method: 'PUT', path: '/keptBlocks' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [flat, paged],
    features: [],
    capabilities: {},
  }
  return { schema, panel }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [panel] }))

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
})

const unregisterAll: (() => void)[] = []
const mounted: { unmount: () => void }[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  unregisterAll.splice(0).forEach((unregister) => unregister())
  document.body.innerHTML = ''
})

const twoRows = () => [
  { note: 'one', timed: true, at: '' },
  { note: 'two', timed: true, at: '' },
]
const body = () => [
  { id: 'b1', type: 'panel', props: { withTime: true, opens: '', slots: twoRows() } },
  { id: 'b2', type: 'panel', props: { withTime: false, opens: '', slots: [] } },
]

async function mount(collection: 'keptFlat' | 'keptBlocks') {
  const stored = collection === 'keptFlat' ? { slots: twoRows() } : { body: body() }
  const saved: Record<string, unknown>[] = []
  unregisterAll.push(
    registerEndpoint(collection === 'keptFlat' ? '/api/keptFlat' : '/api/admin/keptBlocks', {
      method: 'GET',
      handler: (): Document => ({ id: 'single', ...stored, createdAt: 0, updatedAt: 1 }),
    }),
    registerEndpoint(`/api/${collection}`, {
      method: 'PUT',
      handler: async (event) => {
        saved.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
        return { id: 'single', ...stored, createdAt: 0, updatedAt: 2, ...saved.at(-1) }
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection, id: 'single' },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await vi.waitFor(() =>
    expect(
      wrapper
        .find(collection === 'keptFlat' ? '.ui-repeater__row' : '[data-block-id="b2"] .block-tree__node-label')
        .exists(),
    ).toBe(true),
  )
  return { wrapper, saved }
}

type Editor = Awaited<ReturnType<typeof mount>>['wrapper']

const rows = (wrapper: Editor) => wrapper.findAll('.ui-repeater__row')
const timeOf = (wrapper: Editor, row: number) =>
  boundaryCast<HTMLInputElement>(
    rows(wrapper)[row]!.get('[data-field-key="at"] input:not([type=hidden])').element,
    'dom',
  )

async function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new FocusEvent('blur'))
  await nextTick()
}

async function select(wrapper: Editor, block: 'b1' | 'b2') {
  await wrapper.get(`[data-block-id="${block}"] .block-tree__node-label`).trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.find(`[data-history-panel="${block}"] [data-field-key="withTime"]`).exists()).toBe(true),
  )
}

async function press(wrapper: Editor, label: string) {
  await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
  await nextTick()
  await nextTick()
}

async function switchOff(within: { findAll: Editor['findAll'] }, field: string) {
  await within
    .findAll(`[data-field-key="${field}"] button`)
    .find((button) => button.text() === en['field.boolean.no'])!
    .trigger('click')
  await nextTick()
  await nextTick()
}

async function expectSaves(wrapper: Editor, saved: unknown[]) {
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(saved).toHaveLength(1))
}

async function expectRefused(wrapper: Editor, saved: unknown[]) {
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.find('.editor__error-text, .ui-field__error').exists()).toBe(true))
  expect(saved).toHaveLength(0)
}

describe('input that is no value yet, in a row or field that is gone', () => {
  it('goes with a removed row of the page', async () => {
    const { wrapper, saved } = await mount('keptFlat')
    await type(timeOf(wrapper, 1), '25:99')

    await press(wrapper, 'Row 2, two, delete')

    await expectSaves(wrapper, saved)
  })

  it('goes with a removed row of a block', async () => {
    const { wrapper, saved } = await mount('keptBlocks')
    await select(wrapper, 'b1')
    await type(timeOf(wrapper, 1), '25:99')

    await press(wrapper, 'Row 2, two, delete')

    await expectSaves(wrapper, saved)
  })

  it('goes with a field of a block that its condition hides', async () => {
    const { wrapper, saved } = await mount('keptBlocks')
    await select(wrapper, 'b1')
    await type(
      boundaryCast<HTMLInputElement>(wrapper.get('[data-field-key="opens"] input:not([type=hidden])').element, 'dom'),
      '25:99',
    )

    await switchOff(wrapper, 'withTime')

    await expectSaves(wrapper, saved)
  })

  it('goes with a list of a block that its condition hides', async () => {
    const { wrapper, saved } = await mount('keptBlocks')
    await select(wrapper, 'b1')
    await type(timeOf(wrapper, 0), '25:99')

    await switchOff(wrapper, 'withTime')

    await expectSaves(wrapper, saved)
  })

  it('goes with a field of a row that its condition hides', async () => {
    const { wrapper, saved } = await mount('keptFlat')
    await type(timeOf(wrapper, 0), '25:99')

    await switchOff(rows(wrapper)[0]!, 'timed')

    await expectSaves(wrapper, saved)
  })

  it('goes with a row that an undo takes away while another block is shown', async () => {
    const { wrapper } = await mount('keptBlocks')
    await select(wrapper, 'b1')
    await press(wrapper, 'Row 2, two, duplicate')
    await type(timeOf(wrapper, 2), '25:99')
    await select(wrapper, 'b2')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    await nextTick()
    await nextTick()
    expect(boundaryCast<{ dirty: boolean }>(wrapper.vm, 'host').dirty).toBe(false)
  })

  it('stays with its row when the rows move', async () => {
    const { wrapper, saved } = await mount('keptBlocks')
    await select(wrapper, 'b1')
    await type(timeOf(wrapper, 1), '25:99')

    await press(wrapper, 'Row 2, two, move up')
    await select(wrapper, 'b2')
    await select(wrapper, 'b1')

    expect(timeOf(wrapper, 0).value).toBe('25:99')
    expect(timeOf(wrapper, 1).value).toBe('')
    await expectRefused(wrapper, saved)
  })

  it('stays with its row when that row is duplicated', async () => {
    const { wrapper, saved } = await mount('keptBlocks')
    await select(wrapper, 'b1')
    await type(timeOf(wrapper, 0), '25:99')

    await press(wrapper, 'Row 1, one, duplicate')
    await select(wrapper, 'b2')
    await select(wrapper, 'b1')

    expect(rows(wrapper).map((_, i) => timeOf(wrapper, i).value)).toEqual(['25:99', '', ''])
    await expectRefused(wrapper, saved)
  })
})
