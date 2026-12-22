import { computed, onUnmounted, ref, watch } from 'vue'
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { PathPreview, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'

const DEBOUNCE_MS = 250

/** The keys of the fields that hold a document's own path segment and the page above it. */
export const SLUG_FIELD = 'slug'
export const PARENT_FIELD = 'parent'

export interface PathPreviewSource {
  collection: string
  id: string
  locale: () => string
  slug: () => string
  /** The parent page the form holds: an id, `null` for top level, `undefined` when the collection has no parent field. */
  parent: () => string | null | undefined
  /** Whether the form's status makes the document live, so a path it cannot reach is worth naming. */
  live: () => boolean
}

export interface PathPreviewState {
  /** The public path the document would get with the form's values, `null` while unknown or unavailable. */
  preview: Ref<PathPreview | null>
  /** Why a live document would not be reachable at its path, other than a taken path; `null` otherwise. */
  unreachable: ComputedRef<string | null>
  /** The stored redirect rule that sends the previewed path elsewhere, `null` when none does or the rules cannot be asked. */
  covering: Ref<CoveringRule | null>
}

export interface CoveringRule {
  from: string
  to: string
}

export const pathPreviewKey = Symbol('kestrel.pathPreview') as InjectionKey<PathPreviewState>

/** The stored redirect rule that sends `path` elsewhere; null when none does or the rules cannot be asked. */
export async function coveringRule(deps: Pick<ActionDeps, 'api' | 'capabilities'>, path: string): Promise<CoveringRule | null> {
  if (!deps.capabilities.has('matchRedirects')) return null
  try {
    const answer = await deps.api<RedirectsMatchAnswer>(deps.capabilities.route('matchRedirects'), { body: { paths: [path] } })
    const rule = answer.matches[0]?.rule
    return rule ? { from: rule.from, to: rule.to } : null
  } catch {
    return null
  }
}

/** Asks `site-default` for the public path the form's slug and parent would give the document, debounced per change; nothing without the collection's `previewPath` verb. */
export function usePathPreview(deps: Pick<ActionDeps, 'api' | 'capabilities'>, source: PathPreviewSource): PathPreviewState {
  const preview = ref<PathPreview | null>(null)
  const covering = ref<CoveringRule | null>(null)
  const available = deps.capabilities.hasVerb(source.collection, 'previewPath')
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0

  async function load(slug: string, locale: string, parent: string | null | undefined): Promise<void> {
    const current = ++request
    const body = { slug, locale, ...(source.id === 'new' ? {} : { id: source.id }), ...(parent === undefined ? {} : { parent }) }
    try {
      const result = await deps.api<PathPreview>(deps.capabilities.verbRoute(source.collection, 'previewPath'), { body })
      const rule = await coveringRule(deps, result.path)
      if (current !== request) return
      preview.value = result
      covering.value = rule
    } catch {
      if (current === request) {
        preview.value = null
        covering.value = null
      }
    }
  }

  const stop = watch(
    () => [source.slug(), source.locale(), source.parent()] as const,
    ([slug, locale, parent]) => {
      clearTimeout(timer)
      if (!available || slug === '') {
        request++
        preview.value = null
        covering.value = null
        return
      }
      timer = setTimeout(() => { void load(slug, locale, parent) }, DEBOUNCE_MS)
    },
    { immediate: true },
  )

  onUnmounted(() => {
    stop()
    clearTimeout(timer)
    timer = undefined
  })

  const unreachable = computed(() => {
    const current = preview.value
    if (current === null || current.reachable || current.conflict !== null || !source.live()) return null
    return current.reason
  })

  return { preview, unreachable, covering }
}
