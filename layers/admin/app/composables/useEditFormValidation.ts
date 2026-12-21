import { computed, reactive, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible, validateField } from '#kestrel-admin/utils/kestrel'
import type { Translate } from '../actions/types'
import { pluralRule, validationText } from '../utils/validation-text'
import { asFieldDef, blocksOf } from '../utils/edit-form'
import { blockTypeLabel, type BlockRow } from '../utils/block-tree'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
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

  const OVER_LIMIT_KEYS: readonly string[] = ['validation.overItems', 'validation.overFiles', 'validation.overChoices']
  const overLimit = (field: SerializedField, value: unknown): string | undefined => {
    const problem = validateField(asFieldDef(field), value)
    return problem !== null && OVER_LIMIT_KEYS.includes(problem.key) ? validationText(t, lang?.(), problem) : undefined
  }
  const fieldName = (name: string, field: SerializedField) => resolveLocalized(field.label, lang?.() ?? 'en') ?? humanizeFieldName(name)

  const storedLimits = computed(() => {
    const found: { blockId?: string; where: string; message: string }[] = []
    for (const [name, field] of Object.entries(fields.value)) {
      const message = name === blocksField.value || !isFieldVisible(field, values) ? undefined : overLimit(field, values[name])
      if (message !== undefined) found.push({ where: fieldName(name, field), message })
    }
    if (!blocksField.value) return found
    const byName = Object.fromEntries(useBlocks().blocks.value.map((d) => [d.name, d]))
    const walk = (list: BlockRow[]) => {
      for (const block of list) {
        const def = byName[block.type]
        const props = block.props ?? {}
        for (const [name, field] of Object.entries(def?.fields ?? {})) {
          const message = isFieldVisible(field, props) ? overLimit(field, props[name]) : undefined
          if (message !== undefined) found.push({ blockId: block.id, where: `${blockTypeLabel(block, def, lang?.() ?? 'en')} › ${fieldName(name, field)}`, message })
        }
        if (block.slots) for (const sub of Object.values(block.slots)) if (Array.isArray(sub)) walk(boundaryCast<BlockRow[]>(sub, 'json'))
      }
    }
    walk(blocksOf(values, blocksField.value))
    return found
  })
  const limitBlocks = computed(() => {
    const byBlock = new Map<string, string[]>()
    for (const entry of storedLimits.value) if (entry.blockId !== undefined) byBlock.set(entry.blockId, [...(byBlock.get(entry.blockId) ?? []), entry.message])
    return byBlock
  })
  const limitNotice = computed(() => {
    const entries = storedLimits.value
    if (!entries.length) return ''
    return t(`editor.storedOverLimit_${pluralRule(lang?.(), entries.length)}`, { count: entries.length, where: entries.map((entry) => entry.where).join('; ') })
  })

  return { errors, errorReasons, blockErrors, rowErrors, validateOne, validateAll, validateBlocksClientSide, markInvalid, invalidLabels, limitBlocks, limitNotice }
}
