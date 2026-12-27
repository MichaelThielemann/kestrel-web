import { getCurrentInstance, onUnmounted, ref } from 'vue'
import type { PublishStatusEntry } from '#kestrel-admin/types/api'
import { deliveryFailedText, overdueText, RETRY_TOAST_MS } from '../actions/steps/delivery'
import type { ActionDeps } from '../actions/types'
import type { DisplayText } from '../utils/display-text'
import { isOnline, isRetrying } from '../utils/delivery-retry'
import { withKeptAddress, type EditedDelivery } from '../utils/kept-address'
import { renderFailedMessage } from '../utils/render-failure'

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

function verdictOf(
  entry: PublishStatusEntry | null,
  savedAt: number | null,
  before: PublishStatusEntry | null | undefined,
  withdrawing: boolean,
  held: boolean,
): Verdict {
  if (entry === null) return null
  if (
    !withdrawing &&
    savedAt !== null &&
    typeof entry.sourceUpdatedAt === 'number' &&
    entry.sourceUpdatedAt >= savedAt &&
    !entry.stale
  )
    return 'rendered'
  if (!withdrawing && savedAt !== null && entry.updatedAt >= savedAt && isRetrying(entry)) return 'retrying'
  if (
    withdrawing &&
    entry.state !== 'draft' &&
    entry.stale &&
    entry.staleError !== null &&
    (entry.staleSince ?? 0) > (before?.staleSince ?? 0)
  )
    return entry.staleFailed ? 'failed' : 'retrying'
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

  const delivery = ref<(PublishStatusEntry & EditedDelivery)[] | null>(null)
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
  let reading: AbortController | null = null
  let failureToast: unknown = null
  let outcomeToast: unknown = null

  async function fetchDelivery(quiet: boolean): Promise<void> {
    if (id === 'new' || !capabilities.hasVerb(collection, 'publishStatus')) return
    const mine = ++fetches
    reading?.abort()
    const controller = new AbortController()
    reading = controller
    if (!quiet) deliveryLoading.value = true
    const answer = await api<PublishStatusEntry[]>(capabilities.verbRoute(collection, 'publishStatus', { id }), {
      background: quiet,
      signal: controller.signal,
    })
      .then((entries) => withKeptAddress(deps, entries))
      .catch(() => null)
    if (controller.signal.aborted || mine < shown) return
    shown = mine
    if (answer !== null) delivery.value = answer
    deliveryLoading.value = false
  }

  async function readFor(quiet: boolean): Promise<void> {
    let limit: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      fetchDelivery(quiet),
      new Promise<void>((resolve) => {
        limit = setTimeout(resolve, READ_LIMIT_MS)
      }),
    ])
    clearTimeout(limit)
  }

  const loadDelivery = (): Promise<void> => readFor(false)

  const entryIn = <T extends PublishStatusEntry>(entries: T[] | null, locale: string): T | null =>
    entries?.find((entry) => entry.locale === locale) ?? null

  const deliveryEntry = (): (PublishStatusEntry & EditedDelivery) | null =>
    entryIn(delivery.value, opts.locale?.() ?? '')

  async function snapshotDelivery(): Promise<void> {
    before = undefined
    held = true
    if (id === 'new' || !capabilities.hasVerb(collection, 'publishStatus')) return
    const locale = opts.locale?.() ?? ''
    if (delivery.value !== null) before = entryIn(delivery.value, locale)
    const controller = new AbortController()
    let limit: ReturnType<typeof setTimeout> | undefined
    const answer = await Promise.race([
      api<PublishStatusEntry[]>(capabilities.verbRoute(collection, 'publishStatus', { id }), {
        background: true,
        signal: controller.signal,
      }).catch(() => null),
      new Promise<null>((resolve) => {
        limit = setTimeout(resolve, READ_LIMIT_MS, null)
      }),
    ])
    clearTimeout(limit)
    controller.abort()
    if (answer === null) return
    before = entryIn(answer, locale)
    held = false
  }

  const wasOnline = (): boolean => !!before && isOnline(before)

  async function followChange(
    load: () => Promise<{ savedAt: number | null; withdrawing: boolean } | null>,
  ): Promise<void> {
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
    if (typeof failureToast === 'number') deps.toast.dismiss?.(failureToast)
    failureToast = null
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

  function failedText(withdrawing: boolean): DisplayText | null {
    const entry = deliveryEntry()
    return withdrawing || entry === null ? null : renderFailedMessage(deps.t, entry)
  }

  function showRetrying(withdrawing: boolean): void {
    if (deliveryWait.value === 'retrying') return
    deliveryWait.value = 'retrying'
    settledEarly = true
    takeDownAnnouncement()
    failureToast = deps.toast.error(
      failedText(withdrawing) ??
        deps.t(withdrawing ? 'editorStatus.delivery.withdrawRetrying' : 'editorStatus.delivery.retrying'),
      RETRY_TOAST_MS,
    )
  }

  function takeDownOutcome(): void {
    if (typeof outcomeToast === 'number') deps.toast.dismiss?.(outcomeToast)
    outcomeToast = null
  }

  function sayFailed(withdrawing: boolean): void {
    takeDownOutcome()
    outcomeToast = deps.toast.error(
      failedText(withdrawing) ?? deliveryFailedText(deps.t, withdrawing, capabilities.has('publishAllPages')),
      RETRY_TOAST_MS,
    )
  }

  function trackDelivery(savedAt: number | null, queued: boolean, withdrawing = false, ran = false): void {
    stopFollowing()
    if (
      disposed ||
      !(queued || ran) ||
      !capabilities.hasVerb(collection, 'publishStatus') ||
      (withdrawing && (before === null || before?.state === 'draft'))
    )
      return
    takeDownOutcome()
    const locale = opts.locale?.() ?? ''
    const known = before
    const stale = held
    const takesOffline = withdrawing && wasOnline()
    const current = verdictOf(entryIn(delivery.value, locale), savedAt, known, withdrawing, stale)
    if (current !== null && current !== 'retrying') {
      settledEarly = true
      if (current === 'failed' || (current === 'rendered' && entryIn(delivery.value, locale)?.state === 'error'))
        sayFailed(takesOffline)
      return
    }
    if (!queued && current === null) return
    deliveryWait.value = 'pending'
    if (current === 'retrying') showRetrying(takesOffline)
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
      if (!capabilities.hasVerb(collection, 'publishStatus')) {
        stopFollowing()
        return
      }
      await readFor(true)
      if (mine !== follow) return
      const entry = entryIn(delivery.value, locale)
      const verdict = verdictOf(entry, savedAt, known, withdrawing, stale)
      if (verdict === 'retrying') showRetrying(takesOffline)
      else if (verdict !== null) {
        const failed = verdict === 'failed' || (verdict === 'rendered' && entry?.state === 'error')
        stopFollowing()
        if (failed) sayFailed(takesOffline)
        return
      }
      if (
        deliveryWait.value === 'overdue' ||
        (deliveryWait.value === 'retrying' && Date.now() - startedAt >= giveUpAfterMs)
      ) {
        schedule(overduePollMs)
        return
      }
      if (Date.now() - startedAt >= giveUpAfterMs) {
        if (
          known === undefined &&
          entry !== null &&
          (entry.staleFailed || entry.state === 'draft' || (entry.state === 'error' && !entry.stale))
        ) {
          stopFollowing()
          if (entry.state !== 'draft') sayFailed(takesOffline)
          return
        }
        deliveryWait.value = 'overdue'
        takeDownAnnouncement()
        deps.toast.info(overdueText(deps.t, capabilities.has('eventsDeliveryStatus')), RETRY_TOAST_MS)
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

  function followRetry(): void {
    stopFollowing()
    if (disposed) return
    takeDownOutcome()
    const mine = follow
    const startedAt = Date.now()
    let step = 0
    const next = (): void => {
      timer = setTimeout(() => void check(), pollMs[Math.min(step, pollMs.length - 1)] ?? 1000)
      step += 1
    }
    const check = async (): Promise<void> => {
      timer = null
      const read = delivery.value
      await readFor(true)
      if (mine !== follow) return
      const answered = delivery.value !== read
      const entry = deliveryEntry()
      if (Date.now() - startedAt < giveUpAfterMs && (!answered || (entry?.stale === true && !entry.staleFailed))) {
        if (answered && entry !== null && entry.staleError !== null) showRetrying(false)
        next()
        return
      }
      stopFollowing()
      if (!answered || entry === null) return
      if (entry.staleFailed || entry.state === 'error') sayFailed(false)
      else if (!entry.stale && entry.state === 'live') deps.toast.success(deps.t('editorStatus.rerendered'))
    }
    void check()
  }

  if (getCurrentInstance() !== null) {
    onUnmounted(() => {
      disposed = true
      reading?.abort()
      stopFollowing()
    })
  }

  return {
    delivery,
    deliveryLoading,
    deliveryWait,
    loadDelivery,
    deliveryEntry,
    snapshotDelivery,
    followChange,
    trackDelivery,
    followRetry,
    noteDeliveryToast,
    wasOnline,
  }
}
