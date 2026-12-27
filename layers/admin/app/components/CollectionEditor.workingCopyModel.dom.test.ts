import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'
import EditorDraftOffer from './EditorDraftOffer.vue'
import Select from './ui/Select.vue'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '../composables/useT'
import { useToast } from '../composables/useToast'
import { useRecordDelete } from '../composables/useRecordDelete'
import EditorConflictDialog from './EditorConflictDialog.vue'
import WorkingCopyDiscardDialog from './WorkingCopyDiscardDialog.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = {
    type: 'text',
    required: true,
    unique: false,
    localized: true,
    label: 'Title',
    options: { maxLength: 40 },
  }
  const statusField: SerializedField = {
    type: 'choice',
    required: false,
    unique: false,
    localized: true,
    label: 'Status',
    options: {
      choices: [
        { value: 'draft', label: 'draft' },
        { value: 'finished', label: 'finished' },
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
    fields: { title: titleField, subtitle: { ...titleField, required: false, label: 'Subtitle' }, status: statusField },
    fieldLayout: [
      { kind: 'row', fields: ['title', 'subtitle'], tracks: [1, 1] },
      { kind: 'row', fields: ['status'], tracks: [1] },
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
      translationState: { method: 'GET', path: '/admin/posts/:id/translation-state' },
      markTranslationCurrent: { method: 'POST', path: '/admin/posts/:id/translations/:locale/current' },
      deleteTranslation: { method: 'DELETE', path: '/posts/:id/translations/:locale' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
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

const store = vi.hoisted(() => ({ map: new Map<string, unknown>(), log: [] as string[] }))
vi.mock('../utils/draft-store', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  browserDraftStore: () => ({
    get: (key: string) => Promise.resolve(store.map.get(key)),
    put: (key: string, entry: { values: unknown }) => {
      store.map.set(key, entry)
      store.log.push(`put ${JSON.stringify(entry.values)}`)
      return Promise.resolve()
    },
    remove: (key: string) => {
      store.map.delete(key)
      store.log.push('remove')
      return Promise.resolve()
    },
  }),
}))
vi.mock('#kestrel-admin/composables/useAuth', async (original) => {
  const real = await original<{ useAuth: () => Record<string, unknown> }>()
  return {
    ...real,
    useAuth: () => ({ ...real.useAuth(), identity: { value: { id: 'u1' } }, authenticated: { value: true } }),
  }
})

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  store.map.clear()
  store.log.length = 0
  useToast().clear()
})

type Fields = Record<string, unknown>
type H3Event = Parameters<typeof getQuery>[0]

interface Server {
  page: Document
  copy: { snapshot: Fields; updatedAt: number; baseUpdatedAt: number } | null
  base: Fields | null
  writes: { kind: 'update' | 'copy' | 'apply' | 'discard'; body: Fields; copyUpdatedAt?: number }[]
  refusals: number
  clock: number
  failReads?: boolean
  refuseReads?: boolean
  failCopy?: boolean | 'for now'
  hold?: () => Promise<void>
}

function refuse(server: Server, event: H3Event, details: Fields) {
  server.refusals += 1
  setResponseStatus(event, 409)
  return { error: 'conflict', code: 'CONFLICT', retryable: false, details }
}

function fail(event: H3Event) {
  setResponseStatus(event, 500)
  return { error: 'down', code: 'INTERNAL', retryable: false }
}

function pause(event: H3Event) {
  setResponseStatus(event, 503)
  return {
    error: 'the index is being built',
    code: 'TRANSIENT',
    retryable: true,
    details: { reason: 'site-paths-building' },
  }
}

function refuseRead(event: H3Event) {
  setResponseStatus(event, 429)
  return { error: 'slow down', code: 'RATE_LIMITED', retryable: true }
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
  const server: Server = {
    page: record(),
    copy: null,
    base: { title: 'Old title', status: 'published' },
    writes: [],
    refusals: 0,
    clock: 100,
    ...initial,
  }
  const expected = (event: H3Event) => Number(getQuery(event).expectedUpdatedAt)
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => server.page }))
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [] }))
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', {
      method: 'GET',
      handler: (event) => {
        if (server.refuseReads) return refuseRead(event)
        if (server.failReads) return fail(event)
        const view = copyView(server)
        return view !== null && String(getQuery(event).base) === 'true' ? { ...view, base: server.base } : view
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/posts/p1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = await readBody<Fields>(event)
        const { locale: _locale, ...fields } = body
        await server.hold?.()
        const statusOnly = Object.keys(fields).join() === 'status'
        if (server.page.status === 'published' && !(statusOnly && fields.status !== 'published'))
          return refuse(server, event, { reason: 'workingCopy' })
        if (expected(event) !== server.page.updatedAt)
          return refuse(server, event, { reason: 'stale', updatedAt: server.page.updatedAt })
        const named = getQuery(event).copyUpdatedAt === undefined ? undefined : Number(getQuery(event).copyUpdatedAt)
        server.writes.push({ kind: 'update', body: fields, ...(named === undefined ? {} : { copyUpdatedAt: named }) })
        if (!statusOnly && named !== undefined && named === server.copy?.updatedAt) server.copy = null
        server.page = boundaryCast<Document>({ ...server.page, ...fields, updatedAt: ++server.clock }, 'json')
        return server.copy === null ? server.page : { ...server.page, _workingCopy: true }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', {
      method: 'PUT',
      handler: async (event) => {
        const body = await readBody<Fields>(event)
        if (server.failCopy) return server.failCopy === 'for now' ? pause(event) : fail(event)
        const current = server.copy?.updatedAt ?? server.page.updatedAt
        if (expected(event) !== current) return refuse(server, event, { reason: 'stale', updatedAt: current })
        server.writes.push({ kind: 'copy', body })
        server.copy = { snapshot: body, updatedAt: ++server.clock, baseUpdatedAt: server.page.updatedAt ?? 0 }
        return copyView(server)
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', {
      method: 'DELETE',
      handler: (event) => {
        if (expected(event) !== server.copy?.updatedAt)
          return refuse(server, event, { reason: 'stale', updatedAt: server.copy?.updatedAt })
        server.writes.push({ kind: 'discard', body: {} })
        server.copy = null
        return {}
      },
    }),
  )
  return server
}

