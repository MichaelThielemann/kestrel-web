import { titleText } from '#kestrel-core/app/utils/title-text'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { AdminTransition, Workflow } from '#kestrel-admin/types/kestrel'
import type { TrashRefusal, TrashRefused, TrashRestoreOutcome } from '../actions/collectionTrash'
import type { Translate } from '../actions/types'
import type { ProgressRowStatus, ProgressRowTone } from './progress-row'
import type { ResultPart } from './bulk-result'
import { compactText, fixOf, messageOf, partsOf, technicalOf, withMessage, type DisplayText } from './display-text'
import { recordTitle } from './record-title'
import type { RecordRef } from './referrer-label'

const NAME_FIELDS = ['title', 'name', 'slug', 'label', 'headline']

/** What a row is called: the name its editor showed, else its title, name or slug as it was, else the first plain text it held; `fallback` for an entry that held none. */
export function trashName(
  item: Pick<CollectionTrashItem, 'fields'>,
  fallback: string,
  fields: Record<string, { type: string }> = {},
): string {
  const own = recordTitle(fields, item.fields)
  if (own !== '') return own
  for (const key of NAME_FIELDS) {
    const value = titleText(item.fields[key]).trim()
    if (value !== '') return value
  }
  for (const field of Object.values(item.fields)) {
    const value = titleText(field).trim()
    if (value !== '') return value
  }
  return fallback
}

/** The languages a row brings back: its own and those of the translation entries that belong to a deleted document, in capitals. */
export function trashLocales(item: Pick<CollectionTrashItem, 'locale' | 'translations'>): string[] {
  const all = [item.locale, ...item.translations.map((entry) => entry.locale)]
  return all.filter((locale): locale is string => locale !== null).map((locale) => locale.toUpperCase())
}

/** The workflow status a row held when it was deleted, or `undefined` for a row that held none: a translation that did not carry the field, or a collection without a workflow. A document without a stored status was a draft. */
export function trashStatus(
  item: Pick<CollectionTrashItem, 'kind' | 'fields'>,
  workflow: Workflow | undefined,
): string | undefined {
  if (workflow === undefined) return undefined
  const value = item.fields[workflow.field]
  if (typeof value === 'string' && value !== '') return value
  return item.kind === 'document' ? workflow.draft : undefined
}

/** A row that was not written back, in words an editor can act on; `refs` is the entry that now holds the public path or the unique value of a refused row, under `refsLabel`. A row that came back without some of its translations has them as `parts`. */
export interface TrashProblem extends Pick<ResultPart, 'refs' | 'refsLabel'> {
  id: string
  name: string
  text: DisplayText
  lines: string[]
  fix?: string
  parts?: readonly ResultPart[]
  server?: boolean
  named?: boolean
}

/** One row of a trash dialog's list; `more` counts what `refs` leaves out. */
export interface TrashListRow extends Pick<ResultPart, 'refs' | 'refsLabel'> {
  id: string
  name: string
  meta?: string
  more?: string
  message?: DisplayText
  status?: ProgressRowStatus
  tone?: ProgressRowTone
  parts?: readonly ResultPart[]
}

type Refused = Pick<TrashRestoreOutcome, 'kind' | 'path' | 'field' | 'message' | 'named' | 'lines' | 'fix'>

function refusalKey(refusal: Exclude<TrashRefusal, 'other'>, { path, field, kind }: Refused) {
  if (refusal === 'unique') return field === undefined ? 'unique' : 'uniqueField'
  if (refusal === 'path') return path === undefined ? 'pathUnknown' : 'path'
  if (refusal === 'gone') return kind === 'document' ? 'left' : 'gone'
  return refusal
}

function refusalText(t: Translate, refusal: TrashRefusal, outcome: Refused): DisplayText {
  if (refusal === 'other')
    return outcome.message === undefined || outcome.message === '' ? t('trash.refusal.other') : outcome.message
  const key = refusalKey(refusal, outcome)
  const names = { path: outcome.path ?? '', field: outcome.field ?? '' }
  return { message: t(`trash.refusal.${key}`, names), fix: t(`trash.refusal.${key}.fix`, names) }
}

function refusedSentence(t: Translate, refusal: TrashRefusal, outcome: Refused): DisplayText {
  const { message, named } = outcome
  if (refusal === 'other' && !named) return refusalText(t, refusal, outcome)
  const said = refusal === 'other' ? '' : refusalText(t, refusal, outcome)
  const technical = technicalOf(message ?? '')
  const unsaid = typeof message !== 'string' && message?.unworded !== undefined
  const fix = refusal === 'other' ? (unsaid ? fixOf(message ?? '') : undefined) : fixOf(said)
  return compactText({
    message: messageOf(said),
    ...(technical.length ? { technical } : {}),
    ...(fix === undefined ? {} : { fix }),
    ...(unsaid ? { unworded: 'part' } : {}),
  })
}

