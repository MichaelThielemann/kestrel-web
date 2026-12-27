import { describe, expect, it, vi } from 'vitest'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { AdminTransition, Workflow } from '#kestrel-admin/types/kestrel'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import {
  fakeDeps,
  fullAccessSchema,
  ledFailure,
  noTrashCapabilities,
  referencedFailure,
  askFailure,
} from './__fixtures__/fake-deps'
import { capabilityResolver } from '../utils/capabilities'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ApiRoute } from '../utils/capabilities'
import { boundaryCast } from '#kestrel/cast'
import { buildDeleteReport } from '../utils/collection-ops'
import { bulkDelete, bulkSetStatus, previewBulkDelete } from './list'
import { isSilent, messageOf, technicalOf, type DisplayText, plainText, fixOf } from '../utils/display-text'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import { itemReason } from './steps/notify'

function englishDeps(responses: Array<unknown | Error>) {
  const made = fakeDeps(responses)
  made.deps.t = (key: string, params?: Record<string, unknown>) =>
    interpolate((en as Record<string, string>)[key] ?? key, params)
  return made
}

const titled = (id: string) => `Page ${id}`

const stamped = (): number | null => 5

const unavailable = () =>
  new ApiError(503, 'busy', 'TRANSIENT', true, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' })

const CODE_OF: Record<number, string> = {
  400: 'VALIDATION',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED',
  429: 'RATE_LIMITED',
  500: 'INTERNAL',
  503: 'TRANSIENT',
}

const apiError = (status: number, message: string, details?: ApiErrorDetails) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: {
      error: message,
      code: CODE_OF[status] ?? 'INTERNAL',
      retryable: status === 429 || status === 503,
      ...(details ? { details } : {}),
    },
  })

function fakeOps() {
  let busy = false
  const errorLog: (DisplayText | null)[] = []
  return {
    setBusy: vi.fn((on: boolean) => {
      busy = on
    }),
    busy: () => busy,
    setError: vi.fn((message: DisplayText | null) => {
      errorLog.push(message)
    }),
    errorLog,
  }
}

const DEFAULT_WORKFLOW: Workflow = { field: 'status', live: 'published', draft: 'draft', done: 'finished' }
const pagesReferrers = { method: 'GET' as const, path: '/admin/references/to/pages/:id' }

describe('bulkSetStatus with a workflow step', () => {
  const transition: AdminTransition = {
    name: 'publish',
    from: ['draft'],
    to: 'published',
    comment: 'none',
    run: { method: 'POST', path: '/pages/:id/transitions/publish' },
  }

  it('runs the step of each entry with the language and the version it was listed with, and writes no status field', async () => {
    const { deps, calls } = fakeDeps([null, null])
    const ops = fakeOps()
    const result = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      transition,
      locale: 'de',
      ops,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/pages/a/transitions/publish' },
        body: undefined,
        query: { locale: 'de', expectedUpdatedAt: 5 },
      },
      {
        route: { method: 'POST', path: '/pages/b/transitions/publish' },
        body: undefined,
        query: { locale: 'de', expectedUpdatedAt: 5 },
      },
    ])
  })

  it('sends the comment with every entry and names the step in the toast', async () => {
    const { deps, calls, toast } = fakeDeps([null])
    const result = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: true,
      transition,
      action: 'Withdraw',
      comment: 'Outdated',
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(true)
    expect(calls[0]?.body).toEqual({ comment: 'Outdated' })
    expect(toast.success).toHaveBeenCalledWith('list.stepDone:{"action":"Withdraw","n":1}')
  })
})