async function open(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'posts', id: 'p1', ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
  const input = (key: string) => wrapper.get<HTMLInputElement>(`[data-field-key="${key}"] input`)
  return {
    wrapper,
    editor,
    type: (value: string, key = 'title') => input(key).setValue(value),
    shown: (key = 'title') => input(key).element.value,
  }
}

const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms))
const emit = (component: { vm: unknown }, event: string, ...args: readonly unknown[]) =>
  boundaryCast<{ $emit: (name: string, ...values: readonly unknown[]) => void }>(component.vm, 'json').$emit(
    event,
    ...args,
  )
const notices = (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) => wrapper.find('.editor__notices').text()
const dialogText = () => [...document.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.textContent).join(' ')
const refusalInDialog = () => document.querySelector('[role="dialog"] .workflow-dialog__refusal')
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (candidate) => candidate.textContent?.trim() === text,
  )
const toasts = () => useToast().items.map((toast) => toast.message)
const copy = (snapshot: Fields, updatedAt = 30) => ({ snapshot, updatedAt, baseUpdatedAt: 1 })

async function press(text: string) {
  await vi.waitFor(() => expect(button(text)).toBeDefined())
  button(text)?.click()
}

async function unpublish(editor: EditorExpose) {
  const step = editor.setStatus('draft')
  await settle()
  button(en['common.unpublish'])?.click()
  await step
  await settle()
}

async function save(editor: EditorExpose) {
  void editor.save()
  await settle(150)
}

async function load(wrapper: Awaited<ReturnType<typeof open>>['wrapper']) {
  await wrapper.get('[data-test="working-copy-load"]').trigger('click')
  await settle(120)
}

