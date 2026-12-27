import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { EditorExpose } from '../utils/editor-expose'
import { useToast } from '../composables/useToast'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const statusField: SerializedField = {
    type: 'choice',
    required: false,
    unique: false,
    localized: true,
    label: 'Status',
    options: {
      choices: [
        { value: 'draft', label: 'draft' },
        { value: 'published', label: 'published' },
      ],
    },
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
  return {
    id: 'p1',
    title: 'Old title',
    status: 'draft',
    createdAt: 0,
    updatedAt: 1,
    _translations: { en: true },
    ...over,
  }
}

function dialogText(): string {
  return document.body.querySelector('.ui-dialog__content')?.textContent ?? ''
}

function dialogButton(name: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('.ui-dialog__content button')].find(
    (el) => el.textContent?.trim() === name,
  )
  if (!(found instanceof HTMLButtonElement)) throw new Error(`expected a dialog button named ${name}`)
  return found
}

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

interface Patch {
  body: Record<string, unknown>
  query: Record<string, unknown>
}

function serve(answers: Array<'stale' | 'unavailable' | Document>) {
  const state = { stored: record(), patches: [] as Patch[] }
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => state.stored }))
  unregisterAll.push(
    registerEndpoint('/api/posts/p1', {
      method: 'PATCH',
      handler: async (event) => {
        state.patches.push({
          body: boundaryCast<Record<string, unknown>>(await readBody(event), 'json'),
          query: getQuery(event),
        })
        const answer = answers.shift() ?? 'unavailable'
        if (answer === 'stale') {
          setResponseStatus(event, 409)
          return {
            error: 'stale',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'stale', updatedAt: state.stored.updatedAt },
          }
        }
        if (answer === 'unavailable') {
          setResponseStatus(event, 503)
          return { error: 'unavailable', code: 'TRANSIENT', retryable: true }
        }
        return answer
      },
    }),
  )
  return state
}

async function mountEditor() {
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'posts', id: 'p1' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return { wrapper, editor: () => boundaryCast<EditorExpose>(wrapper.vm, 'json') }
}

describe('CollectionEditor publishing or taking back an entry', () => {
  it('puts the status back when the server refuses the publish, so the form holds no unsaved status', async () => {
    const server = serve(['unavailable'])
    const { editor } = await mountEditor()

    await editor().setStatus('published')

    expect(server.patches).toEqual([{ body: { status: 'published', locale: 'en' }, query: { expectedUpdatedAt: '1' } }])
    expect(editor().status).toBe('draft')
    expect(editor().savedStatus).toBe('draft')
    expect(editor().dirty).toBe(false)
  })
})

describe('CollectionEditor saving an entry whose status changed meanwhile', () => {
  it('says it was published meanwhile, names what each status does, and saves nothing until the person chose one', async () => {
    const server = serve(['stale', record({ title: 'My title', status: 'published', updatedAt: 6 })])
    const { wrapper } = await mountEditor()
    server.stored = record({ status: 'published', updatedAt: 5 })

    await wrapper.get('input').setValue('My title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictStatusPublishedBody']))
    expect(server.patches).toHaveLength(1)
    const text = dialogText()
    expect(text).toContain(en['editor.conflictStatusStored'])
    expect(text).toContain(en['editor.conflictStatusLoaded'])
    expect(text).not.toContain(en['editor.conflictMyValue'])
    expect(text).not.toContain(en['editor.conflictBody'])
    expect(text).toContain(en['editor.conflictStatusStaysLive'])
    expect(text).toContain(en['editor.conflictStatusGoesOffline'])

    dialogButton(en['editorStatus.word.published']).click()
    await vi.waitFor(() => expect(dialogButton(en['editor.conflictApply']).disabled).toBe(false))
    dialogButton(en['editor.conflictApply']).click()
    await vi.waitFor(() => expect(dialogText()).toBe(''))
    expect(server.patches[1]).toEqual({ body: { title: 'My title', locale: 'en' }, query: { expectedUpdatedAt: '5' } })
  })

  it('asks before a publish goes out over changes saved elsewhere, and keeping on editing puts the status back', async () => {
    const server = serve(['stale'])
    const { wrapper, editor } = await mountEditor()
    server.stored = record({ title: 'Their title', updatedAt: 5 })

    void editor().setStatus('published')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictPublishUnseenBody']))
    expect(server.patches).toHaveLength(1)
    const text = dialogText()
    expect(text).toContain('Their title')
    expect(text).toContain(en['editor.conflictMyValue'])
    expect(text).toContain(en['editor.conflictStatusGoesLive'])
    expect(text).toContain(en['editor.conflictStatusStaysOffline'])

    dialogButton(en['editor.conflictKeepEditing']).click()
    await vi.waitFor(() => expect(dialogText()).toBe(''))
    expect(editor().status).toBe('draft')
    expect(editor().dirty).toBe(false)
    expect(editor().behind).toBe(true)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['editor.storedChangeOlder'].split(' (')[0]))
    expect(wrapper.text()).not.toContain(en['editor.conflictOverlap'])
  })

  it('says it was taken back meanwhile, and that the own version publishes it again', async () => {
    const server = serve(['stale'])
    server.stored = record({ status: 'published' })
    const { wrapper } = await mountEditor()
    server.stored = record({ status: 'draft', updatedAt: 5 })

    await wrapper.get('input').setValue('My title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictStatusUnpublishedBody']))
    expect(dialogText()).toContain(en['editor.conflictStatusStaysOffline'])
    expect(dialogText()).toContain(en['editor.conflictStatusGoesLive'])
  })
})

