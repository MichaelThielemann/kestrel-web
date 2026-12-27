import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import { registerFieldComponent } from '../utils/field-registry'
import { useBlockTree } from '../composables/useBlockTree'
import { useEditForm } from '../composables/useEditForm'
import BlockFields from './BlockFields.vue'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const tags: SerializedField = {
    type: 'tagList',
    storageType: 'json',
    required: false,
    unique: false,
    localized: false,
    label: 'Tags',
  }
  const body: SerializedField = { type: 'json', required: false, unique: false, localized: false, label: 'Body' }
  const base = {
    mode: 'multi',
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
  const taggedNotes: AdminSchema['collections'][number] = {
    ...base,
    name: 'taggedNotes',
    blocks: { enabled: false },
    editor: 'fields',
    fields: { tags },
    fieldLayout: [{ kind: 'row', fields: ['tags'], tracks: [1] }],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/taggedNotes/:id' },
      update: { method: 'PATCH', path: '/taggedNotes/:id' },
    },
  }
  const taggedPages: AdminSchema['collections'][number] = {
    ...base,
    name: 'taggedPages',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: { body },
    editorOwned: ['body'],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/taggedPages/:id' },
      update: { method: 'PATCH', path: '/taggedPages/:id' },
    },
  }
  const items: SerializedField = {
    type: 'repeater',
    required: false,
    unique: false,
    localized: false,
    label: 'Items',
    options: { fields: { tags: { type: 'tagList', storageType: 'json', required: false, unique: false } } },
  }
  const listNotes: AdminSchema['collections'][number] = {
    ...taggedNotes,
    name: 'listNotes',
    fields: { items },
    fieldLayout: [{ kind: 'row', fields: ['items'], tracks: [1] }],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/listNotes/:id' },
      update: { method: 'PATCH', path: '/listNotes/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [taggedNotes, taggedPages, listNotes],
    features: [],
    capabilities: {},
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const TagList = defineComponent({
  props: { modelValue: { type: Array, default: () => [] } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h('div', [
        h(
          'button',
          {
            type: 'button',
            class: 'tags-in-place',
            onClick: () => {
              props.modelValue.push('new')
            },
          },
          'Add in place',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'tags-assign',
            onClick: () => emit('update:modelValue', [...props.modelValue, 'new']),
          },
          'Add',
        ),
      ])
  },
})

const tagsBlock: SerializedBlock = {
  name: 'tagged',
  label: 'Tagged',
  fields: { tags: { type: 'tagList', storageType: 'json', required: false, unique: false } },
}

const listedBlock: SerializedBlock = {
  name: 'listed',
  label: 'Listed',
  fields: {
    items: {
      type: 'repeater',
      required: false,
      unique: false,
      options: { fields: { tags: { type: 'tagList', storageType: 'json', required: false, unique: false } } },
    },
  },
}

const unregisterAll: (() => void)[] = []
const warn = vi.spyOn(console, 'warn')
const error = vi.spyOn(console, 'error')

beforeEach(() => {
  registerFieldComponent('tagList', TagList)
  warn.mockImplementation(() => {})
  error.mockClear()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  warn.mockReset()
})

async function mountNote(
  collection = 'taggedNotes',
  stored: Record<string, unknown> = { tags: ['old'] },
): Promise<{ wrapper: VueWrapper; editor: () => EditorExpose }> {
  unregisterAll.push(
    registerEndpoint(`/api/admin/${collection}/n1`, {
      method: 'GET',
      handler: (): Document => ({ id: 'n1', ...stored, createdAt: 0, updatedAt: 0 }),
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'n1' } })
  return { wrapper, editor: () => boundaryCast<EditorExpose>(wrapper.vm, 'json') }
}

async function mountBlock(def: SerializedBlock = tagsBlock, props: Record<string, unknown> = { tags: ['old'] }) {
  unregisterAll.push(
    registerEndpoint('/api/admin/taggedPages/p1', {
      method: 'GET',
      handler: (): Document => ({ id: 'p1', body: [{ id: 'b1', type: def.name, props }], createdAt: 0, updatedAt: 0 }),
    }),
  )
  let form: ReturnType<typeof useEditForm> | null = null
  const Host = defineComponent({
    async setup() {
      const f = useEditForm({ collection: 'taggedPages', id: 'p1' })
      await f.ready
      form = f
      const content = computed<unknown[]>({
        get: () => boundaryCast<unknown[] | undefined>(f.values.body, 'json') ?? [],
        set: (v) => f.setField('body', v),
      })
      const tree = useBlockTree(
        content,
        computed(() => ({ [def.name]: def })),
        undefined,
        (v, coalesceAs) => f.setField('body', v, coalesceAs),
      )
      tree.select('b1')
      return () =>
        tree.selectedBlock.value
          ? h(BlockFields, {
              block: tree.selectedBlock.value,
              def,
              locale: 'en',
              onUpdate: (key: string, value: unknown) => tree.setProp('b1', key, value),
            })
          : h('div')
    },
  })
  const wrapper = await mountSuspended(Host)
  if (!form) throw new Error('the blocks form did not mount')
  return { wrapper, form: boundaryCast<ReturnType<typeof useEditForm>>(form, 'host') }
}

describe('a field that writes into the value it received', () => {
  it('leaves a page field unchanged and the form clean, and warns that the value is read-only', async () => {
    const { wrapper, editor } = await mountNote()

    await wrapper.get('.tags-in-place').trigger('click')

    expect(editor().values.tags).toEqual(['old'])
    expect(editor().dirty).toBe(false)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('target is readonly'), expect.anything())
    expect(error).not.toHaveBeenCalled()
  })

  it('leaves a block prop unchanged and the form clean, and warns that the value is read-only', async () => {
    const { wrapper, form } = await mountBlock()

    await wrapper.get('.tags-in-place').trigger('click')

    expect(form.values.body).toEqual([{ id: 'b1', type: 'tagged', props: { tags: ['old'] } }])
    expect(form.dirty.value).toBe(false)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('target is readonly'), expect.anything())
    expect(error).not.toHaveBeenCalled()
  })
})