describe('CollectionEditor taking a live entry offline beside a working copy', () => {
  it('shows the stored draft, not a copy that another person saved meanwhile, and keeps that copy through a save', async () => {
    const server = serve({ copy: copy({ title: 'Copy v1' }) })
    const { editor, type, shown } = await open()
    server.copy = copy({ title: 'Theirs' }, 40)

    await unpublish(editor)

    expect(shown()).toBe('Old title')
    await type('Mine', 'subtitle')
    await save(editor)
    expect(server.page).toMatchObject({ title: 'Old title', subtitle: 'Mine' })
    expect(server.copy?.snapshot).toEqual({ title: 'Theirs' })
  })

  it('publishes again with the status alone, and the entry is live with its copy as before', async () => {
    const server = serve({ copy: copy({ title: 'Copy title' }) })
    const { editor, shown } = await open()
    await unpublish(editor)

    await editor.setStatus('published')
    await settle()

    expect(server.writes.map((write) => write.body)).toEqual([{ status: 'draft' }, { status: 'published' }])
    expect(server.page.title).toBe('Old title')
    expect(shown()).toBe('Copy title')
    expect(editor.writesWorkingCopy).toBe(true)
  })

  it('does not fail when the copy cannot be read after the step', async () => {
    const server = serve({ copy: copy({ title: 'Copy title' }) })
    const { editor } = await open()
    server.failReads = true

    await unpublish(editor)
    await editor.setStatus('published')

    expect(server.page.status).toBe('published')
    expect(server.copy?.snapshot).toEqual({ title: 'Copy title' })
  })

  it('saves unsaved input into the copy first and then writes the status alone', async () => {
    const server = serve()
    const { editor, type, shown, wrapper } = await open()
    await type('Mine')

    const step = editor.setStatus('draft')
    await vi.waitFor(() => expect(dialogText()).toContain(en['workflow.saveToCopyFirst']))
    button(en['common.unpublish'])?.click()
    await step
    await settle()

    expect(server.writes.map((write) => write.kind)).toEqual(['copy', 'update'])
    expect(server.writes[1]?.body).toEqual({ status: 'draft' })
    expect(server.page).toMatchObject({ title: 'Old title', status: 'draft' })
    expect(server.copy?.snapshot).toMatchObject({ title: 'Mine' })
    expect(shown()).toBe('Old title')
    expect(editor.dirty).toBe(false)
    expect(notices(wrapper)).toContain(en['workingCopy.loadShort'])
    expect(toasts()).toContain(en['editor.unpublished'])
  })

  it('writes nothing and keeps the input when the dialog is cancelled', async () => {
    const server = serve()
    const { editor, type, shown } = await open()
    await type('Mine')

    const step = editor.setStatus('draft')
    await press(en['common.cancel'])
    await step

    expect(server.writes).toEqual([])
    expect(shown()).toBe('Mine')
  })

  it('offers no dialog without a copy and without input', async () => {
    const server = serve()
    const { editor } = await open()

    await editor.setStatus('draft')

    expect(server.page.status).toBe('draft')
  })

  it.each([
    ['keeps the input when cancelled', 'common.cancel', 'published', 'Mine'],
    ['takes the entry offline without the input when asked to', 'workflow.withoutInput', 'draft', 'Old title'],
  ] as const)('names a refused save and %s', async (_name, choice, status, title) => {
    const server = serve({ failCopy: true })
    const { editor, type, shown } = await open()
    await type('Mine')
    await settle(650)
    const step = editor.setStatus('draft')
    await press(en['common.unpublish'])
    await vi.waitFor(() => expect(dialogText()).toContain(en['workflow.inputLost']))
    expect(refusalInDialog()?.textContent).toContain(`${en['editor.saveFailed']} ${en['reason.serverError']}`)
    expect(refusalInDialog()?.querySelector('.fix-line')).not.toBeNull()
    expect(refusalInDialog()?.classList).toContain('ui-alert--error')
    expect(useToast().items.filter((toast) => toast.type === 'error')).toEqual([])
    expect(JSON.stringify([...store.map.values()])).toContain('Mine')

    await press(en[choice])
    await step
    await settle()

    expect(server.page.status).toBe(status)
    expect(shown()).toBe(title)
  })
})

