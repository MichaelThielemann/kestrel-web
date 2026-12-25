import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { isReversible, makesPublic, publicBefore, undoQuestion } from './bulk-undo'

const route = { method: 'POST', path: '/x' } as const
const workflow = { field: 'status', live: 'published', draft: 'draft' }
const pages = (over: Partial<AdminCollection> = {}): AdminCollection => boundaryCast<AdminCollection>({ name: 'pages', routed: true, workflow, capabilities: { trash: route }, bulk: { restore: route }, ...over }, 'json')
const deleted = (over: Partial<BulkJob> = {}): BulkJob => ({ id: 'j1', action: 'delete', collection: 'pages', body: {}, query: {}, total: 24, done: 24, failed: 0, open: 0, retryable: 0, state: 'finished', expiresAt: 5, ...over })

describe('isReversible', () => {
  it('holds for an ended job that moved entries to the trash, also one that did not get through', () => {
    expect(isReversible(deleted(), pages())).toBe(true)
    expect(isReversible(deleted({ state: 'cancelled', done: 3, open: 21 }), pages())).toBe(true)
    expect(isReversible(deleted({ state: 'stopped', done: 3, failed: 1, open: 20 }), pages())).toBe(true)
  })

  it.each<[string, Partial<BulkJob>, AdminCollection | undefined]>([
    ['is still under way', { state: 'running', done: 3, open: 21, expiresAt: undefined }, pages()],
    ['did something else', { action: 'publish' }, pages()],
    ['deleted files for good', { collection: 'media' }, undefined],
    ['deleted for good, without a trash', {}, pages({ capabilities: {} })],
    ['belongs to somebody who may not restore', {}, pages({ bulk: { delete: route } })],
  ])('does not hold for a job that %s', (_case, over, collection) => {
    expect(isReversible(deleted(over), collection)).toBe(false)
  })
})

describe('publicBefore', () => {
  it('counts what the check before the delete found published, and says nothing where that is not known', () => {
    expect(publicBefore(pages(), { offline: 3 }, 24)).toBe(3)
    expect(publicBefore(pages(), {}, 24)).toBe(0)
    expect(publicBefore(pages(), { offline: 3, unknownState: 1 }, 24)).toBeUndefined()
    expect(publicBefore(pages(), null, 24)).toBeUndefined()
  })

  it('goes by the address of a collection without a state', () => {
    expect(publicBefore(pages({ workflow: undefined }), {}, 24)).toBe(24)
    expect(publicBefore(pages({ workflow: undefined, routed: false }), {}, 24)).toBe(0)
  })
})

describe('undoQuestion', () => {
  const t = catalogTranslate('en')

  it('is not needed where nothing would be public again', () => {
    expect(makesPublic(pages(), 0)).toBe(false)
    expect(makesPublic(pages({ workflow: undefined, routed: false }), undefined)).toBe(false)
    expect(makesPublic(pages(), undefined)).toBe(true)
    expect(makesPublic(pages({ workflow: undefined }), 24)).toBe(true)
  })

  it('names how many come back, how many of them were published and what follows', () => {
    expect(undoQuestion(t, deleted(), 24, pages(), 3)).toEqual({
      title: 'Restore 24 entries?', confirm: 'Restore', harmless: true,
      text: 'Of these, published before: 3. What was published is public again right away. Entries with empty required fields come back as drafts.',
    })
  })

  it('leaves the number out where it is not known, or where the job did not get through', () => {
    const text = 'What was published is public again right away. Entries with empty required fields come back as drafts.'
    expect(undoQuestion(t, deleted(), 24, pages(), undefined).text).toBe(text)
    expect(undoQuestion(t, deleted({ state: 'cancelled', done: 20, open: 4 }), 20, pages(), 3).text).toBe(text)
  })

  it('says that a caller who may not publish gets drafts back, and names no drafts without a state', () => {
    const transitions = [{ name: 'publish', from: ['draft'], to: 'published', comment: 'none' }]
    expect(undoQuestion(t, deleted(), 24, boundaryCast<AdminCollection>({ ...pages(), transitions }, 'json'), 3).text).toBe('Of these, published before: 3. What was published comes back as a draft, because you may not publish it.')
    expect(undoQuestion(t, deleted(), 24, pages({ workflow: undefined }), 24).text).toBe('Of these, published before: 24. What was published is public again right away.')
  })
})
