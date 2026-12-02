import type { ApiErrorDetails, ApiSchemaProblem } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { schemaProblemsOf } from './schema-problems'
import { humanizeSchemaProblem } from './schema-messages'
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
  const row: RepeaterRowError = typeof existing === 'object' ? existing : {}
  tree[index] = row
  return row
}

function fieldRowsOf(row: RepeaterRowError, name: string): RowErrorMap {
  const fields = row.fields ?? (row.fields = {})
  const existing = fields[name]
  const field: FieldError = typeof existing === 'object' ? existing : {}
  field.rows ??= {}
  fields[name] = field
  return field.rows
}

export function insert(tree: RowErrorMap, segments: string[], message: string): void {
  const [head, ...rest] = segments
  const index = Number(head)
  if (!Number.isInteger(index)) return
  const row = rowOf(tree, index)
  if (rest.length === 0) {
    row.message = message
    return
  }
  const [name, ...deeper] = rest
  if (deeper.length === 0) {
    row.fields = row.fields ?? {}
    row.fields[name!] = message
    return
  }
  insert(fieldRowsOf(row, name!), deeper, message)
}

function messageProblems(message: string, target: string): ApiSchemaProblem[] | null {
  const prefix = `${target}: `
  if (!message.startsWith(prefix)) return null
  return message.slice(prefix.length).split('; ').map((part) => {
    const m = /^(\/\S*) (.+)$/.exec(part.trim())
    return m ? { path: m[1]!, message: m[2]! } : { path: '', message: part.trim() }
  })
}

function rowSegments(problem: ApiSchemaProblem): string[] {
  return problem.path.startsWith('/') ? problem.path.split('/').filter(Boolean) : []
}

function rowTree(t: Translate, lang: string | undefined, problems: readonly ApiSchemaProblem[]): RowErrorMap | null {
  const tree: RowErrorMap = {}
  let found = false
  for (const entry of problems) {
    const segments = rowSegments(entry)
    if (segments.length === 0) continue
    const problem = humanizeSchemaProblem(t, lang, segments, entry.message)
    insert(tree, problem.segments, problem.message)
    found = true
  }
  return found ? tree : null
}

function unplaced(problems: readonly ApiSchemaProblem[]): string[] {
  return problems.filter((problem) => rowSegments(problem).length === 0).map((problem) => (problem.path === '' ? problem.message : `${problem.path} ${problem.message}`))
}

export function parseSchemaRowErrors(t: Translate, lang: string | undefined, message: string, target: string): RowErrorMap | null {
  const problems = messageProblems(message, target)
  return problems === null ? null : rowTree(t, lang, problems)
}

/** The row errors of an answer: from the problems of the repeater field's schema check, else read from the message. */
export function schemaRowErrorsOf(t: Translate, lang: string | undefined, failure: { message: string, step?: string, details?: ApiErrorDetails }, target: string): { rows: RowErrorMap, unplaced: string[] } | null {
  const problems = schemaProblemsOf(failure, target)
  const rows = problems === null ? parseSchemaRowErrors(t, lang, failure.message, target) : rowTree(t, lang, problems)
  return rows === null ? null : { rows, unplaced: unplaced(problems ?? messageProblems(failure.message, target) ?? []) }
}

export function rowMessage(entry: string | RepeaterRowError | undefined): string | null {
  if (entry === undefined) return null
  return typeof entry === 'string' ? entry : (entry.message ?? null)
}

export function rowFieldErrors(entry: string | RepeaterRowError | undefined): Record<string, string | FieldError> | undefined {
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

export function nestedRowErrorsOf(fields: Record<string, string | FieldError> | undefined): Record<string, RowErrorMap> {
  const out: Record<string, RowErrorMap> = {}
  for (const [name, value] of Object.entries(fields ?? {})) {
    if (typeof value === 'object' && value.rows) out[name] = value.rows
  }
  return out
}
