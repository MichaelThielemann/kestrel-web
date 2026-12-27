import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from '../utils/capabilities'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSigningOut } from '#kestrel-admin/composables/useAuth'
import { PRESENCE_PEEK_BATCH } from '#kestrel-core/app/utils/presence-peek'
import { useAccountEpoch } from './useAccountReset'
import {
  PRESENCE_ACTIVITY_EVENTS,
  PRESENCE_EXPIRY_MS,
  PRESENCE_SETTLE_MS,
  PRESENCE_TOUCH_MS,
  presenceActive,
  presenceNames,
} from './presenceActivity'

const MAX_ID_LENGTH = 200
const FINAL_STATUSES = new Set([401, 403, 404])

export interface PresenceTarget {
  collection: string
  /** The records a view shows; absent for the single document of a single collection. */
  ids?: readonly string[]
}

export interface PresenceMarksOptions {
  api?: ApiClient
  capabilities?: Pick<CapabilityResolver, 'hasVerb' | 'verbRoute'>
  signingOut?: () => boolean
}

const keyOf = (collection: string, id: string): string => `${collection}\n${id}`
const collectionOf = (key: string): string => key.slice(0, key.indexOf('\n'))

function askable(id: string): boolean {
  return id !== 'new' && id !== '' && id.trim() === id && !id.includes(',') && id.length <= MAX_ID_LENGTH
}

interface Entry {
  names: string[]
  request: number
  until: number
}

/**
 * Who has the entries a view shows open, from the `peekPresence` verb of each collection, for the marks in lists. It
 * asks in the background for rows that newly show and for all of them every 30 seconds, only while the tab is visible
 * and there was input in the last five minutes. The names are forgotten when that ends, on a sign-out, on a reset of
 * the account, when a request fails and 90 seconds after the answer that brought them. A 401, 403 or 404 ends it for
 * that collection. A collection without the verb, because the option is off or the account may not write it, is not asked.
 */
