import type { ApiErrorDetails, AdminSchema } from '#kestrel-admin/types/api'
import { describe, expect, it, vi } from 'vitest'
import { runAction } from '#kestrel-core/app/utils/actions'
import { humanizeSize } from '../utils/library'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import {
  eventsAbandon,
  eventsRetryAll,
  eventsRetryOne,
  exportMedia,
  imagesRegisterAndSync,
  imagesRetryFailed,
  linksRebuild,
  migrationsApply,
  mediaReconcile,
  mediaReconcileDelete,
  migrationsDryRun,
  previewPrune,
  prune,
  publishAll,
  referencesRebuild,
  replicationRestore,
  replicationSnapshot,
  rerenderRecord,
  retryStale,
  userCreate,
  userDelete,
  userToggle,
  userUpdate,
} from './system'
import type { BusyPort } from './types'
import { capabilityResolver } from '../utils/capabilities'
import {
  fakeDeps as sharedFakeDeps,
  fullAccessSchema,
  ledFailure,
  noAnswerFailure,
  referencedFailure,
  unansweredFetchError,
  askFailure,
  serverFailure,
  askFix,
} from './__fixtures__/fake-deps'
import { messageOf, technicalOf, type DisplayText } from '../utils/display-text'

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

const unreachedError = (status: number, requestId: string) =>
  new ApiError(status, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, {
    requestId,
    reached: false,
  })

const unreachedFailure = (message: string, id: string) => ({
  message: `error.detail:${JSON.stringify({ lead: message, detail: 'error.unavailable' })}`,
  fix: 'error.unavailable.fix',
  technical: [{ text: `error.idSegment:${JSON.stringify({ id })}`, errorId: id }],
})

const apiError = (status: number, message: string, details?: ApiErrorDetails, step?: string) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: {
      error: message,
      code: CODE_OF[status] ?? 'INTERNAL',
      retryable: status === 429 || status === 503,
      ...(details ? { details } : {}),
      ...(step ? { step } : {}),
    },
  })

const migrationsAndEventsSchema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  features: [],
  collections: [],
  capabilities: {
    applyMigrations: { method: 'POST', path: '/admin/migrations/apply' },
    eventsRetryDead: { method: 'POST', path: '/admin/events/retry' },
    eventsRetryOne: { method: 'POST', path: '/admin/events/dead/:id/retry' },
    eventsAbandon: { method: 'POST', path: '/admin/events/:id/abandon' },
  },
}
const migrationsAndEventsCapabilities = capabilityResolver(migrationsAndEventsSchema)

function fakeDeps(responses: Array<unknown | Error> = []) {
  return sharedFakeDeps(responses)
}

function fakeMigrationsOrEventsDeps(responses: Array<unknown | Error> = []) {
  return sharedFakeDeps(responses, migrationsAndEventsCapabilities)
}

function fakeOps() {
  const busyLog: boolean[] = []
  const errors: (DisplayText | null)[] = []
  let busy = false
  const ops: BusyPort = {
    setBusy: (on) => {
      busy = on
      busyLog.push(on)
    },
    busy: () => busy,
    setError: (message) => {
      errors.push(message)
    },
  }
  return { ops, busyLog, errors }
}

function fakeRefresh() {
  const calls: number[] = []
  const refresh = vi.fn(() => {
    calls.push(Date.now())
  })
  return { refresh, calls }
}

describe('publishAll', () => {
  it('queues every page for a re-render and reports how many it marked', async () => {
    const { deps, calls, toast } = fakeDeps([{ marked: 12 }])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(publishAll, { deps, ops })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/publish-all/pages' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('delivery.queued:{"marked":12}')
    expect(busyLog).toEqual([true, false])
    expect(result.ok && result.result?.marked).toBe(12)
  })

  it('re-renders every mounted collection through its own publish-all and reports the combined count', async () => {
    const withBlog = capabilityResolver({
      ...fullAccessSchema,
      collections: fullAccessSchema.collections.map((c) =>
        c.name === 'blog'
          ? {
              ...c,
              capabilities: { ...c.capabilities, publishAll: { method: 'POST', path: '/admin/publish-all/blog' } },
            }
          : c,
      ),
    })
    const { deps, calls, toast } = sharedFakeDeps([{ marked: 12 }, { marked: 5 }], withBlog)
    const { ops } = fakeOps()

    const result = await runAction(publishAll, { deps, ops, collections: ['pages', 'blog', 'settings'] })

    expect(calls.map((call) => call.route.path)).toEqual(['/admin/publish-all/pages', '/admin/publish-all/blog'])
    expect(result.ok && result.result?.marked).toBe(17)
    expect(toast.success).toHaveBeenCalledWith('delivery.queued:{"marked":17}')
  })

  it('reports a single queued page in the singular', async () => {
    const { deps, toast } = fakeDeps([{ marked: 1 }])
    const { ops } = fakeOps()

    await runAction(publishAll, { deps, ops })

    expect(toast.success).toHaveBeenCalledWith('delivery.queuedOne:{"marked":1}')
  })

  it('toasts what failed with the error message and fails the action', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(publishAll, { deps, ops })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('delivery.failed', 500))
    expect(busyLog).toEqual([true, false])
  })

  it('falls back to delivery.failed when the error message is empty', async () => {
    const { deps, toast } = fakeDeps([apiError(500, '')])
    const { ops } = fakeOps()

    const result = await runAction(publishAll, { deps, ops })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('delivery.failed', 500))
  })

  it('names what failed when the request did not reach the server', async () => {
    const { deps, toast } = fakeDeps([unreachedError(502, 'f0e1d2c3b4a5')])
    const { ops } = fakeOps()

    await runAction(publishAll, { deps, ops })

    expect(toast.error).toHaveBeenCalledWith(unreachedFailure('delivery.failed', 'f0e1d2c3b4a5'), 0)
  })
})

describe('rerenderRecord', () => {
  it('renders the one record again and leaves it to the status to say how it went', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'p1' }])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(rerenderRecord, { deps, ops, collection: 'pages', id: 'p1' })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/rerender/pages/p1' }, body: undefined, query: undefined },
    ])
    expect(toast.success).not.toHaveBeenCalled()
    expect(busyLog).toEqual([true, false])
  })

  it('says why when the request itself fails', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'internal')])
    const { ops } = fakeOps()

    const result = await runAction(rerenderRecord, { deps, ops, collection: 'pages', id: 'p1' })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledTimes(1)
  })
})

describe('retryStale', () => {
  it('queues the failed re-renders again and reports how many', async () => {
    const { deps, calls, toast } = fakeDeps([{ retried: 3 }])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(retryStale, { deps, ops })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/publish-stale/pages/retry' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('delivery.retried:{"retried":3}')
    expect(busyLog).toEqual([true, false])
    expect(result.ok && result.result?.retried).toBe(3)
  })

  it('reports a single page queued again in the singular', async () => {
    const { deps, toast } = fakeDeps([{ retried: 1 }])
    const { ops } = fakeOps()

    await runAction(retryStale, { deps, ops })

    expect(toast.success).toHaveBeenCalledWith('delivery.retriedOne:{"retried":1}')
  })

  it('toasts the error and fails the action', async () => {
    const { deps, toast } = fakeDeps([apiError(503, 'store busy')])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(retryStale, { deps, ops })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalled()
    expect(busyLog).toEqual([true, false])
  })
})

