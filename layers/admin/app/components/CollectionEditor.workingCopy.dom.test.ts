import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const statusField: SerializedField = {
    type: 'choice', required: false, unique: false, localized: true, label: 'Status',
    options: { choices: [{ value: 'draft', label: 'draft' }, { value: 'published', label: 'published' }] },
  }
  const posts: AdminSchema['collections'][number] = {
    name: 'posts',
    mode: 'multi',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: true,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: { title: titleField, status: statusField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    capabilities: {
      readAny: { method: 'GET', path: '/admin/posts/:id' },
      update: { method: 'PATCH', path: '/posts/:id' },
      publishStatus: { method: 'GET', path: '/admin/posts/:id/publish-status' },
      workingCopy: { method: 'GET', path: '/admin/posts/:id/working-copy' },
      saveWorkingCopy: { method: 'PUT', path: '/admin/posts/:id/working-copy' },
      applyWorkingCopy: { method: 'POST', path: '/admin/posts/:id/working-copy/apply' },
      discardWorkingCopy: { method: 'DELETE', path: '/admin/posts/:id/working-copy' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [posts],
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

function record(over: Partial<Document> = {}): Document {
  return { id: 'p1', title: 'Old title', status: 'published', createdAt: 0, updatedAt: 1, _translations: { en: true }, ...over }
}

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

describe('CollectionEditor applying a working copy whose entry changed meanwhile', () => {
  it('reads the delivery state again, so the header no longer claims the entry is live once it went offline', async () => {
    const state = { page: record(), deliveryReads: 0 }
    const copy = { collection: 'posts', documentId: 'p1', locale: 'en', snapshot: { title: 'Copy title', status: 'published' }, bytes: 10, updatedAt: 30, baseUpdatedAt: 1, baseRevisionId: null, mine: false }
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => state.page }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => { state.deliveryReads += 1; return [] } }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'GET', handler: () => copy }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy/apply', {
      method: 'POST',
      handler: (event) => {
        setResponseStatus(event, 409)
        return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', pageChanged: true, updatedAt: 5, base: { title: 'Old title', status: 'published' } } }
      },
    }))
    const wrapper = await mountSuspended(CollectionEditor, { props: { collection: 'posts', id: 'p1' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
    await vi.waitFor(() => expect(state.deliveryReads).toBeGreaterThan(0))
    const before = state.deliveryReads

    state.page = record({ status: 'draft', updatedAt: 5 })
    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(state.deliveryReads).toBeGreaterThan(before))
    expect(editor.workflowSync).toBeGreaterThan(0)
  })
})
