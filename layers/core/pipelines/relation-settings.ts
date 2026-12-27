import { storageTypeOf, STORAGE_FIELD_TYPES } from '../field-types'
import type { FieldTypes } from '../field-types'
import { isRecord } from './module-config'
import type { PresetProblem, PresetWarning } from './checkPreset'

interface Judged {
  problem?: PresetProblem
  warning?: PresetWarning
}

function judge(where: string, model: unknown, override: Record<string, unknown>, fieldTypes: FieldTypes): Judged {
  const storage = storageTypeOf(model, fieldTypes)
  if (storage === undefined || !(STORAGE_FIELD_TYPES as readonly string[]).includes(storage)) return {}
  const target = storage === 'ref' && isRecord(model) && typeof model.to === 'string' ? model.to : ''
  const reference = target !== '' && target !== 'media'
  const relation = isRecord(override.relation) ? override.relation : undefined
  if (reference) {
    if (relation?.many !== true) return {}
    return {
      problem: {
        code: 'preset/relation-many',
        message: `preset: ${where} sets relation.many, but a collection field stores one id`,
        hint: 'remove many; keep a list in a block prop or a repeater row',
      },
    }
  }
  const stored = storage !== 'ref' ? storage : target === 'media' ? 'ref to media' : 'a ref without "to"'
  if (override.type === 'relation') {
    const untargeted = storage === 'ref' && target === ''
    return {
      problem: {
        code: untargeted ? 'preset/relation-without-target' : 'preset/relation-without-reference',
        message: `preset: ${where} is shown as "relation", but the model stores it as ${stored}, so the relation has no target collection`,
        hint: untargeted
          ? 'set "to" on the model field to the target collection, or remove type and relation from the override'
          : 'declare the field as a ref to the target collection, or remove type and relation from the override',
      },
    }
  }
  if (relation === undefined) return {}
  return {
    warning: {
      code: 'preset/relation-settings-unused',
      message: `preset: ${where} sets relation, but the model stores it as ${stored}, so these settings have no effect`,
      hint: 'remove relation from the override',
    },
  }
}

/**
 * The relation settings in the `fieldOverrides` of `collectionsUi`, judged by the storage type of the field.
 * `problems` are those that cannot work: `relation.many` on a `ref` to a collection, and a field shown as
 * `relation` that is no such `ref`. `warnings` are `relation` settings on any other field, which have no effect.
 * Overrides of repeater rows are not judged.
 */
export function relationSettingFindings(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): { problems: PresetProblem[]; warnings: PresetWarning[] } {
  const judged = Object.entries(collectionsUi ?? {}).flatMap(([name, ui]) => {
    if (!isRecord(ui) || !isRecord(ui.fieldOverrides)) return []
    return Object.entries(ui.fieldOverrides).map(([field, override]) =>
      isRecord(override)
        ? judge(`collectionsUi "${name}" field "${field}"`, collections[name]?.fields[field], override, fieldTypes)
        : {},
    )
  })
  return {
    problems: judged.flatMap(({ problem }) => problem ?? []),
    warnings: judged.flatMap(({ warning }) => warning ?? []),
  }
}
