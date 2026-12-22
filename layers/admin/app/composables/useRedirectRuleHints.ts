import { onUnmounted, ref, watch } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { livePages, ruleNotes } from '../utils/redirect-hints'
import type { LivePage } from '../utils/redirect-hints'
import type { RowNote } from '../utils/row-notes'

const DEBOUNCE_MS = 600
const MAX_PATHS = 1000

interface RuleDraft { from?: unknown, to?: unknown, status?: unknown }

function draftRules(value: unknown): { from?: string, to?: string, status?: string | number }[] {
  if (!Array.isArray(value)) return []
  return value.map((entry) => {
    const rule = boundaryCast<RuleDraft>(entry ?? {}, 'json')
    return {
      ...(typeof rule.from === 'string' ? { from: rule.from } : {}),
      ...(typeof rule.to === 'string' ? { to: rule.to } : {}),
      ...(typeof rule.status === 'string' || typeof rule.status === 'number' ? { status: rule.status } : {}),
    }
  })
}

/**
 * Which rules of the redirects editor redirect a live page, per row: asks `redirects.match` about the live page paths
 * with the rules as the form holds them, debounced per change. Nothing without the match pipeline or the page tree.
 */
export function useRedirectRuleHints(deps: Pick<ActionDeps, 'api' | 'capabilities' | 't'>, rules: () => unknown, primary: () => string) {
  const notes = ref<Record<string, Record<number, RowNote>>>({})
  const available = deps.capabilities.has('matchRedirects') && deps.capabilities.hasVerb('pages', 'tree')
  let pages: LivePage[] | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0

  async function load(): Promise<void> {
    const current = ++request
    try {
      if (pages === null) {
        const tree = await deps.api<PageTreeNode[]>(deps.capabilities.verbRoute('pages', 'tree'))
        pages = livePages(tree, primary())
      }
      const sent = pages.slice(0, MAX_PATHS)
      const answer = await deps.api<RedirectsMatchAnswer>(deps.capabilities.route('matchRedirects'), { body: { paths: sent.map((p) => p.path), rules: draftRules(rules()) } })
      if (current === request) notes.value = { rules: ruleNotes(deps.t, sent, answer) }
    } catch {
      if (current === request) notes.value = {}
    }
  }

  const stop = watch(() => JSON.stringify(draftRules(rules())), () => {
    clearTimeout(timer)
    if (!available) return
    timer = setTimeout(() => { void load() }, DEBOUNCE_MS)
  }, { immediate: true })

  onUnmounted(() => {
    stop()
    clearTimeout(timer)
    timer = undefined
  })

  return notes
}