describe('a field that writes through its model', () => {
  it('makes a page field dirty with one undo step', async () => {
    const { wrapper, editor } = await mountNote()

    await wrapper.get('.tags-assign').trigger('click')

    expect(editor().values.tags).toEqual(['old', 'new'])
    expect(editor().dirty).toBe(true)
    expect(editor().canUndo).toBe(true)
  })

  it('makes a block prop dirty with one undo step', async () => {
    const { wrapper, form } = await mountBlock()

    await wrapper.get('.tags-assign').trigger('click')

    expect(form.values.body).toEqual([{ id: 'b1', type: 'tagged', props: { tags: ['old', 'new'] } }])
    expect(form.dirty.value).toBe(true)
    expect(form.canUndo.value).toBe(true)
  })
})

describe('a sub-field of a repeater row that writes into the value it received', () => {
  it('in a page field, keeps the value its last assignment gave it and the undo steps that assignment made', async () => {
    const { wrapper, editor } = await mountNote('listNotes', { items: [{ tags: ['old'] }] })

    await wrapper.get('.tags-assign').trigger('click')
    expect(editor().values.items).toEqual([{ tags: ['old', 'new'] }])
    expect(editor().dirty).toBe(true)
    expect(editor().canUndo).toBe(true)

    await wrapper.get('.tags-in-place').trigger('click')

    expect(editor().values.items).toEqual([{ tags: ['old', 'new'] }])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('target is readonly'), expect.anything())
    expect(error).not.toHaveBeenCalled()
  })

  it('in a page field, leaves an unedited row unchanged and the form clean', async () => {
    const { wrapper, editor } = await mountNote('listNotes', { items: [{ tags: ['old'] }] })

    await wrapper.get('.tags-in-place').trigger('click')

    expect(editor().values.items).toEqual([{ tags: ['old'] }])
    expect(editor().dirty).toBe(false)
  })

  it('in a block prop, keeps the value its last assignment gave it', async () => {
    const { wrapper, form } = await mountBlock(listedBlock, { items: [{ tags: ['old'] }] })

    await wrapper.get('.tags-assign').trigger('click')
    expect(form.dirty.value).toBe(true)
    await wrapper.get('.tags-in-place').trigger('click')

    expect(form.values.body).toEqual([{ id: 'b1', type: 'listed', props: { items: [{ tags: ['old', 'new'] }] } }])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('target is readonly'), expect.anything())
  })
})
