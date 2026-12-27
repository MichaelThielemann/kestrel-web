import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import { en } from '../i18n/en'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import CollectionEditor from './CollectionEditor.vue'
import WorkingCopyDialogs from './WorkingCopyDialogs.vue'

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
    fields: {
      title: titleField,
      meta: { type: 'json', required: false, unique: false, localized: true, label: 'Meta' },
      doors: { type: 'time', required: false, unique: false, localized: true, label: 'Doors' },
      starts: { type: 'datetime', required: false, unique: false, localized: true, label: 'Starts' },
      period: { type: 'dateRange', required: false, unique: false, localized: true, label: 'Period' },
      status: statusField,
    },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['meta'], tracks: [1] },
      { kind: 'row', fields: ['doors'], tracks: [1] },
      { kind: 'row', fields: ['starts'], tracks: [1] },
      { kind: 'row', fields: ['period'], tracks: [1] },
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
  refresh: () => Promise.resolve('ok' as const),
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

async function mountCopy(
  handlers: {
    apply?: Parameters<typeof registerEndpoint>[1]
    discard?: Parameters<typeof registerEndpoint>[1]
    page?: Parameters<typeof registerEndpoint>[1]
    copy?: Parameters<typeof registerEndpoint>[1]
  },
  shows = 'Copy title',
) {
  const copy = {
    collection: 'posts',
    documentId: 'p1',
    locale: 'en',
    snapshot: { title: 'Copy title', status: 'published' },
    bytes: 10,
    updatedAt: 30,
    baseUpdatedAt: 1,
    baseRevisionId: null,
    mine: false,
  }
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1', handlers.page ?? { method: 'GET', handler: () => record() }),
  )
  unregisterAll.push(registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [] }))
  unregisterAll.push(
    registerEndpoint('/api/admin/posts/p1/working-copy', handlers.copy ?? { method: 'GET', handler: () => copy }),
  )
  if (handlers.apply) unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy/apply', handlers.apply))
  if (handlers.discard) unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', handlers.discard))
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'posts', id: 'p1' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
  await vi.waitFor(() => expect(wrapper.get('input[type=text]').element).toHaveProperty('value', shows))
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

const refusal = (status: number, code: string, details?: Record<string, unknown>) =>
  answering(status, { error: 'refused', code, retryable: false, ...(details ? { details } : {}) })

