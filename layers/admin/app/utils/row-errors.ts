import type { ApiErrorDetails, ApiSchemaProblem } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { schemaProblemsOf } from './schema-problems'
import { humanizeSchemaProblem, schemaMessageProblem } from './schema-messages'
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export interface FieldError {
  message?: string
  rows?: RowErrorMap
}

export interface RepeaterRowError {
  message?: string
  fields?: Record<string, string | FieldError>
}

export type RowErrorMap = Record<number, string | RepeaterRowError>

function rowOf(tree: RowErrorMap, index: number): RepeaterRowError {
  const existing = tree[index]
  const row: RepeaterRowError = typeof existing === 'string' ? { message: existing } : (existing ?? {})
  tree[index] = row
  return row
}

/** `message` beside what is wrong at the same place already: the causes in the first line and the ways out in those after it, each once. */
export function besides(said: string | undefined, message: string): string {
  if (said === undefined) return message
  const [cause = '', ...fixes] = said.split('\n')
  const [more = '', ...others] = message.split('\n')
  return [cause.includes(more) ? cause : `${cause} ${more}`, ...new Set([...fixes, ...others])].join('\n')
}

function fieldRowsOf(row: RepeaterRowError, name: string): RowErrorMap {
  const fields = row.fields ?? (row.fields = {})
  const existing = fields[name]
  const field: FieldError = typeof existing === 'string' ? { message: existing } : (existing ?? {})
  field.rows ??= {}
  fields[name] = field
  return field.rows
}

/** What `tree` says is wrong at the field `segments` leads to; undefined where it marks nothing there. */
export function rowErrorAt(
  tree: RowErrorMap | undefined,
  [index, name = '', ...deeper]: readonly string[],
): string | undefined {
  const row = tree?.[Number(index)]
  const field = typeof row === 'object' ? row.fields?.[name] : undefined
  if (deeper.length > 0) return typeof field === 'object' ? rowErrorAt(field.rows, deeper) : undefined
  return typeof field === 'object' ? field.message : field
}

/** Adds `message` at the place `segments` leads to, beside what is wrong there or in the rows below it. */
export function insert(tree: RowErrorMap, segments: string[], message: string): void {
  const [head, ...rest] = segments
  const index = Number(head)
  if (!Number.isInteger(index)) return
  const row = rowOf(tree, index)
  const [name, ...deeper] = rest
  if (name === undefined) {
    row.message = besides(row.message, message)
    return
  }
  if (deeper.length > 0) {
    insert(fieldRowsOf(row, name), deeper, message)
    return
  }
  row.fields ??= {}
  const existing = row.fields[name]
  if (typeof existing === 'object') existing.message = besides(existing.message, message)
  else row.fields[name] = besides(existing, message)
}

function rowSegments(problem: ApiSchemaProblem): string[] {
  return problem.path.startsWith('/') ? problem.path.split('/').filter(Boolean) : []
}

/** A refused place the form marks nothing for, as the answer names it. */
export interface LostPlace {
  /** The field `path` leads into; absent where the answer names none. */
  field?: string
  path: readonly string[]
  /** What the server says is wrong there. */
  message: string
  /** Set where `message` is already in the admin's words. */
  worded?: boolean
}

type PlaceOf = (segments: string[]) => string[] | null

function rowTree(
  t: Translate,
  lang: string | undefined,
  problems: readonly ApiSchemaProblem[],
  field: string,
  placeOf: PlaceOf,
): { rows: RowErrorMap; unworded: string[]; lost: LostPlace[] } | null {
  const tree: RowErrorMap = {}
  const unworded: string[] = []
  const lost: LostPlace[] = []
  let found = false
  for (const entry of problems) {
    const segments = rowSegments(entry)
    if (segments.length === 0) continue
    const problem = humanizeSchemaProblem(t, lang, segments, entry.message)
    const worded = schemaMessageProblem(entry.message) !== null
    const place = placeOf(problem.segments)
    found = true
    if (place === null) {
      lost.push({ field, path: problem.segments, message: entry.message })
      continue
    }
    if (!worded) unworded.push(`${entry.path}: ${entry.message}`)
    insert(tree, place, problem.segments.length === 1 && !worded ? t('validation.rowRefused') : problem.message)
  }
  return found ? { rows: tree, unworded, lost } : null
}

function unplaced(problems: readonly ApiSchemaProblem[]): string[] {
  return problems
    .filter((problem) => rowSegments(problem).length === 0)
    .map((problem) => (problem.path === '' ? problem.message : `${problem.path} ${problem.message}`))
}

