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
  const single = (name: string, options: { hideable: boolean; set: boolean }): AdminSchema['collections'][number] => ({
    name,
    mode: 'single',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true, ...(options.hideable ? { hideable: true } : {}) },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: `/${name}` },
      getAny: { method: 'GET', path: `/admin/${name}` },
      ...(options.set ? { set: { method: 'PUT', path: `/${name}` } } : {}),
    },
  })
  const pages: AdminSchema['collections'][number] = {
    ...single('hidePages', { hideable: true, set: false }),
    mode: 'multi',
    capabilities: {
      readAny: { method: 'GET', path: '/admin/hidePages/:id' },
      update: { method: 'PATCH', path: '/hidePages/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      single('hideHome', { hideable: true, set: true }),
      single('fixedHome', { hideable: false, set: true }),
      single('readHome', { hideable: true, set: false }),
      pages,
    ],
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

let phone = false
const queries: FakeQuery[] = []

class FakeQuery extends EventTarget {
  onchange = null
  constructor(readonly media: string) {
    super()
  }

  get matches(): boolean {
    return phone && this.media.includes('max-width: 640px')
  }

  addListener(): void {}
  removeListener(): void {}
}

beforeEach(() => {
  phone = false
  queries.length = 0
  window.matchMedia = (media: string) => {
    const query = new FakeQuery(media)
    queries.push(query)
    return query
  }
})

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

const first = { id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }
const second = { id: 'b2', type: 'hero', props: { heading: 'Zweiter' } }

function stored(body: unknown[]): Document {
  return { id: 'single', title: 'Start', body, createdAt: 0, updatedAt: 0, _translations: { de: true } }
}

async function mountSingle(collection: string, body: unknown[] = [first, second]) {
  unregisterAll.push(registerEndpoint(`/api/admin/${collection}`, { method: 'GET', handler: () => stored(body) }))
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection, id: 'single', actions: false },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(wrapper.find('[data-block-id="b1"] .block-tree__node-label').exists()).toBe(true))
  return wrapper
}

const order = (wrapper: Awaited<ReturnType<typeof mountSingle>>) =>
  wrapper.findAll('.editor3__tree [data-block-id]').map((node) => node.attributes('data-block-id'))
const visible = (wrapper: Awaited<ReturnType<typeof mountSingle>>, selector: string) =>
  !(wrapper.get(selector).attributes('style') ?? '').includes('display: none')

describe('block editor panels', () => {
  it('names the selected block in the inspector and moves, duplicates and removes it from there', async () => {
    const wrapper = await mountSingle('hideHome')
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    const toolbar = wrapper.get('.block-fields-toolbar')
    expect(toolbar.attributes('role')).toBe('toolbar')
    expect(toolbar.get(`[aria-label="${en['blocks.inspectorUp']}"]`).attributes('aria-disabled')).toBe('true')
    expect(toolbar.get(`[aria-label="${en['blocks.inspectorUp']}"]`).attributes('disabled')).toBeUndefined()

    await toolbar.get(`[aria-label="${en['blocks.inspectorDown']}"]`).trigger('click')
    expect(order(wrapper)).toEqual(['b2', 'b1'])

    await wrapper.get(`.block-fields-toolbar [aria-label="${en['blocks.inspectorDuplicate']}"]`).trigger('click')
    expect(order(wrapper)).toHaveLength(3)

    const remove = wrapper
      .findAll('.block-fields-toolbar button')
      .find((button) => button.text() === en['blocks.menuRemove'])
    await remove!.trigger('click')
    expect(order(wrapper)).toHaveLength(2)
  })

  it('keeps the focus on an inspector arrow at the end and takes it off delete after a removal', async () => {
    const wrapper = await mountSingle('hideHome')
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    const down = wrapper.get(`.block-fields-toolbar [aria-label="${en['blocks.inspectorDown']}"]`)
    const arrow = down.element
    if (arrow instanceof HTMLElement) arrow.focus()
    await down.trigger('click')
    await down.trigger('click')
    expect(order(wrapper)).toEqual(['b2', 'b1'])
    expect(document.activeElement).toBe(arrow)

    const remove = wrapper
      .findAll('.block-fields-toolbar button')
      .find((button) => button.text() === en['blocks.menuRemove'])!
    const button = remove.element
    if (button instanceof HTMLElement) button.focus()
    await remove.trigger('click')
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(wrapper.get('[data-block-id="b2"] .block-tree__node-label').element),
    )
    wrapper.unmount()
  })

  it('offers no block actions in the inspector to a reader who may not write', async () => {
    const wrapper = await mountSingle('readHome')
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    expect(wrapper.find('.block-fields__title').exists()).toBe(true)
    expect(wrapper.find('.block-fields-toolbar').exists()).toBe(false)
  })

  it('shows the visibility of a block as read-only text to a reader who may not write', async () => {
    const wrapper = await mountSingle('readHome')
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    expect(wrapper.find(`.block-fields button[aria-label="${en['blocks.inspectorHide']}"]`).exists()).toBe(false)
    const shown = wrapper
      .findAll('.block-fields input[readonly]')
      .map((input) => (input.element instanceof HTMLInputElement ? input.element.value : ''))
    expect(shown).toContain(en['switch.on'])
  })

  it('shows structure and fields side by side without a switch on a wide viewport', async () => {
    const wrapper = await mountSingle('hideHome')
    expect(wrapper.find('.editor3__switch').exists()).toBe(false)
    expect(visible(wrapper, '.editor3__tree')).toBe(true)
    expect(visible(wrapper, '.editor3__fields')).toBe(true)
  })

  it('shows the structure first on a phone and opens the fields, focused on their heading, when a block is chosen', async () => {
    phone = true
    const wrapper = await mountSingle('hideHome')
    await vi.waitFor(() => expect(wrapper.find('.editor3__switch').exists()).toBe(true))
    expect(visible(wrapper, '.editor3__tree')).toBe(true)
    expect(visible(wrapper, '.editor3__fields')).toBe(false)

    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    expect(visible(wrapper, '.editor3__fields')).toBe(true)
    expect(visible(wrapper, '.editor3__tree')).toBe(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.block-fields__title').element))

    const back = wrapper
      .findAll('.editor3__switch button')
      .find((button) => button.text() === en['blocks.viewStructure'])
    await back!.trigger('click')
    expect(visible(wrapper, '.editor3__tree')).toBe(true)
    expect(visible(wrapper, '.editor3__fields')).toBe(false)
  })

  it('labels the fields view of a reader who may not write as fields, not as editing', async () => {
    phone = true
    const wrapper = await mountSingle('readHome')
    await vi.waitFor(() => expect(wrapper.find('.editor3__switch').exists()).toBe(true))
    expect(wrapper.findAll('.editor3__switch button').map((button) => button.text())).toEqual([
      en['blocks.viewStructure'],
      en['blocks.viewFieldsReadOnly'],
    ])
  })

  it('keeps the fields of the selected block in view when the viewport narrows to phone width', async () => {
    const wrapper = await mountSingle('hideHome')
    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    phone = true
    queries.forEach((query) => query.dispatchEvent(new Event('change')))
    await vi.waitFor(() => expect(wrapper.find('.editor3__switch').exists()).toBe(true))
    expect(visible(wrapper, '.editor3__fields')).toBe(true)
    expect(visible(wrapper, '.editor3__tree')).toBe(false)
  })
})
