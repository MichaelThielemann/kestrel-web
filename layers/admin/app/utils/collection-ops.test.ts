import { describe, it, expect } from 'vitest'
import type { DeleteRefusal, ReferenceTo } from '#kestrel-admin/types/api'
import { buildDeleteReport } from './collection-ops'
import type { DeleteCounts } from './delete-consent'

const ref = (id: string, fields = ['body'], type = 'pages'): ReferenceTo => ({ type, id, fields })
const link = (id: string, type = 'pages'): DeleteRefusal => ({
  reason: 'reference',
  step: 'references.guard:pages',
  type,
  id,
})
const child = (id: string): DeleteRefusal => ({ reason: 'child', step: 'site.indexPath:pages', type: 'pages', id })
const mount: DeleteRefusal = { reason: 'mount', step: 'site.indexPath:pages', type: 'settings', collection: 'blog' }

function report(
  ids: string[],
  referrers: Record<string, ReferenceTo[]>,
  refusals?: Record<string, DeleteRefusal[]>,
  collection = 'pages',
) {
  return buildDeleteReport(
    ids,
    new Map(Object.entries(referrers)),
    true,
    collection,
    true,
    new Map(Object.entries(refusals ?? {})),
  )
}

describe('buildDeleteReport with refusals', () => {
  const none = { links: [], children: [], mounts: [], other: false, others: [] }
  const ids = (built: ReturnType<typeof report>) => built.blocked.map((entry) => entry.id)

  it('blocks an entry that a page links, naming the page', () => {
    const built = report(['a'], { a: [ref('b')] }, { a: [link('b')] })
    expect(built.blocked).toEqual([{ ...none, id: 'a', links: [ref('b')] }])
    expect(built.broken).toEqual([])
    expect(built.unknown).toEqual([])
  })

  it('blocks an entry with a child page, also without any referrer', () => {
    const built = report(['a'], { a: [] }, { a: [child('b')] })
    expect(built.blocked).toEqual([{ ...none, id: 'a', children: [ref('b', [])] }])
  })

  it('keeps the reasons of each blocked entry apart', () => {
    const built = report(['a', 'b'], { a: [ref('x')], b: [] }, { a: [link('x')], b: [child('c')] })
    expect(built.blocked).toEqual([
      { ...none, id: 'a', links: [ref('x')] },
      { ...none, id: 'b', children: [ref('c', [])] },
    ])
  })

  it('names a child page once, as a child, unless it also links the page', () => {
    const only = report(['a'], { a: [ref('b', ['parent'])] }, { a: [link('b'), child('b')] })
    expect(only.blocked[0]?.links).toEqual([])
    expect(only.blocked[0]?.children).toEqual([ref('b', [])])
    const both = report(['a'], { a: [ref('b', ['body', 'parent'])] }, { a: [link('b'), child('b')] })
    expect(both.blocked[0]?.links).toEqual([ref('b', ['body'])])
  })

  it('blocks a mounted page and does not count the mount settings as a link', () => {
    const settings = ref('s', ['mounts.blog'], 'settings')
    const built = report(['a'], { a: [settings] }, { a: [link('s', 'settings'), mount] })
    expect(built.blocked).toEqual([{ ...none, id: 'a', mounts: [{ collection: 'blog', type: 'settings' }] }])
  })

  it('keeps the navigation link of a mounted page beside its mount', () => {
    const settings = ref('s', ['mounts.blog', 'navigation'], 'settings')
    const built = report(['a'], { a: [settings] }, { a: [link('s', 'settings'), mount] })
    expect(built.blocked[0]?.links).toEqual([ref('s', ['navigation'], 'settings')])
    expect(built.blocked[0]?.mounts).toHaveLength(1)
  })

  it('does not count a mount settings row as a broken link while the guard is off', () => {
    const settings = ref('s', ['mounts.blog'], 'settings')
    const built = report(['a'], { a: [settings] }, { a: [mount] })
    expect(built.blocked[0]?.links).toEqual([])
    expect(built.broken).toEqual([])
    expect(ids(built)).toEqual(['a'])
  })

  it('lets a collection without a guard go and lists the links that will break', () => {
    const built = report(['a'], { a: [ref('b')] }, { a: [] })
    expect(built.blocked).toEqual([])
    expect(built.broken).toEqual([ref('b')])
  })

  it('takes an absent refusal answer as unknown: nothing is blocked and the referrers are listed', () => {
    const built = report(['a'], { a: [ref('b')] })
    expect(built.undecided).toBe(true)
    expect(built.blocked).toEqual([])
    expect(built.unknown).toEqual([ref('b')])
    expect(built.broken).toEqual([])
  })

  it('blocks over a reason it does not know, even when the entry it names is selected', () => {
    const own: DeleteRefusal = { reason: 'locked', step: 'x.lock', type: 'pages', id: 'b' }
    const built = report(['a', 'b'], {}, { a: [own], b: [] })
    expect(ids(built)).toEqual(['a'])
    expect(built.blocked[0]).toMatchObject({ other: true, others: [ref('b', [])] })
    expect(built.order).toEqual(['b', 'a'])
  })

  it('lets a parent go after its selected child, and the child first', () => {
    const built = report(['parent', 'child'], {}, { parent: [child('child')], child: [] })
    expect(built.blocked).toEqual([])
    expect(built.order).toEqual(['child', 'parent'])
  })

  it('keeps a parent whose selected child stays, and names the child', () => {
    const built = report(
      ['parent', 'child', 'free'],
      { child: [ref('outside')] },
      { parent: [child('child')], child: [link('outside')], free: [] },
    )
    expect(built.blocked).toEqual([
      { ...none, id: 'parent', children: [ref('child', [])] },
      { ...none, id: 'child', links: [ref('outside')] },
    ])
    expect(built.order).toEqual(['free', 'parent', 'child'])
  })

  it('keeps every entry of a cycle of links', () => {
    const built = report(['a', 'b'], { a: [ref('b')], b: [ref('a')] }, { a: [link('b')], b: [link('a')] })
    expect(ids(built)).toEqual(['a', 'b'])
  })

  it('does not let a selected entry of another collection with the same id free an entry', () => {
    const built = report(['a', 'b'], { a: [ref('b', ['body'], 'blog')] }, { a: [link('b', 'blog')], b: [] })
    expect(ids(built)).toEqual(['a'])
  })

  it('says that an entry without a refusal answer is undecided, with or without referrers', () => {
    expect(report(['a'], {}).undecided).toBe(true)
    expect(report(['a', 'b'], {}, { a: [] }).undecided).toBe(true)
    expect(report(['a', 'b'], {}, { a: [], b: [] }).undecided).toBe(false)
  })

  it('orders by the referrers while the refusals are unknown', () => {
    expect(report(['top', 'leaf'], { top: [ref('leaf')] }).order).toEqual(['leaf', 'top'])
  })

  it('does not call a link broken when the page holding it is deleted first', () => {
    const built = report(['a', 'b'], { a: [ref('b')] }, { a: [], b: [] })
    expect(built.broken).toEqual([])
  })

  it('ignores a reference of a record to itself', () => {
    const built = report(['a'], { a: [ref('a')] }, { a: [] })
    expect(built.broken).toEqual([])
    expect(built.blocked).toEqual([])
  })

  it('skips the reference check for a collection without a referrers route', () => {
    expect(buildDeleteReport(['a'], new Map(), false, 'news', false)).toMatchObject({
      checked: false,
      verifiable: false,
      blocked: [],
    })
  })

  it('reports unverified references when the referrers route fails', () => {
    expect(buildDeleteReport(['a'], new Map(), false, 'pages', true)).toMatchObject({
      checked: false,
      verifiable: true,
      blocked: [],
    })
  })
})

