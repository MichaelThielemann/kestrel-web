import { computed, onMounted, onUnmounted } from 'vue'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities, type CapabilitiesApi } from '#kestrel-admin/composables/useCapabilities'
import { useSystemTabs } from '#kestrel-admin/composables/useSystemTabs'
import {
  SYSTEM_AREAS,
  runningSystemRequests,
  systemAttentionStores,
  type AreaOrder,
  type AreaOutcome,
  type SystemAnswers,
  type SystemArea,
} from './systemAttentionState'
import { replicationNoteNeedsAction } from '../utils/replication-note-body'
import { replicationNotes } from '../utils/replication-notes'

const TICK_MS = 30_000
const FRESH_MS = 10_000
const SLOW_MS = 300_000
const REQUEST_TIMEOUT_MS = 20_000

interface AreaRule<A extends SystemArea> {
  granted: (capabilities: CapabilitiesApi) => boolean
  route: (capabilities: CapabilitiesApi) => ReturnType<CapabilitiesApi['route']>
  every: number
  needsAction: (answer: SystemAnswers[A]) => boolean
  isError?: (answer: SystemAnswers[A]) => boolean
}

type AreaRules = { [A in SystemArea]: AreaRule<A> }

const RULES: AreaRules = {
  events: {
    granted: (c) => c.has('eventsDeliveryStatus'),
    route: (c) => c.route('eventsDeliveryStatus'),
    every: FRESH_MS,
    needsAction: (s) => s.scope === 'store' && s.dead > 0,
  },
  delivery: {
    granted: (c) => c.has('pagesStaleStatus'),
    route: (c) => c.route('pagesStaleStatus'),
    every: SLOW_MS,
    needsAction: (s) => s.failed > 0,
  },
  images: {
    granted: (c) => c.has('imagesStatus'),
    route: (c) => c.route('imagesStatus'),
    every: SLOW_MS,
    needsAction: (s) => s.failed.variants > 0,
  },
  replication: {
    granted: (c) => c.has('replicationStatus'),
    route: (c) => c.route('replicationStatus'),
    every: SLOW_MS,
    needsAction: (s) => replicationNotes(s).some(replicationNoteNeedsAction),
    isError: (s) => replicationNotes(s).some((note) => note.tone === 'error' && replicationNoteNeedsAction(note)),
  },
  migrations: {
    granted: (c) => c.has('listMigrations'),
    route: (c) => c.route('listMigrations'),
    every: SLOW_MS,
    needsAction: (s) => s.pending.length > 0,
  },
}

/** The ways a request a page has sent ends; an answer older than the one held is dropped. */
export interface AreaRequest<A extends SystemArea> {
  answer: (value: SystemAnswers[A]) => void
  /** The endpoint does not exist: the area is forgotten. */
  unavailable: () => void
  /** The request failed: a missing endpoint forgets the area, any other failure keeps the last value and asks again soon, less often while it keeps failing. */
  failed: (error?: unknown) => void
}

export interface SystemAttentionOptions {
  /** Load on mount and poll while the document is visible. Defaults to `false`. */
  poll?: boolean
}

/**
 * What the system page has something to do about, for the admin rail, the tabs and the overview. `areas` names the areas
 * whose right the account has, whose tab it can open and whose last answer asks for action: dead events of the
 * persistent queue, failed static re-renders, failed image variants, a replication note that needs action, pending
 * content migrations. `errors` names those of them whose answer reports an error. The state is shared by every caller; an answer is applied only when its request started after
 * the request of the answer applied last, and a failed request keeps the last value and raises nothing, and is asked again after 30 seconds, twice as long
 * after each further failure, at most every five minutes.
 *
 * With `poll`, each area with a right and a tab is asked on mount, events every 30 seconds and the others at most
 * every five minutes while the document is visible, all as background requests, so they do not keep an idle session
 * alive; the timer and the listener end with the component.
 */