describe('CollectionEditor loading a working copy left beside a draft', () => {
  const left = (
    snapshot: Fields,
    page: Partial<Document> = {},
    base: Fields | null = { title: 'Old title', subtitle: 'Old subtitle' },
  ) => serve({ page: record({ status: 'draft', subtitle: 'Old subtitle', ...page }), copy: copy(snapshot), base })

  it('merges the copy with what the draft gained since the copy started', async () => {
    left({ title: 'Copy title', subtitle: 'Old subtitle' }, { subtitle: 'New by someone' })
    const { editor, shown, wrapper } = await open()
    expect(shown()).toBe('Old title')

    await load(wrapper)

    expect(shown()).toBe('Copy title')
    expect(shown('subtitle')).toBe('New by someone')
    expect(editor.dirty).toBe(true)
    expect(notices(wrapper)).toContain(en['workingCopy.notice.leftoverLoaded'])
  })

  it('asks where both changed the same field and saves nothing by choosing', async () => {
    const server = left({ title: 'Copy title' }, { title: 'Draft title' })
    const { shown, wrapper } = await open()

    await load(wrapper)
    await vi.waitFor(() => expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true))
    emit(wrapper.findComponent(EditorConflictDialog), 'resolve', ['title'], [])
    await settle()

    expect(shown()).toBe('Copy title')
    expect(server.writes).toEqual([])
  })

  it('asks for both versions when the starting point of the copy was pruned', async () => {
    left({ title: 'Copy title' }, {}, null)
    const { wrapper } = await open()

    await load(wrapper)

    expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true)
  })

  it('asks before it drops unsaved input', async () => {
    left({ title: 'Copy title' })
    const { type, shown, wrapper } = await open()
    await type('Typed', 'subtitle')

    await load(wrapper)
    expect(dialogText()).toContain(en['workingCopy.loadDirty'])
    await press(en['ask.changes.keep'])
    expect(shown('subtitle')).toBe('Typed')

    await load(wrapper)
    await press(en['workingCopy.load'])
    await vi.waitFor(() => expect(shown()).toBe('Copy title'))
    expect(shown('subtitle')).toBe('Old subtitle')
  })

  it('names the version of a loaded copy when saving, so that the save takes it up', async () => {
    const server = left({ title: 'Copy title' })
    const { editor, wrapper } = await open()
    await load(wrapper)

    await save(editor)

    expect(server.writes[0]?.copyUpdatedAt).toBe(30)
    expect(server.copy).toBeNull()
    expect(notices(wrapper)).not.toContain(en['workingCopy.drop'])
  })

  it('names no version once the loading was undone, and the copy stays', async () => {
    const server = left({ title: 'Copy title' })
    const { editor, type, wrapper } = await open()
    await load(wrapper)

    editor.undo()
    await settle()
    await type('Typed', 'subtitle')
    await save(editor)

    expect(server.writes[0]?.copyUpdatedAt).toBeUndefined()
    expect(server.page.subtitle).toBe('Typed')
    expect(server.copy?.snapshot).toEqual({ title: 'Copy title' })
    expect(notices(wrapper)).toContain(en['workingCopy.loadShort'])
  })

  it('discards the copy of the version it shows', async () => {
    const server = left({ title: 'Copy title' })
    const { wrapper } = await open()

    await wrapper.get('[data-test="working-copy-drop"]').trigger('click')
    await settle()
    document.querySelector<HTMLButtonElement>('[data-test="working-copy-discard-confirm"]')?.click()

    await vi.waitFor(() => expect(server.copy).toBeNull())
    expect(server.refusals).toBe(0)
    await vi.waitFor(() => expect(notices(wrapper)).not.toContain(en['workingCopy.loadShort']))
  })

  it('keeps a copy through a save that did not load it, without asking', async () => {
    const server = left({ title: 'Copy title' })
    const { editor, type, wrapper } = await open()
    await type('Typed', 'subtitle')

    await save(editor)

    expect(server.page.subtitle).toBe('Typed')
    expect(server.copy?.snapshot).toEqual({ title: 'Copy title' })
    expect(notices(wrapper)).toContain(en['workingCopy.loadShort'])
  })

  it('keeps a copy that was saved again after it was loaded', async () => {
    const server = left({ title: 'Copy title' })
    const { editor, wrapper } = await open()
    await load(wrapper)
    server.copy = copy({ title: 'Theirs' }, 40)

    await save(editor)

    expect(server.copy?.snapshot).toEqual({ title: 'Theirs' })
    expect(notices(wrapper)).toContain(en['workingCopy.loadShort'])
  })

  it('does not call a copy the same when it could not be read again after a save that kept one', async () => {
    const server = left({ title: 'Copy title' })
    const { editor, wrapper } = await open()
    await load(wrapper)
    server.copy = copy({ title: 'Theirs' }, 40)
    server.failReads = true

    await save(editor)

    expect(server.page.title).toBe('Copy title')
    expect(notices(wrapper)).not.toContain(en['workingCopy.notice.leftoverEqual'])
    expect(notices(wrapper)).toContain(en['workingCopy.loadShort'])
  })

  it('does not call a copy the same when a discard was refused and it could not be read again', async () => {
    const server = left({ title: 'Old title' })
    const { wrapper } = await open()
    expect(notices(wrapper)).toContain(en['workingCopy.notice.leftoverEqual'])
    server.copy = copy({ title: 'Theirs' }, 40)
    server.failReads = true

    await wrapper.get('[data-test="working-copy-drop"]').trigger('click')
    await settle()
    document.querySelector<HTMLButtonElement>('[data-test="working-copy-discard-confirm"]')?.click()

    await vi.waitFor(() => expect(server.refusals).toBe(1))
    await settle(150)
    expect(notices(wrapper)).not.toContain(en['workingCopy.notice.leftoverEqual'])
  })

  it('learns from the answer of a save about a copy it never saw', async () => {
    const server = serve({ page: record({ status: 'draft' }) })
    const { editor, type, wrapper } = await open()
    await type('Mine')
    server.page = record({ status: 'draft', subtitle: 'Theirs', updatedAt: 60 })
    server.copy = copy({ title: 'Their copy' }, 61)

    await save(editor)

    await vi.waitFor(() => expect(server.page.title).toBe('Mine'))
    expect(server.copy?.snapshot).toEqual({ title: 'Their copy' })
    await vi.waitFor(() => expect(notices(wrapper)).toContain(en['workingCopy.loadShort']))
  })
})