describe('exportMedia', () => {
  it('exports and toasts the media and variant counts', async () => {
    const { deps, calls, toast } = fakeDeps([
      { written: 4, skipped: 1, missing: 0, conflicts: 2, variants: { written: 6, skipped: 3 } },
    ])
    const { ops } = fakeOps()

    const result = await runAction(exportMedia, { deps, ops })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/media/export' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith(
      'delivery.exportDone_other:{"written":4,"skipped":1,"missing":0,"conflicts":2,"variantsWritten":6,"variantsSkipped":3}',
    )
  })

  it('names a single written variant file in the singular', async () => {
    const { deps, toast } = fakeDeps([
      { written: 1, skipped: 0, missing: 0, conflicts: 0, variants: { written: 1, skipped: 0 } },
    ])
    const { ops } = fakeOps()

    const result = await runAction(exportMedia, { deps: { ...deps, lang: () => 'en' }, ops })

    expect(result.ok).toBe(true)
    expect(toast.success).toHaveBeenCalledWith(
      'delivery.exportDone_one:{"written":1,"skipped":0,"missing":0,"conflicts":0,"variantsWritten":1,"variantsSkipped":0}',
    )
  })

  it('toasts what failed with the error message and fails the action', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(exportMedia, { deps, ops })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('delivery.exportFailed', 500))
    expect(busyLog).toEqual([true, false])
  })

  it('falls back to delivery.exportFailed on an empty error message', async () => {
    const { deps, toast } = fakeDeps([apiError(500, '')])
    const { ops } = fakeOps()

    const result = await runAction(exportMedia, { deps, ops })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('delivery.exportFailed', 500))
  })

  it('names the export as what failed when the request did not reach the server', async () => {
    const { deps, toast } = fakeDeps([unreachedError(502, 'f0e1d2c3b4a5')])
    const { ops } = fakeOps()

    await runAction(exportMedia, { deps, ops })

    expect(toast.error).toHaveBeenCalledWith(unreachedFailure('delivery.exportFailed', 'f0e1d2c3b4a5'), 0)
  })
})

describe('replicationSnapshot', () => {
  it('snapshots, toasts the humanised size and reloads', async () => {
    const { deps, calls, toast } = fakeDeps([{ generation: 5, bytes: 123456 }])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()
    const onNotFound = vi.fn()

    const result = await runAction(replicationSnapshot, { deps, ops, onNotFound, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/replication/snapshot' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith(`replication.snapshotDone:{"bytes":"${humanizeSize(123456)}"}`)
    expect(refreshCalls.length).toBe(1)
  })

  it('writes the snapshot size in the admin language when the deps carry one', async () => {
    const { deps, toast } = fakeDeps([{ generation: 7, at: 1000, bytes: 1572864 }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(replicationSnapshot, { deps: { ...deps, lang: () => 'de' }, ops, onNotFound: vi.fn(), refresh })

    expect(toast.success).toHaveBeenCalledWith('replication.snapshotDone:{"bytes":"1,5 MB"}')
  })

  it('sends the generation the caller saw, null included', async () => {
    const { deps, calls } = fakeDeps([
      { generation: 5, bytes: 1 },
      { generation: 6, bytes: 1 },
    ])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(replicationSnapshot, { deps, ops, onNotFound: vi.fn(), refresh, expected: 'g9' })
    await runAction(replicationSnapshot, { deps, ops, onNotFound: vi.fn(), refresh, expected: null })

    expect(calls.map((call) => call.body)).toEqual([
      { expectedNewerGeneration: 'g9' },
      { expectedNewerGeneration: null },
    ])
  })

  it('hands a refused newer generation to the caller without a toast or a reload', async () => {
    const details = { generation: 'g11', at: 1000, origin: 'other-process' }
    const { deps, toast } = fakeDeps([
      new ApiError(409, 'newer', 'NEWER_GENERATION', false, undefined, undefined, details),
    ])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()
    const onNewer = vi.fn()

    const result = await runAction(replicationSnapshot, { deps, ops, onNotFound: vi.fn(), refresh, onNewer })

    expect(result.ok).toBe(false)
    expect(onNewer).toHaveBeenCalledWith(details)
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
  })

  it('calls onNotFound with no toast and no reload on a 404', async () => {
    const { deps, toast } = fakeDeps([apiError(404, 'no replication')])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()
    const onNotFound = vi.fn()

    const result = await runAction(replicationSnapshot, { deps, ops, onNotFound, refresh })

    expect(result.ok).toBe(false)
    expect(onNotFound).toHaveBeenCalledOnce()
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
  })

  it('toasts and skips the reload on any other error', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()
    const onNotFound = vi.fn()

    await runAction(replicationSnapshot, { deps, ops, onNotFound, refresh })

    expect(toast.error).toHaveBeenCalledWith(referencedFailure('replication.snapshotFailed', 500))
    expect(onNotFound).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
  })
})

describe('replicationRestore', () => {
  it('fails the dialog guard and makes no request when point is null', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(replicationRestore, { deps, confirmed: true, point: null, ops, refresh })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(refreshCalls.length).toBe(0)
  })

  it('makes no request without a confirmation', async () => {
    const { deps, calls } = fakeDeps([{ generation: 7, at: 1000, file: 'db.snap', restartRequired: true }])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(replicationRestore, { deps, confirmed: false, point: { at: 1000 }, ops, refresh })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(refreshCalls.length).toBe(0)
  })

  it('restores a point by generation and time', async () => {
    const { deps, calls } = fakeDeps([{ generation: 7, at: 1000, file: 'db.snap', restartRequired: true }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(replicationRestore, { deps, confirmed: true, point: { generation: 'g7', at: 1000 }, ops, refresh })

    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/admin/replication/restore' },
        body: { generation: 'g7', at: 1000 },
        query: undefined,
      },
    ])
  })

  it('restores by time and carries restartRequired, then reloads', async () => {
    const { deps, calls } = fakeDeps([{ generation: 7, at: 1000, file: 'db.snap', restartRequired: true }])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(replicationRestore, { deps, confirmed: true, point: { at: 1000 }, ops, refresh })

    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/replication/restore' }, body: { at: 1000 }, query: undefined },
    ])
    expect(result.ok && result.result?.restartRequired).toBe(true)
    expect(refreshCalls.length).toBe(1)
  })

  it('toasts replication.restoreNotFound on a 404 and skips the reload', async () => {
    const { deps, toast } = fakeDeps([apiError(404, 'nope')])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    await runAction(replicationRestore, { deps, confirmed: true, point: { generation: 'g1' }, ops, refresh })

    expect(toast.error).toHaveBeenCalledWith(referencedFailure('replication.restoreNotFound', 404))
    expect(refreshCalls.length).toBe(0)
  })

  it('toasts what failed with the message on any other error', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(replicationRestore, { deps, confirmed: true, point: { generation: 'g1' }, ops, refresh })

    expect(toast.error).toHaveBeenCalledWith(referencedFailure('replication.restoreFailed', 500))
  })
})

