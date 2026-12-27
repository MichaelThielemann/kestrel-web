import { describe, expect, it, vi } from 'vitest'
import { runAction } from '#kestrel-core/app/utils/actions'
import { MOVE_FAILED, emptyTrash, purgeItems, restoreItems, trashItems } from './mediaTrash'
import { fakeDeps, unansweredFetchError } from './__fixtures__/fake-deps'

const apiError = (status: number, message: string) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: { error: message, code: status === 404 ? 'NOT_FOUND' : 'INTERNAL', retryable: false },
  })

const ids = (n: number, prefix = 'f') => Array.from({ length: n }, (_, i) => `${prefix}${i}`)

describe('trashItems', () => {
  it('sends the files in blocks of at most 200 ids and each folder once, then reloads once', async () => {
    const files = ids(201)
    const { deps, calls } = fakeDeps([
      { ids: files.slice(0, 200), skipped: [], unchanged: [] },
      { ids: [], skipped: [{ id: 'f200', reason: 'not_found' }], unchanged: [] },
      { path: 'docs', ids: ['d1', 'd2'], unchanged: [] },
    ])
    const refresh = vi.fn(() => undefined)
    const progress = vi.fn()

    const result = await runAction(trashItems, {
      deps,
      fileIds: files,
      folderPaths: ['docs'],
      refresh,
      onProgress: progress,
    })

    expect(calls.map((c) => c.route)).toEqual([
      { method: 'POST', path: '/media/trash' },
      { method: 'POST', path: '/media/trash' },
      { method: 'POST', path: '/media/trash/folders/docs' },
    ])
    expect(calls[0]?.body).toEqual({ ids: files.slice(0, 200) })
    expect(calls[1]?.body).toEqual({ ids: ['f200'] })
    expect(progress.mock.calls).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      ok: true,
      result: {
        done: [...files.slice(0, 200), 'd1', 'd2'],
        unchanged: [],
        skipped: [{ id: 'f200', reason: 'not_found' }],
        failed: [],
        renamed: [],
        copyFailed: [],
        cancelled: false,
        unsent: [],
        folders: [{ path: 'docs', moved: ['d1', 'd2'] }],
      },
    })
  })

  it('keeps apart the ids that were in the trash already, also below a trashed folder', async () => {
    const { deps } = fakeDeps([
      { ids: ['a', 'x'], skipped: [], unchanged: ['x'] },
      { path: 'events', ids: ['new1', 'new2', 'old'], unchanged: ['old'] },
      { path: 'drafts', ids: [], unchanged: [] },
    ])

    const result = await runAction(trashItems, {
      deps,
      fileIds: ['a', 'x'],
      folderPaths: ['events', 'drafts'],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.unchanged).toEqual(['x', 'old'])
    expect(result.ok && result.result?.folders).toEqual([
      { path: 'events', moved: ['new1', 'new2'] },
      { path: 'drafts', moved: [] },
    ])
  })

  it('names the files and folders it never sent after the signal aborted', async () => {
    const controller = new AbortController()
    const files = ids(450)
    const { deps, calls } = fakeDeps([{ ids: files.slice(0, 200), skipped: [], unchanged: [] }])

    const result = await runAction(trashItems, {
      deps,
      fileIds: files,
      folderPaths: ['docs'],
      refresh: vi.fn(() => undefined),
      signal: controller.signal,
      onProgress: () => controller.abort(),
    })

    expect(calls).toHaveLength(1)
    expect(result.ok && result.result?.cancelled).toBe(true)
    expect(result.ok && result.result?.unsent).toEqual([...files.slice(200), 'docs'])
  })

  it('hands its report out before the reload, so a failed reload does not lose what the server did', async () => {
    const { deps } = fakeDeps([{ ids: ['a'], skipped: [], unchanged: [] }])
    const report = vi.fn()

    const result = await runAction(trashItems, {
      deps,
      fileIds: ['a'],
      folderPaths: [],
      report,
      refresh: () => Promise.reject(new Error('reload failed')),
    })

    expect(result.ok).toBe(false)
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ done: ['a'] }))
  })

  it('reports every id of a failed block and keeps going with the next one', async () => {
    const { deps } = fakeDeps([apiError(500, 'boom'), apiError(404, 'gone')])

    const result = await runAction(trashItems, {
      deps,
      fileIds: ['a', 'b'],
      folderPaths: ['old'],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.failed).toEqual([
      { id: 'a', message: 'boom', status: 500, code: 'INTERNAL', reached: true },
      { id: 'b', message: 'boom', status: 500, code: 'INTERNAL', reached: true },
      { id: 'old', message: 'gone', status: 404, code: 'NOT_FOUND', reached: true },
    ])
  })

  it('keeps the error id of a block that got no answer and marks it as not reaching the server', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])

    const result = await runAction(trashItems, {
      deps,
      fileIds: ['a'],
      folderPaths: [],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.failed).toEqual([
      { id: 'a', message: 'Request failed', status: 0, code: 'INTERNAL', reached: false, requestId: '0a0b0c0d0e0f' },
    ])
  })

  it('keeps the step and the details of a group that ran out of time, so its failure text can name them', async () => {
    const timeout = Object.assign(new Error('timed out'), {
      status: 503,
      name: 'ApiError',
      data: {
        error: 'timed out',
        code: 'TRANSIENT',
        retryable: true,
        step: 'media.trash',
        details: { reason: 'scope-timeout', pipeline: 'trashMedia' },
      },
    })
    const { deps } = fakeDeps([timeout])

    const result = await runAction(trashItems, {
      deps,
      fileIds: ['a'],
      folderPaths: [],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.failed).toEqual([
      {
        id: 'a',
        message: 'timed out',
        status: 503,
        code: 'TRANSIENT',
        retryable: true,
        reached: true,
        step: 'media.trash',
        details: { reason: 'scope-timeout', pipeline: 'trashMedia' },
      },
    ])
  })
})

