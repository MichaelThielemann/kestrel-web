import type { BulkJobDetail } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { countMessage } from './count-message'
import type { FailureParts } from './display-text'
import type { RecordRef } from './referrer-label'

/** What there is to say about restored entries: a warning, or with the tone `info` something nobody has to act on; `refs` are the entries it is about. */
export interface RestoredNotice extends FailureParts { tone?: 'warning' | 'info', refs?: RecordRef[] }

/** How many entries of a restore came back with empty required fields, and how many with values their choices do not offer. */
export interface RestoreNotes { incomplete: number, unoffered: number }

/** Whether there is one of either. */
export const needsLook = ({ incomplete, unoffered }: RestoreNotes): boolean => incomplete + unoffered > 0

/** The document of such an entry, in the languages with such a place; none in a collection without languages. */
export interface NotedEntry { documentId: string, locales: readonly string[] }

type Noted = Pick<BulkJobDetail, 'incomplete' | 'unoffered'>

/** The two in the order they are told in. */
export const NOTES = ['incomplete', 'unoffered'] as const satisfies readonly (keyof RestoreNotes)[]

/** The counts in the answer of a job. */
export const restoreNotes = ({ incomplete, unoffered }: Noted): RestoreNotes => ({ incomplete: incomplete?.total ?? 0, unoffered: unoffered?.total ?? 0 })

/** The languages `places` are in, each once. */
export const localesIn = (places: readonly { locale?: string }[]): string[] => [...new Set(places.flatMap(({ locale }) => (locale === undefined ? [] : [locale])))]

const entryOf = (documentId: string, { gaps }: { gaps: readonly { locale?: string }[] }): NotedEntry => ({ documentId, locales: localesIn(gaps) })

/** The entries on one page of the answer of a job. */
export const notedEntries = ({ incomplete, unoffered }: Noted): Record<keyof RestoreNotes, NotedEntry[]> => ({
  incomplete: (incomplete?.items ?? []).map((item) => entryOf(item.documentId, item._incomplete)),
  unoffered: (unoffered?.items ?? []).map((item) => entryOf(item.documentId, item._unoffered)),
})

/** Whether every entry of the collection that comes back with empty required fields is a draft. Not so where the languages share the status: a translation then keeps that of its entry. */
export function emptyIsDraft({ workflow, translatable, fields }: Pick<AdminCollection, 'workflow' | 'translatable' | 'fields'>): boolean {
  return workflow !== undefined && (translatable !== true || fields?.[workflow.field]?.localized === true)
}

/** Says that `n` restored entries need a look, and why; `asDrafts` where empty required fields made them drafts. */
export function noteText(t: Translate, note: keyof RestoreNotes, n: number, asDrafts: boolean): string {
  if (note === 'unoffered') return countMessage(t, 'trash.problems.unofferedEntry', n)
  return countMessage(t, asDrafts ? 'trash.problems.emptyDraft' : 'trash.problems.empty', n)
}
