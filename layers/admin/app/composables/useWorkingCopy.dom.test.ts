import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { capabilityResolver } from '../utils/capabilities'
import { fakeDeps, fullAccessSchema } from '../actions/__fixtures__/fake-deps'
import type { AgreedParts } from '../utils/undeclared-consent'
import type { WorkingCopyView } from '../utils/working-copy'
import { useWorkingCopy } from './useWorkingCopy'

const verbs = {
  workingCopy: { method: 'GET', path: '/admin/blog/:id/working-copy' },
  saveWorkingCopy: { method: 'PUT', path: '/admin/blog/:id/working-copy' },
  applyWorkingCopy: { method: 'POST', path: '/admin/blog/:id/working-copy/apply' },
  discardWorkingCopy: { method: 'DELETE', path: '/admin/blog/:id/working-copy' },
}
const capabilities = capabilityResolver(
  boundaryCast<AdminSchema>(
    {
      ...fullAccessSchema,
      collections: fullAccessSchema.collections.map((collection) =>
        collection.name === 'blog'
          ? { ...collection, capabilities: { ...collection.capabilities, ...verbs } }
          : collection,
      ),
    },
    'json',
  ),
)

const copy: WorkingCopyView = {
  collection: 'blog',
  documentId: 'a1',
  locale: 'de',
  snapshot: { title: 'Neu', status: 'draft' },
  updatedAt: 30,
  baseUpdatedAt: 10,
  baseRevisionId: null,
  mine: false,
}
const liveRow = boundaryCast<Document>(
  { id: 'a1', title: 'Alt', status: 'published', updatedAt: 10, createdAt: 1 },
  'json',
)
const offlineRow = boundaryCast<Document>(
  { id: 'a1', title: 'Alt', status: 'draft', updatedAt: 10, createdAt: 1 },
  'json',
)

function error(status: number, code: string, details?: Record<string, unknown>): Error {
  return Object.assign(new Error(code), {
    status,
    name: 'ApiError',
    data: { error: code, code, retryable: false, ...(details ? { details } : {}) },
  })
}

function setup(
  responses: Array<unknown | Error>,
  dirty = false,
  fourEyes = false,
  caps = capabilities,
  published = false,
  partial = false,
  consent: { agreed?: number; answer?: boolean } = {},
) {
  const agree = vi.fn(() => Promise.resolve(consent.answer === true))
  const { deps, calls, toast } = fakeDeps(responses, caps)
  const reload = vi.fn(() => Promise.resolve())
  const named: AgreedParts = { stored: [], unsaved: [], unhidden: 0 }
  const save = vi.fn(() => Promise.resolve({ ok: true, ...(consent.agreed === undefined ? {} : { agreed: named }) }))
  const warn = vi.fn()
  const warnUnread = vi.fn()
  const takeUnread = vi.fn()
  const signedOut = vi.fn()
  const pageChanged = vi.fn(() => Promise.resolve())
  const status = ref<unknown>()
  const state = useWorkingCopy({
    deps,
    collection: 'blog',
    id: 'a1',
    locale: ref('de'),
    mode: ref<'multi' | 'single'>('multi'),
    workflow: ref({ field: 'status', live: 'published', draft: 'draft' }),
    dirty: () => dirty,
    save,
    reload,
    sync: reload,
    applying: () => Promise.resolve(),
    applied: reload,
    warn,
    warnUnread,
    takeUnread,
    signedOut,
    fourEyes: () => fourEyes,
    partial: () => partial,
    pageChanged,
    savedStatus: () => status.value,
    hold: (work) => work(),
    published: () => Promise.resolve(published),
    agreedNumber: (agreed) => (agreed === named ? consent.agreed : undefined),
    agree,
  })
  const read = state.overlay
  state.overlay = async (row, background) => {
    const shown = await read(row, background)
    state.commit(shown)
    status.value = Reflect.get(shown, 'status')
    return shown
  }
  return { state, calls, toast, reload, save, warn, warnUnread, takeUnread, pageChanged, agree }
}