describe('migrationsDryRun', () => {
  it('posts dry: true and carries the result, without a reload', async () => {
    const { deps, calls } = fakeMigrationsOrEventsDeps([
      { dry: true, changes: [{ id: '2026-09-02-example', documents: 3 }] },
    ])
    const { ops } = fakeOps()

    const result = await runAction(migrationsDryRun, { deps, ops })

    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/migrations/apply' }, body: { dry: true }, query: undefined },
    ])
    expect(result.ok && result.result?.changes).toEqual([{ id: '2026-09-02-example', documents: 3 }])
  })

  it('toasts and fails on error', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(500, 'boom')])
    const { ops } = fakeOps()

    const result = await runAction(migrationsDryRun, { deps, ops })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('migrations.dryRunFailed', 500))
  })
})

describe('migrationsApply', () => {
  it('fails the dialog guard and makes no request when not confirmed', async () => {
    const { deps, calls } = fakeMigrationsOrEventsDeps([])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(migrationsApply, { deps, confirmed: false, ops, refresh })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(refreshCalls.length).toBe(0)
  })

  it('applies, toasts the count, and reloads', async () => {
    const { deps, calls, toast } = fakeMigrationsOrEventsDeps([
      { applied: [{ id: '2026-09-02-example', appliedAt: 1000, documents: 3, durationMs: 12 }] },
    ])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(migrationsApply, { deps, confirmed: true, ops, refresh })

    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/migrations/apply' }, body: { dry: false }, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('migrations.applyDone_one:{"count":1}')
    expect(result.ok && result.result?.applied.length).toBe(1)
    expect(refreshCalls.length).toBe(1)
  })

  it('toasts and skips the reload on error', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(500, 'boom')])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    await runAction(migrationsApply, { deps, confirmed: true, ops, refresh })

    expect(toast.error).toHaveBeenCalledWith(referencedFailure('migrations.applyFailed', 500))
    expect(refreshCalls.length).toBe(0)
  })
})

describe('userCreate', () => {
  it('fails validation on a blank username without a request', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userCreate, {
      deps,
      username: '  ',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(errors).toEqual(['users.usernameRequired'])
    expect(refreshCalls.length).toBe(0)
  })

  it('reports a blank username at its field instead of the banner when the form has one', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()
    const fieldErrors: string[][] = []
    const fieldError = (...error: string[]) => {
      fieldErrors.push(error)
    }

    await runAction(userCreate, {
      deps,
      username: '  ',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      fieldError,
      ops,
      refresh,
    })
    await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: '  ',
      roles: [],
      active: true,
      password: '',
      passwordConfirm: '',
      initial: { username: 'bob', roles: [], active: true },
      fieldError,
      ops,
      refresh,
    })

    expect(fieldErrors).toEqual([
      ['username', 'users.usernameRequired'],
      ['username', 'users.usernameRequired'],
    ])
    expect(errors).toEqual([])
    expect(calls.length).toBe(0)
  })

  it('fails validation on a short password without a request', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'elevenchars',
      passwordConfirm: 'elevenchars',
      roles: [],
      ops,
      refresh,
    })

    expect(calls.length).toBe(0)
    expect(errors).toEqual(['users.passwordTooShort:{"n":12}'])
  })

  it('names and enforces the minimum length the server reports', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'fifteen-chars-x',
      passwordConfirm: 'fifteen-chars-x',
      roles: [],
      minPasswordLength: 16,
      ops,
      refresh,
    })

    expect(calls.length).toBe(0)
    expect(errors).toEqual(['users.passwordTooShort:{"n":16}'])
  })

  it('accepts a password of exactly the reported minimum length', async () => {
    const { deps, calls } = fakeDeps([{ id: 'u2' }])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'sixteen-chars-xx',
      passwordConfirm: 'sixteen-chars-xx',
      roles: [],
      minPasswordLength: 16,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls.length).toBe(1)
    expect(errors.filter((message) => message !== null)).toEqual([])
  })

  it('fails validation when the confirmation does not match, without a request', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'long-enough-phrase',
      passwordConfirm: 'different',
      roles: [],
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(errors).toEqual(['password.mismatch'])
    expect(refreshCalls.length).toBe(0)
  })

  it('creates the user with the trimmed username, toasts and reloads', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'u1' }])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userCreate, {
      deps,
      username: '  bob  ',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: ['editor'],
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/users' },
        body: { username: 'bob', password: 'long-enough-phrase', roles: ['editor'] },
        query: undefined,
      },
    ])
    expect(toast.success).toHaveBeenCalledWith('users.createdNamed:{"name":"bob"}. corrections.edgeWhiteSpace', 0)
    expect(refreshCalls.length).toBe(1)
  })

  it('says what the field corrected in the success message and what the server corrected apart from it', async () => {
    const answer = {
      id: 'u1',
      _corrected: { corrections: [{ path: '/roles/0', written: 'editor', changes: ['unicode-form'] }], total: 1 },
    }
    const { deps, calls, toast } = fakeDeps([answer])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userCreate, {
      deps,
      username: 'bob',
      corrected: 'Spaces removed.',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: ['editor'],
      ops,
      refresh,
    })

    expect(calls[0]?.body).toMatchObject({ username: 'bob' })
    expect(toast.success).toHaveBeenCalledWith('users.createdNamed:{"name":"bob"}. Spaces removed.', 0)
    expect(toast.info).toHaveBeenCalledWith(
      { message: 'corrections.lead', lines: ['users.colRoles: corrections.unicodeForm'] },
      0,
    )
  })

  it('names nobody without a correction, and cuts a long username in its middle with one', async () => {
    const { deps, toast } = fakeDeps([{ id: 'u1' }, { id: 'u2' }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()
    const long = `${'a'.repeat(100)}${'z'.repeat(100)}`

    for (const username of [long, ` ${long}`])
      await runAction(userCreate, {
        deps,
        username,
        password: 'long-enough-phrase',
        passwordConfirm: 'long-enough-phrase',
        roles: [],
        ops,
        refresh,
      })

    expect(toast.success.mock.calls).toEqual([
      ['users.created'],
      [`users.createdNamed:{"name":"${'a'.repeat(40)}…${'z'.repeat(39)}"}. corrections.edgeWhiteSpace`, 0],
    ])
  })

  it('removes a control character from the username before it sends it', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'u1' }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userCreate, {
      deps,
      username: 'bo\u0007b',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      ops,
      refresh,
    })

    expect(calls[0]?.body).toMatchObject({ username: 'bob' })
    expect(toast.success).toHaveBeenCalledWith(
      'users.createdNamed:{"name":"bob"}. corrections.controlCharacters_one:{"names":"U+0007"}',
      0,
    )
  })

  it('sets the inline error without a toast on failure and skips the reload', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(errors).toContainEqual(serverFailure('users.createFailed'))
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
  })

  it('hands a taken username to the username field in the catalogue wording, without status or error id, and sets no banner', async () => {
    const { deps } = fakeDeps([apiError(409, 'username taken')])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()
    const fieldErrors: [string, string][] = []

    const result = await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      ops,
      refresh,
      fieldError: (field, message) => {
        fieldErrors.push([field, message])
      },
    })

    expect(result.ok).toBe(false)
    expect(fieldErrors).toEqual([['username', 'users.nameTaken']])
    expect(errors.filter((message) => message !== null)).toEqual([])
    expect(refreshCalls.length).toBe(0)
  })

  it('falls back to the banner for a taken username when the dialog has no username field port', async () => {
    const { deps } = fakeDeps([apiError(409, 'username taken')])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      ops,
      refresh,
    })

    expect(errors).toContain('users.nameTaken')
  })

  it('names an unknown role a create carried instead of the backend step text', async () => {
    const { deps } = fakeDeps([
      apiError(
        400,
        'authz.validateRoles:roles: unknown role name(s)',
        { unknown: ['typo'] },
        'authz.validateRoles:roles',
      ),
    ])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: ['typo'],
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(errors.at(-1)).toBe(referencedFailure('users.unknownRoles_one:{"names":"typo"}', 400))
  })

  it('says that a create without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userCreate, {
      deps,
      username: 'bob',
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      roles: [],
      ops,
      refresh,
    })

    expect(errors).toContainEqual(noAnswerFailure('users.createFailed', '0a0b0c0d0e0f'))
  })
})

