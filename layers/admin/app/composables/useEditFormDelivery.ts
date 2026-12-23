import { getCurrentInstance, onUnmounted, ref } from 'vue'
import type { PublishStatusEntry } from '#kestrel-admin/types/api'
import { deliveryFailedText, overdueText, RETRY_TOAST_MS } from '../actions/steps/delivery'
import type { ActionDeps } from '../actions/types'
import { isRetrying } from '../utils/delivery-retry'

export interface UseEditFormDeliveryOptions {
  deps: ActionDeps
  collection: string
  id: string
  /** The locale being edited; its entry is the one `trackDelivery` watches. */
  locale?: () => string
  /** Pauses between reloads while a delivery is followed; the last one repeats until `giveUpAfterMs`. */
  pollMs?: readonly number[]
  giveUpAfterMs?: number
  /** The pause between checks once a delivery is overdue. */
  overduePollMs?: number
}

const POLL_MS = [1000, 2000, 4000, 8000, 15_000] as const
const GIVE_UP_AFTER_MS = 120_000
const OVERDUE_POLL_MS = 60_000
const READ_LIMIT_MS = 2000

/** What the editor shows of a page's delivery: waiting for the queue, waiting longer than the editor follows it, or a failed render that is tried again. */
export type DeliveryWait = 'pending' | 'overdue' | 'retrying' | null

type Verdict = 'rendered' | 'failed' | 'withdrawn' | 'retrying' | null

function verdictOf(entry: PublishStatusEntry | null, savedAt: number | null, before: PublishStatusEntry | null | undefined, withdrawing: boolean, held: boolean): Verdict {
  if (entry === null) return null
  if (!withdrawing && savedAt !== null && typeof entry.sourceUpdatedAt === 'number' && entry.sourceUpdatedAt >= savedAt && !entry.stale) return 'rendered'
  if (!withdrawing && savedAt !== null && entry.updatedAt >= savedAt && isRetrying(entry)) return 'retrying'
  if (before === undefined || entry.updatedAt === (before?.updatedAt ?? null)) return null
  if (held && (savedAt === null || entry.updatedAt < savedAt)) return null
  if (entry.staleFailed || (entry.state === 'error' && !entry.stale)) return 'failed'
  return entry.state === 'draft' ? 'withdrawn' : null
}

