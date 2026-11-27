import type { BlockNode } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { pruneBlockProps } from './edit-form'

export type BlockFieldsByType = Record<string, Record<string, unknown>>

export function stable(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  const record = boundaryCast<Record<string, unknown>>(value, 'json')
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`
}

export function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true
  return Array.isArray(value) && value.length === 0
}

function isBlank(value: unknown): boolean {
  if (isEmpty(value)) return true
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

export function asBlocks(value: unknown): BlockNode[] {
  return Array.isArray(value) ? boundaryCast<BlockNode[]>(value, 'json') : []
}

/**
 * Brings a block tree into the form in which two trees are compared: props the block definition does not
 * know are removed (as on save) and empty values are dropped. Without `fieldsByType` nothing is pruned.
 */
export function normalizeBlocks(value: unknown, fieldsByType?: BlockFieldsByType): BlockNode[] {
  const blocks = asBlocks(value)
  return asBlocks(dropEmpty(fieldsByType ? pruneBlockProps(blocks, fieldsByType) : blocks))
}
