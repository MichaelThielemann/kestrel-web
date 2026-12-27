import type { HeldReference } from '#kestrel-core/held-references'
import type { Translate } from '../actions/types'
import { rowsName, type GapDocument, type GapSchema } from './gap-places'
import { acceptLabel } from './media-accept'

/** What is wrong with a file or an entry: its type is not taken, or it does not exist. */
export type Part = 'wrong' | 'file' | 'entry'

/** Something wrong at a place outside the blocks. */
export interface Problem {
  /** The JSON Pointer of the place. */
  pointer: string
  /** The place in the words of the admin. */
  where: string
  cause: string
  /** Whether the server refuses a save because of it. */
  stops: boolean
  part?: Part
  /** The files or entries it is about. */
  references?: readonly HeldReference[]
  /** The labels of the fields whose values hide the place. */
  hiddenBy?: readonly string[]
}

const typesOf = (t: Translate, { part, references }: Problem) =>
  part === 'wrong' ? acceptLabel(t, references?.[0]?.accept ?? []) : ''

/**
 * `problems` with those of one field put together, over all rows, that say the same: the place names how many rows there
 * are, and the cause how many files or entries.
 */
export function groupedProblems(
  problems: readonly Problem[],
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
): Problem[] {
  const groups = new Map<string, [Problem, ...Problem[]]>()
  for (const problem of problems) {
    const { pointer, part, cause, stops, hiddenBy = [] } = problem
    const key = JSON.stringify([
      pointer.replace(/\/\d+(?=\/|$)/g, '/*'),
      part ?? cause,
      typesOf(t, problem),
      stops,
      hiddenBy,
    ])
    const group = groups.get(key)
    if (group) group.push(problem)
    else groups.set(key, [problem])
  }
  return [...groups.values()].map((group): Problem => {
    const [first, ...others] = group
    const { part, hiddenBy = [] } = first
    const count = group.reduce((sum, { references = [] }) => sum + Math.max(1, references.length), 0)
    const name = rowsName([first.pointer, ...others.map(({ pointer }) => pointer)], document, schema, lang, t)
    return {
      ...first,
      where:
        others.length === 0
          ? first.where
          : hiddenBy.length === 0
            ? name
            : `${name} ${t('gaps.hiddenBy', { fields: hiddenBy.join(', ') })}`,
      cause:
        part === undefined || count === 1
          ? first.cause
          : t(`editor.unshown.cause.${part}`, { count, types: typesOf(t, first) }),
    }
  })
}