describe('CollectionEditor when a working copy could not be published', () => {
  const notice = (wrapper: Awaited<ReturnType<typeof mountCopy>>['wrapper']) => wrapper.get('.editor__notices').text()
  const fixLine = (wrapper: Awaited<ReturnType<typeof mountCopy>>['wrapper']) =>
    wrapper.get('.editor__error .fix-line').text()

  it('says that it failed on the server, without advice to publish again', async () => {
    const { wrapper, editor } = await mountCopy({ apply: refusal(500, 'INTERNAL') })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyFailed']))
    expect(notice(wrapper)).toContain(en['reason.serverError'])
    expect(notice(wrapper)).not.toContain(en['editor.publishRetry'])
    expect(fixLine(wrapper)).toContain(en['reason.details.editor'])
  })

  it.each([
    ['the server refused it for', false],
    ['the form finds empty itself', true],
  ])('names the required fields %s, as an expected refusal, and marks them', async (_name, client) => {
    const { wrapper, editor } = await mountCopy({
      apply: refusal(422, 'VALIDATION', {
        reason: 'incomplete',
        gaps: [{ locale: 'en', paths: ['/title'], total: 1 }],
        total: 1,
      }),
    })
    if (client) await wrapper.get('input[type=text]').setValue('')

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['editor.notApplied']))
    expect(wrapper.get('.editor__error .ui-message-lines__message').text()).toBe(
      `${en['editor.notApplied']} ${en['gaps.copyKept']} ${en['gaps.previousOnline']} ${en['gaps.emptyList_one']}`,
    )
    expect(wrapper.findAll('.editor__error li a').map((link) => link.text())).toEqual(['Title'])
    expect(fixLine(wrapper)).toContain(en['gaps.fix.fields_one'])
    expect(wrapper.get('.editor__error').classes()).toContain('ui-alert--warning')
    expect(wrapper.get('input[type=text]').attributes('aria-invalid')).toBe('true')
  })

  it.each([
    ['publishing', true],
    ['saving', false],
  ])(
    'says what did not happen and which fields hold input that is no value when %s stops there',
    async (_name, publishing) => {
      const { wrapper, editor } = await mountCopy({})
      await wrapper.get('textarea').setValue('{ "a": ')

      await (publishing ? editor.applyWorkingCopy() : editor.save())

      const lead = publishing ? en['workingCopy.applyFailed'] : en['editor.notSaved']
      await vi.waitFor(() =>
        expect(wrapper.get('.editor__error .ui-message-lines__message').text()).toBe(
          `${lead} ${en['editor.invalidFields_one']}`,
        ),
      )
      expect(wrapper.findAll('.editor__error li a').map((link) => link.text())).toEqual(['Meta'])
      expect(wrapper.findAll('.editor__error li').map((line) => line.text())).toEqual([
        `Meta: ${en['validation.invalidJson']}`,
      ])
      expect(fixLine(wrapper)).toContain(en['validation.invalidJson.fix'])
    },
  )

  it('says that the right is missing, without asking to publish again', async () => {
    const { wrapper, editor } = await mountCopy({ apply: refusal(403, 'FORBIDDEN') })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['error.status.403']))
    expect(notice(wrapper)).toContain(en['workingCopy.applyFailed'])
    expect(notice(wrapper)).not.toContain(en['editor.publishRetry'])
    expect(fixLine(wrapper)).toContain(en['workingCopy.discardFailedRight'])
    expect(wrapper.get('.editor__error').classes()).toContain('ui-alert--warning')
  })

  it.each([403, 429])('does not call the result unknown when a proxy refused the publish with %i', async (status) => {
    const { wrapper, editor } = await mountCopy({ apply: answering(status, { message: 'blocked' }) })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyFailed']))
    expect(notice(wrapper)).not.toContain(en['workingCopy.applyUnknown'])
  })

  it('calls the result unknown when the server gave no answer', async () => {
    const { wrapper, editor } = await mountCopy({ apply: answering(502, { message: 'bad gateway' }) })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyUnknown']))
    expect(fixLine(wrapper)).toContain(en['workingCopy.applyUnknown.fix'])
    expect(wrapper.get('.editor__error').classes()).toContain('ui-alert--warning')
    expect(notice(wrapper)).not.toContain(en['workingCopy.applyFailed'])
    expect(notice(wrapper)).not.toContain(en['editor.publishRetry'])
  })

  it('says it is published when only reading it back failed', async () => {
    const state = { applied: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.applied) return record()
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      },
      apply: {
        method: 'POST',
        handler: () => {
          state.applied = true
          return record({ title: 'Copy title', updatedAt: 40 })
        },
      },
    })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(editor.workingCopy.canApply).toBe(false)
    expect(editor.dirty).toBe(false)
    expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Copy title')
    expect(editor.locale in editor.translations && editor.translations[editor.locale]).toBe(true)
    expect(notice(wrapper)).toBe('')
  })

  const copyChanged = refusal(409, 'CONFLICT', { reason: 'stale', copy: {}, updatedAt: 31 })

  it('says what the server corrected in the values it published, and keeps the entry free of it', async () => {
    const applied = record({ title: 'Copy title', updatedAt: 40 })
    const { wrapper, editor } = await mountCopy({
      page: { method: 'GET', handler: () => applied },
      apply: answering(200, {
        ...applied,
        _corrected: {
          corrections: [
            { path: '/title', written: 'Copy title', changes: ['control-characters'], removed: ['U+0000'] },
          ],
          total: 1,
        },
      }),
    })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(wrapper.find('[data-test="editor-corrected"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="editor-corrected"]').text()).toContain(
      'Title: Removed null character, which cannot be stored.',
    )
    expect(editor.dirty).toBe(false)
  })

  it('says that the copy no longer exists, not that the previous version stays live', async () => {
    const state = { gone: false }
    const { wrapper, editor } = await mountCopy({
      page: { method: 'GET', handler: () => record(state.gone ? { title: 'Published elsewhere', updatedAt: 40 } : {}) },
      copy: {
        method: 'GET',
        handler: () =>
          state.gone
            ? null
            : {
                collection: 'posts',
                documentId: 'p1',
                locale: 'en',
                snapshot: { title: 'Copy title' },
                updatedAt: 30,
                baseUpdatedAt: 1,
                baseRevisionId: null,
                mine: false,
              },
      },
      apply: {
        method: 'POST',
        handler: (event) => {
          state.gone = true
          setResponseStatus(event, 404)
          return { error: 'no working copy', code: 'NOT_FOUND', retryable: false }
        },
      },
    })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyCopyGone']))
    expect(notice(wrapper)).toContain(en['workingCopy.viewCurrent'])
    expect(notice(wrapper)).not.toContain(en['workingCopy.applyFailed'])
    expect(editor.workingCopy.pending).toBe(false)
    expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Published elsewhere')
  })

  it('keeps the cause when the changed copy cannot be read, and offers to reload until a later read succeeds', async () => {
    const state = { refused: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.refused) return record()
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      },
      apply: {
        method: 'POST',
        handler: (event) => {
          state.refused = true
          return copyChanged.handler(event)
        },
      },
    })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyCopyChanged']))
    expect(notice(wrapper)).toContain(en['workingCopy.viewUnread'])
    expect(notice(wrapper)).not.toContain(en['workingCopy.viewCurrent'])
    expect(wrapper.find('[data-test="editor-reload-page"]').exists()).toBe(true)

    await wrapper.get('input[type=text]').setValue('Typed after the refusal')

    expect(notice(wrapper)).toContain(en['workingCopy.viewUnread'])
    expect(wrapper.find('[data-test="editor-reload-page"]').exists()).toBe(true)

    state.refused = false
    await editor.sync()

    await vi.waitFor(() => expect(wrapper.find('[data-test="editor-reload-page"]').exists()).toBe(false))
    expect(notice(wrapper)).not.toContain(en['workingCopy.applyCopyChanged'])
  })

  it('says how to go on when the changed entry cannot be compared with the copy', async () => {
    const state = { refused: false, missed: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.refused || state.missed) return record()
          state.missed = true
          setResponseStatus(event, 404)
          return { error: 'gone', code: 'NOT_FOUND', retryable: false }
        },
      },
      apply: {
        method: 'POST',
        handler: (event) => {
          state.refused = true
          setResponseStatus(event, 409)
          return {
            error: 'page changed',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'stale', pageChanged: true },
          }
        },
      },
    })

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.applyPageChanged']))
    expect(fixLine(wrapper)).toContain(en['workingCopy.applyPageChanged.fix'])
  })

  it('drops the notice about an old view once the entry read in the background has the values on screen, and keeps the input', async () => {
    const state = { gone: false, unread: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.unread) return record(state.gone ? { title: 'Copy title', updatedAt: 40 } : {})
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      },
      copy: {
        method: 'GET',
        handler: () =>
          state.gone
            ? null
            : {
                collection: 'posts',
                documentId: 'p1',
                locale: 'en',
                snapshot: { title: 'Copy title' },
                updatedAt: 30,
                baseUpdatedAt: 1,
                baseRevisionId: null,
                mine: false,
              },
      },
      apply: {
        method: 'POST',
        handler: (event) => {
          Object.assign(state, { gone: true, unread: true })
          setResponseStatus(event, 404)
          return { error: 'no working copy', code: 'NOT_FOUND', retryable: false }
        },
      },
    })
    await editor.applyWorkingCopy()
    await vi.waitFor(() => expect(notice(wrapper)).toContain(en['workingCopy.viewUnread']))
    await wrapper.get('input[type=text]').setValue('Typed after the refusal')

    state.unread = false
    document.dispatchEvent(new Event('visibilitychange'))

    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    expect(wrapper.find('[data-test="editor-reload-page"]').exists()).toBe(false)
    expect(notice(wrapper)).not.toContain(en['workingCopy.viewUnread'])
    expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Typed after the refusal')
  })

  it('marks the language it published when the entry cannot be read back', async () => {
    const state = { applied: false }
    const { editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.applied) return record({ _translations: { en: false } })
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      },
      apply: {
        method: 'POST',
        handler: () => {
          state.applied = true
          return record({ title: 'Copy title', updatedAt: 40 })
        },
      },
    })
    expect(editor.translations.en).toBe(false)

    await editor.applyWorkingCopy()

    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    expect(editor.translations.en).toBe(true)
  })
})

