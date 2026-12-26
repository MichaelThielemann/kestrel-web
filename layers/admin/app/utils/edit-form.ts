import type { Translate } from '../actions/types'
import { humanizeSchemaMessage } from './schema-messages'
import { toRaw } from 'vue'
import type { ApiErrorDetails, Document } from '#kestrel-admin/types/api'
import type { FieldDef, SerializedField } from '#kestrel-admin/types/kestrel'
import { resolveFieldEmpty } from '#kestrel-admin/utils/field-empty'
import { boundaryCast } from '#kestrel/cast'
import type { BlockRow } from './block-tree'
import { LAYOUT_FIELD } from '#kestrel/collections-ui'
import { insert, type RowErrorMap } from './row-errors'
import { schemaProblemsOf } from './schema-problems'
import { correctName } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { PARENT_FIELD } from '../composables/usePathPreview'

/** `declined`: nothing was refused, the person editing answered a question before the save with no. */
export type SubmitResult = { ok: true; record: Document | null } | { ok: false; declined?: true }

export function toSubmitResult(result: { ok: true, result?: { record: Document | null } } | { ok: false, meta?: Record<string, unknown> }): SubmitResult {
  if (result.ok) return { ok: true, record: result.result?.record ?? null }
  return result.meta?.declined === true ? { ok: false, declined: true } : { ok: false }
}

export function asFieldDef(field: SerializedField): FieldDef {
  return field
}

export function cloneDefault(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? structuredClone(toRaw(value)) : value
}

interface Choice { value: string }

export interface EmptyableField {
  type: string
  required?: boolean
  options?: Record<string, unknown>
  relation?: { many?: boolean }
}

function cloneRegisteredEmpty(type: string): unknown {
  const empty = resolveFieldEmpty(type)?.() ?? null
  try {
    return cloneDefault(empty)
  } catch (cause) {
    throw new Error(`The empty value of the field type "${type}" cannot be copied; it must be a JSON value.`, { cause })
  }
}

export function emptyForField(field: EmptyableField): unknown {
  switch (field.type) {
    case 'text':
    case 'slug':
    case 'richtext':
      return ''
    case 'boolean':
      return false
    case 'repeater':
      return []
    case 'dateRange':
      return { from: null, to: null }
    case 'choice': {
      if (field.options?.multiple) return []

      const choices = boundaryCast<Choice[] | undefined>(field.options?.choices, 'json')
      return field.required && choices?.length ? choices[0]!.value : null
    }
    case 'relation':
      return field.relation?.many ? [] : null
    case 'media':
      return field.options?.multiple ? [] : null
    default:
      return cloneRegisteredEmpty(field.type)
  }
}

const RESERVED_FIELD_EMPTY: Record<string, unknown> = { [LAYOUT_FIELD]: null }

export function stripLinkResolution(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripLinkResolution)
  if (typeof value !== 'object' || value === null) return value
  const o = boundaryCast<Record<string, unknown>>(value, 'json')
  const isInternalLink = o.type === 'internal' && typeof o.collection === 'string' && typeof o.id === 'string'
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) {
    if (isInternalLink && (k === 'path' || k === 'broken')) continue
    out[k] = stripLinkResolution(v)
  }
  return out
}

/**
 * Throws unless `name` is one of the collection's served `fields` or the reserved layout field: a form
 * value outside the schema is never sent and never comes back, so it would leave the form dirty forever.
 */
export function assertFormField(name: string, fields: Record<string, SerializedField>, collection: string): void {
  if (name in fields || name === LAYOUT_FIELD) return
  throw new Error(`[kestrel] setField("${name}"): collection "${collection}" serves no field "${name}"`)
}

/** What a field without a `default` starts with in a new entry. */
export function startValue(name: string, field: SerializedField): unknown {
  return name in RESERVED_FIELD_EMPTY ? RESERVED_FIELD_EMPTY[name] : emptyForField(field)
}

export function initialValues(fields: Record<string, SerializedField>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, field] of Object.entries(fields)) {
    out[name] = 'default' in field ? cloneDefault(field.default) : startValue(name, field)
  }
  return out
}

/**
 * The props of a block as its component gets them: one that is not stored has the default of its field, as in Vue, and one
 * stored as `null` stays empty.
 */
