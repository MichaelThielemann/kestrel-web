import { reactive, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible, validateField } from '#kestrel-admin/utils/kestrel'
import type { Translate } from '../actions/types'
import { validationText } from '../utils/validation-text'
import { asFieldDef, blocksOf } from '../utils/edit-form'
import type { BlockRow } from '../utils/block-tree'
import type { RowErrorMap } from '../utils/row-errors'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'

const BLOCK_SCOPE_PREFIX = 'blocks:'

/** The key under which the fields of one block report `markInvalid`; no field name starts with it. */
export const blockScopeKey = (blockId: string) => `${BLOCK_SCOPE_PREFIX}${blockId}`

/** `alias` marks the refusal of the block's alias, which belongs to the folded alias section and not to a field. */
export type BlockErrors = Map<string, { field?: string; message: string; path?: string[]; alias?: true }[]>
export type RowErrors = Record<string, RowErrorMap>

export interface UseEditFormValidationOptions {
  fields: Ref<Record<string, SerializedField>>
  values: Record<string, unknown>
  blocksField: ComputedRef<string>
  t: Translate
  lang?: () => string
}

export function useEditFormValidation(opts: UseEditFormValidationOptions) {
  const { fields, values, blocksField, t, lang } = opts

  const errors = reactive<Record<string, string>>({})
  const errorReasons = reactive<Record<string, string>>({})
  const blockErrors = ref<BlockErrors>(new Map())
  const rowErrors = reactive<RowErrors>({})

  interface HeldInput { label?: string; message?: string }
  const invalidInputs = new Map<string, Map<symbol, HeldInput>>()

  function markInvalid(key: string, token: symbol, invalid: boolean, label?: string, message?: string) {
    const tokens = invalidInputs.get(key) ?? new Map<symbol, HeldInput>()
    if (invalid) tokens.set(token, { label, message })
    else tokens.delete(token)
    if (tokens.size > 0) invalidInputs.set(key, tokens)
    else invalidInputs.delete(key)
  }

  const holdsInvalidInput = (key: string) => (invalidInputs.get(key)?.size ?? 0) > 0

  function invalidLabels(key: string): string[] {
    return [...(invalidInputs.get(key)?.values() ?? [])].map((held) => held.label).filter((label): label is string => label !== undefined)
  }

  function heldMessage(key: string): string {
    return [...(invalidInputs.get(key)?.values() ?? [])].find((held) => held.message)?.message ?? t('validation.invalidJson')
  }

  function problemText(field: SerializedField, value: unknown): string {
    const problem = validateField(asFieldDef(field), value)
    return problem ? validationText(t, lang?.(), problem) : ''
  }

  function validateOne(name: string) {
    const field = fields.value[name]
    if (!field) return
    Reflect.deleteProperty(errorReasons, name)
    errors[name] = isFieldVisible(field, values) ? problemText(field, values[name]) : ''
  }

  function validateAll(): boolean {
    let ok = true
    for (const [name, field] of Object.entries(fields.value)) {
      Reflect.deleteProperty(errorReasons, name)
      if (!isFieldVisible(field, values)) { errors[name] = ''; continue }
      const own = problemText(field, values[name])
      const held = holdsInvalidInput(name)
      errors[name] = own || (held && field.type !== 'repeater' ? heldMessage(name) : '')
      if (own || held) ok = false
    }
    return ok
  }

  function validateBlocksClientSide(): boolean {
    if (!blocksField.value) return true
    const { blocks: defs } = useBlocks()
    const byName = Object.fromEntries(defs.value.map((d) => [d.name, d]))
    const map: BlockErrors = new Map()
    function walk(arr: BlockRow[]) {
      for (const b of arr) {
        const def = byName[b.type]
        const list: { field?: string; message: string }[] = []
        const props = b.props ?? {}
        for (const [name, field] of Object.entries(def?.fields ?? {})) {
          if (!isFieldVisible(field, props)) continue
          const msg = problemText(field, props[name])
          if (msg) list.push({ field: name, message: msg })
        }
        for (const held of invalidInputs.get(blockScopeKey(b.id))?.values() ?? []) {
          const text = held.message ?? t('validation.invalidJson')
          list.push({ message: held.label ? `${held.label}: ${text}` : text })
        }
        if (list.length) map.set(b.id, list)
        if (b.slots) for (const sub of Object.values(b.slots)) if (Array.isArray(sub)) walk(boundaryCast<BlockRow[]>(sub, 'json'))
      }
    }
    walk(blocksOf(values, blocksField.value))
    blockErrors.value = map
    return map.size === 0
  }

  return { errors, errorReasons, blockErrors, rowErrors, validateOne, validateAll, validateBlocksClientSide, markInvalid, invalidLabels }
}
