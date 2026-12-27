import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { FieldTypes, FieldTypesModel } from '../../field-types'
import { dateRangeSchemaMismatches } from '../../pipelines/date-range-schemas'
import { schemasOf } from '../../pipelines/reference-schemas'
import type { ConfigEntry } from './modules'

/**
 * The boot failure of a project whose schema check gives a date range field another schema than the collection UI the
 * server hands the admin, such as the schema of mode `datetime` for a field the admin edits in mode `time`;
 * `undefined` when every date range field is checked as the admin writes it. `contentTypes` is read only when an inline
 * schema of the check carries `x-kestrel-ascending`, the mark of a date range schema.
 */
export function dateRangeSchemaFailure(
  configModules: readonly ConfigEntry[],
  contentTypes: () => Record<string, FieldTypesModel>,
  fieldTypes: FieldTypes,
  collectionsUi: Record<string, unknown>,
): string | undefined {
  const marked = configModules.some((entry) =>
    Object.values(schemasOf(effectiveModuleConfig(entry)) ?? {}).some(
      (schema) => typeof schema !== 'string' && 'x-kestrel-ascending' in schema,
    ),
  )
  if (!marked) return undefined
  const fields = dateRangeSchemaMismatches(configModules, contentTypes(), fieldTypes, collectionsUi)
  if (fields.length === 0) return undefined
  return [
    'collections-ui (date-range-schema): a date range field is checked with a schema for another mode or required setting than shared/collections-ui gives it, so every save of it would be refused',
    ...fields.map((field) => `  ${field}`),
    '  fix: pass the same collectionsUi and fieldTypes to definePreset(), presetSchemas() or presetModuleConfig() as the project serves',
  ].join('\n')
}