export function withPropDefaults(props: Record<string, unknown>, fields: Record<string, { default?: unknown }>): Record<string, unknown> {
  const missing = Object.entries(fields).filter(([name, field]) => field.default !== undefined && props[name] === undefined)
  return missing.length === 0 ? props : { ...props, ...Object.fromEntries(missing.map(([name, field]) => [name, field.default])) }
}

const FIELD_PROBLEM_PATH = /^(?:\$\.?|\/)([^./]+)(?:[./]([^./]+))?$/

export interface FieldErrorEntry { field: string; message: string; reason?: string }

export interface FieldLocales { locale: string, locales: readonly string[] }

/** The field a schema problem path names and, for a path into a field per locale (`$.title.de`), that locale; null for any other path. */
export function schemaProblemTarget(path: string, keys: readonly string[], locales: readonly string[] = []): { field: string, locale?: string } | null {
  const match = FIELD_PROBLEM_PATH.exec(path)
  const field = match?.[1]
  if (field === undefined || !keys.includes(field)) return null
  const locale = match?.[2]
  if (locale === undefined) return { field }
  return locales.includes(locale) ? { field, locale } : null
}

export function fieldErrorsFromDetails(details: ApiErrorDetails | undefined, keys: string[], where?: FieldLocales): FieldErrorEntry[] {
  const known = new Set(keys)
  const seen = new Set<string>()
  const out: FieldErrorEntry[] = []
  for (const entry of details?.fields ?? []) {
    if (typeof entry?.field !== 'string' || typeof entry.message !== 'string') continue
    if (!known.has(entry.field) || seen.has(entry.field)) continue
    seen.add(entry.field)
    out.push({ field: entry.field, message: entry.message, ...(entry.reason === undefined ? {} : { reason: entry.reason }) })
  }
  for (const problem of details?.problems ?? []) {
    const target = schemaProblemTarget(problem?.path ?? '', keys, where?.locales)
    if (target === null || typeof problem.message !== 'string' || seen.has(target.field)) continue
    if (target.locale !== undefined && target.locale !== where?.locale) continue
    seen.add(target.field)
    out.push({ field: target.field, message: problem.message })
  }
  return out
}

/** The schema problems that sit in a locale other than the edited one, each named with its field and language. */
export function otherLocaleProblems(details: ApiErrorDetails | undefined, keys: readonly string[], where: FieldLocales): { field: string, locale: string, message: string }[] {
  const out: { field: string, locale: string, message: string }[] = []
  for (const problem of details?.problems ?? []) {
    const target = schemaProblemTarget(problem?.path ?? '', keys, where.locales)
    if (target?.locale !== undefined && target.locale !== where.locale && typeof problem.message === 'string') out.push({ field: target.field, locale: target.locale, message: problem.message })
  }
  return out
}

export function hasAdditionalPropertiesProblem(details: ApiErrorDetails | undefined): boolean {
  return (details?.unknownProperties ?? []).length > 0
}

export interface BodyError {
  pointer: string
  message: string
  /** Set where `message` is already in the admin language, not the server's. */
  worded?: boolean
}

/** The block errors of an answer, from the problems of the blocks field's schema check; none when another step refused it. */
export function bodyErrorsOf(failure: { message: string, step?: string, details?: ApiErrorDetails }, blocksField: string): BodyError[] {
  const problems = schemaProblemsOf(failure, blocksField)
  if (problems === null) return []
  return problems.filter((problem) => problem.path.startsWith('/') && problem.path !== '/').map((problem) => ({ pointer: problem.path, message: problem.message }))
}

export interface RowError { row: number; message: string }

export function parseRowErrors(message: string, collection: string): RowError[] {
  const prefix = `${collection}: `
  if (!message.startsWith(prefix)) return []
  const out: RowError[] = []
  for (const part of message.slice(prefix.length).split('; ')) {
    const m = /^Row (\d+): (.+)$/.exec(part.trim())
    if (!m) continue
    const [, row, text] = m
    if (row === undefined || text === undefined) continue
    out.push({ row: Number(row) - 1, message: text })
  }
  return out
}

