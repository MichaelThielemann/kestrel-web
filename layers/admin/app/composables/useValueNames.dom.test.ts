import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useValueNames } from './useValueNames'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const schema = boundaryCast<AdminSchema>(
  {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      {
        name: 'pages',
        fields: { title: { type: 'text', required: false, unique: false } },
        capabilities: { readAny: { method: 'GET', path: '/admin/pages/:id' } },
      },
    ],
    features: [],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  },
  'json',
)
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('useValueNames', () => {
  const unregister: (() => void)[] = []

  beforeEach(async () => {
    await useSchema().load()
  })

  afterEach(() => {
    unregister.splice(0).forEach((fn) => fn())
  })

  it('reads the names of the files and records asked for and says where one cannot be named', async () => {
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: () => ({ items: [{ id: 'file', filename: 'harbour.jpg' }], total: 1 }),
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/pages/summer', {
        method: 'GET',
        handler: () => ({ id: 'summer', title: 'Summer party', short: 'Party' }),
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/pages/blank', { method: 'GET', handler: () => ({ id: 'blank', title: '' }) }),
    )
    unregister.push(
      registerEndpoint('/api/admin/pages/gone', {
        method: 'GET',
        handler: () => {
          throw createError({ statusCode: 404 })
        },
      }),
    )
    let lookUp!: ReturnType<typeof useValueNames>
    await mountSuspended(
      defineComponent({
        setup() {
          lookUp = useValueNames()
          return () => h('div')
        },
      }),
    )

    expect(lookUp('summer', 'pages')).toEqual({ state: 'pending' })
    await vi.waitFor(() => {
      expect(lookUp('file')).toEqual({ name: 'harbour.jpg', state: 'found' })
      expect(lookUp('summer', 'pages')).toEqual({ name: 'Summer party', state: 'found' })
      expect(lookUp('summer', 'pages', 'short')).toEqual({ name: 'Party', state: 'found' })
      expect(lookUp('blank', 'pages')).toEqual({ name: en['common.untitled'], state: 'found' })
      expect(lookUp('gone', 'pages')).toEqual({ state: 'missing' })
      expect(lookUp('x', 'unknown')).toEqual({ state: 'unavailable' })
      expect(lookUp('nofile')).toEqual({ state: 'missing' })
    })
  })
})