describe('bulkSetStatus', () => {
  it('publishes every id and toasts once with the count', async () => {
    const { deps, calls, toast } = fakeDeps([null, null, null])
    const ops = fakeOps()
    const refresh = vi.fn()

    const result = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/pages/a' }, body: { status: 'published' }, query: { expectedUpdatedAt: 5 } },
      { route: { method: 'PATCH', path: '/pages/b' }, body: { status: 'published' }, query: { expectedUpdatedAt: 5 } },
      { route: { method: 'PATCH', path: '/pages/c' }, body: { status: 'published' }, query: { expectedUpdatedAt: 5 } },
    ])
    expect(toast.success).toHaveBeenCalledWith('list.publishDone:{"n":3}')
    expect(ops.errorLog).toEqual([null])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('sends the updatedAt each entry was listed with, and reads a save elsewhere since as its reason', async () => {
    const { deps, calls } = englishDeps([
      null,
      apiError(409, 'document was updated since it was read', { reason: 'stale' }),
    ])
    const warning = vi.fn()
    deps.toast.warning = warning
    const listed: Record<string, number> = { a: 11, b: 22 }

    await runAction(bulkSetStatus, {
      updatedAtOf: (id) => listed[id] ?? null,
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(calls.map((c) => c.query)).toEqual([{ expectedUpdatedAt: 11 }, { expectedUpdatedAt: 22 }])
    expect(warning).toHaveBeenCalledExactlyOnceWith({
      message: `1 unpublished, 1 with errors – “Page b”: ${en['list.statusStale']}`,
      fix: en['list.statusStale.fix'],
    })
  })

  it('offers to open the one entry saved elsewhere meanwhile on the toast that names it', async () => {
    const { deps } = englishDeps([null, apiError(409, 'document was updated since it was read', { reason: 'stale' })])
    const warning = vi.fn()
    const withAction =
      vi.fn<(message: DisplayText, action: { label: string; run: () => void }, timeout?: number) => unknown>()
    deps.toast.warning = warning
    deps.toast.warningWithAction = withAction
    const open = vi.fn()

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      names: titled,
      open,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(warning).not.toHaveBeenCalled()
    expect(withAction).toHaveBeenCalledOnce()
    const [message, action, timeout] = withAction.mock.calls[0] ?? []
    expect([message, action?.label, timeout]).toEqual([
      {
        message: `1 unpublished, 1 with errors – “Page b”: ${en['list.statusStale']}`,
        fix: en['list.statusStale.fix'],
      },
      en['list.openEntry'],
      10_000,
    ])
    action?.run()
    expect(open).toHaveBeenCalledExactlyOnceWith('b')
  })

  it('sends nothing for an entry whose listed updatedAt is unknown, and names it as a refusal', async () => {
    const { deps, calls, toast } = englishDeps([null])
    const warning = vi.fn()
    deps.toast.warning = warning
    const listed: Record<string, number> = { a: 11 }

    const result = await runAction(bulkSetStatus, {
      updatedAtOf: (id) => listed[id] ?? null,
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(calls.map((c) => [c.route.path, c.query])).toEqual([['/pages/a', { expectedUpdatedAt: 11 }]])
    expect(result.ok && result.result?.results[1]).toMatchObject({
      id: 'b',
      ok: false,
      code: 'VERSION_UNKNOWN',
      reached: false,
    })
    expect(warning).toHaveBeenCalledExactlyOnceWith({
      message: `1 unpublished, 1 with errors – “Page b”: ${en['list.statusVersionUnknown']}`,
      fix: en['list.statusVersionUnknown.fix'],
    })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('toasts nothing under a dialog that lists the failures', async () => {
    const { deps, toast } = englishDeps([null, unavailable(), apiError(403, 'forbidden')])
    deps.toast.warning = vi.fn()

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      inline: true,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(deps.toast.warning).not.toHaveBeenCalled()
  })

  it('includes the locale when given', async () => {
    const { deps, calls } = fakeDeps([null])
    const ops = fakeOps()

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      locale: 'de',
      ops,
      refresh: vi.fn(),
    })

    expect(calls[0]).toMatchObject({ body: { status: 'draft', locale: 'de' } })
  })

  it('continues past a failed item, toasts both counts and why the entry failed, and skips the success toast', async () => {
    const { deps, calls, toast } = englishDeps([
      null,
      apiError(400, 'slug must be unique', { fields: [{ field: 'slug', message: 'must be unique' }] }),
      null,
    ])
    const ops = fakeOps()
    const refresh = vi.fn()

    const result = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      names: titled,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(3)
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      '2 published, 1 with errors – “Page b”: Slug: This value is already in use.',
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(ops.errorLog).toEqual([null])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('groups the failed entries by reason in one toast that keeps the error id', async () => {
    const { deps, toast } = englishDeps([apiError(403, 'forbidden'), unavailable(), apiError(403, 'forbidden'), null])

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c', 'd'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      {
        message:
          '1 unpublished, 3 with errors – “Page a”, “Page c”: You do not have permission for this. “Page b”: The service is temporarily unavailable.',
        fix: 'Try again.',
        blocks: [
          { message: '1 unpublished, 3 with errors – “Page a”, “Page c”: You do not have permission for this.' },
          { message: '“Page b”: The service is temporarily unavailable.', fix: 'Try again.' },
        ],
        technical: [{ text: 'Error ID\u00a0a1b2c3d4e5f6', errorId: 'a1b2c3d4e5f6' }],
      },
      0,
    )
  })

  it('toasts a run that only met refusals as a warning, naming at most three entries', async () => {
    const { deps, toast } = englishDeps(Array.from({ length: 5 }, () => apiError(403, 'forbidden')))
    const warning = vi.fn()
    deps.toast.warning = warning

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c', 'd', 'e'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(warning).toHaveBeenCalledExactlyOnceWith(
      '0 published, 5 with errors – “Page a”, “Page b”, “Page c” and 2 more: You do not have permission for this.',
    )
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('leaves the reasons and error ids to the dialog when none went through, and toasts nothing', async () => {
    const refused = englishDeps([apiError(403, 'forbidden'), apiError(403, 'forbidden')])
    refused.deps.toast.warning = vi.fn()
    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps: refused.deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      inline: true,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })
    expect(refused.toast.error).not.toHaveBeenCalled()
    expect(refused.deps.toast.warning).not.toHaveBeenCalled()

    const failing = englishDeps([unavailable(), apiError(403, 'forbidden')])
    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps: failing.deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      inline: true,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })
    expect(failing.toast.error).not.toHaveBeenCalled()
  })

  it.each<[string, { live: boolean; action?: string; transition?: AdminTransition }, string]>([
    ['publishing', { live: true }, '“Page a” was not published.'],
    ['unpublishing', { live: false }, '“Page a” was not unpublished.'],
    [
      'a step of a workflow',
      {
        live: true,
        action: 'Approve',
        transition: {
          name: 'approve',
          from: ['draft'],
          to: 'published',
          comment: 'none',
          run: { method: 'POST', path: '/pages/:id/transitions/approve' },
        },
      },
      '“Page a”: “Approve” was not carried out.',
    ],
  ])('says in a sentence of its own what did not happen to the one entry of %s', async (_case, what, sentence) => {
    const { deps, toast } = englishDeps([apiError(400, 'invalid', { fields: [{ field: 'slug', message: 'invalid' }] })])
    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow: DEFAULT_WORKFLOW,
      ...what,
      confirmed: true,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })
    expect(toast.error.mock.calls[0]?.[0]).toMatchObject({ message: `${sentence} Cause unknown.` })
  })

  it('reads an entry without a title as untitled', async () => {
    const { deps, toast } = englishDeps([apiError(400, 'invalid', { fields: [{ field: 'slug', message: 'invalid' }] })])
    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      names: () => undefined,
      ops: fakeOps(),
      refresh: vi.fn(),
    })
    expect(toast.error).toHaveBeenCalledWith({
      message: '“Untitled” was not published. Cause unknown.',
      fix: 'An administrator can check this.',
      unworded: 'all',
    })
  })

  it('writes the field and values of a custom workflow', async () => {
    const workflow: Workflow = { field: 'status', live: 'live', draft: 'entwurf' }
    const { deps, calls, toast } = fakeDeps([null, null])
    const ops = fakeOps()

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow,
      live: true,
      confirmed: true,
      ops,
      refresh: vi.fn(),
    })
    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['b'],
      workflow,
      live: false,
      confirmed: false,
      ops,
      refresh: vi.fn(),
    })

    expect(calls.map((c) => c.body)).toEqual([{ status: 'live' }, { status: 'entwurf' }])
    expect(toast.success).toHaveBeenNthCalledWith(1, 'list.publishDone:{"n":1}')
    expect(toast.success).toHaveBeenNthCalledWith(2, 'list.unpublishDone:{"n":1}')
  })

  it('writes a workflow that names another field entirely', async () => {
    const workflow: Workflow = { field: 'state', live: 'live', draft: 'entwurf' }
    const { deps, calls } = fakeDeps([null])
    const ops = fakeOps()

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow,
      live: true,
      confirmed: true,
      locale: 'de',
      ops,
      refresh: vi.fn(),
    })

    expect(calls[0]).toMatchObject({ body: { state: 'live', locale: 'de' } })
  })

  it('publishes nothing until the person confirmed, and takes entries back without asking', async () => {
    const { deps, calls } = fakeDeps([null])
    const ops = fakeOps()
    const refresh = vi.fn()

    const refused = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: false,
      ops,
      refresh,
    })
    expect(refused).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls).toEqual([])
    expect(refresh).not.toHaveBeenCalled()

    const taken = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      ops,
      refresh,
    })
    expect(taken.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/pages/a' }, body: { status: 'draft' }, query: { expectedUpdatedAt: 5 } },
    ])
  })

  it('fails on an empty selection without a request or a refresh', async () => {
    const { deps, calls } = fakeDeps([])
    const ops = fakeOps()
    const refresh = vi.fn()

    const result = await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: [],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      ops,
      refresh,
    })

    expect(result).toEqual({ ok: false, error: 'guard.selection' })
    expect(calls).toEqual([])
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('bulkSetStatus while the server cannot be reached', () => {
  it('closes the reason in the outcome toast with a full stop', async () => {
    const offline = () =>
      new ApiError(0, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, {
        requestId: 'a1b2c3d4e5f6',
        reached: false,
      })
    const { deps, toast } = englishDeps([offline(), offline()])

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: true,
      confirmed: true,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    const shown = boundaryCast<DisplayText>(toast.error.mock.calls[0]?.[0], 'host')
    expect([en['error.unreachedWrite.fix'], en['error.unreached.fix']]).toContain(fixOf(shown))
    expect(messageOf(shown).endsWith('.')).toBe(true)
    expect(messageOf(shown).split(en['error.unreached'])).toHaveLength(2)
    expect(technicalOf(shown)[0]?.errorId).toBe('a1b2c3d4e5f6')
  })
})