/** The parts of a `Row N: …` message that `parseRowErrors` cannot read. */
export function unparsedRowParts(message: string, collection: string): string[] {
  const prefix = `${collection}: `
  if (!message.startsWith(prefix)) return []
  return message.slice(prefix.length).split('; ').map((part) => part.trim()).filter((part) => !/^Row (\d+): (.+)$/.test(part))
}

export interface BlockError { blockId: string; field?: string; message: string; path?: string[] }

export function blockErrorFromPointer(t: Translate, lang: string | undefined, blocks: BlockRow[], error: BodyError): BlockError | null {
  const tokens = error.pointer.split('/').filter(Boolean)
  let arr: BlockRow[] = blocks
  let blockId: string | null = null
  let field: string | undefined
  let path: string[] | undefined
  let i = 0
  while (i < tokens.length) {
    const block = arr[Number(tokens[i])]
    if (!block) return null
    blockId = block.id
    i++
    const kind = tokens[i]
    if (kind === 'props') {
      field = tokens[i + 1]
      const rest = tokens.slice(i + 2)
      if (rest.length) path = rest
      break
    }
    if (kind === 'slots') {
      const sub = block.slots?.[tokens[i + 1] ?? '']
      if (!Array.isArray(sub)) break
      arr = boundaryCast<BlockRow[]>(sub, 'json')
      i += 2
      continue
    }
    break
  }
  if (!blockId) return null
  if (!field) field = /'([^']+)'/.exec(error.message)?.[1]
  return { blockId, field, message: error.worded ? error.message : humanizeSchemaMessage(t, lang, error.message), path }
}

export function blockRowErrors(errors: { field?: string; message: string; path?: string[] }[]): Record<string, RowErrorMap> {
  const out: Record<string, RowErrorMap> = {}
  for (const e of errors) {
    if (!e.field || !e.path?.length) continue
    const tree = out[e.field] ?? (out[e.field] = {})
    insert(tree, e.path, e.message)
  }
  return out
}

/** The address field whose empty value names the start page, and the slug the site serves at a locale's root. */
export type StartPage = NonNullable<AdminCollection['startPage']>

/** The start page an empty address of the document with these values names: only a document without a parent page can be it. */
export function startPageAt(startPage: StartPage | undefined, values: Record<string, unknown>): StartPage | undefined {
  const parent = values[PARENT_FIELD]
  return typeof parent === 'string' && parent !== '' ? undefined : startPage
}

/** The fields as they hold for these values: below a parent page the start page's address field is a required one. */
export function addressFields(fields: Record<string, SerializedField>, startPage: StartPage | undefined, values: Record<string, unknown>): Record<string, SerializedField> {
  const field = startPage && fields[startPage.field]
  if (!field || startPageAt(startPage, values)) return fields
  return { ...fields, [startPage.field]: { ...field, required: true } }
}

/** Whether an address consists of white space and other characters that show nothing. */
export const isBlankAddress = (value: unknown): boolean => typeof value === 'string' && value !== '' && correctName(value).value === ''

/** A saved slug as the form shows it: the start page's own slug is its blank field. */
export function slugFromWire(value: unknown, homeSlug?: string): string {
  const s = typeof value === 'string' ? value.trim() : ''
  return s === homeSlug ? '' : s
}

/** A slug field's value as it is saved: a blank field becomes the start page slug, or nothing where there is no start page. */
export function slugToWire(value: unknown, homeSlug?: string): string | null {
  const s = typeof value === 'string' ? value.trim() : ''
  return s || (homeSlug ?? null)
}

export function derivedSlugFields(fields: Record<string, SerializedField>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, field] of Object.entries(fields)) {
    const from = (field.options as { from?: unknown } | undefined)?.from
    if (field.type === 'slug' && typeof from === 'string' && from) out[name] = from
  }
  return out
}

export function mergeInFlightEdits(
  saved: Record<string, unknown>,
  inFlight: Record<string, unknown>,
  current: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...saved }
  for (const k of Object.keys(current)) {
    if (!valuesEqual(current[k], inFlight[k])) out[k] = current[k]
  }
  return out
}