describe('referencesRebuild', () => {
  it('rebuilds, toasts the report and reloads', async () => {
    const { deps, calls, toast } = fakeDeps([{ documents: 5, entries: 12 }])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(referencesRebuild, { deps, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/references/rebuild' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('refs.rebuildDone:{"documents":5,"entries":12}')
    expect(busyLog).toEqual([true, false])
    expect(refreshCalls.length).toBe(1)
  })

  it('toasts what failed with the error message and skips the reload', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(referencesRebuild, { deps, ops, refresh })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('refs.rebuildFailed', 500))
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })
})

describe('linksRebuild', () => {
  it('rebuilds, toasts the report and reloads', async () => {
    const { deps, calls, toast } = fakeDeps([{ documents: 2, entries: 9 }])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(linksRebuild, { deps, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/links/rebuild' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('references.links.rebuildDone:{"documents":2,"entries":9}')
    expect(busyLog).toEqual([true, false])
    expect(refreshCalls.length).toBe(1)
  })

  it('toasts what failed with the error message and skips the reload', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(linksRebuild, { deps, ops, refresh })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('references.links.rebuildFailed', 500))
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })
})

describe('userToggle', () => {
  it('deactivates an active user, reloads, then clears busy', async () => {
    const { deps, calls } = fakeDeps([undefined])
    const { ops, busyLog } = fakeOps()
    const order: string[] = []
    const refresh = vi.fn(() => {
      order.push('refresh')
    })
    const trackedOps: BusyPort = {
      setBusy: (on) => {
        ops.setBusy(on)
        if (!on) order.push('busy:off')
      },
      busy: ops.busy,
      setError: ops.setError,
    }

    const result = await runAction(userToggle, { deps, userId: 'u1', active: true, ops: trackedOps, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/users/u1/deactivate' }, body: undefined, query: undefined },
    ])
    expect(busyLog).toEqual([true, false])
    expect(order).toEqual(['refresh', 'busy:off'])
  })

  it('activates an inactive user', async () => {
    const { deps, calls } = fakeDeps([undefined])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userToggle, { deps, userId: 'u1', active: false, ops, refresh })

    expect(calls).toEqual([
      { route: { method: 'POST', path: '/users/u1/activate' }, body: undefined, query: undefined },
    ])
  })

  it('toasts the error, skips the reload, and still clears busy', async () => {
    const { deps, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userToggle, { deps, userId: 'u1', active: true, ops, refresh })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('users.toggleFailed', 500))
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })
})

