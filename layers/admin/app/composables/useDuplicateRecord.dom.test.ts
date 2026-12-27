import { defineComponent, h } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from './useSchema'
import { useDuplicateRecord, type UseDuplicateRecordOptions } from './useDuplicateRecord'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { currentQuestion } from './useConfirmQuestion'
import { useUnsavedGuard } from './useUnsavedGuard'

const opened: unknown[] = []
mockNuxtImport('navigateTo', () => (to: unknown) => {
  opened.push(to)
  return Promise.resolve()
})

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [
    {
      name: 'pages',
      mode: 'multi',
      translatable: true,
      routed: true,
      published: true,
      hasSlug: true,
      seo: false,
      status: true,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      workflow: { field: 'status', live: 'published', draft: 'draft' },
      fields: {
        slug: { type: 'slug', required: true, unique: true, localized: true },
        title: { type: 'text', required: true, unique: false, localized: true },
        status: { type: 'choice', required: true, unique: false, localized: true },
      },
      capabilities: {
        readAny: { method: 'GET', path: '/admin/pages/:id' },
        create: { method: 'POST', path: '/pages' },
      },
    },
  ],
  features: [],
  capabilities: {},
}

describe('useDuplicateRecord', () => {
  const unregisterAll: (() => void)[] = []
  const created: Record<string, unknown>[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    created.splice(0)
    opened.splice(0)
    vi.restoreAllMocks()
  })

  async function mounted(options: UseDuplicateRecordOptions) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1', {
        method: 'GET',
        handler: () => ({
          id: 'p1',
          slug: 'about',
          title: 'About',
          status: 'published',
          _translations: { de: true, en: true },
          createdAt: 0,
          updatedAt: 0,
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/pages', {
        method: 'POST',
        handler: async (event) => {
          created.push(await readBody(event))
          return { id: 'p2', createdAt: 0, updatedAt: 0 }
        },
      }),
    )
    await useSchema().load()
    let api!: ReturnType<typeof useDuplicateRecord>
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          api = useDuplicateRecord(() => 'pages', options)
          return () => h('div')
        },
      }),
    )
    return { api, wrapper }
  }

  it('copies the saved record, as a draft in the shown language, and opens the copy in that language', async () => {
    const bypassGuard = vi.fn()
    const { api, wrapper } = await mounted({ locale: () => 'en', bypassGuard })

    expect(api.canDuplicate.value).toBe(true)
    await expect(api.duplicate('p1')).resolves.toBe(true)

    expect(created).toEqual([{ locale: 'en', slug: 'about-2', title: 'About (copy)', status: 'draft' }])
    expect(opened).toEqual(['/admin/pages/p2?locale=en'])
    expect(bypassGuard).toHaveBeenCalledTimes(1)
    expect(api.duplicating.value).toBe(false)
    wrapper.unmount()
  })

  it('asks before anything is written about input that opening the copy would drop', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    const { api, wrapper } = await mounted({ locale: () => 'de' })
    const field = await mountSuspended(
      defineComponent({
        setup() {
          useUnsavedGuard(
            () => true,
            () => ({ title: 'upload', text: '', confirm: 'leave', keep: 'stay' }),
          )
          return () => h('div')
        },
      }),
    )

    const duplicated = api.duplicate('p1')
    expect((await replyToQuestion(false)).title).toBe('upload')

    await expect(duplicated).resolves.toBe(false)
    expect(created).toEqual([])
    field.unmount()
    wrapper.unmount()
  })

  it('warns before unsaved edits are left behind, and does nothing when the editor declines', async () => {
    const bypassGuard = vi.fn()
    const { api, wrapper } = await mounted({ locale: () => 'de', dirty: () => true, bypassGuard })

    const duplicated = api.duplicate('p1')
    expect((await replyToQuestion(false)).title).toBe(en['ask.duplicate.title'])

    await expect(duplicated).resolves.toBe(false)
    expect(created).toEqual([])
    expect(opened).toEqual([])
    expect(bypassGuard).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('goes on once the editor accepts to leave unsaved edits behind', async () => {
    const { api, wrapper } = await mounted({ locale: () => 'de', dirty: () => true })

    const duplicated = api.duplicate('p1')
    await replyToQuestion(true)

    await expect(duplicated).resolves.toBe(true)

    expect(created).toHaveLength(1)
    expect(opened).toEqual(['/admin/pages/p2?locale=de'])
    wrapper.unmount()
  })

  it('does not ask when the editor holds no unsaved edits', async () => {
    const { api, wrapper } = await mounted({ locale: () => 'de', dirty: () => false })

    await expect(api.duplicate('p1')).resolves.toBe(true)

    expect(currentQuestion()).toBeNull()
    wrapper.unmount()
  })

  it('offers duplicate only for a collection the caller may read and create in', async () => {
    const original = schema.collections[0]!.capabilities
    schema.collections[0]!.capabilities = { readAny: original.readAny }
    const { api, wrapper } = await mounted({ locale: () => 'de' })
    expect(api.canDuplicate.value).toBe(false)
    schema.collections[0]!.capabilities = original
    wrapper.unmount()
  })
})