describe('CollectionEditor publishing a working copy while a field is being typed into', () => {
  it('keeps JSON that is not complete yet when the entry is read back with the same value', async () => {
    let answer: () => void = () => {}
    const state = { applied: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: () => record({ meta: { a: 1 }, ...(state.applied ? { title: 'Copy title', updatedAt: 40 } : {}) }),
      },
      apply: {
        method: 'POST',
        handler: () =>
          new Promise((resolve) => {
            answer = () => {
              state.applied = true
              resolve(record({ meta: { a: 1 }, title: 'Copy title', updatedAt: 40 }))
            }
          }),
      },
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
    const { wrapper, editor } = await mountCopy({
      discard: answering(status, { error: 'refused', code, retryable: false }, 'DELETE'),
    })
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

  it('shows the entry without its copy when only reading it again after a discard failed', async () => {
    const state = { discarded: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.discarded) return record()
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      },
      discard: {
        method: 'DELETE',
        handler: () => {
          state.discarded = true
          return {}
        },
      },
    })
    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit(
      'discard',
    )

    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    await vi.waitFor(() => expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Old title'))
    expect(editor.dirty).toBe(false)
    expect(wrapper.get('.editor__notices').text()).toBe('')
  })

  it('keeps the dialog open and busy until the entry has been read again', async () => {
    const state = { discarded: false }
    let answer = () => {}
    const answered = new Promise<void>((resolve) => {
      answer = resolve
    })
    const { editor, wrapper } = await mountCopy({
      page: {
        method: 'GET',
        handler: async () => {
          if (state.discarded) await answered
          return record()
        },
      },
      copy: {
        method: 'GET',
        handler: () =>
          state.discarded
            ? null
            : {
                collection: 'posts',
                documentId: 'p1',
                locale: 'en',
                snapshot: { title: 'Copy title' },
                updatedAt: 30,
                baseUpdatedAt: 1,
                baseRevisionId: null,
                mine: false,
              },
      },
      discard: {
        method: 'DELETE',
        handler: () => {
          state.discarded = true
          return {}
        },
      },
    })
    editor.askDiscardWorkingCopy()
    const button = () => document.body.querySelector<HTMLButtonElement>('[data-test="working-copy-discard-confirm"]')
    await vi.waitFor(() => expect(button()).not.toBeNull())
    button()!.click()
    await vi.waitFor(() => expect(state.discarded).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(button()?.getAttribute('aria-busy')).toBe('true')
    expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Copy title')

    answer()

    await vi.waitFor(() => expect(button()).toBeNull())
    expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Old title')
  })

  it('does not bring the copy of an offline entry back when reading it again fails', async () => {
    const state = { discarded: false }
    const { wrapper, editor } = await mountCopy(
      {
        page: {
          method: 'GET',
          handler: (event) => {
            if (!state.discarded) return record({ status: 'draft' })
            setResponseStatus(event, 500)
            return { error: 'boom', code: 'INTERNAL', retryable: false }
          },
        },
        discard: {
          method: 'DELETE',
          handler: () => {
            state.discarded = true
            return {}
          },
        },
      },
      'Old title',
    )
    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(true))

    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit(
      'discard',
    )

    await vi.waitFor(() => expect(wrapper.get('.editor__notices').text()).toBe(''))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(editor.workingCopy.pending).toBe(false)
    expect(wrapper.get('.editor__notices').text()).toBe('')
  })

  it.each([
    ['the entry is read again', false],
    ['reading the entry again fails', true],
  ])('takes discarded input off the screen when %s', async (_name, unread) => {
    const state = { discarded: false }
    const { wrapper, editor } = await mountCopy({
      page: {
        method: 'GET',
        handler: (event) => {
          if (!state.discarded || !unread) return record()
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      },
      copy: {
        method: 'GET',
        handler: () =>
          state.discarded
            ? null
            : {
                collection: 'posts',
                documentId: 'p1',
                locale: 'en',
                snapshot: { title: 'Copy title' },
                updatedAt: 30,
                baseUpdatedAt: 1,
                baseRevisionId: null,
                mine: false,
              },
      },
      discard: {
        method: 'DELETE',
        handler: () => {
          state.discarded = true
          return {}
        },
      },
    })
    const inputs = (key: string) =>
      wrapper.findAll<HTMLInputElement>(`[data-field-key="${key}"] input:not([type=hidden])`)
    const time = (key: string) => wrapper.get<HTMLInputElement>(`[data-field-key="${key}"] .ui-time input`)
    await wrapper.get('textarea').setValue('{ "a": ')
    for (const [key, typed] of [
      ['doors', '25:99'],
      ['starts', '10:00'],
      ['period', '11:00'],
    ] as const) {
      await time(key).setValue(typed)
      await time(key).trigger('blur')
    }
    expect(editor.dirty).toBe(true)

    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit(
      'discard',
    )

    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    await vi.waitFor(() => expect(wrapper.get('textarea').element.value).toBe(''))
    expect(
      ['doors', 'starts', 'period'].flatMap((key) => inputs(key).map((input) => input.element.value)).filter(Boolean),
    ).toEqual([])
    expect(wrapper.findAll('[aria-invalid="true"]')).toEqual([])
    expect(editor.dirty).toBe(false)
  })

  it('says to try again after a failure of the server', async () => {
    const { dialog } = await discard(500, 'INTERNAL')

    expect(dialog()).toContain(`${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}`)
  })

  it.each([403, 429])('does not call the result unknown when a proxy refused the discard with %i', async (status) => {
    const { wrapper, editor } = await mountCopy({ discard: answering(status, { message: 'blocked' }, 'DELETE') })
    editor.askDiscardWorkingCopy()
    const confirm = () => document.body.querySelector<HTMLButtonElement>('[data-test="working-copy-discard-confirm"]')
    await vi.waitFor(() => expect(confirm()).not.toBeNull())
    confirm()!.click()
    const dialog = () => document.body.querySelector('[role="dialog"]')?.textContent ?? ''

    await vi.waitFor(() => expect(dialog()).toContain(en['workingCopy.discardFailed']))
    expect(dialog()).not.toContain(en['workingCopy.discardUnknown'])
    expect(wrapper.find('.editor__error').exists()).toBe(false)
  })

  it('calls the result unknown when the server gave no answer in time, and repeating safe', async () => {
    const { wrapper, editor } = await mountCopy({ discard: answering(504, { message: 'gateway timeout' }, 'DELETE') })
    editor.askDiscardWorkingCopy()
    const confirm = () => document.body.querySelector<HTMLButtonElement>('[data-test="working-copy-discard-confirm"]')
    await vi.waitFor(() => expect(confirm()).not.toBeNull())
    confirm()!.click()
    const dialog = () => document.body.querySelector('[role="dialog"]')?.textContent ?? ''

    await vi.waitFor(() => expect(dialog()).toContain(en['workingCopy.discardUnknown']))
    expect(dialog()).toContain(en['workingCopy.discardUnknown.fix'])
    expect(dialog()).not.toContain(en['workingCopy.discardFailed'])
    expect(wrapper.find('.editor__error').exists()).toBe(false)
  })

  it('says the copy no longer exists, and shows the entry, when there is none to discard', async () => {
    const state = { gone: false }
    const { wrapper, editor } = await mountCopy({
      copy: {
        method: 'GET',
        handler: () =>
          state.gone
            ? null
            : {
                collection: 'posts',
                documentId: 'p1',
                locale: 'en',
                snapshot: { title: 'Copy title' },
                updatedAt: 30,
                baseUpdatedAt: 1,
                baseRevisionId: null,
                mine: false,
              },
      },
      discard: {
        method: 'DELETE',
        handler: (event) => {
          state.gone = true
          setResponseStatus(event, 404)
          return { error: 'no working copy', code: 'NOT_FOUND', retryable: false }
        },
      },
    })
    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit(
      'discard',
    )

    await vi.waitFor(() => expect(wrapper.get('.editor__notices').text()).toContain(en['workingCopy.discardGone']))
    expect(editor.workingCopy.pending).toBe(false)
  })

  it('shows the sign-in notice when the session has expired', async () => {
    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({
          token: 'seeded-token',
          identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } },
        }),
      }),
    )
    await useAuth().login('ada', 'secret')
    onTestFinished(() => useAuth().reset())
    const { wrapper, editor } = await mountCopy({
      discard: answering(401, { error: 'not authenticated', code: 'UNAUTHENTICATED', retryable: false }, 'DELETE'),
    })
    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit(
      'discard',
    )

    await vi.waitFor(() => expect(wrapper.find('.editor__session').exists()).toBe(true))
    expect(wrapper.get('.editor__session').text()).toContain(en['error.sessionExpired.fix'])
    expect(wrapper.get('.editor__error').text()).toContain(en['workingCopy.discardFailed'])
    expect(wrapper.get('.editor__notices').text()).not.toContain(en['workingCopy.discardFailedRetry'])
    expect(document.body.querySelector('[data-test="working-copy-discard-confirm"]')).toBeNull()
  })
})