describe('userUpdate', () => {
  const initial = { username: 'bob', roles: ['editor'], active: true }

  it('fails validation on a blank username without a request', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: '  ',
      roles: ['editor'],
      active: true,
      password: '',
      passwordConfirm: '',
      initial,
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(errors).toEqual(['users.usernameRequired'])
  })

  it('fails validation on a short password without a request', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'bob',
      roles: ['editor'],
      active: true,
      password: 'elevenchars',
      passwordConfirm: 'elevenchars',
      initial,
      ops,
      refresh,
    })

    expect(calls.length).toBe(0)
    expect(errors).toEqual(['users.passwordTooShort:{"n":12}'])
  })

  it('names and enforces the minimum length the server reports', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userUpdate, {
      deps,
      username: 'bob',
      password: 'fifteen-chars-x',
      passwordConfirm: 'fifteen-chars-x',
      userId: 'u1',
      roles: ['editor'],
      active: true,
      initial,
      minPasswordLength: 16,
      ops,
      refresh,
    })

    expect(calls.length).toBe(0)
    expect(errors).toEqual(['users.passwordTooShort:{"n":16}'])
  })

  it('accepts a password of exactly the reported minimum length', async () => {
    const { deps, calls } = fakeDeps([{ id: 'u2' }])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userUpdate, {
      deps,
      username: 'bob',
      password: 'sixteen-chars-xx',
      passwordConfirm: 'sixteen-chars-xx',
      userId: 'u1',
      roles: ['editor'],
      active: true,
      initial,
      minPasswordLength: 16,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls.length).toBe(1)
    expect(errors.filter((message) => message !== null)).toEqual([])
  })

  it('patches only the changed fields with the trimmed username', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'u1' }])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: '  ada  ',
      roles: ['editor'],
      active: true,
      password: '',
      passwordConfirm: '',
      initial,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/users/u1' }, body: { username: 'ada' }, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('users.savedNamed:{"name":"ada"}. corrections.edgeWhiteSpace', 0)
    expect(refreshCalls.length).toBe(1)
  })

  it.each([' bob ', 'bo\u0007b', 'Jo\u0308rg'])(
    'does not rename an old account called %j that is only opened and saved',
    async (stored) => {
      const { deps, calls } = fakeDeps([{ id: 'u1' }])
      const { ops } = fakeOps()
      const { refresh } = fakeRefresh()

      await runAction(userUpdate, {
        deps,
        userId: 'u1',
        username: stored,
        roles: ['admin'],
        active: true,
        password: '',
        passwordConfirm: '',
        initial: { username: stored, roles: ['editor'], active: true },
        ops,
        refresh,
      })

      expect(calls.map(({ body }) => body)).toEqual([{ roles: ['admin'] }])
    },
  )

  it('sends roles, the deactivation and the new password in that order', async () => {
    const { deps, calls } = fakeDeps([{ id: 'u1' }, undefined, undefined])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'bob',
      roles: ['admin', 'editor'],
      active: false,
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      initial,
      ops,
      refresh,
    })

    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/users/u1' }, body: { roles: ['admin', 'editor'] }, query: undefined },
      { route: { method: 'POST', path: '/users/u1/deactivate' }, body: undefined, query: undefined },
      {
        route: { method: 'PUT', path: '/users/u1/password' },
        body: { password: 'long-enough-phrase' },
        query: undefined,
      },
    ])
  })

  it('makes no request at all when nothing changed', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'bob',
      roles: ['editor'],
      active: true,
      password: '',
      passwordConfirm: '',
      initial,
      ops,
      refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls.length).toBe(0)
    expect(refreshCalls.length).toBe(1)
  })

  it('shows the localized message on a taken username and stops before the password', async () => {
    const { deps, calls } = fakeDeps([apiError(409, 'username already exists')])
    const { ops, errors, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'ada',
      roles: ['editor'],
      active: true,
      password: 'long-enough-phrase',
      passwordConfirm: 'long-enough-phrase',
      initial,
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(1)
    expect(errors).toContain('users.nameTaken')
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })

  it('hands a taken username on a rename to the username field without status or error id', async () => {
    const { deps } = fakeDeps([apiError(409, 'username already exists')])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()
    const fieldErrors: [string, string][] = []

    await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'ada',
      roles: ['editor'],
      active: true,
      password: '',
      passwordConfirm: '',
      initial,
      ops,
      refresh,
      fieldError: (field, message) => {
        fieldErrors.push([field, message])
      },
    })

    expect(fieldErrors).toEqual([['username', 'users.nameTaken']])
    expect(errors.filter((message) => message !== null)).toEqual([])
  })

  it('says that a change without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'ada',
      roles: ['editor'],
      active: true,
      password: '',
      passwordConfirm: '',
      initial,
      ops,
      refresh,
    })

    expect(errors).toContainEqual(noAnswerFailure('users.saveFailed', '0a0b0c0d0e0f'))
  })

  it('shows the last-administrator message when the role change is refused', async () => {
    const { deps } = fakeDeps([
      Object.assign(new Error('the last admin must keep users.manage'), {
        status: 409,
        name: 'ApiError',
        data: { error: 'the last admin must keep users.manage', code: 'LAST_ADMIN', retryable: false },
      }),
    ])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userUpdate, {
      deps,
      userId: 'u1',
      username: 'bob',
      roles: [],
      active: true,
      password: '',
      passwordConfirm: '',
      initial,
      ops,
      refresh,
    })

    expect(errors).toContain(referencedFailure('users.lastAdminRoles', 409))
  })
})