function objectsEqual(a: object, b: object, equal: (x: unknown, y: unknown) => boolean): boolean {
  const aArr = Array.isArray(a)
  const bArr = Array.isArray(b)
  if (aArr !== bArr) return false
  if (aArr && bArr) {
    if (a.length !== b.length) return false
    return a.every((item, i) => equal(item, b[i]))
  }

  const aRec = boundaryCast<Record<string, unknown>>(a, 'json')
  const bRec = boundaryCast<Record<string, unknown>>(b, 'json')
  const aKeys = Object.keys(aRec)
  const bKeys = Object.keys(bRec)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((k) => Object.prototype.hasOwnProperty.call(bRec, k) && equal(aRec[k], bRec[k]))
}

/** Deep equality of two JSON-like values; reads reactive values raw, so a caller's effect does not track their contents. */
export function valuesEqual(left: unknown, right: unknown): boolean {
  const a: unknown = toRaw(left)
  const b: unknown = toRaw(right)
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  return objectsEqual(a, b, valuesEqual)
}

/**
 * A `valuesEqual` that remembers each pair of objects it found equal and answers a repeated compare of that pair with
 * one lookup. Sound only for values that are replaced as a whole, never written in place.
 */
export function rememberingValuesEqual(): (left: unknown, right: unknown) => boolean {
  const equalPairs = new WeakMap<object, WeakSet<object>>()
  function equal(left: unknown, right: unknown): boolean {
    const a: unknown = toRaw(left)
    const b: unknown = toRaw(right)
    if (a === b) return true
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
    const known = equalPairs.get(a)
    if (known?.has(b)) return true
    if (!objectsEqual(a, b, equal)) return false
    if (known) known.add(b)
    else equalPairs.set(a, new WeakSet([b]))
    return true
  }
  return equal
}

interface PrunableBlock {
  id?: string
  type: string
  props?: Record<string, unknown>
  slots?: Record<string, unknown>
}

export function pruneBlockProps(blocks: unknown, fieldsByType: Record<string, Record<string, unknown>>): unknown {
  if (!Array.isArray(blocks)) return blocks
  return blocks.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') return raw
    const block = boundaryCast<PrunableBlock>(raw, 'json')
    const known = fieldsByType[block.type]
    const props = known && block.props ? Object.fromEntries(Object.entries(block.props).filter(([key]) => key in known)) : block.props
    const slots = block.slots ? Object.fromEntries(Object.entries(block.slots).map(([name, children]) => [name, pruneBlockProps(children, fieldsByType)])) : undefined
    return { ...block, ...(props !== undefined ? { props } : {}), ...(slots ? { slots } : {}) }
  })
}

/**
 * The fields a save chooses to send, before `writeKeys` adds what a new translation takes along: the status
 * alone where only it changes; every field but the status into a working copy; every field where the write is
 * `whole` (a single document, a new record, one created again); else the changed ones.
 */
export function sentKeys(write: { whole: boolean, copy: boolean, alone: boolean, status: string | undefined, fieldKeys: string[], dirtyKeys: string[] }): string[] {
  if (write.alone && write.status !== undefined) return [write.status]
  if (write.copy) return write.fieldKeys.filter((key) => key !== write.status)
  return write.whole ? write.fieldKeys : write.dirtyKeys
}

export function writeKeys(dirty: string[], fields: Record<string, SerializedField>, creatingTranslation: boolean): string[] {
  if (!creatingTranslation) return dirty
  const localized = Object.entries(fields).filter(([, field]) => field.localized).map(([name]) => name)
  return [...new Set([...dirty, ...localized])]
}

export function buildBody(
  keys: string[],
  values: Record<string, unknown>,
  slugKeys: string[],
  translatable: boolean,
  locale: string,
  startPage?: StartPage,
): Record<string, unknown> {
  const body: Record<string, unknown> = translatable ? { locale } : {}
  for (const k of keys) body[k] = slugKeys.includes(k) ? slugToWire(values[k], startPage?.field === k ? startPage.slug : undefined) : values[k]
  return body
}

export function blocksOf(values: Record<string, unknown>, blocksField: string): BlockRow[] {
  return blocksField ? (boundaryCast<BlockRow[] | undefined>(values[blocksField], 'json') ?? []) : []
}

export function snapshotValues(values: Record<string, unknown>): Record<string, unknown> {
  return boundaryCast<Record<string, unknown>>(JSON.parse(JSON.stringify(values)), 'json')
}
