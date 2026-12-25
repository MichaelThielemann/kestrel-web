import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { runAction } from '#kestrel-core/app/utils/actions'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { replaceMedia } from './mediaReplace'
import type { UploadRequestOptions, UploadTransport } from '../composables/useUploadTransport'
import { UploadTransportError } from '../utils/upload-transport-error'
import type { ApiRoute } from '../utils/capabilities'
import { fakeDeps } from './__fixtures__/fake-deps'

function fakeOps() {
  let busy = false
  return { setBusy: vi.fn((on: boolean) => { busy = on }), busy: () => busy, setError: vi.fn() }
}

function fakeTransport(answer: unknown | Error) {
  const calls: Array<{ route: ApiRoute, body: FormData, options?: UploadRequestOptions }> = []
  const transport: UploadTransport = <T>(route: ApiRoute, body: FormData, options?: UploadRequestOptions) => {
    calls.push({ route, body, options })
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(boundaryCast<T>(answer, 'json'))
  }
  return { transport, calls }
}

const refusal = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  new ApiError(status, message, code, false, undefined, undefined, details)

const input = (extra: { transport: UploadTransport, ops: ReturnType<typeof fakeOps> }) => ({
  id: 'm1',
  file: new File(['new'], 'new.png', { type: 'image/png' }),
  typeLabel: 'PNG',
  ...extra,
})

describe('replaceMedia', () => {
  it('sends the file with PUT to the replace route and answers the stored item', async () => {
    const { deps } = fakeDeps()
    const { transport, calls } = fakeTransport({ id: 'm1', filename: 'a.png' })
    const ops = fakeOps()

    const result = await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(result).toEqual({ ok: true, result: { id: 'm1', filename: 'a.png' } })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.route).toEqual({ method: 'PUT', path: '/media/m1/file' })
    expect(calls[0]?.body.get('file')).toBeInstanceOf(File)
    expect(calls[0]?.options?.timeoutMs).toBeGreaterThan(0)
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
    expect(ops.setError).toHaveBeenCalledTimes(1)
    expect(ops.setError).toHaveBeenCalledWith(null)
  })

  it('reports progress while the body is sent', async () => {
    const { deps } = fakeDeps()
    const onProgress = vi.fn()
    const transport: UploadTransport = <T>(_route: ApiRoute, _body: FormData, options?: UploadRequestOptions) => {
      options?.onProgress?.({ loaded: 1, total: 2, percent: 50 })
      return Promise.resolve(boundaryCast<T>({ id: 'm1' }, 'json'))
    }

    await runAction(replaceMedia, { deps, ...input({ transport, ops: fakeOps() }), onProgress })

    expect(onProgress).toHaveBeenCalledWith(50)
  })

  it('hands on that the server is busy, and says so once every repeat was refused', async () => {
    const { deps } = fakeDeps()
    const { transport, calls } = fakeTransport(refusal(503, 'TRANSIENT', 'request body not accepted', { reason: 'body-budget', pot: 'files', retryAfterSeconds: 5 }))
    const ops = fakeOps()
    const onBusy = vi.fn()

    await runAction(replaceMedia, { deps, ...input({ transport, ops }), onBusy })

    expect(calls[0]?.options?.onBusy).toBe(onBusy)
    expect(ops.setError.mock.calls.at(-1)?.[0]).toMatchObject({ message: 'media.upload.busyFailed', fix: 'upload.busy.fix' })
  })

  it('names the stored type when the new file is of another type', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(refusal(415, 'UNSUPPORTED', 'type', { reason: 'type-mismatch', expected: 'image/png' }))
    const ops = fakeOps()

    const result = await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(result.ok).toBe(false)
    expect(String(ops.setError.mock.calls.at(-1)?.[0])).toContain('mediaReplace.typeMismatch:{"type":"PNG"}')
    expect(String(ops.setError.mock.calls.at(-1)?.[0])).toContain('mediaReplace.notOfType:{"name":"new.png","type":"PNG"}')
    expect(ops.setError.mock.calls.at(-1)?.[1]).toBe('warning')
  })

  it('words a vanished file as its own message', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(refusal(404, 'NOT_FOUND', 'gone'))
    const ops = fakeOps()

    const result = await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(result.ok).toBe(false)
    expect(JSON.stringify(ops.setError.mock.calls.at(-1))).toContain('mediaReplace.gone')
    expect(ops.setError.mock.calls.at(-1)?.[1]).toBe('warning')
  })

  it('shows a file the server finds too large like an upload does', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(refusal(413, 'PAYLOAD_TOO_LARGE', 'file exceeds 1024 bytes'))
    const ops = fakeOps()

    await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(String(ops.setError.mock.calls.at(-1)?.[0])).toContain('media.upload.tooLargeShort')
    expect(ops.setError.mock.calls.at(-1)?.[1]).toBe('warning')
  })

  it('shows an image above the pixel limit as a refusal as well', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(refusal(400, 'VALIDATION', 'pixels', { reason: 'too-many-pixels', width: 9000, height: 9000, maxPixels: 1000 }))
    const ops = fakeOps()

    await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(ops.setError.mock.calls.at(-1)?.[1]).toBe('warning')
  })

  it('shows a failure that another attempt may clear as an error', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(refusal(503, 'TRANSIENT', 'busy'))
    const ops = fakeOps()

    await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(ops.setError.mock.calls.at(-1)?.[1]).toBeUndefined()
  })

  it('leaves an ended session to the caller, with its code', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(refusal(401, 'UNAUTHENTICATED', 'login'))
    const ops = fakeOps()

    const result = await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(result).toMatchObject({ ok: false, meta: { code: 'UNAUTHENTICATED' } })
    expect(ops.setError).toHaveBeenCalledTimes(1)
  })

  it('stays silent when the upload is cancelled', async () => {
    const { deps } = fakeDeps()
    const { transport } = fakeTransport(new UploadTransportError(0, 'Upload aborted', 'ABORTED', false, undefined, undefined, undefined, { requestId: 'r' }))
    const ops = fakeOps()

    const result = await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledTimes(1)
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })
})

describe('replaceMedia of an item that changes under it', () => {
  it.each(['stale', 'replace-in-progress'])('says the cause and the fix of a %s conflict, not the text of the server', async (reason) => {
    const { deps } = fakeDeps()
    const ops = fakeOps()
    const { transport } = fakeTransport(refusal(409, 'CONFLICT', 'media/default: m1 changed', { reason }))

    await runAction(replaceMedia, { deps, ...input({ transport, ops }) })

    const said = JSON.stringify(ops.setError.mock.calls.at(-1))
    expect(said).toContain(`reason.media.${reason}`)
    expect(said).toContain(`reason.media.${reason}.fix`)
    expect(said).not.toContain('media/default')
  })
})