describe('CollectionEditor applying a working copy whose entry changed meanwhile', () => {
  it('reads the delivery state again, so the header no longer claims the entry is live once it went offline', async () => {
    const state = { page: record(), deliveryReads: 0 }
    const copy = {
      collection: 'posts',
      documentId: 'p1',
      locale: 'en',
      snapshot: { title: 'Copy title', status: 'published' },
      bytes: 10,
      updatedAt: 30,
      baseUpdatedAt: 1,
      baseRevisionId: null,
      mine: false,
    }
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => state.page }))
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/publish-status', {
        method: 'GET',
        handler: () => {
          state.deliveryReads += 1
          return []
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'GET', handler: () => copy }))
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy/apply', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 409)
          return {
            error: 'stale',
            code: 'CONFLICT',
            retryable: false,
            details: {
              reason: 'stale',
              pageChanged: true,
              updatedAt: 5,
              base: { title: 'Old title', status: 'published' },
            },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'posts', id: 'p1' },
      attachTo: document.body,
    })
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
    onTestFinished(() => {
      posts.published = false
    })
    const state = { page: record(), applied: false }
    const copy = {
      collection: 'posts',
      documentId: 'p1',
      locale: 'en',
      snapshot: { title: 'Copy title', status: 'published' },
      bytes: 10,
      updatedAt: 30,
      baseUpdatedAt: 1,
      baseRevisionId: null,
      mine: false,
    }
    const delivered = {
      type: 'posts',
      docId: 'p1',
      locale: 'en',
      state: 'live',
      path: '/p',
      error: null,
      publishedAt: 1,
      stale: false,
      staleSince: null,
      staleFailed: false,
      staleError: null,
      dependencies: null,
      withheld: null,
      updatedAt: 1,
      sourceUpdatedAt: 1,
    }
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => state.page }))
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [delivered] }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy', {
        method: 'GET',
        handler: () => (state.applied ? null : copy),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy/apply', {
        method: 'POST',
        handler: () => {
          state.applied = true
          state.page = record({ title: 'Copy title', updatedAt: 40 })
          return {
            ...state.page,
            _events: { status: 'queued', pipelines: [{ pipeline: 'publishPost', status: 'queued' }] },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'posts', id: 'p1' },
      attachTo: document.body,
    })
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
    onTestFinished(() => {
      posts.published = false
    })
    const state = { discarded: false }
    const copy = {
      collection: 'posts',
      documentId: 'p1',
      locale: 'en',
      snapshot: { title: 'Copy title', status: 'published' },
      bytes: 10,
      updatedAt: 30,
      baseUpdatedAt: 1,
      baseRevisionId: null,
      mine: false,
    }
    const delivered = {
      type: 'posts',
      docId: 'p1',
      locale: 'en',
      state: 'live',
      path: '/p',
      error: null,
      publishedAt: 1,
      stale: false,
      staleSince: null,
      staleFailed: false,
      staleError: null,
      dependencies: null,
      withheld: null,
      updatedAt: 1,
      sourceUpdatedAt: null,
    }
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => record() }))
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/publish-status', { method: 'GET', handler: () => [delivered] }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy', {
        method: 'GET',
        handler: () => (state.discarded ? null : copy),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/posts/p1/working-copy', {
        method: 'DELETE',
        handler: () => {
          state.discarded = true
          return {}
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'posts', id: 'p1' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
    await vi.waitFor(() => expect(editor.delivery).not.toBeNull())

    editor.askDiscardWorkingCopy()
    boundaryCast<{ $emit: (name: 'discard') => void }>(wrapper.findComponent(WorkingCopyDialogs).vm, 'json').$emit(
      'discard',
    )

    await vi.waitFor(() => expect(state.discarded).toBe(true))
    await vi.waitFor(() => expect(editor.workingCopy.pending).toBe(false))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(editor.deliveryWait).toBeNull()
  })
})