describe('useWorkingCopy: reading', () => {
  it("shows the copy over a live entry, under the copy's updatedAt, and keeps the live status", async () => {
    const { state, calls } = setup([copy])
    const shown = await state.overlay(liveRow, false)
    expect(calls[0]).toMatchObject({
      route: { method: 'GET', path: '/admin/blog/a1/working-copy' },
      query: { locale: 'de' },
    })
    expect(shown).toMatchObject({ title: 'Neu', status: 'published', updatedAt: 30 })
    expect(state.view.value).toMatchObject({ pending: true, live: true, canApply: true, canDiscard: true, mine: false })
  })

  it('keeps the entry as it is when there is no copy, and saves into one while it is live', async () => {
    const { state } = setup([null])
    expect(await state.overlay(liveRow, false)).toBe(liveRow)
    expect(state.view.value).toMatchObject({ pending: false, live: true, canApply: false })
    expect(state.writesCopy(['title'])).toBe(true)
    expect(state.writesCopy(['status'])).toBe(false)
  })

  it('does not show a copy left behind by a page that is offline, and saves the entry itself', async () => {
    const { state } = setup([copy])
    expect(await state.overlay(offlineRow, false)).toBe(offlineRow)
    expect(state.view.value).toMatchObject({ pending: true, live: false, canApply: false, canDiscard: true })
    expect(state.writesCopy(['title'])).toBe(false)
  })

  it('treats a caller who may not read copies as having none', async () => {
    const { state } = setup([error(403, 'FORBIDDEN')])
    expect(await state.overlay(liveRow, false)).toBe(liveRow)
    expect(state.view.value.pending).toBe(false)
  })

  it('turns a saved copy into the row the editor shows', async () => {
    const { state } = setup([null])
    await state.overlay(liveRow, false)
    expect(state.adopt({ ...copy, updatedAt: 31 })).toMatchObject({ title: 'Neu', updatedAt: 31, status: 'published' })
    expect(state.adopt({ id: 'a1' })).toBeNull()
    expect(state.view.value.pending).toBe(true)
  })
})

