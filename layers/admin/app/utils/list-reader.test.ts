import { describe, expect, it } from 'vitest'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ApiClient } from '../actions/types'
import { boundaryCast } from '#kestrel/cast'
import { readListEntries, readPages } from './list-reader'

type Row = Record<string, unknown>
interface Asked {
  limit: number
  offset: number
  sort: unknown
  locale: unknown
}

function site(answer: (asked: Asked, n: number) => { items: Row[]; total: number }, maxLimit?: number) {
  const asked: Asked[] = []
  const api: ApiClient = (_route, options) => {
    if (options?.signal?.aborted === true) return Promise.reject(new ApiError(0, 'aborted'))
    const query = boundaryCast<Asked>(options?.query ?? {}, 'json')
    asked.push(query)
    try {
      return Promise.resolve(boundaryCast(answer(query, asked.length), 'json'))
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)))
    }
  }
  const capabilities = { verbRoute: () => ({ method: 'GET' as const, path: '/x' }), verbMaxLimit: () => maxLimit }
  return { deps: { api, capabilities }, asked }
}

const rows = (from: number, to: number): Row[] =>
  Array.from({ length: to - from }, (_, n) => ({ id: `e${from + n}`, updatedAt: 1 }))
const list =
  (all: () => Row[]) =>
  ({ offset, limit }: Asked) => ({ items: all().slice(offset, offset + limit), total: all().length })
const wanted = { collection: 'pages', verb: 'listAll' as const, sort: 'id', locale: 'de' }
const idsOf = (read: { rows: Row[] } | null) => read?.rows.map((row) => row.id)

describe('readListEntries', () => {
  it('reads as many entries per request as the route serves, at most 200, and 100 where it names no limit', async () => {
    for (const [maxLimit, limits] of [
      [200, [0, 199, 398]],
      [500, [0, 199, 398]],
      [240, [0, 199, 398]],
      [undefined, [0, 99, 198, 297, 396]],
    ] as const) {
      const { deps, asked } = site(
        list(() => rows(0, 480)),
        maxLimit,
      )
      const read = await readListEntries(deps, wanted)
      expect(asked.map((query) => query.offset)).toEqual(limits)
      expect(asked[0]).toMatchObject({ sort: 'id', locale: 'de' })
      expect(read).toMatchObject({ total: 480, moved: false })
      expect(read?.rows).toHaveLength(480)
    }
  })

  it('says after each request how many entries it has', async () => {
    const { deps } = site(
      list(() => rows(0, 480)),
      200,
    )
    const said: [number, number][] = []
    await readListEntries(deps, { ...wanted, onBatch: (read, total) => said.push([read.length, total]) })
    expect(said).toEqual([
      [200, 480],
      [399, 480],
      [480, 480],
    ])
  })

  it('reads once more when an entry moves to another page while it reads, and takes each entry once in its last state', async () => {
    const saved = { id: 'e249', updatedAt: 9 }
    const before = rows(0, 250)
    const after = [saved, ...before.slice(0, 249)]
    const { deps, asked } = site((query, n) => list(() => (n === 1 ? before : after))(query), 200)
    const read = await readListEntries(deps, { ...wanted, sort: '-updatedAt' })
    expect(asked.map((query) => query.offset)).toEqual([0, 199, 0, 199])
    expect(read?.moved).toBe(false)
    expect(new Set(idsOf(read)).size).toBe(250)
    expect(read?.rows[0]).toEqual(saved)
  })

  it.each([
    ['an entry is removed', (all: Row[]) => all.slice(1)],
    ['an entry is added in front', (all: Row[]) => [{ id: 'new' }, ...all]],
    ['one is removed and another added, so that as many are listed', (all: Row[]) => [...all.slice(1), { id: 'new' }]],
  ])('reads once more when %s between two requests', async (_, change) => {
    const before = rows(0, 250)
    const after = change(before)
    const { deps, asked } = site((query, n) => list(() => (n === 1 ? before : after))(query), 200)
    const read = await readListEntries(deps, wanted)
    expect(asked).toHaveLength(4)
    expect(read?.moved).toBe(false)
    expect(idsOf(read)).toEqual(after.map((row) => row.id))
  })

  it('says that the list still changed after the second time, with what it read', async () => {
    let size = 250
    const { deps, asked } = site((query) => {
      const all = rows(0, size++)
      return list(() => all)(query)
    }, 200)
    const read = await readListEntries(deps, wanted)
    expect(asked).toHaveLength(4)
    expect(read).toMatchObject({ moved: true, total: 253 })
    expect(read?.rows).toHaveLength(253)
  })

  it('stops when it is no longer wanted, also in the second time', async () => {
    const stop = new AbortController()
    const { deps, asked } = site((query, n) => {
      if (n === 2) stop.abort()
      return list(() => rows(0, 480))(query)
    }, 200)
    expect(await readListEntries(deps, { ...wanted, signal: stop.signal })).toBeNull()
    expect(asked).toHaveLength(2)
  })

  it('fails with the error of the page that could not be read', async () => {
    const { deps } = site((query, n) => {
      if (n === 3) throw new ApiError(503, 'busy')
      return list(() => rows(0, 480))(query)
    }, 200)
    await expect(readListEntries(deps, wanted)).rejects.toThrow('busy')
  })

  it('goes on by what it asked for where the server leaves entries out, and does not take that for a change', async () => {
    const { deps, asked } = site(
      ({ offset, limit }) => ({
        items: rows(offset, Math.min(offset + limit, 230)).filter(
          (row) => row.id !== 'e5' && row.id !== 'e105' && row.id !== 'e106',
        ),
        total: 230,
      }),
      100,
    )
    const read = await readListEntries(deps, { ...wanted, verb: 'listWorkingCopies' })
    expect(asked.map((query) => query.offset)).toEqual([0, 100, 200])
    expect(read).toMatchObject({ total: 230, moved: false })
    expect(read?.rows).toHaveLength(227)
  })

  it('skips nothing where a route without a stated limit serves fewer than asked for', async () => {
    const { deps } = site(({ offset }) => ({ items: rows(offset, Math.min(offset + 40, 90)), total: 90 }))
    expect((await readListEntries(deps, wanted))?.rows).toHaveLength(90)
  })
})

describe('readPages', () => {
  const route = { method: 'GET' as const, path: '/x' }

  it('sends no limit where the server is left to choose, and still reads each entry once', async () => {
    const { deps, asked } = site(({ offset }) => ({ items: rows(offset, Math.min(offset + 50, 120)), total: 120 }))
    const read = await readPages(deps.api, { route, maxLimit: undefined, serverLimit: true, query: {} })
    expect(asked.map((query) => [query.offset, query.limit])).toEqual([
      [0, undefined],
      [49, undefined],
      [98, undefined],
    ])
    expect(read).toMatchObject({ total: 120, moved: false })
    expect(read?.rows).toHaveLength(120)
  })

  it('ends with as many entries as are wanted, or once they answer the question', async () => {
    const { deps, asked } = site(
      list(() => rows(0, 480)),
      100,
    )
    expect((await readPages(deps.api, { route, maxLimit: 100, query: {}, most: 150 }))?.rows).toHaveLength(150)
    expect(asked).toHaveLength(2)
    const found = await readPages<Row>(deps.api, {
      route,
      maxLimit: 100,
      query: {},
      enough: (read) => read.some((row) => row.id === 'e5'),
    })
    expect(found?.rows).toHaveLength(100)
    expect(asked).toHaveLength(3)
  })
})
