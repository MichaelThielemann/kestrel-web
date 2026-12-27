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
    const slow = new Promise<void>((resolve) => {
      releaseSlow = resolve
    })
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async (event) => {
          const ids = String(getQuery(event).ids)
          if (ids === 'a') {
            await slow
            return { items: [{ id: 'a', filename: 'old.jpg' }], total: 1 }
          }
          return { items: [{ id: 'b', filename: 'new.jpg' }], total: 1 }
        },
      }),
    )
    const ids = ref(['a'])
    let result!: ReturnType<typeof useMediaNames>
    await mountSuspended(
      defineComponent({
        setup() {
          result = useMediaNames(() => ids.value)
          return () => h('div')
        },
      }),
    )

    ids.value = ['b']
    await vi.waitFor(() => expect(result.names.value.get('b')).toBe('new.jpg'))
    releaseSlow()
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(result.names.value.get('a')).toBeUndefined()
    expect(result.names.value.get('b')).toBe('new.jpg')
    expect(result.stateOf('b')).toBe('found')
    expect(result.stateOf('a')).toBe('pending')
  })

  it('marks an id missing only after an answer that asked for it, and keeps known names across a reload', async () => {
    let releaseSecond: () => void = () => undefined
    const second = new Promise<void>((resolve) => {
      releaseSecond = resolve
    })
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async (event) => {
          const ids = String(getQuery(event).ids).split(',')
          if (ids.includes('c')) await second
          return { items: ids.filter((id) => id === 'a').map((id) => ({ id, filename: 'a.jpg' })), total: 1 }
        },
      }),
    )
    const ids = ref(['a', 'gone'])
    let result!: ReturnType<typeof useMediaNames>
    await mountSuspended(
      defineComponent({
        setup() {
          result = useMediaNames(() => ids.value)
          return () => h('div')
        },
      }),
    )
    await vi.waitFor(() => expect(result.stateOf('gone')).toBe('missing'))

    ids.value = ['a', 'gone', 'c']
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(result.stateOf('a')).toBe('found')
    expect(result.stateOf('gone')).toBe('missing')
    expect(result.stateOf('c')).toBe('pending')
    releaseSecond()
    await vi.waitFor(() => expect(result.stateOf('c')).toBe('missing'))
  })

  it('shows ids that are not yet asked for as pending after an earlier lookup failed', async () => {
    let fail = true
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async () => {
          if (fail) throw createError({ statusCode: 500, statusMessage: 'down' })
          await new Promise((resolve) => setTimeout(resolve, 200))
          return { items: [], total: 0 }
        },
      }),
    )
    const ids = ref(['a'])
    let result!: ReturnType<typeof useMediaNames>
    await mountSuspended(
      defineComponent({
        setup() {
          result = useMediaNames(() => ids.value)
          return () => h('div')
        },
      }),
    )
    await vi.waitFor(() => expect(result.stateOf('a')).toBe('unavailable'))

    fail = false
    ids.value = ['a', 'b']
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(result.stateOf('b')).toBe('pending')
    await vi.waitFor(() => expect(result.stateOf('b')).toBe('missing'))
  })
})