/** A problem as one text: its sentence, the lines that name what is wrong, and what to do. */
export function problemText({ text, lines, fix: more }: Pick<TrashProblem, 'text' | 'lines' | 'fix'>): DisplayText {
  const fix = [fixOf(text), more].filter(Boolean).join(' ')
  return compactText({ ...partsOf(text), ...(lines.length ? { lines } : {}), ...(fix ? { fix } : {}) })
}

/** Why a row or one of its translations was not written back, as one text. */
export const refusedText = (t: Translate, refusal: TrashRefusal, refused: Refused): DisplayText =>
  problemText({
    text: refusedSentence(t, refusal, refused),
    lines: refused.lines,
    ...(refused.fix === undefined ? {} : { fix: refused.fix }),
  })

/** The document `id` of a collection, to name and to link, with a `locale` in that language. */
export const documentRef = (collection: string, id: string, locale?: string | null): RecordRef => ({
  type: collection,
  id,
  fields: [],
  ...(locale === undefined || locale === null ? {} : { locale, locales: [locale] }),
})

const holderLabel = (t: Translate, refusal: TrashRefusal): string =>
  t(refusal === 'unique' ? 'trash.refusal.valueHolderLabel' : 'trash.refusal.holderLabel')

/** The entry in the way of a refused restore, as a result lists it; empty where the answer names none. */
export const holderRefs = (
  t: Translate,
  { refusal, heldBy }: Pick<TrashRefused, 'refusal' | 'heldBy'>,
): Pick<ResultPart, 'refs' | 'refsLabel'> =>
  heldBy === undefined ? {} : { refs: [heldBy], refsLabel: holderLabel(t, refusal) }

function onOneLine(text: DisplayText): DisplayText {
  const { lines = [], ...rest } = partsOf(text)
  const [only] = lines
  return rest.message === '' && only !== undefined && lines.length === 1 ? { ...rest, message: only } : text
}

/** A translation that stayed in the trash, under its language; `reason` is why. */
export const keptPart = (
  { id, locale }: { id: string; locale: string | null },
  { reason, ...holder }: Omit<ResultPart, 'id'>,
): ResultPart => ({
  id,
  reason: withMessage(onOneLine(reason), (message) =>
    locale === null ? message : `${locale.toUpperCase()}: ${message}`.trimEnd(),
  ),
  ...holder,
})

/** The rows of a restore run that did not fully come back: refused ones, and restored ones whose translations stayed in the trash. */
export function trashProblems(
  t: Translate,
  outcomes: readonly TrashRestoreOutcome[],
  nameOf: (id: string) => string,
): TrashProblem[] {
  const problems: TrashProblem[] = []
  for (const outcome of outcomes) {
    if (!outcome.restored && outcome.refusal !== undefined) {
      problems.push({
        id: outcome.id,
        name: nameOf(outcome.id),
        text: refusedSentence(t, outcome.refusal, outcome),
        lines: outcome.lines,
        ...(outcome.fix === undefined ? {} : { fix: outcome.fix }),
        ...(outcome.refusal === 'other' ? { server: true } : {}),
        ...(outcome.named ? { named: true } : {}),
        ...holderRefs(t, { ...outcome, refusal: outcome.refusal }),
      })
    } else if (outcome.kept.length > 0) {
      const parts = outcome.kept.map((entry) =>
        keptPart(entry, {
          reason: refusedText(t, entry.refusal, { ...entry, kind: 'translation' }),
          ...holderRefs(t, entry),
        }),
      )
      problems.push({ id: outcome.id, name: nameOf(outcome.id), text: t('trash.keptReasons'), lines: [], parts })
    }
  }
  return problems
}

/** How many of the rows came back at all. */
export function restoredCount(outcomes: readonly TrashRestoreOutcome[]): number {
  return outcomes.filter((outcome) => outcome.restored).length
}

/** How many of the restored rows were live and came back in another state. */
export function offlineCount(outcomes: readonly TrashRestoreOutcome[]): number {
  return outcomes.filter((outcome) => outcome.restored && outcome.offline === true).length
}

/** How many of the restored rows were live and came back live. */
export function liveCount(outcomes: readonly TrashRestoreOutcome[]): number {
  return outcomes.filter((outcome) => outcome.restored && outcome.live === true).length
}

/** What a live entry comes back as for the caller: `live` or `draft` when the served transitions say whether the caller may step into the live state, `unknown` when they do not name such a step. */
export type TrashComesBack = 'live' | 'draft' | 'unknown'

export function trashComesBack(
  transitions: readonly Pick<AdminTransition, 'to' | 'run'>[] | undefined,
  workflow: Workflow | undefined,
): TrashComesBack {
  if (transitions === undefined || workflow === undefined) return 'live'
  const intoLive = transitions.filter((transition) => transition.to === workflow.live)
  if (intoLive.length === 0) return 'unknown'
  return intoLive.some((transition) => transition.run !== undefined) ? 'live' : 'draft'
}
