import { describe, expect, it } from 'vitest'
import { de } from '#kestrel-admin/i18n/de'
import { boundaryCast } from '#kestrel/cast'
import type { TrashDraftCause, TrashRestoreOutcome } from '../actions/collectionTrash'
import { offlineReason, returnWarning, trashReturn } from './trash-draft'

const t = (key: string, params: Record<string, unknown> = {}) =>
  params.n === undefined ? key : `${key}:${JSON.stringify(params)}`
const outcome = (...draftCauses: TrashDraftCause[]) =>
  boundaryCast<TrashRestoreOutcome>({ id: 'e', restored: true, offline: true, draftCauses }, 'json')

describe('what an entry comes back as', () => {
  it('is what the caller may do while the server names no other state', () => {
    for (const comesBack of ['live', 'draft', 'unknown'] as const)
      expect(trashReturn(t, {}, comesBack, '')).toEqual({ comesBack })
  })

  it('names empty fields without a reason or advice while the server names no other state', () => {
    const words = (key: string, params: Record<string, unknown> = {}) => `${key} ${String(params.places)}`

    for (const comesBack of ['live', 'draft', 'unknown'] as const)
      expect(trashReturn(words, {}, comesBack, 'Title (DE)')).toEqual({
        comesBack,
        message: { message: 'gaps.empty Title (DE)' },
      })
  })

  it('names the empty fields before the translations that follow, and asks to fill them in', () => {
    const words = (key: string, params: Record<string, unknown> = {}) =>
      key === 'gaps.empty' ? `empty ${String(params.places)}` : key

    expect(trashReturn(words, { draftCauses: ['translations', 'fields'] }, 'live', 'Title').message).toEqual({
      message: 'empty Title trash.draft.translations',
      fix: 'trash.restoreDialog.fillFix',
    })
  })

  it('says that a required field the account does not see is empty, and whom to ask', () => {
    expect(trashReturn(t, { draftCauses: ['hiddenFields'] }, 'live', '')).toEqual({
      comesBack: 'offline',
      message: { message: 'trash.draft.hiddenFields', fix: 'trash.restoreDialog.hiddenFix' },
    })
    expect(offlineReason(t, [outcome('hiddenFields')], true)).toEqual({
      cause: 'trash.draft.hiddenFields',
      fix: 'trash.draft.hiddenFix',
    })
  })

  it('does not reach the entries that come back live in a mixed selection', () => {
    expect(returnWarning(t, [{ comesBack: 'offline' }, { comesBack: 'live' }, { comesBack: 'live' }])).toBe(
      'trash.restoreDialog.warnMixed:{"n":3,"live":2,"draft":1}',
    )
    expect(returnWarning(t, [{ comesBack: 'offline' }, { comesBack: 'unknown' }])).toContain(
      'trash.restoreDialog.warnMixedStepped',
    )
    expect(
      returnWarning(t, [
        { comesBack: 'offline', translation: true },
        { comesBack: 'offline', translation: true },
      ]),
    ).toContain('trash.restoreDialog.warnOfflineTranslationPlural')
  })
})

describe('why restored entries are offline', () => {
  it('names each reason once and leaves out entries whose empty fields are named', () => {
    const gapped = { ...outcome('fields'), gaps: [{ paths: ['/title'], total: 1 }] }

    expect(
      offlineReason(t, [outcome('translations'), outcome('translations'), outcome('entry'), gapped], true),
    ).toEqual({ cause: 'trash.draft.translationsBack trash.draft.entry', fix: 'trash.draft.publishFix' })
    expect(offlineReason(t, [gapped], true)).toBeNull()
  })

  it('tells a caller who may not publish whom to ask', () => {
    expect(offlineReason(t, [outcome('translations'), outcome('permission')], false)).toEqual({
      cause: 'trash.draft.permission',
      fix: 'trash.draft.askFix',
    })
  })

  it('reads as what happened, why and what to do', () => {
    expect([de['trash.restoredOffline'], de['trash.draft.translationsBack'], de['trash.draft.publishFix']]).toEqual([
      'Eintrag wiederhergestellt und offline.',
      'Adresse und Status gelten für alle Sprachen, und die Übersetzungen kamen erst nach dem Eintrag zurück.',
      'Prüfen und veröffentlichen.',
    ])
  })
})
