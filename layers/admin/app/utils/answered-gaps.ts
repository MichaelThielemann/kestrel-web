import type { Document } from '#kestrel-admin/types/api'
import { gapGroups, type GapGroup } from './gap-places'

const gapsOf = (held: unknown): unknown =>
  typeof held === 'object' && held !== null && 'gaps' in held ? held.gaps : undefined

/** The fields that hold values their choices do not offer, as the answer of a restore names them; a field that holds a list is named once and not per value. */
export function unofferedGroups(answer: Document): GapGroup[] {
  return gapGroups(gapsOf(answer._unoffered)).map((group) => {
    const paths = [...new Set(group.paths.map((path) => path.replace(/\/\d+$/, '')))]
    return { ...group, paths, total: group.total - (group.paths.length - paths.length) }
  })
}

const isPlace = (place: unknown): place is { path: string } =>
  typeof place === 'object' && place !== null && 'path' in place && typeof place.path === 'string'

/** What came back although there is no field for it any more, as the answer of a restore names it. */
export function undeclaredGroups(answer: Document): GapGroup[] {
  const held = answer._undeclared
  if (typeof held !== 'object' || held === null || !('places' in held) || !Array.isArray(held.places)) return []
  return gapGroups([{ ...held, paths: held.places.filter(isPlace).map(({ path }) => path) }])
}

/** Puts `groups` of the `answer` for the language `locale` into `known`, by language, each with the document its pointers lead into. */
export function noteGroups(
  known: Map<string, GapGroup>,
  groups: readonly GapGroup[],
  answer: Document,
  locale: string | null,
): void {
  for (const group of groups) {
    const held = group.locale === (locale ?? undefined) ? answer : (known.get(group.locale ?? '')?.document ?? answer)
    known.set(group.locale ?? '', { ...group, document: held })
  }
}
