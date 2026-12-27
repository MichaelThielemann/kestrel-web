import type { BulkJobDetail } from '#kestrel-admin/types/api'
import type { ReplacedChoice } from '#kestrel-core/trash-restore'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { countMessage } from './count-message'
import type { FailureParts } from './display-text'
import type { RecordRef } from './referrer-label'

/** What there is to say about restored entries: a warning, or with the tone `info` something nobody has to act on; `refs` are the entries it is about. */
export interface RestoredNotice extends FailureParts {
  tone?: 'warning' | 'info'
  refs?: RecordRef[]
}

/** How many entries of a restore came back with empty required fields, how many with values their choices do not offer, how many with something there is no field for any more, and how many with a choice the site no longer has replaced by another one; the last two are missing where there is none. */
export interface RestoreNotes {
  incomplete: number
  unoffered: number
  undeclared?: number
  replaced?: number
}

/** Whether there is one of any. */
export const needsLook = ({ incomplete, unoffered, undeclared = 0, replaced = 0 }: RestoreNotes): boolean =>
  incomplete + unoffered + undeclared + replaced > 0

/** The document of such an entry, in the languages with such a place; none in a collection without languages. `choices` are those that were replaced. */
export interface NotedEntry {
  documentId: string
  locales: readonly string[]
  choices?: readonly ReplacedChoice[]
}

type Noted = Pick<BulkJobDetail, 'incomplete' | 'unoffered' | 'undeclared' | 'replaced'>

/** The notes in the order they are told in. */
export const NOTES = [
  'incomplete',
  'unoffered',
  'undeclared',
  'replaced',
] as const satisfies readonly (keyof RestoreNotes)[]

/** The counts in the answer of a job. */
export const restoreNotes = ({ incomplete, unoffered, undeclared, replaced }: Noted): RestoreNotes => ({
  incomplete: incomplete?.total ?? 0,
  unoffered: unoffered?.total ?? 0,
  ...(undeclared === undefined ? {} : { undeclared: undeclared.total }),
  ...(replaced === undefined ? {} : { replaced: replaced.total }),
})

/** The languages `places` are in, each once. */
export const localesIn = (places: readonly { locale?: string }[]): string[] => [
  ...new Set(places.flatMap(({ locale }) => (locale === undefined ? [] : [locale]))),
]

const entryOf = (documentId: string, { gaps }: { gaps: readonly { locale?: string }[] }): NotedEntry => ({
  documentId,
  locales: localesIn(gaps),
})

/** The entries on one page of the answer of a job. */
export const notedEntries = ({
  incomplete,
  unoffered,
  undeclared,
  replaced,
}: Noted): Record<keyof RestoreNotes, NotedEntry[]> => ({
  incomplete: (incomplete?.items ?? []).map((item) => entryOf(item.documentId, item._incomplete)),
  unoffered: (unoffered?.items ?? []).map((item) => entryOf(item.documentId, item._unoffered)),
  undeclared: (undeclared?.items ?? []).map((item) => ({
    documentId: item.documentId,
    locales: localesIn(item._undeclared.places),
  })),
  replaced: (replaced?.items ?? []).map((item) => ({
    documentId: item.documentId,
    locales: localesIn(item._replaced),
    choices: item._replaced,
  })),
})

/** Whether every entry of the collection that comes back with empty required fields is a draft. Not so where the languages share the status: a translation then keeps that of its entry. */
export function emptyIsDraft({
  workflow,
  translatable,
  fields,
}: Pick<AdminCollection, 'workflow' | 'translatable' | 'fields'>): boolean {
  return workflow !== undefined && (translatable !== true || fields?.[workflow.field]?.localized === true)
}

/** Says that `n` restored entries need a look, and why; `asDrafts` where empty required fields made them drafts. */
export function noteText(t: Translate, note: keyof RestoreNotes, n: number, asDrafts: boolean): string {
  if (note === 'replaced') return countMessage(t, 'trash.problems.replacedEntry', n)
  if (note === 'unoffered') return countMessage(t, 'trash.problems.unofferedEntry', n)
  if (note === 'undeclared') return countMessage(t, 'trash.problems.undeclaredEntry', n)
  return countMessage(t, asDrafts ? 'trash.problems.emptyDraft' : 'trash.problems.empty', n)
}
