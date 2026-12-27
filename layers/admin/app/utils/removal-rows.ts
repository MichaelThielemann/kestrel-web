import type { Translate } from '../actions/types'
import type { Removal } from './questions'

/** A removal and the JSON Pointer of the field or the row it is in. */
export interface PlacedRemoval extends Removal {
  pointer: string
}

const MOST_LINES = 8
const ROW = /^(.*)\/(\d+)((?:\/[^/]+)?)$/
const BETWEEN = ' › '

function rangesOf(t: Translate, lang: string, rows: readonly number[]): string {
  const ranges: { from: number; to: number }[] = []
  for (const row of [...rows].sort((a, b) => a - b)) {
    const last = ranges.at(-1)
    if (last?.to === row - 1) last.to = row
    else ranges.push({ from: row, to: row })
  }
  return new Intl.ListFormat(lang, { type: 'conjunction' }).format(
    ranges.map(({ from, to }) => (from === to ? String(from) : t('ask.removal.range', { from, to }))),
  )
}

/** `removals` with one line for the rows of a list in which the same goes from the same field, where those would fill more than a few lines. */
export function joinedRows(t: Translate, lang: string, removals: readonly PlacedRemoval[]): Removal[] {
  const rowOf = ({ pointer, place, items, effect, keepsWords }: PlacedRemoval) => {
    const [, list = '', at = '', field = ''] = ROW.exec(pointer) ?? []
    const parts = place.split(BETWEEN)
    const label = parts.length - (field ? 2 : 1)
    const row = Number(at) + 1
    return at !== '' && parts[label] === t('gaps.row', { n: row })
      ? { key: JSON.stringify([list, field, items, effect, keepsWords]), row, parts, label }
      : null
  }
  const keyed = removals.map((removal) => ({ removal, own: rowOf(removal) }))
  return keyed.flatMap(({ removal, own }) => {
    const { pointer: _pointer, ...line } = removal
    const group = own ? keyed.filter((other) => other.own?.key === own.key) : []
    if (!own || group.length <= MOST_LINES) return [line]
    if (group[0]?.removal !== removal) return []
    const rows = t('ask.removal.rows', {
      rows: rangesOf(
        t,
        lang,
        group.flatMap((other) => other.own?.row ?? []),
      ),
    })
    return [
      {
        ...line,
        place: own.parts.map((part, at) => (at === own.label ? rows : part)).join(BETWEEN),
        items: t('ask.removal.each', { items: line.items }),
      },
    ]
  })
}