export function usePresenceMarks(targets: () => readonly PresenceTarget[], options: PresenceMarksOptions = {}) {
  const api = options.api ?? useAdminApi()
  const capabilities = options.capabilities ?? useCapabilities()
  const signingOutState = options.signingOut ? null : useSigningOut()
  const signingOut = options.signingOut ?? ((): boolean => signingOutState?.value === true)
  const accountEpoch = useAccountEpoch()
  const entries = shallowRef<ReadonlyMap<string, Entry>>(new Map())
  const enabled = (collection: string): boolean => capabilities.hasVerb(collection, 'peekPresence')
  const asked = computed(() =>
    targets()
      .filter((target) => enabled(target.collection))
      .map((target) => ({
        collection: target.collection,
        ids: target.ids === undefined ? undefined : [...new Set(target.ids.filter(askable))],
      }))
      .filter((target) => target.ids === undefined || target.ids.length > 0),
  )
  const shown = computed(
    () => new Set(asked.value.flatMap((target) => (target.ids ?? ['']).map((id) => keyOf(target.collection, id)))),
  )

  const refused = new Set<string>()
  const running = new Map<string, number>()
  let round: ReturnType<typeof setTimeout> | null = null
  let settle: ReturnType<typeof setTimeout> | null = null
  let expiry: ReturnType<typeof setTimeout> | null = null
  let lastActivity = Date.now()
  let requests = 0
  let generation = 0
  let disposed = false
  const stops: (() => void)[] = []

  function cancel(timer: ReturnType<typeof setTimeout> | null): null {
    if (timer !== null) clearTimeout(timer)
    return null
  }

  function keep(next: Map<string, Entry>): void {
    entries.value = next
    expiry = cancel(expiry)
    if (next.size === 0) return
    const first = Math.min(...[...next.values()].map((entry) => entry.until))
    expiry = setTimeout(
      () => {
        keep(new Map([...entries.value].filter(([, entry]) => entry.until > Date.now())))
      },
      Math.max(0, first - Date.now()),
    )
  }

  function without(dropped: (key: string) => boolean): void {
    const next = new Map([...entries.value].filter(([key]) => !dropped(key)))
    if (next.size !== entries.value.size) keep(next)
  }

  function forget(): void {
    generation++
    running.clear()
    round = cancel(round)
    settle = cancel(settle)
    if (entries.value.size > 0) keep(new Map())
  }

  async function request(collection: string, batch: string[] | undefined): Promise<void> {
    const mine = ++requests
    const asking = generation
    const keys = (batch ?? ['']).map((id) => keyOf(collection, id))
    for (const key of keys) running.set(key, mine)
    try {
      const answer = await api<unknown>(capabilities.verbRoute(collection, 'peekPresence'), {
        background: true,
        ...(batch === undefined ? {} : { query: { ids: batch.join(',') } }),
      })
      if (asking !== generation || disposed || refused.has(collection)) return
      const present: unknown = typeof answer === 'object' && answer !== null ? Reflect.get(answer, 'present') : null
      const next = new Map(entries.value)
      for (const [i, key] of keys.entries()) {
        if (!shown.value.has(key) || (next.get(key)?.request ?? 0) > mine) continue
        const names =
          typeof present === 'object' && present !== null ? presenceNames(Reflect.get(present, batch?.[i] ?? '')) : []
        next.set(key, { names, request: mine, until: Date.now() + PRESENCE_EXPIRY_MS })
      }
      keep(next)
    } catch (e) {
      if (asking !== generation || disposed) return
      if (FINAL_STATUSES.has(apiErrorStatus(e))) refused.add(collection)
      const failed = new Set(keys)
      without((key) => (refused.has(collection) ? collectionOf(key) === collection : failed.has(key)))
    } finally {
      for (const key of keys) if (running.get(key) === mine) running.delete(key)
    }
  }

  function ask(all: boolean): void {
    if (disposed) return
    if (signingOut() || !presenceActive(lastActivity)) {
      forget()
      return
    }
    if (all) round = cancel(round)
    let sent = false
    const known = (key: string): boolean => entries.value.has(key) || running.has(key)
    for (const target of asked.value) {
      if (refused.has(target.collection)) continue
      if (target.ids === undefined) {
        if (all || !known(keyOf(target.collection, ''))) void request(target.collection, undefined)
      } else {
        const ids = all ? target.ids : target.ids.filter((id) => !known(keyOf(target.collection, id)))
        for (let i = 0; i < ids.length; i += PRESENCE_PEEK_BATCH)
          void request(target.collection, ids.slice(i, i + PRESENCE_PEEK_BATCH))
      }
      sent = true
    }
    if (sent && round === null)
      round = setTimeout(() => {
        round = null
        ask(true)
      }, PRESENCE_TOUCH_MS)
  }

  function askSoon(all: boolean): void {
    settle = cancel(settle)
    settle = setTimeout(() => {
      settle = null
      ask(all)
    }, PRESENCE_SETTLE_MS)
  }

  function onActivity(): void {
    const resumed = !presenceActive(lastActivity)
    lastActivity = Date.now()
    if (resumed && !document.hidden) askSoon(true)
  }

  function onVisibility(): void {
    if (document.hidden) forget()
    else askSoon(true)
  }

  onMounted(() => {
    for (const type of PRESENCE_ACTIVITY_EVENTS)
      document.addEventListener(type, onActivity, { capture: true, passive: true })
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
    stops.push(
      watch(
        () => JSON.stringify(asked.value),
        () => {
          without((key) => !shown.value.has(key))
          askSoon(false)
        },
      ),
    )
    stops.push(
      watch(
        () => signingOut(),
        (leaving) => {
          if (leaving) forget()
          else askSoon(true)
        },
      ),
    )
    stops.push(
      watch(accountEpoch, () => {
        forget()
        refused.clear()
        askSoon(true)
      }),
    )
    ask(true)
  })

  onUnmounted(() => {
    disposed = true
    forget()
    for (const stop of stops.splice(0)) stop()
    for (const type of PRESENCE_ACTIVITY_EVENTS) document.removeEventListener(type, onActivity, { capture: true })
    document.removeEventListener('visibilitychange', onVisibility)
  })

  const namesOf = (collection: string, id: string): string[] | undefined =>
    entries.value.get(keyOf(collection, id))?.names

  return {
    enabled,
    of: (collection: string, id = ''): string[] => namesOf(collection, id) ?? [],
    /** Of `ids`, how many the marks show as open and how many they know nothing of, such as those the view does not show; `undefined` for a collection without marks. */
    countOpen: (collection: string, ids: readonly string[]): { seen: number; unasked: number } | undefined => {
      if (!enabled(collection)) return undefined
      const known = ids.map((id) => namesOf(collection, id))
      return {
        seen: known.filter((names) => names !== undefined && names.length > 0).length,
        unasked: known.filter((names) => names === undefined).length,
      }
    },
  }
}