describe('userDelete', () => {
  it('makes no request while the dialog is not confirmed', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: false, ops, refresh })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
  })

  it('anonymises by default, toasts the outcome and reloads', async () => {
    const { deps, calls, toast } = fakeDeps([{ ok: true, reassignTo: null }])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'DELETE', path: '/users/u1' }, body: { reassignTo: null }, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('users.deletedAnonymized')
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
  })

  it('sends the chosen target and names it in the toast', async () => {
    const { deps, calls, toast } = fakeDeps([{ ok: true, reassignTo: { id: 'u2', name: 'berta' } }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: 'u2', confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(result.ok && result.result).toEqual({ reassignTo: { id: 'u2', name: 'berta' }, events: null })
    expect(calls).toEqual([
      { route: { method: 'DELETE', path: '/users/u1' }, body: { reassignTo: 'u2' }, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('users.deletedReassigned:{"username":"berta"}')
  })

  it('reports a failed follow-up task after deleting a user', async () => {
    const events = {
      status: 'error',
      pipelines: [
        {
          event: 'user.deleted',
          pipeline: 'reassignRevisionAuthor',
          status: 'error',
          attempts: 1,
          dead: true,
          error: 'user u2 not found',
        },
        {
          event: 'user.deleted',
          pipeline: 'anonymizeAuditUser',
          status: 'done',
          attempts: 1,
          dead: false,
          error: null,
        },
      ],
    }
    const { deps, toast } = fakeDeps([{ ok: true, reassignTo: null, _events: events }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(toast.error).toHaveBeenCalledWith(
      'users.deletedFollowUpFailed:{"pipelines":"reassignRevisionAuthor"}users.followUpSeeEvents:{"tab":"system.tabs.events"}',
      0,
    )
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('names the reassignment target and notes the follow-up tasks the events queue still runs', async () => {
    const queued = (pipeline: string) => ({
      event: 'user.deleted',
      pipeline,
      status: 'queued',
      attempts: 0,
      dead: false,
      error: null,
    })
    const events = {
      status: 'pending',
      pipelines: [queued('anonymizeAuditUser'), queued('reassignRevisionAuthor'), queued('forgetSecondFactor')],
    }
    const { deps, toast } = fakeDeps([{ ok: true, reassignTo: { id: 'u2', name: 'berta' }, _events: events }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: 'u2', confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('users.deletedReassignedQueued:{"username":"berta"}')
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('names the anonymised outcome while a follow-up task is still pending', async () => {
    const events = {
      status: 'pending',
      pipelines: [
        {
          event: 'user.deleted',
          pipeline: 'reassignRevisionAuthor',
          status: 'pending',
          attempts: 0,
          dead: false,
          error: null,
        },
      ],
    }
    const { deps, toast } = fakeDeps([{ ok: true, reassignTo: null, _events: events }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('users.deletedAnonymizedQueued')
  })

  it('confirms a user deletion whose follow-up tasks are done', async () => {
    const events = {
      status: 'done',
      pipelines: [
        {
          event: 'user.deleted',
          pipeline: 'anonymizeAuditUser',
          status: 'done',
          attempts: 1,
          dead: false,
          error: null,
        },
      ],
    }
    const { deps, toast } = fakeDeps([{ ok: true, reassignTo: null, _events: events }])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('users.deletedAnonymized')
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('shows the self-protection message and skips the reload', async () => {
    const { deps } = fakeDeps([apiError(400, 'you cannot delete yourself')])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: true, ops, refresh })

    expect(result.ok).toBe(false)
    expect(errors).toContain(referencedFailure('users.cannotDeleteSelf', 400))
    expect(refreshCalls.length).toBe(0)
  })

  it('explains an unusable target and keeps the user', async () => {
    const { deps } = fakeDeps([apiError(400, 'reassignTo must be an active user')])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: 'u2', confirmed: true, ops, refresh })

    expect(result.ok).toBe(false)
    expect(errors).toContainEqual(askFix('users.reassignUnusable'))
    expect(refreshCalls.length).toBe(0)
  })

  it('explains an unknown target and keeps the user', async () => {
    const { deps } = fakeDeps([apiError(404, 'user u2 not found')])
    const { ops, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(userDelete, { deps, userId: 'u1', reassignTo: 'u2', confirmed: true, ops, refresh })

    expect(result.ok).toBe(false)
    expect(errors).toContain(referencedFailure('users.reassignUnknown', 404))
    expect(refreshCalls.length).toBe(0)
  })

  it('says that a delete without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { ops, errors } = fakeOps()
    const { refresh } = fakeRefresh()

    await runAction(userDelete, { deps, userId: 'u1', reassignTo: null, confirmed: true, ops, refresh })

    expect(errors).toContainEqual(noAnswerFailure('users.deleteFailed', '0a0b0c0d0e0f'))
  })
})

describe('previewPrune', () => {
  it('fills the result from orphaned and calls exactly GET /admin/images/status', async () => {
    const { deps, calls } = fakeDeps([{ sizes: [], job: null, orphaned: { sizes: ['old-size'], variants: 5 } }])

    const result = await runAction(previewPrune, { deps })

    expect(result.ok).toBe(true)
    expect(result.ok && result.result).toEqual({ sizes: ['old-size'], variants: 5 })
    expect(calls).toEqual([
      { route: { method: 'GET', path: '/admin/images/status' }, body: undefined, query: undefined },
    ])
  })

  it('fails at guard.selection on an empty orphan set, so no dialog opens', async () => {
    const { deps } = fakeDeps([{ sizes: [], job: null, orphaned: { sizes: [], variants: 0 } }])

    const result = await runAction(previewPrune, { deps })

    expect(result).toEqual({ ok: false, error: 'guard.selection' })
  })
})

describe('prune', () => {
  it('fails the dialog guard and makes no request when not confirmed', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(prune, {
      deps,
      sizes: ['old-size'],
      confirmed: false,
      ops: fakeOps().ops,
      refresh: fakeRefresh().refresh,
    })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls.length).toBe(0)
  })

  it('prunes the given sizes, toasts, reloads, and clears busy', async () => {
    const { deps, calls, toast } = fakeDeps([{ sizes: 2, variants: 10 }])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(prune, { deps, sizes: ['old-size', 'stale'], confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/admin/images/prune' },
        body: { sizes: ['old-size', 'stale'] },
        query: undefined,
      },
    ])
    expect(toast.success).toHaveBeenCalledWith('images.pruneDone')
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
  })

  it('sets the inline error on a 400 without a toast beside it, and clears busy', async () => {
    const message = 'images: size "thumb" is not a registered size'
    const { deps, toast } = fakeDeps([apiError(400, message)])
    const { ops, errors, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(prune, { deps, sizes: ['thumb'], confirmed: true, ops, refresh })

    expect(result.ok).toBe(false)
    expect(errors).toContainEqual(askFailure('images.pruneFailed'))
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })

  it('names the prune as what failed in the inline error when the request did not reach the server', async () => {
    const { deps, toast } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { ops, errors } = fakeOps()

    await runAction(prune, { deps, sizes: ['thumb'], confirmed: true, ops, refresh: fakeRefresh().refresh })

    expect(errors).toContainEqual(noAnswerFailure('images.pruneFailed', '0a0b0c0d0e0f'))
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('imagesRetryFailed', () => {
  it('fails the dialog guard and makes no request when nothing failed', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(imagesRetryFailed, {
      deps,
      variants: 0,
      confirmed: true,
      ops: fakeOps().ops,
      refresh: fakeRefresh().refresh,
    })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls.length).toBe(0)
  })

  it('fails the dialog guard and makes no request when not confirmed', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(imagesRetryFailed, {
      deps,
      variants: 4,
      confirmed: false,
      ops: fakeOps().ops,
      refresh: fakeRefresh().refresh,
    })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls.length).toBe(0)
  })

  it('posts the retry route, toasts the counts, reloads and clears busy', async () => {
    const { deps, calls, toast } = fakeDeps([{ variants: 4, media: 2, job: null }])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(imagesRetryFailed, { deps, variants: 4, confirmed: true, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/images/retry-failed' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith(
      'images.retryFailedQueued:{"variants":"images.variantCount_other:{\\"n\\":4}","media":"images.mediaCount_other:{\\"n\\":2}"}',
    )
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
  })

  it('sets the inline error and skips the reload on a 409, and clears busy', async () => {
    const message = 'images: shutting down'
    const { deps, toast } = fakeDeps([apiError(409, message)])
    const { ops, errors, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(imagesRetryFailed, { deps, variants: 4, confirmed: true, ops, refresh })

    expect(result.ok).toBe(false)
    expect(errors).toContainEqual(askFailure('images.retryFailedError'))
    expect(toast.error).toHaveBeenCalledWith(askFailure('images.retryFailedError'))
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })
})

describe('mediaReconcile', () => {
  const report = { blobsWithoutRow: ['media/stray.png'], rowsWithoutBlob: ['media/lost.png'] }

  it('posts the report route and clears busy', async () => {
    const { deps, calls } = fakeDeps([report])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(mediaReconcile, { deps, ops })

    expect(result.ok && result.result).toEqual(report)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/media/reconcile' }, body: undefined, query: undefined },
    ])
    expect(busyLog).toEqual([true, false])
  })

  it('sets the inline error and toasts on a failure', async () => {
    const message = 'media: not allowed'
    const { deps, toast } = fakeDeps([apiError(403, message)])
    const { ops, errors, busyLog } = fakeOps()

    const result = await runAction(mediaReconcile, { deps, ops })

    expect(result.ok).toBe(false)
    expect(errors).toContain(referencedFailure(ledFailure('media.reconcile.failed', 'error.status.403'), 403))
    expect(toast.error).toHaveBeenCalledWith(
      referencedFailure(ledFailure('media.reconcile.failed', 'error.status.403'), 403),
    )
    expect(busyLog).toEqual([true, false])
  })
})

describe('mediaReconcileDelete', () => {
  it('fails the dialog guard and makes no request when not confirmed', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(mediaReconcileDelete, { deps, orphans: 2, confirmed: false, ops: fakeOps().ops })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls.length).toBe(0)
  })

  it('toasts the plural form for several deleted files', async () => {
    const { deps, toast } = fakeDeps([{ blobsWithoutRow: ['media/a.png', 'media/b.png'], rowsWithoutBlob: [] }])

    await runAction(mediaReconcileDelete, { deps, orphans: 2, confirmed: true, ops: fakeOps().ops })

    expect(toast.success).toHaveBeenCalledWith('media.reconcile.deleteDone_other:{"count":2}')
  })

  it('fails the dialog guard without orphans', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(mediaReconcileDelete, { deps, orphans: 0, confirmed: true, ops: fakeOps().ops })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls.length).toBe(0)
  })

  it('posts the delete route and toasts the deleted count', async () => {
    const { deps, calls, toast } = fakeDeps([{ blobsWithoutRow: ['media/stray.png'], rowsWithoutBlob: [] }])
    const { ops, busyLog } = fakeOps()

    const result = await runAction(mediaReconcileDelete, { deps, orphans: 1, confirmed: true, ops })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/media/reconcile/delete' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('media.reconcile.deleteDone_one:{"count":1}')
    expect(busyLog).toEqual([true, false])
  })
})

const declaredSizes = [{ name: 'content', width: 1200, fit: 'inside' as const, format: 'webp' as const, quality: 82 }]

describe('imagesRegisterAndSync', () => {
  const job = {
    id: 'job1',
    state: 'running' as const,
    total: 10,
    done: 0,
    failed: 0,
    cursor: '',
    startedAt: 1,
    updatedAt: 1,
    finishedAt: null,
    error: null,
  }

  it('registers before syncing, in that order, toasts, and reloads', async () => {
    const { deps, calls, toast } = fakeDeps([undefined, job])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(imagesRegisterAndSync, { deps, sizes: declaredSizes, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'PUT', path: '/admin/images/sizes' }, body: { sizes: declaredSizes }, query: undefined },
      { route: { method: 'POST', path: '/admin/images/sync' }, body: undefined, query: undefined },
    ])
    expect(result.ok && result.result).toEqual(job)
    expect(toast.success).toHaveBeenCalledWith('images.syncStarted')
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
  })

  it('a name collision on registration (409) does not fail the action and sync still runs and reloads', async () => {
    const message = 'images: size "content" is defined in config'
    const { deps, calls, toast } = fakeDeps([apiError(409, message), job])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(imagesRegisterAndSync, { deps, sizes: declaredSizes, ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls.length).toBe(2)
    expect(calls[1]).toEqual({
      route: { method: 'POST', path: '/admin/images/sync' },
      body: undefined,
      query: undefined,
    })
    expect(result.ok && result.result).toEqual(job)
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(1)
  })

  it('skips registration when nothing is declared and still syncs', async () => {
    const { deps, calls } = fakeDeps([job])
    const { ops } = fakeOps()
    const { refresh } = fakeRefresh()

    const result = await runAction(imagesRegisterAndSync, { deps, sizes: [], ops, refresh })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/images/sync' }, body: undefined, query: undefined },
    ])
    expect(result.ok && result.result).toEqual(job)
  })

  it('is silent on a 409 from the sync half', async () => {
    const { deps, toast } = fakeDeps([undefined, apiError(409, 'images: sync job job1 is running')])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(imagesRegisterAndSync, { deps, sizes: declaredSizes, ops, refresh })

    expect(result.ok).toBe(true)
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
  })

  it('toasts and fails when registration hits an error other than 409', async () => {
    const { deps, calls, toast } = fakeDeps([apiError(500, 'boom')])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(imagesRegisterAndSync, { deps, sizes: declaredSizes, ops, refresh })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(1)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('images.registerFailed', 500))
    expect(refreshCalls.length).toBe(0)
    expect(busyLog).toEqual([true, false])
  })
})

describe('eventsRetryAll', () => {
  it('retries all, toasts the count and reloads', async () => {
    const { deps, calls, toast } = fakeMigrationsOrEventsDeps([{ retried: 3, skipped: 0 }])
    const { ops, busyLog } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryAll, { deps, ops, refresh, count: 3 })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/events/retry' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('events.retriedAll_other:{"count":3}')
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
  })

  it('warns instead of toasting success when every dead event was skipped because its run is still going', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([{ retried: 0, skipped: 2 }])
    const { ops } = fakeOps()
    const notice = vi.fn()

    const result = await runAction(eventsRetryAll, { deps, ops, refresh: fakeRefresh().refresh, count: 2, notice })

    expect(result.ok).toBe(true)
    expect(toast.success).not.toHaveBeenCalled()
    expect(notice).toHaveBeenCalledWith({
      message: 'events.retrySkipped_other:{"count":2}',
      fix: 'events.retrySkipped.fix_other',
    })
  })

  it('toasts the retried count and warns about the skipped ones on a partial retry', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([{ retried: 2, skipped: 1 }])
    const { ops } = fakeOps()
    const notice = vi.fn()

    await runAction(eventsRetryAll, { deps, ops, refresh: fakeRefresh().refresh, count: 3, notice })

    expect(toast.success).toHaveBeenCalledWith('events.retriedAll_other:{"count":2}')
    expect(notice).toHaveBeenCalledWith({
      message: 'events.retrySkipped_one:{"count":1}',
      fix: 'events.retrySkipped.fix_one',
    })
  })

  it('fails the dialog guard and makes no request when count is 0', async () => {
    const { deps, calls } = fakeMigrationsOrEventsDeps([])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryAll, { deps, ops, refresh, count: 0 })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(refreshCalls.length).toBe(0)
  })

  it('toasts what failed with the error message and skips the reload', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(500, 'boom')])
    const {
      ops: { setBusy, busy },
    } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryAll, { deps, ops: { setBusy, busy }, refresh, count: 2 })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('events.retryFailed', 500))
    expect(refreshCalls.length).toBe(0)
  })

  it('shows what failed where it was confirmed when the caller offers a place for it, without a toast', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(403, 'forbidden')])
    const {
      ops: { setBusy, busy },
    } = fakeOps()
    const shown: Array<[unknown, unknown]> = []
    const withError = {
      setBusy,
      busy,
      setError: (message: unknown, tone?: unknown) => {
        shown.push([message, tone])
      },
    }

    const result = await runAction(eventsRetryAll, { deps, ops: withError, refresh: fakeRefresh().refresh, count: 2 })

    expect(result.ok).toBe(false)
    expect(shown.at(-1)).toEqual(['error.detail:{"lead":"events.retryFailed","detail":"error.status.403"}', 'warning'])
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('eventsAbandon', () => {
  it('gives the run up on the route of the capability, toasts and reloads', async () => {
    const { deps, calls, toast } = fakeMigrationsOrEventsDeps([{ abandoned: 1 }])
    const { ops, busyLog, errors } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsAbandon, { deps, ops, refresh, id: 'evt-9' })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/events/evt-9/abandon' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('events.abandoned:{"list":"events.dead"}')
    expect(refreshCalls.length).toBe(1)
    expect(busyLog).toEqual([true, false])
    expect(errors.filter((message) => message !== null)).toEqual([])
  })

  it('answers a 404 with its own warning, marks the failure as gone and skips the reload', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(404, 'no pending or running event with that id')])
    const shown: Array<[DisplayText, 'warning' | undefined]> = []
    const ops: BusyPort = {
      setBusy: () => {},
      busy: () => false,
      setError: (message, tone) => {
        if (message !== null) shown.push([message, tone])
      },
    }
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsAbandon, { deps, ops, refresh, id: 'evt-9' })

    expect(result.ok).toBe(false)
    expect(!result.ok && result.meta).toEqual({ gone: true })
    expect(shown).toEqual([['events.abandonGone', 'warning']])
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
  })

  it('shows any other refusal as a warning that names what failed', async () => {
    const { deps } = fakeMigrationsOrEventsDeps([apiError(403, 'forbidden')])
    const shown: Array<[DisplayText, 'warning' | undefined]> = []
    const ops: BusyPort = {
      setBusy: () => {},
      busy: () => false,
      setError: (message, tone) => {
        if (message !== null) shown.push([message, tone])
      },
    }

    const result = await runAction(eventsAbandon, { deps, ops, refresh: fakeRefresh().refresh, id: 'evt-9' })

    expect(result.ok).toBe(false)
    expect(!result.ok && result.meta).toBeUndefined()
    expect(shown).toEqual([[ledFailure('events.abandonFailed', 'error.status.403'), 'warning']])
  })

  it('shows a server error as an error, with the error id kept apart', async () => {
    const { deps } = fakeMigrationsOrEventsDeps([
      Object.assign(apiError(500, 'boom'), {
        data: { error: 'boom', code: 'INTERNAL', retryable: false, runId: 'run-77' },
      }),
    ])
    const shown: Array<[DisplayText, 'warning' | undefined]> = []
    const ops: BusyPort = {
      setBusy: () => {},
      busy: () => false,
      setError: (message, tone) => {
        if (message !== null) shown.push([message, tone])
      },
    }
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsAbandon, { deps, ops, refresh, id: 'evt-9' })

    expect(result.ok).toBe(false)
    expect(shown).toHaveLength(1)
    expect(shown[0]?.[1]).toBeUndefined()
    expect(technicalOf(shown[0]?.[0] ?? '')[0]?.errorId).toBe('run-77')
    expect(messageOf(shown[0]?.[0] ?? '')).toBe(ledFailure('events.abandonFailed', 'reason.serverError'))
    expect(refreshCalls.length).toBe(0)
  })

  it('discards a second start while the first one runs', async () => {
    const { deps, calls } = fakeMigrationsOrEventsDeps([])
    const ops: BusyPort = { setBusy: () => {}, busy: () => true, setError: () => {} }

    const result = await runAction(eventsAbandon, { deps, ops, refresh: fakeRefresh().refresh, id: 'evt-9' })

    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
  })
})