/**
 * The row errors of an answer, from the problems of the repeater field's schema check; `null` when another step refused
 * it. `unplaced` holds the problems that name no row, `unworded` the text of those no row shows in words and `lost`
 * those for whose path `placeOf`, which gives the place the form marks, answers `null`.
 */
export function schemaRowErrorsOf(
  t: Translate,
  lang: string | undefined,
  failure: { message: string; step?: string; details?: ApiErrorDetails },
  target: string,
  placeOf: PlaceOf = (segments) => segments,
): { rows: RowErrorMap; unplaced: string[]; unworded?: string[]; lost?: LostPlace[] } | null {
  const problems = schemaProblemsOf(failure, target)
  if (problems === null) return null
  const tree = rowTree(t, lang, problems, target.slice(target.indexOf('.') + 1), placeOf)
  if (tree === null) return null
  const { rows, unworded, lost } = tree
  return {
    rows,
    unplaced: unplaced(problems),
    ...(unworded.length > 0 ? { unworded } : {}),
    ...(lost.length > 0 ? { lost } : {}),
  }
}

export function rowMessage(entry: string | RepeaterRowError | undefined): string | null {
  if (entry === undefined) return null
  return typeof entry === 'string' ? entry : (entry.message ?? null)
}

export function rowFieldErrors(
  entry: string | RepeaterRowError | undefined,
): Record<string, string | FieldError> | undefined {
  return typeof entry === 'object' ? entry.fields : undefined
}

export function scalarErrorsOf(fields: Record<string, string | FieldError> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(fields ?? {})) {
    const message = typeof value === 'string' ? value : value.message
    if (message) out[name] = message
  }
  return out
}

export function nestedRowErrorsOf(
  fields: Record<string, string | FieldError> | undefined,
): Record<string, RowErrorMap> {
  const out: Record<string, RowErrorMap> = {}
  for (const [name, value] of Object.entries(fields ?? {})) {
    if (typeof value === 'object' && value.rows) out[name] = value.rows
  }
  return out
}

function followedRow(entry: string | RepeaterRowError, before: unknown, after: unknown): RepeaterRowError | null {
  if (typeof entry === 'string' || !isRecord(before) || !isRecord(after)) return null
  const fields: Record<string, string | FieldError> = {}
  for (const [name, value] of Object.entries(entry.fields ?? {})) {
    if (same(before[name], after[name])) fields[name] = value
    else if (typeof value === 'object' && value.rows) {
      followRowErrors(value.rows, before[name], after[name])
      if (Object.keys(value.rows).length) fields[name] = { rows: value.rows }
    }
  }
  return Object.keys(fields).length ? { fields } : null
}

/** Keeps the errors of a list with their rows across an edit, in place: a row keeps its errors wherever it moved, a row edited where it stands keeps those of the fields left alone. */
export function followRowErrors(errors: RowErrorMap, before: unknown, after: unknown): void {
  const was = Array.isArray(before) ? before.map((row: unknown) => JSON.stringify(row)) : []
  const now: unknown[] = Array.isArray(after) ? after : []
  const taken = new Set<number>()
  const origin = now.map((row, index) => {
    const text = JSON.stringify(row)
    const at =
      was[index] === text && !taken.has(index) ? index : was.findIndex((entry, i) => entry === text && !taken.has(i))
    if (at >= 0) taken.add(at)
    return at
  })
  const next: RowErrorMap = {}
  now.forEach((row, index) => {
    const at = origin[index] ?? -1
    const entry = errors[at >= 0 ? at : index]
    if (entry === undefined) return
    if (at >= 0) next[index] = entry
    else if (was.length === now.length && !taken.has(index) && Array.isArray(before)) {
      const kept = followedRow(entry, before[index], row)
      if (kept) next[index] = kept
    }
  })
  for (const key of Object.keys(errors)) Reflect.deleteProperty(errors, key)
  Object.assign(errors, next)
}

/** The marked places of a list, each as the JSON Pointer of its row or of a field below `base`, with what is wrong there. */
export function rowProblems(base: string, rows: RowErrorMap): { pointer: string; cause: string }[] {
  return Object.entries(rows).flatMap(([index, entry]: [string, string | RepeaterRowError]) => {
    const at = `${base}/${index}`
    if (typeof entry === 'string') return [{ pointer: at, cause: entry }]
    const own = entry.message ? [{ pointer: at, cause: entry.message }] : []
    return [
      ...own,
      ...Object.entries(entry.fields ?? {}).flatMap(([name, value]) => {
        const field = `${at}/${name}`
        if (typeof value === 'string') return [{ pointer: field, cause: value }]
        return [
          ...(value.message ? [{ pointer: field, cause: value.message }] : []),
          ...rowProblems(field, value.rows ?? {}),
        ]
      }),
    ]
  })
}
