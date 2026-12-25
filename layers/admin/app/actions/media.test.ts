import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { errorIdOf } from '../utils/api-failure'
import { isSilent, plainText, technicalOf, type DisplayText } from '../utils/display-text'
import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { runAction } from '#kestrel-core/app/utils/actions'
import { createFolder, deleteItems, lostVersion, renameOrMove, setMediaFraming, setMediaMeta, setMediaProvenance, upload, uploadTimeoutMs, type DeleteItemsResult } from './media'
import type { UploadItem } from '../composables/useMediaUpload'
import { isRetryable } from '../utils/upload-queue'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { FAILURE_TOAST_MS } from './steps/notify'
import type { UploadRequestOptions, UploadTransport } from '../composables/useUploadTransport'
import { UploadTransportError } from '../utils/upload-transport-error'
import type { ApiRoute } from '../utils/capabilities'
import { fakeDeps, referencedFailure, unansweredFetchError, askFailure } from './__fixtures__/fake-deps'

const CODE_OF: Record<number, string> = {
  400: 'VALIDATION', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE', 415: 'UNSUPPORTED', 429: 'RATE_LIMITED', 500: 'INTERNAL', 503: 'TRANSIENT',
}

const apiError = (status: number, message: string, details?: ApiErrorDetails) => Object.assign(new Error(message), {
  status,
  name: 'ApiError',
  data: { error: message, code: CODE_OF[status] ?? 'INTERNAL', retryable: status === 429 || status === 503, ...(details ? { details } : {}) },
})

const apart = (message: string, id: string) => ({ message, technical: [{ text: `error.idSegment:${JSON.stringify({ id })}`, errorId: id }] })
const apartNoAnswer = (message: string, id: string) => apart(`error.withHint:${JSON.stringify({ message, hint: `error.unreached:${JSON.stringify({ reference: 'error.noAnswer' })}` })}`, id)

function fakeOps() {
  let busy = false
  return { setBusy: vi.fn((on: boolean) => { busy = on }), busy: () => busy, setError: vi.fn() }
}