describe('CollectionEditor hearing of another change while the form holds input', () => {
  it('shows the changed status in a notice', async () => {
    const server = serve()
    const { editor, type, wrapper } = await open()
    await type('Mine')

    server.page = record({ status: 'draft', updatedAt: 50 })
    await editor.checkFreshness()
    await settle()

    expect(notices(wrapper)).toContain(en['editor.storedChangeTitle'])
    expect(notices(wrapper)).toContain(en['editorStatus.word.draft'])
  })

  it('lists the status change in the conflict dialog and shows the stored status behind it', async () => {
    const server = serve()
    const { editor, type } = await open()
    await type('Mine')

    server.page = record({ status: 'draft', title: 'Theirs', updatedAt: 50 })
    await editor.checkFreshness()

    await vi.waitFor(() => expect(dialogText()).toContain(en['editorStatus.word.draft']))
    expect(editor.savedStatus).toBe('draft')
    expect(editor.writesWorkingCopy).toBe(false)
  })

  it('discards a read that began before a status step', async () => {
    const server = serve()
    const { editor, type } = await open()
    await type('Mine')
    const before = server.page
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1', {
        method: 'GET',
        handler: async () => {
          await settle(80)
          return before
        },
      }),
    )

    const check = editor.checkFreshness()
    await settle(10)
    await unpublish(editor)
    await check
    await settle()

    expect(editor.savedStatus).toBe('draft')
    expect(editor.writesWorkingCopy).toBe(false)
  })

  it('takes the version of the entry when only that moved beside an unchanged working copy', async () => {
    const server = serve({ copy: copy({ title: 'Copy title' }) })
    const { editor } = await open()
    expect(editor.pageUpdatedAt).toBe(1)

    server.page = record({ updatedAt: 60 })
    await editor.checkFreshness()

    expect(editor.pageUpdatedAt).toBe(60)
    expect(editor.expectedUpdatedAt).toBe(30)
  })
})

describe('CollectionEditor beside a working copy', () => {
  it('drops the unsaved input when the copy is discarded', async () => {
    serve({ copy: copy({ title: 'Copy title' }) })
    const { editor, type, shown, wrapper } = await open()
    await type('Unsaved')
    editor.askDiscardWorkingCopy()
    await settle()

    emit(wrapper.findComponent(WorkingCopyDiscardDialog), 'confirm')

    await vi.waitFor(() => expect(shown()).toBe('Old title'))
    expect(editor.dirty).toBe(false)
  })

  it('drops the unsaved input when the discard is refused, so a save cannot replace the newer copy', async () => {
    const server = serve({ copy: copy({ title: 'Copy title' }) })
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy', {
        method: 'DELETE',
        handler: (event) => refuse(server, event, { reason: 'stale', updatedAt: 40 }),
      }),
    )
    const { editor, type, shown, wrapper } = await open()
    await type('Mine')
    server.copy = { snapshot: { title: 'Theirs in the copy' }, updatedAt: 40, baseUpdatedAt: 1 }
    editor.askDiscardWorkingCopy()
    await settle()

    emit(wrapper.findComponent(WorkingCopyDiscardDialog), 'confirm')

    await vi.waitFor(() => expect(shown()).toBe('Theirs in the copy'))
    expect(editor.dirty).toBe(false)
  })

  it('confirms a translation against the version of the entry', async () => {
    const server = serve({ copy: copy({ title: 'Copy title' }) })
    const versions: unknown[] = []
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/translation-state', {
        method: 'GET',
        handler: () => ({ locales: { en: { stale: false }, de: { stale: true } } }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/translations/de/current', {
        method: 'POST',
        handler: (event) => {
          versions.push(getQuery(event).expectedUpdatedAt)
          return { locales: { en: { stale: false }, de: { stale: false } } }
        },
      }),
    )
    server.page = record({ _translations: { en: true, de: true } })
    const { wrapper } = await open({ localeParam: 'de' })

    await vi.waitFor(() =>
      expect(wrapper.findAll('button').some((button) => button.text() === en['editor.translationCurrent'])).toBe(true),
    )
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['editor.translationCurrent'])
      ?.trigger('click')

    await vi.waitFor(() => expect(versions).toEqual(['1']))
  })

  it('deletes a translation against the version of the entry', async () => {
    const versions: unknown[] = []
    unregisterAll.push(
      registerEndpoint('/api/posts/p1/translations/de', {
        method: 'DELETE',
        handler: (event) => {
          versions.push(getQuery(event).expectedUpdatedAt)
          return {}
        },
      }),
    )
    const editor = boundaryCast<EditorExpose>(
      { pageUpdatedAt: 7, expectedUpdatedAt: 30, checkFreshness: () => Promise.resolve() },
      'json',
    )
    let remove: (() => Promise<void>) | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          remove = useRecordDelete({
            collection: 'posts',
            id: 'p1',
            listPath: () => '/admin/posts',
            referrers: () => undefined,
            editor: () => editor,
            recordName: () => '',
            locale: () => 'de',
            primary: () => 'en',
            others: () => ['en'],
            navigate: () => Promise.resolve(),
            bypassGuard: () => {},
          }).confirmDeleteTranslation
          return () => null
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    await remove?.()

    expect(versions).toEqual(['7'])
  })
})

