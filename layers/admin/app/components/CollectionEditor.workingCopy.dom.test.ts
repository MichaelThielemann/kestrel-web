import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import { en } from '../i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import CollectionEditor from './CollectionEditor.vue'
import WorkingCopyDialogs from './WorkingCopyDialogs.vue'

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
    fields: { title: titleField, meta: { type: 'json', required: false, unique: false, localized: true, label: 'Meta' }, status: statusField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }, { kind: 'row', fields: ['meta'], tracks: [1] }],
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
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function record(over: Partial<Document> = {}): Document {
  return { id: 'p1', title: 'Old title', status: 'published', createdAt: 0, updatedAt: 1, _translations: { en: true }, ...over }
}

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function mountCopy(handlers: {
  apply?: Parameters<typeof registerEndpoint>[1]
  discard?: Parameters<typeof registerEndpoint>[1]
  page?: Parameters<typeof registerEndpoint>[1]
}) {
  const copy = { collection: 'posts', documentId: 'p1', locale: 'en', snapshot: { title: 'Copy title', status: 'published' }, bytes: 10, updatedAt: 30, baseUpdatedAt: 1, baseRevisionId: null, mine: false }
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1', handlers.page ?? { method: 'GET', handler: () => record() }))
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [] }))
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'GET', handler: () => copy }))
  if (handlers.apply) unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy/apply', handlers.apply))
  if (handlers.discard) unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', handlers.discard))
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection: 'posts', id: 'p1' }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
  await vi.waitFor(() => expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Copy title'))
  return { wrapper, editor }
}

function answering(status: number, body: Record<string, unknown>, method: 'POST' | 'DELETE' = 'POST') {
  return {
    method,
    handler: (event: Parameters<typeof setResponseStatus>[0]) => {
      setResponseStatus(event, status)
      return body
    },
  }
}

const refusal = (status: number, code: string, details?: Record<string, unknown>) => answering(status, { error: 'refused', code, retryable: false, ...(details ? { details } : {}) })

describe('CollectionEditor when a working copy could not be published', () => {
  const notice = (wrapper: Awaited<ReturnType<typeof mountCopy>>['wrapper']) => wrapper.get('.editor__notices').text()

  it('says that it failed on the server, and to publish again', async () => {
    const { wrapper, editor } = await mountCopy({ apply: refusal(500, 'INTERNAL') })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyFailed']))
    expect(notice(wrapper)).toContain(en['editor.publishRetry'])
  })

  it('names the required fields the server refused it for, and marks them', async () => {
    const { wrapper, editor } = await mountCopy({ apply: refusal(422, 'VALIDATION', { reason: 'incomplete', gaps: [{ locale: 'en', paths: ['/title'] }], total: 1 }) })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyFailed']))
    expect(notice(wrapper)).toContain(interpolate(en['workingCopy.emptyFields'], { fields: 'Title' }))
    expect(notice(wrapper)).not.toContain('Nothing was saved')
    expect(notice(wrapper)).not.toContain(en['editor.publishRetry'])
    expect(wrapper.get('input[type=text]').attributes('aria-invalid')).toBe('true')
  })

  it('says that the right is missing, without asking to publish again', async () => {
    const { wrapper, editor } = await mountCopy({ apply: refusal(403, 'FORBIDDEN') })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['error.status.403']))
    expect(notice(wrapper)).toContain(en['workingCopy.applyFailed'])
    expect(notice(wrapper)).not.toContain(en['editor.publishRetry'])
  })

  it('calls the result unknown when the server gave no answer', async () => {
    const { wrapper, editor } = await mountCopy({ apply: answering(502, { message: 'bad gateway' }) })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyUnknown']))
    expect(notice(wrapper)).not.toContain(en['workingCopy.applyFailed'])
    expect(notice(wrapper)).not.toContain(en['editor.publishRetry'])
  })

  it('says it is published when only reading it back failed', async () => {
    const state = { applied: false }
    const { wrapper, editor } = await mountCopy({
      page: { method: 'GET', handler: (event) => {
        if (!state.applied) return record()
        setResponseStatus(event, 500)
        return { error: 'boom', code: 'INTERNAL', retryable: false }
      } },
      apply: { method: 'POST', handler: () => { state.applied = true; return record({ title: 'Copy title', updatedAt: 40 }) } },
    })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.appliedNotReloaded']))
    expect(notice(wrapper)).not.toContain(en['workingCopy.applyFailed'])
  })
})

describe('CollectionEditor publishing a working copy while a field is being typed into', () => {
  it('keeps JSON that is not complete yet when the entry is read back with the same value', async () => {
    let answer: () => void = () => {}
    const state = { applied: false }
    const { wrapper, editor } = await mountCopy({
      page: { method: 'GET', handler: () => record({ meta: { a: 1 }, ...(state.applied ? { title: 'Copy title', updatedAt: 40 } : {}) }) },
      apply: { method: 'POST', handler: () => new Promise((resolve) => {
        answer = () => {
          state.applied = true
          resolve(record({ meta: { a: 1 }, title: 'Copy title', updatedAt: 40 }))
        }
      }) },
    })
    const publishing = editor.applyWorkingCopy()
    await vi.waitFor(() => expect(state.applied).toBe(false))
    await new Promise((resolve) => setTimeout(resolve, 50))
    await wrapper.get('textarea').setValue('{ "a": ')

    answer()
    await publishing

    expect(wrapper.get('textarea').element.value).toBe('{ "a": ')
  })
})