describe('createFolder', () => {
  it('creates a folder and refreshes', async () => {
    const { deps, calls } = fakeDeps([{ folder: 'a/b', count: 0 }])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(createFolder, { deps, path: 'a/b', ops, refresh })

    expect(result).toEqual({ ok: true, result: { folder: 'a/b', count: 0 } })
    expect(calls).toEqual([{ route: { method: 'POST', path: '/media/folders' }, body: { path: 'a/b' }, query: undefined }])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('maps a 404 and skips the refresh', async () => {
    const { deps } = fakeDeps([apiError(404, 'nope')])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(createFolder, { deps, path: 'a/b', ops, refresh })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.folderNotFound', 404))
    expect(refresh).not.toHaveBeenCalled()
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('maps a 409, dead for create but kept', async () => {
    const { deps } = fakeDeps([apiError(409, 'conflict')])
    const ops = fakeOps()

    await runAction(createFolder, { deps, path: 'a/b', ops, refresh: vi.fn(() => undefined) })

    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.folderConflict', 409), 'warning')
  })

  it('names what failed in front of an unmapped 500 message', async () => {
    const { deps } = fakeDeps([apiError(500, 'media: boom')])
    const ops = fakeOps()

    await runAction(createFolder, { deps, path: 'a/b', ops, refresh: vi.fn(() => undefined) })

    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.folderCreateFailed', 500))
  })

  it('says that a folder request without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const ops = fakeOps()

    await runAction(createFolder, { deps, path: 'a/b', ops, refresh: vi.fn(() => undefined) })

    expect(ops.setError).toHaveBeenCalledWith(apartNoAnswer('media.folderCreateFailed', '0a0b0c0d0e0f'))
  })
})

describe('renameOrMove', () => {
  it('renames a file with no status mapping', async () => {
    const { deps, calls } = fakeDeps([{ id: 'f1', filename: 'new.jpg' }])
    const ops = fakeOps()

    const result = await runAction(renameOrMove, {
      deps, target: { kind: 'file-rename', id: 'f1', filename: 'new.jpg' }, notify: 'inline', ops, refresh: vi.fn(() => undefined),
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([{ route: { method: 'PATCH', path: '/media/f1' }, body: { filename: 'new.jpg' }, query: undefined }])
  })

  it('names a taken file name in the words of the interface for a file rename', async () => {
    const { deps, toast } = fakeDeps([apiError(409, 'media/default: new.jpg already exists', { field: 'location' })])
    const ops = fakeOps()

    const result = await runAction(renameOrMove, {
      deps, target: { kind: 'file-rename', id: 'f1', filename: 'new.jpg' }, notify: 'toast', ops, refresh: vi.fn(() => undefined),
    })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith('media.fileConflict', 'warning')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('names a file at the target of a folder rename as a taken file name, not as a taken folder', async () => {
    const { deps } = fakeDeps([apiError(409, 'media/default: a/b.png already exists', { field: 'location' })])
    const ops = fakeOps()

    await runAction(renameOrMove, {
      deps, target: { kind: 'folder-rename', path: 'a', name: 'b' }, notify: 'inline', ops, refresh: vi.fn(() => undefined),
    })

    expect(ops.setError).toHaveBeenCalledWith('media.fileConflict', 'warning')
  })

  const move = async (responses: unknown[]) => {
    const { deps, toast } = fakeDeps(responses)
    await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }], dest: 'dst' }, notify: 'toast', ops: fakeOps(), refresh: vi.fn(() => undefined),
    })
    return boundaryCast<DisplayText>(toast.error.mock.calls[0]?.[0], 'host')
  }

  it('leaves a move another account refused outright to the dialog', async () => {
    const shown = await move([new ApiError(400, 'account.write.changed', 'ACCOUNT_CHANGED')])

    expect(isSilent(shown)).toBe(true)
  })

  it.each([
    ['SIGNED_OUT', 'account.write.signedOutFix'],
    ['ACCOUNT_UNCHECKED', 'account.write.uncheckedFix'],
  ])('keeps the fix of a move refused with %s', async (code, fix) => {
    const shown = await move([new ApiError(400, 'what happened', code)])

    expect(plainText(shown)).toContain(fix)
  })

  it('says that the browser was signed out, not that nothing was saved, once a file was moved', async () => {
    const shown = await move([{ id: 'f1' }, new ApiError(400, 'account.write.signedOut', 'SIGNED_OUT')])

    expect(plainText(shown)).toContain('account.write.signedOutPartial')
    expect(plainText(shown)).toContain('account.write.signedOutFix')
  })

  it('does not claim that nothing was saved once some of the files were moved', async () => {
    const { deps, toast } = fakeDeps([{ id: 'f1' }, new ApiError(400, 'account.write.changed', 'ACCOUNT_CHANGED')])

    await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }], dest: 'dst' }, notify: 'toast', ops: fakeOps(), refresh: vi.fn(() => undefined),
    })

    expect(toast.error).toHaveBeenCalledTimes(1)
    const shown = boundaryCast<DisplayText>(toast.error.mock.calls[0]?.[0], 'host')
    expect(isSilent(shown)).toBe(false)
    expect(plainText(shown)).toContain('account.write.changedPartial')
    expect(plainText(shown)).toContain('media.movedBefore')
  })

  it('reports a failed drop once: the toast carries a server error, the inline alert stays unset', async () => {
    const { deps, toast } = fakeDeps([Object.assign(new Error('boom'), { status: 500, name: 'ApiError', data: { error: 'boom' } })])
    const ops = fakeOps()

    await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }], dest: 'dst' }, notify: 'toast', ops, refresh: vi.fn(() => undefined),
    })

    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(ops.setError.mock.calls.filter(([message]) => message !== null)).toEqual([])
  })

  it('names the run id in a server error toast when the request id is unknown', async () => {
    const { deps, toast } = fakeDeps([Object.assign(new Error('boom'), { status: 500, name: 'ApiError', data: { error: 'boom', runId: 'run-7' } })])
    const ops = fakeOps()

    await runAction(renameOrMove, {
      deps, target: { kind: 'file-rename', id: 'f1', filename: 'new.jpg' }, notify: 'toast', ops, refresh: vi.fn(() => undefined),
    })

    const failure = apart('media.renameFailed', 'run-7')
    expect(toast.error).toHaveBeenCalledWith(failure, FAILURE_TOAST_MS)
    expect(ops.setError).not.toHaveBeenCalledWith(failure)
  })

  it.each(['inline', 'toast'] as const)('keeps the error id of a failed move apart, so it can be copied, when the report is %s', async (notify) => {
    const { deps, toast } = fakeDeps([Object.assign(new Error('boom'), { status: 500, name: 'ApiError', data: { error: 'boom', runId: 'run-9' } })])
    const ops = fakeOps()

    await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }], dest: 'dst' }, notify, ops, refresh: vi.fn(() => undefined),
    })

    const reported: unknown[] = [...ops.setError.mock.calls, ...toast.error.mock.calls].map((call: unknown[]) => call[0]).filter((message) => message !== null)
    expect(reported).toEqual([{ message: 'media.moveFailed', technical: [{ text: 'error.idSegment:{"id":"run-9"}', errorId: 'run-9' }] }])
  })

  it('renames a folder and maps a 409 through the shared mapper', async () => {
    const { deps, calls } = fakeDeps([apiError(409, 'exists')])
    const ops = fakeOps()

    const result = await runAction(renameOrMove, {
      deps, target: { kind: 'folder-rename', path: 'a/b', name: 'renamed' }, notify: 'inline', ops, refresh: vi.fn(() => undefined),
    })

    expect(calls).toEqual([{ route: { method: 'PATCH', path: '/media/folders/a/b' }, body: { path: 'a/renamed' }, query: undefined }])
    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.folderConflict', 409), 'warning')
  })

  it('moves two files with one PATCH each', async () => {
    const { deps, calls } = fakeDeps([{}, {}])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(renameOrMove, {
      deps,
      target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }], dest: 'dst' },
      notify: 'toast',
      ops,
      refresh,
    })

    expect(result).toEqual({ ok: true, result: { moved: 2, failed: false, message: null, status: 0, code: '', retryable: false } })
    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/media/f1' }, body: { folder: 'dst' }, query: undefined },
      { route: { method: 'PATCH', path: '/media/f2' }, body: { folder: 'dst' }, query: undefined },
    ])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('skips a folder moved onto itself or into its own descendant', async () => {
    const { deps, calls } = fakeDeps([])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const intoSelf = await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'folder', path: 'a/b' }], dest: 'a/b' }, notify: 'inline', ops, refresh,
    })
    const intoDescendant = await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'folder', path: 'a' }], dest: 'a/b' }, notify: 'inline', ops, refresh,
    })

    expect(calls).toEqual([])
    expect(intoSelf).toEqual({ ok: true, result: { moved: 0, failed: false, message: null, status: 0, code: '', retryable: false } })
    expect(intoDescendant).toEqual({ ok: true, result: { moved: 0, failed: false, message: null, status: 0, code: '', retryable: false } })
  })

  it('stops a move at the first failed target and reloads nothing when nothing moved', async () => {
    const { deps, calls } = fakeDeps([apiError(500, 'boom')])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(renameOrMove, {
      deps,
      target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }], dest: 'dst' },
      notify: 'inline',
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(refresh).not.toHaveBeenCalled()
    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.moveFailed', 500))
  })

  it('reloads once after a move that failed on a later target, and says how many moved before', async () => {
    const { deps, calls } = fakeDeps([null, apiError(500, 'boom')])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(renameOrMove, {
      deps,
      target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }, { type: 'file', id: 'f3' }], dest: 'dst' },
      notify: 'inline',
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(2)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(ops.setError).toHaveBeenCalledWith('media.moveFailed. media.movedBefore:{"dest":"dst"}')
  })

  it('counts the targets that moved before a failure when there are several', async () => {
    const { deps } = fakeDeps([null, null, apiError(500, 'boom')])
    const ops = fakeOps()

    await runAction(renameOrMove, {
      deps,
      target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }, { type: 'file', id: 'f3' }], dest: 'dst' },
      notify: 'inline',
      ops,
      refresh: vi.fn(() => undefined),
    })

    expect(ops.setError).toHaveBeenCalledWith('media.moveFailed. media.movedBeforePlural:{"n":2,"dest":"dst"}')
  })

  it('toasts what moved after the failure, so the error id stays with the failure', async () => {
    const { deps, toast } = fakeDeps([null, apiError(500, 'boom')])

    const result = await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }], dest: 'dst' }, notify: 'toast', ops: fakeOps(), refresh: vi.fn(() => undefined),
    })

    expect(result).toEqual({ ok: false, error: 'media.moveFailed' })
    expect(toast.error).toHaveBeenCalledWith('media.moveFailed. media.movedBefore:{"dest":"dst"}')
  })

  it('reloads after renaming an empty folder, which moved nothing', async () => {
    const { deps } = fakeDeps([{ path: 'b', moved: 0 }])
    const refresh = vi.fn(() => undefined)

    const result = await runAction(renameOrMove, { deps, target: { kind: 'folder-rename', path: 'a', name: 'b' }, notify: 'inline', ops: fakeOps(), refresh })

    expect(result.ok).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('reloads before the busy flag drops, and a reload that throws does not change the result', async () => {
    const { deps } = fakeDeps([null, apiError(500, 'boom')])
    const order: string[] = []
    let busy = false
    const ops = { setBusy: vi.fn((on: boolean) => { order.push(on ? 'busy:on' : 'busy:off'); busy = on }), busy: () => busy, setError: vi.fn() }
    const refresh = vi.fn(() => { order.push('reload'); throw new Error('reload failed') })

    const result = await runAction(renameOrMove, {
      deps, target: { kind: 'move', targets: [{ type: 'file', id: 'f1' }, { type: 'file', id: 'f2' }], dest: 'dst' }, notify: 'inline', ops, refresh,
    })

    expect(result.ok).toBe(false)
    expect(JSON.stringify(result)).toContain('media.moveFailed')
    expect(order).toEqual(['busy:on', 'reload', 'busy:off'])
  })

  it('only toasts the failure when notify is toast', async () => {
    const { deps: inlineDeps, toast: inlineToast } = fakeDeps([apiError(500, 'boom')])
    await runAction(renameOrMove, {
      deps: inlineDeps, target: { kind: 'file-rename', id: 'f1', filename: 'x' }, notify: 'inline', ops: fakeOps(), refresh: vi.fn(() => undefined),
    })
    expect(inlineToast.error).not.toHaveBeenCalled()

    const { deps: toastDeps, toast: toastToast } = fakeDeps([apiError(500, 'boom')])
    await runAction(renameOrMove, {
      deps: toastDeps, target: { kind: 'file-rename', id: 'f1', filename: 'x' }, notify: 'toast', ops: fakeOps(), refresh: vi.fn(() => undefined),
    })
    expect(toastToast.error).toHaveBeenCalledWith(referencedFailure('media.renameFailed', 500))
  })
})

