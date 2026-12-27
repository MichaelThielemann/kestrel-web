import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { ActionDeps } from '../actions/types'
import type { DeliveryEntry, PathPreview } from '../types/api'
import { askCoveringRule, PARENT_FIELD, previewBody, SLUG_FIELD } from './usePathPreview'

/** The stored document's own address parts, as the last save left them. */
export interface SavedAddress {
  collection: string
  id: string
  locale: string
  slug: string
  /** `undefined` when the collection has no parent field. */
  parent?: string | null
}

/** The `SavedAddress` of a document, from its stored values; null when it has no slug field. */
export function savedAddress(
  collection: string,
  id: string,
  locale: string,
  values: Record<string, unknown>,
  fields: readonly string[],
): SavedAddress | null {
  if (!fields.includes(SLUG_FIELD)) return null
  const slug = values[SLUG_FIELD]
  const parent = values[PARENT_FIELD]
  return {
    collection,
    id,
    locale,
    slug: typeof slug === 'string' ? slug : '',
    ...(fields.includes(PARENT_FIELD) ? { parent: typeof parent === 'string' && parent !== '' ? parent : null } : {}),
  }
}

/**
 * The address of an entry when a stored redirect rule sends it elsewhere, else null; asked anew whenever the delivery
 * is read again. That is the delivered address; a failed delivery has none, or still the one it had before, so there it
 * is the address the saved slug and parent give. A draft is never redirected, a withheld delivery says itself why the
 * address is not shown, and a failed request keeps the last answer.
 */
export function useDeliveredRedirect(
  deps: Pick<ActionDeps, 'api' | 'capabilities'>,
  delivered: () => DeliveryEntry | null,
  saved: () => SavedAddress | null,
): Ref<string | null> {
  const redirected = ref<string | null>(null)
  let asked: string | null = null
  let request = 0

  async function savedPath(): Promise<string | null> {
    const address = saved()
    if (address === null || !deps.capabilities.hasVerb(address.collection, 'previewPath')) return null
    const body = previewBody({ id: address.id, slug: address.slug, locale: address.locale, parent: address.parent })
    return (
      await deps.api<PathPreview>(deps.capabilities.verbRoute(address.collection, 'previewPath'), {
        body,
        quiet: true,
        changesNothing: true,
      })
    ).path
  }

  async function ask(): Promise<void> {
    const entry = delivered()
    const current = ++request
    if (entry === null || entry.state === 'draft' || entry.state === 'withheld') {
      asked = null
      redirected.value = null
      return
    }
    try {
      const path = (entry.state === 'error' ? await savedPath() : null) ?? entry.path ?? null
      if (current !== request) return
      if (path !== asked) redirected.value = null
      asked = path
      if (path === null) return
      const rule = await askCoveringRule(deps, path)
      if (current === request) redirected.value = rule !== null ? path : null
    } catch {
      return
    }
  }

  watch(
    [delivered, () => JSON.stringify(saved())],
    () => {
      void ask()
    },
    { immediate: true },
  )

  return redirected
}