describe('CollectionEditor when a working copy could not be discarded', () => {
  async function discard(status: number, code: string) {
    const { wrapper, editor } = await mountCopy({ discard: answering(status, { error: 'refused', code, retryable: false }, 'DELETE') })
    editor.askDiscardWorkingCopy()
    const confirm = () => document.body.querySelector<HTMLButtonElement>('[data-test="working-copy-discard-confirm"]')
    await vi.waitFor(() => expect(confirm()).not.toBeNull())
    confirm()!.click()
    const dialog = () => document.body.querySelector('[role="dialog"]')?.textContent ?? ''
    await vi.waitFor(() => expect(dialog()).toContain(en['workingCopy.discardFailed'].replace(/\.$/, '')))
    return { wrapper, editor, dialog, confirm }
  }

  it('keeps the dialog open and says that the right is missing', async () => {
    const { dialog, editor } = await discard(403, 'FORBIDDEN')

    expect(dialog()).toContain(en['error.status.403'])
    expect(dialog()).toContain(en['workingCopy.discardFailedRight'])
    expect(editor.workingCopy.pending).toBe(true)
  })

  it('says it is discarded when only reading the entry again failed', async () => {
    const state = { discarded: false }
    const { wrapper, editor } = await mountCopy({
      page: { method: 'GET', handler: (event) => {
        if (!state.discarded) return record()
        setResponseStatus(event, 500)
        return { error: 'boom', code: 'INTERNAL', retryable: false }
      } },
      discard: { method: 'DELETE', handler: () => { state.discarded = true; return {} } },
    })
    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit('discard')

    await vi.waitFor(() => expect(wrapper.get('.editor__notices').text()).toContain(en['workingCopy.discardedNotReloaded']))
  })

  it('says to try again after a failure of the server', async () => {
    const { dialog } = await discard(500, 'INTERNAL')

    expect(dialog()).toContain(en['workingCopy.discardFailedRetry'])
  })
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

describe('CollectionEditor applying a working copy', () => {
  it('waits for the delivery the apply owes instead of still calling the entry live', async () => {
    const posts = schema.collections[0]
    if (posts === undefined) throw new Error('no collection')
    posts.published = true
    onTestFinished(() => { posts.published = false })
    const state = { page: record(), applied: false }
    const copy = { collection: 'posts', documentId: 'p1', locale: 'en', snapshot: { title: 'Copy title', status: 'published' }, bytes: 10, updatedAt: 30, baseUpdatedAt: 1, baseRevisionId: null, mine: false }
    const delivered = { type: 'posts', docId: 'p1', locale: 'en', state: 'live', path: '/p', error: null, publishedAt: 1, stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: null, withheld: null, updatedAt: 1, sourceUpdatedAt: 1 }
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => state.page }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [delivered] }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'GET', handler: () => (state.applied ? null : copy) }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy/apply', {
      method: 'POST',
      handler: () => {
        state.applied = true
        state.page = record({ title: 'Copy title', updatedAt: 40 })
        return { ...state.page, _events: { status: 'queued', pipelines: [{ pipeline: 'publishPost', status: 'queued' }] } }
      },
    }))
    const wrapper = await mountSuspended(CollectionEditor, { props: { collection: 'posts', id: 'p1' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
    await vi.waitFor(() => expect(editor.delivery).not.toBeNull())

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(editor.deliveryWait).toBe('pending'))
  })

  it('follows nothing after discarding the copy, which renders nothing', async () => {
    const posts = schema.collections[0]
    if (posts === undefined) throw new Error('no collection')
    posts.published = true
    onTestFinished(() => { posts.published = false })
    const state = { discarded: false }
    const copy = { collection: 'posts', documentId: 'p1', locale: 'en', snapshot: { title: 'Copy title', status: 'published' }, bytes: 10, updatedAt: 30, baseUpdatedAt: 1, baseRevisionId: null, mine: false }
    const delivered = { type: 'posts', docId: 'p1', locale: 'en', state: 'live', path: '/p', error: null, publishedAt: 1, stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: null, withheld: null, updatedAt: 1, sourceUpdatedAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => record() }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [delivered] }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'GET', handler: () => (state.discarded ? null : copy) }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'DELETE', handler: () => { state.discarded = true; return {} } }))
    const wrapper = await mountSuspended(CollectionEditor, { props: { collection: 'posts', id: 'p1' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
    await vi.waitFor(() => expect(editor.delivery).not.toBeNull())

    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit('discard')

    await vi.waitFor(() => expect(state.discarded).toBe(true))
    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(editor.deliveryWait).toBeNull()
  })
})