describe('deleteItems', () => {
  const file = (id: string, filename: string) => ({
    id, filename, size: 1, path: `/media/${id}/${filename}`, contentType: 'image/png', folder: '', provenance: { origin: 'human' as const }, textOrigin: { alt: null, description: null, title: null },
    available: true,
    createdAt: 1, updatedAt: 1, width: null, height: null, alt: null, title: null, description: null,
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 }, focus: null, framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
    variants: [],
  })

  it('does nothing when the dialog was not confirmed', async () => {
    const { deps, calls } = fakeDeps([])
    const refresh = vi.fn(() => undefined)

    const result = await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png')], folderPaths: [], recursive: false, confirmed: false, ops: fakeOps(), refresh,
    })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls).toEqual([])
    expect(refresh).not.toHaveBeenCalled()
  })

  it('deletes two files and toasts the requested count', async () => {
    const { deps, calls, toast } = fakeDeps([null, null])
    const refresh = vi.fn(() => undefined)

    const result = await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png'), file('f2', 'b.png')], folderPaths: [], recursive: false, confirmed: true, ops: fakeOps(), refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'DELETE', path: '/media/f1' }, body: undefined, query: undefined },
      { route: { method: 'DELETE', path: '/media/f2' }, body: undefined, query: undefined },
    ])
    expect(toast.success).toHaveBeenCalledWith('media.deleted_other:{"n":2}')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('reports progress over files and folders together and sends nothing more once the signal aborts', async () => {
    const controller = new AbortController()
    const { deps, calls, toast } = fakeDeps([null, null, null])
    const progress: [number, number][] = []
    const reports: DeleteItemsResult[] = []

    await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png'), file('f2', 'b.png')], folderPaths: ['docs'], recursive: false, confirmed: true, ops: fakeOps(), refresh: vi.fn(() => undefined),
      signal: controller.signal, report: (r) => { reports.push(r) },
      onProgress: (done, total) => { progress.push([done, total]); if (done === 1) controller.abort() },
    })

    expect(calls).toHaveLength(1)
    expect(progress).toEqual([[1, 3]])
    expect(toast.success).toHaveBeenCalledWith('media.deleted_one:{"n":1}')
    expect(reports.map((r) => [r.files.cancelled, r.files.succeeded, r.folders.cancelled, r.folders.succeeded])).toEqual([[true, 1, true, 0]])
  })

  it('counts the folders after the files in its progress', async () => {
    const { deps } = fakeDeps([null, null])
    const progress: [number, number][] = []

    await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png')], folderPaths: ['docs'], recursive: false, confirmed: true, ops: fakeOps(), refresh: vi.fn(() => undefined),
      onProgress: (done, total) => { progress.push([done, total]) },
    })

    expect(progress).toEqual([[1, 2], [2, 2]])
  })

  it('leaves a 409 because pages use the file to the report instead of the error line', async () => {
    const { deps } = fakeDeps([apiError(409, 'media/f1 is referenced by pages/p1 (hero), pages/p2 (body)', { referrers: [{ type: 'pages', id: 'p1', fields: ['hero'] }, { type: 'pages', id: 'p2', fields: ['body'] }] })])
    const ops = fakeOps()
    const reports: DeleteItemsResult[] = []

    const result = await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png')], folderPaths: [], recursive: false, confirmed: true, ops, refresh: vi.fn(() => undefined),
      report: (r) => { reports.push(r) },
    })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenLastCalledWith(null)
    const refused = reports[0]?.files.results[0]
    expect(refused).toMatchObject({ id: 'f1', ok: false, code: 'CONFLICT', message: 'media/f1 is referenced by pages/p1 (hero), pages/p2 (body)' })
  })

  it('still reports a 409 without readable pages as an error', async () => {
    const { deps } = fakeDeps([apiError(409, 'media/f1 cannot be deleted')])
    const ops = fakeOps()

    await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png')], folderPaths: [], recursive: false, confirmed: true, ops, refresh: vi.fn(() => undefined),
    })

    expect(ops.setError).toHaveBeenCalledWith(askFailure(expect.stringContaining('media.deleteBlocked')))
  })

  it('reloads once after files and folders, and not at all for an empty request', async () => {
    const mixed = fakeDeps([null, null])
    const mixedRefresh = vi.fn(() => undefined)
    await runAction(deleteItems, {
      deps: mixed.deps, files: [file('f1', 'a.png')], folderPaths: ['a/b'], recursive: false, confirmed: true, ops: fakeOps(), refresh: mixedRefresh,
    })
    expect(mixedRefresh).toHaveBeenCalledTimes(1)

    const none = fakeDeps([])
    const noneRefresh = vi.fn(() => undefined)
    await runAction(deleteItems, {
      deps: none.deps, files: [], folderPaths: [], recursive: false, confirmed: true, ops: fakeOps(), refresh: noneRefresh,
    })
    expect(noneRefresh).not.toHaveBeenCalled()
  })

  it('tries every file and folder after a failure, reports each and reloads once', async () => {
    const { deps, calls, toast } = fakeDeps([apiError(409, 'in use'), null, null])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)
    const report = vi.fn()

    const result = await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png'), file('f2', 'b.png')], folderPaths: ['x'], recursive: false, confirmed: true, ops, refresh, report,
    })

    expect(result.ok).toBe(false)
    expect(calls.map((c) => c.route.path)).toEqual(['/media/f1', '/media/f2', '/media/folders/x'])
    expect(ops.setError).toHaveBeenCalledWith(askFailure('media.deleteBlocked:{"name":"a.png","reason":"media.remove.deleteFailed"}'))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(toast.success).not.toHaveBeenCalled()
    expect(report).toHaveBeenCalledTimes(1)
    expect(report.mock.calls[0]?.[0]).toMatchObject({ files: { succeeded: 1, failed: 1 }, folders: { succeeded: 1, failed: 0 } })
  })

  it('names the file whose delete did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const ops = fakeOps()

    await runAction(deleteItems, {
      deps, files: [file('f1', 'a.png')], folderPaths: [], recursive: false, confirmed: true, ops, refresh: vi.fn(() => undefined),
    })

    expect(ops.setError).toHaveBeenCalledWith(apartNoAnswer('media.deleteBlocked:{"name":"a.png","reason":"media.remove.deleteFailed"}', '0a0b0c0d0e0f'))
  })

  it('names the HTTP status and the error id of a failed folder delete', async () => {
    const { deps } = fakeDeps([apiError(500, 'boom')])
    const ops = fakeOps()

    await runAction(deleteItems, {
      deps, files: [], folderPaths: ['a'], recursive: false, confirmed: true, ops, refresh: vi.fn(() => undefined),
    })

    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.folderDeleteFailed:{"name":"a"}', 500))
  })

  it('deletes folders after files and only sends recursive when asked', async () => {
    const { deps, calls } = fakeDeps([null])
    const refresh = vi.fn(() => undefined)
    const result = await runAction(deleteItems, {
      deps, files: [], folderPaths: ['a/b'], recursive: true, confirmed: true, ops: fakeOps(), refresh,
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([{ route: { method: 'DELETE', path: '/media/folders/a/b' }, body: undefined, query: { recursive: true } }])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it.each([['file', { files: [file('f1', 'a.png')], folderPaths: [] }], ['folder', { files: [], folderPaths: ['a'] }]])('keeps the error id of a failed %s delete apart, so it can be copied', async (_kind, targets) => {
    const { deps } = fakeDeps([Object.assign(new Error('boom'), { status: 500, name: 'ApiError', data: { error: 'boom', runId: 'run-9' } })])
    const ops = fakeOps()

    await runAction(deleteItems, { deps, ...targets, recursive: false, confirmed: true, ops, refresh: vi.fn(() => undefined) })

    expect(ops.setError).toHaveBeenCalledWith(expect.objectContaining({ technical: [{ text: 'error.idSegment:{"id":"run-9"}', errorId: 'run-9' }] }))
  })

  it('tries the remaining folders after a failed one', async () => {
    const { deps, calls } = fakeDeps([null, apiError(500, 'boom'), null])
    const refresh = vi.fn(() => undefined)

    const result = await runAction(deleteItems, {
      deps, files: [], folderPaths: ['a', 'b', 'c'], recursive: false, confirmed: true, ops: fakeOps(), refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(3)
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('upload', () => {
  interface TransportCall { route: ApiRoute, body: FormData }

  function uploadItem(overrides: Partial<UploadItem> = {}): UploadItem {
    return { id: 'u1', file: new File(['x'], 'a.png'), filename: 'a.png', folder: '', status: 'queued', progress: 0, ...overrides }
  }

  function fakeTransport(responses: Array<unknown | Error>) {
    const calls: TransportCall[] = []
    const transport: UploadTransport = <T>(route: ApiRoute, body: FormData) => {
      calls.push({ route, body })
      const next = responses.shift()
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(boundaryCast<T>(next, 'json'))
    }
    return { transport, calls }
  }

  function formDataString(body: FormData, key: string): string {
    const value = body.get(key)
    if (typeof value !== 'string') throw new Error(`expected "${key}" to be a string field`)
    return value
  }

  it('uploads with folder and provenance', async () => {
    const { deps } = fakeDeps()
    const { transport, calls } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem({ folder: 'a/b' })

    const result = await runAction(upload, { deps, item, provenance: { origin: 'ai', model: 'gpt' }, transport })

    expect(result.ok).toBe(true)
    expect(item.status).toBe('done')
    expect(item.progress).toBe(100)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.route).toEqual({ method: 'POST', path: '/media' })
    const body = calls[0]!.body
    expect(body.get('folder')).toBe('a/b')
    expect(JSON.parse(formDataString(body, 'provenance'))).toEqual({ origin: 'ai', model: 'gpt' })
  })

  it('keeps the response body on the upload entry', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([{ id: 'f1', filename: 'a.png' }])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.result).toEqual({ id: 'f1', filename: 'a.png' })
  })

  it('postpones the entry while the server is busy, shows the repeat and clears both once the file is stored', async () => {
    const { deps } = fakeDeps()
    const item = uploadItem()
    const seen: unknown[] = []
    const note = () => seen.push([item.status, item.progress, item.retry?.attempt])
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) => {
      options?.onProgress?.({ loaded: 1, total: 1, percent: 100 })
      note()
      options?.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
      note()
      options?.onBusy?.({ attempt: 1, attempts: 5, waiting: false })
      note()
      return Promise.resolve(boundaryCast<T>({ id: 'f1' }, 'json'))
    }

    await runAction(upload, { deps, item, transport })

    expect(seen).toEqual([['processing', 100, undefined], ['postponed', 0, 1], ['uploading', 0, 1]])
    expect([item.status, item.progress, item.retry]).toEqual(['done', 100, undefined])
  })

  it('ends as cancelled, not as failed, when the upload was cancelled before the server refused it', async () => {
    const { deps } = fakeDeps()
    const item = uploadItem()
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) =>
      Promise.reject<T>(options?.cancelled?.() ? new ApiError(0, 'Upload cancelled', 'ABORTED', false) : new ApiError(503, 'busy', 'TRANSIENT', true))

    await runAction(upload, { deps, item, transport, cancelled: () => true })

    expect(item.status).toBe('cancelled')
  })

  it('says that the server was busy and that the file is not stored once every repeat was refused, and can be sent again', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new ApiError(503, 'request body not accepted', 'TRANSIENT', true, undefined, undefined, { reason: 'body-budget', pot: 'files', retryAfterSeconds: 5 })])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.message).toMatchObject({ message: 'media.upload.busyFailed', fix: 'upload.busy.fix' })
    expect(isRetryable(item)).toBe(true)
  })

  it('leaves the response unset on a failed upload', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(500, 'boom')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.result).toBeUndefined()
  })

  it('omits the folder field when there is none', async () => {
    const { deps } = fakeDeps()
    const { transport, calls } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem({ folder: '' })

    await runAction(upload, { deps, item, transport })

    expect(calls[0]!.body.has('folder')).toBe(false)
  })

  it('sends a human origin for a plain upload', async () => {
    const { deps } = fakeDeps()
    const { transport, calls } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem()

    await runAction(upload, { deps, item, provenance: { origin: 'human' }, transport })

    expect(JSON.parse(formDataString(calls[0]!.body, 'provenance'))).toEqual({ origin: 'human' })
  })

  it('sends a human origin when the caller passes none', async () => {
    const { deps } = fakeDeps()
    const { transport, calls } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(JSON.parse(formDataString(calls[0]!.body, 'provenance'))).toEqual({ origin: 'human' })
  })

  it('tracks percent as it arrives and switches to processing once the transport reports 100%', async () => {
    const { deps } = fakeDeps()
    const item = uploadItem()
    let sawProcessingBeforeSettling = false
    let deliver: (value: { id: string }) => void = () => {}
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) => {
      const onProgress = options?.onProgress
      onProgress?.({ loaded: 5, total: 10, percent: 50 })
      return new Promise<T>((resolve) => {
        deliver = (value) => {
          onProgress?.({ loaded: 10, total: 10, percent: 100 })
          sawProcessingBeforeSettling = item.status === 'processing'
          resolve(boundaryCast<T>(value, 'json'))
        }
      })
    }

    expect(item.progress).toBe(0)
    const pending = runAction(upload, { deps, item, transport })
    await vi.waitFor(() => expect(item.progress).toBe(50))
    expect(item.status).toBe('uploading')

    deliver({ id: 'f1' })
    await pending

    expect(sawProcessingBeforeSettling).toBe(true)
    expect(item.status).toBe('done')
    expect(item.progress).toBe(100)
  })

  it('marks the total unknown when the transport cannot compute progress', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem()
    const originalTransport = transport
    const nonComputable: UploadTransport = <T>(route: ApiRoute, body: FormData, options?: UploadRequestOptions) => {
      options?.onProgress?.({ loaded: 5, total: 0, percent: 0 })
      return originalTransport<T>(route, body, options)
    }

    await runAction(upload, { deps, item, transport: nonComputable })

    expect(item.totalKnown).toBe(false)
  })

  it('marks the total known once the transport reports a real total', async () => {
    const { deps } = fakeDeps()
    const item = uploadItem()
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) => {
      options?.onProgress?.({ loaded: 5, total: 10, percent: 50 })
      return Promise.resolve(boundaryCast<T>({ id: 'f1' }, 'json'))
    }

    await runAction(upload, { deps, item, transport })

    expect(item.totalKnown).toBe(true)
  })

  const unreached = (cause: string, reference: string) =>
    `media.upload.unreached:${JSON.stringify({ cause, detail: `error.unreached:${JSON.stringify({ reference })}` })}`
  function sizedItem(size: number, type = '', name = 'a.bin') {
    const file = new File(['x'], name, { type })
    Object.defineProperty(file, 'size', { value: size })
    return uploadItem({ file })
  }

  it.each([
    ['names the size and the limit when kestrel refuses the file for its size', 413, 'media/default: file exceeds 5242880 bytes', sizedItem(6 * 1024 * 1024), 'media.upload.tooLargeShort:{"size":"6.0 MB","limit":"5.0 MB"}'],
    ['names only the size when the request body as a whole was refused', 413, 'body exceeds 6291456 bytes', sizedItem(7 * 1024 * 1024), 'media.uploadTooLarge:{"detail":"7.0 MB"}'],
    ['names the refused ending, without the type, the module or the server sentence', 415, 'media/default: type "application/x-msdownload" is not allowed', sizedItem(1, 'application/x-msdownload', 'Setup.EXE'), 'media.upload.endingRefused:{"ending":".exe"}'],
    ['says the content is refused when it does not match the ending', 415, 'media/default: type "application/x-msdownload" (declared as "image/png") is not allowed', sizedItem(1, 'image/png', 'a.png'), 'media.upload.contentRefused:{"ending":".png"}'],
    ['says only that the type is not allowed for a name without an ending', 415, 'media/default: type "application/octet-stream" is not allowed', sizedItem(1, '', 'readme'), 'media.upload.unsupported'],
    ['drops the module prefix from any other kestrel message', 422, 'media/default: storage is read-only', sizedItem(1), { message: 'reason.unknownCause', fix: 'reason.details.editor', technical: [], unworded: 'all' }],
  ])('%s', async (_title, status, message, item, expected) => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(status, message)])

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe(status === 422 ? 'failed' : 'skipped')
    expect(item.message).toEqual(expected)
  })

  it.each([
    ['asks to convert a format whose metadata cannot be removed', { reason: 'metadata-format', format: 'image/heic' }, 'photo.heic', 'media.upload.metadataFormat:{"type":"HEIC"}'],
    ['names a JPEG XL image by the format the bytes sniff as, not by its extension', { reason: 'metadata-format', format: 'image/jxl' }, 'a.jpg', 'media.upload.metadataFormat:{"type":"JPEG XL"}'],
    ['asks to save a damaged image again', { reason: 'metadata-unreadable' }, 'a.png', 'media.upload.metadataDamaged'],
    ['falls back to the ending when the refusal names no known format', { reason: 'metadata-format', format: 'image/unknown' }, 'a.png', 'media.upload.endingRefused:{"ending":".png"}'],
    ['falls back to the ending when the refusal carries no reason, whatever its sentence says', undefined, 'a.png', 'media.upload.endingRefused:{"ending":".png"}'],
  ])('%s', async (_title, details, name, expected) => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(415, 'media/default: a.png is HEIC and its metadata cannot be removed', details)])
    const item = uploadItem({ file: new File(['x'], name, { type: 'image/png' }) })

    await runAction(upload, { deps, item, transport })

    expect(item.message).toEqual(expected)
  })

  it('words the tile of an image whose metadata cannot be removed as an instruction to convert it', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(415, 'media/default: scan.tiff is TIFF and its metadata cannot be removed, so it was not stored', { reason: 'metadata-format', format: 'image/tiff' })])
    const item = uploadItem({ file: new File(['x'], 'scan.tiff', { type: 'image/tiff' }) })

    await runAction(upload, { deps, item, transport })

    expect(item.shortMessage).toBe('media.upload.metadataFormatTile')
    expect(item.status).toBe('skipped')
  })

  it('words a name conflict as a localized skip without the server sentence, the status or an error id', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(409, 'media/default: "a.png" already exists in "photos"', { field: 'location' })])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('skipped')
    expect(item.code).toBe('NAME_TAKEN')
    expect(item.message).toBe('media.upload.exists')
    expect(item.shortMessage).toBe('media.upload.existsShort')
    expect(item.requestId).toBeUndefined()
    expect(item.runId).toBeUndefined()
  })

  it('keeps every other conflict on the error path with its sentence and error id', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(409, 'media/default: the folder is being renamed', { reason: 'busy' })])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.code).toBe('CONFLICT')
    expect(item.message).not.toBe('media.upload.exists')
    expect(item.shortMessage).toBeUndefined()
  })

  it('names the dimensions, the limit and a smaller size when kestrel refuses an image for its pixels', async () => {
    const { deps } = fakeDeps()
    deps.lang = () => 'de'
    const details = { reason: 'too-many-pixels', width: 15360, height: 8640, maxPixels: 52_000_000 }
    const { transport } = fakeTransport([apiError(400, 'media/default: a.png has 15360 x 8640 pixels, more than maxPixels (52000000)', details)])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('skipped')
    expect(item.code).toBe('TOO_MANY_PIXELS')
    expect(item.message).toBe('media.upload.tooManyPixels:{"width":"15.360","height":"8.640","pixels":"133","limit":"52","edge":"9.600"}')
    expect(item.shortMessage).toBe('media.upload.tooManyPixelsShort:{"pixels":"133","limit":"52"}')
  })

  it('keeps the plain failure text for a validation error without the pixel reason', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(400, 'media/default: folder is invalid', { reason: 'other' })])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.code).not.toBe('TOO_MANY_PIXELS')
    expect(item.message).toEqual({ message: 'reason.unknownCause', fix: 'reason.details.editor', technical: [], unworded: 'all' })
  })

  it('keeps the error id of a refusal without words, so that it can be copied', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new ApiError(422, 'media/default: the house style says no', 'VALIDATION', false, undefined, 'media.upload', { reason: 'mystery' }, { requestId: 'a1b2c3d4e5f6' })])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.requestId).toBe('a1b2c3d4e5f6')
  })

  it('keeps a size refusal a proxy wrote in front of the server a failure', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new UploadTransportError(413, 'Request Entity Too Large', 'PAYLOAD_TOO_LARGE', false, undefined, undefined, undefined, { requestId: '0a0b0c0d0e0f' })])
    const item = sizedItem(1)

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
  })

  it('names an expired session on a 401 and records its code', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(401, 'nope')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.code).toBe('UNAUTHENTICATED')
    expect(item.message).toBe('media.upload.sessionExpired')
  })

  it('wraps any other kestrel error in a translated message', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(422, 'disk full')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.code).toBe('INTERNAL')
    expect(item.message).toEqual({ message: 'reason.unknownCause', fix: 'reason.details.editor', technical: [], unworded: 'all' })
  })

  it('leaves the English text of a 5xx answer out of the message', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(500, 'media/default: storage is read-only')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.message).toBe('media.upload.serverFailed')
  })

  it('falls back to a generic message when kestrel sends none', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([apiError(500, '')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.message).toBe('media.upload.serverFailed')
  })

  it('names a lost connection without a status', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new UploadTransportError(0, 'Network error', 'NETWORK')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.code).toBe('NETWORK')
    expect(item.message).toBe(unreached('media.upload.network', 'error.noAnswer'))
  })

  it('says that an upload answered with 408 did not arrive in time, without claiming that the server never saw it', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new UploadTransportError(408, '', 'TIMEOUT', false, undefined, undefined, undefined, { requestId: 'f0e1d2c3b4a5' })])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.message).toEqual(apart(`media.upload.unreached:${JSON.stringify({ cause: 'media.upload.notReceived', detail: `error.notReceived:${JSON.stringify({ reference: 'error.noAnswer' })}` })}`, 'f0e1d2c3b4a5'))
  })

  it.each([
    [413, 'PAYLOAD_TOO_LARGE', 'media.upload.rejectedTooLarge'],
    [502, 'UNAVAILABLE', 'media.upload.unavailable'],
    [500, 'HTTP', 'media.uploadFailedReason'],
  ])('says that a %i answer which did not come from kestrel was refused in front of the server, without claiming that nothing answered', async (status, code, key) => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new UploadTransportError(status, 'Gateway', code)])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('failed')
    expect(item.message).toBe(unreached(key, ''))
  })

  it('gives every request a timeout that grows with the file size', async () => {
    const { deps } = fakeDeps()
    const seen: Array<number | undefined> = []
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) => {
      seen.push(options?.timeoutMs)
      return Promise.resolve(boundaryCast<T>({ id: 'f1' }, 'json'))
    }
    const big = new File(['x'], 'big.png')
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 })

    await runAction(upload, { deps, item: uploadItem(), transport })
    await runAction(upload, { deps, item: uploadItem({ file: big }), transport })

    expect(seen).toEqual([uploadTimeoutMs(1), uploadTimeoutMs(20 * 1024 * 1024)])
    expect(uploadTimeoutMs(0)).toBe(120_000)
    expect(uploadTimeoutMs(20 * 1024 * 1024)).toBe(120_000 + 640_000)
  })

  it.each([
    ['the browser gave up waiting', new UploadTransportError(0, 'Upload timed out', 'TIMEOUT', false, undefined, undefined, undefined, { requestId: '0a0b0c0d0e0f' }), '0a0b0c0d0e0f'],
    ['a proxy gave up waiting', new UploadTransportError(504, 'Gateway Timeout', 'TIMEOUT', false, undefined, undefined, undefined, { requestId: '0a0b0c0d0e0f' }), '0a0b0c0d0e0f'],
    ['no id is known', new UploadTransportError(0, 'Upload timed out', 'TIMEOUT'), undefined],
  ])('says that the server may still have stored the file when %s, with the error id apart', async (_title, error, id) => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([error])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    const late = `error.lateAnswer:${JSON.stringify({ reference: 'error.noAnswer' })}`
    expect(item.message).toEqual(id ? apart(late, id) : late)
  })

  it('keeps no error id on the entry of a kestrel refusal', async () => {
    const { deps } = fakeDeps()
    const refusal = new ApiError(415, 'type not allowed', 'UNSUPPORTED', false, 'run-5', undefined, undefined, { requestId: 'a1b2c3d4e5f6' })
    const { transport } = fakeTransport([refusal])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.requestId).toBeUndefined()
    expect(item.message).toBe('media.upload.endingRefused:{"ending":".png"}')
  })

  it('gives the error id of an upload a proxy refused in front of the server as a segment of its own', async () => {
    const { deps } = fakeDeps()
    const refusal = new UploadTransportError(413, 'Request Entity Too Large', 'PAYLOAD_TOO_LARGE', false, undefined, undefined, undefined, { requestId: 'f0e1d2c3b4a5' })
    const { transport } = fakeTransport([refusal])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.requestId).toBe('f0e1d2c3b4a5')
    expect(item.message).toEqual(apart(unreached('media.upload.rejectedTooLarge', ''), 'f0e1d2c3b4a5'))
  })

  it('keeps the run id of a server error without a request id, as the error id of the entry and of its message', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new ApiError(500, 'disk full', 'INTERNAL', false, 'run-7')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(errorIdOf(item)).toBe('run-7')
    expect(technicalOf(item.message ?? '')).toEqual([{ text: `error.idSegment:${JSON.stringify({ id: 'run-7' })}`, errorId: 'run-7' }])
  })

  it('forgets the error id of an earlier attempt when the upload starts again', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem({ status: 'failed', requestId: 'old-attempt' })

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('done')
    expect(item.requestId).toBeUndefined()
  })

  it('marks an aborted upload cancelled, not failed', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([new UploadTransportError(0, 'Upload aborted', 'ABORTED')])
    const item = uploadItem()

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('cancelled')
    expect(item.message).toBe('media.upload.cancelled')
  })

  it('hands the abort signal to the transport', async () => {
    const { deps } = fakeDeps()
    const controller = new AbortController()
    let received: AbortSignal | undefined
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) => {
      received = options?.signal
      return Promise.resolve(boundaryCast<T>({ id: 'f1' }, 'json'))
    }

    await runAction(upload, { deps, item: uploadItem(), transport, signal: controller.signal })

    expect(received).toBe(controller.signal)
  })

  it('clears the message and code of an earlier attempt when the upload succeeds', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport([{ id: 'f1' }])
    const item = uploadItem({ status: 'queued', message: 'media.upload.network', code: 'NETWORK' })

    await runAction(upload, { deps, item, transport })

    expect(item.status).toBe('done')
    expect(item.message).toBeUndefined()
    expect(item.code).toBeUndefined()
  })
})

