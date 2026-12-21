import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { translate } from '../i18n/translate'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { fileParts, isTransferProblem, isTransferReplacement, memberArea, summaryAreas, summaryTotal, transferAreaLabel, transferEntryReason, transferRefusalText, type TransferReportItem } from './transfer'

const t = (key: string, params?: Record<string, unknown>) => translate(en, en, key, params)
const pages: Pick<AdminCollection, 'name' | 'label'> = { name: 'pages', label: { plural: { en: 'Pages', de: 'Seiten' } } }

function item(changes: Partial<TransferReportItem>): TransferReportItem {
  return { entry: 1, area: 'content', collection: 'pages', locale: 'en', label: 'About', check: 'new', outcome: 'created', reason: null, failure: null, notes: [], problems: {}, ...changes }
}

describe('transfer texts', () => {
  it('names a collection by its plural label and the other areas by their own word', () => {
    expect(transferAreaLabel('content.pages', [pages], t, 'de')).toBe('Seiten')
    expect(transferAreaLabel('content.news', [], t, 'en')).toBe('News')
    expect(transferAreaLabel('media', [], t, 'en')).toBe(en['transfer.area.media'])
  })

  it('reads the area of a file member', () => {
    expect(memberArea('content/pages.jsonl')).toBe('content.pages')
    expect(memberArea('media.jsonl')).toBe('media')
    expect(memberArea('users.jsonl')).toBe('users')
  })

  it('says why an export stopped with the area it could not read, never the server message', () => {
    const text = transferRefusalText({ reason: 'forbidden', message: 'reading content/pages.jsonl failed at authz.require:pages.manage: FORBIDDEN', member: 'content/pages.jsonl' }, t, (area) => transferAreaLabel(area, [pages], t, 'en'))
    expect(text).toBe('Your account may not read “Pages”, so the export stopped. No file was written.')
    expect(transferRefusalText({ reason: 'something-new' }, t, (area) => area)).toBe(en['transfer.refused.other'])
  })

  it('translates a skipped, refused or failed entry without codes', () => {
    expect(transferEntryReason(item({ outcome: 'skipped', reason: 'hidden-blocks' }), t, 'Pages')).toBe(en['transfer.reason.hidden-blocks'])
    expect(transferEntryReason(item({ outcome: 'failed', failure: { code: 'FORBIDDEN', reason: 'permission' } }), t, 'Pages')).toBe('Your account may not change “Pages”.')
    expect(transferEntryReason(item({ outcome: 'failed', failure: { code: 'SOMETHING' } }), t, 'Pages')).toBe(en['transfer.failure.OTHER'])
    expect(transferEntryReason(item({ outcome: null, check: 'invalid', reason: 'missing-target' }), t, 'Pages')).toBe(en['transfer.reason.missing-target'])
    expect(transferEntryReason(item({ outcome: 'skipped', reason: 'whatever' }), t, 'Pages')).toBe(en['transfer.reason.other'])
  })

  it('lists entries that need attention and leaves written and unchanged ones out', () => {
    expect(isTransferProblem(item({}))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'unchanged' }))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'skipped', reason: 'changed' }))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'failed' }))).toBe(true)
    expect(isTransferProblem(item({ outcome: null, check: 'conflict' }))).toBe(true)
    expect(isTransferProblem(item({ notes: [{ reason: 'state-not-kept', value: 'published', written: 'draft' }] }))).toBe(true)
  })
})

describe('transfer counts', () => {
  const summary = { 'content.pages': { new: 2, changed: 1 }, media: { new: 3 }, 'content.blog': { conflict: 1 }, users: { invalid: 1 } }

  it('orders the areas content first, then media and users', () => {
    expect(summaryAreas(summary)).toEqual(['content.blog', 'content.pages', 'media', 'users'])
  })

  it('sums statuses over every area', () => {
    expect(summaryTotal(summary, 'changed', 'conflict')).toBe(2)
    expect(summaryTotal(null, 'new')).toBe(0)
  })

  it('cuts a file into parts of at most the given size', () => {
    expect(fileParts(10, 4)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 8 }, { start: 8, end: 10 }])
    expect(fileParts(0, 4)).toEqual([])
  })
})

describe('transfer replacements', () => {
  const overwrite = { conflictMode: 'overwrite', includeBroken: false, removeHiddenBlocks: false }

  it('counts a changed or colliding stored entry as replaced only when the editor chose to overwrite', () => {
    expect(isTransferReplacement(item({ outcome: null, check: 'changed' }), overwrite)).toBe(true)
    expect(isTransferReplacement(item({ outcome: null, check: 'conflict', reason: 'conflict' }), overwrite)).toBe(true)
    expect(isTransferReplacement(item({ outcome: null, check: 'changed' }), { ...overwrite, conflictMode: 'skip' })).toBe(false)
    expect(isTransferReplacement(item({ outcome: null, check: 'new' }), overwrite)).toBe(false)
  })

  it('leaves out entries the import skips anyway', () => {
    expect(isTransferReplacement(item({ outcome: null, check: 'conflict', reason: 'path-duplicate' }), overwrite)).toBe(false)
    expect(isTransferReplacement(item({ outcome: null, check: 'changed', problems: { broken: [{}] } }), overwrite)).toBe(false)
    expect(isTransferReplacement(item({ outcome: null, check: 'changed', problems: { broken: [{}] } }), { ...overwrite, includeBroken: true })).toBe(true)
    const hidden = item({ outcome: null, check: 'changed', problems: { hiddenBlocks: [{ field: 'body', count: 1 }] } })
    expect(isTransferReplacement(hidden, overwrite)).toBe(false)
    expect(isTransferReplacement(hidden, { ...overwrite, removeHiddenBlocks: true })).toBe(true)
  })
})
