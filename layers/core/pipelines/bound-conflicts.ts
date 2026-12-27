import { boundConflicts } from '../bound-keywords'
import { valueRuleProblems } from '../value-rule-problems'
import { adminTypeForStorage, storageTypeOf, STORAGE_FIELD_TYPES, type StorageFieldType } from '../field-types'
import { isRecord } from './module-config'
import type { PresetProblem } from './checkPreset'

function isStorageType(type: string | undefined): type is StorageFieldType {
  return type !== undefined && (STORAGE_FIELD_TYPES as readonly string[]).includes(type)
}

function shownType(model: unknown, override: Record<string, unknown>): string | undefined {
  if (typeof override.type === 'string') return override.type
  const stored = storageTypeOf(model, {})
  return isStorageType(stored) ? adminTypeForStorage(stored) : undefined
}

/**
 * The `fieldOverrides` of `collectionsUi` whose bounds no value can meet or that no number can have, a field in the rows
 * of a repeater as `rows.label`: a lower bound above the upper one, `integer: true` with decimal places, and
 * `decimals` that is no whole number from 0 to 100. Those whose `rules` cannot be used are listed with them.
 */
export function boundConflictProblems(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
): PresetProblem[] {
  return Object.entries(collectionsUi ?? {}).flatMap(([collection, ui]) => {
    if (!isRecord(ui) || !isRecord(ui.fieldOverrides)) return []
    return Object.entries(ui.fieldOverrides).flatMap(([name, override]) => {
      const type = isRecord(override) ? shownType(collections[collection]?.fields[name], override) : undefined
      if (type === undefined || !isRecord(override)) return []
      const problem =
        (code: string) =>
        ({ path, cause, hint }: { path: string; cause: string; hint: string }): PresetProblem => ({
          code,
          message: `preset: collectionsUi "${collection}" field "${path}": ${cause}`,
          hint,
        })
      return [
        ...boundConflicts(type, override.options, name).map(problem('preset/field-bounds-conflict')),
        ...valueRuleProblems(type, override.options, name).map(problem('preset/field-rule-unusable')),
      ]
    })
  })
}