export function useEditFormDelivery(opts: UseEditFormDeliveryOptions) {
  const { deps, collection, id } = opts
  const { api, capabilities } = deps
  const pollMs = opts.pollMs ?? POLL_MS
  const giveUpAfterMs = opts.giveUpAfterMs ?? GIVE_UP_AFTER_MS
  const overduePollMs = opts.overduePollMs ?? OVERDUE_POLL_MS

  const delivery = ref<PublishStatusEntry[] | null>(null)
  const deliveryLoading = ref(false)
  const deliveryWait = ref<DeliveryWait>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  let follow = 0
  let fetches = 0
  let announced: unknown = null
  let settledEarly = false
  let onVisible: (() => void) | null = null
  let before: PublishStatusEntry | null | undefined
  let held = false
  let disposed = false
  let shown = 0

  async function fetchDelivery(quiet: boolean): Promise<void> {
    if (id === 'new' || !capabilities.hasVerb(collection, 'publishStatus')) return
    const mine = ++fetches
    if (!quiet) deliveryLoading.value = true
    const answer = await api<PublishStatusEntry[]>(capabilities.verbRoute(collection, 'publishStatus', { id }), { background: quiet }).catch(() => null)
    if (mine < shown) return
    shown = mine
    if (answer !== null) delivery.value = answer
    deliveryLoading.value = false
  }

  async function readFor(quiet: boolean): Promise<void> {
    let limit: ReturnType<typeof setTimeout> | undefined
    await Promise.race([fetchDelivery(quiet), new Promise<void>((resolve) => { limit = setTimeout(resolve, READ_LIMIT_MS) })])
    clearTimeout(limit)
  }

  const loadDelivery = (): Promise<void> => readFor(false)

  const entryIn = (entries: PublishStatusEntry[] | null, locale: string): PublishStatusEntry | null => entries?.find((entry) => entry.locale === locale) ?? null

  const deliveryEntry = (): PublishStatusEntry | null => entryIn(delivery.value, opts.locale?.() ?? '')

  async function snapshotDelivery(): Promise<void> {
    before = undefined
    held = true
    if (id === 'new' || !capabilities.hasVerb(collection, 'publishStatus')) return
    const locale = opts.locale?.() ?? ''
    if (delivery.value !== null) before = entryIn(delivery.value, locale)
    let limit: ReturnType<typeof setTimeout> | undefined
    const answer = await Promise.race([
      api<PublishStatusEntry[]>(capabilities.verbRoute(collection, 'publishStatus', { id }), { background: true }).catch(() => null),
      new Promise<null>((resolve) => { limit = setTimeout(resolve, READ_LIMIT_MS, null) }),
    ])
    clearTimeout(limit)
    if (answer === null) return
    before = entryIn(answer, locale)
    held = false
  }

  async function followChange(load: () => Promise<{ savedAt: number | null, withdrawing: boolean } | null>): Promise<void> {
    const loaded = delivery.value === null ? undefined : deliveryEntry()
    const change = await load()
    if (change === null) return
    before = loaded
    held = true
    await loadDelivery()
    trackDelivery(change.savedAt, true, change.withdrawing)
  }

  function takeDownAnnouncement(): void {
    if (typeof announced === 'number') deps.toast.dismiss?.(announced)
    announced = null
  }

  function stopFollowing(): void {
    follow += 1
    if (timer !== null) clearTimeout(timer)
    timer = null
    deliveryWait.value = null
    settledEarly = false
    if (onVisible !== null) document.removeEventListener('visibilitychange', onVisible)
    onVisible = null
    takeDownAnnouncement()
  }

  function noteDeliveryToast(toastId: unknown): void {
    if (settledEarly) {
      announced = toastId
      takeDownAnnouncement()
    } else if (deliveryWait.value !== null) announced = toastId
  }

  function showRetrying(): void {
    if (deliveryWait.value === 'retrying') return
    deliveryWait.value = 'retrying'
    settledEarly = true
    takeDownAnnouncement()
    deps.toast.error(deps.t('editorStatus.delivery.retrying'), RETRY_TOAST_MS)
  }

  function trackDelivery(savedAt: number | null, queued: boolean, withdrawing = false): void {
    stopFollowing()
    if (disposed || !queued || !capabilities.hasVerb(collection, 'publishStatus') || (withdrawing && (before === null || before?.state === 'draft'))) return
    const locale = opts.locale?.() ?? ''
    const known = before
    const stale = held
    const current = verdictOf(entryIn(delivery.value, locale), savedAt, known, withdrawing, stale)
    if (current !== null && current !== 'retrying') {
      settledEarly = true
      if (current === 'failed' || (current === 'rendered' && entryIn(delivery.value, locale)?.state === 'error')) deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
      return
    }
    deliveryWait.value = 'pending'
    if (current === 'retrying') showRetrying()
    const mine = follow
    const startedAt = Date.now()
    let step = 0
    const schedule = (wait: number): void => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        void check()
      }, wait)
    }
    const next = (): void => {
      const wait = pollMs[Math.min(step, pollMs.length - 1)] ?? 1000
      step += 1
      schedule(wait)
    }
    const check = async (): Promise<void> => {
      await readFor(true)
      if (mine !== follow) return
      const entry = entryIn(delivery.value, locale)
      const verdict = verdictOf(entry, savedAt, known, withdrawing, stale)
      if (verdict === 'retrying') showRetrying()
      else if (verdict !== null) {
        const failed = verdict === 'failed' || (verdict === 'rendered' && entry?.state === 'error')
        stopFollowing()
        if (failed) deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
        return
      }
      if (deliveryWait.value === 'overdue' || (deliveryWait.value === 'retrying' && Date.now() - startedAt >= giveUpAfterMs)) {
        schedule(overduePollMs)
        return
      }
      if (Date.now() - startedAt >= giveUpAfterMs) {
        if (known === undefined && entry !== null && (entry.staleFailed || entry.state === 'draft' || (entry.state === 'error' && !entry.stale))) {
          stopFollowing()
          if (entry.state !== 'draft') deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
          return
        }
        deliveryWait.value = 'overdue'
        takeDownAnnouncement()
        deps.toast.info(overdueText(deps.t), RETRY_TOAST_MS)
        if (typeof document !== 'undefined') {
          onVisible = () => {
            if (document.visibilityState === 'visible') schedule(0)
          }
          document.addEventListener('visibilitychange', onVisible, { passive: true })
        }
        schedule(overduePollMs)
        return
      }
      next()
    }
    next()
  }

  if (getCurrentInstance() !== null) {
    onUnmounted(() => {
      disposed = true
      stopFollowing()
    })
  }

  return { delivery, deliveryLoading, deliveryWait, loadDelivery, deliveryEntry, snapshotDelivery, followChange, trackDelivery, noteDeliveryToast }
}