describe('CollectionEditor loading a copy whose starting point is gone', () => {
  it('asks about a field that one side emptied instead of dropping it', async () => {
    serve({
      page: record({ status: 'draft', subtitle: 'Old subtitle' }),
      copy: copy({ title: 'Old title', subtitle: '' }),
      base: null,
    })
    const { shown, wrapper } = await open()

    await load(wrapper)

    expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true)
    expect(dialogText()).toContain('Old subtitle')
    expect(dialogText()).toContain(en['workingCopy.loadDiffersBody'])
    expect(dialogText()).not.toContain(en['workingCopy.loadConflictBody'])
    expect(shown('subtitle')).toBe('Old subtitle')
  })
})

describe('CollectionEditor keeping what it has while loading fails or is cancelled', () => {
  const left = () => serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })

  it('keeps the unsaved input, its undo steps and its local backup when the copy cannot be read, and says so', async () => {
    const server = left()
    const { editor, type, shown, wrapper } = await open()
    await type('Typed', 'subtitle')
    await settle(650)
    server.failReads = true

    await load(wrapper)
    await press(en['workingCopy.load'])
    await settle(150)

    expect(shown('subtitle')).toBe('Typed')
    expect(editor.canUndo).toBe(true)
    expect(JSON.stringify([...store.map.values()])).toContain('Typed')
    expect(notices(wrapper)).toContain(en['workingCopy.loadFailed'])
  })

  it('names the cause when reading the copy is refused', async () => {
    const server = left()
    const { wrapper } = await open()

    server.refuseReads = true
    await load(wrapper)
    await settle(150)

    expect(notices(wrapper)).toContain(
      en['error.detail']
        .replace('{lead}', en['workingCopy.loadFailed'].replace(/\.$/, ''))
        .replace('{detail}', en['error.status.429']),
    )
  })

  it('keeps the unsaved input when the merge is cancelled', async () => {
    serve({ page: record({ status: 'draft', title: 'Draft title' }), copy: copy({ title: 'Copy title' }) })
    const { type, shown, wrapper } = await open()
    await type('Typed', 'subtitle')

    await load(wrapper)
    await press(en['workingCopy.load'])
    await vi.waitFor(() => expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true))
    emit(wrapper.findComponent(EditorConflictDialog), 'close')
    await settle()

    expect(shown('subtitle')).toBe('Typed')
  })

  it('asks before it replaces input typed while the copy was read', async () => {
    const server = left()
    const { type, shown, wrapper } = await open()
    let answer = () => {}
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy', {
        method: 'GET',
        handler: async () => {
          await new Promise<void>((resolve) => {
            answer = resolve
          })
          return { ...copyView(server), base: server.base }
        },
      }),
    )

    await wrapper.get('[data-test="working-copy-load"]').trigger('click')
    await settle()
    await type('Typed meanwhile', 'subtitle')
    answer()
    await settle(150)

    expect(shown('subtitle')).toBe('Typed meanwhile')
    expect(dialogText()).toContain(en['workingCopy.loadDirty'])
  })
})

