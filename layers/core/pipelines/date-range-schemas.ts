import { isDeepStrictEqual } from 'node:util'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { customFieldTypes, fieldTypeSchemas } from '../field-types'
import type { FieldTypes, FieldTypesModel } from '../field-types'
import { schemasOf } from './reference-schemas'

const VALIDATE_JSONSCHEMA_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'

/**
 * The date range fields, as `<collection>.<field>`, that a `kestrel-validate-jsonschema` entry of `modules` checks with
 * an inline schema other than the one `collectionsUi` and `fieldTypes` give them, such as the schema of another mode.
 * A schema given as a file path is not compared.
 */
export function dateRangeSchemaMismatches(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, FieldTypesModel>,
  fieldTypes: FieldTypes,
  collectionsUi: Record<string, unknown> | undefined,
): string[] {
  const expected = fieldTypeSchemas(collections, fieldTypes, collectionsUi)
  const dateRanges = Object.entries(customFieldTypes(collections, fieldTypes)).flatMap(([collection, fields]) =>
    Object.entries(fields)
      .filter(([, type]) => type === 'dateRange')
      .map(([field]) => `${collection}.${field}`),
  )
  const configured = modules
    .filter((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
    .map((entry) => schemasOf(effectiveModuleConfig(entry)) ?? {})
  return dateRanges.filter((key) =>
    configured.some((schemas) => {
      const schema = schemas[key]
      return schema !== undefined && typeof schema !== 'string' && !isDeepStrictEqual(schema, expected[key])
    }),
  )
}
