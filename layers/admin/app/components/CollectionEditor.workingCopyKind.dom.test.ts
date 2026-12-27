import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'
import EditorConflictDialog from './EditorConflictDialog.vue'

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
  const teaserField: SerializedField = {
    type: 'text',
    required: false,
    unique: false,
    localized: true,
    label: 'Teaser',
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
    fields: { title: titleField, teaser: teaserField, status: statusField },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['teaser'], tracks: [1] },
    ],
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
  return {
    id: 'p1',
    title: 'Old title',
    status: 'published',
    createdAt: 0,
    updatedAt: 1,
    _translations: { en: true },
    ...over,
  }
}

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

type Fields = Record<string, unknown>
type H3Event = Parameters<typeof getQuery>[0]

interface Server {
  page: Document
  copy: { snapshot: Fields; updatedAt: number; baseUpdatedAt: number } | null
  writes: { kind: 'update' | 'copy' | 'apply' | 'discard'; body: Fields }[]
  refusals: number
  clock: number
}

function refuse(server: Server, event: H3Event, details: Fields) {
  server.refusals += 1
  setResponseStatus(event, 409)
  return { error: 'conflict', code: 'CONFLICT', retryable: false, details }
}

function copyView(server: Server) {
  return server.copy === null
    ? null
    : {
        collection: 'posts',
        documentId: 'p1',
        locale: 'en',
        ...server.copy,
        bytes: 10,
        baseRevisionId: null,
        mine: true,
      }
}

function serve(initial: Partial<Server> = {}): Server {
  const server: Server = { page: record(), copy: null, writes: [], refusals: 0, clock: 100, ...initial }
  const expected = (event: H3Event) => Number(getQuery(event).expectedUpdatedAt)
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => server.page }))
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [] }))
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'GET', handler: () => copyView(server) }),
  )
  unregisterAll.push(
    registerEndpoint('/api/posts/p1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = await readBody<Fields>(event)
        const { locale: _locale, ...fields } = body
        const statusOnly = Object.keys(fields).join() === 'status' && fields.status !== 'published'
        if (server.page.status === 'published' && !statusOnly) return refuse(server, event, { reason: 'workingCopy' })
        if (expected(event) !== server.page.updatedAt)
          return refuse(server, event, { reason: 'stale', updatedAt: server.page.updatedAt })
        server.writes.push({ kind: 'update', body: fields })
        if (Object.keys(fields).join() !== 'status' && Number(getQuery(event).copyUpdatedAt) === server.copy?.updatedAt)
          server.copy = null
        server.page = boundaryCast<Document>({ ...server.page, ...fields, updatedAt: ++server.clock }, 'json')
        return server.page
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', {
      method: 'PUT',
      handler: async (event) => {
        const body = await readBody<Fields>(event)
        const current = server.copy?.updatedAt ?? server.page.updatedAt
        if (expected(event) !== current) return refuse(server, event, { reason: 'stale', updatedAt: current })
        server.writes.push({ kind: 'copy', body })
        server.copy = { snapshot: body, updatedAt: ++server.clock, baseUpdatedAt: server.page.updatedAt ?? 0 }
        return copyView(server)
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy/apply', {
      method: 'POST',
      handler: () => {
        server.writes.push({ kind: 'apply', body: {} })
        server.page = boundaryCast<Document>(
          { ...server.page, ...server.copy?.snapshot, updatedAt: ++server.clock },
          'json',
        )
        server.copy = null
        return server.page
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', {
      method: 'DELETE',
      handler: () => {
        server.writes.push({ kind: 'discard', body: {} })
        server.copy = null
        return {}
      },
    }),
  )
  return server
}

async function open() {
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'posts', id: 'p1' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
  const field = (name: string) => wrapper.get<HTMLInputElement>(`[data-field-key="${name}"] input`)
  return {
    wrapper,
    editor,
    type: (value: string) => field('title').setValue(value),
    shown: () => field('title').element.value,
    typeTeaser: (value: string) => field('teaser').setValue(value),
    teaser: () => field('teaser').element.value,
  }
}

const liveCopy = (title: string) => ({ snapshot: { title }, updatedAt: 30, baseUpdatedAt: 1 })

