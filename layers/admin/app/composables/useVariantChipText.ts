import { computed, type ComputedRef } from 'vue'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { canRetryVariants } from '../utils/variant-state'

export interface VariantChipInput {
  state: 'pending' | 'failed'
  stalled?: boolean
  done?: number
  total?: number
}

/** The compact and the full wording of a tile's variant state. */
export function useVariantChipText(input: () => VariantChipInput): {
  fullText: ComputedRef<string>
  shortText: ComputedRef<string>
} {
  const { t } = useT()
  const capabilities = useCapabilities()
  const canRetry = computed(() => canRetryVariants(capabilities))

  const fullText = computed(() => {
    const chip = input()
    if (chip.state === 'failed')
      return t(canRetry.value ? 'media.tile.variantsFailedRetry' : 'media.tile.variantsFailedAsk')
    if (chip.stalled) return t('media.tile.variantsStalled')
    return t('media.tile.variantsPending', { done: chip.done ?? 0, total: chip.total ?? 0 })
  })
  const shortText = computed(() => {
    const chip = input()
    if (chip.state === 'failed') return t('media.tile.variantsFailedShort')
    if (chip.stalled) return t('media.tile.variantsStalledShort')
    return `${chip.done ?? 0}/${chip.total ?? 0}`
  })
  return { fullText, shortText }
}
