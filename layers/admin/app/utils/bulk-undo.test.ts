import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { isReversible, makesPublic, publicBefore, undoQuestion } from './bulk-undo'

const route = { method: 'POST', path: '/x' } as const
const workflow = { field: 'status', live: 'published', draft: 'draft' }
const pages = (over: Partial<AdminCollection> = {}): AdminCollection =>
  boundaryCast<AdminCollection>(
    { name: 'pages', routed: true, workflow, capabilities: { trash: route }, bulk: { restore: route }, ...over },
    'json',
  )
const deleted = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'delete',
  collection: 'pages',
  body: {},
  query: {},
  total: 24,
  done: 24,
  failed: 0,
  open: 0,
  retryable: 0,
  state: 'finished',
  expiresAt: 5,
  ...over,
})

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

  const drafts = 'Entries with empty required fields come back as drafts.'
  const uncounted = 'What was published is public again right away.'

  it('names how many come back and how many of them are public again', () => {
    expect(undoQuestion(t, deleted(), 24, pages(), 3)).toEqual({
      title: 'Restore 24 entries?',
      confirm: 'Restore 24 entries',
      harmless: true,
      warning: [
        '3 of the 24 entries were public. They come back with the status they had, so they are public again right after the restore.',
        drafts,
      ],
    })
    expect(undoQuestion(t, deleted(), 24, pages(), 1).warning?.[0]).toMatch(
      /^1 of the 24 entries was public\. It comes back/,
    )
  })

  it('speaks of them all, as the trash does, where every one was public', () => {
    expect(undoQuestion(t, deleted(), 24, pages(), 24).warning?.[0]).toMatch(/^These 24 entries were public\./)
    expect(undoQuestion(t, deleted({ total: 1, done: 1 }), 1, pages(), 1).warning?.[0]).toMatch(
      /^This entry was public\./,
    )
  })

  it('leaves the number out where it is not known, or where the job did not get through', () => {
    expect(undoQuestion(t, deleted(), 24, pages(), undefined).warning).toEqual([uncounted, drafts])
    expect(undoQuestion(t, deleted({ state: 'cancelled', done: 20, open: 4 }), 20, pages(), 3).warning).toEqual([
      uncounted,
      drafts,
    ])
  })

  it('says that a caller who may not publish gets drafts back, and names no drafts without a state', () => {
    const transitions = [{ name: 'publish', from: ['draft'], to: 'published', comment: 'none' }]
    expect(
      undoQuestion(t, deleted(), 24, boundaryCast<AdminCollection>({ ...pages(), transitions }, 'json'), 3).warning,
    ).toEqual([
      '3 of the 24 entries were public. You may not publish them, so they come back as drafts and are not public any more.',
    ])
    expect(undoQuestion(t, deleted(), 24, pages({ workflow: undefined }), undefined).warning).toEqual([uncounted])
  })
})