describe('previewBulkDelete and the entries that leave the public site', () => {
  const live = { field: 'status', state: 'published', locales: ['de', 'en'] }
  const read = (locale: string, id: string) => ({
    route: { method: 'GET', path: `/admin/pages/${id}` },
    body: undefined,
    query: { locale },
  })

  it('counts an entry published in any language, and stops reading at the first one', async () => {
    const { deps, calls } = fakeDeps([
      { status: 'published' },
      { status: 'draft' },
      { status: 'draft' },
      { status: 'published' },
      { status: 'draft' },
    ])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      capability: undefined,
      live,
    })

    expect(result).toMatchObject({ ok: true, result: { offline: 2 } })
    expect(calls).toHaveLength(5)
    expect(calls).toEqual(
      expect.arrayContaining([read('de', 'a'), read('de', 'b'), read('de', 'c'), read('en', 'b'), read('en', 'c')]),
    )
  })

  it('names an entry whose state cannot be read, without counting it', async () => {
    const { deps } = fakeDeps([apiError(503, 'busy')])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a'],
      capability: undefined,
      live,
    })

    expect(result).toMatchObject({ ok: true, result: { offline: 0, unknownState: 1 } })
  })

  it('reads nothing for a collection without a publishing step', async () => {
    const { deps, calls } = fakeDeps([])

    await runAction(previewBulkDelete, { deps, collection: 'pages', ids: ['a'], capability: undefined })

    expect(calls).toEqual([])
  })

  it('leaves out the entries that cannot be deleted', async () => {
    const refusal = { reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }
    const { deps } = fakeDeps([{ referrers: [{ type: 'pages', fields: ['body'], id: 'x' }], refusals: [refusal] }])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a'],
      capability: pagesReferrers,
      live,
    })

    expect(result).toMatchObject({ ok: true, result: { offline: 0 } })
  })
})