describe('restoreItems', () => {
  it('passes renamed items through', async () => {
    const { deps, calls } = fakeDeps([
      { ids: ['a'], skipped: [], renamed: [{ id: 'a', from: 'x.png', to: 'x-2.png' }], unchanged: [] },
    ])

    const result = await runAction(restoreItems, { deps, ids: ['a'] })

    expect(calls).toEqual([
      { route: { method: 'POST', path: '/media/trash/restore' }, body: { ids: ['a'] }, query: undefined },
    ])
    expect(result.ok && result.result?.renamed).toEqual([{ id: 'a', from: 'x.png', to: 'x-2.png' }])
  })
})

describe('purgeItems', () => {
  it('stops between blocks once the signal aborts and says so', async () => {
    const controller = new AbortController()
    const { deps, calls } = fakeDeps([{ ids: ids(200), skipped: [] }])

    const result = await runAction(purgeItems, {
      deps,
      ids: ids(250),
      onProgress: () => controller.abort(),
      signal: controller.signal,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.route).toEqual({ method: 'POST', path: '/media/trash/purge' })
    expect(result.ok && result.result?.cancelled).toBe(true)
  })

  it('keeps a referenced item as skipped', async () => {
    const { deps } = fakeDeps([{ ids: ['a'], skipped: [{ id: 'b', reason: 'referenced' }] }])

    const result = await runAction(purgeItems, { deps, ids: ['a', 'b'] })

    expect(result.ok && result.result).toEqual({
      done: ['a'],
      unchanged: [],
      skipped: [{ id: 'b', reason: 'referenced' }],
      failed: [],
      renamed: [],
      copyFailed: [],
      cancelled: false,
      unsent: [],
      folders: [],
    })
  })
})

describe('a partly failed trash or restore answer', () => {
  it('counts the ids whose public copy stayed as done and keeps them apart as copy failures', async () => {
    const { deps } = fakeDeps([
      { ids: ['a', 'b'], unchanged: [], skipped: [], copyFailed: [{ id: 'b', message: 'copy gone wrong' }] },
    ])

    const result = await runAction(trashItems, {
      deps,
      fileIds: ['a', 'b'],
      folderPaths: [],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.done).toEqual(['a', 'b'])
    expect(result.ok && result.result?.copyFailed).toEqual([{ id: 'b', message: 'copy gone wrong' }])
    expect(result.ok && result.result?.failed).toEqual([])
  })

  it('reports the ids the store could not move as failures with its message, and leaves them out of done', async () => {
    const { deps } = fakeDeps([
      { ids: ['a'], unchanged: [], skipped: [], failed: [{ id: 'c', message: 'store refused' }] },
    ])

    const result = await runAction(restoreItems, { deps, ids: ['a', 'c'], refresh: vi.fn(() => undefined) })

    expect(result.ok && result.result?.done).toEqual(['a'])
    expect(result.ok && result.result?.failed).toEqual([
      { id: 'c', message: 'store refused', status: 0, code: MOVE_FAILED, reached: true },
    ])
  })

  it('reads the failed and copyFailed lists of a folder run the same way', async () => {
    const { deps } = fakeDeps([
      {
        path: 'docs',
        ids: ['d1'],
        unchanged: [],
        failed: [{ id: 'd2', message: 'no' }],
        copyFailed: [{ id: 'd1', message: 'copy' }],
      },
    ])

    const result = await runAction(trashItems, {
      deps,
      fileIds: [],
      folderPaths: ['docs'],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.failed.map((f) => f.id)).toEqual(['d2'])
    expect(result.ok && result.result?.copyFailed.map((f) => f.id)).toEqual(['d1'])
  })
})

describe('emptyTrash', () => {
  it('posts once without ids', async () => {
    const { deps, calls } = fakeDeps([{ ids: ['a'], skipped: [] }])

    await runAction(emptyTrash, { deps })

    expect(calls).toEqual([{ route: { method: 'POST', path: '/media/trash/empty' }, body: {}, query: undefined }])
  })
})

describe('a purge answer with a code per id', () => {
  it.each([
    ['not-tried', 'PURGE_NOT_TRIED'],
    ['delete-failed', 'PURGE_UNFINISHED'],
    ['later', 'PURGE_UNFINISHED'],
    [undefined, 'PURGE_INCOMPLETE'],
  ])('keeps the reason %s apart as %s', async (reason, code) => {
    const { deps } = fakeDeps([
      {
        ids: [],
        unchanged: [],
        skipped: [],
        failed: [{ id: 'c', message: 'store refused', ...(reason === undefined ? {} : { reason }) }],
      },
    ])

    const result = await runAction(purgeItems, { deps, ids: ['c'] })

    expect(result.ok && result.result?.failed.map((f) => f.code)).toEqual([code])
  })
})

describe('a purge that deleted nothing', () => {
  const refused = (details: Record<string, unknown>) =>
    Object.assign(new Error('x'), {
      status: 503,
      name: 'ApiError',
      data: { error: 'x', code: 'TRANSIENT', retryable: true, details },
    })

  it('reports each id as the error names it, the storage cause only for those that were tried', async () => {
    const { deps } = fakeDeps([
      refused({
        reason: 'storage-access-denied',
        failed: [
          { id: 'a', message: 'denied', reason: 'delete-failed' },
          { id: 'b', message: 'not tried', reason: 'not-tried' },
          { id: 'c', message: 'denied', reason: 'later' },
        ],
        skipped: [{ id: 'd', reason: 'referenced' }],
      }),
    ])

    const result = await runAction(purgeItems, { deps, ids: ['a', 'b', 'c', 'd'] })
    const report = result.ok ? result.result : undefined

    expect(report?.skipped).toEqual([{ id: 'd', reason: 'referenced' }])
    expect(report?.failed.map((f) => [f.id, f.code, f.details?.reason])).toEqual([
      ['a', 'TRANSIENT', 'storage-access-denied'],
      ['b', 'PURGE_NOT_TRIED', undefined],
      ['c', 'TRANSIENT', 'storage-access-denied'],
    ])
  })

  it('reports every id with the failure of the answer where the error names none', async () => {
    const { deps } = fakeDeps([refused({ reason: 'storage-access-denied' })])

    const result = await runAction(purgeItems, { deps, ids: ['a', 'b'] })

    expect(result.ok && result.result?.failed.map((f) => [f.id, f.code])).toEqual([
      ['a', 'TRANSIENT'],
      ['b', 'TRANSIENT'],
    ])
  })
})