export function useSystemAttention(options: SystemAttentionOptions = {}) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { visibleTabs } = useSystemTabs()
  const { answers, orders } = systemAttentionStores()
  const nuxtApp = useNuxtApp()

  const granted = (area: SystemArea) => RULES[area].granted(capabilities)
  const askable = (area: SystemArea) => granted(area) && visibleTabs.value.includes(area)

  function orderOf(area: SystemArea): AreaOrder {
    orders.value[area] ??= { latest: 0, applied: 0, askedAt: null, failures: 0 }
    return orders.value[area]
  }

  function forget(area: SystemArea): void {
    answers.value[area] = undefined
  }

  function begin<A extends SystemArea>(area: A): AreaRequest<A> {
    const order = orderOf(area)
    const seq = ++order.latest
    order.askedAt = Date.now()
    const current = () => {
      if (seq < order.applied) return false
      order.applied = seq
      order.failures = 0
      return true
    }
    return {
      answer: (value) => {
        if (current()) answers.value[area] = value
      },
      unavailable: () => {
        if (current()) forget(area)
      },
      failed: (error) => {
        if (seq < order.applied) return
        if (apiErrorCode(error) !== 'NOT_FOUND') order.failures++
        else if (current()) forget(area)
      },
    }
  }

  async function request<A extends SystemArea>(area: A): Promise<AreaOutcome> {
    const sent = begin(area)
    if (!granted(area)) {
      sent.unavailable()
      return { ok: false, error: null }
    }
    try {
      sent.answer(
        await api<SystemAnswers[A]>(RULES[area].route(capabilities), { background: true, timeout: REQUEST_TIMEOUT_MS }),
      )
      return { ok: true }
    } catch (error) {
      sent.failed(error)
      return { ok: false, error }
    }
  }

  async function refresh(area: SystemArea): Promise<void> {
    await request(area)
  }

  function inFlight(): Map<SystemArea, Promise<AreaOutcome>> {
    return runningSystemRequests(nuxtApp)
  }

  function join(area: SystemArea): Promise<AreaOutcome> {
    const held = inFlight()
    let pending = held.get(area)
    if (!pending) {
      pending = request(area).finally(() => {
        held.delete(area)
      })
      held.set(area, pending)
    }
    return pending
  }

  const askedWithin = (area: SystemArea, ms: number) => {
    const askedAt = orders.value[area]?.askedAt ?? null
    return askedAt !== null && Date.now() - askedAt < ms
  }

  async function read(area: SystemArea): Promise<AreaOutcome> {
    if (
      !inFlight().has(area) &&
      answers.value[area] !== undefined &&
      !orders.value[area]?.failures &&
      askedWithin(area, FRESH_MS)
    )
      return { ok: true }
    return join(area)
  }

  function answer<A extends SystemArea>(area: A): SystemAnswers[A] | null {
    return granted(area) ? (answers.value[area] ?? null) : null
  }

  function needsAction<A extends SystemArea>(area: A): boolean {
    const value = answer(area)
    return value !== null && RULES[area].needsAction(value)
  }

  function hasError<A extends SystemArea>(area: A): boolean {
    const value = answer(area)
    return value !== null && RULES[area].isError?.(value) === true
  }

  const areas = computed<SystemArea[]>(() => SYSTEM_AREAS.filter((area) => askable(area) && needsAction(area)))
  const errors = computed<SystemArea[]>(() => areas.value.filter(hasError))

  let timer: ReturnType<typeof setTimeout> | null = null
  let onVisibility: (() => void) | null = null

  function clearTimer(): void {
    if (timer === null) return
    clearTimeout(timer)
    timer = null
  }

  function wait(area: SystemArea): number {
    const failures = orders.value[area]?.failures ?? 0
    return failures > 0 ? Math.min(TICK_MS * 2 ** (failures - 1), SLOW_MS) : RULES[area].every
  }

  const due = (area: SystemArea) => askable(area) && !askedWithin(area, wait(area))

  function tick(): void {
    clearTimer()
    for (const area of SYSTEM_AREAS.filter(due)) void join(area)
    if (document.hidden) return
    timer = setTimeout(tick, TICK_MS)
  }

  if (options.poll) {
    onMounted(() => {
      onVisibility = () => {
        if (document.hidden) clearTimer()
        else tick()
      }
      document.addEventListener('visibilitychange', onVisibility, { passive: true })
      tick()
    })
    onUnmounted(() => {
      clearTimer()
      if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
      onVisibility = null
    })
  }

  return { areas, errors, answer, begin, read, refresh }
}