describe('previewBulkDelete and the languages an entry is public in', () => {
  const live = { field: 'status', state: 'published', locales: ['de', 'en'] }

  const counted = async (
    responses: unknown[],
    extra: { ids?: string[]; shownState?: (id: string) => string | undefined; entries?: number } = {},
  ) => {
    const { deps, calls } = fakeDeps(responses)
    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: extra.ids ?? ['a'],
      capability: undefined,
      live,
      shown: 'de',
      shownState: extra.shownState,
      entries: extra.entries,
    })
    return { result, asked: calls.map((call) => call.query) }
  }
  const state = (status: string) => ({ status })

  it('names a language the list does not show', async () => {
    const { result } = await counted([state('draft'), state('published')])

    expect(result).toMatchObject({ ok: true, result: { offline: 1, offlineLocales: ['en'], shownLive: false } })
  })

  it('names every language once one of them is not the shown one', async () => {
    const { result } = await counted([state('published'), state('draft'), state('draft'), state('published')], {
      ids: ['neubau', 'sommerfest'],
    })

    expect(result).toMatchObject({ ok: true, result: { offline: 2, offlineLocales: ['de', 'en'] } })
  })

  it('names no language when all are public in the shown one alone', async () => {
    const { result } = await counted([state('published'), state('draft')])

    expect(result).toMatchObject({ ok: true, result: { offline: 1, offlineLocales: [], shownLive: true } })
  })

  it('reads only the other languages of an entry the list already shows as public', async () => {
    const { result, asked } = await counted([state('published')], { shownState: () => 'published' })

    expect(asked).toEqual([{ locale: 'en' }])
    expect(result).toMatchObject({ ok: true, result: { offline: 1, offlineLocales: ['de', 'en'], shownLive: true } })
  })

  it('does not read the shown language of an entry the list shows as a draft', async () => {
    const { result, asked } = await counted([state('published')], { shownState: () => 'draft' })

    expect(asked).toEqual([{ locale: 'en' }])
    expect(result).toMatchObject({ ok: true, result: { offline: 1, offlineLocales: ['en'], shownLive: false } })
  })

  describe('of several entries', () => {
    const ids = ['a', 'b', 'c']
    const row = (id: string, status: string) => ({ id, status })
    const page = (offset: number) => ({ limit: 100, offset, sort: 'id', locale: 'en' })

    it('reads another language in pages of the list where that takes fewer requests', async () => {
      const { result, asked } = await counted(
        [
          { items: [row('a', 'published'), row('x', 'published'), row('b', 'draft')], total: 120 },
          { items: [row('c', 'published')], total: 120 },
        ],
        { ids, shownState: () => 'draft', entries: 120 },
      )

      expect(asked).toEqual([page(0), page(100)])
      expect(result).toMatchObject({
        ok: true,
        result: { offline: 2, offlineLocales: ['en'], shownLive: false, unknownState: 0 },
      })
    })

    it.each([
      ['the list has as many pages as there are entries', 300],
      ['the length of the list is not known', undefined],
    ])('reads them one by one where %s', async (_case, entries) => {
      const { result, asked } = await counted([state('published'), state('draft'), state('draft')], {
        ids,
        shownState: () => 'draft',
        ...(entries === undefined ? {} : { entries }),
      })

      expect(asked).toEqual([{ locale: 'en' }, { locale: 'en' }, { locale: 'en' }])
      expect(result).toMatchObject({ ok: true, result: { offline: 1 } })
    })

    it('reads an entry on its own that the pages did not hold', async () => {
      const { result, asked } = await counted(
        [{ items: [row('a', 'draft'), row('b', 'draft')], total: 2 }, state('published')],
        { ids, shownState: () => 'draft', entries: 3 },
      )

      expect(asked).toEqual([page(0), { locale: 'en' }])
      expect(result).toMatchObject({ ok: true, result: { offline: 1, unknownState: 0 } })
    })

    it('names the entries whose state a failed page leaves open, and asks for none of them again', async () => {
      const { result, asked } = await counted([{ items: [row('a', 'published')], total: 120 }, apiError(503, 'busy')], {
        ids,
        shownState: () => 'draft',
        entries: 120,
      })

      expect(asked).toHaveLength(2)
      expect(result).toMatchObject({ ok: true, result: { offline: 1, unknownState: 2 } })
    })
  })

  it('counts every entry of a routed collection without a publishing step by the addresses the tree has', async () => {
    const node = (id: string, de: string | null, en: string | null) => ({
      id,
      parent: null,
      label: id,
      paths: { de, en },
      live: { de: true, en: true },
    })
    const { deps } = fakeDeps([[node('a', '/a', '/en/a'), node('b', null, '/en/b'), node('c', null, null)]])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      capability: undefined,
      locales: ['de', 'en'],
      shown: 'de',
    })

    expect(result).toMatchObject({ ok: true, result: { offline: 2, offlineLocales: ['de', 'en'] } })
  })

  it('counts every entry of a routed collection without a publishing step or a tree', async () => {
    const { deps, calls } = fakeDeps(
      [],
      capabilityResolver({
        ...fullAccessSchema,
        collections: [
          {
            ...fullAccessSchema.collections.find((c) => c.name === 'pages')!,
            capabilities: {
              previewPath: { method: 'POST', path: '/admin/pages/path' },
              delete: { method: 'DELETE', path: '/pages/:id' },
            },
          },
        ],
      }),
    )

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      capability: undefined,
      locales: ['de', 'en'],
      shown: 'de',
    })

    expect(result).toMatchObject({ ok: true, result: { offline: 2, offlineLocales: [] } })
    expect(calls).toEqual([])
  })

  describe('on the addresses of the pages', () => {
    const route = (path: string) => ({ method: 'GET' as const, path })
    const own = {
      ...fullAccessSchema.collections.find((c) => c.name === 'pages')!,
      capabilities: {
        previewPath: { method: 'POST' as const, path: '/admin/pages/path' },
        listAll: route('/admin/pages'),
        delete: { method: 'DELETE' as const, path: '/pages/:id' },
      },
    }
    const schema = capabilityResolver({
      ...fullAccessSchema,
      collections: [own, { ...own, name: 'redirects', capabilities: { get: route('/admin/redirects') } }],
    })
    const check = (answers: unknown[]) =>
      runAction(previewBulkDelete, {
        deps: fakeDeps(answers, schema).deps,
        collection: 'pages',
        ids: ['a'],
        capability: undefined,
        locales: ['de', 'en'],
      })
    const page = { items: [{ id: 'a', _paths: { de: '/hafen' } }], total: 1 }

    it('names the redirects that lead there', async () => {
      expect(await check([page, { rules: [{ from: '/alt', to: '/hafen' }] }])).toMatchObject({
        ok: true,
        result: { redirects: ['/alt'] },
      })
    })

    it.each([
      { unread: 'pages', answers: [new Error('down')] },
      { unread: 'redirects', answers: [page, new Error('down')] },
    ])('says that the $unread could not be read', async ({ unread, answers }) => {
      expect(await check(answers)).toMatchObject({ ok: true, result: { addressesUnread: unread } })
    })
  })

  it('says nothing for a collection without a route', async () => {
    const { deps } = fakeDeps(
      [],
      capabilityResolver({
        ...fullAccessSchema,
        collections: [
          {
            ...fullAccessSchema.collections.find((c) => c.name === 'pages')!,
            capabilities: { delete: { method: 'DELETE', path: '/pages/:id' } },
          },
        ],
      }),
    )

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a'],
      capability: undefined,
      locales: ['de', 'en'],
      shown: 'de',
    })

    expect(result.ok && result.result?.offline).toBeFalsy()
  })
})

