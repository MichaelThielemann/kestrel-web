import { gapGroups, gapPlaces, type GapGroup, type GapSchema } from './gap-places'
import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'

/** What a refused write was: it decides what did not happen and what stays as it was. */
export interface RefusedWrite {
  lead: 'editor.notSaved' | 'editor.notPublished' | 'editor.notApplied' | 'editor.notRestored'
  /** Whether a version of the entry is online and stays so. */
  online: boolean
}

/** The notice of a write refused for empty required fields; without `places`, that one would be empty. */
export function incompleteNotice(t: Translate, write: RefusedWrite, places: string): { message: string, fix: string } {
  const kept: CatalogKey[] = [
    ...(write.lead === 'editor.notApplied' ? ['gaps.copyKept' as const] : []),
    ...(write.online ? ['gaps.previousOnline' as const] : []),
  ]
  const cause = places ? t('gaps.empty', { places }) : t('reason.content.incomplete')
  return { message: [t(write.lead), cause, ...kept.map((key) => t(key))].join(' '), fix: t('reason.content.incomplete.fix') }
}

/** The places the `gaps` of an answer name, in the fields `known`; `document` is the one shown, in the language `shown`. */
export function answeredPlaces(gaps: unknown, known: readonly string[], document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate, shown?: string): string {
  const groups: GapGroup[] = gapGroups(gaps).flatMap((group) => {
    const paths = group.paths.filter((path) => known.includes(path.split('/')[1] ?? ''))
    const other = group.locale !== undefined && shown !== undefined && group.locale !== shown
    return paths.length ? [{ ...group, paths, total: group.total - (group.paths.length - paths.length), ...(other ? { document: {} } : {}) }] : []
  })
  return groups.length ? gapPlaces(groups, document, schema, lang, t, shown) : ''
}