describe('CollectionEditor keeps the kind of saving in step with the entry', () => {
  it('saves into a working copy after publishing a draft', async () => {
    const server = serve({ page: record({ status: 'draft' }) })
    const { editor, type } = await open()
    expect(editor.writesWorkingCopy).toBe(false)

    await editor.setStatus('published')
    await vi.waitFor(() => expect(editor.writesWorkingCopy).toBe(true))
    expect(editor.workingCopy.live).toBe(true)
    expect(editor.savedStatus).toBe('published')

    await type('Next title')
    expect(await editor.save()).toBe(true)
    expect(server.writes.map((write) => write.kind)).toEqual(['update', 'copy'])
    expect(server.refusals).toBe(0)
  })

  it('saves into the entry after taking it offline', async () => {
    const server = serve()
    const { editor, type } = await open()
    expect(editor.writesWorkingCopy).toBe(true)

    await editor.setStatus('draft')
    expect(editor.writesWorkingCopy).toBe(false)
    expect(editor.workingCopy.live).toBe(false)

    await type('Draft title')
    expect(await editor.save()).toBe(true)
    expect(server.writes.map((write) => write.kind)).toEqual(['update', 'update'])
    expect(server.page.title).toBe('Draft title')
    expect(server.refusals).toBe(0)
  })

  it('stays with the working copy after applying it, and after discarding one', async () => {
    const server = serve({ copy: liveCopy('Copy title') })
    const { editor, type } = await open()

    await editor.applyWorkingCopy()
    expect(editor.workingCopy.pending).toBe(false)
    expect(editor.writesWorkingCopy).toBe(true)

    await type('After apply')
    expect(await editor.save()).toBe(true)
    expect(server.writes.map((write) => write.kind)).toEqual(['apply', 'copy'])
    expect(server.refusals).toBe(0)
  })

  it.each([
    ['published', 'draft', true],
    ['draft', 'published', false],
  ])('follows a step another person made (%s after %s) while the form holds input', async (next, before, intoCopy) => {
    const server = serve({ page: record({ status: before }) })
    const { editor, type, shown } = await open()
    await type('Unsaved title')

    server.page = record({ status: next, updatedAt: 50 })
    await editor.checkFreshness()

    expect(editor.savedStatus).toBe(next)
    expect(editor.writesWorkingCopy).toBe(intoCopy)
    expect(shown()).toBe('Unsaved title')
    expect(editor.workflowSync).toBeGreaterThan(0)
    expect(await editor.save()).toBe(true)
    expect(server.writes.map((write) => write.kind)).toEqual([intoCopy ? 'copy' : 'update'])
    expect(server.refusals).toBe(0)
  })

  it('asks when the entry went offline and the same field was changed meanwhile', async () => {
    const server = serve({ copy: liveCopy('Copy title') })
    const { editor, type, shown } = await open()
    await type('Mine')

    server.page = record({ status: 'draft', title: 'Theirs', updatedAt: 50 })
    await editor.checkFreshness()

    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
    expect(shown()).toBe('Mine')
    expect(server.writes).toEqual([])
  })

  async function refusedSave(editor: EditorExpose): Promise<void> {
    expect(await editor.save()).toBe(false)
    await vi.waitFor(() => expect(editor.writesWorkingCopy).toBe(true))
  }

  const published = (over: Partial<Document> = {}) => record({ teaser: 'Their teaser', updatedAt: 50, ...over })

  it("takes another person's teaser into the working copy when a save finds the entry live", async () => {
    const server = serve({ page: record({ status: 'draft', teaser: 'Old teaser' }) })
    const { editor, type, shown, teaser } = await open()
    await type('Mine')

    server.page = published()
    await refusedSave(editor)

    expect(shown()).toBe('Mine')
    expect(teaser()).toBe('Their teaser')
    expect(await editor.save()).toBe(true)
    expect(server.writes).toMatchObject([{ kind: 'copy', body: { title: 'Mine', teaser: 'Their teaser' } }])
  })

  it('does so too when the notice was read and the input then redone', async () => {
    const server = serve({ page: record({ status: 'draft', teaser: 'Old teaser' }) })
    const { editor, type, shown, teaser } = await open()
    await type('Mine')
    editor.undo()

    server.page = published()
    await editor.checkFreshness()
    expect(teaser()).toBe('Old teaser')
    editor.redo()
    await vi.waitFor(() => expect(shown()).toBe('Mine'))
    await refusedSave(editor)

    expect(teaser()).toBe('Their teaser')
    expect(await editor.save()).toBe(true)
    expect(server.writes).toMatchObject([{ kind: 'copy', body: { title: 'Mine', teaser: 'Their teaser' } }])
  })

  it('asks when a save finds the entry live with the same field changed', async () => {
    const server = serve({ page: record({ status: 'draft', teaser: 'Old teaser' }) })
    const { wrapper, editor, type, shown } = await open()
    await type('Mine')

    server.page = published({ title: 'Theirs' })
    expect(await editor.save()).toBe(false)

    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
    expect(shown()).toBe('Mine')
    expect(server.writes).toEqual([])
    const dialog = boundaryCast<{ $emit: (event: 'resolve', mine: string[], mineBlocks: string[]) => void }>(
      wrapper.getComponent(EditorConflictDialog).vm,
      'json',
    )
    dialog.$emit('resolve', ['title'], [])
    await vi.waitFor(() =>
      expect(server.writes).toMatchObject([{ kind: 'copy', body: { title: 'Mine', teaser: 'Their teaser' } }]),
    )
  })

  it('keeps a step to redo when another person publishes the entry', async () => {
    const server = serve({ page: record({ status: 'draft', teaser: 'Old teaser' }) })
    const { editor, type, typeTeaser, shown, teaser } = await open()
    await type('Mine')
    await typeTeaser('My teaser')
    editor.undo()
    await vi.waitFor(() => expect(teaser()).toBe('Old teaser'))

    server.page = record({ teaser: 'Old teaser', updatedAt: 50 })
    await editor.checkFreshness()

    expect(editor.canRedo).toBe(true)
    editor.redo()
    await vi.waitFor(() => expect(teaser()).toBe('My teaser'))
    expect(shown()).toBe('Mine')
    await refusedSave(editor)
    expect(await editor.save()).toBe(true)
    expect(server.writes).toMatchObject([{ kind: 'copy', body: { title: 'Mine', teaser: 'My teaser' } }])
  })

  it.each([
    ['without', null],
    ['with', liveCopy('Copy title')],
  ])(
    'keeps a step to redo and asks before saving when another person takes the entry offline, %s a working copy',
    async (_, copy) => {
      const server = serve({ page: record({ teaser: 'Old teaser' }), copy })
      const { wrapper, editor, type, typeTeaser, teaser } = await open()
      await type('Mine')
      await typeTeaser('My teaser')
      editor.undo()
      await vi.waitFor(() => expect(teaser()).toBe('Old teaser'))

      server.page = record({ teaser: 'Old teaser', status: 'draft', updatedAt: 50 })
      await editor.checkFreshness()

      expect(editor.canRedo).toBe(true)
      expect(editor.writesWorkingCopy).toBe(false)
      editor.redo()
      await vi.waitFor(() => expect(teaser()).toBe('My teaser'))
      expect(await editor.save()).toBe(false)
      expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true)
      expect(server.writes).toEqual([])
    },
  )

  it('keeps input typed before a step that was made outside the form and reads the entry again', async () => {
    const server = serve()
    const { editor, type, shown } = await open()
    await type('Unsaved title')

    await editor.holdSaves(async () => {
      server.page = record({ status: 'draft', updatedAt: 50 })
      await editor.sync()
    })

    expect(editor.writesWorkingCopy).toBe(false)
    expect(shown()).toBe('Unsaved title')
    expect(editor.dirty).toBe(true)
  })

  it('holds a save back until the status of the entry is known again', async () => {
    const server = serve()
    const { editor, type } = await open()
    await type('Unsaved title')
    let finish = () => {}
    const step = editor.holdSaves(async () => {
      server.page = record({ status: 'draft', updatedAt: 50 })
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      await editor.sync()
    })

    const saved = editor.save()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(server.writes).toEqual([])
    finish()
    await step

    expect(await saved).toBe(true)
    expect(server.writes.map((write) => write.kind)).toEqual(['update'])
    expect(server.refusals).toBe(0)
  })
})
