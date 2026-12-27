import {
  gapGroups,
  gapList,
  gapPlaces,
  placeLines,
  type GapDocument,
  type GapGroup,
  type GapSchema,
  type ListedPlaces,
  type PlaceLink,
} from './gap-places'
import type { FailureParts } from './display-text'
import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'

/** What a refused write was: it decides what did not happen and what stays as it was. */
export interface RefusedWrite {
  /** Left out where the heading of the notice already says it. */
  lead?: 'editor.notSaved' | 'editor.notPublished' | 'editor.notApplied'
  /** Whether a version of the entry is online and stays so. */
  online: boolean
}

/** The places a reader can fill, as JSON Pointers, for a refusal the reader can also resolve by removing a row or hiding a block. */
export interface RefusedPlaces {
  paths: readonly string[]
  blocksField?: string
  /** One entry for every place that can only be filled in another language. */
  elsewhere?: { locale: string }[]
}

function fixOf(t: Translate, refused: RefusedPlaces | undefined, links: readonly PlaceLink[]): string {
  const elsewhere = refused?.elsewhere ?? []
  if (!elsewhere.length) return hereFix(t, refused, links)
  const locales = [...new Set(elsewhere.map((place) => place.locale.toUpperCase()))].join(', ')
  const open = t(elsewhere.length === 1 ? 'gaps.fix.elsewhere_one' : 'gaps.fix.elsewhere', { locales })
  return elsewhere.length === refused?.paths.length ? open : `${hereFix(t, refused, links)} ${open}`
}

function hereFix(t: Translate, refused: RefusedPlaces | undefined, links: readonly PlaceLink[]): string {
  const fields = [...new Set(links.flatMap((link) => link.hiddenBy ?? []))].join(', ')
  if (!fields) return fillFix(t, refused)
  const show = t('gaps.fix.hidden', { fields })
  const onlyHidden = links.length === refused?.paths.length && links.every((link) => link.hiddenBy !== undefined)
  return onlyHidden ? show : `${fillFix(t, refused)} ${show}`
}

function fillFix(t: Translate, refused: RefusedPlaces | undefined): string {
  const one = refused?.paths.length === 1
  let row = false
  let block = false
  for (const path of refused?.paths ?? []) {
    const [name, ...rest] = path.split('/').slice(1)
    const inBlock = name === refused?.blocksField && rest.length > 0
    block ||= inBlock
    const fields = inBlock ? rest.slice(rest.lastIndexOf('props') + 1) : rest
    row ||= fields.some((segment) => Number.isInteger(Number(segment)))
  }
  if (row && block) return t(one ? 'gaps.fix.both_one' : 'gaps.fix.both')
  if (row) return t(one ? 'gaps.fix.row_one' : 'gaps.fix.row')
  if (block) return t(one ? 'gaps.fix.block_one' : 'gaps.fix.block')
  return t(one ? 'gaps.fix.fields_one' : 'reason.content.incomplete.fix')
}

/** The notice of a write refused for empty required fields, with `places` in its sentence or listed below it; without any, that one would be empty. */
export function incompleteNotice(
  t: Translate,
  write: RefusedWrite,
  places: string | ListedPlaces,
  refused?: RefusedPlaces,
): FailureParts & { fix: string } {
  const kept: CatalogKey[] = [
    ...(write.lead === 'editor.notApplied' ? ['gaps.copyKept' as const] : []),
    ...(write.online ? ['gaps.previousOnline' as const] : []),
  ]
  const lead = write.lead ? [t(write.lead)] : []
  const one = refused?.paths.length === 1
  if (typeof places !== 'string' && places.lines.length > 0) {
    const cause = t(one ? 'gaps.emptyList_one' : 'gaps.emptyList')
    return {
      message: [...lead, ...kept.map((key) => t(key)), cause].join(' '),
      lines: placeLines(t, places),
      fix: fixOf(t, refused, places.links),
      places: places.links,
    }
  }
  const cause =
    typeof places === 'string' && places
      ? t(one ? 'gaps.empty_one' : 'gaps.empty', { places })
      : t('reason.content.incomplete')
  return { message: [...lead, cause, ...kept.map((key) => t(key))].join(' '), fix: fixOf(t, refused, []) }
}

function knownGroups(gaps: unknown, known: readonly string[]): GapGroup[] {
  return gapGroups(gaps).flatMap((group) => {
    const paths = group.paths.filter((path) => known.includes(path.split('/')[1] ?? ''))
    return paths.length ? [{ ...group, paths, total: group.total - (group.paths.length - paths.length) }] : []
  })
}

/** The places of `groups` that another language than `shown` holds on its own, so they cannot be filled where the editor is. */
export function placesElsewhere(
  groups: readonly GapGroup[],
  shown: string | undefined,
  fields: GapSchema['fields'],
): { locale: string }[] {
  return groups.flatMap(({ locale, paths }) => {
    if (locale === undefined || shown === undefined || locale === shown) return []
    return paths.filter((path) => fields[path.split('/')[1] ?? '']?.localized === true).map(() => ({ locale }))
  })
}

/** The places the `gaps` of an answer name, in the fields `known`; `document` is the one shown, in the language `shown`, or `null` where it is not known. */
export function answeredPlaces(
  gaps: unknown,
  known: readonly string[],
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
  shown?: string,
): string {
  const groups = knownGroups(gaps, known)
  return groups.length ? gapPlaces(groups, document, schema, lang, t, shown) : ''
}

/** The places `answeredPlaces` names, for a notice that lists them. */
export function answeredList(
  gaps: unknown,
  known: readonly string[],
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
  shown?: string,
): ListedPlaces {
  return gapList(knownGroups(gaps, known), document, schema, lang, t, shown)
}
