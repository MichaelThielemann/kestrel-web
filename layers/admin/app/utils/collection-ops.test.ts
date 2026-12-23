import { describe, it, expect } from 'vitest'
import type { DeleteRefusal, ReferenceTo } from '#kestrel-admin/types/api'
import { buildDeleteReport } from './collection-ops'

const ref = (id: string, fields = ['body'], type = 'pages'): ReferenceTo => ({ type, id, fields })
const link = (id: string, type = 'pages'): DeleteRefusal => ({ reason: 'reference', step: 'references.guard:pages', type, id })
const child = (id: string): DeleteRefusal => ({ reason: 'child', step: 'site.indexPath:pages', type: 'pages', id })
const mount: DeleteRefusal = { reason: 'mount', step: 'site.indexPath:pages', type: 'settings', collection: 'blog' }

function report(ids: string[], referrers: Record<string, ReferenceTo[]>, refusals?: Record<string, DeleteRefusal[]>, collection = 'pages') {
  return buildDeleteReport(ids, new Map(Object.entries(referrers)), true, collection, true, new Map(Object.entries(refusals ?? {})))
}

describe('buildDeleteReport with refusals', () => {
  it('blocks an entry that a page links, naming the page', () => {
    const built = report(['a'], { a: [ref('b')] }, { a: [link('b')] })
    expect(built.blocked).toEqual(['a'])
    expect(built.reasons.links).toEqual([ref('b')])
    expect(built.broken).toEqual([])
    expect(built.unknown).toEqual([])
  })

  it('blocks an entry with a child page, also without any referrer', () => {
    const built = report(['a'], { a: [] }, { a: [child('b')] })
    expect(built.blocked).toEqual(['a'])
    expect(built.reasons.children).toEqual([ref('b', [])])
  })

  it('names a child page once, as a child, unless it also links the page', () => {
    const only = report(['a'], { a: [ref('b', ['parent'])] }, { a: [link('b'), child('b')] })
    expect(only.reasons.links).toEqual([])
    expect(only.reasons.children).toEqual([ref('b', [])])
    const both = report(['a'], { a: [ref('b', ['body', 'parent'])] }, { a: [link('b'), child('b')] })
    expect(both.reasons.links).toEqual([ref('b', ['body'])])
  })

  it('blocks a mounted page and does not count the mount settings as a link', () => {
    const settings = ref('s', ['mounts.blog'], 'settings')
    const built = report(['a'], { a: [settings] }, { a: [link('s', 'settings'), mount] })
    expect(built.blocked).toEqual(['a'])
    expect(built.reasons.mounts).toEqual([{ id: 'a', collection: 'blog', type: 'settings' }])
    expect(built.reasons.links).toEqual([])
  })

  it('keeps the navigation link of a mounted page beside its mount', () => {
    const settings = ref('s', ['mounts.blog', 'navigation'], 'settings')
    const built = report(['a'], { a: [settings] }, { a: [link('s', 'settings'), mount] })
    expect(built.reasons.links).toEqual([ref('s', ['navigation'], 'settings')])
    expect(built.reasons.mounts).toHaveLength(1)
  })

  it('does not count a mount settings row as a broken link while the guard is off', () => {
    const settings = ref('s', ['mounts.blog'], 'settings')
    const built = report(['a'], { a: [settings] }, { a: [mount] })
    expect(built.reasons.links).toEqual([])
    expect(built.broken).toEqual([])
    expect(built.blocked).toEqual(['a'])
  })

  it('lets a collection without a guard go and lists the links that will break', () => {
    const built = report(['a'], { a: [ref('b')] }, { a: [] })
    expect(built.blocked).toEqual([])
    expect(built.broken).toEqual([ref('b')])
  })

  it('takes an absent refusal answer as unknown: nothing is blocked and the referrers are listed', () => {
    const built = report(['a'], { a: [ref('b')] })
    expect(built.blocked).toEqual([])
    expect(built.unknown).toEqual([ref('b')])
    expect(built.broken).toEqual([])
  })

  it('blocks over a reason it does not know, even when the entry it names is selected', () => {
    const own: DeleteRefusal = { reason: 'locked', step: 'x.lock', type: 'pages', id: 'b' }
    const built = report(['a', 'b'], {}, { a: [own], b: [] })
    expect(built.blocked).toEqual(['a'])
    expect(built.reasons.other).toBe(true)
    expect(built.reasons.others).toEqual([ref('b', [])])
    expect(built.order).toEqual(['b', 'a'])
  })

  it('lets a parent go after its selected child, and the child first', () => {
    const built = report(['parent', 'child'], {}, { parent: [child('child')], child: [] })
    expect(built.blocked).toEqual([])
    expect(built.order).toEqual(['child', 'parent'])
  })

  it('keeps a parent whose selected child stays, and names the child', () => {
    const built = report(['parent', 'child', 'free'], { child: [ref('outside')] }, { parent: [child('child')], child: [link('outside')], free: [] })
    expect(built.blocked).toEqual(['parent', 'child'])
    expect(built.reasons.children).toEqual([ref('child', [])])
    expect(built.reasons.links).toEqual([ref('outside')])
    expect(built.order).toEqual(['free', 'parent', 'child'])
  })

  it('keeps every entry of a cycle of links', () => {
    const built = report(['a', 'b'], { a: [ref('b')], b: [ref('a')] }, { a: [link('b')], b: [link('a')] })
    expect(built.blocked).toEqual(['a', 'b'])
  })

  it('does not let a selected entry of another collection with the same id free an entry', () => {
    const built = report(['a', 'b'], { a: [ref('b', ['body'], 'blog')] }, { a: [link('b', 'blog')], b: [] })
    expect(built.blocked).toEqual(['a'])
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
    expect(buildDeleteReport(['a'], new Map(), false, 'news', false)).toMatchObject({ checked: false, verifiable: false, blocked: [] })
  })

  it('reports unverified references when the referrers route fails', () => {
    expect(buildDeleteReport(['a'], new Map(), false, 'pages', true)).toMatchObject({ checked: false, verifiable: true, blocked: [] })
  })
})