describe('previewBulkDelete', () => {
  it('checks the references of every id', async () => {
    const { deps, calls } = fakeDeps([
      {
        referrers: [{ type: 'pages', fields: ['body'], id: 'x' }],
        refusals: [{ reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }],
      },
    ])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['p1'],
      capability: pagesReferrers,
    })

    expect(calls).toEqual([
      { route: { method: 'GET', path: '/admin/references/to/pages/p1' }, body: undefined, query: undefined },
    ])
    expect(result).toMatchObject({ ok: true, result: { checked: true, count: 1, blocked: [{ id: 'p1' }] } })
  })

  it('fails on an empty selection before any request', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: [],
      capability: pagesReferrers,
    })

    expect(result).toEqual({ ok: false, error: 'guard.selection' })
    expect(calls).toEqual([])
  })

  it('degrades to an unchecked report on a 403', async () => {
    const { deps } = fakeDeps([apiError(403, 'forbidden')])

    const result = await runAction(previewBulkDelete, {
      deps,
      collection: 'pages',
      ids: ['p1'],
      capability: pagesReferrers,
    })

    expect(result).toMatchObject({ ok: true, result: { checked: false, blocked: [], broken: [], unknown: [] } })
  })

  it('skips the reference check for a collection without a referrers route', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(previewBulkDelete, { deps, collection: 'news', ids: ['p1'], capability: undefined })

    expect(calls).toEqual([])
    expect(result).toMatchObject({ ok: true, result: { checked: false, blocked: [] } })
  })
})

