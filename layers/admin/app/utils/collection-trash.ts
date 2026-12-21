import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { TrashRefusal, TrashRestoreOutcome } from '../actions/collectionTrash'
import type { Translate } from '../actions/types'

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

/** A row that was not written back, in words an editor can act on. */
export interface TrashProblem { id: string, name: string, text: string, lines: string[] }

function refusalText(t: Translate, refusal: TrashRefusal, outcome: TrashRestoreOutcome): string {
  switch (refusal) {
    case 'path': return outcome.path === undefined ? t('trash.refusal.pathUnknown') : t('trash.refusal.path', { path: outcome.path })
    case 'unique': return t('trash.refusal.unique')
    case 'exists': return t('trash.refusal.exists')
    case 'stale': return t('trash.refusal.stale')
    case 'gone': return t('trash.refusal.gone')
    case 'references': return t('trash.refusal.references')
    default: return outcome.message === undefined || outcome.message === '' ? t('trash.refusal.other') : t('trash.refusal.otherWith', { message: outcome.message })
  }
}

/** The rows of a restore run that did not fully come back: refused ones, and restored ones whose translations stayed in the trash. */
export function trashProblems(t: Translate, outcomes: readonly TrashRestoreOutcome[], nameOf: (id: string) => string): TrashProblem[] {
  const problems: TrashProblem[] = []
  for (const outcome of outcomes) {
    if (!outcome.restored && outcome.refusal !== undefined) {
      problems.push({ id: outcome.id, name: nameOf(outcome.id), text: refusalText(t, outcome.refusal, outcome), lines: outcome.lines })
    } else if (outcome.kept.length > 0) {
      problems.push({ id: outcome.id, name: nameOf(outcome.id), text: t('trash.keptTranslations', { locales: outcome.kept.map((entry) => entry.locale.toUpperCase()).join(', ') }), lines: [] })
    }
  }
  return problems
}

/** How many of the rows came back at all. */
export function restoredCount(outcomes: readonly TrashRestoreOutcome[]): number {
  return outcomes.filter((outcome) => outcome.restored).length
}
