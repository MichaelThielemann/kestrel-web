import { onUnmounted, ref, watch } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { inBlocks } from '../utils/in-blocks'
import { livePages, ruleNotes, uncheckedNotes } from '../utils/redirect-hints'
import type { LivePage } from '../utils/redirect-hints'
import type { RowNote } from '../utils/row-notes'
import { PATHS_PER_REQUEST } from './usePathPreview'

const DEBOUNCE_MS = 600

interface RuleDraft {
  from?: unknown
  to?: unknown
  status?: unknown
}

/** The rules of the redirects form as far as they are typed. */
export function draftRules(value: unknown): { from?: string; to?: string; status?: string | number }[] {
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

/** The rules of the redirects editor. */
export interface RedirectRules {
  /** The field that holds them; undefined while it is not known. */
  field: () => string | undefined
  /** The rules as the form holds them. */
  rules: () => unknown
  /** The primary content language. */
  primary: () => string
}

/**
 * Which rules of the redirects editor redirect a live page, per row: asks `redirects.match` about the live page paths
 * with the rules as the form holds them, debounced per change. Nothing without the match pipeline or the page tree.
 */
export function useRedirectRuleHints(
  deps: Pick<ActionDeps, 'api' | 'capabilities' | 't'>,
  { field, rules, primary }: RedirectRules,
) {
  const notes = ref<Record<string, Record<number, RowNote>>>({})
  const available = deps.capabilities.has('matchRedirects') && deps.capabilities.hasVerb('pages', 'tree')
  let pages: LivePage[] | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0

  const noted = (list: string, found: Record<number, RowNote>) => {
    notes.value = { [list]: found }
  }

  async function match(
    list: string,
    paths: string[],
    drafts: ReturnType<typeof draftRules>,
  ): Promise<RedirectsMatchAnswer | null> {
    try {
      return await deps.api<RedirectsMatchAnswer>(deps.capabilities.route('matchRedirects'), {
        body: { paths, [list]: drafts },
        quiet: true,
        changesNothing: true,
      })
    } catch {
      return null
    }
  }

  async function load(): Promise<void> {
    const list = field()
    if (list === undefined) return
    const current = ++request
    const drafts = draftRules(rules())
    try {
      if (pages === null) {
        const tree = await deps.api<PageTreeNode[]>(deps.capabilities.verbRoute('pages', 'tree'))
        pages = livePages(tree, primary())
      }
    } catch {
      if (current === request) noted(list, uncheckedNotes(deps.t, drafts, {}))
      return
    }
    const blocks = inBlocks(
      pages.map((p) => p.path),
      PATHS_PER_REQUEST,
    )
    const answers = await Promise.all((blocks.length ? blocks : [[]]).map((paths) => match(list, paths, drafts)))
    if (current !== request) return
    const answered = answers.filter((answer) => answer !== null)
    const found = ruleNotes(deps.t, pages, {
      matches: answered.flatMap((a) => a.matches),
      skippedRules: answered[0]?.skippedRules ?? [],
    })
    noted(list, answered.length === answers.length ? found : uncheckedNotes(deps.t, drafts, found))
  }

  function forgetChanged(now: string, was: string | undefined): void {
    const after = boundaryCast<unknown[]>(JSON.parse(now), 'json')
    const before = boundaryCast<unknown[]>(JSON.parse(was ?? '[]'), 'json')
    const list = field()
    const said = list === undefined ? undefined : notes.value[list]
    if (list === undefined || said === undefined) return
    const kept = Object.entries(said).filter(
      ([row]) => JSON.stringify(after[Number(row)]) === JSON.stringify(before[Number(row)]),
    )
    noted(list, Object.fromEntries(kept))
  }

  const stop = watch(
    () => JSON.stringify(draftRules(rules())),
    (now, was) => {
      forgetChanged(now, was)
      clearTimeout(timer)
      if (!available) return
      timer = setTimeout(() => {
        void load()
      }, DEBOUNCE_MS)
    },
    { immediate: true },
  )

  onUnmounted(() => {
    stop()
    clearTimeout(timer)
    timer = undefined
  })

  return notes
}
