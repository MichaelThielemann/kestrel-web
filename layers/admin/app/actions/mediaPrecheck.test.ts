import type { Capability } from '#kestrel-admin/types/kestrel'
import { describe, expect, it } from 'vitest'
import { runAction } from '#kestrel-core/app/utils/actions'
import { needsWarning, previewDeleteItems, type PreviewMediaDeleteInput } from './mediaPrecheck'
import { inBlocks } from '../utils/in-blocks'
import { fixOf, messageOf, plainText } from '../utils/display-text'
import { fakeDeps, unansweredFetchError, ledFailure } from './__fixtures__/fake-deps'
import { boundaryCast } from '#kestrel/cast'
import type { ActionDeps } from './types'

const MANY: Capability = { method: 'GET', path: '/admin/references/to/media' }
const ONE: Capability = { method: 'GET', path: '/admin/references/to/media/:id' }

const apiError = (status: number, code: string) =>
  Object.assign(new Error(code), {
    status,
    name: 'ApiError',
    data: { error: code, code, retryable: false },
  })

const hero = { type: 'pages', fields: ['hero'], id: 'p1' }

async function precheck(responses: unknown[], input: Partial<Omit<PreviewMediaDeleteInput, 'deps'>>) {
  const { deps, calls } = fakeDeps(responses)
  const result = await runAction(previewDeleteItems, { deps, fileIds: [], tracked: true, ...input })
  if (!result.ok || !result.result) throw new Error('precheck failed')
  return { report: result.result, calls }
}

