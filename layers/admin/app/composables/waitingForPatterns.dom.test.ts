import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { useCollectionTrash } from './useCollectionTrash'
import { useEditForm } from './useEditForm'
import { usePageHistory } from './usePageHistory'

const engine = vi.hoisted(() => ({ loading: null as Promise<void> | null }))

vi.mock('#kestrel-admin/composables/usePatternEngine', () => ({
  preparePatterns: () => engine.loading?.then(() => false) ?? null,
  patternRulesReady: () => engine.loading,
}))

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      {
        name: 'events',
        mode: 'multi',
        translatable: false,
        routed: false,
        published: false,
        hasSlug: false,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: false },
        editor: 'fields',
        nav: true,
        placement: 'rail',
        fields: { title: { type: 'text', required: false, unique: false, localized: false } },
        capabilities: {
          readAny: { method: 'GET', path: '/admin/events/:id' },
          update: { method: 'PATCH', path: '/events/:id' },
          trash: { method: 'GET', path: '/admin/events-trash' },
          restoreFromTrash: { method: 'POST', path: '/events-trash/:entry/restore' },
          restoreRevision: { method: 'POST', path: '/events/:id/revisions/:revisionId/restore' },
        },
      },
    ],
    features: [],
    capabilities: {},
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const unregisterAll: (() => void)[] = []
afterEach(() => {
  engine.loading = null
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

function held() {
  let release = () => {}
  engine.loading = new Promise((resolve) => {
    release = resolve
  })
  return () => {
    engine.loading = null
    release()
  }
}

function writes(path: string, method: 'POST' | 'PATCH') {
  const seen = { count: 0 }
  unregisterAll.push(
    registerEndpoint(path, {
      method,
      handler: () => {
        seen.count++
        return { id: 'e1', title: 'Fair', createdAt: 0, updatedAt: 2 }
      },
    }),
  )
  return seen
}

async function mounted<T>(make: () => T): Promise<T> {
  let api: T | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        api = make()
        return () => h('div')
      },
    }),
  )
  unregisterAll.push(() => wrapper.unmount())
  await flushPromises()
  if (api === undefined) throw new Error('did not mount')
  return api
}

describe('a write that waits for the pattern engine', () => {
  it('saves once when save is asked twice', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/events/e1', {
        method: 'GET',
        handler: () => ({ id: 'e1', title: 'Fair', createdAt: 0, updatedAt: 1 }),
      }),
    )
    const saved = writes('/api/events/e1', 'PATCH')
    const form = await mounted(() => useEditForm({ collection: 'events', id: 'e1' }))
    await form.ready
    form.setField('title', 'Market')
    const release = held()
    const first = form.submit()
    const second = form.submit()
    expect(form.saving.value).toBe(true)
    release()
    expect((await first).ok).toBe(true)
    expect((await second).ok).toBe(false)
    expect(saved.count).toBe(1)
    expect(form.saving.value).toBe(false)
  })

  it('holds the trash busy and restores once', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/events-trash', {
        method: 'GET',
        handler: () => ({
          items: [
            {
              id: 't1',
              kind: 'document',
              documentId: 'e1',
              locale: null,
              translations: [],
              fields: { title: 'Fair' },
              deletedAt: 1,
            },
          ],
          total: 1,
          recordsActor: false,
        }),
      }),
    )
    const restored = writes('/api/events-trash/t1/restore', 'POST')
    const trash = await mounted(() => useCollectionTrash(ref('events')))
    await vi.waitFor(() => expect(trash.items.value).toHaveLength(1))
    const release = held()
    const first = trash.restore(['t1'])
    const second = trash.restore(['t1'])
    await flushPromises()
    expect(trash.busy.value).toBe(true)
    release()
    await Promise.all([first, second])
    expect(restored.count).toBe(1)
  })

  it('holds the history busy and restores a revision once', async () => {
    const restored = writes('/api/events/e1/revisions/r1/restore', 'POST')
    const history = await mounted(() =>
      usePageHistory({
        collection: 'events',
        id: 'e1',
        locale: ref('en'),
        fieldLabels: ref({}),
        blocksField: () => '',
        onRestored: () => {},
        expectedUpdatedAt: () => 1,
        online: () => false,
        onStale: () => {},
        saved: () => ({
          savedValues: {},
          fieldKeys: [],
          emptyValues: {},
          blocksField: '',
          workflow: undefined,
          startPage: undefined,
          sharedFields: [],
          redirects: false,
          delivery: false,
        }),
      }),
    )
    const release = held()
    const first = history.restore('r1')
    const second = history.restore('r1')
    await flushPromises()
    expect(history.busy.value).toBe(true)
    release()
    await Promise.all([first, second])
    expect(restored.count).toBe(1)
  })
})
