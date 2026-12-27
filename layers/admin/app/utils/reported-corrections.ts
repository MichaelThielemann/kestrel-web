import { CORRECTION_CHANGES } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import type { TransferReportItem } from '#kestrel-admin/types/api'
import { accountFields, mediaFields, placeIn } from '../actions/steps/corrected'
import type { Translate } from '../actions/types'
import {
  correctionText,
  correctionsNotice,
  correctionsOf,
  type CorrectedPlace,
  type SaidCorrection,
  type SaidCorrections,
} from './corrections'
import { partsOf, type FailureParts } from './display-text'
import { placeName, type GapSchema } from './gap-places'
import { ruleAddressAt } from './redirect-hints'
import { redirectRuleList } from './redirect-rule-errors'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const CORRECTED: readonly string[] = ['corrected', 'corrected-more']

/** Whether a note of an import report says that a value was stored in another form than the file has it. */
export const isCorrectedNote = (note: { reason: string }): boolean => CORRECTED.includes(note.reason)

function countsLine(t: Translate, counts: unknown): string[] {
  if (!isRecord(counts)) return []
  const named = CORRECTION_CHANGES.flatMap((change) =>
    typeof counts[change] === 'number' ? [t(`corrections.count.${change}`, { n: counts[change] })] : [],
  )
  return named.length === 0 ? [] : [t('corrections.counts', { list: named.join(', ') })]
}

/** What an import corrected in the values of an entry, as a notice under `lead`: the first places, how many more there are, and with more than the report names one by one how often each change was made; `null` without one. */
export function importedCorrections(
  t: Translate,
  lang: string,
  { area, collection, notes }: Pick<TransferReportItem, 'area' | 'collection' | 'notes'>,
  schema: GapSchema,
  lead = t('corrections.importLead'),
): FailureParts | null {
  const more: unknown = notes.findLast(({ reason }) => reason === 'corrected-more')
  const named = notes.filter(({ reason }) => reason === 'corrected')
  const total = isRecord(more) && typeof more.total === 'number' ? more.total : named.length
  const corrections = correctionsOf({ _corrected: { corrections: named, total } })
  if (corrections === null) return null
  const fields = area === 'users' ? accountFields(t) : area === 'content' ? null : mediaFields(t)
  const placeOf = ({ path }: SaidCorrection): CorrectedPlace => {
    if (fields !== null) return placeIn(fields, path)
    const label = placeName(path, null, schema, lang, t)
    const address = collection === 'redirects' ? ruleAddressAt(redirectRuleList(schema.fields), path) : null
    return address === null ? { label } : { label, kind: address.field }
  }
  const notice = partsOf(correctionsNotice(t, lang, corrections, placeOf, lead))
  return { ...notice, lines: [...(notice.lines ?? []), ...countsLine(t, isRecord(more) ? more.counts : undefined)] }
}

/** The entries of a job that were stored with a corrected value, one page of them; `documentId` where `id` is not the document. */
export interface CorrectedEntries {
  items: readonly { id: string; documentId?: string; corrections: SaidCorrections }[]
  /** How many entries there are, with those of the other pages. */
  total: number
}

/** What a job corrected in the entries it wrote, from its detail. */
export function correctedEntriesOf(detail: unknown): CorrectedEntries {
  const said = isRecord(detail) ? detail.corrected : undefined
  if (!isRecord(said) || !Array.isArray(said.items)) return { items: [], total: 0 }
  const items = said.items.flatMap((item: unknown) => {
    const corrections = correctionsOf(item)
    if (corrections === null || !isRecord(item) || typeof item.id !== 'string') return []
    return [
      { id: item.id, ...(typeof item.documentId === 'string' ? { documentId: item.documentId } : {}), corrections },
    ]
  })
  return { items, total: typeof said.total === 'number' ? said.total : items.length }
}

/** `entries` as one notice that names the entry, its language and the field of each correction; corrections of entries without a known name that read alike say how many entries they stand for. Where the notice is `linked` to the entries, it names none when all of them read alike. */
export function restoredCorrections(
  t: Translate,
  lang: string,
  entries: CorrectedEntries['items'],
  nameOf: (id: string) => string | undefined,
  schema: GapSchema,
  lead = t('corrections.restoreLead'),
  linked = false,
): FailureParts | null {
  const entryOf = new Map<SaidCorrection, string>(
    entries.flatMap(({ id, corrections }) => corrections.corrections.map((correction) => [correction, id] as const)),
  )
  if (entryOf.size === 0) return null
  const labelOf = ({ path, locale }: SaidCorrection, n = 1) => {
    const about = [
      ...(locale === undefined ? [] : [locale.toUpperCase()]),
      ...(n > 1 ? [t('corrections.entries', { n })] : []),
    ]
    return `${placeName(path, null, schema, lang, t)}${about.length === 0 ? '' : ` (${about.join(', ')})`}`
  }
  const alike = (correction: SaidCorrection) => `${labelOf(correction)}: ${correctionText(t, lang, correction) ?? ''}`
  const same = linked && new Set([...entryOf.keys()].map(alike)).size === 1
  const known = (id: string) => (same ? undefined : nameOf(id))
  const unnamed = new Map<string, Set<string>>()
  for (const [correction, id] of entryOf)
    if (known(id) === undefined) unnamed.set(alike(correction), (unnamed.get(alike(correction)) ?? new Set()).add(id))
  const all: SaidCorrections = {
    corrections: [...entryOf.keys()],
    total: entries.reduce((sum, { corrections }) => sum + corrections.total, 0),
  }
  return partsOf(
    correctionsNotice(
      t,
      lang,
      all,
      (correction) => {
        const name = known(entryOf.get(correction) ?? '')
        return {
          label:
            name === undefined
              ? labelOf(correction, unnamed.get(alike(correction))?.size)
              : `${name} › ${labelOf(correction)}`,
        }
      },
      lead,
    ),
  )
}
