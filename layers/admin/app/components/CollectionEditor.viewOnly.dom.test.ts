import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const bodyField: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const collection = (name: string, writable: boolean): AdminSchema['collections'][number] => ({
    name,
    mode: 'multi',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: {
      readAny: { method: 'GET', path: `/admin/${name}/:id` },
      ...(writable ? { update: { method: 'PATCH', path: `/${name}/:id` } } : {}),
    },
  })
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [collection('editablePages', true), collection('lockedPages', false)],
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

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

function storedPage(): Document {
  return {
    id: 'p1',
    title: 'Preise',
    body: [{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }],
    createdAt: 0,
    updatedAt: 0,
    _translations: { de: true },
  }
}

async function mountEditor(collection: string) {
  unregisterAll.push(registerEndpoint(`/api/admin/${collection}/p1`, { method: 'GET', handler: () => storedPage() }))
  return mountSuspended(CollectionEditor, { props: { collection, id: 'p1', actions: false } })
}

describe('the blocks editor without the update capability', () => {
  it('says that it is view only', async () => {
    const wrapper = await mountEditor('lockedPages')
    expect(wrapper.find('.editor__view-only').text()).toBe(en['editor.viewOnly'])
  })

  it('offers no way to add, move, copy or paste a block', async () => {
    const wrapper = await mountEditor('lockedPages')
    const tree = wrapper.get('.editor3__tree')
    expect(tree.find('.block-tree__node-label').exists()).toBe(true)
    const others = tree
      .findAll('button')
      .filter(
        (button) =>
          !['block-tree__node-label', 'block-tree__root', 'ui-field-help'].some((name) =>
            button.classes().includes(name),
          ),
      )
    expect(others.map((button) => button.classes().join('.'))).toEqual([])
    expect(tree.find('.block-tree__handle').exists()).toBe(false)
    expect(tree.find('.block-tree__gutter').exists()).toBe(true)
    expect(tree.find('.block-tree__add').exists()).toBe(false)
  })

  it('shows the page fields as selectable text without a required marker', async () => {
    const wrapper = await mountEditor('lockedPages')
    const input = wrapper.get('.editor3__fields input')
    expect(input.attributes('readonly')).toBeDefined()
    expect(input.attributes('disabled')).toBeUndefined()
    expect(input.attributes('required')).toBeUndefined()
    expect(wrapper.find('.editor3__fields .ui-field__required').exists()).toBe(false)
  })
})

describe('the blocks editor with the update capability', () => {
  it('carries no view-only note and offers the block controls', async () => {
    const wrapper = await mountEditor('editablePages')
    expect(wrapper.find('.editor__view-only').exists()).toBe(false)
    expect(wrapper.get('.editor3__tree .block-tree__add-btn').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('.editor3__fields input').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('.editor3__fields input').attributes('readonly')).toBeUndefined()
    expect(wrapper.find('.editor3__fields .ui-field__required').exists()).toBe(true)
    expect(wrapper.find('.editor3__tree .block-tree__handle').exists()).toBe(true)
  })
})
