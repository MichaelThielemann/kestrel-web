import type { BlockError, BodyError } from '../utils/edit-form'
import { blockPlace, rowPlace } from '../utils/gap-marks'
import { placeName, SHOWN, type MarkedPlace } from '../utils/gap-places'
import type { LostPlace } from '../utils/row-errors'
import { humanizeSchemaMessage, schemaMessageProblem } from '../utils/schema-messages'
import type { EditFormPort, Translate } from './types'

/** Whether `field` is a repeater of the form. */
export const isList = (form: EditFormPort, field: string): boolean =>
  form.gapSchema?.().fields[field]?.type === 'repeater'

/** `rowPlace` for a path into the rows of the form's repeater `field`. */
export const placeIn = (form: EditFormPort, field: string, path: readonly string[]): string[] | null =>
  rowPlace(form.gapSchema?.().fields ?? {}, field, path)

/** `blockPlace` for the blocks of the form. */
export const blockMark = (
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  error: BodyError,
): BlockError | null => blockPlace(t, lang, form.gapSchema?.().blocks ?? [], form.blocks(), error)

/** Whether the form's repeater `field` holds a row at `index`, as far as its values are known. */
export function hasRow(form: EditFormPort, field: string, index: number): boolean {
  const rows = form.values?.()[field]
  return !Array.isArray(rows) || index < rows.length
}

/** Places of a refused write the form marks nothing for, in its words. */
export interface LostPlaces {
  /** Every place with what is wrong there: in the server's words where the admin has them, else as far as the form can say it. */
  places: MarkedPlace[]
  /** Whether the answer gives rows of the form without the list they are in. */
  unlisted: boolean
  /** What is wrong at the places the server says it of in words the admin has. */
  causes: string[]
  /** What `places` leave out of the server's text: its path to a place the form has no words for, and a message without words. */
  unsaid: string[]
}

/** The places `lost` by the names the form has for the way to them, as far as it goes there. */
export function lostPlaces(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  lost: readonly LostPlace[],
): LostPlaces {
  const holds = (field: string, path: readonly string[]): boolean => {
    if (path.length === 0) return form.fieldKeys().includes(field)
    if (field === form.blocksField())
      return blockMark(t, lang, form, { pointer: `/${path.join('/')}`, message: '', worded: true }) !== null
    return isList(form, field) && placeIn(form, field, path) !== null
  }
  const nameOf = (path: readonly string[]) =>
    placeName(
      `/${path.join('/')}`,
      form.values?.() ?? null,
      form.gapSchema?.() ?? { fields: {}, blocks: [] },
      lang ?? 'en',
      t,
    )
  const beyond = (path: readonly string[]) =>
    path.length > 0 ? t('editor.refusedPlace.beyond', { place: nameOf(path) }) : t('editor.refusedPlace.unknown')

  const known = (field: string, path: readonly string[]): string => {
    if (holds(field, path)) return nameOf([field, ...path])
    const rowAt = path.findLastIndex((part, at) => /^\d+$/.test(part) && holds(field, path.slice(0, at + 1)))
    return beyond(holds(field, []) ? [field, ...path.slice(0, rowAt + 1)] : [])
  }
  const possible = (lists: readonly string[], path: readonly string[]): string => {
    if (lists.length === 0) return beyond(path.slice(0, 1))
    return lists.length > SHOWN
      ? nameOf(path)
      : new Intl.ListFormat(lang ?? 'en', { type: 'disjunction' }).format(
          lists.map((field) => nameOf([field, ...path])),
        )
  }

  const wordless = (field: string | undefined, path: readonly string[]): string => {
    const [row = ''] = path
    if (field !== undefined && isList(form, field) && /^\d+$/.test(row) && !hasRow(form, field, Number(row)))
      return t('editor.refusedPlace.rowGone')
    return t(/^\d+$/.test(path.at(-1) ?? '') ? 'validation.rowRefused' : 'validation.refused')
  }

  const found = lost.map(({ field, path, message, worded }) => {
    const lists =
      field === undefined
        ? form
            .fieldKeys()
            .filter((name) => isList(form, name) && holds(name, path) && hasRow(form, name, Number(path[0])))
        : []
    const unlisted = lists.length > 0
    const said = worded === true || schemaMessageProblem(message) !== null
    const raw =
      field === undefined && path.length === 1
        ? `Row ${Number(path[0]) + 1}`
        : `/${[field ?? [], path].flat().join('/')}`
    return {
      label: field === undefined ? possible(lists, path) : known(field, path),
      cause: worded === true ? message : said ? humanizeSchemaMessage(t, lang, message) : wordless(field, path),
      said,
      unlisted,
      unsaid: said ? (unlisted ? [] : [raw]) : [`${raw}: ${message}`],
    }
  })
  return {
    places: found.map(({ label, cause }) => ({ label, cause })),
    unlisted: found.some((place) => place.unlisted),
    causes: found.flatMap(({ said, cause }) => (said ? [cause] : [])),
    unsaid: found.flatMap(({ unsaid }) => unsaid),
  }
}