describe('buildDeleteReport with refusals that take consent', () => {
  const asks = (refusal: DeleteRefusal, consent = 'breakReferences'): DeleteRefusal => ({ ...refusal, consent })
  const built = (
    ids: string[],
    referrers: Record<string, ReferenceTo[]>,
    refusals: Record<string, DeleteRefusal[]>,
    counts: Record<string, DeleteCounts>,
  ) =>
    buildDeleteReport(
      ids,
      new Map(Object.entries(referrers)),
      true,
      'pages',
      true,
      new Map(Object.entries(refusals)),
      new Map(Object.entries(counts)),
    )

  it('lets the entry go and agrees to all that refer to it, those nobody may read included', () => {
    const report = built(['a'], { a: [ref('b')] }, { a: [asks(link('b'))] }, { a: { total: 3, hidden: 2 } })

    expect(report).toMatchObject({ blocked: [], broken: [ref('b')], brokenHidden: 2, order: ['a'] })
    expect(report.consent?.get('a')).toEqual({ breakReferences: 3 })
  })

  it('agrees to nothing for what goes before the entry in the same run, and counts only what stays', () => {
    const page = (id: string): DeleteRefusal => ({
      reason: 'reference',
      step: 'references.guard:pages',
      type: 'pages',
      id,
    })
    const own = built(
      ['a', 'b'],
      {},
      { a: [asks(child('b'), 'breakAddresses')], b: [] },
      { a: { total: 0, losing: 1 } },
    )
    expect(own.order).toEqual(['b', 'a'])
    expect(own.consent).toBeUndefined()
    const both = built(
      ['a', 'b'],
      {},
      { a: [asks(page('b'), 'breakReferences'), asks(page('c'), 'breakReferences')], b: [] },
      { a: { total: 3 } },
    )
    expect(both.consent?.get('a')).toEqual({ breakReferences: 2 })
  })

  it('says how many of what the server counts for one entry use it through their place and are not listed as links', () => {
    const settings = ref('s', ['mounts.blog'], 'settings')
    const report = built(
      ['a'],
      { a: [ref('x'), ref('b', ['parent']), settings] },
      { a: [asks(link('x')), asks(child('b'), 'breakAddresses'), asks(mount, 'breakAddresses')] },
      { a: { total: 4, hidden: 1, losing: 1 } },
    )

    expect(report).toMatchObject({ broken: [ref('x')], brokenHidden: 1, brokenByPlace: 2 })
    expect(report.used).toBeUndefined()
  })

  it('names which of several entries are in use, and by what', () => {
    const report = built(
      ['a', 'b', 'c'],
      { a: [ref('x')], b: [ref('c')] },
      { a: [asks(link('x'))], b: [asks(link('c'))], c: [] },
      { a: { total: 2, hidden: 1 }, b: { total: 1 } },
    )

    expect(report.used).toEqual([{ id: 'a', refs: [ref('x')], hidden: 1 }])
  })

  it('names what loses its address and how many that are', () => {
    const report = built(['a'], {}, { a: [asks(child('b'), 'breakAddresses')] }, { a: { losing: 4 } })

    expect(report.blocked).toEqual([])
    expect(report.losing).toEqual({ total: 4, children: [ref('b', [])], mounts: [] })
    expect(report.consent?.get('a')).toEqual({ breakAddresses: 4 })
  })

  it('agrees to a mount without entries with the number none', () => {
    const report = built(['a'], {}, { a: [asks(mount, 'breakAddresses')] }, { a: { losing: 0 } })

    expect(report.losing).toMatchObject({ total: 0, mounts: [{ collection: 'blog', type: 'settings' }] })
    expect(report.consent?.get('a')).toEqual({ breakAddresses: 0 })
  })

  it('still blocks on a reason nothing agrees to', () => {
    const report = built(['a'], { a: [ref('b')] }, { a: [asks(link('b')), child('c')] }, { a: { total: 1 } })

    expect(report.blocked.map(({ id }) => id)).toEqual(['a'])
    expect(report.consent).toBeUndefined()
  })

  it('names the limit of addresses alone where a delete passes it, not what the delete could agree to', () => {
    const report = built(
      ['a'],
      {},
      {
        a: [
          asks(child('b'), 'breakAddresses'),
          { reason: 'cascadeTooLarge', step: 'site.indexPath:pages', type: 'pages', cost: 1200, maxCascade: 1000 },
        ],
      },
      { a: { losing: 1200 } },
    )

    expect(report.blocked).toEqual([
      { id: 'a', links: [], children: [], mounts: [], other: false, others: [], cascade: { cost: 1200, limit: 1000 } },
    ])
  })

  it('deletes two entries that refer to each other and names neither as broken', () => {
    const report = built(
      ['a', 'b'],
      { a: [ref('b')], b: [ref('a')] },
      { a: [asks(link('b'))], b: [asks(link('a'))] },
      { a: { total: 1 }, b: { total: 1 } },
    )

    expect(report).toMatchObject({ blocked: [], broken: [] })
    expect([...report.order].sort()).toEqual(['a', 'b'])
    expect(report.consent?.get(report.order[0] ?? '')).toEqual({ breakReferences: 1 })
  })
})
