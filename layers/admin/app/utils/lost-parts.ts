import type { Translate } from '../actions/types'
import { inFormOrder, type GapSchema } from './gap-places'
import type { Removal } from './questions'
import { joinedRows, type PlacedRemoval } from './removal-rows'
import { strayPlaces, type StrayTitle } from './stray-note'
import type { StrayValue } from './stray-values'
import type { DeletedParts, DeletedPlace } from './undeclared-consent'

/** Parts without a field and the document that holds them. */
export interface HeldParts {
  parts: readonly StrayValue[]
  document: Readonly<Record<string, unknown>>
}

/** Names the parts, each with its value, as the notice above the form names them, in the order of the form. */
export function lostRows(
  t: Translate,
  lang: string,
  held: readonly HeldParts[],
  schema: GapSchema,
  titleOf?: StrayTitle,
): Removal[] {
  const placed = held.flatMap(({ parts, document }) =>
    strayPlaces(t, lang, parts, document, schema, titleOf).map(({ holder, gone, place, items }) => ({
      pointer: holder,
      place,
      items: gone ? t('ask.removal.block') : items,
    })),
  )
  const rows = new Map<string, PlacedRemoval>()
  for (const row of placed) {
    const key = JSON.stringify([row.pointer, row.place])
    const same = rows.get(key)
    rows.set(key, same === undefined ? row : { ...same, items: `${same.items}, ${row.items}` })
  }
  return joinedRows(
    t,
    lang,
    inFormOrder([...rows.values()], ({ pointer }) => pointer, held[0]?.document ?? {}, schema, lang, t),
  )
}

/** What can be said of the parts the server counted. */
export interface NamedLoss {
  /** The parts by name, with the value where it is known. */
  named: readonly StrayValue[]
  /** How many go beside them. */
  more: number
  /** The fields, each by its JSON Pointer, that are too large to tell the parts without a field in them apart. */
  unread: readonly string[]
}

const within = (pointer: string, field: string): boolean => pointer === field || pointer.startsWith(`${field}/`)

/** `known` are the parts the admin finds itself, `strayOf` reads another one the server names from the stored content. */
export function namedLoss(
  { total, places = [] }: DeletedParts,
  known: readonly StrayValue[],
  strayOf: (place: DeletedPlace) => StrayValue,
): NamedLoss {
  const unread = places.filter(({ kind }) => kind === 'value').map(({ path }) => path)
  const isRead = ({ pointer }: StrayValue): boolean => !unread.some((field) => within(pointer, field))
  const paths = new Set(places.map(({ path }) => path))
  const counted = Math.max(0, total - unread.length)
  const read = known.filter(isRead)
  const found = read.length <= counted ? read : read.filter(({ pointer }) => paths.has(pointer))
  const told = places
    .filter(({ kind, path }) => kind !== 'value' && !found.some(({ pointer }) => pointer === path))
    .slice(0, Math.max(0, counted - found.length))
    .map(strayOf)
  return {
    named: [...known.filter((part) => !isRead(part)), ...found, ...told],
    more: Math.max(0, counted - found.length - told.length),
    unread,
  }
}
