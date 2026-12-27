import { referenceFields } from '../field-bounds'
import type { FieldTypes, FieldTypesModel } from '../field-types'
import type { PresetWarning } from './checkPreset'
import { isRecord } from './module-config'

function hintFor(raw: unknown, type: string): string {
  if (type === 'media') return 'declare the field as { type: "ref", to: "media" } or as json in the content model'
  return (isRecord(raw) ? raw.type : raw) === type
    ? `store the type "${type}" as json in shared/field-types.ts`
    : 'declare the field as json in the content model'
}

/**
 * The warnings about collection fields that hold files or entries in a column the reference index does not read, any
 * other than `ref` and `json`: what such a field uses can be deleted, and the server does not check the type of its file.
 */
export function unindexedReferenceWarnings(
  collections: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): PresetWarning[] {
  return Object.entries(referenceFields(collections, collectionsUi, fieldTypes)).flatMap(
    ([key, { stored, indexed, field }]) => {
      if (indexed) return []
      const [collection = '', name = ''] = key.split('.')
      return [
        {
          code: 'preset/reference-not-indexed',
          message: `preset: the field "${key}" holds files or entries as the type "${field.type}", but the model stores it as ${stored}, which the reference index does not read: what the field uses can be deleted, and the server does not check the type of its file`,
          hint: hintFor(collections[collection]?.fields[name], field.type),
        },
      ]
    },
  )
}
