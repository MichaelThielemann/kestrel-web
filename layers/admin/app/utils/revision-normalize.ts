import type { BlockNode } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { pruneBlockProps } from './edit-form'
import { isEmptyValue } from './kestrel/empty-value'

/** The fields of each block type, with the default of those that have one. */
export type BlockFieldsByType = Record<string, Record<string, { default?: unknown }>>

export function stable(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  const record = boundaryCast<Record<string, unknown>>(value, 'json')
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`
}

/** Whether a value is empty: `isEmptyValue`, or an object without entries. */
export function isBlank(value: unknown): boolean {
  if (isEmptyValue(value)) return true
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0
}

/** Drops empty values at every depth, so `{ props: { title: '' }, slots: {} }` equals a block without either. */
export function dropEmpty(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropEmpty)
  if (value === null || typeof value !== 'object') return value
  const record = boundaryCast<Record<string, unknown>>(value, 'json')
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(record)) {
    const kept = dropEmpty(entry)
    if (!isBlank(kept)) out[key] = kept
  }
  return out
}

/** Whether a field has a default that is not empty itself; for such a prop, empty and not stored are two states. */
export function hasDefault(field: { default?: unknown } | undefined): boolean {
  return !isBlank(dropEmpty(field?.default))
}

/**
 * The props of a block in the form in which two versions of it are compared: an empty prop counts as not stored, unless
 * its field has a default. Such a prop is `null`, because the default applies only while the prop is not stored.
 */
export function comparableProps(props: Record<string, unknown>, fields: Record<string, { default?: unknown }> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(props)) {
    const kept = dropEmpty(value)
    if (!isBlank(kept)) out[name] = kept
    else if (value !== undefined && hasDefault(fields[name])) out[name] = null
  }
  return out
}

export function asBlocks(value: unknown): BlockNode[] {
  return Array.isArray(value) ? boundaryCast<BlockNode[]>(value, 'json') : []
}

function comparableBlock(block: BlockNode, fieldsByType: BlockFieldsByType): BlockNode {
  if (!block || typeof block !== 'object') return block
  const { props, slots, ...rest } = block
  const kept = comparableProps(props ?? {}, fieldsByType[block.type])
  const filled = Object.entries(slots ?? {})
    .map(([name, children]): [string, BlockNode[]] => [name, asBlocks(children).map((child) => comparableBlock(child, fieldsByType))])
    .filter(([, children]) => children.length > 0)
  return {
    ...boundaryCast<BlockNode>(dropEmpty(rest), 'json'),
    ...(Object.keys(kept).length > 0 ? { props: kept } : {}),
    ...(filled.length > 0 ? { slots: Object.fromEntries(filled) } : {}),
  }
}

/**
 * Brings a block tree into the form in which two trees are compared: props the block definition does not know are
 * removed (as on save) and empty values are dropped, except an empty prop whose field has a default, which is `null`.
 * Without `fieldsByType` nothing is pruned and every empty value is dropped.
 */
export function normalizeBlocks(value: unknown, fieldsByType?: BlockFieldsByType): BlockNode[] {
  const blocks = asBlocks(value)
  return asBlocks(fieldsByType ? pruneBlockProps(blocks, fieldsByType) : blocks).map((block) => comparableBlock(block, fieldsByType ?? {}))
}