describe('previewDeleteItems', () => {
  it('checks nothing when the site tracks no references', async () => {
    const { report, calls } = await precheck([], { fileIds: ['f1'], many: MANY, tracked: false })
    expect(calls).toEqual([])
    expect(needsWarning(report)).toBe(false)
  })

  it('still lists the files below a folder when asked to, without references to check', async () => {
    const { report, calls } = await precheck(
      [
        { items: [{ id: 'd1', folder: 'docs' }], total: 1 },
        [
          { folder: 'docs', count: 1 },
          { folder: 'docs/old', count: 0 },
        ],
      ],
      { folderPaths: ['docs'], many: MANY, tracked: false, listFolders: true },
    )
    expect(calls.map((c) => [c.route.path, c.query])).toEqual([
      ['/media', { folder: 'docs', recursive: true, limit: 100, offset: 0 }],
      ['/media/folders', undefined],
    ])
    expect(report.folderFiles.map((f) => f.id)).toEqual(['d1'])
    expect(report).toMatchObject({ read: true, folders: ['docs', 'docs/old'], failure: null })
    expect(needsWarning(report)).toBe(false)
  })

  it.each([
    [1, false, 'media.remove.unread:{"n":1}'],
    [2, false, 'media.remove.unreadPlural:{"n":2}'],
    [1, true, 'media.remove.unread:{"n":1}'],
  ])(
    'says that the contents of %i folders were not read, whether their files or the folders in them failed (tracked: %s)',
    async (n, tracked, lead) => {
      const folderPaths = ['docs', 'press'].slice(0, n)
      const page = { items: [], total: 0 }
      for (const answers of [
        [apiError(500, 'INTERNAL')],
        [...folderPaths.map(() => page), apiError(500, 'INTERNAL')],
      ]) {
        const { report } = await precheck(answers, { folderPaths, tracked, many: MANY, listFolders: true })
        expect(report).toMatchObject({ read: false, folders: null, checked: false })
        expect(messageOf(report.failure ?? '')).toBe(ledFailure(lead, 'reason.serverError'))
        expect(fixOf(report.failure ?? '')).toBeTruthy()
      }
    },
  )

  it('keeps that the contents were read when only the lookup of the use fails', async () => {
    const { report } = await precheck([{ items: [{ id: 'd1' }], total: 1 }, [], apiError(500, 'INTERNAL')], {
      folderPaths: ['docs'],
      many: MANY,
      listFolders: true,
    })
    expect(report).toMatchObject({ read: true, folders: [], checked: false })
    expect(messageOf(report.failure ?? '')).toContain('media.remove.unverified')
  })

  it('asks for the referrers of 200 ids per request and keeps them per file', async () => {
    const fileIds = Array.from({ length: 201 }, (_, i) => `f${i}`)
    const { report, calls } = await precheck([{ referrers: { f3: [hero], f4: [] } }, { referrers: {} }], {
      fileIds,
      many: MANY,
    })
    expect(calls.map((c) => c.route.path)).toEqual(['/admin/references/to/media', '/admin/references/to/media'])
    expect(calls[1]?.query).toEqual({ ids: 'f200' })
    expect([...report.references]).toEqual([['f3', [hero]]])
    expect(report.checked).toBe(true)
    expect(needsWarning(report)).toBe(true)
  })

  it('keeps the files whose delete the server says it refuses, and no other', async () => {
    const refusal = { reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1' }
    const { report } = await precheck(
      [{ referrers: { a: [hero], b: [hero], c: [] }, refusals: { a: [refusal], b: [], c: [] } }],
      { fileIds: ['a', 'b', 'c'], many: MANY },
    )
    expect([...report.references.keys()]).toEqual(['a', 'b'])
    expect([...report.refused]).toEqual(['a'])
  })

  it('keeps no file where the answer does not say, and marks it as left open', async () => {
    const { report } = await precheck([{ referrers: { a: [hero] } }], { fileIds: ['a'], many: MANY })
    expect([...report.refused]).toEqual([])
    expect([...report.undecided]).toEqual(['a'])
  })

  async function inLibrary(change: (files: { id: string }[], asked: number) => { id: string }[]) {
    let files = Array.from({ length: 150 }, (_, n) => ({ id: `d${n}` }))
    let asked = 0
    const api = boundaryCast<ActionDeps['api']>(
      (_route: unknown, options: { query?: { limit: number; offset: number; ids?: string } }) => {
        if (options.query?.ids !== undefined) return Promise.resolve({ referrers: {} })
        files = change(files, ++asked)
        const { limit, offset } = options.query ?? { limit: 0, offset: 0 }
        return Promise.resolve({ items: files.slice(offset, offset + limit), total: files.length })
      },
      'json',
    )
    const result = await runAction(previewDeleteItems, {
      deps: { ...fakeDeps([]).deps, api },
      fileIds: [],
      folderPaths: ['docs'],
      tracked: true,
      many: MANY,
    })
    if (!result.ok || !result.result) throw new Error('precheck failed')
    return { report: result.result, files }
  }

  const without = (files: { id: string }[], id: string) => files.filter((file) => file.id !== id)

  it.each([
    ['one is deleted', (files: { id: string }[]) => without(files, 'd5')],
    ['one is added in front', (files: { id: string }[]) => [{ id: 'new' }, ...files]],
    [
      'one is deleted and another added, so that as many are listed',
      (files: { id: string }[]) => [...without(files, 'd5'), { id: 'new' }],
    ],
  ])('names every file below a folder when %s between two requests', async (_, change) => {
    const { report, files } = await inLibrary((all, asked) => (asked === 2 ? change(all) : all))
    expect(report.folderFiles.map((f) => f.id).sort()).toEqual(files.map((f) => f.id).sort())
    expect(report).toMatchObject({ read: true, checked: true, failure: null })
  })

  it('says that the contents of a folder were not read when they change on every reading', async () => {
    const { report } = await inLibrary((all, asked) =>
      asked % 2 === 0 ? [...without(all, all[0]!.id), { id: `late${asked}` }] : all,
    )
    expect(report).toMatchObject({ read: false, checked: false, folderFiles: [] })
    expect(messageOf(report.failure ?? '')).toBe('media.remove.unread:{"n":1}')
    expect(fixOf(report.failure ?? '')).toBeTruthy()
  })

  it('includes every file below a folder, page by page', async () => {
    const below = Array.from({ length: 100 }, (_, i) => ({ id: `d${i}` }))
    const { report, calls } = await precheck(
      [{ items: below, total: 101 }, { items: [{ id: 'd99' }, { id: 'd100' }], total: 101 }, { referrers: {} }],
      { folderPaths: ['docs'], many: MANY },
    )
    expect(calls[0]?.query).toEqual({ folder: 'docs', recursive: true, limit: 100, offset: 0 })
    expect(calls[1]?.query).toMatchObject({ offset: 99 })
    expect(report.folderFiles).toHaveLength(101)
    expect(needsWarning(report)).toBe(false)
  })

  it('falls back to one request per id without the bulk route', async () => {
    const { report, calls } = await precheck([{ referrers: [] }, { referrers: [hero] }], {
      fileIds: ['a', 'b'],
      one: ONE,
    })
    expect(calls.map((c) => c.route.path)).toEqual(['/admin/references/to/media/a', '/admin/references/to/media/b'])
    expect([...report.references]).toEqual([['b', [hero]]])
  })

  it('counts as unverified when the account may not look references up', async () => {
    const { report } = await precheck([apiError(403, 'FORBIDDEN')], { fileIds: ['a'], many: MANY })
    expect(report).toMatchObject({ checked: false })
    expect(report).not.toHaveProperty('forbidden')
    expect(report.references.size).toBe(0)
    expect(needsWarning(report)).toBe(true)
  })

  it('says what failed in a lookup that did not finish, with its HTTP status and error id', async () => {
    const refused = await precheck(
      [
        Object.assign(apiError(500, 'INTERNAL'), {
          options: { headers: new Headers({ 'x-request-id': '1a2b3c4d5e6f' }) },
          response: { headers: new Headers() },
        }),
      ],
      { fileIds: ['a'], many: MANY },
    )
    expect(refused.report.failure).toEqual({
      message: 'error.detail:{"lead":"media.remove.unverified","detail":"reason.serverError"}',
      fix: 'reason.details.editor',
      technical: [{ text: 'error.idSegment:{"id":"1a2b3c4d5e6f"}', errorId: '1a2b3c4d5e6f' }],
    })

    const unanswered = await precheck([unansweredFetchError('0a0b0c0d0e0f')], { fileIds: ['a'], many: MANY })
    expect(unanswered.report.failure).toMatchObject({ technical: [{ errorId: '0a0b0c0d0e0f' }] })
    expect(plainText(unanswered.report.failure!)).toContain('error.unreached')
  })

  it('keeps what was answered before a request failed, and counts the files it did not get to', async () => {
    const fileIds = Array.from({ length: 250 }, (_, i) => `f${i}`)
    const { report } = await precheck(
      [
        {
          referrers: { f3: [hero] },
          refusals: { f3: [{ reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1' }] },
        },
        apiError(500, 'INTERNAL'),
      ],
      { fileIds, many: MANY },
    )
    expect([[...report.references.keys()], [...report.refused], report.checked, report.unchecked]).toEqual([
      ['f3'],
      ['f3'],
      false,
      50,
    ])
    expect(plainText(report.failure!)).toContain('media.remove.unverifiedCountPlural')
    expect((await precheck([apiError(500, 'INTERNAL')], { fileIds: ['a', 'b'], many: MANY })).report.unchecked).toBe(0)
  })

  it('reports no failure when the lookup finished or did not need a request', async () => {
    const finished = await precheck([{ referrers: {} }], { fileIds: ['a'], many: MANY })
    expect(finished.report.failure).toBeNull()

    const closed = await precheck([], { fileIds: ['a'] })
    expect(closed.report.failure).toBeNull()
  })

  it('counts as unverified when the references are tracked but no route is open to the account', async () => {
    const { report, calls } = await precheck([], { fileIds: ['a'] })
    expect(calls).toEqual([])
    expect(needsWarning(report)).toBe(true)
  })
})

describe('inBlocks', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`)

  it('splits 201 ids into one block of 200 and one of 1', () => {
    expect(inBlocks(ids(201)).map((block) => block.length)).toEqual([200, 1])
  })

  it('keeps 200 ids in one block and gives no block for none', () => {
    expect(inBlocks(ids(200)).map((block) => block.length)).toEqual([200])
    expect(inBlocks([])).toEqual([])
  })

  it('keeps the order and honours another block size', () => {
    expect(inBlocks(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']])
  })
})