describe('setMediaMeta', () => {
  it('patches locale and fields, then refreshes', async () => {
    const { deps, calls } = fakeDeps([{ id: 'f1' }])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(setMediaMeta, { deps, id: 'f1', locale: 'en', fields: { alt: 'a photo' }, expectedUpdatedAt: 7, ops, refresh })

    expect(result).toEqual({ ok: true, result: { id: 'f1' } })
    expect(calls).toEqual([{ route: { method: 'PATCH', path: '/media/f1' }, body: { locale: 'en', alt: 'a photo' }, query: { expectedUpdatedAt: 7 } }])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('sends the origins of the changed texts, and none when there are none', async () => {
    const { deps, calls } = fakeDeps([{ id: 'f1' }, { id: 'f1' }])

    await runAction(setMediaMeta, { deps, id: 'f1', locale: 'en', fields: { alt: 'a photo' }, expectedUpdatedAt: 7, origins: { alt: { kind: 'ai', tool: 'Test tool', model: 'model-1' } }, ops: fakeOps(), refresh: vi.fn(() => undefined) })
    await runAction(setMediaMeta, { deps, id: 'f1', locale: 'en', fields: { alt: 'a photo' }, expectedUpdatedAt: 7, origins: {}, ops: fakeOps(), refresh: vi.fn(() => undefined) })

    expect(calls.map((call) => call.body)).toEqual([
      { locale: 'en', alt: 'a photo', textOrigin: { alt: { kind: 'ai', tool: 'Test tool', model: 'model-1' } } },
      { locale: 'en', alt: 'a photo' },
    ])
  })

  it('reports the error and skips the refresh on failure', async () => {
    const { deps } = fakeDeps([apiError(500, 'boom')])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(setMediaMeta, { deps, id: 'f1', locale: 'en', fields: { alt: 'a photo' }, expectedUpdatedAt: 7, ops, refresh })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.metaSaveFailed', 500))
    expect(refresh).not.toHaveBeenCalled()
  })

  it('says that a save without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const ops = fakeOps()

    await runAction(setMediaMeta, { deps, id: 'f1', locale: 'en', fields: { alt: 'a photo' }, expectedUpdatedAt: 7, ops, refresh: vi.fn(() => undefined) })

    expect(ops.setError).toHaveBeenCalledWith(apartNoAnswer('media.metaSaveFailed', '0a0b0c0d0e0f'))
  })
})

describe('setMediaProvenance', () => {
  it('patches provenance, then refreshes', async () => {
    const { deps, calls } = fakeDeps([{ id: 'f1' }])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(setMediaProvenance, { deps, id: 'f1', provenance: { origin: 'ai', model: 'gpt' }, ops, refresh })

    expect(result).toEqual({ ok: true, result: { id: 'f1' } })
    expect(calls).toEqual([{ route: { method: 'PATCH', path: '/media/f1' }, body: { provenance: { origin: 'ai', model: 'gpt' } }, query: undefined }])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('reports the error and skips the refresh on failure', async () => {
    const { deps } = fakeDeps([apiError(500, 'boom')])
    const ops = fakeOps()
    const refresh = vi.fn(() => undefined)

    const result = await runAction(setMediaProvenance, { deps, id: 'f1', provenance: { origin: 'ai' }, ops, refresh })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith(referencedFailure('media.provenanceSaveFailed', 500))
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('a file write sent for the version the editor read', () => {
  interface Port { deps: ReturnType<typeof fakeDeps>['deps'], ops: ReturnType<typeof fakeOps>, refresh: () => void }
  const reported = (ops: ReturnType<typeof fakeOps>) => ops.setError.mock.calls.filter(([message]) => message !== null)
  const stale = () => apiError(409, 'changed', { reason: 'stale', updatedAt: 9 })
  const writes = [
    ['texts', (input: Port) => runAction(setMediaMeta, { ...input, id: 'f1', locale: 'en', fields: { alt: 'a photo' }, expectedUpdatedAt: 7 })],
    ['origin', (input: Port) => runAction(setMediaProvenance, { ...input, id: 'f1', provenance: { origin: 'ai' }, expectedUpdatedAt: 7 })],
    ['name', (input: Port) => runAction(renameOrMove, { ...input, target: { kind: 'file-rename', id: 'f1', filename: 'b.jpg', expectedUpdatedAt: 7 }, notify: 'inline' })],
  ] as const

  it.each(writes)('carries it with the %s and leaves the refusal to its caller', async (_what, write) => {
    for (const [answer, lost] of [[stale(), 'stale'], [apiError(404, 'no such file'), 'gone']] as const) {
      const { deps, calls } = fakeDeps([answer])
      const ops = fakeOps()
      const refresh = vi.fn(() => undefined)
      const result = await write({ deps, ops, refresh })
      expect(calls[0]?.query).toEqual({ expectedUpdatedAt: 7 })
      expect(lostVersion(result)).toBe(lost)
      expect(reported(ops)).toEqual([])
      expect(refresh).not.toHaveBeenCalled()
      expect(ops.busy()).toBe(false)
    }
  })

  it.each(writes)('reports any other refusal of the %s as before', async (_what, write) => {
    const { deps } = fakeDeps([apiError(403, 'no')])
    const ops = fakeOps()
    const result = await write({ deps, ops, refresh: vi.fn(() => undefined) })
    expect(lostVersion(result)).toBeNull()
    expect(reported(ops)).toHaveLength(1)
  })

  it('answers the renamed file', async () => {
    const { deps } = fakeDeps([{ id: 'f1', updatedAt: 8 }])
    const result = await runAction(renameOrMove, { deps, ops: fakeOps(), refresh: vi.fn(() => undefined), target: { kind: 'file-rename', id: 'f1', filename: 'b.jpg', expectedUpdatedAt: 7 }, notify: 'inline' })
    expect(result).toMatchObject({ ok: true, result: { item: { id: 'f1', updatedAt: 8 } } })
  })
})

describe('setMediaFraming', () => {
  const framing = { focus: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, crops: { '1:1': { x: 0, y: 0, w: 0.5, h: 0.75 } } }

  it('puts focus and crops and answers the item', async () => {
    const { deps, calls } = fakeDeps([{ id: 'f1' }])
    const ops = fakeOps()

    const result = await runAction(setMediaFraming, { deps, id: 'f1', framing, expectedUpdatedAt: 7, ops })

    expect(result).toEqual({ ok: true, result: { id: 'f1' } })
    expect(calls).toEqual([{ route: { method: 'PUT', path: '/media/f1/framing' }, body: framing, query: { expectedUpdatedAt: 7 } }])
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('raises no success toast because the caller words the outcome', async () => {
    const { deps, toast } = fakeDeps([{ id: 'f1' }])

    const result = await runAction(setMediaFraming, { deps, id: 'f1', framing, expectedUpdatedAt: 0, ops: fakeOps() })

    expect(result.ok).toBe(true)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('reports the error through the ops port and fails', async () => {
    const { deps, toast } = fakeDeps([apiError(400, 'crops["1:1"] does not have the ratio 1:1')])
    const ops = fakeOps()

    const result = await runAction(setMediaFraming, { deps, id: 'f1', framing, expectedUpdatedAt: 0, ops })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith(askFailure('mediaCrop.saveFailed'))
    expect(toast.success).not.toHaveBeenCalled()
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })
})

describe('a folder refused as a conflict', () => {
  it.each([['into-itself', 'reason.media.into-itself'], ['not-empty', 'reason.media.not-empty'], ['exists', 'media.folderConflict']])('is worded by its reason %s', async (reason, key) => {
    const setError = vi.fn()
    const { deps } = fakeDeps([new ApiError(409, 'media/default: refused', 'CONFLICT', false, undefined, undefined, { reason })])

    await runAction(createFolder, { deps, path: 'a/b', ops: { setBusy: vi.fn(), busy: () => false, setError }, refresh: vi.fn() })

    expect(JSON.stringify(setError.mock.calls.at(-1))).toContain(key)
  })
})

describe('a refused folder rename', () => {
  it('hands over the cause and the fix once each', async () => {
    const { deps } = fakeDeps([new ApiError(409, 'x', 'CONFLICT', false, undefined, 'media.renameFolder', { reason: 'stale' })])
    const ops = fakeOps()

    await runAction(renameOrMove, { deps, target: { kind: 'folder-rename', path: 'a', name: 'b' }, notify: 'inline', ops, refresh: vi.fn(() => undefined) })

    expect(ops.setError.mock.calls.at(-1)?.[0]).toEqual({ message: 'reason.media.stale:{"reason":"stale"}', fix: 'reason.media.stale.fix', technical: [] })
  })
})

describe('an upload refused without a reason', () => {
  it.each([[403, 'error.status.403'], [429, 'error.status.429']])('reads as the sentence of status %s', async (status, sentence) => {
    const { deps } = fakeDeps()
    const transport: UploadTransport = () => Promise.reject(apiError(status, 'x'))
    const item: UploadItem = { id: 'u1', file: new File(['x'], 'a.bin'), filename: 'a.bin', folder: '', status: 'queued', progress: 0 }

    await runAction(upload, { deps, item, transport })

    expect(plainText(item.message!)).toContain(sentence)
    expect(plainText(item.message!)).not.toContain('reason.unknownCause')
  })
})
