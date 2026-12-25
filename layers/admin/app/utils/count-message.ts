import type { Translate } from '../actions/types'

/** A message chosen by a count: `key` for one, `${key}Plural` for any other number, both with `{n}`. */
export function countMessage(t: Translate, key: string, n: number): string {
  return n === 1 ? t(key, { n }) : t(`${key}Plural`, { n })
}

/** The words for what a count of `files` and `folders` stands for: `items` only where it holds both. */
export const bySort = <T>(files: number, folders: number, words: { files: T; folders: T; items: T }): T =>
  folders === 0 ? words.files : files === 0 ? words.folders : words.items