describe('CollectionEditor telling what a copy beside a draft holds', () => {
  it('says that draft and copy are equal and offers only to discard it', async () => {
    serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Old title' }) })
    const { wrapper } = await open()

    expect(notices(wrapper)).toContain(en['workingCopy.notice.leftoverEqual'])
    expect(wrapper.find('[data-test="working-copy-load"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="working-copy-drop"]').exists()).toBe(true)
  })

  it('names the state of an entry that is offline but not a draft', async () => {
    serve({ page: record({ status: 'finished' }), copy: copy({ title: 'Copy title' }) })
    const { wrapper } = await open()

    expect(notices(wrapper)).toContain('finished')
    expect(notices(wrapper)).not.toContain('not in the draft')
  })

  it('says after publishing that the copy was not published and is still there', async () => {
    serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })
    const { editor } = await open()

    await editor.setStatus('published')
    await settle()

    expect(toasts()).toContain(en['workingCopy.notPublished'])
  })

  it('shows the copy and says it was not published when a save of the form publishes the draft', async () => {
    const server = serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })
    const { editor, wrapper, shown } = await open()
    const field = wrapper.get('[data-field-key="status"]')
    const select = wrapper
      .findAllComponents(Select)
      .find((candidate) => field.element.contains(boundaryCast<Node>(candidate.element, 'json')))
    if (select) emit(select, 'update:modelValue', 'published')
    await settle()

    void editor.save()

    await vi.waitFor(() => expect(toasts()).toContain(en['workingCopy.notPublished']))
    expect(server.page.status).toBe('published')
    expect(shown()).toBe('Copy title')
  })

  it('keeps the notice when a save needed no write of its own', async () => {
    const server = serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })
    const { editor, type, wrapper } = await open()
    await type('Same')
    server.page = record({ status: 'draft', title: 'Same', updatedAt: 60 })

    await save(editor)

    expect(server.writes).toEqual([])
    expect(notices(wrapper)).toContain(en['workingCopy.loadShort'])
  })
})

describe('CollectionEditor before taking an entry offline', () => {
  it('says nothing about a copy where there is none', async () => {
    serve()
    const { editor, type } = await open()
    await type('Mine')

    const step = editor.setStatus('draft')
    await vi.waitFor(() => expect(dialogText()).toContain(en['workflow.saveToCopyFirst']))
    expect(dialogText()).not.toContain(en['workflow.copyKept'])
    expect(dialogText()).not.toContain(en['workflow.copyStays'])
    await press(en['common.cancel'])
    await step
  })

  it('lists the refused fields, each with its cause, and the way out when the input cannot be saved', async () => {
    serve()
    const { editor, type } = await open()
    await type('x'.repeat(41))

    const step = editor.setStatus('draft')
    await press(en['common.unpublish'])

    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.invalidFields_one']))
    const listed = [...document.querySelectorAll('[role="dialog"] .ui-place-list__item')]
    expect(listed.map((item) => item.textContent)).toEqual([
      `Title: ${interpolate(en['validation.overLength'], { n: 41, max: 40 })}`,
    ])
    expect(document.querySelector('[role="dialog"] .ui-place-list a')).toBeNull()
    expect(document.querySelector('[role="dialog"] .fix-line')?.textContent).toContain(en['validation.overLength.fix'])
    await press(en['common.cancel'])
    await step
  })

  it('says why the input cannot be saved for the moment, and what helps', async () => {
    serve({ failCopy: 'for now' })
    const { editor, type } = await open()
    await type('Mine')

    const step = editor.setStatus('draft')
    await press(en['common.unpublish'])

    await vi.waitFor(() => expect(dialogText()).toContain(en['workflow.inputLost']))
    const notice = refusalInDialog()
    expect(notice?.textContent ?? '').toContain(`${en['editor.notSaved']} ${en['reason.site.site-paths-building']}`)
    expect(notice?.querySelector('.fix-line')?.textContent).toContain(en['pause.wait.fix'])
    expect(notice?.classList).toContain('ui-alert--warning')
    expect(dialogText()).not.toContain(en['workflow.saveRefused'])
    await press(en['common.cancel'])
    await step
  })

  it('keeps the input when the status cannot be written without it either', async () => {
    const server = serve({ failCopy: true })
    unregisterAll.push(registerEndpoint('/api/posts/p1', { method: 'PATCH', handler: fail }))
    const { editor, type, shown } = await open()
    await type('Mine')

    const step = editor.setStatus('draft')
    await press(en['common.unpublish'])
    await press(en['workflow.withoutInput'])
    await step
    await settle()

    expect(server.page.status).toBe('published')
    expect(shown()).toBe('Mine')
  })
})

