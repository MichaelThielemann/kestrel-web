import { flattenBlockTree } from './block-flatten'

/** One block whose alias differs between two versions of an entry; an empty text stands for no alias. */
export interface AliasChange {
  locale: string
  id: string
  before: string
  after: string
  /**
   * The type of the block and its 1-based place in the depth-first order of the later version, or of the earlier one for
   * a block of another language only that one holds. `null` for an id of another language that neither version holds, and
   * for blocks that cannot be told apart.
   */
  block: { type: string; position: number } | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function aliasesIn(maps: unknown, locale: string): Record<string, unknown> {
  const map = isRecord(maps) ? maps[locale] : undefined
  return isRecord(map) ? map : {}
}

const text = (alias: unknown): string => (typeof alias === 'string' ? alias : '')

/**
 * The blocks whose alias differs between two values of the `blockAliases` field (one map per language), those of the
 * compared `locale` first and in the order of the blocks. An alias that came or went with its block is no change, and a
 * version without the field has none to compare.
 */
export function diffBlockAliases(
  before: unknown,
  after: unknown,
  compared: { locale: string | undefined; blocksBefore: unknown; blocksAfter: unknown },
): AliasChange[] {
  if (before === undefined || after === undefined) return []
  const earlier = flattenBlockTree(compared.blocksBefore)
  const later = flattenBlockTree(compared.blocksAfter)
  const places = new Map(
    [...(earlier ?? []).entries(), ...(later ?? []).entries()].map(([index, block]) => [
      block.id,
      { type: block.type, position: index + 1 },
    ]),
  )
  const locales = [...new Set([before, after].flatMap((maps) => (isRecord(maps) ? Object.keys(maps) : [])))].sort(
    (a, b) => Number(b === compared.locale) - Number(a === compared.locale) || a.localeCompare(b),
  )

  return locales.flatMap((locale) => {
    const was = aliasesIn(before, locale)
    const now = aliasesIn(after, locale)
    const change = (id: string, block: AliasChange['block']): AliasChange[] =>
      text(was[id]) === text(now[id]) ? [] : [{ locale, id, before: text(was[id]), after: text(now[id]), block }]
    if (locale === compared.locale && earlier && later) {
      const types = new Map(earlier.map((block) => [block.id, block.type]))
      return later.flatMap((block, index) =>
        types.get(block.id) === block.type ? change(block.id, { type: block.type, position: index + 1 }) : [],
      )
    }
    return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap((id) =>
      change(id, locale === compared.locale ? null : (places.get(id) ?? null)),
    )
  })
}