describe('useWorkingCopy: applying', () => {
  it('sends the updatedAt of the copy, announces it and reads the entry again', async () => {
    const { state, calls, toast, reload } = setup([copy, { id: 'a1' }])
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(true)
    expect(calls[1]).toMatchObject({
      route: { method: 'POST', path: '/admin/blog/a1/working-copy/apply' },
      query: { locale: 'de', expectedUpdatedAt: 30 },
    })
    expect(toast.success).toHaveBeenCalledWith('workingCopy.applied')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('says that fields the account does not see were published with it', async () => {
    const { state, toast } = setup([copy, { id: 'a1' }], false, false, capabilities, false, true)
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('workingCopy.appliedPartial')
  })

  it('saves unsaved edits into the copy first, and stops when that fails', async () => {
    const withEdits = setup([copy], true)
    await withEdits.state.overlay(liveRow, false)
    withEdits.save.mockResolvedValueOnce({ ok: false })
    expect(await withEdits.state.apply()).toBe(false)
    expect(withEdits.save).toHaveBeenCalledTimes(1)
    expect(withEdits.calls).toHaveLength(1)
  })

  const lost = new ApiError(504, 'no answer', 'HTTP', false, undefined, undefined, undefined, {
    reached: false,
    write: true,
  })
  const gone = error(404, 'NOT_FOUND')

  it('says the copy is already published when the unanswered apply arrived', async () => {
    const { state, toast, warn } = setup([copy, lost, gone], false, false, capabilities, true)
    await state.overlay(liveRow, false)
    await expect(state.apply()).rejects.toBe(lost)
    expect(await state.apply()).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('workingCopy.alreadyApplied')
    expect(warn).not.toHaveBeenCalled()
  })

  it.each([
    ['the entry does not show the copy', [copy, lost, gone], false, 2],
    ['no answer went missing', [copy, gone], true, 1],
  ])('keeps the refusal when %s', async (_title, responses, published, tries) => {
    const { state, toast, warn } = setup(responses, false, false, capabilities, published)
    await state.overlay(liveRow, false)
    if (tries === 2) await state.apply().catch(() => {})
    expect(await state.apply()).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('blocks the button after a refusal because the person saved into the copy', async () => {
    const { state, reload } = setup([copy, error(409, 'CONFLICT', { reason: 'sameActor' })])
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(false)
    expect(state.view.value.blocked).toBe('sameActor')
    expect(reload).not.toHaveBeenCalled()
  })

  it('reads the entry again and says so when the copy was saved again or the page changed', async () => {
    const changed = setup([copy, error(409, 'CONFLICT', { reason: 'stale', copy })])
    await changed.state.overlay(liveRow, false)
    await changed.state.apply()
    expect(changed.reload).toHaveBeenCalledTimes(1)
    expect(changed.warn).toHaveBeenCalledWith({
      message: 'workingCopy.applyCopyChanged workingCopy.viewCurrent',
      fix: 'workingCopy.applyCopyChanged.fix',
    })

    const moved = setup([copy, error(409, 'CONFLICT', { reason: 'stale', updatedAt: 40 })])
    await moved.state.overlay(liveRow, false)
    await moved.state.apply()
    expect(moved.pageChanged).toHaveBeenCalledWith(copy, undefined)
    expect(moved.warn).not.toHaveBeenCalled()
  })

  it('hands the snapshot the refusal carries to the merge, so a person without the right to read revisions still gets a three-way merge', async () => {
    const base = { title: 'Live' }
    const moved = setup([copy, error(409, 'CONFLICT', { reason: 'stale', pageChanged: true, updatedAt: 40, base })])
    await moved.state.overlay(liveRow, false)
    await moved.state.apply()
    expect(moved.pageChanged).toHaveBeenCalledWith(copy, base)
  })

  it('blocks the button up front for the person who saved into the copy when applying needs a second person', async () => {
    const own = setup([{ ...copy, mine: true }], false, true)
    await own.state.overlay(liveRow, false)
    expect(own.state.view.value).toMatchObject({ blocked: 'sameActor', canApply: true })
    const other = setup([copy], false, true)
    await other.state.overlay(liveRow, false)
    expect(other.state.view.value.blocked).toBeNull()
    const free = setup([{ ...copy, mine: true }], false, false)
    await free.state.overlay(liveRow, false)
    expect(free.state.view.value.blocked).toBeNull()
  })

  it('shows the apply button as blocked for a person without the right to publish', async () => {
    const withoutApply = capabilityResolver(
      boundaryCast<AdminSchema>(
        {
          ...fullAccessSchema,
          collections: fullAccessSchema.collections.map((collection) =>
            collection.name === 'blog'
              ? { ...collection, capabilities: { ...collection.capabilities, ...verbs, applyWorkingCopy: undefined } }
              : collection,
          ),
        },
        'json',
      ),
    )
    const { state } = setup([copy], false, false, withoutApply)
    await state.overlay(liveRow, false)
    expect(state.view.value).toMatchObject({ pending: true, canApply: false, blocked: 'noRight' })
  })

  it('does nothing without a copy or while the entry is offline', async () => {
    const offline = setup([copy])
    await offline.state.overlay(offlineRow, false)
    expect(await offline.state.apply()).toBe(false)
    expect(offline.calls).toHaveLength(1)
  })
})

describe('useWorkingCopy: discarding', () => {
  it('deletes the copy it read and reads the entry again', async () => {
    const { state, calls, toast, reload } = setup([copy, null])
    await state.overlay(liveRow, false)
    state.askDiscard()
    expect(state.discardOpen.value).toBe(true)
    await state.discard()
    expect(calls[1]).toMatchObject({
      route: { method: 'DELETE', path: '/admin/blog/a1/working-copy' },
      query: { locale: 'de', expectedUpdatedAt: 30 },
    })
    expect(toast.success).toHaveBeenCalledWith('workingCopy.discarded')
    expect(reload).toHaveBeenCalledTimes(1)
    expect(state.discardOpen.value).toBe(false)
  })

  it('keeps a copy that was saved again meanwhile and shows its current state', async () => {
    const { state, warn, reload } = setup([copy, error(409, 'CONFLICT', { reason: 'stale', copy })])
    await state.overlay(liveRow, false)
    await state.discard()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith({
      message: 'workingCopy.discardStale workingCopy.viewCurrent',
      fix: 'workingCopy.discardStale.fix',
    })
  })
})

describe('useWorkingCopy: applying over content without a field', () => {
  const refused = (total: number) => error(409, 'CONFLICT', { reason: 'undeclared', places: [], total, unhidden: 1 })
  const applies = (calls: { route: { path: string }; query?: unknown }[]) =>
    calls.filter(({ route }) => route.path.endsWith('/apply')).map(({ query }) => query)
  const base = { locale: 'de', expectedUpdatedAt: 30 }

  it('asks with the number of the server and applies the copy once that is agreed to', async () => {
    const { state, calls, toast, agree } = setup(
      [copy, refused(2), liveRow],
      false,
      false,
      capabilities,
      false,
      false,
      { answer: true },
    )
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(true)
    expect(agree).toHaveBeenCalledExactlyOnceWith({ total: 2, unhidden: 1, places: [] }, false)
    expect(applies(calls)).toEqual([base, { ...base, dropUndeclared: 2 }])
    expect(toast.success).toHaveBeenCalledWith('workingCopy.applied')
  })

  it('leaves the published version and says nothing when the answer is no', async () => {
    const { state, calls, toast, warn } = setup([copy, refused(2)])
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(false)
    expect(applies(calls)).toEqual([base])
    expect([toast.success, toast.error, warn].flatMap(({ mock }) => mock.calls)).toEqual([])
    expect(state.view.value.applying).toBe(false)
  })

  it('does not ask again for what the save before it was agreed to delete', async () => {
    const { state, calls, agree } = setup([copy, liveRow], true, false, capabilities, false, false, { agreed: 2 })
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(true)
    expect(agree).not.toHaveBeenCalled()
    expect(applies(calls)).toEqual([{ ...base, dropUndeclared: 2 }])
  })

  it('asks anew, as after another question, when the server counts others by then', async () => {
    const { state, calls, agree } = setup([copy, refused(3), liveRow], true, false, capabilities, false, false, {
      agreed: 2,
      answer: true,
    })
    await state.overlay(liveRow, false)
    expect(await state.apply()).toBe(true)
    expect(agree).toHaveBeenCalledExactlyOnceWith({ total: 3, unhidden: 1, places: [] }, true)
    expect(applies(calls)).toEqual([
      { ...base, dropUndeclared: 2 },
      { ...base, dropUndeclared: 3 },
    ])
  })
})