describe('CollectionEditor applying over a page that changed', () => {
  it('saves against the copy it has just stored, so later saves are taken', async () => {
    const server = serve({ copy: copy({ title: 'Copy title' }) })
    let refused = false
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy/apply', {
        method: 'POST',
        handler: (event) => {
          if (refused) return {}
          refused = true
          server.page = record({ subtitle: 'Theirs', updatedAt: 60 })
          setResponseStatus(event, 409)
          return {
            error: 'stale',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'stale', pageChanged: true, updatedAt: 60, base: { title: 'Old title' } },
          }
        },
      }),
    )
    const { editor, type } = await open()
    await type('Mine')

    await editor.applyWorkingCopy()
    await settle(150)
    await type('Later')
    await save(editor)

    expect(server.copy?.snapshot).toMatchObject({ title: 'Later', subtitle: 'Theirs' })
  })
})

describe('CollectionEditor taking an entry offline without the input after another person changed it', () => {
  it('writes the status against the version the entry has now, and drops the input', async () => {
    const server = serve({ failCopy: true })
    const { editor, type, shown, wrapper } = await open()
    await type('Mine')
    server.page = record({ title: 'Theirs', updatedAt: 50 })

    const step = editor.setStatus('draft')
    await press(en['common.unpublish'])
    await press(en['workflow.withoutInput'])
    await step
    await settle(150)

    expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(false)
    expect(server.page).toMatchObject({ status: 'draft', title: 'Theirs' })
    expect(server.refusals).toBe(0)
    expect(shown()).toBe('Theirs')
    expect(editor.dirty).toBe(false)
  })
})

describe('CollectionEditor hearing that another person published while the form holds input', () => {
  it('asks between the working copy and the input, and says the input goes into the copy', async () => {
    const server = serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })
    const { editor, type, wrapper } = await open()
    await type('Mine')

    server.page = record({ status: 'published', updatedAt: 60 })
    await editor.checkFreshness()

    await vi.waitFor(() => expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true))
    expect(dialogText()).toContain(en['workingCopy.conflictCopy'])
    expect(dialogText()).toContain(en['workingCopy.conflictInput'])
    expect(dialogText()).toContain(en['workingCopy.publishedBody'])
    expect(dialogText()).not.toContain(en['editor.conflictBody'])
    expect(button(en['workingCopy.save'])).toBeUndefined()
    expect(button(en['workingCopy.saveIntoCopy'])).toBeDefined()
  })
})

describe('CollectionEditor reporting about a working copy', () => {
  it('says as information that publishing left the copy unpublished', async () => {
    serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })
    const { editor } = await open()

    await editor.setStatus('published')
    await settle()

    expect(useToast().items.find((toast) => toast.message === en['workingCopy.notPublished'])?.type).toBe('info')
  })

  it('names the error id of a load that failed', async () => {
    const server = serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Copy title' }) })
    const { wrapper } = await open()
    server.failReads = true

    await load(wrapper)

    expect(notices(wrapper)).toContain(en['error.idSegment'].split('{id}')[0])
  })

  it('tells of an equal copy as information', async () => {
    serve({ page: record({ status: 'draft' }), copy: copy({ title: 'Old title' }) })
    const { wrapper } = await open()

    expect(wrapper.get('.working-copy-notice').classes()).toContain('ui-alert--info')
  })
})

describe('CollectionEditor after a publish that failed', () => {
  async function failSlowly(): Promise<never> {
    await settle(700)
    throw new Error('down')
  }

  async function offered() {
    await settle(700)
    const again = await open()
    await settle(150)
    return again.wrapper.findComponent(EditorDraftOffer).exists()
  }

  it('offers no local backup when the status was all that was to be written', async () => {
    serve({ page: record({ status: 'draft' }), hold: failSlowly })
    const first = await open()
    await settle(150)

    await first.editor.setStatus('published')

    expect(first.editor.dirty).toBe(false)
    expect(store.log.filter((entry) => entry.startsWith('put'))).not.toHaveLength(0)
    first.wrapper.unmount()
    expect(await offered()).toBe(false)
  })

  it('offers no local backup after a working copy was refused', async () => {
    serve({ copy: copy({ title: 'Copy v1' }) })
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy/apply', { method: 'POST', handler: (event) => fail(event) }),
    )
    const first = await open()
    await settle(150)

    await first.editor.applyWorkingCopy()

    first.wrapper.unmount()
    expect(await offered()).toBe(false)
  })
})