describe('eventsRetryOne', () => {
  it('retries one event, toasts and reloads', async () => {
    const { deps, calls, toast } = fakeMigrationsOrEventsDeps([{ retried: 1 }])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryOne, { deps, ops, refresh, id: 'evt-1', event: 'page.saved' })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'POST', path: '/admin/events/dead/evt-1/retry' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('events.retriedOne')
    expect(refreshCalls.length).toBe(1)
  })

  it('toasts events.retryNotFound on a 404 and skips the reload', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(404, 'nope')])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryOne, { deps, ops, refresh, id: 'evt-1', event: 'page.saved' })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('events.retryNotFound', 404))
    expect(refreshCalls.length).toBe(0)
  })

  it('puts the refusal of a 409 RUN_ALIVE into the notice, without a toast or an error id, and skips the reload', async () => {
    const refusal = Object.assign(
      apiError(409, 'events/queue: the abandoned run of event "evt-1" is still going', { reason: 'run-alive' }),
      {
        data: {
          error: 'still going',
          code: 'RUN_ALIVE',
          retryable: false,
          runId: 'run-5',
          details: { reason: 'run-alive' },
        },
      },
    )
    const { deps, toast } = fakeMigrationsOrEventsDeps([refusal])
    const warning = vi.fn()
    const notice = vi.fn()
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryOne, {
      deps: { ...deps, toast: { ...toast, warning } },
      ops,
      refresh,
      id: 'evt-1',
      event: 'page.saved',
      notice,
    })

    expect(result.ok).toBe(false)
    expect(notice).toHaveBeenCalledWith({
      message: 'events.retryRunAlive:{"event":"page.saved"}',
      fix: 'events.retryRunAlive.fix',
    })
    expect(warning).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(refreshCalls.length).toBe(0)
  })

  it('toasts what failed with the error message on any other error', async () => {
    const { deps, toast } = fakeMigrationsOrEventsDeps([apiError(500, 'boom')])
    const { ops } = fakeOps()
    const { refresh, calls: refreshCalls } = fakeRefresh()

    const result = await runAction(eventsRetryOne, { deps, ops, refresh, id: 'evt-1', event: 'page.saved' })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(referencedFailure('events.retryFailed', 500))
    expect(refreshCalls.length).toBe(0)
  })
})

