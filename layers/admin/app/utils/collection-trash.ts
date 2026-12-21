import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { TrashRefusal, TrashRestoreOutcome } from '../actions/collectionTrash'
import type { Translate } from '../actions/types'
import type { ProgressRowStatus, ProgressRowTone } from './progress-row'

const NAME_FIELDS = ['title', 'name', 'slug', 'label', 'headline']

/** What a row is called: its title, name or slug as it was, else the first plain text it held; `fallback` for an entry that held none. */
export function trashName(item: Pick<CollectionTrashItem, 'fields'>, fallback: string): string {
  for (const key of NAME_FIELDS) {
    const value = item.fields[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  for (const value of Object.values(item.fields)) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return fallback
}

/** The languages a row brings back: its own and those of the translation entries that belong to a deleted document, in capitals. */
export function trashLocales(item: Pick<CollectionTrashItem, 'locale' | 'translations'>): string[] {
  const all = [item.locale, ...item.translations.map((entry) => entry.locale)]
  return all.filter((locale): locale is string => locale !== null).map((locale) => locale.toUpperCase())
}

/** The workflow status a row held when it was deleted, or `undefined` for a row that held none: a translation that did not carry the field, or a collection without a workflow. A document without a stored status was a draft. */
export function trashStatus(item: Pick<CollectionTrashItem, 'kind' | 'fields'>, workflow: Workflow | undefined): string | undefined {
  if (workflow === undefined) return undefined
  const value = item.fields[workflow.field]
  if (typeof value === 'string' && value !== '') return value
  return item.kind === 'document' ? workflow.draft : undefined
}

/** The rows of `items` named by `ids` that were live and come back live. */
export function liveTrashRows<T extends Pick<CollectionTrashItem, 'id' | 'kind' | 'fields'>>(items: readonly T[], ids: readonly string[], workflow: Workflow | undefined): T[] {
  if (workflow === undefined) return []
  return items.filter((item) => ids.includes(item.id) && item.kind === 'document' && trashStatus(item, workflow) === workflow.live)
}

/** A row that was not written back, in words an editor can act on; `holder` is the entry that now holds the public path of a refused row. */
export interface TrashProblem { id: string, name: string, text: string, lines: string[], holder?: { name: string, to: string }, partial?: boolean }

/** One row of a trash dialog's list. */
export interface TrashListRow { id: string, name: string, meta?: string, message?: string, lines?: readonly string[], status?: ProgressRowStatus, tone?: ProgressRowTone, holder?: { name: string, to: string } }

function refusalText(t: Translate, refusal: TrashRefusal, outcome: TrashRestoreOutcome): string {
  switch (refusal) {
    case 'path': return outcome.path === undefined ? t('trash.refusal.pathUnknown') : t('trash.refusal.path', { path: outcome.path })
    case 'unique': return t('trash.refusal.unique')
    case 'exists': return t('trash.refusal.exists')
    case 'confirm': return t('trash.refusal.confirm')
    case 'stale': return t('trash.refusal.stale')
    case 'gone': return t('trash.refusal.gone')
    case 'references': return t('trash.refusal.references')
    default: return outcome.message === undefined || outcome.message === '' ? t('trash.refusal.other') : outcome.message
  }
}

/** The rows of a restore run that did not fully come back: refused ones, and restored ones whose translations stayed in the trash. */
export function trashProblems(t: Translate, outcomes: readonly TrashRestoreOutcome[], nameOf: (id: string) => string, holderPath: (id: string) => string): TrashProblem[] {
  const problems: TrashProblem[] = []
  for (const outcome of outcomes) {
    if (!outcome.restored && outcome.refusal !== undefined) {
      const holder = outcome.holder === undefined ? {} : { holder: { name: outcome.holder.name, to: holderPath(outcome.holder.id) } }
      problems.push({ id: outcome.id, name: nameOf(outcome.id), text: refusalText(t, outcome.refusal, outcome), lines: outcome.lines, ...holder })
    } else if (outcome.kept.length > 0) {
      problems.push({ id: outcome.id, name: nameOf(outcome.id), text: t('trash.keptTranslations', { locales: outcome.kept.map((entry) => entry.locale.toUpperCase()).join(', ') }), lines: [], partial: true })
    }
  }
  return problems
}

/** How many of the rows came back at all. */
export function restoredCount(outcomes: readonly TrashRestoreOutcome[]): number {
  return outcomes.filter((outcome) => outcome.restored).length
}