describe('bulkDelete', () => {
  it('does nothing when not confirmed', async () => {
    const { deps, calls } = fakeDeps([])
    const ops = fakeOps()
    const refresh = vi.fn()

    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a'],
      confirmed: false,
      ops,
      refresh,
    })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls).toEqual([])
    expect(refresh).not.toHaveBeenCalled()
  })

  it('deletes every id, refreshes before the toast, and reports success', async () => {
    const order: string[] = []
    const { deps, calls, toast } = fakeDeps([null, null, null])
    toast.success.mockImplementation(() => order.push('toast'))
    const ops = fakeOps()
    const refresh = vi.fn(() => {
      order.push('refresh')
    })

    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      confirmed: true,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(3)
    expect(calls[0]).toMatchObject({ route: { method: 'DELETE', path: '/pages/a' } })
    expect(toast.success).toHaveBeenCalledWith('toast.movedToTrash')
    expect(order).toEqual(['refresh', 'toast'])
  })

  it('sends each entry the version it was listed with, and none for one whose version is unknown', async () => {
    const { deps, calls } = fakeDeps([null])
    const versions: Record<string, number | null> = { a: 11, b: null }

    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      confirmed: true,
      updatedAtOf: (id) => versions[id] ?? null,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(calls.map((call) => [call.route.path, call.query])).toEqual([['/pages/a', { expectedUpdatedAt: 11 }]])
    expect(result.ok && result.result?.results).toMatchObject([
      { id: 'a', ok: true },
      { id: 'b', ok: false, reached: false },
    ])
  })

  it('says deleted, not moved to the trash, where no trash catches the entries', async () => {
    const { deps, toast } = fakeDeps([null], noTrashCapabilities)

    await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a'],
      confirmed: true,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(toast.success).toHaveBeenCalledWith('toast.deleted')
  })

  it('toasts a partial failure once, by the record name and not by its id', async () => {
    const { deps, toast } = fakeDeps([null, apiError(403, 'forbidden')])
    const ops = fakeOps()

    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      confirmed: true,
      names: (id) => (id === 'b' ? 'About' : undefined),
      ops,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(true)
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('About'))
    expect(toast.error).toHaveBeenCalledWith(expect.not.stringContaining('\\"b\\"'))
  })

  it('fails and skips the refresh when the only id is referenced', async () => {
    const { deps, toast } = fakeDeps([
      apiError(409, 'pages/x is referenced by pages/y (body)', {
        referrers: [{ type: 'pages', id: 'y', fields: ['body'] }],
      }),
    ])
    const ops = fakeOps()
    const refresh = vi.fn()

    const onConflict = vi.fn()

    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['x'],
      confirmed: true,
      ops,
      refresh,
      onConflict,
    })

    expect(result).toEqual({ ok: false, error: 'pages/x is referenced by pages/y (body)' })
    const referrers = [{ type: 'pages', id: 'y', fields: ['body'] }]
    expect(onConflict).toHaveBeenCalledWith('x', referrers, { referrers })
    expect(toast.error).not.toHaveBeenCalled()
    expect(ops.setError).toHaveBeenCalledWith(
      referencedFailure(ledFailure('editor.deleteFailed:{"id":"x"}', 'error.referenced_one:{"n":1}'), 409),
      'warning',
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('prefers details.referrers over the message when the CONFLICT body carries them', async () => {
    const { deps } = fakeDeps([
      apiError(409, 'pages/x is still referenced', {
        referrers: [{ type: 'pages', id: 'z', fields: ['body'] }],
      }),
    ])
    const ops = fakeOps()
    const onConflict = vi.fn()

    await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['x'],
      confirmed: true,
      ops,
      refresh: vi.fn(),
      onConflict,
    })

    const referrers = [{ type: 'pages', id: 'z', fields: ['body'] }]
    expect(onConflict).toHaveBeenCalledWith('x', referrers, { referrers })
  })

  it('reports the referrers of every refused record by its id', async () => {
    const { deps } = fakeDeps([
      apiError(409, 'pages/x is referenced by pages/a (body)', {
        referrers: [{ type: 'pages', id: 'a', fields: ['body'] }],
      }),
      apiError(409, 'pages/y is referenced by pages/b (body)', {
        referrers: [{ type: 'pages', id: 'b', fields: ['body'] }],
      }),
    ])
    const onConflict = vi.fn()

    await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['x', 'y'],
      confirmed: true,
      ops: fakeOps(),
      refresh: vi.fn(),
      onConflict,
    })

    expect(onConflict.mock.calls.map(([id, refs]: unknown[]) => [id, refs])).toEqual([
      ['x', [{ type: 'pages', id: 'a', fields: ['body'] }]],
      ['y', [{ type: 'pages', id: 'b', fields: ['body'] }]],
    ])
  })

  it('continues past a failed id when others succeed', async () => {
    const { deps, calls, toast } = fakeDeps([null, apiError(409, 'blocked'), null])
    const ops = fakeOps()
    const refresh = vi.fn()

    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      confirmed: true,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(3)
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith(
      askFailure(expect.stringMatching(/^list\.deletePartial:\{"done":2,"total":3\} /)),
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('bulkDelete of entries that refer to each other', () => {
  function server(referrers: Record<string, string[]>, broken: string[] = []) {
    const gone: string[] = []
    const made = fakeDeps([])
    const answer = (route: { path: string }): null => {
      const id = route.path.split('/').pop() ?? ''
      if (broken.includes(id)) throw apiError(500, 'broken')
      const left = (referrers[id] ?? []).filter((from) => !gone.includes(from))
      if (left.length > 0)
        throw apiError(409, 'referenced', {
          referrers: left.map((from) => ({ type: 'pages', id: from, fields: ['parent'] })),
        })
      gone.push(id)
      return null
    }
    made.deps.api = <T>(route: ApiRoute) => new Promise<T>((resolve) => resolve(boundaryCast<T>(answer(route), 'json')))
    return { ...made, gone }
  }

  async function run(ids: string[], referrers: Record<string, string[]>, broken: string[] = []) {
    const { deps, gone } = server(referrers, broken)
    const refused: string[] = []
    const result = await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids,
      confirmed: true,
      ops: fakeOps(),
      refresh: vi.fn(),
      onConflict: (id) => refused.push(id),
    })
    return { gone, refused, succeeded: result.ok ? result.result?.succeeded : 0 }
  }

  it('deletes the referring entries first, whatever the order of selection', async () => {
    const { gone, refused, succeeded } = await run(['top', 'middle', 'leaf'], { top: ['middle'], middle: ['leaf'] })
    expect(gone).toEqual(['leaf', 'middle', 'top'])
    expect(refused).toEqual([])
    expect(succeeded).toBe(3)
  })

  it('reports both entries of a cycle as refused, once each', async () => {
    const { gone, refused } = await run(['a', 'b', 'c'], { a: ['b'], b: ['a'] })
    expect(gone).toEqual(['c'])
    expect(refused).toEqual(['a', 'b'])
  })

  it('reports the entry as refused when the one referring to it could not be deleted', async () => {
    const { gone, refused } = await run(['parent', 'child'], { parent: ['child'] }, ['child'])
    expect(gone).toEqual([])
    expect(refused).toEqual(['parent'])
  })
})

describe('bulkDelete in the order the delete preview gives', () => {
  it('sends one request for each of many nested entries', async () => {
    const ids = Array.from({ length: 32 }, (_, i) => `p${i}`)
    const references = new Map(
      ids.slice(0, -1).map((id, i) => [id, [{ type: 'pages', id: `p${i + 1}`, fields: ['parent'] }]]),
    )
    const { order } = buildDeleteReport(ids, references, true, 'pages')
    const { deps, calls } = fakeDeps([])

    await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: order,
      confirmed: true,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(order).toEqual([...ids].reverse())
    expect(calls).toHaveLength(32)
  })
})

describe('a bulk run that another account cuts short', () => {
  const refused = () => new ApiError(400, en['account.write.changed'], 'ACCOUNT_CHANGED')
  const withWarning = (responses: Array<unknown | Error>) => {
    const { deps, toast } = englishDeps(responses)
    const warning = vi.fn()
    deps.toast.warning = warning
    const shown = (): DisplayText[] =>
      [...toast.error.mock.calls, ...warning.mock.calls].map((call) => boundaryCast<DisplayText>(call[0], 'host'))
    return { deps, shown }
  }

  it.each(['delete', 'status'] as const)(
    'says what went through of a %s run, without claiming that nothing was saved',
    async (run) => {
      const { deps, shown: toasted } = withWarning([null, null, refused()])
      const ids = ['a', 'b', 'c']

      if (run === 'delete')
        await runAction(bulkDelete, {
          deps,
          collection: 'pages',
          ids,
          confirmed: true,
          ops: fakeOps(),
          refresh: vi.fn(),
        })
      else
        await runAction(bulkSetStatus, {
          updatedAtOf: stamped,
          deps,
          collection: 'pages',
          ids,
          workflow: DEFAULT_WORKFLOW,
          live: false,
          confirmed: false,
          names: titled,
          ops: fakeOps(),
          refresh: vi.fn(),
        })

      const shown = toasted()
      expect(shown).toHaveLength(1)
      expect(isSilent(shown[0]!)).toBe(false)
      expect(messageOf(shown[0]!)).toContain('2')
      expect(messageOf(shown[0]!)).toContain(en['account.write.changedPartial'])
      expect(messageOf(shown[0]!)).not.toContain('Nothing was saved')
    },
  )

  it.each([
    ['ACCOUNT_CHANGED', 'account.write.changed', 'account.write.changedPartial'],
    ['ACCOUNT_STALE', 'account.write.changed', 'account.write.changedPartial'],
    ['ACCOUNT_REFUSED', 'account.write.refused', 'account.write.refusedPartial'],
    ['SIGNED_OUT', 'account.write.signedOut', 'account.write.signedOutPartial'],
    ['ACCOUNT_UNCHECKED', 'account.write.unchecked', 'account.write.uncheckedPartial'],
  ] as const)('says what went through before %s, and never that nothing happened', async (code, whole, partial) => {
    const { deps, shown: toasted } = withWarning([null, null, new ApiError(400, en[whole], code)])

    await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      confirmed: true,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    const shown = toasted()
    expect(shown).toHaveLength(1)
    expect(messageOf(shown[0]!)).toContain('2')
    expect(messageOf(shown[0]!)).toContain(en[partial])
    expect(messageOf(shown[0]!)).not.toMatch(/nothing/i)
    expect(plainText(itemReason(deps.t, { id: 'c', ok: false, code, status: 400, message: en[whole] }))).toContain(
      en[partial],
    )
  })

  it('leaves a status run that changed nothing to the dialog', async () => {
    const { deps, shown } = withWarning([refused(), refused()])

    await runAction(bulkSetStatus, {
      updatedAtOf: stamped,
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      workflow: DEFAULT_WORKFLOW,
      live: false,
      confirmed: false,
      names: titled,
      ops: fakeOps(),
      refresh: vi.fn(),
    })

    expect(shown().filter((text) => !isSilent(text))).toEqual([])
  })
})
