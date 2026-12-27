import { ConditionSchemaError, checkCondition } from '../condition-schema'
import { isRecord } from './module-config'

function nestedFields(field: Record<string, unknown>): Record<string, unknown> | undefined {
  if (isRecord(field.fields)) return field.fields
  const options = field.options
  return isRecord(options) && isRecord(options.fields) ? options.fields : undefined
}

function conditionProblem(condition: unknown): string | undefined {
  try {
    checkCondition(condition)
  } catch (error) {
    if (!(error instanceof ConditionSchemaError)) throw error
    return error.remedy === undefined ? error.message : `${error.message}; ${error.remedy}`
  }
  return undefined
}

function walk(fields: Record<string, unknown>, path: string, found: string[], collection: string): void {
  for (const [name, field] of Object.entries(fields)) {
    if (!isRecord(field)) continue
    const at = path ? `${path}.${name}` : name
    if (field.condition !== undefined) {
      const problem = conditionProblem(field.condition)
      if (problem !== undefined)
        found.push(`collectionsUi "${collection}" field "${at}" cannot be shown, because ${problem}`)
    }
    const nested = nestedFields(field)
    if (nested) walk(nested, at, found, collection)
  }
}

/**
 * The field conditions in the `fieldOverrides` of `collectionsUi`, the one place a collection field gets a
 * condition, that the admin cannot evaluate: a condition of the wrong shape, or a `regexp` that is not a valid
 * pattern with the `u` flag, which the admin evaluates it with, so the field would never show. Each message names
 * the collection and the field, a nested one as `items.note`.
 */
export function conditionPatternProblems(collectionsUi: Record<string, unknown> | undefined): string[] {
  const found: string[] = []
  for (const [name, ui] of Object.entries(collectionsUi ?? {})) {
    if (isRecord(ui) && isRecord(ui.fieldOverrides)) walk(ui.fieldOverrides, '', found, name)
  }
  return found
}

/** The fields the model of a collection requires that get a condition in `fieldOverrides`; a write that needs them refuses while one is empty, shown or not. */
export function requiredConditionFields(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
): { collection: string; field: string }[] {
  return Object.entries(collectionsUi ?? {}).flatMap(([collection, ui]) => {
    const overrides = isRecord(ui) ? ui.fieldOverrides : undefined
    if (!isRecord(overrides)) return []
    return Object.entries(overrides).flatMap(([field, override]) => {
      const model = collections[collection]?.fields[field]
      return isRecord(override) && override.condition !== undefined && isRecord(model) && model.required === true
        ? [{ collection, field }]
        : []
    })
  })
}
