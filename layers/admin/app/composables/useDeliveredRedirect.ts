import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { ActionDeps } from '../actions/types'
import type { DeliveryEntry } from '../types/api'
import { coveringRule } from './usePathPreview'

/** Whether a stored redirect rule sends the delivered address of an entry elsewhere, asked anew whenever the delivery is read again; a draft and an entry without a delivered path are never redirected. */
export function useDeliveredRedirect(deps: Pick<ActionDeps, 'api' | 'capabilities'>, delivered: () => DeliveryEntry | null): Ref<boolean> {
  const redirected = ref(false)
  let asked: string | null = null
  let request = 0

  watch(delivered, async (entry) => {
    const path = entry && entry.state !== 'draft' ? (entry.path ?? null) : null
    const current = ++request
    if (path !== asked) redirected.value = false
    asked = path
    if (path === null) return
    const rule = await coveringRule(deps, path)
    if (current === request) redirected.value = rule !== null
  }, { immediate: true })

  return redirected
}