describe('mediaReconcileDelete refused by the file storage', () => {
  it('says how many files stay, without their keys', async () => {
    const setError = vi.fn()
    const { deps } = fakeDeps([
      new ApiError(503, 'media/default: 2 of 3 files could not be deleted', 'TRANSIENT', true, undefined, undefined, {
        keys: ['media/a.png', 'media/b.png'],
      }),
    ])

    await runAction(mediaReconcileDelete, {
      deps,
      confirmed: true,
      orphans: 3,
      ops: { setBusy: vi.fn(), busy: () => false, setError },
    })

    const said = JSON.stringify(setError.mock.calls.at(-1))
    expect(said).toContain('media.reconcile.keysRefused_other:{\\"count\\":2}')
    expect(said).not.toContain('media/a.png')
  })
})

describe('what a refused reconcile delete says is left', () => {
  const answer = async (details: Record<string, unknown>) => {
    const { deps } = fakeDeps([new ApiError(503, 'x', 'TRANSIENT', true, undefined, undefined, details)])
    const ops = { setBusy: vi.fn(), busy: () => false, setError: vi.fn() }
    await runAction(mediaReconcileDelete, { deps, confirmed: true, orphans: 4, ops })
    return JSON.stringify(ops.setError.mock.calls.at(-1)?.[0])
  }

  it('says at least, where only the refused files are known', async () => {
    expect(await answer({ keys: ['a'] })).toContain('media.reconcile.keysRefused_one')
  })

  it('counts the files that were not tried too, where the server says how many', async () => {
    expect(await answer({ keys: ['a'], untried: 2 })).toContain('media.reconcile.keysLeft_other:{\\"count\\":3}')
  })
})

describe('the fix of a refused reconcile delete', () => {
  it('is the one of the reason where the reason brings one', async () => {
    const { deps } = fakeDeps([
      new ApiError(503, 'x', 'TRANSIENT', true, undefined, 'media.reconcileDelete', {
        reason: 'storage-unreachable',
        keys: ['a'],
      }),
    ])
    const setError = vi.fn()

    await runAction(mediaReconcileDelete, {
      deps,
      confirmed: true,
      orphans: 1,
      ops: { setBusy: vi.fn(), busy: () => false, setError },
    })

    const said = JSON.stringify(setError.mock.calls.at(-1)?.[0])
    expect(said).not.toContain('media.reconcile.keys.fix')
    expect(said).toContain('"fix":')
  })
})
