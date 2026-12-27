import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import CollectionEditor from './CollectionEditor.vue'

const { schema, offer } = vi.hoisted(() => {
  const fields: Record<string, SerializedField> = {
    kind: { type: 'text', required: false, unique: false, localized: false, label: 'Kind' },
    code: {
      type: 'text',
      required: true,
      unique: false,
      localized: false,
      label: 'Code',
      condition: { field: 'kind', is: 'shop' },
    },
  }
  const offer: SerializedBlock = { name: 'offer', label: 'Offer', fields }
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
    name: 'hiddenRows',
    blocks: { enabled: false },
    editor: 'fields',
    fields: {
      slots: {
        type: 'repeater',
        required: false,
        unique: false,
        localized: false,
        label: 'Slots',
        options: { fields },
      },
    },
    fieldLayout: [{ kind: 'row', fields: ['slots'], tracks: [1] }],
    editorOwned: [],
    capabilities: { get: { method: 'GET', path: '/hiddenRows' }, set: { method: 'PUT', path: '/hiddenRows' } },
  }
  const paged: AdminSchema['collections'][number] = {
    ...shared,
    name: 'hiddenBlocks',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: { body: { type: 'json', required: false, unique: false, localized: false, label: 'Body' } },
    fieldLayout: [],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: '/hiddenBlocks' },
      getAny: { method: 'GET', path: '/admin/hiddenBlocks' },
      set: { method: 'PUT', path: '/hiddenBlocks' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [flat, paged],
    features: [],
    capabilities: {},
  }
  return { schema, offer }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [offer] }))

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

async function refusedSave(collection: 'hiddenRows' | 'hiddenBlocks', path: string) {
  const stored = collection === 'hiddenRows' ? { slots: [{}] } : { body: [{ id: 'b1', type: 'offer', props: {} }] }
  unregisterAll.push(
    registerEndpoint(collection === 'hiddenRows' ? '/api/hiddenRows' : '/api/admin/hiddenBlocks', {
      method: 'GET',
      handler: (): Document => ({ id: 'single', ...stored, createdAt: 0, updatedAt: 1 }),
    }),
    registerEndpoint(`/api/${collection}`, {
      method: 'PUT',
      handler: (event) => {
        setResponseStatus(event, 422)
        return {
          error: 'incomplete',
          code: 'VALIDATION',
          details: { reason: 'incomplete', gaps: [{ paths: [path], total: 1 }], total: 1 },
        }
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
        .find(collection === 'hiddenRows' ? '.ui-repeater__row' : '[data-block-id="b1"] .block-tree__node-label')
        .exists(),
    ).toBe(true),
  )
  if (collection === 'hiddenBlocks') await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="kind"] input').exists()).toBe(true))
  expect(wrapper.find('[data-field-key="code"]').exists()).toBe(false)
  await wrapper.get('[data-field-key="kind"] input').setValue('other')
  await wrapper.get('form').trigger('submit')
  return wrapper
}

describe('CollectionEditor and a server refusal for a field a condition hides', () => {
  it.each([
    ['a row', 'hiddenRows', '/slots/0/code', 'Slots › Row 1 › Code (hidden, depends on Kind)'],
    ['a block', 'hiddenBlocks', '/body/0/props/code', 'Offer (position 1) › Code (hidden, depends on Kind)'],
  ] as const)('names the field of %s and what hides it', async (_name, collection, path, place) => {
    const wrapper = await refusedSave(collection, path)

    await vi.waitFor(() =>
      expect(wrapper.find('.editor__error .ui-message-lines__message').text()).toContain(en['gaps.emptyList_one']),
    )
    expect(wrapper.findAll('.editor__error li').map((line) => line.text())).toEqual([place])
    expect(wrapper.get('.editor__error').text()).toContain(interpolate(en['gaps.fix.hidden'], { fields: 'Kind' }))
  })
})
