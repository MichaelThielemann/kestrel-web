import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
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

/** The stored redirect rule that sends `path` elsewhere, null when none does or the role cannot ask; rejects when the request fails. */
export async function askCoveringRule(deps: Pick<ActionDeps, 'api' | 'capabilities'>, path: string): Promise<CoveringRule | null> {
  if (!deps.capabilities.has('matchRedirects')) return null
  const answer = await deps.api<RedirectsMatchAnswer>(deps.capabilities.route('matchRedirects'), { body: { paths: [path] }, quiet: true, changesNothing: true })
  const rule = answer.matches[0]?.rule
  return rule ? { from: rule.from, to: rule.to } : null
}

/** The body the `previewPath` verb takes: a document that is not stored yet goes without its id, a collection without a parent field without `parent`. */
export function previewBody(address: { id: string, slug: string, locale: string, parent: string | null | undefined }): Record<string, unknown> {
  const { id, slug, locale, parent } = address
  return { slug, locale, ...(id === 'new' ? {} : { id }), ...(parent === undefined ? {} : { parent }) }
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
    const body = previewBody({ id: source.id, slug, locale, parent })
    try {
      const result = await deps.api<PathPreview>(deps.capabilities.verbRoute(source.collection, 'previewPath'), { body, quiet: true, changesNothing: true })
      const rule = await askCoveringRule(deps, result.path).catch(() => null)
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
      if (!available || slug === '' || slug.length > SLUG_MAX_LENGTH) {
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
