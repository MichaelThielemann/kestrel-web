import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { gapPlaces } from './gap-places'
import { rowProblems, type RepeaterRowError } from './row-errors'

/** Whether a mark says that its required place is empty. */
export const isGapMessage = (t: Translate, message: string) =>
  message === t('validation.required') || message === t('validation.dateRangeBothEnds')

/** What a field says about a place marked before any save was refused: an empty one is required once the content goes live. */
export const quietText = (t: Translate, message: string) =>
  isGapMessage(t, message) ? t('validation.requiredLive') : message

function emptyText(pointers: string[], fields: Record<string, unknown>, t: Translate, lang: string): string {
  if (!pointers.length) return ''
  const schema = { fields: boundaryCast<Record<string, SerializedField>>(fields, 'json'), blocks: [] }
  return t(pointers.length === 1 ? 'gaps.empty_one' : 'gaps.empty', {
    places: gapPlaces([{ paths: pointers, total: pointers.length }], null, schema, lang, t),
  })
}

function emptyPointers(entry: string | RepeaterRowError | undefined, t: Translate, base = ''): string[] {
  if (typeof entry !== 'object') return []
  return Object.entries(entry.fields ?? {}).flatMap(([name, value]) => {
    const at = `${base}/${name}`
    if (typeof value === 'string') return isGapMessage(t, value) ? [at] : []
    return Object.entries(value.rows ?? {}).flatMap(([index, row]) => emptyPointers(row, t, `${at}/${index}`))
  })
}

/** The sentence that names the empty required fields of one repeater row; empty for a row without any. */
export function rowGapText(
  entry: string | RepeaterRowError | undefined,
  fields: Record<string, unknown>,
  t: Translate,
  lang: string,
): string {
  return emptyText(emptyPointers(entry, t), fields, t, lang)
}

/** What the mark of one repeater row says before any save was refused: its empty required fields by name, then every other problem in it once; empty for a row without any. */
export function quietRowText(
  entry: string | RepeaterRowError | undefined,
  fields: Record<string, unknown>,
  t: Translate,
  lang: string,
): string {
  const others =
    entry === undefined
      ? []
      : rowProblems('', { 0: entry })
          .map(({ cause }) => cause)
          .filter((cause) => !isGapMessage(t, cause))
  return [rowGapText(entry, fields, t, lang), ...new Set(others)].filter(Boolean).join(' ')
}

/** What the mark of a block says: `name` names its empty required fields, `lines` hold that and every other problem once. */
export function blockMarkTexts(
  marks: readonly { field?: string; message: string; path?: string[] }[],
  fields: Record<string, unknown>,
  t: Translate,
  lang: string,
): { name: string | undefined; lines: string[] } {
  const pointers: string[] = []
  const others = new Set<string>()
  for (const mark of marks) {
    if (mark.field !== undefined && isGapMessage(t, mark.message))
      pointers.push(['', mark.field, ...(mark.path ?? [])].join('/'))
    else others.add(mark.message)
  }
  const name = emptyText(pointers, fields, t, lang) || undefined
  return { name, lines: [...(name === undefined ? [] : [name]), ...others] }
}
