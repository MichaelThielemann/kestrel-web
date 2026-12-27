import { titleText } from '#kestrel-core/app/utils/title-text'
import { stringOrEmpty } from './list-cell'
import { titleOf } from './record-title'

/** What a list knows of an entry, kept of a chosen one while another page shows. */
export interface ListedEntry {
  name: string | undefined
  updatedAt: number | null
  state: string | undefined
  workingCopy: boolean
}

/** Reads a row of a list; `otherName` is the name of the entry in the primary language, for one without a name in the listed language. */
export function listedEntry(
  row: Record<string, unknown>,
  {
    titleKey,
    stateField,
    otherName,
  }: { titleKey: string | undefined; stateField: string | undefined; otherName: unknown },
): ListedEntry {
  const state = stateField === undefined ? undefined : row[stateField]
  return {
    name: titleOf(titleKey, row) || titleText(otherName) || stringOrEmpty(row.slug) || undefined,
    updatedAt: typeof row.updatedAt === 'number' ? row.updatedAt : null,
    state: typeof state === 'string' ? state : undefined,
    workingCopy: row._workingCopy === true,
  }
}
