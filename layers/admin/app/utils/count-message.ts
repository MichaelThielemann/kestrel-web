import type { Translate } from '../actions/types'

/** A message chosen by a count: `key` for one, `${key}Plural` for any other number, both with `{n}`. */
export function countMessage(t: Translate, key: string, n: number): string {
  return n === 1 ? t(key, { n }) : t(`${key}Plural`, { n })
}
