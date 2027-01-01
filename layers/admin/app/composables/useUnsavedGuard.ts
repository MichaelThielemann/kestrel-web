import {
  matchedRouteKey,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRouter,
  type RouteLocationNormalized,
  type Router,
} from 'vue-router'
import { currentQuestion, useConfirmQuestion, type Question } from './useConfirmQuestion'
import { isLeavingForAccount } from '../utils/account-state'

const BYPASS_TTL_MS = 2000

interface Guarded {
  question: () => Question
  written: boolean
  beforeWrite: () => Question
}

const dirtyChecks = new Map<() => boolean, Guarded>()
const givenUp = new Set<() => boolean>()
let bypassUntil = 0
let declined = 0

export function hasUnsavedChanges(): boolean {
  return [...dirtyChecks.keys()].some((check) => check())
}

/** Lets the next navigation leave a page with unsaved changes without asking, for a discard the person already confirmed. */
export function allowDiscard(): void {
  bypassUntil = Date.now() + BYPASS_TTL_MS
}

/**
 * Asks before unsaved changes are dropped, once for each input that would be lost. Only a yes to all of them lets
 * the navigation that follows pass the route guards. `ask` is given the question of the input in turn. With
 * `passNext: false` the guards stay closed: a step that may still be refused calls `allowDiscard` once it leaves.
 */
export async function confirmDiscard(
  ask: (own: Question) => Promise<boolean>,
  { passNext = true }: { passNext?: boolean } = {},
): Promise<boolean> {
  const unsaved = [...dirtyChecks].filter(([check]) => check())
  if (unsaved.length === 0) return true
  for (const [check, { question }] of unsaved) {
    if (check() && !(await ask(question()))) return false
  }
  if (passNext) allowDiscard()
  return true
}

/**
 * Asks, before a write that ends in a navigation, about what that navigation would drop beside the written input.
 * Resolves to null when the person stays. Otherwise the navigation passes those guards. Call the result after the
 * navigation, or when the write led to none, so that they ask again.
 */
export async function confirmBeforeWrite(ask: (own: Question) => Promise<boolean>): Promise<(() => void) | null> {
  const dropped = [...dirtyChecks].filter(([check, { written }]) => !written && check())
  const [first] = dropped
  if (!first) return () => {}
  if (!(await ask(first[1].beforeWrite()))) return null
  for (const [check] of dropped) givenUp.add(check)
  return () => {
    for (const [check] of dropped) givenUp.delete(check)
  }
}

function historyPosition(): number | undefined {
  const state: unknown = typeof window === 'undefined' ? null : window.history.state
  if (typeof state !== 'object' || state === null || !('position' in state)) return undefined
  return typeof state.position === 'number' ? state.position : undefined
}

const replaced = new WeakMap<Router, string | null>()

function noteReplacements(router: Router): void {
  if (replaced.has(router)) return
  replaced.set(router, null)
  const push = router.push.bind(router)
  const replace = router.replace.bind(router)
  router.push = (to) => {
    replaced.set(router, null)
    return push(to)
  }
  router.replace = (to) => {
    replaced.set(router, router.resolve(to).fullPath)
    return replace(to)
  }
}

export interface UnsavedGuardOptions {
  /** True while a navigation may pass whatever is unsaved. */
  skip?: () => boolean
  /** True while the input is being written: a navigation passes, closing the tab still warns. */
  saving?: () => boolean
  /** Whether an update of the current route drops the input. Without it every update to another address does. */
  updateDrops?: (to: RouteLocationNormalized, from: RouteLocationNormalized) => boolean
  /** The input is what the page's own writes store or remove, so `confirmBeforeWrite` leaves it out. */
  written?: boolean
  /** What `confirmBeforeWrite` asks in place of `question`, where the write changes what leaving means. */
  beforeWrite?: () => Question
}

/**
 * Keeps unsaved changes from being left behind by a navigation. The navigation is refused at once, so that the
 * address stays or returns to where it was, and it is made again when the question is confirmed. Only the latest
 * of several navigations is made. Closing or reloading the tab asks with the browser's own warning.
 * A component outside every page has no navigation to refuse and only warns about the tab.
 * The first guard wraps the router's `push` and `replace` to record which of the two a refused navigation was. The
 * wrapper stays as long as the router: taking it off would also take off any wrapper put around it since.
 */
export function useUnsavedGuard(
  isDirty: () => boolean,
  question: () => Question,
  options: UnsavedGuardOptions = {},
): void {
  const {
    skip = () => false,
    saving = () => false,
    updateDrops = () => true,
    written = false,
    beforeWrite = question,
  } = options
  const guarded = { question, written, beforeWrite }
  const router = useRouter()
  noteReplacements(router)
  const ask = useConfirmQuestion()
  let position = historyPosition()
  let replay: { path: string; run: () => void } | null = null
  let confirmed: { path: string; after: number } | null = null
  let mounted = true
  function forget(): void {
    confirmed = null
    givenUp.delete(isDirty)
  }
  const stop = router.afterEach((_to, _from, failure) => {
    if (failure) {
      if (mounted) dirtyChecks.set(isDirty, guarded)
      if (currentQuestion() === null) forget()
      return
    }
    bypassUntil = 0
    forget()
    position = historyPosition()
  })
  const stopErrors = router.onError(forget)
  dirtyChecks.set(isDirty, guarded)
  function warn(event: BeforeUnloadEvent): void {
    if (!isDirty() || skip() || isLeavingForAccount()) return
    event.preventDefault()
    event.returnValue = ''
  }
  onMounted(() => window.addEventListener('beforeunload', warn))
  onUnmounted(() => {
    window.removeEventListener('beforeunload', warn)
    mounted = false
    dirtyChecks.delete(isDirty)
    givenUp.delete(isDirty)
    replay = null
    stop()
    stopErrors()
  })

  function again(to: RouteLocationNormalized): { path: string; run: () => void } {
    const path = to.fullPath
    const reached = historyPosition()
    const steps = reached === undefined || position === undefined ? 0 : reached - position
    if (steps !== 0) return { path, run: () => router.go(steps) }
    if (replaced.get(router) === path)
      return {
        path,
        run: () => {
          router.replace(path).catch(() => {})
        },
      }
    return {
      path,
      run: () => {
        router.push(path).catch(() => {})
      },
    }
  }

  function passes(to: RouteLocationNormalized): boolean {
    if (Date.now() < bypassUntil || skip() || saving() || givenUp.has(isDirty) || !isDirty()) return true
    return confirmed?.path === to.fullPath && confirmed.after === declined
  }

  function allowed(to: RouteLocationNormalized): boolean {
    if (passes(to)) return true
    const waiting = replay !== null
    if (!waiting && currentQuestion() !== null) return false
    replay = again(to)
    if (waiting) return false
    void ask(question()).then((yes) => {
      const latest = replay
      replay = null
      if (!yes) declined += 1
      if (!yes || !latest) return
      confirmed = { path: latest.path, after: declined }
      latest.run()
    })
    return false
  }

  if (!inject(matchedRouteKey, null)?.value) return
  onBeforeRouteLeave((to) => {
    if (!allowed(to)) return false
    dirtyChecks.delete(isDirty)
  })
  onBeforeRouteUpdate((to, from) => {
    if (to.fullPath === from.fullPath) {
      dirtyChecks.set(isDirty, guarded)
      return
    }
    if (updateDrops(to, from) && !allowed(to)) return false
  })
}
