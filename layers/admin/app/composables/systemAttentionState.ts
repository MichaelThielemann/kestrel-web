import type {
  EventDeliveryStatus,
  ImagesStatus,
  MigrationsListResult,
  ReplicationStatusWithNote,
  StaleStatus,
} from '#kestrel-admin/types/api'

/** The areas of the system page that can have something to do, in the order of their tabs, which is the order they are named in; each id is also its tab. */
export const SYSTEM_AREAS = ['delivery', 'replication', 'migrations', 'events', 'images'] as const

/** One of `SYSTEM_AREAS`. */
export type SystemArea = (typeof SYSTEM_AREAS)[number]

/** The status answer each area is read from. */
export interface SystemAnswers {
  events: EventDeliveryStatus
  delivery: StaleStatus
  images: ImagesStatus
  replication: ReplicationStatusWithNote
  migrations: MigrationsListResult
}

/** The last request of an area sent and applied, when it was sent, and how many failed in a row. */
export interface AreaOrder {
  latest: number
  applied: number
  askedAt: number | null
  failures: number
}

type Answers = { [A in SystemArea]?: SystemAnswers[A] }
type Orders = Partial<Record<SystemArea, AreaOrder>>

/** How a request for an area ended; `error` is `null` where the right to ask is missing. */
export type AreaOutcome = { ok: true } | { ok: false; error: unknown }

const running = new WeakMap<object, Map<SystemArea, Promise<AreaOutcome>>>()

/** The requests of one app that are under way, by area. */
export function runningSystemRequests(app: object): Map<SystemArea, Promise<AreaOutcome>> {
  const held = running.get(app) ?? new Map<SystemArea, Promise<AreaOutcome>>()
  running.set(app, held)
  return held
}

/** The answers shared by every caller, and for each area which request was sent and applied last. */
export function systemAttentionStores() {
  return {
    answers: useState<Answers>('kestrel-admin-system-answers', () => ({})),
    orders: useState<Orders>('kestrel-admin-system-order', () => ({})),
  }
}

/** Forgets every answer at once; an answer to a request sent before is dropped. */
export function clearSystemAttention(): void {
  const { answers, orders } = systemAttentionStores()
  answers.value = {}
  for (const order of Object.values(orders.value)) {
    order.applied = ++order.latest
    order.askedAt = null
    order.failures = 0
  }
  running.delete(useNuxtApp())
}
