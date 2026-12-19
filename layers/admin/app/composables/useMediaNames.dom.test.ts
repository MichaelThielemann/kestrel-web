import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useMediaNames } from './useMediaNames'
import { useSchema } from '#kestrel-admin/composables/useSchema'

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

describe('useMediaNames', () => {
  const unregister: (() => void)[] = []

  beforeEach(async () => {
    await useSchema().load()
  })

  afterEach(() => {
    unregister.splice(0).forEach((fn) => fn())
  })

  it('keeps the answer of the latest request when an older one arrives later', async () => {
    let releaseSlow: () => void = () => undefined
    const slow = new Promise<void>((resolve) => { releaseSlow = resolve })
    unregister.push(registerEndpoint('/api/media', {
      method: 'GET',
      handler: async (event) => {
        const ids = String(getQuery(event).ids)
        if (ids === 'a') { await slow; return { items: [{ id: 'a', filename: 'old.jpg' }], total: 1 } }
        return { items: [{ id: 'b', filename: 'new.jpg' }], total: 1 }
      },
    }))
    const ids = ref(['a'])
    let result!: ReturnType<typeof useMediaNames>
    await mountSuspended(defineComponent({ setup() { result = useMediaNames(() => ids.value); return () => h('div') } }))

    ids.value = ['b']
    await vi.waitFor(() => expect(result.names.value.get('b')).toBe('new.jpg'))
    releaseSlow()
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(result.names.value.get('a')).toBeUndefined()
    expect(result.names.value.get('b')).toBe('new.jpg')
    expect(result.status.value).toBe('ready')
  })
})