describe('CollectionEditor hearing of a status set elsewhere', () => {
  it('has the workflow status read again when it takes an entry whose status another tab or a schedule set', async () => {
    const server = serve([])
    const { editor } = await mountEditor()
    const before = editor().workflowSync

    server.stored = record({ status: 'published', updatedAt: 2 })
    document.dispatchEvent(new Event('visibilitychange'))

    await vi.waitFor(() => expect(editor().workflowSync).toBeGreaterThan(before))
  })
})

describe('CollectionEditor hearing of an outside change while it holds unsaved input', () => {
  it('follows that stored version once, however often the tab becomes visible', async () => {
    const posts = schema.collections[0]
    if (posts === undefined) throw new Error('no collection')
    const { published, capabilities } = posts
    posts.published = true
    posts.capabilities = { ...capabilities, publishStatus: { method: 'GET', path: '/admin/posts/:id/publish-status' } }
    onTestFinished(() => {
      Object.assign(posts, { published, capabilities })
    })
    const server = serve([])
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/publish-status', {
        method: 'GET',
        handler: () => {
          reads += 1
          return []
        },
      }),
    )
    const { wrapper } = await mountEditor()
    await vi.waitFor(() => expect(reads).toBeGreaterThan(0))
    await wrapper.get('input').setValue('My title')
    const loaded = reads
    server.stored = record({ title: 'Theirs', updatedAt: 2 })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(reads).toBeGreaterThan(loaded))
    await new Promise((resolve) => setTimeout(resolve, 100))
    const first = reads

    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(reads).toBe(first)
  })
})

describe('CollectionEditor after a draft save whose delivery failed in the answer', () => {
  const entry = {
    type: 'posts',
    docId: 'p1',
    locale: 'en',
    path: '/a',
    error: null,
    stale: false,
    staleSince: null,
    staleFailed: false,
    staleError: null,
    dependencies: null,
    withheld: null,
    updatedAt: 1,
    sourceUpdatedAt: 1,
  }

  it.each([
    ['was never published', [], 'editorStatus.delivery.failed'],
    ['was withdrawn earlier', [{ ...entry, state: 'draft', publishedAt: 1 }], 'editorStatus.delivery.failed'],
    ['is withdrawn right now', [{ ...entry, state: 'live', publishedAt: 1 }], 'editorStatus.delivery.withdrawFailed'],
  ] as const)('names what failed for a page that %s', async (_case, entries, key) => {
    const posts = schema.collections[0]
    if (posts === undefined) throw new Error('no collection')
    const { published, capabilities } = posts
    posts.published = true
    posts.capabilities = { ...capabilities, publishStatus: { method: 'GET', path: '/admin/posts/:id/publish-status' } }
    onTestFinished(() => {
      Object.assign(posts, { published, capabilities })
    })
    serve([])
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/publish-status', {
        method: 'GET',
        handler: () => {
          reads += 1
          return entries
        },
      }),
    )
    const { editor } = await mountEditor()
    await vi.waitFor(() => expect(reads).toBeGreaterThan(0))
    await editor().snapshotDelivery()
    useToast().clear()

    await editor().followDelivery({
      ...record(),
      _events: {
        status: 'error',
        pipelines: [
          { event: 'page.updated', pipeline: 'publishPage', status: 'error', attempts: 1, dead: false, error: null },
        ],
      },
    })

    expect(useToast().items.map((item) => String(item.message))).toEqual([
      `${en[key]} ${en['editorStatus.delivery.askAdmin']}`,
    ])
  })
})
