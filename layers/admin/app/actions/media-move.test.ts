import { describe, expect, it, vi } from 'vitest'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { OpItem } from '../utils/ops'
import { fakeDeps, unansweredFetchError } from './__fixtures__/fake-deps'
import { moveItems } from './media-move'

const file = (id: string): OpItem => ({ type: 'file', id })
const folder = (path: string): OpItem => ({ type: 'folder', path })
const refusal = (status: number, code: string, details?: ApiErrorDetails) =>
  new ApiError(status, 'refused', code, false, undefined, 'media.update', details)

async function move(
  responses: unknown[],
  items: readonly OpItem[],
  dest = 'dst',
  reload: () => Promise<void> = () => Promise.resolve(),
) {
  const { deps, calls, toast } = fakeDeps(responses)
  const order: string[] = []
  const refresh = vi.fn(() => {
    order.push('reload')
    return reload()
  })
  let busy = false
  const ops = {
    setBusy: (on: boolean) => {
      busy = on
      order.push(on ? 'busy:on' : 'busy:off')
    },
    busy: () => busy,
    setError: vi.fn(),
  }
  const result = await runAction(moveItems, { deps, items, dest, ops, refresh })
  if (!result.ok || result.result === undefined) throw new Error('the run did not report')
  return { report: result.result, calls, toast, order, refresh, ops }
}

describe('moving files and folders from the browser', () => {
  it('sends one request each and reloads once, before the library is free again', async () => {
    const { report, calls, order } = await move(
      [{}, {}, { path: 'dst/b', moved: 3 }],
      [file('f1'), file('f2'), folder('a/b')],
    )

    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/media/f1' }, body: { folder: 'dst' }, query: undefined },
      { route: { method: 'PATCH', path: '/media/f2' }, body: { folder: 'dst' }, query: undefined },
      { route: { method: 'PATCH', path: '/media/folders/a/b' }, body: { path: 'dst/b' }, query: undefined },
    ])
    expect(report).toMatchObject({ succeeded: 3, failed: 0 })
    expect(order).toEqual(['busy:on', 'reload', 'busy:off'])
  })

  it.each([
    ['a taken name', refusal(409, 'CONFLICT', { reason: 'name-taken', field: 'location' })],
    ['a file that is gone', refusal(404, 'NOT_FOUND')],
    ['an error of the server', refusal(500, 'INTERNAL')],
  ])('goes on after %s and reports it, without a word of its own', async (_what, error) => {
    const { report, calls, toast, ops, refresh } = await move([{}, error, {}], [file('f1'), file('f2'), file('f3')])

    expect(calls).toHaveLength(3)
    expect(report).toMatchObject({ succeeded: 2, failed: 1 })
    expect(report.results.filter((item) => !item.ok).map(({ id }) => id)).toEqual(['file:f2'])
    expect(report.left).toBeUndefined()
    expect(refresh).toHaveBeenCalledOnce()
    expect([...toast.error.mock.calls, ...ops.setError.mock.calls].flat().filter(Boolean)).toEqual([])
  })

  it.each([
    ['the session is gone', refusal(401, 'UNAUTHENTICATED')],
    ['the right is gone', refusal(403, 'FORBIDDEN')],
    ['another account signed in', new ApiError(400, 'account.write.changed', 'ACCOUNT_CHANGED')],
    ['the account could not be checked', new ApiError(400, 'account.write.unchecked', 'ACCOUNT_UNCHECKED')],
    ['the browser was signed out', new ApiError(400, 'account.write.signedOut', 'SIGNED_OUT')],
    ['no answer comes', unansweredFetchError('0a0b0c0d0e0f')],
  ])('ends when %s and names what it left', async (_what, error) => {
    const { report, calls, refresh } = await move([{}, error], [file('f1'), file('f2'), file('f3'), folder('a')])

    expect(calls).toHaveLength(2)
    expect(report).toMatchObject({ succeeded: 1, failed: 1, left: ['file:f3', 'folder:a'] })
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('reports what it moved and frees the library where the reload fails', async () => {
    const { report, order } = await move([{}, {}], [file('f1'), file('f2')], 'dst', () =>
      Promise.reject(new Error('the list did not load')),
    )

    expect(report).toMatchObject({ succeeded: 2, failed: 0 })
    expect(order).toEqual(['busy:on', 'reload', 'busy:off'])
  })

  it('does not reload where the first request already ended it', async () => {
    const { report, refresh } = await move([unansweredFetchError('0a0b0c0d0e0f')], [file('f1'), file('f2')])

    expect(report).toMatchObject({ succeeded: 0, left: ['file:f2'] })
    expect(refresh).not.toHaveBeenCalled()
  })

  it.each([
    ['itself', 'a', 'a'],
    ['a folder below it', 'a', 'a/b'],
    ['the folder it lies in', 'a/b', 'a'],
  ])('leaves out a folder dropped on %s', async (_what, path, dest) => {
    const { report, calls } = await move([], [folder(path)], dest)

    expect(calls).toEqual([])
    expect(report).toMatchObject({ succeeded: 0, failed: 0 })
  })
})
