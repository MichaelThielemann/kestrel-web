import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import Repeater from './Repeater.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { listMedia: { method: 'GET', path: '/media' } },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const field: FieldDef = { type: 'repeater', options: { fields: { label: { type: 'text' }, image: { type: 'media' } } } }
const ids = Array.from({ length: 30 }, (_, i) => `m${i}`)
const value = ids.map((id, i) => ({ label: `Row ${i + 1}`, image: id }))
const mount = () =>
  mountSuspended(Repeater, {
    attachTo: document.body,
    props: { field, name: 'Items', fieldKey: 'items', locale: 'en', modelValue: value },
  })

describe('Repeater headers of a long list', () => {
  const asked: string[] = []
  let unregister: () => void = () => {}

  beforeEach(async () => {
    await useSchema().load()
    unregister = registerEndpoint('/api/media', {
      method: 'GET',
      handler: (event) => {
        const wanted = String(getQuery(event).ids)
        asked.push(wanted)
        const items = wanted.split(',').map((id) => ({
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
          width: 4,
          height: 4,
          alt: null,
          title: null,
          description: null,
          variants: [],
          variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
          focus: null,
          framing: { focus: null, crops: {}, width: 4, height: 4, ratios: [] },
        }))
        return { items, total: items.length }
      },
    })
  })

  afterEach(() => {
    unregister()
    asked.length = 0
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('look up the file names of all rows at once', async () => {
    const wrapper = await mount()
    await vi.waitFor(() =>
      expect(wrapper.findAll('.ui-repeater__summary').map((summary) => summary.text())).toEqual(
        ids.map((id) => `${id}.jpg`),
      ),
    )
    await flushPromises()
    const ofTheHeaders = asked.filter((wanted) => wanted.includes(','))
    expect(ofTheHeaders).toHaveLength(1)
    expect(asked.length - ofTheHeaders.length).toBeLessThanOrEqual(ids.length)
    wrapper.unmount()
  })

  it('watch no header for its size', async () => {
    const watched: Element[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(el: Element) {
          watched.push(el)
        }
        unobserve() {}
        disconnect() {}
      },
    )
    const wrapper = await mount()
    await flushPromises()
    expect(watched.filter((el) => el.closest('.ui-repeater__toggle'))).toHaveLength(0)
    wrapper.unmount()
  })
})
