import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'

/** The target of a reference to a file of the media library. */
export const MEDIA_TARGET = 'media'

/** A file or an entry that a row of a repeater field holds. */
export interface RowReference {
  /** The JSON Pointer of the row's field in the document. */
  pointer: string
  /** `media` for a file, else the collection of the entry. */
  target: string
  id: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const idsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((entry): entry is string => typeof entry === 'string' && entry !== '')

function inRows(field: SerializedField, value: unknown, at: string): RowReference[] {
  if (!Array.isArray(value)) return []
  const cells = boundaryCast<Record<string, SerializedField> | undefined>(field.options?.fields, 'json') ?? {}
  return value.flatMap((row: unknown, index) => {
    if (!isRecord(row)) return []
    return Object.entries(cells).flatMap(([name, cell]) => {
      if (!isFieldVisible(cell, row)) return []
      const pointer = `${at}/${index}/${name}`
      if (cell.type === 'repeater') return inRows(cell, row[name], pointer)
      const target = cell.type === 'media' ? MEDIA_TARGET : cell.type === 'relation' ? cell.relation?.collection : undefined
      return target === undefined ? [] : idsOf(row[name]).map((id) => ({ pointer, target, id }))
    })
  })
}

/** The files and entries the rows of the repeater fields among `fields` hold in `values`, at any depth; a field its condition hides is left out. */
export function rowReferences(fields: Readonly<Record<string, SerializedField>>, values: Record<string, unknown>): RowReference[] {
  return Object.entries(fields).flatMap(([name, field]) => (field.type === 'repeater' && isFieldVisible(field, values) ? inRows(field, values[name], `/${name}`) : []))
}