describe('CollectionEditor with a stored address above its bound', () => {
  const long = 'a'.repeat(300)

  async function retitle(live: boolean) {
    const posts = schema.collections[0]
    if (posts === undefined) throw new Error('no collection')
    posts.fields.slug = { type: 'slug', required: false, unique: false, localized: true, label: 'Address' }
    posts.fieldLayout?.push({ kind: 'row', fields: ['slug'], tracks: [1] })
    onTestFinished(() => {
      delete posts.fields.slug
      posts.fieldLayout?.pop()
    })
    const bodies: unknown[] = []
    const stored = record({ slug: long, status: live ? 'published' : 'draft' })
    const write = (event: Parameters<typeof readBody>[0]) =>
      readBody(event).then((body: unknown) => {
        bodies.push(body)
        return { ...stored, updatedAt: 2 }
      })
    unregisterAll.push(registerEndpoint('/api/posts/p1', { method: 'PATCH', handler: write }))
    unregisterAll.push(registerEndpoint('/api/admin/posts/p1/working-copy', { method: 'PUT', handler: write }))
    const { wrapper } = await mountCopy(
      { page: { method: 'GET', handler: () => stored }, copy: { method: 'GET', handler: () => null } },
      'Old title',
    )
    const slug = () => wrapper.get('[data-field-key="slug"]')
    await wrapper.get('input[type=text]').setValue('New title')
    await wrapper.get('form').trigger('submit')
    return { wrapper, slug, bodies }
  }

  it('saves a change of the title of a draft without the address and only warns about it', async () => {
    const { slug, bodies } = await retitle(false)

    await vi.waitFor(() => expect(bodies).toEqual([expect.objectContaining({ title: 'New title' })]))
    expect(bodies[0]).not.toHaveProperty('slug')
    expect(slug().find('.ui-field__warning').exists()).toBe(true)
    expect(slug().find('.ui-field__error').exists()).toBe(false)
  })

  it('refuses the change on a live entry, whose working copy carries the address into the publish', async () => {
    const { wrapper, slug, bodies } = await retitle(true)

    await vi.waitFor(() => expect(wrapper.find('.editor__error').exists()).toBe(true))
    expect(wrapper.get('.editor__error').text()).toContain('Address')
    expect(slug().find('.ui-field__error').exists()).toBe(true)
    expect(bodies).toEqual([])
  })

  function addressField() {
    const posts = schema.collections[0]
    if (posts === undefined) throw new Error('no collection')
    posts.fields.slug = { type: 'slug', required: false, unique: false, localized: true, label: 'Address' }
    posts.fieldLayout?.push({ kind: 'row', fields: ['slug'], tracks: [1] })
    onTestFinished(() => {
      delete posts.fields.slug
      posts.fieldLayout?.pop()
    })
    return posts
  }

  it('sends only the changed title of a language that was begun, not its stored address', async () => {
    addressField()
    const bodies: unknown[] = []
    const stored = record({ slug: long, status: 'draft', _translations: { en: false } })
    unregisterAll.push(
      registerEndpoint('/api/posts/p1', {
        method: 'PATCH',
        handler: (event) =>
          readBody(event).then((body: unknown) => {
            bodies.push(body)
            return stored
          }),
      }),
    )
    const { wrapper } = await mountCopy(
      { page: { method: 'GET', handler: () => stored }, copy: { method: 'GET', handler: () => null } },
      'Old title',
    )

    await wrapper.get('input[type=text]').setValue('New title')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(bodies).toEqual([{ locale: 'en', title: 'New title' }]))
  })

  it('refuses the address a record deleted meanwhile is created again with', async () => {
    const posts = addressField()
    posts.capabilities.create = { method: 'POST', path: '/posts' }
    onTestFinished(() => {
      delete posts.capabilities.create
    })
    const created: unknown[] = []
    const stored = record({ slug: long, status: 'draft' })
    let deleted = false
    const gone = (event: Parameters<typeof setResponseStatus>[0]) => {
      setResponseStatus(event, 404)
      return { error: 'gone', code: 'NOT_FOUND', retryable: false }
    }
    unregisterAll.push(registerEndpoint('/api/posts/p1', { method: 'PATCH', handler: gone }))
    unregisterAll.push(
      registerEndpoint('/api/posts', {
        method: 'POST',
        handler: (event) =>
          readBody(event).then((body: unknown) => {
            created.push(body)
            return stored
          }),
      }),
    )
    const { wrapper } = await mountCopy(
      {
        page: { method: 'GET', handler: (event) => (deleted ? gone(event) : stored) },
        copy: { method: 'GET', handler: () => null },
      },
      'Old title',
    )
    const recreate = () =>
      [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === en['editor.conflictRecreate'],
      )
    deleted = true

    await wrapper.get('input[type=text]').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(recreate()).toBeDefined())
    expect(wrapper.get('[data-field-key="slug"]').find('.ui-field__error').exists()).toBe(true)
    recreate()?.click()

    await vi.waitFor(() => expect(wrapper.get('.editor__error').text()).toContain('Address'))
    expect(created).toEqual([])
  })
})
